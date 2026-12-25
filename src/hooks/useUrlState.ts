import { useEffect, useRef, useCallback } from 'react';
import { useThree } from '@react-three/fiber';
import { useCameraStore, useImageMetricsStore, useReconstructionStore, usePointCloudStore, useUIStore,
  useTransformStore, useRigStore, restorePointDisplayWithoutSplat, type CameraState, type UIState } from '../store';
import type { CameraViewState } from '../store/types';
import type { ColmapManifest } from '../types/manifest';
import { buildShareableFieldsFromRegistry } from '../config/registry';
import type { ShareConfig } from '../utils/shareDataCodec';
import { buildShareConfigFromStoreStates, restoreNullableNumbers } from './urlStateShareConfigPolicy';
import { encodeCameraState } from '../utils/urlCameraStateCodec';
import {
  buildEmbedUrl,
  buildShareableUrl,
  getShareBaseUrl,
} from '../utils/shareUrl';
import { appLogger } from '../utils/logger';
import { getViewerStartupUrl, readHubViewerUrl } from '../utils/hubViewerLaunch';
import { findSplatSourceById, getShareActiveSplatSourceId } from '../utils/splatFileSourcePolicy';
import { SHARED_CONFIG_SECTIONS, sanitizeShareConfig, type PublishedViewerState } from '../config/publishedViewerState';
import { decodeShareData } from '../utils/shareDataCodec';
import { getSplatAutoLoadDecision } from '../splat/loadingPolicy';
import { detectTouchDevice } from './useIsTouchDevice';
import { createIdentityEuler } from '../utils/sim3dTransforms';
import { getControlsViewState } from './urlStateControlsPolicy';
import {
  decodeCameraStateFromHash,
  getNextCameraHashUpdate,
  URL_UPDATE_DEBOUNCE_MS,
} from './urlStateHashPolicy';

export { decodeShareData } from '../utils/shareDataCodec';
export { decodeCameraStateFromHash as decodeCameraState } from './urlStateHashPolicy';
export { copyToClipboard, copyWithFeedback } from '../utils/clipboard';
export { generateIframeHtml } from '../utils/shareUrl';
export { getControlsViewState } from './urlStateControlsPolicy';
export type { DecodedShareData, ShareConfig } from '../utils/shareDataCodec';

/**
 * Shareable fields are auto-derived from the config registry.
 * Fields with `persist: true` in the registry are automatically included in URL sharing.
 * To add a new shareable field, add it to the corresponding registry definition file
 * in src/config/registry/definitions/ with `persist: true`.
 */
const SHAREABLE_FIELDS = buildShareableFieldsFromRegistry();

/**
 * Collect current shareable config from all stores.
 * Uses explicit field lists to ensure only visual state is shared.
 */
export function collectShareConfig(): ShareConfig {
  const transformStore = useTransformStore.getState();
  const config = buildShareConfigFromStoreStates(
    {
      pointCloud: usePointCloudStore.getState(),
      ui: useUIStore.getState(),
      camera: useCameraStore.getState(),
      rig: useRigStore.getState(),
      transform: transformStore.transform,
      splatTransform: transformStore.splatTransform,
    },
    SHAREABLE_FIELDS
  );
  const { loadedFiles, splatNoneChosen } = useReconstructionStore.getState();
  const activeSplatSourceId = getShareActiveSplatSourceId(loadedFiles, splatNoneChosen);
  if (activeSplatSourceId !== null) {
    config.splat = { ...config.splat, activeSourceId: activeSplatSourceId };
  }
  return config;
}

/** Settings carried by the viewer URL itself, which take precedence over a dataset's saved state. */
export interface SharedViewerOverrides { config?: ShareConfig; viewState?: CameraViewState | null }

/** Query parameter that names the splat a viewer link opens with, e.g. `?url=…&splat=surface.ply`. */
export const SPLAT_QUERY_PARAM = 'splat';
/** `?splat=none` opens the COLMAP scene without a splat. */
export const SPLAT_QUERY_NONE = 'none';
const SPLAT_QUERY_MAX_LENGTH = 1024;

/**
 * The splat source a viewer link's `splat` query parameter selects: a path relative to the loaded
 * dataset (matched like a shared `activeSourceId`), '' for `none`, or undefined when absent or unusable.
 */
