import type { MaskRole } from '../dataset/media/importerTypes';
import { createCanvas2D, releaseCanvas2D, type Canvas2DLike } from '../utils/canvas2d';
import { isOrientationSwapped, readPhotoMetadata } from '../utils/imageDimensions';
import { decodeRasterBitmap, isTiffBlob, mightBeTiffBlob } from '../utils/rasterDecode';
import { applyExifOrientationTransform } from '../vfs/exifBake';

export interface TranslateMaskOptions {
  readonly width: number;
  readonly height: number;
  readonly role: MaskRole;
  readonly invert: boolean;
  readonly normalization?: 'binary-luminance';
  readonly channel?: 'red' | 'alpha';
  /** EXIF orientation of the parent photo (1..8) so orientation-1 external masks rotate to match. */
  readonly photoOrientation?: number;
  /** Optional explicit EXIF orientation of the mask file itself (avoids re-probing header). */
  readonly maskOrientation?: number;
  /** True when the decoded bitmap came from a WASM TIFF decoder that did not apply EXIF orientation. */
  readonly applyMaskOrientation?: boolean;
  readonly signal?: AbortSignal;
  readonly decode?: (blob: Blob, options?: ImageBitmapOptions) => Promise<ImageBitmap>;
}

export interface TranslateMaskResult {
  readonly lut: Uint8Array | null;
  readonly skippedReason?: string;
}

const LUMA_RED = 0.2125;
const LUMA_GREEN = 0.7154;
const LUMA_BLUE = 0.0721;
const LUMA_THRESHOLD = 127.5;
const EXCLUDE_THRESHOLD = 128;

/**
 * Convert RGBA mask pixels in COLMAP polarity (`0 = excluded`, `255 = keep`)
 * into a WebSfM exclusion LUT (`1 = excluded`, `0 = valid`).
 */
export function maskPixelsToWebSfmLut(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: Pick<TranslateMaskOptions, 'role' | 'invert' | 'normalization' | 'channel'>,
): Uint8Array {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid mask dimensions: ${width}x${height}.`);
  }
  const pixelCount = width * height;
  if (rgba.length < pixelCount * 4) {
    throw new Error(
      `RGBA buffer too small for ${width}x${height} mask: expected ${pixelCount * 4} bytes, got ${rgba.length}.`,
    );
  }

  const lut = new Uint8Array(pixelCount);
  const useAlpha = options.channel === 'alpha';
  const binaryLuminance = !useAlpha && options.normalization === 'binary-luminance';
  // XOR polarity: `ignore` flips keep/exclude once; `invert` flips it again.
  const flip = Boolean(options.invert) !== (options.role === 'ignore');

  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4;
    let value: number;
    if (useAlpha) {
      value = rgba[offset + 3];
    } else if (binaryLuminance) {
      const luma =
        LUMA_RED * rgba[offset] +
        LUMA_GREEN * rgba[offset + 1] +
        LUMA_BLUE * rgba[offset + 2];
      value = luma > LUMA_THRESHOLD ? 255 : 0;
    } else {
      value = rgba[offset];
    }

    if (flip) {
      value = 255 - value;
    }

    lut[i] = value < EXCLUDE_THRESHOLD ? 1 : 0;
  }

  return lut;
}

interface MaskCanvas2DContext {
  imageSmoothingEnabled: boolean;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  drawImage(image: ImageBitmap, dx: number, dy: number, dWidth: number, dHeight: number): void;
  getImageData(sx: number, sy: number, sw: number, sh: number): { readonly data: Uint8ClampedArray };
}

function createMaskCanvas(width: number, height: number): { canvas: Canvas2DLike; ctx: MaskCanvas2DContext } {
  const canvas = createCanvas2D(width, height, 'mask translation');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    releaseCanvas2D(canvas);
    throw new Error('Failed to acquire 2D context for mask translation.');
  }
  return { canvas, ctx: ctx as unknown as MaskCanvas2DContext };
}

/**
 * Translate an already-decoded `ImageBitmap` into a WebSfM exclusion LUT
 * (`1 = excluded`, `0 = valid`) without re-decoding the source blob.
 * Releases the temporary canvas backing store in a `finally` block.
 */
export function translateMaskBitmapToWebSfmLut(
  bitmap: ImageBitmap,
  options: Omit<TranslateMaskOptions, 'decode' | 'signal'>,
): TranslateMaskResult {
  if (options.role === 'label' || options.role === 'unknown') {
    return {
      lut: null,
      skippedReason: `Skipping ${options.role} mask (unverified role for SfM).`,
    };
  }

  const { width, height } = options;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid mask dimensions: ${width}x${height}.`);
  }

  const { canvas, ctx } = createMaskCanvas(width, height);
  try {
    ctx.imageSmoothingEnabled = false;
    const photoOrient = options.photoOrientation ?? 1;
    const maskOrient = options.maskOrientation ?? 1;
    let rotationToApply = 1;
    if (options.applyMaskOrientation && maskOrient >= 2 && maskOrient <= 8) {
      rotationToApply = maskOrient;
    } else if (
      photoOrient >= 2 &&
      photoOrient <= 8 &&
      maskOrient === 1 &&
      options.channel !== 'alpha'
    ) {
      const isSwapped = isOrientationSwapped(photoOrient);
      if (isSwapped && width !== height && bitmap.width > 0 && bitmap.height > 0) {
        const bmAspect = bitmap.width / bitmap.height;
        const uprightAspect = width / height;
        const rawAspect = height / width;
        if (Math.abs(Math.log(bmAspect / rawAspect)) < Math.abs(Math.log(bmAspect / uprightAspect))) {
          rotationToApply = photoOrient;
        }
      } else {
        rotationToApply = photoOrient;
      }
    }

    if (rotationToApply >= 2 && rotationToApply <= 8) {
      const isSwapped = isOrientationSwapped(rotationToApply);
      const drawW = isSwapped ? height : width;
      const drawH = isSwapped ? width : height;
      applyExifOrientationTransform(
        ctx as unknown as CanvasRenderingContext2D,
        drawW,
        drawH,
        rotationToApply,
      );
      ctx.drawImage(bitmap, 0, 0, drawW, drawH);
    } else {
      ctx.drawImage(bitmap, 0, 0, width, height);
    }
    const { data } = ctx.getImageData(0, 0, width, height);
    const lut = maskPixelsToWebSfmLut(data, width, height, {
      role: options.role,
      invert: options.invert,
      normalization: options.normalization,
      channel: options.channel,
    });
    return { lut };
  } finally {
    releaseCanvas2D(canvas);
  }
}

