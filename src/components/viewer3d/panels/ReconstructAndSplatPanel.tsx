import { PlayIcon } from '../../../icons';
import { buttonStyles, controlPanelStyles } from '../../../theme';
import { SfmPanel, type SfmPanelProps } from './SfmPanel';
import { TrainingPanel, type TrainingPanelProps } from './TrainingPanel';

export type ReconstructTab = 'sfm' | 'training';

export interface ReconstructAndSplatPanelProps {
  activeTab: ReconstructTab;
  onTabChange: (tab: ReconstructTab) => void;
  sfmAvailable: boolean;
  trainingAvailable: boolean;
  hasSparseModel: boolean;
  sfmBusy: boolean;
  trainingBusy: boolean;
  onOneClick3dgs?: () => void;
  sfmPanelProps: SfmPanelProps;
  trainingPanelProps: TrainingPanelProps;
}

const styles = controlPanelStyles;

export function ReconstructAndSplatPanel({
  activeTab,
  onTabChange,
  sfmAvailable,
  trainingAvailable,
  hasSparseModel,
  sfmBusy,
  trainingBusy,
  onOneClick3dgs,
  sfmPanelProps,
  trainingPanelProps,
}: ReconstructAndSplatPanelProps) {
  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu != null;
  const showOneClick = !hasSparseModel && sfmAvailable && hasWebGpu && Boolean(onOneClick3dgs) && !sfmBusy && !trainingBusy;
  const effectiveTab: ReconstructTab =
    activeTab === 'sfm' && !sfmAvailable && trainingAvailable
      ? 'training'
      : activeTab === 'training' && !trainingAvailable && sfmAvailable
        ? 'sfm'
        : activeTab;

  return (
    <>
      <div
        role="tablist"
        aria-label="Reconstruction workflow"
        className="flex items-center gap-1 mb-3 p-1 rounded-md bg-ds-tertiary"
      >
        <button
          type="button"
          role="tab"
          data-testid="reconstruct-tab-sfm"
          aria-selected={effectiveTab === 'sfm'}
          disabled={!sfmAvailable}
          title={!sfmAvailable ? 'Load at least 2 photos to run SfM reconstruction' : undefined}
          onClick={() => onTabChange('sfm')}
          className={`${buttonStyles.base} ${buttonStyles.sizes.sm} flex-1 whitespace-nowrap ${
            effectiveTab === 'sfm' ? buttonStyles.variants.primary : buttonStyles.variants.ghost
          }${!sfmAvailable ? ` ${buttonStyles.disabled}` : ''}`}
        >
          SfM &amp; Poses
        </button>
        <button
          type="button"
          role="tab"
          data-testid="reconstruct-tab-training"
          aria-selected={effectiveTab === 'training'}
          disabled={!trainingAvailable}
          title={!trainingAvailable ? 'Reconstruct or load a sparse model with photos to train 3DGS' : undefined}
          onClick={() => onTabChange('training')}
          className={`${buttonStyles.base} ${buttonStyles.sizes.sm} flex-1 whitespace-nowrap ${
            effectiveTab === 'training' ? buttonStyles.variants.primary : buttonStyles.variants.ghost
          }${!trainingAvailable ? ` ${buttonStyles.disabled}` : ''}`}
        >
          3DGS Splats
        </button>
      </div>

      {effectiveTab === 'sfm' ? (
        <div role="tabpanel" aria-label="SfM & Poses">
          {showOneClick && (
            <div className={`${styles.actionGroup} mb-3`}>
              <button
                type="button"
                data-testid="reconstruct-one-click-3dgs-btn"
                className={sfmPanelProps.loading ? styles.actionButtonPrimaryDisabled : styles.actionButtonPrimary}
                disabled={sfmPanelProps.loading}
                onClick={onOneClick3dgs}
              >
                <PlayIcon className="w-4 h-4" />
                Reconstruct &amp; Train 3DGS
              </button>
            </div>
          )}
          <SfmPanel {...sfmPanelProps} />
        </div>
      ) : (
        <div role="tabpanel" aria-label="3DGS Splats">
          <TrainingPanel {...trainingPanelProps} />
        </div>
      )}
    </>
  );
}
