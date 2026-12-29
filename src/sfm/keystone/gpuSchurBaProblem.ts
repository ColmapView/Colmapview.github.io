import { freeParamIndices, projectCamPoint } from './cameraModels';
import type { BundleAdjustOptions } from './schurBa';
import { buildPointObsCSR } from './tracks';
import {
  CAMERA_PARAM_STRIDE,
  DEPTH_EPSILON,
  KEYSTONE_CAMERA_MODEL,
  type GaugeConstraint,
  type KeystoneSceneState,
} from './types';

// ---------------------------------------------------------------------------
// Constants & dispatch heuristics (WebGPU Matrix-Free Schur-PCG BA)
// ---------------------------------------------------------------------------

export const WG_SIZE = 64;
export const IMG_POSE_STRIDE = 12;
export const MAX_CAM_FREE = 8;
export const CAM_BLOCK_STRIDE = 36; // 8 * 9 / 2 lower-triangle entries
export const CAM_CHUNK_SIZE = 2048;

export const GPU_BA_MIN_OBS = 10_000;
export const GPU_BA_MIN_Y = 900;

/** Max PCG iterations per LM step (Jacobi / block-Jacobi preconditioned CG). */
export const PCG_MAX_ITERS = 128;
export const PCG_REL_TOL = 1e-6;
export const PCG_BATCH = 32;

/**
 * Returns `true` when every camera in the scene uses a model implemented by
 * `gpuSchurBa.wgsl` (`SIMPLE_PINHOLE`, `PINHOLE`, `SIMPLE_RADIAL`, `RADIAL`, `OPENCV`).
 */
export function isGpuBaModelSupported(state: KeystoneSceneState): boolean {
  for (let c = 0; c < state.numCameras; c++) {
    const kind = state.cameraModel[c];
    if (
      kind !== KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE &&
      kind !== KEYSTONE_CAMERA_MODEL.PINHOLE &&
      kind !== KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL &&
      kind !== KEYSTONE_CAMERA_MODEL.RADIAL &&
      kind !== KEYSTONE_CAMERA_MODEL.OPENCV
    ) {
      return false;
    }
  }
  return true;
}

/** Heuristic threshold for dispatching Bundle Adjustment to WebGPU. */
export function shouldUseGpuBa(numObs: number, numY: number): boolean {
  return numObs >= GPU_BA_MIN_OBS || numY > GPU_BA_MIN_Y;
}

// ---------------------------------------------------------------------------
// Problem indexing (exact parity with schurBa.ts + reverse image/cam CSRs)
// ---------------------------------------------------------------------------

export interface GpuBaProblem {
  readonly activePts: number[];
  readonly numPts: number;
  readonly numObs: number;
  readonly numY: number;
  readonly obsKp: Int32Array;
  readonly obsPt: Int32Array;
  readonly obsImg: Int32Array;
  readonly obsCam: Int32Array;
  readonly activePtPtr: Int32Array<ArrayBuffer>;
  readonly usedImg: Uint8Array;
  readonly usedCam: Uint8Array;
  readonly poseParamIdx: Int32Array;
  readonly imgPoseStart: Int32Array;
  readonly imgPoseLen: Int32Array;
  readonly poseBlockOff: Int32Array;
  readonly totalPoseBlockCells: number;
  readonly imgObsPtr: Int32Array;
  readonly imgObsList: Uint32Array<ArrayBuffer>;
  readonly camFreeCols: number[][];
  readonly camParamIdx: Int32Array;
  readonly camBlockStart: Int32Array;
  readonly camBlockOff: Int32Array;
  readonly totalCamBlockCells: number;
  readonly camObsPtr: Int32Array;
  readonly camObsList: Uint32Array<ArrayBuffer>;
  readonly camChunks: Uint32Array<ArrayBuffer>; // 4 * numCamChunks: (cam, start, end, outOff)
  readonly camChunkCam: Int32Array;
  readonly numCamChunks: number;
  readonly obsPtr: Int32Array;
}

