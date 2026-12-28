import { ransacEssential } from 'websfm-core/src/core/sfm/essential.js';
import type {
  GlobalSfmImageInput,
  GlobalSfmPairInput,
  MstInitResult,
  VerifiedPairRelPose,
} from './types';

// ---------------------------------------------------------------------------
// FastMap G0: Focal Search, Essential Decomposition, Loop Pruning, MST Init
// ---------------------------------------------------------------------------

/**
 * Multiply two row-major 3×3 matrices: `out = A * B`.
 */
export function mul3x3(A: ArrayLike<number>, B: ArrayLike<number>, out?: Float64Array): Float64Array {
  const r = out ?? new Float64Array(9);
  const a00 = A[0], a01 = A[1], a02 = A[2];
  const a10 = A[3], a11 = A[4], a12 = A[5];
  const a20 = A[6], a21 = A[7], a22 = A[8];
  const b00 = B[0], b01 = B[1], b02 = B[2];
  const b10 = B[3], b11 = B[4], b12 = B[5];
  const b20 = B[6], b21 = B[7], b22 = B[8];
  r[0] = a00 * b00 + a01 * b10 + a02 * b20;
  r[1] = a00 * b01 + a01 * b11 + a02 * b21;
  r[2] = a00 * b02 + a01 * b12 + a02 * b22;
  r[3] = a10 * b00 + a11 * b10 + a12 * b20;
  r[4] = a10 * b01 + a11 * b11 + a12 * b21;
  r[5] = a10 * b02 + a11 * b12 + a12 * b22;
  r[6] = a20 * b00 + a21 * b10 + a22 * b20;
  r[7] = a20 * b01 + a21 * b11 + a22 * b21;
  r[8] = a20 * b02 + a21 * b12 + a22 * b22;
  return r;
}

/**
 * Compute `out = A^T * B` for row-major 3×3 matrices.
 */
function mul3x3AtB(A: ArrayLike<number>, B: ArrayLike<number>, out: Float64Array): void {
  const a00 = A[0], a01 = A[1], a02 = A[2];
  const a10 = A[3], a11 = A[4], a12 = A[5];
  const a20 = A[6], a21 = A[7], a22 = A[8];
  const b00 = B[0], b01 = B[1], b02 = B[2];
  const b10 = B[3], b11 = B[4], b12 = B[5];
  const b20 = B[6], b21 = B[7], b22 = B[8];
  out[0] = a00 * b00 + a10 * b10 + a20 * b20;
  out[1] = a00 * b01 + a10 * b11 + a20 * b21;
  out[2] = a00 * b02 + a10 * b12 + a20 * b22;
  out[3] = a01 * b00 + a11 * b10 + a21 * b20;
  out[4] = a01 * b01 + a11 * b11 + a21 * b21;
  out[5] = a01 * b02 + a11 * b12 + a21 * b22;
  out[6] = a02 * b00 + a12 * b10 + a22 * b20;
  out[7] = a02 * b01 + a12 * b11 + a22 * b21;
  out[8] = a02 * b02 + a12 * b12 + a22 * b22;
}

/**
 * Compute `out = A * B^T` for row-major 3×3 matrices.
 */
function mul3x3ABt(A: ArrayLike<number>, B: ArrayLike<number>, out: Float64Array): void {
  const a00 = A[0], a01 = A[1], a02 = A[2];
  const a10 = A[3], a11 = A[4], a12 = A[5];
  const a20 = A[6], a21 = A[7], a22 = A[8];
  const b00 = B[0], b01 = B[1], b02 = B[2];
  const b10 = B[3], b11 = B[4], b12 = B[5];
  const b20 = B[6], b21 = B[7], b22 = B[8];
  out[0] = a00 * b00 + a01 * b01 + a02 * b02;
  out[1] = a00 * b10 + a01 * b11 + a02 * b12;
  out[2] = a00 * b20 + a01 * b21 + a02 * b22;
  out[3] = a10 * b00 + a11 * b01 + a12 * b02;
  out[4] = a10 * b10 + a11 * b11 + a12 * b12;
  out[5] = a10 * b20 + a11 * b21 + a12 * b22;
  out[6] = a20 * b00 + a21 * b01 + a22 * b02;
  out[7] = a20 * b10 + a21 * b11 + a22 * b12;
  out[8] = a20 * b20 + a21 * b21 + a22 * b22;
}

