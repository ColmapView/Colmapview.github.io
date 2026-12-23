// Pre-commit plausibility guard for bundle-adjustment self-calibration.
//
// BA cost alone is not a sufficient acceptance test for intrinsics: on a thin block,
// points can absorb a bad focal/distortion solution while reprojection RMS falls. The
// sparse pipeline folds accepted distortion into every keypoint, so validation must run
// before cameras, points, Kmap, or keypoints are mutated.

import { distortNormalized } from './distortion.js'
import { centredPrincipalPoint } from '../imageFrame.js'

const finite = (v) => Number.isFinite(v)

export const SELF_CAL_GUARD_DEFAULTS = {
  maxFocalStepFrac: 0.25, // one BA pass may not move focal by more than 25%
  maxFocalNominalFrac: 0.35, // nor end >35% from the ingest/EXIF focal
  maxPrincipalOffsetFrac: 0.1, // principal point must remain within 10% of image size of centre
  maxCornerShiftFrac: 0.25, // lens displacement at a corner (radial + decentring), relative to image diagonal
  // Decentring p1, p2: real lenses are ~1e-4 (an RTK drone's 0.00019 / −0.00006). They
  // free with the principal point, earlier than k3, where the two trade off; 0.1 moves a
  // 4000×3000 corner by 876 px and still passed the radial-only corner check.
  maxDecentring: 0.01,
  // The frame's affinity and non-orthogonality b1, b2 as a share of the focal: a real
  // frame's are a few pixels on a focal of thousands (~0.1%); more is a solve trading them
  // against the poses of a weak block.
  maxFrameAffinityFrac: 0.02,
  // When the starting focal is resolveK's default-FOV guess (fx = max(w,h): no EXIF focal,
  // no sensor format), that "nominal" is not evidence. A 153 mm lens on a 230 mm film
  // frame sits 33% below it, an 88 mm super-wide 62%. The 25% / 35% bounds above rejected
  // the focal pre-solve that exists for exactly this case (CA213732V strip: a 29.9% step,
  // fx stuck at the guess; VERIFICATION SFM-12). A guessed focal gets these instead,
  // i.e. fx may end anywhere in [0.3, 1.7] × the guess.
  maxGuessFocalStepFrac: 0.6,
  maxGuessFocalNominalFrac: 0.7,
  // A fisheye's whole lens is refined, not a residual on top of a calibration: one pass
  // may move its recorded radius by up to this share of the image diagonal at any ray
  // inside the frame. Equidistant → a real action-camera lens is ~5%.
  maxFisheyeShiftFrac: 0.1,
}

// θd(θ) = θ·(1 + k1θ² + k2θ⁴ + k3θ⁶ + k4θ⁸) and its slope (distortion.js, bundle.rs).
const thetaD = (k, th) => {
  const t2 = th * th
  return th * (1 + t2 * ((k.k1 || 0) + t2 * ((k.k2 || 0) + t2 * ((k.k3 || 0) + t2 * (k.k4 || 0)))))
}
const thetaDSlope = (k, th) => {
  const t2 = th * th
  return 1 + t2 * (3 * (k.k1 || 0) + t2 * (5 * (k.k2 || 0) + t2 * (7 * (k.k3 || 0) + t2 * 9 * (k.k4 || 0))))
}

