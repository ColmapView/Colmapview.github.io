import type { BoundingBox } from '../wasm/types';

export interface Frustum {
  visible(x: number, y: number, z: number, radius?: number): boolean;
  classify(box: BoundingBox, radius: number): number;
}

/** Pull the six homogeneous clip inequalities back into the records' local space. */
export function spatialFrustum(clip: number[]): Frustum {
  if (clip.length !== 16 || !clip.every(Number.isFinite)) throw new RangeError('Invalid spatial clip matrix.');
  // Pre-normalize the six planes into flat scalar locals (zero allocations per test).
  let a0 = 0, b0 = 0, c0 = 0, d0 = 0;
  let a1 = 0, b1 = 0, c1 = 0, d1 = 0;
  let a2 = 0, b2 = 0, c2 = 0, d2 = 0;
  let a3 = 0, b3 = 0, c3 = 0, d3 = 0;
  let a4 = 0, b4 = 0, c4 = 0, d4 = 0;
  let a5 = 0, b5 = 0, c5 = 0, d5 = 0;
  let idx = 0;
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
      let a = clip[3] + sign * clip[axis];
      let b = clip[7] + sign * clip[4 + axis];
      let c = clip[11] + sign * clip[8 + axis];
      let d = clip[15] + sign * clip[12 + axis];
      const scale = Math.hypot(a, b, c);
      if (scale === 0) {
        if (d < 0) return { visible: () => false, classify: () => -1 };
        a = 0; b = 0; c = 0; d = 0;
      } else {
        const inv = 1 / scale;
        a *= inv; b *= inv; c *= inv; d *= inv;
      }
      switch (idx++) {
        case 0: a0 = a; b0 = b; c0 = c; d0 = d; break;
        case 1: a1 = a; b1 = b; c1 = c; d1 = d; break;
        case 2: a2 = a; b2 = b; c2 = c; d2 = d; break;
        case 3: a3 = a; b3 = b; c3 = c; d3 = d; break;
        case 4: a4 = a; b4 = b; c4 = c; d4 = d; break;
        case 5: a5 = a; b5 = b; c5 = c; d5 = d; break;
      }
    }
  }
  return {
    visible(x: number, y: number, z: number, radius = 0): boolean {
      const negR = -radius;
      if (a0 * x + b0 * y + c0 * z + d0 < negR) return false;
      if (a1 * x + b1 * y + c1 * z + d1 < negR) return false;
      if (a2 * x + b2 * y + c2 * z + d2 < negR) return false;
      if (a3 * x + b3 * y + c3 * z + d3 < negR) return false;
      if (a4 * x + b4 * y + c4 * z + d4 < negR) return false;
      if (a5 * x + b5 * y + c5 * z + d5 < negR) return false;
      return true;
    },
    /** -1 outside, 0 intersects, 1 fully inside. Use support vertices, not the box center. */
    classify(box: BoundingBox, radius: number): number {
      const negR = -radius;
      const { minX, maxX, minY, maxY, minZ, maxZ } = box;
      let inside = 1;
      let x0 = a0 * minX, x1 = a0 * maxX, y0 = b0 * minY, y1 = b0 * maxY, z0 = c0 * minZ, z1 = c0 * maxZ;
      if ((x0 > x1 ? x0 : x1) + (y0 > y1 ? y0 : y1) + (z0 > z1 ? z0 : z1) + d0 < negR) return -1;
      if ((x0 < x1 ? x0 : x1) + (y0 < y1 ? y0 : y1) + (z0 < z1 ? z0 : z1) + d0 < 0) inside = 0;

      x0 = a1 * minX; x1 = a1 * maxX; y0 = b1 * minY; y1 = b1 * maxY; z0 = c1 * minZ; z1 = c1 * maxZ;
      if ((x0 > x1 ? x0 : x1) + (y0 > y1 ? y0 : y1) + (z0 > z1 ? z0 : z1) + d1 < negR) return -1;
      if ((x0 < x1 ? x0 : x1) + (y0 < y1 ? y0 : y1) + (z0 < z1 ? z0 : z1) + d1 < 0) inside = 0;

      x0 = a2 * minX; x1 = a2 * maxX; y0 = b2 * minY; y1 = b2 * maxY; z0 = c2 * minZ; z1 = c2 * maxZ;
      if ((x0 > x1 ? x0 : x1) + (y0 > y1 ? y0 : y1) + (z0 > z1 ? z0 : z1) + d2 < negR) return -1;
      if ((x0 < x1 ? x0 : x1) + (y0 < y1 ? y0 : y1) + (z0 < z1 ? z0 : z1) + d2 < 0) inside = 0;

      x0 = a3 * minX; x1 = a3 * maxX; y0 = b3 * minY; y1 = b3 * maxY; z0 = c3 * minZ; z1 = c3 * maxZ;
      if ((x0 > x1 ? x0 : x1) + (y0 > y1 ? y0 : y1) + (z0 > z1 ? z0 : z1) + d3 < negR) return -1;
      if ((x0 < x1 ? x0 : x1) + (y0 < y1 ? y0 : y1) + (z0 < z1 ? z0 : z1) + d3 < 0) inside = 0;

      x0 = a4 * minX; x1 = a4 * maxX; y0 = b4 * minY; y1 = b4 * maxY; z0 = c4 * minZ; z1 = c4 * maxZ;
      if ((x0 > x1 ? x0 : x1) + (y0 > y1 ? y0 : y1) + (z0 > z1 ? z0 : z1) + d4 < negR) return -1;
      if ((x0 < x1 ? x0 : x1) + (y0 < y1 ? y0 : y1) + (z0 < z1 ? z0 : z1) + d4 < 0) inside = 0;

      x0 = a5 * minX; x1 = a5 * maxX; y0 = b5 * minY; y1 = b5 * maxY; z0 = c5 * minZ; z1 = c5 * maxZ;
      if ((x0 > x1 ? x0 : x1) + (y0 > y1 ? y0 : y1) + (z0 > z1 ? z0 : z1) + d5 < negR) return -1;
      if ((x0 < x1 ? x0 : x1) + (y0 < y1 ? y0 : y1) + (z0 < z1 ? z0 : z1) + d5 < 0) inside = 0;

      return inside;
    },
  };
}