function det3x3(M: ArrayLike<number>): number {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

/**
 * Exact 3×3 rotation angle (radians) between two SO(3) matrices.
 */
export function rotationAngleDiffRad(R1: ArrayLike<number>, R2: ArrayLike<number>): number {
  const tr =
    R1[0] * R2[0] + R1[1] * R2[1] + R1[2] * R2[2] +
    R1[3] * R2[3] + R1[4] * R2[4] + R1[5] * R2[5] +
    R1[6] * R2[6] + R1[7] * R2[7] + R1[8] * R2[8];
  const c = Math.max(-1, Math.min(1, (tr - 1) * 0.5));
  return Math.acos(c);
}

/**
 * Compute `E = K_B^T * F * K_A` for upper-triangular intrinsics `K = [f, 0, cx; 0, f, cy; 0, 0, 1]`.
 */
export function fundamentalToEssential(
  F: ArrayLike<number>,
  fA: number,
  cxA: number,
  cyA: number,
  fB: number,
  cxB: number,
  cyB: number,
  out?: Float64Array,
): Float64Array {
  const E = out ?? new Float64Array(9);
  const f00 = F[0], f01 = F[1], f02 = F[2];
  const f10 = F[3], f11 = F[4], f12 = F[5];
  const f20 = F[6], f21 = F[7], f22 = F[8];

  // T = F * K_A
  const t00 = f00 * fA, t01 = f01 * fA, t02 = f00 * cxA + f01 * cyA + f02;
  const t10 = f10 * fA, t11 = f11 * fA, t12 = f10 * cxA + f11 * cyA + f12;
  const t20 = f20 * fA, t21 = f21 * fA, t22 = f20 * cxA + f21 * cyA + f22;

  // E = K_B^T * T
  E[0] = fB * t00;
  E[1] = fB * t01;
  E[2] = fB * t02;
  E[3] = fB * t10;
  E[4] = fB * t11;
  E[5] = fB * t12;
  E[6] = cxB * t00 + cyB * t10 + t20;
  E[7] = cxB * t01 + cyB * t11 + t21;
  E[8] = cxB * t02 + cyB * t12 + t22;
  return E;
}

/**
 * Exact 3×3 SVD via symmetric cyclic Jacobi eigendecomposition of `E^T E`.
 * Returns `{ U, S, V }` with `E ≈ U diag(S) V^T`, `S[0] >= S[1] >= S[2] >= 0`,
 * and `det(U) = +1`, `det(V) = +1`.
 */
export function svd3x3(E: ArrayLike<number>): {
  U: Float64Array;
  S: Float64Array;
  V: Float64Array;
} | null {
  // Normalize E by max abs entry to prevent underflow/overflow.
  let scale = 0;
  for (let i = 0; i < 9; i++) {
    const a = Math.abs(E[i]);
    if (a > scale) scale = a;
  }
  if (!(scale > 1e-30) || !Number.isFinite(scale)) return null;
  const invScale = 1.0 / scale;
  const m = new Float64Array(9);
  for (let i = 0; i < 9; i++) m[i] = E[i] * invScale;

  // Symmetric A = m^T * m
  const A = new Float64Array(9);
  mul3x3AtB(m, m, A);
  const V = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  // Cyclic Jacobi on 3×3 symmetric matrix.
  for (let sweep = 0; sweep < 30; sweep++) {
    const off = Math.abs(A[1]) + Math.abs(A[2]) + Math.abs(A[5]);
    if (off <= 1e-15 * (Math.abs(A[0]) + Math.abs(A[4]) + Math.abs(A[8]) + 1e-30)) break;

    for (let pair = 0; pair < 3; pair++) {
      const p = pair === 0 ? 0 : pair === 1 ? 0 : 1;
      const q = pair === 0 ? 1 : pair === 1 ? 2 : 2;
      const apq = A[p * 3 + q];
      if (Math.abs(apq) <= 1e-18) continue;
      const app = A[p * 3 + p];
      const aqq = A[q * 3 + q];
      const tau = (aqq - app) / (2.0 * apq);
      const t =
        tau >= 0
          ? 1.0 / (tau + Math.sqrt(1.0 + tau * tau))
          : -1.0 / (-tau + Math.sqrt(1.0 + tau * tau));
      const c = 1.0 / Math.sqrt(1.0 + t * t);
      const s = t * c;

      A[p * 3 + p] = app - t * apq;
      A[q * 3 + q] = aqq + t * apq;
      A[p * 3 + q] = 0;
      A[q * 3 + p] = 0;

      const r = 3 - p - q;
      const arp = A[r * 3 + p];
      const arq = A[r * 3 + q];
      A[r * 3 + p] = A[p * 3 + r] = c * arp - s * arq;
      A[r * 3 + q] = A[q * 3 + r] = s * arp + c * arq;

      for (let i = 0; i < 3; i++) {
        const vip = V[i * 3 + p];
        const viq = V[i * 3 + q];
        V[i * 3 + p] = c * vip - s * viq;
        V[i * 3 + q] = s * vip + c * viq;
      }
    }
  }

  // Sort eigenvalues/columns descending.
  const order = [0, 1, 2];
  const eigs = [Math.max(0, A[0]), Math.max(0, A[4]), Math.max(0, A[8])];
  order.sort((a, b) => eigs[b] - eigs[a]);

  const S = new Float64Array([
    Math.sqrt(eigs[order[0]]) * scale,
    Math.sqrt(eigs[order[1]]) * scale,
    Math.sqrt(eigs[order[2]]) * scale,
  ]);
  const Vsorted = new Float64Array(9);
  for (let col = 0; col < 3; col++) {
    const src = order[col];
    Vsorted[col] = V[src];
    Vsorted[3 + col] = V[3 + src];
    Vsorted[6 + col] = V[6 + src];
  }

  // Ensure proper right-handed V (det = +1).
  if (det3x3(Vsorted) < 0) {
    Vsorted[2] = -Vsorted[2];
    Vsorted[5] = -Vsorted[5];
    Vsorted[8] = -Vsorted[8];
  }

  // Compute U columns: u_k = normalize(m * v_k), orthogonalized via Gram-Schmidt.
  const U = new Float64Array(9);
  const col0x = m[0] * Vsorted[0] + m[1] * Vsorted[3] + m[2] * Vsorted[6];
  const col0y = m[3] * Vsorted[0] + m[4] * Vsorted[3] + m[5] * Vsorted[6];
  const col0z = m[6] * Vsorted[0] + m[7] * Vsorted[3] + m[8] * Vsorted[6];
  const n0 = Math.hypot(col0x, col0y, col0z);
  if (!(n0 > 1e-12)) return null;
  const u0x = col0x / n0, u0y = col0y / n0, u0z = col0z / n0;

  let u1x = m[0] * Vsorted[1] + m[1] * Vsorted[4] + m[2] * Vsorted[7];
  let u1y = m[3] * Vsorted[1] + m[4] * Vsorted[4] + m[5] * Vsorted[7];
  let u1z = m[6] * Vsorted[1] + m[7] * Vsorted[4] + m[8] * Vsorted[7];
  const proj = u1x * u0x + u1y * u0y + u1z * u0z;
  u1x -= proj * u0x;
  u1y -= proj * u0y;
  u1z -= proj * u0z;
  const n1 = Math.hypot(u1x, u1y, u1z);
  if (!(n1 > 1e-12)) return null;
  u1x /= n1;
  u1y /= n1;
  u1z /= n1;

  // u2 = u0 × u1 guarantees det(U) = +1.
  const u2x = u0y * u1z - u0z * u1y;
  const u2y = u0z * u1x - u0x * u1z;
  const u2z = u0x * u1y - u0y * u1x;

  U[0] = u0x; U[1] = u1x; U[2] = u2x;
  U[3] = u0y; U[4] = u1y; U[5] = u2y;
  U[6] = u0z; U[7] = u1z; U[8] = u2z;

  return { U, S, V: Vsorted };
}

/**
 * Clamp focal length to a physically reasonable range `[0.55 * max(w, h), 3.0 * max(w, h)]`.
 */
export function clampFocalPx(focalPx: number, width: number, height: number): number {
  const maxDim = Math.max(width, height, 1);
  return Math.max(0.55 * maxDim, Math.min(3.0 * maxDim, focalPx));
}

/**
 * FastMap G0a: 1D focal-length interval search minimizing Essential matrix
 * singular-value consistency `|σ1 - σ2| / (σ1 + σ2)` weighted by inlier count.
 * Returns refined global focal scale factor `s in [0.5, 2.0]`.
 */
export function searchGlobalFocalScale(
  images: readonly GlobalSfmImageInput[],
  pairs: readonly GlobalSfmPairInput[],
): number {
  const candidates = pairs
    .filter((p) => p.inlierCount >= 24 && p.F.length === 9)
    .slice()
    .sort((a, b) => b.inlierCount - a.inlierCount)
    .slice(0, 48);

  if (candidates.length === 0) return 1.0;

  const E = new Float64Array(9);
  const evalScale = (s: number): number => {
    let weightedErr = 0;
    let totalW = 0;
    for (let k = 0; k < candidates.length; k++) {
      const p = candidates[k];
      const imgA = images[p.idxA];
      const imgB = images[p.idxB];
      const fA = clampFocalPx(imgA.focalPriorPx * s, imgA.width, imgA.height);
      const fB = clampFocalPx(imgB.focalPriorPx * s, imgB.width, imgB.height);
      fundamentalToEssential(p.F, fA, imgA.cx, imgA.cy, fB, imgB.cx, imgB.cy, E);
      const svd = svd3x3(E);
      if (!svd) continue;
      const s1 = svd.S[0];
      const s2 = svd.S[1];
      const denom = s1 + s2;
      if (!(denom > 1e-18)) continue;
      const err = Math.abs(s1 - s2) / denom;
      weightedErr += p.inlierCount * err;
      totalW += p.inlierCount;
    }
    if (totalW === 0) return 1e9;
    // Tiny prior stabilizes flat/degenerate (pure rotation / planar) scenes.
    const logS = Math.log(s);
    return weightedErr / totalW + 0.0015 * logS * logS;
  };

  // Coarse log-spaced grid on [0.5, 2.0].
  const nGrid = 25;
  const logMin = Math.log(0.5);
  const logMax = Math.log(2.0);
  let bestIdx = 0;
  let bestCost = Infinity;
  const gridS = new Float64Array(nGrid);
  for (let i = 0; i < nGrid; i++) {
    const s = Math.exp(logMin + (logMax - logMin) * (i / (nGrid - 1)));
    gridS[i] = s;
    const cost = evalScale(s);
    if (cost < bestCost) {
      bestCost = cost;
      bestIdx = i;
    }
  }

  // Golden-section refinement on bracketing interval.
  let lo = gridS[Math.max(0, bestIdx - 1)];
  let hi = gridS[Math.min(nGrid - 1, bestIdx + 1)];
  const phi = 0.5 * (Math.sqrt(5) - 1);
  let c = hi - phi * (hi - lo);
  let d = lo + phi * (hi - lo);
  let fc = evalScale(c);
  let fd = evalScale(d);
  for (let it = 0; it < 16; it++) {
    if (fc < fd) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - phi * (hi - lo);
      fc = evalScale(c);
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + phi * (hi - lo);
      fd = evalScale(d);
    }
  }
  return fc < fd ? c : d;
}

