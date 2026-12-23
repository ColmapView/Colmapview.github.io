import { CameraModelId } from '../../types/colmap';
import {
  CAMERA_PARAM_STRIDE,
  DEPTH_EPSILON,
  KEYSTONE_CAMERA_MODEL,
  type KeystoneCameraModelKind,
  type KeystoneSceneState,
} from './types';

export interface CameraModelSpec {
  readonly kind: KeystoneCameraModelKind;
  readonly numFocal: 1 | 2;
  readonly numExtra: 0 | 1 | 2 | 4;
  readonly numParams: number;
}

export const CAMERA_MODEL_SPECS: readonly CameraModelSpec[] = [
  { kind: KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE, numFocal: 1, numExtra: 0, numParams: 3 },
  { kind: KEYSTONE_CAMERA_MODEL.PINHOLE, numFocal: 2, numExtra: 0, numParams: 4 },
  { kind: KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, numFocal: 1, numExtra: 1, numParams: 4 },
  { kind: KEYSTONE_CAMERA_MODEL.RADIAL, numFocal: 1, numExtra: 2, numParams: 5 },
  { kind: KEYSTONE_CAMERA_MODEL.OPENCV, numFocal: 2, numExtra: 4, numParams: 8 },
];

export function colmapModelToKeystone(modelId: CameraModelId): KeystoneCameraModelKind {
  switch (modelId) {
    case CameraModelId.SIMPLE_PINHOLE:
      return KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE;
    case CameraModelId.PINHOLE:
      return KEYSTONE_CAMERA_MODEL.PINHOLE;
    case CameraModelId.SIMPLE_RADIAL:
      return KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL;
    case CameraModelId.RADIAL:
      return KEYSTONE_CAMERA_MODEL.RADIAL;
    case CameraModelId.OPENCV:
      return KEYSTONE_CAMERA_MODEL.OPENCV;
    case CameraModelId.FULL_OPENCV:
      return KEYSTONE_CAMERA_MODEL.OPENCV;
    default:
      return KEYSTONE_CAMERA_MODEL.PINHOLE;
  }
}

/**
 * Extract normalized `[fx, fy, cx, cy, k1, k2, p1, p2]` from COLMAP params into `out`.
 */
export function packColmapParams(
  modelId: CameraModelId,
  params: readonly number[],
  width: number,
  height: number,
  out: Float64Array,
  offset: number,
): KeystoneCameraModelKind {
  const kind = colmapModelToKeystone(modelId);
  out.fill(0, offset, offset + CAMERA_PARAM_STRIDE);

  switch (kind) {
    case KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE: {
      out[offset] = params[0] ?? Math.max(width, height);
      out[offset + 1] = params[1] ?? width * 0.5;
      out[offset + 2] = params[2] ?? height * 0.5;
      break;
    }
    case KEYSTONE_CAMERA_MODEL.PINHOLE: {
      out[offset] = params[0] ?? Math.max(width, height);
      out[offset + 1] = params[1] ?? out[offset];
      out[offset + 2] = params[2] ?? width * 0.5;
      out[offset + 3] = params[3] ?? height * 0.5;
      break;
    }
    case KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL: {
      out[offset] = params[0] ?? Math.max(width, height);
      out[offset + 1] = params[1] ?? width * 0.5;
      out[offset + 2] = params[2] ?? height * 0.5;
      out[offset + 3] = params[3] ?? 0;
      break;
    }
    case KEYSTONE_CAMERA_MODEL.RADIAL: {
      out[offset] = params[0] ?? Math.max(width, height);
      out[offset + 1] = params[1] ?? width * 0.5;
      out[offset + 2] = params[2] ?? height * 0.5;
      out[offset + 3] = params[3] ?? 0;
      out[offset + 4] = params[4] ?? 0;
      break;
    }
    case KEYSTONE_CAMERA_MODEL.OPENCV: {
      out[offset] = params[0] ?? Math.max(width, height);
      out[offset + 1] = params[1] ?? out[offset];
      out[offset + 2] = params[2] ?? width * 0.5;
      out[offset + 3] = params[3] ?? height * 0.5;
      out[offset + 4] = params[4] ?? 0;
      out[offset + 5] = params[5] ?? 0;
      out[offset + 6] = params[6] ?? 0;
      out[offset + 7] = params[7] ?? 0;
      break;
    }
  }
  return kind;
}

