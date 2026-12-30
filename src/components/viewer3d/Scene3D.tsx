import { lazy, Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { CAMERA } from '../../theme';
import { useIdleTimer } from '../../hooks/useIdleTimer';
import { ViewerControls } from './ViewerControls';
import { PickingCursor } from './PickingCursor';
import { ScreenshotCapture } from './ScreenshotCapture';
import { FpsTracker } from './FpsTracker';
import { SceneRenderWakeups } from './SceneRenderWakeups';
import { FooterBranding } from './FooterBranding';
import { SplatBackendStatusNotifier } from './SplatBackendStatusNotifier';
import { UnposedMediaOverlay } from './UnposedMediaOverlay';
import { GlobalContextMenu } from './contextMenu/GlobalContextMenu';
import { Scene3DErrorBoundary } from './Scene3DErrorBoundary';
import { wasFrustumTapRecent } from './frustumTouchGuards';
import { getSceneContainerStyle, shouldDeselectCanvasPointerMiss } from './scene3dViewModel';
import { useSceneContextMenuController } from './useSceneContextMenuController';
import { useSceneSplatRuntimeController } from './useSceneSplatRuntimeController';
import { SceneBackgroundColor, SceneContent, SceneLoadingFallback } from './Scene3DContent';
import { useShowDistanceModal } from './useDistanceModalStoreFacade';

const WebGpuSplatCanvasLayer = lazy(() =>
  import('./WebGpuSplatCanvasLayer').then((m) => ({ default: m.WebGpuSplatCanvasLayer })),
);
const LazyDistanceInputModal = lazy(() =>
  import('../modals/DistanceInputModal').then((m) => ({ default: m.DistanceInputModal })),
);

export function Scene3D() {
  const {
    data: {
      reconstruction,
      mediaLayer,
      backgroundColor,
      showAutoHideEditor,
      splatFile,
      requestedSplatBackend,
      splatBackendResolution,
      embedMode,
    },
    actions: {
      addNotification,
      removeNotification,
      setSelectedImageId,
      getUrlProgress,
      setUrlLoading,
      setUrlProgress,
      isDatasetLoadPendingForSplat,
      isSplatDownloadPending,
    },
    preview,
    previewCanvasRef,
    cameraPosition,
    pages,
    webGpuSplatCanvasMounted,
    webGpuSplatCanvasVisible,
    webGpuSplatCanvasReportsLoading,
    sparkPreloadPending,
    preparingProgressVisible,
    handleWebGpuSplatRuntimeReady,
    handleWebGpuSplatMetricRuntimeReady,
    handleWebGpuSplatRuntimeFailed,
    handleWebGpuSplatAdapterUnavailable,
  } = useSceneSplatRuntimeController();
  const sceneContextMenu = useSceneContextMenuController();
  const idleRef = useIdleTimer();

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
            const frustumTapRecent = e.button === 0 || e.button === 2
              ? wasFrustumTapRecent()
              : false;
            if (shouldDeselectCanvasPointerMiss(e.button, frustumTapRecent)) {
              setSelectedImageId(null);
            }
          }}
        >
          <SceneBackgroundColor color={backgroundColor} transparent={!!preview || webGpuSplatCanvasVisible} />
          <SceneRenderWakeups />
          <FpsTracker />
          <ScreenshotCapture />
          <Suspense fallback={<SceneLoadingFallback />}>
            <SceneContent pages={pages} preview={preview} />
          </Suspense>
        </Canvas>
      </Scene3DErrorBoundary>
      <UnposedMediaOverlay
        mediaLayer={mediaLayer}
        hasSparseScene={Boolean(reconstruction)}
        hasSplat={Boolean(splatFile)}
        embedMode={embedMode}
        touchMode={sceneContextMenu.touchMode}
      />
      <ViewerControls />
      <FooterBranding />
      <PickingCursor />
      <GlobalContextMenu />
      <DistanceModalSlot />
    </div>
  );
}

function DistanceModalSlot() {
  const showDistanceModal = useShowDistanceModal();
  if (!showDistanceModal) return null;
  return (
    <Suspense fallback={null}>
      <LazyDistanceInputModal />
    </Suspense>
  );
}
