import { useCallback, useRef } from 'react';
import type { GaussianCloudLoadProgress } from '../../../splat/loaders/gaussianCloudLoader';
import { shouldPageSplat } from '../../../splat/loaders/pagedSplat';
import type { WebGpuGaussianSceneUploadProgress } from '../../../splat/core/gaussianSceneResources';
import type { NotificationState } from '../../../store';
import type { UrlLoadProgress } from '../../../types/manifest';
import {
  getSplatLoadedNotice,
  getSplatLoadedProgress,
  getSplatLoadingProgress,
  getSplatPhaseProgress,
  getSplatProgressStartPercent,
  getSplatReadProgress,
  getSplatUploadProgress,
  isSplatLoadingProgressForFile,
  isSplatLoadingProgressForRenderer,
  splatYieldsLoadingState,
  type SplatLoadingPhase,
  type SplatLoadingRenderer,
} from '../../../utils/splatLoadingProgressPolicy';

export interface SplatLoadingNotification {
  file: File;
  id: string;
}

export interface UseSplatLoadProgressReporterOptions {
  renderer: SplatLoadingRenderer;
  addNotification?: NotificationState['addNotification'];
  removeNotification?: NotificationState['removeNotification'];
  getUrlProgress?: () => UrlLoadProgress | null;
  setUrlLoading?: (loading: boolean) => void;
  setUrlProgress?: (progress: UrlLoadProgress | null) => void;
  isDatasetLoadPendingForSplat?: (file: File) => boolean;
  isSplatDownloadPending?: () => boolean;
  initialReportLoadingProgress?: boolean;
}

