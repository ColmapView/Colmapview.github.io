import { describe, expect, it } from 'vitest';
import type { SfmLivePreviewFrame, SfmPreviewCamera } from '../../sfm/types';
import { CAMERA } from '../../theme';
import {
  buildPreviewFrustumSegments,
  computePreviewBounds,
  computePreviewFitViewState,
} from './SfmLivePreview';

function makeCamera(overrides: Partial<SfmPreviewCamera> = {}): SfmPreviewCamera {
  return {
    uuid: 'cam-0',
    position: [0, 0, 0],
    quaternion: [0, 0, 0, 1],
    aspect: 4 / 3,
    fovY: 60,
    ...overrides,
  };
}

function makeFrame(overrides: Partial<SfmLivePreviewFrame> = {}): SfmLivePreviewFrame {
  const controller = new AbortController();
  return {
    signal: controller.signal,
    cameras: [],
    positions: new Float32Array(0),
    colors: null,
    cameraCount: 0,
    pointCount: 0,
    ...overrides,
  };
}

describe('buildPreviewFrustumSegments', () => {
  it('returns an empty Float32Array when there are no cameras', () => {
    const segments = buildPreviewFrustumSegments([]);
    expect(segments).toBeInstanceOf(Float32Array);
    expect(segments.length).toBe(0);
  });

  it('emits 8 segments (48 floats) per camera looking down +Z for identity orientation', () => {
    const cam = makeCamera({ position: [1, 2, 3], quaternion: [0, 0, 0, 1], fovY: 90, aspect: 2 });
    const segments = buildPreviewFrustumSegments([cam]);

    expect(segments.length).toBe(48);
    // Single camera falls back to DEFAULT_FRUSTUM_SCALE = 0.25.
    // With fovY = 90 deg, halfHeight = tan(45 deg) * 0.25 = 0.25, halfWidth = 0.5.
    const apex = [segments[0], segments[1], segments[2]];
    const bl = [segments[3], segments[4], segments[5]];
    const br = [segments[9], segments[10], segments[11]];
    const tr = [segments[15], segments[16], segments[17]];
    const tl = [segments[21], segments[22], segments[23]];

    expect(apex[0]).toBeCloseTo(1, 5);
    expect(apex[1]).toBeCloseTo(2, 5);
    expect(apex[2]).toBeCloseTo(3, 5);

    expect(bl[0]).toBeCloseTo(0.5, 5);
    expect(bl[1]).toBeCloseTo(1.75, 5);
    expect(bl[2]).toBeCloseTo(3.25, 5);

    expect(br[0]).toBeCloseTo(1.5, 5);
    expect(br[1]).toBeCloseTo(1.75, 5);
    expect(br[2]).toBeCloseTo(3.25, 5);

    expect(tr[0]).toBeCloseTo(1.5, 5);
    expect(tr[1]).toBeCloseTo(2.25, 5);
    expect(tr[2]).toBeCloseTo(3.25, 5);

    expect(tl[0]).toBeCloseTo(0.5, 5);
    expect(tl[1]).toBeCloseTo(2.25, 5);
    expect(tl[2]).toBeCloseTo(3.25, 5);

    // Closing rectangle edge tl -> bl starts at offset 42.
    expect(segments[42]).toBeCloseTo(tl[0], 5);
    expect(segments[43]).toBeCloseTo(tl[1], 5);
    expect(segments[44]).toBeCloseTo(tl[2], 5);
    expect(segments[45]).toBeCloseTo(bl[0], 5);
    expect(segments[46]).toBeCloseTo(bl[1], 5);
    expect(segments[47]).toBeCloseTo(bl[2], 5);
  });

  it('rotates the frustum forward axis by camera.quaternion', () => {
    // 90° yaw around +Y rotates local +Z to world +X.
    const s = Math.SQRT1_2;
    const cam = makeCamera({
      position: [0, 0, 0],
      quaternion: [0, s, 0, s],
      fovY: 60,
      aspect: 1,
    });
    const segments = buildPreviewFrustumSegments([cam]);

    // All four image-plane corners sit at +scale along world +X, centered on z = 0,
    // with lateral extent ±halfWidth = ±0.25 * tan(30°) along world Z.
    const expectedHalfWidth = 0.25 * Math.tan(Math.PI / 6);
    let sumZ = 0;
    for (const vertexOffset of [3, 9, 15, 21]) {
      expect(segments[vertexOffset + 0]).toBeCloseTo(0.25, 5);
      expect(Math.abs(segments[vertexOffset + 2])).toBeCloseTo(expectedHalfWidth, 5);
      sumZ += segments[vertexOffset + 2];
    }
    expect(sumZ).toBeCloseTo(0, 5);
  });

  it('auto-scales frustums when multiple cameras are present and leaves non-finite cameras zeroed', () => {
    const cameras = [
      makeCamera({ uuid: 'a', position: [0, 0, 0] }),
      makeCamera({ uuid: 'b', position: [100, 0, 0] }),
      makeCamera({ uuid: 'bad', position: [Number.NaN, 0, 0] }),
    ];
    const segments = buildPreviewFrustumSegments(cameras);
    expect(segments.length).toBe(3 * 48);

    // For cameras 100 units apart, auto scale is much larger than default 0.25 (3.0 = 0.03 * 100).
    const firstCornerZ = segments[5];
    expect(firstCornerZ).toBeCloseTo(3, 2);

    // Non-finite camera stays finite (all zeros).
    for (let i = 2 * 48; i < 3 * 48; i++) {
      expect(segments[i]).toBe(0);
    }
  });
});

