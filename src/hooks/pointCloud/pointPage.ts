import { Vector4, type Matrix4 } from 'three';
import type { PointViewResult } from '../../paging/pointView';
import { computeDistancesToPlane, type Plane } from '../../utils/ransac';
import type { BoundingBox } from '../../wasm/types';

/** The worker already culled this page. Use conservative source bounds rather
 * than rescanning positions twice on the UI thread for every camera move. */
export function pointPageSphere(bounds: BoundingBox | null) {
  if (!bounds) return null;
  // At large world coordinates a single float32 ULP can be wider than the
  // entire model. Enclose both the source and the vertices Three raycasts.
  const minX = Math.min(bounds.minX, Math.fround(bounds.minX));
  const minY = Math.min(bounds.minY, Math.fround(bounds.minY));
  const minZ = Math.min(bounds.minZ, Math.fround(bounds.minZ));
  const maxX = Math.max(bounds.maxX, Math.fround(bounds.maxX));
  const maxY = Math.max(bounds.maxY, Math.fround(bounds.maxY));
  const maxZ = Math.max(bounds.maxZ, Math.fround(bounds.maxZ));
  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    z: (minZ + maxZ) / 2,
    radius: Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2,
  };
}

/** The floor was fitted in transformed scene coordinates. Pull the equation
 * back to page coordinates once; do not normalize away the scene scale. */
export function pointPageDistances(
  positions: Float32Array, world: Matrix4, plane: Plane, bounds: BoundingBox,
) {
  const { x, y, z, w } = new Vector4(...plane.normal, plane.d).applyMatrix4(world.clone().transpose());
  const distances = computeDistancesToPlane(positions, { ...plane, normal: [x, y, z], d: w });
  // Project the full scene box, not this camera's sparse subset. Zooming must
  // not change the distance color of a point that remains in the view.
  const { minX, minY, minZ, maxX, maxY, maxZ } = bounds;
  const lo = w + Math.min(x * minX, x * maxX) + Math.min(y * minY, y * maxY) + Math.min(z * minZ, z * maxZ);
  const hi = w + Math.max(x * minX, x * maxX) + Math.max(y * minY, y * maxY) + Math.max(z * minZ, z * maxZ);
  return { distances, max: Math.max(Math.abs(lo), Math.abs(hi)) || 1 };
}

/** selectedIds is a subsequence in page order. No reverse index, object Set
 * or approximate numeric IDs are needed, even for an unsorted spatial page. */
export function selectedPagePositions(
  { point3DIds, positions }: Pick<PointViewResult, 'point3DIds' | 'positions'>,
  selectedIds: BigUint64Array,
): Float32Array | null {
  if (!selectedIds.length) return null;
  if (selectedIds.length === point3DIds.length) return positions;
  const selected = new Float32Array(selectedIds.length * 3);
  for (let row = 0, i = 0; row < point3DIds.length && i < selectedIds.length; row++) {
    if (point3DIds[row] !== selectedIds[i]) continue;
    selected[i * 3] = positions[row * 3];
    selected[i * 3 + 1] = positions[row * 3 + 1];
    selected[i * 3 + 2] = positions[row * 3 + 2];
    i++;
  }
  return selected;
}
