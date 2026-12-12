import * as THREE from 'three';
import type { DatasetManager } from '../../dataset';
import { SIZE } from '../../theme';
import { COS_90_DEG, MAX_IMAGE_PLANE_TEXTURES, MAX_NEARBY_IMAGE_PLANE_BITMAPS } from './cameraFrustumConstants';
import { getFrustumPlaneSize, type CameraFrustumItem, type FrustumPlaneSize } from './cameraFrustumGeometry';
import type { ImagePlaneRenderItem } from './cameraFrustumPlaneLayerPolicy';
import { getFrustumPlaneViewAngleOk } from './frustumPlaneViewCullingPolicy';

const PREFETCH_VIEW_SCALE = 1.15;

export interface ImagePlaneCandidate {
  frustum: CameraFrustumItem;
  index: number;
  knownMissing: boolean;
  size: FrustumPlaneSize;
  bounds: THREE.Sphere;
  forward: THREE.Vector3;
}

/** Geometry and media bindings stay stable across metric batches and opacity changes. */
export function buildImagePlaneCandidates(
  frustums: CameraFrustumItem[],
  scale: number,
  dataset: Pick<DatasetManager, 'isImageKnownMissing'>,
  selectedImageId: number | null,
): ImagePlaneCandidate[] {
  const candidates: ImagePlaneCandidate[] = [];
  for (const frustum of frustums) {
    const { image, camera, position, quaternion } = frustum;
    if (image.imageId === selectedImageId) continue;
    const size = getFrustumPlaneSize(camera, scale);
    const center = new THREE.Vector3(size.offsetX, size.offsetY, size.depth).applyQuaternion(quaternion).add(position);
    const bounds = new THREE.Sphere(center, Math.hypot(size.width, size.height) / 2);
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
    const knownMissing = dataset.isImageKnownMissing(image.name);
    candidates.push({ frustum, index: candidates.length, knownMissing, size, bounds, forward });
  }
  return candidates;
}

export interface ImagePlaneWorkingSet {
  visible: ImagePlaneCandidate[];
  nearby: ImagePlaneCandidate[];
}

// Keep only the best K. The common case for large scenes is a single comparison
// and no allocation, not a sort of every camera in the reconstruction.
function offer(planes: ImagePlaneCandidate[], scores: number[], limit: number, plane: ImagePlaneCandidate, score: number) {
  if (planes.length === limit && score <= scores[limit - 1]) return;
  let index = Math.min(planes.length, limit - 1);
  while (index > 0 && score > scores[index - 1]) {
    scores[index] = scores[index - 1];
    planes[index] = planes[index - 1];
    index--;
  }
  scores[index] = score;
  planes[index] = plane;
}

/** The selected pinhole or photosphere is rendered separately, even off screen. */
export function selectImagePlaneWorkingSet(
  candidates: ImagePlaneCandidate[],
  items: ImagePlaneRenderItem[],
  viewFromLocal: THREE.Matrix4,
  projection: THREE.Matrix4,
  viewportHeight: number,
  selectedImageId: number | null,
  hoveredImageId: number | null,
): ImagePlaneWorkingSet {
  const visible: ImagePlaneCandidate[] = [];
  const nearby: ImagePlaneCandidate[] = [];
  const visibleScores: number[] = [];
  const nearbyScores: number[] = [];
  const limit = MAX_IMAGE_PLANE_TEXTURES - Number(selectedImageId !== null);
  const clip = new THREE.Matrix4().multiplyMatrices(projection, viewFromLocal);
  const viewport = new THREE.Frustum().setFromProjectionMatrix(clip);
  const overscan = new THREE.Matrix4().makeScale(1 / PREFETCH_VIEW_SCALE, 1 / PREFETCH_VIEW_SCALE, 1);
  const margin = new THREE.Frustum().setFromProjectionMatrix(overscan.multiply(clip));
  const eye = new THREE.Vector3().setFromMatrixPosition(viewFromLocal.clone().invert());
  const pixelScale = viewportHeight * Math.abs(projection.elements[5]) * viewFromLocal.getMaxScaleOnAxis();
  const direction = new THREE.Vector3();
  const projected = new THREE.Vector4();

  for (const plane of candidates) {
    const { bounds, frustum, forward, size } = plane;
    const id = frustum.image.imageId;
    if (id === selectedImageId || plane.knownMissing || items[plane.index].style.opacity <= 0
      || !bounds.radius || !margin.intersectsSphere(bounds)) continue;
    const { x, y, z } = bounds.center;
    projected.set(x, y, z, 1).applyMatrix4(clip);
    if (projected.w <= 0) continue;
    const pixels = pixelScale * bounds.radius / projected.w;
    if (id !== hoveredImageId && pixels < SIZE.minImagePlanePixels) continue;
    const distance = direction.subVectors(frustum.position, eye).length();
    if (!getFrustumPlaneViewAngleOk({
      isSelected: false,
      distanceToCamera: distance,
      closeDistance: size.depth * 3,
      dotProduct: distance ? direction.dot(forward) / distance : 1,
      cullAngleThreshold: COS_90_DEG,
    })) continue;

    // Prefer large previews near the center. Distance breaks ties in orthographic views.
    const centerDistanceSq = (projected.x ** 2 + projected.y ** 2) / projected.w ** 2;
    const score = id === hoveredImageId ? Infinity
      : pixels / (1 + centerDistanceSq * 0.25) + size.depth / (size.depth + distance);
    if (viewport.intersectsSphere(bounds)) offer(visible, visibleScores, limit, plane, score);
    else offer(nearby, nearbyScores, MAX_NEARBY_IMAGE_PLANE_BITMAPS, plane, score);
  }
  return { visible, nearby };
}
