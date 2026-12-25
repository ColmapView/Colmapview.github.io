import type { BoundingBox } from '../wasm/types';
import type { SpatialBatch } from './spatialTypes';
import { SpatialPages, type SpatialPage } from './spatialPages';

// Bound subdivision even for nearly coincident coordinates and extreme outliers.
const MAX_DEPTH = 24;

// Visit opposite octants in pairs. With two levels per partition, cover all
// eight coarse octants before taking a second child from any one of them.
const OCTANTS = [0, 7, 1, 6, 2, 5, 3, 4];
const SUBOCTANTS = OCTANTS.flatMap(inner => OCTANTS.map(outer => {
  const low = inner ^ outer;
  const axis = (shift: number) => 2 * ((outer >> shift) & 1) + ((low >> shift) & 1);
  return axis(0) + 4 * axis(1) + 16 * axis(2);
}));

export function copyRow(dest: DataView, to: number, src: DataView, from: number, length: number) {
  let i = 0;
  const wordEnd = length & ~3;
  for (; i < wordEnd; i += 4) {
    dest.setUint32(to + i, src.getUint32(from + i, true), true);
  }
  for (; i < length; i++) {
    dest.setUint8(to + i, src.getUint8(from + i));
  }
}

function copyRowBytes(dest: Uint8Array, to: number, src: Uint8Array, from: number, length: number): void {
  if (length >= 64) {
    dest.set(src.subarray(from, from + length), to);
    return;
  }
  for (let i = 0; i < length; i++) {
    dest[to + i] = src[from + i];
  }
}

