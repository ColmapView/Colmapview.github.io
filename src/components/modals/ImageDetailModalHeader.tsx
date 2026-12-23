import type { PointerEvent } from 'react';
import type { Camera, Image, ImageId } from '../../types/colmap';
import { CameraPoseInfoDisplay } from './ImageDetailMedia';
import {
  getCameraDeletionTitle,
  getDeleteScopeButtonClassName,
  getDesktopImageDetailTitle,
  getDesktopHeaderCloseButtonState,
  getDesktopHeaderDragStyle,
  getFrameDeletionTitle,
  getImageDetailHeaderTitleClassName,
  getImageDeletionTitle,
  getTouchHeaderCloseButtonState,
  getTouchImageDetailTitle,
} from './imageDetailModalHeaderViewModel';
import { TOUCH, modalStyles } from '../../theme';
import { CloseIcon, TrashIcon } from '../../icons';

interface DeleteScopeButtonProps {
  scopeLabel: 'I' | 'C' | 'F';
  title: string;
  isMarked: boolean;
  onClick: () => void;
}

function DeleteScopeButton({ scopeLabel, title, isMarked, onClick }: DeleteScopeButtonProps) {
  return (
    <button
      onClick={onClick}
      onPointerDown={(event) => event.stopPropagation()}
      className={getDeleteScopeButtonClassName(isMarked)}
      title={title}
    >
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M3 6h18" />
        <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6" />
        <path d="M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" />
        <text x="12" y="18" textAnchor="middle" fontSize="11" fill="currentColor" stroke="none" fontWeight="bold">{scopeLabel}</text>
      </svg>
    </button>
  );
}

interface TouchImageDetailHeaderProps {
  camera: Camera;
  closeImageDetail: () => void;
  image: Image;
  isMarkedForDeletion: boolean;
  isMatchViewMode: boolean;
  isUnposed?: boolean;
  registrationStatus?: 'unposed' | 'unregistered';
  hasKnownDimensions?: boolean;
  matchedImage: Image | null;
  onRemovePhoto?: () => void;
}

export function TouchImageDetailHeader({
  camera,
  closeImageDetail,
  image,
  isMarkedForDeletion,
  isMatchViewMode,
  isUnposed = false,
  registrationStatus,
  hasKnownDimensions = true,
  matchedImage,
  onRemovePhoto,
}: TouchImageDetailHeaderProps) {
  const closeButtonState = getTouchHeaderCloseButtonState();
  const statusLabel = registrationStatus === 'unregistered' ? 'Unregistered' : 'Unposed';

  return (
    <div className="flex flex-col bg-ds-secondary flex-shrink-0">
      <div className="flex items-center justify-between px-3 h-11 gap-2">
        <span
          className={getImageDetailHeaderTitleClassName({
            variant: 'touch',
            isMarkedForDeletion,
          })}
        >
          {getTouchImageDetailTitle({
            imageName: image.name,
            matchedImageName: matchedImage?.name,
            isMatchViewMode,
          })}
        </span>
        {isUnposed && onRemovePhoto && (
          <button
            type="button"
            data-testid="remove-photo-btn"
            aria-label="Remove photo"
            title="Remove photo"
            onClick={onRemovePhoto}
            className={`${modalStyles.toolHeaderClose} hover-ds-text-error hover-bg-ds-error-20`}
            style={{ minWidth: TOUCH.minTapTarget, minHeight: TOUCH.minTapTarget }}
          >
            <TrashIcon className="w-5 h-5" />
          </button>
        )}
        <button
          onClick={closeImageDetail}
          className={closeButtonState.className}
          style={closeButtonState.style}
          title={closeButtonState.title}
        >
          <CloseIcon className="w-5 h-5" />
        </button>
      </div>
      {!isMatchViewMode && (
        <div className="px-3 pb-1.5 overflow-x-auto">
          {isUnposed ? (
            <div className="flex items-center gap-2 text-xs text-ds-secondary">
              <span data-testid="unposed-metadata-badge">{statusLabel}</span>
              {hasKnownDimensions && camera.width > 0 && camera.height > 0 && (
                <>
                  <span className="text-ds-muted">|</span>
                  <span className="font-mono text-ds-primary">
                    {camera.width}<span className="text-ds-muted">×</span>{camera.height}
                  </span>
                </>
              )}
            </div>
          ) : (
            <CameraPoseInfoDisplay camera={camera} qvec={image.qvec} tvec={image.tvec} />
          )}
        </div>
      )}
    </div>
  );
}

