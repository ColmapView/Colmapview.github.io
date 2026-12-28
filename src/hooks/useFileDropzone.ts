import { useCallback } from 'react';
import {
  useImageMetricsStore,
  useNotificationStore,
  usePointCloudStore,
  useReconstructionStore,
  useSplatBackendStore,
  useUIStore,
} from '../store';
import { clearAllCaches } from '../cache';
import { isArchiveFile, loadZipFromFile, setActiveZipArchive } from '../dataset/loading/zipLoader';
import { scanDirectoryHandle, scanEntry } from '../utils/fileScanning';
import { appLogger } from '../utils/logger';
import { shouldStartSparkSplatRuntimePreload } from '../utils/splatBackendPolicy';
import { getSplatRendererRequirement } from '../utils/splatFilePolicy';
import { getShareActiveSplatSourceId } from '../utils/splatFileSourcePolicy';
import { collectDroppedFiles, collectFileDropPayload, isFileDrop } from '../dataset/loading/fileDropzoneDropPayload';
import { loadBrowsedDirectory, loadDropPayload, loadLocalZipFile, type SmartMediaRoutingDeps } from '../dataset/loading/fileDropzoneLocalSources';
import { processFileDropzoneFiles, type FileDropzoneWorkflowOptions } from '../dataset/loading/fileDropzoneWorkflow';
import { applySavedViewerState } from './useUrlState';
import { dismissDatasetTimeoutWarnings } from '../store/stores/datasetTimeoutWarnings';
import { beginReconstructionLoad } from '../wasm/reconstructionLoadLifecycle';
import {
  appendDroppedFilesToCurrentScene,
  appendMountToCurrentScene,
  autoMergeMasksIntoCurrentScene,
  openUnposedMediaFromVfs,
  queuePendingVideosInCurrentScene,
} from '../dataset/sceneMediaActions';
import { requestDropRoutingChoice } from '../utils/dropRoutingChoice';
import { requestVideoExtraction } from '../dataset/video/videoExtractRequest';

const smartMediaRouting: SmartMediaRoutingDeps = {
  hasActiveScene: () => {
    const state = useReconstructionStore.getState();
    return state.reconstruction !== null || state.mediaLayer !== null;
  },
  requestChoice: requestDropRoutingChoice,
  openUnposedFromVfs: openUnposedMediaFromVfs,
  appendMount: appendMountToCurrentScene,
  appendDroppedFiles: appendDroppedFilesToCurrentScene,
  autoMergeMasks: autoMergeMasksIntoCurrentScene,
  openVideoExtract: requestVideoExtraction,
  queuePendingVideos: queuePendingVideosInCurrentScene,
};

function cancelUrlLoad(): void {
  const { urlLoadController, finishUrlLoad } = useReconstructionStore.getState();
  if (urlLoadController) finishUrlLoad(urlLoadController.signal);
}

function beginLocalLoad() {
  // A splat chosen for the previous dataset must not pick one of these files' splats at their commit.
  useReconstructionStore.getState().setRequestedSplatSourceId(null);
  const initialSplatSelectionRevision = useReconstructionStore.getState().splatSelectionRevision;
  const load = beginReconstructionLoad();
  return {
    ...load,
    initialSplatSelectionRevision,
    // Timeout warnings describe the scene on screen, which a failed or cancelled load leaves in place.
    onSceneReplaced: dismissDatasetTimeoutWarnings,
  };
}

