import type { CameraIntrinsics, CameraModelId } from '../types/colmap';
import { getCameraModelProjectionClass, type ProjectionClass } from './cameraModelRegistry';

/**
 * CPU reference implementation of COLMAP image (un)distortion in normalized
 * camera coordinates. This is the tested source of truth for the GLSL shaders
 * in `src/shaders/undistortion.ts` — the two MUST stay in parity.
 *
 * Conventions (matching COLMAP `models.h`):
 * - "normalized" perspective/pinhole coords are (X/Z, Y/Z) = ((px-cx)/fx, (py-cy)/fy)
 *   for a pinhole camera.
 * - For fisheye models the distorted normalized coordinate has radius == the
 *   distorted half-angle theta_d (in radians).
 * - Forward (`distortNormalized`): undistorted pinhole coords -> distorted coords.
 * - Inverse (`undistortNormalized`): distorted coords -> undistorted pinhole coords.
 *   Returns `valid: false` when the ray cannot be represented on a flat pinhole
 *   plane (fisheye half-angle theta >= ~90deg, or FOV past its tan singularity).
 *
 * Dispatch is by `ProjectionClass` (from `getCameraModelProjectionClass`) via
 * `DISTORTION_STRATEGIES`. Each strategy is independent of the specific model ID
 * and relies on zero coefficients in `CameraIntrinsics` reducing the formula
 * exactly to the simpler model.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export interface UndistortResult extends Vec2 {
  valid: boolean;
}

interface DistortionStrategy {
  forward(p: Vec2, i: CameraIntrinsics): Vec2;            // undistorted → distorted
  inverse(d: Vec2, i: CameraIntrinsics): UndistortResult; // distorted → undistorted
}

const EPS = 1e-5;
// Max residual (in normalized coords) for a perspective Newton inverse to be
// accepted. Strong barrel distortion can fold the forward map; Newton may then
// converge to a non-physical root. If forward-distorting the result doesn't land
// back near the input, the ray is treated as invalid (blanked) rather than
// rendered at a wrong position.
const PERSPECTIVE_INVERSE_RESIDUAL_TOL = 1e-3;
// theta below which the fisheye->pinhole scale is ~1 (near the optical axis).
const FISHEYE_CENTER_EPS = 1e-5;
// Max theta (radians) accepted for fisheye->pinhole projection (~89.94deg).
// Such rays cannot be placed on a flat pinhole plane: tan(theta) explodes at
// 90deg and flips sign beyond it. Using theta directly (instead of periodic
// cos(theta)) also rejects angles past 270deg where cos(theta) turns positive.
const FISHEYE_MAX_THETA = Math.PI / 2 - 1e-3;

// ── 'perspective-radial' strategy ────────────────────────────────────────────
// Unified FULL_OPENCV rational radial form:
//   R(r²) = (1 + k1·r² + k2·r⁴ + k3·r⁶) / (1 + k4·r² + k5·r⁴ + k6·r⁶) − 1
// With zero higher-order coefficients this reduces to within ~1e-14 of the
// simpler polynomial form. Tangential terms with p1=p2=0 vanish exactly
// (IEEE 754). The radial num/den−1 matches the old polynomial to ~1e-14
// (not bit-exact — the extra division costs a few ULP):
//   SIMPLE_RADIAL  k2=k3=k4=k5=k6=p1=p2=0  →  R ≈ k1·r²  (~1e-14)
//   RADIAL/OPENCV  k3=k4=k5=k6=0             →  R ≈ k1·r² + k2·r⁴
//   FULL_OPENCV    all coefficients           →  full rational form + tangential

function _prDen(r2: number, i: CameraIntrinsics): number {
  const r4 = r2 * r2;
  const r6 = r4 * r2;
  return 1 + i.k4 * r2 + i.k5 * r4 + i.k6 * r6;
}

function _prFactor(r2: number, i: CameraIntrinsics): number {
  const r4 = r2 * r2;
  const r6 = r4 * r2;
  const num = 1 + i.k1 * r2 + i.k2 * r4 + i.k3 * r6;
  const den = 1 + i.k4 * r2 + i.k5 * r4 + i.k6 * r6;
  if (!Number.isFinite(den) || Math.abs(den) < 1e-12) return NaN;
  return num / den - 1;
}

function _prDeriv(r2: number, i: CameraIntrinsics): number {
  const r4 = r2 * r2;
  const r6 = r4 * r2;
  const num = 1 + i.k1 * r2 + i.k2 * r4 + i.k3 * r6;
  const den = 1 + i.k4 * r2 + i.k5 * r4 + i.k6 * r6;
  if (!Number.isFinite(den) || Math.abs(den) < 1e-12) return NaN;
  const numP = i.k1 + 2 * i.k2 * r2 + 3 * i.k3 * r4;
  const denP = i.k4 + 2 * i.k5 * r2 + 3 * i.k6 * r4;
  return (numP * den - num * denP) / (den * den);
}

const perspectiveRadialStrategy: DistortionStrategy = {
  forward(p: Vec2, i: CameraIntrinsics): Vec2 {
    const { x, y } = p;
    const r2 = x * x + y * y;
    const R = _prFactor(r2, i);
    // Tangential terms vanish exactly when p1=p2=0 (SIMPLE_RADIAL, RADIAL).
    const dx = x * R + 2 * i.p1 * x * y + i.p2 * (r2 + 2 * x * x);
    const dy = y * R + i.p1 * (r2 + 2 * y * y) + 2 * i.p2 * x * y;
    return { x: x + dx, y: y + dy };
  },

  inverse(p: Vec2, i: CameraIntrinsics): UndistortResult {
    let x = p.x;
    let y = p.y;
    let singular = false;
    for (let iter = 0; iter < 20; iter++) {
      const r2 = x * x + y * y;
      const den = _prDen(r2, i);
      if (!Number.isFinite(den) || Math.abs(den) < 1e-12) {
        singular = true;
        break;
      }
      const R = _prFactor(r2, i);
      const Rp = _prDeriv(r2, i);

      const dx = x * R + 2 * i.p1 * x * y + i.p2 * (r2 + 2 * x * x);
      const dy = y * R + i.p1 * (r2 + 2 * y * y) + 2 * i.p2 * x * y;

      // Jacobian of (u + delta(u)) w.r.t. u.
      // Tangential Jacobian terms vanish exactly when p1=p2=0.
      const j11 = 1 + R + 2 * x * x * Rp + 2 * i.p1 * y + 6 * i.p2 * x;
      const j12 = 2 * x * y * Rp + 2 * i.p1 * x + 2 * i.p2 * y;
      const j21 = 2 * x * y * Rp + 2 * i.p1 * x + 2 * i.p2 * y;
      const j22 = 1 + R + 2 * y * y * Rp + 6 * i.p1 * y + 2 * i.p2 * x;

      const gx = x + dx - p.x;
      const gy = y + dy - p.y;
      const det = j11 * j22 - j12 * j21;
      if (!Number.isFinite(det) || Math.abs(det) < 1e-15) break;
      const stepX = (j22 * gx - j12 * gy) / det;
      const stepY = (j11 * gy - j21 * gx) / det;
      x -= stepX;
      y -= stepY;
      if (stepX * stepX + stepY * stepY < 1e-20) break;
    }
    if (singular) {
      return { x: p.x, y: p.y, valid: false };
    }
    // Evaluate residual and orientation-preserving Jacobian AFTER the final
    // Newton update. Rejects non-physical roots (folded barrel map), NaN, and
    // 180-degree-inverted negative branches where det <= 0 or j11/j22 <= 0.
    const r2F = x * x + y * y;
    const denF = _prDen(r2F, i);
    if (!Number.isFinite(denF) || Math.abs(denF) < 1e-12) {
      return { x: p.x, y: p.y, valid: false };
    }
    const RF = _prFactor(r2F, i);
    const RpF = _prDeriv(r2F, i);
    const dxF = x * RF + 2 * i.p1 * x * y + i.p2 * (r2F + 2 * x * x);
    const dyF = y * RF + i.p1 * (r2F + 2 * y * y) + 2 * i.p2 * x * y;
    const resid = Math.hypot(x + dxF - p.x, y + dyF - p.y);
    const j11F = 1 + RF + 2 * x * x * RpF + 2 * i.p1 * y + 6 * i.p2 * x;
    const j12F = 2 * x * y * RpF + 2 * i.p1 * x + 2 * i.p2 * y;
    const j21F = 2 * x * y * RpF + 2 * i.p1 * x + 2 * i.p2 * y;
    const j22F = 1 + RF + 2 * y * y * RpF + 6 * i.p1 * y + 2 * i.p2 * x;
    const detF = j11F * j22F - j12F * j21F;
    const valid = resid <= PERSPECTIVE_INVERSE_RESIDUAL_TOL && detF > 0 && j11F > 0 && j22F > 0;
    return { x, y, valid };
  },
};

// ── 'fov' strategy ────────────────────────────────────────────────────────────

const fovStrategy: DistortionStrategy = {
  forward(p: Vec2, i: CameraIntrinsics): Vec2 {
    // omega -> 0 is the no-distortion limit; guard the 0/0 division.
    if (Math.abs(i.omega) < EPS) return { x: p.x, y: p.y };
    const twoTanHalf = 2 * Math.tan(i.omega / 2);
    const r = Math.hypot(p.x, p.y);
    if (r < EPS) {
      // Exact L'Hopital limit as r -> 0: 2 * tan(omega / 2) / omega
      const f = twoTanHalf / i.omega;
      return { x: p.x * f, y: p.y * f };
    }
    const rd = Math.atan(r * twoTanHalf) / i.omega;
    const f = rd / r;
    return { x: p.x * f, y: p.y * f };
  },

  inverse(p: Vec2, i: CameraIntrinsics): UndistortResult {
    // omega -> 0 is the no-distortion limit; guard the 0/0 division.
    if (Math.abs(i.omega) < EPS) return { x: p.x, y: p.y, valid: true };
    const tanHalfOmega = Math.tan(i.omega / 2);
    const rd = Math.hypot(p.x, p.y);
    if (rd < EPS) {
      // Exact L'Hopital limit as rd -> 0: omega / (2 * tan(omega / 2))
      const factor = i.omega / (2 * tanHalfOmega);
      return { x: p.x * factor, y: p.y * factor, valid: true };
    }
    const arg = rd * i.omega;
    if (!(Math.abs(arg) < Math.PI / 2 - EPS)) {
      return { x: p.x, y: p.y, valid: false }; // past the tan() singularity
    }
    const factor = Math.tan(arg) / (rd * 2 * tanHalfOmega);
    return { x: p.x * factor, y: p.y * factor, valid: true };
  },
};

// ── 'fisheye' strategy ────────────────────────────────────────────────────────
// Unified 4-coefficient polynomial + tangential/thin-prism in angle space:
//   radial(θ²) = k1·θ² + k2·θ⁴ + k3·θ⁶ + k4·θ⁸
// With zero higher-order coefficients this reduces EXACTLY (IEEE 754) to:
//   SIMPLE_RADIAL_FISHEYE  k2=k3=k4=p1=p2=sx1=sy1=0  →  k1·θ²
//   RADIAL_FISHEYE         k3=k4=p1=p2=sx1=sy1=0      →  k1·θ² + k2·θ⁴
//   OPENCV_FISHEYE         p1=p2=sx1=sy1=0             →  k1-k4 polynomial
//   THIN_PRISM_FISHEYE     all coefficients             →  k1-k4 + tangential + thin-prism
// Inverse branches on whether tangential/thin-prism terms are present:
//   pure-radial (p1=p2=sx1=sy1=0): scalar analytic Newton on the 1D equation
//     theta*(1 + Rf(theta²)) = thetaD, converges to machine precision.
//   tangential/prism: 2D Newton (numeric Jacobian).

function _fisheyeApplyDistortion(uu: Vec2, i: CameraIntrinsics): Vec2 {
  const r2 = uu.x * uu.x + uu.y * uu.y;
  const t4 = r2 * r2;
  const t6 = t4 * r2;
  const t8 = t4 * t4;
  const radial = i.k1 * r2 + i.k2 * t4 + i.k3 * t6 + i.k4 * t8;
  // Tangential + thin-prism terms vanish exactly when p1=p2=sx1=sy1=0.
  const dx = uu.x * radial + 2 * i.p1 * uu.x * uu.y + i.p2 * (r2 + 2 * uu.x * uu.x) + i.sx1 * r2;
  const dy = uu.y * radial + i.p1 * (r2 + 2 * uu.y * uu.y) + 2 * i.p2 * uu.x * uu.y + i.sy1 * r2;
  return { x: uu.x + dx, y: uu.y + dy };
}

/** 2D Newton to solve `_fisheyeApplyDistortion(uu) = p` for `uu` (numeric Jacobian). */
function _fisheyeRemoveDistortion2D(p: Vec2, i: CameraIntrinsics): UndistortResult {
  let x = p.x;
  let y = p.y;
  const h = 1e-7;
  for (let iter = 0; iter < 30; iter++) {
    const f = _fisheyeApplyDistortion({ x, y }, i);
    const gx = f.x - p.x;
    const gy = f.y - p.y;
    const fx = _fisheyeApplyDistortion({ x: x + h, y }, i);
    const fy = _fisheyeApplyDistortion({ x, y: y + h }, i);
    const j11 = (fx.x - f.x) / h;
    const j21 = (fx.y - f.y) / h;
    const j12 = (fy.x - f.x) / h;
    const j22 = (fy.y - f.y) / h;
    const det = j11 * j22 - j12 * j21;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-15) break;
    const stepX = (j22 * gx - j12 * gy) / det;
    const stepY = (j11 * gy - j21 * gx) / det;
    x -= stepX;
    y -= stepY;
    if (stepX * stepX + stepY * stepY < 1e-22) break;
  }
  const f = _fisheyeApplyDistortion({ x, y }, i);
  const resid = Math.hypot(f.x - p.x, f.y - p.y);
  const fx = _fisheyeApplyDistortion({ x: x + h, y }, i);
  const fy = _fisheyeApplyDistortion({ x, y: y + h }, i);
  const j11 = (fx.x - f.x) / h;
  const j21 = (fx.y - f.y) / h;
  const j12 = (fy.x - f.x) / h;
  const j22 = (fy.y - f.y) / h;
  const det = j11 * j22 - j12 * j21;
  const valid = resid <= PERSPECTIVE_INVERSE_RESIDUAL_TOL && det > 0 && j11 > 0 && j22 > 0;
  return { x, y, valid };
}

