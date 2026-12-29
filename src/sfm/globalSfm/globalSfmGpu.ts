import globalSfmWgsl from './globalSfm.wgsl?raw';
import type { PackedTracksCSR, VerifiedPairRelPose } from './types';

// ---------------------------------------------------------------------------
// FastMap WebGPU Compute Pipelines & Single-Command-Buffer Solvers
// ---------------------------------------------------------------------------

interface PipelineEntry {
  readonly layout: GPUBindGroupLayout;
  readonly pipeline: GPUComputePipeline;
}

interface GlobalSfmPipelines {
  readonly rotAvgZeroGrad: PipelineEntry;
  readonly rotAvgPairGrad: PipelineEntry;
  readonly rotAvgAdamStep: PipelineEntry;
  readonly epipolarZeroGrad: PipelineEntry;
  readonly epipolarPairGrad: PipelineEntry;
  readonly epipolarEdgeGrad: PipelineEntry;
  readonly epipolarAdamStep: PipelineEntry;
  readonly triangulateTracks: PipelineEntry;
}

const _pipelineCache = new WeakMap<GPUDevice, Promise<GlobalSfmPipelines | null>>();

function storageEntry(binding: number, type: GPUBufferBindingType, hasDynamicOffset = false): GPUBindGroupLayoutEntry {
  return {
    binding,
    visibility: GPUShaderStage.COMPUTE,
    buffer: hasDynamicOffset ? { type, hasDynamicOffset: true } : { type },
  };
}

async function createPipeline(
  device: GPUDevice,
  module: GPUShaderModule,
  entryPoint: string,
  entries: GPUBindGroupLayoutEntry[],
): Promise<PipelineEntry> {
  const layout = device.createBindGroupLayout({
    label: `global-sfm:${entryPoint}:bgl`,
    entries,
  });
  const pipelineLayout = device.createPipelineLayout({
    label: `global-sfm:${entryPoint}:pl`,
    bindGroupLayouts: [layout],
  });
  const pipeline = await device.createComputePipelineAsync({
    label: `global-sfm:${entryPoint}`,
    layout: pipelineLayout,
    compute: { module, entryPoint },
  });
  return { layout, pipeline };
}

function getPipelines(device: GPUDevice): Promise<GlobalSfmPipelines | null> {
  const cached = _pipelineCache.get(device);
  if (cached) return cached;

  const promise = (async (): Promise<GlobalSfmPipelines | null> => {
    device.pushErrorScope('validation');
    device.pushErrorScope('out-of-memory');
    try {
      const module = device.createShaderModule({
        label: 'global-sfm-wgsl',
        code: globalSfmWgsl,
      });

      const [
        rotAvgZeroGrad,
        rotAvgPairGrad,
        rotAvgAdamStep,
        epipolarZeroGrad,
        epipolarPairGrad,
        epipolarEdgeGrad,
        epipolarAdamStep,
        triangulateTracks,
      ] = await Promise.all([
        createPipeline(device, module, 'rotAvgZeroGrad', [
          storageEntry(0, 'uniform', true),
          storageEntry(4, 'storage'),
          storageEntry(5, 'storage'),
          storageEntry(6, 'storage'),
        ]),
        createPipeline(device, module, 'rotAvgPairGrad', [
          storageEntry(0, 'uniform', true),
          storageEntry(1, 'storage'),
          storageEntry(2, 'read-only-storage'),
          storageEntry(3, 'read-only-storage'),
          storageEntry(4, 'storage'),
        ]),
        createPipeline(device, module, 'rotAvgAdamStep', [
          storageEntry(0, 'uniform', true),
          storageEntry(1, 'storage'),
          storageEntry(4, 'storage'),
          storageEntry(5, 'storage'),
          storageEntry(6, 'storage'),
        ]),
        createPipeline(device, module, 'epipolarZeroGrad', [
          storageEntry(7, 'uniform', true),
          storageEntry(9, 'storage'),
          storageEntry(4, 'storage'),
          storageEntry(13, 'storage'),
          storageEntry(14, 'storage'),
        ]),
        createPipeline(device, module, 'epipolarPairGrad', [
          storageEntry(7, 'uniform', true),
          storageEntry(1, 'storage'),
          storageEntry(8, 'storage'),
          storageEntry(10, 'read-only-storage'),
          storageEntry(11, 'read-only-storage'),
          storageEntry(9, 'storage'),
          storageEntry(4, 'storage'),
        ]),
        createPipeline(device, module, 'epipolarEdgeGrad', [
          storageEntry(7, 'uniform', true),
          storageEntry(1, 'storage'),
          storageEntry(8, 'storage'),
          storageEntry(2, 'read-only-storage'),
          storageEntry(12, 'read-only-storage'),
          storageEntry(9, 'storage'),
        ]),
        createPipeline(device, module, 'epipolarAdamStep', [
          storageEntry(7, 'uniform', true),
          storageEntry(1, 'storage'),
          storageEntry(8, 'storage'),
          storageEntry(9, 'storage'),
          storageEntry(4, 'storage'),
          storageEntry(13, 'storage'),
          storageEntry(14, 'storage'),
        ]),
        createPipeline(device, module, 'triangulateTracks', [
          storageEntry(15, 'uniform'),
          storageEntry(1, 'storage'),
          storageEntry(8, 'storage'),
          storageEntry(16, 'read-only-storage'),
          storageEntry(17, 'read-only-storage'),
          storageEntry(18, 'read-only-storage'),
          storageEntry(19, 'read-only-storage'),
          storageEntry(20, 'storage'),
        ]),
      ]);

      const oomErr = await device.popErrorScope();
      const valErr = await device.popErrorScope();
      if (oomErr || valErr) {
        _pipelineCache.delete(device);
        return null;
      }

      return {
        rotAvgZeroGrad,
        rotAvgPairGrad,
        rotAvgAdamStep,
        epipolarZeroGrad,
        epipolarPairGrad,
        epipolarEdgeGrad,
        epipolarAdamStep,
        triangulateTracks,
      };
    } catch {
      try { await device.popErrorScope(); } catch { /* ignore */ }
      try { await device.popErrorScope(); } catch { /* ignore */ }
      _pipelineCache.delete(device);
      return null;
    }
  })();

  _pipelineCache.set(device, promise);
  return promise;
}

