// Projection frame for DEM / orthophoto products — pure, no Vue/Pinia/OPFS/DOM.
//
// The sparse/dense SfM output lives in an arbitrary "world" frame (up-to-scale,
// axes point nowhere meaningful). A DEM/ortho need a *vertical* direction: an
// axis to call "height" and an XY plane to rasterise onto. This module derives
// that vertical from the camera geometry (nadir aerial sets look roughly down,
// so their mean viewing direction defines the vertical) with a PCA-of-cloud
// fallback, and packages it as a "frame".
//
// A frame is a small object with two inverse maps and metadata:
//   frame.fromSfm([x,y,z] world)  → [x,y,z] target   (z = height)
//   frame.toSfm([x,y,z] target)   → [x,y,z] world
//   frame.crs   — 'local' here; georef.js builds CRS-tagged frames the same way
//   frame.unit  — 'model' (up-to-scale) unless a georeference sets real units
// DEM/ortho only ever talk to a frame through these two maps, so the georeferenced
// path (georef.js) drops in with no changes downstream.
//
// Conventions match geometry.js: rotation R is row-major [[…],[…],[…]] mapping
// world→camera (x_cam = R·x_world + t); t is [x,y,z].

import { mixedLookUp, planeUpOverride, trimmedViewDirection, IMAGE_UP_SIGN_COS, cameraCenter } from '../sfm/geometry.js'
import { solve3 } from '../mat3.js'

// ── small vector helpers ─────────────────────────────────────────────────────
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a) => Math.hypot(a[0], a[1], a[2])
const normalize = (a) => {
  const n = norm(a)
  return n > 1e-12 ? scale(a, 1 / n) : [0, 0, 0]
}

// Camera centre C = -Rᵀt (world coords). Duplicated from geometry.js so this
// module stays a leaf (no cross-import), matching the file's one-purpose rule.

// Optical axis (viewing direction, +Z_cam) in world coords: Rᵀ·[0,0,1] = the
// third row of R. Points from the camera toward what it looks at.
function viewingDir({ R }) {
  return normalize([R[2][0], R[2][1], R[2][2]])
}

// ── vertical estimation ──────────────────────────────────────────────────────

// Estimate "up" from the cameras' *viewing directions*: nadir aerial cameras all
// look roughly down, so the mean viewing direction is roughly the ground direction
// and up = −that. Returns a unit vector, or null if the cameras give no coherent
// direction (e.g. a convergent object-scan rig, where the mean viewing dir cancels).
//
// Deliberately named for the signal it uses, not "…FromCameras": geometry.js has a
// same-shaped estimator for the *viewer* that weighs this against the image-up axes.
// This one stays viewing-dir-only — DEM/ortho geometry depends on its exact null
// semantics (null ⇒ buildLocalFrame falls through to the cloud-PCA vertical).
export function estimateUpFromViewingDirs(cameras) {
  let sx = 0,
    sy = 0,
    sz = 0,
    n = 0
  const dirs = []
  for (const cam of cameras) {
    const d = viewingDir(cam)
    dirs.push(d)
    sx += d[0]
    sy += d[1]
    sz += d[2]
    n++
  }
  if (n === 0) return null
  const mean = [sx / n, sy / n, sz / n]
  // |mean| ≪ 1 ⇒ viewing directions largely cancel (not a coherent nadir set).
  if (norm(mean) < 0.3) return null
  // Trimmed to the block's main look: a TMA block's unbalanced obliques would
  // otherwise tilt it (geometry.js trimmedViewDirection).
  const down = trimmedViewDirection(dirs)
  return down ? scale(down, -1) : normalize([-mean[0], -mean[1], -mean[2]])
}

// The cameras' reading of "up" for products and the aerial auto-orient: a level
// camera plane seen obliquely (geometry.js planeUpOverride — St Nazaire's
// south-facing −26°/−50° frames put the viewing-direction mean 55° off vertical),
// else, with `points`, the vertical group of a mixed vertical/oblique block or the
// ground plane of an oblique-only one (geometry.js mixedLookUp), else the
// viewing-direction mean. { up: null } keeps the cloud-PCA fallback.
// → { up, source: 'camera-plane' | 'vertical-group' | 'ground-plane' | 'cameras' | null,
//     viewTiltDeg, cameras? (the vertical group's size) }
export function sceneUpFromCameras(cams, points = null) {
  const view = estimateUpFromViewingDirs(cams)
  const plane = planeUpOverride(cams, view, null)
  if (plane) return { up: plane.up, source: 'camera-plane', viewTiltDeg: plane.viewTiltDeg }
  const mixed = mixedLookUp(cams, view, points)
  if (mixed) return mixed
  return { up: view, source: view ? 'cameras' : null, viewTiltDeg: null }
}

