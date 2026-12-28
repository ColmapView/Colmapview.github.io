import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { STORAGE_KEYS } from '../core/migration';
import { migrateUIPersistedState } from '../core/persistedStoreMigrations';
import type { MatchesDisplayMode, AxesCoordinateSystem, AxisLabelMode } from '../core/types';
import {
  DEFAULT_GALLERY_COLUMNS,
  type GalleryBorderColorModeSetting,
  type GallerySortDirection,
  type GallerySortField,
  type GalleryThumbnailDisplayMode,
  type GalleryViewModeSetting,
} from '../../types/gallery';

export type ViewDirection = 'reset' | 'x' | 'y' | 'z' | '-x' | '-y' | '-z';

export type AutoHideElement = 'axes' | 'grid' | 'gizmo' | 'points' | 'cameras' | 'matches' | 'rigs' | 'buttons';

// Context menu action types
export type ContextMenuAction =
  // View
  | 'resetView'
  | 'viewPosX'
  | 'viewPosY'
  | 'viewPosZ'
  | 'toggleFullscreen'
  | 'toggleProjection'
  | 'toggleCameraMode'
  | 'toggleHorizonLock'
  | 'cycleAutoRotate'
  // Display
  | 'toggleBackground'
  | 'toggleAxes'
  | 'toggleGallery'
  | 'cycleAxisLabels'
  | 'cycleCoordinateSystem'
  | 'cycleFrustumColor'
  // Points
  | 'cyclePointColor'
  | 'pointSizeUp'
  | 'pointSizeDown'
  | 'togglePointFiltering'
  // Cameras
  | 'cycleCameraDisplay'
  | 'cycleMatchesDisplay'
  | 'cycleSelectionColor'
  | 'deselectAll'
  | 'toggleImagePlanes'
  | 'toggleUndistort'
  // Transform
  | 'toggleGizmo'
  | 'centerAtOrigin'
  | 'onePointOrigin'
  | 'twoPointScale'
  | 'threePointAlign'
  | 'resetTransform'
  | 'applyTransform'
  | 'reloadData'
  // Export
  | 'takeScreenshot'
  | 'exportPLY'
  | 'exportConfig'
  // Tools
  | 'openDeletion'
  | 'openFloorDetection'
  | 'openCameraConversion'
  // Navigation
  | 'togglePointerLock'
  | 'flySpeedUp'
  | 'flySpeedDown'
  // Menu
  | 'editMenu';

// Default context menu actions
export const DEFAULT_CONTEXT_MENU_ACTIONS: ContextMenuAction[] = [
  'resetView',
  'cycleAutoRotate',
  'toggleBackground',
  'toggleAxes',
  'toggleGizmo',
  'onePointOrigin',
  'twoPointScale',
  'threePointAlign',
  'takeScreenshot',
];

// Touch UI visibility state (centralized control for all touch UI elements)
export interface TouchUIVisibility {
  statusBar: boolean;      // TouchStatusBar visibility
  galleryFAB: boolean;     // Gallery floating action button
  galleryDrawer: boolean;  // Gallery slide-out drawer
  modalControls: boolean;  // Modal bottom controls (toggles, match controls, navigation)
}

export interface UIState {
  // Modal
  imageDetailId: number | null;
  showPoints2D: boolean;
  showPoints3D: boolean;
  showMatchesInModal: boolean;
  matchedImageId: number | null;

  // Match visualization
  showMatches: boolean;
  matchesDisplayMode: MatchesDisplayMode;
  matchesOpacity: number;
  matchesColor: string;
  matchesLineWidth: number;

  // Mask overlay
  showMaskOverlay: boolean;
  maskOpacity: number;

  // Scene display
  showAxes: boolean;
  showGrid: boolean;
  axesCoordinateSystem: AxesCoordinateSystem;
  axesScale: number;
  gridScale: number;
  axisLabelMode: AxisLabelMode;
  backgroundColor: string;
  showGizmo: boolean;

  // Idle auto-hide (0 = disabled)
  idleHideTimeout: number;
  autoHideElements: Record<AutoHideElement, boolean>;
  isIdle: boolean;
  keyboardShortcutsEnabled: boolean;

