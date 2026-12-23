import type { DatasetAccessError } from '../dataset/types';
import type { VfsPath, VfsReadOptions, VfsStat } from './types';

export function compareVfsPaths(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareVfsStats(a: VfsStat, b: VfsStat): number {
  return compareVfsPaths(a.path, b.path);
}

export function makeFileStat(
  path: VfsPath,
  size: number,
  lastModified?: number,
): VfsStat {
  return {
    path,
    size,
    ...(lastModified !== undefined ? { lastModified } : {}),
    kind: 'file',
    ...(lastModified !== undefined ? { fingerprint: `${size}:${lastModified}` } : {}),
  };
}

export function hasErrorName(error: unknown, name: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === name
  );
}

export function isAbortError(error: unknown): boolean {
  return hasErrorName(error, 'AbortError');
}

export function getErrorMessage(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return undefined;
}

export function createAbortError(signal?: AbortSignal): DOMException {
  if (signal?.aborted && signal.reason instanceof DOMException && signal.reason.name === 'AbortError') {
    return signal.reason;
  }
  const message =
    (signal?.aborted && (getErrorMessage(signal.reason) ?? (typeof signal.reason === 'string' && signal.reason))) ||
    'The operation was aborted.';
  return new DOMException(message, 'AbortError');
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError(signal);
  }
}

export function notifyMountError(
  onError: VfsReadOptions['onError'],
  error: DatasetAccessError,
): void {
  if (!onError) return;
  try {
    onError(error);
  } catch {
    // Observer failures must not mask the underlying VFS outcome.
  }
}

export function assertValidRangeBounds(offset: number, length: number): void {
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError(`Invalid range offset: ${offset}`);
  }
  if (!Number.isSafeInteger(length) || length < 0) {
    throw new RangeError(`Invalid range length: ${length}`);
  }
  if (length > 0 && !Number.isSafeInteger(offset + length - 1)) {
    throw new RangeError(`Invalid range end: ${offset} + ${length}`);
  }
}

export function isReadableStream(
  data: Blob | ArrayBufferView | ReadableStream<Uint8Array>,
): data is ReadableStream<Uint8Array> {
  return typeof (data as ReadableStream<Uint8Array>).getReader === 'function';
}

export async function consumeReadableStream(
  stream: ReadableStream<Uint8Array>,
  onChunk: (chunk: Uint8Array) => void | Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  const reader = stream.getReader();
  const onAbort = () => {
    void reader.cancel(signal?.reason).catch(() => {});
  };
  if (signal) {
    signal.addEventListener('abort', onAbort, { once: true });
  }
  let finished = false;
  try {
    for (;;) {
      throwIfAborted(signal);
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        break;
      }
      throwIfAborted(signal);
      await onChunk(value);
    }
  } finally {
    if (signal) {
      signal.removeEventListener('abort', onAbort);
    }
    if (!finished) {
      await reader.cancel().catch(() => {});
    }
    reader.releaseLock();
  }
}

export function hasOpfsStorage(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function';
}

export function hasWebLocks(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function';
}

export async function acquireOpfsLease(
  lockName: string,
  signal?: AbortSignal,
): Promise<(() => Promise<void>) | null> {
  if (!hasWebLocks()) return null;
  throwIfAborted(signal);
  const { promise: held, resolve: releaseHeld } = Promise.withResolvers<void>();
  const { promise: ready, resolve: notifyAcquired, reject: notifyFailed } = Promise.withResolvers<void>();
  const done = navigator.locks.request(
    lockName,
    signal ? { signal } : {},
    () => {
      notifyAcquired();
      return held;
    },
  );
  void done.catch(notifyFailed);
  await ready;

  let released = false;
  return async () => {
    if (released) return;
    released = true;
    releaseHeld();
    await done.catch(() => {});
  };
}
