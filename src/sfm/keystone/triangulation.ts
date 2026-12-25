import { DEPTH_EPSILON } from './types';

export const MAX_EXHAUSTIVE = 15;
export const SAMPLED_PAIRS = 256;
export const LOCAL_ITERATIONS = 10;
export const MIN_RECURSIVE_TRACK_LENGTH = 3;

const JACOBI_SWEEPS = 15;

// Preallocated scratch buffers (zero per-call object allocation in hot paths).
const _jacobiA = new Float64Array(16);
const _jacobiV = new Float64Array(16);
const _dltAtA = new Float64Array(16);
const _dltRow = new Float64Array(4);
const _triOut = new Float64Array(3);
const _localOut = new Float64Array(3);
const _bestOut = new Float64Array(3);
let _candMaskScratch = new Uint8Array(32);

/**
 * Inline 4×4 symmetric Jacobi eigensolver finding the unit eigenvector
 * corresponding to the smallest eigenvalue of row-major 4×4 symmetric matrix `src`.
 * Dehomogenizes into `out[outOffset..outOffset+2]`. Returns `false` if `w === 0` or non-finite.
 * Zero heap allocation!
 */
export function smallestEigenvector4x4(
  src: Float64Array,
  out: Float64Array,
  outOffset: number,
): boolean {
  const A = _jacobiA;
  const V = _jacobiV;
  let diagSum = 0;
  for (let i = 0; i < 16; i++) {
    const val = src[i];
    if (!Number.isFinite(val)) return false;
    A[i] = val;
    V[i] = 0;
  }
  V[0] = 1;
  V[5] = 1;
  V[10] = 1;
  V[15] = 1;

  for (let sweep = 0; sweep < JACOBI_SWEEPS; sweep++) {
    let offSq = 0;
    diagSum = A[0] * A[0] + A[5] * A[5] + A[10] * A[10] + A[15] * A[15];
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 4; q++) {
        const apq = A[p * 4 + q];
        offSq += apq * apq;
      }
    }
    if (offSq <= 1e-30 * (diagSum + offSq) || offSq === 0) break;

    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 4; q++) {
        const apq = A[p * 4 + q];
        if (Math.abs(apq) <= 1e-30) continue;
        const app = A[p * 4 + p];
        const aqq = A[q * 4 + q];
        const theta = (aqq - app) / (2.0 * apq);
        const t =
          theta === 0
            ? 1.0
            : (theta > 0 ? 1.0 : -1.0) / (Math.abs(theta) + Math.sqrt(theta * theta + 1.0));
        const c = 1.0 / Math.sqrt(t * t + 1.0);
        const s = t * c;

        // Update matrix A = J^T A J
        A[p * 4 + p] = app - t * apq;
        A[q * 4 + q] = aqq + t * apq;
        A[p * 4 + q] = 0.0;
        A[q * 4 + p] = 0.0;

        for (let r = 0; r < 4; r++) {
          if (r === p || r === q) continue;
          const arp = A[r * 4 + p];
          const arq = A[r * 4 + q];
          const nrp = c * arp - s * arq;
          const nrq = s * arp + c * arq;
          A[r * 4 + p] = nrp;
          A[p * 4 + r] = nrp;
          A[r * 4 + q] = nrq;
          A[q * 4 + r] = nrq;
        }

        // Accumulate eigenvectors V = V J
        for (let r = 0; r < 4; r++) {
          const vrp = V[r * 4 + p];
          const vrq = V[r * 4 + q];
          V[r * 4 + p] = c * vrp - s * vrq;
          V[r * 4 + q] = s * vrp + c * vrq;
        }
      }
    }
  }

  let minCol = 0;
  let minVal = A[0];
  for (let i = 1; i < 4; i++) {
    const d = A[i * 4 + i];
    if (d < minVal) {
      minVal = d;
      minCol = i;
    }
  }

  const w = V[12 + minCol];
  if (Math.abs(w) <= 1e-15 || !Number.isFinite(w)) return false;
  const invW = 1.0 / w;
  const x = V[minCol] * invW;
  const y = V[4 + minCol] * invW;
  const z = V[8 + minCol] * invW;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
  out[outOffset] = x;
  out[outOffset + 1] = y;
  out[outOffset + 2] = z;
  return true;
}

/**
 * Compute camera projection center `C = -R^T * t` for image `img`.
 */