export interface GpuBaBufferSizes {
  readonly obsStaticBytes: number;
  readonly entityStaticBytes: number;
  readonly sceneParamsBytes: number;
  readonly ptXyzBytes: number;
  readonly obsEvalBytes: number;
  readonly obsJyBytes: number;
  readonly obsSBytes: number;
  readonly wgStatsBytes: number;
  readonly ptPtrBytes: number;
  readonly ptNormalBytes: number;
  readonly ptVinvBytes: number;
  readonly imgObsListBytes: number;
  readonly camObsListBytes: number;
  readonly camChunksBytes: number;
  readonly vecYBytes: number;
  readonly poseBlocksBytes: number;
  readonly camPartialsBytes: number;
  readonly camBlockPartialsBytes: number;
  readonly deltaXBytes: number;
  readonly pcgScalarsBytes: number;
  readonly pcgXRZBytes: number;
  readonly pcgBlocksBytes: number;
  readonly pcgBlockDataBytes: number;
  readonly rhsYBytes: number;
  readonly pcgIndirectBytes: number;
}

export interface PackedStaticGpuBuffers {
  readonly obsStaticBufData: ArrayBuffer;
  readonly entityStaticData: Int32Array<ArrayBuffer>;
  readonly uniformsData: ArrayBuffer;
  readonly uniformsU32: Uint32Array<ArrayBuffer>;
  readonly uniformsF32: Float32Array<ArrayBuffer>;
  readonly ptPtrU32: Uint32Array<ArrayBuffer>;
}

export interface PcgBlockMetadata {
  readonly pcgBlockCount: number;
  readonly pcgDataLen: number;
}