const fisheyeStrategy: DistortionStrategy = {
  forward(p: Vec2, i: CameraIntrinsics): Vec2 {
    const r = Math.hypot(p.x, p.y);
    if (r < EPS) return { x: p.x, y: p.y };
    const theta = Math.atan(r); // FisheyeFromNormal: radius r -> angle theta
    const s = theta / r;
    return _fisheyeApplyDistortion({ x: p.x * s, y: p.y * s }, i);
  },

  inverse(p: Vec2, i: CameraIntrinsics): UndistortResult {
    const thetaD = Math.hypot(p.x, p.y);
    if (thetaD < EPS) return { x: p.x, y: p.y, valid: true };

    // Step 1: remove polynomial (+ tangential/thin-prism) distortion in angle
    // space, recovering uu whose radius is the true angle theta.
    let uu: Vec2;
    if (i.p1 === 0 && i.p2 === 0 && i.sx1 === 0 && i.sy1 === 0) {
      // Pure-radial fisheye: solve theta*(1 + Rf(theta²)) = thetaD via scalar
      // analytic Newton (converges to machine precision, vs ~1e-7 for 2D numeric).
      // Rf(t²) = k1·t² + k2·t⁴ + k3·t⁶ + k4·t⁸
      // Rf'(t²) (deriv wrt t²) = k1 + 2k2·t² + 3k3·t⁴ + 4k4·t⁶
      let theta = thetaD;
      for (let iter = 0; iter < 20; iter++) {
        const t2 = theta * theta;
        const t4 = t2 * t2;
        const t6 = t4 * t2;
        const t8 = t4 * t4;
        const Rf = i.k1 * t2 + i.k2 * t4 + i.k3 * t6 + i.k4 * t8;
        const RfP = i.k1 + 2 * i.k2 * t2 + 3 * i.k3 * t4 + 4 * i.k4 * t6;
        const f = theta * (1 + Rf) - thetaD;
        const fp = 1 + Rf + theta * RfP * 2 * theta;
        if (!Number.isFinite(fp) || Math.abs(fp) < 1e-15) break;
        const step = f / fp;
        theta -= step;
        if (step * step < 1e-22) break;
      }
      // Post-update residual, non-negative angle, and strictly increasing branch checks.
      const t2F = theta * theta;
      const t4F = t2F * t2F;
      const t6F = t4F * t2F;
      const t8F = t4F * t4F;
      const RfF = i.k1 * t2F + i.k2 * t4F + i.k3 * t6F + i.k4 * t8F;
      const RfPF = i.k1 + 2 * i.k2 * t2F + 3 * i.k3 * t4F + 4 * i.k4 * t6F;
      const resid = Math.abs(theta * (1 + RfF) - thetaD);
      const fpF = 1 + RfF + 2 * t2F * RfPF;
      if (!(theta >= 0) || !(fpF > 0) || !(resid <= PERSPECTIVE_INVERSE_RESIDUAL_TOL)) {
        return { x: p.x, y: p.y, valid: false };
      }
      uu = { x: p.x * (theta / thetaD), y: p.y * (theta / thetaD) };
    } else {
      // Tangential/thin-prism present: 2D Newton with numeric Jacobian.
      const res2d = _fisheyeRemoveDistortion2D(p, i);
      if (!res2d.valid) {
        return { x: p.x, y: p.y, valid: false };
      }
      uu = { x: res2d.x, y: res2d.y };
    }

    // Step 2: NormalFromFisheye (fisheye angle -> pinhole), guarding the domain.
    const theta = Math.hypot(uu.x, uu.y);
    if (!(theta >= 0) || !Number.isFinite(theta) || theta >= FISHEYE_MAX_THETA) {
      return { x: uu.x, y: uu.y, valid: false }; // theta >= ~90deg or invalid: unrepresentable on a plane
    }
    if (theta < FISHEYE_CENTER_EPS) {
      return { x: uu.x, y: uu.y, valid: true }; // scale ~ 1 near the optical axis
    }
    const scale = Math.tan(theta) / theta;
    return { x: uu.x * scale, y: uu.y * scale, valid: true };
  },
};

