import { describe, expect, it } from 'vitest';
import { parseCamerasBinary } from '../parsers/cameras';
import { parseImagesBinary } from '../parsers/images';
import { parsePoints3DBinary } from '../parsers/points3d';
import { CameraModelId, UNMATCHED_POINT3D_ID } from '../types/colmap';
import { getCameraModelNumParams } from '../utils/cameraModelRegistry';
import { readBlobArrayBuffer } from '../vfs/opfsIo';
import type { VfsPath, WritableVfsOverlay } from '../vfs/types';
import {
  buildColmapFromWebSfm,
  distortNormalizedPoint,
  rotationToQuat,
  selectColmapCameraModel,
} from './commit';
import type { SfmSolvedCamera, SfmSolvedPoint } from './types';

function makeCamera(overrides: Partial<SfmSolvedCamera> = {}): SfmSolvedCamera {
  return {
    uuid: 'cam-1',
    width: 1920,
    height: 1080,
    R: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    t: [0, 0, 0],
    K: { fx: 1200, fy: 1200, cx: 959.5, cy: 539.5 },
    distortion: null,
    ...overrides,
  };
}

function makeInMemoryOverlay(): WritableVfsOverlay & {
  readonly files: Map<string, Uint8Array>;
  readonly removed: string[];
} {
  const files = new Map<string, Uint8Array>();
  const removed: string[] = [];

  return {
    id: 'memory-overlay',
    kind: 'overlay',
    readonly: false,
    enumerable: true,
    opfsDirectoryName: null,
    files,
    removed,
    list: async () =>
      [...files.entries()].map(([path, data]) => ({
        path: path as VfsPath,
        size: data.byteLength,
        kind: 'file' as const,
      })),
    stat: async (path) => {
      const data = files.get(path);
      return data ? { path, size: data.byteLength, kind: 'file' } : null;
    },
    readFile: async (path) => {
      const data = files.get(path);
      if (!data) return null;
      return new File([new Uint8Array(data)], path.split('/').pop() ?? path);
    },
    readRange: async (path, offset, length) => {
      const data = files.get(path);
      if (!data) return null;
      const slice = data.subarray(offset, offset + length);
      const copy = new Uint8Array(slice.byteLength);
      copy.set(slice);
      return copy;
    },
    openSeekableFile: async (path) => {
      const data = files.get(path);
      if (!data) return null;
      return new File([new Uint8Array(data)], path.split('/').pop() ?? path);
    },
    write: async (path, data) => {
      let bytes: Uint8Array;
      if (data instanceof Blob) {
        bytes = new Uint8Array(await data.arrayBuffer());
      } else if (ArrayBuffer.isView(data)) {
        bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
      } else {
        throw new Error('Unexpected stream in test overlay');
      }
      files.set(path, bytes);
      return { path, size: bytes.byteLength, kind: 'file' };
    },
    remove: async (path) => {
      removed.push(path);
      files.delete(path);
    },
    removePrefix: async (prefix) => {
      for (const key of [...files.keys()]) {
        if (key === prefix || key.startsWith(`${prefix}/`)) {
          files.delete(key);
        }
      }
    },
    dispose: async () => {},
  };
}