export function buildProblem(
  state: KeystoneSceneState,
  gauge: GaugeConstraint,
  options: BundleAdjustOptions,
): GpuBaProblem {
  const { obsKp: allObsKp, ptPtr: allPtPtr } = options.existingCsr ?? buildPointObsCSR(state);
  const checkPointOf = options.existingCsr !== undefined;

  const activePts: number[] = [];
  const obsListKp: number[] = [];
  const obsListPt: number[] = [];
  const activePtPtrList: number[] = [0];
  const ptKps: number[] = [];

  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    const start = allPtPtr[p];
    const end = allPtPtr[p + 1];
    ptKps.length = 0;
    let isSorted = true;
    let prevImg = -1;
    for (let k = start; k < end; k++) {
      const kp = allObsKp[k];
      if (checkPointOf && state.pointOf[kp] !== p) continue;
      const img = state.imageOf[kp];
      if (!state.registered[img]) continue;
      if (options.includeImages && !options.includeImages[img]) continue;
      if (img < prevImg) isSorted = false;
      prevImg = img;
      ptKps.push(kp);
    }
    if (ptKps.length < 2) continue;
    if (!isSorted) {
      ptKps.sort((a, b) => state.imageOf[a] - state.imageOf[b]);
    }
    const apIdx = activePts.length;
    activePts.push(p);
    for (let k = 0; k < ptKps.length; k++) {
      obsListKp.push(ptKps[k]);
      obsListPt.push(apIdx);
    }
    activePtPtrList.push(obsListKp.length);
  }

  const numPts = activePts.length;
  const numObs = obsListKp.length;
  const obsKp = Int32Array.from(obsListKp);
  const obsPt = Int32Array.from(obsListPt);
  const activePtPtr = Int32Array.from(activePtPtrList);
  const obsImg = new Int32Array(numObs);
  const obsCam = new Int32Array(numObs);
  const usedImg = new Uint8Array(state.numImages);
  const usedCam = new Uint8Array(state.numCameras);
  const imgObsCounts = new Uint32Array(state.numImages);
  const camObsCounts = new Uint32Array(state.numCameras);

  for (let o = 0; o < numObs; o++) {
    const img = state.imageOf[obsKp[o]];
    obsImg[o] = img;
    const cam = state.imageCamera[img];
    obsCam[o] = cam;
    usedImg[img] = 1;
    usedCam[cam] = 1;
    imgObsCounts[img] += 1;
    camObsCounts[cam] += 1;
  }

  // Compact pose indices (exact 7-DoF TWO_CAMS_FROM_WORLD gauge clamping).
  const poseFixed = new Uint8Array(state.numImages * 6);
  for (let i = 0; i < state.numImages; i++) {
    if (!usedImg[i] || gauge.constantPose[i]) {
      for (let d = 0; d < 6; d++) poseFixed[i * 6 + d] = 1;
    }
  }
  for (const ft of gauge.fixedTranslation) {
    if (ft.image >= 0 && ft.image < state.numImages) {
      poseFixed[ft.image * 6 + 3 + ft.axis] = 1;
    }
  }

  let numY = 0;
  const poseParamIdx = new Int32Array(state.numImages * 6).fill(-1);
  const imgPoseStart = new Int32Array(state.numImages).fill(-1);
  const imgPoseLen = new Int32Array(state.numImages);
  const poseBlockOff = new Int32Array(state.numImages);
  let totalPoseBlockCells = 0;

  for (let i = 0; i < state.numImages; i++) {
    let len = 0;
    for (let d = 0; d < 6; d++) {
      if (!poseFixed[i * 6 + d]) {
        if (len === 0) imgPoseStart[i] = numY;
        poseParamIdx[i * 6 + d] = numY++;
        len += 1;
      }
    }
    imgPoseLen[i] = len;
    poseBlockOff[i] = totalPoseBlockCells;
    totalPoseBlockCells += len * len;
  }

  // Compact camera intrinsic indices.
  const camFreeCols: number[][] = new Array(state.numCameras);
  const camParamIdx = new Int32Array(state.numCameras * CAMERA_PARAM_STRIDE).fill(-1);
  const camBlockStart = new Int32Array(state.numCameras).fill(-1);
  const camBlockOff = new Int32Array(state.numCameras);
  let totalCamBlockCells = 0;

  for (let c = 0; c < state.numCameras; c++) {
    if (!usedCam[c] || options.constantCamera?.[c]) {
      camFreeCols[c] = [];
      camBlockOff[c] = totalCamBlockCells;
      continue;
    }
    const cols = freeParamIndices(
      state.cameraModel[c],
      options.refineFocalLength,
      options.refinePrincipalPoint,
      options.refineExtraParams,
    );
    camFreeCols[c] = cols;
    camBlockOff[c] = totalCamBlockCells;
    if (cols.length > 0) {
      camBlockStart[c] = numY;
      for (let j = 0; j < cols.length; j++) {
        camParamIdx[c * CAMERA_PARAM_STRIDE + cols[j]] = numY++;
      }
      totalCamBlockCells += cols.length * cols.length;
    }
  }

  // Per-image reverse CSR (deterministic, sorted by observation index).
  const imgObsPtr = new Int32Array(state.numImages + 1);
  for (let i = 0; i < state.numImages; i++) {
    imgObsPtr[i + 1] = imgObsPtr[i] + imgObsCounts[i];
  }
  const imgObsList = new Uint32Array(numObs);
  const imgCursor = new Uint32Array(state.numImages);
  for (let i = 0; i < state.numImages; i++) imgCursor[i] = imgObsPtr[i];

  // Per-camera reverse CSR.
  const camObsPtr = new Int32Array(state.numCameras + 1);
  for (let c = 0; c < state.numCameras; c++) {
    camObsPtr[c + 1] = camObsPtr[c] + camObsCounts[c];
  }
  const camObsList = new Uint32Array(numObs);
  const camCursor = new Uint32Array(state.numCameras);
  for (let c = 0; c < state.numCameras; c++) camCursor[c] = camObsPtr[c];

  const obsPtr = new Int32Array(numObs + 1);
  for (let o = 0; o < numObs; o++) {
    const img = obsImg[o];
    const cam = obsCam[o];
    imgObsList[imgCursor[img]++] = o;
    camObsList[camCursor[cam]++] = o;
    obsPtr[o + 1] = obsPtr[o] + imgPoseLen[img] + camFreeCols[cam].length;
  }

  // Split camera observations into fixed-size chunks for multi-workgroup reduction.
  const chunkCamList: number[] = [];
  const chunkData: number[] = [];
  for (let c = 0; c < state.numCameras; c++) {
    if (camFreeCols[c].length === 0) continue;
    const s = camObsPtr[c];
    const e = camObsPtr[c + 1];
    for (let pos = s; pos < e; pos += CAM_CHUNK_SIZE) {
      const end = Math.min(pos + CAM_CHUNK_SIZE, e);
      const outOff = chunkCamList.length;
      chunkCamList.push(c);
      chunkData.push(c, pos, end, outOff);
    }
  }

  return {
    activePts,
    numPts,
    numObs,
    numY,
    obsKp,
    obsPt,
    obsImg,
    obsCam,
    activePtPtr,
    usedImg,
    usedCam,
    poseParamIdx,
    imgPoseStart,
    imgPoseLen,
    poseBlockOff,
    totalPoseBlockCells,
    imgObsPtr,
    imgObsList,
    camFreeCols,
    camParamIdx,
    camBlockStart,
    camBlockOff,
    totalCamBlockCells,
    camObsPtr,
    camObsList,
    camChunks: Uint32Array.from(chunkData),
    camChunkCam: Int32Array.from(chunkCamList),
    numCamChunks: chunkCamList.length,
    obsPtr,
  };
}

