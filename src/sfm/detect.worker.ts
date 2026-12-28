import { detectSift } from 'websfm-core/features/sift';
import { writeFeaturesDirectToOpfs } from './cache';
import {
  compositeOntoBlackRgba,
  rasterizeDetectBlob,
  type DetectWorkerMaskSpec,
  type PreDecodedDetectRaster,
} from './detectRaster';
import {
  SIFT_DESC_LEN,
  SIFT_FLAT_STRIDE,
  parseSiftFlatBuffer,
  sampleImageRowsU8,
} from './siftParse';
import type { SfmFeatureRecord } from './types';
import { toErrorMessage } from './workerUtils';

export { compositeOntoBlackRgba };
export type { DetectWorkerMaskSpec };

export interface DetectWorkerCacheDirect {
  readonly dirName: string;
  readonly key: string;
}

export interface DetectWorkerCodebookSampleSpec {
  readonly maxSamples: number;
  readonly seed: number;
  readonly imageIndex: number;
}

export interface DetectWorkerRequest {
  readonly id: number;
  readonly type: 'detect';
  readonly uuid: string;
  readonly blob?: Blob | null;
  readonly preDecoded?: Omit<PreDecodedDetectRaster, 'prewarmRgba' | 'prewarmWidth' | 'prewarmHeight'> | null;
  readonly maxImageSize: number;
  readonly width?: number;
  readonly height?: number;
  readonly contrastThreshold?: number;
  readonly maxKeypoints?: number;
  readonly maxOrientations?: number;
  readonly subpixel?: boolean;
  readonly faintRetry?: boolean;
  readonly maskLut?: Uint8Array | null;
  readonly mask?: DetectWorkerMaskSpec | null;
  readonly sampleForCodebook?: DetectWorkerCodebookSampleSpec | null;
  readonly cacheDirect?: DetectWorkerCacheDirect | null;
  readonly prewarmTraining?: {
    readonly targetWidth: number;
    readonly targetHeight: number;
  } | null;
}

export type DetectWorkerResponse =
  | {
      readonly id: number;
      readonly ok: true;
      readonly uuid: string;
      readonly width: number;
      readonly height: number;
      readonly detectScale: number;
      readonly count: number;
      readonly ms: number;
      readonly storedDirect: true;
      readonly xyScaleRespAngle?: Float32Array;
      readonly rgb?: Uint8Array;
      readonly skippedMaskReason?: string;
      readonly codebookSample?: Float32Array;
      readonly prewarmRgba?: Uint8Array<ArrayBuffer>;
      readonly prewarmWidth?: number;
      readonly prewarmHeight?: number;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly uuid: string;
      readonly features: SfmFeatureRecord;
      readonly ms: number;
      readonly storedDirect: false;
      readonly skippedMaskReason?: string;
      readonly codebookSample?: Float32Array;
      readonly prewarmRgba?: Uint8Array<ArrayBuffer>;
      readonly prewarmWidth?: number;
      readonly prewarmHeight?: number;
    }
  | {
      readonly id: number;
      readonly ok: false;
      readonly error: string;
    };

export const DEFAULT_MAX_KEYPOINTS = 10_000;
export const DEFAULT_CONTRAST_THRESHOLD = 0.01;

export interface DetectSiftRetryParams {
  readonly targetWidth: number;
  readonly targetHeight: number;
  readonly maxKeypoints?: number;
  readonly contrastThreshold?: number;
  readonly maxOrientations?: number;
  readonly subpixel?: boolean;
  readonly faintRetry?: boolean;
}

/**
 * Run SIFT detection with low-res orientation bump (maxOrientations=2 when
 * max(w, h) <= 1024 and unspecified) and an automatic faint-photo retry at half
 * contrastThreshold when the first pass returns too few keypoints.
 */
