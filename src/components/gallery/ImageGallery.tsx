import { useCallback, useMemo, useRef, useState } from 'react';
import { ADD_MEDIA_ACCEPT, addMediaFilesToCurrentScene } from '../../dataset/sceneMediaActions';
import { emptyStateStyles } from '../../theme';
import { MediaLoadError } from '../MediaLoadError';
import { ImageGalleryToolbar } from './ImageGalleryToolbar';
import { ImageGalleryVirtualizedContent } from './ImageGalleryVirtualizedContent';
import { useImageGalleryColumnResize } from './useImageGalleryColumnResize';
import { useImageGalleryKeyboardNavigation } from './useImageGalleryKeyboardNavigation';
import { useImageGalleryScrollSettle } from './useImageGalleryScrollSettle';
import { useImageGallerySelectedImageScroll } from './useImageGallerySelectedImageScroll';
import { useImageGalleryVisibleImageFetch } from './useImageGalleryVisibleImageFetch';
import { useImageGalleryVirtualizers } from './useImageGalleryVirtualizers';
import {
  buildImageRows,
  buildListRows,
  useImageGalleryViewModel,
} from './useImageGalleryViewModel';

interface ImageGalleryProps {
  isResizing?: boolean;
}

export function ImageGallery({ isResizing = false }: ImageGalleryProps) {
  const {
    borderColorMode,
    cameraFilter,
    cameras,
    dataset,
    galleryColumns,
    handleClick,
    handleDoubleClick,
    handleRightClick,
    hasMasks,
    hasPoseData,
    unregisteredCount,
    hideImageOverlay,
    hideToolbar,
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
    setGalleryColumns,
    setSortDirection,
    setSortField,
    setThumbnailDisplayMode,
    setViewMode,
    showMatches,
    showCovisibleSort,
    showSplatMetricBorder,
    showSplatMetrics,
    sortDirection,
    sortField,
    thumbnailDisplayMode,
    touchMode,
    viewMode,
  } = useImageGalleryViewModel();
  const [galleryElement, setGalleryElement] = useState<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const addMediaInputRef = useRef<HTMLInputElement>(null);
  const [galleryHeaderHovered, setGalleryHeaderHovered] = useState(false);
  const [galleryHeaderFocused, setGalleryHeaderFocused] = useState(false);
  const showToolbar = !hideToolbar && (touchMode || !hasPoseData || galleryHeaderHovered || galleryHeaderFocused);

  const handleAddMedia = useCallback(() => {
    addMediaInputRef.current?.click();
  }, []);

  const handleAddMediaChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void addMediaFilesToCurrentScene(Array.from(files));
    }
    e.target.value = '';
  }, []);

  const handleGalleryRef = useCallback((element: HTMLDivElement | null) => {
    setGalleryElement(element);
  }, []);

  const handleGalleryHeaderMouseEnter = useCallback(() => {
    setGalleryHeaderHovered(true);
  }, []);

  const handleGalleryHeaderMouseLeave = useCallback(() => {
    setGalleryHeaderHovered(false);
  }, []);

  const handleGalleryHeaderFocus = useCallback(() => {
    setGalleryHeaderFocused(true);
  }, []);

  const handleGalleryHeaderBlur = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setGalleryHeaderFocused(false);
    }
  }, []);

  useImageGalleryColumnResize({
    container: galleryElement,
    galleryColumns,
    setGalleryColumns,
    viewMode,
  });

  // Grid layout: organize images into rows
  const rows = useMemo(() => buildImageRows(images, galleryColumns), [images, galleryColumns]);
  const listRows = useMemo(() => buildListRows(images), [images]); // 1 item per row for list view

  const { rowVirtualizer, listVirtualizer } = useImageGalleryVirtualizers({
    containerRef,
    rowCount: rows.length,
    listCount: listRows.length,
  });

  const currentIsScrolling = viewMode === 'gallery' ? rowVirtualizer.isScrolling : listVirtualizer.isScrolling;
  const debouncedIsScrolling = useImageGalleryScrollSettle(currentIsScrolling);

  const { failedCount, retry } = useImageGalleryVisibleImageFetch({
    dataset,
    reconstruction,
    mediaLayer,
    viewMode,
    rows,
    images,
    debouncedIsScrolling,
    isSettling,
    rowVirtualizer,
    listVirtualizer,
    refreshImageCacheVersion,
    thumbnailDisplayMode,
  });

  useImageGallerySelectedImageScroll({
    selectedImageId,
    images,
    viewMode,
    galleryColumns,
    rowVirtualizer,
    listVirtualizer,
  });

  useImageGalleryKeyboardNavigation({
    images,
    selectedImageId,
    viewMode,
    galleryColumns,
    onSelectImage: handleClick,
    onNavigateToImage: handleRightClick,
  });

  if (!reconstruction && !mediaLayer) {
    return (
      <div className={emptyStateStyles.container}>
        Load COLMAP data to view images
      </div>
    );
  }

  if (images.length === 0) {
    return (
      <div className={emptyStateStyles.container}>
        No images found
      </div>
    );
  }

  return (
    <div
      ref={handleGalleryRef}
      className="relative h-full flex flex-col bg-ds-secondary"
      data-idle-ignore="true"
      data-testid="image-gallery"
    >
      <input
        ref={addMediaInputRef}
        type="file"
        multiple
        accept={ADD_MEDIA_ACCEPT}
        className="hidden"
        data-testid="gallery-add-media-input"
        onChange={handleAddMediaChange}
      />
      <div
        className={
          touchMode || !hasPoseData
            ? 'image-gallery-toolbar-slot h-auto overflow-visible bg-ds-secondary'
            : 'image-gallery-toolbar-slot absolute left-0 right-0 top-0 z-30 h-auto overflow-visible bg-transparent'
        }
        style={{ minHeight: 40 }}
        data-testid="image-gallery-toolbar-slot"
        aria-hidden={!showToolbar}
        onMouseEnter={handleGalleryHeaderMouseEnter}
        onMouseLeave={handleGalleryHeaderMouseLeave}
        onFocus={handleGalleryHeaderFocus}
        onBlur={handleGalleryHeaderBlur}
      >
        {showToolbar && (
          <ImageGalleryToolbar
            borderColorMode={borderColorMode}
            cameraFilter={cameraFilter}
            cameras={cameras}
            hasMasks={hasMasks}
            hasPoseData={hasPoseData}
            unregisteredCount={unregisteredCount}
            sortDirection={sortDirection}
            sortField={sortField}
            showCovisibleSort={showCovisibleSort}
            showSplatMetricBorder={showSplatMetricBorder}
            showSplatMetricSort={showSplatMetrics}
            thumbnailDisplayMode={thumbnailDisplayMode}
            touchMode={touchMode}
            viewMode={viewMode}
            onAddMedia={handleAddMedia}
            onBorderColorModeChange={setBorderColorMode}
            onCameraFilterChange={setCameraFilter}
            onSortDirectionToggle={() => setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')}
            onSortFieldChange={setSortField}
            onThumbnailDisplayModeChange={setThumbnailDisplayMode}
            onViewModeChange={setViewMode}
          />
        )}
      </div>

      <ImageGalleryVirtualizedContent
        containerRef={containerRef}
        viewMode={viewMode}
        rows={rows}
        listRows={listRows}
        galleryColumns={galleryColumns}
        rowVirtualizer={rowVirtualizer}
        listVirtualizer={listVirtualizer}
        selectedImageId={selectedImageId}
        borderColorMode={borderColorMode}
        matchedImageIds={matchedImageIds}
        pendingDeletions={pendingDeletions}
        matchesColor={matchesColor}
        matchesBlink={showMatches && matchesDisplayMode === 'blink'}
        metricBorderColorScale={metricBorderColorScale}
        thumbnailDisplayMode={thumbnailDisplayMode}
        debouncedIsScrolling={debouncedIsScrolling}
        isSettling={isSettling}
        isResizing={isResizing}
        lastNavigationToImageId={lastNavigationToImageId}
        touchMode={touchMode}
        hideImageOverlay={hideImageOverlay}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onRightClick={handleRightClick}
      />
      {failedCount > 0 && (
        <div className={`absolute left-2 right-2 z-30 ${touchMode ? 'bottom-2' : 'footer-status-clearance'}`}>
          <MediaLoadError
            message={`${failedCount} ${failedCount === 1 ? 'file' : 'files'} could not be loaded.`}
            retryLabel="Retry loading gallery images and masks"
            onRetry={retry}
          />
        </div>
      )}
    </div>
  );
}