export function cameraCenterInto(
  rotation: Float64Array,
  translation: Float64Array,
  img: number,
  out: Float64Array,
  outOffset: number,
): void {
  const ro = img * 9;
  const to = img * 3;
  const tx = translation[to];
  const ty = translation[to + 1];
  const tz = translation[to + 2];
  out[outOffset] = -(rotation[ro] * tx + rotation[ro + 3] * ty + rotation[ro + 6] * tz);
  out[outOffset + 1] = -(rotation[ro + 1] * tx + rotation[ro + 4] * ty + rotation[ro + 7] * tz);
  out[outOffset + 2] = -(rotation[ro + 2] * tx + rotation[ro + 5] * ty + rotation[ro + 8] * tz);
}

/**
 * Triangulation angle (in radians) between two rays from centers `c1`, `c2` to point `(px, py, pz)`:
 * `min(angle, pi - angle)` matching COLMAP's `CalculateTriangulationAngle`.
 */
export function triangulationAngle(
  c1x: number,
  c1y: number,
  c1z: number,
  c2x: number,
  c2y: number,
  c2z: number,
  px: number,
  py: number,
  pz: number,
): number {
  const ax = px - c1x;
  const ay = py - c1y;
  const az = pz - c1z;
  const bx = px - c2x;
  const by = py - c2y;
  const bz = pz - c2z;
  const cx = ay * bz - az * by;
  const cy = az * bx - ax * bz;
  const cz = ax * by - ay * bx;
  const crossNorm = Math.hypot(cx, cy, cz);
  const dot = ax * bx + ay * by + az * bz;
  const ang = Math.atan2(crossNorm, dot);
  const comp = Math.PI - ang;
  return ang < comp ? ang : comp;
}

/**
 * Fast exact squared-cosine check for `triangulationAngle(c1, c2, p) >= minAngleRad`
 * without `Math.atan2` or `Math.hypot`. Since `triangulationAngle` returns
 * `min(ang, pi - ang)`, this checks `dot^2 <= cos(minAngleRad)^2 * ||a||^2 * ||b||^2`.
 */
export function hasMinTriangulationAngle(
  c1x: number,
  c1y: number,
  c1z: number,
  c2x: number,
  c2y: number,
  c2z: number,
  px: number,
  py: number,
  pz: number,
  cosMinSq: number,
  minTriAngleRad: number,
): boolean {
  if (minTriAngleRad <= 0) return true;
  if (minTriAngleRad > Math.PI * 0.5) return false;
  const ax = px - c1x;
  const ay = py - c1y;
  const az = pz - c1z;
  const bx = px - c2x;
  const by = py - c2y;
  const bz = pz - c2z;
  const normASq = ax * ax + ay * ay + az * az;
  const normBSq = bx * bx + by * by + bz * bz;
  if (!(normASq > 1e-36) || !(normBSq > 1e-36)) return false;
  const dot = ax * bx + ay * by + az * bz;
  return dot * dot <= cosMinSq * normASq * normBSq;
}

/**
 * Closed-form 2-ray midpoint triangulation (~20 FLOPs) with exact cheirality (`lambda1 > 0, lambda2 > 0`).
 * Computes the closest-point midpoint between world rays `C1 + l1 * R1^T r1` and `C2 + l2 * R2^T r2`.
 */
