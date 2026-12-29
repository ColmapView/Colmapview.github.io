import { describe, expect, it } from 'vitest';
import {
  appendSequentialMultiScaleHops,
  filterRetrievalIndexExcludingWindow,
  planBridgeRepairPairs,
  selectDiverseRetrievalIndex,
} from './pairPlanning';
import { topKSimilarSymmetric } from './retrievalMath';

function buildNormalizedVectors(n: number, dim: number): Float32Array {
  const vecs = new Float32Array(n * dim);
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };
  for (let i = 0; i < n; i++) {
    let normSq = 0;
    for (let d = 0; d < dim; d++) {
      const v = rand();
      vecs[i * dim + d] = v;
      normSq += v * v;
    }
    const inv = 1 / Math.sqrt(normSq);
    for (let d = 0; d < dim; d++) vecs[i * dim + d] *= inv;
  }
  return vecs;
}

function buildSimMatrix(vecs: Float32Array, n: number, dim: number): Float32Array {
  const sim = new Float32Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let s = 0;
      for (let d = 0; d < dim; d++) s += vecs[i * dim + d] * vecs[j * dim + d];
      sim[i * n + j] = s;
      sim[j * n + i] = s;
    }
  }
  return sim;
}

describe('pairPlanning similarityMatrix acceleration', () => {
  it('selectDiverseRetrievalIndex matches exact vector dots when given similarityMatrix', () => {
    const n = 20;
    const dim = 32;
    const vecs = buildNormalizedVectors(n, dim);
    const sim = buildSimMatrix(vecs, n, dim);
    const poolK = 12;
    const top = topKSimilarSymmetric(vecs, n, dim, poolK);

    const viaDots = selectDiverseRetrievalIndex(vecs, dim, top.index, top.score, n, 4, 4, poolK);
    const viaMatrix = selectDiverseRetrievalIndex(vecs, dim, top.index, top.score, n, 4, 4, poolK, sim);

    expect(viaMatrix.width).toBe(viaDots.width);
    expect(Array.from(viaMatrix.index)).toEqual(Array.from(viaDots.index));
  });

  it('planBridgeRepairPairs uses precomputed similarityMatrix for O(1) dot lookups', () => {
    const n = 6;
    const dim = 16;
    const vecs = buildNormalizedVectors(n, dim);
    const sim = buildSimMatrix(vecs, n, dim);
    const photos = Array.from({ length: n }, (_, i) => ({
      uuid: `p${i}`,
      registeredName: `p${i}.jpg`,
    }));
    // Two disconnected 3-camera components: {0,1,2} and {3,4,5}.
    const mkMatch = (idA: string, idB: string) => ({
      idA,
      idB,
      inliers: new Uint32Array(0),
      F: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      inlierCount: 30,
    });
    const verified = [
      mkMatch('p0', 'p1'), mkMatch('p1', 'p2'), mkMatch('p0', 'p2'),
      mkMatch('p3', 'p4'), mkMatch('p4', 'p5'), mkMatch('p3', 'p5'),
    ];
    const verifiedKeys = new Set(verified.map((m) => `${m.idA}__${m.idB}`));

    const viaVlad = planBridgeRepairPairs(photos, verified, verifiedKeys, vecs, dim, false);
    const viaSim = planBridgeRepairPairs(photos, verified, verifiedKeys, null, 0, false, null, 0, sim);

    expect(viaSim).toEqual(viaVlad);
    expect(viaSim.length).toBeGreaterThan(0);
  });

  it('selects globally highest cross-component similarity even when simTopIndex lists compB under compA[0]', () => {
    const n = 6;
    const dim = 4;
    // Component A: {0, 1, 2}, Component B: {3, 4, 5}.
    // Image 0 has mild similarity to all of B, while image 2 <-> image 5 is an exact match (score 1.0).
    const vecs = new Float32Array([
      0.5, 0.5, 0.5, 0.5, // 0
      0, 1, 0, 0,         // 1
      1, 0, 0, 0,         // 2 (best cross-component match with 5)
      0.1, 0.9, 0.4, 0,   // 3
      0.2, 0.8, 0.5, 0,   // 4
      1, 0, 0, 0,         // 5
    ]);
    const sim = buildSimMatrix(vecs, n, dim);
    const top = topKSimilarSymmetric(vecs, n, dim, n - 1);
    const photos = Array.from({ length: n }, (_, i) => ({
      uuid: `p${i}`,
      registeredName: `p${i}.jpg`,
    }));
    const mkMatch = (idA: string, idB: string) => ({
      idA,
      idB,
      inliers: new Uint32Array(0),
      F: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      inlierCount: 30,
    });
    const verified = [
      mkMatch('p0', 'p1'), mkMatch('p1', 'p2'), mkMatch('p0', 'p2'),
      mkMatch('p3', 'p4'), mkMatch('p4', 'p5'), mkMatch('p3', 'p5'),
    ];
    const verifiedKeys = new Set(verified.map((m) => `${m.idA}__${m.idB}`));

    const bridge = planBridgeRepairPairs(photos, verified, verifiedKeys, vecs, dim, false, top.index, n - 1, sim);
    expect(bridge[0]).toEqual({ idA: 'p2', idB: 'p5' });
  });

  it('appendSequentialMultiScaleHops adds exponential hops up to the sequence-length cap', () => {
    const pairs: Array<[string, string]> = [];
    const seen = new Set<string>();
    const push = (a: string, b: string) => {
      const key = `${a}--${b}`;
      if (!seen.has(key)) {
        seen.add(key);
        pairs.push([a, b]);
      }
    };

    const uuids120 = Array.from({ length: 120 }, (_, i) => `f${i}`);
    appendSequentialMultiScaleHops(uuids120, push);
    expect(seen.has('f0--f15')).toBe(true);
    expect(seen.has('f0--f22')).toBe(true);
    expect(seen.has('f0--f32')).toBe(true);
    expect(seen.has('f0--f48')).toBe(true);
    expect(pairs.length).toBe((120 - 15) + (120 - 22) + (120 - 32) + (120 - 48));

    // Small sequence (n = 30 -> maxHop = 18) only emits hop 15.
    const smallSeen = new Set<string>();
    const uuids30 = Array.from({ length: 30 }, (_, i) => `s${i}`);
    appendSequentialMultiScaleHops(uuids30, (a, b) => smallSeen.add(`${a}--${b}`));
    expect(smallSeen.has('s0--s15')).toBe(true);
    expect(smallSeen.has('s0--s22')).toBe(false);
  });

  it('filterRetrievalIndexExcludingWindow skips local and wraparound window neighbors', () => {
    const n = 30;
    const poolK = 8;
    const k = 3;
    const topIndex = new Int32Array(n * poolK).fill(-1);
    // For frame 0, put nearby (1, 2, 10), wraparound (29, 25), and distant (14, 15, 18).
    topIndex.set([1, 2, 10, 29, 25, 14, 15, 18], 0);
    const filtered = filterRetrievalIndexExcludingWindow(topIndex, n, poolK, k, 10);
    expect(Array.from(filtered.subarray(0, k))).toEqual([14, 15, 18]);
  });
});
