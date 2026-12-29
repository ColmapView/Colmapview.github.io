import { ChevronRightIcon, PlayIcon } from '../../../icons';
import { computeTrainingSchedule } from '../../../splat/training/schedule';
import { TRAINING_PRESETS, type TrainingSettings } from '../../../splat/training/settings';
import type { TrainingProgress } from '../../../splat/training/train';
import { controlPanelStyles, loadingStyles } from '../../../theme';
import {
  estimateRemainingMs,
  formatDurationMs,
  formatLiveElapsedMs,
  formatStageTimings,
  type JobTimingSummary,
} from '../../../utils/formatDuration';
import { SelectRow } from '../shared/ControlComponents';
import { useElapsedMs } from '../shared/useElapsedMs';
import type { useTrainingStoreFacade } from '../shared/useTrainingStoreFacade';
import {
  TRAINING_RESOLUTION_OPTIONS,
  TRAINING_STEPS_OPTIONS,
  getActiveTrainingPreset,
  getQualityPresetOptions,
  type TrainingPresetChoice,
} from './trainingPanelOptions';

const styles = controlPanelStyles;

const SH_DEGREE_OPTIONS = [
  { value: '0', label: '0 (DC)' },
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3 (Max)' },
];
const MAX_SPLATS_OPTIONS = [
  { value: '0', label: 'Auto' },
  { value: '250000', label: '250k' },
  { value: '500000', label: '500k' },
  { value: '1000000', label: '1M' },
  { value: '1850000', label: '1.85M' },
];

const splatCount = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });

export interface TrainingPanelProps {
  settings: TrainingSettings;
  onSettingsChange: (settings: TrainingSettings) => void;
  job: ReturnType<typeof useTrainingStoreFacade>['job'];
  lastTiming?: JobTimingSummary | null;
  pipelineTotalMs?: number | null;
  loading: boolean;
  stepBadge?: string;
  onTrain: () => void;
  onCancel: () => void;
}

function TrainingStats({
  progress,
  preparing,
  startedAt,
  trainStartedAt,
}: {
  progress: TrainingProgress;
  preparing: boolean;
  startedAt?: number;
  trainStartedAt?: number;
}) {
  const { stage, completed, total, loss, splats } = progress;
  const label = preparing ? 'Preparing PLY…' : stage;
  // Setup stages report 0/1; only photos and training have measurable progress.
  const percent = !preparing && total > 1 ? 100 * completed / total : undefined;
  const elapsedMs = useElapsedMs(startedAt, true);
  const trainElapsedMs = !preparing && stage === 'Training' && trainStartedAt !== undefined && elapsedMs !== undefined
    ? Math.max(0, (startedAt ?? 0) + elapsedMs - trainStartedAt)
    : undefined;
  const etaMs = trainElapsedMs !== undefined ? estimateRemainingMs(trainElapsedMs, completed, total) : null;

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
      <div className="h-6 flex items-center justify-between gap-2 text-ds-secondary">
        {loss !== undefined && <span>Loss <span className="text-ds-primary">{loss.toFixed(4)}</span></span>}
        {splats !== undefined && <span><span className="text-ds-primary">{splatCount.format(splats)}</span> splats</span>}
      </div>
      {elapsedMs !== undefined && (
        <div className="flex items-center justify-between gap-2 text-xs text-ds-muted">
          <span data-testid="training-elapsed-time">{`Elapsed ${formatLiveElapsedMs(elapsedMs)}`}</span>
          {etaMs !== null && <span data-testid="training-eta">{`~${formatLiveElapsedMs(etaMs)} left`}</span>}
        </div>
      )}
    </div>
  );
}

