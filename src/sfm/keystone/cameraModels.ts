import { CameraModelId } from '../../types/colmap';
import {
  evalBrownConradyForwardAndJacobian,
  undistortBrownConradyScalar,
  type BrownConradyOut,
} from '../../utils/cameraUndistortion';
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
  readonly numExtra: 0 | 1 | 2 | 4 | 8;
  readonly numParams: number;
}

export const CAMERA_MODEL_SPECS: readonly CameraModelSpec[] = [
  { kind: KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE, numFocal: 1, numExtra: 0, numParams: 3 },
  { kind: KEYSTONE_CAMERA_MODEL.PINHOLE, numFocal: 2, numExtra: 0, numParams: 4 },
  { kind: KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, numFocal: 1, numExtra: 1, numParams: 4 },
  { kind: KEYSTONE_CAMERA_MODEL.RADIAL, numFocal: 1, numExtra: 2, numParams: 5 },
  { kind: KEYSTONE_CAMERA_MODEL.OPENCV, numFocal: 2, numExtra: 4, numParams: 8 },
  { kind: KEYSTONE_CAMERA_MODEL.FULL_OPENCV, numFocal: 2, numExtra: 8, numParams: 12 },
];

const _bcScratch: BrownConradyOut = {
  x: 0,
  y: 0,
  j11: 1,
  j12: 0,
  j22: 1,
  det: 1,
  valid: true,
};

export function isSupportedColmapCameraModel(modelId: CameraModelId): boolean {
  switch (modelId) {
    case CameraModelId.SIMPLE_PINHOLE:
    case CameraModelId.PINHOLE:
    case CameraModelId.SIMPLE_RADIAL:
    case CameraModelId.RADIAL:
    case CameraModelId.OPENCV:
    case CameraModelId.FULL_OPENCV:
      return true;
    default:
      return false;
  }
}

export function keystoneModelToColmap(kind: KeystoneCameraModelKind): CameraModelId {
  switch (kind) {
    case KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE:
      return CameraModelId.SIMPLE_PINHOLE;
    case KEYSTONE_CAMERA_MODEL.PINHOLE:
      return CameraModelId.PINHOLE;
    case KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL:
      return CameraModelId.SIMPLE_RADIAL;
    case KEYSTONE_CAMERA_MODEL.RADIAL:
      return CameraModelId.RADIAL;
    case KEYSTONE_CAMERA_MODEL.OPENCV:
      return CameraModelId.OPENCV;
    case KEYSTONE_CAMERA_MODEL.FULL_OPENCV:
      return CameraModelId.FULL_OPENCV;
  }
}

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
      return KEYSTONE_CAMERA_MODEL.FULL_OPENCV;
    default:
      throw new Error(
        `Keystone refinement does not support camera model ID ${String(modelId)} (only perspective/Brown-Conrady models SIMPLE_PINHOLE, PINHOLE, SIMPLE_RADIAL, RADIAL, OPENCV, FULL_OPENCV are supported).`,
      );
  }
}

