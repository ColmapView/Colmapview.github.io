import { joinVfsPath, normalizeVfsPath, VFS_ROOT, VfsPathError } from './paths';
import {
  compareVfsStats,
  consumeReadableStream,
  hasErrorName,
  isReadableStream,
  makeFileStat,
  throwIfAborted,
} from './mountUtils';
import type { VfsPath, VfsStat } from './types';

export const DOWNLOAD_RETAIN_MARKER = '.download-retain.json';
export const SESSION_CREATED_MARKER = '.session-created';
export { hasErrorName, isReadableStream, throwIfAborted };

interface SyncAccessHandleLike {
  write(buffer: AllowSharedBufferSource, options?: { at?: number }): number;
  truncate(newSize: number): void;
  flush(): void;
  close(): void;
}

interface FileHandleWithSyncAccess {
  createWritable(): Promise<FileSystemWritableFileStream>;
  createSyncAccessHandle?: () => Promise<SyncAccessHandleLike>;
}

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  entries?: () => AsyncIterable<[string, FileSystemHandle]>;
  values?: () => AsyncIterable<FileSystemHandle>;
};

export function isDedicatedWorker(): boolean {
  const scope = (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope;
  return (
    typeof scope === 'function' &&
    globalThis instanceof (scope as abstract new (...args: never[]) => unknown)
  );
}

function splitRequiredPath(path: VfsPath): string[] {
  const normalized = normalizeVfsPath(path);
  if (normalized === null) {
    throw new VfsPathError(path);
  }
  if (normalized === VFS_ROOT) {
    throw new VfsPathError(path, 'VFS root path is not a file or removable entry.');
  }
  return normalized.split('/');
}

function splitOptionalPath(path: VfsPath): string[] {
  const normalized = normalizeVfsPath(path);
  if (normalized === null) {
    throw new VfsPathError(path);
  }
  return normalized === VFS_ROOT ? [] : normalized.split('/');
}

function toArrayBufferUint8(view: ArrayBufferView): Uint8Array<ArrayBuffer> {
  if (view.buffer instanceof ArrayBuffer) {
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  }
  const copy = new Uint8Array(view.byteLength);
  copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
  return copy;
}

export async function getOrCreateNestedFileHandle(
  root: FileSystemDirectoryHandle,
  path: VfsPath,
): Promise<FileSystemFileHandle> {
  const segments = splitRequiredPath(path);
  let dir = root;
  for (let i = 0; i < segments.length - 1; i++) {
    dir = await dir.getDirectoryHandle(segments[i], { create: true });
  }
  return dir.getFileHandle(segments[segments.length - 1], { create: true });
}

export async function getNestedFileHandle(
  root: FileSystemDirectoryHandle,
  path: VfsPath,
): Promise<FileSystemFileHandle | null> {
  const normalized = normalizeVfsPath(path);
  if (normalized === null) {
    throw new VfsPathError(path);
  }
  if (normalized === VFS_ROOT) return null;

  const segments = normalized.split('/');
  let dir = root;
  try {
    for (let i = 0; i < segments.length - 1; i++) {
      dir = await dir.getDirectoryHandle(segments[i], { create: false });
    }
    return await dir.getFileHandle(segments[segments.length - 1], { create: false });
  } catch (error) {
    if (hasErrorName(error, 'NotFoundError')) return null;
    throw error;
  }
}

export async function getNestedDirectoryHandle(
  root: FileSystemDirectoryHandle,
  path: VfsPath,
  create = false,
): Promise<FileSystemDirectoryHandle | null> {
  const segments = splitOptionalPath(path);
  if (segments.length === 0) return root;

  let dir = root;
  try {
    for (const segment of segments) {
      dir = await dir.getDirectoryHandle(segment, { create });
    }
    return dir;
  } catch (error) {
    if (!create && hasErrorName(error, 'NotFoundError')) return null;
    throw error;
  }
}

export async function removeNestedEntry(
  root: FileSystemDirectoryHandle,
  path: VfsPath,
  options?: { recursive?: boolean },
): Promise<void> {
  const segments = splitRequiredPath(path);
  let dir = root;
  try {
    for (let i = 0; i < segments.length - 1; i++) {
      dir = await dir.getDirectoryHandle(segments[i], { create: false });
    }
    await dir.removeEntry(segments[segments.length - 1], options);
  } catch (error) {
    if (hasErrorName(error, 'NotFoundError')) return;
    throw error;
  }
}

async function listDirectoryEntries(
  directory: FileSystemDirectoryHandle,
): Promise<Array<[string, FileSystemHandle]>> {
  const iterable = directory as IterableDirectoryHandle;
  const collected: Array<[string, FileSystemHandle]> = [];
  if (typeof iterable.entries === 'function') {
    for await (const entry of iterable.entries()) {
      collected.push(entry);
    }
    return collected;
  }
  if (typeof iterable.values === 'function') {
    for await (const handle of iterable.values()) {
      collected.push([handle.name, handle]);
    }
    return collected;
  }
  return collected;
}

export async function walkOpfsDirectory(
  root: FileSystemDirectoryHandle,
  prefix: VfsPath = VFS_ROOT,
  signal?: AbortSignal,
): Promise<VfsStat[]> {
  throwIfAborted(signal);
  const normalizedPrefix = normalizeVfsPath(prefix);
  if (normalizedPrefix === null) {
    throw new VfsPathError(prefix);
  }
  const startDir = await getNestedDirectoryHandle(root, normalizedPrefix, false);
  if (!startDir) return [];

  const stats: VfsStat[] = [];

  const visit = async (dir: FileSystemDirectoryHandle, currentPath: VfsPath): Promise<void> => {
    throwIfAborted(signal);
    const entries = await listDirectoryEntries(dir);
    for (const [name, handle] of entries) {
      throwIfAborted(signal);
      if (handle.kind === 'file' && (name === DOWNLOAD_RETAIN_MARKER || name === SESSION_CREATED_MARKER)) {
        continue;
      }
      const childPath = joinVfsPath(currentPath, name);
      if (childPath === null) continue;
      if (handle.kind === 'directory') {
        await visit(handle as FileSystemDirectoryHandle, childPath);
      } else {
        const file = await (handle as FileSystemFileHandle).getFile();
        throwIfAborted(signal);
        stats.push(makeFileStat(childPath, file.size, file.lastModified));
      }
    }
  };

  await visit(startDir, normalizedPrefix);
  stats.sort(compareVfsStats);
  return stats;
}

export function isBlob(
  data: Blob | ArrayBufferView | ReadableStream<Uint8Array>,
): data is Blob {
  return (
    (typeof Blob === 'function' && data instanceof Blob) ||
    (typeof data === 'object' &&
      data !== null &&
      !ArrayBuffer.isView(data) &&
      typeof (data as Blob).arrayBuffer === 'function')
  );
}

export function readBlobArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    if (typeof FileReader !== 'function') {
      reject(new Error('Blob.arrayBuffer and FileReader are unavailable.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Unexpected FileReader result type.'));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Failed to read Blob as ArrayBuffer.'));
    };
    reader.readAsArrayBuffer(blob);
  });
}

