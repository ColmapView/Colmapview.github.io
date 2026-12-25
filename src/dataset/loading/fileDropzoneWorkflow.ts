import type { ClearAllOptions } from '../../cache';
import { clearAllCaches } from '../../cache';
import { importConfigFile } from '../../config/configuration';
import type { CommitReconstructionSceneParams, ReconstructionSourceType } from '../../store/reconstructionStore';
import type { LoadedFiles, Reconstruction, SplatFileSource } from '../../types/colmap';
import type { UrlLoadProgress } from '../../types/manifest';
import { collectImageFiles, findMissingImageFiles, hasMaskFiles } from '../../utils/imageFileUtils';
import {
  findColmapCameraImageFiles,
  findColmapFiles,
  findConfigFile,
  findSplatFileSources,
  hasColmapFiles,
  hasImageFiles,
} from '../../utils/fileClassification';
import { classifyPlyFile, type PlyCloudKind } from '../../parsers';
import { classifyPagedSplat } from '../../splat/pagedSplat';
import type { AppLogger } from '../../utils/logger';
import { appLogger } from '../../utils/logger';
import { preloadSparkModule } from '../../utils/sparkSplatRuntime';
import { carryOverSplatState, findSplatSourceById } from '../../utils/splatFileSourcePolicy';
import { getSplatLoadingProgress } from '../../utils/splatLoadingProgressPolicy';
import { isReconstructionSnapshot, type ReconstructionSource } from '../../wasm/reconstructionService';
import { getFailedImageCount } from '../../hooks/asyncImageDecode';
import { getPointFilterWarning } from './fileDropzonePointFilterWarning';
import {
  logFileDropzoneDiagnostics,
  shouldSkipMissingImageDiagnosticForSource,
} from './fileDropzoneDiagnostics';
import { runPointCloudOnlyLoad } from './fileDropzonePointCloudOnly';
import { runSplatOnlyLoad } from './fileDropzoneSplatOnly';
import { parseColmapFiles } from './fileDropzoneColmapParser';
import { buildColmapReconstruction } from './fileDropzoneReconstruction';
import { beginReconstructionLoad, markReconstructionSceneCommitted } from '../../wasm/reconstructionLoadLifecycle';
import { findDatasetViewerSettingsEntry, resolveDatasetViewerSettings } from '../../config/datasetViewerSettings';
import type { PublishedViewerState } from '../../config/publishedViewerState';
import { anySignal } from '../../utils/abortSignals';
import { prepareLocalCameraDataset, getPreparedCameraContext } from '../importers/prepareCameraDataset';
import { CAMERA_POINT_CLOUD_PATH } from '../importers/types';
import { chooseMixedCameraScene, isPathInCameraScene } from '../importers/sceneDiscovery';
import { prepareNativeMedia } from '../nativeMedia';
import { prepareManifestVideoImages } from '../video/videoFrameMedia';
import { buildMediaLayerFromBindings, buildMediaLayerFromVfs } from '../mediaCatalog';
import { createReadOnlyLocalSceneVfs, openUnposedSceneWithMounts } from '../sceneMediaActions';
import { createEmptyMediaLayer, type MediaLayer } from '../../store/sceneLayers';
import {
  createDroppedFilesMount,
  type SceneVfs,
} from '../../vfs';

type SetUrlProgress = (progress: UrlLoadProgress | null) => void;
type SetSourceInfo = {
  sourceType: ReconstructionSourceType;
  imageUrlBase: string | null;
};

type ImportConfigFile = typeof importConfigFile;
type ParseColmapFiles = typeof parseColmapFiles;
type BuildColmapReconstruction = typeof buildColmapReconstruction;
type ClearCaches = (options?: ClearAllOptions) => void;
type PreloadSplatRuntime = () => Promise<unknown>;
/**
 * Whether the Spark runtime chunk (~5MB) is worth fetching for this drop. The
 * renderer only needs it when the resolved backend is Spark, so the decision is
 * the caller's: it owns the requested backend and the live availability that
 * `shouldStartSparkSplatRuntimePreload` reads. Left unset it returns `true`,
 * because preloading a runtime that turns out to be unused only wastes
 * bandwidth, while skipping one that is needed stalls the first splat frame
 * behind the download.
 */
type ShouldPreloadSplatRuntime = (splatFile: File) => boolean;
/**
 * Records that the chunk could not be fetched. This is chronologically the
 * FIRST of the three preload attempts in the app, so it has to report failure
 * the same way the two renderer-side ones do — otherwise the backend store
 * never learns, and the notice layer waits on a download nobody is making.
 */
type OnSplatRuntimePreloadFailed = () => void;
type ClassifyPlyFile = typeof classifyPlyFile;
/**
 * Restores saved settings once the load has succeeded. A `splatSelectionRevision` replaces the load's
 * starting revision as the one splat restoration compares against: the commit ignored a choice made
 * for the scene it replaced. URL loads restore against their own captured revision instead, because a
 * URL replacement over a visible scene has no UI entry point.
 */
