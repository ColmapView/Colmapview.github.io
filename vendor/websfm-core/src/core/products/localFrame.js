// Local metric frame for georeferencing in a projected CRS. Pure, no proj4 —
// the caller supplies a grid→geographic callback once, when the frame is built;
// every later mapping is closed-form, so frames, workers and exporters need no
// projection library.
//
// Why: a 7-parameter similarity assumes both sides are Cartesian, but project
// grid coordinates are not. Grid E/N are scaled by the projection's point scale
// factor k (0.980 at 80°S, 0.973 at the pole in EPSG:3031, 1.0004 on a UTM
// edge) while ellipsoidal heights are not, and the grid ignores Earth curvature
// (a point 5 km away at the same height is ~2 m *below* the tangent plane).
// Fitting a similarity straight to grid+height therefore leaves model error that
// error-free control cannot remove: 2.2 m RMS on a 6 km block at 80°S, 7 m on
// 10 km at 85°S, with DEM relief compressed by k.
//
// A conformal projection is locally a similarity (scale k, rotation by the
// meridian convergence), so dividing out k about a site origin and restoring the
// curvature drop gives a Cartesian frame to within the variation of k across the
// block. The rotation is absorbed by the similarity itself.
//
// That first-order frame still left 6 cm (80°S, 6 km) to 18 cm (85°S, 10 km): k
// itself varies across the block (≈3.5e-5 over 5 km near the pole). For a conformal
// map the second-order term is fixed entirely by the gradient of log k (Cauchy–
// Riemann: log f' is analytic, so its derivative is ∂ₓlog k − i∂ᵧlog k). In complex
// grid-oriented coordinates, with u = ((E−e0) + i(N−n0))/k and ground ζ:
//     u = ζ + ½·c·ζ²,   c = k·(g_E − i·g_N),  g = ∇ log k  (per grid unit)
// solved exactly both ways: ζ = 2u / (1 + √(1 + 2cu)) (the cancellation-free root).
// What it leaves is third order and grows with the cube of the distance: ~1 cm at
// 10 km, 1 m at 50 km, 8 m at 100 km, in any CRS (the arc on the ground is not the
// chord in the tangent plane, and k's own curvature is not in the series).
//
// Height matters horizontally too: a point h above its foot sits on the foot's
// ellipsoid normal, which tilts by d/R away from the origin, so its tangent-frame
// horizontal position is ζ·(1 + h/R) — the grid only knows the foot. Over ±500 m of
// relief at 5 km that was ±0.4 m. The curvature drop is d²/(2R) at the foot.
//
// The exact frame: a block's extent given (`radius`), buildMetricFrame samples the
// CRS over twice that, takes each sample's foot and ellipsoid normal in the tangent
// frame at the origin (axes: grid east and north there, the normal up), and fits what
// the closed form misses with a Chebyshev polynomial in ζ (`fit`), of the lowest
// degree that leaves under 0.05 mm (the normal's part counted at 20 km of height).
// A point is then its foot plus h along its normal, as on the ellipsoid. A frame
// without `fit` (no extent given, or saved before it existed) maps as before.
//
//   frame  { e0, n0, k, R, gE?, gN?, fit? } — origin (grid units), point scale factor
//          at the origin, Gaussian mean radius (grid units), ∇log k (absent ⇒ 0), the
//          correction { L, deg, c: [foot x, y, z, normal x, y] } (Chebyshev
//          coefficients in ζ/L)
//   gridToLocal([E, N, h]) = foot(ζ) + h·normal(ζ); without fit
//                            [ζx·(1+h/R), ζy·(1+h/R), h − |ζ|²/(2R)]
//   localToGrid([x, y, u]) = its inverse (a fixed point that converges to machine
//                            precision in a few steps — the coupling is O(h/R)).
// Heights stay in the vertical unit of the CRS.

import { geodeticToEcef } from './tiles3d.js'
import { WGS84_A, WGS84_E2 } from '../constants.js'

// Second-order coefficient c = k·(g_E − i·g_N) as [re, im].
const coeff = (f) => [f.k * (f.gE || 0), -f.k * (f.gN || 0)]

