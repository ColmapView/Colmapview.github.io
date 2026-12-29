import {
  type BufferSlice, COMMON, CORE_BYTES, createComputeKernel,
  DENSIFY_EVERY, dispatchGaussians, FRAME_BYTES, FRAME_COUNT_OFFSET,
  type KernelContext, type Population, SH_BYTES, STATS_BYTES,
} from './kernels';
import commonProjection from './commonProjection.wgsl?raw';
import projection from './projection.wgsl?raw';
import projectionBatch from './projectionBatch.wgsl?raw';
import growth from './projectionGrowth.wgsl?raw';

const SCORE_BINS = 256;
const HISTORY_BYTES = 40;
const COAST_ENTRY_BYTES = 64; // Coast struct padded to align 16 / size 64 for uniform array binding.
const MAX_COAST_GAP = 24;
const PROJECTION_GROUP = 128;

export function isFlushStep(step: number, steps: number): boolean {
  const flushEvery = Math.min(25, Math.min(DENSIFY_EVERY, Math.max(1, Math.floor(steps / 30))));
  return step <= flushEvery || step % flushEvery === 0 || step % DENSIFY_EVERY === 0 || step === steps;
}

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
  finalizeActiveInPass: (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => void;
  clearActiveInPass: (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => void;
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
  updateActiveInPass: (pass: GPUComputePassEncoder, frameSlice?: BufferSlice, activeFinalized?: boolean) => void;
  clearBatchActiveInPass: (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => void;
  accumulateWorldGradsInPass: (pass: GPUComputePassEncoder, frameSlice?: BufferSlice, activeFinalized?: boolean) => void;
  applyBatchAdamInPass: (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => void;
  applyBatchAdamFullInPass: (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => void;
  clearGrowth: (encoder: GPUCommandEncoder) => void;
  growInPass: (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => GPUBuffer;
  grow: (encoder: GPUCommandEncoder, count: Population) => GPUBuffer;
  reset: Encode;
  resetInPass: (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => void;
  history: GPUBuffer;
}> {
  const { device, capacity, frame, params, projected, gradients, activeIds, activeDispatch } = ctx;
  const useBatch = ctx.batchViews > 1;
  const module = device.createShaderModule({
    label: 'Gaussian projection, Adam and density control',
    code: `${COMMON}
      const SCORE_BINS = ${SCORE_BINS}u;
      ${commonProjection}
      ${projection}
      ${useBatch ? projectionBatch : ''}
      ${growth}`,
  });
  const moments = ctx.createBuffer({
    label: 'Gaussian packed Adam moments',
    size: capacity * CORE_BYTES,
    usage: GPUBufferUsage.STORAGE,
  });
  const bandMoments = ctx.createBuffer({
    label: ctx.shDegree === 0 ? 'Gaussian SH packed Adam moments (unused)' : 'Gaussian SH packed Adam moments',
    size: ctx.shDegree === 0 ? SH_BYTES : capacity * SH_BYTES,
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
    size: MAX_COAST_GAP * COAST_ENTRY_BYTES,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.UNIFORM,
  });
  const activeIdsCapacity = Math.ceil(capacity / PROJECTION_GROUP) * PROJECTION_GROUP;
  const worldGradCore = useBatch ? ctx.createBuffer({
    label: 'Batch world-space core gradients',
    size: capacity * CORE_BYTES,
    usage: GPUBufferUsage.STORAGE,
  }) : undefined;
  const worldGradBands = useBatch ? ctx.createBuffer({
    label: ctx.shDegree === 0 ? 'Batch world-space SH gradients (unused)' : 'Batch world-space SH gradients',
    size: ctx.shDegree === 0 ? SH_BYTES : capacity * SH_BYTES,
    usage: GPUBufferUsage.STORAGE,
  }) : undefined;
  const batchActiveIds = useBatch ? ctx.createBuffer({
    label: 'Batch active Gaussian indices',
    size: activeIdsCapacity * 4,
    usage: GPUBufferUsage.STORAGE,
  }) : undefined;
  const batchActiveDispatch = useBatch ? ctx.createBuffer({
    label: 'Batch active Gaussian indirect dispatch',
    size: 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST,
  }) : undefined;

  // After Adam, the projection and raster gradients are dead until the next
  // step. Rebind their storage as split candidates and vacant slot indices.
  const buffers: Record<number, GPUBuffer | undefined> = {
    0: frame, 1: params, 2: projected, 3: gradients, 4: moments, 5: history,
    6: countBuffer, 7: projected, 8: gradients, 9: ctx.stats,
    // Structure also includes commonProjection.wgsl and uses bindings through 12.
    13: ctx.bands, 14: bandMoments, 15: coastTable,
    16: activeIds, 17: activeDispatch, 18: coastTable,
  };
  if (useBatch) {
    buffers[19] = worldGradCore;
    buffers[20] = worldGradBands;
    buffers[21] = batchActiveIds;
    buffers[22] = batchActiveDispatch;
  }
  async function bindKernel(entryPoint: string, ...bindings: number[]) {
    return createComputeKernel(
      device,
      module,
      entryPoint,
      bindings.map(binding => {
        const buffer = buffers[binding];
        if (!buffer) throw new Error(`Missing projection buffer for binding ${binding}`);
        return {
          binding,
          buffer,
          type: (binding === 0 || binding === 18 ? 'uniform' : 'storage') as GPUBufferBindingType,
          dynamic: binding === 0,
          size: binding === 0 ? FRAME_BYTES : undefined,
        };
      }),
      frame,
    );
  }
  async function kernel(entryPoint: string, ...bindings: number[]): Promise<Dispatch> {
    const bind = await bindKernel(entryPoint, ...bindings);
    return (pass, count, frameSlice) => {
      bind(pass, frameSlice);
      if (count === undefined) pass.dispatchWorkgroups(1);
      else dispatchGaussians(pass, count);
    };
  }

  const [
    project, prepareCoast, finalizeActive, update, bindUpdateActive,
    reset, classify, budget, collect, compact, split, publish,
    batchKernels,
  ] = await Promise.all([
    kernel('projectGaussians', 0, 1, 2, 3, 13, 16, 17),
    kernel('prepareCoast', 0, 15, 17),
    kernel('finalizeActiveDispatch', 0, 16, 17),
    kernel('updateGaussians', 0, 1, 2, 3, 4, 5, 13, 14, 18),
    bindKernel('updateActiveGaussians', 0, 1, 2, 3, 4, 5, 13, 14, 16, 18),
    kernel('resetOpacity', 0, 1, 4, 5),
    kernel('classifyGaussians', 0, 1, 5, 6, 7),
    kernel('budgetGrowth', 0, 6),
    kernel('collectVacancies', 0, 1, 6, 7, 8),
    kernel('compactGaussians', 0, 1, 4, 5, 6, 7, 8, 13, 14),
    kernel('splitGaussians', 0, 1, 4, 5, 6, 7, 13, 14),
    kernel('publishGrowth', 0, 6, 9),
    useBatch ? Promise.all([
      kernel('clearActiveDispatch', 17),
      kernel('clearBatchActive', 22),
      kernel('finalizeBatchActiveDispatch', 0, 21, 22),
      bindKernel('accumulateWorldGrads', 0, 1, 2, 3, 5, 13, 16, 19, 20, 21, 22),
      bindKernel('applyBatchAdam', 0, 1, 4, 5, 13, 14, 18, 19, 20, 21),
      kernel('applyBatchAdamFull', 0, 1, 4, 5, 13, 14, 18, 19, 20),
    ]) : Promise.resolve(undefined),
  ]);
  const noop = () => {};
  const clearActiveInPass = batchKernels
    ? (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => batchKernels[0](pass, undefined, frameSlice)
    : (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => prepareCoast(pass, undefined, frameSlice);
  const clearBatchActiveInPass = batchKernels
    ? (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => batchKernels[1](pass, undefined, frameSlice)
    : noop;
  const finalizeActiveInPass = (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => {
    finalizeActive(pass, undefined, frameSlice);
  };
  const accumulateWorldGradsInPass = batchKernels
    ? (pass: GPUComputePassEncoder, frameSlice?: BufferSlice, activeFinalized = false) => {
      if (!activeFinalized) finalizeActive(pass, undefined, frameSlice);
      batchKernels[3](pass, frameSlice);
      pass.dispatchWorkgroupsIndirect(activeDispatch, 0);
    }
    : noop;
  const applyBatchAdamInPass = batchKernels
    ? (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => {
      batchKernels[2](pass, undefined, frameSlice);
      batchKernels[4](pass, frameSlice);
      pass.dispatchWorkgroupsIndirect(batchActiveDispatch!, 0);
    }
    : noop;
  const applyBatchAdamFullInPass = batchKernels
    ? (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => {
      batchKernels[5](pass, count, frameSlice);
    }
    : noop;
  const prepareCoastInPass = (
    pass: GPUComputePassEncoder,
    _step?: number,
    _steps?: number,
    frameSlice?: BufferSlice,
  ) => {
    // Always run prepareCoast so activeDispatch[3] is cleared before projectGaussians.
    prepareCoast(pass, undefined, frameSlice);
  };
  const updateActiveInPass = (pass: GPUComputePassEncoder, frameSlice?: BufferSlice, activeFinalized = false) => {
    if (!activeFinalized) finalizeActive(pass, undefined, frameSlice);
    bindUpdateActive(pass, frameSlice);
    pass.dispatchWorkgroupsIndirect(activeDispatch, 0);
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
    finalizeActiveInPass,
    clearActiveInPass,
    prepareCoastInPass,
    update: encode((pass, count) => {
      if (count !== undefined) updateDispatch(pass, count);
    }),
    updateInPass: (pass, count, step, steps, coastPrepared, frameSlice) =>
      updateDispatch(pass, count, step, steps, coastPrepared, frameSlice),
    updateActiveInPass,
    clearBatchActiveInPass,
    accumulateWorldGradsInPass,
    applyBatchAdamInPass,
    applyBatchAdamFullInPass,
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
