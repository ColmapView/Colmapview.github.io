import { VIZ_COLORS } from '../../theme';
import type { ImageId } from '../../types/colmap';
import { cameraModelSupportsSplatMetric } from '../../splat/core/splatMetricCapability';
import { isSplatMetricColorMode } from './cameraFrustumGeometry';
import {
  getFrustumBaseColor,
  getFrustumMetricColorScale,
  type CameraFrustumItem,
  type FrustumColorMode,
  type FrustumPsnrMetricSource,
} from './cameraFrustumViewModel';
import {
  getImagePlaneStyle,
  type ImagePlaneStyle,
} from './cameraFrustumStylePolicy';

export interface ImagePlaneRenderItem {
  frustum: CameraFrustumItem;
  isMatched: boolean;
  style: ImagePlaneStyle;
  wouldGoBack: boolean;
}

export interface BuildImagePlaneRenderItemsOptions {
  frustums: CameraFrustumItem[];
  selectedImageId: ImageId | null;
  matchedImageIds: Set<ImageId>;
  pendingDeletions: Set<ImageId>;
  imageFrameIndexMap: Map<ImageId, number>;
  splatPsnrByImage?: FrustumPsnrMetricSource;
  lastNavigationToImageId: ImageId | null;
  frustumColorMode: FrustumColorMode;
  frustumSingleColor: string;
  selectionPlaneOpacity: number;
  matchesOpacity: number;
  unselectedCameraOpacity: number;
  matchesColor: string;
  deletedColor?: string;
}

export function buildImagePlaneRenderItems(candidates: Pick<ImagePlaneRenderItem, 'frustum'>[], {
  frustums,
  selectedImageId,
  matchedImageIds,
  pendingDeletions,
  imageFrameIndexMap,
  splatPsnrByImage,
  lastNavigationToImageId,
  frustumColorMode,
  frustumSingleColor,
  selectionPlaneOpacity,
  matchesOpacity,
  unselectedCameraOpacity,
  matchesColor,
  deletedColor = VIZ_COLORS.frustum.deleted ?? '#ff4444',
}: BuildImagePlaneRenderItemsOptions): ImagePlaneRenderItem[] {
  const metricColorScale = isSplatMetricColorMode(frustumColorMode)
    ? getFrustumMetricColorScale(frustumColorMode, frustums.map(frustum => frustum.image.imageId), splatPsnrByImage)
    : null;

  // The scale includes the selected camera, but render indices belong to the
  // non-selected candidates shared by the textured and fallback layers.
  return candidates.map(({ frustum }) => {
    const imageId = frustum.image.imageId;
    const isMatched = matchedImageIds.has(imageId);
    const baseColor = getFrustumBaseColor(
      frustumColorMode,
      cameraModelSupportsSplatMetric(frustum.camera.modelId),
      frustum.cameraIndex,
      imageId,
      imageFrameIndexMap,
      frustumSingleColor,
      splatPsnrByImage,
      metricColorScale
    );

    const isSelected = imageId === selectedImageId;
    const style = getImagePlaneStyle({
      isMatched,
      isPendingDeletion: pendingDeletions.has(imageId),
      hasSelectedImage: selectedImageId !== null,
      selectionPlaneOpacity,
      matchesOpacity,
      unselectedCameraOpacity,
      baseColor,
      matchesColor,
      deletedColor,
    });
    return {
      frustum,
      isMatched,
      wouldGoBack: imageId === lastNavigationToImageId,
      style: isSelected ? { ...style, opacity: 0 } : style,
    };
  });
}
