import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebGpuGaussianCloudBounds } from '../core/gaussianCloudPacking';
import { gaussianPlyLayout } from '../core/gaussianPlyBatch';
import { CORE_BYTES, SH_BYTES } from './kernels';
import { createGaussianPlyWriter } from './model';
import { exportGaussianPly } from './plyExport';
import type { PlyChunkReply, PlyChunkRequest } from './plyExport.worker';

function makeMockModel(count: number, shDegree: 0 | 1 | 2 | 3) {
  const coreFloats = count * 16;
  const bandFloatsPerSplat = shDegree === 3 ? 48 : 24;
  const bandFloats = shDegree === 0 ? 24 : count * bandFloatsPerSplat;
  const coreData = new Float32Array(coreFloats);
  const bandData = new Float32Array(bandFloats);
  for (let i = 0; i < count; i++) {
    const o = i * 16;
    coreData[o] = i - 10; // x
    coreData[o + 1] = (i % 7) * 2 - 5; // y
    coreData[o + 2] = 1 + (i % 5); // z
    coreData[o + 3] = 0.5; // logit
    coreData[o + 4] = -2; coreData[o + 5] = -2; coreData[o + 6] = -2; coreData[o + 7] = 0;
    coreData[o + 8] = 1; coreData[o + 9] = 0; coreData[o + 10] = 0; coreData[o + 11] = 0;
    coreData[o + 12] = 0.2; coreData[o + 13] = 0.4; coreData[o + 14] = 0.6; coreData[o + 15] = 0;
  }

  const copies: Array<{ src: string; srcOffset: number; dstOffset: number; length: number }> = [];
  const stagings: Array<{ buf: GPUBuffer; data: ArrayBuffer; destroyed: boolean }> = [];

  const params = { label: 'params', size: coreData.byteLength } as GPUBuffer;
  const bands = { label: 'bands', size: bandData.byteLength } as GPUBuffer;

  const device = {
    createBuffer: vi.fn((desc: GPUBufferDescriptor) => {
      const entry = {
        data: new ArrayBuffer(desc.size),
        destroyed: false,
        buf: null as unknown as GPUBuffer,
      };
      entry.buf = {
        label: desc.label ?? 'Gaussian PLY readback',
        mapAsync: vi.fn(async (_mode: number, _offset: number, _size: number) => {}),
        getMappedRange: vi.fn((offset = 0, size = entry.data.byteLength - offset) => entry.data.slice(offset, offset + size)),
        unmap: vi.fn(),
        destroy: vi.fn(() => { entry.destroyed = true; }),
      } as unknown as GPUBuffer;
      stagings.push(entry);
      return entry.buf;
    }),
    createCommandEncoder: vi.fn(() => {
      const pending: Array<{ src: string; srcOffset: number; dst: GPUBuffer; dstOffset: number; length: number }> = [];
      return {
        copyBufferToBuffer(src: GPUBuffer, srcOffset: number, dst: GPUBuffer, dstOffset: number, length: number) {
          pending.push({ src: src.label ?? 'unknown', srcOffset, dst, dstOffset, length });
        },
        finish() {
          for (const c of pending) {
            copies.push({ src: c.src, srcOffset: c.srcOffset, dstOffset: c.dstOffset, length: c.length });
            const target = stagings.find(s => s.buf === c.dst);
            if (!target) throw new Error('Unknown staging buffer');
            const out = new Uint8Array(target.data);
            const source = c.src === 'params'
              ? new Uint8Array(coreData.buffer, c.srcOffset, c.length)
              : new Uint8Array(bandData.buffer, c.srcOffset, c.length);
            out.set(source, c.dstOffset);
          }
          return {} as GPUCommandBuffer;
        },
      };
    }),
    queue: { submit: vi.fn() },
  } as unknown as GPUDevice;

  const staging = {
    get destroy() {
      return stagings[0]?.buf.destroy;
    },
  } as unknown as GPUBuffer;

  return {
    model: { device, params, bands },
    staging,
    isDestroyed: () => stagings.length > 0 && stagings.every(s => s.destroyed),
    coreData,
    copies,
  };
}

type MockWorkerBehavior = (worker: FakeWorker, req: PlyChunkRequest) => void;

const spawnedWorkers: FakeWorker[] = [];
let workerBehavior: MockWorkerBehavior;

