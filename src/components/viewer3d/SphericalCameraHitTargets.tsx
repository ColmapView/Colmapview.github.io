import { useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { ImageId } from '../../types/colmap';
import type { CameraFrustumItem } from './cameraFrustumGeometry';
import {
  buildCameraHitBvh,
  intersectRaySphere,
  raycastCameraHitBvh,
  writeSphereWorldBounds,
} from './cameraHitBvh';
import { resolveSphericalHitTargetImageId } from './sphericalHitTargetPolicy';
import { useSphericalCameraHitTargetTouchInteractions } from './useSphericalCameraHitTargetTouchInteractions';

interface SphericalCameraHitTargetsProps {
  frustums: CameraFrustumItem[];
  cameraScale: number;
  onHover: (id: ImageId | null) => void;
  onClick: (imageId: ImageId) => void;
  onContextMenu: (imageId: ImageId) => void;
  onLongPress: (imageId: ImageId) => void;
  touchMode: boolean;
}

const invWorldScratch = new THREE.Matrix4();
const localRayScratch = new THREE.Ray();
const worldPointScratch = new THREE.Vector3();

/**
 * CPU-only BVH hit target for spherical (EQUIRECTANGULAR) cameras.
 * Replaces the GPU-backed InstancedMesh with zero GPU geometry/matrix upload
 * and O(log N) ray-sphere intersection.
 */
export function SphericalCameraHitTargets({
  frustums,
  cameraScale,
  onHover,
  onClick,
  onContextMenu,
  onLongPress,
  touchMode,
}: SphericalCameraHitTargetsProps) {
  const { onPointerDown, onPointerUp } = useSphericalCameraHitTargetTouchInteractions({
    frustums,
    touchMode,
    onContextMenu,
    onLongPress,
  });

  const objectRef = useRef<THREE.Object3D>(null);
  const bvh = useMemo(() => {
    const count = frustums.length;
    const bounds = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      writeSphereWorldBounds(frustums[i].position, cameraScale, bounds, i * 6);
    }
    return buildCameraHitBvh(bounds, count);
  }, [frustums, cameraScale]);

  const bvhRaycast = useCallback((
    raycaster: THREE.Raycaster,
    intersects: THREE.Intersection[],
  ) => {
    const target = objectRef.current;
    if (!target || bvh.count === 0) return;

    invWorldScratch.copy(target.matrixWorld).invert();
    localRayScratch.copy(raycaster.ray).applyMatrix4(invWorldScratch);

    const hit = raycastCameraHitBvh(bvh, localRayScratch, 0, Infinity, (index, closestDist) => {
      const f = frustums[index];
      if (!f) return Infinity;
      return intersectRaySphere(localRayScratch, f.position, cameraScale, 0, closestDist);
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
  }, [bvh, frustums, cameraScale]);

  if (frustums.length === 0) return null;

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    const imageId = resolveSphericalHitTargetImageId(frustums, e.instanceId);
    if (imageId === null) return;
    e.stopPropagation();
    onHover(imageId);
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    const imageId = resolveSphericalHitTargetImageId(frustums, e.instanceId);
    if (imageId === null) return;
    e.stopPropagation();
    onHover(imageId);
  };

  const handlePointerOut = () => onHover(null);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (touchMode) {
      e.stopPropagation();
      return;
    }
    const imageId = resolveSphericalHitTargetImageId(frustums, e.instanceId);
    if (imageId === null) return;
    e.stopPropagation();
    onClick(imageId);
  };

  const handleContextMenu = (e: ThreeEvent<MouseEvent>) => {
    const imageId = resolveSphericalHitTargetImageId(frustums, e.instanceId);
    if (imageId === null) return;
    e.stopPropagation();
    e.nativeEvent.preventDefault();
    e.nativeEvent.stopPropagation();
    onContextMenu(imageId);
  };

  return (
    <object3D
      ref={objectRef}
      raycast={bvhRaycast}
      onPointerOver={handlePointerOver}
      onPointerMove={handlePointerMove}
      onPointerOut={handlePointerOut}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    />
  );
}
