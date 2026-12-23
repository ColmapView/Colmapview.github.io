// Per-image quality: a sharpness score for finding blurry frames, plus exposure
// diagnostics. The Metashape "Estimate Image Quality" analogue. Pure: a decoded
// raster in, plain numbers out — the worker owns decoding.
//
// Sharpness is the variance of the 3×3 Laplacian of luma. A blurred image has
// lost its high frequencies, and the Laplacian is a high-pass filter, so its
// response variance drops monotonically as blur grows. Motion blur from a moving
// drone is the common case this exists to catch: it silently costs keypoints,
// matches and dense coverage without ever raising an error.
//
// Two things make the raw number meaningful, and both are documented where they
// happen:
//   1. The image is resampled to a FIXED analysis size first (see
//      `analyzeImageQuality`). The Laplacian is a per-pixel operator, so on the
//      native grid its variance is denominated in "per native pixel" — a unit
//      that differs between a 20 MP and a 45 MP camera looking at the same scene
//      ("a threshold is only a constant if its unit is"). Resampling to a fixed
//      longest side makes the unit "per 1/analysisMaxDim of the frame".
//   2. The score is still scene-dependent (a snowfield has little texture
//      however sharp the lens), so ranking is done relative to the batch median
//      (`relativeQuality`), not against an absolute threshold.

import { rgbaToGray } from '../sfm/geometry.js'
import { IMAGE_QUALITY_TUNING } from '../tuning.js'
import { IMAGE_QUALITY_DEFAULTS } from '../defaults.user.js'
import { quantile } from '../stats.js'

// The analysis knobs are IMAGE_QUALITY_TUNING (tuning.js); the blur threshold the dialog
// shows is IMAGE_QUALITY_DEFAULTS.minRelative (defaults.user.js).
const T = IMAGE_QUALITY_TUNING

/**
 * Area-resampling taps for one axis, `nSrc` → `nDst` (nDst ≤ nSrc).
 *
 * Output pixel j covers the source EDGE-space interval [j/s, (j+1)/s) with
 * s = nDst/nSrc, so its centre sits at native (j + ½)/s − ½ — the
 * centre-aligned convention of `core/sfm/geometry.js` `toScaledPx` /
 * `fromScaledPx`, the same one every other resample in the app keeps. Each
 * source pixel contributes its overlap with that interval, normalised, which
 * is an exact box (area) filter for any non-integer factor.
 */
function areaTaps(nSrc, nDst) {
  const inv = nSrc / nDst
  const start = new Int32Array(nDst)
  const count = new Int32Array(nDst)
  const maxTaps = Math.ceil(inv) + 1
  const weights = new Float64Array(nDst * maxTaps)
  for (let j = 0; j < nDst; j++) {
    const lo = j * inv
    const hi = Math.min(nSrc, (j + 1) * inv)
    const i0 = Math.floor(lo)
    const i1 = Math.min(nSrc, Math.ceil(hi))
    start[j] = i0
    count[j] = i1 - i0
    const norm = 1 / (hi - lo)
    for (let i = i0; i < i1; i++) {
      const cover = Math.min(hi, i + 1) - Math.max(lo, i)
      weights[j * maxTaps + (i - i0)] = cover * norm
    }
  }
  return { start, count, weights, maxTaps }
}

/**
 * Separable area downscale of a single-channel plane into a Float32Array,
 * multiplying every value by `gain` (used to normalise to 0..1).
 */
export function resampleArea(src, w, h, outW, outH, gain) {
  const out = new Float32Array(outW * outH)
  if (outW === w && outH === h) {
    for (let i = 0; i < w * h; i++) out[i] = src[i] * gain
    return out
  }
  const tx = areaTaps(w, outW)
  const ty = areaTaps(h, outH)
  // Horizontal pass: every source row → outW columns.
  const tmp = new Float32Array(outW * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    const orow = y * outW
    for (let j = 0; j < outW; j++) {
      const s0 = row + tx.start[j]
      const n = tx.count[j]
      const wo = j * tx.maxTaps
      let acc = 0
      for (let k = 0; k < n; k++) acc += src[s0 + k] * tx.weights[wo + k]
      tmp[orow + j] = acc
    }
  }
  // Vertical pass: accumulate weighted tmp rows into each output row.
  for (let i = 0; i < outH; i++) {
    const orow = i * outW
    const n = ty.count[i]
    const wo = i * ty.maxTaps
    for (let k = 0; k < n; k++) {
      const wk = ty.weights[wo + k] * gain
      const trow = (ty.start[i] + k) * outW
      for (let j = 0; j < outW; j++) out[orow + j] += tmp[trow + j] * wk
    }
  }
  return out
}

