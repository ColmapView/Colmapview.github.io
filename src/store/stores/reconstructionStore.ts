import { create } from 'zustand';
import type { Reconstruction, LoadedFiles } from '../../types/colmap';
import type { ReconstructionSource } from '../../reconstruction/reconstructionService';
import { isReconstructionSnapshot } from '../../reconstruction/reconstructionService';
import { cancelPendingReconstructionLoad, hasReconstructionSceneCommitted, isReconstructionLoadPending } from '../../wasm/reconstructionLoadLifecycle';
import { clearActiveZipArchive } from '../../archive/zipArchiveState';
import type { ColmapManifest } from '../../types/manifest';
import type { PublishedViewerState } from '../../types/viewerConfig';
import { useUIStore } from './uiStore';
import { useSplatBackendStore } from './splatBackendStore';
import { useImageMetricsStore } from './imageMetricsStore';
import { shouldPageSplat } from '../../utils/splatPagingPolicy';
import { useTransformStore } from './transformStore';
import { useDeletionStore } from './deletionStore';
import { useCameraStore } from './cameraStore';
import { resetSceneDomainStores } from './resetSceneDomainStores';
import { getAutoCameraScale } from '../../utils/cameraAutoScale';
import { getModelPointCount } from '../../wasm/modelPointCount';
import { getImageWorldPosition } from '../../utils/colmapTransforms';
import { getDefaultBackgroundColorForSplatLoad } from '../core/splatBackgroundPolicy';
import type { SceneVfs, VfsPath } from '../../vfs/types';
import type { SfmBakedCopyInfo, SfmCommitResult } from '../../types/sfm';
import {
  invalidateSfmSessionExtendability,
  markMediaDeleted,
  markMediaRegistration,
  pruneDeletedFromSfmSession,
  setMediaEffectiveCopy,
  type MediaLayer,
  type SfmSessionLayer,
} from '../core/sceneLayers';
import {
  clearActiveSplatFile,
  getLoadedFilesWithActiveSplatSource,
  loadedFilesHaveSplatData,
} from '../../utils/splatFileSourcePolicy';
import { getSplatRendererRequirement } from '../../utils/splatFilePolicy';
import { syncSceneFiles } from '../../archive/sceneFiles';
import { dismissDatasetTimeoutWarnings } from './datasetTimeoutWarnings';
import { updateObservationIntegrityNotification } from './observationIntegrityNotification';
import { readHubViewerUrl } from '../../utils/hubViewerLaunch';
import {
  clearUrlLoadRequestFromLocation,
  createUrlLoadSlice,
  hasUrlToLoad,
  type UrlLoadSliceState,
} from '../core/urlLoadSlice';
import {
  applySplatPointDisplayDefaults,
  cancelPendingSplatLoad,
  createSplatCatalogSlice,
  getPublicationSplatSource,
  isSplatDownloadPending,
  isSplatFileSwitchWithinLoadedDataset,
  isTrainedSplatFile,
  rendererOwnsSplatProgress,
  restorePointDisplayWithoutSplat,
  returnToLandingIfOnlySplat,
  showColmapOnly,
  type SplatCatalogSliceState,
} from './splatCatalogController';

export {
  clearUrlLoadRequestFromLocation,
  hasUrlToLoad,
  getPublicationSplatSource,
  isSplatDownloadPending,
  isTrainedSplatFile,
  restorePointDisplayWithoutSplat,
};

/** Effective baked-copy update applied to a MediaEntry when SfM commits. Alias for SfmBakedCopyInfo. */
export type MediaEffectiveCopyUpdate = SfmBakedCopyInfo;

/** Source type for loaded reconstruction */
export type ReconstructionSourceType = 'local' | 'url' | 'manifest' | 'zip' | null;

/** Origin of the active sparse reconstruction, if one is loaded. */
export type ReconstructionOrigin = 'imported' | 'websfm';

