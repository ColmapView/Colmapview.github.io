import { useId, useState } from 'react';
import type {
  AutoRotateMode,
  CameraMode,
  HorizonLockMode,
} from '../../../store/core/types';
import { HoverIcon } from '../../../icons';
import { controlPanelStyles } from '../../../theme';
import {
  ControlButton,
  PanelTabs,
  SelectRow,
  SliderRow,
  ToggleRow,
  type PanelTabItem,
  type PanelType,
} from '../shared/ControlComponents';
import { KeyboardOnly } from '../shared/keyboardHints';
import { useKeyboardHints } from '../shared/keyboardHintsContext';
import { renderCameraModeButtonIcon } from '../shared/viewerControlButtonIcons';
import { getCameraModeButtonState } from '../shared/viewerControlsViewModel';
import {
  AUTO_ROTATE_MODE_OPTIONS,
  CAMERA_MODE_KEYBOARD_HINT_LINES,
  CAMERA_MODE_MODIFIER_HINT_LINES,
  CAMERA_MODE_OPTIONS,
  CAMERA_MODE_TOUCH_HINT_LINES,
  HORIZON_LOCK_OPTIONS,
  formatFlyTransitionDuration,
  getCameraModeMouseHintLines,
  shouldShowAutoRotateControls,
} from './cameraModePanelViewModel';

const styles = controlPanelStyles;

type CameraModeTab = 'controls' | 'shortcuts';

const CAMERA_MODE_TABS: readonly PanelTabItem<CameraModeTab>[] = [
  { id: 'controls', label: 'Controls' },
  { id: 'shortcuts', label: 'Shortcuts' },
];

export interface CameraModePanelProps {
  activePanel: PanelType;
  setActivePanel: (panel: PanelType) => void;
  cameraMode: CameraMode;
  setCameraMode: (mode: CameraMode) => void;
  flySpeed: number;
  setFlySpeed: (speed: number) => void;
  wasdSpeed: number;
  setWasdSpeed: (speed: number) => void;
  flyTransitionDuration: number;
  setFlyTransitionDuration: (duration: number) => void;
  pointerLock: boolean;
  setPointerLock: (enabled: boolean) => void;
  horizonLock: HorizonLockMode;
  setHorizonLock: (mode: HorizonLockMode) => void;
  autoRotateMode: AutoRotateMode;
  setAutoRotateMode: (mode: AutoRotateMode) => void;
  autoRotateSpeed: number;
  setAutoRotateSpeed: (speed: number) => void;
  onToggleCameraMode: () => void;
}

export function CameraModePanel({
  activePanel,
  setActivePanel,
  cameraMode,
  setCameraMode,
  flySpeed,
  setFlySpeed,
  wasdSpeed,
  setWasdSpeed,
  flyTransitionDuration,
  setFlyTransitionDuration,
  pointerLock,
  setPointerLock,
  horizonLock,
  setHorizonLock,
  autoRotateMode,
  setAutoRotateMode,
  autoRotateSpeed,
  setAutoRotateSpeed,
  onToggleCameraMode,
}: CameraModePanelProps) {
  const tabsId = useId();
  const [activeTab, setActiveTab] = useState<CameraModeTab>('controls');
  const buttonState = getCameraModeButtonState(cameraMode);
  const showAutoRotateControls = shouldShowAutoRotateControls(cameraMode);
  const mouseHintLines = getCameraModeMouseHintLines(cameraMode);

  return (
    <ControlButton
      panelId="camera"
      activePanel={activePanel}
      setActivePanel={setActivePanel}
      icon={
        <HoverIcon
          icon={renderCameraModeButtonIcon(buttonState.icon)}
          label={buttonState.label ?? ''}
        />
      }
      tooltip={buttonState.tooltip}
      onClick={onToggleCameraMode}
      panelTitle="Camera Mode (C)"
      panelHeader={
        <PanelTabs
          tabs={CAMERA_MODE_TABS}
          activeTab={activeTab}
          onChange={setActiveTab}
          ariaLabel="Camera mode sections"
          idPrefix={tabsId}
        />
      }
    >
      <div
        role="tabpanel"
        id={`${tabsId}-tabpanel`}
        aria-labelledby={`${tabsId}-tab-${activeTab}`}
      >
        {activeTab === 'controls' ? (
          <div className={styles.panelContent}>
            <SelectRow
              label="Mode"
              value={cameraMode}
              onChange={setCameraMode}
              options={CAMERA_MODE_OPTIONS}
            />
            <KeyboardOnly>
              <SliderRow
                label="WASD Speed"
                value={wasdSpeed}
                min={0.1}
                max={5}
                step={0.1}
                onChange={setWasdSpeed}
                formatValue={(v) => v.toFixed(1)}
              />
            </KeyboardOnly>
            <SliderRow
              label="Fly Speed"
              value={flySpeed}
              min={0.1}
              max={5}
              step={0.1}
              onChange={setFlySpeed}
              formatValue={(v) => v.toFixed(1)}
            />
            <SliderRow
              label="Goto Anim"
              value={flyTransitionDuration}
              min={0}
              max={2000}
              step={100}
              onChange={setFlyTransitionDuration}
              formatValue={formatFlyTransitionDuration}
            />
            <KeyboardOnly>
              <ToggleRow
                label="Pointer Lock"
                checked={pointerLock}
                onChange={setPointerLock}
              />
            </KeyboardOnly>
            <SelectRow
              label="Horizon (H)"
              value={horizonLock}
              onChange={setHorizonLock}
              options={HORIZON_LOCK_OPTIONS}
            />
            {showAutoRotateControls && (
              <>
                <SelectRow
                  label="Auto Orbit (O)"
                  value={autoRotateMode}
                  onChange={setAutoRotateMode}
                  options={AUTO_ROTATE_MODE_OPTIONS}
                />
                <SliderRow
                  label="Orbit Speed"
                  value={autoRotateSpeed}
                  min={0.1}
                  max={2}
                  step={0.1}
                  onChange={setAutoRotateSpeed}
                  formatValue={(v) => v.toFixed(1)}
                />
              </>
            )}
          </div>
        ) : (
          <CameraModeHints mouseHintLines={mouseHintLines} />
        )}
      </div>
    </ControlButton>
  );
}

function CameraModeHints({ mouseHintLines }: { mouseHintLines: string[] }) {
  if (!useKeyboardHints()) {
    return (
      <div className="text-ds-secondary text-sm">
        <div className="mb-1 font-medium">Touch:</div>
        {CAMERA_MODE_TOUCH_HINT_LINES.map((line) => (
          <div key={`touch-${line}`}>{line}</div>
        ))}
      </div>
    );
  }

  return (
    <div className="text-ds-secondary text-sm">
      <div className="mb-1 font-medium">Mouse:</div>
      {mouseHintLines.map((line) => (
        <div key={`mouse-${line}`}>{line}</div>
      ))}
      <div className="mt-2 font-medium">Keyboard:</div>
      {CAMERA_MODE_KEYBOARD_HINT_LINES.map((line) => (
        <div key={`keyboard-${line}`}>{line}</div>
      ))}
      <div className="mt-2 font-medium">Modifiers:</div>
      {CAMERA_MODE_MODIFIER_HINT_LINES.map((line) => (
        <div key={`modifier-${line}`}>{line}</div>
      ))}
    </div>
  );
}
