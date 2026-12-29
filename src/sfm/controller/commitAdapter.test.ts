import { describe, expect, it } from 'vitest';
import { CameraModelId } from '../../types/colmap';
import { KEYSTONE_CAMERA_MODEL, type KeystonePackedPoints, type KeystoneSerializedCamera } from '../keystone/types';
import type { SfmCameraDims } from '../previewChannel';
import { mapKeystoneCamera, mapKeystonePoints } from './commitAdapter';

function makeBaseCamera(overrides: Partial<KeystoneSerializedCamera> = {}): KeystoneSerializedCamera {
  return {
    uuid: 'cam-1',
    R: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    t: [0, 0, 0],
    K: { fx: 1000, fy: 1000, cx: 640, cy: 360 },
    distortion: null,
    ...overrides,
  };
}

describe('mapKeystoneCamera', () => {
  it('preserves groupKey and FULL_OPENCV model including k4..k6 distortion coefficients', () => {
    const cam = makeBaseCamera({
      uuid: 'cam-full',
      groupKey: 'sensor-a',
      modelKind: KEYSTONE_CAMERA_MODEL.FULL_OPENCV,
      distortion: {
        k1: -0.1,
        k2: 0.02,
        p1: 0.001,
        p2: -0.002,
        k3: 0.003,
        k4: 0.004,
        k5: -0.005,
        k6: 0.006,
      },
    });
    const dims = new Map<string, SfmCameraDims>([['cam-full', { width: 1920, height: 1080 }]]);
    const mapped = mapKeystoneCamera(cam, dims);

    expect(mapped.width).toBe(1920);
    expect(mapped.height).toBe(1080);
    expect(mapped.groupKey).toBe('sensor-a');
    expect(mapped.originalColmapModel).toBe(CameraModelId.FULL_OPENCV);
    expect(mapped.distortion).toEqual({
      k1: -0.1,
      k2: 0.02,
      p1: 0.001,
      p2: -0.002,
      k3: 0.003,
      k4: 0.004,
      k5: -0.005,
      k6: 0.006,
    });
  });

  it('preserves PINHOLE modelKind with null distortion and omits groupKey when undefined', () => {
    const cam = makeBaseCamera({
      uuid: 'cam-pinhole',
      modelKind: KEYSTONE_CAMERA_MODEL.PINHOLE,
      distortion: undefined,
    });
    const dims = new Map<string, SfmCameraDims>([['cam-pinhole', { width: 1280, height: 720 }]]);
    const mapped = mapKeystoneCamera(cam, dims);

    expect(mapped.originalColmapModel).toBe(CameraModelId.PINHOLE);
    expect(mapped.distortion).toBeNull();
    expect('groupKey' in mapped).toBe(false);
    expect(mapped.width).toBe(1280);
    expect(mapped.height).toBe(720);
  });

  it('falls back to cx*2+1 and cy*2+1 when dims are missing or non-positive', () => {
    const cam = makeBaseCamera({
      uuid: 'cam-missing-dims',
      K: { fx: 800, fy: 800, cx: 499.5, cy: 299.5 },
    });
    expect(mapKeystoneCamera(cam, new Map())).toMatchObject({
      width: 1000,
      height: 600,
    });

    const invalidDims = new Map<string, SfmCameraDims>([
      ['cam-missing-dims', { width: 0, height: -10 }],
    ]);
    expect(mapKeystoneCamera(cam, invalidDims)).toMatchObject({
      width: 1000,
      height: 600,
    });
  });

  it('prefers camera-carried width and height over stale dimsByUuid', () => {
    const cam = makeBaseCamera({
      uuid: 'cam-refined',
      width: 618,
      height: 411,
      K: { fx: 580.65, fy: 580.65, cx: 309, cy: 205.5 },
    });
    const staleDims = new Map<string, SfmCameraDims>([
      ['cam-refined', { width: 4946, height: 3286 }],
    ]);
    const mapped = mapKeystoneCamera(cam, staleDims);
    expect(mapped.width).toBe(618);
    expect(mapped.height).toBe(411);
  });

  it('maps remaining camera model kinds to matching COLMAP model IDs', () => {
    const dims = new Map<string, SfmCameraDims>();
    expect(
      mapKeystoneCamera(makeBaseCamera({ modelKind: KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE }), dims)
        .originalColmapModel,
    ).toBe(CameraModelId.SIMPLE_PINHOLE);
    expect(
      mapKeystoneCamera(makeBaseCamera({ modelKind: KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL }), dims)
        .originalColmapModel,
    ).toBe(CameraModelId.SIMPLE_RADIAL);
    expect(
      mapKeystoneCamera(makeBaseCamera({ modelKind: KEYSTONE_CAMERA_MODEL.RADIAL }), dims)
        .originalColmapModel,
    ).toBe(CameraModelId.RADIAL);
    expect(
      mapKeystoneCamera(makeBaseCamera({ modelKind: KEYSTONE_CAMERA_MODEL.OPENCV }), dims)
        .originalColmapModel,
    ).toBe(CameraModelId.OPENCV);
  });
});

