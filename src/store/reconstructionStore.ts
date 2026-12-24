import { create, type StoreApi } from 'zustand';
import type { Reconstruction, LoadedFiles, SplatFileSource } from '../types/colmap';
import type { ReconstructionSource } from '../wasm/reconstructionService';
import { isReconstructionSnapshot } from '../wasm/reconstructionService';
import { cancelPendingReconstructionLoad, hasReconstructionSceneCommitted, isReconstructionLoadPending } from '../wasm/reconstructionLoadLifecycle';
import { clearActiveZipArchive } from '../utils/zipArchiveState';
import type { UrlLoadProgress, UrlLoadError, ColmapManifest } from '../types/manifest';
import type { PublishedViewerState } from '../utils/publishedViewerState';
import { useUIStore } from './stores/uiStore';
import {
  usePointCloudStore,
  POINT_CLOUD_DEFAULT_SIZE,
  POINT_CLOUD_DEFAULT_OPACITY,
} from './stores/pointCloudStore';
import { useSplatBackendStore } from './stores/splatBackendStore';
import { useImageMetricsStore } from './stores/imageMetricsStore';
import { shouldPageSplat } from '../splat/pagedSplat';
import { useTransformStore } from './stores/transformStore';
import { useDeletionStore } from './stores/deletionStore';
import { useCameraStore } from './stores/cameraStore';
import { usePointPickingStore } from './stores/pointPickingStore';
import { useFloorPlaneStore } from './stores/floorPlaneStore';
import { getAutoCameraScale } from '../utils/cameraAutoScale';
import { getModelPointCount } from '../utils/modelPointCount';
import { getImageWorldPosition } from '../utils/colmapTransforms';
import { getDefaultBackgroundColorForSplatLoad } from './splatBackgroundPolicy';
import { withTrainedSplat } from './trainedSplat';
import type { SceneVfs, SourceProvenance, VfsPath } from '../vfs/types';
import type { SfmCommitResult } from '../sfm/types';
import {
  invalidateSfmSessionExtendability,
  markMediaDeleted,
  markMediaRegistration,
  pruneDeletedFromSfmSession,
  setMediaEffectiveCopy,
  type Derived3DLayer,
  type MediaLayer,
  type SfmSessionLayer,
  type SparseLayer,
} from './sceneLayers';
import {
  applyActiveSplatFile,
  clearActiveSplatFile,
  findSplatSourceById,
  getActiveSplatSource,
  getActiveSplatSourceId,
  getLoadedFilesWithActiveSplatSource,
  loadedFilesHaveSplatData,
  mergeRemoteSplatCatalog as mergeRemoteSplatCatalogIntoLoadedFiles,
} from '../utils/splatFileSourcePolicy';
import { isSplatColorMode } from './types';
import { getSplatRendererRequirement } from '../utils/splatFilePolicy';
import { fetchRemoteSplatFile } from '../utils/urlUtils';
import { releaseUninstalledSceneFile, syncSceneFiles } from '../utils/sceneFiles';
import { classifyPagedSplat } from '../splat/pagedSplat';
import { getSplatDownloadProgress, isSplatLoadingProgressForFile } from '../utils/splatLoadingProgressPolicy';
import { dismissDatasetTimeoutWarnings } from '../hooks/datasetTimeoutWarnings';
import { updateObservationIntegrityNotification } from './observationIntegrityNotification';
import { clearHubViewerLaunch, readHubViewerUrl } from '../utils/hubViewerLaunch';

const SPLAT_POINT_CLOUD_DEFAULT_SIZE = 1;
const SPLAT_POINT_CLOUD_DEFAULT_OPACITY = 0.2;

/** Effective baked-copy update applied to a MediaEntry when SfM commits. Alias for SfmBakedCopyInfo. */
export type MediaEffectiveCopyUpdate = import('../sfm/types').SfmBakedCopyInfo;

const trainedSplatFiles = new WeakSet<File>();

/** True when a splat File was installed by in-browser training during this session. */
export function isTrainedSplatFile(file: File | undefined): boolean {
  return file !== undefined && trainedSplatFiles.has(file);
}

function buildDerived3DLayer(
  files: Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'>,
  staleDueToSfmRerun?: boolean,
): Derived3DLayer | null {
  const hasAny = Boolean(
    files.splatFile
    || files.splatFiles?.length
    || files.splatFileSources?.length
    || staleDueToSfmRerun,
  );
  if (!hasAny) return null;
  return {
    splatFile: files.splatFile,
    splatFiles: files.splatFiles,
    splatFileSources: files.splatFileSources,
    ...(staleDueToSfmRerun !== undefined ? { staleDueToSfmRerun } : {}),
  };
}

// The request owns the exact catalog source, even when several tiles have the same filename.
let activeSplatDownload: { controller: AbortController; source: SplatFileSource } | null = null;

function cancelPendingSplatLoad(): void {
  activeSplatDownload?.controller.abort();
  activeSplatDownload = null;
}

/** Publish the file on screen. Only an empty scene can use the selected tile's URL before its bytes arrive. */
export function getPublicationSplatSource(loadedFiles: LoadedFiles | null): SplatFileSource | undefined {
  const active = getActiveSplatSource(loadedFiles);
  if (active || !activeSplatDownload) return active;
  const { source } = activeSplatDownload;
  return loadedFiles?.splatFileSources?.find(tile => tile.id === source.id && tile.url === source.url);
}

/**
 * With no tile download pending, splat-loading progress for the active file is the renderer's: it is
 * still decoding that file. A pending download's progress never is, even for a same-named file, so
 * ask before cancelPendingSplatLoad() forgets the download.
 */
function rendererOwnsSplatProgress({ urlProgress, loadedFiles }: Pick<ReconstructionState, 'urlProgress' | 'loadedFiles'>): boolean {
  return activeSplatDownload === null && isSplatLoadingProgressForFile(urlProgress, loadedFiles?.splatFile);
}

/** A lazy tile download is in flight: the loading indicator and its Cancel are its own. */
export function isSplatDownloadPending(): boolean {
  return activeSplatDownload !== null;
}

/** Scene controls must wait for parsing or a URL request that has not installed its scene yet. */
export function isDatasetSceneReplacementPending(): boolean {
  if (isReconstructionLoadPending()) return true;
  const { urlLoadActive, urlLoadController } = useReconstructionStore.getState();
  return urlLoadActive && !hasReconstructionSceneCommitted(urlLoadController?.signal ?? null);
}