export function readSplatQueryParam(search: string): string | undefined {
  const value = new URLSearchParams(search).get(SPLAT_QUERY_PARAM)?.trim();
  if (!value || value.length > SPLAT_QUERY_MAX_LENGTH) return undefined;
  return value.toLowerCase() === SPLAT_QUERY_NONE ? '' : value;
}

/**
 * Settings the viewer URL carries: its `#d=`/camera fragment, plus the `splat` query parameter. A
 * fragment's own splat choice wins, since a share link records the sharer's latest pick.
 */
export async function decodeSharedViewerOverrides(hash: string, search = ''): Promise<SharedViewerOverrides | null> {
  const shared = await decodeShareData(hash);
  const viewState = shared?.viewState ?? await decodeCameraStateFromHash(hash);
  let config = shared?.config ?? undefined;
  const querySplat = readSplatQueryParam(search);
  if (querySplat !== undefined && config?.splat?.activeSourceId === undefined) {
    config = { ...config, splat: { ...config?.splat, activeSourceId: querySplat } };
  }
  return config || viewState ? { config, viewState } : null;
}

/**
 * Restore the splat choice a finished load resolved: None, a listed splat with its bytes, or a
 * lazy remote one. Desktop fetches it at any size; constrained touch devices keep the download prompt.
 */
async function activateSavedSplat(sourceId: string, assertCurrent: () => void): Promise<void> {
  if (sourceId === '') {
    await useReconstructionStore.getState().selectSplatSource('', { restore: true });
    assertCurrent();
    return;
  }
  const source = findSplatSourceById(useReconstructionStore.getState().loadedFiles, sourceId);
  const touch = detectTouchDevice();
  if (!source || (!source.url && !source.file)) return;
  if (!source.file && touch && !getSplatAutoLoadDecision([{ path: source.path, size: source.size ?? 0 }], { isTouchDevice: touch }).autoLoad) return;
  await useReconstructionStore.getState().selectSplatSource(source.id, { restore: true });
  assertCurrent();
}

/**
 * Settings the trackball reads while it places, levels or animates the restored view. Applied after
 * the fly-to, a horizon lock change resets the view to the default one, a U toggle with a selected
 * panorama flies to it, and the camera type, field of view, auto-orbit and world up change under it.
 * The selection lands with U: a U toggle flies to the panorama selected in that same update.
 */
const VIEW_NAVIGATION_FIELDS: { readonly camera: readonly (keyof CameraState)[]; readonly ui: readonly (keyof UIState)[] } = {
  camera: ['cameraMode', 'cameraProjection', 'cameraFov', 'horizonLock', 'flyTransitionDuration',
    'autoRotateMode', 'autoRotateSpeed', 'undistortionEnabled', 'selectedImageId'],
  ui: ['axesCoordinateSystem'],
};

/** The fields of a config section that are (keep) or are not (!keep) among `keys`; undefined when none. */
function pickSectionFields(values: Record<string, unknown> | undefined, keys: readonly string[],
  keep: boolean): Record<string, unknown> | undefined {
  const picked = Object.entries(values ?? {}).filter(([key]) => keys.includes(key) === keep);
  return picked.length ? Object.fromEntries(picked) : undefined;
}

/** The splat a finished load restores: the viewer URL's choice, then the saved one, then the automatic pick. */
export function resolveRestoredSplatSourceId(saved: PublishedViewerState | null, shared: SharedViewerOverrides | null,
  autoSplatSourceId?: string): string | undefined {
  return shared?.config?.splat?.activeSourceId ?? saved?.config.splat?.activeSourceId ?? autoSplatSourceId;
}

/**
 * The one place a finished load restores viewer settings: the dataset's saved state first, then the
 * viewer URL's shared settings on top. Without saved state only the URL config applies; useUrlState
 * restores a URL camera itself.
 */
