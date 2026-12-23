import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSfmPreview, setSfmPreview } from '../../sfm/previewChannel';
import type { MediaEntry, MediaLayer } from '../../store/sceneLayers';
import type { VfsPath } from '../../vfs/types';
import { registerSfmTrigger } from './sfmTrigger';
import { UnposedMediaOverlay } from './UnposedMediaOverlay';

const addMediaFilesToCurrentSceneMock = vi.hoisted(() => vi.fn(async () => undefined));
const dismissPendingVideoFromCurrentSceneMock = vi.hoisted(() => vi.fn());
const extractPendingVideoFromCurrentSceneMock = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('../../dataset/sceneMediaActions', () => ({
  ADD_MEDIA_ACCEPT: 'image/*,video/mp4,video/quicktime,video/webm,.tif,.tiff,.mov,.m4v',
  addMediaFilesToCurrentScene: addMediaFilesToCurrentSceneMock,
  dismissPendingVideoFromCurrentScene: dismissPendingVideoFromCurrentSceneMock,
  extractPendingVideoFromCurrentScene: extractPendingVideoFromCurrentSceneMock,
}));

function asVfsPath(value: string): VfsPath {
  return value as VfsPath;
}

function buildMediaLayer({
  photoCount = 2,
  pendingVideos = [],
  deletedCount = 0,
}: {
  photoCount?: number;
  pendingVideos?: { path: VfsPath; name: string }[];
  deletedCount?: number;
} = {}): MediaLayer {
  const entries = new Map<VfsPath, MediaEntry>();
  const order: VfsPath[] = [];
  for (let i = 0; i < photoCount; i++) {
    const path = asVfsPath(`/images/img_${i}.jpg`);
    order.push(path);
    entries.set(path, {
      path,
      registeredName: `img_${i}.jpg`,
      orientation: 1,
      sourceKind: 'photo',
      registrationStatus: 'unposed',
      deleted: i < deletedCount,
    });
  }
  return {
    entries,
    order,
    hasMasks: false,
    pendingVideos,
  };
}