  // Layout
  galleryCollapsed: boolean;
  galleryViewMode: GalleryViewModeSetting;
  galleryColumns: number;
  galleryCameraFilter: string;
  gallerySortField: GallerySortField;
  gallerySortDirection: GallerySortDirection;
  galleryBorderColorMode: GalleryBorderColorModeSetting;
  galleryThumbnailDisplayMode: GalleryThumbnailDisplayMode;

  // Touch UI visibility (not persisted - transient UI state)
  touchUI: TouchUIVisibility;

  // Embed mode (hides gallery panel and button, set from URL parameter)
  embedMode: boolean;

  // Touch mode (optimized UI for touch devices)
  // Not persisted - auto-detected each session or set via URL parameter
  touchMode: boolean;
  touchModeSource: 'url' | 'auto';

  // Tool modals (transient, not persisted)
  showDeletionModal: boolean;
  showFloorModal: boolean;
  showConversionModal: boolean;
  showAutoHideEditor: boolean;
  // Keyboard-shortcuts / About panel. Store-owned (not HotkeyHelpModal-local)
  // because widely separated trees open it: the desktop status bar's
  // Shortcuts entry and the touch status bar's Help entry. Transient — never
  // persisted.
  showHotkeyHelp: boolean;
  hotkeyHelpInitialTab: 'essentials' | 'about';

  // Context menu (persisted config + transient state)
  contextMenuActions: ContextMenuAction[];
  contextMenuPosition: { x: number; y: number } | null;
  showContextMenuEditor: boolean;

  // Transient
  viewResetTrigger: number;
  viewDirection: ViewDirection | null;
  viewTrigger: number;

  // Performance monitoring (not persisted)
  fps: number;

  // Actions
  openImageDetail: (id: number) => void;
  closeImageDetail: () => void;
  setShowPoints2D: (show: boolean) => void;
  setShowPoints3D: (show: boolean) => void;
  setShowMatchesInModal: (show: boolean) => void;
  setMatchedImageId: (id: number | null) => void;
  setShowMatches: (show: boolean) => void;
  toggleMatches: () => void;
  setMatchesDisplayMode: (mode: MatchesDisplayMode) => void;
  setMatchesOpacity: (opacity: number) => void;
  setMatchesColor: (color: string) => void;
  setMatchesLineWidth: (lineWidth: number) => void;
  setShowMaskOverlay: (show: boolean) => void;
  setMaskOpacity: (opacity: number) => void;
  setShowAxes: (show: boolean) => void;
  setShowGrid: (show: boolean) => void;
  toggleAxes: () => void;
  toggleGrid: () => void;
  setAxesCoordinateSystem: (system: AxesCoordinateSystem) => void;
  setAxesScale: (scale: number) => void;
  setGridScale: (scale: number) => void;
  setAxisLabelMode: (mode: AxisLabelMode) => void;
  setBackgroundColor: (color: string) => void;
  setShowGizmo: (show: boolean) => void;
  toggleGizmo: () => void;
  setIdleHideTimeout: (timeout: number) => void;
  setAutoHideElement: (element: AutoHideElement, enabled: boolean) => void;
  setIsIdle: (idle: boolean) => void;
  setKeyboardShortcutsEnabled: (enabled: boolean) => void;
  resetView: () => void;
  setView: (direction: ViewDirection) => void;
  setGalleryCollapsed: (collapsed: boolean) => void;
  toggleGalleryCollapsed: () => void;
  setGalleryViewMode: (viewMode: GalleryViewModeSetting) => void;
  setGalleryColumns: (columns: number) => void;
  setGalleryCameraFilter: (cameraFilter: string) => void;
  setGallerySortField: (sortField: GallerySortField) => void;
  setGallerySortDirection: (sortDirection: GallerySortDirection) => void;
  setGalleryBorderColorMode: (borderColorMode: GalleryBorderColorModeSetting) => void;
  setGalleryThumbnailDisplayMode: (thumbnailDisplayMode: GalleryThumbnailDisplayMode) => void;
  setTouchUIVisible: (element: keyof TouchUIVisibility, visible: boolean) => void;
  toggleTouchUI: (element: keyof TouchUIVisibility) => void;
  setTouchUI: (visibility: Partial<TouchUIVisibility>) => void;
  setEmbedMode: (embed: boolean) => void;
  setTouchMode: (enabled: boolean, source?: 'url' | 'auto') => void;

