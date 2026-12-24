import { getActiveMediaEntries, type MediaEntry, type MediaLayer } from '../store/sceneLayers';
import { compressAndResizeToJpeg } from '../utils/imageFileCompression';
import { getUrlImageCached } from '../utils/urlImageFiles';
import { getZipImageCached } from '../utils/zipImageFiles';
import type { DroppedFilesMount } from '../vfs/droppedFilesMount';
import { VFS_ROOT, hasPrefixVfsPath, stripPrefixVfsPath } from '../vfs/paths';
import type { SceneVfs, VfsMountKind, VfsPath } from '../vfs/types';
import type { DatasetSourceAdapter } from './datasetSourceAdapters';
import { alphaMask } from './importers/importedMedia';
import type { DatasetAccessOptions, DatasetState } from './types';
import { createUrlFileCache } from './urlFileCache';

const DISPLAY_CACHE_BUDGET_BYTES = 64 * 1024 * 1024;
const MASK_CACHE_BUDGET_BYTES = 32 * 1024 * 1024;
const REMOTE_COMPRESSION_THRESHOLD_BYTES = 512 * 1024;
const LOCAL_MOUNT_KINDS = new Set<VfsMountKind>(['overlay', 'dropped', 'local-dir']);

interface InFlightEntry {
  readonly promise: Promise<File | null>;
  readonly controller: AbortController;
  waiters: number;
}

interface VfsCacheState {
  readonly displayCache: ReturnType<ReturnType<typeof createUrlFileCache>['scope']>;
  readonly maskCache: ReturnType<ReturnType<typeof createUrlFileCache>['scope']>;
  readonly displayKeys: Set<string>;
  readonly maskKeys: Set<string>;
  readonly opaque: Set<string>;
  readonly inFlightImages: Map<string, InFlightEntry>;
  readonly inFlightMasks: Map<string, InFlightEntry>;
  readonly keyGenerations: Map<string, number>;
  clearGeneration: number;
}

export interface VfsMediaCacheStats {
  readonly images: { count: number; sizeBytes: number };
  readonly masks: { count: number; sizeBytes: number };
}

export interface EvictVfsMediaOptions {
  readonly masksOnly?: boolean;
}

const vfsCaches = new WeakMap<SceneVfs, VfsCacheState>();
const activeCaches = new Set<WeakRef<VfsCacheState>>();
const mediaIndexes = new WeakMap<MediaLayer, Map<string, MediaEntry>>();

function forEachLiveCache(visit: (cache: VfsCacheState) => void): void {
  for (const ref of activeCaches) {
    const cache = ref.deref();
    if (!cache) {
      activeCaches.delete(ref);
      continue;
    }
    visit(cache);
  }
}

function getVfsCache(vfs: SceneVfs): VfsCacheState {
  let state = vfsCaches.get(vfs);
  if (!state) {
    state = {
      displayCache: createUrlFileCache(DISPLAY_CACHE_BUDGET_BYTES).scope('display'),
      maskCache: createUrlFileCache(MASK_CACHE_BUDGET_BYTES).scope('mask'),
      displayKeys: new Set(),
      maskKeys: new Set(),
      opaque: new Set(),
      inFlightImages: new Map(),
      inFlightMasks: new Map(),
      keyGenerations: new Map(),
      clearGeneration: 0,
    };
    vfsCaches.set(vfs, state);
    activeCaches.add(new WeakRef(state));
  }
  return state;
}

function bumpKeyGeneration(cache: VfsCacheState, key: string): void {
  cache.keyGenerations.set(key, (cache.keyGenerations.get(key) ?? 0) + 1);
}

function keyMatchesTargets(key: string, targets: ReadonlySet<string>): boolean {
  const sep = key.indexOf('::');
  if (sep < 0) return targets.has(key);
  return targets.has(key.slice(0, sep)) || targets.has(key.slice(sep + 2));
}

function abortAndDeleteInFlight(map: Map<string, InFlightEntry>, key: string): void {
  const entry = map.get(key);
  if (!entry) return;
  map.delete(key);
  entry.controller.abort();
}

export function clearVfsMediaCaches(): void {
  forEachLiveCache((cache) => {
    cache.clearGeneration += 1;
    cache.displayCache.clear();
    cache.maskCache.clear();
    cache.displayKeys.clear();
    cache.maskKeys.clear();
    cache.opaque.clear();
    const pendingImages = Array.from(cache.inFlightImages.values());
    cache.inFlightImages.clear();
    for (const entry of pendingImages) entry.controller.abort();
    const pendingMasks = Array.from(cache.inFlightMasks.values());
    cache.inFlightMasks.clear();
    for (const entry of pendingMasks) entry.controller.abort();
    cache.keyGenerations.clear();
  });
}

