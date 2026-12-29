import { afterEach, describe, expect, it, vi } from 'vitest';
import { CacheManager } from '../../cache/CacheManager';
import { previewOrdinal } from '../../paging/previewOrdinal';
import { useReconstructionStore } from '../../store/stores/reconstructionStore';
import type { MediaLayer } from '../../store/core/sceneLayers';
import { buildCamera, buildFile, buildImage, buildLoadedFiles, buildPoint3D, buildReconstruction } from '../../test/builders/colmapBuilders';
import type { WritableVfsOverlay } from '../../vfs/types';
import { prepareTraining } from './inputs';
import { trainingPhotoBytes } from './photoBudget';
import {
  clearTrainingPhotoPrewarm,
  getTrainingPhotoPrewarmRemainingBytes,
  hasPrewarmedPhoto,
  initTrainingPhotoPrewarmSession,
  type PrewarmPhotoEntry,
  putPrewarmedPhoto,
  rebindTrainingPhotoPrewarmSceneKey,
  releaseTrainingPhotoPrewarmBytes,
  reserveTrainingPhotoPrewarmBytes,
  startTrainingPhotoPrewarm,
  stopTrainingPhotoPrewarmWorkers,
  takePrewarmedPhoto,
  takePrewarmedPhotoEntry,
} from './photoPrewarm';
import { computeTrainingTargetSize, planPhoto } from './trainingCamera';
import type { PrewarmPhotoRequest, WorkerPhotoResponse } from './trainingPhoto.worker';

