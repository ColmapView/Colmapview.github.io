// Placing a photo the model cannot resect, from its relative orientation to two or more
// registered photos (the step of global SfM, used here only where incremental
// resection is stuck).
//
// Resection needs 3D points, and a photo at the end of a strip or the edge of a block
// often has none to resect against: the ground it shares with a registered neighbour is
// seen by that neighbour alone, so it was never triangulated (HistoriX Iceland 1980:
// F-9454 had 1,115 verified matches to two registered photos and 0 of the 20
// correspondences PnP needs). Its matches to each registered photo still fix the
// relative orientation: the essential matrix gives the rotation and the direction from
// that photo to the new one. With two or more partners the directions cross at the
// camera centre, which also fixes the scale.
//
// Guards (each a reason to leave the photo out):
//  - each partner pair needs minPairInliers essential-matrix inliers;
//  - the rotations from the partners agree within maxRotDiffDeg;
//  - the rays cross at maxRayAngleDeg ≥ minRayAngleDeg (partners along one line, as the
//    previous photos of the same strip, leave the position along it undetermined);
//  - the camera lies in front of every partner along its ray, and the rays pass within
//    maxRayGapFrac of the mean distance of the crossing.
// Over a plane each pair's essential matrix has two exact solutions (the planar twin,
// essential.js); every combination of the partners' candidates is tried and the
// consistent one is kept, so the twin is what the other partner contradicts.
//
// Pure (the WASM pose recovery aside); cameras are { R (3×3 rows), t, K } with
// X_cam = R·X_world + t.
import { ransacEssential } from './essential.js'
import { recoverPose } from './reconstruction.js'
import { solve3 } from '../mat3.js'

export const PLACEMENT_TUNING = {
  minPairInliers: 50,
  thresholdPx: 2, // essential-matrix inlier threshold (Sampson, px)
  maxRotDiffDeg: 2,
  minRayAngleDeg: 5,
  maxRayGapFrac: 0.02,
  maxPartners: 4, // the strongest partners only (combinations grow as 4^n)
  // With one partner (or rays that don't cross), the strongest partner's rotation and ray
  // and anchors (3D points of the model the photo already sees) fix the distance along the
  // ray: this many must agree within anchorGatePx.
  minAnchors: 3,
  anchorGatePx: 4,
  anchorRelTol: 0.03, // … or ask for the same distance within this share
}

const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]))
const tr = (A) => [0, 1, 2].map((j) => [A[0][j], A[1][j], A[2][j]])
const mv = (A, v) => A.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = (v) => Math.hypot(v[0], v[1], v[2])
const unit = (v) => {
  const n = norm(v)
  return n > 0 ? v.map((x) => x / n) : v
}
/** The angle between two rotations (degrees). */
export function rotationAngleDeg(A, B) {
  const M = mul(A, tr(B))
  const c = (M[0][0] + M[1][1] + M[2][2] - 1) / 2
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI
}
export const cameraCentre = (cam) => mv(tr(cam.R), cam.t).map((x) => -x)

/**
 * The point nearest a set of rays { C, d (unit) } in least squares, with each ray's
 * distance along itself (s) and from it (gap), and the widest angle between two rays.
 */
export function crossRays(rays) {
  const A = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  const b = [0, 0, 0]
  for (const { C, d } of rays)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const m = (i === j ? 1 : 0) - d[i] * d[j]
        A[i][j] += m
        b[i] += m * C[j]
      }
  const X = solve3(A, b)
  if (!X) return null
  const along = rays.map(({ C, d }) =>
    dot(
      d,
      X.map((x, i) => x - C[i]),
    ),
  )
  const gaps = rays.map(({ C, d }, k) => norm(X.map((x, i) => x - C[i] - along[k] * d[i])))
  let maxAngle = 0
  for (let i = 0; i < rays.length; i++)
    for (let j = 0; j < i; j++) {
      const a = (Math.acos(Math.max(-1, Math.min(1, dot(rays[i].d, rays[j].d)))) * 180) / Math.PI
      maxAngle = Math.max(maxAngle, a)
    }
  return { X, along, gaps, maxAngleDeg: maxAngle }
}

const toNorm = (p, K) => [(p.x - K.cx) / K.fx, (p.y - K.cy) / K.fy]

/**
 * The distance along a partner's ray that anchors fix. cands: the partner's candidate
 * orientations [{ R, C, d }]; anchors: [{ X: [x, y, z] (model), x, y (pixels) }].
 * Per anchor the distance solves the projection in closed form; the distance most
 * anchors agree with (within gatePx) is kept, refined as their median.
 * → { R, t, inliers, of } or null.
 */
