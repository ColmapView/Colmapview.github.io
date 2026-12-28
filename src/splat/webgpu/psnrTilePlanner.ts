import type { Camera } from '../../types/colmap';
import { CameraModelId } from '../../types/colmap';
import { cameraModelSupportsSplatMetric } from '../core/splatMetricCapability';
import {
  PSNR_METRIC_IMAGE_MISMATCH_MARKER,
  PsnrMetricImageDimensionMismatchError,
} from './psnrMetricImageError';
import { requirePositiveInteger as requirePositiveInt } from '../core/webGpuConstants';

export const SSIM_APRON_RADIUS = 5;

export interface WebGpuPsnrTile {
  originX: number;
  originY: number;
  width: number;
  height: number;
  evalOffsetX: number;
  evalOffsetY: number;
  evalWidth: number;
  evalHeight: number;
}

export function requirePositiveInteger(value: number, name: string): number {
  return requirePositiveInt(value, name, 'WebGPU splat PSNR');
}

function getCameraModelName(modelId: Camera['modelId']): string {
  for (const [name, value] of Object.entries(CameraModelId)) {
    if (value === modelId) return name;
  }
  return String(modelId);
}

export function assertPinholeCamera(camera: Camera): void {
  // Defensive backstop only: the UI gate and image selection already exclude non-capable
  // cameras, so this should be unreachable in normal flow. It shares the same capability
  // predicate so it cannot drift from what the UI offered.
  if (cameraModelSupportsSplatMetric(camera.modelId)) {
    return;
  }

  throw new Error(
    `WebGPU PSNR currently requires an undistorted pinhole ground-truth image for camera model ${getCameraModelName(camera.modelId)}`
  );
}

export function assertMetricRenderSizeMatchesCamera({
  camera,
  width,
  height,
  imageName,
}: {
  camera: Camera;
  width: number;
  height: number;
  imageName: string;
}): void {
  if (width === camera.width && height === camera.height) {
    return;
  }

  throw new Error(
    `WebGPU PSNR requires full-resolution metric rendering for ${imageName}: requested ${width}x${height}, camera is ${camera.width}x${camera.height}`
  );
}

export function assertMetricBitmapSizeMatchesCamera({
  camera,
  sourceWidth,
  sourceHeight,
  imageName,
}: {
  camera: Camera;
  sourceWidth: number;
  sourceHeight: number;
  imageName: string;
}): void {
  if (sourceWidth === camera.width && sourceHeight === camera.height) {
    return;
  }

  throw new PsnrMetricImageDimensionMismatchError(
    `WebGPU PSNR requires an ${PSNR_METRIC_IMAGE_MISMATCH_MARKER} for ${imageName}: decoded ${sourceWidth}x${sourceHeight}, camera is ${camera.width}x${camera.height}. Load the image set that belongs to the sparse model.`
  );
}

export function assertMetricMaskBitmapSizeMatchesCamera({
  camera,
  sourceWidth,
  sourceHeight,
  imageName,
}: {
  camera: Camera;
  sourceWidth: number;
  sourceHeight: number;
  imageName: string;
}): void {
  if (sourceWidth === camera.width && sourceHeight === camera.height) {
    return;
  }

  throw new Error(
    `WebGPU PSNR requires a mask matching the PINHOLE camera for ${imageName}: decoded ${sourceWidth}x${sourceHeight}, camera is ${camera.width}x${camera.height}.`
  );
}

export function getMaxTextureDimension2D(device: GPUDevice): number {
  const maxTextureDimension2D = device.limits?.maxTextureDimension2D;
  if (typeof maxTextureDimension2D === 'number' && Number.isInteger(maxTextureDimension2D) && maxTextureDimension2D > 0) {
    return maxTextureDimension2D;
  }
  return Number.MAX_SAFE_INTEGER;
}

export function fitsSingleTexture(
  maxTextureDimension2D: number,
  targetWidth: number,
  targetHeight: number,
  sourceWidth: number,
  sourceHeight: number
): boolean {
  return targetWidth <= maxTextureDimension2D
    && targetHeight <= maxTextureDimension2D
    && sourceWidth <= maxTextureDimension2D
    && sourceHeight <= maxTextureDimension2D;
}

export function assertTiledOverflowSupported({
  maxTextureDimension2D,
  sourceWidth,
  sourceHeight,
  targetWidth,
  targetHeight,
}: {
  maxTextureDimension2D: number;
  sourceWidth: number;
  sourceHeight: number;
  targetWidth: number;
  targetHeight: number;
}): void {
  if (sourceWidth !== targetWidth || sourceHeight !== targetHeight) {
    throw new Error(
      `WebGPU PSNR texture-limit tiling currently requires decoded source size ${sourceWidth}x${sourceHeight} to match target size ${targetWidth}x${targetHeight}`
    );
  }
  if (!Number.isInteger(maxTextureDimension2D) || maxTextureDimension2D <= 0) {
    throw new Error('WebGPU PSNR texture-limit tiling requires a positive maxTextureDimension2D');
  }
}

export function createAxisTiles(fullSize: number, maxDim: number): Array<{
  origin: number;
  size: number;
  evalOffset: number;
  evalSize: number;
}> {
  const minDim = 2 * SSIM_APRON_RADIUS + 1;
  if (maxDim < minDim) {
    throw new Error(`WebGPU PSNR texture-limit tiling requires maxTextureDimension2D >= ${minDim}, got ${maxDim}`);
  }
  const apron = SSIM_APRON_RADIUS;
  const slices: Array<{ origin: number; size: number; evalOffset: number; evalSize: number }> = [];
  for (let evalStart = 0; evalStart < fullSize; ) {
    const leadApron = Math.min(apron, evalStart);
    const maxEvalForEdge = maxDim - leadApron;
    const remaining = fullSize - evalStart;
    const evalSize = remaining <= maxEvalForEdge
      ? remaining
      : Math.max(1, maxEvalForEdge - apron);
    const trailApron = Math.min(apron, fullSize - (evalStart + evalSize));
    slices.push({
      origin: evalStart - leadApron,
      size: leadApron + evalSize + trailApron,
      evalOffset: leadApron,
      evalSize,
    });
    evalStart += evalSize;
  }
  return slices;
}

export function createPsnrTiles(width: number, height: number, maxTextureDimension2D: number): WebGpuPsnrTile[] {
  const tiles: WebGpuPsnrTile[] = [];
  const maxDim = requirePositiveInteger(maxTextureDimension2D, 'tile size');
  const ySlices = createAxisTiles(height, maxDim);
  const xSlices = createAxisTiles(width, maxDim);
  for (const y of ySlices) {
    for (const x of xSlices) {
      tiles.push({
        originX: x.origin,
        originY: y.origin,
        width: x.size,
        height: y.size,
        evalOffsetX: x.evalOffset,
        evalOffsetY: y.evalOffset,
        evalWidth: x.evalSize,
        evalHeight: y.evalSize,
      });
    }
  }
  return tiles;
}
