import { performance as timing } from 'node:perf_hooks';
import { afterEach, beforeEach, describe, expect, it, type TestContext, vi } from 'vitest';
import { useReconstructionStore } from '../../store/stores/reconstructionStore';
import { buildCamera, buildFile, buildImage, buildLoadedFiles, buildPoint3D, buildReconstruction } from '../../test/builders/colmapBuilders';
import { buildPagedSnapshot } from '../../test/builders/pagedSnapshot';
import { CameraModelId } from '../../types/cameraModelId';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { MAX_RASTER_PIXELS, initTrainingPhotoPrewarmSession, putPrewarmedPhoto } from './photoPrewarm';
import { prepareTraining } from './inputs';
import { localPhotoWorkers, trainingPhotoBytes } from './photoBudget';
import * as stereo from './stereo';
import { cameraNeedsRectification, packCamera, planPhoto, rectifyPhoto } from './trainingCamera';
import { trainingExtent, trainingSeeds } from './trainingPoints';
import type { PhotoRequest, PhotoResponse } from './trainingPhoto.worker';

beforeEach(() => { vi.stubGlobal('performance', timing); });
afterEach(() => {
  timing.clearMeasures('colmap-gaussian-photos');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('training camera calibration', () => {
  it('preserves a smaller photo, scales off-center intrinsics once and uses COLMAP world-to-camera rows', () => {
    const camera = buildCamera({ width: 800, height: 600, params: [1000, 800, 424, 270] });
    const plan = planPhoto(camera, { width: 200, height: 150 }, 500_000);
    const image = buildImage({ qvec: [1, 0, 0, 1], tvec: [-2, 3, 4] });
    expect([plan.width, plan.height]).toEqual([200, 150]);
    expect([...packCamera(image, plan)]).toEqual([0, -1, 0, -2, 1, 0, 0, 3, 0, 0, 1, 4, 250, 200, 106, 67.5]);
  });

  it.each([169, 194])('matches originals to stored quarter-size targets for %i workstation views', count => {
    vi.stubGlobal('navigator', { deviceMemory: 8, hardwareConcurrency: 16 });
    const camera = buildCamera({ width: 4946, height: 3286, params: [4700, 4800, 2450, 1650] });
    const maxPixels = Math.floor(trainingPhotoBytes() / (4 * count));
    const stored = planPhoto(camera, { width: 1237, height: 822 }, maxPixels);
    expect([stored.width, stored.height]).toEqual([1237, 822]);
    expect(stored.cx).toBeCloseTo(2450 * 1237 / 4946);
    expect(stored.cy).toBeCloseTo(1650 * 822 / 3286);
    expect(planPhoto(camera, camera, maxPixels)).toEqual(stored);
  });

  it.each([[640, 427], [960, 641]])('caps a portrait at %i and scales calibration to its rounded dimensions', (limit, width) => {
    const camera = buildCamera({ width: 1001, height: 1500, params: [900, 1000, 480, 740] });
    const plan = planPhoto(camera, camera, 2_000_000, limit);
    expect([plan.width, plan.height]).toEqual([width, limit]);
    expect(plan.fx).toBeCloseTo(900 * width / camera.width);
    expect(plan.cy).toBeCloseTo(740 * limit / camera.height);
    const smaller = planPhoto(camera, { width: 334, height: 500 }, 2_000_000, limit);
    expect([smaller.width, smaller.height]).toEqual([334, 500]);
    const budgeted = planPhoto(camera, camera, 100_000, limit);
    expect(budgeted.width * budgeted.height).toBeLessThanOrEqual(100_000);
  });

  it('keeps near-limit portraits sharp and never rounds a pyramid level past its pixel budget', () => {
    const portrait = buildCamera({ width: 961, height: 1281 });
    expect(planPhoto(portrait, portrait, 2_000_000)).toMatchObject({ width: 960, height: 1280 });
    const large = buildCamera({ width: 3286, height: 4946 });
    const maxPixels = 822 * 1237 - 1;
    const plan = planPhoto(large, large, maxPixels);
    expect(plan.width * plan.height).toBeLessThanOrEqual(maxPixels);
    expect(plan.height).toBeGreaterThanOrEqual(1236);
  });

  it.each([
    [{ userAgent: 'Android Mobile', deviceMemory: 8, hardwareConcurrency: 16 }, 64],
    [{ deviceMemory: 8, hardwareConcurrency: 8 }, 192],
  ] as const)('bounds a large capture on %o to %i MiB', (device, mib) => {
    vi.stubGlobal('navigator', device);
    const camera = buildCamera({ width: 4946, height: 3286 });
    const count = 194;
    const plan = planPhoto(camera, { width: 1237, height: 822 }, Math.floor(trainingPhotoBytes() / (4 * count)));
    expect(plan.width * plan.height * 4 * count).toBeLessThanOrEqual(mib * 1024 * 1024);
  });

  it('allows rounded downsampling but not a turned photo or a fisheye treated as pinhole', () => {
    const camera = buildCamera({ width: 4032, height: 3024 });
    const plan = planPhoto(camera, { width: 1007, height: 755 }, 120_000);
    expect(plan.width * plan.height).toBeLessThanOrEqual(120_000);
    expect(plan.fy).toBeCloseTo(500 * plan.height / 3024);
    expect(() => planPhoto(camera, { width: 756, height: 1008 }, 120_000)).toThrow(/does not match camera/);
    expect(() => planPhoto({ ...camera, modelId: CameraModelId.OPENCV_FISHEYE }, camera, 120_000))
      .toThrow(/OPENCV_FISHEYE.*image_undistorter/);
  });

  it.each([
    [CameraModelId.SIMPLE_RADIAL, [5, 2.5, 2.5, -0.5], [192, 100]],
    [CameraModelId.RADIAL, [5, 2.5, 2.5, -0.5, 0.25], [193, 100]],
    [CameraModelId.OPENCV, [5, 5, 2.5, 2.5, -0.5, 0, 0.025, -0.025], [189, 101]],
  ] as const)('samples the correct subpixel location for lens model %i', (modelId, params, expected) => {
    const camera = buildCamera({ width: 5, height: 5, modelId, params: [...params] });
    const plan = planPhoto(camera, camera, 25);
    const pixels = new Uint8ClampedArray(100);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) pixels.set([50 * x, 50 * y, 0, 255], 4 * (y * 5 + x));
    const rgba = rectifyPhoto(plan, pixels);
    expect([...rgba.subarray(48, 50)]).toEqual([100, 100]); // principal point
    expect([...rgba.subarray(56, 58)]).toEqual(expected); // ray (0.4, 0)
  });

  it('adjusts the focal length for a valid crop instead of supervising out-of-bounds pixels', () => {
    const camera = buildCamera({ width: 20, height: 20, modelId: CameraModelId.SIMPLE_RADIAL, params: [20, 10, 10, 0.5] });
    const plan = planPhoto(camera, camera, 400);
    expect(plan.fx).toBeGreaterThan(20);
    expect(plan.fy).toBe(plan.fx);
    expect(() => packCamera(buildImage({ qvec: [0, 0, 0, 0] }), plan)).toThrow(/pose/);
  });

  it('bisects strong barrel distortion to a valid bijective interior crop', () => {
    const camera = buildCamera({ width: 20, height: 20, modelId: CameraModelId.SIMPLE_RADIAL, params: [10, 10, 10, -0.6] });
    const plan = planPhoto(camera, camera, 400);
    expect(plan.fx).toBeGreaterThan(10);
    expect(plan.sourceXY).toBeDefined();
    expect(plan.sourceXY!.every(Number.isFinite)).toBe(true);
  });
});

describe('training photo decode budget', () => {
  const camera = buildCamera({ width: 4946, height: 3286 });
  const images = Array.from({ length: 194 }, (_, i) => buildImage({ imageId: i + 1, name: `${i}.JPG` }));
  const cameras = new Map([[camera.cameraId, camera]]);
  const workstation = { deviceMemory: 8, hardwareConcurrency: 20 };

  it('widens the workstation pool only for a substantial scaled JPEG workload', async () => {
    vi.stubGlobal('navigator', workstation);
    vi.stubGlobal('ImageDecoder', { isTypeSupported: async () => true });
    const maxPixels = Math.floor(trainingPhotoBytes() / (4 * images.length));
    const slots = await localPhotoWorkers(images, cameras, maxPixels, 1280);
    expect(slots).toBeGreaterThanOrEqual(10);
    expect(slots).toBeLessThanOrEqual(12);
    expect(await localPhotoWorkers(images.slice(0, 4), cameras, maxPixels, 1280)).toBeLessThan(4);
    const pngs = images.map(image => ({ ...image, name: `${image.imageId}.png` }));
    expect(await localPhotoWorkers(pngs, cameras, maxPixels, 1280)).toBeLessThanOrEqual(4);
    vi.stubGlobal('ImageDecoder', undefined);
    expect(await localPhotoWorkers(images, cameras, maxPixels, 1280)).toBeLessThanOrEqual(4);
  });

  it('budgets for the largest selected native decode even if a scaled JPEG needs full-size fallback', async () => {
    vi.stubGlobal('navigator', workstation);
    vi.stubGlobal('ImageDecoder', { isTypeSupported: async () => true });
    const giant = buildCamera({ cameraId: 2, width: 8000, height: 8000 });
    const mixed = images.map((image, i) => i < 100 ? image : { ...image, cameraId: giant.cameraId });
    const maxPixels = Math.floor(trainingPhotoBytes() / (4 * mixed.length));
    const slots = await localPhotoWorkers(mixed, new Map([...cameras, [giant.cameraId, giant]]), maxPixels, 1280);
    const plan = planPhoto(giant, giant, maxPixels, 1280);
    expect(slots).toBeGreaterThanOrEqual(1);
    expect(slots * (4 * giant.width * giant.height + 16 * plan.width * plan.height)).toBeLessThanOrEqual(1024 ** 3);
  });

  it.each([{ deviceMemory: 4, hardwareConcurrency: 20 }, { deviceMemory: 8, hardwareConcurrency: 8 }])(
    'keeps limited devices serial (%o)', async device => {
      vi.stubGlobal('navigator', device);
      vi.stubGlobal('ImageDecoder', { isTypeSupported: async () => true });
      expect(await localPhotoWorkers(images, cameras, Math.floor(trainingPhotoBytes() / (4 * images.length)), 1280)).toBe(1);
    },
  );

  it('falls back to 4 threads when navigator.hardwareConcurrency is undefined or NaN', async () => {
    vi.stubGlobal('ImageDecoder', { isTypeSupported: async () => true });
    const maxPixels = Math.floor(trainingPhotoBytes() / (4 * images.length));
    for (const hardwareConcurrency of [undefined, Number.NaN]) {
      vi.stubGlobal('navigator', { deviceMemory: 8, hardwareConcurrency });
      const slots = await localPhotoWorkers(images, cameras, maxPixels, 1280);
      expect(Number.isInteger(slots)).toBe(true);
      expect(slots).toBeGreaterThanOrEqual(1);
    }
  });
});

const registrations = Array.from({ length: 17 }, (_, i) => i);
const priority = registrations.slice(6), tail = registrations.slice(0, 6);

async function startLocalDecodes({ onTestFinished }: TestContext, deviceReady?: Promise<GPUDevice>, deviceMemory = 8) {
  vi.stubGlobal('navigator', { deviceMemory, hardwareConcurrency: 16 });
  // Only the last eleven poses share a baseline. The first six face away
  // from them and all coincide, so they contribute no stereo triplets.
  const images = registrations.map(i => buildImage({
    imageId: i + 1, name: `${i}.jpg`,
    qvec: i < 6 ? [0, 0, 1, 0] : [1, 0, 0, 0], tvec: [i < 6 ? 0 : -i, 0, 0],
  }));
  const scene = buildReconstruction({ images, points3D: [buildPoint3D()] });
  const lanes = await localPhotoWorkers(images, scene.cameras, Math.floor(trainingPhotoBytes() / (4 * images.length)), 1280);
  const loadedFiles = buildLoadedFiles({ imageFiles: images.map(image => buildFile(image.name)) });
  const prior = useReconstructionStore.getState();
  const controller = new AbortController();
  onTestFinished(() => {
    controller.abort();
    useReconstructionStore.setState(prior, true);
  });
  useReconstructionStore.setState({ reconstruction: scene, sourceType: 'local', loadedFiles, wasmReconstruction: null });

  const running = Promise.withResolvers<{ signal: AbortSignal; photos: number[] }>();
  const matched = Promise.withResolvers<stereo.Augmented>();
  if (deviceReady) {
    const planStereoOverlap = stereo.planStereoOverlap;
    vi.spyOn(stereo, 'planStereoOverlap').mockImplementation((images, seeds) => {
      const plan = planStereoOverlap(images, seeds);
      if (!plan) return;
      return {
        ...plan,
        run(_device, viewAt, signal) {
          running.resolve({ signal, photos: plan.indices.map(index => viewAt(index).rgba[0]) });
          return awaitWithAbort(matched.promise, signal);
        },
      };
    });
  }

  const jobs = images.map(() => Promise.withResolvers<(error?: string, size?: number) => void>());
  const started: number[] = [], progress: number[] = [], stages: string[] = [];
  const waiting = Promise.withResolvers<void>();
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class {
    terminate = terminate;
    onmessage!: (event: { data: PhotoResponse }) => void;
    postMessage({ file, qvec, tvec }: PhotoRequest) {
      const i = Number.parseInt(file.name, 10);
      started.push(i);
      jobs[i].resolve((error, size = deviceReady ? 8 : 2) => this.onmessage({ data: error ? { error } : {
        width: size, height: size, rgba: new Uint8Array(4 * size * size).fill(i),
        camera: packCamera({ qvec, tvec }, { width: size, height: size, fx: size, fy: size, cx: size / 2, cy: size / 2 }),
      } }));
    }
  });
  async function finish(indices: number[], tiny?: number) {
    for (const i of indices) (await jobs[i].promise)(undefined, i === tiny ? 6 : undefined);
  }
  const result = prepareTraining(scene, controller.signal, event => {
    stages.push(event.stage);
    if (event.stage === 'Preparing photos') progress.push(event.completed);
    if (event.stage === 'Matching stereo views') waiting.resolve();
  }, 1280, deviceReady);
  return { lanes, jobs, started, progress, stages, terminate, controller, result, finish, running, matched, waiting };
}

