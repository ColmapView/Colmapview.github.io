// Pull "estimated" (bundle-adjusted) camera parameters out of a reconstruction
// camera record: { R: [[3×3]], t: [3], K: { fx, fy, cx, cy } }.
//
// Intrinsics (K) are in pixels and meaningful regardless of georeferencing.
// The camera centre C = -Rᵀ·t is in the reconstruction's own model space — it is
// NOT in the project CRS unless the model has been georeferenced, so callers
// should label it accordingly.

import { opkFromMatrix, opkMatrix } from '../footprint.js'
import { applySimilarity } from '../products/georef.js'
import { DISTORTION_COEFFS, isFisheyeModel, inferDistortionModel } from './distortion.js'
import { mul3, transpose3 } from '../mat3.js'

export function estimatedIntrinsics(cam) {
  if (!cam?.K) return null
  const { fx, fy, cx, cy } = cam.K
  return {
    focal: fx ?? null,
    focalY: fy ?? null,
    cx: cx ?? null,
    cy: cy ?? null,
  }
}

// Camera centre in model space: C = -Rᵀ·t
export function estimatedCenter(cam) {
  if (!cam?.R || !cam?.t) return null
  const R = cam.R,
    t = cam.t
  const x = -(R[0][0] * t[0] + R[1][0] * t[1] + R[2][0] * t[2])
  const y = -(R[0][1] * t[0] + R[1][1] * t[1] + R[2][1] * t[2])
  const z = -(R[0][2] * t[0] + R[1][2] * t[1] + R[2][2] * t[2])
  return [x, y, z]
}

// A camera's pose as a pose import reads it back (core/io/pose.js, cameraPriors.js):
// the centre and omega/phi/kappa (degrees, footprint.js opkMatrix) in the frame the
// similarity `sim` maps the model into ({ scale, R, t, local? }, as
// products/exportFrame.js gives it), or in the model frame when `sim` is null.
// The solver's camera looks along +z with y down; a photogrammetric one along −z with
// y up, hence the flip D = diag(1, −1, −1) of cameraPriors.js orientationPriorInSfm:
// the photo → object rotation the angles describe is (D·R)ᵀ. Angles are null at
// phi = ±90°.
export function estimatedPose(cam, sim = null) {
  const C = estimatedCenter(cam)
  if (!C) return null
  const [x, y, z] = sim ? applySimilarity(sim, C) : C
  // Export frame → camera: R·simRᵀ.
  const R = sim ? cam.R.map((row) => sim.R.map((s) => row[0] * s[0] + row[1] * s[1] + row[2] * s[2])) : cam.R
  const opk = opkFromMatrix([0, 1, 2].map((i) => [R[0][i], -R[1][i], -R[2][i]]))
  return { x, y, z, omega: opk?.omega ?? null, phi: opk?.phi ?? null, kappa: opk?.kappa ?? null }
}

// A pose's omega/phi/kappa against grid north at the camera instead of at the frame's
// origin. A georeference fitted in a local tangent frame (products/localFrame.js) keeps
// one set of axes for the whole block, the grid's at its origin; Metashape and Pix4D
// take a camera's angles against the grid and the vertical where the camera is.
//   at, origin   { lon, lat (degrees), gamma: −atan2(Δx, Δy) of a small step north in
//                the grid there (radians; metashapeXml.js takes the same angle) }
export function opkAtCameraGrid(pose, at, origin) {
  if (![pose.omega, pose.phi, pose.kappa].every(Number.isFinite)) return pose
  const M = opkMatrix(pose.omega, pose.phi, pose.kappa)
  // local → geocentric = (G₀·E₀)ᵀ; geocentric → grid at the camera = G·E.
  const Q = mul3(gridEnu(at), transpose3(gridEnu(origin)))
  const opk = opkFromMatrix(mul3(Q, M))
  return opk ? { ...pose, ...opk } : pose
}

// The inverse: a pose's omega/phi/kappa against grid north and the vertical at the
// camera (an imported pose, an EXIF one turned by the meridian convergence) in the
// frame's axes at its origin, which bundle adjustment holds an orientation prior in.
export function opkAtFrameOrigin(pose, at, origin) {
  if (![pose.omega, pose.phi, pose.kappa].every(Number.isFinite)) return pose
  const M = opkMatrix(pose.omega, pose.phi, pose.kappa)
  const Q = mul3(gridEnu(at), transpose3(gridEnu(origin)))
  const opk = opkFromMatrix(mul3(transpose3(Q), M))
  return opk ? { ...pose, ...opk } : pose
}

// Where a grid position is, for opkAtCameraGrid / opkAtFrameOrigin: { lon, lat, gamma }
// through `toLonLat` / `fromLonLat` (the CRS's inverse and forward projection).
export function gridPlace(x, y, toLonLat, fromLonLat) {
  const [lon, lat] = toLonLat([x, y])
  const [x2, y2] = fromLonLat([lon, lat + 1e-5])
  const [x1, y1] = fromLonLat([lon, lat])
  return { lon, lat, gamma: -Math.atan2(x2 - x1, y2 - y1) }
}

