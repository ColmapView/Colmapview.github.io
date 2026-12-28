/**
 * Selection overlay component for highlighted points.
 * Renders points that are visible in the selected camera.
 */

import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useSelectionAnimation } from '../../../hooks/pointCloud/useSelectionAnimation';
import type { SelectionColorMode } from '../../../store/core/types';
import { appLogger } from '../../../utils/logger';

export interface SelectionOverlayProps {
  selectedPositions: Float32Array;
  pointSize: number;
  selectedImageId: number | null;
  selectionColorMode: SelectionColorMode;
  selectionAnimationSpeed: number;
  selectionColor: string;
}

/**
 * Component that renders the selection overlay for highlighted points.
 * Reuses a persistent BufferGeometry across selections and color changes to
 * minimize GPU geometry churn.
 */
export function SelectionOverlay(props: SelectionOverlayProps): React.JSX.Element {
  const {
    selectedPositions,
    pointSize,
    selectedImageId,
    selectionColorMode,
    selectionAnimationSpeed,
    selectionColor,
  } = props;

  const { selectedMaterialRef } = useSelectionAnimation({
    selectedImageId,
    selectionColorMode,
    selectionAnimationSpeed,
    selectionColor,
  });

  const persistentGeometry = useMemo(() => new THREE.BufferGeometry(), []);

  const geometry = useMemo(() => {
    if (!selectedPositions || selectedPositions.length === 0) {
      persistentGeometry.setDrawRange(0, 0);
      return null;
    }

    let hasNaN = false;
    for (let i = 0; i < selectedPositions.length; i++) {
      if (!Number.isFinite(selectedPositions[i])) {
        hasNaN = true;
        break;
      }
    }
    if (hasNaN) {
      appLogger.warn('[SelectionOverlay] Positions contain NaN/Infinity values, skipping geometry update');
      persistentGeometry.setDrawRange(0, 0);
      return null;
    }

    const attr = new THREE.BufferAttribute(selectedPositions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    persistentGeometry.setAttribute('position', attr);
    persistentGeometry.setDrawRange(0, Math.floor(selectedPositions.length / 3));
    persistentGeometry.computeBoundingSphere();

    return persistentGeometry;
  }, [persistentGeometry, selectedPositions]);

  useEffect(() => {
    return () => {
      persistentGeometry.dispose();
    };
  }, [persistentGeometry]);

  if (!geometry) return <></>;

  return (
    <points
      matrixAutoUpdate={false}
      geometry={geometry}
      renderOrder={2}
      raycast={() => {
        // Disable raycasting for overlay
      }}
    >
      <pointsMaterial
        ref={selectedMaterialRef}
        size={pointSize + 1}
        vertexColors={false}
        color={selectionColor}
        transparent
        sizeAttenuation={false}
        depthTest={false}
      />
    </points>
  );
}