// ── 'fisheye-radtan' strategy ─────────────────────────────────────────────────
// RAD_TAN_THIN_PRISM_FISHEYE (model 11) — COLMAP's Distortion() for this model
// applies distortion in angle space in two stages:
//   1. 6-coefficient radial scale of uu → (x, y)
//   2. Tangential + thin-prism applied on the radially-scaled (x, y) — NOT on uu
// Thin-prism splits into x-direction (sx1, sy1) and y-direction (sx2, sy2):
//   dx_tp = sx1·r² + sy1·r⁴,  dy_tp = sx2·r² + sy2·r⁴
// This differs structurally from THIN_PRISM_FISHEYE (k1–k4 only; prism on uu).

function _radTanApplyDistortion(uu: Vec2, i: CameraIntrinsics): Vec2 {
  const theta2 = uu.x * uu.x + uu.y * uu.y;
  const theta4 = theta2 * theta2;
  const theta6 = theta4 * theta2;
  const theta8 = theta4 * theta4;
  const theta10 = theta8 * theta2;
  const theta12 = theta10 * theta2;
  // 6-coeff radial scale
  const thRadial = 1 + i.k1 * theta2 + i.k2 * theta4 + i.k3 * theta6
                     + i.k4 * theta8 + i.k5 * theta10 + i.k6 * theta12;
  const x = thRadial * uu.x;
  const y = thRadial * uu.y;
  const x2 = x * x;
  const y2 = y * y;
  const xy = x * y;
  const r2 = x2 + y2;
  const r4 = r2 * r2;
  // Tangential on (x, y) — COLMAP convention: i.p1 = COLMAP p0, i.p2 = COLMAP p1
  // COLMAP: dx = 2*p1*xy + p0*(r2+2*x2), dy = 2*p0*xy + p1*(r2+2*y2)
  // Substituting our names: dxTang = i.p1*(r2+2*x2) + 2*i.p2*xy
  const dxTang = i.p1 * (r2 + 2 * x2) + 2 * i.p2 * xy;
  const dyTang = 2 * i.p1 * xy + i.p2 * (r2 + 2 * y2);
  // Thin-prism: x-direction uses sx1,sy1; y-direction uses sx2,sy2
  const dxTp = i.sx1 * r2 + i.sy1 * r4;
  const dyTp = i.sx2 * r2 + i.sy2 * r4;
  return { x: x + dxTang + dxTp, y: y + dyTang + dyTp };
}