function makeBuf(
  device: GPUDevice,
  pool: GPUBuffer[],
  label: string,
  size: number,
  usage: GPUBufferUsageFlags,
): GPUBuffer {
  const aligned = Math.max(16, Math.ceil(size / 16) * 16);
  const buf = device.createBuffer({ label: `global-sfm:${label}`, size: aligned, usage });
  pool.push(buf);
  return buf;
}

function writeBuf(device: GPUDevice, buf: GPUBuffer, data: ArrayBufferView): void {
  if (data.byteLength === 0) return;
  device.queue.writeBuffer(buf, 0, data.buffer, data.byteOffset, data.byteLength);
}

function makeBg(
  device: GPUDevice,
  entry: PipelineEntry,
  items: ReadonlyArray<[number, GPUBuffer, number?]>,
): GPUBindGroup {
  return device.createBindGroup({
    layout: entry.layout,
    entries: items.map(([binding, buffer, size]) => ({
      binding,
      resource: size !== undefined ? { buffer, offset: 0, size } : { buffer },
    })),
  });
}

async function readBackF32(buf: GPUBuffer, byteLength: number): Promise<Float32Array> {
  await buf.mapAsync(GPUMapMode.READ, 0, byteLength);
  const copy = new Float32Array(buf.getMappedRange(0, byteLength).slice(0));
  buf.unmap();
  return copy;
}

function getMaxWorkgroupsPerDim(device: GPUDevice): number {
  const lim = device.limits?.maxComputeWorkgroupsPerDimension;
  return typeof lim === 'number' && Number.isFinite(lim) && lim > 0 ? lim : 65535;
}

function pushSolverErrorScopes(device: GPUDevice): () => Promise<boolean> {
  const canScope =
    typeof device.pushErrorScope === 'function' &&
    typeof device.popErrorScope === 'function';
  if (!canScope) return async () => false;
  device.pushErrorScope('out-of-memory');
  device.pushErrorScope('validation');
  let open = true;
  return async () => {
    if (!open) return false;
    open = false;
    const valErr = await device.popErrorScope().catch(() => null);
    const oomErr = await device.popErrorScope().catch(() => null);
    return Boolean(valErr || oomErr);
  };
}

