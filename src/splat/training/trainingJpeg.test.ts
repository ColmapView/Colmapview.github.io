import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildImageBitmap } from '../../test/builders/browserFakes';
import { buildBinaryFile } from '../../test/builders/fileFakes';

const original = { width: 4946, height: 3286 };
const quarter = { width: 1237, height: 822 };

async function photoDecoder() {
  // Each worker gets its own capability cache.
  vi.resetModules();
  const { createTrainingBitmap } = await import('./trainingJpeg');
  const file = buildBinaryFile('photo.jpg', 'jpeg');
  const frame = { displayWidth: 2473, displayHeight: 1643, close: vi.fn() };
  const supported = vi.fn(async () => true);
  const close = vi.fn(), decode = vi.fn(async () => ({ complete: true, image: frame }));
  vi.stubGlobal('ImageDecoder', class {
    static isTypeSupported = supported;
    decode = decode;
    close = close;
  });
  const fromFrame = buildImageBitmap(quarter), fromFile = buildImageBitmap(quarter);
  const resize = vi.fn(async (source: unknown) => source === file ? fromFile : fromFrame);
  vi.stubGlobal('createImageBitmap', resize);
  const load = (size = original, target = quarter) => createTrainingBitmap(file, size, target, true);
  return { load, supported, decode, close, frame, resize, fromFrame, fromFile };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('training JPEG reduction', () => {
  it('allows a rounded quarter but not a larger target or a half-pixel source boundary', async () => {
    const { load, fromFrame, fromFile, close, frame } = await photoDecoder();
    expect(await load(original, { ...quarter, width: 1238 })).toBe(fromFile);
    expect(await load(original, { ...quarter, height: 823 })).toBe(fromFile);
    expect(await load({ ...original, height: 3287 })).toBe(fromFile);
    expect(await load()).toBe(fromFrame);
    expect(frame.close).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it('keeps using the File without a second decode when the browser ignores the requested size', async () => {
    const { load, fromFile, close, frame } = await photoDecoder();
    frame.displayHeight = original.height;
    expect(await load()).toBe(fromFile);
    expect(await load()).toBe(fromFile);
    expect(frame.close).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it('uses the File when WebCodecs cannot decode JPEG', async () => {
    const { load, supported, fromFile, decode } = await photoDecoder();
    supported.mockResolvedValue(false);
    expect(await load()).toBe(fromFile);
    expect(decode).not.toHaveBeenCalled();
  });

  it('recovers from a bad frame or unsupported VideoFrame resize without leaking either resource', async () => {
    const { load, fromFile, resize, decode, close, frame } = await photoDecoder();
    decode.mockRejectedValueOnce(new DOMException('Bad JPEG', 'EncodingError'));
    expect(await load()).toBe(fromFile);
    resize.mockRejectedValueOnce(new TypeError('Unsupported source'));
    expect(await load()).toBe(fromFile);
    expect(close).toHaveBeenCalledTimes(2);
    expect(frame.close).toHaveBeenCalledOnce();
  });

  it.each([new DOMException('Cancelled', 'AbortError'), new Error('Unexpected failure')])(
    'propagates %s instead of retrying the photo', async error => {
      const { load, resize, close, frame } = await photoDecoder();
      resize.mockRejectedValueOnce(error);
      await expect(load()).rejects.toBe(error);
      expect(frame.close).toHaveBeenCalledOnce();
      expect(close).toHaveBeenCalledOnce();
    },
  );

  it.each([new TypeError('Resize unsupported'), new DOMException('Not supported', 'NotSupportedError')])(
    'falls back to plain createImageBitmap(file) when resize options throw %s', async error => {
      vi.resetModules();
      const { createTrainingBitmap } = await import('./trainingJpeg');
      const file = buildBinaryFile('photo.jpg', 'jpeg');
      const plain = buildImageBitmap(original);
      const mockCreate = vi.fn(async (_src: unknown, opts?: ImageBitmapOptions) => {
        if (opts) throw error;
        return plain;
      });
      vi.stubGlobal('createImageBitmap', mockCreate);
      const bitmap = await createTrainingBitmap(file, original, quarter, false);
      expect(bitmap).toBe(plain);
      expect(mockCreate).toHaveBeenCalledTimes(2);
      expect(mockCreate).toHaveBeenNthCalledWith(2, file);
    },
  );
});
