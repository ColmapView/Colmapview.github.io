/**
 * URL utilities for fetching and normalizing URLs from various Git hosting platforms
 * and cloud storage providers (S3, GCS, R2).
 */

import type { UrlLoadError } from '../types/manifest';
import { detectCloudProvider, getCorsInstructions, getStorageCorsOrigins } from './urlCloudStorage';
import { readSceneFile } from './sceneFiles';
import { fetchDatasetResource } from './fetchDatasetResource';
import { normalizeHuggingFaceDatasetUrl } from './huggingFaceUrl';
import { getStorageAccessRequest, storageAccessFailure } from '../features/storageAccess';

/** Reports download progress as bytes arrive. totalBytes is 0 when unknown. */
export type DownloadProgressCallback = (loadedBytes: number, totalBytes: number) => void;

export {
  detectCloudProvider,
  getCorsInstructions,
  isPreSignedUrl,
  normalizeCloudStorageUrl,
} from './urlCloudStorage';

/**
 * Classify error type from fetch error.
 */
export function classifyFetchError(err: unknown, url?: string): UrlLoadError {
  const access = getStorageAccessRequest(err);
  if (access) return storageAccessFailure(access,
    err instanceof Error ? err.message : (err as UrlLoadError).message, (err as UrlLoadError).failedFile ?? url);
  if (err instanceof Error) {
    // AbortError from timeout
    if (err.name === 'AbortError' || err.name === 'TimeoutError') {
      return {
        type: 'timeout',
        message: 'Request timed out',
        details: `The request to ${url || 'the server'} took too long to respond.`,
        failedFile: url,
      };
    }

    // CORS errors typically appear as TypeError with network failure message
    if (err.name === 'TypeError' && (
      err.message.includes('Failed to fetch') ||
      err.message.includes('NetworkError') ||
      err.message.includes('CORS')
    )) {
      return {
        type: 'cors',
        message: 'Browser could not read the dataset',
        details: `Check your connection and file access. If the host blocks browser requests, download the dataset and open its local folder or archive. Server owners can allow these viewer origins in CORS: ${getStorageCorsOrigins().join(', ')}.`,
        failedFile: url,
      };
    }

    // Generic network error
    if (err.name === 'TypeError') {
      return {
        type: 'network',
        message: 'Network error',
        details: err.message,
        failedFile: url,
      };
    }

    return {
      type: 'unknown',
      message: err.message,
      failedFile: url,
    };
  }

  return {
    type: 'unknown',
    message: String(err),
    failedFile: url,
  };
}

/**
 * Percent-encode each segment of a relative URL path, preserving slashes.
 * Splat tile filenames can contain characters like '#' (e.g.
 * `splats/5x5#-5_-10.ply`); left raw, the browser treats `#...` as a URL
 * fragment and the request 404s. Already-safe paths (e.g. `sparse/0/cameras.bin`)
 * are unchanged.
 */
export function encodeUrlPath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/** Joins a base URL and a relative path, encoding the path's segments once. */
export function joinManifestUrlPath(baseUrl: string, relativePath: string): string {
  if (/^https?:\/\//i.test(relativePath)) return new URL(relativePath).href;
  if (/^[a-z][a-z\d+.-]*:/i.test(relativePath) || relativePath.startsWith('//')) {
    throw new Error('Manifest resources must use HTTP(S) URLs or relative file paths.');
  }
  const encodedPath = encodeUrlPath(relativePath);
  return baseUrl.endsWith('/')
    ? `${baseUrl}${encodedPath}`
    : `${baseUrl}/${encodedPath}`;
}

/**
 * Fetch a splat file from a URL on demand (e.g. when switching to a lazy tile).
 * The inactivity timeout allows large downloads to continue while bytes arrive.
 * A caller signal cancels both the request and its response stream.
 */
export async function fetchRemoteSplatFile(
  url: string,
  onProgress?: DownloadProgressCallback,
  signal?: AbortSignal
): Promise<File> {
  const response = await fetchDatasetResource(url, undefined, { signal });
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new Error(`Failed to fetch splat (${response.status})`);
  }
  return readSceneFile(response, getFilenameFromUrl(url), { signal, onProgress });
}

/**
 * Extract filename from a URL path, percent-decoded so it matches the
 * human-readable path (e.g. a tile URL `.../5x5%23-5.ply` yields `5x5#-5.ply`).
 * URL.pathname keeps segments percent-encoded; without decoding, the resulting
 * File.name would not match the decoded name used elsewhere (download progress,
 * splat-loading ownership checks), breaking those matches for tiles whose names
 * contain `#`, spaces, etc. Falls back to the raw segment on malformed escapes.
 */
export function getFilenameFromUrl(url: string): string {
  const segment = new URL(url).pathname.split('/').pop() || 'unknown';
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Normalize Git hosting URLs to use raw file endpoints instead of web viewer URLs.
 * Supports: HuggingFace, GitHub, GitLab, Bitbucket, Gitea, Codeberg
 */
export function normalizeGitHostingUrl(url: string): string {
  const datasetUrl = normalizeHuggingFaceDatasetUrl(url);
  if (datasetUrl) return datasetUrl;
  // HuggingFace: Convert tree/main or blob/main to resolve/main
  if (url.includes('huggingface.co')) {
    return url
      .replace('/tree/main/', '/resolve/main/')
      .replace('/blob/main/', '/resolve/main/');
  }

  // GitHub: Convert to raw.githubusercontent.com
  // https://github.com/user/repo/blob/main/path -> https://raw.githubusercontent.com/user/repo/main/path
  const githubMatch = url.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/(blob|tree)\/([^/]+)\/(.*)$/);
  if (githubMatch) {
    const [, user, repo, , branch, path] = githubMatch;
    return `https://raw.githubusercontent.com/${user}/${repo}/${branch}/${path}`;
  }

  // GitLab (including self-hosted): Convert blob/tree to raw
  // https://gitlab.com/user/repo/-/blob/main/path -> https://gitlab.com/user/repo/-/raw/main/path
  if (url.includes('gitlab.com') || url.includes('gitlab.')) {
    return url
      .replace('/-/tree/', '/-/raw/')
      .replace('/-/blob/', '/-/raw/');
  }

  // Bitbucket: Convert src to raw
  // https://bitbucket.org/user/repo/src/main/path -> https://bitbucket.org/user/repo/raw/main/path
  if (url.includes('bitbucket.org')) {
    return url.replace('/src/', '/raw/');
  }

  // Gitea / Codeberg: Convert src/branch to raw/branch
  // https://codeberg.org/user/repo/src/branch/main/path -> https://codeberg.org/user/repo/raw/branch/main/path
  if (url.includes('codeberg.org') || url.includes('gitea.')) {
    return url.replace('/src/branch/', '/raw/branch/');
  }

  return url;
}

/**
 * Check if URL points to a JSON manifest file.
 */
export function isManifestUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return pathname.endsWith('.json');
  } catch {
    return false;
  }
}

/**
 * Enhanced error classification with cloud provider-specific CORS messages.
 */
export function classifyFetchErrorWithCloudContext(
  err: unknown,
  url?: string
): UrlLoadError {
  const baseError = classifyFetchError(err, url);

  // Enhance CORS errors with provider-specific instructions
  if (baseError.type === 'cors' && url) {
    const provider = detectCloudProvider(url);
    if (provider) {
      const instructions = getCorsInstructions(provider);
      baseError.details = `The browser could not read this ${provider.toUpperCase()} response. Check connectivity, file access and the host's CORS policy, or download the dataset and open a local copy.\n\n${instructions}`;
    }
  }

  return baseError;
}
