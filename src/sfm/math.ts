function assertFinite(value: number, label: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`SfM math: non-finite ${label} (${String(value)}).`);
  }
  return value;
}

/**
 * Convert a row-major 3x3 world-to-camera rotation matrix to a normalized
 * Hamilton quaternion `[qw, qx, qy, qz]` with `qw >= 0` (COLMAP convention,
 * matching `websfm-core/src/core/io/colmapModel.js`).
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

  const nz = (v: number): number => (v === 0 ? 0 : v);
  return qw < 0
    ? [nz(-qw), nz(-qx), nz(-qy), nz(-qz)]
    : [nz(qw), nz(qx), nz(qy), nz(qz)];
}
