import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createWebGpuSplatCameraSnapshot,
  createWebGpuSplatFrameSnapshot,
  createWebGpuSplatViewportSnapshot,
  getActiveWebGpuSplatCanvasHost,
  registerWebGpuSplatCamera,
  registerWebGpuSplatCanvasHost,
  resizeWebGpuSplatCanvas,
  syncWebGpuSplatFrameSnapshot,
} from './WebGpuSplatCanvasRuntime';

describe('WebGPU splat canvas runtime', () => {
  it('creates viewport snapshots with stable pixel dimensions', () => {
    expect(createWebGpuSplatViewportSnapshot(320.4, 180.2, 2)).toEqual({
      cssWidth: 320.4,
      cssHeight: 180.2,
      pixelWidth: 641,
      pixelHeight: 360,
      dpr: 2,
    });
    expect(createWebGpuSplatViewportSnapshot(0, -1, Number.NaN)).toEqual({
      cssWidth: 1,
      cssHeight: 1,
      pixelWidth: 1,
      pixelHeight: 1,
      dpr: 1,
    });
  });

  it('resizes a canvas to CSS and device-pixel dimensions', () => {
    const canvas = document.createElement('canvas');
    const viewport = createWebGpuSplatViewportSnapshot(400, 250, 1.5);

    expect(resizeWebGpuSplatCanvas(canvas, viewport)).toBe(true);
    expect(canvas.width).toBe(600);
    expect(canvas.height).toBe(375);
    expect(canvas.style.width).toBe('400px');
    expect(canvas.style.height).toBe('250px');
    expect(resizeWebGpuSplatCanvas(canvas, viewport)).toBe(false);
  });

  it('keeps runtime snapshots on the renderer backing-pixel grid when provided', () => {
    const camera = new THREE.PerspectiveCamera();
    const snapshot = createWebGpuSplatFrameSnapshot({
      camera,
      width: 320.4,
      height: 180.4,
      dpr: 2,
      pixelWidth: 640,
      pixelHeight: 360,
    });

    expect(snapshot.viewport).toEqual({
      cssWidth: 320.4,
      cssHeight: 180.4,
      pixelWidth: 640,
      pixelHeight: 360,
      dpr: 2,
    });
  });

  it('captures camera matrices without aliasing mutable Three arrays', () => {
    const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 100);
    camera.position.set(1, 2, 3);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);

    const snapshot = createWebGpuSplatCameraSnapshot(camera);
    const originalFirst = snapshot.worldMatrix[12];
    camera.position.set(4, 5, 6);
    camera.updateMatrixWorld(true);

    expect(snapshot.kind).toBe('perspective');
    expect(snapshot.position).toEqual([1, 2, 3]);
    expect(snapshot.near).toBe(0.1);
    expect(snapshot.far).toBe(100);
    expect(snapshot.worldMatrix[12]).toBe(originalFirst);
  });

  it('hands a stationary camera to a late host without using a same-named file’s pose', () => {
    const oldFile = new File(['a'], 'scene.ply', { lastModified: 1 });
    const file = new File(['b'], 'scene.ply', { lastModified: 1 });
    const canvas = document.createElement('canvas');
    const camera = new THREE.PerspectiveCamera();
    const stopCamera = registerWebGpuSplatCamera(file, () => {
      syncWebGpuSplatFrameSnapshot(createWebGpuSplatFrameSnapshot({
        camera, width: 80, height: 40, dpr: 2,
      }), file);
    });
    const positions: number[] = [];
    const mount = (file: File) => registerWebGpuSplatCanvasHost({
      canvas, file, captureFrame: async () => canvas,
      setFrameSnapshot: frame => positions.push(frame.camera.position[0]),
    });
    const stopOld = mount(oldFile);
    camera.position.x = 7;
    camera.updateMatrixWorld();
    const stopNew = mount(file);
    stopOld();
    try {
      expect(positions).toEqual([7]);
    } finally {
      stopNew();
      stopCamera();
    }
  });

  it('routes frame snapshots to the active canvas host', () => {
    const canvas = document.createElement('canvas');
    let calls = 0;
    const unregister = registerWebGpuSplatCanvasHost({
      canvas,
      captureFrame: async () => canvas,
      setFrameSnapshot(snapshot) {
        calls += 1;
        resizeWebGpuSplatCanvas(canvas, snapshot.viewport);
      },
    });
    const camera = new THREE.PerspectiveCamera();

    expect(getActiveWebGpuSplatCanvasHost()?.canvas).toBe(canvas);
    syncWebGpuSplatFrameSnapshot(createWebGpuSplatFrameSnapshot({
      camera,
      width: 100,
      height: 50,
      dpr: 2,
    }));

    expect(calls).toBe(1);
    expect(canvas.width).toBe(200);
    expect(canvas.height).toBe(100);

    unregister();
    expect(getActiveWebGpuSplatCanvasHost()).toBeNull();
  });
});
