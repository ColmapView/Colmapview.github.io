import type { RigColorMode, RigDisplayMode } from '../../../store/core/types';
import { controlPanelStyles } from '../../../theme';
import {
  HueRow,
  SelectRow,
  SliderRow,
  ToggleRow,
} from '../shared/ControlComponents';
import {
  RIG_COLOR_MODE_OPTIONS,
  RIG_DISPLAY_MODE_OPTIONS,
  getDetectedRigHint,
  shouldShowRigHueControl,
} from './rigPanelViewModel';

const styles = controlPanelStyles;

export interface RigTabProps {
  hasRigData: boolean;
  showRig: boolean;
  setShowRig: (visible: boolean) => void;
  rigDisplayMode: RigDisplayMode;
  setRigDisplayMode: (mode: RigDisplayMode) => void;
  rigColorMode: RigColorMode;
  setRigColorMode: (mode: RigColorMode) => void;
  rigLineColor: string;
  setRigLineColor: (color: string) => void;
  rigLineOpacity: number;
  setRigLineOpacity: (opacity: number) => void;
  rigLineWidth: number;
  setRigLineWidth: (lineWidth: number) => void;
  cameraCount: number;
  frameCount: number;
  onCycleMode?: () => void;
}

export function RigTabContent({
  showRig,
  setShowRig,
  rigDisplayMode,
  setRigDisplayMode,
  rigColorMode,
  setRigColorMode,
  rigLineColor,
  setRigLineColor,
  rigLineOpacity,
  setRigLineOpacity,
  rigLineWidth,
  setRigLineWidth,
  cameraCount,
  frameCount,
}: RigTabProps) {
  const showRigHueControl = shouldShowRigHueControl(rigColorMode);
  const detectedRigHint = getDetectedRigHint(cameraCount, frameCount, showRig);

  return (
    <div className={styles.panelContent}>
      <ToggleRow label="Show Rig" checked={showRig} onChange={setShowRig} />
      {showRig && (
        <>
          <SelectRow
            label="Mode"
            value={rigDisplayMode}
            onChange={setRigDisplayMode}
            options={RIG_DISPLAY_MODE_OPTIONS}
          />
          <SelectRow
            label="Color"
            value={rigColorMode}
            onChange={setRigColorMode}
            options={RIG_COLOR_MODE_OPTIONS}
          />
          {showRigHueControl && (
            <HueRow label="Hue" value={rigLineColor} onChange={setRigLineColor} />
          )}
          <SliderRow
            label="Opacity"
            value={rigLineOpacity}
            min={0.1}
            max={1}
            step={0.05}
            onChange={setRigLineOpacity}
            formatValue={(value) => value.toFixed(2)}
          />
          <SliderRow
            label="Width"
            value={rigLineWidth}
            min={1}
            max={6}
            step={0.5}
            onChange={setRigLineWidth}
            formatValue={(value) => value.toFixed(1)}
          />
        </>
      )}
      <div className={styles.hint}>
        <div className="mb-1 font-medium">{detectedRigHint.title}</div>
        <div>{detectedRigHint.summary}</div>
        <div className="mt-2">{detectedRigHint.statusLine}</div>
        {detectedRigHint.lines.map((line) => (
          <div key={`detected-rig-${line}`}>{line}</div>
        ))}
      </div>
    </div>
  );
}