// Principal √(a + ib). The imaginary part as b / (2·re): (|z| − a)/2 cancels to zero
// when b is small against a, which here it always is (the second-order term dropped).
function csqrt(a, b) {
  const r = Math.hypot(a, b)
  if (a >= 0) {
    const re = Math.sqrt((r + a) / 2)
    return [re, re > 0 ? b / (2 * re) : 0]
  }
  const im = Math.sqrt((r - a) / 2)
  return [Math.abs(b) / (2 * im), b < 0 ? -im : im]
}

// The foot's ground coordinate ζ of grid point p (the closed form, before height).
function footOf(p, f) {
  const ur = (p[0] - f.e0) / f.k,
    ui = (p[1] - f.n0) / f.k
  const [cr, ci] = coeff(f)
  // ζ = 2u / (1 + √(1 + 2cu))
  const [sr, si] = csqrt(1 + 2 * (cr * ur - ci * ui), 2 * (cr * ui + ci * ur))
  const dr = 1 + sr,
    di = si,
    dd = dr * dr + di * di
  return [(2 * (ur * dr + ui * di)) / dd, (2 * (ui * dr - ur * di)) / dd]
}

// ── The fitted correction ──
// Chebyshev terms T_i(sx)·T_j(sy), i + j ≤ deg, ordered by total degree.
const FIT_MAX_DEG = 8
const TX = new Float64Array(FIT_MAX_DEG + 1),
  TY = new Float64Array(FIT_MAX_DEG + 1)
function chebTerms(sx, sy, deg, out) {
  TX[0] = 1
  TY[0] = 1
  if (deg > 0) {
    TX[1] = sx
    TY[1] = sy
  }
  for (let n = 2; n <= deg; n++) {
    TX[n] = 2 * sx * TX[n - 1] - TX[n - 2]
    TY[n] = 2 * sy * TY[n - 1] - TY[n - 2]
  }
  let m = 0
  for (let t = 0; t <= deg; t++) for (let j = 0; j <= t; j++) out[m++] = TX[t - j] * TY[j]
  return m
}
const termCount = (deg) => ((deg + 1) * (deg + 2)) / 2
const CORR = new Float64Array(5)
const clamp1 = (v) => (v < -1 ? -1 : v > 1 ? 1 : v)
// The five coefficient lists interleaved term by term, built once per fit (the frame
// itself keeps plain arrays, so it saves and clones as data).
const PACKED = new WeakMap()
function packedOf(fit) {
  let pc = PACKED.get(fit)
  if (!pc) {
    const m = termCount(fit.deg)
    pc = new Float64Array(5 * m)
    for (let i = 0; i < m; i++) for (let q = 0; q < 5; q++) pc[5 * i + q] = fit.c[q][i]
    PACKED.set(fit, pc)
  }
  return pc
}
// The five corrections at ζ = (x, y): foot x, y, z and normal x, y. Beyond the fitted
// square they hold their edge value.
function correction(x, y, fit) {
  const deg = fit.deg,
    pc = packedOf(fit)
  const sx = clamp1(x / fit.L),
    sy = clamp1(y / fit.L)
  TX[0] = 1
  TY[0] = 1
  if (deg > 0) {
    TX[1] = sx
    TY[1] = sy
  }
  for (let n = 2; n <= deg; n++) {
    TX[n] = 2 * sx * TX[n - 1] - TX[n - 2]
    TY[n] = 2 * sy * TY[n - 1] - TY[n - 2]
  }
  let a0 = 0,
    a1 = 0,
    a2 = 0,
    a3 = 0,
    a4 = 0,
    o = 0
  for (let t = 0; t <= deg; t++)
    for (let j = 0; j <= t; j++, o += 5) {
      const w = TX[t - j] * TY[j]
      a0 += pc[o] * w
      a1 += pc[o + 1] * w
      a2 += pc[o + 2] * w
      a3 += pc[o + 3] * w
      a4 += pc[o + 4] * w
    }
  CORR[0] = a0
  CORR[1] = a1
  CORR[2] = a2
  CORR[3] = a3
  CORR[4] = a4
  return CORR
}

export function gridToLocal(p, f) {
  const [x, y] = footOf(p, f)
  if (f.fit) {
    const c = correction(x, y, f.fit)
    const nx = x / f.R + c[3],
      ny = y / f.R + c[4]
    const nz = Math.sqrt(1 - nx * nx - ny * ny),
      h = p[2]
    return [x + c[0] + h * nx, y + c[1] + h * ny, c[2] - (x * x + y * y) / (2 * f.R) + h * nz]
  }
  const lift = 1 + p[2] / f.R
  return [x * lift, y * lift, p[2] - (x * x + y * y) / (2 * f.R)]
}