export function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return blob.text();
  }
  return new Promise<string>((resolve, reject) => {
    if (typeof FileReader !== 'function') {
      reject(new Error('Blob.text and FileReader are unavailable.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unexpected FileReader result type.'));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Failed to read Blob as text.'));
    };
    reader.readAsText(blob);
  });
}

export interface WriteOpfsFileOptions {
  readonly durable?: boolean;
}

async function writeWithSyncAccess(
  access: SyncAccessHandleLike,
  data: Blob | ArrayBufferView | ReadableStream<Uint8Array>,
  signal?: AbortSignal,
  durable = true,
): Promise<void> {
  let offset = 0;
  const writeBytes = (view: ArrayBufferView): void => {
    const bytes = toArrayBufferUint8(view);
    let written = 0;
    while (written < bytes.byteLength) {
      const slice = written === 0 ? bytes : bytes.subarray(written);
      const count = access.write(slice, { at: offset });
      if (typeof count === 'number') {
        if (count <= 0) {
          throw new Error('SyncAccessHandle.write made no progress.');
        }
        written += count;
        offset += count;
      } else {
        written = bytes.byteLength;
        offset += bytes.byteLength;
      }
    }
  };

  try {
    throwIfAborted(signal);
    access.truncate(0);
    if (isReadableStream(data)) {
      await consumeReadableStream(data, (chunk) => writeBytes(chunk), signal);
    } else if (isBlob(data)) {
      if (typeof data.stream === 'function') {
        await consumeReadableStream(data.stream(), (chunk) => writeBytes(chunk), signal);
      } else {
        const buffer = await readBlobArrayBuffer(data);
        throwIfAborted(signal);
        writeBytes(new Uint8Array(buffer));
      }
    } else {
      writeBytes(data);
    }
    throwIfAborted(signal);
    if (durable) {
      access.flush();
    }
  } finally {
    access.close();
  }
}

async function writeWithWritable(
  handle: FileSystemFileHandle,
  data: Blob | ArrayBufferView | ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): Promise<void> {
  throwIfAborted(signal);
  const writable = await handle.createWritable();
  let complete = false;
  try {
    throwIfAborted(signal);
    if (isReadableStream(data)) {
      await consumeReadableStream(
        data,
        async (chunk) => {
          await writable.write(toArrayBufferUint8(chunk));
        },
        signal,
      );
    } else if (isBlob(data)) {
      await writable.write(data);
    } else {
      await writable.write(toArrayBufferUint8(data));
    }
    throwIfAborted(signal);
    await writable.close();
    complete = true;
  } finally {
    if (!complete) {
      await writable.abort().catch(() => {});
    }
  }
}

export async function writeOpfsFile(
  handle: FileSystemFileHandle,
  data: Blob | ArrayBufferView | ReadableStream<Uint8Array>,
  signal?: AbortSignal,
  options?: WriteOpfsFileOptions,
): Promise<void> {
  throwIfAborted(signal);
  const maybeSync = handle as FileHandleWithSyncAccess;
  if (isDedicatedWorker() && typeof maybeSync.createSyncAccessHandle === 'function') {
    let access: SyncAccessHandleLike | null = null;
    try {
      access = await maybeSync.createSyncAccessHandle();
    } catch (error) {
      if (!hasErrorName(error, 'NoModificationAllowedError')) {
        throw error;
      }
    }
    if (access) {
      await writeWithSyncAccess(access, data, signal, options?.durable ?? true);
      return;
    }
  }
  await writeWithWritable(handle, data, signal);
}
