// How each scan of a film batch lies on the scanner: turned by quarter-turns, mirrored
// (scanned through the base), or as the batch's slot map assumes. Pure.
//
// Detections are named by where they sit in the scan (fiducialModel.js: 'corner-tl',
// 'side-right' …), and one slot map per sensor sends those names to certificate marks.
// A scan turned 180° puts the certificate's bottom-right mark in its top-left corner,
// so the batch map pairs every mark with the wrong certificate mark. A scan's
// orientation { rotationK, mirrored } undoes that before the map is read:
//   - rotationK: the scan's content is the batch's turned clockwise by rotationK
//     quarter-turns (fiducialDetect.js's rotation probe uses the same k);
//   - mirrored: the content is flipped left to right first.
//
// bestFiducialOrientation picks it from the geometry: the eight orientations each pair
// the detections with the certificate, a similarity of the batch's handedness is fitted
// to each, and the one that fits clearly best wins. A layout that maps onto itself
// (four corners of a square) fits several equally; then the rotation probe's k decides
// if it is among them, else the scan is taken as unturned, the batch's usual case.

import { solveLinear } from '../linearSolve.js'

// The eight slots in clockwise order round the frame: a quarter-turn moves two places.
const RING = ['corner-tl', 'side-top', 'corner-tr', 'side-right', 'corner-br', 'side-bottom', 'corner-bl', 'side-left']
const mod8 = (i) => ((i % 8) + 8) % 8

export const IDENTITY_ORIENTATION = Object.freeze({ rotationK: 0, mirrored: false })

/** The eight orientations, identity first. */
export const FIDUCIAL_ORIENTATIONS = [false, true].flatMap((mirrored) =>
  [0, 1, 2, 3].map((rotationK) => ({ rotationK, mirrored })),
)

const quarter = (o) => (((o?.rotationK ?? 0) % 4) + 4) % 4
const isIdentity = (o) => quarter(o) === 0 && !o?.mirrored
const sameOrientation = (a, b) => quarter(a) === quarter(b) && !!a?.mirrored === !!b?.mirrored

/** Where a mark in batch slot `slot` sits in a scan of this orientation. A slot off the ring stays. */
export function orientSlot(slot, orientation) {
  const i = RING.indexOf(slot)
  if (i < 0 || isIdentity(orientation)) return slot
  const m = orientation.mirrored ? mod8(2 - i) : i
  return RING[mod8(m + 2 * quarter(orientation))]
}

/** The batch slot of a detection in scan slot `slot`: orientSlot undone. */
export function batchSlot(slot, orientation) {
  const i = RING.indexOf(slot)
  if (i < 0 || isIdentity(orientation)) return slot
  const r = mod8(i - 2 * quarter(orientation))
  return RING[orientation.mirrored ? mod8(2 - r) : r]
}

// Least-squares similarity scan px → certificate mm with the given handedness (+1: a
// rotation and scale; −1: with a reflection), → its RMS in mm, or null under 3 pairs.
export function similarityRms(pairs, sign = 1) {
  if (pairs.length < 3) return null
  // x' = a·x − s·b·y + c, y' = b·x + s·a·y + d, with s = sign.
  const rows = []
  for (const p of pairs) {
    rows.push([p.px, -sign * p.py, 1, 0, p.xMm])
    rows.push([p.py * sign, p.px, 0, 1, p.yMm])
  }
  const N = Array.from({ length: 4 }, () => new Array(4).fill(0)),
    g = new Array(4).fill(0)
  for (const r of rows)
    for (let i = 0; i < 4; i++) {
      g[i] += r[i] * r[4]
      for (let j = 0; j < 4; j++) N[i][j] += r[i] * r[j]
    }
  const x = solveLinear(N, g)
  if (!x) return null
  let sum = 0
  for (const r of rows) {
    const e = r[0] * x[0] + r[1] * x[1] + r[2] * x[2] + r[3] * x[3] - r[4]
    sum += e * e
  }
  return Math.sqrt(sum / pairs.length)
}

// A scan's detections paired with the certificate through the slot map, read in this
// orientation: [{ px, py, xMm, yMm }].
export function orientedPairs(detections, cal, orientation) {
  const byId = new Map((cal?.marks ?? []).map((m) => [m.id, m]))
  return (detections ?? []).flatMap((d) => {
    const m = byId.get(cal?.slotMap?.[batchSlot(d.slot, orientation)])
    return m && Number.isFinite(d.px) && Number.isFinite(d.py) ? [{ px: d.px, py: d.py, xMm: m.xMm, yMm: m.yMm }] : []
  })
}

/**
 * The batch's handedness: the sign of the similarity that fits most scans as they are
 * (unturned). +1 or −1; +1 when no scan has three paired marks.
 * @param {Array<Array<{slot,px,py}>>} detectionsPerScan
 */
export function batchHandedness(detectionsPerScan, cal) {
  let vote = 0
  for (const dets of detectionsPerScan) {
    const pairs = orientedPairs(dets, cal, IDENTITY_ORIENTATION)
    const pos = similarityRms(pairs, 1),
      neg = similarityRms(pairs, -1)
    if (pos == null || neg == null) continue
    if (pos < neg) vote++
    else if (neg < pos) vote--
  }
  return vote < 0 ? -1 : 1
}

