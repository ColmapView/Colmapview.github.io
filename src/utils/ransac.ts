/**
 * RANSAC-based plane detection for floor normal estimation.
 *
 * This module provides functions to detect the dominant plane (typically the floor)
 * in a point cloud using the RANSAC algorithm, and compute point-to-plane distances.
 */

import type { Sim3d } from '../types/sim3d';

export interface Plane {
  /** Unit normal vector (floor "up" direction) */
  normal: [number, number, number];
  /** Plane equation constant: n·x + d = 0 */
  d: number;
  /** Center point of inliers (for widget position) */
  centroid: [number, number, number];
  /** Number of points within distance threshold */
  inlierCount: number;
  /** Approximate radius of inlier points (for widget size) */
  radius: number;
}

export interface RansacParams {
  /** Maximum distance from plane to be considered inlier (default: 0.05) */
  distanceThreshold: number;
  /** Maximum iterations (default: 1000) */
  maxIterations: number;
  /** Maximum points to sample for RANSAC iterations (default: 50000) */
  sampleCount: number;
}

const DEFAULT_PARAMS: RansacParams = {
  distanceThreshold: 0.05,
  maxIterations: 1000,
  sampleCount: 50000,
};

/** Early termination threshold - stop if we find a plane with this inlier ratio */
const EARLY_TERMINATION_RATIO = 0.8;
/** Adaptive RANSAC stopping confidence (Hartley & Zisserman). */
const RANSAC_CONFIDENCE = 0.999;
const LOG_ONE_MINUS_CONFIDENCE = Math.log(1 - RANSAC_CONFIDENCE);

/**
 * Analytic 3x3 symmetric Jacobi eigensolver returning the eigenvector associated
 * with the smallest eigenvalue (the total-least-squares plane normal).
 */
function smallestEigenvector3x3(
  cxx: number, cxy: number, cxz: number,
  cyy: number, cyz: number, czz: number,
): [number, number, number] {
  // Symmetric matrix A
  let a00 = cxx, a01 = cxy, a02 = cxz;
  let a11 = cyy, a12 = cyz;
  let a22 = czz;

  // Eigenvectors as columns of V (initialized to identity)
  let v00 = 1, v01 = 0, v02 = 0;
  let v10 = 0, v11 = 1, v12 = 0;
  let v20 = 0, v21 = 0, v22 = 1;

  for (let sweep = 0; sweep < 25; sweep++) {
    const abs01 = Math.abs(a01);
    const abs02 = Math.abs(a02);
    const abs12 = Math.abs(a12);
    const maxOff = Math.max(abs01, abs02, abs12);
    const scale = Math.abs(a00) + Math.abs(a11) + Math.abs(a22);
    if (maxOff <= 1e-15 * Math.max(1, scale)) break;

    // Pick largest off-diagonal element (p, q)
    let p: number, q: number;
    let apq: number;
    if (abs01 >= abs02 && abs01 >= abs12) {
      p = 0; q = 1; apq = a01;
    } else if (abs02 >= abs12) {
      p = 0; q = 2; apq = a02;
    } else {
      p = 1; q = 2; apq = a12;
    }

    const app = p === 0 ? a00 : p === 1 ? a11 : a22;
    const aqq = q === 0 ? a00 : q === 1 ? a11 : a22;
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0
      ? 1 / (tau + Math.sqrt(1 + tau * tau))
      : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    if (p === 0 && q === 1) {
      const n00 = app - t * apq;
      const n11 = aqq + t * apq;
      const n02 = c * a02 - s * a12;
      const n12 = s * a02 + c * a12;
      a00 = n00; a11 = n11; a01 = 0; a02 = n02; a12 = n12;

      const nv00 = c * v00 - s * v01, nv01 = s * v00 + c * v01;
      const nv10 = c * v10 - s * v11, nv11 = s * v10 + c * v11;
      const nv20 = c * v20 - s * v21, nv21 = s * v20 + c * v21;
      v00 = nv00; v01 = nv01; v10 = nv10; v11 = nv11; v20 = nv20; v21 = nv21;
    } else if (p === 0 && q === 2) {
      const n00 = app - t * apq;
      const n22 = aqq + t * apq;
      const n01 = c * a01 - s * a12;
      const n12 = s * a01 + c * a12;
      a00 = n00; a22 = n22; a02 = 0; a01 = n01; a12 = n12;

      const nv00 = c * v00 - s * v02, nv02 = s * v00 + c * v02;
      const nv10 = c * v10 - s * v12, nv12 = s * v10 + c * v12;
      const nv20 = c * v20 - s * v22, nv22 = s * v20 + c * v22;
      v00 = nv00; v02 = nv02; v10 = nv10; v12 = nv12; v20 = nv20; v22 = nv22;
    } else {
      const n11 = app - t * apq;
      const n22 = aqq + t * apq;
      const n01 = c * a01 - s * a02;
      const n02 = s * a01 + c * a02;
      a11 = n11; a22 = n22; a12 = 0; a01 = n01; a02 = n02;

      const nv01 = c * v01 - s * v02, nv02 = s * v01 + c * v02;
      const nv11 = c * v11 - s * v12, nv12 = s * v11 + c * v12;
      const nv21 = c * v21 - s * v22, nv22 = s * v21 + c * v22;
      v01 = nv01; v02 = nv02; v11 = nv11; v12 = nv12; v21 = nv21; v22 = nv22;
    }
  }

  let nx: number, ny: number, nz: number;
  if (a00 <= a11 && a00 <= a22) {
    nx = v00; ny = v10; nz = v20;
  } else if (a11 <= a22) {
    nx = v01; ny = v11; nz = v21;
  } else {
    nx = v02; ny = v12; nz = v22;
  }
  return normalize(nx, ny, nz);
}

