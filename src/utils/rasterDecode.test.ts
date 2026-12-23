import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildImageBitmap } from '../test/builders';
import { decodeRasterBitmap, decodeRasterToDisplayBlob, isTiffBlob, isTiffBytes, mightBeTiffBlob } from './rasterDecode';

const TIFF_LE_42 = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
const TIFF_BE_42 = new Uint8Array([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08]);
const TIFF_LE_43 = new Uint8Array([0x49, 0x49, 0x2b, 0x00, 0x08, 0x00, 0x00, 0x00]);
const TIFF_BE_43 = new Uint8Array([0x4d, 0x4d, 0x00, 0x2b, 0x00, 0x00, 0x00, 0x08]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

class FakeImageData {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;

  constructor(data: Uint8ClampedArray, width: number, height: number) {
    this.data = data;
    this.width = width;
    this.height = height;
  }
}

describe('isTiffBytes', () => {
  it('recognizes classic and BigTIFF headers in both endiannesses', () => {
    expect(isTiffBytes(TIFF_LE_42)).toBe(true);
    expect(isTiffBytes(TIFF_BE_42)).toBe(true);
    expect(isTiffBytes(TIFF_LE_43)).toBe(true);
    expect(isTiffBytes(TIFF_BE_43)).toBe(true);
  });

  it('rejects JPEG, PNG, wrong magic numbers, and short buffers', () => {
    expect(isTiffBytes(JPEG_BYTES)).toBe(false);
    expect(isTiffBytes(PNG_BYTES)).toBe(false);
    expect(isTiffBytes(new Uint8Array([0x49, 0x49, 0x2c, 0x00]))).toBe(false);
    expect(isTiffBytes(new Uint8Array([0x4d, 0x4d, 0x00, 0x2c]))).toBe(false);
    expect(isTiffBytes(new Uint8Array([0x49, 0x4d, 0x2a, 0x00]))).toBe(false);
    expect(isTiffBytes(new Uint8Array([]))).toBe(false);
    expect(isTiffBytes(new Uint8Array([0x49]))).toBe(false);
    expect(isTiffBytes(new Uint8Array([0x49, 0x49]))).toBe(false);
    expect(isTiffBytes(new Uint8Array([0x49, 0x49, 0x2a]))).toBe(false);
  });
});

describe('isTiffBlob', () => {
  it('detects TIFF blobs and reads only the first 4 bytes', async () => {
    const blob = new NodeBlob([TIFF_LE_42]);
    const fullReadSpy = vi.spyOn(blob, 'arrayBuffer');
    const sliceSpy = vi.spyOn(blob, 'slice');

    await expect(isTiffBlob(blob as unknown as Blob)).resolves.toBe(true);
    expect(sliceSpy).toHaveBeenCalledWith(0, 4);
    expect(fullReadSpy).not.toHaveBeenCalled();

    await expect(isTiffBlob(new Blob([TIFF_BE_42]))).resolves.toBe(true);
    await expect(isTiffBlob(new Blob([TIFF_LE_43]))).resolves.toBe(true);
    await expect(isTiffBlob(new Blob([TIFF_BE_43]))).resolves.toBe(true);
  });

  it('returns false for non-TIFF and undersized blobs', async () => {
    await expect(isTiffBlob(new Blob([JPEG_BYTES]))).resolves.toBe(false);
    await expect(isTiffBlob(new Blob([PNG_BYTES]))).resolves.toBe(false);
    await expect(isTiffBlob(new Blob([new Uint8Array([0x49, 0x49, 0x2a])]))).resolves.toBe(false);
    await expect(isTiffBlob(new Blob([]))).resolves.toBe(false);
  });
});

describe('decodeRasterBitmap', () => {
  const createImageBitmapMock = vi.fn();

  beforeEach(() => {
    createImageBitmapMock.mockReset();
    vi.stubGlobal('createImageBitmap', createImageBitmapMock);
    vi.stubGlobal('ImageData', FakeImageData);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('forwards non-TIFF blobs directly to createImageBitmap without loading imagecodec', async () => {
    const bitmap = buildImageBitmap({ width: 10, height: 8 });
    createImageBitmapMock.mockResolvedValue(bitmap);
    const loadImageCodec = vi.fn();
    const blob = new Blob([PNG_BYTES], { type: 'image/png' });

    await expect(decodeRasterBitmap(blob, undefined, { loadImageCodec })).resolves.toBe(bitmap);
    expect(loadImageCodec).not.toHaveBeenCalled();
    expect(createImageBitmapMock).toHaveBeenCalledExactlyOnceWith(blob);

    const options: ImageBitmapOptions = { imageOrientation: 'none', premultiplyAlpha: 'none' };
    await expect(decodeRasterBitmap(blob, options, { loadImageCodec })).resolves.toBe(bitmap);
    expect(loadImageCodec).not.toHaveBeenCalled();
    expect(createImageBitmapMock).toHaveBeenLastCalledWith(blob, options);
  });

  it('reads width and height before rgba() and wraps ArrayBuffer-backed RGBA zero-copy', async () => {
    const bitmap = buildImageBitmap({ width: 2, height: 1 });
    createImageBitmapMock.mockResolvedValue(bitmap);
    const callOrder: string[] = [];
    const free = vi.fn(() => callOrder.push('free'));
    const backing = new Uint8Array([99, 255, 0, 0, 255, 0, 255, 0, 128, 88]);
    const sourceRgba = backing.subarray(1, 9);
    let consumed = false;

    const decodeTiff = vi.fn(() => ({
      get width() {
        callOrder.push('width');
        if (consumed) throw new Error('use after rgba()');
        return 2;
      },
      get height() {
        callOrder.push('height');
        if (consumed) throw new Error('use after rgba()');
        return 1;
      },
      rgba() {
        callOrder.push('rgba');
        consumed = true;
        return sourceRgba;
      },
      free,
    }));

    const loadImageCodec = vi.fn(async () => ({
      default: async () => undefined,
      decode_tiff: decodeTiff,
    }));

    const blob = new Blob([TIFF_LE_42], { type: 'image/tiff' });
    const options: ImageBitmapOptions = { imageOrientation: 'none' };

    const result = await decodeRasterBitmap(blob, options, { loadImageCodec });
    expect(result).toBe(bitmap);
    expect(loadImageCodec).toHaveBeenCalledOnce();
    expect(decodeTiff).toHaveBeenCalledWith(TIFF_LE_42);
    expect(callOrder).toEqual(['width', 'height', 'rgba']);
    expect(free).not.toHaveBeenCalled();

    const [imageData, passedOptions] = createImageBitmapMock.mock.calls[0] as [FakeImageData, ImageBitmapOptions];
    expect(imageData).toBeInstanceOf(FakeImageData);
    expect(imageData.width).toBe(2);
    expect(imageData.height).toBe(1);
    expect(Array.from(imageData.data)).toEqual([255, 0, 0, 255, 0, 255, 0, 128]);
    expect(imageData.data.buffer).toBe(backing.buffer);
    expect(imageData.data.byteOffset).toBe(1);
    expect(imageData.data.byteLength).toBe(8);
    expect(passedOptions).toEqual(options);
  });

  it('skips TIFF sniffing for application/octet-stream files with known non-TIFF extensions', async () => {
    const bitmap = buildImageBitmap({ width: 4, height: 4 });
    createImageBitmapMock.mockResolvedValue(bitmap);
    const loadImageCodec = vi.fn();
    const file = new File([JPEG_BYTES], 'photo.jpg', { type: 'application/octet-stream' });

    expect(mightBeTiffBlob(file)).toBe(false);
    await expect(decodeRasterBitmap(file, undefined, { loadImageCodec })).resolves.toBe(bitmap);
    expect(loadImageCodec).not.toHaveBeenCalled();
    expect(createImageBitmapMock).toHaveBeenCalledExactlyOnceWith(file);
  });

  it('copies SharedArrayBuffer-backed RGBA views before constructing ImageData', async () => {
    const bitmap = buildImageBitmap({ width: 1, height: 1 });
    createImageBitmapMock.mockResolvedValue(bitmap);
    const shared = new SharedArrayBuffer(4);
    const sourceRgba = new Uint8Array(shared);
    sourceRgba.set([10, 20, 30, 255]);
    const loadImageCodec = vi.fn(async () => ({
      default: async () => undefined,
      decode_tiff: () => ({
        width: 1,
        height: 1,
        rgba: () => sourceRgba,
        free: vi.fn(),
      }),
    }));

    await expect(
      decodeRasterBitmap(new Blob([TIFF_LE_42], { type: 'image/tiff' }), undefined, { loadImageCodec }),
    ).resolves.toBe(bitmap);

    const [imageData] = createImageBitmapMock.mock.calls[0] as [FakeImageData];
    expect(imageData.data.buffer).toBeInstanceOf(ArrayBuffer);
    expect(imageData.data.buffer).not.toBe(shared);
    expect(Array.from(imageData.data)).toEqual([10, 20, 30, 255]);
  });

  it('decodeRasterToDisplayBlob returns non-TIFF blobs untouched and converts TIFF to PNG', async () => {
    const pngFile = new File([PNG_BYTES], 'photo.png', { type: 'application/octet-stream' });
    const loadImageCodec = vi.fn();
    await expect(decodeRasterToDisplayBlob(pngFile, undefined, { loadImageCodec })).resolves.toBe(pngFile);
    expect(loadImageCodec).not.toHaveBeenCalled();

    const close = vi.fn();
    createImageBitmapMock.mockResolvedValue({ width: 2, height: 2, close });
    const pngOut = new Blob([PNG_BYTES], { type: 'image/png' });
    const drawImage = vi.fn();
    const convertToBlob = vi.fn(async () => pngOut);
    vi.stubGlobal('OffscreenCanvas', class {
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
      }
      getContext() {
        return { drawImage };
      }
      convertToBlob = convertToBlob;
    });

    const tiffCodec = vi.fn(async () => ({
      default: async () => undefined,
      decode_tiff: () => ({
        width: 2,
        height: 2,
        rgba: () => new Uint8Array(16),
        free: vi.fn(),
      }),
    }));

    const tiffFile = new File([TIFF_LE_42], 'scan.tif', { type: 'image/tiff' });
    await expect(decodeRasterToDisplayBlob(tiffFile, undefined, { loadImageCodec: tiffCodec })).resolves.toBe(pngOut);
    expect(tiffCodec).toHaveBeenCalledOnce();
    expect(drawImage).toHaveBeenCalledOnce();
    expect(convertToBlob).toHaveBeenCalledWith({ type: 'image/png' });
    expect(close).toHaveBeenCalledOnce();
  });

  it('calls decoded.free() when rgba() throws', async () => {
    const free = vi.fn();
    const failure = new Error('codec decode failure');
    const loadImageCodec = vi.fn(async () => ({
      default: async () => undefined,
      decode_tiff: () => ({
        width: 2,
        height: 2,
        rgba() {
          throw failure;
        },
        free,
      }),
    }));

    await expect(
      decodeRasterBitmap(new Blob([TIFF_BE_42]), undefined, { loadImageCodec }),
    ).rejects.toBe(failure);

    expect(free).toHaveBeenCalledOnce();
    expect(createImageBitmapMock).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'zero width', width: 0, height: 2, byteLength: 0 },
    { label: 'negative height', width: 2, height: -1, byteLength: 0 },
    { label: 'truncated RGBA buffer', width: 2, height: 2, byteLength: 15 },
    { label: 'oversized RGBA buffer', width: 2, height: 2, byteLength: 20 },
  ])('rejects invalid decoded TIFF output ($label)', async ({ width, height, byteLength }) => {
    const loadImageCodec = vi.fn(async () => ({
      default: async () => undefined,
      decode_tiff: () => ({
        width,
        height,
        rgba: () => new Uint8Array(byteLength),
        free: vi.fn(),
      }),
    }));

    await expect(
      decodeRasterBitmap(new Blob([TIFF_LE_43]), undefined, { loadImageCodec }),
    ).rejects.toThrow(/Invalid decoded TIFF dimensions/);

    expect(createImageBitmapMock).not.toHaveBeenCalled();
  });
});