// ---------------------------------------------------------------------------
// Buffer sizing & static/dynamic data packing (zero WebGPU pipeline code)
// ---------------------------------------------------------------------------

export function computeBufferSizes(
  numObs: number,
  numPts: number,
  numY: number,
  numImages: number,
  numCameras: number,
  numCamChunks: number,
  totalObsEntries: number,
  totalPoseBlockCells: number,
  maxWg: number,
  pcgBlockCount: number,
  pcgDataLen: number,
): GpuBaBufferSizes {
  return {
    obsStaticBytes: Math.max(32, numObs * 32),
    entityStaticBytes: Math.max(160, (numImages * 12 + numCameras * 28) * 4),
    sceneParamsBytes: Math.max(48, (numImages + numCameras) * IMG_POSE_STRIDE * 4),
    ptXyzBytes: Math.max(16, numPts * 16),
    obsEvalBytes: Math.max(32, numObs * 32),
    obsJyBytes: Math.max(8, totalObsEntries * 8),
    obsSBytes: Math.max(8, numObs * 8),
    wgStatsBytes: Math.max(16, maxWg * 16),
    ptPtrBytes: Math.max(16, (numPts + 1) * 4),
    ptNormalBytes: Math.max(48, numPts * 48),
    ptVinvBytes: Math.max(48, numPts * 48),
    imgObsListBytes: Math.max(16, numObs * 4),
    camObsListBytes: Math.max(16, numObs * 4),
    camChunksBytes: Math.max(16, numCamChunks * 16),
    vecYBytes: Math.max(16, numY * 4),
    poseBlocksBytes: Math.max(16, totalPoseBlockCells * 4),
    camPartialsBytes: Math.max(16, numCamChunks * MAX_CAM_FREE * 4),
    camBlockPartialsBytes: Math.max(16, numCamChunks * CAM_BLOCK_STRIDE * 4),
    deltaXBytes: Math.max(16, numPts * 16),
    pcgScalarsBytes: 32,
    pcgXRZBytes: Math.max(16, numY * 16),
    pcgBlocksBytes: Math.max(16, pcgBlockCount * 16),
    pcgBlockDataBytes: Math.max(16, pcgDataLen * 4),
    rhsYBytes: Math.max(16, numY * 4),
    pcgIndirectBytes: 64,
  };
}