/** A load keeps its progress until it commits; afterward only the splat on that scene may report renderer progress. */
export function isDatasetLoadPendingForSplat(file: File): boolean {
  const { loadedFiles, urlLoadActive, urlLoadController } = useReconstructionStore.getState();
  const reconstructionPending = isReconstructionLoadPending();
  if (!reconstructionPending && !urlLoadActive) return false;
  return (reconstructionPending && !hasReconstructionSceneCommitted())
    || (urlLoadActive && !hasReconstructionSceneCommitted(urlLoadController?.signal ?? null))
    || loadedFiles?.splatFile !== file;
}

// The store error (shown as the DropZone toast) that the last failed splat download raised. Activating
// a splat or choosing None takes it down only while it is still the error showing: another load's
// error is not the splat's to clear.
let splatFailureError: string | null = null;

function withoutSplatFailureError({ error }: Pick<ReconstructionState, 'error'>): Partial<ReconstructionState> {
  return error !== null && error === splatFailureError ? { error: null } : {};
}

/**
 * "COLMAP only": the splat is deactivated (its source stays listed; re-fetchable bytes are
 * dropped), nothing is pending for it, and its loading state and failed-download toast go. The
 * splat point preset goes too: with no splat to draw it would hide the points. `keepLoadingState`
 * leaves the loading state to the dataset load or tile download that owns it.
 */
function showColmapOnly(set: StoreApi<ReconstructionState>['setState'], loadedFiles: LoadedFiles,
  patch: Partial<ReconstructionState> = {}, { keepLoadingState = false } = {}): void {
  set((state) => {
    const nextLoadedFiles = clearActiveSplatFile(loadedFiles);
    const preserveStale = state.derived3DLayer?.staleDueToSfmRerun ? true : undefined;
    return {
      ...patch,
      ...withoutSplatFailureError(state),
      loadedFiles: nextLoadedFiles,
      derived3DLayer: buildDerived3DLayer(nextLoadedFiles, preserveStale),
      requestedSplatSourceId: null,
      ...(keepLoadingState ? {} : { urlLoading: false, urlProgress: null, urlError: null }),
    };
  });
  restorePointDisplayWithoutSplat();
}

/** Activate a splat, applying its display defaults only when no splat was showing. */
function showSplat(
  set: StoreApi<ReconstructionState>['setState'],
  previous: LoadedFiles,
  loadedFiles: LoadedFiles,
  sourceId: string,
  patch: Partial<ReconstructionState> = {},
): void {
  set(state => ({
    requestedSplatSourceId: sourceId,
    loadedFiles,
    derived3DLayer: buildDerived3DLayer(loadedFiles),
    splatNoneChosen: false,
    ...withoutSplatFailureError(state),
    ...patch,
  }));
  // Read after any await: a splat that failed while this tile downloaded has already left the scene.
  if (!previous.splatFile) applySplatActivationVisuals();
}

/** A splat-only scene with nothing else to show returns to the landing page. */
function returnToLandingIfOnlySplat(files: LoadedFiles, clear: () => void): boolean {
  if (hasSceneBesidesSplats(files) || hasOtherSplatToShow(files)) return false;
  clear();
  clearUrlLoadRequestFromLocation();
  return true;
}

/** Switch the point cloud into a splat-visible display mode with splat defaults. */
function applySplatPointDisplayDefaults(): void {
  const pointCloudStore = usePointCloudStore.getState();
  pointCloudStore.setColorMode('splatPoints');
  pointCloudStore.setPointSize(SPLAT_POINT_CLOUD_DEFAULT_SIZE);
  pointCloudStore.setPointOpacity(SPLAT_POINT_CLOUD_DEFAULT_OPACITY);
}

/**
 * Inverse of applySplatPointDisplayDefaults, for a scene with no splat showing: a splat-less
 * dataset loads, the splat is deactivated (COLMAP only), or saved display settings land without
 * their splat. The splat preset — a splat color mode AND the shrunken point size/opacity (1 / 0.2),
 * persisted across sessions — would render the COLMAP points as tiny, near-invisible dots. Drops the
 * splat color mode back to RGB (setShowSplats(false) maps a splat mode to 'rgb' and keeps showSplats
 * in sync) and restores the plain point size/opacity defaults. No-op unless the current mode is
 * actually a splat mode, so a user's own non-splat size/opacity choices are preserved.
 */
export function restorePointDisplayWithoutSplat(): void {
  const pointCloudStore = usePointCloudStore.getState();
  if (isSplatColorMode(pointCloudStore.colorMode)) {
    pointCloudStore.setShowSplats(false);
    pointCloudStore.setPointSize(POINT_CLOUD_DEFAULT_SIZE);
    pointCloudStore.setPointOpacity(POINT_CLOUD_DEFAULT_OPACITY);
  }
}

/**
 * When a splat first becomes active (picked from the splat picker, or a lazy tile
 * selected from COLMAP-only), switch the viewer to a splat-visible mode and dark
 * background so the splat actually shows. Mirrors the first-load behavior in
 * setLoadedFiles; callers skip this for tile-to-tile switches so a display mode
 * the user chose is preserved.
 */
function applySplatActivationVisuals(): void {
  const uiStore = useUIStore.getState();
  const nextBackgroundColor = getDefaultBackgroundColorForSplatLoad(uiStore.backgroundColor, true);
  if (nextBackgroundColor !== uiStore.backgroundColor) {
    uiStore.setBackgroundColor(nextBackgroundColor);
  }
  applySplatPointDisplayDefaults();
}

/** Source type for loaded reconstruction */
export type ReconstructionSourceType = 'local' | 'url' | 'manifest' | 'zip' | null;

/**
 * Check if the current URL contains parameters that will trigger URL loading.
 * Checks Hub startup data, hash format (#d=...) and legacy query format (?url=...).
 * Also detects inline manifest format (flag bit 2 set in #d=... data).
 */
function applyAutoCameraScale(reconstruction: Reconstruction): void {
  const size = getAutoCameraScale(
    Array.from(reconstruction.images.values(), (image) => getImageWorldPosition(image).toArray())
  );
  if (!size) return;
  const camera = useCameraStore.getState();
  camera.setCameraScaleFactor(size.factor);
  camera.setCameraScale(size.scale);
}

export function hasUrlToLoad(): boolean {
  if (typeof window === 'undefined') return false;
  const launch = readHubViewerUrl();
  if (launch) return Boolean(launch.searchParams.get('url'));

  // Hash format: #d=...
  const hash = window.location.hash;
  if (hash) {
    const hashContent = hash.startsWith('#') ? hash.slice(1) : hash;
    const hashParams = new URLSearchParams(hashContent);
    if (hashParams.get('d')) return true;
  }

  // Legacy query format: ?url=...
  const searchParams = new URLSearchParams(window.location.search);
  if (searchParams.get('url')) return true;

  return false;
}

