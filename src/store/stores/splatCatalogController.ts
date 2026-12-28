import type { StoreApi } from 'zustand';
import type { LoadedFiles, Reconstruction, SplatFileSource } from '../../types/colmap';
import type { UrlLoadError, UrlLoadProgress } from '../../types/manifest';
import { isReconstructionLoadPending } from '../../wasm/reconstructionLoadLifecycle';
import {
  usePointCloudStore,
  POINT_CLOUD_DEFAULT_SIZE,
  POINT_CLOUD_DEFAULT_OPACITY,
} from './pointCloudStore';
import { useUIStore } from './uiStore';
import { useTransformStore } from './transformStore';
import { useImageMetricsStore } from './imageMetricsStore';
import { getDefaultBackgroundColorForSplatLoad } from '../core/splatBackgroundPolicy';
import { withTrainedSplat } from '../core/trainedSplat';
import { isSplatColorMode } from '../core/types';
import {
  applyActiveSplatFile,
  clearActiveSplatFile,
  findSplatSourceById,
  getActiveSplatSource,
  getActiveSplatSourceId,
  getLoadedFilesWithActiveSplatSource,
  mergeRemoteSplatCatalog as mergeRemoteSplatCatalogIntoLoadedFiles,
} from '../../utils/splatFileSourcePolicy';
import { fetchDatasetResource } from '../../utils/fetchDatasetResource';
import { getFilenameFromUrl, type DownloadProgressCallback } from '../../utils/urlUtils';
import { readSceneFile, releaseUninstalledSceneFile } from '../../archive/sceneFiles';

/**
 * Fetch a splat file from a URL on demand (e.g. when switching to a lazy tile).
 * The inactivity timeout allows large downloads to continue while bytes arrive.
 * A caller signal cancels both the request and its response stream.
 */
export async function fetchRemoteSplatFile(
  url: string,
  onProgress?: DownloadProgressCallback,
  signal?: AbortSignal
): Promise<File> {
  const response = await fetchDatasetResource(url, undefined, { signal });
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new Error(`Failed to fetch splat (${response.status})`);
  }
  return readSceneFile(response, getFilenameFromUrl(url), { signal, onProgress });
}
import { classifyRegisteredPagedSplat } from '../../utils/splatPagingPolicy';
import { getSplatDownloadProgress, isSplatLoadingProgressForFile } from '../../utils/splatLoadingProgressPolicy';
import { clearUrlLoadRequestFromLocation } from '../core/urlLoadSlice';

const SPLAT_POINT_CLOUD_DEFAULT_SIZE = 1;
const SPLAT_POINT_CLOUD_DEFAULT_OPACITY = 0.2;

const trainedSplatFiles = new WeakSet<File>();

/** True when a splat File was installed by in-browser training during this session. */
export function isTrainedSplatFile(file: File | undefined): boolean {
  return file !== undefined && trainedSplatFiles.has(file);
}

// The request owns the exact catalog source, even when several tiles have the same filename.
let activeSplatDownload: { controller: AbortController; source: SplatFileSource } | null = null;

