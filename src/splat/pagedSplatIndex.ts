import { sceneBudget } from '../paging/policy';
import { buildSpatialIndex, spatialVisibility, type SpatialIndex, type SpatialView } from '../paging/spatial';
import { copyRow } from '../paging/spatialTree';
import { getSplatFileExtension } from '../utils/splatFilePolicy';
import type { BoundingBox } from '../wasm/types';
import { BATCH_ROWS, openCompressedSplat } from './compressedPaging';
import type { GaussianPageSource } from './pagedSplat';
import { openPlySplat } from './pagedSplatPly';
import type { SplatPageBudget, SplatReadResult } from './pagedSplatProtocol';

export interface PagedSplatIndex {
  read(view: SpatialView): Promise<SplatReadResult>;
  dispose(): Promise<void>;
}

// The bounds pass already visits every center. Publish the first visible batch
// before finishing the scan, without retaining an unbounded sample of the file.
async function scanBounds(
  source: GaussianPageSource, view: SpatialView, signal: AbortSignal,
  onPreview: (rows: Uint8Array<ArrayBuffer>) => Promise<void>,
): Promise<BoundingBox> {
  const visible = spatialVisibility(view.clip);
  const { stride, batches } = source.packed ?? source;
  const capacity = Math.min(view.limit, 16384, Math.floor(4 * 1024 * 1024 / source.stride));
  let preview: DataView<ArrayBuffer> | undefined = new DataView(new ArrayBuffer(capacity * stride));
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let count = 0;
  for await (const { positions, records, radii } of batches()) {
    signal.throwIfAborted();
    const input = preview && new DataView(records.buffer, records.byteOffset, records.byteLength);
    let used = 0;
    for (let i = 0, p = 0; p < positions.length; i++, p += 3) {
      const x = positions[p], y = positions[p + 1], z = positions[p + 2];
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      if (preview && input && used < preview.byteLength && visible(x, y, z, radii?.[i])) {
        copyRow(preview, used, input, i * stride, stride);
        used += stride;
      }
    }
    count += positions.length / 3;
    if (preview && used) {
      await onPreview(new Uint8Array(preview.buffer, 0, used));
      preview = undefined;
    }
  }
  if (count !== source.count) throw new Error(`Expected ${source.count} Gaussian records, received ${count}`);
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

function sameRows(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  if ((a.byteOffset | b.byteOffset | a.length) % 4 === 0) {
    const left = new Uint32Array(a.buffer, a.byteOffset, a.length / 4);
    const right = new Uint32Array(b.buffer, b.byteOffset, b.length / 4);
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
  } else {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  }
  return true;
}

export async function openPagedSplatIndex(
  file: File, initial: SpatialView, signal: AbortSignal, onPreview: (page: File) => void,
  budget?: SplatPageBudget,
): Promise<PagedSplatIndex> {
  signal.throwIfAborted();
  const local = sceneBudget();
  const cacheBytes = Math.min(local.cacheBytes, budget?.cacheBytes ?? Infinity);
  const splatLimit = Math.min(local.splatLimit, budget?.splatLimit ?? Infinity);
  let source: GaussianPageSource | undefined = getSplatFileExtension(file.name) === '.ply'
    ? await openPlySplat(file, signal)
    : await openCompressedSplat(file, signal, cacheBytes);
  const { stride: plyStride, count, header } = source;
  // Subdivision rewrites each record at every level. Store the SOG samples
  // plus xyz/radius, not a copy of the entire SH vector per Gaussian.
  const { stride, batches } = source.packed ?? source;
  const positionOffset = source.packed ? undefined : source.positionOffset;
  let expand = source.packed?.expand;
  // The renderer and the page handoff still need the expanded PLY rows.
  const maxRows = Math.min(count, splatLimit, Math.floor(cacheBytes / (2 * plyStride)));
  function cappedView({ clip, limit }: SpatialView): SpatialView {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid Gaussian view limit');
    return { clip, limit: Math.min(limit, maxRows) };
  }
  async function pageFile(rows: Uint8Array<ArrayBuffer>): Promise<File> {
    const parts: BlobPart[] = [header(rows.byteLength / stride)];
    const decode = expand;
    const batchBytes = BATCH_ROWS * stride;
    if (!decode || rows.length <= batchBytes) parts.push(decode ? decode(rows) : rows);
    else {
      // Keep decoder scratch bounded and let File join the decoded parts
      // without building another page-sized intermediate buffer.
      for (let at = 0; at < rows.length; at += batchBytes) {
        if (at && at % (8 * batchBytes) === 0) {
          const { promise, resolve } = Promise.withResolvers<void>();
          setTimeout(resolve, 0);
          await promise;
          signal.throwIfAborted();
        }
        parts.push(decode(rows.subarray(at, at + batchBytes)));
      }
    }
    return new File(parts, 'page.ply', { type: 'application/octet-stream' });
  }
  async function releaseSource() {
    const current = source;
    source = undefined;
    await current?.dispose();
  }

  let spatial: SpatialIndex | undefined;
  let previous: Uint8Array | undefined;
  async function dispose() {
    previous = undefined;
    expand = undefined;
    try { await spatial?.dispose(); } finally { await releaseSource(); }
  }
  try {
    if (maxRows < 1) throw new Error('Gaussian source is empty or its records exceed the page budget');
    const bounds = await scanBounds(source, cappedView(initial), signal, async rows => onPreview(await pageFile(rows)));
    const index = spatial = await buildSpatialIndex({ stride, bounds, batches, positionOffset, cacheBytes, signal });
    if (!index.requiresSource) await releaseSource();
    signal.throwIfAborted();
    return {
      async read(view) {
        signal.throwIfAborted();
        const rows = await index.read(cappedView(view), undefined, signal);
        signal.throwIfAborted();
        // A small camera move often returns exactly the same rows. Keep just
        // the last bounded result to avoid repeating both decode and GPU upload.
        if (previous && sameRows(previous, rows)) return { type: 'unchanged' };
        const page = rows.length ? await pageFile(rows) : null;
        previous = rows.length ? rows : undefined;
        return { type: 'page', page };
      },
      dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}