/** 2D Newton to solve `_radTanApplyDistortion(uu) = p` for `uu` (numeric Jacobian). */
function _radTanRemoveDistortion2D(p: Vec2, i: CameraIntrinsics): UndistortResult {
  let x = p.x;
  let y = p.y;
  const h = 1e-7;
  for (let iter = 0; iter < 30; iter++) {
    const f  = _radTanApplyDistortion({ x, y }, i);
    const gx = f.x - p.x;
    const gy = f.y - p.y;
    const fx = _radTanApplyDistortion({ x: x + h, y }, i);
    const fy = _radTanApplyDistortion({ x, y: y + h }, i);
    const j11 = (fx.x - f.x) / h;
    const j21 = (fx.y - f.y) / h;
    const j12 = (fy.x - f.x) / h;
    const j22 = (fy.y - f.y) / h;
    const det = j11 * j22 - j12 * j21;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-15) break;
    const stepX = (j22 * gx - j12 * gy) / det;
    const stepY = (j11 * gy - j21 * gx) / det;
    x -= stepX;
    y -= stepY;
    if (stepX * stepX + stepY * stepY < 1e-22) break;
  }
  const f = _radTanApplyDistortion({ x, y }, i);
  const resid = Math.hypot(f.x - p.x, f.y - p.y);
  const fx = _radTanApplyDistortion({ x: x + h, y }, i);
  const fy = _radTanApplyDistortion({ x, y: y + h }, i);
  const j11 = (fx.x - f.x) / h;
  const j21 = (fx.y - f.y) / h;
  const j12 = (fy.x - f.x) / h;
  const j22 = (fy.y - f.y) / h;
  const det = j11 * j22 - j12 * j21;
  const valid = resid <= PERSPECTIVE_INVERSE_RESIDUAL_TOL && det > 0 && j11 > 0 && j22 > 0;
  return { x, y, valid };
}

