import * as THREE from 'three';
import type { Sim3d } from '../types/sim3d';
import type { Reconstruction } from '../types/colmap';
import type { BoundingBox } from '../types/boundingBox';
import { getImageWorldPosition } from './colmapTransforms';
import { median } from './mathUtils';

function isValidBoundingBox(bbox: BoundingBox | null | undefined): bbox is BoundingBox {
  if (!bbox) return false;
  const { minX, minY, minZ, maxX, maxY, maxZ } = bbox;
  return (
    Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(minZ) &&
    Number.isFinite(maxX) && Number.isFinite(maxY) && Number.isFinite(maxZ) &&
    minX <= maxX && minY <= maxY && minZ <= maxZ
  );
}

function identitySim3d(): Sim3d {
  return {
    scale: 1,
    rotation: new THREE.Quaternion(),
    translation: new THREE.Vector3(),
  };
}

/**
 * Compute transform to center reconstruction at origin.
 * Uses median of camera positions for robustness to outliers, falling back to
 * points3D or the provided bounding box for point-cloud-only reconstructions.
 */
export function computeCenterAtOrigin(
  reconstruction: Reconstruction,
  fallbackBoundingBox?: BoundingBox | null
): Sim3d {
  const coordsX: number[] = [];
  const coordsY: number[] = [];
  const coordsZ: number[] = [];

  for (const image of reconstruction.images.values()) {
    const pos = getImageWorldPosition(image);
    if (Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)) {
      coordsX.push(pos.x);
      coordsY.push(pos.y);
      coordsZ.push(pos.z);
    }
  }

  if (coordsX.length === 0 && reconstruction.points3D) {
    for (const point3D of reconstruction.points3D.values()) {
      const [px, py, pz] = point3D.xyz;
      if (Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz)) {
        coordsX.push(px);
        coordsY.push(py);
        coordsZ.push(pz);
      }
    }
  }

  if (coordsX.length === 0) {
    if (isValidBoundingBox(fallbackBoundingBox)) {
      const centerX = (fallbackBoundingBox.minX + fallbackBoundingBox.maxX) / 2;
      const centerY = (fallbackBoundingBox.minY + fallbackBoundingBox.maxY) / 2;
      const centerZ = (fallbackBoundingBox.minZ + fallbackBoundingBox.maxZ) / 2;
      return {
        scale: 1,
        rotation: new THREE.Quaternion(),
        translation: new THREE.Vector3(-centerX || 0, -centerY || 0, -centerZ || 0),
      };
    }
    return identitySim3d();
  }

  const centerX = median(coordsX);
  const centerY = median(coordsY);
  const centerZ = median(coordsZ);

  return {
    scale: 1,
    rotation: new THREE.Quaternion(),
    translation: new THREE.Vector3(-centerX || 0, -centerY || 0, -centerZ || 0),
  };
}

/**
 * Compute transform to normalize scale (fit scene to specified extent).
 * Uses percentile-based bounding box for robustness, falling back to points3D
 * or the provided bounding box when images are absent.
 *
 * Reference: colmap/scene/reconstruction.cc Normalize()
 */
export function computeNormalizeScale(
  reconstruction: Reconstruction,
  extent = 10,
  minPercentile = 0.1,
  maxPercentile = 0.9,
  useImages = true,
  fallbackBoundingBox?: BoundingBox | null
): Sim3d {
  if (!Number.isFinite(extent) || extent <= 0) {
    return identitySim3d();
  }

  const coordsX: number[] = [];
  const coordsY: number[] = [];
  const coordsZ: number[] = [];

  if (useImages) {
    for (const image of reconstruction.images.values()) {
      const pos = getImageWorldPosition(image);
      if (Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)) {
        coordsX.push(pos.x);
        coordsY.push(pos.y);
        coordsZ.push(pos.z);
      }
    }
  }

  if (coordsX.length === 0 && reconstruction.points3D) {
    for (const point3D of reconstruction.points3D.values()) {
      const [px, py, pz] = point3D.xyz;
      if (Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz)) {
        coordsX.push(px);
        coordsY.push(py);
        coordsZ.push(pz);
      }
    }
  }

  let minX: number;
  let maxX: number;
  let minY: number;
  let maxY: number;
  let minZ: number;
  let maxZ: number;

  if (coordsX.length > 0) {
    minX = percentile(coordsX, minPercentile);
    maxX = percentile(coordsX, maxPercentile);
    minY = percentile(coordsY, minPercentile);
    maxY = percentile(coordsY, maxPercentile);
    minZ = percentile(coordsZ, minPercentile);
    maxZ = percentile(coordsZ, maxPercentile);
  } else if (isValidBoundingBox(fallbackBoundingBox)) {
    minX = fallbackBoundingBox.minX;
    maxX = fallbackBoundingBox.maxX;
    minY = fallbackBoundingBox.minY;
    maxY = fallbackBoundingBox.maxY;
    minZ = fallbackBoundingBox.minZ;
    maxZ = fallbackBoundingBox.maxZ;
  } else {
    return identitySim3d();
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const centerZ = (minZ + maxZ) / 2;

  const diagonal = Math.sqrt(
    Math.pow(maxX - minX, 2) + Math.pow(maxY - minY, 2) + Math.pow(maxZ - minZ, 2)
  );

  const scale = Number.isFinite(diagonal) && diagonal > 1e-6 ? extent / diagonal : 1;

  return {
    scale,
    rotation: new THREE.Quaternion(),
    translation: new THREE.Vector3(-centerX * scale, -centerY * scale, -centerZ * scale),
  };
}

function percentile(arr: number[], p: number): number {
  const sorted = arr.toSorted((a, b) => a - b);
  const idx = p * (sorted.length - 1);
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return sorted[lower];
  return sorted[lower] * (upper - idx) + sorted[upper] * (idx - lower);
}
