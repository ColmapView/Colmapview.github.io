export function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function packMatchPairs(
  matches: readonly { readonly ia: number; readonly ib: number; readonly dist: number }[],
): { pairs: Uint32Array; distances: Float32Array; count: number } {
  const count = matches.length;
  const pairs = new Uint32Array(count * 2);
  const distances = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const m = matches[i];
    pairs[i * 2] = m.ia;
    pairs[i * 2 + 1] = m.ib;
    distances[i] = m.dist;
  }
  return { pairs, distances, count };
}

const PROSAC_F32 = new Float32Array(1);
const PROSAC_U32 = new Uint32Array(PROSAC_F32.buffer);

/**
 * Build a distance-ascending PROSAC ordering (`Uint32Array`) from raw match distances.
 * Uses a comparator-free Float64 numeric sort for `count <= 65535` (32-bit order-preserving
 * float32 key + 16-bit tie-break index fits exactly in IEEE 754's 53-bit mantissa).
 */
export function buildProsacOrder(distances: Float32Array, count: number): Uint32Array | null {
  if (count <= 0 || distances.length < count) return null;
  if (count <= 65535) {
    const keys = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const d = distances[i];
      if (!Number.isFinite(d)) return null;
      PROSAC_F32[0] = d === 0 ? 0 : d;
      const bits = PROSAC_U32[0];
      const ordered = (bits & 0x80000000) !== 0 ? (~bits) >>> 0 : (bits ^ 0x80000000) >>> 0;
      keys[i] = ordered * 65536 + i;
    }
    keys.sort();
    const order = new Uint32Array(count);
    for (let i = 0; i < count; i++) {
      order[i] = keys[i] % 65536;
    }
    return order;
  }
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    if (!Number.isFinite(distances[i])) return null;
    order[i] = i;
  }
  order.sort((a, b) => distances[a] - distances[b] || a - b);
  return order;
}

/**
 * Compute positional spread of verified inliers directly over flat packed coords
 * (`ptsA`, `ptsB` stride 2). Rejects many-to-one convergence and epipole collapse.
 */
export function computeInlierSpread(
  ptsA: Float32Array,
  ptsB: Float32Array,
  inlierMask: Float32Array,
): { count: number; uniqueA: number; uniqueB: number; extentA: number; extentB: number } {
  const CELL_SPAN = 2 ** 26;
  const cellKey = (cx: number, cy: number): number | string =>
    Math.abs(cx) < CELL_SPAN / 2 && Math.abs(cy) < CELL_SPAN / 2
      ? cx * CELL_SPAN + cy
      : `${cx},${cy}`;

  const seenA = new Set<number | string>();
  const seenB = new Set<number | string>();
  let minAx = Infinity;
  let minAy = Infinity;
  let maxAx = -Infinity;
  let maxAy = -Infinity;
  let minBx = Infinity;
  let minBy = Infinity;
  let maxBx = -Infinity;
  let maxBy = -Infinity;
  let count = 0;

  const n = Math.min(ptsA.length >>> 1, ptsB.length >>> 1, inlierMask.length);
  for (let i = 0; i < n; i++) {
    if (inlierMask[i] <= 0.5) continue;
    const ax = ptsA[i * 2];
    const ay = ptsA[i * 2 + 1];
    const bx = ptsB[i * 2];
    const by = ptsB[i * 2 + 1];
    count += 1;
    seenA.add(cellKey(Math.round(ax), Math.round(ay)));
    seenB.add(cellKey(Math.round(bx), Math.round(by)));
    if (ax < minAx) minAx = ax;
    if (ay < minAy) minAy = ay;
    if (ax > maxAx) maxAx = ax;
    if (ay > maxAy) maxAy = ay;
    if (bx < minBx) minBx = bx;
    if (by < minBy) minBy = by;
    if (bx > maxBx) maxBx = bx;
    if (by > maxBy) maxBy = by;
  }

  return {
    count,
    uniqueA: seenA.size,
    uniqueB: seenB.size,
    extentA: count > 0 ? Math.hypot(maxAx - minAx, maxAy - minAy) : 0,
    extentB: count > 0 ? Math.hypot(maxBx - minBx, maxBy - minBy) : 0,
  };
}
