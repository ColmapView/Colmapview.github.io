import type { ClearAllOptions } from '../../cache';
import { clearAllCaches } from '../../cache';
import { importConfigFile } from '../../config/configuration';
import type { CommitReconstructionSceneParams, ReconstructionSourceType } from '../../store/stores/reconstructionStore';
import type { LoadedFiles, Reconstruction } from '../../types/colmap';
import type { UrlLoadProgress } from '../../types/manifest';
import { collectImageFiles, findMissingImageFiles, hasMaskFiles } from '../../utils/imageFileUtils';
import {
  findColmapCameraImageFiles,
  findColmapFiles,
  findConfigFile,
  hasColmapFiles,
  hasImageFiles,
} from '../../utils/fileClassification';
import { classifyPlyFile } from '../../parsers';
import type { AppLogger } from '../../utils/logger';
import { appLogger } from '../../utils/logger';
import { preloadSparkModule } from '../../utils/sparkSplatRuntime';
import { carryOverSplatState, findSplatSourceById } from '../../utils/splatFileSourcePolicy';
import { getSplatLoadingProgress } from '../../utils/splatLoadingProgressPolicy';
import { isReconstructionSnapshot, type ReconstructionSource } from '../../reconstruction/reconstructionService';
import { getFailedImageCount } from '../../utils/asyncImageDecode';
import { getPointFilterWarning } from './fileDropzonePointFilterWarning';
import {
  logFileDropzoneDiagnostics,
  shouldSkipMissingImageDiagnosticForSource,
} from './fileDropzoneDiagnostics';
import { parseColmapFiles } from './fileDropzoneColmapParser';
import { buildColmapReconstruction } from './fileDropzoneReconstruction';
import { beginReconstructionLoad, markReconstructionSceneCommitted } from '../../wasm/reconstructionLoadLifecycle';
import { findDatasetViewerSettingsEntry, resolveDatasetViewerSettings } from '../../config/datasetViewerSettings';
import type { PublishedViewerState } from '../../types/viewerConfig';
import { anySignal } from '../../utils/abortSignals';
import { prepareNativeMedia } from '../nativeMedia';
import { prepareManifestVideoImages } from '../video/videoFrameMedia';
import { buildMediaLayerFromBindings } from '../mediaCatalog';
import { createReadOnlyLocalSceneVfs } from '../sceneMediaActions';
import { createEmptyMediaLayer, type MediaLayer } from '../../store/core/sceneLayers';
import type { SceneVfs } from '../../vfs';
import { discoverAndPrepareCameraImport, emitCameraAndNativeMediaNotifications } from './fileDropzoneCameraImport';
import {
  runNewPointCloudOnlyLoad,
  runNewSplatOnlyLoad,
  splitSplatAndPointCloudPlySources,
  updateLoadedSplatFile,
  withoutSplatChoice,
} from './fileDropzoneSplatMerge';
import { openDroppedUnposedMediaScene } from './fileDropzoneUnposedLoad';

type SetUrlProgress = (progress: UrlLoadProgress | null) => void;
type SetSourceInfo = { sourceType: ReconstructionSourceType; imageUrlBase: string | null };
type ImportConfigFile = typeof importConfigFile;
type ParseColmapFiles = typeof parseColmapFiles;
type BuildColmapReconstruction = typeof buildColmapReconstruction;
type ClearCaches = (options?: ClearAllOptions) => void;
type PreloadSplatRuntime = () => Promise<unknown>;
type ShouldPreloadSplatRuntime = (splatFile: File) => boolean;
type OnSplatRuntimePreloadFailed = () => void;
type ClassifyPlyFile = typeof classifyPlyFile;
type OnViewerState = (state: PublishedViewerState, splatSelectionRevision?: number) => void | Promise<void>;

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
  load?: ReturnType<typeof beginReconstructionLoad>;
  signal?: AbortSignal;
  initialSplatSelectionRevision?: number;
  progressRange?: { start: number; end: number };
  replaceSplatScene?: boolean;
  reload?: boolean;
  throwOnError?: boolean;
  deferPointFilterWarning?: boolean;
  beforeSceneCommit?: () => Promise<void>;
  onSceneReplaced?: () => void;
  onViewerState?: OnViewerState;
  viewerState?: PublishedViewerState;
}

function normalizeWorkflowOptions(
  options?: { start: number; end: number } | FileDropzoneWorkflowOptions,
): FileDropzoneWorkflowOptions {
  if (!options) return {};
  if ('start' in options && 'end' in options) return { progressRange: options };
  return options;
}

function getProcessingErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