export function getCameraFxFyCxCy(
  params: Float64Array,
  camIdx: number,
  kind: number,
): [number, number, number, number] {
  const o = camIdx * CAMERA_PARAM_STRIDE;
  if (kind === KEYSTONE_CAMERA_MODEL.PINHOLE || kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
    return [params[o], params[o + 1], params[o + 2], params[o + 3]];
  }
  const f = params[o];
  return [f, f, params[o + 1], params[o + 2]];
}

/**
 * Return the parameter indices (0..numParams-1) that are free during BA / pose refinement.
 */
export function freeParamIndices(
  kind: number,
  refineFocal: boolean,
  refinePrincipal: boolean,
  refineExtra: boolean,
): number[] {
  const spec = CAMERA_MODEL_SPECS[kind];
  const out: number[] = [];
  if (refineFocal) {
    for (let i = 0; i < spec.numFocal; i++) out.push(i);
  }
  if (refinePrincipal) {
    out.push(spec.numFocal, spec.numFocal + 1);
  }
  if (refineExtra) {
    for (let i = 0; i < spec.numExtra; i++) out.push(spec.numFocal + 2 + i);
  }
  return out;
}

/**
 * Project a camera-frame 3D point `(xc, yc, zc)` to distorted pixel `(u, v)`.
 * Writes result into `out[outOffset]` and `out[outOffset + 1]`.
 * Returns `false` if behind the camera or non-finite.
 */
export function projectCamPoint(
  params: Float64Array,
  camIdx: number,
  kind: number,
  xc: number,
  yc: number,
  zc: number,
  out: Float64Array,
  outOffset: number,
): boolean {
  if (!(zc > DEPTH_EPSILON)) return false;
  const invZ = 1.0 / zc;
  const a = xc * invZ;
  const b = yc * invZ;
  const o = camIdx * CAMERA_PARAM_STRIDE;

  let mx = a;
  let my = b;
  let fx: number;
  let fy: number;
  let cx: number;
  let cy: number;

  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE) {
    fx = params[o];
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
  } else if (kind === KEYSTONE_CAMERA_MODEL.PINHOLE) {
    fx = params[o];
    fy = params[o + 1];
    cx = params[o + 2];
    cy = params[o + 3];
  } else if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    fx = params[o];
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
    const k1 = params[o + 3];
    const r2 = a * a + b * b;
    const radial = 1.0 + k1 * r2;
    mx = a * radial;
    my = b * radial;
  } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
    fx = params[o];
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
    const k1 = params[o + 3];
    const k2 = params[o + 4];
    const r2 = a * a + b * b;
    const radial = 1.0 + (k1 + k2 * r2) * r2;
    mx = a * radial;
    my = b * radial;
  } else {
    // OPENCV
    fx = params[o];
    fy = params[o + 1];
    cx = params[o + 2];
    cy = params[o + 3];
    const k1 = params[o + 4];
    const k2 = params[o + 5];
    const p1 = params[o + 6];
    const p2 = params[o + 7];
    const r2 = a * a + b * b;
    const radial = 1.0 + (k1 + k2 * r2) * r2;
    const ab2 = 2.0 * a * b;
    mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    my = b * radial + p2 * ab2 + p1 * (r2 + 2.0 * b * b);
  }

  const u = fx * mx + cx;
  const v = fy * my + cy;
  if (!Number.isFinite(u) || !Number.isFinite(v)) return false;
  out[outOffset] = u;
  out[outOffset + 1] = v;
  return true;
}

/**
 * Project `(xc, yc, zc)` and write analytic Jacobians:
 * - `dPoint`: 2×3 row-major `[du/dxc, du/dyc, du/dzc, dv/dxc, dv/dyc, dv/dzc]`
 * - `dParams`: 2×8 row-major (columns indexed by model parameter order 0..numParams-1)
 */
