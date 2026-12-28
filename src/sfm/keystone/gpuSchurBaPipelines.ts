import gpuSchurBaWgsl from './gpuSchurBa.wgsl?raw';

// ---------------------------------------------------------------------------
// Cached per-device compute pipelines (explicit layouts, <= 8 storage buffers)
// ---------------------------------------------------------------------------

export interface PipelineEntry {
  readonly layout: GPUBindGroupLayout;
  readonly pipeline: GPUComputePipeline;
}

export interface GpuBaPipelines {
  readonly evalObs: PipelineEntry;
  readonly reducePoints: PipelineEntry;
  readonly invertPointsAndRhsObs: PipelineEntry;
  readonly buildPoseBlocks: PipelineEntry;
  readonly buildCamBlocksChunked: PipelineEntry;
  readonly reducePoses: PipelineEntry;
  readonly reduceCamsChunked: PipelineEntry;
  readonly schurMatVecPoints: PipelineEntry;
  readonly backSubstituteX: PipelineEntry;
  readonly evalModelChange: PipelineEntry;
  readonly evalTrialCost: PipelineEntry;
  readonly pcgInit: PipelineEntry;
  readonly pcgFoldApAndDot: PipelineEntry;
  readonly pcgStepUpdate: PipelineEntry;
}

const _pipelineCache = new WeakMap<GPUDevice, Promise<GpuBaPipelines | null>>();

function makeStorageEntry(
  binding: number,
  type: GPUBufferBindingType,
): GPUBindGroupLayoutEntry {
  return { binding, visibility: GPUShaderStage.COMPUTE, buffer: { type } };
}

async function createPipelineEntry(
  device: GPUDevice,
  module: GPUShaderModule,
  entryPoint: string,
  entries: GPUBindGroupLayoutEntry[],
): Promise<PipelineEntry> {
  const layout = device.createBindGroupLayout({
    label: `keystone-ba:${entryPoint}:bgl`,
    entries,
  });
  const pipelineLayout = device.createPipelineLayout({
    label: `keystone-ba:${entryPoint}:pl`,
    bindGroupLayouts: [layout],
  });
  const pipeline = await device.createComputePipelineAsync({
    label: `keystone-ba:${entryPoint}`,
    layout: pipelineLayout,
    compute: { module, entryPoint },
  });
  return { layout, pipeline };
}

