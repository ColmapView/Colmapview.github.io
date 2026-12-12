import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  useCameraStore,
  useDeletionStore,
  useFloorPlaneStore,
  usePointCloudStore,
  usePointPickingStore,
  useReconstructionStore,
} from '../../../store';
import type { ColorMode } from '../../../store/types';
import * as sessions from '../../../hooks/pointCloud/pointCloudSession';
import { buildReconstruction, buildWasmReconstructionWrapper } from '../../../test/builders';
import { subscribeSceneRenderInvalidation } from '../../../utils/sceneRenderInvalidation';
import { PointCloud } from './PointCloud';

vi.mock('@react-three/fiber', () => ({
  useFrame: vi.fn(),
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

describe('PointCloud', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useCameraStore.setState(useCameraStore.getInitialState(), true);
    usePointCloudStore.setState(usePointCloudStore.getInitialState(), true);
    usePointPickingStore.setState(usePointPickingStore.getInitialState(), true);
    useFloorPlaneStore.setState(useFloorPlaneStore.getInitialState(), true);
    useDeletionStore.setState(useDeletionStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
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
