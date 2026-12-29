import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearSfmPreview,
  convertLiveSnapshotToPreview,
  getSfmPreview,
  setSfmPreview,
  subscribeSfmPreview,
} from './previewChannel';
import type { SfmLivePreviewFrame } from './types';

function makeFrame(signal: AbortSignal, cameraCount = 1): SfmLivePreviewFrame {
  return {
    signal,
    cameras: [],
    positions: new Float32Array(0),
    colors: null,
    cameraCount,
    pointCount: 0,
  };
}

describe('previewChannel', () => {
  afterEach(() => {
    clearSfmPreview();
  });

  it('notifies subscribers on set/clear and respects unsubscribe', () => {
    const listener = vi.fn();
    const unsub = subscribeSfmPreview(listener);
    const controller = new AbortController();
    const frame = makeFrame(controller.signal, 3);

    setSfmPreview(frame);
    expect(getSfmPreview()).toBe(frame);
    expect(listener).toHaveBeenCalledTimes(1);

    unsub();
    clearSfmPreview();
    expect(getSfmPreview()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);

    // Calling clear again is a no-op.
    clearSfmPreview();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('auto-retires preview when its AbortSignal aborts and ignores replaced signals', () => {
    const listener = vi.fn();
    const unsub = subscribeSfmPreview(listener);

    const c1 = new AbortController();
    const c2 = new AbortController();
    const f1 = makeFrame(c1.signal, 1);
    const f2 = makeFrame(c2.signal, 2);

    setSfmPreview(f1);
    setSfmPreview(f2);
    expect(getSfmPreview()).toBe(f2);

    // Aborting old signal does not clear the newer frame.
    c1.abort();
    expect(getSfmPreview()).toBe(f2);

    // Aborting active signal auto-retires the frame.
    c2.abort();
    expect(getSfmPreview()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(3);

    unsub();
  });

  it('ignores already-aborted frames on set and clears if matching current signal', () => {
    const active = new AbortController();
    const fActive = makeFrame(active.signal, 2);
    setSfmPreview(fActive);

    const stale = new AbortController();
    stale.abort();
    setSfmPreview(makeFrame(stale.signal, 99));
    expect(getSfmPreview()).toBe(fActive);

    active.abort();
    setSfmPreview(fActive);
    expect(getSfmPreview()).toBeNull();
  });
});

describe('convertLiveSnapshotToPreview', () => {
  it('converts camera poses (matching -R^T * t), intrinsics, positions, and colors', () => {
    const controller = new AbortController();
    // 90° rotation around Z: R * [x, y, z] = [-y, x, z]
    const R = [
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, 1],
    ];
    const t = [1, 2, 3];
    // Expected camera centre C = -R^T * t = -[2, -1, 3] = [-2, 1, -3]
    const snapshot = {
      cameras: [
        {
          uuid: 'cam-1',
          R,
          t,
          K: { fx: 800, fy: 800, cx: 400, cy: 300 },
        },
        // 180° rotations covering all three else branches of rotationToQuat
        {
          uuid: 'cam-rx180',
          R: [
            [1, 0, 0],
            [0, -1, 0],
            [0, 0, -1],
          ],
          t: [0, 0, 5],
          K: { fx: 500, fy: 500, cx: 320, cy: 240 },
        },
        {
          uuid: 'cam-ry180',
          R: [
            [-1, 0, 0],
            [0, 1, 0],
            [0, 0, -1],
          ],
          t: [0, 2, 0],
          K: { fx: 500, fy: 500, cx: 0, cy: 0 },
        },
        {
          uuid: 'cam-rz180',
          R: [
            [-1, 0, 0],
            [0, -1, 0],
            [0, 0, 1],
          ],
          t: [1, 0, 0],
          K: { fx: 0, fy: 0, cx: 0, cy: 0 },
        },
      ],
      pos: new Float64Array([1.25, -2.5, 3.75, 4, 5, 6, 99]), // trailing partial coordinate ignored
      col: new Uint8Array([10, 20, 30, 40, 50, 60, 255]),
    };

    const dimsByUuid = new Map([['cam-1', { width: 1600, height: 800 }]]);
    const frame = convertLiveSnapshotToPreview(snapshot, controller.signal, dimsByUuid);

    expect(frame.signal).toBe(controller.signal);
    expect(frame.cameraCount).toBe(4);
    expect(frame.pointCount).toBe(2);
    expect(frame.positions).toBeInstanceOf(Float32Array);
    expect(Array.from(frame.positions)).toEqual([1.25, -2.5, 3.75, 4, 5, 6]);
    expect(frame.colors).toEqual(new Uint8Array([10, 20, 30, 40, 50, 60]));
    // Detached copy check
    snapshot.col[0] = 0;
    expect(frame.colors?.[0]).toBe(10);

    // cam-1: C = -R^T t = [-2, 1, -3]
    const cam1 = frame.cameras[0];
    expect(cam1.position[0]).toBeCloseTo(-2, 5);
    expect(cam1.position[1]).toBeCloseTo(1, 5);
    expect(cam1.position[2]).toBeCloseTo(-3, 5);
    expect(cam1.aspect).toBeCloseTo(2, 5);
    expect(cam1.fovY).toBeCloseTo(2 * Math.atan(800 / 1600) * (180 / Math.PI), 5);
    const qLen = Math.hypot(...cam1.quaternion);
    expect(qLen).toBeCloseTo(1, 5);

    // cam-rx180: absent dims -> aspect derived from K = ((2*320+1)/500)/((2*240+1)/500) = 641/481
    const camX = frame.cameras[1];
    expect(camX.position[0]).toBeCloseTo(0, 5);
    expect(camX.position[1]).toBeCloseTo(0, 5);
    expect(camX.position[2]).toBeCloseTo(5, 5);
    expect(camX.aspect).toBeCloseTo(641 / 481, 5);
    expect(camX.fovY).toBeCloseTo(2 * Math.atan(481 / 1000) * (180 / Math.PI), 5);

    // cam-ry180: absent dims and cy=0 -> height falls back to fy
    const camY = frame.cameras[2];
    expect(camY.position[0]).toBeCloseTo(0, 5);
    expect(camY.position[1]).toBeCloseTo(-2, 5);
    expect(camY.position[2]).toBeCloseTo(0, 5);
    expect(camY.fovY).toBeCloseTo(2 * Math.atan(0.5) * (180 / Math.PI), 5);

    // cam-rz180: fy=0 -> safe 50 deg fallback
    const camZ = frame.cameras[3];
    expect(camZ.position[0]).toBeCloseTo(1, 5);
    expect(camZ.position[1]).toBeCloseTo(0, 5);
    expect(camZ.position[2]).toBeCloseTo(0, 5);
    expect(camZ.fovY).toBe(50);
  });

  it('computes frustum aspect accounting for non-square fx !== fy', () => {
    const controller = new AbortController();
    const frame = convertLiveSnapshotToPreview(
      {
        cameras: [
          {
            uuid: 'cam-ns',
            R: [
              [1, 0, 0],
              [0, 1, 0],
              [0, 0, 1],
            ],
            t: [0, 0, 0],
            K: { fx: 1000, fy: 500, cx: 500, cy: 500 },
          },
        ],
        pos: new Float64Array(0),
        col: null,
      },
      controller.signal,
      new Map([['cam-ns', { width: 1000, height: 1000 }]]),
    );
    // (1000 / 1000) / (1000 / 500) = 0.5
    expect(frame.cameras[0].aspect).toBeCloseTo(0.5, 6);
  });

  it('prefers camera-carried width and height over stale dimsByUuid when computing fovY and aspect', () => {
    const controller = new AbortController();
    const frame = convertLiveSnapshotToPreview(
      {
        cameras: [
          {
            uuid: 'cam-refined',
            width: 618,
            height: 411,
            R: [
              [1, 0, 0],
              [0, 1, 0],
              [0, 0, 1],
            ],
            t: [0, 0, 0],
            K: { fx: 580.65, fy: 580.65, cx: 309, cy: 205.5 },
          },
        ],
        pos: new Float64Array(0),
        col: null,
      },
      controller.signal,
      new Map([['cam-refined', { width: 4946, height: 3286 }]]),
    );
    expect(frame.cameras[0].aspect).toBeCloseTo(618 / 411, 5);
    expect(frame.cameras[0].fovY).toBeCloseTo(2 * Math.atan(411 / (2 * 580.65)) * (180 / Math.PI), 4);
    expect(frame.cameras[0].fovY).toBeLessThan(45);
  });

  it('handles null or short color arrays gracefully', () => {
    const controller = new AbortController();
    const withNull = convertLiveSnapshotToPreview(
      { cameras: [], pos: new Float64Array([1, 2, 3]), col: null },
      controller.signal,
    );
    expect(withNull.colors).toBeNull();
    expect(withNull.pointCount).toBe(1);

    const withShort = convertLiveSnapshotToPreview(
      { cameras: [], pos: new Float64Array([1, 2, 3, 4, 5, 6]), col: new Uint8Array([1, 2, 3]) },
      controller.signal,
    );
    expect(withShort.colors).toBeNull();
    expect(withShort.pointCount).toBe(2);
  });
});