/**
 * Fast 2-view midpoint triangulation returning depths `(zA, zB)` and cos(parallax)
 * for camera A at origin `(I, 0)` and camera B at `(R, t)` (world-to-cam: `X_b = R X_a + t`).
 */
function triangulateTwoViewDepths(
  xa: number,
  ya: number,
  xb: number,
  yb: number,
  R: Float64Array,
  t: Float64Array,
): { zA: number; zB: number; cosAngle: number } | null {
  // Ray A in frame A: ra = normalize([xa, ya, 1])
  const lenA = Math.hypot(xa, ya, 1.0);
  const rax = xa / lenA, ray = ya / lenA, raz = 1.0 / lenA;

  // Ray B in frame B -> rotate into frame A: rb_a = R^T * normalize([xb, yb, 1])
  const lenB = Math.hypot(xb, yb, 1.0);
  const rbx = xb / lenB, rby = yb / lenB, rbz = 1.0 / lenB;
  const rbxA = R[0] * rbx + R[3] * rby + R[6] * rbz;
  const rbyA = R[1] * rbx + R[4] * rby + R[7] * rbz;
  const rbzA = R[2] * rbx + R[5] * rby + R[8] * rbz;

  // Camera B center in frame A: cb = -R^T * t
  const cbx = -(R[0] * t[0] + R[3] * t[1] + R[6] * t[2]);
  const cby = -(R[1] * t[0] + R[4] * t[1] + R[7] * t[2]);
  const cbz = -(R[2] * t[0] + R[5] * t[1] + R[8] * t[2]);

  // Solve closest approach: sA * ra ≈ cb + sB * rb_a
  const cosAngle = rax * rbxA + ray * rbyA + raz * rbzA;
  const denom = 1.0 - cosAngle * cosAngle;
  if (!(denom > 1e-10)) return null;

  const rhsA = cbx * rax + cby * ray + cbz * raz;
  const rhsB = cbx * rbxA + cby * rbyA + cbz * rbzA;
  const sA = (rhsA - cosAngle * rhsB) / denom;
  const sB = (cosAngle * rhsA - rhsB) / denom;

  if (!Number.isFinite(sA) || !Number.isFinite(sB)) return null;
  const zA = sA * raz;
  const zB = sB * rbz;
  return { zA, zB, cosAngle };
}