export function projectCamPointWithJacobian(
  params: Float64Array,
  camIdx: number,
  kind: number,
  xc: number,
  yc: number,
  zc: number,
  outUV: Float64Array,
  dPoint: Float64Array,
  dParams: Float64Array,
): boolean {
  if (!(zc > DEPTH_EPSILON)) return false;
  const invZ = 1.0 / zc;
  const a = xc * invZ;
  const b = yc * invZ;
  const o = camIdx * CAMERA_PARAM_STRIDE;

  let mx = a;
  let my = b;
  let j00 = 1.0;
  let j01 = 0.0;
  let j10 = 0.0;
  let j11 = 1.0;

  let fx: number;
  let fy: number;
  let cx: number;
  let cy: number;

  dParams.fill(0);

  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE) {
    fx = params[o];
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
    dParams[0] = mx;
    dParams[1] = 1.0;
    dParams[8] = my;
    dParams[10] = 1.0;
  } else if (kind === KEYSTONE_CAMERA_MODEL.PINHOLE) {
    fx = params[o];
    fy = params[o + 1];
    cx = params[o + 2];
    cy = params[o + 3];
    dParams[0] = mx;
    dParams[2] = 1.0;
    dParams[9] = my;
    dParams[11] = 1.0;
  } else if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    fx = params[o];
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
    const k1 = params[o + 3];
    const r2 = a * a + b * b;
    const radial = 1.0 + k1 * r2;
    const dRad = 2.0 * k1;
    mx = a * radial;
    my = b * radial;
    j00 = radial + dRad * a * a;
    j11 = radial + dRad * b * b;
    j01 = dRad * a * b;
    j10 = j01;
    dParams[0] = mx;
    dParams[1] = 1.0;
    dParams[3] = fx * a * r2;
    dParams[8] = my;
    dParams[10] = 1.0;
    dParams[11] = fy * b * r2;
  } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
    fx = params[o];
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
    const k1 = params[o + 3];
    const k2 = params[o + 4];
    const r2 = a * a + b * b;
    const r4 = r2 * r2;
    const radial = 1.0 + k1 * r2 + k2 * r4;
    const dRad = 2.0 * (k1 + 2.0 * k2 * r2);
    mx = a * radial;
    my = b * radial;
    j00 = radial + dRad * a * a;
    j11 = radial + dRad * b * b;
    j01 = dRad * a * b;
    j10 = j01;
    dParams[0] = mx;
    dParams[1] = 1.0;
    dParams[3] = fx * a * r2;
    dParams[4] = fx * a * r4;
    dParams[8] = my;
    dParams[10] = 1.0;
    dParams[11] = fy * b * r2;
    dParams[12] = fy * b * r4;
  } else {
    // OPENCV
    fx = params[o];
    fy = params[o + 1];
    cx = params[o + 2];
    cy = params[o + 3];
    const k1 = params[o + 4];
    const k2 = params[o + 5];
    const p1 = params[o + 6];
    const p2 = params[o + 7];
    const r2 = a * a + b * b;
    const r4 = r2 * r2;
    const radial = 1.0 + k1 * r2 + k2 * r4;
    const dRad = 2.0 * (k1 + 2.0 * k2 * r2);
    const ab2 = 2.0 * a * b;
    mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    my = b * radial + p2 * ab2 + p1 * (r2 + 2.0 * b * b);
    j00 = radial + dRad * a * a + 2.0 * p1 * b + 6.0 * p2 * a;
    j11 = radial + dRad * b * b + 2.0 * p2 * a + 6.0 * p1 * b;
    j01 = dRad * a * b + 2.0 * p1 * a + 2.0 * p2 * b;
    j10 = j01;
    dParams[0] = mx;
    dParams[2] = 1.0;
    dParams[4] = fx * a * r2;
    dParams[5] = fx * a * r4;
    dParams[6] = fx * ab2;
    dParams[7] = fx * (r2 + 2.0 * a * a);
    dParams[9] = my;
    dParams[11] = 1.0;
    dParams[12] = fy * b * r2;
    dParams[13] = fy * b * r4;
    dParams[14] = fy * (r2 + 2.0 * b * b);
    dParams[15] = fy * ab2;
  }

  const u = fx * mx + cx;
  const v = fy * my + cy;
  if (!Number.isFinite(u) || !Number.isFinite(v)) return false;
  outUV[0] = u;
  outUV[1] = v;

  // Chain rule with d(a,b)/d(xc,yc,zc) = [[invZ, 0, -a*invZ], [0, invZ, -b*invZ]]
  const fxJ00 = fx * j00;
  const fxJ01 = fx * j01;
  const fyJ10 = fy * j10;
  const fyJ11 = fy * j11;
  dPoint[0] = fxJ00 * invZ;
  dPoint[1] = fxJ01 * invZ;
  dPoint[2] = -(fxJ00 * a + fxJ01 * b) * invZ;
  dPoint[3] = fyJ10 * invZ;
  dPoint[4] = fyJ11 * invZ;
  dPoint[5] = -(fyJ10 * a + fyJ11 * b) * invZ;
  return true;
}

