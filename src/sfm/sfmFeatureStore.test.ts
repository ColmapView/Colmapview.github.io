import { describe, expect, it, vi } from 'vitest';
import { decodeFeatureRecord, encodeFeatureRecord, type SfmCache } from './cache';
import { SfmFeatureStore, estimateFeatureBytes, estimateKeypointsBytes } from './sfmFeatureStore';
import type { SfmFeatureRecord } from './types';

function makeFeature(count: number, seed = 1): SfmFeatureRecord {
  const xyScaleRespAngle = new Float32Array(count * 5);
  xyScaleRespAngle.fill(seed);
  const rgb = new Uint8Array(count * 3);
  rgb.fill(seed & 0xff);
  const descriptorsU8 = new Uint8Array(count * 128);
  descriptorsU8.fill(seed & 0xff);
  return {
    width: 100,
    height: 100,
    detectScale: 1,
    count,
    xyScaleRespAngle,
    rgb,
    descriptorsU8,
  };
}

describe('SfmFeatureStore', () => {
  it('bounds feature and keypoint LRU caches by byte budget and touches on read', async () => {
    const f1 = makeFeature(2, 1);
    const featBytes = estimateFeatureBytes(f1);
    const kpBytes = estimateKeypointsBytes(f1);
    const cache = {
      readFeatures: vi.fn(async () => null),
    } as unknown as SfmCache;

    const store = new SfmFeatureStore({
      cache,
      opfsDirectoryName: 'dir-test',
      fingerprint: 'fp',
      signal: new AbortController().signal,
      featureLruMaxBytes: featBytes * 2.5,
      keypointsLruMaxBytes: kpBytes * 2.5,
    });

    store.rememberFeatures('a', f1);
    store.rememberFeatures('b', makeFeature(2, 2));
    // Touch 'a' so 'b' is oldest.
    expect(await store.loadFeatures('a')).toBe(f1);
    store.rememberFeatures('c', makeFeature(2, 3));
    expect(store.hasFeatures('a')).toBe(true);
    expect(store.hasFeatures('b')).toBe(false);
    expect(store.hasFeatures('c')).toBe(true);
    expect(store.getResidentFeatureBytes()).toBeLessThanOrEqual(featBytes * 2.5);
  });

  it('coalesces concurrent readFeatures calls and takes ownership cleanly on assembly', async () => {
    const rec = makeFeature(3, 7);
    let resolveRead!: (value: SfmFeatureRecord | null) => void;
    const readFeatures = vi.fn(() => new Promise<SfmFeatureRecord | null>((resolve) => {
      resolveRead = resolve;
    }));
    const store = new SfmFeatureStore({
      cache: { readFeatures } as unknown as SfmCache,
      opfsDirectoryName: null,
      fingerprint: 'fp',
      signal: new AbortController().signal,
    });

    const p1 = store.loadFeatures('img-1');
    const p2 = store.loadFeatures('img-1');
    resolveRead(rec);
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(rec);
    expect(r2).toBe(rec);
    expect(readFeatures).toHaveBeenCalledTimes(1);

    const taken = await store.takeForAssembly('img-1');
    expect(taken.kpSource?.count).toBe(3);
    expect(taken.loadedDesc?.owned).toBe(false);
    expect(store.hasKeypoints('img-1')).toBe(false);
    expect(store.hasFeatures('img-1')).toBe(false);
    expect(store.getResidentFeatureBytes()).toBe(0);
    expect(store.getResidentKeypointBytes()).toBe(0);
  });

  it('detaches lightweight keypoints/RGB from zero-copy SFMF buffers so evicting descriptors frees descriptor RAM', async () => {
    const raw = makeFeature(4, 9);
    const encoded = encodeFeatureRecord(raw);
    const decoded = decodeFeatureRecord(encoded);
    expect(decoded.xyScaleRespAngle.buffer).toBe(encoded.buffer);
    expect(decoded.rgb.buffer).toBe(encoded.buffer);
    expect(decoded.descriptorsU8.buffer).toBe(encoded.buffer);

    const store = new SfmFeatureStore({
      cache: { readFeatures: vi.fn(async () => null) } as unknown as SfmCache,
      opfsDirectoryName: 'dir-detach',
      fingerprint: 'fp',
      signal: new AbortController().signal,
      featureLruMaxBytes: estimateFeatureBytes(decoded) * 2,
    });

    store.rememberFeatures('a', decoded);
    store.rememberFeatures('b', makeFeature(4, 2));
    store.rememberFeatures('c', makeFeature(4, 3));
    expect(store.hasFeatures('a')).toBe(false);

    const kp = await store.loadKeypoints('a');
    expect(kp).not.toBeNull();
    expect(kp!.xyScaleRespAngle.buffer).not.toBe(encoded.buffer);
    expect(kp!.rgb.buffer).not.toBe(encoded.buffer);
    expect(kp!.xyScaleRespAngle).toEqual(raw.xyScaleRespAngle);
    expect(kp!.rgb).toEqual(raw.rgb);
  });
});
