import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { MediaEntry, MediaLayer } from '../store/core/sceneLayers';
import type { LoadedFiles } from '../types/colmap';
import { createDroppedFilesMount } from '../vfs/droppedFilesMount';
import { assertVfsPath, VFS_ROOT } from '../vfs/paths';
import type { MountedLayer, SceneVfs, VfsMount, VfsPath, VfsReadOptions, VfsStat } from '../vfs/types';
import { DatasetManager } from './DatasetManager';
import type { CameraDatasetImportContext, ImportedImageBinding } from './media/importerTypes';
import type { DatasetState } from './media/types';

const mockAlphaMask = vi.fn<
  (file: Blob, name: string, signal?: AbortSignal) => Promise<File | null>
>();
const mockCompressAndResizeToJpeg = vi.fn<
  (blob: Blob, filename: string) => Promise<File>
>();
const mockImportedGetImage = vi.fn<
  (state: DatasetState, name: string, options?: DatasetAccessOptionsLike) => Promise<File | null>
>();
const mockImportedGetOriginalImage = vi.fn<
  (state: DatasetState, name: string, options?: DatasetAccessOptionsLike) => Promise<File | null>
>();
const mockImportedGetImageSync = vi.fn<(state: DatasetState, name: string) => File | undefined>();
const mockImportedGetMask = vi.fn<
  (state: DatasetState, name: string, options?: DatasetAccessOptionsLike) => Promise<File | null>
>();
const mockImportedGetMaskSync = vi.fn<(state: DatasetState, name: string) => File | undefined>();

type DatasetAccessOptionsLike = { signal?: AbortSignal };

vi.mock('./importers/importedMedia', () => ({
  alphaMask: (...args: [Blob, string, AbortSignal?]) => mockAlphaMask(...args),
  importedSourceAdapter: {
    getImage: (state: DatasetState, name: string, options?: DatasetAccessOptionsLike) =>
      mockImportedGetImage(state, name, options),
    getOriginalImage: (state: DatasetState, name: string, options?: DatasetAccessOptionsLike) =>
      mockImportedGetOriginalImage(state, name, options),
    getImageSync: (state: DatasetState, name: string) => mockImportedGetImageSync(state, name),
    getMask: (state: DatasetState, name: string, options?: DatasetAccessOptionsLike) =>
      mockImportedGetMask(state, name, options),
    getMaskSync: (state: DatasetState, name: string) => mockImportedGetMaskSync(state, name),
    prefetchImages: async () => {},
    hasImages: () => true,
    hasMasks: () => false,
  },
}));

const mockGetUrlImageCached = vi.fn<
  (name: string, base?: string | null, explicitUrl?: string) => File | undefined
>(() => undefined);
const mockGetZipImageCached = vi.fn<(name: string) => File | undefined>(() => undefined);

vi.mock('../utils/imageFileCompression', () => ({
  compressAndResizeToJpeg: (blob: Blob, filename: string) =>
    mockCompressAndResizeToJpeg(blob, filename),
}));

vi.mock('./media/urlImageFiles', () => ({
  getUrlImageCached: (name: string, base?: string | null, explicitUrl?: string) =>
    mockGetUrlImageCached(name, base, explicitUrl),
}));

vi.mock('./media/zipImageFiles', () => ({
  getZipImageCached: (name: string) => mockGetZipImageCached(name),
}));

import {
  clearVfsMediaCaches,
  evictVfsMediaEntries,
  getVfsMediaCacheStats,
  hasVfsMediaEntry,
  vfsMediaAdapter,
} from './vfsMediaAdapter';

function makeFile(content: string | Uint8Array<ArrayBuffer>, name: string, type = 'image/jpeg'): File {
  return new File([content], name, { type });
}

function makeMediaLayer(entries: readonly MediaEntry[], hasMasks?: boolean): MediaLayer {
  const map = new Map<VfsPath, MediaEntry>();
  const order: VfsPath[] = [];
  for (const entry of entries) {
    map.set(entry.path, entry);
    order.push(entry.path);
  }
  return {
    entries: map,
    order,
    hasMasks: hasMasks ?? entries.some((entry) => !entry.deleted && Boolean(entry.mask)),
    pendingVideos: [],
  };
}

