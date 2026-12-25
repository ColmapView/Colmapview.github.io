import type { ColmapManifest } from '../types/manifest';

export type BucketFolderLayout =
  | { kind: 'colmap'; manifest: ColmapManifest }
  | { kind: 'photos'; baseUrl: string; filePaths: readonly string[] };

export type BucketLayoutDiscoverer = (
  baseUrl: string,
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>,
) => Promise<BucketFolderLayout | null>;

let discoverer: BucketLayoutDiscoverer | null = null;

export function registerBucketLayoutDiscoverer(next: BucketLayoutDiscoverer | null): void {
  discoverer = next;
}

export async function discoverRegisteredBucketLayout(
  baseUrl: string,
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>,
): Promise<BucketFolderLayout | null> {
  return discoverer ? discoverer(baseUrl, fetchImpl) : null;
}