export function localToGrid(p, f) {
  const out = [0, 0, 0]
  localToGridInto(p[0], p[1], p[2], f, out, 0)
  return out
}

/** localToGrid of (p0, p1, p2), written to out[o … o + 2]: no arrays per point. */
export function localToGridInto(p0, p1, p2, f, out, o) {
  const cr = f.k * (f.gE || 0),
    ci = -f.k * (f.gN || 0) // coeff(f)
  // Recover the foot ζ and the height h together: h = u + |ζ|²/(2R), ζ = (x,y)/(1+h/R).
  let h = p2,
    x = p0,
    y = p1
  for (let i = 0; i < (f.fit ? 1 : 6); i++) {
    const lift = 1 + h / f.R
    x = p0 / lift
    y = p1 / lift
    h = p2 + (x * x + y * y) / (2 * f.R)
  }
  if (f.fit) {
    // Refine on the fitted ellipsoid: h along the foot's normal, ζ by what is left
    // across it (a foot step moves the point by about 1 + h/R).
    for (let i = 0; i < 30; i++) {
      const c = correction(x, y, f.fit)
      const nx = x / f.R + c[3],
        ny = y / f.R + c[4]
      const nz = Math.sqrt(1 - nx * nx - ny * ny)
      const dx = p0 - x - c[0],
        dy = p1 - y - c[1],
        dz = p2 - c[2] + (x * x + y * y) / (2 * f.R)
      h = dx * nx + dy * ny + dz * nz
      const rx = dx - h * nx,
        ry = dy - h * ny,
        s = 1 + h / f.R
      x += rx / s
      y += ry / s
      // The step left after this one is ~1e-4 of it (the correction's slope).
      if (Math.abs(rx) + Math.abs(ry) <= 1e-7) break
    }
  }
  // u = ζ + ½cζ²
  const zr = x * x - y * y,
    zi = 2 * x * y
  const ur = x + 0.5 * (cr * zr - ci * zi),
    ui = y + 0.5 * (cr * zi + ci * zr)
  out[o] = f.e0 + f.k * ur
  out[o + 1] = f.n0 + f.k * ui
  out[o + 2] = h
}

// A precision matrix (inverse covariance) given in grid units, expressed in the
// local frame. x = J·g with J ≈ diag(1/k, 1/k, 1) (the curvature term's gradient is
// x/R ≈ 1e-3 at 6 km and negligible against survey σ), so P_local = Jᵀ⁻¹·P·J⁻¹ =
// D·P·D with D = diag(k, k, 1).
export function precisionToLocal(P, f) {
  if (!P) return P
  const d = [f.k, f.k, 1]
  return P.map((row, i) => row.map((v, j) => d[i] * v * d[j]))
}

// Gaussian mean radius of curvature √(M·N) at geodetic latitude φ, in metres.
export function gaussianRadius(latDeg) {
  const s = Math.sin((latDeg * Math.PI) / 180)
  const w = Math.sqrt(1 - WGS84_E2 * s * s)
  return Math.sqrt(((WGS84_A * (1 - WGS84_E2)) / (w * w * w)) * (WGS84_A / w))
}

/**
 * Build the frame at grid origin (e0, n0).
 *   toLonLat([x, y]) → [lonDeg, latDeg]   the CRS's inverse projection
 *   metresPerUnit                           metres per CRS linear unit (1 for m)
 * k is measured from probes ±`probe` grid units east and north (chord ≈ arc at
 * that distance), averaged — equal for a conformal projection.
 * `anisotropy` (the full frame only) is how far the scale differs between east, north
 * and the diagonal, relative: below 1e-7 in a conformal CRS (numerical noise), 0.2–0.7 %
 * in Web Mercator, about 2 % in an Albers or a Lambert azimuthal away from its centre.
 * Such a CRS is not locally a similarity, and no frame built from one k holds in it:
 * callers refuse above NON_CONFORMAL_LIMIT.
 * `radius` (grid units): how far the block reaches from the origin. Given, the frame
 * carries `fit`, the correction that makes it the exact tangent frame over twice that
 * (see the top of the file).
 * Returns null when the probes do not resolve (outside the projection's domain).
 */
