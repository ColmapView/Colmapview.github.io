import { PlayIcon } from '../../../icons';
import { controlPanelStyles } from '../../../theme';
import {
  formatDurationMs,
  formatStageTimings,
  type JobTimingSummary,
} from '../../../utils/formatDuration';
import {
  buildReconstructTabs,
  resolveEffectiveReconstructTab,
  type ReconstructTab,
} from './reconstructPanelViewModel';
import {
  SfmPanel,
  SfmPendingVideosSection,
  SfmSecondaryComponentSection,
  type SfmPanelProps,
} from './SfmPanel';
import { TrainingPanel, type TrainingPanelProps } from './TrainingPanel';

export interface ReconstructAndSplatPanelProps {
  activeTab: ReconstructTab;
  sfmAvailable: boolean;
  trainingAvailable: boolean;
  hasSparseModel: boolean;
  canExtend: boolean;
  unregisteredCount: number;
  sfmBusy: boolean;
  trainingBusy: boolean;
  pipelineChained?: boolean;
  lastRefineTiming?: JobTimingSummary | null;
  onOneClick3dgs?: () => void;
  onRefineKeystone?: () => void;
  sfmPanelProps: SfmPanelProps;
  trainingPanelProps: TrainingPanelProps;
}

const styles = controlPanelStyles;

export function ReconstructAndSplatPanel({
  activeTab,
  sfmAvailable,
  trainingAvailable,
  hasSparseModel,
  canExtend,
  unregisteredCount,
  sfmBusy,
  trainingBusy,
  pipelineChained = false,
  lastRefineTiming,
  onOneClick3dgs,
  onRefineKeystone,
  sfmPanelProps,
  trainingPanelProps,
}: ReconstructAndSplatPanelProps) {
  if (sfmBusy) {
    return (
      <SfmPanel
        {...sfmPanelProps}
        stepBadge={pipelineChained ? 'Step 1/2 · Poses' : undefined}
      />
    );
  }
  if (trainingBusy) {
    return (
      <TrainingPanel
        {...trainingPanelProps}
        stepBadge={pipelineChained ? 'Step 2/2 · 3DGS' : undefined}
      />
    );
  }

  const tabs = buildReconstructTabs({
    sfmAvailable,
    trainingAvailable,
    hasSparseModel,
    canExtend,
    unregisteredCount,
  });
  const effectiveTab = resolveEffectiveReconstructTab(activeTab, tabs);
  const pendingVideos = sfmPanelProps.pendingVideos ?? [];
  const activeComponentIndex = sfmPanelProps.sfmSessionLayer?.activeComponentIndex ?? 1;
  const showRefineError = sfmPanelProps.job?.status === 'failed'
    && (!sfmPanelProps.job.operation || sfmPanelProps.job.operation === 'refine');

  return (
    <>
      {effectiveTab === 'sfm' && (
        <SfmPanel
          {...sfmPanelProps}
          hasSparseModel={hasSparseModel}
          onOneClick3dgs={onOneClick3dgs}
        />
      )}

      {effectiveTab === 'refine' && (
        <>
          <div className={styles.panelContent}>
            <p className="m-0 text-xs text-ds-secondary">
              Refines camera poses and 3D points with bundle adjustment.
            </p>
            <SfmPendingVideosSection pendingVideos={pendingVideos} loading={sfmPanelProps.loading} />
            {showRefineError && sfmPanelProps.job?.status === 'failed' && (
              <div
                role="alert"
                className="text-sm text-ds-error break-words select-text overflow-y-auto"
                style={{ maxHeight: '35vh' }}
              >
                {sfmPanelProps.job.message}
              </div>
            )}
            {lastRefineTiming && (() => {
              const breakdown = formatStageTimings(lastRefineTiming.stages);
              return (
                <div
                  data-testid="refine-last-timing"
                  className="text-xs text-ds-muted space-y-0.5"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  <div>{`Last refine: ${formatDurationMs(lastRefineTiming.totalMs)}`}</div>
                  {breakdown && <div className="break-words">{breakdown}</div>}
                </div>
              );
            })()}
          </div>
          <div className={styles.actionGroup}>
            <button
              type="button"
              data-testid="sfm-keystone-refine-btn"
              className={sfmPanelProps.loading ? styles.actionButtonPrimaryDisabled : styles.actionButtonPrimary}
              disabled={sfmPanelProps.loading || !onRefineKeystone}
              onClick={onRefineKeystone}
            >
              <PlayIcon className="w-4 h-4" />
              Refine poses
            </button>
          </div>
          <SfmSecondaryComponentSection
            secondaryModelCount={sfmPanelProps.secondaryModelCount}
            activeComponentIndex={activeComponentIndex}
            loading={sfmPanelProps.loading}
            onSwitchComponent={sfmPanelProps.onSwitchComponent}
          />
          <div className="text-xs text-ds-muted mt-3">
            Inspired by{' '}
            <a
              href="https://github.com/sithu31296/keystone"
              target="_blank"
              rel="noopener noreferrer"
              className="text-ds-secondary underline hover-ds-accent"
            >
              Keystone
            </a>
          </div>
        </>
      )}

      {effectiveTab === '3dgs' && (
        <>
          <TrainingPanel {...trainingPanelProps} />
          <SfmPendingVideosSection
            pendingVideos={pendingVideos}
            loading={sfmPanelProps.loading}
            className="mt-3"
          />
          <SfmSecondaryComponentSection
            secondaryModelCount={sfmPanelProps.secondaryModelCount}
            activeComponentIndex={activeComponentIndex}
            loading={sfmPanelProps.loading}
            onSwitchComponent={sfmPanelProps.onSwitchComponent}
          />
        </>
      )}
    </>
  );
}