/**
 * Extract normalized camera params into `out[offset .. offset + CAMERA_PARAM_STRIDE)`.
 * Layout for `FULL_OPENCV`: `[fx, fy, cx, cy, k1, k2, p1, p2, k3, k4, k5, k6]`.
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
    case KEYSTONE_CAMERA_MODEL.FULL_OPENCV: {
      out[offset] = params[0] ?? Math.max(width, height);
      out[offset + 1] = params[1] ?? out[offset];
      out[offset + 2] = params[2] ?? width * 0.5;
      out[offset + 3] = params[3] ?? height * 0.5;
      for (let i = 4; i < 12; i++) {
        out[offset + i] = params[i] ?? 0;
      }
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
  if (
    kind === KEYSTONE_CAMERA_MODEL.PINHOLE ||
    kind === KEYSTONE_CAMERA_MODEL.OPENCV ||
    kind === KEYSTONE_CAMERA_MODEL.FULL_OPENCV
  ) {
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
 * Returns `false` if behind the camera, denominator is singular, or non-finite.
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
    if (!(fx > 0)) return false;
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
  } else if (kind === KEYSTONE_CAMERA_MODEL.PINHOLE) {
    fx = params[o];
    fy = params[o + 1];
    if (!(fx > 0) || !(fy > 0)) return false;
    cx = params[o + 2];
    cy = params[o + 3];
  } else if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    fx = params[o];
    if (!(fx > 0)) return false;
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
    const k1 = params[o + 3];
    const r2 = a * a + b * b;
    const radial = 1.0 + k1 * r2;
    mx = a * radial;
    my = b * radial;
    const j00 = radial + 2.0 * a * a * k1;
    const j01 = 2.0 * a * b * k1;
    const j11 = radial + 2.0 * b * b * k1;
    const det = j00 * j11 - j01 * j01;
    if (!Number.isFinite(mx) || !Number.isFinite(my) || !(det > 0) || !(j00 > 0) || !(j11 > 0)) {
      return false;
    }
  } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
    fx = params[o];
    if (!(fx > 0)) return false;
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
    const k1 = params[o + 3];
    const k2 = params[o + 4];
    const r2 = a * a + b * b;
    const r4 = r2 * r2;
    const radial = 1.0 + k1 * r2 + k2 * r4;
    const rp = k1 + 2.0 * k2 * r2;
    mx = a * radial;
    my = b * radial;
    const j00 = radial + 2.0 * a * a * rp;
    const j01 = 2.0 * a * b * rp;
    const j11 = radial + 2.0 * b * b * rp;
    const det = j00 * j11 - j01 * j01;
    if (!Number.isFinite(mx) || !Number.isFinite(my) || !(det > 0) || !(j00 > 0) || !(j11 > 0)) {
      return false;
    }
  } else {
    let k1 = 0, k2 = 0, p1 = 0, p2 = 0, k3 = 0, k4 = 0, k5 = 0, k6 = 0;
    if (kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
      fx = params[o];
      fy = params[o + 1];
      if (!(fx > 0) || !(fy > 0)) return false;
      cx = params[o + 2];
      cy = params[o + 3];
      k1 = params[o + 4];
      k2 = params[o + 5];
      p1 = params[o + 6];
      p2 = params[o + 7];
    } else {
      fx = params[o];
      fy = params[o + 1];
      if (!(fx > 0) || !(fy > 0)) return false;
      cx = params[o + 2];
      cy = params[o + 3];
      k1 = params[o + 4];
      k2 = params[o + 5];
      p1 = params[o + 6];
      p2 = params[o + 7];
      k3 = params[o + 8];
      k4 = params[o + 9];
      k5 = params[o + 10];
      k6 = params[o + 11];
    }
    if (!evalBrownConradyForwardAndJacobian(a, b, k1, k2, p1, p2, k3, k4, k5, k6, _bcScratch) || !_bcScratch.valid) {
      return false;
    }
    mx = _bcScratch.x;
    my = _bcScratch.y;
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
 * - `dParams`: 2×CAMERA_PARAM_STRIDE row-major (columns indexed by model param order 0..numParams-1)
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
  const rowStride = CAMERA_PARAM_STRIDE;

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

  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE) {
    fx = params[o];
    if (!(fx > 0)) return false;
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
    dParams[0] = mx;
    dParams[1] = 1.0;
    dParams[2] = 0.0;
    dParams[rowStride] = my;
    dParams[rowStride + 1] = 0.0;
    dParams[rowStride + 2] = 1.0;
  } else if (kind === KEYSTONE_CAMERA_MODEL.PINHOLE) {
    fx = params[o];
    fy = params[o + 1];
    if (!(fx > 0) || !(fy > 0)) return false;
    cx = params[o + 2];
    cy = params[o + 3];
    dParams[0] = mx;
    dParams[1] = 0.0;
    dParams[2] = 1.0;
    dParams[3] = 0.0;
    dParams[rowStride] = 0.0;
    dParams[rowStride + 1] = my;
    dParams[rowStride + 2] = 0.0;
    dParams[rowStride + 3] = 1.0;
  } else if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    fx = params[o];
    if (!(fx > 0)) return false;
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
    const k1 = params[o + 3];
    const r2 = a * a + b * b;
    const radial = 1.0 + k1 * r2;
    mx = a * radial;
    my = b * radial;
    j00 = radial + 2.0 * a * a * k1;
    j01 = 2.0 * a * b * k1;
    j10 = j01;
    j11 = radial + 2.0 * b * b * k1;
    const det = j00 * j11 - j01 * j01;
    if (!Number.isFinite(mx) || !Number.isFinite(my) || !(det > 0) || !(j00 > 0) || !(j11 > 0)) {
      return false;
    }
    dParams[0] = mx;
    dParams[1] = 1.0;
    dParams[2] = 0.0;
    dParams[3] = fx * a * r2;
    dParams[rowStride] = my;
    dParams[rowStride + 1] = 0.0;
    dParams[rowStride + 2] = 1.0;
    dParams[rowStride + 3] = fy * b * r2;
  } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
    fx = params[o];
    if (!(fx > 0)) return false;
    fy = fx;
    cx = params[o + 1];
    cy = params[o + 2];
    const k1 = params[o + 3];
    const k2 = params[o + 4];
    const r2 = a * a + b * b;
    const r4 = r2 * r2;
    const radial = 1.0 + k1 * r2 + k2 * r4;
    const rp = k1 + 2.0 * k2 * r2;
    mx = a * radial;
    my = b * radial;
    j00 = radial + 2.0 * a * a * rp;
    j01 = 2.0 * a * b * rp;
    j10 = j01;
    j11 = radial + 2.0 * b * b * rp;
    const det = j00 * j11 - j01 * j01;
    if (!Number.isFinite(mx) || !Number.isFinite(my) || !(det > 0) || !(j00 > 0) || !(j11 > 0)) {
      return false;
    }
    dParams[0] = mx;
    dParams[1] = 1.0;
    dParams[2] = 0.0;
    dParams[3] = fx * a * r2;
    dParams[4] = fx * a * r4;
    dParams[rowStride] = my;
    dParams[rowStride + 1] = 0.0;
    dParams[rowStride + 2] = 1.0;
    dParams[rowStride + 3] = fy * b * r2;
    dParams[rowStride + 4] = fy * b * r4;
  } else {
    dParams.fill(0);
    let k1 = 0, k2 = 0, p1 = 0, p2 = 0, k3 = 0, k4 = 0, k5 = 0, k6 = 0;
    if (kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
      fx = params[o];
      fy = params[o + 1];
      if (!(fx > 0) || !(fy > 0)) return false;
      cx = params[o + 2];
      cy = params[o + 3];
      k1 = params[o + 4];
      k2 = params[o + 5];
      p1 = params[o + 6];
      p2 = params[o + 7];
    } else {
      fx = params[o];
      fy = params[o + 1];
      if (!(fx > 0) || !(fy > 0)) return false;
      cx = params[o + 2];
      cy = params[o + 3];
      k1 = params[o + 4];
      k2 = params[o + 5];
      p1 = params[o + 6];
      p2 = params[o + 7];
      k3 = params[o + 8];
      k4 = params[o + 9];
      k5 = params[o + 10];
      k6 = params[o + 11];
    }
    if (!evalBrownConradyForwardAndJacobian(a, b, k1, k2, p1, p2, k3, k4, k5, k6, _bcScratch) || !_bcScratch.valid) {
      return false;
    }
    mx = _bcScratch.x;
    my = _bcScratch.y;
    j00 = _bcScratch.j11;
    j01 = _bcScratch.j12;
    j10 = _bcScratch.j12;
    j11 = _bcScratch.j22;

    const r2 = a * a + b * b;
    const r4 = r2 * r2;
    if (kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
      const ab2 = 2.0 * a * b;
      dParams[0] = mx;
      dParams[2] = 1.0;
      dParams[4] = fx * a * r2;
      dParams[5] = fx * a * r4;
      dParams[6] = fx * ab2;
      dParams[7] = fx * (r2 + 2.0 * a * a);
      dParams[rowStride + 1] = my;
      dParams[rowStride + 3] = 1.0;
      dParams[rowStride + 4] = fy * b * r2;
      dParams[rowStride + 5] = fy * b * r4;
      dParams[rowStride + 6] = fy * (r2 + 2.0 * b * b);
      dParams[rowStride + 7] = fy * ab2;
    } else {
      // FULL_OPENCV: rational radial num/den with [fx, fy, cx, cy, k1, k2, p1, p2, k3, k4, k5, k6]
      const r6 = r4 * r2;
      const num = 1 + k1 * r2 + k2 * r4 + k3 * r6;
      const den = 1 + k4 * r2 + k5 * r4 + k6 * r6;
      const invDen = 1.0 / den;
      const numOverDen2 = num * invDen * invDen;
      const ab2 = 2.0 * a * b;

      dParams[0] = mx;
      dParams[2] = 1.0;
      dParams[4] = fx * a * r2 * invDen;
      dParams[5] = fx * a * r4 * invDen;
      dParams[6] = fx * ab2;
      dParams[7] = fx * (r2 + 2.0 * a * a);
      dParams[8] = fx * a * r6 * invDen;
      dParams[9] = -fx * a * r2 * numOverDen2;
      dParams[10] = -fx * a * r4 * numOverDen2;
      dParams[11] = -fx * a * r6 * numOverDen2;

      dParams[rowStride + 1] = my;
      dParams[rowStride + 3] = 1.0;
      dParams[rowStride + 4] = fy * b * r2 * invDen;
      dParams[rowStride + 5] = fy * b * r4 * invDen;
      dParams[rowStride + 6] = fy * (r2 + 2.0 * b * b);
      dParams[rowStride + 7] = fy * ab2;
      dParams[rowStride + 8] = fy * b * r6 * invDen;
      dParams[rowStride + 9] = -fy * b * r2 * numOverDen2;
      dParams[rowStride + 10] = -fy * b * r4 * numOverDen2;
      dParams[rowStride + 11] = -fy * b * r6 * numOverDen2;
    }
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
 * using the shared zero-alloc Newton-Raphson solver with strict orientation-preserving
 * Jacobian guard (`det > 0 && j00 > 0 && j11 > 0`).
 * Returns `true` if the inverse converged on an orientation-preserving branch.
 */
