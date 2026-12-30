import { hasBogusCameraParams } from './cameraModels';
import {
  createBindGroup,
  createTrackedBuffer,
  getGpuBaPipelines,
  writeTyped,
} from './gpuSchurBaPipelines';
import {
  CAM_BLOCK_STRIDE,
  MAX_CAM_FREE,
  PCG_BATCH,
  PCG_MAX_ITERS,
  PCG_REL_TOL,
  WG_SIZE,
  buildPcgBlockMetadata,
  buildProblem,
  checkGpuLimits,
  computeBufferSizes,
  computeExactCostAndMeanErr,
  computeMedianCenter,
  factorBlockInPlace,
  getCameraPrincipalIdx,
  isGpuBaModelSupported,
  packPcgPreconditioner,
  packSceneAndPoints,
  packSceneParamsShifted,
  packStaticBuffers,
  shouldUseGpuBa,
} from './gpuSchurBaProblem';
import { lmDampDiagonal, so3LeftMultiply } from './linearAlgebra';
import type { BundleAdjustOptions } from './schurBa';
import {
  CAMERA_PARAM_STRIDE,
  KEYSTONE_CAMERA_MODEL,
  type BundleAdjustStats,
  type GaugeConstraint,
  type KeystoneSceneState,
} from './types';

// ---------------------------------------------------------------------------
// Public Façade: WebGPU Matrix-Free Schur-PCG Bundle Adjustment (Soft-L1)
// ---------------------------------------------------------------------------

export { isGpuBaModelSupported, shouldUseGpuBa };

/**
 * WebGPU matrix-free Schur-complement Levenberg-Marquardt Bundle Adjustment.
 * Returns `null` on unsupported camera model, device error, limit overflow, or
 * non-finite state so callers can fall back transparently to CPU `bundleAdjust`.
 */