  // Tool modal actions
  setShowDeletionModal: (show: boolean) => void;
  setShowFloorModal: (show: boolean) => void;
  setShowConversionModal: (show: boolean) => void;
  setShowAutoHideEditor: (show: boolean) => void;
  setShowHotkeyHelp: (show: boolean, initialTab?: 'essentials' | 'about') => void;
  toggleHotkeyHelp: () => void;

  // Context menu actions
  openContextMenu: (x: number, y: number) => void;
  closeContextMenu: () => void;
  setContextMenuActions: (actions: ContextMenuAction[]) => void;
  addContextMenuAction: (action: ContextMenuAction) => void;
  removeContextMenuAction: (action: ContextMenuAction) => void;
  openContextMenuEditor: () => void;
  closeContextMenuEditor: () => void;

  // Performance monitoring
  setFps: (fps: number) => void;
  applyPersistedPatch: (patch: Partial<Pick<UIState,
    | 'showPoints2D' | 'showPoints3D' | 'showMatches' | 'matchesDisplayMode'
    | 'matchesOpacity' | 'matchesColor' | 'matchesLineWidth'
    | 'showMaskOverlay' | 'maskOpacity'
    | 'showAxes' | 'showGrid' | 'axesCoordinateSystem' | 'axesScale' | 'gridScale'
    | 'axisLabelMode' | 'backgroundColor' | 'showGizmo'
    | 'idleHideTimeout' | 'autoHideElements'
    | 'galleryCollapsed' | 'galleryViewMode' | 'galleryColumns'
    | 'galleryCameraFilter' | 'gallerySortField' | 'gallerySortDirection'
    | 'galleryBorderColorMode' | 'galleryThumbnailDisplayMode'
    | 'contextMenuActions'
  >>) => void;

}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      imageDetailId: null,
      showPoints2D: false,
      showPoints3D: false,
      showMatchesInModal: false,
      matchedImageId: null,
      showMatches: false,
      matchesDisplayMode: 'static',
      matchesOpacity: 0.7,
      matchesColor: '#ff00ff',
      matchesLineWidth: 1,
      showMaskOverlay: false,
      maskOpacity: 0.7,
      // Axes default off, grid on: a fresh load shows only the grid (see the matching
      // registry default in config/registry/definitions/ui.ts and the persisted-store
      // migration fallback in persistedStoreMigrations.ts).
      showAxes: false,
      showGrid: true,
      axesCoordinateSystem: 'colmap',
      axesScale: 1,
      gridScale: 1,
      axisLabelMode: 'extra',
      // Viewport default is the ds surface tone (--bg-secondary), so the canvas reads as
      // one piece with the chrome instead of a white hole. PERSISTED key: profiles saved
      // before this change keep their stored value (usually white) on purpose — only fresh
      // sessions get the dark canvas. Keep in sync with the registry default in
      // config/registry/definitions/ui.ts.
      backgroundColor: '#161616',
      showGizmo: false,
      idleHideTimeout: 3,
      autoHideElements: { axes: true, grid: true, gizmo: true, points: false, cameras: false, matches: false, rigs: false, buttons: true },
      isIdle: false,
      keyboardShortcutsEnabled: true,
      galleryCollapsed: false,
      galleryViewMode: 'auto',
      galleryColumns: DEFAULT_GALLERY_COLUMNS,
      galleryCameraFilter: 'all',
      gallerySortField: 'name',
      gallerySortDirection: 'asc',
      galleryBorderColorMode: 'auto',
      galleryThumbnailDisplayMode: 'image',
      touchUI: {
        statusBar: true,
        galleryFAB: true,
        galleryDrawer: false,
        modalControls: true,
      },
      embedMode: false,
      touchMode: false,
      touchModeSource: 'auto',
      showDeletionModal: false,
      showFloorModal: false,
      showConversionModal: false,
      showAutoHideEditor: false,
      showHotkeyHelp: false,
      hotkeyHelpInitialTab: 'essentials',
      contextMenuActions: DEFAULT_CONTEXT_MENU_ACTIONS,
      contextMenuPosition: null,
      showContextMenuEditor: false,
      viewResetTrigger: 0,
      viewDirection: null,
      viewTrigger: 0,
      fps: 0,

      openImageDetail: (imageDetailId) => set({ imageDetailId, matchedImageId: null }),
      closeImageDetail: () => set({ imageDetailId: null, matchedImageId: null }),
      setShowPoints2D: (showPoints2D) => set({ showPoints2D }),
      setShowPoints3D: (showPoints3D) => set({ showPoints3D }),
      setShowMatchesInModal: (showMatchesInModal) => set({ showMatchesInModal, matchedImageId: null }),
      setMatchedImageId: (matchedImageId) => set({ matchedImageId }),
      setShowMatches: (showMatches) => set({ showMatches }),
      toggleMatches: () => set((state) => ({ showMatches: !state.showMatches })),
      setMatchesDisplayMode: (matchesDisplayMode) => set({ matchesDisplayMode }),
      setMatchesOpacity: (matchesOpacity) => set({ matchesOpacity }),
      setMatchesColor: (matchesColor) => set({ matchesColor }),
      setMatchesLineWidth: (matchesLineWidth) => set({ matchesLineWidth }),
      setShowMaskOverlay: (showMaskOverlay) => set({ showMaskOverlay }),
      setMaskOpacity: (maskOpacity) => set({ maskOpacity }),
      setShowAxes: (showAxes) => set({ showAxes }),
      setShowGrid: (showGrid) => set({ showGrid }),
      toggleAxes: () => set((state) => ({ showAxes: !state.showAxes })),
      toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),
      setAxesCoordinateSystem: (axesCoordinateSystem) => set({ axesCoordinateSystem }),
      setAxesScale: (axesScale) => set({ axesScale }),
      setGridScale: (gridScale) => set({ gridScale }),
      setAxisLabelMode: (axisLabelMode) => set({ axisLabelMode }),
      setBackgroundColor: (backgroundColor) => set({ backgroundColor }),
      setShowGizmo: (showGizmo) => set({ showGizmo }),
      toggleGizmo: () => set((state) => ({ showGizmo: !state.showGizmo })),
      setIdleHideTimeout: (idleHideTimeout) => set({ idleHideTimeout }),
      setAutoHideElement: (element, enabled) => set((state) => ({
        autoHideElements: { ...state.autoHideElements, [element]: enabled },
      })),
      setIsIdle: (isIdle) => set((state) => state.isIdle === isIdle ? state : { isIdle }),
      setKeyboardShortcutsEnabled: (keyboardShortcutsEnabled) => set({ keyboardShortcutsEnabled }),
      resetView: () => set((state) => ({ viewResetTrigger: state.viewResetTrigger + 1 })),
      setView: (direction) => set((state) => ({
        viewDirection: direction,
        viewTrigger: state.viewTrigger + 1,
      })),
      setGalleryCollapsed: (galleryCollapsed) => set({ galleryCollapsed }),
      toggleGalleryCollapsed: () => set((state) => ({ galleryCollapsed: !state.galleryCollapsed })),
      setGalleryViewMode: (galleryViewMode) => set({ galleryViewMode }),
      setGalleryColumns: (galleryColumns) => set({ galleryColumns }),
      setGalleryCameraFilter: (galleryCameraFilter) => set({ galleryCameraFilter }),
      setGallerySortField: (gallerySortField) => set({ gallerySortField }),
      setGallerySortDirection: (gallerySortDirection) => set({ gallerySortDirection }),
      setGalleryBorderColorMode: (galleryBorderColorMode) => set({ galleryBorderColorMode }),
      setGalleryThumbnailDisplayMode: (galleryThumbnailDisplayMode) => set({ galleryThumbnailDisplayMode }),
      setTouchUIVisible: (element, visible) => set((state) => ({
        touchUI: { ...state.touchUI, [element]: visible },
      })),
      toggleTouchUI: (element) => set((state) => ({
        touchUI: { ...state.touchUI, [element]: !state.touchUI[element] },
      })),
      setTouchUI: (visibility) => set((state) => ({
        touchUI: { ...state.touchUI, ...visibility },
      })),
      setEmbedMode: (embedMode) => set({ embedMode }),
      setTouchMode: (touchMode, source = 'auto') => set({ touchMode, touchModeSource: source }),

      // Tool modal actions
      setShowDeletionModal: (show) => set({ showDeletionModal: show }),
      setShowFloorModal: (show) => set({ showFloorModal: show }),
      setShowConversionModal: (show) => set({ showConversionModal: show }),
      setShowAutoHideEditor: (show) => set({ showAutoHideEditor: show }),
      setShowHotkeyHelp: (show, initialTab = 'essentials') => set({ showHotkeyHelp: show, hotkeyHelpInitialTab: initialTab }),
      toggleHotkeyHelp: () => set((state) => ({ showHotkeyHelp: !state.showHotkeyHelp, hotkeyHelpInitialTab: 'essentials' })),

      // Context menu actions
      openContextMenu: (x, y) => set({ contextMenuPosition: { x, y } }),
      closeContextMenu: () => set((state) => (state.contextMenuPosition === null ? state : { contextMenuPosition: null })),
      setContextMenuActions: (contextMenuActions) => set({ contextMenuActions }),
      addContextMenuAction: (action) => set((state) => ({
        contextMenuActions: state.contextMenuActions.includes(action)
          ? state.contextMenuActions
          : [...state.contextMenuActions, action],
      })),
      removeContextMenuAction: (action) => set((state) => ({
        contextMenuActions: state.contextMenuActions.filter((a) => a !== action),
      })),
      openContextMenuEditor: () => set({ showContextMenuEditor: true }),
      closeContextMenuEditor: () => set({ showContextMenuEditor: false }),

      // Performance monitoring
      setFps: (fps) => set({ fps }),
      applyPersistedPatch: (patch) => set(patch),

    }),
    {
      name: STORAGE_KEYS.ui,
      version: 13,
      migrate: (persistedState, version) =>
        migrateUIPersistedState(persistedState, version, DEFAULT_CONTEXT_MENU_ACTIONS),
      partialize: (state) => ({
        showPoints2D: state.showPoints2D,
        showPoints3D: state.showPoints3D,
        showMatches: state.showMatches,
        matchesDisplayMode: state.matchesDisplayMode,
        matchesOpacity: state.matchesOpacity,
        matchesColor: state.matchesColor,
        matchesLineWidth: state.matchesLineWidth,
        showMaskOverlay: state.showMaskOverlay,
        maskOpacity: state.maskOpacity,
        showAxes: state.showAxes,
        showGrid: state.showGrid,
        axesCoordinateSystem: state.axesCoordinateSystem,
        axesScale: state.axesScale,
        gridScale: state.gridScale,
        axisLabelMode: state.axisLabelMode,
        backgroundColor: state.backgroundColor,
        showGizmo: state.showGizmo,
        idleHideTimeout: state.idleHideTimeout,
        autoHideElements: state.autoHideElements,
        keyboardShortcutsEnabled: state.keyboardShortcutsEnabled,
        galleryCollapsed: state.galleryCollapsed,
        galleryViewMode: state.galleryViewMode,
        galleryColumns: state.galleryColumns,
        galleryCameraFilter: state.galleryCameraFilter,
        gallerySortField: state.gallerySortField,
        gallerySortDirection: state.gallerySortDirection,
        galleryBorderColorMode: state.galleryBorderColorMode,
        galleryThumbnailDisplayMode: state.galleryThumbnailDisplayMode,
        contextMenuActions: state.contextMenuActions,
      }),
    }
  )
);
