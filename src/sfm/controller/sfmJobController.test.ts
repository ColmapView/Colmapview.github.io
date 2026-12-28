import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaLayer } from '../../store/core/sceneLayers';
import { CameraModelId, type Point2D, type Reconstruction } from '../../types/colmap';
import { getActiveGpuJob, releaseGpuJob, acquireGpuJob } from '../../utils/gpuJobLock';
import type { SceneVfs, VfsPath, WritableVfsOverlay } from '../../vfs/types';
import { SfmJobController, type SfmJob, type SfmJobControllerHost, type SfmLastTiming } from './sfmJobController';

const mockHydrateKeystoneDataset = vi.hoisted(() =>
  vi.fn<typeof import('../keystone').hydrateKeystoneDataset>(),
);
const mockRunKeystoneRefinement = vi.hoisted(() =>
  vi.fn<typeof import('../keystone').runKeystoneRefinement>(),
);
const mockBuildColmapFromWebSfm = vi.hoisted(() =>
  vi.fn<typeof import('../commit').buildColmapFromWebSfm>(),
);

vi.mock('../keystone', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../keystone')>();
  return {
    ...actual,
    hydrateKeystoneDataset: mockHydrateKeystoneDataset,
    runKeystoneRefinement: mockRunKeystoneRefinement,
  };
});

vi.mock('../commit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../commit')>();
  return {
    ...actual,
    buildColmapFromWebSfm: mockBuildColmapFromWebSfm,
  };
});

function makeReconstruction(): Reconstruction {
  return {
    cameras: new Map([
      [1, { cameraId: 1, modelId: CameraModelId.PINHOLE, width: 1000, height: 800, params: [800, 800, 500, 400] }],
    ]),
    images: new Map([
      [1, { imageId: 1, qvec: [1, 0, 0, 0], tvec: [0, 0, 0], cameraId: 1, name: 'a.jpg', points2D: [] }],
      [2, { imageId: 2, qvec: [1, 0, 0, 0], tvec: [1, 0, 0], cameraId: 1, name: 'b.jpg', points2D: [] }],
    ]),
    points3D: new Map(),
    imageStats: new Map(),
    connectedImagesIndex: new Map(),
    globalStats: {
      minError: 0,
      maxError: 0,
      avgError: 0,
      minTrackLength: 0,
      maxTrackLength: 0,
      avgTrackLength: 0,
      totalObservations: 0,
      totalPoints: 0,
    },
    imageToPoint3DIds: new Map(),
  };
}

function makeMediaLayer(): MediaLayer {
  const pathA = 'images/a.jpg' as VfsPath;
  const pathB = 'images/b.jpg' as VfsPath;
  return {
    order: [pathA, pathB],
    entries: new Map([
      [
        pathA,
        {
          path: pathA,
          registeredName: 'a.jpg',
          kind: 'image',
          width: 1000,
          height: 800,
          deleted: false,
        },
      ],
      [
        pathB,
        {
          path: pathB,
          registeredName: 'b.jpg',
          kind: 'image',
          width: 1000,
          height: 800,
          deleted: false,
        },
      ],
    ]),
  } as unknown as MediaLayer;
}

function makeFakeVfs(): SceneVfs {
  const overlay = {
    opfsDirectoryName: 'test-keystone',
  } as unknown as WritableVfsOverlay;
  return {
    overlay,
    ensureWritableOverlay: vi.fn(async () => overlay),
  } as unknown as SceneVfs;
}

function makeHost(wasmReconstruction: unknown) {
  const notifications: Array<{ type: 'info' | 'warning'; message: string }> = [];
  const jobs: Array<SfmJob | null> = [];
  const timings: Array<SfmLastTiming | null> = [];
  const reconstruction = makeReconstruction();
  const mediaLayer = makeMediaLayer();
  const vfs = makeFakeVfs();
  const host: SfmJobControllerHost = {
    getState: () => ({
      reconstruction,
      wasmReconstruction,
      loadedFiles: null,
      mediaLayer,
      sfmSessionLayer: null,
      sceneVfs: vfs,
    }),
    isSceneReplacementPending: () => false,
    ensureSceneVfs: vi.fn(async () => vfs),
    commitParsedColmap: vi.fn(async () => true),
    addNotification: vi.fn((type, message) => {
      notifications.push({ type, message });
      return `n-${notifications.length}`;
    }),
    removeNotification: vi.fn(),
    setJob: vi.fn((job) => {
      jobs.push(job);
    }),
    onTimingComplete: vi.fn((timing) => {
      timings.push(timing);
    }),
  };
  return { host, notifications, jobs, timings, reconstruction };
}

function makeOkKeystoneResult() {
  return {
    status: 'ok' as const,
    cameras: [
      {
        uuid: 'a.jpg',
        R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const,
        t: [0, 0, 0] as const,
        K: { fx: 800, fy: 800, cx: 499.5, cy: 399.5 },
      },
      {
        uuid: 'b.jpg',
        R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const,
        t: [1, 0, 0] as const,
        K: { fx: 800, fy: 800, cx: 499.5, cy: 399.5 },
      },
    ],
    points: {
      pos: new Float64Array([0, 0, 5]),
      col: new Uint8Array([100, 120, 140]),
      colorMask: new Uint8Array([1]),
      errors: new Float32Array([0.1]),
      viewUuids: ['a.jpg', 'b.jpg'],
      vcount: new Uint32Array([2]),
      vcam: new Uint32Array([0, 1]),
      vkp: new Uint32Array([0, 0]),
      vx: new Float32Array([499.5, 659.5]),
      vy: new Float32Array([399.5, 399.5]),
    },
    report: {
      roundsCompleted: 1,
      initialRegistered: 2,
      finalRegistered: 2,
      initialPoints: 1,
      finalPoints: 1,
      meanReprojErrorPx: 0.1,
      rolledBack: false,
      elapsedMs: 1,
    },
  };
}

