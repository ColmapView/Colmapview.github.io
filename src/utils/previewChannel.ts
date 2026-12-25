export interface AbortablePreviewFrame {
  readonly signal: AbortSignal;
}

export interface PreviewChannel<T extends AbortablePreviewFrame> {
  subscribe(listener: () => void): () => void;
  get(): T | null;
  set(frame: T): void;
  clear(): void;
}

/**
 * Generic abort-aware preview channel that:
 * - Rejects frames whose `AbortSignal` is already aborted (clearing any matching active frame).
 * - Removes the previous frame's `abort` listener before attaching the new one (zero listener leaks).
 * - Clears and broadcasts `null` automatically when the active frame's signal aborts.
 */
export function createPreviewChannel<T extends AbortablePreviewFrame>(): PreviewChannel<T> {
  let current: T | null = null;
  const listeners = new Set<() => void>();

  const broadcast = (frame: T | null): void => {
    current = frame;
    for (const notify of listeners) notify();
  };

  function retire(this: AbortSignal): void {
    if (current?.signal === this) {
      broadcast(null);
    }
  }

  return {
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get(): T | null {
      return current;
    },
    set(frame: T): void {
      if (frame.signal.aborted) {
        if (current?.signal === frame.signal) {
          current.signal.removeEventListener('abort', retire);
          broadcast(null);
        }
        return;
      }
      if (current?.signal !== frame.signal) {
        current?.signal.removeEventListener('abort', retire);
        frame.signal.addEventListener('abort', retire, { once: true });
      }
      broadcast(frame);
    },
    clear(): void {
      if (current === null) return;
      current.signal.removeEventListener('abort', retire);
      broadcast(null);
    },
  };
}