// Whether cameras oriented by `up` look UP at their subject: their image-up axes
// (the negated 2nd row of R) point clearly against it, as for photos taken from the
// ground (South Building, ~60° up at the facade). The aerial auto-orient assumes the
// cameras look down, so such a set comes out upside down. Only a warning, never a
// flip: a scanned historical frame can be stored rotated, so in an aerial set the
// image axes are no authority on up. → true | false
export function camerasLookUp(cams, up) {
  if (!up) return false
  let s = [0, 0, 0]
  for (const { R } of cams) s = sub(s, R[1])
  const axisUp = normalize(s)
  return norm(axisUp) > 0 && dot(axisUp, normalize(up)) < -IMAGE_UP_SIGN_COS
}

// Estimate "up" from the point cloud: the ground is the dominant plane, so the
// smallest-variance principal axis of the points is its normal. Sign is
// disambiguated by `hint` (typically the camera-based up) so height increases
// toward the cameras. Returns a unit vector, or null for degenerate input.
export function estimateUpFromCloud(points, hint = null) {
  const n = points.length
  if (n < 3) return null
  let cx = 0,
    cy = 0,
    cz = 0
  for (const p of points) {
    cx += p.x
    cy += p.y
    cz += p.z
  }
  cx /= n
  cy /= n
  cz /= n
  // Symmetric 3×3 covariance.
  let xx = 0,
    xy = 0,
    xz = 0,
    yy = 0,
    yz = 0,
    zz = 0
  for (const p of points) {
    const dx = p.x - cx,
      dy = p.y - cy,
      dz = p.z - cz
    xx += dx * dx
    xy += dx * dy
    xz += dx * dz
    yy += dy * dy
    yz += dy * dz
    zz += dz * dz
  }
  const cov = [
    [xx, xy, xz],
    [xy, yy, yz],
    [xz, yz, zz],
  ]
  const axis = smallestEigenvector(cov)
  if (!axis) return null
  const up = normalize(axis)
  if (hint && dot(up, hint) < 0) return scale(up, -1)
  return up
}

// Smallest-eigenvalue eigenvector of a symmetric 3×3 matrix via inverse power
// iteration on (M − λI) with λ a small shift below the trace. Deflation-free and
// dependency-free (matches the crate's no-dependency spirit); enough for a plane
// normal. Returns null if the matrix is singular/degenerate.
function smallestEigenvector(M) {
  const tr = M[0][0] + M[1][1] + M[2][2]
  const shift = tr * 1e-6 + 1e-12
  // A = M − shift·I, then iterate v ← A⁻¹v to converge on the smallest mode.
  const A = [
    [M[0][0] - shift, M[0][1], M[0][2]],
    [M[1][0], M[1][1] - shift, M[1][2]],
    [M[2][0], M[2][1], M[2][2] - shift],
  ]
  let v = [1, 1, 1]
  for (let it = 0; it < 50; it++) {
    const nv = solve3(A, v, 1e-20)
    if (!nv) return null
    const len = norm(nv)
    if (len < 1e-20) return null
    const next = scale(nv, 1 / len)
    if (Math.abs(Math.abs(dot(next, v)) - 1) < 1e-10) {
      v = next
      break
    }
    v = next
  }
  return v
}

// ── frame construction ───────────────────────────────────────────────────────

// Build a right-handed orthonormal basis {east, north, up} with the given `up`
// as its third (height) axis. East/north are arbitrary in a local frame, so we
// derive them deterministically from a world axis least parallel to up.
export function basisFromUp(up) {
  const u = normalize(up)
  // Reference axis least aligned with up (avoids a degenerate projection).
  const ref = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  const east = normalize(sub(ref, scale(u, dot(ref, u))))
  const north = normalize(cross(u, east)) // up × east ⇒ east × north = up
  return { east, north, up: u }
}

