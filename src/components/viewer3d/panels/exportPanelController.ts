import type { DatasetManager } from '../../../dataset';
import type { ImportedImageBinding } from '../../../dataset/media/importerTypes';
import {
  downloadImagesZip,
  downloadMasksZip,
  downloadReconstructionZip,
  exportPointsPLY,
  exportReconstructionBinary,
  exportReconstructionText,
} from '../../../reconstruction/export/writers';
import type { NotificationState, ReconstructionOrigin, TransformState } from '../../../store';
import {
  getActiveMediaEntries,
  type MediaEntry,
  type MediaLayer,
  type SfmSessionLayer,
} from '../../../store/core/sceneLayers';
import type { LoadedFiles, Reconstruction } from '../../../types/colmap';
import { requestConfirmation } from '../../../utils/confirmation';
import { appLogger } from '../../../utils/logger';
import { createSim3dFromEuler, isIdentityEuler, transformReconstruction } from '../../../utils/sim3dTransforms';
import { assertVfsPath } from '../../../vfs/paths';
import type { SceneVfs, VfsPath } from '../../../vfs/types';
import type { ReconstructionSource } from '../../../reconstruction/reconstructionService';
import { runImageZipExport, runMaskZipExport } from './exportPanelMediaExport';
import { runReconstructionExport } from './exportPanelReconstructionExport';
import type { ExportFormat } from './exportPanelViewModel';

export const DEFAULT_SFM_EXPORT_PREFIX = assertVfsPath('sfm/sparse');
export const MEDIA_EXPORT_PREFIX = assertVfsPath('media');
export const MASKS_EXPORT_PREFIX = assertVfsPath('masks');

export function buildMediaBindingLookup(mediaLayer: MediaLayer | null): Map<string, MediaEntry> {
  const index = new Map<string, MediaEntry>();
  if (!mediaLayer) return index;
  const active = getActiveMediaEntries(mediaLayer);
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
  return index;
}

export function toImportedBinding(entry: MediaEntry): ImportedImageBinding | undefined {
  if (!entry.mask) return undefined;
  const sourceImagePath = entry.effectivePath ?? entry.path;
  if (entry.mask.kind === 'alpha') {
    return {
      sourceImagePath,
      width: entry.width ?? 0,
      height: entry.height ?? 0,
      frameIndex: 0,
      mask: { kind: 'alpha', role: 'foreground' },
    };
  }
  return {
    sourceImagePath,
    width: entry.width ?? 0,
    height: entry.height ?? 0,
    frameIndex: 0,
    mask: {
      kind: 'file',
      path: entry.mask.path ?? '',
      role: entry.mask.role,
      invert: entry.mask.invert,
      ...(entry.mask.normalization !== undefined ? { normalization: entry.mask.normalization } : {}),
    },
  };
}

export function retainOverlayPaths(overlay: SceneVfs['overlay'] | undefined, paths: readonly VfsPath[]): void {
  if (!overlay?.retainForDownload) return;
  for (const path of paths) {
    overlay.retainForDownload(path);
  }
}

export async function retainActiveOverlayPrefix(
  overlay: SceneVfs['overlay'] | undefined,
  prefix: VfsPath,
  signal: AbortSignal,
): Promise<void> {
  if (!overlay?.retainForDownload) return;
  try {
    const entries = await overlay.list(prefix, signal);
    if (entries.length > 0 && !signal.aborted) {
      overlay.retainForDownload(prefix);
    }
  } catch {
    // Best-effort download retention must not block exports.
  }
}

export interface ExportPanelLiveContext {
  getSceneOverlay: () => SceneVfs['overlay'] | undefined;
  getReconstructionOrigin: () => ReconstructionOrigin | null;
  getMediaLayer: () => MediaLayer | null;
  getSfmActiveOutputPrefix: () => VfsPath | undefined;
  getLiveReconstruction: () => {
    reconstruction: Reconstruction | null;
    wasmReconstruction: ReconstructionSource | null;
  };
  getTransform: () => TransformState['transform'];
  getPendingDeletionCount: () => number;
  applyDeletionsToData: () => boolean | Promise<boolean>;
  addNotification: NotificationState['addNotification'];
}

