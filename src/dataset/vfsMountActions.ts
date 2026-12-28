import { imageResourceUrl } from './importers/sourcePaths';
import {
  buildMediaLayerFromBindings,
  buildMediaLayerFromVfs,
} from './mediaCatalog';
import {
  useReconstructionStore,
  type ReconstructionSourceType,
} from '../store/stores/reconstructionStore';
import {
  createEmptyMediaLayer,
  type MediaEntry,
  type MediaLayer,
} from '../store/core/sceneLayers';
import type { LoadedFiles, Reconstruction } from '../types/colmap';
import { fetchDatasetResource } from '../utils/fetchDatasetResource';
import { collectImageFiles, getImageFile, getMaskFile } from '../utils/imageFileUtils';
import {
  buildImageUrl,
  isAuxiliaryImagePath,
  isDatasetMaskImagePath,
  isImageFile,
  isMaskImagePath,
} from '../utils/imageFileLookupPolicy';
import { getActiveZipArchive } from '../archive/zipArchiveState';
import {
  VFS_ROOT,
  createArchiveEntriesMount,
  createArchiveMount,
  createDroppedFilesMount,
  createUrlTableMount,
  detectNormalizedCollisions,
  normalizeVfsPath,
  openReadOnlySceneVfs,
  openSceneVfs,
  type ExternalUrlBinding,
  type SceneVfs,
  type SourceProvenance,
  type SourceProvenanceKind,
  type VfsPath,
} from '../vfs';
import { compareVfsPaths } from '../vfs/mountUtils';

let mountSequence = 0;

export function nextDroppedMountId(prefix: string): string {
  mountSequence += 1;
  return `${prefix}-${Date.now()}-${mountSequence}`;
}

export function normalizeSlashes(path: string): string {
  return path.replace(/\\/g, '/');
}

export function formatPhotoVideoMessage(
  verb: string,
  photoCount: number,
  pendingVideoCount: number,
  suffix = '',
): string {
  if (photoCount === 0 && pendingVideoCount > 0) {
    return `${verb} ${pendingVideoCount} video(s) available to extract${suffix}`;
  }
  const videoClause = pendingVideoCount > 0
    ? ` (${pendingVideoCount} video(s) available to extract)`
    : '';
  return `${verb} ${photoCount} photos${videoClause}${suffix}`;
}

export function provenanceKindForSourceType(sourceType: ReconstructionSourceType): SourceProvenanceKind {
  switch (sourceType) {
    case 'zip':
      return 'local-archive';
    case 'url':
      return 'remote-url';
    case 'manifest':
      return 'manifest';
    case 'local':
    default:
      return 'dropped';
  }
}

export function buildFallbackMediaLayer(loadedFiles: LoadedFiles | null): MediaLayer {
  if (loadedFiles?.cameraImport?.bindings.size) {
    return buildMediaLayerFromBindings(loadedFiles.cameraImport.bindings);
  }
  if (loadedFiles?.nativeMedia?.bindings.size) {
    return buildMediaLayerFromBindings(
      loadedFiles.nativeMedia.bindings,
      loadedFiles.nativeMedia.nativeMasks,
    );
  }
  return createEmptyMediaLayer();
}

function unguardedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return fetchDatasetResource(url, undefined, init);
}

