import type { Camera, CameraIntrinsics, Image } from '../../types/colmap';
import { getCameraIntrinsics } from '../../utils/cameraIntrinsics';
import { getCameraModelDescriptor } from '../../utils/cameraModelRegistry';
import { DISTORTION_STRATEGIES } from '../../utils/cameraUndistortion';
import type { ImageDimensions } from '../../utils/imageDimensions';
import { DEFAULT_TRAINING_SETTINGS } from './settings';
import { tryPackCamera } from './trainingPose';

const radial = DISTORTION_STRATEGIES['perspective-radial'];
const RECTIFY_HINT = 'Run COLMAP image_undistorter and load its PINHOLE model with the undistorted photos.';

export interface PhotoPlan extends ImageDimensions {
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  sourceXY?: Float32Array;
}

/** Fit the pinhole view inside the photo. The loss has no invalid-pixel mask,
 * so a black border or stretching the edge texels would train false geometry. */
function inscribedScale(width: number, height: number, i: CameraIntrinsics): number {
  const { fx, fy, cx, cy } = i;
  function inside(u: number, v: number, scale: number) {
    const d = radial.forward({ x: (u - cx) * scale / fx, y: (v - cy) * scale / fy }, i);
    const x = d.x * fx + cx, y = d.y * fy + cy;
    return x >= 0 && x <= width && y >= 0 && y <= height;
  }
  function fits(scale: number) {
    for (let u = 0; u <= width; u++) if (!inside(u, 0, scale) || !inside(u, height, scale)) return false;
    for (let v = 1; v < height; v++) if (!inside(0, v, scale) || !inside(width, v, scale)) return false;
    return true;
  }
  if (fits(1)) return 1;
  let low = 0, high = 1;
  for (let step = 0; step < 12; step++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  if (!low) throw new Error(`Camera distortion leaves no valid pinhole crop. ${RECTIFY_HINT}`);
  return low;
}

function rectificationMap(plan: PhotoPlan, i: CameraIntrinsics): Float32Array {
  const { width, height, cx, cy } = plan;
  const uv = new Float32Array(width * height * 2);
  let offset = 0;
  for (let y = 0; y < height; y++) {
    const rayY = (y + 0.5 - cy) / plan.fy;
    for (let x = 0; x < width; x++, offset += 2) {
      // Backward warp: project a pinhole ray INTO the original lens, not the inverse.
      const d = radial.forward({ x: (x + 0.5 - cx) / plan.fx, y: rayY }, i);
      const u = d.x * i.fx + cx, v = d.y * i.fy + cy;
      if (!(u >= 0 && u <= width && v >= 0 && v <= height)) {
        throw new Error(`Camera distortion maps outside the photograph. ${RECTIFY_HINT}`);
      }
      uv[offset] = u - 0.5;
      uv[offset + 1] = v - 0.5;
      // Reject folded lenses, even if their perimeter landed back inside the photo.
      if (x && y) {
        const left = offset - 2, above = offset - 2 * width;
        const dx = uv[offset] - uv[left], dy = uv[offset + 1] - uv[above + 1];
        if (dx <= 0 || dy <= 0 || dx * dy <= (uv[offset] - uv[above]) * (uv[offset + 1] - uv[left + 1])) {
          throw new Error(`Camera distortion folds over itself. ${RECTIFY_HINT}`);
        }
      }
    }
  }
  return uv;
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
  for (let k = 0, t = 0; k < out.length; k += 4, t += 2) {
    const u = Math.min(width - 1, Math.max(0, sourceXY[t]));
    const v = Math.min(height - 1, Math.max(0, sourceXY[t + 1]));
    const x = Math.min(width - 2, Math.floor(u)), y = Math.min(height - 2, Math.floor(v));
    const dx = u - x, dy = v - y;
    let top = y * stride + x * 4;
    for (let c = 0; c < 3; c++, top++) {
      const bottom = top + stride;
      const a = pixels[top] + dx * (pixels[top + 4] - pixels[top]);
      const b = pixels[bottom] + dx * (pixels[bottom + 4] - pixels[bottom]);
      out[k + c] = a + dy * (b - a) + 0.5;
    }
    out[k + 3] = 255;
  }
  return out;
}