/**
 * The orientation of one scan that fits the certificate best.
 * @param {Array<{slot:string, px:number, py:number}>} detections  the scan's marks
 * @param {object} cal  the sensor's fiducialCalibration ({ slotMap, marks })
 * @param {object} [opts]
 * @param {1|-1} [opts.sign]  the batch's handedness (batchHandedness); a mirrored reading takes the other
 * @param {{rotationK:number, mirrored?:boolean}|null} [opts.hint]  the rotation probe's answer, when decisive
 * @param {number} [opts.ratio]  how many times better than any other the winner must fit
 * @param {number} [opts.floorMm]  fits better than this count as equal (measurement noise)
 * @returns {{ orientation, rmsMm: number|null, decided: boolean,
 *             source: 'layout'|'hint'|'unturned'|'none', tied: object[] }}
 */
export function bestFiducialOrientation(detections, cal, { sign = 1, hint = null, ratio = 3, floorMm = 0.002 } = {}) {
  const fits = FIDUCIAL_ORIENTATIONS.map((orientation) => ({
    orientation,
    // Mirrored, the scan's handedness is the batch's reversed.
    rmsMm: similarityRms(orientedPairs(detections, cal, orientation), orientation.mirrored ? -sign : sign),
  })).filter((f) => f.rmsMm != null)
  if (!fits.length) return { orientation: IDENTITY_ORIENTATION, rmsMm: null, decided: false, source: 'none', tied: [] }
  fits.sort((a, b) => a.rmsMm - b.rmsMm)
  const limit = Math.max(fits[0].rmsMm * ratio, floorMm)
  const tied = fits.filter((f) => f.rmsMm <= limit)
  if (tied.length === 1) return { ...fits[0], decided: true, source: 'layout', tied }
  const byHint = hint && tied.find((f) => sameOrientation(f.orientation, hint))
  if (byHint) return { ...byHint, decided: true, source: 'hint', tied }
  const unturned = tied.find((f) => isIdentity(f.orientation))
  if (unturned) return { ...unturned, decided: false, source: 'unturned', tied }
  return { ...fits[0], decided: false, source: 'layout', tied }
}

/**
 * Every scan's orientation for one film sensor's batch: the batch's handedness from all
 * scans, then each scan's best reading. A scan that already has an orientation
 * (image.fiducialOrientation) keeps it; a scan whose reading is not decided stays as
 * the slot map assumes. Réseau lattices (slots off the ring) are left alone.
 * @param {Array<{ id, name?, fiducialDetections?, fiducialOrientation? }>} images
 * @returns {Map<id, { orientation, decided, source, rmsMm }>} only the scans read
 *   other than unturned
 */
export function batchFiducialOrientations(images, cal, opts = {}) {
  const out = new Map()
  if (!cal?.slotMap || !cal?.marks?.length) return out
  if (!Object.keys(cal.slotMap).some((s) => RING.includes(s))) return out
  const sign = batchHandedness(
    images.map((img) => img.fiducialDetections ?? []),
    cal,
  )
  for (const img of images) {
    if (img.fiducialOrientation) continue
    const r = bestFiducialOrientation(img.fiducialDetections ?? [], cal, { sign, ...opts })
    if (r.decided && !isIdentity(r.orientation)) out.set(img.id, r)
  }
  return out
}

/**
 * The images of one film sensor's batch as the Sparse Model run reads them: each scan
 * that lay turned or mirrored on the scanner carries its orientation
 * (batchFiducialOrientations); the others are returned as they are. For whatever pairs
 * marks with the certificate outside the run (the calibration's report, text masking),
 * so it fits what the run will fit.
 * @param {Array<{ id, fiducialDetections?, fiducialOrientation? }>} images
 */
export function withFiducialOrientations(images, cal) {
  const turned = batchFiducialOrientations(images ?? [], cal)
  if (!turned.size) return images ?? []
  return images.map((img) =>
    turned.has(img.id) ? { ...img, fiducialOrientation: turned.get(img.id).orientation } : img,
  )
}

/**
 * withFiducialOrientations over images of several sensors, each batch by its sensor:
 * → Map image id → { rotationK, mirrored } for the scans read turned or mirrored.
 * @param {Array<{ id, sensorId, fiducialDetections? }>} images
 * @param {(img) => object|null} sensorOf
 */
export function scanOrientations(images, sensorOf) {
  const bySensor = new Map()
  for (const img of images ?? []) {
    const s = sensorOf(img)
    if (s?.kind !== 'film' || !s.fiducialCalibration?.marks?.length || img.sensorId == null) continue
    if (!bySensor.has(img.sensorId)) bySensor.set(img.sensorId, { cal: s.fiducialCalibration, images: [] })
    bySensor.get(img.sensorId).images.push(img)
  }
  const out = new Map()
  for (const { cal, images: group } of bySensor.values())
    for (const [id, r] of batchFiducialOrientations(group, cal)) out.set(id, r.orientation)
  return out
}
