import type { VfsPath } from './types';

export const VFS_ROOT = '' as VfsPath;

export class VfsPathError extends Error {
  readonly rawPath: string;

  constructor(rawPath: string, message?: string) {
    super(message ?? `Invalid VFS path: ${JSON.stringify(rawPath)}`);
    this.name = 'VfsPathError';
    this.rawPath = rawPath;
  }
}

export interface NormalizedCollision {
  readonly canonical: VfsPath;
  readonly originals: readonly string[];
}

export interface NormalizedPathIndex {
  readonly normalized: Map<VfsPath, string>;
  readonly collisions: readonly NormalizedCollision[];
}

/**
 * Normalize a raw path into a canonical POSIX relative VfsPath.
 * Converts backslashes to '/', rejects NUL bytes, strips leading '/' and './',
 * collapses repeated '/', resolves '.' and '..', preserves filename case,
 * and returns null if '..' escapes above root.
 */
export function normalizeVfsPath(raw: string): VfsPath | null {
  if (raw.includes('\0')) return null;
  const converted = raw.replace(/\\/g, '/');
  const rawSegments = converted.split('/');
  const resolved: string[] = [];

  for (const segment of rawSegments) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (resolved.length === 0) return null;
      resolved.pop();
      continue;
    }
    resolved.push(segment);
  }

  return resolved.join('/') as VfsPath;
}

export function assertVfsPath(raw: string): VfsPath {
  const normalized = normalizeVfsPath(raw);
  if (normalized === null) {
    throw new VfsPathError(raw);
  }
  return normalized;
}

export function joinVfsPath(base: VfsPath | string, relative: string): VfsPath | null {
  if (base.includes('\0') || relative.includes('\0')) return null;
  const normalizedBase = normalizeVfsPath(base);
  if (normalizedBase === null) return null;
  if (relative === '') return normalizedBase;
  const combined = normalizedBase === '' ? relative : `${normalizedBase}/${relative}`;
  return normalizeVfsPath(combined);
}

export function dirnameVfsPath(path: VfsPath): VfsPath {
  const slash = path.lastIndexOf('/');
  return (slash < 0 ? '' : path.slice(0, slash)) as VfsPath;
}

export function basenameVfsPath(path: VfsPath): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? path : path.slice(slash + 1);
}

export function hasPrefixVfsPath(path: VfsPath, prefix: VfsPath): boolean {
  if (prefix === VFS_ROOT) return true;
  return path === prefix || path.startsWith(`${prefix}/`);
}

export function stripPrefixVfsPath(path: VfsPath, prefix: VfsPath): VfsPath | null {
  if (prefix === VFS_ROOT) return path;
  if (path === prefix) return VFS_ROOT;
  if (path.startsWith(`${prefix}/`)) {
    return path.slice(prefix.length + 1) as VfsPath;
  }
  return null;
}

/**
 * Normalize an iterable of raw paths and detect distinct raw paths that collapse
 * onto the same canonical VfsPath. Exact duplicate raw strings are deduplicated
 * without being reported as collisions. Invalid paths (escaping root or NUL) are
 * skipped; callers that need strict validation should check normalizeVfsPath directly.
 */
export function detectNormalizedCollisions(rawPaths: Iterable<string>): NormalizedPathIndex {
  const normalized = new Map<VfsPath, string>();
  const originalsByCanonical = new Map<VfsPath, Set<string>>();

  for (const raw of rawPaths) {
    const canonical = normalizeVfsPath(raw);
    if (canonical === null) continue;
    if (!normalized.has(canonical)) {
      normalized.set(canonical, raw);
    }
    let set = originalsByCanonical.get(canonical);
    if (!set) {
      set = new Set();
      originalsByCanonical.set(canonical, set);
    }
    set.add(raw);
  }

  const collisions: NormalizedCollision[] = [];
  for (const [canonical, set] of originalsByCanonical) {
    if (set.size > 1) {
      collisions.push({ canonical, originals: [...set] });
    }
  }

  return { normalized, collisions };
}
