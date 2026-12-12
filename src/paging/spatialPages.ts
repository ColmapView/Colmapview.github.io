import { openSpatialFile, SpatialStorageError, type SpatialFile } from './spatialFile';

const PAGE_BYTES = 64 * 1024;
const MEMORY_INDEX_BYTES = 2 * 1024 * 1024;

export interface SpatialPage { at: number; count: number }

/** Distinguish index spill failures from errors raised while decoding the input itself. */
export class SpillFailed extends Error {}

/** During the build, consumed pages become free slots for their children. Only
 * terminal short pages share slots. Once sealed, the same map is the read LRU. */
export class SpatialPages {
  readonly capacity: number;
  readonly pageBytes: number;
  readonly rowBytes: number;
  private readonly budget: number;
  private readonly cache = new Map<number, DataView>();
  private file?: SpatialFile;
  private readonly free: number[] = [];
  private end = 0;
  private tail = 0;
  private available = 0;
  retainedBytes = 0;

  constructor(rowBytes: number, cacheBytes: number) {
    this.rowBytes = rowBytes;
    this.capacity = Math.max(1, Math.floor(PAGE_BYTES / rowBytes));
    this.pageBytes = this.capacity * rowBytes;
    this.budget = cacheBytes;
  }

  async reserve(rows: number, signal?: AbortSignal): Promise<void> {
    if (this.file || rows * this.rowBytes <= Math.min(this.budget, MEMORY_INDEX_BYTES)) return;
    try {
      this.file = await openSpatialFile(signal);
      for (const [at, page] of this.cache) this.file.write(at, new Uint8Array(page.buffer));
      this.cache.clear();
      this.retainedBytes = 0;
    } catch (cause) {
      signal?.throwIfAborted();
      if (cause instanceof SpatialStorageError) throw new SpillFailed(cause.message, { cause });
      throw cause;
    }
  }

  private slot(): number {
    const free = this.free.pop();
    if (free !== undefined) return free;
    const at = this.end;
    this.end += this.pageBytes;
    return at;
  }

  save(buffer: DataView, count: number, terminal: boolean): SpatialPage {
    const length = count * this.rowBytes;
    let at: number;
    if (terminal && length < this.pageBytes) {
      if (this.available < length) {
        this.tail = this.slot();
        this.available = this.pageBytes;
      }
      at = this.tail;
      this.tail += length;
      this.available -= length;
    } else at = this.slot();
    const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, length);
    if (this.file) {
      try { this.file.write(at, bytes); }
      catch (cause) {
        if (cause instanceof SpatialStorageError) throw new SpillFailed(cause.message, { cause });
        throw cause;
      }
    } else {
      this.cache.set(at, new DataView(bytes.slice().buffer));
      this.retainedBytes += length;
    }
    return { at, count };
  }

  /** Scratch is private to a build/query; no page survives eviction via a traversal cursor. */
  read({ at, count }: SpatialPage, scratch: { view?: DataView }, consume = false): DataView {
    const length = count * this.rowBytes;
    const hit = this.cache.get(at);
    if (consume) this.free.push(at);
    if (hit) {
      if (!consume && !this.file) return hit;
      this.cache.delete(at);
      if (consume) this.retainedBytes -= length;
      else this.cache.set(at, hit);
      return hit;
    }
    if (!this.file) throw new Error('Missing spatial page.');
    if (consume || length > this.budget) {
      const view = scratch.view ??= new DataView(new ArrayBuffer(this.pageBytes));
      try { this.file.read(at, new Uint8Array(view.buffer, 0, length)); }
      catch (cause) {
        // Only subdivision still owns a replayable source. A sealed index
        // must report the read failure rather than return an incomplete view.
        if (consume && cause instanceof SpatialStorageError) throw new SpillFailed(cause.message, { cause });
        throw cause;
      }
      return view;
    }
    while (this.retainedBytes + length > this.budget) {
      const oldest = this.cache.keys().next().value!;
      this.retainedBytes -= this.cache.get(oldest)!.byteLength;
      this.cache.delete(oldest);
    }
    const bytes = new Uint8Array(length);
    this.file.read(at, bytes);
    const view = new DataView(bytes.buffer);
    this.cache.set(at, view);
    this.retainedBytes += length;
    return view;
  }

  seal() { this.free.length = 0; }

  async dispose() {
    this.cache.clear();
    this.retainedBytes = 0;
    this.free.length = 0;
    await this.file?.dispose();
  }
}
