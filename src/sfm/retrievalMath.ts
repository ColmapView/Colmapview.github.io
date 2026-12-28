import { SIFT_U8_SCALE } from 'websfm-core/features/siftDescriptors';

export const VLAD_MAX_DESCRIPTORS = 4_000;
export const DEFAULT_KMEANS_ITERATIONS = 8;

/** Deterministic 32-bit PRNG (mulberry32) matching `websfm-core/features/retrieval`. */
export function seededRandom(seed = 1): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface KmeansLloydPartial {
  readonly sums: Float64Array;
  readonly counts: Int32Array;
  readonly changed: number;
}

function rowDist2(
  a: Float32Array | Uint8Array,
  i: number,
  b: Float32Array,
  j: number,
  dim: number,
): number {
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  const oa = i * dim;
  const ob = j * dim;
  const lim = dim & ~3;
  let d = 0;
  for (; d < lim; d += 4) {
    const t0 = a[oa + d] - b[ob + d];
    const t1 = a[oa + d + 1] - b[ob + d + 1];
    const t2 = a[oa + d + 2] - b[ob + d + 2];
    const t3 = a[oa + d + 3] - b[ob + d + 3];
    s0 += t0 * t0;
    s1 += t1 * t1;
    s2 += t2 * t2;
    s3 += t3 * t3;
  }
  let s = (s0 + s1) + (s2 + s3);
  for (; d < dim; d++) {
    const t = a[oa + d] - b[ob + d];
    s += t * t;
  }
  return s;
}

function computeWordNorms(codebook: Float32Array, words: number, dim: number): Float64Array {
  const norms = new Float64Array(words);
  for (let w = 0; w < words; w++) {
    const ow = w * dim;
    let s = 0;
    for (let d = 0; d < dim; d++) {
      const c = codebook[ow + d];
      s += c * c;
    }
    norms[w] = s;
  }
  return norms;
}

/**
 * Deterministic k-means++ seeding matching `websfm-core`'s `trainCodebook` (same
 * mulberry32 RNG sequence). Works directly on `Uint8Array` (in 512x scaled space)
 * or `Float32Array` without widening copies.
 */
export function initCodebookKmeansPP(
  samples: Float32Array | Uint8Array,
  dim: number,
  requestedWords: number,
  seed = 1,
): { codebook: Float32Array; words: number; sampleCount: number } {
  const m = dim > 0 ? Math.floor(samples.length / dim) : 0;
  const words = Math.max(1, Math.min(requestedWords, m));
  const codebook = new Float32Array(words * dim);
  if (m === 0) return { codebook, words: 0, sampleCount: 0 };

  const rand = seededRandom(seed);
  const d2 = new Float64Array(m);
  const sampleNorms = new Float64Array(m);
  const lim = dim & ~3;
  for (let i = 0; i < m; i++) {
    const ox = i * dim;
    let n0 = 0;
    let n1 = 0;
    let n2 = 0;
    let n3 = 0;
    let d = 0;
    for (; d < lim; d += 4) {
      const a0 = samples[ox + d];
      const a1 = samples[ox + d + 1];
      const a2 = samples[ox + d + 2];
      const a3 = samples[ox + d + 3];
      n0 += a0 * a0;
      n1 += a1 * a1;
      n2 += a2 * a2;
      n3 += a3 * a3;
    }
    let ns = (n0 + n1) + (n2 + n3);
    for (; d < dim; d++) {
      const a = samples[ox + d];
      ns += a * a;
    }
    sampleNorms[i] = ns;
  }
  const first = Math.min(m - 1, Math.floor(rand() * m));
  const firstBase = first * dim;
  for (let d = 0; d < dim; d++) codebook[d] = samples[firstBase + d];
  const firstNorm = sampleNorms[first];
  for (let i = 0; i < m; i++) {
    const ox = i * dim;
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let d = 0;
    for (; d < lim; d += 4) {
      s0 += samples[ox + d] * codebook[d];
      s1 += samples[ox + d + 1] * codebook[d + 1];
      s2 += samples[ox + d + 2] * codebook[d + 2];
      s3 += samples[ox + d + 3] * codebook[d + 3];
    }
    let dot = (s0 + s1) + (s2 + s3);
    for (; d < dim; d++) dot += samples[ox + d] * codebook[d];
    const dist = sampleNorms[i] + firstNorm - 2 * dot;
    d2[i] = dist > 0 ? dist : 0;
  }

  for (let w = 1; w < words; w++) {
    let total = 0;
    for (let i = 0; i < m; i++) total += d2[i];
    let pick = m - 1;
    if (total > 0) {
      let r = rand() * total;
      for (let i = 0; i < m; i++) {
        r -= d2[i];
        if (r <= 0) {
          pick = i;
          break;
        }
      }
    } else {
      pick = Math.min(m - 1, Math.floor(rand() * m));
    }
    const pickBase = pick * dim;
    const wBase = w * dim;
    for (let d = 0; d < dim; d++) codebook[wBase + d] = samples[pickBase + d];
    const wNorm = sampleNorms[pick];
    for (let i = 0; i < m; i++) {
      const ox = i * dim;
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      let s3 = 0;
      let d = 0;
      for (; d < lim; d += 4) {
        s0 += samples[ox + d] * codebook[wBase + d];
        s1 += samples[ox + d + 1] * codebook[wBase + d + 1];
        s2 += samples[ox + d + 2] * codebook[wBase + d + 2];
        s3 += samples[ox + d + 3] * codebook[wBase + d + 3];
      }
      let dot = (s0 + s1) + (s2 + s3);
      for (; d < dim; d++) dot += samples[ox + d] * codebook[wBase + d];
      const raw = sampleNorms[i] + wNorm - 2 * dot;
      const dist = raw > 0 ? raw : 0;
      if (dist < d2[i]) d2[i] = dist;
    }
  }
  return { codebook, words, sampleCount: m };
}

