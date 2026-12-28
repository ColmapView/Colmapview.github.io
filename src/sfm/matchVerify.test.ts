import { describe, expect, it } from 'vitest';
import { topKSimilar, vladEncode } from 'websfm-core/features/retrieval';
import { descriptorsAsFloat, SIFT_U8_SCALE } from 'websfm-core/features/siftDescriptors';
import {
  VLAD_MAX_DESCRIPTORS,
  prepareVladCodebookU8,
  topKSimilarSymmetric,
  vladEncodeU8,
} from './retrievalMath';
import { createSfmWorkerPool, type WorkerLike } from './workerPool';

function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomNormalizedVectors(count: number, dim: number, seed: number): Float32Array {
  const rand = seededRandom(seed);
  const out = new Float32Array(count * dim);
  for (let i = 0; i < count; i++) {
    let norm2 = 0;
    const base = i * dim;
    for (let d = 0; d < dim; d++) {
      const v = rand() * 2 - 1;
      out[base + d] = v;
      norm2 += v * v;
    }
    const inv = norm2 > 0 ? 1 / Math.sqrt(norm2) : 0;
    for (let d = 0; d < dim; d++) out[base + d] *= inv;
  }
  return out;
}

function randomU8Descriptors(rows: number, dim: number, seed: number): Uint8Array {
  const rand = seededRandom(seed);
  const out = new Uint8Array(rows * dim);
  for (let i = 0; i < rows; i++) {
    const base = i * dim;
    let norm2 = 0;
    const tmp = new Float32Array(dim);
    for (let d = 0; d < dim; d++) {
      const v = rand();
      tmp[d] = v;
      norm2 += v * v;
    }
    const inv = 1 / Math.sqrt(norm2);
    for (let d = 0; d < dim; d++) {
      out[base + d] = Math.min(255, Math.round(tmp[d] * inv * SIFT_U8_SCALE));
    }
  }
  return out;
}

describe('vladEncodeU8', () => {
  it('matches reference vladEncode on packed uint8 descriptors', () => {
    const dim = 128;
    const words = 16;
    const rows = 240;
    const descU8 = randomU8Descriptors(rows, dim, 101);
    const descF32 = descriptorsAsFloat(descU8);
    const codebook = randomNormalizedVectors(words, dim, 202);

    const ref = vladEncode(descF32, dim, codebook, words);
    const fast = vladEncodeU8(descU8, dim, codebook, words);
    const prepared = prepareVladCodebookU8(codebook, dim, words, 7);
    const fastCached = vladEncodeU8(descU8, dim, codebook, words, prepared);

    expect(fast.length).toBe(ref.length);
    let maxDiff = 0;
    for (let i = 0; i < ref.length; i++) {
      const diff = Math.abs(fast[i] - ref[i]);
      if (diff > maxDiff) maxDiff = diff;
      // Prepared codebook cache must be bit-identical to uncached vladEncodeU8.
      expect(fastCached[i]).toBe(fast[i]);
    }
    expect(maxDiff).toBeLessThan(1e-5);
  });

  it('returns zero vectors for empty descriptors or zero words', () => {
    const dim = 8;
    const words = 4;
    const codebook = randomNormalizedVectors(words, dim, 1);
    expect(vladEncodeU8(new Uint8Array(0), dim, codebook, words)).toEqual(
      new Float32Array(words * dim),
    );
    expect(vladEncodeU8(new Uint8Array(16), dim, new Float32Array(0), 0)).toEqual(
      new Float32Array(0),
    );
  });

  it('subsamples deterministically above VLAD_MAX_DESCRIPTORS rows', () => {
    const dim = 8;
    const words = 4;
    const rows = VLAD_MAX_DESCRIPTORS + 500;
    const descU8 = randomU8Descriptors(rows, dim, 303);
    const codebook = randomNormalizedVectors(words, dim, 404);

    // Build the exact same stride-subsampled float32 rows used by matchVerify.worker.ts.
    const subF32 = new Float32Array(VLAD_MAX_DESCRIPTORS * dim);
    const step = rows / VLAD_MAX_DESCRIPTORS;
    for (let s = 0; s < VLAD_MAX_DESCRIPTORS; s++) {
      const idx = Math.min(rows - 1, Math.floor(s * step));
      const src = descriptorsAsFloat(descU8.subarray(idx * dim, (idx + 1) * dim));
      subF32.set(src, s * dim);
    }

    const ref = vladEncode(subF32, dim, codebook, words);
    const fast = vladEncodeU8(descU8, dim, codebook, words);
    let maxDiff = 0;
    for (let i = 0; i < ref.length; i++) {
      maxDiff = Math.max(maxDiff, Math.abs(fast[i] - ref[i]));
    }
    expect(maxDiff).toBeLessThan(1e-5);
  });
});