export function buildMetricFrame(
  toLonLat,
  e0,
  n0,
  { metresPerUnit = 1, probe = 50, gradient = true, radius = null } = {},
) {
  const ecef = ([x, y]) => {
    const ll = toLonLat([x, y])
    return ll && Number.isFinite(ll[0]) && Number.isFinite(ll[1]) ? geodeticToEcef(ll[0], ll[1], 0) : null
  }
  const centre = toLonLat([e0, n0])
  if (!centre || !Number.isFinite(centre[1])) return null
  const span = (a, b) => {
    const pa = ecef(a),
      pb = ecef(b)
    return pa && pb ? Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]) : NaN
  }
  const gE = span([e0 - probe, n0], [e0 + probe, n0]),
    gN = span([e0, n0 - probe], [e0, n0 + probe])
  const ground = (gE + gN) / 2
  const k = (2 * probe * metresPerUnit) / ground
  const R = gaussianRadius(centre[1]) / metresPerUnit
  if (!(k > 0) || !Number.isFinite(k) || !(R > 0)) return null
  if (!gradient) return { e0, n0, k, R }
  const d = probe / Math.SQRT2
  const gD = span([e0 - d, n0 - d], [e0 + d, n0 + d])
  const anisotropy = Number.isFinite(gD) ? Math.max(Math.abs(gE / gN - 1), Math.abs(gD / ground - 1)) : 0
  // ∇log k by central differences over ±D grid units (k is smooth; D large enough
  // that the probe chords resolve the change, small enough to stay local).
  const D = 1000 / metresPerUnit
  const kAt = (x, y) => buildMetricFrame(toLonLat, x, y, { metresPerUnit, probe, gradient: false })?.k
  const kE1 = kAt(e0 + D, n0),
    kE0 = kAt(e0 - D, n0),
    kN1 = kAt(e0, n0 + D),
    kN0 = kAt(e0, n0 - D)
  const lgE = kE1 && kE0 ? (Math.log(kE1) - Math.log(kE0)) / (2 * D) : 0
  const lgN = kN1 && kN0 ? (Math.log(kN1) - Math.log(kN0)) / (2 * D) : 0
  const frame = { e0, n0, k, R, gE: lgE, gN: lgN, anisotropy }
  if (radius > 0) {
    const fit = fitCorrection(toLonLat, frame, Math.max(2 * radius, 1000 / metresPerUnit), metresPerUnit)
    if (fit) frame.fit = fit
  }
  return frame
}

// What the closed form may leave, in metres: on the foot, and on the normal times a
// height of FIT_HEIGHT_M.
const FIT_TOL_M = 5e-5
const FIT_HEIGHT_M = 20000
const FIT_SAMPLES = 25 // per axis

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit3 = (a) => {
  const n = Math.hypot(a[0], a[1], a[2])
  return [a[0] / n, a[1] / n, a[2] / n]
}
const normalAt = (lonDeg, latDeg) => {
  const lo = (lonDeg * Math.PI) / 180,
    la = (latDeg * Math.PI) / 180
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]
}

// Least-squares solve of the normal equations N·x = b (N symmetric positive definite,
// row-major n×n) by Cholesky; several right-hand sides. Null when N is singular.
function cholSolve(N, n, rhs) {
  const L = new Float64Array(n * n)
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let v = N[i * n + j]
      for (let q = 0; q < j; q++) v -= L[i * n + q] * L[j * n + q]
      if (i === j) {
        if (!(v > 0)) return null
        L[i * n + i] = Math.sqrt(v)
      } else L[i * n + j] = v / L[j * n + j]
    }
  return rhs.map((b) => {
    const y = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      let v = b[i]
      for (let q = 0; q < i; q++) v -= L[i * n + q] * y[q]
      y[i] = v / L[i * n + i]
    }
    for (let i = n - 1; i >= 0; i--) {
      let v = y[i]
      for (let q = i + 1; q < n; q++) v -= L[q * n + i] * y[q]
      y[i] = v / L[i * n + i]
    }
    return Array.from(y)
  })
}

