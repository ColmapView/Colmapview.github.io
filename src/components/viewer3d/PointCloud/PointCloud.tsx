/**
 * Point cloud visualization component.
 * Orchestrates data computation, rendering, and interaction.
 */
// @refresh reset

import React, { useMemo, useLayoutEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import type { UpdatePointView } from '../../../hooks/pointCloud/usePagedPointView';
import * as THREE from 'three';
import { requestSceneRender } from '../../../utils/sceneRenderInvalidation';
import { usePointCloudData } from '../../../hooks/pointCloud/usePointCloudData';
import { usePointPicking } from '../../../hooks/pointCloud/usePointPicking';
import { useSelectionAnimation } from '../../../hooks/pointCloud/useSelectionAnimation';
import { SelectionOverlay } from './SelectionOverlay';
import { usePointCloudStoreFacade } from './usePointCloudStoreFacade';
import { usePointMotionDraw } from './usePointMotionDraw';
import {
  getPointGeometryDataColorMode,
  getPointGeometryLayerProps,
  getSplatPointOverlayAnimationMode,
  shouldComputePointCloudData,
  shouldRenderPointGeometry,
} from './pointCloudRenderPolicy';

function installColors(geometry: THREE.BufferGeometry, colors: Float32Array): void {
  const attribute = geometry.getAttribute('color');
  if (attribute instanceof THREE.BufferAttribute) {
    // A color-only frame always has the same rows. Reuse the GPU allocation
    // without copying the worker's buffer or mutating a previous frame.
    attribute.array = colors;
    attribute.needsUpdate = true;
  } else {
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
}

/** This anchor stays in the transformed scene even for an empty frustum or
 * selection-only view. Trackball updates at -2, before we sample its pose. */
function PagedPointGroup({ update, children }: { update: UpdatePointView; children: React.ReactNode }) {
  const group = useMemo(() => new THREE.Group(), []);
  useFrame(({ camera, frameloop }) => update(camera, group, frameloop === 'demand'), -1);
  return <primitive object={group} matrixAutoUpdate={false}>{children}</primitive>;
}

/**
 * Main point cloud component.
 *
 * Responsibilities:
 * - Subscribes to stores for configuration
 * - Orchestrates data computation via usePointCloudData
 * - Handles point picking via usePointPicking
 * - Renders main point cloud and selection overlay
 */
export function PointCloud(): React.JSX.Element | null {
  const {
    data: {
      reconstruction,
      wasmReconstruction,
      points,
      selection,
      pointPicking,
      floor,
      deletion,
      splatFile,
    },
    actions: {
      addSelectedPoint,
      setHoveredPoint,
    },
  } = usePointCloudStoreFacade();

  // Extract points state
  const {
    visible: showPointCloud,
    colorMode,
    size: pointSize,
    opacity: pointOpacity,
    minTrackLength,
    maxReprojectionError: maxReprojectionErrorRaw,
    thinning,
  } = points;

  // Convert null back to Infinity for usePointCloudData hook
  const maxReprojectionError = maxReprojectionErrorRaw ?? Infinity;
  const showPointGeometry = shouldRenderPointGeometry({
    showPointCloud,
    colorMode,
    splatFile,
  });
  const pointColorMode = getPointGeometryDataColorMode(colorMode);
  const pointGeometryLayerProps = getPointGeometryLayerProps(colorMode);
  const splatPointOverlayAnimationMode = getSplatPointOverlayAnimationMode(colorMode);

  // Extract selection state
  const {
    selectedImageId,
    visible: showSelectionHighlight,
    colorMode: selectionColorMode,
    animationSpeed: selectionAnimationSpeed,
    color: selectionColor,
  } = selection;
  const showSplatPointOverlay = showPointGeometry && splatPointOverlayAnimationMode !== null;
  const { selectedMaterialRef: splatPointMaterialRef } = useSelectionAnimation({
    enabled: showSplatPointOverlay,
    selectedImageId: null,
    selectionColorMode: splatPointOverlayAnimationMode ?? 'static',
    selectionAnimationSpeed,
    selectionColor,
  });

  // Point picking state
  const effectiveSelectedImageId = selectedImageId !== null && deletion.pendingDeletions.has(selectedImageId)
    ? null
    : selectedImageId;
  const computePointCloudData = shouldComputePointCloudData({
    showPointGeometry,
    showSelectionHighlight,
    selectedImageId: effectiveSelectedImageId,
  });

  // Compute point cloud data (positions, colors, selection)
  const {
    positions, precisePositions, colors, sphere, renderStage, selectedPositions, indexToPoint3DIdRef, updatePointView,
  } = usePointCloudData({
    enabled: computePointCloudData,
    reconstruction,
    wasmReconstruction,
    colorMode: pointColorMode,
    minTrackLength,
    maxReprojectionError,
    thinning,
    selectedImageId: effectiveSelectedImageId,
    showSelectionHighlight,
    selectionColor,
    floorColorMode: floor.floorColorMode,
    detectedPlane: floor.detectedPlane,
    pointDistances: floor.pointDistances,
    distanceThreshold: floor.distanceThreshold,
  });

  // Create geometry for main point cloud
  const geometry = useMemo(() => {
    if (!positions?.length || !sphere) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(sphere.x, sphere.y, sphere.z), sphere.radius);
    return geo;
  }, [positions, sphere]);

  usePointMotionDraw(
    geometry,
    showPointGeometry && renderStage !== 'preview' && pointPicking.pickingMode === 'off',
  );

  const { pointsRef, handlePointClick, needsMorePoints } = usePointPicking({
    pickingMode: pointPicking.pickingMode,
    selectedPointsLength: pointPicking.selectedPointsLength,
    pointSize,
    targetGeometry: showPointGeometry && (!updatePointView || precisePositions) ? geometry : null,
    precisePositions,
    indexToPoint3DIdRef,
    addSelectedPoint,
    setHoveredPoint,
  });

  useLayoutEffect(() => {
    if (geometry && colors) installColors(geometry, colors);
    requestSceneRender();
  }, [geometry, colors]);

  // Only committed geometry advances readiness; recolors reuse its positions.
  const totalPoints = updatePointView ? reconstruction?.globalStats.totalPoints : undefined;
  useLayoutEffect(() => {
    if (!renderStage || !positions) return;
    const name = `point-cloud-${renderStage}`;
    if (updatePointView && renderStage === 'preview') performance.clearMarks?.('point-cloud-ready');
    performance.clearMarks?.(name);
    const count = positions.length / 3;
    performance.mark?.(name, { detail: updatePointView ? { count, paged: true, totalPoints } : { count } });
  }, [renderStage, positions, updatePointView, totalPoints]);

  // Return null only if there's nothing to render at all
  const hasMainGeometry = geometry !== null && colors !== null;
  const hasSelectionOverlay =
    selectedPositions !== null && selectedPositions.length > 0;

  if (!updatePointView && !hasMainGeometry && !hasSelectionOverlay) return null;

  const content = (
    <>
      {/* Main point cloud - hidden for splat-only rendering, overlaid for splat point modes. */}
      {showPointGeometry && geometry && (
        <points
          key={needsMorePoints ? geometry.uuid : undefined}
          ref={pointsRef}
          matrixAutoUpdate={false}
          geometry={geometry}
          renderOrder={pointGeometryLayerProps.renderOrder}
          onClick={needsMorePoints ? handlePointClick : undefined}
        >
          <pointsMaterial
            ref={showSplatPointOverlay ? splatPointMaterialRef : undefined}
            size={pointSize}
            vertexColors={pointGeometryLayerProps.vertexColors}
            color={showSplatPointOverlay ? selectionColor : '#ffffff'}
            sizeAttenuation={false}
            transparent
            opacity={pointOpacity}
            depthTest={pointGeometryLayerProps.depthTest}
            depthWrite={pointGeometryLayerProps.depthWrite}
          />
        </points>
      )}

      {/* Selection overlay - always shown when there's a selection, independent of showPointCloud */}
      {hasSelectionOverlay && selectedPositions && (
        <SelectionOverlay
          selectedPositions={selectedPositions}
          pointSize={pointSize}
          selectedImageId={selectedImageId}
          selectionColorMode={selectionColorMode}
          selectionAnimationSpeed={selectionAnimationSpeed}
          selectionColor={selectionColor}
        />
      )}
    </>
  );
  return updatePointView ? <PagedPointGroup update={updatePointView}>{content}</PagedPointGroup> : content;
}
