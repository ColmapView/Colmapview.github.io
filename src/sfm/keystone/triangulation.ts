import { invertSym3x3 } from './linearAlgebra';
import { DEPTH_EPSILON } from './types';

export const MAX_EXHAUSTIVE = 15;
export const SAMPLED_PAIRS = 256;
export const LOCAL_ITERATIONS = 10;
export const MIN_RECURSIVE_TRACK_LENGTH = 3;

const JACOBI_SWEEPS = 15;

// Preallocated scratch buffers (zero per-call object allocation in hot paths).
const _jacobiA = new Float64Array(16);
const _jacobiV = new Float64Array(16);
const _triOut = new Float64Array(3);
const _localOut = new Float64Array(3);
const _bestOut = new Float64Array(3);
const _invOut = new Float64Array(9);
const _center2 = new Float64Array(6);
let _candMaskScratch = new Uint8Array(32);
let _mvCenterScratch = new Float64Array(96);
let _mvDirScratch = new Float64Array(96);
let _supImgStamp = new Int32Array(32);
let _supImgSlot = new Int32Array(32);
let _supImgErr = new Float64Array(32);
let _curSupStamp = 0;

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
 * Exact centered two-view 3×3 SPD triangulation into `out[outOffset..outOffset+2]`.
 * Shifts coordinates to the mean camera center `C_bar` to eliminate origin bias.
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
  cameraCenterInto(rotation, translation, img1, _center2, 0);
  cameraCenterInto(rotation, translation, img2, _center2, 3);
  const c1x = _center2[0], c1y = _center2[1], c1z = _center2[2];
  const c2x = _center2[3], c2y = _center2[4], c2z = _center2[5];
  const mx = 0.5 * (c1x + c2x);
  const my = 0.5 * (c1y + c2y);
  const mz = 0.5 * (c1z + c2z);

  const r1o = img1 * 9;
  let d1x = rotation[r1o] * rx1 + rotation[r1o + 3] * ry1 + rotation[r1o + 6] * rz1;
  let d1y = rotation[r1o + 1] * rx1 + rotation[r1o + 4] * ry1 + rotation[r1o + 7] * rz1;
  let d1z = rotation[r1o + 2] * rx1 + rotation[r1o + 5] * ry1 + rotation[r1o + 8] * rz1;
  const n1 = Math.hypot(d1x, d1y, d1z);
  if (!(n1 > 1e-12)) return false;
  d1x /= n1; d1y /= n1; d1z /= n1;

  const r2o = img2 * 9;
  let d2x = rotation[r2o] * rx2 + rotation[r2o + 3] * ry2 + rotation[r2o + 6] * rz2;
  let d2y = rotation[r2o + 1] * rx2 + rotation[r2o + 4] * ry2 + rotation[r2o + 7] * rz2;
  let d2z = rotation[r2o + 2] * rx2 + rotation[r2o + 5] * ry2 + rotation[r2o + 8] * rz2;
  const n2 = Math.hypot(d2x, d2y, d2z);
  if (!(n2 > 1e-12)) return false;
  d2x /= n2; d2y /= n2; d2z /= n2;

  const m00 = (1.0 - d1x * d1x) + (1.0 - d2x * d2x);
  const m01 = -(d1x * d1y + d2x * d2y);
  const m02 = -(d1x * d1z + d2x * d2z);
  const m11 = (1.0 - d1y * d1y) + (1.0 - d2y * d2y);
  const m12 = -(d1y * d1z + d2y * d2z);
  const m22 = (1.0 - d1z * d1z) + (1.0 - d2z * d2z);

  const u1x = c1x - mx, u1y = c1y - my, u1z = c1z - mz;
  const u2x = c2x - mx, u2y = c2y - my, u2z = c2z - mz;
  const dot1 = d1x * u1x + d1y * u1y + d1z * u1z;
  const dot2 = d2x * u2x + d2y * u2y + d2z * u2z;
  const b0 = (u1x - d1x * dot1) + (u2x - d2x * dot2);
  const b1 = (u1y - d1y * dot1) + (u2y - d2y * dot2);
  const b2 = (u1z - d1z * dot1) + (u2z - d2z * dot2);

  if (!invertSym3x3(m00, m01, m02, m11, m12, m22, _invOut, 0)) return false;
  const x = mx + (_invOut[0] * b0 + _invOut[1] * b1 + _invOut[2] * b2);
  const y = my + (_invOut[3] * b0 + _invOut[4] * b1 + _invOut[5] * b2);
  const z = mz + (_invOut[6] * b0 + _invOut[7] * b1 + _invOut[8] * b2);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
  out[outOffset] = x;
  out[outOffset + 1] = y;
  out[outOffset + 2] = z;
  return true;
}