afterEach(() => {
  clearTrainingPhotoPrewarm();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function installMockPrewarmWorker(
  onPost: (worker: { reply: (data: WorkerPhotoResponse) => void; terminate: ReturnType<typeof vi.fn> }, req: PrewarmPhotoRequest) => void,
) {
  const workers: { terminate: ReturnType<typeof vi.fn>; requests: PrewarmPhotoRequest[] }[] = [];
  vi.stubGlobal('Worker', class {
    terminate = vi.fn();
    onmessage!: (event: MessageEvent<WorkerPhotoResponse>) => void;
    onmessageerror!: () => void;
    onerror!: () => void;
    private record = { terminate: this.terminate, requests: [] as PrewarmPhotoRequest[] };
    constructor() {
      workers.push(this.record);
    }
    postMessage(req: PrewarmPhotoRequest) {
      this.record.requests.push(req);
      onPost({
        reply: data => this.onmessage({ data } as MessageEvent<WorkerPhotoResponse>),
        terminate: this.terminate,
      }, req);
    }
  });
  return workers;
}

describe('computeTrainingTargetSize', () => {
  it('matches planPhoto dimensions bit-for-bit across portrait, landscape, pyramid and budgeted cases', () => {
    const cases = [
      { photo: { width: 4946, height: 3286 }, maxPixels: 1_100_000, maxImageSize: 1280 },
      { photo: { width: 1001, height: 1500 }, maxPixels: 2_000_000, maxImageSize: 640 },
      { photo: { width: 961, height: 1281 }, maxPixels: 2_000_000, maxImageSize: 1280 },
      { photo: { width: 3286, height: 4946 }, maxPixels: 822 * 1237 - 1, maxImageSize: 1280 },
    ];
    for (const { photo, maxPixels, maxImageSize } of cases) {
      const camera = buildCamera({ width: photo.width, height: photo.height });
      const plan = planPhoto(camera, photo, maxPixels, maxImageSize);
      expect(computeTrainingTargetSize(photo, maxPixels, maxImageSize)).toEqual({
        width: plan.width,
        height: plan.height,
      });
    }
  });
});

describe('training photo prewarm', () => {
  it('prewarms via overlay when present, returns entry once on matching take, and clears on mismatch', async () => {
    const sceneKey = { id: 'scene-1' };
    const rgba = new Uint8Array(4 * 4 * 4).fill(42);
    const readFile = vi.fn(async () => buildFile('img0.jpg'));
    const getOriginalImage = vi.fn(async () => buildFile('fallback.jpg'));
    const overlay = { readFile } as unknown as WritableVfsOverlay;
    const workers = installMockPrewarmWorker((worker, req) => {
      expect(req.mode).toBe('prewarm');
      worker.reply({ mode: 'prewarm', width: 4, height: 4, sourceWidth: 8, sourceHeight: 8, rgba });
    });

    startTrainingPhotoPrewarm({
      sceneKey,
      photos: [{ registeredName: 'img0.jpg', effectivePath: 'images/img0.jpg', width: 8, height: 8 }],
      dataset: { getOriginalImage, getSourceType: () => 'local' },
      overlay,
      maxImageSize: 1280,
    });

    await vi.waitFor(() => {
      expect(readFile).toHaveBeenCalledTimes(1);
      expect(getOriginalImage).not.toHaveBeenCalled();
      expect(workers).toHaveLength(1);
    });

    // Wrong sceneKey returns null without evicting the valid entry.
    expect(takePrewarmedPhoto({ id: 'other' }, 'img0.jpg', 4, 4, 8, 8)).toBeNull();
    // Matching take consumes and removes the entry.
    const hit = takePrewarmedPhoto(sceneKey, 'img0.jpg', 4, 4, 8, 8);
    expect(hit).toEqual(rgba);
    expect(takePrewarmedPhoto(sceneKey, 'img0.jpg', 4, 4, 8, 8)).toBeNull();
  });

  it('caps selection at 512 using previewOrdinal and limits concurrency to min(4, hw)', async () => {
    vi.stubGlobal('navigator', { deviceMemory: 8, hardwareConcurrency: 16 });
    const photos: PrewarmPhotoEntry[] = Array.from({ length: 600 }, (_, i) => ({
      registeredName: `${i}.jpg`,
      width: 4,
      height: 4,
    }));
    const seen: string[] = [];
    const workers = installMockPrewarmWorker(worker => {
      worker.reply({
        mode: 'prewarm', width: 4, height: 4, sourceWidth: 4, sourceHeight: 4,
        rgba: new Uint8Array(64),
      });
    });

    startTrainingPhotoPrewarm({
      sceneKey: 'big-scene',
      photos,
      dataset: {
        getSourceType: () => 'local',
        getOriginalImage: async name => {
          seen.push(name);
          return buildFile(name);
        },
      },
      maxImageSize: 1280,
    });

    await vi.waitFor(() => {
      expect(seen).toHaveLength(512);
    });
    expect(workers.length).toBeLessThanOrEqual(4);
    expect(seen[0]).toBe('0.jpg');
    expect(seen[511]).toBe(`${previewOrdinal(511, 600, 512)}.jpg`);
  });

  it('terminates active workers and clears entries on abort, restart, and CacheManager clear', async () => {
    const controller = new AbortController();
    const workers = installMockPrewarmWorker(() => {
      // Hold worker open until aborted.
    });

    startTrainingPhotoPrewarm({
      sceneKey: 's1',
      photos: [{ registeredName: 'a.jpg', width: 4, height: 4 }],
      dataset: { getSourceType: () => 'local', getOriginalImage: async name => buildFile(name) },
      signal: controller.signal,
    });

    await vi.waitFor(() => expect(workers).toHaveLength(1));
    controller.abort();
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);

    // Also verify CacheManager clears prewarmed entries.
    const cacheWorkers = installMockPrewarmWorker(worker => {
      worker.reply({
        mode: 'prewarm', width: 4, height: 4, sourceWidth: 4, sourceHeight: 4,
        rgba: new Uint8Array(64),
      });
    });
    startTrainingPhotoPrewarm({
      sceneKey: 's2',
      photos: [{ registeredName: 'b.jpg', width: 4, height: 4 }],
      dataset: { getSourceType: () => 'local', getOriginalImage: async name => buildFile(name) },
    });
    await vi.waitFor(() => expect(cacheWorkers).toHaveLength(1));
    CacheManager.clearByNames(['trainingPhotoPrewarm']);
    expect(takePrewarmedPhoto('s2', 'b.jpg', 4, 4, 4, 4)).toBeNull();
  });

  it('enforces the trainingPhotoBytes() memory cap strictly', async () => {
    const budget = trainingPhotoBytes();
    const oversized = new Uint8Array(budget + 4);
    const workers = installMockPrewarmWorker(worker => {
      worker.reply({
        mode: 'prewarm', width: 4, height: 4, sourceWidth: 4, sourceHeight: 4,
        rgba: oversized,
      });
    });
    startTrainingPhotoPrewarm({
      sceneKey: 'budget',
      photos: [{ registeredName: 'huge.jpg', width: 4, height: 4 }],
      dataset: { getSourceType: () => 'local', getOriginalImage: async name => buildFile(name) },
    });
    await vi.waitFor(() => expect(workers).toHaveLength(1));
    await Promise.resolve();
    expect(takePrewarmedPhoto('budget', 'huge.jpg', 4, 4, 4, 4)).toBeNull();
  });

  it('allows prepareTraining to consume prewarmed photos with zero disk read or worker spawn and clears leftovers', async () => {
    const prior = useReconstructionStore.getState();
    const hitPath = 'hit.jpg' as import('../../vfs/types').VfsPath;
    const mediaLayer: MediaLayer = {
      entries: new Map([
        [hitPath, {
          path: hitPath, registeredName: 'hit.jpg', orientation: 1,
          width: 4, height: 4, sourceKind: 'photo', registrationStatus: 'registered',
        }],
      ]),
      order: [hitPath],
      hasMasks: false,
      pendingVideos: [],
    };
    const camera = buildCamera({ width: 4, height: 4, params: [4, 4, 2, 2] });
    const scene = buildReconstruction({
      cameras: [camera],
      images: [buildImage({ name: 'hit.jpg', cameraId: camera.cameraId })],
      points3D: [buildPoint3D({ xyz: [0, 0, 3] })],
    });
    const loadedFiles = buildLoadedFiles({ imageFiles: [buildFile('hit.jpg')] });
    const prewarmRgba = new Uint8Array(4 * 4 * 4).fill(123);
    const workerSpy = installMockPrewarmWorker(worker => {
      worker.reply({
        mode: 'prewarm', width: 4, height: 4, sourceWidth: 4, sourceHeight: 4,
        rgba: prewarmRgba,
      });
    });
    startTrainingPhotoPrewarm({
      sceneKey: mediaLayer,
      photos: [
        { registeredName: 'hit.jpg', width: 4, height: 4 },
        { registeredName: 'unused.jpg', width: 4, height: 4 },
      ],
      dataset: { getSourceType: () => 'local', getOriginalImage: async name => buildFile(name) },
      maxImageSize: 1280,
    });
    await vi.waitFor(() => expect(workerSpy[0]?.requests.length).toBeGreaterThanOrEqual(1));
    // Give the second microtask a chance to store 'hit.jpg' and 'unused.jpg'.
    await new Promise(resolve => setTimeout(resolve, 10));

    // Replace Worker so any worker spawned by prepareTraining fails the test.
    const trainingWorkerCtor = vi.fn(() => { throw new Error('Should not spawn worker on prewarm hit'); });
    vi.stubGlobal('Worker', trainingWorkerCtor);
    useReconstructionStore.setState({
      reconstruction: scene,
      sourceType: 'local',
      loadedFiles,
      wasmReconstruction: null,
      mediaLayer,
    });
    try {
      const data = await prepareTraining(scene, new AbortController().signal, () => {}, 1280);
      expect(trainingWorkerCtor).not.toHaveBeenCalled();
      expect(data.views).toHaveLength(1);
      expect(data.views[0].width).toBe(4);
      expect(data.views[0].height).toBe(4);
      expect(data.views[0].rgba[0]).toBe(123);
      // Unused entries must be cleared by prepareTraining's finally block.
      expect(takePrewarmedPhoto(mediaLayer, 'unused.jpg', 4, 4, 4, 4)).toBeNull();
    } finally {
      useReconstructionStore.setState(prior, true);
    }
  });

  it('stopTrainingPhotoPrewarmWorkers terminates workers while preserving cached entries for hasPrewarmedPhoto/takePrewarmedPhoto', async () => {
    const sceneKey = { id: 'preserve' };
    const rgba = new Uint8Array(4 * 4 * 4).fill(77);
    let callCount = 0;
    const workers = installMockPrewarmWorker((worker) => {
      callCount++;
      if (callCount === 1) {
        worker.reply({ mode: 'prewarm', width: 4, height: 4, sourceWidth: 4, sourceHeight: 4, rgba });
      }
      // Leave second request hanging.
    });

    startTrainingPhotoPrewarm({
      sceneKey,
      photos: [
        { registeredName: 'done.jpg', width: 4, height: 4 },
        { registeredName: 'pending.jpg', width: 4, height: 4 },
      ],
      dataset: { getSourceType: () => 'local', getOriginalImage: async name => buildFile(name) },
      maxImageSize: 1280,
    });

    await vi.waitFor(() => expect(hasPrewarmedPhoto(sceneKey, 'done.jpg')).toBe(true));
    expect(hasPrewarmedPhoto({ id: 'other' }, 'done.jpg')).toBe(false);
    expect(hasPrewarmedPhoto(sceneKey, 'pending.jpg')).toBe(false);

    stopTrainingPhotoPrewarmWorkers();
    expect(workers.every(w => w.terminate.mock.calls.length === 1)).toBe(true);
    expect(hasPrewarmedPhoto(sceneKey, 'done.jpg')).toBe(true);
    expect(takePrewarmedPhoto(sceneKey, 'done.jpg', 4, 4, 4, 4)).toEqual(rgba);
    expect(hasPrewarmedPhoto(sceneKey, 'done.jpg')).toBe(false);
  });

  it('reuses entries added via putPrewarmedPhoto and skips re-decoding them when preserveExisting is true', async () => {
    const sceneKey = { id: 'sfm-chained' };
    const predecoded = new Uint8Array(4 * 4 * 4).fill(55);
    initTrainingPhotoPrewarmSession(sceneKey);
    const before = getTrainingPhotoPrewarmRemainingBytes(sceneKey);
    expect(before).toBeGreaterThan(predecoded.byteLength);
    expect(putPrewarmedPhoto(sceneKey, 'already.jpg', {
      width: 4, height: 4, sourceWidth: 8, sourceHeight: 8, rgba: predecoded,
    })).toBe(true);
    expect(getTrainingPhotoPrewarmRemainingBytes(sceneKey)).toBe(before - predecoded.byteLength);
    // Reject duplicate and wrong-scene puts.
    expect(putPrewarmedPhoto(sceneKey, 'already.jpg', {
      width: 4, height: 4, sourceWidth: 8, sourceHeight: 8, rgba: predecoded,
    })).toBe(false);
    expect(putPrewarmedPhoto({ id: 'other' }, 'x.jpg', {
      width: 4, height: 4, sourceWidth: 8, sourceHeight: 8, rgba: predecoded,
    })).toBe(false);
    // Reject oversized puts.
    expect(putPrewarmedPhoto(sceneKey, 'too-big.jpg', {
      width: 4, height: 4, sourceWidth: 8, sourceHeight: 8,
      rgba: new Uint8Array(getTrainingPhotoPrewarmRemainingBytes(sceneKey) + 4),
    })).toBe(false);

    const seen: string[] = [];
    installMockPrewarmWorker(worker => {
      worker.reply({
        mode: 'prewarm', width: 4, height: 4, sourceWidth: 8, sourceHeight: 8,
        rgba: new Uint8Array(64).fill(99),
      });
    });

    startTrainingPhotoPrewarm({
      sceneKey,
      photos: [
        { registeredName: 'already.jpg', width: 8, height: 8 },
        { registeredName: 'missing.jpg', width: 8, height: 8 },
      ],
      dataset: {
        getSourceType: () => 'local',
        getOriginalImage: async name => {
          seen.push(name);
          return buildFile(name);
        },
      },
      preserveExisting: true,
    });

    await vi.waitFor(() => expect(hasPrewarmedPhoto(sceneKey, 'missing.jpg')).toBe(true));
    expect(seen).toEqual(['missing.jpg']);
    expect(takePrewarmedPhoto(sceneKey, 'already.jpg', 4, 4, 8, 8)).toEqual(predecoded);
  });

  it('rebindTrainingPhotoPrewarmSceneKey preserves entries across immutable MediaLayer replacement', () => {
    const oldLayer = { id: 'media-v1' };
    const newLayer = { id: 'media-v2' };
    const otherLayer = { id: 'other' };
    const rgba = new Uint8Array(4 * 4 * 4).fill(88);
    initTrainingPhotoPrewarmSession(oldLayer);
    expect(putPrewarmedPhoto(oldLayer, 'a.jpg', {
      width: 4, height: 4, sourceWidth: 8, sourceHeight: 8, rgba,
    })).toBe(true);

    // Mismatched previous key must not hijack another scene's cache.
    rebindTrainingPhotoPrewarmSceneKey(otherLayer, newLayer);
    expect(hasPrewarmedPhoto(oldLayer, 'a.jpg')).toBe(true);
    expect(hasPrewarmedPhoto(newLayer, 'a.jpg')).toBe(false);

    rebindTrainingPhotoPrewarmSceneKey(oldLayer, newLayer);
    expect(hasPrewarmedPhoto(oldLayer, 'a.jpg')).toBe(false);
    expect(hasPrewarmedPhoto(newLayer, 'a.jpg')).toBe(true);
    expect(takePrewarmedPhoto(newLayer, 'a.jpg', 4, 4, 8, 8)).toEqual(rgba);
  });

  it('evicts incompatible entries and reclaims bytes in takePrewarmedPhotoEntry', () => {
    const sceneKey = { id: 'evict-incompatible' };
    const rgba = new Uint8Array(4 * 4 * 4).fill(33);
    initTrainingPhotoPrewarmSession(sceneKey);
    const fullRemaining = getTrainingPhotoPrewarmRemainingBytes(sceneKey);
    expect(putPrewarmedPhoto(sceneKey, 'small.jpg', {
      width: 4, height: 4, sourceWidth: 100, sourceHeight: 100, rgba,
    })).toBe(true);
    expect(getTrainingPhotoPrewarmRemainingBytes(sceneKey)).toBe(fullRemaining - rgba.byteLength);

    // Incompatible target dimensions (4x4 < 0.8 * 100x100) must evict and reclaim bytes.
    expect(takePrewarmedPhotoEntry(sceneKey, 'small.jpg', 100, 100, 10_000, 1280, 100, 100)).toBeNull();
    expect(hasPrewarmedPhoto(sceneKey, 'small.jpg')).toBe(false);
    expect(getTrainingPhotoPrewarmRemainingBytes(sceneKey)).toBe(fullRemaining);
  });

  it('atomically reserves and releases external prewarm budget', () => {
    const sceneKey = { id: 'reserve' };
    initTrainingPhotoPrewarmSession(sceneKey);
    const budget = getTrainingPhotoPrewarmRemainingBytes(sceneKey);
    expect(reserveTrainingPhotoPrewarmBytes(sceneKey, budget)).toBe(true);
    expect(getTrainingPhotoPrewarmRemainingBytes(sceneKey)).toBe(0);
    // Second reservation must fail while full budget is reserved.
    expect(reserveTrainingPhotoPrewarmBytes(sceneKey, 64)).toBe(false);
    releaseTrainingPhotoPrewarmBytes(sceneKey, budget);
    expect(getTrainingPhotoPrewarmRemainingBytes(sceneKey)).toBe(budget);
  });
});
