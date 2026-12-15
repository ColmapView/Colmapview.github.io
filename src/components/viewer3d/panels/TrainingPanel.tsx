import { PlayIcon } from '../../../icons';
import type { TrainingSettings } from '../../../splat/training/settings';
import type { TrainingProgress } from '../../../splat/training/train';
import { controlPanelStyles, loadingStyles } from '../../../theme';
import { SelectRow } from '../ControlComponents';
import type { useTrainingStoreFacade } from '../useTrainingStoreFacade';

const styles = controlPanelStyles;

const ITERATION_OPTIONS = ['1000', '3000', '7000'].map(value => ({ value, label: value }));
const MAX_IMAGE_SIZE_OPTIONS = ['640', '960', '1280'].map(value => ({ value, label: `${value}px` }));
const splatCount = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });

interface TrainingPanelProps {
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
  if (job?.status === 'running' || job?.status === 'preparing') {
    const preparing = job.status === 'preparing';
    return (
      <>
        <TrainingStats progress={job.progress} preparing={preparing} />
        <div className={styles.actionGroup}>
          <button type="button" className={styles.actionButton} onClick={onCancel}>
            {preparing ? 'Cancel PLY export' : 'Cancel training'}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className={styles.panelContent}>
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