export function checkGpuLimits(
  limits: GPUSupportedLimits,
  sizes: GpuBaBufferSizes,
  maxWg: number,
  numImages: number,
  numCamChunks: number,
  numBlockWg = 0,
): boolean {
  const maxStorage = limits.maxStorageBufferBindingSize;
  const maxBuffer = limits.maxBufferSize;
  const maxDim = limits.maxComputeWorkgroupsPerDimension;
  if (maxWg > maxDim || numImages > maxDim || numCamChunks > maxDim || numBlockWg > maxDim) {
    return false;
  }
  const allSizes = Object.values(sizes) as number[];
  for (const sz of allSizes) {
    if (sz > maxStorage || sz > maxBuffer) return false;
  }
  return true;
}

export function packStaticBuffers(
  state: KeystoneSceneState,
  prob: GpuBaProblem,
  sizes: GpuBaBufferSizes,
  cx0: Float64Array,
  cy0: Float64Array,
): PackedStaticGpuBuffers {
  const {
    numPts,
    numObs,
    numY,
    obsKp,
    obsPt,
    obsImg,
    obsCam,
    activePtPtr,
    poseParamIdx,
    imgPoseStart,
    imgPoseLen,
    poseBlockOff,
    imgObsPtr,
    camFreeCols,
    camParamIdx,
    camBlockStart,
    camBlockOff,
    camObsPtr,
    numCamChunks,
    obsPtr,
  } = prob;

  const obsStaticBufData = new ArrayBuffer(sizes.obsStaticBytes);
  const obsStaticU32 = new Uint32Array(obsStaticBufData);
  const obsStaticF32 = new Float32Array(obsStaticBufData);
  for (let o = 0; o < numObs; o++) {
    const base = o * 8;
    const kp = obsKp[o];
    const cam = obsCam[o];
    obsStaticU32[base] = obsPt[o];
    obsStaticU32[base + 1] = obsImg[o];
    obsStaticU32[base + 2] = cam;
    obsStaticU32[base + 3] = obsPtr[o];
    obsStaticF32[base + 4] = state.xy[kp * 2] - cx0[cam];
    obsStaticF32[base + 5] = state.xy[kp * 2 + 1] - cy0[cam];
    obsStaticU32[base + 6] = obsPtr[o + 1] - obsPtr[o];
    obsStaticU32[base + 7] = 0;
  }

  const entityStaticData = new Int32Array(sizes.entityStaticBytes / 4);
  for (let i = 0; i < state.numImages; i++) {
    const base = i * 12;
    const pi = i * 6;
    entityStaticData[base] = poseParamIdx[pi];
    entityStaticData[base + 1] = poseParamIdx[pi + 1];
    entityStaticData[base + 2] = poseParamIdx[pi + 2];
    entityStaticData[base + 3] = poseParamIdx[pi + 3];
    entityStaticData[base + 4] = poseParamIdx[pi + 4];
    entityStaticData[base + 5] = poseParamIdx[pi + 5];
    entityStaticData[base + 6] = imgObsPtr[i];
    entityStaticData[base + 7] = imgObsPtr[i + 1];
    entityStaticData[base + 8] = imgPoseStart[i];
    entityStaticData[base + 9] = imgPoseLen[i];
    entityStaticData[base + 10] = poseBlockOff[i];
    entityStaticData[base + 11] = 0;
  }

  const camEntityBase = state.numImages * 12;
  for (let c = 0; c < state.numCameras; c++) {
    const base = camEntityBase + c * 28;
    const freeCols = camFreeCols[c];
    entityStaticData[base] = state.cameraModel[c];
    entityStaticData[base + 1] = camObsPtr[c];
    entityStaticData[base + 2] = camObsPtr[c + 1];
    entityStaticData[base + 3] = camBlockOff[c];
    entityStaticData[base + 4] = freeCols.length;
    entityStaticData[base + 5] = camBlockStart[c];
    entityStaticData[base + 6] = 0;
    entityStaticData[base + 7] = 0;
    const pBase = c * CAMERA_PARAM_STRIDE;
    for (let k = 0; k < CAMERA_PARAM_STRIDE; k++) {
      entityStaticData[base + 8 + k] = camParamIdx[pBase + k];
    }
    for (let j = 0; j < freeCols.length && j < MAX_CAM_FREE; j++) {
      entityStaticData[base + 20 + j] = freeCols[j];
    }
  }

  const uniformsData = new ArrayBuffer(48);
  const uniformsU32 = new Uint32Array(uniformsData);
  const uniformsF32 = new Float32Array(uniformsData);
  uniformsU32[0] = numObs;
  uniformsU32[1] = numPts;
  uniformsU32[2] = numY;
  uniformsU32[3] = state.numImages;
  uniformsU32[4] = state.numCameras;
  uniformsU32[5] = numCamChunks;
  uniformsF32[6] = 1e-4;
  uniformsF32[7] = DEPTH_EPSILON;
  uniformsF32[8] = 1.0;

  const ptPtrU32 = new Uint32Array(
    activePtPtr.buffer as ArrayBuffer,
    activePtPtr.byteOffset,
    activePtPtr.length,
  );

  return {
    obsStaticBufData,
    entityStaticData,
    uniformsData,
    uniformsU32,
    uniformsF32,
    ptPtrU32,
  };
}

