import { lazy, Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { StatusBar } from './StatusBar';
import { TouchStatusBar } from './TouchStatusBar';
import { Scene3D } from '../viewer3d';
import { ImageGallery } from '../gallery/ImageGallery';
import { GalleryErrorBoundary } from '../gallery/GalleryErrorBoundary';
import { GalleryCollapseHandle } from './GalleryCollapseHandle';
import { useHotkeyScope } from '../../hooks/useHotkeyScope';
import { LAYOUT_PANELS } from '../../theme';
import { clearBodyCursor, setBodyCursor } from '../../utils/bodyCursor';
import {
  APP_LAYOUT_CURSOR_OWNER,
  getAppLayoutGuideTip,
  getDraggedGalleryPanelWidth,
  getGalleryPanelInnerStyle,
  getGalleryPanelStyle,
  getInitialGalleryPanelWidth,
  getWindowResizedGalleryPanelWidth,
  shouldHideInlineGallery,
  TOUCH_LAYOUT_ROOT_CLASS,
} from './appLayoutPolicy';
import { useAppLayoutStoreFacade } from './useAppLayoutStoreFacade';

const LazyTouchGalleryDrawer = lazy(() => import('./TouchGalleryDrawer').then((m) => ({ default: m.TouchGalleryDrawer })));
const LazyImageDetailModal = lazy(() => import('../modals/ImageDetailModal').then((m) => ({ default: m.ImageDetailModal })));

function useResizablePanel(defaultWidthPercent: number) {
  const [panelWidth, setPanelWidth] = useState(() => {
    return getInitialGalleryPanelWidth(window.innerWidth, defaultWidthPercent);
  });
  const [isResizing, setIsResizing] = useState(false);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    setBodyCursor(APP_LAYOUT_CURSOR_OWNER, 'col-resize');
    document.body.style.userSelect = 'none';
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;

      setPanelWidth(getDraggedGalleryPanelWidth({
        windowWidth: window.innerWidth,
        clientX: e.clientX,
      }));
    };

    const handleMouseUp = () => {
      if (isResizing) {
        setIsResizing(false);
        clearBodyCursor(APP_LAYOUT_CURSOR_OWNER);
        document.body.style.userSelect = '';
      }
    };

    if (isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (isResizing) {
        clearBodyCursor(APP_LAYOUT_CURSOR_OWNER);
        document.body.style.userSelect = '';
      }
    };
  }, [isResizing]);

  // Adjust panel width when window resizes
  useEffect(() => {
    const handleResize = () => {
      setPanelWidth((prev) => getWindowResizedGalleryPanelWidth({
        currentWidth: prev,
        windowWidth: window.innerWidth,
      }));
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return { panelWidth, handleMouseDown, isResizing };
}

export function AppLayout() {
  useHotkeyScope(); // Manage hotkey scopes based on modal state

  const {
    data: {
      galleryCollapsed,
      embedMode,
      touchMode,
      touchUI,
      reconstruction,
      urlLoading,
    },
    actions: {
      setTouchUIVisible,
      showGuideTip,
    },
  } = useAppLayoutStoreFacade();
  const { panelWidth, handleMouseDown, isResizing } = useResizablePanel(LAYOUT_PANELS.gallery.defaultSize);

  // In embed mode or touch mode, always hide inline gallery
  const hideGallery = shouldHideInlineGallery({ embedMode, touchMode, galleryCollapsed });

  // Prevent browser-level pinch-to-zoom and two-finger scroll in touch mode
  // so gestures are handled exclusively by the 3D canvas
  useEffect(() => {
    if (!touchMode) return;

    // Prevent multi-touch zoom/pan on the page (lets Three.js handle it)
    const preventTouch = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };

    // Prevent Safari gesture zoom
    const preventGesture = (e: Event) => { e.preventDefault(); };

    document.addEventListener('touchmove', preventTouch, { passive: false });
    document.addEventListener('gesturestart', preventGesture);
    document.addEventListener('gesturechange', preventGesture);

    return () => {
      document.removeEventListener('touchmove', preventTouch);
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
    };
  }, [touchMode]);

  // Show the touch gesture tip when a reconstruction is first loaded (touch only;
  // desktop's right-click instruction tip was retired with the align toolbar panel)
  const hasShownLayoutTipRef = useRef(false);

  useEffect(() => {
    const guideTip = getAppLayoutGuideTip({
      hasReconstruction: Boolean(reconstruction),
      urlLoading,
      touchMode,
      hasShownTip: hasShownLayoutTipRef.current,
    });

    if (!guideTip) return;

    hasShownLayoutTipRef.current = true;
    showGuideTip(guideTip.id, guideTip.message);
  }, [reconstruction, urlLoading, touchMode, showGuideTip]);

  // Touch mode layout - simplified like embed mode, no gallery
  if (touchMode && !embedMode) {
    return (
      <div className={TOUCH_LAYOUT_ROOT_CLASS} data-touch-mode="true">
        {/* Full-screen 3D Viewer */}
        <main className="flex-1 overflow-hidden">
          <h1 className="sr-only">ColmapView — 3D COLMAP and Gaussian Splat Viewer</h1>
          <Scene3D />
        </main>

        {/* Simplified status bar */}
        <TouchStatusBar />

        {/* Gallery drawer (toggled by gallery button in ViewerControls) */}
        {touchUI.galleryDrawer && (
          <Suspense fallback={null}>
            <LazyTouchGalleryDrawer onClose={() => setTouchUIVisible('galleryDrawer', false)} />
          </Suspense>
        )}

        <Suspense fallback={null}>
          <LazyImageDetailModal />
        </Suspense>
      </div>
    );
  }

  // Desktop layout - keep content visible during loading so translucent overlay shows through
  return (
    <div className="h-screen flex flex-col bg-ds-primary relative">
      <div className="flex-1 flex overflow-hidden">
        {/* 3D Viewer - takes remaining space */}
        <main className="flex-1 min-w-0">
          <h1 className="sr-only">ColmapView — 3D COLMAP and Gaussian Splat Viewer</h1>
          <Scene3D />
        </main>

        {/* Resize handle - hairline with hover highlight, carrying the collapse
            chevron. Rendered whether or not the gallery is collapsed (hidden in
            embed mode only), so the edge affordance survives collapse. */}
        <GalleryCollapseHandle onResizeMouseDown={handleMouseDown} isResizing={isResizing} />


        {/* Gallery panel with smooth transition (disabled during resize, hidden in embed mode) */}
        {!embedMode && (
          <aside
            aria-label="Image gallery"
            className={`desktop-gallery-aside overflow-hidden flex-shrink-0 ${isResizing ? '' : 'transition-all duration-300 ease-in-out'}`}
            style={getGalleryPanelStyle({ hideGallery, panelWidth })}
          >
            <div className="h-full" style={getGalleryPanelInnerStyle()}>
              <GalleryErrorBoundary>
                <ImageGallery isResizing={isResizing} />
              </GalleryErrorBoundary>
            </div>
          </aside>
        )}
      </div>

      {!embedMode && <StatusBar />}
      <Suspense fallback={null}>
        <LazyImageDetailModal />
      </Suspense>
    </div>
  );
}
