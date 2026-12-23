import { createCanvas2D, encodeCanvasToBlob, releaseCanvas2D } from '../utils/canvas2d';
import { decodeRasterBitmap } from '../utils/rasterDecode';
import { throwIfAborted } from './opfsIo';
import { assertVfsPath } from './paths';
import type { VfsPath, WritableVfsOverlay } from './types';

export type BakedExtension = 'jpg' | 'png';
export type BakedMimeType = 'image/jpeg' | 'image/png';

export interface BakedCanvasLike {
  readonly width: number;
  readonly height: number;
  getContext(contextId: '2d'): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  convertToBlob?(options?: { type?: string; quality?: number }): Promise<Blob>;
  toBlob?(callback: BlobCallback, type?: string, quality?: number): void;
}

export interface BakeUprightPhotoOptions {
  /** EXIF orientation tag (1..8). Values outside 2..8 return null (leave original untouched). */
  readonly orientation: number;
  readonly overlay: WritableVfsOverlay;
  /** Stable single-segment key (e.g. content hash) used for `media/oriented/${hashKey}.${ext}`. */
  readonly hashKey: string;
  /** Optional explicit MIME type override (defaults to `file.type`). */
  readonly mimeType?: string;
  /** JPEG encoder quality (0..1). Ignored when baking to PNG. Defaults to `0.95`. */
  readonly jpegQuality?: number;
  readonly signal?: AbortSignal;
  /** Optional decode override for unit testing. */
  readonly decode?: (file: Blob, options: ImageBitmapOptions) => Promise<ImageBitmap>;
  /** Optional canvas factory override for unit testing. */
  readonly createCanvas?: (width: number, height: number) => BakedCanvasLike;
}

export interface BakedPhotoResult {
  readonly effectivePath: VfsPath;
  readonly file: File;
  readonly width: number;
  readonly height: number;
  readonly extension: BakedExtension;
  readonly mimeType: BakedMimeType;
}

const DEFAULT_JPEG_QUALITY = 0.95;

/**
 * Returns the pixel dimensions after applying an EXIF orientation tag.
 * Orientations 5..8 include a 90° or 270° rotation and therefore swap width and height.
 */
export function orientedDimensions(
  width: number,
  height: number,
  orientation: number,
): { width: number; height: number } {
  if (orientation >= 5 && orientation <= 8) {
    return { width: height, height: width };
  }
  return { width, height };
}

/**
 * Applies the exact 2D affine transform for EXIF orientation tags 1..8 so that
 * drawing the unrotated bitmap at `(0, 0, rawWidth, rawHeight)` fills the
 * oriented canvas `[0, outW] × [0, outH]` upright.
 */
export function applyExifOrientationTransform(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  rawWidth: number,
  rawHeight: number,
  orientation: number,
): void {
  switch (orientation) {
    case 2:
      ctx.transform(-1, 0, 0, 1, rawWidth, 0);
      break;
    case 3:
      ctx.transform(-1, 0, 0, -1, rawWidth, rawHeight);
      break;
    case 4:
      ctx.transform(1, 0, 0, -1, 0, rawHeight);
      break;
    case 5:
      ctx.transform(0, 1, 1, 0, 0, 0);
      break;
    case 6:
      ctx.transform(0, 1, -1, 0, rawHeight, 0);
      break;
    case 7:
      ctx.transform(0, -1, -1, 0, rawHeight, rawWidth);
      break;
    case 8:
      ctx.transform(0, -1, 1, 0, 0, rawWidth);
      break;
    default:
      break;
  }
}

/**
 * Resolves the safe output container extension for an upright-baked photo:
 * JPEG sources remain lossy `'jpg'`, while all other formats (PNG, WebP, TIFF,
 * BMP, etc.) bake to lossless `'png'` to preserve alpha and avoid mismatched bytes.
 */
export function resolveBakedExtension(fileName: string, mimeType = ''): BakedExtension {
  const normalizedMime = mimeType.toLowerCase().split(';')[0]?.trim() ?? '';
  if (normalizedMime === 'image/jpeg' || /\.jpe?g$/i.test(fileName)) {
    return 'jpg';
  }
  return 'png';
}

/**
 * Returns a registered image filename whose extension matches the baked output format.
 * Preserves any leading directory path and avoids mutating dots in directory segments.
 */
