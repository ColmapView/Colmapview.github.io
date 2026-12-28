/**
 * DatasetManager: Unified abstraction for accessing images and masks.
 *
 * Hides the complexity of different source types (local, url, manifest, zip)
 * behind a simple interface. Components no longer need to dispatch on sourceType.
 *
 * Usage:
 *   const dataset = useDataset();
 *   const file = await dataset.getImage(imageName);
 */

import type {
  DatasetAccessOptions,
  DatasetSource,
  DatasetState,
  DatasetStateReader,
} from './media/types';
import type { MediaEntry } from '../store/core/sceneLayers';
import type { ArchiveEntry } from '../archive/types';
import type { SceneVfs, VfsPath, VfsStat } from '../vfs/types';
import { buildImageUrl, getMaskPathVariants } from '../utils/imageFileLookupPolicy';
import { findZipEntry, getActiveZipImageIndex } from '../archive/zipArchiveState';
import { getDatasetSourceAdapter } from './media/datasetSourceAdapters';
import { importedSourceAdapter } from './importers/importedMedia';
import { getVfsMediaEntry, hasVfsMediaEntry, vfsMediaAdapter } from './vfsMediaAdapter';
import type { CameraVideoSource } from './video/types';
import { isSameDatasetIdentity } from './datasetIdentity';

export { isSameDatasetIdentity };

export type ResolvedMediaKind = 'image' | 'mask';

export type ResolvedMediaAsset =
  | {
      readonly backend: 'vfs';
      readonly kind: ResolvedMediaKind;
      readonly entry: MediaEntry;
      readonly path: VfsPath | undefined;
      readonly hasMask: boolean;
      readonly isRemoteOrArchive: boolean;
      readonly stat: (signal?: AbortSignal) => Promise<VfsStat | null>;
      readonly read: (options?: DatasetAccessOptions) => Promise<File | null>;
    }
  | {
      readonly backend: 'video';
      readonly kind: 'image';
      readonly source: CameraVideoSource | undefined;
      readonly read: (options?: DatasetAccessOptions) => Promise<File | null>;
    }
  | {
      readonly backend: 'remote';
      readonly kind: ResolvedMediaKind;
      readonly url: string | null;
      readonly maskUrlBase: string | null;
      readonly read: (options?: DatasetAccessOptions) => Promise<File | null>;
    }
  | {
      readonly backend: 'zip';
      readonly kind: ResolvedMediaKind;
      readonly entry: ArchiveEntry | undefined;
      readonly size: number | null;
      readonly hasActiveIndex: boolean;
      readonly read: (options?: DatasetAccessOptions) => Promise<File | null>;
    }
  | {
      readonly backend: 'local';
      readonly kind: ResolvedMediaKind;
      readonly read: (options?: DatasetAccessOptions) => Promise<File | null>;
    };

export function getDatasetMediaAdapter(state: DatasetState, imageName?: string) {
  const imported = state.loadedFiles?.cameraImport ?? state.loadedFiles?.nativeMedia;
  if (imported) {
    if (imageName !== undefined && !imported.bindings.has(imageName) && hasVfsMediaEntry(state, imageName)) {
      return vfsMediaAdapter;
    }
    return importedSourceAdapter;
  }
  if (state.sceneVfs && state.mediaLayer) return vfsMediaAdapter;
  return getDatasetSourceAdapter(state.sourceType);
}

export function datasetHasImages(state: DatasetState): boolean {
  return Boolean(state.loadedFiles?.videoFrames?.size)
    || vfsMediaAdapter.hasImages(state)
    || (getDatasetMediaAdapter(state)?.hasImages(state) ?? false);
}

export function datasetHasMasks(state: DatasetState): boolean {
  return vfsMediaAdapter.hasMasks(state)
    || (getDatasetMediaAdapter(state)?.hasMasks(state) ?? false);
}

export class DatasetManager {
  private readonly getState: DatasetStateReader;
  private readonly getCurrentState: DatasetStateReader;
  private readonly isBound: boolean;
  private latchedSceneVfs: SceneVfs | null = null;

  constructor(getState: DatasetStateReader, getCurrentState: DatasetStateReader = getState) {
    this.getState = getState;
    this.getCurrentState = getCurrentState;
    this.isBound = getCurrentState !== getState;
  }

  // ===========================================================================
  // Source Info
  // ===========================================================================

  /** Get the current source type */
  getSourceType(): DatasetSource | null {
    return this.getState().sourceType;
  }

  /** Check if a dataset is loaded */
  isLoaded(): boolean {
    return this.getState().sourceType !== null;
  }

  private getSourceAdapter(state: DatasetState, imageName?: string) {
    return getDatasetMediaAdapter(state, imageName);
  }

  private resolveCurrentState(bound: DatasetState): DatasetState | null {
    const current = this.getCurrentState();
    const effectiveBound = this.isBound && bound.sceneVfs == null && this.latchedSceneVfs != null
      ? { ...bound, sceneVfs: this.latchedSceneVfs }
      : bound;
    if (!isSameDatasetIdentity(effectiveBound, current)) return null;
    if (this.isBound && bound.sceneVfs == null && current.sceneVfs != null && this.latchedSceneVfs == null) {
      this.latchedSceneVfs = current.sceneVfs;
    }
    return current;
  }

