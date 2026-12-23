import type { MouseEvent } from 'react';
import type { Camera, Image, Point2D } from '../../types/colmap';
import { getMatchImagePairRenderState } from './imageDetailMatchImagePairViewModel';
import type { MatchViewLayout, SingleImageLayout, Size2D } from './imageDetailLayoutViewModel';
import type { MaskMode } from './imageDetailMaskViewModel';
import { getSingleImageViewRenderState } from './imageDetailSingleImageViewModel';
import type { MatchLine } from './imageDetailViewModel';
import type { ImageObservationStream } from './imageDetailObservationPages';
import {
  DeletedCrossOverlay,
  ImagePlaceholder,
  KeypointCanvas,
  MatchCanvas,
} from './ImageDetailMedia';

interface MatchImagePairProps {
  observationStream?: ImageObservationStream;
  image: Image;
  camera: Camera;
  imageSrc: string | null;
  matchedImage: Image | null;
  matchedCamera: Camera | null;
  matchedImageSrc: string | null;
  layout: MatchViewLayout;
  containerSize: Size2D;
  matchLines: MatchLine[];
  matchLineOpacity: number;
}

export function MatchImagePair({
  observationStream,
  image,
  camera,
  imageSrc,
  matchedImage,
  matchedCamera,
  matchedImageSrc,
  layout,
  containerSize,
  matchLines,
  matchLineOpacity,
}: MatchImagePairProps) {
  const { image1, image2 } = layout;
  const viewState = getMatchImagePairRenderState({
    layout,
    hasImageSrc: Boolean(imageSrc),
    hasMatchedImageSrc: Boolean(matchedImageSrc),
    hasMatchedCamera: Boolean(matchedCamera),
    matchLineCount: observationStream?.matchCount ?? matchLines.length,
  });

  return (
    <>
      {viewState.primaryImage.showImage && (
        <img
          src={imageSrc ?? ''}
          alt={image.name}
          className="absolute object-contain"
          style={viewState.primaryImage.imageStyle}
          draggable={false}
        />
      )}
      {viewState.primaryImage.showPlaceholder && (
        <ImagePlaceholder
          width={image1.width}
          height={image1.height}
          cameraWidth={camera.width}
          cameraHeight={camera.height}
          label={image.name}
          style={viewState.primaryImage.placeholderStyle}
        />
      )}
      {viewState.matchedImage.showImage && (
        <img
          src={matchedImageSrc ?? ''}
          alt={matchedImage?.name || ''}
          className="absolute object-contain"
          style={viewState.matchedImage.imageStyle}
          draggable={false}
        />
      )}
      {matchedCamera && viewState.matchedImage.showPlaceholder && (
        <ImagePlaceholder
          width={image2.width}
          height={image2.height}
          cameraWidth={matchedCamera.width}
          cameraHeight={matchedCamera.height}
          label={matchedImage?.name}
          style={viewState.matchedImage.placeholderStyle}
        />
      )}
      {viewState.showMatchLines && (
        <MatchCanvas
          observationStream={observationStream}
          lines={matchLines}
          layout={layout}
          containerWidth={containerSize.width}
          containerHeight={containerSize.height}
          lineOpacity={matchLineOpacity}
        />
      )}
    </>
  );
}

interface SingleImageViewProps {
  observationStream?: ImageObservationStream;
  image: Image;
  camera: Camera;
  imageSrc: string | null;
  maskSrc?: string | null;
  layout: SingleImageLayout;
  containerSize: Size2D;
  isMarkedForDeletion: boolean;
  showPoints2D: boolean;
  showPoints3D: boolean;
  points2D: Point2D[];
  maskMode?: MaskMode;
  splitX?: number;
  maskEnabled?: boolean;
  onMaskClick?: () => void;
  onMaskMouseMove?: (event: MouseEvent<HTMLDivElement>) => void;
  onMaskMouseLeave?: () => void;
  onNaturalDimensions?: (width: number, height: number) => void;
}

export function SingleImageView({
  observationStream,
  image,
  camera,
  imageSrc,
  maskSrc = null,
  layout,
  containerSize,
  isMarkedForDeletion,
  showPoints2D,
  showPoints3D,
  points2D,
  maskMode = 'hover',
  splitX = 0.5,
  maskEnabled = false,
  onMaskClick,
  onMaskMouseMove,
  onMaskMouseLeave,
  onNaturalDimensions,
}: SingleImageViewProps) {
  const { renderedImageWidth, renderedImageHeight } = layout;
  const viewState = getSingleImageViewRenderState({
    layout,
    isMarkedForDeletion,
    showPoints2D,
    showPoints3D,
    pointCount: observationStream?.image.numPoints2D ?? points2D.length,
    // With no photograph to hover over, show the available mask immediately.
    maskMode: !imageSrc && maskMode === 'hover' ? 'mask' : maskMode,
    splitX,
    maskEnabled,
    hasMaskSrc: Boolean(maskSrc),
  });

  return (
    <div
      className="group absolute inset-0"
      onClick={viewState.canShowMask ? onMaskClick : undefined}
      onMouseMove={viewState.canShowMask ? onMaskMouseMove : undefined}
      onMouseLeave={viewState.canShowMask ? onMaskMouseLeave : undefined}
      style={viewState.containerStyle}
    >
      {viewState.canShowRenderedArea && (
        <>
          {imageSrc ? (
            <>
              <img
                src={imageSrc}
                alt={image.name}
                className="absolute object-contain pointer-events-none"
                style={viewState.imageStyle}
                draggable={false}
                onLoad={onNaturalDimensions ? (e) => {
                  const { naturalWidth, naturalHeight } = e.currentTarget;
                  if (naturalWidth > 0 && naturalHeight > 0) {
                    onNaturalDimensions(naturalWidth, naturalHeight);
                  }
                } : undefined}
              />
              {viewState.showDeletedOverlay && (
                <DeletedCrossOverlay
                  width={renderedImageWidth}
                  height={renderedImageHeight}
                  style={viewState.mediaOverlayStyle}
                />
              )}
            </>
          ) : (
            <ImagePlaceholder
              width={renderedImageWidth}
              height={renderedImageHeight}
              cameraWidth={camera.width}
              cameraHeight={camera.height}
              label="No image loaded"
              style={viewState.mediaOverlayStyle}
            />
          )}
          {viewState.canShowMask && (
            <img
              src={maskSrc ?? ''}
              alt="mask"
              className={viewState.maskClassName}
              style={viewState.maskStyle}
              draggable={false}
            />
          )}
          {!imageSrc && viewState.canShowMask && maskMode !== 'image' && (
            <span
              className="absolute rounded bg-black/70 px-2 py-1 text-xs text-white pointer-events-none"
              style={{ left: layout.offsetX + 8, top: layout.offsetY + 8 }}
            >
              Mask only · original image unavailable
            </span>
          )}
        </>
      )}
      {viewState.showKeypoints && (
        <KeypointCanvas
          observationStream={observationStream}
          points2D={points2D}
          camera={camera}
          imageWidth={renderedImageWidth}
          imageHeight={renderedImageHeight}
          containerWidth={containerSize.width}
          containerHeight={containerSize.height}
          showPoints2D={showPoints2D}
          showPoints3D={showPoints3D}
        />
      )}
    </div>
  );
}