/**
 * Inverse of hasUrlToLoad(): strip the auto-load request from the current URL so
 * hasUrlToLoad() returns false. Removes the legacy `?url=` query param and the
 * `#d=` share-data hash param and raw Drive launch parameters (leaving other hash
 * params intact). A Hub launch is released to the viewer root. Used when the
 * user declines a crash-loop reload — without this the DropZone landing panels stay
 * gated behind a load request that will never run, showing a permanent "Loading…".
 */
export function clearUrlLoadRequestFromLocation(
  win: Pick<Window, 'location' | 'history'> = window
): void {
  try {
    const url = new URL(win.location.href);
    if (win === window && clearHubViewerLaunch()) url.pathname = import.meta.env.BASE_URL;
    url.searchParams.delete('url');
    url.searchParams.delete('drive');
    url.searchParams.delete('state');
    const hashContent = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const hashParams = new URLSearchParams(hashContent);
    if (hashParams.has('d')) {
      hashParams.delete('d');
      const nextHash = hashParams.toString();
      url.hash = nextHash ? `#${nextHash}` : '';
    }
    win.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Best-effort: never let a URL rewrite block declining a load.
  }
}

// Pre-compute at module load to show loading indicator immediately
const initialUrlLoading = hasUrlToLoad();

interface ReconstructionState {
  reconstruction: Reconstruction | null;
  wasmReconstruction: ReconstructionSource | null;
  sceneVfs: SceneVfs | null;
  provenance: SourceProvenance | null;
  mediaLayer: MediaLayer | null;
  sfmSessionLayer: SfmSessionLayer | null;
  sparseLayer: SparseLayer | null;
  derived3DLayer: Derived3DLayer | null;
  loadedFiles: LoadedFiles | null;
  droppedFiles: Map<string, File> | null;
  /**
   * Saved settings a URL dataset brought from its source (its colmapview.yaml or published
   * state), bound to the file map they came with. Reload re-applies them like a local
   * project's own YAML, but keeps the splat on screen.
   */
  sourceViewerState: { files: Map<string, File>; state: PublishedViewerState } | null;
  setSourceViewerState: (state: PublishedViewerState | null) => void;
  /** The saved settings retained with exactly these files; none for any other file map. */
  getBoundSourceViewerState: (files: ReadonlyMap<string, File>) => PublishedViewerState | undefined;
  loading: boolean;
  error: string | null;
  progress: number;
  /** Source type: 'local' for drag-drop, 'url' for manifest URL loading, 'manifest' for inline manifest */
  sourceType: ReconstructionSourceType;
  /** URL of the manifest file (only set when sourceType is 'url') */
  sourceUrl: string | null;
  /** Base URL for fetching images (baseUrl + imagesPath, only set when sourceType is 'url' or 'manifest') */
  imageUrlBase: string | null;
  /** Base URL for fetching masks (baseUrl + masksPath, only set when sourceType is 'url' or 'manifest') */
  maskUrlBase: string | null;
  /**
   * Per-image absolute image URLs (COLMAP name -> URL) for datasets with an
   * explicit mapping. Used in preference to imageUrlBase + name; unmapped names
   * fall back to imageUrlBase. Each value is final and used verbatim.
   */
  imageNameToUrl: Record<string, string> | null;
  /** Manifest object (only set when sourceType is 'manifest', for inline embedding in URLs) */
  sourceManifest: ColmapManifest | null;
  /** A dropped or picked folder's name, or a local archive's name without its extension, for upload defaults; null for other sources. */
  sourceName: string | null;
  /**
   * The splat the next commit shows, by id, path or file name ('' for None). Every dataset load starts
   * with only its own, so a choice never reaches another dataset's commit.
   */
  requestedSplatSourceId: string | null;
  /** Explicit source choices supersede pending startup restoration, including choosing None again. */
  splatSelectionRevision: number;
  /**
   * No splat shows because None was chosen for these files: by the user (the picker, the Point Cloud panel,
   * Cancel of a decode), by saved settings or a link, or during the load that committed them. A Reload of
   * the same files keeps it. A splat that failed, none loaded, or a splat picked (even one still
   * downloading, failed or cancelled) is no choice; another dataset's files arrive with none.
   */
  splatNoneChosen: boolean;
  /**
   * Whether to show the "select a splat" popup. Only offerSplatPicker opens it, after a URL load
   * settles with splats listed and none showing.
   */
  showSplatPicker: boolean;
  /** URL loading state (shared across components) */
  urlLoading: boolean;
  urlLoadActive: boolean;
  urlLoadController: AbortController | null;
  urlProgress: UrlLoadProgress | null;
  urlError: UrlLoadError | null;

