import type { SelectionColorMode } from '../../../store/core/types';
import { controlPanelStyles } from '../../../theme';
import {
  HueRow,
  SelectRow,
  SliderRow,
  ToggleRow,
} from '../shared/ControlComponents';
import {
  SELECTION_COLOR_MODE_OPTIONS,
  getSelectionHighlightHint,
  shouldShowSelectionColorControl,
  shouldShowSelectionSpeedControl,
} from './selectionHighlightPanelViewModel';

const styles = controlPanelStyles;

export interface SelectionHighlightTabProps {
  showSelectionHighlight: boolean;
  setShowSelectionHighlight: (visible: boolean) => void;
  selectionColorMode: SelectionColorMode;
  setSelectionColorMode: (mode: SelectionColorMode) => void;
  selectionColor: string;
  setSelectionColor: (color: string) => void;
  selectionAnimationSpeed: number;
  setSelectionAnimationSpeed: (speed: number) => void;
  onCycleMode?: () => void;
}

export function SelectionHighlightTabContent({
  showSelectionHighlight,
  setShowSelectionHighlight,
  selectionColorMode,
  setSelectionColorMode,
  selectionColor,
  setSelectionColor,
  selectionAnimationSpeed,
  setSelectionAnimationSpeed,
}: SelectionHighlightTabProps) {
  const showColorControl = shouldShowSelectionColorControl(selectionColorMode);
  const showSpeedControl = shouldShowSelectionSpeedControl(selectionColorMode);
  const hint = getSelectionHighlightHint(selectionColorMode, showSelectionHighlight);

  return (
    <div className={styles.panelContent}>
      <ToggleRow
        label="Show Highlight"
        checked={showSelectionHighlight}
        onChange={setShowSelectionHighlight}
      />
      {showSelectionHighlight && (
        <>
          <SelectRow
            label="Mode"
            value={selectionColorMode}
            onChange={setSelectionColorMode}
            options={SELECTION_COLOR_MODE_OPTIONS}
          />
          {showColorControl && (
            <HueRow label="Color" value={selectionColor} onChange={setSelectionColor} />
          )}
          {showSpeedControl && (
            <SliderRow
              label="Speed"
              value={selectionAnimationSpeed}
              min={0.1}
              max={5}
              step={0.1}
              onChange={setSelectionAnimationSpeed}
              formatValue={(value) => value.toFixed(1)}
            />
          )}
        </>
      )}
      <div className={styles.hint}>
        <div className="mb-1 font-medium">{hint.title}</div>
        {hint.lines.map((line) => (
          <div key={`${hint.title}-${line}`}>{line}</div>
        ))}
      </div>
    </div>
  );
}