export function getGpuBaPipelines(device: GPUDevice): Promise<GpuBaPipelines | null> {
  const cached = _pipelineCache.get(device);
  if (cached) return cached;

  const promise = (async (): Promise<GpuBaPipelines | null> => {
    device.pushErrorScope('validation');
    device.pushErrorScope('out-of-memory');
    try {
      const module = device.createShaderModule({
        label: 'keystone-gpu-schur-ba',
        code: gpuSchurBaWgsl,
      });

      const u0 = makeStorageEntry(0, 'uniform');
      const [
        evalObs,
        reducePoints,
        invertPointsAndRhsObs,
        buildPoseBlocks,
        buildCamBlocksChunked,
        reducePoses,
        reduceCamsChunked,
        schurMatVecPoints,
        backSubstituteX,
        evalModelChange,
        evalTrialCost,
        pcgInit,
        pcgFoldApAndDot,
        pcgStepUpdate,
      ] = await Promise.all([
        createPipelineEntry(device, module, 'evalObs', [
          u0,
          makeStorageEntry(1, 'read-only-storage'), // obsStatic
          makeStorageEntry(2, 'read-only-storage'), // imgStatic
          makeStorageEntry(3, 'read-only-storage'), // camStatic
          makeStorageEntry(4, 'read-only-storage'), // sceneParams
          makeStorageEntry(5, 'read-only-storage'), // ptXyz
          makeStorageEntry(6, 'storage'),           // obsEvalRW
          makeStorageEntry(7, 'storage'),           // obsJyRW
          makeStorageEntry(8, 'storage'),           // wgStats
        ]),
        createPipelineEntry(device, module, 'reducePoints', [
          u0,
          makeStorageEntry(9, 'read-only-storage'),  // ptPtr
          makeStorageEntry(10, 'read-only-storage'), // obsEvalR
          makeStorageEntry(11, 'storage'),           // ptNormalRW
          makeStorageEntry(8, 'storage'),            // wgStats
        ]),
        createPipelineEntry(device, module, 'invertPointsAndRhsObs', [
          u0,
          makeStorageEntry(9, 'read-only-storage'),  // ptPtr
          makeStorageEntry(12, 'read-only-storage'), // ptNormalR
          makeStorageEntry(13, 'storage'),           // ptVinvRW
          makeStorageEntry(6, 'storage'),            // obsEvalRW
          makeStorageEntry(8, 'storage'),            // wgStats
        ]),
        createPipelineEntry(device, module, 'buildPoseBlocks', [
          u0,
          makeStorageEntry(2, 'read-only-storage'),  // imgStatic
          makeStorageEntry(16, 'read-only-storage'), // imgObsList
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(10, 'read-only-storage'), // obsEvalR
          makeStorageEntry(15, 'read-only-storage'), // obsJyR
          makeStorageEntry(20, 'storage'),           // poseBlocks
          makeStorageEntry(21, 'storage'),           // diagY
        ]),
        createPipelineEntry(device, module, 'buildCamBlocksChunked', [
          u0,
          makeStorageEntry(18, 'read-only-storage'), // camChunks
          makeStorageEntry(3, 'read-only-storage'),  // camStatic
          makeStorageEntry(17, 'read-only-storage'), // camObsList
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(2, 'read-only-storage'),  // imgStatic
          makeStorageEntry(10, 'read-only-storage'), // obsEvalR
          makeStorageEntry(15, 'read-only-storage'), // obsJyR
          makeStorageEntry(23, 'storage'),           // camBlockPartials
        ]),
        createPipelineEntry(device, module, 'reducePoses', [
          u0,
          makeStorageEntry(2, 'read-only-storage'),  // imgStatic
          makeStorageEntry(16, 'read-only-storage'), // imgObsList
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(10, 'read-only-storage'), // obsEvalR
          makeStorageEntry(15, 'read-only-storage'), // obsJyR
          makeStorageEntry(19, 'storage'),           // outY
        ]),
        createPipelineEntry(device, module, 'reduceCamsChunked', [
          u0,
          makeStorageEntry(18, 'read-only-storage'), // camChunks
          makeStorageEntry(17, 'read-only-storage'), // camObsList
          makeStorageEntry(3, 'read-only-storage'),  // camStatic
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(2, 'read-only-storage'),  // imgStatic
          makeStorageEntry(10, 'read-only-storage'), // obsEvalR
          makeStorageEntry(15, 'read-only-storage'), // obsJyR
          makeStorageEntry(22, 'storage'),           // camPartials
        ]),
        createPipelineEntry(device, module, 'schurMatVecPoints', [
          u0,
          makeStorageEntry(9, 'read-only-storage'),  // ptPtr
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(15, 'read-only-storage'), // obsJyR
          makeStorageEntry(14, 'read-only-storage'), // ptVinvR
          makeStorageEntry(24, 'read-only-storage'), // inY
          makeStorageEntry(6, 'storage'),            // obsEvalRW
        ]),
        createPipelineEntry(device, module, 'backSubstituteX', [
          u0,
          makeStorageEntry(9, 'read-only-storage'),  // ptPtr
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(15, 'read-only-storage'), // obsJyR
          makeStorageEntry(10, 'read-only-storage'), // obsEvalR
          makeStorageEntry(14, 'read-only-storage'), // ptVinvR
          makeStorageEntry(24, 'read-only-storage'), // inY
          makeStorageEntry(25, 'storage'),           // deltaXRW
          makeStorageEntry(8, 'storage'),            // wgStats
        ]),
        createPipelineEntry(device, module, 'evalModelChange', [
          u0,
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(10, 'read-only-storage'), // obsEvalR
          makeStorageEntry(15, 'read-only-storage'), // obsJyR
          makeStorageEntry(26, 'read-only-storage'), // deltaXR
          makeStorageEntry(24, 'read-only-storage'), // inY
          makeStorageEntry(8, 'storage'),            // wgStats
        ]),
        createPipelineEntry(device, module, 'evalTrialCost', [
          u0,
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(3, 'read-only-storage'),  // camStatic
          makeStorageEntry(4, 'read-only-storage'),  // sceneParams
          makeStorageEntry(5, 'read-only-storage'),  // ptXyz
          makeStorageEntry(26, 'read-only-storage'), // deltaXR
          makeStorageEntry(10, 'read-only-storage'), // obsEvalR
          makeStorageEntry(8, 'storage'),            // wgStats
        ]),
        createPipelineEntry(device, module, 'pcgInit', [
          makeStorageEntry(27, 'uniform'),           // pcgParams
          makeStorageEntry(28, 'storage'),           // pcgScalars
          makeStorageEntry(29, 'storage'),           // pcgXRZ
          makeStorageEntry(31, 'storage'),           // inYRW
          makeStorageEntry(32, 'read-only-storage'), // pcgBlocks
          makeStorageEntry(33, 'read-only-storage'), // pcgBlockData
          makeStorageEntry(36, 'storage'),           // pcgIndirect
        ]),
        createPipelineEntry(device, module, 'pcgFoldApAndDot', [
          makeStorageEntry(27, 'uniform'),           // pcgParams
          makeStorageEntry(3, 'read-only-storage'),  // camStatic
          makeStorageEntry(18, 'read-only-storage'), // camChunks
          makeStorageEntry(24, 'read-only-storage'), // inY
          makeStorageEntry(28, 'storage'),           // pcgScalars
          makeStorageEntry(29, 'storage'),           // pcgXRZ
          makeStorageEntry(30, 'read-only-storage'), // outYR
          makeStorageEntry(34, 'read-only-storage'), // camPartialsR
          makeStorageEntry(36, 'storage'),           // pcgIndirect
        ]),
        createPipelineEntry(device, module, 'pcgStepUpdate', [
          makeStorageEntry(27, 'uniform'),           // pcgParams
          makeStorageEntry(28, 'storage'),           // pcgScalars
          makeStorageEntry(29, 'storage'),           // pcgXRZ
          makeStorageEntry(31, 'storage'),           // inYRW
          makeStorageEntry(32, 'read-only-storage'), // pcgBlocks
          makeStorageEntry(33, 'read-only-storage'), // pcgBlockData
          makeStorageEntry(35, 'read-only-storage'), // rhsYR
          makeStorageEntry(36, 'storage'),           // pcgIndirect
        ]),
      ]);

      const oomErr = await device.popErrorScope();
      const valErr = await device.popErrorScope();
      if (oomErr || valErr) {
        return null;
      }

      return {
        evalObs,
        reducePoints,
        invertPointsAndRhsObs,
        buildPoseBlocks,
        buildCamBlocksChunked,
        reducePoses,
        reduceCamsChunked,
        schurMatVecPoints,
        backSubstituteX,
        evalModelChange,
        evalTrialCost,
        pcgInit,
        pcgFoldApAndDot,
        pcgStepUpdate,
      };
    } catch {
      try { await device.popErrorScope(); } catch { /* ignore */ }
      try { await device.popErrorScope(); } catch { /* ignore */ }
      return null;
    }
  })();

  _pipelineCache.set(device, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Buffer helpers
// ---------------------------------------------------------------------------

export function createTrackedBuffer(
  device: GPUDevice,
  createdBuffers: GPUBuffer[],
  label: string,
  size: number,
  usage: GPUBufferUsageFlags,
): GPUBuffer {
  const buf = device.createBuffer({ label: `keystone-ba:${label}`, size, usage });
  createdBuffers.push(buf);
  return buf;
}

export function writeTyped(
  device: GPUDevice,
  buf: GPUBuffer,
  arr: ArrayBufferView | ArrayBuffer,
): void {
  if (arr instanceof ArrayBuffer) {
    device.queue.writeBuffer(buf, 0, arr);
  } else {
    device.queue.writeBuffer(buf, 0, arr.buffer as ArrayBuffer, arr.byteOffset, arr.byteLength);
  }
}

export function createBindGroup(
  device: GPUDevice,
  entry: PipelineEntry,
  items: Array<[number, GPUBuffer]>,
): GPUBindGroup {
  return device.createBindGroup({
    layout: entry.layout,
    entries: items.map(([binding, buffer]) => ({ binding, resource: { buffer } })),
  });
}

export async function readBufferF32(
  stage: GPUBuffer,
  bytes: number,
  dst: Float32Array,
): Promise<void> {
  await stage.mapAsync(GPUMapMode.READ, 0, bytes);
  try {
    dst.set(new Float32Array(stage.getMappedRange(0, bytes)));
  } finally {
    stage.unmap();
  }
}
