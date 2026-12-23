import { useCallback, useEffect, useLayoutEffect, useRef, type JSX } from 'react';
import type * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { appLogger } from '../../utils/logger';
import { requestSceneRender } from '../../utils/sceneRenderInvalidation';
import type { NotificationState } from '../../store';
import type { UrlLoadProgress } from '../../types/manifest';
import type { GaussianCloud, LoadedGaussianCloud } from '../../splat/gaussianCloud';
import { shouldPageSplat } from '../../splat/pagedSplat';
import { finishTrainingPreview, getTrainedScene, releaseTrainedScene } from '../../splat/training/resident';
import type { SplatPageDisplay } from './pagedSplatView';
import {
  createWebGpuSplatFrameSnapshot,
  registerWebGpuSplatCamera,
  registerWebGpuSplatCanvasHost,
  resizeWebGpuSplatCanvas,
  syncWebGpuSplatFrameSnapshot,
  type WebGpuSplatFrameSnapshot,
} from './WebGpuSplatCanvasRuntime';
import type { VisibleWebGpuSplatRendererAdapter } from '../../splat/webgpu/visibleSplatRendererAdapter';
import { isWebGpuGaussianCloudFile } from './WebGpuSplatCanvasLayerPolicy';
import {
  WEBGPU_SPLAT_ADAPTER_UNAVAILABLE_REASON,
  getBrowserWebGpuProvider,
  getWebGpuAdapterUnavailableDetailReason,
  isWebGpuAdapterUnavailableReason,
  requestPreferredWebGpuSplatAdapter,
  type WebGpuSplatDeviceOptions,
} from '../../splat/webgpu/webGpuSplatDevice';
import {
  createVisibleWebGpuSplatSceneId,
} from '../../splat/webgpu/visibleSplatRuntimeRegistry';
import {
  getWebGpuSplatRequiredLimitsForCloud,
  WEBGPU_PORTABLE_DEFAULT_LIMITS,
  type WebGpuSplatRequiredLimits,
} from '../../splat/webgpu/webGpuSplatLimits';
import {
  createCachedWebGpuSh0FallbackCloud,
} from '../../splat/webgpu/webGpuCloudFallback';
import {
  nowMs,
  sameWebGpuSplatCameraPose,
  waitForWebGpuSplatViewIdle,
} from './webGpuSplatViewIdle';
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
} from '../../utils/splatLoadingProgressPolicy';
import type { GaussianCloudLoadProgress } from '../../splat/gaussianCloudLoader';
import type { WebGpuGaussianSceneUploadProgress } from '../../splat/webgpu/gaussianSceneResources';

// The adapter pulls in gs-toolbox; keep it off the eager Spark/scene path.
const loadVisibleRenderer = () => import('../../splat/webgpu/visibleSplatRendererAdapter');

const PROGRESSIVE_SPLAT_MIN_GAUSSIANS = 1_000_000;
const PROGRESSIVE_PREVIEW_FIRST_FRAME_TIMEOUT_MS = 1500;
// After the fast SH0 preview, hold off on the heavy full higher-order SH upload
// until the camera has been still for this long, so loading/interaction stays
// snappy and the view "sharpens" once it settles.
const FULL_SH_UPGRADE_IDLE_MS = 250;
const WEBGPU_ADAPTER_UNAVAILABLE_INITIAL_RETRY_DELAY_MS = 3000;
const WEBGPU_ADAPTER_UNAVAILABLE_MAX_RETRY_DELAY_MS = 30000;
const WEBGPU_ADAPTER_UNAVAILABLE_MAX_RETRIES = 3;

interface WebGpuSplatAdapterPreflight {
  adapter: NonNullable<WebGpuSplatDeviceOptions['adapter']>;
  limits: WebGpuSplatRequiredLimits;
}

interface SplatLoadingNotification {
  file: File;
  id: string;
}

