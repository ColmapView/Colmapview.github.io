import type { CameraIntrinsics, Image } from '../../types/colmap';
import { quatToRotationRowMajor } from '../../utils/poseMath';

const _rotScratch = new Float64Array(9);

/** COLMAP world-to-camera, scalar-first quaternion, positive Z. Pose planning
 * needs the same float32 rows as the decoder, but has no calibrated lens yet. */
export function tryPackCamera(
  { qvec, tvec }: Pick<Image, 'qvec' | 'tvec'>, lens?: Pick<CameraIntrinsics, 'fx' | 'fy' | 'cx' | 'cy'>,
) {
  if (!quatToRotationRowMajor(qvec, _rotScratch, 0, 0)) return;
  const camera = new Float32Array(lens ? 16 : 12);
  camera[0] = _rotScratch[0];
  camera[1] = _rotScratch[1];
  camera[2] = _rotScratch[2];
  camera[3] = tvec[0];
  camera[4] = _rotScratch[3];
  camera[5] = _rotScratch[4];
  camera[6] = _rotScratch[5];
  camera[7] = tvec[1];
  camera[8] = _rotScratch[6];
  camera[9] = _rotScratch[7];
  camera[10] = _rotScratch[8];
  camera[11] = tvec[2];
  if (lens) {
    camera[12] = lens.fx; camera[13] = lens.fy;
    camera[14] = lens.cx; camera[15] = lens.cy;
    if (camera[12] <= 0 || camera[13] <= 0) return;
  }
  return camera.every(Number.isFinite) ? camera : undefined;
}
