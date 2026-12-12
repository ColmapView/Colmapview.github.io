import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { subscribeSceneRenderInvalidation } from '../../utils/sceneRenderInvalidation';
import { usePointPicking, type UsePointPickingParams } from './usePointPicking';

const frame = vi.hoisted(() => ({ tick: () => {}, state: {} as Record<string, unknown> }));
vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: () => void) => { frame.tick = callback; },
  useThree: () => frame.state,
}));
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('point hover demand wake', () => {
  it('completes a throttled final pointer position after pointer movement stops', () => {
    vi.useFakeTimers();
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100 } as DOMRect);
    const raycaster = new THREE.Raycaster();
    const intersect = vi.spyOn(raycaster, 'intersectObject').mockReturnValue([]);
    const camera = new THREE.PerspectiveCamera();
    camera.updateMatrixWorld();
    frame.state = { gl: { domElement: canvas }, camera, raycaster };
    const wake = vi.fn();
    const unsubscribe = subscribeSceneRenderInvalidation(wake);
    const points = new THREE.Points();
    const { result, unmount } = renderHook(() => usePointPicking({
      pickingMode: 'distance-2pt', selectedPointsLength: 0, pointSize: 2, targetGeometry: points.geometry,
      indexToPoint3DIdRef: { current: new Map() }, addSelectedPoint: vi.fn(), setHoveredPoint: vi.fn(),
    }));
    act(() => { result.current.pointsRef.current = points; });
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 20, clientY: 20 }));
    expect(wake).toHaveBeenCalled();
    act(() => frame.tick());
    expect(intersect).toHaveBeenCalledOnce();
    now += 10;
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 30, clientY: 30 }));
    act(() => frame.tick());
    expect(intersect).toHaveBeenCalledOnce();
    wake.mockClear();
    now += 70;
    act(() => vi.advanceTimersByTime(70));
    expect(wake).toHaveBeenCalledOnce();
    act(() => frame.tick());
    expect(intersect).toHaveBeenCalledTimes(2);
    unmount();
    unsubscribe();
  });

  it('refreshes a stationary hit on refinement, stays idle on recolor and clears a removed target', ({ onTestFinished }) => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100 } as DOMRect);
    const raycaster = new THREE.Raycaster();
    const intersect = vi.spyOn(raycaster, 'intersectObject');
    frame.state = { gl: { domElement: canvas }, camera: new THREE.PerspectiveCamera(), raycaster };
    const wake = vi.fn();
    onTestFinished(subscribeSceneRenderInvalidation(wake));
    const preview = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -1)]);
    const full = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -2)]);
    const points = new THREE.Points(preview);
    const setHoveredPoint = vi.fn();
    const params: UsePointPickingParams = {
      pickingMode: 'distance-2pt', selectedPointsLength: 0, pointSize: 2, targetGeometry: preview,
      indexToPoint3DIdRef: { current: new Map() }, addSelectedPoint: vi.fn(), setHoveredPoint,
    };
    const { result, rerender, unmount } = renderHook(usePointPicking, { initialProps: params });
    act(() => { result.current.pointsRef.current = points; });
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 50, clientY: 50 }));
    act(() => frame.tick());
    expect(setHoveredPoint).toHaveBeenLastCalledWith(new THREE.Vector3(0, 0, -1));

    wake.mockClear();
    points.geometry = full;
    rerender({ ...params, targetGeometry: full });
    expect(setHoveredPoint).toHaveBeenLastCalledWith(null);
    expect(wake).toHaveBeenCalled();
    now += 100;
    act(() => frame.tick());
    expect(setHoveredPoint).toHaveBeenLastCalledWith(new THREE.Vector3(0, 0, -2));

    wake.mockClear();
    full.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 0], 3));
    rerender({ ...params, targetGeometry: full });
    now += 100;
    act(() => frame.tick());
    expect(wake).not.toHaveBeenCalled();
    expect(intersect).toHaveBeenCalledTimes(2);
    rerender({ ...params, targetGeometry: null });
    expect(setHoveredPoint).toHaveBeenLastCalledWith(null);
    act(() => frame.tick());
    expect(intersect).toHaveBeenCalledTimes(2);
    unmount();
  });
});
