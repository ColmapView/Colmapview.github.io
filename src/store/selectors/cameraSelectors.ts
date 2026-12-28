import { useCameraStore } from '../stores/cameraStore';
import { useExportStore } from '../stores/exportStore';
import { usePointCloudStore } from '../stores/pointCloudStore';
import type { CameraViewState } from '../core/types';

export function getCameraFov(): number {
  return useCameraStore.getState().cameraFov;
}

export function getCameraScale(): number {
  return useCameraStore.getState().cameraScale;
}

export function flyToCameraView(state: CameraViewState): void {
  useCameraStore.getState().flyToState(state);
}

export function getPointSize(): number {
  return usePointCloudStore.getState().pointSize;
}

export function isRecordingGifNow(): boolean {
  return useExportStore.getState().isRecordingGif;
}
