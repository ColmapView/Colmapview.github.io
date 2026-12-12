import {
  shouldIncludePointByFilters, shouldUsePointCloudFastPath, type PointCloudFilterOptions,
} from '../hooks/pointCloud/pointCloudDataPolicy';
import { anySignal } from '../utils/abortSignals';
import { awaitWithAbort } from '../utils/awaitWithAbort';
import { sRGBToLinear } from '../utils/pointCloudColors';
import type { BoundingBox } from '../wasm/types';
import type { PagedModel } from './pagedReconstruction';
import { pointBatches } from './pointFile';
import { PointSelection } from './pointSelection';
import { createPointTransform } from './pointTransform';
import { sceneBudget } from './policy';
import { previewOrdinal } from './previewOrdinal';
import { buildSpatialIndex, type SpatialBatch, type SpatialIndex, type SpatialView } from './spatial';

export interface PointViewRequest extends SpatialView, PointCloudFilterOptions {
  selectedImageId: number | null;
}

export interface PointViewResult {
  positions: Float32Array;
  /** The same rows after committed edits, before float32 rounding for rendering. */
  precisePositions: Float64Array;
  /** Linear RGB ready for the geometry attribute (unlike the sRGB source preview). */
  colors: Float32Array;
  errors: Float32Array;
  trackLengths: Uint32Array;
  point3DIds: BigUint64Array;
  /** A subsequence of point3DIds, in exactly the same geometry row order. */
  selectedIds: BigUint64Array;
}

// Little-endian spatial payload. The ordinal must remain exact beyond 2^32 rows;
// neither the spatial rank nor the (possibly sparse) uint64 ID can replace it.
const ERROR = 24, TRACK_LENGTH = 28, RGB = 32, ID = 36, ORDINAL = 44, STRIDE = 52;
const EMPTY_ROWS = new DataView(new ArrayBuffer(0));
const linear = Float32Array.from({ length: 256 }, (_, byte) => sRGBToLinear(Math.fround(byte / 255), false));

async function* spatialBatches(model: PagedModel, signal: AbortSignal): AsyncGenerator<SpatialBatch> {
  const transform = createPointTransform(model.transforms);
  // Spatial consumers finish a batch before advancing the iterator.
  let scratch: SpatialBatch & { view: DataView } | undefined;
  for await (const batch of pointBatches(model.file, model.deleted, signal)) {
    transform(batch.xyz);
    if (!scratch || scratch.positions.length < batch.xyz.length) {
      const records = new Uint8Array(batch.count * STRIDE);
      scratch = { positions: new Float32Array(batch.xyz.length), records, view: new DataView(records.buffer) };
    }
    const { positions, records, view } = scratch;
    positions.set(batch.xyz);
    for (let i = 0, offset = 0; i < batch.count; i++, offset += STRIDE) {
      const xyz = i * 3;
      view.setFloat64(offset, batch.xyz[xyz], true);
      view.setFloat64(offset + 8, batch.xyz[xyz + 1], true);
      view.setFloat64(offset + 16, batch.xyz[xyz + 2], true);
      view.setFloat32(offset + ERROR, batch.errors[i], true);
      view.setUint32(offset + TRACK_LENGTH, batch.offsets[i + 1] - batch.offsets[i], true);
      records[offset + RGB] = batch.rgb[xyz];
      records[offset + RGB + 1] = batch.rgb[xyz + 1];
      records[offset + RGB + 2] = batch.rgb[xyz + 2];
      view.setBigUint64(offset + ID, batch.ids[i], true);
      view.setFloat64(offset + ORDINAL, batch.first + i, true);
    }
    yield batch.xyz.length === positions.length ? scratch : {
      positions: positions.subarray(0, batch.xyz.length),
      records: records.subarray(0, batch.count * STRIDE),
    };
  }
}

function unpack(view: DataView): Omit<PointViewResult, 'selectedIds'> {
  const count = view.byteLength / STRIDE;
  const positions = new Float32Array(count * 3);
  const precisePositions = new Float64Array(count * 3);
  const colors = new Float32Array(count * 3);
  const errors = new Float32Array(count);
  const trackLengths = new Uint32Array(count);
  const point3DIds = new BigUint64Array(count);
  for (let i = 0, offset = 0; i < count; i++, offset += STRIDE) {
    const xyz = i * 3;
    positions[xyz] = precisePositions[xyz] = view.getFloat64(offset, true);
    positions[xyz + 1] = precisePositions[xyz + 1] = view.getFloat64(offset + 8, true);
    positions[xyz + 2] = precisePositions[xyz + 2] = view.getFloat64(offset + 16, true);
    colors[xyz] = linear[view.getUint8(offset + RGB)];
    colors[xyz + 1] = linear[view.getUint8(offset + RGB + 1)];
    colors[xyz + 2] = linear[view.getUint8(offset + RGB + 2)];
    errors[i] = view.getFloat32(offset + ERROR, true);
    trackLengths[i] = view.getUint32(offset + TRACK_LENGTH, true);
    point3DIds[i] = view.getBigUint64(offset + ID, true);
  }
  return { positions, precisePositions, colors, errors, trackLengths, point3DIds };
}