/**
 * Decode and resize a mask blob into a WebSfM exclusion LUT (`1 = excluded`, `0 = valid`).
 * Masks with unverified roles (`label`, `unknown`) are skipped with a diagnostic reason.
 */
export async function translateMaskToWebSfmLut(
  maskBlob: Blob,
  options: TranslateMaskOptions,
): Promise<TranslateMaskResult> {
  options.signal?.throwIfAborted();

  if (options.role === 'label' || options.role === 'unknown') {
    return {
      lut: null,
      skippedReason: `Skipping ${options.role} mask (unverified role for SfM).`,
    };
  }

  const { width, height } = options;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid mask dimensions: ${width}x${height}.`);
  }

  const photoOrient = options.photoOrientation ?? 1;
  let isTiff = false;
  if (mightBeTiffBlob(maskBlob)) {
    try {
      isTiff = await isTiffBlob(maskBlob);
    } catch {
      isTiff = false;
    }
  }
  let maskOrientation = options.maskOrientation;
  if (
    maskOrientation === undefined &&
    (isTiff || (photoOrient >= 2 && photoOrient <= 8 && options.channel !== 'alpha'))
  ) {
    try {
      const meta = await readPhotoMetadata(maskBlob);
      maskOrientation = meta.orientation || 1;
    } catch {
      maskOrientation = 1;
    }
  }

  const resolvedMaskOrientation = maskOrientation ?? 1;
  const applyMaskOrientation =
    options.applyMaskOrientation ??
    (isTiff && resolvedMaskOrientation >= 2 && resolvedMaskOrientation <= 8);

  const decode = options.decode ?? decodeRasterBitmap;
  const needsSwap =
    (applyMaskOrientation && isOrientationSwapped(resolvedMaskOrientation)) ||
    (photoOrient >= 2 && photoOrient <= 8 && resolvedMaskOrientation === 1 && options.channel !== 'alpha' && isOrientationSwapped(photoOrient));
  const decodeOpts: ImageBitmapOptions = {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
    ...(!isTiff && !needsSwap
      ? {
          resizeWidth: width,
          resizeHeight: height,
          resizeQuality: 'pixelated',
        }
      : {}),
  };
  const bitmap = await decode(maskBlob, decodeOpts);

  try {
    options.signal?.throwIfAborted();
    return translateMaskBitmapToWebSfmLut(bitmap, {
      ...options,
      maskOrientation: resolvedMaskOrientation,
      applyMaskOrientation,
    });
  } finally {
    bitmap.close();
  }
}
