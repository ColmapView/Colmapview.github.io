// Raw optimizer rows concatenate two GPU planes: four vec4s for position/logit,
// log scales/mip sigma, quaternion and DC RGB, then eight padded SH2 vectors.
export const GAUSSIAN_FLOATS = 48;
export const CORE_FLOATS = 16;
export const SH_FLOATS = GAUSSIAN_FLOATS - CORE_FLOATS;
export const SH_DEGREE = 2;
const SEED_FLOATS = 6;
const INITIAL_LOGIT = Math.log(0.1 / 0.9);
const LEAF_SIZE = 16;

export interface SeedRequest {
  seeds: Float32Array;
  extent: number;
  stereoRadii?: Float32Array;
}

/** Materialize raw optimizer rows in one pass, preserving every float's bits. */
export function interleaveGaussians(core: Float32Array, bands?: Float32Array): Float32Array<ArrayBuffer> {
  const raw = new Uint32Array(core.length / CORE_FLOATS * GAUSSIAN_FLOATS);
  const params = new Uint32Array(core.buffer, core.byteOffset, core.length);
  const sh = bands && new Uint32Array(bands.buffer, bands.byteOffset, bands.length);
  let src = 0, coeff = 0;
  for (let p = 0; p < raw.length; p += GAUSSIAN_FLOATS) {
    for (let k = 0; k < CORE_FLOATS; k++) raw[p + k] = params[src++];
    if (sh) {
      for (let k = 0; k < SH_FLOATS; k++) raw[p + CORE_FLOATS + k] = sh[coeff++];
    }
  }
  return new Float32Array(raw.buffer);
}

interface Node {
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  start: number; end: number;
  left?: Node;
  right?: Node;
}

// Partition offsets, not XYZRGB records. Refit tight boxes after every split so
// a distant outlier doesn't leave a long chain of nearly empty grid cells.
function build(seeds: Float32Array, order: Uint32Array, start: number, end: number): Node {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = start; i < end; i++) {
    const p = order[i];
    const x = seeds[p], y = seeds[p + 1], z = seeds[p + 2];
    minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); maxZ = Math.max(maxZ, z);
  }
  const node: Node = { minX, minY, minZ, maxX, maxY, maxZ, start, end };
  if (end - start <= LEAF_SIZE) return node;
  const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
  if (dx === 0 && dy === 0 && dz === 0) {
    // All coincident: four representatives suffice even when one is the query.
    node.end = start + 4;
    return node;
  }
  const axis = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
  const split = 0.5 * (axis === 0 ? minX + maxX : axis === 1 ? minY + maxY : minZ + maxZ);
  let middle = start;
  for (let i = start; i < end; i++) {
    const p = order[i];
    if (seeds[p + axis] < split) {
      order[i] = order[middle];
      order[middle++] = p;
    }
  }
  node.left = build(seeds, order, start, middle);
  node.right = build(seeds, order, middle, end);
  return node;
}

function boxDistanceSquared(node: Node, x: number, y: number, z: number) {
  const dx = Math.max(0, node.minX - x, x - node.maxX);
  const dy = Math.max(0, node.minY - y, y - node.maxY);
  const dz = Math.max(0, node.minZ - z, z - node.maxZ);
  return dx * dx + dy * dy + dz * dz;
}

/** Sparse seeds use their three nearest sparse neighbors; stereo already has a world-space footprint. */
export function seedGaussians(
  seeds: Float32Array, extent: number, stereoRadii?: Float32Array,
): Float32Array<ArrayBuffer> {
  const count = seeds.length / SEED_FLOATS;
  if (!count || !Number.isInteger(count)) throw new Error('Expected non-empty XYZRGB seed records.');
  const sparseCount = count - (stereoRadii?.length ?? 0);
  if (sparseCount < 0) throw new Error('More stereo radii than Gaussian seeds.');
  if (!(extent > 0 && Number.isFinite(extent))) throw new Error('Invalid training scene extent.');
  for (let i = 0; i < seeds.length; i++) {
    if (!Number.isFinite(seeds[i])) throw new Error('Non-finite Gaussian seed.');
  }

  const order = new Uint32Array(sparseCount);
  for (let i = 0; i < sparseCount; i++) order[i] = i * SEED_FLOATS;
  const root = sparseCount > 1 ? build(seeds, order, 0, sparseCount) : null;
  // Only seed the core. WebGPU zero-initializes the separate SH plane.
  const params = new Float32Array(count * CORE_FLOATS);
  // Reuse the same query state for the whole cloud; no per-point heap or sort.
  let source: number, x: number, y: number, z: number;
  let first: number, second: number, third: number;
  function visit(node: Node) {
    if (node.left && node.right) {
      const left = boxDistanceSquared(node.left, x, y, z);
      const right = boxDistanceSquared(node.right, x, y, z);
      // Recheck the far box against the tighter bound from the near child.
      if (left <= right) {
        if (left < third) visit(node.left);
        if (right < third) visit(node.right);
      } else {
        if (right < third) visit(node.right);
        if (left < third) visit(node.left);
      }
      return;
    }
    for (let i = node.start; i < node.end; i++) {
      const p = order[i];
      if (p === source) continue;
      const dx = seeds[p] - x, dy = seeds[p + 1] - y, dz = seeds[p + 2] - z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d >= third) continue;
      if (d < first) { third = second; second = first; first = d; }
      else if (d < second) { third = second; second = d; }
      else third = d;
    }
  }

  // Query in spatial order for locality, but preserve the input order on GPU.
  const minRadius = Math.max(extent * 1e-6, Math.sqrt(1e-7));
  for (let i = 0; i < count; i++) {
    source = i < sparseCount ? order[i] : i * SEED_FLOATS;
    x = seeds[source]; y = seeds[source + 1]; z = seeds[source + 2];
    let radius: number;
    if (stereoRadii && i >= sparseCount) {
      radius = stereoRadii[i - sparseCount];
      if (!(radius > 0 && Number.isFinite(radius))) throw new Error('Invalid stereo seed radius.');
    } else {
      first = second = third = Infinity;
      if (root) visit(root);
      const rms = sparseCount >= 4 ? Math.sqrt((first + second + third) / 3)
        : sparseCount === 3 ? Math.sqrt((first + second) / 2)
        : sparseCount === 2 ? Math.sqrt(first) : extent * 0.01;
      // Keep broad distant seeds eligible for subdivision before floater pruning.
      radius = Math.min(extent * 16, Math.max(minRadius, rms));
    }
    const scale = Math.log(radius);
    const p = source / SEED_FLOATS * CORE_FLOATS;
    params[p] = x; params[p + 1] = y; params[p + 2] = z;
    params[p + 3] = INITIAL_LOGIT;
    params[p + 4] = params[p + 5] = params[p + 6] = scale;
    params[p + 8] = 1; // scalar-first identity quaternion; mip sigma starts at zero
    params[p + 12] = seeds[source + 3];
    params[p + 13] = seeds[source + 4];
    params[p + 14] = seeds[source + 5];
  }
  return params;
}
