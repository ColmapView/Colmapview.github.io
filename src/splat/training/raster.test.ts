import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createKernelContext } from './kernels';
import { createProjection } from './projection';
import { createRaster } from './raster';
import mipWgsl from './mip.wgsl?raw';
import previewWgsl from './preview.wgsl?raw';
import projectionWgsl from './projection.wgsl?raw';
import projectionBatchWgsl from './projectionBatch.wgsl?raw';
import projectionGrowthWgsl from './projectionGrowth.wgsl?raw';
import rasterWgsl from './raster.wgsl?raw';
import rasterBackwardSubgroupsWgsl from './rasterBackwardSubgroups.wgsl?raw';
import type { TrainingView } from './types';

function makeView(width = 32, height = 32): TrainingView {
  return {
    width,
    height,
    rgba: new Uint8Array(width * height * 4),
    camera: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, width, height, width / 2, height / 2]),
  };
}

class FakeGPUPipelineError extends Error {
  constructor(message = 'Pipeline failed') {
    super(message);
    this.name = 'GPUPipelineError';
  }
}

function makeMockDevice(options: {
  features?: GPUFeatureName[];
  failPipeline?: (label: string) => boolean;
  subgroupMinSize?: number;
  subgroupMaxSize?: number;
} = {}) {
  const buffers: { label?: string; size: number; usage: number }[] = [];
  const modules: { label?: string; code: string }[] = [];
  const pipelines: { label?: string; entryPoint: string; moduleLabel?: string }[] = [];
  const features = new Set<GPUFeatureName>(options.features ?? []);

  const device = {
    features,
    limits: {
      maxBufferSize: 512 * 1024 * 1024,
      maxStorageBufferBindingSize: 256 * 1024 * 1024,
      minUniformBufferOffsetAlignment: 256,
      minStorageBufferOffsetAlignment: 256,
      maxStorageBuffersPerShaderStage: 12,
    },
    pushErrorScope: vi.fn(),
    popErrorScope: vi.fn(async () => null),
    createBuffer: vi.fn((desc: GPUBufferDescriptor) => {
      const buf = {
        label: desc.label,
        size: desc.size,
        usage: desc.usage,
        destroy: vi.fn(),
      };
      buffers.push(buf);
      return buf;
    }),
    createBindGroupLayout: vi.fn(() => ({})),
    createPipelineLayout: vi.fn(() => ({})),
    createBindGroup: vi.fn(() => ({})),
    createShaderModule: vi.fn((desc: GPUShaderModuleDescriptor) => {
      modules.push({ label: desc.label, code: desc.code });
      return { label: desc.label, code: desc.code };
    }),
    createComputePipelineAsync: vi.fn(async (desc: GPUComputePipelineDescriptor) => {
      const mod = desc.compute.module as unknown as { label?: string; code: string };
      const label = desc.label ?? desc.compute.entryPoint ?? '';
      if (options.failPipeline?.(`${label}:${mod.label ?? ''}`)) {
        throw new FakeGPUPipelineError(`Rejected ${label}`);
      }
      pipelines.push({ label: desc.label, entryPoint: desc.compute.entryPoint ?? '', moduleLabel: mod.label });
      return {
        label: desc.label,
        getBindGroupLayout: () => ({}),
      };
    }),
  } as unknown as GPUDevice;

  const adapterInfo = {
    subgroupMinSize: options.subgroupMinSize ?? 0,
    subgroupMaxSize: options.subgroupMaxSize ?? 0,
  } as GPUAdapterInfo;

  return { device, adapterInfo, buffers, modules, pipelines };
}

describe('raster f16/f32 pairing and shader contracts', () => {
  beforeEach(() => {
    vi.stubGlobal('GPUBufferUsage', {
      STORAGE: 128, COPY_SRC: 4, COPY_DST: 8, UNIFORM: 64, INDIRECT: 256,
    });
    vi.stubGlobal('GPUShaderStage', { COMPUTE: 4 });
    vi.stubGlobal('GPUPipelineError', FakeGPUPipelineError);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps render in f32 when shader-f16 is present without subgroups', async () => {
    const { device, adapterInfo, modules } = makeMockDevice({ features: ['shader-f16'] });
    const ctx = createKernelContext(device, 16, [makeView()], 100, undefined, adapterInfo);
    await createRaster(ctx);
    expect(modules.some(m => m.label?.includes('f16'))).toBe(false);
    ctx.destroyScratch();
  });

  it('enables f16 on both render and backward when both compile', async () => {
    const { device, adapterInfo, modules } = makeMockDevice({
      features: ['subgroups', 'shader-f16'],
      subgroupMinSize: 32,
      subgroupMaxSize: 32,
    });
    const ctx = createKernelContext(device, 16, [makeView()], 100, undefined, adapterInfo);
    await createRaster(ctx);
    expect(modules.some(m => m.label?.includes('render (f16)'))).toBe(true);
    expect(modules.some(m => m.label?.includes('(subgroups f16)'))).toBe(true);
    expect(modules.some(m => m.label?.includes('depth sort (subgroups)'))).toBe(false);
    ctx.destroyScratch();
  });

  it('falls back render to f32 if backward f16 fails to compile', async () => {
    const { device, adapterInfo, pipelines } = makeMockDevice({
      features: ['subgroups', 'shader-f16'],
      failPipeline: label => label.startsWith('backward:') && label.includes('(subgroups f16)'),
    });
    const ctx = createKernelContext(device, 16, [makeView()], 100, undefined, adapterInfo);
    await createRaster(ctx);
    const renderPipelines = pipelines.filter(p => p.entryPoint === 'render');
    expect(renderPipelines.length).toBe(2);
    expect(renderPipelines.at(-1)?.moduleLabel).toBe('3DGS tile raster and gradients');
    ctx.destroyScratch();
  });

  it('sizes coastTable to 24 entries (1536 bytes)', async () => {
    const { device, adapterInfo, buffers } = makeMockDevice();
    const ctx = createKernelContext(device, 16, [makeView()], 100, undefined, adapterInfo);
    await createProjection(ctx);
    const coastBuf = buffers.find(b => b.label === 'Lazy-Adam coast lookup table');
    expect(coastBuf?.size).toBe(24 * 64);
    ctx.destroyScratch();
  });

  it('keeps numerical and barrier invariants in core WGSL shaders', () => {
    expect(rasterBackwardSubgroupsWgsl).toContain('value == value');
    expect(rasterBackwardSubgroupsWgsl).not.toContain('batchHitUnion');
    expect(rasterBackwardSubgroupsWgsl).not.toContain('fn whiten(');
    expect(rasterWgsl).not.toContain('fn whiten(');
    expect(rasterWgsl).toContain('if (span.x != span.y)');
    expect(projectionWgsl).toContain('array<Coast, 24>');
    expect(projectionWgsl).toContain('const MAX_COAST_GAP = 24u;');
    expect(projectionBatchWgsl).toContain('wgBatchActiveCount');
    expect(projectionGrowthWgsl).toContain('qLen2 > 1e-24');
    expect(mipWgsl).toContain('MIN_SCALE');
    expect(mipWgsl).toContain('MAX_SCALE');
    expect(mipWgsl).toContain('oldMass / newMass');
    expect(previewWgsl).toContain('sigma2 < vec3f(3.4e38)');
  });
});
