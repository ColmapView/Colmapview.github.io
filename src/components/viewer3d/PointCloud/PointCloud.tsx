/**
 * Point cloud visualization component.
 * Orchestrates data computation, rendering, and interaction.
 */
// @refresh reset

import React, { useMemo, useEffect, useLayoutEffect } from 'react';
import * as THREE from 'three';
import { requestSceneRender } from '../../../utils/sceneRenderInvalidation';
import { usePointCloudData } from '../../../hooks/pointCloud/usePointCloudData';
import { usePointPicking } from '../../../hooks/pointCloud/usePointPicking';
import { useSelectionAnimation } from '../../../hooks/pointCloud/useSelectionAnimation';
import { SelectionOverlay } from './SelectionOverlay';
import { usePointCloudStoreFacade } from './usePointCloudStoreFacade';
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
  const { positions, colors, sphere, renderStage, selectedPositions, indexToPoint3DIdRef } =
    usePointCloudData({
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

  const { pointsRef, handlePointClick, needsMorePoints } = usePointPicking({
    pickingMode: pointPicking.pickingMode,
    selectedPointsLength: pointPicking.selectedPointsLength,
    pointSize,
    targetGeometry: showPointGeometry ? geometry : null,
    indexToPoint3DIdRef,
    addSelectedPoint,
    setHoveredPoint,
  });

  useLayoutEffect(() => {
    if (geometry && colors) installColors(geometry, colors);
    requestSceneRender();
  }, [geometry, colors]);

  // Only committed geometry advances readiness; recolors reuse its positions.
  useLayoutEffect(() => {
    if (!renderStage || !positions) return;
    const name = `point-cloud-${renderStage}`;
    performance.clearMarks?.(name);
    performance.mark?.(name, { detail: { count: positions.length / 3 } });
  }, [renderStage, positions]);

  // Dispose geometry when it changes to prevent GPU memory leaks
  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  // Return null only if there's nothing to render at all
  const hasMainGeometry = geometry !== null && colors !== null;
  const hasSelectionOverlay =
    selectedPositions !== null && selectedPositions.length > 0;

  if (!hasMainGeometry && !hasSelectionOverlay) return null;

  return (
    <>
      {/* Main point cloud - hidden for splat-only rendering, overlaid for splat point modes. */}
      {showPointGeometry && geometry && (
        <points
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
}
