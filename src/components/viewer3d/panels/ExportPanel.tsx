/**
 * Export panel extracted from ViewerControls.tsx.
 * Handles exporting reconstruction data in various formats.
 */

import { memo, useState, useMemo, useCallback } from 'react';
import { useFileDropzone } from '../../../hooks/useFileDropzone';
import { controlPanelStyles } from '../../../theme';
import { ExportIcon } from '../../../icons';
import { ControlButton, type PanelType } from '../ControlComponents';
import { exportReconstructionText, exportReconstructionBinary, exportPointsPLY, downloadReconstructionZip, downloadImagesZip, downloadMasksZip } from '../../../parsers';
import { useDataset, useLiveDataset } from '../../../dataset';
import type { ImportedImageBinding } from '../../../dataset/importers/types';
import { createSim3dFromEuler, isIdentityEuler, transformReconstruction } from '../../../utils/sim3dTransforms';
import { preserveSceneDownloads } from '../../../utils/sceneFiles';
import { requestConfirmation } from '../../../utils/confirmation';
import { appLogger } from '../../../utils/logger';
import { downloadBlob } from '../../../utils/download';
import {
  getCameraModelSummary,
  type ExportFormat,
} from './exportPanelViewModel';
import { runReconstructionExport } from './exportPanelReconstructionExport';
import { runImageZipExport, runMaskZipExport } from './exportPanelMediaExport';
import {
  ExportMediaSection,
  ExportReconstructionSection,
  ExportReloadSection,
} from './ExportPanelSections';
import { useExportPanelStoreFacade } from './useExportPanelStoreFacade';
import { useCancellableExport } from './useCancellableExport';
import { canSaveZipToFile } from '../../../utils/zipFileDestination';
import { useReconstructionStore } from '../../../store';
import { getActiveMediaEntries, type MediaEntry, type MediaLayer } from '../../../store/sceneLayers';
import { assertVfsPath } from '../../../vfs/paths';
import type { SceneVfs, VfsPath } from '../../../vfs/types';

const styles = controlPanelStyles;
const DEFAULT_SFM_EXPORT_PREFIX = assertVfsPath('sfm/sparse');
const MEDIA_EXPORT_PREFIX = assertVfsPath('media');
const MASKS_EXPORT_PREFIX = assertVfsPath('masks');

