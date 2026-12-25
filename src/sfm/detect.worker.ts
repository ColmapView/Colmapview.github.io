import { detectSift } from 'websfm-core/features/sift';
import type { MaskRole } from '../dataset/importers/types';
import { decodeRasterBitmap, isTiffBlob, mightBeTiffBlob } from '../utils/rasterDecode';
import { writeFeaturesDirectToOpfs } from './cache';
import {
  maskPixelsToWebSfmLut,
  translateMaskBitmapToWebSfmLut,
  translateMaskToWebSfmLut,
} from './maskTranslate';
import {
  SIFT_DESC_LEN,
  SIFT_FLAT_STRIDE,
  computeDetectScale,
  parseSiftFlatBuffer,
  sampleImageRowsU8,
} from './siftParse';
import type { SfmFeatureRecord } from './types';
import { toErrorMessage } from './workerUtils';

export interface DetectWorkerCacheDirect {
  readonly dirName: string;
  readonly key: string;
}

export interface DetectWorkerMaskSpec {
  readonly blob?: Blob | null;
  readonly role: MaskRole;
  readonly invert: boolean;
  readonly normalization?: 'binary-luminance';
  readonly channel: 'red' | 'alpha';
  readonly photoOrientation?: number;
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
  readonly blob: Blob;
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
  const effectiveMaxOrientations =
    params.maxOrientations ?? (Math.max(params.targetWidth, params.targetHeight) <= 1024 ? 2 : 1);

  const first = await detectFn(rgba, params.targetWidth, params.targetHeight, {
    contrastThreshold: effectiveContrast,
    maxKeypoints: effectiveMaxKp,
    maxOrientations: effectiveMaxOrientations,
    subpixel: params.subpixel,
  });

