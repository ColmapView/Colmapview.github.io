import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VideoExtractModal } from './VideoExtractModal';
import { useNotificationStore } from '../../store/core/notificationStore';
import { assertVfsPath } from '../../vfs/paths';
import type { MediaLayer } from '../../store/core/sceneLayers';
import type { SceneVfs, VfsPath, WritableVfsOverlay } from '../../vfs/types';
import type {
  ExtractedVideoFrame,
  RawVideoExtractOptions,
  RawVideoInfo,
} from '../../dataset/video/rawVideoExtract';
import type { VideoExtractRequest } from '../../dataset/video/videoExtractRequest';

const probeRawVideoMock = vi.fn<(file: File, signal?: AbortSignal) => Promise<RawVideoInfo>>();
const extractRawVideoFramesMock = vi.fn<
  (file: File, options: RawVideoExtractOptions) => Promise<ExtractedVideoFrame[]>
>();

vi.mock('../../dataset/video/rawVideoExtract', () => ({
  probeRawVideo: (file: File, signal?: AbortSignal) => probeRawVideoMock(file, signal),
  extractRawVideoFrames: (file: File, options: RawVideoExtractOptions) =>
    extractRawVideoFramesMock(file, options),
}));

const disposeOverlayMock = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
const mockOverlay: WritableVfsOverlay = {
  id: 'overlay',
  kind: 'overlay',
  readonly: false,
  enumerable: true,
  opfsDirectoryName: null,
  list: vi.fn().mockResolvedValue([]),
  stat: vi.fn().mockResolvedValue(null),
  readFile: vi.fn().mockResolvedValue(null),
  readRange: vi.fn().mockResolvedValue(null),
  openSeekableFile: vi.fn().mockResolvedValue(null),
  write: vi.fn().mockResolvedValue({ path: assertVfsPath('media/video/a.jpg'), size: 1, kind: 'file' }),
  remove: vi.fn().mockResolvedValue(undefined),
  removePrefix: vi.fn().mockResolvedValue(undefined),
  dispose: () => disposeOverlayMock(),
};

vi.mock('../../vfs/opfsOverlayMount', () => ({
  createOpfsOverlayMount: vi.fn(async () => mockOverlay),
}));

const storeState = {
  sceneVfs: null as SceneVfs | null,
  mediaLayer: null as MediaLayer | null,
  installUnposedMediaScene: vi.fn(),
  attachVfsAndMedia: vi.fn(),
  setMediaLayer: vi.fn(),
  setSceneVfs: vi.fn(),
};

vi.mock('../../store/stores/reconstructionStore', () => ({
  useReconstructionStore: {
    getState: () => storeState,
  },
}));

function makeVideoRequest(overrides?: Partial<VideoExtractRequest>): VideoExtractRequest {
  return {
    id: 'req-1',
    file: new File(['video-bytes'], 'clip.mp4', { type: 'video/mp4' }),
    mode: 'new-scene',
    ...overrides,
  };
}

function makeFakeVfs(disposeSpy = vi.fn().mockResolvedValue(undefined)): SceneVfs {
  return {
    overlay: mockOverlay,
    provenance: { kind: 'dropped', sourceName: 'existing' },
    mounts: [],
    ensureWritableOverlay: vi.fn().mockResolvedValue(mockOverlay),
    mountLayer: vi.fn(),
    unmountLayer: vi.fn().mockResolvedValue(undefined),
    allocateUniquePrefix: vi.fn((name: string) => assertVfsPath(name)),
    list: vi.fn().mockResolvedValue([]),
    stat: vi.fn().mockResolvedValue(null),
    readFile: vi.fn().mockResolvedValue(null),
    readRange: vi.fn().mockResolvedValue(null),
    openSeekableFile: vi.fn().mockResolvedValue(null),
    writeOverlay: vi.fn().mockResolvedValue({ path: assertVfsPath('a'), size: 1, kind: 'file' }),
    dispose: disposeSpy,
  };
}

function makeFrame(index: number, videoId = 'vid1'): ExtractedVideoFrame {
  const path = assertVfsPath(`media/video/${videoId}/frame-${String(index).padStart(4, '0')}.jpg`);
  return {
    path,
    timestampSec: index * 0.5,
    width: 1280,
    height: 720,
    sharpness: 100 + index,
  };
}

