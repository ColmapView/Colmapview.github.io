/**
 * Centralized icon exports.
 *
 * Usage:
 *   import { ScreenshotIcon, CheckIcon, ViewPosXIcon } from '@/icons';
 *
 * Organization:
 *   - types.ts: Common type definitions
 *   - ui.tsx: Common UI icons (close, check, arrows, etc.)
 *   - toolbar.tsx: Toolbar/control panel icons
 *   - menu.tsx: Context menu action icons (ReactElement format)
 */

// Types
export type { IconProps, HoverIconProps } from './types';
export { GoogleDriveIcon } from './brands';

// Common UI icons
export {
  HoverIcon,
  BucketIcon,
  CloseIcon,
  PlusIcon,
  CheckIcon,
  PlayIcon,
  ResetIcon,
  ReloadIcon,
  UploadIcon,
  OffIcon,
  HideIcon,
  SettingsIcon,
  FullscreenIcon,
  FilterIcon,
  SpeedIcon,
  SpeedDimIcon,
  PlusCircleIcon,
  MinusCircleIcon,
  CrosshairIcon,
  FlyToIcon,
  InfoIcon,
  WarningIcon,
  LinkIcon,
  ShareIcon,
  DiceIcon,
  FileJsonIcon,
  EmbedIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  SaveIcon,
  TrashIcon,
  GalleryGridIcon,
  GalleryListIcon,
  SortAscIcon,
  SortDescIcon,
} from './ui';

// Toolbar icons
export {
  SplatTrainingIcon,
  SfmReconstructIcon,
  ScreenshotIcon,
  ExportIcon,
  TransformIcon,
  AlignIcon,
  FrustumIcon,
  ArrowIcon,
  CameraOffIcon,
  ImageIcon,
  MatchOffIcon,
  MatchOnIcon,
  MatchBlinkIcon,
  RainbowIcon,
  SelectionOffIcon,
  SelectionStaticIcon,
  SelectionBlinkIcon,
  AxesIcon,
  AxesOffIcon,
  GridIcon,
  AxesGridIcon,
  ColorOffIcon,
  ColorRgbIcon,
  ColorErrorIcon,
  ColorTrackIcon,
  ColorSplatIcon,
  ColorSplatPointsIcon,
  ColorSplatRainbowPointsIcon,
  BgIcon,
  ViewIcon,
  PrefetchIcon,
  LazyIcon,
  SkipIcon,
  OrbitIcon,
  FlyIcon,
  SidebarExpandIcon,
  SidebarCollapseIcon,
  RigIcon,
  RigOffIcon,
  RigBlinkIcon,
  FloorDetectIcon,
} from './toolbar';

// Context menu icons (ReactElement format for use in action definitions)
export {
  ViewPosXIcon,
  ViewPosYIcon,
  ViewPosZIcon,
  ProjectionIcon,
  CameraModeIcon,
  HorizonLockIcon,
  AutoRotateIcon,
  GalleryPanelIcon,
  CoordSystemIcon,
  FrustumColorIcon,
  PointColorIcon,
  MatchesIcon,
  SelectionColorIcon,
  DeselectAllIcon,
  ImagePlanesIcon,
  UndistortIcon,
  CenterOriginIcon,
  OnePointOriginIcon,
  TwoPointScaleIcon,
  ThreePointAlignIcon,
  ExportPLYIcon,
  ExportConfigIcon,
  DeleteImagesIcon,
  FloorDetectionIcon,
  CameraConvertIcon,
} from './menu';

// Mouse icons for click hints
export {
  MouseLeftIcon,
  MouseRightIcon,
  MouseScrollIcon,
  MouseDoubleClickIcon,
} from './mouse';