export function placeAlongRay(cands, anchors, K, { minAnchors = 3, gatePx = 4, relTol = 0.03 } = {}) {
  let best = null
  for (const cand of cands) {
    const B = mv(cand.R, cand.d)
    const pre = anchors.map((a) => {
      const A = mv(
        cand.R,
        a.X.map((v, i) => v - cand.C[i]),
      )
      const xn = (a.x - K.cx) / K.fx,
        yn = (a.y - K.cy) / K.fy
      // x_cam(s) = A − s·B must project to (xn, yn): two equations linear in s.
      const n1 = A[0] - xn * A[2],
        d1 = B[0] - xn * B[2],
        n2 = A[1] - yn * A[2],
        d2 = B[1] - yn * B[2]
      const den = d1 * d1 + d2 * d2
      return { A, a, s: den > 1e-12 ? (n1 * d1 + n2 * d2) / den : NaN }
    })
    const errAt = (q, s) => {
      const c = q.A.map((v, i) => v - s * B[i])
      if (!(c[2] > 0)) return Infinity
      return Math.hypot(K.fx * (c[0] / c[2]) + K.cx - q.a.x, K.fy * (c[1] / c[2]) + K.cy - q.a.y)
    }
    // An anchor agrees when it projects within gatePx at that distance, or asks for the
    // same distance within relTol: the ray's rotation, fixed from the pair, is good to a
    // fraction of a degree, which at a long range is several pixels on the ground.
    for (const q of pre) {
      if (!(q.s > 0)) continue
      const inl = pre.filter((o) => errAt(o, q.s) <= gatePx || (o.s > 0 && Math.abs(o.s - q.s) <= relTol * q.s))
      if (!best || inl.length > best.inl.length) best = { cand, inl, B }
    }
  }
  if (!best || best.inl.length < minAnchors) {
    // What a refusal shows: each anchor's distance, and its error at the best one.
    const b = best ?? { cand: cands[0], inl: [] }
    const B = mv(b.cand.R, b.cand.d)
    const s0 = b.inl[0]?.s ?? NaN
    const per = anchors.map((a) => {
      const A = mv(
        b.cand.R,
        a.X.map((v, i) => v - b.cand.C[i]),
      )
      const xn = (a.x - K.cx) / K.fx,
        yn = (a.y - K.cy) / K.fy
      const d1 = B[0] - xn * B[2],
        d2 = B[1] - yn * B[2]
      const sv = ((A[0] - xn * A[2]) * d1 + (A[1] - yn * A[2]) * d2) / (d1 * d1 + d2 * d2)
      return sv.toPrecision(4)
    })
    return {
      failed: true,
      detail: `anchor distances ${per.join(', ')} (best ${Number(s0).toPrecision(4)}, ${b.inl.length} agree)`,
    }
  }
  const ss = best.inl.map((q) => q.s).sort((a, b) => a - b)
  const s = ss[ss.length >> 1]
  const C = best.cand.C.map((v, i) => v + s * best.cand.d[i])
  const R = best.cand.R
  return { R, t: mv(R, C).map((x) => -x), inliers: best.inl.length, of: anchors.length }
}

/**
 * partners: [{ cam: { R, t, K }, ptsReg: [{ x, y }], ptsNew: [{ x, y }] }] (the matches
 * between a registered photo and the new one, pixels); K: the new photo's intrinsics.
 * → { ok: true, R, t, partners, rayAngleDeg, gapFrac, inliers } or { ok: false, reason }.
 */