describe('mapKeystonePoints', () => {
  it('handles empty point clouds', () => {
    const empty: KeystonePackedPoints = {
      pos: new Float64Array(0),
      col: null,
      colorMask: null,
      viewUuids: [],
      vcount: new Uint32Array(0),
      vcam: new Uint32Array(0),
      vkp: new Uint32Array(0),
      vx: null,
      vy: null,
    };
    expect(mapKeystonePoints(empty, [])).toEqual([]);
  });

  it('maps xyz, masked RGB colors, precomputed errors, and view observations', () => {
    const packed: KeystonePackedPoints = {
      pos: new Float64Array([1, 2, 3, 4, 5, 6]),
      col: new Uint8Array([10, 20, 30, 40, 50, 60]),
      colorMask: new Uint8Array([1, 0]),
      viewUuids: ['u0', 'u1'],
      vcount: new Uint32Array([2, 1]),
      vcam: new Uint32Array([0, 1, 99]), // index 99 is out of bounds -> ''
      vkp: new Uint32Array([7, 8, 9]),
      vx: new Float32Array([100, 101, 102]),
      vy: new Float32Array([200, 201, 202]),
      errors: new Float32Array([0.25, 0.75]),
    };

    const points = mapKeystonePoints(packed, []);
    expect(points).toHaveLength(2);
    expect(points[0]).toEqual({
      xyz: [1, 2, 3],
      rgb: [10, 20, 30],
      error: 0.25,
      views: [
        { uuid: 'u0', featureIdx: 7, x: 100, y: 200 },
        { uuid: 'u1', featureIdx: 8, x: 101, y: 201 },
      ],
    });
    expect(points[1]).toEqual({
      xyz: [4, 5, 6],
      rgb: [200, 200, 200],
      error: 0.75,
      views: [{ uuid: '', featureIdx: 9, x: 102, y: 202 }],
    });
  });

  it('computes mean reprojection error and uses fallback color/NaN coords when optional arrays are absent', () => {
    const cam = mapKeystoneCamera(
      makeBaseCamera({
        uuid: 'u0',
        K: { fx: 100, fy: 100, cx: 50, cy: 50 },
      }),
      new Map([['u0', { width: 100, height: 100 }]]),
    );
    const packedWithObs: KeystonePackedPoints = {
      pos: new Float64Array([0, 0, 10]),
      col: null,
      colorMask: null,
      viewUuids: ['u0'],
      vcount: new Uint32Array([1]),
      vcam: new Uint32Array([0]),
      vkp: new Uint32Array([0]),
      vx: new Float32Array([52]), // projected x = 50, err = 2px
      vy: new Float32Array([50]), // projected y = 50
    };
    const res = mapKeystonePoints(packedWithObs, [cam]);
    expect(res).toHaveLength(1);
    expect(res[0].rgb).toEqual([200, 200, 200]);
    expect(res[0].error).toBeCloseTo(2, 5);

    const packedNoXy: KeystonePackedPoints = {
      ...packedWithObs,
      vx: null,
      vy: null,
      errors: new Float32Array([0.5]),
    };
    const resNoXy = mapKeystonePoints(packedNoXy, [cam]);
    expect(Number.isNaN(resNoXy[0].views[0].x)).toBe(true);
    expect(Number.isNaN(resNoXy[0].views[0].y)).toBe(true);
  });
});
