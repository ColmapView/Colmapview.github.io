import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DetectWorkerRequest } from './detect.worker';
import {
  rasterizeDetectBlobOnMainThread,
  resolveDetectTargetDimensions,
} from './detectRaster';
import * as maskTranslate from './maskTranslate';
import { createSfmWorkerPool, defaultConcurrency, isWebKitBrowser, type WorkerLike } from './workerPool';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('resolveDetectTargetDimensions', () => {
  it('downsamples images exceeding maxImageSize', () => {
    const out = resolveDetectTargetDimensions(2000, 1000, 1000);
    expect(out.targetWidth).toBe(1000);
    expect(out.targetHeight).toBe(500);
    expect(out.detectScale).toBeCloseTo(0.5);
    expect(out.detectScaleX).toBeCloseTo(0.5);
    expect(out.detectScaleY).toBeCloseTo(0.5);
  });

  it('upsamples tiny images up to 2x when maxImageSize >= 1200 and long side < 900', () => {
    const out = resolveDetectTargetDimensions(480, 360, 1600);
    expect(out.targetWidth).toBe(960);
    expect(out.targetHeight).toBe(720);
    expect(out.detectScale).toBe(1);
    expect(out.detectScaleX).toBe(2);
    expect(out.detectScaleY).toBe(2);
  });

  it('leaves images within bounds unchanged', () => {
    const out = resolveDetectTargetDimensions(1000, 800, 1600);
    expect(out.targetWidth).toBe(1000);
    expect(out.targetHeight).toBe(800);
    expect(out.detectScale).toBe(1);
    expect(out.detectScaleX).toBe(1);
    expect(out.detectScaleY).toBe(1);
  });
});

function installMainThreadRasterMocks(width: number, height: number, pixels: Uint8ClampedArray) {
  const createdCanvases: Array<{ width: number; height: number }> = [];
  const origCreateElement = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
    if (tagName.toLowerCase() !== 'canvas') {
      return origCreateElement(tagName);
    }
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        globalCompositeOperation: 'source-over',
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'low',
        fillStyle: '#000',
        drawImage: vi.fn(),
        fillRect: vi.fn(),
        getImageData: (_sx: number, _sy: number, sw: number, sh: number) => ({
          data: new Uint8ClampedArray(pixels),
          width: sw,
          height: sh,
        }),
      }),
    };
    createdCanvases.push(canvas);
    return canvas as unknown as HTMLCanvasElement;
  }) as typeof document.createElement);

  const close = vi.fn();
  vi.stubGlobal('OffscreenCanvas', undefined);
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close })));
  return { createdCanvases, close };
}

describe('rasterizeDetectBlobOnMainThread', () => {
  it('rasterizes RGBA, computes alpha mask LUT, composites prewarm RGBA, and releases canvas', async () => {
    const pixels = new Uint8ClampedArray([
      200, 100, 50, 255, // keep (opaque)
      100, 200, 50, 0, // exclude (transparent)
    ]);
    const { createdCanvases, close } = installMainThreadRasterMocks(2, 1, pixels);

    const out = await rasterizeDetectBlobOnMainThread({
      blob: new Blob(['fake'], { type: 'image/png' }),
      maxImageSize: 800,
      mask: { role: 'foreground', invert: false, channel: 'alpha' },
      prewarmTraining: { targetWidth: 2, targetHeight: 1 },
    });

    expect(out.width).toBe(2);
    expect(out.height).toBe(1);
    expect(Array.from(out.rgba)).toEqual(Array.from(pixels));
    expect(out.maskLut).toEqual(new Uint8Array([0, 1]));
    expect(out.maskWidth).toBe(2);
    expect(out.maskHeight).toBe(1);
    expect(out.prewarmWidth).toBe(2);
    expect(out.prewarmHeight).toBe(1);
    expect(Array.from(out.prewarmRgba!)).toEqual([200, 100, 50, 255, 0, 0, 0, 255]);
    expect(close).toHaveBeenCalledTimes(1);
    expect(createdCanvases).toHaveLength(1);
    expect(createdCanvases[0].width).toBe(0);
    expect(createdCanvases[0].height).toBe(0);
  });

  it('honors explicit input.mask.blob even when channel is alpha', async () => {
    const pixels = new Uint8ClampedArray([255, 255, 255, 255, 255, 255, 255, 255]);
    installMainThreadRasterMocks(2, 1, pixels);
    const photoBlob = new Blob(['photo'], { type: 'image/png' });
    const explicitMaskBlob = new Blob(['mask'], { type: 'image/png' });
    const spy = vi
      .spyOn(maskTranslate, 'translateMaskToWebSfmLut')
      .mockResolvedValue({ lut: new Uint8Array([1, 0]) });

    const out = await rasterizeDetectBlobOnMainThread({
      blob: photoBlob,
      maxImageSize: 800,
      mask: { blob: explicitMaskBlob, role: 'validity', invert: false, channel: 'alpha' },
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toBe(explicitMaskBlob);
    expect(out.maskLut).toEqual(new Uint8Array([1, 0]));
  });

  it('sets imageSmoothingQuality to high when downscaling onto the prewarm canvas', async () => {
    const seenQualities: string[] = [];
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName.toLowerCase() !== 'canvas') return origCreateElement(tagName);
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({
          globalCompositeOperation: 'source-over',
          imageSmoothingEnabled: true,
          _q: 'low',
          get imageSmoothingQuality() {
            return this._q;
          },
          set imageSmoothingQuality(v: string) {
            this._q = v;
            seenQualities.push(v);
          },
          fillStyle: '#000',
          drawImage: vi.fn(),
          fillRect: vi.fn(),
          getImageData: (_sx: number, _sy: number, sw: number, sh: number) => ({
            data: new Uint8ClampedArray(sw * sh * 4),
            width: sw,
            height: sh,
          }),
        }),
      };
      return canvas as unknown as HTMLCanvasElement;
    }) as typeof document.createElement);
    vi.stubGlobal('OffscreenCanvas', undefined);
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 8, height: 4, close: vi.fn() })));

    await rasterizeDetectBlobOnMainThread({
      blob: new Blob(['fake'], { type: 'image/png' }),
      maxImageSize: 800,
      prewarmTraining: { targetWidth: 4, targetHeight: 2 },
    });

    expect(seenQualities).toContain('high');
  });
});

