import type { PointCloudState } from './stores/pointCloudStore';
import {
  DEFAULT_GALLERY_COLUMNS,
  GALLERY_BORDER_COLOR_MODE_SETTINGS,
  GALLERY_SORT_DIRECTIONS,
  GALLERY_SORT_FIELDS,
  GALLERY_THUMBNAIL_DISPLAY_MODES,
  GALLERY_VIEW_MODE_SETTINGS,
} from '../types/gallery';
import {
  AUTO_ROTATE_MODES,
  AXES_COORDINATE_SYSTEMS,
  AXIS_LABEL_MODES,
  CAMERA_DISPLAY_MODES,
  CAMERA_MODES,
  CAMERA_PROJECTIONS,
  CAMERA_SCALE_FACTORS,
  COLOR_MODES,
  FRUSTUM_COLOR_MODES,
  HORIZON_LOCK_MODES,
  MATCHES_DISPLAY_MODES,
  RIG_COLOR_MODES,
  RIG_DISPLAY_MODES,
  SELECTION_COLOR_MODES,
  UNDISTORTION_MODES,
  isSplatColorMode,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getMutablePersistedState(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function getString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function getBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function getNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function getStringEnum<T extends readonly string[]>(
  value: unknown,
  values: T
): T[number] | undefined {
  return typeof value === 'string' && values.some(candidate => candidate === value)
    ? value
    : undefined;
}

function getGalleryColumns(value: unknown): number | undefined {
  const columns = getNumber(value);
  if (columns === undefined || !Number.isFinite(columns)) return undefined;
  return Math.min(10, Math.max(1, Math.round(columns)));
}

function getGalleryCameraFilter(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(Math.trunc(value));
  }
  return undefined;
}

function getMaxReprojectionError(value: unknown, fallback: number): number {
  if (value === null) {
    return Infinity;
  }

  return getNumber(value) ?? fallback;
}

export function mergePointCloudPersistedState(
  persistedState: unknown,
  currentState: PointCloudState
): PointCloudState {
  const state = getMutablePersistedState(persistedState);
  const legacyShowSplats = getBoolean(state.showSplats) ?? false;
  const colorMode = legacyShowSplats
    ? 'splats'
    : getStringEnum(state.colorMode, COLOR_MODES) ?? currentState.colorMode;
  const showPointCloud = legacyShowSplats
    ? true
    : getBoolean(state.showPointCloud) ?? currentState.showPointCloud;

  return {
    ...currentState,
    showPointCloud,
    showSplats: isSplatColorMode(colorMode),
    pointSize: getNumber(state.pointSize) ?? currentState.pointSize,
    pointOpacity: getNumber(state.pointOpacity) ?? currentState.pointOpacity,
    colorMode,
    minTrackLength: getNumber(state.minTrackLength) ?? currentState.minTrackLength,
    maxReprojectionError: getMaxReprojectionError(
      state.maxReprojectionError,
      currentState.maxReprojectionError
    ),
    thinning: getNumber(state.thinning) ?? currentState.thinning,
  };
}

export function migrateCameraPersistedState(
  persistedState: unknown,
  version: number
): Record<string, unknown> {
  const state = getMutablePersistedState(persistedState);

  if (version < 1) {
    state.showCameras = getBoolean(state.showCameras) ?? state.cameraDisplayMode !== 'off';
  }

  if (version < 2) {
    state.showSelectionHighlight = getBoolean(state.showSelectionHighlight) ?? state.selectionColorMode !== 'off';
  }

  if (state.cameraDisplayMode === 'off') {
    state.showCameras = false;
    state.cameraDisplayMode = 'frustum';
  } else if (state.cameraDisplayMode !== undefined) {
    state.cameraDisplayMode = getStringEnum(state.cameraDisplayMode, CAMERA_DISPLAY_MODES) ?? 'frustum';
  }

  if (state.selectionColorMode === 'off') {
    state.showSelectionHighlight = false;
    state.selectionColorMode = 'rainbow';
  } else if (state.selectionColorMode !== undefined) {
    state.selectionColorMode = getStringEnum(state.selectionColorMode, SELECTION_COLOR_MODES) ?? 'rainbow';
  }

  if (state.cameraScaleFactor !== undefined) {
    state.cameraScaleFactor = getStringEnum(state.cameraScaleFactor, CAMERA_SCALE_FACTORS) ?? '1';
  }
  if (state.frustumColorMode !== undefined) {
    state.frustumColorMode = getStringEnum(state.frustumColorMode, FRUSTUM_COLOR_MODES) ?? 'byCamera';
  }
  if (state.cameraMode !== undefined) {
    state.cameraMode = getStringEnum(state.cameraMode, CAMERA_MODES) ?? 'orbit';
  }
  if (state.cameraProjection !== undefined) {
    state.cameraProjection = getStringEnum(state.cameraProjection, CAMERA_PROJECTIONS) ?? 'perspective';
  }
  if (state.horizonLock !== undefined) {
    state.horizonLock = getStringEnum(state.horizonLock, HORIZON_LOCK_MODES) ?? 'off';
  }
  if (state.autoRotateMode !== undefined) {
    state.autoRotateMode = getStringEnum(state.autoRotateMode, AUTO_ROTATE_MODES) ?? 'off';
  }
  if (state.undistortionMode !== undefined) {
    state.undistortionMode = getStringEnum(state.undistortionMode, UNDISTORTION_MODES) ?? 'fullFrame';
  }

  return state;
}

export function migrateRigPersistedState(
  persistedState: unknown,
  version: number
): Record<string, unknown> {
  const state = getMutablePersistedState(persistedState);

  if (version < 1) {
    const mode = getString(state.rigDisplayMode);
    state.showRig = getBoolean(state.showRig) ?? mode !== 'off';
  }

  if (state.rigDisplayMode === 'off') {
    state.showRig = false;
    state.rigDisplayMode = 'static';
  } else if (state.rigDisplayMode !== undefined) {
    state.rigDisplayMode = getStringEnum(state.rigDisplayMode, RIG_DISPLAY_MODES) ?? 'static';
  }

  if (state.rigColorMode !== undefined) {
    state.rigColorMode = getStringEnum(state.rigColorMode, RIG_COLOR_MODES) ?? 'perFrame';
  }

  return state;
}

export function migrateUIPersistedState(
  persistedState: unknown,
  version: number,
  defaultContextMenuActions: readonly unknown[]
): Record<string, unknown> {
  const state = getMutablePersistedState(persistedState);

  if (version < 3) {
    state.contextMenuActions = defaultContextMenuActions;
  }

  if (version < 6) {
    delete state.useWasmParser;
    delete state.liteParserThresholdMB;
    delete state.memoryStrategy;
    delete state.imageLoadMode;
  }

  if (version < 7) {
    const mode = getString(state.axesDisplayMode);
    if (mode === undefined) {
      state.showAxes = getBoolean(state.showAxes) ?? false;
      state.showGrid = getBoolean(state.showGrid) ?? true;
    } else {
      state.showAxes = mode === 'axes' || mode === 'both';
      state.showGrid = mode === 'grid' || mode === 'both';
    }
    delete state.axesDisplayMode;
  }

  if (version < 8) {
    const gizmoMode = getString(state.gizmoMode);
    state.showGizmo = gizmoMode === 'local' || gizmoMode === 'global';
    delete state.gizmoMode;
  }

  if (version < 9) {
    const matchesMode = getString(state.matchesDisplayMode);
    if (getBoolean(state.showMatches) === undefined) {
      state.showMatches = matchesMode !== 'off' && matchesMode !== undefined;
    }
  }

  const matchesMode = getString(state.matchesDisplayMode);
  if (matchesMode === 'off') {
    state.showMatches = false;
    state.matchesDisplayMode = 'static';
  } else if (matchesMode !== undefined) {
    state.matchesDisplayMode = getStringEnum(matchesMode, MATCHES_DISPLAY_MODES) ?? 'static';
  }

  if (state.axesCoordinateSystem !== undefined) {
    state.axesCoordinateSystem = getStringEnum(state.axesCoordinateSystem, AXES_COORDINATE_SYSTEMS) ?? 'colmap';
  }

  if (state.axisLabelMode !== undefined) {
    state.axisLabelMode = getStringEnum(state.axisLabelMode, AXIS_LABEL_MODES) ?? 'extra';
  }

  if (version < 10) {
    const autoHideElements = state.autoHideElements;
    if (isRecord(autoHideElements) && autoHideElements.buttons === undefined) {
      autoHideElements.buttons = true;
    }
  }

  if (version < 12) {
    const autoHideElements = state.autoHideElements;
    if (isRecord(autoHideElements)) {
      autoHideElements.axes = true;
      autoHideElements.grid = true;
      autoHideElements.gizmo = true;
    }
  }

  state.galleryViewMode = getStringEnum(state.galleryViewMode, GALLERY_VIEW_MODE_SETTINGS) ?? 'auto';
  state.galleryColumns = getGalleryColumns(state.galleryColumns) ?? DEFAULT_GALLERY_COLUMNS;
  state.galleryCameraFilter = getGalleryCameraFilter(state.galleryCameraFilter) ?? 'all';
  state.gallerySortField = getStringEnum(state.gallerySortField, GALLERY_SORT_FIELDS) ?? 'name';
  state.gallerySortDirection = getStringEnum(state.gallerySortDirection, GALLERY_SORT_DIRECTIONS) ?? 'asc';
  state.galleryBorderColorMode = getStringEnum(state.galleryBorderColorMode, GALLERY_BORDER_COLOR_MODE_SETTINGS) ?? 'auto';
  state.galleryThumbnailDisplayMode = getStringEnum(state.galleryThumbnailDisplayMode, GALLERY_THUMBNAIL_DISPLAY_MODES) ?? 'image';

  return state;
}
