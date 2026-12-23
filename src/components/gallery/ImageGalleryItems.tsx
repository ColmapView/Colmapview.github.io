import { memo } from 'react';
import { useThumbnail } from '../../hooks/useThumbnail';
import { useMaskedThumbnail } from '../../hooks/useMaskedThumbnail';
import {
  formatSplatPsnrValue,
  formatSplatSsimValue,
  hasSplatPsnrValue,
  hasSplatSsimValue,
} from '../viewer3d/splatPsnrMetric';
import {
  listStyles,
  galleryStyles,
} from '../../theme';
import type { SplatMetricColorScale } from '../viewer3d/splatPsnrMetric';
import { ImageGalleryDeletedOverlay } from './ImageGalleryDeletedOverlay';
import { ImageGalleryItemHoverCard } from './ImageGalleryItemHoverCard';
import { getGalleryImageBorderColor } from './imageGalleryBorderColorViewModel';
import {
  getDeletionImageStyle,
  getDeletionPlaceholderStyle,
  getGalleryItemFrameStyle,
  getGalleryItemVignetteStyle,
  getListItemFrameStyle,
} from './imageGalleryStyleViewModel';
import { useImageGalleryItemInteractions } from './useImageGalleryItemInteractions';
import { useImageGalleryItemStoreFacade } from './useImageGalleryItemStoreFacade';
import type {
  GalleryBorderColorMode,
  GalleryThumbnailDisplayMode,
  ImageData,
} from './useImageGalleryViewModel';

/** Stand-in shown in a grid tile until its thumbnail resolves. */
export const GALLERY_THUMBNAIL_PLACEHOLDER = '...';

export interface GalleryItemProps {
  img: ImageData;
  borderColorMode: GalleryBorderColorMode;
  isSelected: boolean;
  isMatched: boolean;
  isMarkedForDeletion: boolean;
  matchesColor: string;
  matchesBlink: boolean;
  metricBorderColorScale: SplatMetricColorScale | null;
  thumbnailDisplayMode: GalleryThumbnailDisplayMode;
  onClick: (id: number) => void;
  onDoubleClick: (id: number) => void;
  onRightClick: (id: number) => void;
  isScrolling: boolean;
  skipImages: boolean;
  isSettling: boolean;
  isResizing: boolean;
  wouldGoBack: boolean;
  touchMode?: boolean;
  hideOverlay?: boolean;
}

