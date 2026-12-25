import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Z_INDEX,
  floatingPanelStyles,
  getButtonClass,
  inputStyles,
  loadingStyles,
  modalStyles,
  panelStyles,
} from '../../theme';
import { CloseIcon } from '../../icons';
import { ModalDialogShell } from '../ui/ModalDialogShell';
import { extractAndCommitRawVideo } from '../../dataset/sceneMediaActions';
import type {
  RawVideoExtractProgress,
  RawVideoInfo,
  VideoSamplingPlan,
} from '../../dataset/video/rawVideoExtract';
import type { VideoExtractRequest } from '../../dataset/video/videoExtractRequest';

export interface VideoExtractModalProps {
  request: VideoExtractRequest;
  onClose: () => void;
}

type ProbeState =
  | { status: 'loading' }
  | { status: 'ready'; info: RawVideoInfo }
  | { status: 'error'; message: string };

const COUNT_PRESETS = [60, 120, 200] as const;
const FPS_PRESETS = [0.5, 1, 2] as const;
const DEFAULT_FRAME_COUNT = 120;
const DEFAULT_FPS = 1;
const MIN_FRAME_COUNT = 1;
const MAX_FRAME_COUNT = 500;
const MIN_FPS = 0.1;
const MAX_FPS = 30;

const STAGE_LABELS: Record<RawVideoExtractProgress['stage'], string> = {
  probing: 'Probing',
  extracting: 'Extracting frames',
  writing: 'Writing frames',
};

const OVERLAY_STYLE = { zIndex: Z_INDEX.modalOverlay } as const;
const PANEL_STYLE = { maxWidth: 440, width: '100%', maxHeight: '90dvh' } as const;

