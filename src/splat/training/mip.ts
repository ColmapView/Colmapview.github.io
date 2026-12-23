import type { TrainingView } from './inputs';
import {
  type BufferSlice, COMMON, createDynamicPipeline, dispatchGaussians,
  FRAME_BYTES, type KernelContext, type Population,
} from './kernels';
import mip from './mip.wgsl?raw';

const CAMERA_FLOATS = 20;

/** The smallest visible training depth sets each Gaussian's world-space low pass. */
export async function createMipFilter({ device, frame, params, createBuffer }: KernelContext, views: TrainingView[]) {
  const cameras = createBuffer({
    label: 'Training camera frusta', size: views.length * CAMERA_FLOATS * 4,
    usage: GPUBufferUsage.STORAGE, mappedAtCreation: true,
  });
  const packed = new Float32Array(cameras.getMappedRange());
  for (let i = 0; i < views.length; i++) {
    const { camera, width, height } = views[i];
    const base = CAMERA_FLOATS * i;
    for (let j = 0; j < 12; j++) packed[base + j] = camera[j];
    const fx = camera[12], fy = camera[13], cx = camera[14], cy = camera[15];
    // Convert the 15% image border to ray slopes once, avoiding divisions per splat.
    packed[base + 12] = (-0.15 * width - cx) / fx;
    packed[base + 13] = (-0.15 * height - cy) / fy;
    packed[base + 14] = (1.15 * width - cx) / fx;
    packed[base + 15] = (1.15 * height - cy) / fy;
    // Exact per-camera min_k(z_k / f_k) using max(fx, fy).
    packed[base + 16] = 1 / Math.max(fx, fy);
  }
  cameras.unmap();

  const label = '3D Gaussian camera filter';
  const bindings = [
    { binding: 0, buffer: cameras, type: 'read-only-storage' as const },
    { binding: 1, buffer: params, type: 'storage' as const },
    { binding: 2, buffer: frame, type: 'uniform' as const, dynamic: true, size: FRAME_BYTES },
  ];
  // Keep dynamic offset strictly on binding 2 (ascending binding order: only 2 is dynamic).
  const module = device.createShaderModule({ label, code: `${COMMON}\n${mip}` });
  const pipeline = await createDynamicPipeline(device, label, module, 'smoothGaussians', bindings, {
    sigmaScale: Math.sqrt(0.2),
  });
  const layout = pipeline.getBindGroupLayout(0);
  const groups = new WeakMap<GPUBuffer, GPUBindGroup>();
  const getGroup = (frameBuffer: GPUBuffer) => {
    let group = groups.get(frameBuffer);
    if (!group) {
      group = device.createBindGroup({
        label, layout,
        entries: [
          { binding: 0, resource: { buffer: cameras } },
          { binding: 1, resource: { buffer: params } },
          { binding: 2, resource: { buffer: frameBuffer, offset: 0, size: FRAME_BYTES } },
        ],
      });
      groups.set(frameBuffer, group);
    }
    return group;
  };
  const dispatchInPass = (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => {
    const f = frameSlice?.buffer ?? frame;
    const offset = frameSlice?.offset ?? 0;
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, getGroup(f), [offset]);
    dispatchGaussians(pass, count);
  };
  const run = ((encoder: GPUCommandEncoder, count: Population) => {
    const pass = encoder.beginComputePass({ label });
    dispatchInPass(pass, count);
    pass.end();
  }) as {
    (encoder: GPUCommandEncoder, count: Population): void;
    dispatchInPass: (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => void;
  };
  run.dispatchInPass = dispatchInPass;
  return run;
}