type OnViewerState = (state: PublishedViewerState, splatSelectionRevision?: number) => void | Promise<void>;

type PointCloudPlySource = SplatFileSource & {
  kind: 'point-cloud';
};

export interface FileDropzoneWorkflowDeps {
  showUntrackedPointCloud?: () => void;
  addNotification: (type: 'info' | 'warning', message: string, duration?: number) => void;
  buildReconstruction?: BuildColmapReconstruction;
  clearSplatPsnr?: () => void;
  clearCaches?: ClearCaches;
  delay?: (ms: number) => Promise<void>;
  getFailedImageCount?: () => number;
  getLoadedFiles: () => LoadedFiles | null;
  getSplatSelectionState?: () => { revision: number; sourceId: string | undefined };
  getMinTrackLength: () => number;
  getSourceInfo: () => SetSourceInfo;
  getUrlLoading: () => boolean;
  importConfig?: ImportConfigFile;
  onViewerState?: OnViewerState;
  logger?: AppLogger;
  parseFiles?: ParseColmapFiles;
  classifyPlyFile?: ClassifyPlyFile;
  preloadSplatRuntime?: PreloadSplatRuntime;
  shouldPreloadSplatRuntime?: ShouldPreloadSplatRuntime;
  onSplatRuntimePreloadFailed?: OnSplatRuntimePreloadFailed;
  resetView: () => void;
  setDroppedFiles: (files: Map<string, File>) => void;
  setError: (error: string | null) => void;
  /** `noneChosen`: these files commit with None, chosen while they loaded. */
  setLoadedFiles: (files: LoadedFiles, options?: { noneChosen?: boolean }) => void;
  setReconstruction: (reconstruction: Reconstruction) => void;
  setUrlLoading: (loading: boolean) => void;
  setUrlProgress: SetUrlProgress;
  setWasmReconstruction: (wasm: ReconstructionSource | null) => void;
  setMediaLayer?: (layer: MediaLayer | null) => void;
  setSceneVfs?: (vfs: SceneVfs | null) => void;
  clearSfmSession?: () => void;
  commitReconstructionScene?: (params: CommitReconstructionSceneParams) => void;
  installUnposedMediaScene?: (params: {
    sceneVfs: SceneVfs;
    mediaLayer: MediaLayer;
    sourceType: ReconstructionSourceType;
    sourceUrl?: string | null;
    sourceName?: string | null;
    splatState?: Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'>;
    droppedFiles?: Map<string, File> | null;
  }) => void;
}

export interface FileDropzoneWorkflowOptions {
  /** Reuse a job that already owns local scanning/extraction before this handoff. */
  load?: ReturnType<typeof beginReconstructionLoad>;
  /** Parent URL/preparation cancellation also applies to parsing and scene commit. */
  signal?: AbortSignal;
  initialSplatSelectionRevision?: number;
  progressRange?: { start: number; end: number };
  replaceSplatScene?: boolean;
  /**
   * Reload of the current dataset: the scene is rebuilt from its files as on a first load, discarding
   * edits, but the splat state on screen stays (remote tiles its files never contained, the active
   * splat or None), and saved settings never switch it.
   */
  reload?: boolean;
  throwOnError?: boolean;
  /** URL loads report this after their saved and shared settings have been restored. */
  deferPointFilterWarning?: boolean;
  /**
   * Awaited once parsing is done, just before these files replace the scene: a URL load settles what
   * the new scene restores (saved settings, its splat list), so the scene never appears and then jumps.
   */
  beforeSceneCommit?: () => Promise<void>;
  onSceneReplaced?: () => void;
  onViewerState?: OnViewerState;
  /** Settings that came with these files from their source; a settings file inside them wins. */
  viewerState?: PublishedViewerState;
}

/** A splat dropped onto an open scene replaces only that scene's splat; a Reload rebuilds the scene instead. */
function updateLoadedSplatFile(
  splatFile: File,
  splatFiles: File[],
  splatFileSources: SplatFileSource[],
  deps: Pick<FileDropzoneWorkflowDeps, 'addNotification' | 'clearSplatPsnr' | 'getLoadedFiles' | 'setLoadedFiles' | 'setUrlProgress'>,
  mapProgress: (localPercent: number) => number,
  log: (message: string) => void
): boolean {
  const loadedFiles = deps.getLoadedFiles();
  if (!loadedFiles) {
    return false;
  }

  deps.clearSplatPsnr?.();
  deps.setLoadedFiles({
    ...loadedFiles,
    splatFile,
    splatFiles,
    splatFileSources,
  });
  deps.setUrlProgress({
    percent: mapProgress(100),
    message: 'Splat file updated',
    currentFile: splatFile.name,
  });
  deps.addNotification('info', `Updated splat file: ${splatFile.name}`, 4000);
  log(`[Splats] Updated splat file: ${splatFile.name}`);
  return true;
}

