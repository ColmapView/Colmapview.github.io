import verifyWgsl from './gpuVerify.wgsl?raw';
import { computeInlierSpread } from './workerUtils';

export const DEFAULT_HYP_PER_PAIR = 256;
export const DEFAULT_RANSAC_THRESH_PX = 4.0;
export const DEFAULT_PROSAC_SEED = 0x51a7c0de;
export const DEFAULT_LO_RANSAC_ITERS = 2;
export const MIN_GPU_VERIFY_POINTS = 16;

const PAIR_META_BYTES = 32;
const PAIR_META_WORDS = 8;
const PARAMS_BYTES = 16;
const HYP_VEC4S = 3;
const HYP_FLOATS = HYP_VEC4S * 4;
const BEST_OUT_BYTES = 16;
const SCORE_BYTES = 8;
const EPS_DENOM = 1e-18;
const INVALID_E2 = 1e30;

export interface GpuVerifyPairInput {
  readonly ptsA: Float32Array;
  readonly ptsB: Float32Array;
  readonly count?: number;
  readonly order?: Uint32Array | null;
  readonly ransacThreshPx?: number;
  readonly hypCount?: number;
  readonly seed?: number;
  readonly loRansacIters?: number;
}

export interface InlierSpread {
  readonly count: number;
  readonly uniqueA: number;
  readonly uniqueB: number;
  readonly extentA: number;
  readonly extentB: number;
}

export interface GpuVerifyPairResult {
  readonly F: readonly (readonly number[])[];
  readonly inlierMask: Float32Array;
  readonly inlierCount: number;
  readonly hInlierCount: number | null;
  readonly spread: InlierSpread;
  readonly truncCost: number;
}

export interface ProsacHypothesesResult {
  /** Packed 3 `vec4<f32>` per hypothesis (rows r0.xyz, r1.xyz, r2.xyz in pixel coords, ||F||_F = 1). */
  readonly hyps: Float32Array;
  /** Number of valid non-degenerate hypotheses generated. */
  readonly count: number;
}

export interface ProsacHypothesisOptions {
  readonly hypCount?: number;
  readonly seed?: number;
}

export interface BestHypothesisScore {
  readonly hypIdx: number;
  readonly inlierCount: number;
  readonly truncCost: number;
}

export interface LoRansacPolishResult {
  readonly F: readonly (readonly number[])[];
  readonly fFlat: Float64Array;
  readonly inlierMask: Float32Array;
  readonly inlierCount: number;
  readonly truncCost: number;
  readonly spread: InlierSpread;
}

export interface GpuVerifier {
  verifyBatch(pairs: readonly GpuVerifyPairInput[]): Promise<(GpuVerifyPairResult | null)[]>;
  dispose(): void;
}

interface HartleyTransform {
  readonly s: number;
  readonly tx: number;
  readonly ty: number;
  readonly coords: Float64Array;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hartleyNormalizeAll(
  pts: Float32Array,
  count: number,
  outCoords?: Float64Array,
): HartleyTransform | null {
  if (count < 8 || pts.length < count * 2) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < count; i++) {
    const x = pts[i * 2];
    const y = pts[i * 2 + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    mx += x;
    my += y;
  }
  mx /= count;
  my /= count;

  let meanDist = 0;
  for (let i = 0; i < count; i++) {
    const dx = pts[i * 2] - mx;
    const dy = pts[i * 2 + 1] - my;
    meanDist += Math.hypot(dx, dy);
  }
  meanDist /= count;
  if (!Number.isFinite(meanDist) || meanDist < 1e-12) return null;

  const s = Math.SQRT2 / meanDist;
  const coords = outCoords ?? new Float64Array(count * 2);
  for (let i = 0; i < count; i++) {
    coords[i * 2] = (pts[i * 2] - mx) * s;
    coords[i * 2 + 1] = (pts[i * 2 + 1] - my) * s;
  }
  return { s, tx: -s * mx, ty: -s * my, coords };
}

function hartleyNormalizeSubset(
  pts: Float32Array,
  indices: Int32Array,
  subCount: number,
  outCoords: Float64Array,
): HartleyTransform | null {
  if (subCount < 8) return null;
  let mx = 0;
  let my = 0;
  for (let k = 0; k < subCount; k++) {
    const i = indices[k];
    const x = pts[i * 2];
    const y = pts[i * 2 + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    mx += x;
    my += y;
  }
  mx /= subCount;
  my /= subCount;

  let meanDist = 0;
  for (let k = 0; k < subCount; k++) {
    const i = indices[k];
    meanDist += Math.hypot(pts[i * 2] - mx, pts[i * 2 + 1] - my);
  }
  meanDist /= subCount;
  if (!Number.isFinite(meanDist) || meanDist < 1e-12) return null;

  const s = Math.SQRT2 / meanDist;
  for (let k = 0; k < subCount; k++) {
    const i = indices[k];
    outCoords[k * 2] = (pts[i * 2] - mx) * s;
    outCoords[k * 2 + 1] = (pts[i * 2 + 1] - my) * s;
  }
  return { s, tx: -s * mx, ty: -s * my, coords: outCoords };
}

/**
 * In-place row insertion into a 9×9 upper-triangular matrix `R` (row-major) via Givens rotations.
 * Preserves `||R x||_2 = ||A x||_2` without squaring the condition number.
 */
function givensInsertRow9(R: Float64Array, row: Float64Array): void {
  for (let col = 0; col < 9; col++) {
    const b = row[col];
    if (b === 0) continue;
    const rBase = col * 9;
    const a = R[rBase + col];
    if (a === 0) {
      R[rBase + col] = b;
      for (let k = col + 1; k < 9; k++) {
        R[rBase + k] = row[k];
        row[k] = 0;
      }
      row[col] = 0;
      return;
    }
    const r = Math.hypot(a, b);
    const c = a / r;
    const s = b / r;
    R[rBase + col] = r;
    row[col] = 0;
    for (let k = col + 1; k < 9; k++) {
      const rk = R[rBase + k];
      const wk = row[k];
      R[rBase + k] = c * rk + s * wk;
      row[k] = -s * rk + c * wk;
    }
  }
}

/**
 * One-sided Jacobi SVD on an `m × n` column-orthogonalization working matrix `B` (row-major).
 * On exit, `B = A * V` has mutually orthogonal columns of length `sigma_k`, and `V` (`n × n`,
 * row-major) holds the right singular vectors in its columns.
 */
function oneSidedJacobiSvd(
  B: Float64Array,
  V: Float64Array,
  m: number,
  n: number,
  maxSweeps = 30,
): void {
  V.fill(0);
  for (let i = 0; i < n; i++) V[i * n + i] = 1;

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let converged = true;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        let alpha = 0;
        let beta = 0;
        let gamma = 0;
        for (let i = 0; i < m; i++) {
          const base = i * n;
          const bp = B[base + p];
          const bq = B[base + q];
          alpha += bp * bp;
          beta += bq * bq;
          gamma += bp * bq;
        }
        const denom = Math.sqrt(alpha * beta);
        if (denom === 0 || Math.abs(gamma) <= 1e-14 * denom) continue;

        converged = false;
        const zeta = (beta - alpha) / (2 * gamma);
        const t = (zeta >= 0 ? 1 : -1) / (Math.abs(zeta) + Math.hypot(1, zeta));
        const c = 1 / Math.hypot(1, t);
        const s = c * t;

        for (let i = 0; i < m; i++) {
          const base = i * n;
          const bp = B[base + p];
          const bq = B[base + q];
          B[base + p] = c * bp - s * bq;
          B[base + q] = s * bp + c * bq;
        }
        for (let i = 0; i < n; i++) {
          const base = i * n;
          const vp = V[base + p];
          const vq = V[base + q];
          V[base + p] = c * vp - s * vq;
          V[base + q] = s * vp + c * vq;
        }
      }
    }
    if (converged) break;
  }
}

