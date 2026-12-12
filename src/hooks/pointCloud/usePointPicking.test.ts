import { act, renderHook } from '@testing-library/react';
import type { ThreeEvent } from '@react-three/fiber';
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

function clickEvent(points: THREE.Points, raycaster: THREE.Raycaster, clientX = 50, clientY = 50) {
  return {
    intersections: raycaster.intersectObject(points),
    nativeEvent: new MouseEvent('click', { clientX, clientY }),
    stopPropagation: vi.fn(),
  } as unknown as ThreeEvent<MouseEvent>;
}

function mountPickRows(rows: Float32Array | Float64Array, ids: BigUint64Array) {
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const canvas = document.createElement('canvas');
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100 } as DOMRect);
  const raycaster = new THREE.Raycaster();
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
  frame.state = { gl: { domElement: canvas }, camera, raycaster };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(rows, 3));
  const points = new THREE.Points(geometry);
  const model = new THREE.Group();
  model.matrixAutoUpdate = false;
  model.add(points);
  const addSelectedPoint = vi.fn<UsePointPickingParams['addSelectedPoint']>();
  const setHoveredPoint = vi.fn<UsePointPickingParams['setHoveredPoint']>();
  const { result, unmount } = renderHook(() => usePointPicking({
    pickingMode: 'distance-2pt', selectedPointsLength: 0, pointSize: 2, targetGeometry: geometry,
    precisePositions: rows instanceof Float64Array ? rows : null,
    indexToPoint3DIdRef: { current: { get: row => ids[row] } },
    addSelectedPoint, setHoveredPoint,
  }));
  act(() => { result.current.pointsRef.current = points; });

  function tick() {
    now += 100;
    act(() => frame.tick());
  }
  function pick(clientX: number, clientY: number) {
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX, clientY }));
    tick();
    const event = clickEvent(points, raycaster, clientX, clientY);
    act(() => result.current.handlePointClick(event));
  }
  return { model, tick, pick, addSelectedPoint, setHoveredPoint, unmount };
}

describe('point measurements', () => {
  it('hovers and clicks the closest vertex to the ray, not the ray projection or frontmost row', () => {
    const { model, pick, tick, addSelectedPoint, setHoveredPoint, unmount } = mountPickRows(
      new Float32Array([0.25, 0, -1, 0.125, 0, -3]), new BigUint64Array([7n, 9n]),
    );
    // Pending quarter-turn, scale and translation, before the parent has drawn.
    model.matrix.set(0, -2, 0, 0, 2, 0, 0, 0, 0, 0, 2, -1, 0, 0, 0, 1);
    pick(50, 50);
    const position = new THREE.Vector3(0, 0.25, -7);
    expect(setHoveredPoint).toHaveBeenLastCalledWith(position);
    expect(addSelectedPoint).toHaveBeenCalledWith({ point3DId: 9n, position }, { x: 50, y: 50 });

    // The still pointer tracks the pending model even for sub-1e-4 changes.
    const shift = 1 / 65536;
    model.matrix.setPosition(0, 0, -1 - shift);
    tick();
    expect(setHoveredPoint).toHaveBeenLastCalledWith(new THREE.Vector3(0, 0.25, -7 - shift));
    expect(addSelectedPoint.mock.calls[0][0].position).toEqual(position);
    unmount();
  });

  it('measures source doubles and keeps adjacent unsigned IDs distinct beyond Number precision', () => {
    // Both rendered X values round to 100000000. The source rows form a 3-4-5 triangle.
    const { model, pick, addSelectedPoint, setHoveredPoint, unmount } = mountPickRows(
      new Float64Array([100000000, 0, -4, 100000003, 4, -4]),
      new BigUint64Array([18446744073709551612n, 18446744073709551613n]),
    );
    model.matrix.makeScale(2, 2, 2).setPosition(-200000000, 0, 0);
    pick(50, 50);
    pick(50, 10);
    const [[first], [second, screen]] = addSelectedPoint.mock.calls;
    expect(first).toEqual({ point3DId: 18446744073709551612n, position: new THREE.Vector3(0, 0, -8) });
    expect(second).toEqual({ point3DId: 18446744073709551613n, position: new THREE.Vector3(6, 8, -8) });
    expect(screen).toEqual({ x: 50, y: 10 });
    expect(setHoveredPoint).toHaveBeenLastCalledWith(second.position);
    expect(first.position.distanceTo(second.position)).toBe(10);
    unmount();
  });
});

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
    const addSelectedPoint = vi.fn();
    const params: UsePointPickingParams = {
      pickingMode: 'distance-2pt', selectedPointsLength: 0, pointSize: 2, targetGeometry: preview,
      indexToPoint3DIdRef: { current: new Map([[0, 1n]]) }, addSelectedPoint, setHoveredPoint,
    };
    const { result, rerender, unmount } = renderHook(usePointPicking, { initialProps: params });
    act(() => { result.current.pointsRef.current = points; });
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 50, clientY: 50 }));
    act(() => frame.tick());
    expect(setHoveredPoint).toHaveBeenLastCalledWith(new THREE.Vector3(0, 0, -1));

    wake.mockClear();
    const previewClick = result.current.handlePointClick;
    const previewEvent = clickEvent(points, new THREE.Raycaster());
    const fullPoints = new THREE.Points(full);
    params.indexToPoint3DIdRef.current = new Map([[0, 2n]]);
    rerender({ ...params, targetGeometry: full });
    act(() => {
      previewClick(previewEvent);
      result.current.pointsRef.current = fullPoints;
      result.current.handlePointClick(previewEvent);
    });
    expect(addSelectedPoint).not.toHaveBeenCalled();
    expect(setHoveredPoint).toHaveBeenLastCalledWith(null);
    expect(wake).toHaveBeenCalled();
    now += 100;
    act(() => frame.tick());
    expect(setHoveredPoint).toHaveBeenLastCalledWith(new THREE.Vector3(0, 0, -2));
    const fullClick = result.current.handlePointClick;
    const fullEvent = clickEvent(fullPoints, new THREE.Raycaster());
    act(() => fullClick(fullEvent));
    expect(addSelectedPoint).toHaveBeenCalledWith(
      { point3DId: 2n, position: new THREE.Vector3(0, 0, -2) }, { x: 50, y: 50 },
    );

    wake.mockClear();
    full.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 0], 3));
    rerender({ ...params, targetGeometry: full });
    now += 100;
    act(() => frame.tick());
    expect(wake).not.toHaveBeenCalled();
    expect(intersect).toHaveBeenCalledTimes(2);
    rerender({ ...params, targetGeometry: null });
    act(() => fullClick(fullEvent));
    expect(addSelectedPoint).toHaveBeenCalledOnce();
    expect(setHoveredPoint).toHaveBeenLastCalledWith(null);
    act(() => frame.tick());
    expect(intersect).toHaveBeenCalledTimes(2);
    unmount();
  });
});