beforeEach(() => {
  probeRawVideoMock.mockReset();
  extractRawVideoFramesMock.mockReset();
  disposeOverlayMock.mockClear();
  storeState.sceneVfs = null;
  storeState.mediaLayer = null;
  storeState.installUnposedMediaScene.mockReset();
  storeState.attachVfsAndMedia.mockReset();
  storeState.setMediaLayer.mockReset();
  storeState.setSceneVfs.mockReset();
  useNotificationStore.getState().clearAll();
});

afterEach(() => {
  cleanup();
});

describe('VideoExtractModal', () => {
  it('shows metadata loading state then renders video info including rotation warning', async () => {
    let resolveProbe!: (info: RawVideoInfo) => void;
    probeRawVideoMock.mockReturnValueOnce(new Promise((resolve) => { resolveProbe = resolve; }));

    render(<VideoExtractModal request={makeVideoRequest()} onClose={vi.fn()} />);

    expect(screen.getByTestId('video-extract-modal')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Extract video frames' })).toBeInTheDocument();
    expect(screen.getByText('Reading video metadata...')).toBeInTheDocument();

    await waitFor(() => expect(probeRawVideoMock).toHaveBeenCalledOnce());

    await act(async () => {
      resolveProbe({
        durationSec: 65.34,
        width: 1080,
        height: 1920,
        rotation: 90,
        estimatedFps: 29.97,
        codec: 'avc',
      });
    });

    expect(await screen.findByText('01:05.3')).toBeInTheDocument();
    expect(screen.getByText('clip.mp4')).toBeInTheDocument();
    expect(screen.getByText('1080 × 1920')).toBeInTheDocument();
    expect(screen.getByText('30.0 fps')).toBeInTheDocument();
    expect(screen.getByText('avc')).toBeInTheDocument();
    expect(screen.getByText('Rotated 90° — will be baked upright')).toBeInTheDocument();
  });

  it('shows probe error message and Close button when probing fails', async () => {
    probeRawVideoMock.mockRejectedValueOnce(new Error('Unsupported container'));
    const onClose = vi.fn();

    render(<VideoExtractModal request={makeVideoRequest()} onClose={onClose} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Unsupported container');
    expect(screen.queryByTestId('video-extract-submit-btn')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Close'));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('extracts frames in new-scene mode with configured options and notifies user', async () => {
    probeRawVideoMock.mockResolvedValueOnce({
      durationSec: 10,
      width: 1920,
      height: 1080,
      rotation: 0,
      estimatedFps: 30,
      codec: 'avc',
    });
    extractRawVideoFramesMock.mockImplementationOnce(async (_file, options) => {
      options.onProgress?.({ stage: 'extracting', completed: 1, total: 2 });
      options.onProgress?.({ stage: 'writing', completed: 2, total: 2 });
      return [makeFrame(0), makeFrame(1)];
    });

    const onClose = vi.fn();
    render(<VideoExtractModal request={makeVideoRequest({ mode: 'new-scene' })} onClose={onClose} />);

    await screen.findByTestId('video-extract-submit-btn');

    fireEvent.click(screen.getByRole('button', { name: 'FPS' }));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByLabelText('Prefer sharp frames'));
    fireEvent.change(screen.getByLabelText('Max frame size'), { target: { value: '1280' } });
    fireEvent.click(screen.getByTestId('video-extract-submit-btn'));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());

    expect(extractRawVideoFramesMock).toHaveBeenCalledOnce();
    const [, options] = extractRawVideoFramesMock.mock.calls[0];
    expect(options.sampling).toEqual({ mode: 'fps', fps: 2 });
    expect(options.preferSharp).toBe(false);
    expect(options.maxFrameSize).toBe(1280);
    expect(options.overlay).toBe(mockOverlay);

    expect(storeState.installUnposedMediaScene).toHaveBeenCalledOnce();
    const installed = storeState.installUnposedMediaScene.mock.calls[0][0] as {
      sourceType: string;
      sourceName: string;
      mediaLayer: MediaLayer;
    };
    expect(installed.sourceType).toBe('local');
    expect(installed.sourceName).toBe('clip');
    expect(installed.mediaLayer.order).toHaveLength(2);
    const firstEntry = installed.mediaLayer.entries.get(installed.mediaLayer.order[0]);
    expect(firstEntry).toMatchObject({
      sourceKind: 'video-frame',
      registrationStatus: 'unposed',
      orientation: 1,
      width: 1280,
      height: 720,
      videoProvenance: {
        videoName: 'clip.mp4',
        timestampSec: 0,
        sharpness: 100,
      },
    });

    expect(useNotificationStore.getState().notifications).toEqual([
      expect.objectContaining({
        type: 'info',
        message: 'Extracted 2 frames from clip.mp4',
      }),
    ]);
  });

  it('merges frames into existing mediaLayer and removes pendingVideoPath in append-to-scene mode', async () => {
    const existingPhotoPath = assertVfsPath('photos/img0.jpg');
    const pendingVideoPath = assertVfsPath('videos/clip.mp4');
    const otherVideoPath = assertVfsPath('videos/other.mp4');
    const existingVfsDispose = vi.fn().mockResolvedValue(undefined);
    const existingVfs = makeFakeVfs(existingVfsDispose);

    storeState.sceneVfs = existingVfs;
    storeState.mediaLayer = {
      entries: new Map<VfsPath, MediaLayer['entries'] extends ReadonlyMap<VfsPath, infer V> ? V : never>([
        [
          existingPhotoPath,
          {
            path: existingPhotoPath,
            registeredName: existingPhotoPath,
            orientation: 1,
            sourceKind: 'photo',
            registrationStatus: 'unposed',
          },
        ],
      ]),
      order: [existingPhotoPath],
      hasMasks: true,
      pendingVideos: [
        { path: pendingVideoPath, name: 'clip.mp4' },
        { path: otherVideoPath, name: 'other.mp4' },
      ],
    };

    probeRawVideoMock.mockResolvedValueOnce({
      durationSec: 5,
      width: 640,
      height: 480,
      rotation: 0,
      estimatedFps: null,
      codec: null,
    });
    extractRawVideoFramesMock.mockResolvedValueOnce([makeFrame(0, 'appended')]);

    const onClose = vi.fn();
    render(
      <VideoExtractModal
        request={makeVideoRequest({ mode: 'append-to-scene', pendingVideoPath })}
        onClose={onClose}
      />,
    );

    await screen.findByTestId('video-extract-submit-btn');
    fireEvent.click(screen.getByTestId('video-extract-submit-btn'));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());

    expect(storeState.setSceneVfs).not.toHaveBeenCalled();
    expect(storeState.attachVfsAndMedia).toHaveBeenCalledOnce();
    const nextLayer = storeState.attachVfsAndMedia.mock.calls[0][1] as MediaLayer;
    expect(nextLayer.order).toHaveLength(2);
    expect(nextLayer.order[0]).toBe(existingPhotoPath);
    expect(nextLayer.hasMasks).toBe(true);
    expect(nextLayer.pendingVideos).toEqual([{ path: otherVideoPath, name: 'other.mp4' }]);
    expect(existingVfsDispose).not.toHaveBeenCalled();
  });

  it('discards extracted frames and cleans up old overlay when sceneVfs changes mid-extraction in append-to-scene mode', async () => {
    const oldRemovePrefix = vi.fn().mockResolvedValue(undefined);
    const oldOverlay: WritableVfsOverlay = {
      ...mockOverlay,
      id: 'old-overlay',
      removePrefix: oldRemovePrefix,
    };
    const oldVfs: SceneVfs = {
      ...makeFakeVfs(),
      overlay: oldOverlay,
    };
    const newScenePhotoPath = assertVfsPath('photos/new-scene.jpg');
    const newVfs = makeFakeVfs();
    const newSceneMediaLayer: MediaLayer = {
      entries: new Map([
        [
          newScenePhotoPath,
          {
            path: newScenePhotoPath,
            registeredName: newScenePhotoPath,
            orientation: 1,
            sourceKind: 'photo',
            registrationStatus: 'unposed',
          },
        ],
      ]),
      order: [newScenePhotoPath],
      hasMasks: false,
      pendingVideos: [],
    };

    storeState.sceneVfs = oldVfs;
    storeState.mediaLayer = null;

    probeRawVideoMock.mockResolvedValueOnce({
      durationSec: 5,
      width: 640,
      height: 480,
      rotation: 0,
      estimatedFps: 30,
      codec: 'avc',
    });

    let capturedVideoId = '';
    let resolveExtract!: (frames: ExtractedVideoFrame[]) => void;
    extractRawVideoFramesMock.mockImplementationOnce((_file, options) => {
      capturedVideoId = options.videoId;
      return new Promise((resolve) => {
        resolveExtract = resolve;
      });
    });

    const onClose = vi.fn();
    render(
      <VideoExtractModal
        request={makeVideoRequest({ mode: 'append-to-scene' })}
        onClose={onClose}
      />,
    );

    fireEvent.click(await screen.findByTestId('video-extract-submit-btn'));
    await waitFor(() => expect(extractRawVideoFramesMock).toHaveBeenCalledOnce());

    // Simulate active scene replacement while extraction is still running.
    storeState.sceneVfs = newVfs;
    storeState.mediaLayer = newSceneMediaLayer;

    await act(async () => {
      resolveExtract([makeFrame(0, capturedVideoId)]);
    });

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());

    expect(oldRemovePrefix).toHaveBeenCalledOnce();
    expect(oldRemovePrefix).toHaveBeenCalledWith(assertVfsPath(`media/video/${capturedVideoId}`));
    expect(storeState.setMediaLayer).not.toHaveBeenCalled();
    expect(storeState.setSceneVfs).not.toHaveBeenCalled();
    expect(storeState.mediaLayer).toBe(newSceneMediaLayer);
    expect(storeState.mediaLayer?.order).toEqual([newScenePhotoPath]);
  });

  it('aborts extraction on Cancel and waits until abort settles before closing', async () => {
    probeRawVideoMock.mockResolvedValueOnce({
      durationSec: 12,
      width: 1280,
      height: 720,
      rotation: 0,
      estimatedFps: 30,
      codec: 'avc',
    });

    let capturedSignal: AbortSignal | undefined;
    let rejectExtract!: (error: unknown) => void;
    extractRawVideoFramesMock.mockImplementationOnce((_file, options) => {
      capturedSignal = options.signal;
      options.onProgress?.({ stage: 'extracting', completed: 3, total: 10 });
      return new Promise((_resolve, reject) => {
        rejectExtract = reject;
      });
    });

    const onClose = vi.fn();
    render(<VideoExtractModal request={makeVideoRequest()} onClose={onClose} />);

    fireEvent.click(await screen.findByTestId('video-extract-submit-btn'));

    expect(await screen.findByRole('status')).toHaveTextContent('Extracting frames');
    expect(screen.getByRole('progressbar', { name: 'Extracting frames' })).toHaveAttribute('aria-valuenow', '3');
    expect(screen.getByRole('progressbar', { name: 'Extracting frames' })).toHaveAttribute('aria-valuemax', '10');
    expect(screen.getByText('3/10')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(capturedSignal?.aborted).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      rejectExtract(new DOMException('The operation was aborted.', 'AbortError'));
    });

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(disposeOverlayMock).toHaveBeenCalledOnce();
  });

  it('shows error and keeps modal open on non-abort extraction failure', async () => {
    probeRawVideoMock.mockResolvedValueOnce({
      durationSec: 10,
      width: 1280,
      height: 720,
      rotation: 0,
      estimatedFps: 30,
      codec: 'avc',
    });
    extractRawVideoFramesMock.mockRejectedValueOnce(new Error('Decode failed'));

    const onClose = vi.fn();
    render(<VideoExtractModal request={makeVideoRequest()} onClose={onClose} />);

    fireEvent.click(await screen.findByTestId('video-extract-submit-btn'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Decode failed');
    expect(onClose).not.toHaveBeenCalled();
    expect(disposeOverlayMock).toHaveBeenCalledOnce();
    expect(screen.getByTestId('video-extract-submit-btn')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });
});
