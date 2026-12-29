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
  readonly buildPoseSchurBlocks: PipelineEntry;
  readonly buildCamBlocksChunked: PipelineEntry;
  readonly reducePoses: PipelineEntry;
  readonly reduceCamsChunked: PipelineEntry;
  readonly schurMatVecPoints: PipelineEntry;
  readonly backSubstituteX: PipelineEntry;
  readonly evalModelChange: PipelineEntry;
  readonly evalTrialCost: PipelineEntry;
  readonly pcgInitSetup: PipelineEntry;
  readonly pcgApplyBlocks: PipelineEntry;
  readonly pcgInitDot: PipelineEntry;
  readonly pcgFoldApAndDot: PipelineEntry;
  readonly pcgStepPrimal: PipelineEntry;
  readonly pcgStepBeta: PipelineEntry;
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
      const u31 = makeStorageEntry(31, 'uniform');
      const [
        evalObs,
        reducePoints,
        invertPointsAndRhsObs,
        buildPoseBlocks,
        buildPoseSchurBlocks,
        buildCamBlocksChunked,
        reducePoses,
        reduceCamsChunked,
        schurMatVecPoints,
        backSubstituteX,
        evalModelChange,
        evalTrialCost,
        pcgInitSetup,
        pcgApplyBlocks,
        pcgInitDot,
        pcgFoldApAndDot,
        pcgStepPrimal,
        pcgStepBeta,
      ] = await Promise.all([
        createPipelineEntry(device, module, 'evalObs', [
          u0,
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(3, 'read-only-storage'),  // sceneParams
          makeStorageEntry(4, 'read-only-storage'),  // ptXyz
          makeStorageEntry(5, 'storage'),            // obsEvalRW
          makeStorageEntry(7, 'storage'),            // obsJyRW
          makeStorageEntry(11, 'storage'),           // wgStats
        ]),
        createPipelineEntry(device, module, 'reducePoints', [
          u0,
          makeStorageEntry(12, 'read-only-storage'), // ptPtr
          makeStorageEntry(6, 'read-only-storage'),  // obsEvalR
          makeStorageEntry(13, 'storage'),           // ptNormalRW
          makeStorageEntry(9, 'storage'),            // obsSRW
          makeStorageEntry(11, 'storage'),           // wgStats
        ]),
        createPipelineEntry(device, module, 'invertPointsAndRhsObs', [
          u0,
          makeStorageEntry(12, 'read-only-storage'), // ptPtr
          makeStorageEntry(14, 'read-only-storage'), // ptNormalR
          makeStorageEntry(6, 'read-only-storage'),  // obsEvalR
          makeStorageEntry(15, 'storage'),           // ptVinvRW
          makeStorageEntry(9, 'storage'),            // obsSRW
          makeStorageEntry(11, 'storage'),           // wgStats
        ]),
        createPipelineEntry(device, module, 'buildPoseBlocks', [
          u0,
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(17, 'read-only-storage'), // imgObsList
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(8, 'read-only-storage'),  // obsJyR
          makeStorageEntry(23, 'storage'),           // diagY
        ]),
        createPipelineEntry(device, module, 'buildPoseSchurBlocks', [
          u0,
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(17, 'read-only-storage'), // imgObsList
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(6, 'read-only-storage'),  // obsEvalR
          makeStorageEntry(8, 'read-only-storage'),  // obsJyR
          makeStorageEntry(16, 'read-only-storage'), // ptVinvR
          makeStorageEntry(22, 'storage'),           // poseBlocks
        ]),
        createPipelineEntry(device, module, 'buildCamBlocksChunked', [
          u0,
          makeStorageEntry(19, 'read-only-storage'), // camChunks
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(18, 'read-only-storage'), // camObsList
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(8, 'read-only-storage'),  // obsJyR
          makeStorageEntry(26, 'storage'),           // camBlockPartials
        ]),
        createPipelineEntry(device, module, 'reducePoses', [
          u0,
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(17, 'read-only-storage'), // imgObsList
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(10, 'read-only-storage'), // obsSR
          makeStorageEntry(8, 'read-only-storage'),  // obsJyR
          makeStorageEntry(20, 'storage'),           // outY
        ]),
        createPipelineEntry(device, module, 'reduceCamsChunked', [
          u0,
          makeStorageEntry(19, 'read-only-storage'), // camChunks
          makeStorageEntry(18, 'read-only-storage'), // camObsList
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(10, 'read-only-storage'), // obsSR
          makeStorageEntry(8, 'read-only-storage'),  // obsJyR
          makeStorageEntry(24, 'storage'),           // camPartials
        ]),
        createPipelineEntry(device, module, 'schurMatVecPoints', [
          u0,
          makeStorageEntry(12, 'read-only-storage'), // ptPtr
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(8, 'read-only-storage'),  // obsJyR
          makeStorageEntry(6, 'read-only-storage'),  // obsEvalR
          makeStorageEntry(16, 'read-only-storage'), // ptVinvR
          makeStorageEntry(27, 'read-only-storage'), // inY
          makeStorageEntry(9, 'storage'),            // obsSRW
        ]),
        createPipelineEntry(device, module, 'backSubstituteX', [
          u0,
          makeStorageEntry(12, 'read-only-storage'), // ptPtr
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(8, 'read-only-storage'),  // obsJyR
          makeStorageEntry(6, 'read-only-storage'),  // obsEvalR
          makeStorageEntry(16, 'read-only-storage'), // ptVinvR
          makeStorageEntry(35, 'read-only-storage'), // pcgXRZR
          makeStorageEntry(29, 'storage'),           // deltaXRW
        ]),
        createPipelineEntry(device, module, 'evalModelChange', [
          u0,
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(6, 'read-only-storage'),  // obsEvalR
          makeStorageEntry(8, 'read-only-storage'),  // obsJyR
          makeStorageEntry(30, 'read-only-storage'), // deltaXR
          makeStorageEntry(35, 'read-only-storage'), // pcgXRZR
          makeStorageEntry(11, 'storage'),           // wgStats
        ]),
        createPipelineEntry(device, module, 'evalTrialCost', [
          u0,
          makeStorageEntry(1, 'read-only-storage'),  // obsStatic
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(3, 'read-only-storage'),  // sceneParams
          makeStorageEntry(4, 'read-only-storage'),  // ptXyz
          makeStorageEntry(30, 'read-only-storage'), // deltaXR
          makeStorageEntry(6, 'read-only-storage'),  // obsEvalR
          makeStorageEntry(11, 'storage'),           // wgStats
        ]),
        createPipelineEntry(device, module, 'pcgInitSetup', [
          u31,
          makeStorageEntry(32, 'storage'),           // pcgScalars
          makeStorageEntry(34, 'storage'),           // pcgXRZ
          makeStorageEntry(39, 'storage'),           // pcgIndirect
        ]),
        createPipelineEntry(device, module, 'pcgApplyBlocks', [
          u31,
          makeStorageEntry(33, 'read-only-storage'), // pcgScalarsR
          makeStorageEntry(34, 'storage'),           // pcgXRZ
          makeStorageEntry(36, 'read-only-storage'), // pcgBlocks
          makeStorageEntry(37, 'read-only-storage'), // pcgBlockData
        ]),
        createPipelineEntry(device, module, 'pcgInitDot', [
          u31,
          makeStorageEntry(32, 'storage'),           // pcgScalars
          makeStorageEntry(34, 'storage'),           // pcgXRZ
          makeStorageEntry(28, 'storage'),           // inYRW
          makeStorageEntry(39, 'storage'),           // pcgIndirect
        ]),
        createPipelineEntry(device, module, 'pcgFoldApAndDot', [
          u31,
          makeStorageEntry(2, 'read-only-storage'),  // entityStatic
          makeStorageEntry(19, 'read-only-storage'), // camChunks
          makeStorageEntry(27, 'read-only-storage'), // inY
          makeStorageEntry(32, 'storage'),           // pcgScalars
          makeStorageEntry(34, 'storage'),           // pcgXRZ
          makeStorageEntry(21, 'read-only-storage'), // outYR
          makeStorageEntry(25, 'read-only-storage'), // camPartialsR
          makeStorageEntry(39, 'storage'),           // pcgIndirect
        ]),
        createPipelineEntry(device, module, 'pcgStepPrimal', [
          u31,
          makeStorageEntry(32, 'storage'),           // pcgScalars
          makeStorageEntry(34, 'storage'),           // pcgXRZ
          makeStorageEntry(27, 'read-only-storage'), // inY
          makeStorageEntry(38, 'read-only-storage'), // rhsYR
          makeStorageEntry(39, 'storage'),           // pcgIndirect
        ]),
        createPipelineEntry(device, module, 'pcgStepBeta', [
          u31,
          makeStorageEntry(32, 'storage'),           // pcgScalars
          makeStorageEntry(35, 'read-only-storage'), // pcgXRZR
          makeStorageEntry(28, 'storage'),           // inYRW
          makeStorageEntry(39, 'storage'),           // pcgIndirect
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
        buildPoseSchurBlocks,
        buildCamBlocksChunked,
        reducePoses,
        reduceCamsChunked,
        schurMatVecPoints,
        backSubstituteX,
        evalModelChange,
        evalTrialCost,
        pcgInitSetup,
        pcgApplyBlocks,
        pcgInitDot,
        pcgFoldApAndDot,
        pcgStepPrimal,
        pcgStepBeta,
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
