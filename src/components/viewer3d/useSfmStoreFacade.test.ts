import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerCameraDatasetSelector, type CameraDatasetCandidate } from '../../dataset/importers/selection';
import { DEFAULT_SFM_SETTINGS, computeDetectFingerprint } from '../../sfm/settings';
import type { SfmCommitResult, SfmProgress, SfmSecondaryModelPayload } from '../../sfm/types';
import { useNotificationStore, useReconstructionStore, useUIStore } from '../../store';
import type { MediaEntry, MediaLayer, SfmSessionLayer } from '../../store/sceneLayers';
import { buildFile, buildPoint3D, buildReconstruction } from '../../test/builders';
import { assertVfsPath } from '../../vfs/paths';
import type { SceneVfs, VfsPath } from '../../vfs/types';
import { useSfmStoreFacade } from './useSfmStoreFacade';

const mocks = vi.hoisted(() => ({
  runSfmReconstruction: vi.fn(),
  extendSfmReconstruction: vi.fn(),
  runKeystoneRefinement: vi.fn(),
  hydrateKeystoneDataset: vi.fn(),
  buildColmapFromWebSfm: vi.fn(),
  parseColmapFiles: vi.fn(),
  buildColmapReconstruction: vi.fn(),
  startTrainingPhotoPrewarm: vi.fn(),
  clearTrainingPhotoPrewarm: vi.fn(),
}));

vi.mock('../../sfm/reconstruct', () => ({
  runSfmReconstruction: mocks.runSfmReconstruction,
  extendSfmReconstruction: mocks.extendSfmReconstruction,
  commitSecondarySfmModel: mocks.buildColmapFromWebSfm,
}));

vi.mock('../../sfm/keystone', () => ({
  runKeystoneRefinement: mocks.runKeystoneRefinement,
  hydrateKeystoneDataset: mocks.hydrateKeystoneDataset,
}));

vi.mock('../../splat/training/photoPrewarm', () => ({
  startTrainingPhotoPrewarm: mocks.startTrainingPhotoPrewarm,
  clearTrainingPhotoPrewarm: mocks.clearTrainingPhotoPrewarm,
}));

vi.mock('../../sfm/commit', () => ({
  buildColmapFromWebSfm: mocks.buildColmapFromWebSfm,
}));

vi.mock('../../dataset/loading/fileDropzoneColmapParser', () => ({
  parseColmapFiles: mocks.parseColmapFiles,
}));

vi.mock('../../dataset/loading/fileDropzoneReconstruction', () => ({
  buildColmapReconstruction: mocks.buildColmapReconstruction,
}));

function makeMediaEntry(
  name: string,
  overrides: Partial<MediaEntry> = {},
): MediaEntry {
  const path = assertVfsPath(name);
  return {
    path,
    registeredName: name,
    orientation: 1,
    sourceKind: 'photo',
    registrationStatus: 'unposed',
    ...overrides,
  };
}

function makeMediaLayer(entries: MediaEntry[]): MediaLayer {
  const map = new Map<VfsPath, MediaEntry>();
  const order: VfsPath[] = [];
  for (const entry of entries) {
    map.set(entry.path, entry);
    order.push(entry.path);
  }
  return {
    entries: map,
    order,
    hasMasks: false,
    pendingVideos: [],
  };
}

function makeMockVfs(): SceneVfs {
  const overlay = {
    id: 'overlay',
    kind: 'overlay' as const,
    readonly: false,
    enumerable: true,
    opfsDirectoryName: 'test-opfs-dir',
    list: vi.fn(async () => []),
    stat: vi.fn(async () => null),
    readFile: vi.fn(async () => null),
    readRange: vi.fn(async () => null),
    openSeekableFile: vi.fn(async () => null),
    write: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    dispose: vi.fn(async () => {}),
  };
  return {
    provenance: { kind: 'dropped', sourceName: 'test' },
    overlay,
    layers: [],
    ensureWritableOverlay: vi.fn(async () => overlay),
    mountLayer: vi.fn(),
    unmountLayer: vi.fn(),
    list: vi.fn(async () => []),
    stat: vi.fn(async () => null),
    readFile: vi.fn(async () => null),
    readRange: vi.fn(async () => null),
    openSeekableFile: vi.fn(async () => null),
    dispose: vi.fn(async () => {}),
  } as unknown as SceneVfs;
}

