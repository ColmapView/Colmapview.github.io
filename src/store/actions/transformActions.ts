/**
 * Transform Actions
 *
 * Coordinates cross-store operations for Sim3D transform management.
 * These actions replace direct cross-store access in transformStore with explicit coordination.
 */

import type { Sim3d, TransformPreset } from '../../types/sim3d.js';
import type { BoundingBox } from '../../wasm/types';
import {
  createIdentityEuler,
  createSim3dFromEuler,
  sim3dToEuler,
  composeSim3d,
  inverseSim3d,
  computeCenterAtOrigin,
  computeNormalizeScale,
  transformPoint,
  transformReconstruction,
  isIdentityEuler,
} from '../../utils/sim3dTransforms.js';
import { useReconstructionStore } from '../reconstructionStore.js';
import { useTransformStore } from '../stores/transformStore.js';
import { usePointPickingStore } from '../stores/pointPickingStore.js';
import { useFloorPlaneStore } from '../stores/floorPlaneStore.js';
import { isReconstructionSnapshot } from '../../wasm/reconstructionService';
import { useNotificationStore } from '../stores/notificationStore';

/**
 * Apply a transform preset to the scene.
 * Coordinates between transform store and reconstruction store.
 *
 * @param preset - The preset to apply: 'identity', 'centerAtOrigin', or 'normalizeScale'
 * @returns true if preset was applied, false if no reconstruction is loaded
 */
