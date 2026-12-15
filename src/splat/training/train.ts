import type { Reconstruction } from '../../types/colmap';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { getBrowserWebGpuCompatibilityBlockReason } from '../../utils/splatBackendPolicy';
import { classifyTrainedPly } from '../pagedSplat';
import {
    getBrowserWebGpuProvider,
    getWebGpuAdapterUnavailableDetailReason,
    requestPreferredWebGpuSplatAdapter,
    requestWebGpuSplatDevice,
} from '../webgpu/webGpuSplatDevice';
import { createBatchSizer, createBatchTimer } from './batchTiming';
import { prepareTraining, type TrainingData } from './inputs';
import {
    createFrameBatch, createKernelContext, DENSIFY_EVERY, DENSIFY_FROM, DENSIFY_TO,
    GAUSSIAN_BYTES, type KernelContext, type Population, RESET_EVERY, STATS_BYTES, trainingDeviceDescriptor,
} from './kernels';
import { createMipFilter } from './mip';
import { seedGaussiansAsync } from './model';
import { exportGaussianPly, mapGaussianPlanes } from './plyExport';
import { createTrainingPreview, previewBounds, type TrainingPreview } from './preview';
import { createProjection } from './projection';
import { createRaster } from './raster';
import { CORE_FLOATS, interleaveGaussians, SH_DEGREE } from './seed';
import { type TrainingSettings, DEFAULT_TRAINING_SETTINGS } from './settings';
import { createStructure } from './structure';

export type TrainingProgress = {
  stage: string;
  completed: number;
  total: number;
  loss?: number;
  splats?: number;
};

type Report = (progress: TrainingProgress) => void;

type TrainingBatch = {
  end: number;
  steps: number;
  grew: boolean;
  readback: GPUBuffer;
  ready: Promise<void | { error: unknown }>;
};

const OBSERVE_EVERY = 10;
const REPORT_INTERVAL_MS = 100;
const PREVIEW_INTERVAL_MS = 1000 / 15;
const DEVICE_MEASURE = 'colmap-gaussian-device';
const OPTIMIZATION_MEASURE = 'colmap-gaussian-optimization';

function checkSteps(steps: number) {
  if (!Number.isInteger(steps) || steps < 1 || steps > 0xffff_ffff) {
    throw new RangeError('Invalid training step count.');
  }
}

export async function trainGaussians(
  scene: Reconstruction,
  signal: AbortSignal,
  report: Report,
  settings: TrainingSettings = DEFAULT_TRAINING_SETTINGS,
): Promise<File> {
  const { steps, maxImageSize } = settings;
  checkSteps(steps);
  return withTrainingDevice(signal, async (deviceReady, session, adapterReady) => {
    // Observe device failure even while the first photos are still being read.
    const [device, adapter, data] = await Promise.all([
      deviceReady, adapterReady, prepareTraining(scene, session, report, maxImageSize, deviceReady),
    ]);
    session.throwIfAborted();
    const count = data.seeds.length / 6;
    report({ stage: 'Initializing Gaussians', completed: 0, total: 1, splats: count });
    session.throwIfAborted();
    const ctx = createKernelContext(device, count, data.views, steps);
    // Capture bounds before the seeding worker consumes the input arrays.
    const preview = getBrowserWebGpuCompatibilityBlockReason() ? undefined
      : await optionalDisplay(device, () => createTrainingPreview(ctx, previewBounds(data), session));
    const { count: finalCount, loss } = await optimize(ctx, data, session, report, steps, true, preview?.pack);
    session.throwIfAborted();
    ctx.destroyScratch();
    data.views.length = 0;

    // Publish the frozen, filtered prefix exactly once, before exporting it.
    const display = preview && await optionalDisplay(device, () => {
      preview.pack(finalCount, steps);
      return preview;
    });
    session.throwIfAborted();
    report({ stage: 'Preparing PLY', completed: steps, total: steps, splats: finalCount, loss });
    session.throwIfAborted();
    const file = await exportGaussianPly(ctx, finalCount, session);
    session.throwIfAborted();
    ctx.params.destroy();
    ctx.bands.destroy();
    if (classifyTrainedPly(file, finalCount, SH_DEGREE, adapter) || !display) return { value: file };
    return { value: file, handoff: () => display.retain(file) };
  });
}

// A failed viewer allocation or pack must not invalidate the raw model.
// Check allocations before publishing a frame that borrows their buffers.
async function optionalDisplay(device: GPUDevice, prepare: () => TrainingPreview | Promise<TrainingPreview>) {
  device.pushErrorScope('out-of-memory');
  device.pushErrorScope('validation');
  device.pushErrorScope('internal');
  let display: TrainingPreview | undefined;
  try {
    display = await prepare();
  } catch (error) {
    if (!(error instanceof GPUPipelineError)) throw error;
  } finally {
    const [internal, invalid, exhausted] = await Promise.all([
      device.popErrorScope(), device.popErrorScope(), device.popErrorScope(),
    ]);
    if (internal || invalid || exhausted) {
      display?.dispose();
      display = undefined;
    }
  }
  return display;
}