describe('createSfmWorkerPool rasterizeOnMainThread', () => {
  it('posts preDecoded RGBA with transferred buffer and returns main-thread prewarmRgba', async () => {
    const pixels = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 128]);
    installMainThreadRasterMocks(2, 1, pixels);

    let capturedRequest: DetectWorkerRequest | null = null;
    let capturedTransfer: Transferable[] | undefined;

    const fakeWorker: WorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(message: unknown, transfer?: Transferable[]) {
        capturedRequest = message as DetectWorkerRequest;
        capturedTransfer = transfer;
        queueMicrotask(() => {
          this.onmessage?.({
            data: {
              id: capturedRequest!.id,
              ok: true,
              uuid: capturedRequest!.uuid,
              width: 2,
              height: 1,
              detectScale: 1,
              count: 0,
              ms: 1,
              storedDirect: true,
            },
          } as MessageEvent<unknown>);
        });
      },
      terminate: vi.fn(),
    };

    const pool = createSfmWorkerPool({
      concurrency: 1,
      rasterizeOnMainThread: true,
      createDetectWorker: () => fakeWorker,
    });

    try {
      const result = await pool.runDetect({
        uuid: 'u1',
        blob: new Blob(['fake'], { type: 'image/png' }),
        maxImageSize: 800,
        prewarmTraining: { targetWidth: 2, targetHeight: 1 },
      });

      expect(capturedRequest).not.toBeNull();
      expect(capturedRequest!.blob).toBeNull();
      expect(capturedRequest!.mask).toBeNull();
      expect(capturedRequest!.prewarmTraining).toBeNull();
      expect(capturedRequest!.preDecoded).toMatchObject({
        width: 2,
        height: 1,
        nativeWidth: 2,
        nativeHeight: 1,
        detectScale: 1,
      });
      expect(capturedTransfer).toContain(capturedRequest!.preDecoded!.rgba.buffer);
      expect(result.prewarmWidth).toBe(2);
      expect(result.prewarmHeight).toBe(1);
      expect(result.prewarmRgba).toBeInstanceOf(Uint8Array);
      expect(Array.from(result.prewarmRgba!)).toEqual([255, 0, 0, 255, 0, 128, 0, 255]);
    } finally {
      pool.terminateAll();
    }
  });
});

describe('WebKit WASM concurrency cap', () => {
  const safariUa =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
  const iosSafariUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const iosChromeUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1';
  const chromeUa =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  const edgeUa =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0';
  const firefoxUa =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0';
  const jsdomUa =
    'Mozilla/5.0 (win32) AppleWebKit/537.36 (KHTML, like Gecko) jsdom/26.0.0';

  it('detects WebKit browsers including iOS browsers and excludes Chromium/Firefox/jsdom', () => {
    expect(isWebKitBrowser(safariUa)).toBe(true);
    expect(isWebKitBrowser(iosSafariUa)).toBe(true);
    expect(isWebKitBrowser(iosChromeUa)).toBe(true);
    expect(isWebKitBrowser(chromeUa)).toBe(false);
    expect(isWebKitBrowser(edgeUa)).toBe(false);
    expect(isWebKitBrowser(firefoxUa)).toBe(false);
    expect(isWebKitBrowser(jsdomUa)).toBe(false);
  });

  it('caps defaultConcurrency to 2 on WebKit while leaving other browsers uncapped up to 32', () => {
    expect(defaultConcurrency(16, safariUa)).toBe(2);
    expect(defaultConcurrency(6, iosSafariUa)).toBe(2);
    expect(defaultConcurrency(6, iosChromeUa)).toBe(2);
    expect(defaultConcurrency(2, safariUa)).toBe(1);
    expect(defaultConcurrency(16, chromeUa)).toBe(15);
    expect(defaultConcurrency(16, edgeUa)).toBe(15);
    expect(defaultConcurrency(16, firefoxUa)).toBe(15);
    expect(defaultConcurrency(16, jsdomUa)).toBe(15);
  });
});