function packRotMats(rotations: Float64Array, numCams: number): Float32Array {
  const out = new Float32Array(numCams * 12);
  for (let c = 0; c < numCams; c++) {
    const s = c * 9;
    const d = c * 12;
    out[d] = rotations[s];
    out[d + 1] = rotations[s + 1];
    out[d + 2] = rotations[s + 2];
    out[d + 4] = rotations[s + 3];
    out[d + 5] = rotations[s + 4];
    out[d + 6] = rotations[s + 5];
    out[d + 8] = rotations[s + 6];
    out[d + 9] = rotations[s + 7];
    out[d + 10] = rotations[s + 8];
  }
  return out;
}

function unpackRotMats(src: Float32Array, numCams: number): Float64Array {
  const out = new Float64Array(numCams * 9);
  for (let c = 0; c < numCams; c++) {
    const s = c * 12;
    const d = c * 9;
    out[d] = src[s];
    out[d + 1] = src[s + 1];
    out[d + 2] = src[s + 2];
    out[d + 3] = src[s + 4];
    out[d + 4] = src[s + 5];
    out[d + 5] = src[s + 6];
    out[d + 6] = src[s + 8];
    out[d + 7] = src[s + 9];
    out[d + 8] = src[s + 10];
  }
  return out;
}

function packCenters(centers: Float64Array, numCams: number): Float32Array {
  const out = new Float32Array(numCams * 4);
  for (let c = 0; c < numCams; c++) {
    out[c * 4] = centers[c * 3];
    out[c * 4 + 1] = centers[c * 3 + 1];
    out[c * 4 + 2] = centers[c * 3 + 2];
  }
  return out;
}

function unpackCenters(src: Float32Array, numCams: number): Float64Array {
  const out = new Float64Array(numCams * 3);
  for (let c = 0; c < numCams; c++) {
    out[c * 3] = src[c * 4];
    out[c * 3 + 1] = src[c * 4 + 1];
    out[c * 3 + 2] = src[c * 4 + 2];
  }
  return out;
}

function packEdges(edges: readonly VerifiedPairRelPose[]): {
  edgeRecs: ArrayBuffer;
  edgeR: Float32Array;
  edgeT: Float32Array;
} {
  const n = edges.length;
  const edgeRecs = new ArrayBuffer(Math.max(16, n * 16));
  const u32 = new Uint32Array(edgeRecs);
  const f32 = new Float32Array(edgeRecs);
  const edgeR = new Float32Array(Math.max(16, n * 12));
  const edgeT = new Float32Array(Math.max(16, n * 4));

  let meanW = 0;
  let meanTW = 0;
  for (let i = 0; i < n; i++) {
    const e = edges[i];
    meanW += e.weight;
    const pFactor = e.parallaxDeg !== undefined
      ? Math.max(0.05, Math.min(1.0, Math.pow(e.parallaxDeg / 2.0, 2)))
      : 1.0;
    meanTW += e.weight * pFactor;
  }
  meanW = n > 0 ? meanW / n : 1;
  meanTW = n > 0 ? meanTW / n : 1;
  const invMeanW = meanW > 1e-12 ? 1.0 / meanW : 1.0;
  const invMeanTW = meanTW > 1e-12 ? 1.0 / meanTW : 1.0;

  for (let i = 0; i < n; i++) {
    const e = edges[i];
    const wNorm = e.weight * invMeanW;
    const pFactor = e.parallaxDeg !== undefined
      ? Math.max(0.05, Math.min(1.0, Math.pow(e.parallaxDeg / 2.0, 2)))
      : 1.0;
    const tNorm = e.weight * pFactor * invMeanTW;
    u32[i * 4] = e.idxA;
    u32[i * 4 + 1] = e.idxB;
    f32[i * 4 + 2] = wNorm;
    f32[i * 4 + 3] = 0;

    const R = e.R_ab;
    const ro = i * 12;
    edgeR[ro] = R[0]; edgeR[ro + 1] = R[1]; edgeR[ro + 2] = R[2];
    edgeR[ro + 4] = R[3]; edgeR[ro + 5] = R[4]; edgeR[ro + 6] = R[5];
    edgeR[ro + 8] = R[6]; edgeR[ro + 9] = R[7]; edgeR[ro + 10] = R[8];

    const t = e.t_ab;
    const to = i * 4;
    edgeT[to] = t[0]; edgeT[to + 1] = t[1]; edgeT[to + 2] = t[2]; edgeT[to + 3] = tNorm;
  }
  return { edgeRecs, edgeR, edgeT };
}

