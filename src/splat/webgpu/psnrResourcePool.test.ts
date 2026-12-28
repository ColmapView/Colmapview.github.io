import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ActivePsnrImageResources,
  MAX_POOL_TOTAL_BYTES,
  PsnrResourcePool,
  WEBGPU_PSNR_FORMAT,
  estimatePoolSlotBytes,
} from './psnrResourcePool';
import {
  getWebGpuSplatDebugCounters,
  resetWebGpuSplatDebugCountersForTests,
} from '../core/webGpuSplatDebugCounters';

function makeMockDevice() {
  const createdTextures: Array<{ descriptor: GPUTextureDescriptor; destroy: ReturnType<typeof vi.fn> }> = [];
  const copyExternalImageToTexture = vi.fn();
  const device = {
    createTexture: vi.fn((descriptor: GPUTextureDescriptor) => {
      const destroy = vi.fn();
      createdTextures.push({ descriptor, destroy });
      return { destroy } as unknown as GPUTexture;
    }),
    queue: { copyExternalImageToTexture },
  } as unknown as GPUDevice;
  return { device, createdTextures, copyExternalImageToTexture };
}

describe('psnrResourcePool', () => {
  beforeEach(() => {
    resetWebGpuSplatDebugCountersForTests();
  });

  it('reuses idle rgba16float slots and uploads unified gt/mask textures', () => {
    const { device, createdTextures, copyExternalImageToTexture } = makeMockDevice();
    const pool = new PsnrResourcePool(device);

    const lease1 = pool.acquire(64, 48, false);
    expect(createdTextures).toHaveLength(1);
    expect(createdTextures[0].descriptor.format).toBe(WEBGPU_PSNR_FORMAT);
    const bitmap = {} as ImageBitmap;
    const gt = pool.uploadPooledTexture(lease1.slot, 'gt', bitmap, { x: 0, y: 0 }, 64, 48);
    const mask = pool.uploadPooledTexture(lease1.slot, 'mask', bitmap, { x: 0, y: 0 }, 64, 48);
    expect(gt).not.toBe(mask);
    expect(copyExternalImageToTexture).toHaveBeenCalledTimes(2);
    expect(estimatePoolSlotBytes(lease1.slot)).toBe(64 * 48 * (8 + 4 + 4));
    expect(getWebGpuSplatDebugCounters().textures).toBe(3);

    lease1.release();
    const lease2 = pool.acquire(64, 48, false);
    expect(lease2.slot).toBe(lease1.slot);
    lease2.release();

    pool.trim();
    expect(getWebGpuSplatDebugCounters().textures).toBe(0);
    expect(MAX_POOL_TOTAL_BYTES).toBe(256 * 1024 * 1024);
    pool.dispose();
  });

  it('closes late decoded bitmaps after ActivePsnrImageResources is released', async () => {
    const resources = new ActivePsnrImageResources();
    const close = vi.fn();
    let resolveDecode!: (bm: ImageBitmap) => void;
    const pending = resources.decodeBitmap(
      () => new Promise((resolve) => { resolveDecode = resolve; }),
      {} as File,
      'image',
    );
    resources.releaseAll();
    resolveDecode({ close } as unknown as ImageBitmap);
    await pending;
    expect(close).toHaveBeenCalledTimes(1);
  });
});
