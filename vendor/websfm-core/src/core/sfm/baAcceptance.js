// ── Interim bundle-adjustment acceptance (pure) ───────────────────────────────
// The crate's Levenberg–Marquardt descends a Huber-robustified cost (bundle.rs
// `robust_cost`, δ = 2.5 × median residual), but reports PLAIN RMS before and after.
// Judging a solve by plain RMS rejects correct solves: down-weighting outliers is
// exactly what a robust BA is for, and it lets those outliers drift further, so plain
// RMS can rise while the objective falls. Each rejection kept the pre-BA state — newly
// registered cameras unrefined, bad points in place — and on South Building the next
// interim BAs started from RMS 185 / 902 / 220 px (MAT-15/16).
//
// So compare both states under ONE robust cost: the Huber loss at a single δ taken
// from the pre-BA residuals (the crate re-derives δ per iteration; a fixed δ is what
// makes before and after comparable). The projection mirrors bundle/camera.rs `project_full`
// (pinhole + radial k1..k3 on normalised coordinates, or — for a K carrying
// `fisheye: true` — the Kannala–Brandt lens in recorded pixels). A projection behind
// or on the camera costs δ², as in the crate.

import { isObservationList } from './baObservations.js'
import { projectRollingShutter } from './geometry.js'

/**
 * @param {{R:number[][], t:number[]}} cam
 * @param {{fx:number, fy:number, cx:number, cy:number, k1?:number, k2?:number, k3?:number, k4?:number, fisheye?:boolean}} K
 * @param {{x:number, y:number, z:number}} p
 */
export function projectFull(cam, K, p) {
  return projectFullXYZ(cam, K, p.x, p.y, p.z)
}

/** projectFull for a point given as coordinates; through a rolling shutter for a
 * camera carrying `rs` (geometry.js projectRollingShutter). */
export function projectFullXYZ(cam, K, x, y, z) {
  const first = projectFullGlobal(cam, K, x, y, z)
  if (!first || !(cam.rs?.h > 0)) return first
  const p = projectRollingShutter(cam.rs, x, y, z, { u: first.x, v: first.y }, (a, b, c) => {
    const q = projectFullGlobal(cam, K, a, b, c)
    return q && { u: q.x, v: q.y }
  })
  return p && { x: p.u, y: p.v }
}

function projectFullGlobal(cam, K, x, y, z) {
  const { R, t } = cam
  const xc = R[0][0] * x + R[0][1] * y + R[0][2] * z + t[0]
  const yc = R[1][0] * x + R[1][1] * y + R[1][2] * z + t[1]
  const zc = R[2][0] * x + R[2][1] * y + R[2][2] * z + t[2]
  if (Math.abs(zc) < 1e-9) return null
  const a = xc / zc,
    b = yc / zc
  const r2 = a * a + b * b
  let d
  if (K.fisheye) {
    // θd/r with θ = atan r — bundle/camera.rs `lens_factor`, its on-axis limit included.
    const r = Math.sqrt(r2),
      th = Math.atan(r),
      t2 = th * th
    d =
      r2 < 1e-16 ? 1 : (th * (1 + t2 * ((K.k1 ?? 0) + t2 * ((K.k2 ?? 0) + t2 * ((K.k3 ?? 0) + t2 * (K.k4 ?? 0)))))) / r
  } else {
    const r4 = r2 * r2
    d = 1 + (K.k1 ?? 0) * r2 + (K.k2 ?? 0) * r4 + (K.k3 ?? 0) * r4 * r2
    // Brown's decentring terms (OpenCV's p1, p2; bundle.rs distort_norm).
    const p1 = K.p1 ?? 0,
      p2 = K.p2 ?? 0
    let xd = a * d,
      yd = b * d
    if (p1 || p2) {
      xd += 2 * p1 * a * b + p2 * (r2 + 2 * a * a)
      yd += p1 * (r2 + 2 * b * b) + 2 * p2 * a * b
    }
    // The frame's affinity and non-orthogonality (bundle/camera.rs frame_u).
    const b1 = K.b1 ?? 0,
      b2 = K.b2 ?? 0
    if (p1 || p2 || b1 || b2) return { x: (K.fx + b1) * xd + b2 * yd + K.cx, y: K.fy * yd + K.cy }
  }
  return { x: K.fx * a * d + K.cx, y: K.fy * b * d + K.cy }
}

const obsCount = (observations) => (isObservationList(observations) ? observations.n : observations.length)

// The reference weight of the error in σ units (bundle/problem.rs reference_weight): the
// median of the observations' axis weights; null when they are all equal (the error is
// then plain pixels, as the solve measures it too).
function referenceWeight({ n, wx, wy }) {
  if (!wx || !wy || !n) return null
  const w0 = wx[0]
  let same = true
  for (let i = 0; i < n && same; i++) same = wx[i] === w0 && wy[i] === w0
  if (same) return null
  const ws = new Float64Array(2 * n)
  ws.set(wx.subarray(0, n))
  ws.set(wy.subarray(0, n), n)
  ws.sort()
  return ws[n]
}

