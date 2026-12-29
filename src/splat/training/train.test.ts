import { performance as timing } from 'node:perf_hooks';
import { expect, it, type TestContext, vi } from 'vitest';
import { useReconstructionStore } from '../../store/stores/reconstructionStore';
import { buildFile, buildImage, buildLoadedFiles, buildPoint3D, buildReconstruction } from '../../test/builders/colmapBuilders';
import { computeTrainingSchedule } from './schedule';
import { shouldResetOpacity, trainGaussians, type TrainingProgress } from './train';
import type { PhotoResponse } from './trainingPhoto.worker';

function startTraining({ onTestFinished }: TestContext) {
  const prior = useReconstructionStore.getState();
  const scene = buildReconstruction({ images: [buildImage()], points3D: [buildPoint3D({ xyz: [0, 0, 3] })] });
  const loadedFiles = buildLoadedFiles({ imageFiles: [buildFile()] });
  const controller = new AbortController();
  const progress: TrainingProgress[] = [];
  const decoding = Promise.withResolvers<(response: PhotoResponse) => void>();
  const stopped = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  const lost = Promise.withResolvers<{ message: string }>();
  const destroyed = Promise.withResolvers<void>();
  const device = { lost: lost.promise, destroy: vi.fn(() => destroyed.resolve()), onuncapturederror: null };
  const request = Promise.withResolvers<typeof device>();
  const adapter = {
    limits: { maxBufferSize: 2 ** 29, maxStorageBufferBindingSize: 2 ** 27 },
    requestDevice() {
      requested.resolve();
      return request.promise;
    },
  };
  const adapterReady = Promise.withResolvers<typeof adapter | null>();
  const requestAdapter = vi.fn(() => adapterReady.promise);
  function releaseAdapter() {
    adapterReady.resolve(adapter);
    return requested.promise;
  }
  onTestFinished(() => {
    controller.abort();
    adapterReady.resolve(adapter);
    request.resolve(device);
    useReconstructionStore.setState(prior, true);
    timing.clearMeasures('colmap-gaussian-device');
    timing.clearMeasures('colmap-gaussian-photos');
    vi.unstubAllGlobals();
  });
  vi.stubGlobal('performance', timing);
  vi.stubGlobal('navigator', { gpu: { requestAdapter } });
  vi.stubGlobal('Worker', class {
    onmessage!: (event: { data: PhotoResponse }) => void;
    postMessage() { decoding.resolve(data => this.onmessage({ data })); }
    terminate() { stopped.resolve(); }
  });
  useReconstructionStore.setState({ reconstruction: scene, sourceType: 'local', loadedFiles, wasmReconstruction: null });
  const result = trainGaussians(scene, controller.signal, event => {
    progress.push(event);
    if (event.stage === 'Initializing Gaussians') controller.abort();
  });
  return {
    result, controller, progress, adapterReady, requestAdapter, releaseAdapter, request, device, lost, destroyed: destroyed.promise,
    decoding: decoding.promise, stopped: stopped.promise,
  };
}

it('reports no WebGPU adapter when every preference returns null and stops photo preparation', async context => {
  const { result, decoding, stopped, adapterReady } = startTraining(context);
  await decoding;
  adapterReady.resolve(null);
  await expect(result).rejects.toThrow(/returned no WebGPU adapter.*another device/i);
  await stopped;
});

it('reports a rejected adapter request by its standard error type without exposing private details', async context => {
  const { result, decoding, stopped, adapterReady, requestAdapter } = startTraining(context);
  await decoding;
  requestAdapter.mockRejectedValueOnce(new DOMException('Private URL', 'OperationError')).mockResolvedValue(null);
  adapterReady.reject(new DOMException('Private device', 'PrivateNameError'));
  await expect(result).rejects.toThrow(/rejected the WebGPU adapter request \(OperationError\).*another browser/i);
  await expect(result).rejects.not.toThrow(/private/i);
  await stopped;
});

it('reports the shared adapter timeout even if the fallbacks returned null', async context => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  try {
    const { result, decoding, stopped, requestAdapter } = startTraining(context);
    await decoding;
    requestAdapter.mockResolvedValue(null);
    const failure = vi.fn();
    void result.catch(failure);
    await vi.advanceTimersByTimeAsync(9999);
    expect(failure).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(failure).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringMatching(/WebGPU adapter request timed out after 10 seconds.*retry/i),
    }));
    await stopped;
  } finally {
    vi.useRealTimers();
  }
});

