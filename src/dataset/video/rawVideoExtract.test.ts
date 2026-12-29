import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockInputDispose = vi.fn();
const mockGetPrimaryVideoTrack = vi.fn();
const mockInputCtor = vi.fn();
const mockCanvases = vi.fn();
const mockCanvasesAtTimestamps = vi.fn();
const mockLaplacianVariance = vi.fn((luma: Float32Array) => luma[0] ?? 0);

vi.mock('mediabunny', () => ({
  MP4: { name: 'MP4' },
  QTFF: { name: 'QTFF' },
  WEBM: { name: 'WEBM' },
  BlobSource: class MockBlobSource {
    readonly blob: Blob;
    constructor(blob: Blob) {
      this.blob = blob;
    }
  },
  Input: class MockInput {
    constructor(opts: unknown) {
      mockInputCtor(opts);
    }
    getPrimaryVideoTrack() {
      return mockGetPrimaryVideoTrack();
    }
    dispose() {
      mockInputDispose();
    }
  },
  CanvasSink: class MockCanvasSink {
    readonly track: unknown;
    readonly options: unknown;
    constructor(track: unknown, options: unknown) {
      this.track = track;
      this.options = options;
    }
    canvases() {
      return mockCanvases(this.track, this.options);
    }
    canvasesAtTimestamps(timestamps: Iterable<number>) {
      return mockCanvasesAtTimestamps(timestamps, this.track, this.options);
    }
  },
}));

vi.mock('websfm-core/video-frames', () => ({
  fitSize: (w: number, h: number, maxDim: number) => {
    const s = Math.min(1, maxDim / Math.max(w, h));
    return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
  },
  laplacianVariance: (luma: Float32Array) => mockLaplacianVariance(luma),
}));

import {
  RAW_VIDEO_MAX_FRAMES,
  SlidingBucketSelector,
  extractRawVideoFrames,
  findBucketIndex,
  isRawVideoPath,
  planVideoBuckets,
  probeRawVideo,
} from './rawVideoExtract';
import type { VfsPath, WritableVfsOverlay } from '../../vfs/types';

function makeFakeOverlay() {
  const writes: Array<{ path: VfsPath; file: Blob }> = [];
  const removedPrefixes: VfsPath[] = [];
  const overlay: WritableVfsOverlay = {
    id: 'test-overlay',
    kind: 'overlay',
    readonly: false,
    enumerable: true,
    opfsDirectoryName: null,
    list: async () => [],
    stat: async () => null,
    readFile: async () => null,
    readRange: async () => null,
    openSeekableFile: async () => null,
    dispose: async () => {},
    write: async (path, data) => {
      const blob = data instanceof Blob ? data : new Blob();
      writes.push({ path, file: blob });
      return { path, size: blob.size, kind: 'file' };
    },
    remove: async () => {},
    removePrefix: async (prefix) => {
      removedPrefixes.push(prefix);
    },
  };
  return { overlay, writes, removedPrefixes };
}

function makeFakeCanvas(width: number, height: number, sharpnessByte: number) {
  return {
    width,
    height,
    sharpnessByte,
    convertToBlob: vi.fn(async () => new Blob([new Uint8Array([sharpnessByte])], { type: 'image/jpeg' })),
    getContext: () => ({
      drawImage: (src: { sharpnessByte?: number }) => {
        lastDrawnByte = src.sharpnessByte ?? 0;
      },
      getImageData: () => ({
        data: new Uint8ClampedArray([lastDrawnByte, 0, 0, 255]),
      }),
    }),
  } as unknown as OffscreenCanvas;
}

let lastDrawnByte = 0;

describe('isRawVideoPath', () => {
  it('matches supported container extensions case-insensitively', () => {
    expect(isRawVideoPath('clip.mp4')).toBe(true);
    expect(isRawVideoPath('dir/CLIP.MP4')).toBe(true);
    expect(isRawVideoPath('phone.m4v')).toBe(true);
    expect(isRawVideoPath('iphone.mov')).toBe(true);
    expect(isRawVideoPath('iphone.MOV')).toBe(true);
    expect(isRawVideoPath('capture.webm')).toBe(true);
  });

  it('rejects non-matching extensions', () => {
    expect(isRawVideoPath('image.jpg')).toBe(false);
    expect(isRawVideoPath('clip.mkv')).toBe(false);
    expect(isRawVideoPath('clip.avi')).toBe(false);
    expect(isRawVideoPath('clip.mp4.txt')).toBe(false);
    expect(isRawVideoPath('')).toBe(false);
  });
});

