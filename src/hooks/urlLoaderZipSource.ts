import type { ReconstructionSourceType } from '../store/reconstructionStore';
import type { ArchiveEntry, ArchiveReader } from '../archive/types';
import type { UrlLoadProgress } from '../types/manifest';
import { getPreparedCameraContext } from '../dataset/importers/prepareCameraDataset';
import { findSplatFileSources, hasColmapFiles } from '../utils/fileClassification';
import { classifyPlyFile } from '../parsers';
import { appLogger } from '../utils/logger';
import {
  loadZipFromUrl,
  setActiveZipArchive,
  type ZipLoadResult,
  type ZipProgress,
  type ZipUrlLoadOptions,
} from '../utils/zipLoader';
import { closeZipArchive } from '../utils/zipArchiveState';
import { stripArchiveExtension } from '../utils/zipLoaderPolicy';
import { getFilenameFromUrl } from '../utils/urlUtils';
import { openUnposedMediaFromVfs } from '../dataset/sceneMediaActions';
import { createArchiveMount, openSceneVfs } from '../vfs';

type ProcessFiles = (
  files: Map<string, File>,
  progressRange?: { start: number; end: number },
  options?: { throwOnError?: boolean; signal?: AbortSignal; onSceneReplaced?: () => void;
    beforeSceneCommit?: () => Promise<void> }
) => Promise<void | boolean>;
type SetSourceInfo = (type: ReconstructionSourceType, url?: string | null) => void;
type SetUrlProgress = (progress: UrlLoadProgress | null) => void;
type LoadZipFromUrl = (
  url: string,
  onProgress: (progress: ZipProgress) => void,
  signal?: AbortSignal,
  options?: ZipUrlLoadOptions
) => Promise<ZipLoadResult>;
type SetActiveZipArchive = (
  archive: ArchiveReader,
  imageIndex: Map<string, ArchiveEntry>,
  fileSize?: number,
  imageCount?: number
) => void;

export interface LoadZipUrlSourceDeps {
  signal?: AbortSignal;
  assertCurrent?: () => void;
  loadZip?: LoadZipFromUrl;
  log?: (message: string) => void;
  processFiles: ProcessFiles;
  setActiveArchive?: SetActiveZipArchive;
  setSourceInfo: SetSourceInfo;
  setUrlProgress: SetUrlProgress;
  archiveOptions?: ZipUrlLoadOptions;
  /** Shareable source link, rather than the provider's authenticated download URL. */
  sourceUrl?: string;
  /** Settled after parsing, before the archive's scene replaces the open one. */
  beforeSceneCommit?: () => Promise<void>;
  /** Called once an image-only archive replaces the active scene. */
  onSceneReplaced?: () => void;
  openUnposedFromVfs?: typeof openUnposedMediaFromVfs;
}

export function mapZipProgressToUrlProgress(progress: ZipProgress): UrlLoadProgress {
  return {
    percent: progress.percent,
    message: progress.message,
    bytesLoaded: progress.bytesLoaded,
    bytesTotal: progress.bytesTotal,
  };
}

export async function loadZipUrlSource(
  url: string,
  deps: LoadZipUrlSourceDeps
): Promise<boolean> {
  const log = deps.log ?? appLogger.info;
  const loadZip = deps.loadZip ?? loadZipFromUrl;
  const setActiveArchive = deps.setActiveArchive ?? setActiveZipArchive;

  const sourceUrl = deps.sourceUrl ?? url;
  log(`[URL Loader] Loading ZIP from URL: ${sourceUrl}`);

  const onProgress = (progress: ZipProgress) => {
    deps.signal?.throwIfAborted();
    deps.setUrlProgress(mapZipProgressToUrlProgress(progress));
  };
  const { colmapFiles, imageIndex, archive, fileSize, imageCount } = deps.archiveOptions
    ? await loadZip(url, onProgress, deps.signal, deps.archiveOptions)
    : deps.signal
    ? await loadZip(url, onProgress, deps.signal)
    : await loadZip(url, onProgress);

  let committed = false;
  const assertCurrent = () => { deps.signal?.throwIfAborted(); deps.assertCurrent?.(); };
  const commitSource = () => {
    assertCurrent();
    setActiveArchive(archive, imageIndex, fileSize, imageCount);
    deps.setSourceInfo('zip', sourceUrl);
    committed = true;
  };
  try {
  assertCurrent();

  deps.setUrlProgress({ percent: 80, message: 'Parsing reconstruction...' });

  log(`[URL Loader] ZIP contains ${colmapFiles.size} COLMAP files, ${imageCount} indexed images`);

  const isImageOnlyArchive = !hasColmapFiles(colmapFiles) && !getPreparedCameraContext(colmapFiles) && imageCount > 0;
  if (isImageOnlyArchive) {
    const rawSplatSources = findSplatFileSources(colmapFiles);
    const splatFileSources = [];
    for (const source of rawSplatSources) {
      if (source.file && source.file.name.toLowerCase().endsWith('.ply')) {
        const kind = await classifyPlyFile(source.file).catch(() => 'unknown');
        assertCurrent();
        if (kind === 'point-cloud') continue;
      }
      splatFileSources.push(source);
    }
    const splatFiles = splatFileSources
      .map((source) => source.file)
      .filter((file): file is File => Boolean(file));
    const splatState = splatFileSources.length > 0
      ? { splatFile: splatFiles[0], splatFiles, splatFileSources }
      : undefined;
    const rawName = deps.archiveOptions?.filename ?? getFilenameFromUrl(sourceUrl);
    const sourceName = rawName ? stripArchiveExtension(rawName) : null;
    const isGoogleDrive = sourceUrl.includes('drive.google.com');
    const vfs = await openSceneVfs({
      provenance: {
        kind: isGoogleDrive ? 'google-drive' : 'remote-url',
        sourceUrl,
        sourceName,
      },
      createMounts: async (_overlay, signal) => [
        { mount: await createArchiveMount(archive, { ownsReader: true, signal }) },
      ],
      signal: deps.signal,
    });
    committed = true;
    try {
      await (deps.openUnposedFromVfs ?? openUnposedMediaFromVfs)(vfs, {
        sourceType: 'zip',
        sourceUrl,
        sourceName,
        splatState,
        signal: deps.signal,
        onBeforeInstall: () => {
          assertCurrent();
          deps.onSceneReplaced?.();
        },
      });
      assertCurrent();
      deps.setUrlProgress({ percent: 100, message: 'Complete' });
      log('[URL Loader] Successfully loaded image-only archive from URL');
      return true;
    } catch (error) {
      await vfs.dispose().catch(() => {});
      throw error;
    }
  }

  log('[URL Loader] Calling processFiles...');

  // Only a scene this archive replaced installs it and its source. A splat merged into the open
  // scene leaves that scene's archive and source in place, and this one closes below.
  const processed = await deps.processFiles(colmapFiles, { start: 80, end: 100 }, {
    throwOnError: true, signal: deps.signal, onSceneReplaced: commitSource, beforeSceneCommit: deps.beforeSceneCommit,
  });
  assertCurrent();
  if (processed === false) return false;

  if (findSplatFileSources(colmapFiles).length === 0) {
    deps.setUrlProgress({ percent: 100, message: 'Complete' });
  }
  log('[URL Loader] Successfully loaded reconstruction from ZIP');

  return true;
  } finally {
    if (!committed) await closeZipArchive(archive).catch(() => {});
  }
}
