import { useId, useState } from 'react';
import type {
  CameraDisplayMode,
  CameraScaleFactor,
  FrustumColorMode,
} from '../../../store/core/types';
import { ChevronRightIcon, HoverIcon } from '../../../icons';
import { controlPanelStyles } from '../../../theme';
import type { CameraUiContext } from '../shared/cameraUiContext';
import {
  ColorPickerRow,
  ControlButton,
  HueSliderRow,
  MouseScrollIcon,
  PanelTabs,
  SelectRow,
  SliderRow,
  ToggleRow,
  type PanelTabItem,
  type PanelType,
} from '../shared/ControlComponents';
import { KeyboardOnly } from '../shared/keyboardHints';
import { renderCameraDisplayButtonIcon } from '../shared/viewerControlButtonIcons';
import {
  getCameraDisplayButtonState,
  getNextMatchesDisplayState,
  getNextRigDisplayState,
  getNextSelectionColorState,
  type HslColor,
} from '../shared/viewerControlsViewModel';
import {
  shouldShowCameraDependentPanels,
  shouldShowMatchesPanel,
} from '../viewerControlsLayoutPolicy';
import {
  CAMERA_DISPLAY_MODE_OPTIONS,
  CAMERA_SCALE_FACTOR_OPTIONS,
  getCameraDisplayHint,
  getCameraPreviewLabel,
  getFrustumColorModeOptions,
} from './cameraDisplayPanelViewModel';
import { MatchesTabContent, type MatchesTabProps } from './MatchesPanel';
import { RigTabContent, type RigTabProps } from './RigPanel';
import {
  SelectionHighlightTabContent,
  type SelectionHighlightTabProps,
} from './SelectionHighlightPanel';

const styles = controlPanelStyles;

type CameraPanelTab = 'display' | 'match' | 'select' | 'rig';

export interface CameraDisplayPanelProps {
  activePanel: PanelType;
  setActivePanel: (panel: PanelType) => void;
  showCameras: boolean;
  setShowCameras: (visible: boolean) => void;
  cameraDisplayMode: CameraDisplayMode;
  setCameraDisplayMode: (mode: CameraDisplayMode) => void;
  frustumColorMode: FrustumColorMode;
  setFrustumColorMode: (mode: FrustumColorMode) => void;
  hasRigData: boolean;
  cameraContext: CameraUiContext;
  frustumSingleColor: string;
  onFrustumColorPickerChange: (hex: string) => void;
  frustumHsl: HslColor;
  onFrustumHueChange: (hue: number) => void;
  onFrustumSaturationChange: (saturation: number) => void;
  onFrustumLightnessChange: (lightness: number) => void;
  cameraScaleFactor: CameraScaleFactor;
  setCameraScaleFactor: (factor: CameraScaleFactor) => void;
  cameraScale: number;
  setCameraScale: (scale: number) => void;
  frustumStandbyOpacity: number;
  setFrustumStandbyOpacity: (opacity: number) => void;
  frustumLineWidth: number;
  setFrustumLineWidth: (lineWidth: number) => void;
  selectionPlaneOpacity: number;
  setSelectionPlaneOpacity: (opacity: number) => void;
  unselectedCameraOpacity: number;
  setUnselectedCameraOpacity: (opacity: number) => void;
  undistortionEnabled: boolean;
  setUndistortionEnabled: (enabled: boolean) => void;
  autoFovEnabled: boolean;
  setAutoFovEnabled: (enabled: boolean) => void;
  splatMetricVisualizationsAvailable: boolean;
  onCycleCameraDisplayMode: () => void;
  matches: MatchesTabProps;
  selection: SelectionHighlightTabProps;
  rig: RigTabProps;
}