/**
 * Exact centered multi-view 3×3 SPD triangulation using precomputed camera centers:
 * `(sum (I - d_i d_i^T)) (X - C_bar) = sum (I - d_i d_i^T) (C_i - C_bar)`.
 * Origin-invariant and ~10× faster than 4×4 Jacobi DLT.
 */
function triangulateMultiViewCentered(
  rotation: Float64Array,
  rays: Float64Array,
  imageOf: Int32Array,
  centers: Float64Array,
  keypoints: Int32Array,
  mask: Uint8Array,
  count: number,
  out: Float64Array,
  outOffset: number,
): boolean {
  const needed = count * 3;
  if (_mvCenterScratch.length < needed) {
    let cap = _mvCenterScratch.length;
    while (cap < needed) cap *= 2;
    _mvCenterScratch = new Float64Array(cap);
    _mvDirScratch = new Float64Array(cap);
  }
  const cBuf = _mvCenterScratch;
  const dBuf = _mvDirScratch;

  let used = 0;
  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < count; i++) {
    if (!mask[i]) continue;
    const kp = keypoints[i];
    const rayO = kp * 3;
    const rx = rays[rayO];
    const ry = rays[rayO + 1];
    const rz = rays[rayO + 2];
    if (rx * rx + ry * ry + rz * rz <= 1e-12) continue;

    const img = imageOf[kp];
    const ro = img * 9;
    let dx = rotation[ro] * rx + rotation[ro + 3] * ry + rotation[ro + 6] * rz;
    let dy = rotation[ro + 1] * rx + rotation[ro + 4] * ry + rotation[ro + 7] * rz;
    let dz = rotation[ro + 2] * rx + rotation[ro + 5] * ry + rotation[ro + 8] * rz;
    const norm = Math.hypot(dx, dy, dz);
    if (!(norm > 1e-12) || !Number.isFinite(norm)) continue;
    const invNorm = 1.0 / norm;
    dx *= invNorm;
    dy *= invNorm;
    dz *= invNorm;

    const co = img * 3;
    const cx = centers[co];
    const cy = centers[co + 1];
    const cz = centers[co + 2];
    const u = used * 3;
    cBuf[u] = cx;
    cBuf[u + 1] = cy;
    cBuf[u + 2] = cz;
    dBuf[u] = dx;
    dBuf[u + 1] = dy;
    dBuf[u + 2] = dz;
    mx += cx;
    my += cy;
    mz += cz;
    used += 1;
  }
  if (used < 2) return false;
  const invUsed = 1.0 / used;
  mx *= invUsed;
  my *= invUsed;
  mz *= invUsed;

  let m00 = 0, m01 = 0, m02 = 0, m11 = 0, m12 = 0, m22 = 0;
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < used; i++) {
    const u = i * 3;
    const dx = dBuf[u];
    const dy = dBuf[u + 1];
    const dz = dBuf[u + 2];
    m00 += 1.0 - dx * dx;
    m01 -= dx * dy;
    m02 -= dx * dz;
    m11 += 1.0 - dy * dy;
    m12 -= dy * dz;
    m22 += 1.0 - dz * dz;

    const ux = cBuf[u] - mx;
    const uy = cBuf[u + 1] - my;
    const uz = cBuf[u + 2] - mz;
    const dot = dx * ux + dy * uy + dz * uz;
    b0 += ux - dx * dot;
    b1 += uy - dy * dot;
    b2 += uz - dz * dot;
  }

  if (!invertSym3x3(m00, m01, m02, m11, m12, m22, _invOut, 0)) return false;
  const x = mx + (_invOut[0] * b0 + _invOut[1] * b1 + _invOut[2] * b2);
  const y = my + (_invOut[3] * b0 + _invOut[4] * b1 + _invOut[5] * b2);
  const z = mz + (_invOut[6] * b0 + _invOut[7] * b1 + _invOut[8] * b2);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
  out[outOffset] = x;
  out[outOffset + 1] = y;
  out[outOffset + 2] = z;
  return true;
}

