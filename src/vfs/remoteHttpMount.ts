import { MAX_CAMERA_MEDIA_BYTES, readBoundedResponseBytes } from '../dataset/importers/sourceAccess';
import { imageResourceUrl, isAbsoluteResourceUrl } from '../dataset/importers/sourcePaths';
import type { DatasetAccessError } from '../dataset/types';
import { urlMediaScheduler, type UrlMediaScheduler } from '../dataset/urlMediaScheduler';
import { isAuxiliaryImagePath, isImageFile } from '../utils/imageFileLookupPolicy';
import { readSceneFile } from '../archive/sceneFiles';
import {
  assertValidRangeBounds,
  compareVfsPaths,
  createAbortError,
} from './mountUtils';
import {
  VFS_ROOT,
  basenameVfsPath,
  detectNormalizedCollisions,
  hasPrefixVfsPath,
  type NormalizedCollision,
} from './paths';
import type { VfsMount, VfsPath, VfsReadOptions, VfsStat } from './types';

export { compareVfsPaths, assertValidRangeBounds as validateRangeBounds };

export interface HttpTransportOptions {
  readonly fetchImpl?: typeof fetch;
  readonly scheduler?: UrlMediaScheduler;
}

export interface RemoteHttpMountOptions extends HttpTransportOptions {
  readonly baseUrl: string;
  readonly id?: string;
  readonly modelSubdir?: VfsPath;
  readonly filePaths?: readonly string[];
  readonly knownSizes?: ReadonlyMap<string, number>;
}

export interface RemoteHttpMount extends VfsMount {
  readonly baseUrl: string;
  readonly collisions: readonly NormalizedCollision[];
  resolveUrl(path: VfsPath): string;
}

