// Raw optimizer rows concatenate two GPU planes: four vec4s for position/logit,
// log scales/mip sigma, quaternion and DC RGB, then six packed SH2 vec4s (96 B)
// or twelve packed SH3 vec4s (192 B, holding 15 RGB coefficients + 3 pad floats).
export type TrainingShDegree = 0 | 1 | 2 | 3;
export const GAUSSIAN_FLOATS = 40;
export const CORE_FLOATS = 16;
export const SH_FLOATS = GAUSSIAN_FLOATS - CORE_FLOATS;
export const SH3_FLOATS = 48;
export const SH3_GAUSSIAN_FLOATS = CORE_FLOATS + SH3_FLOATS;
export const SH_DEGREE = 2;
const SEED_FLOATS = 6;
const INITIAL_LOGIT = Math.log(0.1 / 0.9);
const SHELL_INITIAL_LOGIT = Math.log(0.85 / 0.15);
const LEAF_SIZE = 16;

export function shFloatsForDegree(shDegree: TrainingShDegree): number {
  return shDegree === 3 ? SH3_FLOATS : SH_FLOATS;
}

export function shVec4sForDegree(shDegree: TrainingShDegree): number {
  return shDegree === 3 ? 12 : 6;
}

export interface SeedRequest {
  seeds: Float32Array;
  extent: number;
  stereoRadii?: Float32Array;
  sceneCenter?: readonly [number, number, number];
  shellCount?: number;
  mortonReorder?: boolean;
}