/**
 * FastMap G0b: Decompose Essential matrix `E = K_B^T F K_A` into the 4 `(R, ±t)`
 * candidates and select the winner via cheirality + parallax check on up to 64
 * evenly-spaced inliers.
 */
export function decomposeEssentialAndCheirality(
  E: ArrayLike<number>,
  xyA: Float32Array,
  xyB: Float32Array,
  inliers: Uint32Array,
  fA: number,
  cxA: number,
  cyA: number,
  fB: number,
  cxB: number,
  cyB: number,
): { R: Float64Array; t: Float64Array; cheiralityScore: number; medianDepthOk: boolean } | null {
  const svd = svd3x3(E);
  if (!svd) return null;
  const { U, S, V } = svd;
  if (!(S[0] > 1e-15) || S[1] < 1e-6 * S[0]) return null;

  const W = new Float64Array([0, -1, 0, 1, 0, 0, 0, 0, 1]);
  const Wt = new Float64Array([0, 1, 0, -1, 0, 0, 0, 0, 1]);

  const UW = mul3x3(U, W);
  const UWt = mul3x3(U, Wt);
  const R1 = new Float64Array(9);
  const R2 = new Float64Array(9);
  mul3x3ABt(UW, V, R1);
  mul3x3ABt(UWt, V, R2);

  if (det3x3(R1) < 0) for (let i = 0; i < 9; i++) R1[i] = -R1[i];
  if (det3x3(R2) < 0) for (let i = 0; i < 9; i++) R2[i] = -R2[i];

  const tLen = Math.hypot(U[2], U[5], U[8]);
  if (!(tLen > 1e-12)) return null;
  const t1 = new Float64Array([U[2] / tLen, U[5] / tLen, U[8] / tLen]);
  const t2 = new Float64Array([-t1[0], -t1[1], -t1[2]]);

  const candidates: Array<{ R: Float64Array; t: Float64Array }> = [
    { R: R1, t: t1 },
    { R: R1, t: t2 },
    { R: R2, t: t1 },
    { R: R2, t: t2 },
  ];

  const pairCount = inliers.length >> 1;
  if (pairCount === 0) return null;
  const sampleCount = Math.min(64, pairCount);
  const invFA = 1.0 / fA;
  const invFB = 1.0 / fB;
  const maxCosParallax = Math.cos((0.1 * Math.PI) / 180.0);

  let bestScore = -1;
  let bestIdx = 0;
  let bestMedianOk = false;

  for (let c = 0; c < 4; c++) {
    const { R, t } = candidates[c];
    let posCount = 0;
    let validCount = 0;
    const depthsA: number[] = [];

    for (let s = 0; s < sampleCount; s++) {
      const k = Math.floor((s * pairCount) / sampleCount);
      const ia = inliers[k * 2];
      const ib = inliers[k * 2 + 1];
      const xa = (xyA[ia * 2] - cxA) * invFA;
      const ya = (xyA[ia * 2 + 1] - cyA) * invFA;
      const xb = (xyB[ib * 2] - cxB) * invFB;
      const yb = (xyB[ib * 2 + 1] - cyB) * invFB;
      const res = triangulateTwoViewDepths(xa, ya, xb, yb, R, t);
      if (!res) continue;
      if (Math.abs(res.cosAngle) > maxCosParallax) continue;
      validCount += 1;
      depthsA.push(res.zA);
      if (res.zA > 1e-4 && res.zB > 1e-4 && res.zA < 1e6 && res.zB < 1e6) {
        posCount += 1;
      }
    }

    // Fallback for pure low-parallax pairs: accept any finite depth ordering.
    if (validCount === 0) {
      for (let s = 0; s < sampleCount; s++) {
        const k = Math.floor((s * pairCount) / sampleCount);
        const ia = inliers[k * 2];
        const ib = inliers[k * 2 + 1];
        const xa = (xyA[ia * 2] - cxA) * invFA;
        const ya = (xyA[ia * 2 + 1] - cyA) * invFA;
        const xb = (xyB[ib * 2] - cxB) * invFB;
        const yb = (xyB[ib * 2 + 1] - cyB) * invFB;
        const res = triangulateTwoViewDepths(xa, ya, xb, yb, R, t);
        if (!res) continue;
        validCount += 1;
        depthsA.push(res.zA);
        if (res.zA > 1e-4 && res.zB > 1e-4) posCount += 1;
      }
    }

    const score = validCount > 0 ? posCount / validCount : 0;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = c;
      if (depthsA.length > 0) {
        depthsA.sort((a, b) => a - b);
        bestMedianOk = depthsA[depthsA.length >> 1] > 0;
      } else {
        bestMedianOk = false;
      }
    }
  }

  return {
    R: candidates[bestIdx].R,
    t: candidates[bestIdx].t,
    cheiralityScore: bestScore,
    medianDepthOk: bestMedianOk,
  };
}

