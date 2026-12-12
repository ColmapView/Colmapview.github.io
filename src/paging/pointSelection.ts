import { imagePointBatches } from './imagePointBatches';
import type { PagedModel } from './pagedReconstruction';
import { observationBatches, pointRangeBatches, type PointBatch, type PointRange } from './pointFile';
import { openSpatialFile, SpatialStorageError, type SpatialFile } from './spatialFile';

type Ordinal = (row: number) => number;

function gather(ids: BigUint64Array, marks: Uint8Array | Uint32Array, count: number) {
  if (count === ids.length) return ids.slice();
  const selected = new BigUint64Array(count);
  for (let i = 0, out = 0; out < count; i++) if (marks[i]) selected[out++] = ids[i];
  return selected;
}

// Compare sorted uint64s as words: no boxed bigint per binary-search probe.
const high = new Uint8Array(new Uint16Array([1]).buffer)[0];
const low = 1 - high;

function intersect(members: BigUint64Array, ids: BigUint64Array, known?: Uint32Array): BigUint64Array {
  if (!members.length) return new BigUint64Array();
  const sorted = new Uint32Array(members.buffer, members.byteOffset, members.length * 2);
  const page = new Uint32Array(ids.buffer, ids.byteOffset, ids.length * 2);
  const marks = known ?? new Uint8Array(ids.length);
  let count = 0;
  for (let i = 0; i < ids.length; i++) {
    if (marks[i]) { count++; continue; }
    const hi = page[i * 2 + high], lo = page[i * 2 + low];
    let a = 0, b = members.length;
    while (a < b) {
      const mid = (a + b) >>> 1;
      const delta = (sorted[mid * 2 + high] - hi) || (sorted[mid * 2 + low] - lo);
      if (delta < 0) a = mid + 1;
      else if (delta > 0) b = mid;
      else { marks[i] = 1; count++; break; }
    }
  }
  return gather(ids, marks, count);
}

function visitMembers(batch: PointBatch, imageId: number, visit: (row: number) => void) {
  for (let row = 0; row < batch.count; row++) {
    for (let t = batch.offsets[row]; t < batch.offsets[row + 1]; t++) {
      if (batch.imageIds[t] !== imageId) continue;
      visit(row);
      break; // A merged point may target multiple features of the same image.
    }
  }
}

/** For verified links, assigned image IDs are a subset of the track targets.
 * Equal counts prove the image alone suffices. Otherwise use the tracks, which
 * also cover GLOMAP's unassigned-but-targeted features. */
async function loadIds(model: PagedModel, imageId: number, expected: number, signal: AbortSignal) {
  const ids = new BigUint64Array(expected);
  if (!expected) return ids;
  let count = 0;
  const range = model.ranges.get(imageId)!;
  for await (const { data } of observationBatches(model.imagesFile, range, signal)) {
    for (let byte = 16; byte < data.byteLength; byte += 24) {
      const id = data.getBigUint64(byte, true);
      if (id !== 0xffffffffffffffffn) ids[count++] = id;
    }
  }
  if (count !== expected) {
    count = 0;
    for await (const batch of imagePointBatches(model, imageId, signal)) {
      visitMembers(batch, imageId, row => { ids[count++] = batch.ids[row]; });
    }
  }
  return (count === expected ? ids : ids.subarray(0, count)).sort();
}

interface MaskBlock extends PointRange {
  offset: number;
}

/** A dense selected image can itself exceed the ID budget. Index one bit per
 * source ordinal in non-empty windows, spilling to the same storage as LOD.
 * Without OPFS, only evicted windows addressed by the view need rereading. */
class TrackMasks {
  private readonly blocks: MaskBlock[] = [];
  private readonly cache = new Map<MaskBlock, Uint8Array>();
  private bytes = 0;
  private file?: SpatialFile;
  private readonly model: PagedModel;
  private readonly imageId: number;
  private readonly budget: number;

  constructor(model: PagedModel, imageId: number, budget: number) {
    this.model = model;
    this.imageId = imageId;
    this.budget = budget;
  }

  async build(signal: AbortSignal) {
    if (this.model.count > this.budget * 8) {
      try { this.file = await openSpatialFile(signal); }
      catch (error) { if (!(error instanceof SpatialStorageError)) throw error; }
    }
    let offset = 0;
    for await (const batch of imagePointBatches(this.model, this.imageId, signal)) {
      const { first, count, firstByte, endByte } = batch;
      const bits = new Uint8Array(Math.ceil(count / 8));
      visitMembers(batch, this.imageId, row => { bits[row >>> 3] |= 1 << (row & 7); });
      const block = { first, count, firstByte, endByte, offset };
      this.blocks.push(block);
      if (this.file) {
        try { this.file.write(offset, bits); }
        catch (error) { await this.fallback(error); }
      }
      this.retain(block, bits);
      offset += bits.length;
    }
  }