function makeMockVfs(
  files: ReadonlyMap<VfsPath, File>,
  mounts: readonly MountedLayer[] = [],
): SceneVfs & { readFileSpy: ReturnType<typeof vi.fn> } {
  const readFileSpy = vi.fn(async (path: VfsPath, options?: VfsReadOptions): Promise<File | null> => {
    if (options?.signal?.aborted) return null;
    return files.get(path) ?? null;
  });

  return {
    overlay: {} as SceneVfs['overlay'],
    provenance: { kind: 'dropped', sourceName: 'test' },
    mounts,
    ensureWritableOverlay: vi.fn(async () => ({}) as NonNullable<SceneVfs['overlay']>),
    mountLayer: () => {},
    unmountLayer: async () => {},
    allocateUniquePrefix: (baseName: string) => assertVfsPath(baseName),
    list: async (): Promise<readonly VfsStat[]> => [],
    stat: async () => null,
    readFile: readFileSpy,
    readRange: async () => null,
    openSeekableFile: readFileSpy,
    writeOverlay: async () => ({ path: VFS_ROOT, size: 0, kind: 'file' }),
    dispose: async () => {},
    readFileSpy,
  };
}

function makeState(overrides: Partial<DatasetState>): DatasetState {
  return {
    sourceType: 'local',
    imageUrlBase: null,
    maskUrlBase: null,
    imageNameToUrl: null,
    loadedFiles: null,
    sceneVfs: null,
    mediaLayer: null,
    ...overrides,
  };
}

