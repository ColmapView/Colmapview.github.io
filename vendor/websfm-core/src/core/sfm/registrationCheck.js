// Registration plausibility: does each registered camera agree with the epipolar
// geometry of its strongest verified pairs? (pure, operates on the run's own state)
//
// Incremental registration can accept a wrong pose and keep it. On South Building
// (128 images, 2026-10-16) a chain of cameras along a corner registered one after the
// other with falling support — 332 at 189/254 PnP inliers, 333 at 61/72 and 334 at 55/62,
// 2–4.5 px — while the images they overlap most (147–153, up to 1,137 verified matches)
// only joined later through another part of the model. 333/334 triangulated their own
// points, so they were self-consistent: residual statistics, the track filter and every
// BA were satisfied, and both ended ~2 units off (out of a 9-unit scene).
//
// What does expose them is the pairwise geometry the matcher verified. For a camera and
// one of its pair partners, the two registered poses imply a fundamental matrix; the
// pair's matches must satisfy it. Scored as the median Sampson distance over a sample
// of the pair's matches, then the median over the camera's `topPairs` strongest pairs
// to registered partners: on that run the two misplaced cameras scored 19–21 px and every
// other camera ≤ 1.05 px (model median 0.42 px).
//
// A camera can also sit wrong with a small median: placed early from a few correspondences
// (South Building with sub-pixel SIFT, 11-28: P1180308 on 39/86 PnP inliers), it scored
// 3.4 px against its five strongest pairs, under the limit, while four of the five
// disagreed with the model (two at 10–12 px, two with most matches on different model
// points); re-placed against the finished model it took 3,839/3,874 inliers and sat
// right. So a camera is also taken out when more than half of its strongest pairs disagree
// with the model by the pair check's own test (pairAgreement.js), and placed again. On
// the gate's nine sets no correctly placed camera had even one such pair among its five
// strongest (12-08). A repeated façade can give a correctly placed photo strong false
// pairs, so this test only re-places: a camera it flags stays in where it lands again,
// and is left out only if the epipolar test then flags it.
//
// Pure apart from `deregisterCamera`, which edits the track store in place.

import { asPairList } from './matchCodec.js'
import { scorePairAgreement, PAIR_CONFLICTS, PAIR_UNSCORED } from './pairAgreement.js'
import { mul3 } from '../mat3.js'

export const REGISTRATION_CHECK_DEFAULTS = {
  topPairs: 5, // a camera's strongest pairs to registered partners that are scored
  samplesPerPair: 200, // matches sampled per pair (evenly spaced)
  factor: 10, // flagged above factor × the model's median score …
  minPx: 5, // … and above this floor (detection px, × the run's scale factor)
  overruledMinScored: 3, // of the strongest pairs, at least this many scored to judge "overruled"
}

const tr3 = (A) => [0, 1, 2].map((i) => [0, 1, 2].map((j) => A[j][i]))
const kInv = (K) => [
  [1 / K.fx, 0, -K.cx / K.fx],
  [0, 1 / K.fy, -K.cy / K.fy],
  [0, 0, 1],
]

// The fundamental matrix two registered cameras imply (x_b·F·x_a = 0, pixel coords).
export function fundamentalFromPoses(a, b) {
  const R = mul3(b.R, tr3(a.R))
  const ta = R.map((r) => r[0] * a.t[0] + r[1] * a.t[1] + r[2] * a.t[2])
  const t = b.t.map((v, k) => v - ta[k])
  const tx = [
    [0, -t[2], t[1]],
    [t[2], 0, -t[0]],
    [-t[1], t[0], 0],
  ]
  return mul3(mul3(tr3(kInv(b.K)), mul3(tx, R)), kInv(a.K))
}

// Median Sampson distance (px) of a pair's matches under F; null without usable matches.
// `kpA`/`kpB` are KeypointSets ({ xy }); `matches` a pair's packed match list.
export function pairSampsonMedianPx(F, kpA, kpB, matches, samples = REGISTRATION_CHECK_DEFAULTS.samplesPerPair) {
  const m = asPairList(matches)
  const n = m.length
  if (!n) return null
  const step = Math.max(1, Math.floor(n / samples))
  const errs = []
  for (let i = 0; i < n; i += step) {
    const a = m.a(i),
      b = m.b(i)
    const x1 = kpA.xy[2 * a],
      y1 = kpA.xy[2 * a + 1],
      x2 = kpB.xy[2 * b],
      y2 = kpB.xy[2 * b + 1]
    // A keypoint dropped at ingest (fisheye, far off-axis) is NaN.
    // eslint-disable-next-line no-self-compare
    if (x1 !== x1 || x2 !== x2) continue
    const l0 = F[0][0] * x1 + F[0][1] * y1 + F[0][2]
    const l1 = F[1][0] * x1 + F[1][1] * y1 + F[1][2]
    const l2 = F[2][0] * x1 + F[2][1] * y1 + F[2][2]
    const r0 = F[0][0] * x2 + F[1][0] * y2 + F[2][0]
    const r1 = F[0][1] * x2 + F[1][1] * y2 + F[2][1]
    const d = Math.sqrt(l0 * l0 + l1 * l1 + r0 * r0 + r1 * r1)
    if (d > 0) errs.push(Math.abs(x2 * l0 + y2 * l1 + l2) / d)
  }
  if (!errs.length) return null
  errs.sort((p, q) => p - q)
  return errs[errs.length >> 1]
}