type RelRotationEntry = { R: Float64Array; forward: boolean };
type RelRotationAdj = Map<number, Map<number, RelRotationEntry>>;

function buildRelRotationAdj(
  edges: ReadonlyArray<{ idxA: number; idxB: number; R_ab: Float64Array }>,
): RelRotationAdj {
  const edgeMap: RelRotationAdj = new Map();
  const addAdj = (u: number, v: number, R: Float64Array, forward: boolean) => {
    let m = edgeMap.get(u);
    if (!m) {
      m = new Map();
      edgeMap.set(u, m);
    }
    m.set(v, { R, forward });
  };
  for (const e of edges) {
    addAdj(e.idxA, e.idxB, e.R_ab, true);
    addAdj(e.idxB, e.idxA, e.R_ab, false);
  }
  return edgeMap;
}

function readDirectedRelR(entry: RelRotationEntry, out: Float64Array): void {
  if (entry.forward) {
    out.set(entry.R);
  } else {
    const R = entry.R;
    out[0] = R[0]; out[1] = R[3]; out[2] = R[6];
    out[3] = R[1]; out[4] = R[4]; out[5] = R[7];
    out[6] = R[2]; out[7] = R[5]; out[8] = R[8];
  }
}

const _triRbc = new Float64Array(9);
const _triRca = new Float64Array(9);
const _triRloop = new Float64Array(9);
const _triRtmp = new Float64Array(9);
const _triIdentity = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

/**
 * Compute median SO(3) triangle loop-closure error (radians) for `(idxA, idxB, R_ab)`
 * against up to 24 shared neighbors in `edgeMap`. Returns `medianRad = Infinity` when
 * no shared-neighbor triangles exist (`count === 0`).
 */
export function computeMedianTriangleLoopErrRad(
  edgeMap: RelRotationAdj,
  idxA: number,
  idxB: number,
  R_ab: Float64Array,
  maxTriangles = 24,
): { count: number; medianRad: number } {
  const nA = edgeMap.get(idxA);
  const nB = edgeMap.get(idxB);
  if (!nA || !nB) {
    return { count: 0, medianRad: Infinity };
  }
  const smaller = nA.size < nB.size ? nA : nB;
  const other = nA.size < nB.size ? nB : nA;
  const errs: number[] = [];
  for (const c of smaller.keys()) {
    if (c === idxA || c === idxB || !other.has(c)) continue;
    const entryBC = nB.get(c);
    const entryCA = edgeMap.get(c)?.get(idxA);
    if (!entryBC || !entryCA) continue;
    readDirectedRelR(entryBC, _triRbc);
    readDirectedRelR(entryCA, _triRca);
    mul3x3(_triRbc, R_ab, _triRtmp);
    mul3x3(_triRca, _triRtmp, _triRloop);
    errs.push(rotationAngleDiffRad(_triRloop, _triIdentity));
    if (errs.length >= maxTriangles) break;
  }
  if (errs.length === 0) {
    return { count: 0, medianRad: Infinity };
  }
  errs.sort((a, b) => a - b);
  return { count: errs.length, medianRad: errs[errs.length >> 1] };
}

/**
 * Extract largest connected component using a 2-pass calibrated pose-graph builder:
 *   Pass 1: Fast `E = K_B^T F K_A` decomposition + singular-value ratio check.
 *   Pass 2: Calibrated 5-point `ransacEssential` repair for suspect / degenerate pairs
 *           (`svRatio < 0.85`, `inlierCount < 80`, failed Pass 1, or triangle error > 5°).
 * Then prune triangle rotation loop inconsistencies (median > 10°) with connectivity protection.
 */
