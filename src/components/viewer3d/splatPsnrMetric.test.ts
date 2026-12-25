import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildCamera, buildImage } from '../../test/builders';
import { createSim3dFromEuler } from '../../utils/sim3dTransforms';
import { createColmapMetricThreeCamera } from '../../splat/webgpu/cameraFrames';
import {
  computeSplatMetricColorScale,
  SPLAT_PSNR_GREEN,
  SPLAT_PSNR_ORANGE,
  SPLAT_PSNR_RED,
  SPLAT_PSNR_UNAVAILABLE_COLOR,
  SPLAT_PSNR_YELLOW,
  formatSplatPsnrMetric,
  formatSplatPsnrValue,
  formatSplatSsimMetric,
  formatSplatSsimValue,
  getSplatMetricScaleColor,
  getSplatPsnrColor,
  getSplatSsimColor,
} from '../../splat/metrics/psnrFormat';
import {
  computePsnrFromRgbaWebGpu,
  ensureSplatPsnrWebGpuDevice,
  getSplatPsnrRenderSize,
  subscribeSplatPsnrWebGpuDeviceLoss,
} from './splatPsnrMetric';

describe('splatPsnrMetric helpers', () => {
  it('formats PSNR values and maps the traffic-light color scale', () => {
    expect(formatSplatPsnrValue(undefined)).toBe('--');
    expect(formatSplatPsnrMetric(31.24)).toBe('31.2 dB PSNR');
    expect(formatSplatPsnrValue(Infinity)).toBe('99+');

    // Asserted through the exported stops, not literal hexes: the ramp is a data
    // encoding whose values are tuned for separation (see psnrFormat.ts), so
    // re-tuning a stop should not have to be retyped here. colors.test.ts pins the
    // one stop that IS a token mirror (unavailable = --text-muted).
    expect(getSplatPsnrColor(undefined)).toBe(SPLAT_PSNR_UNAVAILABLE_COLOR);
    expect(getSplatPsnrColor(8)).toBe(SPLAT_PSNR_RED);
    expect(getSplatPsnrColor(30)).toBe(SPLAT_PSNR_GREEN);
    expect(getSplatPsnrColor(100)).toBe(SPLAT_PSNR_GREEN);

    expect(formatSplatSsimValue(undefined)).toBe('--');
    expect(formatSplatSsimMetric(0.9428)).toBe('0.943 SSIM');
    expect(getSplatSsimColor(undefined)).toBe(SPLAT_PSNR_UNAVAILABLE_COLOR);
    expect(getSplatSsimColor(0.4)).toBe(SPLAT_PSNR_RED);
    expect(getSplatSsimColor(0.95)).toBe(SPLAT_PSNR_GREEN);
  });

  it('maps metric frustum colors across the active min-max range', () => {
    const scale = computeSplatMetricColorScale([10, 20, 30, 40]);

    expect(scale).toEqual({ min: 10, max: 40 });
    expect(getSplatMetricScaleColor(undefined, scale)).toBe(SPLAT_PSNR_UNAVAILABLE_COLOR);
    expect(getSplatMetricScaleColor(10, scale)).toBe(SPLAT_PSNR_RED);
    expect(getSplatMetricScaleColor(20, scale)).toBe(SPLAT_PSNR_ORANGE);
    expect(getSplatMetricScaleColor(30, scale)).toBe(SPLAT_PSNR_YELLOW);
    expect(getSplatMetricScaleColor(40, scale)).toBe(SPLAT_PSNR_GREEN);
    expect(getSplatMetricScaleColor(50, scale)).toBe(SPLAT_PSNR_GREEN);
  });

  it('uses full-resolution render dimensions by default', () => {
    expect(getSplatPsnrRenderSize(buildCamera({ width: 1000, height: 500 }))).toEqual({
      width: 1000,
      height: 500,
      scale: 1,
    });
    expect(getSplatPsnrRenderSize(buildCamera({ width: 200, height: 100 }))).toEqual({
      width: 200,
      height: 100,
      scale: 1,
    });
    expect(getSplatPsnrRenderSize(buildCamera({ width: 0, height: 100 }))).toEqual({
      width: 0,
      height: 0,
      scale: 0,
    });
  });

  it('applies an explicit max dimension only when requested', () => {
    expect(getSplatPsnrRenderSize(buildCamera({ width: 1000, height: 500 }), 512)).toEqual({
      width: 512,
      height: 256,
      scale: 0.512,
    });
    expect(getSplatPsnrRenderSize(buildCamera({ width: 1000, height: 500 }), 0)).toEqual({
      width: 0,
      height: 0,
      scale: 0,
    });
  });

  it('builds a viewer-aligned camera that projects COLMAP pixels back to image coordinates', () => {
    const camera = buildCamera({
      width: 800,
      height: 400,
      params: [200, 400, 410, 190],
    });
    const image = buildImage({ cameraId: camera.cameraId });
    const psnrCamera = createColmapMetricThreeCamera(image, camera, camera.width, camera.height);

    expect(psnrCamera.fov).toBeCloseTo(2 * Math.atan(camera.height / (2 * 400)) * 180 / Math.PI);
    expect(psnrCamera.aspect).toBeCloseTo(2);

    const expectPixelClose = (actual: [number, number], expected: [number, number]) => {
      expect(actual[0]).toBeCloseTo(expected[0]);
      expect(actual[1]).toBeCloseTo(expected[1]);
    };
    const projectPixel = (u: number, v: number): [number, number] => {
      const z = 2;
      const point = new THREE.Vector3(
        (u - 410) / 200 * z,
        (v - 190) / 400 * z,
        z
      );
      const ndc = point.project(psnrCamera);
      return [
        (ndc.x + 1) * 0.5 * camera.width,
        (1 - ndc.y) * 0.5 * camera.height,
      ];
    };

    expectPixelClose(projectPixel(410, 190), [410, 190]);
    expectPixelClose(projectPixel(0, 0), [0, 0]);
    expectPixelClose(projectPixel(800, 400), [800, 400]);
  });

  it('keeps transformed splat points aligned with the transformed COLMAP camera', () => {
    const camera = buildCamera({
      width: 800,
      height: 400,
      params: [200, 400, 410, 190],
    });
    const image = buildImage({ cameraId: camera.cameraId });
    const transform = {
      scale: 2,
      rotationX: 0.15,
      rotationY: -0.2,
      rotationZ: 0.35,
      translationX: 3,
      translationY: -2,
      translationZ: 5,
    };
    const sim3d = createSim3dFromEuler(transform);
    const psnrCamera = createColmapMetricThreeCamera(
      image,
      camera,
      camera.width,
      camera.height,
      transform
    );

    const expectPixelClose = (actual: [number, number], expected: [number, number]) => {
      expect(actual[0]).toBeCloseTo(expected[0]);
      expect(actual[1]).toBeCloseTo(expected[1]);
    };
    const projectTransformedPixel = (u: number, v: number): [number, number] => {
      const z = 2;
      const point = new THREE.Vector3(
        (u - 410) / 200 * z,
        (v - 190) / 400 * z,
        z
      );
      point.applyQuaternion(sim3d.rotation)
        .multiplyScalar(sim3d.scale)
        .add(sim3d.translation);
      const ndc = point.project(psnrCamera);
      return [
        (ndc.x + 1) * 0.5 * camera.width,
        (1 - ndc.y) * 0.5 * camera.height,
      ];
    };

    expectPixelClose(projectTransformedPixel(410, 190), [410, 190]);
    expectPixelClose(projectTransformedPixel(0, 0), [0, 0]);
    expectPixelClose(projectTransformedPixel(800, 400), [800, 400]);
  });

  it('requires WebGPU for the GPU PSNR path', async () => {
    await expect(computePsnrFromRgbaWebGpu(
      new Uint8Array([10, 20, 30, 255]),
      new Uint8Array([10, 20, 30, 255])
    )).rejects.toThrow('WebGPU is required for PSNR computation');
  });

  it('invalidates the cached PSNR device after WebGPU device loss', async () => {
    const originalGpu = (navigator as Navigator & { gpu?: unknown }).gpu;
    const firstLost = createDeferredDeviceLoss();
    const secondLost = createDeferredDeviceLoss();
    const deviceLossEvents: GPUDeviceLostInfo[] = [];
    const firstDevice = { lost: firstLost.promise } as unknown as GPUDevice;
    const secondDevice = { lost: secondLost.promise } as unknown as GPUDevice;
    const adapter = {
      requestDevice: vi.fn()
        .mockResolvedValueOnce(firstDevice)
        .mockResolvedValueOnce(secondDevice),
    };
    const gpu = {
      requestAdapter: vi.fn().mockResolvedValue(adapter),
    };

    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: gpu,
    });
    const unsubscribe = subscribeSplatPsnrWebGpuDeviceLoss((info) => {
      deviceLossEvents.push(info);
    });

    try {
      await expect(ensureSplatPsnrWebGpuDevice()).resolves.toBe(firstDevice);
      const firstLossInfo = { message: 'lost', reason: 'destroyed' } as GPUDeviceLostInfo;
      firstLost.resolve(firstLossInfo);
      await Promise.resolve();
      await Promise.resolve();

      await expect(ensureSplatPsnrWebGpuDevice()).resolves.toBe(secondDevice);
      expect(gpu.requestAdapter).toHaveBeenCalledTimes(2);
      expect(adapter.requestDevice).toHaveBeenCalledTimes(2);
      expect(deviceLossEvents).toEqual([firstLossInfo]);
    } finally {
      unsubscribe();
      secondLost.resolve({ message: 'cleanup', reason: 'destroyed' } as GPUDeviceLostInfo);
      Object.defineProperty(navigator, 'gpu', {
        configurable: true,
        value: originalGpu,
      });
      await Promise.resolve();
    }
  });
});

function createDeferredDeviceLoss() {
  let resolve!: (value: GPUDeviceLostInfo) => void;
  const promise = new Promise<GPUDeviceLostInfo>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}
