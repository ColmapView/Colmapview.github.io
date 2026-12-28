import { formatBytes } from '../../utils/formatBytes';
import { appLogger } from '../../utils/logger';
import { requestSceneRender } from '../../utils/sceneRenderInvalidation';
import type { SplatLoadingPhase } from '../../utils/splatLoadingProgressPolicy';
import type { GaussianCloud, LoadedGaussianCloud } from '../core/gaussianCloud';
import type { GaussianCloudLoadProgress } from '../loaders/gaussianCloudLoader';
import { acquireTrainedScene, finishTrainingPreview, getTrainedScene, releaseTrainedScene } from '../core/resident';
import type { PackedWebGpuGaussianCloud } from '../core/gaussianCloudPacking';
import type { WebGpuGaussianSceneUploadProgress } from '../core/gaussianSceneResources';
import type { VisibleWebGpuSplatRendererAdapter } from './visibleSplatRendererAdapter';
import { createVisibleWebGpuSplatSceneId } from './visibleSplatRuntimeRegistry';
import { createCachedWebGpuSh0FallbackCloud } from './webGpuCloudFallback';
import {
  WEBGPU_SPLAT_ADAPTER_UNAVAILABLE_REASON,
  getBrowserWebGpuProvider,
  getWebGpuAdapterUnavailableDetailReason,
  isWebGpuAdapterUnavailableReason,
  requestPreferredWebGpuSplatAdapter,
  type WebGpuSplatDeviceOptions,
} from '../core/webGpuSplatDevice';
import {
  WEBGPU_PORTABLE_DEFAULT_LIMITS,
  getWebGpuSplatRequiredLimitsForCloud,
  type WebGpuSplatRequiredLimits,
} from '../core/webGpuSplatLimits';

// The adapter pulls in gs-toolbox; keep it off the eager Spark/scene path.
const loadVisibleRenderer = () => import('./visibleSplatRendererAdapter');

const PROGRESSIVE_SPLAT_MIN_GAUSSIANS = 1_000_000;
const PROGRESSIVE_PREVIEW_FIRST_FRAME_TIMEOUT_MS = 1500;
const WEBGPU_ADAPTER_UNAVAILABLE_INITIAL_RETRY_DELAY_MS = 3000;
const WEBGPU_ADAPTER_UNAVAILABLE_MAX_RETRY_DELAY_MS = 30000;
const WEBGPU_ADAPTER_UNAVAILABLE_MAX_RETRIES = 3;

interface WebGpuSplatAdapterPreflight {
  adapter: NonNullable<WebGpuSplatDeviceOptions['adapter']>;
  limits: WebGpuSplatRequiredLimits;
}

export interface VisibleSplatPageSource {
  file: File;
  connect: (
    onPage: (page: File | null) => Promise<void>,
    onError: (error: unknown) => void,
  ) => () => void;
  connectPacked?: (
    onPage: (page: PackedWebGpuGaussianCloud | null) => Promise<void>,
    onError: (error: unknown) => void,
  ) => () => void;
}

export interface VisibleSplatSessionCallbacks {
  startLoading: (file: File) => void;
  clearLoading: (file: File) => void;
  failLoading: (file: File) => void;
  setPhaseProgress: (file: File, phase: SplatLoadingPhase) => void;
  setLoadProgress: (file: File, progress: GaussianCloudLoadProgress) => void;
  setUploadProgress: (file: File, progress: WebGpuGaussianSceneUploadProgress) => void;
  reportReady: (file: File) => void;
  onRuntimeReady?: () => void;
  onMetricRuntimeReady?: () => void;
  onRuntimeFailed?: (reason: string) => void;
  onAdapterUnavailable?: (reason: string) => void;
  onRendererChanged: (renderer: VisibleWebGpuSplatRendererAdapter | null) => void;
  onReadyReset: () => void;
  isReadyReported: () => boolean;
  markReadyReported: () => void;
  waitForViewIdle: (isAborted: () => boolean) => Promise<void>;
}

