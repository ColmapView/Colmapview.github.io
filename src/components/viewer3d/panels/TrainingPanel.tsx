import { PlayIcon } from '../../../icons';
import { computeTrainingSchedule } from '../../../splat/training/schedule';
import {
  TRAINING_PRESETS,
  type TrainingQualityPreset,
  type TrainingSettings,
} from '../../../splat/training/settings';
import type { TrainingProgress } from '../../../splat/training/train';
import { buttonStyles, controlPanelStyles, loadingStyles } from '../../../theme';
import { SelectRow } from '../ControlComponents';
import type { useTrainingStoreFacade } from '../useTrainingStoreFacade';

const styles = controlPanelStyles;

const PRESET_ENTRIES: readonly { readonly id: TrainingQualityPreset; readonly label: string }[] = [
  { id: 'fast', label: 'Fast' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

const ITERATION_OPTIONS = ['1000', '3000', '7000', '15000', '30000'].map(value => ({ value, label: value }));
const MAX_IMAGE_SIZE_OPTIONS = ['640', '960', '1280', '1600', '2048'].map(value => ({ value, label: `${value}px` }));
const SH_DEGREE_OPTIONS = [
  { value: '0', label: '0 (DC only)' },
  { value: '1', label: '1' },
  { value: '2', label: '2 (Full)' },
];
const MAX_SPLATS_OPTIONS = [
  { value: '0', label: 'Auto' },
  { value: '250000', label: '250k' },
  { value: '500000', label: '500k' },
  { value: '1000000', label: '1M' },
  { value: '1850000', label: '1.85M' },
];
const DENSIFY_OPTIONS = [
  { value: '0.0008', label: 'Conservative' },
  { value: '0.0006', label: 'Balanced' },
  { value: '0.0004', label: 'Detail' },
  { value: '0.00025', label: 'Ultra' },
];
const LR_SCALE_OPTIONS = [
  { value: '0.5', label: '0.5×' },
  { value: '0.75', label: '0.75×' },
  { value: '1', label: '1.0× (Auto)' },
  { value: '1.25', label: '1.25×' },
  { value: '1.5', label: '1.5×' },
];
const SSIM_WEIGHT_OPTIONS = [
  { value: '0', label: '0.0 (L1)' },
  { value: '0.1', label: '0.1' },
  { value: '0.2', label: '0.2' },
  { value: '0.3', label: '0.3 (Default)' },
  { value: '0.35', label: '0.35' },
];

function settingsMatchPreset(settings: TrainingSettings, preset: TrainingSettings): boolean {
  return settings.steps === preset.steps
    && settings.maxImageSize === preset.maxImageSize
    && settings.shDegree === preset.shDegree
    && settings.maxGaussians === preset.maxGaussians
    && settings.lrScale === preset.lrScale
    && settings.densifyGradThreshold === preset.densifyGradThreshold
    && settings.ssimWeight === preset.ssimWeight;
}

const splatCount = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });

export interface TrainingPanelProps {
  settings: TrainingSettings;
  onSettingsChange: (settings: TrainingSettings) => void;
  job: ReturnType<typeof useTrainingStoreFacade>['job'];
  loading: boolean;
  onTrain: () => void;
  onCancel: () => void;
}

function TrainingStats({ progress, preparing }: { progress: TrainingProgress; preparing: boolean }) {
  const { stage, completed, total, loss, splats } = progress;
  const label = preparing ? 'Preparing PLY…' : stage;
  // Setup stages report 0/1; only photos and training have measurable progress.
  const percent = !preparing && total > 1 ? 100 * completed / total : undefined;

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
    </div>
  );
}

export function TrainingPanel({
  settings,
  onSettingsChange,
  job,
  loading,
  onTrain,
  onCancel,
}: TrainingPanelProps) {
  const schedule = computeTrainingSchedule(settings.steps, settings);

  if (job?.status === 'running' || job?.status === 'preparing') {
    const preparing = job.status === 'preparing';
    return (
      <div className="flex flex-col justify-between gap-3" style={{ minHeight: 236 }}>
        <div className="flex flex-col gap-2">
          <TrainingStats progress={job.progress} preparing={preparing} />
          <div className="text-xs text-ds-muted" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {`${settings.steps.toLocaleString()} steps · ${settings.maxImageSize}px · SH${settings.shDegree} · LR ×${schedule.effectiveLrScale.toFixed(2)}`}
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

  return (
    <>
      <div className={styles.panelContent}>
        <div
          role="group"
          aria-label="Quality presets"
          className="gap-1"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
          data-testid="training-quality-presets"
        >
          {PRESET_ENTRIES.map(({ id, label }) => {
            const active = settingsMatchPreset(settings, TRAINING_PRESETS[id]);
            return (
              <button
                key={id}
                type="button"
                data-testid={`training-preset-${id}`}
                aria-pressed={active}
                onClick={() => onSettingsChange({ ...TRAINING_PRESETS[id] })}
                className={`${buttonStyles.base} ${buttonStyles.sizes.sm} w-full ${
                  active ? buttonStyles.variants.primary : buttonStyles.variants.secondary
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <SelectRow
          label="Iterations"
          value={String(settings.steps)}
          options={ITERATION_OPTIONS}
          onChange={value => onSettingsChange({ ...settings, steps: Number(value) })}
        />
        <SelectRow
          label="Max image size"
          value={String(settings.maxImageSize)}
          options={MAX_IMAGE_SIZE_OPTIONS}
          onChange={value => onSettingsChange({ ...settings, maxImageSize: Number(value) })}
        />
        <details data-testid="training-advanced-section">
          <summary className="text-xs text-ds-secondary cursor-pointer select-none">
            Advanced
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            <SelectRow
              label="SH degree"
              value={String(settings.shDegree)}
              options={SH_DEGREE_OPTIONS}
              onChange={value => onSettingsChange({ ...settings, shDegree: Number(value) as 0 | 1 | 2 })}
            />
            <SelectRow
              label="Max splats"
              value={String(settings.maxGaussians)}
              options={MAX_SPLATS_OPTIONS}
              onChange={value => onSettingsChange({ ...settings, maxGaussians: Number(value) })}
            />
            <SelectRow
              label="Densification"
              value={String(settings.densifyGradThreshold)}
              options={DENSIFY_OPTIONS}
              onChange={value => onSettingsChange({ ...settings, densifyGradThreshold: Number(value) })}
            />
            <SelectRow
              label="Learning rate"
              value={String(settings.lrScale)}
              options={LR_SCALE_OPTIONS}
              onChange={value => onSettingsChange({ ...settings, lrScale: Number(value) })}
            />
            <SelectRow
              label="D-SSIM weight"
              value={String(settings.ssimWeight)}
              options={SSIM_WEIGHT_OPTIONS}
              onChange={value => onSettingsChange({ ...settings, ssimWeight: Number(value) })}
            />
            <div
              data-testid="training-schedule-readout"
              className="text-xs text-ds-muted"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {`Densify ${schedule.densifyFrom}–${schedule.densifyTo} · Reset ${schedule.resetEvery} · LR ×${schedule.effectiveLrScale.toFixed(2)}`}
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
      <div className={styles.hint}>
        Inspired by{' '}
        <a
          href="https://github.com/electronicarts/perf-gs"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ds-primary underline hover-ds-accent"
        >
          PERF-GS
        </a>
      </div>
    </>
  );
}