export function WebGpuSplatCanvasLayer({
  mounted,
  visible,
  splatFile,
  pages,
  addNotification,
  removeNotification,
  getUrlProgress,
  setUrlLoading,
  setUrlProgress,
  reportLoadingProgress = true,
  isDatasetLoadPendingForSplat,
  isSplatDownloadPending,
  onRuntimeReady,
  onMetricRuntimeReady,
  onRuntimeFailed,
  onAdapterUnavailable,
}: {
  mounted?: boolean;
  visible: boolean;
  splatFile?: File;
  pages?: SplatPageDisplay;
  addNotification?: NotificationState['addNotification'];
  removeNotification?: NotificationState['removeNotification'];
  getUrlProgress?: () => UrlLoadProgress | null;
  setUrlLoading?: (loading: boolean) => void;
  setUrlProgress?: (progress: UrlLoadProgress | null) => void;
  reportLoadingProgress?: boolean;
  /** A pending dataset load has not handed this splat to its renderer yet. */
  isDatasetLoadPendingForSplat?: (file: File) => boolean;
  /** A tile download is pending: the loading state is its own. */
  isSplatDownloadPending?: () => boolean;
  onRuntimeReady?: () => void;
  onMetricRuntimeReady?: () => void;
  onRuntimeFailed?: (reason: string) => void;
  onAdapterUnavailable?: (reason: string) => void;
}): JSX.Element | null {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<VisibleWebGpuSplatRendererAdapter | null>(null);
  const latestFrameRef = useRef<WebGpuSplatFrameSnapshot | null>(null);
  const lastFrameChangeAtRef = useRef(0);
  const readyReportedRef = useRef(false);
  const loadingNotificationRef = useRef<SplatLoadingNotification | null>(null);
  const progressStartRef = useRef<{ file: File; percent: number } | null>(null);
  const reportLoadingProgressRef = useRef(reportLoadingProgress);
  const shouldMount = mounted ?? visible;

  const yieldsLoadingState = useCallback((file: File) =>
    splatYieldsLoadingState(file, isSplatDownloadPending, isDatasetLoadPendingForSplat),
  [isDatasetLoadPendingForSplat, isSplatDownloadPending]);

  const dismissSplatLoadingNotification = useCallback((file?: File): SplatLoadingNotification | null => {
    const current = loadingNotificationRef.current;
    if (!current || (file && current.file !== file)) {
      return null;
    }

    removeNotification?.(current.id);
    loadingNotificationRef.current = null;
    return current;
  }, [removeNotification]);

  const clearSplatLoadingNotification = useCallback((file?: File) => {
    const dismissed = dismissSplatLoadingNotification(file);
    if (dismissed && !yieldsLoadingState(dismissed.file)
      && isSplatLoadingProgressForRenderer(getUrlProgress?.(), dismissed.file, 'webgpu')) {
      setUrlLoading?.(false);
    }
    return Boolean(dismissed);
  }, [dismissSplatLoadingNotification, getUrlProgress, setUrlLoading, yieldsLoadingState]);

  const startSplatLoadingNotification = useCallback((file: File) => {
    if (!reportLoadingProgressRef.current) {
      return;
    }

    progressStartRef.current = {
      file,
      percent: getSplatProgressStartPercent(getUrlProgress?.()),
    };
    if (!yieldsLoadingState(file)) {
      setUrlLoading?.(true);
      setUrlProgress?.(getSplatLoadingProgress(file, {
        startPercent: progressStartRef.current.percent,
        renderer: 'webgpu',
      }));
    }

    if (!addNotification || !removeNotification) {
      return;
    }

    const current = loadingNotificationRef.current;
    if (current?.file === file) {
      return;
    }

    if (current) {
      removeNotification(current.id);
    }

    const id = addNotification('info', `Loading splat: ${file.name}`, 0);
    loadingNotificationRef.current = { file, id };
  }, [addNotification, getUrlProgress, removeNotification, setUrlLoading, setUrlProgress, yieldsLoadingState]);

  const getProgressStartPercent = useCallback((file: File) => {
    const current = progressStartRef.current;
    if (current?.file === file) {
      return current.percent;
    }

    const percent = getSplatProgressStartPercent(getUrlProgress?.());
    progressStartRef.current = { file, percent };
    return percent;
  }, [getUrlProgress]);

  const setSplatPhaseProgress = useCallback((file: File, phase: SplatLoadingPhase) => {
    if (!reportLoadingProgressRef.current || yieldsLoadingState(file)) {
      return;
    }

    setUrlProgress?.(getSplatPhaseProgress(file, phase, {
      startPercent: getProgressStartPercent(file),
      renderer: 'webgpu',
    }));
  }, [getProgressStartPercent, setUrlProgress, yieldsLoadingState]);

  useLayoutEffect(() => {
    if (!reportLoadingProgress) {
      reportLoadingProgressRef.current = false;
      dismissSplatLoadingNotification();
      return;
    }

    if (reportLoadingProgressRef.current) {
      return;
    }

    reportLoadingProgressRef.current = true;
    if (
      shouldMount &&
      splatFile &&
      isWebGpuGaussianCloudFile(splatFile) &&
      !getTrainedScene(splatFile) &&
      !readyReportedRef.current
    ) {
      startSplatLoadingNotification(splatFile);
      setSplatPhaseProgress(splatFile, 'preparingRenderer');
    }
  }, [
    dismissSplatLoadingNotification,
    reportLoadingProgress,
    setSplatPhaseProgress,
    shouldMount,
    splatFile,
    startSplatLoadingNotification,
  ]);

  const setSplatLoadProgress = useCallback((file: File, progress: GaussianCloudLoadProgress) => {
    if (!reportLoadingProgressRef.current || yieldsLoadingState(file)) {
      return;
    }

    const startPercent = getProgressStartPercent(file);
    switch (progress.phase) {
      case 'reading':
        setUrlProgress?.(getSplatReadProgress(file, {
          startPercent,
          renderer: 'webgpu',
          loadedBytes: progress.loadedBytes,
          totalBytes: progress.totalBytes,
        }));
        return;
      case 'decoding':
        setUrlProgress?.(getSplatPhaseProgress(file, 'decodingFile', { startPercent, renderer: 'webgpu' }));
        return;
      case 'packing':
        setUrlProgress?.(getSplatPhaseProgress(file, 'packingData', { startPercent, renderer: 'webgpu' }));
        return;
      case 'decoded':
        setUrlProgress?.(getSplatPhaseProgress(file, 'preparingUpload', { startPercent, renderer: 'webgpu' }));
        return;
    }
  }, [getProgressStartPercent, setUrlProgress, yieldsLoadingState]);

  const setSplatUploadProgress = useCallback((file: File, progress: WebGpuGaussianSceneUploadProgress) => {
    if (!reportLoadingProgressRef.current || yieldsLoadingState(file)) {
      return;
    }

    const startPercent = getProgressStartPercent(file);
    if (progress.phase === 'packing') {
      setUrlProgress?.(getSplatPhaseProgress(file, 'packingData', { startPercent, renderer: 'webgpu' }));
      return;
    }

    setUrlProgress?.(getSplatUploadProgress(file, {
      startPercent,
      renderer: 'webgpu',
      loadedBytes: progress.uploadedBytes,
      totalBytes: progress.totalBytes,
    }));
  }, [getProgressStartPercent, setUrlProgress, yieldsLoadingState]);

  const ownsWebGpuSplatLoading = useCallback((file: File, options: { claimUntagged?: boolean } = {}) => {
    const progress = getUrlProgress?.();
    if (progress?.currentFile === file.name && progress.splatRenderer) {
      return progress.splatRenderer === 'webgpu';
    }

    if (options.claimUntagged && isSplatLoadingProgressForFile(progress, file)) {
      return true;
    }

    return loadingNotificationRef.current?.file === file
      || progressStartRef.current?.file === file;
  }, [getUrlProgress]);

  const finishSplatLoadingNotification = useCallback((file: File) => {
    if (!ownsWebGpuSplatLoading(file, { claimUntagged: true })) {
      return;
    }

    const yieldsLoading = yieldsLoadingState(file);
    const hadNotification = clearSplatLoadingNotification(file);
    if (!yieldsLoading) {
      setUrlProgress?.(getSplatLoadedProgress(file, { renderer: 'webgpu' }));
      setUrlLoading?.(false);
    }
    if (!hadNotification || !reportLoadingProgressRef.current) {
      return;
    }

    addNotification?.('info', ...getSplatLoadedNotice(file));
  }, [addNotification, clearSplatLoadingNotification, ownsWebGpuSplatLoading, setUrlLoading, setUrlProgress, yieldsLoadingState]);

  const failSplatLoadingNotification = useCallback((file: File) => {
    if (!ownsWebGpuSplatLoading(file, { claimUntagged: reportLoadingProgressRef.current })) {
      return;
    }

    const yieldsLoading = yieldsLoadingState(file);
    const ownsExplicitWebGpuProgress = isSplatLoadingProgressForRenderer(getUrlProgress?.(), file, 'webgpu');
    const hadNotification = clearSplatLoadingNotification(file);
    if (!reportLoadingProgressRef.current && !ownsExplicitWebGpuProgress) {
      return;
    }

    if (!yieldsLoading) {
      setUrlLoading?.(false);
    }
    if (!hadNotification || !reportLoadingProgressRef.current) {
      return;
    }

    addNotification?.('warning', `Failed to load splat: ${file.name}`);
  }, [addNotification, clearSplatLoadingNotification, getUrlProgress, ownsWebGpuSplatLoading, setUrlLoading, yieldsLoadingState]);

  const reportReady = useCallback((file: File) => {
    if (readyReportedRef.current) {
      return;
    }

    readyReportedRef.current = true;
    finishSplatLoadingNotification(file);
    onRuntimeReady?.();
    requestSceneRender();
  }, [finishSplatLoadingNotification, onRuntimeReady]);

  useLayoutEffect(() => {
    return () => {
      clearSplatLoadingNotification();
    };
  }, [clearSplatLoadingNotification]);

  useLayoutEffect(() => {
    if (!shouldMount || !canvasRef.current) {
      return;
    }

    const canvas = canvasRef.current;
    latestFrameRef.current = null;
    return registerWebGpuSplatCanvasHost({
      canvas,
      file: splatFile,
      captureFrame: () => rendererRef.current?.captureFrame()
        ?? Promise.reject(new Error('The splat view is still loading. Try capturing it again when loading finishes.')),
      setFrameSnapshot(snapshot: WebGpuSplatFrameSnapshot) {
        resizeWebGpuSplatCanvas(canvas, snapshot.viewport);
        if (!latestFrameRef.current || !sameWebGpuSplatCameraPose(latestFrameRef.current, snapshot)) {
          lastFrameChangeAtRef.current = nowMs();
        }
        latestFrameRef.current = snapshot;
        rendererRef.current?.setFrameSnapshot(snapshot);
      },
    });
  }, [shouldMount, splatFile]);

  // Detach the old renderer and its device-loss listener in the same commit
  // that switches files, before the shared canvas can present the old model.
  useLayoutEffect(() => {
    if (!shouldMount || !canvasRef.current || !splatFile || !isWebGpuGaussianCloudFile(splatFile)) {
      return;
    }

    const canvas = canvasRef.current;
    const sourceFile = splatFile;
    const paged = shouldPageSplat(sourceFile);
    if (paged && pages?.file !== sourceFile) return;
    let disconnectPages: (() => void) | undefined;
    rendererRef.current = null;
    readyReportedRef.current = false;
    const controller = new AbortController();
    const { signal } = controller;
    let renderer: VisibleWebGpuSplatRendererAdapter | null = null;
    let failureReported = false;
    let adapterUnavailableRetryId: ReturnType<typeof setTimeout> | null = null;
    let adapterUnavailableLogged = false;
    let adapterUnavailableReported = false;
    let adapterUnavailablePausedLogged = false;
    let adapterUnavailableRetryAttempts = 0;
    let adapterUnavailableRetryDelayMs = WEBGPU_ADAPTER_UNAVAILABLE_INITIAL_RETRY_DELAY_MS;
    let adapterPreflightPromise: Promise<WebGpuSplatAdapterPreflight> | null = null;
    let loadedPromise: Promise<LoadedGaussianCloud> | null = null;
    let loadedLogged = false;

    function reportFailure(reason: string): void {
      if (signal.aborted || failureReported) {
        return;
      }

      failureReported = true;
      appLogger.warn(`[WebGPU Splats] Failed to initialize runtime for ${sourceFile.name}: ${reason}`);
      onRuntimeFailed?.(reason);
    }

    function getLoadedCloud(): Promise<LoadedGaussianCloud> {
      if (!loadedPromise) {
        loadedPromise = loadSplatCloud(sourceFile, (progress) => {
          if (!signal.aborted) {
            setSplatLoadProgress(sourceFile, progress);
          }
        }, signal);
      }
      return loadedPromise;
    }
    function preflightAdapterAvailable(): Promise<WebGpuSplatAdapterPreflight> {
      if (!adapterPreflightPromise) {
        adapterPreflightPromise = requestWebGpuSplatAdapterLimits();
      }
      return adapterPreflightPromise;
    }

    function scheduleAdapterUnavailableRetry(): boolean {
      if (signal.aborted || adapterUnavailableRetryId) {
        return true;
      }

      if (adapterUnavailableRetryAttempts >= WEBGPU_ADAPTER_UNAVAILABLE_MAX_RETRIES) {
        return false;
      }

      adapterUnavailableRetryAttempts += 1;
      adapterUnavailableRetryId = setTimeout(() => {
        adapterUnavailableRetryId = null;
        void initializeAndLoad();
      }, adapterUnavailableRetryDelayMs);
      adapterUnavailableRetryDelayMs = Math.min(
        adapterUnavailableRetryDelayMs * 2,
        WEBGPU_ADAPTER_UNAVAILABLE_MAX_RETRY_DELAY_MS
      );
      return true;
    }

    function loadAfterHandoffFailure(reason: string) {
      if (signal.aborted) return;
      appLogger.warn(`[WebGPU Splats] Cannot reuse ${sourceFile.name} on the training device; loading the file: ${reason}`);
      renderer?.dispose();
      renderer = rendererRef.current = null;
      readyReportedRef.current = false;
      releaseTrainedScene(sourceFile);
      void initializeAndLoad();
    }

    async function initializeAndLoad(): Promise<void> {
      const trainedScene = getTrainedScene(sourceFile);
      if (trainedScene) {
        try {
          const { createResidentVisibleWebGpuSplatRendererAdapter } = await loadVisibleRenderer();
          if (signal.aborted) return;
          if (getTrainedScene(sourceFile) !== trainedScene) return initializeAndLoad();

          renderer = rendererRef.current = createResidentVisibleWebGpuSplatRendererAdapter(canvas, trainedScene, {
            onFirstFrame: () => {
              if (signal.aborted || readyReportedRef.current) return;
              readyReportedRef.current = true;
              onRuntimeReady?.();
              onMetricRuntimeReady?.();
              finishTrainingPreview(sourceFile);
              requestSceneRender();
            },
            onError: loadAfterHandoffFailure,
          });
          if (latestFrameRef.current) renderer.setFrameSnapshot(latestFrameRef.current);
          requestSceneRender();
        } catch (error) {
          loadAfterHandoffFailure(error instanceof Error ? error.message : String(error));
        }
        return;
      }

      try {
        startSplatLoadingNotification(sourceFile);
        setSplatPhaseProgress(sourceFile, 'preparingRenderer');

        const adapterPreflight = await preflightAdapterAvailable();
        if (signal.aborted) return;

        if (paged && pages) {
          const { createVisibleWebGpuSplatRendererAdapter } = await loadVisibleRenderer();
          if (signal.aborted) return;
          const pageRenderer = await createVisibleWebGpuSplatRendererAdapter(canvas, {
            adapter: adapterPreflight.adapter,
            signal,
            onFirstFrame: () => {
              if (signal.aborted || readyReportedRef.current) return;
              setSplatPhaseProgress(sourceFile, 'renderingFirstFrame');
              reportReady(sourceFile);
            },
            onError: reportFailure,
          });
          if (signal.aborted) {
            pageRenderer.dispose();
            return;
          }
          renderer = rendererRef.current = pageRenderer;
          if (latestFrameRef.current) pageRenderer.setFrameSnapshot(latestFrameRef.current);
          setSplatPhaseProgress(sourceFile, 'readingFile');
          const sceneId = createVisibleWebGpuSplatSceneId(sourceFile);
          let pageNumber = 0;
          const handlePageError = (error: unknown) => {
            if (signal.aborted) return;
            reportFailure(error instanceof Error ? error.message : String(error));
            if (!readyReportedRef.current) failSplatLoadingNotification(sourceFile);
          };
          disconnectPages = pages.connectPacked && pageRenderer.loadPackedCloud
            ? pages.connectPacked(async packed => {
              if (signal.aborted || failureReported) return;
              // Consecutive pages can share name, size and timestamp. Never reuse
              // their GPU buffers by metadata or register a page as the full scene.
              pageNumber++;
              await pageRenderer.loadPackedCloud!(packed, {
                sceneId: `${sceneId}:page:${pageNumber}`,
                labelPrefix: `webgpu splat ${sourceFile.name} page ${pageNumber}`,
                onUploadProgress: progress => {
                  if (!signal.aborted && !readyReportedRef.current) setSplatUploadProgress(sourceFile, progress);
                },
              });
              if (!signal.aborted) requestSceneRender();
            }, handlePageError)
            : pages.connect(async page => {
              const loaded = page && await loadSplatCloud(page, progress => {
                if (!signal.aborted && !readyReportedRef.current) setSplatLoadProgress(sourceFile, progress);
              }, signal);
              if (signal.aborted || failureReported) return;
              pageNumber++;
              await pageRenderer.loadCloud(loaded?.cloud ?? null, {
                sceneId: `${sceneId}:page:${pageNumber}`,
                labelPrefix: `webgpu splat ${sourceFile.name} page ${pageNumber}`,
                onUploadProgress: progress => {
                  if (!signal.aborted && !readyReportedRef.current) setSplatUploadProgress(sourceFile, progress);
                },
              });
              if (!signal.aborted) requestSceneRender();
            }, handlePageError);
          return;
        }

        const loaded = await getLoadedCloud();
        if (signal.aborted) return;

        if (!loadedLogged) {
          loadedLogged = true;
          appLogger.info(
            `[WebGPU Splats] Loaded ${sourceFile.name}: ${loaded.cloud.count.toLocaleString()} gaussians, SH degree ${loaded.cloud.shDegree}, SH ${formatByteSize(loaded.cloud.shN?.byteLength ?? 0)}`
          );
        }

        const nextRenderer = await createLoadedVisibleRenderer({
          canvas,
          loadedFile: loaded.file,
          cloud: loaded.cloud,
          adapter: adapterPreflight.adapter,
          adapterLimits: adapterPreflight.limits,
          onRendererCreated: (createdRenderer) => {
            renderer = createdRenderer;
            rendererRef.current = createdRenderer;
            if (latestFrameRef.current) {
              createdRenderer.setFrameSnapshot(latestFrameRef.current);
            }
          },
          signal,
          waitForViewIdle: () => waitForWebGpuSplatViewIdle(
            () => lastFrameChangeAtRef.current,
            FULL_SH_UPGRADE_IDLE_MS,
            () => signal.aborted
          ),
          reportReady: () => {
            if (!signal.aborted) {
              reportReady(sourceFile);
            }
          },
          reportMetricReady: () => {
            if (!signal.aborted) {
              onMetricRuntimeReady?.();
            }
          },
          onError: reportFailure,
          onShFallback: (reason) => {
            appLogger.warn(
              `[WebGPU Splats] Using SH0-only rendering for ${loaded.file.name}: ${reason}`
            );
          },
          onProgress: (phase) => {
            if (!signal.aborted) {
              setSplatPhaseProgress(sourceFile, phase);
            }
          },
          onUploadProgress: (progress) => {
            if (!signal.aborted) {
              setSplatUploadProgress(sourceFile, progress);
            }
          },
        });
        if (signal.aborted) {
          nextRenderer.dispose();
          return;
        }

        renderer = nextRenderer;
        rendererRef.current = renderer;
        if (latestFrameRef.current) {
          renderer.setFrameSnapshot(latestFrameRef.current);
        }
      } catch (error) {
        if (signal.aborted) return;

        const reason = error instanceof Error ? error.message : String(error);
        if (rendererRef.current === renderer) {
          rendererRef.current = null;
          renderer = null;
        }
        if (isWebGpuAdapterUnavailableReason(reason)) {
          adapterPreflightPromise = null;
          const unavailableReason = getWebGpuAdapterUnavailableDetailReason(getBrowserWebGpuProvider());
          if (!adapterUnavailableLogged) {
            adapterUnavailableLogged = true;
            appLogger.warn(`[WebGPU Splats] ${unavailableReason} for ${sourceFile.name}; retrying in the background`);
          }
          if (!adapterUnavailableReported) {
            adapterUnavailableReported = true;
            onAdapterUnavailable?.(unavailableReason);
          }
          clearSplatLoadingNotification(sourceFile);
          const retryScheduled = scheduleAdapterUnavailableRetry();
          if (!retryScheduled && !adapterUnavailablePausedLogged) {
            adapterUnavailablePausedLogged = true;
            appLogger.warn(
              `[WebGPU Splats] ${unavailableReason} for ${sourceFile.name}; WebGPU loading is paused until the browser GPU process recovers`
            );
            reportFailure(getWebGpuAdapterRecoveryFailureReason(unavailableReason));
          }
          return;
        }

        reportFailure(reason);
        failSplatLoadingNotification(sourceFile);
      }
    }

    void initializeAndLoad();

    return () => {
      controller.abort();
      clearTimeout(adapterUnavailableRetryId ?? undefined);
      disconnectPages?.();
      clearSplatLoadingNotification(sourceFile);
      renderer?.dispose();
      if (rendererRef.current === renderer) {
        rendererRef.current = null;
      }
    };
  }, [
    clearSplatLoadingNotification,
    failSplatLoadingNotification,
    onAdapterUnavailable,
    onMetricRuntimeReady,
    onRuntimeFailed,
    onRuntimeReady,
    pages,
    reportReady,
    setSplatLoadProgress,
    setSplatPhaseProgress,
    setSplatUploadProgress,
    shouldMount,
    splatFile,
    startSplatLoadingNotification,
  ]);

  if (!shouldMount) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="webgpu-splat-canvas"
      className={`pointer-events-none absolute inset-0 z-0 h-full w-full ${visible ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}

async function loadSplatCloud(
  file: File,
  onProgress: (progress: GaussianCloudLoadProgress) => void,
  signal?: AbortSignal
) {
  // As with the visible renderer, only load gs-toolbox on the WebGPU path.
  const { loadGaussianCloudFromFile } = await import('../../splat/gaussianCloudLoader');
  return loadGaussianCloudFromFile(file, { onProgress, signal });
}

async function requestWebGpuSplatAdapterLimits(
  requestTimeoutMs?: number
): Promise<WebGpuSplatAdapterPreflight> {
  const gpu = getBrowserWebGpuProvider();
  if (!gpu) {
    throw new Error('WebGPU is not supported by this browser');
  }

  const adapter = await requestPreferredWebGpuSplatAdapter(gpu, undefined, requestTimeoutMs);
  if (!adapter) {
    throw new Error(WEBGPU_SPLAT_ADAPTER_UNAVAILABLE_REASON);
  }

  return {
    adapter,
    limits: {
      maxBufferSize: getAdapterLimit(
        adapter.limits,
        'maxBufferSize',
        WEBGPU_PORTABLE_DEFAULT_LIMITS.maxBufferSize
      ),
      maxStorageBufferBindingSize: getAdapterLimit(
        adapter.limits,
        'maxStorageBufferBindingSize',
        WEBGPU_PORTABLE_DEFAULT_LIMITS.maxStorageBufferBindingSize
      ),
    },
  };
}

function getAdapterLimit(
  limits: GPUSupportedLimits | undefined,
  name: 'maxBufferSize' | 'maxStorageBufferBindingSize',
  fallback: number
): number {
  const value = limits?.[name];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function getWebGpuAdapterRecoveryFailureReason(unavailableReason: string): string {
  return `${unavailableReason}; adapter recovery did not succeed after retry. Restart the browser GPU process or close and reopen Chrome.`;
}

async function createLoadedVisibleRenderer({
  canvas,
  loadedFile,
  cloud,
  adapter,
  adapterLimits,
  onRendererCreated,
  signal,
  waitForViewIdle,
  reportReady,
  reportMetricReady,
  onError,
  onShFallback,
  onProgress,
  onUploadProgress,
}: {
  canvas: HTMLCanvasElement;
  loadedFile: File;
  cloud: GaussianCloud;
  adapter?: WebGpuSplatDeviceOptions['adapter'];
  adapterLimits: WebGpuSplatRequiredLimits;
  onRendererCreated: (renderer: VisibleWebGpuSplatRendererAdapter) => void;
  signal: AbortSignal;
  waitForViewIdle: () => Promise<void>;
  reportReady: () => void;
  reportMetricReady: () => void;
  onError: (reason: string) => void;
  onShFallback: (reason: string) => void;
  onProgress: (phase: SplatLoadingPhase) => void;
  onUploadProgress: (progress: WebGpuGaussianSceneUploadProgress) => void;
}): Promise<VisibleWebGpuSplatRendererAdapter> {
  if (shouldUseProgressiveSplatFirstFrame(cloud)) {
    return createProgressiveVisibleRenderer({
      canvas,
      loadedFile,
      cloud,
      adapter,
      adapterLimits,
      onRendererCreated,
      signal,
      waitForViewIdle,
      reportReady,
      reportMetricReady,
      onError,
      onShFallback,
      onProgress,
      onUploadProgress,
    });
  }

  const { createLoadedVisibleWebGpuSplatRendererAdapter } = await loadVisibleRenderer();
  return createLoadedVisibleWebGpuSplatRendererAdapter(canvas, cloud, {
    sceneId: createVisibleWebGpuSplatSceneId(loadedFile),
    labelPrefix: `webgpu splat ${loadedFile.name}`,
    onUploadProgress,
  }, {
    adapter,
    signal,
    onFirstFrame: () => {
      onProgress('renderingFirstFrame');
      reportReady();
      reportMetricReady();
    },
    onError,
    onShFallback,
  });
}

async function createProgressiveVisibleRenderer({
  canvas,
  loadedFile,
  cloud,
  adapter,
  adapterLimits,
  onRendererCreated,
  signal,
  waitForViewIdle,
  reportReady,
  reportMetricReady,
  onError,
  onShFallback,
  onProgress,
  onUploadProgress,
}: {
  canvas: HTMLCanvasElement;
  loadedFile: File;
  cloud: GaussianCloud;
  adapter?: WebGpuSplatDeviceOptions['adapter'];
  adapterLimits: WebGpuSplatRequiredLimits;
  onRendererCreated: (renderer: VisibleWebGpuSplatRendererAdapter) => void;
  signal: AbortSignal;
  waitForViewIdle: () => Promise<void>;
  reportReady: () => void;
  reportMetricReady: () => void;
  onError: (reason: string) => void;
  onShFallback: (reason: string) => void;
  onProgress: (phase: SplatLoadingPhase) => void;
  onUploadProgress: (progress: WebGpuGaussianSceneUploadProgress) => void;
}): Promise<VisibleWebGpuSplatRendererAdapter> {
  const {
    createLoadedVisibleWebGpuSplatRendererAdapter,
    createVisibleWebGpuSplatRendererAdapter,
  } = await loadVisibleRenderer();
  const sceneId = createVisibleWebGpuSplatSceneId(loadedFile);
  const preview = createProgressivePreviewCloud(cloud, adapterLimits);
  const previewCloud = preview.cloud;
  const previewOnlyReason = preview.previewOnlyReason;
  const previewOnly = previewOnlyReason !== null;
  const previewSceneId = previewOnly ? sceneId : `${sceneId}:preview-sh0`;
  let stage: 'preview' | 'full' = 'preview';
  let previewFirstFrameResolved = false;
  let fullFirstFrameResolved = false;
  const { promise: previewFirstFrame, resolve: resolvePreviewFirstFrame } = Promise.withResolvers<void>();

  let renderer: VisibleWebGpuSplatRendererAdapter;
  try {
    renderer = await createVisibleWebGpuSplatRendererAdapter(canvas, {
      adapter,
      signal,
      requiredLimits: getWebGpuSplatRequiredLimitsForCloud(previewOnly ? previewCloud : cloud),
      onFirstFrame: () => {
        if (stage === 'preview' && !previewFirstFrameResolved) {
          previewFirstFrameResolved = true;
          reportReady();
          if (previewOnly && preview.metricReady) {
            reportMetricReady();
          }
          resolvePreviewFirstFrame();
          return;
        }
        if (stage === 'full' && !fullFirstFrameResolved) {
          fullFirstFrameResolved = true;
          reportReady();
          reportMetricReady();
        }
      },
      onError,
    });
  } catch (error) {
    if (signal.aborted || !shouldRetryProgressiveSplatAsSh0(error, cloud)) {
      throw error;
    }
    onShFallback(error instanceof Error ? error.message : String(error));
    return createLoadedVisibleWebGpuSplatRendererAdapter(canvas, previewCloud, {
      sceneId,
      labelPrefix: `webgpu splat ${loadedFile.name}`,
      onUploadProgress,
    }, {
      adapter,
      signal,
      onFirstFrame: () => {
        onProgress('renderingFirstFrame');
        reportReady();
        reportMetricReady();
      },
      onError,
    });
  }

  if (signal.aborted) return renderer;
  if (previewOnlyReason) {
    onShFallback(previewOnlyReason);
  }
  onRendererCreated(renderer);
  try {
    onProgress('renderingPreview');
    await renderer.loadCloud(previewCloud, {
      sceneId: previewSceneId,
      labelPrefix: `webgpu splat ${loadedFile.name} preview`,
      onUploadProgress,
    });
    onProgress('renderingFirstFrame');
    await waitForProgressivePreviewFirstFrame(previewFirstFrame);
    if (signal.aborted) {
      return renderer;
    }
    if (previewOnly) {
      return renderer;
    }

    // Keep the SH0 preview interactive and defer the heavy full higher-order SH
    // upload until the camera settles, so loading/panning stays snappy.
    await waitForViewIdle();
    if (signal.aborted) {
      return renderer;
    }

    appLogger.info(
      `[WebGPU Splats] View settled — upgrading ${loadedFile.name} to full higher-order SH`
    );
    stage = 'full';
    await renderer.loadCloud(cloud, {
      sceneId,
      labelPrefix: `webgpu splat ${loadedFile.name}`,
      onSceneRendered: () => {
        if (signal.aborted || fullFirstFrameResolved) return;
        fullFirstFrameResolved = true;
        reportReady();
        reportMetricReady();
      },
    });
    if (!signal.aborted) {
      requestSceneRender();
    }
    return renderer;
  } catch (error) {
    renderer.dispose();
    throw error;
  }
}

function shouldUseProgressiveSplatFirstFrame(cloud: GaussianCloud): boolean {
  return cloud.shDegree > 0 && cloud.count >= PROGRESSIVE_SPLAT_MIN_GAUSSIANS;
}

function createProgressivePreviewCloud(
  cloud: GaussianCloud,
  adapterLimits: WebGpuSplatRequiredLimits
): {
  cloud: GaussianCloud;
  previewOnlyReason: string | null;
  metricReady: boolean;
} {
  return {
    cloud: createCachedWebGpuSh0FallbackCloud(cloud),
    previewOnlyReason: getLargeHigherOrderShPreviewOnlyReason(cloud, adapterLimits),
    metricReady: true,
  };
}

// Render full higher-order SH whenever the GPU adapter can actually bind the
// required storage buffers. Only fall back to an SH0 preview when the decoded
// cloud's required limits exceed what the adapter exposes — the device-creation
// path (and shouldRetryProgressiveSplatAsSh0) is the final safety net if a
// reported limit still cannot be satisfied at allocation time.
function getLargeHigherOrderShPreviewOnlyReason(
  cloud: GaussianCloud,
  adapterLimits: WebGpuSplatRequiredLimits
): string | null {
  const higherOrderShBytes = cloud.shN?.byteLength ?? 0;
  if (higherOrderShBytes <= 0) {
    return null;
  }

  const required = getWebGpuSplatRequiredLimitsForCloud(cloud);
  if (
    required.maxStorageBufferBindingSize <= adapterLimits.maxStorageBufferBindingSize
    && required.maxBufferSize <= adapterLimits.maxBufferSize
  ) {
    return null;
  }

  return `higher-order SH needs a ${formatByteSize(required.maxStorageBufferBindingSize)} WebGPU storage binding, above this GPU's limit of ${formatByteSize(adapterLimits.maxStorageBufferBindingSize)}`;
}

function shouldRetryProgressiveSplatAsSh0(error: unknown, cloud: GaussianCloud): boolean {
  if (cloud.shDegree <= 0) {
    return false;
  }
  const reason = error instanceof Error ? error.message : String(error);
  return /binding size|buffer size|exceeds.*limit|limit.*exceed|maxBufferSize|maxStorageBufferBindingSize|required.*limit|storage buffer|validation/i
    .test(reason);
}

async function waitForProgressivePreviewFirstFrame(previewFirstFrame: Promise<void>): Promise<void> {
  await Promise.race([
    previewFirstFrame,
    new Promise<void>((resolve) => {
      setTimeout(resolve, PROGRESSIVE_PREVIEW_FIRST_FRAME_TIMEOUT_MS);
    }),
  ]);
}

interface WebGpuSplatFrameCache {
  camera: THREE.Camera;
  modelMatrix: THREE.Matrix4 | null | undefined;
  width: number;
  height: number;
  dpr: number;
  pixelWidth: number;
  pixelHeight: number;
  near: number | undefined;
  far: number | undefined;
  viewElements: Float32Array;
  projectionElements: Float32Array;
  modelElements: Float32Array | null;
  snapshot: WebGpuSplatFrameSnapshot;
}

function sameMatrixElements(a: Float32Array | null, b: ArrayLike<number> | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function WebGpuSplatCanvasBridge({
  enabled,
  splatFile,
  modelMatrix,
  onFrame = syncWebGpuSplatFrameSnapshot,
}: {
  enabled: boolean;
  splatFile?: File;
  modelMatrix?: THREE.Matrix4 | null;
  onFrame?: typeof syncWebGpuSplatFrameSnapshot;
}): null {
  const { camera, gl, size } = useThree();
  const frameCacheRef = useRef<WebGpuSplatFrameCache | null>(null);

  const syncFrame = useCallback((force = false) => {
    camera.updateMatrixWorld();
    const dpr = gl.getPixelRatio();
    const pixelWidth = gl.domElement.width;
    const pixelHeight = gl.domElement.height;
    const projCam = camera as THREE.Camera & { near?: number; far?: number };
    const cached = frameCacheRef.current;
    const unchanged = cached !== null
      && cached.camera === camera
      && cached.width === size.width
      && cached.height === size.height
      && cached.dpr === dpr
      && cached.pixelWidth === pixelWidth
      && cached.pixelHeight === pixelHeight
      && cached.near === projCam.near
      && cached.far === projCam.far
      && sameMatrixElements(cached.viewElements, camera.matrixWorldInverse.elements)
      && sameMatrixElements(cached.projectionElements, camera.projectionMatrix.elements)
      && sameMatrixElements(cached.modelElements, modelMatrix ? modelMatrix.elements : null);

    if (unchanged) {
      if (force) onFrame(cached.snapshot, splatFile);
      return;
    }

    const snapshot = createWebGpuSplatFrameSnapshot({
      camera,
      width: size.width,
      height: size.height,
      dpr,
      pixelWidth,
      pixelHeight,
      modelMatrix,
    });
    if (cached) {
      cached.camera = camera;
      cached.modelMatrix = modelMatrix;
      cached.width = size.width;
      cached.height = size.height;
      cached.dpr = dpr;
      cached.pixelWidth = pixelWidth;
      cached.pixelHeight = pixelHeight;
      cached.near = projCam.near;
      cached.far = projCam.far;
      cached.viewElements.set(camera.matrixWorldInverse.elements);
      cached.projectionElements.set(camera.projectionMatrix.elements);
      if (modelMatrix) {
        if (!cached.modelElements) cached.modelElements = new Float32Array(modelMatrix.elements);
        else cached.modelElements.set(modelMatrix.elements);
      } else {
        cached.modelElements = null;
      }
      cached.snapshot = snapshot;
    } else {
      frameCacheRef.current = {
        camera,
        modelMatrix,
        width: size.width,
        height: size.height,
        dpr,
        pixelWidth,
        pixelHeight,
        near: projCam.near,
        far: projCam.far,
        viewElements: new Float32Array(camera.matrixWorldInverse.elements),
        projectionElements: new Float32Array(camera.projectionMatrix.elements),
        modelElements: modelMatrix ? new Float32Array(modelMatrix.elements) : null,
        snapshot,
      };
    }
    onFrame(snapshot, splatFile);
  }, [camera, gl, modelMatrix, onFrame, size.height, size.width, splatFile]);

  useEffect(() => {
    // A hidden trained result still needs an initial frame for metric readiness.
    if (!enabled && !getTrainedScene(splatFile)) return;
    if (splatFile) return registerWebGpuSplatCamera(splatFile, () => syncFrame(true));
    syncFrame(true);
  }, [enabled, splatFile, syncFrame]);

  useFrame(() => {
    if (enabled) syncFrame(false);
  }, -1);

  return null;
}

function formatByteSize(byteLength: number): string {
  if (byteLength < 1024) {
    return `${byteLength} B`;
  }

  const units = ['KB', 'MB', 'GB'];
  let value = byteLength / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unitIndex]}`;
}
