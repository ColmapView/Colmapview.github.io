import { fetchDatasetResource } from '../utils/fetchDatasetResource';
import { ARCHIVE_SIZE_LIMIT } from './zipValidation';
import { removeArchiveTemporaryFile } from './temporaryStorage';
import { readDownloadedBlob } from './sceneFiles';
import { assertStorageReadAccess } from '../utils/storageAccessRuntime';

/** Progress callback payload for ZIP operations */
export interface ZipProgress {
  /** Progress percentage (0-100) */
  percent: number;
  /** Description of current operation */
  message: string;
  /** Bytes downloaded (for download phase) */
  bytesLoaded?: number;
  /** Total bytes (for download phase) */
  bytesTotal?: number;
}

export type ZipProgressCallback = (progress: ZipProgress) => void;

export interface ZipDownloadOptions {
  signal?: AbortSignal;
  fetchImpl?: (url: string, timeout?: number, init?: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  sizeLimit?: number;
  /** Size from a trusted metadata response when Content-Length is unavailable. */
  expectedSize?: number;
}

export interface ZipUrlLoadOptions {
  filename?: string;
  size?: number;
  fetchImpl?: ZipDownloadOptions['fetchImpl'];
}

const DOWNLOAD_TIMEOUT = 120000;
const temporaryDownloads = new WeakMap<Blob, string>();

export function isArchiveDownloadDiskBacked(blob: Blob): boolean { return temporaryDownloads.has(blob); }

export async function releaseArchiveDownload(blob: Blob): Promise<void> {
  const name = temporaryDownloads.get(blob);
  if (!name) return;
  temporaryDownloads.delete(blob);
  await removeArchiveTemporaryFile(name);
}

/**
 * Download an archive file from URL with progress tracking.
 */
export async function downloadZip(
  url: string,
  onProgress: ZipProgressCallback,
  options: ZipDownloadOptions = {}
): Promise<Blob> {
  options.signal?.throwIfAborted();
  const fetchImpl = options.fetchImpl ?? fetchDatasetResource;
  const timeoutMs = options.timeoutMs ?? DOWNLOAD_TIMEOUT;

  onProgress({ percent: 2, message: 'Starting download...' });

  const response = options.signal ? await fetchImpl(url, timeoutMs, { signal: options.signal }) : await fetchImpl(url, timeoutMs);
  try {
    options.signal?.throwIfAborted();
    if (!response.ok) {
      assertStorageReadAccess(response, url);
      throw new Error(`Failed to download archive (${response.status})`);
    }

    const sizeLimit = options.sizeLimit ?? ARCHIVE_SIZE_LIMIT;
    const { blob, temporaryName } = await readDownloadedBlob(response, {
      name: 'the archive', kind: 'download', signal: options.signal, expectedSize: options.expectedSize,
      validateSize: bytes => validateDownloadedSize(bytes, sizeLimit),
      onProgress(loaded, total) {
        if (loaded) onProgress(getDownloadProgress(loaded, total));
      },
    });
    if (temporaryName) temporaryDownloads.set(blob, temporaryName);
    try {
      options.signal?.throwIfAborted();
      validateDownloadedArchiveSize(blob, sizeLimit);
      if (options.expectedSize !== undefined && blob.size !== options.expectedSize) {
        throw new Error('Archive download was incomplete or the file changed. Please retry.');
      }
      return blob;
    } catch (error) {
      await releaseArchiveDownload(blob).catch(() => {}); throw error;
    }
  } catch (error) {
    await response.body?.cancel().catch(() => {});
    throw error;
  }
}

/**
 * Validate downloaded archive size after streaming or fallback blob creation.
 */
export function validateDownloadedArchiveSize(
  blob: Blob,
  sizeLimit: number = ARCHIVE_SIZE_LIMIT
): void {
  validateDownloadedSize(blob.size, sizeLimit);
}

function validateDownloadedSize(size: number, sizeLimit: number): void {
  if (size > sizeLimit) {
    const sizeMB = (size / (1024 * 1024)).toFixed(1);
    throw new Error(`Downloaded archive exceeds size limit (${sizeMB}MB)`);
  }
}

function getDownloadProgress(loaded: number, total: number): ZipProgress {
  if (total > 0) {
    const percent = Math.min(40, 2 + Math.round((loaded / total) * 38));
    const loadedMB = (loaded / (1024 * 1024)).toFixed(1);
    const totalMB = (total / (1024 * 1024)).toFixed(1);
    return {
      percent,
      message: `Downloading archive (${loadedMB} / ${totalMB} MB)...`,
      bytesLoaded: loaded,
      bytesTotal: total,
    };
  }

  const loadedMB = (loaded / (1024 * 1024)).toFixed(1);
  return {
    percent: 20,
    message: `Downloading archive (${loadedMB} MB)...`,
    bytesLoaded: loaded,
  };
}
