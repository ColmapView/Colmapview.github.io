import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  accumulatePsnrTextureReductions,
  computePsnrFromRgbaTexturesWebGpu,
  computePsnrFromTextureReduction,
  computePsnrTextureReductionFromRgbaTexturesWebGpu,
  createPsnrComputeResources,
  encodePsnrTextureReduction,
  readPsnrTextureReduction,
} from './psnrTextureCompute';
import {
  getWebGpuSplatDebugCounters,
  resetWebGpuSplatDebugCountersForTests,
} from '../core/webGpuSplatDebugCounters';
import {
  getWebGpuSplatTelemetryEvents,
  resetWebGpuSplatTelemetryEventsForTests,
} from '../core/webGpuSplatTelemetry';

function makeTexture(width = 8192, height = 8192) {
  return {
    width,
    height,
    createView: vi.fn(() => ({ kind: 'texture-view' })),
  } as unknown as GPUTexture;
}

function makeFakeDevice(
  readback: number[] | number[][],
  limits: Partial<GPUSupportedLimits> = {}
) {
  const readbacks = Array.isArray(readback[0])
    ? readback as number[][]
    : [readback as number[]];
  let readbackIndex = 0;
  const dispatches: Array<[number, number]> = [];
  // WebGPU types entries as an Iterable; recording them as an array lets tests index them.
  const bindGroups: Array<Omit<GPUBindGroupDescriptor, 'entries'> & { entries: GPUBindGroupEntry[] }> = [];
  const bufferDescriptors: GPUBufferDescriptor[] = [];
  const copySizes: number[] = [];
  const pass = {
    setPipeline: vi.fn(),
    setBindGroup: vi.fn(),
    dispatchWorkgroups: vi.fn((x: number, y = 1) => dispatches.push([x, y])),
    end: vi.fn(),
  };
  const commandEncoder = {
    beginComputePass: vi.fn(() => pass),
    copyBufferToBuffer: vi.fn((
      _source: GPUBuffer,
      _sourceOffset: number,
      _destination: GPUBuffer,
      _destinationOffset: number,
      size: number
    ) => copySizes.push(size)),
    finish: vi.fn(() => ({ kind: 'command-buffer' } as unknown as GPUCommandBuffer)),
  };
  const readbackBuffer = {
    mapAsync: vi.fn().mockResolvedValue(undefined),
    getMappedRange: vi.fn(() => {
      const selected = readbacks[Math.min(readbackIndex, readbacks.length - 1)];
      readbackIndex += 1;
      return new Uint32Array(selected).buffer;
    }),
    unmap: vi.fn(),
    destroy: vi.fn(),
  } as unknown as GPUBuffer;
  const device = {
    limits: limits as GPUSupportedLimits,
    createShaderModule: vi.fn(() => ({ kind: 'shader-module' } as unknown as GPUShaderModule)),
    createComputePipeline: vi.fn(() => ({
      getBindGroupLayout: vi.fn(() => ({ kind: 'layout' } as unknown as GPUBindGroupLayout)),
    } as unknown as GPUComputePipeline)),
    createBuffer: vi.fn((descriptor: GPUBufferDescriptor) => {
      bufferDescriptors.push(descriptor);
      if ((descriptor.usage & 0x0001) !== 0) {
        return readbackBuffer;
      }
      return {
        destroy: vi.fn(),
      } as unknown as GPUBuffer;
    }),
    createBindGroup: vi.fn((descriptor: GPUBindGroupDescriptor) => {
      bindGroups.push({ ...descriptor, entries: [...descriptor.entries] });
      return { kind: 'bind-group' } as unknown as GPUBindGroup;
    }),
    createCommandEncoder: vi.fn(() => commandEncoder),
    queue: {
      writeBuffer: vi.fn(),
      submit: vi.fn(),
    },
  } as unknown as GPUDevice;

  return {
    bindGroups,
    bufferDescriptors,
    commandEncoder,
    copySizes,
    device,
    dispatches,
    pass,
    readbackBuffer,
  };
}

