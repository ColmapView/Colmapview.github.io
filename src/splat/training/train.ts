import { hasMobileSceneBudget } from '../../paging/policy';
import type { Reconstruction } from '../../types/colmap';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { getBrowserWebGpuCompatibilityBlockReason } from '../../utils/splatBackendPolicy';
import { classifyTrainedPly } from '../loaders/pagedSplat';
import {
    getBrowserWebGpuProvider, requestWebGpuSplatAdapterWithStatus,
    requestWebGpuSplatDevice
} from '../core/webGpuSplatDevice';
import { createBatchSizer, createBatchTimer } from './batchTiming';
import { prepareTraining } from './inputs';
import type { TrainingData, TrainingProgress } from './types';

export type { TrainingProgress };
import {
    CORE_BYTES, createFrameBatch, createKernelContext, FRAME_BYTES, FRAME_COUNT_OFFSET,
    gaussianBytesForDegree, type KernelContext, type Population, STATS_BYTES, trainingDeviceDescriptor,
} from './kernels';
import { createMipFilter } from './mip';
import { seedGaussiansAsync } from './model';
import { exportGaussianPly, mapGaussianPlanes } from './plyExport';
import {
    createTrainingPreview, previewBounds,
    type TrainingPreview,
} from './preview';
import { isTrainingPreviewBusy } from '../core/previewChannel';
import { createProjection, isFlushStep } from './projection';
import { createRaster } from './raster';
import { computeTrainingSchedule, type TrainingSchedule } from './schedule';
import { CORE_FLOATS, interleaveGaussians, mortonReorderSeeds } from './seed';
import { DEFAULT_TRAINING_SETTINGS, normalizeTrainingSettings, type TrainingSettings } from './settings';
import { createStructure } from './structure';
import { appendBackgroundShellSeeds, trainingSceneCenter } from './trainingPoints';
import type { WebGpuGaussianCloudBounds } from '../core/gaussianCloudPacking';

type Report = (progress: TrainingProgress) => void;

type TrainingBatch = {
  end: number;
  steps: number;
  grew: boolean;
  readback: GPUBuffer;
  ready: Promise<void | { error: unknown }>;
};

const OBSERVE_EVERY = 20;
const REPORT_INTERVAL_MS = 50;
const PREVIEW_INTERVAL_MS = 100;
const SEED_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024;
const DEVICE_MEASURE = 'colmap-gaussian-device';
const OPTIMIZATION_MEASURE = 'colmap-gaussian-optimization';

export function shouldResetOpacity(step: number, steps: number, schedule?: TrainingSchedule): boolean {
  const s = schedule ?? computeTrainingSchedule(steps);
  return s.resetEvery > 0 && step > s.densifyFrom && step <= s.densifyTo && step < steps && step % s.resetEvery === 0;
}