const fisheyeRadTanStrategy: DistortionStrategy = {
  forward(p: Vec2, i: CameraIntrinsics): Vec2 {
    const r = Math.hypot(p.x, p.y);
    if (r < EPS) return { x: p.x, y: p.y };
    const theta = Math.atan(r); // FisheyeFromNormal: r → theta
    const s = theta / r;
    return _radTanApplyDistortion({ x: p.x * s, y: p.y * s }, i);
  },

  inverse(p: Vec2, i: CameraIntrinsics): UndistortResult {
    const thetaD = Math.hypot(p.x, p.y);
    if (thetaD < EPS) return { x: p.x, y: p.y, valid: true };

    // Remove RAD_TAN distortion in angle space via 2D Newton.
    const uu = _radTanRemoveDistortion2D(p, i);
    if (!uu.valid) {
      return { x: p.x, y: p.y, valid: false };
    }

    // NormalFromFisheye (fisheye angle → pinhole), guarding the domain.
    const theta = Math.hypot(uu.x, uu.y);
    if (!(theta >= 0) || !Number.isFinite(theta) || theta >= FISHEYE_MAX_THETA) {
      return { x: uu.x, y: uu.y, valid: false };
    }
    if (theta < FISHEYE_CENTER_EPS) {
      return { x: uu.x, y: uu.y, valid: true };
    }
    const scale = Math.tan(theta) / theta;
    return { x: uu.x * scale, y: uu.y * scale, valid: true };
  },
};

