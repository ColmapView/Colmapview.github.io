import { useCallback } from 'react';
import { getViewerStartupUrl } from '../utils/hubViewerLaunch';
import type { ColmapManifest } from '../types/manifest';
import { useFileDropzone } from './useFileDropzone';
import { usePointCloudStore, useReconstructionStore } from '../store';
import { isSplatDownloadPending } from '../store/stores/reconstructionStore';
import { useNotificationStore } from '../store/core/notificationStore';
import { fetchDatasetResource } from '../utils/fetchDatasetResource';
import { clearAllCaches } from '../cache';
import { appLogger, type AppLogger } from '../utils/logger';
import { isSplatLoadingProgressForFile } from '../utils/splatLoadingProgressPolicy';
import { getInlineManifestLoadLogMessage } from '../dataset/loading/urlLoaderPolicy';
import { type RemoteSplatCandidate } from '../splat/loadingPolicy';
import { claimUrlLoad, URL_LOAD_GUARD_MESSAGE } from '../dataset/loading/urlLoaderLoadGuard';
import { handleUrlLoadFailure } from '../dataset/loading/urlLoaderErrorHandling';
import { loadManifestSource } from '../dataset/loading/urlLoaderManifestSource';
import { applySavedViewerState, decodeSharedViewerOverrides, resolveRestoredSplatSourceId } from './useUrlState';
import type { PublishedViewerState } from '../types/viewerConfig';
import { dismissDatasetTimeoutWarnings, optionalSettingsTimeoutWarning, splatListTimeoutWarning } from '../store/stores/datasetTimeoutWarnings';
import { findDatasetViewerSettingsEntry } from '../config/datasetViewerSettings';
import { huggingFaceDatasetInfoUrl } from '../utils/huggingFaceUrl';
import { checkHuggingFaceDatasetAccess } from '../features/shared/datasetAccess';
import { anySignal } from '../utils/abortSignals';
import { offerUrlLoadRetry } from '../features/startup/startupRetry';
import { canRecoverStorageAccess } from '../features/storageAccess';
import { getPointFilterWarning } from '../dataset/loading/fileDropzonePointFilterWarning';
import { dispatchUrlLoad } from './urlLoaderDispatch';
import {
  requestSplatForLoad,
  type UrlLoadContext,
  type UrlLoadOptions,
} from './urlLoaderSettingsFlow';

export type { UrlLoadOptions };

export interface UseUrlLoaderDeps {
  logger?: Pick<AppLogger, 'error' | 'info'>;
  /** Only startup loads should inherit settings from the current viewer URL. */
  applyUrlOverrides?: boolean;
}

