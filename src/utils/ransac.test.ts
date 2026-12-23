import { describe, expect, it } from 'vitest';
import {
  createSubsampleIndices,
  detectPlaneRANSAC,
  fitPlaneThrough3Points,
} from './ransac';

describe('ransac utilities', () => {
  it('uses dimensionless collinearity check in fitPlaneThrough3Points', () => {
    // Tiny valid triangle (edge ~1e-4, crossLenSq ~1e-16) must NOT be rejected
    const tiny = fitPlaneThrough3Points(
      0, 0, 0,
      1e-4, 0, 0,
      0, 0, 1e-4
    );
    expect(tiny).not.toBeNull();
    expect(Math.abs(tiny!.normal[1])).toBeCloseTo(1, 10);

    // Coincident / collinear large triangle must be rejected
    expect(fitPlaneThrough3Points(0, 0, 0, 0, 0, 0, 1, 0, 0)).toBeNull();
    expect(fitPlaneThrough3Points(0, 0, 0, 1e6, 0, 0, 2e6, 1e-1, 0)).toBeNull();
  });

  it('produces strictly distinct stratified indices in disjoint bins', () => {
    const pointCount = 1003;
    const maxPoints = 337;
    const step = pointCount / maxPoints;
    const indices = createSubsampleIndices(pointCount, maxPoints);

    expect(indices).toHaveLength(maxPoints);
    const seen = new Set<number>();
    for (let i = 0; i < maxPoints; i++) {
      const binStart = Math.floor(i * step);
      const binEnd = Math.min(Math.floor((i + 1) * step), pointCount);
      expect(indices[i]).toBeGreaterThanOrEqual(binStart);
      expect(indices[i]).toBeLessThan(binEnd);
      expect(seen.has(indices[i])).toBe(false);
      seen.add(indices[i]);
    }
  });

  it('keeps plane.d consistent with plane.centroid', () => {
    const positions = new Float32Array([
      0, 0, 2.0,
      1, 0, 2.02,
      0, 1, 1.98,
      1, 1, 2.01,
      2, 0, 1.99,
      0, 2, 2.03,
    ]);
    const plane = detectPlaneRANSAC(positions, {
      distanceThreshold: 0.05,
      maxIterations: 50,
      sampleCount: 100,
    });
    expect(plane).not.toBeNull();
    const dotCentroid =
      plane!.normal[0] * plane!.centroid[0] +
      plane!.normal[1] * plane!.centroid[1] +
      plane!.normal[2] * plane!.centroid[2];
    expect(Math.abs(dotCentroid + plane!.d)).toBeLessThan(1e-12);
  });

  it('refits plane normal with PCA least squares across tilted noisy inliers', () => {
    // True tilted plane: normal = normalize(1, 2, 3), passing through origin
    const len = Math.hypot(1, 2, 3);
    const tnx = 1 / len, tny = 2 / len, tnz = 3 / len;
    const pts: number[] = [];
    for (let u = -4; u <= 4; u++) {
      for (let v = -4; v <= 4; v++) {
        // Orthogonal basis in plane: b1 = normalize(-2, 1, 0), b2 = n x b1
        const b1l = Math.hypot(-2, 1);
        const b1x = -2 / b1l, b1y = 1 / b1l, b1z = 0;
        const b2x = tny * b1z - tnz * b1y;
        const b2y = tnz * b1x - tnx * b1z;
        const b2z = tnx * b1y - tny * b1x;
        const noise = ((u * 7 + v * 13) % 5 - 2) * 0.005;
        pts.push(
          u * b1x + v * b2x + noise * tnx,
          u * b1y + v * b2y + noise * tny,
          u * b1z + v * b2z + noise * tnz,
        );
      }
    }
    const plane = detectPlaneRANSAC(new Float32Array(pts), {
      distanceThreshold: 0.03,
      maxIterations: 100,
      sampleCount: 1000,
    });
    expect(plane).not.toBeNull();
    expect(plane!.inlierCount).toBe(81);
    const cosAngle = Math.abs(plane!.normal[0] * tnx + plane!.normal[1] * tny + plane!.normal[2] * tnz);
    expect(cosAngle).toBeGreaterThan(0.9999);
  });
});