interface DesktopImageDetailHeaderProps {
  cameraAllMarked: boolean;
  closeImageDetail: () => void;
  currentMatchCount: number;
  frameAllMarked: boolean;
  frameImageIds: ImageId[];
  handleDeleteToggle: () => void;
  handleDragStart: (event: PointerEvent<HTMLElement>) => void;
  handleToggleCamera: () => void;
  handleToggleFrame: () => void;
  image: Image;
  imageDetailId: ImageId;
  isMarkedForDeletion: boolean;
  isMatchViewMode: boolean;
  isUnposed?: boolean;
  registrationStatus?: 'unposed' | 'unregistered';
  matchedImage: Image | null;
  multiCamera: boolean;
  onRemovePhoto?: () => void;
}

export function DesktopImageDetailHeader({
  cameraAllMarked,
  closeImageDetail,
  currentMatchCount,
  frameAllMarked,
  frameImageIds,
  handleDeleteToggle,
  handleDragStart,
  handleToggleCamera,
  handleToggleFrame,
  image,
  imageDetailId,
  isMarkedForDeletion,
  isMatchViewMode,
  isUnposed = false,
  registrationStatus,
  matchedImage,
  multiCamera,
  onRemovePhoto,
}: DesktopImageDetailHeaderProps) {
  const closeButtonState = getDesktopHeaderCloseButtonState();

  return (
    <div
      // Shared draggable-header token; text-xs is this header's deliberate
      // deviation — it is a dense info bar (name, stats, many small controls).
      className={`${modalStyles.toolHeader} text-xs`}
      onPointerDown={handleDragStart}
      style={getDesktopHeaderDragStyle()}
    >
      <span
        className={getImageDetailHeaderTitleClassName({
          variant: 'desktop',
          isMarkedForDeletion,
        })}
      >
        {getDesktopImageDetailTitle({
          imageName: image.name,
          matchedImageName: matchedImage?.name,
          isMatchViewMode,
          imageDetailId,
          currentMatchCount,
          isUnposed,
          registrationStatus,
        })}
      </span>
      <div className="flex items-center gap-1">
        {isUnposed && onRemovePhoto ? (
          <button
            type="button"
            data-testid="remove-photo-btn"
            aria-label="Remove photo"
            title="Remove photo"
            onClick={onRemovePhoto}
            onPointerDown={(event) => event.stopPropagation()}
            className={`${modalStyles.headerIconButton} text-ds-muted hover-ds-text-error hover-bg-ds-error-20`}
          >
            <TrashIcon className="w-4 h-4" />
          </button>
        ) : (
          <>
            <DeleteScopeButton
              scopeLabel="I"
              isMarked={isMarkedForDeletion}
              onClick={handleDeleteToggle}
              title={getImageDeletionTitle(isMarkedForDeletion)}
            />
            {multiCamera && (
              <DeleteScopeButton
                scopeLabel="C"
                isMarked={cameraAllMarked}
                onClick={handleToggleCamera}
                title={getCameraDeletionTitle(cameraAllMarked, image.cameraId)}
              />
            )}
            {frameImageIds.length > 0 && (
              <DeleteScopeButton
                scopeLabel="F"
                isMarked={frameAllMarked}
                onClick={handleToggleFrame}
                title={getFrameDeletionTitle(frameAllMarked)}
              />
            )}
          </>
        )}
        <button
          onClick={closeImageDetail}
          onPointerDown={(event) => event.stopPropagation()}
          className={closeButtonState.className}
          title={closeButtonState.title}
        >
          <CloseIcon className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
