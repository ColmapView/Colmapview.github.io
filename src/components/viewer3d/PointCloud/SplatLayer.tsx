import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react';
import { useThree } from '@react-three/fiber';
import type { Matrix4 } from 'three';
import { detectTouchDevice } from '../../../hooks/useIsTouchDevice';
import { TOUCH_SPLAT_DISABLE_MIN_SPLATS } from '../../../splat/loadingPolicy';
import { shouldPageSplat } from '../../../splat/loaders/pagedSplat';
import type { SplatPageDisplay } from '../shared/pagedSplatView';
import { useSplatLoadProgressReporter } from '../shared/useSplatLoadProgressReporter';
import { SogBundleError, validateSogBundle } from '../../../splat/loaders/sogBundle';
import { appLogger } from '../../../utils/logger';
import {
  getSplatMeshSourceOptions,
  preloadSparkModule,
  type SparkModule,
} from '../../../utils/sparkSplatRuntime';
import { shouldPreloadSparkSplatRuntime } from '../../../utils/splatBackendPolicy';
import { isSogSplatPath } from '../../../utils/splatFilePolicy';
import { getSplatSourceFailureNotice } from '../../../utils/splatLoadingProgressPolicy';
import { SPARK_SPLAT_RENDER_ORDER } from './pointCloudRenderPolicy';
import { useSplatLayerStoreFacade } from './SplatLayerStoreFacade';

type SplatMeshInstance = InstanceType<SparkModule['SplatMesh']>;
type SparkRendererInstance = InstanceType<SparkModule['SparkRenderer']>;

interface SparkRendererSortInternals {
  driveSort?: (...args: unknown[]) => unknown;
  sorting?: boolean;
  sortDirty?: boolean;
  sortTimeoutId?: number;
}

interface LoadedSplatMesh {
  file: File;
  mesh: SplatMeshInstance;
}

const SPARK_RENDERER_DISPOSE_IDLE_POLL_MS = 50;
const SPARK_RENDERER_DISPOSE_MAX_WAIT_MS = 30_000;

function getTimestampMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function isExpectedSparkTeardownError(error: unknown): boolean {
  return error instanceof Error && (
    error.message === 'Worker terminate'
    || error.message === 'No target'
    || error.message === 'Must initialize with target'
  );
}

