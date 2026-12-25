import { createAbortError } from './abortSignals';

function getAbortMessage(signal?: AbortSignal): string {
  const reason = signal?.reason;
  if (typeof reason === 'object' && reason !== null && 'message' in reason) {
    const message = (reason as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  if (typeof reason === 'string' && reason) return reason;
  return 'The operation was aborted.';
}

function throwIfSignalAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  if (signal.reason instanceof DOMException && signal.reason.name === 'AbortError') {
    throw signal.reason;
  }
  throw createAbortError(getAbortMessage(signal));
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
  throwIfSignalAborted(signal);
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