// Each observation's error: in pixels, or with `sigmaUnits` in its own σ, √((wx/w₀)·dx² +
// (wy/w₀)·dy²), as the solve's robust loss reads it (bundle/model.rs `sig`).
function residuals(state, observations, sigmaUnits = false) {
  const n = obsCount(observations)
  const out = new Float64Array(n)
  if (isObservationList(observations)) {
    const { cam, pt, x, y, wx, wy } = observations
    const w0 = sigmaUnits ? referenceWeight(observations) : null
    const flat = state.points instanceof Float64Array ? state.points : null
    for (let i = 0; i < n; i++) {
      const j = pt[i]
      const q = flat
        ? projectFullXYZ(state.cams[cam[i]], state.Ks[cam[i]], flat[3 * j], flat[3 * j + 1], flat[3 * j + 2])
        : projectFull(state.cams[cam[i]], state.Ks[cam[i]], state.points[j])
      if (!q) out[i] = NaN
      else if (w0) out[i] = Math.sqrt(((q.x - x[i]) ** 2 * wx[i] + (q.y - y[i]) ** 2 * wy[i]) / w0)
      else out[i] = Math.hypot(q.x - x[i], q.y - y[i])
    }
    return out
  }
  for (let i = 0; i < n; i++) {
    const o = observations[i]
    const q = projectFull(state.cams[o.camIdx], state.Ks[o.camIdx], state.points[o.ptIdx])
    out[i] = q ? Math.hypot(q.x - o.x, q.y - o.y) : NaN
  }
  return out
}

// The crate's losses (bundle/model.rs `Loss`) for one pixel error e at threshold d.
const LOSSES = {
  'huber': (e, d) => (e <= d ? e * e : 2 * d * e - d * d),
  'cauchy': (e, d) => d * d * Math.log1p((e * e) / (d * d)),
  'geman-mcclure': (e, d) => (d * d * e * e) / (d * d + e * e),
}

/**
 * Compare a pre- and post-BA state under one robust cost: Huber, or the loss the solve
 * descended (`loss`, SFM_TUNING.baPreFilterLoss).
 *
 * @param {object} o
 * @param {{cams:Array, Ks:Array, points:Array|Float64Array}} o.before  points: [{x,y,z}] or flat xyz
 * @param {{cams:Array, Ks:Array, points:Array}} o.after
 * @param {{camIdx:number, ptIdx:number, x:number, y:number}[] | object} o.observations  records or an ObservationList
 * @param {string} [o.loss]  'huber' (default), 'cauchy' or 'geman-mcclure'
 * @param {boolean} [o.sigmaUnits]  the error in each observation's own σ, as the solve
 *   read it (SolverOpts sigma_units); needs an ObservationList with weights
 * @returns {{ delta:number, before:number, after:number, improved:boolean }}
 *   `before`/`after` are RMS-equivalent (sqrt of mean Huber cost), in px (σ units with
 *   `sigmaUnits` and unequal weights).
 */
export function compareRobustCost({ before, after, observations, loss = 'huber', sigmaUnits = false }) {
  const rho = LOSSES[loss] ?? LOSSES.huber
  const cost = (e, d) => (Number.isNaN(e) ? d * d : rho(e, d))
  const eb = residuals(before, observations, sigmaUnits)
  const ea = residuals(after, observations, sigmaUnits)
  const finite = [...eb].filter((e) => Number.isFinite(e)).sort((x, y) => x - y)
  const med = finite.length ? finite[Math.floor(finite.length / 2)] : 1
  const delta = Math.max(1, 2.5 * med)
  let cb = 0,
    ca = 0
  const nObs = obsCount(observations)
  for (let i = 0; i < nObs; i++) {
    cb += cost(eb[i], delta)
    ca += cost(ea[i], delta)
  }
  const n = Math.max(1, nObs)
  const b = Math.sqrt(cb / n),
    a = Math.sqrt(ca / n)
  return { delta, before: b, after: a, improved: a <= b }
}

/**
 * What a guarded solve without survey constraints does with its result, judged by the
 * robust cost it descended before the plain RMS: 'kept' when the plain RMS did not rise or
 * the robust cost fell (however little the plain RMS rose: a solve that lowered its own
 * cost was paid for, and its gross points moved, not its fit), 'converged' when the robust
 * cost did not fall and the plain RMS rose by less than `noOpPx` (a re-solve of a
 * converged model ticking up by rounding), else 'rejected'.
 *
 * @param {{ rmsBefore:number, rmsAfter:number, robust?:{improved:boolean}|null, noOpPx?:number }} o
 *   `robust`: compareRobustCost of the two states; needed only when the plain RMS rose
 * @returns {'kept'|'converged'|'rejected'}
 */
export function solveVerdict({ rmsBefore, rmsAfter, robust = null, noOpPx = 0.01 }) {
  if (!(rmsAfter > rmsBefore) || robust?.improved) return 'kept'
  return rmsAfter - rmsBefore < noOpPx ? 'converged' : 'rejected'
}