describe('topKSimilarSymmetric', () => {
  function expectExactParity(vectors: Float32Array, n: number, dim: number, k: number): void {
    const ref = topKSimilar(vectors, dim, k);
    const sym = topKSimilarSymmetric(vectors, n, dim, k);

    expect(sym.k).toBe(ref.k);
    expect(Array.from(sym.index)).toEqual(Array.from(ref.index));
    expect(sym.score.length).toBe(ref.score.length);
    for (let i = 0; i < ref.score.length; i++) {
      if (Number.isNaN(ref.score[i])) {
        expect(Number.isNaN(sym.score[i])).toBe(true);
      } else {
        expect(Object.is(sym.score[i], ref.score[i])).toBe(true);
      }
    }
  }

  it('has exact index and float32 score parity with reference topKSimilar on random vectors', () => {
    const n = 37;
    const dim = 64;
    const vectors = randomNormalizedVectors(n, dim, 555);
    expectExactParity(vectors, n, dim, 1);
    expectExactParity(vectors, n, dim, 8);
    expectExactParity(vectors, n, dim, 20);
  });

  it('never includes self in any row neighbor list', () => {
    const n = 16;
    const dim = 16;
    const vectors = randomNormalizedVectors(n, dim, 666);
    const k = 15;
    const sym = topKSimilarSymmetric(vectors, n, dim, k);
    for (let i = 0; i < n; i++) {
      for (let q = 0; q < k; q++) {
        expect(sym.index[i * k + q]).not.toBe(i);
      }
    }
  });

  it('matches tie-breaking order identically for duplicated and orthogonal vectors', () => {
    const dim = 4;
    const vectors = new Float32Array([
      1, 0, 0, 0,
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 1, 0, 0,
      1, 0, 0, 0,
      0, 0, 1, 0,
    ]);
    expectExactParity(vectors, 6, dim, 3);
    expectExactParity(vectors, 6, dim, 5);
  });

  it('fills slots past n - 1 with -1 and NaN when topK > n - 1', () => {
    const n = 4;
    const dim = 8;
    const k = 7;
    const vectors = randomNormalizedVectors(n, dim, 777);
    expectExactParity(vectors, n, dim, k);

    const sym = topKSimilarSymmetric(vectors, n, dim, k);
    for (let i = 0; i < n; i++) {
      for (let q = n - 1; q < k; q++) {
        expect(sym.index[i * k + q]).toBe(-1);
        expect(Number.isNaN(sym.score[i * k + q])).toBe(true);
      }
    }
  });

  it('handles degenerate sizes cleanly', () => {
    expect(topKSimilarSymmetric(new Float32Array(0), 0, 8, 5)).toEqual({
      index: new Int32Array(0),
      score: new Float32Array(0),
      k: 5,
    });
    expect(topKSimilarSymmetric(randomNormalizedVectors(3, 8, 1), 3, 8, 0)).toEqual({
      index: new Int32Array(0),
      score: new Float32Array(0),
      k: 0,
    });
    const single = topKSimilarSymmetric(randomNormalizedVectors(1, 8, 1), 1, 8, 3);
    expect(Array.from(single.index)).toEqual([-1, -1, -1]);
    expect(Array.from(single.score).every((v) => Number.isNaN(v))).toBe(true);
    expect(single.k).toBe(3);
  });
});

describe('workerPool VLAD codebook caching', () => {
  it('sends the codebook buffer only once per worker per codebookId', async () => {
    const seenTasks: Array<{ codebookPresent: boolean; codebookId?: number }> = [];
    const mockWorker: WorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(message: unknown) {
        const msg = message as {
          id: number;
          type: string;
          task: { op: string; codebook?: Float32Array; codebookId?: number };
        };
        seenTasks.push({
          codebookPresent: msg.task.codebook !== undefined,
          codebookId: msg.task.codebookId,
        });
        queueMicrotask(() => {
          mockWorker.onmessage?.({
            data: {
              id: msg.id,
              ok: true,
              type: 'retrieval',
              result: { vector: new Float32Array(8) },
            },
          } as MessageEvent<unknown>);
        });
      },
      terminate() {},
    };

    const pool = createSfmWorkerPool({
      concurrency: 1,
      hasWebGpu: false,
      createCpuWorker: () => mockWorker,
    });

    const codebook = new Float32Array(8);
    await pool.runRetrieval({
      op: 'vladEncode',
      desc: new Uint8Array(4),
      dim: 4,
      codebook,
      codebookId: 42,
      words: 2,
    });
    await pool.runRetrieval({
      op: 'vladEncode',
      desc: new Uint8Array(4),
      dim: 4,
      codebook,
      codebookId: 42,
      words: 2,
    });
    await pool.runRetrieval({
      op: 'vladEncode',
      desc: new Uint8Array(4),
      dim: 4,
      codebook,
      codebookId: 43,
      words: 2,
    });
    // Backwards compatibility: direct codebook without codebookId is always forwarded.
    await pool.runRetrieval({
      op: 'vladEncode',
      desc: new Uint8Array(4),
      dim: 4,
      codebook,
      words: 2,
    });

    expect(seenTasks).toEqual([
      { codebookPresent: true, codebookId: 42 },
      { codebookPresent: false, codebookId: 42 },
      { codebookPresent: true, codebookId: 43 },
      { codebookPresent: true, codebookId: undefined },
    ]);

    pool.terminateAll();
  });
});
