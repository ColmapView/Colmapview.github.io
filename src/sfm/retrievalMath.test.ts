import { describe, expect, it } from 'vitest';
import { trainCodebook } from 'websfm-core/features/retrieval';
import {
  initCodebookKmeansPP,
  kmeansFarthestInSlice,
  kmeansLloydSlice,
  reduceKmeansLloydPartials,
  seededRandom,
  unscaleCodebookU8,
} from './retrievalMath';

function runSlicedKmeans(
  samples: Float32Array | Uint8Array,
  dim: number,
  requestedWords: number,
  maxIter: number,
  seed: number,
  slices: number,
) {
  const m = Math.floor(samples.length / dim);
  const { codebook, words } = initCodebookKmeansPP(samples, dim, requestedWords, seed);
  const rowsPer = Math.ceil(m / slices);
  const parts = Array.from({ length: slices }, (_, s) => {
    const start = s * rowsPer;
    const end = Math.min(m, start + rowsPer);
    return {
      samples: samples.subarray(start * dim, end * dim),
      assign: new Int32Array(end - start).fill(-1),
    };
  });
  let iterations = 0;
  for (; iterations < maxIter; iterations++) {
    const partials = parts.map((p) => kmeansLloydSlice(p.samples, dim, codebook, words, p.assign));
    const reduced = reduceKmeansLloydPartials(partials, words, dim, codebook);
    if (reduced.changed === 0) break;
    for (const emptyWord of reduced.emptyWords) {
      let bestDist = -1;
      let bestRow: Float32Array | null = null;
      for (const p of parts) {
        const far = kmeansFarthestInSlice(p.samples, dim, codebook, p.assign);
        if (far.dist > bestDist) {
          bestDist = far.dist;
          bestRow = far.row;
        }
      }
      if (bestRow) codebook.set(bestRow, emptyWord * dim);
    }
  }
  if (samples instanceof Uint8Array) unscaleCodebookU8(codebook);
  return { codebook, words, iterations };
}

describe('parallel sliced VLAD k-means', () => {
  it('matches single-thread trainCodebook bit-for-bit across slice counts', () => {
    const dim = 16;
    const m = 600;
    const rand = seededRandom(42);
    const samples = new Float32Array(m * dim);
    for (let i = 0; i < samples.length; i++) samples[i] = rand();

    const ref = trainCodebook(samples, dim, { words: 12, iterations: 15, seed: 7 });
    for (const slices of [1, 3, 4, 8]) {
      const got = runSlicedKmeans(samples, dim, 12, 15, 7, slices);
      expect(got.words).toBe(ref.words);
      expect(got.iterations).toBe(ref.iterations);
      for (let i = 0; i < ref.codebook.length; i++) {
        expect(Math.abs(got.codebook[i] - ref.codebook[i])).toBeLessThanOrEqual(1e-6);
      }
    }
  });

  it('handles empty-cluster recovery identically to trainCodebook', () => {
    const dim = 4;
    // Many duplicate points force some words empty on iterations with tied distances.
    const samples = new Float32Array(80 * dim);
    for (let i = 0; i < 80; i++) {
      const base = i % 3;
      samples.set([base * 10, base * 2, base, i < 4 ? 0.5 * i : 0], i * dim);
    }
    const ref = trainCodebook(samples, dim, { words: 8, iterations: 10, seed: 3 });
    const got = runSlicedKmeans(samples, dim, 8, 10, 3, 4);
    expect(got.words).toBe(ref.words);
    expect(got.iterations).toBe(ref.iterations);
    for (let i = 0; i < ref.codebook.length; i++) {
      expect(Math.abs(got.codebook[i] - ref.codebook[i])).toBeLessThanOrEqual(1e-5);
    }
  });

  it('matches widened Float32Array training when given packed Uint8Array samples', () => {
    const dim = 8;
    const m = 400;
    const rand = seededRandom(99);
    const u8 = new Uint8Array(m * dim);
    const f32 = new Float32Array(m * dim);
    for (let i = 0; i < u8.length; i++) {
      const v = Math.floor(rand() * 256);
      u8[i] = v;
      f32[i] = v / 512;
    }
    const ref = trainCodebook(f32, dim, { words: 10, iterations: 12, seed: 5 });
    const got = runSlicedKmeans(u8, dim, 10, 12, 5, 4);
    expect(got.words).toBe(ref.words);
    expect(got.iterations).toBe(ref.iterations);
    for (let i = 0; i < ref.codebook.length; i++) {
      expect(Math.abs(got.codebook[i] - ref.codebook[i])).toBeLessThanOrEqual(1e-5);
    }
  });
});
