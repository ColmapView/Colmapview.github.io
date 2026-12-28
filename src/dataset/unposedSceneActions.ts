import { isCameraMetadataPath } from './importers/sourcePaths';
import { appendMediaToLayer, buildMediaLayerFromVfs } from './mediaCatalog';
import {
  ensureActiveSceneVfs,
  formatPhotoVideoMessage,
  nextDroppedMountId,
  normalizeSlashes,
} from './vfsMountActions';
import {
  useReconstructionStore,
  type ReconstructionSourceType,
} from '../store/stores/reconstructionStore';
import type { MediaLayer } from '../store/core/sceneLayers';
import { useNotificationStore } from '../store/core/notificationStore';
import { useUIStore } from '../store/stores/uiStore';
import type { LoadedFiles } from '../types/colmap';
import { classifyPlyFile } from '../parsers';
import { findSplatFileSources } from '../utils/fileClassification';
import {
  ADD_MEDIA_ACCEPT,
  isAuxiliaryImagePath,
  isCoreColmapPath,
  isDatasetMaskImagePath,
  isImageFile,
  isMaskImagePath,
  isRawVideoPath,
  isYamlConfigPath,
} from '../utils/imageFileLookupPolicy';
import { isSplatFilePath } from '../utils/splatFilePolicy';
import {
  VFS_ROOT,
  createDroppedFilesMount,
  openSceneVfs,
  type SceneVfs,
  type SourceProvenanceKind,
  type VfsMount,
  type VfsPath,
  type WritableVfsOverlay,
} from '../vfs';

export { ADD_MEDIA_ACCEPT };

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