interface SolverScratch {
  readonly R: Float64Array;
  readonly V9: Float64Array;
  readonly row: Float64Array;
  readonly fNorm: Float64Array;
  readonly B3: Float64Array;
  readonly V3: Float64Array;
}

function createSolverScratch(): SolverScratch {
  return {
    R: new Float64Array(81),
    V9: new Float64Array(81),
    row: new Float64Array(9),
    fNorm: new Float64Array(9),
    B3: new Float64Array(9),
    V3: new Float64Array(9),
  };
}

/**
 * Enforce rank-2 on normalized `F_norm` (`B3`), un-normalize via `Tb^T * F_rank2 * Ta`,
 * normalize `||F||_F = 1`, and canonicalize sign. Returns `false` if degenerate.
 */
function enforceRank2AndUnnormalize(
  scratch: SolverScratch,
  ta: HartleyTransform,
  tb: HartleyTransform,
  outF: Float64Array,
): boolean {
  const { fNorm, B3, V3 } = scratch;
  let maxAbs = 0;
  for (let i = 0; i < 9; i++) {
    const a = Math.abs(fNorm[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (!Number.isFinite(maxAbs) || maxAbs < 1e-18) return false;
  const invMax = 1 / maxAbs;
  for (let i = 0; i < 9; i++) B3[i] = fNorm[i] * invMax;

  oneSidedJacobiSvd(B3, V3, 3, 3, 24);

  // Column norms squared of B3 = F_norm * V3 are the squared singular values.
  const s2_0 = B3[0] * B3[0] + B3[3] * B3[3] + B3[6] * B3[6];
  const s2_1 = B3[1] * B3[1] + B3[4] * B3[4] + B3[7] * B3[7];
  const s2_2 = B3[2] * B3[2] + B3[5] * B3[5] + B3[8] * B3[8];

  let i0 = 0;
  let i1 = 1;
  let i2 = 2;
  let n0 = s2_0;
  let n1 = s2_1;
  let n2 = s2_2;
  if (n1 > n0) {
    [i0, i1] = [i1, i0];
    [n0, n1] = [n1, n0];
  }
  if (n2 > n1) {
    [i1, i2] = [i2, i1];
    [n1, n2] = [n2, n1];
  }
  if (n1 > n0) {
    [i0, i1] = [i1, i0];
    [n0, n1] = [n1, n0];
  }
  void i2;

  if (n0 < 1e-24 || n1 < 1e-24 * n0) return false;

  // F_rank2 = (B3[:, i0]) * (V3[:, i0])^T + (B3[:, i1]) * (V3[:, i1])^T
  for (let r = 0; r < 3; r++) {
    const b0 = B3[r * 3 + i0];
    const b1 = B3[r * 3 + i1];
    for (let c = 0; c < 3; c++) {
      fNorm[r * 3 + c] = b0 * V3[c * 3 + i0] + b1 * V3[c * 3 + i1];
    }
  }

  // Un-normalize: F = Tb^T * F_rank2 * Ta
  // Ta = [[sa, 0, txa], [0, sa, tya], [0, 0, 1]]
  // Tb^T = [[sb, 0, 0], [0, sb, 0], [txb, tyb, 1]]
  const sa = ta.s;
  const txa = ta.tx;
  const tya = ta.ty;
  const sb = tb.s;
  const txb = tb.tx;
  const tyb = tb.ty;

  // First compute M = F_rank2 * Ta (3×3)
  const m00 = fNorm[0] * sa;
  const m01 = fNorm[1] * sa;
  const m02 = fNorm[0] * txa + fNorm[1] * tya + fNorm[2];

  const m10 = fNorm[3] * sa;
  const m11 = fNorm[4] * sa;
  const m12 = fNorm[3] * txa + fNorm[4] * tya + fNorm[5];

  const m20 = fNorm[6] * sa;
  const m21 = fNorm[7] * sa;
  const m22 = fNorm[6] * txa + fNorm[7] * tya + fNorm[8];

  // Then F = Tb^T * M
  outF[0] = sb * m00;
  outF[1] = sb * m01;
  outF[2] = sb * m02;

  outF[3] = sb * m10;
  outF[4] = sb * m11;
  outF[5] = sb * m12;

  outF[6] = txb * m00 + tyb * m10 + m20;
  outF[7] = txb * m01 + tyb * m11 + m21;
  outF[8] = txb * m02 + tyb * m12 + m22;

  let normSq = 0;
  let pivotVal = 0;
  let pivotAbs = 0;
  for (let i = 0; i < 9; i++) {
    const v = outF[i];
    if (!Number.isFinite(v)) return false;
    normSq += v * v;
    const av = Math.abs(v);
    if (av > pivotAbs) {
      pivotAbs = av;
      pivotVal = v;
    }
  }
  const norm = Math.sqrt(normSq);
  if (!Number.isFinite(norm) || norm < 1e-18) return false;
  const scale = (pivotVal < 0 ? -1 : 1) / norm;
  for (let i = 0; i < 9; i++) outF[i] *= scale;
  return true;
}

/**
 * Extract the smallest right singular vector of `R` (9×9) into `scratch.fNorm`
 * and enforce rank-2 + un-normalize into `outF`.
 */
function solveNullspaceFromR9(
  scratch: SolverScratch,
  ta: HartleyTransform,
  tb: HartleyTransform,
  outF: Float64Array,
): boolean {
  const { R, V9, fNorm } = scratch;
  let maxAbs = 0;
  for (let i = 0; i < 81; i++) {
    const a = Math.abs(R[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (!Number.isFinite(maxAbs) || maxAbs < 1e-18) return false;
  const invMax = 1 / maxAbs;
  for (let i = 0; i < 81; i++) R[i] *= invMax;

  oneSidedJacobiSvd(R, V9, 9, 9, 30);

  let minCol = 0;
  let minNormSq = Infinity;
  for (let col = 0; col < 9; col++) {
    let s2 = 0;
    for (let r = 0; r < 9; r++) {
      const v = R[r * 9 + col];
      s2 += v * v;
    }
    if (s2 < minNormSq) {
      minNormSq = s2;
      minCol = col;
    }
  }

  for (let i = 0; i < 9; i++) {
    fNorm[i] = V9[i * 9 + minCol];
  }
  return enforceRank2AndUnnormalize(scratch, ta, tb, outF);
}

const _geA = new Float64Array(72); // 8×9 working buffer for fast complete-pivoting GE
const _gePerm = new Int32Array(9);
const _geX = new Float64Array(9);

/**
 * Fast 1D right-nullspace of an 8×9 epipolar matrix via complete-pivoting
 * Gaussian elimination (~200 flops vs ~15,000 flops for 9×9 Jacobi SVD).
 * Returns false on rank deficiency or non-finite values so caller falls back to SVD.
 */
function solve8x9NullspaceFast(A: Float64Array, out: Float64Array): boolean {
  for (let i = 0; i < 9; i++) _gePerm[i] = i;
  for (let k = 0; k < 8; k++) {
    let pivR = k;
    let pivC = k;
    let maxAbs = 0;
    for (let r = k; r < 8; r++) {
      const rb = r * 9;
      for (let c = k; c < 9; c++) {
        const v = Math.abs(A[rb + c]);
        if (v > maxAbs) {
          maxAbs = v;
          pivR = r;
          pivC = c;
        }
      }
    }
    if (!(maxAbs > 1e-12) || !Number.isFinite(maxAbs)) return false;
    if (pivR !== k) {
      const b1 = k * 9;
      const b2 = pivR * 9;
      for (let c = k; c < 9; c++) {
        const tmp = A[b1 + c];
        A[b1 + c] = A[b2 + c];
        A[b2 + c] = tmp;
      }
    }
    if (pivC !== k) {
      for (let r = 0; r < 8; r++) {
        const rb = r * 9;
        const tmp = A[rb + k];
        A[rb + k] = A[rb + pivC];
        A[rb + pivC] = tmp;
      }
      const tp = _gePerm[k];
      _gePerm[k] = _gePerm[pivC];
      _gePerm[pivC] = tp;
    }
    const kb = k * 9;
    const piv = A[kb + k];
    for (let r = k + 1; r < 8; r++) {
      const rb = r * 9;
      const f = A[rb + k] / piv;
      if (f === 0) continue;
      A[rb + k] = 0;
      for (let c = k + 1; c < 9; c++) {
        A[rb + c] -= f * A[kb + c];
      }
    }
  }
  _geX[8] = 1;
  for (let r = 7; r >= 0; r--) {
    const rb = r * 9;
    let s = 0;
    for (let c = r + 1; c < 9; c++) s += A[rb + c] * _geX[c];
    const v = -s / A[rb + r];
    if (!Number.isFinite(v)) return false;
    _geX[r] = v;
  }
  let normSq = 0;
  for (let i = 0; i < 9; i++) {
    const v = _geX[i];
    out[_gePerm[i]] = v;
    normSq += v * v;
  }
  if (!(normSq > 0) || !Number.isFinite(normSq)) return false;
  const inv = 1 / Math.sqrt(normSq);
  for (let i = 0; i < 9; i++) out[i] *= inv;
  return true;
}

/**
 * Solve normalized 8-point fundamental matrix from 8 indexed correspondences
 * in pre-normalized coordinates.
 */
function solve8PointFromNormalized(
  normA: HartleyTransform,
  normB: HartleyTransform,
  sample: Int32Array,
  scratch: SolverScratch,
  outF: Float64Array,
): boolean {
  const cA = normA.coords;
  const cB = normB.coords;

  for (let k = 0; k < 8; k++) {
    const idx = sample[k] * 2;
    const ax = cA[idx];
    const ay = cA[idx + 1];
    const bx = cB[idx];
    const by = cB[idx + 1];
    const rb = k * 9;
    _geA[rb + 0] = bx * ax;
    _geA[rb + 1] = bx * ay;
    _geA[rb + 2] = bx;
    _geA[rb + 3] = by * ax;
    _geA[rb + 4] = by * ay;
    _geA[rb + 5] = by;
    _geA[rb + 6] = ax;
    _geA[rb + 7] = ay;
    _geA[rb + 8] = 1;
  }
  if (solve8x9NullspaceFast(_geA, scratch.fNorm)) {
    return enforceRank2AndUnnormalize(scratch, normA, normB, outF);
  }

  const { R, row } = scratch;
  R.fill(0);
  for (let k = 0; k < 8; k++) {
    const idx = sample[k] * 2;
    const ax = cA[idx];
    const ay = cA[idx + 1];
    const bx = cB[idx];
    const by = cB[idx + 1];
    row[0] = bx * ax;
    row[1] = bx * ay;
    row[2] = bx;
    row[3] = by * ax;
    row[4] = by * ay;
    row[5] = by;
    row[6] = ax;
    row[7] = ay;
    row[8] = 1;
    givensInsertRow9(R, row);
  }
  return solveNullspaceFromR9(scratch, normA, normB, outF);
}

/**
 * Generate deterministic PROSAC 8-point fundamental matrix hypotheses in pixel coordinates.
 * Each hypothesis is packed as 3 `vec4<f32>` values (`r0.xyz, r1.xyz, r2.xyz`, `||F||_F = 1`).
 */
export function generateProsacHypotheses(
  ptsA: Float32Array,
  ptsB: Float32Array,
  count: number,
  order?: Uint32Array | null,
  options?: ProsacHypothesisOptions,
): ProsacHypothesesResult {
  const hypTarget = Math.max(0, options?.hypCount ?? DEFAULT_HYP_PER_PAIR);
  if (count < 8 || hypTarget === 0 || ptsA.length < count * 2 || ptsB.length < count * 2) {
    return { hyps: new Float32Array(0), count: 0 };
  }

  const normA = hartleyNormalizeAll(ptsA, count);
  const normB = hartleyNormalizeAll(ptsB, count);
  if (!normA || !normB) {
    return { hyps: new Float32Array(0), count: 0 };
  }

  const hasValidOrder = order != null && order.length >= count;
  const rng = mulberry32(options?.seed ?? DEFAULT_PROSAC_SEED);
  const scratch = createSolverScratch();
  const sample = new Int32Array(8);
  const fOut = new Float64Array(9);
  const hyps = new Float32Array(hypTarget * HYP_FLOATS);

  const prosacIters = Math.max(1, Math.floor(hypTarget * 0.65));
  const maxAttempts = count === 8 ? 1 : hypTarget * 4;
  let valid = 0;

  for (let attempt = 0; attempt < maxAttempts && valid < hypTarget; attempt++) {
    // Strictly expanding progressive pool from top-ranked correspondences to full set
    // (avoiding duplicate copies of {order[0..7]} on early quadratic steps), followed by
    // full-pool RANSAC sampling for resilience against weak ordering.
    const inProsac = hasValidOrder && attempt < prosacIters && count > 8;
    const prog = attempt / prosacIters;
    const pool = inProsac
      ? Math.min(count, 8 + Math.max(attempt, Math.floor((count - 8) * prog * prog)))
      : count;

    let filled = 0;
    if (inProsac && pool < count) {
      const forced = order[pool - 1];
      if (forced < count) {
        sample[0] = forced;
        filled = 1;
      }
    }

    const pickLimit = inProsac && pool < count ? pool - 1 : pool;
    let drawGuard = 0;
    while (filled < 8 && drawGuard < 64) {
      drawGuard++;
      const rank = Math.floor(rng() * pickLimit);
      const idx = hasValidOrder ? order[rank] : rank;
      if (idx >= count) continue;

      let duplicate = false;
      const ax = ptsA[idx * 2];
      const ay = ptsA[idx * 2 + 1];
      const bx = ptsB[idx * 2];
      const by = ptsB[idx * 2 + 1];
      for (let j = 0; j < filled; j++) {
        const prev = sample[j];
        if (prev === idx) {
          duplicate = true;
          break;
        }
        const da = Math.abs(ptsA[prev * 2] - ax) + Math.abs(ptsA[prev * 2 + 1] - ay);
        const db = Math.abs(ptsB[prev * 2] - bx) + Math.abs(ptsB[prev * 2 + 1] - by);
        if (da < 1e-6 || db < 1e-6) {
          duplicate = true;
          break;
        }
      }
      if (duplicate) continue;
      sample[filled++] = idx;
    }

    if (filled < 8) continue;
    if (!solve8PointFromNormalized(normA, normB, sample, scratch, fOut)) continue;

    const base = valid * HYP_FLOATS;
    hyps[base + 0] = fOut[0];
    hyps[base + 1] = fOut[1];
    hyps[base + 2] = fOut[2];
    hyps[base + 3] = 0;
    hyps[base + 4] = fOut[3];
    hyps[base + 5] = fOut[4];
    hyps[base + 6] = fOut[5];
    hyps[base + 7] = 0;
    hyps[base + 8] = fOut[6];
    hyps[base + 9] = fOut[7];
    hyps[base + 10] = fOut[8];
    hyps[base + 11] = 0;
    valid++;
  }

  return {
    hyps: valid === hypTarget ? hyps : hyps.subarray(0, valid * HYP_FLOATS),
    count: valid,
  };
}

/**
 * Sampson epipolar error squared in pixel coordinates for a row-major 3×3 `F`.
 */
export function sampsonErrorSq(
  f: ArrayLike<number>,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const fxa0 = f[0] * ax + f[1] * ay + f[2];
  const fxa1 = f[3] * ax + f[4] * ay + f[5];
  const fxa2 = f[6] * ax + f[7] * ay + f[8];

  const ftxb0 = f[0] * bx + f[3] * by + f[6];
  const ftxb1 = f[1] * bx + f[4] * by + f[7];

  const num = bx * fxa0 + by * fxa1 + fxa2;
  const denom = fxa0 * fxa0 + fxa1 * fxa1 + ftxb0 * ftxb0 + ftxb1 * ftxb1;
  if (!(denom > EPS_DENOM)) return INVALID_E2;
  return (num * num) / denom;
}

function isBetter(
  inliersA: number,
  truncA: number,
  inliersB: number,
  truncB: number,
): boolean {
  return inliersA > inliersB || (inliersA === inliersB && truncA < truncB);
}

/**
 * Pure CPU reference scorer matching `scoreFundamentalBatch` + `pickBestHypothesis`.
 */
export function scoreFundamentalBatchCpu(
  ptsA: Float32Array,
  ptsB: Float32Array,
  count: number,
  hyps: Float32Array,
  hypCount: number,
  threshSq: number,
): BestHypothesisScore | null {
  if (count <= 0 || hypCount <= 0) return null;
  let bestHyp = 0;
  let bestInliers = 0;
  let bestTrunc = Number.POSITIVE_INFINITY;
  const f = new Float64Array(9);

  for (let h = 0; h < hypCount; h++) {
    const base = h * HYP_FLOATS;
    f[0] = hyps[base + 0];
    f[1] = hyps[base + 1];
    f[2] = hyps[base + 2];
    f[3] = hyps[base + 4];
    f[4] = hyps[base + 5];
    f[5] = hyps[base + 6];
    f[6] = hyps[base + 8];
    f[7] = hyps[base + 9];
    f[8] = hyps[base + 10];

    let inliers = 0;
    let trunc = 0;
    for (let i = 0; i < count; i++) {
      const e2 = sampsonErrorSq(
        f,
        ptsA[i * 2],
        ptsA[i * 2 + 1],
        ptsB[i * 2],
        ptsB[i * 2 + 1],
      );
      if (e2 <= threshSq) {
        inliers++;
        trunc += e2;
      } else {
        trunc += threshSq;
      }
    }

    if (isBetter(inliers, trunc, bestInliers, bestTrunc)) {
      bestHyp = h;
      bestInliers = inliers;
      bestTrunc = trunc;
    }
  }

  return { hypIdx: bestHyp, inlierCount: bestInliers, truncCost: bestTrunc };
}

interface PolishScratch {
  cap: number;
  e2A: Float64Array;
  denomA: Float64Array;
  e2B: Float64Array;
  denomB: Float64Array;
  inlierIndices: Int32Array;
  inlierWeights: Float64Array;
  subNormA: Float64Array;
  subNormB: Float64Array;
  bestF: Float64Array;
  candidateF: Float64Array;
  solver: SolverScratch;
}

const _polishScratch: PolishScratch = {
  cap: 0,
  e2A: new Float64Array(0),
  denomA: new Float64Array(0),
  e2B: new Float64Array(0),
  denomB: new Float64Array(0),
  inlierIndices: new Int32Array(0),
  inlierWeights: new Float64Array(0),
  subNormA: new Float64Array(0),
  subNormB: new Float64Array(0),
  bestF: new Float64Array(9),
  candidateF: new Float64Array(9),
  solver: createSolverScratch(),
};

function ensurePolishScratch(count: number): PolishScratch {
  if (_polishScratch.cap < count) {
    const cap = Math.max(count, Math.ceil(_polishScratch.cap * 1.5), 256);
    _polishScratch.cap = cap;
    _polishScratch.e2A = new Float64Array(cap);
    _polishScratch.denomA = new Float64Array(cap);
    _polishScratch.e2B = new Float64Array(cap);
    _polishScratch.denomB = new Float64Array(cap);
    _polishScratch.inlierIndices = new Int32Array(cap);
    _polishScratch.inlierWeights = new Float64Array(cap);
    _polishScratch.subNormA = new Float64Array(cap * 2);
    _polishScratch.subNormB = new Float64Array(cap * 2);
  }
  return _polishScratch;
}

function evaluateModelCached(
  f: Float64Array,
  ptsA: Float32Array,
  ptsB: Float32Array,
  count: number,
  threshSq: number,
  e2Out: Float64Array,
  denomOut: Float64Array,
): { inlierCount: number; truncCost: number } {
  const f0 = f[0], f1 = f[1], f2 = f[2];
  const f3 = f[3], f4 = f[4], f5 = f[5];
  const f6 = f[6], f7 = f[7], f8 = f[8];
  let inlierCount = 0;
  let truncCost = 0;
  for (let i = 0; i < count; i++) {
    const ax = ptsA[i * 2];
    const ay = ptsA[i * 2 + 1];
    const bx = ptsB[i * 2];
    const by = ptsB[i * 2 + 1];
    const fxa0 = f0 * ax + f1 * ay + f2;
    const fxa1 = f3 * ax + f4 * ay + f5;
    const fxa2 = f6 * ax + f7 * ay + f8;
    const ftxb0 = f0 * bx + f3 * by + f6;
    const ftxb1 = f1 * bx + f4 * by + f7;
    const denom = fxa0 * fxa0 + fxa1 * fxa1 + ftxb0 * ftxb0 + ftxb1 * ftxb1;
    denomOut[i] = denom;
    if (!(denom > EPS_DENOM)) {
      e2Out[i] = INVALID_E2;
      truncCost += threshSq;
      continue;
    }
    const num = bx * fxa0 + by * fxa1 + fxa2;
    const e2 = (num * num) / denom;
    e2Out[i] = e2;
    if (e2 <= threshSq) {
      inlierCount++;
      truncCost += e2;
    } else {
      truncCost += threshSq;
    }
  }
  return { inlierCount, truncCost };
}

function toMatrix3x3(f: Float64Array): readonly (readonly number[])[] {
  return [
    [f[0], f[1], f[2]],
    [f[3], f[4], f[5]],
    [f[6], f[7], f[8]],
  ];
}

/**
 * 2-iteration LO-RANSAC weighted 8-point fundamental matrix polish in `Float64Array`
 * using Sampson-normalized Tukey biweight IRLS on the winning inlier set.
 * Caches per-correspondence `e2` / `denom` across iterations (6 -> 3 passes, zero temp allocs).
 */
export function polishFundamentalLoRansac(
  ptsA: Float32Array,
  ptsB: Float32Array,
  count: number,
  initialF: ArrayLike<number>,
  threshSq: number,
  iterations = DEFAULT_LO_RANSAC_ITERS,
): LoRansacPolishResult | null {
  if (count < 8 || ptsA.length < count * 2 || ptsB.length < count * 2 || initialF.length < 9) {
    return null;
  }

  const ps = ensurePolishScratch(count);
  let bestF = ps.bestF;
  let candidateF = ps.candidateF;
  for (let i = 0; i < 9; i++) {
    const v = initialF[i];
    if (!Number.isFinite(v)) return null;
    bestF[i] = v;
  }

  let bestE2 = ps.e2A;
  let bestDenom = ps.denomA;
  let candE2 = ps.e2B;
  let candDenom = ps.denomB;

  let bestEval = evaluateModelCached(bestF, ptsA, ptsB, count, threshSq, bestE2, bestDenom);
  if (bestEval.inlierCount < 8) return null;

  const { solver: scratch, inlierIndices, inlierWeights, subNormA, subNormB } = ps;
  const invThreshSq = 1 / threshSq;

  for (let iter = 0; iter < iterations; iter++) {
    let subCount = 0;
    for (let i = 0; i < count; i++) {
      const denom = bestDenom[i];
      if (!(denom > EPS_DENOM)) continue;
      const e2 = bestE2[i];
      if (e2 <= threshSq) {
        const t = 1 - e2 * invThreshSq;
        if (t <= 1e-4) continue;
        inlierIndices[subCount] = i;
        // Sampson-normalized Tukey biweight row weight (sqrt(w) = 1 - e2/threshSq):
        // minimizes geometric Sampson error while neutralizing high-leverage boundary outliers.
        inlierWeights[subCount] = t / Math.sqrt(denom);
        subCount++;
      }
    }
    if (subCount < 8) break;

    const ta = hartleyNormalizeSubset(ptsA, inlierIndices, subCount, subNormA);
    const tb = hartleyNormalizeSubset(ptsB, inlierIndices, subCount, subNormB);
    if (!ta || !tb) break;

    const { R, row } = scratch;
    R.fill(0);
    for (let k = 0; k < subCount; k++) {
      const w = inlierWeights[k];
      const ax = subNormA[k * 2];
      const ay = subNormA[k * 2 + 1];
      const bx = subNormB[k * 2];
      const by = subNormB[k * 2 + 1];
      row[0] = w * bx * ax;
      row[1] = w * bx * ay;
      row[2] = w * bx;
      row[3] = w * by * ax;
      row[4] = w * by * ay;
      row[5] = w * by;
      row[6] = w * ax;
      row[7] = w * ay;
      row[8] = w;
      givensInsertRow9(R, row);
    }

    if (!solveNullspaceFromR9(scratch, ta, tb, candidateF)) break;
    const candEval = evaluateModelCached(candidateF, ptsA, ptsB, count, threshSq, candE2, candDenom);
    if (
      isBetter(
        candEval.inlierCount,
        candEval.truncCost,
        bestEval.inlierCount,
        bestEval.truncCost,
      )
    ) {
      const tmpF = bestF; bestF = candidateF; candidateF = tmpF;
      const tmpE2 = bestE2; bestE2 = candE2; candE2 = tmpE2;
      const tmpD = bestDenom; bestDenom = candDenom; candDenom = tmpD;
      bestEval = candEval;
    } else {
      break;
    }
  }

  const inlierMask = new Float32Array(count);
  let finalCount = 0;
  for (let i = 0; i < count; i++) {
    if (bestE2[i] <= threshSq) {
      inlierMask[i] = 1;
      finalCount++;
    }
  }
  if (finalCount < 8) return null;

  const spread = computeInlierSpread(
    ptsA.subarray(0, count * 2),
    ptsB.subarray(0, count * 2),
    inlierMask,
  );
  const fFlat = bestF.slice();
  return {
    F: toMatrix3x3(fFlat),
    fFlat,
    inlierMask,
    inlierCount: finalCount,
    truncCost: bestEval.truncCost,
    spread,
  };
}

function nextCapacity(current: number, needed: number, minBytes: number): number {
  if (current >= needed) return current;
  let cap = Math.max(current, minBytes);
  while (cap < needed) cap = Math.ceil(cap * 1.5);
  // Align up to 16 bytes for uniform/storage safety.
  return (cap + 15) & ~15;
}

/**
 * Create a reusable WebGPU batched PROSAC F-RANSAC verifier bound to `device`.
 * Caller owns `device` and must call `dispose()` when done to release GPU buffers.
 */
export function createGpuVerifier(device: GPUDevice): GpuVerifier {
  const shaderModule = device.createShaderModule({
    label: 'PROSAC F-RANSAC verify',
    code: verifyWgsl,
  });

  const scoreBgl = device.createBindGroupLayout({
    label: 'gpuVerify.scoreBgl',
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
    ],
  });

  const emptyBgl = device.createBindGroupLayout({
    label: 'gpuVerify.emptyBgl',
    entries: [],
  });

  const pickBgl = device.createBindGroupLayout({
    label: 'gpuVerify.pickBgl',
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
    ],
  });

  const scorePipeline = device.createComputePipeline({
    label: 'gpuVerify.scoreFundamentalBatch',
    layout: device.createPipelineLayout({ bindGroupLayouts: [scoreBgl] }),
    compute: { module: shaderModule, entryPoint: 'scoreFundamentalBatch' },
  });

  const pickPipeline = device.createComputePipeline({
    label: 'gpuVerify.pickBestHypothesis',
    layout: device.createPipelineLayout({ bindGroupLayouts: [emptyBgl, pickBgl] }),
    compute: { module: shaderModule, entryPoint: 'pickBestHypothesis' },
  });

  const emptyBg = device.createBindGroup({
    label: 'gpuVerify.emptyBg',
    layout: emptyBgl,
    entries: [],
  });

  const paramsBuf = device.createBuffer({
    label: 'gpuVerify.params',
    size: PARAMS_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  let pairMetaBuf: GPUBuffer | null = null;
  let ptsBuf: GPUBuffer | null = null;
  let hypsBuf: GPUBuffer | null = null;
  let scoresBuf: GPUBuffer | null = null;
  let bestOutBuf: GPUBuffer | null = null;
  let readbackBuf: GPUBuffer | null = null;

  let pairMetaCap = 0;
  let ptsCap = 0;
  let hypsCap = 0;
  let scoresCap = 0;
  let bestOutCap = 0;

  let scoreBg: GPUBindGroup | null = null;
  let pickBg: GPUBindGroup | null = null;
  let disposed = false;
  let batchChain: Promise<void> = Promise.resolve();

  const destroyAllBuffers = (): void => {
    paramsBuf.destroy();
    pairMetaBuf?.destroy();
    ptsBuf?.destroy();
    hypsBuf?.destroy();
    scoresBuf?.destroy();
    bestOutBuf?.destroy();
    readbackBuf?.destroy();
    pairMetaBuf = null;
    ptsBuf = null;
    hypsBuf = null;
    scoresBuf = null;
    bestOutBuf = null;
    readbackBuf = null;
    scoreBg = null;
    pickBg = null;
  };

  const ensureBuffers = (
    pairMetaBytes: number,
    ptsBytes: number,
    hypsBytes: number,
    scoresBytes: number,
    bestOutBytes: number,
  ): void => {
    let dirty = !scoreBg || !pickBg;

    if (pairMetaBytes > pairMetaCap) {
      pairMetaBuf?.destroy();
      pairMetaCap = nextCapacity(pairMetaCap, pairMetaBytes, 256);
      pairMetaBuf = device.createBuffer({
        label: 'gpuVerify.pairMeta',
        size: pairMetaCap,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      dirty = true;
    }

    if (ptsBytes > ptsCap) {
      ptsBuf?.destroy();
      ptsCap = nextCapacity(ptsCap, ptsBytes, 65536);
      ptsBuf = device.createBuffer({
        label: 'gpuVerify.ptsAB',
        size: ptsCap,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      dirty = true;
    }

    if (hypsBytes > hypsCap) {
      hypsBuf?.destroy();
      hypsCap = nextCapacity(hypsCap, hypsBytes, 98304);
      hypsBuf = device.createBuffer({
        label: 'gpuVerify.hyps',
        size: hypsCap,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      dirty = true;
    }

    if (scoresBytes > scoresCap) {
      scoresBuf?.destroy();
      scoresCap = nextCapacity(scoresCap, scoresBytes, 16384);
      scoresBuf = device.createBuffer({
        label: 'gpuVerify.scores',
        size: scoresCap,
        usage: GPUBufferUsage.STORAGE,
      });
      dirty = true;
    }

    if (bestOutBytes > bestOutCap) {
      bestOutBuf?.destroy();
      readbackBuf?.destroy();
      bestOutCap = nextCapacity(bestOutCap, bestOutBytes, 256);
      bestOutBuf = device.createBuffer({
        label: 'gpuVerify.bestOut',
        size: bestOutCap,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
      });
      readbackBuf = device.createBuffer({
        label: 'gpuVerify.readback',
        size: bestOutCap,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      dirty = true;
    }

    if (dirty && pairMetaBuf && ptsBuf && hypsBuf && scoresBuf && bestOutBuf) {
      scoreBg = device.createBindGroup({
        label: 'gpuVerify.scoreBg',
        layout: scoreBgl,
        entries: [
          { binding: 0, resource: { buffer: paramsBuf } },
          { binding: 1, resource: { buffer: pairMetaBuf } },
          { binding: 2, resource: { buffer: ptsBuf } },
          { binding: 3, resource: { buffer: hypsBuf } },
          { binding: 4, resource: { buffer: scoresBuf } },
        ],
      });
      pickBg = device.createBindGroup({
        label: 'gpuVerify.pickBg',
        layout: pickBgl,
        entries: [
          { binding: 0, resource: { buffer: paramsBuf } },
          { binding: 1, resource: { buffer: pairMetaBuf } },
          { binding: 2, resource: { buffer: scoresBuf } },
          { binding: 3, resource: { buffer: bestOutBuf } },
        ],
      });
    }
  };

  interface EligibleEntry {
    readonly inputIndex: number;
    readonly ptsA: Float32Array;
    readonly ptsB: Float32Array;
    readonly count: number;
    readonly threshSq: number;
    readonly loRansacIters: number;
    readonly hyps: Float32Array;
    readonly hypCount: number;
    readonly ptOffset: number;
    readonly hypOffset: number;
  }

  const runVerifyBatch = async (pairs: readonly GpuVerifyPairInput[]): Promise<(GpuVerifyPairResult | null)[]> => {
      if (disposed) throw new Error('GpuVerifier has been disposed.');
      const results: (GpuVerifyPairResult | null)[] = new Array(pairs.length).fill(null);
      if (pairs.length === 0) return results;

      const eligible: EligibleEntry[] = [];
      let totalPts = 0;
      let totalHyps = 0;
      let maxHyps = 0;

      for (let i = 0; i < pairs.length; i++) {
        const pair = pairs[i];
        const count = pair.count ?? Math.min(pair.ptsA.length >>> 1, pair.ptsB.length >>> 1);
        if (count < MIN_GPU_VERIFY_POINTS) continue;
        if (pair.ptsA.length < count * 2 || pair.ptsB.length < count * 2) continue;

        const threshPx = pair.ransacThreshPx ?? DEFAULT_RANSAC_THRESH_PX;
        const threshSq = threshPx * threshPx;
        const gen = generateProsacHypotheses(pair.ptsA, pair.ptsB, count, pair.order, {
          hypCount: pair.hypCount ?? DEFAULT_HYP_PER_PAIR,
          seed: pair.seed ?? DEFAULT_PROSAC_SEED,
        });
        if (gen.count <= 0) continue;

        eligible.push({
          inputIndex: i,
          ptsA: pair.ptsA,
          ptsB: pair.ptsB,
          count,
          threshSq,
          loRansacIters: pair.loRansacIters ?? DEFAULT_LO_RANSAC_ITERS,
          hyps: gen.hyps,
          hypCount: gen.count,
          ptOffset: totalPts,
          hypOffset: totalHyps,
        });

        totalPts += count;
        totalHyps += gen.count;
        if (gen.count > maxHyps) maxHyps = gen.count;
      }

      if (eligible.length === 0) return results;

      const eligibleCount = eligible.length;
      const paramsData = new Uint32Array([eligibleCount, maxHyps, 0, 0]);
      const pairMetaBufCpu = new ArrayBuffer(eligibleCount * PAIR_META_BYTES);
      const pairMetaU32 = new Uint32Array(pairMetaBufCpu);
      const pairMetaF32 = new Float32Array(pairMetaBufCpu);
      const ptsData = new Float32Array(totalPts * 4);
      const hypsData = new Float32Array(totalHyps * HYP_FLOATS);

      for (let slot = 0; slot < eligibleCount; slot++) {
        const e = eligible[slot];
        const mBase = slot * PAIR_META_WORDS;
        pairMetaU32[mBase + 0] = e.ptOffset;
        pairMetaU32[mBase + 1] = e.count;
        pairMetaU32[mBase + 2] = e.hypOffset;
        pairMetaU32[mBase + 3] = e.hypCount;
        pairMetaF32[mBase + 4] = e.threshSq;
        pairMetaF32[mBase + 5] = 0;
        pairMetaF32[mBase + 6] = 0;
        pairMetaF32[mBase + 7] = 0;

        let pDst = e.ptOffset * 4;
        const { ptsA, ptsB, count } = e;
        for (let m = 0; m < count; m++) {
          ptsData[pDst++] = ptsA[m * 2];
          ptsData[pDst++] = ptsA[m * 2 + 1];
          ptsData[pDst++] = ptsB[m * 2];
          ptsData[pDst++] = ptsB[m * 2 + 1];
        }

        hypsData.set(e.hyps, e.hypOffset * HYP_FLOATS);
      }

      const bestOutBytes = eligibleCount * BEST_OUT_BYTES;
      ensureBuffers(
        pairMetaBufCpu.byteLength,
        ptsData.byteLength,
        hypsData.byteLength,
        totalHyps * SCORE_BYTES,
        bestOutBytes,
      );

      device.queue.writeBuffer(paramsBuf, 0, paramsData);
      device.queue.writeBuffer(pairMetaBuf!, 0, pairMetaBufCpu);
      device.queue.writeBuffer(ptsBuf!, 0, ptsData);
      device.queue.writeBuffer(hypsBuf!, 0, hypsData);

      const encoder = device.createCommandEncoder({ label: 'gpuVerify.batch' });

      const scorePass = encoder.beginComputePass({ label: 'gpuVerify.scorePass' });
      scorePass.setPipeline(scorePipeline);
      scorePass.setBindGroup(0, scoreBg!);
      scorePass.dispatchWorkgroups(maxHyps, eligibleCount, 1);
      scorePass.end();

      const pickPass = encoder.beginComputePass({ label: 'gpuVerify.pickPass' });
      pickPass.setPipeline(pickPipeline);
      pickPass.setBindGroup(0, emptyBg);
      pickPass.setBindGroup(1, pickBg!);
      pickPass.dispatchWorkgroups(eligibleCount, 1, 1);
      pickPass.end();

      encoder.copyBufferToBuffer(bestOutBuf!, 0, readbackBuf!, 0, bestOutBytes);
      device.queue.submit([encoder.finish()]);

      const activeReadback = readbackBuf!;
      await activeReadback.mapAsync(GPUMapMode.READ, 0, bestOutBytes);
      let bestU32: Uint32Array;
      try {
        bestU32 = new Uint32Array(activeReadback.getMappedRange(0, bestOutBytes).slice(0));
      } finally {
        activeReadback.unmap();
      }

      const winF = new Float64Array(9);
      for (let slot = 0; slot < eligibleCount; slot++) {
        const e = eligible[slot];
        const bestHypIdx = bestU32[slot * 4];
        const bestInliersGpu = bestU32[slot * 4 + 1];
        if (bestInliersGpu < 8 || bestHypIdx >= e.hypCount) continue;

        const hBase = bestHypIdx * HYP_FLOATS;
        winF[0] = e.hyps[hBase + 0];
        winF[1] = e.hyps[hBase + 1];
        winF[2] = e.hyps[hBase + 2];
        winF[3] = e.hyps[hBase + 4];
        winF[4] = e.hyps[hBase + 5];
        winF[5] = e.hyps[hBase + 6];
        winF[6] = e.hyps[hBase + 8];
        winF[7] = e.hyps[hBase + 9];
        winF[8] = e.hyps[hBase + 10];

        const polished = polishFundamentalLoRansac(
          e.ptsA,
          e.ptsB,
          e.count,
          winF,
          e.threshSq,
          e.loRansacIters,
        );
        if (!polished) continue;

        results[e.inputIndex] = {
          F: polished.F,
          inlierMask: polished.inlierMask,
          inlierCount: polished.inlierCount,
          hInlierCount: null,
          spread: polished.spread,
          truncCost: polished.truncCost,
        };
      }

      return results;
  };

  return {
    verifyBatch(pairs: readonly GpuVerifyPairInput[]): Promise<(GpuVerifyPairResult | null)[]> {
      const run = batchChain.then(async () => {
        if (disposed) throw new Error('GpuVerifier has been disposed.');
        return runVerifyBatch(pairs);
      });
      batchChain = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      void batchChain.finally(destroyAllBuffers);
    },
  };
}
