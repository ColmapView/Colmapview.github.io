import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatasetManager } from '../../dataset';
import {
  buildCamera, buildDatasetState, buildFile, buildImage, buildLoadedFiles, buildReconstruction,
} from '../../test/builders';
import { createIdentityEuler } from '../../utils/sim3dTransforms';
import type { PsnrResult } from './psnrTypes';
import {
  cancelSplatPsnrTask,
  runSplatPsnrTask,
  type SplatPsnrRenderSession,
  type SplatPsnrSubmittedMetric,
  type SplatPsnrTaskControl,
  type SplatPsnrTaskSnapshot,
} from './splatPsnrTask';
import { PsnrMetricImageDimensionMismatchError } from '../webgpu/psnrMetricImageError';

const metric: PsnrResult = { psnr: 32, mse: 0.00063, validPixelCount: 12 };

function createTask(session: SplatPsnrRenderSession, imageCount = 3) {
  const camera = buildCamera({ width: 4, height: 3 });
  const images = Array.from({ length: imageCount }, (_, index) => buildImage({
    imageId: index + 1, name: `image-${index + 1}.jpg`, cameraId: camera.cameraId,
  }));
  const reconstruction = buildReconstruction({ cameras: [camera], images });
  const splatFile = buildFile('scene.spz');
  const datasetState = buildDatasetState({
    sourceType: 'local',
    loadedFiles: buildLoadedFiles({ imageFiles: images.map((image) => buildFile(image.name)) }),
  });
  const actions = {
    setSplatPsnrPending: vi.fn(),
    setSplatPsnrComputingImage: vi.fn(),
    setSplatPsnrMetric: vi.fn(),
    setSplatPsnrMetrics: vi.fn(),
    setSplatPsnrImageError: vi.fn(),
    finishSplatPsnrCompute: vi.fn(),
  };
  const snapshot: SplatPsnrTaskSnapshot = {
    imageIds: images.map((image) => image.imageId),
    reconstruction,
    dataset: new DatasetManager(() => datasetState),
    splatFile,
    request: { id: 1, scope: 'all' },
    transform: createIdentityEuler(),
    splatTransform: createIdentityEuler(),
    actions,
    getRenderSession: vi.fn(async () => session),
    releaseRenderSession: vi.fn(),
  };
  const task: SplatPsnrTaskControl = {
    requestId: 1,
    dataIdentity: { reconstruction, dataset: datasetState, splatFile },
    cancelled: false,
    mediaController: new AbortController(),
    renderSession: null,
    metricImagesIncompatible: false,
  };
  return { task, snapshot, actions, finish: vi.fn() };
}

function createDecodingTask() {
  type Submit = NonNullable<SplatPsnrRenderSession['submitImageMetric']>;
  const first = Promise.withResolvers<SplatPsnrSubmittedMetric>();
  const second = Promise.withResolvers<SplatPsnrSubmittedMetric>();
  const submitImageMetric = vi.fn<Submit>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)
    .mockResolvedValue({ result: Promise.resolve(metric), dispose: vi.fn() });
  const context = createTask({ computeImageMetric: vi.fn(), submitImageMetric, dispose: vi.fn() });
  const reads = vi.spyOn(context.snapshot.dataset, 'getMetricImage');
  return { ...context, first, second, submitImageMetric, reads };
}

