// ── Epipolar-guided pair matching (pure) ─────────────────────────────────────
// Global matching decides each keypoint among all of the other photo's keypoints, so a
// feature with a near-twin elsewhere fails the ratio test and the pair never gets that
// match. Once both photos are registered the ambiguity is mostly gone: the match can
// only lie on a short stretch of the epipolar line, between where the depths the photo
// already sees put it. Per verified pair, each keypoint no track uses searches that
// stretch in the other photo among the keypoints no track uses, within `gatePx` of the
// line, and takes the best by descriptor distance when it is under the threshold
// measured from this run's multi-view tracks and clearly better than the runner-up
// there. Proposals are resolved best first, one keypoint to one match a pair. The
// caller triangulates them (tracks.js retriangulatePairs) and its filter and bundle
// adjustment treat the new points like any other.
//
// Descriptors are COLMAP-style uint8 (RootSIFT × 512), 128 per keypoint.
import { cameraCenter } from './geometry.js'
import { fillArray } from '../bigArray.js'

const DIM = 128

function dist2Below(a, ao, b, bo, bound) {
  let s = 0
  for (let i = 0; i < DIM; i += 16) {
    for (let j = i; j < i + 16; j++) {
      const d = a[ao + j] - b[bo + j]
      s += d * d
    }
    if (s > bound) return s
  }
  return s
}

// Depth of world point X in camera cam (z of R·X + t).
const depthIn = (cam, x, y, z) => cam.R[2][0] * x + cam.R[2][1] * y + cam.R[2][2] * z + cam.t[2]

// The range of depths each camera sees its tie points at, in one pass over the points:
// the `q` and 1 − q quantiles, widened by `widen` each way. → Map img → [lo, hi] (absent
// with fewer than `minPoints`).
export function depthRanges(tracks, camOfImg, { q = 0.02, widen = 1.25, minPoints = 20 } = {}) {
  const d = new Map()
  tracks.forEachPoint((p) => {
    const x = tracks.x(p),
      y = tracks.y(p),
      z = tracks.z(p)
    tracks.forEachView(p, (img) => {
      const cam = camOfImg(img)
      if (!cam) return
      const zc = depthIn(cam, x, y, z)
      if (!(zc > 0)) return
      let list = d.get(img)
      if (!list) d.set(img, (list = []))
      list.push(zc)
    })
  })
  const out = new Map()
  for (const [img, list] of d) {
    if (list.length < minPoints) continue
    const f = Float64Array.from(list).sort()
    out.set(img, [f[Math.floor(q * (f.length - 1))] / widen, f[Math.ceil((1 - q) * (f.length - 1))] * widen])
  }
  return out
}

function project(cam, x, y, z) {
  const R = cam.R,
    t = cam.t,
    K = cam.K
  const zc = R[2][0] * x + R[2][1] * y + R[2][2] * z + t[2]
  if (!(zc > 1e-9)) return null
  const xc = R[0][0] * x + R[0][1] * y + R[0][2] * z + t[0]
  const yc = R[1][0] * x + R[1][1] * y + R[1][2] * z + t[1]
  return [K.fx * (xc / zc) + K.cx, K.fy * (yc / zc) + K.cy]
}

// The world point at depth s on the ray of pixel (u, v) of cam.
function onRay(cam, C, u, v, s) {
  const K = cam.K,
    R = cam.R
  const x = (u - K.cx) / K.fx,
    y = (v - K.cy) / K.fy
  // R^T · [x, y, 1] · s + C … with C = −R^T t: the camera-frame point s·[x, y, 1].
  return [
    C[0] + s * (R[0][0] * x + R[1][0] * y + R[2][0]),
    C[1] + s * (R[0][1] * x + R[1][1] * y + R[2][1]),
    C[2] + s * (R[0][2] * x + R[1][2] * y + R[2][2]),
  ]
}

// The unused keypoints of one photo in a grid of `cell` px. → { cell, cols, rows, start, list, xy }
function unusedGrid(tracks, img, kps, cell) {
  let maxX = 0,
    maxY = 0
  const free = []
  for (let k = 0; k < kps.n; k++) {
    if (tracks.pointAt(img, k) >= 0) continue
    free.push(k)
    if (kps.xy[2 * k] > maxX) maxX = kps.xy[2 * k]
    if (kps.xy[2 * k + 1] > maxY) maxY = kps.xy[2 * k + 1]
  }
  const cols = Math.max(1, Math.ceil((maxX + 1) / cell)),
    rows = Math.max(1, Math.ceil((maxY + 1) / cell))
  const count = new Int32Array(cols * rows + 1)
  const cellOf = (k) =>
    Math.min(rows - 1, Math.max(0, Math.floor(kps.xy[2 * k + 1] / cell))) * cols +
    Math.min(cols - 1, Math.max(0, Math.floor(kps.xy[2 * k] / cell)))
  for (const k of free) count[cellOf(k) + 1]++
  for (let i = 0; i < cols * rows; i++) count[i + 1] += count[i]
  const list = new Int32Array(free.length)
  const fill = count.slice()
  for (const k of free) list[fill[cellOf(k)]++] = k
  return { cell, cols, rows, start: count, list, free }
}