// ── 'division' strategy ───────────────────────────────────────────────────────
// Implements COLMAP's one-parameter division model (SIMPLE_DIVISION id=12 and
// DIVISION id=13). Both share the same closed-form forward/inverse; SIMPLE_DIVISION
// just sets fx=fy=f. The distortion coefficient is `intrinsics.kDiv` (mapped
// from the `k` parameter by getCameraIntrinsics via the 'division' projectionClass).
//
// Forward (undistorted → distorted), COLMAP ImgFromCam for division model (w=1):
//   rho2 = p.x²+p.y²
//   disc2 = 1 - 4·rho2·kDiv
//   if disc2 < 0: outside valid domain, fall back to identity
//   r = 2 / (1 + sqrt(disc2))
//   distorted = r·p
//
// Inverse (distorted → undistorted), COLMAP CamFromImg for division model (w=1):
//   denom = 1 + kDiv·(d.x²+d.y²)
//   undistorted = d / denom
//   if denom <= 0 → distorted point at/past the model horizon (valid: false)
//
// These are exact mathematical inverses (verified by the round-trip test).

const divisionStrategy: DistortionStrategy = {
  forward(p: Vec2, i: CameraIntrinsics): Vec2 {
    const rho2 = p.x * p.x + p.y * p.y;
    const disc2 = 1 - 4 * rho2 * i.kDiv;
    if (disc2 < 0) return { x: NaN, y: NaN }; // outside valid domain; return invalid coord instead of identity
    const r = 2 / (1 + Math.sqrt(disc2));
    return { x: r * p.x, y: r * p.y };
  },

  inverse(d: Vec2, i: CameraIntrinsics): UndistortResult {
    const r2 = d.x * d.x + d.y * d.y;
    const denom = 1 + i.kDiv * r2;
    // Domain guard: for barrel distortion (kDiv < 0) denom vanishes at the horizon
    // radius r_d = 1/√|kDiv| and turns negative beyond it — the inverse would then
    // return Inf / sign-flipped coords. Such distorted points have no flat-plane
    // pre-image, so mark them invalid (mirroring EUCM/FOV domain-edge behavior).
    if (denom <= 0) {
      return { x: d.x, y: d.y, valid: false };
    }
    return { x: d.x / denom, y: d.y / denom, valid: true };
  },
};

