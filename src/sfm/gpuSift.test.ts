import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import gpuSiftWgsl from './gpuSift.wgsl?raw';
import { createGpuSiftRunner } from './gpuSift';

beforeEach(() => {
  vi.stubGlobal('GPUShaderStage', { COMPUTE: 4 });
  vi.stubGlobal('GPUBufferUsage', {
    MAP_READ: 0x0001,
    COPY_SRC: 0x0004,
    COPY_DST: 0x0008,
    UNIFORM: 0x0040,
    STORAGE: 0x0080,
  });
  vi.stubGlobal('GPUTextureUsage', {
    COPY_DST: 0x02,
    TEXTURE_BINDING: 0x04,
    RENDER_ATTACHMENT: 0x10,
  });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

interface FakeBuffer {
  size: number;
  usage: number;
  destroyed: boolean;
  destroy: ReturnType<typeof vi.fn>;
  mapAsync: ReturnType<typeof vi.fn>;
  getMappedRange: ReturnType<typeof vi.fn>;
  unmap: ReturnType<typeof vi.fn>;
}

function makeFakeGpuDevice(opts?: {
  maxTextureDimension2D?: number;
  maxStorageBufferBindingSize?: number;
  onMapRead?: (buf: FakeBuffer, count: number) => ArrayBuffer | Promise<ArrayBuffer>;
  errorOnSubmit?: { type: 'validation' | 'out-of-memory'; message: string } | null;
}) {
  const createdBuffers: FakeBuffer[] = [];
  const scopeStack: Array<'validation' | 'out-of-memory'> = [];
  let submitCount = 0;
  let errorArmed = false;

  const makeBuffer = (desc: { size: number; usage: number }): FakeBuffer => {
    let backing = new ArrayBuffer(Math.max(16, desc.size));
    const buf: FakeBuffer = {
      size: desc.size,
      usage: desc.usage,
      destroyed: false,
      destroy: vi.fn(() => {
        buf.destroyed = true;
      }),
      mapAsync: vi.fn(async () => {
        if (opts?.onMapRead) {
          backing = await opts.onMapRead(buf, submitCount);
        }
      }),
      getMappedRange: vi.fn((offset = 0, size = backing.byteLength - offset) => backing.slice(offset, offset + size)),
      unmap: vi.fn(),
    };
    createdBuffers.push(buf);
    return buf;
  };

  const device = {
    limits: {
      maxTextureDimension2D: opts?.maxTextureDimension2D ?? 8192,
      maxStorageBufferBindingSize: opts?.maxStorageBufferBindingSize ?? 128 * 1024 * 1024,
    },
    pushErrorScope: vi.fn((filter: 'validation' | 'out-of-memory') => {
      scopeStack.push(filter);
    }),
    popErrorScope: vi.fn(async () => {
      const filter = scopeStack.pop();
      if (errorArmed && opts?.errorOnSubmit && filter === opts.errorOnSubmit.type) {
        errorArmed = false;
        return { message: opts.errorOnSubmit.message };
      }
      return null;
    }),
    createShaderModule: vi.fn(() => ({})),
    createBindGroupLayout: vi.fn(() => ({})),
    createPipelineLayout: vi.fn(() => ({})),
    createComputePipelineAsync: vi.fn(async () => ({})),
    createSampler: vi.fn(() => ({})),
    createBindGroup: vi.fn(() => ({})),
    createBuffer: vi.fn((desc: { size: number; usage: number }) => makeBuffer(desc)),
    createTexture: vi.fn(() => ({
      createView: vi.fn(() => ({})),
      destroy: vi.fn(),
    })),
    createCommandEncoder: vi.fn(() => ({
      beginComputePass: vi.fn(() => ({
        setPipeline: vi.fn(),
        setBindGroup: vi.fn(),
        dispatchWorkgroups: vi.fn(),
        end: vi.fn(),
      })),
      copyBufferToBuffer: vi.fn(),
      finish: vi.fn(() => ({})),
    })),
    queue: {
      writeBuffer: vi.fn(),
      copyExternalImageToTexture: vi.fn(),
      submit: vi.fn(() => {
        submitCount++;
        if (opts?.errorOnSubmit) {
          errorArmed = true;
        }
      }),
    },
  };

  return {
    device: device as unknown as GPUDevice,
    createdBuffers,
    getSubmitCount: () => submitCount,
    scopeStack,
  };
}

function makeBitmap(width: number, height: number): ImageBitmap {
  return { width, height, close: vi.fn() } as unknown as ImageBitmap;
}

describe('gpuSift.wgsl shader invariants', () => {
  it('fuses buildDog into gaussBlurV, removes dead readDog, uses 5-tap orientation smooth and plateau peak check', () => {
    expect(gpuSiftWgsl).not.toMatch(/fn\s+buildDog\s*\(/);
    expect(gpuSiftWgsl).not.toMatch(/fn\s+readDog\s*\(/);
    expect(gpuSiftWgsl).toMatch(/dogOut\[idx\]\s*=\s*sum\s*-\s*blurPrev\[idx\]/);
    expect(gpuSiftWgsl).toMatch(/0\.0625\s*\*\s*\(hL2\s*\+\s*hR2\)\s*\+\s*0\.25\s*\*\s*\(hL1\s*\+\s*hR1\)\s*\+\s*0\.375\s*\*\s*hC/);
    expect(gpuSiftWgsl).toMatch(/v\s*>=\s*vl\s*&&\s*v\s*>\s*vr/);
    expect(gpuSiftWgsl).toMatch(/descOutU32\[\(descP\.dstOffset\s*\+\s*kpIdx\)\s*\*\s*32u\s*\+\s*tid\]/);
    expect(gpuSiftWgsl).toMatch(/sampleAreaRgba\(x,\s*y,\s*true\)/);
  });
});

describe('createGpuSiftRunner safety guards', () => {
  it('rejects dimensions exceeding device texture/storage limits without submitting', async () => {
    const fake = makeFakeGpuDevice({
      maxTextureDimension2D: 256,
      maxStorageBufferBindingSize: 64 * 64 * 4,
    });
    const runner = await createGpuSiftRunner(fake.device);
    expect(runner).not.toBeNull();

    // Native width exceeds maxTextureDimension2D
    expect(await runner!.detect(makeBitmap(512, 64), { maxImageSize: 512 })).toBeNull();
    // Target buffer exceeds maxStorageBufferBindingSize
    expect(await runner!.detect(makeBitmap(128, 128), { maxImageSize: 128 })).toBeNull();
    // Below SIFT_MIN_DIM
    expect(await runner!.detect(makeBitmap(8, 8), { maxImageSize: 64 })).toBeNull();
    expect(fake.getSubmitCount()).toBe(0);
    runner!.dispose();
  });

  it('returns null cleanly when WebGPU validation error scope fires', async () => {
    const fake = makeFakeGpuDevice({
      errorOnSubmit: { type: 'validation', message: 'mock validation failure' },
    });
    const runner = await createGpuSiftRunner(fake.device);
    expect(runner).not.toBeNull();
    const out = await runner!.detect(makeBitmap(64, 64), { maxImageSize: 64 });
    expect(out).toBeNull();
    expect(fake.scopeStack).toHaveLength(0);
    runner!.dispose();
  });

  it('drains pending waitQueue with null on dispose() and defers destroying kernel buffers until activeSlots === 0', async () => {
    const gates: Array<() => void> = [];
    const fake = makeFakeGpuDevice({
      onMapRead: () =>
        new Promise<ArrayBuffer>((resolve) => {
          gates.push(() => resolve(new ArrayBuffer(256)));
        }),
    });
    const runner = await createGpuSiftRunner(fake.device);
    expect(runner).not.toBeNull();
    // First 6 created buffers are baseKernelBuf + 5 stepKernelBufs.
    const kernelBufs = fake.createdBuffers.slice(0, 6);
    expect(kernelBufs).toHaveLength(6);

    const bm = makeBitmap(64, 64);
    // Fill all 4 concurrent slots.
    const active = [
      runner!.detect(bm, { maxImageSize: 64, faintRetry: false }),
      runner!.detect(bm, { maxImageSize: 64, faintRetry: false }),
      runner!.detect(bm, { maxImageSize: 64, faintRetry: false }),
      runner!.detect(bm, { maxImageSize: 64, faintRetry: false }),
    ];
    // 5th call blocks in waitQueue.
    const waiting = runner!.detect(bm, { maxImageSize: 64, faintRetry: false });

    await vi.waitFor(() => expect(gates.length).toBe(4));

    // Dispose while 4 slots are active and 1 waiter is queued.
    runner!.dispose();
    // Waiter must resolve immediately with null (no deadlock).
    expect(await waiting).toBeNull();
    // Kernel buffers must NOT be destroyed while activeSlots > 0.
    expect(kernelBufs.every((b) => !b.destroyed)).toBe(true);

    // Release active slots one by one.
    gates[0]();
    gates[1]();
    gates[2]();
    await Promise.all(active.slice(0, 3));
    expect(kernelBufs.every((b) => !b.destroyed)).toBe(true);

    gates[3]();
    await active[3];
    // Once activeSlots reaches 0, kernel buffers must be destroyed.
    expect(kernelBufs.every((b) => b.destroyed)).toBe(true);
  });

  it('unconditionally accepts faint-retry counts even when retry yields fewer candidates than pass 1', async () => {
    let readCall = 0;
    const fake = makeFakeGpuDevice({
      onMapRead: () => {
        readCall++;
        const ab = new ArrayBuffer(256);
        const u32 = new Uint32Array(ab);
        if (readCall === 1) {
          // Pass 1 reports 5 candidates (< faintThreshold)
          u32[0] = 5;
        } else if (readCall === 2) {
          // Faint retry overwrote candBufs and reports 0 candidates (< pass 1!)
          u32[0] = 0;
        }
        return ab;
      },
    });
    const runner = await createGpuSiftRunner(fake.device);
    expect(runner).not.toBeNull();

    const out = await runner!.detect(makeBitmap(64, 64), { maxImageSize: 64, faintRetry: true });
    expect(out).not.toBeNull();
    // Must honor retry's 0 count rather than reusing pass 1's stale count of 5.
    expect(out!.count).toBe(0);
    expect(readCall).toBe(2);
    out!.descU32Buf.destroy();
    runner!.dispose();
  });
});