export async function executeReconstructionExport(params: {
  exportFormat: ExportFormat;
  saveToFile: boolean;
  loadedFiles: LoadedFiles | null;
  mediaLayer: MediaLayer | null;
  sfmSessionLayer: SfmSessionLayer | null;
  dataset: DatasetManager;
  signal: AbortSignal;
  onProgress: (percent: number) => void;
  context: ExportPanelLiveContext;
}): Promise<void> {
  const {
    exportFormat,
    saveToFile,
    loadedFiles,
    mediaLayer,
    sfmSessionLayer,
    dataset,
    signal,
    onProgress,
    context,
  } = params;

  if (context.getReconstructionOrigin() === 'websfm') {
    const outputPrefix =
      sfmSessionLayer?.activeOutputPrefix ??
      context.getSfmActiveOutputPrefix() ??
      DEFAULT_SFM_EXPORT_PREFIX;
    retainOverlayPaths(context.getSceneOverlay(), [outputPrefix]);
  }

  const legacyBindings = (loadedFiles?.cameraImport ?? loadedFiles?.nativeMedia)?.bindings;
  let cachedMediaLayer = mediaLayer ?? context.getMediaLayer();
  let cachedBindingLookup = buildMediaBindingLookup(cachedMediaLayer);

  await runReconstructionExport(
    {
      exportFormat,
      saveToFile,
      loadedImageFiles: loadedFiles?.imageFiles,
      media: {
        getOriginalImage: (name, options) => dataset.getOriginalImage(name, options),
        getMask: (name, options) => dataset.getMask(name, options),
        getBinding: (name) => {
          const legacy = legacyBindings?.get(name);
          if (legacy) return legacy;
          const currentMediaLayer = context.getMediaLayer() ?? mediaLayer;
          if (currentMediaLayer !== cachedMediaLayer) {
            cachedMediaLayer = currentMediaLayer;
            cachedBindingLookup = buildMediaBindingLookup(currentMediaLayer);
          }
          const entry = cachedBindingLookup.get(name);
          return entry ? toImportedBinding(entry) : undefined;
        },
      },
      signal,
      onProgress,
    },
    {
      getPendingDeletionCount: context.getPendingDeletionCount,
      confirmPendingDeletions: (count) =>
        requestConfirmation({
          title: 'Apply pending deletions?',
          message: `You have ${count} image(s) marked for deletion but not applied.\n\nApply the deletions now, then export?`,
          confirmLabel: 'Apply and export',
          tone: 'danger',
        }),
      applyDeletionsToData: context.applyDeletionsToData,
      getTransform: context.getTransform,
      isIdentityTransform: isIdentityEuler,
      confirmBakeTransform: () =>
        requestConfirmation({
          title: 'Bake transform into export?',
          message:
            'You have an unapplied transform active in the viewer.\n\nBake the transform into the exported poses and 3D points?',
          confirmLabel: 'Bake and export',
        }),
      getLiveReconstruction: context.getLiveReconstruction,
      transformReconstruction: (transform, liveRecon, liveWasm) =>
        transformReconstruction(createSim3dFromEuler(transform), liveRecon, liveWasm),
      writers: {
        exportBinary: exportReconstructionBinary,
        exportText: exportReconstructionText,
        exportPly: exportPointsPLY,
        downloadZip: downloadReconstructionZip,
      },
      addNotification: context.addNotification,
      logError: appLogger.error,
    },
  );
}

export async function executeImagesZipExport(params: {
  imageNames: string[];
  jpegQualityPercent: number;
  dataset: DatasetManager;
  overlay: SceneVfs['overlay'] | undefined;
  signal: AbortSignal;
  setProgress: (percent: number | null) => void;
  addNotification: NotificationState['addNotification'];
}): Promise<void> {
  const { imageNames, jpegQualityPercent, dataset, overlay, signal, setProgress, addNotification } = params;
  await retainActiveOverlayPrefix(overlay, MEDIA_EXPORT_PREFIX, signal);
  await runImageZipExport(
    { imageNames, jpegQualityPercent, signal },
    {
      fetchImage: (name, sig) => dataset.getOriginalImage(name, { signal: sig }),
      downloadImagesZip,
      setProgress,
      addNotification,
      logError: appLogger.error,
    },
  );
}

export async function executeMasksZipExport(params: {
  imageNames: string[];
  dataset: DatasetManager;
  overlay: SceneVfs['overlay'] | undefined;
  signal: AbortSignal;
  setProgress: (percent: number | null) => void;
  addNotification: NotificationState['addNotification'];
}): Promise<void> {
  const { imageNames, dataset, overlay, signal, setProgress, addNotification } = params;
  await retainActiveOverlayPrefix(overlay, MASKS_EXPORT_PREFIX, signal);
  await runMaskZipExport(
    { imageNames, signal },
    {
      fetchMask: (name, sig) => dataset.getMask(name, { signal: sig }),
      downloadMasksZip,
      setProgress,
      addNotification,
      logError: appLogger.error,
    },
  );
}
