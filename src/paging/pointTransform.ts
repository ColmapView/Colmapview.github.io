import type { Sim3dEuler } from '../types/sim3d';
import { createSim3dFromEuler } from '../utils/sim3dTransforms';

/**
 * Apply the edit journal to a disposable batch in place.
 * Precomputes each step's normalized 3x4 affine matrix (12 floats) so sequential
 * step ordering and floating-point cancellation match `transformPoint` bit-for-bit
 * with zero per-point allocations or quaternion math.
 */
export function createPointTransform(transforms: readonly Sim3dEuler[]): (xyz: Float64Array) => void {
  if (transforms.length === 0) return () => {};

  const stepMatrices = new Float64Array(transforms.length * 12);
  for (let j = 0; j < transforms.length; j++) {
    const step = createSim3dFromEuler(transforms[j]);
    const { x: qx, y: qy, z: qz, w: qw } = step.rotation;
    const qLen = Math.hypot(qx, qy, qz, qw);
    const inv = qLen > 0 ? 1 / qLen : 1;
    const x = qx * inv, y = qy * inv, z = qz * inv, w = qw * inv;
    const s = step.scale;
    const off = j * 12;

    stepMatrices[off + 0] = s * (1 - 2 * (y * y + z * z));
    stepMatrices[off + 1] = s * (2 * (x * y - z * w));
    stepMatrices[off + 2] = s * (2 * (x * z + y * w));
    stepMatrices[off + 3] = s * (2 * (x * y + z * w));
    stepMatrices[off + 4] = s * (1 - 2 * (x * x + z * z));
    stepMatrices[off + 5] = s * (2 * (y * z - x * w));
    stepMatrices[off + 6] = s * (2 * (x * z - y * w));
    stepMatrices[off + 7] = s * (2 * (y * z + x * w));
    stepMatrices[off + 8] = s * (1 - 2 * (x * x + y * y));
    stepMatrices[off + 9] = step.translation.x;
    stepMatrices[off + 10] = step.translation.y;
    stepMatrices[off + 11] = step.translation.z;
  }

  return xyz => {
    for (let i = 0; i < xyz.length; i += 3) {
      let px = xyz[i];
      let py = xyz[i + 1];
      let pz = xyz[i + 2];
      for (let off = 0; off < stepMatrices.length; off += 12) {
        const nx = stepMatrices[off + 0] * px + stepMatrices[off + 1] * py + stepMatrices[off + 2] * pz + stepMatrices[off + 9];
        const ny = stepMatrices[off + 3] * px + stepMatrices[off + 4] * py + stepMatrices[off + 5] * pz + stepMatrices[off + 10];
        const nz = stepMatrices[off + 6] * px + stepMatrices[off + 7] * py + stepMatrices[off + 8] * pz + stepMatrices[off + 11];
        px = nx;
        py = ny;
        pz = nz;
      }
      xyz[i] = px;
      xyz[i + 1] = py;
      xyz[i + 2] = pz;
    }
  };
}