function formatDuration(durationSec: number): string {
  const safe = Number.isFinite(durationSec) && durationSec >= 0 ? durationSec : 0;
  const totalTenths = Math.round(safe * 10);
  const minutes = Math.floor(totalTenths / 600);
  const remainingTenths = totalTenths % 600;
  const seconds = Math.floor(remainingTenths / 10);
  const tenths = remainingTenths % 10;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

function clampFrameCount(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_FRAME_COUNT;
  return Math.min(MAX_FRAME_COUNT, Math.max(MIN_FRAME_COUNT, Math.round(value)));
}

function clampFps(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_FPS;
  return Math.min(MAX_FPS, Math.max(MIN_FPS, value));
}

function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (typeof error === 'object' && error !== null && 'name' in error) {
    return (error as { name?: unknown }).name === 'AbortError';
  }
  return false;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

export function VideoExtractModal({ request, onClose }: VideoExtractModalProps) {
  const titleId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const extractControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const [probeState, setProbeState] = useState<ProbeState>({ status: 'loading' });
  const [samplingMode, setSamplingMode] = useState<'count' | 'fps'>('count');
  const [targetFrames, setTargetFrames] = useState<number>(DEFAULT_FRAME_COUNT);
  const [targetFramesDraft, setTargetFramesDraft] = useState<string>(String(DEFAULT_FRAME_COUNT));
  const [targetFps, setTargetFps] = useState<number>(DEFAULT_FPS);
  const [targetFpsDraft, setTargetFpsDraft] = useState<string>(String(DEFAULT_FPS));
  const [preferSharp, setPreferSharp] = useState(true);
  const [maxFrameSize, setMaxFrameSize] = useState<number>(0);

  const [extracting, setExtracting] = useState(false);
  const [progress, setProgress] = useState<RawVideoExtractProgress | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      extractControllerRef.current?.abort();
      extractControllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    extractControllerRef.current?.abort();
    extractControllerRef.current = null;
    const controller = new AbortController();
    setProbeState({ status: 'loading' });
    setExtractError(null);
    setProgress(null);
    setExtracting(false);

    void (async () => {
      try {
        const { probeRawVideo } = await import('../../dataset/video/rawVideoExtract');
        const info = await probeRawVideo(request.file, controller.signal);
        if (controller.signal.aborted) return;
        setProbeState({ status: 'ready', info });
      } catch (error) {
        if (isAbortError(error, controller.signal)) return;
        setProbeState({ status: 'error', message: getErrorMessage(error) });
      }
    })();

    return () => {
      controller.abort();
    };
  }, [request.id, request.file]);

  const handleClose = useCallback(() => {
    if (extracting) {
      extractControllerRef.current?.abort();
      return;
    }
    onClose();
  }, [extracting, onClose]);

  const handleCancelExtraction = useCallback(() => {
    extractControllerRef.current?.abort();
  }, []);

  const handleExtract = useCallback(async () => {
    if (extracting || probeState.status !== 'ready') return;

    const committedFrames = clampFrameCount(
      targetFramesDraft.trim() === '' ? targetFrames : Number(targetFramesDraft),
    );
    const committedFps = clampFps(
      targetFpsDraft.trim() === '' ? targetFps : Number(targetFpsDraft),
    );
    setTargetFrames(committedFrames);
    setTargetFramesDraft(String(committedFrames));
    setTargetFps(committedFps);
    setTargetFpsDraft(String(committedFps));

    const controller = new AbortController();
    extractControllerRef.current = controller;
    setExtracting(true);
    setExtractError(null);
    setProgress({ stage: 'probing', completed: 0, total: 0 });

    try {
      const sampling: VideoSamplingPlan =
        samplingMode === 'count'
          ? { mode: 'count', count: committedFrames }
          : { mode: 'fps', fps: committedFps };

      const result = await extractAndCommitRawVideo({
        file: request.file,
        mode: request.mode,
        pendingVideoPath: request.pendingVideoPath,
        sampling,
        preferSharp,
        maxFrameSize,
        signal: controller.signal,
        onProgress: (nextProgress) => {
          if (mountedRef.current && !controller.signal.aborted) {
            setProgress(nextProgress);
          }
        },
      });

      if (mountedRef.current) {
        setExtracting(false);
        if (result.aborted || result.frameCount > 0) {
          onClose();
        } else {
          setExtractError(`No frames could be extracted from ${request.file.name}.`);
        }
      }
    } catch (error) {
      if (isAbortError(error, controller.signal)) {
        if (mountedRef.current) {
          setExtracting(false);
          onClose();
        }
        return;
      }
      if (mountedRef.current) {
        setExtracting(false);
        setProgress(null);
        setExtractError(getErrorMessage(error));
      }
    } finally {
      if (extractControllerRef.current === controller) {
        extractControllerRef.current = null;
      }
    }
  }, [
    extracting,
    probeState.status,
    request.mode,
    request.file,
    request.pendingVideoPath,
    samplingMode,
    targetFrames,
    targetFramesDraft,
    targetFps,
    targetFpsDraft,
    preferSharp,
    maxFrameSize,
    onClose,
  ]);

  const progressPercent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  return (
    <ModalDialogShell
      isOpen
      onClose={handleClose}
      ariaLabelledBy={titleId}
      overlayClassName={`${panelStyles.overlay} px-4`}
      overlayStyle={OVERLAY_STYLE}
      panelClassName={`${floatingPanelStyles.dialog} flex flex-col overflow-hidden`}
      panelStyle={PANEL_STYLE}
      panelTestId="video-extract-modal"
      initialFocusRef={closeButtonRef}
      closeOnBackdrop={!extracting}
      closeOnEscape={!extracting}
    >
      <div className={`${modalStyles.popupHeader} flex-shrink-0`}>
        <h3 id={titleId} className={modalStyles.toolHeaderTitle}>
          Extract video frames
        </h3>
        <button
          ref={closeButtonRef}
          type="button"
          className={modalStyles.toolHeaderClose}
          aria-label={extracting ? 'Cancel extraction' : 'Close video extraction dialog'}
          title={extracting ? 'Cancel extraction' : 'Close'}
          onClick={handleClose}
        >
          <CloseIcon className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className={`${panelStyles.toolBody} overflow-y-auto flex-1`}>
        <div className="text-sm text-ds-primary font-medium truncate" title={request.file.name}>
          {request.file.name}
        </div>

        {probeState.status === 'loading' && (
          <p className="text-sm text-ds-secondary py-2">Reading video metadata...</p>
        )}

        {probeState.status === 'error' && (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-ds-error break-words">{probeState.message}</p>
            <div className="flex justify-end">
              <button
                type="button"
                className={getButtonClass('secondary', 'lg')}
                onClick={onClose}
              >
                Close
              </button>
            </div>
          </div>
        )}

        {probeState.status === 'ready' && (
          <>
            <div
              className="bg-ds-tertiary rounded border border-ds px-3 py-2 text-xs text-ds-secondary space-y-1"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              <div className="flex justify-between gap-2">
                <span>Duration</span>
                <span className="text-ds-primary font-mono">
                  {formatDuration(probeState.info.durationSec)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Resolution</span>
                <span className="text-ds-primary font-mono">
                  {probeState.info.width} × {probeState.info.height}
                </span>
              </div>
              {probeState.info.estimatedFps !== null && (
                <div className="flex justify-between gap-2">
                  <span>Estimated FPS</span>
                  <span className="text-ds-primary font-mono">
                    {probeState.info.estimatedFps.toFixed(1)} fps
                  </span>
                </div>
              )}
              {probeState.info.codec !== null && (
                <div className="flex justify-between gap-2">
                  <span>Codec</span>
                  <span className="text-ds-primary font-mono">{probeState.info.codec}</span>
                </div>
              )}
              {probeState.info.rotation !== 0 && (
                <div className="text-ds-warning pt-1">
                  Rotated {probeState.info.rotation}° — will be baked upright
                </div>
              )}
            </div>

            <fieldset disabled={extracting} className="space-y-3 border-0 p-0 m-0">
              <div className="flex flex-col gap-1.5">
                <div className="text-xs text-ds-muted uppercase tracking-wide">Sampling</div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    aria-pressed={samplingMode === 'count'}
                    className={getButtonClass(
                      samplingMode === 'count' ? 'toggleActive' : 'toggle',
                      'sm',
                    )}
                    onClick={() => setSamplingMode('count')}
                  >
                    Target frames
                  </button>
                  <button
                    type="button"
                    aria-pressed={samplingMode === 'fps'}
                    className={getButtonClass(
                      samplingMode === 'fps' ? 'toggleActive' : 'toggle',
                      'sm',
                    )}
                    onClick={() => setSamplingMode('fps')}
                  >
                    FPS
                  </button>
                </div>

                {samplingMode === 'count' ? (
                  <div className="flex items-center gap-2 pt-1">
                    <div className="flex gap-1">
                      {COUNT_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={getButtonClass(
                            targetFrames === preset ? 'toggleActive' : 'toggle',
                            'xs',
                          )}
                          onClick={() => {
                            setTargetFrames(preset);
                            setTargetFramesDraft(String(preset));
                          }}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number"
                      aria-label="Target frames"
                      min={MIN_FRAME_COUNT}
                      max={MAX_FRAME_COUNT}
                      step={1}
                      value={targetFramesDraft}
                      onChange={(event) => {
                        setTargetFramesDraft(event.target.value);
                        const parsed = Number(event.target.value);
                        if (event.target.value.trim() !== '' && Number.isFinite(parsed)) {
                          setTargetFrames(clampFrameCount(parsed));
                        }
                      }}
                      onBlur={() => {
                        const clamped = clampFrameCount(
                          targetFramesDraft.trim() === '' ? targetFrames : Number(targetFramesDraft),
                        );
                        setTargetFrames(clamped);
                        setTargetFramesDraft(String(clamped));
                      }}
                      className={`${inputStyles.numeric} w-20 text-right ml-auto`}
                    />
                  </div>
                ) : (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center gap-2">
                      <div className="flex gap-1">
                        {FPS_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={getButtonClass(
                              targetFps === preset ? 'toggleActive' : 'toggle',
                              'xs',
                            )}
                            onClick={() => {
                              setTargetFps(preset);
                              setTargetFpsDraft(String(preset));
                            }}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <input
                        type="number"
                        aria-label="Frames per second"
                        min={MIN_FPS}
                        max={MAX_FPS}
                        step={0.1}
                        value={targetFpsDraft}
                        onChange={(event) => {
                          setTargetFpsDraft(event.target.value);
                          const parsed = Number(event.target.value);
                          if (event.target.value.trim() !== '' && Number.isFinite(parsed)) {
                            setTargetFps(clampFps(parsed));
                          }
                        }}
                        onBlur={() => {
                          const clamped = clampFps(
                            targetFpsDraft.trim() === '' ? targetFps : Number(targetFpsDraft),
                          );
                          setTargetFps(clamped);
                          setTargetFpsDraft(String(clamped));
                        }}
                        className={`${inputStyles.numeric} w-20 text-right ml-auto`}
                      />
                    </div>
                    {probeState.info.durationSec > 0 && (
                      <div className="text-xs text-ds-muted">
                        {(() => {
                          const est = Math.max(1, Math.round(probeState.info.durationSec * targetFps));
                          return est > MAX_FRAME_COUNT
                            ? `~${est} frames estimated (capped at ${MAX_FRAME_COUNT})`
                            : `~${est} frames estimated`;
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-sm text-ds-primary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preferSharp}
                  onChange={(event) => setPreferSharp(event.target.checked)}
                />
                <span>Prefer sharp frames</span>
              </label>

              <div className="flex items-center justify-between gap-2">
                <label htmlFor={`${titleId}-max-size`} className="text-sm text-ds-secondary">
                  Max frame size
                </label>
                <select
                  id={`${titleId}-max-size`}
                  value={maxFrameSize}
                  onChange={(event) => setMaxFrameSize(Number(event.target.value))}
                  className={`${inputStyles.selectPanel} ${inputStyles.selectSizes.sm}`}
                >
                  <option value={0}>Full</option>
                  <option value={1600}>1600px</option>
                  <option value={1280}>1280px</option>
                </select>
              </div>
            </fieldset>

            {extractError && (
              <p role="alert" className="text-sm text-ds-error break-words">{extractError}</p>
            )}

            {extracting && progress && (
              <div
                className="flex flex-col gap-1.5 pt-1"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                <div className="flex justify-between text-xs text-ds-secondary">
                  <span role="status">{STAGE_LABELS[progress.stage]}</span>
                  {progress.total > 0 && (
                    <span className="font-mono">
                      {progress.completed}/{progress.total}
                    </span>
                  )}
                </div>
                <div
                  role="progressbar"
                  aria-label={STAGE_LABELS[progress.stage]}
                  aria-valuenow={progress.total > 0 ? progress.completed : undefined}
                  aria-valuemax={progress.total > 0 ? progress.total : undefined}
                  className={loadingStyles.progressTrack}
                >
                  {progress.total === 0 ? (
                    <div className="h-full bg-ds-accent animate-pulse" />
                  ) : (
                    <div
                      className={loadingStyles.progressFill}
                      style={{ transform: `translateX(${progressPercent - 100}%)` }}
                    />
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              {extracting ? (
                <button
                  type="button"
                  className={getButtonClass('secondary', 'lg')}
                  onClick={handleCancelExtraction}
                >
                  Cancel
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className={getButtonClass('ghost', 'lg')}
                    onClick={onClose}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={getButtonClass('primary', 'lg')}
                    data-testid="video-extract-submit-btn"
                    onClick={() => void handleExtract()}
                  >
                    Extract frames
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </ModalDialogShell>
  );
}
