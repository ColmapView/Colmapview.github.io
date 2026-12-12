import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPoint3D, buildReconstruction, buildWasmReconstructionWrapper } from '../../test/builders';
import * as touch from '../useIsTouchDevice';
import { createPointCloudKernel, type PointCloudRequest } from './pointCloudKernel';
import * as sessions from './pointCloudSession';
import { usePointCloudData, type UsePointCloudDataParams } from './usePointCloudData';

function createParams(wasm: boolean): UsePointCloudDataParams {
  const ids = [10n, 500n, 9007199254741001n];
  return {
    enabled: true,
    reconstruction: buildReconstruction({
      points3D: ids.map((point3DId, index) => buildPoint3D({
        point3DId, xyz: [index * 3, index * 3 + 1, index * 3 + 2],
        rgb: [255, 0, 0], error: index, track: [{ imageId: 1, point2DIdx: 0 }],
      })),
      imageToPoint3DIds: new Map([[1, new Set([ids[0]])], [2, new Set([ids[1], ids[2]])]]),
    }),
    wasmReconstruction: wasm ? buildWasmReconstructionWrapper({
      positions: new Float32Array([0, 1, 2, 3, 4, 5, 6, 7, 8]),
      colors: new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0]),
      errors: new Float32Array([0, 1, 2]), trackLengths: new Uint32Array([1, 1, 1]),
      point3DIds: new BigUint64Array(ids),
    }) : null,
    colorMode: 'rgb', minTrackLength: 1, maxReprojectionError: Infinity, thinning: 0,
    selectedImageId: 1, showSelectionHighlight: true, selectionColor: '#ff0000',
    floorColorMode: 'off', pointDistances: null, distanceThreshold: 0,
  };
}

describe('point-cloud base data and selection ownership', () => {
  it.each(['wasm-fast', 'wasm-filtered', 'map'] as const)('keeps base buffers and picking IDs stable on selection changes (%s)', (path) => {
    const params = createParams(path !== 'map');
    if (path === 'wasm-filtered') params.maxReprojectionError = 1;
    const { result, rerender } = renderHook(usePointCloudData, { initialProps: params });
    const base = result.current;
    rerender({ ...params, selectedImageId: 2 });
    expect(result.current.positions).toBe(base.positions);
    expect(result.current.colors).toBe(base.colors);
    expect(result.current.indexToPoint3DId).toBe(base.indexToPoint3DId);
    expect(Array.from(result.current.selectedPositions!)).toEqual(
      path === 'wasm-filtered' ? [3, 4, 5] : [3, 4, 5, 6, 7, 8]
    );
    expect(result.current.indexToPoint3DId.get(1)).toBe(500n);
    const selectedPositions = result.current.selectedPositions;
    rerender({ ...params, selectedImageId: 2, selectionColor: '#00ff00' });
    expect(result.current.colors).toBe(base.colors);
    expect(result.current.selectedColors).toBeNull();
    expect(result.current.selectedPositions).toBe(selectedPositions);
    rerender({ ...params, showSelectionHighlight: false });
    expect(result.current.positions).toBe(base.positions);
    expect(result.current.selectedPositions).toBeNull();
  });

  it.each(['wasm-fast', 'wasm-filtered', 'map'] as const)('recolors immediately without rebuilding geometry or selection (%s)', (path) => {
    const params = createParams(path !== 'map');
    if (path === 'wasm-filtered') params.maxReprojectionError = 1;
    const { result, rerender } = renderHook(usePointCloudData, { initialProps: params });
    const base = result.current;
    expect(base.positions?.length).toBe(path === 'wasm-filtered' ? 6 : 9);
    expect(base.sphere?.radius).toBeGreaterThan(0);
    rerender({ ...params, colorMode: 'error' });
    expect(result.current.colors).not.toEqual(base.colors);
    expect(result.current.positions).toBe(base.positions);
    expect(result.current.sphere).toBe(base.sphere);
    expect(result.current.indexToPoint3DId).toBe(base.indexToPoint3DId);
    expect(result.current.indexToPoint3DIdRef.current).toBe(base.indexToPoint3DId);
    expect(result.current.selectedPositions).toBe(base.selectedPositions);
  });

  it('uses Map IDs and selection for incomplete WASM filters, then restores the fast path', () => {
    const params = createParams(false);
    const positions = new Float32Array([6, 7, 8, 3, 4, 5, 0, 1, 2]);
    params.wasmReconstruction = Object.assign(buildWasmReconstructionWrapper({
      positions, point3DIds: new BigUint64Array([9007199254741001n, 500n, 10n]),
      trackLengths: new Uint32Array([1, 1, 1]), errors: new Float32Array([2, 1]),
    }), { immutableBuffers: true });
    const { result, rerender } = renderHook(usePointCloudData, { initialProps: params });
    expect(result.current.positions).toBe(positions);
    const picking = result.current.indexToPoint3DIdRef;
    expect(picking.current.get(0)).toBe(9007199254741001n);

    rerender({ ...params, maxReprojectionError: 1 });
    expect(result.current.positions).toEqual(new Float32Array([0, 1, 2, 3, 4, 5]));
    expect(result.current.selectedPositions).toEqual(new Float32Array([0, 1, 2]));
    expect(picking.current.get(0)).toBe(10n);
    expect(picking.current.get(1)).toBe(500n);
    expect(picking.current.get(2)).toBeUndefined();

    rerender(params);
    expect(result.current.positions).toBe(positions);
    expect(picking.current.get(0)).toBe(9007199254741001n);
  });

  it('invalidates for filters, floor colors and replacement reconstructions', () => {
    const params = createParams(true);
    const { result, rerender } = renderHook(usePointCloudData, { initialProps: params });
    const original = result.current;
    rerender({ ...params, floorColorMode: 'binary', pointDistances: new Float32Array([0, 2, 3]), distanceThreshold: 1 });
    expect(result.current.colors).not.toBe(original.colors);
    expect(result.current.positions).toBe(original.positions);
    expect(result.current.indexToPoint3DId).toBe(original.indexToPoint3DId);
    rerender({ ...params, thinning: 1, selectedImageId: 2 });
    expect(Array.from(result.current.positions!)).toEqual([0, 1, 2, 6, 7, 8]);
    expect(Array.from(result.current.selectedPositions!)).toEqual([6, 7, 8]);
    const replacement = createParams(false);
    replacement.reconstruction!.points3D!.get(10n)!.xyz = [9, 9, 9];
    rerender(replacement);
    expect(Array.from(result.current.selectedPositions!)).toEqual([9, 9, 9]);
  });

  it('allocates when an inactive cloud first becomes needed and releases output when disabled', () => {
    const params = createParams(true);
    const { result, rerender } = renderHook(usePointCloudData, { initialProps: { ...params, enabled: false } });
    expect(result.current.positions).toBeNull();
    act(() => rerender(params));
    expect(result.current.positions).not.toBeNull();
    act(() => rerender({ ...params, enabled: false }));
    expect(result.current.positions).toBeNull();
    expect(result.current.selectedPositions).toBeNull();
  });
});

