import type { MatchesDisplayMode } from '../../../store/core/types';
import { controlPanelStyles } from '../../../theme';
import {
  HueRow,
  SelectRow,
  SliderRow,
  ToggleRow,
} from '../shared/ControlComponents';
import {
  MATCHES_DISPLAY_MODE_OPTIONS,
  getMatchesPanelHint,
} from './matchesPanelViewModel';

const styles = controlPanelStyles;

export interface MatchesTabProps {
  showMatches: boolean;
  setShowMatches: (visible: boolean) => void;
  matchesDisplayMode: MatchesDisplayMode;
  setMatchesDisplayMode: (mode: MatchesDisplayMode) => void;
  matchesOpacity: number;
  setMatchesOpacity: (opacity: number) => void;
  matchesColor: string;
  setMatchesColor: (color: string) => void;
  matchesLineWidth: number;
  setMatchesLineWidth: (lineWidth: number) => void;
  onCycleMode?: () => void;
}

export function MatchesTabContent({
  showMatches,
  setShowMatches,
  matchesDisplayMode,
  setMatchesDisplayMode,
  matchesOpacity,
  setMatchesOpacity,
  matchesColor,
  setMatchesColor,
  matchesLineWidth,
  setMatchesLineWidth,
}: MatchesTabProps) {
  const hint = getMatchesPanelHint(showMatches, matchesDisplayMode);

  return (
    <div className={styles.panelContent}>
      <ToggleRow label="Show Matches (M)" checked={showMatches} onChange={setShowMatches} />
      {showMatches && (
        <>
          <SelectRow
            label="Mode"
            value={matchesDisplayMode}
            onChange={setMatchesDisplayMode}
            options={MATCHES_DISPLAY_MODE_OPTIONS}
          />
          <SliderRow
            label="Opacity"
            value={matchesOpacity}
            min={0.5}
            max={1}
            step={0.05}
            onChange={setMatchesOpacity}
            formatValue={(value) => value.toFixed(2)}
          />
          <SliderRow
            label="Width"
            value={matchesLineWidth}
            min={1}
            max={6}
            step={0.5}
            onChange={setMatchesLineWidth}
            formatValue={(value) => value.toFixed(1)}
          />
          <HueRow label="Color" value={matchesColor} onChange={setMatchesColor} />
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
