import { loadSPZFromDecompressed } from 'gs-toolbox';
import { openSpatialFile, type SpatialFile } from '../paging/spatialFile';
import { getSplatFileExtension } from '../utils/splatFilePolicy';
import { scanSpz } from './compressedPreflight';
import { gaussianPlyBatch, gaussianPlyLayout } from './gaussianPlyBatch';
import type { GaussianPageSource } from './pagedSplat';
import { stageSog } from './sogPaging';

// Even degree 3 stays below 2 MiB each for the decoded cloud and the PLY batch.
const BATCH_ROWS = 8192;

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

/** The dedicated worker owns one leased, disk-backed column store. No fallback
 * may retry a failed open or decode with a whole-scene buffer. */
export async function openCompressedSplat(file: File, signal: AbortSignal): Promise<GaussianPageSource> {
  signal.throwIfAborted();
  const format = getSplatFileExtension(file.name);
  if (format !== '.spz' && format !== '.sog') throw new Error(`Unsupported compressed splat: ${file.name}.`);
  const storage = await openSpatialFile(signal);
  try {
    const { count, shDegree, read } = format === '.spz'
      ? await stageSpz(file, storage, signal)
      : await stageSog(file, storage, signal, BATCH_ROWS);
    signal.throwIfAborted();
    return {
      ...gaussianPlyLayout(shDegree), count,
      async *batches() {
        for (let first = 0; first < count; first += BATCH_ROWS) {
          // Sync OPFS reads do not yield to the worker's cancellation messages.
          if (first && first % (8 * BATCH_ROWS) === 0) {
            const { promise, resolve } = Promise.withResolvers<void>();
            setTimeout(resolve, 0);
            await promise;
          }
          signal.throwIfAborted();
          yield gaussianPlyBatch(read(first, Math.min(BATCH_ROWS, count - first)));
        }
      },
      dispose: storage.dispose,
    };
  } catch (error) {
    await storage.dispose();
    throw error;
  }
}
