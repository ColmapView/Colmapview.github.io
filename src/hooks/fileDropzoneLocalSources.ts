import type { ClearAllOptions } from '../cache';
import type { ReconstructionSourceType } from '../store/reconstructionStore';
import type { ArchiveEntry, ArchiveReader } from '../archive/types';
import type { UrlLoadProgress } from '../types/manifest';
import { appLogger } from '../utils/logger';
import { awaitWithAbort } from '../utils/awaitWithAbort';
import { closeZipArchive } from '../utils/zipArchiveState';
import { stripArchiveExtension } from '../utils/zipLoaderPolicy';
import { beginReconstructionLoad, getReconstructionLoadGeneration } from '../wasm/reconstructionLoadLifecycle';
import type { ZipLoadResult, ZipProgress } from '../utils/zipLoader';
import type { DropRoutingAction, DropRoutingRequest } from '../utils/dropRoutingChoice';
import type { VideoExtractRequest } from '../utils/videoExtractRequest';
import { classifyPlyFile } from '../parsers';
import { getPreparedCameraContext } from '../dataset/importers/prepareCameraDataset';
import { findSplatFileSources, hasColmapFiles } from '../utils/fileClassification';
import { isAuxiliaryImagePath, isDatasetMaskImagePath, isImageFile, isMaskImagePath } from '../utils/imageFileLookupPolicy';
import {
  classifyLocalMediaPayload,
  isRawVideoFileName,
  openUnposedMediaFromVfs,
  queuePendingVideosInCurrentScene,
  type appendDroppedFilesToCurrentScene,
  type appendMountToCurrentScene,
  type autoMergeMasksIntoCurrentScene,
} from '../dataset/sceneMediaActions';
import {
  createArchiveMount,
  createDroppedFilesMount,
  createLocalDirectoryMount,
  openSceneVfs,
} from '../vfs';
import type { FileDropPayload } from './fileDropzoneDropPayload';
import type { FileDropzoneWorkflowOptions } from './fileDropzoneWorkflow';

export interface SmartMediaRoutingDeps {
  hasActiveScene: () => boolean;
  requestChoice: (request: DropRoutingRequest) => Promise<DropRoutingAction>;
  openUnposedFromVfs: typeof openUnposedMediaFromVfs;
  appendMount: typeof appendMountToCurrentScene;
  appendDroppedFiles: typeof appendDroppedFilesToCurrentScene;
  autoMergeMasks: typeof autoMergeMasksIntoCurrentScene;
  openVideoExtract: (req: Omit<VideoExtractRequest, 'id'>) => void;
  queuePendingVideos?: typeof queuePendingVideosInCurrentScene;
}

type ProcessFiles = (
  files: Map<string, File>,
  progressRange?: { start: number; end: number },
  options?: Pick<FileDropzoneWorkflowOptions, 'onSceneReplaced' | 'load' | 'signal' | 'initialSplatSelectionRevision' | 'replaceSplatScene'>
) => Promise<void | boolean>;
type ClearCaches = (options?: ClearAllOptions) => void;
type SetSourceInfo = (type: ReconstructionSourceType, url: null, imageUrlBase: null, maskUrlBase: null, manifest: null,
  imageNameToUrl: null, sourceName: string | null) => void;
type SetActiveZipArchive = (
  archive: ArchiveReader,
  imageIndex: Map<string, ArchiveEntry>,
  fileSize?: number,
  imageCount?: number
) => void;
type LocalSourceLoad = ReturnType<typeof beginReconstructionLoad> &
  Pick<FileDropzoneWorkflowOptions, 'initialSplatSelectionRevision' | 'onSceneReplaced'>;
type LoadZipFromFile = (
  zipFile: File,
  onProgress: (progress: ZipProgress) => void,
  signal?: AbortSignal
) => Promise<ZipLoadResult>;
type ScanEntry = (
  entry: FileSystemEntry,
  path: string,
  files: Map<string, File>,
  signal?: AbortSignal
) => Promise<void>;
type CollectDroppedFiles = (
  payload: Pick<FileDropPayload, 'entries' | 'fallbackFiles'>,
  scanEntry: ScanEntry
) => Promise<Map<string, File>>;
type ScanDirectoryHandle = (
  dirHandle: FileSystemDirectoryHandle,
  path: string,
  files: Map<string, File>,
  signal?: AbortSignal
) => Promise<void>;