describe('UnposedMediaOverlay', () => {
  const sfmTriggerMock = vi.fn();
  const originalGpuDescriptor = Object.getOwnPropertyDescriptor(navigator, 'gpu');

  function setWebGpuAvailable(available: boolean) {
    Object.defineProperty(navigator, 'gpu', {
      value: available ? {} : undefined,
      configurable: true,
    });
  }

  beforeEach(() => {
    clearSfmPreview();
    sfmTriggerMock.mockClear();
    addMediaFilesToCurrentSceneMock.mockClear();
    dismissPendingVideoFromCurrentSceneMock.mockClear();
    extractPendingVideoFromCurrentSceneMock.mockClear();
    setWebGpuAvailable(true);
    registerSfmTrigger(sfmTriggerMock);
  });

  afterEach(() => {
    cleanup();
    clearSfmPreview();
    registerSfmTrigger(null);
    if (originalGpuDescriptor) {
      Object.defineProperty(navigator, 'gpu', originalGpuDescriptor);
    } else {
      delete (navigator as { gpu?: unknown }).gpu;
    }
  });

  it('renders nothing when no mediaLayer, sparse scene exists, splat exists, or live SfM preview is active', () => {
    const mediaLayer = buildMediaLayer({ photoCount: 3 });

    const r1 = render(<UnposedMediaOverlay mediaLayer={null} hasSparseScene={false} hasSplat={false} />);
    expect(r1.queryByTestId('unposed-media-overlay')).toBeNull();
    r1.unmount();

    const r2 = render(<UnposedMediaOverlay mediaLayer={mediaLayer} hasSparseScene={true} hasSplat={false} />);
    expect(r2.queryByTestId('unposed-media-overlay')).toBeNull();
    r2.unmount();

    const r3 = render(<UnposedMediaOverlay mediaLayer={mediaLayer} hasSparseScene={false} hasSplat={true} />);
    expect(r3.queryByTestId('unposed-media-overlay')).toBeNull();
    r3.unmount();

    const controller = new AbortController();
    setSfmPreview({
      signal: controller.signal,
      cameras: [],
      positions: new Float32Array(0),
      colors: null,
      cameraCount: 0,
      pointCount: 0,
    });
    const r4 = render(<UnposedMediaOverlay mediaLayer={mediaLayer} hasSparseScene={false} hasSplat={false} />);
    expect(r4.queryByTestId('unposed-media-overlay')).toBeNull();
  });

  it('renders nothing when mediaLayer has 0 active photos and 0 pending videos', () => {
    const emptyLayer = buildMediaLayer({ photoCount: 0, pendingVideos: [] });
    const r1 = render(<UnposedMediaOverlay mediaLayer={emptyLayer} hasSparseScene={false} hasSplat={false} />);
    expect(r1.queryByTestId('unposed-media-overlay')).toBeNull();
    r1.unmount();

    const allDeletedLayer = buildMediaLayer({ photoCount: 2, deletedCount: 2, pendingVideos: [] });
    const r2 = render(<UnposedMediaOverlay mediaLayer={allDeletedLayer} hasSparseScene={false} hasSplat={false} />);
    expect(r2.queryByTestId('unposed-media-overlay')).toBeNull();
  });

  it('still renders when mediaLayer has 0 photos and 1 pending video', () => {
    const videoPath = asVfsPath('/videos/clip.mp4');
    render(
      <UnposedMediaOverlay
        mediaLayer={buildMediaLayer({
          photoCount: 0,
          pendingVideos: [{ path: videoPath, name: 'clip.mp4' }],
        })}
        hasSparseScene={false}
        hasSplat={false}
      />,
    );

    expect(screen.getByTestId('unposed-media-overlay')).toBeTruthy();
    expect(screen.getByText('0 photos ready')).toBeTruthy();
    const reconstructBtn = screen.getByTestId('unposed-reconstruct-btn') as HTMLButtonElement;
    expect(reconstructBtn.disabled).toBe(true);
    expect(screen.getByTestId('pending-video-extract-btn').textContent).toBe('Extract frames from clip.mp4');
  });

  it('shows singular photo count and disables Reconstruct button when fewer than 2 active photos exist', () => {
    render(
      <UnposedMediaOverlay
        mediaLayer={buildMediaLayer({ photoCount: 2, deletedCount: 1 })}
        hasSparseScene={false}
        hasSplat={false}
      />,
    );

    expect(screen.getByText('1 photo ready')).toBeTruthy();
    const reconstructBtn = screen.getByTestId('unposed-reconstruct-btn') as HTMLButtonElement;
    expect(reconstructBtn.disabled).toBe(true);
    fireEvent.click(reconstructBtn);
    expect(sfmTriggerMock).not.toHaveBeenCalled();
  });

  it('calls requestOpenAndStartSfm when reconstructing 2+ photos', () => {
    render(
      <UnposedMediaOverlay
        mediaLayer={buildMediaLayer({ photoCount: 4 })}
        hasSparseScene={false}
        hasSplat={false}
      />,
    );

    expect(screen.getByText('4 photos ready')).toBeTruthy();
    expect(screen.getByTestId('unposed-pipeline-steps')).toHaveTextContent('1. Photos / Video');
    expect(screen.getByTestId('unposed-pipeline-steps')).toHaveTextContent('2. SfM Poses');
    expect(screen.getByTestId('unposed-pipeline-steps')).toHaveTextContent('3. 3DGS Splats');
    const reconstructBtn = screen.getByTestId('unposed-reconstruct-btn') as HTMLButtonElement;
    expect(reconstructBtn.textContent).toBe('Reconstruct 3D (SfM)');
    expect(reconstructBtn.disabled).toBe(false);
    fireEvent.click(reconstructBtn);
    expect(sfmTriggerMock).toHaveBeenCalledTimes(1);
    expect(sfmTriggerMock).toHaveBeenCalledWith(undefined);
  });

  it('triggers chained SfM + 3DGS training when clicking Reconstruct & Train 3DGS with WebGPU', () => {
    render(
      <UnposedMediaOverlay
        mediaLayer={buildMediaLayer({ photoCount: 3 })}
        hasSparseScene={false}
        hasSplat={false}
      />,
    );

    const oneClickBtn = screen.getByTestId('unposed-one-click-3dgs-btn') as HTMLButtonElement;
    expect(oneClickBtn.disabled).toBe(false);
    fireEvent.click(oneClickBtn);
    expect(sfmTriggerMock).toHaveBeenCalledTimes(1);
    expect(sfmTriggerMock).toHaveBeenCalledWith({ chainTraining: true });
  });

  it('disables Reconstruct & Train 3DGS with a clear tooltip when WebGPU is unavailable', () => {
    setWebGpuAvailable(false);
    render(
      <UnposedMediaOverlay
        mediaLayer={buildMediaLayer({ photoCount: 3 })}
        hasSparseScene={false}
        hasSplat={false}
      />,
    );

    const oneClickBtn = screen.getByTestId('unposed-one-click-3dgs-btn') as HTMLButtonElement;
    expect(oneClickBtn.disabled).toBe(true);
    expect(oneClickBtn.title).toContain('WebGPU is unavailable');
    fireEvent.click(oneClickBtn);
    expect(sfmTriggerMock).not.toHaveBeenCalled();

    const reconstructBtn = screen.getByTestId('unposed-reconstruct-btn') as HTMLButtonElement;
    expect(reconstructBtn.disabled).toBe(false);
  });

  it('routes added media files and clears the input value', () => {
    const { container } = render(
      <UnposedMediaOverlay
        mediaLayer={buildMediaLayer({ photoCount: 2 })}
        hasSparseScene={false}
        hasSplat={false}
      />,
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByTestId('unposed-add-media-btn'));
    expect(clickSpy).toHaveBeenCalledTimes(1);

    const file = new File(['img'], 'extra.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(addMediaFilesToCurrentSceneMock).toHaveBeenCalledWith([file]);
    expect(input.value).toBe('');
  });

  it('renders pending video extraction chips with path disambiguation and dismiss actions', async () => {
    const videoPathA = asVfsPath('/a/clip.mp4');
    const videoPathB = asVfsPath('/b/clip.mp4');
    render(
      <UnposedMediaOverlay
        mediaLayer={buildMediaLayer({
          photoCount: 2,
          pendingVideos: [
            { path: videoPathA, name: 'clip.mp4' },
            { path: videoPathB, name: 'clip.mp4' },
          ],
        })}
        hasSparseScene={false}
        hasSplat={false}
      />,
    );

    const chips = screen.getAllByTestId('pending-video-extract-btn');
    expect(chips[0].textContent).toBe('Extract frames from /a/clip.mp4');
    expect(chips[1].textContent).toBe('Extract frames from /b/clip.mp4');
    await act(async () => {
      fireEvent.click(chips[0]);
    });
    expect(extractPendingVideoFromCurrentSceneMock).toHaveBeenCalledWith(videoPathA);

    const dismissButtons = screen.getAllByTestId('pending-video-dismiss-btn');
    fireEvent.click(dismissButtons[1]);
    expect(dismissPendingVideoFromCurrentSceneMock).toHaveBeenCalledWith(videoPathB);
  });

  it('renders nothing in embed mode or while SfM is running', () => {
    const mediaLayer = buildMediaLayer({ photoCount: 3 });

    const r1 = render(
      <UnposedMediaOverlay mediaLayer={mediaLayer} hasSparseScene={false} hasSplat={false} embedMode={true} />,
    );
    expect(r1.queryByTestId('unposed-media-overlay')).toBeNull();
    r1.unmount();

    const r2 = render(
      <UnposedMediaOverlay mediaLayer={mediaLayer} hasSparseScene={false} hasSplat={false} sfmRunning={true} />,
    );
    expect(r2.queryByTestId('unposed-media-overlay')).toBeNull();
  });
});
