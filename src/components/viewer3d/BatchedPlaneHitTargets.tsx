import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { HtmlOverlay as Html } from './shared/HtmlOverlay';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Camera, Image } from '../../types/colmap';
import { getFrustumPlaneSize } from './cameraFrustumViewModel';
import {
  buildCameraHitBvh,
  intersectRayUnitQuad,
  raycastCameraHitBvh,
  writeUnitQuadWorldBounds,
} from './cameraHitBvh';
import { FrustumPlaneHoverCard } from './FrustumPlaneHoverCard';
import { useTrackballDraggingReader } from './trackballControlsApi';
import { useBatchedFrustumInteractions } from './useBatchedFrustumInteractions';
import { composePlaneHitTargetMatrix } from './batchedPlaneHitTargetPolicy';
import { calculateFixedHtmlPosition, getFixedCursorHtmlStyle } from './shared/htmlOverlayStylePolicy';
import { useFrustumHoverCardStoreFacade } from './useFrustumHoverCardStoreFacade';

interface BatchedPlaneHitTargetsProps {
  frustums: {
    image: Image;
    camera: Camera;
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    cameraIndex: number;
    numPoints3D: number;
  }[];
  cameraScale: number;
  selectedImageId: number | null;
  matchedImageIds: Set<number>;
  onHover: (id: number | null) => void;
  onClick: (imageId: number) => void;
  onContextMenu: (imageId: number) => void;
  onLongPress: (imageId: number) => void;
  lastNavigationToImageId: number | null;
  touchMode?: boolean;
}

const tempPosition = new THREE.Vector3();
const tempForward = new THREE.Vector3();
const tempScale = new THREE.Vector3(1, 1, 1);
const invWorldScratch = new THREE.Matrix4();
const localRayScratch = new THREE.Ray();
const worldPointScratch = new THREE.Vector3();

/**
 * CPU-only BVH hit target for pinhole cameras.
 * Replaces the GPU-backed invisible InstancedMesh so large reconstructions
 * pay zero GPU matrix uploads, zero invisible triangle rasterization, and
 * O(log N) hover / click / right-click picking.
 */
export function BatchedPlaneHitTargets({
  frustums,
  cameraScale,
  selectedImageId,
  matchedImageIds,
  onHover,
  onClick,
  onContextMenu,
  onLongPress,
  lastNavigationToImageId,
  touchMode = false,
}: BatchedPlaneHitTargetsProps) {
  const { multiCamera } = useFrustumHoverCardStoreFacade();
  const objectRef = useRef<THREE.Object3D>(null);
  const selectedImageIdRef = useRef<number | null>(selectedImageId);
  useLayoutEffect(() => {
    selectedImageIdRef.current = selectedImageId;
  }, [selectedImageId]);

  const isDragging = useTrackballDraggingReader();
  const { tooltipData, tooltipFrustum, interactionHandlers } = useBatchedFrustumInteractions({
    frustums,
    selectedImageId,
    touchMode,
    isDragging,
    onHover,
    onClick,
    onContextMenu,
    onLongPress,
  });

  const { matrices, bvh } = useMemo(() => {
    const count = frustums.length;
    const matList: THREE.Matrix4[] = new Array(count);
    const bounds = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const frustum = frustums[i];
      const planeSize = getFrustumPlaneSize(frustum.camera, cameraScale);
      const matrix = new THREE.Matrix4();
      composePlaneHitTargetMatrix({
        matrix,
        targetPosition: tempPosition,
        targetForward: tempForward,
        targetScale: tempScale,
        frustumPosition: frustum.position,
        frustumQuaternion: frustum.quaternion,
        planeSize,
        isSelected: false,
        touchMode,
      });
      matList[i] = matrix;
      writeUnitQuadWorldBounds(matrix, bounds, i * 6);
    }
    return { matrices: matList, bvh: buildCameraHitBvh(bounds, count) };
  }, [frustums, cameraScale, touchMode]);

  const bvhRaycast = useCallback((
    raycaster: THREE.Raycaster,
    intersects: THREE.Intersection[],
  ) => {
    const target = objectRef.current;
    if (!target || bvh.count === 0) return;

    // Transform the world ray into this object's local coordinate frame (handles Sim3D transforms).
    invWorldScratch.copy(target.matrixWorld).invert();
    localRayScratch.copy(raycaster.ray).applyMatrix4(invWorldScratch);
    const skipId = selectedImageIdRef.current;

    const hit = raycastCameraHitBvh(bvh, localRayScratch, 0, Infinity, (index, closestDist) => {
      const frustum = frustums[index];
      if (!frustum || frustum.image.imageId === skipId) return Infinity;
      return intersectRayUnitQuad(localRayScratch, matrices[index], 0, closestDist);
    });
    if (!hit) return;

    localRayScratch.at(hit.distance, worldPointScratch).applyMatrix4(target.matrixWorld);
    const worldDist = raycaster.ray.origin.distanceTo(worldPointScratch);
    if (worldDist < raycaster.near || worldDist > raycaster.far) return;

    intersects.push({
      distance: worldDist,
      point: worldPointScratch.clone(),
      object: target,
      instanceId: hit.instanceId,
    });
  }, [bvh, frustums, matrices]);

  if (frustums.length === 0) return null;

  return (
    <>
      <object3D
        ref={objectRef}
        raycast={bvhRaycast}
        {...(interactionHandlers as unknown as Record<string, (e: ThreeEvent<PointerEvent & MouseEvent>) => void>)}
      />
      {!touchMode && tooltipData !== null && tooltipFrustum && (
        <Html
          style={getFixedCursorHtmlStyle(tooltipData)}
          calculatePosition={calculateFixedHtmlPosition}
        >
          <FrustumPlaneHoverCard
            imageName={tooltipFrustum.image.name}
            imageId={tooltipFrustum.image.imageId}
            cameraId={tooltipFrustum.image.cameraId}
            multiCamera={multiCamera}
            numPoints3D={tooltipFrustum.numPoints3D}
            isSelected={false}
            isMatched={matchedImageIds.has(tooltipFrustum.image.imageId)}
            wouldGoBack={tooltipFrustum.image.imageId === lastNavigationToImageId}
            cameraProjection="orthographic"
          />
        </Html>
      )}
    </>
  );
}