  const firstKept = Math.max(0, Math.floor((first.flat.length - 2) / SIFT_FLAT_STRIDE));
  const faintThreshold = Math.min(2500, Math.floor(effectiveMaxKp * 0.5));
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

/** Composite straight RGBA pixels onto opaque black to match `{ alpha: false }` canvas reads. */
export function compositeOntoBlackRgba(
  rgba: Uint8Array | Uint8ClampedArray,
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(rgba.byteLength);
  for (let i = 0; i < rgba.byteLength; i += 4) {
    const a = rgba[i + 3];
    if (a === 255) {
      out[i] = rgba[i];
      out[i + 1] = rgba[i + 1];
      out[i + 2] = rgba[i + 2];
      out[i + 3] = 255;
    } else if (a === 0) {
      out[i + 3] = 255;
    } else {
      out[i] = Math.round((rgba[i] * a) / 255);
      out[i + 1] = Math.round((rgba[i + 1] * a) / 255);
      out[i + 2] = Math.round((rgba[i + 2] * a) / 255);
      out[i + 3] = 255;
    }
  }
  return out;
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
    const hintW = msg.width && msg.width > 0 ? Math.round(msg.width) : 0;
    const hintH = msg.height && msg.height > 0 ? Math.round(msg.height) : 0;
    let resizeDecodeOpts: ImageBitmapOptions | undefined;
    let preScaled = false;
    if (hintW > 0 && hintH > 0 && msg.maxImageSize > 0) {
      const scaledHint = computeDetectScale(hintW, hintH, msg.maxImageSize);
      if (scaledHint.targetWidth < hintW || scaledHint.targetHeight < hintH) {
        const isTiff = mightBeTiffBlob(msg.blob) && (await isTiffBlob(msg.blob));
        if (!isTiff) {
          resizeDecodeOpts = {
            resizeWidth: scaledHint.targetWidth,
            resizeHeight: scaledHint.targetHeight,
            resizeQuality: 'high',
          };
          preScaled = true;
        }
      }
    }

    const bitmap = await decodeRasterBitmap(msg.blob, resizeDecodeOpts);
    let nativeWidth = 0;
    let nativeHeight = 0;
    let targetWidth = 0;
    let targetHeight = 0;
    let scale = 1;
    let scaleX = 1;
    let scaleY = 1;
    let imageData: ImageData;

    let maskLut: Uint8Array | null = msg.maskLut ?? null;
    let maskWidth: number | undefined;
    let maskHeight: number | undefined;
    let skippedMaskReason: string | undefined;
    let prewarmRgba: Uint8Array<ArrayBuffer> | undefined;
    let prewarmWidth: number | undefined;
    let prewarmHeight: number | undefined;

    try {
      if (preScaled) {
        nativeWidth = hintW;
        nativeHeight = hintH;
        targetWidth = bitmap.width;
        targetHeight = bitmap.height;
        scaleX = targetWidth / nativeWidth;
        scaleY = targetHeight / nativeHeight;
        scale = Math.min(scaleX, scaleY);
      } else {
        nativeWidth = bitmap.width;
        nativeHeight = bitmap.height;
        const scaled = computeDetectScale(nativeWidth, nativeHeight, msg.maxImageSize);
        targetWidth = scaled.targetWidth;
        targetHeight = scaled.targetHeight;
        scale = scaled.scale;
        scaleX = scaled.scaleX;
        scaleY = scaled.scaleY;
      }

      const ctx = getSharedCanvasContext(targetWidth, targetHeight);
      const prevComposite = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
      ctx.globalCompositeOperation = prevComposite;
      imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);

      // Reuse the already-decoded bitmap for alpha masks instead of decoding the photo twice.
      // Computing the alpha mask directly from detection-resolution `imageData` keeps alignment exact
      // while avoiding a full-resolution canvas readback and huge LUT allocation.
      if (!maskLut && msg.mask && msg.mask.channel === 'alpha' && !msg.mask.blob) {
        if (msg.mask.role === 'label' || msg.mask.role === 'unknown') {
          skippedMaskReason = `Skipping ${msg.mask.role} mask (unverified role for SfM).`;
        } else if (targetWidth > 0 && targetHeight > 0) {
          maskLut = maskPixelsToWebSfmLut(imageData.data, targetWidth, targetHeight, {
            role: msg.mask.role,
            invert: msg.mask.invert,
            normalization: msg.mask.normalization,
            channel: 'alpha',
          });
          maskWidth = targetWidth;
          maskHeight = targetHeight;
        } else {
          const translated = translateMaskBitmapToWebSfmLut(bitmap, {
            width: nativeWidth,
            height: nativeHeight,
            role: msg.mask.role,
            invert: msg.mask.invert,
            normalization: msg.mask.normalization,
            channel: 'alpha',
          });
          maskLut = translated.lut;
          skippedMaskReason = translated.skippedReason;
        }
      }

      if (msg.prewarmTraining) {
        const prewarmW = Math.round(msg.prewarmTraining.targetWidth);
        const prewarmH = Math.round(msg.prewarmTraining.targetHeight);
        if (prewarmW > 0 && prewarmH > 0 && targetWidth >= prewarmW && targetHeight >= prewarmH) {
          if (targetWidth === prewarmW && targetHeight === prewarmH) {
            prewarmRgba = compositeOntoBlackRgba(imageData.data);
          } else {
            const prewarmCtx = getSharedCanvasContext(prewarmW, prewarmH);
            const prevOp = prewarmCtx.globalCompositeOperation;
            prewarmCtx.globalCompositeOperation = 'source-over';
            prewarmCtx.fillStyle = '#000';
            prewarmCtx.fillRect(0, 0, prewarmW, prewarmH);
            prewarmCtx.drawImage(bitmap, 0, 0, prewarmW, prewarmH);
            prewarmCtx.globalCompositeOperation = prevOp;
            const prewarmData = prewarmCtx.getImageData(0, 0, prewarmW, prewarmH);
            prewarmRgba = new Uint8Array(
              prewarmData.data.buffer as ArrayBuffer,
              prewarmData.data.byteOffset,
              prewarmData.data.byteLength,
            );
          }
          prewarmWidth = prewarmW;
          prewarmHeight = prewarmH;
        }
      }
    } finally {
      bitmap.close();
    }

    if (!maskLut && msg.mask && !(msg.mask.channel === 'alpha' && !msg.mask.blob)) {
      const maskSource = msg.mask.channel === 'alpha' ? msg.blob : msg.mask.blob;
      if (maskSource) {
        const translated = await translateMaskToWebSfmLut(maskSource, {
          width: targetWidth,
          height: targetHeight,
          role: msg.mask.role,
          invert: msg.mask.invert,
          normalization: msg.mask.normalization,
          channel: msg.mask.channel,
          photoOrientation: msg.mask.photoOrientation,
        });
        maskLut = translated.lut;
        maskWidth = targetWidth;
        maskHeight = targetHeight;
        skippedMaskReason = translated.skippedReason;
      }
    }

    const { flat, ms } = await runDetectSiftWithRetry(imageData.data, {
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
      rgba: imageData.data,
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