export function normalizedRegisteredName(originalName: string, bakedExt: BakedExtension): string {
  const lastSlash = Math.max(originalName.lastIndexOf('/'), originalName.lastIndexOf('\\'));
  const dirPrefix = lastSlash >= 0 ? originalName.slice(0, lastSlash + 1) : '';
  const baseName = lastSlash >= 0 ? originalName.slice(lastSlash + 1) : originalName;

  if (bakedExt === 'png') {
    if (/\.png$/i.test(baseName)) return originalName;
  } else if (/\.jpe?g$/i.test(baseName)) {
    return originalName;
  }

  const dot = baseName.lastIndexOf('.');
  const stem = dot > 0 ? baseName.slice(0, dot) : baseName;
  return `${dirPrefix}${stem}.${bakedExt}`;
}

function defaultCreateCanvas(width: number, height: number): BakedCanvasLike {
  return createCanvas2D(width, height, 'bake EXIF orientation');
}

async function encodeCanvas(
  canvas: BakedCanvasLike,
  mimeType: BakedMimeType,
  jpegQuality: number,
): Promise<Blob> {
  return encodeCanvasToBlob(canvas, mimeType, jpegQuality);
}

function assertHashKey(hashKey: string): string {
  if (
    hashKey.length === 0 ||
    hashKey === '.' ||
    hashKey === '..' ||
    hashKey.includes('/') ||
    hashKey.includes('\\') ||
    hashKey.includes('\0')
  ) {
    throw new Error(`Invalid EXIF bake hash key: ${JSON.stringify(hashKey)}`);
  }
  return hashKey;
}

/**
 * Decodes a photo with `imageOrientation: 'none'`, bakes EXIF orientation 2..8
 * into pixel coordinates, encodes in a format-safe container (`.jpg` for JPEG,
 * `.png` otherwise), and writes the result into the VFS overlay at
 * `media/oriented/${hashKey}.${ext}`.
 *
 * Returns `null` when `orientation` is `1` or outside `2..8`.
 */
export async function bakeUprightPhoto(
  file: File,
  options: BakeUprightPhotoOptions,
): Promise<BakedPhotoResult | null> {
  const { orientation, overlay, signal } = options;
  if (!Number.isInteger(orientation) || orientation < 2 || orientation > 8) {
    return null;
  }

  const hashKey = assertHashKey(options.hashKey);
  throwIfAborted(signal);

  const extension = resolveBakedExtension(file.name, options.mimeType ?? file.type);
  const mimeType: BakedMimeType = extension === 'jpg' ? 'image/jpeg' : 'image/png';
  const jpegQuality = options.jpegQuality ?? DEFAULT_JPEG_QUALITY;
  const decode = options.decode ?? ((blob: Blob, opts: ImageBitmapOptions) => decodeRasterBitmap(blob, opts));
  const createCanvas = options.createCanvas ?? defaultCreateCanvas;

  const bitmap = await decode(file, { imageOrientation: 'none' });
  let blob: Blob;
  let width: number;
  let height: number;
  try {
    throwIfAborted(signal);
    const dims = orientedDimensions(bitmap.width, bitmap.height, orientation);
    width = dims.width;
    height = dims.height;
    if (width <= 0 || height <= 0) {
      throw new Error(`Invalid image dimensions for EXIF bake: ${bitmap.width}×${bitmap.height}.`);
    }

    const canvas = createCanvas(width, height);
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Failed to acquire 2D canvas context for EXIF bake.');
      }

      applyExifOrientationTransform(ctx, bitmap.width, bitmap.height, orientation);
      ctx.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height);
      throwIfAborted(signal);

      blob = await encodeCanvas(canvas, mimeType, jpegQuality);
    } finally {
      releaseCanvas2D(canvas as unknown as { width: number; height: number });
    }
  } finally {
    bitmap.close?.();
  }

  throwIfAborted(signal);

  const registeredName = normalizedRegisteredName(file.name, extension);
  const bakedFile = new File([blob], registeredName, {
    type: mimeType,
    lastModified: file.lastModified,
  });
  const effectivePath = assertVfsPath(`media/oriented/${hashKey}.${extension}`);
  await overlay.write(effectivePath, bakedFile, signal);

  return {
    effectivePath,
    file: bakedFile,
    width,
    height,
    extension,
    mimeType,
  };
}
