import type { PointViewResult } from '../../paging/pointView';
import { previewOrdinal } from '../../paging/previewOrdinal';
import type { GlobalStats } from '../../types/colmap';
import type { ColorMode } from '../../store/types';
import type { FloorColorMode } from '../../store/stores/floorPlaneStore';
import { sRGBToLinear, writeJetColor, writeTrackColor } from '../../utils/pointCloudColors';
import {
  getPoint3DIdForIndex,
  normalizeEqualRange,
  shouldIncludePointByFilters,
  shouldUsePointCloudFastPath,
  type NumericRange,
  type PointCloudFilterOptions,
} from './pointCloudDataPolicy';
import { buildPointIdOrder } from './pointCloudIdIndex';
import type { Point3DIdLookup } from './types';

/** Stable, read-only source arrays. Colors are normalized sRGB, not linear. */
export interface PointCloudColumns {
  positions: Float32Array;
  colors: Float32Array | null;
  errors: Float32Array | Float64Array | null;
  trackLengths: Uint32Array | null;
  point3DIds: BigUint64Array | null;
  fromMap: boolean;
}

export interface PointCloudStyle {
  colorMode: ColorMode;
  floorColorMode: FloorColorMode;
  pointDistances: Float32Array | null;
  distanceThreshold: number;
}

export interface PointCloudRequest {
  filters: PointCloudFilterOptions;
  style: PointCloudStyle;
  limit: number;
}

export interface PointCloudGeometry {
  positions: Float32Array;
  precisePositions?: Float64Array;
  point3DIds: BigUint64Array | null;
  order: Uint32Array | null | 'duplicates';
  sphere: { x: number; y: number; z: number; radius: number };
}

export interface PointCloudFrame {
  geometry: PointCloudGeometry | null;
  colors: Float32Array;
}

export interface PointCloudKernel {
  render(request: PointCloudRequest, geometry: boolean): PointCloudFrame;
}

interface FilteredRows {
  // Null means a contiguous prefix of the source, including the full identity.
  indices: Uint32Array | null;
  count: number;
  errorRange?: NumericRange;
  trackRange?: NumericRange;
  floor?: { distances: Float32Array; max: number };
}

function filterRows(
  columns: PointCloudColumns, filters: PointCloudFilterOptions, scratch?: Uint32Array | null,
  previewTotal?: number,
): FilteredRows {
  const total = columns.positions.length / 3;
  if (!columns.fromMap && shouldUsePointCloudFastPath(filters)) {
    return { indices: null, count: total };
  }

  const { errors, trackLengths } = columns;
  if (!errors || !trackLengths) return { indices: null, count: 0 };

  let indices: Uint32Array | null = null;
  let count = 0;
  let minError = Infinity, maxError = -Infinity;
  let minTrack = Infinity, maxTrack = -Infinity;
  // The preview samples original ordinals, so stepping by preview rank would
  // incorrectly drop (or include) rows when thinning is enabled.
  const sampled = previewTotal !== undefined && filters.thinning > 0;
  const stride = !sampled && filters.thinning > 0 && Number.isInteger(filters.thinning) ? filters.thinning + 1 : 1;
  for (let row = 0; row < total; row += stride) {
    const track = trackLengths[row];
    const error = errors[row];
    const ordinal = sampled ? previewOrdinal(row, previewTotal, total) : row;
    if (!shouldIncludePointByFilters(ordinal, track, error, filters)) continue;

    if (!indices && row !== count) {
      const capacity = count + Math.ceil((total - row) / stride);
      indices = scratch && scratch.length >= capacity ? scratch : new Uint32Array(capacity);
      for (let i = 0; i < count; i++) indices[i] = i;
    }
    if (indices) indices[count] = row;
    count++;
    if (error >= 0) {
      minError = Math.min(minError, error);
      maxError = Math.max(maxError, error);
    }
    minTrack = Math.min(minTrack, track);
    maxTrack = Math.max(maxTrack, track);
  }
  return {
    indices, count,
    errorRange: normalizeEqualRange(minError, maxError),
    trackRange: normalizeEqualRange(minTrack, maxTrack),
  };
}