export interface CommitReconstructionSceneParams {
  reconstruction: Reconstruction;
  wasmReconstruction: ReconstructionSource | null;
  reconstructionOrigin?: ReconstructionOrigin;
  loadedFiles: LoadedFiles;
  droppedFiles?: Map<string, File> | null;
  source?: {
    type: ReconstructionSourceType;
    url?: string | null;
    imageUrlBase?: string | null;
    maskUrlBase?: string | null;
    manifest?: ColmapManifest | null;
    imageNameToUrl?: Record<string, string> | null;
    sourceName?: string | null;
  };
  sceneVfs?: SceneVfs | null;
  mediaLayer?: MediaLayer | null;
  sfmSessionLayer?: SfmSessionLayer | null;
  noneChosen?: boolean;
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

function applyAutoCameraScale(reconstruction: Reconstruction): void {
  const size = getAutoCameraScale(
    Array.from(reconstruction.images.values(), (image) => getImageWorldPosition(image).toArray())
  );
  if (!size) return;
  const camera = useCameraStore.getState();
  camera.setCameraScaleFactor(size.factor);
  camera.setCameraScale(size.scale);
}

function disposeSceneVfs(
  prevVfs: SceneVfs | null,
  nextVfs: SceneVfs | null,
  currentEpoch: number,
  forceBump = false,
): number {
  if (prevVfs && prevVfs !== nextVfs) {
    void prevVfs.dispose().catch(() => {});
  }
  return forceBump || (prevVfs !== null && prevVfs !== nextVfs) ? currentEpoch + 1 : currentEpoch;
}

function disposeReplacedWasm(
  oldWasm: ReconstructionSource | null,
  nextWasm: ReconstructionSource | null,
): void {
  const sharesService = isReconstructionSnapshot(oldWasm) && isReconstructionSnapshot(nextWasm)
    && oldWasm.service === nextWasm.service;
  if (oldWasm && oldWasm !== nextWasm && !sharesService) {
    oldWasm.dispose();
  }
}

function resolveIncomingLoadedFiles(
  loadedFiles: LoadedFiles,
  previousLoadedFiles: LoadedFiles | null,
  requestedSplatSourceId: string | null,
): {
  resolvedLoadedFiles: LoadedFiles;
  hasSplatFile: boolean;
  isActiveSplatFileSwitch: boolean;
} {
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
  return { resolvedLoadedFiles, hasSplatFile, isActiveSplatFileSwitch };
}

function applyLoadedFilesVisualSideEffects(
  resolvedLoadedFiles: LoadedFiles,
  hasSplatFile: boolean,
  isActiveSplatFileSwitch: boolean,
): void {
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
    restorePointDisplayWithoutSplat();
  }
  if (!isActiveSplatFileSwitch) {
    useTransformStore.getState().resetSplatTransform();
  }
}

// Pre-compute at module load to show loading indicator immediately
const initialUrlLoading = hasUrlToLoad();

export interface ReconstructionState extends UrlLoadSliceState, SplatCatalogSliceState {
  reconstruction: Reconstruction | null;
  wasmReconstruction: ReconstructionSource | null;
  reconstructionOrigin: ReconstructionOrigin | null;
  sceneVfs: SceneVfs | null;
  /** Monotonic counter bumped only when a non-null sceneVfs is replaced or the scene is reset. */
  vfsEpoch: number;
  mediaLayer: MediaLayer | null;
  sfmSessionLayer: SfmSessionLayer | null;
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

  /** Monotonic scene lifecycle counter; only bumped when a scene is replaced or cleared. */
  sceneGeneration: number;
  /** Committed edits since the current dataset was loaded. Not persisted. */
  reconstructionEditRevision: number;
  /** Without `{ edited: true }` this is a scene load: the edit revision resets, pending deletion marks are cleared and the scene transform returns to identity. Pass `{ sameScene: true }` when replacing the geometry inside the same scene (e.g. fresh SfM/Keystone commit) so `sceneGeneration` stays stable. */
  setReconstruction: (rec: Reconstruction, options?: { edited?: boolean; sameScene?: boolean }) => void;
  setWasmReconstruction: (wasm: ReconstructionSource | null) => void;
  setSceneVfs: (vfs: SceneVfs | null) => void;
  setMediaLayer: (layer: MediaLayer | null) => void;
  /** Atomically attach/replace sceneVfs, mediaLayer, and optionally mark loadedFiles.hasMasks=true. Does not bump sceneGeneration. */
  attachVfsAndMedia: (vfs: SceneVfs | null, mediaLayer: MediaLayer | null, options?: { hasMasks?: boolean }) => void;
  setSfmSessionLayer: (session: SfmSessionLayer | null) => void;
  invalidateSfmExtendability: (reason: string) => void;
  markMediaEntriesDeleted: (paths: Iterable<VfsPath>) => void;
  markDeletedMediaPaths: (deletedImageNames: readonly string[]) => void;
  /** Atomically commit a full reconstruction scene in a single Zustand set notification. */
  commitReconstructionScene: (params: CommitReconstructionSceneParams) => void;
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
  reconstructionOrigin: null,
  sceneVfs: null,
  vfsEpoch: 0,
  mediaLayer: null,
  sfmSessionLayer: null,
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