// Rows: grid east, grid north and up at a place, in geocentric axes.
function gridEnu({ lon, lat, gamma }) {
  const d = Math.PI / 180
  const so = Math.sin(lon * d),
    co = Math.cos(lon * d),
    sa = Math.sin(lat * d),
    ca = Math.cos(lat * d)
  const E = [
    [-so, co, 0],
    [-sa * co, -sa * so, ca],
    [ca * co, ca * so, sa],
  ]
  const cg = Math.cos(gamma),
    sg = Math.sin(gamma)
  return mul3(
    [
      [cg, -sg, 0],
      [sg, cg, 0],
      [0, 0, 1],
    ],
    E,
  )
}

// The calibration bundle adjustment ended with, as sensor records for the CSV export
// (utils/exportCsv.js buildSensorsCsv): per camera group the mean focal length and
// principal point of its registered cameras, or with `perImage` each camera's own, in
// pixels of the frame the cameras were solved in (a film scan's fiducial frame). The
// lens is the one the cameras were solved in (displayFrame.js makeFrameModelResolver,
// `frameModel`, over the model's own calibration): the whole solved lens, or — for a
// model solved before the lens was solved whole — the group's own model with the radial
// terms self-calibration fitted on top of it as selfcalK1…selfcalK3.
//
// With the model's `calibration` (its groups carry the solved σ, displayFrame.js
// withFocalSigma), each camera group's row also has the standard deviations of what it
// writes: sigmaFocal, sigmaCx, sigmaCy in pixels, and sigmaK1… of the lens terms when the
// lens written is the one the σ belong to (solved whole, or the fisheye terms). A term
// held in the solve, a camera without a group and an older model have none.
export function estimatedCalibration({
  cameras,
  images,
  sensors = [],
  frameModel = null,
  perImage = false,
  calibration = null,
}) {
  const sensorById = new Map(sensors.map((s) => [s.id, s]))
  const sigmaBySensor = new Map(
    (calibration?.groups ?? [])
      .filter((g) => g.sensorId != null && (g.lensSigma || g.focalSigmaPx > 0))
      .map((g) => [g.sensorId, { fx: g.focalSigmaPx, ...g.lensSigma }]),
  )
  const groups = new Map()
  for (const img of images) {
    const K = estimatedIntrinsics(cameras?.get(img.uuid))
    if (!K) continue
    const key = perImage || img.sensorId == null ? `image:${img.uuid}` : img.sensorId
    if (!groups.has(key)) groups.set(key, { img, sensor: sensorById.get(img.sensorId) ?? null, Ks: [] })
    groups.get(key).Ks.push(K)
  }
  const mean = (Ks, k) => {
    const xs = Ks.map((K) => K[k]).filter((v) => v != null)
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null
  }
  return [...groups.values()].map(({ img, sensor, Ks }) => {
    const fm = frameModel?.(img) ?? null
    const fisheye = fm?.dist?.fisheye && !isFisheyeModel(sensor?.distortionModel)
    // A frame model with no correction on top is the whole lens the model was solved
    // with: write it, not the sensor's (which may be a guess, or edited since).
    const whole = fm && !fm.selfCal && !fm.dist?.fisheye
    const lens = fisheye
      ? { distortionModel: 'fisheye', ...Object.fromEntries(['k1', 'k2', 'k3', 'k4'].map((k) => [k, fm.dist[k]])) }
      : whole
        ? {
            distortionModel: inferDistortionModel(fm.dist),
            ...Object.fromEntries(DISTORTION_COEFFS.map((k) => [k, fm.dist?.[k] || null])),
          }
        : Object.fromEntries(['distortionModel', ...DISTORTION_COEFFS].map((k) => [k, sensor?.[k] ?? null]))
    const sigma = img.sensorId != null ? (sigmaBySensor.get(img.sensorId) ?? null) : null
    // The lens terms' σ belong to the lens the solve moved: not to a sensor's own lens
    // with an older model's radial correction on top.
    const lensSigma = sigma && (fisheye || whole) ? sigma : null
    const sd = (s, k) => (s?.[k] > 0 ? s[k] : null)
    return {
      ...(perImage ? { image: img.name } : {}),
      label: sensor?.label ?? img.name,
      width: sensor?.width ?? img.meta?.width ?? null,
      height: sensor?.height ?? img.meta?.height ?? null,
      focal: mean(Ks, 'focal'),
      focalY: mean(Ks, 'focalY'),
      focalUnit: 'px',
      cx: mean(Ks, 'cx'),
      cy: mean(Ks, 'cy'),
      ...lens,
      pixelSize: sensor?.pixelSize ?? null,
      source: 'estimated',
      cameras: Ks.length,
      selfcalK1: fm?.selfCal?.k1 ?? null,
      selfcalK2: fm?.selfCal?.k2 ?? null,
      selfcalK3: fm?.selfCal?.k3 ?? null,
      sigmaFocal: sd(sigma, 'fx'),
      sigmaCx: sd(sigma, 'cx'),
      sigmaCy: sd(sigma, 'cy'),
      ...Object.fromEntries(SIGMA_LENS_TERMS.map((k) => [`sigma${k.toUpperCase()}`, sd(lensSigma, k)])),
    }
  })
}

// The lens terms bundle adjustment reports a σ for (reconstruction.js LENS_SIGMA_KEYS).
const SIGMA_LENS_TERMS = ['k1', 'k2', 'k3', 'k4', 'p1', 'p2', 'b1', 'b2']
