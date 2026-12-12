import type { BoundingBox } from '../wasm/types';

export interface Frustum {
  visible(x: number, y: number, z: number, radius?: number): boolean;
  classify(box: BoundingBox, radius: number): number;
}

/** Pull the six homogeneous clip inequalities back into the records' local space. */
export function spatialFrustum(clip: number[]): Frustum {
  if (clip.length !== 16 || !clip.every(Number.isFinite)) throw new RangeError('Invalid spatial clip matrix.');
  const planes: { a: number; b: number; c: number; d: number; scale: number }[] = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
      const a = clip[3] + sign * clip[axis];
      const b = clip[7] + sign * clip[4 + axis];
      const c = clip[11] + sign * clip[8 + axis];
      const d = clip[15] + sign * clip[12 + axis];
      planes.push({ a, b, c, d, scale: Math.hypot(a, b, c) });
    }
  }
  return {
    visible(x: number, y: number, z: number, radius = 0): boolean {
      for (const { a, b, c, d, scale } of planes) {
        if (a * x + b * y + c * z + d < -radius * scale) return false;
      }
      return true;
    },
    /** -1 outside, 0 intersects, 1 fully inside. Use support vertices, not the box center. */
    classify(box: BoundingBox, radius: number): number {
      let inside = 1;
      for (const { a, b, c, d, scale } of planes) {
        const x = a * box.minX, X = a * box.maxX;
        const y = b * box.minY, Y = b * box.maxY;
        const z = c * box.minZ, Z = c * box.maxZ;
        if (Math.max(x, X) + Math.max(y, Y) + Math.max(z, Z) + d < -radius * scale) return -1;
        if (Math.min(x, X) + Math.min(y, Y) + Math.min(z, Z) + d < 0) inside = 0;
      }
      return inside;
    },
  };
}
