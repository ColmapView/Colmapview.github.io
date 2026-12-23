import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ADD_MEDIA_ACCEPT,
  addMediaFilesToCurrentScene,
  dismissPendingVideoFromCurrentScene,
  extractPendingVideoFromCurrentScene,
} from '../../dataset/sceneMediaActions';
import { CheckIcon, CloseIcon, PlayIcon, PlusIcon, ReloadIcon, SfmReconstructIcon } from '../../icons';
import { getSfmPreview, subscribeSfmPreview } from '../../sfm/previewChannel';
import { getActiveMediaEntries, type MediaLayer, type PendingVideoEntry } from '../../store/sceneLayers';
import { useNotificationStore } from '../../store/stores/notificationStore';
import { actionButtonStyles, buttonStyles, floatingPanelStyles, Z_INDEX } from '../../theme';
import { getActiveGpuJob, subscribeActiveGpuJob } from '../../utils/gpuJobLock';
import type { VfsPath } from '../../vfs/types';
import { getPendingVideoDisplayLabels } from './pendingVideoLabels';
import { requestOpenAndStartSfm } from './sfmTrigger';

const EMPTY_PENDING_VIDEOS: readonly PendingVideoEntry[] = [];

export interface UnposedMediaOverlayProps {
  mediaLayer: MediaLayer | null;
  hasSparseScene: boolean;
  hasSplat: boolean;
  embedMode?: boolean;
  sfmRunning?: boolean;
}

