import { BlobSource, CanvasSink, Input, MP4, QTFF, WEBM } from 'mediabunny';
import {
  createCanvas2D,
  encodeCanvasToBlob,
  releaseCanvas2D,
  type Canvas2DLike,
} from '../../utils/canvas2d';
import { throwIfAborted } from '../../vfs/opfsIo';
import { assertVfsPath } from '../../vfs/paths';
import type { VfsPath, WritableVfsOverlay } from '../../vfs/types';

export const RAW_VIDEO_MAX_FRAMES = 500;

const RAW_VIDEO_PATH_RE = /\.(mp4|m4v|mov|webm)$/i;
const SHARP_SCORE_MAX_DIM = 512;
const DEFAULT_JPEG_QUALITY = 0.92;
const FPS_PROBE_PACKET_LIMIT = 120;
const EPSILON = 1e-9;

export function isRawVideoPath(path: string): boolean {
  return RAW_VIDEO_PATH_RE.test(path);
}

export interface RawVideoInfo {
  readonly durationSec: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly estimatedFps: number | null;
  readonly codec: string | null;
}

export interface VideoBucket {
  readonly index: number;
  readonly startSec: number;
  readonly endSec: number;
}

export type VideoSamplingPlan =
  | { readonly mode: 'count'; readonly count: number }
  | { readonly mode: 'fps'; readonly fps: number };

export interface RawVideoExtractProgress {
  readonly stage: 'probing' | 'extracting' | 'writing';
  readonly completed: number;
  readonly total: number;
}

export interface RawVideoExtractOptions {
  readonly overlay: WritableVfsOverlay;
  readonly videoId: string;
  readonly sampling: VideoSamplingPlan;
  readonly preferSharp: boolean;
  readonly maxFrameSize?: number;
  readonly jpegQuality?: number;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: RawVideoExtractProgress) => void;
}

export interface ExtractedVideoFrame {
  readonly path: VfsPath;
  readonly timestampSec: number;
  readonly width: number;
  readonly height: number;
  readonly sharpness?: number;
}

export interface SlidingBucketCandidate<T> {
  readonly bucketIndex: number;
  readonly timestampSec: number;
  readonly sharpness?: number;
  readonly payload: T;
}

/**
 * Pure function dividing `[0, durationSec]` into contiguous time buckets,
 * capped at `maxFrames` (defaults to `RAW_VIDEO_MAX_FRAMES`).
 */
export function planVideoBuckets(
  durationSec: number,
  plan: VideoSamplingPlan,
  maxFrames = RAW_VIDEO_MAX_FRAMES,
): VideoBucket[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return [];
  const cap = Math.floor(maxFrames);
  if (!Number.isFinite(cap) || cap <= 0) return [];

  let requested: number;
  if (plan.mode === 'count') {
    if (!Number.isFinite(plan.count) || plan.count <= 0) return [];
    requested = Math.max(1, Math.floor(plan.count));
  } else {
    if (!Number.isFinite(plan.fps) || plan.fps <= 0) return [];
    requested = Math.max(1, Math.ceil(durationSec * plan.fps - EPSILON));
  }

  const bucketCount = Math.min(cap, requested);
  const buckets: VideoBucket[] = [];
  for (let i = 0; i < bucketCount; i++) {
    const startSec = i === 0 ? 0 : (durationSec * i) / bucketCount;
    const endSec = i === bucketCount - 1 ? durationSec : (durationSec * (i + 1)) / bucketCount;
    buckets.push({ index: i, startSec, endSec });
  }
  return buckets;
}

/**
 * Returns the index of the bucket containing `timestampSec`, or `-1` if outside
 * `[buckets[0].startSec, buckets[last].endSec]`. The final bucket is closed at `endSec`.
 */
export function findBucketIndex(timestampSec: number, buckets: readonly VideoBucket[]): number {
  if (buckets.length === 0 || !Number.isFinite(timestampSec)) return -1;
  if (timestampSec < buckets[0].startSec - EPSILON) return -1;
  const last = buckets[buckets.length - 1];
  if (timestampSec > last.endSec + EPSILON) return -1;
  if (timestampSec >= last.startSec) return last.index;

  let lo = 0;
  let hi = buckets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const bucket = buckets[mid];
    if (timestampSec < bucket.startSec) {
      hi = mid - 1;
    } else if (timestampSec >= bucket.endSec) {
      lo = mid + 1;
    } else {
      return bucket.index;
    }
  }
  return timestampSec <= buckets[0].startSec ? buckets[0].index : -1;
}