// The WASM fast path doesn't touch either metadata column for an RGB preview.
function unfilteredRange(values: Float32Array | Float64Array | Uint32Array): NumericRange {
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (value >= 0) {
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
  }
  return normalizeEqualRange(min, max);
}

function sourceRow(indices: Uint32Array | null, i: number, step: number): number {
  const rank = step === 1 ? i : Math.round(i * step);
  return indices ? indices[rank] : rank;
}

function buildGeometry(
  columns: PointCloudColumns, rows: FilteredRows, count: number, step: number, preciseSource?: Float64Array,
): PointCloudGeometry {
  const source = columns.positions;
  const full = count * 3 === source.length;
  const positions = full ? source : new Float32Array(count * 3);
  const precisePositions = full || !preciseSource ? preciseSource : new Float64Array(count * 3);
  const subsetIds = full ? null : new BigUint64Array(count);
  const point3DIds = subsetIds ?? columns.point3DIds;

  // Match Three's bounding-box center and farthest-point radius. Fuse bounds
  // with the gather so the main thread doesn't need to scan vertex attributes.
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const row = full ? i : sourceRow(rows.indices, i, step);
    const offset = row * 3;
    const x = source[offset], y = source[offset + 1], z = source[offset + 2];
    if (subsetIds) {
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      subsetIds[i] = getPoint3DIdForIndex(columns.point3DIds, row);
      if (precisePositions && preciseSource) {
        precisePositions[i * 3] = preciseSource[offset];
        precisePositions[i * 3 + 1] = preciseSource[offset + 1];
        precisePositions[i * 3 + 2] = preciseSource[offset + 2];
      }
    }
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  const x = count ? (minX + maxX) / 2 : 0;
  const y = count ? (minY + maxY) / 2 : 0;
  const z = count ? (minZ + maxZ) / 2 : 0;
  let radiusSquared = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const dx = positions[i] - x, dy = positions[i + 1] - y, dz = positions[i + 2] - z;
    radiusSquared = Math.max(radiusSquared, dx * dx + dy * dy + dz * dz);
  }
  const geometry: PointCloudGeometry = {
    positions, point3DIds,
    order: columns.point3DIds && point3DIds ? buildPointIdOrder(point3DIds) : null,
    sphere: { x, y, z, radius: Math.sqrt(radiusSquared) },
  };
  if (precisePositions) geometry.precisePositions = precisePositions;
  return geometry;
}

function colorRows(
  columns: PointCloudColumns, rows: FilteredRows, count: number, step: number, style: PointCloudStyle,
): Float32Array {
  const output = new Float32Array(count * 3);
  const { indices } = rows;
  const { colorMode, floorColorMode, pointDistances, distanceThreshold } = style;
  if (rows.floor && (floorColorMode === 'off' || rows.floor.distances !== pointDistances)) {
    rows.floor = undefined;
  }
  if (!count) return output;

  // Floor distances are indexed by WASM row, never by Map iteration order.
  if (!columns.fromMap && floorColorMode !== 'off' && pointDistances?.length === columns.positions.length / 3) {
    if (floorColorMode === 'binary') {
      for (let i = 0; i < count; i++) {
        const inlier = Math.abs(pointDistances[sourceRow(indices, i, step)]) <= distanceThreshold;
        output[i * 3] = inlier ? 0.2 : 0.9;
        output[i * 3 + 1] = inlier ? 0.9 : 0.2;
        output[i * 3 + 2] = 0.2;
      }
    } else {
      if (!rows.floor) {
        let max = 0;
        for (let i = 0; i < rows.count; i++) {
          max = Math.max(max, Math.abs(pointDistances[indices ? indices[i] : i]));
        }
        rows.floor = { distances: pointDistances, max: max === 0 ? 1 : max };
      }
      for (let i = 0; i < count; i++) {
        const distance = pointDistances[sourceRow(indices, i, step)];
        writeJetColor(output, i * 3, Math.abs(distance) / rows.floor.max);
      }
    }
  } else if (colorMode === 'error') {
    const { errors } = columns;
    if (!errors) return output.fill(1);
    const { min, max } = rows.errorRange ??= unfilteredRange(errors);
    for (let i = 0; i < count; i++) {
      const error = errors[sourceRow(indices, i, step)];
      writeJetColor(output, i * 3, error >= 0 ? (error - min) / (max - min) : 0);
    }
  } else if (colorMode === 'trackLength') {
    const { trackLengths } = columns;
    if (!trackLengths) return output.fill(1);
    const { min, max } = rows.trackRange ??= unfilteredRange(trackLengths);
    for (let i = 0; i < count; i++) {
      const track = trackLengths[sourceRow(indices, i, step)];
      writeTrackColor(output, i * 3, (track - min) / (max - min));
    }
  } else {
    const { colors, fromMap } = columns;
    if (!colors) return output.fill(1);
    for (let i = 0; i < count; i++) {
      const offset = sourceRow(indices, i, step) * 3;
      output[i * 3] = sRGBToLinear(colors[offset], fromMap);
      output[i * 3 + 1] = sRGBToLinear(colors[offset + 1], fromMap);
      output[i * 3 + 2] = sRGBToLinear(colors[offset + 2], fromMap);
    }
  }
  return output;
}

