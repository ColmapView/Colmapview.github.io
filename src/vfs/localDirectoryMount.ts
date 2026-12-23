import { awaitWithAbort } from '../utils/awaitWithAbort';
import { appLogger } from '../utils/logger';
import {
  assertValidRangeBounds,
  compareVfsStats,
  createAbortError,
  getErrorMessage,
  hasErrorName,
  makeFileStat,
  notifyMountError,
  throwIfAborted,
} from './mountUtils';
import {
  VFS_ROOT,
  basenameVfsPath,
  dirnameVfsPath,
  joinVfsPath,
  normalizeVfsPath,
} from './paths';
import type { VfsMount, VfsPath, VfsReadOptions, VfsStat } from './types';

export interface LocalDirectoryMountOptions {
  readonly id?: string;
  readonly modelSubdir?: VfsPath;
}

function getErrorName(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'name' in err) {
    const name = (err as { name?: unknown }).name;
    if (typeof name === 'string') return name;
  }
  return undefined;
}

function formatReadableError(err: unknown, path: VfsPath, context: string): string {
  const name = getErrorName(err);
  const detail = getErrorMessage(err) ?? String(err);
  if (name === 'NotReadableError') {
    return `File "${path}" is not readable (NotReadableError): ${detail}`;
  }
  return `${context} for "${path}": ${detail}`;
}

function wrapNotReadableError(err: unknown, path: VfsPath): Error {
  const wrapped = new Error(formatReadableError(err, path, 'Failed to read metadata'), { cause: err });
  wrapped.name = 'NotReadableError';
  return wrapped;
}

function isFileHandle(handle: FileSystemHandle): handle is FileSystemFileHandle {
  return handle.kind === 'file';
}

function isDirectoryHandle(handle: FileSystemHandle): handle is FileSystemDirectoryHandle {
  return handle.kind === 'directory';
}

/**
 * Create a lazy, read-only VfsMount backed by a File System Access API directory handle.
 *
 * Directory and file handles are discovered lazily and cached by canonical VfsPath.
 * Note on metadata in `list()` / `stat()`: FileSystemFileHandle does not expose
 * `.size` or `.lastModified` without calling `getFile()`. We call `getFile()` solely
 * for metadata (never invoking `.arrayBuffer()`, `.stream()`, or `.text()`) and never
 * retain the returned `File` objects inside the mount.
 */