export async function runDetectSiftWithRetry(
  rgba: Uint8ClampedArray | Uint8Array,
  params: DetectSiftRetryParams,
  detectFn: typeof detectSift = detectSift,
): Promise<{ flat: Float32Array; ms: number; retried: boolean }> {
  const effectiveMaxKp = params.maxKeypoints ?? DEFAULT_MAX_KEYPOINTS;
  const effectiveContrast = params.contrastThreshold ?? DEFAULT_CONTRAST_THRESHOLD;
  const effectiveMaxOrientations = params.maxOrientations ?? 2;

  const first = await detectFn(rgba, params.targetWidth, params.targetHeight, {
    contrastThreshold: effectiveContrast,
    maxKeypoints: effectiveMaxKp,
    maxOrientations: effectiveMaxOrientations,
    subpixel: params.subpixel,
  });

  const firstKept = Math.max(0, Math.floor((first.flat.length - 2) / SIFT_FLAT_STRIDE));
  const faintThreshold = Math.min(
    Math.floor(effectiveMaxKp * 0.4),
    Math.max(1500, Math.round(params.targetWidth * params.targetHeight * 0.0022)),
  );
  if (params.faintRetry !== false && firstKept < faintThreshold) {
    const retry = await detectFn(rgba, params.targetWidth, params.targetHeight, {
      contrastThreshold: effectiveContrast * 0.5,
      maxKeypoints: effectiveMaxKp,
      maxOrientations: Math.max(effectiveMaxOrientations, 2),
      subpixel: params.subpixel,
    });
    const retryKept = Math.max(0, Math.floor((retry.flat.length - 2) / SIFT_FLAT_STRIDE));
    return {
      flat: retryKept > firstKept ? retry.flat : first.flat,
      ms: first.ms + retry.ms,
      retried: true,
    };
  }

  return { flat: first.flat, ms: first.ms, retried: false };
}

if (typeof self !== 'undefined') {
  const workerScope = self as unknown as {
    onmessage: ((event: MessageEvent<DetectWorkerRequest>) => void) | null;
    postMessage(message: DetectWorkerResponse, transfer?: Transferable[]): void;
  };
  workerScope.onmessage = (event: MessageEvent<DetectWorkerRequest>) => {
    void handleMessage(event.data, workerScope);
  };
}

let sharedCanvas: OffscreenCanvas | null = null;
let sharedCtx: OffscreenCanvasRenderingContext2D | null = null;

function getSharedCanvasContext(width: number, height: number): OffscreenCanvasRenderingContext2D {
  if (!sharedCanvas) {
    sharedCanvas = new OffscreenCanvas(width, height);
    sharedCtx = sharedCanvas.getContext('2d', { willReadFrequently: true });
  } else if (sharedCanvas.width !== width || sharedCanvas.height !== height) {
    sharedCanvas.width = width;
    sharedCanvas.height = height;
  }
  if (!sharedCtx) {
    sharedCtx = sharedCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!sharedCtx) {
    throw new Error('Could not initialize 2D OffscreenCanvas context for SIFT detection.');
  }
  return sharedCtx;
}

