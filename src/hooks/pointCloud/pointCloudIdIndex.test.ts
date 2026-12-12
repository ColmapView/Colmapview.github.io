import { describe, expect, it } from 'vitest';
import { createGeometryLookup, createPointCloudKernel } from './pointCloudKernel';
import { computeSelectedPointOverlay } from './pointCloudSelectionOverlay';

function geometryFor(point3DIds: BigUint64Array | null, count = point3DIds!.length) {
  const kernel = createPointCloudKernel({
    positions: Float32Array.from({ length: count * 3 }, (_, index) => index),
    point3DIds, fromMap: false, colors: null, errors: null, trackLengths: null,
  });
  return kernel.render({
    filters: { minTrackLength: 1, maxReprojectionError: 1000, thinning: 0 },
    style: { colorMode: 'rgb', floorColorMode: 'off', pointDistances: null, distanceThreshold: 0 },
    limit: Infinity,
  }, true).geometry!;
}

describe('compact point ID lookup', () => {
  it('provides bounded one-based IDs without storing an index for implicit full geometry', () => {
    const geometry = geometryFor(null, 3);
    expect(geometry.point3DIds).toBeNull();
    expect(geometry.order).toBeNull();
    const lookup = createGeometryLookup(geometry);
    expect(lookup.get(0)).toBe(1n);
    expect(lookup.get(2)).toBe(3n);
    expect(lookup.get(3)).toBeUndefined();
    expect(lookup.get(-1)).toBeUndefined();
    expect(lookup.findIndex!(3n)).toBe(2);
    expect(lookup.findIndex!(0n)).toBe(-1);
    expect(lookup.findIndex!(9007199254741001n)).toBe(-1);
  });

  it.each([false, true])('finds sparse uint64 IDs without numeric precision loss (sorted=%s)', sorted => {
    const ascending = [0n, 10n, 65536n, 9007199254741000n, 9007199254741001n, 0xffffffffffffffffn];
    const ids = sorted ? ascending : [ascending[4], ascending[1], ascending[5], ascending[2], ascending[0], ascending[3]];
    const view = new BigUint64Array([22n, ...ids, 8n]).subarray(1, 1 + ids.length);
    const geometry = geometryFor(view);
    expect(geometry.order).toEqual(sorted ? null : new Uint32Array([4, 1, 3, 5, 0, 2]));
    const lookup = createGeometryLookup(geometry);
    ids.forEach((id, index) => {
      expect(lookup.get(index)).toBe(id);
      expect(lookup.findIndex!(id)).toBe(index);
    });
    expect(lookup.findIndex!(11n)).toBe(-1);
    expect(lookup.get(ids.length)).toBeUndefined();
  });

  it('installs an unsorted index without scanning and preserves rendered order for sparse selection', () => {
    const count = 10_000;
    const ids = BigUint64Array.from({ length: count }, (_, index) => BigInt((count - index) * 11 + 5));
    const geometry = geometryFor(ids);
    let reads = 0;
    geometry.point3DIds = new Proxy(ids, {
      get(target, key) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, target);
      },
    });
    const lookup = createGeometryLookup(geometry);
    const overlay = computeSelectedPointOverlay({
      pointCount: count, point3DIds: null, pointIdLookup: lookup, positions: geometry.positions,
      selectedPointIds: new Set([ids[9000], ids[0], 9n]), highlightColor: [1, 0, 0],
    });
    expect(overlay.selectedPositions).toEqual(new Float32Array([0, 1, 2, 27000, 27001, 27002]));
    expect(reads).toBeLessThan(50);
  });

  it.each([[10n, 10n, 30n], [30n, 10n, 30n]])('preserves every selected row with duplicate IDs (case %#)', (...ids) => {
    const geometry = geometryFor(new BigUint64Array(ids));
    const lookup = createGeometryLookup(geometry);
    expect(lookup.findIndex).toBeUndefined();
    const overlay = computeSelectedPointOverlay({
      pointCount: ids.length, point3DIds: null, pointIdLookup: lookup, positions: geometry.positions,
      selectedPointIds: new Set([ids[0]]), highlightColor: [1, 0, 0],
    });
    expect(Array.from(overlay.selectedPositions!)).toEqual(ids.flatMap((id, index) =>
      id === ids[0] ? Array.from(geometry.positions.subarray(index * 3, index * 3 + 3)) : []));
  });
});