export function startVisibleSplatSession(params: {
  canvas: HTMLCanvasElement;
  sourceFile: File;
  paged: boolean;
  pages?: VisibleSplatPageSource;
  callbacks: VisibleSplatSessionCallbacks;
}): () => void {
  const { canvas, sourceFile, paged, pages, callbacks } = params;
  callbacks.onRendererChanged(null);
  callbacks.onReadyReset();

  const controller = new AbortController();
  const { signal } = controller;
  let disconnectPages: (() => void) | undefined;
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
  let releaseBorrowedScene: (() => void) | null = null;

  const releaseBorrowed = () => {
    const fn = releaseBorrowedScene;
    releaseBorrowedScene = null;
    fn?.();
  };

  const setActiveRenderer = (next: VisibleWebGpuSplatRendererAdapter | null) => {
    renderer = next;
    callbacks.onRendererChanged(next);
  };

  function reportFailure(reason: string): void {
    if (signal.aborted || failureReported) {
      return;
    }

    failureReported = true;
    appLogger.warn(`[WebGPU Splats] Failed to initialize runtime for ${sourceFile.name}: ${reason}`);
    callbacks.onRuntimeFailed?.(reason);
  }

  function getLoadedCloud(): Promise<LoadedGaussianCloud> {
    if (!loadedPromise) {
      loadedPromise = loadSplatCloud(
        sourceFile,
        (progress) => {
          if (!signal.aborted) {
            callbacks.setLoadProgress(sourceFile, progress);
          }
        },
        signal,
      );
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
      WEBGPU_ADAPTER_UNAVAILABLE_MAX_RETRY_DELAY_MS,
    );
    return true;
  }

  function loadAfterHandoffFailure(reason: string): void {
    if (signal.aborted) return;
    appLogger.warn(
      `[WebGPU Splats] Cannot reuse ${sourceFile.name} on the training device; loading the file: ${reason}`,
    );
    renderer?.dispose();
    setActiveRenderer(null);
    callbacks.onReadyReset();
    releaseBorrowed();
    releaseTrainedScene(sourceFile);
    void initializeAndLoad();
  }

  async function initializeAndLoad(): Promise<void> {
    const trainedScene = acquireTrainedScene(sourceFile);
    if (trainedScene) {
      let released = false;
      const releaseThisBorrow = () => {
        if (released) return;
        released = true;
        trainedScene.release();
      };
      try {
        const { createResidentVisibleWebGpuSplatRendererAdapter } = await loadVisibleRenderer();
        if (signal.aborted) {
          releaseThisBorrow();
          return;
        }
        const current = getTrainedScene(sourceFile);
        if (!current || current.sceneId !== trainedScene.sceneId || current.gaussianBuffer !== trainedScene.gaussianBuffer) {
          releaseThisBorrow();
          return initializeAndLoad();
        }

        releaseBorrowedScene = releaseThisBorrow;
        const residentRenderer = createResidentVisibleWebGpuSplatRendererAdapter(canvas, trainedScene, {
          onFirstFrame: () => {
            if (signal.aborted || callbacks.isReadyReported()) return;
            callbacks.markReadyReported();
            callbacks.onRuntimeReady?.();
            callbacks.onMetricRuntimeReady?.();
            finishTrainingPreview(sourceFile);
            requestSceneRender();
          },
          onError: loadAfterHandoffFailure,
        });
        setActiveRenderer(residentRenderer);
        requestSceneRender();
      } catch (error) {
        releaseThisBorrow();
        if (releaseBorrowedScene === releaseThisBorrow) {
          releaseBorrowedScene = null;
        }
        loadAfterHandoffFailure(error instanceof Error ? error.message : String(error));
      }
      return;
    }

    try {
      callbacks.startLoading(sourceFile);
      callbacks.setPhaseProgress(sourceFile, 'preparingRenderer');

      const adapterPreflight = await preflightAdapterAvailable();
      if (signal.aborted) return;

      if (paged && pages) {
        const { createVisibleWebGpuSplatRendererAdapter } = await loadVisibleRenderer();
        if (signal.aborted) return;
        const pageRenderer = await createVisibleWebGpuSplatRendererAdapter(canvas, {
          adapter: adapterPreflight.adapter,
          signal,
          onFirstFrame: () => {
            if (signal.aborted || callbacks.isReadyReported()) return;
            callbacks.setPhaseProgress(sourceFile, 'renderingFirstFrame');
            callbacks.reportReady(sourceFile);
          },
          onError: reportFailure,
        });
        if (signal.aborted) {
          pageRenderer.dispose();
          return;
        }
        setActiveRenderer(pageRenderer);
        callbacks.setPhaseProgress(sourceFile, 'readingFile');
        const sceneId = createVisibleWebGpuSplatSceneId(sourceFile);
        let pageNumber = 0;
        const handlePageError = (error: unknown) => {
          if (signal.aborted) return;
          reportFailure(error instanceof Error ? error.message : String(error));
          if (!callbacks.isReadyReported()) callbacks.failLoading(sourceFile);
        };
        disconnectPages =
          pages.connectPacked && pageRenderer.loadPackedCloud
            ? pages.connectPacked(async (packed) => {
                if (signal.aborted || failureReported) return;
                // Consecutive pages can share name, size and timestamp. Never reuse
                // their GPU buffers by metadata or register a page as the full scene.
                pageNumber++;
                await pageRenderer.loadPackedCloud!(packed, {
                  sceneId: `${sceneId}:page:${pageNumber}`,
                  labelPrefix: `webgpu splat ${sourceFile.name} page ${pageNumber}`,
                  onUploadProgress: (progress) => {
                    if (!signal.aborted && !callbacks.isReadyReported()) {
                      callbacks.setUploadProgress(sourceFile, progress);
                    }
                  },
                });
                if (!signal.aborted) requestSceneRender();
              }, handlePageError)
            : pages.connect(async (page) => {
                const loaded =
                  page &&
                  (await loadSplatCloud(
                    page,
                    (progress) => {
                      if (!signal.aborted && !callbacks.isReadyReported()) {
                        callbacks.setLoadProgress(sourceFile, progress);
                      }
                    },
                    signal,
                  ));
                if (signal.aborted || failureReported) return;
                pageNumber++;
                await pageRenderer.loadCloud(loaded?.cloud ?? null, {
                  sceneId: `${sceneId}:page:${pageNumber}`,
                  labelPrefix: `webgpu splat ${sourceFile.name} page ${pageNumber}`,
                  onUploadProgress: (progress) => {
                    if (!signal.aborted && !callbacks.isReadyReported()) {
                      callbacks.setUploadProgress(sourceFile, progress);
                    }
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
          `[WebGPU Splats] Loaded ${sourceFile.name}: ${loaded.cloud.count.toLocaleString()} gaussians, SH degree ${loaded.cloud.shDegree}, SH ${formatBytes(loaded.cloud.shN?.byteLength ?? 0)}`,
        );
      }

      const nextRenderer = await createLoadedVisibleRenderer({
        canvas,
        loadedFile: loaded.file,
        cloud: loaded.cloud,
        adapter: adapterPreflight.adapter,
        adapterLimits: adapterPreflight.limits,
        onRendererCreated: setActiveRenderer,
        signal,
        waitForViewIdle: () => callbacks.waitForViewIdle(() => signal.aborted),
        reportReady: () => {
          if (!signal.aborted) {
            callbacks.reportReady(sourceFile);
          }
        },
        reportMetricReady: () => {
          if (!signal.aborted) {
            callbacks.onMetricRuntimeReady?.();
          }
        },
        onError: reportFailure,
        onShFallback: (reason) => {
          appLogger.warn(
            `[WebGPU Splats] Using SH0-only rendering for ${loaded.file.name}: ${reason}`,
          );
        },
        onProgress: (phase) => {
          if (!signal.aborted) {
            callbacks.setPhaseProgress(sourceFile, phase);
          }
        },
        onUploadProgress: (progress) => {
          if (!signal.aborted) {
            callbacks.setUploadProgress(sourceFile, progress);
          }
        },
      });
      if (signal.aborted) {
        nextRenderer.dispose();
        return;
      }

      setActiveRenderer(nextRenderer);
    } catch (error) {
      if (signal.aborted) return;

      const reason = error instanceof Error ? error.message : String(error);
      if (renderer) {
        setActiveRenderer(null);
      }
      if (isWebGpuAdapterUnavailableReason(reason)) {
        adapterPreflightPromise = null;
        const unavailableReason = getWebGpuAdapterUnavailableDetailReason(getBrowserWebGpuProvider());
        if (!adapterUnavailableLogged) {
          adapterUnavailableLogged = true;
          appLogger.warn(
            `[WebGPU Splats] ${unavailableReason} for ${sourceFile.name}; retrying in the background`,
          );
        }
        if (!adapterUnavailableReported) {
          adapterUnavailableReported = true;
          callbacks.onAdapterUnavailable?.(unavailableReason);
        }
        callbacks.clearLoading(sourceFile);
        const retryScheduled = scheduleAdapterUnavailableRetry();
        if (!retryScheduled && !adapterUnavailablePausedLogged) {
          adapterUnavailablePausedLogged = true;
          appLogger.warn(
            `[WebGPU Splats] ${unavailableReason} for ${sourceFile.name}; WebGPU loading is paused until the browser GPU process recovers`,
          );
          reportFailure(getWebGpuAdapterRecoveryFailureReason(unavailableReason));
        }
        return;
      }

      reportFailure(reason);
      callbacks.failLoading(sourceFile);
    }
  }

  void initializeAndLoad();

  return () => {
    controller.abort();
    clearTimeout(adapterUnavailableRetryId ?? undefined);
    disconnectPages?.();
    callbacks.clearLoading(sourceFile);
    const currentRenderer = renderer;
    renderer = null;
    currentRenderer?.dispose();
    releaseBorrowed();
    callbacks.onRendererChanged(null);
  };
}

async function loadSplatCloud(
  file: File,
  onProgress: (progress: GaussianCloudLoadProgress) => void,
  signal?: AbortSignal,
) {
  // As with the visible renderer, only load gs-toolbox on the WebGPU path.
  const { loadGaussianCloudFromFile } = await import('../loaders/gaussianCloudLoader');
  return loadGaussianCloudFromFile(file, { onProgress, signal });
}

async function requestWebGpuSplatAdapterLimits(
  requestTimeoutMs?: number,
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
        WEBGPU_PORTABLE_DEFAULT_LIMITS.maxBufferSize,
      ),
      maxStorageBufferBindingSize: getAdapterLimit(
        adapter.limits,
        'maxStorageBufferBindingSize',
        WEBGPU_PORTABLE_DEFAULT_LIMITS.maxStorageBufferBindingSize,
      ),
    },
  };
}

function getAdapterLimit(
  limits: GPUSupportedLimits | undefined,
  name: 'maxBufferSize' | 'maxStorageBufferBindingSize',
  fallback: number,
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
  return createLoadedVisibleWebGpuSplatRendererAdapter(
    canvas,
    cloud,
    {
      sceneId: createVisibleWebGpuSplatSceneId(loadedFile),
      labelPrefix: `webgpu splat ${loadedFile.name}`,
      onUploadProgress,
    },
    {
      adapter,
      signal,
      onFirstFrame: () => {
        onProgress('renderingFirstFrame');
        reportReady();
        reportMetricReady();
      },
      onError,
      onShFallback,
    },
  );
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
    return createLoadedVisibleWebGpuSplatRendererAdapter(
      canvas,
      previewCloud,
      {
        sceneId,
        labelPrefix: `webgpu splat ${loadedFile.name}`,
        onUploadProgress,
      },
      {
        adapter,
        signal,
        onFirstFrame: () => {
          onProgress('renderingFirstFrame');
          reportReady();
          reportMetricReady();
        },
        onError,
      },
    );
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
      `[WebGPU Splats] View settled — upgrading ${loadedFile.name} to full higher-order SH`,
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
  adapterLimits: WebGpuSplatRequiredLimits,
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

function getLargeHigherOrderShPreviewOnlyReason(
  cloud: GaussianCloud,
  adapterLimits: WebGpuSplatRequiredLimits,
): string | null {
  const higherOrderShBytes = cloud.shN?.byteLength ?? 0;
  if (higherOrderShBytes <= 0) {
    return null;
  }

  const required = getWebGpuSplatRequiredLimitsForCloud(cloud);
  if (
    required.maxStorageBufferBindingSize <= adapterLimits.maxStorageBufferBindingSize &&
    required.maxBufferSize <= adapterLimits.maxBufferSize
  ) {
    return null;
  }

  return `higher-order SH needs a ${formatBytes(required.maxStorageBufferBindingSize)} WebGPU storage binding, above this GPU's limit of ${formatBytes(adapterLimits.maxStorageBufferBindingSize)}`;
}

function shouldRetryProgressiveSplatAsSh0(error: unknown, cloud: GaussianCloud): boolean {
  if (cloud.shDegree <= 0) {
    return false;
  }
  const reason = error instanceof Error ? error.message : String(error);
  return /binding size|buffer size|exceeds.*limit|limit.*exceed|maxBufferSize|maxStorageBufferBindingSize|required.*limit|storage buffer|validation/i.test(
    reason,
  );
}

async function waitForProgressivePreviewFirstFrame(previewFirstFrame: Promise<void>): Promise<void> {
  await Promise.race([
    previewFirstFrame,
    new Promise<void>((resolve) => {
      setTimeout(resolve, PROGRESSIVE_PREVIEW_FIRST_FRAME_TIMEOUT_MS);
    }),
  ]);
}
