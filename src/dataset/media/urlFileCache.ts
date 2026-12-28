import type { ImageFileCache } from '../../utils/imageFileRequestState';
import {
  sharedUrlFileCachePool,
  type UrlFileCachePool,
  type UrlFileCachePoolEntry,
} from './urlFileCachePool';

export const URL_FILE_CACHE_BUDGET_BYTES = 128 * 1024 * 1024;
export interface UrlFileCacheStats {
  budgetBytes: number;
  retainedBytes: number;
  count: number;
  evictions: number;
  oversizedBypasses: number;
}

export interface CreateUrlFileCacheOptions {
  /** Human-readable cache identifier reported in pool stats. */
  name?: string;
  /** Shared byte-budget pool coordinating eviction across caches. */
  pool?: UrlFileCachePool;
}

interface CacheRecord {
  file: File;
  namespace: string;
  poolEntry: UrlFileCachePoolEntry;
}

let nextCacheId = 1;

/** Shared ownership budget. Removing a File reference never revokes consumers' URLs. */
export function createUrlFileCache(
  budgetBytes = URL_FILE_CACHE_BUDGET_BYTES,
  options: CreateUrlFileCacheOptions = {},
) {
  const budget = Math.max(0, budgetBytes);
  const pool = options.pool ?? sharedUrlFileCachePool;
  const cacheName = options.name ?? `urlFileCache#${nextCacheId++}`;
  const entries = new Map<string, CacheRecord>();
  const totals = new Map<string, { count: number; sizeBytes: number }>();
  let retainedBytes = 0;
  let evictions = 0;
  let oversizedBypasses = 0;

  function removeInternal(key: string, fromPool: boolean) {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    retainedBytes -= entry.file.size;
    const stats = totals.get(entry.namespace)!;
    stats.count -= 1;
    stats.sizeBytes -= entry.file.size;
    if (fromPool) {
      pool.remove(entry.poolEntry);
    }
  }

  return {
    scope(namespace: string): ImageFileCache {
      if (!totals.has(namespace)) totals.set(namespace, { count: 0, sizeBytes: 0 });
      const scopedKey = (key: string) => JSON.stringify([namespace, key]);
      const scopedCacheName = `${cacheName}:${namespace}`;
      return {
        // Snapshot enumeration must not make unrelated resources recently used.
        peek(key) { return entries.get(scopedKey(key))?.file; },
        get(key) {
          const identity = scopedKey(key);
          const entry = entries.get(identity);
          if (entry) {
            entries.delete(identity);
            entries.set(identity, entry);
            pool.touch(entry.poolEntry);
          }
          return entry?.file;
        },
        set(key, file) {
          const identity = scopedKey(key);
          removeInternal(identity, true);
          if (file.size > budget || file.size > pool.budgetBytes) {
            oversizedBypasses += 1;
            return;
          }
          while (retainedBytes + file.size > budget && entries.size > 0) {
            removeInternal(entries.keys().next().value!, true);
            evictions += 1;
          }
          const poolEntry: UrlFileCachePoolEntry = {
            cacheName: scopedCacheName,
            sizeBytes: file.size,
            evict: () => {
              // Invoked by pool when another cache needs space under the shared cap.
              if (entries.has(identity)) {
                removeInternal(identity, false);
                evictions += 1;
              }
            },
          };
          if (!pool.reserve(poolEntry, file.size)) {
            oversizedBypasses += 1;
            return;
          }
          pool.add(poolEntry);
          entries.set(identity, { file, namespace, poolEntry });
          retainedBytes += file.size;
          const stats = totals.get(namespace)!;
          stats.count += 1;
          stats.sizeBytes += file.size;
        },
        delete(key) { removeInternal(scopedKey(key), true); },
        clear() {
          for (const [key, entry] of entries) {
            if (entry.namespace === namespace) removeInternal(key, true);
          }
        },
        getStats() { return { ...totals.get(namespace)! }; },
      };
    },
    getStats(): UrlFileCacheStats {
      return { budgetBytes: budget, retainedBytes, count: entries.size, evictions, oversizedBypasses };
    },
  };
}