export function undistortNormalized(
  params: Float64Array,
  camIdx: number,
  kind: number,
  xd: number,
  yd: number,
  out: Float64Array,
  outOffset: number,
): boolean {
  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE || kind === KEYSTONE_CAMERA_MODEL.PINHOLE) {
    out[outOffset] = xd;
    out[outOffset + 1] = yd;
    return true;
  }
  const o = camIdx * CAMERA_PARAM_STRIDE;
  let k1 = 0, k2 = 0, p1 = 0, p2 = 0, k3 = 0, k4 = 0, k5 = 0, k6 = 0;
  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    k1 = params[o + 3];
  } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
    k1 = params[o + 3];
    k2 = params[o + 4];
  } else if (kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
    k1 = params[o + 4];
    k2 = params[o + 5];
    p1 = params[o + 6];
    p2 = params[o + 7];
  } else if (kind === KEYSTONE_CAMERA_MODEL.FULL_OPENCV) {
    k1 = params[o + 4];
    k2 = params[o + 5];
    p1 = params[o + 6];
    p2 = params[o + 7];
    k3 = params[o + 8];
    k4 = params[o + 9];
    k5 = params[o + 10];
    k6 = params[o + 11];
  }
  const valid = undistortBrownConradyScalar(
    xd, yd, k1, k2, p1, p2, k3, k4, k5, k6,
    _bcScratch, 20, 1e-20, 1e-3,
  );
  if (valid && _bcScratch.x * _bcScratch.x + _bcScratch.y * _bcScratch.y <= 100.0) {
    out[outOffset] = _bcScratch.x;
    out[outOffset + 1] = _bcScratch.y;
    return true;
  }
  out[outOffset] = xd;
  out[outOffset + 1] = yd;
  return false;
}

