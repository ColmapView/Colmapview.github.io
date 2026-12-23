import { awaitWithAbort } from '../utils/awaitWithAbort';
import {
  assertValidRangeBounds,
  compareVfsStats,
  createAbortError,
  makeFileStat,
  notifyMountError,
  throwIfAborted,
} from './mountUtils';
import {
  VFS_ROOT,
  detectNormalizedCollisions,
  hasPrefixVfsPath,
  normalizeVfsPath,
  type NormalizedCollision,
} from './paths';
import type { VfsMount, VfsPath, VfsReadOptions, VfsStat } from './types';

export interface DroppedFilesMount extends VfsMount {
  readonly collisions: readonly NormalizedCollision[];
  getSyncFile(path: VfsPath): File | undefined;
}

export interface DroppedFilesMountOptions {
  readonly id?: string;
  readonly modelSubdir?: VfsPath;
}

/**
 * Create a read-only VfsMount backed by already-resolved File objects from a drag/drop.
 * Raw paths are normalized to canonical VfsPath keys, and collisions between distinct raw
 * paths mapping to the same canonical path are exposed on `collisions`.
 */
export function createDroppedFilesMount(
  files: ReadonlyMap<string, File>,
  options?: DroppedFilesMountOptions,
): DroppedFilesMount {
  const id = options?.id ?? 'dropped';
  const modelSubdir = options?.modelSubdir;

  const { normalized, collisions } = detectNormalizedCollisions(files.keys());
  const fileMap = new Map<VfsPath, File>();
  for (const [canonical, rawPath] of normalized) {
    const file = files.get(rawPath);
    if (file) fileMap.set(canonical, file);
  }

  async function list(prefix?: VfsPath, signal?: AbortSignal): Promise<readonly VfsStat[]> {
    signal?.throwIfAborted();
    const normalizedPrefix = prefix === undefined ? VFS_ROOT : normalizeVfsPath(prefix);
    if (normalizedPrefix === null) return [];

    const results: VfsStat[] = [];
    for (const [path, file] of fileMap) {
      signal?.throwIfAborted();
      if (hasPrefixVfsPath(path, normalizedPrefix)) {
        results.push(makeFileStat(path, file.size, file.lastModified));
      }
    }

    results.sort(compareVfsStats);
    return results;
  }

  async function stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null> {
    signal?.throwIfAborted();
    const normalizedPath = normalizeVfsPath(path);
    if (normalizedPath === null) return null;

    const file = fileMap.get(normalizedPath);
    if (file) return makeFileStat(normalizedPath, file.size, file.lastModified);

    if (normalizedPath === VFS_ROOT) {
      return fileMap.size > 0
        ? { path: VFS_ROOT, size: 0, kind: 'directory' }
        : null;
    }

    const dirPrefix = `${normalizedPath}/`;
    for (const key of fileMap.keys()) {
      if (key.startsWith(dirPrefix)) {
        return { path: normalizedPath, size: 0, kind: 'directory' };
      }
    }

    return null;
  }

  async function readFile(path: VfsPath, readOptions?: VfsReadOptions): Promise<File | null> {
    throwIfAborted(readOptions?.signal);

    const normalizedPath = normalizeVfsPath(path);
    if (normalizedPath === null) return null;

    const file = fileMap.get(normalizedPath);
    if (!file) return null;

    if (readOptions?.maxBytes !== undefined && file.size > readOptions.maxBytes) {
      notifyMountError(readOptions.onError, {
        kind: 'network',
        message: `File "${normalizedPath}" exceeds maxBytes limit (${file.size} > ${readOptions.maxBytes})`,
      });
      return null;
    }

    readOptions?.onProgress?.(file.size, file.size);
    return file;
  }

  async function readRange(
    path: VfsPath,
    offset: number,
    length: number,
    readOptions?: VfsReadOptions,
  ): Promise<Uint8Array<ArrayBuffer> | null> {
    assertValidRangeBounds(offset, length);

    const signal = readOptions?.signal;
    throwIfAborted(signal);

    const normalizedPath = normalizeVfsPath(path);
    if (normalizedPath === null) return null;

    const file = fileMap.get(normalizedPath);
    if (!file) return null;

    if (offset > file.size || length > file.size - offset) {
      throw new RangeError(
        `Range [${offset}, ${offset + length}) out of bounds for "${normalizedPath}" (size ${file.size})`,
      );
    }

    if (readOptions?.maxBytes !== undefined && length > readOptions.maxBytes) {
      notifyMountError(readOptions.onError, {
        kind: 'network',
        message: `Range read for "${normalizedPath}" exceeds maxBytes limit (${length} > ${readOptions.maxBytes})`,
      });
      return null;
    }

    if (length === 0) {
      readOptions?.onProgress?.(0, 0);
      return new Uint8Array(0);
    }

    try {
      const buffer = await awaitWithAbort(file.slice(offset, offset + length).arrayBuffer(), signal);
      throwIfAborted(signal);
      const bytes = new Uint8Array(buffer);
      readOptions?.onProgress?.(bytes.byteLength, length);
      return bytes;
    } catch (err) {
      if (signal?.aborted) {
        throw createAbortError(signal);
      }
      notifyMountError(readOptions?.onError, {
        kind: 'network',
        message: err instanceof Error && err.message
          ? `Failed to read range for "${normalizedPath}": ${err.message}`
          : `Failed to read range for "${normalizedPath}"`,
      });
      return null;
    }
  }

  function getSyncFile(path: VfsPath): File | undefined {
    const normalizedPath = normalizeVfsPath(path);
    if (normalizedPath === null) return undefined;
    return fileMap.get(normalizedPath);
  }

  function openSeekableFile(path: VfsPath, readOptions?: VfsReadOptions): Promise<File | null> {
    return readFile(path, readOptions);
  }

  async function dispose(): Promise<void> {
    fileMap.clear();
  }

  return {
    id,
    kind: 'dropped',
    readonly: true,
    enumerable: true,
    ...(modelSubdir !== undefined ? { modelSubdir } : {}),
    collisions,
    getSyncFile,
    list,
    stat,
    readFile,
    readRange,
    openSeekableFile,
    dispose,
  };
}