const FIRST_ID = 9007199254741001n;
const LARGE_COUNT = 100_000;

function largeParams(): UsePointCloudDataParams {
  const positions = new Float32Array(LARGE_COUNT * 3);
  const point3DIds = new BigUint64Array(LARGE_COUNT);
  const errors = new Float32Array(LARGE_COUNT);
  const trackLengths = new Uint32Array(LARGE_COUNT);
  for (let i = 0; i < LARGE_COUNT; i++) {
    positions[i * 3] = i;
    point3DIds[i] = FIRST_ID + BigInt(i);
    errors[i] = i;
    trackLengths[i] = i % 3 + 1;
  }
  return {
    ...createParams(false),
    reconstruction: buildReconstruction({
      imageToPoint3DIds: new Map([
        [1, new Set([FIRST_ID, FIRST_ID + 99_999n])],
        [2, new Set([FIRST_ID + 1n])],
      ]),
    }),
    wasmReconstruction: buildWasmReconstructionWrapper({ positions, point3DIds, errors, trackLengths }),
  };
}

// Use the real kernel, but allow even cancelled requests to finish out of order.
function controlledSession(params: UsePointCloudDataParams) {
  const kernel = createPointCloudKernel(sessions.preparePointCloudColumns({
    wasmReconstruction: params.wasmReconstruction,
    points3D: params.reconstruction?.points3D,
  }).read(params));
  const release: Array<() => void> = [];
  return {
    render: vi.fn((request: PointCloudRequest, geometry: boolean) => {
      const gate = Promise.withResolvers<void>();
      release.push(gate.resolve);
      return gate.promise.then(() => kernel.render(request, geometry));
    }),
    cancel: vi.fn(),
    dispose: vi.fn(),
    async finish(index: number) {
      await act(async () => { release[index](); });
    },
  };
}

function nextPaint() {
  act(() => { vi.advanceTimersToNextFrame(); });
}

