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
});