  /** Monotonic scene lifecycle counter; only bumped when a scene is replaced or cleared. */
  sceneGeneration: number;
  /** Committed edits since the current dataset was loaded. Not persisted. */
  reconstructionEditRevision: number;
  /** Without `{ edited: true }` this is a scene load: the edit revision resets, pending deletion marks are cleared and the scene transform returns to identity. Pass `{ sameScene: true }` when replacing the geometry inside the same scene (e.g. fresh SfM/Keystone commit) so `sceneGeneration` stays stable. */
  setReconstruction: (rec: Reconstruction, options?: { edited?: boolean; sameScene?: boolean }) => void;
  setWasmReconstruction: (wasm: ReconstructionSource | null) => void;
  setSceneVfs: (vfs: SceneVfs | null) => void;
  setMediaLayer: (layer: MediaLayer | null) => void;
  updateMediaLayer: (updater: (current: MediaLayer | null) => MediaLayer | null) => void;
  setSfmSessionLayer: (session: SfmSessionLayer | null) => void;
  invalidateSfmExtendability: (reason: string) => void;
  markDeletedMediaPaths: (deletedImageNames: readonly string[]) => void;
  installUnposedMediaScene: (params: {
    sceneVfs: SceneVfs;
    mediaLayer: MediaLayer;
    sourceType: ReconstructionSourceType;
    sourceUrl?: string | null;
    sourceName?: string | null;
    splatState?: Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'>;
    droppedFiles?: Map<string, File> | null;
  }) => void;
  commitSfmScene: (params: {
    reconstruction: Reconstruction;
    wasmReconstruction: ReconstructionSource | null;
    commit: SfmCommitResult;
    sessionLayer: SfmSessionLayer;
    bakedCopies?: readonly MediaEffectiveCopyUpdate[];
    isExtend: boolean;
    /** Paths that actually participated in this SfM run (prevents stamping mid-run additions as unregistered). */
    registeredInputPaths?: ReadonlySet<VfsPath>;
  }) => void;
  /** `noneChosen`: these files commit with None, chosen while they loaded. */
  setLoadedFiles: (files: LoadedFiles, options?: { noneChosen?: boolean }) => void;
  setDroppedFiles: (files: Map<string, File>) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setProgress: (progress: number) => void;
  /** `sourceName` records a name the source carries outside the store (a folder, archive or manifest URL name) for upload defaults. */
  setSourceInfo: (type: ReconstructionSourceType, url?: string | null, imageUrlBase?: string | null, maskUrlBase?: string | null, manifest?: ColmapManifest | null, imageNameToUrl?: Record<string, string> | null, sourceName?: string | null) => void;
  /** Applies to the scene on screen when it can; with no scene yet, it waits for the first commit ('' for None). */
  setRequestedSplatSourceId: (sourceId: string | null) => void;
  /** Merge a discovered remote splat catalog so all tiles are listed (lazy). Never opens the picker. */
  mergeRemoteSplatCatalog: (
    catalog: ReadonlyArray<{ path: string; size: number; splatCount?: number | null }>,
    baseUrl: string
  ) => void;
  /** Ask the user to pick a splat when the dataset lists splats but none is showing. */
  offerSplatPicker: () => void;
  /** Activate a splat source by id, fetching it on demand if not yet downloaded. */
  selectSplatSource: (sourceId: string, options?: { restore?: boolean }) => Promise<void>;
  /** Add a local training result to its originating scene, without reloading the dataset. */
  installTrainedSplat: (scene: Reconstruction, file: File, splatCount?: number) => boolean;
  /** No renderer is left to draw this splat: like None, the scene shows without it. */
  dropFailedSplat: (file: File) => void;
  /** Show or hide the splat picker popup. */
  setShowSplatPicker: (show: boolean) => void;
  tryStartUrlLoad: () => AbortSignal | null;
  finishUrlLoad: (signal: AbortSignal) => void;
  setUrlLoading: (loading: boolean) => void;
  setUrlProgress: (progress: UrlLoadProgress | null) => void;
  setUrlError: (error: UrlLoadError | null) => void;
  /**
   * Stop the load in progress (URL load, splat download or parse) and keep the scene on screen. Stopping
   * the renderer's decode is choosing None: a URL load still settling the scene goes on, and a splat-only
   * scene with no other splat to show returns to the landing page.
   */
  cancelLoading: () => void;
  clear: () => void;
}