function computeLastStructureStep(steps: number, schedule: TrainingSchedule): number {
  if (schedule.structureEvery <= 0 || schedule.densifyTo <= schedule.densifyFrom) return 0;
  const end = Math.min(steps, schedule.densifyTo);
  for (let s = Math.floor(end / schedule.structureEvery) * schedule.structureEvery; s > schedule.densifyFrom; s -= schedule.structureEvery) {
    if (!shouldResetOpacity(s, steps, schedule)) return s;
  }
  return 0;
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
    // Observe device failure even while the first photos are still being read.
    const [device, adapter, prepared] = await Promise.all([
      deviceReady, adapterReady, prepareTraining(scene, session, report, maxImageSize, deviceReady, normalized.maxGaussians),
    ]);
    session.throwIfAborted();
    const data = appendBackgroundShellSeeds(prepared, steps, normalized.maxGaussians);
    const count = data.seeds.length / 6;
    report({ stage: 'Initializing Gaussians', completed: 0, total: 1, splats: count });
    session.throwIfAborted();
    const ctx = createKernelContext(device, count, data.views, steps, normalized, adapter.info);
    // Capture bounds before the seeding worker consumes the input arrays.
    const preview = getBrowserWebGpuCompatibilityBlockReason() ? undefined
      : await optionalDisplay(device, () => createTrainingPreview(ctx, previewBounds(data), session));
    const { count: finalCount, loss } = await optimize(ctx, data, session, report, steps, true, preview?.pack, schedule, Boolean(normalized.earlyStop));
    session.throwIfAborted();
    ctx.destroyScratch();
    data.views.length = 0;

    // Publish the frozen, filtered prefix exactly once, before exporting it.
    const display = preview && await optionalDisplay(device, () => {
      preview.pack(finalCount, steps, schedule.shDegree >= 1 && steps >= schedule.sh1Start);
      return preview;
    }, preview);
    session.throwIfAborted();
    report({ stage: 'Preparing PLY', completed: steps, total: steps, splats: finalCount, loss });
    session.throwIfAborted();
    let finalBounds: WebGpuGaussianCloudBounds | undefined;
    const file = await exportGaussianPly(ctx, finalCount, session, bounds => { finalBounds = bounds; }, schedule.shDegree);
    session.throwIfAborted();
    ctx.params.destroy();
    ctx.bands.destroy();
    if (classifyTrainedPly(file, finalCount, schedule.shDegree, adapter) || !display) return { value: file };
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
  return withTrainingDevice(signal, async (deviceReady, session, adapterReady) => {
    const [device, adapter] = await Promise.all([deviceReady, adapterReady]);
    session.throwIfAborted();
    const trainingData = appendBackgroundShellSeeds(data, normalized.steps, normalized.maxGaussians);
    const ctx = createKernelContext(device, trainingData.seeds.length / 6, trainingData.views, normalized.steps, normalized, adapter.info);
    const { count } = await optimize(ctx, trainingData, session, report, normalized.steps, false, undefined, schedule, Boolean(normalized.earlyStop));
    session.throwIfAborted();
    ctx.destroyScratch();

    // Only this raw API needs a full CPU array. Copy the exact live rows out
    // of the mapping before destroying the staging buffer and private device.
    const hasBands = ctx.shDegree > 0;
    const size = count * (hasBands ? gaussianBytesForDegree(ctx.shDegree) : CORE_BYTES);
    const readback = device.createBuffer({
      label: 'Optimized Gaussians', size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    try {
      const ready = mapGaussianPlanes(ctx, readback, 0, count, ctx.shDegree);
      ctx.params.destroy();
      ctx.bands.destroy();
      await ready;
      session.throwIfAborted();
      const mapped = readback.getMappedRange();
      const core = new Float32Array(mapped, 0, count * CORE_FLOATS);
      const bands = hasBands ? new Float32Array(mapped, core.byteLength) : undefined;
      return { value: interleaveGaussians(core, bands, ctx.shDegree) };
    } finally {
      readback.destroy();
    }
  });
}

function isRecoverableDescriptorError(error: unknown): boolean {
  return error instanceof TypeError || (
    error instanceof DOMException && (error.name === 'OperationError' || error.name === 'NotSupportedError')
  );
}

function startScreenWakeLock(signal: AbortSignal): () => void {
  const wakeLock = globalThis.navigator?.wakeLock;
  if (!wakeLock?.request || signal.aborted) return () => {};
  let sentinel: WakeLockSentinel | undefined;
  let released = false;
  const acquire = () => {
    if (released || signal.aborted || sentinel) return;
    void wakeLock.request('screen').then(acquired => {
      if (released || signal.aborted) {
        void acquired.release().catch(() => {});
        return;
      }
      sentinel = acquired;
      acquired.addEventListener?.('release', () => {
        if (sentinel === acquired) sentinel = undefined;
      }, { once: true });
    }).catch(() => {});
  };
  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') acquire();
  };
  acquire();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  return () => {
    if (released) return;
    released = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    const active = sentinel;
    sentinel = undefined;
    void active?.release().catch(() => {});
  };
}

// Keep ownership until all async training work has succeeded. Cancellation or
// loss must never leave a partially submitted model registered with the viewer.
async function withTrainingDevice<Result>(
  signal: AbortSignal,
  run: (deviceReady: Promise<GPUDevice>, session: AbortSignal, adapterReady: Promise<Pick<GPUAdapter, 'limits'> & { readonly info?: GPUAdapterInfo }>) =>
    Promise<{ value: Result; handoff?: () => void }>,
): Promise<Result> {
  if (signal.aborted) throw new DOMException('Training cancelled', 'AbortError');
  const gpu = getBrowserWebGpuProvider();
  if (!gpu) throw new Error('WebGPU is not supported by this browser.');

  const session = new AbortController();
  const cancel = () => session.abort();
  signal.addEventListener('abort', cancel, { once: true });
  const releaseWakeLock = startScreenWakeLock(session.signal);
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
      const baseDescriptor = trainingDeviceDescriptor(adapter.limits);
      const { features }: Partial<GPUAdapter> = adapter;
      const allAvailable = (['timestamp-query', 'subgroups', 'shader-f16'] as const).filter(f => features?.has(f));
      const candidates: GPUFeatureName[][] = [
        allAvailable,
        ['subgroups', 'shader-f16'],
        ['subgroups'],
        ['shader-f16'],
        [],
      ];
      const seen = new Set<string>();
      const featureSubsets: GPUFeatureName[][] = [];
      for (const subset of candidates) {
        if (!subset.every(f => features?.has(f))) continue;
        const key = subset.join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        featureSubsets.push([...subset]);
      }
      let acquired: GPUDevice | undefined;
      let lastError: unknown;
      for (const requiredFeatures of featureSubsets) {
        const descriptor: GPUDeviceDescriptor = requiredFeatures.length
          ? { ...baseDescriptor, requiredFeatures }
          : baseDescriptor;
        try {
          acquired = await requestWebGpuSplatDevice(adapter, descriptor);
          break;
        } catch (error) {
          if (session.signal.aborted || !isRecoverableDescriptorError(error)) throw error;
          lastError = error;
        }
      }
      if (!acquired) {
        if (baseDescriptor.requiredLimits) {
          acquired = await requestWebGpuSplatDevice(adapter, undefined);
        } else {
          throw lastError;
        }
      }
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
    releaseWakeLock();
    if (device) {
      device.onuncapturederror = null;
      if (!retained) device.destroy();
    }
  }
}