/**
 * Recompute cached unit camera-frame viewing rays for all matched keypoints of
 * a single image. Stores `(0, 0, 0)` when iterative undistortion fails to converge
 * on an orientation-preserving branch so triangulation/tracks can skip it.
 */
export function computeViewingRaysForImage(state: KeystoneSceneState, img: number): void {
  const {
    imageOffset,
    imageCamera,
    cameraModel,
    cameraParams,
    corrPtr,
    xy,
    rays,
  } = state;
  const startKp = imageOffset[img];
  const endKp = imageOffset[img + 1];
  if (startKp === endKp) return;

  const cam = imageCamera[img];
  const kind = cameraModel[cam];
  const o = cam * CAMERA_PARAM_STRIDE;
  let fx: number;
  let fy: number;
  let cx: number;
  let cy: number;
  let k1 = 0, k2 = 0, p1 = 0, p2 = 0, k3 = 0, k4 = 0, k5 = 0, k6 = 0;

  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE) {
    fx = cameraParams[o]; fy = fx; cx = cameraParams[o + 1]; cy = cameraParams[o + 2];
  } else if (kind === KEYSTONE_CAMERA_MODEL.PINHOLE) {
    fx = cameraParams[o]; fy = cameraParams[o + 1]; cx = cameraParams[o + 2]; cy = cameraParams[o + 3];
  } else if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    fx = cameraParams[o]; fy = fx; cx = cameraParams[o + 1]; cy = cameraParams[o + 2];
    k1 = cameraParams[o + 3];
  } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
    fx = cameraParams[o]; fy = fx; cx = cameraParams[o + 1]; cy = cameraParams[o + 2];
    k1 = cameraParams[o + 3]; k2 = cameraParams[o + 4];
  } else if (kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
    fx = cameraParams[o]; fy = cameraParams[o + 1]; cx = cameraParams[o + 2]; cy = cameraParams[o + 3];
    k1 = cameraParams[o + 4]; k2 = cameraParams[o + 5]; p1 = cameraParams[o + 6]; p2 = cameraParams[o + 7];
  } else {
    fx = cameraParams[o]; fy = cameraParams[o + 1]; cx = cameraParams[o + 2]; cy = cameraParams[o + 3];
    k1 = cameraParams[o + 4]; k2 = cameraParams[o + 5]; p1 = cameraParams[o + 6]; p2 = cameraParams[o + 7];
    k3 = cameraParams[o + 8]; k4 = cameraParams[o + 9]; k5 = cameraParams[o + 10]; k6 = cameraParams[o + 11];
  }

  const invFx = fx > 1e-9 ? 1.0 / fx : 0.0;
  const invFy = fy > 1e-9 ? 1.0 / fy : 0.0;
  const hasDistortion =
    k1 !== 0 || k2 !== 0 || p1 !== 0 || p2 !== 0 || k3 !== 0 || k4 !== 0 || k5 !== 0 || k6 !== 0;

  for (let kp = startKp; kp < endKp; kp++) {
    if (corrPtr[kp] === corrPtr[kp + 1]) continue;
    const ro = kp * 3;
    const xd = (xy[kp * 2] - cx) * invFx;
    const yd = (xy[kp * 2 + 1] - cy) * invFy;
    let a = xd;
    let b = yd;

    if (hasDistortion) {
      const valid = undistortBrownConradyScalar(
        xd, yd, k1, k2, p1, p2, k3, k4, k5, k6,
        _bcScratch, 20, 1e-20, 1e-3,
      );
      if (valid && _bcScratch.x * _bcScratch.x + _bcScratch.y * _bcScratch.y <= 100.0) {
        a = _bcScratch.x;
        b = _bcScratch.y;
      } else {
        rays[ro] = 0;
        rays[ro + 1] = 0;
        rays[ro + 2] = 0;
        continue;
      }
    }

    const invNorm = 1.0 / Math.sqrt(a * a + b * b + 1.0);
    rays[ro] = a * invNorm;
    rays[ro + 1] = b * invNorm;
    rays[ro + 2] = invNorm;
  }
}

