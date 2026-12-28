import { memo, useId } from 'react';
import { ExportIcon } from '../../../icons';
import { controlPanelStyles, loadingStyles } from '../../../theme';
import { getSplatFileExtension } from '../../../utils/splatFilePolicy';
import { SelectRow, SliderRow } from '../shared/ControlComponents';
import {
  EXPORT_FORMAT_DESCRIPTIONS,
  EXPORT_FORMAT_OPTIONS,
  getExportProgressStyle,
  type ExportFormat,
} from './exportPanelViewModel';

const styles = controlPanelStyles;

export interface ExportReconstructionSectionProps {
  exportFormat: ExportFormat;
  hasCameras: boolean;
  hasPendingDeletions: boolean;
  hasReconstruction: boolean;
  cameraModelSummary: string | null;
  pendingDeletionCount: number;
  onExportFormatChange: (format: ExportFormat) => void;
  onOpenConversionModal: () => void;
  onOpenDeletionModal: () => void;
  onDownload: () => void;
  onSaveToFile?: () => void;
  onDownloadSplat: () => void;
  splatFileName?: string;
  exportProgress: number | null;
  onCancelExport: () => void;
}

export const ExportReconstructionSection = memo(function ExportReconstructionSection({
  exportFormat,
  hasCameras,
  hasPendingDeletions,
  hasReconstruction,
  cameraModelSummary,
  pendingDeletionCount,
  onExportFormatChange,
  onOpenConversionModal,
  onOpenDeletionModal,
  onDownload,
  onSaveToFile,
  onDownloadSplat,
  splatFileName,
  exportProgress,
  onCancelExport,
}: ExportReconstructionSectionProps) {
  const splatDescriptionId = useId();

  return (
    <>
      {splatFileName !== undefined && (
        <div className="flex flex-col gap-2 mb-4">
          <div id={splatDescriptionId}>
            <div className={styles.panelSectionLabel}>Active Gaussian splat</div>
            <div className="text-ds-secondary text-xs truncate" title={splatFileName}>
              {splatFileName}
            </div>
          </div>
          <button
            type="button"
            onClick={onDownloadSplat}
            aria-describedby={splatDescriptionId}
            className={styles.actionButton}
          >
            <ExportIcon className="w-4 h-4" />
            {getSplatFileExtension(splatFileName) === '.ply' ? 'Download PLY' : 'Download Splat File'}
          </button>
        </div>
      )}
      <div className={`${styles.panelSectionLabel} mb-2`}>Reconstruction</div>
      <SelectRow
        label="Format"
        labelAutoWidth
        value={exportFormat}
        onChange={onExportFormatChange}
        options={EXPORT_FORMAT_OPTIONS}
      />
      <div className="text-ds-secondary text-xs mb-2">
        {EXPORT_FORMAT_DESCRIPTIONS[exportFormat]}
      </div>
      <div className="flex flex-col gap-2">
        {hasCameras && (
          <button
            onClick={onOpenConversionModal}
            className={styles.actionButton}
            title={cameraModelSummary ?? undefined}
          >
            Convert Camera Model
          </button>
        )}
        <button
          onClick={onOpenDeletionModal}
          disabled={!hasReconstruction}
          className={hasReconstruction ? styles.actionButton : styles.actionButtonDisabled}
        >
          Delete Images from Model{hasPendingDeletions ? ` (${pendingDeletionCount})` : ''}
        </button>
        {exportProgress !== null ? (
          <ExportProgress label="COLMAP" progress={exportProgress} onCancel={onCancelExport} />
        ) : (
          <>
            <button
              onClick={onDownload}
              disabled={!hasReconstruction}
              className={hasReconstruction ? styles.actionButton : styles.actionButtonDisabled}
            >
              Download COLMAP
            </button>
            {onSaveToFile && (exportFormat === 'zip-images' || exportFormat === 'zip-masks') && (
              <button
                onClick={onSaveToFile}
                disabled={!hasReconstruction}
                className={hasReconstruction ? styles.actionButton : styles.actionButtonDisabled}
                title="Choose a file to save directly, without using browser storage quota."
              >
                Save ZIP to file
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
});

export interface ExportMediaSectionProps {
  hasImages: boolean;
  hasMasks: boolean;
  imageExportProgress: number | null;
  jpegQuality: number;
  maskExportProgress: number | null;
  onExportImages: () => void;
  onExportMasks: () => void;
  onCancelImages: () => void;
  onCancelMasks: () => void;
  onJpegQualityChange: (quality: number) => void;
}

export const ExportMediaSection = memo(function ExportMediaSection({
  hasImages,
  hasMasks,
  imageExportProgress,
  jpegQuality,
  maskExportProgress,
  onExportImages,
  onExportMasks,
  onCancelImages,
  onCancelMasks,
  onJpegQualityChange,
}: ExportMediaSectionProps) {
  const isExportingImages = imageExportProgress !== null;
  const isExportingMasks = maskExportProgress !== null;

  return (
    <>
      <div className={`${styles.panelSectionLabel} mb-2 mt-4`}>Images</div>
      {hasImages ? (
        <>
          <SliderRow
            label="JPEG Quality"
            value={jpegQuality}
            min={10}
            max={100}
            step={5}
            onChange={onJpegQualityChange}
            formatValue={(value) => `${value}%`}
          />
          <div className="flex flex-col gap-2">
            {isExportingImages ? (
              <ExportProgress label="images" progress={imageExportProgress} onCancel={onCancelImages} />
            ) : (
              <button
                onClick={onExportImages}
                className={styles.actionButton}
              >
                Download Images
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="text-ds-secondary text-xs">
          No images available
        </div>
      )}
      {hasMasks && (
        <div className="flex flex-col gap-2 mt-2">
          {isExportingMasks ? (
            <ExportProgress label="masks" progress={maskExportProgress} onCancel={onCancelMasks} />
          ) : (
            <button onClick={onExportMasks} className={styles.actionButton}>
              Download Masks
            </button>
          )}
        </div>
      )}
    </>
  );
});

export interface ExportReloadSectionProps {
  canReload: boolean;
  onReload: () => void;
  onCloseScene?: () => void;
}

export const ExportReloadSection = memo(function ExportReloadSection({
  canReload,
  onReload,
  onCloseScene,
}: ExportReloadSectionProps) {
  return (
    <>
      <div className={`${styles.panelSectionLabel} mb-2 mt-4`}>Scene</div>
      <div className="flex flex-col gap-2">
        <button
          onClick={onReload}
          disabled={!canReload}
          className={canReload ? styles.actionButton : styles.actionButtonDisabled}
        >
          Reload
        </button>
        {onCloseScene && (
          <button
            type="button"
            onClick={onCloseScene}
            className={styles.actionButton}
          >
            Close scene
          </button>
        )}
      </div>
    </>
  );
});

interface ExportProgressProps {
  label: 'images' | 'masks' | 'COLMAP';
  progress: number;
  onCancel: () => void;
}

function ExportProgress({ label, progress, onCancel }: ExportProgressProps) {
  return (
    <div>
      <div className={loadingStyles.progressTrack} role="progressbar" aria-label={`Export ${label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
        <div
          className={loadingStyles.progressFill}
          style={getExportProgressStyle(progress)}
        />
      </div>
      <div className="text-ds-secondary text-xs mt-1 text-center">
        {progress === 100 ? 'Creating ZIP...' : `Exporting ${label}... ${progress}%`}
      </div>
      <button onClick={onCancel} className={`${styles.actionButton} mt-2 w-full`} aria-label={`Cancel ${label} export`}>
        Cancel
      </button>
    </div>
  );
}
