// Raw optimizer rows concatenate two GPU planes: four vec4s for position/logit,
// log scales/mip sigma, quaternion and DC RGB, then six packed SH2 vec4s (96 B).
export const GAUSSIAN_FLOATS = 40;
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

// Flat BVH stored in contiguous typed arrays:
// - bounds: 6 floats per node [minX, minY, minZ, maxX, maxY, maxZ]
// - nodeA:  internal -> left child index (>= 0); leaf -> ~start (< 0)
// - nodeB:  internal -> right child index;       leaf -> end
interface FlatBvh {
  bounds: Float32Array;
  nodeA: Int32Array;
  nodeB: Int32Array;
}

// Partition offsets, not XYZRGB records. Refit tight boxes after every split so
// a distant outlier doesn't leave a long chain of nearly empty grid cells.
function buildFlatBvh(seeds: Float32Array, order: Uint32Array, count: number): FlatBvh {
  let cap = Math.max(16, Math.ceil(count / (LEAF_SIZE / 4)));
  let bounds = new Float32Array(cap * 6);
  let nodeA = new Int32Array(cap);
  let nodeB = new Int32Array(cap);
  let nodeCount = 0;

  function ensureCapacity(idx: number) {
    if (idx < cap) return;
    const nextCap = cap * 2;
    const nextBounds = new Float32Array(nextCap * 6);
    nextBounds.set(bounds);
    bounds = nextBounds;
    const nextA = new Int32Array(nextCap);
    nextA.set(nodeA);
    nodeA = nextA;
    const nextB = new Int32Array(nextCap);
    nextB.set(nodeB);
    nodeB = nextB;
    cap = nextCap;
  }

  function buildNode(start: number, end: number): number {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = start; i < end; i++) {
      const p = order[i];
      const x = seeds[p], y = seeds[p + 1], z = seeds[p + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const idx = nodeCount++;
    ensureCapacity(idx);
    const b = idx * 6;
    bounds[b] = minX; bounds[b + 1] = minY; bounds[b + 2] = minZ;
    bounds[b + 3] = maxX; bounds[b + 4] = maxY; bounds[b + 5] = maxZ;
    if (end - start <= LEAF_SIZE) {
      nodeA[idx] = ~start;
      nodeB[idx] = end;
      return idx;
    }
    const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
    if (dx === 0 && dy === 0 && dz === 0) {
      // All coincident: four representatives suffice even when one is the query.
      nodeA[idx] = ~start;
      nodeB[idx] = start + 4;
      return idx;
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
    if (middle === start || middle === end) middle = (start + end) >> 1;
    const left = buildNode(start, middle);
    const right = buildNode(middle, end);
    nodeA[idx] = left;
    nodeB[idx] = right;
    return idx;
  }

  buildNode(0, count);
  return { bounds, nodeA, nodeB };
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
  const bvh = sparseCount > 1 ? buildFlatBvh(seeds, order, sparseCount) : null;
  const bounds = bvh?.bounds;
  const nodeA = bvh?.nodeA;
  const nodeB = bvh?.nodeB;
  // Iterative traversal stack (grows only if a pathological cloud exceeds depth 64).
  let stack = new Int32Array(64);
  let stackDist = new Float64Array(64);
  // Only seed the core. WebGPU zero-initializes the separate SH plane.
  const params = new Float32Array(count * CORE_FLOATS);

  // Query in spatial order for locality, but preserve the input order on GPU.
  const minRadius = extent * 1e-6;
  const maxRadius = extent * 16;
  for (let i = 0; i < count; i++) {
    const source = i < sparseCount ? order[i] : i * SEED_FLOATS;
    const x = seeds[source], y = seeds[source + 1], z = seeds[source + 2];
    let radius: number;
    if (stereoRadii && i >= sparseCount) {
      radius = stereoRadii[i - sparseCount];
      if (!(radius > 0 && Number.isFinite(radius))) throw new Error('Invalid stereo seed radius.');
      radius = Math.min(maxRadius, Math.max(minRadius, radius));
    } else {
      let first = Infinity, second = Infinity, third = Infinity;
      if (bvh) {
        let sp = 0;
        stack[sp] = 0;
        stackDist[sp++] = 0;
        while (sp > 0) {
          const dist = stackDist[--sp];
          const idx = stack[sp];
          if (dist >= third) continue;
          const a = nodeA![idx];
          if (a < 0) {
            const start = ~a;
            const end = nodeB![idx];
            for (let j = start; j < end; j++) {
              const p = order[j];
              if (p === source) continue;
              const dx = seeds[p] - x, dy = seeds[p + 1] - y, dz = seeds[p + 2] - z;
              const d = dx * dx + dy * dy + dz * dz;
              if (d >= third) continue;
              if (d < first) { third = second; second = first; first = d; }
              else if (d < second) { third = second; second = d; }
              else third = d;
            }
            continue;
          }
          const leftIdx = a;
          const rightIdx = nodeB![idx];
          const lb = leftIdx * 6;
          const ldx = Math.max(0, bounds![lb] - x, x - bounds![lb + 3]);
          const ldy = Math.max(0, bounds![lb + 1] - y, y - bounds![lb + 4]);
          const ldz = Math.max(0, bounds![lb + 2] - z, z - bounds![lb + 5]);
          const leftDist = ldx * ldx + ldy * ldy + ldz * ldz;

          const rb = rightIdx * 6;
          const rdx = Math.max(0, bounds![rb] - x, x - bounds![rb + 3]);
          const rdy = Math.max(0, bounds![rb + 1] - y, y - bounds![rb + 4]);
          const rdz = Math.max(0, bounds![rb + 2] - z, z - bounds![rb + 5]);
          const rightDist = rdx * rdx + rdy * rdy + rdz * rdz;

          // Push the far child first so the near child pops first and tightens `third`.
          if (sp + 2 > stack.length) {
            const nextLen = stack.length * 2;
            const nextStack = new Int32Array(nextLen);
            nextStack.set(stack);
            stack = nextStack;
            const nextDist = new Float64Array(nextLen);
            nextDist.set(stackDist);
            stackDist = nextDist;
          }
          if (leftDist <= rightDist) {
            if (rightDist < third) { stack[sp] = rightIdx; stackDist[sp++] = rightDist; }
            if (leftDist < third) { stack[sp] = leftIdx; stackDist[sp++] = leftDist; }
          } else {
            if (leftDist < third) { stack[sp] = leftIdx; stackDist[sp++] = leftDist; }
            if (rightDist < third) { stack[sp] = rightIdx; stackDist[sp++] = rightDist; }
          }
        }
      }
      const rms = sparseCount >= 4 ? Math.sqrt((first + second + third) / 3)
        : sparseCount === 3 ? Math.sqrt((first + second) / 2)
        : sparseCount === 2 ? Math.sqrt(first) : extent * 0.01;
      // Keep broad distant seeds eligible for subdivision before floater pruning.
      radius = Math.min(maxRadius, Math.max(minRadius, rms));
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
