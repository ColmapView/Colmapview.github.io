import { lazy, Suspense, useCallback, useMemo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { shouldPageSplat } from '../../splat/pagedSplat';
import { getTrainingPreview, subscribeTrainingPreview } from '../../splat/training/previewChannel';
import { getTrainedScene } from '../../splat/training/resident';
import type { TrainingPreviewTarget } from './TrainingPreviewBridge';
import { createPagedSplatView, type PagedSplatView } from './pagedSplatView';
import { PointCloud } from './PointCloud/PointCloud';
import { CameraFrustums, CameraMatches } from './CameraFrustums';
import { wasFrustumTapRecent } from './frustumTouchGuards';
import { RigConnections } from './RigConnections';
import { ViewerControls } from './ViewerControls';
import { TrackballControls } from './TrackballControls';
import { OriginAxes, OriginGrid } from './OriginVisualization';
import { TransformGizmo } from './TransformGizmo';
import { SelectedPointMarkers } from './SelectedPointMarkers';
import { FloorPlaneWidget } from './FloorPlaneWidget';
import { PickingCursor } from './PickingCursor';
import { ScreenshotCapture } from './ScreenshotCapture';
import { FpsTracker } from './FpsTracker';
import { SceneRenderWakeups } from './SceneRenderWakeups';
import { FooterBranding } from './FooterBranding';
import { SplatBackendStatusNotifier } from './SplatBackendStatusNotifier';
import { computePreviewBounds, SfmLivePreview } from './SfmLivePreview';
import { getSfmPreview, subscribeSfmPreview } from '../../sfm/previewChannel';
import { UnposedMediaOverlay } from './UnposedMediaOverlay';
import {
  shouldClearUnavailableForcedWebGpuSplatLoading,
  shouldMountWebGpuSplatCanvas,
  shouldRenderWebGpuSplatCanvas,
  shouldSyncWebGpuSplatCanvasFrame,
} from './WebGpuSplatCanvasLayerPolicy';
import { isWebGpuAdapterUnavailableReason } from '../../splat/webgpu/webGpuSplatDevice';
import { GlobalContextMenu } from './contextMenu/GlobalContextMenu';
import { Scene3DErrorBoundary } from './Scene3DErrorBoundary';
import { DistanceInputModal } from '../modals/DistanceInputModal';
import { useAxesNode, useGridNode, useGizmoNode, useCamerasNode } from '../../nodes';

import { useIsAlignmentMode } from '../../hooks/useAlignmentMode';
import { useIdleTimer } from '../../hooks/useIdleTimer';
import { preloadSparkModule } from '../../utils/sparkSplatRuntime';
import {
  isSparkSplatRuntimePreloadPending,
  shouldPreloadSparkSplatRuntime,
  shouldStartSparkSplatRuntimePreload,
} from '../../utils/splatBackendPolicy';
import {
  SPLAT_LOADING_PROGRESS_MESSAGE,
  getSplatSourceFailureNotice,
} from '../../utils/splatLoadingProgressPolicy';
import type { SplatBackendAvailability } from '../../utils/splatBackendPolicy';
import {
  composeSim3d,
  createSim3dFromEuler,
  sim3dToMatrix4,
  isIdentityEuler,
  transformPoint,
} from '../../utils/sim3dTransforms';
import { syncSceneBackgroundColor, syncSceneBackgroundTransparent } from '../../utils/threeObjectMutations';
import { CAMERA, VIZ_COLORS, OPACITY } from '../../theme';
import {
  buildSceneBounds,
  getInitialSceneCameraPosition,
  getSceneLayerVisibility,
  getSceneContainerStyle,
  getSceneTransformGroupMatrix,
  shouldDeselectCanvasPointerMiss,
} from './scene3dViewModel';
import { useSceneContextMenuController } from './useSceneContextMenuController';
import {
  useSceneContainerStoreFacade,
  useSceneContentStoreFacade,
} from './useScene3DStoreFacade';

const loadSplatLayer = () => import('./PointCloud/SplatLayer').then((module) => ({ default: module.SplatLayer }));

const LazySplatLayer = lazy(loadSplatLayer);
const LazySplatPsnrEvaluator = lazy(() => import('./SplatPsnrEvaluator').then((m) => ({ default: m.SplatPsnrEvaluator })));
const WebGpuSplatCanvasLayer = lazy(() => import('./WebGpuSplatCanvasLayer').then((m) => ({ default: m.WebGpuSplatCanvasLayer })));
const WebGpuSplatCanvasBridge = lazy(() => import('./WebGpuSplatCanvasLayer').then((m) => ({ default: m.WebGpuSplatCanvasBridge })));
const TrainingPreviewBridge = lazy(() => import('./TrainingPreviewBridge').then((m) => ({ default: m.TrainingPreviewBridge })));
const LazyScene3DE2EProbe = import.meta.env.DEV
  ? lazy(() => import('./Scene3DE2EProbe').then((m) => ({ default: m.Scene3DE2EProbe })))
  : null;

// Only the preview bridge needs every step. Don't reconfigure the entire
// Fiber canvas as the training buffer changes under a stationary camera.
const getPreviewSignal = () => getTrainingPreview()?.signal;

function SplatRuntimePreloader({
  requestedBackend,
  splatBackendAvailability,
  setSparkBackendAvailable,
  setSparkPreloadFailed,
  splatFile,
}: {
  requestedBackend: 'auto' | 'webgpu' | 'spark';
  splatBackendAvailability: SplatBackendAvailability;
  setSparkBackendAvailable: (spark: boolean) => void;
  setSparkPreloadFailed: () => void;
  splatFile?: File;
}) {
  useEffect(() => {
    if (
      !splatFile?.size ||
      // START, not NEED: recording the failure below changes availability and
      // re-runs this effect, and preloadSparkModule drops its memo on
      // rejection — a need-only guard would re-download the 5 MB chunk.
      !shouldStartSparkSplatRuntimePreload(requestedBackend, splatBackendAvailability)
    ) {
      return;
    }

    void loadSplatLayer().catch(() => undefined);
    void preloadSparkModule()
      .then(() => setSparkBackendAvailable(true))
      // Record the failure, don't just re-assert "not available": the latter
      // is a store no-op that would keep the preload pending forever.
      .catch(() => setSparkPreloadFailed());
  }, [
    requestedBackend,
    setSparkBackendAvailable,
    setSparkPreloadFailed,
    splatBackendAvailability,
    splatFile,
  ]);

  return null;
}

function SceneContent({ pages, preview }: { pages?: PagedSplatView; preview?: TrainingPreviewTarget }) {
  const {
    data: {
      reconstruction,
      wasmReconstruction,
      splatFile,
      isIdle,
      autoHideElements,
      showAutoHideEditor,
      viewResetTrigger,
      viewDirection,
      viewTrigger,
      transform,
      splatTransform,
      requestedSplatBackend,
      splatBackendAvailability,
      splatBackendResolution,
      splatsVisible,
      isSplatLoading,
    },
    actions: {
      setSparkBackendAvailable,
      setSparkPreloadFailed,
    },
  } = useSceneContentStoreFacade();
  // Use shared alignment mode (includes point picking AND floor detection)
  const isAlignmentMode = useIsAlignmentMode();

  const sfmPreview = useSyncExternalStore(subscribeSfmPreview, getSfmPreview);
  const hasExistingReconstruction = reconstruction !== null;

  const bounds = useMemo(() => {
    return buildSceneBounds(reconstruction, wasmReconstruction);
  }, [reconstruction, wasmReconstruction]);

  const previewBounds = useMemo(
    () => (sfmPreview && !hasExistingReconstruction ? computePreviewBounds(sfmPreview) : null),
    [sfmPreview, hasExistingReconstruction]
  );

  const controlsBounds = useMemo(() => {
    if (previewBounds) {
      return {
        center: previewBounds.center,
        radius: Math.max(previewBounds.radius, 0.001),
      };
    }
    return bounds;
  }, [previewBounds, bounds]);

  const cameras = useCamerasNode();
  const axes = useAxesNode();
  const grid = useGridNode();
  const gizmo = useGizmoNode();
  const webGpuSplatCanvasMounted = shouldMountWebGpuSplatCanvas(
    requestedSplatBackend,
    splatBackendAvailability,
    splatFile
  );
  const sparkSplatLayerNeeded = Boolean(splatFile?.size)
    && shouldPreloadSparkSplatRuntime(requestedSplatBackend, splatBackendAvailability);

  // Compute transforms for visual preview. The active transform wraps COLMAP
  // content, while the splat transform is persisted after Apply because raw
  // splat geometry cannot be baked into the source file.
  const {
    transformMatrix,
    splatTransformMatrix,
    webGpuSplatModelMatrix,
    transformedCenter,
  } = useMemo(() => {
    const sim3d = isIdentityEuler(transform) ? null : createSim3dFromEuler(transform);
    const splatSim3d = isIdentityEuler(splatTransform) ? null : createSim3dFromEuler(splatTransform);
    const matrix = sim3d ? sim3dToMatrix4(sim3d) : null;
    const splatMatrix = splatSim3d ? sim3dToMatrix4(splatSim3d) : null;
    const webGpuMatrix = sim3d && splatSim3d
      ? sim3dToMatrix4(composeSim3d(sim3d, splatSim3d))
      : matrix ?? splatMatrix;
    const newCenter = sim3d ? transformPoint(sim3d, bounds.center) : bounds.center;
    return {
      transformMatrix: matrix,
      splatTransformMatrix: splatMatrix,
      webGpuSplatModelMatrix: webGpuMatrix,
      transformedCenter: newCenter as [number, number, number],
    };
  }, [transform, splatTransform, bounds.center]);

  const transformGroupMatrix = useMemo(
    () => getSceneTransformGroupMatrix(transformMatrix),
    [transformMatrix]
  );

  const visibleLayers = useMemo(() => getSceneLayerVisibility({
    isAlignmentMode,
    hasReconstruction: reconstruction !== null,
    camerasVisible: cameras.visible,
    axesVisible: axes.visible,
    gridVisible: grid.visible,
    gizmoVisible: gizmo.visible,
    isIdle,
    showAutoHideEditor,
    autoHideElements,
  }), [
    isAlignmentMode,
    reconstruction,
    cameras.visible,
    axes.visible,
    grid.visible,
    gizmo.visible,
    isIdle,
    showAutoHideEditor,
    autoHideElements,
  ]);

  const webGpuSplatBackendVisible = shouldRenderWebGpuSplatCanvas(
    splatBackendResolution,
    splatFile,
    splatsVisible
  );
  const pointsVisible = visibleLayers.points && !preview;
  const webGpuSplatCanvasVisible = webGpuSplatBackendVisible && pointsVisible;
  // A resident result has no loading progress. Keep its native camera live
  // behind the preview until the first draw, never the previous file's camera.
  const trainedScene = getTrainedScene(splatFile);
  const webGpuSplatCanvasLoading = isSplatLoading
    || (!!trainedScene && getTrainingPreview()?.scene.sceneId === trainedScene.sceneId);
  const webGpuSplatCanvasBridgeEnabled = shouldSyncWebGpuSplatCanvasFrame(
    webGpuSplatCanvasMounted,
    webGpuSplatCanvasVisible,
    splatBackendResolution,
    webGpuSplatCanvasLoading
  );

  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    if (pages) invalidate();
  }, [invalidate, pages, webGpuSplatModelMatrix, splatsVisible, pointsVisible]);
  // TrackballControls updates the pose at -2. Query in exactly the same model
  // space as the WebGPU bridge and the nested Spark mesh, after that update.
  useFrame(({ camera }, delta) => {
    if (pages && pages.file === splatFile) {
      pages.update(camera, webGpuSplatModelMatrix, splatsVisible && pointsVisible, delta);
    }
  }, -1);

  const transformableContent = (
    <>
      {pointsVisible && !sfmPreview && <PointCloud />}
      {sparkSplatLayerNeeded && (
        <Suspense fallback={null}>
          <LazySplatLayer modelMatrix={splatTransformMatrix} visible={pointsVisible} pages={pages} />
        </Suspense>
      )}
      {!preview && !sfmPreview && visibleLayers.cameras && <CameraFrustums />}
      {!preview && visibleLayers.matches && <CameraMatches />}
      {!preview && visibleLayers.rigs && <RigConnections />}
    </>
  );
  const e2eProbeEnabled = import.meta.env.DEV
    && new URLSearchParams(window.location.search).get('e2eProbe') === '1';

  return (
    <>
      <ambientLight intensity={OPACITY.light.ambient} />
      <directionalLight position={[10, 10, 5]} intensity={OPACITY.light.directional} />

      {/* Transformable content - ALWAYS wrapped in the group (identity matrix
          when no transform). Conditionally adding the group on the first
          non-identity transform re-parented — and therefore remounted — the
          whole point/frustum/splat subtree mid-session: a GPU re-upload spike
          concurrent with e.g. an in-flight PSNR run. */}
      {/* Hide frustums during alignment modes (point picking or floor detection) for cleaner visualization */}
      {/* Point content handles point/splat visibility internally; selection overlay
          stays visible when a camera is selected. */}
      <SplatRuntimePreloader
        requestedBackend={requestedSplatBackend}
        splatBackendAvailability={splatBackendAvailability}
        setSparkBackendAvailable={setSparkBackendAvailable}
        setSparkPreloadFailed={setSparkPreloadFailed}
        splatFile={splatFile}
      />
      {webGpuSplatCanvasMounted && (!preview || webGpuSplatCanvasLoading) && (
        <Suspense fallback={null}>
          <WebGpuSplatCanvasBridge
            enabled={webGpuSplatCanvasBridgeEnabled}
            splatFile={splatFile}
            modelMatrix={webGpuSplatModelMatrix}
          />
        </Suspense>
      )}
      {preview && (
        <Suspense fallback={null}>
          {/* The training inputs already include all applied reconstruction edits. */}
          <TrainingPreviewBridge {...preview} modelMatrix={transformMatrix} />
        </Suspense>
      )}
      <group matrixAutoUpdate={false} matrix={transformGroupMatrix}>
        {transformableContent}
        {hasExistingReconstruction && <SfmLivePreview hasReconstruction />}
      </group>

      {/* Axes/Grid stay in original coordinate system */}
      {/* Show axes automatically when in alignment mode for orientation reference */}
      <Suspense fallback={null}>
        {!preview && visibleLayers.axes && <OriginAxes size={bounds.radius * axes.scale} scale={axes.scale} coordinateSystem={axes.coordinateSystem} labelMode={axes.labelMode} />}
        {!preview && visibleLayers.grid && <OriginGrid size={bounds.radius} scale={grid.scale} />}
      </Suspense>

      {/* Transform gizmo follows the transformed data - hidden during alignment mode */}
      {visibleLayers.gizmo && <TransformGizmo center={transformedCenter} size={bounds.radius * transform.scale * axes.scale} />}

      {/* Point picking markers - rendered outside transform group for stable display */}
      {!preview && <SelectedPointMarkers />}

      {/* Floor plane widget - rendered outside transform group for stable display */}
      <FloorPlaneWidget boundsRadius={bounds.radius} />

      {e2eProbeEnabled && LazyScene3DE2EProbe && (
        <Suspense fallback={null}>
          <LazyScene3DE2EProbe />
        </Suspense>
      )}
      {!hasExistingReconstruction && <SfmLivePreview hasReconstruction={false} bounds={previewBounds} />}
      {splatFile && (
        <Suspense fallback={null}>
          <LazySplatPsnrEvaluator />
        </Suspense>
      )}

      <TrackballControls target={controlsBounds.center} radius={controlsBounds.radius} resetTrigger={viewResetTrigger} viewDirection={viewDirection} viewTrigger={viewTrigger} />
    </>
  );
}

