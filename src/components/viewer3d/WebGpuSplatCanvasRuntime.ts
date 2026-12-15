import * as THREE from 'three';
import {
  createWebGpuSplatFrameFromThreeCamera,
  createWebGpuSplatViewportFrame,
  type WebGpuSplatCameraFrame,
} from '../../splat/webgpu/cameraFrames';

export type WebGpuSplatViewportSnapshot = WebGpuSplatCameraFrame['viewport'];
export type WebGpuSplatCameraSnapshot = WebGpuSplatCameraFrame['camera'];
export type WebGpuSplatFrameSnapshot = WebGpuSplatCameraFrame;

export interface WebGpuSplatCanvasHost {
  canvas: HTMLCanvasElement;
  file?: File;
  setFrameSnapshot: (snapshot: WebGpuSplatFrameSnapshot) => void;
  captureFrame: () => Promise<HTMLCanvasElement>;
}

let activeHost: WebGpuSplatCanvasHost | null = null;
let activeCamera: { file: File; sync: () => void } | null = null;

// Fiber and the DOM layer mount independently. Whichever arrives last must
// deliver a fresh pose, even when the demand-driven camera is stationary.
export function registerWebGpuSplatCamera(file: File, sync: () => void): () => void {
  const camera = { file, sync };
  activeCamera = camera;
  if (activeHost?.file === file) sync();
  return () => {
    if (activeCamera === camera) activeCamera = null;
  };
}

export function registerWebGpuSplatCanvasHost(host: WebGpuSplatCanvasHost): () => void {
  activeHost = host;
  if (activeCamera && activeCamera.file === host.file) activeCamera.sync();
  return () => {
    if (activeHost === host) {
      activeHost = null;
    }
  };
}

export function syncWebGpuSplatFrameSnapshot(snapshot: WebGpuSplatFrameSnapshot, file?: File): void {
  if (!file || activeHost?.file === file) activeHost?.setFrameSnapshot(snapshot);
}

export function getActiveWebGpuSplatCanvasHost(): WebGpuSplatCanvasHost | null {
  return activeHost;
}

export function createWebGpuSplatViewportSnapshot(
  width: number,
  height: number,
  dpr: number
): WebGpuSplatViewportSnapshot {
  return createWebGpuSplatViewportFrame(width, height, dpr);
}

export function resizeWebGpuSplatCanvas(
  canvas: HTMLCanvasElement,
  viewport: WebGpuSplatViewportSnapshot
): boolean {
  let changed = false;
  if (canvas.width !== viewport.pixelWidth) {
    canvas.width = viewport.pixelWidth;
    changed = true;
  }
  if (canvas.height !== viewport.pixelHeight) {
    canvas.height = viewport.pixelHeight;
    changed = true;
  }

  const cssWidth = `${viewport.cssWidth}px`;
  const cssHeight = `${viewport.cssHeight}px`;
  if (canvas.style.width !== cssWidth) {
    canvas.style.width = cssWidth;
    changed = true;
  }
  if (canvas.style.height !== cssHeight) {
    canvas.style.height = cssHeight;
    changed = true;
  }

  return changed;
}

export function createWebGpuSplatCameraSnapshot(
  camera: THREE.Camera,
  modelMatrix?: THREE.Matrix4 | null
): WebGpuSplatCameraSnapshot {
  return createWebGpuSplatFrameFromThreeCamera({
    camera,
    width: 1,
    height: 1,
    dpr: 1,
    modelMatrix,
  }).camera;
}

export function createWebGpuSplatFrameSnapshot({
  camera,
  width,
  height,
  dpr,
  pixelWidth,
  pixelHeight,
  modelMatrix,
}: {
  camera: THREE.Camera;
  width: number;
  height: number;
  dpr: number;
  pixelWidth?: number;
  pixelHeight?: number;
  modelMatrix?: THREE.Matrix4 | null;
}): WebGpuSplatFrameSnapshot {
  return createWebGpuSplatFrameFromThreeCamera({
    camera,
    width,
    height,
    dpr,
    pixelWidth,
    pixelHeight,
    modelMatrix,
  });
}
