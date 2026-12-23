// Atmospheric refraction of the rays between the ground and a camera high above it.
// Pure, no Vue/Pinia/OPFS/DOM.
//
// Air thins with height, so a ray from the ground bends on its way up: the camera sees
// each point a little farther from the vertical than the straight line to it. For a ray
// not far from the vertical the bend is the classical photogrammetric refraction
//     dα = K · tan α,   K = (1/(H − h)) ∫ₕᴴ (n(z) − n(H)) dz
// (α the straight line's angle from the downward vertical, H the camera's height, h the
// ground's, n the refractive index): Snell's law in flat layers to first order in n − 1,
// Bertram's and Saastamoinen's K without their fitted constants, n(z) from the ISO
// standard atmosphere. At 7 km over the sea K is about 60 µrad, a few micrometres on the
// film of a vertical photo; at 300 m it is a hundred times smaller, nothing for a drone.
//
// Far from the vertical the layers' curvature matters: past 80° flat layers fall short by
// a few percent, near the horizon by a third (Gyer 1996). So each photo's bend is traced
// through spherical layers instead, with Bouguer's invariant n·r·sin z constant along the
// ray, from the camera's height down to its ground's: a table of exact bends from the
// vertical to the ray that grazes that ground, interpolated per pixel. Rays past it (the
// far horizon, the sky) keep the grazing ray's bend.
//
// The correction is made on each ray, in the camera's own frame, against the true
// vertical at the camera: so an oblique photo, whose nadir is far off its centre or off
// the frame, gets the right amount and direction in every pixel, which a radial term
// about the principal point (a lens model) cannot give it. A warp is per photo:
//     { up: [ux, uy, uz] (unit, the local vertical in the camera frame), k (K, rad),
//       cameraM, groundM (heights above the datum, m: they fix the bend table) }
// and maps a pinhole pixel both ways (addRefraction: where the photo recorded a ray of
// the true geometry; removeRefraction: the ray a recorded pixel came along). The sparse
// run removes it from the keypoints with the lens (selfCalFold.js), and every raster
// resampler adds it back with the lens (displayFrame.js makeSampleMap), so depth maps,
// the orthophoto and texture see the photo as the sparse model placed it.

// ── The standard atmosphere (ISO 2533:1975, the ICAO standard atmosphere) ───────────
const T0 = 288.15 // K, at sea level
const P0 = 1013.25 // hPa
const LAPSE = 0.0065 // K/m, up to the tropopause
const TROPOPAUSE = 11000 // m
const T_STRAT = T0 - LAPSE * TROPOPAUSE // 216.65 K
// g·M/(R·L) and the stratosphere's scale height R·T/(g·M), from g = 9.80665 m/s²,
// M = 0.0289644 kg/mol, R = 8.31446 J/(mol·K).
const PRESSURE_EXP = 5.25588
const STRAT_SCALE = 6341.62 // m
const P_TROPOPAUSE = P0 * (T_STRAT / T0) ** PRESSURE_EXP // 226.32 hPa
// Refractivity of dry air for visible light (550 nm): (n − 1) = 79.0e-6 · P/T, P in hPa,
// from Edlén's dispersion formula at 15 °C and 1013.25 hPa (n − 1 = 2.778e-4). Humidity
// lowers it by well under one percent in the visible.
const REFRACTIVITY_PER_HPA_K = 79.0e-6
// Earth's mean radius (m). The bend depends on it only through the layers' curvature: a
// tenth of a percent in the radius is far less in the bend.
const EARTH_RADIUS_M = 6371008.8

/** n − 1 of the standard atmosphere at `z` metres above sea level (clamped at sea level). */
export function refractivity(z) {
  const h = Math.max(0, z)
  if (h <= TROPOPAUSE) {
    const T = T0 - LAPSE * h
    return (REFRACTIVITY_PER_HPA_K * P0 * (T / T0) ** PRESSURE_EXP) / T
  }
  return (REFRACTIVITY_PER_HPA_K * P_TROPOPAUSE * Math.exp(-(h - TROPOPAUSE) / STRAT_SCALE)) / T_STRAT
}

// The same, from a table every 5 m up to 40 km (linear between, which is exact to a part
// in 10⁸: n − 1 curves over kilometres); the bend tables read it tens of thousands of times.
const N_STEP = 5,
  N_TOP = 40000