  ...createUrlLoadSlice(set, get, { initialUrlLoading, cancelPendingSplatLoad }),
  ...createSplatCatalogSlice(set, get, { isDatasetSceneReplacementPending }),

  setReconstruction: (reconstruction, options) => {
    // Note: wasmReconstruction is managed separately via setWasmReconstruction
    // The caller should call setWasmReconstruction BEFORE setReconstruction
    // to ensure the WASM wrapper is kept alive for the fast rendering path
    const prevOrigin = get().reconstructionOrigin;
    const preserveOrigin =
      prevOrigin === 'websfm' &&
      (Boolean(options?.edited) || get().reconstruction === reconstruction);
    set({
      reconstruction,
      reconstructionOrigin: preserveOrigin ? 'websfm' : 'imported',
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
    disposeReplacedWasm(get().wasmReconstruction, wasmReconstruction);
    set({ wasmReconstruction });
  },

  setSceneVfs: (vfs) => {
    const prev = get();
    const nextVfsEpoch = disposeSceneVfs(prev.sceneVfs, vfs, prev.vfsEpoch);
    set({ sceneVfs: vfs, vfsEpoch: nextVfsEpoch });
  },

  setMediaLayer: (mediaLayer) => set({ mediaLayer }),

  attachVfsAndMedia: (vfs, mediaLayer, options) => {
    const prev = get();
    const nextVfsEpoch = disposeSceneVfs(prev.sceneVfs, vfs, prev.vfsEpoch);
    const shouldSetHasMasks = Boolean(options?.hasMasks && prev.loadedFiles && !prev.loadedFiles.hasMasks);
    set({
      sceneVfs: vfs,
      vfsEpoch: nextVfsEpoch,
      mediaLayer,
      ...(shouldSetHasMasks ? { loadedFiles: { ...prev.loadedFiles!, hasMasks: true } } : {}),
    });
  },

  setSfmSessionLayer: (sfmSessionLayer) => set({ sfmSessionLayer }),

  invalidateSfmExtendability: (reason) => {
    const current = get().sfmSessionLayer;
    const next = invalidateSfmSessionExtendability(current, reason);
    if (next !== current) {
      set({ sfmSessionLayer: next });
    }
  },

  markMediaEntriesDeleted: (paths) => {
    const deletedPaths = paths instanceof Set ? paths : new Set(paths);
    if (deletedPaths.size === 0) return;
    const { mediaLayer, sfmSessionLayer } = get();
    if (!mediaLayer && !sfmSessionLayer) return;
    const nextMediaLayer = mediaLayer ? markMediaDeleted(mediaLayer, deletedPaths) : null;
    const nextSession = pruneDeletedFromSfmSession(sfmSessionLayer, deletedPaths);
    if (nextMediaLayer === mediaLayer && nextSession === sfmSessionLayer) return;
    set({
      mediaLayer: nextMediaLayer,
      sfmSessionLayer: nextSession,
    });
  },

  markDeletedMediaPaths: (deletedImageNames) => {
    if (deletedImageNames.length === 0) return;
    const { mediaLayer } = get();
    if (!mediaLayer) return;
    const nameSet = new Set(deletedImageNames);
    const deletedPaths = new Set<VfsPath>();
    for (const [path, entry] of mediaLayer.entries) {
      if (nameSet.has(entry.registeredName) || (entry.effectiveName !== undefined && nameSet.has(entry.effectiveName))) {
        deletedPaths.add(path);
      }
    }
    if (deletedPaths.size === 0) return;
    get().markMediaEntriesDeleted(deletedPaths);
  },

  commitReconstructionScene: ({
    reconstruction,
    wasmReconstruction,
    reconstructionOrigin = 'imported',
    loadedFiles,
    droppedFiles,
    source,
    sceneVfs = null,
    mediaLayer = null,
    sfmSessionLayer = null,
    noneChosen,
  }) => {
    cancelPendingSplatLoad();
    const prev = get();
    if (prev.loadedFiles?.videoFrames !== loadedFiles.videoFrames) {
      prev.loadedFiles?.videoFrames?.dispose();
    }
    disposeReplacedWasm(prev.wasmReconstruction, wasmReconstruction);
    const nextVfsEpoch = disposeSceneVfs(prev.sceneVfs, sceneVfs, prev.vfsEpoch);

    if (source && readHubViewerUrl() && (!source.url || prev.sourceType !== null && source.url !== prev.sourceUrl)) {
      clearUrlLoadRequestFromLocation();
    }

    const { resolvedLoadedFiles, hasSplatFile, isActiveSplatFileSwitch } = resolveIncomingLoadedFiles(
      loadedFiles,
      prev.loadedFiles,
      prev.requestedSplatSourceId,
    );
    applyLoadedFilesVisualSideEffects(resolvedLoadedFiles, hasSplatFile, isActiveSplatFileSwitch);

    const hasDroppedFiles = droppedFiles !== undefined;
    const nextSourceViewerState = hasDroppedFiles
      ? (prev.sourceViewerState?.files === droppedFiles ? prev.sourceViewerState : null)
      : prev.sourceViewerState;
    const baseNoneChosen = hasDroppedFiles && prev.droppedFiles !== droppedFiles ? false : prev.splatNoneChosen;
    const nextNoneChosen = !hasSplatFile && (prev.requestedSplatSourceId === '' || noneChosen === true || baseNoneChosen);

    set({
      reconstruction,
      wasmReconstruction,
      reconstructionOrigin,
      sceneGeneration: prev.sceneGeneration + 1,
      reconstructionEditRevision: 0,
      loadedFiles: resolvedLoadedFiles,
      requestedSplatSourceId: null,
      splatNoneChosen: nextNoneChosen,
      ...(hasDroppedFiles ? { droppedFiles, sourceViewerState: nextSourceViewerState } : {}),
      ...(source ? {
        sourceType: source.type,
        sourceUrl: source.url ?? null,
        imageUrlBase: source.imageUrlBase ?? null,
        maskUrlBase: source.maskUrlBase ?? null,
        sourceManifest: source.manifest ?? null,
        imageNameToUrl: source.imageNameToUrl ?? null,
        sourceName: source.sourceName ?? null,
      } : {}),
      sceneVfs,
      vfsEpoch: nextVfsEpoch,
      mediaLayer,
      sfmSessionLayer,
      loading: false,
      progress: 100,
      error: null,
    });

    updateObservationIntegrityNotification(reconstruction.observationIntegrity, true);
    useDeletionStore.getState().clearPendingDeletions();
    useTransformStore.getState().resetTransform();
    applyAutoCameraScale(reconstruction);
  },

  installUnposedMediaScene: ({ sceneVfs, mediaLayer, sourceType, sourceUrl = null, sourceName = null, splatState, droppedFiles = null }) => {
    cancelPendingSplatLoad();
    const prev = get();
    const oldWasm = prev.wasmReconstruction;
    if (oldWasm) {
      oldWasm.dispose();
    }
    const nextVfsEpoch = disposeSceneVfs(prev.sceneVfs, sceneVfs, prev.vfsEpoch);
    if (sourceType !== 'zip') {
      clearActiveZipArchive();
    }
    if (readHubViewerUrl() && (!sourceUrl || prev.sourceType !== null && sourceUrl !== prev.sourceUrl)) {
      clearUrlLoadRequestFromLocation();
    }
    resetSceneDomainStores({
      resetTransform: true,
      resetSplatTransform: true,
      clearPendingDeletions: true,
      clearImageMetrics: true,
      closeContextMenus: true,
    });
    updateObservationIntegrityNotification();
    set({
      reconstruction: null,
      sceneGeneration: get().sceneGeneration + 1,
      reconstructionEditRevision: 0,
      wasmReconstruction: null,
      reconstructionOrigin: null,
      sfmSessionLayer: null,
      droppedFiles,
      sourceViewerState: null,
      sceneVfs,
      vfsEpoch: nextVfsEpoch,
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
      const dimsByImageName = new Map<string, { width: number; height: number }>();
      for (const img of reconstruction.images.values()) {
        const cam = reconstruction.cameras.get(img.cameraId);
        if (cam && cam.width > 0 && cam.height > 0) {
          dimsByImageName.set(img.name, { width: cam.width, height: cam.height });
        }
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
          const isRegistered = registeredSet.has(path);
          const nextStatus = isRegistered ? 'registered' : 'unregistered';
          const dims = isRegistered
            ? (dimsByImageName.get(entry.registeredName) ??
              (entry.effectiveName ? dimsByImageName.get(entry.effectiveName) : undefined))
            : undefined;
          const dimsChanged = dims !== undefined && (entry.width !== dims.width || entry.height !== dims.height);
          if (entry.registrationStatus !== nextStatus || dimsChanged) {
            entries.set(path, {
              ...entry,
              registrationStatus: nextStatus,
              ...(dimsChanged ? { width: dims.width, height: dims.height } : {}),
            });
            changed = true;
          }
        }
        if (changed) {
          nextMediaLayer = { ...nextMediaLayer, entries };
        }
      } else {
        const registeredSet = new Set(commit.registeredPaths);
        nextMediaLayer = markMediaRegistration(nextMediaLayer, registeredSet);
        const entries = new Map(nextMediaLayer.entries);
        let dimsChangedAny = false;
        for (const [path, entry] of entries) {
          if (!registeredSet.has(path)) continue;
          const dims =
            dimsByImageName.get(entry.registeredName) ??
            (entry.effectiveName ? dimsByImageName.get(entry.effectiveName) : undefined);
          if (dims && (entry.width !== dims.width || entry.height !== dims.height)) {
            entries.set(path, { ...entry, width: dims.width, height: dims.height });
            dimsChangedAny = true;
          }
        }
        if (dimsChangedAny) {
          nextMediaLayer = { ...nextMediaLayer, entries };
        }
      }
    }

    const prevLoadedFiles = get().loadedFiles;
    const hadSplat = Boolean(prevLoadedFiles?.splatFile);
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

    const prev = get();
    cancelPendingSplatLoad();
    if (prev.loadedFiles?.videoFrames !== nextLoadedFiles.videoFrames) {
      prev.loadedFiles?.videoFrames?.dispose();
    }
    disposeReplacedWasm(prev.wasmReconstruction, wasmReconstruction);

    const { resolvedLoadedFiles, hasSplatFile, isActiveSplatFileSwitch } = resolveIncomingLoadedFiles(
      nextLoadedFiles,
      prev.loadedFiles,
      prev.requestedSplatSourceId,
    );
    applyLoadedFilesVisualSideEffects(resolvedLoadedFiles, hasSplatFile, isActiveSplatFileSwitch);
    if (isExtend && savedSplatTransform) {
      useTransformStore.getState().setSplatTransform(savedSplatTransform);
    } else if (!isExtend && hadSplat) {
      useTransformStore.getState().resetSplatTransform();
      restorePointDisplayWithoutSplat();
    }

    const nextNoneChosen = !hasSplatFile && (prev.requestedSplatSourceId === '' || prev.splatNoneChosen);
    set({
      reconstruction,
      wasmReconstruction,
      reconstructionOrigin: 'websfm',
      reconstructionEditRevision: isExtend ? prev.reconstructionEditRevision + 1 : 0,
      loadedFiles: resolvedLoadedFiles,
      requestedSplatSourceId: null,
      splatNoneChosen: nextNoneChosen,
      sfmSessionLayer: sessionLayer,
      mediaLayer: nextMediaLayer,
      sourceType: prev.sourceType ?? 'local',
      loading: false,
      progress: 100,
      error: null,
    });

    updateObservationIntegrityNotification(reconstruction.observationIntegrity, !isExtend);
    if (!isExtend) {
      useDeletionStore.getState().clearPendingDeletions();
      useTransformStore.getState().resetTransform();
      applyAutoCameraScale(reconstruction);
    }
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
      set({ wasmReconstruction: null });
    }
    const { resolvedLoadedFiles, hasSplatFile, isActiveSplatFileSwitch } = resolveIncomingLoadedFiles(
      loadedFiles,
      previousLoadedFiles,
      get().requestedSplatSourceId,
    );
    applyLoadedFilesVisualSideEffects(resolvedLoadedFiles, hasSplatFile, isActiveSplatFileSwitch);

    set({
      loadedFiles: resolvedLoadedFiles,
      // Every commit consumes the request, None ('') included.
      requestedSplatSourceId: null,
      // A Reload keeps None on screen; another dataset's files arrive with no choice (setDroppedFiles)
      // unless None was chosen while they loaded.
      splatNoneChosen: !hasSplatFile && (get().requestedSplatSourceId === '' || options?.noneChosen === true || get().splatNoneChosen),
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
    const prev = get();
    const oldWasm = prev.wasmReconstruction;
    if (oldWasm) {
      oldWasm.dispose();
    }
    const nextVfsEpoch = disposeSceneVfs(prev.sceneVfs, null, prev.vfsEpoch, true);
    set({
      reconstruction: null,
      sceneGeneration: prev.sceneGeneration + 1,
      reconstructionEditRevision: 0,
      wasmReconstruction: null,
      reconstructionOrigin: null,
      sceneVfs: null,
      vfsEpoch: nextVfsEpoch,
      mediaLayer: null,
      sfmSessionLayer: null,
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
    resetSceneDomainStores({
      resetSplatTransform: true,
      clearPendingDeletions: true,
    });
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

export const selectCameraCount = (state: ReconstructionState) =>
  state.reconstruction?.cameras.size ?? 0;