export function buildVerifiedPoseGraph(
  images: readonly GlobalSfmImageInput[],
  pairs: readonly GlobalSfmPairInput[],
  focals: Float64Array,
): { edges: VerifiedPairRelPose[]; componentImages: number[] } {
  const numImages = images.length;
  const rawEdges: VerifiedPairRelPose[] = [];
  const E = new Float64Array(9);

  interface Pass1Candidate {
    readonly pair: GlobalSfmPairInput;
    readonly svRatio: number;
    readonly decomp: ReturnType<typeof decomposeEssentialAndCheirality>;
    readonly pass1Ok: boolean;
  }

  const pass1: Pass1Candidate[] = [];
  const cleanPass1Edges: Array<{ idxA: number; idxB: number; R_ab: Float64Array }> = [];

  for (let k = 0; k < pairs.length; k++) {
    const p = pairs[k];
    if (p.inlierCount < 16 || p.F.length !== 9) continue;
    if (p.idxA === p.idxB || p.idxA < 0 || p.idxB < 0 || p.idxA >= numImages || p.idxB >= numImages) {
      continue;
    }
    const imgA = images[p.idxA];
    const imgB = images[p.idxB];
    const fA = focals[p.idxA];
    const fB = focals[p.idxB];
    fundamentalToEssential(p.F, fA, imgA.cx, imgA.cy, fB, imgB.cx, imgB.cy, E);
    const svd = svd3x3(E);
    const svRatio = svd && svd.S[0] > 1e-15 ? svd.S[1] / svd.S[0] : 0;
    const inlSlice = p.inliers.subarray(0, p.inlierCount * 2);
    const decomp = svRatio > 1e-6
      ? decomposeEssentialAndCheirality(E, imgA.xy, imgB.xy, inlSlice, fA, imgA.cx, imgA.cy, fB, imgB.cx, imgB.cy)
      : null;
    const pass1Ok = Boolean(decomp && decomp.cheiralityScore >= 0.65 && decomp.medianDepthOk);
    pass1.push({ pair: p, svRatio, decomp, pass1Ok });
    if (pass1Ok && decomp && svRatio >= 0.85 && p.inlierCount >= 60) {
      cleanPass1Edges.push({ idxA: p.idxA, idxB: p.idxB, R_ab: decomp.R });
    }
  }

  const cleanAdj = buildRelRotationAdj(cleanPass1Edges);
  const TRI_SUSPECT_RAD = (5 * Math.PI) / 180;
  const MAX_FIVE_PT_SAMPLES = 96;

  for (let k = 0; k < pass1.length; k++) {
    const item = pass1[k];
    const p = item.pair;
    const imgA = images[p.idxA];
    const imgB = images[p.idxB];
    const fA = focals[p.idxA];
    const fB = focals[p.idxB];
    const inlSlice = p.inliers.subarray(0, p.inlierCount * 2);
    const tri1 = item.pass1Ok && item.decomp
      ? computeMedianTriangleLoopErrRad(cleanAdj, p.idxA, p.idxB, item.decomp.R)
      : { count: 0, medianRad: Infinity };

    let chosenDecomp = item.pass1Ok ? item.decomp : null;
    const needsRepair =
      !item.pass1Ok ||
      item.svRatio < 0.85 ||
      p.inlierCount < 80 ||
      (tri1.count > 0 && tri1.medianRad > TRI_SUSPECT_RAD);

    if (needsRepair) {
      const pairCount = inlSlice.length >>> 1;
      const sampleCount = Math.min(MAX_FIVE_PT_SAMPLES, pairCount);
      const pts1: [number, number][] = new Array(sampleCount);
      const pts2: [number, number][] = new Array(sampleCount);
      const invFA = 1.0 / fA;
      const invFB = 1.0 / fB;
      for (let s = 0; s < sampleCount; s++) {
        const m = sampleCount === pairCount ? s : Math.floor((s * pairCount) / sampleCount);
        const ia = inlSlice[m * 2];
        const ib = inlSlice[m * 2 + 1];
        pts1[s] = [(imgA.xy[ia * 2] - imgA.cx) * invFA, (imgA.xy[ia * 2 + 1] - imgA.cy) * invFA];
        pts2[s] = [(imgB.xy[ib * 2] - imgB.cx) * invFB, (imgB.xy[ib * 2 + 1] - imgB.cy) * invFB];
      }
      const res5 = ransacEssential(pts1, pts2, {
        thresh: 1.2 / Math.min(fA, fB),
        maxIters: 32,
        minIters: 12,
        confidence: 0.99,
        maxAlternatives: 2,
      });
      if (res5 && res5.count >= 12) {
        const candEs = res5.alternatives.length > 0
          ? res5.alternatives.map((a) => a.E)
          : [res5.E];
        let bestDecomp: ReturnType<typeof decomposeEssentialAndCheirality> = null;
        let bestTriCount = 0;
        let bestErr = Infinity;
        let bestScore = -1;
        for (const candE of candEs) {
          const d5 = decomposeEssentialAndCheirality(
            candE,
            imgA.xy,
            imgB.xy,
            inlSlice,
            fA,
            imgA.cx,
            imgA.cy,
            fB,
            imgB.cx,
            imgB.cy,
          );
          if (!d5 || d5.cheiralityScore < 0.65 || !d5.medianDepthOk) continue;
          const t5 = computeMedianTriangleLoopErrRad(cleanAdj, p.idxA, p.idxB, d5.R);
          const better =
            !bestDecomp ||
            (t5.count > 0 && bestTriCount === 0) ||
            (t5.count > 0 && bestTriCount > 0 && (t5.medianRad < bestErr - 1e-9 || (Math.abs(t5.medianRad - bestErr) <= 1e-9 && d5.cheiralityScore > bestScore))) ||
            (t5.count === 0 && bestTriCount === 0 && d5.cheiralityScore > bestScore);
          if (better) {
            bestDecomp = d5;
            bestTriCount = t5.count;
            bestErr = t5.medianRad;
            bestScore = d5.cheiralityScore;
          }
        }
        if (bestDecomp) {
          const keepPass1 =
            item.pass1Ok &&
            item.svRatio >= 0.85 &&
            tri1.count > 0 &&
            (bestTriCount === 0 || tri1.medianRad < bestErr);
          if (!keepPass1) {
            chosenDecomp = bestDecomp;
          }
        }
      }
    }

    if (!chosenDecomp) continue;
    rawEdges.push({
      idxA: p.idxA,
      idxB: p.idxB,
      R_ab: chosenDecomp.R,
      t_ab: chosenDecomp.t,
      inliers: inlSlice,
      weight: p.inlierCount * chosenDecomp.cheiralityScore,
      cheiralityScore: chosenDecomp.cheiralityScore,
    });
  }

  // Prune triangle rotation loop inconsistencies (median > 10°) with connectivity protection.
  const filteredEdges = pruneLoopInconsistentEdges(numImages, rawEdges, (10 * Math.PI) / 180);

  // Extract largest connected component via BFS.
  const adj: number[][] = Array.from({ length: numImages }, () => []);
  for (let e = 0; e < filteredEdges.length; e++) {
    const edge = filteredEdges[e];
    adj[edge.idxA].push(edge.idxB);
    adj[edge.idxB].push(edge.idxA);
  }

  const visited = new Uint8Array(numImages);
  let bestComp: number[] = [];
  for (let i = 0; i < numImages; i++) {
    if (visited[i] || adj[i].length === 0) continue;
    const queue = [i];
    visited[i] = 1;
    const comp: number[] = [];
    while (queue.length > 0) {
      const u = queue.pop()!;
      comp.push(u);
      for (const v of adj[u]) {
        if (!visited[v]) {
          visited[v] = 1;
          queue.push(v);
        }
      }
    }
    if (comp.length > bestComp.length) bestComp = comp;
  }

  const inComp = new Uint8Array(numImages);
  for (const idx of bestComp) inComp[idx] = 1;
  const compEdges = filteredEdges.filter((e) => inComp[e.idxA] && inComp[e.idxB]);
  bestComp.sort((a, b) => a - b);
  return { edges: compEdges, componentImages: bestComp };
}