export function buildPcgBlockMetadata(
  numImages: number,
  numCameras: number,
  imgPoseLen: Int32Array,
  camFreeCols: number[][],
): PcgBlockMetadata {
  let pcgBlockCount = 0;
  let pcgDataLen = 0;
  for (let img = 0; img < numImages; img++) {
    const k = imgPoseLen[img];
    if (k > 0) {
      pcgBlockCount += 1;
      pcgDataLen += k * k + k;
    }
  }
  for (let c = 0; c < numCameras; c++) {
    const k = camFreeCols[c].length;
    if (k > 0) {
      pcgBlockCount += 1;
      pcgDataLen += k * k + k;
    }
  }
  return { pcgBlockCount, pcgDataLen };
}

export function packPcgPreconditioner(
  numImages: number,
  numCameras: number,
  prob: GpuBaProblem,
  poseBlockValid: Uint8Array,
  poseBlockL: Float64Array,
  poseBlockInvD: Float64Array,
  camBlockValid: Uint8Array,
  camBlockL: Float64Array,
  camBlockInvD: Float64Array,
  schurDiag: Float64Array,
  pcgBlocksUpload: Uint32Array,
  pcgBlockDataUpload: Float32Array,
): number {
  const { imgPoseLen, imgPoseStart, poseBlockOff, camFreeCols, camBlockStart, camBlockOff } = prob;
  let bIdx = 0;
  let dOff = 0;
  for (let img = 0; img < numImages; img++) {
    const k = imgPoseLen[img];
    if (k === 0) continue;
    const start = imgPoseStart[img];
    const bOff = bIdx * 4;
    if (!poseBlockValid[img]) {
      pcgBlocksUpload[bOff] = start;
      pcgBlocksUpload[bOff + 1] = k;
      pcgBlocksUpload[bOff + 2] = 0xffffffff;
      pcgBlocksUpload[bOff + 3] = dOff;
      for (let i = 0; i < k; i++) pcgBlockDataUpload[dOff + i] = schurDiag[start + i];
      dOff += k;
    } else {
      const lOff = dOff;
      const srcOff = poseBlockOff[img];
      for (let i = 0; i < k * k; i++) pcgBlockDataUpload[lOff + i] = poseBlockL[srcOff + i];
      dOff += k * k;
      const invOff = dOff;
      for (let i = 0; i < k; i++) pcgBlockDataUpload[invOff + i] = poseBlockInvD[img * 6 + i];
      dOff += k;
      pcgBlocksUpload[bOff] = start;
      pcgBlocksUpload[bOff + 1] = k;
      pcgBlocksUpload[bOff + 2] = lOff;
      pcgBlocksUpload[bOff + 3] = invOff;
    }
    bIdx += 1;
  }
  for (let c = 0; c < numCameras; c++) {
    const k = camFreeCols[c].length;
    if (k === 0) continue;
    const start = camBlockStart[c];
    const bOff = bIdx * 4;
    if (!camBlockValid[c]) {
      pcgBlocksUpload[bOff] = start;
      pcgBlocksUpload[bOff + 1] = k;
      pcgBlocksUpload[bOff + 2] = 0xffffffff;
      pcgBlocksUpload[bOff + 3] = dOff;
      for (let i = 0; i < k; i++) pcgBlockDataUpload[dOff + i] = schurDiag[start + i];
      dOff += k;
    } else {
      const lOff = dOff;
      const srcOff = camBlockOff[c];
      for (let i = 0; i < k * k; i++) pcgBlockDataUpload[lOff + i] = camBlockL[srcOff + i];
      dOff += k * k;
      const invOff = dOff;
      for (let i = 0; i < k; i++) {
        pcgBlockDataUpload[invOff + i] = camBlockInvD[c * CAMERA_PARAM_STRIDE + i];
      }
      dOff += k;
      pcgBlocksUpload[bOff] = start;
      pcgBlocksUpload[bOff + 1] = k;
      pcgBlocksUpload[bOff + 2] = lOff;
      pcgBlocksUpload[bOff + 3] = invOff;
    }
    bIdx += 1;
  }
  return dOff;
}

