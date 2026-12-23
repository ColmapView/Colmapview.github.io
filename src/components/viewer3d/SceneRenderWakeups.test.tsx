import { useLayoutEffect } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';
import { PerspectiveCamera } from 'three';
import {
  useCameraStore, useExportStore, useFloorPlaneStore, usePointCloudStore, useReconstructionStore,
  useRigStore, useSplatBackendStore, useUIStore,
} from '../../store';
import { PAGED_SPLAT_BYTES } from '../../splat/pagedSplatLimits';
import { buildFile, buildLoadedFiles, buildReconstruction } from '../../test/builders';
import { SceneRenderWakeups } from './SceneRenderWakeups';

const fiber = vi.hoisted(() => ({ useThree: vi.fn() }));
vi.mock('@react-three/fiber', () => ({ useThree: fiber.useThree }));

type Frameloop = 'always' | 'demand' | 'never';

function createSceneState() {
  return create(() => ({
    gl: { domElement: document.createElement('canvas') },
    camera: new PerspectiveCamera(),
    size: { width: 800, height: 600 },
    viewport: { dpr: 1 },
    frameloop: 'demand' as Frameloop,
    setFrameloop: vi.fn<(mode: Frameloop) => void>(),
    invalidate: vi.fn(),
  }));
}

function pagedFiles(name: string) {
  const splatFile = buildFile(name);
  Object.defineProperty(splatFile, 'size', { value: PAGED_SPLAT_BYTES });
  return buildLoadedFiles({ splatFile });
}

let scene = createSceneState();

beforeEach(() => {
  useCameraStore.setState(useCameraStore.getInitialState(), true);
  useExportStore.setState(useExportStore.getInitialState(), true);
  useFloorPlaneStore.setState(useFloorPlaneStore.getInitialState(), true);
  usePointCloudStore.setState(usePointCloudStore.getInitialState(), true);
  useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
  useRigStore.setState(useRigStore.getInitialState(), true);
  useSplatBackendStore.setState(useSplatBackendStore.getInitialState(), true);
  useUIStore.setState(useUIStore.getInitialState(), true);
  scene = createSceneState();
  scene.getState().setFrameloop.mockImplementation((frameloop) => scene.setState({ frameloop }));
  fiber.useThree.mockImplementation(scene);
});

afterEach(cleanup);