function withoutSplatChoice(state: PublishedViewerState): PublishedViewerState {
  if (state.config.splat?.activeSourceId === undefined) return state;
  const splat = { ...state.config.splat };
  delete splat.activeSourceId;
  return { ...state, config: { ...state.config, splat } };
}

function normalizeWorkflowOptions(
  options?: { start: number; end: number } | FileDropzoneWorkflowOptions
): FileDropzoneWorkflowOptions {
  if (!options) {
    return {};
  }

  if ('start' in options && 'end' in options) {
    return { progressRange: options };
  }

  return options;
}

function getProcessingErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

function runNewSplatOnlyLoad(
  files: Map<string, File>,
  splatState: Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'>,
  deps: Pick<
    FileDropzoneWorkflowDeps,
    'clearSplatPsnr'
      | 'setDroppedFiles'
      | 'setLoadedFiles'
      | 'setReconstruction'
      | 'setWasmReconstruction'
      | 'setUrlProgress'
      | 'resetView'
  >,
  clearCaches: ClearCaches,
  mapProgress: (localPercent: number) => number,
  log: (message: string) => void
): void {
  deps.setDroppedFiles(files);
  runSplatOnlyLoad({
    ...splatState,
    mapProgress,
    setUrlProgress: deps.setUrlProgress,
    setLoadedFiles: loadedFiles => { deps.setLoadedFiles(loadedFiles); deps.setWasmReconstruction(null); },
    clearSplatPsnr: deps.clearSplatPsnr,
    clearCaches,
    setReconstruction: deps.setReconstruction,
    resetView: deps.resetView,
    log,
  });
}

async function runNewPointCloudOnlyLoad(
  files: Map<string, File>,
  pointCloudFile: File,
  deps: Pick<
    FileDropzoneWorkflowDeps,
    'addNotification'
      | 'clearSplatPsnr'
      | 'showUntrackedPointCloud'
      | 'setDroppedFiles'
      | 'setLoadedFiles'
      | 'setReconstruction'
      | 'setWasmReconstruction'
      | 'setUrlProgress'
      | 'resetView'
  >,
  clearCaches: ClearCaches,
  mapProgress: (localPercent: number) => number,
  log: (message: string) => void,
  signal?: AbortSignal,
  onSceneReplaced?: () => void,
  beforeCommit?: () => Promise<void>,
): Promise<void> {
  await runPointCloudOnlyLoad({
    signal,
    beforeCommit,
    pointCloudFile,
    mapProgress,
    setUrlProgress: deps.setUrlProgress,
    setLoadedFiles: loadedFiles => {
      onSceneReplaced?.();
      deps.setDroppedFiles(files);
      deps.setLoadedFiles(loadedFiles);
    },
    setWasmReconstruction: deps.setWasmReconstruction,
    clearSplatPsnr: deps.clearSplatPsnr,
    clearCaches,
    setReconstruction: deps.setReconstruction,
    resetView: deps.resetView,
    addNotification: deps.addNotification,
    log,
  });
  deps.showUntrackedPointCloud?.();
}

async function splitSplatAndPointCloudPlySources(
  files: Map<string, File>,
  classify: ClassifyPlyFile,
  signal: AbortSignal,
  companion?: File,
): Promise<{
  splatFileSources: SplatFileSource[];
  pointCloudPlySources: PointCloudPlySource[];
}> {
  const candidateSources = findSplatFileSources(files);
  const splatFileSources: SplatFileSource[] = [];
  const pointCloudPlySources: PointCloudPlySource[] = [];

  for (const source of candidateSources) {
    signal.throwIfAborted();
    if (source.file && source.path.toLowerCase().endsWith('.ply')) {
      const kind: PlyCloudKind = source.file === companion ? 'point-cloud' : await classify(source.file);
      if (kind === 'point-cloud') {
        pointCloudPlySources.push({ ...source, kind });
        continue;
      }
    }
    // Local and bundled sources can be switched synchronously after commit.
    // Probe them one at a time before any renderer can begin a full decode.
    if (source.file) await classifyPagedSplat(source.file, signal);
    splatFileSources.push(source);
  }

  return { splatFileSources, pointCloudPlySources };
}

