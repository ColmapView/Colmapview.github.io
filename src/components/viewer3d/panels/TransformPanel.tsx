import { memo, useCallback, useId, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { TransformIcon } from '../../../icons';
import { controlPanelStyles } from '../../../theme';
import { HOTKEYS } from '../../../config/hotkeys';
import {
  ControlButton,
  PanelTabs,
  SliderRow,
  ToggleRow,
  type PanelTabItem,
  type PanelType,
} from '../shared/ControlComponents';
import {
  degreesToRadians,
  formatTransformDegreesValue,
  formatTransformScaleValue,
  formatTransformTranslationValue,
  getTransformCommitState,
  radiansToDegrees,
  TRANSFORM_PENDING_HINT,
} from '../shared/transformPanelViewModel';
import { TransformAlignTab } from './AlignPanel';
import {
  useTransformMoveTabStoreFacade,
  useTransformPanelShellStoreFacade,
} from './useTransformPanelStoreFacade';

const styles = controlPanelStyles;

type TransformPanelTab = 'move' | 'align';

export interface TransformPanelProps {
  activePanel: PanelType;
  setActivePanel: (panel: PanelType) => void;
  onOpenFloorModal: () => void;
}

interface TransformMoveTabProps {
  showGizmo: boolean;
  toggleGizmo: () => void;
}

const TransformMoveTab = memo(function TransformMoveTab({
  showGizmo,
  toggleGizmo,
}: TransformMoveTabProps) {
  const { transform, setTransform } = useTransformMoveTabStoreFacade();

  return (
    <div className={styles.panelContent}>
      <ToggleRow label="Gizmo (T)" checked={showGizmo} onChange={toggleGizmo} />

      <SliderRow
        label="Scale"
        value={transform.scale}
        min={0.01}
        max={10}
        step={0.01}
        onChange={(v) => setTransform({ scale: v })}
        formatValue={formatTransformScaleValue}
      />

      <SliderRow
        label="Rotate-X"
        value={radiansToDegrees(transform.rotationX)}
        min={-180}
        max={180}
        step={1}
        onChange={(v) => setTransform({ rotationX: degreesToRadians(v) })}
        formatValue={formatTransformDegreesValue}
      />
      <SliderRow
        label="Rotate-Y"
        value={radiansToDegrees(transform.rotationY)}
        min={-180}
        max={180}
        step={1}
        onChange={(v) => setTransform({ rotationY: degreesToRadians(v) })}
        formatValue={formatTransformDegreesValue}
      />
      <SliderRow
        label="Rotate-Z"
        value={radiansToDegrees(transform.rotationZ)}
        min={-180}
        max={180}
        step={1}
        onChange={(v) => setTransform({ rotationZ: degreesToRadians(v) })}
        formatValue={formatTransformDegreesValue}
      />
      <SliderRow
        label="Translate-X"
        value={transform.translationX}
        min={-100}
        max={100}
        step={0.1}
        onChange={(v) => setTransform({ translationX: v })}
        formatValue={formatTransformTranslationValue}
      />
      <SliderRow
        label="Translate-Y"
        value={transform.translationY}
        min={-100}
        max={100}
        step={0.1}
        onChange={(v) => setTransform({ translationY: v })}
        formatValue={formatTransformTranslationValue}
      />
      <SliderRow
        label="Translate-Z"
        value={transform.translationZ}
        min={-100}
        max={100}
        step={0.1}
        onChange={(v) => setTransform({ translationZ: v })}
        formatValue={formatTransformTranslationValue}
      />
    </div>
  );
});

/**
 * Consolidated desktop Transform & Align hover panel (`Move` | `Align`) over a
 * shared Reset / Apply footer. Slider subscriptions stay isolated inside
 * `TransformMoveTab` and point-picking subscriptions inside `TransformAlignTab`.
 */
export const TransformPanel = memo(function TransformPanel({
  activePanel,
  setActivePanel,
  onOpenFloorModal,
}: TransformPanelProps) {
  const tabsId = useId();
  const [activeTab, setActiveTab] = useState<TransformPanelTab>('move');
  const {
    hasReconstruction,
    hasPendingTransform,
    resetTransform,
    showGizmo,
    toggleGizmo,
    isPicking,
    setPickingMode,
    applyTransformToData,
  } = useTransformPanelShellStoreFacade();

  const commitState = getTransformCommitState(hasPendingTransform);
  const tooltip = `Transform (T): ${showGizmo ? 'On' : 'Off'}${commitState.hasChanges ? ' (dbl-click to apply)' : ''}`;

  const descriptionParts: string[] = [];
  if (isPicking) descriptionParts.push('Point picking active (click to cancel)');
  if (commitState.hasChanges) descriptionParts.push('Pending transform');
  const description = descriptionParts.length > 0 ? descriptionParts.join(', ') : undefined;

  const cancelPicking = useCallback(() => setPickingMode('off'), [setPickingMode]);

  useHotkeys(
    HOTKEYS.toggleGizmo.keys,
    toggleGizmo,
    { scopes: HOTKEYS.toggleGizmo.scopes },
    [toggleGizmo],
  );

  const tabs: readonly PanelTabItem<TransformPanelTab>[] = [
    { id: 'move', label: 'Move', activeDot: showGizmo },
    { id: 'align', label: 'Align', activeDot: isPicking },
  ];

  return (
    <ControlButton
      panelId="transform"
      activePanel={activePanel}
      setActivePanel={setActivePanel}
      icon={
        <>
          <TransformIcon className="w-6 h-6" />
          {commitState.hasChanges && (
            <span aria-hidden="true" className="control-button-dot bg-ds-accent" />
          )}
        </>
      }
      tooltip={tooltip}
      description={description}
      isActive={showGizmo || isPicking}
      onClick={isPicking ? cancelPicking : toggleGizmo}
      onDoubleClick={!isPicking && commitState.canApplyTransform ? applyTransformToData : undefined}
      panelTitle="Transform"
      panelHeader={
        <PanelTabs
          tabs={tabs}
          activeTab={activeTab}
          onChange={setActiveTab}
          ariaLabel="Transform sections"
          idPrefix={tabsId}
        />
      }
      disabled={!hasReconstruction}
    >
      <div
        role="tabpanel"
        id={`${tabsId}-tabpanel`}
        aria-labelledby={`${tabsId}-tab-${activeTab}`}
      >
        {activeTab === 'move' ? (
          <TransformMoveTab showGizmo={showGizmo} toggleGizmo={toggleGizmo} />
        ) : (
          <TransformAlignTab
            hasPendingTransform={hasPendingTransform}
            onOpenFloorModal={onOpenFloorModal}
          />
        )}
      </div>

      <div className="mt-3 pt-3 border-t border-ds">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={resetTransform}
            disabled={!commitState.canResetTransform}
            className={commitState.canResetTransform ? styles.actionButton : styles.actionButtonDisabled}
          >
            Reset
          </button>
          <button
            type="button"
            onClick={applyTransformToData}
            disabled={!commitState.canApplyTransform}
            className={commitState.canApplyTransform ? styles.actionButtonPrimary : styles.actionButtonPrimaryDisabled}
          >
            Apply
          </button>
        </div>

        {commitState.hasChanges && (
          <div className={styles.hint}>{TRANSFORM_PENDING_HINT}</div>
        )}
      </div>
    </ControlButton>
  );
});
