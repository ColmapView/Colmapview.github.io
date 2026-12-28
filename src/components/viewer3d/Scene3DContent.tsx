import { lazy, Suspense, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { getTrainingPreview } from '../../splat/core/previewChannel';
import { getTrainedScene } from '../../splat/core/resident';
import { getSfmPreview, subscribeSfmPreview } from '../../sfm/previewChannel';
import { useAxesNode, useCamerasNode, useGizmoNode, useGridNode } from '../../nodes';
import { useIsAlignmentMode } from '../../hooks/useAlignmentMode';
import { preloadSparkModule } from '../../utils/sparkSplatRuntime';
import {
  shouldPreloadSparkSplatRuntime,
  shouldStartSparkSplatRuntimePreload,
  type SplatBackendAvailability,
} from '../../utils/splatBackendPolicy';
import {
  composeSim3d,
  createSim3dFromEuler,
  isIdentityEuler,
  sim3dToMatrix4,
  transformPoint,
} from '../../utils/sim3dTransforms';
import { syncSceneBackgroundColor, syncSceneBackgroundTransparent } from '../../utils/threeObjectMutations';
import { OPACITY, VIZ_COLORS } from '../../theme';
import { PointCloud } from './PointCloud/PointCloud';
import { CameraFrustums, CameraMatches } from './CameraFrustums';
import { RigConnections } from './RigConnections';
import { TrackballControls } from './TrackballControls';
import { OriginAxes, OriginGrid } from './OriginVisualization';
import { TransformGizmo } from './TransformGizmo';
import { SelectedPointMarkers } from './SelectedPointMarkers';
import { FloorPlaneWidget } from './FloorPlaneWidget';
import { computePreviewBounds, SfmLivePreview } from './SfmLivePreview';
import type { PagedSplatView } from './shared/pagedSplatView';
import type { TrainingPreviewTarget } from './TrainingPreviewBridge';
import {
  shouldMountWebGpuSplatCanvas,
  shouldRenderWebGpuSplatCanvas,
  shouldSyncWebGpuSplatCanvasFrame,
} from './shared/WebGpuSplatCanvasLayerPolicy';
import {
  buildSceneBounds,
  getSceneLayerVisibility,
  getSceneTransformGroupMatrix,
} from './scene3dViewModel';
import { useSceneContentStoreFacade } from './useScene3DStoreFacade';

const loadSplatLayer = () => import('./PointCloud/SplatLayer').then((module) => ({ default: module.SplatLayer }));
const LazySplatLayer = lazy(loadSplatLayer);
const LazySplatPsnrEvaluator = lazy(() => import('./SplatPsnrEvaluator').then((m) => ({ default: m.SplatPsnrEvaluator })));
const WebGpuSplatCanvasBridge = lazy(() => import('./WebGpuSplatCanvasLayer').then((m) => ({ default: m.WebGpuSplatCanvasBridge })));
const TrainingPreviewBridge = lazy(() => import('./TrainingPreviewBridge').then((m) => ({ default: m.TrainingPreviewBridge })));
const LazyScene3DE2EProbe = import.meta.env.DEV
  ? lazy(() => import('./Scene3DE2EProbe').then((m) => ({ default: m.Scene3DE2EProbe })))
  : null;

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
    if (!splatFile?.size || !shouldStartSparkSplatRuntimePreload(requestedBackend, splatBackendAvailability)) {
      return;
    }
    void loadSplatLayer().catch(() => undefined);
    void preloadSparkModule()
      .then(() => setSparkBackendAvailable(true))
      .catch(() => setSparkPreloadFailed());
  }, [requestedBackend, setSparkBackendAvailable, setSparkPreloadFailed, splatBackendAvailability, splatFile]);

  return null;
}

export function SceneLoadingFallback() {
  return (
    <mesh>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color={VIZ_COLORS.wireframe} wireframe />
    </mesh>
  );
}

export function SceneBackgroundColor({ color, transparent }: { color: string; transparent: boolean }) {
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
      invalidate();
    }
  }, [gl, scene, color, transparent, invalidate]);

  return null;
}

export function SceneContent({ pages, preview }: { pages?: PagedSplatView; preview?: TrainingPreviewTarget }) {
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
  const isAlignmentMode = useIsAlignmentMode();
  const sfmPreview = useSyncExternalStore(subscribeSfmPreview, getSfmPreview);
  const hasExistingReconstruction = reconstruction !== null;

  const bounds = useMemo(
    () => buildSceneBounds(reconstruction, wasmReconstruction),
    [reconstruction, wasmReconstruction],
  );
  const previewBounds = useMemo(
    () => (sfmPreview && !hasExistingReconstruction ? computePreviewBounds(sfmPreview) : null),
    [sfmPreview, hasExistingReconstruction],
  );
  const controlsBounds = useMemo(
    () => (previewBounds ? { center: previewBounds.center, radius: Math.max(previewBounds.radius, 0.001) } : bounds),
    [previewBounds, bounds],
  );

  const cameras = useCamerasNode();
  const axes = useAxesNode();
  const grid = useGridNode();
  const gizmo = useGizmoNode();
  const webGpuSplatCanvasMounted = shouldMountWebGpuSplatCanvas(
    requestedSplatBackend,
    splatBackendAvailability,
    splatFile,
  );
  const sparkSplatLayerNeeded = Boolean(splatFile?.size)
    && shouldPreloadSparkSplatRuntime(requestedSplatBackend, splatBackendAvailability);

  const { transformMatrix, splatTransformMatrix, webGpuSplatModelMatrix, transformedCenter } = useMemo(() => {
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
    [transformMatrix],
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
  }), [isAlignmentMode, reconstruction, cameras.visible, axes.visible, grid.visible, gizmo.visible, isIdle, showAutoHideEditor, autoHideElements]);

  const webGpuSplatBackendVisible = shouldRenderWebGpuSplatCanvas(
    splatBackendResolution,
    splatFile,
    splatsVisible,
  );
  const pointsVisible = visibleLayers.points && !preview;
  const webGpuSplatCanvasVisible = webGpuSplatBackendVisible && pointsVisible;
  const trainedScene = getTrainedScene(splatFile);
  const webGpuSplatCanvasLoading = isSplatLoading
    || (!!trainedScene && getTrainingPreview()?.scene.sceneId === trainedScene.sceneId);
  const webGpuSplatCanvasBridgeEnabled = shouldSyncWebGpuSplatCanvasFrame(
    webGpuSplatCanvasMounted,
    webGpuSplatCanvasVisible,
    splatBackendResolution,
    webGpuSplatCanvasLoading,
  );

  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (pages) invalidate();
  }, [invalidate, pages, webGpuSplatModelMatrix, splatsVisible, pointsVisible]);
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
          <TrainingPreviewBridge {...preview} modelMatrix={transformMatrix} />
        </Suspense>
      )}
      <group matrixAutoUpdate={false} matrix={transformGroupMatrix}>
        {transformableContent}
        {hasExistingReconstruction && <SfmLivePreview hasReconstruction />}
      </group>
      <Suspense fallback={null}>
        {!preview && visibleLayers.axes && <OriginAxes size={bounds.radius * axes.scale} scale={axes.scale} coordinateSystem={axes.coordinateSystem} labelMode={axes.labelMode} />}
        {!preview && visibleLayers.grid && <OriginGrid size={bounds.radius} scale={grid.scale} />}
      </Suspense>
      {visibleLayers.gizmo && <TransformGizmo center={transformedCenter} size={bounds.radius * transform.scale * axes.scale} />}
      {!preview && <SelectedPointMarkers />}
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
