import { pluralize } from '../textFormat.js'
// Staged self-calibration schedule (WS2). Which shared intrinsic terms bundle
// adjustment is allowed to refine depends on how well the model constrains them:
// distortion is barely observable on a thin 2–3 view model, and higher-order radial
// terms (k2, k3) or a floating principal point overfit to a small/noisy set. So the
// terms are unlocked as the model grows.
//
// This is the schedule for the `auto` self-cal mode only. During incremental
// registration the interim/rescue BA solves the base 'f,k1' (distortion just barely
// identifiable once a few cameras are in — see register.js distortionCalMinCams) and
// adds the radial k2 / k3 at their gates (`registrationRadialTerms`); the *post-filter*
// passes escalate via `stagedSelfCalTerms` below as the camera and observation counts
// clear each gate, adding the principal point and decentring. An explicit user refine string (anything other
// than 'auto') bypasses staging entirely and is used verbatim.
//
// Co-located defaults (tuning.js points here rather than duplicating them): the gates
// are deliberately conservative — a term that overfits corrupts the whole calibration.

export const SELF_CAL_STAGE_DEFAULTS = {
  k2MinCams: 8,
  k2MinObs: 10_000, // add k2 once the model is well populated
  cxcyMinCams: 10, // add principal point once many cameras constrain it
  // Brown's decentring terms p1, p2 come with the principal point: a decentred lens
  // shifts the image much as a moved principal point does, so the two are only told
  // apart together, on the same well-populated model. A fisheye group has none (the
  // crate pins them there).
  k3MinCams: 20,
  k3MinObs: 30_000, // add k3 only on a large, well-observed model
  // Few dense frames: k2 and k3 also unlock from 3 cameras when the model carries their
  // observation totals and each camera holds this many on average. The camera counts
  // above stand in for the real condition, the same points seen at many image radii
  // (see Distortion identifiability below); a strip of four satellite or film frames
  // carries tens of thousands of observations per frame, more than a block of twenty
  // photos, and was held to k1. The principal point keeps its camera gate: over a short
  // strip it trades with the photos' attitude.
  denseObsPerCam: 5_000,
  // k4 exists only on a four-term (Kannala–Brandt, OPENCV_FISHEYE) lens. It is the θ⁸
  // term: at 75° (θ = 1.31) θ⁸ ≈ 8.7 against θ⁶ ≈ 5.0, so on its own it trades
  // almost one for one with k3. It is added only on a pass AFTER one that already
  // refined k3 (k1–k3 have settled; k4 then fits what they leave), and at the k3 gates.
  k4MinCams: 20,
  k4MinObs: 30_000,
}

// The base terms solved during registration (interim / rescue BA) and the floor the
// post-filter staging escalates from.
export const SELF_CAL_BASE_TERMS = 'f,k1'

// Whether a starting focal is a measurement (EXIF, the sensor table, a calibration or the
// fiducials) rather than resolveK's default field-of-view guess, also when the pair
// geometry refined that guess (focalFromPairs.js keeps the 'default FOV' prefix).
export function focalIsMeasured(source) {
  return !!source && !String(source).startsWith('default')
}

// The terms an interim bundle adjustment refines during registration. With
// `holdFocal`, a measured focal stays where the metadata put it and only the lens terms
// are solved: a block of nadir photos over flat ground cannot tell the focal from the
// flying height, and with k1 the only lens term the focal also takes up the lens's k2.
// The post-filter passes free it again, on the whole model.
export function registrationTerms(mode, { holdFocal = false } = {}) {
  if (!holdFocal || mode === 'none') return mode
  const kept = String(mode)
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t && t !== 'f')
  return kept.length ? kept.join(',') : 'none'
}

// The radial terms the bundle adjustments during registration add to a mode that solves
// k1, under the Auto schedule: k2, then k3, at the same gates as the post-filter passes,
// up to `upTo` ('k1' adds none). With k1 alone, a lens with a strong k2 of the opposite
// sign is fitted with a k1 well short of its own, and the photos are placed with that
// lens; the passes after registration correct the lens but not the shape the block took.
// The principal point and decentring stay with the post-filter passes: over a growing
// strip they trade with the photos' attitude.
export function registrationRadialTerms(mode, { nCams, nObs }, upTo = 'k1', cfg = SELF_CAL_STAGE_DEFAULTS) {
  const terms = String(mode)
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
  if (!terms.includes('k1')) return mode
  const c = { ...SELF_CAL_STAGE_DEFAULTS, ...cfg }
  const want = upTo === 'k3' ? 2 : upTo === 'k2' ? 1 : 0
  if (want >= 1 && !terms.includes('k2') && radialUnlocked(nCams, nObs, c.k2MinCams, c.k2MinObs, c)) {
    terms.push('k2')
    if (want >= 2 && !terms.includes('k3') && radialUnlocked(nCams, nObs, c.k3MinCams, c.k3MinObs, c)) terms.push('k3')
  }
  return terms.join(',')
}

// Resolve the refine-terms string for a post-filter BA pass under the `auto` schedule.
// Order is fixed (f, cxcy, p, k1, k2, k3, k4) but the crate's bitmask parser is order-free.
//   lensTerms  — the most self-calibratable k terms any camera's lens has (4 for a
//                four-term fisheye; 0 for the pinhole + Brown residual, which has no k4)
//   k3Settled  — an earlier pass of this run already refined k3
export function stagedSelfCalTerms({ nCams, nObs, lensTerms = 0, k3Settled = false }, cfg = SELF_CAL_STAGE_DEFAULTS) {
  const c = { ...SELF_CAL_STAGE_DEFAULTS, ...cfg }
  const terms = ['f']
  if (nCams >= c.cxcyMinCams) terms.push('cxcy', 'p')
  terms.push('k1')
  if (radialUnlocked(nCams, nObs, c.k2MinCams, c.k2MinObs, c)) terms.push('k2')
  const k3 = radialUnlocked(nCams, nObs, c.k3MinCams, c.k3MinObs, c)
  if (k3) terms.push('k3')
  if (k4Applies(lensTerms) && k3 && k3Settled && nCams >= c.k4MinCams && nObs >= c.k4MinObs) terms.push('k4')
  return terms.join(',')
}

