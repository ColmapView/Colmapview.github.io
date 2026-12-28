import { useLayoutEffect } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  useCameraStore,
  useDeletionStore,
  useExportStore,
  useFloorPlaneStore,
  usePointCloudStore,
  usePointPickingStore,
  useReconstructionStore,
} from '../../../store';
import type { ColorMode } from '../../../store/core/types';
import * as sessions from '../../../hooks/pointCloud/pointCloudSession';
import * as touch from '../../../hooks/useIsTouchDevice';
import { buildReconstruction, buildWasmReconstructionWrapper } from '../../../test/builders';
import { subscribeSceneRenderInvalidation } from '../../../utils/sceneRenderInvalidation';
import { PointCloud } from './PointCloud';

type FrameCallback = (state: { camera: THREE.Camera; frameloop: 'demand' }) => void;
const frames = new Set<FrameCallback>();
const afterFrames = new Set<() => void>();

vi.mock('@react-three/fiber', () => ({
  useFrame(callback: FrameCallback) {
    useLayoutEffect(() => {
      frames.add(callback);
      return () => { frames.delete(callback); };
    }, [callback]);
  },
  addAfterEffect(callback: () => void) {
    afterFrames.add(callback);
    return () => { afterFrames.delete(callback); };
  },
  useThree: vi.fn(() => ({
    camera: new THREE.PerspectiveCamera(),
    gl: {
      domElement: {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        getBoundingClientRect: () => ({
          left: 0,
          top: 0,
          width: 800,
          height: 600,
        }),
      },
    },
    raycaster: new THREE.Raycaster(),
  })),
}));

async function mountLargeCloud() {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'performance'] });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(touch, 'detectTouchDevice').mockReturnValue(true);
  const attributes = vi.spyOn(THREE.BufferGeometry.prototype, 'setAttribute');
  const positions = new Float32Array(3 * 500_003);
  const sphere = { x: 0, y: 0, z: 0, radius: 10 };
  vi.spyOn(sessions, 'createPointCloudSession').mockReturnValue({
    async render({ limit }, includeGeometry) {
      const rows = Number.isFinite(limit) ? positions.subarray(0, 3 * limit) : positions;
      return {
        geometry: includeGeometry ? { positions: rows, point3DIds: null, order: null, sphere } : null,
        colors: new Float32Array(rows.length),
      };
    },
    cancel: vi.fn(), dispose: vi.fn(),
  });
  useReconstructionStore.setState({
    reconstruction: buildReconstruction(),
    wasmReconstruction: buildWasmReconstructionWrapper({ positions }),
  });
  await act(async () => { render(<PointCloud />); });
  const camera = new THREE.PerspectiveCamera();
  function draw() {
    for (const frame of frames) frame({ camera, frameloop: 'demand' });
    const geometry = attributes.mock.contexts.at(-1) as THREE.BufferGeometry;
    const index = geometry.index;
    for (const after of afterFrames) after();
    return index;
  }
  draw();
  camera.position.x++;
  expect(draw()).toBeNull(); // Preview
  await act(async () => {
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
  });
  const cloud = attributes.mock.contexts.at(-1) as THREE.BufferGeometry;
  camera.position.x++;
  expect(draw()).toBeNull(); // First exact frame, even if the preview moved.
  return { camera, draw, cloud, positions };
}