function makeCommit(cameraCount = 2, pointCount = 42): SfmCommitResult {
  return {
    camerasFile: buildFile('cameras.bin'),
    imagesFile: buildFile('images.bin'),
    points3DFile: buildFile('points3D.bin'),
    registeredPaths: [assertVfsPath('a.jpg'), assertVfsPath('b.jpg')],
    unregisteredPaths: [],
    cameraCount,
    pointCount,
  };
}

function makeSessionLayer(overrides: Partial<SfmSessionLayer> = {}): SfmSessionLayer {
  return {
    opfsDirectoryName: 'test-opfs-dir',
    detectSettingsFingerprint: computeDetectFingerprint(DEFAULT_SFM_SETTINGS),
    settings: DEFAULT_SFM_SETTINGS,
    uuidToPath: new Map([
      ['u1', assertVfsPath('a.jpg')],
      ['u2', assertVfsPath('b.jpg')],
    ]),
    pathToUuid: new Map([
      [assertVfsPath('a.jpg'), 'u1'],
      [assertVfsPath('b.jpg'), 'u2'],
    ]),
    baseSnapshot: { cameras: [], points: {}, summary: null, calibration: null },
    secondaryModels: [],
    extendable: true,
    ...overrides,
  };
}

function resetStores() {
  useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
  useUIStore.setState(useUIStore.getInitialState(), true);
  useNotificationStore.getState().clearAll();
}

beforeEach(() => {
  vi.clearAllMocks();
  resetStores();
  registerCameraDatasetSelector(null);

  const builtRec = buildReconstruction({ points3D: [buildPoint3D()] });
  mocks.parseColmapFiles.mockImplementation(async ({ addNotification }) => {
    addNotification?.('info', 'Loaded 42 points', 5000);
    return {
      cameras: builtRec.cameras,
      images: builtRec.images,
      points3D: builtRec.points3D,
      wasmWrapper: null,
      usedWasmPath: false,
    };
  });
  mocks.buildColmapReconstruction.mockResolvedValue({
    reconstruction: builtRec,
    pointCount: 42,
  });
});

afterEach(() => {
  cleanup();
  registerCameraDatasetSelector(null);
  resetStores();
});

