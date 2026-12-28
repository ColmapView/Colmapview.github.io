import { memo } from 'react';
import type { PointPickingMode } from '../../../store';
import { controlPanelStyles } from '../../../theme';
import {
  ALIGN_GOALS,
  applyAlignPickingActivation,
  getAlignPanelState,
  getAlignPickingActivation,
  getAlignPickingButtonState,
  type AlignAutomaticAction,
} from '../shared/alignPanelViewModel';
import { useAlignPanelStoreFacade } from './useAlignPanelStoreFacade';

const styles = controlPanelStyles;

export interface TransformAlignTabProps {
  hasPendingTransform: boolean;
  onOpenFloorModal: () => void;
}

/**
 * Align tab body inside TransformPanel: every operation that COMPUTES a Sim3D
 * transform from the scene — automatic (Center at Origin, Floor Detection) or
 * from picked points (1/2/3-point). Keeps `pickingMode` subscription isolated
 * to the Align tab when mounted.
 */
export const TransformAlignTab = memo(function TransformAlignTab({
  hasPendingTransform,
  onOpenFloorModal,
}: TransformAlignTabProps) {
  const {
    wasmReconstruction,
    pointPicking: { pickingMode, setPickingMode },
    pointCloud: { getPointCloudSnapshot, setShowPointCloud, setColorMode },
    applyTransformPreset,
  } = useAlignPanelStoreFacade();

  const panelState = getAlignPanelState({
    pickingMode,
    hasPendingTransform,
    hasPoints: wasmReconstruction?.hasPoints() ?? false,
  });

  const runAutomatic: Record<AlignAutomaticAction, () => void> = {
    centerAtOrigin: () => applyTransformPreset('centerAtOrigin'),
    floorDetection: onOpenFloorModal,
  };
  const automaticEnabled: Record<AlignAutomaticAction, boolean> = {
    centerAtOrigin: true,
    floorDetection: panelState.canRunFloorDetection,
  };

  const armPickingMode = (nextMode: PointPickingMode) => {
    const { showPointCloud, colorMode } = getPointCloudSnapshot();
    applyAlignPickingActivation(
      getAlignPickingActivation({ nextMode, showPointCloud, colorMode }),
      { setShowPointCloud, setColorMode, setPickingMode },
    );
  };

  return (
    <div className={styles.panelContent}>
      <div className="flex flex-col gap-3">
        {ALIGN_GOALS.map((goal) => {
          const buttonState = getAlignPickingButtonState(pickingMode, goal.pick.mode);
          const { automatic } = goal;
          const automaticIsEnabled = automatic ? automaticEnabled[automatic.action] : false;

          return (
            <div key={goal.goal} className={styles.presetGroup}>
              <div className={styles.panelSectionLabel}>{goal.goal}</div>

              {automatic && (
                <button
                  type="button"
                  onClick={runAutomatic[automatic.action]}
                  disabled={!automaticIsEnabled}
                  className={automaticIsEnabled ? styles.presetButton : styles.presetButtonDisabled}
                  data-tooltip={automatic.tooltip}
                  data-tooltip-pos="bottom"
                >
                  {automatic.label}
                </button>
              )}

              <button
                type="button"
                onClick={() => armPickingMode(buttonState.nextMode)}
                className={buttonState.isActive ? styles.actionButtonPrimary : styles.presetButton}
                data-tooltip={goal.pick.tooltip}
                data-tooltip-pos="bottom"
              >
                {goal.pick.label}
              </button>
            </div>
          );
        })}
      </div>

      <div className={styles.hint}>{panelState.hint}</div>
    </div>
  );
});