// ── 'eucm' strategy ───────────────────────────────────────────────────────────
// Extended Unified Camera Model (COLMAP id=16, params: fx,fy,cx,cy,alpha,beta).
//
// Forward (undistorted pinhole → distorted), COLMAP ImgFromCam with w=1:
//   den = alpha * sqrt(beta*(x²+y²) + 1) + (1 - alpha)
//   distorted = { x/den, y/den }
//
// Inverse (distorted → undistorted), COLMAP CamFromImg (exact closed form):
//   r2 = m.x²+m.y²
//   gamma = 1 - alpha
//   radicand = 1 - (2·alpha−1)·beta·r2
//   if radicand < 0 → ray beyond EUCM FOV (valid: false)
//   helperDen = alpha·sqrt(radicand) + gamma
//   helper = (1 - alpha²·beta·r2) / helperDen
//   if !(helper > 0) → invalid (rejects helper ≤ 0 AND the NaN singularity below)
//   undistorted = { m.x/helper, m.y/helper }

const eucmStrategy: DistortionStrategy = {
  forward(p: Vec2, i: CameraIntrinsics): Vec2 {
    const r2 = p.x * p.x + p.y * p.y;
    const den = i.alpha * Math.sqrt(i.beta * r2 + 1) + (1 - i.alpha);
    // den > 0 for valid EUCM params (alpha in (0,1], beta ≥ 0)
    return { x: p.x / den, y: p.y / den };
  },

  inverse(m: Vec2, i: CameraIntrinsics): UndistortResult {
    const r2 = m.x * m.x + m.y * m.y;
    const gamma = 1 - i.alpha;
    const radicand = 1 - (2 * i.alpha - 1) * i.beta * r2;
    if (radicand < 0) {
      return { x: m.x, y: m.y, valid: false }; // ray beyond the EUCM FOV
    }
    const helperDen = i.alpha * Math.sqrt(radicand) + gamma;
    const helper = (1 - i.alpha * i.alpha * i.beta * r2) / helperDen;
    // NaN-safe rejection. At alpha=1, |m|=1/√beta the radicand is exactly 0 (so it
    // passes the `< 0` guard above) and helperDen = alpha·√0 + (1−alpha) = 0, making
    // helper = 0/0 = NaN. `helper <= 0` is false for NaN, so the old guard leaked a
    // {NaN, NaN, valid:true} result. `!(helper > 0)` rejects NaN, 0 and negatives.
    if (!(helper > 0)) {
      return { x: m.x, y: m.y, valid: false };
    }
    return { x: m.x / helper, y: m.y / helper, valid: true };
  },
};