function sceneColorRanges(stats: GlobalStats) {
  return {
    errorRange: normalizeEqualRange(Math.fround(stats.minError), Math.fround(stats.maxError)),
    trackRange: normalizeEqualRange(stats.minTrackLength, stats.maxTrackLength),
  };
}

/** Spatial queries already filtered, thinned and linearized the rows. Reuse
 * the RGB buffer directly; recolors share the kernel's scene-stable scales. */
export function colorPointPage(
  page: Omit<PointViewResult, 'selectedIds'>, style: PointCloudStyle, stats: GlobalStats,
  floor?: FilteredRows['floor'],
): Float32Array {
  if (!floor && style.colorMode !== 'error' && style.colorMode !== 'trackLength') return page.colors;
  const rows = { indices: null, count: page.point3DIds.length, floor, ...sceneColorRanges(stats) };
  return colorRows({ ...page, fromMap: false }, rows, rows.count, 1, style);
}

/** Cache only membership and normalization. Frame buffers can be transferred
 * immediately, except for explicit full-identity source positions and IDs. */
export function createPointCloudKernel(
  columns: PointCloudColumns, preview?: { stats: GlobalStats; precisePositions?: Float64Array },
): PointCloudKernel {
  let cached: { filters: PointCloudFilterOptions; rows: FilteredRows } | undefined;
  return {
    render({ filters, style, limit }: PointCloudRequest, geometry: boolean): PointCloudFrame {
      if (!cached || cached.filters.minTrackLength !== filters.minTrackLength
        || cached.filters.maxReprojectionError !== filters.maxReprojectionError
        || cached.filters.thinning !== filters.thinning) {
        const rows = filterRows(columns, filters, cached?.rows.indices, preview?.stats.totalPoints);
        if (preview) Object.assign(rows, sceneColorRanges(preview.stats));
        cached = { filters: { ...filters }, rows };
      }
      const { rows } = cached;
      const count = Math.min(limit, rows.count);
      // Sample evenly in filtered rank space, including both ends when possible.
      const step = count > 1 ? (rows.count - 1) / (count - 1) : 1;
      return {
        geometry: geometry ? buildGeometry(columns, rows, count, step, preview?.precisePositions) : null,
        colors: colorRows(columns, rows, count, step, style),
      };
    },
  };
}

/** O(1) installation on the UI thread. Never reconstruct the worker's index. */
export function createGeometryLookup({ positions, point3DIds, order }: PointCloudGeometry): Point3DIdLookup {
  const count = positions.length / 3;
  if (!point3DIds) {
    const last = BigInt(count);
    return {
      get: index => Number.isInteger(index) && index >= 0 && index < count ? BigInt(index + 1) : undefined,
      findIndex: id => id >= 1n && id <= last ? Number(id) - 1 : -1,
    };
  }
  const get = (index: number) => point3DIds[index];
  if (order === 'duplicates') return { get };
  return {
    get,
    findIndex(id) {
      let low = 0, high = count;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        const row = order ? order[mid] : mid;
        const candidate = point3DIds[row];
        if (candidate === id) return row;
        if (candidate > id) high = mid;
        else low = mid + 1;
      }
      return -1;
    },
  };
}
