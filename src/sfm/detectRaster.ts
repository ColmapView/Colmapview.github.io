import type { MaskRole } from '../dataset/media/importerTypes';
import { createCanvas2D, releaseCanvas2D } from '../utils/canvas2d';
import { decodeRasterBitmap, isTiffBlob, mightBeTiffBlob } from '../utils/rasterDecode';
import {
  maskPixelsToWebSfmLut,
  translateMaskBitmapToWebSfmLut,
  translateMaskToWebSfmLut,
} from './maskTranslate';
import { computeDetectScale } from './siftParse';

export interface DetectWorkerMaskSpec {
  readonly blob?: Blob | null;
  readonly role: MaskRole;
  readonly invert: boolean;
  readonly normalization?: 'binary-luminance';
  readonly channel: 'red' | 'alpha';
  readonly photoOrientation?: number;
}

export interface PreDecodedDetectRaster {
  readonly rgba: Uint8ClampedArray<ArrayBuffer>;
  readonly width: number;
  readonly height: number;
  readonly nativeWidth: number;
  readonly nativeHeight: number;
  readonly detectScale: number;
  readonly detectScaleX: number;
  readonly detectScaleY: number;
  readonly maskLut: Uint8Array | null;
  readonly maskWidth?: number;
  readonly maskHeight?: number;
  readonly skippedMaskReason?: string;
  readonly prewarmRgba?: Uint8Array<ArrayBuffer>;
  readonly prewarmWidth?: number;
  readonly prewarmHeight?: number;
}

export interface DetectRasterInput {
  readonly blob: Blob;
  readonly maxImageSize: number;
  readonly width?: number;
  readonly height?: number;
  readonly maskLut?: Uint8Array | null;
  readonly mask?: DetectWorkerMaskSpec | null;
  readonly prewarmTraining?: {
    readonly targetWidth: number;
    readonly targetHeight: number;
  } | null;
}

export type DetectRasterContextProvider = (
  width: number,
  height: number,
) => {
  readonly ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  readonly release?: () => void;
};

export interface DetectTargetDimensions {
  readonly targetWidth: number;
  readonly targetHeight: number;
  readonly detectScale: number;
  readonly detectScaleX: number;
  readonly detectScaleY: number;
}

