import type { ColorRepresentation } from 'three';
import { OPACITY, VIZ_COLORS, getMaterialTransparency } from '../../theme';

export interface FrustumPlaneBasicMaterialOptions {
  isSelected: boolean;
  isTransparent: boolean;
  shouldShowTexture: boolean;
  selectionPlaneOpacity: number;
  displayColor: ColorRepresentation;
}

export interface FrustumPlaneBasicMaterialProps {
  color: ColorRepresentation;
  depthTest: boolean;
  depthWrite: boolean;
  opacity: number;
  transparent: boolean;
}

export interface FrustumPlaneMaterialMapTarget<T> {
  map: T | null;
  needsUpdate: boolean;
}

export function getFrustumPlaneBasicMaterialProps({
  isSelected,
  isTransparent,
  shouldShowTexture,
  selectionPlaneOpacity,
  displayColor,
}: FrustumPlaneBasicMaterialOptions): FrustumPlaneBasicMaterialProps {
  if (!shouldShowTexture) {
    // Match the batched fallback until the admitted plane has a valid bitmap.
    return {
      color: displayColor,
      depthTest: !isSelected,
      depthWrite: false,
      opacity: isSelected ? 0 : isTransparent ? OPACITY.frustum.hoveredNoTexture : selectionPlaneOpacity * 0.2,
      transparent: true,
    };
  }

  const opacity = isTransparent
    ? selectionPlaneOpacity * 0.5
    : selectionPlaneOpacity;
  const { transparent, depthWrite } = getMaterialTransparency(opacity);

  return {
    color: VIZ_COLORS.material.white,
    depthTest: !isSelected,
    depthWrite: isSelected ? false : depthWrite,
    opacity,
    transparent: isSelected ? true : transparent,
  };
}

export function syncFrustumPlaneMaterialMap<T>(
  material: FrustumPlaneMaterialMapTarget<T> | null,
  nextMap: T | null,
  previousIntendedMap?: T | null
): boolean {
  if (!material) return false;

  const materialMapChanged = material.map !== nextMap;
  const intendedMapChanged = previousIntendedMap !== undefined && previousIntendedMap !== nextMap;
  if (!materialMapChanged && !intendedMapChanged) return false;

  material.map = nextMap;
  material.needsUpdate = true;
  return true;
}