export function UnposedMediaOverlay({
  mediaLayer,
  hasSparseScene,
  hasSplat,
  embedMode = false,
  sfmRunning,
}: UnposedMediaOverlayProps) {
  const preview = useSyncExternalStore(subscribeSfmPreview, getSfmPreview);
  const activeGpuJob = useSyncExternalStore(subscribeActiveGpuJob, getActiveGpuJob);
  const isSfmRunning = sfmRunning ?? activeGpuJob === 'sfm';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [extractingPath, setExtractingPath] = useState<VfsPath | null>(null);
  const pendingVideos = mediaLayer?.pendingVideos ?? EMPTY_PENDING_VIDEOS;
  const pendingVideoLabels = useMemo(
    () => getPendingVideoDisplayLabels(pendingVideos),
    [pendingVideos],
  );

  if (embedMode || isSfmRunning || !mediaLayer || hasSparseScene || hasSplat || preview !== null) {
    return null;
  }

  const count = getActiveMediaEntries(mediaLayer).length;
  if (count === 0 && pendingVideos.length === 0) {
    return null;
  }
  const heading = `${count} photo${count === 1 ? '' : 's'} ready`;
  const canReconstruct = count >= 2;
  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu != null;
  const canOneClick = canReconstruct && hasWebGpu;
  const oneClickTooltip = !canReconstruct
    ? 'Add at least 2 photos to reconstruct and train 3DGS'
    : !hasWebGpu
      ? 'WebGPU is unavailable in this browser — use Reconstruct 3D (SfM) instead'
      : 'Run SfM reconstruction and automatically start 3DGS training';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length > 0) {
      void addMediaFilesToCurrentScene(files);
    }
  };

  const handleExtractPendingVideo = async (video: PendingVideoEntry) => {
    const label = pendingVideoLabels.get(video.path) ?? video.name;
    setExtractingPath(video.path);
    try {
      await extractPendingVideoFromCurrentScene(video.path);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      useNotificationStore.getState().addNotification(
        'warning',
        `Failed to open video ${label}: ${message}`,
        6000,
      );
    } finally {
      setExtractingPath((current) => (current === video.path ? null : current));
    }
  };

  return (
    <div
      className="pointer-events-none absolute inset-0 flex items-center justify-center p-4"
      style={{ zIndex: Z_INDEX.controls }}
      data-testid="unposed-media-overlay"
    >
      <div className={`${floatingPanelStyles.dialog} startup-panel pointer-events-auto w-full max-w-md text-left`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="m-0 text-base font-semibold text-ds-primary" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {heading}
            </h2>
            <p className="mt-1 mb-0 text-xs text-ds-secondary">
              In-browser SfM (inspired by WebSfM) &amp; 3D Gaussian Splatting.
            </p>
          </div>
          <button
            type="button"
            data-testid="unposed-add-media-btn"
            onClick={() => fileInputRef.current?.click()}
            className={`${buttonStyles.base} ${buttonStyles.sizes.sm} ${buttonStyles.variants.tertiary} flex-shrink-0 whitespace-nowrap`}
          >
            <PlusIcon className="w-3.5 h-3.5" />
            Add media
          </button>
        </div>

        <div
          className="mt-4 px-3 py-2 rounded-md bg-ds-primary border border-ds flex items-center justify-between gap-1.5 text-xs"
          aria-label="Pose-free reconstruction pipeline"
          data-testid="unposed-pipeline-steps"
        >
          <span className={`flex items-center gap-1.5 min-w-0 ${count > 0 ? 'text-ds-primary font-medium' : 'text-ds-muted'}`}>
            {count > 0 && <CheckIcon className="w-3.5 h-3.5 flex-shrink-0" />}
            <span className="truncate">1. Photos / Video</span>
          </span>
          <span className="text-ds-muted flex-shrink-0" aria-hidden="true">→</span>
          <span className={`truncate ${canReconstruct ? 'text-ds-primary' : 'text-ds-muted'}`}>
            2. SfM Poses
          </span>
          <span className="text-ds-muted flex-shrink-0" aria-hidden="true">→</span>
          <span className={`truncate ${canOneClick ? 'text-ds-primary' : 'text-ds-muted'}`}>
            3. 3DGS Splats
          </span>
        </div>

        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            data-testid="unposed-one-click-3dgs-btn"
            disabled={!canOneClick}
            title={oneClickTooltip}
            onClick={() => requestOpenAndStartSfm({ chainTraining: true })}
            className={`${buttonStyles.base} ${buttonStyles.sizes.md} ${buttonStyles.variants.primary} w-full py-2${!canOneClick ? ` ${buttonStyles.disabled}` : ''}`}
          >
            <PlayIcon className="w-4 h-4" />
            Reconstruct &amp; Train 3DGS
          </button>
          <button
            type="button"
            data-testid="unposed-reconstruct-btn"
            disabled={!canReconstruct}
            onClick={() => requestOpenAndStartSfm()}
            className={`${buttonStyles.base} ${buttonStyles.sizes.md} ${buttonStyles.variants.secondary} w-full${!canReconstruct ? ` ${buttonStyles.disabled}` : ''}`}
          >
            <SfmReconstructIcon className="w-4 h-4" />
            Reconstruct 3D (SfM)
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ADD_MEDIA_ACCEPT}
          className="hidden"
          onChange={handleFileChange}
        />

        {pendingVideos.length > 0 && (
          <div className="mt-4 pt-3 border-t border-ds flex flex-col gap-1.5">
            {pendingVideos.map((video) => {
              const label = pendingVideoLabels.get(video.path) ?? video.name;
              const isExtracting = extractingPath === video.path;
              const disabled = extractingPath !== null;
              return (
                <div key={video.path} className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    data-testid="pending-video-extract-btn"
                    title={video.path}
                    disabled={disabled}
                    onClick={() => void handleExtractPendingVideo(video)}
                    className={`${buttonStyles.base} ${buttonStyles.sizes.sm} ${buttonStyles.variants.tertiary}${disabled ? ` ${buttonStyles.disabled}` : ''} flex-1 min-w-0 truncate`}
                  >
                    {isExtracting && <ReloadIcon className="w-3.5 h-3.5 animate-spin flex-shrink-0" />}
                    <span className="truncate">{isExtracting ? `Opening ${label}…` : `Extract frames from ${label}`}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="pending-video-dismiss-btn"
                    aria-label={`Dismiss ${label}`}
                    title={`Dismiss ${label}`}
                    disabled={isExtracting}
                    onClick={() => dismissPendingVideoFromCurrentScene(video.path)}
                    className={`${actionButtonStyles.iconButton} text-ds-muted hover-ds-text-primary flex-shrink-0${isExtracting ? ` ${buttonStyles.disabled}` : ''}`}
                  >
                    <CloseIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