export const useReconstructionStore = create<ReconstructionState>((set, get) => ({
  reconstruction: null,
  sceneGeneration: 0,
  reconstructionEditRevision: 0,
  wasmReconstruction: null,
  sceneVfs: null,
  provenance: null,
  mediaLayer: null,
  sfmSessionLayer: null,
  sparseLayer: null,
  derived3DLayer: null,
  loadedFiles: null,
  droppedFiles: null,
  sourceViewerState: null,
  loading: false,
  error: null,
  progress: 0,
  sourceType: null,
  sourceUrl: null,
  imageUrlBase: null,
  maskUrlBase: null,
  imageNameToUrl: null,
  sourceManifest: null,
  sourceName: null,
  requestedSplatSourceId: null,
  splatSelectionRevision: 0,
  splatNoneChosen: false,
  showSplatPicker: false,
  // Initialize loading state based on URL params so indicator shows immediately
  urlLoading: initialUrlLoading,
  urlLoadActive: false,
  urlLoadController: null,
  urlProgress: initialUrlLoading ? { percent: 0, message: 'Initializing...' } : null,
  urlError: null,

  setReconstruction: (reconstruction, options) => {
    // Note: wasmReconstruction is managed separately via setWasmReconstruction
    // The caller should call setWasmReconstruction BEFORE setReconstruction
    // to ensure the WASM wrapper is kept alive for the fast rendering path
    const prevSparse = get().sparseLayer;
    const preserveOrigin =
      prevSparse?.origin === 'websfm' &&
      (Boolean(options?.edited) || prevSparse.reconstruction === reconstruction);
    const sparseLayer: SparseLayer = {
      reconstruction,
      source: get().wasmReconstruction,
      origin: preserveOrigin ? 'websfm' : 'imported',
    };
    set({
      reconstruction,
      sparseLayer,
      sceneGeneration: options?.edited || options?.sameScene ? get().sceneGeneration : get().sceneGeneration + 1,
      reconstructionEditRevision: options?.edited ? get().reconstructionEditRevision + 1 : 0,
      loading: false,
      progress: 100,
      error: null
    });
    updateObservationIntegrityNotification(reconstruction.observationIntegrity, !options?.edited);
    // A loaded scene replaces the one whose images the pending deletion marks name, and starts at
    // identity: its own saved alignment is applied right after this commit, in the same task.
    if (!options?.edited) {
      useDeletionStore.getState().clearPendingDeletions();
      useTransformStore.getState().resetTransform();
      // Frustum size is in world units; a share link's explicit size is re-applied after this.
      applyAutoCameraScale(reconstruction);
    }
  },

  setWasmReconstruction: (wasmReconstruction) => {
    // Dispose old wrapper before setting new one
    const oldWasm = get().wasmReconstruction;
    const sharesService = isReconstructionSnapshot(oldWasm) && isReconstructionSnapshot(wasmReconstruction)
      && oldWasm.service === wasmReconstruction.service;
    if (oldWasm && oldWasm !== wasmReconstruction && !sharesService) {
      oldWasm.dispose();
    }
    const prevSparse = get().sparseLayer;
    set({
      wasmReconstruction,
      ...(prevSparse ? { sparseLayer: { ...prevSparse, source: wasmReconstruction } } : {}),
    });
  },

  setSceneVfs: (vfs) => {
    const prev = get().sceneVfs;
    if (prev && prev !== vfs) {
      void prev.dispose().catch(() => {});
    }
    set({ sceneVfs: vfs, provenance: vfs?.provenance ?? null });
  },

  setMediaLayer: (mediaLayer) => set({ mediaLayer }),

  updateMediaLayer: (updater) => set((state) => ({ mediaLayer: updater(state.mediaLayer) })),

  setSfmSessionLayer: (sfmSessionLayer) => set({ sfmSessionLayer }),

  invalidateSfmExtendability: (reason) => {
    const current = get().sfmSessionLayer;
    const next = invalidateSfmSessionExtendability(current, reason);
    if (next !== current) {
      set({ sfmSessionLayer: next });
    }
  },

  markDeletedMediaPaths: (deletedImageNames) => {
    if (deletedImageNames.length === 0) return;
    const { mediaLayer, sfmSessionLayer } = get();
    if (!mediaLayer) return;
    const nameSet = new Set(deletedImageNames);
    const deletedPaths = new Set<VfsPath>();
    for (const [path, entry] of mediaLayer.entries) {
      if (nameSet.has(entry.registeredName) || (entry.effectiveName !== undefined && nameSet.has(entry.effectiveName))) {
        deletedPaths.add(path);
      }
    }
    if (deletedPaths.size === 0) return;
    set({
      mediaLayer: markMediaDeleted(mediaLayer, deletedPaths),
      sfmSessionLayer: pruneDeletedFromSfmSession(sfmSessionLayer, deletedPaths),
    });
  },

  installUnposedMediaScene: ({ sceneVfs, mediaLayer, sourceType, sourceUrl = null, sourceName = null, splatState, droppedFiles = null }) => {
    cancelPendingSplatLoad();
    const oldWasm = get().wasmReconstruction;
    if (oldWasm) {
      oldWasm.dispose();
    }
    const prevVfs = get().sceneVfs;
    if (prevVfs && prevVfs !== sceneVfs) {
      void prevVfs.dispose().catch(() => {});
    }
    if (sourceType !== 'zip') {
      clearActiveZipArchive();
    }
    if (readHubViewerUrl() && (!sourceUrl || get().sourceType !== null && sourceUrl !== get().sourceUrl)) {
      clearUrlLoadRequestFromLocation();
    }
    useDeletionStore.getState().clearPendingDeletions();
    useTransformStore.getState().resetTransform();
    useTransformStore.getState().resetSplatTransform();
    usePointPickingStore.getState().reset();
    useFloorPlaneStore.getState().reset();
    useCameraStore.getState().setSelectedImageId(null);
    useUIStore.getState().closeImageDetail();
    useUIStore.getState().closeContextMenu();
    useUIStore.getState().closeContextMenuEditor();
    useImageMetricsStore.getState().clearSplatPsnr();
    updateObservationIntegrityNotification();
    set({
      reconstruction: null,
      sceneGeneration: get().sceneGeneration + 1,
      reconstructionEditRevision: 0,
      wasmReconstruction: null,
      sparseLayer: null,
      sfmSessionLayer: null,
      derived3DLayer: splatState ? buildDerived3DLayer(splatState) : null,
      droppedFiles,
      sourceViewerState: null,
      sceneVfs,
      provenance: sceneVfs.provenance,
      mediaLayer,
      sourceType,
      sourceUrl,
      sourceName,
      imageUrlBase: null,
      maskUrlBase: null,
      imageNameToUrl: null,
      sourceManifest: null,
      loading: false,
      error: null,
      progress: 100,
    });
    get().setLoadedFiles({
      imageFiles: new Map(),
      hasMasks: mediaLayer.hasMasks,
      ...(splatState ?? {}),
    });
  },

  commitSfmScene: ({ reconstruction, wasmReconstruction, commit, sessionLayer, bakedCopies, isExtend, registeredInputPaths }) => {
    let nextMediaLayer = get().mediaLayer;
    if (nextMediaLayer) {
      for (const copy of bakedCopies ?? []) {
        nextMediaLayer = setMediaEffectiveCopy(
          nextMediaLayer,
          copy.path,
          copy.effectivePath,
          copy.effectiveName,
          copy.width,
          copy.height,
          {
            originalOrientation: copy.originalOrientation,
            rawExifMetadata: copy.rawExifMetadata,
          },
        );
      }
      if (registeredInputPaths) {
        // Only update registration status for photos that actually participated in this run;
        // photos added mid-run stay 'unposed'.
        const registeredSet = new Set(commit.registeredPaths);
        const entries = new Map(nextMediaLayer.entries);
        let changed = false;
        for (const path of registeredInputPaths) {
          const entry = entries.get(path);
          if (!entry) continue;
          const nextStatus = registeredSet.has(path) ? 'registered' : 'unregistered';
          if (entry.registrationStatus !== nextStatus) {
            entries.set(path, { ...entry, registrationStatus: nextStatus });
            changed = true;
          }
        }
        if (changed) {
          nextMediaLayer = { ...nextMediaLayer, entries };
        }
      } else {
        nextMediaLayer = markMediaRegistration(nextMediaLayer, new Set(commit.registeredPaths));
      }
    }

    const prevLoadedFiles = get().loadedFiles;
    const prevDerived = get().derived3DLayer;
    const hadSplat = Boolean(prevLoadedFiles?.splatFile || prevDerived?.splatFile);
    const savedSplatTransform = isExtend ? useTransformStore.getState().splatTransform : null;

    if (isExtend) {
      // Extend reassigns sequential image IDs 1..N; stale deletion marks would target wrong photos.
      useDeletionStore.getState().clearPendingDeletions();
    }

    const nextLoadedFiles: LoadedFiles = {
      camerasFile: commit.camerasFile,
      imagesFile: commit.imagesFile,
      points3DFile: commit.points3DFile,
      imageFiles: new Map(),
      hasMasks: nextMediaLayer?.hasMasks ?? false,
      cameraImport: undefined,
      nativeMedia: undefined,
      videoFrames: undefined,
      ...(isExtend ? {
        ...(prevLoadedFiles?.splatFile !== undefined ? { splatFile: prevLoadedFiles.splatFile } : {}),
        ...(prevLoadedFiles?.splatFiles !== undefined ? { splatFiles: prevLoadedFiles.splatFiles } : {}),
        ...(prevLoadedFiles?.splatFileSources !== undefined ? { splatFileSources: prevLoadedFiles.splatFileSources } : {}),
      } : {}),
    };

    const prevWasm = get().wasmReconstruction;
    const keepsWasmAlive = wasmReconstruction !== null && (
      prevWasm === wasmReconstruction
      || (isReconstructionSnapshot(prevWasm) && isReconstructionSnapshot(wasmReconstruction) && prevWasm.service === wasmReconstruction.service)
    );
    if (keepsWasmAlive) {
      // Keep a reused WASM source or shared service alive across setLoadedFiles' file-change disposal check.
      set({ wasmReconstruction: null });
    }
    get().setLoadedFiles(nextLoadedFiles);
    if (isExtend && savedSplatTransform) {
      useTransformStore.getState().setSplatTransform(savedSplatTransform);
    }

    let nextDerivedLayer: Derived3DLayer | null;
    if (isExtend) {
      nextDerivedLayer = prevDerived;
    } else if (hadSplat) {
      nextDerivedLayer = {
        ...(prevDerived ?? {}),
        splatFile: undefined,
        splatFiles: undefined,
        splatFileSources: undefined,
        staleDueToSfmRerun: true,
      };
      useTransformStore.getState().resetSplatTransform();
      restorePointDisplayWithoutSplat();
    } else {
      nextDerivedLayer = prevDerived;
    }

    get().setWasmReconstruction(wasmReconstruction);
    get().setReconstruction(reconstruction, { edited: isExtend, sameScene: true });
    set({
      sparseLayer: { reconstruction, source: wasmReconstruction, origin: 'websfm' },
      sfmSessionLayer: sessionLayer,
      mediaLayer: nextMediaLayer,
      derived3DLayer: nextDerivedLayer,
      sourceType: get().sourceType ?? 'local',
    });
  },

  setLoadedFiles: (loadedFiles, options) => {
    cancelPendingSplatLoad();
    const previousLoadedFiles = get().loadedFiles;
    if (previousLoadedFiles?.videoFrames !== loadedFiles.videoFrames) previousLoadedFiles?.videoFrames?.dispose();
    const currentSource = get().wasmReconstruction;
    if (isReconstructionSnapshot(currentSource) && previousLoadedFiles && (
      previousLoadedFiles.camerasFile !== loadedFiles.camerasFile
      || previousLoadedFiles.imagesFile !== loadedFiles.imagesFile
      || previousLoadedFiles.points3DFile !== loadedFiles.points3DFile
    )) {
      currentSource.dispose();
      const prevSparse = get().sparseLayer;
      set({
        wasmReconstruction: null,
        ...(prevSparse ? { sparseLayer: { ...prevSparse, source: null } } : {}),
      });
    }
    const requestedSplatSourceId = get().requestedSplatSourceId;
    // '' is a None requested before this scene existed: its default splat is never handed over.
    const resolvedLoadedFiles = requestedSplatSourceId === '' ? clearActiveSplatFile(loadedFiles)
      : requestedSplatSourceId ? getLoadedFilesWithActiveSplatSource(loadedFiles, requestedSplatSourceId)
        : loadedFiles;
    const hasSplatFile = Boolean(resolvedLoadedFiles.splatFile);
    const isActiveSplatFileSwitch = Boolean(
      previousLoadedFiles?.splatFile
      && resolvedLoadedFiles.splatFile
      && isSplatFileSwitchWithinLoadedDataset(previousLoadedFiles, resolvedLoadedFiles)
    );
    const uiStore = useUIStore.getState();
    const nextBackgroundColor = getDefaultBackgroundColorForSplatLoad(
      uiStore.backgroundColor,
      hasSplatFile
    );
    if (nextBackgroundColor !== uiStore.backgroundColor) {
      uiStore.setBackgroundColor(nextBackgroundColor);
    }
    if (hasSplatFile && !isActiveSplatFileSwitch) {
      applySplatPointDisplayDefaults();
    } else if (!loadedFilesHaveSplatData(resolvedLoadedFiles)) {
      // Splat-less dataset (not even a lazy/pickable source): undo a leftover splat
      // preset (color mode + shrunken point size/opacity) so the points stay visible.
      // Inverse of applySplatPointDisplayDefaults for the no-splat case; unreachable
      // when a splat file is present (that hits the branch above), and
      // pickable-but-inactive sources still count as having splats.
      restorePointDisplayWithoutSplat();
    }
    if (!isActiveSplatFileSwitch) {
      useTransformStore.getState().resetSplatTransform();
    }

    const preserveStale = !hasSplatFile && get().derived3DLayer?.staleDueToSfmRerun ? true : undefined;
    set({
      loadedFiles: resolvedLoadedFiles,
      derived3DLayer: buildDerived3DLayer(resolvedLoadedFiles, preserveStale),
      // Every commit consumes the request, None ('') included.
      requestedSplatSourceId: null,
      // A Reload keeps None on screen; another dataset's files arrive with no choice (setDroppedFiles)
      // unless None was chosen while they loaded.
      splatNoneChosen: !hasSplatFile && (requestedSplatSourceId === '' || options?.noneChosen === true || get().splatNoneChosen),
    });
  },

  setDroppedFiles: (droppedFiles) => set({
    droppedFiles,
    // Settings and a None choice belong to the files they came with; another dataset must not inherit them.
    ...(get().sourceViewerState?.files === droppedFiles ? {} : { sourceViewerState: null }),
    ...(get().droppedFiles === droppedFiles ? {} : { splatNoneChosen: false }),
  }),

  setSourceViewerState: (state) => {
    const files = get().droppedFiles;
    set({ sourceViewerState: state && files ? { files, state } : null });
  },

  getBoundSourceViewerState: (files) => {
    const retained = get().sourceViewerState;
    return retained?.files === files ? retained.state : undefined;
  },

  setLoading: (loading) => set({ loading }),

  setError: (error) => set({
    error,
    loading: false
  }),

  setProgress: (progress) => set({ progress }),

  setSourceInfo: (sourceType, sourceUrl = null, imageUrlBase = null, maskUrlBase = null, sourceManifest = null, imageNameToUrl = null, sourceName = null) => {
    // Once another dataset commits, the old short address must not identify it.
    if (readHubViewerUrl() && (!sourceUrl || get().sourceType !== null && sourceUrl !== get().sourceUrl)) {
      clearUrlLoadRequestFromLocation();
    }
    set({ sourceType, sourceUrl, imageUrlBase, maskUrlBase, sourceManifest, imageNameToUrl, sourceName });
  },

  setRequestedSplatSourceId: (requestedSplatSourceId) => {
    const loadedFiles = get().loadedFiles;
    // Before any scene exists, the choice waits for the first commit; '' asks it for None.
    if (!loadedFiles) {
      set({ requestedSplatSourceId });
      return;
    }

    if (!requestedSplatSourceId) {
      set({ requestedSplatSourceId: null });
      return;
    }

    set({ requestedSplatSourceId });
    // A lazy/missing source must stay pending without resetting the current scene.
    const resolved = getLoadedFilesWithActiveSplatSource(loadedFiles, requestedSplatSourceId);
    if (resolved !== loadedFiles) get().setLoadedFiles(resolved);
  },

  mergeRemoteSplatCatalog: (catalog, baseUrl) => {
    const loadedFiles = get().loadedFiles;
    if (!loadedFiles) {
      return;
    }
    set({ loadedFiles: mergeRemoteSplatCatalogIntoLoadedFiles(loadedFiles, catalog, baseUrl) });
  },

  offerSplatPicker: () => {
    const loadedFiles = get().loadedFiles;
    if (loadedFiles?.splatFileSources?.length && !loadedFiles.splatFile) {
      set({ showSplatPicker: true });
    }
  },

  selectSplatSource: async (sourceId, options) => {
    const loadedFiles = get().loadedFiles;
    if (!loadedFiles) {
      return;
    }
    const source = sourceId ? findSplatSourceById(loadedFiles, sourceId) : undefined;
    if (sourceId && (!source || (!source.file && !source.url))) {
      return;
    }
    if (!options?.restore) set({ splatSelectionRevision: get().splatSelectionRevision + 1 });
    const rendererDecoding = rendererOwnsSplatProgress(get());
    cancelPendingSplatLoad();

    // Empty selection -> "COLMAP only". Clearing the indicator too keeps a superseded lazy
    // fetch from leaving the loading overlay stuck (nothing is left to render that would reset it).
    if (!source) {
      showColmapOnly(set, loadedFiles, { splatNoneChosen: true });
      return;
    }
    // Already downloaded: activate immediately (and offload the previous tile). A superseded
    // download indicator is cleared, but re-selecting the splat that is already active (a
    // restored choice right after a load) keeps the renderer's progress while it decodes.
    if (source.file) {
      const rendererOwnsProgress = rendererDecoding && source.file === loadedFiles.splatFile;
      showSplat(set, loadedFiles, applyActiveSplatFile(loadedFiles, source.id, source.file), source.id,
        rendererOwnsProgress ? {} : { urlLoading: false, urlProgress: null, urlError: null });
      return;
    }

    // Lazy: fetch the tile on demand, then activate. The renderer disposes the
    // previous SplatMesh when splatFile changes, and applyActiveSplatFile drops
    // the previous tile's bytes so memory stays bounded.
    if (!source.url) {
      return;
    }
    const controller = new AbortController();
    activeSplatDownload = { source, controller };
    const { signal } = controller;
    const splatName = source.path.split('/').pop() ?? source.path;
    // A splat is chosen: None no longer is, even if this download fails or is cancelled.
    set({ urlLoading: true, urlProgress: getSplatDownloadProgress(splatName, 0, 0), urlError: null, splatNoneChosen: false });
    const onDownloadProgress = (loaded: number, total: number) => {
      // Ignore progress from a fetch a newer selection has superseded.
      if (signal.aborted) {
        return;
      }
      set({ urlProgress: getSplatDownloadProgress(splatName, loaded, total) });
    };
    try {
      // Keep the original file for paging, renderer changes, reload and export.
      const file = await fetchRemoteSplatFile(source.url, onDownloadProgress, signal);
      try {
        signal.throwIfAborted();
        await classifyPagedSplat(file, signal);
        signal.throwIfAborted();
        const latest = get().loadedFiles ?? loadedFiles;
        // Subscribers can immediately reject the file. It must no longer count as a pending selection.
        activeSplatDownload = null;
        showSplat(set, latest, applyActiveSplatFile(latest, source.id, file), source.id);
      } finally {
        await releaseUninstalledSceneFile(file);
      }
    } catch (err) {
      // A superseded attempt's failure must not clobber the winner's state.
      if (signal.aborted) {
        return;
      }
      const details = err instanceof Error ? err.message : String(err);
      // urlError only gates the landing panels; over a scene, the error toast is what shows the failure.
      splatFailureError = `Failed to load splat ${splatName}: ${details}`;
      // Notify subscribers with the failed selection already withdrawn.
      activeSplatDownload = null;
      set({
        urlLoading: false,
        urlProgress: null,
        urlError: {
          type: 'network',
          message: 'Failed to load splat',
          details,
          failedFile: source.url,
        },
        error: splatFailureError,
      });
    }
  },

  installTrainedSplat: (scene, file, splatCount) => {
    const { reconstruction, loadedFiles, splatSelectionRevision } = get();
    if (scene !== reconstruction || !loadedFiles || isDatasetSceneReplacementPending()) return false;

    const next = withTrainedSplat(loadedFiles, file, splatCount, useTransformStore.getState().splatTransform);
    trainedSplatFiles.add(file);
    cancelPendingSplatLoad();
    showSplat(set, loadedFiles, next, file.name, {
      splatSelectionRevision: splatSelectionRevision + 1,
      showSplatPicker: false,
      urlLoading: false,
      urlProgress: null,
      urlError: null,
    });
    useImageMetricsStore.getState().clearSplatPsnr();
    const points = usePointCloudStore.getState();
    // Reveal the trained model alone, even if the previous tile had a point overlay.
    if (!points.showPointCloud || points.colorMode !== 'splats') points.setShowSplats(true);
    return true;
  },

  dropFailedSplat: (file) => {
    const { loadedFiles } = get();
    // A newer choice on screen supersedes the splat that failed.
    if (!loadedFiles || loadedFiles.splatFile !== file) return;
    // A dataset load, or a tile download replacing this splat, owns the overlay, progress and URL error.
    const loadingStateOwned = isReconstructionLoadPending() || get().urlLoadActive || isSplatDownloadPending();
    if (!loadingStateOwned && returnToLandingIfOnlySplat(loadedFiles, get().clear)) return;
    showColmapOnly(set, loadedFiles, {}, { keepLoadingState: loadingStateOwned });
  },

  setShowSplatPicker: (showSplatPicker) => set({ showSplatPicker }),

  tryStartUrlLoad: () => {
    if (get().urlLoadActive) {
      return null;
    }
    cancelPendingSplatLoad();
    const controller = new AbortController();
    set({ urlLoadActive: true, urlLoadController: controller });
    return controller.signal;
  },

  finishUrlLoad: (signal) => {
    const controller = get().urlLoadController;
    if (controller?.signal !== signal) return;
    controller.abort();
    set({ urlLoadActive: false, urlLoadController: null });
  },

  setUrlLoading: (urlLoading) => set({ urlLoading }),

  setUrlProgress: (urlProgress) => set({ urlProgress }),

  // Only set urlLoading to false when there's an actual error, not when clearing
  setUrlError: (urlError) => set(urlError ? { urlError, urlLoading: false } : { urlError }),

  cancelLoading: () => {
    const { urlLoadController, loadedFiles, reconstruction, splatSelectionRevision } = get();
    // Cancelling the renderer's decode is the user's explicit "COLMAP only", exactly like choosing None
    // in the picker: a URL load still settling the scene (its saved settings) goes on.
    if (rendererOwnsSplatProgress(get()) && loadedFiles) {
      if (returnToLandingIfOnlySplat(loadedFiles, get().clear)) return;
      showColmapOnly(set, loadedFiles, { splatSelectionRevision: splatSelectionRevision + 1, splatNoneChosen: true });
      return;
    }
    const cancelsSplatDownload = isSplatDownloadPending();
    cancelPendingSplatLoad();
    urlLoadController?.abort();
    cancelPendingReconstructionLoad();
    // A startup or shared link that never produced a scene would keep the landing page hidden.
    if (!reconstruction) clearUrlLoadRequestFromLocation();
    set({ urlLoading: false, urlLoadActive: false, urlLoadController: null, urlProgress: null });
    // A splat point style kept for the download would hide the points it leaves without a splat.
    if (cancelsSplatDownload && get().reconstruction && !get().loadedFiles?.splatFile) restorePointDisplayWithoutSplat();
  },

  clear: () => {
    if (readHubViewerUrl()) clearUrlLoadRequestFromLocation();
    get().loadedFiles?.videoFrames?.dispose();
    cancelPendingSplatLoad();
    get().urlLoadController?.abort();
    cancelPendingReconstructionLoad();
    clearActiveZipArchive();
    // The warnings describe the scene being cleared.
    dismissDatasetTimeoutWarnings();
    updateObservationIntegrityNotification();
    // Dispose WASM wrapper and scene VFS on clear
    const oldWasm = get().wasmReconstruction;
    if (oldWasm) {
      oldWasm.dispose();
    }
    const oldVfs = get().sceneVfs;
    if (oldVfs) {
      void oldVfs.dispose().catch(() => {});
    }
    set({
      reconstruction: null,
      sceneGeneration: get().sceneGeneration + 1,
      reconstructionEditRevision: 0,
      wasmReconstruction: null,
      sceneVfs: null,
      provenance: null,
      mediaLayer: null,
      sfmSessionLayer: null,
      sparseLayer: null,
      derived3DLayer: null,
      loadedFiles: null,
      droppedFiles: null,
      sourceViewerState: null,
      error: null,
      progress: 0,
      loading: false,
      sourceType: null,
      sourceUrl: null,
      imageUrlBase: null,
      maskUrlBase: null,
      imageNameToUrl: null,
      sourceManifest: null,
      sourceName: null,
      requestedSplatSourceId: null,
      splatNoneChosen: false,
      showSplatPicker: false,
      urlLoading: false,
      urlLoadActive: false,
      urlLoadController: null,
      urlProgress: null,
      urlError: null,
    });
    useTransformStore.getState().resetSplatTransform();
    useDeletionStore.getState().clearPendingDeletions();
    useFloorPlaneStore.getState().reset();
  },
}));

