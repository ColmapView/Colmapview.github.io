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
  );
  if (!checkGpuLimits(device.limits, sizes, maxWg, state.numImages, numCamChunks)) {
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
    const uniformBuf = makeBuf('uniforms', 32, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    const obsStaticBuf = makeBuf('obsStatic', sizes.obsStaticBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const imgStaticBuf = makeBuf('imgStatic', sizes.imgStaticBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const camStaticBuf = makeBuf('camStatic', sizes.camStaticBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const sceneParamsBuf = makeBuf('sceneParams', sizes.sceneParamsBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const ptXyzBuf = makeBuf('ptXyz', sizes.ptXyzBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const obsEvalBuf = makeBuf('obsEval', sizes.obsEvalBytes, GPUBufferUsage.STORAGE);
    const obsJyBuf = makeBuf('obsJy', sizes.obsJyBytes, GPUBufferUsage.STORAGE);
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
    const { pcgBlockCount, pcgDataLen } = buildPcgBlockMetadata(
      state.numImages,
      state.numCameras,
      imgPoseLen,
      camFreeCols,
    );
    const pcgParamsBuf = makeBuf('pcgParams', 16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    const pcgScalarsBuf = makeBuf('pcgScalars', 32, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
    const pcgScalarsStage = makeBuf('pcgScalarsStage', 32, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const pcgXRZBuf = makeBuf('pcgXRZ', Math.max(16, numY * 16), GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
    const pcgXRZStage = makeBuf('pcgXRZStage', Math.max(16, numY * 16), GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const pcgBlocksBuf = makeBuf('pcgBlocks', Math.max(16, pcgBlockCount * 16), GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const pcgBlockDataBuf = makeBuf('pcgBlockData', Math.max(16, pcgDataLen * 4), GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const rhsYBuf = makeBuf('rhsY', sizes.vecYBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const pcgIndirectBuf = makeBuf('pcgIndirect', 48, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST);
    const pcgIndirectInit = new Uint32Array(12);
    const pcgParamsData = new Uint32Array([numY, pcgBlockCount, numCamChunks, PCG_MAX_ITERS]);
    const pcgScalarsInit = new Float32Array(8);
    const pcgScalarsTmp = new Float32Array(8);
    const pcgXRZUpload = new Float32Array(Math.max(4, numY * 4));
    const pcgBlocksUpload = new Uint32Array(Math.max(4, pcgBlockCount * 4));
    const pcgBlockDataUpload = new Float32Array(Math.max(4, pcgDataLen));
    device.queue.writeBuffer(pcgParamsBuf, 0, pcgParamsData);

    // Upload static topology buffers once.
    writeTyped(device, obsStaticBuf, packed.obsStaticBufData);
    writeTyped(device, imgStaticBuf, packed.imgStaticData);
    writeTyped(device, camStaticBuf, packed.camStaticData);
    writeTyped(device, ptPtrBuf, packed.ptPtrU32);
    writeTyped(device, imgObsListBuf, imgObsList);
    writeTyped(device, camObsListBuf, camObsList);
    if (numCamChunks > 0) {
      writeTyped(device, camChunksBuf, camChunks);
    }

    // Create bind groups once (matching explicit layouts).
    const mkBg = (entry: typeof pipelines.evalObs, items: Array<[number, GPUBuffer]>) =>
      createBindGroup(device, entry, items);

    const bgEvalObs = mkBg(pipelines.evalObs, [
      [0, uniformBuf], [1, obsStaticBuf], [2, imgStaticBuf], [3, camStaticBuf],
      [4, sceneParamsBuf], [5, ptXyzBuf], [6, obsEvalBuf], [7, obsJyBuf], [8, wgStatsBuf],
    ]);
    const bgReducePoints = mkBg(pipelines.reducePoints, [
      [0, uniformBuf], [9, ptPtrBuf], [10, obsEvalBuf], [11, ptNormalBuf], [8, wgStatsBuf],
    ]);
    const bgInvertPoints = mkBg(pipelines.invertPointsAndRhsObs, [
      [0, uniformBuf], [9, ptPtrBuf], [12, ptNormalBuf], [13, ptVinvBuf], [6, obsEvalBuf], [8, wgStatsBuf],
    ]);
    const bgBuildPoseBlocks = mkBg(pipelines.buildPoseBlocks, [
      [0, uniformBuf], [2, imgStaticBuf], [16, imgObsListBuf], [1, obsStaticBuf],
      [10, obsEvalBuf], [15, obsJyBuf], [20, poseBlocksBuf], [21, diagYBuf],
    ]);
    const bgBuildCamBlocks = mkBg(pipelines.buildCamBlocksChunked, [
      [0, uniformBuf], [18, camChunksBuf], [3, camStaticBuf], [17, camObsListBuf],
      [1, obsStaticBuf], [2, imgStaticBuf], [10, obsEvalBuf], [15, obsJyBuf], [23, camBlockPartialsBuf],
    ]);
    const bgReducePoses = mkBg(pipelines.reducePoses, [
      [0, uniformBuf], [2, imgStaticBuf], [16, imgObsListBuf], [1, obsStaticBuf],
      [10, obsEvalBuf], [15, obsJyBuf], [19, outYBuf],
    ]);
    const bgReduceCams = mkBg(pipelines.reduceCamsChunked, [
      [0, uniformBuf], [18, camChunksBuf], [17, camObsListBuf], [3, camStaticBuf],
      [1, obsStaticBuf], [2, imgStaticBuf], [10, obsEvalBuf], [15, obsJyBuf], [22, camPartialsBuf],
    ]);
    const bgSchurMatVec = mkBg(pipelines.schurMatVecPoints, [
      [0, uniformBuf], [9, ptPtrBuf], [1, obsStaticBuf], [15, obsJyBuf],
      [14, ptVinvBuf], [24, inYBuf], [6, obsEvalBuf],
    ]);
    const bgBackSub = mkBg(pipelines.backSubstituteX, [
      [0, uniformBuf], [9, ptPtrBuf], [1, obsStaticBuf], [15, obsJyBuf],
      [10, obsEvalBuf], [14, ptVinvBuf], [24, inYBuf], [25, deltaXBuf], [8, wgStatsBuf],
    ]);
    const bgModelChange = mkBg(pipelines.evalModelChange, [
      [0, uniformBuf], [1, obsStaticBuf], [10, obsEvalBuf], [15, obsJyBuf],
      [26, deltaXBuf], [24, inYBuf], [8, wgStatsBuf],
    ]);
    const bgTrialCost = mkBg(pipelines.evalTrialCost, [
      [0, uniformBuf], [1, obsStaticBuf], [3, camStaticBuf], [4, sceneParamsBuf],
      [5, ptXyzBuf], [26, deltaXBuf], [10, obsEvalBuf], [8, wgStatsBuf],
    ]);
    const bgPcgInit = mkBg(pipelines.pcgInit, [
      [27, pcgParamsBuf], [28, pcgScalarsBuf], [29, pcgXRZBuf],
      [31, inYBuf], [32, pcgBlocksBuf], [33, pcgBlockDataBuf], [36, pcgIndirectBuf],
    ]);
    const bgPcgFold = mkBg(pipelines.pcgFoldApAndDot, [
      [27, pcgParamsBuf], [3, camStaticBuf], [18, camChunksBuf], [24, inYBuf],
      [28, pcgScalarsBuf], [29, pcgXRZBuf], [30, outYBuf], [34, camPartialsBuf], [36, pcgIndirectBuf],
    ]);
    const bgPcgStep = mkBg(pipelines.pcgStepUpdate, [
      [27, pcgParamsBuf], [28, pcgScalarsBuf], [29, pcgXRZBuf],
      [31, inYBuf], [32, pcgBlocksBuf], [33, pcgBlockDataBuf], [35, rhsYBuf], [36, pcgIndirectBuf],
    ]);

    const readBuffersF32 = async (
      reads: ReadonlyArray<{ readonly buf: GPUBuffer; readonly bytes: number; readonly dst: Float32Array }>,
    ): Promise<void> => {
      if (reads.length === 0) return;
      await Promise.all(reads.map((r) => r.buf.mapAsync(GPUMapMode.READ, 0, r.bytes)));
      try {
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

    const basePoseBlock = new Float64Array(totalPoseBlockCells);
    const poseBlockL = new Float64Array(totalPoseBlockCells);
    const poseBlockInvD = new Float64Array(state.numImages * 6);
    const poseBlockValid = new Uint8Array(state.numImages);

    const baseCamBlock = new Float64Array(totalCamBlockCells);
    const camBlockL = new Float64Array(totalCamBlockCells);
    const camBlockInvD = new Float64Array(state.numCameras * CAMERA_PARAM_STRIDE);
    const camBlockValid = new Uint8Array(state.numCameras);

    // Evaluate Jacobians, normal equations, block-Jacobi preconditioner, and current cost.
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

      // Fused single submit: evalObs -> reducePoints + pose/cam blocks + pose/cam rhs reductions.
      // `evalObs` initializes obsEval.s = (wrx, wry); all downstream kernels read obsEval/obsJy disjointly.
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
        pass2.setPipeline(pipelines.reducePoses.pipeline);
        pass2.setBindGroup(0, bgReducePoses);
        pass2.dispatchWorkgroups(state.numImages);
      }
      if (numY > 0 && numCamChunks > 0) {
        pass2.setPipeline(pipelines.buildCamBlocksChunked.pipeline);
        pass2.setBindGroup(0, bgBuildCamBlocks);
        pass2.dispatchWorkgroups(numCamChunks);
        pass2.setPipeline(pipelines.reduceCamsChunked.pipeline);
        pass2.setBindGroup(0, bgReduceCams);
        pass2.dispatchWorkgroups(numCamChunks);
      }
      pass2.end();

      enc.copyBufferToBuffer(wgStatsBuf, 0, wgStatsStage2, 0, numPtsWg * 16);
      const reads: Array<{ buf: GPUBuffer; bytes: number; dst: Float32Array }> = [
        { buf: wgStatsStage, bytes: numObsWg * 16, dst: wgStatsTmpF32 },
        { buf: wgStatsStage2, bytes: numPtsWg * 16, dst: wgStatsTmp2F32 },
      ];
      if (numY > 0) {
        if (totalPoseBlockCells > 0) {
          enc.copyBufferToBuffer(poseBlocksBuf, 0, poseBlocksStage, 0, totalPoseBlockCells * 4);
          reads.push({ buf: poseBlocksStage, bytes: totalPoseBlockCells * 4, dst: poseBlocksTmpF32 });
        }
        enc.copyBufferToBuffer(diagYBuf, 0, diagYStage, 0, numY * 4);
        // Copy outY into outYStage and wait for diagY separately since both share yTmpF32? Use a local view after copy.
        reads.push({ buf: diagYStage, bytes: numY * 4, dst: yTmpF32 });
        enc.copyBufferToBuffer(outYBuf, 0, outYStage, 0, numY * 4);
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
      const outYReadPromise = numY > 0 ? outYStage.mapAsync(GPUMapMode.READ, 0, numY * 4) : null;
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
        if (outYReadPromise) {
          await outYReadPromise.catch(() => {});
          try { outYStage.unmap(); } catch { /* ignore */ }
        }
        return null;
      }

      let maxGrad = 0.0;
      for (let w = 0; w < numPtsWg; w++) {
        const g = wgStatsTmp2F32[w * 4 + 2];
        if (g > maxGrad) maxGrad = g;
      }

      if (numY > 0) {
        if (totalPoseBlockCells > 0) {
          for (let i = 0; i < totalPoseBlockCells; i++) basePoseBlock[i] = poseBlocksTmpF32[i];
        }
        for (let i = 0; i < numY; i++) diagY[i] = yTmpF32[i];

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

        await outYReadPromise;
        try {
          yTmpF32.set(new Float32Array(outYStage.getMappedRange(0, numY * 4)));
        } finally {
          try { outYStage.unmap(); } catch { /* ignore */ }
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
      poseBlockL.set(basePoseBlock);
      for (let img = 0; img < state.numImages; img++) {
        const k = imgPoseLen[img];
        if (k === 0) continue;
        poseBlockValid[img] = factorBlockInPlace(
          poseBlockL,
          poseBlockOff[img],
          poseBlockInvD,
          img * 6,
          k,
          dampY,
          imgPoseStart[img],
        )
          ? 1
          : 0;
      }
      if (baseCamBlock.length > 0) {
        camBlockL.set(baseCamBlock);
        for (let c = 0; c < state.numCameras; c++) {
          const cLen = camFreeCols[c].length;
          if (cLen === 0) continue;
          camBlockValid[c] = factorBlockInPlace(
            camBlockL,
            camBlockOff[c],
            camBlockInvD,
            c * CAMERA_PARAM_STRIDE,
            cLen,
            dampY,
            camBlockStart[c],
          )
            ? 1
            : 0;
        }
      }
    };

    const solvePcgGpu = async (): Promise<boolean> => {
      let r0NormSq = 0;
      for (let i = 0; i < numY; i++) {
        const d = diagY[i] + dampY[i];
        schurDiag[i] = d > 1e-12 ? 1.0 / d : 1.0;
        const ri = rhsY[i];
        yTmpF32[i] = ri;
        pcgXRZUpload[i * 4] = 0;
        pcgXRZUpload[i * 4 + 1] = ri;
        pcgXRZUpload[i * 4 + 2] = 0;
        pcgXRZUpload[i * 4 + 3] = dampY[i];
        r0NormSq += ri * ri;
      }
      if (r0NormSq <= 1e-24) {
        deltaY.fill(0);
        return true;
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

      const rTolSq = Math.max(1e-20, PCG_REL_TOL * PCG_REL_TOL * r0NormSq);
      pcgScalarsInit.fill(0);
      pcgScalarsInit[3] = rTolSq;
      writeTyped(device, pcgScalarsBuf, pcgScalarsInit);
      writeTyped(device, pcgXRZBuf, pcgXRZUpload.subarray(0, numY * 4));
      writeTyped(device, rhsYBuf, yTmpF32.subarray(0, numY));
      pcgIndirectInit[0] = numPtsWg;
      pcgIndirectInit[1] = 1;
      pcgIndirectInit[2] = 1;
      pcgIndirectInit[4] = state.numImages;
      pcgIndirectInit[5] = 1;
      pcgIndirectInit[6] = 1;
      pcgIndirectInit[8] = numCamChunks;
      pcgIndirectInit[9] = 1;
      pcgIndirectInit[10] = 1;
      writeTyped(device, pcgIndirectBuf, pcgIndirectInit);

      // Encode pcgInit + PCG_BATCH full iterations in ONE compute pass & ONE submit.
      for (let batchStart = 0; batchStart < PCG_MAX_ITERS; batchStart += PCG_BATCH) {
        const batchCount = Math.min(PCG_BATCH, PCG_MAX_ITERS - batchStart);
        const enc = device.createCommandEncoder();
        const pass = enc.beginComputePass();
        if (batchStart === 0) {
          pass.setPipeline(pipelines.pcgInit.pipeline);
          pass.setBindGroup(0, bgPcgInit);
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
          pass.setPipeline(pipelines.pcgStepUpdate.pipeline);
          pass.setBindGroup(0, bgPcgStep);
          pass.dispatchWorkgroups(1);
        }
        pass.end();
        enc.copyBufferToBuffer(pcgScalarsBuf, 0, pcgScalarsStage, 0, 32);
        enc.copyBufferToBuffer(pcgXRZBuf, 0, pcgXRZStage, 0, numY * 16);
        device.queue.submit([enc.finish()]);
        await readBuffersF32([
          { buf: pcgScalarsStage, bytes: 32, dst: pcgScalarsTmp },
          { buf: pcgXRZStage, bytes: numY * 16, dst: pcgXRZUpload },
        ]);
        if (pcgScalarsTmp[4] > 0.5) break;
      }

      if (pcgScalarsTmp[7] > 0.5) return false;

      for (let i = 0; i < numY; i++) {
        const v = pcgXRZUpload[i * 4];
        if (!Number.isFinite(v)) return false;
        deltaY[i] = v;
      }
      return true;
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

      // 1+2. Fused invert damped V_p + reduce rhsY = -gY + W V^-1 gX in one compute pass & submit.
      uniformsF32[6] = 1.0 / radius;
      device.queue.writeBuffer(uniformBuf, 0, uniformsData);

      let enc = device.createCommandEncoder();
      let pass = enc.beginComputePass();
      pass.setPipeline(pipelines.invertPointsAndRhsObs.pipeline);
      pass.setBindGroup(0, bgInvertPoints);
      pass.dispatchWorkgroups(numPtsWg);
      if (numY > 0 && state.numImages > 0) {
        pass.setPipeline(pipelines.reducePoses.pipeline);
        pass.setBindGroup(0, bgReducePoses);
        pass.dispatchWorkgroups(state.numImages);
      }
      if (numY > 0 && numCamChunks > 0) {
        pass.setPipeline(pipelines.reduceCamsChunked.pipeline);
        pass.setBindGroup(0, bgReduceCams);
        pass.dispatchWorkgroups(numCamChunks);
      }
      pass.end();
      enc.copyBufferToBuffer(wgStatsBuf, 0, wgStatsStage, 0, numPtsWg * 16);
      const invReads: Array<{ buf: GPUBuffer; bytes: number; dst: Float32Array }> = [
        { buf: wgStatsStage, bytes: numPtsWg * 16, dst: wgStatsTmpF32 },
      ];
      if (numY > 0) {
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
        foldYFromReadback(rhsTermY);
        for (let i = 0; i < numY; i++) {
          dampY[i] = lmDampDiagonal(diagY[i]) / radius;
          rhsY[i] = -gY[i] + rhsTermY[i];
        }
      }

      // 3. Solve Schur complement S * deltaY = rhsY with resident-GPU batched PCG.
      const solveOk = numY === 0 ? true : await solvePcgGpu();
      if (!solveOk) {
        invalidSteps += 1;
        radius /= decreaseFactor;
        decreaseFactor *= 2.0;
        if (invalidSteps >= 10 || radius < 1e-32) break;
        continue;
      }

      // 4+5. Fused back-substitute deltaX + predicted linear model decrease in one submit.
      if (numY > 0) {
        for (let i = 0; i < numY; i++) yTmpF32[i] = deltaY[i];
        device.queue.writeBuffer(inYBuf, 0, yTmpF32.subarray(0, numY));
      }

      enc = device.createCommandEncoder();
      pass = enc.beginComputePass();
      pass.setPipeline(pipelines.backSubstituteX.pipeline);
      pass.setBindGroup(0, bgBackSub);
      pass.dispatchWorkgroups(numPtsWg);
      pass.end();
      enc.copyBufferToBuffer(wgStatsBuf, 0, wgStatsStage, 0, numPtsWg * 16);

      pass = enc.beginComputePass();
      pass.setPipeline(pipelines.evalModelChange.pipeline);
      pass.setBindGroup(0, bgModelChange);
      pass.dispatchWorkgroups(numObsWg);
      pass.end();
      enc.copyBufferToBuffer(wgStatsBuf, 0, wgStatsStage2, 0, numObsWg * 16);
      device.queue.submit([enc.finish()]);
      await readBuffersF32([
        { buf: wgStatsStage, bytes: numPtsWg * 16, dst: wgStatsTmpF32 },
        { buf: wgStatsStage2, bytes: numObsWg * 16, dst: wgStatsTmp2F32 },
      ]);

      let dxBad = false;
      for (let w = 0; w < numPtsWg; w++) {
        if (wgStatsTmpF32[w * 4 + 3] > 0.5) {
          dxBad = true;
          break;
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

      let rJd = 0.0;
      let jdSq = 0.0;
      for (let w = 0; w < numObsWg; w++) {
        rJd += wgStatsTmp2F32[w * 4];
        jdSq += wgStatsTmp2F32[w * 4 + 1];
      }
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

      // 7. Evaluate candidate Soft-L1 cost & depth validity on GPU (+ speculative deltaX copy).
      packSceneParamsShifted(state, candR, candTShifted, candParams, cx0, cy0, sceneParamsF32);
      device.queue.writeBuffer(sceneParamsBuf, 0, sceneParamsF32);

      enc = device.createCommandEncoder();
      pass = enc.beginComputePass();
      pass.setPipeline(pipelines.evalTrialCost.pipeline);
      pass.setBindGroup(0, bgTrialCost);
      pass.dispatchWorkgroups(numObsWg);
      pass.end();
      enc.copyBufferToBuffer(wgStatsBuf, 0, wgStatsStage, 0, numObsWg * 16);
      enc.copyBufferToBuffer(deltaXBuf, 0, deltaXStage, 0, numPts * 16);
      device.queue.submit([enc.finish()]);
      await readBuffersF32([
        { buf: wgStatsStage, bytes: numObsWg * 16, dst: wgStatsTmpF32 },
        { buf: deltaXStage, bytes: numPts * 16, dst: deltaXTmpF32 },
      ]);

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
        // deltaXTmpF32 was already copied speculatively alongside evalTrialCost.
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