export function useSplatLoadProgressReporter({
  renderer,
  addNotification,
  removeNotification,
  getUrlProgress,
  setUrlLoading,
  setUrlProgress,
  isDatasetLoadPendingForSplat,
  isSplatDownloadPending,
  initialReportLoadingProgress = true,
}: UseSplatLoadProgressReporterOptions) {
  const loadingNotificationRef = useRef<SplatLoadingNotification | null>(null);
  const progressStartRef = useRef<{ file: File; percent: number } | null>(null);
  const reportLoadingProgressRef = useRef(initialReportLoadingProgress);

  const yieldsLoadingState = useCallback(
    (file: File) =>
      splatYieldsLoadingState(file, isSplatDownloadPending, isDatasetLoadPendingForSplat),
    [isDatasetLoadPendingForSplat, isSplatDownloadPending],
  );

  const dismissNotification = useCallback(
    (file?: File): SplatLoadingNotification | null => {
      const current = loadingNotificationRef.current;
      if (!current || (file && current.file !== file)) {
        return null;
      }

      removeNotification?.(current.id);
      loadingNotificationRef.current = null;
      return current;
    },
    [removeNotification],
  );

  const clearLoading = useCallback(
    (file?: File): boolean => {
      const dismissed = dismissNotification(file);
      if (
        dismissed &&
        !yieldsLoadingState(dismissed.file) &&
        isSplatLoadingProgressForRenderer(getUrlProgress?.(), dismissed.file, renderer)
      ) {
        setUrlLoading?.(false);
      }
      return Boolean(dismissed);
    },
    [dismissNotification, getUrlProgress, renderer, setUrlLoading, yieldsLoadingState],
  );

  const getProgressStartPercent = useCallback(
    (file: File) => {
      const current = progressStartRef.current;
      if (current?.file === file) {
        return current.percent;
      }

      const percent = getSplatProgressStartPercent(getUrlProgress?.());
      progressStartRef.current = { file, percent };
      return percent;
    },
    [getUrlProgress],
  );

  const isOwnedByAnotherRenderer = useCallback(
    (file: File) => {
      const progress = getUrlProgress?.();
      return Boolean(
        progress?.currentFile === file.name &&
          progress.splatRenderer &&
          progress.splatRenderer !== renderer,
      );
    },
    [getUrlProgress, renderer],
  );

  const startLoading = useCallback(
    (file: File, options: { requireNotificationCallbacks?: boolean; skipIfSameFile?: boolean } = {}) => {
      if (!reportLoadingProgressRef.current) {
        return;
      }

      const current = loadingNotificationRef.current;
      if (options.skipIfSameFile && current?.file === file) {
        return;
      }

      progressStartRef.current = {
        file,
        percent: getSplatProgressStartPercent(getUrlProgress?.()),
      };
      if (!yieldsLoadingState(file)) {
        setUrlLoading?.(true);
        setUrlProgress?.(
          getSplatLoadingProgress(file, {
            startPercent: progressStartRef.current.percent,
            renderer,
          }),
        );
      }

      if (options.requireNotificationCallbacks && (!addNotification || !removeNotification)) {
        return;
      }

      if (current?.file === file) {
        return;
      }

      if (current) {
        removeNotification?.(current.id);
      }

      const id = addNotification?.('info', `Loading splat: ${file.name}`, 0);
      if (id !== undefined) {
        loadingNotificationRef.current = { file, id };
      }
    },
    [addNotification, getUrlProgress, removeNotification, renderer, setUrlLoading, setUrlProgress, yieldsLoadingState],
  );

  const setPhaseProgress = useCallback(
    (file: File, phase: SplatLoadingPhase) => {
      if (!reportLoadingProgressRef.current || isOwnedByAnotherRenderer(file) || yieldsLoadingState(file)) {
        return;
      }

      setUrlProgress?.(
        getSplatPhaseProgress(file, phase, {
          startPercent: getProgressStartPercent(file),
          renderer,
        }),
      );
    },
    [getProgressStartPercent, isOwnedByAnotherRenderer, renderer, setUrlProgress, yieldsLoadingState],
  );

  const setLoadProgress = useCallback(
    (file: File, progress: GaussianCloudLoadProgress) => {
      if (!reportLoadingProgressRef.current || isOwnedByAnotherRenderer(file) || yieldsLoadingState(file)) {
        return;
      }

      const startPercent = getProgressStartPercent(file);
      switch (progress.phase) {
        case 'reading':
          setUrlProgress?.(
            getSplatReadProgress(file, {
              startPercent,
              renderer,
              loadedBytes: progress.loadedBytes,
              totalBytes: progress.totalBytes,
            }),
          );
          return;
        case 'decoding':
          setUrlProgress?.(getSplatPhaseProgress(file, 'decodingFile', { startPercent, renderer }));
          return;
        case 'packing':
          setUrlProgress?.(getSplatPhaseProgress(file, 'packingData', { startPercent, renderer }));
          return;
        case 'decoded':
          setUrlProgress?.(getSplatPhaseProgress(file, 'preparingUpload', { startPercent, renderer }));
          return;
      }
    },
    [getProgressStartPercent, isOwnedByAnotherRenderer, renderer, setUrlProgress, yieldsLoadingState],
  );

  const setUploadProgress = useCallback(
    (file: File, progress: WebGpuGaussianSceneUploadProgress) => {
      if (!reportLoadingProgressRef.current || isOwnedByAnotherRenderer(file) || yieldsLoadingState(file)) {
        return;
      }

      const startPercent = getProgressStartPercent(file);
      if (progress.phase === 'packing') {
        setUrlProgress?.(getSplatPhaseProgress(file, 'packingData', { startPercent, renderer }));
        return;
      }

      setUrlProgress?.(
        getSplatUploadProgress(file, {
          startPercent,
          renderer,
          loadedBytes: progress.uploadedBytes,
          totalBytes: progress.totalBytes,
        }),
      );
    },
    [getProgressStartPercent, isOwnedByAnotherRenderer, renderer, setUrlProgress, yieldsLoadingState],
  );

  const ownsLoading = useCallback(
    (file: File, options: { claimUntagged?: boolean; matchByFileProgress?: boolean } = {}) => {
      const progress = getUrlProgress?.();
      if (progress?.currentFile === file.name && progress.splatRenderer) {
        return progress.splatRenderer === renderer;
      }

      if (options.matchByFileProgress) {
        return loadingNotificationRef.current?.file === file || isSplatLoadingProgressForFile(progress, file);
      }

      if (options.claimUntagged && isSplatLoadingProgressForFile(progress, file)) {
        return true;
      }

      return loadingNotificationRef.current?.file === file || progressStartRef.current?.file === file;
    },
    [getUrlProgress, renderer],
  );

  const finishLoading = useCallback(
    (file: File, options: { requireHadNotification?: boolean; matchByFileProgress?: boolean } = {}) => {
      if (!ownsLoading(file, { claimUntagged: true, matchByFileProgress: options.matchByFileProgress })) {
        return;
      }

      const yieldsLoading = yieldsLoadingState(file);
      const hadNotification = clearLoading(file);
      if (!yieldsLoading) {
        setUrlProgress?.(getSplatLoadedProgress(file, { renderer }));
        setUrlLoading?.(false);
      }
      if (options.requireHadNotification && (!hadNotification || !reportLoadingProgressRef.current)) {
        return;
      }

      addNotification?.('info', ...getSplatLoadedNotice(file, shouldPageSplat(file)));
    },
    [addNotification, clearLoading, ownsLoading, renderer, setUrlLoading, setUrlProgress, yieldsLoadingState],
  );

  const failLoading = useCallback(
    (
      file: File,
      options: {
        message?: string;
        requireHadNotification?: boolean;
        matchByFileProgress?: boolean;
      } = {},
    ) => {
      const claimUntagged = options.matchByFileProgress ? true : reportLoadingProgressRef.current;
      if (!ownsLoading(file, { claimUntagged, matchByFileProgress: options.matchByFileProgress })) {
        return;
      }

      const yieldsLoading = yieldsLoadingState(file);
      const ownsExplicitProgress = isSplatLoadingProgressForRenderer(getUrlProgress?.(), file, renderer);
      const hadNotification = clearLoading(file);
      if (options.requireHadNotification && !reportLoadingProgressRef.current && !ownsExplicitProgress) {
        return;
      }

      if (!yieldsLoading) {
        setUrlLoading?.(false);
      }
      if (options.requireHadNotification && (!hadNotification || !reportLoadingProgressRef.current)) {
        return;
      }

      addNotification?.('warning', options.message ?? `Failed to load splat: ${file.name}`);
    },
    [addNotification, clearLoading, getUrlProgress, ownsLoading, renderer, setUrlLoading, yieldsLoadingState],
  );

  return {
    reportLoadingProgressRef,
    loadingNotificationRef,
    yieldsLoadingState,
    dismissNotification,
    clearLoading,
    startLoading,
    setPhaseProgress,
    setLoadProgress,
    setUploadProgress,
    ownsLoading,
    finishLoading,
    failLoading,
  };
}
