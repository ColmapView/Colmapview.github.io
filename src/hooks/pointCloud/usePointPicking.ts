/**
 * Hook for point cloud picking (raycasting and click handling).
 */

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import type { PointPickingMode } from '../../store/stores/pointPickingStore';
import { needsMoreSelectedPoints } from '../../store/pointPickingPolicy';
import { syncPointRaycasterThreshold } from '../../utils/threeObjectMutations';
import { requestSceneRender } from '../../utils/sceneRenderInvalidation';
import type { NearestPointResult, Point3DIdLookup, SelectedPointData, ScreenPosition } from './types';

export interface UsePointPickingParams {
  pickingMode: PointPickingMode;
  selectedPointsLength: number;
  pointSize: number;
  targetGeometry: THREE.BufferGeometry | null;
  indexToPoint3DIdRef: React.RefObject<Point3DIdLookup>;
  addSelectedPoint: (point: SelectedPointData, screenPosition?: ScreenPosition) => void;
  setHoveredPoint: (position: THREE.Vector3 | null) => void;
}

export interface UsePointPickingResult {
  pointsRef: React.RefObject<THREE.Points | null>;
  handlePointClick: (event: ThreeEvent<MouseEvent>) => void;
  needsMorePoints: boolean;
}

/**
 * Hook that handles point cloud picking via raycasting.
 *
 * Features:
 * - Manual raycasting throttled to ~12fps for performance
 * - Click handling with nearest point selection
 * - Hover state management
 *
 * @param params - Configuration parameters
 * @returns Refs and handlers for point picking
 */
export function usePointPicking(params: UsePointPickingParams): UsePointPickingResult {
  const {
    pickingMode,
    selectedPointsLength,
    pointSize,
    targetGeometry,
    indexToPoint3DIdRef,
    addSelectedPoint,
    setHoveredPoint,
  } = params;

  const { camera, gl, raycaster } = useThree();
  const pointsRef = useRef<THREE.Points>(null);

  // Manual raycasting state (avoids Three.js auto-raycasting on every pointer move)
  const mouseRef = useRef(new THREE.Vector2());
  const lastHoverTimeRef = useRef(0);
  const hoverDirtyRef = useRef(false);
  const pointerActiveRef = useRef(false);
  const lastCameraMatrixRef = useRef(new THREE.Matrix4());

  // Reusable ref for result (avoid allocations in hot path)
  const resultWorldPosRef = useRef(new THREE.Vector3());
  const lastHoverPosRef = useRef<THREE.Vector3 | null>(null);

  const needsMorePoints = needsMoreSelectedPoints(selectedPointsLength, pickingMode);
  const target = needsMorePoints ? targetGeometry : null;

  // A stationary pointer can hit a different row when the preview is refined.
  // Recoloring retains the same geometry, so it never schedules another cast.
  useLayoutEffect(() => {
    if (!target) return;
    if (pointerActiveRef.current) {
      hoverDirtyRef.current = true;
      requestSceneRender();
    }
    return () => {
      hoverDirtyRef.current = false;
      if (lastHoverPosRef.current !== null) {
        lastHoverPosRef.current = null;
        setHoveredPoint(null);
      }
    };
  }, [target, setHoveredPoint]);

  // Find nearest point from intersections using pre-computed distanceToRay
  const findNearestPoint = useCallback(
    (intersections: THREE.Intersection[]): NearestPointResult | null => {
      const points = pointsRef.current;
      if (!points || intersections.length === 0) return null;

      let closestIdx = -1;
      let closestDist = Infinity;
      let closestWorldPos: THREE.Vector3 | null = null;

      // Must check all intersections - they're sorted by camera distance, not by distanceToRay
      for (let i = 0; i < intersections.length; i++) {
        const hit = intersections[i];
        if (hit.object !== points || hit.index === undefined) continue;

        const dist = hit.distanceToRay ?? Infinity;
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = hit.index;
          closestWorldPos = hit.point;
        }
      }

      if (closestIdx === -1 || !closestWorldPos) return null;
      resultWorldPosRef.current.copy(closestWorldPos);
      return { index: closestIdx, worldPos: resultWorldPosRef.current };
    },
    []
  );

  // DOM event listener for mouse tracking (no raycasting - just stores position)
  useEffect(() => {
    if (!needsMorePoints) {
      pointerActiveRef.current = false;
      return;
    }

    const canvas = gl.domElement;

    function onMouseMove(e: MouseEvent): void {
      const rect = canvas.getBoundingClientRect();
      // Convert to NDC and mark dirty
      mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointerActiveRef.current = true;
      if (pointsRef.current) {
        hoverDirtyRef.current = true;
        requestSceneRender();
      }
    }

    function onMouseLeave(): void {
      hoverDirtyRef.current = false;
      pointerActiveRef.current = false;
      if (lastHoverPosRef.current !== null) {
        lastHoverPosRef.current = null;
        setHoveredPoint(null);
        requestSceneRender();
      }
    }

    canvas.addEventListener('mousemove', onMouseMove, { passive: true });
    canvas.addEventListener('mouseleave', onMouseLeave);

    return () => {
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [needsMorePoints, gl, setHoveredPoint]);

  // Manual raycasting in useFrame - only when dirty and throttled
  useFrame(() => {
    if (!target || !pointsRef.current) return;
    if (pointerActiveRef.current && !lastCameraMatrixRef.current.equals(camera.matrixWorld)) {
      lastCameraMatrixRef.current.copy(camera.matrixWorld);
      hoverDirtyRef.current = true;
    }
    if (!hoverDirtyRef.current) return;

    // Throttle to ~12fps (80ms) - manual raycasting is expensive
    const now = performance.now();
    if (now - lastHoverTimeRef.current < 80) {
      requestSceneRender(80 - (now - lastHoverTimeRef.current));
      return;
    }
    lastHoverTimeRef.current = now;
    hoverDirtyRef.current = false;

    // Manual raycast - only happens when throttle allows
    raycaster.setFromCamera(mouseRef.current, camera);
    const intersections = raycaster.intersectObject(pointsRef.current);

    const result = findNearestPoint(intersections);

    if (result) {
      const lastPos = lastHoverPosRef.current;
      if (lastPos && lastPos.distanceToSquared(result.worldPos) < 0.00000001) return;
      lastHoverPosRef.current = result.worldPos.clone();
      setHoveredPoint(lastHoverPosRef.current);
    } else if (lastHoverPosRef.current !== null) {
      lastHoverPosRef.current = null;
      setHoveredPoint(null);
    }
  });

  // Handle point picking click
  const handlePointClick = useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      if (!target || !pointsRef.current) return;

      event.stopPropagation();

      const result = findNearestPoint(event.intersections);
      if (!result) return;

      const point3DId = indexToPoint3DIdRef.current?.get(result.index);
      if (point3DId === undefined) return;

      const nativeEvent = event.nativeEvent;
      addSelectedPoint(
        {
          position: result.worldPos.clone(),
          point3DId,
        },
        { x: nativeEvent.clientX, y: nativeEvent.clientY }
      );
    },
    [target, addSelectedPoint, findNearestPoint, indexToPoint3DIdRef]
  );

  // Set raycaster threshold - use tighter threshold for better performance
  useEffect(() => {
    if (pickingMode !== 'off') {
      // Tighter threshold = fewer points to check = faster raycasting
      syncPointRaycasterThreshold(raycaster, pointSize * 0.3);
    }
  }, [pickingMode, pointSize, raycaster]);

  return {
    pointsRef,
    handlePointClick,
    needsMorePoints,
  };
}