// ---------------------------------------------------------------------------
// Host helpers (median centering, block-Jacobi Cholesky, exact f64 cost)
// ---------------------------------------------------------------------------

export function computeMedianCenter(xyz: Float64Array, numPts: number): [number, number, number] {
  if (numPts === 0) return [0, 0, 0];
  const xs = new Float64Array(numPts);
  const ys = new Float64Array(numPts);
  const zs = new Float64Array(numPts);
  for (let i = 0; i < numPts; i++) {
    xs[i] = xyz[i * 3];
    ys[i] = xyz[i * 3 + 1];
    zs[i] = xyz[i * 3 + 2];
  }
  xs.sort();
  ys.sort();
  zs.sort();
  const mid = numPts >> 1;
  return [
    Number.isFinite(xs[mid]) ? xs[mid] : 0,
    Number.isFinite(ys[mid]) ? ys[mid] : 0,
    Number.isFinite(zs[mid]) ? zs[mid] : 0,
  ];
}

export function getCameraPrincipalIdx(kind: number): [number, number] {
  if (kind === KEYSTONE_CAMERA_MODEL.PINHOLE || kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
    return [2, 3];
  }
  return [1, 2];
}

export function factorBlockInPlace(
  blockL: Float64Array,
  off: number,
  invD: Float64Array,
  dOff: number,
  k: number,
  dampY: Float64Array,
  start: number,
): boolean {
  for (let r = 0; r < k; r++) {
    blockL[off + r * k + r] += dampY[start + r];
  }
  for (let i = 0; i < k; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = blockL[off + i * k + j];
      for (let m = 0; m < j; m++) {
        sum -= blockL[off + i * k + m] * blockL[off + j * k + m];
      }
      if (i === j) {
        if (!(sum > 1e-18) || !Number.isFinite(sum)) {
          return false;
        }
        const d = Math.sqrt(sum);
        blockL[off + i * k + i] = d;
        invD[dOff + i] = 1.0 / d;
      } else {
        blockL[off + i * k + j] = sum * invD[dOff + j];
      }
    }
  }
  return true;
}