/**
 * Multi-view centered 3×3 SPD triangulation for a subset of observations.
 * Shifts to the mean camera center `C_bar` to eliminate origin bias.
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
  const needed = count * 3;
  if (_mvCenterScratch.length < needed) {
    let cap = _mvCenterScratch.length;
    while (cap < needed) cap *= 2;
    _mvCenterScratch = new Float64Array(cap);
    _mvDirScratch = new Float64Array(cap);
  }
  const cBuf = _mvCenterScratch;
  const dBuf = _mvDirScratch;

  let used = 0;
  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < count; i++) {
    if (!mask[i]) continue;
    const kp = keypoints[i];
    const rayO = kp * 3;
    const rx = rays[rayO];
    const ry = rays[rayO + 1];
    const rz = rays[rayO + 2];
    if (rx * rx + ry * ry + rz * rz <= 1e-12) continue;

    const img = imageOf[kp];
    const ro = img * 9;
    let dx = rotation[ro] * rx + rotation[ro + 3] * ry + rotation[ro + 6] * rz;
    let dy = rotation[ro + 1] * rx + rotation[ro + 4] * ry + rotation[ro + 7] * rz;
    let dz = rotation[ro + 2] * rx + rotation[ro + 5] * ry + rotation[ro + 8] * rz;
    const norm = Math.hypot(dx, dy, dz);
    if (!(norm > 1e-12) || !Number.isFinite(norm)) continue;
    const invNorm = 1.0 / norm;
    dx *= invNorm;
    dy *= invNorm;
    dz *= invNorm;

    const u = used * 3;
    cameraCenterInto(rotation, translation, img, cBuf, u);
    dBuf[u] = dx;
    dBuf[u + 1] = dy;
    dBuf[u + 2] = dz;
    mx += cBuf[u];
    my += cBuf[u + 1];
    mz += cBuf[u + 2];
    used += 1;
  }
  if (used < 2) return false;
  const invUsed = 1.0 / used;
  mx *= invUsed;
  my *= invUsed;
  mz *= invUsed;

  let m00 = 0, m01 = 0, m02 = 0, m11 = 0, m12 = 0, m22 = 0;
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < used; i++) {
    const u = i * 3;
    const dx = dBuf[u];
    const dy = dBuf[u + 1];
    const dz = dBuf[u + 2];
    m00 += 1.0 - dx * dx;
    m01 -= dx * dy;
    m02 -= dx * dz;
    m11 += 1.0 - dy * dy;
    m12 -= dy * dz;
    m22 += 1.0 - dz * dz;

    const ux = cBuf[u] - mx;
    const uy = cBuf[u + 1] - my;
    const uz = cBuf[u + 2] - mz;
    const dot = dx * ux + dy * uy + dz * uz;
    b0 += ux - dx * dot;
    b1 += uy - dy * dot;
    b2 += uz - dz * dot;
  }

  if (!invertSym3x3(m00, m01, m02, m11, m12, m22, _invOut, 0)) return false;
  const x = mx + (_invOut[0] * b0 + _invOut[1] * b1 + _invOut[2] * b2);
  const y = my + (_invOut[3] * b0 + _invOut[4] * b1 + _invOut[5] * b2);
  const z = mz + (_invOut[6] * b0 + _invOut[7] * b1 + _invOut[8] * b2);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
  out[outOffset] = x;
  out[outOffset + 1] = y;
  out[outOffset + 2] = z;
  return true;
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
    if (maskOut) maskOut.fill(0, 0, count);
    const numImgCap = centers.length / 3;
    if (_supImgStamp.length < numImgCap) {
      let nextCap = _supImgStamp.length;
      while (nextCap < numImgCap) nextCap *= 2;
      _supImgStamp = new Int32Array(nextCap);
      _supImgSlot = new Int32Array(nextCap);
      _supImgErr = new Float64Array(nextCap);
      _curSupStamp = 0;
    }
    let curStamp = _curSupStamp + 1;
    if (curStamp === 0x7fffffff) {
      _supImgStamp.fill(0);
      curStamp = 1;
    }
    _curSupStamp = curStamp;

    for (let i = 0; i < count; i++) {
      const kp = keypoints[i];
      const img = imageOf[kp];
      const rO = kp * 3;
      const rx = rays[rO];
      const ry = rays[rO + 1];
      const rz = rays[rO + 2];
      if (rx * rx + ry * ry + rz * rz <= 1e-12) continue;

      let errSq = -1.0;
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
            const sinSq = 1.0 - dotSq / normSq;
            errSq = sinSq > 0 ? sinSq : 0.0;
          }
        }
      } else {
        const err = angularErrorOf(rotation, translation, img, rx, ry, rz, px, py, pz);
        const sq = err * err;
        if (sq <= maxSq) errSq = sq;
      }

      if (errSq < 0.0) continue;
      // Enforce 1-inlier-per-image (lowest angular error wins).
      if (_supImgStamp[img] !== curStamp) {
        _supImgStamp[img] = curStamp;
        _supImgSlot[img] = i;
        _supImgErr[img] = errSq;
        inliers += 1;
        errSqSum += errSq;
        if (maskOut) maskOut[i] = 1;
      } else if (errSq < _supImgErr[img]) {
        const prevSlot = _supImgSlot[img];
        errSqSum += errSq - _supImgErr[img];
        _supImgSlot[img] = i;
        _supImgErr[img] = errSq;
        if (maskOut) {
          maskOut[prevSlot] = 0;
          maskOut[i] = 1;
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
      !triangulateMultiViewCentered(
        rotation,
        rays,
        imageOf,
        centers,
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
