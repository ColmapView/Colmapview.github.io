// Reconstruction store
export {
  useReconstructionStore,
  selectPointCount,
  selectPagedSnapshot,
  selectImageCount,
  selectCameraCount,
  hasUrlToLoad,
  abandonUrlAutoLoadRequest,
  restorePointDisplayWithoutSplat,
  isTrainedSplatFile,
  type MediaEffectiveCopyUpdate,
} from './reconstructionStore';

// Scene layers
export {
  createEmptyMediaLayer,
  markMediaRegistration,
  markMediaDeleted,
  setMediaEffectiveCopy,
  pruneDeletedFromSfmSession,
  invalidateSfmSessionExtendability,
  getActiveMediaEntries,
  type MediaMaskBinding,
  type MediaExifSummary,
  type MediaVideoProvenance,
  type MediaEntry,
  type PendingVideoEntry,
  type MediaLayer,
  type SfmSessionLayer,
  type SparseLayer,
  type Derived3DLayer,
} from './sceneLayers';

// Domain stores
export { usePointCloudStore, type PointCloudState } from './stores/pointCloudStore';
export { useCameraStore, type CameraState } from './stores/cameraStore';
export { useUIStore, type UIState, type ViewDirection, type ContextMenuAction, type TouchUIVisibility, DEFAULT_CONTEXT_MENU_ACTIONS } from './stores/uiStore';
export { useExportStore, type ExportState } from './stores/exportStore';
export { useTransformStore, type TransformState } from './stores/transformStore';
export { usePointPickingStore, type PointPickingState, type PointPickingMode, type SelectedPoint, type ModalPosition } from './stores/pointPickingStore';
export { useRigStore, type RigState } from './stores/rigStore';
export { useNotificationStore, type NotificationState, type NotificationType, type Notification } from './stores/notificationStore';
export { useGuideStore, type GuideState } from './stores/guideStore';
export { useFloorPlaneStore, type FloorPlaneState, type FloorColorMode, type FloorTargetAxis } from './stores/floorPlaneStore';
export { useDeletionStore, type DeletionState } from './stores/deletionStore';
export { useImageMetricsStore, type ImageMetricsState, type SplatPsnrComputeRequest, type SplatPsnrComputeScope, type SplatPsnrMetric } from './stores/imageMetricsStore';
export { useSplatBackendStore, type SplatBackendState } from './stores/splatBackendStore';
export { usePublicationStatusStore } from './stores/publicationStatusStore';
export { useDrivePublicationStatus } from './stores/drivePublicationStatusStore';

// Types and constants
export type {
  ColorMode,
  CameraMode,
  CameraProjection,
  AutoRotateMode,
  HorizonLockMode,
  FrustumColorMode,
  CameraDisplayMode,
  CameraScaleFactor,
  UndistortionMode,
  MatchesDisplayMode,
  SelectionColorMode,
  AxesCoordinateSystem,
  AxisLabelMode,
  ScreenshotSize,
  ScreenshotFormat,
  ExportFormat,
  RigDisplayMode,
  RigColorMode,
  CameraViewState,
  NavigationHistoryEntry,
} from './types';

export {
  COLOR_MODES,
  isSplatColorMode,
  isSplatPointOverlayColorMode,
  CAMERA_MODES,
  CAMERA_PROJECTIONS,
  AUTO_ROTATE_MODES,
  HORIZON_LOCK_MODES,
  CAMERA_DISPLAY_MODES,
  FRUSTUM_COLOR_MODES,
  MATCHES_DISPLAY_MODES,
  SELECTION_COLOR_MODES,
  RIG_DISPLAY_MODES,
  RIG_COLOR_MODES,
} from './types';

// Migration utilities
export { initStoreMigration } from './migration';

// Coordinated actions (cross-store operations)
export {
  // Transform actions
  applyTransformPreset,
  applyTransformToData,
  resetTransformWithCleanup,
  getCurrentTransform,
  // Session actions
  resetSession,
  resetViewToDefault,
  deselectAll,
  clearTransientState,
  closeAllModals,
  confirmReload,
  confirmCloseScene,
  hasUnsavedReloadState,
  // Deletion actions
  applyDeletionsToData,
  resetDeletionsWithCleanup,
  hasPendingDeletions,
  getPendingDeletionCount,
  getPendingDeletions,
} from './actions';