interface LocalSourceBaseDeps {
  isLoading: () => boolean;
  cancelUrlLoad?: () => void;
  beginLoad?: () => LocalSourceLoad;
  setUrlLoading: (loading: boolean) => void;
  setUrlProgress: (progress: UrlLoadProgress | null) => void;
  setError: (error: string | null) => void;
  setSourceInfo: SetSourceInfo;
  clearCaches: ClearCaches;
  processFiles: ProcessFiles;
  waitForPaint?: () => Promise<void>;
  log?: (message: string) => void;
  errorLog?: (message: string, error: unknown) => void;
}

export interface LoadLocalZipFileDeps extends LocalSourceBaseDeps {
  loadZipFromFile: LoadZipFromFile;
  setActiveZipArchive: SetActiveZipArchive;
  openUnposedFromVfs?: typeof openUnposedMediaFromVfs;
  smartRouting?: SmartMediaRoutingDeps;
}

export interface LoadDropPayloadDeps extends LocalSourceBaseDeps {
  collectDroppedFiles: CollectDroppedFiles;
  isArchiveFile: (file: File) => boolean;
  processZipFile: (zipFile: File) => Promise<void>;
  scanEntry: ScanEntry;
  smartRouting?: SmartMediaRoutingDeps;
}

export interface LoadBrowsedDirectoryDeps extends LocalSourceBaseDeps {
  pickDirectory?: () => Promise<FileSystemDirectoryHandle>;
  scanDirectoryHandle: ScanDirectoryHandle;
  smartRouting?: SmartMediaRoutingDeps;
}

export function waitForBrowserPaint(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/** By name: a picker's DOMException need not pass `instanceof Error` in every realm. */
function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

async function yieldToPaint(deps: Pick<LocalSourceBaseDeps, 'waitForPaint'>): Promise<void> {
  await (deps.waitForPaint ?? waitForBrowserPaint)();
}

function commitLocalSceneSource(deps: Pick<LocalSourceBaseDeps, 'clearCaches' | 'setSourceInfo'>, name: string | null): void {
  deps.clearCaches();
  deps.setSourceInfo('local', null, null, null, null, null, name);
}

/** A single dropped folder's name; several dropped entries share no name. */
function droppedFolderName(payload: FileDropPayload): string | null {
  return payload.entries.length === 1 && payload.entries[0].isDirectory ? payload.entries[0].name || null : null;
}

const YAML_FILE_RE = /\.ya?ml$/i;

function hasYamlFile(paths: Iterable<string>): boolean {
  for (const path of paths) {
    if (YAML_FILE_RE.test(path)) return true;
  }
  return false;
}

function hasPhotoFiles(paths: Iterable<string>): boolean {
  for (const path of paths) {
    if (isImageFile(path) && !isMaskImagePath(path) && !isDatasetMaskImagePath(path) && !isAuxiliaryImagePath(path)) {
      return true;
    }
  }
  return false;
}

/** Open the first raw video in the extract modal and queue any additional videos when appending. */
export async function routeVideoFilesToExtract(
  videos: readonly File[],
  smartRouting: SmartMediaRoutingDeps,
  options?: {
    promptMessage?: string;
    hideLoading?: () => void;
  },
): Promise<boolean> {
  if (videos.length === 0) return false;
  const firstVideo = videos[0];
  let mode: 'new-scene' | 'append-to-scene' = 'new-scene';
  if (smartRouting.hasActiveScene()) {
    options?.hideLoading?.();
    const generation = getReconstructionLoadGeneration();
    const choice = await smartRouting.requestChoice({
      title: 'Add video to scene?',
      message: options?.promptMessage ?? (
        videos.length > 1
          ? `Add ${videos.length} videos (starting with "${firstVideo.name}") to the current scene or start a new scene?`
          : `Add "${firstVideo.name}" to the current scene or start a new scene?`
      ),
    });
    if (getReconstructionLoadGeneration() !== generation || choice === 'cancel') return false;
    mode = choice === 'add' ? 'append-to-scene' : 'new-scene';
  }
  if (mode === 'append-to-scene' && videos.length > 1) {
    await (smartRouting.queuePendingVideos ?? queuePendingVideosInCurrentScene)(videos.slice(1));
  }
  smartRouting.openVideoExtract({ file: firstVideo, mode });
  return true;
}

async function resolveImageOnlySplatState(
  files: Map<string, File>,
  assertCurrent: () => void,
) {
  const rawSplatSources = findSplatFileSources(files);
  const splatFileSources = [];
  for (const source of rawSplatSources) {
    if (source.file && source.path.toLowerCase().endsWith('.ply')) {
      const kind = await classifyPlyFile(source.file).catch(() => 'unknown');
      assertCurrent();
      if (kind === 'point-cloud') continue;
    }
    splatFileSources.push(source);
  }
  if (splatFileSources.length === 0) return undefined;
  const splatFiles = splatFileSources
    .map((source) => source.file)
    .filter((file): file is File => Boolean(file));
  return { splatFile: splatFiles[0], splatFiles, splatFileSources };
}

async function collectDirectoryFileHandles(
  dirHandle: FileSystemDirectoryHandle,
  prefix: string,
  handles: Map<string, FileSystemFileHandle>,
  signal?: AbortSignal,
): Promise<void> {
  signal?.throwIfAborted();
  for await (const entry of dirHandle.values()) {
    signal?.throwIfAborted();
    const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'file') {
      handles.set(fullPath, entry as FileSystemFileHandle);
    } else if (entry.kind === 'directory') {
      await collectDirectoryFileHandles(entry as FileSystemDirectoryHandle, fullPath, handles, signal);
    }
  }
}

