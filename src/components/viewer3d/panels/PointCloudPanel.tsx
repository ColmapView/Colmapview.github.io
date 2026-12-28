import type { ColorMode, Reconstruction, SplatFileSource } from '../../../types/colmap';
import { ChevronRightIcon, HoverIcon } from '../../../icons';
import { controlPanelStyles } from '../../../theme';
import {
  ControlButton,
  HueRow,
  MouseScrollIcon,
  SelectRow,
  SliderRow,
  ToggleRow,
  type PanelType,
} from '../shared/ControlComponents';
import { KeyboardOnly } from '../shared/keyboardHints';
import { renderPointCloudButtonIcon } from '../shared/viewerControlButtonIcons';
import { getPointCloudButtonState } from '../shared/viewerControlsViewModel';
import {
  formatMaxReprojectionError,
  getActiveSplatSourceSelectValue,
  getMaxReprojectionErrorFromSliderValue,
  getMaxReprojectionErrorSliderValue,
  getPointCloudColorHint,
  getPointCloudMaxErrorLimit,
  getPointColorModeOptions,
  getSplatSourceSelectOptionsWithNone,
  shouldShowSplatPointOverlayColorControl,
  shouldShowSplatPointOverlaySpeedControl,
} from './pointCloudPanelViewModel';

const styles = controlPanelStyles;

export interface PointCloudPanelProps {
  activePanel: PanelType;
  setActivePanel: (panel: PanelType) => void;
  showPointCloud: boolean;
  togglePointCloud: () => void;
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => void;
  pointSize: number;
  setPointSize: (size: number) => void;
  pointOpacity: number;
  setPointOpacity: (opacity: number) => void;
  minTrackLength: number;
  setMinTrackLength: (length: number) => void;
  thinning: number;
  setThinning: (thinning: number) => void;
  maxReprojectionError: number | null;
  setMaxReprojectionError: (error: number | null) => void;
  reconstruction: Reconstruction | null;
  /**
   * Whether the dataset has any splat. When false the splat color modes are dropped
   * from the Mode selector so it never offers dead options that would hide the COLMAP
   * points behind a splat that will never render.
   */
  hasSplatData: boolean;
  splatFileSources: readonly SplatFileSource[];
  activeSplatSourceId: string | null;
  onSelectSplatSource: (sourceId: string) => void;
  selectionColor: string;
  setSelectionColor: (color: string) => void;
  selectionAnimationSpeed: number;
  setSelectionAnimationSpeed: (speed: number) => void;
  onCycleColorMode: () => void;
}