// Depths in `cam` of the photo's tie points (keypoints a track uses), in a grid of
// `cell` px, so a keypoint's search can be bounded by the depths of its neighbours.
// → { cell, cols, rows, lo, hi, n } per cell: the smallest and largest depth and the count.
function tieDepthGrid(tracks, img, kps, cam, cell) {
  let maxX = 0,
    maxY = 0
  for (let k = 0; k < kps.n; k++) {
    if (kps.xy[2 * k] > maxX) maxX = kps.xy[2 * k]
    if (kps.xy[2 * k + 1] > maxY) maxY = kps.xy[2 * k + 1]
  }
  const cols = Math.max(1, Math.ceil((maxX + 1) / cell)),
    rows = Math.max(1, Math.ceil((maxY + 1) / cell))
  const lo = fillArray(new Float64Array(cols * rows), Infinity),
    hi = fillArray(new Float64Array(cols * rows), -Infinity),
    n = new Int32Array(cols * rows)
  for (let k = 0; k < kps.n; k++) {
    const p = tracks.pointAt(img, k)
    if (p < 0) continue
    const zc = depthIn(cam, tracks.x(p), tracks.y(p), tracks.z(p))
    if (!(zc > 0)) continue
    const c = Math.min(cols - 1, Math.floor(kps.xy[2 * k] / cell)),
      r = Math.min(rows - 1, Math.floor(kps.xy[2 * k + 1] / cell))
    const i = r * cols + c
    if (zc < lo[i]) lo[i] = zc
    if (zc > hi[i]) hi[i] = zc
    n[i]++
  }
  return { cell, cols, rows, lo, hi, n }
}

// The depth range a keypoint at (u, v) searches: its neighbours' tie-point depths
// (the rings of cells around it, out to `maxRing`, until `minNeighbours` are found),
// widened by `widen` and held inside the photo's whole range; the whole range where
// the neighbourhood has too few tie points.
function localRange(g, u, v, whole, { minNeighbours = 6, maxRing = 2, widen = 1.15 } = {}) {
  const c0 = Math.min(g.cols - 1, Math.max(0, Math.floor(u / g.cell))),
    r0 = Math.min(g.rows - 1, Math.max(0, Math.floor(v / g.cell)))
  let lo = Infinity,
    hi = -Infinity,
    count = 0
  for (let ring = 0; ring <= maxRing; ring++) {
    for (let r = r0 - ring; r <= r0 + ring; r++) {
      if (r < 0 || r >= g.rows) continue
      const edge = r === r0 - ring || r === r0 + ring
      for (let c = c0 - ring; c <= c0 + ring; c += edge ? 1 : 2 * ring) {
        if (c >= 0 && c < g.cols) {
          const i = r * g.cols + c
          if (g.n[i]) {
            count += g.n[i]
            if (g.lo[i] < lo) lo = g.lo[i]
            if (g.hi[i] > hi) hi = g.hi[i]
          }
        }
        if (ring === 0) break
      }
    }
    if (count >= minNeighbours && ring >= 1) break
  }
  if (count < minNeighbours) return whole
  return [Math.max(whole[0], lo / widen), Math.min(whole[1], hi * widen)]
}

/**
 * Proposed new matches of the verified `pairs` ({ idA, idB }) between registered
 * cameras. → { pairs: [{ idA, idB, matches: Uint32Array [a0, b0, …] }], stats }
 */