// ── identity strategy (used for 'none', stubs, and 'spherical') ───────────────

const identityStrategy: DistortionStrategy = {
  forward(p: Vec2): Vec2 { return { x: p.x, y: p.y }; },
  inverse(d: Vec2): UndistortResult { return { x: d.x, y: d.y, valid: true }; },
};

// ── strategy table ────────────────────────────────────────────────────────────

export const DISTORTION_STRATEGIES: Record<ProjectionClass, DistortionStrategy> = {
  'none': identityStrategy,
  'perspective-radial': perspectiveRadialStrategy,
  'fov': fovStrategy,
  'fisheye': fisheyeStrategy,
  'fisheye-radtan': fisheyeRadTanStrategy,
  'division': divisionStrategy,
  'eucm': eucmStrategy,
  // Spherical (equirectangular) has no flat-plane undistortion step.
  'spherical': identityStrategy,
};

// ── public API ────────────────────────────────────────────────────────────────

export function distortNormalized(p: Vec2, i: CameraIntrinsics, modelId: CameraModelId): Vec2 {
  return DISTORTION_STRATEGIES[getCameraModelProjectionClass(modelId)].forward(p, i);
}

export function undistortNormalized(p: Vec2, i: CameraIntrinsics, modelId: CameraModelId): UndistortResult {
  return DISTORTION_STRATEGIES[getCameraModelProjectionClass(modelId)].inverse(p, i);
}