export function triangulateTwoViewMidpoint(
  rotation: Float64Array,
  centers: Float64Array,
  img1: number,
  rx1: number,
  ry1: number,
  rz1: number,
  img2: number,
  rx2: number,
  ry2: number,
  rz2: number,
  out: Float64Array,
  outOffset: number,
): boolean {
  const r1o = img1 * 9;
  const r2o = img2 * 9;
  const d1x = rotation[r1o] * rx1 + rotation[r1o + 3] * ry1 + rotation[r1o + 6] * rz1;
  const d1y = rotation[r1o + 1] * rx1 + rotation[r1o + 4] * ry1 + rotation[r1o + 7] * rz1;
  const d1z = rotation[r1o + 2] * rx1 + rotation[r1o + 5] * ry1 + rotation[r1o + 8] * rz1;
  const d2x = rotation[r2o] * rx2 + rotation[r2o + 3] * ry2 + rotation[r2o + 6] * rz2;
  const d2y = rotation[r2o + 1] * rx2 + rotation[r2o + 4] * ry2 + rotation[r2o + 7] * rz2;
  const d2z = rotation[r2o + 2] * rx2 + rotation[r2o + 5] * ry2 + rotation[r2o + 8] * rz2;

  const c1o = img1 * 3;
  const c2o = img2 * 3;
  const c1x = centers[c1o];
  const c1y = centers[c1o + 1];
  const c1z = centers[c1o + 2];
  const c2x = centers[c2o];
  const c2y = centers[c2o + 1];
  const c2z = centers[c2o + 2];

  const wx = c1x - c2x;
  const wy = c1y - c2y;
  const wz = c1z - c2z;

  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const b = d1x * d2x + d1y * d2y + d1z * d2z;
  const c = d2x * d2x + d2y * d2y + d2z * d2z;
  const denom = a * c - b * b;
  if (!(denom > 1e-12) || !Number.isFinite(denom)) return false;

  const d = d1x * wx + d1y * wy + d1z * wz;
  const e = d2x * wx + d2y * wy + d2z * wz;
  const invDenom = 1.0 / denom;
  const l1 = (b * e - c * d) * invDenom;
  const l2 = (a * e - b * d) * invDenom;
  if (!(l1 > DEPTH_EPSILON && l2 > DEPTH_EPSILON) || !Number.isFinite(l1) || !Number.isFinite(l2)) {
    return false;
  }

  const px = 0.5 * (c1x + l1 * d1x + c2x + l2 * d2x);
  const py = 0.5 * (c1y + l1 * d1y + c2y + l2 * d2y);
  const pz = 0.5 * (c1z + l1 * d1z + c2z + l2 * d2z);
  if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) return false;

  out[outOffset] = px;
  out[outOffset + 1] = py;
  out[outOffset + 2] = pz;
  return true;
}

/**
 * Accumulate `term^T * term` for a single observation into symmetric 4×4 `AtA`,
 * using ray-orthogonal projection `term = P - r * (r^T * P)` (matches Keystone's
 * multi-view DLT formulation and avoids `rz === 0` division!).
 */
function accumulateObservationAtA(
  AtA: Float64Array,
  rotation: Float64Array,
  translation: Float64Array,
  img: number,
  rx: number,
  ry: number,
  rz: number,
): void {
  const ro = img * 9;
  const to = img * 3;
  const row = _dltRow;

  // Compute r^T * P for columns 0..3
  const dot0 = rx * rotation[ro] + ry * rotation[ro + 3] + rz * rotation[ro + 6];
  const dot1 = rx * rotation[ro + 1] + ry * rotation[ro + 4] + rz * rotation[ro + 7];
  const dot2 = rx * rotation[ro + 2] + ry * rotation[ro + 5] + rz * rotation[ro + 8];
  const dot3 = rx * translation[to] + ry * translation[to + 1] + rz * translation[to + 2];

  // For each of the 3 rows of term = P - r * (r^T P), add rank-1 outer product.
  // Row 0
  row[0] = rotation[ro] - rx * dot0;
  row[1] = rotation[ro + 1] - rx * dot1;
  row[2] = rotation[ro + 2] - rx * dot2;
  row[3] = translation[to] - rx * dot3;
  for (let i = 0; i < 4; i++) {
    const ri = row[i];
    for (let j = i; j < 4; j++) AtA[i * 4 + j] += ri * row[j];
  }
  // Row 1
  row[0] = rotation[ro + 3] - ry * dot0;
  row[1] = rotation[ro + 4] - ry * dot1;
  row[2] = rotation[ro + 5] - ry * dot2;
  row[3] = translation[to + 1] - ry * dot3;
  for (let i = 0; i < 4; i++) {
    const ri = row[i];
    for (let j = i; j < 4; j++) AtA[i * 4 + j] += ri * row[j];
  }
  // Row 2
  row[0] = rotation[ro + 6] - rz * dot0;
  row[1] = rotation[ro + 7] - rz * dot1;
  row[2] = rotation[ro + 8] - rz * dot2;
  row[3] = translation[to + 2] - rz * dot3;
  for (let i = 0; i < 4; i++) {
    const ri = row[i];
    for (let j = i; j < 4; j++) AtA[i * 4 + j] += ri * row[j];
  }
}

function finalizeSym4x4(AtA: Float64Array): void {
  AtA[4] = AtA[1];
  AtA[8] = AtA[2];
  AtA[9] = AtA[6];
  AtA[12] = AtA[3];
  AtA[13] = AtA[7];
  AtA[14] = AtA[11];
}