let nTable = null
function refractivityFast(z) {
  if (!nTable) {
    nTable = new Float64Array(N_TOP / N_STEP + 2)
    for (let i = 0; i < nTable.length; i++) nTable[i] = refractivity(i * N_STEP)
  }
  const f = Math.min(Math.max(z, 0), N_TOP) / N_STEP
  const i = Math.floor(f)
  return nTable[i] + (nTable[i + 1] - nTable[i]) * (f - i)
}

/**
 * The refraction coefficient K (radians) of a ray between ground at `groundM` and a camera
 * at `cameraM`, both metres above sea level: the mean of n(z) − n(camera) over the path,
 * the bend's K·tan α near the vertical. 0 when the camera is not a metre above the ground.
 */
export function refractionK(cameraM, groundM) {
  const H = cameraM,
    h = groundM
  if (!(H - h >= 1) || !Number.isFinite(H) || !Number.isFinite(h)) return 0
  const nH = refractivity(H)
  // Simpson's rule: the integrand is smooth (one kink at the tropopause, where 64 panels
  // over even a 20 km path still put the error far below a part in a thousand).
  const steps = 64
  const dz = (H - h) / steps
  let s = refractivity(h) - nH
  for (let i = 1; i < steps; i++) s += (i % 2 ? 4 : 2) * (refractivity(h + i * dz) - nH)
  return (s * dz) / 3 / (H - h)
}

// ── The bend, traced through spherical layers ─────────────────────────────────────
// A ray leaving the camera (radius rc from Earth's centre) at nadir angle θ keeps
// c = n(rc)·rc·sin θ; it reaches the ground sphere rg after turning through the central
// angle φ = ∫ c / (r·√(n²r² − c²)) dr, so the straight line from the camera to where it
// lands has nadir angle α = atan(rg·sin φ / (rc − rg·cos φ)), and the bend is θ − α.
// Sampled at TABLE_N + 1 recorded angles from the vertical to the ray that grazes the
// ground (θ_max), closer together toward it, where the bend grows fastest; what is
// interpolated is bend / tan, which stays near K over the whole range.
const TABLE_N = 128
const TABLE_STEPS = 160

function traceBend(rc, rg, nc, theta) {
  const c = nc * rc * Math.sin(theta)
  // r = rg + t²: the integrand's 1/√ at a grazing ray's turning point becomes finite.
  const T = Math.sqrt(rc - rg)
  const dt = T / TABLE_STEPS
  let phi = 0
  for (let i = 0; i < TABLE_STEPS; i++) {
    const t = (i + 0.5) * dt
    const r = rg + t * t
    const nr = (1 + refractivityFast(r - EARTH_RADIUS_M)) * r
    const q = nr * nr - c * c
    if (q > 0) phi += (c / (r * Math.sqrt(q))) * 2 * t * dt
  }
  const alpha = Math.atan2(rg * Math.sin(phi), rc - rg * Math.cos(phi))
  return { alpha, bend: theta - alpha }
}

function buildTable(cameraM, groundM) {
  const rc = EARTH_RADIUS_M + cameraM,
    rg = EARTH_RADIUS_M + groundM
  const nc = 1 + refractivityFast(cameraM),
    ng = 1 + refractivityFast(groundM)
  const thMax = Math.asin(Math.min(1, (ng * rg) / (nc * rc)))
  const th = new Float64Array(TABLE_N + 1),
    al = new Float64Array(TABLE_N + 1),
    qTh = new Float64Array(TABLE_N + 1),
    qAl = new Float64Array(TABLE_N + 1)
  for (let i = 1; i <= TABLE_N; i++) {
    const theta = thMax * Math.sin((Math.PI / 2) * (i / TABLE_N))
    const { alpha, bend } = traceBend(rc, rg, nc, theta)
    th[i] = theta
    al[i] = alpha
    qTh[i] = bend / Math.tan(theta)
    qAl[i] = bend / Math.tan(alpha)
  }
  // At the vertical the ratio is the first sample's (the bend is K·tan there).
  qTh[0] = qTh[1]
  qAl[0] = qAl[1]
  const last = traceBend(rc, rg, nc, thMax)
  return { th, al, qTh, qAl, thMax, alMax: al[TABLE_N], bendMax: last.bend }
}

// One table per warp object, built on first use (a warp posted to a worker builds its own).
const tables = new WeakMap()
function tableOf(w) {
  let t = tables.get(w)
  if (!t) {
    t = buildTable(w.cameraM, w.groundM)
    tables.set(w, t)
  }
  return t
}