function LoadingFallback() {
  return (
    <mesh>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color={VIZ_COLORS.wireframe} wireframe />
    </mesh>
  );
}

function BackgroundColor({ color, transparent }: { color: string; transparent: boolean }) {
  const { gl, scene, invalidate } = useThree();

  useEffect(() => {
    if (transparent) {
      syncSceneBackgroundTransparent(scene);
      gl.setClearAlpha(0);
      invalidate();
      return;
    }

    gl.setClearAlpha(1);
    if (syncSceneBackgroundColor(scene, color)) {
      // Force frame invalidation to ensure render happens after background change
      invalidate();
    }
  }, [gl, scene, color, transparent, invalidate]);

  return null;
}

export function Scene3D() {
  const {
    data: {
      reconstruction,
      wasmReconstruction,
      mediaLayer,
      backgroundColor,
      showAutoHideEditor,
      splatFile,
      requestedSplatBackend,
      splatBackendAvailability,
      splatBackendResolution,
      splatsVisible,
      pointsLayerVisible,
      embedMode,
      urlLoading,
      urlProgress,
    },
    actions: {
      addNotification,
      removeNotification,
      setSelectedImageId,
      setWebGpuBackendState,
      setWebGpuMetricState,
      dropFailedSplat,
      getUrlProgress,
      setUrlLoading,
      setUrlProgress,
      isDatasetLoadPendingForSplat,
      isSplatDownloadPending,
    },
  } = useSceneContainerStoreFacade();
  const sceneContextMenu = useSceneContextMenuController();

  const idleRef = useIdleTimer();

  const previewSignal = useSyncExternalStore(subscribeTrainingPreview, getPreviewSignal);
  const [failedPreview, setFailedPreview] = useState<AbortSignal>();
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const preview = useMemo<TrainingPreviewTarget | undefined>(() => {
    if (!previewSignal || previewSignal === failedPreview) return;
    return {
      canvasRef: previewCanvasRef,
      signal: previewSignal,
      onError(error) {
        setFailedPreview(previewSignal);
        addNotification('warning', `Live training preview unavailable: ${error instanceof Error ? error.message : String(error)}`);
      },
    };
  }, [addNotification, failedPreview, previewSignal]);

  const cameraPosition = useMemo(() => {
    return getInitialSceneCameraPosition(reconstruction, wasmReconstruction);
  }, [reconstruction, wasmReconstruction]);
  const webGpuSplatCanvasMounted = shouldMountWebGpuSplatCanvas(
    requestedSplatBackend,
    splatBackendAvailability,
    splatFile
  );
  const webGpuSplatCanvasVisible = shouldRenderWebGpuSplatCanvas(
    splatBackendResolution,
    splatFile,
    splatsVisible
  ) && pointsLayerVisible;
  const canRender = webGpuSplatCanvasMounted
    || shouldStartSparkSplatRuntimePreload(requestedSplatBackend, splatBackendAvailability);
  const pages = useMemo(() => {
    if (!canRender || !splatFile || !shouldPageSplat(splatFile)) return;
    return createPagedSplatView(splatFile, (file, error) => {
      addNotification('warning', getSplatSourceFailureNotice(file, error));
      dropFailedSplat(file);
    });
  }, [addNotification, canRender, dropFailedSplat, splatFile]);
  useLayoutEffect(() => () => pages?.dispose(), [pages]);
  useEffect(() => {
    if (splatFile?.size !== 0) return;
    addNotification('warning', `Cannot load ${splatFile.name}: the splat file is empty.`);
    dropFailedSplat(splatFile);
  }, [addNotification, dropFailedSplat, splatFile]);

  const sparkPreloadPending = Boolean(splatFile)
    && isSparkSplatRuntimePreloadPending(requestedSplatBackend, splatBackendAvailability);
  // The DropZone load overlay renders urlProgress.message verbatim, so while
  // it shows this exact phase the toast would be the same sentence twice on
  // screen at once. It stays the only surface once the overlay is gone.
  const preparingProgressVisible = urlLoading
    && urlProgress?.message === SPLAT_LOADING_PROGRESS_MESSAGE;
  const webGpuSplatBackendSelected = splatBackendResolution.status === 'resolved'
    && splatBackendResolution.backend === 'webgpu';
  const webGpuSplatCanvasReportsLoading = requestedSplatBackend === 'webgpu'
    || webGpuSplatBackendSelected
    || (
      requestedSplatBackend === 'auto'
      && !splatBackendAvailability.spark
    );
  const handleWebGpuSplatRuntimeReady = useCallback(() => {
    setWebGpuBackendState('ready');
  }, [setWebGpuBackendState]);
  const handleWebGpuSplatMetricRuntimeReady = useCallback(() => {
    setWebGpuMetricState('ready');
  }, [setWebGpuMetricState]);
  const handleWebGpuSplatRuntimeFailed = useCallback((reason: string) => {
    if (isWebGpuAdapterRecoveryExhaustedReason(reason)) {
      setWebGpuBackendState('failed', reason);
      return;
    }

    if (isWebGpuAdapterUnavailableReason(reason)) {
      setWebGpuBackendState('unavailable', reason);
      return;
    }

    setWebGpuBackendState('failed', reason);
  }, [setWebGpuBackendState]);
  const handleWebGpuSplatAdapterUnavailable = useCallback((reason: string) => {
    setWebGpuBackendState('unavailable', reason);
    setWebGpuMetricState('failed', reason);
  }, [setWebGpuBackendState, setWebGpuMetricState]);

  useEffect(() => {
    if (shouldClearUnavailableForcedWebGpuSplatLoading(
      requestedSplatBackend,
      splatBackendResolution,
      splatFile,
      webGpuSplatCanvasMounted,
      getUrlProgress()
    )) {
      setUrlProgress(null);
      setUrlLoading(false);
    }
  }, [
    getUrlProgress,
    requestedSplatBackend,
    setUrlLoading,
    setUrlProgress,
    splatBackendResolution,
    splatFile,
    webGpuSplatCanvasMounted,
  ]);

  return (
    <div
      ref={idleRef}
      className="w-full h-full relative isolate scene-3d-container"
      data-testid="scene-3d"
      data-autohide-preview={showAutoHideEditor ? 'true' : undefined}
      style={getSceneContainerStyle(backgroundColor)}
      onContextMenu={sceneContextMenu.handleContextMenu}
      onPointerDown={sceneContextMenu.touchMode ? sceneContextMenu.handleTouchPointerDown : undefined}
      onPointerMove={sceneContextMenu.touchMode ? sceneContextMenu.handleTouchPointerMove : undefined}
      onPointerUp={sceneContextMenu.touchMode ? sceneContextMenu.handleTouchPointerUp : undefined}
      onPointerCancel={sceneContextMenu.touchMode ? sceneContextMenu.handleTouchPointerCancel : undefined}
      onMouseDown={sceneContextMenu.touchMode ? undefined : sceneContextMenu.handleMouseDown}
      onMouseUp={sceneContextMenu.touchMode ? undefined : sceneContextMenu.handleMouseUp}
    >
      {webGpuSplatCanvasMounted && (
        <Suspense fallback={null}>
          <WebGpuSplatCanvasLayer
            mounted={webGpuSplatCanvasMounted}
            visible={!preview && webGpuSplatCanvasVisible}
            splatFile={splatFile}
            pages={pages}
            addNotification={addNotification}
            removeNotification={removeNotification}
            getUrlProgress={getUrlProgress}
            setUrlLoading={setUrlLoading}
            setUrlProgress={setUrlProgress}
            reportLoadingProgress={webGpuSplatCanvasReportsLoading || !!pages}
            isDatasetLoadPendingForSplat={isDatasetLoadPendingForSplat}
            isSplatDownloadPending={isSplatDownloadPending}
            onRuntimeReady={handleWebGpuSplatRuntimeReady}
            onMetricRuntimeReady={handleWebGpuSplatMetricRuntimeReady}
            onRuntimeFailed={handleWebGpuSplatRuntimeFailed}
            onAdapterUnavailable={handleWebGpuSplatAdapterUnavailable}
          />
        </Suspense>
      )}
      {preview && (
        <canvas
          ref={previewCanvasRef}
          role="img"
          aria-label="Live 3D Gaussian training preview"
          data-testid="training-preview-canvas"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full"
        />
      )}
      <Scene3DErrorBoundary backgroundColor={backgroundColor}>
        {/* Inside the boundary on purpose. The two settle paths that run while
            a splat is being prepared — SplatRuntimePreloader and SplatLayer —
            both live in the canvas subtree, so a canvas crash would leave the
            sticky preparing note with nothing able to remove it. Unmounting
            the notifier with the subtree is what clears it. (The drop-time
            preload in fileDropzoneWorkflow can also record a failure from
            outside the Canvas, but it does not run for an already-dropped
            file, so it cannot rescue this case.) The notifier renders null and
            uses no R3F hooks, so it is a plain sibling of the Canvas. */}
        <SplatBackendStatusNotifier
          addNotification={addNotification}
          removeNotification={removeNotification}
          requestedBackend={requestedSplatBackend}
          splatBackendResolution={splatBackendResolution}
          splatFile={splatFile}
          webGpuSplatCanvasMounted={webGpuSplatCanvasMounted}
          sparkPreloadPending={sparkPreloadPending}
          preparingProgressVisible={preparingProgressVisible}
        />
        <Canvas
          frameloop="demand"
          className="relative z-10"
          camera={{
            position: cameraPosition,
            fov: CAMERA.fov,
            near: CAMERA.nearPlane,
            far: CAMERA.farPlane,
          }}
          gl={{ antialias: false, alpha: true }}
          onPointerMissed={(e) => {
            // On mobile, skip if a frustum tap was just handled in onPointerUp
            // (R3F's click raycast may miss the mesh, triggering this falsely)
            const frustumTapRecent = e.button === 0 || e.button === 2
              ? wasFrustumTapRecent()
              : false;
            if (shouldDeselectCanvasPointerMiss(e.button, frustumTapRecent)) {
              setSelectedImageId(null);
            }
          }}
        >
          <BackgroundColor color={backgroundColor} transparent={!!preview || webGpuSplatCanvasVisible} />
          <SceneRenderWakeups />
          <FpsTracker />
          <ScreenshotCapture />
          <Suspense fallback={<LoadingFallback />}>
            <SceneContent pages={pages} preview={preview} />
          </Suspense>
        </Canvas>
      </Scene3DErrorBoundary>
      <UnposedMediaOverlay
        mediaLayer={mediaLayer}
        hasSparseScene={Boolean(reconstruction)}
        hasSplat={Boolean(splatFile)}
        embedMode={embedMode}
      />
      <ViewerControls />
      <FooterBranding />
      <PickingCursor />
      <GlobalContextMenu />
      <DistanceInputModal />
    </div>
  );
}

function isWebGpuAdapterRecoveryExhaustedReason(reason: string): boolean {
  return /adapter recovery did not succeed/i.test(reason);
}