export function evictVfsMediaEntries(
  targets: Iterable<string>,
  options?: EvictVfsMediaOptions,
): void {
  const targetSet = targets instanceof Set ? targets : new Set(targets);
  if (targetSet.size === 0) return;
  const masksOnly = options?.masksOnly ?? false;

  forEachLiveCache((cache) => {
    if (!masksOnly) {
      for (const key of cache.displayKeys) {
        if (cache.displayCache.peek?.(key) === undefined) {
          cache.displayKeys.delete(key);
          continue;
        }
        if (keyMatchesTargets(key, targetSet)) {
          cache.displayCache.delete(key);
          cache.displayKeys.delete(key);
          bumpKeyGeneration(cache, key);
          abortAndDeleteInFlight(cache.inFlightImages, key);
        }
      }
      for (const key of cache.inFlightImages.keys()) {
        if (keyMatchesTargets(key, targetSet)) {
          bumpKeyGeneration(cache, key);
          abortAndDeleteInFlight(cache.inFlightImages, key);
        }
      }
    }

    for (const key of cache.maskKeys) {
      if (cache.maskCache.peek?.(key) === undefined) {
        cache.maskKeys.delete(key);
        continue;
      }
      if (keyMatchesTargets(key, targetSet)) {
        cache.maskCache.delete(key);
        cache.maskKeys.delete(key);
        bumpKeyGeneration(cache, key);
        abortAndDeleteInFlight(cache.inFlightMasks, key);
      }
    }

    for (const key of cache.opaque) {
      if (keyMatchesTargets(key, targetSet)) {
        cache.opaque.delete(key);
        bumpKeyGeneration(cache, key);
        abortAndDeleteInFlight(cache.inFlightMasks, key);
      }
    }

    for (const key of cache.inFlightMasks.keys()) {
      if (keyMatchesTargets(key, targetSet)) {
        bumpKeyGeneration(cache, key);
        abortAndDeleteInFlight(cache.inFlightMasks, key);
      }
    }
  });
}

export function getVfsMediaCacheStats(): VfsMediaCacheStats {
  let imageCount = 0;
  let imageBytes = 0;
  let maskCount = 0;
  let maskBytes = 0;

  forEachLiveCache((cache) => {
    const displayStats = cache.displayCache.getStats();
    imageCount += displayStats.count;
    imageBytes += displayStats.sizeBytes;
    const maskStats = cache.maskCache.getStats();
    maskCount += maskStats.count;
    maskBytes += maskStats.sizeBytes;
  });

  return {
    images: { count: imageCount, sizeBytes: imageBytes },
    masks: { count: maskCount, sizeBytes: maskBytes },
  };
}

function getMediaIndex(layer: MediaLayer): Map<string, MediaEntry> {
  let index = mediaIndexes.get(layer);
  if (index) return index;

  const active = getActiveMediaEntries(layer);
  index = new Map<string, MediaEntry>();

  // Priority order: effectiveName > registeredName > path.
  for (const entry of active) {
    if (entry.effectiveName !== undefined && !index.has(entry.effectiveName)) {
      index.set(entry.effectiveName, entry);
    }
  }
  for (const entry of active) {
    if (!index.has(entry.registeredName)) {
      index.set(entry.registeredName, entry);
    }
  }
  for (const entry of active) {
    if (!index.has(entry.path)) {
      index.set(entry.path, entry);
    }
  }

  mediaIndexes.set(layer, index);
  return index;
}

function resolveEntry(state: DatasetState, imageName: string): MediaEntry | undefined {
  if (!state.mediaLayer) return undefined;
  return getMediaIndex(state.mediaLayer).get(imageName);
}

function resolveEffectivePath(entry: MediaEntry): VfsPath {
  return entry.effectivePath ?? entry.path;
}

function cacheKey(imageName: string, path: VfsPath): string {
  return `${imageName}::${path}`;
}

function peekDroppedMountFile(vfs: SceneVfs, targetPath: VfsPath): File | undefined {
  for (let i = vfs.mounts.length - 1; i >= 0; i -= 1) {
    const layer = vfs.mounts[i];
    if (layer.mount.kind !== 'dropped') continue;
    if (!('getSyncFile' in layer.mount) || typeof layer.mount.getSyncFile !== 'function') continue;

    const relPath = layer.mountPoint !== VFS_ROOT
      ? stripPrefixVfsPath(targetPath, layer.mountPoint)
      : targetPath;
    if (relPath === null) continue;

    const file = (layer.mount as DroppedFilesMount).getSyncFile(relPath);
    if (file) return file;
  }
  return undefined;
}