export function PointCloudPanel({
  activePanel,
  setActivePanel,
  showPointCloud,
  togglePointCloud,
  colorMode,
  setColorMode,
  pointSize,
  setPointSize,
  pointOpacity,
  setPointOpacity,
  minTrackLength,
  setMinTrackLength,
  thinning,
  setThinning,
  maxReprojectionError,
  setMaxReprojectionError,
  reconstruction,
  hasSplatData,
  splatFileSources,
  activeSplatSourceId,
  onSelectSplatSource,
  selectionColor,
  setSelectionColor,
  selectionAnimationSpeed,
  setSelectionAnimationSpeed,
  onCycleColorMode,
}: PointCloudPanelProps) {
  const buttonState = getPointCloudButtonState(showPointCloud, colorMode);
  const maxError = getPointCloudMaxErrorLimit(reconstruction?.globalStats.maxError);
  const colorHint = getPointCloudColorHint(colorMode);
  const showSplatPointOverlayColorControl = shouldShowSplatPointOverlayColorControl(colorMode);
  const showSplatPointOverlaySpeedControl = shouldShowSplatPointOverlaySpeedControl(colorMode);
  // Splat modes are hidden for splat-less datasets. If colorMode were somehow a
  // splat mode here (transient), the native <select> just shows no matching option
  // and won't crash — but the load-time downgrade in reconstructionStore keeps
  // colorMode non-splat whenever hasSplatData is false, so that stays unreachable.
  const colorModeOptions = getPointColorModeOptions(hasSplatData);
  const splatSourceOptions = getSplatSourceSelectOptionsWithNone(splatFileSources);
  const activeSplatSourceValue = getActiveSplatSourceSelectValue(splatFileSources, activeSplatSourceId);

  return (
    <ControlButton
      panelId="points"
      activePanel={activePanel}
      setActivePanel={setActivePanel}
      icon={
        <HoverIcon
          icon={renderPointCloudButtonIcon(buttonState.icon)}
          label={buttonState.label ?? ''}
        />
      }
      tooltip={buttonState.tooltip}
      isActive={buttonState.isActive}
      onClick={onCycleColorMode}
      panelTitle="Point Cloud and Splat (P)"
    >
      <div className={styles.panelContent}>
        <ToggleRow label="Show Points" checked={showPointCloud} onChange={togglePointCloud} />
        <SelectRow
          label="Mode"
          value={colorMode}
          onChange={setColorMode}
          options={colorModeOptions}
        />
        {splatFileSources.length >= 1 && (
          <SelectRow
            label="Splat File"
            value={activeSplatSourceValue}
            onChange={(value) => onSelectSplatSource(value)}
            options={splatSourceOptions}
          />
        )}
        <SliderRow
          label={<>Size <KeyboardOnly><span className="text-ds-muted text-xs inline-flex items-center gap-0.5">(Ctrl+<MouseScrollIcon className="w-3 h-3 inline" />)</span></KeyboardOnly></>}
          value={pointSize}
          min={1}
          max={10}
          step={0.5}
          onChange={setPointSize}
        />
        <SliderRow
          label="Opacity"
          value={pointOpacity}
          min={0}
          max={1}
          step={0.05}
          onChange={setPointOpacity}
          formatValue={(v) => `${Math.round(v * 100)}%`}
        />
        {showSplatPointOverlayColorControl && (
          <HueRow label="Point Color" value={selectionColor} onChange={setSelectionColor} />
        )}
        {showSplatPointOverlaySpeedControl && (
          <SliderRow
            label="Blink Speed"
            value={selectionAnimationSpeed}
            min={0.1}
            max={5}
            step={0.1}
            onChange={setSelectionAnimationSpeed}
            formatValue={(value) => value.toFixed(1)}
          />
        )}
        <details data-testid="point-cloud-filters-section" className="pt-2 border-t border-ds">
          <summary className="panel-details-summary text-xs text-ds-secondary hover-ds-text-primary cursor-pointer select-none">
            <ChevronRightIcon className="w-3.5 h-3.5 panel-details-chevron flex-shrink-0" />
            Filters
          </summary>
          <div className="mt-2 space-y-2">
            <SliderRow
              label="Min Track"
              value={minTrackLength}
              min={0}
              max={20}
              step={1}
              onChange={(v) => setMinTrackLength(Math.round(v))}
            />
            <SliderRow
              label="Thinning"
              value={thinning}
              min={0}
              max={99}
              step={1}
              onChange={(v) => setThinning(Math.round(v))}
            />
            <SliderRow
              label="Max Error"
              value={getMaxReprojectionErrorSliderValue(maxReprojectionError, maxError)}
              min={0}
              max={maxError}
              step={0.1}
              onChange={(v) => {
                setMaxReprojectionError(getMaxReprojectionErrorFromSliderValue(v, maxError));
              }}
              formatValue={(v) => formatMaxReprojectionError(maxReprojectionError, v)}
            />
          </div>
        </details>

        <div className={styles.hint}>
          <div className="mb-1 font-medium">{colorHint.title}</div>
          {colorHint.lines.map((line) => (
            <div key={`${colorHint.title}-${line}`}>{line}</div>
          ))}
        </div>
      </div>
    </ControlButton>
  );
}
