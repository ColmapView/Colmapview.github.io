import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneVfs, SourceProvenance, VfsPath } from '../../vfs/types';
import type { SfmCommitResult } from '../../sfm/types';
import type { ReconstructionSource } from '../../reconstruction/reconstructionService';
import { buildImage, buildLoadedFiles, buildReconstruction } from '../../test/builders';
import { useReconstructionStore, isTrainedSplatFile } from './reconstructionStore';
import { useTransformStore } from './transformStore';
import { useDeletionStore } from './deletionStore';
import { usePointCloudStore } from './pointCloudStore';
import { getActiveZipImageIndex, setActiveZipArchive } from '../../archive/zipArchiveState';
import { buildArchiveReader } from '../../test/builders';
import { confirmReload, hasUnsavedReloadState } from '../actions/sessionActions';
import type { MediaEntry, MediaLayer, SfmSessionLayer } from '../core/sceneLayers';
import type { SplatFileSource } from '../../types/colmap';
import type { PublishedViewerState } from '../../config/publishedViewerState';
import { createIdentityEuler } from '../../utils/sim3dTransforms';

const p = (value: string) => value as VfsPath;

function makeMockSceneVfs(overrides: Partial<SceneVfs> = {}): { vfs: SceneVfs; dispose: ReturnType<typeof vi.fn<() => Promise<void>>> } {
  const dispose = vi.fn(async () => {});
  const provenance: SourceProvenance = overrides.provenance ?? {
    kind: 'dropped',
    sourceName: 'test-scene',
  };
  const overlay = {
      id: 'overlay',
      kind: 'overlay' as const,
      readonly: false as const,
      enumerable: true,
      opfsDirectoryName: null,
      list: async () => [],
      stat: async () => null,
      readFile: async () => null,
      readRange: async () => null,
      openSeekableFile: async () => null,
      write: async (path: VfsPath) => ({ path, size: 0, kind: 'file' as const }),
      remove: async () => {},
      removePrefix: async () => {},
      dispose: async () => {},
  };
  const vfs: SceneVfs = {
    overlay,
    provenance,
    mounts: [],
    ensureWritableOverlay: vi.fn(async () => overlay),
    mountLayer: () => {},
    unmountLayer: async () => {},
    allocateUniquePrefix: (baseName) => p(baseName),
    list: async () => [],
    stat: async () => null,
    readFile: async () => null,
    readRange: async () => null,
    openSeekableFile: async () => null,
    writeOverlay: async (path) => ({ path, size: 0, kind: 'file' }),
    dispose,
    ...overrides,
  };
  return { vfs, dispose };
}

function makeMockWasm(dispose = vi.fn()): ReconstructionSource {
  return {
    hasPoints: () => false,
    getPointCount: () => 0,
    buildPoints3DMap: () => new Map(),
    getPositions: () => new Float32Array(),
    getColors: () => new Uint8Array(),
    getErrors: () => new Float32Array(),
    getTrackLengths: () => new Uint32Array(),
    getPointIds: () => new BigUint64Array(),
    dispose,
  } as unknown as ReconstructionSource;
}

function makeMediaLayer(entries: MediaEntry[], hasMasks = false): MediaLayer {
  const map = new Map<VfsPath, MediaEntry>();
  const order: VfsPath[] = [];
  for (const entry of entries) {
    map.set(entry.path, entry);
    order.push(entry.path);
  }
  return { entries: map, order, hasMasks, pendingVideos: [] };
}

function makeCommit(overrides: Partial<SfmCommitResult> = {}): SfmCommitResult {
  return {
    camerasFile: new File(['c'], 'cameras.bin'),
    imagesFile: new File(['i'], 'images.bin'),
    points3DFile: new File(['p'], 'points3D.bin'),
    registeredPaths: [p('images/a.jpg')],
    unregisteredPaths: [p('images/b.jpg')],
    cameraCount: 1,
    pointCount: 10,
    ...overrides,
  };
}

