import { act, cleanup, renderHook } from '@testing-library/react';
import { Group, Matrix4, PerspectiveCamera } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PointViewRequest, PointViewResult } from '../../paging/pointView';
import { sceneBudget } from '../../paging/policy';
import { previewOrdinal } from '../../paging/previewOrdinal';
import { useNotificationStore } from '../../store/stores/notificationStore';
import { buildReconstruction, buildWasmReconstructionWrapper } from '../../test/builders';
import { subscribeSceneRenderInvalidation } from '../../utils/sceneRenderInvalidation';
import type { ReconstructionPointSource } from '../../reconstruction/reconstructionProtocol';
import { usePointCloudData, type UsePointCloudDataParams } from './usePointCloudData';

const FIRST = 9_007_199_254_740_993n;
const LAST = 18_446_744_073_709_551_614n;

function page(selected: bigint[] = []): PointViewResult {
  return {
    positions: new Float32Array([0, 0.1, 0, 1, 0, 0, 2, 1, 0, 3, 0, 0]),
    precisePositions: new Float64Array([0, 0.1, 0, 1.00000002, 0, 0, 2, 1, 0, 3, 0, 0]),
    colors: new Float32Array([0.25, 0.5, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]),
    errors: new Float32Array([0, 2, 1, 0]),
    trackLengths: new Uint32Array([3, 2, 4, 2]),
    point3DIds: new BigUint64Array([FIRST - 1n, FIRST, 94n, LAST]),
    selectedIds: new BigUint64Array(selected),
  };
}

// Leave even aborted reads pending, as can happen while building the first index.
function fixture() {
  const jobs: {
    request: PointViewRequest;
    signal?: AbortSignal;
    finish: (rows: PointViewResult) => void;
    fail: (reason: unknown) => void;
  }[] = [];
  const source = Object.assign(buildWasmReconstructionWrapper({
    positions: new Float32Array([1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4]),
    colors: new Float32Array(12).fill(1), errors: new Float32Array(4),
    trackLengths: new Uint32Array(4).fill(2), point3DIds: new BigUint64Array([1n, 2n, 3n, 4n]),
  }), {
    paged: true,
    immutableBuffers: true,
    precisePositions: new Float64Array([1.00000001, 1, 1, 2, 2, 2, 3.00000002, 3, 3, 4, 4, 4]),
    getBoundingBox: () => ({ minX: -5, minY: -5, minZ: -5, maxX: 5, maxY: 5, maxZ: 5 }),
    pointView(request: PointViewRequest, signal?: AbortSignal) {
      const { promise, resolve, reject } = Promise.withResolvers<PointViewResult>();
      jobs.push({ request, signal, finish: resolve, fail: reject });
      return promise;
    },
  });
  const params: UsePointCloudDataParams = {
    enabled: true,
    reconstruction: buildReconstruction({
      globalStats: { totalPoints: 12, minTrackLength: 1, maxTrackLength: 5, minError: 0, maxError: 4 },
      imageToPoint3DIds: new Map([[7, new Set([3n])]]),
    }),
    wasmReconstruction: source,
    colorMode: 'rgb', minTrackLength: 2, maxReprojectionError: 2, thinning: 0,
    selectedImageId: 7, showSelectionHighlight: true, selectionColor: '#ff0000',
    floorColorMode: 'off', pointDistances: null, distanceThreshold: 0.15,
  };
  return { params, jobs };
}

type PreviewLookup = NonNullable<ReconstructionPointSource['previewMembership']>;

function mount(previewMembership?: PreviewLookup) {
  const { params, jobs } = fixture();
  if (previewMembership) {
    params.reconstruction!.imageToPoint3DIds.clear();
    Object.assign(params.wasmReconstruction!, { previewMembership });
  }
  const { result, rerender, unmount } = renderHook(usePointCloudData, { initialProps: params });
  const camera = new PerspectiveCamera(60, 2, 0.01, 100);
  camera.position.set(1, 2, 9);
  const parent = new Group();
  const group = new Group();
  parent.add(group);
  parent.position.y = 5;
  parent.scale.setScalar(2);
  const draw = () => act(() => { result.current.updatePointView?.(camera, group, true); });
  const clip = () => new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    .multiply(parent.matrixWorld).toArray();
  return { params, jobs, camera, parent, result, draw, clip, rerender, unmount };
}

afterEach(() => {
  cleanup();
  useNotificationStore.getState().clearAll();
  vi.useRealTimers();
});