export function createLocalDirectoryMount(
  rootHandle: FileSystemDirectoryHandle,
  options?: LocalDirectoryMountOptions,
): VfsMount {
  const id = options?.id ?? 'local-dir';
  const modelSubdir = options?.modelSubdir;

  const dirHandles = new Map<VfsPath, FileSystemDirectoryHandle>([[VFS_ROOT, rootHandle]]);
  const fileHandles = new Map<VfsPath, FileSystemFileHandle>();

  async function resolveDirectory(
    dirPath: VfsPath,
    signal?: AbortSignal,
  ): Promise<FileSystemDirectoryHandle | null> {
    signal?.throwIfAborted();
    const cached = dirHandles.get(dirPath);
    if (cached) return cached;

    let current = dirHandles.get(VFS_ROOT);
    if (!current) return null;

    const segments = dirPath.split('/');
    let currentPath: VfsPath = VFS_ROOT;

    for (const segment of segments) {
      signal?.throwIfAborted();
      const nextPath = joinVfsPath(currentPath, segment);
      if (nextPath === null) return null;

      const nextCached = dirHandles.get(nextPath);
      if (nextCached) {
        current = nextCached;
        currentPath = nextPath;
        continue;
      }

      try {
        current = await awaitWithAbort(current.getDirectoryHandle(segment), signal);
        signal?.throwIfAborted();
      } catch (err) {
        if (signal?.aborted) throw err;
        if (hasErrorName(err, 'NotFoundError') || hasErrorName(err, 'TypeMismatchError')) {
          return null;
        }
        throw err;
      }

      dirHandles.set(nextPath, current);
      currentPath = nextPath;
    }

    return current;
  }

  async function resolveFileHandle(
    path: VfsPath,
    signal?: AbortSignal,
  ): Promise<FileSystemFileHandle | null> {
    signal?.throwIfAborted();
    if (path === VFS_ROOT) return null;

    const cached = fileHandles.get(path);
    if (cached) return cached;

    const parentPath = dirnameVfsPath(path);
    const parent = await resolveDirectory(parentPath, signal);
    if (!parent) return null;

    const name = basenameVfsPath(path);
    try {
      const handle = await awaitWithAbort(parent.getFileHandle(name), signal);
      signal?.throwIfAborted();
      fileHandles.set(path, handle);
      return handle;
    } catch (err) {
      if (signal?.aborted) throw err;
      if (hasErrorName(err, 'NotFoundError') || hasErrorName(err, 'TypeMismatchError')) {
        return null;
      }
      throw err;
    }
  }

  async function getDiskFile(
    path: VfsPath,
    handle: FileSystemFileHandle,
    signal?: AbortSignal,
  ): Promise<File | null> {
    try {
      const file = await awaitWithAbort(handle.getFile(), signal);
      signal?.throwIfAborted();
      return file;
    } catch (err) {
      if (signal?.aborted) throw err;
      if (hasErrorName(err, 'NotFoundError')) {
        fileHandles.delete(path);
        return null;
      }
      throw err;
    }
  }

  async function list(prefix?: VfsPath, signal?: AbortSignal): Promise<readonly VfsStat[]> {
    signal?.throwIfAborted();
    const normalizedPrefix = prefix === undefined ? VFS_ROOT : normalizeVfsPath(prefix);
    if (normalizedPrefix === null) return [];

    let startDir: FileSystemDirectoryHandle | null;
    try {
      startDir = await resolveDirectory(normalizedPrefix, signal);
    } catch (err) {
      if (signal?.aborted) throw err;
      if (hasErrorName(err, 'NotFoundError')) {
        dirHandles.delete(normalizedPrefix);
        return [];
      }
      throw err;
    }
    if (!startDir) return [];

    const results: VfsStat[] = [];

    const walk = async (dirPath: VfsPath, dir: FileSystemDirectoryHandle): Promise<void> => {
      signal?.throwIfAborted();
      try {
        for await (const entry of dir.values()) {
          signal?.throwIfAborted();
          const childPath = joinVfsPath(dirPath, entry.name);
          if (childPath === null) continue;

          if (isDirectoryHandle(entry)) {
            dirHandles.set(childPath, entry);
            await walk(childPath, entry);
          } else if (isFileHandle(entry)) {
            fileHandles.set(childPath, entry);
            try {
              // FileSystemFileHandle exposes size/lastModified only via getFile();
              // we do not read bytes or retain the File reference during list().
              const file = await awaitWithAbort(entry.getFile(), signal);
              signal?.throwIfAborted();
              results.push(makeFileStat(childPath, file.size, file.lastModified));
            } catch (err) {
              if (signal?.aborted) throw err;
              if (hasErrorName(err, 'NotFoundError')) {
                fileHandles.delete(childPath);
                continue;
              }
              if (hasErrorName(err, 'NotReadableError')) {
                appLogger.warn(formatReadableError(err, childPath, 'Skipping unreadable file during list'));
                continue;
              }
              throw err;
            }
          }
        }
      } catch (err) {
        if (signal?.aborted) throw err;
        if (hasErrorName(err, 'NotFoundError')) {
          dirHandles.delete(dirPath);
          return;
        }
        throw err;
      }
    };

    await walk(normalizedPrefix, startDir);
    results.sort(compareVfsStats);
    return results;
  }

  async function stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null> {
    signal?.throwIfAborted();
    const normalized = normalizeVfsPath(path);
    if (normalized === null) return null;

    if (normalized === VFS_ROOT) {
      return dirHandles.has(VFS_ROOT)
        ? { path: VFS_ROOT, size: 0, kind: 'directory' }
        : null;
    }

    const cachedFile = fileHandles.get(normalized);
    if (cachedFile) {
      try {
        const file = await getDiskFile(normalized, cachedFile, signal);
        return file ? makeFileStat(normalized, file.size, file.lastModified) : null;
      } catch (err) {
        if (signal?.aborted) throw err;
        if (hasErrorName(err, 'NotReadableError')) {
          throw wrapNotReadableError(err, normalized);
        }
        throw err;
      }
    }

    if (dirHandles.has(normalized)) {
      return { path: normalized, size: 0, kind: 'directory' };
    }

    const parent = await resolveDirectory(dirnameVfsPath(normalized), signal);
    if (!parent) return null;

    const name = basenameVfsPath(normalized);
    try {
      const handle = await awaitWithAbort(parent.getFileHandle(name), signal);
      signal?.throwIfAborted();
      fileHandles.set(normalized, handle);
      const file = await getDiskFile(normalized, handle, signal);
      return file ? makeFileStat(normalized, file.size, file.lastModified) : null;
    } catch (err) {
      if (signal?.aborted) throw err;
      if (hasErrorName(err, 'NotFoundError')) return null;
      if (hasErrorName(err, 'TypeMismatchError')) {
        try {
          const dir = await awaitWithAbort(parent.getDirectoryHandle(name), signal);
          signal?.throwIfAborted();
          dirHandles.set(normalized, dir);
          return { path: normalized, size: 0, kind: 'directory' };
        } catch (dirErr) {
          if (signal?.aborted) throw dirErr;
          if (hasErrorName(dirErr, 'NotFoundError')) return null;
          throw dirErr;
        }
      }
      if (hasErrorName(err, 'NotReadableError')) {
        throw wrapNotReadableError(err, normalized);
      }
      throw err;
    }
  }

  async function readFile(path: VfsPath, readOptions?: VfsReadOptions): Promise<File | null> {
    const signal = readOptions?.signal;
    throwIfAborted(signal);

    const normalized = normalizeVfsPath(path);
    if (normalized === null || normalized === VFS_ROOT) return null;

    try {
      const handle = await resolveFileHandle(normalized, signal);
      if (!handle) return null;

      const file = await getDiskFile(normalized, handle, signal);
      if (!file) return null;

      if (readOptions?.maxBytes !== undefined && file.size > readOptions.maxBytes) {
        notifyMountError(readOptions.onError, {
          kind: 'network',
          message: `File "${normalized}" exceeds maxBytes limit (${file.size} > ${readOptions.maxBytes})`,
        });
        return null;
      }

      readOptions?.onProgress?.(file.size, file.size);
      return file;
    } catch (err) {
      if (signal?.aborted) {
        throw createAbortError(signal);
      }
      notifyMountError(readOptions?.onError, {
        kind: 'network',
        message: formatReadableError(err, normalized, 'Failed to read file'),
      });
      return null;
    }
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

    const normalized = normalizeVfsPath(path);
    if (normalized === null || normalized === VFS_ROOT) return null;

    let file: File | null;
    try {
      const handle = await resolveFileHandle(normalized, signal);
      if (!handle) return null;
      file = await getDiskFile(normalized, handle, signal);
      if (!file) return null;
    } catch (err) {
      if (signal?.aborted) {
        throw createAbortError(signal);
      }
      notifyMountError(readOptions?.onError, {
        kind: 'network',
        message: formatReadableError(err, normalized, 'Failed to access file'),
      });
      return null;
    }

    if (offset > file.size || length > file.size - offset) {
      throw new RangeError(
        `Range [${offset}, ${offset + length}) out of bounds for "${normalized}" (size ${file.size})`,
      );
    }

    if (readOptions?.maxBytes !== undefined && length > readOptions.maxBytes) {
      notifyMountError(readOptions.onError, {
        kind: 'network',
        message: `Range read for "${normalized}" exceeds maxBytes limit (${length} > ${readOptions.maxBytes})`,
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
        message: formatReadableError(err, normalized, 'Failed to read range'),
      });
      return null;
    }
  }

  function openSeekableFile(path: VfsPath, readOptions?: VfsReadOptions): Promise<File | null> {
    return readFile(path, readOptions);
  }

  async function dispose(): Promise<void> {
    fileHandles.clear();
    dirHandles.clear();
  }

  return {
    id,
    kind: 'local-dir',
    readonly: true,
    enumerable: true,
    ...(modelSubdir !== undefined ? { modelSubdir } : {}),
    list,
    stat,
    readFile,
    readRange,
    openSeekableFile,
    dispose,
  };
}