export function resolveDetectTargetDimensions(
  nativeWidth: number,
  nativeHeight: number,
  maxImageSize: number,
): DetectTargetDimensions {
  const longSide = Math.max(nativeWidth, nativeHeight);
  if (maxImageSize >= 1200 && longSide > 0 && longSide < 900) {
    // COLMAP first_octave = -1 equivalent: upsample tiny images up to 2x so SIFT
    // extracts enough keypoints to bridge sparse views while keeping detectScale = 1
    // (parseSiftFlatBuffer back-maps via detectScaleX/detectScaleY to native px).
    const upFactor = Math.min(2, maxImageSize / longSide);
    const targetWidth = Math.max(1, Math.round(nativeWidth * upFactor));
    const targetHeight = Math.max(1, Math.round(nativeHeight * upFactor));
    return {
      targetWidth,
      targetHeight,
      detectScale: 1,
      detectScaleX: targetWidth / nativeWidth,
      detectScaleY: targetHeight / nativeHeight,
    };
  }
  const scaled = computeDetectScale(nativeWidth, nativeHeight, maxImageSize);
  return {
    targetWidth: scaled.targetWidth,
    targetHeight: scaled.targetHeight,
    detectScale: scaled.scale,
    detectScaleX: scaled.scaleX,
    detectScaleY: scaled.scaleY,
  };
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

function toArrayBufferUint8Clamped(data: Uint8ClampedArray): Uint8ClampedArray<ArrayBuffer> {
  if (data.buffer instanceof ArrayBuffer) {
    return data as Uint8ClampedArray<ArrayBuffer>;
  }
  const copy = new Uint8ClampedArray(data.length);
  copy.set(data);
  return copy;
}

function toArrayBufferUint8(data: Uint8ClampedArray): Uint8Array<ArrayBuffer> {
  if (data.buffer instanceof ArrayBuffer) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy;
}

export async function rasterizeDetectBlob(
  input: DetectRasterInput,
  getContext: DetectRasterContextProvider,
): Promise<PreDecodedDetectRaster> {
  const hintW = input.width && input.width > 0 ? Math.round(input.width) : 0;
  const hintH = input.height && input.height > 0 ? Math.round(input.height) : 0;
  let resizeDecodeOpts: ImageBitmapOptions | undefined;
  let preScaled = false;
  if (hintW > 0 && hintH > 0 && input.maxImageSize > 0) {
    const scaledHint = computeDetectScale(hintW, hintH, input.maxImageSize);
    if (scaledHint.targetWidth < hintW || scaledHint.targetHeight < hintH) {
      const isTiff = mightBeTiffBlob(input.blob) && (await isTiffBlob(input.blob));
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

  const bitmap = await decodeRasterBitmap(input.blob, resizeDecodeOpts);
  let nativeWidth = 0;
  let nativeHeight = 0;
  let targetWidth = 0;
  let targetHeight = 0;
  let detectScale = 1;
  let detectScaleX = 1;
  let detectScaleY = 1;
  let imageData: ImageData;

  let maskLut: Uint8Array | null = input.maskLut ?? null;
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
      detectScaleX = targetWidth / nativeWidth;
      detectScaleY = targetHeight / nativeHeight;
      detectScale = Math.min(detectScaleX, detectScaleY);
    } else {
      nativeWidth = bitmap.width;
      nativeHeight = bitmap.height;
      const resolved = resolveDetectTargetDimensions(nativeWidth, nativeHeight, input.maxImageSize);
      targetWidth = resolved.targetWidth;
      targetHeight = resolved.targetHeight;
      detectScale = resolved.detectScale;
      detectScaleX = resolved.detectScaleX;
      detectScaleY = resolved.detectScaleY;
    }

    const { ctx, release } = getContext(targetWidth, targetHeight);
    try {
      const prevComposite = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
      ctx.globalCompositeOperation = prevComposite;
      imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
    } finally {
      release?.();
    }

    // Reuse the already-decoded bitmap for alpha masks instead of decoding the photo twice.
    // Computing the alpha mask directly from detection-resolution `imageData` keeps alignment exact
    // while avoiding a full-resolution canvas readback and huge LUT allocation.
    if (!maskLut && input.mask && input.mask.channel === 'alpha' && !input.mask.blob) {
      if (input.mask.role === 'label' || input.mask.role === 'unknown') {
        skippedMaskReason = `Skipping ${input.mask.role} mask (unverified role for SfM).`;
      } else if (targetWidth > 0 && targetHeight > 0) {
        maskLut = maskPixelsToWebSfmLut(imageData.data, targetWidth, targetHeight, {
          role: input.mask.role,
          invert: input.mask.invert,
          normalization: input.mask.normalization,
          channel: 'alpha',
        });
        maskWidth = targetWidth;
        maskHeight = targetHeight;
      } else {
        const translated = translateMaskBitmapToWebSfmLut(bitmap, {
          width: nativeWidth,
          height: nativeHeight,
          role: input.mask.role,
          invert: input.mask.invert,
          normalization: input.mask.normalization,
          channel: 'alpha',
        });
        maskLut = translated.lut;
        skippedMaskReason = translated.skippedReason;
      }
    }

    if (input.prewarmTraining) {
      const prewarmW = Math.round(input.prewarmTraining.targetWidth);
      const prewarmH = Math.round(input.prewarmTraining.targetHeight);
      if (prewarmW > 0 && prewarmH > 0 && targetWidth >= prewarmW && targetHeight >= prewarmH) {
        if (targetWidth === prewarmW && targetHeight === prewarmH) {
          prewarmRgba = compositeOntoBlackRgba(imageData.data);
        } else {
          const { ctx: prewarmCtx, release: releasePrewarm } = getContext(prewarmW, prewarmH);
          try {
            const prevOp = prewarmCtx.globalCompositeOperation;
            const prevSmoothing = prewarmCtx.imageSmoothingEnabled;
            const prevQuality = 'imageSmoothingQuality' in prewarmCtx ? prewarmCtx.imageSmoothingQuality : undefined;
            prewarmCtx.globalCompositeOperation = 'source-over';
            prewarmCtx.imageSmoothingEnabled = true;
            if ('imageSmoothingQuality' in prewarmCtx) {
              prewarmCtx.imageSmoothingQuality = 'high';
            }
            prewarmCtx.fillStyle = '#000';
            prewarmCtx.fillRect(0, 0, prewarmW, prewarmH);
            prewarmCtx.drawImage(bitmap, 0, 0, prewarmW, prewarmH);
            prewarmCtx.globalCompositeOperation = prevOp;
            prewarmCtx.imageSmoothingEnabled = prevSmoothing;
            if (prevQuality !== undefined && 'imageSmoothingQuality' in prewarmCtx) {
              prewarmCtx.imageSmoothingQuality = prevQuality;
            }
            const prewarmData = prewarmCtx.getImageData(0, 0, prewarmW, prewarmH);
            prewarmRgba = toArrayBufferUint8(prewarmData.data);
          } finally {
            releasePrewarm?.();
          }
        }
        prewarmWidth = prewarmW;
        prewarmHeight = prewarmH;
      }
    }
  } finally {
    bitmap.close();
  }

  if (!maskLut && input.mask && !(input.mask.channel === 'alpha' && !input.mask.blob)) {
    const maskSource = input.mask.blob ?? (input.mask.channel === 'alpha' ? input.blob : null);
    if (maskSource) {
      const translated = await translateMaskToWebSfmLut(maskSource, {
        width: targetWidth,
        height: targetHeight,
        role: input.mask.role,
        invert: input.mask.invert,
        normalization: input.mask.normalization,
        channel: input.mask.channel,
        photoOrientation: input.mask.photoOrientation,
      });
      maskLut = translated.lut;
      maskWidth = targetWidth;
      maskHeight = targetHeight;
      skippedMaskReason = translated.skippedReason;
    }
  }

  return {
    rgba: toArrayBufferUint8Clamped(imageData.data),
    width: targetWidth,
    height: targetHeight,
    nativeWidth,
    nativeHeight,
    detectScale,
    detectScaleX,
    detectScaleY,
    maskLut,
    ...(maskWidth !== undefined ? { maskWidth } : {}),
    ...(maskHeight !== undefined ? { maskHeight } : {}),
    ...(skippedMaskReason ? { skippedMaskReason } : {}),
    ...(prewarmRgba && prewarmWidth && prewarmHeight
      ? { prewarmRgba, prewarmWidth, prewarmHeight }
      : {}),
  };
}

export async function rasterizeDetectBlobOnMainThread(
  input: DetectRasterInput,
): Promise<PreDecodedDetectRaster> {
  return rasterizeDetectBlob(input, (width, height) => {
    const canvas = createCanvas2D(width, height, 'SIFT detection');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      releaseCanvas2D(canvas);
      throw new Error('Could not initialize 2D canvas context for SIFT detection.');
    }
    return {
      ctx,
      release: () => releaseCanvas2D(canvas),
    };
  });
}