useReconstructionStore.subscribe(syncSceneFiles);

// Backend resolution is per active splat: a format only Spark decodes (SOG) must
// resolve to Spark the moment it becomes active, without waiting on React effects.
useReconstructionStore.subscribe((state, previous) => {
  const splatFile = state.loadedFiles?.splatFile;
  if (splatFile === previous.loadedFiles?.splatFile) return;
  const paged = !!splatFile && shouldPageSplat(splatFile);
  useSplatBackendStore.getState().setActiveSplatRenderer(getSplatRendererRequirement(splatFile?.name), paged);
  if (paged) useImageMetricsStore.getState().clearSplatPsnr();
});

export const selectPointCount = (state: ReconstructionState) => {
  if (state.wasmReconstruction?.hasPoints()) {
    return getModelPointCount(state.wasmReconstruction);
  }
  return state.reconstruction?.points3D?.size ?? 0;
};

/**
 * Reset the URL-loading UI after the user declines a crash-loop reload so the
 * landing page becomes reachable again. Clears the loading indicator/progress
 * (fixes the permanent status-bar "Loading…") and strips the request from the URL
 * so hasUrlToLoad() — which gates the DropZone landing panels — returns false.
 */
export function abandonUrlAutoLoadRequest(
  win: Pick<Window, 'location' | 'history'> = window
): void {
  clearUrlLoadRequestFromLocation(win);
  const store = useReconstructionStore.getState();
  store.setUrlLoading(false);
  store.setUrlProgress(null);
}

