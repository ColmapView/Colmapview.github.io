import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Camera } from '../../types/colmap';
import { VIZ_COLORS } from '../../theme';
import type { FrustumPlaneSize } from './cameraFrustumGeometry';
import {
  getFrustumPlaneBasicMaterialProps,
  syncFrustumPlaneMaterialMap,
} from './frustumPlaneMaterialPolicy';
import { UndistortedImageMaterial } from './UndistortedImageMaterial';
import { resolveUndistortionMode } from '../../utils/undistortionMode';

const TESSELLATION_SEGMENTS = 32;

interface FrustumPlaneSurfaceProps {
  camera: Camera;
  displayColor: string;
  displayTexture: THREE.Texture | null;
  isSelected: boolean;
  isTransparent: boolean;
  planeSize: FrustumPlaneSize;
  selectionPlaneOpacity: number;
  shouldShowTexture: boolean;
  undistortionEnabled: boolean;
  undistortionMode: 'cropped' | 'fullFrame';
}

export function FrustumPlaneSurface({
  camera,
  displayColor,
  displayTexture,
  isSelected,
  isTransparent,
  planeSize,
  selectionPlaneOpacity,
  shouldShowTexture,
  undistortionEnabled,
  undistortionMode,
}: FrustumPlaneSurfaceProps) {
  const materialRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const previousMaterialTextureRef = useRef<THREE.Texture | null | undefined>(undefined);
  const materialTexture = shouldShowTexture ? displayTexture : null;

  useLayoutEffect(() => {
    const material = materialRef.current;
    if (!material) return;
    syncFrustumPlaneMaterialMap(material, materialTexture, previousMaterialTextureRef.current);
    previousMaterialTextureRef.current = materialTexture;
    return () => {
      // Drop our binding during the commit, before the cache can reclaim a
      // retired preview. R3F may already have attached its replacement.
      if (material.map === materialTexture) material.map = null;
    };
  }, [materialTexture, undistortionEnabled]);

  // Fisheye cameras can exceed 180° FOV, which cannot be represented in
  // fullFrame mode (the fisheye→pinhole map folds past θ=90°). Resolve to the
  // safe cropped path for fisheye models so geometry and material agree.
  const effectiveMode = resolveUndistortionMode(undistortionMode, camera.modelId);

  if (undistortionEnabled && shouldShowTexture && displayTexture) {
    return (
      <>
        {effectiveMode === 'fullFrame' ? (
          <planeGeometry args={[planeSize.width, planeSize.height, TESSELLATION_SEGMENTS, TESSELLATION_SEGMENTS]} />
        ) : (
          <planeGeometry args={[planeSize.width, planeSize.height]} />
        )}
        <UndistortedImageMaterial
          map={displayTexture}
          camera={camera}
          undistortionEnabled={undistortionEnabled}
          undistortionMode={effectiveMode}
          planeWidth={planeSize.width}
          planeHeight={planeSize.height}
          opacity={isTransparent ? selectionPlaneOpacity * 0.5 : selectionPlaneOpacity}
          color={VIZ_COLORS.material.white}
          side={THREE.DoubleSide}
          depthTest={!isSelected}
          forceTransparent={isSelected}
          forceDepthWrite={isSelected ? false : undefined}
        />
      </>
    );
  }

  const materialProps = getFrustumPlaneBasicMaterialProps({
    isSelected,
    isTransparent,
    shouldShowTexture,
    selectionPlaneOpacity,
    displayColor,
  });

  return (
    <>
      <planeGeometry args={[planeSize.width, planeSize.height]} />
      <meshBasicMaterial
        ref={materialRef}
        map={materialTexture}
        color={materialProps.color}
        side={THREE.DoubleSide}
        transparent={materialProps.transparent}
        depthWrite={materialProps.depthWrite}
        depthTest={materialProps.depthTest}
        toneMapped={false}
        opacity={materialProps.opacity}
        visible={materialProps.opacity > 0}
      />
    </>
  );
}
