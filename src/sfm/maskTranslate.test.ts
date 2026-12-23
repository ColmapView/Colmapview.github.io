import { afterEach, describe, expect, it, vi } from 'vitest';
import { maskPixelsToWebSfmLut, translateMaskToWebSfmLut } from './maskTranslate';

function rgbaPixels(pixels: readonly (readonly [number, number, number, number])[]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(pixels.length * 4);
  for (let i = 0; i < pixels.length; i++) {
    out[i * 4] = pixels[i][0];
    out[i * 4 + 1] = pixels[i][1];
    out[i * 4 + 2] = pixels[i][2];
    out[i * 4 + 3] = pixels[i][3];
  }
  return out;
}

describe('maskPixelsToWebSfmLut', () => {
  it('converts COLMAP polarity (0=excluded, 255=keep) to WebSfM polarity (1=excluded, 0=valid)', () => {
    const rgba = rgbaPixels([
      [0, 0, 0, 255],
      [127, 127, 127, 255],
      [128, 128, 128, 255],
      [255, 255, 255, 255],
    ]);

    const lut = maskPixelsToWebSfmLut(rgba, 2, 2, {
      role: 'validity',
      invert: false,
    });

    expect(Array.from(lut)).toEqual([1, 1, 0, 0]);
  });

  it('supports foreground role with invert=false and invert=true', () => {
    const rgba = rgbaPixels([
      [0, 0, 0, 255],
      [255, 255, 255, 255],
    ]);

    expect(
      Array.from(maskPixelsToWebSfmLut(rgba, 2, 1, { role: 'foreground', invert: false })),
    ).toEqual([1, 0]);

    expect(
      Array.from(maskPixelsToWebSfmLut(rgba, 2, 1, { role: 'foreground', invert: true })),
    ).toEqual([0, 1]);
  });

  it('flips polarity for ignore masks', () => {
    const rgba = rgbaPixels([
      [0, 0, 0, 255],
      [255, 255, 255, 255],
    ]);

    const lut = maskPixelsToWebSfmLut(rgba, 2, 1, {
      role: 'ignore',
      invert: false,
    });

    // In an ignore mask, white (255) is excluded (1) and black (0) is kept (0).
    expect(Array.from(lut)).toEqual([0, 1]);

    // XOR polarity: invert=true on ignore mask matches validity (black=excluded, white=kept).
    const invertedIgnore = maskPixelsToWebSfmLut(rgba, 2, 1, {
      role: 'ignore',
      invert: true,
    });
    expect(Array.from(invertedIgnore)).toEqual([1, 0]);
  });

  it('reads the alpha channel when channel="alpha"', () => {
    const rgba = rgbaPixels([
      [255, 255, 255, 0],
      [0, 0, 0, 255],
      [100, 100, 100, 64],
      [100, 100, 100, 200],
    ]);
    const lut = maskPixelsToWebSfmLut(rgba, 2, 2, {
      role: 'validity',
      invert: false,
      channel: 'alpha',
    });
    expect(Array.from(lut)).toEqual([1, 0, 1, 0]);
  });

  it('flips polarity when invert is true on a validity mask', () => {
    const rgba = rgbaPixels([
      [0, 0, 0, 255],
      [200, 200, 200, 255],
      [127, 127, 127, 255],
      [128, 128, 128, 255],
    ]);

    const lut = maskPixelsToWebSfmLut(rgba, 4, 1, {
      role: 'validity',
      invert: true,
    });

    // 255-0=255 (>=128 -> 0), 255-200=55 (<128 -> 1), 255-127=128 (>=128 -> 0), 255-128=127 (<128 -> 1)
    expect(Array.from(lut)).toEqual([0, 1, 0, 1]);
  });

  it('applies BT.709 binary-luminance thresholding before flipping', () => {
    // Pure red (255,0,0): luma = 54.1875 <= 127.5 -> 0
    // Pure green (0,255,0): luma = 182.427 > 127.5 -> 255
    // Pure blue (0,0,255): luma = 18.3855 <= 127.5 -> 0
    // Mid bright (128,128,128): luma = 128.0 > 127.5 -> 255
    const rgba = rgbaPixels([
      [255, 0, 0, 255],
      [0, 255, 0, 255],
      [0, 0, 255, 255],
      [128, 128, 128, 255],
    ]);

    expect(
      Array.from(
        maskPixelsToWebSfmLut(rgba, 2, 2, {
          role: 'foreground',
          invert: false,
          normalization: 'binary-luminance',
        }),
      ),
    ).toEqual([1, 0, 1, 0]);

    expect(
      Array.from(
        maskPixelsToWebSfmLut(rgba, 2, 2, {
          role: 'ignore',
          invert: false,
          normalization: 'binary-luminance',
        }),
      ),
    ).toEqual([0, 1, 0, 1]);
  });

  it('rejects invalid dimensions or undersized RGBA buffers', () => {
    expect(() =>
      maskPixelsToWebSfmLut(new Uint8ClampedArray(16), 0, 2, { role: 'validity', invert: false }),
    ).toThrow(/Invalid mask dimensions/);

    expect(() =>
      maskPixelsToWebSfmLut(new Uint8ClampedArray(8), 2, 2, { role: 'validity', invert: false }),
    ).toThrow(/RGBA buffer too small/);
  });
});