describe('planVideoBuckets', () => {
  it('divides [0, duration] into contiguous buckets in count mode', () => {
    const buckets = planVideoBuckets(10, { mode: 'count', count: 4 });
    expect(buckets).toEqual([
      { index: 0, startSec: 0, endSec: 2.5 },
      { index: 1, startSec: 2.5, endSec: 5 },
      { index: 2, startSec: 5, endSec: 7.5 },
      { index: 3, startSec: 7.5, endSec: 10 },
    ]);
  });

  it('plans contiguous buckets in fps mode without floating-point overshoot', () => {
    const buckets = planVideoBuckets(3.0, { mode: 'fps', fps: 1 });
    expect(buckets).toHaveLength(3);
    expect(buckets[0].startSec).toBe(0);
    expect(buckets[2].endSec).toBe(3.0);
    expect(buckets[0].endSec).toBe(buckets[1].startSec);
    expect(buckets[1].endSec).toBe(buckets[2].startSec);

    const shortClip = planVideoBuckets(0.2, { mode: 'fps', fps: 1 });
    expect(shortClip).toEqual([{ index: 0, startSec: 0, endSec: 0.2 }]);
  });

  it('caps bucket count at maxFrames', () => {
    const defaultCapped = planVideoBuckets(1000, { mode: 'fps', fps: 2 });
    expect(defaultCapped).toHaveLength(RAW_VIDEO_MAX_FRAMES);

    const customCapped = planVideoBuckets(10, { mode: 'count', count: 50 }, 5);
    expect(customCapped).toHaveLength(5);
    expect(customCapped[0].startSec).toBe(0);
    expect(customCapped[4].endSec).toBe(10);
  });

  it('returns [] for invalid inputs', () => {
    expect(planVideoBuckets(0, { mode: 'count', count: 5 })).toEqual([]);
    expect(planVideoBuckets(-3, { mode: 'count', count: 5 })).toEqual([]);
    expect(planVideoBuckets(Number.NaN, { mode: 'fps', fps: 1 })).toEqual([]);
    expect(planVideoBuckets(10, { mode: 'count', count: 0 })).toEqual([]);
    expect(planVideoBuckets(10, { mode: 'fps', fps: -1 })).toEqual([]);
    expect(planVideoBuckets(10, { mode: 'count', count: 5 }, 0)).toEqual([]);
  });
});

describe('findBucketIndex', () => {
  const buckets = planVideoBuckets(10, { mode: 'count', count: 4 });

  it('places timestamps into contiguous half-open buckets with closed end', () => {
    expect(findBucketIndex(0, buckets)).toBe(0);
    expect(findBucketIndex(2.499, buckets)).toBe(0);
    expect(findBucketIndex(2.5, buckets)).toBe(1);
    expect(findBucketIndex(7.5, buckets)).toBe(3);
    expect(findBucketIndex(10, buckets)).toBe(3);
  });

  it('returns -1 for out-of-range or empty inputs', () => {
    expect(findBucketIndex(-0.5, buckets)).toBe(-1);
    expect(findBucketIndex(10.5, buckets)).toBe(-1);
    expect(findBucketIndex(Number.NaN, buckets)).toBe(-1);
    expect(findBucketIndex(1, [])).toBe(-1);
  });
});