/**
 * Sliding-window bucket selector holding at most ONE active candidate frame in memory.
 * When time advances into a later bucket, the previous bucket's winning candidate is
 * returned for immediate encoding, writing, and release.
 */
export class SlidingBucketSelector<T> {
  private active: SlidingBucketCandidate<T> | null = null;
  private lastBucketIndex = -1;
  private lastEmittedTimestampSec = Number.NEGATIVE_INFINITY;
  private readonly buckets: readonly VideoBucket[];
  private readonly preferSharp: boolean;
  private readonly minGapSec: number;
  private readonly release?: (payload: T) => void;

  constructor(
    buckets: readonly VideoBucket[],
    options: {
      readonly preferSharp: boolean;
      readonly minGapSec?: number;
      readonly release?: (payload: T) => void;
    },
  ) {
    this.buckets = buckets;
    this.preferSharp = options.preferSharp;
    this.minGapSec = options.minGapSec && options.minGapSec > 0 ? options.minGapSec : 0;
    this.release = options.release;
  }

  get activeCount(): number {
    return this.active === null ? 0 : 1;
  }

  push(candidate: {
    readonly timestampSec: number;
    readonly sharpness?: number;
    readonly payload: T;
  }): SlidingBucketCandidate<T> | null {
    const bucketIndex = findBucketIndex(candidate.timestampSec, this.buckets);
    if (bucketIndex < 0 || bucketIndex < this.lastBucketIndex) {
      this.release?.(candidate.payload);
      return null;
    }

    if (this.active === null) {
      this.active = {
        bucketIndex,
        timestampSec: candidate.timestampSec,
        sharpness: candidate.sharpness,
        payload: candidate.payload,
      };
      this.lastBucketIndex = bucketIndex;
      return null;
    }

    if (bucketIndex === this.active.bucketIndex) {
      if (this.preferSharp) {
        const nextScore = candidate.sharpness ?? Number.NEGATIVE_INFINITY;
        const prevScore = this.active.sharpness ?? Number.NEGATIVE_INFINITY;
        let shouldReplace = nextScore > prevScore;
        if (this.minGapSec > 0 && Number.isFinite(this.lastEmittedTimestampSec)) {
          const prevSpaced = this.active.timestampSec - this.lastEmittedTimestampSec >= this.minGapSec;
          const nextSpaced = candidate.timestampSec - this.lastEmittedTimestampSec >= this.minGapSec;
          shouldReplace = (nextSpaced && !prevSpaced) || (nextSpaced === prevSpaced && nextScore > prevScore);
        }
        if (shouldReplace) {
          this.release?.(this.active.payload);
          this.active = {
            bucketIndex,
            timestampSec: candidate.timestampSec,
            sharpness: candidate.sharpness,
            payload: candidate.payload,
          };
          return null;
        }
      }
      this.release?.(candidate.payload);
      return null;
    }

    const winner = this.active;
    this.lastEmittedTimestampSec = winner.timestampSec;
    this.active = {
      bucketIndex,
      timestampSec: candidate.timestampSec,
      sharpness: candidate.sharpness,
      payload: candidate.payload,
    };
    this.lastBucketIndex = bucketIndex;
    return winner;
  }

  flush(): SlidingBucketCandidate<T> | null {
    const winner = this.active;
    this.active = null;
    return winner;
  }

  discard(): void {
    if (this.active !== null) {
      const payload = this.active.payload;
      this.active = null;
      this.release?.(payload);
    }
  }
}

function createVideoInput(file: File, signal?: AbortSignal): { input: Input; dispose: () => void } {
  throwIfAborted(signal);
  // Include QTFF alongside MP4 because mediabunny 1.62.1 restricts MP4 to majorBrand !== 'qt  '
  // and routes QuickTime .mov files through QTFF.
  const input = new Input({
    formats: [MP4, QTFF, WEBM],
    source: new BlobSource(file),
  });
  let disposed = false;
  const disposeOnce = () => {
    if (disposed) return;
    disposed = true;
    input.dispose();
  };
  signal?.addEventListener('abort', disposeOnce, { once: true });
  return {
    input,
    dispose() {
      signal?.removeEventListener('abort', disposeOnce);
      disposeOnce();
    },
  };
}

/**
 * Probes container metadata, display dimensions (after rotation), duration, codec,
 * and estimated frame rate for a local MP4/M4V/MOV/WebM file.
 */