export function CameraDisplayPanel({
  activePanel,
  setActivePanel,
  showCameras,
  setShowCameras,
  cameraDisplayMode,
  setCameraDisplayMode,
  frustumColorMode,
  setFrustumColorMode,
  hasRigData,
  cameraContext,
  frustumSingleColor,
  onFrustumColorPickerChange,
  frustumHsl,
  onFrustumHueChange,
  onFrustumSaturationChange,
  onFrustumLightnessChange,
  cameraScaleFactor,
  setCameraScaleFactor,
  cameraScale,
  setCameraScale,
  frustumStandbyOpacity,
  setFrustumStandbyOpacity,
  frustumLineWidth,
  setFrustumLineWidth,
  selectionPlaneOpacity,
  setSelectionPlaneOpacity,
  unselectedCameraOpacity,
  setUnselectedCameraOpacity,
  undistortionEnabled,
  setUndistortionEnabled,
  autoFovEnabled,
  setAutoFovEnabled,
  splatMetricVisualizationsAvailable,
  onCycleCameraDisplayMode,
  matches,
  selection,
  rig,
}: CameraDisplayPanelProps) {
  const tabsId = useId();
  const [activeTab, setActiveTab] = useState<CameraPanelTab>('display');
  const buttonState = getCameraDisplayButtonState(showCameras, cameraDisplayMode, cameraContext);
  const frustumColorModeOptions = getFrustumColorModeOptions({
    hasRigData,
    hasSplatPsnr: splatMetricVisualizationsAvailable,
  });
  const hint = getCameraDisplayHint(cameraDisplayMode, cameraContext);
  const previewLabel = getCameraPreviewLabel(cameraContext);

  const showDependentTabs = shouldShowCameraDependentPanels(showCameras);
  const supportsMatches = shouldShowMatchesPanel(showCameras, cameraDisplayMode, cameraContext);
  const matchesActive = supportsMatches && matches.showMatches;
  const rigActive = showCameras && hasRigData && rig.showRig;

  const DISPLAY_CYCLE_ORDER: readonly CameraDisplayMode[] = ['frustum', 'arrow', 'imageplane'];
  const modeLabel = (mode: string) => mode.charAt(0).toUpperCase() + mode.slice(1);
  const displayModeLabel = cameraDisplayMode === 'imageplane' ? 'Image plane' : modeLabel(cameraDisplayMode);

  const cycleDisplayTab = () => {
    if (!cameraContext.hasPinholeCameras) {
      onCycleCameraDisplayMode();
      return;
    }
    const idx = DISPLAY_CYCLE_ORDER.indexOf(cameraDisplayMode);
    const next = DISPLAY_CYCLE_ORDER[(idx + 1) % DISPLAY_CYCLE_ORDER.length];
    if (!showCameras) setShowCameras(true);
    setCameraDisplayMode(next);
  };

  const cycleMatchesTab = () => {
    if (matches.onCycleMode) {
      matches.onCycleMode();
      return;
    }
    const next = getNextMatchesDisplayState(matches.showMatches, matches.matchesDisplayMode);
    if (next.visible !== matches.showMatches) matches.setShowMatches(next.visible);
    if (next.mode !== matches.matchesDisplayMode) matches.setMatchesDisplayMode(next.mode);
  };

  const cycleSelectionTab = () => {
    if (selection.onCycleMode) {
      selection.onCycleMode();
      return;
    }
    const next = getNextSelectionColorState(selection.showSelectionHighlight, selection.selectionColorMode);
    if (next.visible !== selection.showSelectionHighlight) selection.setShowSelectionHighlight(next.visible);
    if (next.mode !== selection.selectionColorMode) selection.setSelectionColorMode(next.mode);
  };

  const cycleRigTab = () => {
    if (rig.onCycleMode) {
      rig.onCycleMode();
      return;
    }
    const next = getNextRigDisplayState(rig.showRig, rig.rigDisplayMode);
    if (next.visible !== rig.showRig) rig.setShowRig(next.visible);
    if (next.mode !== rig.rigDisplayMode) rig.setRigDisplayMode(next.mode);
  };

  const tabs: PanelTabItem<CameraPanelTab>[] = showDependentTabs
    ? [
        {
          id: 'display',
          label: 'Display',
          title: `Display: ${displayModeLabel} — click to cycle`,
          onActiveClick: cycleDisplayTab,
        },
        {
          id: 'match',
          label: 'Match',
          disabled: !supportsMatches,
          activeDot: matchesActive,
          title: supportsMatches
            ? `Match: ${matches.showMatches ? modeLabel(matches.matchesDisplayMode) : 'Off'} — click to cycle`
            : 'Match lines are replaced by image planes',
          onActiveClick: cycleMatchesTab,
        },
        {
          id: 'select',
          label: 'Select',
          activeDot: selection.showSelectionHighlight,
          title: `Select: ${selection.showSelectionHighlight ? modeLabel(selection.selectionColorMode) : 'Off'} — click to cycle`,
          onActiveClick: cycleSelectionTab,
        },
        ...(hasRigData
          ? [{
              id: 'rig' as const,
              label: 'Rig',
              activeDot: rig.showRig,
              title: `Rig: ${rig.showRig ? modeLabel(rig.rigDisplayMode) : 'Off'} — click to cycle`,
              onActiveClick: cycleRigTab,
            }]
          : []),
      ]
    : [{ id: 'display', label: 'Display' }];

  const effectiveTab: CameraPanelTab = tabs.some((tab) => tab.id === activeTab && !tab.disabled)
    ? activeTab
    : 'display';

  const activeSubLayers: string[] = [];
  if (matchesActive) activeSubLayers.push('Matches on');
  if (rigActive) activeSubLayers.push('Rig on');
  const buttonDescription = activeSubLayers.length > 0 ? activeSubLayers.join(', ') : undefined;

  return (
    <ControlButton
      panelId="scale"
      activePanel={activePanel}
      setActivePanel={setActivePanel}
      icon={
        <>
          <HoverIcon
            icon={renderCameraDisplayButtonIcon(buttonState.icon)}
            label={buttonState.label ?? ''}
          />
          {activeSubLayers.length > 0 && (
            <span aria-hidden="true" className="control-button-dot bg-ds-accent" />
          )}
        </>
      }
      tooltip={buttonState.tooltip}
      description={buttonDescription}
      isActive={buttonState.isActive}
      onClick={onCycleCameraDisplayMode}
      panelTitle="Cameras (F)"
      panelHeader={
        <PanelTabs
          tabs={tabs}
          activeTab={effectiveTab}
          onChange={setActiveTab}
          ariaLabel="Camera settings"
          idPrefix={tabsId}
        />
      }
    >
      <div
        role={tabs.length > 1 ? 'tabpanel' : undefined}
        id={tabs.length > 1 ? `${tabsId}-tabpanel` : undefined}
        aria-labelledby={tabs.length > 1 ? `${tabsId}-tab-${effectiveTab}` : undefined}
      >
        {effectiveTab === 'display' && (
          <div className={styles.panelContent}>
            <ToggleRow label="Show Cameras" checked={showCameras} onChange={setShowCameras} />
            {cameraContext.hasPinholeCameras && (
              <SelectRow
                label={cameraContext.hasSphericalCameras ? 'Regular camera display' : 'Mode'}
                wrapLabel={cameraContext.hasSphericalCameras}
                value={cameraDisplayMode}
                onChange={setCameraDisplayMode}
                options={CAMERA_DISPLAY_MODE_OPTIONS}
              />
            )}
            {showCameras && (
              <>
                <SelectRow
                  label="Color"
                  value={frustumColorMode}
                  onChange={setFrustumColorMode}
                  options={frustumColorModeOptions}
                />
                {frustumColorMode === 'single' && (
                  <ColorPickerRow
                    label="Frustum"
                    value={frustumSingleColor}
                    onChange={onFrustumColorPickerChange}
                  />
                )}
                <SelectRow
                  label="Scale ×"
                  value={cameraScaleFactor}
                  onChange={setCameraScaleFactor}
                  options={CAMERA_SCALE_FACTOR_OPTIONS}
                />
                <SliderRow
                  label={<>Scale <KeyboardOnly><span className="text-ds-muted text-xs inline-flex items-center gap-0.5">(Alt+<MouseScrollIcon className="w-3 h-3 inline" />)</span></KeyboardOnly></>}
                  value={cameraScale}
                  min={0.05}
                  max={1}
                  step={0.05}
                  onChange={setCameraScale}
                  formatValue={(v) => v.toFixed(2)}
                />
                <ToggleRow
                  label={previewLabel}
                  checked={undistortionEnabled}
                  onChange={setUndistortionEnabled}
                />
                <details data-testid="camera-appearance-section" className="pt-2 border-t border-ds">
                  <summary className="panel-details-summary text-xs text-ds-secondary hover-ds-text-primary cursor-pointer select-none">
                    <ChevronRightIcon className="w-3.5 h-3.5 panel-details-chevron flex-shrink-0" />
                    Appearance
                  </summary>
                  <div className="mt-2 space-y-2">
                    {frustumColorMode === 'single' && (
                      <>
                        <HueSliderRow
                          label="Hue"
                          value={frustumHsl.h}
                          onChange={onFrustumHueChange}
                        />
                        <SliderRow
                          label="Saturation"
                          value={frustumHsl.s}
                          min={0}
                          max={100}
                          step={1}
                          onChange={onFrustumSaturationChange}
                          formatValue={(v) => `${Math.round(v)}%`}
                        />
                        <SliderRow
                          label="Lightness"
                          value={frustumHsl.l}
                          min={0}
                          max={100}
                          step={1}
                          onChange={onFrustumLightnessChange}
                          formatValue={(v) => `${Math.round(v)}%`}
                        />
                      </>
                    )}
                    <SliderRow
                      label="Standby α"
                      value={frustumStandbyOpacity}
                      min={0}
                      max={1}
                      step={0.05}
                      onChange={setFrustumStandbyOpacity}
                      formatValue={(v) => v.toFixed(2)}
                    />
                    <SliderRow
                      label="Line Width"
                      value={frustumLineWidth}
                      min={1}
                      max={6}
                      step={0.5}
                      onChange={setFrustumLineWidth}
                      formatValue={(v) => v.toFixed(1)}
                    />
                    {/* Selection α applies to spherical cameras too: the panorama lens photo
                        renders at this opacity (halved on hover), same rule as the pinhole
                        planes — so unlike the Mode row it stays visible for spherical-only. */}
                    <SliderRow
                      label="Selection α"
                      value={selectionPlaneOpacity}
                      min={0}
                      max={1}
                      step={0.05}
                      onChange={setSelectionPlaneOpacity}
                      formatValue={(v) => v.toFixed(2)}
                    />
                    <SliderRow
                      label="Unselected α"
                      value={unselectedCameraOpacity}
                      min={0}
                      max={1}
                      step={0.05}
                      onChange={setUnselectedCameraOpacity}
                      formatValue={(v) => v.toFixed(2)}
                    />
                    <ToggleRow
                      label="Auto FOV"
                      checked={autoFovEnabled}
                      onChange={setAutoFovEnabled}
                    />
                  </div>
                </details>
              </>
            )}
            <div className={styles.hint}>
              <div className="mb-1 font-medium">{hint.title}</div>
              {hint.lines.map((line) => (
                <div key={`${hint.title}-${line}`}>{line}</div>
              ))}
              {cameraContext.hasPinholeCameras && cameraContext.hasSphericalCameras && cameraContext.selectedCameraFamily === null && (
                <div className="mt-2">U undistorts regular images or steps inside a panorama.</div>
              )}
            </div>
          </div>
        )}

        {effectiveTab === 'match' && <MatchesTabContent {...matches} />}

        {effectiveTab === 'select' && <SelectionHighlightTabContent {...selection} />}

        {effectiveTab === 'rig' && <RigTabContent {...rig} />}
      </div>
    </ControlButton>
  );
}