// Interpolate the ratio over the sample angles `xs` (increasing) at x, times tan x.
function bendAt(xs, qs, x, xMax, bendMax) {
  if (!(x < xMax)) return bendMax
  let lo = 0,
    hi = xs.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= x) lo = mid
    else hi = mid
  }
  const f = (x - xs[lo]) / (xs[hi] - xs[lo])
  return (qs[lo] + (qs[hi] - qs[lo]) * f) * Math.tan(x)
}

/** The bend (rad) of the straight line at nadir angle `alpha` (rad) for warp `w`. */
export function bendOfTrue(w, alpha) {
  const t = tableOf(w)
  return bendAt(t.al, t.qAl, alpha, t.alMax, t.bendMax)
}

/** The bend (rad) of a ray recorded at nadir angle `theta` (rad) for warp `w`. */
export function bendOfRecorded(w, theta) {
  const t = tableOf(w)
  return bendAt(t.th, t.qTh, theta, t.thMax, t.bendMax)
}

// Scratch for the per-pixel calls (the self-cal fold runs them on every keypoint).
let ox = 0,
  oy = 0,
  oz = 0

// Rotate the unit direction (x, y, z) by `angle` in its vertical plane, away from the
// downward vertical (angle > 0) or toward it; `c` is its cos α against down (= −up).
// Writes (ox, oy, oz). A vertical ray has no plane and no bend.
function rotateInVertical(x, y, z, up, c, s, angle) {
  if (!(s > 1e-12)) {
    ox = x
    oy = y
    oz = z
    return
  }
  // t = (d·c − down)/s = (d·c + up)/s: unit, perpendicular to d, toward the horizon.
  const tx = (x * c + up[0]) / s,
    ty = (y * c + up[1]) / s,
    tz = (z * c + up[2]) / s
  const ca = Math.cos(angle),
    sa = Math.sin(angle)
  ox = x * ca + tx * sa
  oy = y * ca + ty * sa
  oz = z * ca + tz * sa
}

// Bend the unit direction (x, y, z) away from the vertical (recorded = true + bend) or
// back toward it (true = recorded − bend), the bend read at its own angle either way.
function bendInto(x, y, z, w, toRecorded) {
  const len = Math.hypot(x, y, z)
  x /= len
  y /= len
  z /= len
  const up = w.up
  const c = -(x * up[0] + y * up[1] + z * up[2])
  const s = Math.sqrt(Math.max(0, 1 - c * c))
  const a = Math.atan2(s, c)
  let angle
  if (toRecorded) angle = bendOfTrue(w, a)
  else {
    // The recorded table gives the true angle to its interpolation; a secant solve of
    // t + bend(t) = a on the true table then makes this the exact inverse of the forward
    // bend, also beside the grazing ray, where the bend's slope nears one.
    let t0 = a - bendOfRecorded(w, a)
    let f0 = t0 + bendOfTrue(w, t0) - a
    let t1 = t0 - f0
    for (let i = 0; i < 8 && f0 !== 0; i++) {
      const f1 = t1 + bendOfTrue(w, t1) - a
      if (Math.abs(f1) < 1e-15 || f1 === f0) break
      const t2 = t1 - (f1 * (t1 - t0)) / (f1 - f0)
      t0 = t1
      f0 = f1
      t1 = t2
    }
    angle = t1 - a
  }
  rotateInVertical(x, y, z, up, c, s, angle)
}

/**
 * The direction a camera records a ray of true direction `d` (camera frame, any length)
 * along: bent away from the vertical. Returns a unit [x, y, z].
 */
export function apparentDirection(d, w) {
  bendInto(d[0], d[1], d[2], w, true)
  return [ox, oy, oz]
}

/**
 * The true direction of a ray the camera recorded along `d` (camera frame, any length):
 * the inverse of apparentDirection. Returns a unit [x, y, z].
 */
export function trueDirection(d, w) {
  bendInto(d[0], d[1], d[2], w, false)
  return [ox, oy, oz]
}

/**
 * True pinhole pixel → the pinhole pixel the photo recorded it at (K the camera's
 * intrinsics). A ray the bend takes behind the camera comes back as NaN.
 */
