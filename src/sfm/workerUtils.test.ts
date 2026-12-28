import { describe, expect, it } from 'vitest';
import { buildProsacOrder, computeInlierSpread } from './workerUtils';

describe('buildProsacOrder', () => {
  it('returns indices sorted by ascending distance', () => {
    const distances = new Float32Array([0.8, 0.2, 0.5, 0.1, 0.4]);
    const order = buildProsacOrder(distances, distances.length);
    expect(order).not.toBeNull();
    expect(Array.from(order!)).toEqual([3, 1, 4, 2, 0]);
  });

  it('breaks equal-distance ties deterministically by lower index first', () => {
    const distances = new Float32Array([0.5, 0.25, 0.5, 0.25, 0.5, 0.25]);
    const first = buildProsacOrder(distances, distances.length);
    const second = buildProsacOrder(distances, distances.length);
    expect(first).not.toBeNull();
    expect(Array.from(first!)).toEqual([1, 3, 5, 0, 2, 4]);
    expect(Array.from(second!)).toEqual(Array.from(first!));
  });

  it('handles negative numbers, -0, and +0 cleanly in the float64 key path', () => {
    const distances = new Float32Array([1.0, -0, -2.5, 0, -0.5, -2.5]);
    const order = buildProsacOrder(distances, distances.length);
    expect(order).not.toBeNull();
    expect(Array.from(order!)).toEqual([2, 5, 4, 1, 3, 0]);
  });

  it('respects count smaller than distances.length and returns null for invalid bounds', () => {
    const distances = new Float32Array([0.9, 0.3, 0.1, 0.0]);
    expect(Array.from(buildProsacOrder(distances, 3)!)).toEqual([2, 1, 0]);
    expect(buildProsacOrder(distances, 0)).toBeNull();
    expect(buildProsacOrder(distances, -4)).toBeNull();
    expect(buildProsacOrder(distances, 5)).toBeNull();
  });

  it('returns null when any considered distance is non-finite', () => {
    expect(buildProsacOrder(new Float32Array([0.1, NaN, 0.2]), 3)).toBeNull();
    expect(buildProsacOrder(new Float32Array([0.1, Infinity, 0.2]), 3)).toBeNull();
    expect(buildProsacOrder(new Float32Array([0.1, -Infinity, 0.2]), 3)).toBeNull();
    // Non-finite past `count` is ignored.
    expect(Array.from(buildProsacOrder(new Float32Array([0.3, 0.1, NaN]), 2)!)).toEqual([1, 0]);
  });

  it('matches ascending order and stable tie-breaking on the large count (> 65535) path', () => {
    const count = 65_537;
    const distances = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      distances[i] = (count - 1 - i) % 100;
    }
    const order = buildProsacOrder(distances, count);
    expect(order).not.toBeNull();
    expect(order!.length).toBe(count);

    for (let i = 1; i < count; i++) {
      const prev = order![i - 1];
      const curr = order![i];
      const prevD = distances[prev];
      const currD = distances[curr];
      expect(prevD < currD || (prevD === currD && prev < curr)).toBe(true);
    }
  });
});

describe('computeInlierSpread', () => {
  it('returns all zeros for empty inputs or when no entry exceeds 0.5', () => {
    expect(
      computeInlierSpread(new Float32Array(0), new Float32Array(0), new Float32Array(0)),
    ).toEqual({
      count: 0,
      uniqueA: 0,
      uniqueB: 0,
      extentA: 0,
      extentB: 0,
    });

    const ptsA = new Float32Array([0, 0, 100, 100]);
    const ptsB = new Float32Array([10, 10, 200, 200]);
    const mask = new Float32Array([0, 0.5]);
    expect(computeInlierSpread(ptsA, ptsB, mask)).toEqual({
      count: 0,
      uniqueA: 0,
      uniqueB: 0,
      extentA: 0,
      extentB: 0,
    });
  });

  it('counts unique rounded integer cells and computes Euclidean extents for inliers', () => {
    const ptsA = new Float32Array([
      10.1, 20.2,
      10.4, 19.9, // rounds to same cell (10, 20) as first point
      13.0, 24.0, // dx=3, dy=4 from (10, 20) -> approx 5
      999, 999,   // outlier ignored
    ]);
    const ptsB = new Float32Array([
      0, 0,
      6, 8,
      6, 8, // duplicate in B
      500, 500,
    ]);
    const mask = new Float32Array([1, 0.51, 1, 0]);

    const spread = computeInlierSpread(ptsA, ptsB, mask);
    expect(spread.count).toBe(3);
    expect(spread.uniqueA).toBe(2);
    expect(spread.uniqueB).toBe(2);
    expect(spread.extentA).toBeCloseTo(Math.hypot(13.0 - 10.1, 24.0 - 19.9), 5);
    expect(spread.extentB).toBeCloseTo(10, 5);
  });

  it('clamps iteration to the shortest of ptsA, ptsB, and inlierMask', () => {
    const ptsA = new Float32Array([0, 0, 3, 4, 100, 100]);
    const ptsB = new Float32Array([0, 0, 5, 12]); // only 2 points
    const mask = new Float32Array([1, 1, 1, 1]);

    const spread = computeInlierSpread(ptsA, ptsB, mask);
    expect(spread.count).toBe(2);
    expect(spread.uniqueA).toBe(2);
    expect(spread.uniqueB).toBe(2);
    expect(spread.extentA).toBeCloseTo(5, 5);
    expect(spread.extentB).toBeCloseTo(13, 5);
  });

  it('handles very large coordinates via string-key fallback without collision', () => {
    const big = 2 ** 26;
    const ptsA = new Float32Array([big, 0, big, 8, big + 8, 0]);
    const ptsB = new Float32Array([0, 0, 0, 0, 0, 0]);
    const mask = new Float32Array([1, 1, 1]);

    const spread = computeInlierSpread(ptsA, ptsB, mask);
    expect(spread.count).toBe(3);
    expect(spread.uniqueA).toBe(3);
    expect(spread.uniqueB).toBe(1);
    expect(spread.extentB).toBe(0);
  });
});
