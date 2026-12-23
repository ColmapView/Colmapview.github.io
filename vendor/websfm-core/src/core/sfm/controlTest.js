// The control check and the a posteriori precision of the last survey-held bundle
// adjustment (bundle/precision.rs through reconstruction.js parsePrecision).
//
// Data snooping (Baarda 1968) on the control: every camera position and GCP is tested
// against where the rest of the solve puts it (the leave-one-out offset and its χ²
// statistic, computed in the crate). The group's declared precision is often optimistic
// (consumer GNSS given as 2 cm), which would fail every item alike: the statistics are
// first divided by a robust group scale, the median ratio to the χ² median, so a test
// finds the items that disagree with the others, not a declared σ that is too small.
// Camera positions that fail are left out and the stage is solved again; GCPs that fail
// are named and kept (a user typed them; the Quality Report shows the offset).
//
// The precision is the solve's cofactor matrix scaled by its variance factor σ0²: the
// σ of each camera's position (E, N, Up in the survey frame) and orientation, and of each
// tie point horizontally and vertically, in metres and degrees.

import { median } from '../stats.js'

// χ²(dof) cumulative distribution for dof 1–3, in closed form.
function erf(x) {
  // Abramowitz & Stegun 7.1.26 (|error| < 1.5e-7).
  const t = 1 / (1 + 0.3275911 * Math.abs(x))
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)
  return x >= 0 ? y : -y
}
export function chi2Cdf(x, dof) {
  if (!(x > 0)) return 0
  if (dof === 1) return erf(Math.sqrt(x / 2))
  if (dof === 2) return 1 - Math.exp(-x / 2)
  if (dof === 3) return erf(Math.sqrt(x / 2)) - Math.sqrt((2 * x) / Math.PI) * Math.exp(-x / 2)
  return NaN
}

// The χ²(dof) value exceeded with probability `alpha` (dof 1–3).
export function chi2Critical(dof, alpha) {
  let lo = 0,
    hi = 200
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (1 - chi2Cdf(mid, dof) > alpha) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}
// The statuses whose control items carry a test: the full precision, and the approximate one
// of a model too large to invert (bundle/precision.rs PRECISION_APPROX).
const TESTED = new Set(['ok', 'approximate'])
const CHI2_MEDIAN = [NaN, chi2Critical(1, 0.5), chi2Critical(2, 0.5), chi2Critical(3, 0.5)]

// The group scale s² ≥ 1: the median of T / median χ²(dof) over the checked items, when at
// least `minItems` are checked (fewer cannot tell a bad item from a bad σ); else 1.
export function groupScale(items, minItems) {
  const ratios = items.filter((q) => q.dof > 0 && Number.isFinite(q.T)).map((q) => q.T / CHI2_MEDIAN[q.dof])
  if (ratios.length < minItems) return 1
  return Math.max(1, median(ratios))
}

/**
 * The verdicts on the control of one solve.
 *   rec   lastPrecision of bundleSession.js: { precision, uuids, anchorNames, demCount }
 *   opts  { alpha, minItems, maxExcludedShare }
 * → { positions: { checked, scale, failing: [item], excluded: [item], systematic },
 *     gcps: { checked, scale, failing: [item] } }, item = { uuid | name, T, dof, r, d, ratio }
 *   `ratio` is T / (s² · critical): past 1 it fails. `systematic`: more positions fail than
 *   maxExcludedShare of those checked: the positions disagree with the photos as a whole
 *   (a datum, a lever arm, a time offset), and none is left out.
 */
export function controlVerdicts(rec, { alpha = 0.001, minItems = 5, maxExcludedShare = 0.1 } = {}) {
  const p = rec?.precision
  const empty = { checked: 0, scale: 1, failing: [] }
  if (!p || !TESTED.has(p.status)) return { positions: { ...empty, excluded: [], systematic: false }, gcps: empty }
  const crit = [NaN, chi2Critical(1, alpha), chi2Critical(2, alpha), chi2Critical(3, alpha)]
  const judge = (items) => {
    const checked = items.filter((q) => q.dof > 0 && Number.isFinite(q.T))
    const scale = groupScale(checked, minItems)
    const failing = checked
      .map((q) => ({ ...q, ratio: q.T / (scale * crit[q.dof]) }))
      .filter((q) => q.ratio > 1)
      .sort((a, b) => b.ratio - a.ratio)
    return { checked: checked.length, scale, failing }
  }
  const positions = judge(p.priors.map((q) => ({ uuid: rec.uuids[q.index], T: q.T, dof: q.dof, r: q.r, d: q.d })))
  const systematic = positions.failing.length > maxExcludedShare * positions.checked
  const demCount = rec.demCount ?? 0
  const gcps = judge(
    p.anchors.flatMap((q, i) =>
      i < demCount ? [] : [{ name: rec.anchorNames?.[i] ?? null, T: q.T, dof: q.dof, r: q.r, d: q.d }],
    ),
  )
  return {
    positions: { ...positions, excluded: systematic ? [] : positions.failing, systematic },
    gcps,
  }
}