/**
 * Recompute cached unit camera-frame viewing rays for all matched keypoints of
 * registered images when intrinsics change. Delegates to the shared zero-alloc
 * `undistortBrownConradyScalar` (single Newton implementation across codebase).
 */
export function ensureViewingRays(state: KeystoneSceneState): void {
  if (!state.raysDirty) return;
  const { numImages, registered } = state;
  for (let img = 0; img < numImages; img++) {
    if (!registered[img]) continue;
    computeViewingRaysForImage(state, img);
  }
  state.raysDirty = false;
}

/**
 * Matches COLMAP's `HasBogusParams(0.1, 10.0, 1.0)`:
 * - non-finite params
 * - focal ratio outside `[0.1 * maxDim, 10.0 * maxDim]`
 * - principal point outside `[-0.5 * width, 1.5 * width]` x `[-0.5 * height, 1.5 * height]`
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
 * Return the next higher perspective/Brown-Conrady model tier up to `maxKind`,
 * or `null` if no further promotion is permitted. Never auto-promotes to `FULL_OPENCV`.
 */
export function nextProgressiveCameraModel(
  kind: KeystoneCameraModelKind,
  maxKind: KeystoneCameraModelKind = KEYSTONE_CAMERA_MODEL.OPENCV,
): KeystoneCameraModelKind | null {
  const cappedMax =
    maxKind === KEYSTONE_CAMERA_MODEL.FULL_OPENCV ? KEYSTONE_CAMERA_MODEL.OPENCV : maxKind;
  if (kind === cappedMax) return null;
  let next: KeystoneCameraModelKind | null = null;
  switch (kind) {
    case KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE:
      next = KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL;
      break;
    case KEYSTONE_CAMERA_MODEL.PINHOLE:
      next = KEYSTONE_CAMERA_MODEL.OPENCV;
      break;
    case KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL:
      next = KEYSTONE_CAMERA_MODEL.RADIAL;
      break;
    case KEYSTONE_CAMERA_MODEL.RADIAL:
      next = KEYSTONE_CAMERA_MODEL.OPENCV;
      break;
    default:
      return null;
  }
  if (next > cappedMax) return null;
  return next;
}

