import type { ArchiveEntry, ArchiveReader } from '../archive/types';
import { buildArchiveEntryPath } from '../utils/zipLoaderPolicy';
import {
  assertValidRangeBounds,
  compareVfsPaths,
  makeFileStat,
  notifyMountError,
} from './mountUtils';
import {
  VFS_ROOT,
  detectNormalizedCollisions,
  hasPrefixVfsPath,
  normalizeVfsPath,
  type NormalizedCollision,
} from './paths';
import type { VfsMount, VfsPath, VfsReadOptions, VfsStat } from './types';

export interface ArchiveMount extends VfsMount {
  readonly collisions: readonly NormalizedCollision[];
}

export interface CreateArchiveMountOptions {
  id?: string;
  ownsReader?: boolean;
  modelSubdir?: VfsPath;
  signal?: AbortSignal;
}

let nextArchiveMountId = 1;

function reportBudgetExceeded(path: VfsPath, maxBytes: number, options?: VfsReadOptions): never {
  const message = `${path} exceeds the ${maxBytes} byte read budget.`;
  notifyMountError(options?.onError, { kind: 'network', message });
  throw new Error(message);
}

function buildArchiveMountFromMap(
  entries: Map<VfsPath, ArchiveEntry>,
  collisions: readonly NormalizedCollision[],
  options: {
    id: string;
    modelSubdir?: VfsPath;
    onDispose?: () => Promise<void>;
  },
): ArchiveMount {
  const sortedPaths = [...entries.keys()].sort(compareVfsPaths);
  let disposePromise: Promise<void> | null = null;

  const readFile = async (path: VfsPath, readOptions?: VfsReadOptions): Promise<File | null> => {
    readOptions?.signal?.throwIfAborted();
    const canonical = normalizeVfsPath(path);
    if (canonical === null) return null;
    const entry = entries.get(canonical);
    if (!entry) return null;

    const maxBytes = readOptions?.maxBytes;
    if (maxBytes !== undefined && entry.size > maxBytes) {
      reportBudgetExceeded(canonical, maxBytes, readOptions);
    }

    const extracted = await entry.extract({
      signal: readOptions?.signal,
      priority: readOptions?.priority,
    });
    readOptions?.signal?.throwIfAborted();

    if (maxBytes !== undefined && extracted.size > maxBytes) {
      reportBudgetExceeded(canonical, maxBytes, readOptions);
    }
    return extracted;
  };

  return {
    id: options.id,
    kind: 'archive',
    readonly: true,
    enumerable: true,
    modelSubdir: options.modelSubdir,
    collisions,

    async list(prefix?: VfsPath, signal?: AbortSignal): Promise<readonly VfsStat[]> {
      signal?.throwIfAborted();
      const normalizedPrefix = prefix === undefined ? VFS_ROOT : normalizeVfsPath(prefix);
      if (normalizedPrefix === null) return [];

      const stats: VfsStat[] = [];
      for (const path of sortedPaths) {
        if (!hasPrefixVfsPath(path, normalizedPrefix)) continue;
        const entry = entries.get(path);
        if (entry) stats.push(makeFileStat(path, entry.size, entry.lastModified));
      }
      return stats;
    },

    async stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null> {
      signal?.throwIfAborted();
      const canonical = normalizeVfsPath(path);
      if (canonical === null) return null;
      const entry = entries.get(canonical);
      return entry ? makeFileStat(canonical, entry.size, entry.lastModified) : null;
    },

    readFile,

    async readRange(
      path: VfsPath,
      offset: number,
      length: number,
      readOptions?: VfsReadOptions,
    ): Promise<Uint8Array<ArrayBuffer> | null> {
      readOptions?.signal?.throwIfAborted();
      assertValidRangeBounds(offset, length);

      const file = await readFile(path, readOptions);
      if (!file) return null;
      if (offset > file.size || length > file.size - offset) {
        throw new RangeError(
          `Range [${offset}, ${offset + length}) is out of bounds for ${path} (${file.size} bytes).`,
        );
      }
      const bytes = new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
      readOptions?.signal?.throwIfAborted();
      return bytes;
    },

    // src/archive/indexedEntry.ts already yields zero-copy slice Files for stored local
    // archive entries and OPFS-streamed Files for large model entries.
    openSeekableFile(path: VfsPath, readOptions?: VfsReadOptions): Promise<File | null> {
      return readFile(path, readOptions);
    },

    dispose(): Promise<void> {
      if (!disposePromise) {
        entries.clear();
        sortedPaths.length = 0;
        disposePromise = options.onDispose ? options.onDispose() : Promise.resolve();
      }
      return disposePromise;
    },
  };
}

/**
 * Mount a pre-indexed map of ArchiveEntry values (e.g. from cameraImport/nativeMedia)
 * without re-enumerating the ArchiveReader.
 */
export function createArchiveEntriesMount(
  rawEntries: ReadonlyMap<string, ArchiveEntry>,
  options?: Pick<CreateArchiveMountOptions, 'id' | 'modelSubdir'>,
): ArchiveMount {
  const { normalized, collisions } = detectNormalizedCollisions(rawEntries.keys());
  const entries = new Map<VfsPath, ArchiveEntry>();
  for (const [canonical, rawPath] of normalized) {
    const entry = rawEntries.get(rawPath);
    if (entry) entries.set(canonical, entry);
  }
  return buildArchiveMountFromMap(entries, collisions, {
    id: options?.id ?? `archive-entries-${nextArchiveMountId++}`,
    modelSubdir: options?.modelSubdir,
  });
}

export async function createArchiveMount(
  reader: ArchiveReader,
  options?: CreateArchiveMountOptions,
): Promise<ArchiveMount> {
  options?.signal?.throwIfAborted();
  const files = await reader.getFilesArray();
  options?.signal?.throwIfAborted();

  const rawPaths = files.map((item) => buildArchiveEntryPath(item.path, item.file.name));
  const { normalized, collisions } = detectNormalizedCollisions(rawPaths);
  const entries = new Map<VfsPath, ArchiveEntry>();
  for (let i = 0; i < files.length; i++) {
    const item = files[i];
    const rawPath = rawPaths[i];
    const canonical = normalizeVfsPath(rawPath);
    if (canonical === null) continue;
    if (!entries.has(canonical) && normalized.get(canonical) === rawPath) {
      entries.set(canonical, item.file);
    }
  }

  const ownsReader = options?.ownsReader ?? true;
  return buildArchiveMountFromMap(entries, collisions, {
    id: options?.id ?? `archive-${nextArchiveMountId++}`,
    modelSubdir: options?.modelSubdir,
    onDispose: ownsReader
      ? async () => {
          await reader.close();
        }
      : undefined,
  });
}