// s·R·v: a solver-frame vector in the survey frame (fit = the SfM → survey similarity).
const toSurvey = (fit, v) => fit.R.map((row) => fit.scale * (row[0] * v[0] + row[1] * v[1] + row[2] * v[2]))
// s²·R·Σ·Rᵀ from (xx, xy, xz, yy, yz, zz) at `at`: the diagonal (E, N, Up variances).
function surveyDiag(fit, c, at) {
  const S = [
    [c[at], c[at + 1], c[at + 2]],
    [c[at + 1], c[at + 3], c[at + 4]],
    [c[at + 2], c[at + 4], c[at + 5]],
  ]
  return fit.R.map((row) => {
    let v = 0
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) v += row[a] * S[a][b] * row[b]
    return fit.scale * fit.scale * v
  })
}
const quantile = (sorted, q) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : NaN
const DEG = 180 / Math.PI

/**
 * The precision record for the run summary (plain data, metres and degrees).
 *   rec       lastPrecision: { stage, precision, uuids, fit, nTies, anchorNames, demCount }
 *   verdicts  controlVerdicts of the same record (after any rounds), or null; `alpha` as
 *             it was judged with
 *   metresPerUnit  of the survey frame
 *   excluded  [{ uuid, T, dof, d }] camera positions left out over the rounds
 * → { stage, status, sigma0, redundancy, groups: { key: { sigma0, r, n } },
 *     cameras: [{ uuid, e, n, u, x, y, z }] (σ, m and °; x, y about the camera's axes, z its
 *     swing), cameraStats: { e, n, u, tilt, swing } medians and { eMax, nMax, uMax },
 *     ties: { n, h: { median, p95 }, v: { median, p95 } } (h = √(σE² + σN²)),
 *     positions: [{ uuid, T, dof, r, d: [E, N, Up] m, ratio, verdict: 'pass' | 'fail' |
 *       'unchecked' | 'excluded' }], gcps: [same, by name],
 *     scales: { positions, gcps } }, or { stage, status } when the solve gave none.
 */
export function precisionSummary(rec, verdicts, { metresPerUnit = 1, excluded = [], alpha = 0.001 } = {}) {
  const p = rec?.precision
  if (!p) return null
  if (!TESTED.has(p.status)) return { stage: rec.stage, status: p.status }
  const s0 = p.sigma0Sq > 0 ? p.sigma0Sq : 1
  const m = metresPerUnit || 1
  const fit = rec.fit
  const groups = {}
  for (const [k, g] of Object.entries(p.groups)) {
    if (!(g.n > 0)) continue
    groups[k] = { sigma0: g.r > 0.5 ? Math.sqrt(Math.max(0, g.vpv / g.r)) : null, r: g.r, n: g.n }
  }
  const cameras = []
  for (let c = 0; c < rec.uuids.length; c++) {
    const at = c * 12
    if (!Number.isFinite(p.cameras[at])) continue
    const [e, n, u] = surveyDiag(fit, p.cameras, at).map((v) => m * Math.sqrt(Math.max(0, s0 * v)))
    const [x, y, z] = [at + 6, at + 9, at + 11].map((i) => DEG * Math.sqrt(Math.max(0, s0 * p.cameras[i])))
    cameras.push({ uuid: rec.uuids[c], e, n, u, x, y, z })
  }
  const sorted = (f) => Float64Array.from(cameras, f).sort()
  const med = (f) => quantile(sorted(f), 0.5)
  const cameraStats = cameras.length
    ? {
        e: med((c) => c.e),
        n: med((c) => c.n),
        u: med((c) => c.u),
        tilt: med((c) => Math.hypot(c.x, c.y)),
        swing: med((c) => c.z),
        eMax: Math.max(...cameras.map((c) => c.e)),
        nMax: Math.max(...cameras.map((c) => c.n)),
        uMax: Math.max(...cameras.map((c) => c.u)),
      }
    : null
  const h = [],
    v = []
  const nTies = Math.min(rec.nTies ?? Infinity, p.points.length / 2)
  const k2 = fit.scale * fit.scale * s0
  for (let i = 0; i < nTies; i++) {
    const tr = p.points[2 * i],
      up = p.points[2 * i + 1]
    if (!Number.isFinite(tr) || !Number.isFinite(up)) continue
    h.push(m * Math.sqrt(Math.max(0, k2 * (tr - up))))
    v.push(m * Math.sqrt(Math.max(0, k2 * up)))
  }
  const hs = Float64Array.from(h).sort(),
    vs = Float64Array.from(v).sort()
  const crit = [NaN, chi2Critical(1, alpha), chi2Critical(2, alpha), chi2Critical(3, alpha)]
  // `ratio`: the statistic against its limit (past 1 it fails), as controlVerdicts judged it.
  const item = (q, key, scale) => {
    const checked = q.dof > 0 && Number.isFinite(q.T)
    const ratio = checked ? q.T / (scale * crit[q.dof]) : null
    return {
      ...key,
      T: checked ? q.T : null,
      dof: q.dof,
      r: Number.isFinite(q.r) ? q.r : null,
      d: q.d.every(Number.isFinite) ? toSurvey(fit, q.d).map((x) => m * x) : null,
      ratio,
      verdict: !checked ? 'unchecked' : ratio > 1 ? 'fail' : 'pass',
    }
  }
  const posScale = verdicts?.positions.scale ?? 1
  const gcpScale = verdicts?.gcps.scale ?? 1
  const demCount = rec.demCount ?? 0
  return {
    stage: rec.stage,
    status: p.status,
    sigma0: Math.sqrt(s0),
    redundancy: p.redundancy,
    groups,
    cameras,
    cameraStats,
    ties: {
      n: hs.length,
      h: { median: quantile(hs, 0.5), p95: quantile(hs, 0.95) },
      v: { median: quantile(vs, 0.5), p95: quantile(vs, 0.95) },
    },
    positions: [
      ...p.priors.map((q) => item(q, { uuid: rec.uuids[q.index] }, posScale)),
      ...excluded.map((q) => ({
        uuid: q.uuid,
        T: q.T,
        dof: q.dof,
        r: q.r ?? null,
        d: q.dSurvey ?? null,
        verdict: 'excluded',
        ratio: q.ratio,
      })),
    ],
    gcps: p.anchors.flatMap((q, i) =>
      i < demCount ? [] : [item(q, { name: rec.anchorNames?.[i] ?? null }, gcpScale)],
    ),
    scales: { positions: posScale, gcps: gcpScale },
  }
}

