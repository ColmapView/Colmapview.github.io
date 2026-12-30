import { describe, expect, it, vi } from 'vitest';
import type { GpuMatchWorkerRequest, GpuMatchWorkerResponse } from './matchGpuProtocol';
import {
  approxGpuEntryBytes,
  createMatchSession,
  GPU_MIN_BUFFER_BYTES,
  GPU_MIN_CACHE_BUDGET_BYTES,
  type SessionManagedWorker,
} from './matchSession';
import type { MatchVerifyWorkerRequest, MatchVerifyWorkerResponse } from './matchVerifyProtocol';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('MatchSession Wave 10 regressions', () => {
  it('unwinds double GPU failures without deadlocking drain/finish and completes all pairs on CPU', async () => {
    const matchRequests: Array<{
      req: GpuMatchWorkerRequest;
      deferred: ReturnType<typeof createDeferred<GpuMatchWorkerResponse>>;
    }> = [];
    let gpuDead = false;
    let nextId = 1;
    const cpuPairs: string[] = [];

    const gpuWorker: SessionManagedWorker = {
      get dead() {
        return gpuDead;
      },
      request: <T,>(_id: number, message: unknown): Promise<T> => {
        const req = message as GpuMatchWorkerRequest;
        if (req.type === 'begin') {
          return Promise.resolve({
            id: req.id,
            ok: true,
            type: 'begin',
            result: { ok: true, adapter: 'mock', budgetBytes: GPU_MIN_CACHE_BUDGET_BYTES },
          } as unknown as T);
        }
        if (req.type === 'match') {
          const deferred = createDeferred<GpuMatchWorkerResponse>();
          matchRequests.push({ req, deferred });
          return deferred.promise as unknown as Promise<T>;
        }
        return Promise.resolve({ id: req.id, ok: true, type: 'end' } as unknown as T);
      },
      terminate: () => {
        gpuDead = true;
      },
    };

    const session = createMatchSession(
      {
        concurrency: 1,
        hasWebGpu: true,
        isTerminated: () => false,
        ensureAlive: () => {},
        allocId: () => nextId++,
        allocGpuRunId: () => 'run-1',
        createAbortError: (m) => new DOMException(m ?? 'aborted', 'AbortError'),
        createGpuWorker: () => gpuWorker,
        onActiveGpuWorkerChange: () => {},
        withCpuWorker: async (fn) => {
          const cpuWorker: SessionManagedWorker = {
            dead: false,
            request: async <T,>(_id: number, message: unknown): Promise<T> => {
              const req = message as MatchVerifyWorkerRequest;
              if (req.type === 'matchWasm') {
                const pairIdx = cpuPairs.length;
                cpuPairs.push(`${req.descA[0]}-${req.descB[0]}`);
                const resp: MatchVerifyWorkerResponse = {
                  id: req.id,
                  ok: true,
                  type: 'matchWasm',
                  pairs: new Uint32Array([pairIdx, pairIdx]),
                  distances: new Float32Array([0.1]),
                  count: 1,
                };
                return resp as unknown as T;
              }
              throw new Error(`Unexpected CPU request: ${req.type}`);
            },
            terminate: () => {},
          };
          return fn(cpuWorker);
        },
      },
      async (id) => new Uint8Array(128).fill(id.charCodeAt(0)),
    );

    session.enqueuePairs([
      { idA: 'a', idB: 'b' },
      { idA: 'c', idB: 'd' },
    ]);

    // Wait for both GPU match requests to be in flight concurrently.
    await vi.waitFor(() => {
      expect(matchRequests).toHaveLength(2);
    });

    const finishPromise = session.finish();

    // Task #1 fails first -> triggers failGpu() and runs pair 1 via CPU fallback.
    matchRequests[0].deferred.resolve({
      id: matchRequests[0].req.id,
      ok: false,
      error: 'GPU device lost (#1)',
    });

    // Wait until task #1's CPU fallback finishes so activeCpuCount returns to 0.
    await vi.waitFor(() => {
      expect(cpuPairs).toHaveLength(1);
    });

    // Task #2 wakes & fails while gpuFailed is ALREADY true -> must still kick CPU fallback!
    matchRequests[1].deferred.resolve({
      id: matchRequests[1].req.id,
      ok: false,
      error: 'GPU device lost (#2)',
    });

    const summary = await finishPromise;
    expect(summary.backend).toBe('wasm');
    expect(summary.fallbackReason).toBe('GPU device lost (#1)');
    expect(summary.results).toHaveLength(2);
    expect(summary.results.every((r) => r.count === 1)).toBe(true);
    expect(cpuPairs).toHaveLength(2);
    await session.close();
  });

  it('approxGpuEntryBytes counts 4-byte-aligned Uint8Array descriptors with dim % 4 === 0 at 1 B/dim', () => {
    const dim = 128;
    const n = 100;
    const u8Aligned = new Uint8Array(n * dim);
    const expectedNormBytes = Math.max(GPU_MIN_BUFFER_BYTES, n * 4);
    expect(approxGpuEntryBytes(u8Aligned, dim)).toBe(n * dim * 1 + expectedNormBytes);

    // Non-4-byte-aligned dim uses 4 B/dim.
    const u8OddDim = new Uint8Array(10 * 13);
    expect(approxGpuEntryBytes(u8OddDim, 13)).toBe(10 * 13 * 4 + 10 * 4);

    // Float32Array always uses 4 B/dim.
    const f32 = new Float32Array(n * dim);
    expect(approxGpuEntryBytes(f32, dim)).toBe(n * dim * 4 + expectedNormBytes);
  });

  it('does not trigger high-pressure GPU LRU refetch when 4-byte-aligned Uint8Array descriptors fit at 1 B/dim', async () => {
    // 16 MiB budget -> 75% high-pressure threshold is 12 MiB.
    // 24,000 * 128 = 3,072,000 bytes (~3 MiB) per image.
    // Two images = ~6.19 MiB at 1 B/dim (< 12 MiB: NO pressure), whereas 4 B/dim would be ~24.77 MiB (> 12 MiB: HIGH pressure).
    const dim = 128;
    const descLen = 24_000 * dim;
    const sharedA = new Uint8Array(descLen);
    const sharedB = new Uint8Array(descLen);
    const loadCalls: string[] = [];
    let matchAttempt = 0;
    let nextId = 1;

    const gpuWorker: SessionManagedWorker = {
      dead: false,
      request: async <T,>(_id: number, message: unknown): Promise<T> => {
        const req = message as GpuMatchWorkerRequest;
        if (req.type === 'begin') {
          return {
            id: req.id,
            ok: true,
            type: 'begin',
            result: { ok: true, adapter: 'mock', budgetBytes: GPU_MIN_CACHE_BUDGET_BYTES },
          } as unknown as T;
        }
        if (req.type === 'match') {
          matchAttempt += 1;
          if (matchAttempt === 1) {
            // Report only 'b' missing; at 1 B/dim LRU is NOT under high pressure, so 'a' must NOT be refetched.
            return { id: req.id, ok: true, type: 'match', needs: ['b'] } as unknown as T;
          }
          return {
            id: req.id,
            ok: true,
            type: 'match',
            pairs: new Uint32Array([0, 0]),
            distances: new Float32Array([0.05]),
            count: 1,
          } as unknown as T;
        }
        return { id: req.id, ok: true, type: 'end' } as unknown as T;
      },
      terminate: () => {},
    };

    const session = createMatchSession(
      {
        concurrency: 1,
        hasWebGpu: true,
        isTerminated: () => false,
        ensureAlive: () => {},
        allocId: () => nextId++,
        allocGpuRunId: () => 'run-lru',
        createAbortError: (m) => new DOMException(m ?? 'aborted', 'AbortError'),
        createGpuWorker: () => gpuWorker,
        onActiveGpuWorkerChange: () => {},
        withCpuWorker: async () => {
          throw new Error('Should stay on WebGPU');
        },
      },
      async (id) => {
        loadCalls.push(id);
        return { desc: id === 'a' ? sharedA : sharedB, owned: false };
      },
      { cacheBudgetBytes: GPU_MIN_CACHE_BUDGET_BYTES },
    );

    session.enqueuePairs([{ idA: 'a', idB: 'b' }]);
    const summary = await session.finish();
    expect(summary.backend).toBe('webgpu');
    expect(loadCalls).toEqual(['a', 'b', 'b']); // 'a' NOT refetched!
    await session.close();
  });

  it('runGlobalSfmGpu transfers only im.xy and keeps shared im.rgb and p.inliers buffers intact', async () => {
    let capturedTransfer: Transferable[] | undefined;
    let nextId = 1;
    const gpuWorker: SessionManagedWorker = {
      dead: false,
      request: async <T,>(_id: number, message: unknown, transfer?: Transferable[]): Promise<T> => {
        const req = message as GpuMatchWorkerRequest;
        if (req.type === 'begin') {
          return {
            id: req.id,
            ok: true,
            type: 'begin',
            result: { ok: true, adapter: 'mock', budgetBytes: GPU_MIN_CACHE_BUDGET_BYTES },
          } as unknown as T;
        }
        if (req.type === 'runGlobalSfm') {
          capturedTransfer = transfer;
          return { id: req.id, ok: true, type: 'runGlobalSfm', result: null } as unknown as T;
        }
        return { id: req.id, ok: true, type: 'end' } as unknown as T;
      },
      terminate: () => {},
    };

    const session = createMatchSession(
      {
        concurrency: 1,
        hasWebGpu: true,
        isTerminated: () => false,
        ensureAlive: () => {},
        allocId: () => nextId++,
        allocGpuRunId: () => 'run-global-sfm',
        createAbortError: (m) => new DOMException(m ?? 'aborted', 'AbortError'),
        createGpuWorker: () => gpuWorker,
        onActiveGpuWorkerChange: () => {},
        withCpuWorker: async () => {
          throw new Error('Unexpected CPU fallback');
        },
      },
      async () => new Uint8Array(128),
    );

    const xyA = new Float32Array([10, 20, 30, 40]);
    const rgbA = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const xyB = new Float32Array([11, 21, 31, 41]);
    const rgbB = new Uint8Array([7, 8, 9, 10, 11, 12]);
    const inliers = new Uint32Array([0, 0, 1, 1]);

    expect(session.runGlobalSfmGpu).toBeDefined();
    await session.runGlobalSfmGpu!(
      [
        { uuid: 'a', width: 64, height: 64, focalPriorPx: 64, cx: 31.5, cy: 31.5, xy: xyA, rgb: rgbA },
        { uuid: 'b', width: 64, height: 64, focalPriorPx: 64, cx: 31.5, cy: 31.5, xy: xyB, rgb: rgbB },
      ],
      [
        { idxA: 0, idxB: 1, F: [1, 0, 0, 0, 1, 0, 0, 0, 1], inliers, inlierCount: 2 },
      ],
    );

    expect(capturedTransfer).toBeDefined();
    expect(capturedTransfer).toContain(xyA.buffer);
    expect(capturedTransfer).toContain(xyB.buffer);
    expect(capturedTransfer).not.toContain(rgbA.buffer);
    expect(capturedTransfer).not.toContain(rgbB.buffer);
    expect(capturedTransfer).not.toContain(inliers.buffer);
    await session.close();
  });

  it('fails pending work cleanly when worker fires onmessageerror', async () => {
    const { createSfmWorkerPool } = await import('./workerPool');
    let createdWorker: {
      onmessage: ((event: MessageEvent<unknown>) => void) | null;
      onerror: ((event: ErrorEvent) => void) | null;
      onmessageerror?: ((event: MessageEvent<unknown>) => void) | null;
      postMessage: (msg: unknown) => void;
      terminate: () => void;
    } | null = null;
    let terminated = false;
    const pool = createSfmWorkerPool({
      concurrency: 1,
      hasWebGpu: false,
      createCpuWorker: () => {
        createdWorker = {
          onmessage: null,
          onerror: null,
          onmessageerror: null,
          postMessage: () => {
            queueMicrotask(() => {
              createdWorker?.onmessageerror?.({} as MessageEvent<unknown>);
            });
          },
          terminate: () => {
            terminated = true;
          },
        };
        return createdWorker;
      },
    });
    await expect(
      pool.runRetrieval({ op: 'vladEncode', desc: new Uint8Array(128), dim: 128, words: 4 }),
    ).rejects.toThrow(/deserialization/i);
    expect(terminated).toBe(true);
    pool.terminateAll();
  });
});
