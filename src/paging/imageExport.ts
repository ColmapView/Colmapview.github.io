import { imagePoseText, imagesTextHeader } from '../parsers/colmapTextWriters';
import { COLMAP_INVALID_POINT3D_ID, formatDouble } from '../parsers/colmapWriterUtils';
import type { Reconstruction } from '../types/colmap';
import type { PagedModel } from './pagedReconstruction';
import { observationBatches } from './pointFile';
import { indexPagedTracks, type PagedTrackIndex } from './pointIntegrity';
import { FEATURES_PER_WINDOW } from './trackWindows';

const BLOCK_SIZE = 256 * 1024;
const encoder = new TextEncoder();

type CompleteObservations = (id: number, first: number, rows: DataView) => Promise<void>;

/** Track order need not match image order. Reassemble one bounded window of
 * verified IDs at a time, never a point map or a scan per observation. */
function trackCompletion(model: PagedModel, index: PagedTrackIndex): CompleteObservations {
  const { starts, total, targets } = index;
  const ids = new Uint32Array(2 * Math.min(total, FEATURES_PER_WINDOW));
  let cached = -1;
  return async (id: number, first: number, rows: DataView) => {
    let ordinal = starts.get(id)! + first;
    for (let offset = 0; offset < rows.byteLength;) {
      const window = Math.floor(ordinal / FEATURES_PER_WINDOW);
      const local = ordinal % FEATURES_PER_WINDOW;
      const take = Math.min(FEATURES_PER_WINDOW - local, (rows.byteLength - offset) / 24);
      if (targets.has(window)) {
        if (cached !== window) {
          ids.fill(0xffffffff);
          await targets.visit(window, model, starts, (feature, low, high) => {
            ids[feature * 2] = low;
            ids[feature * 2 + 1] = high;
          });
          cached = window;
        }
        for (let i = 0; i < take; i++) {
          const p = offset + 24 * i + 16;
          if (rows.getUint32(p, true) !== 0xffffffff || rows.getUint32(p + 4, true) !== 0xffffffff) continue;
          const at = 2 * (local + i);
          rows.setUint32(p, ids[at], true);
          rows.setUint32(p + 4, ids[at + 1], true);
        }
      }
      ordinal += take;
      offset += take * 24;
    }
  };
}

export async function* imageChunks(model: PagedModel, data: Reconstruction, binary: boolean,
  names?: ReadonlyMap<number, string>): AsyncGenerator<Uint8Array> {
  const index = model.completeTracks ? await indexPagedTracks(model) : undefined;
  try {
    yield* encodeImages(model, data, binary, names, index && trackCompletion(model, index));
  } finally {
    await index?.targets.dispose();
  }
}

/** Headers can change independently of the original keypoints. Never decode a whole image's features. */
async function* encodeImages(model: PagedModel, data: Reconstruction, binary: boolean,
  names?: ReadonlyMap<number, string>, complete?: CompleteObservations): AsyncGenerator<Uint8Array> {
  let text = '';
  let block = new Uint8Array(binary ? BLOCK_SIZE : 0);
  let offset = 0;
  if (binary) {
    new DataView(block.buffer).setBigUint64(0, BigInt(data.images.size), true);
    offset = 8;
  } else text = imagesTextHeader(data.images.size, data.globalStats.totalObservations) + '\n';

  for (const [id, image] of data.images) {
    model.signal.throwIfAborted();
    const range = model.ranges.get(id);
    if (!range) throw new Error(`Original observations are unavailable for image ${id}.`);
    const name = names?.get(id) ?? image.name;
    if (name.includes('\0')) throw new Error('An exported image name contains a null byte.');
    if (binary) {
      const encoded = encoder.encode(name);
      const size = 73 + encoded.length;
      if (offset + size > block.length) {
        if (offset) yield block.subarray(0, offset);
        block = new Uint8Array(Math.max(BLOCK_SIZE, size));
        offset = 0;
      }
      const view = new DataView(block.buffer, offset, size);
      view.setUint32(0, id, true);
      for (let i = 0; i < 4; i++) view.setFloat64(4 + 8 * i, image.qvec[i], true);
      for (let i = 0; i < 3; i++) view.setFloat64(36 + 8 * i, image.tvec[i], true);
      view.setUint32(60, image.cameraId, true);
      block.set(encoded, offset + 64); // The following byte is the zero terminator.
      view.setBigUint64(size - 8, BigInt(model.cameraOnly ? 0 : range.count), true);
      offset += size;
    } else {
      if (/[\r\n]/.test(name)) throw new Error('Image names containing line breaks cannot be exported as COLMAP text.');
      text += imagePoseText(image, name) + '\n';
    }

    if (!model.cameraOnly && range.count) {
      for await (const { first, data: rows } of observationBatches(model.imagesFile, range, model.signal)) {
        if (complete) await complete(id, first, rows);
        if (binary) {
          const bytes = new Uint8Array(rows.buffer, rows.byteOffset, rows.byteLength);
          if (offset + bytes.length <= block.length) {
            block.set(bytes, offset);
            offset += bytes.length;
          } else {
            if (offset) {
              yield block.subarray(0, offset);
              block = new Uint8Array(BLOCK_SIZE);
              offset = 0;
            }
            yield bytes;
          }
        } else {
          for (let p = 0; p < rows.byteLength; p += 24) {
            const point = rows.getBigUint64(p + 16, true);
            if (first || p) text += ' ';
            text += `${formatDouble(rows.getFloat64(p, true))} ${formatDouble(rows.getFloat64(p + 8, true))} ${point === COLMAP_INVALID_POINT3D_ID ? -1 : point}`;
            if (text.length >= BLOCK_SIZE) { yield encoder.encode(text); text = ''; }
          }
        }
      }
    }
    if (!binary) {
      text += '\n';
      if (text.length >= BLOCK_SIZE) { yield encoder.encode(text); text = ''; }
    }
  }
  if (offset) yield block.subarray(0, offset);
  if (text) yield encoder.encode(text);
}