  private isCurrent(state: DatasetState): boolean {
    return this.resolveCurrentState(state) !== null;
  }

  /** All sources honor File|null settlement and suppress failures from obsolete scenes. */
  private async readMedia(method: 'getImage' | 'getOriginalImage' | 'getMask', name: string, options?: DatasetAccessOptions): Promise<File | null> {
    const bound = this.getState();
    const active = this.resolveCurrentState(bound);
    if (options?.signal?.aborted || !active) return null;
    const onError: NonNullable<DatasetAccessOptions['onError']> = error => {
      if (this.isCurrent(bound)) {
        try { options?.onError?.(error); } catch { /* A notification must not reject the media read. */ }
      }
    };
    try {
      const access = options?.onError ? { ...options, onError } : options;
      const video = active.loadedFiles?.videoFrames;
      const adapter = this.getSourceAdapter(active, name);
      let file = method !== 'getMask' && video?.has(name) ? await video.getImage(name,
        method === 'getOriginalImage' ? { ...access, priority: access?.priority ?? 'metric' } : access)
        : await adapter?.[method](active, name, access);
      if (
        method === 'getMask'
        && !file
        && !options?.signal?.aborted
        && adapter === importedSourceAdapter
        && active.sceneVfs
        && active.mediaLayer
        && hasVfsMediaEntry(active, name)
      ) {
        file = await vfsMediaAdapter.getMask(active, name, access);
      }
      return !options?.signal?.aborted && this.isCurrent(bound) ? file ?? null : null;
    } catch (error) {
      onError({ kind: options?.signal?.aborted ? 'aborted' : 'network', message: error instanceof Error ? error.message : 'Media read failed.' });
      return null;
    }
  }

  // ===========================================================================
  // Unified Image Access
  // ===========================================================================

  /**
   * Get an image file by name (async).
   * Handles local/url/zip internally based on source type.
   *
   * @param imageName - Image name from COLMAP (e.g., "camera_123/00.png")
   * @returns The image File or null if not found/failed
   */
  async getImage(imageName: string, options?: DatasetAccessOptions): Promise<File | null> {
    return this.readMedia('getImage', imageName, options);
  }

  /**
   * Get an original image file for exports and metric computations.
   * Unlike getImage(), URL and ZIP sources bypass the resized/lossy display cache.
   *
   * @param imageName - Image name from COLMAP
   * @returns The original image File or null if not found/failed
   */
  async getOriginalImage(imageName: string, options?: DatasetAccessOptions): Promise<File | null> {
    return this.readMedia('getOriginalImage', imageName, options);
  }

  getMetricImage(imageName: string, options?: DatasetAccessOptions): Promise<File | null> {
    return this.getOriginalImage(imageName, { ...options, priority: options?.priority ?? 'metric' });
  }

  /**
   * Get a cached image file synchronously.
   * Returns undefined if not in cache (does not trigger fetch).
   * Useful for render loops where async is not allowed.
   *
   * @param imageName - Image name from COLMAP
   * @returns The cached File or undefined
   */
  getImageSync(imageName: string): File | undefined {
    const active = this.resolveCurrentState(this.getState());
    if (!active) return undefined;
    return active.loadedFiles?.videoFrames?.has(imageName) ? active.loadedFiles.videoFrames.getImageSync(imageName)
      : this.getSourceAdapter(active, imageName)?.getImageSync(active, imageName);
  }

  /** Metadata only: opening camera details does not start video playback or download. */
  getVideoSource(imageName: string): CameraVideoSource | undefined {
    const active = this.resolveCurrentState(this.getState());
    return active ? active.loadedFiles?.videoFrames?.getSource(imageName) : undefined;
  }

  // ===========================================================================
  // Unified Mask Access
  // ===========================================================================

  /**
   * Get a mask file for an image (async).
   * Handles local/url/zip internally based on source type.
   *
   * @param imageName - Image name from COLMAP (e.g., "camera_123/00.png")
   * @returns The mask File or null if not found/failed
   */
  async getMask(imageName: string, options?: DatasetAccessOptions): Promise<File | null> {
    return this.readMedia('getMask', imageName, options);
  }

  /**
   * Get a cached mask file synchronously.
   * For local source, masks are always available.
   * For url/zip, returns undefined if not fetched (masks are not pre-cached).
   *
   * @param imageName - Image name from COLMAP
   * @returns The cached File or undefined
   */
  getMaskSync(imageName: string): File | undefined {
    const active = this.resolveCurrentState(this.getState());
    if (!active) return undefined;
    const adapter = this.getSourceAdapter(active, imageName);
    const mask = adapter?.getMaskSync(active, imageName);
    if (!mask && adapter === importedSourceAdapter && active.sceneVfs && active.mediaLayer && hasVfsMediaEntry(active, imageName)) {
      return vfsMediaAdapter.getMaskSync(active, imageName);
    }
    return mask;
  }