export function cancelPendingSplatLoad(): void {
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
export function rendererOwnsSplatProgress({ urlProgress, loadedFiles }: {
  urlProgress: UrlLoadProgress | null;
  loadedFiles: LoadedFiles | null;
}): boolean {
  return activeSplatDownload === null && isSplatLoadingProgressForFile(urlProgress, loadedFiles?.splatFile);
}

/** A lazy tile download is in flight: the loading indicator and its Cancel are its own. */
export function isSplatDownloadPending(): boolean {
  return activeSplatDownload !== null;
}

// The store error (shown as the DropZone toast) that the last failed splat download raised. Activating
// a splat or choosing None takes it down only while it is still the error showing: another load's
// error is not the splat's to clear.
let splatFailureError: string | null = null;

function withoutSplatFailureError({ error }: { error: string | null }): { error?: null } {
  return error !== null && error === splatFailureError ? { error: null } : {};
}

/** Switch the point cloud into a splat-visible display mode with splat defaults. */
export function applySplatPointDisplayDefaults(): void {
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
export function applySplatActivationVisuals(): void {
  const uiStore = useUIStore.getState();
  const nextBackgroundColor = getDefaultBackgroundColorForSplatLoad(uiStore.backgroundColor, true);
  if (nextBackgroundColor !== uiStore.backgroundColor) {
    uiStore.setBackgroundColor(nextBackgroundColor);
  }
  applySplatPointDisplayDefaults();
}

/** COLMAP files, a point cloud or an image gallery stay on screen without a splat. */
function hasSceneBesidesSplats(files: LoadedFiles): boolean {
  return Boolean(files.camerasFile || files.imagesFile || files.points3DFile || files.imageFiles.size);
}

/** Another listed splat the picker, the Point Cloud panel or `n` can still show: its bytes, or a URL to fetch. */
function hasOtherSplatToShow(files: LoadedFiles): boolean {
  const activeId = getActiveSplatSourceId(files);
  return (files.splatFileSources ?? []).some(source => source.id !== activeId && Boolean(source.file || source.url));
}

/** A splat-only scene with nothing else to show returns to the landing page. */
export function returnToLandingIfOnlySplat(files: LoadedFiles, clear: () => void): boolean {
  if (hasSceneBesidesSplats(files) || hasOtherSplatToShow(files)) return false;
  clear();
  clearUrlLoadRequestFromLocation();
  return true;
}

export function isSplatFileSwitchWithinLoadedDataset(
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

export interface SplatCatalogSliceHostState {
  reconstruction: Reconstruction | null;
  loadedFiles: LoadedFiles | null;
  error: string | null;
  urlLoading: boolean;
  urlLoadActive: boolean;
  urlProgress: UrlLoadProgress | null;
  urlError: UrlLoadError | null;
  setLoadedFiles: (files: LoadedFiles, options?: { noneChosen?: boolean }) => void;
  clear: () => void;
}

export interface SplatCatalogSliceState {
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
}

/**
 * "COLMAP only": the splat is deactivated (its source stays listed; re-fetchable bytes are
 * dropped), nothing is pending for it, and its loading state and failed-download toast go. The
 * splat point preset goes too: with no splat to draw it would hide the points. `keepLoadingState`
 * leaves the loading state to the dataset load or tile download that owns it.
 */
export function showColmapOnly<TState extends SplatCatalogSliceHostState & SplatCatalogSliceState>(
  set: StoreApi<TState>['setState'],
  loadedFiles: LoadedFiles,
  patch: Partial<TState> = {},
  { keepLoadingState = false } = {},
): void {
  set((state) => ({
    ...patch,
    ...withoutSplatFailureError(state),
    loadedFiles: clearActiveSplatFile(loadedFiles),
    requestedSplatSourceId: null,
    ...(keepLoadingState ? {} : { urlLoading: false, urlProgress: null, urlError: null }),
  }) as Partial<TState>);
  restorePointDisplayWithoutSplat();
}

/** Activate a splat, applying its display defaults only when no splat was showing. */
function showSplat<TState extends SplatCatalogSliceHostState & SplatCatalogSliceState>(
  set: StoreApi<TState>['setState'],
  previous: LoadedFiles,
  loadedFiles: LoadedFiles,
  sourceId: string,
  patch: Partial<TState> = {},
): void {
  set((state) => ({
    requestedSplatSourceId: sourceId,
    loadedFiles,
    splatNoneChosen: false,
    ...withoutSplatFailureError(state),
    ...patch,
  }) as Partial<TState>);
  // Read after any await: a splat that failed while this tile downloaded has already left the scene.
  if (!previous.splatFile) applySplatActivationVisuals();
}

export function createSplatCatalogSlice<
  TState extends SplatCatalogSliceHostState & SplatCatalogSliceState,
>(
  set: StoreApi<TState>['setState'],
  get: StoreApi<TState>['getState'],
  deps: {
    isDatasetSceneReplacementPending: () => boolean;
  },
): SplatCatalogSliceState {
  const { isDatasetSceneReplacementPending } = deps;

  return {
    requestedSplatSourceId: null,
    splatSelectionRevision: 0,
    splatNoneChosen: false,
    showSplatPicker: false,

    setRequestedSplatSourceId: (requestedSplatSourceId) => {
      const loadedFiles = get().loadedFiles;
      // Before any scene exists, the choice waits for the first commit; '' asks it for None.
      if (!loadedFiles) {
        set({ requestedSplatSourceId } as Partial<TState>);
        return;
      }

      if (!requestedSplatSourceId) {
        set({ requestedSplatSourceId: null } as Partial<TState>);
        return;
      }

      set({ requestedSplatSourceId } as Partial<TState>);
      // A lazy/missing source must stay pending without resetting the current scene.
      const resolved = getLoadedFilesWithActiveSplatSource(loadedFiles, requestedSplatSourceId);
      if (resolved !== loadedFiles) get().setLoadedFiles(resolved);
    },

    mergeRemoteSplatCatalog: (catalog, baseUrl) => {
      const loadedFiles = get().loadedFiles;
      if (!loadedFiles) {
        return;
      }
      set({ loadedFiles: mergeRemoteSplatCatalogIntoLoadedFiles(loadedFiles, catalog, baseUrl) } as Partial<TState>);
    },

    offerSplatPicker: () => {
      const loadedFiles = get().loadedFiles;
      if (loadedFiles?.splatFileSources?.length && !loadedFiles.splatFile) {
        set({ showSplatPicker: true } as Partial<TState>);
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
      if (!options?.restore) set({ splatSelectionRevision: get().splatSelectionRevision + 1 } as Partial<TState>);
      const rendererDecoding = rendererOwnsSplatProgress(get());
      cancelPendingSplatLoad();

      // Empty selection -> "COLMAP only". Clearing the indicator too keeps a superseded lazy
      // fetch from leaving the loading overlay stuck (nothing is left to render that would reset it).
      if (!source) {
        showColmapOnly(set, loadedFiles, { splatNoneChosen: true } as Partial<TState>);
        return;
      }
      // Already downloaded: activate immediately (and offload the previous tile). A superseded
      // download indicator is cleared, but re-selecting the splat that is already active (a
      // restored choice right after a load) keeps the renderer's progress while it decodes.
      if (source.file) {
        const rendererOwnsProgress = rendererDecoding && source.file === loadedFiles.splatFile;
        showSplat(set, loadedFiles, applyActiveSplatFile(loadedFiles, source.id, source.file), source.id,
          (rendererOwnsProgress ? {} : { urlLoading: false, urlProgress: null, urlError: null }) as Partial<TState>);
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
      set({
        urlLoading: true,
        urlProgress: getSplatDownloadProgress(splatName, 0, 0),
        urlError: null,
        splatNoneChosen: false,
      } as Partial<TState>);
      const onDownloadProgress = (loaded: number, total: number) => {
        // Ignore progress from a fetch a newer selection has superseded.
        if (signal.aborted) {
          return;
        }
        set({ urlProgress: getSplatDownloadProgress(splatName, loaded, total) } as Partial<TState>);
      };
      try {
        // Keep the original file for paging, renderer changes, reload and export.
        const file = await fetchRemoteSplatFile(source.url, onDownloadProgress, signal);
        try {
          signal.throwIfAborted();
          await classifyRegisteredPagedSplat(file, signal);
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
        } as Partial<TState>);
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
      } as Partial<TState>);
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

    setShowSplatPicker: (showSplatPicker) => set({ showSplatPicker } as Partial<TState>),
  };
}
