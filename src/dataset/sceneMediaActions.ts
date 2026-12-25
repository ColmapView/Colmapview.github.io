import { isCameraMetadataPath, imageResourceUrl } from './importers/sourcePaths';
import {
  appendMediaToLayer,
  buildMediaLayerFromBindings,
  buildMediaLayerFromVfs,
} from './mediaCatalog';
import { clearAllCaches } from '../cache';
import {
  useReconstructionStore,
  type ReconstructionSourceType,
} from '../store/reconstructionStore';
import {
  createEmptyMediaLayer,
  type MediaEntry,
  type MediaLayer,
  type PendingVideoEntry,
} from '../store/sceneLayers';
import { useNotificationStore } from '../store/stores/notificationStore';
import { useUIStore } from '../store/stores/uiStore';
import type { LoadedFiles, Reconstruction } from '../types/colmap';
import { fetchDatasetResource } from '../utils/fetchDatasetResource';
import { collectImageFiles, getImageFile, getMaskFile } from '../utils/imageFileUtils';
import { classifyPlyFile } from '../parsers';
import { findSplatFileSources } from '../utils/fileClassification';
import {
  ADD_MEDIA_ACCEPT,
  buildImageUrl,
  isAuxiliaryImagePath,
  isCoreColmapPath,
  isDatasetMaskImagePath,
  isImageFile,
  isMaskImagePath,
  isRawVideoPath,
  isYamlConfigPath,
  stripVideoExtension,
} from '../utils/imageFileLookupPolicy';

export { ADD_MEDIA_ACCEPT };
import { isSplatFilePath } from '../utils/splatFilePolicy';
import { requestVideoExtraction } from './video/videoExtractRequest';
import { getActiveZipArchive } from '../archive/zipArchiveState';
import {
  VFS_ROOT,
  assertVfsPath,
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
  type VfsMount,
  type VfsPath,
  type WritableVfsOverlay,
} from '../vfs';
import { compareVfsPaths } from '../vfs/mountUtils';
import type { RawVideoExtractProgress, VideoSamplingPlan } from './video/rawVideoExtract';
import { evictVfsMediaEntries } from './vfsMediaAdapter';

export type LocalMediaPayloadKind =
  | 'colmap-or-camera'
  | 'splat-or-cloud'
  | 'config-only'
  | 'masks-only'
  | 'videos-only'
  | 'photos-or-mixed'
  | 'unknown';

export interface OpenUnposedMediaOptions {
  sourceType: ReconstructionSourceType;
  sourceUrl?: string | null;
  sourceName?: string | null;
  splatState?: Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'>;
  droppedFiles?: Map<string, File> | null;
  signal?: AbortSignal;
  /** Runs after building the MediaLayer and immediately before committing the new scene to the store. */
  readonly onBeforeInstall?: () => void;
}

let mountSequence = 0;

function nextDroppedMountId(prefix: string): string {
  mountSequence += 1;
  return `${prefix}-${Date.now()}-${mountSequence}`;
}

function normalizeSlashes(path: string): string {
  return path.replace(/\\/g, '/');
}

function createVideoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `video-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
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

function buildFallbackMediaLayer(loadedFiles: LoadedFiles | null): MediaLayer {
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

function formatPhotoVideoMessage(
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

/** Zero-dependency raw video filename check (avoids pulling mediabunny into startup bundles). */
export function isRawVideoFileName(name: string): boolean {
  return isRawVideoPath(name);
}

/** Classify dropped/selected file paths into the appropriate ingestion route. */
export function classifyLocalMediaPayload(paths: readonly string[]): LocalMediaPayloadKind {
  let hasColmap = false;
  let hasCameraMetadata = false;
  let hasSplat = false;
  let hasConfig = false;
  let hasMask = false;
  let hasVideo = false;
  let hasPhoto = false;

  for (const rawPath of paths) {
    const path = normalizeSlashes(rawPath);
    if (!path) continue;
    if (isCoreColmapPath(path)) {
      hasColmap = true;
    }
    if (isCameraMetadataPath(path)) {
      hasCameraMetadata = true;
    }
    if (isSplatFilePath(path)) {
      hasSplat = true;
    }
    if (isYamlConfigPath(path)) {
      hasConfig = true;
    }
    if (isRawVideoFileName(path)) {
      hasVideo = true;
      continue;
    }
    if (isImageFile(path)) {
      if (isMaskImagePath(path) || isDatasetMaskImagePath(path)) {
        hasMask = true;
      } else if (!isAuxiliaryImagePath(path)) {
        hasPhoto = true;
      }
    }
  }

  if (hasColmap || hasCameraMetadata) return 'colmap-or-camera';
  if (hasSplat) return 'splat-or-cloud';
  if (hasPhoto) return 'photos-or-mixed';
  if (hasVideo) return 'videos-only';
  if (hasMask) return 'masks-only';
  if (hasConfig) return 'config-only';
  return 'unknown';
}

/** Build a MediaLayer from `vfs`, install it as an unposed scene, notify, and reset view. */
export async function openUnposedMediaFromVfs(
  vfs: SceneVfs,
  options: OpenUnposedMediaOptions,
): Promise<MediaLayer> {
  const mediaLayer = await buildMediaLayerFromVfs(vfs, { signal: options.signal });
  options.signal?.throwIfAborted();
  options.onBeforeInstall?.();

  useReconstructionStore.getState().installUnposedMediaScene({
    sceneVfs: vfs,
    mediaLayer,
    sourceType: options.sourceType,
    sourceUrl: options.sourceUrl,
    sourceName: options.sourceName,
    splatState: options.splatState,
    droppedFiles: options.droppedFiles,
  });

  const count = mediaLayer.order.length;
  useNotificationStore.getState().addNotification(
    'info',
    formatPhotoVideoMessage('Loaded', count, mediaLayer.pendingVideos.length),
    5000,
  );
  useUIStore.getState().resetView();
  return mediaLayer;
}

export interface OpenUnposedSceneWithMountsOptions extends OpenUnposedMediaOptions {
  readonly provenance: {
    readonly kind: SourceProvenanceKind;
    readonly sourceUrl?: string | null;
    readonly sourceName?: string | null;
  };
  readonly initialMounts?: readonly { mountPoint?: VfsPath; mount: VfsMount }[];
  readonly createMounts?: (
    overlay: WritableVfsOverlay,
    signal?: AbortSignal,
  ) => Promise<readonly { mountPoint?: VfsPath; mount: VfsMount }[]>;
  readonly onVfsOpened?: () => void;
  readonly openUnposedFromVfs?: typeof openUnposedMediaFromVfs;
}

/**
 * Open a SceneVfs with the provided mounts and install it as an unposed media scene,
 * disposing the VFS automatically if indexing or installation fails or is aborted.
 */
export async function openUnposedSceneWithMounts(
  options: OpenUnposedSceneWithMountsOptions,
): Promise<{ vfs: SceneVfs; mediaLayer: MediaLayer }> {
  const {
    provenance,
    initialMounts,
    createMounts,
    onVfsOpened,
    openUnposedFromVfs = openUnposedMediaFromVfs,
    ...openOptions
  } = options;
  const vfs = await openSceneVfs({
    provenance: {
      kind: provenance.kind,
      sourceUrl: provenance.sourceUrl ?? null,
      sourceName: provenance.sourceName ?? null,
    },
    ...(initialMounts ? { initialMounts } : {}),
    ...(createMounts ? { createMounts } : {}),
    signal: openOptions.signal,
  });
  onVfsOpened?.();
  try {
    const mediaLayer = await openUnposedFromVfs(vfs, openOptions);
    return { vfs, mediaLayer };
  } catch (error) {
    await vfs.dispose().catch(() => {});
    throw error;
  }
}

/**
 * Filter candidate splat sources for an image-only drop or archive, excluding
 * generic point-cloud PLYs so only Gaussian splat sources are attached.
 */
export async function resolveImageOnlySplatState(
  files: Map<string, File>,
  assertCurrent: () => void,
  matchPlyBy: 'path' | 'name' = 'path',
): Promise<Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'> | undefined> {
  const rawSplatSources = findSplatFileSources(files);
  const splatFileSources = [];
  for (const source of rawSplatSources) {
    const plyTarget = matchPlyBy === 'name' ? source.file?.name : source.path;
    if (source.file && plyTarget?.toLowerCase().endsWith('.ply')) {
      const kind = await classifyPlyFile(source.file).catch(() => 'unknown');
      assertCurrent();
      if (kind === 'point-cloud') continue;
    }
    splatFileSources.push(source);
  }
  if (splatFileSources.length === 0) return undefined;
  const splatFiles = splatFileSources
    .map((source) => source.file)
    .filter((file): file is File => Boolean(file));
  return { splatFile: splatFiles[0], splatFiles, splatFileSources };
}

/** Mount `mount` into the active scene VFS (allocating a unique prefix on collision) and append media. */
export async function appendMountToCurrentScene(
  mount: VfsMount,
  basePrefix: string,
  signal?: AbortSignal,
): Promise<{ addedCount: number; pendingVideoCount: number }> {
  const { vfs, mediaLayer: existingLayer, createdVfs } = await ensureActiveSceneVfs(signal);
  let mounted = false;

  try {
    const incomingStats = await mount.list(undefined, signal);
    signal?.throwIfAborted();

    const existingPaths = new Set<string>();
    const existingNames = new Set<string>();
    for (const [path, entry] of existingLayer.entries) {
      existingPaths.add(path);
      existingNames.add(entry.registeredName);
      if (entry.effectiveName) existingNames.add(entry.effectiveName);
      if (entry.mask?.kind === 'file' && entry.mask.path) {
        existingPaths.add(entry.mask.path);
      }
    }
    for (const video of existingLayer.pendingVideos) {
      existingPaths.add(video.path);
    }

    let collides = false;
    for (const stat of incomingStats) {
      if (stat.kind === 'file' && (existingPaths.has(stat.path) || existingNames.has(stat.path))) {
        collides = true;
        break;
      }
    }

    const mountPoint = collides
      ? vfs.allocateUniquePrefix(basePrefix, existingPaths)
      : VFS_ROOT;

    vfs.mountLayer(mount, mountPoint);
    mounted = true;

    const nextLayer = await appendMediaToLayer(existingLayer, vfs, mountPoint, { signal });
    signal?.throwIfAborted();

    const store = useReconstructionStore.getState();
    store.attachVfsAndMedia(createdVfs ? vfs : store.sceneVfs, nextLayer, { hasMasks: nextLayer.hasMasks });

    const addedCount = nextLayer.order.length - existingLayer.order.length;
    const pendingVideoCount = nextLayer.pendingVideos.length - existingLayer.pendingVideos.length;

    if (addedCount > 0 || pendingVideoCount > 0) {
      useNotificationStore.getState().addNotification(
        'info',
        formatPhotoVideoMessage('Added', addedCount, pendingVideoCount, ' to current scene'),
        5000,
      );
    } else {
      useNotificationStore.getState().addNotification(
        'info',
        'No new photos or videos found to add',
        4000,
      );
    }

    return { addedCount, pendingVideoCount };
  } catch (error) {
    if (mounted) {
      await vfs.unmountLayer(mount.id).catch(() => {});
    }
    if (createdVfs) {
      await vfs.dispose().catch(() => {});
    }
    throw error;
  }
}

/** Wrap dropped files in a DroppedFilesMount and append them to the current scene. */
export async function appendDroppedFilesToCurrentScene(
  files: ReadonlyMap<string, File>,
  signal?: AbortSignal,
): Promise<{ addedCount: number; pendingVideoCount: number }> {
  const mount = createDroppedFilesMount(files, { id: nextDroppedMountId('added') });
  return appendMountToCurrentScene(mount, 'added', signal);
}

/** Mount mask files onto the current scene VFS and update only mask bindings on existing entries. */
export async function autoMergeMasksIntoCurrentScene(
  files: ReadonlyMap<string, File>,
  signal?: AbortSignal,
): Promise<number> {
  const currentLayer = useReconstructionStore.getState().mediaLayer;
  if (!currentLayer) {
    useNotificationStore.getState().addNotification(
      'warning',
      'Load photos or a reconstruction before merging masks.',
      4000,
    );
    return 0;
  }

  const { vfs, createdVfs } = await ensureActiveSceneVfs(signal);
  const mount = createDroppedFilesMount(files, { id: nextDroppedMountId('masks') });
  let mounted = false;

  try {
    vfs.mountLayer(mount, VFS_ROOT);
    mounted = true;

    const rebuilt = await buildMediaLayerFromVfs(vfs, { signal });
    signal?.throwIfAborted();

    const nextEntries = new Map<VfsPath, MediaEntry>();
    const updatedMaskTargets: string[] = [];
    let mergedCount = 0;
    let hasMasks = false;

    for (const [path, existing] of currentLayer.entries) {
      const matchedMask = rebuilt.entries.get(path)?.mask;
      if (matchedMask && matchedMask.path !== existing.mask?.path) {
        mergedCount += 1;
        updatedMaskTargets.push(path, existing.registeredName);
        if (existing.effectiveName) updatedMaskTargets.push(existing.effectiveName);
        if (existing.effectivePath) updatedMaskTargets.push(existing.effectivePath);
        if (existing.mask?.path) updatedMaskTargets.push(existing.mask.path);
        if (matchedMask.path) updatedMaskTargets.push(matchedMask.path);
      }
      const nextMask = matchedMask ?? existing.mask;
      if (nextMask) {
        hasMasks = true;
      }
      if (nextMask !== existing.mask) {
        nextEntries.set(path, {
          ...existing,
          ...(nextMask ? { mask: nextMask } : {}),
        });
      } else {
        nextEntries.set(path, existing);
      }
    }

    if (updatedMaskTargets.length > 0) {
      evictVfsMediaEntries(updatedMaskTargets, { masksOnly: true });
    }

    const nextLayer: MediaLayer = {
      ...currentLayer,
      entries: nextEntries,
      hasMasks,
    };

    const store = useReconstructionStore.getState();
    store.attachVfsAndMedia(createdVfs ? vfs : store.sceneVfs, nextLayer, { hasMasks });

    if (mergedCount > 0) {
      useNotificationStore.getState().addNotification(
        'info',
        `Merged ${mergedCount} mask${mergedCount === 1 ? '' : 's'} into current scene`,
        5000,
      );
    } else {
      useNotificationStore.getState().addNotification(
        'info',
        'No matching masks found for current scene',
        4000,
      );
    }

    return mergedCount;
  } catch (error) {
    if (mounted) {
      await vfs.unmountLayer(mount.id).catch(() => {});
    }
    if (createdVfs) {
      await vfs.dispose().catch(() => {});
    }
    throw error;
  }
}

/** Queue extra raw videos onto the current scene VFS as pending videos so none are dropped. */
export async function queuePendingVideosInCurrentScene(
  videos: readonly File[],
  signal?: AbortSignal,
): Promise<number> {
  if (videos.length === 0) return 0;
  const { vfs, mediaLayer: existingLayer, createdVfs } = await ensureActiveSceneVfs(signal);
  const fileMap = new Map<string, File>();
  const addedEntries: PendingVideoEntry[] = [];
  const usedPaths = new Set<string>(existingLayer.pendingVideos.map(v => v.path));
  for (const video of videos) {
    const baseKey = normalizeSlashes(video.webkitRelativePath || video.name);
    let key = baseKey;
    let suffix = 2;
    while (fileMap.has(key) || usedPaths.has(key)) {
      const dot = baseKey.lastIndexOf('.');
      key = dot > 0
        ? `${baseKey.slice(0, dot)}_${suffix}${baseKey.slice(dot)}`
        : `${baseKey}_${suffix}`;
      suffix += 1;
    }
    const vfsPath = normalizeVfsPath(key);
    if (!vfsPath || vfsPath === VFS_ROOT) continue;
    fileMap.set(vfsPath, video);
    usedPaths.add(vfsPath);
    addedEntries.push({ path: vfsPath, name: video.name });
  }
  if (fileMap.size === 0) {
    if (createdVfs) await vfs.dispose().catch(() => {});
    return 0;
  }
  const mount = createDroppedFilesMount(fileMap, { id: nextDroppedMountId('added-videos') });
  vfs.mountLayer(mount, VFS_ROOT);
  const store = useReconstructionStore.getState();
  store.attachVfsAndMedia(createdVfs ? vfs : store.sceneVfs, {
    ...existingLayer,
    pendingVideos: [...existingLayer.pendingVideos, ...addedEntries],
  });
  return addedEntries.length;
}

/** Remove a pending video chip from the current MediaLayer. */
export function dismissPendingVideoFromCurrentScene(pendingPath: VfsPath): void {
  const store = useReconstructionStore.getState();
  const layer = store.mediaLayer;
  if (!layer) return;
  const nextPending = layer.pendingVideos.filter(video => video.path !== pendingPath);
  if (nextPending.length !== layer.pendingVideos.length) {
    store.setMediaLayer({ ...layer, pendingVideos: nextPending });
  }
}

/** Add selected files from an "+ Add media" control directly into the current scene without prompting. */
export async function addMediaFilesToCurrentScene(fileList: readonly File[]): Promise<void> {
  const videos: File[] = [];
  const otherFiles = new Map<string, File>();

  for (const file of fileList) {
    if (isRawVideoFileName(file.name)) {
      videos.push(file);
      continue;
    }
    const baseKey = normalizeSlashes(file.webkitRelativePath || file.name);
    let key = baseKey;
    let suffix = 2;
    while (otherFiles.has(key)) {
      const dot = baseKey.lastIndexOf('.');
      key = dot > 0
        ? `${baseKey.slice(0, dot)}_${suffix}${baseKey.slice(dot)}`
        : `${baseKey}_${suffix}`;
      suffix += 1;
    }
    otherFiles.set(key, file);
  }

  if (otherFiles.size > 0) {
    const kind = classifyLocalMediaPayload([...otherFiles.keys()]);
    if (kind === 'masks-only') {
      await autoMergeMasksIntoCurrentScene(otherFiles);
    } else {
      await appendDroppedFilesToCurrentScene(otherFiles);
    }
  }
  if (videos.length > 0) {
    if (videos.length > 1) {
      await queuePendingVideosInCurrentScene(videos.slice(1));
      useNotificationStore.getState().addNotification(
        'info',
        `Queued ${videos.length - 1} additional video(s) for extraction.`,
        5000,
      );
    }
    requestVideoExtraction({ file: videos[0], mode: 'append-to-scene' });
  }
}

/** Read a pending raw video from the current SceneVfs and launch frame extraction in append mode. */
export async function extractPendingVideoFromCurrentScene(pendingPath: VfsPath): Promise<void> {
  const file = await useReconstructionStore.getState().sceneVfs?.readFile(pendingPath);
  if (!file) {
    useNotificationStore.getState().addNotification('warning', 'Could not read pending video file.');
    return;
  }
  requestVideoExtraction({
    file,
    mode: 'append-to-scene',
    pendingVideoPath: pendingPath,
  });
}

export interface ExtractAndCommitRawVideoParams {
  file: File;
  mode: 'new-scene' | 'append-to-scene';
  pendingVideoPath?: VfsPath;
  sampling: VideoSamplingPlan;
  preferSharp: boolean;
  maxFrameSize: number;
  signal: AbortSignal;
  onProgress?: (progress: RawVideoExtractProgress) => void;
}

/**
 * Extract frames from a raw video file into the OPFS overlay and commit them
 * cleanly into either a new unposed scene or the active scene (fixing F3 when
 * appending to an imported scene whose `sceneVfs` started as `null`).
 */
export async function extractAndCommitRawVideo(
  params: ExtractAndCommitRawVideoParams,
): Promise<{ frameCount: number; aborted: boolean }> {
  const { file, mode, pendingVideoPath, sampling, preferSharp, maxFrameSize, signal, onProgress } = params;
  const initialStore = useReconstructionStore.getState();
  const initialReconstruction = initialStore.reconstruction;
  const initialSceneVfs = initialStore.sceneVfs;

  let vfs: SceneVfs | null = null;
  let createdFreshVfs = false;

  if (mode === 'append-to-scene') {
    const ensured = await ensureActiveSceneVfs(signal);
    vfs = ensured.vfs;
    createdFreshVfs = ensured.createdVfs;
  } else {
    vfs = await openSceneVfs({
      provenance: {
        kind: 'dropped',
        sourceName: stripVideoExtension(file.name),
      },
      signal,
    });
    createdFreshVfs = true;
  }

  const videoId = createVideoId();
  const { extractRawVideoFrames } = await import('./video/rawVideoExtract');
  let frames;
  try {
    const overlay = await vfs.ensureWritableOverlay(signal);
    frames = await extractRawVideoFrames(file, {
      overlay,
      videoId,
      sampling,
      preferSharp,
      maxFrameSize: maxFrameSize > 0 ? maxFrameSize : undefined,
      signal,
      onProgress,
    });
  } catch (error) {
    if (createdFreshVfs) {
      await vfs.dispose().catch(() => {});
    }
    throw error;
  }

  if (signal.aborted) {
    if (createdFreshVfs) {
      await vfs.dispose().catch(() => {});
    }
    return { frameCount: 0, aborted: true };
  }

  const latestStore = useReconstructionStore.getState();
  if (mode === 'append-to-scene') {
    const sceneChanged =
      latestStore.sceneGeneration !== initialStore.sceneGeneration
      || latestStore.reconstruction !== initialReconstruction
      || (initialSceneVfs !== null && latestStore.sceneVfs !== initialSceneVfs);
    if (sceneChanged) {
      await vfs.overlay?.removePrefix(assertVfsPath(`media/video/${videoId}`)).catch(() => {});
      if (createdFreshVfs) {
        await vfs.dispose().catch(() => {});
      }
      return { frameCount: 0, aborted: true };
    }
  }

  if (frames.length === 0) {
    await vfs.overlay?.removePrefix(assertVfsPath(`media/video/${videoId}`)).catch(() => {});
    if (createdFreshVfs) {
      await vfs.dispose().catch(() => {});
    }
    useNotificationStore.getState().addNotification(
      'warning',
      `No frames could be extracted from ${file.name}.`,
      6000,
    );
    return { frameCount: 0, aborted: false };
  }

  const newEntries = new Map<VfsPath, MediaEntry>();
  const newOrder: VfsPath[] = [];
  for (const frame of frames) {
    newEntries.set(frame.path, {
      path: frame.path,
      registeredName: frame.path,
      orientation: 1,
      width: frame.width,
      height: frame.height,
      sourceKind: 'video-frame',
      videoProvenance: {
        videoName: file.name,
        timestampSec: frame.timestampSec,
        ...(frame.sharpness !== undefined ? { sharpness: frame.sharpness } : {}),
      },
      registrationStatus: 'unposed',
    });
    newOrder.push(frame.path);
  }

  if (mode === 'new-scene') {
    clearAllCaches();
    latestStore.installUnposedMediaScene({
      sceneVfs: vfs,
      mediaLayer: {
        entries: newEntries,
        order: newOrder,
        hasMasks: false,
        pendingVideos: [],
      },
      sourceType: 'local',
      sourceName: stripVideoExtension(file.name),
    });
    useUIStore.getState().resetView();
  } else {
    const existingLayer = latestStore.mediaLayer ?? buildFallbackMediaLayer(latestStore.loadedFiles);
    const mergedEntries = new Map(existingLayer.entries);
    const mergedOrder = [...existingLayer.order];
    for (const path of newOrder) {
      const entry = newEntries.get(path);
      if (!entry) continue;
      if (!mergedEntries.has(path)) {
        mergedOrder.push(path);
      }
      mergedEntries.set(path, entry);
    }
    const pendingVideos = pendingVideoPath
      ? existingLayer.pendingVideos.filter((video) => video.path !== pendingVideoPath)
      : existingLayer.pendingVideos;
    latestStore.attachVfsAndMedia(
      createdFreshVfs && !latestStore.sceneVfs ? vfs : latestStore.sceneVfs,
      {
        entries: mergedEntries,
        order: mergedOrder,
        hasMasks: existingLayer.hasMasks,
        pendingVideos,
      },
    );
  }

  useNotificationStore.getState().addNotification(
    'info',
    `Extracted ${frames.length} frames from ${file.name}`,
  );
  return { frameCount: frames.length, aborted: false };
}