async function isServedFromLocalMount(
  vfs: SceneVfs,
  targetPath: VfsPath,
  signal?: AbortSignal,
): Promise<boolean> {
  if (vfs.overlay && typeof vfs.overlay.stat === 'function') {
    const overlayStat = await vfs.overlay.stat(targetPath, signal).catch(() => null);
    if (overlayStat !== null) return true;
  }
  const hasLocalMount = vfs.mounts.some(
    (layer) => LOCAL_MOUNT_KINDS.has(layer.mount.kind)
      && hasPrefixVfsPath(targetPath, layer.mountPoint),
  );
  if (!hasLocalMount) return false;

  for (let i = vfs.mounts.length - 1; i >= 0; i -= 1) {
    const layer = vfs.mounts[i];
    if (!hasPrefixVfsPath(targetPath, layer.mountPoint)) continue;
    const relPath = stripPrefixVfsPath(targetPath, layer.mountPoint);
    if (relPath === null) continue;
    const mountStat = await layer.mount.stat(relPath, signal).catch(() => null);
    if (mountStat !== null) return LOCAL_MOUNT_KINDS.has(layer.mount.kind);
  }
  return false;
}

function awaitInFlightWaiter(
  inFlightMap: Map<string, InFlightEntry>,
  key: string,
  entry: InFlightEntry,
  signal?: AbortSignal,
): Promise<File | null> {
  if (!signal) {
    entry.waiters += 1;
    return entry.promise.finally(() => {
      entry.waiters -= 1;
    });
  }
  if (signal.aborted) {
    return Promise.resolve(null);
  }

  entry.waiters += 1;
  return new Promise<File | null>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      entry.waiters -= 1;
      if (entry.waiters === 0) {
        if (inFlightMap.get(key) === entry) {
          inFlightMap.delete(key);
        }
        entry.controller.abort();
      }
      resolve(null);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    entry.promise.then(
      (file) => {
        signal.removeEventListener('abort', onAbort);
        if (settled) return;
        settled = true;
        entry.waiters -= 1;
        resolve(signal.aborted ? null : file);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        if (settled) return;
        settled = true;
        entry.waiters -= 1;
        if (signal.aborted) resolve(null);
        else reject(error);
      },
    );
  });
}

function coalesceInFlight(
  inFlightMap: Map<string, InFlightEntry>,
  key: string,
  options: DatasetAccessOptions | undefined,
  start: (sharedOptions: DatasetAccessOptions | undefined) => Promise<File | null>,
): Promise<File | null> {
  if (options?.signal?.aborted) return Promise.resolve(null);

  let entry = inFlightMap.get(key);
  if (!entry) {
    const controller = new AbortController();
    const sharedOptions = options
      ? (options.signal ? { ...options, signal: controller.signal } : options)
      : undefined;
    const created: InFlightEntry = {
      controller,
      waiters: 0,
      promise: Promise.resolve(null),
    };
    const promise = start(sharedOptions).finally(() => {
      if (inFlightMap.get(key) === created) {
        inFlightMap.delete(key);
      }
    });
    // Keep identity aligned between the map entry and the finally cleanup closure.
    Object.assign(created, { promise });
    inFlightMap.set(key, created);
    entry = created;
  }

  return awaitInFlightWaiter(inFlightMap, key, entry, options?.signal);
}

export function hasVfsMediaEntry(state: DatasetState, imageName: string): boolean {
  return resolveEntry(state, imageName) !== undefined;
}

