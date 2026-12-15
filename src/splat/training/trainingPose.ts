import type { CameraIntrinsics, Image } from '../../types/colmap';

/** COLMAP world-to-camera, scalar-first quaternion, positive Z. Pose planning
 * needs the same float32 rows as the decoder, but has no calibrated lens yet. */
export function tryPackCamera(
  { qvec, tvec }: Pick<Image, 'qvec' | 'tvec'>, lens?: Pick<CameraIntrinsics, 'fx' | 'fy' | 'cx' | 'cy'>,
) {
  const [w, x, y, z] = qvec;
  const s = 2 / (w * w + x * x + y * y + z * z);
  if (!(s > 0)) return;
  const camera = new Float32Array(lens ? 16 : 12);
  camera[0] = 1 - s * (y * y + z * z);
  camera[1] = s * (x * y - z * w);
  camera[2] = s * (x * z + y * w);
  camera[3] = tvec[0];
  camera[4] = s * (x * y + z * w);
  camera[5] = 1 - s * (x * x + z * z);
  camera[6] = s * (y * z - x * w);
  camera[7] = tvec[1];
  camera[8] = s * (x * z - y * w);
  camera[9] = s * (y * z + x * w);
  camera[10] = 1 - s * (x * x + y * y);
  camera[11] = tvec[2];
  if (lens) {
    camera[12] = lens.fx; camera[13] = lens.fy;
    camera[14] = lens.cx; camera[15] = lens.cy;
    if (camera[12] <= 0 || camera[13] <= 0) return;
  }
  return camera.every(Number.isFinite) ? camera : undefined;
}