/**
 * Single Lloyd assignment + accumulation pass over a slice of sample descriptors.
 */
export function kmeansLloydSlice(
  samples: Float32Array | Uint8Array,
  dim: number,
  codebook: Float32Array,
  words: number,
  assign: Int32Array,
): KmeansLloydPartial {
  const m = dim > 0 ? Math.floor(samples.length / dim) : 0;
  const norms = computeWordNorms(codebook, words, dim);
  const sums = new Float64Array(words * dim);
  const counts = new Int32Array(words);
  let changed = 0;

  const lim = dim & ~3;
  for (let i = 0; i < m; i++) {
    const ox = i * dim;
    let best = 0;
    let bestD = Infinity;
    for (let w = 0; w < words; w++) {
      const oc = w * dim;
      let d0 = 0;
      let d1 = 0;
      let d2 = 0;
      let d3 = 0;
      let d = 0;
      for (; d < lim; d += 4) {
        d0 += samples[ox + d] * codebook[oc + d];
        d1 += samples[ox + d + 1] * codebook[oc + d + 1];
        d2 += samples[ox + d + 2] * codebook[oc + d + 2];
        d3 += samples[ox + d + 3] * codebook[oc + d + 3];
      }
      let dot = (d0 + d1) + (d2 + d3);
      for (; d < dim; d++) dot += samples[ox + d] * codebook[oc + d];
      const v = norms[w] - 2 * dot;
      if (v < bestD) {
        bestD = v;
        best = w;
      }
    }
    if (best !== assign[i]) {
      assign[i] = best;
      changed++;
    }
    counts[best]++;
    const ow = best * dim;
    for (let d = 0; d < dim; d++) sums[ow + d] += samples[ox + d];
  }
  return { sums, counts, changed };
}

/**
 * Find the sample in this slice farthest from its assigned centroid (for exact empty-word recovery).
 */
