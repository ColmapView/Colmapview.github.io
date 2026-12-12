import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import type { ImagePlaneRenderItem } from './cameraFrustumPlaneLayerPolicy';
import type { ImagePlaneCandidate } from './imagePlaneWorkingSet';

/** One untextured draw for the remainder. Picking still uses BatchedPlaneHitTargets. */
export function ImagePlaneFallbacks({ candidates, items, mounted }: {
  candidates: ImagePlaneCandidate[];
  items: ImagePlaneRenderItem[];
  mounted: ImagePlaneCandidate[];
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const matrix = new THREE.Matrix4();
    const scale = new THREE.Vector3();
    for (const { index, size, bounds, frustum } of candidates) {
      scale.set(Math.abs(size.width), Math.abs(size.height), 1);
      mesh.setMatrixAt(index, matrix.compose(bounds.center, frustum.quaternion, scale));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [candidates]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    // The geometry owns this buffer through disposal. Only a different number
    // of instances remounts the mesh and allocates another attribute.
    let colors = mesh.geometry.getAttribute('color');
    if (!(colors instanceof THREE.InstancedBufferAttribute)) {
      colors = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 4), 4)
        .setUsage(THREE.DynamicDrawUsage);
      mesh.geometry.setAttribute('color', colors);
    }
    colors.clearUpdateRanges();
    colors.addUpdateRange(0, items.length * 4);
    const color = new THREE.Color();
    for (let index = 0; index < items.length; index++) {
      const { style } = items[index];
      color.set(style.color);
      colors.setXYZW(index, color.r, color.g, color.b, style.opacity);
    }
    colors.needsUpdate = true;
  }, [items]);

  useLayoutEffect(() => {
    const colors = meshRef.current?.geometry.getAttribute('color');
    if (!(colors instanceof THREE.InstancedBufferAttribute)) return;
    // Only transfer the alpha changes of the old/new working sets during navigation.
    const setOpacity = (index: number, opacity: number) => {
      colors.setW(index, opacity);
      colors.addUpdateRange(index * 4 + 3, 1);
    };
    for (const { index } of mounted) setOpacity(index, 0);
    colors.needsUpdate = true;
    return () => {
      for (const { index } of mounted) setOpacity(index, items[index].style.opacity);
    };
  }, [mounted, items]);

  if (!candidates.length) return null;
  return (
    <instancedMesh key={candidates.length} ref={meshRef} args={[undefined, undefined, candidates.length]}>
      <planeGeometry />
      <meshBasicMaterial vertexColors side={THREE.DoubleSide} transparent opacity={0.2} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  );
}
