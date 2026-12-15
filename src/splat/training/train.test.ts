import { performance as timing } from 'node:perf_hooks';
import { expect, it, type TestContext, vi } from 'vitest';
import { useReconstructionStore } from '../../store/reconstructionStore';
import { buildFile, buildImage, buildLoadedFiles, buildPoint3D, buildReconstruction } from '../../test/builders/colmapBuilders';
import { trainGaussians, type TrainingProgress } from './train';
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
  const adapterReady = Promise.withResolvers<typeof adapter>();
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
  vi.stubGlobal('navigator', { gpu: { requestAdapter: () => adapterReady.promise } });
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
    result, controller, progress, releaseAdapter, request, device, lost, destroyed: destroyed.promise,
    decoding: decoding.promise, stopped: stopped.promise,
  };
}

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
