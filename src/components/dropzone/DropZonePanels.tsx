import { useId, useRef, useState } from 'react';
import {
  emptyStateStyles,
  floatingPanelStyles,
} from '../../theme';
import {
  CloseIcon,
  InfoIcon,
  PlusIcon,
  FileJsonIcon,
  LinkIcon,
  ResetIcon,
  UploadIcon,
} from '../../icons';
import { publicAsset } from '../../utils/paths';
import { getHubCatalogUrl } from '../../features/colmapviewHub/config';
import { ProfileDropdown } from './ProfileDropdown';
import { DatasetAccountButtons } from './DatasetAccountButtons';
import { LoadJsonHoverCard, LoadUrlHoverCard } from './DropZoneHoverCards';
import {
  DROP_ZONE_ACTION_LABELS,
  DROP_ZONE_BROWSE_BOX_CLASS,
  DROP_ZONE_BROWSE_LABEL,
  DROP_ZONE_DESKTOP_ACTION_BUTTON_ICON_CLASS,
  DROP_ZONE_DESKTOP_MESSAGE,
  DROP_ZONE_DESKTOP_OVERLAY_CLASS,
  DROP_ZONE_DISMISS_TOOLTIP,
  DROP_ZONE_ICON_BUTTON_CLASS,
  DROP_ZONE_INFO_LINES,
  DROP_ZONE_RESET_CONFIG_TOOLTIP,
  DROP_ZONE_TOUCH_ACTION_ICON_CLASS,
  DROP_ZONE_TOUCH_CLOSE_BUTTON_CLASS,
  DROP_ZONE_TOUCH_FOOTER,
  DROP_ZONE_TOUCH_OVERLAY_CLASS,
  DROP_ZONE_TOUCH_SUBTITLE,
  DROP_ZONE_TOUCH_TITLE,
  DROP_ZONE_UPLOAD_CONFIG_TOOLTIP,
  getDesktopDropZoneActionButtonClass,
  getDropZoneInfoLineClass,
  getDropZonePanelOverlayStyle,
  getTouchDropZoneExploreButtonClass,
  getTouchDropZoneSelectMediaButtonClass,
  getTouchDropZoneUrlButtonClass,
  type HoveredDropZoneButton,
} from './dropZonePanelViewModel';

export interface DesktopDropZonePanelProps {
  urlLoading: boolean;
  offsetForGallery?: boolean;
  onOpenUrlModal: () => void;
  onLoadRemoteDataset: (url: string) => void;
  onOpenManifestFile: () => void;
  onBrowse: () => void;
  onUploadConfig: () => void;
  onResetConfig: () => void;
  onDismiss: () => void;
  onDownloadExampleManifest: () => void;
}

export interface TouchDropZonePanelProps {
  urlLoading: boolean;
  onOpenUrlModal: () => void;
  onLoadRemoteDataset: (url: string) => void;
  onSelectMedia?: () => void;
  onDismiss: () => void;
}

