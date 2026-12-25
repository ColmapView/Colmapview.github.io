import type { ColorMode } from './colmap';
import type {
  GalleryBorderColorModeSetting,
  GallerySortDirection,
  GallerySortField,
  GalleryThumbnailDisplayMode,
  GalleryViewModeSetting,
} from './gallery';
import type { Sim3dEuler } from './sim3d';
import type {
  AxesCoordinateSystem,
  AxisLabelMode,
  AutoRotateMode,
  CameraDisplayMode,
  CameraMode,
  CameraProjection,
  CameraScaleFactor,
  CameraViewState,
  FrustumColorMode,
  HorizonLockMode,
  MatchesDisplayMode,
  RigColorMode,
  RigDisplayMode,
  ScreenshotFormat,
  ScreenshotSize,
  SelectionColorMode,
  UndistortionMode,
} from './viewerSettings';

/**
 * Shareable UI configuration that gets embedded in the URL or colmapview.yaml.
 * Uses the same structure as the stores' persisted state for automatic compatibility.
 */
export interface ShareConfig {
  pointCloud?: Record<string, unknown>;
  ui?: Record<string, unknown>;
  camera?: Record<string, unknown>;
  rig?: Record<string, unknown>;
  splat?: {
    activeSourceId?: string;
    transform?: Sim3dEuler;
  };
  transform?: Sim3dEuler;
}

export interface PublishedViewerState {
  version: 1;
  viewerVersion: string;
  viewState: CameraViewState | null;
  config: ShareConfig;
}

/** Settings carried by the viewer URL itself, which take precedence over a dataset's saved state. */
export interface SharedViewerOverrides {
  config?: ShareConfig;
  viewState?: CameraViewState | null;
}

export type ModelExportFormat = 'text' | 'binary' | 'ply' | 'zip';

export interface PointCloudConfig {
  [key: string]: unknown;
  showPointCloud?: boolean;
  pointSize?: number;
  pointOpacity?: number;
  colorMode?: ColorMode;
  minTrackLength?: number;
  maxReprojectionError?: number | null; // null = Infinity
  thinning?: number;
}

export interface CameraConfig {
  [key: string]: unknown;
  show?: boolean;
  displayMode?: CameraDisplayMode;
  scaleFactor?: CameraScaleFactor;
  scale?: number;
  frustumColorMode?: FrustumColorMode;
  frustumSingleColor?: string;
  frustumStandbyOpacity?: number;
  frustumLineWidth?: number;
  unselectedOpacity?: number;
  mode?: CameraMode;
  projection?: CameraProjection;
  fov?: number;
  horizonLock?: HorizonLockMode;
  autoRotateMode?: AutoRotateMode;
  autoRotateSpeed?: number;
  flySpeed?: number;
  wasdSpeed?: number;
  flyTransitionDuration?: number;
  pointerLock?: boolean;
  showSelectionHighlight?: boolean;
  selectionColorMode?: SelectionColorMode;
  selectionColor?: string;
  selectionAnimationSpeed?: number;
  selectionPlaneOpacity?: number;
  undistortionEnabled?: boolean;
  undistortionMode?: UndistortionMode;
  autoFovEnabled?: boolean;
}

export interface UIConfig {
  [key: string]: unknown;
  showPoints2D?: boolean;
  showPoints3D?: boolean;
  backgroundColor?: string;
  showMatches?: boolean;
  matchesDisplayMode?: MatchesDisplayMode;
  matchesOpacity?: number;
  matchesColor?: string;
  matchesLineWidth?: number;
  maskOverlay?: boolean;
  maskOpacity?: number;
  showAxes?: boolean;
  showGrid?: boolean;
  axesCoordinateSystem?: AxesCoordinateSystem;
  axesScale?: number;
  gridScale?: number;
  axisLabelMode?: AxisLabelMode;
  showGizmo?: boolean;
  galleryCollapsed?: boolean;
  galleryViewMode?: GalleryViewModeSetting;
  galleryColumns?: number;
  galleryCameraFilter?: string;
  gallerySortField?: GallerySortField;
  gallerySortDirection?: GallerySortDirection;
  galleryBorderColorMode?: GalleryBorderColorModeSetting;
  galleryThumbnailDisplayMode?: GalleryThumbnailDisplayMode;
}

export interface ExportConfig {
  [key: string]: unknown;
  screenshotSize?: ScreenshotSize;
  screenshotFormat?: ScreenshotFormat;
  screenshotHideLogo?: boolean;
  modelFormat?: ModelExportFormat;
}

export interface RigConfig {
  [key: string]: unknown;
  showRig?: boolean;
  rigDisplayMode?: RigDisplayMode;
  rigColorMode?: RigColorMode;
  rigLineColor?: string;
  rigLineOpacity?: number;
  rigLineWidth?: number;
}

export interface AppConfiguration {
  version: number;
  pointCloud: PointCloudConfig;
  camera: CameraConfig;
  ui: UIConfig;
  export: ExportConfig;
  rig: RigConfig;
}

type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

export type PartialAppConfiguration = DeepPartial<AppConfiguration>;