describe('selectColmapCameraModel', () => {
  it('emits all 5 perspective models with exact +0.5 shift on cx and cy', () => {
    const pinhole = selectColmapCameraModel(makeCamera(), 'pinhole');
    expect(pinhole.modelId).toBe(CameraModelId.PINHOLE);
    expect(pinhole.params).toEqual([1200, 1200, 960, 540]);
    expect(pinhole.params).toHaveLength(getCameraModelNumParams(pinhole.modelId));

    const simpleRadial = selectColmapCameraModel(
      makeCamera({ distortion: { k1: -0.1 } }),
      'radial',
    );
    expect(simpleRadial.modelId).toBe(CameraModelId.SIMPLE_RADIAL);
    expect(simpleRadial.params).toEqual([1200, 960, 540, -0.1]);
    expect(simpleRadial.params).toHaveLength(getCameraModelNumParams(simpleRadial.modelId));

    const radial = selectColmapCameraModel(
      makeCamera({ distortion: { k1: -0.1, k2: 0.02 } }),
      'radial2',
    );
    expect(radial.modelId).toBe(CameraModelId.RADIAL);
    expect(radial.params).toEqual([1200, 960, 540, -0.1, 0.02]);
    expect(radial.params).toHaveLength(getCameraModelNumParams(radial.modelId));

    const opencv = selectColmapCameraModel(
      makeCamera({ distortion: { k1: -0.1, k2: 0.02, p1: 0.001, p2: -0.002 } }),
      'opencv',
    );
    expect(opencv.modelId).toBe(CameraModelId.OPENCV);
    expect(opencv.params).toEqual([1200, 1200, 960, 540, -0.1, 0.02, 0.001, -0.002]);
    expect(opencv.params).toHaveLength(getCameraModelNumParams(opencv.modelId));

    const fullOpencv = selectColmapCameraModel(
      makeCamera({ distortion: { k1: -0.1, k2: 0.02, p1: 0.001, p2: -0.002, k3: 0.003 } }),
      'full_opencv',
    );
    expect(fullOpencv.modelId).toBe(CameraModelId.FULL_OPENCV);
    expect(fullOpencv.params).toEqual([1200, 1200, 960, 540, -0.1, 0.02, 0.001, -0.002, 0.003, 0, 0, 0]);
    expect(fullOpencv.params).toHaveLength(getCameraModelNumParams(fullOpencv.modelId));
  });

  it('promotes radial and radial2 to FULL_OPENCV when k3 is nonzero', () => {
    const res1 = selectColmapCameraModel(makeCamera({ distortion: { k1: -0.1, k3: 0.005 } }), 'radial');
    expect(res1.modelId).toBe(CameraModelId.FULL_OPENCV);
    expect(res1.params[8]).toBe(0.005);
    expect(res1.params.slice(9)).toEqual([0, 0, 0]);

    const res2 = selectColmapCameraModel(makeCamera({ distortion: { k1: -0.1, k2: 0.01, k3: -0.004 } }), 'radial2');
    expect(res2.modelId).toBe(CameraModelId.FULL_OPENCV);
    expect(res2.params[8]).toBe(-0.004);
  });

  it('promotes radial and radial2 to OPENCV when fx !== fy with radial distortion', () => {
    const nonSquareRadial = selectColmapCameraModel(
      makeCamera({
        K: { fx: 1200, fy: 1205, cx: 959.5, cy: 539.5 },
        distortion: { k1: -0.08 },
      }),
      'radial',
    );
    expect(nonSquareRadial.modelId).toBe(CameraModelId.OPENCV);
    expect(nonSquareRadial.params).toEqual([1200, 1205, 960, 540, -0.08, 0, 0, 0]);

    const nonSquareRadial2 = selectColmapCameraModel(
      makeCamera({
        K: { fx: 1200, fy: 1190, cx: 959.5, cy: 539.5 },
        distortion: { k1: -0.08, k2: 0.01 },
      }),
      'radial2',
    );
    expect(nonSquareRadial2.modelId).toBe(CameraModelId.OPENCV);
    expect(nonSquareRadial2.params).toEqual([1200, 1190, 960, 540, -0.08, 0.01, 0, 0]);
  });

  it('converts rotations to normalized Hamilton quaternions with qw >= 0', () => {
    expect(
      rotationToQuat([
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ]),
    ).toEqual([1, 0, 0, 0]);

    // 180 degree rotation around Y axis
    const q = rotationToQuat([
      [-1, 0, 0],
      [0, 1, 0],
      [0, 0, -1],
    ]);
    expect(q[0]).toBeGreaterThanOrEqual(0);
    expect(Math.hypot(...q)).toBeCloseTo(1, 12);
    expect(q[2]).toBeCloseTo(1, 12);
    expect(Object.is(q[0], -0)).toBe(false);
    expect(Object.is(q[1], -0)).toBe(false);
    expect(Object.is(q[3], -0)).toBe(false);
  });

  it('rejects improper reflections (det <= 0) and non-finite rotation matrices', () => {
    expect(() =>
      rotationToQuat([
        [-1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ]),
    ).toThrow(/improper or degenerate/i);
    expect(() =>
      rotationToQuat([
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ]),
    ).toThrow(/improper or degenerate/i);
    expect(() =>
      rotationToQuat([
        [Number.NaN, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ]),
    ).toThrow(/non-finite/i);
  });
});

describe('buildColmapFromWebSfm binary round-trip', () => {
  it('writes valid COLMAP binary files with shared cameras, raw +0.5 keypoints, and exact track reciprocity', async () => {
    const overlay = makeInMemoryOverlay();
    // Seed stale files to confirm cleanup before writing.
    await overlay.write('sfm/sparse/cameras.bin' as VfsPath, new Uint8Array([99]));
    await overlay.write('sfm/sparse/images.bin' as VfsPath, new Uint8Array([99]));
    await overlay.write('sfm/sparse/points3D.bin' as VfsPath, new Uint8Array([99]));

    const solvedCameras: SfmSolvedCamera[] = [
      makeCamera({
        uuid: 'u1',
        groupKey: 'sensor-a',
        t: [1, 2, 3],
        K: { fx: 1000, fy: 1000, cx: 500, cy: 400 },
        distortion: { k1: -0.05, k2: 0.01 },
      }),
      makeCamera({
        uuid: 'u2',
        groupKey: 'sensor-a',
        R: [
          [0, 0, 1],
          [0, 1, 0],
          [-1, 0, 0],
        ],
        t: [-1, 0, 2],
        K: { fx: 1000, fy: 1000, cx: 500, cy: 400 },
        distortion: { k1: -0.05, k2: 0.01 },
      }),
      makeCamera({
        uuid: 'u3',
        groupKey: 'sensor-b',
        t: [0, -1, 4],
        K: { fx: 1400, fy: 1402, cx: 600, cy: 450 },
        distortion: { k1: -0.02, k3: 0.001 },
      }),
    ];

    const photos = [
      { uuid: 'u1', path: 'images/001.jpg' as VfsPath, registeredName: '001.jpg' },
      { uuid: 'u2', path: 'images/002.jpg' as VfsPath, registeredName: '002.jpg' },
      { uuid: 'u3', path: 'images/003.jpg' as VfsPath, registeredName: '003.jpg' },
      { uuid: 'u4', path: 'images/004.jpg' as VfsPath, registeredName: '004.jpg' },
    ];

    // Raw distorted keypoints in SfmFeatureRecord stride-5 layout (x, y, scale, response, angle).
    const rawKeypointsByUuid = new Map<string, Float32Array>([
      ['u1', new Float32Array([10, 20, 1, 0.5, 0, 100, 200, 1, 0.5, 0])],
      ['u2', new Float32Array([30, 40, 1, 0.5, 0, 300, 400, 1, 0.5, 0])],
      ['u3', new Float32Array([50, 60, 1, 0.5, 0])],
    ]);

    // Intentionally pass undistorted/different view.x, view.y to verify raw keypoints take precedence.
    const solvedPoints: SfmSolvedPoint[] = [
      {
        xyz: [1, 2, 5],
        rgb: [256, -3, 128.4],
        error: 0.42,
        views: [
          { uuid: 'u1', featureIdx: 0, x: 999, y: 999 },
          { uuid: 'u2', featureIdx: 1, x: 888, y: 888 },
          { uuid: 'u3', featureIdx: 0, x: 777, y: 777 },
        ],
      },
      {
        xyz: [-2, 0.5, 7],
        rgb: [10, 20, 30],
        error: 0.15,
        views: [
          { uuid: 'u1', featureIdx: 1, x: 555, y: 555 },
          { uuid: 'u2', featureIdx: 0, x: 444, y: 444 },
          // Unregistered photo view must be ignored.
          { uuid: 'u4', featureIdx: 0, x: 1, y: 1 },
        ],
      },
    ];

    const result = await buildColmapFromWebSfm({
      solvedCameras,
      solvedPoints,
      photos,
      rawKeypointsByUuid,
      lensModel: 'radial2',
      overlay,
    });

    // Old files were removed before writing.
    expect(overlay.removed).toContain('sfm/sparse/cameras.bin');
    expect(overlay.removed).toContain('sfm/sparse/images.bin');
    expect(overlay.removed).toContain('sfm/sparse/points3D.bin');

    expect(result.registeredPaths).toEqual(['images/001.jpg', 'images/002.jpg', 'images/003.jpg']);
    expect(result.unregisteredPaths).toEqual(['images/004.jpg']);
    expect(result.cameraCount).toBe(3);
    expect(result.pointCount).toBe(2);

    // Full binary round-trip through COLMAP binary parsers.
    const parsedCameras = parseCamerasBinary(await readBlobArrayBuffer(result.camerasFile));
    const parsedImages = parseImagesBinary(await readBlobArrayBuffer(result.imagesFile));
    const parsedPoints = parsePoints3DBinary(await readBlobArrayBuffer(result.points3DFile));

    // u1 and u2 share cameraId 1 (RADIAL), u3 gets cameraId 2 (FULL_OPENCV due to k3 !== 0).
    expect(parsedCameras.size).toBe(2);
    const cam1 = parsedCameras.get(1)!;
    expect(cam1.modelId).toBe(CameraModelId.RADIAL);
    expect(cam1.params).toEqual([1000, 500.5, 400.5, -0.05, 0.01]);

    const cam2 = parsedCameras.get(2)!;
    expect(cam2.modelId).toBe(CameraModelId.FULL_OPENCV);
    expect(cam2.params).toEqual([1400, 1402, 600.5, 450.5, -0.02, 0, 0, 0, 0.001, 0, 0, 0]);

    expect(parsedImages.size).toBe(3);
    expect(parsedImages.get(1)!.cameraId).toBe(1);
    expect(parsedImages.get(2)!.cameraId).toBe(1);
    expect(parsedImages.get(3)!.cameraId).toBe(2);
    expect(parsedImages.get(1)!.name).toBe('001.jpg');

    // Verify raw distorted keypoints shifted by +0.5 were preserved.
    expect(parsedImages.get(1)!.points2D[0].xy).toEqual([10.5, 20.5]);
    expect(parsedImages.get(1)!.points2D[1].xy).toEqual([100.5, 200.5]);
    expect(parsedImages.get(2)!.points2D[0].xy).toEqual([30.5, 40.5]);
    expect(parsedImages.get(2)!.points2D[1].xy).toEqual([300.5, 400.5]);
    expect(parsedImages.get(3)!.points2D[0].xy).toEqual([50.5, 60.5]);

    // Verify RGB clamping.
    expect(parsedPoints.get(1n)!.rgb).toEqual([255, 0, 128]);
    expect(parsedPoints.get(2n)!.rgb).toEqual([10, 20, 30]);

    // Verify 100% reciprocal track <-> points2D links.
    let forwardCount = 0;
    for (const [point3DId, pt] of parsedPoints) {
      for (const el of pt.track) {
        const img = parsedImages.get(el.imageId)!;
        expect(img.points2D[el.point2DIdx].point3DId).toBe(point3DId);
        forwardCount += 1;
      }
    }

    let backwardCount = 0;
    for (const [imageId, img] of parsedImages) {
      for (let idx = 0; idx < img.points2D.length; idx++) {
        const pid = img.points2D[idx].point3DId;
        if (pid === UNMATCHED_POINT3D_ID) continue;
        const pt = parsedPoints.get(pid)!;
        expect(pt.track.some((el) => el.imageId === imageId && el.point2DIdx === idx)).toBe(true);
        backwardCount += 1;
      }
    }
    expect(forwardCount).toBe(5);
    expect(backwardCount).toBe(5);
  });

  it('preserves reciprocity when two points reference the same featureIdx', async () => {
    const overlay = makeInMemoryOverlay();
    const result = await buildColmapFromWebSfm({
      solvedCameras: [makeCamera({ uuid: 'u1' }), makeCamera({ uuid: 'u2' })],
      solvedPoints: [
        {
          xyz: [0, 0, 5],
          rgb: [10, 20, 30],
          error: 0.1,
          views: [
            { uuid: 'u1', featureIdx: 0, x: 10, y: 20 },
            { uuid: 'u2', featureIdx: 0, x: 15, y: 25 },
          ],
        },
        {
          xyz: [1, 0, 5],
          rgb: [40, 50, 60],
          error: 0.2,
          views: [
            { uuid: 'u1', featureIdx: 0, x: 10, y: 20 },
            { uuid: 'u2', featureIdx: 0, x: 15, y: 25 },
          ],
        },
      ],
      photos: [
        { uuid: 'u1', path: 'images/001.jpg' as VfsPath, registeredName: '001.jpg' },
        { uuid: 'u2', path: 'images/002.jpg' as VfsPath, registeredName: '002.jpg' },
      ],
      rawKeypointsByUuid: new Map([
        ['u1', [[10, 20]]],
        ['u2', [[15, 25]]],
      ]),
      lensModel: 'pinhole',
      overlay,
    });

    const parsedImages = parseImagesBinary(await readBlobArrayBuffer(result.imagesFile));
    const parsedPoints = parsePoints3DBinary(await readBlobArrayBuffer(result.points3DFile));

    expect(parsedImages.get(1)!.points2D).toHaveLength(2);
    expect(parsedImages.get(2)!.points2D).toHaveLength(2);
    for (const [point3DId, pt] of parsedPoints) {
      for (const el of pt.track) {
        expect(parsedImages.get(el.imageId)!.points2D[el.point2DIdx].point3DId).toBe(point3DId);
      }
    }
  });

  it('forward-distorts fallback extra 2D points and skips < 2-view tracks', async () => {
    const overlay = makeInMemoryOverlay();
    const distortion = { k1: -0.2, k2: 0.05, p1: 0.01, p2: -0.02, k3: 0.01 };
    const K = { fx: 1000, fy: 1000, cx: 500, cy: 400 };
    const result = await buildColmapFromWebSfm({
      solvedCameras: [
        makeCamera({ uuid: 'u1', K, distortion }),
        makeCamera({ uuid: 'u2', K, distortion }),
      ],
      solvedPoints: [
        {
          xyz: [0, 0, 5],
          rgb: [10, 20, 30],
          error: 0.1,
          // Only 1 surviving view -> must be skipped completely with no dangling refs.
          views: [{ uuid: 'u1', featureIdx: 0, x: 500, y: 400 }],
        },
        {
          xyz: [1, 1, 5],
          rgb: [50, 60, 70],
          error: 0.2,
          // Invalid featureIdx triggers fallback extra-2D branch -> must apply forward distortion.
          views: [
            { uuid: 'u1', featureIdx: -1, x: 700, y: 550 },
            { uuid: 'u2', featureIdx: -1, x: 300, y: 250 },
          ],
        },
      ],
      photos: [
        { uuid: 'u1', path: 'images/001.jpg' as VfsPath, registeredName: '001.jpg' },
        { uuid: 'u2', path: 'images/002.jpg' as VfsPath, registeredName: '002.jpg' },
      ],
      rawKeypointsByUuid: new Map([
        ['u1', [[10, 20]]],
        ['u2', [[15, 25]]],
      ]),
      lensModel: 'full_opencv',
      overlay,
    });

    expect(result.pointCount).toBe(1);
    const parsedImages = parseImagesBinary(await readBlobArrayBuffer(result.imagesFile));
    const parsedPoints = parsePoints3DBinary(await readBlobArrayBuffer(result.points3DFile));

    // Base keypoint 0 must remain UNMATCHED because the 1-view track was skipped.
    expect(parsedImages.get(1)!.points2D[0].point3DId).toBe(UNMATCHED_POINT3D_ID);
    expect(parsedPoints.size).toBe(1);

    const [xd1, yd1] = distortNormalizedPoint((700 - 500) / 1000, (550 - 400) / 1000, distortion);
    const pt1 = parsedImages.get(1)!.points2D[1];
    expect(pt1.xy[0]).toBeCloseTo(1000 * xd1 + 500 + 0.5, 6);
    expect(pt1.xy[1]).toBeCloseTo(1000 * yd1 + 400 + 0.5, 6);
    expect(pt1.point3DId).toBe(1n);
  });

  it('skips forward distortion on fallback view coords when viewsAlreadyDistorted is true', async () => {
    const overlay = makeInMemoryOverlay();
    const distortion = { k1: -0.2, k2: 0.05, p1: 0.01, p2: -0.02, k3: 0.01 };
    const K = { fx: 1000, fy: 1000, cx: 500, cy: 400 };
    const result = await buildColmapFromWebSfm({
      solvedCameras: [
        makeCamera({ uuid: 'u1', K, distortion }),
        makeCamera({ uuid: 'u2', K, distortion }),
      ],
      solvedPoints: [
        {
          xyz: [1, 1, 5],
          rgb: [50, 60, 70],
          error: 0.25,
          views: [
            { uuid: 'u1', featureIdx: 0, x: 700, y: 550 },
            { uuid: 'u2', featureIdx: 0, x: 300, y: 250 },
          ],
        },
      ],
      photos: [
        { uuid: 'u1', path: 'images/001.jpg' as VfsPath, registeredName: '001.jpg' },
        { uuid: 'u2', path: 'images/002.jpg' as VfsPath, registeredName: '002.jpg' },
      ],
      viewsAlreadyDistorted: true,
      lensModel: 'full_opencv',
      overlay,
    });

    expect(result.pointCount).toBe(1);
    const parsedImages = parseImagesBinary(await readBlobArrayBuffer(result.imagesFile));
    const pt1 = parsedImages.get(1)!.points2D[0];
    const pt2 = parsedImages.get(2)!.points2D[0];
    expect(pt1.xy[0]).toBeCloseTo(700.5, 6);
    expect(pt1.xy[1]).toBeCloseTo(550.5, 6);
    expect(pt2.xy[0]).toBeCloseTo(300.5, 6);
    expect(pt2.xy[1]).toBeCloseTo(250.5, 6);
    expect(pt1.point3DId).toBe(1n);
    expect(pt2.point3DId).toBe(1n);
  });

  it('returns an in-memory directModel matching parsed COLMAP binaries bit-for-bit', async () => {
    const overlay = makeInMemoryOverlay();
    const K = { fx: 1000, fy: 1000, cx: 500, cy: 400 };
    const result = await buildColmapFromWebSfm({
      solvedCameras: [
        makeCamera({ uuid: 'u1', K, distortion: { k1: -0.1 } }),
        makeCamera({ uuid: 'u2', K, distortion: { k1: -0.1 }, t: [1, 0, 0] }),
      ],
      solvedPoints: [
        {
          xyz: [0.5, 0.25, 4],
          rgb: [10, 200, 30],
          error: 0.125,
          views: [
            { uuid: 'u1', featureIdx: 0, x: 510, y: 420 },
            { uuid: 'u2', featureIdx: 0, x: 490, y: 380 },
          ],
        },
      ],
      photos: [
        { uuid: 'u1', path: 'images/001.jpg' as VfsPath, registeredName: '001.jpg' },
        { uuid: 'u2', path: 'images/002.jpg' as VfsPath, registeredName: '002.jpg' },
      ],
      rawKeypointsByUuid: new Map([
        ['u1', new Float32Array([510, 420, 1, 1, 0, 100, 200, 1, 1, 0])],
        ['u2', new Float32Array([490, 380, 1, 1, 0])],
      ]),
      lensModel: 'radial',
      overlay,
    });

    expect(result.directModel).toBeDefined();
    const parsedCameras = parseCamerasBinary(await readBlobArrayBuffer(result.camerasFile));
    const parsedImages = parseImagesBinary(await readBlobArrayBuffer(result.imagesFile));
    const parsedPoints = parsePoints3DBinary(await readBlobArrayBuffer(result.points3DFile));

    expect(result.directModel!.cameras).toEqual(parsedCameras);
    expect(result.directModel!.images).toEqual(parsedImages);
    expect(result.directModel!.points3D).toEqual(parsedPoints);
    expect(result.directModel!.images.get(1)!.points2D[1].point3DId).toBe(UNMATCHED_POINT3D_ID);
  });
});