function metricReadback(
  sumSquaredError: number,
  validPixelCount: number,
  ssim = 1,
  ssimWindowCount = validPixelCount
): number[] {
  const ssimScaledSum = ssimWindowCount > 0
    ? Math.round((ssim + 1) * 500_000 * ssimWindowCount)
    : 0;
  return [
    sumSquaredError, 0,
    validPixelCount, 0,
    ssimScaledSum, 0,
    ssimWindowCount, 0,
  ];
}

describe('WebGPU PSNR texture compute', () => {
  beforeEach(() => {
    resetWebGpuSplatDebugCountersForTests();
    resetWebGpuSplatTelemetryEventsForTests();
  });

  it('computes PSNR from RGB 8-bit squared error using channel-count MSE', () => {
    expect(computePsnrFromTextureReduction({
      sumSquaredError: 0,
      validPixelCount: 12,
    })).toMatchObject({
      psnr: Infinity,
      mse: 0,
      validPixelCount: 12,
    });

    const oneHundredMsePerChannel = computePsnrFromTextureReduction({
      sumSquaredError: 100 * 12 * 3,
      validPixelCount: 12,
    });
    expect(oneHundredMsePerChannel.mse).toBe(100);
    expect(oneHundredMsePerChannel.psnr).toBeCloseTo(10 * Math.log10((255 * 255) / 100));

    const maximumRgbError = computePsnrFromTextureReduction({
      sumSquaredError: 255 * 255 * 3,
      validPixelCount: 1,
    });
    expect(maximumRgbError.mse).toBe(255 * 255);
    expect(maximumRgbError.psnr).toBe(0);
  });

  it('decodes shifted fixed-point SSIM reductions without affecting PSNR', () => {
    const result = computePsnrFromTextureReduction({
      sumSquaredError: 100 * 4 * 3,
      validPixelCount: 4,
      ssimScaledSum: Math.round((0.75 + 1) * 500_000 * 4),
      ssimWindowCount: 4,
    });

    expect(result.mse).toBe(100);
    expect(result.psnr).toBeCloseTo(28.130803608679106);
    expect(result.ssim).toBeCloseTo(0.75);
  });

  it('compares textures directly and reads back only the final 64-bit reduction pairs', async () => {
    const fake = makeFakeDevice(metricReadback(0, 1));
    const renderedTexture = makeTexture();
    const groundTruthTexture = makeTexture();

    const result = await computePsnrFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture,
      groundTruthTexture,
      width: 1,
      height: 1,
    });

    expect(result.psnr).toBe(Infinity);
    expect(result.mse).toBe(0);
    expect(result.sumSquaredError).toBe(0);
    expect(result.validPixelCount).toBe(1);
    expect(result.ssim).toBe(1);
    expect(fake.dispatches).toEqual([[1, 1]]);
    expect(fake.copySizes).toEqual([32]);
    expect(fake.bufferDescriptors.filter(({ usage }) => usage & 0x0080)).toHaveLength(1);
    expect(fake.bindGroups[0].entries[0].resource).toEqual({ kind: 'texture-view' });
    expect(fake.bindGroups[0].entries[1].resource).toEqual({ kind: 'texture-view' });
    expect(fake.bindGroups[0].entries[2].resource).toEqual({ kind: 'texture-view' });
    expect(getWebGpuSplatDebugCounters().buffers).toBe(0);
    expect(getWebGpuSplatTelemetryEvents()).toEqual([
      expect.objectContaining({
        name: 'psnr-reduction',
        readbackBytes: 32,
        readbackDurationMs: expect.any(Number),
        details: expect.objectContaining({
          width: 1,
          height: 1,
          pixelCount: 1,
          masked: false,
          compareWorkgroups: 1,
        }),
      }),
    ]);
  });

  it('exposes tiling-ready reduction data and pure PSNR calculation', async () => {
    const fake = makeFakeDevice(metricReadback(255 * 255 * 3, 1, 0));

    const reduction = await computePsnrTextureReductionFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture: makeTexture(),
      groundTruthTexture: makeTexture(),
      width: 1,
      height: 1,
    });
    const accumulated = accumulatePsnrTextureReductions([
      reduction,
      { sumSquaredError: 0, validPixelCount: 1 },
    ]);
    const result = computePsnrFromTextureReduction(accumulated);

    expect(reduction).toEqual({
      sumSquaredError: 255 * 255 * 3,
      validPixelCount: 1,
      ssimScaledSum: 500_000,
      ssimWindowCount: 1,
    });
    expect(accumulated).toEqual({
      sumSquaredError: 255 * 255 * 3,
      validPixelCount: 2,
    });
    expect(result.mse).toBeCloseTo((255 * 255 * 3) / 6);
    expect(result.psnr).toBeCloseTo(10 * Math.log10((255 * 255) / result.mse));
    expect(result.ssim).toBeUndefined();
    expect(fake.copySizes).toEqual([32]);
    expect(getWebGpuSplatDebugCounters().buffers).toBe(0);
  });

  it('reduces multi-workgroup texture partials on GPU before the final metric readback', async () => {
    const fake = makeFakeDevice(metricReadback(255 * 255 * 3, 1, 0));

    const result = await computePsnrFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture: makeTexture(),
      groundTruthTexture: makeTexture(),
      width: 129,
      height: 1,
      renderedOrigin: { x: 2, y: 3 },
      groundTruthOrigin: { x: 4, y: 5 },
    });

    expect(result.psnr).toBeCloseTo(0);
    expect(result.validPixelCount).toBe(1);
    expect(fake.dispatches).toEqual([[9, 1], [1, 1]]);
    expect(fake.copySizes).toEqual([32]);
    expect(getWebGpuSplatDebugCounters().buffers).toBe(0);
    expect(getWebGpuSplatTelemetryEvents()).toContainEqual(expect.objectContaining({
      name: 'psnr-reduction',
      readbackBytes: 32,
      details: expect.objectContaining({
        width: 129,
        height: 1,
        compareWorkgroups: 9,
      }),
    }));
  });

  it('covers partial tiles on both axes and only allocates the first reduction output as scratch', async () => {
    const fake = makeFakeDevice(metricReadback(0, 1));
    await computePsnrTextureReductionFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture: makeTexture(),
      groundTruthTexture: makeTexture(),
      width: 257,
      height: 257,
    });

    expect(fake.dispatches).toEqual([[17, 17], [2, 1], [1, 1]]);
    const storage = fake.bufferDescriptors.filter(({ usage }) => usage & 0x0080);
    expect(storage.map(({ size }) => size)).toEqual([289 * 32, 2 * 32]);
    expect(fake.copySizes).toEqual([32]);
    expect(getWebGpuSplatDebugCounters().buffers).toBe(0);
  });

  it.each([[65, 1], [1, 65]])('repacks a %ix%i strip into a limited dispatch grid', async (width, height) => {
    const fake = makeFakeDevice(metricReadback(0, 1), {
      maxComputeWorkgroupsPerDimension: 3,
    });

    await computePsnrTextureReductionFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture: makeTexture(),
      groundTruthTexture: makeTexture(),
      width,
      height,
    });

    expect(fake.dispatches).toEqual([[3, 2], [1, 1]]);
    expect(getWebGpuSplatTelemetryEvents()).toContainEqual(expect.objectContaining({
      name: 'psnr-reduction',
      details: expect.objectContaining({
        compareWorkgroups: 5,
        compareDispatchX: 3,
        compareDispatchY: 2,
      }),
    }));
  });

  it.each([
    { maxComputeWorkgroupsPerDimension: 3 },
    { maxStorageBufferBindingSize: 11 * 32 },
    { maxBufferSize: 11 * 32 },
  ])('rejects a 4x3 tile grid exceeding device limits before allocation: %o', async limits => {
    const fake = makeFakeDevice(metricReadback(0, 0), limits);
    await expect(computePsnrTextureReductionFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture: makeTexture(),
      groundTruthTexture: makeTexture(),
      width: 49,
      height: 33,
    })).rejects.toThrow('Invalid WebGPU PSNR dispatch');
    expect(fake.dispatches).toEqual([]);
    expect(fake.bufferDescriptors).toEqual([]);
  });

  it('dispatches only over evalSize when evaluating an interior tile rectangle with apron', async () => {
    const fake = makeFakeDevice(metricReadback(0, 10));
    const resources = createPsnrComputeResources(fake.device, 42, 42);
    const encoder = fake.device.createCommandEncoder();
    const meta = encodePsnrTextureReduction({
      device: fake.device,
      encoder,
      resources,
      renderedTexture: makeTexture(42, 42),
      groundTruthTexture: makeTexture(42, 42),
      width: 42,
      height: 42,
      evalOffset: { x: 5, y: 5 },
      evalSize: { width: 32, height: 16 },
    });
    fake.device.queue.submit([encoder.finish()]);
    const reduction = await readPsnrTextureReduction(resources, meta);
    resources.dispose();

    expect(reduction.validPixelCount).toBe(10);
    expect(fake.dispatches).toEqual([[2, 1], [1, 1]]);
    expect(fake.device.queue.writeBuffer).toHaveBeenCalledWith(
      resources.paramsBuffer,
      0,
      new Uint32Array([42, 42, 0, 0, 0, 0, 0, 0, 5, 5, 32, 16, 0, 2, 2, 2])
    );
    expect(getWebGpuSplatDebugCounters().buffers).toBe(0);
  });

  it('uses optional alpha masks for both PSNR and SSIM valid-pixel selection', async () => {
    const fake = makeFakeDevice(metricReadback(0, 2, 0.9, 2));
    const renderedTexture = makeTexture();
    const groundTruthTexture = makeTexture();
    const maskTexture = makeTexture();

    const result = await computePsnrFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture,
      groundTruthTexture,
      maskTexture,
      width: 4,
      height: 1,
      maskOrigin: { x: 7, y: 8 },
    });

    expect(result.validPixelCount).toBe(2);
    expect(result.ssim).toBeCloseTo(0.9);
    expect(fake.bindGroups[0].entries[2].resource).toEqual({ kind: 'texture-view' });
    expect(maskTexture.createView).toHaveBeenCalledTimes(1);
    expect(getWebGpuSplatTelemetryEvents()).toContainEqual(expect.objectContaining({
      name: 'psnr-reduction',
      details: expect.objectContaining({
        masked: true,
        compareWorkgroups: 1,
      }),
    }));
  });

  it('rejects invalid dimensions and origins before submitting GPU work', async () => {
    const fake = makeFakeDevice([0, 0, 0, 0]);
    await expect(computePsnrFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture: makeTexture(),
      groundTruthTexture: makeTexture(),
      width: 0,
      height: 1,
    })).rejects.toThrow('Invalid WebGPU PSNR texture width');

    await expect(computePsnrFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture: makeTexture(),
      groundTruthTexture: makeTexture(),
      width: 1,
      height: 1,
      renderedOrigin: { x: -1, y: 0 },
    })).rejects.toThrow('Invalid WebGPU PSNR texture renderedOrigin.x');

    await expect(computePsnrFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture: makeTexture(),
      groundTruthTexture: makeTexture(),
      maskTexture: makeTexture(10, 10),
      width: 4,
      height: 3,
      maskOrigin: { x: 6, y: 8 },
    })).rejects.toThrow('Invalid WebGPU PSNR texture maskOrigin.y');

    await expect(computePsnrFromRgbaTexturesWebGpu({
      device: fake.device,
      renderedTexture: makeTexture(),
      groundTruthTexture: makeTexture(),
      width: 4,
      height: 3,
      evalOffset: { x: 3, y: 0 },
      evalSize: { width: 2, height: 3 },
    })).rejects.toThrow('Invalid WebGPU PSNR texture evalOffset.x');

    expect(fake.dispatches).toEqual([]);
    expect(getWebGpuSplatDebugCounters().buffers).toBe(0);
    expect(getWebGpuSplatTelemetryEvents()).toEqual([]);
  });
});