it('cancels a pending adapter request without launching more fallbacks', async context => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  try {
    const { result, decoding, stopped, controller, requestAdapter, adapterReady } = startTraining(context);
    await decoding;
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    await stopped;
    adapterReady.resolve(null);
    await vi.advanceTimersByTimeAsync(10000);
    expect(requestAdapter).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

it('starts decoding before the adapter resolves and stops a stalled decoder on device failure', async context => {
  const { result, progress, decoding, stopped, releaseAdapter, request } = startTraining(context);
  await decoding;
  await releaseAdapter();
  const failure = new Error('Device allocation failed');
  request.reject(failure);
  await expect(result).rejects.toBe(failure);
  await stopped;
  expect(progress.at(-1)).toMatchObject({ stage: 'Preparing photos', completed: 0 });
});

it('surfaces a bad photo without waiting for WebGPU and destroys a late device exactly once', async context => {
  const { result, decoding, releaseAdapter, request, device, destroyed } = startTraining(context);
  await releaseAdapter();
  (await decoding)({ error: 'Unreadable photo' });
  await expect(result).rejects.toThrow(/image\.jpg.*Unreadable photo/);
  request.resolve(device);
  await destroyed;
  expect(device.destroy).toHaveBeenCalledOnce();
  expect(timing.getEntriesByName('colmap-gaussian-device')).toHaveLength(0);
});

it('cancels photo preparation without waiting for a pending device and releases it when it arrives', async context => {
  const { result, controller, decoding, stopped, releaseAdapter, request, device, destroyed } = startTraining(context);
  await decoding;
  await releaseAdapter();
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  await stopped;
  request.resolve(device);
  await destroyed;
  expect(device.destroy).toHaveBeenCalledOnce();
  expect(device.onuncapturederror).toBeNull();
});

it('preserves the device loss reason while photos are outstanding', async context => {
  const { result, decoding, stopped, releaseAdapter, request, device, lost } = startTraining(context);
  await decoding;
  await releaseAdapter();
  request.resolve(device);
  lost.resolve({ message: 'Adapter reset' });
  await expect(result).rejects.toThrow(/device lost.*Adapter reset/);
  await stopped;
  expect(device.destroy).toHaveBeenCalledOnce();
  expect(device.onuncapturederror).toBeNull();
});

it('measures device acquisition across photo startup and honors cancellation from initialization progress', async context => {
  const { result, progress, decoding, releaseAdapter, request, device } = startTraining(context);
  const finish = await decoding;
  await releaseAdapter();
  request.resolve(device);
  finish({
    width: 2, height: 2, rgba: new Uint8Array(16),
    camera: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 2, 1, 1]),
  });
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(progress.filter(event => event.stage === 'Matching stereo views')).toHaveLength(1);
  expect(progress.at(-1)).toMatchObject({ stage: 'Initializing Gaussians', splats: 1 });
  expect(device.destroy).toHaveBeenCalledOnce();
  const [gpu] = timing.getEntriesByName('colmap-gaussian-device');
  const [photos] = timing.getEntriesByName('colmap-gaussian-photos');
  expect(gpu.startTime).toBeLessThanOrEqual(photos.startTime);
  expect(gpu.startTime + gpu.duration).toBeGreaterThanOrEqual(photos.startTime);
});

it('disables periodic reset by default and skips explicit reset on the final step', () => {
  expect(shouldResetOpacity(1200, 3000)).toBe(false);
  const withReset = { ...computeTrainingSchedule(3000), resetEvery: 1200 };
  expect(shouldResetOpacity(1200, 1200, withReset)).toBe(false);
  expect(shouldResetOpacity(1200, 3000, withReset)).toBe(true);
  expect(shouldResetOpacity(100, 3000, withReset)).toBe(false);
  expect(shouldResetOpacity(2400, 3000, withReset)).toBe(false);
});

