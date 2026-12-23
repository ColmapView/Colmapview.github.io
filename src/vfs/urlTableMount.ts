import { VFS_ROOT, basenameVfsPath, hasPrefixVfsPath } from './paths';
import {
  compareVfsPaths,
  openRemoteSeekableFile,
  readRemoteUrlFile,
  readRemoteUrlRange,
  validateRangeBounds,
  type HttpTransportOptions,
} from './remoteHttpMount';
import type { ExternalUrlBinding, VfsMount, VfsPath, VfsReadOptions, VfsStat } from './types';

export interface UrlTableMountOptions extends HttpTransportOptions {
  readonly id?: string;
  readonly modelSubdir?: VfsPath;
}

interface TableEntry {
  readonly binding: ExternalUrlBinding;
  readonly stat: VfsStat;
  readonly filename: string;
}

export function createUrlTableMount(
  bindings: ReadonlyMap<VfsPath, ExternalUrlBinding>,
  options?: UrlTableMountOptions,
): VfsMount {
  const transport: HttpTransportOptions = {
    fetchImpl: options?.fetchImpl,
    scheduler: options?.scheduler,
  };

  const entries = new Map<VfsPath, TableEntry>();
  const sortedStats: VfsStat[] = [];

  for (const [path, binding] of bindings) {
    // Preserve the exact URL and query string verbatim without re-encoding or normalizing.
    const preservedBinding: ExternalUrlBinding = {
      url: binding.url,
      filename: binding.filename,
      ...(binding.size !== undefined ? { size: binding.size } : {}),
    };
    const stat: VfsStat = {
      path,
      size: binding.size ?? 0,
      kind: 'file',
    };
    const filename = binding.filename || basenameVfsPath(path);
    entries.set(path, { binding: preservedBinding, stat, filename });
    sortedStats.push(stat);
  }
  sortedStats.sort((a, b) => compareVfsPaths(a.path, b.path));

  return {
    id: options?.id ?? 'url-table',
    kind: 'url-table',
    readonly: true,
    enumerable: true,
    modelSubdir: options?.modelSubdir,

    async list(prefix?: VfsPath, signal?: AbortSignal): Promise<readonly VfsStat[]> {
      signal?.throwIfAborted();
      const targetPrefix = prefix ?? VFS_ROOT;
      if (targetPrefix === VFS_ROOT) {
        return sortedStats;
      }
      return sortedStats.filter(stat => hasPrefixVfsPath(stat.path, targetPrefix));
    },

    async stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null> {
      signal?.throwIfAborted();
      return entries.get(path)?.stat ?? null;
    },

    async readFile(path: VfsPath, readOptions?: VfsReadOptions): Promise<File | null> {
      readOptions?.signal?.throwIfAborted();
      const entry = entries.get(path);
      if (!entry) {
        return null;
      }
      return readRemoteUrlFile(entry.binding.url, entry.filename, transport, readOptions);
    },

    async readRange(path: VfsPath, offset: number, length: number, readOptions?: VfsReadOptions): Promise<Uint8Array<ArrayBuffer> | null> {
      readOptions?.signal?.throwIfAborted();
      validateRangeBounds(offset, length);
      const entry = entries.get(path);
      if (!entry) {
        return null;
      }
      return readRemoteUrlRange(entry.binding.url, entry.filename, offset, length, transport, readOptions);
    },

    async openSeekableFile(path: VfsPath, readOptions?: VfsReadOptions): Promise<File | null> {
      readOptions?.signal?.throwIfAborted();
      const entry = entries.get(path);
      if (!entry) {
        return null;
      }
      return openRemoteSeekableFile(entry.binding.url, entry.filename, transport, readOptions);
    },

    async dispose(): Promise<void> {},
  };
}
