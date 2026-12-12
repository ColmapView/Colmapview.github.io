import { describe, expect, it } from 'vitest';
import {
  createGeometryLookup, createPointCloudKernel,
  type PointCloudColumns, type PointCloudFrame, type PointCloudRequest,
} from './pointCloudKernel';
import { computeSelectedPointOverlay } from './pointCloudSelectionOverlay';

const count = 120_000;
const id = (index: number) => 9_007_199_254_740_993n + BigInt(index) * 17n;
const preview: PointCloudRequest = {
  filters: { minTrackLength: 1, maxReprojectionError: Infinity, thinning: 0 },
  style: { colorMode: 'rgb', floorColorMode: 'off', pointDistances: null, distanceThreshold: 0 },
  limit: 32_768,
};

function columns() {
  const positions = new Float32Array(3 * count);
  const point3DIds = new BigUint64Array(count);
  const trackLengths = new Uint32Array(count);
  const errors = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[3 * i] = i;
    point3DIds[i] = id(i);
    trackLengths[i] = 1 + i % 2;
    errors[i] = i / count;
  }
  return {
    fromMap: false, positions, point3DIds, trackLengths, errors, colors: new Float32Array(3 * count).fill(1),
  } satisfies PointCloudColumns;
}

// Count indexed work rather than asserting elapsed time on a shared runner.
function observeReads<T extends BigUint64Array | Uint32Array>(array: T) {
  let reads = 0;
  const column = new Proxy(array, {
    get(target, key) {
      if (typeof key === 'string' && Number.isInteger(Number(key))) reads++;
      return Reflect.get(target, key, target);
    },
  });
  return { column, get reads() { return reads; } };
}

// Account for whole backing buffers (a tiny subarray can pin an enormous
// allocation). Reused immutable input buffers cost no additional frame bytes.
function additionalBytes(input: PointCloudColumns, { geometry, colors }: PointCloudFrame) {
  const buffers = new Set([colors.buffer]);
  if (geometry) {
    buffers.add(geometry.positions.buffer);
    if (geometry.point3DIds) buffers.add(geometry.point3DIds.buffer);
    if (geometry.order instanceof Uint32Array) buffers.add(geometry.order.buffer);
  }
  buffers.delete(input.positions.buffer);
  if (input.point3DIds) buffers.delete(input.point3DIds.buffer);
  let bytes = 0;
  for (const buffer of buffers) bytes += buffer.byteLength;
  return bytes;
}

describe('point rendering work and storage budgets', () => {
  it('bounds a distributed sparse preview and adds only RGB storage to the full identity cloud', () => {
    const input = columns();
    const kernel = createPointCloudKernel(input);
    const first = kernel.render(preview, true);
    const lastX = first.geometry!.positions.at(-3)!;
    expect(lastX).toBeGreaterThan(count - 10);
    expect(first.geometry!.point3DIds!.at(-1)).toBe(id(lastX));
    expect(first.colors.length).toBe(3 * preview.limit);
    // Two vec3 attributes plus a uint64 ID, no full-sized backing storage.
    expect(additionalBytes(input, first)).toBeLessThanOrEqual(32 * preview.limit);

    const full = kernel.render({ ...preview, limit: Infinity }, true);
    expect(full.geometry!.positions).toBe(input.positions);
    expect(full.geometry!.point3DIds).toBe(input.point3DIds);
    expect(full.colors.length).toBe(3 * count);
    expect(additionalBytes(input, full)).toBeLessThanOrEqual(12 * count);
  });

  it('filters once across preview, refinement and recolor; recolor returns only visible RGB bytes', () => {
    const input = columns();
    const tracks = observeReads(input.trackLengths);
    const kernel = createPointCloudKernel({ ...input, trackLengths: tracks.column });
    const filtered = { ...preview, filters: { ...preview.filters, minTrackLength: 2 } };
    const first = kernel.render(filtered, true);
    expect(first.colors.length).toBe(3 * preview.limit);
    const refined = { ...filtered, limit: Infinity };
    const full = kernel.render(refined, true);
    expect(full.geometry!.positions[0]).toBe(1);
    expect(full.geometry!.point3DIds!.length).toBe(count / 2);
    const recolor = kernel.render({ ...refined, style: { ...refined.style, colorMode: 'error' } }, false);
    expect(recolor.geometry).toBeNull();
    expect(recolor.colors.length).toBe(3 * count / 2);
    expect(recolor.colors.subarray(0, 3)).not.toEqual(full.colors.subarray(0, 3));
    expect(additionalBytes(input, recolor)).toBeLessThanOrEqual(12 * count / 2);
    expect(tracks.reads).toBeLessThanOrEqual(count);
  });

  it('bounds sorted sparse ID reads for lookup installation and overlay by selected IDs, not scene rows', () => {
    const input = columns();
    const { geometry } = createPointCloudKernel(input).render({ ...preview, limit: Infinity }, true);
    const ids = observeReads(geometry!.point3DIds!);
    const lookup = createGeometryLookup({ ...geometry!, point3DIds: ids.column });
    const selectedPointIds = new Set([id(count - 1), id(100) + 1n, id(2)]);
    const overlay = computeSelectedPointOverlay({
      pointCount: count, positions: geometry!.positions, point3DIds: ids.column, pointIdLookup: lookup,
      selectedPointIds, highlightColor: [1, 0, 0], includeColors: false,
    });
    expect(overlay.selectedPositions).toEqual(new Float32Array([2, 0, 0, count - 1, 0, 0]));
    expect(overlay.selectedPositions!.buffer.byteLength).toBeLessThanOrEqual(12 * selectedPointIds.size);
    expect(overlay.selectedColors).toBeNull();
    expect(ids.reads).toBeLessThanOrEqual(2 * selectedPointIds.size * (Math.ceil(Math.log2(count)) + 1));
  });
});