/** Hands the files to the workflow under this load; `install` commits their source once they replace the scene. */
function processLocalFiles(
  files: Map<string, File>,
  load: LocalSourceLoad,
  deps: Pick<LocalSourceBaseDeps, 'processFiles'>,
  install: () => void,
  extraOptions?: Pick<FileDropzoneWorkflowOptions, 'replaceSplatScene'>,
) {
  return deps.processFiles(files, undefined, {
    load,
    signal: load.signal,
    initialSplatSelectionRevision: load.initialSplatSelectionRevision,
    ...(extraOptions?.replaceSplatScene ? { replaceSplatScene: true } : {}),
    onSceneReplaced: () => { load.assertCurrent(); load.onSceneReplaced?.(); install(); },
  });
}

export async function loadLocalZipFile(
  zipFile: File,
  deps: LoadLocalZipFileDeps
): Promise<boolean> {
  const log = deps.log ?? appLogger.info;
  const errorLog = deps.errorLog ?? appLogger.error;

  if (deps.isLoading()) {
    log('[ZIP Loader] Already loading, ignoring duplicate request');
    return false;
  }

  deps.cancelUrlLoad?.();
  let load: LocalSourceLoad = (deps.beginLoad ?? beginReconstructionLoad)();
  let loadFinished = false;
  const finishLoad = () => {
    if (!loadFinished) {
      loadFinished = true;
      load.finish();
    }
  };
  let stagedArchive: ArchiveReader | null = null;
  let transferred = false;
  try {
    deps.setUrlLoading(true);
    deps.setUrlProgress({ percent: 0, message: 'Opening ZIP archive...' });
    await awaitWithAbort(yieldToPaint(deps), load.signal);
    load.assertCurrent();

    log(`[ZIP Loader] Processing local ZIP file: ${zipFile.name}`);

    const { colmapFiles, imageIndex, archive, fileSize, imageCount, videoCount = 0 } = await awaitWithAbort(deps.loadZipFromFile(
      zipFile,
      (progress) => {
        if (load.signal.aborted) return;
        deps.setUrlProgress({
          percent: Math.round(progress.percent * 0.1),
          message: 'Extracting ZIP archive...',
        });
      }, load.signal
    ), load.signal, result => { void closeZipArchive(result.archive).catch(() => {}); });
    stagedArchive = archive;
    load.assertCurrent();

    log(`[ZIP Loader] ZIP contains ${colmapFiles.size} COLMAP files, ${imageCount} indexed images`);

    const isMediaOnlyArchive = !hasColmapFiles(colmapFiles) && !getPreparedCameraContext(colmapFiles) && (imageCount > 0 || videoCount > 0);
    if (isMediaOnlyArchive) {
      const sourceName = stripArchiveExtension(zipFile.name);
      let choice: DropRoutingAction = 'replace';
      if (deps.smartRouting?.hasActiveScene()) {
        // Hide the loading overlay and release the scan job before prompting so the modal is interactive.
        deps.setUrlLoading(false);
        finishLoad();
        const promptGeneration = getReconstructionLoadGeneration();
        choice = await deps.smartRouting.requestChoice({
          title: 'Add media to scene?',
          message: `Add "${zipFile.name}" to the current scene or replace it?`,
        });
        if (getReconstructionLoadGeneration() !== promptGeneration || choice === 'cancel') {
          return false;
        }
        load = (deps.beginLoad ?? beginReconstructionLoad)();
        loadFinished = false;
        deps.setUrlLoading(true);
        deps.setUrlProgress({
          percent: 10,
          message: choice === 'add' ? 'Adding archive to scene...' : 'Opening archive...',
        });
      }

      if (choice === 'add' && deps.smartRouting) {
        const archiveMount = await createArchiveMount(archive, { ownsReader: true, signal: load.signal });
        transferred = true;
        try {
          await deps.smartRouting.appendMount(archiveMount, sourceName || 'archive', load.signal);
          load.assertCurrent();
          deps.setUrlLoading(false);
          log('[ZIP Loader] Successfully appended media-only archive to scene');
          return true;
        } catch (error) {
          await archiveMount.dispose().catch(() => {});
          throw error;
        }
      }

      const splatState = await resolveImageOnlySplatState(colmapFiles, load.assertCurrent);
      const vfs = await openSceneVfs({
        provenance: { kind: 'local-archive', sourceName },
        createMounts: async (_overlay, signal) => [
          { mount: await createArchiveMount(archive, { ownsReader: true, signal }) },
        ],
        signal: load.signal,
      });
      transferred = true;
      try {
        await (deps.openUnposedFromVfs ?? openUnposedMediaFromVfs)(vfs, {
          sourceType: 'zip',
          sourceName,
          splatState,
          signal: load.signal,
          onBeforeInstall: () => {
            load.assertCurrent();
            deps.clearCaches();
            load.onSceneReplaced?.();
          },
        });
        load.assertCurrent();
        deps.setUrlLoading(false);
        log('[ZIP Loader] Successfully loaded image-only archive');
        return true;
      } catch (error) {
        await vfs.dispose().catch(() => {});
        throw error;
      }
    }

    const processed = await processLocalFiles(colmapFiles, load, deps, () => {
      deps.clearCaches();
      deps.setActiveZipArchive(archive, imageIndex, fileSize, imageCount);
      transferred = true;
      deps.setSourceInfo('zip', null, null, null, null, null, stripArchiveExtension(zipFile.name));
    });
    load.assertCurrent();
    if (processed === false) return false;

    log('[ZIP Loader] Successfully loaded reconstruction from local ZIP');
    return true;
  } catch (error) {
    if (load.signal.aborted || (error instanceof Error && error.name === 'AbortError')) return false;
    errorLog('[ZIP Loader] Error processing ZIP file:', error);
    if (transferred) deps.clearCaches();
    deps.setError(getErrorMessage(error, 'Failed to process ZIP file'));
    deps.setUrlLoading(false);
    return false;
  } finally {
    if (stagedArchive && !transferred) await closeZipArchive(stagedArchive).catch(() => {});
    finishLoad();
  }
}