/**
 * Losslessly repack camera parameters in place from `fromKind` to `toKind`
 * so `projectCamPoint` is bit-identical immediately after promotion.
 */
export function promoteCameraParamsInPlace(
  params: Float64Array,
  camIdx: number,
  fromKind: KeystoneCameraModelKind,
  toKind: KeystoneCameraModelKind,
): void {
  if (fromKind === toKind) return;
  const o = camIdx * CAMERA_PARAM_STRIDE;
  const [fx, fy, cx, cy] = getCameraFxFyCxCy(params, camIdx, fromKind);
  let k1 = 0;
  let k2 = 0;
  let p1 = 0;
  let p2 = 0;
  if (fromKind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    k1 = params[o + 3];
  } else if (fromKind === KEYSTONE_CAMERA_MODEL.RADIAL) {
    k1 = params[o + 3];
    k2 = params[o + 4];
  } else if (fromKind === KEYSTONE_CAMERA_MODEL.OPENCV || fromKind === KEYSTONE_CAMERA_MODEL.FULL_OPENCV) {
    k1 = params[o + 4];
    k2 = params[o + 5];
    p1 = params[o + 6];
    p2 = params[o + 7];
  }

  params.fill(0, o, o + CAMERA_PARAM_STRIDE);
  switch (toKind) {
    case KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE:
      params[o] = fx;
      params[o + 1] = cx;
      params[o + 2] = cy;
      break;
    case KEYSTONE_CAMERA_MODEL.PINHOLE:
      params[o] = fx;
      params[o + 1] = fy;
      params[o + 2] = cx;
      params[o + 3] = cy;
      break;
    case KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL:
      params[o] = fx;
      params[o + 1] = cx;
      params[o + 2] = cy;
      params[o + 3] = k1;
      break;
    case KEYSTONE_CAMERA_MODEL.RADIAL:
      params[o] = fx;
      params[o + 1] = cx;
      params[o + 2] = cy;
      params[o + 3] = k1;
      params[o + 4] = k2;
      break;
    case KEYSTONE_CAMERA_MODEL.OPENCV:
    case KEYSTONE_CAMERA_MODEL.FULL_OPENCV:
      params[o] = fx;
      params[o + 1] = fy;
      params[o + 2] = cx;
      params[o + 3] = cy;
      params[o + 4] = k1;
      params[o + 5] = k2;
      params[o + 6] = p1;
      params[o + 7] = p2;
      break;
  }
}

const _monoUndScratch = new Float64Array(2);

/**
 * Verify that camera distortion is physically bounded, orientation-preserving
 * across a 7x7 grid covering the entire sensor `[0, width] x [0, height]`,
 * and round-trips all 4 sensor corners through undistort -> forward within 0.1 px.
 */