/** Linear-interpolated percentile (p in 0..1) of a plain numeric array. */
const percentile = (values, p) => (values.length ? quantile(values, p) : null)

/**
 * Sharpness + exposure for one decoded raster.
 *
 * Resampling: the luma plane is box (area) downscaled, centre-aligned, until
 * its longest side is `analysisMaxDim`; it is never upsampled (upsampling
 * invents no detail and would only flatten the Laplacian). Analysing at a fixed
 * size is what makes the score comparable across cameras of different
 * resolution: the same scene with the same blur, seen by a 2× sensor, lands on
 * the same analysis grid and so gives (nearly) the same variance, where the
 * native-grid variance would differ by roughly the resolution ratio to the
 * 4th power. The box filter also averages away sensor noise, which otherwise
 * dominates a native-resolution Laplacian on high-ISO frames. Images already
 * smaller than `analysisMaxDim` are analysed as-is, so they are comparable to
 * each other but not to larger ones.
 *
 * Sharpness: variance of the 4-neighbour Laplacian (0 1 0 / 1 −4 1 / 0 1 0) of
 * luma normalised to 0..1, over analysis pixels whose whole 3×3 neighbourhood is
 * valid (inside the frame and unmasked) — a mask edge must not read as an edge.
 * `sharpnessP90` is the 90th percentile of the same variance computed per tile
 * on a `tiles × tiles` grid. The two disagree informatively: a shallow
 * depth-of-field frame sharp in one corner has a low `sharpness` but a high
 * `sharpnessP90`; overall motion blur lowers both. Ranking (`relativeQuality`,
 * `qualityVerdicts`) uses `sharpness` by default.
 *
 * Exposure: `meanLuma` (0..1) and the shares of valid analysis pixels with luma
 * ≥ 250/255 (`overexposed`) or ≤ 5/255 (`underexposed`). Measured on the
 * analysis grid, so a clipped region counts by its area, not its pixel count at
 * native resolution; edge pixels that average a clipped and an unclipped region
 * may fall out of either share.
 *
 * A gray input is integer 0..255 by default, or 0..1 for a Float32Array; pass
 * `maxValue` on the raster to override. RGBA luma uses `rgbaToGray` (BT.601).
 *
 * @param {{ width:number, height:number, data:ArrayLike<number>, channels?:1|4, maxValue?:number }} raster
 * @param {{ analysisMaxDim?:number, mask?:ArrayLike<number>|null, tiles?:number }} [opts]
 *   `mask` is w·h at the raster's resolution, nonzero = usable. A transparent
 *   pixel of an RGBA raster is never usable (a removed background). An analysis
 *   pixel is valid only if every source pixel it covers is usable.
 * Signature: the luma again, area-resampled to `signatureDim` on its long side, as
 * bytes (0..255), for `nearDuplicates`.
 *
 * @returns {{ sharpness:number|null, sharpnessP90:number|null, meanLuma:number|null,
 *   overexposed:number|null, underexposed:number|null,
 *   analysisWidth:number, analysisHeight:number, scale:number,
 *   signature:Uint8Array, signatureWidth:number, signatureHeight:number }}
 *   Fields are null when no pixel (or no 3×3 neighbourhood) is valid.
 */