/**
 * Compute cross product of two vectors: a × b
 */
function cross(
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number
): [number, number, number] {
  return [
    ay * bz - az * by,
    az * bx - ax * bz,
    ax * by - ay * bx,
  ];
}

/**
 * Compute dot product of two vectors: a · b
 */
function dot(
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number
): number {
  return ax * bx + ay * by + az * bz;
}

/**
 * Normalize a vector to unit length
 */
function normalize(x: number, y: number, z: number): [number, number, number] {
  const len = Math.sqrt(x * x + y * y + z * z);
  if (len < 1e-10) return [0, 0, 1]; // Default to Z-up if degenerate
  return [x / len, y / len, z / len];
}

/**
 * Fit a plane through 3 points and return normal + d
 * Returns null if points are collinear
 */
export function fitPlaneThrough3Points(
  p1x: number, p1y: number, p1z: number,
  p2x: number, p2y: number, p2z: number,
  p3x: number, p3y: number, p3z: number
): { normal: [number, number, number]; d: number } | null {
  // Edge vectors
  const v1x = p2x - p1x;
  const v1y = p2y - p1y;
  const v1z = p2z - p1z;

  const v2x = p3x - p1x;
  const v2y = p3y - p1y;
  const v2z = p3z - p1z;

  const l1Sq = v1x * v1x + v1y * v1y + v1z * v1z;
  const l2Sq = v2x * v2x + v2y * v2y + v2z * v2z;

  // Normal = v1 × v2
  const [nx, ny, nz] = cross(v1x, v1y, v1z, v2x, v2y, v2z);

  // Dimensionless collinearity check (scale-invariant)
  const crossLenSq = nx * nx + ny * ny + nz * nz;
  if (l1Sq === 0 || l2Sq === 0 || crossLenSq <= 1e-12 * l1Sq * l2Sq) return null;

  // Normalize
  const normal = normalize(nx, ny, nz);

  // Plane equation: n·p + d = 0, so d = -n·p1
  const d = -dot(normal[0], normal[1], normal[2], p1x, p1y, p1z);

  return { normal, d };
}

/**
 * Compute signed distance from a point to a plane
 */
function pointToPlaneDistance(
  px: number, py: number, pz: number,
  nx: number, ny: number, nz: number,
  d: number
): number {
  return nx * px + ny * py + nz * pz + d;
}

/**
 * Create a subsampled index array for large point clouds
 */
