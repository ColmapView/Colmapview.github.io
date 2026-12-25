export interface SessionCacheClearOptions {
  preserveZip?: boolean;
}

type SessionCacheClearer = (options?: SessionCacheClearOptions) => void;

let clearer: SessionCacheClearer | null = null;

export function registerSessionCacheClearer(next: SessionCacheClearer | null): void {
  clearer = next;
}

export function clearRegisteredCaches(options?: SessionCacheClearOptions): void {
  clearer?.(options);
}