export const GalleryItem = memo(function GalleryItem({
  img,
  borderColorMode,
  isSelected,
  isMatched,
  isMarkedForDeletion,
  matchesColor,
  matchesBlink,
  metricBorderColorScale,
  thumbnailDisplayMode,
  onClick,
  onDoubleClick,
  onRightClick,
  isScrolling,
  skipImages,
  isSettling,
  isResizing,
  wouldGoBack,
  touchMode = false,
  hideOverlay = false,
}: GalleryItemProps) {
  const { multiCamera } = useImageGalleryItemStoreFacade();
  const canLoadThumbnail = !isScrolling && !skipImages && !isSettling && !isResizing;
  const isGeneratedMaskedImage = thumbnailDisplayMode === 'maskedImage' || thumbnailDisplayMode === 'inverseMaskedImage';
  const imageSrc = useThumbnail(img.file, img.name, canLoadThumbnail && thumbnailDisplayMode !== 'mask' && !isGeneratedMaskedImage,
    { retainCached: !skipImages && thumbnailDisplayMode !== 'mask' && !isGeneratedMaskedImage });
  const maskSrc = useThumbnail(img.maskFile, `mask:${img.name}`, canLoadThumbnail && thumbnailDisplayMode !== 'image' && !isGeneratedMaskedImage,
    { retainCached: !skipImages && thumbnailDisplayMode !== 'image' && !isGeneratedMaskedImage });
  const maskedImageSrc = useMaskedThumbnail(
    img.file,
    img.maskFile,
    img.name,
    canLoadThumbnail && isGeneratedMaskedImage,
    thumbnailDisplayMode === 'inverseMaskedImage'
  );
  const src = thumbnailDisplayMode === 'mask'
    ? maskSrc
    : isGeneratedMaskedImage
      ? maskedImageSrc
      : imageSrc;
  const showMaskOverlay = thumbnailDisplayMode === 'hoverMask' && Boolean(maskSrc);
  const maskOverlayClass = thumbnailDisplayMode === 'hoverMask'
    ? `${galleryStyles.itemImage} pointer-events-none opacity-0 transition-opacity group-hover:opacity-50`
    : `${galleryStyles.itemImage} pointer-events-none opacity-50`;
  const { hovered, mousePos, itemHandlers } = useImageGalleryItemInteractions({
    imageId: img.imageId,
    isSelected,
    isScrolling,
    touchMode,
    onClick,
    onDoubleClick,
    onRightClick,
  });

  const borderClass = isSelected
    ? galleryStyles.itemSelected
    : isMatched
      ? `${matchesBlink ? 'matches-blink' : ''}`
      : galleryStyles.itemHover;
  const itemBorderColor = getGalleryImageBorderColor(img, borderColorMode, metricBorderColorScale);
  const registrationBadgeLabel = img.registrationStatus === 'unregistered'
    ? 'Unregistered'
    : img.cameraId === -1 && img.registrationStatus === 'unposed'
      ? 'Unposed'
      : null;
  const frameStyle = getGalleryItemFrameStyle({ isMatched, isSelected, itemBorderColor, matchesColor });
  return (
    <div
      className={`${galleryStyles.itemAspect} group ${galleryStyles.item} ${borderClass}`}
      style={frameStyle}
      {...itemHandlers}
    >
      <div className={galleryStyles.itemInner}>
        {src ? (
          <img
            src={src}
            alt={thumbnailDisplayMode === 'mask' ? `${img.name} mask` : img.name}
            className={galleryStyles.itemImage}
            style={getDeletionImageStyle(isMarkedForDeletion)}
            draggable={false}
          />
        ) : (
          <div
            className={galleryStyles.placeholder}
            style={getDeletionPlaceholderStyle(isMarkedForDeletion)}
          >
            {img.photoMissing && thumbnailDisplayMode !== 'mask' ? 'Photo unavailable' : GALLERY_THUMBNAIL_PLACEHOLDER}
          </div>
        )}
        {showMaskOverlay && (
          <img
            src={maskSrc ?? ''}
            alt={`${img.name} mask`}
            className={maskOverlayClass}
            style={getDeletionImageStyle(isMarkedForDeletion)}
            draggable={false}
          />
        )}
        {isMarkedForDeletion && <ImageGalleryDeletedOverlay className="absolute inset-0 pointer-events-none z-20" strokeWidth={1.5} />}
        {!isSelected && !isMarkedForDeletion && (
          <div
            className="absolute inset-0 pointer-events-none z-10"
            style={getGalleryItemVignetteStyle()}
          />
        )}
      </div>
      {registrationBadgeLabel && (
        <span
          data-testid="registration-badge"
          className={galleryStyles.registrationBadge}
        >
          {registrationBadgeLabel}
        </span>
      )}
      {!hideOverlay && (
        <div className={`${galleryStyles.overlay} z-20`}>
          <div className={galleryStyles.overlayText}>{img.name}</div>
        </div>
      )}
      {!touchMode && hovered && mousePos && (
        <ImageGalleryItemHoverCard
          img={img}
          multiCamera={multiCamera}
          isSelected={isSelected}
          isMatched={isMatched}
          wouldGoBack={wouldGoBack}
          mousePos={mousePos}
        />
      )}
    </div>
  );
});

