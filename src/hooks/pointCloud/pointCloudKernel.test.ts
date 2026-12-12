import { describe, expect, it } from 'vitest';
import {
  createGeometryLookup,
  createPointCloudKernel,
  type PointCloudColumns,
  type PointCloudRequest,
  type PointCloudStyle,
} from './pointCloudKernel';
import { computeSelectedPointOverlay } from './pointCloudSelectionOverlay';

const filters = { minTrackLength: 1, maxReprojectionError: 1000, thinning: 0 };
const style: PointCloudStyle = { colorMode: 'rgb', floorColorMode: 'off', pointDistances: null, distanceThreshold: 0 };
const request: PointCloudRequest = { filters, style, limit: Infinity };

function columns(count: number, overrides: Partial<PointCloudColumns> = {}): PointCloudColumns {
  return {
    positions: Float32Array.from({ length: count * 3 }, (_, index) => index),
    colors: null, errors: null, trackLengths: null, point3DIds: null, fromMap: false,
    ...overrides,
  };
}

describe('point cloud kernel', () => {
  it('retains full source geometry, computes tight bounds and emits independent transfer buffers', () => {
    const source = columns(4, {
      positions: new Float32Array([-2, 2, 1, 2, 2, 1, 0, 5, 1, 0, -1, 1]),
      point3DIds: new BigUint64Array([30n, 11n, 9007199254741001n, 2n]),
      colors: new Float32Array([1, 0, 0, 0.5, 0, 1, 0, 1, 0, 1, 1, 1]),
    });
    const kernel = createPointCloudKernel(source);
    const first = kernel.render(request, true);
    expect(first.geometry!.positions).toBe(source.positions);
    expect(first.geometry!.point3DIds).toBe(source.point3DIds);
    expect(first.geometry!.order).toEqual(new Uint32Array([3, 1, 0, 2]));
    expect(first.geometry!.sphere).toEqual({ x: 0, y: 2, z: 1, radius: 3 });
    expect(first.colors).not.toBe(source.colors);
    expect(first.colors[3]).toBeCloseTo(0.21404114, 7);
    expect(source.colors![3]).toBe(0.5);

    const again = kernel.render(request, true);
    expect(again.geometry!.order).not.toBe(first.geometry!.order);
    expect(again.colors).not.toBe(first.colors);
    expect(again.colors).toEqual(first.colors);
    const recolored = kernel.render({ ...request, style: { ...style, colorMode: 'error' } }, false);
    expect(recolored.geometry).toBeNull();
    expect(recolored.colors).toEqual(new Float32Array(12).fill(1));
  });

  it.each([false, true])('filters source rows before compacting positions, colors, IDs and overlay (Map=%s)', fromMap => {
    const point3DIds = new BigUint64Array([30n, 10n, 9007199254741001n, 50n, 40n, 80n, 20n]);
    const ErrorArray = fromMap ? Float64Array : Float32Array;
    const kernel = createPointCloudKernel(columns(7, {
      fromMap, point3DIds,
      errors: new ErrorArray([0, 0, 0.5, 0, 2, 0, 1.5]),
      trackLengths: new Uint32Array([1, 9, 2, 9, 3, 9, 4]),
    }));
    const filtered: PointCloudRequest = {
      filters: { minTrackLength: 2, maxReprojectionError: 1.5, thinning: 1 },
      style: { ...style, colorMode: 'trackLength' }, limit: Infinity,
    };
    const frame = kernel.render(filtered, true);
    const geometry = frame.geometry!;
    expect(geometry.positions).toEqual(new Float32Array([6, 7, 8, 18, 19, 20]));
    expect(geometry.point3DIds).toEqual(new BigUint64Array([9007199254741001n, 20n]));
    expect(frame.colors).toEqual(new Float32Array([0.1, 0.1, 0.5, 0.2, 1, 0.3]));
    const lookup = createGeometryLookup(geometry);
    expect(lookup.get(0)).toBe(9007199254741001n);
    expect(lookup.findIndex!(40n)).toBe(-1);
    const overlay = computeSelectedPointOverlay({
      positions: geometry.positions, pointCount: 2, point3DIds: null, pointIdLookup: lookup,
      selectedPointIds: new Set([30n, 40n, 20n]), highlightColor: [0.25, 0.5, 0.75],
    });
    expect(overlay.selectedPositions).toEqual(new Float32Array([18, 19, 20]));
    expect(overlay.selectedColors).toEqual(new Float32Array([0.25, 0.5, 0.75]));

    const floor = kernel.render({
      ...filtered,
      style: {
        ...style, colorMode: 'error', floorColorMode: 'binary', distanceThreshold: 0.25,
        pointDistances: new Float32Array([2, 2, -0.25, 1, 0, 0, 0.5]),
      },
    }, false);
    expect(floor.geometry).toBeNull();
    expect(floor.colors).toEqual(new Float32Array(fromMap ? [0, 0, 1, 1, 0, 0] : [0.2, 0.9, 0.2, 0.9, 0.2, 0.2]));

    // Transferring or mutating subset output must not affect subsequent requests.
    geometry.positions.fill(-1);
    geometry.point3DIds!.fill(0n);
    (geometry.order as Uint32Array).fill(0);
    frame.colors.fill(0);
    const replay = kernel.render({ ...filtered, filters: { ...filtered.filters } }, true);
    expect(replay.geometry!.positions).toEqual(new Float32Array([6, 7, 8, 18, 19, 20]));
    expect(replay.geometry!.point3DIds).toEqual(new BigUint64Array([9007199254741001n, 20n]));
    expect(replay.geometry!.order).toEqual(new Uint32Array([1, 0]));
    expect(replay.colors).toEqual(new Float32Array([0.1, 0.1, 0.5, 0.2, 1, 0.3]));
  });

  it('honors WASM fast eligibility but still applies defaults and double-precision error cutoffs to Map points', () => {
    const source = columns(4, {
      point3DIds: new BigUint64Array([10n, 11n, 12n, 13n]),
      errors: new Float64Array([1001, 0, 1 + Number.EPSILON, 1]),
      trackLengths: new Uint32Array([1, 0, 1, 1]),
    });
    const wasm = createPointCloudKernel({ ...source, errors: new Float32Array(source.errors!) });
    const map = createPointCloudKernel({ ...source, fromMap: true });
    expect(wasm.render(request, true).geometry!.positions).toBe(source.positions);
    expect(map.render(request, true).geometry!.point3DIds).toEqual(new BigUint64Array([12n, 13n]));
    const tighter = { ...request, filters: { ...filters, maxReprojectionError: 1 } };
    expect(map.render(tighter, true).geometry!.point3DIds).toEqual(new BigUint64Array([13n]));
    expect(wasm.render(tighter, true).geometry!.point3DIds).toEqual(new BigUint64Array([12n, 13n]));
  });

  it.each([false, true])('returns real empty geometry for empty sources and fully filtered data (Map=%s)', fromMap => {
    for (const count of [0, 1]) {
      const kernel = createPointCloudKernel(columns(count, {
        fromMap, errors: new Float32Array(count), trackLengths: new Uint32Array(count),
        point3DIds: new BigUint64Array(count),
      }));
      const frame = kernel.render({ ...request, filters: { ...filters, minTrackLength: 2 } }, true);
      expect(frame.geometry).toEqual({
        positions: new Float32Array(), point3DIds: new BigUint64Array(), order: null,
        sphere: { x: 0, y: 0, z: 0, radius: 0 },
      });
      expect(frame.colors).toEqual(new Float32Array());
      expect(createGeometryLookup(frame.geometry!).get(0)).toBeUndefined();
    }
  });

  it('samples filtered ranks, normalizes against all survivors and refines to exact source order', () => {
    const kernel = createPointCloudKernel(columns(10, {
      errors: new Float32Array([100, 2, 8, 300, 0, 100, 4, 4, 1, 6]),
      trackLengths: new Uint32Array([1, 2, 2, 1, 2, 1, 2, 2, 2, 2]),
    }));
    const preview: PointCloudRequest = {
      filters: { ...filters, minTrackLength: 2 }, style: { ...style, colorMode: 'error' }, limit: 3,
    };
    const result = kernel.render(preview, true);
    expect(result.geometry!.point3DIds).toEqual(new BigUint64Array([2n, 7n, 10n]));
    expect(result.geometry!.positions).toEqual(new Float32Array([3, 4, 5, 18, 19, 20, 27, 28, 29]));
    expect(result.colors).toEqual(new Float32Array([0, 1, 1, 0, 1, 0, 1, 1, 0]));
    const distance: PointCloudStyle = {
      ...style, floorColorMode: 'distance', pointDistances: new Float32Array([100, -2, -8, 300, 0, -100, 4, 4, 1, -6]),
    };
    expect(kernel.render({ ...preview, style: distance }, false).colors).toEqual(result.colors);
    expect(kernel.render({ ...preview, style: { ...distance, pointDistances: new Float32Array(10) } }, false).colors)
      .toEqual(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]));
    const exact = kernel.render({ ...preview, limit: Infinity }, true);
    expect(exact.geometry!.point3DIds).toEqual(new BigUint64Array([2n, 3n, 5n, 7n, 8n, 9n, 10n]));
    expect(exact.colors).toEqual(new Float32Array([
      0, 1, 1, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0.5, 1, 1, 1, 0,
    ]));
    expect(kernel.render(preview, true)).toEqual(result);
    const one = kernel.render({ ...preview, limit: 1 }, true);
    expect(one.geometry!.point3DIds).toEqual(new BigUint64Array([2n]));
    expect(one.geometry!.sphere).toEqual({ x: 3, y: 4, z: 5, radius: 0 });
  });

  it('replaces membership by filter value without changing already published geometry', () => {
    const source = columns(6, {
      trackLengths: new Uint32Array([1, 3, 2, 2, 1, 3]),
      errors: new Float32Array(6),
    });
    const kernel = createPointCloudKernel(source);
    const options = { ...request, filters: { ...filters, minTrackLength: 2, maxReprojectionError: 10 } };
    const first = kernel.render(options, true).geometry!;
    options.filters.minTrackLength = 3;
    const second = kernel.render(options, true).geometry!;
    expect(second.point3DIds).toEqual(new BigUint64Array([2n, 6n]));
    expect(first.point3DIds).toEqual(new BigUint64Array([2n, 3n, 4n, 6n]));
    options.filters.minTrackLength = 1;
    const full = kernel.render(options, true).geometry!;
    expect(full.positions).toBe(source.positions);
    expect(full.point3DIds).toBeNull();
  });

  it('accepts lazily supplied channels and uses RGB for splat modes without rebuilding geometry', () => {
    const source = columns(3);
    const kernel = createPointCloudKernel(source);
    for (const colorMode of ['rgb', 'error', 'trackLength'] as const) {
      const frame = kernel.render({ ...request, style: { ...style, colorMode } }, false);
      expect(frame.colors).toEqual(new Float32Array(9).fill(1));
    }
    source.colors = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    for (const colorMode of ['rgb', 'splats', 'splatPoints', 'splatRainbowPoints'] as const) {
      const frame = kernel.render({ ...request, limit: 2, style: { ...style, colorMode } }, false);
      expect(frame.colors).toEqual(new Float32Array([1, 0, 0, 0, 0, 1]));
      expect(frame.geometry).toBeNull();
    }
    source.trackLengths = new Uint32Array([5, 5, 5]);
    const tracks = kernel.render({ ...request, style: { ...style, colorMode: 'trackLength' } }, false);
    expect(tracks.colors).toEqual(new Float32Array([0.1, 0.1, 0.5, 0.1, 0.1, 0.5, 0.1, 0.1, 0.5]));
    source.errors = new Float32Array([-2, 2, 4]);
    const error = kernel.render({ ...request, style: { ...style, colorMode: 'error' } }, false);
    expect(error.colors).toEqual(new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 0]));
  });

  it.each([[-2, -1], [0, 0], [4, 4]])('maps errors %s and %s to finite colors without a positive range', (a, b) => {
    const kernel = createPointCloudKernel(columns(2, { errors: new Float32Array([a, b]) }));
    const frame = kernel.render({ ...request, style: { ...style, colorMode: 'error' } }, true);
    expect(frame.colors).toEqual(new Float32Array([0, 0, 1, 0, 0, 1]));
  });
});