// A proposed fisheye lens must stay invertible out to the farthest recorded corner —
// θd(θ) rising until it reaches that radius, before θ = π (no lens sees behind
// itself) — and may not move any in-frame ray by more than maxFisheyeShiftFrac of the
// diagonal from the lens it replaces.
function checkFisheye(before, proposed, width, height, maxShiftFrac) {
  let rObs = 0
  for (const [x, y] of [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ]) {
    rObs = Math.max(rObs, Math.hypot((x - proposed.cx) / proposed.fx, (y - proposed.cy) / proposed.fy))
  }
  const steps = 512
  let thCorner = null
  for (let i = 1; i <= steps; i++) {
    const th = (i / steps) * Math.PI
    if (!(thetaDSlope(proposed, th) > 0)) break
    if (thetaD(proposed, th) >= rObs) {
      thCorner = th
      break
    }
  }
  if (thCorner == null)
    return { ok: false, code: 'fisheye-fold', reason: 'fisheye lens curve folds before the image corner' }
  let maxShift = 0
  for (let i = 1; i <= 64; i++) {
    const th = (i / 64) * thCorner
    maxShift = Math.max(maxShift, Math.abs(thetaD(proposed, th) - thetaD(before, th)) * proposed.fx)
  }
  const frac = maxShift / Math.hypot(width, height)
  if (frac > maxShiftFrac) {
    return {
      ok: false,
      code: 'fisheye-shift',
      reason: `fisheye lens moved a ray ${(100 * frac).toFixed(1)}% of the image diagonal, beyond the ${(100 * maxShiftFrac).toFixed(0)}% limit`,
    }
  }
  return null
}

function radialScale(k, r2) {
  return 1 + (k.k1 || 0) * r2 + (k.k2 || 0) * r2 * r2 + (k.k3 || 0) * r2 * r2 * r2
}

// The fold maps OBSERVED (distorted) keypoints to ideal ones, so the forward curve
// f(r) = r·s(r²) must rise monotonically until it reaches the observed corner
// radius — otherwise no inverse exists there and the fold moves corner keypoints to
// garbage. Evaluating s at the corner as if it were an IDEAL radius (the check
// below) misses this: it accepted k1 down to ≈ −0.7 at a 4000×3000 / f=3000
// corner, where an inverse stops existing near k1 ≈ −0.21.
function invertibleTo(k, rObs) {
  const k1 = k.k1 || 0,
    k2 = k.k2 || 0,
    k3 = k.k3 || 0
  const steps = 512,
    rMax = 4 * rObs
  for (let i = 1; i <= steps; i++) {
    const r = (i / steps) * rMax,
      r2 = r * r
    if (!(1 + r2 * (3 * k1 + r2 * (5 * k2 + r2 * 7 * k3)) > 0)) return false // f'(r) ≤ 0: the curve folds
    if (r * radialScale(k, r2) >= rObs) return true
  }
  return false
}

/**
 * Validate one proposed shared-intrinsics update.
 * Returns a stable plain diagnostic suitable for the run summary.
 */