export function analyzeImageQuality(raster, opts = {}) {
  const { width: w, height: h, data, channels = 4 } = raster
  const { analysisMaxDim = T.analysisMaxDim, mask = null, tiles = T.tiles } = opts
  if (!(w > 0 && h > 0)) throw new Error('analyzeImageQuality: empty raster')
  if (channels !== 1 && channels !== 4) throw new Error(`analyzeImageQuality: channels must be 1 or 4, got ${channels}`)
  if (data.length < w * h * channels) throw new Error('analyzeImageQuality: data shorter than width·height·channels')
  if (mask && mask.length < w * h) throw new Error('analyzeImageQuality: mask shorter than width·height')

  const usable = withAlpha(raster, mask)

  const scale = Math.min(1, analysisMaxDim / Math.max(w, h))
  const aw = Math.max(1, Math.round(w * scale))
  const ah = Math.max(1, Math.round(h * scale))

  let gray
  let maxValue
  if (channels === 4) {
    gray = rgbaToGray(data, w, h)
    maxValue = 255
  } else {
    gray = data
    maxValue = raster.maxValue ?? (data instanceof Float32Array || data instanceof Float64Array ? 1 : 255)
  }
  const luma = resampleArea(gray, w, h, aw, ah, 1 / maxValue)

  // Validity on the analysis grid: full coverage by usable source pixels.
  let valid = null
  if (usable) {
    const bin = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) bin[i] = usable[i] ? 1 : 0
    const cover = resampleArea(bin, w, h, aw, ah, 1)
    valid = new Uint8Array(aw * ah)
    for (let i = 0; i < aw * ah; i++) valid[i] = cover[i] >= 0.999 ? 1 : 0
  }

  // Exposure over valid analysis pixels.
  const hiLevel = T.overexposedLevel / 255
  const loLevel = T.underexposedLevel / 255
  let nValid = 0
  let sumLuma = 0
  let nOver = 0
  let nUnder = 0
  for (let i = 0; i < aw * ah; i++) {
    if (valid && !valid[i]) continue
    const v = luma[i]
    nValid++
    sumLuma += v
    // A small tolerance keeps exactly-250 pixels in after the float resample.
    if (v >= hiLevel - 1e-6) nOver++
    if (v <= loLevel + 1e-6) nUnder++
  }

  // Laplacian variance, global and per tile.
  const nT = Math.max(1, Math.floor(tiles))
  const tSum = new Float64Array(nT * nT)
  const tSq = new Float64Array(nT * nT)
  const tN = new Float64Array(nT * nT)
  const tileX = new Int32Array(aw)
  for (let x = 0; x < aw; x++) tileX[x] = Math.min(nT - 1, Math.floor((x * nT) / aw))
  let lSum = 0
  let lSq = 0
  let lN = 0
  for (let y = 1; y < ah - 1; y++) {
    const ty = Math.min(nT - 1, Math.floor((y * nT) / ah))
    const row = y * aw
    for (let x = 1; x < aw - 1; x++) {
      const i = row + x
      if (
        valid &&
        !(
          valid[i - aw - 1] &&
          valid[i - aw] &&
          valid[i - aw + 1] &&
          valid[i - 1] &&
          valid[i] &&
          valid[i + 1] &&
          valid[i + aw - 1] &&
          valid[i + aw] &&
          valid[i + aw + 1]
        )
      )
        continue
      const lap = luma[i - aw] + luma[i + aw] + luma[i - 1] + luma[i + 1] - 4 * luma[i]
      lSum += lap
      lSq += lap * lap
      lN++
      const t = ty * nT + tileX[x]
      tSum[t] += lap
      tSq[t] += lap * lap
      tN[t]++
    }
  }
  const variance = (sum, sq, n) => Math.max(0, sq / n - (sum / n) ** 2)
  const tileVars = []
  for (let t = 0; t < nT * nT; t++) {
    if (tN[t] >= T.minTileSamples) tileVars.push(variance(tSum[t], tSq[t], tN[t]))
  }

  return {
    sharpness: lN > 0 ? variance(lSum, lSq, lN) : null,
    sharpnessP90: percentile(tileVars, 0.9),
    meanLuma: nValid > 0 ? sumLuma / nValid : null,
    overexposed: nValid > 0 ? nOver / nValid : null,
    underexposed: nValid > 0 ? nUnder / nValid : null,
    analysisWidth: aw,
    analysisHeight: ah,
    scale,
    ...signatureOf(luma, aw, ah),
  }
}

// The thumbnail `nearDuplicates` compares: the analysis luma (0..1) area-resampled to
// `signatureDim` on its long side, as bytes.
function signatureOf(luma, aw, ah) {
  const k = Math.min(1, T.signatureDim / Math.max(aw, ah))
  const sw = Math.max(1, Math.round(aw * k)),
    sh = Math.max(1, Math.round(ah * k))
  const small = resampleArea(luma, aw, ah, sw, sh, 255)
  const signature = new Uint8Array(sw * sh)
  for (let i = 0; i < sw * sh; i++) signature[i] = Math.max(0, Math.min(255, Math.round(small[i])))
  return { signature, signatureWidth: sw, signatureHeight: sh }
}

