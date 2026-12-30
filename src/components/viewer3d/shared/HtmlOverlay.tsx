import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

export interface HtmlOverlayProps {
  position?: [number, number, number] | THREE.Vector3;
  style?: CSSProperties;
  calculatePosition?: (
    el: THREE.Object3D,
    camera: THREE.Camera,
    size: { width: number; height: number },
  ) => [number, number];
  children?: ReactNode;
}

const _worldPos = new THREE.Vector3();

function defaultCalculatePosition(
  el: THREE.Object3D,
  camera: THREE.Camera,
  size: { width: number; height: number },
): [number, number] {
  _worldPos.setFromMatrixPosition(el.matrixWorld);
  _worldPos.project(camera);
  const widthHalf = size.width / 2;
  const heightHalf = size.height / 2;
  return [_worldPos.x * widthHalf + widthHalf, -(_worldPos.y * heightHalf) + heightHalf];
}

/**
 * Lightweight in-repo replacement for @react-three/drei's <Html> covering
 * the viewer's fixed-cursor overlays and 3D-projected context menus.
 */
export function HtmlOverlay({
  position,
  style,
  calculatePosition = defaultCalculatePosition,
  children,
}: HtmlOverlayProps) {
  const { gl, camera, size } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const elRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<Root | null>(null);
  const posKeyRef = useRef('');

  useEffect(() => {
    const div = document.createElement('div');
    div.style.position = 'absolute';
    div.style.top = '0';
    div.style.left = '0';
    div.style.pointerEvents = 'none';
    div.style.transformOrigin = 'top left';
    const target = gl.domElement.parentElement ?? document.body;
    target.appendChild(div);
    const root = createRoot(div);
    elRef.current = div;
    rootRef.current = root;
    posKeyRef.current = '';
    return () => {
      elRef.current = null;
      rootRef.current = null;
      queueMicrotask(() => root.unmount());
      if (div.parentNode) div.parentNode.removeChild(div);
    };
  }, [gl.domElement]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.render(<div style={style}>{children}</div>);
    const group = groupRef.current;
    const div = elRef.current;
    if (group && div) {
      const [x, y] = calculatePosition(group, camera, size);
      const transform = `translate3d(${x}px, ${y}px, 0)`;
      if (transform !== posKeyRef.current) {
        posKeyRef.current = transform;
        div.style.transform = transform;
      }
    }
  }, [calculatePosition, camera, children, size, style]);

  useFrame(() => {
    const group = groupRef.current;
    const div = elRef.current;
    if (!group || !div) return;
    const [x, y] = calculatePosition(group, camera, size);
    const transform = `translate3d(${x}px, ${y}px, 0)`;
    if (transform !== posKeyRef.current) {
      posKeyRef.current = transform;
      div.style.transform = transform;
    }
  });

  return <group ref={groupRef} position={position} />;
}