function concatChunks(chunks: readonly Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> {
  if (chunks.length === 1) {
    return chunks[0];
  }
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.byteLength;
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function resolveRemoteUrl(baseUrl: string, path: VfsPath): string {
  if (isAbsoluteResourceUrl(path)) {
    return imageResourceUrl(baseUrl, path);
  }
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    return imageResourceUrl(baseUrl, path);
  }
  const baseSearch = parsed.search;
  parsed.search = '';
  parsed.hash = '';
  if (!parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}/`;
  }
  const resolved = imageResourceUrl(parsed.href, path);
  return baseSearch ? `${resolved}${baseSearch}` : resolved;
}

/**
 * Filter a remote file listing to canonical photo paths.
 * Returns an empty array if distinct raw paths collide after normalization,
 * matching docs/supported-dataset-paths.md.
 */
export function discoverRemotePhotoPaths(filePaths: readonly string[]): VfsPath[] {
  const index = detectNormalizedCollisions(filePaths);
  if (index.collisions.length > 0) {
    return [];
  }
  const photos: VfsPath[] = [];
  for (const canonical of index.normalized.keys()) {
    if (canonical === VFS_ROOT) continue;
    if (!isImageFile(canonical) || isAuxiliaryImagePath(canonical)) continue;
    photos.push(canonical);
  }
  return photos.sort(compareVfsPaths);
}

async function fileFromBlob(blob: Blob, filename: string): Promise<File> {
  if (typeof Blob !== 'undefined' && !(blob instanceof Blob)) {
    const raw: Blob = blob;
    return new File([await raw.arrayBuffer()], filename, { type: raw.type });
  }
  const file = new File([blob], filename, { type: blob.type });
  if (file.size === blob.size) return file;
  return new File([await blob.arrayBuffer()], filename, { type: blob.type });
}

export async function readRemoteUrlFile(
  url: string,
  filename: string,
  transport: HttpTransportOptions,
  options?: VfsReadOptions,
): Promise<File | null> {
  options?.signal?.throwIfAborted();

  if (transport.scheduler !== undefined || transport.fetchImpl === undefined) {
    const scheduler = transport.scheduler ?? urlMediaScheduler;
    const signal = options?.signal ?? new AbortController().signal;
    const outcome = await scheduler.transfer(url, {
      signal,
      getPriority: () => options?.priority ?? 'visible',
      maxBytes: options?.maxBytes,
    });
    if (outcome.kind === 'success') {
      options?.signal?.throwIfAborted();
      return await fileFromBlob(outcome.blob, filename);
    }
    if (outcome.kind !== 'failure') {
      if (outcome.kind === 'aborted') {
        throw createAbortError(options?.signal);
      }
      return null;
    }
    const error: DatasetAccessError = {
      kind: outcome.status !== undefined ? 'http' : 'network',
      message: outcome.message ?? (outcome.status !== undefined ? `HTTP ${outcome.status}` : `Failed to fetch ${url}`),
      ...(outcome.status !== undefined ? { status: outcome.status } : {}),
      url,
    };
    options?.onError?.(error);
    return null;
  }

  const response = await transport.fetchImpl(url, { signal: options?.signal });
  if (response.status === 404 || response.status === 410) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    options?.onError?.({
      kind: 'http',
      status: response.status,
      message: `HTTP ${response.status}`,
      url,
    });
    return null;
  }
  if (options?.maxBytes !== undefined) {
    const chunks = await readBoundedResponseBytes(response, filename, options.maxBytes, options.signal);
    options.signal?.throwIfAborted();
    return new File(chunks, filename, {
      type: response.headers.get('content-type') ?? 'application/octet-stream',
    });
  }
  const blob = await response.blob();
  options?.signal?.throwIfAborted();
  return await fileFromBlob(blob, filename);
}

export async function readRemoteUrlRange(
  url: string,
  filename: string,
  offset: number,
  length: number,
  transport: HttpTransportOptions,
  options?: VfsReadOptions,
): Promise<Uint8Array<ArrayBuffer> | null> {
  options?.signal?.throwIfAborted();
  assertValidRangeBounds(offset, length);
  if (length === 0) {
    return new Uint8Array(0);
  }
  const end = offset + length - 1;
  const doRangeFetch = async (): Promise<Uint8Array<ArrayBuffer> | null> => {
    const doFetch = transport.fetchImpl ?? fetch;
    const response = await doFetch(url, {
      headers: { Range: `bytes=${offset}-${end}` },
      signal: options?.signal,
    });
    options?.signal?.throwIfAborted();

    if (response.status === 404 || response.status === 410) {
      await response.body?.cancel().catch(() => {});
      return null;
    }

    if (response.status === 206) {
      const contentRange = response.headers.get('content-range');
      if (contentRange) {
        const match = /^bytes\s+(\d+)-(\d+)\/(?:\d+|\*)$/i.exec(contentRange.trim());
        if (match && (Number(match[1]) !== offset || Number(match[2]) !== end)) {
          await response.body?.cancel().catch(() => {});
          throw new Error(`Unexpected Content-Range "${contentRange}" for ${filename}; expected bytes ${offset}-${end}.`);
        }
      }
      const chunks = await readBoundedResponseBytes(response, filename, length, options?.signal);
      const bytes = concatChunks(chunks);
      if (bytes.byteLength !== length) {
        throw new Error(`Truncated range response for ${filename}: expected ${length} bytes, got ${bytes.byteLength}.`);
      }
      return bytes;
    }

    if (response.status === 200) {
      const maxBytes = options?.maxBytes ?? MAX_CAMERA_MEDIA_BYTES;
      const chunks = await readBoundedResponseBytes(response, filename, maxBytes, options?.signal);
      const full = concatChunks(chunks);
      if (full.byteLength < offset + length) {
        throw new Error(`Truncated response for ${filename}: expected at least ${offset + length} bytes, got ${full.byteLength}.`);
      }
      return full.slice(offset, offset + length);
    }

    await response.body?.cancel().catch(() => {});
    throw new Error(`HTTP ${response.status}: could not read range for ${filename}.`);
  };

  if (transport.scheduler !== undefined || transport.fetchImpl === undefined) {
    const scheduler = transport.scheduler ?? urlMediaScheduler;
    const signal = options?.signal ?? new AbortController().signal;
    let rangeStatus = 0;
    const outcome = await scheduler.transfer(url, {
      signal,
      getPriority: () => options?.priority ?? 'visible',
      maxBytes: options?.maxBytes ?? Math.max(length, MAX_CAMERA_MEDIA_BYTES),
      headers: { Range: `bytes=${offset}-${end}` },
      validateResponse: async (response) => {
        rangeStatus = response.status;
        if (response.status === 206) {
          const contentRange = response.headers.get('content-range');
          if (contentRange) {
            const match = /^bytes\s+(\d+)-(\d+)\/(?:\d+|\*)$/i.exec(contentRange.trim());
            if (match && (Number(match[1]) !== offset || Number(match[2]) !== end)) {
              await response.body?.cancel().catch(() => {});
              throw new Error(`Unexpected Content-Range "${contentRange}" for ${filename}; expected bytes ${offset}-${end}.`);
            }
          }
        }
      },
    });
    if (outcome.kind === 'aborted') {
      throw createAbortError(options?.signal);
    }
    if (outcome.kind === 'absent') {
      return null;
    }
    if (outcome.kind === 'success') {
      const full = new Uint8Array(await outcome.blob.arrayBuffer());
      if (rangeStatus === 206) {
        if (full.byteLength !== length) {
          throw new Error(`Truncated range response for ${filename}: expected ${length} bytes, got ${full.byteLength}.`);
        }
        return full;
      }
      if (full.byteLength === length && rangeStatus === 0) return full;
      if (full.byteLength < offset + length) {
        throw new Error(`Truncated response for ${filename}: expected at least ${offset + length} bytes, got ${full.byteLength}.`);
      }
      return full.slice(offset, offset + length);
    }
    if (outcome.kind === 'failure') {
      throw new Error(outcome.message ?? `HTTP ${outcome.status ?? 'error'}: could not read range for ${filename}.`);
    }
    return null;
  }

  return doRangeFetch();
}

export async function openRemoteSeekableFile(
  url: string,
  filename: string,
  transport: HttpTransportOptions,
  options?: VfsReadOptions,
): Promise<File | null> {
  options?.signal?.throwIfAborted();
  const doFetch = transport.fetchImpl ?? fetch;
  const response = await doFetch(url, { signal: options?.signal });
  options?.signal?.throwIfAborted();

  if (response.status === 404 || response.status === 410) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`HTTP ${response.status}: could not open ${filename}.`);
  }
  return readSceneFile(response, filename, {
    signal: options?.signal,
    onProgress: options?.onProgress,
  });
}

export function createRemoteHttpMount(options: RemoteHttpMountOptions): RemoteHttpMount {
  const { baseUrl, modelSubdir, knownSizes } = options;
  const transport: HttpTransportOptions = {
    fetchImpl: options.fetchImpl,
    scheduler: options.scheduler,
  };

  let collisions: readonly NormalizedCollision[] = [];
  let enumerable = false;
  const entries = new Map<VfsPath, VfsStat>();
  let sortedEntries: readonly VfsStat[] = [];

  if (options.filePaths !== undefined) {
    const index = detectNormalizedCollisions(options.filePaths);
    collisions = index.collisions;
    if (collisions.length === 0) {
      enumerable = true;
      const list: VfsStat[] = [];
      for (const [canonical, raw] of index.normalized) {
        if (canonical === VFS_ROOT) continue;
        const size = knownSizes?.get(canonical) ?? knownSizes?.get(raw) ?? 0;
        const stat: VfsStat = { path: canonical, size, kind: 'file' };
        entries.set(canonical, stat);
        list.push(stat);
      }
      list.sort((a, b) => compareVfsPaths(a.path, b.path));
      sortedEntries = list;
    }
  }

  const resolveUrl = (path: VfsPath): string => resolveRemoteUrl(baseUrl, path);

  return {
    id: options.id ?? `remote:${baseUrl}`,
    kind: 'remote',
    readonly: true,
    enumerable,
    modelSubdir,
    baseUrl,
    collisions,
    resolveUrl,

    async list(prefix?: VfsPath, signal?: AbortSignal): Promise<readonly VfsStat[]> {
      signal?.throwIfAborted();
      if (!enumerable) {
        return [];
      }
      const targetPrefix = prefix ?? VFS_ROOT;
      if (targetPrefix === VFS_ROOT) {
        return sortedEntries;
      }
      return sortedEntries.filter(entry => hasPrefixVfsPath(entry.path, targetPrefix));
    },

    async stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null> {
      signal?.throwIfAborted();
      if (!enumerable) {
        return null;
      }
      return entries.get(path) ?? null;
    },

    readFile(path: VfsPath, readOptions?: VfsReadOptions): Promise<File | null> {
      return readRemoteUrlFile(resolveUrl(path), basenameVfsPath(path), transport, readOptions);
    },

    readRange(path: VfsPath, offset: number, length: number, readOptions?: VfsReadOptions): Promise<Uint8Array<ArrayBuffer> | null> {
      return readRemoteUrlRange(resolveUrl(path), basenameVfsPath(path), offset, length, transport, readOptions);
    },

    openSeekableFile(path: VfsPath, readOptions?: VfsReadOptions): Promise<File | null> {
      return openRemoteSeekableFile(resolveUrl(path), basenameVfsPath(path), transport, readOptions);
    },

    async dispose(): Promise<void> {},
  };
}