/**
 * Two-view normalized DLT triangulation into `out[outOffset..outOffset+2]`.
 * Uses ray-orthogonal formulation `(I - r r^T) P X = 0` so it handles arbitrary FoV cleanly.
 */
export function triangulateTwoView(
  rotation: Float64Array,
  translation: Float64Array,
  img1: number,
  rx1: number,
  ry1: number,
  rz1: number,
  img2: number,
  rx2: number,
  ry2: number,
  rz2: number,
  out: Float64Array,
  outOffset: number,
): boolean {
  const AtA = _dltAtA;
  AtA.fill(0);
  accumulateObservationAtA(AtA, rotation, translation, img1, rx1, ry1, rz1);
  accumulateObservationAtA(AtA, rotation, translation, img2, rx2, ry2, rz2);
  finalizeSym4x4(AtA);
  return smallestEigenvector4x4(AtA, out, outOffset);
}

/**
 * Multi-view normalized DLT triangulation for a subset of observations.
 */
export function triangulateMultiView(
  rotation: Float64Array,
  translation: Float64Array,
  rays: Float64Array,
  imageOf: Int32Array,
  keypoints: Int32Array,
  mask: Uint8Array,
  count: number,
  out: Float64Array,
  outOffset: number,
): boolean {
  const AtA = _dltAtA;
  AtA.fill(0);
  let used = 0;
  for (let i = 0; i < count; i++) {
    if (!mask[i]) continue;
    const kp = keypoints[i];
    const rayO = kp * 3;
    const rx = rays[rayO];
    const ry = rays[rayO + 1];
    const rz = rays[rayO + 2];
    if (rx * rx + ry * ry + rz * rz <= 1e-12) continue;
    accumulateObservationAtA(
      AtA,
      rotation,
      translation,
      imageOf[kp],
      rx,
      ry,
      rz,
    );
    used += 1;
  }
  if (used < 2) return false;
  finalizeSym4x4(AtA);
  return smallestEigenvector4x4(AtA, out, outOffset);
}

function hasPositiveDepth(
  rotation: Float64Array,
  translation: Float64Array,
  img: number,
  px: number,
  py: number,
  pz: number,
): boolean {
  const ro = img * 9;
  const to = img * 3;
  return rotation[ro + 6] * px + rotation[ro + 7] * py + rotation[ro + 8] * pz + translation[to + 2] > DEPTH_EPSILON;
}

function angularErrorOf(
  rotation: Float64Array,
  translation: Float64Array,
  img: number,
  rx: number,
  ry: number,
  rz: number,
  px: number,
  py: number,
  pz: number,
): number {
  const ro = img * 9;
  const to = img * 3;
  const xc = rotation[ro] * px + rotation[ro + 1] * py + rotation[ro + 2] * pz + translation[to];
  const yc = rotation[ro + 3] * px + rotation[ro + 4] * py + rotation[ro + 5] * pz + translation[to + 1];
  const zc = rotation[ro + 6] * px + rotation[ro + 7] * py + rotation[ro + 8] * pz + translation[to + 2];
  if (!(zc > DEPTH_EPSILON)) return Math.PI;
  const norm = Math.hypot(xc, yc, zc);
  if (!(norm > 1e-18)) return Math.PI;
  const dot = (rx * xc + ry * yc + rz * zc) / norm;
  const c = dot > 1.0 ? 1.0 : dot < -1.0 ? -1.0 : dot;
  return Math.acos(c);
}

export interface TriangulationResult {
  readonly ok: boolean;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly inlierCount: number;
}

/**
 * Vectorized Float64 LO-RANSAC multi-view DLT triangulation for one candidate track.
 * - Exhaustive pair trials when `count <= MAX_EXHAUSTIVE` (15), else `SAMPLED_PAIRS` (256) random pairs.
 * - Up to `LOCAL_ITERATIONS` (10) multi-view DLT refinements on the inlier set.
 * - Writes `1` into `inlierMask[i]` for every accepted inlier member.
 * - Returns `{ ok, x, y, z, inlierCount }`.
 */