describe('local training photo decoding', () => {
  it('reuses a free decoder while the first photo stalls and delivers views and progress in order', async context => {
    const { lanes, jobs, result, progress, started } = await startLocalDecodes(context);
    (await jobs[1].promise)();
    (await jobs[lanes].promise)();
    expect(progress).toEqual([0]);
    for (let i = 0; i < jobs.length; i++) {
      if (i !== 1 && i !== lanes) (await jobs[i].promise)();
    }
    const { views } = await result;
    const order = jobs.map((_, i) => i);
    expect(started).toEqual(order);
    expect(views.map(view => view.rgba[0])).toEqual(order);
    expect(progress).toEqual([...order, jobs.length]);
    expect(timing.getEntriesByName('colmap-gaussian-photos')).toMatchObject([
      { detail: { workers: lanes, views: jobs.length, width: 2, height: 2 } },
    ]);
  });

  it('stops scheduling on failure but reports the first failed registration without waiting for later jobs', async context => {
    const { lanes, jobs, result, progress, started } = await startLocalDecodes(context);
    (await jobs[1].promise)();
    (await jobs[lanes].promise)('later failure');
    (await jobs[2].promise)('earlier failure');
    (await jobs[0].promise)();
    await expect(result).rejects.toThrow(/2\.jpg.*earlier failure/);
    expect(progress).toEqual([0, 1, 2]);
    expect(started).toEqual(jobs.slice(0, lanes + 1).map((_, i) => i));
  });

  it('cancels outstanding decodes without reporting a buffered photo', async context => {
    const { lanes, jobs, result, progress, terminate, controller } = await startLocalDecodes(context);
    (await jobs[1].promise)();
    await jobs[lanes].promise;
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(terminate).toHaveBeenCalledTimes(lanes);
    expect(progress).toEqual([0]);
  });
});

