import { parseImagesBinary } from './images';
import { UNMATCHED_POINT3D_ID, type Point2D } from '../types/colmap';
import { COLMAP_INVALID_POINT3D_ID } from './colmapWriterUtils';
import { BinaryReader } from './BinaryReader';
import { awaitWithAbort } from '../utils/awaitWithAbort';
import type { ObservationVisitor } from './observationIntegrity';

export interface ObservationRange { offset: number; count: number }

/** Index an already retained native buffer without loading observations into WASM. */
export function indexImageBuffer(buffer: ArrayBuffer): Map<number, ObservationRange> {
  const reader = new BinaryReader(buffer), ranges = new Map<number, ObservationRange>();
  const count = reader.readUint64AsNumber();
  if (!Number.isSafeInteger(count) || count * 73 + 8 > buffer.byteLength) throw new Error('Invalid binary image count');
  for (let i = 0; i < count; i++) {
    const id = reader.readUint32();
    reader.skip(60); reader.readString();
    const observations = reader.readUint64AsNumber();
    if (!Number.isSafeInteger(observations) || observations > 0xffffffff || observations * 24 > reader.remaining || ranges.has(id)) {
      throw new Error('Invalid binary image observation bounds or duplicate image ID');
    }
    ranges.set(id, { offset: reader.position, count: observations });
    reader.skip(observations * 24);
  }
  if (reader.remaining !== 0) throw new Error('Unexpected trailing binary image data');
  return ranges;
}

export function visitObservationBuffer(buffer: ArrayBuffer, range: ObservationRange, visit: ObservationVisitor): void {
  const view = new DataView(buffer, range.offset, range.count * 24);
  for (let i = 0; i < range.count; i++) {
    const rawId = view.getBigUint64(i * 24 + 16, true);
    const point3DId = rawId === COLMAP_INVALID_POINT3D_ID ? UNMATCHED_POINT3D_ID : rawId;
    visit(i, point3DId, view.getFloat64(i * 24, true), view.getFloat64(i * 24 + 8, true));
  }
}

/** Fixed-size original-byte reads; does not populate or grow WASM's lazy cache. */
export function visitImageObservations(file: Blob, range: ObservationRange, read: (slice: Blob) => ArrayBuffer, visit: ObservationVisitor): void {
  const batch = 65536;
  for (let start = 0; start < range.count; start += batch) {
    const count = Math.min(batch, range.count - start), offset = range.offset + start * 24;
    const buffer = read(file.slice(offset, offset + count * 24));
    if (buffer.byteLength !== count * 24) throw new Error('Truncated original image observations');
    visitObservationBuffer(buffer, { offset: 0, count }, (i, id, x, y) => visit(start + i, id, x, y));
  }
}

const PROBE_BYTES = 4096;
const READ_AHEAD_BYTES = 64 * 1024;
const MAX_HEADER_BYTES = 1024 * 1024;
const MAX_METADATA_BYTES = 128 * 1024 * 1024;

/** Keep original observations in the Blob; only pose headers enter WASM memory. */
export async function indexImageFile(file: Blob, signal?: AbortSignal) {
  const read = (start: number, end: number) => {
    signal?.throwIfAborted();
    return awaitWithAbort(file.slice(start, end).arrayBuffer().catch(error => {
      throw new Error(`Could not read binary pose metadata at byte ${start}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }), signal);
  };
  const countBytes = await read(0, 8);
  if (countBytes.byteLength !== 8) throw new Error('Truncated binary image count');
  const count = Number(new DataView(countBytes).getBigUint64(0, true));
  if (!Number.isSafeInteger(count) || count * 73 + 8 > file.size) throw new Error('Invalid binary image count');
  // Every valid header has at least one filename byte in addition to the fixed fields.
  if (8 + count * 74 > MAX_METADATA_BYTES) throw new Error('Binary pose metadata exceeds the 128 MiB index budget');
  const parts: Uint8Array<ArrayBuffer>[] = [new Uint8Array(countBytes)];
  const ranges = new Map<number, ObservationRange>();
  let offset = 8, metadataBytes = 8, windowBytes = PROBE_BYTES;
  while (ranges.size < count) {
    const start = offset;
    const bytes = new Uint8Array(await read(start, start + windowBytes));
    const view = new DataView(bytes.buffer);
    let packed = 0;
    while (ranges.size < count && offset < start + bytes.length) {
      const pos = offset - start;
      const end = bytes.indexOf(0, pos + 64);
      if (end < 0 || end + 9 > bytes.length) break;
      if (end === pos + 64) throw new Error('Truncated or oversized binary image name');
      const id = view.getUint32(pos, true), observations = Number(view.getBigUint64(end + 1, true));
      const dataOffset = start + end + 9, next = dataOffset + observations * 24;
      if (!Number.isSafeInteger(observations) || observations > 0xffffffff || !Number.isSafeInteger(next) || next > file.size || ranges.has(id)) {
        throw new Error('Invalid binary image observation bounds or duplicate image ID');
      }
      const headerBytes = dataOffset - offset;
      metadataBytes += headerBytes;
      if (metadataBytes > MAX_METADATA_BYTES) throw new Error('Binary pose metadata exceeds the 128 MiB index budget');

      // Compact into the consumed prefix of this private read, never the original Blob.
      if (packed !== pos) bytes.copyWithin(packed, pos, end + 1);
      packed += headerBytes;
      view.setBigUint64(packed - 8, 0n, true);
      ranges.set(id, { offset: dataOffset, count: observations });
      offset = next;
      // After a large observation block, seek directly to another small probe.
      windowBytes = next - dataOffset < PROBE_BYTES ? READ_AHEAD_BYTES : PROBE_BYTES;
    }
    if (packed) {
      parts.push(packed === bytes.length ? bytes : bytes.slice(0, packed));
    } else {
      // A straddling record restarts at its header. Grow only if it still doesn't fit.
      if (start + bytes.length >= file.size || windowBytes === MAX_HEADER_BYTES) {
        throw new Error('Truncated or oversized binary image name');
      }
      windowBytes = windowBytes === PROBE_BYTES ? READ_AHEAD_BYTES : MAX_HEADER_BYTES;
    }
  }
  if (offset !== file.size) throw new Error('Unexpected trailing binary image data');
  const buffer = new Uint8Array(metadataBytes);
  let position = 0;
  for (const part of parts) { buffer.set(part, position); position += part.length; }
  const images = parseImagesBinary(buffer.buffer, true);
  for (const [id, image] of images) image.numPoints2D = ranges.get(id)!.count;
  return { buffer: buffer.buffer, images, ranges };
}

/** Read one original observation block in the reconstruction's dedicated worker. */
export function readImageObservations(file: Blob, range: ObservationRange, read: (slice: Blob) => ArrayBuffer): Point2D[] {
  const points: Point2D[] = [];
  visitImageObservations(file, range, read, (_i, point3DId, x, y) => points.push({ xy: [x, y], point3DId }));
  return points;
}
