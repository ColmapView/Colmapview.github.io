import { useMemo, useState } from 'react';
import {
  dismissPendingVideoFromCurrentScene,
  extractPendingVideoFromCurrentScene,
} from '../../../dataset/sceneMediaActions';
import { CloseIcon, PlayIcon, ReloadIcon, SplatTrainingIcon } from '../../../icons';
import {
  SFM_CAMERA_GROUPING_OPTIONS,
  SFM_LENS_OPTIONS,
  SFM_MAX_IMAGE_SIZE_OPTIONS,
  SFM_PAIRING_OPTIONS,
  canExtendSfmSession,
} from '../../../sfm/settings';
import type { SfmProgress, SfmSettings } from '../../../sfm/types';
import { useNotificationStore } from '../../../store/stores/notificationStore';
import type { PendingVideoEntry, SfmSessionLayer } from '../../../store/sceneLayers';
import { actionButtonStyles, buttonStyles, controlPanelStyles, loadingStyles } from '../../../theme';
import type { VfsPath } from '../../../vfs/types';
import { SelectRow } from '../ControlComponents';
import { getPendingVideoDisplayLabels } from '../pendingVideoLabels';
import { requestOpenAndStartTraining } from '../trainingTrigger';
import type { SfmJob } from '../useSfmStoreFacade';

const styles = controlPanelStyles;

const MAX_IMAGE_SIZE_SELECT_OPTIONS = SFM_MAX_IMAGE_SIZE_OPTIONS.map((opt) => ({
  value: String(opt.value),
  label: opt.label,
}));

const PAIRING_SELECT_OPTIONS = SFM_PAIRING_OPTIONS.map((opt) => ({
  value: opt.value,
  label: opt.label,
}));

const CAMERA_GROUPING_SELECT_OPTIONS = SFM_CAMERA_GROUPING_OPTIONS.map((opt) => ({
  value: opt.value,
  label: opt.label,
}));

const LENS_SELECT_OPTIONS = SFM_LENS_OPTIONS.map((opt) => ({
  value: opt.value,
  label: opt.label,
}));

export interface SfmPanelProps {
  settings: SfmSettings;
  onSettingsChange: (settings: SfmSettings) => void;
  job: SfmJob | null;
  loading: boolean;
  hasSparseModel?: boolean;
  sfmSessionLayer: SfmSessionLayer | null;
  isImportedSparseModel: boolean;
  unregisteredCount: number;
  secondaryModelCount: number;
  pendingVideos?: readonly PendingVideoEntry[];
  onRun: (mode: 'fresh' | 'extend') => void;
  onRefineKeystone?: () => void;
  onCancel: () => void;
  onSwitchComponent: () => void;
}

const EMPTY_PENDING_VIDEOS: readonly PendingVideoEntry[] = [];

function SfmStats({ progress }: { progress: SfmProgress }) {
  const { label, completed, total, registeredCameras, sparsePoints } = progress;
  const percent = total > 0 ? Math.min(100, Math.max(0, (100 * completed) / total)) : undefined;
  const showCounts = registeredCameras !== undefined || sparsePoints !== undefined;

  return (
    <div className="flex flex-col gap-2 text-sm whitespace-nowrap" style={{ fontVariantNumeric: 'tabular-nums' }}>
      <div className="flex items-center justify-between gap-2 text-ds-primary">
        <span role="status" className="truncate" title={label}>{label}</span>
        {percent !== undefined && <span className="font-medium">{Math.floor(percent)}%</span>}
      </div>
      <div
        key={label}
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent === undefined ? undefined : completed}
        aria-valuemax={percent === undefined ? undefined : total}
        className={loadingStyles.progressTrack}
      >
        {percent === undefined ? (
          <div className="h-full bg-ds-accent animate-pulse" />
        ) : (
          <div className={loadingStyles.progressFill} style={{ transform: `translateX(${percent - 100}%)` }} />
        )}
      </div>
      {showCounts && (
        <div className="h-6 flex items-center justify-between gap-2 text-ds-secondary">
          {registeredCameras !== undefined && (
            <span><span className="text-ds-primary">{registeredCameras.toLocaleString()}</span> cameras</span>
          )}
          {sparsePoints !== undefined && (
            <span><span className="text-ds-primary">{sparsePoints.toLocaleString()}</span> points</span>
          )}
        </div>
      )}
    </div>
  );
}