// An excluded position's offset in metres in the survey frame, kept when it is left out
// (the next solve no longer reports it).
export function excludedRecord(q, fit, metresPerUnit = 1) {
  const m = metresPerUnit || 1
  return { ...q, dSurvey: q.d?.every(Number.isFinite) ? toSurvey(fit, q.d).map((x) => m * x) : null }
}

const fmtM = (v) => (Number.isFinite(v) ? `${v < 0.1 ? v.toFixed(3) : v.toFixed(2)} m` : '–')
const lenM = (d) => (d ? Math.hypot(...d) : NaN)
const listOf = (items, nameOf) =>
  items
    .slice(0, 6)
    .map((q) => `${nameOf(q)} (${fmtM(lenM(q.dSurvey ?? q.d))} off, ${q.ratio.toFixed(1)} × the limit)`)
    .join(', ') + (items.length > 6 ? ', …' : '')
const GROUP_LABEL = {
  ties: 'tie points',
  marks: 'GCP marks',
  gcps: 'GCPs',
  dem: 'DEM heights',
  positions: 'camera positions',
  orientations: 'camera orientations',
}

/**
 * The control check after the survey-held solves: up to `cfg.controlCheckRounds` times,
 * the camera positions that fail are left out and the last stage is solved again; the
 * GCPs that fail are named. Logs the verdicts and the precision.
 *   session  bundleSession.js (lastPrecision, excludePositions)
 *   rerun    async (stage) => solves that stage again ('positions' | 'gcps' | 'dem')
 *   nameOfCam  uuid → the photo's name
 * → the summary record (precisionSummary), or null when no held solve reported one.
 */
