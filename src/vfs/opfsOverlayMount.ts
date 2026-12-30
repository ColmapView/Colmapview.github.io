import {
  DOWNLOAD_RETAIN_MARKER,
  SESSION_CREATED_MARKER,
  getNestedFileHandle,
  getOrCreateNestedFileHandle,
  hasErrorName,
  isBlob,
  readBlobArrayBuffer,
  readBlobText,
  removeNestedEntry,
  walkOpfsDirectory,
  writeOpfsFile,
} from './opfsIo';
import {
  acquireOpfsLease,
  compareVfsStats,
  consumeReadableStream,
  hasOpfsStorage,
  hasWebLocks,
  isReadableStream,
  makeFileStat,
  throwIfAborted,
} from './mountUtils';
import {
  assertVfsPath,
  basenameVfsPath,
  hasPrefixVfsPath,
  normalizeVfsPath,
  VFS_ROOT,
  VfsPathError,
} from './paths';
import type { VfsPath, VfsReadOptions, VfsStat, WritableVfsOverlay } from './types';

export { DOWNLOAD_RETAIN_MARKER };

export const SESSION_OVERLAY_PREFIX = 'colmapview-session-';
export const DEFAULT_MEMORY_OVERLAY_LIMIT_BYTES = 256 * 1024 * 1024;

const DEFAULT_DOWNLOAD_RETAIN_GRACE_MS = 24 * 60 * 60 * 1000;
const SESSION_OVERLAY_NAME_RE = /^colmapview-session-[\da-f-]+$/i;
const CLEANUP_THROTTLE_MS = 60_000;
let lastOverlayCleanupAt = 0;
let overlayCleanupInFlight: Promise<number> | null = null;

function scheduleAbandonedOverlayCleanup(): void {
  const now = Date.now();
  if (overlayCleanupInFlight || (lastOverlayCleanupAt > 0 && now - lastOverlayCleanupAt < CLEANUP_THROTTLE_MS)) {
    return;
  }
  lastOverlayCleanupAt = now;
  overlayCleanupInFlight = cleanupAbandonedSessionOverlays()
    .catch(() => 0)
    .finally(() => {
      overlayCleanupInFlight = null;
    });
}

export interface CleanupAbandonedOverlaysOptions {
  now?: number;
}

export interface OpfsOverlayMountOptions {
  id?: string;
  memoryLimitBytes?: number;
  forceMemory?: boolean;
  signal?: AbortSignal;
}

interface RetainMarkerPayload {
  keepUntil: number;
  paths?: string[];
}

interface MemoryEntry {
  bytes: Uint8Array<ArrayBuffer>;
  lastModified: number;
}

type RootDirectoryIterable = FileSystemDirectoryHandle & {
  keys?: () => AsyncIterable<string>;
  entries?: () => AsyncIterable<[string, FileSystemHandle]>;
  values?: () => AsyncIterable<FileSystemHandle>;
};

function sessionLockName(sessionId: string): string {
  return `colmapview-session:${sessionId}`;
}

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function listEntryNames(directory: FileSystemDirectoryHandle): Promise<string[]> {
  const iterable = directory as RootDirectoryIterable;
  const names: string[] = [];
  if (typeof iterable.keys === 'function') {
    for await (const name of iterable.keys()) {
      names.push(name);
    }
    return names;
  }
  if (typeof iterable.entries === 'function') {
    for await (const [name] of iterable.entries()) {
      names.push(name);
    }
    return names;
  }
  if (typeof iterable.values === 'function') {
    for await (const handle of iterable.values()) {
      names.push(handle.name);
    }
    return names;
  }
  return names;
}

async function isOverlayRetained(
  dir: FileSystemDirectoryHandle,
  now: number,
): Promise<boolean> {
  try {
    const markerHandle = await dir.getFileHandle(DOWNLOAD_RETAIN_MARKER, { create: false });
    const file = await markerHandle.getFile();
    const parsed = JSON.parse(await readBlobText(file)) as Partial<RetainMarkerPayload> | null;
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof parsed.keepUntil === 'number' &&
      Number.isFinite(parsed.keepUntil) &&
      parsed.keepUntil > now
    );
  } catch {
    return false;
  }
}