// A signature as text for the project file, and back.
export function encodeSignature(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}
export function decodeSignature(text) {
  if (typeof text !== 'string' || !text) return null
  try {
    const bin = atob(text)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

// A signature's fine detail, zero-mean and of unit length: a 3×3 box blur less a 7×7 one
// (a band-pass, so an exposure change or a gradient across the sky does not count, and a
// move of a pixel or two does). Null for a featureless thumbnail (water, fog), which
// is no one's duplicate.
function bandPass(sig, w, h) {
  const box = (r) => {
    const out = new Float64Array(w * h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let sum = 0,
          n = 0
        for (let dy = -r; dy <= r; dy++) {
          const yy = Math.min(h - 1, Math.max(0, y + dy))
          for (let dx = -r; dx <= r; dx++) {
            sum += sig[yy * w + Math.min(w - 1, Math.max(0, x + dx))]
            n++
          }
        }
        out[y * w + x] = sum / n
      }
    return out
  }
  const fine = box(1),
    coarse = box(3)
  const v = new Float64Array(w * h)
  let mean = 0
  for (let i = 0; i < v.length; i++) mean += v[i] = fine[i] - coarse[i]
  mean /= v.length
  let norm = 0
  for (let i = 0; i < v.length; i++) norm += (v[i] -= mean) ** 2
  norm = Math.sqrt(norm)
  // Under about one grey level of detail per pixel: nothing to compare.
  if (!(norm > Math.sqrt(v.length) * 0.5)) return null
  for (let i = 0; i < v.length; i++) v[i] /= norm
  return v
}

/**
 * Near-duplicate photos: those taken one after another with nearly the same view (a
 * drone hovering, a burst), which add no baseline and only cost matching time. Each
 * photo is compared with the next `window` in capture order (by `t` where every photo
 * has one, else as given) of the same thumbnail size; two whose band-passed thumbnails
 * correlate at least `minSimilarity` are linked, and in each linked run the sharpest
 * stays while the rest are duplicates of it.
 *
 * @param {Array<{ id:any, t?:number|null, signature:Uint8Array|null, signatureWidth:number,
 *   signatureHeight:number, sharpness?:number|null }>} items
 * @param {{ minSimilarity?:number, window?:number }} [opts]
 * @returns {Map<any, { of:any, similarity:number }>} the duplicates only, by id
 */
export function nearDuplicates(items, opts = {}) {
  const { minSimilarity = T.duplicateSimilarity, window = T.duplicateWindow } = opts
  const list = items.filter((it) => it.signature?.length === it.signatureWidth * it.signatureHeight)
  if (list.every((it) => Number.isFinite(it.t))) list.sort((a, b) => a.t - b.t)
  const bp = list.map((it) => bandPass(it.signature, it.signatureWidth, it.signatureHeight))
  const parent = list.map((_, i) => i)
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  const sim = new Map() // `i,j` → correlation, for the links
  for (let i = 0; i < list.length; i++) {
    if (!bp[i]) continue
    for (let j = i + 1; j <= i + window && j < list.length; j++) {
      const a = list[i],
        b = list[j]
      if (!bp[j] || a.signatureWidth !== b.signatureWidth || a.signatureHeight !== b.signatureHeight) continue
      let dot = 0
      for (let k = 0; k < bp[i].length; k++) dot += bp[i][k] * bp[j][k]
      if (dot >= minSimilarity) {
        sim.set(`${i},${j}`, dot)
        parent[find(j)] = find(i)
      }
    }
  }
  const groups = new Map()
  for (let i = 0; i < list.length; i++) {
    const r = find(i)
    if (!groups.has(r)) groups.set(r, [])
    groups.get(r).push(i)
  }
  const out = new Map()
  const sharp = (i) => (Number.isFinite(list[i].sharpness) ? list[i].sharpness : -Infinity)
  for (const g of groups.values()) {
    if (g.length < 2) continue
    const keep = g.reduce((a, b) => (sharp(b) > sharp(a) ? b : a))
    for (const i of g) {
      if (i === keep) continue
      // The correlation with the photo kept, or the best link it had to the run.
      const [lo, hi] = i < keep ? [i, keep] : [keep, i]
      let s = sim.get(`${lo},${hi}`)
      if (s == null) {
        s = 0
        for (const [key, v] of sim) {
          const [x, y] = key.split(',').map(Number)
          if (x === i || y === i) s = Math.max(s, v)
        }
      }
      out.set(list[i].id, { of: list[keep].id, similarity: s })
    }
  }
  return out
}

// The usable pixels: `mask`'s, less the transparent ones of an RGBA raster (alpha
// ≤ 127, the test core/mask.js applies to a mask). A photo whose background a tool
// removed is transparent there, and its colour, usually black, is no part of the
// photo: counted, it reads as underexposed, and its edge against the object as sharp.
// Returns `mask` itself when nothing is transparent.
function withAlpha({ width: w, height: h, data, channels = 4 }, mask) {
  if (channels !== 4) return mask
  let i = 3
  while (i < w * h * 4 && data[i] > 127) i += 4
  if (i >= w * h * 4) return mask
  const usable = new Uint8Array(w * h)
  for (let p = 0; p < w * h; p++) usable[p] = data[p * 4 + 3] > 127 && (!mask || mask[p]) ? 1 : 0
  return usable
}

/**
 * Batch-relative quality: each score divided by the batch median.
 *
 * An absolute Laplacian variance depends on scene texture as much as on focus
 * (fresh snow vs a rock outcrop, same lens, same shutter), so no fixed cut
 * separates sharp from blurry across projects. Within one batch — same camera,
 * same flight, similar terrain — the texture term is roughly shared, so a frame
 * well below its peers is the blurry one. Metashape's image quality value is
 * batch-relative in the same spirit.
 *
 * Non-finite / null scores stay null and do not enter the median. If no score is
 * finite, or the median is ≤ 0 (a batch of featureless frames), the ratio is
 * undefined and every entry is null.
 *
 * @param {Array<number|null|undefined>} scores
 * @returns {Array<number|null>}
 */
export function relativeQuality(scores) {
  const finite = []
  for (const s of scores) if (typeof s === 'number' && Number.isFinite(s)) finite.push(s)
  const med = percentile(finite, 0.5)
  return scores.map((s) => (med != null && med > 0 && typeof s === 'number' && Number.isFinite(s) ? s / med : null))
}

/**
 * Flags per image from a batch of `analyzeImageQuality` results.
 *
 * `blurry` when sharpness relative to the batch median is below `minRelative`;
 * `overexposed` / `underexposed` when that share of valid pixels exceeds
 * `maxClipped`. An image with unknown sharpness gets no blur verdict (unknown is
 * not blurry). `ok` = no flags.
 *
 * @param {Array<{ id:any, sharpness:number|null, overexposed?:number|null, underexposed?:number|null }>} results
 * `duplicate` when `duplicates` (from `nearDuplicates`) names the image, with
 * `duplicateOf` the id of the photo kept.
 *
 * @param {{ minRelative?:number, maxClipped?:number, duplicates?:Map<any,{of:any}> }} [opts]
 * @returns {Array<{ id:any, relative:number|null,
 *   flags:Array<'blurry'|'overexposed'|'underexposed'|'duplicate'>, duplicateOf:any, ok:boolean }>}
 */
export function qualityVerdicts(results, opts = {}) {
  const { minRelative = IMAGE_QUALITY_DEFAULTS.minRelative, maxClipped = T.maxClipped, duplicates = null } = opts
  const rel = relativeQuality(results.map((r) => r.sharpness))
  return results.map((r, i) => {
    const flags = []
    if (rel[i] != null && rel[i] < minRelative) flags.push('blurry')
    if (r.overexposed != null && r.overexposed > maxClipped) flags.push('overexposed')
    if (r.underexposed != null && r.underexposed > maxClipped) flags.push('underexposed')
    const dup = duplicates?.get(r.id) ?? null
    if (dup) flags.push('duplicate')
    return { id: r.id, relative: rel[i], flags, duplicateOf: dup?.of ?? null, ok: flags.length === 0 }
  })
}