// Build the local projection frame from cameras (preferred) and/or points. The
// origin is the point-cloud centroid (or camera centroid) so local coords stay
// near zero. `unit:'model'` flags that distances are up-to-scale.
//   cameras: iterable of { R, t }   points: [{ x, y, z }]
export function buildLocalFrame(cameras = [], points = []) {
  const cams = [...cameras]
  let { up, source } = sceneUpFromCameras(cams, points)
  if (!up) {
    up = estimateUpFromCloud(points, null)
    source = 'cloud-pca'
  }
  if (!up) {
    up = [0, 0, 1]
    source = 'default-z'
  }

  // Origin: centroid of the points if present, else of the camera centres.
  let origin = [0, 0, 0]
  if (points.length) {
    let sx = 0,
      sy = 0,
      sz = 0
    for (const p of points) {
      sx += p.x
      sy += p.y
      sz += p.z
    }
    origin = [sx / points.length, sy / points.length, sz / points.length]
  } else if (cams.length) {
    let s = [0, 0, 0]
    for (const c of cams) s = add(s, cameraCenter(c))
    origin = scale(s, 1 / cams.length)
  }

  const { east, north, up: u } = basisFromUp(up)
  return makeFrame({ origin, east, north, up: u, crs: 'local', unit: 'model', source })
}

// ── Canonical Z-up orientation (aerial auto-fix) ─────────────────────────────

// Rotation (row-major 3×3) that maps the SfM world into a canonical frame where
// the estimated up is +Z, east is +X, north is +Y. Rows are the basis vectors, so
// canonical = R·world. Returns null when up can't be determined from the cameras
// (e.g. a convergent object-scan rig — nothing to orient). Aerial nadir surveys
// resolve cleanly: cameras look down, so up points toward them and this rotation
// lifts them above the ground (fixes the SfM gauge/flip ambiguity).
export function aerialUpRotation(cameras, points = null) {
  const cams = cameras instanceof Map ? [...cameras.values()] : [...cameras]
  const { up } = sceneUpFromCameras(cams, points)
  if (!up) return null
  const { east, north, up: u } = basisFromUp(up)
  return [east.slice(), north.slice(), u.slice()]
}

// Apply a world rotation R (row-major 3×3) to a reconstruction: points rotate as
// p' = R·p; a camera pose (x_cam = R_c·x_world + t) becomes R_c' = R_c·Rᵀ with t
// unchanged (the image the camera sees is invariant — we only re-express the
// world). Intrinsics, view-tracks and colour pass through. Returns fresh
// { cameras: Map, points: SparsePoints }; inputs are not mutated unless `inPlace`.
//   cameras: Map<uuid, { R, t, K }>   points: SparsePoints
export function rotateReconstruction(cameras, points, R, { inPlace = false } = {}) {
  const Rt = [
    [R[0][0], R[1][0], R[2][0]],
    [R[0][1], R[1][1], R[2][1]],
    [R[0][2], R[1][2], R[2][2]],
  ]
  const mul = (A, B) => {
    const C = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) C[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j]
    return C
  }
  const newCams = new Map()
  for (const [uuid, cam] of cameras) {
    const next = { R: mul(cam.R, Rt), t: [...cam.t], K: cam.K }
    // A rolling-shutter camera's velocity turns with the model (core/sfm/rollingShutter.js).
    if (cam.rs) {
      const v = cam.rs.v
      next.rs = { ...cam.rs, v: [0, 1, 2].map((i) => R[i][0] * v[0] + R[i][1] * v[1] + R[i][2] * v[2]) }
    }
    newCams.set(uuid, next)
  }
  // A SparsePoints cloud rotates its pos column; tracks and colour are shared.
  const src = points.pos
  const pos = inPlace ? src : new Float64Array(src.length)
  for (let i = 0; i < src.length; i += 3) {
    const x = src[i],
      y = src[i + 1],
      z = src[i + 2]
    pos[i] = R[0][0] * x + R[0][1] * y + R[0][2] * z
    pos[i + 1] = R[1][0] * x + R[1][1] * y + R[1][2] * z
    pos[i + 2] = R[2][0] * x + R[2][1] * y + R[2][2] * z
  }
  // The reconstruction store owns a freshly returned cloud and opts into the
  // in-place path; other callers get a new cloud sharing the tracks.
  const newPts = inPlace ? points : points.withPositions(pos)
  return { cameras: newCams, points: newPts }
}