export function kmeansFarthestInSlice(
  samples: Float32Array | Uint8Array,
  dim: number,
  codebook: Float32Array,
  assign: Int32Array,
): { row: Float32Array; dist: number } {
  const m = dim > 0 ? Math.floor(samples.length / dim) : 0;
  let far = 0;
  let farD = -1;
  for (let i = 0; i < m; i++) {
    const d = rowDist2(samples, i, codebook, assign[i], dim);
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const row = new Float32Array(dim);
  if (m > 0) {
    const base = far * dim;
    for (let d = 0; d < dim; d++) row[d] = samples[base + d];
  }
  return { row, dist: farD };
}

/**
 * Deterministically reduce Lloyd slice partials in worker-index order `0..P-1` and
 * update all non-empty centroids in `codebook`. Returns indices of any empty words.
 */
export function reduceKmeansLloydPartials(
  partials: readonly KmeansLloydPartial[],
  words: number,
  dim: number,
  codebook: Float32Array,
): { changed: number; emptyWords: number[] } {
  const totalLen = words * dim;
  const sums = new Float64Array(totalLen);
  const counts = new Int32Array(words);
  let changed = 0;

  for (let p = 0; p < partials.length; p++) {
    const part = partials[p];
    changed += part.changed;
    for (let w = 0; w < words; w++) counts[w] += part.counts[w];
    for (let k = 0; k < totalLen; k++) sums[k] += part.sums[k];
  }

  const emptyWords: number[] = [];
  if (changed === 0) return { changed: 0, emptyWords };

  for (let w = 0; w < words; w++) {
    if (counts[w] > 0) {
      const ow = w * dim;
      const c = counts[w];
      for (let d = 0; d < dim; d++) codebook[ow + d] = sums[ow + d] / c;
    } else {
      emptyWords.push(w);
    }
  }
  return { changed, emptyWords };
}

/**
 * Unscale a codebook trained directly on `Uint8Array` (0..255 = float * 512) back to float32 space.
 */
export function unscaleCodebookU8(codebook: Float32Array): Float32Array {
  const inv = 1 / SIFT_U8_SCALE;
  for (let k = 0; k < codebook.length; k++) codebook[k] *= inv;
  return codebook;
}

export interface CachedVladCodebook {
  readonly id: number;
  readonly codebook: Float32Array;
  readonly dim: number;
  readonly words: number;
  readonly cbScaled: Float32Array;
  readonly norms: Float64Array;
}

/**
 * Precompute the 512x-scaled codebook and squared word norms used by `vladEncodeU8`.
 */
export function prepareVladCodebookU8(
  codebook: Float32Array,
  dim: number,
  words: number,
  id = -1,
): CachedVladCodebook {
  const cbLen = words * dim;
  const cbScaled = new Float32Array(cbLen);
  for (let k = 0; k < cbLen; k++) cbScaled[k] = codebook[k] * SIFT_U8_SCALE;

  const norms = new Float64Array(words);
  for (let w = 0; w < words; w++) {
    const ow = w * dim;
    let s = 0;
    for (let d = 0; d < dim; d++) {
      const c = cbScaled[ow + d];
      s += c * c;
    }
    norms[w] = s;
  }

  return { id, codebook, dim, words, cbScaled, norms };
}

/**
 * VLAD encoding directly over packed uint8 RootSIFT descriptors (skipping the ~5 MB
 * float32 widening copy) with stride subsampling above VLAD_MAX_DESCRIPTORS rows.
 * Scaling the codebook by 512 preserves nearest-word assignment and cancels out in
 * per-word L2 intra-normalization.
 */
export function vladEncodeU8(
  desc: Uint8Array,
  dim: number,
  codebook: Float32Array,
  words: number,
  prepared?: CachedVladCodebook | null,
): Float32Array {
  const totalRows = dim > 0 ? Math.floor(desc.length / dim) : 0;
  const outLen = words * dim;
  if (totalRows === 0 || words === 0 || dim <= 0) return new Float32Array(outLen);

  const cb =
    prepared && prepared.dim === dim && prepared.words === words
      ? prepared
      : prepareVladCodebookU8(codebook, dim, words);
  const { cbScaled, norms } = cb;

  const acc = new Float64Array(outLen);
  const useRows = Math.min(totalRows, VLAD_MAX_DESCRIPTORS);
  const step = totalRows / useRows;
  const lim = dim & ~3;
  for (let s = 0; s < useRows; s++) {
    const i = useRows === totalRows ? s : Math.min(totalRows - 1, Math.floor(s * step));
    const od = i * dim;
    let best = 0;
    let bestD = Infinity;
    for (let w = 0; w < words; w++) {
      const oc = w * dim;
      let d0 = 0;
      let d1 = 0;
      let d2 = 0;
      let d3 = 0;
      let d = 0;
      for (; d < lim; d += 4) {
        d0 += desc[od + d] * cbScaled[oc + d];
        d1 += desc[od + d + 1] * cbScaled[oc + d + 1];
        d2 += desc[od + d + 2] * cbScaled[oc + d + 2];
        d3 += desc[od + d + 3] * cbScaled[oc + d + 3];
      }
      let dot = (d0 + d1) + (d2 + d3);
      for (; d < dim; d++) dot += desc[od + d] * cbScaled[oc + d];
      const v = norms[w] - 2 * dot;
      if (v < bestD) {
        bestD = v;
        best = w;
      }
    }
    const ow = best * dim;
    for (let d = 0; d < dim; d++) acc[ow + d] += desc[od + d] - cbScaled[ow + d];
  }

  const out = new Float32Array(outLen);
  let total = 0;
  for (let w = 0; w < words; w++) {
    const ow = w * dim;
    let s = 0;
    for (let d = 0; d < dim; d++) s += acc[ow + d] * acc[ow + d];
    if (!(s > 0)) continue;
    const inv = 1 / Math.sqrt(s);
    for (let d = 0; d < dim; d++) {
      const v = acc[ow + d] * inv;
      const r = Math.sign(v) * Math.sqrt(Math.abs(v));
      out[ow + d] = r;
      total += r * r;
    }
  }
  if (total > 0) {
    const inv = 1 / Math.sqrt(total);
    for (let j = 0; j < outLen; j++) out[j] *= inv;
  }
  return out;
}

/**
 * Symmetric exact top-K cosine/dot-product similarity search over row-major vectors.
 * Evaluates only the upper triangle (`i < j`) and inserts each score into both row `i`
 * and row `j` in strictly increasing neighbor-index order, cutting dot products in half
 * while preserving exact tie-breaking and score parity with `websfm-core`'s `topKSimilar`.
 */
export function topKSimilarSymmetric(
  vectors: Float32Array,
  count: number,
  dim: number,
  topK: number,
): { index: Int32Array; score: Float32Array; k: number } {
  const k = Math.max(0, Math.floor(topK));
  const n = dim > 0 ? Math.min(Math.max(0, Math.floor(count)), Math.floor(vectors.length / dim)) : 0;
  if (n === 0 || k === 0) {
    return { index: new Int32Array(0), score: new Float32Array(0), k };
  }

  const total = n * k;
  const index = new Int32Array(total).fill(-1);
  const score = new Float32Array(total).fill(NaN);
  if (n === 1) {
    return { index, score, k };
  }

  const bestI = new Int32Array(total);
  const bestS = new Float64Array(total);
  const have = new Int32Array(n);

  const insert = (row: number, other: number, s: number): void => {
    const h = have[row];
    const base = row * k;
    if (h === k && !(s > bestS[base + k - 1])) return;
    let p = h < k ? h : k - 1;
    if (h < k) have[row] = h + 1;
    while (p > 0 && bestS[base + p - 1] < s) {
      bestS[base + p] = bestS[base + p - 1];
      bestI[base + p] = bestI[base + p - 1];
      p--;
    }
    bestS[base + p] = s;
    bestI[base + p] = other;
  };

  const lim = dim & ~3;
  for (let i = 0; i < n; i++) {
    const oi = i * dim;
    for (let j = i + 1; j < n; j++) {
      const oj = j * dim;
      let d0 = 0;
      let d1 = 0;
      let d2 = 0;
      let d3 = 0;
      let d = 0;
      for (; d < lim; d += 4) {
        d0 += vectors[oi + d] * vectors[oj + d];
        d1 += vectors[oi + d + 1] * vectors[oj + d + 1];
        d2 += vectors[oi + d + 2] * vectors[oj + d + 2];
        d3 += vectors[oi + d + 3] * vectors[oj + d + 3];
      }
      let s = (d0 + d1) + (d2 + d3);
      for (; d < dim; d++) s += vectors[oi + d] * vectors[oj + d];
      insert(i, j, s);
      insert(j, i, s);
    }
  }

  for (let r = 0; r < n; r++) {
    const base = r * k;
    const h = have[r];
    for (let q = 0; q < h; q++) {
      index[base + q] = bestI[base + q];
      score[base + q] = bestS[base + q];
    }
  }

  return { index, score, k };
}