export async function processFileDropzoneFiles(
  files: Map<string, File>,
  deps: FileDropzoneWorkflowDeps,
  options?: { start: number; end: number } | FileDropzoneWorkflowOptions,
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
  const delay = deps.delay ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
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
    if (sceneReplacementReported) return;
    sceneReplacementReported = true;
    onSceneReplaced?.();
  };

  try {
    const preparedCamera = await discoverAndPrepareCameraImport(files, signal);
    files = preparedCamera.files;
    const { cameraImport, companion } = preparedCamera;
    load.assertCurrent();

    const { splatFileSources, pointCloudPlySources } = await splitSplatAndPointCloudPlySources(
      files,
      classifyPly,
      signal,
      companion,
    );
    load.assertCurrent();
    const splatFiles = splatFileSources.map((source) => source.file).filter((file): file is File => Boolean(file));
    let splatFile: File | undefined = splatFiles[0];
    const pointCloudFile = companion ?? pointCloudPlySources[0]?.file;
    const getSplatState = (current: LoadedFiles | null) => normalizedOptions.reload
      ? carryOverSplatState(current, { splatFile, splatFiles, splatFileSources })
      : { splatFile, splatFiles, splatFileSources };
    const splatRendererStartPercent = mapProgress(60);
    const handOffCommittedSplat = (shownBefore: File | undefined) => {
      const committed = deps.getLoadedFiles();
      const committedSplat = committed ? committed.splatFile : splatFile;
      if (!committedSplat || committedSplat === shownBefore) return;
      keepLoadingForInitialSplat = true;
      deps.setUrlProgress(getSplatLoadingProgress(committedSplat, { startPercent: splatRendererStartPercent }));
    };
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

    if (splatFile && shouldPreloadSplatRuntime(splatFile)) {
      void preloadSplatRuntime().catch((error: unknown) => {
        onSplatRuntimePreloadFailed();
        logger.warn(`[Splats] Failed to preload Spark runtime: ${error instanceof Error ? error.message : String(error)}`);
      });
    }

    if (!deps.getUrlLoading()) {
      deps.setUrlLoading(true);
      deps.setUrlProgress({ percent: mapProgress(0), message: 'Starting...' });
    }

    const settingsFile = findDatasetViewerSettingsEntry(files)?.[1];
    if (settingsFile) {
      viewerState = await resolveDatasetViewerSettings(
        files,
        normalizedOptions.viewerState,
        () => logger.warn('[Dataset Loader] Skipping unavailable or invalid colmapview.yaml settings.'),
      );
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
          await runNewPointCloudOnlyLoad(
            files, pointCloudFile, deps, clearCaches, mapProgress, logger.info,
            load.signal, reportSceneReplacement, settleBeforeCommit,
          );
          load.assertCurrent();
        }
        if (configErrorMessage && throwOnError) throw new Error(configErrorMessage);
        if (startedNewSplatScene && configErrorMessage === null) handOffCommittedSplat(splatShownBefore);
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
    let hasMasks = hasMaskFiles(files) || Boolean(cameraImport && [...cameraImport.bindings.values()].some((binding) => binding.mask));

    if (!camerasFile || !imagesFile || !points3DFile) {
      if (
        splatFile && !replaceSplatScene && !normalizedOptions.reload
        && updateLoadedSplatFile(splatFile, splatFiles, splatFileSources, deps, mapProgress, logger.info)
      ) {
        return await complete();
      }

      if (pointCloudFile && !splatFile) {
        await runNewPointCloudOnlyLoad(
          files, pointCloudFile, deps, clearCaches, mapProgress, logger.info, load.signal,
          () => {
            reportSceneReplacement();
            deps.setSceneVfs?.(null);
            deps.clearSfmSession?.();
            deps.setMediaLayer?.(null);
          },
          settleBeforeCommit,
        );
        load.assertCurrent();
        return await complete();
      }

      if (hasImageFiles(files)) {
        await settleBeforeCommit();
        const currentLoadedFiles = deps.getLoadedFiles();
        const splatState = getSplatState(currentLoadedFiles);
        splatFile = splatState.splatFile;
        await openDroppedUnposedMediaScene({
          files,
          sourceType: deps.getSourceInfo().sourceType ?? 'local',
          splatState,
          signal: load.signal,
          assertCurrent: load.assertCurrent,
          mapProgress,
          clearCaches,
          reportSceneReplacement,
          deps,
        });
        handOffCommittedSplat(currentLoadedFiles?.splatFile);
        return await complete();
      }

      if (splatFile) {
        handOffCommittedSplat(await replaceWithSplatOnlyScene());
        return await complete();
      }

      throw new Error('Missing required COLMAP files. Expected cameras.bin/txt, images.bin/txt, and points3D.bin/txt');
    }

    let imageFiles = collectImageFiles(files);
    logger.info(`Scanned ${files.size} total files, ${imageFiles.size} image lookup keys`);
    deps.setUrlProgress({ percent: mapProgress(10), message: 'Parsing COLMAP files...' });

    const parseResult = await parseFiles({
      camerasFile, imagesFile, points3DFile, rigsFile, framesFile, cameraOnly,
      plyTransform: points3DFile === companion ? cameraImport?.pointCloud?.plyTransform : undefined,
      addNotification: deps.addNotification,
      log: logger.info,
      signal: load.signal,
      onProgress: (phase) => {
        if (!load.signal.aborted) {
          deps.setUrlProgress({
            percent: mapProgress(phase === 'statistics' ? 30 : phase === 'snapshot' ? 40 : 15),
            message: phase === 'statistics' ? 'Computing statistics...' : phase === 'snapshot' ? 'Preparing render snapshot...' : 'Parsing COLMAP files...',
          });
        }
      },
    });
    pendingSource = parseResult.wasmWrapper;
    load.assertCurrent();
    const nativeMedia = cameraImport ? undefined : await prepareNativeMedia(files, camerasFile, parseResult.cameras, parseResult.images, load.signal);
    const videoFrames = prepareManifestVideoImages(files, parseResult.cameras, parseResult.images);
    load.assertCurrent();
    if (nativeMedia) {
      hasMasks = [...nativeMedia.bindings.values()].some((binding) => Boolean(binding.mask)) || Boolean(nativeMedia.nativeMasks?.size);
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
      parseResult, rigsFile, framesFile,
      afterStatsComputed: () => {
        if (!load.signal.aborted) deps.setUrlProgress({ percent: mapProgress(40), message: 'Processing rig data...' });
      },
    });
    load.assertCurrent();

    if (!isReconstructionSnapshot(parseResult.wasmWrapper) || parseResult.wasmWrapper.service.mode !== 'worker') {
      await delay(200);
    }
    load.assertCurrent();
    await settleBeforeCommit();

    const currentSelection = deps.getSplatSelectionState?.();
    let noneChosenDuringLoad = false;
    if (currentSelection && initialSplatSelectionRevision !== undefined && currentSelection.revision !== initialSplatSelectionRevision) {
      const { sourceId } = currentSelection;
      const chosen = sourceId
        ? splatFileSources.find((source) => source.id === sourceId) ?? findSplatSourceById({ splatFileSources }, sourceId)
        : undefined;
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
    reportSceneReplacement();
    deps.clearSplatPsnr?.();
    const committedFiles: LoadedFiles = {
      cameraImport, nativeMedia, videoFrames, camerasFile, imagesFile, points3DFile,
      ...splatState, rigsFile, framesFile, imageFiles, hasMasks,
    };
    const { sourceType, imageUrlBase } = deps.getSourceInfo();
    const shouldAttachReadOnlyLocalVfs = !cameraImport && !nativeMedia && !videoFrames
      && (sourceType === 'local' || (sourceType === null && !imageUrlBase));
    const localReadOnlyVfs = shouldAttachReadOnlyLocalVfs
      ? createReadOnlyLocalSceneVfs({
        droppedFiles: files,
        imageFiles,
        provenance: { kind: 'dropped', sourceName: null },
        reconstruction,
      })
      : null;
    if (localReadOnlyVfs) pendingVfs = localReadOnlyVfs.vfs;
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
      if (noneChosenDuringLoad) deps.setLoadedFiles(committedFiles, { noneChosen: true });
      else deps.setLoadedFiles(committedFiles);
      deps.setWasmReconstruction(parseResult.wasmWrapper);
      sourceInstalled = true;
      deps.setReconstruction(reconstruction);
      deps.setMediaLayer?.(committedMediaLayer);
    }
    deps.resetView();
    if (cameraImport?.pointCloud || points3DFile === pointCloudFile) deps.showUntrackedPointCloud?.();
    emitCameraAndNativeMediaNotifications({
      cameraImport,
      nativeMedia,
      hasMasks,
      addNotification: deps.addNotification,
    });
    logger.info(`Loaded: ${parseResult.cameras.size} cameras, ${parseResult.images.size} images, ${pointCount.toLocaleString()} points`);
    logFileDropzoneDiagnostics(
      findMissingImageFiles(parseResult.images, imageFiles),
      getDecodeFailureCount(),
      logger.warn,
      { skipMissingImageDiagnostic: shouldSkipMissingImageDiagnosticForSource({ sourceType, imageUrlBase }) },
    );
    handOffCommittedSplat(currentLoadedFiles?.splatFile);
    const completed = await complete();
    if (!normalizedOptions.deferPointFilterWarning) {
      const warning = getPointFilterWarning({
        minTrackLength: deps.getMinTrackLength(),
        pointCount,
        wasmTrackLengths: parseResult.wasmWrapper?.getTrackLengths() ?? null,
        points3D: parseResult.wasmWrapper ? undefined : parseResult.points3D?.values(),
      });
      if (warning) deps.addNotification('warning', warning.message);
    }
    return completed;
  } catch (err) {
    if (load.signal.aborted || (err instanceof Error && err.name === 'AbortError')) return false;
    logger.error('Error processing files:', err);
    const errorMessage = getProcessingErrorMessage(err);
    deps.setError(errorMessage);
    if (throwOnError) throw err instanceof Error ? err : new Error(errorMessage);
    return false;
  } finally {
    if (!sourceInstalled) pendingSource?.dispose();
    if (!vfsInstalled && pendingVfs) void pendingVfs.dispose().catch(() => {});
    if (!keepLoadingForInitialSplat && !load.signal.aborted) deps.setUrlLoading(false);
    load.finish();
  }
}