export function DesktopDropZonePanel({
  urlLoading,
  offsetForGallery = false,
  onOpenUrlModal,
  onLoadRemoteDataset,
  onOpenManifestFile,
  onBrowse,
  onUploadConfig,
  onResetConfig,
  onDismiss,
  onDownloadExampleManifest,
}: DesktopDropZonePanelProps) {
  const [hoveredButton, setHoveredButton] = useState<HoveredDropZoneButton>(null);
  const [showFormatInfo, setShowFormatInfo] = useState(false);
  const formatInfoId = useId();
  const urlButtonRef = useRef<HTMLButtonElement>(null);
  const manifestButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <div className={`${DROP_ZONE_DESKTOP_OVERLAY_CLASS} pointer-events-none${offsetForGallery ? ' startup-overlay-with-gallery' : ''}`} style={getDropZonePanelOverlayStyle()}>
      <div className={`${floatingPanelStyles.dialog} startup-panel pointer-events-auto w-full max-w-[520px]`}>
        <div className="startup-header">
          <div className="startup-config-actions">
            <ProfileDropdown />
            <div className="w-px h-5 bg-ds-muted/30 mx-1" />
            <button
              type="button"
              className={DROP_ZONE_ICON_BUTTON_CLASS}
              onClick={onUploadConfig}
              data-tooltip={DROP_ZONE_UPLOAD_CONFIG_TOOLTIP}
              aria-label={DROP_ZONE_UPLOAD_CONFIG_TOOLTIP}
            >
              <UploadIcon className="w-4 h-4" />
            </button>
            <DatasetAccountButtons onOpenUrlModal={onOpenUrlModal} onLoadRemoteDataset={onLoadRemoteDataset} />
            <button
              type="button"
              className={DROP_ZONE_ICON_BUTTON_CLASS}
              onClick={onResetConfig}
              data-tooltip={DROP_ZONE_RESET_CONFIG_TOOLTIP}
              aria-label={DROP_ZONE_RESET_CONFIG_TOOLTIP}
            >
              <ResetIcon className="w-4 h-4" />
            </button>
            <div
              className="startup-format-info"
              onMouseLeave={() => setShowFormatInfo(false)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setShowFormatInfo(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setShowFormatInfo(false);
                  event.stopPropagation();
                }
              }}
            >
              <button
                type="button"
                className={DROP_ZONE_ICON_BUTTON_CLASS}
                aria-label="Supported files and folder structure"
                aria-describedby={showFormatInfo ? formatInfoId : undefined}
                onMouseEnter={() => setShowFormatInfo(true)}
                onFocus={() => setShowFormatInfo(true)}
                onClick={() => setShowFormatInfo(true)}
              >
                <InfoIcon className="w-4 h-4" />
              </button>
              {showFormatInfo && (
                <div className="startup-format-popover">
                  <div id={formatInfoId} role="tooltip" className={`${floatingPanelStyles.surface} startup-format-content`}>
                    {DROP_ZONE_INFO_LINES.map((line) => (
                      <div key={`${line.label ?? ''}${line.text}`} className={getDropZoneInfoLineClass(false)}>
                        {line.label && <strong>{line.label}</strong>}
                        {line.label ? ` ${line.text}` : line.text}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            className={DROP_ZONE_ICON_BUTTON_CLASS}
            onClick={onDismiss}
            data-tooltip={DROP_ZONE_DISMISS_TOOLTIP}
            aria-label={DROP_ZONE_DISMISS_TOOLTIP}
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col items-center">
          <button
            type="button"
            className={DROP_ZONE_BROWSE_BOX_CLASS}
            style={{ minHeight: 112 }}
            onClick={onBrowse}
            aria-label={DROP_ZONE_BROWSE_LABEL}
          >
            <PlusIcon className="w-6 h-6" />
            <span className="text-sm font-medium">Browse folder</span>
            <span className="text-ds-secondary text-xs text-center px-4">
              {DROP_ZONE_DESKTOP_MESSAGE}
            </span>
          </button>

          <div className="startup-actions" onKeyDown={(event) => {
            if (event.key === 'Escape' && hoveredButton !== null) {
              setHoveredButton(null);
              event.stopPropagation();
            }
          }}>
            <div className="relative">
              <button
                type="button"
                onClick={onOpenUrlModal}
                ref={urlButtonRef}
                onMouseEnter={() => setHoveredButton('url')}
                onFocus={() => setHoveredButton('url')}
                onBlur={() => setHoveredButton(null)}
                onMouseLeave={() => setHoveredButton(null)}
                disabled={urlLoading}
                className={getDesktopDropZoneActionButtonClass(urlLoading)}
              >
                <LinkIcon className={DROP_ZONE_DESKTOP_ACTION_BUTTON_ICON_CLASS} />
                {DROP_ZONE_ACTION_LABELS.loadUrl}
              </button>
              {hoveredButton === 'url' && <LoadUrlHoverCard anchorRef={urlButtonRef} />}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={onOpenManifestFile}
                ref={manifestButtonRef}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onDownloadExampleManifest();
                }}
                onMouseEnter={() => setHoveredButton('json')}
                onFocus={() => setHoveredButton('json')}
                onBlur={() => setHoveredButton(null)}
                onMouseLeave={() => setHoveredButton(null)}
                disabled={urlLoading}
                className={getDesktopDropZoneActionButtonClass(urlLoading)}
              >
                <FileJsonIcon className={DROP_ZONE_DESKTOP_ACTION_BUTTON_ICON_CLASS} />
                {DROP_ZONE_ACTION_LABELS.loadJson}
              </button>
              {hoveredButton === 'json' && <LoadJsonHoverCard anchorRef={manifestButtonRef} />}
            </div>

            <div className="relative">
              <a
                href={getHubCatalogUrl()}
                target="_blank"
                rel="noopener noreferrer"
                title="Browse public datasets on Spatial Hub"
                className={`${getDesktopDropZoneActionButtonClass(false)} no-underline`}
              >
                <img src={publicAsset('LOGO.png')} alt="" className={DROP_ZONE_DESKTOP_ACTION_BUTTON_ICON_CLASS} />
                {DROP_ZONE_ACTION_LABELS.explore}
              </a>
            </div>
          </div>


        </div>
      </div>
    </div>
  );
}

export function TouchDropZonePanel({
  urlLoading,
  onOpenUrlModal,
  onLoadRemoteDataset,
  onSelectMedia,
  onDismiss,
}: TouchDropZonePanelProps) {
  return (
    <div className={`${DROP_ZONE_TOUCH_OVERLAY_CLASS} pointer-events-none`} style={getDropZonePanelOverlayStyle()}>
      <div className={`${floatingPanelStyles.dialog} startup-panel-touch pointer-events-auto p-4 w-full max-w-xs`}>
        <div className="flex items-center justify-end gap-2 mb-4">
          <DatasetAccountButtons
            onOpenUrlModal={onOpenUrlModal}
            onLoadRemoteDataset={onLoadRemoteDataset}
            buttonClassName={DROP_ZONE_TOUCH_CLOSE_BUTTON_CLASS}
          />
          <button
            type="button"
            className={DROP_ZONE_TOUCH_CLOSE_BUTTON_CLASS}
            onClick={onDismiss}
            aria-label={DROP_ZONE_ACTION_LABELS.dismiss}
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col items-center mb-4">
          <img
            src={publicAsset('LOGO.png')}
            alt="ColmapView"
            className="w-12 h-12 mb-2"
          />
          <h2 className={emptyStateStyles.title}>{DROP_ZONE_TOUCH_TITLE}</h2>
          <p className="text-ds-secondary text-xs text-center mt-1">
            {DROP_ZONE_TOUCH_SUBTITLE}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          {onSelectMedia && (
            <button
              type="button"
              onClick={onSelectMedia}
              disabled={urlLoading}
              className={getTouchDropZoneSelectMediaButtonClass(urlLoading)}
            >
              <PlusIcon className={DROP_ZONE_TOUCH_ACTION_ICON_CLASS} />
              {DROP_ZONE_ACTION_LABELS.selectMedia}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenUrlModal}
            disabled={urlLoading}
            className={getTouchDropZoneUrlButtonClass(urlLoading)}
          >
            <LinkIcon className={DROP_ZONE_TOUCH_ACTION_ICON_CLASS} />
            {DROP_ZONE_ACTION_LABELS.loadFromUrl}
          </button>

          <a
            href={getHubCatalogUrl()}
            target="_blank"
            rel="noopener noreferrer"
            title="Browse public datasets on Spatial Hub"
            className={`${getTouchDropZoneExploreButtonClass(false)} no-underline`}
          >
            <img src={publicAsset('LOGO.png')} alt="" className={DROP_ZONE_TOUCH_ACTION_ICON_CLASS} />
            {DROP_ZONE_ACTION_LABELS.explore}
          </a>
        </div>

        <p className="text-ds-muted text-xs text-center mt-4">
          {DROP_ZONE_TOUCH_FOOTER}
        </p>
      </div>
    </div>
  );
}
