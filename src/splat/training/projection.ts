import {
  type BufferSlice, COMMON, CORE_BYTES, createDynamicPipeline, createFrameBindGroupCache,
  DENSIFY_EVERY, dispatchGaussians, FRAME_BYTES, FRAME_COUNT_OFFSET,
  type KernelContext, type Population, SH_BYTES, STATS_BYTES,
} from './kernels';
import projection from './projection.wgsl?raw';
import growth from './projectionGrowth.wgsl?raw';

const SCORE_BINS = 256;
const HISTORY_BYTES = 40;
const COAST_ENTRY_BYTES = 56; // Coast struct exact size (56 B, align 8).

type Dispatch = (pass: GPUComputePassEncoder, count?: Population, frameSlice?: BufferSlice) => void;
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
  projectInPass: (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => void;
  prepareCoastInPass: (pass: GPUComputePassEncoder, step?: number, steps?: number, frameSlice?: BufferSlice) => void;
  update: Encode;
  updateInPass: (
    pass: GPUComputePassEncoder,
    count: Population,
    step?: number,
    steps?: number,
    coastPrepared?: boolean,
    frameSlice?: BufferSlice,
  ) => void;
  clearGrowth: (encoder: GPUCommandEncoder) => void;
  growInPass: (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => GPUBuffer;
  grow: (encoder: GPUCommandEncoder, count: Population) => GPUBuffer;
  reset: Encode;
  resetInPass: (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => void;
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
    size: capacity * HISTORY_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  });
  const countBuffer = ctx.createBuffer({
    label: 'Gaussian growth counts and score histogram',
    // Six count/compaction words, then one counter per upgrade cost per bin.
    size: (6 + SCORE_BINS * 3) * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const coastTable = ctx.createBuffer({
    label: 'Lazy-Adam coast lookup table',
    size: 99 * COAST_ENTRY_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });

  // After Adam, the projection and raster gradients are dead until the next
  // step. Rebind their storage as split candidates and vacant slot indices.
  const buffers = {
    0: frame, 1: params, 2: projected, 3: gradients, 4: moments, 5: history,
    6: countBuffer, 7: projected, 8: gradients, 9: ctx.stats,
    // Structure also includes projection.wgsl and uses bindings through 12.
    13: ctx.bands, 14: bandMoments, 15: coastTable,
  };
  async function kernel(entryPoint: string, ...bindings: (keyof typeof buffers)[]): Promise<Dispatch> {
    const hasFrame = bindings[0] === 0;
    const specs = bindings.map(binding => ({
      binding,
      buffer: buffers[binding],
      type: (binding === 0 ? 'uniform' : 'storage') as GPUBufferBindingType,
      dynamic: binding === 0,
      size: binding === 0 ? FRAME_BYTES : undefined,
    }));
    const pipeline = hasFrame
      ? await createDynamicPipeline(device, entryPoint, module, entryPoint, specs)
      : await device.createComputePipelineAsync({
        label: entryPoint, layout: 'auto', compute: { module, entryPoint },
      });
    const cache = hasFrame ? createFrameBindGroupCache(device, pipeline, specs, entryPoint) : undefined;
    const staticGroup = !hasFrame ? device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: bindings.map(binding => ({ binding, resource: { buffer: buffers[binding] } })),
    }) : undefined;
    return (pass, count, frameSlice) => {
      pass.setPipeline(pipeline);
      if (cache) {
        pass.setBindGroup(0, cache.get(frameSlice?.buffer ?? frame), [frameSlice?.offset ?? 0]);
      } else {
        pass.setBindGroup(0, staticGroup!);
      }
      if (count === undefined) pass.dispatchWorkgroups(1);
      else dispatchGaussians(pass, count);
    };
  }

  const [project, prepareCoast, update, reset, classify, budget, collect, compact, split, publish] = await Promise.all([
    kernel('projectGaussians', 0, 1, 2, 3, 13),
    kernel('prepareCoast', 0, 15),
    kernel('updateGaussians', 0, 1, 2, 3, 4, 5, 13, 14, 15),
    kernel('resetOpacity', 0, 1, 4),
    kernel('classifyGaussians', 0, 1, 5, 6, 7),
    kernel('budgetGrowth', 0, 6),
    kernel('collectVacancies', 0, 1, 6, 7, 8),
    kernel('compactGaussians', 0, 1, 4, 5, 6, 7, 8, 13, 14),
    kernel('splitGaussians', 0, 1, 4, 5, 6, 7, 13, 14),
    kernel('publishGrowth', 0, 6, 9),
  ]);
  function shouldSkipCoast(step?: number, steps?: number): boolean {
    if (step === undefined || steps === undefined) return false;
    const flushEvery = Math.min(DENSIFY_EVERY, Math.max(1, Math.floor(steps / 30)));
    return step <= flushEvery || (step - 1) % flushEvery === 0;
  }
  const prepareCoastInPass = (
    pass: GPUComputePassEncoder,
    step?: number,
    steps?: number,
    frameSlice?: BufferSlice,
  ) => {
    if (!shouldSkipCoast(step, steps)) prepareCoast(pass, undefined, frameSlice);
  };
  const updateDispatch = (
    pass: GPUComputePassEncoder,
    count: Population,
    step?: number,
    steps?: number,
    coastPrepared = false,
    frameSlice?: BufferSlice,
  ) => {
    if (!coastPrepared) prepareCoastInPass(pass, step, steps, frameSlice);
    update(pass, count, frameSlice);
  };
  const clearGrowth = (encoder: GPUCommandEncoder) => {
    encoder.clearBuffer(countBuffer);
  };
  const growInPass = (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => {
    classify(pass, count, frameSlice);
    budget(pass, undefined, frameSlice);
    collect(pass, count, frameSlice);
    compact(pass, count, frameSlice);
    split(pass, count, frameSlice);
    publish(pass, undefined, frameSlice);
    return ctx.stats;
  };
  return {
    project: encode(project),
    projectInPass: (pass, count, frameSlice) => project(pass, count, frameSlice),
    prepareCoastInPass,
    update: encode((pass, count) => {
      if (count !== undefined) updateDispatch(pass, count);
    }),
    updateInPass: (pass, count, step, steps, coastPrepared, frameSlice) =>
      updateDispatch(pass, count, step, steps, coastPrepared, frameSlice),
    reset: encode(reset),
    resetInPass: (pass, count, frameSlice) => reset(pass, count, frameSlice),
    history,
    clearGrowth,
    growInPass,
    grow(encoder, count) {
      clearGrowth(encoder);
      const pass = encoder.beginComputePass();
      growInPass(pass, count);
      pass.end();
      // The filter and every subsequent frame see this prefix in queue order,
      // including a final split with no next frame to upload.
      encoder.copyBufferToBuffer(ctx.stats, STATS_BYTES - 4, frame, FRAME_COUNT_OFFSET, 4);
      return ctx.stats;
    },
  };
}
