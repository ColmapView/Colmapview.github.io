import { useMemo, useState } from 'react';
import {
  dismissPendingVideoFromCurrentScene,
  extractPendingVideoFromCurrentScene,
} from '../../../dataset/sceneMediaActions';
import { ChevronRightIcon, CloseIcon, PlayIcon, ReloadIcon } from '../../../icons';
import {
  SFM_CAMERA_GROUPING_OPTIONS,
  SFM_LENS_OPTIONS,
  SFM_MAX_IMAGE_SIZE_OPTIONS,
  SFM_PAIRING_OPTIONS,
  canExtendSfmSession,
} from '../../../sfm/settings';
import type { SfmProgress, SfmSettings } from '../../../sfm/types';
import { notifyUser } from '../../../store/selectors/notificationSelectors';
import type { PendingVideoEntry, SfmSessionLayer } from '../../../store/core/sceneLayers';
import { actionButtonStyles, buttonStyles, controlPanelStyles, loadingStyles } from '../../../theme';
import {
  formatDurationMs,
  formatLiveElapsedMs,
  formatStageTimings,
  type JobTimingSummary,
} from '../../../utils/formatDuration';
import type { VfsPath } from '../../../vfs/types';
import { SelectRow } from '../shared/ControlComponents';
import { getPendingVideoDisplayLabels } from '../shared/pendingVideoLabels';
import { useElapsedMs } from '../shared/useElapsedMs';
import type { SfmJob } from '../shared/useSfmStoreFacade';

const styles = controlPanelStyles;