describe('translateMaskToWebSfmLut', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(['label', 'unknown'] as const)(
    'skips %s masks without decoding',
    async (role) => {
      const decode = vi.fn();
      const result = await translateMaskToWebSfmLut(new Blob([new Uint8Array([1, 2, 3])]), {
        width: 4,
        height: 4,
        role,
        invert: false,
        decode,
      });

      expect(result.lut).toBeNull();
      expect(result.skippedReason).toMatch(/Skipping .* mask \(unverified role for SfM\)\./);
      expect(result.skippedReason).toContain(role);
      expect(decode).not.toHaveBeenCalled();
    },
  );

  it('decodes, draws resized onto OffscreenCanvas, translates polarity, and closes bitmap', async () => {
    const close = vi.fn();
    const fakeBitmap = { width: 8, height: 8, close } as unknown as ImageBitmap;
    const decode = vi.fn(async () => fakeBitmap);

    const drawImage = vi.fn();
    const sampleData = rgbaPixels([
      [0, 0, 0, 255],
      [255, 255, 255, 255],
      [255, 255, 255, 255],
      [0, 0, 0, 255],
    ]);
    const getImageData = vi.fn(() => ({ data: sampleData }));
    const fakeCtx = {
      imageSmoothingEnabled: true,
      drawImage,
      getImageData,
    };

    class MockOffscreenCanvas {
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
      }
      getContext() {
        return fakeCtx;
      }
    }

    vi.stubGlobal('OffscreenCanvas', MockOffscreenCanvas);

    const result = await translateMaskToWebSfmLut(new Blob([new Uint8Array([0x89, 0x50])]), {
      width: 2,
      height: 2,
      role: 'validity',
      invert: false,
      decode,
    });

    expect(decode).toHaveBeenCalledTimes(1);
    expect(fakeCtx.imageSmoothingEnabled).toBe(false);
    expect(drawImage).toHaveBeenCalledWith(fakeBitmap, 0, 0, 2, 2);
    expect(getImageData).toHaveBeenCalledWith(0, 0, 2, 2);
    expect(Array.from(result.lut!)).toEqual([1, 0, 0, 1]);
    expect(result.skippedReason).toBeUndefined();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes bitmap when aborted after decode', async () => {
    const controller = new AbortController();
    const close = vi.fn();
    const fakeBitmap = { width: 2, height: 2, close } as unknown as ImageBitmap;
    const decode = vi.fn(async () => {
      controller.abort(new DOMException('Cancelled', 'AbortError'));
      return fakeBitmap;
    });

    await expect(
      translateMaskToWebSfmLut(new Blob([new Uint8Array([1])]), {
        width: 2,
        height: 2,
        role: 'validity',
        invert: false,
        signal: controller.signal,
        decode,
      }),
    ).rejects.toThrow();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('applies EXIF orientation transform for orientation-1 external masks when photoOrientation is 2..8', async () => {
    const close = vi.fn();
    const fakeBitmap = { width: 4, height: 2, close } as unknown as ImageBitmap;
    const decode = vi.fn(async () => fakeBitmap);

    const transform = vi.fn();
    const drawImage = vi.fn();
    const getImageData = vi.fn(() => ({
      data: rgbaPixels(Array.from({ length: 8 }, () => [255, 255, 255, 255] as const)),
    }));
    const fakeCtx = {
      imageSmoothingEnabled: true,
      transform,
      drawImage,
      getImageData,
    };

    const canvases: MockOffscreenCanvas[] = [];
    class MockOffscreenCanvas {
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
        canvases.push(this);
      }
      getContext() {
        return fakeCtx;
      }
    }
    vi.stubGlobal('OffscreenCanvas', MockOffscreenCanvas);

    // Upright photo is 2x4 (width=2, height=4) with orientation=6 (90 deg CW).
    // External mask has orientation=1 so it must be transformed from (4,2) -> (2,4).
    await translateMaskToWebSfmLut(new Blob([new Uint8Array([0x89, 0x50])]), {
      width: 2,
      height: 4,
      role: 'validity',
      invert: false,
      photoOrientation: 6,
      maskOrientation: 1,
      decode,
    });

    expect(transform).toHaveBeenCalledWith(0, 1, -1, 0, 2, 0);
    expect(drawImage).toHaveBeenCalledWith(fakeBitmap, 0, 0, 4, 2);
    // Temporary canvas must be released.
    expect(canvases[0].width).toBe(0);
    expect(canvases[0].height).toBe(0);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('does not rotate an already-upright orientation-1 mask for swapped photoOrientation 5..8', async () => {
    const close = vi.fn();
    const fakeBitmap = { width: 2, height: 4, close } as unknown as ImageBitmap;
    const decode = vi.fn(async () => fakeBitmap);
    const transform = vi.fn();
    const drawImage = vi.fn();
    const fakeCtx = {
      imageSmoothingEnabled: true,
      transform,
      drawImage,
      getImageData: vi.fn(() => ({
        data: rgbaPixels(Array.from({ length: 8 }, () => [255, 255, 255, 255] as const)),
      })),
    };
    vi.stubGlobal('OffscreenCanvas', class {
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
      }
      getContext() {
        return fakeCtx;
      }
    });

    await translateMaskToWebSfmLut(new Blob([new Uint8Array([0x89, 0x50])]), {
      width: 2,
      height: 4,
      role: 'validity',
      invert: false,
      photoOrientation: 6,
      maskOrientation: 1,
      decode,
    });

    expect(transform).not.toHaveBeenCalled();
    expect(drawImage).toHaveBeenCalledWith(fakeBitmap, 0, 0, 2, 4);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('applies mask EXIF orientation when applyMaskOrientation is true (WASM TIFF masks)', async () => {
    const close = vi.fn();
    const fakeBitmap = { width: 4, height: 2, close } as unknown as ImageBitmap;
    const decode = vi.fn(async () => fakeBitmap);
    const transform = vi.fn();
    const drawImage = vi.fn();
    const fakeCtx = {
      imageSmoothingEnabled: true,
      transform,
      drawImage,
      getImageData: vi.fn(() => ({
        data: rgbaPixels(Array.from({ length: 8 }, () => [255, 255, 255, 255] as const)),
      })),
    };
    vi.stubGlobal('OffscreenCanvas', class {
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
      }
      getContext() {
        return fakeCtx;
      }
    });

    await translateMaskToWebSfmLut(new Blob([new Uint8Array([0x49, 0x49, 0x2a, 0x00])]), {
      width: 2,
      height: 4,
      role: 'validity',
      invert: false,
      photoOrientation: 1,
      maskOrientation: 6,
      applyMaskOrientation: true,
      decode,
    });

    expect(transform).toHaveBeenCalledWith(0, 1, -1, 0, 2, 0);
    expect(drawImage).toHaveBeenCalledWith(fakeBitmap, 0, 0, 4, 2);
    expect(close).toHaveBeenCalledTimes(1);
  });
});