describe('SfmJobController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Ensure GPU lock is free before each test.
    expect(getActiveGpuJob()).toBeNull();
    mockBuildColmapFromWebSfm.mockResolvedValue({
      camerasFile: new File([], 'cameras.bin'),
      imagesFile: new File([], 'images.bin'),
      points3DFile: new File([], 'points3D.bin'),
      registeredPaths: ['images/a.jpg' as VfsPath, 'images/b.jpg' as VfsPath],
      unregisteredPaths: [],
      cameraCount: 2,
      pointCount: 1,
    });
  });

  afterEach(() => {
    expect(getActiveGpuJob()).toBeNull();
  });

  it('passes worker-backed ReconstructionSnapshot exposing .observations() to hydrateKeystoneDataset and acquires GPU lock with kind "keystone"', async () => {
    const workerSnapshot = {
      observations: vi.fn(async (_imageIds: number[]): Promise<Map<number, Point2D[]>> => new Map()),
    };

    let observedLockKind: ReturnType<typeof getActiveGpuJob> = null;
    mockHydrateKeystoneDataset.mockImplementationOnce(async (params) => ({
      cameras: params.reconstruction.cameras,
      images: params.reconstruction.images,
      points3D: new Map(),
    }));
    mockRunKeystoneRefinement.mockImplementationOnce(async () => {
      observedLockKind = getActiveGpuJob();
      return makeOkKeystoneResult();
    });

    const { host, jobs, notifications, timings } = makeHost(workerSnapshot);
    const controller = new SfmJobController(host);

    const ok = await controller.runKeystone({ hasSparseModel: true, loading: false });
    expect(ok).toBe(true);
    expect(observedLockKind).toBe('keystone');
    expect(getActiveGpuJob()).toBeNull();
    expect(mockHydrateKeystoneDataset).toHaveBeenCalledTimes(1);
    expect(mockHydrateKeystoneDataset.mock.calls[0][0].wasmReconstruction).toBe(workerSnapshot);
    const runningJob = jobs.find((job) => job?.status === 'running');
    expect(runningJob?.status === 'running' && typeof runningJob.startedAt).toBe('number');
    expect(timings).toHaveLength(1);
    expect(timings[0]).toMatchObject({ operation: 'refine' });
    expect(timings[0]!.totalMs).toBeGreaterThanOrEqual(0);
    expect(notifications.at(-1)?.message).toMatch(/^Keystone refined 2 cameras · 1 points \(0\.10px mean reproj\) · \d+\.\ds$/);

    // Ensure lock conflict reports keystone cleanly when occupied by another job.
    const externalToken = acquireGpuJob('sfm');
    try {
      const blocked = await controller.runKeystone({ hasSparseModel: true, loading: false });
      expect(blocked).toBe(false);
    } finally {
      releaseGpuJob(externalToken);
    }
    controller.dispose();
  });

  it('rapid cancel() + restart waits for cleanup instead of failing with "Another GPU job is already running"', async () => {
    let releaseRun1!: () => void;
    const run1CleanupGate = new Promise<void>((resolve) => {
      releaseRun1 = resolve;
    });
    let run1Started!: () => void;
    const run1StartedPromise = new Promise<void>((resolve) => {
      run1Started = resolve;
    });

    mockHydrateKeystoneDataset.mockImplementation(async (params) => ({
      cameras: params.reconstruction.cameras,
      images: params.reconstruction.images,
      points3D: new Map(),
    }));

    let callNum = 0;
    mockRunKeystoneRefinement.mockImplementation(async (input) => {
      callNum += 1;
      if (callNum === 1) {
        run1Started();
        await run1CleanupGate;
        expect(input.signal?.aborted).toBe(true);
        return {
          status: 'aborted' as const,
          cameras: [],
          points: makeOkKeystoneResult().points,
          report: { ...makeOkKeystoneResult().report, finalPoints: 0, finalRegistered: 0 },
        };
      }
      expect(getActiveGpuJob()).toBe('keystone');
      return makeOkKeystoneResult();
    });

    const { host, notifications } = makeHost(null);
    const controller = new SfmJobController(host);

    const run1 = controller.runKeystone({ hasSparseModel: true, loading: false });
    await run1StartedPromise;
    expect(getActiveGpuJob()).toBe('keystone');

    // Cancel synchronously (GPU lock is still held while run1 awaits cleanup).
    controller.cancel();

    // Immediately restart before run1's finally releases the GPU lock.
    const run2 = controller.runKeystone({ hasSparseModel: true, loading: false });

    // Give run2 a chance to hit awaitPendingCleanup().
    await new Promise((r) => setTimeout(r, 10));
    expect(notifications.some((n) => n.message.includes('Another GPU job is already running'))).toBe(false);

    // Let run1 exit its finally block and release the lock.
    releaseRun1();

    expect(await run1).toBe(false);
    expect(await run2).toBe(true);
    expect(callNum).toBe(2);
    expect(notifications.some((n) => n.message.includes('Another GPU job is already running'))).toBe(false);
    expect(getActiveGpuJob()).toBeNull();
    controller.dispose();
  });
});