export function hasMonotonicSensorDistortion(
  params: Float64Array,
  camIdx: number,
  kind: KeystoneCameraModelKind,
  width: number,
  height: number,
): boolean {
  const o = camIdx * CAMERA_PARAM_STRIDE;
  const [fx, fy, cx, cy] = getCameraFxFyCxCy(params, camIdx, kind);
  if (
    !Number.isFinite(fx) ||
    !Number.isFinite(fy) ||
    !Number.isFinite(cx) ||
    !Number.isFinite(cy) ||
    !(fx > 0) ||
    !(fy > 0)
  ) {
    return false;
  }
  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE || kind === KEYSTONE_CAMERA_MODEL.PINHOLE) {
    return true;
  }

  let k1 = 0;
  let k2 = 0;
  let p1 = 0;
  let p2 = 0;
  let k3 = 0;
  let k4 = 0;
  let k5 = 0;
  let k6 = 0;
  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    k1 = params[o + 3];
  } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
    k1 = params[o + 3];
    k2 = params[o + 4];
  } else if (kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
    k1 = params[o + 4];
    k2 = params[o + 5];
    p1 = params[o + 6];
    p2 = params[o + 7];
    if (Math.abs(p1) > 0.03 || Math.abs(p2) > 0.03) return false;
    if (Math.abs(fx - fy) / Math.max(fx, fy) > 0.03) return false;
  } else {
    k1 = params[o + 4];
    k2 = params[o + 5];
    p1 = params[o + 6];
    p2 = params[o + 7];
    k3 = params[o + 8];
    k4 = params[o + 9];
    k5 = params[o + 10];
    k6 = params[o + 11];
    if (Math.abs(p1) > 0.03 || Math.abs(p2) > 0.03) return false;
    if (Math.abs(fx - fy) / Math.max(fx, fy) > 0.03) return false;
  }

  if (
    !Number.isFinite(k1) ||
    !Number.isFinite(k2) ||
    !Number.isFinite(p1) ||
    !Number.isFinite(p2) ||
    !Number.isFinite(k3) ||
    !Number.isFinite(k4) ||
    !Number.isFinite(k5) ||
    !Number.isFinite(k6)
  ) {
    return false;
  }
  if (Math.abs(k1) > 0.65 || Math.abs(k2) > 0.45) return false;
  if (!(width > 0) || !(height > 0)) return false;

  const gridN = 6;
  const invFx = 1.0 / fx;
  const invFy = 1.0 / fy;
  for (let gy = 0; gy <= gridN; gy++) {
    const v = (gy / gridN) * height;
    const yd = (v - cy) * invFy;
    for (let gx = 0; gx <= gridN; gx++) {
      const u = (gx / gridN) * width;
      const xd = (u - cx) * invFx;
      if (!undistortNormalized(params, camIdx, kind, xd, yd, _monoUndScratch, 0)) {
        return false;
      }
      const a = _monoUndScratch[0];
      const b = _monoUndScratch[1];
      if (!evalBrownConradyForwardAndJacobian(a, b, k1, k2, p1, p2, k3, k4, k5, k6, _bcScratch)) {
        return false;
      }
      if (!_bcScratch.valid || !(_bcScratch.det > 0.1) || !(_bcScratch.j11 > 0.1) || !(_bcScratch.j22 > 0.1)) {
        return false;
      }
      const isCorner = (gx === 0 || gx === gridN) && (gy === 0 || gy === gridN);
      if (isCorner) {
        const uBack = fx * _bcScratch.x + cx;
        const vBack = fy * _bcScratch.y + cy;
        if (!Number.isFinite(uBack) || !Number.isFinite(vBack) || Math.hypot(uBack - u, vBack - v) > 0.1) {
          return false;
        }
      }
    }
  }
  return true;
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
  const rx = state.rays[rayO];
  const ry = state.rays[rayO + 1];
  const rz = state.rays[rayO + 2];
  if (rx * rx + ry * ry + rz * rz <= 1e-12) return Math.PI;
  const dot = (rx * xc + ry * yc + rz * zc) / norm;
  const clamped = dot > 1.0 ? 1.0 : dot < -1.0 ? -1.0 : dot;
  return Math.acos(clamped);
}
