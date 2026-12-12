import { useFrustumTexture, useSelectedImageTexture } from '../../hooks/useFrustumTexture';
import {
  getFrustumPlaneSourceTexture,
  isRenderableFrustumPlaneTexture,
} from './frustumPlaneTexturePolicy';

interface FrustumPlaneDisplayTextureOptions {
  imageFile?: File;
  imageName: string;
  isSelected: boolean;
  showImagePlane: boolean;
  selectedTextureDelayMs?: number;
}

export function useFrustumPlaneDisplayTexture({
  imageFile,
  imageName,
  isSelected,
  showImagePlane,
  selectedTextureDelayMs = 0,
}: FrustumPlaneDisplayTextureOptions) {
  const lowResTexture = useFrustumTexture(imageFile, imageName, showImagePlane, isSelected ? 'selected' : 'visible');
  const highResTexture = useSelectedImageTexture(
    imageFile,
    imageName,
    isSelected && showImagePlane,
    selectedTextureDelayMs
  );
  const sourceTexture = getFrustumPlaneSourceTexture({
    isSelected,
    highResTexture,
    lowResTexture,
  });
  return {
    displayTexture: sourceTexture,
    shouldShowTexture: showImagePlane && isRenderableFrustumPlaneTexture(sourceTexture),
  };
}