it('retries requestDevice with progressive optional feature subsets and manages screen wake lock', async ({ onTestFinished }) => {
  const prior = useReconstructionStore.getState();
  const scene = buildReconstruction({ images: [buildImage()], points3D: [buildPoint3D({ xyz: [0, 0, 3] })] });
  const loadedFiles = buildLoadedFiles({ imageFiles: [buildFile()] });
  const controller = new AbortController();
  const descriptors: (GPUDeviceDescriptor | undefined)[] = [];
  const release = vi.fn(async () => {});
  const sentinel = { release, addEventListener: vi.fn() };
  const requestWakeLock = vi.fn(async () => sentinel);
  const device = { lost: new Promise<GPUDeviceLostInfo>(() => {}), destroy: vi.fn(), onuncapturederror: null };
  const adapter = {
    limits: { maxBufferSize: 2 ** 29, maxStorageBufferBindingSize: 2 ** 27 },
    features: new Set<GPUFeatureName>(['timestamp-query', 'subgroups', 'shader-f16']),
    requestDevice: vi.fn(async (descriptor?: GPUDeviceDescriptor) => {
      descriptors.push(descriptor);
      if (descriptors.length === 1) throw new DOMException('Unsupported timestamp-query', 'OperationError');
      return device;
    }),
  };
  onTestFinished(() => {
    controller.abort();
    useReconstructionStore.setState(prior, true);
    timing.clearMeasures('colmap-gaussian-device');
    timing.clearMeasures('colmap-gaussian-photos');
    vi.unstubAllGlobals();
  });
  vi.stubGlobal('performance', timing);
  vi.stubGlobal('navigator', {
    gpu: { requestAdapter: vi.fn(async () => adapter) },
    wakeLock: { request: requestWakeLock },
  });
  vi.stubGlobal('Worker', class {
    onmessage!: (event: { data: PhotoResponse }) => void;
    postMessage() {
      queueMicrotask(() => this.onmessage({
        data: {
          width: 2, height: 2, rgba: new Uint8Array(16),
          camera: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 2, 1, 1]),
        },
      }));
    }
    terminate() {}
  });
  useReconstructionStore.setState({ reconstruction: scene, sourceType: 'local', loadedFiles, wasmReconstruction: null });
  await expect(trainGaussians(scene, controller.signal, event => {
    if (event.stage === 'Initializing Gaussians') controller.abort();
  })).rejects.toMatchObject({ name: 'AbortError' });
  expect(descriptors).toHaveLength(2);
  expect(descriptors[0]?.requiredFeatures).toEqual(['timestamp-query', 'subgroups', 'shader-f16']);
  expect(descriptors[1]?.requiredFeatures).toEqual(['subgroups', 'shader-f16']);
  expect(requestWakeLock).toHaveBeenCalledWith('screen');
  expect(release).toHaveBeenCalledOnce();
});

it('falls back through every optional feature subset down to no requiredFeatures when all fail', async ({ onTestFinished }) => {
  const prior = useReconstructionStore.getState();
  const scene = buildReconstruction({ images: [buildImage()], points3D: [buildPoint3D({ xyz: [0, 0, 3] })] });
  const loadedFiles = buildLoadedFiles({ imageFiles: [buildFile()] });
  const controller = new AbortController();
  const descriptors: (GPUDeviceDescriptor | undefined)[] = [];
  const device = { lost: new Promise<GPUDeviceLostInfo>(() => {}), destroy: vi.fn(), onuncapturederror: null };
  const adapter = {
    limits: { maxBufferSize: 2 ** 29, maxStorageBufferBindingSize: 2 ** 27 },
    features: new Set<GPUFeatureName>(['timestamp-query', 'subgroups', 'shader-f16']),
    requestDevice: vi.fn(async (descriptor?: GPUDeviceDescriptor) => {
      descriptors.push(descriptor);
      if (descriptor?.requiredFeatures && [...descriptor.requiredFeatures].length > 0) throw new DOMException('Unsupported feature', 'OperationError');
      return device;
    }),
  };
  onTestFinished(() => {
    controller.abort();
    useReconstructionStore.setState(prior, true);
    timing.clearMeasures('colmap-gaussian-device');
    timing.clearMeasures('colmap-gaussian-photos');
    vi.unstubAllGlobals();
  });
  vi.stubGlobal('performance', timing);
  vi.stubGlobal('navigator', { gpu: { requestAdapter: vi.fn(async () => adapter) } });
  vi.stubGlobal('Worker', class {
    onmessage!: (event: { data: PhotoResponse }) => void;
    postMessage() {
      queueMicrotask(() => this.onmessage({
        data: {
          width: 2, height: 2, rgba: new Uint8Array(16),
          camera: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 2, 1, 1]),
        },
      }));
    }
    terminate() {}
  });
  useReconstructionStore.setState({ reconstruction: scene, sourceType: 'local', loadedFiles, wasmReconstruction: null });
  await expect(trainGaussians(scene, controller.signal, event => {
    if (event.stage === 'Initializing Gaussians') controller.abort();
  })).rejects.toMatchObject({ name: 'AbortError' });
  expect(descriptors.map(d => d?.requiredFeatures)).toEqual([
    ['timestamp-query', 'subgroups', 'shader-f16'],
    ['subgroups', 'shader-f16'],
    ['subgroups'],
    ['shader-f16'],
    undefined,
  ]);
});