export function createSubsampleIndices(pointCount: number, maxPoints: number): Uint32Array {
  if (pointCount <= maxPoints) {
    // No subsampling needed - return all indices
    const indices = new Uint32Array(pointCount);
    for (let i = 0; i < pointCount; i++) indices[i] = i;
    return indices;
  }

  // Stratified random sampling over disjoint bins [floor(i*step), floor((i+1)*step))
  const indices = new Uint32Array(maxPoints);
  const step = pointCount / maxPoints;

  for (let i = 0; i < maxPoints; i++) {
    const binStart = Math.floor(i * step);
    const binEnd = Math.min(Math.floor((i + 1) * step), pointCount);
    const span = Math.max(1, binEnd - binStart);
    indices[i] = Math.min(binStart + Math.floor(Math.random() * span), pointCount - 1);
  }

  return indices;
}

/**
 * Detect the dominant plane in a point cloud using RANSAC.
 *
 * @param positions Float32Array of [x,y,z, x,y,z, ...] point positions
 * @param params RANSAC parameters (distanceThreshold, maxIterations)
 * @returns Detected plane or null if no valid plane found
 */
export function detectPlaneRANSAC(
  positions: Float32Array,
  params: Partial<RansacParams> = {}
): Plane | null {
  const { distanceThreshold, maxIterations, sampleCount } = { ...DEFAULT_PARAMS, ...params };

  const pointCount = positions.length / 3;
  if (pointCount < 3) return null;

  // Subsample for performance on large point clouds and pack into a contiguous Float32Array
  const sampleIndices = createSubsampleIndices(pointCount, sampleCount);
  const actualSampleCount = sampleIndices.length;
  const samplePts = new Float32Array(actualSampleCount * 3);
  for (let i = 0; i < actualSampleCount; i++) {
    const src = sampleIndices[i] * 3;
    const dst = i * 3;
    samplePts[dst] = positions[src];
    samplePts[dst + 1] = positions[src + 1];
    samplePts[dst + 2] = positions[src + 2];
  }

  let hasBestPlane = false;
  let bestNx = 0, bestNy = 0, bestNz = 1, bestD = 0;
  let bestInlierCount = 0;
  let adaptiveMaxIters = maxIterations;

  for (let iter = 0; iter < adaptiveMaxIters; iter++) {
    // Sample 3 distinct random indices from subsample (zero heap allocations)
    const s1 = Math.floor(Math.random() * actualSampleCount);
    let s2 = Math.floor(Math.random() * (actualSampleCount - 1));
    if (s2 >= s1) s2++;
    let s3 = Math.floor(Math.random() * (actualSampleCount - 2));
    const minS = s1 < s2 ? s1 : s2;
    const maxS = s1 < s2 ? s2 : s1;
    if (s3 >= minS) s3++;
    if (s3 >= maxS) s3++;

    const o1 = s1 * 3;
    const o2 = s2 * 3;
    const o3 = s3 * 3;
    const p1x = samplePts[o1], p1y = samplePts[o1 + 1], p1z = samplePts[o1 + 2];
    const v1x = samplePts[o2] - p1x;
    const v1y = samplePts[o2 + 1] - p1y;
    const v1z = samplePts[o2 + 2] - p1z;
    const v2x = samplePts[o3] - p1x;
    const v2y = samplePts[o3 + 1] - p1y;
    const v2z = samplePts[o3 + 2] - p1z;

    const l1Sq = v1x * v1x + v1y * v1y + v1z * v1z;
    const l2Sq = v2x * v2x + v2y * v2y + v2z * v2z;
    const cx = v1y * v2z - v1z * v2y;
    const cy = v1z * v2x - v1x * v2z;
    const cz = v1x * v2y - v1y * v2x;
    const crossLenSq = cx * cx + cy * cy + cz * cz;
    if (l1Sq === 0 || l2Sq === 0 || crossLenSq <= 1e-12 * l1Sq * l2Sq) continue;

    const invLen = 1 / Math.sqrt(crossLenSq);
    const nx = cx * invLen;
    const ny = cy * invLen;
    const nz = cz * invLen;
    const d = -(nx * p1x + ny * p1y + nz * p1z);

    // Count inliers over contiguous subsample array
    let inlierCount = 0;
    for (let j = 0; j < actualSampleCount * 3; j += 3) {
      const dist = Math.abs(nx * samplePts[j] + ny * samplePts[j + 1] + nz * samplePts[j + 2] + d);
      if (dist <= distanceThreshold) {
        inlierCount++;
      }
    }

    if (inlierCount > bestInlierCount) {
      bestInlierCount = inlierCount;
      bestNx = nx;
      bestNy = ny;
      bestNz = nz;
      bestD = d;
      hasBestPlane = true;

      const ratio = inlierCount / actualSampleCount;
      if (ratio >= EARLY_TERMINATION_RATIO) {
        break;
      }
      // Hartley-Zisserman adaptive iteration bound for 3-point minimal sample
      const w3 = ratio * ratio * ratio;
      if (w3 >= 1 - 1e-15) {
        break;
      }
      if (w3 > 0) {
        const needed = Math.ceil(LOG_ONE_MINUS_CONFIDENCE / Math.log(1 - w3));
        if (Number.isFinite(needed) && needed < adaptiveMaxIters) {
          adaptiveMaxIters = Math.max(iter + 1, needed);
        }
      }
    }
  }

  if (!hasBestPlane || bestInlierCount < 3) return null;

  // Compute centroid over ALL inliers using the best RANSAC hypothesis
  let totalInliers = 0;
  let centroidX = 0, centroidY = 0, centroidZ = 0;

  for (let i = 0; i < positions.length; i += 3) {
    const px = positions[i];
    const py = positions[i + 1];
    const pz = positions[i + 2];
    const dist = Math.abs(bestNx * px + bestNy * py + bestNz * pz + bestD);
    if (dist <= distanceThreshold) {
      totalInliers++;
      centroidX += px;
      centroidY += py;
      centroidZ += pz;
    }
  }

  if (totalInliers === 0) return null;

  centroidX /= totalInliers;
  centroidY /= totalInliers;
  centroidZ /= totalInliers;

  // Second pass: accumulate covariance & max radius for PCA least-squares normal refit
  let cxx = 0, cxy = 0, cxz = 0, cyy = 0, cyz = 0, czz = 0;
  let maxRadiusSq = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const px = positions[i];
    const py = positions[i + 1];
    const pz = positions[i + 2];
    const dist = Math.abs(bestNx * px + bestNy * py + bestNz * pz + bestD);
    if (dist <= distanceThreshold) {
      const dx = px - centroidX;
      const dy = py - centroidY;
      const dz = pz - centroidZ;
      cxx += dx * dx;
      cxy += dx * dy;
      cxz += dx * dz;
      cyy += dy * dy;
      cyz += dy * dz;
      czz += dz * dz;
      const radiusSq = dx * dx + dy * dy + dz * dz;
      if (radiusSq > maxRadiusSq) maxRadiusSq = radiusSq;
    }
  }

  let normal: [number, number, number] = [bestNx, bestNy, bestNz];
  if (totalInliers >= 3) {
    const refined = smallestEigenvector3x3(cxx, cxy, cxz, cyy, cyz, czz);
    // Preserve original normal orientation sign
    if (dot(refined[0], refined[1], refined[2], bestNx, bestNy, bestNz) < 0) {
      normal = [-refined[0], -refined[1], -refined[2]];
    } else {
      normal = refined;
    }
  }

  let centroid: [number, number, number] = [centroidX, centroidY, centroidZ];
  let planeD = -dot(normal[0], normal[1], normal[2], centroidX, centroidY, centroidZ);

  // LO-RANSAC: re-gather inliers using the PCA-refitted plane so a slightly tilted
  // early 3-point sample does not strand true inliers outside distanceThreshold.
  if (totalInliers >= 3) {
    let refitInliers = 0;
    let rcx = 0, rcy = 0, rcz = 0;
    for (let i = 0; i < positions.length; i += 3) {
      const px = positions[i], py = positions[i + 1], pz = positions[i + 2];
      if (Math.abs(normal[0] * px + normal[1] * py + normal[2] * pz + planeD) <= distanceThreshold) {
        refitInliers++;
        rcx += px; rcy += py; rcz += pz;
      }
    }
    if (refitInliers > totalInliers) {
      rcx /= refitInliers; rcy /= refitInliers; rcz /= refitInliers;
      let uxx = 0, uxy = 0, uxz = 0, uyy = 0, uyz = 0, uzz = 0;
      let uMaxRadiusSq = 0;
      for (let i = 0; i < positions.length; i += 3) {
        const px = positions[i], py = positions[i + 1], pz = positions[i + 2];
        if (Math.abs(normal[0] * px + normal[1] * py + normal[2] * pz + planeD) <= distanceThreshold) {
          const dx = px - rcx, dy = py - rcy, dz = pz - rcz;
          uxx += dx * dx; uxy += dx * dy; uxz += dx * dz;
          uyy += dy * dy; uyz += dy * dz; uzz += dz * dz;
          const rSq = dx * dx + dy * dy + dz * dz;
          if (rSq > uMaxRadiusSq) uMaxRadiusSq = rSq;
        }
      }
      const prevN = normal;
      const refined = smallestEigenvector3x3(uxx, uxy, uxz, uyy, uyz, uzz);
      normal = dot(refined[0], refined[1], refined[2], prevN[0], prevN[1], prevN[2]) < 0
        ? [-refined[0], -refined[1], -refined[2]]
        : refined;
      centroid = [rcx, rcy, rcz];
      planeD = -dot(normal[0], normal[1], normal[2], rcx, rcy, rcz);
      totalInliers = refitInliers;
      maxRadiusSq = uMaxRadiusSq;
    }
  }

  return {
    normal,
    d: planeD,
    centroid,
    inlierCount: totalInliers,
    radius: Math.sqrt(maxRadiusSq),
  };
}

