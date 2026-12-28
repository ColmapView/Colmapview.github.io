import type { StoreApi } from 'zustand';
import type { UrlLoadProgress, UrlLoadError } from '../../types/manifest';
import { clearHubViewerLaunch, readHubViewerUrl } from '../../utils/hubViewerLaunch';

export interface UrlLoadSliceState {
  /** URL loading state (shared across components) */
  urlLoading: boolean;
  urlLoadActive: boolean;
  urlLoadController: AbortController | null;
  urlProgress: UrlLoadProgress | null;
  urlError: UrlLoadError | null;
  tryStartUrlLoad: () => AbortSignal | null;
  finishUrlLoad: (signal: AbortSignal) => void;
  setUrlLoading: (loading: boolean) => void;
  setUrlProgress: (progress: UrlLoadProgress | null) => void;
  setUrlError: (error: UrlLoadError | null) => void;
}

/**
 * Check if the current URL contains parameters that will trigger URL loading.
 * Checks Hub startup data, hash format (#d=...) and legacy query format (?url=...).
 * Also detects inline manifest format (flag bit 2 set in #d=... data).
 */
export function hasUrlToLoad(): boolean {
  if (typeof window === 'undefined') return false;
  const launch = readHubViewerUrl();
  if (launch) return Boolean(launch.searchParams.get('url'));

  // Hash format: #d=...
  const hash = window.location.hash;
  if (hash) {
    const hashContent = hash.startsWith('#') ? hash.slice(1) : hash;
    const hashParams = new URLSearchParams(hashContent);
    if (hashParams.get('d')) return true;
  }

  // Legacy query format: ?url=...
  const searchParams = new URLSearchParams(window.location.search);
  if (searchParams.get('url')) return true;

  return false;
}

/**
 * Inverse of hasUrlToLoad(): strip the auto-load request from the current URL so
 * hasUrlToLoad() returns false. Removes the legacy `?url=` query param and the
 * `#d=` share-data hash param and raw Drive launch parameters (leaving other hash
 * params intact). A Hub launch is released to the viewer root. Used when the
 * user declines a crash-loop reload — without this the DropZone landing panels stay
 * gated behind a load request that will never run, showing a permanent "Loading…".
 */
export function clearUrlLoadRequestFromLocation(
  win: Pick<Window, 'location' | 'history'> = window
): void {
  try {
    const url = new URL(win.location.href);
    if (win === window && clearHubViewerLaunch()) url.pathname = import.meta.env.BASE_URL;
    url.searchParams.delete('url');
    url.searchParams.delete('drive');
    url.searchParams.delete('state');
    const hashContent = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const hashParams = new URLSearchParams(hashContent);
    if (hashParams.has('d')) {
      hashParams.delete('d');
      const nextHash = hashParams.toString();
      url.hash = nextHash ? `#${nextHash}` : '';
    }
    win.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Best-effort: never let a URL rewrite block declining a load.
  }
}

export function createUrlLoadSlice<
  TState extends UrlLoadSliceState,
>(
  set: StoreApi<TState>['setState'],
  get: StoreApi<TState>['getState'],
  deps: {
    initialUrlLoading: boolean;
    cancelPendingSplatLoad: () => void;
  },
): UrlLoadSliceState {
  const { initialUrlLoading, cancelPendingSplatLoad } = deps;

  return {
    urlLoading: initialUrlLoading,
    urlLoadActive: false,
    urlLoadController: null,
    urlProgress: initialUrlLoading ? { percent: 0, message: 'Initializing...' } : null,
    urlError: null,

    tryStartUrlLoad: () => {
      if (get().urlLoadActive) {
        return null;
      }
      cancelPendingSplatLoad();
      const controller = new AbortController();
      set({ urlLoadActive: true, urlLoadController: controller } as Partial<TState>);
      return controller.signal;
    },

    finishUrlLoad: (signal) => {
      const controller = get().urlLoadController;
      if (controller?.signal !== signal) return;
      controller.abort();
      set({ urlLoadActive: false, urlLoadController: null } as Partial<TState>);
    },

    setUrlLoading: (urlLoading) => set({ urlLoading } as Partial<TState>),

    setUrlProgress: (urlProgress) => set({ urlProgress } as Partial<TState>),

    // Only set urlLoading to false when there's an actual error, not when clearing
    setUrlError: (urlError) => set((urlError ? { urlError, urlLoading: false } : { urlError }) as Partial<TState>),
  };
}