export async function applySavedViewerState(saved: PublishedViewerState | null, shared: SharedViewerOverrides | null,
  assertCurrent: () => void = () => undefined,
  initialSplatSelectionRevision = useReconstructionStore.getState().splatSelectionRevision,
  autoSplatSourceId?: string): Promise<void> {
  const canRestoreSplatSelection = () => useReconstructionStore.getState().splatSelectionRevision === initialSplatSelectionRevision;
  const restorationConfig = (config: ShareConfig): ShareConfig => {
    const restored: ShareConfig = {
      ...config,
      // Alignment, navigation and the selection went with the view; reapplied, they would undo a change
      // made during the download, and an alignment applied to the data then would be applied twice.
      camera: pickSectionFields(config.camera, VIEW_NAVIGATION_FIELDS.camera, false),
      ui: pickSectionFields(config.ui, VIEW_NAVIGATION_FIELDS.ui, false),
    };
    delete restored.transform;
    if (config.splat) {
      // Apply the effective selection once, after merging saved and URL choices.
      restored.splat = { ...config.splat };
      delete restored.splat.activeSourceId;
      delete restored.splat.transform;
    }
    return restored;
  };
  // Alignment, navigation and view must survive a cancelled splat download, and navigation must be in
  // place before the fly-to. Display waits for the splat: splat-tuned point styling on a scene left
  // without one can hide the points.
  const viewConfig = (config: ShareConfig): ShareConfig => ({
    ...(config.transform ? { transform: config.transform } : {}),
    ...(config.splat?.transform ? { splat: { transform: config.splat.transform } } : {}),
    camera: pickSectionFields(config.camera, VIEW_NAVIGATION_FIELDS.camera, true),
    ui: pickSectionFields(config.ui, VIEW_NAVIGATION_FIELDS.ui, true),
  });
  const sourceId = resolveRestoredSplatSourceId(saved, shared, autoSplatSourceId);
  assertCurrent();
  if (saved) applyShareConfig(viewConfig(saved.config));
  if (shared?.config) applyShareConfig(viewConfig(shared.config));
  const view = saved ? shared?.viewState ?? saved.viewState : null;
  if (view) useCameraStore.getState().flyToState(view);
  if (sourceId !== undefined && canRestoreSplatSelection()) await activateSavedSplat(sourceId, assertCurrent);
  // A choice made before or during activation wins over both saved and URL source selections.
  if (saved) applyShareConfig(restorationConfig(saved.config));
  if (shared?.config) applyShareConfig(restorationConfig(shared.config));
  // Display saved for a splat would hide the points of a scene that ended up without one.
  if (!useReconstructionStore.getState().loadedFiles?.splatFile) restorePointDisplayWithoutSplat();
  if (sourceId !== undefined && canRestoreSplatSelection()
    && (sourceId === '' || useReconstructionStore.getState().loadedFiles?.splatFile)) {
    useReconstructionStore.getState().setShowSplatPicker(false);
  }
}

/**
 * Apply share config to all stores.
 * Automatically applies all fields using setState.
 */
export function applyShareConfig(input: ShareConfig): void {
  const config = sanitizeShareConfig(input);
  for (const key of SHARED_CONFIG_SECTIONS) {
    const values = config[key];
    if (values) config[key] = restoreNullableNumbers(values);
  }
  if (config.splat?.activeSourceId !== undefined) {
    if (config.splat.activeSourceId === '') {
      void useReconstructionStore.getState().selectSplatSource('', { restore: true });
      useReconstructionStore.getState().setShowSplatPicker(false);
    } else useReconstructionStore.getState().setRequestedSplatSourceId(config.splat.activeSourceId);
    useImageMetricsStore.getState().clearSplatPsnr();
  }
  // Activating a file can reset its alignment; restore saved transforms afterwards.
  if (config.splat?.transform) {
    useTransformStore.getState().setSplatTransform(config.splat.transform);
    useTransformStore.getState().setTransform(config.transform ?? createIdentityEuler());
  }

  // Point cloud store
  if (config.pointCloud) {
    usePointCloudStore.getState().applyPersistedPatch(config.pointCloud);
  }

  // UI store
  if (config.ui) {
    useUIStore.getState().applyPersistedPatch(config.ui);
  }

  // Camera store
  if (config.camera) {
    useCameraStore.getState().applyPersistedPatch(config.camera);
  }

  // Rig store
  if (config.rig) {
    useRigStore.getState().applyPersistedPatch(config.rig);
  }

  // Transform store
  if (config.transform) {
    useTransformStore.getState().setTransform(config.transform);
  }
}

/**
 * Hook for bidirectional sync between camera state and URL hash.
 * - Restores camera state from URL hash on mount
 * - Updates URL hash when camera moves (debounced)
 * - Handles browser back/forward navigation
 */
