import type { TrainingView } from './inputs';
import { COMMON, dispatchGaussians, type KernelContext, type Population } from './kernels';
import mip from './mip.wgsl?raw';

const CAMERA_FLOATS = 16;

/** The smallest visible training depth sets each Gaussian's world-space low pass. */
export async function createMipFilter({ device, frame, params, createBuffer }: KernelContext, views: TrainingView[]) {
  const cameras = createBuffer({
    label: 'Training camera frusta', size: views.length * CAMERA_FLOATS * 4,
    usage: GPUBufferUsage.STORAGE, mappedAtCreation: true,
  });
  const packed = new Float32Array(cameras.getMappedRange());
  let maxFx = 0;
  for (let i = 0; i < views.length; i++) {
    const { camera, width, height } = views[i];
    const base = CAMERA_FLOATS * i;
    for (let j = 0; j < 12; j++) packed[base + j] = camera[j];
    const fx = camera[12], fy = camera[13], cx = camera[14], cy = camera[15];
    maxFx = Math.max(maxFx, fx);
    // Convert the 15% image border to ray slopes once, avoiding divisions per splat.
    packed[base + 12] = (-0.15 * width - cx) / fx;
    packed[base + 13] = (-0.15 * height - cy) / fy;
    packed[base + 14] = (1.15 * width - cx) / fx;
    packed[base + 15] = (1.15 * height - cy) / fy;
  }
  cameras.unmap();

  const label = '3D Gaussian camera filter';
  const pipeline = await device.createComputePipelineAsync({
    label, layout: 'auto',
    compute: {
      module: device.createShaderModule({ label, code: `${COMMON}\n${mip}` }),
      entryPoint: 'smoothGaussians', constants: { sigmaPerDepth: Math.sqrt(0.2) / maxFx },
    },
  });
  const group = device.createBindGroup({
    label, layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: cameras } },
      { binding: 1, resource: { buffer: params } },
      { binding: 2, resource: { buffer: frame } },
    ],
  });
  return (encoder: GPUCommandEncoder, count: Population) => {
    const pass = encoder.beginComputePass({ label });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    dispatchGaussians(pass, count);
    pass.end();
  };
}
