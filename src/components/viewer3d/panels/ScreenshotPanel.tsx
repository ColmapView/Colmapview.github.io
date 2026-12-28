/**
 * Screenshot and recording panel extracted from ViewerControls.tsx.
 * Handles static screenshots and dynamic recording (GIF, WebM, MP4).
 */

import { useId, useState, useCallback, memo } from 'react';
import { controlPanelStyles } from '../../../theme';
import { ScreenshotIcon } from '../../../icons';
import {
  ControlButton,
  PanelTabs,
  SliderRow,
  SelectRow,
  type PanelTabItem,
  type PanelType,
} from '../shared/ControlComponents';
import { copyScreenshotToClipboard } from '../../../utils/clipboard';
import {
  GIF_DOWNSAMPLE_OPTIONS,
  GIF_SPEED_OPTIONS,
  RECORDING_FORMAT_OPTIONS,
  RECORDING_QUALITY_OPTIONS,
  SCREENSHOT_FORMAT_OPTIONS,
  SCREENSHOT_SIZE_OPTIONS,
  getRecordButtonState,
  getRecordingActionButtonStyle,
  getSaveRecordingButtonState,
  startRecordingCountdown,
} from './screenshotPanelRecording';
import { useScreenshotPanelStoreFacade } from './useScreenshotPanelStoreFacade';

const styles = controlPanelStyles;

type ScreenshotTab = 'static' | 'record';

export interface ScreenshotPanelProps {
  activePanel: PanelType;
  setActivePanel: (panel: PanelType) => void;
}

