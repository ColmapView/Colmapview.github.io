import type { Camera, CameraIntrinsics, Image } from '../../types/colmap';
import { getCameraIntrinsics } from '../../utils/cameraIntrinsics';
import { getCameraModelDescriptor } from '../../utils/cameraModelRegistry';
import type { ImageDimensions } from '../../utils/imageDimensions';
import { DEFAULT_TRAINING_SETTINGS } from './settings';
import { tryPackCamera } from './trainingPose';

const RECTIFY_HINT = 'Run COLMAP image_undistorter and load its PINHOLE model with the undistorted photos.';

export interface PhotoPlan extends ImageDimensions {
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  sourceXY?: Float32Array;
}

// Evaluate perspective-radial distortion and verify a strictly orientation-preserving
// Jacobian (j11 > 0, j22 > 0, det > 0) without allocating a per-pixel object.
function hasValidDistortion(x: number, y: number, i: CameraIntrinsics): boolean {
  const r2 = x * x + y * y;
  const r4 = r2 * r2;
  const r6 = r4 * r2;
  const num = 1 + i.k1 * r2 + i.k2 * r4 + i.k3 * r6;
  const den = 1 + i.k4 * r2 + i.k5 * r4 + i.k6 * r6;
  if (!Number.isFinite(den) || Math.abs(den) < 1e-12) return false;
  const R = num / den - 1;
  const numP = i.k1 + 2 * i.k2 * r2 + 3 * i.k3 * r4;
  const denP = i.k4 + 2 * i.k5 * r2 + 3 * i.k6 * r4;
  const Rp = (numP * den - num * denP) / (den * den);
  const j11 = 1 + R + 2 * x * x * Rp + 2 * i.p1 * y + 6 * i.p2 * x;
  const j12 = 2 * x * y * Rp + 2 * i.p1 * x + 2 * i.p2 * y;
  const j22 = 1 + R + 2 * y * y * Rp + 6 * i.p1 * y + 2 * i.p2 * x;
  return j11 > 0 && j22 > 0 && j11 * j22 - j12 * j12 > 0;
}

/** Fit the pinhole view inside the photo and keep the map bijective. The loss
 * has no invalid-pixel mask, so borders or folded barrel maps train false geometry. */
