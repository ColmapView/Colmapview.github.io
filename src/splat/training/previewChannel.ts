import { createPreviewChannel } from '../../utils/previewChannel';
import type { GpuGaussianSceneRef } from '../webgpu/gaussianSceneResourceManager';

export type TrainingPreviewFrame = {
  scene: GpuGaussianSceneRef;
  step: number;
  signal: AbortSignal;
};

const channel = createPreviewChannel<TrainingPreviewFrame>();
let busy = false;

export function setTrainingPreviewBusy(next: boolean): void {
  busy = next;
}

export function isTrainingPreviewBusy(): boolean {
  return busy;
}

export function subscribeTrainingPreview(listener: () => void): () => void {
  return channel.subscribe(listener);
}

export function setTrainingPreview(frame: TrainingPreviewFrame): void {
  channel.set(frame);
}

export function getTrainingPreview(): TrainingPreviewFrame | null {
  return channel.get();
}
