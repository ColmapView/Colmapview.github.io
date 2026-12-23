import type { ColmapManifest } from '../types/manifest';
import { clearAllCaches } from '../cache';
import { openUnposedMediaFromVfs } from '../dataset/sceneMediaActions';
import { urlMediaScheduler } from '../dataset/urlMediaScheduler';
import { fetchDatasetResource } from '../utils/fetchDatasetResource';
import { isDatasetMaskImagePath, isMaskImagePath } from '../utils/imageFileLookupPolicy';
import { appLogger } from '../utils/logger';
import { withManifestAccess } from '../utils/manifestAccess';
import { joinManifestUrlPath } from '../utils/urlUtils';
import { closeZipArchive } from '../utils/zipArchiveState';
import {
  VFS_ROOT,
  createArchiveMount,
  createOpfsOverlayMount,
  createRemoteHttpMount,
  createSceneVfs,
  createUrlTableMount,
  normalizeVfsPath,
  type ExternalUrlBinding,
  type MountedLayer,
  type VfsPath,
} from '../vfs';
import { basenameVfsPath } from '../vfs/paths';
import { openManifestMediaArchives, type ManifestMediaArchives } from './urlLoaderMediaArchives';
import type { LoadManifestSourceDeps } from './urlLoaderManifestSource';
import type { ManifestLoadSource } from './urlLoaderPolicy';

export interface ResolvedManifestMediaEntry {
  readonly path: VfsPath;
  readonly url: string;
}

export function isUnposedManifest(manifest: ColmapManifest): boolean {
  return manifest.files === undefined;
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) <= 31) return true;
  }
  return false;
}

function parseHttpBaseUrl(baseUrl: string): URL {
  if (hasControlChars(baseUrl)) {
    throw new Error(`Unsafe manifest baseUrl: ${JSON.stringify(baseUrl)}`);
  }
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(`Invalid manifest baseUrl: ${baseUrl}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Manifest baseUrl must use HTTP(S).');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Manifest baseUrl must not include credentials.');
  }
  if (!parsed.pathname.endsWith('/')) {
    parsed.pathname = `${parsed.pathname}/`;
  }
  parsed.search = '';
  parsed.hash = '';
  return parsed;
}

function parseSafeRelativePath(raw: string, label: string): VfsPath {
  if (!raw || hasControlChars(raw) || raw.includes('\\') || raw.includes('?') || raw.includes('#')) {
    throw new Error(`Unsafe ${label} path: ${JSON.stringify(raw)}`);
  }
  if (raw.startsWith('/') || raw.startsWith('//') || /^[a-z][a-z\d+.-]*:/i.test(raw)) {
    throw new Error(`Unsafe ${label} path: ${JSON.stringify(raw)}`);
  }
  const segments = raw.split('/');
  if (segments.some(segment => segment === '' || segment === '.' || segment === '..')) {
    throw new Error(`Unsafe ${label} path: ${JSON.stringify(raw)}`);
  }
  const normalized = normalizeVfsPath(raw);
  if (!normalized || normalized === VFS_ROOT) {
    throw new Error(`Invalid ${label} path: ${JSON.stringify(raw)}`);
  }
  return normalized;
}

function hasRawPathTraversal(rawUrl: string): boolean {
  const match = /^https?:\/\/[^/?#]*([^?#]*)/i.exec(rawUrl);
  if (!match) return false;
  const rawPath = match[1];
  if (!rawPath) return false;
  for (const segment of rawPath.split('/')) {
    if (segment === '') continue;
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return true;
    }
    if (decoded === '.' || decoded === '..' || decoded.includes('\\') || hasControlChars(decoded)) {
      return true;
    }
  }
  return false;
}

function parseSafeAbsoluteUrl(raw: string, label: string): URL {
  if (hasControlChars(raw)) {
    throw new Error(`Unsafe ${label} URL: ${JSON.stringify(raw)}`);
  }
  if (hasRawPathTraversal(raw)) {
    throw new Error(`Unsafe ${label} URL path traversal: ${JSON.stringify(raw)}`);
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid ${label} URL: ${JSON.stringify(raw)}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${label} URL must use HTTP(S): ${JSON.stringify(raw)}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} URL must not include credentials.`);
  }
  if (parsed.hash) {
    throw new Error(`${label} URL must not include a fragment.`);
  }
  return parsed;
}