export async function placeFromPartners(partners, K, cfg = {}, anchors = []) {
  const c = { ...PLACEMENT_TUNING, ...cfg }
  // Each partner's candidate orientations of the new photo: rotation, and the ray from
  // the partner's centre towards the new camera.
  const options = []
  for (const p of partners) {
    if (p.ptsReg.length < c.minPairInliers) continue
    const x1 = p.ptsReg.map((q) => toNorm(q, p.cam.K)),
      x2 = p.ptsNew.map((q) => toNorm(q, K))
    const r = ransacEssential(x1, x2, { thresh: c.thresholdPx / ((p.cam.K.fx + K.fx) / 2) })
    if (!r || r.count < c.minPairInliers) continue
    const inA = [],
      inB = []
    r.inliers.forEach((v, i) => {
      if (v) {
        inA.push(p.ptsReg[i])
        inB.push(p.ptsNew[i])
      }
    })
    const C = cameraCentre(p.cam)
    const cands = []
    for (const alt of r.alternatives) {
      const pose = await recoverPose(inA, inB, alt.E, p.cam.K, K)
      if (!pose) continue
      // X_new = Rrel·X_reg + s·trel, so R_new = Rrel·R_reg and C_new = C_reg − s·R_newᵀ·trel.
      const R = mul(pose.R, p.cam.R)
      const d = unit(mv(tr(R), pose.t).map((x) => -x))
      cands.push({ R, C, d, count: alt.count })
    }
    if (cands.length) options.push({ cands, count: r.count })
  }
  // One strong partner (or rays that won't cross): its ray and the anchors.
  const alongRay = () => {
    if (!options.length || anchors.length < c.minAnchors) return null
    const strongest = [...options].sort((a, b) => b.count - a.count)[0]
    const r = placeAlongRay(strongest.cands, anchors, K, {
      minAnchors: c.minAnchors,
      gatePx: c.anchorGatePx,
      relTol: c.anchorRelTol,
    })
    if (r && !r.failed)
      return { ok: true, method: 'ray', R: r.R, t: r.t, partners: 1, anchors: r.inliers, inliers: strongest.count }
    return { ok: false, rayDetail: r?.detail ?? 'no anchor distance' }
  }
  if (options.length < 2) {
    const r = alongRay()
    if (r?.ok) return r
    return {
      ok: false,
      reason: `relative orientation to ${options.length} registered photo(s); 2 are needed`,
      detail:
        `pairs ${partners.map((p) => p.ptsReg.length).join(', ')} matches; essential-matrix inliers needed ` +
        `${c.minPairInliers}; ${anchors.length} anchors (${c.minAnchors} needed)${r?.rayDetail ? `; ${r.rayDetail}` : ''}`,
    }
  }
  options.sort((a, b) => b.count - a.count)
  const use = options.slice(0, c.maxPartners)
  // The reason a photo is left out: that of the combination that passed the most checks
  // (the planar twins of a pair fail early and say little).
  let best = null,
    why = 'no consistent combination',
    whyStage = -1
  const fail = (stage, reason) => {
    if (stage >= whyStage) {
      whyStage = stage
      why = reason
    }
  }
  const pick = (k, chosen) => {
    if (k === use.length) {
      for (let i = 0; i < chosen.length; i++)
        for (let j = 0; j < i; j++)
          if (rotationAngleDeg(chosen[i].R, chosen[j].R) > c.maxRotDiffDeg) {
            fail(0, 'the partners disagree on the rotation')
            return
          }
      const cr = crossRays(chosen)
      if (!cr) return
      if (cr.maxAngleDeg < c.minRayAngleDeg) {
        fail(1, `the rays cross at ${cr.maxAngleDeg.toFixed(1)}°, under ${c.minRayAngleDeg}°`)
        return
      }
      if (cr.along.some((s) => !(s > 0))) {
        fail(2, 'the camera falls behind a partner')
        return
      }
      const mean = cr.along.reduce((a, b) => a + b, 0) / cr.along.length
      const gapFrac = Math.max(...cr.gaps) / mean
      if (gapFrac > c.maxRayGapFrac) {
        fail(3, `the rays miss each other by ${(100 * gapFrac).toFixed(1)} % of the distance`)
        return
      }
      const score = chosen.reduce((s, o) => s + o.count, 0)
      if (!best || score > best.score) best = { score, chosen, cr, gapFrac }
      return
    }
    for (const cand of use[k].cands) pick(k + 1, [...chosen, cand])
  }
  pick(0, [])
  // What the debug log shows of a refusal: each partner's inliers and candidates, and the
  // smallest rotation disagreement over all combinations (degrees).
  let minRotDiff = Infinity
  const scan = (k, chosen) => {
    if (k === use.length) {
      let worst = 0
      for (let i = 0; i < chosen.length; i++)
        for (let j = 0; j < i; j++) worst = Math.max(worst, rotationAngleDeg(chosen[i].R, chosen[j].R))
      minRotDiff = Math.min(minRotDiff, worst)
      return
    }
    for (const cand of use[k].cands) scan(k + 1, [...chosen, cand])
  }
  if (!best) {
    const r = alongRay()
    if (r?.ok) return r
    scan(0, [])
    return {
      ok: false,
      reason: why,
      detail: `partners ${use.map((o) => `${o.count} inliers / ${o.cands.length} candidate${o.cands.length === 1 ? '' : 's'}`).join(', ')}; smallest rotation disagreement ${minRotDiff.toFixed(2)}°; ${anchors.length} anchors${r?.rayDetail ? `; ${r.rayDetail}` : ''}`,
    }
  }
  // The rotation of the strongest partner (they agree within maxRotDiffDeg); the bundle
  // adjustment that follows registration refines both.
  const R = best.chosen[0].R
  const t = mv(R, best.cr.X).map((x) => -x)
  return {
    ok: true,
    method: 'rays',
    R,
    t,
    partners: best.chosen.length,
    rayAngleDeg: best.cr.maxAngleDeg,
    gapFrac: best.gapFrac,
    inliers: best.score,
  }
}
