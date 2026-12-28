import type { ReconstructionSourceType } from '../../store/stores/reconstructionStore';
import type { UrlLoadError, UrlLoadProgress } from '../../types/manifest';
import { appLogger } from '../../utils/logger';
import { isSplatFilePath } from '../../utils/splatFilePolicy';
import {
  classifyFetchError,
  getFilenameFromUrl,
} from '../../utils/urlUtils';
import { isUrlLoadError } from './urlLoaderErrorHandling';
import { fetchDatasetResource } from '../../utils/fetchDatasetResource';
import { readSceneFile, releaseUninstalledSceneFile } from '../../archive/sceneFiles';
import { assertStorageReadAccess } from '../../utils/storageAccessRuntime';

type FetchUrl = (url: string, init?: RequestInit) => Promise<Response>;
type ProcessFiles = (
  files: Map<string, File>,
  progressRange?: { start: number; end: number },
  options?: { replaceSplatScene?: boolean; throwOnError?: boolean; signal?: AbortSignal; onSceneReplaced?: () => void;
    beforeSceneCommit?: () => Promise<void> }
) => Promise<void | boolean>;
type SetSourceInfo = (
  type: ReconstructionSourceType,
  url?: string | null,
  imageUrlBase?: string | null,
  maskUrlBase?: string | null
) => void;
type SetUrlProgress = (progress: UrlLoadProgress | null) => void;

export interface LoadSplatUrlSourceDeps {
  signal?: AbortSignal;
  assertCurrent?: () => void;
  fetchImpl?: FetchUrl;
  fetchSplatFile?: (url: string) => Promise<File>;
  log?: (message: string) => void;
  processFiles: ProcessFiles;
  setSourceInfo: SetSourceInfo;
  setUrlProgress: SetUrlProgress;
  /** Settled before the file's scene replaces the open one. */
  beforeSceneCommit?: () => Promise<void>;
}

export function isSplatUrl(url: string): boolean {
  try {
    return isSplatFilePath(new URL(url).pathname);
  } catch {
    return isSplatFilePath(url.split(/[?#]/, 1)[0]);
  }
}

export async function fetchSplatUrlFile(
  url: string,
  fetchImpl: FetchUrl = (url, init) => fetchDatasetResource(url, undefined, init),
  signal?: AbortSignal
): Promise<File> {
  try {
    signal?.throwIfAborted();
    const response = signal ? await fetchImpl(url, { signal }) : await fetchImpl(url);
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      assertStorageReadAccess(response, url);
      const error: UrlLoadError = {
        type: response.status === 404 ? 'not_found' : 'network',
        message: `Failed to fetch splat (${response.status})`,
        details: response.statusText,
        failedFile: url,
      };
      throw error;
    }

    return await readSceneFile(response, getFilenameFromUrl(url), { signal });
  } catch (error) {
    signal?.throwIfAborted();
    if (isUrlLoadError(error)) {
      throw error;
    }
    throw classifyFetchError(error, url);
  }
}

export async function loadSplatUrlSource(
  url: string,
  deps: LoadSplatUrlSourceDeps
): Promise<boolean> {
  const log = deps.log ?? appLogger.info;
  const fetchSplatFile = deps.fetchSplatFile ?? ((targetUrl: string) => fetchSplatUrlFile(targetUrl, deps.fetchImpl, deps.signal));

  log(`[URL Loader] Loading splat or point cloud from URL: ${url}`);
  deps.setUrlProgress({ percent: 5, message: 'Downloading 3D file...' });

  const splatFile = await fetchSplatFile(url);
  try {
    return await installSplatFile(url, splatFile, deps);
  } finally {
    await releaseUninstalledSceneFile(splatFile);
  }
}

async function installSplatFile(url: string, splatFile: File, deps: LoadSplatUrlSourceDeps): Promise<boolean> {
  deps.signal?.throwIfAborted();
  deps.assertCurrent?.();
  const files = new Map([[splatFile.name, splatFile]]);

  deps.setUrlProgress({
    percent: 80,
    message: 'Parsing 3D scene...',
    currentFile: splatFile.name,
  });
  const commitSource = () => {
    deps.signal?.throwIfAborted();
    deps.assertCurrent?.();
    deps.setSourceInfo('url', url, null, null);
  };

  // Only the scene this file replaced installs its source, as for archives.
  const processed = await deps.processFiles(files, { start: 80, end: 100 }, {
    replaceSplatScene: true,
    throwOnError: true,
    signal: deps.signal,
    onSceneReplaced: commitSource,
    beforeSceneCommit: deps.beforeSceneCommit,
  });
  deps.signal?.throwIfAborted();
  deps.assertCurrent?.();
  if (processed === false) return false;

  (deps.log ?? appLogger.info)(`[URL Loader] Successfully loaded 3D file from URL: ${splatFile.name}`);

  return true;
}