export function useUrlState() {
  const { controls } = useThree();
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const flyToState = useCameraStore((s) => s.flyToState);

  // Track whether we've applied initial state from URL
  const hasAppliedInitialState = useRef(false);
  const updateTimeoutRef = useRef<number | null>(null);
  const lastEncodedState = useRef<string>('');

  /**
   * Update URL hash with current camera state (debounced)
   */
  const updateUrlHash = useCallback(() => {
    if (updateTimeoutRef.current !== null) {
      window.clearTimeout(updateTimeoutRef.current);
    }

    updateTimeoutRef.current = window.setTimeout(() => {
      const viewState = getControlsViewState(controls);
      if (!viewState) return;

      const encoded = encodeCameraState(viewState);
      const hashUpdate = getNextCameraHashUpdate({
        href: window.location.href,
        encodedState: encoded,
        lastEncodedState: lastEncodedState.current,
      });
      if (!hashUpdate) return;

      lastEncodedState.current = hashUpdate.encodedState;
      window.history.replaceState(null, '', hashUpdate.url);
    }, URL_UPDATE_DEBOUNCE_MS);
  }, [controls]);

  /**
   * Restore camera state from URL hash
   */
  const restoreFromHash = useCallback(async () => {
    const hash = getViewerStartupUrl().hash;
    if (!hash) return false;

    const state = await decodeCameraStateFromHash(hash);
    if (!state) return false;

    flyToState(state);
    lastEncodedState.current = encodeCameraState(state);
    return true;
  }, [flyToState]);

  // Apply initial state from URL when reconstruction loads
  useEffect(() => {
    if (!reconstruction || hasAppliedInitialState.current) return;

    restoreFromHash().then((applied) => {
      hasAppliedInitialState.current = true;
      if (applied) {
        appLogger.info('[URL State] Restored camera state from URL hash');
      }
    });
  }, [reconstruction, restoreFromHash]);

  // Handle browser back/forward (popstate)
  useEffect(() => {
    const handlePopState = async () => {
      const state = await decodeCameraStateFromHash(getViewerStartupUrl().hash);
      if (state) {
        flyToState(state);
        lastEncodedState.current = encodeCameraState(state);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [flyToState]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (updateTimeoutRef.current !== null) {
        window.clearTimeout(updateTimeoutRef.current);
      }
    };
  }, []);

  return {
    updateUrlHash,
    restoreFromHash,
  };
}

/**
 * Generate a shareable URL with current manifest URL (or inline manifest) and camera state
 * Uses combined format (d=...) when manifest URL or inline manifest is present
 * @param manifestUrlOrManifest - Manifest URL string, ColmapManifest object for inline embedding, or null
 */
// Declare global version constant injected by Vite
declare const __APP_VERSION__: string;

export function generateShareableUrl(
  manifestUrlOrManifest: string | ColmapManifest | null,
  viewState: CameraViewState | null,
  config?: ShareConfig | null,
  useShortAddress = true,
): string {
  const shareConfig = manifestUrlOrManifest && config === undefined ? collectShareConfig() : config;
  const launch = readHubViewerUrl();
  const sourceInBaseUrl = Boolean(useShortAddress && launch && typeof manifestUrlOrManifest === 'string'
    && manifestUrlOrManifest === launch.searchParams.get('url'));
  const location = launch && !sourceInBaseUrl
    ? new URL(import.meta.env.BASE_URL, window.location.origin) : window.location;
  return buildShareableUrl({
    baseUrl: getShareBaseUrl(location, __APP_VERSION__),
    sourceInBaseUrl,
    manifestUrlOrManifest,
    viewState,
    config: shareConfig,
  });
}

/**
 * Generate an embed-friendly URL with ?embed=1 query parameter.
 * The embed parameter is placed before the hash to allow detection on page load.
 * @param manifestUrlOrManifest - Manifest URL string, ColmapManifest object for inline embedding, or null
 */
export function generateEmbedUrl(
  manifestUrlOrManifest: string | ColmapManifest | null,
  viewState: CameraViewState | null,
  config?: ShareConfig | null
): string {
  // Short-link routes reject cross-site subresources; embeds use the ordinary viewer document.
  const shareableUrl = generateShareableUrl(manifestUrlOrManifest, viewState, config, false);
  return buildEmbedUrl(shareableUrl);
}