export async function cleanupAbandonedSessionOverlays(
  options?: CleanupAbandonedOverlaysOptions,
): Promise<number> {
  if (!hasOpfsStorage()) {
    return 0;
  }
  const now = options?.now ?? Date.now();
  const root = await navigator.storage.getDirectory();
  const names = await listEntryNames(root);
  let removed = 0;

  const tryRemoveDir = async (name: string): Promise<void> => {
    let dir: FileSystemDirectoryHandle;
    try {
      dir = await root.getDirectoryHandle(name, { create: false });
    } catch (error) {
      if (hasErrorName(error, 'NotFoundError')) return;
      return;
    }
    if (await isOverlayRetained(dir, now)) {
      return;
    }
    try {
      await root.removeEntry(name, { recursive: true });
      removed += 1;
    } catch (error) {
      if (!hasErrorName(error, 'NotFoundError')) {
        // Best-effort cleanup continues across remaining abandoned directories.
      }
    }
  };

  if (!hasWebLocks()) {
    // Timestamp fallback when navigator.locks is unavailable: only remove directories
    // whose creation marker (or retain marker) is older than 24h.
    for (const name of names) {
      if (!SESSION_OVERLAY_NAME_RE.test(name)) continue;
      let dir: FileSystemDirectoryHandle;
      try {
        dir = await root.getDirectoryHandle(name, { create: false });
      } catch {
        continue;
      }
      if (await isOverlayRetained(dir, now)) continue;
      let isStale = false;
      try {
        const markerHandle = await dir.getFileHandle(SESSION_CREATED_MARKER, { create: false });
        const file = await markerHandle.getFile();
        isStale = now - file.lastModified > DEFAULT_DOWNLOAD_RETAIN_GRACE_MS;
      } catch {
        isStale = false;
      }
      if (isStale) {
        await tryRemoveDir(name);
      }
    }
    return removed;
  }

  for (const name of names) {
    if (!SESSION_OVERLAY_NAME_RE.test(name)) continue;
    const sessionId = name.slice(SESSION_OVERLAY_PREFIX.length);
    await navigator.locks.request(sessionLockName(sessionId), { ifAvailable: true }, async (lock) => {
      if (!lock) return;
      await tryRemoveDir(name);
    });
  }

  return removed;
}

function makeStat(path: VfsPath, size: number, lastModified: number): VfsStat {
  return makeFileStat(path, size, lastModified);
}

function computeRangeBounds(
  size: number,
  offset: number,
  length: number,
): { start: number; end: number } {
  if (!Number.isFinite(offset) || !Number.isFinite(length) || length <= 0 || offset >= size) {
    return { start: 0, end: 0 };
  }
  const start = Math.max(0, Math.trunc(offset));
  const end = Math.min(size, start + Math.max(0, Math.trunc(length)));
  if (start >= end) {
    return { start: 0, end: 0 };
  }
  return { start, end };
}

function exceedsBudget(
  path: VfsPath,
  size: number,
  options?: VfsReadOptions,
): boolean {
  if (options?.maxBytes === undefined || size <= options.maxBytes) {
    return false;
  }
  options.onError?.({
    kind: 'network',
    message: `Overlay file "${path}" (${size} bytes) exceeds read budget (${options.maxBytes} bytes).`,
  });
  return true;
}

function formatLimitError(projectedBytes: number, limitBytes: number): Error {
  return new Error(
    `In-memory overlay limit exceeded (${projectedBytes} bytes > ${limitBytes} bytes).`,
  );
}