/** Owned by one reconstruction revision. A cancelled camera query can stop
 * waiting without tearing down the index needed by the next camera pose. */
export class PointViewIndex {
  private readonly model: PagedModel;
  private readonly bounds: BoundingBox | null;
  private readonly stop = new AbortController();
  private readonly signal: AbortSignal;
  private readonly selection: PointSelection;
  private readonly budget = sceneBudget();
  private spatial?: Promise<SpatialIndex>;
  private reading?: Promise<void>;
  private disposal?: Promise<void>;

  constructor(model: PagedModel, bounds: BoundingBox | null) {
    this.model = model;
    this.bounds = bounds;
    this.signal = anySignal([model.signal, this.stop.signal]);
    this.selection = new PointSelection(model, Math.floor(this.budget.cacheBytes / 4));
  }

  read(request: PointViewRequest, signal?: AbortSignal): Promise<PointViewResult> {
    return this.runQuery(signal, query => this.page(request, query));
  }

  /** Motion uses the bounded preview before the spatial index is ready. */
  previewMembership(imageId: number, previewIds: BigUint64Array, signal?: AbortSignal): Promise<BigUint64Array> {
    return this.runQuery(signal, query => this.selection.read(imageId, previewIds,
      i => previewOrdinal(i, this.model.count, previewIds.length), query));
  }

  private async runQuery<T>(signal: AbortSignal | undefined, read: (query: AbortSignal) => Promise<T>): Promise<T> {
    this.signal.throwIfAborted();
    signal?.throwIfAborted();

    // The reconstruction authority serializes reads. Disposal can interrupt
    // one, but must wait for its in-flight storage operations to unwind.
    const done = Promise.withResolvers<void>();
    this.reading = done.promise;
    const scope = signal ? new AbortController() : undefined;
    try {
      const query = signal ? anySignal([this.signal, signal, scope!.signal]) : this.signal;
      const result = await read(query);
      query.throwIfAborted();
      return result;
    } finally {
      scope?.abort(); // detach listeners on browsers without native signal composition
      done.resolve();
      this.reading = undefined;
    }
  }

  private async page(request: PointViewRequest, query: AbortSignal): Promise<PointViewResult> {
    const unfiltered = shouldUsePointCloudFastPath(request);
    // The fast path deliberately shows trackless clouds even with a minimum
    // of one. Only a real filter can rule out a whole revision by its maximum.
    if (!this.bounds || (!unfiltered && request.minTrackLength > this.model.data.globalStats.maxTrackLength)) {
      return { ...unpack(EMPTY_ROWS), selectedIds: new BigUint64Array() };
    }

    this.spatial ??= buildSpatialIndex({
      bounds: this.bounds, stride: STRIDE, positionOffset: 0, positionFloat64: true,
      cacheBytes: this.budget.cacheBytes - this.selection.budget,
      signal: this.signal, batches: () => spatialBatches(this.model, this.signal),
    });
    const index = await awaitWithAbort(this.spatial, query);
    // Match the WASM kernel's float32 errors and thinning by original file row.
    const accept = unfiltered ? undefined : (row: DataView, offset: number) =>
      shouldIncludePointByFilters(row.getFloat64(offset + ORDINAL, true),
        row.getUint32(offset + TRACK_LENGTH, true), row.getFloat32(offset + ERROR, true), request);
    const limit = Math.min(request.limit, this.budget.pointLimit);
    const bytes = await index.read({ clip: request.clip, limit }, accept, query);
    query.throwIfAborted();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const page = unpack(view);
    const selectedIds = await this.selection.read(request.selectedImageId, page.point3DIds,
      i => view.getFloat64(i * STRIDE + ORDINAL, true), query);
    return { ...page, selectedIds };
  }

  dispose(): Promise<void> {
    return this.disposal ??= this.release();
  }

  private async release(): Promise<void> {
    this.stop.abort();
    await this.reading;
    const spatial = this.spatial;
    this.spatial = undefined;
    try {
      if (spatial) {
        // Failed builds release their own partial files and report via read().
        const [built] = await Promise.allSettled([spatial]);
        if (built.status === 'fulfilled') await built.value.dispose();
      }
    } finally {
      await this.selection.dispose();
    }
  }
}