async function mountExistingSourceOntoVfs(
  vfs: SceneVfs,
  state: ReturnType<typeof useReconstructionStore.getState>,
  signal?: AbortSignal,
): Promise<boolean> {
  const imported = state.loadedFiles?.cameraImport ?? state.loadedFiles?.nativeMedia;
  if (imported) {
    if (imported.source.kind === 'local') {
      vfs.mountLayer(
        createDroppedFilesMount(imported.source.files, { id: nextDroppedMountId('existing-imported') }),
        VFS_ROOT,
      );
      return true;
    }
    if (imported.source.kind === 'archive') {
      vfs.mountLayer(
        createArchiveEntriesMount(imported.source.entries, { id: nextDroppedMountId('existing-archive-entries') }),
        VFS_ROOT,
      );
      return true;
    }
    if (imported.source.kind === 'url') {
      if (imported.source.archiveEntries) {
        vfs.mountLayer(
          createArchiveEntriesMount(imported.source.archiveEntries, { id: nextDroppedMountId('existing-url-archive') }),
          VFS_ROOT,
        );
        return true;
      }
      const bindings = new Map<VfsPath, ExternalUrlBinding>();
      const baseUrl = imported.source.baseUrl;
      for (const [name, binding] of imported.bindings) {
        const imgPath = normalizeVfsPath(binding.sourceImagePath) ?? normalizeVfsPath(name);
        if (imgPath && imgPath !== VFS_ROOT) {
          bindings.set(imgPath, {
            url: imageResourceUrl(baseUrl, binding.sourceImagePath),
            filename: name.split('/').pop() ?? name,
          });
        }
        if (binding.mask?.kind === 'file') {
          const maskPath = normalizeVfsPath(binding.mask.path);
          if (maskPath && maskPath !== VFS_ROOT) {
            bindings.set(maskPath, {
              url: imageResourceUrl(baseUrl, binding.mask.path),
              filename: maskPath.split('/').pop() ?? maskPath,
            });
          }
        }
      }
      if (imported.nativeMasks) {
        for (const [name, mask] of imported.nativeMasks) {
          const maskPath = normalizeVfsPath(mask.path);
          if (maskPath && maskPath !== VFS_ROOT) {
            bindings.set(maskPath, {
              url: imageResourceUrl(baseUrl, mask.path),
              filename: `${name.split('/').pop() ?? name}.png`,
            });
          }
        }
      }
      if (bindings.size > 0) {
        vfs.mountLayer(
          createUrlTableMount(bindings, {
            id: nextDroppedMountId('existing-url-imported'),
            fetchImpl: unguardedFetch,
          }),
          VFS_ROOT,
        );
        return true;
      }
    }
  }

  if (state.droppedFiles && state.droppedFiles.size > 0) {
    vfs.mountLayer(
      createDroppedFilesMount(state.droppedFiles, { id: nextDroppedMountId('existing-dropped') }),
      VFS_ROOT,
    );
    return true;
  }

  if (state.loadedFiles?.imageFiles && state.loadedFiles.imageFiles.size > 0) {
    vfs.mountLayer(
      createDroppedFilesMount(state.loadedFiles.imageFiles, { id: nextDroppedMountId('existing-local-images') }),
      VFS_ROOT,
    );
    return true;
  }

  if (state.sourceType === 'zip') {
    const activeArchive = getActiveZipArchive();
    if (activeArchive) {
      const archiveMount = await createArchiveMount(activeArchive, {
        id: nextDroppedMountId('existing-zip'),
        ownsReader: false,
        signal,
      });
      vfs.mountLayer(archiveMount, VFS_ROOT);
      return true;
    }
  }

  if (state.sourceType === 'url' || state.sourceType === 'manifest') {
    const bindings = new Map<VfsPath, ExternalUrlBinding>();
    const names = new Set<string>();
    if (state.reconstruction) {
      for (const img of state.reconstruction.images.values()) {
        names.add(img.name);
      }
    }
    if (state.imageNameToUrl) {
      for (const name of Object.keys(state.imageNameToUrl)) {
        names.add(name);
      }
    }
    for (const name of names) {
      const url = state.imageNameToUrl?.[name]
        ?? (state.imageUrlBase ? buildImageUrl(state.imageUrlBase, name).url : null);
      if (!url) continue;
      const vfsPath = normalizeVfsPath(name);
      if (vfsPath && vfsPath !== VFS_ROOT) {
        bindings.set(vfsPath, { url, filename: name.split('/').pop() ?? name });
      }
    }
    if (bindings.size > 0) {
      vfs.mountLayer(
        createUrlTableMount(bindings, {
          id: nextDroppedMountId('existing-url'),
          fetchImpl: unguardedFetch,
        }),
        VFS_ROOT,
      );
      return true;
    }
  }

  return false;
}

export interface CreateReadOnlyLocalSceneVfsOptions {
  readonly droppedFiles?: ReadonlyMap<string, File> | null;
  readonly imageFiles?: ReadonlyMap<string, File> | null;
  readonly provenance: SourceProvenance;
  readonly reconstruction?: Reconstruction | null;
}

function buildFileToVfsPathMap(
  files: ReadonlyMap<string, File>,
  preferLongest: boolean,
): Map<File, VfsPath> {
  const { normalized } = detectNormalizedCollisions(files.keys());
  const fileToPath = new Map<File, VfsPath>();
  for (const [canonical, rawPath] of normalized) {
    const file = files.get(rawPath);
    if (!file) continue;
    const existing = fileToPath.get(file);
    if (!existing || (preferLongest && canonical.length > existing.length)) {
      fileToPath.set(file, canonical);
    }
  }
  return fileToPath;
}

function maskRoleForPath(maskPath: VfsPath): 'validity' | 'unknown' {
  return maskPath.toLowerCase().split('/').includes('masks') ? 'validity' : 'unknown';
}

/**
 * Synchronously attach a zero-OPFS read-only SceneVfs and matching MediaLayer
 * for local/dropped scenes. The writable OPFS overlay is materialized lazily
 * only on the first write/mutation (`ensureWritableOverlay()` / `writeOverlay()`).
 */