export function selectPagedSnapshot({
  reconstruction, wasmReconstruction,
}: Pick<ReconstructionState, 'reconstruction' | 'wasmReconstruction'>) {
  return isReconstructionSnapshot(wasmReconstruction) && wasmReconstruction.paged
    && wasmReconstruction.reconstruction === reconstruction ? wasmReconstruction : null;
}

export const selectImageCount = (state: ReconstructionState) =>
  state.reconstruction?.images.size ?? 0;

export const selectCameraCount = (state: ReconstructionState) =>
  state.reconstruction?.cameras.size ?? 0;

/** COLMAP files, a point cloud or an image gallery stay on screen without a splat. */
function hasSceneBesidesSplats(files: LoadedFiles): boolean {
  return Boolean(files.camerasFile || files.imagesFile || files.points3DFile || files.imageFiles.size);
}

/** Another listed splat the picker, the Point Cloud panel or `n` can still show: its bytes, or a URL to fetch. */
function hasOtherSplatToShow(files: LoadedFiles): boolean {
  const activeId = getActiveSplatSourceId(files);
  return (files.splatFileSources ?? []).some(source => source.id !== activeId && Boolean(source.file || source.url));
}

function isSplatFileSwitchWithinLoadedDataset(
  previousLoadedFiles: LoadedFiles | null,
  nextLoadedFiles: LoadedFiles
): boolean {
  if (!previousLoadedFiles) return false;
  return previousLoadedFiles.camerasFile === nextLoadedFiles.camerasFile
    && previousLoadedFiles.imagesFile === nextLoadedFiles.imagesFile
    && previousLoadedFiles.points3DFile === nextLoadedFiles.points3DFile
    && previousLoadedFiles.rigsFile === nextLoadedFiles.rigsFile
    && previousLoadedFiles.framesFile === nextLoadedFiles.framesFile
    && previousLoadedFiles.imageFiles === nextLoadedFiles.imageFiles
    && previousLoadedFiles.hasMasks === nextLoadedFiles.hasMasks;
}