describe('vfsMediaAdapter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearVfsMediaCaches();
  });

  it('reads effectivePath EXIF copy and upright original with separate cache keys and name priority', async () => {
    const rawFile = makeFile('raw-oriented', 'photo.jpg');
    const uprightFile = makeFile('upright-copy', 'photo_upright.jpg');
    const pathA = assertVfsPath('images/photo.jpg');
    const effectiveA = assertVfsPath('.websfm/upright/photo.jpg');
    const pathB = assertVfsPath('images/other.jpg');
    const otherFile = makeFile('other', 'other.jpg');

    const vfs = makeMockVfs(
      new Map<VfsPath, File>([
        [pathA, rawFile],
        [effectiveA, uprightFile],
        [pathB, otherFile],
      ]),
    );

    const mediaLayer = makeMediaLayer([
      {
        path: pathA,
        registeredName: 'images/photo.jpg',
        effectivePath: effectiveA,
        effectiveName: 'upright/photo.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
      },
      {
        path: pathB,
        // Same registeredName as upright entry's effectiveName: effectiveName must win.
        registeredName: 'upright/photo.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
      },
    ]);

    const state = makeState({ sceneVfs: vfs, mediaLayer });

    // Querying by effectiveName hits entry A's effectivePath copy.
    expect(await vfsMediaAdapter.getImage(state, 'upright/photo.jpg')).toBe(uprightFile);
    expect(await vfsMediaAdapter.getOriginalImage(state, 'upright/photo.jpg')).toBe(uprightFile);
    expect(vfs.readFileSpy).toHaveBeenCalledWith(effectiveA, undefined);

    // Querying by registeredName creates a distinct cache entry keyed by `${imageName}::${path}`.
    expect(await vfsMediaAdapter.getImage(state, 'images/photo.jpg')).toBe(uprightFile);
    expect(vfs.readFileSpy).toHaveBeenCalledTimes(3);

    // Cached reads return without calling vfs.readFile again.
    expect(await vfsMediaAdapter.getImage(state, 'upright/photo.jpg')).toBe(uprightFile);
    expect(await vfsMediaAdapter.getImage(state, 'images/photo.jpg')).toBe(uprightFile);
    expect(vfs.readFileSpy).toHaveBeenCalledTimes(3);

    // Sync cache matches the queried name.
    expect(vfsMediaAdapter.getImageSync(state, 'upright/photo.jpg')).toBe(uprightFile);
    expect(vfsMediaAdapter.getImageSync(state, 'images/photo.jpg')).toBe(uprightFile);

    // Entry with no effectivePath still resolves by path.
    expect(await vfsMediaAdapter.getImage(state, pathB)).toBe(otherFile);
  });

  it('keeps distinct files for repeated basenames in different directories', async () => {
    const cam0Path = assertVfsPath('cam0/a.jpg');
    const cam1Path = assertVfsPath('cam1/a.jpg');
    const cam0File = makeFile('from-cam0', 'a.jpg');
    const cam1File = makeFile('from-cam1', 'a.jpg');

    const vfs = makeMockVfs(
      new Map<VfsPath, File>([
        [cam0Path, cam0File],
        [cam1Path, cam1File],
      ]),
    );
    const mediaLayer = makeMediaLayer([
      {
        path: cam0Path,
        registeredName: 'cam0/a.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
      },
      {
        path: cam1Path,
        registeredName: 'cam1/a.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
      },
    ]);

    const state = makeState({ sceneVfs: vfs, mediaLayer });
    expect(await vfsMediaAdapter.getImage(state, 'cam0/a.jpg')).toBe(cam0File);
    expect(await vfsMediaAdapter.getImage(state, 'cam1/a.jpg')).toBe(cam1File);
    expect(vfsMediaAdapter.getImageSync(state, 'cam0/a.jpg')).toBe(cam0File);
    expect(vfsMediaAdapter.getImageSync(state, 'cam1/a.jpg')).toBe(cam1File);
  });

  it('excludes deleted entries from lookup, reads, and hasImages', async () => {
    const activePath = assertVfsPath('images/keep.jpg');
    const deletedPath = assertVfsPath('images/drop.jpg');
    const maskPath = assertVfsPath('masks/drop.png');
    const vfs = makeMockVfs(
      new Map<VfsPath, File>([
        [activePath, makeFile('keep', 'keep.jpg')],
        [deletedPath, makeFile('drop', 'drop.jpg')],
        [maskPath, makeFile('mask', 'drop.png', 'image/png')],
      ]),
    );
    const mediaLayer = makeMediaLayer(
      [
        {
          path: activePath,
          registeredName: 'images/keep.jpg',
          orientation: 1,
          sourceKind: 'photo',
          registrationStatus: 'registered',
        },
        {
          path: deletedPath,
          registeredName: 'images/drop.jpg',
          orientation: 1,
          sourceKind: 'photo',
          registrationStatus: 'registered',
          deleted: true,
          mask: { path: maskPath, kind: 'file', role: 'validity', invert: false },
        },
      ],
      false,
    );

    const state = makeState({ sceneVfs: vfs, mediaLayer });
    expect(hasVfsMediaEntry(state, 'images/keep.jpg')).toBe(true);
    expect(hasVfsMediaEntry(state, 'images/drop.jpg')).toBe(false);
    expect(vfsMediaAdapter.hasImages(state)).toBe(true);
    expect(vfsMediaAdapter.hasMasks(state)).toBe(false);
    expect(await vfsMediaAdapter.getImage(state, 'images/drop.jpg')).toBeNull();
    expect(await vfsMediaAdapter.getOriginalImage(state, 'images/drop.jpg')).toBeNull();
    expect(vfsMediaAdapter.getImageSync(state, 'images/drop.jpg')).toBeUndefined();
    expect(await vfsMediaAdapter.getMask(state, 'images/drop.jpg')).toBeNull();
    expect(vfsMediaAdapter.getMaskSync(state, 'images/drop.jpg')).toBeUndefined();

    const onlyDeletedState = makeState({
      sceneVfs: vfs,
      mediaLayer: makeMediaLayer([{
        path: deletedPath,
        registeredName: 'images/drop.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
        deleted: true,
      }]),
    });
    expect(vfsMediaAdapter.hasImages(onlyDeletedState)).toBe(false);
  });

  it('peeks DroppedFilesMount synchronously respecting mount order, mountPoint, and effectivePath', () => {
    const baseImg = makeFile('base', 'a.jpg');
    const overrideImg = makeFile('override', 'a.jpg');
    const addedImg = makeFile('added', 'b.jpg');
    const maskFile = makeFile('mask', 'a.png', 'image/png');
    const effectiveImg = makeFile('effective', 'c.jpg');

    const baseMount = createDroppedFilesMount(
      new Map<string, File>([
        ['images/a.jpg', baseImg],
        ['masks/a.png', maskFile],
        ['images/c.jpg', effectiveImg],
      ]),
      { id: 'base' },
    );
    const overrideMount = createDroppedFilesMount(
      new Map<string, File>([['images/a.jpg', overrideImg]]),
      { id: 'override' },
    );
    const addedMount = createDroppedFilesMount(
      new Map<string, File>([['b.jpg', addedImg]]),
      { id: 'added' },
    );
    const nonDroppedMount: VfsMount = {
      id: 'remote',
      kind: 'remote',
      readonly: true,
      enumerable: false,
      list: async () => [],
      stat: async () => null,
      readFile: async () => null,
      readRange: async () => null,
      openSeekableFile: async () => null,
      dispose: async () => {},
    };

    const vfs = makeMockVfs(new Map(), [
      { mountPoint: VFS_ROOT, mount: baseMount },
      { mountPoint: VFS_ROOT, mount: overrideMount },
      { mountPoint: assertVfsPath('added_1'), mount: addedMount },
      { mountPoint: VFS_ROOT, mount: nonDroppedMount },
    ]);

    const mediaLayer = makeMediaLayer([
      {
        path: assertVfsPath('images/a.jpg'),
        registeredName: 'images/a.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
        mask: { path: assertVfsPath('masks/a.png'), kind: 'file', role: 'validity', invert: false },
      },
      {
        path: assertVfsPath('added_1/b.jpg'),
        registeredName: 'added_1/b.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'unposed',
      },
      {
        path: assertVfsPath('images/c.jpg'),
        registeredName: 'images/c.jpg',
        effectivePath: assertVfsPath('.websfm/upright/c.jpg'),
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
      },
    ]);

    const state = makeState({ sceneVfs: vfs, mediaLayer });
    expect(baseMount.getSyncFile('./images/a.jpg' as VfsPath)).toBe(baseImg);
    expect(baseMount.getSyncFile('../escape.jpg' as VfsPath)).toBeUndefined();
    expect(vfsMediaAdapter.getImageSync(state, 'images/a.jpg')).toBe(overrideImg);
    expect(vfsMediaAdapter.getImageSync(state, 'added_1/b.jpg')).toBe(addedImg);
    expect(vfsMediaAdapter.getMaskSync(state, 'images/a.jpg')).toBe(maskFile);
    // Do not leak the unrotated raw file when effectivePath is configured.
    expect(vfsMediaAdapter.getImageSync(state, 'images/c.jpg')).toBeUndefined();
  });

  it('caches file masks and alpha masks including opaque negative caching', async () => {
    const fileMaskPath = assertVfsPath('masks/f.png');
    const fileMask = makeFile('file-mask', 'f.png', 'image/png');
    const alphaPath = assertVfsPath('images/alpha.png');
    const alphaSource = makeFile('alpha-src', 'alpha.png', 'image/png');
    const derivedMask = makeFile('derived-mask', 'alpha.png', 'image/png');
    const opaquePath = assertVfsPath('images/opaque.png');
    const opaqueSource = makeFile('opaque-src', 'opaque.png', 'image/png');

    const vfs = makeMockVfs(
      new Map<VfsPath, File>([
        [fileMaskPath, fileMask],
        [alphaPath, alphaSource],
        [opaquePath, opaqueSource],
      ]),
    );
    const mediaLayer = makeMediaLayer([
      {
        path: assertVfsPath('images/f.png'),
        registeredName: 'images/f.png',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
        mask: { path: fileMaskPath, kind: 'file', role: 'validity', invert: false },
      },
      {
        path: alphaPath,
        registeredName: 'images/alpha.png',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
        mask: { kind: 'alpha', role: 'validity', invert: false },
      },
      {
        path: opaquePath,
        registeredName: 'images/opaque.png',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
        mask: { kind: 'alpha', role: 'validity', invert: false },
      },
    ]);

    const state = makeState({ sceneVfs: vfs, mediaLayer });
    expect(vfsMediaAdapter.hasMasks(state)).toBe(true);

    // File mask read + cache hit.
    expect(await vfsMediaAdapter.getMask(state, 'images/f.png')).toBe(fileMask);
    expect(await vfsMediaAdapter.getMask(state, 'images/f.png')).toBe(fileMask);
    expect(vfsMediaAdapter.getMaskSync(state, 'images/f.png')).toBe(fileMask);
    expect(vfs.readFileSpy).toHaveBeenCalledTimes(1);

    // Transparent alpha mask derived and cached once.
    mockAlphaMask.mockResolvedValueOnce(derivedMask);
    expect(await vfsMediaAdapter.getMask(state, 'images/alpha.png')).toBe(derivedMask);
    expect(await vfsMediaAdapter.getMask(state, 'images/alpha.png')).toBe(derivedMask);
    expect(vfsMediaAdapter.getMaskSync(state, 'images/alpha.png')).toBe(derivedMask);
    expect(mockAlphaMask).toHaveBeenCalledTimes(1);

    // Opaque alpha image memoized as opaque so alphaMask is not rerun.
    mockAlphaMask.mockResolvedValueOnce(null);
    expect(await vfsMediaAdapter.getMask(state, 'images/opaque.png')).toBeNull();
    expect(await vfsMediaAdapter.getMask(state, 'images/opaque.png')).toBeNull();
    expect(vfsMediaAdapter.getMaskSync(state, 'images/opaque.png')).toBeUndefined();
    expect(mockAlphaMask).toHaveBeenCalledTimes(2);
  });

  it('compresses large remote/archive images and falls back to original on error', async () => {
    const bigBytes = new Uint8Array(600 * 1024);
    const bigFile = makeFile(bigBytes, 'big.png', 'image/png');
    const compressedFile = makeFile('small-jpeg', 'big.jpg', 'image/jpeg');
    const bigPath = assertVfsPath('images/big.png');
    const smallPath = assertVfsPath('images/small.png');
    const smallFile = makeFile('tiny', 'small.png', 'image/png');

    const vfs = makeMockVfs(
      new Map<VfsPath, File>([
        [bigPath, bigFile],
        [smallPath, smallFile],
      ]),
    );
    const mediaLayer = makeMediaLayer([
      {
        path: bigPath,
        registeredName: 'images/big.png',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
      },
      {
        path: smallPath,
        registeredName: 'images/small.png',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
      },
    ]);

    // Local source does not compress even when > 512 KiB.
    const localState = makeState({ sourceType: 'local', sceneVfs: vfs, mediaLayer });
    expect(await vfsMediaAdapter.getImage(localState, 'images/big.png')).toBe(bigFile);
    expect(mockCompressAndResizeToJpeg).not.toHaveBeenCalled();

    // URL source compresses > 512 KiB (fresh VFS for clean cache).
    const urlVfs = makeMockVfs(
      new Map<VfsPath, File>([
        [bigPath, bigFile],
        [smallPath, smallFile],
      ]),
    );
    const urlState = makeState({ sourceType: 'url', sceneVfs: urlVfs, mediaLayer });
    mockCompressAndResizeToJpeg.mockResolvedValueOnce(compressedFile);
    expect(await vfsMediaAdapter.getImage(urlState, 'images/big.png')).toBe(compressedFile);
    expect(mockCompressAndResizeToJpeg).toHaveBeenCalledTimes(1);

    // Small file on URL source is not compressed.
    expect(await vfsMediaAdapter.getImage(urlState, 'images/small.png')).toBe(smallFile);
    expect(mockCompressAndResizeToJpeg).toHaveBeenCalledTimes(1);

    // Unexpected throw falls back to original file.
    const zipVfs = makeMockVfs(new Map<VfsPath, File>([[bigPath, bigFile]]));
    const zipState = makeState({ sourceType: 'zip', sceneVfs: zipVfs, mediaLayer });
    mockCompressAndResizeToJpeg.mockRejectedValueOnce(new Error('decode failed'));
    expect(await vfsMediaAdapter.getImage(zipState, 'images/big.png')).toBe(bigFile);
  });

  it('prefers importedSourceAdapter for bound names and falls back to vfsMediaAdapter for added media in DatasetManager', async () => {
    const importedFile = makeFile('imported', 'bound.jpg');
    const addedFile = makeFile('added', 'extra.jpg');
    const addedMask = makeFile('added-mask', 'extra.png', 'image/png');
    const addedPath = assertVfsPath('added/extra.jpg');
    const addedMaskPath = assertVfsPath('added/extra.png');

    mockImportedGetImage.mockResolvedValue(importedFile);
    mockImportedGetOriginalImage.mockResolvedValue(importedFile);
    mockImportedGetImageSync.mockReturnValue(importedFile);

    const bindings = new Map<string, ImportedImageBinding>([
      ['bound.jpg', {
        sourceImagePath: 'bound.jpg',
        width: 100,
        height: 100,
      } as ImportedImageBinding],
    ]);
    const cameraImport = {
      bindings,
    } as unknown as CameraDatasetImportContext;

    const vfs = makeMockVfs(
      new Map<VfsPath, File>([
        [addedPath, addedFile],
        [addedMaskPath, addedMask],
      ]),
    );
    const mediaLayer = makeMediaLayer([
      {
        path: assertVfsPath('bound.jpg'),
        registeredName: 'bound.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
      },
      {
        path: addedPath,
        registeredName: 'added/extra.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'unposed',
        mask: { path: addedMaskPath, kind: 'file', role: 'validity', invert: false },
      },
    ]);

    const state = makeState({
      sourceType: 'local',
      loadedFiles: { cameraImport } as unknown as LoadedFiles,
      sceneVfs: vfs,
      mediaLayer,
    });
    let currentState = state;
    const manager = new DatasetManager(() => state, () => currentState);

    // Bound name stays on importedSourceAdapter.
    expect(await manager.getImage('bound.jpg')).toBe(importedFile);
    expect(await manager.getOriginalImage('bound.jpg')).toBe(importedFile);
    expect(manager.getImageSync('bound.jpg')).toBe(importedFile);
    expect(mockImportedGetImage).toHaveBeenCalledTimes(1);
    expect(mockImportedGetOriginalImage).toHaveBeenCalledTimes(1);
    expect(mockImportedGetImageSync).toHaveBeenCalledTimes(1);

    // Newly added photo routes to vfsMediaAdapter without hitting importedSourceAdapter.
    expect(manager.isImageKnownMissing('added/extra.jpg')).toBe(false);
    expect(manager.isImageKnownMissing('missing.jpg')).toBe(true);
    expect(await manager.getImage('added/extra.jpg')).toBe(addedFile);
    expect(await manager.getMask('added/extra.jpg')).toBe(addedMask);
    expect(manager.getImageSync('added/extra.jpg')).toBe(addedFile);
    expect(manager.getMaskSync('added/extra.jpg')).toBe(addedMask);
    expect(mockImportedGetImage).toHaveBeenCalledTimes(1);
    expect(mockImportedGetMask).not.toHaveBeenCalled();

    // hasImages / hasMasks honor vfsMediaAdapter.
    expect(manager.hasImages()).toBe(true);
    expect(manager.hasMasks()).toBe(true);

    // Prefetch routes mixed names cleanly.
    await manager.prefetchImages(['bound.jpg', 'added/extra.jpg'], 2);
    expect(mockImportedGetImage).toHaveBeenCalledTimes(2);

    // Updating mediaLayer stays live for the same scene (reads updated catalog).
    currentState = { ...state, mediaLayer: makeMediaLayer([]) };
    expect(manager.isImageKnownMissing('added/extra.jpg')).toBe(true);
    expect(manager.hasMasks()).toBe(false);

    // Replacing sceneVfs invalidates obsolete manager reads via isCurrent().
    currentState = { ...state, sceneVfs: makeMockVfs(new Map()) };
    expect(await manager.getImage('added/extra.jpg')).toBeNull();
    expect(manager.getImageSync('added/extra.jpg')).toBeUndefined();
    expect(manager.getMaskSync('added/extra.jpg')).toBeUndefined();
  });

  it('falls back to vfsMediaAdapter for auto-merged masks on bound imported images', async () => {
    const boundPath = assertVfsPath('images/bound.jpg');
    const mergedMaskPath = assertVfsPath('masks/bound.png');
    const mergedMask = makeFile('merged-mask', 'bound.png', 'image/png');

    const vfs = makeMockVfs(new Map<VfsPath, File>([[mergedMaskPath, mergedMask]]));
    const cameraImport = {
      bindings: new Map<string, { sourceImagePath: string }>([
        ['bound.jpg', { sourceImagePath: 'images/bound.jpg' }],
      ]),
    };
    const mediaLayer = makeMediaLayer(
      [
        {
          path: boundPath,
          registeredName: 'bound.jpg',
          orientation: 1,
          sourceKind: 'photo',
          registrationStatus: 'registered',
          mask: { path: mergedMaskPath, kind: 'file', role: 'validity', invert: false },
        },
      ],
      true,
    );

    const state = makeState({
      sourceType: 'local',
      loadedFiles: { cameraImport } as unknown as LoadedFiles,
      sceneVfs: vfs,
      mediaLayer,
    });
    const manager = new DatasetManager(() => state, () => state);
    mockImportedGetMask.mockResolvedValueOnce(null);
    mockImportedGetMaskSync.mockReturnValueOnce(undefined);

    expect(await manager.getMask('bound.jpg')).toBe(mergedMask);
    expect(manager.getMaskSync('bound.jpg')).toBe(mergedMask);
  });

  it('coalesces concurrent in-flight image and mask requests and keeps surviving waiters alive on abort', async () => {
    const imgPath = assertVfsPath('images/shared.jpg');
    const maskPath = assertVfsPath('masks/shared.png');
    const imgFile = makeFile('shared-img', 'shared.jpg');
    const maskFile = makeFile('shared-mask', 'shared.png', 'image/png');
    const deferredImg = Promise.withResolvers<File | null>();
    const deferredMask = Promise.withResolvers<File | null>();

    const readFileSpy = vi.fn(async (path: VfsPath, options?: VfsReadOptions) => {
      if (options?.signal?.aborted) return null;
      if (path === imgPath) return deferredImg.promise;
      if (path === maskPath) return deferredMask.promise;
      return null;
    });
    const vfs = {
      ...makeMockVfs(new Map()),
      readFile: readFileSpy,
      readFileSpy,
    };
    const mediaLayer = makeMediaLayer([{
      path: imgPath,
      registeredName: 'images/shared.jpg',
      orientation: 1,
      sourceKind: 'photo',
      registrationStatus: 'registered',
      mask: { path: maskPath, kind: 'file', role: 'validity', invert: false },
    }]);
    const state = makeState({ sceneVfs: vfs, mediaLayer });

    const abortA = new AbortController();
    const abortB = new AbortController();
    const pA = vfsMediaAdapter.getImage(state, 'images/shared.jpg', { signal: abortA.signal });
    const pB = vfsMediaAdapter.getImage(state, 'images/shared.jpg', { signal: abortB.signal });
    expect(readFileSpy).toHaveBeenCalledTimes(1);

    // Aborting waiter A resolves A to null without aborting the shared read for waiter B.
    abortA.abort();
    expect(await pA).toBeNull();
    const sharedSignal = readFileSpy.mock.calls[0][1]?.signal;
    expect(sharedSignal?.aborted).toBe(false);

    deferredImg.resolve(imgFile);
    expect(await pB).toBe(imgFile);

    // Concurrent mask requests coalesce to a single readFile call.
    const mA = vfsMediaAdapter.getMask(state, 'images/shared.jpg');
    const mB = vfsMediaAdapter.getMask(state, 'images/shared.jpg');
    expect(readFileSpy).toHaveBeenCalledTimes(2);
    deferredMask.resolve(maskFile);
    expect(await mA).toBe(maskFile);
    expect(await mB).toBe(maskFile);
  });

  it('skips recompression for files served from overlay or dropped local mounts on remote scenes', async () => {
    const bigBytes = new Uint8Array(600 * 1024);
    const overlayFile = makeFile(bigBytes, 'overlay.png', 'image/png');
    const droppedFile = makeFile(bigBytes, 'dropped.png', 'image/png');
    const overlayPath = assertVfsPath('media/video/overlay.png');
    const droppedPath = assertVfsPath('added/dropped.png');

    const droppedMount = createDroppedFilesMount(
      new Map<string, File>([['dropped.png', droppedFile]]),
      { id: 'dropped-local' },
    );
    const overlay = {
      stat: vi.fn(async (path: VfsPath) => (path === overlayPath ? { path, size: overlayFile.size, kind: 'file' as const } : null)),
    } as unknown as SceneVfs['overlay'];
    const vfs: SceneVfs = {
      ...makeMockVfs(
        new Map<VfsPath, File>([
          [overlayPath, overlayFile],
          [droppedPath, droppedFile],
        ]),
        [{ mountPoint: assertVfsPath('added'), mount: droppedMount }],
      ),
      overlay,
    };
    const mediaLayer = makeMediaLayer([
      {
        path: overlayPath,
        registeredName: overlayPath,
        orientation: 1,
        sourceKind: 'video-frame',
        registrationStatus: 'unposed',
      },
      {
        path: droppedPath,
        registeredName: droppedPath,
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'unposed',
      },
    ]);
    const state = makeState({ sourceType: 'url', sceneVfs: vfs, mediaLayer });

    expect(await vfsMediaAdapter.getImage(state, overlayPath)).toBe(overlayFile);
    expect(await vfsMediaAdapter.getImage(state, droppedPath)).toBe(droppedFile);
    expect(mockCompressAndResizeToJpeg).not.toHaveBeenCalled();
  });

  it('tracks stats, evicts entries (including masksOnly), and clears all caches', async () => {
    const imgPath = assertVfsPath('images/a.jpg');
    const maskPath = assertVfsPath('masks/a.png');
    const imgFile = makeFile('image-bytes', 'a.jpg');
    const maskFile = makeFile('mask-bytes', 'a.png', 'image/png');
    const vfs = makeMockVfs(new Map<VfsPath, File>([
      [imgPath, imgFile],
      [maskPath, maskFile],
    ]));
    const mediaLayer = makeMediaLayer([{
      path: imgPath,
      registeredName: 'images/a.jpg',
      orientation: 1,
      sourceKind: 'photo',
      registrationStatus: 'registered',
      mask: { path: maskPath, kind: 'file', role: 'validity', invert: false },
    }]);
    const state = makeState({ sceneVfs: vfs, mediaLayer });

    await vfsMediaAdapter.getImage(state, 'images/a.jpg');
    await vfsMediaAdapter.getMask(state, 'images/a.jpg');
    expect(getVfsMediaCacheStats()).toEqual({
      images: { count: 1, sizeBytes: imgFile.size },
      masks: { count: 1, sizeBytes: maskFile.size },
    });

    evictVfsMediaEntries([maskPath], { masksOnly: true });
    expect(getVfsMediaCacheStats()).toEqual({
      images: { count: 1, sizeBytes: imgFile.size },
      masks: { count: 0, sizeBytes: 0 },
    });
    expect(vfsMediaAdapter.getImageSync(state, 'images/a.jpg')).toBe(imgFile);
    expect(vfsMediaAdapter.getMaskSync(state, 'images/a.jpg')).toBeUndefined();

    clearVfsMediaCaches();
    expect(getVfsMediaCacheStats()).toEqual({
      images: { count: 0, sizeBytes: 0 },
      masks: { count: 0, sizeBytes: 0 },
    });
  });

  it('reuses cached URL and ZIP display images without hitting vfs.readFile when effectivePath is unset', async () => {
    const imgPath = assertVfsPath('images/cached.jpg');
    const urlCached = makeFile('url-cached', 'cached.jpg');
    const zipCached = makeFile('zip-cached', 'cached.jpg');
    const vfs = makeMockVfs(new Map<VfsPath, File>());
    const readSpy = vi.spyOn(vfs, 'readFile');
    const mediaLayer = makeMediaLayer([{
      path: imgPath,
      registeredName: 'images/cached.jpg',
      orientation: 1,
      sourceKind: 'photo',
      registrationStatus: 'registered',
    }]);

    mockGetUrlImageCached.mockReturnValueOnce(urlCached);
    const urlState = makeState({
      sourceType: 'url',
      imageUrlBase: 'https://example.com/',
      sceneVfs: vfs,
      mediaLayer,
    });
    expect(await vfsMediaAdapter.getImage(urlState, 'images/cached.jpg')).toBe(urlCached);

    mockGetZipImageCached.mockReturnValueOnce(zipCached);
    const zipState = makeState({
      sourceType: 'zip',
      sceneVfs: vfs,
      mediaLayer,
    });
    expect(await vfsMediaAdapter.getImage(zipState, 'images/cached.jpg')).toBe(zipCached);
    expect(readSpy).not.toHaveBeenCalled();

    // EXIF-baked effectivePath must bypass legacy display caches and read the VFS overlay.
    const bakedPath = assertVfsPath('media/baked/cached.jpg');
    const bakedFile = makeFile('baked', 'cached.jpg');
    const bakedVfs = makeMockVfs(new Map<VfsPath, File>([[bakedPath, bakedFile]]));
    mockGetUrlImageCached.mockReturnValueOnce(urlCached);
    const bakedLayer = makeMediaLayer([{
      path: imgPath,
      effectivePath: bakedPath,
      registeredName: 'images/cached.jpg',
      orientation: 1,
      sourceKind: 'photo',
      registrationStatus: 'registered',
    }]);
    expect(await vfsMediaAdapter.getImage({ ...urlState, sceneVfs: bakedVfs, mediaLayer: bakedLayer }, 'images/cached.jpg')).toBe(bakedFile);
  });
});
