import { File as NodeFile } from 'node:buffer';
import { expect, it, vi } from 'vitest';
import type { GpuGaussianSceneRef } from '../webgpu/gaussianSceneResourceManager';
import { getTrainingPreview } from './previewChannel';
import {
  acquireTrainedScene, finishTrainingPreview, GaussianSceneHandle, getTrainedScene, releaseTrainedScene, retainTrainedScene,
} from './resident';

function trainedFile() {
  return new NodeFile([], 'trained.ply') as unknown as File;
}

function trainingDevice() {
  const lost = Promise.withResolvers<void>();
  const buffers = {
    sceneId: 'training', shDegree: 2,
    device: { lost: lost.promise, destroy: vi.fn() } as unknown as GPUDevice,
    bounds: { min: [0, 0, 0], max: [1, 1, 1], center: [0.5, 0.5, 0.5], size: 1 } satisfies GpuGaussianSceneRef['bounds'],
    gaussianBuffer: { destroy: vi.fn() },
    shBuffer: { destroy: vi.fn() },
  };
  const scene = { ...buffers, count: 1, gaussianByteLength: 64, shByteLength: 96, release: vi.fn() };
  return { scene, buffers, lose: lost.resolve, finish: vi.fn() };
}

it('publishes a final split through export and keeps the same buffers available to the viewer and PSNR', () => {
  const { buffers } = trainingDevice();
  const trainer = new AbortController();
  const handle = new GaussianSceneHandle(buffers, trainer.signal);
  const file = trainedFile();
  try {
    handle.publish(4, 10);
    const initial = getTrainingPreview()!;
    handle.publish(4, 20);
    expect(getTrainingPreview()?.scene).toBe(initial.scene);

    handle.publish(7, 30);
    const final = getTrainingPreview()!;
    initial.scene.release();
    expect(final.signal).toBe(initial.signal);
    expect(final.scene).not.toBe(initial.scene);
    expect(initial.scene.count).toBe(4);
    expect(final.scene).toMatchObject({ count: 7, gaussianByteLength: 448, shByteLength: 672 });
    expect(final.scene.gaussianBuffer).toBe(initial.scene.gaussianBuffer);
    expect(final.scene.shBuffer).toBe(initial.scene.shBuffer);
    expect(getTrainedScene(file)).toBeUndefined();

    handle.retain(file);
    trainer.abort();
    expect(getTrainingPreview()).toBe(final);
    expect(getTrainedScene(file)).toBe(final.scene);
    expect(final.signal.aborted).toBe(false);

    final.signal.addEventListener('abort', final.scene.release);
    finishTrainingPreview(file);
    expect(getTrainingPreview()).toBeNull();
    expect(final.signal.aborted).toBe(true);
    getTrainedScene(file)!.release();
    expect(getTrainedScene(file)).toBe(final.scene);
    expect(buffers.device.destroy).not.toHaveBeenCalled();
    expect(buffers.gaussianBuffer.destroy).not.toHaveBeenCalled();
    expect(buffers.shBuffer.destroy).not.toHaveBeenCalled();
  } finally {
    releaseTrainedScene(file);
    trainer.abort();
  }
  expect(buffers.gaussianBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.shBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.device.destroy).toHaveBeenCalledOnce();
});

it('retires a cancelled export before late file delivery without destroying the trainer device', () => {
  const { buffers } = trainingDevice();
  const trainer = new AbortController();
  const handle = new GaussianSceneHandle(buffers, trainer.signal);
  const file = trainedFile();
  expect(getTrainingPreview()).toBeNull();
  handle.publish(12, 100);
  const frame = getTrainingPreview()!;
  frame.signal.addEventListener('abort', frame.scene.release);
  trainer.abort();
  expect(getTrainingPreview()).toBeNull();
  expect(frame.signal.aborted).toBe(true);
  expect(() => handle.retain(file)).toThrow(expect.objectContaining({ name: 'AbortError' }));
  expect(getTrainedScene(file)).toBeUndefined();
  expect(buffers.gaussianBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.shBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.device.destroy).not.toHaveBeenCalled();
});

it('discards an unusable allocation before publishing without waiting for session abort', () => {
  const { buffers } = trainingDevice();
  const trainer = new AbortController();
  const handle = new GaussianSceneHandle(buffers, trainer.signal);
  handle.dispose();
  expect(buffers.gaussianBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.shBuffer.destroy).toHaveBeenCalledOnce();
  trainer.abort();
  expect(buffers.gaussianBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.shBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.device.destroy).not.toHaveBeenCalled();
});

it('does not clear the next training preview when the previous device is lost', async () => {
  const old = trainingDevice(), next = trainingDevice();
  const file = trainedFile();
  const trainer = new AbortController();
  const previous = new GaussianSceneHandle(old.buffers, trainer.signal);
  const current = new GaussianSceneHandle(next.buffers, trainer.signal);
  try {
    previous.publish(3, 100);
    previous.retain(file);
    current.publish(9, 10);
    old.lose();
    await old.scene.device.lost;
    expect(getTrainedScene(file)).toBeUndefined();
    expect(getTrainingPreview()?.scene).toBe(current.scene);
    expect(getTrainingPreview()?.signal.aborted).toBe(false);
    expect(next.buffers.gaussianBuffer.destroy).not.toHaveBeenCalled();
  } finally {
    releaseTrainedScene(file);
    trainer.abort();
  }
});