function transformBoundingBox(sim3d: Sim3d, bbox: BoundingBox): BoundingBox {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const x of [bbox.minX, bbox.maxX]) {
    for (const y of [bbox.minY, bbox.maxY]) {
      for (const z of [bbox.minZ, bbox.maxZ]) {
        const [tx, ty, tz] = transformPoint(sim3d, [x, y, z]);
        if (tx < minX) minX = tx;
        if (tx > maxX) maxX = tx;
        if (ty < minY) minY = ty;
        if (ty > maxY) maxY = ty;
        if (tz < minZ) minZ = tz;
        if (tz > maxZ) maxZ = tz;
      }
    }
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

export function applyTransformPreset(preset: TransformPreset): boolean {
  const { reconstruction, wasmReconstruction } = useReconstructionStore.getState();
  if (!reconstruction) return false;

  const transformStore = useTransformStore.getState();
  const currentTransform = transformStore.transform;

  if (preset === 'identity') {
    transformStore.setTransform(createIdentityEuler());
    return true;
  }

  const isPointCloudOnly = reconstruction.images.size === 0;
  const rawBoundingBox = isPointCloudOnly
    ? wasmReconstruction?.getBoundingBox?.() ?? null
    : null;

  // Check if there's already a transform applied
  const hasCurrentTransform = !isIdentityEuler(currentTransform);

  if (hasCurrentTransform) {
    // Transform the reconstruction with the current transform first
    // so the preset is computed based on the current scene state
    const currentSim3d = createSim3dFromEuler(currentTransform);
    // When images exist, presets use camera centers only; avoid realizing the full point cloud.
    // For point-cloud-only reconstructions, preserve points3D and transform fallback bounding box.
    const sourceReconstruction = isPointCloudOnly
      ? reconstruction
      : { ...reconstruction, points3D: new Map() };
    const transformedReconstruction = transformReconstruction(currentSim3d, sourceReconstruction);
    const transformedBoundingBox = rawBoundingBox
      ? transformBoundingBox(currentSim3d, rawBoundingBox)
      : null;

    // Compute the preset based on the transformed state
    const presetSim3d = preset === 'centerAtOrigin'
      ? computeCenterAtOrigin(transformedReconstruction, transformedBoundingBox)
      : computeNormalizeScale(transformedReconstruction, undefined, undefined, undefined, undefined, transformedBoundingBox);

    // Compose: presetSim3d * currentSim3d (apply current first, then preset)
    const combinedSim3d = composeSim3d(presetSim3d, currentSim3d);
    transformStore.setTransform(sim3dToEuler(combinedSim3d));
  } else {
    // No current transform, just apply the preset directly
    const sim3d = preset === 'centerAtOrigin'
      ? computeCenterAtOrigin(reconstruction, rawBoundingBox)
      : computeNormalizeScale(reconstruction, undefined, undefined, undefined, undefined, rawBoundingBox);
    transformStore.setTransform(sim3dToEuler(sim3d));
  }

  return true;
}

/**
 * Apply the current transform to the reconstruction data permanently.
 * This modifies the underlying data and resets the visual transform.
 *
 * @returns true if transform was applied, false if no reconstruction is loaded
 */
export function applyTransformToData(): boolean | Promise<boolean> {
  const reconstructionStore = useReconstructionStore.getState();
  const { reconstruction, wasmReconstruction } = reconstructionStore;
  if (!reconstruction) return false;

  const transformStore = useTransformStore.getState();
  const { transform, splatTransform } = transformStore;

  if (isReconstructionSnapshot(wasmReconstruction)) {
    return wasmReconstruction.transform(transform).then(snapshot => {
      if (useReconstructionStore.getState().wasmReconstruction !== wasmReconstruction) return false;
      reconstructionStore.setWasmReconstruction(snapshot);
      reconstructionStore.setReconstruction(snapshot.reconstruction, { edited: true });
      reconstructionStore.invalidateSfmExtendability('Scene transform was applied; re-run SfM from scratch to extend.');
      if (!isIdentityEuler(transform)) {
        const currentSplatTransform = useTransformStore.getState().splatTransform;
        const nextSplatTransform = composeSim3d(createSim3dFromEuler(transform), createSim3dFromEuler(currentSplatTransform));
        transformStore.setSplatTransform(sim3dToEuler(nextSplatTransform));
      }
      const liveTransform = useTransformStore.getState().transform;
      if (liveTransform === transform) transformStore.resetTransform();
      else {
        // Keep a newer visual adjustment in the same world frame after baking the captured transform.
        const remainder = composeSim3d(createSim3dFromEuler(liveTransform), inverseSim3d(createSim3dFromEuler(transform)));
        transformStore.setTransform(sim3dToEuler(remainder));
      }
      useFloorPlaneStore.getState().setDetectedPlane(null);
      useFloorPlaneStore.getState().setPointDistances(null);
      return true;
    }).catch(error => {
      if (useReconstructionStore.getState().wasmReconstruction === wasmReconstruction) {
        useNotificationStore.getState().addNotification('warning', `Transform failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      return false;
    });
  }

  const sim3d = createSim3dFromEuler(transform);
  const transformed = transformReconstruction(sim3d, reconstruction, wasmReconstruction);

  // Realize 2D points from WASM into the JS image records before dropping the
  // wrapper. Points2D coordinates are image-plane, so the Sim3D transform
  // doesn't touch them — but without this the reconstruction becomes
  // self-inconsistent (points3D tracks reference image_id/point2D_idx while
  // images have empty points2D arrays), which later breaks export (pycolmap
  // throws IndexError on load).
  if (wasmReconstruction) {
    for (const [imageId, image] of transformed.images) {
      if (image.points2D.length === 0) {
        const points2D = wasmReconstruction.getImagePoints2DArray(imageId);
        if (points2D.length > 0) {
          transformed.images.set(imageId, { ...image, points2D });
        }
      }
    }
    reconstructionStore.setWasmReconstruction(null);
  }

  reconstructionStore.setReconstruction(transformed, { edited: true });
  reconstructionStore.invalidateSfmExtendability('Scene transform was applied; re-run SfM from scratch to extend.');
  if (!isIdentityEuler(transform)) {
    const nextSplatTransform = composeSim3d(sim3d, createSim3dFromEuler(splatTransform));
    transformStore.setSplatTransform(sim3dToEuler(nextSplatTransform));
  }
  transformStore.resetTransform();

  // Floor plane data (normal, offset, per-point distances) was computed in the
  // old coordinate frame and is now stale. Drop it; user re-runs detection if
  // needed.
  const floorStore = useFloorPlaneStore.getState();
  floorStore.setDetectedPlane(null);
  floorStore.setPointDistances(null);

  return true;
}

/**
 * Reset the transform with proper cleanup of related state.
 * Clears both the transform and any point picking state.
 */
export function resetTransformWithCleanup(): void {
  // Reset transform to identity
  useTransformStore.getState().resetTransform();

  // Clear point picking state (used for origin/scale/align operations)
  usePointPickingStore.getState().reset();
}

/**
 * Get the current transform for external use.
 */
export function getCurrentTransform(): ReturnType<typeof useTransformStore.getState>['transform'] {
  return useTransformStore.getState().transform;
}
