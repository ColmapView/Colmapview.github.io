import { describe, expect, it } from 'vitest';
import { createUrlFileCache } from './urlFileCache';
import { createUrlFileCachePool } from './urlFileCachePool';

function makeFile(bytes: number, name: string): File {
  return new File([new Uint8Array(bytes)], name, { type: 'application/octet-stream' });
}

describe('urlFileCachePool', () => {
  it('enforces a shared aggregate byte budget across multiple caches using global LRU eviction', () => {
    const pool = createUrlFileCachePool(20);
    const cacheA = createUrlFileCache(16, { name: 'cacheA', pool }).scope('display');
    const cacheB = createUrlFileCache(16, { name: 'cacheB', pool }).scope('mask');

    const a1 = makeFile(8, 'a1');
    const b1 = makeFile(8, 'b1');
    const b2 = makeFile(8, 'b2');

    cacheA.set('a1', a1);
    cacheB.set('b1', b1);
    expect(pool.getStats()).toMatchObject({
      budgetBytes: 20,
      retainedBytes: 16,
      count: 2,
      evictions: 0,
      byCache: {
        'cacheA:display': { count: 1, sizeBytes: 8 },
        'cacheB:mask': { count: 1, sizeBytes: 8 },
      },
    });

    // Adding b2 (8 bytes) overflows pool (16 + 8 > 20), evicting oldest globally (a1).
    cacheB.set('b2', b2);
    expect(cacheA.peek?.('a1')).toBeUndefined();
    expect(cacheB.peek?.('b1')).toBe(b1);
    expect(cacheB.peek?.('b2')).toBe(b2);
    expect(pool.getStats()).toMatchObject({
      retainedBytes: 16,
      count: 2,
      evictions: 1,
      byCache: {
        'cacheB:mask': { count: 2, sizeBytes: 16 },
      },
    });
  });

  it('refreshes global LRU recency on get() but not on peek()', () => {
    const pool = createUrlFileCachePool(16);
    const cacheA = createUrlFileCache(16, { name: 'a', pool }).scope('img');
    const cacheB = createUrlFileCache(16, { name: 'b', pool }).scope('img');

    const f1 = makeFile(8, '1');
    const f2 = makeFile(8, '2');
    const f3 = makeFile(8, '3');

    cacheA.set('1', f1);
    cacheB.set('2', f2);

    // Peek does NOT refresh recency of '1'.
    expect(cacheA.peek?.('1')).toBe(f1);
    // Get DOES refresh recency of '1'.
    expect(cacheA.get('1')).toBe(f1);

    cacheA.set('3', f3);
    expect(cacheA.peek?.('1')).toBe(f1);
    expect(cacheB.peek?.('2')).toBeUndefined();
    expect(cacheA.peek?.('3')).toBe(f3);
  });

  it('releases pool budget when entries are deleted or cleared and bypasses oversized files', () => {
    const pool = createUrlFileCachePool(10);
    const owner = createUrlFileCache(10, { name: 'c', pool });
    const scope = owner.scope('items');

    scope.set('huge', makeFile(12, 'huge'));
    expect(owner.getStats().oversizedBypasses).toBe(1);
    expect(pool.getStats().count).toBe(0);

    scope.set('small', makeFile(6, 'small'));
    expect(pool.getStats().retainedBytes).toBe(6);

    scope.delete('small');
    expect(pool.getStats().retainedBytes).toBe(0);
    expect(pool.getStats().count).toBe(0);

    scope.set('x', makeFile(5, 'x'));
    scope.set('y', makeFile(5, 'y'));
    scope.clear();
    expect(pool.getStats()).toMatchObject({ retainedBytes: 0, count: 0, byCache: {} });
  });

  it('updates cache-local stats when evicted by another cache in the same pool', () => {
    const pool = createUrlFileCachePool(10);
    const ownerA = createUrlFileCache(10, { name: 'A', pool });
    const ownerB = createUrlFileCache(10, { name: 'B', pool });
    const scopeA = ownerA.scope('s');
    const scopeB = ownerB.scope('s');

    scopeA.set('a', makeFile(6, 'a'));
    scopeB.set('b', makeFile(6, 'b'));

    expect(ownerA.getStats()).toMatchObject({ count: 0, retainedBytes: 0, evictions: 1 });
    expect(scopeA.getStats()).toEqual({ count: 0, sizeBytes: 0 });
    expect(ownerB.getStats()).toMatchObject({ count: 1, retainedBytes: 6, evictions: 0 });
  });
});
