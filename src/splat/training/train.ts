import type { Reconstruction } from '../../types/colmap';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { getBrowserWebGpuCompatibilityBlockReason } from '../../utils/splatBackendPolicy';
import { classifyTrainedPly } from '../pagedSplat';
import {
    getBrowserWebGpuProvider, requestWebGpuSplatAdapterWithStatus,
    requestWebGpuSplatDevice
} from '../webgpu/webGpuSplatDevice';
import { createBatchSizer, createBatchTimer } from './batchTiming';
import { prepareTraining, type TrainingData } from './inputs';
import {
    createFrameBatch, createKernelContext, FRAME_COUNT_OFFSET, GAUSSIAN_BYTES, type KernelContext,
    type Population, STATS_BYTES, trainingDeviceDescriptor,
} from './kernels';
import { createMipFilter } from './mip';
import { seedGaussiansAsync } from './model';
import { exportGaussianPly, mapGaussianPlanes } from './plyExport';
import {
    compilePreviewPipelines, createTrainingPreview, previewBounds,
    type PreviewPipelines, type TrainingPreview,
} from './preview';
import { isTrainingPreviewBusy } from './previewChannel';
import { createProjection } from './projection';
import { createRaster } from './raster';
import { computeTrainingSchedule, type TrainingSchedule } from './schedule';
import { CORE_FLOATS, interleaveGaussians, SH_DEGREE } from './seed';
import { DEFAULT_TRAINING_SETTINGS, normalizeTrainingSettings, type TrainingSettings } from './settings';
import { createStructure } from './structure';
import type { WebGpuGaussianCloudBounds } from '../webgpu/gaussianCloudPacking';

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
const REPORT_INTERVAL_MS = 50;
const PREVIEW_INTERVAL_MS = 100;
const SEED_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024;
const DEVICE_MEASURE = 'colmap-gaussian-device';
const OPTIMIZATION_MEASURE = 'colmap-gaussian-optimization';

export function shouldResetOpacity(step: number, steps: number, schedule?: TrainingSchedule): boolean {
  const s = schedule ?? computeTrainingSchedule(steps);
  return s.resetEvery > 0 && step > s.densifyFrom && step <= s.densifyTo && step < steps && step % s.resetEvery === 0;
}

function checkSteps(steps: number) {
  if (!Number.isInteger(steps) || steps < 1 || steps > 0xffff_ffff) {
    throw new RangeError('Invalid training step count.');
  }
}

export async function trainGaussians(
  scene: Reconstruction,
  signal: AbortSignal,
  report: Report,
  settings: Partial<TrainingSettings> = DEFAULT_TRAINING_SETTINGS,
): Promise<File> {
  const normalized = normalizeTrainingSettings(settings);
  const { steps, maxImageSize } = normalized;
  checkSteps(steps);
  const schedule = computeTrainingSchedule(steps, normalized);
  return withTrainingDevice(signal, async (deviceReady, session, adapterReady) => {
    // Overlap preview shader pipeline compilation with photo preparation as soon as deviceReady resolves.
    const previewPipelinesReady: Promise<PreviewPipelines | undefined> = getBrowserWebGpuCompatibilityBlockReason()
      ? Promise.resolve(undefined)
      : deviceReady.then(async device => {
        if (session.aborted || typeof device.createShaderModule !== 'function') return undefined;
        try {
          const compiled = await compilePreviewPipelines(device);
          return session.aborted ? undefined : compiled;
        } catch (error) {
          if (session.aborted || error instanceof GPUPipelineError) return undefined;
          throw error;
        }
      }).catch(() => undefined);
    // Observe device failure even while the first photos are still being read.
    const [device, adapter, data] = await Promise.all([
      deviceReady, adapterReady, prepareTraining(scene, session, report, maxImageSize, deviceReady),
    ]);
    session.throwIfAborted();
    const count = data.seeds.length / 6;
    report({ stage: 'Initializing Gaussians', completed: 0, total: 1, splats: count });
    session.throwIfAborted();
    const ctx = createKernelContext(device, count, data.views, steps, normalized);
    // Capture bounds before the seeding worker consumes the input arrays.
    const preview = getBrowserWebGpuCompatibilityBlockReason() ? undefined
      : await optionalDisplay(device, async () =>
        createTrainingPreview(ctx, previewBounds(data), session, await previewPipelinesReady));
    const { count: finalCount, loss } = await optimize(ctx, data, session, report, steps, true, preview?.pack, schedule);
    session.throwIfAborted();
    ctx.destroyScratch();
    data.views.length = 0;

    // Publish the frozen, filtered prefix exactly once, before exporting it.
    const display = preview && await optionalDisplay(device, () => {
      preview.pack(finalCount, steps);
      return preview;
    }, preview);
    session.throwIfAborted();
    report({ stage: 'Preparing PLY', completed: steps, total: steps, splats: finalCount, loss });
    session.throwIfAborted();
    let finalBounds: WebGpuGaussianCloudBounds | undefined;
    const file = await exportGaussianPly(ctx, finalCount, session, bounds => { finalBounds = bounds; });
    session.throwIfAborted();
    ctx.params.destroy();
    ctx.bands.destroy();
    if (classifyTrainedPly(file, finalCount, SH_DEGREE, adapter) || !display) return { value: file };
    return { value: file, handoff: () => display.retain(file, finalBounds) };
  });
}