export function addRefraction(u, v, K, w) {
  bendInto((u - K.cx) / K.fx, (v - K.cy) / K.fy, 1, w, true)
  if (!(oz > 0)) return { x: NaN, y: NaN }
  return { x: K.fx * (ox / oz) + K.cx, y: K.fy * (oy / oz) + K.cy }
}

/** Recorded pinhole pixel → the true pinhole pixel (the inverse of addRefraction). */
export function removeRefraction(u, v, K, w) {
  bendInto((u - K.cx) / K.fx, (v - K.cy) / K.fy, 1, w, false)
  if (!(oz > 0)) return { x: NaN, y: NaN }
  return { x: K.fx * (ox / oz) + K.cx, y: K.fy * (oy / oz) + K.cy }
}

/** Whether a warp changes anything. */
export const hasRefraction = (w) =>
  !!w && w.k > 0 && Array.isArray(w.up) && Number.isFinite(w.cameraM) && Number.isFinite(w.groundM)

/**
 * The largest shift (pixels) the warp makes over a `width` × `height` frame: sampled on a
 * 9 × 9 grid with the corners, where an oblique photo's far edge bends most.
 */
export function refractionShiftPx(w, K, width, height) {
  if (!hasRefraction(w)) return 0
  let max = 0
  for (let i = 0; i <= 8; i++)
    for (let j = 0; j <= 8; j++) {
      const u = (i / 8) * width,
        v = (j / 8) * height
      const p = addRefraction(u, v, K, w)
      const d = Math.hypot(p.x - u, p.y - v)
      if (d > max) max = d
    }
  return max
}

/**
 * Each camera's refraction warp, from a model placed in a survey frame.
 *   cameras        Map uuid → { R, t, K } (world → camera, the model's frame)
 *   fit            { scale, R, t }: model → survey frame, x_s = scale·R·x + t
 *   groundHeights  Map uuid → the median height above the datum of the tie points the
 *                  camera sees, z + (x² + y²)/(2R) in the survey frame (survey units)
 *   earthRadius    Earth's radius in survey units: the survey frame is the tangent plane
 *                  at its origin (core/products/localFrame.js), so a point's height above
 *                  the datum is z + (x² + y²)/(2R) and its vertical leans by (x, y)/R
 *   metresPerUnit  survey unit → metres (the atmosphere is in metres)
 *   frameDims      uuid → { width, height } of the camera's pixel frame (for the shift)
 *   minShiftPx     a camera whose largest shift is below this gets no warp
 * → Map uuid → { up, k, cameraM, groundM, shiftPx }
 */
export function refractionWarps({
  cameras,
  fit,
  groundHeights,
  earthRadius,
  metresPerUnit = 1,
  frameDims = () => null,
  minShiftPx = 0,
}) {
  const out = new Map()
  if (!fit || !(earthRadius > 0)) return out
  const { scale, R: F, t: T } = fit
  for (const [uuid, cam] of cameras) {
    const g = groundHeights.get(uuid)
    if (!Number.isFinite(g)) continue
    const { R, t, K } = cam
    // Camera centre C = −Rᵀt, into the survey frame.
    const C = [0, 1, 2].map((j) => -(R[0][j] * t[0] + R[1][j] * t[1] + R[2][j] * t[2]))
    const S = [0, 1, 2].map((i) => scale * (F[i][0] * C[0] + F[i][1] * C[1] + F[i][2] * C[2]) + T[i])
    const lift = (S[0] * S[0] + S[1] * S[1]) / (2 * earthRadius)
    const cameraM = (S[2] + lift) * metresPerUnit
    const groundM = g * metresPerUnit
    const k = refractionK(cameraM, groundM)
    if (!(k > 0)) continue
    // The local vertical at the camera, survey → model (Fᵀ) → camera (R).
    const us = [S[0] / earthRadius, S[1] / earthRadius, 1]
    const ul = Math.hypot(...us)
    const um = [0, 1, 2].map((j) => (F[0][j] * us[0] + F[1][j] * us[1] + F[2][j] * us[2]) / ul)
    const up = [0, 1, 2].map((i) => R[i][0] * um[0] + R[i][1] * um[1] + R[i][2] * um[2])
    const w = { up, k, cameraM, groundM }
    const dims = frameDims(uuid)
    const shiftPx = refractionShiftPx(w, K, dims?.width || 2 * K.cx, dims?.height || 2 * K.cy)
    if (!(shiftPx >= minShiftPx)) continue
    out.set(uuid, { up, k, cameraM, groundM, shiftPx })
  }
  return out
}