export async function optimizeGaussians(
  data: TrainingData,
  signal: AbortSignal,
  report: Report,
  steps = DEFAULT_TRAINING_SETTINGS.steps,
): Promise<Float32Array> {
  checkSteps(steps);
  return withTrainingDevice(signal, async (deviceReady, session) => {
    const device = await deviceReady;
    session.throwIfAborted();
    const ctx = createKernelContext(device, data.seeds.length / 6, data.views, steps);
    const { count } = await optimize(ctx, data, session, report, steps);
    session.throwIfAborted();
    ctx.destroyScratch();

    // Only this raw API needs a full CPU array. Copy the exact live rows out
    // of the mapping before destroying the staging buffer and private device.
    const size = count * GAUSSIAN_BYTES;
    const readback = device.createBuffer({
      label: 'Optimized Gaussians', size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    try {
      const ready = mapGaussianPlanes(ctx, readback, 0, count);
      ctx.params.destroy();
      ctx.bands.destroy();
      await ready;
      session.throwIfAborted();
      const mapped = readback.getMappedRange();
      const core = new Float32Array(mapped, 0, count * CORE_FLOATS);
      const bands = new Float32Array(mapped, core.byteLength);
      return { value: interleaveGaussians(core, bands) };
    } finally {
      readback.destroy();
    }
  });
}

// Keep ownership until all async training work has succeeded. Cancellation or
// loss must never leave a partially submitted model registered with the viewer.
async function withTrainingDevice<Result>(
  signal: AbortSignal,
  run: (deviceReady: Promise<GPUDevice>, session: AbortSignal, adapterReady: Promise<Pick<GPUAdapter, 'limits'>>) =>
    Promise<{ value: Result; handoff?: () => void }>,
): Promise<Result> {
  if (signal.aborted) throw new DOMException('Training cancelled', 'AbortError');
  const gpu = getBrowserWebGpuProvider();
  if (!gpu) throw new Error('WebGPU is not supported by this browser.');

  const session = new AbortController();
  const cancel = () => session.abort();
  signal.addEventListener('abort', cancel, { once: true });
  let device: GPUDevice | undefined;
  let retained = false;
  try {
    performance.clearMeasures(DEVICE_MEASURE);
    const started = performance.now();
    const adapterReady = requestPreferredWebGpuSplatAdapter(gpu).then(adapter => {
      if (!adapter) throw new Error(getWebGpuAdapterUnavailableDetailReason(gpu));
      return adapter;
    });
    const deviceReady = adapterReady.then(async adapter => {
      session.signal.throwIfAborted();
      const descriptor = trainingDeviceDescriptor(adapter.limits);
      const { features }: Partial<GPUAdapter> = adapter;
      if (features?.has('timestamp-query')) descriptor.requiredFeatures = ['timestamp-query'];
      const acquired = await requestWebGpuSplatDevice(adapter, descriptor);
      // requestDevice cannot be cancelled. A failed photo may already have
      // ended the session and run the owner's cleanup before this resolves.
      if (session.signal.aborted) acquired.destroy();
      session.signal.throwIfAborted();
      device = acquired;
      device.onuncapturederror = event => {
        event.preventDefault();
        session.abort(new Error(`WebGPU training failed: ${event.error.message}`));
      };
      void device.lost.then(info => {
        if (!session.signal.aborted) {
          session.abort(new Error(`WebGPU device lost during training: ${info.message || info.reason}`));
        }
      });
      performance.measure(DEVICE_MEASURE, { start: started });
      return device;
    });
    const result = await awaitWithAbort(run(deviceReady, session.signal, adapterReady), session.signal);
    session.signal.throwIfAborted();
    if (result.handoff) {
      result.handoff();
      retained = true;
    }
    return result.value;
  } finally {
    signal.removeEventListener('abort', cancel);
    session.abort();
    if (device) {
      device.onuncapturederror = null;
      if (!retained) device.destroy();
    }
  }
}

async function uploadSeeds(ctx: KernelContext, data: TrainingData, signal: AbortSignal, consume: boolean) {
  const pending = seedGaussiansAsync(data.seeds, data.extent, signal, data.stereoRadii, consume);
  if (consume) {
    data.seeds = new Float32Array(0);
    data.stereoRadii = undefined;
  }
  const params = await pending;
  signal.throwIfAborted();
  ctx.device.queue.writeBuffer(ctx.params, 0, params.buffer, params.byteOffset, params.byteLength);
}

async function optimize(
  ctx: KernelContext,
  data: TrainingData,
  signal: AbortSignal,
  report: Report,
  steps: number,
  releasePhotos = false,
  publish?: (count: number, step: number) => void,
): Promise<{ count: number; loss: number }> {
  signal.throwIfAborted();
  const { device } = ctx;
  let population: Population = data.seeds.length / 6;
  const projectionReady = createProjection(ctx);
  const [projection, raster, filter, observe] = await Promise.all([
    projectionReady,
    createRaster(ctx),
    createMipFilter(ctx, data.views),
    steps >= DENSIFY_FROM + OBSERVE_EVERY
      ? projectionReady.then(({ history }) => createStructure(ctx, history))
      : undefined,
    uploadSeeds(ctx, data, signal, releasePhotos),
  ]);
  signal.throwIfAborted();
  const frames = createFrameBatch(ctx, data, steps, releasePhotos);
  const freeStats: GPUBuffer[] = [];
  const sizeBatch = createBatchSizer(frames.maxBatchSteps, !!publish);
  const timer = createBatchTimer(device);
  const readbackBytes = STATS_BYTES + (timer?.bytes ?? 0);
  let lastReport = 0;
  let lastPreview = -Infinity;

  function submitBatch(start: number, length: number): TrainingBatch {
    const end = Math.min(start + length, steps);
    let grew = false;
    const encoder = device.createCommandEncoder({ label: 'Gaussian training batch' });
    for (let step = start + 1; step <= end; step++) {
      const { width, height } = frames.beginStep(encoder, step - start - 1, step, population);
      if (step === 1) filter(encoder, population);
      projection.project(encoder, population, step === start + 1 ? timer?.begin : undefined);
      raster(encoder, population, width, height);
      const densifying = step > DENSIFY_FROM && step <= DENSIFY_TO;
      if (observe && densifying && step % OBSERVE_EVERY === 0) observe(encoder, population, width, height);
      projection.update(encoder, population, step === end ? timer?.end : undefined);
      if (densifying && step % RESET_EVERY === 0) {
        projection.reset(encoder, population);
      } else if (densifying && (step - DENSIFY_FROM) % DENSIFY_EVERY === 0) {
        // Filter the new prefix immediately, even when training ends on a split.
        population = projection.grow(encoder, population);
        filter(encoder, population);
        grew = true;
      } else if (step > DENSIFY_TO && step % 100 === 0 && step < steps - 100) {
        filter(encoder, population);
      }
    }

    const readback = freeStats.pop() ?? ctx.createBuffer({
      label: 'Training progress', size: readbackBytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    encoder.copyBufferToBuffer(ctx.stats, 0, readback, 0, STATS_BYTES);
    timer?.resolve(encoder, readback);
    frames.submit(encoder, end - start);
    // Observe failures immediately, even if cancellation or an earlier error
    // destroys the device before we get to await this batch.
    const ready = readback.mapAsync(GPUMapMode.READ).catch((error: unknown) => ({ error }));
    return { end, steps: end - start, grew, readback, ready };
  }

  const started = performance.now();
  let completedAt = started;
  try {
    // Pack step one before submitting any later changes to the same parameters.
    let batch = submitBatch(0, 1);
    let pending: TrainingBatch | undefined;
    for (;;) {
      const { end, readback } = batch;
      const failure = await batch.ready;
      if (failure) {
        signal.throwIfAborted();
        throw failure.error;
      }
      const now = performance.now();
      const final = end === steps;
      let nextSteps: number;
      try {
        signal.throwIfAborted();
        const mapped = readback.getMappedRange();
        const stats = new Uint32Array(mapped, 0, STATS_BYTES / 4);
        if (stats[2]) throw new Error('Training exceeded GPU raster capacity. Too many Gaussians overlap in a view.');
        if (!stats[1]) throw new Error('Training sampled no valid photo pixels.');
        const count = stats[3];
        if (!count || count > ctx.capacity) throw new Error('Training returned an invalid Gaussian count.');
        // The retired count describes the queue tail only if no later split
        // is pending. Only then can direct dispatch and preview packing resume.
        if (!pending?.grew) population = count;
        if (end === 1 || final || batch.grew || now - lastReport >= REPORT_INTERVAL_MS) {
          const loss = stats[0] / (4096 * stats[1]);
          report({ stage: 'Training', completed: end, total: steps, loss, splats: count });
          signal.throwIfAborted();
          if (final) {
            performance.clearMeasures(OPTIMIZATION_MEASURE);
            performance.measure(OPTIMIZATION_MEASURE, { start: started, end: now });
            return { count, loss };
          }
          lastReport = now;
        }
        // Loss belongs to the retired batch, but a pack sees the queue tail.
        // Leave the last step to the frozen pack, even when it is already queued.
        const previewStep = pending?.end ?? end;
        if (publish && !pending?.grew && previewStep < steps && now - lastPreview >= PREVIEW_INTERVAL_MS) {
          publish(count, previewStep);
          signal.throwIfAborted();
          lastPreview = now;
        }
        nextSteps = sizeBatch(batch.steps, now - completedAt, timer?.elapsedMs(mapped));
        completedAt = now;
      } finally {
        readback.unmap();
        if (!final) freeStats.push(readback);
      }

      // Keep one independent submit ahead even when the target shrinks below
      // the in-flight batch size. Growth only changes the dispatch arguments.
      batch = pending ?? submitBatch(end, nextSteps);
      pending = batch.end < steps ? submitBatch(batch.end, nextSteps) : undefined;
    }
  } finally {
    timer?.destroy();
  }
}
