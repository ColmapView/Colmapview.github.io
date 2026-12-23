import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTrainedScene, retainTrainedScene } from '../../splat/training/resident';
import { DEFAULT_TRAINING_SETTINGS, type TrainingSettings } from '../../splat/training/settings';
import {
  useCameraStore, useImageMetricsStore, useNotificationStore, usePointCloudStore, useReconstructionStore,
  useSplatBackendStore, useTransformStore, useUIStore,
} from '../../store';
import { buildFile, buildLoadedFiles, buildPoint3D, buildReconstruction } from '../../test/builders';
import { createIdentityEuler } from '../../utils/sim3dTransforms';
import { beginReconstructionLoad } from '../../wasm/reconstructionLoadLifecycle';
import { acquireGpuJob, releaseGpuJob } from '../../utils/gpuJobLock';
import { useSplatFileTransform, useTrainingStoreFacade } from './useTrainingStoreFacade';

function resetStores() {
  useCameraStore.setState(useCameraStore.getInitialState(), true);
  useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
  useImageMetricsStore.setState(useImageMetricsStore.getInitialState(), true);
  useNotificationStore.getState().clearAll();
  useSplatBackendStore.setState(useSplatBackendStore.getInitialState(), true);
  usePointCloudStore.setState(usePointCloudStore.getInitialState(), true);
  useTransformStore.setState(useTransformStore.getInitialState(), true);
  useUIStore.setState(useUIStore.getInitialState(), true);
}

function loadScene() {
  useReconstructionStore.setState({
    reconstruction: buildReconstruction({ points3D: [buildPoint3D()] }),
    loadedFiles: buildLoadedFiles({ imageFiles: [buildFile()] }),
    sourceType: 'local',
  });
}

function stageOutput() {
  const file = buildFile('trained.ply');
  const device: Pick<GPUDevice, 'lost' | 'destroy'> = {
    lost: Promise.withResolvers<GPUDeviceLostInfo>().promise, destroy: vi.fn(),
  };
  retainTrainedScene(file, {
    sceneId: file.name, device: device as GPUDevice, count: 1, shDegree: 2,
    bounds: { min: [0, 0, 0], max: [1, 1, 1], center: [0.5, 0.5, 0.5], size: 1 },
    gaussianBuffer: { destroy: vi.fn() }, shBuffer: { destroy: vi.fn() },
    gaussianByteLength: 64, shByteLength: 96, release: vi.fn(),
  });
  return file;
}

beforeEach(() => {
  resetStores();
  loadScene();
});
afterEach(() => {
  cleanup();
  resetStores();
});