function deriveVfsPathFromAbsoluteUrl(url: URL, baseUrl: URL, label: string): VfsPath {
  let rawPath = url.pathname;
  if (url.origin === baseUrl.origin && rawPath.startsWith(baseUrl.pathname)) {
    rawPath = rawPath.slice(baseUrl.pathname.length);
  } else {
    rawPath = rawPath.replace(/^\/+/, '');
  }
  const decodedSegments = rawPath.split('/').map(segment => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      throw new Error(`Invalid percent-encoding in ${label} URL path: ${JSON.stringify(rawPath)}`);
    }
    if (
      decoded === ''
      || decoded === '.'
      || decoded === '..'
      || decoded.includes('/')
      || decoded.includes('\\')
      || hasControlChars(decoded)
    ) {
      throw new Error(`Unsafe ${label} URL path: ${JSON.stringify(rawPath)}`);
    }
    return decoded;
  });
  const normalized = normalizeVfsPath(decodedSegments.join('/'));
  if (!normalized || normalized === VFS_ROOT) {
    throw new Error(`Invalid ${label} URL path: ${JSON.stringify(rawPath)}`);
  }
  return normalized;
}

function resolveMediaTarget(
  raw: string,
  baseUrl: string,
  parsedBase: URL,
  label: string,
): ResolvedManifestMediaEntry {
  if (/^https?:\/\//i.test(raw)) {
    const parsed = parseSafeAbsoluteUrl(raw, label);
    return {
      path: deriveVfsPathFromAbsoluteUrl(parsed, parsedBase, label),
      url: parsed.href,
    };
  }
  const relPath = parseSafeRelativePath(raw, label);
  return {
    path: relPath,
    url: joinManifestUrlPath(baseUrl, relPath),
  };
}

/**
 * Resolve explicit media declarations on an unposed manifest (`images`, `videos`,
 * `masks`, `imageNameToPath`, `maskNameToPath`) into safe VFS remote entries.
 */
export function resolveManifestMediaEntries(manifest: ColmapManifest): ResolvedManifestMediaEntry[] {
  const parsedBase = parseHttpBaseUrl(manifest.baseUrl);
  const byPath = new Map<VfsPath, string>();

  const add = (path: VfsPath, url: string) => {
    const existing = byPath.get(path);
    if (existing !== undefined && existing !== url) {
      throw new Error(`Conflicting manifest media entries for path: ${path}`);
    }
    byPath.set(path, url);
  };

  for (const raw of manifest.images ?? []) {
    const entry = resolveMediaTarget(raw, manifest.baseUrl, parsedBase, 'image');
    add(entry.path, entry.url);
  }

  for (const raw of manifest.videos ?? []) {
    const entry = resolveMediaTarget(raw, manifest.baseUrl, parsedBase, 'video');
    add(entry.path, entry.url);
  }

  for (const raw of manifest.masks ?? []) {
    const entry = resolveMediaTarget(raw, manifest.baseUrl, parsedBase, 'mask');
    add(entry.path, entry.url);
  }

  for (const [name, raw] of Object.entries(manifest.imageNameToPath ?? {})) {
    const keyPath = parseSafeRelativePath(name, 'image');
    const resolved = resolveMediaTarget(raw, manifest.baseUrl, parsedBase, 'image');
    add(keyPath, resolved.url);
  }

  for (const [name, raw] of Object.entries(manifest.maskNameToPath ?? {})) {
    const keyPath = parseSafeRelativePath(name, 'mask');
    const resolved = resolveMediaTarget(raw, manifest.baseUrl, parsedBase, 'mask');
    const maskPath = isMaskImagePath(resolved.path) || isDatasetMaskImagePath(resolved.path)
      ? resolved.path
      : isMaskImagePath(keyPath) || isDatasetMaskImagePath(keyPath)
        ? keyPath
        : normalizeVfsPath(`masks/${keyPath}`)!;
    add(maskPath, resolved.url);
  }

  return Array.from(byPath, ([path, url]) => ({ path, url }));
}

/**
 * Load an unposed (pose-free) manifest into a SceneVfs and install it via
 * `openUnposedMediaFromVfs`.
 */