export async function runControlCheck({ session, rerun, cfg, log, nameOfCam, metresPerUnit = 1 }) {
  const opts = {
    alpha: cfg.controlCheckAlpha ?? 0.001,
    minItems: cfg.controlCheckMinItems ?? 5,
    maxExcludedShare: cfg.controlCheckMaxExcludedShare ?? 0.1,
  }
  const rounds = cfg.controlCheckRounds ?? 2
  let rec = session.lastPrecision()
  if (!rec) return null
  let verdicts = controlVerdicts(rec, opts)
  const excluded = []
  for (let round = 0; round < rounds && TESTED.has(rec.precision.status); round++) {
    const out = verdicts.positions.excluded
    if (!out.length) break
    for (const q of out) excluded.push(excludedRecord(q, rec.fit, metresPerUnit))
    session.excludePositions(out.map((q) => q.uuid))
    log(
      `Control check: ${out.length === 1 ? 'a camera position disagrees' : `${out.length.toLocaleString('en')} camera positions disagree`} ` +
        `with where the photos put ${out.length === 1 ? 'it' : 'them'}, past what their precision allows: ` +
        `${listOf(excluded.slice(-out.length), (q) => nameOfCam(q.uuid))}. Left out, and the model solved again ` +
        `without ${out.length === 1 ? 'it' : 'them'}. Check ${out.length === 1 ? 'it' : 'them'} in the pose table ` +
        '(a wrong value, a GNSS jump)',
      'warn',
      'Sparse',
    )
    const stage = rec.stage
    await rerun(stage)
    const next = session.lastPrecision()
    if (!next) {
      log(
        'Control check: the solve without those camera positions was not kept; the model stays as it was solved with them',
        'warn',
        'Sparse',
      )
      break
    }
    rec = next
    verdicts = controlVerdicts(rec, opts)
  }
  const { positions, gcps } = verdicts
  if (positions.systematic)
    log(
      `Control check: ${positions.failing.length.toLocaleString('en')} of ${positions.checked.toLocaleString('en')} camera ` +
        'positions disagree with the photos, too many to be single wrong values, so none is left out. A shared error ' +
        'is more likely: a vertical datum, the GNSS antenna offset, a time offset between camera and GNSS',
      'warn',
      'Sparse',
    )
  else if (positions.failing.length)
    log(
      `Control check: ${positions.failing.length.toLocaleString('en')} camera ${positions.failing.length === 1 ? 'position' : 'positions'} ` +
        `${excluded.length ? 'still ' : ''}${positions.failing.length === 1 ? 'disagrees' : 'disagree'} with the photos: ` +
        `${listOf(positions.failing, (q) => nameOfCam(q.uuid))}; kept${excluded.length ? `, after ${rounds.toLocaleString('en')} rounds` : ''}`,
      'warn',
      'Sparse',
    )
  if (gcps.failing.length)
    log(
      `Control check: ${gcps.failing.length === 1 ? 'a GCP disagrees' : `${gcps.failing.length.toLocaleString('en')} GCPs disagree`} ` +
        `with where the photos put ${gcps.failing.length === 1 ? 'it' : 'them'}: ` +
        `${listOf(
          gcps.failing.map((q) => ({ ...q, dSurvey: excludedRecord(q, rec.fit, metresPerUnit).dSurvey })),
          (q) => `"${q.name ?? '?'}"`,
        )}. Kept; check ${gcps.failing.length === 1 ? 'its' : 'their'} coordinates, accuracy and marks`,
      'warn',
      'Sparse',
    )
  const summary = precisionSummary(rec, verdicts, { metresPerUnit, excluded, alpha: opts.alpha })
  if (summary?.status === 'ok') {
    const cs = summary.cameraStats
    const groups = Object.entries(summary.groups)
      .filter(([, g]) => g.sigma0 != null)
      .map(([k, g]) => `${GROUP_LABEL[k]} ${g.sigma0.toFixed(2)}`)
    log(
      `A posteriori precision of the held solve: σ0 ${summary.sigma0.toFixed(2)} (redundancy ` +
        `${Math.round(summary.redundancy).toLocaleString('en')})` +
        (cs
          ? `; camera positions σ ${fmtM(cs.e)} E, ${fmtM(cs.n)} N, ${fmtM(cs.u)} up (median), orientations ` +
            `σ ${cs.tilt.toFixed(4)}° tilt, ${cs.swing.toFixed(4)}° swing`
          : '') +
        (summary.ties.n
          ? `; tie points σ ${fmtM(summary.ties.h.median)} horizontal, ${fmtM(summary.ties.v.median)} vertical (median of ` +
            `${summary.ties.n.toLocaleString('en')})`
          : '') +
        (groups.length ? `; σ0 by kind: ${groups.join(', ')}` : ''),
      'info',
      'Sparse',
    )
  } else if (summary?.status === 'approximate') {
    log(
      `A posteriori precision of the held solve: σ0 ${summary.sigma0.toFixed(2)} (redundancy ` +
        `${Math.round(summary.redundancy).toLocaleString('en')}). The model is too large to invert in the memory ` +
        "budget, so the cameras' and tie points' σ are not given, and the control check reads each item against the " +
        'rest of the block held as it is: it may miss a borderline error, but does not fail a right value',
      'info',
      'Sparse',
    )
  } else if (summary) {
    const why = {
      'too-large': 'the model is too large to invert in the memory budget',
      'singular': 'the solve is not determined (a weak network)',
      'no-datum': 'nothing fixes the position, rotation and scale',
    }
    log(`A posteriori precision not computed: ${why[summary.status] ?? summary.status}`, 'info', 'Sparse')
  }
  return summary
}
