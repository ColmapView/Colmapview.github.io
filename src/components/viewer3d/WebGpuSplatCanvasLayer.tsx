import { useCallback, useEffect, useLayoutEffect, useRef, type JSX } from 'react';
import type * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { shouldPageSplat } from '../../splat/loaders/pagedSplat';
import { getTrainedScene } from '../../splat/core/resident';
import type { VisibleWebGpuSplatRendererAdapter } from '../../splat/webgpu/visibleSplatRendererAdapter';
import { startVisibleSplatSession } from '../../splat/webgpu/visibleSplatSessionController';
import type { NotificationState } from '../../store';
import type { UrlLoadProgress } from '../../types/manifest';
import { requestSceneRender } from '../../utils/sceneRenderInvalidation';
import type { SplatPageDisplay } from './shared/pagedSplatView';
import { useSplatLoadProgressReporter } from './shared/useSplatLoadProgressReporter';
import { isWebGpuGaussianCloudFile } from './shared/WebGpuSplatCanvasLayerPolicy';
import {
  createWebGpuSplatFrameSnapshot,
  registerWebGpuSplatCamera,
  registerWebGpuSplatCanvasHost,
  resizeWebGpuSplatCanvas,
  syncWebGpuSplatFrameSnapshot,
  type WebGpuSplatFrameSnapshot,
} from './WebGpuSplatCanvasRuntime';
import {
  nowMs,
  sameWebGpuSplatCameraPose,
  waitForWebGpuSplatViewIdle,
} from './webGpuSplatViewIdle';

// After the fast SH0 preview, hold off on the heavy full higher-order SH upload
// until the camera has been still for this long, so loading/interaction stays
// snappy and the view "sharpens" once it settles.
const FULL_SH_UPGRADE_IDLE_MS = 250;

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
  const shouldMount = mounted ?? visible;

  const progress = useSplatLoadProgressReporter({
    renderer: 'webgpu',
    addNotification,
    removeNotification,
    getUrlProgress,
    setUrlLoading,
    setUrlProgress,
    isDatasetLoadPendingForSplat,
    isSplatDownloadPending,
    initialReportLoadingProgress: reportLoadingProgress,
  });

  const {
    reportLoadingProgressRef,
    dismissNotification,
    clearLoading,
    startLoading,
    setPhaseProgress,
    setLoadProgress,
    setUploadProgress,
    finishLoading,
    failLoading,
  } = progress;

  const startSplatLoadingNotification = useCallback(
    (file: File) => {
      startLoading(file, { requireNotificationCallbacks: true, skipIfSameFile: true });
    },
    [startLoading],
  );

  const finishSplatLoadingNotification = useCallback(
    (file: File) => {
      finishLoading(file, { requireHadNotification: true });
    },
    [finishLoading],
  );

  const failSplatLoadingNotification = useCallback(
    (file: File) => {
      failLoading(file, { requireHadNotification: true });
    },
    [failLoading],
  );

  useLayoutEffect(() => {
    if (!reportLoadingProgress) {
      reportLoadingProgressRef.current = false;
      dismissNotification();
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
      setPhaseProgress(splatFile, 'preparingRenderer');
    }
  }, [
    dismissNotification,
    reportLoadingProgress,
    reportLoadingProgressRef,
    setPhaseProgress,
    shouldMount,
    splatFile,
    startSplatLoadingNotification,
  ]);

  const reportReady = useCallback(
    (file: File) => {
      if (readyReportedRef.current) {
        return;
      }

      readyReportedRef.current = true;
      finishSplatLoadingNotification(file);
      onRuntimeReady?.();
      requestSceneRender();
    },
    [finishSplatLoadingNotification, onRuntimeReady],
  );

  useLayoutEffect(() => {
    return () => {
      clearLoading();
    };
  }, [clearLoading]);

  useLayoutEffect(() => {
    if (!shouldMount || !canvasRef.current) {
      return;
    }

    const canvas = canvasRef.current;
    latestFrameRef.current = null;
    return registerWebGpuSplatCanvasHost({
      canvas,
      file: splatFile,
      captureFrame: () =>
        rendererRef.current?.captureFrame() ??
        Promise.reject(
          new Error('The splat view is still loading. Try capturing it again when loading finishes.'),
        ),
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

    const sourceFile = splatFile;
    const paged = shouldPageSplat(sourceFile);
    if (paged && pages?.file !== sourceFile) return;

    return startVisibleSplatSession({
      canvas: canvasRef.current,
      sourceFile,
      paged,
      pages,
      callbacks: {
        startLoading: startSplatLoadingNotification,
        clearLoading,
        failLoading: failSplatLoadingNotification,
        setPhaseProgress,
        setLoadProgress,
        setUploadProgress,
        reportReady,
        onRuntimeReady,
        onMetricRuntimeReady,
        onRuntimeFailed,
        onAdapterUnavailable,
        onRendererChanged: (nextRenderer) => {
          rendererRef.current = nextRenderer;
          if (nextRenderer && latestFrameRef.current) {
            nextRenderer.setFrameSnapshot(latestFrameRef.current);
          }
        },
        onReadyReset: () => {
          readyReportedRef.current = false;
        },
        isReadyReported: () => readyReportedRef.current,
        markReadyReported: () => {
          readyReportedRef.current = true;
        },
        waitForViewIdle: (isAborted) =>
          waitForWebGpuSplatViewIdle(
            () => lastFrameChangeAtRef.current,
            FULL_SH_UPGRADE_IDLE_MS,
            isAborted,
          ),
      },
    });
  }, [
    clearLoading,
    failSplatLoadingNotification,
    onAdapterUnavailable,
    onMetricRuntimeReady,
    onRuntimeFailed,
    onRuntimeReady,
    pages,
    reportReady,
    setLoadProgress,
    setPhaseProgress,
    setUploadProgress,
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

  const syncFrame = useCallback(
    (force = false) => {
      camera.updateMatrixWorld();
      const dpr = gl.getPixelRatio();
      const pixelWidth = gl.domElement.width;
      const pixelHeight = gl.domElement.height;
      const projCam = camera as THREE.Camera & { near?: number; far?: number };
      const cached = frameCacheRef.current;
      const unchanged =
        cached !== null &&
        cached.camera === camera &&
        cached.width === size.width &&
        cached.height === size.height &&
        cached.dpr === dpr &&
        cached.pixelWidth === pixelWidth &&
        cached.pixelHeight === pixelHeight &&
        cached.near === projCam.near &&
        cached.far === projCam.far &&
        sameMatrixElements(cached.viewElements, camera.matrixWorldInverse.elements) &&
        sameMatrixElements(cached.projectionElements, camera.projectionMatrix.elements) &&
        sameMatrixElements(cached.modelElements, modelMatrix ? modelMatrix.elements : null);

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
    },
    [camera, gl, modelMatrix, onFrame, size.height, size.width, splatFile],
  );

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