function buildMediaBindingLookup(mediaLayer: MediaLayer | null): Map<string, MediaEntry> {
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

function toImportedBinding(entry: MediaEntry): ImportedImageBinding | undefined {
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

function getSceneOverlay(): SceneVfs['overlay'] | undefined {
  return useReconstructionStore.getState().sceneVfs?.overlay;
}

function retainOverlayPaths(paths: readonly VfsPath[]): void {
  const overlay = getSceneOverlay();
  if (!overlay?.retainForDownload) return;
  for (const path of paths) {
    overlay.retainForDownload(path);
  }
}

async function retainActiveOverlayPrefix(prefix: VfsPath, signal: AbortSignal): Promise<void> {
  const overlay = getSceneOverlay();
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

export interface ExportPanelProps {
  activePanel: PanelType;
  setActivePanel: (panel: PanelType) => void;
  onOpenDeletionModal: () => void;
  onOpenConversionModal: () => void;
}

export const ExportPanel = memo(function ExportPanel({
  activePanel,
  setActivePanel,
  onOpenDeletionModal,
  onOpenConversionModal,
}: ExportPanelProps) {
  const {
    data: {
      reconstruction,
      loadedFiles,
      droppedFiles,
      mediaLayer,
      sfmSessionLayer,
      getLiveReconstruction,
    },
    transform: {
      getTransform,
      getSplatTransform,
    },
    deletion: {
      pendingDeletions,
      getPendingDeletionCount,
      applyDeletionsToData,
    },
    actions: {
      addNotification,
      confirmCloseScene,
      confirmReload,
      resetSession,
    },
  } = useExportPanelStoreFacade();
  const dataset = useDataset();
  const liveDataset = useLiveDataset();
  const { reloadFiles } = useFileDropzone();

  const hasPendingDeletions = pendingDeletions.size > 0;

  // Image export state
  const [jpegQuality, setJpegQuality] = useState(85);
  const exportSource = useMemo(() => ({ dataset, reconstruction }), [dataset, reconstruction]);
  const { progress: imageExportProgress, run: runImages, cancel: cancelImages } = useCancellableExport(exportSource);
  const { progress: maskExportProgress, run: runMasks, cancel: cancelMasks } = useCancellableExport(exportSource);
  // Applying confirmed deletions updates reconstruction and mediaLayer without replacing this dataset.
  const { progress: reconstructionExportProgress, run: runModel, cancel: cancelModel } = useCancellableExport(liveDataset);

  // Format export state
  const [exportFormat, setExportFormat] = useState<ExportFormat>('binary');

  // Get cameras from reconstruction
  const cameras = useMemo(() => {
    if (!reconstruction) return [];
    return Array.from(reconstruction.cameras.entries());
  }, [reconstruction]);

  const cameraModelSummary = useMemo(() => {
    return getCameraModelSummary(cameras);
  }, [cameras]);

  const runExportFormat = useCallback(async (saveToFile: boolean) => {
    if (!reconstruction) return;

    const liveStore = useReconstructionStore.getState();
    if (liveStore.sparseLayer?.origin === 'websfm') {
      const outputPrefix = sfmSessionLayer?.activeOutputPrefix
        ?? liveStore.sfmSessionLayer?.activeOutputPrefix
        ?? DEFAULT_SFM_EXPORT_PREFIX;
      retainOverlayPaths([outputPrefix]);
    }
    const legacyBindings = (loadedFiles?.cameraImport ?? loadedFiles?.nativeMedia)?.bindings;
    let cachedMediaLayer = mediaLayer ?? liveStore.mediaLayer;
    let cachedBindingLookup = buildMediaBindingLookup(cachedMediaLayer);
    await runModel((signal, setProgress) => runReconstructionExport({
      exportFormat,
      saveToFile,
      loadedImageFiles: loadedFiles?.imageFiles,
      media: {
        getOriginalImage: (name, options) => liveDataset.getOriginalImage(name, options),
        getMask: (name, options) => liveDataset.getMask(name, options),
        getBinding: name => {
          const legacy = legacyBindings?.get(name);
          if (legacy) return legacy;
          const currentMediaLayer = useReconstructionStore.getState().mediaLayer ?? mediaLayer;
          if (currentMediaLayer !== cachedMediaLayer) {
            cachedMediaLayer = currentMediaLayer;
            cachedBindingLookup = buildMediaBindingLookup(currentMediaLayer);
          }
          const entry = cachedBindingLookup.get(name);
          return entry ? toImportedBinding(entry) : undefined;
        },
      },
      signal,
      onProgress: percent => setProgress(percent),
    }, {
      getPendingDeletionCount,
      confirmPendingDeletions: (count) => requestConfirmation({
        title: 'Apply pending deletions?',
        message: `You have ${count} image(s) marked for deletion but not applied.\n\nApply the deletions now, then export?`,
        confirmLabel: 'Apply and export',
        tone: 'danger',
      }),
      applyDeletionsToData,
      getTransform,
      isIdentityTransform: isIdentityEuler,
      confirmBakeTransform: () => requestConfirmation({
        title: 'Bake transform into export?',
        message: 'You have an unapplied transform active in the viewer.\n\nBake the transform into the exported poses and 3D points?',
        confirmLabel: 'Bake and export',
      }),
      getLiveReconstruction,
      transformReconstruction: (transform, liveRecon, liveWasm) =>
        transformReconstruction(createSim3dFromEuler(transform), liveRecon, liveWasm),
      writers: {
        exportBinary: exportReconstructionBinary,
        exportText: exportReconstructionText,
        exportPly: exportPointsPLY,
        downloadZip: downloadReconstructionZip,
      },
      addNotification,
      logError: appLogger.error,
    }));
  }, [
    reconstruction,
    loadedFiles,
    mediaLayer,
    sfmSessionLayer,
    exportFormat,
    getPendingDeletionCount,
    applyDeletionsToData,
    getTransform,
    getLiveReconstruction,
    addNotification,
    runModel,
    liveDataset,
  ]);
  const handleExportFormat = useCallback(() => runExportFormat(false), [runExportFormat]);
  const handleSaveToFile = useCallback(() => runExportFormat(true), [runExportFormat]);

  const activeMediaEntries = useMemo(() => getActiveMediaEntries(mediaLayer), [mediaLayer]);

  // Union image names from reconstruction and active mediaLayer entries without duplicates.
  const imageNames = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    if (reconstruction) {
      for (const img of reconstruction.images.values()) {
        if (!seen.has(img.name)) {
          seen.add(img.name);
          names.push(img.name);
        }
      }
    }
    for (const entry of activeMediaEntries) {
      if (seen.has(entry.registeredName)) continue;
      if (entry.effectiveName !== undefined && seen.has(entry.effectiveName)) continue;
      const name = entry.effectiveName ?? entry.registeredName;
      seen.add(name);
      names.push(name);
    }
    return names;
  }, [reconstruction, activeMediaEntries]);

  // Export images as JPEG ZIP
  const handleExportImages = useCallback(async () => {
    await runImages(async (signal, setProgress) => {
      await retainActiveOverlayPrefix(MEDIA_EXPORT_PREFIX, signal);
      await runImageZipExport({
        imageNames,
        jpegQualityPercent: jpegQuality,
        signal,
      }, {
        fetchImage: (name, sig) => dataset.getOriginalImage(name, { signal: sig }),
        downloadImagesZip,
        setProgress,
        addNotification,
        logError: appLogger.error,
      });
    });
  }, [imageNames, dataset, jpegQuality, addNotification, runImages]);

  // Export masks as PNG ZIP
  const handleExportMasks = useCallback(async () => {
    await runMasks(async (signal, setProgress) => {
      await retainActiveOverlayPrefix(MASKS_EXPORT_PREFIX, signal);
      await runMaskZipExport({ imageNames, signal }, {
        fetchMask: (name, sig) => dataset.getMask(name, { signal: sig }),
        downloadMasksZip,
        setProgress,
        addNotification,
        logError: appLogger.error,
      });
    });
  }, [imageNames, dataset, addNotification, runMasks]);

  const handleDownloadSplat = useCallback(() => {
    const splatFile = loadedFiles?.splatFile;
    if (!splatFile) return;

    preserveSceneDownloads(splatFile);
    downloadBlob(splatFile, splatFile.name);
    if (!isIdentityEuler(getTransform()) || !isIdentityEuler(getSplatTransform())) {
      addNotification(
        'warning',
        'Downloaded original splat file; transforms are not baked into splat exports.',
        6000
      );
    }
  }, [addNotification, getSplatTransform, getTransform, loadedFiles]);

  // Reload data from original files
  const handleReload = useCallback(async () => {
    if (!droppedFiles) return;
    if (!await confirmReload()) return;
    reloadFiles(droppedFiles);
  }, [droppedFiles, confirmReload, reloadFiles]);

  const handleCloseScene = useCallback(async () => {
    if (!await confirmCloseScene()) return;
    resetSession();
  }, [confirmCloseScene, resetSession]);

  const hasCameras = cameras.length > 0;
  const hasImages = imageNames.length > 0 && dataset.hasImages();
  const hasMasks = dataset.hasMasks();
  const canExport = Boolean(reconstruction || activeMediaEntries.length > 0 || loadedFiles?.splatFile);

  return (
    <>
      <ControlButton
        panelId="export"
        activePanel={activePanel}
        setActivePanel={setActivePanel}
        icon={<ExportIcon className="w-6 h-6" />}
        tooltip="Export"
        onClick={handleExportFormat}
        panelTitle="Export"
        disabled={!canExport}
      >
        <div className={styles.panelContent}>
          <ExportReconstructionSection
            exportProgress={reconstructionExportProgress}
            onCancelExport={cancelModel}
            exportFormat={exportFormat}
            hasCameras={hasCameras}
            hasPendingDeletions={hasPendingDeletions}
            hasReconstruction={Boolean(reconstruction)}
            cameraModelSummary={cameraModelSummary}
            pendingDeletionCount={pendingDeletions.size}
            onExportFormatChange={setExportFormat}
            onOpenConversionModal={onOpenConversionModal}
            onOpenDeletionModal={onOpenDeletionModal}
            onDownload={handleExportFormat}
            onSaveToFile={canSaveZipToFile() ? handleSaveToFile : undefined}
            onDownloadSplat={handleDownloadSplat}
            splatFileName={loadedFiles?.splatFile?.name}
          />
          <ExportMediaSection
            onCancelImages={cancelImages}
            onCancelMasks={cancelMasks}
            hasImages={hasImages}
            hasMasks={hasMasks}
            imageExportProgress={imageExportProgress}
            jpegQuality={jpegQuality}
            maskExportProgress={maskExportProgress}
            onExportImages={handleExportImages}
            onExportMasks={handleExportMasks}
            onJpegQualityChange={setJpegQuality}
          />
          <ExportReloadSection
            canReload={Boolean(droppedFiles)}
            onReload={handleReload}
            onCloseScene={handleCloseScene}
          />
        </div>
      </ControlButton>
    </>
  );
});