describe('3DGS viewer training', () => {
  it('requires both photos and geometry, not just registered camera poses', () => {
    const { result } = renderHook(useTrainingStoreFacade);
    expect(result.current.available).toBe(true);
    act(() => useReconstructionStore.setState({ loadedFiles: buildLoadedFiles() }));
    expect(result.current.available).toBe(false);
    act(() => useReconstructionStore.setState({
      reconstruction: buildReconstruction(), loadedFiles: buildLoadedFiles({ imageFiles: [buildFile()] }),
    }));
    expect(result.current.available).toBe(false);
  });

  it('frames the first run once, then lets the viewer move freely through retries', async () => {
    const { result } = renderHook(useTrainingStoreFacade);
    const progress = { stage: 'Training', completed: 1, total: 1000 };
    const settings: TrainingSettings = { ...DEFAULT_TRAINING_SETTINGS, steps: 1000, maxImageSize: 640 };
    let requested: Partial<TrainingSettings> | undefined;
    await act(() => result.current.run(async (_scene, _signal, report, options) => {
      requested = options;
      report(progress);
      return buildFile('first.ply');
    }, settings));
    expect(requested).toEqual(settings);
    expect(useCameraStore.getState()).toMatchObject({ flyToImageId: 1, selectedImageId: null });
    expect(usePointCloudStore.getState().colorMode).toBe('splats');

    act(() => {
      useCameraStore.getState().clearFlyTo();
      usePointCloudStore.getState().setColorMode('splatRainbowPoints');
    });
    expect(usePointCloudStore.getState().colorMode).toBe('splatRainbowPoints');
    await act(() => result.current.run(async (_scene, _signal, report) => {
      report(progress);
      return buildFile('second.ply');
    }, settings));
    expect(useCameraStore.getState().flyToImageId).toBeNull();
    expect(usePointCloudStore.getState().colorMode).toBe('splats');
  });

  it('announces the packed scene once, keeping the pose and overlays until the real PLY is installed', async () => {
    useCameraStore.setState({ selectedImageId: 1, showCameras: true });
    useUIStore.setState({ showGrid: true, showAxes: true });
    const { result } = renderHook(useTrainingStoreFacade);
    const pending = Promise.withResolvers<File>();
    let run!: Promise<void>;
    act(() => {
      run = result.current.run(async (_scene, _signal, report) => {
        report({ stage: 'Training', completed: 990, total: 1000, loss: 0.04, splats: 16 });
        report({ stage: 'Preparing PLY', completed: 1000, total: 1000, splats: 17 });
        return pending.promise;
      }, DEFAULT_TRAINING_SETTINGS);
    });
    const progress = { completed: 1000, total: 1000, loss: 0.04, splats: 17 };
    expect(result.current.job).toMatchObject({ status: 'preparing', progress });
    expect(useReconstructionStore.getState().loadedFiles?.splatFile).toBeUndefined();
    const notices = useNotificationStore.getState().notifications;
    expect(notices).toMatchObject([{ type: 'info', message: '3DGS training complete · 17 splats' }]);
    expect(useCameraStore.getState()).toMatchObject({ flyToImageId: null, selectedImageId: 1, showCameras: true });
    expect(useUIStore.getState()).toMatchObject({ showGrid: true, showAxes: true });
    const file = buildFile('trained.ply');
    await act(async () => {
      pending.resolve(file);
      await run;
    });
    expect(result.current.job).toBeNull();
    expect(useReconstructionStore.getState().loadedFiles?.splatFile).toBe(file);
    expect(useReconstructionStore.getState().loadedFiles?.splatFileSources).toMatchObject([{ file, splatCount: 17 }]);
    expect(useNotificationStore.getState().notifications).toEqual(notices);
    expect(useCameraStore.getState()).toMatchObject({ flyToImageId: null, selectedImageId: 1, showCameras: false });
    expect(useUIStore.getState()).toMatchObject({ showGrid: false, showAxes: false });

    act(() => {
      useCameraStore.getState().setShowCameras(true);
      useUIStore.getState().setShowGrid(true);
      useUIStore.getState().setShowAxes(true);
      result.current.reset();
    });
    expect(useCameraStore.getState().showCameras).toBe(true);
    expect(useUIStore.getState()).toMatchObject({ showGrid: true, showAxes: true });
  });

  it('reveals the new PLY without losing other tiles or applying prior scene edits twice', async () => {
    const original = buildFile('original.ply');
    const lazy = { id: 'tile', path: 'tile.spz', url: 'https://example.org/tile.spz' };
    const files = buildLoadedFiles({
      imageFiles: [buildFile()], splatFile: original,
      splatFileSources: [{ id: 'input', path: 'original.ply', file: original }, lazy],
    });
    useReconstructionStore.setState({ loadedFiles: files });
    usePointCloudStore.getState().setShowPointCloud(false);
    useTransformStore.getState().setSplatTransform({ ...createIdentityEuler(), scale: 2, translationX: 4 });
    const { result } = renderHook(() => {
      const file = useReconstructionStore(s => s.loadedFiles?.splatFile);
      return { training: useTrainingStoreFacade(), transform: useSplatFileTransform(file) };
    });
    useSplatBackendStore.getState().setWebGpuBackendState('unavailable');
    const trained = stageOutput();
    await act(() => result.current.training.run(async (_scene, _signal, report) => {
      report({ stage: 'Training', completed: 3, total: 3, loss: 0.04, splats: 17 });
      return trained;
    }, DEFAULT_TRAINING_SETTINGS));
    const installed = useReconstructionStore.getState().loadedFiles;
    expect(installed?.imageFiles).toBe(files.imageFiles);
    expect(installed?.splatFile).toBe(trained);
    expect(getTrainedScene(trained)).toBeDefined();
    const { notifications } = useNotificationStore.getState();
    expect(notifications).toMatchObject([{ type: 'info', message: '3DGS training complete · 17 splats' }]);
    expect(notifications[0].duration).toBeGreaterThan(0);
    expect(installed?.splatFileSources).toEqual([
      ...files.splatFileSources!, expect.objectContaining({ file: trained, splatCount: 17 }),
    ]);
    expect(usePointCloudStore.getState()).toMatchObject({ showPointCloud: true, showSplats: true, colorMode: 'splats' });
    expect(result.current.transform).toMatchObject({ scale: 1, translationX: 0 });

    act(() => useTransformStore.getState().setSplatTransform({ ...createIdentityEuler(), scale: 6, translationX: 17 }));
    expect(result.current.transform).toMatchObject({ scale: 3, translationX: 5 });
    await act(() => useReconstructionStore.getState().selectSplatSource('input'));
    expect(useReconstructionStore.getState().loadedFiles?.splatFile).toBe(original);
    expect(getTrainedScene(trained)).toBeUndefined();
    expect(result.current.transform).toMatchObject({ scale: 6, translationX: 17 });
    expect(result.current.training.job).toBeNull();
  });

  it('keeps the active model through cancelled and failed retries until its same-named replacement takes over', async () => {
    useSplatBackendStore.getState().setWebGpuBackendState('ready');
    const { result, unmount } = renderHook(useTrainingStoreFacade, { reactStrictMode: true });
    const first = stageOutput();
    await act(() => result.current.run(async () => first, DEFAULT_TRAINING_SETTINGS));
    await act(async () => {
      const retry = result.current.run(async () => buildFile('retry.ply'), DEFAULT_TRAINING_SETTINGS);
      result.current.reset();
      await retry;
    });
    expect(result.current.job).toBeNull();
    expect(getTrainedScene(first)).toBeDefined();
    expect(useNotificationStore.getState().notifications).toEqual([]);

    await act(() => result.current.run(async () => { throw new Error('Training failed'); }, DEFAULT_TRAINING_SETTINGS));
    expect(result.current.job?.status).toBe('failed');
    expect(useNotificationStore.getState().notifications).toEqual([]);
    expect(getTrainedScene(first)).toBeDefined();

    await act(() => result.current.run(async (_scene, _signal, report) => {
      report({ stage: 'Training', completed: 1000, total: 1000, loss: 0.03 });
      report({ stage: 'Preparing PLY', completed: 1000, total: 1000, splats: 42 });
      throw new Error('Could not write PLY');
    }, DEFAULT_TRAINING_SETTINGS));
    expect(result.current.job).toMatchObject({
      status: 'failed', message: 'Could not write PLY', progress: { loss: 0.03, splats: 42 },
    });
    expect(useNotificationStore.getState().notifications).toEqual([]);
    expect(useReconstructionStore.getState().loadedFiles?.splatFile).toBe(first);
    expect(getTrainedScene(first)).toBeDefined();

    const next = stageOutput();
    await act(() => result.current.run(async () => next, DEFAULT_TRAINING_SETTINGS));
    expect(getTrainedScene(first)).toBeUndefined();
    expect(getTrainedScene(next)).toBeDefined();
    unmount();
    expect(getTrainedScene(next)).toBeUndefined();
  });

  it('does not announce or retain a model dropped during installation', async () => {
    useSplatBackendStore.getState().setWebGpuBackendState('ready');
    const { result } = renderHook(useTrainingStoreFacade);
    const file = stageOutput();
    const unsubscribe = useReconstructionStore.subscribe(state => {
      if (state.loadedFiles?.splatFile === file) state.dropFailedSplat(file);
    });
    try {
      await act(() => result.current.run(async () => file, DEFAULT_TRAINING_SETTINGS));
      expect(getTrainedScene(file)).toBeUndefined();
      expect(result.current.job).toBeNull();
      expect(useNotificationStore.getState().notifications).toEqual([]);
    } finally {
      unsubscribe();
    }
  });

  it.each(['spark', 'unsupported', 'failed'] as const)('releases the preview but keeps the installed PLY for %s', async backend => {
    const store = useSplatBackendStore.getState();
    store.setWebGpuBackendState('ready');
    if (backend === 'spark') store.setRequestedBackend('spark');
    else store.setWebGpuBackendState(backend);
    const { result } = renderHook(useTrainingStoreFacade);
    const file = stageOutput();
    await act(() => result.current.run(async () => file, DEFAULT_TRAINING_SETTINGS));
    expect(getTrainedScene(file)).toBeUndefined();
    expect(useReconstructionStore.getState().loadedFiles?.splatFile).toBe(file);
    expect(result.current.job).toBeNull();
  });

  it('releases the model if the renderer switches to Spark before native takeover', async () => {
    useSplatBackendStore.getState().setWebGpuBackendState('unavailable');
    const { result } = renderHook(useTrainingStoreFacade);
    const file = stageOutput();
    await act(() => result.current.run(async () => file, DEFAULT_TRAINING_SETTINGS));
    expect(getTrainedScene(file)).toBeDefined();
    act(() => useSplatBackendStore.getState().setRequestedBackend('spark'));
    expect(getTrainedScene(file)).toBeUndefined();
    expect(useReconstructionStore.getState().loadedFiles?.splatFile).toBe(file);
    expect(result.current.job).toBeNull();
  });

  it.each([
    'cancel', 'load', 'edit', 'cancel export', 'tile switch', 'choose None',
  ])('rejects late progress and output after %s, even after a new run', async reason => {
    useCameraStore.setState({ showCameras: true });
    useUIStore.setState({ showGrid: true, showAxes: true });
    const { result } = renderHook(useTrainingStoreFacade);
    const pending = Promise.withResolvers<File>();
    let run!: Promise<void>;
    let signal!: AbortSignal;
    act(() => {
      run = result.current.run(async (_scene, owner, report) => {
        signal = owner;
        if (reason !== 'cancel' && reason !== 'load') {
          report({ stage: 'Preparing PLY', completed: 1, total: 1, splats: 20 });
        }
        const file = await pending.promise;
        report({ stage: 'Training', completed: 1, total: 1, loss: 0.5, splats: 20 });
        return file;
      }, DEFAULT_TRAINING_SETTINGS);
    });
    await act(async () => {
      const store = useReconstructionStore.getState();
      if (reason === 'cancel' || reason === 'cancel export') result.current.reset();
      if (reason === 'load') beginReconstructionLoad().finish();
      if (reason === 'edit') useReconstructionStore.setState({ reconstruction: buildReconstruction({ points3D: [buildPoint3D()] }) });
      if (reason === 'tile switch') store.setLoadedFiles({ ...store.loadedFiles!, splatFile: buildFile('tile.ply') });
      if (reason === 'choose None') await store.selectSplatSource('');
    });
    expect(signal.aborted).toBe(true);
    expect(result.current.job).toBeNull();
    expect(useNotificationStore.getState().notifications).toEqual([]);
    expect(useCameraStore.getState().showCameras).toBe(true);
    expect(useUIStore.getState()).toMatchObject({ showGrid: true, showAxes: true });
    // Finish the cancelled run's teardown so its GPU lock is released before starting the next run.
    const stale = stageOutput();
    await act(async () => {
      pending.resolve(stale);
      await run;
    });
    expect(getTrainedScene(stale)).toBeUndefined();
    useSplatBackendStore.getState().setWebGpuBackendState('ready');
    const winner = stageOutput();
    await act(() => result.current.run(async () => winner, DEFAULT_TRAINING_SETTINGS));
    expect(getTrainedScene(winner)).toBeDefined();
    expect(useNotificationStore.getState().notifications).toMatchObject([{ message: '3DGS training complete' }]);
    expect(useReconstructionStore.getState().loadedFiles?.splatFile).toBe(winner);
    expect(result.current.job).toBeNull();
  });

  it('blocks training with a warning when SfM holds the GPU lock', async () => {
    const sfmToken = acquireGpuJob('sfm');
    try {
      const { result } = renderHook(useTrainingStoreFacade);
      const trainSpy = vi.fn(async () => buildFile('never.ply'));
      await act(() => result.current.run(trainSpy, DEFAULT_TRAINING_SETTINGS));
      expect(trainSpy).not.toHaveBeenCalled();
      expect(result.current.job).toMatchObject({
        status: 'failed',
        message: expect.stringContaining('SfM reconstruction is currently using the GPU'),
      });
      expect(useNotificationStore.getState().notifications.some(
        n => n.type === 'warning' && n.message.includes('SfM reconstruction is currently using the GPU'),
      )).toBe(true);
    } finally {
      releaseGpuJob(sfmToken);
    }
  });

  it('resets active training when sceneVfs or mediaLayer changes', async () => {
    const { result } = renderHook(useTrainingStoreFacade);
    const pending = Promise.withResolvers<File>();
    let signal!: AbortSignal;
    let run!: Promise<void>;
    act(() => {
      run = result.current.run(async (_scene, owner) => {
        signal = owner;
        return pending.promise;
      }, DEFAULT_TRAINING_SETTINGS);
    });
    expect(result.current.job?.status).toBe('running');

    await act(async () => {
      useReconstructionStore.setState({
        mediaLayer: {
          entries: new Map(),
          order: [],
          hasMasks: false,
          pendingVideos: [],
        },
      });
      pending.resolve(buildFile('late.ply'));
      await run;
    });

    expect(signal.aborted).toBe(true);
    expect(result.current.job).toBeNull();
  });
});