describe('paged point cloud rendering', () => {
  it('installs an already filtered page with exact picks and membership beyond the preview', async () => {
    const { params: initial, jobs, result, draw, clip, rerender } = mount();
    const picking = result.current.indexToPoint3DIdRef;
    expect(result.current.renderStage).toBe('preview');
    expect(picking.current.get(3)).toBe(4n);
    expect(result.current.precisePositions?.[0]).toBe(1.00000001);
    expect(result.current.selectedPositions).toEqual(new Float32Array([3, 3, 3]));
    const params = { ...initial, thinning: 2 };
    rerender(params);
    draw();
    expect(jobs[0].request).toEqual({
      clip: clip(), limit: sceneBudget().pointLimit, minTrackLength: 2,
      maxReprojectionError: 2, thinning: 2, selectedImageId: 7,
    });
    const rows = page([FIRST, LAST]);
    await act(async () => jobs[0].finish(rows));
    expect(result.current.renderStage).toBe('ready');
    expect(result.current.positions).toBe(rows.positions);
    expect(result.current.precisePositions).toBe(rows.precisePositions);
    expect(result.current.colors).toBe(rows.colors);
    expect(picking.current.get(1)).toBe(FIRST);
    expect(picking.current.get(3)).toBe(LAST);
    expect(picking.current.get(4)).toBeUndefined();
    expect(result.current.selectedPositions).toEqual(new Float32Array([1, 0, 0, 3, 0, 0]));

    const lookup = picking.current;
    rerender({ ...params, selectedImageId: 8 });
    expect(result.current.selectedPositions).toBeNull();
    draw();
    expect(jobs[1].request.selectedImageId).toBe(8);
    await act(async () => jobs[1].finish(page([94n])));
    expect(result.current.selectedPositions).toEqual(new Float32Array([2, 1, 0]));
    expect(result.current.positions).toBe(rows.positions);
    expect(result.current.colors).toBe(rows.colors);
    expect(picking.current).toBe(lookup);
    rerender({ ...params, showSelectionHighlight: false });
    draw();
    expect(jobs).toHaveLength(2);
    expect(result.current.selectedPositions).toBeNull();
  });

  it('pairs selection and precise picks with reordered recovery rows at an unchanged camera pose', async () => {
    const { params, jobs, result, draw, rerender } = mount();
    draw();
    await act(async () => jobs[0].finish(page()));
    rerender({ ...params, selectedImageId: 8 });
    draw();

    // The first two IDs round to the same JS number. A set comparison or
    // number conversion would incorrectly reuse the pre-recovery geometry.
    const recovered = page([FIRST, FIRST - 1n]);
    recovered.point3DIds.set([FIRST, FIRST - 1n]);
    recovered.errors.set([2, 0]);
    recovered.trackLengths.set([2, 3]);
    for (const column of [recovered.positions, recovered.precisePositions, recovered.colors]) {
      const first = column.slice(0, 3);
      column.copyWithin(0, 3, 6);
      column.set(first, 3);
    }
    await act(async () => jobs[1].finish(recovered));
    expect(result.current.positions).toBe(recovered.positions);
    expect(result.current.colors).toBe(recovered.colors);
    expect(result.current.precisePositions?.[0]).toBe(1.00000002);
    expect(result.current.indexToPoint3DIdRef.current.get(0)).toBe(FIRST);
    expect(result.current.selectedPositions).toEqual(recovered.positions.slice(0, 6));
  });

  it('cancels a dismissed selection while keeping the installed view usable', async () => {
    const { params, jobs, result, draw, rerender } = mount();
    const rows = page([FIRST]);
    draw();
    await act(async () => jobs[0].finish(rows));
    rerender({ ...params, selectedImageId: 8 });
    draw();
    rerender({ ...params, showSelectionHighlight: false });
    expect(jobs[1].signal?.aborted).toBe(true);
    await act(async () => jobs[1].fail(new Error('dismissed')));
    draw();
    expect(result.current.positions).toBe(rows.positions);
    expect(result.current.selectedPositions).toBeNull();
    expect(jobs).toHaveLength(2);
    expect(useNotificationStore.getState().notifications).toEqual([]);
  });

  it('keeps precise picks aligned when thinning by source ordinal rather than sampled rank', () => {
    const { params, result, rerender } = mount();
    const source = params.wasmReconstruction!.precisePositions!;
    const preview = [0, 1, 2, 3];
    for (const thinning of [1, 2, 3, 4]) {
      rerender({ ...params, thinning });
      const kept = preview.filter(row => previewOrdinal(row, 12, 4) % (thinning + 1) === 0);
      const expected = kept.flatMap(row => Array.from(source.subarray(row * 3, row * 3 + 3)));
      expect(result.current.precisePositions).toEqual(new Float64Array(expected));
      const picking = result.current.indexToPoint3DIdRef.current;
      expect(kept.map((_, index) => picking.get(index))).toEqual(kept.map(row => BigInt(row + 1)));
      expect(picking.get(kept.length)).toBeUndefined();
    }
  });

  it('colors page-local rows by the transformed floor, never by equal-length preview distances', async () => {
    const { params, jobs, result, draw, rerender } = mount();
    const rows = page([LAST]);
    draw();
    await act(async () => jobs[0].finish(rows));
    const selection = result.current.selectedPositions;
    const floor: UsePointCloudDataParams = {
      ...params, floorColorMode: 'binary', pointDistances: new Float32Array([0, 2, 0, 2]),
      detectedPlane: { normal: [0, 1, 0], d: -5, centroid: [0, 5, 0], inlierCount: 2, radius: 1 },
    };
    rerender(floor);
    // World y = 2 * local y + 5. Local y=.1 is outside the .15 world threshold.
    expect(result.current.colors).toEqual(new Float32Array([
      0.9, 0.2, 0.2, 0.2, 0.9, 0.2, 0.9, 0.2, 0.2, 0.2, 0.9, 0.2,
    ]));
    rerender({ ...floor, floorColorMode: 'distance' });
    expect(result.current.colors?.slice(3, 6)).toEqual(new Float32Array([0, 0, 1]));
    rerender({ ...params, colorMode: 'error' });
    const errors = result.current.colors;
    rerender({ ...params, colorMode: 'trackLength' });
    expect(result.current.colors).not.toEqual(errors);
    expect(result.current.colors).not.toEqual(rows.colors);
    expect(result.current.positions).toBe(rows.positions);
    expect(result.current.selectedPositions).toBe(selection);
    draw();
    expect(jobs).toHaveLength(1);
  });

  it('keeps distance colors stable when zooming removes the farthest floor outlier', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { params, jobs, result, camera, draw, rerender } = mount();
    rerender({
      ...params, floorColorMode: 'distance',
      detectedPlane: { normal: [0, 1, 0], d: -5, centroid: [0, 5, 0], inlierCount: 2, radius: 1 },
    });
    draw();
    await act(async () => jobs[0].finish(page()));
    const before = result.current.colors!.slice(0, 3);
    camera.zoom = 2;
    camera.updateProjectionMatrix();
    draw();
    vi.advanceTimersByTime(200);
    draw();
    const zoomed = page();
    zoomed.positions[7] = 0;
    zoomed.precisePositions[7] = 0;
    await act(async () => jobs[1].finish(zoomed));
    expect(result.current.positions).toBe(zoomed.positions);
    expect(result.current.colors!.slice(0, 3)).toEqual(before);
  });

  it('keeps the filtered scene preview visible during continuous flight out of an empty frustum', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { params, jobs, result, camera, draw, clip, rerender } = mount();
    rerender({ ...params, thinning: 2 });
    const preview = result.current;
    expect(preview.positions!.length).toBeGreaterThan(0);
    expect(preview.positions!.length).toBeLessThan(12);
    draw();
    await act(async () => jobs[0].finish({
      positions: new Float32Array(), precisePositions: new Float64Array(), colors: new Float32Array(),
      point3DIds: new BigUint64Array(), errors: new Float32Array(), trackLengths: new Uint32Array(),
      selectedIds: new BigUint64Array(),
    }));
    expect(result.current.positions).toEqual(new Float32Array());

    for (let frame = 0; frame < 30; frame++) {
      camera.position.x += 0.1;
      draw();
      vi.advanceTimersByTime(20);
      expect(result.current.renderStage).toBe('preview');
      expect(result.current.positions).toBe(preview.positions);
      expect(result.current.precisePositions).toBe(preview.precisePositions);
      expect(result.current.selectedPositions).toEqual(preview.selectedPositions);
    }
    expect(jobs).toHaveLength(1);
    vi.advanceTimersByTime(200);
    draw();
    expect(jobs[1].request.clip).toEqual(clip());
    expect(result.current.positions).toBe(preview.positions);
    const settled = page([FIRST]);
    await act(async () => jobs[1].finish(settled));
    expect(result.current.renderStage).toBe('ready');
    expect(result.current.positions).toBe(settled.positions);
    expect(result.current.indexToPoint3DIdRef.current.get(1)).toBe(FIRST);
  });

  it('resolves a missing dense preview selection during orbit, intersected with current thinning', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const pending = Promise.withResolvers<BigUint64Array>();
    const lookup = vi.fn<PreviewLookup>().mockReturnValue(pending.promise);
    const { params, jobs, result, draw, camera, rerender } = mount(lookup);
    draw();
    await act(async () => jobs[0].finish(page([FIRST])));
    expect(result.current.selectedPositions).toEqual(new Float32Array([1, 0, 0]));
    camera.position.x++;
    draw();
    expect(result.current.selectedPositions).toBeNull();
    // Keep the third preview row but exclude the preceding selected row.
    rerender({ ...params, thinning: previewOrdinal(2, 12, 4) - 1 });
    await act(async () => pending.resolve(new BigUint64Array([2n, 3n])));
    const overlay = result.current.selectedPositions;
    expect(overlay).toEqual(new Float32Array([3, 3, 3]));
    for (let frame = 0; frame < 30; frame++) {
      camera.position.x += 0.1;
      draw();
      vi.advanceTimersByTime(20);
      expect(result.current.selectedPositions).toBe(overlay);
    }
    expect(lookup).toHaveBeenCalledOnce();
    expect(lookup.mock.calls[0][0]).toBe(7);
    expect(jobs).toHaveLength(1);
  });

  it('drops late dense preview membership after changing the selected image', async () => {
    const first = Promise.withResolvers<BigUint64Array>();
    const second = Promise.withResolvers<BigUint64Array>();
    const lookup = vi.fn<PreviewLookup>().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { params, result, rerender } = mount(lookup);
    rerender({ ...params, selectedImageId: 8 });
    expect(lookup.mock.calls[0][1]?.aborted).toBe(true);
    await act(async () => first.resolve(new BigUint64Array([1n])));
    expect(result.current.selectedPositions).toBeNull();
    await act(async () => second.resolve(new BigUint64Array([4n])));
    expect(result.current.selectedPositions).toEqual(new Float32Array([4, 4, 4]));
    rerender({ ...params, showSelectionHighlight: false });
    expect(result.current.selectedPositions).toBeNull();
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it('wakes on demand after zoom and model motion, coalesces reads and drops obsolete replies', async ({ onTestFinished }) => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
    const { jobs, result, camera, parent, draw, clip } = mount();
    const wake = vi.fn();
    onTestFinished(subscribeSceneRenderInvalidation(wake));
    draw();
    await act(async () => jobs[0].finish(page()));
    camera.zoom = 2;
    camera.updateProjectionMatrix();
    draw();
    vi.advanceTimersToNextTimer();
    expect(wake).toHaveBeenCalledOnce();
    draw();
    expect(jobs[1].request.clip).toEqual(clip());
    camera.position.x = -10;
    draw();
    vi.advanceTimersByTime(50);
    parent.rotation.z = 0.5;
    draw();
    vi.advanceTimersToNextTimer();
    draw();
    expect(jobs[1].signal?.aborted).toBe(false);
    vi.advanceTimersToNextTimer();
    draw();
    expect(jobs[1].signal?.aborted).toBe(true);
    expect(jobs).toHaveLength(2);
    const previous = result.current.positions;
    wake.mockClear();
    await act(async () => jobs[1].finish(page()));
    expect(result.current.positions).toBe(previous);
    expect(wake).toHaveBeenCalledOnce();
    draw();
    expect(jobs[2].request.clip).toEqual(clip());
    const latest = page();
    await act(async () => jobs[2].finish(latest));
    expect(result.current.positions).toBe(latest.positions);
    draw();
    expect(jobs).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels across filters, replacement and teardown; reports only current failures without a retry loop', async () => {
    const { params, jobs, result, draw, rerender, unmount } = mount();
    const notifications = () => useNotificationStore.getState().notifications;
    const picking = result.current.indexToPoint3DIdRef;
    draw();
    await act(async () => jobs[0].finish(page()));
    rerender({ ...params, minTrackLength: 3 });
    expect(picking.current.get(0)).toBeUndefined();
    draw();
    rerender({ ...params, minTrackLength: 4 });
    expect(jobs[1].signal?.aborted).toBe(true);
    await act(async () => jobs[1].finish(page()));
    expect(picking.current.get(0)).toBeUndefined();
    draw();
    expect(jobs[2].request.minTrackLength).toBe(4);
    const replacement = fixture();
    rerender(replacement.params);
    expect(jobs[2].signal?.aborted).toBe(true);
    expect(picking.current.get(0)).toBe(1n);
    draw();
    await act(async () => jobs[2].fail(new Error('obsolete')));
    expect(notifications().some(n => n.type === 'warning')).toBe(false);
    await act(async () => replacement.jobs[0].fail(new Error('unable to read page')));
    expect(notifications()).toMatchObject([{ type: 'warning', message: expect.stringContaining('unable to read page') }]);
    expect(result.current.renderStage).toBe('preview');
    draw();
    expect(replacement.jobs).toHaveLength(1);
    rerender({ ...replacement.params, selectedImageId: 8 });
    draw();
    unmount();
    expect(replacement.jobs[1].signal?.aborted).toBe(true);
    await act(async () => replacement.jobs[1].finish(page()));
    expect(notifications()).toEqual([]);
    expect(picking.current.get(0)).toBeUndefined();
  });
});
