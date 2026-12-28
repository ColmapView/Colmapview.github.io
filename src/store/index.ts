// Reconstruction store
export {
  useReconstructionStore,
  selectPointCount,
  selectPagedSnapshot,
  selectCameraCount,
  hasUrlToLoad,
  abandonUrlAutoLoadRequest,
  restorePointDisplayWithoutSplat,
  isTrainedSplatFile,
  type ReconstructionOrigin,
  type CommitReconstructionSceneParams,
} from './stores/reconstructionStore';

// Domain stores
export { usePointCloudStore, type PointCloudState } from './stores/pointCloudStore';
export { useCameraStore, type CameraState } from './stores/cameraStore';
export { useUIStore, type UIState, type ViewDirection, type ContextMenuAction } from './stores/uiStore';
export { useExportStore, type ExportState } from './stores/exportStore';
export { useTransformStore, type TransformState } from './stores/transformStore';
export { usePointPickingStore, type PointPickingState, type PointPickingMode, type SelectedPoint } from './stores/pointPickingStore';
export { useRigStore } from './stores/rigStore';
export { useNotificationStore, type NotificationState, type NotificationType } from './core/notificationStore';
export { useGuideStore, type GuideState } from './stores/guideStore';
export { useFloorPlaneStore, type FloorPlaneState } from './stores/floorPlaneStore';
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
  MatchesDisplayMode,
  SelectionColorMode,
  AxesCoordinateSystem,
  AxisLabelMode,
  ExportFormat,
} from './core/types';

export {
  isSplatColorMode,
  isSplatPointOverlayColorMode,
  CAMERA_MODES,
  CAMERA_PROJECTIONS,
  AUTO_ROTATE_MODES,
  HORIZON_LOCK_MODES,
  CAMERA_DISPLAY_MODES,
  SELECTION_COLOR_MODES,
} from './core/types';

// Migration utilities
export { initStoreMigration } from './core/migration';

// Coordinated actions (cross-store operations)
export {
  // Transform actions
  applyTransformPreset,
  applyTransformToData,
  // Session actions
  resetSession,
  confirmReload,
  confirmCloseScene,
  hasUnsavedReloadState,
  // Deletion actions
  applyDeletionsToData,
  resetDeletionsWithCleanup,
} from './actions';
