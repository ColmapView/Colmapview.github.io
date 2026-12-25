/**
 * Three.js-free pose & rotation math helpers (COLMAP Hamilton scalar-first convention).
 *
 * Conventions:
 * - Quaternions are Hamilton `[qw, qx, qy, qz]` with `qw >= 0` and `-0` normalized to `0`.
 * - World-to-camera transform is `x_cam = R * X_world + t` with proper `R in SO(3)` (`det(R) > 0`).
 * - Optical center in world space is `C = -R^T * t`.
 */

function assertFinite(value: number, label: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`SfM math: non-finite ${label} (${String(value)}).`);
  }
  return value;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * Convert a row-major 3x3 world-to-camera rotation matrix to a normalized
 * Hamilton quaternion `[qw, qx, qy, qz]` with `qw >= 0` and `-0` cleanup.
 * Throws on non-finite entries or improper/degenerate rotation (`det <= 0`).
 */
export function rotationToQuat(
  rotation: readonly (readonly number[])[],
): [number, number, number, number] {
  const r00 = assertFinite(rotation[0][0], 'R[0][0]');
  const r01 = assertFinite(rotation[0][1], 'R[0][1]');
  const r02 = assertFinite(rotation[0][2], 'R[0][2]');
  const r10 = assertFinite(rotation[1][0], 'R[1][0]');
  const r11 = assertFinite(rotation[1][1], 'R[1][1]');
  const r12 = assertFinite(rotation[1][2], 'R[1][2]');
  const r20 = assertFinite(rotation[2][0], 'R[2][0]');
  const r21 = assertFinite(rotation[2][1], 'R[2][1]');
  const r22 = assertFinite(rotation[2][2], 'R[2][2]');

  const det =
    r00 * (r11 * r22 - r12 * r21) -
    r01 * (r10 * r22 - r12 * r20) +
    r02 * (r10 * r21 - r11 * r20);
  if (!Number.isFinite(det) || det <= 0) {
    throw new Error(`SfM math: improper or degenerate rotation matrix (det=${String(det)}).`);
  }

  const tr = r00 + r11 + r22;
  let qw: number;
  let qx: number;
  let qy: number;
  let qz: number;

  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    qw = 0.25 * s;
    qx = (r21 - r12) / s;
    qy = (r02 - r20) / s;
    qz = (r10 - r01) / s;
  } else if (r00 > r11 && r00 > r22) {
    const s = Math.sqrt(1 + r00 - r11 - r22) * 2;
    qw = (r21 - r12) / s;
    qx = 0.25 * s;
    qy = (r01 + r10) / s;
    qz = (r02 + r20) / s;
  } else if (r11 > r22) {
    const s = Math.sqrt(1 + r11 - r00 - r22) * 2;
    qw = (r02 - r20) / s;
    qx = (r01 + r10) / s;
    qy = 0.25 * s;
    qz = (r12 + r21) / s;
  } else {
    const s = Math.sqrt(1 + r22 - r00 - r11) * 2;
    qw = (r10 - r01) / s;
    qx = (r02 + r20) / s;
    qy = (r12 + r21) / s;
    qz = 0.25 * s;
  }

  const norm = Math.hypot(qw, qx, qy, qz) || 1;
  qw /= norm;
  qx /= norm;
  qy /= norm;
  qz /= norm;

  return qw < 0
    ? [normalizeZero(-qw), normalizeZero(-qx), normalizeZero(-qy), normalizeZero(-qz)]
    : [normalizeZero(qw), normalizeZero(qx), normalizeZero(qy), normalizeZero(qz)];
}

/**
 * Normalize a Hamilton quaternion `[qw, qx, qy, qz]` into a unit-length tuple
 * with `qw >= 0` and `-0` cleanup. Returns `null` for zero or non-finite input.
 */