  // ===========================================================================
  // Batch Operations
  // ===========================================================================

  /**
   * Prefetch multiple images into cache.
   * Useful for preloading visible frustum images.
   *
   * @param imageNames - Array of image names to prefetch
   * @param concurrency - Number of concurrent fetches (default: 5)
   */
  async prefetchImages(imageNames: string[], concurrency: number = 5, options?: DatasetAccessOptions): Promise<void> {
    const bound = this.getState();
    const active = this.resolveCurrentState(bound);
    if (!active) return;
    if (
      active.loadedFiles?.cameraImport
      || active.loadedFiles?.nativeMedia
      || active.loadedFiles?.videoFrames
      || (active.sceneVfs && active.mediaLayer)
    ) {
      const batch=Math.max(1,Math.min(8,Math.floor(concurrency)||1));
      for (let index=0;index<imageNames.length;index+=batch) {
        if (options?.signal?.aborted || !this.isCurrent(bound)) return;
        await Promise.all(imageNames.slice(index,index+batch).map(name=>this.getImage(name,{...options,priority:options?.priority ?? 'prefetch'})));
      }
      return;
    }
    await getDatasetSourceAdapter(active.sourceType)?.prefetchImages(active, imageNames, concurrency, options);
  }

  // ===========================================================================
  // State Queries
  // ===========================================================================

  /** A completed import found no photo binding; an uncached URL is not known missing. */
  isImageKnownMissing(imageName: string): boolean {
    const state = this.resolveCurrentState(this.getState()) ?? this.getState();
    if (state.loadedFiles?.videoFrames?.has(imageName)) return false;
    if (hasVfsMediaEntry(state, imageName)) return false;
    if (state.loadedFiles?.videoFrames?.exclusive) return true;
    const media = state.loadedFiles?.cameraImport ?? state.loadedFiles?.nativeMedia;
    return media !== undefined && !media.bindings.has(imageName);
  }

  /** O(1) lookup of the active MediaEntry from the WeakMap-cached mediaLayer index. */
  getMediaEntry(imageName: string): MediaEntry | undefined {
    const active = this.resolveCurrentState(this.getState());
    if (!active) return undefined;
    return getVfsMediaEntry(active, imageName);
  }

  /**
   * Resolve the authoritative backend, metadata, and reader for an image or mask
   * asset without exposing source-dispatching internals to callers.
   */
  resolveMediaAsset(imageName: string, kind: ResolvedMediaKind): ResolvedMediaAsset | null {
    const active = this.resolveCurrentState(this.getState());
    if (!active) return null;

    const read = (options?: DatasetAccessOptions) =>
      kind === 'mask' ? this.getMask(imageName, options) : this.getOriginalImage(imageName, options);

    if (active.sceneVfs && active.mediaLayer) {
      const entry = getVfsMediaEntry(active, imageName);
      if (entry && (kind === 'image' || Boolean(entry.mask))) {
        const path = kind === 'mask'
          ? (entry.mask?.kind === 'file' ? entry.mask.path : undefined)
          : (entry.effectivePath ?? entry.path);
        const vfs = active.sceneVfs;
        const isRemoteOrArchive = active.sourceType === 'url'
          || active.sourceType === 'manifest'
          || active.sourceType === 'zip';
        return {
          backend: 'vfs',
          kind,
          entry,
          path,
          hasMask: Boolean(entry.mask),
          isRemoteOrArchive,
          stat: (signal) => path ? vfs.stat(path, signal).catch(() => null) : Promise.resolve(null),
          read,
        };
      }
    }

    if (kind === 'image' && active.loadedFiles?.videoFrames?.has(imageName)) {
      return {
        backend: 'video',
        kind: 'image',
        source: active.loadedFiles.videoFrames.getSource(imageName),
        read,
      };
    }

    if (active.sourceType === 'url' || active.sourceType === 'manifest') {
      const url = kind === 'image'
        ? (active.imageNameToUrl?.[imageName]
          || (active.imageUrlBase ? buildImageUrl(active.imageUrlBase, imageName).url : null))
        : null;
      return {
        backend: 'remote',
        kind,
        url,
        maskUrlBase: kind === 'mask' ? active.maskUrlBase : null,
        read,
      };
    }

    if (active.sourceType === 'zip') {
      const index = getActiveZipImageIndex();
      const entry = index
        ? (kind === 'mask' ? getMaskPathVariants(imageName) : [imageName])
          .map((variant) => findZipEntry(variant, index))
          .find(Boolean)
        : undefined;
      return {
        backend: 'zip',
        kind,
        entry: entry ?? undefined,
        size: entry?.size ?? null,
        hasActiveIndex: index !== null,
        read,
      };
    }

    return {
      backend: 'local',
      kind,
      read,
    };
  }

  /** Check if the dataset has images available */
  hasImages(): boolean {
    const state = this.resolveCurrentState(this.getState()) ?? this.getState();
    return datasetHasImages(state);
  }

  /** Check if the dataset has masks available */
  hasMasks(): boolean {
    const state = this.resolveCurrentState(this.getState()) ?? this.getState();
    return datasetHasMasks(state);
  }
}
