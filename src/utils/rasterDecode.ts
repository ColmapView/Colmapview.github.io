import { readBlobArrayBuffer } from './readBlobArrayBuffer';
import { createCanvas2D, encodeCanvasToBlob, releaseCanvas2D, type Canvas2DLike } from './canvas2d';
import { isTiffBytes } from './imageDimensions';

export { isTiffBytes };

interface ImageCodecModule {
  default: () => Promise<unknown>;
  decode_tiff: (bytes: Uint8Array) => {
    readonly width: number;
    readonly height: number;
    rgba(): Uint8Array;
    free(): void;
  };
}

let imageCodecInitPromise: Promise<ImageCodecModule> | null = null;

async function ensureImageCodec(): Promise<ImageCodecModule> {
  if (!imageCodecInitPromise) {
    imageCodecInitPromise = (async () => {
      const mod = await import('websfm-core/wasm/imagecodec') as unknown as ImageCodecModule;
      await mod.default();
      return mod;
    })().catch((error: unknown) => {
      imageCodecInitPromise = null;
      throw error;
    });
  }
  return imageCodecInitPromise;
}

/**
 * Check whether a Blob begins with TIFF magic bytes without reading the full file.
 */
export async function isTiffBlob(blob: Blob): Promise<boolean> {
  if (blob.size < 4) return false;
  const buffer = await readBlobArrayBuffer(blob.slice(0, 4));
  return isTiffBytes(new Uint8Array(buffer));
}

export interface DecodeRasterBitmapOptions {
  readonly imageBitmapOptions?: ImageBitmapOptions;
  /** Optional override for unit testing TIFF decoding without instantiating WASM. */
  readonly loadImageCodec?: () => Promise<ImageCodecModule>;
}

function callCreateImageBitmap(
  source: Blob | ImageData,
  options?: ImageBitmapOptions,
): Promise<ImageBitmap> {
  return options === undefined
    ? globalThis.createImageBitmap(source)
    : globalThis.createImageBitmap(source, options);
}

const NON_TIFF_MIME_RE = /^image\/(?:jpeg|png|gif|bmp|webp)$/i;
const NON_TIFF_EXT_RE = /\.(?:jpe?g|png|gif|bmp|webp)$/i;

function isDefinitelyNonTiff(blob: Blob): boolean {
  if (NON_TIFF_MIME_RE.test(blob.type)) return true;
  if (
    (blob.type === '' || blob.type.toLowerCase() === 'application/octet-stream')
    && 'name' in blob
    && typeof (blob as File).name === 'string'
  ) {
    return NON_TIFF_EXT_RE.test((blob as File).name);
  }
  return false;
}

/**
 * Returns false only when the MIME type or filename extension proves the blob is not TIFF.
 */
export function mightBeTiffBlob(blob: Blob): boolean {
  return !isDefinitelyNonTiff(blob);
}

/**
 * Unified raster decoder: sniffs TIFF magic bytes and lazily dispatches to
 * `websfm-core/wasm/imagecodec` so TIFFs decode consistently across Gallery,
 * thumbnails, masks, SfM, 3DGS, and export checks without impacting startup size.
 */
export function decodeRasterBitmap(
  blob: Blob,
  options?: ImageBitmapOptions,
  overrides?: Pick<DecodeRasterBitmapOptions, 'loadImageCodec'>,
): Promise<ImageBitmap> {
  if (isDefinitelyNonTiff(blob)) {
    return callCreateImageBitmap(blob, options);
  }
  return decodePotentialTiffBitmap(blob, options, overrides);
}

async function decodePotentialTiffBitmap(
  blob: Blob,
  options?: ImageBitmapOptions,
  overrides?: Pick<DecodeRasterBitmapOptions, 'loadImageCodec'>,
): Promise<ImageBitmap> {
  const isTiff = await isTiffBlob(blob);
  if (!isTiff) {
    return callCreateImageBitmap(blob, options);
  }

  const codec = await (overrides?.loadImageCodec ? overrides.loadImageCodec() : ensureImageCodec());
  const rawBuffer = await readBlobArrayBuffer(blob);
  const decoded = codec.decode_tiff(new Uint8Array(rawBuffer));
  let rgba: Uint8Array;
  let width: number;
  let height: number;
  try {
    // Read dimensions BEFORE rgba(), which consumes and frees the WASM handle.
    width = decoded.width;
    height = decoded.height;
    rgba = decoded.rgba();
  } catch (error) {
    decoded.free();
    throw error;
  }

  if (width <= 0 || height <= 0 || rgba.byteLength !== width * height * 4) {
    throw new Error(`Invalid decoded TIFF dimensions: ${width}×${height} (${rgba.byteLength} bytes).`);
  }

  // Wrap ArrayBuffer-backed RGBA views zero-copy (preserving offset/length);
  // copy only when backed by a SharedArrayBuffer or other non-ArrayBuffer backing store.
  const clamped = rgba.buffer instanceof ArrayBuffer
    ? new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength)
    : (() => {
        const copy = new Uint8ClampedArray(rgba.byteLength);
        copy.set(rgba);
        return copy;
      })();
  const imageData = new ImageData(clamped, width, height);
  return callCreateImageBitmap(imageData, options);
}

/**
 * Returns a browser-displayable Blob for `file`.
 * Non-TIFF inputs are returned untouched; TIFF/BigTIFF inputs are decoded via WASM
 * and re-encoded losslessly as PNG so `<img>` elements can display them.
 */
export async function decodeRasterToDisplayBlob(
  file: Blob,
  signal?: AbortSignal,
  overrides?: Pick<DecodeRasterBitmapOptions, 'loadImageCodec'>,
): Promise<Blob> {
  signal?.throwIfAborted();
  if (isDefinitelyNonTiff(file)) {
    return file;
  }
  const isTiff = await isTiffBlob(file);
  signal?.throwIfAborted();
  if (!isTiff) {
    return file;
  }

  const bitmap = await decodeRasterBitmap(file, { imageOrientation: 'none' }, overrides);
  let canvas: Canvas2DLike | undefined;
  try {
    signal?.throwIfAborted();
    canvas = createCanvas2D(bitmap.width, bitmap.height, 'display TIFF image');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create a 2D canvas context to display TIFF image.');
    ctx.drawImage(bitmap, 0, 0);
    const blob = await encodeCanvasToBlob(canvas, 'image/png');
    signal?.throwIfAborted();
    return blob;
  } finally {
    bitmap.close();
    if (canvas) {
      releaseCanvas2D(canvas);
    }
  }
}