async function handleMessage(
  msg: DetectWorkerRequest,
  workerScope: { postMessage(message: DetectWorkerResponse, transfer?: Transferable[]): void },
): Promise<void> {
  if (!msg || msg.type !== 'detect') return;

  try {
    let raster: PreDecodedDetectRaster;
    if (msg.preDecoded) {
      raster = msg.preDecoded;
    } else {
      if (!msg.blob) {
        throw new Error('Detect worker request requires either blob or preDecoded raster data.');
      }
      raster = await rasterizeDetectBlob(
        {
          blob: msg.blob,
          maxImageSize: msg.maxImageSize,
          width: msg.width,
          height: msg.height,
          maskLut: msg.maskLut,
          mask: msg.mask,
          prewarmTraining: msg.prewarmTraining,
        },
        (width, height) => ({ ctx: getSharedCanvasContext(width, height) }),
      );
    }

    const {
      rgba,
      width: targetWidth,
      height: targetHeight,
      nativeWidth,
      nativeHeight,
      detectScale: scale,
      detectScaleX: scaleX,
      detectScaleY: scaleY,
      maskLut,
      maskWidth,
      maskHeight,
      skippedMaskReason,
      prewarmRgba,
      prewarmWidth,
      prewarmHeight,
    } = raster;

    const { flat, ms } = await runDetectSiftWithRetry(rgba, {
      targetWidth,
      targetHeight,
      contrastThreshold: msg.contrastThreshold,
      maxKeypoints: msg.maxKeypoints,
      maxOrientations: msg.maxOrientations,
      subpixel: msg.subpixel,
      faintRetry: msg.faintRetry,
    });

    const features = parseSiftFlatBuffer(flat, {
      width: nativeWidth,
      height: nativeHeight,
      detectScale: scale,
      detectScaleX: scaleX,
      detectScaleY: scaleY,
      rgba,
      rgbaWidth: targetWidth,
      rgbaHeight: targetHeight,
      maskLut,
      maskWidth,
      maskHeight,
    });

    const codebookSample =
      msg.sampleForCodebook && features.descriptorsU8.length >= SIFT_DESC_LEN
        ? sampleImageRowsU8(
            features.descriptorsU8,
            SIFT_DESC_LEN,
            msg.sampleForCodebook.maxSamples,
            msg.sampleForCodebook.seed,
            msg.sampleForCodebook.imageIndex,
          )
        : undefined;

    if (msg.cacheDirect) {
      await writeFeaturesDirectToOpfs(
        msg.cacheDirect.dirName,
        msg.cacheDirect.key,
        features,
      );
      const response: DetectWorkerResponse = {
        id: msg.id,
        ok: true,
        uuid: msg.uuid,
        width: features.width,
        height: features.height,
        detectScale: features.detectScale,
        count: features.count,
        ms,
        storedDirect: true,
        xyScaleRespAngle: features.xyScaleRespAngle,
        rgb: features.rgb,
        ...(skippedMaskReason ? { skippedMaskReason } : {}),
        ...(codebookSample ? { codebookSample } : {}),
        ...(prewarmRgba && prewarmWidth && prewarmHeight
          ? { prewarmRgba, prewarmWidth, prewarmHeight }
          : {}),
      };
      const transfer: Transferable[] = [
        features.xyScaleRespAngle.buffer,
        features.rgb.buffer,
        ...(codebookSample ? [codebookSample.buffer] : []),
        ...(prewarmRgba && prewarmRgba.byteOffset === 0 && prewarmRgba.byteLength === prewarmRgba.buffer.byteLength
          ? [prewarmRgba.buffer]
          : []),
      ];
      workerScope.postMessage(response, transfer);
      return;
    }

    const response: DetectWorkerResponse = {
      id: msg.id,
      ok: true,
      uuid: msg.uuid,
      features,
      ms,
      storedDirect: false,
      ...(skippedMaskReason ? { skippedMaskReason } : {}),
      ...(codebookSample ? { codebookSample } : {}),
      ...(prewarmRgba && prewarmWidth && prewarmHeight
        ? { prewarmRgba, prewarmWidth, prewarmHeight }
        : {}),
    };
    const transfer: Transferable[] = [
      features.xyScaleRespAngle.buffer,
      features.rgb.buffer,
      features.descriptorsU8.buffer,
      ...(codebookSample ? [codebookSample.buffer] : []),
      ...(prewarmRgba && prewarmRgba.byteOffset === 0 && prewarmRgba.byteLength === prewarmRgba.buffer.byteLength
        ? [prewarmRgba.buffer]
        : []),
    ];
    workerScope.postMessage(response, transfer);
  } catch (error) {
    const response: DetectWorkerResponse = {
      id: msg.id,
      ok: false,
      error: toErrorMessage(error),
    };
    workerScope.postMessage(response);
  }
}