export function TrainingPanel({
  settings,
  onSettingsChange,
  job,
  lastTiming,
  pipelineTotalMs,
  loading,
  stepBadge,
  onTrain,
  onCancel,
}: TrainingPanelProps) {
  const schedule = computeTrainingSchedule(settings.steps, settings);
  const activePreset = getActiveTrainingPreset(settings);
  const qualityOptions = getQualityPresetOptions(activePreset);

  if (job?.status === 'running' || job?.status === 'preparing') {
    const preparing = job.status === 'preparing';
    return (
      <div className="flex flex-col justify-between gap-3" style={{ minHeight: 236 }}>
        <div className="flex flex-col gap-2">
          {stepBadge && (
            <div data-testid="pipeline-step-badge" className={styles.panelSectionLabel}>
              {stepBadge}
            </div>
          )}
          <TrainingStats
            progress={job.progress}
            preparing={preparing}
            startedAt={job.startedAt}
            trainStartedAt={job.trainStartedAt}
          />
          <div className="text-xs text-ds-muted" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {`${settings.steps.toLocaleString()} steps · ${settings.maxImageSize}px · SH${settings.shDegree} · LR\u00A0×${schedule.effectiveLrScale.toFixed(2)}`}
          </div>
        </div>
        <div className={styles.actionGroup}>
          <button type="button" className={styles.actionButton} onClick={onCancel}>
            {preparing ? 'Cancel PLY export' : 'Cancel training'}
          </button>
        </div>
      </div>
    );
  }

  const handleQualityChange = (value: TrainingPresetChoice) => {
    if (value !== 'custom') {
      onSettingsChange({ ...TRAINING_PRESETS[value] });
    }
  };

  return (
    <>
      <div className={styles.panelContent}>
        <SelectRow
          label="Quality"
          value={activePreset}
          options={qualityOptions}
          onChange={handleQualityChange}
        />
        <div
          data-testid="training-summary-readout"
          className="text-xs text-ds-muted"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {`${settings.steps.toLocaleString()} steps · ${settings.maxImageSize}px · ${settings.maxGaussians > 0 ? splatCount.format(settings.maxGaussians) : 'Auto'} splats · SH${settings.shDegree}`}
        </div>
        <details data-testid="training-advanced-section" className="pt-2 border-t border-ds">
          <summary className="panel-details-summary text-xs text-ds-secondary hover-ds-text-primary cursor-pointer select-none">
            <ChevronRightIcon className="w-3.5 h-3.5 panel-details-chevron flex-shrink-0" />
            Advanced
          </summary>
          <div className="mt-2 space-y-2">
            <SelectRow
              label="Steps"
              value={String(settings.steps)}
              options={TRAINING_STEPS_OPTIONS}
              onChange={(value) => onSettingsChange({ ...settings, steps: Number(value) })}
            />
            <SelectRow
              label="Resolution"
              value={String(settings.maxImageSize)}
              options={TRAINING_RESOLUTION_OPTIONS}
              onChange={(value) => onSettingsChange({ ...settings, maxImageSize: Number(value) })}
            />
            <SelectRow
              label="Max splats"
              value={String(settings.maxGaussians)}
              options={MAX_SPLATS_OPTIONS}
              onChange={(value) => onSettingsChange({ ...settings, maxGaussians: Number(value) })}
            />
            <SelectRow
              label="SH degree"
              value={String(settings.shDegree)}
              options={SH_DEGREE_OPTIONS}
              onChange={(value) => onSettingsChange({ ...settings, shDegree: Number(value) as 0 | 1 | 2 | 3 })}
            />
            <div
              data-testid="training-schedule-readout"
              className="text-xs text-ds-muted pt-1"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {`Densify ${schedule.densifyFrom}–${schedule.densifyTo} · ${schedule.resetEvery > 0 ? `Reset ${schedule.resetEvery}` : 'Opacity decay'} · LR\u00A0×${schedule.effectiveLrScale.toFixed(2)}`}
            </div>
          </div>
        </details>
        {job?.status === 'failed' && (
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
              data-testid="training-last-timing"
              className="text-xs text-ds-muted space-y-0.5"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              <div>
                {pipelineTotalMs != null
                  ? `Last run: ${formatDurationMs(lastTiming.totalMs)} · Total: ${formatDurationMs(pipelineTotalMs)}`
                  : `Last run: ${formatDurationMs(lastTiming.totalMs)}`}
              </div>
              {breakdown && <div className="break-words">{breakdown}</div>}
            </div>
          );
        })()}
      </div>
      <div className={styles.actionGroup}>
        <button
          type="button"
          className={loading ? styles.actionButtonPrimaryDisabled : styles.actionButtonPrimary}
          disabled={loading}
          onClick={onTrain}
        >
          <PlayIcon className="w-4 h-4" />
          Train
        </button>
      </div>
      <div className="text-xs text-ds-muted mt-3">
        Inspired by{' '}
        <a
          href="https://github.com/electronicarts/perf-gs"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ds-secondary underline hover-ds-accent"
        >
          PERF-GS
        </a>
      </div>
    </>
  );
}