// ── batched maps ────────────────────────────────────────────────────────────
// frame.fromSfm over packed xyz, for code that projects millions of points (the DEM):
// `src` → `dst` (the same array is fine), `n` points. A frame kind with a batched form
// registers it for its own fromSfm, so a frame that spreads another and brings its own
// fromSfm (frameFromScaledLocal, georef.js frameFromSimilarity) never runs the wrong
// batch; any other frame goes point by point. A batched form computes what its fromSfm
// does in the same order, so the result is the same to the last bit, without fromSfm's
// arrays per point (2.5× faster on a local frame, more on a georeferenced one).
const BATCHED = new WeakMap()

/** `fromSfm` with its batched form `batch(src, dst, n)` registered; returns `fromSfm`. */
export function withBatch(fromSfm, batch) {
  BATCHED.set(fromSfm, batch)
  return fromSfm
}

/** `frame.fromSfm` applied to `n` packed points of `src`, written to `dst`. */
export function fromSfmPacked(frame, src, dst = src, n = Math.floor(src.length / 3)) {
  const batch = BATCHED.get(frame.fromSfm)
  if (batch) {
    batch(src, dst, n)
    return dst
  }
  const p = [0, 0, 0]
  for (let j = 0; j < 3 * n; j += 3) {
    p[0] = src[j]
    p[1] = src[j + 1]
    p[2] = src[j + 2]
    const q = frame.fromSfm(p)
    dst[j] = q[0]
    dst[j + 1] = q[1]
    dst[j + 2] = q[2]
  }
  return dst
}

// Assemble a frame object from an orthonormal basis + origin. Exposed so georef.js
// (and tests) can build frames from a known basis. The maps are exact inverses.
export function makeFrame({ origin, east, north, up, crs = 'local', unit = 'model', source = null }) {
  const fromSfm = withBatch(
    (p) => {
      const d = sub(Array.isArray(p) ? p : [p.x, p.y, p.z], origin)
      return [dot(d, east), dot(d, north), dot(d, up)]
    },
    (src, dst, n) => {
      const [ox, oy, oz] = origin,
        [ex, ey, ez] = east,
        [nx, ny, nz] = north,
        [ux, uy, uz] = up
      for (let j = 0; j < 3 * n; j += 3) {
        const dx = src[j] - ox,
          dy = src[j + 1] - oy,
          dz = src[j + 2] - oz
        dst[j] = dx * ex + dy * ey + dz * ez
        dst[j + 1] = dx * nx + dy * ny + dz * nz
        dst[j + 2] = dx * ux + dy * uy + dz * uz
      }
    },
  )
  const toSfm = (c) => add(origin, add(add(scale(east, c[0]), scale(north, c[1])), scale(up, c[2])))
  return { fromSfm, toSfm, origin, east, north, up, crs, unit, source }
}

// Wrap a local frame in a metric scale. Scale is a property of the FRAME, never
// of the coordinates: rescaling the cloud would invalidate the depth-map
// staleness stamp and contradict every recorded summary number (see
// core/products/scale.js).
//
// The basis stays orthonormal and the scalar rides alongside:
//     fromSfm(p) = scale · base.fromSfm(p)
//     toSfm(c)   = base.toSfm(c / scale)
// Scaling `east`/`north`/`up` instead would break makeFrame's assumption that
// the basis is orthonormal — it uses those vectors in BOTH directions, so a
// scaled basis makes fromSfm and toSfm stop being inverses (they would apply the
// factor twice one way and once the other). Keep the serialised basis
// unit-length and the factor separate; projection.test.js pins the round-trip.
//
// The result reports `unit:'m'` with `crs:'local'` — metric with no CRS, which
// is exactly what an object-capture project scaled by a scale bar is. Export
// paths must not attach a CRS merely because the coordinates are metric.
export function frameFromScaledLocal(base, scale) {
  if (!base || !Number.isFinite(scale) || !(scale > 0)) return null
  const fromSfm = withBatch(
    (p) => {
      const c = base.fromSfm(p)
      return [c[0] * scale, c[1] * scale, c[2] * scale]
    },
    (src, dst, n) => {
      fromSfmPacked(base, src, dst, n)
      for (let j = 0; j < 3 * n; j++) dst[j] = dst[j] * scale
    },
  )
  const toSfm = (c) => base.toSfm([c[0] / scale, c[1] / scale, c[2] / scale])
  return {
    ...base,
    fromSfm,
    toSfm,
    unit: 'm',
    source: base.source ? `${base.source}+scalebars` : 'scalebars',
    scale,
  }
}
