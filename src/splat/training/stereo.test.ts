import { describe, expect, it } from 'vitest';
import { buildImage } from '../../test/builders/colmapBuilders';
import { planStereoOverlap, planStereoPhotos } from './stereo';

type Photo = { view: { width: number; height: number } };
type Triplet = [Photo, Photo, Photo];

function photo(width = 80, height = 60): Photo {
  return { view: { width, height } };
}

// Replay the queue in order. Check the camera bindings only after all three
// writes, when overwriting a layer still needed by this triplet would show up.
function replay(triplets: Triplet[], budget: number, maxLayers = 256) {
  const pairs = triplets.map(([anchor, partner, witness]) => ({ anchor, partner, witness }));
  const plan = planStereoPhotos(pairs, budget, maxLayers);
  const layers = new Array<Photo>(plan.layers);
  const uploads: Photo[] = [];
  for (const [i, cameras] of triplets.entries()) {
    for (const [r, camera] of cameras.entries()) {
      const { layer, upload } = plan.uses[3 * i + r];
      expect(layer).toBeGreaterThanOrEqual(0);
      expect(layer).toBeLessThan(plan.layers);
      if (upload) {
        layers[layer] = camera;
        uploads.push(camera);
      }
    }
    for (const [r, camera] of cameras.entries()) {
      expect(layers[plan.uses[3 * i + r].layer]).toBe(camera);
    }
  }
  return { plan, uploads };
}

describe('stereo overlap', () => {
  const seeds = new Float32Array([0, 0, 3, 1, 1, 1]);

  it('requests only the aligned triplet but includes the backward-facing camera in the extent', () => {
    // Optical centers -1, 8, 0, 1. The first camera has 90 degrees of roll.
    const images = [
      buildImage({ qvec: [2, 0, 0, 2], tvec: [0, 1, 0] }),
      buildImage({ qvec: [0, 0, 1, 0], tvec: [8, 0, 0] }),
      buildImage(),
      buildImage({ tvec: [-1, 0, 0] }),
    ];
    const plan = planStereoOverlap(images, seeds);
    expect(plan?.indices).toEqual([0, 2, 3]);
    expect(plan?.extent).toBeCloseTo(6.6);
  });

  it('keeps rotation-only witnesses for the distant shell but skips identical poses', () => {
    const images = [0, -1, 1].map(y => buildImage({ qvec: [10, 0, y, 0] }));
    images.push(buildImage({ qvec: [0, 0, 1, 0] }));
    const plan = planStereoOverlap(images, seeds);
    expect(plan?.indices).toEqual([0, 1, 2]);
    expect(plan?.extent).toBe(3);
    expect(planStereoOverlap(images.map(() => buildImage()), seeds)).toBeUndefined();
  });

  it('leaves decoding in order when every image is needed or a registration is invalid', () => {
    const triplet = [-1, 0, 1].map(x => buildImage({ tvec: [x, 0, 0] }));
    expect(planStereoOverlap([...triplet, buildImage({ tvec: [2, 0, 0] })], seeds)).toBeUndefined();
    expect(planStereoOverlap([...triplet, buildImage({ qvec: [0, 0, 0, 0] })], seeds)).toBeUndefined();
    expect(planStereoOverlap([...triplet, buildImage({ tvec: [0, 0, 1e50] })], seeds)).toBeUndefined();
  });
});

describe('stereo texture layers', () => {
  it('uploads a photo only once across role changes and reuses dead layers for unrelated views', () => {
    const a = photo(140, 80), b = photo(60, 160), c = photo(), d = photo(), e = photo(), f = photo();
    const bytes = 140 * 160 * 4;
    const { plan, uploads } = replay([[a, b, c], [d, e, b], [c, d, a], [f, a, d]], 20 * bytes);
    expect(plan).toMatchObject({ width: 140, height: 160, layerBytes: bytes, layers: 5, uniquePhotos: 6 });
    expect(uploads).toHaveLength(6);
    expect(new Set(uploads).size).toBe(6);
  });

  it('evicts the farthest future photo rather than re-uploading a nearer one', () => {
    const a = photo(), b = photo(), c = photo(), d = photo(), e = photo();
    const { plan, uploads } = replay([[a, b, c], [d, a, e], [b, d, e], [c, b, d]], 80 * 60 * 4 * 20, 4);
    expect(plan.layers).toBe(4);
    expect(uploads).toHaveLength(6);
    expect(uploads[5]).toBe(c);
  });

  it('pins pending partner and witness layers even when the new anchor misses in a three-layer cache', () => {
    const a = photo(60, 80), b = photo(), c = photo(), d = photo(), e = photo();
    const { plan, uploads } = replay([[a, b, c], [d, c, a], [a, e, d], [b, d, e]], 80 * 80 * 4 * 4 - 1);
    expect(plan.layers).toBe(3);
    expect(uploads).toHaveLength(6);
    expect(uploads[5]).toBe(b);
  });

  it('does not allocate one layer per photograph for disjoint triplets', () => {
    const triplets = Array.from({ length: 28 }, (): Triplet => [photo(), photo(), photo()]);
    const { plan } = replay(triplets, 80 * 60 * 4 * 100);
    expect(plan.layers).toBe(3);
  });

  it('rejects a budget that fits the source pixels but not even one padded rig', () => {
    const pair = { anchor: photo(60, 80), partner: photo(), witness: photo() };
    expect(() => planStereoPhotos([pair], 80 * 60 * 4 * 3, 256)).toThrow(/budget/);
  });
});
