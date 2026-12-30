import { Suspense, lazy, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { HotkeysProvider } from 'react-hotkeys-hook';
import { DropZone } from './components/dropzone';
import { AppLayout } from './components/layout/AppLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConfirmationHost } from './components/ui/ConfirmationHost';
import { DropRoutingHost } from './components/ui/DropRoutingHost';
import { MouseTooltip } from './components/ui/MouseTooltip';
import { NotificationContainer } from './components/ui/NotificationContainer';
import {
  dismissVideoExtractRequest,
  getActiveVideoExtractRequest,
  subscribeVideoExtractRequest,
} from './dataset/video/videoExtractRequest';

const LazyVideoExtractModal = lazy(() =>
  import('./components/modals/VideoExtractModal').then((m) => ({ default: m.VideoExtractModal })),
);
const LazyHotkeyHelpModal = lazy(() =>
  import('./components/modals/HotkeyHelpModal').then((m) => ({ default: m.HotkeyHelpModal })),
);
const LazySplatPickerModal = lazy(() =>
  import('./components/modals/SplatPickerModal').then((m) => ({ default: m.SplatPickerModal })),
);
import {
  initStoreMigration,
  useCameraStore,
  useExportStore,
  usePointCloudStore,
  useRigStore,
  useUIStore,
} from './store';
import { useUrlLoadActions } from './hooks/useUrlLoader';
import { decodeShareData } from './utils/shareDataCodec';
import { detectTouchDevice } from './hooks/useIsTouchDevice';
import { TOUCH_BREAKPOINTS } from './theme/sizing';
import { appLogger } from './utils/logger';
import { getViewerStartupUrl, readHubViewerUrl } from './utils/hubViewerLaunch';
import { CameraDatasetSelectionHost } from './components/CameraDatasetSelectionHost';
import { runStartupLoadPlan } from './features/startup/startupLoad';
import { isGoogleDriveOpenWithSearch } from './features/googleDrive/openWith';
import { cleanupAbandonedSessionOverlays } from './vfs/opfsOverlayMount';
import {
  APP_EMBED_MODE_LOG_MESSAGE,
  getAppStartupLoadPlan,
  getTouchModeAutoAction,
  getTouchModeUrlActionFromSearch,
  shouldEnableEmbedModeFromSearch,
} from './features/startup/startupPolicy';

function rehydrateLegacyMigratedStores(): void {
  void usePointCloudStore.persist.rehydrate();
  void useCameraStore.persist.rehydrate();
  void useUIStore.persist.rehydrate();
  void useExportStore.persist.rehydrate();
  void useRigStore.persist.rehydrate();
}

// Run store migration on app startup (migrates from old monolithic store to domain stores)
if (initStoreMigration()) {
  rehydrateLegacyMigratedStores();
}

function App() {
  const { loadFromUrl, loadFromManifest } = useUrlLoadActions({ applyUrlOverrides: true });
  const hasCheckedUrl = useRef(false);
  // Capture before child effects remove Drive's raw launch state from the address bar.
  const [driveOpenWith] = useState(() => isGoogleDriveOpenWithSearch(getViewerStartupUrl().search));
  const videoRequest = useSyncExternalStore(
    subscribeVideoExtractRequest,
    getActiveVideoExtractRequest,
  );

  // Check for URL parameter on mount
  useEffect(() => {
    // Only run once
    if (hasCheckedUrl.current) return;
    hasCheckedUrl.current = true;

    void cleanupAbandonedSessionOverlays().catch(() => {});

    const startupUrl = getViewerStartupUrl();
    const search = startupUrl.search;

    if (shouldEnableEmbedModeFromSearch(search)) {
      appLogger.info(APP_EMBED_MODE_LOG_MESSAGE);
      useUIStore.getState().setEmbedMode(true);
    }

    const isPhoneViewport = window.innerWidth < TOUCH_BREAKPOINTS.phone;
    const touchAction = getTouchModeUrlActionFromSearch(search)
      ?? getTouchModeAutoAction(detectTouchDevice(), isPhoneViewport);
    if (touchAction) {
      appLogger.info(touchAction.logMessage);
      useUIStore.getState().setTouchMode(touchAction.enabled, touchAction.source);
    }

    if (driveOpenWith) return;

    // Async function to handle URL loading
    const checkUrlAndLoad = async () => {
      const decoded = await decodeShareData(startupUrl.hash);
      // A fragment can customize the view, but cannot replace the short link's dataset.
      const shareData = decoded && readHubViewerUrl()
        ? { ...decoded, manifest: null, manifestUrl: startupUrl.searchParams.get('url') } : decoded;
      await runStartupLoadPlan(getAppStartupLoadPlan({
        shareData,
        legacyManifestUrl: new URLSearchParams(search).get('url'),
      }), { loadFromUrl, loadFromManifest });
    };

    checkUrlAndLoad();
  }, [loadFromUrl, loadFromManifest, driveOpenWith]);

  return (
    <ErrorBoundary>
      <HotkeysProvider initiallyActiveScopes={['global', 'viewer']}>
        <DropZone>
          <AppLayout />
        </DropZone>
        <Suspense fallback={null}>
          <LazyHotkeyHelpModal />
          <LazySplatPickerModal />
        </Suspense>
        <ConfirmationHost />
        <DropRoutingHost />
        {videoRequest !== null && (
          <Suspense fallback={null}>
            <LazyVideoExtractModal
              request={videoRequest}
              onClose={dismissVideoExtractRequest}
            />
          </Suspense>
        )}
        <CameraDatasetSelectionHost />
        <MouseTooltip />
        <NotificationContainer />
      </HotkeysProvider>
    </ErrorBoundary>
  );
}

export default App;
