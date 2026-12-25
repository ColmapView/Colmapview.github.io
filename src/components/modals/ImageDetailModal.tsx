import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { selectPagedSnapshot } from '../../store';
import { removeMediaEntryByPath } from '../../store/actions/deletionActions';
import { createPortal } from 'react-dom';
import { useHotkeys } from 'react-hotkeys-hook';
import { HOTKEYS } from '../../config/hotkeys';
import { DesktopImageDetailFrame, TouchImageDetailFrame } from './ImageDetailModalFrames';
import { ImageDetailNavigationControls } from './ImageDetailNavigationControls';
import { resolveMediaEntryForGalleryId } from '../gallery/imageGalleryDataViewModel';
import { useImageDetailDeletionActions } from './useImageDetailDeletionActions';
import { useImageDetailFiles } from './useImageDetailFiles';
import { useImageDetailMaskState } from './useImageDetailMaskState';
import { useImageDetailModalData } from './useImageDetailModalData';
import { useImageDetailMatchOpacity } from './useImageDetailMatchOpacity';
import { useImageDetailNavigationHandlers } from './useImageDetailNavigationHandlers';
import { useImageDetailStoreFacade } from './useImageDetailStoreFacade';
import { useLazyImagePoints2D } from './useLazyImagePoints2D';
import { MediaLoadError } from '../MediaLoadError';
import { useResetKeyedState } from '../../hooks/useResetKeyedState';
import { useCameraVideoWindow } from './useCameraVideoWindow';
import { buttonStyles } from '../../theme';
import { MAX_CACHED_VIDEO_BYTES } from '../../dataset/video/types';

const CameraVideoPlayer = lazy(() => import('./CameraVideoPlayer'));

