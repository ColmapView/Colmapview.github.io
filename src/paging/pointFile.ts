import type { ObservationRange } from '../parsers/lazyImageFile';
import { awaitWithAbort } from '../utils/awaitWithAbort';

const POINT_HEADER = 51;
const TRACK_BYTES = 8;
const WINDOW_BYTES = 1024 * 1024;
// A CSR row cannot be split between batches. Allow up to 4 MiB of pairs
// in the last row in addition to the 1 MiB of records in a read window.
const MAX_TRACK_LENGTH = 512 * 1024;
const OBSERVATION_BYTES = 24;
const OBSERVATION_BATCH = 65536;

/** Absolute ordinals and half-open byte bounds in the unedited points3D.bin. */
export interface PointRange {
  first: number;
  count: number;
  firstByte: number;
  endByte: number;
}

export interface PointBatch extends PointRange {
  ids: BigUint64Array;
  xyz: Float64Array;
  rgb: Uint8Array;
  errors: Float64Array;
  offsets: Uint32Array;
  imageIds: Uint32Array;
  featureIds: Uint32Array;
}

async function readView(file: Blob, offset: number, length: number, label: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const buffer = await awaitWithAbort(file.slice(offset, offset + length).arrayBuffer(), signal);
  if (buffer.byteLength !== length) throw new Error(`Truncated ${label} at byte ${offset}`);
  return new DataView(buffer);
}

function validateCount(count: number, bytes: number) {
  if (!Number.isSafeInteger(count) || count < 0 || count * POINT_HEADER > bytes) throw new Error('Invalid binary point count');
  if (!count && bytes !== 0) throw new Error('Unexpected trailing binary point data');
}

export async function pointFileCount(file: Blob): Promise<number> {
  if (!Number.isSafeInteger(file.size) || file.size < 8) throw new Error('Invalid or truncated binary point count');
  const header = await readView(file, 0, 8, 'binary point count');
  const count = Number(header.getBigUint64(0, true));
  validateCount(count, file.size - 8);
  return count;
}

// Size columns before allocating them. Only the final track may cross the
// window. Reserve every remaining point header before trusting a track length.
function batchShape(view: DataView, pos: number, rowsLeft: number, tracksLeft: number) {
  let count = 0, tracks = 0;
  while (count < rowsLeft && pos + POINT_HEADER <= view.byteLength) {
    const length = view.getUint32(pos + 43, true);
    if (view.getUint32(pos + 47, true) !== 0 || length > MAX_TRACK_LENGTH) {
      throw new Error(`Binary point track exceeds the safety limit of ${MAX_TRACK_LENGTH} observations`);
    }
    tracks += length;
    if (tracks > tracksLeft) throw new Error('Invalid or truncated binary point track');
    pos += POINT_HEADER + length * TRACK_BYTES;
    count++;
  }
  return { count, tracks };
}

/** Original order, full precision, and locally rebased track offsets, including empty tracks. */
export async function* pointBatches(file: Blob, deleted?: ReadonlySet<number>, signal?: AbortSignal): AsyncGenerator<PointBatch> {
  signal?.throwIfAborted();
  const count = await awaitWithAbort(pointFileCount(file), signal);
  yield* pointRangeBatches(file, { first: 0, count, firstByte: 8, endByte: file.size }, deleted, signal);
}

/** Revisit indexed rows without reading preceding points or synthesizing a new file header. */
export async function* pointRangeBatches(
  file: Blob, range: PointRange, deleted?: ReadonlySet<number>, signal?: AbortSignal,
): AsyncGenerator<PointBatch> {
  signal?.throwIfAborted();
  const { first: start, count: total, firstByte, endByte } = range;
  const limit = start + total;
  if (!Number.isSafeInteger(file.size) || !Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(limit) ||
    !Number.isSafeInteger(firstByte) || firstByte < 8 || !Number.isSafeInteger(endByte) || endByte > file.size) {
    throw new Error('Invalid binary point range');
  }
  validateCount(total, endByte - firstByte);
  if (!total) return;
  const removed = deleted?.size ? deleted : undefined;
  let tracksLeft = (endByte - firstByte - total * POINT_HEADER) / TRACK_BYTES;
  let base = firstByte, pos = 0;
  // Restart at an incomplete header or pair, overlapping at most 50 bytes.
  const refill = () => {
    base += pos;
    pos = 0;
    return readView(file, base, Math.min(endByte - base, WINDOW_BYTES), 'binary point data', signal);
  };
  let view = await refill();
  for (let first = start; first < limit;) {
    signal?.throwIfAborted();
    if (pos + POINT_HEADER > view.byteLength) view = await refill();
    const rowStart = base + pos;
    const { count, tracks } = batchShape(view, pos, limit - first, tracksLeft);
    tracksLeft -= tracks;
    if (first + count === limit && tracksLeft !== 0) throw new Error('Unexpected trailing binary point data');

    const ids = new BigUint64Array(count), xyz = new Float64Array(count * 3), rgb = new Uint8Array(count * 3);
    const errors = new Float64Array(count), offsets = new Uint32Array(count + 1);
    const imageIds = new Uint32Array(tracks), featureIds = new Uint32Array(tracks);
    let kept = 0;
    for (let i = 0; i < count; i++) {
      const x = view.getFloat64(pos + 8, true), y = view.getFloat64(pos + 16, true), z = view.getFloat64(pos + 24, true);
      const error = view.getFloat64(pos + 35, true);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(error)) {
        throw new Error(`Nonfinite coordinates or error in binary point row ${first + i}`);
      }
      ids[i] = view.getBigUint64(pos, true);
      xyz[3 * i] = x; xyz[3 * i + 1] = y; xyz[3 * i + 2] = z;
      rgb[3 * i] = view.getUint8(pos + 32); rgb[3 * i + 1] = view.getUint8(pos + 33); rgb[3 * i + 2] = view.getUint8(pos + 34);
      errors[i] = error;
      const length = view.getUint32(pos + 43, true);
      pos += POINT_HEADER;
      for (let j = 0; j < length; j++) {
        if (pos + TRACK_BYTES > view.byteLength) view = await refill();
        const imageId = view.getUint32(pos, true);
        if (!removed?.has(imageId)) {
          imageIds[kept] = imageId;
          featureIds[kept++] = view.getUint32(pos + 4, true);
        }
        pos += TRACK_BYTES;
      }
      offsets[i + 1] = kept;
    }
    yield {
      first, count, firstByte: rowStart, endByte: base + pos, ids, xyz, rgb, errors, offsets,
      imageIds: kept === tracks ? imageIds : imageIds.subarray(0, kept),
      featureIds: kept === tracks ? featureIds : featureIds.subarray(0, kept),
    };
    first += count;
  }
}

/** Original double/double/uint64 rows; first is relative to this image's range. */
export async function* observationBatches(file: Blob, range: ObservationRange, signal?: AbortSignal): AsyncGenerator<{ first: number; data: DataView }> {
  signal?.throwIfAborted();
  const { offset, count } = range;
  if (!Number.isSafeInteger(file.size) || !Number.isSafeInteger(offset) || offset < 0 ||
    !Number.isSafeInteger(count) || count < 0 || count > 0xffffffff || count * OBSERVATION_BYTES > file.size - offset) {
    throw new Error('Invalid binary image observation bounds');
  }
  for (let first = 0; first < count; first += OBSERVATION_BATCH) {
    const bytes = Math.min(count - first, OBSERVATION_BATCH) * OBSERVATION_BYTES;
    const data = await readView(file, offset + first * OBSERVATION_BYTES, bytes, 'original image observations', signal);
    yield { first, data };
  }
}
