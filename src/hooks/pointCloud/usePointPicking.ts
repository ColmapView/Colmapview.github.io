/**
 * Hook for point cloud picking (raycasting and click handling).
 */

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import type { PointPickingMode } from '../../store/stores/pointPickingStore';
import { needsMoreSelectedPoints } from '../../store/core/pointPickingPolicy';
import { syncPointRaycasterThreshold } from '../../utils/threeObjectMutations';
import { requestSceneRender } from '../../utils/sceneRenderInvalidation';
import type { Point3DIdLookup, SelectedPointData, ScreenPosition } from './types';

export interface UsePointPickingParams {
  pickingMode: PointPickingMode;
  selectedPointsLength: number;
  pointSize: number;
  targetGeometry: THREE.BufferGeometry | null;
  /** Local XYZ after baked edits, in the same row order as the installed geometry and IDs. */
  precisePositions?: Float64Array | null;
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
    precisePositions,
    indexToPoint3DIdRef,
    addSelectedPoint,
    setHoveredPoint,
  } = params;

  const { camera, gl, raycaster } = useThree();
  const pointsRef = useRef<THREE.Points>(null);
  const installedTargetRef = useRef<THREE.BufferGeometry | null>(null);

  // Manual raycasting state (avoids Three.js auto-raycasting on every pointer move)
  const mouseRef = useRef(new THREE.Vector2());
  const lastHoverTimeRef = useRef(0);
  const hoverDirtyRef = useRef(false);
  const pointerActiveRef = useRef(false);
  const lastViewRef = useRef<{
    camera: THREE.Matrix4;
    projection: THREE.Matrix4;
    model: THREE.Matrix4;
  } | null>(null);

  // Manual raycast - only happens when throttle allows
  const updateRaycasterThreshold = useCallback((points: THREE.Points | null) => {
    const viewportHeight = Math.max(1, gl.domElement.clientHeight || gl.domElement.getBoundingClientRect().height || 1);
    const pixelRadius = Math.max(pointSize * 0.5, 1.5);
    let worldUnitsPerPixel: number;
    if (camera instanceof THREE.OrthographicCamera) {
      const zoom = Number.isFinite(camera.zoom) && camera.zoom > 0 ? camera.zoom : 1;
      worldUnitsPerPixel = Math.abs(camera.top - camera.bottom) / (zoom * viewportHeight);
    } else if (camera instanceof THREE.PerspectiveCamera) {
      const sphere = points?.geometry?.boundingSphere;
      const distance = sphere
        ? Math.max(0.01, camera.position.distanceTo(sphere.center))
        : Math.max(0.01, camera.position.length());
      const halfFovRad = THREE.MathUtils.degToRad(camera.fov) * 0.5;
      worldUnitsPerPixel = (2 * distance * Math.tan(halfFovRad)) / viewportHeight;
    } else {
      worldUnitsPerPixel = pointSize * 0.3 / pixelRadius;
    }
    const threshold = Math.max(1e-4, pixelRadius * worldUnitsPerPixel);
    syncPointRaycasterThreshold(raycaster, threshold);
  }, [camera, gl, pointSize, raycaster]);
  // Only copies of this scratch result can escape to the store.
  const hitRef = useRef<SelectedPointData | null>(null);
  const lastHoverPosRef = useRef<THREE.Vector3 | null>(null);

  const needsMorePoints = needsMoreSelectedPoints(selectedPointsLength, pickingMode);
  const target = needsMorePoints ? targetGeometry : null;

  // A stationary pointer can hit a different row when the preview is refined.
  // Recoloring retains the same geometry, so it never schedules another cast.
  useLayoutEffect(() => {
    if (!target) return;
    installedTargetRef.current = target;
    if (pointerActiveRef.current) {
      hoverDirtyRef.current = true;
      requestSceneRender();
    }
    return () => {
      installedTargetRef.current = null;
      hoverDirtyRef.current = false;
      if (lastHoverPosRef.current !== null) {
        lastHoverPosRef.current = null;
        setHoveredPoint(null);
      }
    };
  }, [target, precisePositions, pickingMode, pointSize, setHoveredPoint]);

  const getPickTarget = useCallback(() => {
    const points = pointsRef.current;
    // An old handler must not resolve its row against a replacement page's IDs.
    if (!target || installedTargetRef.current !== target || points?.geometry !== target) return null;
    // The pending model transform lives on a parent and may not have drawn yet.
    points.updateWorldMatrix(true, false);
    return points;
  }, [target]);

  const findNearestPoint = useCallback(
    (points: THREE.Points, intersections: THREE.Intersection[]): SelectedPointData | null => {
      if (!intersections.length) return null;
      let closestIdx = -1;
      let closestDist = Infinity;

      // Must check all intersections - they're sorted by camera distance, not by distanceToRay
      for (let i = 0; i < intersections.length; i++) {
        const hit = intersections[i];
        if (hit.object !== points || hit.index === undefined) continue;

        const dist = hit.distanceToRay ?? Infinity;
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = hit.index;
        }
      }

      if (closestIdx < 0) return null;
      const positions = points.geometry.getAttribute('position');
      if (closestIdx >= positions.count || (precisePositions && precisePositions.length !== positions.count * 3)) {
        return null;
      }
      const point3DId = indexToPoint3DIdRef.current.get(closestIdx);
      if (point3DId === undefined) return null;

      // Three's hit.point is on the ray, not the vertex. Read the selected row
      // before applying the model transform, preserving paged source doubles.
      const result = hitRef.current ??= { point3DId, position: new THREE.Vector3() };
      result.point3DId = point3DId;
      if (precisePositions) result.position.fromArray(precisePositions, closestIdx * 3);
      else result.position.fromBufferAttribute(positions, closestIdx);
      result.position.applyMatrix4(points.matrixWorld);
      return result;
    },
    [indexToPoint3DIdRef, precisePositions]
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
    if (!pointerActiveRef.current) return;
    const points = getPickTarget();
    if (!points) return;

    camera.updateWorldMatrix(true, false);
    const view = lastViewRef.current ??= {
      camera: new THREE.Matrix4(), projection: new THREE.Matrix4(), model: new THREE.Matrix4(),
    };
    if (!view.camera.equals(camera.matrixWorld) || !view.projection.equals(camera.projectionMatrix)
      || !view.model.equals(points.matrixWorld)) {
      view.camera.copy(camera.matrixWorld);
      view.projection.copy(camera.projectionMatrix);
      view.model.copy(points.matrixWorld);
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
    updateRaycasterThreshold(points);
    raycaster.setFromCamera(mouseRef.current, camera);
    const result = findNearestPoint(points, raycaster.intersectObject(points));

    if (result) {
      if (lastHoverPosRef.current?.equals(result.position)) return;
      lastHoverPosRef.current = result.position.clone();
      setHoveredPoint(lastHoverPosRef.current);
    } else if (lastHoverPosRef.current !== null) {
      lastHoverPosRef.current = null;
      setHoveredPoint(null);
    }
  });

  // Handle point picking click
  const handlePointClick = useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      const points = getPickTarget();
      if (!points) return;
      const result = findNearestPoint(points, event.intersections);
      if (!result) return;

      event.stopPropagation();
      const nativeEvent = event.nativeEvent;
      addSelectedPoint(
        { position: result.position.clone(), point3DId: result.point3DId },
        { x: nativeEvent.clientX, y: nativeEvent.clientY }
      );
    },
    [getPickTarget, addSelectedPoint, findNearestPoint]
  );

  // Install the same threshold before either a hover cast or a click can run.
  useLayoutEffect(() => {
    if (pickingMode !== 'off') {
      updateRaycasterThreshold(pointsRef.current);
    }
  }, [pickingMode, target, updateRaycasterThreshold]);

  return {
    pointsRef,
    handlePointClick,
    needsMorePoints,
  };
}
