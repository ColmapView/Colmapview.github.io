import { describe, expect, it, vi } from 'vitest';
import type { KernelContext } from './kernels';
import { createStructure } from './structure';
import structureWgsl from './structure.wgsl?raw';

describe('structure observation pipeline', () => {
  it('eliminates PREBLUR, specializes BASE rows/cols, supports active indirect dispatch, and disposes cleanly', async ({ onTestFinished }) => {
    vi.stubGlobal('GPUBufferUsage', {
      MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256,
    });
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
    onTestFinished(() => { vi.unstubAllGlobals(); });

    const createdBuffers: Array<{ label?: string; destroy: ReturnType<typeof vi.fn> }> = [];
    const makeBuf = (label: string, size = 64) => {
      const buf = { label, size, destroy: vi.fn() };
      createdBuffers.push(buf);
      return buf as unknown as GPUBuffer;
    };

    const setPipelineCalls: string[] = [];
    const dispatchIndirectCalls: Array<{ buf: unknown; offset: number }> = [];
    const dispatchDirectCalls: Array<[number, number?]> = [];
    const pass = {
      setPipeline: vi.fn((p: { label: string }) => { setPipelineCalls.push(p.label); }),
      setBindGroup: vi.fn(),
      dispatchWorkgroups: vi.fn((x: number, y?: number) => { dispatchDirectCalls.push([x, y]); }),
      dispatchWorkgroupsIndirect: vi.fn((buf: unknown, offset: number) => { dispatchIndirectCalls.push({ buf, offset }); }),
    } as unknown as GPUComputePassEncoder;

    let filterArrayBuffer: ArrayBuffer | null = null;
    const device = {
      limits: { minUniformBufferOffsetAlignment: 256 },
      createShaderModule: vi.fn(() => ({})),
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createBindGroup: vi.fn(() => ({})),
      createComputePipelineAsync: vi.fn(async (desc: { label: string }) => ({
        label: desc.label,
        getBindGroupLayout: vi.fn(() => ({})),
      })),
    } as unknown as GPUDevice;

    const ctx = {
      device,
      photoBytes: 64 * 4,
      frame: makeBuf('frame', 176),
      params: makeBuf('params'),
      projected: makeBuf('projected'),
      gradients: makeBuf('gradients'),
      target: makeBuf('target'),
      activeIds: makeBuf('activeIds'),
      activeDispatch: makeBuf('activeDispatch'),
      createBuffer: vi.fn((desc: { label?: string; size: number; mappedAtCreation?: boolean }) => {
        const backing = new ArrayBuffer(desc.size);
        if (desc.label === 'Structure filters') filterArrayBuffer = backing;
        const buf = {
          label: desc.label,
          size: desc.size,
          destroy: vi.fn(),
          getMappedRange: vi.fn(() => backing),
          unmap: vi.fn(),
        };
        createdBuffers.push(buf);
        return buf as unknown as GPUBuffer;
      }),
    } as unknown as KernelContext;

    const history = makeBuf('history');
    const observe = await createStructure(ctx, history);

    // 9 filter passes: CASCADE 0, CASCADE 1, BASE, INTEGRATE 0, INTEGRATE 1, CASCADE 2, INTEGRATE 2, CASCADE 3, INTEGRATE 3.
    const filterWords = new Uint32Array(filterArrayBuffer!);
    const strideWords = Math.ceil((1 + 42) * 16 / 256) * 256 / 4;
    const stages = Array.from({ length: 9 }, (_, i) => filterWords[i * strideWords]);
    expect(stages).toEqual([2, 2, 1, 3, 3, 2, 3, 2, 3]);

    // Standard dispatch (no active buffer) runs scoreStructure directly.
    observe.dispatchInPass(pass, 128, 32, 32);
    expect(setPipelineCalls).toEqual([
      'clearPeak',
      'structureRows', 'structureColumns', // CASCADE 0
      'structureRows', 'structureColumns', // CASCADE 1
      'structureRowsBase', 'structureColumnsBase', // BASE
      'structureRows', 'structureColumns', // INTEGRATE 0
      'structureRows', 'structureColumns', // INTEGRATE 1
      'structureRows', 'structureColumns', // CASCADE 2
      'structureRows', 'structureColumns', // INTEGRATE 2
      'structureRows', 'structureColumns', // CASCADE 3
      'structureRows', 'structureColumns', // INTEGRATE 3
      'scoreStructure',
    ]);
    expect(dispatchIndirectCalls).toHaveLength(0);

    // Active dispatch runs scoreStructureActive indirectly.
    setPipelineCalls.length = 0;
    const activeIds = makeBuf('customActiveIds');
    const activeDispatch = makeBuf('customActiveDispatch');
    observe.dispatchInPass(pass, 128, 32, 32, undefined, undefined, { ids: activeIds, dispatch: activeDispatch });
    expect(setPipelineCalls.at(-1)).toBe('scoreStructureActive');
    expect(dispatchIndirectCalls).toEqual([{ buf: activeDispatch, offset: 0 }]);

    // Guarded quaternion normalization and no ST_PREBLUR remain in WGSL.
    expect(structureWgsl).not.toContain('ST_PREBLUR');
    expect(structureWgsl).toContain('max(1e-8, length(');

    // Dispose destroys the 5 working buffers + filter buffer idempotently.
    observe.dispose();
    observe.dispose();
    const destroyedLabels = createdBuffers.filter(b => b.destroy.mock.calls.length === 1).map(b => b.label);
    expect(destroyedLabels).toContain('Structure RGB cascade');
    expect(destroyedLabels).toContain('Structure base and band');
    expect(destroyedLabels).toContain('Structure horizontal pass');
    expect(destroyedLabels).toContain('Structure field');
    expect(destroyedLabels).toContain('Peak structure trace');
    expect(destroyedLabels).toContain('Structure filters');

    // Post-dispose dispatch is a safe no-op.
    setPipelineCalls.length = 0;
    observe.dispatchInPass(pass, 128, 32, 32);
    expect(setPipelineCalls).toEqual([]);
  });
});