/** Materialize raw optimizer rows in one pass, preserving every float's bits. */
export function interleaveGaussians(
  core: Float32Array,
  bands?: Float32Array,
  shDegree: TrainingShDegree = SH_DEGREE,
): Float32Array<ArrayBuffer> {
  const shFloats = shFloatsForDegree(shDegree);
  const rowFloats = CORE_FLOATS + shFloats;
  const raw = new Uint32Array(core.length / CORE_FLOATS * rowFloats);
  const params = new Uint32Array(core.buffer, core.byteOffset, core.length);
  const sh = bands && new Uint32Array(bands.buffer, bands.byteOffset, bands.length);
  let src = 0, coeff = 0;
  for (let p = 0; p < raw.length; p += rowFloats) {
    for (let k = 0; k < CORE_FLOATS; k++) raw[p + k] = params[src++];
    if (sh) {
      for (let k = 0; k < shFloats; k++) raw[p + CORE_FLOATS + k] = sh[coeff++];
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

function expandBits10(v: number): number {
  let x = v & 0x3ff;
  x = (x | (x << 16)) & 0x030000ff;
  x = (x | (x << 8)) & 0x0300f00f;
  x = (x | (x << 4)) & 0x030c30c3;
  x = (x | (x << 2)) & 0x09249249;
  return x >>> 0;
}

function mortonOrderRange(seeds: Float32Array, start: number, count: number): Uint32Array {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const o = (start + i) * SEED_FLOATS;
    const x = seeds[o], y = seeds[o + 1], z = seeds[o + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
  const invX = dx > 0 && Number.isFinite(dx) ? 1023.999999 / dx : 0;
  const invY = dy > 0 && Number.isFinite(dy) ? 1023.999999 / dy : 0;
  const invZ = dz > 0 && Number.isFinite(dz) ? 1023.999999 / dz : 0;
  const codes = new Uint32Array(count);
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const o = (start + i) * SEED_FLOATS;
    const qx = Math.min(1023, Math.max(0, Math.floor((seeds[o] - minX) * invX)));
    const qy = Math.min(1023, Math.max(0, Math.floor((seeds[o + 1] - minY) * invY)));
    const qz = Math.min(1023, Math.max(0, Math.floor((seeds[o + 2] - minZ) * invZ)));
    codes[i] = ((expandBits10(qx) << 2) | (expandBits10(qy) << 1) | expandBits10(qz)) >>> 0;
    order[i] = i;
  }
  // 3-pass 10-bit LSD radix sort over 30-bit Morton codes (O(N), stable).
  let src = order;
  let dst = new Uint32Array(count);
  const counts = new Uint32Array(1024);
  for (let shift = 0; shift < 30; shift += 10) {
    counts.fill(0);
    for (let i = 0; i < count; i++) {
      counts[(codes[src[i]] >>> shift) & 0x3ff]++;
    }
    let sum = 0;
    for (let b = 0; b < 1024; b++) {
      const c = counts[b];
      counts[b] = sum;
      sum += c;
    }
    for (let i = 0; i < count; i++) {
      const idx = src[i];
      dst[counts[(codes[idx] >>> shift) & 0x3ff]++] = idx;
    }
    const tmp = src;
    src = dst;
    dst = tmp;
  }
  return src;
}

/**
 * Reorder sparse seeds and non-shell stereo seeds independently into 30-bit
 * Morton Z-order for GPU L2 locality, preserving the sparse/stereo boundary,
 * stereoRadii correspondence, and background shell tail.
 */
export function mortonReorderSeeds(
  seeds: Float32Array,
  stereoRadii?: Float32Array,
  shellCount = 0,
): { seeds: Float32Array; stereoRadii?: Float32Array } {
  const count = seeds.length / SEED_FLOATS;
  if (!count || !Number.isInteger(count) || count <= 1) return { seeds, stereoRadii };
  const stereoCount = stereoRadii?.length ?? 0;
  const sparseCount = count - stereoCount;
  if (sparseCount < 0) return { seeds, stereoRadii };
  const safeShell = Math.min(stereoCount, Math.max(0, shellCount));
  const stereoNonShell = stereoCount - safeShell;
  if (sparseCount <= 1 && stereoNonShell <= 1) return { seeds, stereoRadii };

  const outSeeds = new Float32Array(seeds.length);
  const outRadii = stereoRadii ? new Float32Array(stereoRadii.length) : undefined;

  if (sparseCount > 1) {
    const order = mortonOrderRange(seeds, 0, sparseCount);
    for (let i = 0; i < sparseCount; i++) {
      const src = order[i] * SEED_FLOATS;
      const dst = i * SEED_FLOATS;
      outSeeds[dst] = seeds[src];
      outSeeds[dst + 1] = seeds[src + 1];
      outSeeds[dst + 2] = seeds[src + 2];
      outSeeds[dst + 3] = seeds[src + 3];
      outSeeds[dst + 4] = seeds[src + 4];
      outSeeds[dst + 5] = seeds[src + 5];
    }
  } else if (sparseCount === 1) {
    outSeeds.set(seeds.subarray(0, SEED_FLOATS), 0);
  }

  if (stereoRadii && outRadii) {
    if (stereoNonShell > 1) {
      const order = mortonOrderRange(seeds, sparseCount, stereoNonShell);
      for (let i = 0; i < stereoNonShell; i++) {
        const srcIdx = order[i];
        const src = (sparseCount + srcIdx) * SEED_FLOATS;
        const dst = (sparseCount + i) * SEED_FLOATS;
        outSeeds[dst] = seeds[src];
        outSeeds[dst + 1] = seeds[src + 1];
        outSeeds[dst + 2] = seeds[src + 2];
        outSeeds[dst + 3] = seeds[src + 3];
        outSeeds[dst + 4] = seeds[src + 4];
        outSeeds[dst + 5] = seeds[src + 5];
        outRadii[i] = stereoRadii[srcIdx];
      }
    } else if (stereoNonShell === 1) {
      const off = sparseCount * SEED_FLOATS;
      outSeeds.set(seeds.subarray(off, off + SEED_FLOATS), off);
      outRadii[0] = stereoRadii[0];
    }
    if (safeShell > 0) {
      const shellOff = (count - safeShell) * SEED_FLOATS;
      outSeeds.set(seeds.subarray(shellOff), shellOff);
      outRadii.set(stereoRadii.subarray(stereoNonShell), stereoNonShell);
    }
  }

  return { seeds: outSeeds, stereoRadii: outRadii };
}

/** Sparse seeds use their three nearest sparse neighbors; stereo already has a world-space footprint. */
export function seedGaussians(
  seeds: Float32Array, extent: number, stereoRadii?: Float32Array,
  sceneCenter?: readonly [number, number, number],
  shellCount = 0,
): Float32Array<ArrayBuffer> {
  const count = seeds.length / SEED_FLOATS;
  if (!count || !Number.isInteger(count)) throw new Error('Expected non-empty XYZRGB seed records.');
  if (!Number.isInteger(shellCount) || shellCount < 0) throw new Error('Invalid background shell count.');
  const sparseCount = count - (stereoRadii?.length ?? 0);
  if (sparseCount < 0) throw new Error('More stereo radii than Gaussian seeds.');
  const safeShell = Math.min(stereoRadii?.length ?? 0, shellCount);
  const shellStart = count - safeShell;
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
  // Keep initialization radius caps separate from optimizer MAX_SCALE so
  // isolated sparse kNN outliers and distant shell seeds do not blanket every tile.
  // When sceneCenter is provided, allow distant background/sky shell seeds to
  // scale with distance from the camera centroid.
  const MAX_SPARSE_INIT_RADIUS_FACTOR = sceneCenter ? 0.15 : 0.1;
  const MAX_STEREO_INIT_RADIUS_FACTOR = sceneCenter ? 0.45 : 0.5;
  const minRadius = extent * 1e-6;
  const baseSparseRadius = extent * MAX_SPARSE_INIT_RADIUS_FACTOR;
  const baseStereoRadius = extent * MAX_STEREO_INIT_RADIUS_FACTOR;
  const capRadius = extent * 16;
  const cx = sceneCenter?.[0] ?? 0;
  const cy = sceneCenter?.[1] ?? 0;
  const cz = sceneCenter?.[2] ?? 0;
  for (let i = 0; i < count; i++) {
    const source = i < sparseCount ? order[i] : i * SEED_FLOATS;
    const x = seeds[source], y = seeds[source + 1], z = seeds[source + 2];
    const dist = sceneCenter ? Math.hypot(x - cx, y - cy, z - cz) : 0;
    const maxSparseRadius = sceneCenter ? Math.min(capRadius, Math.max(baseSparseRadius, 0.08 * dist)) : baseSparseRadius;
    const maxStereoRadius = sceneCenter ? Math.min(capRadius, Math.max(baseStereoRadius, 0.12 * dist)) : baseStereoRadius;
    let radius: number;
    if (stereoRadii && i >= sparseCount) {
      radius = stereoRadii[i - sparseCount];
      if (!(radius > 0 && Number.isFinite(radius))) throw new Error('Invalid stereo seed radius.');
      radius = Math.min(maxStereoRadius, Math.max(minRadius, radius));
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
      radius = Math.min(maxSparseRadius, Math.max(minRadius, rms));
    }
    const scale = Math.log(radius);
    const p = source / SEED_FLOATS * CORE_FLOATS;
    params[p] = x; params[p + 1] = y; params[p + 2] = z;
    params[p + 3] = i >= shellStart ? SHELL_INITIAL_LOGIT : INITIAL_LOGIT;
    params[p + 4] = params[p + 5] = params[p + 6] = scale;
    params[p + 8] = 1; // scalar-first identity quaternion; mip sigma starts at zero
    params[p + 12] = seeds[source + 3];
    params[p + 13] = seeds[source + 4];
    params[p + 14] = seeds[source + 5];
  }
  return params;
}