// ---------------------------------------------------------------------------
// Public GPU Solver APIs (each executes in a single command buffer)
// ---------------------------------------------------------------------------

export interface RotAvgSolveResult {
  readonly rotations: Float64Array;
}

/**
 * G1: Solve global SO(3) rotation averaging on GPU via Huber-weighted Adam.
 * Expects densely-indexed cameras `0..numCams-1` and `edges` referencing those indices.
 */
export async function solveGlobalRotationsGpu(
  device: GPUDevice,
  numCams: number,
  initRotations: Float64Array,
  edges: readonly VerifiedPairRelPose[],
  anchorIdx = 0,
  iters = 250,
): Promise<RotAvgSolveResult | null> {
  if (numCams < 2 || edges.length === 0 || iters <= 0) {
    return { rotations: new Float64Array(initRotations) };
  }
  const pipes = await getPipelines(device);
  if (!pipes) return null;

  const camWg = Math.ceil(numCams / 128);
  const edgeWg = Math.ceil(edges.length / 128);
  const maxWg = getMaxWorkgroupsPerDim(device);
  if (camWg > maxWg || edgeWg > maxWg) return null;

  const pool: GPUBuffer[] = [];
  const closeScopes = pushSolverErrorScopes(device);
  try {
    const rotData = packRotMats(initRotations, numCams);
    const { edgeRecs, edgeR } = packEdges(edges);
    const rotBytes = rotData.byteLength;

    const rotMatsBuf = makeBuf(device, pool, 'rotMats', rotBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
    const edgesBuf = makeBuf(device, pool, 'rotEdges', edgeRecs.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const edgeRBuf = makeBuf(device, pool, 'rotEdgeR', edgeR.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const gradBuf = makeBuf(device, pool, 'gradOmega', numCams * 12, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const adamMBuf = makeBuf(device, pool, 'rotAdamM', numCams * 16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const adamVBuf = makeBuf(device, pool, 'rotAdamV', numCams * 16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const stageBuf = makeBuf(device, pool, 'rotStage', rotBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);

    const paramSize = 48;
    const paramStride = Math.max(256, device.limits.minUniformBufferOffsetAlignment);
    const allParamsBuf = new ArrayBuffer(iters * paramStride);
    const beta1 = 0.9;
    const beta2 = 0.999;
    for (let it = 0; it < iters; it++) {
      const off = it * paramStride;
      const u = new Uint32Array(allParamsBuf, off, 4);
      const f = new Float32Array(allParamsBuf, off + 16, 8);
      const frac = it / Math.max(1, iters - 1);
      // Coarse Huber delta (15 deg) -> fine (2.5 deg), cosine LR decay 0.04 -> 0.002.
      const delta = ((15 - 12.5 * frac) * Math.PI) / 180;
      const lr = 0.002 + 0.038 * 0.5 * (1 + Math.cos(Math.PI * frac));
      u[0] = numCams;
      u[1] = edges.length;
      u[2] = anchorIdx;
      u[3] = 0;
      f[0] = lr;
      f[1] = delta;
      f[2] = beta1;
      f[3] = beta2;
      f[4] = 1.0 / (1.0 - Math.pow(beta1, it + 1));
      f[5] = 1.0 / (1.0 - Math.pow(beta2, it + 1));
    }
    const paramUniformBuf = makeBuf(device, pool, 'rotParamU', allParamsBuf.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);

    writeBuf(device, rotMatsBuf, rotData);
    writeBuf(device, edgesBuf, new Uint8Array(edgeRecs));
    writeBuf(device, edgeRBuf, edgeR);
    writeBuf(device, paramUniformBuf, new Uint8Array(allParamsBuf));

    const bgZero = makeBg(device, pipes.rotAvgZeroGrad, [[0, paramUniformBuf, paramSize], [4, gradBuf], [5, adamMBuf], [6, adamVBuf]]);
    const bgPair = makeBg(device, pipes.rotAvgPairGrad, [[0, paramUniformBuf, paramSize], [1, rotMatsBuf], [2, edgesBuf], [3, edgeRBuf], [4, gradBuf]]);
    const bgStep = makeBg(device, pipes.rotAvgAdamStep, [[0, paramUniformBuf, paramSize], [1, rotMatsBuf], [4, gradBuf], [5, adamMBuf], [6, adamVBuf]]);

    const enc = device.createCommandEncoder({ label: 'global-sfm:rotAvg' });

    // Fuse all G1 iterations (including iter-0 gradient/Adam zeroing) into ONE compute pass.
    const p = enc.beginComputePass();
    for (let it = 0; it < iters; it++) {
      const dynOffset = [it * paramStride];
      if (it === 0) {
        p.setPipeline(pipes.rotAvgZeroGrad.pipeline);
        p.setBindGroup(0, bgZero, dynOffset);
        p.dispatchWorkgroups(camWg);
      }
      p.setPipeline(pipes.rotAvgPairGrad.pipeline);
      p.setBindGroup(0, bgPair, dynOffset);
      p.dispatchWorkgroups(edgeWg);
      p.setPipeline(pipes.rotAvgAdamStep.pipeline);
      p.setBindGroup(0, bgStep, dynOffset);
      p.dispatchWorkgroups(camWg);
    }
    p.end();

    enc.copyBufferToBuffer(rotMatsBuf, 0, stageBuf, 0, rotBytes);
    device.queue.submit([enc.finish()]);
    if (await closeScopes()) return null;
    const outF32 = await readBackF32(stageBuf, rotBytes);
    return { rotations: unpackRotMats(outF32, numCams) };
  } catch {
    await closeScopes();
    return null;
  } finally {
    await closeScopes();
    for (const b of pool) b.destroy();
  }
}

export interface EpipolarSolveResult {
  readonly rotations: Float64Array;
  readonly centers: Float64Array;
}

/**
 * G2: FastMap GPU scale-invariant normalized coplanarity (epipolar) + relative-direction
 * alignment running coarse-to-fine Adam in a single command buffer.
 */
export async function solveEpipolarAlignmentGpu(
  device: GPUDevice,
  numCams: number,
  initRotations: Float64Array,
  initCenters: Float64Array,
  edges: readonly VerifiedPairRelPose[],
  corrMeta: Uint32Array,
  corrRays: Float32Array,
  anchorIdx = 0,
  iters = 300,
): Promise<EpipolarSolveResult | null> {
  const numCorr = corrRays.length >>> 2;
  if (numCams < 2 || edges.length === 0 || numCorr === 0 || iters <= 0) {
    return {
      rotations: new Float64Array(initRotations),
      centers: new Float64Array(initCenters),
    };
  }
  const pipes = await getPipelines(device);
  if (!pipes) return null;

  const camWg = Math.ceil(numCams / 128);
  const corrWg = Math.ceil(numCorr / 128);
  const edgeWg = Math.ceil(edges.length / 128);
  const maxWg = getMaxWorkgroupsPerDim(device);
  if (camWg > maxWg || corrWg > maxWg || edgeWg > maxWg) return null;

  const pool: GPUBuffer[] = [];
  const closeScopes = pushSolverErrorScopes(device);
  try {
    const rotData = packRotMats(initRotations, numCams);
    const centerData = packCenters(initCenters, numCams);
    const { edgeRecs, edgeT } = packEdges(edges);
    const rotBytes = rotData.byteLength;
    const centerBytes = centerData.byteLength;

    const rotMatsBuf = makeBuf(device, pool, 'epiRot', rotBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
    const centersBuf = makeBuf(device, pool, 'epiCenters', centerBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
    const edgesBuf = makeBuf(device, pool, 'epiEdges', edgeRecs.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const edgeTBuf = makeBuf(device, pool, 'epiEdgeT', edgeT.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const corrMetaBuf = makeBuf(device, pool, 'epiCorrMeta', corrMeta.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const corrRaysBuf = makeBuf(device, pool, 'epiCorrRays', corrRays.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const gradCBuf = makeBuf(device, pool, 'epiGradC', numCams * 12, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const gradOBuf = makeBuf(device, pool, 'epiGradO', numCams * 12, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const adamMBuf = makeBuf(device, pool, 'epiAdamM', numCams * 2 * 16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const adamVBuf = makeBuf(device, pool, 'epiAdamV', numCams * 2 * 16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const rotStage = makeBuf(device, pool, 'epiRotStage', rotBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const centerStage = makeBuf(device, pool, 'epiCenterStage', centerBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);

    const paramSize = 48;
    const paramStride = Math.max(256, device.limits.minUniformBufferOffsetAlignment);
    const allParamsBuf = new ArrayBuffer(iters * paramStride);
    const beta1 = 0.9;
    const beta2 = 0.999;
    const half = Math.floor(iters * 0.5);
    for (let it = 0; it < iters; it++) {
      const off = it * paramStride;
      const u = new Uint32Array(allParamsBuf, off, 4);
      const f = new Float32Array(allParamsBuf, off + 16, 8);
      const coarse = it < half;
      const tLocal = coarse ? it / Math.max(1, half - 1) : (it - half) / Math.max(1, iters - half - 1);
      // Coarse stage: wide Pseudo-Huber delta + gentle direction anchor to lock cheirality.
      // Fine stage: tight L1-like delta + minimal direction anchor so epipolar alignment dominates.
      const lrC = coarse ? 0.03 * (1 - 0.5 * tLocal) : 0.008 * (1 - 0.75 * tLocal);
      const lrR = coarse ? 0.004 * (1 - 0.5 * tLocal) : 0.0015 * (1 - 0.75 * tLocal);
      const delta = coarse ? 0.015 : 0.004;
      const lambdaDir = coarse ? 12.0 : 2.5;

      u[0] = numCams;
      u[1] = numCorr;
      u[2] = edges.length;
      u[3] = anchorIdx;
      f[0] = lrC;
      f[1] = lrR;
      f[2] = delta;
      f[3] = lambdaDir;
      f[4] = beta1;
      f[5] = beta2;
      f[6] = 1.0 / (1.0 - Math.pow(beta1, it + 1));
      f[7] = 1.0 / (1.0 - Math.pow(beta2, it + 1));
    }
    const paramUniformBuf = makeBuf(device, pool, 'epiParamU', allParamsBuf.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);

    writeBuf(device, rotMatsBuf, rotData);
    writeBuf(device, centersBuf, centerData);
    writeBuf(device, edgesBuf, new Uint8Array(edgeRecs));
    writeBuf(device, edgeTBuf, edgeT);
    writeBuf(device, corrMetaBuf, corrMeta);
    writeBuf(device, corrRaysBuf, corrRays);
    writeBuf(device, paramUniformBuf, new Uint8Array(allParamsBuf));

    const bgZero = makeBg(device, pipes.epipolarZeroGrad, [[7, paramUniformBuf, paramSize], [9, gradCBuf], [4, gradOBuf], [13, adamMBuf], [14, adamVBuf]]);
    const bgPair = makeBg(device, pipes.epipolarPairGrad, [
      [7, paramUniformBuf, paramSize], [1, rotMatsBuf], [8, centersBuf],
      [10, corrMetaBuf], [11, corrRaysBuf], [9, gradCBuf], [4, gradOBuf],
    ]);
    const bgEdge = makeBg(device, pipes.epipolarEdgeGrad, [
      [7, paramUniformBuf, paramSize], [1, rotMatsBuf], [8, centersBuf],
      [2, edgesBuf], [12, edgeTBuf], [9, gradCBuf],
    ]);
    const bgStep = makeBg(device, pipes.epipolarAdamStep, [
      [7, paramUniformBuf, paramSize], [1, rotMatsBuf], [8, centersBuf],
      [9, gradCBuf], [4, gradOBuf], [13, adamMBuf], [14, adamVBuf],
    ]);

    const enc = device.createCommandEncoder({ label: 'global-sfm:epipolar' });

    // Fuse all G2 iterations (including iter-0 gradient/Adam zeroing) into ONE compute pass.
    const p = enc.beginComputePass();
    for (let it = 0; it < iters; it++) {
      const dynOffset = [it * paramStride];
      if (it === 0) {
        p.setPipeline(pipes.epipolarZeroGrad.pipeline);
        p.setBindGroup(0, bgZero, dynOffset);
        p.dispatchWorkgroups(camWg);
      }
      p.setPipeline(pipes.epipolarPairGrad.pipeline);
      p.setBindGroup(0, bgPair, dynOffset);
      p.dispatchWorkgroups(corrWg);
      p.setPipeline(pipes.epipolarEdgeGrad.pipeline);
      p.setBindGroup(0, bgEdge, dynOffset);
      p.dispatchWorkgroups(edgeWg);
      p.setPipeline(pipes.epipolarAdamStep.pipeline);
      p.setBindGroup(0, bgStep, dynOffset);
      p.dispatchWorkgroups(1);
    }
    p.end();

    enc.copyBufferToBuffer(rotMatsBuf, 0, rotStage, 0, rotBytes);
    enc.copyBufferToBuffer(centersBuf, 0, centerStage, 0, centerBytes);
    device.queue.submit([enc.finish()]);
    if (await closeScopes()) return null;

    const [rotOut, centerOut] = await Promise.all([
      readBackF32(rotStage, rotBytes),
      readBackF32(centerStage, centerBytes),
    ]);
    return {
      rotations: unpackRotMats(rotOut, numCams),
      centers: unpackCenters(centerOut, numCams),
    };
  } catch {
    await closeScopes();
    return null;
  } finally {
    await closeScopes();
    for (const b of pool) b.destroy();
  }
}

/**
 * G3: Parallel multi-view DLT triangulation on GPU.
 * Returns packed `vec4f` array (`numTracks * 4`): `(x, y, z, meanErrPx)` or `w = -1` if invalid.
 */
export async function triangulateTracksGpu(
  device: GPUDevice,
  numCams: number,
  rotations: Float64Array,
  centers: Float64Array,
  camIntrinsics: Float32Array, // numCams * 4: (fx, fy, cx, cy)
  tracks: PackedTracksCSR,
  maxReprojPx: number,
  minTriangAngleDeg: number,
): Promise<Float32Array | null> {
  if (tracks.numTracks === 0 || numCams < 2) {
    return new Float32Array(0);
  }
  const pipes = await getPipelines(device);
  if (!pipes) return null;

  const triWg = Math.ceil(tracks.numTracks / 64);
  if (triWg > getMaxWorkgroupsPerDim(device)) return null;

  const pool: GPUBuffer[] = [];
  const closeScopes = pushSolverErrorScopes(device);
  try {
    const rotData = packRotMats(rotations, numCams);
    const centerData = packCenters(centers, numCams);
    const obsData = tracks.obsNormXY;

    const outBytes = tracks.numTracks * 16;
    const paramsBuf = new ArrayBuffer(32);
    const pU = new Uint32Array(paramsBuf, 0, 4);
    const pF = new Float32Array(paramsBuf, 16, 4);
    pU[0] = tracks.numTracks;
    pU[1] = numCams;
    pF[0] = maxReprojPx;
    pF[1] = Math.cos((minTriangAngleDeg * Math.PI) / 180);

    const triParamsBuf = makeBuf(device, pool, 'triParams', 32, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    const rotMatsBuf = makeBuf(device, pool, 'triRot', rotData.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const centersBuf = makeBuf(device, pool, 'triCenters', centerData.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const intrBuf = makeBuf(device, pool, 'triIntr', camIntrinsics.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const ptrBuf = makeBuf(device, pool, 'triPtr', tracks.trackPtr.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const obsMetaBuf = makeBuf(device, pool, 'triObsMeta', tracks.obsImg.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const obsDataBuf = makeBuf(device, pool, 'triObsData', obsData.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const outBuf = makeBuf(device, pool, 'triOut', outBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const stageBuf = makeBuf(device, pool, 'triStage', outBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);

    writeBuf(device, triParamsBuf, new Uint8Array(paramsBuf));
    writeBuf(device, rotMatsBuf, rotData);
    writeBuf(device, centersBuf, centerData);
    writeBuf(device, intrBuf, camIntrinsics);
    writeBuf(device, ptrBuf, tracks.trackPtr);
    writeBuf(device, obsMetaBuf, tracks.obsImg);
    writeBuf(device, obsDataBuf, obsData);

    const bg = makeBg(device, pipes.triangulateTracks, [
      [15, triParamsBuf], [1, rotMatsBuf], [8, centersBuf],
      [16, intrBuf], [17, ptrBuf], [18, obsMetaBuf], [19, obsDataBuf], [20, outBuf],
    ]);

    const enc = device.createCommandEncoder({ label: 'global-sfm:triangulate' });
    const pass = enc.beginComputePass();
    pass.setPipeline(pipes.triangulateTracks.pipeline);
    pass.setBindGroup(0, bg);
    pass.dispatchWorkgroups(triWg);
    pass.end();
    enc.copyBufferToBuffer(outBuf, 0, stageBuf, 0, outBytes);
    device.queue.submit([enc.finish()]);
    if (await closeScopes()) return null;
    return await readBackF32(stageBuf, outBytes);
  } catch {
    await closeScopes();
    return null;
  } finally {
    await closeScopes();
    for (const b of pool) b.destroy();
  }
}
