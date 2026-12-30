import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';

export interface BillboardGroupProps {
  position?: [number, number, number] | THREE.Vector3;
  follow?: boolean;
  children?: ReactNode;
}

/**
 * Lightweight in-repo replacement for @react-three/drei's <Billboard follow>.
 */
export function BillboardGroup({ position, follow = true, children }: BillboardGroupProps) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame(({ camera }) => {
    const group = groupRef.current;
    if (!group || !follow) return;
    if (group.parent) {
      group.parent.getWorldQuaternion(group.quaternion);
      group.quaternion.invert().multiply(camera.quaternion);
    } else {
      group.quaternion.copy(camera.quaternion);
    }
  });

  return (
    <group ref={groupRef} position={position}>
      {children}
    </group>
  );
}