describe('SlidingBucketSelector', () => {
  const buckets = planVideoBuckets(9, { mode: 'count', count: 3 });

  it('keeps at most 1 active candidate and selects the sharpest frame per bucket', () => {
    const released: string[] = [];
    const selector = new SlidingBucketSelector<string>(buckets, {
      preferSharp: true,
      release: (p) => released.push(p),
    });

    expect(selector.activeCount).toBe(0);
    expect(selector.push({ timestampSec: 0.5, sharpness: 10, payload: 'b0-soft' })).toBeNull();
    expect(selector.activeCount).toBe(1);

    // Sharper frame replaces previous winner and releases loser immediately
    expect(selector.push({ timestampSec: 1.0, sharpness: 50, payload: 'b0-sharp' })).toBeNull();
    expect(released).toEqual(['b0-soft']);
    expect(selector.activeCount).toBe(1);

    // Softer frame is released immediately
    expect(selector.push({ timestampSec: 2.0, sharpness: 20, payload: 'b0-mid' })).toBeNull();
    expect(released).toEqual(['b0-soft', 'b0-mid']);

    // Crossing into bucket 1 emits bucket 0 winner
    const w0 = selector.push({ timestampSec: 3.2, sharpness: 5, payload: 'b1-a' });
    expect(w0).toEqual({ bucketIndex: 0, timestampSec: 1.0, sharpness: 50, payload: 'b0-sharp' });
    expect(selector.activeCount).toBe(1);

    // Skipping bucket 1 straight to bucket 2 emits bucket 1 winner
    const w1 = selector.push({ timestampSec: 7.0, sharpness: 30, payload: 'b2-a' });
    expect(w1).toEqual({ bucketIndex: 1, timestampSec: 3.2, sharpness: 5, payload: 'b1-a' });

    // Out-of-order frame from already-closed bucket is released and ignored
    expect(selector.push({ timestampSec: 4.0, sharpness: 999, payload: 'late' })).toBeNull();
    expect(released).toEqual(['b0-soft', 'b0-mid', 'late']);

    // Flush returns last bucket winner and clears buffer
    expect(selector.flush()).toEqual({ bucketIndex: 2, timestampSec: 7.0, sharpness: 30, payload: 'b2-a' });
    expect(selector.activeCount).toBe(0);
    expect(selector.flush()).toBeNull();
  });

  it('keeps the first frame per bucket when preferSharp is false', () => {
    const released: string[] = [];
    const selector = new SlidingBucketSelector<string>(buckets, {
      preferSharp: false,
      release: (p) => released.push(p),
    });

    expect(selector.push({ timestampSec: 0.2, payload: 'first' })).toBeNull();
    expect(selector.push({ timestampSec: 1.2, payload: 'second' })).toBeNull();
    expect(released).toEqual(['second']);

    const w0 = selector.push({ timestampSec: 3.5, payload: 'b1-first' });
    expect(w0?.payload).toBe('first');
    selector.discard();
    expect(released).toEqual(['second', 'b1-first']);
    expect(selector.activeCount).toBe(0);
  });

  it('prefers well-spaced sharp frames over boundary-adjacent frames when minGapSec is set', () => {
    const released: string[] = [];
    const selector = new SlidingBucketSelector<string>(buckets, {
      preferSharp: true,
      minGapSec: 1.0,
      release: (p) => released.push(p),
    });

    // Bucket 0 [0, 3): emit frame near end at t = 2.9.
    expect(selector.push({ timestampSec: 2.9, sharpness: 100, payload: 'b0-end' })).toBeNull();
    // Bucket 1 [3, 6): first frame at t = 3.1 (gap 0.2s < 1.0s) is sharper,
    // second frame at t = 4.2 (gap 1.3s >= 1.0s) is slightly softer -> spaced wins!
    const w0 = selector.push({ timestampSec: 3.1, sharpness: 90, payload: 'b1-close' });
    expect(w0?.payload).toBe('b0-end');
    expect(selector.push({ timestampSec: 4.2, sharpness: 50, payload: 'b1-spaced' })).toBeNull();
    expect(released).toContain('b1-close');

    // Bucket 2 [6, 9]: only unspaced frames exist inside minGapSec -> still emits one!
    const w1 = selector.push({ timestampSec: 4.8, sharpness: 40, payload: 'b1-spaced-softer' });
    expect(w1).toBeNull();
    expect(released).toContain('b1-spaced-softer');
    const w1Done = selector.push({ timestampSec: 6.1, sharpness: 10, payload: 'b2-only' });
    expect(w1Done?.payload).toBe('b1-spaced');
    expect(selector.flush()?.payload).toBe('b2-only');
  });
});