function makeSessionLayer(overrides: Partial<SfmSessionLayer> = {}): SfmSessionLayer {
  const uuidToPath = new Map<string, VfsPath>([
    ['u1', p('images/a.jpg')],
    ['u2', p('images/b.jpg')],
  ]);
  const pathToUuid = new Map<VfsPath, string>([
    [p('images/a.jpg'), 'u1'],
    [p('images/b.jpg'), 'u2'],
  ]);
  return {
    opfsDirectoryName: 'sfm-test',
    detectSettingsFingerprint: 'fp-1',
    settings: { maxImageSize: 1600, pairing: 'auto', lensModel: 'radial', cameraGrouping: 'auto' },
    uuidToPath,
    pathToUuid,
    baseSnapshot: {
      cameras: [{ uuid: 'u1' }, { uuid: 'u2' }],
      points: [],
    },
    secondaryModels: [],
    extendable: true,
    ...overrides,
  };
}

describe('reconstructionStore VFS and WebSfM lifecycle', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useTransformStore.setState(useTransformStore.getInitialState(), true);
    usePointCloudStore.setState(usePointCloudStore.getInitialState(), true);
    useDeletionStore.getState().clearPendingDeletions();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('installUnposedMediaScene installs media without a fake reconstruction and disposes previous sceneVfs and wasm', () => {
    const oldVfs = makeMockSceneVfs({ provenance: { kind: 'local-dir', sourceName: 'old' } });
    const oldWasmDispose = vi.fn();
    const oldWasm = makeMockWasm(oldWasmDispose);
    const archive = buildArchiveReader();
    setActiveZipArchive(archive, new Map());

    const store = useReconstructionStore.getState();
    store.setSceneVfs(oldVfs.vfs);
    store.setWasmReconstruction(oldWasm);
    store.setReconstruction(buildReconstruction());
    store.setSourceInfo('manifest', 'https://example.com/m.json', 'https://example.com/img/', 'https://example.com/mask/', { version: 1 } as never, { 'a.jpg': 'https://example.com/a.jpg' }, 'old');
    useDeletionStore.getState().markForDeletion(1);
    useTransformStore.getState().setTransform({ translationX: 5 });

    const newVfs = makeMockSceneVfs({ provenance: { kind: 'local-archive', sourceName: 'photos.zip' } });
    const splatFile = new File(['splat'], 'model.ply');
    const mediaLayer = makeMediaLayer([
      { path: p('images/a.jpg'), registeredName: 'a.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'unposed' },
    ], true);

    store.installUnposedMediaScene({
      sceneVfs: newVfs.vfs,
      mediaLayer,
      sourceType: 'zip',
      sourceName: 'photos.zip',
      splatState: { splatFile, splatFiles: [splatFile] },
    });

    const next = useReconstructionStore.getState();
    expect(oldWasmDispose).toHaveBeenCalledOnce();
    expect(oldVfs.dispose).toHaveBeenCalledOnce();
    expect(newVfs.dispose).not.toHaveBeenCalled();
    // Must NOT close the active archive that the new sceneVfs may wrap.
    expect(getActiveZipImageIndex()).not.toBeNull();
    expect(next.reconstruction).toBeNull();
    expect(next.wasmReconstruction).toBeNull();
    expect(next.reconstructionOrigin).toBeNull();
    expect(next.sfmSessionLayer).toBeNull();
    expect(next.sceneVfs).toBe(newVfs.vfs);
    expect(next.mediaLayer).toBe(mediaLayer);
    expect(next.sourceType).toBe('zip');
    expect(next.sourceName).toBe('photos.zip');
    expect(next.imageUrlBase).toBeNull();
    expect(next.maskUrlBase).toBeNull();
    expect(next.imageNameToUrl).toBeNull();
    expect(next.sourceManifest).toBeNull();
    expect(next.loadedFiles?.hasMasks).toBe(true);
    expect(next.loadedFiles?.splatFile).toBe(splatFile);
    expect(useDeletionStore.getState().pendingDeletions.size).toBe(0);
    expect(useTransformStore.getState().transform).toEqual(createIdentityEuler());
  });

  it('commitSfmScene (fresh) resets transform, marks prior splat stale, applies baked copies, updates registration, and keeps new wasm alive', () => {
    const oldWasmDispose = vi.fn();
    const oldWasm = makeMockWasm(oldWasmDispose);
    const oldSplat = new File(['old'], 'old.ply');
    const disposeVideoFrames = vi.fn();

    const store = useReconstructionStore.getState();
    store.setMediaLayer(makeMediaLayer([
      { path: p('images/a.jpg'), registeredName: 'a.jpg', orientation: 6, sourceKind: 'photo', registrationStatus: 'unposed' },
      { path: p('images/b.jpg'), registeredName: 'b.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'unposed' },
    ], true));
    store.setLoadedFiles({
      ...buildLoadedFiles({ splatFile: oldSplat }),
      videoFrames: { dispose: disposeVideoFrames } as never,
      cameraImport: {} as never,
      nativeMedia: {} as never,
    });
    store.setWasmReconstruction(oldWasm);
    store.setReconstruction(buildReconstruction());
    useTransformStore.getState().setTransform({ translationX: 4 });
    useTransformStore.getState().setSplatTransform({ ...createIdentityEuler(), translationZ: 3 });

    const newWasmDispose = vi.fn();
    const newWasm = makeMockWasm(newWasmDispose);
    const newRec = buildReconstruction({
      cameras: [{ cameraId: 1, modelId: 1, width: 1200, height: 800, params: [1000, 1000, 600, 400] }],
      images: [buildImage({ imageId: 1, cameraId: 1, name: 'baked/a.jpg' })],
    });
    const session = makeSessionLayer();
    const commit = makeCommit({ registeredPaths: [p('images/a.jpg')], unregisteredPaths: [p('images/b.jpg')] });

    store.commitSfmScene({
      reconstruction: newRec,
      wasmReconstruction: newWasm,
      commit,
      sessionLayer: session,
      bakedCopies: [
        {
          path: p('images/a.jpg'),
          effectivePath: p('__sfm/baked/a.jpg'),
          effectiveName: 'baked/a.jpg',
          width: 1200,
          height: 800,
        },
      ],
      isExtend: false,
    });

    const next = useReconstructionStore.getState();
    expect(oldWasmDispose).toHaveBeenCalledOnce();
    expect(newWasmDispose).not.toHaveBeenCalled();
    expect(next.wasmReconstruction).toBe(newWasm);
    expect(next.reconstruction).toBe(newRec);
    expect(next.reconstructionOrigin).toBe('websfm');
    expect(next.sfmSessionLayer).toBe(session);
    expect(next.sourceType).toBe('local');
    expect(next.loadedFiles?.splatFile).toBeUndefined();
    expect(next.loadedFiles?.cameraImport).toBeUndefined();
    expect(next.loadedFiles?.nativeMedia).toBeUndefined();
    expect(next.loadedFiles?.videoFrames).toBeUndefined();
    expect(next.loadedFiles?.hasMasks).toBe(true);
    expect(useTransformStore.getState().transform).toEqual(createIdentityEuler());
    expect(useTransformStore.getState().splatTransform).toEqual(createIdentityEuler());
    expect(usePointCloudStore.getState().colorMode).toBe('rgb');
    expect(disposeVideoFrames).toHaveBeenCalledOnce();

    const entryA = next.mediaLayer?.entries.get(p('images/a.jpg'));
    const entryB = next.mediaLayer?.entries.get(p('images/b.jpg'));
    expect(entryA).toMatchObject({
      effectivePath: p('__sfm/baked/a.jpg'),
      effectiveName: 'baked/a.jpg',
      orientation: 1,
      width: 1200,
      height: 800,
      registrationStatus: 'registered',
    });
    expect(entryB?.registrationStatus).toBe('unregistered');
  });

  it('commitSfmScene (extend) preserves transformStore and active splat and keeps websfm origin', () => {
    const splat = new File(['splat'], 'trained.ply');
    const store = useReconstructionStore.getState();
    store.setMediaLayer(makeMediaLayer([
      { path: p('images/a.jpg'), registeredName: 'a.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'registered' },
      { path: p('images/b.jpg'), registeredName: 'b.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'unregistered' },
    ]));
    store.setLoadedFiles(buildLoadedFiles({ splatFile: splat, splatFiles: [splat] }));
    const reusedWasmDispose = vi.fn();
    const reusedWasm = makeMockWasm(reusedWasmDispose);
    store.setWasmReconstruction(reusedWasm);
    store.setReconstruction(buildReconstruction());
    const sceneTransform = { ...createIdentityEuler(), rotationY: 0.75 };
    const splatTransform = { ...createIdentityEuler(), translationX: 2.5 };
    useTransformStore.getState().setTransform(sceneTransform);
    useTransformStore.getState().setSplatTransform(splatTransform);

    const extendedRec = buildReconstruction({
      images: [buildImage({ imageId: 1, name: 'a.jpg' }), buildImage({ imageId: 2, name: 'b.jpg' })],
    });
    const session = makeSessionLayer();
    store.commitSfmScene({
      reconstruction: extendedRec,
      wasmReconstruction: reusedWasm,
      commit: makeCommit({ registeredPaths: [p('images/a.jpg'), p('images/b.jpg')], unregisteredPaths: [] }),
      sessionLayer: session,
      isExtend: true,
    });

    const next = useReconstructionStore.getState();
    expect(reusedWasmDispose).not.toHaveBeenCalled();
    expect(next.wasmReconstruction).toBe(reusedWasm);
    expect(next.reconstructionOrigin).toBe('websfm');
    expect(next.loadedFiles?.splatFile).toBe(splat);
    expect(next.loadedFiles?.splatFiles).toEqual([splat]);
    expect(next.reconstructionEditRevision).toBeGreaterThan(0);
    expect(useTransformStore.getState().transform).toEqual(sceneTransform);
    expect(useTransformStore.getState().splatTransform).toEqual(splatTransform);
  });

  it('markDeletedMediaPaths marks matching registeredName/effectiveName deleted and prunes sfmSessionLayer UUIDs', () => {
    const store = useReconstructionStore.getState();
    store.setMediaLayer(makeMediaLayer([
      { path: p('images/a.jpg'), registeredName: 'a.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'registered' },
      { path: p('images/b.jpg'), registeredName: 'b.jpg', effectiveName: 'baked/b.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'registered' },
    ]));
    store.setSfmSessionLayer(makeSessionLayer());

    store.markDeletedMediaPaths(['baked/b.jpg']);

    const next = useReconstructionStore.getState();
    expect(next.mediaLayer?.entries.get(p('images/a.jpg'))?.deleted).toBeUndefined();
    expect(next.mediaLayer?.entries.get(p('images/b.jpg'))?.deleted).toBe(true);
    expect(next.sfmSessionLayer?.uuidToPath.has('u2')).toBe(false);
    expect(next.sfmSessionLayer?.pathToUuid.has(p('images/b.jpg'))).toBe(false);
    expect(next.sfmSessionLayer?.extendable).toBe(false);
    expect(next.sfmSessionLayer?.nonExtendableReason).toBeDefined();
  });

  it('invalidateSfmExtendability disables extendability with reason and ignores null session', () => {
    const store = useReconstructionStore.getState();
    store.invalidateSfmExtendability('ignored');
    expect(useReconstructionStore.getState().sfmSessionLayer).toBeNull();

    store.setSfmSessionLayer(makeSessionLayer());
    store.invalidateSfmExtendability('Camera model was modified; re-run SfM from scratch.');
    const next = useReconstructionStore.getState().sfmSessionLayer;
    expect(next?.extendable).toBe(false);
    expect(next?.nonExtendableReason).toBe('Camera model was modified; re-run SfM from scratch.');
  });

  it('hasUnsavedReloadState detects sfmSessionLayer, active video frames, and trained splats', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const store = useReconstructionStore.getState();
    expect(hasUnsavedReloadState()).toBe(false);

    // 1. sfmSessionLayer
    store.setSfmSessionLayer(makeSessionLayer());
    expect(hasUnsavedReloadState()).toBe(true);
    await expect(confirmReload()).resolves.toBe(false);
    expect(confirmSpy).toHaveBeenLastCalledWith(expect.stringContaining('SfM results'));
    store.setSfmSessionLayer(null);
    expect(hasUnsavedReloadState()).toBe(false);

    // 2. Active video-frame entry (deleted video-frame does not trigger)
    store.setMediaLayer(makeMediaLayer([
      { path: p('frames/001.jpg'), registeredName: '001.jpg', orientation: 1, sourceKind: 'video-frame', registrationStatus: 'unposed' },
    ]));
    expect(hasUnsavedReloadState()).toBe(true);
    await expect(confirmReload()).resolves.toBe(false);
    expect(confirmSpy).toHaveBeenLastCalledWith(expect.stringContaining('extracted video frames'));
    store.markDeletedMediaPaths(['001.jpg']);
    expect(hasUnsavedReloadState()).toBe(false);

    // 3. Trained splat installed via installTrainedSplat
    store.setMediaLayer(null);
    const rec = buildReconstruction();
    store.setLoadedFiles(buildLoadedFiles());
    store.setReconstruction(rec);
    const trained = new File(['ply'], 'trained.ply');
    expect(isTrainedSplatFile(trained)).toBe(false);
    expect(store.installTrainedSplat(rec, trained, 100)).toBe(true);
    expect(isTrainedSplatFile(trained)).toBe(true);
    expect(useReconstructionStore.getState().loadedFiles?.splatFile).toBe(trained);
    expect(hasUnsavedReloadState()).toBe(true);
    await expect(confirmReload()).resolves.toBe(false);
    expect(confirmSpy).toHaveBeenLastCalledWith(expect.stringContaining('trained splats'));
  });

  it('clear() disposes sceneVfs, bumps vfsEpoch and sceneGeneration, and resets layer fields', () => {
    const mockVfs = makeMockSceneVfs();
    const store = useReconstructionStore.getState();
    store.setSceneVfs(mockVfs.vfs);
    store.setMediaLayer(makeMediaLayer([
      { path: p('images/a.jpg'), registeredName: 'a.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'unposed' },
    ]));
    store.setSfmSessionLayer(makeSessionLayer());
    store.setLoadedFiles(buildLoadedFiles({ splatFile: new File(['s'], 's.ply') }));
    store.setReconstruction(buildReconstruction());
    const genBefore = useReconstructionStore.getState().sceneGeneration;
    const epochBefore = useReconstructionStore.getState().vfsEpoch;

    store.clear();

    const next = useReconstructionStore.getState();
    expect(mockVfs.dispose).toHaveBeenCalledOnce();
    expect(next.sceneVfs).toBeNull();
    expect(next.mediaLayer).toBeNull();
    expect(next.sfmSessionLayer).toBeNull();
    expect(next.reconstructionOrigin).toBeNull();
    expect(next.sceneGeneration).toBe(genBefore + 1);
    expect(next.vfsEpoch).toBe(epochBefore + 1);
  });

  it('keeps reconstructionOrigin synced with setReconstruction', () => {
    const store = useReconstructionStore.getState();
    const rec1 = buildReconstruction();
    const wasm1 = makeMockWasm();
    store.setWasmReconstruction(wasm1);
    store.setReconstruction(rec1);
    expect(useReconstructionStore.getState().reconstructionOrigin).toBe('imported');

    const wasm2 = makeMockWasm();
    store.setWasmReconstruction(wasm2);
    expect(useReconstructionStore.getState().reconstructionOrigin).toBe('imported');

    useReconstructionStore.setState({
      reconstructionOrigin: 'websfm',
    });
    store.setReconstruction(rec1, { edited: true });
    expect(useReconstructionStore.getState().reconstructionOrigin).toBe('websfm');

    const rec2 = buildReconstruction();
    store.setReconstruction(rec2);
    expect(useReconstructionStore.getState().reconstructionOrigin).toBe('imported');
  });

  it('installUnposedMediaScene clears droppedFiles and sourceViewerState', () => {
    const store = useReconstructionStore.getState();
    const priorDropped = new Map<string, File>([['old.jpg', new File(['x'], 'old.jpg')]]);
    const priorViewerState: PublishedViewerState = {
      version: 1,
      viewerVersion: '1.0.0',
      viewState: null,
      config: {},
    };
    store.setDroppedFiles(priorDropped);
    store.setSourceViewerState(priorViewerState);

    const newVfs = makeMockSceneVfs({ provenance: { kind: 'dropped', sourceName: 'fresh-photos' } });
    const mediaLayer = makeMediaLayer([
      { path: p('images/a.jpg'), registeredName: 'a.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'unposed' },
    ]);

    store.installUnposedMediaScene({
      sceneVfs: newVfs.vfs,
      mediaLayer,
      sourceType: 'local',
      sourceName: 'fresh-photos',
    });

    const next = useReconstructionStore.getState();
    expect(next.droppedFiles).toBeNull();
    expect(next.sourceViewerState).toBeNull();
    expect(next.reconstructionOrigin).toBeNull();
  });

  it('commitSfmScene (fresh) clears splatFile, splatFiles, and splatFileSources on loadedFiles', () => {
    const oldSplat = new File(['old'], 'old.ply');
    const oldSplatSources: SplatFileSource[] = [
      { id: 'old.ply', path: 'old.ply', file: oldSplat, size: oldSplat.size },
    ];
    const store = useReconstructionStore.getState();
    store.setMediaLayer(makeMediaLayer([
      { path: p('images/a.jpg'), registeredName: 'a.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'unposed' },
    ]));
    store.setLoadedFiles(buildLoadedFiles({
      splatFile: oldSplat,
      splatFiles: [oldSplat],
      splatFileSources: oldSplatSources,
    }));

    const newWasm = makeMockWasm();
    const newRec = buildReconstruction({ images: [buildImage({ imageId: 1, name: 'a.jpg' })] });
    store.commitSfmScene({
      reconstruction: newRec,
      wasmReconstruction: newWasm,
      commit: makeCommit({ registeredPaths: [p('images/a.jpg')], unregisteredPaths: [] }),
      sessionLayer: makeSessionLayer(),
      isExtend: false,
    });

    const next = useReconstructionStore.getState();
    expect(next.loadedFiles?.splatFile).toBeUndefined();
    expect(next.loadedFiles?.splatFiles).toBeUndefined();
    expect(next.loadedFiles?.splatFileSources).toBeUndefined();
  });

  it('commitReconstructionScene publishes the full scene in a single store notification and bumps sceneGeneration', () => {
    const oldVfs = makeMockSceneVfs({ provenance: { kind: 'local-dir', sourceName: 'old' } });
    useReconstructionStore.getState().setSceneVfs(oldVfs.vfs);
    const oldGen = useReconstructionStore.getState().sceneGeneration;
    const oldEpoch = useReconstructionStore.getState().vfsEpoch;

    const notifications: number[] = [];
    const unsubscribe = useReconstructionStore.subscribe(() => {
      notifications.push(useReconstructionStore.getState().sceneGeneration);
    });

    const rec = buildReconstruction();
    const wasm = makeMockWasm();
    const files = buildLoadedFiles();
    const dropped = new Map([['cameras.bin', new File(['c'], 'cameras.bin')]]);
    const mediaLayer = makeMediaLayer([
      { path: p('images/a.jpg'), registeredName: 'a.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'registered' },
    ]);

    try {
      useReconstructionStore.getState().commitReconstructionScene({
        reconstruction: rec,
        wasmReconstruction: wasm,
        reconstructionOrigin: 'imported',
        loadedFiles: files,
        droppedFiles: dropped,
        sceneVfs: null,
        mediaLayer,
        sfmSessionLayer: null,
      });
    } finally {
      unsubscribe();
    }

    expect(notifications).toEqual([oldGen + 1]);
    const next = useReconstructionStore.getState();
    expect(oldVfs.dispose).toHaveBeenCalledOnce();
    expect(next.reconstruction).toBe(rec);
    expect(next.wasmReconstruction).toBe(wasm);
    expect(next.reconstructionOrigin).toBe('imported');
    expect(next.loadedFiles).toBe(files);
    expect(next.droppedFiles).toBe(dropped);
    expect(next.sceneVfs).toBeNull();
    expect(next.vfsEpoch).toBe(oldEpoch + 1);
    expect(next.mediaLayer).toBe(mediaLayer);
    expect(next.sfmSessionLayer).toBeNull();
  });

  it('attachVfsAndMedia preserves sceneGeneration, only bumps vfsEpoch on non-null replacement, and updates hasMasks atomically', () => {
    const store = useReconstructionStore.getState();
    store.setLoadedFiles(buildLoadedFiles({ hasMasks: false }));
    const initialGen = useReconstructionStore.getState().sceneGeneration;
    const initialEpoch = useReconstructionStore.getState().vfsEpoch;

    let count = 0;
    const unsubscribe = useReconstructionStore.subscribe(() => { count += 1; });
    try {
      const vfs1 = makeMockSceneVfs();
      const layer1 = makeMediaLayer([], true);
      // null -> vfs1: on-demand attachment must NOT bump vfsEpoch or sceneGeneration.
      store.attachVfsAndMedia(vfs1.vfs, layer1, { hasMasks: true });
      expect(count).toBe(1);
      expect(useReconstructionStore.getState().sceneGeneration).toBe(initialGen);
      expect(useReconstructionStore.getState().vfsEpoch).toBe(initialEpoch);
      expect(useReconstructionStore.getState().loadedFiles?.hasMasks).toBe(true);

      // vfs1 -> vfs2: non-null replacement MUST bump vfsEpoch (still NOT sceneGeneration).
      const vfs2 = makeMockSceneVfs();
      store.attachVfsAndMedia(vfs2.vfs, layer1);
      expect(count).toBe(2);
      expect(vfs1.dispose).toHaveBeenCalledOnce();
      expect(useReconstructionStore.getState().sceneGeneration).toBe(initialGen);
      expect(useReconstructionStore.getState().vfsEpoch).toBe(initialEpoch + 1);
    } finally {
      unsubscribe();
    }
  });

  it('commitSfmScene updates registered mediaLayer entry dimensions to match committed reconstruction cameras', () => {
    const store = useReconstructionStore.getState();
    store.setMediaLayer(makeMediaLayer([
      { path: p('images/a.jpg'), registeredName: 'a.jpg', width: 4946, height: 3286, orientation: 1, sourceKind: 'photo', registrationStatus: 'registered' },
      { path: p('images/b.jpg'), registeredName: 'b.jpg', width: 4946, height: 3286, orientation: 1, sourceKind: 'photo', registrationStatus: 'unposed' },
    ]));
    const newRec = buildReconstruction({
      cameras: [{ cameraId: 1, modelId: 2, width: 618, height: 411, params: [580, 309, 205.5, 0] }],
      images: [buildImage({ imageId: 1, cameraId: 1, name: 'a.jpg' })],
    });
    store.commitSfmScene({
      reconstruction: newRec,
      wasmReconstruction: null,
      commit: makeCommit({ registeredPaths: [p('images/a.jpg')], unregisteredPaths: [p('images/b.jpg')] }),
      sessionLayer: makeSessionLayer(),
      isExtend: false,
      registeredInputPaths: new Set([p('images/a.jpg'), p('images/b.jpg')]),
    });
    const entryA = useReconstructionStore.getState().mediaLayer?.entries.get(p('images/a.jpg'));
    const entryB = useReconstructionStore.getState().mediaLayer?.entries.get(p('images/b.jpg'));
    expect(entryA?.width).toBe(618);
    expect(entryA?.height).toBe(411);
    expect(entryA?.registrationStatus).toBe('registered');
    expect(entryB?.width).toBe(4946);
    expect(entryB?.height).toBe(3286);
    expect(entryB?.registrationStatus).toBe('unregistered');
  });

  it('pointCloudStore.applyPersistedPatch keeps showSplats in sync with colorMode', () => {
    usePointCloudStore.getState().applyPersistedPatch({ colorMode: 'splats', pointSize: 1 });
    expect(usePointCloudStore.getState().colorMode).toBe('splats');
    expect(usePointCloudStore.getState().showSplats).toBe(true);

    usePointCloudStore.getState().applyPersistedPatch({ colorMode: 'rgb' });
    expect(usePointCloudStore.getState().colorMode).toBe('rgb');
    expect(usePointCloudStore.getState().showSplats).toBe(false);
  });
});