export async function probeRawVideo(file: File, signal?: AbortSignal): Promise<RawVideoInfo> {
  const { input, dispose } = createVideoInput(file, signal);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      throw new Error('The video has no video track.');
    }
    const [width, height, rotation, codec, durationSec, canDecode] = await Promise.all([
      track.getDisplayWidth(),
      track.getDisplayHeight(),
      track.getRotation(),
      track.getCodec(),
      track.computeDuration(),
      track.canDecode(),
    ]);
    throwIfAborted(signal);
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      throw new Error('The video has an invalid or empty duration.');
    }
    if (!canDecode) {
      throw new Error(`Browser cannot decode video codec: ${codec ?? 'unknown'}.`);
    }

    let estimatedFps: number | null = null;
    try {
      const stats = await track.computePacketStats(FPS_PROBE_PACKET_LIMIT);
      if (Number.isFinite(stats.averagePacketRate) && stats.averagePacketRate > 0) {
        estimatedFps = stats.averagePacketRate;
      }
    } catch {
      estimatedFps = null;
    }
    throwIfAborted(signal);

    return {
      durationSec,
      width,
      height,
      rotation,
      estimatedFps,
      codec,
    };
  } finally {
    dispose();
  }
}

function assertVideoId(videoId: string): string {
  if (
    videoId.length === 0 ||
    videoId === '.' ||
    videoId === '..' ||
    videoId.includes('/') ||
    videoId.includes('\\') ||
    videoId.includes('\0')
  ) {
    throw new Error(`Invalid video extraction ID: ${JSON.stringify(videoId)}`);
  }
  return videoId;
}

function createScratchCanvas(width: number, height: number): Canvas2DLike {
  return createCanvas2D(width, height, 'frame sharpness scoring');
}

/**
 * Extracts upright video frames in a single sequential pass using Mediabunny `CanvasSink`,
 * holding at most one best candidate frame per active bucket in memory.
 * When `preferSharp` is true, dynamically loads `websfm-core/video-frames` to score sharpness.
 * On abort or failure, removes partial overlay outputs under `media/video/${videoId}` and rethrows.
 */
