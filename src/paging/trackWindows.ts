import { openSpatialFile, SpatialStorageError, type SpatialFile } from './spatialFile';
import type { PagedModel } from './pagedReconstruction';
import { pointBatches, type PointBatch } from './pointFile';

// One resident observation window takes at most 18 MiB (two ID words + flags).
export const FEATURES_PER_WINDOW = 2 ** 21;
const BUFFER_ROWS = 2 ** 19;
const HEADER_BYTES = 12;
const ROW_BYTES = 12;

type Visit = (feature: number, low: number, high: number) => void;
interface Partition {
  head: number;
  rows: number;
  diskOffset: number;
  diskRows: number;
}

/** Group targets by observation window. Keep only the last block address per
 * window; earlier blocks form a chain on disk, not an index per track in RAM. */
export class TrackWindows {
  private readonly windows = new Map<number, Partition>();
  private readonly pending: Uint32Array;
  private used = 0;
  private diskSize = 0;
  private file?: SpatialFile;
  private block?: DataView<ArrayBuffer>;
  private rescan = false;

  constructor(maxTargets: number) {
    // Local feature ordinal, low/high ID words, one-based next link.
    this.pending = new Uint32Array(4 * Math.min(BUFFER_ROWS, maxTargets + 1));
  }

  has(index: number): boolean { return this.windows.has(index); }

  add(ordinal: number, low: number, high: number): boolean {
    const index = Math.floor(ordinal / FEATURES_PER_WINDOW);
    let part = this.windows.get(index);
    if (!part) {
      part = { head: 0, rows: 0, diskOffset: 0, diskRows: 0 };
      this.windows.set(index, part);
    }
    if (this.rescan) return false;
    const at = this.used;
    this.pending[at] = ordinal % FEATURES_PER_WINDOW;
    this.pending[at + 1] = low;
    this.pending[at + 2] = high;
    this.pending[at + 3] = part.head;
    part.head = at + 1;
    part.rows++;
    this.used += 4;
    return this.used === this.pending.length;
  }

  /** OPFS unavailable/full: discard all scratch data and use bounded source
   * rescans. The original point scan is independent of scratch storage. */
  async spill(signal: AbortSignal): Promise<void> {
    try {
      this.file ??= await openSpatialFile(signal);
      const view = this.block ??= new DataView(new ArrayBuffer(HEADER_BYTES + ROW_BYTES * BUFFER_ROWS));
      for (const part of this.windows.values()) {
        if (!part.rows) continue;
        signal.throwIfAborted();
        view.setFloat64(0, part.diskOffset, true);
        view.setUint32(8, part.diskRows, true);
        let out = HEADER_BYTES;
        this.visitPending(part, (feature, low, high) => {
          view.setUint32(out, feature, true);
          view.setUint32(out + 4, low, true);
          view.setUint32(out + 8, high, true);
          out += ROW_BYTES;
        });
        this.file.write(this.diskSize, new Uint8Array(view.buffer, 0, out));
        part.diskOffset = this.diskSize;
        part.diskRows = part.rows;
        this.diskSize += out;
        part.head = part.rows = 0;
      }
      this.used = 0;
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof SpatialStorageError)) throw error;
      this.rescan = true;
      await this.dispose();
    }
  }

  async dispose(): Promise<void> {
    await this.file?.dispose();
    this.file = undefined;
    this.block = undefined;
  }

  private visitPending(part: Partition, visit: Visit): void {
    for (let link = part.head; link; link = this.pending[link + 2]) {
      visit(this.pending[link - 1], this.pending[link], this.pending[link + 1]);
    }
  }

  async visit(index: number, model: PagedModel, starts: ReadonlyMap<number, number>, visit: Visit): Promise<void> {
    const part = this.windows.get(index);
    if (!part) return;
    if (this.rescan) {
      const base = index * FEATURES_PER_WINDOW;
      for await (const batch of pointBatches(model.file, model.deleted, model.signal)) {
        const ids = pointIdWords(batch);
        for (let i = 0; i < batch.count; i++) {
          for (let t = batch.offsets[i]; t < batch.offsets[i + 1]; t++) {
            const image = batch.imageIds[t], start = starts.get(image), feature = batch.featureIds[t];
            if (start === undefined || feature >= model.ranges.get(image)!.count) continue;
            const local = start + feature - base;
            if (local >= 0 && local < FEATURES_PER_WINDOW) visit(local, ids[i * 2], ids[i * 2 + 1]);
          }
        }
      }
      return;
    }
    this.visitPending(part, visit);
    let { diskOffset, diskRows } = part;
    while (diskRows) {
      model.signal.throwIfAborted();
      const bytes = HEADER_BYTES + ROW_BYTES * diskRows;
      const block = this.block!;
      this.file!.read(diskOffset, new Uint8Array(block.buffer, 0, bytes));
      for (let at = HEADER_BYTES; at < bytes; at += ROW_BYTES) {
        visit(block.getUint32(at, true), block.getUint32(at + 4, true), block.getUint32(at + 8, true));
      }
      diskOffset = block.getFloat64(0, true);
      diskRows = block.getUint32(8, true);
    }
  }
}

/** The viewer's native typed columns are little-endian, like COLMAP binary. */
export function pointIdWords(batch: PointBatch): Uint32Array {
  return new Uint32Array(batch.ids.buffer, batch.ids.byteOffset, batch.count * 2);
}