export function useFileDropzone() {
  const setReconstruction = useReconstructionStore((s) => s.setReconstruction);
  const setWasmReconstruction = useReconstructionStore((s) => s.setWasmReconstruction);
  const setLoadedFiles = useReconstructionStore((s) => s.setLoadedFiles);
  const setDroppedFiles = useReconstructionStore((s) => s.setDroppedFiles);
  const setError = useReconstructionStore((s) => s.setError);
  const setSourceInfo = useReconstructionStore((s) => s.setSourceInfo);
  const setUrlLoading = useReconstructionStore((s) => s.setUrlLoading);
  const setUrlProgress = useReconstructionStore((s) => s.setUrlProgress);
  const resetView = useUIStore((s) => s.resetView);

  /**
   * Process COLMAP files and build reconstruction.
   * @param files Map of file paths to File objects
   * @param progressRange Optional range for progress reporting. Default is 0-100.
   *                      When called from URL loader (files already downloaded), use { start: 80, end: 100 }
   */
  const processFiles = useCallback(async (
    files: Map<string, File>,
    progressRange?: { start: number; end: number },
    options: Pick<FileDropzoneWorkflowOptions, 'beforeSceneCommit' | 'onSceneReplaced' | 'replaceSplatScene' | 'reload' | 'throwOnError' | 'deferPointFilterWarning' | 'onViewerState' | 'viewerState' | 'load' | 'signal' | 'initialSplatSelectionRevision'> = {}
  ) => {
    const initialSplatSelectionRevision = options.initialSplatSelectionRevision ?? useReconstructionStore.getState().splatSelectionRevision;
    const load = options.load ?? beginReconstructionLoad();
    const assertCurrent = () => { load.assertCurrent(); options.signal?.throwIfAborted(); };
    const onViewerState = options.onViewerState ?? ((state: Parameters<typeof applySavedViewerState>[0],
      splatSelectionRevision = initialSplatSelectionRevision) => applySavedViewerState(state, null, assertCurrent, splatSelectionRevision));
    try {
      return await processFileDropzoneFiles(files, {
        showUntrackedPointCloud: () => {
          const points = usePointCloudStore.getState();
          points.setMinTrackLength(0);
          points.setShowPointCloud(true);
        },
        addNotification: useNotificationStore.getState().addNotification,
        clearSplatPsnr: useImageMetricsStore.getState().clearSplatPsnr,
        getLoadedFiles: () => useReconstructionStore.getState().loadedFiles,
        getMinTrackLength: () => usePointCloudStore.getState().minTrackLength,
        getSourceInfo: () => {
          const { imageUrlBase, sourceType } = useReconstructionStore.getState();
          return { imageUrlBase, sourceType };
        },
        getUrlLoading: () => useReconstructionStore.getState().urlLoading,
        logger: appLogger,
        // Local files carry no URL settings; URL loads pass their own handler.
        onViewerState,
        resetView,
        setDroppedFiles,
        setError,
        setLoadedFiles,
        setReconstruction,
        setUrlLoading,
        setUrlProgress,
        setWasmReconstruction,
        setMediaLayer: (layer) => useReconstructionStore.getState().setMediaLayer(layer),
        setSceneVfs: (vfs) => useReconstructionStore.getState().setSceneVfs(vfs),
        clearSfmSession: () => useReconstructionStore.getState().setSfmSessionLayer(null),
        commitReconstructionScene: (params) => useReconstructionStore.getState().commitReconstructionScene(params),
        installUnposedMediaScene: (params) => useReconstructionStore.getState().installUnposedMediaScene(params),
        // Read at drop time, not at hook render: the WebGPU renderer flips
        // availability to 'ready' asynchronously, so the freshest answer is the
        // one taken the moment a splat actually arrives.
        shouldPreloadSplatRuntime: (splatFile) => {
          const { requestedBackend, availability } = useSplatBackendStore.getState();
          // The incoming file is not active yet, so state its renderer requirement explicitly.
          return shouldStartSparkSplatRuntimePreload(requestedBackend, {
            ...availability,
            activeSplatRenderer: getSplatRendererRequirement(splatFile.name),
          });
        },
        getSplatSelectionState: () => {
          const { splatSelectionRevision, loadedFiles, splatNoneChosen } = useReconstructionStore.getState();
          return { revision: splatSelectionRevision, sourceId: getShareActiveSplatSourceId(loadedFiles, splatNoneChosen) ?? undefined };
        },
        onSplatRuntimePreloadFailed: () => useSplatBackendStore.getState().setSparkPreloadFailed(),
      }, {
        progressRange,
        beforeSceneCommit: options.beforeSceneCommit,
        onSceneReplaced: options.onSceneReplaced,
        onViewerState,
        viewerState: options.viewerState,
        load,
        signal: options.signal,
        initialSplatSelectionRevision,
        replaceSplatScene: options.replaceSplatScene ?? false,
        reload: options.reload ?? false,
        throwOnError: options.throwOnError ?? false,
        deferPointFilterWarning: options.deferPointFilterWarning ?? false,
      });
    } finally {
      load.finish();
    }
  }, [
    setReconstruction,
    setWasmReconstruction,
    setLoadedFiles,
    setDroppedFiles,
    setError,
    setUrlLoading,
    setUrlProgress,
    resetView,
  ]);

  /** Re-read the current dataset (discarding edits), keeping the splat state on screen. */
  const reloadFiles = useCallback((files: Map<string, File>) => {
    // A URL dataset's saved settings are not among its files; re-apply them like a project's own YAML.
    return processFiles(files, undefined, {
      reload: true,
      viewerState: useReconstructionStore.getState().getBoundSourceViewerState(files),
    });
  }, [processFiles]);

  /**
   * Process a ZIP file: extract COLMAP files and set up lazy image extraction.
   */
  const processZipFile = useCallback(async (zipFile: File) => {
    await loadLocalZipFile(zipFile, {
      isLoading: () => useReconstructionStore.getState().urlLoading,
      cancelUrlLoad,
      beginLoad: beginLocalLoad,
      setUrlLoading,
      setUrlProgress,
      setError,
      setSourceInfo,
      clearCaches: clearAllCaches,
      processFiles,
      loadZipFromFile,
      log: appLogger.info,
      errorLog: appLogger.error,
      setActiveZipArchive,
      openUnposedFromVfs: openUnposedMediaFromVfs,
      smartRouting: smartMediaRouting,
    });
  }, [processFiles, setUrlLoading, setUrlProgress, setError, setSourceInfo]);

  const handleDrop = useCallback(async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();

    // Prevent file drops during active loading
    const state = useReconstructionStore.getState();
    if (state.urlLoading) {
      appLogger.info('[File Dropzone] Ignoring drop during active loading');
      return;
    }

    // Only process actual file drops, not internal UI drags
    if (!isFileDrop(e.dataTransfer)) return;

    await loadDropPayload(collectFileDropPayload(e.dataTransfer), {
      isLoading: () => useReconstructionStore.getState().urlLoading,
      cancelUrlLoad,
      beginLoad: beginLocalLoad,
      setUrlLoading,
      setUrlProgress,
      setError,
      setSourceInfo,
      clearCaches: clearAllCaches,
      processFiles,
      collectDroppedFiles: (payload, scanDroppedEntry) => collectDroppedFiles(payload, scanDroppedEntry, appLogger.info),
      isArchiveFile,
      log: appLogger.info,
      errorLog: appLogger.error,
      processZipFile,
      scanEntry,
      smartRouting: smartMediaRouting,
    });
  }, [processFiles, processZipFile, setUrlLoading, setUrlProgress, setError, setSourceInfo]);

  const handleSelectFiles = useCallback(async (selectedFiles: readonly File[]) => {
    if (selectedFiles.length === 0) return;
    if (useReconstructionStore.getState().urlLoading) {
      appLogger.info('[File Dropzone] Ignoring file selection during active loading');
      return;
    }

    await loadDropPayload({
      singleFile: selectedFiles.length === 1 ? selectedFiles[0] : null,
      entries: [],
      fallbackFiles: [...selectedFiles],
    }, {
      isLoading: () => useReconstructionStore.getState().urlLoading,
      cancelUrlLoad,
      beginLoad: beginLocalLoad,
      setUrlLoading,
      setUrlProgress,
      setError,
      setSourceInfo,
      clearCaches: clearAllCaches,
      processFiles,
      collectDroppedFiles: (payload, scanDroppedEntry) => collectDroppedFiles(payload, scanDroppedEntry, appLogger.info),
      isArchiveFile,
      log: appLogger.info,
      errorLog: appLogger.error,
      processZipFile,
      scanEntry,
      smartRouting: smartMediaRouting,
    });
  }, [processFiles, processZipFile, setUrlLoading, setUrlProgress, setError, setSourceInfo]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleBrowse = useCallback(async () => {
    await loadBrowsedDirectory({
      isLoading: () => useReconstructionStore.getState().urlLoading,
      cancelUrlLoad,
      beginLoad: beginLocalLoad,
      setUrlLoading,
      setUrlProgress,
      setError,
      setSourceInfo,
      clearCaches: clearAllCaches,
      processFiles,
      log: appLogger.info,
      errorLog: appLogger.error,
      pickDirectory: 'showDirectoryPicker' in window
        ? () => window.showDirectoryPicker()
        : undefined,
      scanDirectoryHandle,
      smartRouting: smartMediaRouting,
    });
  }, [processFiles, setError, setUrlLoading, setUrlProgress, setSourceInfo]);

  return {
    handleDrop,
    handleDragOver,
    handleSelectFiles,
    processFiles,
    reloadFiles,
    processZipFile,
    handleBrowse,
  };
}