/** Deterministic jitter avoids aliasing an interleaved source with a fixed stride. */
export function spatialRandom() {
  let state = 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

export class SpatialNode implements BoundingBox {
  minX = Infinity; minY = Infinity; minZ = Infinity;
  maxX = -Infinity; maxY = -Infinity; maxZ = -Infinity;
  radius = 0;
  count = 0;
  readonly pages: SpatialPage[] = [];
  children: SpatialNode[] = [];
  staging?: DataView;
  stagingBytes?: Uint8Array;
}

/** Spatial fan-out for a single partition pass. Dense nodes split two octree
 * levels at once, bounding active write buffers to 64 pages irrespective of N. */
class Partition {
  private readonly bins: SpatialNode[] = [];
  private readonly bounds: BoundingBox;
  private readonly side: number;
  private readonly sx: number;
  private readonly sy: number;
  private readonly sz: number;

  constructor(bounds: BoundingBox, side: number) {
    this.bounds = bounds;
    this.side = side;
    // A nonzero span in source doubles can collapse to zero in render coordinates.
    const scale = (span: number) => span ? Math.min(Number.MAX_VALUE, side / span) : 0;
    this.sx = scale(bounds.maxX - bounds.minX);
    this.sy = scale(bounds.maxY - bounds.minY);
    this.sz = scale(bounds.maxZ - bounds.minZ);
  }

  bin(x: number, y: number, z: number): SpatialNode {
    const { bounds, side } = this;
    const i = Math.max(0, Math.min(side - 1, Math.floor((x - bounds.minX) * this.sx)));
    const j = Math.max(0, Math.min(side - 1, Math.floor((y - bounds.minY) * this.sy)));
    const k = Math.max(0, Math.min(side - 1, Math.floor((z - bounds.minZ) * this.sz)));
    const node = this.bins[i + side * (j + side * k)] ??= new SpatialNode();
    node.minX = Math.min(node.minX, x); node.maxX = Math.max(node.maxX, x);
    node.minY = Math.min(node.minY, y); node.maxY = Math.max(node.maxY, y);
    node.minZ = Math.min(node.minZ, z); node.maxZ = Math.max(node.maxZ, z);
    return node;
  }

  finish(tree: SpatialTree, orientation?: number) {
    const nodes: SpatialNode[] = [];
    const order = this.side === 2 ? OCTANTS : SUBOCTANTS;
    const mask = Math.floor((orientation ?? 0) * order.length);
    for (let i = 0; i < order.length; i++) {
      // Vary the starting corner per parent to avoid repeating the same
      // spatial subset in adjacent cells. The root keeps its natural order.
      const node = this.bins[orientation === undefined ? i : order[i] ^ mask];
      if (!node) continue;
      nodes.push(node);
      const count = node.count % tree.pages.capacity;
      if (count) node.pages.push(tree.pages.save(node.staging!, count, node.count === count));
      tree.pool.push(node.staging!);
      node.staging = undefined;
      node.stagingBytes = undefined;
    }
    return nodes;
  }
}

export class SpatialTree {
  readonly stride: number;
  readonly xyz: number;
  readonly radius: number;
  readonly pages: SpatialPages;
  readonly pool: DataView[] = [];
  roots: SpatialNode[] = [];
  private readonly first: Partition;
  private readonly orientation = spatialRandom();
  private readonly appendXYZ: boolean;
  private readonly float64: boolean;
  private total = 0;

  constructor(stride: number, positionOffset: number | undefined, float64: boolean, radii: boolean,
    bounds: BoundingBox, cacheBytes: number) {
    const { minX, minY, minZ, maxX, maxY, maxZ } = bounds;
    if (![minX, minY, minZ, maxX, maxY, maxZ].every(Number.isFinite) ||
      minX > maxX || minY > maxY || minZ > maxZ) throw new RangeError('Invalid spatial bounds.');
    this.float64 = float64;
    this.stride = stride;
    this.xyz = positionOffset ?? stride;
    this.appendXYZ = positionOffset === undefined;
    const size = stride + (this.appendXYZ ? 12 : 0);
    this.radius = radii ? size : -1;
    this.pages = new SpatialPages(size + (radii ? 4 : 0), cacheBytes);
    this.first = new Partition(bounds, 2);
  }

  coordinate(src: DataView, xyz: number, axis: number) {
    return this.float64 ? Math.fround(src.getFloat64(xyz + axis * 8, true)) : src.getFloat32(xyz + axis * 4, true);
  }

  private append(partition: Partition, srcBytes: Uint8Array, from: number, x: number, y: number, z: number, r: number) {
    const node = partition.bin(x, y, z);
    let dest = node.staging;
    let destBytes = node.stagingBytes;
    if (!dest || !destBytes) {
      dest = this.pool.pop() ?? new DataView(new ArrayBuffer(this.pages.pageBytes));
      destBytes = new Uint8Array(dest.buffer, dest.byteOffset, dest.byteLength);
      node.staging = dest;
      node.stagingBytes = destBytes;
    }
    const to = (node.count % this.pages.capacity) * this.pages.rowBytes;
    copyRowBytes(destBytes, to, srcBytes, from, this.stride);
    if (this.appendXYZ) {
      dest.setFloat32(to + this.xyz, x, true);
      dest.setFloat32(to + this.xyz + 4, y, true);
      dest.setFloat32(to + this.xyz + 8, z, true);
    }
    if (this.radius >= 0) {
      dest.setFloat32(to + this.radius, r, true);
      node.radius = Math.max(node.radius, r);
    }
    if (++node.count % this.pages.capacity === 0) node.pages.push(this.pages.save(dest, this.pages.capacity, false));
  }

  async add({ positions, records, radii }: SpatialBatch, signal?: AbortSignal) {
    if ((this.radius >= 0) !== !!radii) throw new Error('Inconsistent spatial radius layout.');
    this.total += positions.length / 3;
    await this.pages.reserve(this.total, signal);
    for (let i = 0, offset = 0; i < positions.length; i += 3, offset += this.stride) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2], r = radii?.[i / 3] ?? 0;
      if (!Number.isFinite(x + y + z + r) || r < 0) throw new Error('Invalid spatial position or radius.');
      this.append(this.first, records, offset, x, y, z, r);
    }
  }

  /** Promote a stratified, disjoint sample at each internal node. Descending
   * adds detail; it never emits a second copy of an ancestor's records. */
  private async split(node: SpatialNode, depth: number, scratch: { view?: DataView }, pause: () => Promise<void>) {
    if (node.pages.length < 2 || depth >= MAX_DEPTH ||
      (node.minX === node.maxX && node.minY === node.maxY && node.minZ === node.maxZ)) return;
    const { capacity, rowBytes } = this.pages;
    const partition = new Partition(node, node.count >= 64 * capacity ? 4 : 2);
    const count = Math.min(capacity, Math.floor(node.count / 2));
    const sample = this.pool.pop() ?? new DataView(new ArrayBuffer(this.pages.pageBytes));
    const sampleBytes = new Uint8Array(sample.buffer, sample.byteOffset, sample.byteLength);
    const random = spatialRandom();
    const sampleAt = (i: number) => {
      const start = Math.floor(i * node.count / count);
      return start + Math.floor(random() * (Math.floor((i + 1) * node.count / count) - start));
    };
    let selected = 0, next = sampleAt(0), ordinal = 0;
    for (const page of node.pages) {
      await pause();
      const src = this.pages.read(page, scratch, true);
      const srcBytes = new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
      for (let j = 0, from = 0; j < page.count; j++, from += rowBytes, ordinal++) {
        if (ordinal === next) {
          copyRowBytes(sampleBytes, selected++ * rowBytes, srcBytes, from, rowBytes);
          next = selected === count ? -1 : sampleAt(selected);
        } else {
          const xyz = from + this.xyz;
          this.append(partition, srcBytes, from, this.coordinate(src, xyz, 0), this.coordinate(src, xyz, 1),
            this.coordinate(src, xyz, 2), this.radius < 0 ? 0 : src.getFloat32(from + this.radius, true));
        }
      }
    }
    node.pages.length = 0;
    node.pages.push(this.pages.save(sample, count, true));
    this.pool.push(sample);
    node.children = partition.finish(this, this.orientation());
    for (const child of node.children) await this.split(child, depth + 1, scratch, pause);
  }

  async finish(pause: () => Promise<void>) {
    this.roots = this.first.finish(this);
    const scratch = { view: this.pool.pop() };
    for (const node of this.roots) await this.split(node, 1, scratch, pause);
    this.pool.length = 0;
    this.pages.seal();
  }
}