export async function loadDropPayload(
  payload: FileDropPayload,
  deps: LoadDropPayloadDeps
): Promise<boolean> {
  const log = deps.log ?? appLogger.info;
  const errorLog = deps.errorLog ?? appLogger.error;

  if (payload.singleFile && deps.isArchiveFile(payload.singleFile)) {
    log(`[Drop] Detected archive file: ${payload.singleFile.name}`);
    await deps.processZipFile(payload.singleFile);
    return true;
  }

  if (payload.singleFile && deps.smartRouting && isRawVideoFileName(payload.singleFile.name)) {
    return routeVideoFilesToExtract([payload.singleFile], deps.smartRouting);
  }

  deps.cancelUrlLoad?.();
  let load: LocalSourceLoad = (deps.beginLoad ?? beginReconstructionLoad)();
  let loadFinished = false;
  const finishLoad = () => {
    if (!loadFinished) {
      loadFinished = true;
      load.finish();
    }
  };
  try {
    deps.setUrlLoading(true);
    deps.setUrlProgress({ percent: 0, message: 'Scanning files...' });
    await awaitWithAbort(yieldToPaint(deps), load.signal);
    load.assertCurrent();
    const files = await awaitWithAbort(deps.collectDroppedFiles(payload,
      (entry, path, files) => deps.scanEntry(entry, path, files, load.signal)), load.signal);
    load.assertCurrent();

    if (files.size === 0) {
      deps.setUrlLoading(false);
      return false;
    }

    let replaceSplatScene = false;

    if (deps.smartRouting) {
      const paths = [...files.keys()];
      const kind = classifyLocalMediaPayload(paths);
      if (kind === 'videos-only') {
        const videos: File[] = [];
        for (const [path, file] of files) {
          if (isRawVideoFileName(path) || isRawVideoFileName(file.name)) {
            videos.push(file);
          }
        }
        if (videos.length > 0) {
          deps.setUrlLoading(false);
          finishLoad();
          return routeVideoFilesToExtract(videos, deps.smartRouting);
        }
      }

      if (kind === 'masks-only') {
        if (!deps.smartRouting.hasActiveScene()) {
          deps.setError('Drop photos or a reconstruction before adding masks.');
          deps.setUrlLoading(false);
          return false;
        }
        await deps.smartRouting.autoMergeMasks(files, load.signal);
        load.assertCurrent();
        deps.setUrlLoading(false);
        return true;
      }

      const isPhotosOrPhotosWithSplat =
        kind === 'photos-or-mixed' || (kind === 'splat-or-cloud' && hasPhotoFiles(paths));
      if (isPhotosOrPhotosWithSplat) {
        if (deps.smartRouting.hasActiveScene()) {
          // Hide the scanning overlay and release the scan job before prompting so the modal isn't covered.
          deps.setUrlLoading(false);
          finishLoad();
          const promptGeneration = getReconstructionLoadGeneration();
          const choice = await deps.smartRouting.requestChoice({
            title: 'Add media to scene?',
            message: 'Add dropped media to the current scene or replace it?',
          });
          if (getReconstructionLoadGeneration() !== promptGeneration || choice === 'cancel') {
            return false;
          }
          load = (deps.beginLoad ?? beginReconstructionLoad)();
          loadFinished = false;
          deps.setUrlLoading(true);
          if (choice === 'add') {
            deps.setUrlProgress({ percent: 0, message: 'Adding media to scene...' });
            await deps.smartRouting.appendDroppedFiles(files, load.signal);
            load.assertCurrent();
            deps.setUrlLoading(false);
            return true;
          }
          replaceSplatScene = kind === 'splat-or-cloud';
        }

        if (kind === 'photos-or-mixed' && !hasYamlFile(paths)) {
          const sourceName = droppedFolderName(payload);
          const vfs = await openSceneVfs({
            provenance: { kind: 'dropped', sourceName },
            initialMounts: [{ mount: createDroppedFilesMount(files, { id: `dropped-${Date.now()}` }) }],
            signal: load.signal,
          });
          try {
            await deps.smartRouting.openUnposedFromVfs(vfs, {
              sourceType: 'local',
              sourceName,
              droppedFiles: files,
              signal: load.signal,
              onBeforeInstall: () => {
                load.assertCurrent();
                deps.clearCaches();
                load.onSceneReplaced?.();
              },
            });
            load.assertCurrent();
            deps.setUrlLoading(false);
            return true;
          } catch (error) {
            await vfs.dispose().catch(() => {});
            throw error;
          }
        }
      }
    }

    const processed = await processLocalFiles(
      files,
      load,
      deps,
      () => commitLocalSceneSource(deps, droppedFolderName(payload)),
      { replaceSplatScene },
    );
    load.assertCurrent();
    return processed !== false;
  } catch (error) {
    if (load.signal.aborted || (error instanceof Error && error.name === 'AbortError')) return false;
    errorLog('[File Dropzone] Error processing drop:', error);
    deps.setError(getErrorMessage(error, 'Failed to process dropped files'));
    deps.setUrlLoading(false);
    return false;
  } finally {
    finishLoad();
  }
}