it('ignores delayed loss of a replaced device and retires the active one even before its first frame', async () => {
  const file = trainedFile();
  const old = trainingDevice(), active = trainingDevice();
  retainTrainedScene(file, old.scene, old.finish);
  retainTrainedScene(file, active.scene, active.finish);
  old.lose();
  await old.scene.device.lost;
  expect(old.finish).toHaveBeenCalledOnce();
  expect(old.scene.device.destroy).toHaveBeenCalledOnce();
  expect(getTrainedScene(file)).toBe(active.scene);
  expect(active.finish).not.toHaveBeenCalled();

  active.lose();
  await active.scene.device.lost;
  finishTrainingPreview(file);
  releaseTrainedScene(file);
  expect(getTrainedScene(file)).toBeUndefined();
  expect(active.finish).toHaveBeenCalledOnce();
  expect(active.scene.gaussianBuffer.destroy).toHaveBeenCalledOnce();
  expect(active.scene.shBuffer.destroy).toHaveBeenCalledOnce();
  expect(active.scene.device.destroy).toHaveBeenCalledOnce();
});

it('defers buffer and device destruction until viewer and PSNR borrowers release, with idempotent release and reject-after-dispose', () => {
  const { buffers } = trainingDevice();
  const trainer = new AbortController();
  const handle = new GaussianSceneHandle(buffers, trainer.signal);
  const file = trainedFile();
  handle.publish(10, 50);
  handle.retain(file);

  const viewer = acquireTrainedScene(file)!;
  const psnr = acquireTrainedScene(file)!;
  expect(viewer).toBeDefined();
  expect(psnr).toBeDefined();
  expect(viewer.gaussianBuffer).toBe(buffers.gaussianBuffer);
  expect(psnr.gaussianBuffer).toBe(buffers.gaussianBuffer);

  // Dispose while both borrowers still hold references.
  releaseTrainedScene(file);
  expect(getTrainedScene(file)).toBeUndefined();
  expect(acquireTrainedScene(file)).toBeUndefined();
  expect(handle.acquireBorrowed()).toBeUndefined();
  expect(buffers.gaussianBuffer.destroy).not.toHaveBeenCalled();
  expect(buffers.shBuffer.destroy).not.toHaveBeenCalled();
  expect(buffers.device.destroy).not.toHaveBeenCalled();

  // First borrower releases twice: second call must be a no-op and must not destroy while PSNR holds a ref.
  viewer.release();
  viewer.release();
  expect(buffers.gaussianBuffer.destroy).not.toHaveBeenCalled();
  expect(buffers.shBuffer.destroy).not.toHaveBeenCalled();
  expect(buffers.device.destroy).not.toHaveBeenCalled();

  // Final borrower releases: buffers and device destroy immediately, once each.
  psnr.release();
  expect(buffers.gaussianBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.shBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.device.destroy).toHaveBeenCalledOnce();

  psnr.release();
  expect(buffers.gaussianBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.shBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.device.destroy).toHaveBeenCalledOnce();
  expect(acquireTrainedScene(file)).toBeUndefined();
});

it('defers buffer destruction on trainer-owned handle without destroying the trainer device', () => {
  const { buffers } = trainingDevice();
  const trainer = new AbortController();
  const handle = new GaussianSceneHandle(buffers, trainer.signal);
  handle.publish(5, 10);

  const borrower = handle.acquireBorrowed()!;
  expect(borrower).toBeDefined();

  trainer.abort();
  expect(handle.scene).toBeUndefined();
  expect(handle.acquireBorrowed()).toBeUndefined();
  expect(buffers.gaussianBuffer.destroy).not.toHaveBeenCalled();
  expect(buffers.shBuffer.destroy).not.toHaveBeenCalled();
  expect(buffers.device.destroy).not.toHaveBeenCalled();

  borrower.release();
  borrower.release();
  expect(buffers.gaussianBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.shBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.device.destroy).not.toHaveBeenCalled();
});

it('defers destruction on device.lost while a borrower still holds a reference', async () => {
  const { buffers, lose } = trainingDevice();
  const trainer = new AbortController();
  const handle = new GaussianSceneHandle(buffers, trainer.signal);
  const file = trainedFile();
  handle.publish(4, 10);
  handle.retain(file);

  const borrower = acquireTrainedScene(file)!;
  lose();
  await buffers.device.lost;
  expect(getTrainedScene(file)).toBeUndefined();
  expect(acquireTrainedScene(file)).toBeUndefined();
  expect(buffers.gaussianBuffer.destroy).not.toHaveBeenCalled();
  expect(buffers.shBuffer.destroy).not.toHaveBeenCalled();
  expect(buffers.device.destroy).not.toHaveBeenCalled();

  borrower.release();
  expect(buffers.gaussianBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.shBuffer.destroy).toHaveBeenCalledOnce();
  expect(buffers.device.destroy).toHaveBeenCalledOnce();
});
