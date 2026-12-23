import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { useThree } from '@react-three/fiber';
import type { Matrix4 } from 'three';
import {
  getTrainingPreview,
  setTrainingPreviewBusy,
  subscribeTrainingPreview,
  type TrainingPreviewFrame,
} from '../../splat/training/previewChannel';
import {
  createSplatCanvasSession,
  sameSplatCameraFrame,
  type SplatCanvasSession,
} from '../../splat/webgpu/splatCanvasSession';
import { attachWebGpuSplatCanvas } from '../../splat/webgpu/webGpuSplatDevice';
import { WebGpuSplatCanvasBridge } from './WebGpuSplatCanvasLayer';
import { resizeWebGpuSplatCanvas, type WebGpuSplatFrameSnapshot } from './WebGpuSplatCanvasRuntime';

export interface TrainingPreviewTarget {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  signal: AbortSignal;
  onError: (error: unknown) => void;
}

export function TrainingPreviewBridge({
  canvasRef, signal, onError, modelMatrix,
}: TrainingPreviewTarget & { modelMatrix: Matrix4 | null }) {
  const invalidate = useThree(state => state.invalidate);
  const draw = useRef<((view: WebGpuSplatFrameSnapshot) => void) | null>(null);
  const onFrame = useCallback((view: WebGpuSplatFrameSnapshot) => draw.current?.(view), []);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || signal.aborted) return;

    let session: SplatCanvasSession | undefined;
    let lastPreview: TrainingPreviewFrame | undefined;
    let lastView: WebGpuSplatFrameSnapshot | undefined;
    let rendering = false;
    let pending = false;
    let disposed = false;

    // A pack needs a frame, not a React render. Coalesce updates on the training queue.
    const requestDraw = () => {
      if (getTrainingPreview()?.signal !== signal) return;
      if (rendering) pending = true;
      else invalidate();
    };
    const unsubscribe = subscribeTrainingPreview(requestDraw);

    // The trainer owns the device and model. Release our targets synchronously
    // on abort, even if React hasn't reconciled the end of training yet.
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      if (rendering) {
        rendering = false;
        setTrainingPreviewBusy(false);
      }
      signal.removeEventListener('abort', dispose);
      unsubscribe();
      draw.current = null;
      session?.dispose();
      delete canvas.dataset.step;
      delete canvas.dataset.count;
    };

    const submit = async (frame: TrainingPreviewFrame, view: WebGpuSplatFrameSnapshot) => {
      rendering = true;
      setTrainingPreviewBusy(true);
      const { scene } = frame;
      try {
        session ??= createSplatCanvasSession(canvas, attachWebGpuSplatCanvas(canvas, scene.device));
        const active = session.setScene(scene, view);
        await active.draw(view, { positionsChanged: frame !== lastPreview });
        if (disposed) return;
        lastPreview = frame;
        lastView = view;
        canvas.dataset.count = String(active.count);
        canvas.dataset.step = String(frame.step);
      } catch (error) {
        if (disposed) return;
        dispose();
        onError(error);
      } finally {
        if (!disposed) {
          rendering = false;
          setTrainingPreviewBusy(false);
          if (pending) {
            pending = false;
            invalidate();
          }
        }
      }
    };

    draw.current = view => {
      // Sample the channel at submission, not at React render: a growth step
      // may already have replaced the count associated with the shared buffer.
      const frame = getTrainingPreview();
      if (frame?.signal !== signal) return;
      // At most one outstanding draw on the training queue. On completion,
      // sample the latest pose and model instead of replaying skipped frames.
      if (rendering) {
        pending = true;
        return;
      }
      const resized = resizeWebGpuSplatCanvas(canvas, view.viewport);
      if (!resized && lastPreview === frame && lastView && sameSplatCameraFrame(lastView, view)) return;
      void submit(frame, view);
    };
    signal.addEventListener('abort', dispose, { once: true });
    requestDraw();
    return dispose;
  }, [canvasRef, invalidate, onError, signal]);

  return <WebGpuSplatCanvasBridge enabled modelMatrix={modelMatrix} onFrame={onFrame} />;
}