/**
 * Iteratively undistort a distorted normalized coordinate `(xd, yd)` into `(xu, yu)`
 * using 2D Newton-Raphson (up to 15 iterations, tolerance 1e-10).
 */
export function undistortNormalized(
  params: Float64Array,
  camIdx: number,
  kind: number,
  xd: number,
  yd: number,
  out: Float64Array,
  outOffset: number,
): void {
  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE || kind === KEYSTONE_CAMERA_MODEL.PINHOLE) {
    out[outOffset] = xd;
    out[outOffset + 1] = yd;
    return;
  }
  const o = camIdx * CAMERA_PARAM_STRIDE;
  let k1 = 0;
  let k2 = 0;
  let p1 = 0;
  let p2 = 0;
  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    k1 = params[o + 3];
  } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
    k1 = params[o + 3];
    k2 = params[o + 4];
  } else {
    k1 = params[o + 4];
    k2 = params[o + 5];
    p1 = params[o + 6];
    p2 = params[o + 7];
  }
  if (k1 === 0 && k2 === 0 && p1 === 0 && p2 === 0) {
    out[outOffset] = xd;
    out[outOffset + 1] = yd;
    return;
  }

  let a = xd;
  let b = yd;
  for (let iter = 0; iter < 15; iter++) {
    const r2 = a * a + b * b;
    const r4 = r2 * r2;
    const radial = 1.0 + k1 * r2 + k2 * r4;
    const ab2 = 2.0 * a * b;
    const mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    const my = b * radial + p2 * ab2 + p1 * (r2 + 2.0 * b * b);
    const ex = mx - xd;
    const ey = my - yd;
    if (ex * ex + ey * ey < 1e-20) break;

    const dRad = 2.0 * (k1 + 2.0 * k2 * r2);
    const j00 = radial + dRad * a * a + 2.0 * p1 * b + 6.0 * p2 * a;
    const j11 = radial + dRad * b * b + 2.0 * p2 * a + 6.0 * p1 * b;
    const j01 = dRad * a * b + 2.0 * p1 * a + 2.0 * p2 * b;
    const det = j00 * j11 - j01 * j01;
    if (!(Math.abs(det) > 1e-12)) break;
    const invDet = 1.0 / det;
    const da = (j11 * ex - j01 * ey) * invDet;
    const db = (-j01 * ex + j00 * ey) * invDet;
    a -= da;
    b -= db;
    if (!Number.isFinite(a) || !Number.isFinite(b) || a * a + b * b > 100.0) {
      a = xd;
      b = yd;
      break;
    }
  }
  out[outOffset] = a;
  out[outOffset + 1] = b;
}

/**
 * Recompute cached unit camera-frame viewing rays for all matched keypoints of
 * registered images when intrinsics change. Loops outer over images and hoists
 * camera intrinsics / distortion coefficients out of the inner keypoint loop.
 */
