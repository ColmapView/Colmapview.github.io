import { beforeEach, describe, expect, it } from 'vitest';
import { useCameraStore } from '../stores/cameraStore';
import { useExportStore } from '../stores/exportStore';
import { usePointCloudStore } from '../stores/pointCloudStore';
import {
  flyToCameraView,
  getCameraFov,
  getCameraScale,
  getPointSize,
  isRecordingGifNow,
} from './cameraSelectors';

beforeEach(() => {
  useCameraStore.setState(useCameraStore.getInitialState(), true);
  useExportStore.setState(useExportStore.getInitialState(), true);
  usePointCloudStore.setState(usePointCloudStore.getInitialState(), true);
});

describe('cameraSelectors', () => {
  it('reads camera fov/scale, point size, and recording state', () => {
    useCameraStore.setState({ cameraFov: 62, cameraScale: 1.5 });
    usePointCloudStore.setState({ pointSize: 3.5 });
    useExportStore.setState({ isRecordingGif: true });

    expect(getCameraFov()).toBe(62);
    expect(getCameraScale()).toBe(1.5);
    expect(getPointSize()).toBe(3.5);
    expect(isRecordingGifNow()).toBe(true);
  });

  it('flyToCameraView dispatches flyToState on camera store', () => {
    const view = {
      position: [1, 2, 3] as [number, number, number],
      quaternion: [0, 0, 0, 1] as [number, number, number, number],
      target: [0, 0, 0] as [number, number, number],
      up: [0, 1, 0] as [number, number, number],
      distance: 1,
    };
    flyToCameraView(view);
    expect(useCameraStore.getState().flyToViewState).toEqual(view);
  });
});
