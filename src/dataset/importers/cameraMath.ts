import { rotateVecByQuat, rotationToQuat } from '../../utils/poseMath';
import { finite, importError } from '../media/importerTypes';

export interface ColmapPose {
  qvec: [number, number, number, number];
  tvec: [number, number, number];
}

function rows(value: unknown, count: number, field: string): number[][] {
  if (!Array.isArray(value) || value.length !== count) return importError('INVALID_POSE', `${field} must have ${count} rows.`);
  return value.map((row, i) => {
    if (!Array.isArray(row) || row.length !== count) return importError('INVALID_POSE', `${field}[${i}] must have ${count} numbers.`);
    return row.map((v, j) => finite(v, `${field}[${i}][${j}]`));
  });
}

export function validateRotation(value: unknown, field: string): number[][] {
  const r = rows(value, 3, field);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const dot = r[0][i]*r[0][j] + r[1][i]*r[1][j] + r[2][i]*r[2][j];
    if (Math.abs(dot - Number(i === j)) > 1e-5) return importError('INVALID_POSE', `${field} contains scale or shear.`);
  }
  const det = r[0][0]*(r[1][1]*r[2][2]-r[1][2]*r[2][1])
    - r[0][1]*(r[1][0]*r[2][2]-r[1][2]*r[2][0]) + r[0][2]*(r[1][0]*r[2][1]-r[1][1]*r[2][0]);
  if (Math.abs(det-1) > 1e-5) return importError('INVALID_POSE', `${field} must be a proper rotation (determinant +1).`);
  return r;
}

function quaternion(r: number[][]): [number, number, number, number] {
  const q = rotationToQuat(r);
  // A stable hemisphere makes equivalent orientations deterministic on export.
  const first = q.find(v => Math.abs(v) > 1e-15);
  if (first !== undefined && first < 0) return [-q[0], -q[1], -q[2], -q[3]];
  return q;
}

function result(q: [number, number, number, number], t: [number, number, number]): ColmapPose {
  if (![q[0], q[1], q[2], q[3], t[0], t[1], t[2]].every(Number.isFinite)) return importError('INVALID_POSE', 'Pose conversion produced nonfinite coordinates.');
  return { qvec: [q[0], q[1], q[2], q[3]], tvec: [t[0], t[1], t[2]] };
}

/** OpenGL C2W -> OpenCV W2C. Change the camera basis on the right, preserving world coordinates. */
export function nerfCameraToColmap(value: unknown, field = 'transform_matrix'): ColmapPose {
  const m = rows(value, 4, field);
  if (m[3].some((v,i) => Math.abs(v-Number(i === 3)) > 1e-8)) return importError('INVALID_POSE', `${field} must be affine with last row [0,0,0,1].`);
  validateRotation(m.slice(0,3).map(row => row.slice(0,3)), field);
  const r = [[m[0][0],m[1][0],m[2][0]],[-m[0][1],-m[1][1],-m[2][1]],[-m[0][2],-m[1][2],-m[2][2]]];
  const q = quaternion(r);
  // Compute translation using the normalized rotation that COLMAP will reload.
  const [tx, ty, tz] = rotateVecByQuat(q, m[0][3], m[1][3], m[2][3]);
  return result(q, [-tx, -ty, -tz]);
}

export function worldToCameraPose(rotation: unknown, translation: unknown, field = 'pose'): ColmapPose {
  const r = validateRotation(rotation, `${field}.rotation`);
  if (!Array.isArray(translation) || translation.length !== 3) return importError('INVALID_POSE', `${field}.translation must have three numbers.`);
  const t = translation.map((v, i) => finite(v, `${field}.translation[${i}]`)) as [number, number, number];
  return result(quaternion(r), t);
}

export function worldToCameraFromCenter(rotation: unknown, center: unknown, field = 'pose'): ColmapPose {
  const r = validateRotation(rotation, `${field}.rotation`);
  if (!Array.isArray(center) || center.length !== 3) return importError('INVALID_POSE', `${field}.center must have three numbers.`);
  const q = quaternion(r);
  const [tx, ty, tz] = rotateVecByQuat(
    q,
    finite(center[0], `${field}.center[0]`),
    finite(center[1], `${field}.center[1]`),
    finite(center[2], `${field}.center[2]`),
  );
  return result(q, [-tx, -ty, -tz]);
}

export function rodrigues(value: unknown, field: string): number[][] {
  if (!Array.isArray(value) || value.length !== 3) return importError('INVALID_POSE', `${field} must have three numbers.`);
  const vx = finite(value[0], `${field}[0]`);
  const vy = finite(value[1], `${field}[1]`);
  const vz = finite(value[2], `${field}[2]`);
  const angle = Math.hypot(vx, vy, vz);
  if (angle === 0) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const inv = 1 / angle;
  const kx = vx * inv;
  const ky = vy * inv;
  const kz = vz * inv;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [
    [t * kx * kx + c, t * kx * ky - s * kz, t * kx * kz + s * ky],
    [t * kx * ky + s * kz, t * ky * ky + c, t * ky * kz - s * kx],
    [t * kx * kz - s * ky, t * ky * kz + s * kx, t * kz * kz + c],
  ];
}

export function bundlerCameraToColmap(rotation: unknown, translation: unknown, field: string): ColmapPose {
  const r = validateRotation(rotation, `${field}.rotation`);
  if (!Array.isArray(translation) || translation.length !== 3) return importError('INVALID_POSE', `${field}.translation must have three numbers.`);
  const t = translation.map((v,i) => finite(v, `${field}.translation[${i}]`));
  return worldToCameraPose([r[0],r[1].map(v => -v),r[2].map(v => -v)],[t[0],-t[1],-t[2]],field);
}
