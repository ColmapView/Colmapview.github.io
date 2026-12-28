import { useMemo } from 'react';
import { usePagedImageConnections } from '../../hooks/usePagedImageConnections';
import { getActiveMediaEntries, type MediaLayer } from '../../store/core/sceneLayers';
import { GAP } from '../../theme';
import { CameraModelId, type Camera, type Image, type ImageId, type Point2D, type Reconstruction } from '../../types/colmap';
import type { ReconstructionSnapshot } from '../../reconstruction/reconstructionService';
import { resolveMediaEntryForGalleryId } from '../gallery/imageGalleryDataViewModel';
import {
  buildConnectedImages,
  buildImageNavigation,
  buildMatchLines,
  getCurrentMatchCount,
  getEffectivePoints2D,
  getPointCounts,
} from './imageDetailViewModel';
import {
  getSideBySideMatchLayout,
  getSingleImageLayout,
  getVerticalStackedMatchLayout,
} from './imageDetailLayoutViewModel';
import { useImageDetailModalLayout } from './useImageDetailModalLayout';

interface UseImageDetailModalDataOptions {
  reconstruction: Reconstruction | null;
  mediaLayer?: MediaLayer | null;
  pagedSnapshot: ReconstructionSnapshot | null;
  imageDetailId: ImageId | null;
  matchedImageId: ImageId | null;
  showMatchesInModal: boolean;
  pendingDeletions: Set<ImageId>;
  lazyPoints2D: Map<ImageId, Point2D[]>;
  naturalDimensions?: { width: number; height: number } | null;
}