/** URL load commands; consumers need not subscribe to their progress. */
export function useUrlLoadActions({ logger = appLogger, applyUrlOverrides = false }: UseUrlLoaderDeps = {}) {
  const { processFiles } = useFileDropzone();
  const logError = logger.error;
  const logInfo = logger.info;
  const setError = useReconstructionStore((s) => s.setError);
  const setSourceInfo = useReconstructionStore((s) => s.setSourceInfo);
  const mergeRemoteSplatCatalog = useReconstructionStore((s) => s.mergeRemoteSplatCatalog);
  const setUrlLoading = useReconstructionStore((s) => s.setUrlLoading);
  const setUrlProgress = useReconstructionStore((s) => s.setUrlProgress);
  const setUrlError = useReconstructionStore((s) => s.setUrlError);
  const finishUrlLoad = useReconstructionStore((s) => s.finishUrlLoad);

  const runLoad = useCallback(async function runLoad(
    contextUrl: string,
    work: (load: UrlLoadContext) => Promise<boolean>,
    options: UrlLoadOptions = {},
  ): Promise<boolean> {
    const claim = claimUrlLoad();
    if (!claim) {
      logInfo(URL_LOAD_GUARD_MESSAGE);
      return false;
    }
    const { signal, isCurrent, assertCurrent } = claim;
    dismissDatasetTimeoutWarnings();
    const initialSplatSelectionRevision = options.initialSplatSelectionRevision ?? useReconstructionStore.getState().splatSelectionRevision;
    const guard = <Args extends unknown[], Result>(callback: (...args: Args) => Result) =>
      (...args: Args): Result => {
        assertCurrent();
        return callback(...args);
      };
    const startupUrl = applyUrlOverrides ? getViewerStartupUrl() : null;
    const initialHash = startupUrl?.hash ?? '';
    const initialSearch = startupUrl?.search ?? '';
    let savedViewerState: PublishedViewerState | null = null;
    let autoSplatSourceId: string | undefined;
    const load: UrlLoadContext = {
      onViewerState: async (state) => { assertCurrent(); savedViewerState = state; },
      onOptionalSettingsTimeout: guard(optionalSettingsTimeoutWarning.show),
      onSplatListTimeout: guard(splatListTimeoutWarning.show),
      onRemoteSplatCatalog: guard((catalog: RemoteSplatCandidate[], baseUrl = contextUrl) => {
        mergeRemoteSplatCatalog(catalog, baseUrl);
        load.remoteCatalogMerged = true;
      }),
      onAutoSplatSource: guard((sourceId) => { autoSplatSourceId = sourceId; }),
      signal,
      assertCurrent,
      fetchImpl: guard((url, init) => fetchDatasetResource(url, undefined, {
        ...init,
        signal: init?.signal ? anySignal([signal, init.signal]) : signal,
      })),
      processFiles: guard((files, range, opts) => {
        load.hasEmbeddedViewerSettings = Boolean(findDatasetViewerSettingsEntry(files));
        return processFiles(files, range, {
          ...opts,
          signal,
          initialSplatSelectionRevision,
          deferPointFilterWarning: true,
          onViewerState: load.onViewerState,
          onSceneReplaced: guard(() => {
            clearAllCaches();
            load.sceneReplaced = true;
            opts?.onSceneReplaced?.();
          }),
        });
      }),
      setSourceInfo: guard(setSourceInfo),
      setUrlProgress: guard(setUrlProgress),
      hasEmbeddedViewerSettings: false,
      remoteCatalogMerged: false,
      sceneReplaced: false,
    };
    setUrlLoading(true);
    setUrlError(null);
    setUrlProgress({ percent: 0, message: 'Starting...' });

    try {
      const shared = await decodeSharedViewerOverrides(initialHash, initialSearch);
      assertCurrent();
      requestSplatForLoad(shared);
      const loaded = await work(load);
      assertCurrent();
      if (loaded) {
        if (load.sceneReplaced) useReconstructionStore.getState().setSourceViewerState(savedViewerState);
        await applySavedViewerState(savedViewerState, shared, assertCurrent, initialSplatSelectionRevision, autoSplatSourceId);
        assertCurrent();
        if (load.sceneReplaced) {
          const { reconstruction, wasmReconstruction } = useReconstructionStore.getState();
          const warning = getPointFilterWarning({
            minTrackLength: usePointCloudStore.getState().minTrackLength,
            pointCount: reconstruction?.globalStats.totalPoints ?? 0,
            wasmTrackLengths: wasmReconstruction?.getTrackLengths() ?? null,
            points3D: wasmReconstruction ? undefined : reconstruction?.points3D?.values(),
          });
          if (warning) useNotificationStore.getState().addNotification('warning', warning.message);
        }
        if (
          load.remoteCatalogMerged
          && resolveRestoredSplatSourceId(savedViewerState, shared, autoSplatSourceId) !== ''
          && useReconstructionStore.getState().splatSelectionRevision === initialSplatSelectionRevision
        ) {
          useReconstructionStore.getState().offerSplatPicker();
        }
      }
      return loaded;
    } catch (error) {
      if (isCurrent()) {
        const failure = handleUrlLoadFailure(error, {
          canRecoverAccess: canRecoverStorageAccess,
          clearCaches: load.sceneReplaced ? clearAllCaches : () => undefined,
          contextUrl,
          errorLog: logError,
          setError,
          setUrlError,
        });
        if (failure.access) offerUrlLoadRetry(async () => { await runLoad(contextUrl, work, options); });
      }
      return false;
    } finally {
      if (isCurrent()) {
        finishUrlLoad(signal);
        const state = useReconstructionStore.getState();
        if (!isSplatDownloadPending() && !isSplatLoadingProgressForFile(state.urlProgress, state.loadedFiles?.splatFile)) {
          setUrlLoading(false);
        }
      }
    }
  }, [logInfo, processFiles, setSourceInfo, setUrlProgress, setUrlLoading,
    setUrlError, logError, setError, finishUrlLoad, applyUrlOverrides, mergeRemoteSplatCatalog]);

  const loadFromUrl = useCallback(
    (url: string, options: UrlLoadOptions = {}): Promise<boolean> =>
      runLoad(url, (load) => dispatchUrlLoad(url, load, logInfo), options),
    [runLoad, logInfo],
  );

  const loadFromManifest = useCallback((manifest: ColmapManifest, options: UrlLoadOptions = {}): Promise<boolean> =>
    runLoad(manifest.baseUrl, async (load) => {
      const hfInfoUrl = huggingFaceDatasetInfoUrl(manifest.baseUrl);
      if (hfInfoUrl) {
        load.setUrlProgress({ percent: 0, message: 'Checking Hugging Face dataset access...' });
        await checkHuggingFaceDatasetAccess(hfInfoUrl, load.fetchImpl, load.signal);
        load.assertCurrent();
      }
      load.setUrlProgress({ percent: 1, message: 'Loading dataset files...' });
      logInfo(getInlineManifestLoadLogMessage(manifest));
      return loadManifestSource(manifest, { type: 'manifest' }, { ...load, log: logInfo });
    }, options), [runLoad, logInfo]);

  const clearUrlError = useCallback(() => setUrlError(null), [setUrlError]);
  return { loadFromUrl, loadFromManifest, clearUrlError, setUrlLoading, setUrlProgress };
}

/** Load commands and reactive status for the loading UI. */
export function useUrlLoader(deps: UseUrlLoaderDeps = {}) {
  const actions = useUrlLoadActions(deps);
  const urlLoading = useReconstructionStore((s) => s.urlLoading);
  const urlProgress = useReconstructionStore((s) => s.urlProgress);
  const urlError = useReconstructionStore((s) => s.urlError);
  return { ...actions, urlLoading, urlProgress, urlError };
}
