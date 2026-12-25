import { fetchWithTimeout, FETCH_TIMEOUT } from './fetchWithTimeout';

export type DatasetRequestProvider = (url: string, init: RequestInit) => Promise<Response> | null;

interface RegisteredDatasetRequestProvider {
  priority: number;
  fn: DatasetRequestProvider;
}

const providers = new Map<string, RegisteredDatasetRequestProvider>();
let orderedProviders: RegisteredDatasetRequestProvider[] = [];

function rebuildOrderedProviders(): void {
  orderedProviders = [...providers.values()].sort((a, b) => a.priority - b.priority);
}

/**
 * Register a dataset request provider ordered by ascending priority (lower runs first).
 * Returning null delegates to the next provider; if none claims the URL, fetch() is used.
 */
export function registerDatasetRequestProvider(name: string, priority: number, fn: DatasetRequestProvider): void {
  providers.set(name, { priority, fn });
  rebuildOrderedProviders();
}

/** One request policy for discovery, archives, saved settings, and lazy media. */
export function fetchDatasetResource(url: string, timeout = FETCH_TIMEOUT, init: RequestInit = {}): Promise<Response> {
  return fetchWithTimeout(url, timeout, init, fetchDatasetRequest);
}

/** Provider access without a transfer timeout; callers can own the inactivity policy. */
export function fetchDatasetRequest(url: string, init: RequestInit = {}): Promise<Response> {
  for (const provider of orderedProviders) {
    const response = provider.fn(url, init);
    if (response !== null) return response;
  }
  return fetch(url, init);
}