export function ensureViewingRays(state: KeystoneSceneState): void {
  if (!state.raysDirty) return;
  const {
    numImages,
    registered,
    imageOffset,
    imageCamera,
    cameraModel,
    cameraParams,
    corrPtr,
    xy,
    rays,
  } = state;

  for (let img = 0; img < numImages; img++) {
    if (!registered[img]) continue;
    const startKp = imageOffset[img];
    const endKp = imageOffset[img + 1];
    if (startKp === endKp) continue;

    const cam = imageCamera[img];
    const kind = cameraModel[cam];
    const o = cam * CAMERA_PARAM_STRIDE;

    let fx: number;
    let fy: number;
    let cx: number;
    let cy: number;
    let k1 = 0;
    let k2 = 0;
    let p1 = 0;
    let p2 = 0;

    if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE) {
      fx = cameraParams[o];
      fy = fx;
      cx = cameraParams[o + 1];
      cy = cameraParams[o + 2];
    } else if (kind === KEYSTONE_CAMERA_MODEL.PINHOLE) {
      fx = cameraParams[o];
      fy = cameraParams[o + 1];
      cx = cameraParams[o + 2];
      cy = cameraParams[o + 3];
    } else if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
      fx = cameraParams[o];
      fy = fx;
      cx = cameraParams[o + 1];
      cy = cameraParams[o + 2];
      k1 = cameraParams[o + 3];
    } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
      fx = cameraParams[o];
      fy = fx;
      cx = cameraParams[o + 1];
      cy = cameraParams[o + 2];
      k1 = cameraParams[o + 3];
      k2 = cameraParams[o + 4];
    } else {
      // OPENCV
      fx = cameraParams[o];
      fy = cameraParams[o + 1];
      cx = cameraParams[o + 2];
      cy = cameraParams[o + 3];
      k1 = cameraParams[o + 4];
      k2 = cameraParams[o + 5];
      p1 = cameraParams[o + 6];
      p2 = cameraParams[o + 7];
    }

    const invFx = fx > 1e-9 ? 1.0 / fx : 0.0;
    const invFy = fy > 1e-9 ? 1.0 / fy : 0.0;
    const hasDistortion = k1 !== 0 || k2 !== 0 || p1 !== 0 || p2 !== 0;

    for (let kp = startKp; kp < endKp; kp++) {
      if (corrPtr[kp] === corrPtr[kp + 1]) continue;
      const xd = (xy[kp * 2] - cx) * invFx;
      const yd = (xy[kp * 2 + 1] - cy) * invFy;
      let a = xd;
      let b = yd;

      if (hasDistortion) {
        for (let iter = 0; iter < 15; iter++) {
          const r2 = a * a + b * b;
          const r4 = r2 * r2;
          const radial = 1.0 + k1 * r2 + k2 * r4;
          const ab2 = 2.0 * a * b;
          const mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
          const my = b * radial + p2 * ab2 + p1 * (r2 + 2.0 * b * b);
          const ex = mx - xd;
          const ey = my - yd;
          if (ex * ex + ey * ey < 1e-20) break;

          const dRad = 2.0 * (k1 + 2.0 * k2 * r2);
          const j00 = radial + dRad * a * a + 2.0 * p1 * b + 6.0 * p2 * a;
          const j11 = radial + dRad * b * b + 2.0 * p2 * a + 6.0 * p1 * b;
          const j01 = dRad * a * b + 2.0 * p1 * a + 2.0 * p2 * b;
          const det = j00 * j11 - j01 * j01;
          if (!(Math.abs(det) > 1e-12)) break;
          const invDet = 1.0 / det;
          a -= (j11 * ex - j01 * ey) * invDet;
          b -= (-j01 * ex + j00 * ey) * invDet;
          if (!Number.isFinite(a) || !Number.isFinite(b) || a * a + b * b > 100.0) {
            a = xd;
            b = yd;
            break;
          }
        }
      }

      const invNorm = 1.0 / Math.sqrt(a * a + b * b + 1.0);
      const ro = kp * 3;
      rays[ro] = a * invNorm;
      rays[ro + 1] = b * invNorm;
      rays[ro + 2] = invNorm;
    }
  }
  state.raysDirty = false;
}

/**
 * Matches COLMAP's `HasBogusParams(0.1, 10.0, 1.0)`:
 * - non-finite params
 * - focal ratio outside `[0.1 * maxDim, 10.0 * maxDim]`
 * - principal point outside `[0, width]` x `[0, height]`
 * - distortion coeff magnitude > `1.0`
 */
