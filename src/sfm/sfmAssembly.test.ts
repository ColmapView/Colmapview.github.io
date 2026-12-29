import { describe, expect, it, vi } from 'vitest';
import type { VfsPath } from '../vfs/types';
import {
  assembleWebSfmInputs,
  extractSolvedDistortion,
  toStandaloneUint8,
} from './sfmAssembly';
import { SfmFeatureStore } from './sfmFeatureStore';
import type { SfmCache } from './cache';
import type { PreparedSfmPhoto } from './inputs';

describe('sfmAssembly', () => {
  it('slices subarrays into standalone byteOffset=0 Uint8Arrays', () => {
    const backing = new Uint8Array([1, 2, 3, 4, 5]);
    const sub = backing.subarray(1, 4);
    const standalone = toStandaloneUint8(sub);
    expect(standalone.byteOffset).toBe(0);
    expect(standalone.byteLength).toBe(3);
    expect([...standalone]).toEqual([2, 3, 4]);
    expect(toStandaloneUint8(standalone)).toBe(standalone);
  });

  it('extracts non-zero non-fisheye Brown-Conrady distortion terms', () => {
    const summary = {
      selfCalDistortion: [
        { sensorId: 's1', full: true, k1: 0.1, k2: -0.02, p1: 0, p2: 0, k3: 0 },
        { imageUuid: 'u-fish', fisheye: true, k1: 0.5 },
      ],
    };
    expect(extractSolvedDistortion(summary, 'u1', 's1')).toEqual({
      k1: 0.1,
      k2: -0.02,
      k3: 0,
      p1: 0,
      p2: 0,
    });
    expect(extractSolvedDistortion(summary, 'u-fish', 's1')).toBeNull();

    // Distinct cameraGroupKeys sharing a sensorId must never collide.
    const multiGroupSummary = {
      selfCalDistortion: [
        { sensorId: 's1', cameraGroupKey: 's1:4000x3000', full: true, k1: -0.05 },
        { sensorId: 's1', cameraGroupKey: 's1:3000x4000', full: true, k1: 0.08 },
      ],
    };
    expect(extractSolvedDistortion(multiGroupSummary, 'land', 's1', 's1:4000x3000')).toEqual({ k1: -0.05 });
    expect(extractSolvedDistortion(multiGroupSummary, 'port', 's1', 's1:3000x4000')).toEqual({ k1: 0.08 });
    expect(extractSolvedDistortion(multiGroupSummary, 'other', 's1', 's1:9999x9999')).toBeNull();
  });

  it('assembles standalone image and pair buffers and strips ownership from featureStore', async () => {
    const signal = new AbortController().signal;
    const featureStore = new SfmFeatureStore({
      cache: { readFeatures: vi.fn(async () => null) } as unknown as SfmCache,
      opfsDirectoryName: null,
      fingerprint: 'fp',
      signal,
    });
    featureStore.rememberFeatures('a', {
      width: 640,
      height: 480,
      detectScale: 1,
      count: 1,
      xyScaleRespAngle: new Float32Array([10, 20, 1, 0.5, 0]),
      rgb: new Uint8Array([100, 150, 200]),
      descriptorsU8: new Uint8Array(128).fill(7),
    });

    const photos: PreparedSfmPhoto[] = [
      {
        uuid: 'a',
        path: 'images/a.jpg' as VfsPath,
        effectivePath: 'images/a.jpg' as VfsPath,
        registeredName: 'a.jpg',
        width: 640,
        height: 480,
        orientation: 1,
        hasMask: false,
        wasBaked: false,
        metadata: {},
        sensorId: 1,
        sensorGroupKey: 'g1',
        sensor: { model: 'PINHOLE' },
      } as PreparedSfmPhoto,
    ];

    const out = await assembleWebSfmInputs({
      preparedPhotos: photos,
      sensors: new Map([[1, { sensor: { model: 'PINHOLE' } }]]),
      featureStore,
      verifiedMatches: [
        {
          idA: 'a',
          idB: 'b',
          inliers: new Uint32Array([0, 0]),
          F: [1, 0, 0, 0, 1, 0, 0, 0, 1],
          inlierCount: 1,
        },
        {
          idA: 'a',
          idB: 'w',
          inliers: new Uint32Array([0, 0]),
          F: [1, 0, 0, 0, 1, 0, 0, 0, 1],
          inlierCount: 1,
          weak: true,
        },
        {
          idA: 'a',
          idB: 'c',
          inliers: new Uint32Array(0),
          F: null,
          inlierCount: 0,
        },
      ],
      concurrency: 2,
      signal,
    });

    expect(out.webSfmImages).toHaveLength(1);
    expect((out.webSfmImages[0].descU8 as Uint8Array).byteOffset).toBe(0);
    expect(out.webSfmPairs).toHaveLength(2);
    expect(out.webSfmPairs[0].weak).toBeUndefined();
    expect(out.webSfmPairs[1].weak).toBe(true);
    expect(out.rawKeypointsByUuid.has('a')).toBe(true);
    expect(featureStore.hasFeatures('a')).toBe(false);
    expect(featureStore.hasKeypoints('a')).toBe(false);
  });
});