export async function extractRawVideoFrames(
  file: File,
  options: RawVideoExtractOptions,
): Promise<ExtractedVideoFrame[]> {
  const { overlay, sampling, preferSharp, signal, onProgress } = options;
  const videoId = assertVideoId(options.videoId);
  const jpegQuality = options.jpegQuality ?? DEFAULT_JPEG_QUALITY;
  const overlayPrefix = assertVfsPath(`media/video/${videoId}`);

  onProgress?.({ stage: 'probing', completed: 0, total: 0 });
  const { input, dispose } = createVideoInput(file, signal);

  let selector: SlidingBucketSelector<HTMLCanvasElement | OffscreenCanvas> | null = null;
  let scratchCanvas: Canvas2DLike | null = null;
  let scratchCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;

  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      throw new Error('The video has no video track.');
    }
    const [displayWidth, displayHeight, durationSec, codec, canDecode] = await Promise.all([
      track.getDisplayWidth(),
      track.getDisplayHeight(),
      track.computeDuration(),
      track.getCodec(),
      track.canDecode(),
    ]);
    throwIfAborted(signal);
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      throw new Error('The video has an invalid or empty duration.');
    }
    if (!canDecode) {
      throw new Error(`Browser cannot decode video codec: ${codec ?? 'unknown'}.`);
    }

    const buckets = planVideoBuckets(durationSec, sampling, RAW_VIDEO_MAX_FRAMES);
    if (buckets.length === 0) {
      return [];
    }

    const totalBuckets = buckets.length;
    onProgress?.({ stage: 'extracting', completed: 0, total: totalBuckets });

    let scoring: {
      fitSize: (width: number, height: number, maxDim: number) => { width: number; height: number };
      laplacianVariance: (luma: Float32Array | Uint8ClampedArray, width: number, height: number) => number;
    } | null = null;
    let lumaBuffer: Float32Array | null = null;

    let sinkWidth: number | undefined;
    let sinkHeight: number | undefined;
    const maxFrameSize = options.maxFrameSize;
    if (maxFrameSize !== undefined && Number.isFinite(maxFrameSize) && maxFrameSize > 0) {
      const longSide = Math.max(displayWidth, displayHeight);
      if (longSide > maxFrameSize) {
        const scale = maxFrameSize / longSide;
        sinkWidth = Math.max(1, Math.round(displayWidth * scale));
        sinkHeight = Math.max(1, Math.round(displayHeight * scale));
      }
    }

    if (preferSharp) {
      const mod = await import('websfm-core/video-frames');
      throwIfAborted(signal);
      const localScoring = {
        fitSize: mod.fitSize,
        laplacianVariance: mod.laplacianVariance,
      };
      scoring = localScoring;
      const scoreSize = localScoring.fitSize(
        sinkWidth ?? displayWidth,
        sinkHeight ?? displayHeight,
        SHARP_SCORE_MAX_DIM,
      );
      scratchCanvas = createScratchCanvas(scoreSize.width, scoreSize.height);
      scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
      if (!scratchCtx) {
        throw new Error('Failed to acquire 2D context for frame sharpness scoring.');
      }
      lumaBuffer = new Float32Array(scoreSize.width * scoreSize.height);
    }

    // Omit rotation/flip so CanvasSink automatically applies track metadata for upright output.
    const sink = new CanvasSink(
      track,
      sinkWidth !== undefined && sinkHeight !== undefined
        ? { alpha: false, width: sinkWidth, height: sinkHeight, fit: 'fill', poolSize: 0 }
        : { alpha: false, poolSize: 0 },
    );

    const activeSelector = new SlidingBucketSelector<HTMLCanvasElement | OffscreenCanvas>(buckets, {
      preferSharp,
      minGapSec: preferSharp && buckets.length >= 2 ? 0.50 * (durationSec / buckets.length) : 0,
      release: releaseCanvas2D,
    });
    selector = activeSelector;

    const extracted: ExtractedVideoFrame[] = [];
    const writeWinner = async (
      winner: SlidingBucketCandidate<HTMLCanvasElement | OffscreenCanvas>,
    ): Promise<void> => {
      const canvas = winner.payload;
      try {
        throwIfAborted(signal);
        const frameWidth = canvas.width;
        const frameHeight = canvas.height;
        const blob = await encodeCanvasToBlob(canvas, 'image/jpeg', jpegQuality);
        throwIfAborted(signal);

        const fileName = `frame-${String(winner.bucketIndex).padStart(4, '0')}.jpg`;
        const path = assertVfsPath(`media/video/${videoId}/${fileName}`);
        const frameFile = new File([blob], fileName, {
          type: 'image/jpeg',
          lastModified: file.lastModified,
        });
        await overlay.write(path, frameFile, signal);
        extracted.push({
          path,
          timestampSec: winner.timestampSec,
          width: frameWidth,
          height: frameHeight,
          ...(winner.sharpness !== undefined ? { sharpness: winner.sharpness } : {}),
        });
        onProgress?.({ stage: 'writing', completed: extracted.length, total: totalBuckets });
      } finally {
        releaseCanvas2D(canvas);
      }
    };

    const scoreCanvasSharpness = (canvas: HTMLCanvasElement | OffscreenCanvas): number => {
      if (!scoring || !scratchCanvas || !scratchCtx || !lumaBuffer) return 0;
      const sw = scratchCanvas.width;
      const sh = scratchCanvas.height;
      scratchCtx.drawImage(canvas, 0, 0, sw, sh);
      const imageData = scratchCtx.getImageData(0, 0, sw, sh);
      const rgba = imageData.data;
      for (let i = 0, o = 0; i < lumaBuffer.length && o + 2 < rgba.length; i++, o += 4) {
        lumaBuffer[i] = (rgba[o] * 0.299 + rgba[o + 1] * 0.587 + rgba[o + 2] * 0.114) / 255;
      }
      return scoring.laplacianVariance(lumaBuffer, sw, sh);
    };

    const frameStream = preferSharp
      ? sink.canvases()
      : sink.canvasesAtTimestamps(buckets.map(bucket => (bucket.startSec + bucket.endSec) / 2));

    for await (const wrapped of frameStream) {
      if (!wrapped) continue;
      let handedToSelector = false;
      try {
        throwIfAborted(signal);
        let sharpness: number | undefined;
        if (preferSharp) {
          sharpness = scoreCanvasSharpness(wrapped.canvas);
        }

        handedToSelector = true;
        const winner = activeSelector.push({
          timestampSec: wrapped.timestamp,
          sharpness,
          payload: wrapped.canvas,
        });
        if (winner) {
          await writeWinner(winner);
        }
      } catch (error) {
        if (!handedToSelector) {
          releaseCanvas2D(wrapped.canvas);
        }
        throw error;
      }
    }

    const finalWinner = activeSelector.flush();
    if (finalWinner) {
      await writeWinner(finalWinner);
    }

    return extracted;
  } catch (error) {
    selector?.discard();
    await overlay.removePrefix(overlayPrefix).catch(() => {});
    throw error;
  } finally {
    if (scratchCanvas) {
      releaseCanvas2D(scratchCanvas);
    }
    dispose();
  }
}
