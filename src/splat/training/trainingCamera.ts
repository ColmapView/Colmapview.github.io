import type { Camera, CameraIntrinsics, Image } from '../../types/colmap';
import { getCameraIntrinsics } from '../../utils/cameraIntrinsics';
import { getCameraModelDescriptor } from '../../utils/cameraModelRegistry';
import {
  COLMAP_PIXEL_CENTER_SHIFT,
  evalBrownConradyForwardAndJacobian,
  isValidBrownConradyJacobian,
  type BrownConradyOut,
} from '../../utils/cameraUndistortion';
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
const _distortOut: BrownConradyOut = { x: 0, y: 0, j11: 1, j12: 0, j22: 1, det: 1, valid: true };

function hasValidDistortion(x: number, y: number, i: CameraIntrinsics): boolean {
  return isValidBrownConradyJacobian(x, y, i.k1, i.k2, i.p1, i.p2, i.k3, i.k4, i.k5, i.k6);
}

/** Fit the pinhole view inside the photo and keep the map bijective. The loss
 * has no invalid-pixel mask, so borders or folded barrel maps train false geometry. */
function inscribedScale(width: number, height: number, i: CameraIntrinsics): number {
  const { fx, fy, cx, cy } = i;
  function inside(u: number, v: number, scale: number) {
    const x = (u - cx) * scale / fx;
    const y = (v - cy) * scale / fy;
    if (!evalBrownConradyForwardAndJacobian(x, y, i.k1, i.k2, i.p1, i.p2, i.k3, i.k4, i.k5, i.k6, _distortOut)) {
      return false;
    }
    const px = _distortOut.x * fx + cx, py = _distortOut.y * fy + cy;
    return px >= 0 && px <= width && py >= 0 && py <= height;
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
    const rayY = (y + COLMAP_PIXEL_CENTER_SHIFT - cy) * invPlanFy;
    for (let x = 0; x < width; x++, offset += 2) {
      // Backward warp: project a pinhole ray INTO the original lens, scalar-only (no allocations).
      const rayX = (x + COLMAP_PIXEL_CENTER_SHIFT - cx) * invPlanFx;
      if (!evalBrownConradyForwardAndJacobian(rayX, rayY, k1, k2, p1, p2, k3, k4, k5, k6, _distortOut)) {
        throw new Error(`Camera distortion maps outside the photograph or folds over itself. ${RECTIFY_HINT}`);
      }
      const u = _distortOut.x * iFx + cx, v = _distortOut.y * iFy + cy;
      if (!(u >= 0 && u <= width && v >= 0 && v <= height)) {
        throw new Error(`Camera distortion maps outside the photograph. ${RECTIFY_HINT}`);
      }
      uv[offset] = u - COLMAP_PIXEL_CENTER_SHIFT;
      uv[offset + 1] = v - COLMAP_PIXEL_CENTER_SHIFT;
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

/**
 * Return true when lens distortion at the target training resolution shifts any
 * corner, edge midpoint, or interior quarter point by at least `maxShiftPx` (or
 * has an invalid Jacobian).
 */
export function cameraNeedsRectification(
  camera: Camera,
  targetWidth: number,
  targetHeight: number,
  maxShiftPx = 0.25,
): boolean {
  const model = getCameraModelDescriptor(camera.modelId);
  if (!model || model.projectionClass !== 'perspective-radial') return false;
  const i = getCameraIntrinsics(camera);
  if (!(i.k1 || i.k2 || i.k3 || i.k4 || i.k5 || i.k6 || i.p1 || i.p2)) return false;
  if (!(camera.width > 0) || !(camera.height > 0) || !(i.fx > 0) || !(i.fy > 0)) return true;
  const sx = targetWidth / camera.width;
  const sy = targetHeight / camera.height;
  const fx = i.fx * sx;
  const fy = i.fy * sy;
  const cx = i.cx * sx;
  const cy = i.cy * sy;
  const w = targetWidth;
  const h = targetHeight;
  const pts: readonly [number, number][] = [
    [0, 0], [w, 0], [0, h], [w, h],
    [0.5 * w, 0], [0.5 * w, h], [0, 0.5 * h], [w, 0.5 * h],
    [0.25 * w, 0.25 * h], [0.75 * w, 0.25 * h], [0.25 * w, 0.75 * h], [0.75 * w, 0.75 * h],
  ];
  for (let p = 0; p < pts.length; p++) {
    const px = pts[p][0];
    const py = pts[p][1];
    const rx = (px - cx) / fx;
    const ry = (py - cy) / fy;
    if (!evalBrownConradyForwardAndJacobian(rx, ry, i.k1, i.k2, i.p1, i.p2, i.k3, i.k4, i.k5, i.k6, _distortOut)) {
      return true;
    }
    const u = _distortOut.x * fx + cx;
    const v = _distortOut.y * fy + cy;
    if (Math.hypot(u - px, v - py) >= maxShiftPx) return true;
  }
  return false;
}

export function planPhoto(
  camera: Camera,
  photo: ImageDimensions,
  maxPixels: number,
  maxImageSize = DEFAULT_TRAINING_SETTINGS.maxImageSize,
  skipRectification = false,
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
  if (!skipRectification && (i.k1 || i.k2 || i.k3 || i.k4 || i.k5 || i.k6 || i.p1 || i.p2)) {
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