export async function loadBrowsedDirectory(
  deps: LoadBrowsedDirectoryDeps
): Promise<boolean> {
  const errorLog = deps.errorLog ?? appLogger.error;

  if (deps.isLoading()) {
    (deps.log ?? appLogger.info)('[File Dropzone] Ignoring browse during active loading');
    return false;
  }

  if (!deps.pickDirectory) {
    deps.setError('Your browser does not support folder selection. Please use drag and drop, or try Chrome/Edge.');
    return false;
  }

  // The load starts only once a folder is picked: an open or cancelled picker is not a load start.
  const generation = getReconstructionLoadGeneration();
  let dirHandle: FileSystemDirectoryHandle;
  try {
    dirHandle = await deps.pickDirectory();
  } catch (error) {
    if (isAbortError(error)) return false;
    errorLog('Error browsing for folder:', error);
    deps.setError(getErrorMessage(error, 'Failed to open folder'));
    deps.setUrlLoading(false);
    return false;
  }
  // The native picker cannot be aborted: a load or clear while it was open wins.
  if (getReconstructionLoadGeneration() !== generation || deps.isLoading()) return false;

  if (deps.smartRouting) {
    // Single-pass entry-name-only walk avoids calling getFile() on every entry just to classify.
    const handles = new Map<string, FileSystemFileHandle>();
    try {
      await collectDirectoryFileHandles(dirHandle, '', handles);
    } catch (error) {
      if (isAbortError(error)) return false;
      errorLog('Error browsing for folder:', error);
      deps.setError(getErrorMessage(error, 'Failed to open folder'));
      deps.setUrlLoading(false);
      return false;
    }
    if (getReconstructionLoadGeneration() !== generation || deps.isLoading()) return false;

    const paths = [...handles.keys()];
    if (paths.length === 0) return false;

    const kind = classifyLocalMediaPayload(paths);
    if (kind === 'videos-only') {
      const videos: File[] = [];
      for (const [path, handle] of handles) {
        if (isRawVideoFileName(path)) {
          videos.push(await handle.getFile());
        }
      }
      if (getReconstructionLoadGeneration() !== generation || deps.isLoading()) return false;
      if (videos.length > 0) {
        return routeVideoFilesToExtract(videos, deps.smartRouting);
      }
    }

    if (kind === 'masks-only' && !deps.smartRouting.hasActiveScene()) {
      deps.setError('Drop photos or a reconstruction before adding masks.');
      return false;
    }

    const isPhotosOrPhotosWithSplat =
      kind === 'photos-or-mixed' || (kind === 'splat-or-cloud' && hasPhotoFiles(paths));
    let choice: DropRoutingAction = 'replace';
    if (isPhotosOrPhotosWithSplat && deps.smartRouting.hasActiveScene()) {
      // Prompt before starting a reconstruction load or showing any scanning overlay.
      choice = await deps.smartRouting.requestChoice({
        title: 'Add media to scene?',
        message: `Add "${dirHandle.name || 'selected folder'}" to the current scene or replace it?`,
      });
      if (getReconstructionLoadGeneration() !== generation || choice === 'cancel') {
        return false;
      }
    }

    const load: LocalSourceLoad = (deps.beginLoad ?? beginReconstructionLoad)();
    try {
      deps.cancelUrlLoad?.();
      deps.setUrlLoading(true);
      deps.setUrlProgress({
        percent: 0,
        message: choice === 'add' ? 'Adding folder to scene...' : 'Scanning folder...',
      });
      await awaitWithAbort(yieldToPaint(deps), load.signal);
      load.assertCurrent();

      if (kind === 'masks-only') {
        const maskFiles = new Map<string, File>();
        for (const [path, handle] of handles) {
          const file = await awaitWithAbort(handle.getFile(), load.signal);
          load.assertCurrent();
          maskFiles.set(path, file);
        }
        await deps.smartRouting.autoMergeMasks(maskFiles, load.signal);
        load.assertCurrent();
        deps.setUrlLoading(false);
        return true;
      }

      if (isPhotosOrPhotosWithSplat) {
        if (choice === 'add') {
          const dirMount = createLocalDirectoryMount(dirHandle, { id: `local-dir-${Date.now()}` });
          try {
            await deps.smartRouting.appendMount(dirMount, dirHandle.name || 'added', load.signal);
          } catch (error) {
            await dirMount.dispose().catch(() => {});
            throw error;
          }
          load.assertCurrent();
          deps.setUrlLoading(false);
          return true;
        }

        if (kind === 'photos-or-mixed' && !hasYamlFile(paths)) {
          const sourceName = dirHandle.name || null;
          const dirMount = createLocalDirectoryMount(dirHandle, { id: `local-dir-${Date.now()}` });
          let vfs: Awaited<ReturnType<typeof openSceneVfs>>;
          try {
            vfs = await openSceneVfs({
              provenance: { kind: 'local-dir', sourceName },
              initialMounts: [{ mount: dirMount }],
              signal: load.signal,
            });
          } catch (error) {
            await dirMount.dispose().catch(() => {});
            throw error;
          }
          try {
            await deps.smartRouting.openUnposedFromVfs(vfs, {
              sourceType: 'local',
              sourceName,
              signal: load.signal,
              onBeforeInstall: () => {
                load.assertCurrent();
                deps.clearCaches();
                load.onSceneReplaced?.();
              },
            });
            load.assertCurrent();
            deps.setUrlLoading(false);
            return true;
          } catch (error) {
            await vfs.dispose().catch(() => {});
            throw error;
          }
        }
      }

      const files = new Map<string, File>();
      for (const [path, handle] of handles) {
        const file = await awaitWithAbort(handle.getFile(), load.signal);
        load.assertCurrent();
        files.set(path, file);
      }

      const processed = await processLocalFiles(
        files,
        load,
        deps,
        () => commitLocalSceneSource(deps, dirHandle.name || null),
        { replaceSplatScene: isPhotosOrPhotosWithSplat && kind === 'splat-or-cloud' },
      );
      load.assertCurrent();
      return processed !== false;
    } catch (error) {
      if (load.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        return false;
      }

      errorLog('Error browsing for folder:', error);
      deps.setError(getErrorMessage(error, 'Failed to open folder'));
      deps.setUrlLoading(false);
      return false;
    } finally {
      load.finish();
    }
  }

  const load: LocalSourceLoad = (deps.beginLoad ?? beginReconstructionLoad)();
  try {
    deps.cancelUrlLoad?.();
    deps.setUrlLoading(true);
    deps.setUrlProgress({ percent: 0, message: 'Scanning folder...' });
    await awaitWithAbort(yieldToPaint(deps), load.signal);
    load.assertCurrent();

    const files = new Map<string, File>();
    await awaitWithAbort(deps.scanDirectoryHandle(dirHandle, '', files, load.signal), load.signal);
    load.assertCurrent();

    const processed = await processLocalFiles(files, load, deps, () => commitLocalSceneSource(deps, dirHandle.name || null));
    load.assertCurrent();
    return processed !== false;
  } catch (error) {
    if (load.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
      return false;
    }

    errorLog('Error browsing for folder:', error);
    deps.setError(getErrorMessage(error, 'Failed to open folder'));
    deps.setUrlLoading(false);
    return false;
  } finally {
    load.finish();
  }
}
