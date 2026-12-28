import { loadSPZFromDecompressed } from 'gs-toolbox';
import { sceneBudget } from '../../paging/policy';
import type { SpatialBatch } from '../../paging/spatial';
import { openSpatialFile, SpatialStorageError, type SpatialFile } from '../../paging/spatialFile';
import { getSplatFileExtension } from '../../utils/splatFilePolicy';
import { scanSpz } from './compressedPreflight';
import { gaussianPlyBatch, gaussianPlyLayout } from '../core/gaussianPlyBatch';
import type { GaussianPageSource } from './pagedSplat';
import { openSogTextures, type SogTextures } from './sogBundle';
import { stageSog } from './sogPaging';

// Even degree 3 stays below 2 MiB each for the decoded cloud and the PLY batch.
export const BATCH_ROWS = 8192;

async function stageSpz(file: File, storage: SpatialFile, signal: AbortSignal) {
  const { header, fields, count, stride, shDegree } = await scanSpz(file, signal, storage);
  const packed = new Uint8Array(header.length + Math.min(count, BATCH_ROWS) * stride);
  packed.set(header);
  const view = new DataView(packed.buffer);
  return {
    count, shDegree,
    // Assemble a valid, small SPZ from the same ordinal range in every column.
    // The installed decoder owns the version-specific transforms and SH order.
    read(first: number, rows: number) {
      view.setUint32(8, rows, true);
      let source = header.length, dest = header.length;
      for (const width of fields) {
        if (!width) continue;
        const end = dest + width * rows;
        storage.read(source + first * width, packed.subarray(dest, end));
        source += width * count;
        dest = end;
      }
      return loadSPZFromDecompressed(packed.subarray(0, dest));
    },
  };
}

/** Only an initial OPFS open failure can select RAM. Charge the resident SH
 * palette too, but allocate only the unpadded RGBA columns staged by stageSog. */
async function openSogColumns(meta: SogTextures, cacheBytes: number, signal: AbortSignal): Promise<SpatialFile> {
  try {
    return await openSpatialFile(signal);
  } catch (error) {
    signal.throwIfAborted();
    if (!(error instanceof SpatialStorageError)) throw error;
  }

  const columnBytes = meta.count * 4 * (meta.shN ? 6 : 5);
  const palette = meta.images[6];
  if (columnBytes + (palette ? palette.width * palette.height * 4 : 0) > cacheBytes) {
    throw new SpatialStorageError('This SOG is too large to page in memory. Open the viewer over HTTPS with browser storage (OPFS) enabled.');
  }
  let columns: Uint8Array | undefined = new Uint8Array(columnBytes);
  function data() {
    if (!columns) throw new Error('SOG column storage was disposed.');
    return columns;
  }
  return {
    write: (at, bytes) => data().set(bytes, at),
    read: (at, dest) => dest.set(new Uint8Array(data().buffer, at, dest.length)),
    async dispose() { columns = undefined; },
  };
}

function batches(count: number, signal: AbortSignal, read: (first: number, rows: number) => SpatialBatch) {
  return async function* () {
    for (let first = 0; first < count; first += BATCH_ROWS) {
      // Synchronous column reads do not yield to the worker's cancellation messages.
      if (first && first % (8 * BATCH_ROWS) === 0) {
        const { promise, resolve } = Promise.withResolvers<void>();
        setTimeout(resolve, 0);
        await promise;
      }
      signal.throwIfAborted();
      yield read(first, Math.min(BATCH_ROWS, count - first));
    }
  };
}

export async function openCompressedSplat(file: File, signal: AbortSignal, maxTextureBytes?: number): Promise<GaussianPageSource> {
  signal.throwIfAborted();
  const format = getSplatFileExtension(file.name);
  if (format !== '.spz' && format !== '.sog') throw new Error(`Unsupported compressed splat: ${file.name}.`);
  let meta: SogTextures | undefined;
  let storage: SpatialFile;
  if (format === '.sog') {
    const cacheBytes = Math.min(maxTextureBytes ?? Infinity, sceneBudget().cacheBytes);
    meta = await openSogTextures(file, cacheBytes, signal);
    storage = await openSogColumns(meta, cacheBytes, signal);
  } else {
    storage = await openSpatialFile(signal);
  }
  try {
    const staged = meta ? await stageSog(meta, storage, signal, BATCH_ROWS) : await stageSpz(file, storage, signal);
    signal.throwIfAborted();
    const { count, shDegree, read } = staged;
    const packed = 'packed' in staged ? staged.packed : undefined;
    return {
      ...gaussianPlyLayout(shDegree), count,
      batches: batches(count, signal, (first, rows) => gaussianPlyBatch(read(first, rows))),
      packed: packed && { stride: packed.stride, batches: batches(count, signal, packed.read), expand: packed.expand },
      dispose: storage.dispose,
    };
  } catch (error) {
    await storage.dispose();
    throw error;
  }
}