describe('computePreviewBounds', () => {
  it('returns null when there are no finite camera or point positions', () => {
    expect(computePreviewBounds(makeFrame())).toBeNull();
    expect(computePreviewBounds(makeFrame({
      cameras: [makeCamera({ position: [Number.NaN, 0, 0] })],
      positions: new Float32Array([Number.POSITIVE_INFINITY, 1, 2]),
      cameraCount: 1,
      pointCount: 1,
    }))).toBeNull();
  });

  it('computes 5th-95th percentile outlier-rejected bounds across valid cameras and points while ignoring non-finite entries', () => {
    // 20 inlier points spanning [-1, 1] on each axis plus extreme outliers.
    const coords: number[] = [];
    for (let i = 0; i < 20; i++) {
      const t = -1 + (2 * i) / 19;
      coords.push(t, t, t);
    }
    coords.push(1e7, -1e7, 1e7);
    coords.push(Number.POSITIVE_INFINITY, 0, 0);

    const frame = makeFrame({
      cameras: [
        makeCamera({ uuid: 'c1', position: [0, 0, 0] }),
        makeCamera({ uuid: 'c-bad', position: [Number.NaN, 99, 0] }),
      ],
      positions: new Float32Array(coords),
      cameraCount: 2,
      pointCount: Math.floor(coords.length / 3),
    });

    const bounds = computePreviewBounds(frame);
    expect(bounds).not.toBeNull();
    // Outliers at ±1e7 are rejected by the 5th-95th percentile clamp.
    expect(Math.abs(bounds!.center[0])).toBeLessThan(0.2);
    expect(Math.abs(bounds!.center[1])).toBeLessThan(0.2);
    expect(Math.abs(bounds!.center[2])).toBeLessThan(0.2);
    expect(bounds!.radius).toBeGreaterThan(0.5);
    expect(bounds!.radius).toBeLessThan(3);
  });

  it('clamps preview bounds radius to CAMERA.farPlane * 0.5', () => {
    const maxRadius = CAMERA.farPlane * 0.5;
    const frame = makeFrame({
      cameras: [
        makeCamera({ uuid: 'c1', position: [-1e6, 0, 0] }),
        makeCamera({ uuid: 'c2', position: [1e6, 0, 0] }),
      ],
      positions: new Float32Array(0),
      cameraCount: 2,
      pointCount: 0,
    });

    const bounds = computePreviewBounds(frame);
    expect(bounds).not.toBeNull();
    expect(bounds!.radius).toBe(maxRadius);

    const fit = computePreviewFitViewState(bounds!, CAMERA.fov);
    expect(fit.target).toEqual(bounds!.center);
    expect(fit.distance).toBeLessThanOrEqual(maxRadius);
    expect(fit.quaternion).toEqual([0, 0, 0, 1]);
  });

  it('computes a cameraStore view state looking down -Z at the preview center', () => {
    const fit = computePreviewFitViewState({ center: [1, 2, 3], radius: 4 }, 60);
    expect(fit.target).toEqual([1, 2, 3]);
    expect(fit.quaternion).toEqual([0, 0, 0, 1]);
    expect(fit.position[0]).toBeCloseTo(1, 5);
    expect(fit.position[1]).toBeCloseTo(2, 5);
    expect(fit.position[2]).toBeCloseTo(3 + fit.distance, 5);
    expect(fit.distance).toBeCloseTo((4 / Math.sin(Math.PI / 6)) * 1.4, 5);
  });
});