function disposeSparkRendererSafely(spark: SparkRendererInstance): void {
  try {
    const result = (spark.dispose as () => unknown).call(spark);
    if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
      void Promise.resolve(result).catch((error: unknown) => {
        if (!isExpectedSparkTeardownError(error)) {
          appLogger.warn(`[Splats] Failed to dispose Spark renderer: ${error instanceof Error ? error.message : String(error)}`);
        }
      });
    }
  } catch (error) {
    if (!isExpectedSparkTeardownError(error)) {
      appLogger.warn(`[Splats] Failed to dispose Spark renderer: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

function clearSparkRendererPendingSort(spark: SparkRendererInstance): void {
  const sortState = spark as unknown as SparkRendererSortInternals;
  if (typeof sortState.sortTimeoutId === 'number' && sortState.sortTimeoutId !== -1) {
    clearTimeout(sortState.sortTimeoutId);
    sortState.sortTimeoutId = -1;
  }
  if (typeof sortState.sortDirty === 'boolean') {
    sortState.sortDirty = false;
  }
}

function isSparkRendererSortActive(spark: SparkRendererInstance): boolean {
  const sortState = spark as unknown as SparkRendererSortInternals;
  return sortState.sorting === true
    || (typeof sortState.sortTimeoutId === 'number' && sortState.sortTimeoutId !== -1);
}

function scheduleSparkRendererDisposeWhenIdle(spark: SparkRendererInstance): void {
  const startedAt = getTimestampMs();

  const disposeWhenIdle = () => {
    if (
      !isSparkRendererSortActive(spark)
      || getTimestampMs() - startedAt >= SPARK_RENDERER_DISPOSE_MAX_WAIT_MS
    ) {
      clearSparkRendererPendingSort(spark);
      disposeSparkRendererSafely(spark);
      return;
    }

    window.setTimeout(disposeWhenIdle, SPARK_RENDERER_DISPOSE_IDLE_POLL_MS);
  };

  disposeWhenIdle();
}

function guardSparkRendererTeardownErrors(
  spark: SparkRendererInstance,
  isTearingDown: () => boolean
): void {
  const sortState = spark as unknown as SparkRendererSortInternals;
  const originalDriveSort = sortState.driveSort;
  if (typeof originalDriveSort !== 'function') {
    return;
  }

  sortState.driveSort = function guardedDriveSort(this: SparkRendererInstance, ...args: unknown[]) {
    try {
      const result = originalDriveSort.apply(this, args);
      if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
        return Promise.resolve(result).catch((error: unknown) => {
          if (isTearingDown() && isExpectedSparkTeardownError(error)) {
            return undefined;
          }
          throw error;
        });
      }
      return result;
    } catch (error) {
      if (isTearingDown() && isExpectedSparkTeardownError(error)) {
        return undefined;
      }
      throw error;
    }
  };
}

function SparkRendererBridge({
  SparkRenderer,
  onReadyChange,
}: {
  SparkRenderer: SparkModule['SparkRenderer'];
  onReadyChange: (ready: boolean) => void;
}) {
  const { gl, scene, invalidate } = useThree();

  useLayoutEffect(() => {
    onReadyChange(false);
    const spark = new SparkRenderer({
      renderer: gl,
      onDirty: invalidate,
    });
    let tearingDown = false;
    guardSparkRendererTeardownErrors(spark, () => tearingDown);

    scene.add(spark);
    onReadyChange(true);
    invalidate();

    return () => {
      tearingDown = true;
      scene.remove(spark);
      scheduleSparkRendererDisposeWhenIdle(spark);
      onReadyChange(false);
      invalidate();
    };
  }, [SparkRenderer, gl, scene, invalidate, onReadyChange]);

  return null;
}

export function SplatLayer({
  modelMatrix = null,
  visible = true,
  pages,
}: {
  modelMatrix?: Matrix4 | null;
  visible?: boolean;
  pages?: SplatPageDisplay;
}): JSX.Element | null {
  const {
    data: {
      showSplats,
      splatFile,
      requestedBackend,
      splatBackendAvailability,
      splatBackendResolution,
    },
    actions: {
      addNotification,
      removeNotification,
      getUrlProgress,
      setUrlLoading,
      setUrlProgress,
      dropFailedSplat,
      isDatasetLoadPendingForSplat,
      isSplatDownloadPending,
    },
  } = useSplatLayerStoreFacade();
  const { invalidate } = useThree();
  const [sparkModule, setSparkModule] = useState<SparkModule | null>(null);
  const [loadedSplat, setLoadedSplat] = useState<LoadedSplatMesh | null>(null);
  const [sparkRendererReady, setSparkRendererReady] = useState(false);
  const loadedSplatRef = useRef<LoadedSplatMesh | null>(null);
  const reportedPreloadFailureFileRef = useRef<File | null>(null);
  const shouldUseSparkBackend = splatBackendResolution.status === 'resolved'
    && splatBackendResolution.backend === 'spark';
  const shouldReportSparkPreloadFailure = shouldPreloadSparkSplatRuntime(
    requestedBackend,
    splatBackendAvailability
  );
  const activeLoadedSplat = loadedSplat?.file === splatFile ? loadedSplat : null;
  const hasLoadedSplat = activeLoadedSplat !== null;
  const showLoadedSplat = visible && showSplats && hasLoadedSplat;
  const showRenderableSplat = showLoadedSplat && sparkRendererReady;
  const handleSparkRendererReadyChange = useCallback((ready: boolean) => {
    setSparkRendererReady(ready);
  }, []);

  const progress = useSplatLoadProgressReporter({
    renderer: 'spark',
    addNotification,
    removeNotification,
    getUrlProgress,
    setUrlLoading,
    setUrlProgress,
    isDatasetLoadPendingForSplat,
    isSplatDownloadPending,
  });

  const {
    clearLoading: clearSplatLoadingNotification,
    startLoading: startLoadingBase,
    setPhaseProgress: setSplatPhaseProgress,
    finishLoading: finishLoadingBase,
    failLoading: failLoadingBase,
  } = progress;

  const startSplatLoadingNotification = useCallback((file: File) => {
    startLoadingBase(file, { skipIfSameFile: true });
  }, [startLoadingBase]);

  const finishSplatLoading = useCallback((file: File) => {
    finishLoadingBase(file, { matchByFileProgress: true });
  }, [finishLoadingBase]);

  const failSplatLoading = useCallback((file: File, message?: string) => {
    failLoadingBase(file, { message, matchByFileProgress: true });
    // Spark is the last renderer to try a splat: the points show again without it, as with None.
    dropFailedSplat(file);
  }, [dropFailedSplat, failLoadingBase]);

  const replaceLoadedSplat = useCallback((nextLoadedSplat: LoadedSplatMesh | null) => {
    const previousLoadedSplat = loadedSplatRef.current;
    if (previousLoadedSplat?.mesh !== nextLoadedSplat?.mesh) {
      previousLoadedSplat?.mesh.dispose();
    }
    loadedSplatRef.current = nextLoadedSplat;
    setLoadedSplat(nextLoadedSplat);
  }, []);

  useEffect(() => {
    return () => {
      clearSplatLoadingNotification();
      loadedSplatRef.current?.mesh.dispose();
      loadedSplatRef.current = null;
    };
  }, [clearSplatLoadingNotification]);

  useEffect(() => {
    if (!splatFile?.size || !shouldUseSparkBackend) {
      clearSplatLoadingNotification();
      return;
    }

    if (loadedSplatRef.current?.file !== splatFile) {
      startSplatLoadingNotification(splatFile);
    }

    return () => {
      clearSplatLoadingNotification(splatFile);
    };
  }, [
    clearSplatLoadingNotification,
    shouldUseSparkBackend,
    splatFile,
    startSplatLoadingNotification,
  ]);

  // Spark download ownership lives in Scene3D's SplatRuntimePreloader.
  // SplatLayer only reads the warm memo once availability.spark is true and
  // surfaces a terminal preload failure if Spark was the committed fallback.
  useEffect(() => {
    if (!splatFile?.size) {
      reportedPreloadFailureFileRef.current = null;
      return;
    }

    if (splatBackendAvailability.sparkPreloadFailed) {
      if (shouldReportSparkPreloadFailure && reportedPreloadFailureFileRef.current !== splatFile) {
        reportedPreloadFailureFileRef.current = splatFile;
        failSplatLoading(splatFile);
      }
      return;
    }

    if (!splatBackendAvailability.spark || !shouldUseSparkBackend) {
      return;
    }

    reportedPreloadFailureFileRef.current = null;
    let cancelled = false;
    void preloadSparkModule()
      .then((module) => {
        if (!cancelled) {
          setSparkModule(module);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          if (shouldReportSparkPreloadFailure) {
            failSplatLoading(splatFile);
          }
          appLogger.warn(
            `[Splats] Failed to read Spark runtime: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    failSplatLoading,
    shouldReportSparkPreloadFailure,
    shouldUseSparkBackend,
    splatBackendAvailability.spark,
    splatBackendAvailability.sparkPreloadFailed,
    splatFile,
  ]);

  useEffect(() => {
    if (!splatFile?.size) {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) {
          replaceLoadedSplat(null);
        }
      });
      return () => {
        cancelled = true;
      };
    }
    if (!sparkModule) {
      return;
    }
    if (!shouldUseSparkBackend) {
      return;
    }

    const sourceFile = splatFile;
    const paged = shouldPageSplat(sourceFile);
    // The store can advance before the new Canvas props arrive. Never hand
    // Spark the original compressed/oversized file in that interval.
    if (paged && pages?.file !== sourceFile) return;
    const { SplatMesh } = sparkModule;
    let cancelled = false;
    let ready = false;

    startSplatLoadingNotification(sourceFile);
    setSplatPhaseProgress(sourceFile, 'readingFile');

    if (loadedSplatRef.current && loadedSplatRef.current.file !== sourceFile) {
      queueMicrotask(() => {
        if (!cancelled && loadedSplatRef.current?.file !== sourceFile) {
          replaceLoadedSplat(null);
        }
      });
    }

    function commit(mesh: SplatMeshInstance | null) {
      replaceLoadedSplat(mesh ? { file: sourceFile, mesh } : null);
      if (!ready) {
        ready = true;
        setSplatPhaseProgress(sourceFile, 'renderingFirstFrame');
        finishSplatLoading(sourceFile);
      }
      invalidate();
    }

    async function loadSplat(page: File | null): Promise<void> {
      if (!page) {
        commit(null);
        return;
      }
      let decodeFile = page;
      if (isSogSplatPath(page.name)) {
        // A malformed or oversized SOG must be refused before Spark decodes it onto the GPU.
        const { info, bundle } = await validateSogBundle(page, {
          maxSplats: detectTouchDevice() ? TOUCH_SPLAT_DISABLE_MIN_SPLATS : undefined,
        });
        if (cancelled) {
          return;
        }
        appLogger.info(
          `[Splats] Validated ${sourceFile.name}: SOG v${info.version}, ${info.count.toLocaleString()} splats, ${info.shBands} SH bands`
        );
        // Spark gets the checked entries under a rebuilt zip directory, never the file's own.
        // Same name and type, so Spark's file-type detection is unchanged.
        decodeFile = new File([bundle], sourceFile.name, {
          type: sourceFile.type,
          lastModified: sourceFile.lastModified,
        });
      }

      const sourceOptions = await getSplatMeshSourceOptions(decodeFile);

      if (cancelled) {
        return;
      }

      if (!ready) setSplatPhaseProgress(sourceFile, 'initializingSpark');
      const mesh = new SplatMesh({
        ...sourceOptions,
        fileName: decodeFile.name,
        raycastable: false,
      });

      // Spark creates resources asynchronously. Dispose a superseded mesh
      // after initialization, not before it can allocate its textures.
      try {
        await mesh.initialized;
      } catch (error) {
        mesh.dispose();
        throw error;
      }
      if (cancelled) mesh.dispose();
      else commit(mesh);
    }

    function fail(error: unknown) {
      if (cancelled) return;
      const reason = error instanceof Error ? error.message : String(error);
      const message = `Failed to load ${sourceFile.name}: ${reason}`;
      if (ready) {
        // A refinement no longer owns the initial load indicator.
        addNotification('warning', message);
        dropFailedSplat(sourceFile);
      } else {
        failSplatLoading(sourceFile, paged ? message
          : error instanceof SogBundleError ? getSplatSourceFailureNotice(sourceFile, error) : undefined);
      }
      appLogger.warn(`[Splats] ${message}`);
    }

    let disconnect: (() => void) | undefined;
    if (paged && pages) disconnect = pages.connect(loadSplat, fail);
    else void loadSplat(sourceFile).catch(fail);

    return () => {
      cancelled = true;
      disconnect?.();
      clearSplatLoadingNotification(sourceFile);
    };
  }, [
    addNotification,
    clearSplatLoadingNotification,
    dropFailedSplat,
    failSplatLoading,
    finishSplatLoading,
    pages,
    splatFile,
    sparkModule,
    shouldUseSparkBackend,
    invalidate,
    replaceLoadedSplat,
    setSplatPhaseProgress,
    startSplatLoadingNotification,
  ]);

  useEffect(() => {
    const currentLoadedSplat = loadedSplatRef.current;
    if (!currentLoadedSplat || currentLoadedSplat.file !== splatFile) {
      return;
    }

    const { mesh } = currentLoadedSplat;
    if (modelMatrix) {
      mesh.matrix.copy(modelMatrix);
      mesh.matrixAutoUpdate = false;
    } else {
      mesh.matrix.identity();
      mesh.matrixAutoUpdate = true;
    }
    mesh.updateMatrixWorld(true);
    invalidate();
  }, [invalidate, loadedSplat, modelMatrix, splatFile]);

  if (!splatFile || !sparkModule || !shouldUseSparkBackend) {
    return null;
  }

  return (
    <>
      {showLoadedSplat && (
        <SparkRendererBridge
          SparkRenderer={sparkModule.SparkRenderer}
          onReadyChange={handleSparkRendererReadyChange}
        />
      )}
      {activeLoadedSplat && (
        <primitive
          object={activeLoadedSplat.mesh}
          renderOrder={SPARK_SPLAT_RENDER_ORDER}
          visible={showRenderableSplat}
        />
      )}
    </>
  );
}