export async function loadUnposedManifestSource(
  manifest: ColmapManifest,
  source: ManifestLoadSource,
  deps: LoadManifestSourceDeps,
): Promise<boolean> {
  const log = deps.log ?? appLogger.info;
  const assertCurrent = () => {
    deps.signal?.throwIfAborted();
    deps.assertCurrent?.();
  };
  assertCurrent();

  deps.setUrlProgress({ percent: 10, message: 'Preparing media manifest...' });

  const mediaFetchImpl = withManifestAccess(
    manifest,
    deps.mediaFetchImpl ?? ((url, init) => fetchDatasetResource(url, undefined, init)),
  );
  const mountFetchImpl: typeof fetch = (input, init) => mediaFetchImpl(
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    init,
  );
  // Honor explicit fetchImpl injection or manifest access hints directly;
  // default public loads share urlMediaScheduler just like useUrlLoader.ts.
  const scheduler = deps.mediaFetchImpl || manifest.access?.length
    ? undefined
    : urlMediaScheduler;

  const entries = resolveManifestMediaEntries(manifest);
  const initialMounts: MountedLayer[] = [];
  let mediaResources: ManifestMediaArchives | null = null;
  let archiveOwnershipTransferred = false;

  try {
    if (manifest.mediaArchives?.length && !manifest.skipImages) {
      deps.setUrlProgress({ percent: 30, message: 'Indexing companion media archives...' });
      mediaResources = await openManifestMediaArchives(manifest, {
        signal: deps.signal,
        fetchImpl: mediaFetchImpl,
      });
      assertCurrent();
      if (mediaResources) {
        const archiveMount = await createArchiveMount(mediaResources.reader, {
          id: 'manifest-media-archives',
          ownsReader: true,
          signal: deps.signal,
        });
        initialMounts.push({ mount: archiveMount, mountPoint: VFS_ROOT });
        archiveOwnershipTransferred = true;
      }
    }

    if (entries.length > 0) {
      const probeMount = createRemoteHttpMount({
        baseUrl: manifest.baseUrl,
        fetchImpl: mountFetchImpl,
        scheduler,
      });
      const relativePaths: VfsPath[] = [];
      const customBindings = new Map<VfsPath, ExternalUrlBinding>();

      for (const entry of entries) {
        if (probeMount.resolveUrl(entry.path) === entry.url) {
          relativePaths.push(entry.path);
        } else {
          customBindings.set(entry.path, {
            url: entry.url,
            filename: basenameVfsPath(entry.path),
          });
        }
      }

      if (relativePaths.length > 0) {
        const remoteMount = createRemoteHttpMount({
          baseUrl: manifest.baseUrl,
          filePaths: relativePaths,
          fetchImpl: mountFetchImpl,
          scheduler,
        });
        initialMounts.push({ mount: remoteMount, mountPoint: VFS_ROOT });
      }
      if (customBindings.size > 0) {
        const urlTableMount = createUrlTableMount(customBindings, {
          id: 'manifest-media-urls',
          fetchImpl: mountFetchImpl,
          scheduler,
        });
        initialMounts.push({ mount: urlTableMount, mountPoint: VFS_ROOT });
      }
    }

    if (initialMounts.length === 0) {
      throw new Error('Unposed manifest does not declare any loadable media sources.');
    }

    assertCurrent();
    deps.setUrlProgress({ percent: 60, message: 'Mounting media catalog...' });

    const overlay = await createOpfsOverlayMount({ signal: deps.signal });
    const sourceType = source.type === 'manifest' ? 'manifest' : 'url';
    const sourceUrl = source.type === 'url' ? (source.sourceUrl ?? manifest.baseUrl) : null;
    const sourceName = manifest.name ?? null;

    const vfs = createSceneVfs({
      overlay,
      provenance: {
        kind: sourceType === 'manifest' ? 'manifest' : 'remote-url',
        ...(sourceUrl ? { sourceUrl } : {}),
        sourceName,
      },
      initialMounts,
    });

    try {
      await openUnposedMediaFromVfs(vfs, {
        sourceType,
        sourceUrl,
        sourceName,
        signal: deps.signal,
        onBeforeInstall: () => {
          assertCurrent();
          clearAllCaches();
        },
      });
      assertCurrent();
      deps.setUrlProgress({ percent: 100, message: 'Complete' });
      log(`[URL Loader] Successfully loaded unposed media manifest: ${sourceName ?? 'unnamed'}`);
      return true;
    } catch (error) {
      await vfs.dispose().catch(() => {});
      throw error;
    }
  } finally {
    if (mediaResources && !archiveOwnershipTransferred) {
      await closeZipArchive(mediaResources.reader).catch((error) => {
        log('[URL Loader] Could not close unposed media archive:', error);
      });
    }
  }
}