describe('overlapped stereo preparation', () => {
  const device = {} as GPUDevice;
  const augmented = { seeds: Float32Array.of(0, 0, 0, 1, 1, 1, 1, 2, 3, 1, 0, 0), stereoRadii: Float32Array.of(0.1) };

  it('keeps decoding during GPU startup, matches before the tail and restores registration order without rereads', async context => {
    const ready = Promise.withResolvers<GPUDevice>();
    const { lanes, jobs, started, progress, stages, finish, running, matched, result } = await startLocalDecodes(context, ready.promise);
    await finish(priority);
    await jobs[tail[lanes - 1]].promise;
    ready.resolve(device);
    expect((await running.promise).photos).toEqual(priority);
    matched.resolve(augmented);
    await finish(tail);

    const data = await result;
    expect(data.views.map(view => view.rgba[0])).toEqual(registrations);
    expect(data.extent).toBe(trainingExtent(data.seeds, data.views));
    expect(data.seeds).toBe(augmented.seeds);
    expect(data.stereoRadii).toBe(augmented.stereoRadii);
    expect(started).toEqual([...priority, ...tail]);
    expect(progress).toEqual([...registrations, registrations.length]);
    expect(stages).not.toContain('Matching stereo views');
  });

  it('drains lower unissued registrations on priority failure without waiting for stalled higher poses', async context => {
    const { jobs, lanes, started, result } = await startLocalDecodes(context, Promise.resolve(device));
    (await jobs[7].promise)('priority failure');
    (await jobs[0].promise)();
    (await jobs[1].promise)('earlier failure');
    await expect(result).rejects.toThrow(/1\.jpg.*earlier failure/);
    expect(started).toEqual([...priority.slice(0, lanes), 0, 1]);
  });

  it('surfaces a stereo error while tail photos are stalled', async context => {
    const { finish, running, matched, result, lanes, terminate } = await startLocalDecodes(context, Promise.resolve(device));
    await finish(priority);
    await running.promise;
    const error = new Error('Stereo allocation failed');
    matched.reject(error);
    await expect(result).rejects.toBe(error);
    expect(terminate).toHaveBeenCalledTimes(lanes);
  });

  it('releases decoders before waiting for stereo and preserves device loss during that wait', async context => {
    const { finish, running, waiting, controller, result, lanes, terminate } = await startLocalDecodes(context, Promise.resolve(device));
    await finish([...priority, ...tail]);
    await waiting.promise;
    expect(terminate).toHaveBeenCalledTimes(lanes);
    const error = new Error('Training device lost');
    controller.abort(error);
    await expect(result).rejects.toBe(error);
    expect((await running.promise).signal.reason).toBe(error);
  });

  it('cancels running stereo on a tail read error', async context => {
    const { finish, jobs, running, result } = await startLocalDecodes(context, Promise.resolve(device));
    await finish(priority);
    const { signal } = await running.promise;
    (await jobs[0].promise)('missing pixels');
    await expect(result).rejects.toThrow(/0\.jpg.*missing pixels/);
    expect(signal.aborted).toBe(true);
  });

  it('stops both stalled decodes and stereo on scene replacement', async context => {
    const { finish, running, result, lanes, terminate } = await startLocalDecodes(context, Promise.resolve(device));
    await finish(priority);
    const { signal } = await running.promise;
    useReconstructionStore.setState({ reconstruction: buildReconstruction() });
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(signal.aborted).toBe(true);
    expect(terminate).toHaveBeenCalledTimes(lanes);
  });

  it('augments serial input after reading the photos in registration order', async context => {
    vi.spyOn(stereo, 'augmentSeeds').mockResolvedValue(augmented);
    const { finish, result, started, terminate } = await startLocalDecodes(context, Promise.resolve(device), 4);
    await finish(registrations);
    expect((await result).stereoRadii).toBe(augmented.stereoRadii);
    expect(started).toEqual(registrations);
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it.for([6, 5])('reselects from the complete set if photo %i is too small for stereo', async (tiny, context) => {
    const reselected = { seeds: augmented.seeds.slice(0, 6) };
    vi.spyOn(stereo, 'augmentSeeds').mockResolvedValue(reselected);
    const { finish, running, matched, result, started } = await startLocalDecodes(context, Promise.resolve(device));
    await finish(priority, tiny);
    if (tail.includes(tiny)) {
      await running.promise;
      matched.resolve(augmented);
    }
    await finish(tail, tiny);
    const data = await result;
    expect(data.views[tiny].width).toBe(6);
    expect(data.seeds).toBe(reselected.seeds);
    expect(data.stereoRadii).toBeUndefined();
    expect(started).toEqual([...priority, ...tail]);
  });
});

describe('training source selection', () => {
  it('uses the transformed paged preview without expanding to the model total or renormalizing its colors', async () => {
    const scene = buildReconstruction({ globalStats: { totalPoints: 10_000_000 } });
    const snapshot = buildPagedSnapshot(scene);
    try {
      const seeds = await trainingSeeds(scene, snapshot, new AbortController().signal);
      expect([...seeds]).toEqual([1, 2, 3, 1, 1, 1]);
    } finally {
      snapshot.dispose();
    }
  });

  it('normalizes byte colors and does not let a single bad triangulation set the optimizer scale', async () => {
    const scene = buildReconstruction({ points3D: Array.from({ length: 20 }, (_, j) => buildPoint3D({
      point3DId: BigInt(j + 1), xyz: [j === 19 ? 1_000_000 : j, 0, 3], rgb: [128, 0, 255],
    })) });
    const seeds = await trainingSeeds(scene, null, new AbortController().signal);
    expect([...seeds.subarray(0, 6)]).toEqual([0, 0, 3, Math.fround(128 / 255), 0, 1]);
    expect(trainingExtent(seeds, [])).toBe(8.5);
  });

  it('measures extent about the optical centers’ centroid, independent of the sparse depths', () => {
    const plan = { width: 2, height: 2, fx: 2, fy: 2, cx: 1, cy: 1 };
    // Optical centers -R^T t have x = -1, 0, 4. The first pose is rotated 90°.
    const views = [[0, 1, 1], [0, 0, 0], [-4, 0, 0]].map(([tx, ty, z]) => ({
      width: 2, height: 2, rgba: new Uint8Array(16),
      camera: packCamera({ qvec: [1, 0, 0, z], tvec: [tx, ty, 0] }, plan),
    }));
    const seeds = new Float32Array([0, 0, 2, 1, 1, 1, 0, 0, 500, 0, 0, 0]);
    expect(trainingExtent(seeds, views)).toBeCloseTo(3.3);
  });

  it('uses median center and p95 radius for >= 8 cameras so a single outlier pose does not explode extent', () => {
    const plan = { width: 2, height: 2, fx: 2, fy: 2, cx: 1, cy: 1 };
    const xs = [-4, -3, -2, -1, 0, 1, 2, 3, 4, 1000];
    const views = xs.map(x => ({
      width: 2, height: 2, rgba: new Uint8Array(16),
      camera: packCamera({ qvec: [1, 0, 0, 0], tvec: [-x, 0, 0] }, plan),
    }));
    const seeds = new Float32Array([0, 0, 5, 1, 1, 1]);
    // Median x = 0.5, radii sorted = [0.5, 0.5, 1.5, 1.5, 2.5, 2.5, 3.5, 3.5, 4.5, 999.5]
    // p95 index = floor(0.95 * 9) = 8 -> radius = 4.5 -> 1.1 * 4.5 = 4.95.
    expect(trainingExtent(seeds, views)).toBeCloseTo(4.95);
  });

  it('falls back to sparse scene scale for near-origin rotating captures and trims small clouds', () => {
    const plan = { width: 2, height: 2, fx: 2, fy: 2, cx: 1, cy: 1 };
    // Tiny apparent baseline (0.05) relative to sparse scene distance (10): 0.05 < 0.02 * 10 = 0.2.
    const views = [0, 0.05].map(x => ({
      width: 2, height: 2, rgba: new Uint8Array(16),
      camera: packCamera({ qvec: [1, 0, 0, 0], tvec: [-x, 0, 0] }, plan),
    }));
    // 10 points along x = 0..8 plus 1 outlier at x = 1000 (z = 10). trim = max(1, floor(0.5)) = 1.
    const seeds = new Float32Array(
      Array.from({ length: 10 }, (_, j) => [j === 9 ? 1000 : j, 0, 10, 1, 1, 1]).flat(),
    );
    // Trimmed x span: 8 - 1 = 7 -> 0.5 * 7 = 3.5.
    expect(trainingExtent(seeds, views)).toBeCloseTo(3.5);
  });

  it('caps maxPixels below the fixed-point gradient carry limit and terminates a failed prewarm rectify worker', async () => {
    const prior = useReconstructionStore.getState();
    const mediaLayer: NonNullable<ReturnType<typeof useReconstructionStore.getState>['mediaLayer']> = {
      entries: new Map(),
      order: [],
      hasMasks: false,
      pendingVideos: [],
    };
    const camera = buildCamera({
      cameraId: 1, width: 2048, height: 2048,
      modelId: CameraModelId.SIMPLE_RADIAL, params: [1500, 1024, 1024, -0.05],
    });
    const scene = buildReconstruction({
      cameras: [camera],
      images: [buildImage({ name: 'distorted.jpg', cameraId: 1 })],
      points3D: [buildPoint3D({ xyz: [0, 0, 3] })],
    });
    const loadedFiles = buildLoadedFiles({ imageFiles: [buildFile('distorted.jpg')] });
    useReconstructionStore.setState({
      reconstruction: scene, sourceType: 'local', loadedFiles, wasmReconstruction: null, mediaLayer,
    });
    initTrainingPhotoPrewarmSession(mediaLayer);
    // Put a prewarmed entry with compatible dimensions matching MAX_RASTER_PIXELS cap.
    const maxSide = Math.floor(Math.sqrt(MAX_RASTER_PIXELS));
    putPrewarmedPhoto(mediaLayer, 'distorted.jpg', {
      width: maxSide, height: maxSide, sourceWidth: 2048, sourceHeight: 2048,
      rgba: new Uint8Array(maxSide * maxSide * 4),
    });

    const workers: { requests: Array<{ mode?: string; maxPixels: number }>; terminate: ReturnType<typeof vi.fn> }[] = [];
    vi.stubGlobal('Worker', class {
      terminate = vi.fn();
      onmessage!: (event: { data: PhotoResponse }) => void;
      private record = { requests: [] as Array<{ mode?: string; maxPixels: number }>, terminate: this.terminate };
      constructor() { workers.push(this.record); }
      postMessage(req: PhotoRequest & { mode?: string }) {
        this.record.requests.push({ mode: req.mode, maxPixels: req.maxPixels });
        if (req.mode === 'rectify') {
          this.onmessage({ data: { error: 'rectify failed' } });
          return;
        }
        this.onmessage({
          data: {
            width: 4, height: 4, rgba: new Uint8Array(4 * 4 * 4).fill(9),
            camera: packCamera({ qvec: req.qvec, tvec: req.tvec }, { width: 4, height: 4, fx: 4, fy: 4, cx: 2, cy: 2 }),
          },
        });
      }
    });
    try {
      const data = await prepareTraining(scene, new AbortController().signal, () => {}, 2048);
      expect(data.views).toHaveLength(1);
      expect(workers).toHaveLength(2);
      expect(workers[0].requests[0]).toEqual({ mode: 'rectify', maxPixels: MAX_RASTER_PIXELS });
      // Failed rectify worker must be terminated before falling back to full decode.
      expect(workers[0].terminate).toHaveBeenCalledTimes(1);
      expect(workers[1].requests[0]).toEqual({ mode: undefined, maxPixels: MAX_RASTER_PIXELS });
    } finally {
      useReconstructionStore.setState(prior, true);
    }
  });

  it('skips rectification workers for negligible radial distortion and prewarms synchronously with zero workers', async () => {
    const pinhole = buildCamera({ cameraId: 1, width: 640, height: 426, modelId: CameraModelId.PINHOLE, params: [580, 580, 320, 213] });
    const tinyRadial = buildCamera({ cameraId: 1, width: 640, height: 426, modelId: CameraModelId.SIMPLE_RADIAL, params: [580, 320, 213, 0.00057] });
    const strongRadial = buildCamera({ cameraId: 1, width: 640, height: 426, modelId: CameraModelId.SIMPLE_RADIAL, params: [580, 320, 213, -0.05] });

    expect(cameraNeedsRectification(pinhole, 640, 426)).toBe(false);
    expect(cameraNeedsRectification(tinyRadial, 640, 426)).toBe(false);
    expect(cameraNeedsRectification(strongRadial, 640, 426)).toBe(true);

    const prior = useReconstructionStore.getState();
    const mediaLayer: NonNullable<ReturnType<typeof useReconstructionStore.getState>['mediaLayer']> = {
      entries: new Map(),
      order: [],
      hasMasks: false,
      pendingVideos: [],
    };
    const scene = buildReconstruction({
      cameras: [tinyRadial],
      images: [buildImage({ imageId: 1, name: 'a.jpg', cameraId: 1 }), buildImage({ imageId: 2, name: 'b.jpg', cameraId: 1 })],
      points3D: [buildPoint3D({ xyz: [0, 0, 3] })],
    });
    const loadedFiles = buildLoadedFiles({ imageFiles: [buildFile('a.jpg'), buildFile('b.jpg')] });
    useReconstructionStore.setState({
      reconstruction: scene, sourceType: 'local', loadedFiles, wasmReconstruction: null, mediaLayer,
    });
    initTrainingPhotoPrewarmSession(mediaLayer);
    for (const name of ['a.jpg', 'b.jpg']) {
      putPrewarmedPhoto(mediaLayer, name, {
        width: 640, height: 426, sourceWidth: 640, sourceHeight: 426,
        rgba: new Uint8Array(640 * 426 * 4),
      });
    }

    const workerCtor = vi.fn();
    vi.stubGlobal('Worker', workerCtor);
    try {
      const data = await prepareTraining(scene, new AbortController().signal, () => {}, 640);
      expect(data.views).toHaveLength(2);
      expect(workerCtor).not.toHaveBeenCalled();
    } finally {
      useReconstructionStore.setState(prior, true);
    }
  });

  it('reports an unresolvable local photo before a later camera error, even with parallel reads', async () => {
    vi.stubGlobal('navigator', { deviceMemory: 8, hardwareConcurrency: 16 });
    const prior = useReconstructionStore.getState();
    const scene = buildReconstruction({ points3D: [buildPoint3D()], images: [
      buildImage({ name: 'missing.jpg' }),
      buildImage({ imageId: 2, cameraId: 2, name: 'unrelated.jpg' }),
    ] });
    const loadedFiles = buildLoadedFiles({ imageFiles: [buildFile('unrelated.jpg')] });
    useReconstructionStore.setState({ reconstruction: scene, sourceType: 'local', loadedFiles, wasmReconstruction: null });
    try {
      await expect(prepareTraining(scene, new AbortController().signal, () => {})).rejects.toThrow(/missing\.jpg.*mapping/);
    } finally {
      useReconstructionStore.setState(prior, true);
    }
  });

  it('falls back cleanly to main-thread canvas decoding when worker reports fallbackMainThread', async () => {
    const prior = useReconstructionStore.getState();
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00, 0x02,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x72, 0xb6, 0x0d, 0x24,
    ]);
    const file = new File([pngBytes], 'a.png', { type: 'image/png' });
    Object.defineProperty(file, 'slice', {
      value: (start?: number, end?: number) => {
        const sliced = pngBytes.slice(start, end);
        return {
          size: sliced.byteLength,
          arrayBuffer: async () => sliced.buffer.slice(sliced.byteOffset, sliced.byteOffset + sliced.byteLength),
        };
      },
    });
    const scene = buildReconstruction({
      cameras: [buildCamera({ cameraId: 1, width: 2, height: 2, modelId: CameraModelId.PINHOLE, params: [2, 2, 1, 1] })],
      images: [buildImage({ imageId: 1, name: 'a.png', cameraId: 1 })],
      points3D: [buildPoint3D({ xyz: [0, 0, 3] })],
    });
    const loadedFiles = buildLoadedFiles({ imageFiles: [file] });
    const terminate = vi.fn();
    vi.stubGlobal('Worker', class {
      onmessage!: (event: { data: PhotoResponse }) => void;
      postMessage() {
        queueMicrotask(() => this.onmessage({ data: { error: 'OffscreenCanvas unavailable', fallbackMainThread: true } }));
      }
      terminate = terminate;
    });
    const bitmap = { width: 2, height: 2, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
    const fillRect = vi.fn();
    const drawImage = vi.fn();
    const getImageData = vi.fn(() => ({ data: new Uint8ClampedArray(2 * 2 * 4).fill(255) }));
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 2, height: 2,
          getContext: () => ({ fillStyle: '', fillRect, drawImage, getImageData }),
        } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tag);
    });
    useReconstructionStore.setState({ reconstruction: scene, sourceType: 'local', loadedFiles, wasmReconstruction: null });
    try {
      const data = await prepareTraining(scene, new AbortController().signal, () => {}, 640);
      expect(terminate).toHaveBeenCalledOnce();
      expect(drawImage).toHaveBeenCalledOnce();
      expect(bitmap.close).toHaveBeenCalledOnce();
      expect(data.views).toHaveLength(1);
      expect(data.views[0].width).toBe(2);
      expect(data.views[0].height).toBe(2);
    } finally {
      useReconstructionStore.setState(prior, true);
    }
  });

  it('caps maxPixels conservatively on mobile when views.length is small', async () => {
    vi.stubGlobal('navigator', { userAgent: 'iPhone OS 26_0 Mobile', deviceMemory: 4, hardwareConcurrency: 4 });
    const prior = useReconstructionStore.getState();
    const camera = buildCamera({ cameraId: 1, width: 2048, height: 2048, modelId: CameraModelId.PINHOLE, params: [2048, 2048, 1024, 1024] });
    const scene = buildReconstruction({
      cameras: [camera],
      images: [buildImage({ imageId: 1, name: 'm.jpg', cameraId: 1 })],
      points3D: [buildPoint3D({ xyz: [0, 0, 3] })],
    });
    const loadedFiles = buildLoadedFiles({ imageFiles: [buildFile('m.jpg')] });
    const seenMaxPixels: number[] = [];
    vi.stubGlobal('Worker', class {
      terminate = vi.fn();
      onmessage!: (event: { data: PhotoResponse }) => void;
      postMessage(req: PhotoRequest) {
        seenMaxPixels.push(req.maxPixels);
        queueMicrotask(() => this.onmessage({
          data: {
            width: 4, height: 4, rgba: new Uint8Array(4 * 4 * 4),
            camera: packCamera({ qvec: req.qvec, tvec: req.tvec }, { width: 4, height: 4, fx: 4, fy: 4, cx: 2, cy: 2 }),
          },
        }));
      }
    });
    useReconstructionStore.setState({ reconstruction: scene, sourceType: 'local', loadedFiles, wasmReconstruction: null });
    try {
      await prepareTraining(scene, new AbortController().signal, () => {}, 2048);
      expect(seenMaxPixels).toHaveLength(1);
      expect(seenMaxPixels[0]).toBeLessThanOrEqual(480_000);
    } finally {
      useReconstructionStore.setState(prior, true);
    }
  });
});
