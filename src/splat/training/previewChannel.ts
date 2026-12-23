import type { GpuGaussianSceneRef } from '../webgpu/gaussianSceneResourceManager';

export type TrainingPreviewFrame = {
  scene: GpuGaussianSceneRef;
  step: number;
  signal: AbortSignal;
};

let current: TrainingPreviewFrame | null = null;
let busy = false;
const listeners = new Set<() => void>();

export function setTrainingPreviewBusy(next: boolean): void {
  busy = next;
}

export function isTrainingPreviewBusy(): boolean {
  return busy;
}

export function subscribeTrainingPreview(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function broadcast(frame: TrainingPreviewFrame | null): void {
  current = frame;
  for (const notify of listeners) notify();
}

function retire(this: AbortSignal): void {
  if (current?.signal === this) broadcast(null);
}

export function setTrainingPreview(frame: TrainingPreviewFrame): void {
  if (current?.signal !== frame.signal) {
    frame.signal.addEventListener('abort', retire, { once: true });
  }
  broadcast(frame);
}

export function getTrainingPreview(): TrainingPreviewFrame | null {
  return current;
}
