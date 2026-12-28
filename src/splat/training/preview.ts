import type { Vec3Tuple, WebGpuGaussianCloudBounds } from '../core/gaussianCloudPacking';
import {
  assertWebGpuDeviceMeetsSplatRequiredLimits, getWebGpuSplatBufferRequirementsForCloudShape,
} from '../core/webGpuSplatLimits';
import type { TrainingData } from './types';
import { COMMON, CORE_BYTES, type KernelContext, SH_BYTES } from './kernels';
import preview from './preview.wgsl?raw';
import { GaussianSceneHandle } from '../core/resident';

const GROUP_SIZE = 128;

// The renderer needs a depth quantization interval, not a culling volume.
// Allow for movement and splits without reading the optimized positions back.
export function previewBounds({ seeds, extent }: TrainingData): WebGpuGaussianCloudBounds {
  const min: Vec3Tuple = [Infinity, Infinity, Infinity];
  const max: Vec3Tuple = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < seeds.length; i += 6) {
    for (let c = 0; c < 3; c++) {
      const value = seeds[i + c];
      min[c] = Math.min(min[c], value);
      max[c] = Math.max(max[c], value);
    }
  }
  const center: Vec3Tuple = [0, 0, 0];
  const margin = extent * 0.1;
  let size = 0;
  for (let c = 0; c < 3; c++) {
    center[c] = (min[c] + max[c]) * 0.5;
    min[c] -= margin;
    max[c] += margin;
    size = Math.max(size, max[c] - min[c]);
  }
  return { min, max, center, size };
}

export type PreviewPipelines = {
  full: GPUComputePipeline;
  sh1: GPUComputePipeline;
  core: GPUComputePipeline;
};

export async function compilePreviewPipelines(device: GPUDevice): Promise<PreviewPipelines> {
  const label = 'Gaussian training preview';
  const module = device.createShaderModule({ label, code: `${COMMON}\nconst PREVIEW_GROUP = ${GROUP_SIZE}u;\n${preview}` });
  const [full, sh1, core] = await Promise.all([
    device.createComputePipelineAsync({ label, layout: 'auto', compute: { module, entryPoint: 'packPreview' } }),
    device.createComputePipelineAsync({ label: `${label} (SH1)`, layout: 'auto', compute: { module, entryPoint: 'packPreviewSh1' } }),
    device.createComputePipelineAsync({ label: `${label} (core)`, layout: 'auto', compute: { module, entryPoint: 'packPreviewCore' } }),
  ]);
  return { full, sh1, core };
}

export type TrainingPreview = {
  pack: (count: number, step: number, copySh?: boolean) => void;
  retain: (file: File, bounds?: WebGpuGaussianCloudBounds) => void;
  dispose: () => void;
};

export async function createTrainingPreview(
  ctx: KernelContext,
  bounds: WebGpuGaussianCloudBounds,
  signal: AbortSignal,
  precompiled?: PreviewPipelines,
): Promise<TrainingPreview> {
  const { device, params, bands } = ctx;
  signal.throwIfAborted();
  const shDegree = ctx.shDegree;
  const allocation = getWebGpuSplatBufferRequirementsForCloudShape({ count: ctx.capacity, shDegree });
  assertWebGpuDeviceMeetsSplatRequiredLimits(device, allocation);
  const label = 'Gaussian training preview';
  const pipelines = precompiled ?? await compilePreviewPipelines(device);
  signal.throwIfAborted();

  const sceneId = `training:${crypto.randomUUID()}`;
  const gaussianBuffer = device.createBuffer({
    label: 'Preview Gaussians', size: allocation.gaussianBufferBytes, usage: GPUBufferUsage.STORAGE,
  });
  let shBuffer: GPUBuffer;
  try {
    shBuffer = device.createBuffer({
      label: shDegree === 0 ? 'Preview SH (unused)' : shDegree === 1 ? 'Preview SH1' : 'Preview SH2',
      size: Math.max(16, allocation.shBufferBytes),
      usage: GPUBufferUsage.STORAGE,
    });
  } catch (error) {
    gaussianBuffer.destroy();
    throw error;
  }
  // The handle never points back at this packer, its optimizer parameters or bind group.
  const handle = new GaussianSceneHandle({
    sceneId, device, shDegree, bounds, gaussianBuffer, shBuffer,
  }, signal);
  let fullGroup: GPUBindGroup | undefined;
  let sh1Group: GPUBindGroup | undefined;
  let coreGroup: GPUBindGroup | undefined;

  function pack(count: number, step: number, copySh = shDegree >= 1) {
    signal.throwIfAborted();
    const useSh = shDegree >= 1 && copySh;
    const useSh1 = useSh && shDegree === 1;
    if (handle.scene?.count !== count) {
      fullGroup = undefined;
      sh1Group = undefined;
      coreGroup = undefined;
    }
    const pipeline = useSh ? (useSh1 ? pipelines.sh1 : pipelines.full) : pipelines.core;
    let group = useSh ? (useSh1 ? sh1Group : fullGroup) : coreGroup;
    if (!group) {
      // The final pack runs after training scratch is freed. Bind only the
      // live prefix so the shader can use arrayLength without the frame uniform.
      group = device.createBindGroup({
        label, layout: pipeline.getBindGroupLayout(0),
        entries: useSh
          ? [
            { binding: 0, resource: { buffer: params, size: count * CORE_BYTES } },
            { binding: 1, resource: { buffer: bands, size: count * SH_BYTES } },
            { binding: 2, resource: { buffer: gaussianBuffer } },
            { binding: useSh1 ? 4 : 3, resource: { buffer: shBuffer } },
          ]
          : [
            { binding: 0, resource: { buffer: params, size: count * CORE_BYTES } },
            { binding: 2, resource: { buffer: gaussianBuffer } },
          ],
      });
      if (useSh1) sh1Group = group;
      else if (useSh) fullGroup = group;
      else coreGroup = group;
    }
    const encoder = device.createCommandEncoder({ label });
    const pass = encoder.beginComputePass({ label });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(Math.ceil(count / GROUP_SIZE));
    pass.end();
    // Viewer commands use this same queue, so no map or CPU fence is needed.
    device.queue.submit([encoder.finish()]);
    handle.publish(count, step);
  }
  return {
    pack,
    retain: (file, updatedBounds) => handle.retain(file, undefined, updatedBounds),
    dispose: handle.dispose,
  };
}