class FakeWorker {
  onmessage: ((event: MessageEvent<PlyChunkReply>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  terminated = false;
  posted: PlyChunkRequest[] = [];

  constructor(_url: URL, _opts?: WorkerOptions) {
    spawnedWorkers.push(this);
  }

  postMessage(req: PlyChunkRequest, _transfer?: Transferable[]) {
    this.posted.push(req);
    workerBehavior(this, req);
  }

  terminate() {
    this.terminated = true;
  }
}

describe('plyExport: multi-chunk worker pool, SH sizes, bounds, errors & abort', () => {
  beforeEach(() => {
    spawnedWorkers.length = 0;
    vi.stubGlobal('GPUBufferUsage', { COPY_DST: 8, MAP_READ: 1 });
    vi.stubGlobal('GPUMapMode', { READ: 1 });
    vi.stubGlobal('Worker', FakeWorker);
    workerBehavior = (worker, req) => {
      const shDegree = req.shDegree ?? 2;
      const writer = createGaussianPlyWriter('planar', shDegree);
      const { blob, bounds } = writer.encodeChunk(req.params, req.computeBounds);
      queueMicrotask(() => {
        if (worker.terminated) return;
        worker.onmessage?.({
          data: { index: req.index, blob, buffer: req.params.buffer, bounds },
        } as MessageEvent<PlyChunkReply>);
      });
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    [0, 56],
    [1, 92],
    [2, 152],
    [3, 236],
  ] as const)('exports exact SH%i PLY byte stride (%i B/splat) and folds bounds', async (shDegree, expectedStride) => {
    const count = 13;
    const { model, staging, isDestroyed } = makeMockModel(count, shDegree);
    let bounds: WebGpuGaussianCloudBounds | undefined;
    const file = await exportGaussianPly(model, count, new AbortController().signal, b => { bounds = b; }, shDegree);

    const layout = gaussianPlyLayout(shDegree);
    expect(layout.stride).toBe(expectedStride);
    expect(file.size).toBe(layout.header(count).length + count * expectedStride);
    expect(bounds).toEqual({
      min: [-10, -5, 1],
      max: [2, 7, 5],
      center: [-4, 1, 3],
      size: 12,
    });
    expect(staging.destroy).toHaveBeenCalledTimes(1);
    expect(isDestroyed()).toBe(true);
    expect(spawnedWorkers.every(w => w.terminated)).toBe(true);
  });

  it('processes multiple chunks across worker pool and folds global bounds across chunks', async () => {
    const rowBytes = CORE_BYTES + SH_BYTES; // 160 B for SH2
    const chunkRows = Math.floor((16 * 1024 * 1024) / rowBytes); // 104857
    const count = chunkRows + 7;
    const { model, isDestroyed } = makeMockModel(count, 2);

    const indices: number[] = [];
    workerBehavior = (worker, req) => {
      indices.push(req.index);
      const writer = createGaussianPlyWriter('planar', req.shDegree ?? 2);
      const { blob, bounds } = writer.encodeChunk(req.params, req.computeBounds);
      queueMicrotask(() => {
        if (worker.terminated) return;
        worker.onmessage?.({
          data: { index: req.index, blob, buffer: req.params.buffer, bounds },
        } as MessageEvent<PlyChunkReply>);
      });
    };

    let bounds: WebGpuGaussianCloudBounds | undefined;
    const file = await exportGaussianPly(model, count, new AbortController().signal, b => { bounds = b; }, 2);
    expect(indices).toEqual([0, 1]);
    expect(spawnedWorkers.length).toBeGreaterThanOrEqual(1);
    expect(spawnedWorkers.every(w => w.terminated)).toBe(true);
    expect(isDestroyed()).toBe(true);
    expect(file.size).toBe(gaussianPlyLayout(2).header(count).length + count * 152);
    expect(bounds?.min).toEqual([-10, -5, 1]);
    expect(bounds?.max).toEqual([count - 11, 7, 5]);
  });

  it('propagates worker errors and cleans up workers and staging buffer', async () => {
    const { model, isDestroyed } = makeMockModel(8, 2);
    workerBehavior = (worker, _req) => {
      queueMicrotask(() => {
        worker.onerror?.({
          message: 'boom in ply worker',
          preventDefault: vi.fn(),
        } as unknown as ErrorEvent);
      });
    };

    await expect(
      exportGaussianPly(model, 8, new AbortController().signal, undefined, 2),
    ).rejects.toThrow('boom in ply worker');
    expect(spawnedWorkers.every(w => w.terminated)).toBe(true);
    expect(isDestroyed()).toBe(true);
  });

  it('terminates workers and destroys staging buffer on mid-export AbortSignal', async () => {
    const controller = new AbortController();
    const { model, isDestroyed } = makeMockModel(8, 2);
    workerBehavior = (_worker, _req) => {
      // Never reply; abort mid-flight.
      queueMicrotask(() => controller.abort(new DOMException('Cancelled', 'AbortError')));
    };

    await expect(
      exportGaussianPly(model, 8, controller.signal, undefined, 2),
    ).rejects.toThrow();
    expect(spawnedWorkers.every(w => w.terminated)).toBe(true);
    expect(isDestroyed()).toBe(true);
  });

  it('rejects invalid Gaussian counts without spawning workers', async () => {
    const { model } = makeMockModel(4, 0);
    await expect(
      exportGaussianPly(model, 0, new AbortController().signal, undefined, 0),
    ).rejects.toThrow('Invalid Gaussian count');
    await expect(
      exportGaussianPly(model, 5, new AbortController().signal, undefined, 0),
    ).rejects.toThrow('Invalid Gaussian count');
    expect(spawnedWorkers).toHaveLength(0);
  });

  it('uses 4 MiB chunks and caps workers to 2 on mobile', async () => {
    vi.stubGlobal('navigator', { userAgent: 'iPhone OS 26_0 Mobile', hardwareConcurrency: 8 });
    const rowBytes = CORE_BYTES + SH_BYTES; // 160 B for SH2
    const mobileChunkRows = Math.floor((4 * 1024 * 1024) / rowBytes);
    const count = mobileChunkRows * 3 + 1;
    const { model, isDestroyed } = makeMockModel(count, 2);

    const file = await exportGaussianPly(model, count, new AbortController().signal, undefined, 2);
    expect(spawnedWorkers.length).toBe(2);
    expect(spawnedWorkers.every(w => w.terminated)).toBe(true);
    expect(isDestroyed()).toBe(true);
    expect(file.size).toBe(gaussianPlyLayout(2).header(count).length + count * 152);
  });
});