const RESOLUTION_SELECT_OPTIONS = SFM_MAX_IMAGE_SIZE_OPTIONS.map((opt) => ({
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
  lastTiming?: JobTimingSummary | null;
  loading: boolean;
  mode?: 'fresh' | 'extend';
  stepBadge?: string;
  hasSparseModel?: boolean;
  onOneClick3dgs?: () => void;
  sfmSessionLayer: SfmSessionLayer | null;
  isImportedSparseModel: boolean;
  unregisteredCount: number;
  secondaryModelCount: number;
  pendingVideos?: readonly PendingVideoEntry[];
  onRun: (mode: 'fresh' | 'extend') => void;
  onCancel: () => void;
  onSwitchComponent: () => void;
}

const EMPTY_PENDING_VIDEOS: readonly PendingVideoEntry[] = [];

export interface SfmPendingVideosSectionProps {
  pendingVideos: readonly PendingVideoEntry[];
  loading: boolean;
  className?: string;
}

export function SfmPendingVideosSection({
  pendingVideos,
  loading,
  className = '',
}: SfmPendingVideosSectionProps) {
  const [extractingPath, setExtractingPath] = useState<VfsPath | null>(null);
  const pendingVideoLabels = useMemo(
    () => getPendingVideoDisplayLabels(pendingVideos),
    [pendingVideos],
  );

  if (pendingVideos.length === 0) return null;

  const handleExtractPendingVideo = async (video: PendingVideoEntry) => {
    const label = pendingVideoLabels.get(video.path) ?? video.name;
    setExtractingPath(video.path);
    try {
      await extractPendingVideoFromCurrentScene(video.path);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      notifyUser(
        'warning',
        `Failed to open video ${label}: ${message}`,
        6000,
      );
    } finally {
      setExtractingPath((current) => (current === video.path ? null : current));
    }
  };

  return (
    <div className={`${styles.presetGroup} ${className}`.trim()} data-testid="sfm-pending-videos">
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
  );
}

export interface SfmSecondaryComponentSectionProps {
  secondaryModelCount: number;
  activeComponentIndex: number;
  loading: boolean;
  onSwitchComponent: () => void;
}

export function SfmSecondaryComponentSection({
  secondaryModelCount,
  activeComponentIndex,
  loading,
  onSwitchComponent,
}: SfmSecondaryComponentSectionProps) {
  if (secondaryModelCount <= 0) return null;
  const totalComponents = secondaryModelCount + 1;

  return (
    <div className={`${styles.presetGroup} mt-3`}>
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
    </div>
  );
}

function SfmStats({ progress, startedAt }: { progress: SfmProgress; startedAt?: number }) {
  const { label, completed, total, registeredCameras, sparsePoints } = progress;
  const percent = total > 0 ? Math.min(100, Math.max(0, (100 * completed) / total)) : undefined;
  const showCounts = registeredCameras !== undefined || sparsePoints !== undefined;
  const elapsedMs = useElapsedMs(startedAt, true);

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
      {(showCounts || elapsedMs !== undefined) && (
        <div className="h-6 flex items-center justify-between gap-2 text-ds-secondary">
          <div className="flex items-center gap-2 min-w-0">
            {registeredCameras !== undefined && (
              <span><span className="text-ds-primary">{registeredCameras.toLocaleString()}</span> cameras</span>
            )}
            {sparsePoints !== undefined && (
              <span><span className="text-ds-primary">{sparsePoints.toLocaleString()}</span> points</span>
            )}
          </div>
          {elapsedMs !== undefined && (
            <span data-testid="sfm-elapsed-time" className="text-xs text-ds-muted flex-shrink-0">
              {showCounts ? formatLiveElapsedMs(elapsedMs) : `Elapsed ${formatLiveElapsedMs(elapsedMs)}`}
            </span>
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
  lastTiming,
  loading,
  mode,
  stepBadge,
  hasSparseModel,
  onOneClick3dgs,
  sfmSessionLayer,
  isImportedSparseModel,
  unregisteredCount,
  secondaryModelCount,
  pendingVideos = EMPTY_PENDING_VIDEOS,
  onRun,
  onCancel,
  onSwitchComponent,
}: SfmPanelProps) {
  if (job?.status === 'running') {
    return (
      <>
        {stepBadge && (
          <div data-testid="pipeline-step-badge" className={`${styles.panelSectionLabel} mb-2`}>
            {stepBadge}
          </div>
        )}
        <SfmStats progress={job.progress} startedAt={job.startedAt} />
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
  const effectiveMode: 'fresh' | 'extend' = mode ?? (canExtend ? 'extend' : 'fresh');
  const useExtend = effectiveMode === 'extend' && canExtend;
  const showNonExtendableWarning = Boolean(sfmSessionLayer && !extendCheck.ok);
  const activeComponentIndex = sfmSessionLayer?.activeComponentIndex ?? 1;

  const showSfmError = job?.status === 'failed'
    && (!job.operation || job.operation === 'sfm' || job.operation === 'extend' || job.operation === 'pipeline');

  const isPosed = hasSparseModel ?? Boolean(sfmSessionLayer || isImportedSparseModel);
  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu != null;
  const showOneClick = Boolean(hasWebGpu && onOneClick3dgs);
  const primaryIsOneClick = showOneClick && !isPosed && !useExtend;

  const primaryLabel = useExtend
    ? `Extend (+${unregisteredCount})`
    : isPosed
      ? 'Re-run poses'
      : 'Reconstruct poses';

  return (
    <>
      <div className={styles.panelContent}>
        <SelectRow
          label="Resolution"
          value={String(settings.maxImageSize)}
          options={RESOLUTION_SELECT_OPTIONS}
          disabled={useExtend}
          onChange={(value) => onSettingsChange({ ...settings, maxImageSize: Number(value) })}
        />
        <details data-testid="sfm-advanced-section" className="pt-2 border-t border-ds">
          <summary className="panel-details-summary text-xs text-ds-secondary hover-ds-text-primary cursor-pointer select-none">
            <ChevronRightIcon className="w-3.5 h-3.5 panel-details-chevron flex-shrink-0" />
            Advanced
          </summary>
          <div className="mt-2 space-y-2">
            <SelectRow
              label="Pairing"
              labelClassName="text-ds-secondary text-sm whitespace-nowrap w-16 flex-shrink-0"
              value={settings.pairing}
              options={PAIRING_SELECT_OPTIONS}
              onChange={(value) => onSettingsChange({ ...settings, pairing: value })}
            />
            <SelectRow
              label="Grouping"
              labelClassName="text-ds-secondary text-sm whitespace-nowrap w-16 flex-shrink-0"
              value={settings.cameraGrouping}
              options={CAMERA_GROUPING_SELECT_OPTIONS}
              disabled={useExtend}
              onChange={(value) => onSettingsChange({ ...settings, cameraGrouping: value })}
            />
            <SelectRow
              label="Lens"
              labelClassName="text-ds-secondary text-sm whitespace-nowrap w-16 flex-shrink-0"
              value={settings.lensModel}
              options={LENS_SELECT_OPTIONS}
              disabled={useExtend}
              onChange={(value) => onSettingsChange({ ...settings, lensModel: value })}
            />
          </div>
        </details>
        {useExtend && (
          <div className="text-xs text-ds-muted break-words">
            Resolution, grouping &amp; lens match the existing session.
          </div>
        )}
        <SfmPendingVideosSection pendingVideos={pendingVideos} loading={loading} />
        {showNonExtendableWarning && !extendCheck.ok && (
          <div className="text-xs text-ds-warning break-words">
            {extendCheck.reason}
          </div>
        )}
        {!sfmSessionLayer && isImportedSparseModel && (
          <div className="text-xs text-ds-muted break-words">
            Reconstructs poses from scratch.
          </div>
        )}
        {showSfmError && (
          <div
            role="alert"
            className="text-sm text-ds-error break-words select-text overflow-y-auto"
            style={{ maxHeight: '35vh' }}
          >
            {job.message}
          </div>
        )}
        {lastTiming && (() => {
          const breakdown = formatStageTimings(lastTiming.stages);
          return (
            <div
              data-testid="sfm-last-timing"
              className="text-xs text-ds-muted space-y-0.5"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              <div>{`Last run: ${formatDurationMs(lastTiming.totalMs)}`}</div>
              {breakdown && <div className="break-words">{breakdown}</div>}
            </div>
          );
        })()}
      </div>
      <div className={`${styles.actionGroup} flex flex-col gap-2`}>
        {primaryIsOneClick && (
          <button
            type="button"
            data-testid="reconstruct-one-click-3dgs-btn"
            className={loading ? styles.actionButtonPrimaryDisabled : styles.actionButtonPrimary}
            disabled={loading}
            onClick={onOneClick3dgs}
          >
            <PlayIcon className="w-4 h-4" />
            Reconstruct &amp; Train 3DGS
          </button>
        )}
        <button
          type="button"
          data-testid={useExtend ? 'sfm-extend-btn' : 'sfm-reconstruct-btn'}
          className={loading
            ? (primaryIsOneClick ? styles.presetButtonDisabled : styles.actionButtonPrimaryDisabled)
            : (primaryIsOneClick ? styles.actionButton : styles.actionButtonPrimary)}
          disabled={loading}
          onClick={() => onRun(useExtend ? 'extend' : 'fresh')}
        >
          <PlayIcon className="w-4 h-4" />
          {primaryLabel}
        </button>
        {useExtend && (
          <button
            type="button"
            data-testid="sfm-rerun-fresh-btn"
            className={loading ? styles.presetButtonDisabled : styles.actionButton}
            disabled={loading}
            onClick={() => onRun('fresh')}
          >
            Re-run poses
          </button>
        )}
        {!primaryIsOneClick && showOneClick && (
          <button
            type="button"
            data-testid="reconstruct-one-click-3dgs-btn"
            className={loading ? styles.presetButtonDisabled : styles.actionButton}
            disabled={loading}
            onClick={onOneClick3dgs}
          >
            <PlayIcon className="w-4 h-4" />
            {useExtend ? 'Extend & Train 3DGS' : 'Reconstruct & Train 3DGS'}
          </button>
        )}
      </div>
      <SfmSecondaryComponentSection
        secondaryModelCount={secondaryModelCount}
        activeComponentIndex={activeComponentIndex}
        loading={loading}
        onSwitchComponent={onSwitchComponent}
      />
      <div className="text-xs text-ds-muted mt-3">
        Inspired by{' '}
        <a
          href="https://github.com/fdahle/websfm"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ds-secondary underline hover-ds-accent"
        >
          WebSfM
        </a>
      </div>
    </>
  );
}
