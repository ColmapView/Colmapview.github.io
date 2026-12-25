import { describe, expect, it, vi } from 'vitest';
import { buildPoint3D } from '../../test/builders';
import { runPointCloudOnlyLoad } from './fileDropzonePointCloudOnly';

describe('file dropzone point-cloud-only load helper', () => {
  it('does not install a point cloud after cancellation during parsing', async () => {
    const controller = new AbortController();
    const point = buildPoint3D({ point3DId: 1n });
    const points = new Map([[point.point3DId, point]]);
    let finishParse!: (value: typeof points) => void;
    const setLoadedFiles = vi.fn();
    const clearCaches = vi.fn();
    const setReconstruction = vi.fn();
    const loading = runPointCloudOnlyLoad({
      pointCloudFile: new File(['ply'], 'stale.ply'),
      mapProgress: value => value,
      setUrlProgress: vi.fn(),
      setLoadedFiles,
      setWasmReconstruction: vi.fn(),
      clearSplatPsnr: vi.fn(),
      clearCaches,
      setReconstruction,
      resetView: vi.fn(),
      addNotification: vi.fn(),
      parsePointCloudFile: () => new Promise(resolve => { finishParse = resolve; }),
      log: vi.fn(),
      signal: controller.signal,
    });

    controller.abort();
    finishParse(points);

    await expect(loading).rejects.toMatchObject({ name: 'AbortError' });
    expect(setLoadedFiles).not.toHaveBeenCalled();
    expect(clearCaches).not.toHaveBeenCalled();
    expect(setReconstruction).not.toHaveBeenCalled();
  });

  it('installs the point cloud only once beforeCommit settles after parsing', async () => {
    const point = buildPoint3D({ point3DId: 1n });
    const order: string[] = [];
    let settle!: () => void;
    const loading = runPointCloudOnlyLoad({
      pointCloudFile: new File(['ply'], 'points.ply'),
      mapProgress: value => value,
      setUrlProgress: vi.fn(),
      setLoadedFiles: vi.fn(() => { order.push('commit'); }),
      setWasmReconstruction: vi.fn(),
      clearSplatPsnr: vi.fn(),
      clearCaches: vi.fn(),
      setReconstruction: vi.fn(),
      resetView: vi.fn(),
      addNotification: vi.fn(),
      parsePointCloudFile: vi.fn(async () => { order.push('parse'); return new Map([[point.point3DId, point]]); }),
      log: vi.fn(),
      beforeCommit: () => new Promise<void>(resolve => { order.push('settle'); settle = resolve; }),
    });

    await vi.waitFor(() => expect(order).toEqual(['parse', 'settle']));
    settle();
    await loading;
    expect(order).toEqual(['parse', 'settle', 'commit']);
  });

  it('builds a reconstruction with points3D and no active splat file', async () => {
    const pointCloudFile = new File(['ply'], 'points.ply');
    const point = buildPoint3D({ point3DId: 1n });
    const points3D = new Map([[point.point3DId, point]]);
    const calls: string[] = [];
    const setUrlProgress = vi.fn((progress) => calls.push(`progress:${progress.message}`));
    const setLoadedFiles = vi.fn(() => calls.push('loadedFiles'));
    const clearSplatPsnr = vi.fn(() => calls.push('clearSplatPsnr'));
    const clearCaches = vi.fn(() => calls.push('clearCaches'));
    const setReconstruction = vi.fn(() => calls.push('reconstruction'));
    const resetView = vi.fn(() => calls.push('resetView'));
    const addNotification = vi.fn(() => calls.push('notification'));
    const log = vi.fn((message: string) => calls.push(`log:${message}`));

    const reconstruction = await runPointCloudOnlyLoad({
      pointCloudFile,
      mapProgress: (percent) => percent,
      setUrlProgress,
      setLoadedFiles,
      setWasmReconstruction: vi.fn(),
      clearSplatPsnr,
      clearCaches,
      setReconstruction,
      resetView,
      addNotification,
      parsePointCloudFile: vi.fn(async () => points3D),
      log,
    });

    expect(reconstruction.points3D).toBe(points3D);
    expect(reconstruction.globalStats.totalPoints).toBe(1);
    expect(setLoadedFiles).toHaveBeenCalledWith({
      camerasFile: undefined,
      imagesFile: undefined,
      points3DFile: pointCloudFile,
      splatFile: undefined,
      splatFiles: [],
      splatFileSources: [],
      rigsFile: undefined,
      framesFile: undefined,
      imageFiles: new Map(),
      hasMasks: false,
    });
    expect(setReconstruction).toHaveBeenCalledWith(reconstruction);
    expect(addNotification).toHaveBeenCalledWith('info', 'Loaded 1 points', 5000);
    expect(calls).toEqual([
      'log:[PointCloud] Creating point-cloud scene from points.ply',
      'progress:Loading point cloud...',
      'clearSplatPsnr',
      'loadedFiles',
      'clearCaches',
      'progress:Finalizing point cloud...',
      'reconstruction',
      'resetView',
      'notification',
      'log:[PointCloud] Loaded 1 points from points.ply',
    ]);
  });
});