describe('useSfmStoreFacade', () => {
  it('computes availability, unregisteredCount, and isImportedSparseModel', () => {
    const { result } = renderHook(useSfmStoreFacade);
    expect(result.current.available).toBe(false);
    expect(result.current.activePhotoCount).toBe(0);
    expect(result.current.hasSparseModel).toBe(false);
    expect(result.current.isImportedSparseModel).toBe(false);

    act(() => {
      useReconstructionStore.setState({
        mediaLayer: makeMediaLayer([
          makeMediaEntry('a.jpg', { registrationStatus: 'registered' }),
        ]),
      });
    });
    expect(result.current.available).toBe(false);
    expect(result.current.activePhotoCount).toBe(1);

    act(() => {
      useReconstructionStore.setState({
        mediaLayer: makeMediaLayer([
          makeMediaEntry('a.jpg', { registrationStatus: 'registered' }),
          makeMediaEntry('b.jpg', { registrationStatus: 'unposed' }),
          makeMediaEntry('c.jpg', { registrationStatus: 'unregistered' }),
          makeMediaEntry('d.jpg', { registrationStatus: 'unposed', deleted: true }),
        ]),
        reconstructionOrigin: 'imported',
      });
    });
    expect(result.current.available).toBe(true);
    expect(result.current.activePhotoCount).toBe(3);
    expect(result.current.unregisteredCount).toBe(2);
    expect(result.current.hasSparseModel).toBe(true);
    expect(result.current.isImportedSparseModel).toBe(true);

    act(() => {
      useUIStore.setState({ embedMode: true });
    });
    expect(result.current.available).toBe(false);
  });

  it('runs fresh SfM, filters duplicate point count toast, and commits scene', async () => {
    const vfs = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs,
      mediaLayer: makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]),
      loadedFiles: { imageFiles: new Map(), hasMasks: false, splatFile: buildFile('old.ply') },
    });

    const commit = makeCommit(2, 1234);
    const sessionLayer = makeSessionLayer();
    const seenProgress: SfmProgress[] = [];
    mocks.runSfmReconstruction.mockImplementation(async (opts) => {
      const p: SfmProgress = { stage: 'detecting', label: 'Detecting features', completed: 1, total: 2 };
      opts.onProgress?.(p);
      seenProgress.push(p);
      return {
        commit,
        sessionLayer,
        secondaryModels: [],
        secondaryModelPayloads: [],
        bakedCopies: [],
        preparedPhotos: [],
        rawKeypointsByUuid: new Map(),
      };
    });

    const { result } = renderHook(useSfmStoreFacade);
    // Requesting 'extend' without a session cleanly falls back to 'fresh'.
    const { getActiveGpuJob } = await import('../../utils/gpuJobLock');
    let runOk = false;
    await act(async () => {
      runOk = await result.current.run(DEFAULT_SFM_SETTINGS, 'extend');
      // GPU lock must already be released when run() resolves with true.
      expect(getActiveGpuJob()).toBeNull();
    });

    expect(runOk).toBe(true);
    expect(mocks.runSfmReconstruction).toHaveBeenCalledTimes(1);
    expect(mocks.extendSfmReconstruction).not.toHaveBeenCalled();
    expect(seenProgress).toHaveLength(1);
    expect(result.current.job).toBeNull();
    expect(useReconstructionStore.getState().reconstructionOrigin).toBe('websfm');
    expect(useReconstructionStore.getState().sfmSessionLayer).toEqual({
      ...sessionLayer,
      activeComponentIndex: 1,
      activeOutputPrefix: 'sfm/sparse',
    });

    const notices = useNotificationStore.getState().notifications;
    expect(notices.some((n) => n.message === 'Loaded 42 points')).toBe(false);
    expect(notices.some((n) => n.type === 'info' && n.message === 'SfM complete · 2/2 cameras · 1,234 points')).toBe(true);
    expect(notices.some((n) => n.type === 'warning' && n.message.includes('Previous splat was cleared'))).toBe(true);
  });

  it('calls extendSfmReconstruction when extending an existing session', async () => {
    const vfs = makeMockVfs();
    const baseSession = makeSessionLayer();
    useReconstructionStore.setState({
      sceneVfs: vfs,
      mediaLayer: makeMediaLayer([
        makeMediaEntry('a.jpg', { registrationStatus: 'registered' }),
        makeMediaEntry('b.jpg', { registrationStatus: 'registered' }),
        makeMediaEntry('c.jpg', { registrationStatus: 'unposed' }),
      ]),
      sfmSessionLayer: baseSession,
    });

    mocks.extendSfmReconstruction.mockResolvedValue({
      commit: makeCommit(3, 500),
      sessionLayer: makeSessionLayer(),
      secondaryModels: [],
      secondaryModelPayloads: [],
      bakedCopies: [],
      preparedPhotos: [],
      rawKeypointsByUuid: new Map(),
    });

    const { result } = renderHook(useSfmStoreFacade);
    await act(async () => {
      await result.current.run(DEFAULT_SFM_SETTINGS, 'extend');
    });

    expect(mocks.extendSfmReconstruction).toHaveBeenCalledWith(
      expect.objectContaining({ baseSession }),
    );
    expect(mocks.runSfmReconstruction).not.toHaveBeenCalled();
    expect(result.current.job).toBeNull();
  });

  it('cancels an active run and disposes wasmWrapper if aborted during parse', async () => {
    const vfs = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs,
      mediaLayer: makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]),
    });

    let capturedSignal!: AbortSignal;
    const deferredRun = Promise.withResolvers<unknown>();
    mocks.runSfmReconstruction.mockImplementation(async (opts) => {
      capturedSignal = opts.signal;
      return deferredRun.promise;
    });

    const { result } = renderHook(useSfmStoreFacade);
    let runPromise!: Promise<boolean>;
    act(() => {
      runPromise = result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
    });
    expect(result.current.job?.status).toBe('running');
    await vi.waitFor(() => {
      expect(mocks.runSfmReconstruction).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      deferredRun.resolve({
        commit: makeCommit(2, 10),
        sessionLayer: makeSessionLayer(),
        secondaryModels: [],
        secondaryModelPayloads: [],
        bakedCopies: [],
        preparedPhotos: [],
        rawKeypointsByUuid: new Map(),
      });
      result.current.cancel();
      await runPromise;
    });

    expect(capturedSignal.aborted).toBe(true);
    expect(result.current.job).toBeNull();
    expect(useReconstructionStore.getState().reconstructionOrigin).toBeNull();
  });

  it('disposes wasmWrapper when aborted during COLMAP parsing', async () => {
    const vfs = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs,
      mediaLayer: makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]),
    });

    const dispose = vi.fn();
    const parseDeferred = Promise.withResolvers<unknown>();
    mocks.runSfmReconstruction.mockResolvedValue({
      commit: makeCommit(2, 10),
      sessionLayer: makeSessionLayer(),
      secondaryModels: [],
      secondaryModelPayloads: [],
      bakedCopies: [],
      preparedPhotos: [],
      rawKeypointsByUuid: new Map(),
    });
    mocks.parseColmapFiles.mockImplementation(async () => parseDeferred.promise);

    const { result } = renderHook(useSfmStoreFacade);
    let runPromise!: Promise<boolean>;
    act(() => {
      runPromise = result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
    });
    await vi.waitFor(() => {
      expect(mocks.parseColmapFiles).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      result.current.cancel();
      parseDeferred.resolve({
        cameras: new Map(),
        images: new Map(),
        wasmWrapper: { dispose },
        usedWasmPath: true,
      });
      await runPromise;
    });

    expect(dispose).toHaveBeenCalledTimes(1);
    expect(useReconstructionStore.getState().reconstructionOrigin).toBeNull();
  });

  it('sets failed job state when reconstruction throws', async () => {
    useReconstructionStore.setState({
      sceneVfs: makeMockVfs(),
      mediaLayer: makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]),
    });
    mocks.runSfmReconstruction.mockRejectedValue(new Error('Insufficient matches'));

    const { result } = renderHook(useSfmStoreFacade);
    let ok = true;
    await act(async () => {
      ok = await result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
    });

    expect(ok).toBe(false);
    expect(result.current.job).toEqual({
      status: 'failed',
      message: 'Insufficient matches',
    });
  });

  it('switches to a secondary disconnected component via requestCameraDatasetSelection', async () => {
    const vfs = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs,
      mediaLayer: makeMediaLayer([
        makeMediaEntry('a.jpg'),
        makeMediaEntry('b.jpg'),
        makeMediaEntry('c.jpg'),
        makeMediaEntry('d.jpg'),
      ]),
    });

    const secondaryPayload: SfmSecondaryModelPayload = {
      summary: {
        index: 0,
        cameraCount: 2,
        pointCount: 88,
        imagePaths: [assertVfsPath('c.jpg'), assertVfsPath('d.jpg')],
      },
      solvedCameras: [],
      solvedPoints: [],
    };
    mocks.runSfmReconstruction.mockResolvedValue({
      commit: makeCommit(2, 120),
      sessionLayer: makeSessionLayer({ secondaryModels: [secondaryPayload.summary] }),
      secondaryModels: [secondaryPayload.summary],
      secondaryModelPayloads: [secondaryPayload],
      bakedCopies: [],
      preparedPhotos: [],
      rawKeypointsByUuid: new Map(),
    });
    mocks.buildColmapFromWebSfm.mockResolvedValue(makeCommit(2, 88));

    const { getActiveGpuJob } = await import('../../utils/gpuJobLock');
    let seenCandidates: readonly CameraDatasetCandidate[] = [];
    registerCameraDatasetSelector(async (candidates) => {
      // Must NOT hold the GPU lock while waiting for the user modal.
      expect(getActiveGpuJob()).toBeNull();
      seenCandidates = candidates;
      return candidates[1] ?? null;
    });

    const { result } = renderHook(useSfmStoreFacade);
    await act(async () => {
      await result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
    });

    expect(useNotificationStore.getState().notifications.some(
      (n) => n.message.includes('additional disconnected component'),
    )).toBe(true);

    await act(async () => {
      await result.current.switchSecondaryModel();
    });

    expect(seenCandidates).toHaveLength(2);
    expect(seenCandidates[0].label).toContain('Component 1 (primary)');
    expect(seenCandidates[1].label).toContain('Component 2');
    expect(mocks.buildColmapFromWebSfm).toHaveBeenCalledTimes(1);
    expect(useReconstructionStore.getState().sfmSessionLayer?.extendable).toBe(false);
    expect(useNotificationStore.getState().notifications.some(
      (n) => n.message === 'Switched to Component 2 · 2/4 cameras · 88 points',
    )).toBe(true);
  });

  it('releases gpuJobLock after switchSecondaryModel completes or fails', async () => {
    const vfs = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs,
      mediaLayer: makeMediaLayer([
        makeMediaEntry('a.jpg'),
        makeMediaEntry('b.jpg'),
        makeMediaEntry('c.jpg'),
        makeMediaEntry('d.jpg'),
      ]),
    });

    const secondaryPayload: SfmSecondaryModelPayload = {
      summary: {
        index: 0,
        cameraCount: 2,
        pointCount: 88,
        imagePaths: [assertVfsPath('c.jpg'), assertVfsPath('d.jpg')],
      },
      solvedCameras: [],
      solvedPoints: [],
    };
    mocks.runSfmReconstruction.mockResolvedValue({
      commit: makeCommit(2, 120),
      sessionLayer: makeSessionLayer({ secondaryModels: [secondaryPayload.summary] }),
      secondaryModels: [secondaryPayload.summary],
      secondaryModelPayloads: [secondaryPayload],
      bakedCopies: [],
      preparedPhotos: [],
      rawKeypointsByUuid: new Map(),
    });
    mocks.buildColmapFromWebSfm.mockRejectedValueOnce(new Error('Disk full'));

    registerCameraDatasetSelector(async (candidates) => candidates[1] ?? null);

    const { result } = renderHook(useSfmStoreFacade);
    await act(async () => {
      await result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
    });

    await act(async () => {
      await result.current.switchSecondaryModel();
    });

    const { getActiveGpuJob } = await import('../../utils/gpuJobLock');
    expect(getActiveGpuJob()).toBeNull();
    expect(result.current.job).toEqual({
      status: 'failed',
      message: 'Disk full',
    });
  });

  it('aborts active run on external sceneVfs change', async () => {
    const vfs1 = makeMockVfs();
    const vfs2 = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs1,
      mediaLayer: makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]),
    });

    let signal!: AbortSignal;
    const deferred = Promise.withResolvers<unknown>();
    mocks.runSfmReconstruction.mockImplementation(async (opts) => {
      signal = opts.signal;
      return deferred.promise;
    });

    const { result } = renderHook(useSfmStoreFacade);
    let promise!: Promise<boolean>;
    act(() => {
      promise = result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
    });
    await vi.waitFor(() => {
      expect(mocks.runSfmReconstruction).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      useReconstructionStore.setState({ sceneVfs: vfs2 });
      deferred.resolve({
        commit: makeCommit(2, 10),
        sessionLayer: makeSessionLayer(),
        secondaryModels: [],
        secondaryModelPayloads: [],
        bakedCopies: [],
        preparedPhotos: [],
        rawKeypointsByUuid: new Map(),
      });
      await promise;
    });

    expect(signal.aborted).toBe(true);
    expect(result.current.job).toBeNull();
  });

  it('clears failed job state on external sceneVfs change', async () => {
    const vfs1 = makeMockVfs();
    const vfs2 = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs1,
      mediaLayer: makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]),
    });
    mocks.runSfmReconstruction.mockRejectedValue(new Error('Insufficient matches'));

    const { result } = renderHook(useSfmStoreFacade);
    await act(async () => {
      await result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
    });
    expect(result.current.job).toEqual({
      status: 'failed',
      message: 'Insufficient matches',
    });

    act(() => {
      useReconstructionStore.setState({ sceneVfs: vfs2 });
    });
    expect(result.current.job).toBeNull();
  });

  it('clears stale completion notification on external sceneVfs change', async () => {
    const vfs1 = makeMockVfs();
    const vfs2 = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs1,
      mediaLayer: makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]),
    });
    mocks.runSfmReconstruction.mockResolvedValue({
      commit: makeCommit(2, 1234),
      sessionLayer: makeSessionLayer(),
      secondaryModels: [],
      secondaryModelPayloads: [],
      bakedCopies: [],
      preparedPhotos: [],
      rawKeypointsByUuid: new Map(),
    });

    const { result } = renderHook(useSfmStoreFacade);
    await act(async () => {
      await result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
    });
    expect(
      useNotificationStore.getState().notifications.some(
        (n) => n.type === 'info' && n.message === 'SfM complete · 2/2 cameras · 1,234 points',
      ),
    ).toBe(true);

    act(() => {
      useReconstructionStore.setState({ sceneVfs: vfs2 });
    });
    expect(
      useNotificationStore.getState().notifications.some(
        (n) => n.message.startsWith('SfM complete ·'),
      ),
    ).toBe(false);
    expect(result.current.job).toBeNull();
  });

  it('releases gpuJobLock if unmounted while a run is active', async () => {
    const { getActiveGpuJob } = await import('../../utils/gpuJobLock');
    const vfs = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs,
      mediaLayer: makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]),
    });

    const deferred = Promise.withResolvers<unknown>();
    mocks.runSfmReconstruction.mockImplementation(async () => deferred.promise);

    const { result, unmount } = renderHook(useSfmStoreFacade);
    act(() => {
      void result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
    });
    expect(getActiveGpuJob()).toBe('sfm');

    unmount();
    expect(getActiveGpuJob()).toBeNull();
    deferred.resolve(undefined);
  });

  it('starts training photo pre-warm once on reconstructing when chainTraining is true and leaves it intact on success', async () => {
    const vfs = makeMockVfs();
    const mediaLayer = makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]);
    useReconstructionStore.setState({ sceneVfs: vfs, mediaLayer });

    mocks.runSfmReconstruction.mockImplementation(async (opts) => {
      opts.onProgress?.({ stage: 'reconstructing', label: 'Solving', completed: 1, total: 2 });
      opts.onProgress?.({ stage: 'reconstructing', label: 'Solving', completed: 2, total: 2 });
      await Promise.resolve();
      return {
        commit: makeCommit(2, 50),
        sessionLayer: makeSessionLayer(),
        secondaryModels: [],
        secondaryModelPayloads: [],
        bakedCopies: [],
        preparedPhotos: [],
        rawKeypointsByUuid: new Map(),
      };
    });

    const { result } = renderHook(useSfmStoreFacade);
    await act(async () => {
      const ok = await result.current.run(DEFAULT_SFM_SETTINGS, 'fresh', { chainTraining: true });
      expect(ok).toBe(true);
    });

    await vi.waitFor(() => {
      expect(mocks.startTrainingPhotoPrewarm).toHaveBeenCalledTimes(1);
    });
    expect(mocks.clearTrainingPhotoPrewarm).not.toHaveBeenCalled();
  });

  it('clears training photo pre-warm when a chained run fails after pre-warm started', async () => {
    const vfs = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs,
      mediaLayer: makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]),
    });

    mocks.runSfmReconstruction.mockImplementation(async (opts) => {
      opts.onProgress?.({ stage: 'reconstructing', label: 'Solving', completed: 1, total: 2 });
      await new Promise((resolve) => setTimeout(resolve, 10));
      throw new Error('BA diverged');
    });

    const { result } = renderHook(useSfmStoreFacade);
    await act(async () => {
      const ok = await result.current.run(DEFAULT_SFM_SETTINGS, 'fresh', { chainTraining: true });
      expect(ok).toBe(false);
    });

    await vi.waitFor(() => {
      expect(mocks.clearTrainingPhotoPrewarm).toHaveBeenCalledTimes(1);
    });
  });

  it('reads photos through dataset after on-demand sceneVfs initialization', async () => {
    const photo1 = buildFile('00000.png', 'png-1');
    const photo2 = buildFile('00001.png', 'png-2');
    const initialLoadedFiles = {
      imageFiles: new Map([
        ['train/00000.png', photo1],
        ['train/00001.png', photo2],
      ]),
      hasMasks: false,
    };
    useReconstructionStore.setState({
      sceneVfs: null,
      sourceType: 'local',
      droppedFiles: initialLoadedFiles.imageFiles,
      loadedFiles: initialLoadedFiles,
      mediaLayer: makeMediaLayer([
        makeMediaEntry('train/00000.png'),
        makeMediaEntry('train/00001.png'),
      ]),
    });

    let readBeforeReplace: File | null = null;
    let capturedDataset: import('../../dataset').DatasetManager | null = null;
    let initializedVfs: SceneVfs | null = null;
    mocks.runSfmReconstruction.mockImplementation(async (opts) => {
      initializedVfs = useReconstructionStore.getState().sceneVfs;
      expect(initializedVfs).not.toBeNull();
      capturedDataset = opts.dataset;
      readBeforeReplace = await opts.dataset.getOriginalImage('train/00000.png');
      return {
        commit: makeCommit(2, 12),
        sessionLayer: makeSessionLayer(),
        secondaryModels: [],
        secondaryModelPayloads: [],
        bakedCopies: [],
        preparedPhotos: [],
        rawKeypointsByUuid: new Map(),
      };
    });

    const { result } = renderHook(useSfmStoreFacade);
    await act(async () => {
      const ok = await result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
      expect(ok).toBe(true);
    });

    expect(readBeforeReplace).toBe(photo1);
    expect(capturedDataset).not.toBeNull();

    const baseGeneration = useReconstructionStore.getState().sceneGeneration;
    act(() => {
      useReconstructionStore.setState({ sceneVfs: makeMockVfs() });
    });
    expect(await capturedDataset!.getOriginalImage('train/00000.png')).toBeNull();

    act(() => {
      useReconstructionStore.setState({
        sceneVfs: initializedVfs,
        sceneGeneration: baseGeneration + 1,
      });
    });
    expect(await capturedDataset!.getOriginalImage('train/00000.png')).toBeNull();

    act(() => {
      useReconstructionStore.setState({
        sceneVfs: initializedVfs,
        sceneGeneration: baseGeneration,
        loadedFiles: {
          imageFiles: new Map(),
          hasMasks: false,
        },
      });
    });
    expect(await capturedDataset!.getOriginalImage('train/00000.png')).toBeNull();
  });

  it('bypasses parseColmapFiles when commit.directModel is provided', async () => {
    const vfs = makeMockVfs();
    useReconstructionStore.setState({
      sceneVfs: vfs,
      mediaLayer: makeMediaLayer([makeMediaEntry('a.jpg'), makeMediaEntry('b.jpg')]),
    });

    const builtRec = buildReconstruction({ points3D: [buildPoint3D()] });
    mocks.runSfmReconstruction.mockResolvedValue({
      commit: {
        ...makeCommit(2, 1),
        directModel: {
          cameras: builtRec.cameras,
          images: builtRec.images,
          points3D: builtRec.points3D,
        },
      },
      sessionLayer: makeSessionLayer(),
      secondaryModels: [],
      secondaryModelPayloads: [],
      bakedCopies: [],
      preparedPhotos: [],
      rawKeypointsByUuid: new Map(),
    });

    const { result } = renderHook(useSfmStoreFacade);
    await act(async () => {
      const ok = await result.current.run(DEFAULT_SFM_SETTINGS, 'fresh');
      expect(ok).toBe(true);
    });

    expect(mocks.parseColmapFiles).not.toHaveBeenCalled();
    expect(mocks.buildColmapReconstruction).toHaveBeenCalledWith(
      expect.objectContaining({
        parseResult: expect.objectContaining({
          cameras: builtRec.cameras,
          images: builtRec.images,
          points3D: builtRec.points3D,
          wasmWrapper: null,
          usedWasmPath: false,
        }),
      }),
    );
  });
});