export function SfmPanel({
  settings,
  onSettingsChange,
  job,
  loading,
  hasSparseModel = false,
  sfmSessionLayer,
  isImportedSparseModel,
  unregisteredCount,
  secondaryModelCount,
  pendingVideos = EMPTY_PENDING_VIDEOS,
  onRun,
  onRefineKeystone,
  onCancel,
  onSwitchComponent,
}: SfmPanelProps) {
  const [extractingPath, setExtractingPath] = useState<VfsPath | null>(null);
  const pendingVideoLabels = useMemo(
    () => getPendingVideoDisplayLabels(pendingVideos),
    [pendingVideos],
  );

  if (job?.status === 'running') {
    return (
      <>
        <SfmStats progress={job.progress} />
        <div className={styles.actionGroup}>
          <button type="button" className={styles.actionButton} onClick={onCancel}>
            Cancel reconstruction
          </button>
        </div>
      </>
    );
  }

  const extendCheck = canExtendSfmSession(sfmSessionLayer, settings);
  const canExtend = Boolean(sfmSessionLayer && extendCheck.ok && unregisteredCount > 0);
  const showNonExtendableWarning = Boolean(sfmSessionLayer && !extendCheck.ok);
  const activeComponentIndex = sfmSessionLayer?.activeComponentIndex ?? 1;
  const totalComponents = secondaryModelCount + 1;
  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu != null;
  const showKeystoneButton = hasSparseModel && Boolean(onRefineKeystone);
  const showTrainButton = hasSparseModel && hasWebGpu;

  const handleExtractPendingVideo = async (video: PendingVideoEntry) => {
    const label = pendingVideoLabels.get(video.path) ?? video.name;
    setExtractingPath(video.path);
    try {
      await extractPendingVideoFromCurrentScene(video.path);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      useNotificationStore.getState().addNotification(
        'warning',
        `Failed to open video ${label}: ${message}`,
        6000,
      );
    } finally {
      setExtractingPath((current) => (current === video.path ? null : current));
    }
  };

  return (
    <>
      <div className={styles.panelContent}>
        <SelectRow
          label="Max image size"
          value={String(settings.maxImageSize)}
          options={MAX_IMAGE_SIZE_SELECT_OPTIONS}
          onChange={(value) => onSettingsChange({ ...settings, maxImageSize: Number(value) })}
        />
        <SelectRow
          label="Pairing"
          value={settings.pairing}
          options={PAIRING_SELECT_OPTIONS}
          onChange={(value) => onSettingsChange({ ...settings, pairing: value })}
        />
        <SelectRow
          label="Grouping"
          value={settings.cameraGrouping}
          options={CAMERA_GROUPING_SELECT_OPTIONS}
          onChange={(value) => onSettingsChange({ ...settings, cameraGrouping: value })}
        />
        <SelectRow
          label="Lens model"
          value={settings.lensModel}
          options={LENS_SELECT_OPTIONS}
          onChange={(value) => onSettingsChange({ ...settings, lensModel: value })}
        />
        {pendingVideos.length > 0 && (
          <div className={styles.presetGroup} data-testid="sfm-pending-videos">
            <div className={styles.panelSectionLabel}>Pending videos</div>
            {pendingVideos.map((video) => {
              const label = pendingVideoLabels.get(video.path) ?? video.name;
              const isExtracting = extractingPath === video.path;
              return (
                <div key={video.path} className="flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    data-testid="sfm-pending-video-extract-btn"
                    title={video.path}
                    disabled={loading || extractingPath !== null}
                    onClick={() => void handleExtractPendingVideo(video)}
                    className={`${loading || extractingPath !== null ? styles.presetButtonDisabled : styles.presetButton} flex-1 min-w-0 truncate`}
                  >
                    {isExtracting && <ReloadIcon className="w-3 h-3 animate-spin flex-shrink-0" />}
                    <span className="truncate">{isExtracting ? `Opening ${label}…` : `Extract ${label}`}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="sfm-pending-video-dismiss-btn"
                    aria-label={`Dismiss ${label}`}
                    title={`Dismiss ${label}`}
                    disabled={isExtracting}
                    onClick={() => dismissPendingVideoFromCurrentScene(video.path)}
                    className={`${actionButtonStyles.iconButton} text-ds-muted hover-ds-text-primary flex-shrink-0${isExtracting ? ` ${buttonStyles.disabled}` : ''}`}
                  >
                    <CloseIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {showNonExtendableWarning && !extendCheck.ok && (
          <div className="text-xs text-ds-warning break-words">
            {extendCheck.reason}
          </div>
        )}
        {!sfmSessionLayer && isImportedSparseModel && (
          <div className="text-xs text-ds-secondary break-words">
            Existing model has no cached SfM descriptors; running SfM will reconstruct from scratch.
          </div>
        )}
        {job?.status === 'failed' && (
          <div
            role="alert"
            className="text-sm text-ds-error break-words select-text overflow-y-auto"
            style={{ maxHeight: '35vh' }}
          >
            {job.message}
          </div>
        )}
      </div>
      <div className={styles.actionGroup}>
        {canExtend ? (
          <button
            type="button"
            className={loading ? styles.actionButtonPrimaryDisabled : styles.actionButtonPrimary}
            disabled={loading}
            onClick={() => onRun('extend')}
          >
            <PlayIcon className="w-4 h-4" />
            {`Extend model (+${unregisteredCount})`}
          </button>
        ) : (
          <button
            type="button"
            className={loading ? styles.actionButtonPrimaryDisabled : styles.actionButtonPrimary}
            disabled={loading}
            onClick={() => onRun('fresh')}
          >
            <PlayIcon className="w-4 h-4" />
            {sfmSessionLayer || isImportedSparseModel ? 'Re-run from scratch' : 'Reconstruct 3D'}
          </button>
        )}
      </div>
      {(canExtend || showKeystoneButton || showTrainButton || secondaryModelCount > 0) && (
        <div className={`${styles.presetGroup} mt-3`}>
          {showKeystoneButton && (
            <button
              type="button"
              data-testid="sfm-keystone-refine-btn"
              className={loading ? styles.presetButtonDisabled : styles.presetButton}
              disabled={loading}
              onClick={onRefineKeystone}
            >
              Refine poses (Keystone)
            </button>
          )}
          {showTrainButton && (
            <button
              type="button"
              data-testid="sfm-train-3dgs-btn"
              className={loading ? styles.presetButtonDisabled : styles.presetButton}
              disabled={loading}
              onClick={() => requestOpenAndStartTraining()}
            >
              <SplatTrainingIcon className="w-3.5 h-3.5 flex-shrink-0" />
              Train 3DGS
            </button>
          )}
          {canExtend && (
            <button
              type="button"
              className={loading ? styles.presetButtonDisabled : styles.presetButton}
              disabled={loading}
              onClick={() => onRun('fresh')}
            >
              Re-run from scratch
            </button>
          )}
          {secondaryModelCount > 0 && (
            <>
              <div data-testid="sfm-active-component" className={styles.panelSectionLabel}>
                {`Active: Component ${activeComponentIndex} of ${totalComponents}`}
              </div>
              <button
                type="button"
                className={loading ? styles.presetButtonDisabled : styles.presetButton}
                disabled={loading}
                onClick={onSwitchComponent}
              >
                {`Switch component (${totalComponents})`}
              </button>
            </>
          )}
        </div>
      )}
      <div className={styles.hint}>
        Inspired by{' '}
        <a
          href="https://github.com/fdahle/websfm"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ds-primary underline hover-ds-accent"
        >
          WebSfM
        </a>
        {' · Refinement inspired by '}
        <a
          href="https://github.com/sithu31296/keystone"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ds-primary underline hover-ds-accent"
        >
          Keystone
        </a>
      </div>
    </>
  );
}