export function hasBogusCameraParams(
  params: Float64Array,
  camIdx: number,
  kind: number,
  width: number,
  height: number,
  minFocalRatio = 0.1,
  maxFocalRatio = 10.0,
  maxExtraParam = 1.0,
): boolean {
  const o = camIdx * CAMERA_PARAM_STRIDE;
  const spec = CAMERA_MODEL_SPECS[kind];
  for (let i = 0; i < spec.numParams; i++) {
    if (!Number.isFinite(params[o + i])) return true;
  }
  const maxDim = Math.max(1, width, height);
  const [fx, fy, cx, cy] = getCameraFxFyCxCy(params, camIdx, kind);
  if (
    fx < minFocalRatio * maxDim ||
    fx > maxFocalRatio * maxDim ||
    fy < minFocalRatio * maxDim ||
    fy > maxFocalRatio * maxDim
  ) {
    return true;
  }
  if (width > 0 && (cx < -width * 0.5 || cx > width * 1.5)) return true;
  if (height > 0 && (cy < -height * 0.5 || cy > height * 1.5)) return true;
  for (let i = 0; i < spec.numExtra; i++) {
    if (Math.abs(params[o + spec.numFocal + 2 + i]) > maxExtraParam) return true;
  }
  return false;
}

/**
 * Squared reprojection error in pixels for a single keypoint observing world point `(wx, wy, wz)`.
 * Returns `Infinity` if the point is behind the camera or projection is non-finite.
 */
const _projScratch = new Float64Array(2);
export function computeSquaredReprojError(
  state: KeystoneSceneState,
  kp: number,
  wx: number,
  wy: number,
  wz: number,
): number {
  const img = state.imageOf[kp];
  const ro = img * 9;
  const to = img * 3;
  const R = state.rotation;
  const t = state.translation;
  const xc = R[ro] * wx + R[ro + 1] * wy + R[ro + 2] * wz + t[to];
  const yc = R[ro + 3] * wx + R[ro + 4] * wy + R[ro + 5] * wz + t[to + 1];
  const zc = R[ro + 6] * wx + R[ro + 7] * wy + R[ro + 8] * wz + t[to + 2];
  if (!(zc > DEPTH_EPSILON)) return Infinity;
  const cam = state.imageCamera[img];
  const ok = projectCamPoint(
    state.cameraParams,
    cam,
    state.cameraModel[cam],
    xc,
    yc,
    zc,
    _projScratch,
    0,
  );
  if (!ok) return Infinity;
  const dx = _projScratch[0] - state.xy[kp * 2];
  const dy = _projScratch[1] - state.xy[kp * 2 + 1];
  return dx * dx + dy * dy;
}

/**
 * Angular reprojection error (radians) between the cached viewing ray of `kp`
 * and the camera-frame vector to world point `(wx, wy, wz)`.
 */
export function computeAngularError(
  state: KeystoneSceneState,
  kp: number,
  wx: number,
  wy: number,
  wz: number,
): number {
  const img = state.imageOf[kp];
  const ro = img * 9;
  const to = img * 3;
  const R = state.rotation;
  const t = state.translation;
  const xc = R[ro] * wx + R[ro + 1] * wy + R[ro + 2] * wz + t[to];
  const yc = R[ro + 3] * wx + R[ro + 4] * wy + R[ro + 5] * wz + t[to + 1];
  const zc = R[ro + 6] * wx + R[ro + 7] * wy + R[ro + 8] * wz + t[to + 2];
  if (!(zc > DEPTH_EPSILON)) return Math.PI;
  const norm = Math.hypot(xc, yc, zc);
  if (!(norm > 1e-18)) return Math.PI;
  const rayO = kp * 3;
  const dot = (state.rays[rayO] * xc + state.rays[rayO + 1] * yc + state.rays[rayO + 2] * zc) / norm;
  const clamped = dot > 1.0 ? 1.0 : dot < -1.0 ? -1.0 : dot;
  return Math.acos(clamped);
}
