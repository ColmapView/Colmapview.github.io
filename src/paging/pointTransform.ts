import { Vector3 } from 'three';
import type { Sim3dEuler } from '../types/sim3d';
import { createSim3dFromEuler } from '../utils/sim3dTransforms';

/** Apply the edit journal to a disposable batch in place. Keep transformPoint's
 * arithmetic and order, but reuse one vector and round only at the renderer. */
export function createPointTransform(transforms: readonly Sim3dEuler[]): (xyz: Float64Array) => void {
  const steps = transforms.map(createSim3dFromEuler);
  const point = steps.length ? new Vector3() : null;
  return xyz => {
    if (!point) return;
    for (let i = 0; i < xyz.length; i += 3) {
      point.set(xyz[i], xyz[i + 1], xyz[i + 2]);
      for (let j = 0; j < steps.length; j++) {
        const step = steps[j];
        point.applyQuaternion(step.rotation).multiplyScalar(step.scale).add(step.translation);
      }
      xyz[i] = point.x;
      xyz[i + 1] = point.y;
      xyz[i + 2] = point.z;
    }
  };
}
