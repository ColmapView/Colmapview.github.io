import { describe, it, expect, vi } from 'vitest';
import {
  applyExifOrientationTransform,
  bakeUprightPhoto,
  normalizedRegisteredName,
  orientedDimensions,
  resolveBakedExtension,
  type BakedCanvasLike,
} from './exifBake';
import type { VfsPath, WritableVfsOverlay } from './types';

function makeFakeOverlay(): {
  overlay: WritableVfsOverlay;
  writes: Array<{ path: VfsPath; data: Blob | ArrayBufferView | ReadableStream<Uint8Array> }>;
} {
  const writes: Array<{ path: VfsPath; data: Blob | ArrayBufferView | ReadableStream<Uint8Array> }> = [];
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
      writes.push({ path, data });
      const size = data instanceof Blob ? data.size : 0;
      return { path, size, kind: 'file' };
    },
    remove: async () => {},
    removePrefix: async () => {},
  };
  return { overlay, writes };
}

function makeFakeBitmap(width: number, height: number): { bitmap: ImageBitmap; close: ReturnType<typeof vi.fn> } {
  const close = vi.fn();
  const bitmap = { width, height, close } as unknown as ImageBitmap;
  return { bitmap, close };
}

function applyMatrix(
  m: readonly [number, number, number, number, number, number],
  x: number,
  y: number,
): [number, number] {
  const [a, b, c, d, e, f] = m;
  return [a * x + c * y + e, b * x + d * y + f];
}

describe('orientedDimensions', () => {
  it('preserves dimensions for orientations 1..4 and invalid values', () => {
    for (const o of [0, 1, 2, 3, 4, 9]) {
      expect(orientedDimensions(4000, 3000, o)).toEqual({ width: 4000, height: 3000 });
    }
  });

  it('swaps dimensions for orientations 5..8', () => {
    for (const o of [5, 6, 7, 8]) {
      expect(orientedDimensions(4000, 3000, o)).toEqual({ width: 3000, height: 4000 });
    }
  });
});

describe('applyExifOrientationTransform', () => {
  const W = 400;
  const H = 300;
  const expectedCorners: Record<
    number,
    {
      matrix: [number, number, number, number, number, number];
      tl: [number, number];
      tr: [number, number];
      bl: [number, number];
      br: [number, number];
    }
  > = {
    1: { matrix: [1, 0, 0, 1, 0, 0], tl: [0, 0], tr: [W, 0], bl: [0, H], br: [W, H] },
    2: { matrix: [-1, 0, 0, 1, W, 0], tl: [W, 0], tr: [0, 0], bl: [W, H], br: [0, H] },
    3: { matrix: [-1, 0, 0, -1, W, H], tl: [W, H], tr: [0, H], bl: [W, 0], br: [0, 0] },
    4: { matrix: [1, 0, 0, -1, 0, H], tl: [0, H], tr: [W, H], bl: [0, 0], br: [W, 0] },
    5: { matrix: [0, 1, 1, 0, 0, 0], tl: [0, 0], tr: [0, W], bl: [H, 0], br: [H, W] },
    6: { matrix: [0, 1, -1, 0, H, 0], tl: [H, 0], tr: [H, W], bl: [0, 0], br: [0, W] },
    7: { matrix: [0, -1, -1, 0, H, W], tl: [H, W], tr: [H, 0], bl: [0, W], br: [0, 0] },
    8: { matrix: [0, -1, 1, 0, 0, W], tl: [0, W], tr: [0, 0], bl: [H, W], br: [H, 0] },
  };

  for (const orientation of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`maps all 4 corners correctly for EXIF orientation ${orientation}`, () => {
      let captured: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
      const ctx = {
        transform: vi.fn((a: number, b: number, c: number, d: number, e: number, f: number) => {
          captured = [a, b, c, d, e, f];
        }),
      } as unknown as CanvasRenderingContext2D;

      applyExifOrientationTransform(ctx, W, H, orientation);

      const expected = expectedCorners[orientation];
      expect(captured).toEqual(expected.matrix);
      expect(applyMatrix(captured, 0, 0)).toEqual(expected.tl);
      expect(applyMatrix(captured, W, 0)).toEqual(expected.tr);
      expect(applyMatrix(captured, 0, H)).toEqual(expected.bl);
      expect(applyMatrix(captured, W, H)).toEqual(expected.br);
    });
  }
});

