/**
 * Shared byte-budget coordinator across multiple UrlFileCache instances.
 *
 * Each cache keeps its own local LRU cap while registering retained entries
 * with a pool so the aggregate memory across URL, ZIP, VFS, imported-media,
 * and video-frame caches cannot silently exceed a shared budget.
 */

export const DEFAULT_URL_FILE_CACHE_POOL_BUDGET_BYTES = 256 * 1024 * 1024;

export interface UrlFileCachePoolStats {
  budgetBytes: number;
  retainedBytes: number;
  count: number;
  evictions: number;
  byCache: Record<string, { count: number; sizeBytes: number }>;
}

export interface UrlFileCachePoolEntry {
  readonly cacheName: string;
  readonly sizeBytes: number;
  /** Called when the pool evicts this entry to stay under the aggregate cap. */
  readonly evict: () => void;
}

export interface UrlFileCachePool {
  readonly budgetBytes: number;
  /**
   * Ensure there is room for `sizeBytes` in the pool by evicting the oldest
   * entries across all participating caches (excluding `entry` if already present).
   * Returns false when `sizeBytes` alone exceeds the pool budget.
   */
  reserve(entry: UrlFileCachePoolEntry, sizeBytes: number): boolean;
  /** Record an already-reserved entry in the pool's global LRU order. */
  add(entry: UrlFileCachePoolEntry): void;
  /** Refresh an entry's recency in the pool's global LRU order. */
  touch(entry: UrlFileCachePoolEntry): void;
  /** Remove an entry from the pool without invoking its `evict` callback. */
  remove(entry: UrlFileCachePoolEntry): void;
  /** Current aggregate stats and per-cache breakdown. */
  getStats(): UrlFileCachePoolStats;
}

export function createUrlFileCachePool(
  budgetBytes = DEFAULT_URL_FILE_CACHE_POOL_BUDGET_BYTES,
): UrlFileCachePool {
  const budget = Math.max(0, budgetBytes);
  const entries = new Set<UrlFileCachePoolEntry>();
  const totals = new Map<string, { count: number; sizeBytes: number }>();
  let retainedBytes = 0;
  let evictions = 0;

  function deleteInternal(entry: UrlFileCachePoolEntry): void {
    if (!entries.delete(entry)) return;
    retainedBytes -= entry.sizeBytes;
    const bucket = totals.get(entry.cacheName);
    if (bucket) {
      bucket.count -= 1;
      bucket.sizeBytes -= entry.sizeBytes;
      if (bucket.count <= 0) {
        totals.delete(entry.cacheName);
      }
    }
  }

  return {
    get budgetBytes() {
      return budget;
    },
    reserve(entry, sizeBytes) {
      if (sizeBytes > budget) return false;
      const existingBytes = entries.has(entry) ? entry.sizeBytes : 0;
      const needed = sizeBytes - existingBytes;
      if (needed <= 0) return true;

      // Collect victims via iteration; evict callbacks call `remove(victim)` safely.
      while (retainedBytes + needed > budget && entries.size > 0) {
        const oldest = entries.values().next().value;
        if (!oldest) break;
        if (oldest === entry) {
          // Move `entry` to the end so we never evict the slot being replaced.
          entries.delete(oldest);
          entries.add(oldest);
          if (entries.size === 1) break;
          continue;
        }
        deleteInternal(oldest);
        evictions += 1;
        oldest.evict();
      }
      return retainedBytes + needed <= budget;
    },
    add(entry) {
      if (entries.has(entry)) {
        deleteInternal(entry);
      }
      entries.add(entry);
      retainedBytes += entry.sizeBytes;
      let bucket = totals.get(entry.cacheName);
      if (!bucket) {
        bucket = { count: 0, sizeBytes: 0 };
        totals.set(entry.cacheName, bucket);
      }
      bucket.count += 1;
      bucket.sizeBytes += entry.sizeBytes;
    },
    touch(entry) {
      if (!entries.has(entry)) return;
      entries.delete(entry);
      entries.add(entry);
    },
    remove(entry) {
      deleteInternal(entry);
    },
    getStats() {
      const byCache: Record<string, { count: number; sizeBytes: number }> = {};
      for (const [name, bucket] of totals) {
        byCache[name] = { count: bucket.count, sizeBytes: bucket.sizeBytes };
      }
      return {
        budgetBytes: budget,
        retainedBytes,
        count: entries.size,
        evictions,
        byCache,
      };
    },
  };
}

/** Process-wide shared pool coordinating all UrlFileCache instances by default. */
export const sharedUrlFileCachePool = createUrlFileCachePool();