/**
 * Compute distances from all points to a plane.
 * Returns signed distances (positive = above plane in normal direction).
 *
 * @param positions Float32Array of [x,y,z, x,y,z, ...] point positions
 * @param plane The plane to compute distances to
 * @returns Float32Array of signed distances, one per point
 */
export function computeDistancesToPlane(
  positions: Float32Array,
  plane: Plane
): Float32Array {
  const pointCount = positions.length / 3;
  const distances = new Float32Array(pointCount);
  const { normal, d } = plane;

  for (let i = 0; i < pointCount; i++) {
    distances[i] = pointToPlaneDistance(
      positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2],
      normal[0], normal[1], normal[2],
      d
    );
  }

  return distances;
}

/**
 * Flip the plane normal (for when the detected normal points "down" instead of "up")
 */
export function flipPlaneNormal(plane: Plane): Plane {
  return {
    ...plane,
    normal: [-plane.normal[0], -plane.normal[1], -plane.normal[2]],
    d: -plane.d,
  };
}

/**
 * Apply a Sim3d transform to a Float32Array of positions.
 * This is used to transform positions before RANSAC detection when there's
 * an unapplied transform in the scene.
 *
 * Transform: x_new = scale * (rotation * x_old) + translation
 *
 * @param positions Float32Array of [x,y,z, x,y,z, ...] point positions
 * @param sim3d The Sim3d transform to apply
 * @returns New Float32Array with transformed positions
 */