describe('resolveBakedExtension', () => {
  it('returns jpg for JPEG extensions and MIME types', () => {
    expect(resolveBakedExtension('photo.jpg')).toBe('jpg');
    expect(resolveBakedExtension('photo.JPEG')).toBe('jpg');
    expect(resolveBakedExtension('blob', 'image/jpeg')).toBe('jpg');
    expect(resolveBakedExtension('blob', 'IMAGE/JPEG; charset=utf-8')).toBe('jpg');
  });

  it('returns png for non-JPEG formats to preserve losslessness and alpha', () => {
    expect(resolveBakedExtension('photo.png', 'image/png')).toBe('png');
    expect(resolveBakedExtension('photo.webp', 'image/webp')).toBe('png');
    expect(resolveBakedExtension('scan.tif', 'image/tiff')).toBe('png');
    expect(resolveBakedExtension('scan.TIFF', 'image/tiff')).toBe('png');
    expect(resolveBakedExtension('image.bmp', 'image/bmp')).toBe('png');
    expect(resolveBakedExtension('unknown')).toBe('png');
  });
});

describe('normalizedRegisteredName', () => {
  it('replaces non-png extensions with .png when bakedExt is png', () => {
    expect(normalizedRegisteredName('scan.tif', 'png')).toBe('scan.png');
    expect(normalizedRegisteredName('scan.TIFF', 'png')).toBe('scan.png');
    expect(normalizedRegisteredName('shot.webp', 'png')).toBe('shot.png');
    expect(normalizedRegisteredName('already.png', 'png')).toBe('already.png');
    expect(normalizedRegisteredName('already.PNG', 'png')).toBe('already.PNG');
    expect(normalizedRegisteredName('images/scan.tif', 'png')).toBe('images/scan.png');
    expect(normalizedRegisteredName('dir.v1/photo', 'png')).toBe('dir.v1/photo.png');
  });

  it('keeps .jpg/.jpeg extensions when bakedExt is jpg', () => {
    expect(normalizedRegisteredName('photo.jpg', 'jpg')).toBe('photo.jpg');
    expect(normalizedRegisteredName('photo.jpeg', 'jpg')).toBe('photo.jpeg');
    expect(normalizedRegisteredName('photo.JPG', 'jpg')).toBe('photo.JPG');
    expect(normalizedRegisteredName('photo.bin', 'jpg')).toBe('photo.jpg');
  });
});