describe('scene frame mode inside the canvas', () => {
  it('switches selection animation without rerendering the canvas owner or resetting an unchanged mode', () => {
    useCameraStore.setState({ selectionColorMode: 'static' });
    useReconstructionStore.setState({ reconstruction: buildReconstruction() });
    const ownerRender = vi.fn();
    function CanvasOwner() {
      ownerRender();
      return <SceneRenderWakeups />;
    }
    render(<CanvasOwner />);
    const { setFrameloop, invalidate } = scene.getState();
    expect(setFrameloop).not.toHaveBeenCalled();
    invalidate.mockClear();

    act(() => useCameraStore.setState({ selectedImageId: 1, selectionColorMode: 'rainbow' }));
    expect(scene.getState().frameloop).toBe('always');
    expect(setFrameloop).toHaveBeenCalledExactlyOnceWith('always');
    expect(invalidate).toHaveBeenCalled();

    act(() => useCameraStore.setState({ selectedImageId: 2 }));
    expect(setFrameloop).toHaveBeenCalledTimes(1);
    act(() => useCameraStore.setState({ selectionColorMode: 'static' }));
    expect(scene.getState().frameloop).toBe('demand');
    expect(setFrameloop).toHaveBeenLastCalledWith('demand');
    expect(setFrameloop).toHaveBeenCalledTimes(2);
    expect(ownerRender).toHaveBeenCalledOnce();
  });

  it('runs the configured selection animation only while an image is selected', () => {
    useCameraStore.setState({ selectionColorMode: 'rainbow' });
    useReconstructionStore.setState({ reconstruction: buildReconstruction() });
    render(<SceneRenderWakeups />);
    const { setFrameloop } = scene.getState();
    expect(scene.getState().frameloop).toBe('demand');
    expect(setFrameloop).not.toHaveBeenCalled();

    act(() => useCameraStore.setState({ selectedImageId: 1 }));
    expect(scene.getState().frameloop).toBe('always');
    expect(setFrameloop).toHaveBeenCalledExactlyOnceWith('always');
    act(() => useCameraStore.setState({ selectedImageId: null }));
    expect(scene.getState().frameloop).toBe('demand');
    expect(setFrameloop).toHaveBeenCalledTimes(2);
  });

  it('starts loaded splats continuously before sibling layout work and restores the mode after Canvas reconfiguration', () => {
    useReconstructionStore.setState({ loadedFiles: buildLoadedFiles({ splatFile: buildFile('scene.ply') }) });
    let siblingMode: Frameloop | undefined;
    function SiblingLayoutObserver() {
      useLayoutEffect(() => { siblingMode = scene.getState().frameloop; }, []);
      return null;
    }
    render(<><SceneRenderWakeups /><SiblingLayoutObserver /></>);
    const { setFrameloop, invalidate } = scene.getState();
    expect(siblingMode).toBe('always');
    expect(setFrameloop).toHaveBeenCalledExactlyOnceWith('always');
    invalidate.mockClear();

    // Canvas.configure can restore its initial demand prop on an unrelated update.
    act(() => scene.setState({ frameloop: 'demand' }));
    expect(scene.getState().frameloop).toBe('always');
    expect(setFrameloop).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledOnce();

    act(() => useReconstructionStore.setState({ loadedFiles: null }));
    expect(scene.getState().frameloop).toBe('demand');
  });

  it('rests only after paged Spark resolves and wakes on source and backend changes', () => {
    const backend = useSplatBackendStore.getState();
    backend.setRequestedBackend('auto');
    backend.setWebGpuBackendState('unsupported');
    useReconstructionStore.setState({ loadedFiles: pagedFiles('first.ply') });
    render(<SceneRenderWakeups />);
    const { invalidate } = scene.getState();
    expect(scene.getState().frameloop).toBe('always');

    invalidate.mockClear();
    act(() => backend.setSparkBackendAvailable(true));
    expect(scene.getState().frameloop).toBe('demand');
    expect(invalidate).toHaveBeenCalled();

    invalidate.mockClear();
    act(() => useReconstructionStore.setState({ loadedFiles: pagedFiles('next.ply') }));
    expect(scene.getState().frameloop).toBe('demand');
    expect(invalidate).toHaveBeenCalled();

    act(() => backend.setWebGpuBackendState('ready'));
    expect(scene.getState().frameloop).toBe('demand');
    act(() => backend.setRequestedBackend('spark'));
    expect(scene.getState().frameloop).toBe('demand');
    act(() => useReconstructionStore.setState({ loadedFiles: buildLoadedFiles({ splatFile: buildFile('small.ply') }) }));
    expect(scene.getState().frameloop).toBe('always');
  });

  it('keeps paged Spark running for animated point overlays, orbit and recording', () => {
    const backend = useSplatBackendStore.getState();
    backend.setRequestedBackend('spark');
    backend.setSparkBackendAvailable(true);
    useCameraStore.setState({ cameraMode: 'orbit', selectionColorMode: 'static' });
    useReconstructionStore.setState({ reconstruction: buildReconstruction(), loadedFiles: pagedFiles('scene.ply') });
    usePointCloudStore.setState({ showPointCloud: true, colorMode: 'splats' });
    render(<SceneRenderWakeups />);
    expect(scene.getState().frameloop).toBe('demand');

    for (const colorMode of ['splatPoints', 'splatRainbowPoints'] as const) {
      act(() => usePointCloudStore.setState({ colorMode }));
      expect(scene.getState().frameloop).toBe('always');
      act(() => usePointCloudStore.setState({ colorMode: 'splats' }));
      expect(scene.getState().frameloop).toBe('demand');
    }
    act(() => useCameraStore.setState({ autoRotateMode: 'cw' }));
    expect(scene.getState().frameloop).toBe('always');
    act(() => useCameraStore.setState({ autoRotateMode: 'off' }));
    expect(scene.getState().frameloop).toBe('demand');
    act(() => useExportStore.setState({ isRecordingGif: true }));
    expect(scene.getState().frameloop).toBe('always');
  });

  it('keeps recording continuous when selection animation is disabled and settles only after recording ends', () => {
    useCameraStore.setState({ selectionColorMode: 'static' });
    useReconstructionStore.setState({ reconstruction: buildReconstruction() });
    render(<SceneRenderWakeups />);
    act(() => useCameraStore.setState({ selectedImageId: 1, selectionColorMode: 'blink' }));
    act(() => useExportStore.setState({ isRecordingGif: true }));
    act(() => useCameraStore.setState({ selectedImageId: null, selectionColorMode: 'static' }));
    expect(scene.getState().frameloop).toBe('always');
    expect(scene.getState().setFrameloop).toHaveBeenCalledExactlyOnceWith('always');

    act(() => useExportStore.setState({ isRecordingGif: false }));
    expect(scene.getState().frameloop).toBe('demand');
    expect(scene.getState().setFrameloop).toHaveBeenCalledTimes(2);
  });
});