export function estimatePointLoRansac(
  rotation: Float64Array,
  translation: Float64Array,
  rays: Float64Array,
  imageOf: Int32Array,
  centers: Float64Array,
  keypoints: Int32Array,
  count: number,
  maxAngleErrorRad: number,
  minTriangulationAngleRad: number,
  inlierMask: Uint8Array,
  seed = 0,
): TriangulationResult {
  if (count < 2) {
    return { ok: false, x: 0, y: 0, z: 0, inlierCount: 0 };
  }

  const useFastAngle = maxAngleErrorRad > 0 && maxAngleErrorRad < Math.PI * 0.5;
  const cosMax = useFastAngle ? Math.cos(maxAngleErrorRad) : 0;
  const cosMaxSq = cosMax * cosMax;
  const sinMaxSq = useFastAngle ? 1.0 - cosMaxSq : maxAngleErrorRad * maxAngleErrorRad;
  const maxSq = maxAngleErrorRad * maxAngleErrorRad;
  const scoreScale = count * (useFastAngle ? sinMaxSq : maxSq) + 1.0;

  const cosMin = minTriangulationAngleRad > 0 && minTriangulationAngleRad <= Math.PI * 0.5
    ? Math.cos(minTriangulationAngleRad)
    : 1.0;
  const cosMinSq = cosMin * cosMin;

  let found = false;
  let bestScore = -1.0;
  let bestInlierCount = 0;

  const evalSupport = (px: number, py: number, pz: number, maskOut: Uint8Array | null): number => {
    let inliers = 0;
    let errSqSum = 0.0;
    for (let i = 0; i < count; i++) {
      const kp = keypoints[i];
      const img = imageOf[kp];
      const rO = kp * 3;
      const rx = rays[rO];
      const ry = rays[rO + 1];
      const rz = rays[rO + 2];
      if (rx * rx + ry * ry + rz * rz <= 1e-12) {
        if (maskOut) maskOut[i] = 0;
        continue;
      }

      if (useFastAngle) {
        const ro = img * 9;
        const to = img * 3;
        const xc = rotation[ro] * px + rotation[ro + 1] * py + rotation[ro + 2] * pz + translation[to];
        const yc = rotation[ro + 3] * px + rotation[ro + 4] * py + rotation[ro + 5] * pz + translation[to + 1];
        const zc = rotation[ro + 6] * px + rotation[ro + 7] * py + rotation[ro + 8] * pz + translation[to + 2];
        if (zc > DEPTH_EPSILON) {
          const normSq = xc * xc + yc * yc + zc * zc;
          const dot = rx * xc + ry * yc + rz * zc;
          const dotSq = dot * dot;
          if (normSq > 1e-36 && dot > 0 && dotSq >= cosMaxSq * normSq) {
            inliers += 1;
            const sinSq = 1.0 - dotSq / normSq;
            if (sinSq > 0) errSqSum += sinSq;
            if (maskOut) maskOut[i] = 1;
            continue;
          }
        }
        if (maskOut) maskOut[i] = 0;
      } else {
        const err = angularErrorOf(rotation, translation, img, rx, ry, rz, px, py, pz);
        const sq = err * err;
        if (sq <= maxSq) {
          inliers += 1;
          errSqSum += sq;
          if (maskOut) maskOut[i] = 1;
        } else if (maskOut) {
          maskOut[i] = 0;
        }
      }
    }
    return inliers - errSqSum / scoreScale;
  };

  const hasValidTriAngle = (px: number, py: number, pz: number, mask: Uint8Array): boolean => {
    for (let i = 0; i < count; i++) {
      if (!mask[i]) continue;
      const c1 = imageOf[keypoints[i]] * 3;
      const c1x = centers[c1];
      const c1y = centers[c1 + 1];
      const c1z = centers[c1 + 2];
      for (let j = i + 1; j < count; j++) {
        if (!mask[j]) continue;
        const c2 = imageOf[keypoints[j]] * 3;
        if (
          hasMinTriangulationAngle(
            c1x,
            c1y,
            c1z,
            centers[c2],
            centers[c2 + 1],
            centers[c2 + 2],
            px,
            py,
            pz,
            cosMinSq,
            minTriangulationAngleRad,
          )
        ) {
          return true;
        }
      }
    }
    return false;
  };

  const tryPair = (i: number, j: number): void => {
    const kp1 = keypoints[i];
    const kp2 = keypoints[j];
    const img1 = imageOf[kp1];
    const img2 = imageOf[kp2];
    if (img1 === img2) return;
    const r1 = kp1 * 3;
    const r2 = kp2 * 3;
    const rx1 = rays[r1], ry1 = rays[r1 + 1], rz1 = rays[r1 + 2];
    const rx2 = rays[r2], ry2 = rays[r2 + 1], rz2 = rays[r2 + 2];
    if (rx1 * rx1 + ry1 * ry1 + rz1 * rz1 <= 1e-12 || rx2 * rx2 + ry2 * ry2 + rz2 * rz2 <= 1e-12) {
      return;
    }
    if (
      !triangulateTwoViewMidpoint(
        rotation,
        centers,
        img1,
        rx1,
        ry1,
        rz1,
        img2,
        rx2,
        ry2,
        rz2,
        _triOut,
        0,
      )
    ) {
      return;
    }
    const px = _triOut[0];
    const py = _triOut[1];
    const pz = _triOut[2];
    if (
      !hasPositiveDepth(rotation, translation, img1, px, py, pz) ||
      !hasPositiveDepth(rotation, translation, img2, px, py, pz)
    ) {
      return;
    }
    const c1 = img1 * 3;
    const c2 = img2 * 3;
    if (
      !hasMinTriangulationAngle(
        centers[c1],
        centers[c1 + 1],
        centers[c1 + 2],
        centers[c2],
        centers[c2 + 1],
        centers[c2 + 2],
        px,
        py,
        pz,
        cosMinSq,
        minTriangulationAngleRad,
      )
    ) {
      return;
    }
    const score = evalSupport(px, py, pz, null);
    if (score > bestScore) {
      bestScore = score;
      _bestOut[0] = px;
      _bestOut[1] = py;
      _bestOut[2] = pz;
      found = true;
    }
  };

  if (count <= MAX_EXHAUSTIVE) {
    for (let j = 1; j < count; j++) {
      for (let i = 0; i < j; i++) {
        tryPair(i, j);
      }
    }
  } else {
    let rngState = ((seed + count * 131) >>> 0) || 0x9e3779b9;
    const countMinus1 = count - 1;
    for (let t = 0; t < SAMPLED_PAIRS; t++) {
      rngState ^= rngState << 13;
      rngState ^= rngState >>> 17;
      rngState ^= rngState << 5;
      const i = (rngState >>> 0) % count;
      rngState ^= rngState << 13;
      rngState ^= rngState >>> 17;
      rngState ^= rngState << 5;
      let j = (rngState >>> 0) % countMinus1;
      if (j >= i) j += 1;
      tryPair(i, j);
    }
  }

  if (!found) {
    inlierMask.fill(0, 0, count);
    return { ok: false, x: 0, y: 0, z: 0, inlierCount: 0 };
  }

  bestScore = evalSupport(_bestOut[0], _bestOut[1], _bestOut[2], inlierMask);
  bestInlierCount = 0;
  for (let i = 0; i < count; i++) bestInlierCount += inlierMask[i];

  // Local optimization: iteratively re-triangulate with all current inliers using 4×4 Jacobi DLT.
  if (_candMaskScratch.length < count) {
    _candMaskScratch = new Uint8Array(Math.max(count, _candMaskScratch.length * 2));
  }
  const candMask = _candMaskScratch;
  for (let iter = 0; iter < LOCAL_ITERATIONS && bestInlierCount > 2; iter++) {
    if (
      !triangulateMultiView(
        rotation,
        translation,
        rays,
        imageOf,
        keypoints,
        inlierMask,
        count,
        _localOut,
        0,
      )
    ) {
      break;
    }
    const lx = _localOut[0];
    const ly = _localOut[1];
    const lz = _localOut[2];

    let allPositive = true;
    for (let i = 0; i < count; i++) {
      if (!inlierMask[i]) continue;
      if (!hasPositiveDepth(rotation, translation, imageOf[keypoints[i]], lx, ly, lz)) {
        allPositive = false;
        break;
      }
    }
    if (!allPositive) break;
    const localScore = evalSupport(lx, ly, lz, candMask);
    if (localScore <= bestScore + 1e-12) break;
    if (!hasValidTriAngle(lx, ly, lz, candMask)) break;

    bestScore = localScore;
    _bestOut[0] = lx;
    _bestOut[1] = ly;
    _bestOut[2] = lz;
    let newCount = 0;
    for (let i = 0; i < count; i++) {
      const m = candMask[i];
      inlierMask[i] = m;
      newCount += m;
    }
    bestInlierCount = newCount;
  }

  if (bestInlierCount < 2) {
    inlierMask.fill(0, 0, count);
    return { ok: false, x: 0, y: 0, z: 0, inlierCount: 0 };
  }

  return {
    ok: true,
    x: _bestOut[0],
    y: _bestOut[1],
    z: _bestOut[2],
    inlierCount: bestInlierCount,
  };
}
