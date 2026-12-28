/**
 * Export panel extracted from ViewerControls.tsx.
 * Handles exporting reconstruction data in various formats.
 */

import { memo, useState, useMemo, useCallback } from 'react';
import { useDataset } from '../../../dataset';
import { useFileDropzone } from '../../../hooks/useFileDropzone';
import { ExportIcon } from '../../../icons';
import { getActiveMediaEntries } from '../../../store/core/sceneLayers';
import { controlPanelStyles } from '../../../theme';
import { downloadBlob } from '../../../utils/download';
import { preserveSceneDownloads } from '../../../archive/sceneFiles';
import { isIdentityEuler } from '../../../utils/sim3dTransforms';
import { canSaveZipToFile } from '../../../utils/zipFileDestination';
import { ControlButton, type PanelType } from '../shared/ControlComponents';
import {
  executeImagesZipExport,
  executeMasksZipExport,
  executeReconstructionExport,
} from './exportPanelController';
import {
  ExportMediaSection,
  ExportReconstructionSection,
  ExportReloadSection,
} from './ExportPanelSections';
import { getCameraModelSummary, type ExportFormat } from './exportPanelViewModel';
import { useCancellableExport } from './useCancellableExport';
import { useExportPanelStoreFacade } from './useExportPanelStoreFacade';

const styles = controlPanelStyles;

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
      getSceneOverlay,
      getReconstructionOrigin,
      getMediaLayer,
      getSfmActiveOutputPrefix,
    },
    transform: { getTransform, getSplatTransform },
    deletion: { pendingDeletions, getPendingDeletionCount, applyDeletionsToData },
    actions: { addNotification, confirmCloseScene, confirmReload, resetSession },
  } = useExportPanelStoreFacade();
  const dataset = useDataset();
  const { reloadFiles } = useFileDropzone();

  const hasPendingDeletions = pendingDeletions.size > 0;

  // Image export state
  const [jpegQuality, setJpegQuality] = useState(85);
  const exportSource = useMemo(() => ({ dataset, reconstruction }), [dataset, reconstruction]);
  const { progress: imageExportProgress, run: runImages, cancel: cancelImages } = useCancellableExport(exportSource);
  const { progress: maskExportProgress, run: runMasks, cancel: cancelMasks } = useCancellableExport(exportSource);
  // Applying confirmed deletions updates reconstruction and mediaLayer without replacing this dataset.
  const { progress: reconstructionExportProgress, run: runModel, cancel: cancelModel } = useCancellableExport(dataset);

  // Format export state
  const [exportFormat, setExportFormat] = useState<ExportFormat>('binary');

  // Get cameras from reconstruction
  const cameras = useMemo(() => {
    if (!reconstruction) return [];
    return Array.from(reconstruction.cameras.entries());
  }, [reconstruction]);

  const cameraModelSummary = useMemo(() => getCameraModelSummary(cameras), [cameras]);

  const runExportFormat = useCallback(
    async (saveToFile: boolean) => {
      if (!reconstruction) return;
      await runModel((signal, setProgress) =>
        executeReconstructionExport({
          exportFormat,
          saveToFile,
          loadedFiles,
          mediaLayer,
          sfmSessionLayer,
          dataset,
          signal,
          onProgress: (percent) => setProgress(percent),
          context: {
            getSceneOverlay,
            getReconstructionOrigin,
            getMediaLayer,
            getSfmActiveOutputPrefix,
            getLiveReconstruction,
            getTransform,
            getPendingDeletionCount,
            applyDeletionsToData,
            addNotification,
          },
        }),
      );
    },
    [
      reconstruction,
      runModel,
      exportFormat,
      loadedFiles,
      mediaLayer,
      sfmSessionLayer,
      dataset,
      getSceneOverlay,
      getReconstructionOrigin,
      getMediaLayer,
      getSfmActiveOutputPrefix,
      getLiveReconstruction,
      getTransform,
      getPendingDeletionCount,
      applyDeletionsToData,
      addNotification,
    ],
  );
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

  const handleExportImages = useCallback(async () => {
    await runImages((signal, setProgress) =>
      executeImagesZipExport({
        imageNames,
        jpegQualityPercent: jpegQuality,
        dataset,
        overlay: getSceneOverlay(),
        signal,
        setProgress,
        addNotification,
      }),
    );
  }, [imageNames, dataset, jpegQuality, addNotification, runImages, getSceneOverlay]);

  const handleExportMasks = useCallback(async () => {
    await runMasks((signal, setProgress) =>
      executeMasksZipExport({
        imageNames,
        dataset,
        overlay: getSceneOverlay(),
        signal,
        setProgress,
        addNotification,
      }),
    );
  }, [imageNames, dataset, addNotification, runMasks, getSceneOverlay]);

  const handleDownloadSplat = useCallback(() => {
    const splatFile = loadedFiles?.splatFile;
    if (!splatFile) return;

    preserveSceneDownloads(splatFile);
    downloadBlob(splatFile, splatFile.name);
    if (!isIdentityEuler(getTransform()) || !isIdentityEuler(getSplatTransform())) {
      addNotification(
        'warning',
        'Downloaded original splat file; transforms are not baked into splat exports.',
        6000,
      );
    }
  }, [addNotification, getSplatTransform, getTransform, loadedFiles]);

  const handleReload = useCallback(async () => {
    if (!droppedFiles) return;
    if (!(await confirmReload())) return;
    reloadFiles(droppedFiles);
  }, [droppedFiles, confirmReload, reloadFiles]);

  const handleCloseScene = useCallback(async () => {
    if (!(await confirmCloseScene())) return;
    resetSession();
  }, [confirmCloseScene, resetSession]);

  const hasCameras = cameras.length > 0;
  const hasImages = imageNames.length > 0 && dataset.hasImages();
  const hasMasks = dataset.hasMasks();
  const hasPendingVideos = (mediaLayer?.pendingVideos.length ?? 0) > 0;
  const canExport = Boolean(
    reconstruction || activeMediaEntries.length > 0 || hasPendingVideos || loadedFiles?.splatFile,
  );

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