describe('progressive point cloud rendering', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('paints a bounded preview before converging to exact rows, picking IDs and selection', async () => {
    const params = largeParams();
    const session = controlledSession(params);
    const start = vi.spyOn(sessions, 'createPointCloudSession').mockReturnValue(session);
    const { result, rerender, unmount } = renderHook(usePointCloudData, { initialProps: params });
    const picking = result.current.indexToPoint3DIdRef;
    expect(result.current.positions).toBeNull();
    expect(picking.current.get(0)).toBeUndefined();

    await session.finish(0);
    const preview = result.current;
    expect(preview.renderStage).toBe('preview');
    expect(preview.positions?.length).toBe(32_768 * 3);
    expect(picking.current.get(917)).toBe(FIRST_ID + BigInt(preview.positions![917 * 3]));
    nextPaint();
    expect(session.render).toHaveBeenCalledTimes(1);
    nextPaint();
    expect(result.current.positions).toBe(preview.positions);
    await session.finish(1);

    const full = result.current;
    expect(full.renderStage).toBe('ready');
    expect(full.positions?.length).toBe(LARGE_COUNT * 3);
    expect(picking.current.get(917)).toBe(FIRST_ID + 917n);
    expect(picking.current.get(LARGE_COUNT)).toBeUndefined();
    expect(full.selectedPositions).toEqual(new Float32Array([0, 0, 0, 99_999, 0, 0]));
    rerender({ ...params, selectedImageId: 2 });
    expect(result.current.selectedPositions).toEqual(new Float32Array([1, 0, 0]));
    expect(session.render).toHaveBeenCalledTimes(2);

    rerender({ ...params, colorMode: 'error' });
    rerender({ ...params, colorMode: 'trackLength' });
    expect(session.render.mock.calls[3]).toEqual([expect.objectContaining({ limit: Infinity }), false]);
    await session.finish(3);
    const recolored = result.current;
    expect(recolored.colors).not.toBe(full.colors);
    expect(recolored.positions).toBe(full.positions);
    expect(recolored.sphere).toBe(full.sphere);
    expect(recolored.indexToPoint3DId).toBe(full.indexToPoint3DId);
    await session.finish(2);
    expect(result.current.colors).toBe(recolored.colors);
    expect(start).toHaveBeenCalledTimes(1);
    unmount();
    expect(picking.current.get(0)).toBeUndefined();
    expect(session.dispose).toHaveBeenCalledOnce();
  });

  it('rejects late refinement and old-source recolors, including after disable', async () => {
    const params = largeParams();
    const replacement = largeParams();
    const first = controlledSession(params);
    const second = controlledSession(replacement);
    vi.spyOn(sessions, 'createPointCloudSession').mockReturnValueOnce(first).mockReturnValueOnce(second);
    const { result, rerender } = renderHook(usePointCloudData, { initialProps: params });
    const picking = result.current.indexToPoint3DIdRef;
    await first.finish(0);
    nextPaint();
    nextPaint();
    rerender({ ...params, thinning: 3 });
    expect(first.cancel).toHaveBeenCalledOnce();
    expect(result.current.positions).toBeNull();
    expect(picking.current.get(0)).toBeUndefined();
    await first.finish(2);
    const filtered = result.current;
    expect(filtered.renderStage).toBe('ready');
    expect(filtered.positions?.length).toBe(25_000 * 3);
    expect(picking.current.get(1)).toBe(FIRST_ID + 4n);
    await first.finish(1);
    expect(result.current.positions).toBe(filtered.positions);
    expect(picking.current.get(1)).toBe(FIRST_ID + 4n);

    rerender({ ...params, thinning: 3, colorMode: 'error' });
    expect(first.render.mock.calls[3]).toEqual([expect.objectContaining({ limit: 32_768 }), false]);
    rerender(replacement);
    expect(first.dispose).toHaveBeenCalledOnce();
    await first.finish(3);
    expect(result.current.positions).toBeNull();
    expect(picking.current.get(0)).toBeUndefined();
    rerender({ ...replacement, enabled: false });
    await second.finish(0);
    expect(second.dispose).toHaveBeenCalledOnce();
    expect(result.current.positions).toBeNull();
    expect(result.current.selectedPositions).toBeNull();
    expect(picking.current.get(0)).toBeUndefined();
  });

  it('uses a smaller touch preview, cancels queued refinement and settles empty filters', async () => {
    vi.spyOn(touch, 'detectTouchDevice').mockReturnValue(true);
    const params = largeParams();
    const session = controlledSession(params);
    vi.spyOn(sessions, 'createPointCloudSession').mockReturnValue(session);
    const { result, rerender } = renderHook(usePointCloudData, { initialProps: params });
    await session.finish(0);
    expect(result.current.positions?.length).toBe(16_384 * 3);
    nextPaint();
    rerender({ ...params, minTrackLength: 4 });
    nextPaint();
    await session.finish(1);
    expect(result.current.renderStage).toBe('ready');
    expect(result.current.positions?.length).toBe(0);
    expect(result.current.indexToPoint3DIdRef.current.get(0)).toBeUndefined();
    expect(result.current.selectedPositions).toBeNull();
    nextPaint();
    nextPaint();
    expect(session.render).toHaveBeenCalledTimes(2);
  });
});