export const ListItem = memo(function ListItem({
  img,
  borderColorMode,
  isSelected,
  isMatched,
  isMarkedForDeletion,
  matchesColor,
  matchesBlink,
  metricBorderColorScale,
  thumbnailDisplayMode,
  onClick,
  onDoubleClick,
  onRightClick,
  isScrolling,
  skipImages,
  isSettling,
  isResizing,
  wouldGoBack,
  touchMode = false,
}: GalleryItemProps) {
  const { multiCamera } = useImageGalleryItemStoreFacade();
  const canLoadThumbnail = !isScrolling && !skipImages && !isSettling && !isResizing;
  const isGeneratedMaskedImage = thumbnailDisplayMode === 'maskedImage' || thumbnailDisplayMode === 'inverseMaskedImage';
  const imageSrc = useThumbnail(img.file, img.name, canLoadThumbnail && thumbnailDisplayMode !== 'mask' && !isGeneratedMaskedImage,
    { retainCached: !skipImages && thumbnailDisplayMode !== 'mask' && !isGeneratedMaskedImage });
  const maskSrc = useThumbnail(img.maskFile, `mask:${img.name}`, canLoadThumbnail && thumbnailDisplayMode !== 'image' && !isGeneratedMaskedImage,
    { retainCached: !skipImages && thumbnailDisplayMode !== 'image' && !isGeneratedMaskedImage });
  const maskedImageSrc = useMaskedThumbnail(
    img.file,
    img.maskFile,
    img.name,
    canLoadThumbnail && isGeneratedMaskedImage,
    thumbnailDisplayMode === 'inverseMaskedImage'
  );
  const src = thumbnailDisplayMode === 'mask'
    ? maskSrc
    : isGeneratedMaskedImage
      ? maskedImageSrc
      : imageSrc;
  const showMaskOverlay = thumbnailDisplayMode === 'hoverMask' && Boolean(maskSrc);
  const maskOverlayClass = thumbnailDisplayMode === 'hoverMask'
    ? 'absolute inset-0 w-full h-full object-cover pointer-events-none opacity-0 transition-opacity group-hover:opacity-50'
    : 'absolute inset-0 w-full h-full object-cover pointer-events-none opacity-50';
  const { hovered, mousePos, itemHandlers } = useImageGalleryItemInteractions({
    imageId: img.imageId,
    isSelected,
    isScrolling,
    touchMode,
    onClick,
    onDoubleClick,
    onRightClick,
  });

  const borderClass = isSelected
    ? listStyles.itemSelected
    : isMatched
      ? `${matchesBlink ? 'matches-blink' : ''}`
      : listStyles.itemHover;
  const itemBorderColor = getGalleryImageBorderColor(img, borderColorMode, metricBorderColorScale);
  const registrationBadgeLabel = img.registrationStatus === 'unregistered'
    ? 'Unregistered'
    : img.cameraId === -1 && img.registrationStatus === 'unposed'
      ? 'Unposed'
      : null;
  const isUnposed = img.imageId < 0 || img.registrationStatus === 'unposed' || img.registrationStatus === 'unregistered';
  const hasDimensions = img.cameraWidth > 0 && img.cameraHeight > 0;
  const subtitleParts: string[] = [];
  if (!isUnposed) {
    subtitleParts.push(multiCamera ? `#${img.cameraId}:${img.imageId}` : `#${img.imageId}`);
  }
  if (hasDimensions) {
    subtitleParts.push(`${img.cameraWidth}×${img.cameraHeight}`);
  }
  const hasPsnr = hasSplatPsnrValue(img.splatPsnr);
  const hasSsim = hasSplatSsimValue(img.splatSsim);
  const hasSplatMetrics = hasPsnr || hasSsim;
  const splatMetricPairValue = `${formatSplatPsnrValue(img.splatPsnr)}/${formatSplatSsimValue(img.splatSsim)}`;
  const compactValues = [
    `${img.numPoints3D}/${img.numPoints2D}`,
    ...(img.covisibleCount >= 0 ? [String(img.covisibleCount)] : []),
    img.avgError.toFixed(2),
    ...(hasSplatMetrics ? [splatMetricPairValue] : []),
  ];
  const compactLabels = [
    'pts',
    ...(img.covisibleCount >= 0 ? ['covis'] : []),
    'err',
    ...(hasSplatMetrics ? ['psnr/ssim'] : []),
  ];

  return (
    <div
      style={getListItemFrameStyle({ isMatched, isSelected, itemBorderColor, matchesColor })}
      className={`${listStyles.item} group px-3 list-stats-container ${borderClass}`}
      {...itemHandlers}
    >
      <div className={`${listStyles.thumbnail} ${listStyles.thumbnailSize} relative`}>
        {src ? (
          <img
            src={src}
            alt={thumbnailDisplayMode === 'mask' ? `${img.name} mask` : img.name}
            className="w-full h-full object-cover"
            style={getDeletionImageStyle(isMarkedForDeletion)}
            draggable={false}
          />
        ) : (
          <div
            className={listStyles.thumbnailPlaceholder}
            style={getDeletionPlaceholderStyle(isMarkedForDeletion)}
          >
            {isUnposed ? GALLERY_THUMBNAIL_PLACEHOLDER : img.imageId}
          </div>
        )}
        {showMaskOverlay && (
          <img
            src={maskSrc ?? ''}
            alt={`${img.name} mask`}
            className={maskOverlayClass}
            style={getDeletionImageStyle(isMarkedForDeletion)}
            draggable={false}
          />
        )}
        {isMarkedForDeletion && <ImageGalleryDeletedOverlay />}
      </div>
      <div className={listStyles.content}>
        <div className={listStyles.title}>{img.name}</div>
        <div className={listStyles.subtitle}>
          {subtitleParts.join(' · ')}
          {registrationBadgeLabel && (
            <span data-testid="registration-badge">
              {subtitleParts.length > 0 ? ' · ' : ''}
              {registrationBadgeLabel}
            </span>
          )}
          {img.photoMissing && `${subtitleParts.length > 0 || registrationBadgeLabel ? ' · ' : ''}Photo unavailable`}
        </div>
      </div>
      {!isUnposed && (
        <>
          <div className="flex-shrink-0 text-right list-stats-compact">
            <div className="text-ds-primary text-xs whitespace-nowrap">{compactValues.join(' · ')}</div>
            <div className="text-ds-muted text-xs whitespace-nowrap">{compactLabels.join(' · ')}</div>
          </div>
          <div className="flex-shrink-0 text-right list-stats-full">
            <div className="text-ds-primary text-sm">{img.numPoints3D}<span className="text-ds-muted">/{img.numPoints2D}</span></div>
            <div className="text-ds-muted text-xs">3D/2D pts</div>
          </div>
          {img.covisibleCount >= 0 && (
            <div className="flex-shrink-0 text-right w-16 list-stats-full">
              <div className="text-ds-primary text-sm">{img.covisibleCount}</div>
              <div className="text-ds-muted text-xs">covisible</div>
            </div>
          )}
          <div className="flex-shrink-0 text-right w-16 list-stats-full">
            <div className="text-ds-primary text-sm">{img.avgError.toFixed(2)}</div>
            <div className="text-ds-muted text-xs">avg err</div>
          </div>
          {hasSplatMetrics && (
            <div className="flex-shrink-0 text-right w-24 list-stats-full">
              <div className="text-ds-primary text-sm whitespace-nowrap">{splatMetricPairValue}</div>
              <div className="text-ds-muted text-xs whitespace-nowrap">PSNR/SSIM</div>
            </div>
          )}
        </>
      )}
      {!touchMode && hovered && mousePos && (
        <ImageGalleryItemHoverCard
          img={img}
          multiCamera={multiCamera}
          isSelected={isSelected}
          isMatched={isMatched}
          wouldGoBack={wouldGoBack}
          mousePos={mousePos}
          showStats={false}
        />
      )}
    </div>
  );
});