describe('PSNR task lifecycle without React or a GPU', () => {
  afterEach(() => vi.useRealTimers());

  it('releases a renderer that finishes initializing after cancellation', async () => {
    const session = { computeImageMetric: vi.fn(), dispose: vi.fn() };
    const { task, snapshot, actions, finish } = createTask(session);
    const pendingSession = Promise.withResolvers<SplatPsnrRenderSession>();
    snapshot.getRenderSession = () => pendingSession.promise;

    const running = runSplatPsnrTask(task, snapshot, finish);
    cancelSplatPsnrTask(task, actions, true, snapshot.releaseRenderSession);
    pendingSession.resolve(session);
    await running;

    expect(task.mediaController.signal.aborted).toBe(true);
    expect(snapshot.releaseRenderSession).toHaveBeenCalledExactlyOnceWith(session);
    expect(session.computeImageMetric).not.toHaveBeenCalled();
    expect(actions.setSplatPsnrImageError).not.toHaveBeenCalled();
    expect(actions.finishSplatPsnrCompute).toHaveBeenCalledOnce();
    expect(finish).toHaveBeenCalledExactlyOnceWith(task);
  });

  it('overlaps local decodes but releases a GPU job before reading the next image', async () => {
    vi.useFakeTimers();
    const { task, snapshot, actions, finish, first, second, submitImageMetric, reads } = createDecodingTask();
    const files = task.dataIdentity.dataset.loadedFiles!;
    files.hasMasks = true;
    const mask = buildFile('image-2.jpg.png');
    files.imageFiles.set(`masks/${mask.name}`, mask);
    const secondResult = Promise.withResolvers<PsnrResult>();
    const disposeSecond = vi.fn();

    const running = runSplatPsnrTask(task, snapshot, finish);
    await vi.advanceTimersByTimeAsync(0);
    expect(submitImageMetric).toHaveBeenCalledTimes(2);
    expect(submitImageMetric).toHaveBeenNthCalledWith(2, expect.objectContaining({
      imageFile: files.imageFiles.get('image-2.jpg'), maskFile: mask, width: 4, height: 3,
    }));
    second.resolve({ result: secondResult.promise, dispose: disposeSecond });
    await vi.advanceTimersByTimeAsync(0);
    expect(reads).toHaveBeenCalledTimes(2);
    expect(disposeSecond).not.toHaveBeenCalled();

    secondResult.resolve({ ...metric, psnr: 30, ssim: 0.95 });
    await vi.advanceTimersByTimeAsync(0);
    expect(reads).toHaveBeenCalledTimes(3);
    expect(disposeSecond.mock.invocationCallOrder[0]).toBeLessThan(reads.mock.invocationCallOrder[2]);
    expect(finish).not.toHaveBeenCalled();
    first.resolve({ result: Promise.resolve(metric), dispose: vi.fn() });
    await running;

    expect(actions.setSplatPsnrMetrics).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ imageId: 2, psnr: 30, ssim: 0.95 }),
      expect.objectContaining({ imageId: 3, psnr: metric.psnr }),
      expect.objectContaining({ imageId: 1, psnr: metric.psnr }),
    ]);
  });

  it('releases late decodes from a superseded task without publishing stale errors or results', async () => {
    vi.useFakeTimers();
    const { task, snapshot, actions, finish, first, second, submitImageMetric, reads } = createDecodingTask();
    const lateResult = Promise.withResolvers<PsnrResult>();
    const dispose = vi.fn(() => lateResult.reject(new Error('disposed readback')));
    const running = runSplatPsnrTask(task, snapshot, finish);
    await vi.advanceTimersByTimeAsync(0);
    expect(submitImageMetric).toHaveBeenCalledTimes(2);

    cancelSplatPsnrTask(task, actions, false, snapshot.releaseRenderSession);
    first.resolve({ result: lateResult.promise, dispose });
    second.reject(new Error('cancelled decode'));
    await running;

    expect(dispose).toHaveBeenCalledOnce();
    expect(reads).toHaveBeenCalledTimes(2);
    expect(actions.setSplatPsnrImageError).not.toHaveBeenCalled();
    expect(actions.setSplatPsnrMetrics).not.toHaveBeenCalled();
    expect(actions.finishSplatPsnrCompute).not.toHaveBeenCalled();
    expect(finish).toHaveBeenCalledExactlyOnceWith(task);
  });

  it('stops new reads and discards a sibling decode after a dimension mismatch', async () => {
    vi.useFakeTimers();
    const { task, snapshot, actions, finish, first, second, submitImageMetric, reads } = createDecodingTask();
    const dispose = vi.fn();
    const running = runSplatPsnrTask(task, snapshot, finish);
    await vi.advanceTimersByTimeAsync(0);
    expect(submitImageMetric).toHaveBeenCalledTimes(2);

    first.reject(new PsnrMetricImageDimensionMismatchError('wrong resolution'));
    await vi.advanceTimersByTimeAsync(0);
    second.resolve({ result: Promise.resolve(metric), dispose });
    await running;

    expect(reads).toHaveBeenCalledTimes(2);
    expect(dispose).toHaveBeenCalledOnce();
    expect(actions.setSplatPsnrMetrics).not.toHaveBeenCalled();
    expect(actions.setSplatPsnrImageError).toHaveBeenCalledTimes(3);
    expect(actions.setSplatPsnrImageError).toHaveBeenCalledWith(1, 'wrong resolution');
    for (const imageId of [2, 3]) {
      expect(actions.setSplatPsnrImageError).toHaveBeenCalledWith(imageId, expect.stringContaining('do not match'));
    }
  });

  it('keeps shared archive reads serial and skips the rest on an incompatible first image', async () => {
    vi.useFakeTimers();
    const { task, snapshot, actions, finish, first, reads } = createDecodingTask();
    task.dataIdentity.dataset.sourceType = 'zip';
    reads.mockImplementation(async name => buildFile(name));
    const running = runSplatPsnrTask(task, snapshot, finish);
    await vi.advanceTimersByTimeAsync(0);

    expect(reads).toHaveBeenCalledTimes(1);
    first.reject(new PsnrMetricImageDimensionMismatchError('wrong resolution'));
    await running;

    expect(reads).toHaveBeenCalledTimes(1);
    expect(actions.setSplatPsnrImageError).toHaveBeenCalledTimes(3);
  });

  it('disposes pending GPU submissions without publishing their late results after cancellation', async () => {
    const submissions = [Promise.withResolvers<PsnrResult>(), Promise.withResolvers<PsnrResult>()];
    const disposals = [vi.fn(), vi.fn()];
    const bothSubmitted = Promise.withResolvers<void>();
    let nextSubmission = 0;
    const session = {
      computeImageMetric: vi.fn(),
      submitImageMetric: vi.fn(async () => {
        const index = nextSubmission++;
        if (nextSubmission === 2) bothSubmitted.resolve();
        return { result: submissions[index].promise, dispose: disposals[index] };
      }),
      dispose: vi.fn(),
    };
    const { task, snapshot, actions, finish } = createTask(session);
    const running = runSplatPsnrTask(task, snapshot, finish);
    await bothSubmitted.promise;

    cancelSplatPsnrTask(task, actions, true, snapshot.releaseRenderSession);
    submissions.forEach((submission) => submission.resolve(metric));
    await running;

    expect(session.submitImageMetric).toHaveBeenCalledTimes(2);
    disposals.forEach((dispose) => expect(dispose).toHaveBeenCalledOnce());
    expect(snapshot.releaseRenderSession).toHaveBeenCalledExactlyOnceWith(session);
    expect(actions.setSplatPsnrMetric).not.toHaveBeenCalled();
    expect(actions.setSplatPsnrMetrics).not.toHaveBeenCalled();
    expect(actions.setSplatPsnrImageError).not.toHaveBeenCalled();
    expect(finish).toHaveBeenCalledExactlyOnceWith(task);
  });

  it('flushes a final partial metric batch and clears its timer when all images finish', async () => {
    vi.useFakeTimers();
    const disposeSubmission = vi.fn();
    const session = {
      computeImageMetric: vi.fn(),
      submitImageMetric: vi.fn(async () => ({
        result: Promise.resolve(metric), dispose: disposeSubmission,
      })),
      dispose: vi.fn(),
    };
    const { task, snapshot, actions, finish } = createTask(session);
    await runSplatPsnrTask(task, snapshot, finish);

    expect(actions.setSplatPsnrMetrics).toHaveBeenCalledOnce();
    const records = actions.setSplatPsnrMetrics.mock.calls[0][0];
    expect(records).toEqual([1, 2, 3].map((imageId) => expect.objectContaining({
      imageId, psnr: metric.psnr, width: 4, height: 3,
    })));
    expect(disposeSubmission).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
    expect(finish).toHaveBeenCalledExactlyOnceWith(task);
  });
});
