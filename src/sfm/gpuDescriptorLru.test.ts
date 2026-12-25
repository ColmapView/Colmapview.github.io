import { describe, expect, it } from 'vitest';
import { GpuDescriptorLru } from './gpuDescriptorLru';

describe('GpuDescriptorLru', () => {
  it('tracks resident bytes, updates existing entries, and evicts oldest unpinned entries', () => {
    const lru = new GpuDescriptorLru(100);
    lru.mark('a', 40);
    lru.mark('b', 40);
    expect(lru.residentBytes).toBe(80);
    expect(lru.size).toBe(2);

    // Touch 'a' so 'b' becomes the oldest.
    lru.touch('a');
    lru.mark('c', 40);
    expect(lru.has('b')).toBe(false);
    expect(lru.has('a')).toBe(true);
    expect(lru.has('c')).toBe(true);
    expect(lru.residentBytes).toBe(80);

    // Updating an existing key adjusts bytes without duplicating.
    lru.mark('a', 25);
    expect(lru.residentBytes).toBe(65);
    expect(lru.size).toBe(2);
  });

  it('never evicts pinned entries or the newly inserted entry and retains at least 2 entries', () => {
    const lru = new GpuDescriptorLru(100);
    lru.mark('a', 60);
    lru.pin('a');
    lru.pin('a');
    lru.mark('b', 60);
    // Size is 2: keeps at least 2 entries even over budget.
    expect(lru.size).toBe(2);
    expect(lru.isHighPressure(0.75)).toBe(true);

    lru.mark('c', 60);
    // 'a' is pinned so 'b' must be evicted instead.
    expect(lru.has('a')).toBe(true);
    expect(lru.has('b')).toBe(false);
    expect(lru.has('c')).toBe(true);

    // Double-pin requires two unpins before eviction is allowed.
    lru.unpin('a');
    expect(lru.isPinned('a')).toBe(true);
    lru.mark('d', 60);
    expect(lru.has('a')).toBe(true);
    expect(lru.has('c')).toBe(false);

    lru.unpin('a');
    expect(lru.isPinned('a')).toBe(false);
    lru.mark('e', 60);
    expect(lru.has('a')).toBe(false);
    expect(lru.has('d')).toBe(true);
    expect(lru.has('e')).toBe(true);
  });

  it('updates effective budget and pressure threshold', () => {
    const lru = new GpuDescriptorLru(200);
    lru.mark('a', 100);
    expect(lru.isHighPressure(0.75)).toBe(false);
    lru.setEffectiveBudgetBytes(100);
    expect(lru.effectiveBudgetBytes).toBe(100);
    expect(lru.isHighPressure(0.75)).toBe(true);
  });
});