  private async fallback(error: unknown) {
    if (!(error instanceof SpatialStorageError)) throw error;
    await this.file!.dispose();
    this.file = undefined;
  }

  private retain(block: MaskBlock, bits: Uint8Array) {
    if (bits.length > this.budget) return;
    while (this.bytes + bits.length > this.budget) {
      const oldest = this.cache.keys().next().value!;
      this.bytes -= this.cache.get(oldest)!.length;
      this.cache.delete(oldest);
    }
    this.cache.set(block, bits);
    this.bytes += bits.length;
  }

  private async mask(block: MaskBlock, signal: AbortSignal) {
    const cached = this.cache.get(block);
    if (cached) {
      this.cache.delete(block);
      this.cache.set(block, cached);
      return cached;
    }
    const bits = new Uint8Array(Math.ceil(block.count / 8));
    if (this.file) {
      try { this.file.read(block.offset, bits); }
      catch (error) { await this.fallback(error); }
    }
    if (!this.file) {
      for await (const batch of pointRangeBatches(this.model.file, block, this.model.deleted, signal)) {
        visitMembers(batch, this.imageId, row => {
          const index = batch.first - block.first + row;
          bits[index >>> 3] |= 1 << (index & 7);
        });
      }
    }
    this.retain(block, bits);
    return bits;
  }

  async intersect(ids: BigUint64Array, ordinal: Ordinal, signal: AbortSignal) {
    // Group by window with one-based links so a spatially shuffled page never
    // causes a disk access per point. Reuse links as page-order result marks.
    const heads = new Uint32Array(this.blocks.length);
    const links = new Uint32Array(ids.length);
    for (let i = 0; i < ids.length; i++) {
      const row = ordinal(i);
      let a = 0, b = this.blocks.length;
      while (a < b) {
        const mid = Math.floor((a + b) / 2), block = this.blocks[mid];
        if (row < block.first) b = mid;
        else if (row >= block.first + block.count) a = mid + 1;
        else { links[i] = heads[mid]; heads[mid] = i + 1; break; }
      }
    }
    let count = 0;
    // Use all resident masks before any misses can evict them. In particular,
    // a view just over budget must not cycle through the entire source on disk.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < heads.length; i++) {
        if (!heads[i] || (pass === 0 && !this.cache.has(this.blocks[i]))) continue;
        signal.throwIfAborted();
        const block = this.blocks[i], bits = await this.mask(block, signal);
        for (let link = heads[i]; link;) {
          const at = link - 1, row = ordinal(at) - block.first;
          link = links[at];
          links[at] = (bits[row >>> 3] >>> (row & 7)) & 1;
          count += links[at];
        }
        heads[i] = 0;
      }
    }
    const matched = gather(ids, links, count);
    if (!count || count === ids.length) return matched;
    // An ID-only overlay cannot distinguish repeated occurrences. Like sparse
    // membership, include every row of a matched ID, even an earlier untracked
    // occurrence. Only the current page's hits are sorted; reuse its row marks.
    return intersect(matched.sort(), ids, links);
  }

  async dispose() { await this.file?.dispose(); }
}

/** One selected image per reconstruction revision, never the preview membership. */
export class PointSelection {
  private readonly model: PagedModel;
  readonly budget: number;
  private current?: { imageId: number; members: BigUint64Array | TrackMasks };

  constructor(model: PagedModel, budget: number) {
    this.model = model;
    this.budget = budget;
  }

  async read(imageId: number | null, ids: BigUint64Array, ordinal: Ordinal, signal: AbortSignal) {
    const { data, deleted } = this.model;
    const integrity = data.observationIntegrity;
    if (this.current && this.current.imageId !== imageId) await this.dispose();
    if (imageId === null || !ids.length || deleted.has(imageId) || !data.images.has(imageId)
      || (integrity && integrity.status !== 'valid')) return new BigUint64Array();
    if (!this.current) {
      const count = integrity && data.imageStats.get(imageId)?.numPoints3D;
      if (count !== undefined && count * 8 <= this.budget) {
        this.current = { imageId, members: await loadIds(this.model, imageId, count, signal) };
      } else {
        const members = new TrackMasks(this.model, imageId, this.budget);
        try { await members.build(signal); }
        catch (error) { await members.dispose(); throw error; }
        this.current = { imageId, members };
      }
    }
    signal.throwIfAborted();
    const { members } = this.current;
    return members instanceof TrackMasks ? members.intersect(ids, ordinal, signal) : intersect(members, ids);
  }

  async dispose() {
    const previous = this.current;
    this.current = undefined;
    if (previous?.members instanceof TrackMasks) await previous.members.dispose();
  }
}