export function validateSelfCalUpdate({ before, proposed, nominalFx, width, height, focalIsGuess = false }, opts = {}) {
  const c = { ...SELF_CAL_GUARD_DEFAULTS, ...opts }
  const maxStep = focalIsGuess ? c.maxGuessFocalStepFrac : c.maxFocalStepFrac
  const maxNominal = focalIsGuess ? c.maxGuessFocalNominalFrac : c.maxFocalNominalFrac
  const nominalName = focalIsGuess ? 'the default-FOV guess' : 'nominal'
  const fail = (reason, code) => ({ ok: false, code, reason })
  if (!before || !proposed || !finite(proposed.fx) || !finite(proposed.fy) || proposed.fx <= 0 || proposed.fy <= 0) {
    return fail('self-calibration returned non-finite or non-positive focal values', 'invalid-focal')
  }

  const stepFrac = before.fx > 0 ? Math.abs(proposed.fx - before.fx) / before.fx : 0
  // The step bound stops a runaway from the nominal focal, so a step back towards it is
  // no runaway, however large: a focal that drifted while the model was small must be
  // able to return (DJI P4 RTK, 2026-11-25: 3,648 → 2,505 px over the first 28 photos,
  // then every solve that moved it back by 31–35 % was refused, and the bent model kept).
  const towardNominal = nominalFx > 0 && Math.abs(proposed.fx - nominalFx) < Math.abs(before.fx - nominalFx)
  if (stepFrac > maxStep && !towardNominal) {
    return fail(
      `focal step ${(100 * stepFrac).toFixed(1)}% exceeds the ${(100 * maxStep).toFixed(0)}% safety limit`,
      'focal-step',
    )
  }
  const nominalFrac = nominalFx > 0 ? Math.abs(proposed.fx - nominalFx) / nominalFx : 0
  if (nominalFrac > maxNominal) {
    return fail(
      `focal is ${(100 * nominalFrac).toFixed(1)}% from ${nominalName}, beyond the ${(100 * maxNominal).toFixed(0)}% safety limit`,
      'focal-nominal',
    )
  }

  if (width > 0 && height > 0) {
    if (!finite(proposed.cx) || !finite(proposed.cy)) {
      return fail('self-calibration returned a non-finite principal point', 'invalid-principal-point')
    }
    const centre = centredPrincipalPoint(width, height)
    const ox = Math.abs(proposed.cx - centre.cx) / width
    const oy = Math.abs(proposed.cy - centre.cy) / height
    if (Math.max(ox, oy) > c.maxPrincipalOffsetFrac) {
      return fail(
        `principal point moved ${(100 * Math.max(ox, oy)).toFixed(1)}% of the image size from centre`,
        'principal-point',
      )
    }

    if (proposed.fisheye) {
      const bad = checkFisheye(before, proposed, width, height, c.maxFisheyeShiftFrac)
      return bad ? fail(bad.reason, bad.code) : { ok: true, code: null, reason: null, stepFrac, nominalFrac }
    }

    const bFrac = Math.max(Math.abs(proposed.b1 || 0), Math.abs(proposed.b2 || 0)) / Math.abs(proposed.fx)
    if (!finite(bFrac) || bFrac > c.maxFrameAffinityFrac) {
      return fail(
        `frame affinity |b| ${(100 * bFrac).toFixed(2)}% of the focal exceeds the ${(100 * c.maxFrameAffinityFrac).toFixed(0)}% plausibility limit`,
        'affinity',
      )
    }
    const pMax = Math.max(Math.abs(proposed.p1 || 0), Math.abs(proposed.p2 || 0))
    if (!finite(pMax) || pMax > c.maxDecentring) {
      return fail(
        `decentring |p| ${pMax.toPrecision(2)} exceeds the ${c.maxDecentring} plausibility limit`,
        'decentring',
      )
    }

    // Check the proposed forward lens map at all four corners. A negative radial scale
    // folds the image; a very large displacement is almost always thin-block overfit.
    // The shift counts the decentring terms with the radial ones (bundle.rs distort_norm),
    // and the frame's b1, b2 (camera.rs frame_u: u moves by b1·xd + b2·yd).
    let maxShift = 0
    for (const [x, y] of [
      [0, 0],
      [width, 0],
      [0, height],
      [width, height],
    ]) {
      const nx = (x - proposed.cx) / proposed.fx
      const ny = (y - proposed.cy) / proposed.fy
      const r2 = nx * nx + ny * ny
      const scale = radialScale(proposed, r2)
      if (!finite(scale) || scale <= 0 || !invertibleTo(proposed, Math.sqrt(r2))) {
        return fail('radial curve folds or becomes non-finite before the image corner', 'radial-fold')
      }
      const [xd, yd] = distortNormalized(nx, ny, {
        k1: proposed.k1,
        k2: proposed.k2,
        k3: proposed.k3,
        p1: proposed.p1,
        p2: proposed.p2,
      })
      const du = (xd - nx) * proposed.fx + (proposed.b1 || 0) * xd + (proposed.b2 || 0) * yd
      maxShift = Math.max(maxShift, Math.hypot(du, (yd - ny) * proposed.fy))
    }
    const shiftFrac = maxShift / Math.hypot(width, height)
    if (!(shiftFrac <= c.maxCornerShiftFrac)) {
      return fail(
        `lens corner shift ${(100 * shiftFrac).toFixed(1)}% exceeds the ${(100 * c.maxCornerShiftFrac).toFixed(0)}% image-diagonal limit`,
        'radial-shift',
      )
    }
  }

  return { ok: true, code: null, reason: null, stepFrac, nominalFrac }
}
