let openModalCount = 0;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getOpenModalCount(): number {
  return openModalCount;
}

export function subscribeOpenModalCount(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Register an open modal dialog and return an idempotent cleanup function.
 */
export function registerOpenModal(): () => void {
  openModalCount += 1;
  notify();

  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    openModalCount = Math.max(0, openModalCount - 1);
    notify();
  };
}
