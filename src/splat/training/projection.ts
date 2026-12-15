import { COMMON, CORE_BYTES, dispatchGaussians, type KernelContext, type Population, SH_BYTES, STATS_BYTES } from './kernels';
import projection from './projection.wgsl?raw';
import growth from './projectionGrowth.wgsl?raw';

const SCORE_BINS = 256;

type Dispatch = (pass: GPUComputePassEncoder, count?: Population) => void;
type Encode = (encoder: GPUCommandEncoder, count: Population, descriptor?: GPUComputePassDescriptor) => void;

function encode(dispatch: Dispatch): Encode {
  return (encoder, count, descriptor) => {
    const pass = encoder.beginComputePass(descriptor);
    dispatch(pass, count);
    pass.end();
  };
}

export async function createProjection(ctx: KernelContext): Promise<{
  project: Encode;
  update: Encode;
  grow: (encoder: GPUCommandEncoder, count: Population) => GPUBuffer;
  reset: Encode;
  history: GPUBuffer;
}> {
  const { device, capacity, frame, params, projected, gradients } = ctx;
  const module = device.createShaderModule({
    label: 'Gaussian projection, Adam and density control',
    code: `${COMMON}
      const SCORE_BINS = ${SCORE_BINS}u;
      ${projection}
      ${growth}`,
  });
  const moments = ctx.createBuffer({
    label: 'Gaussian packed Adam moments',
    size: capacity * CORE_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });
  const bandMoments = ctx.createBuffer({
    label: 'Gaussian SH packed Adam moments',
    size: capacity * SH_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });
  const history = ctx.createBuffer({
    label: 'Gaussian optimization and growth history',
    size: capacity * 48,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  });
  const countBuffer = ctx.createBuffer({
    label: 'Gaussian growth counts and score histogram',
    // Six count/compaction words, then one counter per upgrade cost per bin.
    size: (6 + SCORE_BINS * 3) * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });

  // After Adam, the projection and raster gradients are dead until the next
  // step. Rebind their storage as split candidates and vacant slot indices.
  const buffers = {
    0: frame, 1: params, 2: projected, 3: gradients, 4: moments, 5: history,
    6: countBuffer, 7: projected, 8: gradients, 9: ctx.stats,
    // Structure also includes projection.wgsl and uses bindings through 12.
    13: ctx.bands, 14: bandMoments,
  };
  async function kernel(entryPoint: string, ...bindings: (keyof typeof buffers)[]): Promise<Dispatch> {
    const pipeline = await device.createComputePipelineAsync({
      label: entryPoint,
      layout: 'auto',
      compute: { module, entryPoint },
    });
    const group = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: bindings.map(binding => ({ binding, resource: { buffer: buffers[binding] } })),
    });
    return (pass, count) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      if (count === undefined) pass.dispatchWorkgroups(1);
      else dispatchGaussians(pass, count);
    };
  }

  const [project, update, reset, classify, budget, collect, compact, split, publish] = await Promise.all([
    kernel('projectGaussians', 0, 1, 2, 3, 13),
    kernel('updateGaussians', 0, 1, 2, 3, 4, 5, 13, 14),
    kernel('resetOpacity', 0, 1, 4),
    kernel('classifyGaussians', 0, 1, 5, 6, 7),
    kernel('budgetGrowth', 0, 6),
    kernel('collectVacancies', 0, 1, 6, 7, 8),
    kernel('compactGaussians', 0, 1, 4, 5, 6, 7, 8, 13, 14),
    kernel('splitGaussians', 0, 1, 4, 5, 6, 7, 13, 14),
    kernel('publishGrowth', 0, 6, 9),
  ]);
  return {
    project: encode(project),
    update: encode(update),
    reset: encode(reset),
    history,
    grow(encoder, count) {
      encoder.clearBuffer(countBuffer);
      const pass = encoder.beginComputePass();
      classify(pass, count);
      budget(pass);
      collect(pass, count);
      compact(pass, count);
      split(pass, count);
      publish(pass);
      pass.end();
      // The filter and every subsequent frame see this prefix in queue order,
      // including a final split with no next frame to upload.
      encoder.copyBufferToBuffer(ctx.stats, STATS_BYTES - 4, frame, frame.size - 4, 4);
      return ctx.stats;
    },
  };
}