async function uploadSeeds(ctx: KernelContext, data: TrainingData, signal: AbortSignal, consume: boolean) {
  const sceneCenter = data.views.length > 1 ? trainingSceneCenter(data.views) : undefined;
  const ordered = mortonReorderSeeds(data.seeds, data.stereoRadii, data.shellCount);
  const pending = seedGaussiansAsync(
    ordered.seeds, data.extent, signal, ordered.stereoRadii, consume, sceneCenter, data.shellCount,
  );
  if (consume) {
    data.seeds = new Float32Array(0);
    data.stereoRadii = undefined;
    data.shellCount = undefined;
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
  earlyStop = false,
): Promise<{ count: number; loss: number }> {
  signal.throwIfAborted();
  const { device } = ctx;
  let population: Population = data.seeds.length / 6;
  const lastStructureStep = computeLastStructureStep(steps, schedule);
  const projectionReady = createProjection(ctx);
  const [projection, raster, filter, initialObserve] = await Promise.all([
    projectionReady,
    createRaster(ctx),
    createMipFilter(ctx, data.views),
    lastStructureStep > 0
      ? projectionReady.then(({ history }) => createStructure(ctx, history))
      : undefined,
    uploadSeeds(ctx, data, signal, releasePhotos),
  ]);
  let observe = initialObserve;
  signal.throwIfAborted();
  const frames = createFrameBatch(ctx, data, steps, releasePhotos, schedule, { initialCount: population });
  const freeStats: GPUBuffer[] = [];
  const sizeBatch = createBatchSizer(frames.maxBatchSteps, !!publish, hasMobileSceneBudget());
  const timer = createBatchTimer(device);
  const readbackBytes = STATS_BYTES + (timer?.bytes ?? 0);
  let lastReport = 0;
  let lastPreview = -Infinity;

  function submitBatch(start: number, length: number, forceFlushLastStep = false): TrainingBatch {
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
    const hasGrowthInRange = (fromStep: number, toStep: number) => {
      for (let s = fromStep; s <= toStep; s++) {
        const densifying = schedule.densifyTo > 0 && s > schedule.densifyFrom && s <= schedule.densifyTo;
        if (s < steps && !shouldResetOpacity(s, steps, schedule) && densifying && (s - schedule.densifyFrom) % schedule.densifyEvery === 0) {
          return true;
        }
      }
      return false;
    };

    for (let step = start + 1; step <= end; step++) {
      const densifying = schedule.densifyTo > 0 && step > schedule.densifyFrom && step <= schedule.densifyTo;
      const observing = Boolean(observe && densifying && step <= lastStructureStep && step % OBSERVE_EVERY === 0);
      const resetting = shouldResetOpacity(step, steps, schedule);
      const growing = step < steps && !resetting && densifying && (step - schedule.densifyFrom) % schedule.densifyEvery === 0;
      const refiltering = !resetting && !growing && step > schedule.densifyTo && step % 100 === 0 && step <= Math.min(steps - 1, schedule.densifyTo + 100);
      // Unknown population after growth or pre-clearing countBuffer before growth requires no active pass.
      const needsEncoderOp = growing || typeof population !== 'number';
      if (needsEncoderOp && pass) {
        pass.end();
        pass = undefined;
      }
      const trackDensify = step > schedule.densifyFrom && step <= schedule.densifyTo;
      const batchViews = ctx.batchViews;
      let stepFrame: ReturnType<typeof frames.beginMicroStep>;
      if (batchViews > 1 && typeof population === 'number') {
        const baseSlot = (step - start - 1) * batchViews;
        // Known-count batched step: all B micro-views + single Adam update fuse into one compute pass.
        let lastFrame!: ReturnType<typeof frames.beginMicroStep>;
        const microFrames: ReturnType<typeof frames.beginMicroStep>[] = [];
        for (let m = 0; m < batchViews; m++) {
          lastFrame = frames.beginMicroStep(encoder, baseSlot + m, step, m, batchViews, population);
          microFrames.push(lastFrame);
        }
        stepFrame = lastFrame;
        if (growing) {
          projection.clearGrowth(encoder);
          if (stepFrame.frame.buffer !== ctx.frame) {
            encoder.copyBufferToBuffer(stepFrame.frame.buffer, stepFrame.frame.offset, ctx.frame, 0, FRAME_BYTES);
          }
        }
        if (!pass) {
          const isFinalPass = !hasGrowthInRange(step, end);
          pass = openPass(isFinalPass);
        }
        projection.clearBatchActiveInPass(pass, stepFrame.frame);
        for (let m = 0; m < batchViews; m++) {
          const mf = microFrames[m];
          raster.clearBinsInPass(pass, mf.frame, m === 0);
          if (m === 0) projection.prepareCoastInPass(pass, step, steps, mf.frame);
          else projection.clearActiveInPass(pass, mf.frame);
          if (step === 1 && m === 0) filter.dispatchInPass(pass, population, mf.frame);
          projection.projectInPass(pass, population, mf.frame);
          projection.finalizeActiveInPass(pass, mf.frame);
          raster.dispatchInPass(pass, population, mf.width, mf.height, mf.frame, mf.photo, { ids: ctx.activeIds, dispatch: ctx.activeDispatch }, trackDensify);
          if (observing && m === batchViews - 1) {
            observe!.dispatchInPass(pass, population, mf.width, mf.height, mf.frame, mf.photo, { ids: ctx.activeIds, dispatch: ctx.activeDispatch });
          }
          projection.accumulateWorldGradsInPass(pass, mf.frame, true);
        }
        if (isFlushStep(step, steps) || (forceFlushLastStep && step === end)) {
          projection.applyBatchAdamFullInPass(pass, population, stepFrame.frame);
        } else {
          projection.applyBatchAdamInPass(pass, stepFrame.frame);
        }
      } else if (batchViews > 1) {
        // Unknown count right after a pending growth split: update ctx.frame before each micro-view.
        const baseSlot = (step - start - 1) * batchViews;
        let lastFrame!: ReturnType<typeof frames.beginMicroStep>;
        for (let m = 0; m < batchViews; m++) {
          const mf = frames.beginMicroStep(encoder, baseSlot + m, step, m, batchViews, population);
          lastFrame = mf;
          const mPass = openPass(false);
          if (m === 0) projection.clearBatchActiveInPass(mPass, mf.frame);
          raster.clearBinsInPass(mPass, mf.frame, m === 0);
          if (m === 0) projection.prepareCoastInPass(mPass, step, steps, mf.frame);
          else projection.clearActiveInPass(mPass, mf.frame);
          if (step === 1 && m === 0) filter.dispatchInPass(mPass, population, mf.frame);
          projection.projectInPass(mPass, population, mf.frame);
          projection.finalizeActiveInPass(mPass, mf.frame);
          raster.dispatchInPass(mPass, population, mf.width, mf.height, mf.frame, mf.photo, { ids: ctx.activeIds, dispatch: ctx.activeDispatch }, trackDensify);
          if (observing && m === batchViews - 1) {
            observe!.dispatchInPass(mPass, population, mf.width, mf.height, mf.frame, mf.photo, { ids: ctx.activeIds, dispatch: ctx.activeDispatch });
          }
          projection.accumulateWorldGradsInPass(mPass, mf.frame, true);
          mPass.end();
        }
        stepFrame = lastFrame;
        if (growing) projection.clearGrowth(encoder);
        pass = openPass(step === end && !growing);
        if (isFlushStep(step, steps) || (forceFlushLastStep && step === end)) {
          projection.applyBatchAdamFullInPass(pass, population, stepFrame.frame);
        } else {
          projection.applyBatchAdamInPass(pass, stepFrame.frame);
        }
      } else {
        stepFrame = frames.beginStep(encoder, step - start - 1, step, population, true);
        if (growing) {
          projection.clearGrowth(encoder);
          if (stepFrame.frame.buffer !== ctx.frame) {
            encoder.copyBufferToBuffer(stepFrame.frame.buffer, stepFrame.frame.offset, ctx.frame, 0, FRAME_BYTES);
          }
        }
        if (!pass) {
          const isFinalPass = typeof population === 'number'
            ? !hasGrowthInRange(step, end)
            : (step === end && !growing);
          pass = openPass(isFinalPass);
        }
        // Fuse the entire step (and all consecutive known-count non-growth steps) into one compute pass.
        raster.clearBinsInPass(pass, stepFrame.frame);
        projection.prepareCoastInPass(pass, step, steps, stepFrame.frame);
        if (step === 1) filter.dispatchInPass(pass, population, stepFrame.frame);
        projection.projectInPass(pass, population, stepFrame.frame);
        projection.finalizeActiveInPass(pass, stepFrame.frame);
        raster.dispatchInPass(pass, population, stepFrame.width, stepFrame.height, stepFrame.frame, stepFrame.photo, { ids: ctx.activeIds, dispatch: ctx.activeDispatch }, trackDensify);
        if (observing) observe!.dispatchInPass(pass, population, stepFrame.width, stepFrame.height, stepFrame.frame, stepFrame.photo, { ids: ctx.activeIds, dispatch: ctx.activeDispatch });
        if (isFlushStep(step, steps) || (forceFlushLastStep && step === end)) {
          projection.updateInPass(pass, population, step, steps, true, stepFrame.frame);
        } else {
          projection.updateActiveInPass(pass, stepFrame.frame, true);
        }
      }
      if (resetting) projection.resetInPass(pass, population, stepFrame.frame);
      else if (refiltering) filter.dispatchInPass(pass, population, stepFrame.frame);
      if (growing) {
        const growthFrame = { buffer: ctx.frame, offset: 0 };
        population = projection.growInPass(pass, population, growthFrame);
        pass.end();
        pass = undefined;
        // Filter the new prefix immediately, even when training ends on a split.
        encoder.copyBufferToBuffer(ctx.stats, STATS_BYTES - 4, ctx.frame, FRAME_COUNT_OFFSET, 4);
        const filterPass = openPass(step === end);
        filter.dispatchInPass(filterPass, population);
        filterPass.end();
        grew = true;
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
    const cmd = encoder.finish();
    frames.flushUniforms((end - start) * ctx.batchViews);
    device.queue.submit([cmd]);
    // Observe failures immediately, even if cancellation or an earlier error
    // destroys the device before we get to await this batch.
    const ready = readback.mapAsync(GPUMapMode.READ).catch((error: unknown) => ({ error }));
    return { end, steps: end - start, grew, readback, ready };
  }

  const started = performance.now();
  let completedAt = started;
  let emaLoss: number | undefined;
  let lastEarlyCheckStep = 0;
  let lastEarlyCheckLoss = Infinity;
  let earlyStaleChecks = 0;
  let stoppingEarly = false;
  let flushedForEarlyStop = false;
  let pending: TrainingBatch | undefined;
  try {
    // Pack step one before submitting any later changes to the same parameters.
    let batch = submitBatch(0, 1);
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
      let needsEarlyFlush = false;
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
        if (end > lastStructureStep && observe) {
          observe.dispose();
          observe = undefined;
        }
        const curLoss = stats[0] / (1024 * stats[1]);
        if (earlyStop && !stoppingEarly && end >= schedule.densifyTo + 400 && !final && !pending?.grew) {
          emaLoss = emaLoss === undefined ? curLoss : 0.9 * emaLoss + 0.1 * curLoss;
          if (end - lastEarlyCheckStep >= 400) {
            if (lastEarlyCheckStep > 0 && lastEarlyCheckLoss > 1e-9) {
              const relGain = (lastEarlyCheckLoss - emaLoss) / lastEarlyCheckLoss;
              earlyStaleChecks = relGain < 0.003 ? earlyStaleChecks + 1 : 0;
            }
            lastEarlyCheckStep = end;
            lastEarlyCheckLoss = emaLoss;
          }
        }
        if (earlyStop && earlyStaleChecks >= 3 && !pending?.grew) {
          stoppingEarly = true;
        }
        const earlyDone = stoppingEarly && !pending;
        if (earlyDone && !flushedForEarlyStop && !isFlushStep(end, steps) && end < steps) {
          needsEarlyFlush = true;
          flushedForEarlyStop = true;
        }
        const stopEarlyNow = earlyDone && !needsEarlyFlush;
        if (end === 1 || final || stopEarlyNow || batch.grew || now - lastReport >= REPORT_INTERVAL_MS) {
          const loss = curLoss;
          report({ stage: 'Training', completed: final || stopEarlyNow ? steps : end, total: steps, loss, splats: count });
          signal.throwIfAborted();
          if (final || stopEarlyNow) {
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
        if (publish && !stoppingEarly && !pending?.grew && previewStep < steps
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

      if (needsEarlyFlush) {
        batch = submitBatch(end, 1, true);
        pending = undefined;
      } else if (stoppingEarly) {
        // Drain the single in-flight batch before exiting or destroying scratch buffers.
        batch = pending!;
        pending = undefined;
      } else {
        // Keep one independent submit ahead even when the target shrinks below
        // the in-flight batch size. Growth only changes the dispatch arguments.
        batch = pending ?? submitBatch(end, nextSteps);
        pending = batch.end < steps ? submitBatch(batch.end, nextSteps) : undefined;
      }
    }
  } finally {
    if (pending) {
      await pending.ready.catch(() => undefined);
    }
    timer?.destroy();
  }
}
