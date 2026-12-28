import { useCallback, useMemo, useState } from 'react';
import { prioritizeFrustumTexture } from '../../hooks/useFrustumTexture';
import { useMatchedImageIds } from '../../hooks/usePagedImageConnections';
import { getUnmatchedActiveMediaEntries } from '../../store/core/sceneLayers';
import { COLUMNS } from '../../theme';
import { parseSafeIntegerString } from '../../utils/numberParsing';
import { shouldHideChromeWithButtons } from '../../utils/autoHideChromePolicy';
import { useImageGalleryStoreFacade } from './useImageGalleryStoreFacade';
import { useImageGalleryThumbnailSettling } from './useImageGalleryThumbnailSettling';
import { getImageGalleryRightClickAction } from './imageGalleryRightClickPolicy';
import { getGalleryMetricBorderColorScale } from './imageGalleryBorderColorViewModel';
import {
  buildGalleryCameras,
  buildGalleryImages,
  getLastNavigationToImageId,
  type CameraFilter,
  type GalleryBorderColorMode,
  type ViewMode,
} from './imageGalleryDataViewModel';
import type {
  GalleryBorderColorModeSetting,
  GalleryViewModeSetting,
} from '../../types/gallery';
export {
  buildGalleryCameras,
  buildGalleryImages,
  buildImageRows,
  buildListRows,
  buildMatchedImageIds,
  getLastNavigationToImageId,
  type CameraFilter,
  type GalleryBorderColorMode,
  type GalleryThumbnailDisplayMode,
  type ImageData,
  type SortDirection,
  type SortField,
  type ViewMode,
} from './imageGalleryDataViewModel';
export {
  getGalleryKeyboardNavigationImageId,
  isGalleryKeyboardTextTarget,
  isGalleryNavigationKey,
  type GalleryNavigationKey,
} from './imageGalleryKeyboardNavigationPolicy';

function normalizeGalleryColumns(columns: number): number {
  if (!Number.isFinite(columns)) return COLUMNS.default;
  return Math.min(COLUMNS.max, Math.max(COLUMNS.min, Math.round(columns)));
}

function getEffectiveViewMode(
  viewMode: GalleryViewModeSetting,
  touchMode: boolean
): ViewMode {
  return viewMode === 'auto' ? (touchMode ? 'list' : 'gallery') : viewMode;
}

function getEffectiveCameraFilter(
  cameraFilter: string,
  cameras: readonly { cameraId: number }[],
  unregisteredCount: number
): CameraFilter {
  if (cameraFilter === 'all') return 'all';
  if (cameraFilter === 'unregistered') {
    return unregisteredCount > 0 ? 'unregistered' : 'all';
  }

  const parsedCameraId = parseSafeIntegerString(String(cameraFilter));
  if (parsedCameraId === null) return 'all';

  return cameras.some(camera => camera.cameraId === parsedCameraId) ? parsedCameraId : 'all';
}

function getEffectiveBorderColorMode(
  borderColorMode: GalleryBorderColorModeSetting,
  splatMetricVisualizationsAvailable: boolean
): GalleryBorderColorMode {
  if (borderColorMode === 'auto') {
    return splatMetricVisualizationsAvailable ? 'psnr' : 'none';
  }
  if (!splatMetricVisualizationsAvailable && (borderColorMode === 'psnr' || borderColorMode === 'ssim')) {
    return 'none';
  }
  return borderColorMode;
}