export function pruneLoopInconsistentEdges(
  numImages: number,
  edges: VerifiedPairRelPose[],
  maxAngleRad: number,
): VerifiedPairRelPose[] {
  if (edges.length < 3) return edges;
  const edgeMap = buildRelRotationAdj(edges);
  const fallbackMaxRad = (30 * Math.PI) / 180;
  const kept: VerifiedPairRelPose[] = [];
  const pruned: VerifiedPairRelPose[] = [];
  const triErrByEdge = new Map<VerifiedPairRelPose, { count: number; medianRad: number }>();

  // Disjoint-Set Union to preserve every connected component of `edges`.
  const parent = new Int32Array(numImages);
  for (let i = 0; i < numImages; i++) parent[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let curr = x;
    while (parent[curr] !== r) {
      const next = parent[curr];
      parent[curr] = r;
      curr = next;
    }
    return r;
  };
  const union = (a: number, b: number): boolean => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return false;
    parent[rb] = ra;
    return true;
  };

  for (const e of edges) {
    const tri = computeMedianTriangleLoopErrRad(edgeMap, e.idxA, e.idxB, e.R_ab);
    triErrByEdge.set(e, tri);
    if (tri.count === 0 || tri.medianRad <= maxAngleRad) {
      kept.push(e);
      union(e.idxA, e.idxB);
    } else {
      pruned.push(e);
    }
  }

  // Union-Find Kruskal bridge-restoration guard: restore only edges connecting
  // distinct components without re-adding bad cycle edges.
  if (pruned.length > 0) {
    const tierAndBucket = (e: VerifiedPairRelPose): { tier: number; bucket: number } => {
      const tri = triErrByEdge.get(e)!;
      const tier = tri.count === 0 || tri.medianRad <= fallbackMaxRad ? 0 : 1;
      const errDeg = tri.count > 0 ? (tri.medianRad * 180) / Math.PI : 12;
      return { tier, bucket: Math.floor(errDeg / 3) };
    };
    pruned.sort((a, b) => {
      const ka = tierAndBucket(a);
      const kb = tierAndBucket(b);
      if (ka.tier !== kb.tier) return ka.tier - kb.tier;
      if (ka.bucket !== kb.bucket) return ka.bucket - kb.bucket;
      return b.weight - a.weight;
    });
    for (const e of pruned) {
      if (union(e.idxA, e.idxB)) {
        kept.push(e);
      }
    }
  }

  return kept.length >= Math.min(edges.length, Math.max(1, numImages - 1)) ? kept : edges;
}

/**
 * FastMap G0d: Maximum-Spanning-Tree (Prim's algorithm weighted by `inlierCount * cheiralityScore`)
 * initialization for global world-to-camera rotations `R_i` and world camera centers `C_i`.
 */