export async function processFileDropzoneFiles(
  files: Map<string, File>,
  deps: FileDropzoneWorkflowDeps,
  options?: { start: number; end: number } | FileDropzoneWorkflowOptions
): Promise<boolean> {
  const normalizedOptions = normalizeWorkflowOptions(options);
  if (normalizedOptions.signal?.aborted || normalizedOptions.load?.signal.aborted) return false;
  const job = normalizedOptions.load ?? beginReconstructionLoad();
  const signal = normalizedOptions.signal
    ? anySignal([job.signal, normalizedOptions.signal]) : job.signal;
  const load = { signal, finish: job.finish, assertCurrent: () => { signal.throwIfAborted(); job.assertCurrent(); } };
  const initialSplatSelectionRevision = normalizedOptions.initialSplatSelectionRevision ?? deps.getSplatSelectionState?.().revision;
  let pendingSource: ReconstructionSource | null = null;
  let sourceInstalled = false;
  let pendingVfs: SceneVfs | null = null;
  let vfsInstalled = false;
  let keepLoadingForInitialSplat = false;
  let viewerState: PublishedViewerState | null = normalizedOptions.viewerState ?? null;
  let ignoredSplatSelectionRevision: number | undefined;
  const logger = deps.logger ?? appLogger;
  const clearCaches = deps.clearCaches ?? clearAllCaches;
  const importConfig = deps.importConfig ?? importConfigFile;
  const parseFiles = deps.parseFiles ?? parseColmapFiles;
  const buildReconstruction = deps.buildReconstruction ?? buildColmapReconstruction;
  const preloadSplatRuntime = deps.preloadSplatRuntime ?? preloadSparkModule;
  const shouldPreloadSplatRuntime = deps.shouldPreloadSplatRuntime ?? (() => true);
  const onSplatRuntimePreloadFailed = deps.onSplatRuntimePreloadFailed ?? (() => undefined);
  const classifyPly = deps.classifyPlyFile ?? classifyPlyFile;
  const getDecodeFailureCount = deps.getFailedImageCount ?? getFailedImageCount;
  const delay = deps.delay ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const {
    progressRange,
    replaceSplatScene = false,
    throwOnError = false,
    beforeSceneCommit,
    onSceneReplaced,
    onViewerState = deps.onViewerState,
  } = normalizedOptions;
  const settleBeforeCommit = async () => {
    if (!beforeSceneCommit) return;
    await beforeSceneCommit();
    load.assertCurrent();
  };

  const complete = async () => {
    load.assertCurrent();
    markReconstructionSceneCommitted(job.signal, normalizedOptions.signal);
    if (viewerState) {
      // Reload keeps the splat on screen: saved settings, the files' own included, never switch it.
      const state = normalizedOptions.reload ? withoutSplatChoice(viewerState) : viewerState;
      if (ignoredSplatSelectionRevision === undefined) await onViewerState?.(state);
      else await onViewerState?.(state, ignoredSplatSelectionRevision);
    }
    load.assertCurrent();
    return true;
  };

  const pStart = progressRange?.start ?? 0;
  const pEnd = progressRange?.end ?? 100;
  const mapProgress = (localPercent: number) => Math.round(pStart + (localPercent / 100) * (pEnd - pStart));
  let sceneReplacementReported = false;
  const reportSceneReplacement = () => {
    if (sceneReplacementReported) {
      return;
    }

    sceneReplacementReported = true;
    onSceneReplaced?.();
  };
  try {
    const selected = getPreparedCameraContext(files) ? null : await chooseMixedCameraScene([...files.keys()], signal);
    if (selected && !selected.metadataPath) files = new Map([...files].filter(([path]) => isPathInCameraScene(path,selected)));
    const prepared = await prepareLocalCameraDataset(files, { signal, metadataPath: selected?.metadataPath });
    if (prepared) files = prepared.files;
    const cameraImport = getPreparedCameraContext(files);
    const companion = cameraImport?.pointCloud && files.get(CAMERA_POINT_CLOUD_PATH);
    load.assertCurrent();
    const {
      splatFileSources,
      pointCloudPlySources,
    } = await splitSplatAndPointCloudPlySources(files, classifyPly, signal, companion);
    load.assertCurrent();
    const splatFiles = splatFileSources
      .map((source) => source.file)
      .filter((file): file is File => Boolean(file));
    let splatFile: File | undefined = splatFiles[0];
    const pointCloudFile = companion ?? pointCloudPlySources[0]?.file;
    /** A Reload keeps the splat state on screen; any other load shows the files' default. */
    const getSplatState = (current: LoadedFiles | null) => normalizedOptions.reload
      ? carryOverSplatState(current, { splatFile, splatFiles, splatFileSources })
      : { splatFile, splatFiles, splatFileSources };
    const splatRendererStartPercent = mapProgress(60);
    /**
     * After a scene commit, hand loading to the splat renderer for the splat the store committed (it may
     * re-pick the one the user requested), unless that splat was already on screen: the renderer never
     * reloads it, so a loading state for it would stay up.
     */
    const handOffCommittedSplat = (shownBefore: File | undefined) => {
      const committed = deps.getLoadedFiles();
      // An undefined splat is a committed None; only a store that reads nothing back leaves this load's pick.
      const committedSplat = committed ? committed.splatFile : splatFile;
      if (!committedSplat || committedSplat === shownBefore) {
        return;
      }
      keepLoadingForInitialSplat = true;
      deps.setUrlProgress(getSplatLoadingProgress(committedSplat, {
        startPercent: splatRendererStartPercent,
      }));
    };
    /** Replace the scene with a splat-only one; returns the splat shown until then. */
    const replaceWithSplatOnlyScene = async () => {
      await settleBeforeCommit();
      const current = deps.getLoadedFiles();
      const splatState = getSplatState(current);
      splatFile = splatState.splatFile;
      reportSceneReplacement();
      deps.setSceneVfs?.(null);
      deps.clearSfmSession?.();
      deps.setMediaLayer?.(null);
      runNewSplatOnlyLoad(files, splatState, deps, clearCaches, mapProgress, logger.info);
      return current?.splatFile;
    };

    // Head start on the Spark chunk, but only when Spark is the backend that will
    // actually render this splat. Scene3D and SplatLayer gate their own preloads
    // on the same policy; an ungated one here downloaded the whole bundle for
    // WebGPU-backed splats that never touch it. This decides nothing about when
    // the splat itself loads — that stays with the handoff below.
    if (splatFile && shouldPreloadSplatRuntime(splatFile)) {
      void preloadSplatRuntime().catch((error: unknown) => {
        // Report it, don't just log it: the renderer-side attempts read this
        // outcome to stop waiting on a download that will not arrive, and to
        // avoid re-requesting the 5 MB chunk the memo already gave up on.
        onSplatRuntimePreloadFailed();
        logger.warn(
          `[Splats] Failed to preload Spark runtime: ${error instanceof Error ? error.message : String(error)}`
        );
      });
    }

    if (!deps.getUrlLoading()) {
      deps.setUrlLoading(true);
      deps.setUrlProgress({ percent: mapProgress(0), message: 'Starting...' });
    }

    const settingsFile = findDatasetViewerSettingsEntry(files)?.[1];
    if (settingsFile) {
      viewerState = await resolveDatasetViewerSettings(files, normalizedOptions.viewerState,
        () => logger.warn('[Dataset Loader] Skipping unavailable or invalid colmapview.yaml settings.'));
      load.assertCurrent();
    }
    const configFile = settingsFile ? null : findConfigFile(files);
    let configErrorMessage: string | null = null;
    if (configFile || settingsFile) {
      if (configFile) {
        const result = await importConfig(configFile, { logErrors: true, signal: load.signal });
        load.assertCurrent();
        if (!result.applied && result.errorMessage) {
          deps.setError(result.errorMessage);
          configErrorMessage = result.errorMessage;
        }
      }

      if (!hasColmapFiles(files) && !hasImageFiles(files)) {
        let startedNewSplatScene = false;
        let splatShownBefore: File | undefined;
        if (splatFile) {
          const updatedExistingSplat = !replaceSplatScene && !normalizedOptions.reload
            && updateLoadedSplatFile(splatFile, splatFiles, splatFileSources, deps, mapProgress, logger.info);
          if (!updatedExistingSplat) {
            splatShownBefore = await replaceWithSplatOnlyScene();
            startedNewSplatScene = true;
          }
        } else if (pointCloudFile) {
          await runNewPointCloudOnlyLoad(files, pointCloudFile, deps, clearCaches, mapProgress, logger.info, load.signal,
            reportSceneReplacement, settleBeforeCommit);
          load.assertCurrent();
        }
        if (configErrorMessage && throwOnError) {
          throw new Error(configErrorMessage);
        }
        if (startedNewSplatScene && configErrorMessage === null) {
          handOffCommittedSplat(splatShownBefore);
        }
        return configErrorMessage === null ? await complete() : false;
      }
    }

    let { camerasFile, imagesFile, points3DFile, rigsFile, framesFile } = findColmapFiles(files);
    let cameraOnly = false;
    if ((!camerasFile || !imagesFile || !points3DFile) && pointCloudFile) {
      const cameraImageFiles = findColmapCameraImageFiles(files);
      if (cameraImageFiles.camerasFile && cameraImageFiles.imagesFile) {
        camerasFile = cameraImageFiles.camerasFile;
        imagesFile = cameraImageFiles.imagesFile;
        points3DFile = pointCloudFile;
        rigsFile = cameraImageFiles.rigsFile;
        framesFile = cameraImageFiles.framesFile;
      }
    }

    if (!camerasFile || !imagesFile || !points3DFile) {
      const pair = findColmapCameraImageFiles(files);
      if (pair.camerasFile && pair.imagesFile) {
        camerasFile = pair.camerasFile;
        imagesFile = pair.imagesFile;
        rigsFile = pair.rigsFile;
        framesFile = pair.framesFile;
        points3DFile = new File([new Uint8Array(8)], 'points3D.bin');
        cameraOnly = true;
      }
    }

    deps.setUrlProgress({ percent: mapProgress(5), message: 'Scanning image files...' });
    let hasMasks = hasMaskFiles(files) || Boolean(cameraImport && [...cameraImport.bindings.values()].some(binding => binding.mask));

    if (!camerasFile || !imagesFile || !points3DFile) {
      if (
        splatFile
        && !replaceSplatScene
        && !normalizedOptions.reload
        && updateLoadedSplatFile(splatFile, splatFiles, splatFileSources, deps, mapProgress, logger.info)
      ) {
        return await complete();
      }

      if (pointCloudFile && !splatFile) {
        await runNewPointCloudOnlyLoad(files, pointCloudFile, deps, clearCaches, mapProgress, logger.info, load.signal,
          () => {
            reportSceneReplacement();
            deps.setSceneVfs?.(null);
            deps.clearSfmSession?.();
            deps.setMediaLayer?.(null);
          }, settleBeforeCommit);
        load.assertCurrent();
        return await complete();
      }

      if (hasImageFiles(files)) {
        await settleBeforeCommit();
        const currentLoadedFiles = deps.getLoadedFiles();
        const splatState = getSplatState(currentLoadedFiles);
        splatFile = splatState.splatFile;
        deps.setUrlProgress({ percent: mapProgress(50), message: 'Indexing photos...' });

        await openUnposedSceneWithMounts({
          provenance: { kind: 'dropped', sourceName: null },
          initialMounts: [{ mount: createDroppedFilesMount(files, { id: `dropped-${Date.now()}` }) }],
          sourceType: deps.getSourceInfo().sourceType ?? 'local',
          splatState,
          droppedFiles: files,
          signal: load.signal,
          openUnposedFromVfs: async (vfs, openOptions) => {
            const mediaLayer = await buildMediaLayerFromVfs(vfs, { signal: openOptions.signal });
            load.assertCurrent();
            if (mediaLayer.order.length === 0 && mediaLayer.pendingVideos.length === 0) {
              throw new Error(
                mediaLayer.hasMasks
                  ? 'Drop photos or a reconstruction before adding masks.'
                  : 'No supported photos, videos, or COLMAP files found.'
              );
            }

            clearCaches({ preserveZip: true });
            deps.clearSplatPsnr?.();
            deps.setUrlProgress({ percent: mapProgress(95), message: 'Finalizing...' });
            // Retain fallback branch when callers omit installUnposedMediaScene (e.g. test/urlLoadHolds.ts).
            if (deps.installUnposedMediaScene) {
              deps.installUnposedMediaScene({
                sceneVfs: vfs,
                mediaLayer,
                sourceType: openOptions.sourceType,
                splatState: openOptions.splatState,
                droppedFiles: openOptions.droppedFiles,
              });
            } else {
              await vfs.dispose().catch(() => {});
              deps.setDroppedFiles(files);
              deps.setLoadedFiles({
                camerasFile: undefined,
                imagesFile: undefined,
                points3DFile: undefined,
                ...splatState,
                rigsFile: undefined,
                framesFile: undefined,
                imageFiles: collectImageFiles(files),
                hasMasks: mediaLayer.hasMasks,
              });
              deps.setWasmReconstruction(null);
              deps.setMediaLayer?.(mediaLayer);
            }
            deps.resetView();
            const photoCount = mediaLayer.order.length;
            const videoSuffix = mediaLayer.pendingVideos.length
              ? ` (${mediaLayer.pendingVideos.length} video(s) available to extract)`
              : '';
            deps.addNotification('info', `Loaded ${photoCount} photos${videoSuffix}`, 5000);
            reportSceneReplacement();
            return mediaLayer;
          },
        });
        handOffCommittedSplat(currentLoadedFiles?.splatFile);
        return await complete();
      }

      if (splatFile) {
        handOffCommittedSplat(await replaceWithSplatOnlyScene());
        return await complete();
      }

      throw new Error(
        'Missing required COLMAP files. Expected cameras.bin/txt, images.bin/txt, and points3D.bin/txt'
      );
    }

    let imageFiles = collectImageFiles(files);
    logger.info(`Scanned ${files.size} total files, ${imageFiles.size} image lookup keys`);

    deps.setUrlProgress({ percent: mapProgress(10), message: 'Parsing COLMAP files...' });

    const parseResult = await parseFiles({
      camerasFile,
      imagesFile,
      points3DFile,
      rigsFile,
      framesFile,
      cameraOnly,
      plyTransform: points3DFile === companion ? cameraImport?.pointCloud?.plyTransform : undefined,
      addNotification: deps.addNotification,
      log: logger.info,
      signal: load.signal,
      onProgress: phase => {
        if (!load.signal.aborted) deps.setUrlProgress({
          percent: mapProgress(phase === 'statistics' ? 30 : phase === 'snapshot' ? 40 : 15),
          message: phase === 'statistics' ? 'Computing statistics...' : phase === 'snapshot' ? 'Preparing render snapshot...' : 'Parsing COLMAP files...',
        });
      },
    });
    pendingSource = parseResult.wasmWrapper;
    load.assertCurrent();
    const nativeMedia = cameraImport ? undefined : await prepareNativeMedia(files, camerasFile, parseResult.cameras, parseResult.images, load.signal);
    const videoFrames = prepareManifestVideoImages(files, parseResult.cameras, parseResult.images);
    load.assertCurrent();
    if (nativeMedia) {
      hasMasks = [...nativeMedia.bindings.values()].some(binding => Boolean(binding.mask)) || Boolean(nativeMedia.nativeMasks?.size);
      if (nativeMedia.source.kind === 'local') {
        const localFiles = nativeMedia.source.files;
        imageFiles = new Map([...nativeMedia.bindings].flatMap(([name, binding]) => {
          const file = localFiles.get(binding.sourceImagePath);
          return file ? [[name, file], ['images/' + name, file]] as [string, File][] : [];
        }));
      }
    }

    deps.setUrlProgress({ percent: mapProgress(35), message: 'Computing statistics...' });

    const { reconstruction, pointCount } = await buildReconstruction({
      parseResult,
      rigsFile,
      framesFile,
      afterStatsComputed: () => {
        if (!load.signal.aborted) {
          deps.setUrlProgress({ percent: mapProgress(40), message: 'Processing rig data...' });
        }
      },
    });
    load.assertCurrent();

    // Worker messages already yield between parse/progress/snapshot delivery.
    // Keep the legacy paint opportunity only for work performed on this thread.
    if (!isReconstructionSnapshot(parseResult.wasmWrapper) || parseResult.wasmWrapper.service.mode !== 'worker') {
      await delay(200);
    }
    load.assertCurrent();
    await settleBeforeCommit();

    const currentSelection = deps.getSplatSelectionState?.();
    let noneChosenDuringLoad = false;
    if (currentSelection && initialSplatSelectionRevision !== undefined
      && currentSelection.revision !== initialSplatSelectionRevision) {
      // A choice made during the load carries over only when it fits these files: None, or one of
      // their sources by id, path or file name. A tile of the scene being replaced keeps the default,
      // and saved settings restore as if it had not been made.
      const { sourceId } = currentSelection;
      const chosen = sourceId ? splatFileSources.find(source => source.id === sourceId)
        ?? findSplatSourceById({ splatFileSources }, sourceId) : undefined;
      noneChosenDuringLoad = sourceId === '';
      if (noneChosenDuringLoad) splatFile = undefined;
      else if (chosen) splatFile = chosen.file;
      else ignoredSplatSelectionRevision = currentSelection.revision;
    }
    const currentLoadedFiles = deps.getLoadedFiles();
    const splatState = getSplatState(currentLoadedFiles);
    splatFile = splatState.splatFile;
    deps.setUrlProgress({ percent: mapProgress(95), message: 'Finalizing...' });

    clearCaches({ preserveZip: true });
    // Keep the previous files and WASM snapshot alive until every fallible parse/build
    // step has succeeded. Commit the full scene in one atomic store update.
    reportSceneReplacement();
    deps.clearSplatPsnr?.();
    const committedFiles: LoadedFiles = {
      cameraImport,
      nativeMedia,
      videoFrames,
      camerasFile,
      imagesFile,
      points3DFile,
      ...splatState,
      rigsFile,
      framesFile,
      imageFiles,
      hasMasks,
    };
    const { sourceType, imageUrlBase } = deps.getSourceInfo();
    const shouldAttachReadOnlyLocalVfs =
      !cameraImport
      && !nativeMedia
      && !videoFrames
      && (sourceType === 'local' || (sourceType === null && !imageUrlBase));
    const localReadOnlyVfs = shouldAttachReadOnlyLocalVfs
      ? createReadOnlyLocalSceneVfs({
          droppedFiles: files,
          imageFiles,
          provenance: { kind: 'dropped', sourceName: null },
          reconstruction,
        })
      : null;
    if (localReadOnlyVfs) {
      pendingVfs = localReadOnlyVfs.vfs;
    }
    const committedMediaLayer = localReadOnlyVfs
      ? localReadOnlyVfs.mediaLayer
      : cameraImport?.bindings.size
        ? buildMediaLayerFromBindings(cameraImport.bindings)
        : nativeMedia?.bindings.size
          ? buildMediaLayerFromBindings(nativeMedia.bindings, nativeMedia.nativeMasks)
          : createEmptyMediaLayer();
    if (deps.commitReconstructionScene) {
      deps.commitReconstructionScene({
        reconstruction,
        wasmReconstruction: parseResult.wasmWrapper,
        reconstructionOrigin: 'imported',
        loadedFiles: committedFiles,
        droppedFiles: files,
        sceneVfs: localReadOnlyVfs?.vfs ?? null,
        mediaLayer: committedMediaLayer,
        sfmSessionLayer: null,
        noneChosen: noneChosenDuringLoad,
      });
      sourceInstalled = true;
      vfsInstalled = true;
    } else {
      deps.setSceneVfs?.(localReadOnlyVfs?.vfs ?? null);
      if (deps.setSceneVfs) vfsInstalled = true;
      deps.clearSfmSession?.();
      deps.setDroppedFiles(files);
      // These files carry the None chosen while they loaded, so share links and publications record it.
      if (noneChosenDuringLoad) deps.setLoadedFiles(committedFiles, { noneChosen: true });
      else deps.setLoadedFiles(committedFiles);
      deps.setWasmReconstruction(parseResult.wasmWrapper);
      sourceInstalled = true;
      deps.setReconstruction(reconstruction);
      deps.setMediaLayer?.(committedMediaLayer);
    }
    deps.resetView();
    if (cameraImport?.pointCloud || points3DFile === pointCloudFile) deps.showUntrackedPointCloud?.();
    if (cameraImport) {
      const omitted = cameraImport.metadataFrameCount - cameraImport.bindings.size;
      const skippedSettings=cameraImport.diagnostics.some(diagnostic=>diagnostic.code==='UNAVAILABLE_SETTINGS');
      deps.addNotification(omitted || skippedSettings ? 'warning' : 'info', `Imported ${cameraImport.bindings.size} posed photos (${cameraImport.selection.schema})${omitted ? `; ${omitted} missing or unregistered views omitted` : ''}${skippedSettings ? '; optional view settings skipped' : ''}.`, 7000);
      for (const diagnostic of cameraImport.diagnostics) {
        if (diagnostic.code === 'AMBIGUOUS_POINT_CLOUD') deps.addNotification('warning', diagnostic.message, 7000);
      }
    }
    if (nativeMedia?.diagnostics.length) {
      const ambiguousPhotos = nativeMedia.diagnostics.filter(item => item.code.startsWith('AMBIGUOUS') && item.code !== 'AMBIGUOUS_MASK_PATH').length;
      const ambiguousMasks = nativeMedia.diagnostics.filter(item => item.code === 'AMBIGUOUS_MASK_PATH').length;
      if (ambiguousPhotos) deps.addNotification('warning', `${ambiguousPhotos} ambiguous photo paths were left unbound. Provide an image_mapping.csv to identify the original photos.`, 7000);
      if (ambiguousMasks) deps.addNotification('warning', `${ambiguousMasks} ambiguous mask paths were left unbound.`, 7000);
      const missing = nativeMedia.diagnostics.filter(item => item.code === 'MISSING_IMAGE').length;
      if (missing) {
        const maskHint = hasMasks ? ' Masks are matched; choose Show: Mask in the gallery to view them.' : '';
        deps.addNotification('warning', `Loaded camera geometry; ${nativeMedia.bindings.size}/${nativeMedia.metadataFrameCount} photos matched.${maskHint} Supply the missing images or an image_mapping.csv to enable all photo previews and photo export.`, 9000);
      }
    }

    logger.info(
      `Loaded: ${parseResult.cameras.size} cameras, ${parseResult.images.size} images, ${pointCount.toLocaleString()} points`
    );

    logFileDropzoneDiagnostics(
      findMissingImageFiles(parseResult.images, imageFiles),
      getDecodeFailureCount(),
      logger.warn,
      { skipMissingImageDiagnostic: shouldSkipMissingImageDiagnosticForSource({ sourceType, imageUrlBase }) }
    );
    handOffCommittedSplat(currentLoadedFiles?.splatFile);
    const completed = await complete();
    if (!normalizedOptions.deferPointFilterWarning) {
      const warning = getPointFilterWarning({ minTrackLength: deps.getMinTrackLength(), pointCount,
        wasmTrackLengths: parseResult.wasmWrapper?.getTrackLengths() ?? null,
        points3D: parseResult.wasmWrapper ? undefined : parseResult.points3D?.values() });
      if (warning) deps.addNotification('warning', warning.message);
    }
    return completed;
  } catch (err) {
    if (load.signal.aborted || (err instanceof Error && err.name === 'AbortError')) return false;
    logger.error('Error processing files:', err);
    const errorMessage = getProcessingErrorMessage(err);
    deps.setError(errorMessage);
    if (throwOnError) {
      throw err instanceof Error ? err : new Error(errorMessage);
    }
    return false;
  } finally {
    if (!sourceInstalled) pendingSource?.dispose();
    if (!vfsInstalled && pendingVfs) void pendingVfs.dispose().catch(() => {});
    if (!keepLoadingForInitialSplat && !load.signal.aborted) {
      deps.setUrlLoading(false);
    }
    load.finish();
  }
}