describe('probeRawVideo and extractRawVideoFrames', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastDrawnByte = 0;
  });

  it('probes video info including QTFF support and tolerates packet stats failure', async () => {
    mockGetPrimaryVideoTrack.mockResolvedValue({
      getDisplayWidth: async () => 1080,
      getDisplayHeight: async () => 1920,
      getRotation: async () => 90,
      getCodec: async () => 'avc',
      computeDuration: async () => 12.5,
      canDecode: async () => true,
      computePacketStats: async () => {
        throw new Error('stats unavailable');
      },
    });

    const info = await probeRawVideo(new File([new Uint8Array([1])], 'iphone.mov'));
    expect(mockInputCtor).toHaveBeenCalledWith(
      expect.objectContaining({
        formats: [{ name: 'MP4' }, { name: 'QTFF' }, { name: 'WEBM' }],
      }),
    );
    expect(info).toEqual({
      durationSec: 12.5,
      width: 1080,
      height: 1920,
      rotation: 90,
      estimatedFps: null,
      codec: 'avc',
    });
    expect(mockInputDispose).toHaveBeenCalledTimes(1);
  });

  it('rejects undecodable video codecs in probeRawVideo', async () => {
    mockGetPrimaryVideoTrack.mockResolvedValue({
      getDisplayWidth: async () => 1920,
      getDisplayHeight: async () => 1080,
      getRotation: async () => 0,
      getCodec: async () => 'hevc',
      computeDuration: async () => 5,
      canDecode: async () => false,
    });

    await expect(probeRawVideo(new File([new Uint8Array([1])], 'hevc.mov'))).rejects.toThrow(/hevc/i);
    expect(mockInputDispose).toHaveBeenCalledTimes(1);
  });

  it('extracts sharpest frames per bucket using reused luma buffer and willReadFrequently context', async () => {
    const origOffscreen = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
    const getContextCalls: unknown[] = [];
    (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class FakeOffscreen {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext(_type: string, options?: unknown) {
        getContextCalls.push(options);
        return {
          drawImage: (src: { sharpnessByte?: number }) => {
            lastDrawnByte = src.sharpnessByte ?? 0;
          },
          getImageData: () => ({
            data: new Uint8ClampedArray([lastDrawnByte, 0, 0, 255]),
          }),
        };
      }
    };

    try {
      const f0 = makeFakeCanvas(640, 480, 15);
      const f1 = makeFakeCanvas(640, 480, 88);
      const f2 = makeFakeCanvas(640, 480, 42);

      mockGetPrimaryVideoTrack.mockResolvedValue({
        getDisplayWidth: async () => 640,
        getDisplayHeight: async () => 480,
        computeDuration: async () => 4,
        getCodec: async () => 'avc',
        canDecode: async () => true,
      });

      mockCanvases.mockImplementation(async function* () {
        yield { canvas: f0, timestamp: 0.2, duration: 0.5 };
        yield { canvas: f1, timestamp: 1.1, duration: 0.5 };
        yield { canvas: f2, timestamp: 2.5, duration: 0.5 };
      });

      const { overlay, writes, removedPrefixes } = makeFakeOverlay();
      const progress: Array<{ stage: string; completed: number; total: number }> = [];
      const result = await extractRawVideoFrames(
        new File([new Uint8Array([1])], 'walk.mp4', { type: 'video/mp4' }),
        {
          overlay,
          videoId: 'vid-1',
          sampling: { mode: 'count', count: 2 },
          preferSharp: true,
          onProgress: (p) => progress.push(p),
        },
      );

      expect(removedPrefixes).toHaveLength(0);
      expect(getContextCalls).toEqual([{ willReadFrequently: true }]);
      expect(mockLaplacianVariance).toHaveBeenCalledTimes(3);
      expect(mockLaplacianVariance.mock.calls[0][0]).toBeInstanceOf(Float32Array);
      expect(mockLaplacianVariance.mock.calls[1][0]).toBe(mockLaplacianVariance.mock.calls[0][0]);
      expect(mockLaplacianVariance.mock.calls[2][0]).toBe(mockLaplacianVariance.mock.calls[0][0]);
      expect(result).toHaveLength(2);
      expect('file' in result[0]).toBe(false);
      expect(result[0].path).toBe('media/video/vid-1/frame-0000.jpg');
      expect(result[0].timestampSec).toBe(1.1);
      expect(result[0].sharpness).toBeCloseTo((88 * 0.299) / 255);
      expect(result[0].width).toBe(640);
      expect(result[0].height).toBe(480);
      expect(result[1].path).toBe('media/video/vid-1/frame-0001.jpg');
      expect(result[1].timestampSec).toBe(2.5);
      expect(result[1].sharpness).toBeCloseTo((42 * 0.299) / 255);
      expect(writes.map((w) => w.path)).toEqual([
        'media/video/vid-1/frame-0000.jpg',
        'media/video/vid-1/frame-0001.jpg',
      ]);
      // All decoded canvases released immediately after discard/write
      expect(f0.width).toBe(0);
      expect(f1.width).toBe(0);
      expect(f2.width).toBe(0);
      expect(progress[0]).toEqual({ stage: 'probing', completed: 0, total: 0 });
      expect(progress[1]).toEqual({ stage: 'extracting', completed: 0, total: 2 });
      expect(progress[progress.length - 1]).toEqual({ stage: 'writing', completed: 2, total: 2 });
    } finally {
      (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = origOffscreen;
    }
  });

  it('uses canvasesAtTimestamps(bucketCenters) and skips nulls when preferSharp is false', async () => {
    const f0 = makeFakeCanvas(320, 240, 20);
    const f1 = makeFakeCanvas(320, 240, 30);

    mockGetPrimaryVideoTrack.mockResolvedValue({
      getDisplayWidth: async () => 320,
      getDisplayHeight: async () => 240,
      computeDuration: async () => 6,
      getCodec: async () => 'avc',
      canDecode: async () => true,
    });

    mockCanvasesAtTimestamps.mockImplementation(async function* () {
      yield { canvas: f0, timestamp: 1.0, duration: 0.5 };
      yield null;
      yield { canvas: f1, timestamp: 5.0, duration: 0.5 };
    });

    const { overlay, writes } = makeFakeOverlay();
    const result = await extractRawVideoFrames(new File([new Uint8Array([1])], 'seek.mp4'), {
      overlay,
      videoId: 'vid-seek',
      sampling: { mode: 'count', count: 3 },
      preferSharp: false,
    });

    expect(mockCanvases).not.toHaveBeenCalled();
    expect(mockCanvasesAtTimestamps).toHaveBeenCalledOnce();
    expect(Array.from(mockCanvasesAtTimestamps.mock.calls[0][0] as Iterable<number>)).toEqual([1, 3, 5]);
    expect(result).toHaveLength(2);
    expect(writes.map((w) => w.path)).toEqual([
      'media/video/vid-seek/frame-0000.jpg',
      'media/video/vid-seek/frame-0002.jpg',
    ]);
    expect(f0.width).toBe(0);
    expect(f1.width).toBe(0);
  });

  it('removes partial overlay prefix and releases candidate canvas on abort', async () => {
    const controller = new AbortController();
    const f0 = makeFakeCanvas(320, 240, 20);
    const f1 = makeFakeCanvas(320, 240, 30);

    mockGetPrimaryVideoTrack.mockResolvedValue({
      getDisplayWidth: async () => 320,
      getDisplayHeight: async () => 240,
      computeDuration: async () => 4,
      getCodec: async () => 'avc',
      canDecode: async () => true,
    });

    mockCanvasesAtTimestamps.mockImplementation(async function* () {
      yield { canvas: f0, timestamp: 0.2, duration: 0.5 };
      controller.abort();
      yield { canvas: f1, timestamp: 2.5, duration: 0.5 };
    });

    const { overlay, removedPrefixes } = makeFakeOverlay();
    await expect(
      extractRawVideoFrames(new File([new Uint8Array([1])], 'abort.mp4'), {
        overlay,
        videoId: 'vid-abort',
        sampling: { mode: 'count', count: 2 },
        preferSharp: false,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(removedPrefixes).toEqual(['media/video/vid-abort']);
    expect(f0.width).toBe(0);
    expect(f1.width).toBe(0);
    expect(mockInputDispose).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid videoId before touching mediabunny', async () => {
    const { overlay } = makeFakeOverlay();
    await expect(
      extractRawVideoFrames(new File([new Uint8Array([1])], 'bad.mp4'), {
        overlay,
        videoId: '../escape',
        sampling: { mode: 'count', count: 2 },
        preferSharp: false,
      }),
    ).rejects.toThrow(/video extraction id/i);
    expect(mockInputCtor).not.toHaveBeenCalled();
  });
});
