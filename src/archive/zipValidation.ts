import { parseSafeIntegerString } from '../utils/numberParsing';
import { anySignal } from '../utils/abortSignals';
import { HfError } from '../utils/huggingFaceHttpError';
import { isIndexedArchive } from './protocol';
import { hasArchiveStorage } from './temporaryStorage';
import { getFilenameFromUrl } from '../utils/urlUtils';

/** Safety limit for the compatibility WASM decoder and archive publication. */
export const ARCHIVE_SIZE_LIMIT = 2 * 1024 * 1024 * 1024;

/** Indexed containers need no whole-archive allocation; gzip can spool to browser storage. */
export function getArchiveReadSizeLimit(filename: string): number {
  return isIndexedArchive(filename) || /\.(tar\.gz|tgz)$/i.test(filename)
    && hasArchiveStorage() && typeof DecompressionStream !== 'undefined'
    ? Number.MAX_SAFE_INTEGER : ARCHIVE_SIZE_LIMIT;
}

/** Timeout for archive size validation HEAD requests (5 seconds) */
const SIZE_CHECK_TIMEOUT = 5000;

/** Archive validation result */
export interface ZipValidationResult {
  valid: boolean;
  size?: number;
  error?: string;
}

export interface ZipValidationOptions {
  sizeLimit?: number;
}

export interface ZipUrlValidationOptions extends ZipValidationOptions {
  signal?: AbortSignal;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
  timeoutMs?: number;
}

/**
 * Validate an archive URL by checking its size with a HEAD request.
 */
export async function validateZipUrl(
  url: string,
  options: ZipUrlValidationOptions = {}
): Promise<ZipValidationResult> {
  options.signal?.throwIfAborted();
  const fetchImpl = options.fetchImpl ?? fetch;
  const sizeLimit = options.sizeLimit ?? getArchiveReadSizeLimit(getFilenameFromUrl(url));
  const timeoutMs = options.timeoutMs ?? SIZE_CHECK_TIMEOUT;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: 'HEAD',
      signal: options.signal ? anySignal([controller.signal, options.signal]) : controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return {
        valid: false,
        error: `Failed to access archive (${response.status})`,
      };
    }

    const contentLength = response.headers.get('content-length');
    if (!contentLength) {
      return { valid: true };
    }

    const size = parseSafeIntegerString(contentLength);
    if (size === null) {
      return { valid: true };
    }

    return validateArchiveSize(size, sizeLimit);
  } catch (err) {
    clearTimeout(timeoutId);
    options.signal?.throwIfAborted();
    // The signed-in account's answer (expired, denied, sign-in needed) decides the download too.
    if (err instanceof HfError) throw err;

    if (err instanceof Error && err.name === 'AbortError') {
      return { valid: false, error: 'Size check timed out' };
    }

    // On HEAD failure (CORS, etc.), allow the download attempt.
    return { valid: true };
  }
}

/**
 * Validate a local archive file by checking its size.
 */
export function validateZipFile(
  file: File,
  options: ZipValidationOptions = {}
): ZipValidationResult {
  const sizeLimit = options.sizeLimit ?? getArchiveReadSizeLimit(file.name);
  return validateArchiveSize(file.size, sizeLimit);
}

export function validateArchiveSize(size: number, sizeLimit = ARCHIVE_SIZE_LIMIT): ZipValidationResult {
  if (!Number.isSafeInteger(size) || size < 0) return { valid: false, error: 'Invalid archive size.' };
  if (size > sizeLimit) {
    return {
      valid: false,
      size,
      error: formatArchiveSizeError(size, sizeLimit),
    };
  }

  return { valid: true, size };
}

function formatArchiveSizeError(size: number, sizeLimit: number): string {
  const sizeMB = (size / (1024 * 1024)).toFixed(1);
  const limitMB = (sizeLimit / (1024 * 1024)).toFixed(0);
  return `Archive exceeds ${limitMB}MB limit (actual: ${sizeMB}MB)`;
}