// Sample the CRS over ±half grid units about the origin: each sample's foot and
// ellipsoid normal in the tangent frame at the origin, against the closed form at the
// same ζ; fit the five differences in Chebyshev terms of ζ/L, raising the degree until
// they are within tolerance. Null when the closed form already is, or nothing resolves.
function fitCorrection(toLonLat, f, half, metresPerUnit) {
  const c0 = toLonLat([f.e0, f.n0])
  const O = geodeticToEcef(c0[0], c0[1], 0).map((v) => v / metresPerUnit)
  const U = normalAt(c0[0], c0[1])
  const ecef = (x, y) => {
    const ll = toLonLat([x, y])
    if (!ll || !Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) return null
    return { p: geodeticToEcef(ll[0], ll[1], 0).map((v) => v / metresPerUnit), n: normalAt(ll[0], ll[1]) }
  }
  // Axes: the grid's east at the origin, levelled; north = up × east.
  const pe = ecef(f.e0 + 50 / metresPerUnit, f.n0),
    pw = ecef(f.e0 - 50 / metresPerUnit, f.n0)
  if (!pe || !pw) return null
  const step = [pe.p[0] - pw.p[0], pe.p[1] - pw.p[1], pe.p[2] - pw.p[2]]
  const up = dot3(step, U)
  const E = unit3([step[0] - up * U[0], step[1] - up * U[1], step[2] - up * U[2]])
  const N = [U[1] * E[2] - U[2] * E[1], U[2] * E[0] - U[0] * E[2], U[0] * E[1] - U[1] * E[0]]
  const samples = []
  for (let a = 0; a < FIT_SAMPLES; a++)
    for (let b = 0; b < FIT_SAMPLES; b++) {
      const gx = f.e0 + half * ((2 * a) / (FIT_SAMPLES - 1) - 1),
        gy = f.n0 + half * ((2 * b) / (FIT_SAMPLES - 1) - 1)
      const s = ecef(gx, gy)
      if (!s) continue
      const [x, y] = footOf([gx, gy], f)
      const d = [s.p[0] - O[0], s.p[1] - O[1], s.p[2] - O[2]]
      samples.push({
        x,
        y,
        r: [
          dot3(d, E) - x,
          dot3(d, N) - y,
          dot3(d, U) + (x * x + y * y) / (2 * f.R),
          dot3(s.n, E) - x / f.R,
          dot3(s.n, N) - y / f.R,
        ],
      })
    }
  // The square the terms live on: every sample inside it, so none is clamped.
  const L = samples.reduce((m, s) => Math.max(m, Math.abs(s.x), Math.abs(s.y)), 0) * (1 + 1e-9)
  for (const s of samples) {
    s.sx = s.x / L
    s.sy = s.y / L
  }
  const tol = FIT_TOL_M / metresPerUnit,
    hRef = FIT_HEIGHT_M / metresPerUnit
  const worst = (res) =>
    Math.max(Math.abs(res[0]), Math.abs(res[1]), Math.abs(res[2])) + hRef * Math.max(Math.abs(res[3]), Math.abs(res[4]))
  if (samples.length < termCount(2) * 4 || samples.every((s) => worst(s.r) <= tol)) return null
  let best = null
  for (let deg = 1; deg <= FIT_MAX_DEG; deg++) {
    const n = termCount(deg)
    if (samples.length < 4 * n) break
    const Nm = new Float64Array(n * n),
      rhs = Array.from({ length: 5 }, () => new Float64Array(n)),
      t = new Float64Array(n)
    for (const s of samples) {
      chebTerms(s.sx, s.sy, deg, t)
      for (let i = 0; i < n; i++) {
        for (let j = 0; j <= i; j++) Nm[i * n + j] += t[i] * t[j]
        for (let q = 0; q < 5; q++) rhs[q][i] += t[i] * s.r[q]
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) Nm[j * n + i] = Nm[i * n + j]
    const c = cholSolve(Nm, n, rhs)
    if (!c) break
    let maxErr = 0
    for (const s of samples) {
      chebTerms(s.sx, s.sy, deg, t)
      const res = s.r.map((v, q) => v - c[q].reduce((acc, ci, i) => acc + ci * t[i], 0))
      maxErr = Math.max(maxErr, worst(res))
    }
    best = { L, deg, c }
    if (maxErr <= tol) break
  }
  return best
}

// A frame whose scale differs more than this between directions is not conformal
// (relative; a conformal CRS measures below 1e-7).
export const NON_CONFORMAL_LIMIT = 1e-5

/** Point scale factor k at a grid position — grid distance / ground distance. */
export function pointScaleFactor(toLonLat, x, y, opts = {}) {
  return buildMetricFrame(toLonLat, x, y, { ...opts, gradient: false })?.k ?? null
}
