import type { Vec3Tuple, WebGpuGaussianCloudBounds } from '../core/gaussianCloudPacking';
import {
  assertWebGpuDeviceMeetsSplatRequiredLimits, getWebGpuSplatBufferRequirementsForCloudShape,
} from '../core/webGpuSplatLimits';
import type { TrainingData } from './types';
import { commonWgsl, CORE_BYTES, type KernelContext, shBytesForDegree } from './kernels';
import preview from './preview.wgsl?raw';
import { GaussianSceneHandle } from '../core/resident';

const GROUP_SIZE = 128;

// Appended only to the SH3 preview shader module so SH2 keeps Bands = array<vec4f, 6>.
const PREVIEW_SH3_WGSL = /* wgsl */ `
@group(0) @binding(5) var<storage, read_write> sh3: array<f32>;

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreviewSh3(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  packCore(i);
  // Viewer SH3 layout stores 15 tightly packed RGB triples (45 floats = 180 B) per Gaussian.
  // Training SH3 bands hold 12 vec4f slots (48 floats) with trailing padding in [11].yzw.
  let dst = i * 45u;
  for (var slot = 0u; slot < 11u; slot++) {
    let v = bands[i][slot];
    let o = dst + slot * 4u;
    sh3[o] = v.x;
    sh3[o + 1u] = v.y;
    sh3[o + 2u] = v.z;
    sh3[o + 3u] = v.w;
  }
  sh3[dst + 44u] = bands[i][11].x;
}
`;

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
  sh3?: GPUComputePipeline;
};

export async function compilePreviewPipelines(device: GPUDevice, shDegree: 0 | 1 | 2 | 3 = 2): Promise<PreviewPipelines> {
  const label = 'Gaussian training preview';
  const module = device.createShaderModule({ label, code: `${commonWgsl(2)}\nconst PREVIEW_GROUP = ${GROUP_SIZE}u;\n${preview}` });
  const sh3Module = shDegree === 3
    ? device.createShaderModule({ label: `${label} (SH3)`, code: `${commonWgsl(3)}\nconst PREVIEW_GROUP = ${GROUP_SIZE}u;\n${preview}\n${PREVIEW_SH3_WGSL}` })
    : undefined;
  const [full, sh1, core, sh3] = await Promise.all([
    device.createComputePipelineAsync({ label, layout: 'auto', compute: { module, entryPoint: 'packPreview' } }),
    device.createComputePipelineAsync({ label: `${label} (SH1)`, layout: 'auto', compute: { module, entryPoint: 'packPreviewSh1' } }),
    device.createComputePipelineAsync({ label: `${label} (core)`, layout: 'auto', compute: { module, entryPoint: 'packPreviewCore' } }),
    sh3Module
      ? device.createComputePipelineAsync({ label: `${label} (SH3)`, layout: 'auto', compute: { module: sh3Module, entryPoint: 'packPreviewSh3' } })
      : Promise.resolve(undefined),
  ]);
  return { full, sh1, core, ...(sh3 ? { sh3 } : {}) };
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
  const pipelines = precompiled && (shDegree !== 3 || precompiled.sh3)
    ? precompiled
    : await compilePreviewPipelines(device, shDegree);
  signal.throwIfAborted();

  const sceneId = `training:${crypto.randomUUID()}`;
  const gaussianBuffer = device.createBuffer({
    label: 'Preview Gaussians', size: allocation.gaussianBufferBytes, usage: GPUBufferUsage.STORAGE,
  });
  let shBuffer: GPUBuffer;
  try {
    shBuffer = device.createBuffer({
      label: shDegree === 0 ? 'Preview SH (unused)' : shDegree === 1 ? 'Preview SH1' : shDegree === 3 ? 'Preview SH3' : 'Preview SH2',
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
    const useSh3 = useSh && shDegree === 3;
    if (handle.scene?.count !== count) {
      fullGroup = undefined;
      sh1Group = undefined;
      coreGroup = undefined;
    }
    const pipeline = useSh ? (useSh3 ? pipelines.sh3! : useSh1 ? pipelines.sh1 : pipelines.full) : pipelines.core;
    let group = useSh ? (useSh1 ? sh1Group : fullGroup) : coreGroup;
    if (!group) {
      // The final pack runs after training scratch is freed. Bind only the
      // live prefix so the shader can use arrayLength without the frame uniform.
      group = device.createBindGroup({
        label, layout: pipeline.getBindGroupLayout(0),
        entries: useSh
          ? [
            { binding: 0, resource: { buffer: params, size: count * CORE_BYTES } },
            { binding: 1, resource: { buffer: bands, size: count * shBytesForDegree(shDegree) } },
            { binding: 2, resource: { buffer: gaussianBuffer } },
            { binding: useSh3 ? 5 : useSh1 ? 4 : 3, resource: { buffer: shBuffer } },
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