export function useImageGalleryViewModel() {
  const {
    data: {
      reconstruction,
      mediaLayer,
      pagedSnapshot,
      dataset,
      showMatches,
      matchesDisplayMode,
      matchesColor,
      galleryViewMode,
      galleryColumns,
      galleryCameraFilter,
      gallerySortField,
      gallerySortDirection,
      galleryBorderColorMode,
      galleryThumbnailDisplayMode,
      touchMode,
      autoHideButtons,
      isIdle,
      showAutoHideEditor,
      pendingDeletions,
      splatMetricVisualizationsAvailable,
      splatPsnrFrameReady,
      splatPsnrByImage,
      selectedImageId,
      navigationHistory,
    },
    actions: {
      openImageDetail,
      setMatchedImageId,
      setShowMatchesInModal,
      setGalleryViewMode,
      setGalleryColumns,
      setGalleryCameraFilter,
      setGallerySortField,
      setGallerySortDirection,
      setGalleryBorderColorMode,
      setGalleryThumbnailDisplayMode,
      setSelectedImageId,
      flyToImage,
      pushNavigationHistory,
      popNavigationHistory,
      peekNavigationHistory,
      flyToState,
      getCurrentViewState,
    },
  } = useImageGalleryStoreFacade();
  const cameras = useMemo(() => buildGalleryCameras(reconstruction), [reconstruction]);
  const unregisteredCount = useMemo(
    () => (reconstruction && mediaLayer ? getUnmatchedActiveMediaEntries(reconstruction, mediaLayer).length : 0),
    [reconstruction, mediaLayer]
  );
  const hasPoseData = Boolean(reconstruction);
  const viewMode = getEffectiveViewMode(galleryViewMode, touchMode);
  const effectiveGalleryColumns = normalizeGalleryColumns(galleryColumns);
  const cameraFilter = useMemo(
    () => getEffectiveCameraFilter(galleryCameraFilter, cameras, unregisteredCount),
    [galleryCameraFilter, cameras, unregisteredCount]
  );
  const hasMasks = dataset.hasMasks() || Boolean(mediaLayer?.hasMasks);
  const effectiveThumbnailDisplayMode = hasMasks ? galleryThumbnailDisplayMode : 'image';
  const borderColorMode = hasPoseData
    ? getEffectiveBorderColorMode(galleryBorderColorMode, splatMetricVisualizationsAvailable)
    : 'none';
  const [imageCacheVersion, setImageCacheVersion] = useState(0);
  const showSplatMetricBorder = splatMetricVisualizationsAvailable;
  const showSplatMetrics = splatMetricVisualizationsAvailable
    && splatPsnrFrameReady
    && splatPsnrByImage.size > 0;
  const isSplatMetricSort = gallerySortField === 'splatPsnr' || gallerySortField === 'splatSsim';
  const showCovisibleSort = useMemo(() => {
    if (reconstruction && reconstruction.connectedImagesIndex.size < reconstruction.imageStats.size) {
      for (const stats of reconstruction.imageStats.values()) {
        if (stats.covisibleCount < 0) return false;
      }
    }
    return true;
  }, [reconstruction]);
  const effectiveSortField = !hasPoseData
    ? 'name'
    : (!showSplatMetrics && isSplatMetricSort) || (!showCovisibleSort && gallerySortField === 'covisibleCount')
      ? 'name'
      : gallerySortField;

  const setViewMode = useCallback((nextViewMode: ViewMode) => {
    setGalleryViewMode(nextViewMode);
  }, [setGalleryViewMode]);

  const setEffectiveGalleryColumns = useCallback((nextColumns: number) => {
    setGalleryColumns(normalizeGalleryColumns(nextColumns));
  }, [setGalleryColumns]);

  const setCameraFilter = useCallback((nextCameraFilter: CameraFilter) => {
    setGalleryCameraFilter(String(nextCameraFilter));
  }, [setGalleryCameraFilter]);

  const setBorderColorMode = useCallback((nextBorderColorMode: GalleryBorderColorMode) => {
    setGalleryBorderColorMode(getEffectiveBorderColorMode(
      nextBorderColorMode,
      splatMetricVisualizationsAvailable
    ));
  }, [setGalleryBorderColorMode, splatMetricVisualizationsAvailable]);

  const { matchedImageIds, loadingConnections } = useMatchedImageIds(
    reconstruction, pagedSnapshot, selectedImageId, showMatches
  );

  const handleClick = useCallback((imageId: number) => {
    setSelectedImageId(imageId);
  }, [setSelectedImageId]);

  const handleDoubleClick = useCallback((imageId: number) => {
    openImageDetail(imageId);
  }, [openImageDetail]);

  const handleRightClick = useCallback((imageId: number) => {
    if (!reconstruction || imageId < 0 || !reconstruction.images.has(imageId)) {
      setSelectedImageId(imageId);
      return;
    }
    // A different target might be a comparison, not a flight. Keep the selection
    // (and its scan) until that distinction is known.
    if (loadingConnections && imageId !== selectedImageId) return;
    const action = getImageGalleryRightClickAction({
      imageId,
      selectedImageId,
      isMatchedImage: matchedImageIds.has(imageId),
      currentViewState: getCurrentViewState(),
      lastNavigationEntry: peekNavigationHistory(),
    });

    if (action.type === 'openMatchedImageDetail') {
      setShowMatchesInModal(true);
      setMatchedImageId(action.matchedImageId);
      openImageDetail(action.selectedImageId);
      setTimeout(() => setMatchedImageId(action.matchedImageId), 0);
      return;
    }

    if (action.type === 'deselect') {
      setSelectedImageId(null);
      return;
    }

    if (action.type === 'restoreNavigation') {
      const entry = popNavigationHistory();
      if (entry) {
        flyToState(entry.fromState);
        setSelectedImageId(null);
      }
      return;
    }

    const image = reconstruction?.images.get(action.imageId);
    if (image) {
      const cachedFile = dataset.getImageSync(image.name);
      if (cachedFile) {
        prioritizeFrustumTexture(cachedFile, image.name);
      }
    }

    if (action.navigationEntry) {
      pushNavigationHistory(action.navigationEntry);
    }
    setSelectedImageId(action.imageId);
    flyToImage(action.imageId);
  }, [
    setSelectedImageId,
    flyToImage,
    peekNavigationHistory,
    popNavigationHistory,
    pushNavigationHistory,
    flyToState,
    getCurrentViewState,
    selectedImageId,
    matchedImageIds,
    loadingConnections,
    setShowMatchesInModal,
    setMatchedImageId,
    openImageDetail,
    reconstruction,
    dataset,
  ]);

  const lastNavigationToImageId = useMemo(
    () => getLastNavigationToImageId(navigationHistory),
    [navigationHistory]
  );

  const isSettling = useImageGalleryThumbnailSettling({
    cameraFilter,
    selectedImageId,
    sortDirection: gallerySortDirection,
    sortField: effectiveSortField,
  }, 50);

  const sortSplatPsnrByImage = showSplatMetrics && isSplatMetricSort ? splatPsnrByImage : undefined;
  const images = useMemo(() => {
    void imageCacheVersion;
    void hasMasks;
    return buildGalleryImages({
      reconstruction,
      mediaLayer,
      imageSource: dataset,
      splatPsnrByImage: sortSplatPsnrByImage,
      cameraFilter,
      sortField: effectiveSortField,
      sortDirection: gallerySortDirection,
    });
  }, [
    reconstruction,
    mediaLayer,
    dataset,
    hasMasks,
    sortSplatPsnrByImage,
    cameraFilter,
    effectiveSortField,
    gallerySortDirection,
    imageCacheVersion,
  ]);
  const metricBorderColorScale = useMemo(
    () => getGalleryMetricBorderColorScale(images, borderColorMode),
    [images, borderColorMode]
  );

  const refreshImageCacheVersion = useCallback(() => {
    setImageCacheVersion(v => v + 1);
  }, []);

  const hideImageOverlay = shouldHideChromeWithButtons({
    autoHideButtons,
    isIdle,
    showAutoHideEditor,
  });

  return {
    cameraFilter,
    borderColorMode,
    cameras,
    dataset,
    galleryColumns: effectiveGalleryColumns,
    handleClick,
    handleDoubleClick,
    handleRightClick,
    hasMasks,
    images,
    isSettling,
    lastNavigationToImageId,
    matchedImageIds,
    matchesColor,
    matchesDisplayMode,
    metricBorderColorScale,
    pendingDeletions,
    mediaLayer,
    reconstruction,
    refreshImageCacheVersion,
    selectedImageId,
    setBorderColorMode,
    setCameraFilter,
    setGalleryColumns: setEffectiveGalleryColumns,
    setSortDirection: setGallerySortDirection,
    setSortField: setGallerySortField,
    setThumbnailDisplayMode: setGalleryThumbnailDisplayMode,
    setViewMode,
    hideImageOverlay,
    hideToolbar: false,
    hasPoseData,
    unregisteredCount,
    showCovisibleSort,
    showSplatMetricBorder,
    showSplatMetrics,
    showMatches,
    sortDirection: gallerySortDirection,
    sortField: effectiveSortField,
    thumbnailDisplayMode: effectiveThumbnailDisplayMode,
    touchMode,
    viewMode,
  };
}