describe('bakeUprightPhoto', () => {
  it('returns null without decoding or writing for orientation 1 or invalid values', async () => {
    const { overlay, writes } = makeFakeOverlay();
    const decode = vi.fn();
    const file = new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' });

    for (const orientation of [1, 0, -1, 9, Number.NaN, 2.5]) {
      const result = await bakeUprightPhoto(file, {
        orientation,
        overlay,
        hashKey: 'abc123',
        decode,
      });
      expect(result).toBeNull();
    }
    expect(decode).not.toHaveBeenCalled();
    expect(writes).toHaveLength(0);
  });

  it('bakes JPEG orientation 6 to media/oriented/<hash>.jpg with imageOrientation none and quality 0.95', async () => {
    const { overlay, writes } = makeFakeOverlay();
    const { bitmap, close } = makeFakeBitmap(400, 300);
    const decode = vi.fn(async () => bitmap);
    const transform = vi.fn();
    const drawImage = vi.fn();
    const convertToBlob = vi.fn(async () => new Blob([new Uint8Array([0xff, 0xd8])], { type: 'image/jpeg' }));
    const createCanvas = vi.fn(
      (width: number, height: number): BakedCanvasLike => ({
        width,
        height,
        getContext: () => ({ transform, drawImage }) as unknown as OffscreenCanvasRenderingContext2D,
        convertToBlob,
      }),
    );

    const file = new File([new Uint8Array([1, 2, 3])], 'portrait.JPEG', {
      type: 'image/jpeg',
      lastModified: 1234,
    });
    const result = await bakeUprightPhoto(file, {
      orientation: 6,
      overlay,
      hashKey: 'deadbeef',
      decode,
      createCanvas,
    });

    expect(decode).toHaveBeenCalledWith(file, { imageOrientation: 'none' });
    expect(createCanvas).toHaveBeenCalledWith(300, 400);
    expect(transform).toHaveBeenCalledWith(0, 1, -1, 0, 300, 0);
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 400, 300);
    expect(convertToBlob).toHaveBeenCalledWith({ type: 'image/jpeg', quality: 0.95 });
    expect(close).toHaveBeenCalledTimes(1);

    expect(result).not.toBeNull();
    expect(result!.effectivePath).toBe('media/oriented/deadbeef.jpg');
    expect(result!.extension).toBe('jpg');
    expect(result!.mimeType).toBe('image/jpeg');
    expect(result!.width).toBe(300);
    expect(result!.height).toBe(400);
    expect(result!.file.name).toBe('portrait.JPEG');
    expect(result!.file.lastModified).toBe(1234);
    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe('media/oriented/deadbeef.jpg');
  });

  it('bakes TIFF/WebP/PNG orientation to lossless PNG and normalizes the filename', async () => {
    const { overlay, writes } = makeFakeOverlay();
    const { bitmap, close } = makeFakeBitmap(200, 100);
    const decode = vi.fn(async () => bitmap);
    const transform = vi.fn();
    const drawImage = vi.fn();
    const convertToBlob = vi.fn(async () => new Blob([new Uint8Array([0x89, 0x50])], { type: 'image/png' }));
    const createCanvas = vi.fn(
      (width: number, height: number): BakedCanvasLike => ({
        width,
        height,
        getContext: () => ({ transform, drawImage }) as unknown as OffscreenCanvasRenderingContext2D,
        convertToBlob,
      }),
    );

    const file = new File([new Uint8Array([0x49, 0x49, 0x2a, 0x00])], 'frames/scan.tif', {
      type: 'image/tiff',
    });
    const result = await bakeUprightPhoto(file, {
      orientation: 8,
      overlay,
      hashKey: 'tiffkey',
      decode,
      createCanvas,
    });

    expect(createCanvas).toHaveBeenCalledWith(100, 200);
    expect(transform).toHaveBeenCalledWith(0, -1, 1, 0, 0, 200);
    expect(convertToBlob).toHaveBeenCalledWith({ type: 'image/png' });
    expect(close).toHaveBeenCalledTimes(1);

    expect(result!.effectivePath).toBe('media/oriented/tiffkey.png');
    expect(result!.extension).toBe('png');
    expect(result!.mimeType).toBe('image/png');
    expect(result!.file.name).toBe('frames/scan.png');
    expect(writes[0].path).toBe('media/oriented/tiffkey.png');
  });

  it('falls back to HTML canvas toBlob when convertToBlob is unavailable', async () => {
    const { overlay } = makeFakeOverlay();
    const { bitmap } = makeFakeBitmap(10, 20);
    const toBlob = vi.fn((cb: BlobCallback) => {
      cb(new Blob([new Uint8Array([1])], { type: 'image/png' }));
    });
    const createCanvas = vi.fn(
      (width: number, height: number): BakedCanvasLike => ({
        width,
        height,
        getContext: () => ({ transform: vi.fn(), drawImage: vi.fn() }) as unknown as CanvasRenderingContext2D,
        toBlob,
      }),
    );

    const file = new File([new Uint8Array([1])], 'pic.webp', { type: 'image/webp' });
    const result = await bakeUprightPhoto(file, {
      orientation: 3,
      overlay,
      hashKey: 'webpkey',
      decode: async () => bitmap,
      createCanvas,
    });

    expect(toBlob).toHaveBeenCalledTimes(1);
    expect(result!.file.name).toBe('pic.png');
  });

  it('closes bitmap on encode failure and rejects invalid hashKey', async () => {
    const { overlay } = makeFakeOverlay();
    const { bitmap, close } = makeFakeBitmap(10, 10);
    const file = new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' });

    await expect(
      bakeUprightPhoto(file, {
        orientation: 3,
        overlay,
        hashKey: '../escape',
        decode: async () => bitmap,
      }),
    ).rejects.toThrow(/hash key/i);

    await expect(
      bakeUprightPhoto(file, {
        orientation: 3,
        overlay,
        hashKey: 'ok',
        decode: async () => bitmap,
        createCanvas: (width, height) => ({
          width,
          height,
          getContext: () => ({ transform: vi.fn(), drawImage: vi.fn() }) as unknown as OffscreenCanvasRenderingContext2D,
          convertToBlob: async () => {
            throw new Error('encode boom');
          },
        }),
      }),
    ).rejects.toThrow('encode boom');

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('respects AbortSignal before writing', async () => {
    const { overlay, writes } = makeFakeOverlay();
    const controller = new AbortController();
    controller.abort();
    const file = new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' });

    await expect(
      bakeUprightPhoto(file, {
        orientation: 6,
        overlay,
        hashKey: 'aborted',
        signal: controller.signal,
        decode: vi.fn(),
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(writes).toHaveLength(0);
  });
});