export function ImageDetailModal() {
  const {
    data,
    ui: {
      imageDetailId,
      closeImageDetail,
      openImageDetail,
      showPoints2D,
      showPoints3D,
      setShowPoints2D,
      setShowPoints3D,
      showMatchesInModal,
      setShowMatchesInModal,
      matchedImageId,
      setMatchedImageId,
      touchMode,
      showModalControls,
    },
  } = useImageDetailStoreFacade();
  const { dataset, reconstruction, mediaLayer, wasmReconstruction } = data;
  const pagedSnapshot = selectPagedSnapshot(data);

  const {
    cameraAllMarked,
    frameAllMarked,
    frameImageIds,
    handleDeleteToggle,
    handleToggleCamera,
    handleToggleFrame,
    isMarkedForDeletion,
    multiCamera,
    pendingDeletions,
  } = useImageDetailDeletionActions({ reconstruction, imageDetailId });

  const {
    applyOpacityValue,
    handleOpacityDoubleClick,
    handleOpacityKeyDown,
    handleOpacityWheel,
    isEditingOpacity,
    matchLineOpacity,
    opacityInputRef,
    opacityInputValue,
    setMatchLineOpacity,
    setOpacityInputValue,
  } = useImageDetailMatchOpacity();

  const lazyPoints2D = useLazyImagePoints2D({
    reconstruction,
    wasmReconstruction,
    imageDetailId,
    matchedImageId,
    showPoints2D,
    showPoints3D,
    showMatchesInModal,
  });

  const [naturalDimState, setNaturalDimState] = useState<{ imageDetailId: number; width: number; height: number } | null>(null);
  const naturalDimensions = naturalDimState && naturalDimState.imageDetailId === imageDetailId
    ? { width: naturalDimState.width, height: naturalDimState.height }
    : null;
  const handleNaturalDimensions = useCallback((width: number, height: number) => {
    if (imageDetailId === null) return;
    setNaturalDimState((prev) =>
      prev && prev.imageDetailId === imageDetailId && prev.width === width && prev.height === height
        ? prev
        : { imageDetailId, width, height }
    );
  }, [imageDetailId]);

  const {
    camera,
    connectedImages,
    containerSize,
    currentMatchCount,
    hasKnownDimensions,
    loadingConnections,
    effectivePoints2D,
    handleDragStart,
    handleResizeStart,
    image,
    imageContainerRef,
    isMatchViewMode,
    isSyntheticMediaImage,
    matchLines,
    matchedCamera,
    matchedImage,
    mediaEntry,
    navigation: {
      currentIndex,
      hasNext,
      hasPrev,
      imageIds,
      nextImageId,
      prevImageId,
    },
    numPoints2D,
    numPoints3D,
    position,
    sideBySideLayout,
    singleImageLayout,
    size,
    verticalStackedLayout,
  } = useImageDetailModalData({
    reconstruction,
    mediaLayer,
    pagedSnapshot,
    imageDetailId,
    matchedImageId,
    showMatchesInModal,
    pendingDeletions,
    lazyPoints2D,
    naturalDimensions,
  });

  const handleRemovePhoto = useCallback(() => {
    if (!isSyntheticMediaImage || !mediaEntry) return;
    removeMediaEntryByPath(mediaEntry.path);
  }, [isSyntheticMediaImage, mediaEntry]);

  useEffect(() => {
    if (imageDetailId === null || !isSyntheticMediaImage || !mediaEntry) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const target = event.target;
      if (
        target instanceof HTMLElement
        && (
          target.tagName === 'INPUT'
          || target.tagName === 'TEXTAREA'
          || target.tagName === 'SELECT'
          || target.isContentEditable
        )
      ) {
        return;
      }
      event.preventDefault();
      removeMediaEntryByPath(mediaEntry.path);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [imageDetailId, isSyntheticMediaImage, mediaEntry]);

  const observationStream = useMemo(() =>
    image && pagedSnapshot
      ? { source: pagedSnapshot, image, matchedImage, matchCount: currentMatchCount }
      : undefined, [image, matchedImage, currentMatchCount, pagedSnapshot]);

  const videoSource = image ? dataset.getVideoSource(image.name) : undefined;
  const [videoRequested, setVideoRequested] = useResetKeyedState(videoSource && !isMatchViewMode ? videoSource.signal : undefined, false);
  const videoPlayable = Boolean(videoSource && videoSource.bytes <= MAX_CACHED_VIDEO_BYTES);
  const videoActive = videoRequested && videoPlayable;
  const previousImage = prevImageId === null ? undefined : reconstruction?.images.get(prevImageId);
  const nextImage = nextImageId === null ? undefined : reconstruction?.images.get(nextImageId);
  const videoCache = useCameraVideoWindow(videoActive, videoSource,
    previousImage ? dataset.getVideoSource(previousImage.name) : undefined,
    nextImage ? dataset.getVideoSource(nextImage.name) : undefined);

  const {
    imageSrc,
    maskFile,
    maskSrc,
    matchedImageSrc,
    imageFailed,
    maskFailed,
    matchedImageFailed,
    retryImage,
    retryMask,
    retryMatchedImage,
  } = useImageDetailFiles({
    dataset,
    reconstruction,
    imageDetailId,
    matchedImageId,
    image,
    matchedImage,
  });
  const hasMask = !!maskFile;

  const goToPrev = useCallback(() => {
    if (prevImageId !== null) {
      openImageDetail(prevImageId);
    }
  }, [prevImageId, openImageDetail]);

  const goToNext = useCallback(() => {
    if (nextImageId !== null) {
      openImageDetail(nextImageId);
    }
  }, [nextImageId, openImageDetail]);

  const {
    cycleMaskMode,
    handleMaskMouseLeave,
    handleMaskMouseMove,
    maskMode,
    splitX,
  } = useImageDetailMaskState(imageDetailId);

  const {
    handleMatchedImageWheel,
    handleTouchEnd,
    handleTouchMove,
    handleTouchStart,
  } = useImageDetailNavigationHandlers({
    disabled: videoActive,
    loadingConnections,
    imageContainerRef,
    showMatchesInModal,
    connectedImages,
    matchedImageId,
    hasMask,
    maskSrc,
    isMarkedForDeletion,
    onCycleMaskMode: cycleMaskMode,
    onPreviousImage: goToPrev,
    onNextImage: goToNext,
    onSetMatchedImageId: setMatchedImageId,
  });

  // Handle keyboard shortcuts using centralized hotkey system
  useHotkeys(
    HOTKEYS.closeModal.keys,
    closeImageDetail,
    { scopes: HOTKEYS.closeModal.scopes, enabled: imageDetailId !== null },
    [closeImageDetail]
  );

  useHotkeys(
    HOTKEYS.prevImage.keys,
    goToPrev,
    { scopes: HOTKEYS.prevImage.scopes, enabled: imageDetailId !== null && hasPrev },
    [hasPrev, goToPrev]
  );

  useHotkeys(
    HOTKEYS.nextImage.keys,
    goToNext,
    { scopes: HOTKEYS.nextImage.scopes, enabled: imageDetailId !== null && hasNext },
    [hasNext, goToNext]
  );

  if (imageDetailId === null || !image || !camera) return null;

  const videoPlayer = videoActive && videoSource ? <Suspense fallback={imageSrc ? <img src={imageSrc} alt="" className="absolute object-contain pointer-events-none"
    style={{ left: singleImageLayout.offsetX, top: singleImageLayout.offsetY, width: singleImageLayout.renderedImageWidth, height: singleImageLayout.renderedImageHeight }} /> : null}>
    <CameraVideoPlayer key={imageDetailId} source={videoSource} cache={videoCache} name={image.name} poster={imageSrc} layout={singleImageLayout} onClose={() => setVideoRequested(false)} />
  </Suspense> : undefined;
  const mediaActions = videoSource && !videoActive && !isMatchViewMode ? <button
    className={`absolute top-2 right-2 z-10 ${buttonStyles.base} ${buttonStyles.sizes.sm} ${buttonStyles.variants.secondary}`}
    aria-label={videoPlayable ? 'Play camera video' : 'Video playback unavailable'} disabled={!videoPlayable}
    title={videoPlayable ? 'Play from the matched frame. Exports keep the matched image.' : 'Matched image available; this recording exceeds the 256 MiB playback limit.'} onClick={() => setVideoRequested(true)}>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m7 3 15 9-15 9z" /></svg>Video
  </button> : undefined;

  const loadErrors = <>
    {loadingConnections && <span role="status" className="text-xs text-ds-secondary">Loading connected images…</span>}
    {imageFailed && <MediaLoadError message="Image could not be loaded." retryLabel="Retry image" onRetry={retryImage} />}
    {maskFailed && <MediaLoadError message="Mask could not be loaded." retryLabel="Retry mask" onRetry={retryMask} />}
    {isMatchViewMode && matchedImageFailed && <MediaLoadError message="Matched image could not be loaded." retryLabel="Retry matched image" onRetry={retryMatchedImage} />}
  </>;

  if (touchMode) {
    return createPortal(
      <TouchImageDetailFrame
        observationStream={observationStream}
        videoPlayer={videoPlayer}
        mediaActions={mediaActions}
        loadErrors={loadErrors}
        camera={camera}
        closeImageDetail={closeImageDetail}
        connectedImages={connectedImages}
        containerSize={containerSize}
        currentIndex={currentIndex}
        effectivePoints2D={effectivePoints2D}
        handleTouchEnd={handleTouchEnd}
        handleTouchMove={handleTouchMove}
        handleTouchStart={handleTouchStart}
        hasNext={hasNext}
        hasPrev={hasPrev}
        image={image}
        imageContainerRef={imageContainerRef}
        imageIds={imageIds}
        imageSrc={imageSrc}
        maskSrc={maskSrc}
        maskMode={maskMode}
        splitX={splitX}
        isMarkedForDeletion={isMarkedForDeletion}
        isMatchViewMode={isMatchViewMode}
        isUnposed={isSyntheticMediaImage}
        registrationStatus={mediaEntry?.registrationStatus === 'registered' ? undefined : mediaEntry?.registrationStatus}
        hasKnownDimensions={hasKnownDimensions}
        matchLineOpacity={matchLineOpacity}
        matchLines={matchLines}
        matchedCamera={matchedCamera}
        matchedImage={matchedImage}
        matchedImageId={matchedImageId}
        matchedImageSrc={matchedImageSrc}
        numPoints2D={numPoints2D}
        numPoints3D={numPoints3D}
        setMatchedImageId={setMatchedImageId}
        setMatchLineOpacity={setMatchLineOpacity}
        setShowMatchesInModal={setShowMatchesInModal}
        setShowPoints2D={setShowPoints2D}
        setShowPoints3D={setShowPoints3D}
        showMatchesInModal={showMatchesInModal}
        showModalControls={showModalControls}
        showPoints2D={showPoints2D}
        showPoints3D={showPoints3D}
        singleImageLayout={singleImageLayout}
        verticalStackedLayout={verticalStackedLayout}
        onNext={goToNext}
        onPrev={goToPrev}
        onRemovePhoto={isSyntheticMediaImage ? handleRemovePhoto : undefined}
        onNaturalDimensions={isSyntheticMediaImage && !mediaEntry?.width ? handleNaturalDimensions : undefined}
      />,
      document.body
    );
  }

  return createPortal(
    <DesktopImageDetailFrame
      observationStream={observationStream}
      videoPlayer={videoPlayer}
      mediaActions={mediaActions}
      loadErrors={loadErrors}
      camera={camera}
      cameraAllMarked={cameraAllMarked}
      closeImageDetail={closeImageDetail}
      connectedImages={connectedImages}
      containerSize={containerSize}
      currentMatchCount={currentMatchCount}
      cycleMaskMode={cycleMaskMode}
      effectivePoints2D={effectivePoints2D}
      frameAllMarked={frameAllMarked}
      frameImageIds={frameImageIds}
      handleDeleteToggle={handleDeleteToggle}
      handleDragStart={handleDragStart}
      handleMaskMouseLeave={handleMaskMouseLeave}
      handleMaskMouseMove={handleMaskMouseMove}
      handleMatchedImageWheel={handleMatchedImageWheel}
      handleOpacityDoubleClick={handleOpacityDoubleClick}
      handleOpacityKeyDown={handleOpacityKeyDown}
      handleOpacityWheel={handleOpacityWheel}
      handleResizeStart={handleResizeStart}
      handleToggleCamera={handleToggleCamera}
      handleToggleFrame={handleToggleFrame}
      hasMask={hasMask}
      image={image}
      imageContainerRef={imageContainerRef}
      imageDetailId={imageDetailId}
      imageSrc={imageSrc}
      isEditingOpacity={isEditingOpacity}
      isMarkedForDeletion={isMarkedForDeletion}
      isMatchViewMode={isMatchViewMode}
      isUnposed={isSyntheticMediaImage}
      registrationStatus={mediaEntry?.registrationStatus === 'registered' ? undefined : mediaEntry?.registrationStatus}
      hasKnownDimensions={hasKnownDimensions}
      maskMode={maskMode}
      maskSrc={maskSrc}
      matchLineOpacity={matchLineOpacity}
      matchLines={matchLines}
      matchedCamera={matchedCamera}
      matchedImage={matchedImage}
      matchedImageId={matchedImageId}
      matchedImageSrc={matchedImageSrc}
      multiCamera={multiCamera}
      navigationControls={isSyntheticMediaImage ? (
        <ImageDetailNavigationControls
          variant="desktop"
          showJumpInput={false}
          hasPrev={hasPrev}
          hasNext={hasNext}
          currentIndex={currentIndex}
          imageCount={imageIds.length}
          onPrev={goToPrev}
          onNext={goToNext}
        />
      ) : (
        <ImageDetailNavigationControls
          variant="desktop"
          hasPrev={hasPrev}
          hasNext={hasNext}
          imageDetailId={imageDetailId}
          imageCount={imageIds.length}
          onPrev={goToPrev}
          onNext={goToNext}
          onOpenImageId={openImageDetail}
          imageExists={(id) => Boolean(reconstruction?.images.has(id) || resolveMediaEntryForGalleryId(reconstruction, mediaLayer, id))}
        />
      )}
      numPoints2D={numPoints2D}
      numPoints3D={numPoints3D}
      opacityInputRef={opacityInputRef}
      opacityInputValue={opacityInputValue}
      position={position}
      setMatchedImageId={setMatchedImageId}
      setMatchLineOpacity={setMatchLineOpacity}
      setOpacityInputValue={setOpacityInputValue}
      setShowMatchesInModal={setShowMatchesInModal}
      setShowPoints2D={setShowPoints2D}
      setShowPoints3D={setShowPoints3D}
      showMatchesInModal={showMatchesInModal}
      showPoints2D={showPoints2D}
      showPoints3D={showPoints3D}
      sideBySideLayout={sideBySideLayout}
      singleImageLayout={singleImageLayout}
      size={size}
      splitX={splitX}
      onOpacityBlur={applyOpacityValue}
      onRemovePhoto={isSyntheticMediaImage ? handleRemovePhoto : undefined}
      onNaturalDimensions={isSyntheticMediaImage && !mediaEntry?.width ? handleNaturalDimensions : undefined}
    />,
    document.body
  );
}