export function normalizeQuat(
  q: readonly [number, number, number, number],
  minNorm = 1e-12,
): [number, number, number, number] | null {
  const [qw, qx, qy, qz] = q;
  const norm = Math.hypot(qw, qx, qy, qz);
  if (!(norm > minNorm) || !Number.isFinite(norm)) return null;
  const inv = 1 / norm;
  const w = qw * inv;
  const x = qx * inv;
  const y = qy * inv;
  const z = qz * inv;
  return w < 0
    ? [normalizeZero(-w), normalizeZero(-x), normalizeZero(-y), normalizeZero(-z)]
    : [normalizeZero(w), normalizeZero(x), normalizeZero(y), normalizeZero(z)];
}

/**
 * Write the row-major 3x3 rotation matrix for Hamilton quaternion `[qw, qx, qy, qz]`
 * into `out` starting at `offset` (requires 9 writable slots).
 * Returns `false` if the quaternion norm is non-finite or `<= minNorm`.
 */
export function quatToRotationRowMajor(
  q: readonly [number, number, number, number],
  out: Float64Array | Float32Array,
  offset = 0,
  minNorm = 1e-12,
): boolean {
  const [qw, qx, qy, qz] = q;
  const norm = Math.hypot(qw, qx, qy, qz);
  if (!(norm > minNorm) || !Number.isFinite(norm)) return false;
  const inv = 1 / norm;
  const w = qw * inv;
  const x = qx * inv;
  const y = qy * inv;
  const z = qz * inv;

  const ww = w * w;
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;

  out[offset] = normalizeZero(ww + xx - yy - zz);
  out[offset + 1] = normalizeZero(2 * (xy - wz));
  out[offset + 2] = normalizeZero(2 * (xz + wy));
  out[offset + 3] = normalizeZero(2 * (xy + wz));
  out[offset + 4] = normalizeZero(ww - xx + yy - zz);
  out[offset + 5] = normalizeZero(2 * (yz - wx));
  out[offset + 6] = normalizeZero(2 * (xz - wy));
  out[offset + 7] = normalizeZero(2 * (yz + wx));
  out[offset + 8] = normalizeZero(ww - xx - yy + zz);
  return true;
}

/**
 * Rotate a 3-vector `v` by a unit Hamilton quaternion `[qw, qx, qy, qz]`.
 * Zero-allocation scalar implementation matching `THREE.Vector3.applyQuaternion`.
 */
export function rotateVecByQuat(
  q: readonly [number, number, number, number],
  vx: number,
  vy: number,
  vz: number,
): [number, number, number] {
  const [w, x, y, z] = q;
  // t = 2 * (q_xyz x v)
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [
    normalizeZero(vx + w * tx + (y * tz - z * ty)),
    normalizeZero(vy + w * ty + (z * tx - x * tz)),
    normalizeZero(vz + w * tz + (x * ty - y * tx)),
  ];
}

/**
 * Optical center `C = -R^T * t` from a row-major 3x3 rotation matrix `R`
 * (flat 9-element array-like) and translation vector `t`.
 */
export function cameraCenterFromRt(
  R: ArrayLike<number>,
  t: ArrayLike<number>,
  rOffset = 0,
  tOffset = 0,
): [number, number, number] {
  const tx = t[tOffset];
  const ty = t[tOffset + 1];
  const tz = t[tOffset + 2];
  return [
    normalizeZero(-(R[rOffset] * tx + R[rOffset + 3] * ty + R[rOffset + 6] * tz)),
    normalizeZero(-(R[rOffset + 1] * tx + R[rOffset + 4] * ty + R[rOffset + 7] * tz)),
    normalizeZero(-(R[rOffset + 2] * tx + R[rOffset + 5] * ty + R[rOffset + 8] * tz)),
  ];
}

/**
 * Optical center `C = -R^T * t` from COLMAP's packed 3x4 row-major world-to-camera
 * buffer `[r00,r01,r02,tx, r10,r11,r12,ty, r20,r21,r22,tz]`.
 */
export function cameraCenterFromPacked3x4(m: ArrayLike<number>): [number, number, number] {
  return [
    normalizeZero(-(m[0] * m[3] + m[4] * m[7] + m[8] * m[11])),
    normalizeZero(-(m[1] * m[3] + m[5] * m[7] + m[9] * m[11])),
    normalizeZero(-(m[2] * m[3] + m[6] * m[7] + m[10] * m[11])),
  ];
}