export async function bundleAdjustGpu(
  device: GPUDevice,
  state: KeystoneSceneState,
  gauge: GaugeConstraint,
  options: BundleAdjustOptions,
): Promise<BundleAdjustStats | null> {
  if (!device || !isGpuBaModelSupported(state)) return null;

  const pipelines = await getGpuBaPipelines(device);
  if (!pipelines) return null;

  const gradientTolerance = options.gradientTolerance ?? 1e-4;
  const prob = buildProblem(state, gauge, options);
  const {
    activePts,
    numPts,
    numObs,
    numY,
    usedImg,
    usedCam,
    poseParamIdx,
    imgPoseStart,
    imgPoseLen,
    poseBlockOff,
    totalPoseBlockCells,
    imgObsList,
    camFreeCols,
    camParamIdx,
    camBlockStart,
    camBlockOff,
    totalCamBlockCells,
    camObsList,
    camChunks,
    camChunkCam,
    numCamChunks,
    obsPtr,
  } = prob;

  if (numPts === 0 || numObs === 0) {
    return {
      iterations: 0,
      initialCost: 0,
      finalCost: 0,
      numObservations: 0,
      meanReprojErrorPx: 0,
      converged: true,
    };
  }

  // Verify used camera models (redundant with isGpuBaModelSupported, guards mutations).
  for (let c = 0; c < state.numCameras; c++) {
    if (usedCam[c] && state.cameraModel[c] > KEYSTONE_CAMERA_MODEL.OPENCV) return null;
  }

  const numObsWg = Math.ceil(numObs / WG_SIZE);
  const numPtsWg = Math.ceil(numPts / WG_SIZE);
  const maxWg = Math.max(numObsWg, numPtsWg);
  const totalObsEntries = obsPtr[numObs];
  const { pcgBlockCount, pcgDataLen } = buildPcgBlockMetadata(
    state.numImages,
    state.numCameras,
    imgPoseLen,
    camFreeCols,
  );
  const numBlockWg = Math.ceil(pcgBlockCount / WG_SIZE);

  const sizes = computeBufferSizes(
    numObs,
    numPts,
    numY,
    state.numImages,
    state.numCameras,
    numCamChunks,
    totalObsEntries,
    totalPoseBlockCells,
    maxWg,
    pcgBlockCount,
    pcgDataLen,
  );
  if (!checkGpuLimits(device.limits, sizes, maxWg, state.numImages, numCamChunks, numBlockWg)) {
    return null;
  }

  // Authoritative Float64 state on host.
  const curR = new Float64Array(state.rotation);
  const curTWorld = new Float64Array(state.translation);
  const curParams = new Float64Array(state.cameraParams);
  const curXyz = new Float64Array(numPts * 3);
  for (let i = 0; i < numPts; i++) {
    const orig = activePts[i] * 3;
    const x = state.xyz[orig];
    const y = state.xyz[orig + 1];
    const z = state.xyz[orig + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
    curXyz[i * 3] = x;
    curXyz[i * 3 + 1] = y;
    curXyz[i * 3 + 2] = z;
  }

  // Shift world origin to median 3D point in Float64 for f32 precision.
  const [centerX, centerY, centerZ] = computeMedianCenter(curXyz, numPts);
  const curTShifted = new Float64Array(state.numImages * 3);
  for (let i = 0; i < state.numImages; i++) {
    const ro = i * 9;
    const to = i * 3;
    curTShifted[to] =
      curTWorld[to] + curR[ro] * centerX + curR[ro + 1] * centerY + curR[ro + 2] * centerZ;
    curTShifted[to + 1] =
      curTWorld[to + 1] + curR[ro + 3] * centerX + curR[ro + 4] * centerY + curR[ro + 5] * centerZ;
    curTShifted[to + 2] =
      curTWorld[to + 2] + curR[ro + 6] * centerX + curR[ro + 7] * centerY + curR[ro + 8] * centerZ;
  }

  const cx0 = new Float64Array(state.numCameras);
  const cy0 = new Float64Array(state.numCameras);
  for (let c = 0; c < state.numCameras; c++) {
    const [cxIdx, cyIdx] = getCameraPrincipalIdx(state.cameraModel[c]);
    cx0[c] = curParams[c * CAMERA_PARAM_STRIDE + cxIdx];
    cy0[c] = curParams[c * CAMERA_PARAM_STRIDE + cyIdx];
  }

  const exactInitial = computeExactCostAndMeanErr(state, prob, curR, curTWorld, curParams, curXyz);
  const initialCost = exactInitial.cost;
  if (!Number.isFinite(initialCost)) return null;

  // Candidate buffers on host.
  const candR = new Float64Array(curR.length);
  const candTShifted = new Float64Array(curTShifted.length);
  const candParams = new Float64Array(curParams.length);
  const candXyz = new Float64Array(curXyz.length);

  // Pack static GPU upload arrays.
  const packed = packStaticBuffers(state, prob, sizes, cx0, cy0);
  const { uniformsData, uniformsF32 } = packed;
  const sceneParamsF32 = new Float32Array(sizes.sceneParamsBytes / 4);
  const ptXyzF32 = new Float32Array(sizes.ptXyzBytes / 4);

  // Allocate GPU buffers (always cleaned up in finally).
  const createdBuffers: GPUBuffer[] = [];
  const makeBuf = (label: string, size: number, usage: GPUBufferUsageFlags): GPUBuffer =>
    createTrackedBuffer(device, createdBuffers, label, size, usage);

  try {
    const uniformBuf = makeBuf('uniforms', 48, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    const obsStaticBuf = makeBuf('obsStatic', sizes.obsStaticBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const entityStaticBuf = makeBuf('entityStatic', sizes.entityStaticBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const sceneParamsBuf = makeBuf('sceneParams', sizes.sceneParamsBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const ptXyzBuf = makeBuf('ptXyz', sizes.ptXyzBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const obsEvalBuf = makeBuf('obsEval', sizes.obsEvalBytes, GPUBufferUsage.STORAGE);
    const obsJyBuf = makeBuf('obsJy', sizes.obsJyBytes, GPUBufferUsage.STORAGE);
    const obsSBuf = makeBuf('obsS', sizes.obsSBytes, GPUBufferUsage.STORAGE);
    const wgStatsBuf = makeBuf('wgStats', sizes.wgStatsBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const ptPtrBuf = makeBuf('ptPtr', sizes.ptPtrBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const ptNormalBuf = makeBuf('ptNormal', sizes.ptNormalBytes, GPUBufferUsage.STORAGE);
    const ptVinvBuf = makeBuf('ptVinv', sizes.ptVinvBytes, GPUBufferUsage.STORAGE);
    const imgObsListBuf = makeBuf('imgObsList', sizes.imgObsListBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const camObsListBuf = makeBuf('camObsList', sizes.camObsListBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const camChunksBuf = makeBuf('camChunks', sizes.camChunksBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const outYBuf = makeBuf('outY', sizes.vecYBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const inYBuf = makeBuf('inY', sizes.vecYBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const poseBlocksBuf = makeBuf('poseBlocks', sizes.poseBlocksBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const diagYBuf = makeBuf('diagY', sizes.vecYBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const camPartialsBuf = makeBuf('camPartials', sizes.camPartialsBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const camBlockPartialsBuf = makeBuf('camBlockPartials', sizes.camBlockPartialsBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const deltaXBuf = makeBuf('deltaX', sizes.deltaXBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);

    // Reusable staging buffers for readback.
    const wgStatsStage = makeBuf('wgStatsStage', sizes.wgStatsBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const wgStatsStage2 = makeBuf('wgStatsStage2', sizes.wgStatsBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const outYStage = makeBuf('outYStage', sizes.vecYBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const poseBlocksStage = makeBuf('poseBlocksStage', sizes.poseBlocksBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const diagYStage = makeBuf('diagYStage', sizes.vecYBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const camPartialsStage = makeBuf('camPartialsStage', sizes.camPartialsBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const camBlockPartialsStage = makeBuf('camBlockPartialsStage', sizes.camBlockPartialsBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const deltaXStage = makeBuf('deltaXStage', sizes.deltaXBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);

    // Resident-GPU batched PCG buffers (eliminates per-iteration mapAsync).
    const pcgParamsBuf = makeBuf('pcgParams', 16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    const pcgScalarsBuf = makeBuf('pcgScalars', sizes.pcgScalarsBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
    const pcgScalarsStage = makeBuf('pcgScalarsStage', sizes.pcgScalarsBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const pcgXRZBuf = makeBuf('pcgXRZ', sizes.pcgXRZBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
    const pcgXRZStage = makeBuf('pcgXRZStage', sizes.pcgXRZBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const pcgBlocksBuf = makeBuf('pcgBlocks', sizes.pcgBlocksBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const pcgBlockDataBuf = makeBuf('pcgBlockData', sizes.pcgBlockDataBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const rhsYBuf = makeBuf('rhsY', sizes.rhsYBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const pcgIndirectBuf = makeBuf('pcgIndirect', sizes.pcgIndirectBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST);
    const pcgIndirectInit = new Uint32Array(16);
    const pcgParamsData = new Uint32Array([numY, pcgBlockCount, numCamChunks, PCG_MAX_ITERS]);
    const pcgScalarsInit = new Float32Array(8);
    const pcgScalarsTmp = new Float32Array(8);
    const pcgXRZUpload = new Float32Array(Math.max(4, numY * 4));
    const pcgBlocksUpload = new Uint32Array(Math.max(4, pcgBlockCount * 4));
    const pcgBlockDataUpload = new Float32Array(Math.max(4, pcgDataLen));
    device.queue.writeBuffer(pcgParamsBuf, 0, pcgParamsData);

    // Upload static topology buffers once.
    writeTyped(device, obsStaticBuf, packed.obsStaticBufData);
    writeTyped(device, entityStaticBuf, packed.entityStaticData);
    writeTyped(device, ptPtrBuf, packed.ptPtrU32);
    writeTyped(device, imgObsListBuf, imgObsList);
    writeTyped(device, camObsListBuf, camObsList);
    if (numCamChunks > 0) {
      writeTyped(device, camChunksBuf, camChunks);
    }

    // Create bind groups once (matching explicit layouts in gpuSchurBaPipelines.ts).
    const mkBg = (entry: typeof pipelines.evalObs, items: Array<[number, GPUBuffer]>) =>
      createBindGroup(device, entry, items);

    const bgEvalObs = mkBg(pipelines.evalObs, [
      [0, uniformBuf], [1, obsStaticBuf], [2, entityStaticBuf],
      [3, sceneParamsBuf], [4, ptXyzBuf], [5, obsEvalBuf], [7, obsJyBuf], [11, wgStatsBuf],
    ]);
    const bgReducePoints = mkBg(pipelines.reducePoints, [
      [0, uniformBuf], [12, ptPtrBuf], [6, obsEvalBuf], [13, ptNormalBuf], [9, obsSBuf], [11, wgStatsBuf],
    ]);
    const bgInvertPoints = mkBg(pipelines.invertPointsAndRhsObs, [
      [0, uniformBuf], [12, ptPtrBuf], [14, ptNormalBuf], [6, obsEvalBuf],
      [15, ptVinvBuf], [9, obsSBuf], [11, wgStatsBuf],
    ]);
    const bgBuildPoseBlocks = mkBg(pipelines.buildPoseBlocks, [
      [0, uniformBuf], [2, entityStaticBuf], [17, imgObsListBuf], [1, obsStaticBuf],
      [8, obsJyBuf], [23, diagYBuf],
    ]);
    const bgBuildPoseSchurBlocks = mkBg(pipelines.buildPoseSchurBlocks, [
      [0, uniformBuf], [2, entityStaticBuf], [17, imgObsListBuf], [1, obsStaticBuf],
      [6, obsEvalBuf], [8, obsJyBuf], [16, ptVinvBuf], [22, poseBlocksBuf],
    ]);
    const bgBuildCamBlocks = mkBg(pipelines.buildCamBlocksChunked, [
      [0, uniformBuf], [19, camChunksBuf], [2, entityStaticBuf], [18, camObsListBuf],
      [1, obsStaticBuf], [8, obsJyBuf], [26, camBlockPartialsBuf],
    ]);
    const bgReducePoses = mkBg(pipelines.reducePoses, [
      [0, uniformBuf], [2, entityStaticBuf], [17, imgObsListBuf], [1, obsStaticBuf],
      [10, obsSBuf], [8, obsJyBuf], [20, outYBuf],
    ]);
    const bgReduceCams = mkBg(pipelines.reduceCamsChunked, [
      [0, uniformBuf], [19, camChunksBuf], [18, camObsListBuf], [2, entityStaticBuf],
      [1, obsStaticBuf], [10, obsSBuf], [8, obsJyBuf], [24, camPartialsBuf],
    ]);
    const bgSchurMatVec = mkBg(pipelines.schurMatVecPoints, [
      [0, uniformBuf], [12, ptPtrBuf], [1, obsStaticBuf], [2, entityStaticBuf],
      [8, obsJyBuf], [6, obsEvalBuf], [16, ptVinvBuf], [27, inYBuf], [9, obsSBuf],
    ]);
    const bgBackSub = mkBg(pipelines.backSubstituteX, [
      [0, uniformBuf], [12, ptPtrBuf], [1, obsStaticBuf], [2, entityStaticBuf],
      [8, obsJyBuf], [6, obsEvalBuf], [16, ptVinvBuf], [35, pcgXRZBuf], [29, deltaXBuf],
    ]);
    const bgModelChange = mkBg(pipelines.evalModelChange, [
      [0, uniformBuf], [1, obsStaticBuf], [2, entityStaticBuf], [6, obsEvalBuf],
      [8, obsJyBuf], [30, deltaXBuf], [35, pcgXRZBuf], [11, wgStatsBuf],
    ]);
    const bgTrialCost = mkBg(pipelines.evalTrialCost, [
      [0, uniformBuf], [1, obsStaticBuf], [2, entityStaticBuf], [3, sceneParamsBuf],
      [4, ptXyzBuf], [30, deltaXBuf], [6, obsEvalBuf], [11, wgStatsBuf],
    ]);
    const bgPcgInitSetup = mkBg(pipelines.pcgInitSetup, [
      [31, pcgParamsBuf], [32, pcgScalarsBuf], [34, pcgXRZBuf], [39, pcgIndirectBuf],
    ]);
    const bgPcgApplyBlocks = mkBg(pipelines.pcgApplyBlocks, [
      [31, pcgParamsBuf], [33, pcgScalarsBuf], [34, pcgXRZBuf], [36, pcgBlocksBuf], [37, pcgBlockDataBuf],
    ]);
    const bgPcgInitDot = mkBg(pipelines.pcgInitDot, [
      [31, pcgParamsBuf], [32, pcgScalarsBuf], [34, pcgXRZBuf], [28, inYBuf], [39, pcgIndirectBuf],
    ]);
    const bgPcgFold = mkBg(pipelines.pcgFoldApAndDot, [
      [31, pcgParamsBuf], [2, entityStaticBuf], [19, camChunksBuf], [27, inYBuf],
      [32, pcgScalarsBuf], [34, pcgXRZBuf], [21, outYBuf], [25, camPartialsBuf], [39, pcgIndirectBuf],
    ]);
    const bgPcgStepPrimal = mkBg(pipelines.pcgStepPrimal, [
      [31, pcgParamsBuf], [32, pcgScalarsBuf], [34, pcgXRZBuf], [27, inYBuf], [38, rhsYBuf], [39, pcgIndirectBuf],
    ]);
    const bgPcgStepBeta = mkBg(pipelines.pcgStepBeta, [
      [31, pcgParamsBuf], [32, pcgScalarsBuf], [35, pcgXRZBuf], [28, inYBuf], [39, pcgIndirectBuf],
    ]);

    const readBuffersF32 = async (
      reads: ReadonlyArray<{ readonly buf: GPUBuffer; readonly bytes: number; readonly dst: Float32Array }>,
    ): Promise<void> => {
      if (reads.length === 0) return;
      const mapPromises = reads.map((r) => r.buf.mapAsync(GPUMapMode.READ, 0, r.bytes));
      const settled = await Promise.allSettled(mapPromises);
      const firstErr = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected');
      try {
        if (firstErr) throw firstErr.reason;
        for (const r of reads) {
          r.dst.set(new Float32Array(r.buf.getMappedRange(0, r.bytes)));
        }
      } finally {
        for (const r of reads) {
          try {
            r.buf.unmap();
          } catch {
            /* ignore */
          }
        }
      }
    };

    const foldYFromReadback = (out: Float64Array): void => {
      if (numY === 0) return;
      for (let i = 0; i < numY; i++) out[i] = yTmpF32[i];
      if (numCamChunks > 0) {
        for (let c = 0; c < state.numCameras; c++) {
          const cLen = camFreeCols[c].length;
          if (cLen === 0) continue;
          const start = camBlockStart[c];
          for (let i = 0; i < cLen; i++) out[start + i] = 0;
        }
        for (let ch = 0; ch < numCamChunks; ch++) {
          const c = camChunkCam[ch];
          const cLen = camFreeCols[c].length;
          const start = camBlockStart[c];
          const off = ch * MAX_CAM_FREE;
          for (let i = 0; i < cLen; i++) {
            out[start + i] += camPartialsTmpF32[off + i];
          }
        }
      }
    };

    // Host Float64 / Float32 scratch arrays.
    const yTmpF32 = new Float32Array(Math.max(1, numY));
    const diagYTmpF32 = new Float32Array(Math.max(1, numY));
    const camPartialsTmpF32 = new Float32Array(Math.max(1, numCamChunks * MAX_CAM_FREE));
    const camBlockPartialsTmpF32 = new Float32Array(Math.max(1, numCamChunks * CAM_BLOCK_STRIDE));
    const poseBlocksTmpF32 = new Float32Array(Math.max(1, totalPoseBlockCells));
    const wgStatsTmpF32 = new Float32Array(maxWg * 4);
    const wgStatsTmp2F32 = new Float32Array(maxWg * 4);
    const deltaXTmpF32 = new Float32Array(numPts * 4);

    const gY = new Float64Array(numY);
    const diagY = new Float64Array(numY);
    const dampY = new Float64Array(numY);
    const rhsTermY = new Float64Array(numY);
    const rhsY = new Float64Array(numY);
    const deltaY = new Float64Array(numY);
    const schurDiag = new Float64Array(numY);

    const schurPoseBlock = new Float64Array(totalPoseBlockCells);
    const poseBlockL = new Float64Array(totalPoseBlockCells);
    const poseBlockInvD = new Float64Array(state.numImages * 6);
    const poseBlockValid = new Uint8Array(state.numImages);

    const baseCamBlock = new Float64Array(totalCamBlockCells);
    const camBlockL = new Float64Array(totalCamBlockCells);
    const camBlockInvD = new Float64Array(state.numCameras * CAMERA_PARAM_STRIDE);
    const camBlockValid = new Uint8Array(state.numCameras);

    // Evaluate Jacobians, point normals, diagY, cam blocks, and current gradient gY.
    const evaluateAtCurrent = async (): Promise<{ cost: number; meanErr: number; maxGrad: number } | null> => {
      packSceneAndPoints(
        state,
        curR,
        curTShifted,
        curParams,
        cx0,
        cy0,
        sceneParamsF32,
        curXyz,
        numPts,
        centerX,
        centerY,
        centerZ,
        ptXyzF32,
      );
      device.queue.writeBuffer(sceneParamsBuf, 0, sceneParamsF32);
      device.queue.writeBuffer(ptXyzBuf, 0, ptXyzF32);
      device.queue.writeBuffer(uniformBuf, 0, uniformsData);

      // pass1: evalObs
      // pass2: reducePoints (writes obsSRW = (wrx, wry)) + buildPoseBlocks (diagY) + buildCamBlocksChunked
      // pass3: reducePoses + reduceCamsChunked (reads split 8 B obsSR)
      const enc = device.createCommandEncoder();
      const pass1 = enc.beginComputePass();
      pass1.setPipeline(pipelines.evalObs.pipeline);
      pass1.setBindGroup(0, bgEvalObs);
      pass1.dispatchWorkgroups(numObsWg);
      pass1.end();
      enc.copyBufferToBuffer(wgStatsBuf, 0, wgStatsStage, 0, numObsWg * 16);

      const pass2 = enc.beginComputePass();
      pass2.setPipeline(pipelines.reducePoints.pipeline);
      pass2.setBindGroup(0, bgReducePoints);
      pass2.dispatchWorkgroups(numPtsWg);
      if (numY > 0 && state.numImages > 0) {
        pass2.setPipeline(pipelines.buildPoseBlocks.pipeline);
        pass2.setBindGroup(0, bgBuildPoseBlocks);
        pass2.dispatchWorkgroups(state.numImages);
      }
      if (numY > 0 && numCamChunks > 0) {
        pass2.setPipeline(pipelines.buildCamBlocksChunked.pipeline);
        pass2.setBindGroup(0, bgBuildCamBlocks);
        pass2.dispatchWorkgroups(numCamChunks);
      }
      if (numY > 0) {
        if (state.numImages > 0) {
          pass2.setPipeline(pipelines.reducePoses.pipeline);
          pass2.setBindGroup(0, bgReducePoses);
          pass2.dispatchWorkgroups(state.numImages);
        }
        if (numCamChunks > 0) {
          pass2.setPipeline(pipelines.reduceCamsChunked.pipeline);
          pass2.setBindGroup(0, bgReduceCams);
          pass2.dispatchWorkgroups(numCamChunks);
        }
      }
      pass2.end();
      enc.copyBufferToBuffer(wgStatsBuf, 0, wgStatsStage2, 0, numPtsWg * 16);

      const reads: Array<{ buf: GPUBuffer; bytes: number; dst: Float32Array }> = [
        { buf: wgStatsStage, bytes: numObsWg * 16, dst: wgStatsTmpF32 },
        { buf: wgStatsStage2, bytes: numPtsWg * 16, dst: wgStatsTmp2F32 },
      ];

      if (numY > 0) {
        enc.copyBufferToBuffer(diagYBuf, 0, diagYStage, 0, numY * 4);
        reads.push({ buf: diagYStage, bytes: numY * 4, dst: diagYTmpF32 });
        enc.copyBufferToBuffer(outYBuf, 0, outYStage, 0, numY * 4);
        reads.push({ buf: outYStage, bytes: numY * 4, dst: yTmpF32 });
        if (numCamChunks > 0) {
          enc.copyBufferToBuffer(
            camBlockPartialsBuf,
            0,
            camBlockPartialsStage,
            0,
            numCamChunks * CAM_BLOCK_STRIDE * 4,
          );
          reads.push({
            buf: camBlockPartialsStage,
            bytes: numCamChunks * CAM_BLOCK_STRIDE * 4,
            dst: camBlockPartialsTmpF32,
          });
          enc.copyBufferToBuffer(
            camPartialsBuf,
            0,
            camPartialsStage,
            0,
            numCamChunks * MAX_CAM_FREE * 4,
          );
          reads.push({
            buf: camPartialsStage,
            bytes: numCamChunks * MAX_CAM_FREE * 4,
            dst: camPartialsTmpF32,
          });
        }
      }

      device.queue.submit([enc.finish()]);
      await readBuffersF32(reads);

      let cost = 0.0;
      let errSum = 0.0;
      let validCount = 0.0;
      for (let w = 0; w < numObsWg; w++) {
        cost += wgStatsTmpF32[w * 4];
        errSum += wgStatsTmpF32[w * 4 + 1];
        validCount += wgStatsTmpF32[w * 4 + 3];
      }
      if (!Number.isFinite(cost)) {
        return null;
      }

      let maxGrad = 0.0;
      for (let w = 0; w < numPtsWg; w++) {
        const g = wgStatsTmp2F32[w * 4 + 2];
        if (g > maxGrad) maxGrad = g;
      }

      if (numY > 0) {
        for (let i = 0; i < numY; i++) diagY[i] = diagYTmpF32[i];

        if (numCamChunks > 0) {
          baseCamBlock.fill(0);
          for (let ch = 0; ch < numCamChunks; ch++) {
            const c = camChunkCam[ch];
            const cLen = camFreeCols[c].length;
            const cOff = camBlockOff[c];
            const pOff = ch * CAM_BLOCK_STRIDE;
            let tIdx = 0;
            for (let j = 0; j < cLen; j++) {
              for (let i = 0; i <= j; i++) {
                baseCamBlock[cOff + j * cLen + i] += camBlockPartialsTmpF32[pOff + tIdx];
                tIdx += 1;
              }
            }
          }
          for (let c = 0; c < state.numCameras; c++) {
            const cLen = camFreeCols[c].length;
            if (cLen === 0) continue;
            const start = camBlockStart[c];
            const cOff = camBlockOff[c];
            for (let i = 0; i < cLen; i++) {
              diagY[start + i] = baseCamBlock[cOff + i * cLen + i];
            }
          }
        }

        foldYFromReadback(gY);
        for (let i = 0; i < numY; i++) {
          const a = Math.abs(gY[i]);
          if (a > maxGrad) maxGrad = a;
        }
      }

      return {
        cost,
        meanErr: validCount > 0 ? errSum / validCount : 0,
        maxGrad,
      };
    };

    const buildPreconditioner = (): void => {
      // True Schur-Jacobi pose blocks (U_ii - sum W_ip V_p^-1 W_ip^T) computed on GPU.
      poseBlockL.set(schurPoseBlock);
      for (let img = 0; img < state.numImages; img++) {
        const k = imgPoseLen[img];
        if (k === 0) continue;
        const start = imgPoseStart[img];
        const off = poseBlockOff[img];
        for (let i = 0; i < k; i++) {
          const d = poseBlockL[off + i * k + i] + dampY[start + i];
          schurDiag[start + i] = d > 1e-12 && Number.isFinite(d) ? 1.0 / d : schurDiag[start + i];
        }
        poseBlockValid[img] = factorBlockInPlace(
          poseBlockL,
          off,
          poseBlockInvD,
          img * 6,
          k,
          dampY,
          start,
        )
          ? 1
          : 0;
      }
      if (baseCamBlock.length > 0) {
        camBlockL.set(baseCamBlock);
        for (let c = 0; c < state.numCameras; c++) {
          const cLen = camFreeCols[c].length;
          if (cLen === 0) continue;
          const start = camBlockStart[c];
          const cOff = camBlockOff[c];
          camBlockValid[c] = factorBlockInPlace(
            camBlockL,
            cOff,
            camBlockInvD,
            c * CAMERA_PARAM_STRIDE,
            cLen,
            dampY,
            start,
          )
            ? 1
            : 0;
        }
      }
    };

    // Normalize rhsY by 1/||rhsY|| before uploading to GPU PCG to prevent f32 dot underflow/overflow.
    // Returns the scale factor r0Norm (0 if rhsY == 0), or -1 on solver failure.
    const solvePcgGpu = async (): Promise<number> => {
      let maxAbsRhs = 0;
      for (let i = 0; i < numY; i++) {
        const d = diagY[i] + dampY[i];
        schurDiag[i] = d > 1e-12 ? 1.0 / d : 1.0;
        const a = Math.abs(rhsY[i]);
        if (!Number.isFinite(a)) return -1;
        if (a > maxAbsRhs) maxAbsRhs = a;
      }
      if (maxAbsRhs === 0) {
        deltaY.fill(0);
        return 0;
      }
      let scaledSq = 0;
      for (let i = 0; i < numY; i++) {
        const s = rhsY[i] / maxAbsRhs;
        scaledSq += s * s;
      }
      const r0Norm = maxAbsRhs * Math.sqrt(scaledSq);
      if (!Number.isFinite(r0Norm) || r0Norm <= 1e-12) {
        deltaY.fill(0);
        return 0;
      }
      const invR0Norm = 1.0 / r0Norm;

      for (let i = 0; i < numY; i++) {
        const rNormed = rhsY[i] * invR0Norm;
        yTmpF32[i] = rNormed;
        pcgXRZUpload[i * 4] = 0;
        pcgXRZUpload[i * 4 + 1] = rNormed;
        pcgXRZUpload[i * 4 + 2] = 0;
        pcgXRZUpload[i * 4 + 3] = dampY[i];
      }

      buildPreconditioner();
      const dOff = packPcgPreconditioner(
        state.numImages,
        state.numCameras,
        prob,
        poseBlockValid,
        poseBlockL,
        poseBlockInvD,
        camBlockValid,
        camBlockL,
        camBlockInvD,
        schurDiag,
        pcgBlocksUpload,
        pcgBlockDataUpload,
      );
      if (pcgBlockCount > 0) {
        writeTyped(device, pcgBlocksBuf, pcgBlocksUpload.subarray(0, pcgBlockCount * 4));
        writeTyped(device, pcgBlockDataBuf, pcgBlockDataUpload.subarray(0, Math.max(4, dOff)));
      }

      // Normalized initial residual has ||r_0||^2 = 1.0.
      const rTolSq = PCG_REL_TOL * PCG_REL_TOL;
      pcgScalarsInit.fill(0);
      pcgScalarsInit[3] = rTolSq;
      writeTyped(device, pcgScalarsBuf, pcgScalarsInit);
      writeTyped(device, pcgXRZBuf, pcgXRZUpload.subarray(0, numY * 4));
      writeTyped(device, rhsYBuf, yTmpF32.subarray(0, numY));

      pcgIndirectInit[0] = numPtsWg;
      pcgIndirectInit[1] = 1;
      pcgIndirectInit[2] = 1;
      pcgIndirectInit[3] = 0;
      pcgIndirectInit[4] = state.numImages;
      pcgIndirectInit[5] = 1;
      pcgIndirectInit[6] = 1;
      pcgIndirectInit[7] = 0;
      pcgIndirectInit[8] = numCamChunks;
      pcgIndirectInit[9] = 1;
      pcgIndirectInit[10] = 1;
      pcgIndirectInit[11] = 0;
      pcgIndirectInit[12] = numBlockWg;
      pcgIndirectInit[13] = 1;
      pcgIndirectInit[14] = 1;
      pcgIndirectInit[15] = state.numImages; // read by pcgFoldApAndDot to locate camStatic in entityStatic
      writeTyped(device, pcgIndirectBuf, pcgIndirectInit);

      // Between PCG batches, read back ONLY 32 B pcgScalarsStage (not 16*Y pcgXRZ).
      for (let batchStart = 0; batchStart < PCG_MAX_ITERS; batchStart += PCG_BATCH) {
        const batchCount = Math.min(PCG_BATCH, PCG_MAX_ITERS - batchStart);
        const enc = device.createCommandEncoder();
        const pass = enc.beginComputePass();
        if (batchStart === 0) {
          pass.setPipeline(pipelines.pcgInitSetup.pipeline);
          pass.setBindGroup(0, bgPcgInitSetup);
          pass.dispatchWorkgroups(1);
          if (numBlockWg > 0) {
            pass.setPipeline(pipelines.pcgApplyBlocks.pipeline);
            pass.setBindGroup(0, bgPcgApplyBlocks);
            pass.dispatchWorkgroupsIndirect(pcgIndirectBuf, 48);
          }
          pass.setPipeline(pipelines.pcgInitDot.pipeline);
          pass.setBindGroup(0, bgPcgInitDot);
          pass.dispatchWorkgroups(1);
        }
        for (let b = 0; b < batchCount; b++) {
          pass.setPipeline(pipelines.schurMatVecPoints.pipeline);
          pass.setBindGroup(0, bgSchurMatVec);
          pass.dispatchWorkgroupsIndirect(pcgIndirectBuf, 0);
          if (state.numImages > 0) {
            pass.setPipeline(pipelines.reducePoses.pipeline);
            pass.setBindGroup(0, bgReducePoses);
            pass.dispatchWorkgroupsIndirect(pcgIndirectBuf, 16);
          }
          if (numCamChunks > 0) {
            pass.setPipeline(pipelines.reduceCamsChunked.pipeline);
            pass.setBindGroup(0, bgReduceCams);
            pass.dispatchWorkgroupsIndirect(pcgIndirectBuf, 32);
          }
          pass.setPipeline(pipelines.pcgFoldApAndDot.pipeline);
          pass.setBindGroup(0, bgPcgFold);
          pass.dispatchWorkgroups(1);
          pass.setPipeline(pipelines.pcgStepPrimal.pipeline);
          pass.setBindGroup(0, bgPcgStepPrimal);
          pass.dispatchWorkgroups(1);
          if (numBlockWg > 0) {
            pass.setPipeline(pipelines.pcgApplyBlocks.pipeline);
            pass.setBindGroup(0, bgPcgApplyBlocks);
            pass.dispatchWorkgroupsIndirect(pcgIndirectBuf, 48);
          }
          pass.setPipeline(pipelines.pcgStepBeta.pipeline);
          pass.setBindGroup(0, bgPcgStepBeta);
          pass.dispatchWorkgroups(1);
        }
        pass.end();
        enc.copyBufferToBuffer(pcgScalarsBuf, 0, pcgScalarsStage, 0, 32);
        device.queue.submit([enc.finish()]);
        await readBuffersF32([{ buf: pcgScalarsStage, bytes: 32, dst: pcgScalarsTmp }]);
        if (pcgScalarsTmp[4] > 0.5) break;
      }

      if (!Number.isFinite(pcgScalarsTmp[7]) || pcgScalarsTmp[7] > 0.5) return -1;

      // Defer pcgXRZBuf readback into the backSubstituteX + evalModelChange submit
      // to eliminate one GPU submit and full CPU-GPU sync stall per LM iteration.
      return r0Norm;
    };

    const intrinsicsChanged =
      options.refineFocalLength || options.refinePrincipalPoint || options.refineExtraParams;
    const initialBogusCam = new Uint8Array(state.numCameras);
    if (intrinsicsChanged) {
      for (let c = 0; c < state.numCameras; c++) {
        if (camFreeCols[c].length === 0 || options.constantCamera?.[c]) continue;
        if (
          hasBogusCameraParams(
            curParams,
            c,
            state.cameraModel[c],
            state.cameraWidth[c],
            state.cameraHeight[c],
          )
        ) {
          initialBogusCam[c] = 1;
        }
      }
    }

    let curEval = await evaluateAtCurrent();
    if (!curEval) return null;

    if (curEval.maxGrad <= gradientTolerance) {
      return {
        iterations: 0,
        initialCost,
        finalCost: initialCost,
        numObservations: numObs,
        meanReprojErrorPx: exactInitial.meanErr,
        converged: true,
      };
    }

    // LM damping schedule matching schurBa.ts (initialLambda = 1e-4 -> radius = 1e4).
    let radius = 1e4;
    let decreaseFactor = 2.0;
    let invalidSteps = 0;
    let iterations = 0;
    let acceptedSteps = 0;
    let converged = false;

    while (iterations < options.maxIterations) {
      iterations += 1;

      // 1+2. Invert damped V_p, build exact Schur-Jacobi pose blocks, reduce rhsY = -gY + W V^-1 gX.
      uniformsF32[6] = 1.0 / radius;
      device.queue.writeBuffer(uniformBuf, 0, uniformsData);

      let enc = device.createCommandEncoder();
      let pass = enc.beginComputePass();
      pass.setPipeline(pipelines.invertPointsAndRhsObs.pipeline);
      pass.setBindGroup(0, bgInvertPoints);
      pass.dispatchWorkgroups(numPtsWg);
      if (numY > 0) {
        if (state.numImages > 0) {
          pass.setPipeline(pipelines.buildPoseSchurBlocks.pipeline);
          pass.setBindGroup(0, bgBuildPoseSchurBlocks);
          pass.dispatchWorkgroups(state.numImages);
          pass.setPipeline(pipelines.reducePoses.pipeline);
          pass.setBindGroup(0, bgReducePoses);
          pass.dispatchWorkgroups(state.numImages);
        }
        if (numCamChunks > 0) {
          pass.setPipeline(pipelines.reduceCamsChunked.pipeline);
          pass.setBindGroup(0, bgReduceCams);
          pass.dispatchWorkgroups(numCamChunks);
        }
      }
      pass.end();
      enc.copyBufferToBuffer(wgStatsBuf, 0, wgStatsStage, 0, numPtsWg * 16);

      const invReads: Array<{ buf: GPUBuffer; bytes: number; dst: Float32Array }> = [
        { buf: wgStatsStage, bytes: numPtsWg * 16, dst: wgStatsTmpF32 },
      ];
      if (numY > 0) {
        if (totalPoseBlockCells > 0) {
          enc.copyBufferToBuffer(poseBlocksBuf, 0, poseBlocksStage, 0, totalPoseBlockCells * 4);
          invReads.push({ buf: poseBlocksStage, bytes: totalPoseBlockCells * 4, dst: poseBlocksTmpF32 });
        }
        enc.copyBufferToBuffer(outYBuf, 0, outYStage, 0, numY * 4);
        invReads.push({ buf: outYStage, bytes: numY * 4, dst: yTmpF32 });
        if (numCamChunks > 0) {
          enc.copyBufferToBuffer(camPartialsBuf, 0, camPartialsStage, 0, numCamChunks * MAX_CAM_FREE * 4);
          invReads.push({ buf: camPartialsStage, bytes: numCamChunks * MAX_CAM_FREE * 4, dst: camPartialsTmpF32 });
        }
      }
      device.queue.submit([enc.finish()]);
      await readBuffersF32(invReads);

      let vSingular = false;
      for (let w = 0; w < numPtsWg; w++) {
        if (wgStatsTmpF32[w * 4 + 3] > 0.5) {
          vSingular = true;
          break;
        }
      }
      if (vSingular) {
        invalidSteps += 1;
        radius /= decreaseFactor;
        decreaseFactor *= 2.0;
        if (invalidSteps >= 10 || radius < 1e-32) break;
        continue;
      }

      if (numY > 0) {
        if (totalPoseBlockCells > 0) {
          for (let i = 0; i < totalPoseBlockCells; i++) schurPoseBlock[i] = poseBlocksTmpF32[i];
        }
        foldYFromReadback(rhsTermY);
        for (let i = 0; i < numY; i++) {
          dampY[i] = lmDampDiagonal(diagY[i]) / radius;
          rhsY[i] = -gY[i] + rhsTermY[i];
        }
      }

      // 3. Solve Schur complement S * deltaY = rhsY with resident-GPU batched PCG.
      const pcgScale = numY === 0 ? 0 : await solvePcgGpu();
      if (pcgScale < 0) {
        invalidSteps += 1;
        radius /= decreaseFactor;
        decreaseFactor *= 2.0;
        if (invalidSteps >= 10 || radius < 1e-32) break;
        continue;
      }

      // 4+5. Fused back-substitute deltaX + predicted model decrease in one submit.
      //      Reads pcgXRZ[i].x * pcgScale directly (eliminates inYBuf re-upload).
      uniformsF32[8] = pcgScale;
      device.queue.writeBuffer(uniformBuf, 0, uniformsData);

      enc = device.createCommandEncoder();
      pass = enc.beginComputePass();
      pass.setPipeline(pipelines.backSubstituteX.pipeline);
      pass.setBindGroup(0, bgBackSub);
      pass.dispatchWorkgroups(numPtsWg);
      pass.setPipeline(pipelines.evalModelChange.pipeline);
      pass.setBindGroup(0, bgModelChange);
      pass.dispatchWorkgroups(numObsWg);
      pass.end();
      enc.copyBufferToBuffer(wgStatsBuf, 0, wgStatsStage2, 0, numObsWg * 16);
      const stepReads: Array<{ buf: GPUBuffer; bytes: number; dst: Float32Array }> = [
        { buf: wgStatsStage2, bytes: numObsWg * 16, dst: wgStatsTmp2F32 },
      ];
      const readPcgXrz = numY > 0 && pcgScale > 0;
      if (readPcgXrz) {
        enc.copyBufferToBuffer(pcgXRZBuf, 0, pcgXRZStage, 0, numY * 16);
        stepReads.push({ buf: pcgXRZStage, bytes: numY * 16, dst: pcgXRZUpload });
      }
      device.queue.submit([enc.finish()]);
      await readBuffersF32(stepReads);

      let dxBad = false;
      if (readPcgXrz) {
        for (let i = 0; i < numY; i++) {
          const v = pcgXRZUpload[i * 4] * pcgScale;
          if (!Number.isFinite(v)) {
            dxBad = true;
            break;
          }
          deltaY[i] = v;
        }
      } else if (numY > 0) {
        deltaY.fill(0);
      }
      let rJd = 0.0;
      let jdSq = 0.0;
      if (!dxBad) {
        for (let w = 0; w < numObsWg; w++) {
          if (wgStatsTmp2F32[w * 4 + 3] > 0.5) {
            dxBad = true;
            break;
          }
          rJd += wgStatsTmp2F32[w * 4];
          jdSq += wgStatsTmp2F32[w * 4 + 1];
        }
      }
      if (dxBad) {
        invalidSteps += 1;
        radius /= decreaseFactor;
        decreaseFactor *= 2.0;
        if (invalidSteps >= 10 || radius < 1e-32) break;
        continue;
      }
      invalidSteps = 0;
      const modelChange = -(rJd + 0.5 * jdSq);

      // 6. Apply candidate pose/camera update in Float64 on host.
      candR.set(curR);
      candTShifted.set(curTShifted);
      candParams.set(curParams);
      for (let i = 0; i < state.numImages; i++) {
        if (!usedImg[i]) continue;
        const pi = i * 6;
        const i0 = poseParamIdx[pi];
        const i1 = poseParamIdx[pi + 1];
        const i2 = poseParamIdx[pi + 2];
        const wx = i0 >= 0 ? deltaY[i0] : 0;
        const wy = i1 >= 0 ? deltaY[i1] : 0;
        const wz = i2 >= 0 ? deltaY[i2] : 0;
        if (wx !== 0 || wy !== 0 || wz !== 0) {
          so3LeftMultiply(wx, wy, wz, curR, i * 9, candR, i * 9);
        }
        const i3 = poseParamIdx[pi + 3];
        const i4 = poseParamIdx[pi + 4];
        const i5 = poseParamIdx[pi + 5];
        if (i3 >= 0) candTShifted[i * 3] += deltaY[i3];
        if (i4 >= 0) candTShifted[i * 3 + 1] += deltaY[i4];
        if (i5 >= 0) candTShifted[i * 3 + 2] += deltaY[i5];
      }
      for (let c = 0; c < state.numCameras; c++) {
        const freeCols = camFreeCols[c];
        for (let j = 0; j < freeCols.length; j++) {
          const col = freeCols[j];
          const gi = camParamIdx[c * CAMERA_PARAM_STRIDE + col];
          if (gi >= 0) candParams[c * CAMERA_PARAM_STRIDE + col] += deltaY[gi];
        }
      }

      let hasBogusCand = false;
      if (intrinsicsChanged) {
        for (let c = 0; c < state.numCameras; c++) {
          if (camFreeCols[c].length === 0 || options.constantCamera?.[c] || initialBogusCam[c]) {
            continue;
          }
          if (
            hasBogusCameraParams(
              candParams,
              c,
              state.cameraModel[c],
              state.cameraWidth[c],
              state.cameraHeight[c],
            )
          ) {
            hasBogusCand = true;
            break;
          }
        }
      }
      if (hasBogusCand) {
        radius /= decreaseFactor;
        decreaseFactor *= 2.0;
        if (radius < 1e-32) break;
        continue;
      }

      // 7. Evaluate candidate Soft-L1 cost & validity on GPU (NO speculative deltaX readback).
      packSceneParamsShifted(state, candR, candTShifted, candParams, cx0, cy0, sceneParamsF32);
      device.queue.writeBuffer(sceneParamsBuf, 0, sceneParamsF32);

      enc = device.createCommandEncoder();
      pass = enc.beginComputePass();
      pass.setPipeline(pipelines.evalTrialCost.pipeline);
      pass.setBindGroup(0, bgTrialCost);
      pass.dispatchWorkgroups(numObsWg);
      pass.end();
      enc.copyBufferToBuffer(wgStatsBuf, 0, wgStatsStage, 0, numObsWg * 16);
      device.queue.submit([enc.finish()]);
      await readBuffersF32([{ buf: wgStatsStage, bytes: numObsWg * 16, dst: wgStatsTmpF32 }]);

      let candCost = 0.0;
      let trialInvalid = false;
      for (let w = 0; w < numObsWg; w++) {
        if (wgStatsTmpF32[w * 4 + 3] > 0.5) {
          trialInvalid = true;
          break;
        }
        candCost += wgStatsTmpF32[w * 4];
      }
      if (trialInvalid || !Number.isFinite(candCost)) {
        radius /= decreaseFactor;
        decreaseFactor *= 2.0;
        if (radius < 1e-32) break;
        continue;
      }

      const costDiff = curEval.cost - candCost;
      const quality = modelChange > 0 ? costDiff / modelChange : -1.0;

      if (quality > 1e-3) {
        // Read deltaXBuf ONLY when the LM step is accepted!
        const dxEnc = device.createCommandEncoder();
        dxEnc.copyBufferToBuffer(deltaXBuf, 0, deltaXStage, 0, numPts * 16);
        device.queue.submit([dxEnc.finish()]);
        await readBuffersF32([{ buf: deltaXStage, bytes: numPts * 16, dst: deltaXTmpF32 }]);

        let xFinite = true;
        for (let p = 0; p < numPts; p++) {
          const nx = curXyz[p * 3] + deltaXTmpF32[p * 4];
          const ny = curXyz[p * 3 + 1] + deltaXTmpF32[p * 4 + 1];
          const nz = curXyz[p * 3 + 2] + deltaXTmpF32[p * 4 + 2];
          if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
            xFinite = false;
            break;
          }
          candXyz[p * 3] = nx;
          candXyz[p * 3 + 1] = ny;
          candXyz[p * 3 + 2] = nz;
        }
        if (!xFinite) return null;

        acceptedSteps += 1;
        curR.set(candR);
        curTShifted.set(candTShifted);
        curParams.set(candParams);
        curXyz.set(candXyz);

        const funcConverged =
          Math.abs(costDiff) <= options.functionTolerance * Math.max(1e-12, curEval.cost);
        if (funcConverged || iterations >= options.maxIterations) {
          if (funcConverged) converged = true;
          break;
        }

        curEval = await evaluateAtCurrent();
        if (!curEval) return null;

        const twoQm1 = 2.0 * quality - 1.0;
        const factor = Math.max(1.0 / 3.0, 1.0 - twoQm1 * twoQm1 * twoQm1);
        radius = Math.min(radius / factor, 1e16);
        decreaseFactor = 2.0;

        if (curEval.maxGrad <= gradientTolerance) {
          converged = true;
          break;
        }
      } else {
        radius /= decreaseFactor;
        decreaseFactor *= 2.0;
        if (radius < 1e-32) break;
      }
    }

    // Convert shifted translations back to world frame in Float64.
    const finalTWorld = new Float64Array(curTWorld);
    if (acceptedSteps > 0) {
      for (let i = 0; i < state.numImages; i++) {
        if (!usedImg[i]) continue;
        const ro = i * 9;
        const to = i * 3;
        finalTWorld[to] =
          curTShifted[to] -
          (curR[ro] * centerX + curR[ro + 1] * centerY + curR[ro + 2] * centerZ);
        finalTWorld[to + 1] =
          curTShifted[to + 1] -
          (curR[ro + 3] * centerX + curR[ro + 4] * centerY + curR[ro + 5] * centerZ);
        finalTWorld[to + 2] =
          curTShifted[to + 2] -
          (curR[ro + 6] * centerX + curR[ro + 7] * centerY + curR[ro + 8] * centerZ);
      }

      state.rotation.set(curR);
      state.translation.set(finalTWorld);
      if (intrinsicsChanged) {
        state.cameraParams.set(curParams);
        state.raysDirty = true;
      }
      for (let i = 0; i < numPts; i++) {
        const orig = activePts[i] * 3;
        state.xyz[orig] = curXyz[i * 3];
        state.xyz[orig + 1] = curXyz[i * 3 + 1];
        state.xyz[orig + 2] = curXyz[i * 3 + 2];
      }
    }

    const finalExact = computeExactCostAndMeanErr(
      state,
      prob,
      curR,
      finalTWorld,
      curParams,
      curXyz,
    );

    return {
      iterations,
      initialCost,
      finalCost: finalExact.cost,
      numObservations: numObs,
      meanReprojErrorPx: finalExact.meanErr,
      converged,
    };
  } catch {
    return null;
  } finally {
    for (const buf of createdBuffers) {
      try {
        buf.destroy();
      } catch {
        /* ignore */
      }
    }
  }
}
