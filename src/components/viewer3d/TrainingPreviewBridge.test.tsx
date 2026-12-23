import { cleanup, render } from '@testing-library/react';
import { PerspectiveCamera } from 'three';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { isTrainingPreviewBusy, setTrainingPreview } from '../../splat/training/previewChannel';
import type { GpuGaussianSceneRef } from '../../splat/webgpu/gaussianSceneResourceManager';
import { createSplatRenderSession, type SplatRenderSession } from '../../splat/webgpu/gaussianRenderer';
import { attachWebGpuSplatCanvas } from '../../splat/webgpu/webGpuSplatDevice';
import { TrainingPreviewBridge } from './TrainingPreviewBridge';
import { WebGpuSplatCanvasBridge } from './WebGpuSplatCanvasLayer';
import { createWebGpuSplatFrameSnapshot } from './WebGpuSplatCanvasRuntime';

const invalidate = vi.hoisted(() => vi.fn());
vi.mock('@react-three/fiber', () => ({ useThree: () => invalidate }));
vi.mock('./WebGpuSplatCanvasLayer', () => ({ WebGpuSplatCanvasBridge: vi.fn(() => null) }));
vi.mock('../../splat/webgpu/gaussianRenderer', () => ({ createSplatRenderSession: vi.fn() }));
vi.mock('../../splat/webgpu/webGpuSplatDevice', () => ({ attachWebGpuSplatCanvas: vi.fn() }));

function makeRenderer() {
  return {
    setCamera: vi.fn(), setBackgroundColor: vi.fn(), resize: vi.fn(), dispose: vi.fn(),
    renderToCanvas: vi.fn<SplatRenderSession['renderToCanvas']>().mockResolvedValue(undefined),
    renderToTexture: vi.fn(), getReadyState: vi.fn(), onFirstFrame: vi.fn(),
  } satisfies SplatRenderSession;
}

function mountPreview() {
  const controller = new AbortController();
  onTestFinished(() => controller.abort());
  const canvas = document.createElement('canvas');
  const onError = vi.fn();
  const detach = vi.fn();
  const scene = { count: 1, device: {} } as GpuGaussianSceneRef;
  vi.mocked(attachWebGpuSplatCanvas).mockReturnValue({
    device: scene.device, context: {} as GPUCanvasContext, format: 'rgba8unorm', dispose: detach,
  });
  const publish = (step: number, count = scene.count) => {
    scene.count = count;
    setTrainingPreview({ scene, step, signal: controller.signal });
  };
  publish(1);
  const { unmount } = render(<TrainingPreviewBridge
    canvasRef={{ current: canvas }} signal={controller.signal} modelMatrix={null} onError={onError}
  />);
  const { onFrame } = vi.mocked(WebGpuSplatCanvasBridge).mock.calls[0][0];
  const camera = new PerspectiveCamera();
  const draw = (x = 0) => {
    camera.position.x = x;
    camera.updateMatrixWorld();
    onFrame!(createWebGpuSplatFrameSnapshot({ camera, width: 128, height: 64, dpr: 2 }));
  };
  return { controller, canvas, onError, detach, publish, draw, unmount };
}

describe('training preview canvas', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('coalesces growth and re-sorts in-place updates even at a stationary pose', async () => {
    const pending = Promise.withResolvers<void>();
    const first = makeRenderer();
    const grown = makeRenderer();
    first.renderToCanvas.mockReturnValueOnce(pending.promise);
    vi.mocked(createSplatRenderSession).mockReturnValueOnce(first).mockReturnValueOnce(grown);
    const { canvas, draw, publish } = mountPreview();
    draw();
    expect(isTrainingPreviewBusy()).toBe(true);
    invalidate.mockClear();
    publish(2, 3);
    draw();
    publish(3, 7);
    expect(first.dispose).not.toHaveBeenCalled();
    expect(grown.renderToCanvas).not.toHaveBeenCalled();
    pending.resolve();
    await pending.promise;
    expect(isTrainingPreviewBusy()).toBe(false);
    expect(canvas.dataset.count).toBe('1');
    expect(invalidate).toHaveBeenCalledTimes(1);

    draw();
    await Promise.resolve();
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(canvas.dataset).toMatchObject({ step: '3', count: '7' });
    draw(); // unchanged frame and camera
    publish(4);
    draw();
    await Promise.resolve();
    draw(2);
    await Promise.resolve();
    expect(grown.renderToCanvas.mock.calls).toEqual([
      [{ positionsChanged: true }], [{ positionsChanged: true }], [{ positionsChanged: false }],
    ]);
    expect(canvas.dataset).toMatchObject({ step: '4', count: '7' });
    expect(attachWebGpuSplatCanvas).toHaveBeenCalledTimes(1);
  });

  it.each(['resolve', 'reject'] as const)('ignores a late draw %s after the native handoff', async outcome => {
    const pending = Promise.withResolvers<void>();
    const renderer = makeRenderer();
    vi.mocked(createSplatRenderSession).mockReturnValueOnce(renderer);
    const { controller, canvas, onError, detach, publish, draw, unmount } = mountPreview();
    draw();
    await Promise.resolve();
    expect(canvas.dataset.step).toBe('1');
    renderer.renderToCanvas.mockReturnValueOnce(pending.promise);
    publish(2);
    draw();
    publish(3);
    invalidate.mockClear();
    controller.abort();
    expect(isTrainingPreviewBusy()).toBe(false);
    expect(detach).toHaveBeenCalledTimes(1);
    if (outcome === 'resolve') pending.resolve();
    else pending.reject(new Error('retired training device'));
    await Promise.resolve();
    draw();
    unmount();
    expect(canvas.dataset.step).toBeUndefined();
    expect(canvas.dataset.count).toBeUndefined();
    expect(onError).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(detach).toHaveBeenCalledTimes(1);
  });
});