export const vfsMediaAdapter: Omit<DatasetSourceAdapter, 'prefetchImages'> = {
  async getOriginalImage(state, imageName, options) {
    if (!state.sceneVfs || options?.signal?.aborted) return null;
    const entry = resolveEntry(state, imageName);
    if (!entry) return null;
    return state.sceneVfs.readFile(resolveEffectivePath(entry), options);
  },

  async getImage(state, imageName, options) {
    const vfs = state.sceneVfs;
    if (!vfs || options?.signal?.aborted) return null;
    const entry = resolveEntry(state, imageName);
    if (!entry) return null;

    const targetPath = resolveEffectivePath(entry);
    const key = cacheKey(imageName, targetPath);
    const cache = getVfsCache(vfs);
    const cached = cache.displayCache.get(key);
    if (cached) return cached;

    if (!entry.effectivePath) {
      if ((state.sourceType === 'url' || state.sourceType === 'manifest') && (state.imageUrlBase || state.imageNameToUrl)) {
        const legacyCached = getUrlImageCached(imageName, state.imageUrlBase, state.imageNameToUrl?.[imageName]);
        if (legacyCached) return legacyCached;
      } else if (state.sourceType === 'zip') {
        const legacyCached = getZipImageCached(imageName);
        if (legacyCached) return legacyCached;
      }
    }

    return coalesceInFlight(cache.inFlightImages, key, options, async (sharedOptions) => {
      const startClearGen = cache.clearGeneration;
      const startKeyGen = cache.keyGenerations.get(key) ?? 0;

      const file = await vfs.readFile(targetPath, sharedOptions);
      if (!file || sharedOptions?.signal?.aborted) return null;

      let displayFile = file;
      const isRemoteOrArchive = state.sourceType === 'url'
        || state.sourceType === 'manifest'
        || state.sourceType === 'zip';
      if (isRemoteOrArchive && file.size > REMOTE_COMPRESSION_THRESHOLD_BYTES) {
        const localMount = await isServedFromLocalMount(vfs, targetPath, sharedOptions?.signal);
        if (sharedOptions?.signal?.aborted) return null;
        if (!localMount) {
          try {
            const compressed = await compressAndResizeToJpeg(file, file.name);
            if (sharedOptions?.signal?.aborted) return null;
            displayFile = compressed;
          } catch {
            if (sharedOptions?.signal?.aborted) return null;
            displayFile = file;
          }
        }
      }

      if (sharedOptions?.signal?.aborted) return null;
      if (
        cache.clearGeneration === startClearGen
        && (cache.keyGenerations.get(key) ?? 0) === startKeyGen
      ) {
        cache.displayCache.set(key, displayFile);
        cache.displayKeys.add(key);
      }
      return displayFile;
    });
  },

  getImageSync(state, imageName) {
    if (!state.sceneVfs) return undefined;
    const entry = resolveEntry(state, imageName);
    if (!entry) return undefined;

    const targetPath = resolveEffectivePath(entry);
    const key = cacheKey(imageName, targetPath);
    const cached = getVfsCache(state.sceneVfs).displayCache.get(key);
    if (cached) return cached;

    if (!entry.effectivePath) {
      return peekDroppedMountFile(state.sceneVfs, entry.path);
    }
    return undefined;
  },

  async getMask(state, imageName, options) {
    const vfs = state.sceneVfs;
    if (!vfs || options?.signal?.aborted) return null;
    const entry = resolveEntry(state, imageName);
    if (!entry?.mask) return null;

    const cache = getVfsCache(vfs);
    if (entry.mask.kind === 'alpha') {
      const key = cacheKey(imageName, resolveEffectivePath(entry));
      const cached = cache.maskCache.get(key);
      if (cached) return cached;
      if (cache.opaque.has(key)) return null;

      return coalesceInFlight(cache.inFlightMasks, key, options, async (sharedOptions) => {
        const startClearGen = cache.clearGeneration;
        const startKeyGen = cache.keyGenerations.get(key) ?? 0;

        const file = await vfsMediaAdapter.getOriginalImage(state, imageName, sharedOptions);
        if (!file || sharedOptions?.signal?.aborted) return null;

        const derived = await alphaMask(file, imageName, sharedOptions?.signal);
        if (sharedOptions?.signal?.aborted) return null;

        if (
          cache.clearGeneration === startClearGen
          && (cache.keyGenerations.get(key) ?? 0) === startKeyGen
        ) {
          if (derived) {
            cache.maskCache.set(key, derived);
            cache.maskKeys.add(key);
          } else {
            cache.opaque.add(key);
          }
        }
        return derived;
      });
    }

    const maskPath = entry.mask.path;
    if (!maskPath) return null;
    const key = cacheKey(imageName, maskPath);
    const cached = cache.maskCache.get(key);
    if (cached) return cached;

    return coalesceInFlight(cache.inFlightMasks, key, options, async (sharedOptions) => {
      const startClearGen = cache.clearGeneration;
      const startKeyGen = cache.keyGenerations.get(key) ?? 0;

      const file = await vfs.readFile(maskPath, sharedOptions);
      if (!file || sharedOptions?.signal?.aborted) return null;

      if (
        cache.clearGeneration === startClearGen
        && (cache.keyGenerations.get(key) ?? 0) === startKeyGen
      ) {
        cache.maskCache.set(key, file);
        cache.maskKeys.add(key);
      }
      return file;
    });
  },

  getMaskSync(state, imageName) {
    if (!state.sceneVfs) return undefined;
    const entry = resolveEntry(state, imageName);
    if (!entry?.mask) return undefined;

    const cache = getVfsCache(state.sceneVfs);
    if (entry.mask.kind === 'alpha') {
      return cache.maskCache.get(cacheKey(imageName, resolveEffectivePath(entry)));
    }

    if (!entry.mask.path) return undefined;
    const cached = cache.maskCache.get(cacheKey(imageName, entry.mask.path));
    if (cached) return cached;

    return peekDroppedMountFile(state.sceneVfs, entry.mask.path);
  },

  hasImages(state) {
    return getActiveMediaEntries(state.mediaLayer ?? null).length > 0;
  },

  hasMasks(state) {
    return Boolean(state.mediaLayer?.hasMasks);
  },
};
