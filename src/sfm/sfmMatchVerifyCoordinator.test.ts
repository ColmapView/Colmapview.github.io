import { describe, expect, it, vi } from 'vitest';
import {
  SfmMatchVerifyCoordinator,
  filterVerifiedInliers,
  packMatchedCoords,
} from './sfmMatchVerifyCoordinator';
import { SfmFeatureStore } from './sfmFeatureStore';
import type { SfmCache } from './cache';
import type { SfmFeatureRecord } from './types';
import type { RawPairMatchResult, SfmWorkerPool } from './workerPool';

function makeFeature(count: number): SfmFeatureRecord {
  const xyScaleRespAngle = new Float32Array(count * 5);
  for (let i = 0; i < count; i++) {
    xyScaleRespAngle[i * 5] = i * 10;
    xyScaleRespAngle[i * 5 + 1] = i * 5;
  }
  return {
    width: 1000,
    height: 1000,
    detectScale: 1,
    count,
    xyScaleRespAngle,
    rgb: new Uint8Array(count * 3),
    descriptorsU8: new Uint8Array(count * 128),
  };
}

describe('SfmMatchVerifyCoordinator', () => {
  it('packs matched coords and filters verified inliers', () => {
    const fA = makeFeature(4);
    const fB = makeFeature(4);
    const pairs = new Uint32Array([0, 1, 2, 3, 1, 2]);
    const { ptsA, ptsB } = packMatchedCoords(fA, fB, pairs);
    expect([...ptsA]).toEqual([0, 0, 20, 10, 10, 5]);
    expect([...ptsB]).toEqual([10, 5, 30, 15, 20, 10]);

    const filtered = filterVerifiedInliers(pairs, new Float32Array([1, 0, 1]));
    expect([...filtered]).toEqual([0, 1, 1, 2]);
  });

  it('runs unified Stage 4 and Stage 4C bridge repair pass via runMatchPairs fallback', async () => {
    const writeMatchBatch = vi.fn(async () => undefined);
    const cache = {
      readFeatures: vi.fn(async () => null),
      writeMatchBatch,
    } as unknown as SfmCache;
    const signal = new AbortController().signal;
    const featureStore = new SfmFeatureStore({
      cache,
      opfsDirectoryName: null,
      fingerprint: 'fp',
      signal,
    });
    featureStore.rememberFeatures('a', makeFeature(20));
    featureStore.rememberFeatures('b', makeFeature(20));

    const makeRaw = (idA: string, idB: string): RawPairMatchResult => ({
      idA,
      idB,
      pairs: new Uint32Array(Array.from({ length: 40 }, (_, i) => i % 20)),
      distances: new Float32Array(20),
      count: 20,
    });

    const pool = {
      concurrency: 4,
      runMatchPairs: vi.fn(async (pairs) => ({
        results: pairs.map((p: { idA: string; idB: string }) => makeRaw(p.idA, p.idB)),
        backend: 'wasm' as const,
      })),
      runVerifyPair: vi.fn(async () => ({
        inlierMask: new Float32Array(20).fill(1),
        F: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      })),
    } as unknown as SfmWorkerPool;

    const coordinator = new SfmMatchVerifyCoordinator({
      cache,
      pool,
      featureStore,
      initialFingerprint: 'fp',
      initialCachedBatch: new Map(),
      signal,
      abortRun: vi.fn(),
      onProgress: vi.fn(),
    });

    await coordinator.runMatchPass([{ idA: 'a', idB: 'b' }], {
      isRepair: false,
      finishSession: false,
    });
    expect(coordinator.verifiedMatches).toHaveLength(1);
    expect(coordinator.verifiedMatches[0].inlierCount).toBe(20);

    await coordinator.flushIfDirty();
    expect(writeMatchBatch).toHaveBeenCalledTimes(1);

    coordinator.releaseMatchRetention();
    expect(coordinator.verifiedMatches).toHaveLength(0);
    expect(coordinator.updatedBatch.size).toBe(0);
  });

  it('awaits ALL chained sequential flushes (flushQueued) inside waitForVerifyDrain', async () => {
    const flushStarts: Array<() => void> = [];
    const writeMatchBatch = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          flushStarts.push(resolve);
        }),
    );
    const cache = {
      readFeatures: vi.fn(async () => null),
      writeMatchBatch,
    } as unknown as SfmCache;
    const signal = new AbortController().signal;
    const featureStore = new SfmFeatureStore({
      cache,
      opfsDirectoryName: null,
      fingerprint: 'fp',
      signal,
    });
    featureStore.rememberFeatures('a', makeFeature(20));
    featureStore.rememberFeatures('b', makeFeature(20));
    featureStore.rememberFeatures('c', makeFeature(20));

    let fakeNow = 100_000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);
    try {
      const makeRaw = (idA: string, idB: string): RawPairMatchResult => ({
        idA,
        idB,
        pairs: new Uint32Array(Array.from({ length: 40 }, (_, i) => i % 20)),
        distances: new Float32Array(20),
        count: 20,
      });

      const verifyGate2 = { resolve: () => {} };
      const verifyPromise2 = new Promise<void>((resolve) => {
        verifyGate2.resolve = resolve;
      });
      let verifyCall = 0;

      const pool = {
        concurrency: 4,
        runMatchPairs: vi.fn(async (_pairs, _load, opts) => {
          // Pair 1 arrives first (triggers flush #1), pair 2 arrives while flush #1 is in flight (sets flushQueued = true).
          opts?.onPairDone?.(makeRaw('a', 'b'), 1, 2);
          fakeNow += 20_000; // exceed MATCH_BATCH_FLUSH_INTERVAL_MS
          opts?.onPairDone?.(makeRaw('a', 'c'), 2, 2);
          return { results: [], backend: 'wasm' as const };
        }),
        runVerifyPair: vi.fn(async () => {
          verifyCall += 1;
          if (verifyCall === 2) {
            await verifyPromise2;
          }
          return {
            inlierMask: new Float32Array(20).fill(1),
            F: [
              [1, 0, 0],
              [0, 1, 0],
              [0, 0, 1],
            ],
          };
        }),
      } as unknown as SfmWorkerPool;

      const coordinator = new SfmMatchVerifyCoordinator({
        cache,
        pool,
        featureStore,
        initialFingerprint: 'fp',
        initialCachedBatch: new Map(),
        signal,
        abortRun: vi.fn(),
        onProgress: vi.fn(),
      });

      let passResolved = false;
      const passPromise = coordinator
        .runMatchPass(
          [
            { idA: 'a', idB: 'b' },
            { idA: 'a', idB: 'c' },
          ],
          { isRepair: false, finishSession: false },
        )
        .then(() => {
          passResolved = true;
        });

      // Wait for flush #1 to start (triggered by pair 1 after jumping clock).
      await vi.waitFor(() => {
        expect(writeMatchBatch).toHaveBeenCalledTimes(1);
      });

      // Advance clock past MATCH_BATCH_FLUSH_INTERVAL_MS again so pair 2 sets flushQueued = true
      // while flush #1 is still in flight.
      fakeNow += 20_000;
      verifyGate2.resolve();
      await new Promise((r) => setTimeout(r, 10));
      expect(passResolved).toBe(false);

      // Finish flush #1 -> triggers chained flush #2!
      flushStarts[0]();
      await vi.waitFor(() => {
        expect(writeMatchBatch).toHaveBeenCalledTimes(2);
      });
      await new Promise((r) => setTimeout(r, 10));
      expect(passResolved).toBe(false);

      // Finish flush #2 -> waitForVerifyDrain (and runMatchPass) now resolves!
      flushStarts[1]();
      await passPromise;
      expect(passResolved).toBe(true);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('exits waitForVerifyBackpressure immediately when AbortSignal fires', async () => {
    const cache = {
      readFeatures: vi.fn(async () => null),
      writeMatchBatch: vi.fn(async () => undefined),
    } as unknown as SfmCache;
    const ac = new AbortController();
    const featureStore = new SfmFeatureStore({
      cache,
      opfsDirectoryName: null,
      fingerprint: 'fp',
      signal: ac.signal,
    });
    featureStore.rememberFeatures('a', makeFeature(20));
    featureStore.rememberFeatures('b', makeFeature(20));

    let capturedBeforeDispatch: (() => Promise<void>) | undefined;
    let releaseVerifies!: () => void;
    const verifyHold = new Promise<void>((resolve) => {
      releaseVerifies = resolve;
    });

    let backpressureError: unknown = null;
    let backpressureSettled = false;

    const pool = {
      concurrency: 1, // maxVerifyQueueDepth = 4
      runMatchPairs: vi.fn(async (_pairs, _load, opts) => {
        capturedBeforeDispatch = opts?.beforeDispatch;
        // Enqueue 6 items (> maxVerifyQueueDepth=4) while verify hangs.
        for (let i = 0; i < 6; i++) {
          opts?.onPairDone?.(
            {
              idA: 'a',
              idB: 'b',
              pairs: new Uint32Array(Array.from({ length: 40 }, (_, k) => k % 20)),
              distances: new Float32Array(20),
              count: 20,
            },
            i + 1,
            6,
          );
        }
        // Now call beforeDispatch() — must block on backpressure until abort fires.
        try {
          await capturedBeforeDispatch!();
        } catch (err) {
          backpressureError = err;
          backpressureSettled = true;
          throw err;
        }
        return { results: [], backend: 'wasm' as const };
      }),
      runVerifyPair: vi.fn(async () => {
        await verifyHold;
        return {
          inlierMask: new Float32Array(20).fill(1),
          F: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
        };
      }),
    } as unknown as SfmWorkerPool;

    const coordinator = new SfmMatchVerifyCoordinator({
      cache,
      pool,
      featureStore,
      initialFingerprint: 'fp',
      initialCachedBatch: new Map(),
      signal: ac.signal,
      abortRun: vi.fn(),
      onProgress: vi.fn(),
    });

    const passPromise = coordinator.runMatchPass([{ idA: 'a', idB: 'b' }], {
      isRepair: false,
      finishSession: false,
    });

    await vi.waitFor(() => {
      expect(capturedBeforeDispatch).toBeDefined();
    });
    expect(backpressureSettled).toBe(false);

    // Abort must unblock waitForVerifyBackpressure immediately BEFORE verifyHold resolves.
    ac.abort(new DOMException('cancelled', 'AbortError'));
    await vi.waitFor(() => {
      expect(backpressureSettled).toBe(true);
    });
    expect(backpressureError).toMatchObject({ name: 'AbortError' });

    releaseVerifies();
    await expect(passPromise).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('omits distances for uniform RANSAC, tracks weak vs verifiedPairKeys, and upgrades weak on repair', async () => {
    const cache = {
      readFeatures: vi.fn(async () => null),
      writeMatchBatch: vi.fn(async () => undefined),
    } as unknown as SfmCache;
    const signal = new AbortController().signal;
    const featureStore = new SfmFeatureStore({
      cache,
      opfsDirectoryName: null,
      fingerprint: 'fp',
      signal,
    });
    featureStore.rememberFeatures('a', makeFeature(200));
    featureStore.rememberFeatures('b', makeFeature(200));
    featureStore.rememberFeatures('c', makeFeature(200));

    const verifyTasks: Array<Record<string, unknown>> = [];
    let pass = 0;
    const pool = {
      concurrency: 2,
      runMatchPairs: vi.fn(async (pairs, _load, opts) => {
        pass++;
        const raw: RawPairMatchResult = {
          idA: pairs[0].idA,
          idB: pairs[0].idB,
          pairs: new Uint32Array(400),
          distances: new Float32Array(200).fill(0.25),
          count: 200,
        };
        opts?.onPairDone?.(raw, 1, 1);
        return { results: [], backend: 'wasm' as const };
      }),
      runVerifyPair: vi.fn(async (task) => {
        verifyTasks.push(task as unknown as Record<string, unknown>);
        const mask = new Float32Array(200);
        // Pass 1: 20/200 = 10% (< 15% default gate) -> weak: true, relaxed spread (unique=8 >= ceil(20*0.35)=7, extent=15 >= 12)
        // Pass 2 (repair): 20/200 = 10% (>= 8% bridge gate) -> upgraded to strong!
        mask.fill(1, 0, 20);
        return {
          inlierMask: mask,
          F: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
          inlierCount: 20,
          hInlierCount: null,
          spread: { count: 20, uniqueA: 8, uniqueB: 8, extentA: 15, extentB: 15 },
        };
      }),
    } as unknown as SfmWorkerPool;

    const { BRIDGE_MIN_INLIER_RATIO, BRIDGE_RATIO_THRESHOLD } = await import(
      './sfmMatchVerifyCoordinator'
    );
    expect(BRIDGE_MIN_INLIER_RATIO).toBe(0.08);
    expect(BRIDGE_RATIO_THRESHOLD).toBe(0.90);

    const coordinator = new SfmMatchVerifyCoordinator({
      cache,
      pool,
      featureStore,
      initialFingerprint: 'fp',
      initialCachedBatch: new Map([
        [
          'a__c',
          {
            idA: 'a',
            idB: 'c',
            inliers: new Uint32Array(30),
            F: [1, 0, 0, 0, 1, 0, 0, 0, 1],
            inlierCount: 15,
          },
        ],
      ]),
      signal,
      abortRun: vi.fn(),
      onProgress: vi.fn(),
    });

    // Seeded from initialCachedBatch.
    expect(coordinator.getVerifiedPairKeys().has('a__c')).toBe(true);

    // Stage 4: kept as weak, NOT in verifiedPairKeys.
    await coordinator.runMatchPass([{ idA: 'a', idB: 'b' }], {
      isRepair: false,
      finishSession: false,
    });
    expect(pass).toBe(1);
    expect('distances' in verifyTasks[0]).toBe(false);
    expect(coordinator.verifiedMatches).toHaveLength(1);
    expect(coordinator.verifiedMatches[0].weak).toBe(true);
    expect(coordinator.getVerifiedPairKeys().has('a__b')).toBe(false);

    // Stage 4C repair: retried with bridge ratio, upgraded in place to strong.
    await coordinator.runMatchPass([{ idA: 'a', idB: 'b' }], {
      isRepair: true,
      finishSession: true,
      ratioThreshold: BRIDGE_RATIO_THRESHOLD,
    });
    expect(pass).toBe(2);
    expect(coordinator.verifiedMatches).toHaveLength(1);
    expect(coordinator.verifiedMatches[0].weak).toBeUndefined();
    expect(coordinator.getVerifiedPairKeys().has('a__b')).toBe(true);
  });
});
