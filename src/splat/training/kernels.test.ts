import { describe, expect, it, vi } from 'vitest';
import { createFrameBatch, createKernelContext, SH_BYTES, trainingDeviceDescriptor } from './kernels';
import type { TrainingView } from './types';

function makeDevice(maxBufferSize = 512 * 1024 * 1024, maxStorageBufferBindingSize = 256 * 1024 * 1024): GPUDevice {
  return {
    limits: {
      maxBufferSize,
      maxStorageBufferBindingSize,
      minUniformBufferOffsetAlignment: 256,
      minStorageBufferOffsetAlignment: 256,
    },
    createBuffer: vi.fn((desc: GPUBufferDescriptor) => ({
      label: desc.label,
      size: desc.size,
      usage: desc.usage,
      destroy: vi.fn(),
    })),
  } as unknown as GPUDevice;
}

function makeView(width = 32, height = 32): TrainingView {
  return {
    width,
    height,
    rgba: new Uint8Array(width * height * 4),
    camera: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, width, height, width / 2, height / 2]),
  };
}

describe('createKernelContext', () => {
  it.each([200, 250, 300, 400, 449])('allocates capacity === count for non-densifying schedule (steps = %i)', steps => {
    vi.stubGlobal('GPUBufferUsage', {
      STORAGE: 128, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, INDIRECT: 256,
    });
    try {
      const device = makeDevice();
      const count = 17;
      const ctx = createKernelContext(device, count, [makeView(64, 64)], steps);
      expect(ctx.capacity).toBe(count);
      ctx.destroyScratch();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([450, 500])('allocates headroom beyond count when schedule densifies (steps = %i)', steps => {
    vi.stubGlobal('GPUBufferUsage', {
      STORAGE: 128, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, INDIRECT: 256,
    });
    try {
      const device = makeDevice();
      const count = 17;
      const views = [makeView(64, 64)];
      const ctx = createKernelContext(device, count, views, steps);
      expect(ctx.capacity).toBe(count + 2 * 64 * 64);
      ctx.destroyScratch();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('allocates a 96-byte dummy bands buffer (SH_BYTES) when shDegree === 0', () => {
    vi.stubGlobal('GPUBufferUsage', {
      STORAGE: 128, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, INDIRECT: 256,
    });
    try {
      const device = makeDevice();
      const ctx = createKernelContext(device, 25, [makeView(16, 16)], 250, { shDegree: 0 });
      expect(SH_BYTES).toBe(96);
      expect(ctx.shDegree).toBe(0);
      expect(ctx.bands.size).toBe(SH_BYTES);
      expect(ctx.bands.label).toBe('Training SH (unused)');
      ctx.destroyScratch();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([1, 2] as const)('allocates capacity * SH_BYTES for bands when shDegree === %i', shDegree => {
    vi.stubGlobal('GPUBufferUsage', {
      STORAGE: 128, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, INDIRECT: 256,
    });
    try {
      const device = makeDevice();
      const count = 25;
      const ctx = createKernelContext(device, count, [makeView(16, 16)], 250, { shDegree });
      expect(ctx.shDegree).toBe(shDegree);
      expect(ctx.bands.size).toBe(count * SH_BYTES);
      ctx.destroyScratch();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('allocates a 64-byte dummy target for multi-view batched runs while preserving photoBytes', () => {
    vi.stubGlobal('GPUBufferUsage', {
      STORAGE: 128, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, INDIRECT: 256,
    });
    try {
      const device = makeDevice();
      const views = [makeView(64, 48), makeView(32, 32)];
      const ctx = createKernelContext(device, 10, views, 100);
      expect(ctx.photoBytes).toBe(64 * 48 * 4);
      expect(ctx.target.size).toBe(64);
      expect(ctx.target.label).toBe('Training target (unused)');
      ctx.destroyScratch();

      const single = createKernelContext(device, 10, [makeView(64, 48)], 100);
      expect(single.photoBytes).toBe(64 * 48 * 4);
      expect(single.target.size).toBe(64 * 48 * 4);
      single.destroyScratch();

      const shortRun = createKernelContext(device, 10, views, 2);
      expect(shortRun.photoBytes).toBe(64 * 48 * 4);
      expect(shortRun.target.size).toBe(64 * 48 * 4);
      shortRun.destroyScratch();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('omits limits at or below WebGPU portable defaults and enforces mobile capacity and batch caps', () => {
    vi.stubGlobal('GPUBufferUsage', {
      STORAGE: 128, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, INDIRECT: 256,
    });
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' });
    try {
      const mobileDescriptor = trainingDeviceDescriptor({
        maxBufferSize: 1024 ** 3,
        maxStorageBufferBindingSize: 512 * 1024 * 1024,
        maxStorageBuffersPerShaderStage: 12,
      } as GPUSupportedLimits);
      expect(mobileDescriptor.requiredLimits).toBeUndefined();

      const device = makeDevice(1024 ** 3, 512 * 1024 * 1024);
      const ctx = createKernelContext(device, 100, [makeView(640, 480), makeView(640, 480)], 1000, { shDegree: 1 });
      expect(ctx.capacity).toBeLessThanOrEqual(250_000);
      const batch = createFrameBatch(ctx, {
        seeds: new Float32Array(100 * 6),
        extent: 2,
        views: [makeView(640, 480), makeView(640, 480)],
      }, 1000);
      expect(batch.maxBatchSteps).toBeLessThanOrEqual(8);
      ctx.destroyScratch();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