// A failed viewer allocation or pack must not invalidate the raw model.
// Check allocations before publishing a frame that borrows their buffers.
async function optionalDisplay(
  device: GPUDevice,
  prepare: () => TrainingPreview | Promise<TrainingPreview>,
  fallback?: TrainingPreview,
) {
  device.pushErrorScope('out-of-memory');
  device.pushErrorScope('validation');
  device.pushErrorScope('internal');
  let display: TrainingPreview | undefined;
  let failed = false;
  try {
    display = await prepare();
  } catch (error) {
    failed = true;
    if (!(error instanceof GPUPipelineError)) {
      fallback?.dispose();
      throw error;
    }
  } finally {
    const [internal, invalid, exhausted] = await Promise.all([
      device.popErrorScope(), device.popErrorScope(), device.popErrorScope(),
    ]);
    if (failed || internal || invalid || exhausted) {
      (display ?? fallback)?.dispose();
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
  settings?: Partial<TrainingSettings>,
): Promise<Float32Array> {
  const normalized = normalizeTrainingSettings({ ...settings, steps });
  checkSteps(normalized.steps);
  const schedule = computeTrainingSchedule(normalized.steps, normalized);
  return withTrainingDevice(signal, async (deviceReady, session) => {
    const device = await deviceReady;
    session.throwIfAborted();
    const ctx = createKernelContext(device, data.seeds.length / 6, data.views, normalized.steps, normalized);
    const { count } = await optimize(ctx, data, session, report, normalized.steps, false, undefined, schedule);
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
    const adapterReady = requestWebGpuSplatAdapterWithStatus(gpu, { signal: session.signal }).then(result => {
      if (result.adapter) return result.adapter;
      if (result.reason === 'timeout') {
        throw new Error(`WebGPU adapter request timed out after ${result.timeoutMs / 1000} seconds. Close other GPU-intensive apps or tabs and retry.`);
      }
      if (result.reason === 'rejected') {
        const detail = result.errorName ? ` (${result.errorName})` : '';
        throw new Error(`The browser rejected the WebGPU adapter request${detail}. Check WebGPU access or try another browser.`);
      }
      throw new Error('The browser returned no WebGPU adapter. Try an up-to-date browser or another device with WebGPU support.');
    });
    const deviceReady = adapterReady.then(async adapter => {
      session.signal.throwIfAborted();
      const descriptor = trainingDeviceDescriptor(adapter.limits);
      const { features }: Partial<GPUAdapter> = adapter;
      const requiredFeatures: GPUFeatureName[] = [];
      if (features?.has('timestamp-query')) requiredFeatures.push('timestamp-query');
      if (features?.has('subgroups')) requiredFeatures.push('subgroups');
      if (requiredFeatures.length) descriptor.requiredFeatures = requiredFeatures;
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
  const queue = ctx.device.queue;
  for (let offset = 0; offset < params.byteLength; offset += SEED_UPLOAD_CHUNK_BYTES) {
    const length = Math.min(SEED_UPLOAD_CHUNK_BYTES, params.byteLength - offset);
    queue.writeBuffer(ctx.params, offset, params.buffer, params.byteOffset + offset, length);
    if (offset + length < params.byteLength) queue.submit([]);
  }
}

async function optimize(
  ctx: KernelContext,
  data: TrainingData,
  signal: AbortSignal,
  report: Report,
  steps: number,
  releasePhotos = false,
  publish?: (count: number, step: number, copySh?: boolean) => void,
  schedule: TrainingSchedule = computeTrainingSchedule(steps),
): Promise<{ count: number; loss: number }> {
  signal.throwIfAborted();
  const { device } = ctx;
  let population: Population = data.seeds.length / 6;
  const projectionReady = createProjection(ctx);
  const [projection, raster, filter, observe] = await Promise.all([
    projectionReady,
    createRaster(ctx),
    createMipFilter(ctx, data.views),
    schedule.densifyTo > schedule.densifyFrom && steps >= schedule.densifyFrom + OBSERVE_EVERY
      ? projectionReady.then(({ history }) => createStructure(ctx, history))
      : undefined,
    uploadSeeds(ctx, data, signal, releasePhotos),
  ]);
  signal.throwIfAborted();
  const frames = createFrameBatch(ctx, data, steps, releasePhotos, schedule);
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
    let pass: GPUComputePassEncoder | undefined;
    let wroteBegin = false;
    const openPass = (isFinalPass: boolean) => {
      const passDesc: GPUComputePassDescriptor | undefined = timer && (!wroteBegin || isFinalPass)
        ? {
          timestampWrites: {
            querySet: timer.begin.timestampWrites.querySet,
            ...(!wroteBegin ? { beginningOfPassWriteIndex: 0 } : {}),
            ...(isFinalPass ? { endOfPassWriteIndex: 1 } : {}),
          },
        }
        : undefined;
      wroteBegin = true;
      return encoder.beginComputePass(passDesc);
    };
    const batchHasGrowth = (() => {
      for (let s = start + 1; s <= end; s++) {
        const densifying = schedule.densifyTo > 0 && s > schedule.densifyFrom && s <= schedule.densifyTo;
        if (!shouldResetOpacity(s, steps, schedule) && densifying && (s - schedule.densifyFrom) % schedule.densifyEvery === 0) {
          return true;
        }
      }
      return false;
    })();
    const singlePass = !batchHasGrowth && typeof population === 'number';

    for (let step = start + 1; step <= end; step++) {
      const densifying = schedule.densifyTo > 0 && step > schedule.densifyFrom && step <= schedule.densifyTo;
      const observing = Boolean(observe && densifying && step % OBSERVE_EVERY === 0);
      const resetting = shouldResetOpacity(step, steps, schedule);
      const growing = !resetting && densifying && (step - schedule.densifyFrom) % schedule.densifyEvery === 0;
      const refiltering = !resetting && !growing && step > schedule.densifyTo && step % 100 === 0 && step < steps - 100;
      // Unknown population after growth or pre-clearing countBuffer before growth requires no active pass.
      const needsEncoderOp = growing || typeof population !== 'number';
      if (needsEncoderOp && pass) {
        pass.end();
        pass = undefined;
      }
      const stepFrame = frames.beginStep(encoder, step - start - 1, step, population, true);
      if (growing) projection.clearGrowth(encoder);
      if (!pass) pass = openPass(singlePass || (!growing && step === end));
      // Fuse the entire step (and all consecutive known-count non-growth steps) into one compute pass.
      raster.clearBinsInPass(pass, stepFrame.frame);
      projection.prepareCoastInPass(pass, step, steps, stepFrame.frame);
      if (step === 1) filter.dispatchInPass(pass, population, stepFrame.frame);
      projection.projectInPass(pass, population, stepFrame.frame);
      raster.dispatchInPass(pass, population, stepFrame.width, stepFrame.height, stepFrame.frame, stepFrame.photo);
      if (observing) observe!.dispatchInPass(pass, population, stepFrame.width, stepFrame.height, stepFrame.frame, stepFrame.photo);
      projection.updateInPass(pass, population, step, steps, true, stepFrame.frame);
      if (resetting) projection.resetInPass(pass, population, stepFrame.frame);
      else if (refiltering) filter.dispatchInPass(pass, population, stepFrame.frame);
      if (growing) {
        population = projection.growInPass(pass, population, stepFrame.frame);
        pass.end();
        pass = undefined;
        // Filter the new prefix immediately, even when training ends on a split.
        encoder.copyBufferToBuffer(ctx.stats, STATS_BYTES - 4, ctx.frame, FRAME_COUNT_OFFSET, 4);
        const filterPass = openPass(step === end);
        filter.dispatchInPass(filterPass, population);
        filterPass.end();
        grew = true;
      } else if (!singlePass) {
        pass.end();
        pass = undefined;
      }
    }
    if (pass) {
      pass.end();
      pass = undefined;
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
        const copySh = schedule.shDegree >= 1 && previewStep >= schedule.sh1Start;
        if (publish && !pending?.grew && previewStep < steps
            && !isTrainingPreviewBusy() && now - lastPreview >= PREVIEW_INTERVAL_MS) {
          publish(count, previewStep, copySh);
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