export const ScreenshotPanel = memo(function ScreenshotPanel({
  activePanel,
  setActivePanel,
}: ScreenshotPanelProps) {
  const tabsId = useId();
  const [selectedTab, setSelectedTab] = useState<ScreenshotTab>('static');
  const [recordCountdown, setRecordCountdown] = useState<number | null>(null);
  const {
    screenshot: {
      size: screenshotSize,
      format: screenshotFormat,
      hideLogo: screenshotHideLogo,
      setSize: setScreenshotSize,
      setFormat: setScreenshotFormat,
      setHideLogo: setScreenshotHideLogo,
      takeScreenshot,
      getScreenshotBlob,
    },
    recording: {
      recordGif,
      isRecordingGif,
      gifRenderProgress,
      gifBlobUrl,
      gifDuration,
      setGifDuration,
      gifDownsample,
      setGifDownsample,
      downloadGif,
      stopRecording,
      recordingFormat,
      setRecordingFormat,
      recordingQuality,
      setRecordingQuality,
      gifSpeed,
      setGifSpeed,
    },
    addNotification,
  } = useScreenshotPanelStoreFacade();

  const handleCopyScreenshotToClipboard = useCallback(async () => {
    return copyScreenshotToClipboard(getScreenshotBlob, {
      addNotification,
    });
  }, [addNotification, getScreenshotBlob]);

  // Start recording with countdown
  const startRecordingWithCountdown = useCallback(() => {
    setSelectedTab('record');
    startRecordingCountdown({
      addNotification,
      downloadGif,
      isRecordingGif,
      recordCountdown,
      recordGif,
      setRecordCountdown,
    });
  }, [addNotification, recordGif, isRecordingGif, recordCountdown, downloadGif]);

  const recordButtonState = getRecordButtonState({
    gifRenderProgress,
    hasRecordGif: Boolean(recordGif),
    isRecordingGif,
    recordCountdown,
  });
  const saveRecordingButtonState = getSaveRecordingButtonState({
    gifBlobUrl,
    gifRenderProgress,
    isRecordingGif,
    recordCountdown,
  });

  const isRecordingActive = recordCountdown !== null || isRecordingGif || gifRenderProgress !== null;
  const [prevRecordingActive, setPrevRecordingActive] = useState(isRecordingActive);
  if (isRecordingActive !== prevRecordingActive) {
    setPrevRecordingActive(isRecordingActive);
    if (isRecordingActive) {
      setSelectedTab('record');
    }
  }
  const effectiveTab: ScreenshotTab = selectedTab;

  const tabs: readonly PanelTabItem<ScreenshotTab>[] = [
    { id: 'static', label: 'Static' },
    { id: 'record', label: 'Record', activeDot: isRecordingActive },
  ];

  return (
    <ControlButton
      panelId="screenshot"
      activePanel={activePanel}
      setActivePanel={setActivePanel}
      icon={
        <>
          <ScreenshotIcon className="w-6 h-6" />
          {isRecordingActive && (
            <span aria-hidden="true" className="control-button-dot bg-ds-accent" />
          )}
        </>
      }
      tooltip="Save screenshot"
      description={isRecordingActive ? 'Recording active' : undefined}
      isActive={isRecordingActive}
      onClick={takeScreenshot}
      panelTitle="Screenshot"
      panelHeader={
        <PanelTabs
          tabs={tabs}
          activeTab={effectiveTab}
          onChange={setSelectedTab}
          ariaLabel="Screenshot mode"
          idPrefix={tabsId}
        />
      }
    >
      <div
        role="tabpanel"
        id={`${tabsId}-tabpanel`}
        aria-labelledby={`${tabsId}-tab-${effectiveTab}`}
      >
        {effectiveTab === 'static' ? (
          <div className={styles.panelContent}>
            <SelectRow
              label="Size"
              value={screenshotSize}
              onChange={setScreenshotSize}
              options={SCREENSHOT_SIZE_OPTIONS}
            />
            <SelectRow
              label="Format"
              value={screenshotFormat}
              onChange={setScreenshotFormat}
              options={SCREENSHOT_FORMAT_OPTIONS}
            />
            <div className="flex gap-2 mt-3">
              <button
                type="button"
                onClick={takeScreenshot}
                className={`${styles.actionButton} flex-1`}
              >
                Save
              </button>
              <button
                type="button"
                onClick={handleCopyScreenshotToClipboard}
                className={`${styles.actionButton} flex-1`}
              >
                Copy
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.panelContent}>
            <SelectRow
              label="Format"
              value={recordingFormat}
              onChange={setRecordingFormat}
              options={RECORDING_FORMAT_OPTIONS}
            />
            <SelectRow
              label="Quality"
              value={recordingQuality}
              onChange={setRecordingQuality}
              options={RECORDING_QUALITY_OPTIONS}
            />
            <SliderRow
              label="Duration"
              value={gifDuration}
              min={5}
              max={120}
              step={5}
              onChange={setGifDuration}
              formatValue={(v) => `${v}s`}
              inputMax={3600}
            />
            <SelectRow
              label="Scale"
              value={String(gifDownsample)}
              onChange={(v) => setGifDownsample(Number(v))}
              options={GIF_DOWNSAMPLE_OPTIONS}
            />
            <SelectRow
              label="Speed"
              value={String(gifSpeed)}
              onChange={(v) => setGifSpeed(Number(v))}
              options={GIF_SPEED_OPTIONS}
            />
            <div className="flex gap-2 mt-3">
              <button
                type="button"
                onClick={startRecordingWithCountdown}
                disabled={recordButtonState.disabled}
                className={recordButtonState.style === 'primary' ? styles.actionButtonPrimary : styles.actionButton}
                style={getRecordingActionButtonStyle()}
              >
                {recordButtonState.label}
              </button>
              <button
                type="button"
                onClick={isRecordingGif ? stopRecording ?? undefined : downloadGif}
                disabled={saveRecordingButtonState.disabled}
                className={
                  saveRecordingButtonState.style === 'disabled'
                    ? styles.actionButtonDisabled
                    : saveRecordingButtonState.style === 'primary'
                      ? styles.actionButtonPrimary
                      : styles.actionButton
                }
                style={getRecordingActionButtonStyle()}
              >
                {saveRecordingButtonState.label}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="mt-3 pt-3 border-t border-ds">
        <button
          type="button"
          aria-pressed={screenshotHideLogo}
          onClick={() => setScreenshotHideLogo(!screenshotHideLogo)}
          className={`group w-full text-left text-xs cursor-pointer rounded p-1.5 transition-colors hover-ds-hover ${screenshotHideLogo ? 'text-ds-info' : 'text-ds-secondary'}`}
        >
          <div className="mb-1 font-medium text-sm">
            {screenshotHideLogo ? '✓ Watermark Removed!' : <span className="underline text-ds-primary">Remove watermark</span>}
          </div>
          <div className={screenshotHideLogo ? '' : 'text-ds-secondary group-hover:text-gray-300 transition-colors'}>
            By removing watermark, I agree to provide proper attribution to &ldquo;ColmapView by OpsiClear&rdquo; when sharing.
          </div>
        </button>
      </div>
    </ControlButton>
  );
});
