import { useCameraStore } from '../stores/cameraStore';
import { useDeletionStore } from '../stores/deletionStore';
import { useExportStore } from '../stores/exportStore';
import { useFloorPlaneStore } from '../stores/floorPlaneStore';
import { useImageMetricsStore } from '../stores/imageMetricsStore';
import { usePointPickingStore } from '../stores/pointPickingStore';
import { useTransformStore } from '../stores/transformStore';
import { useUIStore } from '../stores/uiStore';

export interface ResetSceneDomainStoresOptions {
  /** Reset camera/scene Sim3d transform (default: false — CacheManager/clear() leave scene transform alone unless requested). */
  resetTransform?: boolean;
  /** Reset splat alignment transform (default: false). */
  resetSplatTransform?: boolean;
  /** Clear pending deletion marks (default: false). */
  clearPendingDeletions?: boolean;
  /** Clear PSNR/SSIM metric state (default: false). */
  clearImageMetrics?: boolean;
  /** Clear generated GIF blob URL (default: false). */
  clearGifBlobUrl?: boolean;
  /** Reset camera fly-to target and saved view state in addition to selection/history (default: false). */
  resetCameraFlyTo?: boolean;
  /** Close context menu and its editor in addition to image detail modal (default: false). */
  closeContextMenus?: boolean;
  /** Reset view settings (default: false). */
  resetView?: boolean;
}

/**
 * Shared coordinator for resetting scene-scoped domain stores.
 * Preserves the exact subset each lifecycle entry point owns.
 */
export function resetSceneDomainStores(options: ResetSceneDomainStoresOptions = {}): void {
  useFloorPlaneStore.getState().reset();
  usePointPickingStore.getState().reset();

  const cameraStore = useCameraStore.getState();
  cameraStore.setSelectedImageId(null);
  cameraStore.clearNavigationHistory();
  if (options.resetCameraFlyTo) {
    cameraStore.clearFlyTo();
    cameraStore.clearFlyToViewState();
  }

  const uiStore = useUIStore.getState();
  uiStore.closeImageDetail();
  if (options.closeContextMenus) {
    uiStore.closeContextMenu();
    uiStore.closeContextMenuEditor();
  }
  if (options.resetView) {
    uiStore.resetView();
  }

  if (options.clearPendingDeletions) {
    useDeletionStore.getState().clearPendingDeletions();
  }
  if (options.resetTransform || options.resetSplatTransform) {
    const transformStore = useTransformStore.getState();
    if (options.resetTransform) transformStore.resetTransform();
    if (options.resetSplatTransform) transformStore.resetSplatTransform();
  }
  if (options.clearImageMetrics) {
    useImageMetricsStore.getState().clearSplatPsnr();
  }
  if (options.clearGifBlobUrl) {
    useExportStore.getState().setGifBlobUrl(null);
  }
}