// Score every registered camera; flag the ones far off the model's norm, and (with
// `agreement`) the ones most of whose strongest pairs the model overrules.
//   cameras      Map uuid → { R, t, K }        pairs  [{ idA, idB, matches, inlierCount, weak? }]
//   keypointsAt  img index → KeypointSet       ids    { img(uuid) }
//   scale        the run's detection-scale factor (px gates follow detection resolution)
//   agreement    { pointsOf, epiTolPx, agreeFrac, minSplit, minMatches }: the pair check's
//                inputs (pairAgreement.js scorePairAgreement); without it only the
//                epipolar test runs
// Returns { scores: Map uuid → px, median, limit, flagged: [{ uuid, px, reason, overruled?, scored? }] }
// (epipolar outliers first, worst first; then the overruled, most overruled first).
// reason 'epipolar': its median Sampson error is over the limit; 'overruled': more than
// half of its scored strongest pairs disagree with the model, the error under the limit.
export function registrationOutliers({ cameras, pairs, keypointsAt, ids, scale = 1, cfg = {}, agreement = null }) {
  const c = { ...REGISTRATION_CHECK_DEFAULTS, ...cfg }
  const byCam = new Map()
  for (const e of pairs) {
    if (e.weak || !(e.inlierCount > 0) || !cameras.has(e.idA) || !cameras.has(e.idB)) continue
    for (const u of [e.idA, e.idB]) {
      if (!byCam.has(u)) byCam.set(u, [])
      byCam.get(u).push(e)
    }
  }
  const scores = new Map()
  const tops = new Map()
  for (const [u, es] of byCam) {
    const top = es.sort((p, q) => q.inlierCount - p.inlierCount).slice(0, c.topPairs)
    tops.set(u, top)
    const v = []
    for (const e of top) {
      const F = fundamentalFromPoses(cameras.get(e.idA), cameras.get(e.idB))
      const px = pairSampsonMedianPx(
        F,
        keypointsAt(ids.img(e.idA)),
        keypointsAt(ids.img(e.idB)),
        e.matches,
        c.samplesPerPair,
      )
      if (px != null) v.push(px)
    }
    if (!v.length) continue
    v.sort((p, q) => p - q)
    scores.set(u, v[v.length >> 1])
  }
  const all = [...scores.values()].sort((p, q) => p - q)
  const median = all.length ? all[all.length >> 1] : 0
  const limit = Math.max(c.factor * median, c.minPx * scale)
  const flagged = [...scores]
    .filter(([, px]) => px > limit)
    .map(([uuid, px]) => ({ uuid, px, reason: 'epipolar' }))
    .sort((p, q) => q.px - p.px)
  if (agreement) {
    const status = pairStatuses([...tops.values()].flat(), cameras, ids, keypointsAt, agreement)
    const over = []
    for (const [u, top] of tops) {
      if (!scores.has(u) || scores.get(u) > limit) continue
      let scored = 0,
        overruled = 0
      for (const e of top) {
        const st = status.get(e)
        if (st === PAIR_UNSCORED) continue
        scored++
        if (st === PAIR_CONFLICTS) overruled++
      }
      if (scored >= c.overruledMinScored && 2 * overruled > scored)
        over.push({ uuid: u, px: scores.get(u), reason: 'overruled', overruled, scored })
    }
    over.sort((p, q) => q.overruled / q.scored - p.overruled / p.scored || q.px - p.px)
    flagged.push(...over)
  }
  return { scores, median, limit, flagged }
}

// Each pair (once, however many cameras list it among their strongest) scored against the
// model as the pair check scores it. → Map pair → PAIR_* status.
function pairStatuses(pairs, cameras, ids, keypointsAt, { pointsOf, epiTolPx, agreeFrac, minSplit, minMatches }) {
  const unique = [...new Set(pairs)]
  const scored = scorePairAgreement({
    pairs: unique,
    cameraOf: (u) => cameras.get(u) ?? null,
    keypointsOf: (u) => keypointsAt(ids.img(u)),
    pointsOf,
    epiTolPx,
    agreeFrac,
    minSplit,
    minMatches,
  })
  return new Map(unique.map((e, i) => [e, scored[i].status]))
}

// After the flagged cameras were taken out and placed again: which stay and which are
// left out. A camera that did not register again is left out; one the epipolar test
// flags again is left out (an unregistered camera is better than a misplaced one); one
// flagged only as overruled stays where it landed, whatever the second check says of its
// pairs (a correctly placed photo can have strong false pairs; see the top of the file).
//   first   the flagged list that took them out    second  registrationOutliers after
// → { readmitted: [uuid], dropped: [uuid] }
export function recheckVerdicts(first, second, isRegistered) {
  const stillOff = new Set(second.filter((f) => f.reason === 'epipolar').map((f) => f.uuid))
  const readmitted = [],
    dropped = []
  for (const { uuid } of first) {
    if (!isRegistered(uuid) || stillOff.has(uuid)) dropped.push(uuid)
    else readmitted.push(uuid)
  }
  return { readmitted, dropped }
}

// Take a camera out of the model: its views leave every track, points left with fewer
// than two views go, and the camera is no longer registered. The caller compacts the
// store afterwards (refreshTracks). Returns the number of points removed.
export function deregisterCamera({ uuid, cameras, registeredUuids, tracks, ids }) {
  const img = ids.img(uuid)
  const touched = []
  tracks.forEachPoint((p) => {
    if (tracks.viewKp(p, img) >= 0) touched.push(p)
  })
  let removed = 0
  for (const p of touched) {
    tracks.removeView(p, img)
    if (tracks.viewCount(p) < 2) {
      tracks.removePoint(p)
      removed++
    }
  }
  cameras.delete(uuid)
  registeredUuids?.delete(uuid)
  return removed
}
