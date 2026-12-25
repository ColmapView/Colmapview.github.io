/**
 * Process-wide cooperative GPU job lock preventing WebSfM and 3DGS training
 * from competing for the GPU device simultaneously.
 *
 * Callers receive an opaque token from `acquireGpuJob()` and pass it back to
 * `releaseGpuJob()`, guaranteeing a finishing or cancelled job cannot clobber
 * a newer lock owned by another job.
 */

export type GpuJobKind = 'sfm' | 'training' | 'keystone';

export interface GpuJobToken {
  readonly kind: GpuJobKind;
}

interface ActiveGpuJob {
  readonly kind: GpuJobKind;
  readonly token: GpuJobToken;
}

let activeJob: ActiveGpuJob | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getActiveGpuJob(): GpuJobKind | null {
  return activeJob?.kind ?? null;
}

export function subscribeActiveGpuJob(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function acquireGpuJob(kind: GpuJobKind): GpuJobToken | null {
  if (activeJob !== null) {
    return null;
  }
  const token: GpuJobToken = Object.freeze({ kind });
  activeJob = { kind, token };
  notify();
  return token;
}

export function releaseGpuJob(token: GpuJobToken | null | undefined): boolean {
  if (!token || !activeJob || activeJob.token !== token) {
    return false;
  }
  activeJob = null;
  notify();
  return true;
}