export function computeExactCostAndMeanErr(
  state: KeystoneSceneState,
  prob: GpuBaProblem,
  R: Float64Array,
  T: Float64Array,
  P: Float64Array,
  X: Float64Array,
): { cost: number; meanErr: number } {
  const projUV = new Float64Array(2);
  let cost = 0.0;
  let errSum = 0.0;
  let validCount = 0;
  for (let o = 0; o < prob.numObs; o++) {
    const kp = prob.obsKp[o];
    const img = prob.obsImg[o];
    const cam = prob.obsCam[o];
    const ap = prob.obsPt[o];
    const ro = img * 9;
    const to = img * 3;
    const xo = ap * 3;
    const px = X[xo];
    const py = X[xo + 1];
    const pz = X[xo + 2];
    const xc = R[ro] * px + R[ro + 1] * py + R[ro + 2] * pz + T[to];
    const yc = R[ro + 3] * px + R[ro + 4] * py + R[ro + 5] * pz + T[to + 1];
    const zc = R[ro + 6] * px + R[ro + 7] * py + R[ro + 8] * pz + T[to + 2];
    if (!(zc > DEPTH_EPSILON)) continue;
    if (!projectCamPoint(P, cam, state.cameraModel[cam], xc, yc, zc, projUV, 0)) continue;
    const rx = projUV[0] - state.xy[kp * 2];
    const ry = projUV[1] - state.xy[kp * 2 + 1];
    const sq = rx * rx + ry * ry;
    cost += sq / (Math.sqrt(1.0 + sq) + 1.0);
    errSum += Math.sqrt(sq);
    validCount += 1;
  }
  return { cost, meanErr: validCount > 0 ? errSum / validCount : 0 };
}

export function packSceneParamsShifted(
  state: KeystoneSceneState,
  R: Float64Array,
  TShifted: Float64Array,
  params: Float64Array,
  cx0: Float64Array,
  cy0: Float64Array,
  out: Float32Array,
): void {
  const nImg = state.numImages;
  for (let i = 0; i < nImg; i++) {
    const ro = i * 9;
    const to = i * 3;
    const dst = i * IMG_POSE_STRIDE;
    out[dst] = R[ro];
    out[dst + 1] = R[ro + 1];
    out[dst + 2] = R[ro + 2];
    out[dst + 3] = R[ro + 3];
    out[dst + 4] = R[ro + 4];
    out[dst + 5] = R[ro + 5];
    out[dst + 6] = R[ro + 6];
    out[dst + 7] = R[ro + 7];
    out[dst + 8] = R[ro + 8];
    out[dst + 9] = TShifted[to];
    out[dst + 10] = TShifted[to + 1];
    out[dst + 11] = TShifted[to + 2];
  }
  const camBase = nImg * IMG_POSE_STRIDE;
  for (let c = 0; c < state.numCameras; c++) {
    const src = c * CAMERA_PARAM_STRIDE;
    const dst = camBase + c * CAMERA_PARAM_STRIDE;
    const [cxIdx, cyIdx] = getCameraPrincipalIdx(state.cameraModel[c]);
    for (let k = 0; k < CAMERA_PARAM_STRIDE; k++) {
      out[dst + k] = params[src + k];
    }
    out[dst + cxIdx] = params[src + cxIdx] - cx0[c];
    out[dst + cyIdx] = params[src + cyIdx] - cy0[c];
  }
}

export function packSceneAndPoints(
  state: KeystoneSceneState,
  R: Float64Array,
  TShifted: Float64Array,
  params: Float64Array,
  cx0: Float64Array,
  cy0: Float64Array,
  sceneOut: Float32Array,
  xyz: Float64Array,
  numPts: number,
  centerX: number,
  centerY: number,
  centerZ: number,
  ptsOut: Float32Array,
): void {
  packSceneParamsShifted(state, R, TShifted, params, cx0, cy0, sceneOut);
  for (let p = 0; p < numPts; p++) {
    const s = p * 3;
    const d = p * 4;
    ptsOut[d] = xyz[s] - centerX;
    ptsOut[d + 1] = xyz[s + 1] - centerY;
    ptsOut[d + 2] = xyz[s + 2] - centerZ;
    ptsOut[d + 3] = 0;
  }
}