function inscribedScale(width: number, height: number, i: CameraIntrinsics): number {
  const { fx, fy, cx, cy } = i;
  function inside(u: number, v: number, scale: number) {
    const x = (u - cx) * scale / fx;
    const y = (v - cy) * scale / fy;
    const r2 = x * x + y * y;
    const r4 = r2 * r2;
    const r6 = r4 * r2;
    const den = 1 + i.k4 * r2 + i.k5 * r4 + i.k6 * r6;
    if (!Number.isFinite(den) || Math.abs(den) < 1e-12) return false;
    const R = (1 + i.k1 * r2 + i.k2 * r4 + i.k3 * r6) / den - 1;
    const dx = x * (1 + R) + 2 * i.p1 * x * y + i.p2 * (r2 + 2 * x * x);
    const dy = y * (1 + R) + i.p1 * (r2 + 2 * y * y) + 2 * i.p2 * x * y;
    const px = dx * fx + cx, py = dy * fy + cy;
    return px >= 0 && px <= width && py >= 0 && py <= height && hasValidDistortion(x, y, i);
  }
  const interiorX = Math.min(width, 16);
  const interiorY = Math.min(height, 16);
  function fits(scale: number) {
    for (let u = 0; u <= width; u++) if (!inside(u, 0, scale) || !inside(u, height, scale)) return false;
    for (let v = 1; v < height; v++) if (!inside(0, v, scale) || !inside(width, v, scale)) return false;
    // Check an interior 2D grid so mustache/barrel folding inside the perimeter triggers bisection.
    for (let gy = 1; gy < interiorY; gy++) {
      const v = (gy * height) / interiorY;
      for (let gx = 1; gx < interiorX; gx++) {
        const u = (gx * width) / interiorX;
        const x = (u - cx) * scale / fx;
        const y = (v - cy) * scale / fy;
        if (!hasValidDistortion(x, y, i)) return false;
      }
    }
    return true;
  }
  if (fits(1)) return 1;
  let low = 0, high = 1;
  for (let step = 0; step < 16; step++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  if (!low) throw new Error(`Camera distortion leaves no valid pinhole crop. ${RECTIFY_HINT}`);
  return low;
}

function rectificationMap(plan: PhotoPlan, i: CameraIntrinsics): Float32Array {
  const { width, height, cx, cy } = plan;
  const invPlanFx = 1 / plan.fx;
  const invPlanFy = 1 / plan.fy;
  const { k1, k2, k3, k4, k5, k6, p1, p2, fx: iFx, fy: iFy } = i;
  const uv = new Float32Array(width * height * 2);
  let offset = 0;
  for (let y = 0; y < height; y++) {
    const rayY = (y + 0.5 - cy) * invPlanFy;
    const ry2 = rayY * rayY;
    for (let x = 0; x < width; x++, offset += 2) {
      // Backward warp: project a pinhole ray INTO the original lens, scalar-only (no allocations).
      const rayX = (x + 0.5 - cx) * invPlanFx;
      const r2 = rayX * rayX + ry2;
      const r4 = r2 * r2;
      const r6 = r4 * r2;
      const den = 1 + k4 * r2 + k5 * r4 + k6 * r6;
      if (!Number.isFinite(den) || Math.abs(den) < 1e-12) {
        throw new Error(`Camera distortion maps outside the photograph. ${RECTIFY_HINT}`);
      }
      const scale = (1 + k1 * r2 + k2 * r4 + k3 * r6) / den;
      const dx = rayX * scale + 2 * p1 * rayX * rayY + p2 * (r2 + 2 * rayX * rayX);
      const dy = rayY * scale + p1 * (r2 + 2 * ry2) + 2 * p2 * rayX * rayY;
      const u = dx * iFx + cx, v = dy * iFy + cy;
      if (!(u >= 0 && u <= width && v >= 0 && v <= height)) {
        throw new Error(`Camera distortion maps outside the photograph. ${RECTIFY_HINT}`);
      }
      uv[offset] = u - 0.5;
      uv[offset + 1] = v - 0.5;
      // Reject folded lenses, even if their perimeter landed back inside the photo.
      if (x && y) {
        const left = offset - 2, above = offset - 2 * width;
        const jdx = uv[offset] - uv[left], jdy = uv[offset + 1] - uv[above + 1];
        if (jdx <= 0 || jdy <= 0 || jdx * jdy <= (uv[offset] - uv[above]) * (uv[offset + 1] - uv[left + 1])) {
          throw new Error(`Camera distortion folds over itself. ${RECTIFY_HINT}`);
        }
      }
    }
  }
  return uv;
}

export function computeTrainingTargetSize(
  photo: ImageDimensions,
  maxPixels: number,
  maxImageSize = DEFAULT_TRAINING_SETTINGS.maxImageSize,
): ImageDimensions {
  const longSide = Math.max(photo.width, photo.height);
  let scale = Math.min(1, maxImageSize / longSide, Math.sqrt(maxPixels / (photo.width * photo.height)));
  if (longSide > maxImageSize) {
    // Match images_2, images_4, ... when possible, but don't halve a photo
    // just over the limit. Keep at least 80% of the available linear resolution.
    const pyramidScale = 2 ** Math.floor(Math.log2(scale));
    if (pyramidScale >= 0.8 * scale) scale = pyramidScale;
  }
  let width = Math.round(photo.width * scale), height = Math.round(photo.height * scale);
  if (width * height > maxPixels) {
    width = Math.floor(photo.width * scale);
    height = Math.floor(photo.height * scale);
  }
  if (width < 2 || height < 2) throw new Error('Photo is too small to train. Supply higher-resolution photos.');
  return { width, height };
}

export function planPhoto(
  camera: Camera, photo: ImageDimensions, maxPixels: number, maxImageSize = DEFAULT_TRAINING_SETTINGS.maxImageSize,
): PhotoPlan {
  const model = getCameraModelDescriptor(camera.modelId);
  if (!model || (model.projectionClass !== 'none' && model.projectionClass !== 'perspective-radial')) {
    throw new Error(`Training does not support ${model?.colmapName ?? `camera model ${camera.modelId}`}. ${RECTIFY_HINT}`);
  }
  const i = getCameraIntrinsics(camera);
  if (!Number.isSafeInteger(camera.width) || !Number.isSafeInteger(camera.height) || camera.width <= 0 || camera.height <= 0
    || camera.params.length !== model.paramNames.length || !camera.params.every(Number.isFinite) || i.fx <= 0 || i.fy <= 0) {
    throw new Error(`Invalid ${model.colmapName} calibration for camera ${camera.cameraId}. Check cameras.bin or cameras.txt.`);
  }
  // Native datasets often contain images_2 / images_4. Allow one pixel of
  // rounding on the short side, not a crop, aspect change or quarter turn.
  const difference = Math.abs(photo.width * camera.height - photo.height * camera.width);
  if (difference > Math.max(camera.width, camera.height)) {
    throw new Error(`Photo ${photo.width}×${photo.height} does not match camera ${camera.cameraId} (${camera.width}×${camera.height}). Use the uncropped, correctly oriented photos.`);
  }
  const { width, height } = computeTrainingTargetSize(photo, maxPixels, maxImageSize);
  // Pixel centers are half-integers in both COLMAP and the rasterizer. Scale
  // once from the calibrated dimensions, including after integer rounding.
  const sx = width / camera.width, sy = height / camera.height;
  i.fx *= sx; i.fy *= sy; i.cx *= sx; i.cy *= sy;
  const plan: PhotoPlan = { width, height, fx: i.fx, fy: i.fy, cx: i.cx, cy: i.cy };
  if (i.k1 || i.k2 || i.k3 || i.k4 || i.k5 || i.k6 || i.p1 || i.p2) {
    const crop = inscribedScale(width, height, i);
    plan.fx /= crop;
    plan.fy /= crop;
    plan.sourceXY = rectificationMap(plan, i);
  }
  return plan;
}

export function packCamera(image: Pick<Image, 'qvec' | 'tvec'>, plan: PhotoPlan): Float32Array<ArrayBuffer> {
  const camera = tryPackCamera(image, plan);
  if (!camera) throw new Error('Invalid camera pose or intrinsics. Check the registered image and its camera.');
  return camera;
}

/** Input is already composited on black by the opaque sRGB decoder canvas. */
export function rectifyPhoto(plan: PhotoPlan, pixels: Uint8ClampedArray<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const { sourceXY, width, height } = plan;
  if (!sourceXY) return new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
  const out = new Uint8Array(pixels.length);
  const stride = width * 4;
  const maxU = width - 1;
  const maxV = height - 1;
  const maxX = width - 2;
  const maxY = height - 2;
  const outLen = out.length;
  for (let k = 0, t = 0; k < outLen; k += 4, t += 2) {
    let u = sourceXY[t];
    if (u < 0) u = 0; else if (u > maxU) u = maxU;
    let v = sourceXY[t + 1];
    if (v < 0) v = 0; else if (v > maxV) v = maxV;
    let x = u | 0;
    if (x > maxX) x = maxX;
    let y = v | 0;
    if (y > maxY) y = maxY;
    const dx = u - x;
    const dy = v - y;
    const top = y * stride + (x << 2);
    const bottom = top + stride;

    const r00 = pixels[top], g00 = pixels[top + 1], b00 = pixels[top + 2];
    const r01 = pixels[top + 4], g01 = pixels[top + 5], b01 = pixels[top + 6];
    const r10 = pixels[bottom], g10 = pixels[bottom + 1], b10 = pixels[bottom + 2];
    const r11 = pixels[bottom + 4], g11 = pixels[bottom + 5], b11 = pixels[bottom + 6];

    const ra = r00 + dx * (r01 - r00);
    const rb = r10 + dx * (r11 - r10);
    out[k] = ra + dy * (rb - ra) + 0.5;

    const ga = g00 + dx * (g01 - g00);
    const gb = g10 + dx * (g11 - g10);
    out[k + 1] = ga + dy * (gb - ga) + 0.5;

    const ba = b00 + dx * (b01 - b00);
    const bb = b10 + dx * (b11 - b10);
    out[k + 2] = ba + dy * (bb - ba) + 0.5;

    out[k + 3] = 255;
  }
  return out;
}