describe('PointCloud', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useCameraStore.setState(useCameraStore.getInitialState(), true);
    usePointCloudStore.setState(usePointCloudStore.getInitialState(), true);
    usePointPickingStore.setState(usePointPickingStore.getInitialState(), true);
    useFloorPlaneStore.setState(useFloorPlaneStore.getInitialState(), true);
    useDeletionStore.setState(useDeletionStore.getInitialState(), true);
    useExportStore.setState(useExportStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('installs worker bounds and colors before readiness, then wakes the same geometry on recolor', async ({ onTestFinished }) => {
    // jsdom does not implement R3F's intrinsic elements.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const attributes = vi.spyOn(THREE.BufferGeometry.prototype, 'setAttribute');
    const rescan = vi.spyOn(THREE.BufferGeometry.prototype, 'computeBoundingSphere');
    const invalidate = vi.fn();
    onTestFinished(subscribeSceneRenderInvalidation(invalidate));
    const marks: Array<{ count: number; colors: unknown }> = [];
    vi.stubGlobal('performance', {
      now: performance.now.bind(performance),
      clearMarks: vi.fn(),
      mark(name: string, options: PerformanceMarkOptions) {
        if (name !== 'point-cloud-ready') return;
        const cloud = attributes.mock.contexts[0] as THREE.BufferGeometry | undefined;
        marks.push({ count: options.detail.count, colors: cloud?.getAttribute('color')?.array });
      },
    });

    const positions = new Float32Array([1, 2, 3, 4, 5, 6]);
    const colors = new Float32Array([1, 0, 0, 0, 1, 0]);
    const recolored = new Float32Array([0, 0, 1, 1, 1, 1]);
    const renderCloud = vi.fn<sessions.PointCloudSession['render']>()
      .mockResolvedValueOnce({
        geometry: {
          positions, point3DIds: new BigUint64Array([3n, 9n]), order: null,
          sphere: { x: 2, y: 3, z: 4, radius: 12 },
        },
        colors,
      })
      .mockResolvedValueOnce({ geometry: null, colors: recolored });
    vi.spyOn(sessions, 'createPointCloudSession').mockReturnValue({
      render: renderCloud, cancel: vi.fn(), dispose: vi.fn(),
    });
    useReconstructionStore.setState({
      reconstruction: buildReconstruction(),
      wasmReconstruction: buildWasmReconstructionWrapper({ pointCount: 100_000 }),
    });
    await act(async () => { render(<PointCloud />); });

    const cloud = attributes.mock.contexts[0] as THREE.BufferGeometry;
    expect(cloud.boundingSphere).toEqual(new THREE.Sphere(new THREE.Vector3(2, 3, 4), 12));
    expect(rescan).not.toHaveBeenCalled();
    expect(marks).toEqual([{ count: 2, colors }]);
    const attribute = cloud.getAttribute('color') as THREE.BufferAttribute;
    const version = attribute.version;
    invalidate.mockClear();
    await act(async () => { usePointCloudStore.setState({ colorMode: 'error' }); });
    expect(invalidate).toHaveBeenCalled();
    expect(cloud.getAttribute('position').array).toBe(positions);
    expect(cloud.getAttribute('color')).toBe(attribute);
    expect(attribute.version).toBeGreaterThan(version);
    expect(attribute.array).toBe(recolored);
    expect(colors[0]).toBe(1);
    expect(marks).toHaveLength(1);
  });

  it('requests paged rows even for an empty view, marks actual readiness and disposes replaced GPU geometry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const attributes = vi.spyOn(THREE.BufferGeometry.prototype, 'setAttribute');
    const mark = vi.fn();
    let now = 0;
    vi.stubGlobal('performance', { now: () => now, clearMarks: vi.fn(), mark });
    const precisePositions = new Float64Array([100_000_003, 0, 0, 100_000_003.01, 1, 0]);
    const positions = new Float32Array(precisePositions);
    const page = {
      positions, colors: new Float32Array([1, 0, 0, 0, 1, 0]),
      precisePositions, point3DIds: new BigUint64Array([2n, 4n]),
      errors: new Float32Array(2), trackLengths: new Uint32Array([3, 3]), selectedIds: new BigUint64Array(),
    };
    const pointView = vi.fn().mockResolvedValueOnce({
      positions: new Float32Array(), colors: new Float32Array(), precisePositions: new Float64Array(),
      errors: new Float32Array(), trackLengths: new Uint32Array(),
      point3DIds: new BigUint64Array(), selectedIds: new BigUint64Array(),
    }).mockResolvedValueOnce(page);
    useReconstructionStore.setState({
      reconstruction: buildReconstruction({ globalStats: { totalPoints: 100_001 } }),
      wasmReconstruction: Object.assign(buildWasmReconstructionWrapper({
        positions: new Float32Array([100_000_003, 2, 0]), colors: new Float32Array([1, 1, 0]),
        errors: new Float32Array(1), trackLengths: new Uint32Array([3]), point3DIds: new BigUint64Array([10n]),
      }), {
        paged: true, pointView, precisePositions: new Float64Array([100_000_003, 2, 0]),
        getBoundingBox: () => ({ minX: 100_000_003, minY: 0, minZ: 0, maxX: 100_000_003.01, maxY: 2, maxZ: 0 }),
      }),
    });
    const canvas = render(<PointCloud />);
    const preview = attributes.mock.contexts.at(-1) as THREE.BufferGeometry;
    const disposed = vi.fn();
    preview.addEventListener('dispose', disposed);
    expect(mark).toHaveBeenCalledWith('point-cloud-preview', { detail: { count: 1, paged: true, totalPoints: 100_001 } });
    expect(mark).not.toHaveBeenCalledWith('point-cloud-ready', expect.anything());
    const camera = new THREE.PerspectiveCamera();
    async function draw() {
      await act(async () => {
        for (const frame of frames) frame({ camera, frameloop: 'demand' });
      });
    }
    await draw();
    expect(disposed).toHaveBeenCalledOnce();
    expect(mark).toHaveBeenCalledWith('point-cloud-ready', { detail: { count: 0, paged: true, totalPoints: 100_001 } });
    camera.position.set(100_000_000, 0, 4);
    await draw();
    const moving = attributes.mock.contexts.at(-1) as THREE.BufferGeometry;
    expect(moving).not.toBe(preview); // The empty view disposed the original GPU geometry.
    expect(moving.getAttribute('position').array).toBe(preview.getAttribute('position').array);
    expect(pointView).toHaveBeenCalledOnce();
    now += 200;
    await draw();
    const visible = attributes.mock.contexts.at(-1) as THREE.BufferGeometry;
    expect(visible.getAttribute('position').array).toBe(page.positions);
    expect(visible.getAttribute('color').array).toBe(page.colors);
    // The rendered X is three units outside the source box. Three must not
    // reject a ray through the displayed point before checking its vertices.
    const ray = new THREE.Raycaster(camera.position, new THREE.Vector3(0, 0, -1));
    ray.params.Points.threshold = 0.05;
    expect(ray.intersectObject(new THREE.Points(visible)).map(hit => hit.index)).toEqual([0]);
    expect(mark).toHaveBeenCalledWith('point-cloud-ready', { detail: { count: 2, paged: true, totalPoints: 100_001 } });
    act(() => useFloorPlaneStore.setState({
      detectedPlane: { normal: [0, 1, 0], d: 0, centroid: [0, 0, 0], inlierCount: 1, radius: 1 },
      floorColorMode: 'binary', pointDistances: new Float32Array([2]),
    }));
    expect(visible.getAttribute('color').array).toEqual(new Float32Array([0.2, 0.9, 0.2, 0.9, 0.2, 0.2]));
    expect(pointView).toHaveBeenCalledTimes(2);
    visible.addEventListener('dispose', disposed);
    canvas.unmount();
    expect(disposed).toHaveBeenCalledTimes(2);
  });

  it('wakes a final exact frame after the last camera change and then stays idle', async ({ onTestFinished }) => {
    const { camera, draw, cloud } = await mountLargeCloud();
    const wake = vi.fn();
    onTestFinished(subscribeSceneRenderInvalidation(wake));
    camera.position.x++;
    const sample = draw();
    expect(sample?.count).toBeLessThan(cloud.getAttribute('position').count);
    expect(cloud.index).toBeNull(); // A manual screenshot between frames gets every point.
    vi.advanceTimersByTime(50);
    camera.position.x++;
    expect(draw()).toBe(sample);
    vi.advanceTimersToNextTimer();
    expect(wake).toHaveBeenCalledOnce();
    expect(draw()).toBe(sample); // First deadline was superseded by the second move.
    vi.advanceTimersToNextTimer();
    expect(wake).toHaveBeenCalledTimes(2);
    expect(draw()).toBeNull();
    vi.advanceTimersByTime(1000);
    expect(wake).toHaveBeenCalledTimes(2);
  });

  it('reuses the sample on recolor, draws all rows for picking and recording, and releases the detached index', async () => {
    const { camera, draw, cloud, positions } = await mountLargeCloud();
    const sphere = cloud.boundingSphere;
    const colors = cloud.getAttribute('color').array;
    const disposed = vi.fn(() => cloud.index);
    cloud.addEventListener('dispose', disposed);
    camera.position.x++;
    const sample = draw();
    expect(sample).not.toBeNull();

    await act(async () => { usePointCloudStore.setState({ colorMode: 'error' }); });
    expect(draw()).toBe(sample);
    expect(cloud.getAttribute('position').array).toBe(positions);
    // Identity only: comparing two equally filled million-element arrays is costly.
    expect(cloud.getAttribute('color').array === colors).toBe(false);
    expect(cloud.boundingSphere).toBe(sphere);
    act(() => usePointPickingStore.setState({ pickingMode: 'origin-1pt' }));
    expect(cloud.index).toBeNull();
    camera.position.x++;
    expect(draw()).toBeNull();
    camera.position.x++;
    expect(draw()).toBeNull();
    act(() => usePointPickingStore.setState({ pickingMode: 'off' }));
    expect(draw()).toBeNull();
    camera.position.x++;
    expect(draw()).toBe(sample);
    act(() => useExportStore.setState({ isRecordingGif: true }));
    camera.position.x++;
    expect(draw()).toBeNull();

    act(() => useReconstructionStore.setState({ reconstruction: null, wasmReconstruction: null }));
    expect(disposed).toHaveBeenCalledOnce();
    expect(disposed.mock.results[0].value).toBe(sample);
  });

  it('keeps hook order stable when switching between point, splat, and splat point modes', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<PointCloud />);

    for (const colorMode of ['rgb', 'splats', 'splatPoints', 'splatRainbowPoints', 'rgb'] satisfies ColorMode[]) {
      act(() => {
        usePointCloudStore.setState({
          colorMode,
          showPointCloud: true,
          showSplats: colorMode !== 'rgb',
        });
      });
    }

    const hookOrderWarnings = consoleError.mock.calls.filter((call) =>
      String(call[0]).includes('React has detected a change in the order of Hooks called by PointCloud')
    );
    expect(hookOrderWarnings).toEqual([]);
  });
});