const k4Applies = (lensTerms) => lensTerms >= 4

// A radial term's gate: enough cameras and observations, or (few dense frames) the same
// observations from at least DISTORTION_IDENT_DEFAULTS.minCams cameras at denseObsPerCam each.
function radialUnlocked(nCams, nObs, minCams, minObs, c) {
  if (nObs < minObs) return false
  if (nCams >= minCams) return true
  return nCams >= DISTORTION_IDENT_DEFAULTS.minCams && nObs / nCams >= c.denseObsPerCam
}

// ── Distortion identifiability ──────────────────────────────────────────────
// Camera count is a proxy, not the condition. What actually separates a radial
// coefficient from point depth is seeing the SAME 3D point from several viewpoints
// at different image radii: a 2-view track can absorb any radial shift into its
// depth and still fit perfectly, so a model built from 2-view tracks lets BA
// "converge" on whatever the noise prefers no matter how many cameras it has.
//
// Observed 2026-07-24 (CA…V, 5 cameras — well clear of the old `nCams < 3` floor):
// 715 ×2-view, 83 ×3-view, 0 ×4+-view tracks, and k1 flipped sign between the two
// post-filter passes (+0.02574 → −0.02048), each fold physically moving the
// keypoints ~20px. A fold is destructive, so refusing to fit noise beats folding it.
export const DISTORTION_IDENT_DEFAULTS = {
  minCams: 3, // below this nothing is identifiable (incl. focal)
  minMultiViewFrac: 0.15, // ≥3-view tracks as a share of all tracks…
  minMultiViewTracks: 200, // …or enough of them outright, on a big sparse model
}

// Can this model's geometry identify radial distortion?
//   { nCams, nTracks, nMultiViewTracks }  — multi-view = tracks with ≥3 views
// Returns { ok, scope, reason }: scope 'all' ⇒ refine nothing (too few cameras to
// identify even focal), 'distortion' ⇒ drop the radial terms but keep refining f
// (and cx,cy), which stay observable from camera geometry alone. The fraction and
// the absolute count are OR'd: a large model with a low multi-view *share* still
// carries plenty of constraining tracks in absolute terms.
export function distortionIdentifiable({ nCams, nTracks, nMultiViewTracks }, cfg = DISTORTION_IDENT_DEFAULTS) {
  const c = { ...DISTORTION_IDENT_DEFAULTS, ...cfg }
  if (nCams < c.minCams) {
    return {
      ok: false,
      scope: 'all',
      reason: `${pluralize(nCams, 'camera')} cannot identify intrinsics (a 2-view model hides distortion in its points)`,
    }
  }
  const frac = nTracks > 0 ? nMultiViewTracks / nTracks : 0
  if (frac >= c.minMultiViewFrac || nMultiViewTracks >= c.minMultiViewTracks)
    return { ok: true, scope: null, reason: null }
  return {
    ok: false,
    scope: 'distortion',
    reason:
      `only ${nMultiViewTracks}/${nTracks} tracks (${(100 * frac).toFixed(1)}%) span ≥3 views ` +
      `— a 2-view track absorbs any radial coefficient into its depth, so k1 would fit noise ` +
      `(needs ≥${(100 * c.minMultiViewFrac).toFixed(0)}% or ≥${c.minMultiViewTracks} such tracks)`,
  }
}

// Drop the lens terms (radial k1–k4 and decentring p) from a refine string, keeping
// f / cx,cy. Returns 'none' if nothing identifiable is left.
export function withoutDistortionTerms(refineMode) {
  const kept = String(refineMode)
    .split(',')
    .map((s) => s.trim())
    .filter((t) => t && !/^(k[1-4]|p)$/.test(t))
  return kept.length ? kept.join(',') : 'none'
}

// Human-readable note on which terms are deferred and why, for the run log.
export function stagedSelfCalDeferred(
  { nCams, nObs, lensTerms = 0, k3Settled = false },
  cfg = SELF_CAL_STAGE_DEFAULTS,
) {
  const c = { ...SELF_CAL_STAGE_DEFAULTS, ...cfg }
  const out = []
  if (nCams < c.cxcyMinCams) out.push(`cx,cy and p1,p2 (needs ≥${c.cxcyMinCams} cams, have ${nCams})`)
  const dense = `, or ≥${c.denseObsPerCam} obs a camera`
  if (!radialUnlocked(nCams, nObs, c.k2MinCams, c.k2MinObs, c))
    out.push(`k2 (needs ≥${c.k2MinObs} obs and ≥${c.k2MinCams} cams${dense}; have ${nCams}/${nObs})`)
  const k3 = radialUnlocked(nCams, nObs, c.k3MinCams, c.k3MinObs, c)
  if (!k3) out.push(`k3 (needs ≥${c.k3MinObs} obs and ≥${c.k3MinCams} cams${dense}; have ${nCams}/${nObs})`)
  if (k4Applies(lensTerms)) {
    if (!(nCams >= c.k4MinCams && nObs >= c.k4MinObs))
      out.push(`k4 (needs ≥${c.k4MinCams} cams & ≥${c.k4MinObs} obs, have ${nCams}/${nObs})`)
    else if (!(k3 && k3Settled)) out.push('k4 (waits for a pass that has refined k3)')
  }
  return out
}