export function createReadOnlyLocalSceneVfs(
  options: CreateReadOnlyLocalSceneVfsOptions,
): { vfs: SceneVfs; mediaLayer: MediaLayer } | null {
  const { droppedFiles, imageFiles, provenance, reconstruction } = options;
  const hasDroppedFiles = Boolean(droppedFiles && droppedFiles.size > 0);
  const hasImageFiles = Boolean(imageFiles && imageFiles.size > 0);
  const sourceFiles = hasDroppedFiles
    ? droppedFiles!
    : hasImageFiles
      ? imageFiles!
      : null;
  if (!sourceFiles) return null;

  if (!hasImageFiles) {
    let foundImage = false;
    for (const key of sourceFiles.keys()) {
      if (isImageFile(key)) {
        foundImage = true;
        break;
      }
    }
    if (!foundImage) return null;
  }

  const mount = createDroppedFilesMount(sourceFiles, { id: nextDroppedMountId('local-readonly') });
  const vfs = openReadOnlySceneVfs({
    provenance,
    initialMounts: [{ mount }],
  });

  const fileToVfsPath = buildFileToVfsPathMap(sourceFiles, !hasDroppedFiles);
  const lookupMap = hasImageFiles
    ? new Map(imageFiles!)
    : collectImageFiles(new Map(sourceFiles));
  const entries = new Map<VfsPath, MediaEntry>();
  let hasMasks = false;

  if (reconstruction) {
    for (const image of reconstruction.images.values()) {
      const imageFile = getImageFile(lookupMap, image.name);
      if (!imageFile) continue;
      const vfsPath = fileToVfsPath.get(imageFile);
      if (!vfsPath || entries.has(vfsPath)) continue;

      const maskFile = getMaskFile(lookupMap, image.name);
      const maskPath = maskFile ? fileToVfsPath.get(maskFile) : undefined;
      if (maskPath) hasMasks = true;
      const camera = reconstruction.cameras.get(image.cameraId);

      entries.set(vfsPath, {
        path: vfsPath,
        registeredName: image.name,
        orientation: 1,
        ...(camera ? { width: camera.width, height: camera.height } : {}),
        sourceKind: 'photo',
        registrationStatus: 'registered',
        ...(maskPath
          ? {
              mask: {
                path: maskPath,
                kind: 'file' as const,
                role: maskRoleForPath(maskPath),
                invert: false,
              },
            }
          : {}),
      });
    }
  } else {
    const { normalized } = detectNormalizedCollisions(sourceFiles.keys());
    for (const [vfsPath] of normalized) {
      if (vfsPath === VFS_ROOT) continue;
      if (!isImageFile(vfsPath) || isAuxiliaryImagePath(vfsPath) || isMaskImagePath(vfsPath) || isDatasetMaskImagePath(vfsPath)) {
        continue;
      }
      if (entries.has(vfsPath)) continue;
      const maskFile = getMaskFile(lookupMap, vfsPath);
      const maskPath = maskFile ? fileToVfsPath.get(maskFile) : undefined;
      if (maskPath) hasMasks = true;
      entries.set(vfsPath, {
        path: vfsPath,
        registeredName: vfsPath,
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'unposed',
        ...(maskPath
          ? {
              mask: {
                path: maskPath,
                kind: 'file' as const,
                role: maskRoleForPath(maskPath),
                invert: false,
              },
            }
          : {}),
      });
    }
  }

  const order = [...entries.keys()].sort(compareVfsPaths);
  return {
    vfs,
    mediaLayer: {
      entries,
      order,
      hasMasks,
      pendingVideos: [],
    },
  };
}

/**
 * Ensure an active SceneVfs exists for the current store state, mounting any
 * existing read-only source (local files, cameraImport/nativeMedia, active ZIP,
 * or remote URLs) so post-SfM and mask/video operations never orphan photos.
 */
export async function ensureActiveSceneVfs(signal?: AbortSignal): Promise<{
  vfs: SceneVfs;
  mediaLayer: MediaLayer;
  createdVfs: boolean;
}> {
  const state = useReconstructionStore.getState();
  let vfs = state.sceneVfs;
  let createdVfs = false;

  if (!vfs) {
    vfs = await openSceneVfs({
      provenance: {
        kind: provenanceKindForSourceType(state.sourceType),
        sourceName: state.sourceName,
        ...(state.sourceUrl ? { sourceUrl: state.sourceUrl } : {}),
      },
      signal,
    });
    try {
      await mountExistingSourceOntoVfs(vfs, state, signal);
    } catch (error) {
      await vfs.dispose().catch(() => {});
      throw error;
    }
    createdVfs = true;
  }

  let mediaLayer = state.mediaLayer;
  if (!mediaLayer) {
    if (createdVfs && state.droppedFiles && state.droppedFiles.size > 0
      && !state.loadedFiles?.cameraImport?.bindings.size
      && !state.loadedFiles?.nativeMedia?.bindings.size) {
      try {
        mediaLayer = await buildMediaLayerFromVfs(vfs, { signal });
      } catch (error) {
        await vfs.dispose().catch(() => {});
        throw error;
      }
    } else {
      mediaLayer = buildFallbackMediaLayer(state.loadedFiles);
    }
  }
  return { vfs, mediaLayer, createdVfs };
}