export function buildMstInit(
  numImages: number,
  edges: readonly VerifiedPairRelPose[],
): MstInitResult {
  const rotations = new Float64Array(numImages * 9);
  const centers = new Float64Array(numImages * 3);
  const registered = new Uint8Array(numImages);
  for (let i = 0; i < numImages; i++) {
    rotations[i * 9] = 1;
    rotations[i * 9 + 4] = 1;
    rotations[i * 9 + 8] = 1;
  }
  if (edges.length === 0 || numImages === 0) {
    return { rotations, centers, registered, componentImages: [], anchorIdx: 0 };
  }

  // Build adjacency and pick highest total-weight node as anchor.
  interface AdjEdge {
    to: number;
    edge: VerifiedPairRelPose;
    forward: boolean; // true if edge.idxA == from, edge.idxB == to
  }
  const adj: AdjEdge[][] = Array.from({ length: numImages }, () => []);
  const nodeWeight = new Float64Array(numImages);
  for (const e of edges) {
    adj[e.idxA].push({ to: e.idxB, edge: e, forward: true });
    adj[e.idxB].push({ to: e.idxA, edge: e, forward: false });
    nodeWeight[e.idxA] += e.weight;
    nodeWeight[e.idxB] += e.weight;
  }

  let anchorIdx = 0;
  let maxNW = -1;
  for (let i = 0; i < numImages; i++) {
    if (nodeWeight[i] > maxNW) {
      maxNW = nodeWeight[i];
      anchorIdx = i;
    }
  }

  const componentImages: number[] = [anchorIdx];
  registered[anchorIdx] = 1;

  // Simple Prim's loop (fast for n <= 1000).
  const bestW = new Float64Array(numImages).fill(-1);
  const bestEdge: Array<AdjEdge | null> = new Array(numImages).fill(null);
  const bestFrom = new Int32Array(numImages).fill(-1);

  const relax = (u: number) => {
    for (const ae of adj[u]) {
      if (registered[ae.to]) continue;
      if (ae.edge.weight > bestW[ae.to]) {
        bestW[ae.to] = ae.edge.weight;
        bestEdge[ae.to] = ae;
        bestFrom[ae.to] = u;
      }
    }
  };
  relax(anchorIdx);

  const Rnew = new Float64Array(9);
  const RabT = new Float64Array(9);

  while (true) {
    let pick = -1;
    let pickW = -1;
    for (let i = 0; i < numImages; i++) {
      if (!registered[i] && bestW[i] > pickW) {
        pickW = bestW[i];
        pick = i;
      }
    }
    if (pick < 0) break;

    const u = bestFrom[pick];
    const ae = bestEdge[pick]!;
    const e = ae.edge;
    const Ru = rotations.subarray(u * 9, u * 9 + 9);
    const cuX = centers[u * 3];
    const cuY = centers[u * 3 + 1];
    const cuZ = centers[u * 3 + 2];

    if (ae.forward) {
      // u = A, pick = B: X_B = R_ab X_A + t_ab
      // R_B = R_ab * R_A
      // C_B = C_A - R_B^T * t_ab
      mul3x3(e.R_ab, Ru, Rnew);
      rotations.set(Rnew, pick * 9);
      const t = e.t_ab;
      centers[pick * 3] = cuX - (Rnew[0] * t[0] + Rnew[3] * t[1] + Rnew[6] * t[2]);
      centers[pick * 3 + 1] = cuY - (Rnew[1] * t[0] + Rnew[4] * t[1] + Rnew[7] * t[2]);
      centers[pick * 3 + 2] = cuZ - (Rnew[2] * t[0] + Rnew[5] * t[1] + Rnew[8] * t[2]);
    } else {
      // u = B, pick = A: X_B = R_ab X_A + t_ab => R_A = R_ab^T * R_B
      // C_B - C_A = -R_B^T * t_ab => C_A = C_B + R_B^T * t_ab
      const R = e.R_ab;
      RabT[0] = R[0]; RabT[1] = R[3]; RabT[2] = R[6];
      RabT[3] = R[1]; RabT[4] = R[4]; RabT[5] = R[7];
      RabT[6] = R[2]; RabT[7] = R[5]; RabT[8] = R[8];
      mul3x3(RabT, Ru, Rnew);
      rotations.set(Rnew, pick * 9);
      const t = e.t_ab;
      centers[pick * 3] = cuX + (Ru[0] * t[0] + Ru[3] * t[1] + Ru[6] * t[2]);
      centers[pick * 3 + 1] = cuY + (Ru[1] * t[0] + Ru[4] * t[1] + Ru[7] * t[2]);
      centers[pick * 3 + 2] = cuZ + (Ru[2] * t[0] + Ru[5] * t[1] + Ru[8] * t[2]);
    }

    registered[pick] = 1;
    componentImages.push(pick);
    relax(pick);
  }

  // Zero-mean and normalize camera centers to unit RMS.
  let mx = 0, my = 0, mz = 0;
  for (const idx of componentImages) {
    mx += centers[idx * 3];
    my += centers[idx * 3 + 1];
    mz += centers[idx * 3 + 2];
  }
  const count = componentImages.length;
  mx /= count;
  my /= count;
  mz /= count;

  let rmsSq = 0;
  for (const idx of componentImages) {
    const dx = centers[idx * 3] - mx;
    const dy = centers[idx * 3 + 1] - my;
    const dz = centers[idx * 3 + 2] - mz;
    centers[idx * 3] = dx;
    centers[idx * 3 + 1] = dy;
    centers[idx * 3 + 2] = dz;
    rmsSq += dx * dx + dy * dy + dz * dz;
  }
  const rms = Math.sqrt(rmsSq / Math.max(1, count));
  if (rms > 1e-12) {
    const invRms = 1.0 / rms;
    for (const idx of componentImages) {
      centers[idx * 3] *= invRms;
      centers[idx * 3 + 1] *= invRms;
      centers[idx * 3 + 2] *= invRms;
    }
  }

  return { rotations, centers, registered, componentImages, anchorIdx };
}