async function readIntoBoundedBytes(
  data: Blob | ArrayBufferView | ReadableStream<Uint8Array>,
  baseBytes: number,
  limitBytes: number,
  signal?: AbortSignal,
  onReserveDelta?: (deltaBytes: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  throwIfAborted(signal);
  if (isReadableStream(data)) {
    const chunks: Uint8Array[] = [];
    let incoming = 0;
    await consumeReadableStream(
      data,
      (value) => {
        incoming += value.byteLength;
        if (baseBytes + incoming > limitBytes) {
          throw formatLimitError(baseBytes + incoming, limitBytes);
        }
        onReserveDelta?.(value.byteLength);
        const owned = value.byteOffset === 0 && value.byteLength === value.buffer.byteLength
          ? value
          : value.slice();
        chunks.push(owned);
      },
      signal,
    );
    if (chunks.length === 1 && chunks[0].buffer instanceof ArrayBuffer) {
      return chunks[0] as Uint8Array<ArrayBuffer>;
    }
    const result = new Uint8Array(incoming);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return result;
  }

  if (isBlob(data)) {
    if (baseBytes + data.size > limitBytes) {
      throw formatLimitError(baseBytes + data.size, limitBytes);
    }
    onReserveDelta?.(data.size);
    const buffer = await readBlobArrayBuffer(data);
    throwIfAborted(signal);
    if (baseBytes + buffer.byteLength > limitBytes) {
      throw formatLimitError(baseBytes + buffer.byteLength, limitBytes);
    }
    return new Uint8Array(buffer);
  }

  if (baseBytes + data.byteLength > limitBytes) {
    throw formatLimitError(baseBytes + data.byteLength, limitBytes);
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  return copy;
}

function createMemoryOverlayMount(id: string, memoryLimitBytes: number): WritableVfsOverlay {
  const entries = new Map<VfsPath, MemoryEntry>();
  let totalBytes = 0;
  let reservedBytes = 0;
  let disposePromise: Promise<void> | null = null;

  const list = async (prefix: VfsPath = VFS_ROOT, signal?: AbortSignal): Promise<readonly VfsStat[]> => {
    throwIfAborted(signal);
    const normalizedPrefix = assertVfsPath(prefix);
    const stats: VfsStat[] = [];
    for (const [path, entry] of entries) {
      throwIfAborted(signal);
      if (!hasPrefixVfsPath(path, normalizedPrefix)) continue;
      stats.push(makeStat(path, entry.bytes.byteLength, entry.lastModified));
    }
    stats.sort(compareVfsStats);
    return stats;
  };

  const stat = async (path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null> => {
    throwIfAborted(signal);
    const normalized = normalizeVfsPath(path);
    if (normalized === null) throw new VfsPathError(path);
    if (normalized === VFS_ROOT || normalized === DOWNLOAD_RETAIN_MARKER) return null;
    const entry = entries.get(normalized);
    return entry ? makeStat(normalized, entry.bytes.byteLength, entry.lastModified) : null;
  };

  const readFile = async (path: VfsPath, options?: VfsReadOptions): Promise<File | null> => {
    throwIfAborted(options?.signal);
    const normalized = normalizeVfsPath(path);
    if (normalized === null) throw new VfsPathError(path);
    if (normalized === VFS_ROOT || normalized === DOWNLOAD_RETAIN_MARKER) return null;
    const entry = entries.get(normalized);
    if (!entry) return null;
    if (exceedsBudget(normalized, entry.bytes.byteLength, options)) return null;
    return new File([entry.bytes], basenameVfsPath(normalized), { lastModified: entry.lastModified });
  };

  const readRange = async (
    path: VfsPath,
    offset: number,
    length: number,
    options?: VfsReadOptions,
  ): Promise<Uint8Array<ArrayBuffer> | null> => {
    throwIfAborted(options?.signal);
    const normalized = normalizeVfsPath(path);
    if (normalized === null) throw new VfsPathError(path);
    if (normalized === VFS_ROOT || normalized === DOWNLOAD_RETAIN_MARKER) return null;
    const entry = entries.get(normalized);
    if (!entry) return null;
    const { start, end } = computeRangeBounds(entry.bytes.byteLength, offset, length);
    const sliceLength = end - start;
    if (exceedsBudget(normalized, sliceLength, options)) return null;
    const out = new Uint8Array(sliceLength);
    if (sliceLength > 0) {
      out.set(entry.bytes.subarray(start, end));
    }
    return out;
  };

  const openSeekableFile = async (path: VfsPath, options?: VfsReadOptions): Promise<File | null> =>
    readFile(path, options);

  const write = async (
    path: VfsPath,
    data: Blob | ArrayBufferView | ReadableStream<Uint8Array>,
    signal?: AbortSignal,
  ): Promise<VfsStat> => {
    throwIfAborted(signal);
    const normalized = normalizeVfsPath(path);
    if (normalized === null) throw new VfsPathError(path);
    if (normalized === VFS_ROOT) {
      throw new VfsPathError(path, 'Cannot write to VFS root.');
    }
    const existingSize = entries.get(normalized)?.bytes.byteLength ?? 0;
    const baseBytes = totalBytes + reservedBytes - existingSize;
    let localReserved = 0;
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = await readIntoBoundedBytes(data, baseBytes, memoryLimitBytes, signal, (delta) => {
        localReserved += delta;
        reservedBytes += delta;
      });
    } finally {
      reservedBytes -= localReserved;
    }
    throwIfAborted(signal);
    const currentExistingSize = entries.get(normalized)?.bytes.byteLength ?? 0;
    const currentBaseBytes = totalBytes - currentExistingSize;
    if (currentBaseBytes + bytes.byteLength > memoryLimitBytes) {
      throw formatLimitError(currentBaseBytes + bytes.byteLength, memoryLimitBytes);
    }
    const lastModified = Date.now();
    entries.set(normalized, { bytes, lastModified });
    totalBytes = currentBaseBytes + bytes.byteLength;
    return makeStat(normalized, bytes.byteLength, lastModified);
  };

  const remove = async (path: VfsPath, signal?: AbortSignal): Promise<void> => {
    throwIfAborted(signal);
    const normalized = normalizeVfsPath(path);
    if (normalized === null) throw new VfsPathError(path);
    if (normalized === VFS_ROOT) {
      throw new VfsPathError(path, 'Cannot remove VFS root.');
    }
    const existing = entries.get(normalized);
    if (existing) {
      entries.delete(normalized);
      totalBytes -= existing.bytes.byteLength;
    }
  };

  const removePrefix = async (prefix: VfsPath, signal?: AbortSignal): Promise<void> => {
    throwIfAborted(signal);
    const normalizedPrefix = assertVfsPath(prefix);
    for (const [path, entry] of entries) {
      if (hasPrefixVfsPath(path, normalizedPrefix)) {
        entries.delete(path);
        totalBytes -= entry.bytes.byteLength;
      }
    }
  };

  const retainForDownload = (_path: VfsPath, _graceMs = DEFAULT_DOWNLOAD_RETAIN_GRACE_MS): void => {
    // In-memory overlays have no OPFS directory to defer removal for.
  };

  const dispose = async (): Promise<void> => {
    if (!disposePromise) {
      disposePromise = Promise.resolve().then(() => {
        entries.clear();
        totalBytes = 0;
      });
    }
    return disposePromise;
  };

  return {
    id,
    kind: 'overlay',
    readonly: false,
    enumerable: true,
    opfsDirectoryName: null,
    list,
    stat,
    readFile,
    readRange,
    openSeekableFile,
    write,
    remove,
    removePrefix,
    retainForDownload,
    dispose,
  };
}

function createDiskBackedOverlayMount(
  id: string,
  rootDir: FileSystemDirectoryHandle,
  overlayDir: FileSystemDirectoryHandle,
  dirName: string,
  releaseLock: (() => Promise<void>) | null,
): WritableVfsOverlay {
  let activeReleaseLock = releaseLock;
  let retainedForDownload = false;
  let keepUntil = 0;
  const retainedPaths = new Set<string>();
  let pendingMarkerWrite: Promise<void> | null = null;
  let removalStarted = false;
  let disposePromise: Promise<void> | null = null;
  const knownPaths = new Set<VfsPath>();
  let knownPathsPopulated = false;

  const list = async (prefix: VfsPath = VFS_ROOT, signal?: AbortSignal): Promise<readonly VfsStat[]> => {
    const stats = await walkOpfsDirectory(overlayDir, prefix, signal);
    const normalizedPrefix = assertVfsPath(prefix);
    if (normalizedPrefix === VFS_ROOT) {
      knownPaths.clear();
      knownPathsPopulated = true;
    }
    for (const entry of stats) {
      knownPaths.add(entry.path);
    }
    return stats;
  };

  // Worker-direct OPFS writers write under `sfm/` without going through overlay.write,
  // so only short-circuit non-`sfm/` misses when `knownPaths` has been populated.
  const canShortCircuitMiss = (normalized: VfsPath): boolean =>
    knownPathsPopulated && !normalized.startsWith('sfm/') && !knownPaths.has(normalized);

  const stat = async (path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null> => {
    throwIfAborted(signal);
    const normalized = normalizeVfsPath(path);
    if (normalized === null) throw new VfsPathError(path);
    if (normalized === VFS_ROOT || normalized === DOWNLOAD_RETAIN_MARKER || normalized === SESSION_CREATED_MARKER) return null;
    if (canShortCircuitMiss(normalized)) return null;
    const handle = await getNestedFileHandle(overlayDir, normalized);
    if (!handle) return null;
    knownPaths.add(normalized);
    const file = await handle.getFile();
    throwIfAborted(signal);
    return makeStat(normalized, file.size, file.lastModified);
  };

  const readFile = async (path: VfsPath, options?: VfsReadOptions): Promise<File | null> => {
    throwIfAborted(options?.signal);
    const normalized = normalizeVfsPath(path);
    if (normalized === null) throw new VfsPathError(path);
    if (normalized === VFS_ROOT || normalized === DOWNLOAD_RETAIN_MARKER || normalized === SESSION_CREATED_MARKER) return null;
    if (canShortCircuitMiss(normalized)) return null;
    try {
      const handle = await getNestedFileHandle(overlayDir, normalized);
      if (!handle) return null;
      knownPaths.add(normalized);
      const file = await handle.getFile();
      throwIfAborted(options?.signal);
      if (exceedsBudget(normalized, file.size, options)) return null;
      return file;
    } catch (error) {
      if (options?.signal?.aborted || hasErrorName(error, 'AbortError')) {
        throwIfAborted(options?.signal);
        throw error;
      }
      options?.onError?.({
        kind: 'network',
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  };

  const readRange = async (
    path: VfsPath,
    offset: number,
    length: number,
    options?: VfsReadOptions,
  ): Promise<Uint8Array<ArrayBuffer> | null> => {
    throwIfAborted(options?.signal);
    const normalized = normalizeVfsPath(path);
    if (normalized === null) throw new VfsPathError(path);
    if (normalized === VFS_ROOT || normalized === DOWNLOAD_RETAIN_MARKER || normalized === SESSION_CREATED_MARKER) return null;
    if (canShortCircuitMiss(normalized)) return null;
    try {
      const handle = await getNestedFileHandle(overlayDir, normalized);
      if (!handle) return null;
      knownPaths.add(normalized);
      const file = await handle.getFile();
      throwIfAborted(options?.signal);
      const { start, end } = computeRangeBounds(file.size, offset, length);
      const sliceLength = end - start;
      if (exceedsBudget(normalized, sliceLength, options)) return null;
      if (sliceLength === 0) return new Uint8Array(0);
      const buffer = await readBlobArrayBuffer(file.slice(start, end));
      throwIfAborted(options?.signal);
      return new Uint8Array(buffer);
    } catch (error) {
      if (options?.signal?.aborted || hasErrorName(error, 'AbortError')) {
        throwIfAborted(options?.signal);
        throw error;
      }
      options?.onError?.({
        kind: 'network',
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  };

  const openSeekableFile = async (path: VfsPath, options?: VfsReadOptions): Promise<File | null> =>
    readFile(path, options);

  const write = async (
    path: VfsPath,
    data: Blob | ArrayBufferView | ReadableStream<Uint8Array>,
    signal?: AbortSignal,
  ): Promise<VfsStat> => {
    throwIfAborted(signal);
    const normalized = normalizeVfsPath(path);
    if (normalized === null) throw new VfsPathError(path);
    if (normalized === VFS_ROOT) {
      throw new VfsPathError(path, 'Cannot write to VFS root.');
    }
    const handle = await getOrCreateNestedFileHandle(overlayDir, normalized);
    await writeOpfsFile(handle, data, signal);
    knownPaths.add(normalized);
    const file = await handle.getFile();
    throwIfAborted(signal);
    return makeStat(normalized, file.size, file.lastModified);
  };

  const remove = async (path: VfsPath, signal?: AbortSignal): Promise<void> => {
    throwIfAborted(signal);
    const normalized = normalizeVfsPath(path);
    if (normalized !== null) {
      knownPaths.delete(normalized);
    }
    await removeNestedEntry(overlayDir, path, { recursive: true });
  };

  const removePrefix = async (prefix: VfsPath, signal?: AbortSignal): Promise<void> => {
    throwIfAborted(signal);
    const normalizedPrefix = assertVfsPath(prefix);
    if (normalizedPrefix === VFS_ROOT) {
      knownPaths.clear();
      const names = await listEntryNames(overlayDir);
      for (const name of names) {
        throwIfAborted(signal);
        if (name === DOWNLOAD_RETAIN_MARKER || name === SESSION_CREATED_MARKER) continue;
        await overlayDir.removeEntry(name, { recursive: true }).catch((error: unknown) => {
          if (!hasErrorName(error, 'NotFoundError')) throw error;
        });
      }
      return;
    }
    for (const existing of knownPaths) {
      if (hasPrefixVfsPath(existing, normalizedPrefix)) {
        knownPaths.delete(existing);
      }
    }
    await removeNestedEntry(overlayDir, normalizedPrefix, { recursive: true });
  };

  const getFileHandle = async (path: VfsPath): Promise<FileSystemFileHandle | null> => {
    const normalized = normalizeVfsPath(path);
    if (normalized === null) throw new VfsPathError(path);
    if (
      normalized === VFS_ROOT ||
      normalized === DOWNLOAD_RETAIN_MARKER ||
      normalized === SESSION_CREATED_MARKER
    ) {
      return null;
    }
    return getNestedFileHandle(overlayDir, normalized);
  };

  const retainForDownload = (path: VfsPath, graceMs = DEFAULT_DOWNLOAD_RETAIN_GRACE_MS): void => {
    if (removalStarted) return;
    retainedForDownload = true;
    const normalized = normalizeVfsPath(path);
    if (normalized !== null && normalized !== VFS_ROOT) {
      retainedPaths.add(normalized);
    }
    const effectiveGrace = Number.isFinite(graceMs) && graceMs > 0 ? graceMs : 0;
    keepUntil = Math.max(keepUntil, Date.now() + effectiveGrace);
    const payload: RetainMarkerPayload = {
      keepUntil,
      paths: [...retainedPaths],
    };
    const encoded = new TextEncoder().encode(JSON.stringify(payload));
    const previous = pendingMarkerWrite ?? Promise.resolve();
    pendingMarkerWrite = previous
      .catch(() => {})
      .then(async () => {
        const markerHandle = await overlayDir.getFileHandle(DOWNLOAD_RETAIN_MARKER, {
          create: true,
        });
        await writeOpfsFile(markerHandle, encoded);
      })
      .catch(() => {
        // Best-effort marker write; in-memory retention flag still defers dispose removal.
      });
  };

  const dispose = async (): Promise<void> => {
    if (!disposePromise) {
      disposePromise = (async () => {
        try {
          while (pendingMarkerWrite) {
            const current = pendingMarkerWrite;
            await current.catch(() => {});
            if (pendingMarkerWrite === current) {
              pendingMarkerWrite = null;
            }
          }
          if (!retainedForDownload) {
            removalStarted = true;
            await rootDir.removeEntry(dirName, { recursive: true }).catch(() => {});
          } else {
            // Prune unretained files (e.g. SIFT/match caches, unused video frames) so
            // retaining a small COLMAP export doesn't pin hundreds of MB for 24 hours.
            try {
              const allEntries = await walkOpfsDirectory(overlayDir, VFS_ROOT);
              for (const entry of allEntries) {
                if (entry.path === DOWNLOAD_RETAIN_MARKER || entry.path === SESSION_CREATED_MARKER) continue;
                let keep = false;
                for (const retained of retainedPaths) {
                  if (entry.path === retained || entry.path.startsWith(`${retained}/`)) {
                    keep = true;
                    break;
                  }
                }
                if (!keep) {
                  await removeNestedEntry(overlayDir, entry.path, { recursive: true }).catch(() => {});
                }
              }
            } catch {
              // Best-effort pruning never blocks dispose.
            }
          }
        } finally {
          if (activeReleaseLock) {
            const release = activeReleaseLock;
            activeReleaseLock = null;
            await release();
          }
        }
      })();
    }
    return disposePromise;
  };

  return {
    id,
    kind: 'overlay',
    readonly: false,
    enumerable: true,
    opfsDirectoryName: dirName,
    list,
    stat,
    readFile,
    readRange,
    openSeekableFile,
    write,
    remove,
    removePrefix,
    getFileHandle,
    retainForDownload,
    dispose,
  };
}

export async function createOpfsOverlayMount(
  options?: OpfsOverlayMountOptions,
): Promise<WritableVfsOverlay> {
  const signal = options?.signal;
  throwIfAborted(signal);
  const id = options?.id ?? 'overlay';
  const memoryLimitBytes = options?.memoryLimitBytes ?? DEFAULT_MEMORY_OVERLAY_LIMIT_BYTES;

  if (!options?.forceMemory && hasOpfsStorage()) {
    const sessionId = createSessionId();
    const dirName = `${SESSION_OVERLAY_PREFIX}${sessionId}`;
    let releaseLock: (() => Promise<void>) | null = null;
    try {
      releaseLock = await acquireOpfsLease(sessionLockName(sessionId), signal);
      throwIfAborted(signal);
      const rootDir = await navigator.storage.getDirectory();
      throwIfAborted(signal);
      const overlayDir = await rootDir.getDirectoryHandle(dirName, { create: true });
      throwIfAborted(signal);
      if (!releaseLock) {
        // Without Web Locks, record a creation marker so stale overlays can be cleaned up by age.
        try {
          const marker = await overlayDir.getFileHandle(SESSION_CREATED_MARKER, { create: true });
          await writeOpfsFile(marker, new TextEncoder().encode(String(Date.now())), signal);
        } catch {
          // Best-effort marker write.
        }
      }
      scheduleAbandonedOverlayCleanup();
      return createDiskBackedOverlayMount(id, rootDir, overlayDir, dirName, releaseLock);
    } catch (error) {
      if (releaseLock) {
        await releaseLock();
      }
      if (signal?.aborted || hasErrorName(error, 'AbortError')) {
        throwIfAborted(signal);
        throw error;
      }
      // Fall back cleanly to bounded in-memory overlay when OPFS access fails.
    }
  }

  return createMemoryOverlayMount(id, memoryLimitBytes);
}