export function epipolarGuidedMatches({
  tracks,
  ids,
  cameras,
  pairs,
  keypointsAt,
  descriptorsAt,
  gatePx,
  maxDist2,
  ratio = 0.8,
  depthCell = 64,
}) {
  const stats = { pairs: 0, searched: 0, proposals: 0, matches: 0 }
  if (!(gatePx > 0) || !(maxDist2 > 0)) return { pairs: [], stats }
  const ratio2 = ratio * ratio
  tracks.reindex()
  const camOfImg = new Map()
  for (const [uuid, cam] of cameras) camOfImg.set(ids.img(uuid), cam)
  const ranges = depthRanges(tracks, (img) => camOfImg.get(img))
  const grids = new Map()
  const cell = Math.max(8, Math.ceil(2 * gatePx))
  const gridOf = (img, kps) => {
    if (!grids.has(img)) grids.set(img, unusedGrid(tracks, img, kps, cell))
    return grids.get(img)
  }
  const depthGrids = new Map()
  const depthGridOf = (img, kps, cam) => {
    if (!depthGrids.has(img)) depthGrids.set(img, tieDepthGrid(tracks, img, kps, cam, depthCell))
    return depthGrids.get(img)
  }
  const out = []
  for (const e of pairs) {
    const camA = cameras.get(e.idA),
      camB = cameras.get(e.idB)
    if (!camA || !camB) continue
    const iA = ids.img(e.idA),
      iB = ids.img(e.idB)
    const kA = keypointsAt(iA),
      kB = keypointsAt(iB)
    const dA = descriptorsAt(iA),
      dB = descriptorsAt(iB)
    const range = ranges.get(iA)
    if (!kA?.n || !kB?.n || !dA || !dB || !range) continue
    const gA = gridOf(iA, kA),
      gB = gridOf(iB, kB)
    if (!gA.free.length || !gB.free.length) continue
    stats.pairs++
    const dgA = depthGridOf(iA, kA, camA)
    const CA = cameraCenter(camA)
    const props = [] // [d2, a, b]
    const r2 = gatePx * gatePx
    for (const a of gA.free) {
      if ((a + 1) * DIM > dA.length) continue
      const u = kA.xy[2 * a],
        v = kA.xy[2 * a + 1]
      const near = localRange(dgA, u, v, range)
      const p0 = project(camB, ...onRay(camA, CA, u, v, near[0]))
      const p1 = project(camB, ...onRay(camA, CA, u, v, near[1]))
      if (!p0 || !p1) continue
      stats.searched++
      // The segment p0 → p1 widened by the gate: walk its major axis a cell at a time and,
      // in each, only the cells across that the widened segment covers (a long diagonal
      // segment's bounding box is mostly far from it).
      const sx = p1[0] - p0[0],
        sy = p1[1] - p0[1]
      const len2 = sx * sx + sy * sy
      const steep = Math.abs(sy) > Math.abs(sx)
      // Along the major axis (a), across it (b): coordinates and cell counts.
      const a0 = steep ? p0[1] : p0[0],
        a1 = steep ? p1[1] : p1[0],
        b0 = steep ? p0[0] : p0[1],
        b1 = steep ? p1[0] : p1[1]
      const nA = steep ? gB.rows : gB.cols,
        nB = steep ? gB.cols : gB.rows
      const aLo = Math.min(a0, a1),
        aHi = Math.max(a0, a1)
      const slope = a1 !== a0 ? (b1 - b0) / (a1 - a0) : 0
      const bAt = (a) => b0 + slope * (Math.min(aHi, Math.max(aLo, a)) - a0)
      const ca0 = Math.max(0, Math.floor((aLo - gatePx) / cell)),
        ca1 = Math.min(nA - 1, Math.floor((aHi + gatePx) / cell))
      let best = Infinity,
        second = Infinity,
        bestB = -1
      for (let ca = ca0; ca <= ca1; ca++) {
        const y0 = bAt(ca * cell),
          y1 = bAt((ca + 1) * cell)
        // The gate across a sloped line is wider than gatePx along the minor axis.
        const reach = gatePx * Math.sqrt(1 + slope * slope)
        const cb0 = Math.max(0, Math.floor((Math.min(y0, y1) - reach) / cell)),
          cb1 = Math.min(nB - 1, Math.floor((Math.max(y0, y1) + reach) / cell))
        for (let cb = cb0; cb <= cb1; cb++) {
          const ci = steep ? ca * gB.cols + cb : cb * gB.cols + ca
          for (let j = gB.start[ci]; j < gB.start[ci + 1]; j++) {
            const b = gB.list[j]
            if ((b + 1) * DIM > dB.length) continue
            const qx = kB.xy[2 * b] - p0[0],
              qy = kB.xy[2 * b + 1] - p0[1]
            const t2 = len2 > 0 ? Math.min(1, Math.max(0, (qx * sx + qy * sy) / len2)) : 0
            const fx = qx - t2 * sx,
              fy = qy - t2 * sy
            if (fx * fx + fy * fy > r2) continue
            const d2 = dist2Below(dA, a * DIM, dB, b * DIM, second)
            if (d2 < best) {
              second = best
              best = d2
              bestB = b
            } else if (d2 < second) second = d2
          }
        }
      }
      if (bestB >= 0 && best <= maxDist2 && best < ratio2 * second) props.push([best, a, bestB])
    }
    stats.proposals += props.length
    props.sort((x, y) => x[0] - y[0])
    const usedA = new Set(),
      usedB = new Set()
    const m = []
    for (const [, a, b] of props) {
      if (usedA.has(a) || usedB.has(b)) continue
      usedA.add(a)
      usedB.add(b)
      m.push(a, b)
    }
    if (m.length) {
      stats.matches += m.length / 2
      out.push({ idA: e.idA, idB: e.idB, matches: Uint32Array.from(m) })
    }
  }
  return { pairs: out, stats }
}
