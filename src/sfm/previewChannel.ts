import type { Image } from '../types/colmap';
import { getImageWorldPose } from '../utils/colmapTransforms';
import { createPreviewChannel } from '../utils/previewChannel';
import { rotationToQuat } from '../utils/poseMath';
import type { SfmLivePreviewFrame, SfmPreviewCamera } from './types';

export interface SfmLiveSnapshotCamera {
  readonly uuid: string;
  readonly width?: number;
  readonly height?: number;
  readonly R: readonly (readonly number[])[];
  readonly t: readonly number[];
  readonly K: {
    readonly fx: number;
    readonly fy: number;
    readonly cx: number;
    readonly cy: number;
  };
}

export interface SfmLiveSnapshot {
  readonly cameras: readonly SfmLiveSnapshotCamera[];
  readonly pos: Float64Array;
  readonly col: Uint8Array | null;
}

export interface SfmCameraDims {
  readonly width: number;
  readonly height: number;
}

const channel = createPreviewChannel<SfmLivePreviewFrame>();

export function subscribeSfmPreview(listener: () => void): () => void {
  return channel.subscribe(listener);
}

export function setSfmPreview(frame: SfmLivePreviewFrame): void {
  channel.set(frame);
}

export function getSfmPreview(): SfmLivePreviewFrame | null {
  return channel.get();
}

export function clearSfmPreview(): void {
  channel.clear();
}

/**
 * Pure converter from a live WebSfM solver snapshot to a viewer preview frame.
 */
export function convertLiveSnapshotToPreview(
  snapshot: SfmLiveSnapshot,
  signal: AbortSignal,
  dimsByUuid?: ReadonlyMap<string, SfmCameraDims>,
): SfmLivePreviewFrame {
  const cameras: SfmPreviewCamera[] = snapshot.cameras.map((cam, index) => {
    const qvec = rotationToQuat(cam.R);
    const colmapImage: Image = {
      imageId: index,
      qvec,
      tvec: [cam.t[0], cam.t[1], cam.t[2]],
      cameraId: 0,
      name: cam.uuid,
      points2D: [],
    };
    const { position, quaternion } = getImageWorldPose(colmapImage);
    const camHasDims =
      typeof cam.width === 'number' && Number.isFinite(cam.width) && cam.width > 0 &&
      typeof cam.height === 'number' && Number.isFinite(cam.height) && cam.height > 0;
    const dims = camHasDims
      ? { width: cam.width!, height: cam.height! }
      : dimsByUuid?.get(cam.uuid);
    const hasDims = dims !== undefined && dims.width > 0 && dims.height > 0;
    const aspect = hasDims
      ? cam.K.fx > 0 && cam.K.fy > 0
        ? (dims.width / cam.K.fx) / (dims.height / cam.K.fy)
        : dims.width / dims.height
      : cam.K.fx > 0 && cam.K.fy > 0 && cam.K.cx > 0 && cam.K.cy > 0
        ? ((cam.K.cx * 2 + 1) / cam.K.fx) / ((cam.K.cy * 2 + 1) / cam.K.fy)
        : 4 / 3;
    const height = hasDims
      ? dims.height
      : cam.K.cy > 0
        ? cam.K.cy * 2 + 1
        : cam.K.fy > 0
          ? cam.K.fy
          : 1;
    const fovY =
      cam.K.fy > 0 ? 2 * Math.atan(height / (2 * cam.K.fy)) * (180 / Math.PI) : 50;

    return {
      uuid: cam.uuid,
      position: [position.x, position.y, position.z],
      quaternion: [quaternion.x, quaternion.y, quaternion.z, quaternion.w],
      aspect,
      fovY,
    };
  });

  const pointCount = Math.floor(snapshot.pos.length / 3);
  const positions = new Float32Array(pointCount * 3);
  for (let i = 0; i < positions.length; i++) {
    positions[i] = snapshot.pos[i];
  }

  const colors =
    snapshot.col !== null && snapshot.col.length >= pointCount * 3
      ? snapshot.col.slice(0, pointCount * 3)
      : null;

  return {
    signal,
    cameras,
    positions,
    colors,
    cameraCount: cameras.length,
    pointCount,
  };
}
