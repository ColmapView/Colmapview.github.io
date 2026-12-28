import type { CameraDisplayMode } from '../../store/core/types';
import type { ImageId, Reconstruction } from '../../types/colmap';
import { getImageWorldPosition } from '../../utils/colmapTransforms';
import { cameraDisplaySupportsMatches, getCameraUiContext } from './shared/cameraUiContext';

export interface CameraMatchLinePositionsOptions {
  reconstruction: Pick<Reconstruction, 'cameras' | 'images' | 'connectedImagesIndex'> | null;
  selectedImageId: ImageId | null;
  showMatches: boolean;
  cameraDisplayMode: CameraDisplayMode;
  pagedConnections?: ReadonlyMap<ImageId, number>;
}

export function buildCameraMatchLinePositions({
  reconstruction,
  selectedImageId,
  showMatches,
  cameraDisplayMode,
  pagedConnections,
}: CameraMatchLinePositionsOptions): Float32Array | null {
  if (!reconstruction || selectedImageId === null || !showMatches) {
    return null;
  }
  if (!cameraDisplaySupportsMatches(cameraDisplayMode, getCameraUiContext(reconstruction, selectedImageId))) {
    return null;
  }

  const selectedImage = reconstruction.images.get(selectedImageId);
  if (!selectedImage) return null;

  const connections = pagedConnections ?? reconstruction.connectedImagesIndex.get(selectedImageId);
  if (!connections || connections.size === 0) return null;

  const selectedPosition = getImageWorldPosition(selectedImage);
  const positions: number[] = [];

  for (const matchedId of connections.keys()) {
    const matchedImage = reconstruction.images.get(matchedId);
    if (!matchedImage) continue;

    const matchedPosition = getImageWorldPosition(matchedImage);
    positions.push(
      selectedPosition.x,
      selectedPosition.y,
      selectedPosition.z,
      matchedPosition.x,
      matchedPosition.y,
      matchedPosition.z
    );
  }

  return new Float32Array(positions);
}