export function transformPositions(
  positions: Float32Array,
  sim3d: Sim3d
): Float32Array {
  const transformed = new Float32Array(positions.length);
  const { x: qx, y: qy, z: qz, w: qw } = sim3d.rotation;
  const qLen = Math.hypot(qx, qy, qz, qw);
  const inv = qLen > 0 ? 1 / qLen : 1;
  const x = qx * inv, y = qy * inv, z = qz * inv, w = qw * inv;
  const s = sim3d.scale;

  const m00 = s * (1 - 2 * (y * y + z * z));
  const m01 = s * (2 * (x * y - z * w));
  const m02 = s * (2 * (x * z + y * w));
  const m10 = s * (2 * (x * y + z * w));
  const m11 = s * (1 - 2 * (x * x + z * z));
  const m12 = s * (2 * (y * z - x * w));
  const m20 = s * (2 * (x * z - y * w));
  const m21 = s * (2 * (y * z + x * w));
  const m22 = s * (1 - 2 * (x * x + y * y));

  const tx = sim3d.translation.x;
  const ty = sim3d.translation.y;
  const tz = sim3d.translation.z;

  for (let i = 0; i < positions.length; i += 3) {
    const px = positions[i];
    const py = positions[i + 1];
    const pz = positions[i + 2];
    transformed[i] = m00 * px + m01 * py + m02 * pz + tx;
    transformed[i + 1] = m10 * px + m11 * py + m12 * pz + ty;
    transformed[i + 2] = m20 * px + m21 * py + m22 * pz + tz;
  }

  return transformed;
}