export function useImageDetailModalData({
  reconstruction,
  mediaLayer = null,
  pagedSnapshot,
  imageDetailId,
  matchedImageId,
  showMatchesInModal,
  pendingDeletions,
  lazyPoints2D,
  naturalDimensions = null,
}: UseImageDetailModalDataOptions) {
  const reconstructionImage = imageDetailId !== null ? reconstruction?.images.get(imageDetailId) ?? null : null;
  const mediaEntry = useMemo(
    () => (imageDetailId !== null && !reconstructionImage
      ? resolveMediaEntryForGalleryId(reconstruction, mediaLayer, imageDetailId)
      : null),
    [reconstruction, mediaLayer, imageDetailId, reconstructionImage]
  );
  const syntheticMediaView = useMemo<{ image: Image; camera: Camera } | null>(() => {
    if (!mediaEntry || imageDetailId === null) return null;
    const width = mediaEntry.width || naturalDimensions?.width || 1920;
    const height = mediaEntry.height || naturalDimensions?.height || 1080;
    const cameraId = mediaEntry.registrationStatus === 'unposed' ? 0 : -1;
    return {
      image: {
        imageId: imageDetailId,
        qvec: [1, 0, 0, 0],
        tvec: [0, 0, 0],
        cameraId,
        name: mediaEntry.effectiveName ?? mediaEntry.registeredName,
        points2D: [],
      },
      camera: {
        cameraId,
        modelId: CameraModelId.PINHOLE,
        width,
        height,
        params: [width, width, width / 2, height / 2],
      },
    };
  }, [mediaEntry, imageDetailId, naturalDimensions]);

  const image = reconstructionImage ?? syntheticMediaView?.image ?? null;
  const isSyntheticMediaImage = !reconstructionImage && syntheticMediaView !== null;
  const hasKnownDimensions = Boolean(
    reconstructionImage || (mediaEntry?.width && mediaEntry?.height) || naturalDimensions
  );
  const trustedMatches = !reconstruction?.observationIntegrity || reconstruction.observationIntegrity.status === 'valid';
  const camera = reconstructionImage
    ? reconstruction?.cameras.get(reconstructionImage.cameraId) ?? null
    : syntheticMediaView?.camera ?? null;
  const matchedImage = !isSyntheticMediaImage && matchedImageId !== null
    ? reconstruction?.images.get(matchedImageId) ?? null
    : null;
  const matchedCamera = matchedImage ? reconstruction?.cameras.get(matchedImage.cameraId) : null;

  const navigation = useMemo(() => {
    if (!reconstruction && mediaLayer) {
      const imageIds = getActiveMediaEntries(mediaLayer).map((_, index) => index + 1);
      const currentIndex = imageDetailId !== null ? imageIds.indexOf(imageDetailId) : -1;
      const hasPrev = currentIndex > 0;
      const hasNext = currentIndex >= 0 && currentIndex < imageIds.length - 1;
      return {
        imageIds,
        currentIndex,
        hasPrev,
        hasNext,
        prevImageId: hasPrev ? imageIds[currentIndex - 1] : null,
        nextImageId: hasNext ? imageIds[currentIndex + 1] : null,
      };
    }
    const base = buildImageNavigation(reconstruction, imageDetailId);
    if (!reconstruction || !mediaLayer) return base;
    const matchedNames = new Set<string>();
    for (const img of reconstruction.images.values()) {
      matchedNames.add(img.name);
    }
    const unmatchedCount = getActiveMediaEntries(mediaLayer).reduce((count, entry) => {
      if (matchedNames.has(entry.registeredName)) return count;
      if (entry.effectiveName !== undefined && matchedNames.has(entry.effectiveName)) return count;
      return count + 1;
    }, 0);
    if (unmatchedCount === 0) return base;
    const unmatchedIds = Array.from({ length: unmatchedCount }, (_, i) => -(i + 1));
    const imageIds = [...base.imageIds, ...unmatchedIds];
    const currentIndex = imageDetailId !== null ? imageIds.indexOf(imageDetailId) : -1;
    const hasPrev = currentIndex > 0;
    const hasNext = currentIndex >= 0 && currentIndex < imageIds.length - 1;
    return {
      imageIds,
      currentIndex,
      hasPrev,
      hasNext,
      prevImageId: hasPrev ? imageIds[currentIndex - 1] : null,
      nextImageId: hasNext ? imageIds[currentIndex + 1] : null,
    };
  }, [reconstruction, mediaLayer, imageDetailId]);

  const layout = useImageDetailModalLayout({ camera, imageDetailId });

  const { numPoints2D, numPoints3D } = useMemo(
    () => getPointCounts(reconstruction, image, imageDetailId),
    [image, reconstruction, imageDetailId]
  );

  const paged = usePagedImageConnections(pagedSnapshot, showMatchesInModal ? imageDetailId : null);
  const connectedImages = useMemo(
    () => buildConnectedImages(reconstruction, imageDetailId, pendingDeletions, paged?.connections),
    [reconstruction, imageDetailId, pendingDeletions, paged?.connections]
  );

  const currentMatchCount = useMemo(
    () => getCurrentMatchCount(connectedImages, matchedImageId),
    [connectedImages, matchedImageId]
  );

  const effectivePoints2D = useMemo(
    () => getEffectivePoints2D(image, lazyPoints2D),
    [image, lazyPoints2D]
  );

  const effectiveMatchedPoints2D = useMemo(
    () => getEffectivePoints2D(matchedImage, lazyPoints2D),
    [matchedImage, lazyPoints2D]
  );

  const matchLines = useMemo(() => buildMatchLines(
    !isSyntheticMediaImage && trustedMatches && showMatchesInModal && matchedImageId !== null && !!reconstruction && !!image && !!matchedImage,
    effectivePoints2D,
    effectiveMatchedPoints2D
  ), [
    isSyntheticMediaImage,
    showMatchesInModal,
    trustedMatches,
    matchedImageId,
    reconstruction,
    image,
    matchedImage,
    effectivePoints2D,
    effectiveMatchedPoints2D,
  ]);

  const isMatchViewMode = Boolean(!isSyntheticMediaImage && trustedMatches && showMatchesInModal && matchedImageId !== null
    && matchedImage && matchedCamera && (!paged || currentMatchCount > 0));
  const matchViewGap = GAP.matchView;

  const singleImageLayout = useMemo(
    () => getSingleImageLayout(camera, layout.containerSize),
    [camera, layout.containerSize]
  );

  const sideBySideLayout = useMemo(
    () => getSideBySideMatchLayout(camera, matchedCamera, layout.containerSize, matchViewGap),
    [camera, matchedCamera, layout.containerSize, matchViewGap]
  );

  const verticalStackedLayout = useMemo(
    () => getVerticalStackedMatchLayout(camera, matchedCamera, layout.containerSize, matchViewGap),
    [camera, matchedCamera, layout.containerSize, matchViewGap]
  );

  return {
    camera,
    connectedImages,
    hasKnownDimensions,
    loadingConnections: paged?.loading ?? false,
    currentMatchCount,
    effectivePoints2D,
    image,
    isMatchViewMode,
    isSyntheticMediaImage,
    matchLines,
    matchedCamera,
    matchedImage,
    mediaEntry,
    navigation,
    numPoints2D,
    numPoints3D,
    sideBySideLayout,
    singleImageLayout,
    verticalStackedLayout,
    ...layout,
  };
}
