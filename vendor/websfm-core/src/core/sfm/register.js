// Incremental registration stage of the SfM pipeline (pure compute). Extracted
// from sfm.js (the incremental-resection sweep + its correspondence helpers) so the
// orchestrator stays readable, following the initPair.js precedent.
//
// Grows the sparse model one camera at a time: order the unregistered images by a
// next-best-view score, register each by two-gate PnP (loose PnP inlier gate +
// tight refine-recheck), extend/triangulate tracks, and run interleaved bundle
// adjustment. All shared model state is passed in via `ctx` and mutated in place
// (the camera Map, the registered Set and the TrackStore, by reference). Returns
// nothing — the caller reads the updated model + `modelReprojStats()` afterwards.
//
// ctx = {
//   imgs, donePairs, Kmap, cfg, bestPair-seeded registeredUuids,
//   cameras,                                  // Map, mutated by reference
//   tracks, ids, keypointsAt,                 // trackStore.js store, image ids, keypoint sets
//   refreshTracks, foldOneEndpointMatches, mergeTracks,
//   runBundleAdjust, filterTracks, modelReprojStats, imageByUuid, numStats,
//   log, onProgress,
// }
// Point ids from `tracks` are held only within one sweep's correspondence cache, and
// `refreshTracks` (which renumbers them) runs only where that cache is invalidated.
import { msg } from '../i18n/msg.js'
import { pnpSamplesFor, solvePnp, triangulateDlt } from './reconstruction.js'
import { projectPoint, triangulationAngle, cameraCenter, rowTriangulate } from './geometry.js'
import { toNorm, camToP34flat, retriangulatePairs } from './tracks.js'
import {
  distortionIdentifiable,
  focalIsMeasured,
  registrationRadialTerms,
  registrationTerms,
  withoutDistortionTerms,
} from './selfCalSchedule.js'
import { hasKp, kpX, kpY } from './keypointSet.js'
import { asPairList } from './matchCodec.js'
import { pluralize } from '../textFormat.js'
import { placeFromPartners } from './relativePlacement.js'

// Skip an interim BA when fewer images than this share of the model remain to register.
const INTERIM_SKIP_REMAINING = 0.1

// Depth of world point (x,y,z) along a flat 3×4 projection matrix's principal axis
// (cheirality: positive ⇒ in front of the camera). Mirrors sfm.js's helper.
function projDepth(P, x, y, z) {
  return P[8] * x + P[9] * y + P[10] * z + P[11]
}

export async function registerImages(ctx) {
  const {
    imgs,
    donePairs,
    Kmap,
    cfg,
    cameras,
    tracks,
    ids,
    keypointsAt,
    registeredUuids,
    refreshTracks,
    foldOneEndpointMatches,
    mergeTracks,
    runBundleAdjust,
    runLocalBundleAdjust = null,
    filterTracks,
    modelReprojStats,
    imageByUuid,
    numStats,
    log,
    onProgress,
  } = ctx
  // Phase-relative progress (core/sfm/progressPlan.js). The caller binds this to a
  // phase and a slice of the overall bar; here we only say how far *this* sweep has
  // got. Registration starts from the 2-camera init pair, so that's the zero point.
  const reportPhase =
    ctx.reportPhase ?? ((local, label, counts) => onProgress?.(counts?.done ?? 0, counts?.total ?? 0, label))
  const registerLocal = () => {
    const span = Math.max(1, imgs.length - 2)
    return Math.min(1, Math.max(0, (cameras.size - 2) / span))
  }
  const reportRegister = (label) => reportPhase(registerLocal(), label, { done: cameras.size, total: imgs.length })
  // WS1 — correspondence-pair superset. `corrPairs` = strong donePairs + weak PnP
  // bridges; it drives 2D-3D correspondence collection and connectivity scoring (a weak
  // pair is a legitimate link for resecting a camera). Triangulation and retriangulation
  // still read `donePairs` only, so weak pairs never seed fresh structure. Defaults to
  // donePairs when the caller doesn't split (older tests), so behaviour is unchanged there.
  const corrPairs = ctx.corrPairs ?? donePairs
  // The pairs of each image, in list order: the per-image sweeps below read only these,
  // not every pair of the block (at 1,600 cameras that scan was most of registration).
  const pairsByImage = (list) => {
    const by = new Map()
    const push = (uuid, e) => {
      let l = by.get(uuid)
      if (!l) by.set(uuid, (l = []))
      l.push(e)
    }
    for (const e of list) {
      push(e.idA, e)
      if (e.idB !== e.idA) push(e.idB, e)
    }
    return (uuid) => by.get(uuid) ?? []
  }
  const corrPairsOf = pairsByImage(corrPairs)
  const donePairsOf = corrPairs === donePairs ? corrPairsOf : pairsByImage(donePairs)
  // WS3 final second-chance sweep runs with rescue OFF (the rescue path already ran in
  // the main registration; a re-admission sweep only wants the plain PnP retries).
  const finalSweep = ctx.finalSweep === true

  // ── Incremental registration ───────────────────────────────────────────
  // R2: the PnP inlier gate is now *fixed* (reprjThreshold, capped at a small
  // multiple), not an adaptive gate that tracked the model p95. The old adaptive
  // gate escalated exactly when the model was worst — a bad seed inflated p95, the
  // gate loosened to match, and every subsequent pose was admitted at that loose
  // gate (32px on baseline B1), poisoning the model further. With R3's interleaved
  // bundle adjustment keeping the model tight between passes, images that can't
  // clear a tight gate simply wait for a later pass rather than being let in loose.
  // Defaults + rationale in defaults.user.js (minMatchesForRegistration,
  // reprjThreshold) and tuning.js (the PnP-gate trio); `cfg` already merged them.
  const {
    minMatchesForRegistration,
    reprjThreshold,
    pnpGateScale,
    minPnpInliers,
    minPnpInlierRatio,
    minPnpRefineInlierRatio,
    registerWeakCorrFactor = 0,
  } = cfg
  // A photo under this many correspondences waits while a pass registers stronger ones.
  const weakCorr = registerWeakCorrFactor * minMatchesForRegistration
  // BA/filter knobs shared with the interleaved (R3) solves — destructured in the
  // orchestrator too (its post-registration BA reuses them); see defaults.user.js
  // (baIterations) + tuning.js (the rest).
  const {
    filterMaxReprojPx,
    filterMinTriAngleDeg,
    baIterations,
    interimBaEvery,
    interimBaGrowth = 0,
    interimBaIterations,
    localBaWindow = 0,
    localBaIterations = 6,
    rescueStalled,
    rescueRefineRatio,
    rescueMinTriAngleDeg = 0,
  } = cfg
  // Fixed PnP gate for the whole run (never chases the model p95 upward).
  const pnpThresh = reprjThreshold * Math.max(1, Math.min(pnpGateScale, 2))
  // (D3) Self-calibrate lens distortion *during* registration once the model is large
  // enough to observe it. A 2-view model absorbs radial distortion into the point
  // positions, so init reprojection looks perfect while the geometry is wrong — the
  // 3rd-view PnP is the first to expose it (a distorted consumer-camera pair fits
  // two views at <2px yet resects the next camera at ~13% inliers). Deferring the k1
  // solve to the post-filter passes (R6) is therefore too late: registration would
  // stall at the seed and never reach them (the failure mode the 2-camera rescue
  // below exists to break out of). Instead, once `distortionCalMinCams` cameras are in (enough
  // parallax for k1 to be identifiable), the interim BA refines f,k1 and runBundleAdjust
  // folds the distortion out of every image on the sensor (+ into Kmap), so subsequent
  // PnP sees pinhole geometry. Below the threshold the interim BA stays pose/points-only
  // as before — a k1 fit from 2–3 views is unreliable and the fold is destructive. When
  // self-cal is off (a calibrated model already removed distortion at ingest) this is a
  // no-op. The stalled-strip rescue keeps its focal-only solve for tiny models but adopts
  // the same f,k1 mode once past the threshold, so a stall caused by distortion escapes too.
  const selfCalOn = cfg.refineIntrinsics !== 'none'
  const distortionCalMinCams = cfg.distortionCalMinCams ?? 6

  // Camera count is a cheap PRE-filter, never the decision. What actually separates a
  // radial coefficient from point depth is multi-view track redundancy — a model can sit
  // well past `distortionCalMinCams` and still be built almost entirely of 2-view tracks,
  // each of which absorbs any k1 into its own depth and fits perfectly. BA then lowers its
  // cost while the focal runs away (observed: fx 2389 → 5459, k1 −0.897 over seed retries,
  // one interim BA landing at 995px RMS), and because the fold is destructive the bad
  // calibration is baked into the keypoints. `runBundleAdjust`'s only divergence guard is
  // cost-based, so it passes such a pass cleanly.
  //
  // The post-filter passes already gate on this (refinePipeline.js ▸ distortionIdentifiable); the
  // in-registration solves did not, which left the identical failure live at this call
  // site. Same predicate, same reduction: not identifiable at all ⇒ 'none'; identifiable
  // focal but 2-view-dominated tracks ⇒ drop the radial terms and keep solving f.
  const identReasonsLogged = new Set()
  const identifiableRefine = (mode) => {
    if (mode === 'none') return 'none'
    let multiView = 0
    tracks.forEachPoint((p) => {
      if (tracks.viewCount(p) >= 3) multiView++
    })
    const ident = distortionIdentifiable({
      nCams: cameras.size,
      nTracks: tracks.liveCount(),
      nMultiViewTracks: multiView,
    })
    if (ident.ok) return mode
    const next = ident.scope === 'all' ? 'none' : withoutDistortionTerms(mode)
    if (next !== mode && !identReasonsLogged.has(ident.reason)) {
      identReasonsLogged.add(ident.reason)
      log(
        `In-registration self-cal ${next === 'none' ? 'skipped' : `reduced to '${next}'`} — ` + `${ident.reason}`,
        'info',
        'Sparse',
      )
    }
    return next
  }
  // A focal from the metadata or the sensor table stays fixed in the interim solves
  // (selfCalSchedule.js registrationTerms); the post-filter passes refine it on the whole
  // model. A guessed focal is still solved here: registration needs it to get anywhere.
  const holdFocal =
    cfg.selfCalHoldMeasuredFocal !== false && [...Kmap.values()].every((K) => focalIsMeasured(K?.source))
  // Under the Auto schedule, k2 and k3 join k1 here once the model clears the gates the
  // post-filter passes use (selfCalSchedule.js registrationRadialTerms), up to
  // `registrationLensTerms`. An explicit refine string is used as given.
  const withRadial = (mode) => {
    if (!cfg.selfCalStaged || mode === 'none') return mode
    let nObs = 0
    tracks.forEachPoint((p) => {
      nObs += tracks.viewCount(p)
    })
    return registrationRadialTerms(mode, { nCams: cameras.size, nObs }, cfg.registrationLensTerms ?? 'k1')
  }
  const distortionRefine = (n) =>
    registrationTerms(
      selfCalOn && n >= distortionCalMinCams ? withRadial(identifiableRefine(cfg.refineIntrinsics)) : 'none',
      { holdFocal },
    )
  const rescueRefine = (n) =>
    !selfCalOn
      ? 'none'
      : n >= distortionCalMinCams
        ? withRadial(identifiableRefine(cfg.refineIntrinsics))
        : identifiableRefine('f')

  // Total inliers linking `uuid` to the already-registered set (cheap fallback
  // heuristic — used only to break ties when the model has no points yet).
  function countMatchesToRegistered(uuid) {
    let count = 0
    for (const e of corrPairsOf(uuid)) {
      const other = e.idA === uuid ? e.idB : e.idB === uuid ? e.idA : null
      if (other && registeredUuids.has(other)) count += e.inlierCount
    }
    return count
  }

  // P4.1 next-best-view score (COLMAP-style): prefer the candidate with the most
  // correspondences to *well-triangulated* points (≥2 views), weighted by how
  // spatially spread those observations are (a pose constrained by a tight cluster
  // is ill-conditioned). Grid-bucket the 2D observations (like inlierSpread) and
  // multiply the well-tri count by the occupied-bucket fraction of a GRID×GRID mesh.
  const NBV_GRID = 4
  // Takes the image's correspondences precomputed by the caller (they're cached per
  // pass and reused for the PnP attempt — see the sweep loop) so scoring doesn't
  // re-sweep every donePair a second time.
  function nextViewScore(corr, img) {
    const { pts3, pts2 } = corr
    const w = img.meta?.width ?? img.width ?? 1
    const h = img.meta?.height ?? img.height ?? 1
    const buckets = new Set()
    let wellTri = 0
    for (let i = 0; i < pts3.length; i++) {
      if (tracks.viewCount(pts3[i]) < 2) continue
      wellTri++
      const bx = Math.min(NBV_GRID - 1, Math.max(0, Math.floor((pts2[i].x / w) * NBV_GRID)))
      const by = Math.min(NBV_GRID - 1, Math.max(0, Math.floor((pts2[i].y / h) * NBV_GRID)))
      buckets.add(by * NBV_GRID + bx)
    }
    // Spread in [1/G², 1]; a single-bucket cluster is heavily discounted.
    const spread = buckets.size / (NBV_GRID * NBV_GRID)
    return wellTri * spread
  }

  // Gather 2D-3D correspondences between an unregistered image and the model:
  // for each match to a registered image, look up (via the index) the 3D point
  // that registered keypoint already belongs to. A correspondence is only
  // trustworthy when it is *bijective* — one 3D point ↔ one new-image keypoint.
  // Two failure modes break that, and each poisons PnP if kept:
  //   • many→one: one 3D point reached via two different new keypoints (an
  //     ambiguous match);
  //   • one→many: one new keypoint mapping to two different 3D points (a split
  //     track / repetitive structure). At most one can ever be a geometric
  //     inlier, so the extras inflate the correspondence count and mechanically
  //     depress the PnP inlier ratio (the minPnpInlierRatio gate) while feeding
  //     RANSAC contradictory constraints — the classic "many correspondences,
  //     few inliers" registration stall on chain-like / repetitive datasets.
  // Detect both directions and drop the offending point/keypoint entirely.
  // Returns the new image's keypoint index per correspondence too, so successful
  // matches can *extend* the track after PnP confirms the pose. `pts3` holds point
  // ids (trackStore.js), `pts2` the new image's keypoint positions.
  function collectCorrespondences(img) {
    const ptToIdx = new Map() // point id → newIdx (first seen)
    const idxToPt = new Map() // newIdx → point id (first seen)
    const badPts = new Set() // points reached with ≥2 distinct newIdx (many→one)
    const badIdx = new Set() // newIdx reached from ≥2 distinct points (one→many)
    // corrPairs (strong + weak): a weak bridge can supply the 2D-3D links that resect a
    // camera even though it never triangulated the points it links to.
    for (const entry of corrPairsOf(img.uuid)) {
      let regUuid
      if (entry.idA === img.uuid && registeredUuids.has(entry.idB)) regUuid = entry.idB
      else if (entry.idB === img.uuid && registeredUuids.has(entry.idA)) regUuid = entry.idA
      else continue
      const regImg = ids.img(regUuid)
      const imgIsA = entry.idA === img.uuid
      const m = asPairList(entry.matches)
      for (let i = 0; i < m.length; i++) {
        const nIdx = imgIsA ? m.a(i) : m.b(i)
        const regIdx = imgIsA ? m.b(i) : m.a(i)
        const pt = tracks.pointAt(regImg, regIdx)
        if (pt < 0) continue
        const prevIdx = ptToIdx.get(pt)
        if (prevIdx === undefined) ptToIdx.set(pt, nIdx)
        else if (prevIdx !== nIdx) badPts.add(pt)
        const prevPt = idxToPt.get(nIdx)
        if (prevPt === undefined) idxToPt.set(nIdx, pt)
        else if (prevPt !== pt) badIdx.add(nIdx)
      }
    }
    const pts3 = []
    const pts2 = []
    const newIdx = []
    for (const [pt, idx] of ptToIdx) {
      if (badPts.has(pt) || badIdx.has(idx)) continue
      if (!hasKp(img.kp, idx)) continue
      pts3.push(pt)
      pts2.push({ x: kpX(img.kp, idx), y: kpY(img.kp, idx) })
      newIdx.push(idx)
    }
    return { pts3, pts2, newIdx }
  }
  // The per-pass cache keeps every unregistered image's correspondences, so it holds them
  // compact: point ids and keypoint indices only, the positions re-read from the image's
  // keypoints when the image is attempted (`expand`, the same values in the same order).
  // As objects they were most of the SfM worker's live heap in registration (1,024
  // synthetic cameras at 3,700 keypoints a photo: 127 of 178 MB; dev/probes/sfm-scale).
  const compact = (corr) => ({ pts3: Int32Array.from(corr.pts3), newIdx: Int32Array.from(corr.newIdx) })
  const expand = (c, img) => ({
    pts3: Array.from(c.pts3),
    newIdx: Array.from(c.newIdx),
    pts2: Array.from(c.newIdx, (idx) => ({ x: kpX(img.kp, idx), y: kpY(img.kp, idx) })),
  })

  // Triangulate fresh points between a newly registered camera and each registered
  // neighbour (its pairs in donePairs): only matches with neither keypoint in a track yet,
  // through cheirality, the parallax floor and the reprojection gate.
  // → { added, triTotal, lowParallax, badReproj }
  async function triangulateWithRegistered(img, newCam) {
    const K = newCam.K
    const imgI = ids.img(img.uuid)
    const Pnew = camToP34flat(newCam)
    const Cnew = cameraCenter(newCam)
    let added = 0
    let triTotal = 0 // triangulated before cheirality
    let lowParallax = 0 // rejected for too-parallel rays (P4.4)
    let badReproj = 0 // rejected: reprojection beyond the track-filter gate
    for (const entry of donePairsOf(img.uuid)) {
      let regUuid
      if (entry.idA === img.uuid && registeredUuids.has(entry.idB) && entry.idB !== img.uuid) regUuid = entry.idB
      else if (entry.idB === img.uuid && registeredUuids.has(entry.idA) && entry.idA !== img.uuid) regUuid = entry.idA
      else continue

      const regCam = cameras.get(regUuid)
      const regImg = imageByUuid(regUuid)
      if (!regCam || !regImg) continue
      const regI = ids.img(regUuid)
      const Preg = camToP34flat(regCam)
      const Creg = cameraCenter(regCam)
      const imgIsA = entry.idA === img.uuid

      // Only triangulate genuinely new structure: matches where *neither*
      // endpoint already belongs to a track. Matches that touch an existing
      // track were handled by the extension step above (when the pose agreed)
      // or are PnP outliers we deliberately don't fold in — re-triangulating
      // them would just create a duplicate point.
      const m = asPairList(entry.matches)
      const newKpOf = (i) => (imgIsA ? m.a(i) : m.b(i))
      const regKpOf = (i) => (imgIsA ? m.b(i) : m.a(i))
      const pairsToTri = [] // match indices
      for (let i = 0; i < m.length; i++) {
        if (tracks.pointAt(imgI, newKpOf(i)) >= 0) continue
        if (tracks.pointAt(regI, regKpOf(i)) >= 0) continue
        // A fisheye keypoint the self-cal re-map pushed past the ray limit is missing.
        if (!hasKp(img.kp, newKpOf(i)) || !hasKp(regImg.kp, regKpOf(i))) continue
        pairsToTri.push(i)
      }
      if (pairsToTri.length === 0) continue

      // nNew ↔ Pnew (the new image), nReg ↔ Preg (the registered image).
      const nNew = pairsToTri.map((i) => {
        const k = newKpOf(i)
        return toNorm(kpX(img.kp, k), kpY(img.kp, k), K)
      })
      const nReg = pairsToTri.map((i) => {
        const k = regKpOf(i)
        return toNorm(kpX(regImg.kp, k), kpY(regImg.kp, k), regCam.K)
      })

      const newTri = await triangulateDlt(nNew, nReg, Pnew, Preg)
      triTotal += newTri.length
      // A rolling-shutter photo saw each keypoint from where it was at that row: its points
      // are solved through those cameras, as the reprojection gate projects them.
      const rs = newCam.rs?.h > 0 || regCam.rs?.h > 0
      for (const t of newTri) {
        const srcIdx = t.srcIdx
        let { x, y, z } = t
        if (rs) {
          const kn = newKpOf(pairsToTri[srcIdx]),
            kr = regKpOf(pairsToTri[srcIdx])
          const q = rowTriangulate(newCam, { x: kpX(img.kp, kn), y: kpY(img.kp, kn) }, regCam, {
            x: kpX(regImg.kp, kr),
            y: kpY(regImg.kp, kr),
          })
          if (!q) continue
          ;({ x, y, z } = q)
        }
        if (projDepth(Pnew, x, y, z) > 0 && projDepth(Preg, x, y, z) > 0) {
          // P4.4: cheirality alone admits near-parallel-ray points whose depth is
          // wildly uncertain — those bursts poisoned interim BA (max residual
          // >1000px on the building run). Require a real baseline angle, same
          // floor the track filter later enforces.
          if (triangulationAngle(Cnew, Creg, { x, y, z }) < filterMinTriAngleDeg) {
            lowParallax++
            continue
          }
          const newKp = newKpOf(pairsToTri[srcIdx])
          const regKp = regKpOf(pairsToTri[srcIdx])
          // Reprojection gate, as COLMAP's triangulator applies. A near-degenerate DLT
          // solve can pass cheirality and parallax while landing hundreds or thousands
          // of pixels off its own observations: on South Building every gross pre-solve
          // residual of the late interim BAs (up to 112,000 px) sat on such a point.
          const pn = projectPoint(newCam, x, y, z),
            pr = projectPoint(regCam, x, y, z)
          if (
            !pn ||
            !pr ||
            Math.hypot(pn.u - kpX(img.kp, newKp), pn.v - kpY(img.kp, newKp)) > filterMaxReprojPx ||
            Math.hypot(pr.u - kpX(regImg.kp, regKp), pr.v - kpY(regImg.kp, regKp)) > filterMaxReprojPx
          ) {
            badReproj++
            continue
          }
          // A keypoint can recur across this image's pairs; guard against the
          // live index so the same observation never lands in two different
          // points within one pass (an earlier triangulation may have claimed it).
          if (tracks.pointAt(imgI, newKp) >= 0 || tracks.pointAt(regI, regKp) >= 0) continue
          const pt = tracks.addPoint(x, y, z)
          tracks.addView(pt, imgI, newKp)
          tracks.addView(pt, regI, regKp)
          added++
        }
      }
    }
    return { added, triTotal, lowParallax, badReproj }
  }

  // A photo the sweeps and the rescue could not resect is placed from its relative
  // orientation to two or more registered photos (relativePlacement.js), when the
  // partners' rotations agree and their rays cross well; then triangulated as a resected
  // photo is, and the sweep runs again so photos linked to it can be resected. Tried once
  // per photo, again only when it has gained partners. Off: SFM_TUNING placeFromPairs.
  let placedTotal = 0
  const placeTried = new Map() // `${partners}:${anchors}` at the last attempt
  async function placeStalled() {
    if (cfg.placeFromPairs === false || finalSweep) return 0
    const essThreshPx = (cfg.initEssentialThreshPx ?? 1.5) * (cfg.detectScaleFactor ?? 1)
    let placed = 0
    for (const img of imgs) {
      if (registeredUuids.has(img.uuid)) continue
      const partners = []
      for (const e of donePairsOf(img.uuid)) {
        const other = e.idA === img.uuid ? e.idB : e.idA
        if (other === img.uuid || !registeredUuids.has(other)) continue
        const cam = cameras.get(other),
          regImg = imageByUuid(other)
        if (!cam || !regImg) continue
        const imgIsA = e.idA === img.uuid
        const m = asPairList(e.matches)
        const ptsReg = [],
          ptsNew = []
        for (let i = 0; i < m.length; i++) {
          const nk = imgIsA ? m.a(i) : m.b(i),
            rk = imgIsA ? m.b(i) : m.a(i)
          if (!hasKp(img.kp, nk) || !hasKp(regImg.kp, rk)) continue
          ptsNew.push({ x: kpX(img.kp, nk), y: kpY(img.kp, nk) })
          ptsReg.push({ x: kpX(regImg.kp, rk), y: kpY(regImg.kp, rk) })
        }
        partners.push({ cam, ptsReg, ptsNew })
      }
      if (!partners.length) continue
      // Anchors: the model's 3D points it already sees (too few to resect against).
      const anchors = []
      const corr = collectCorrespondences(img)
      for (let i = 0; i < corr.pts3.length; i++) {
        const p = corr.pts3[i]
        anchors.push({ X: [tracks.x(p), tracks.y(p), tracks.z(p)], x: corr.pts2[i].x, y: corr.pts2[i].y })
      }
      const key = `${partners.length}:${anchors.length}`
      if (placeTried.get(img.uuid) === key) continue
      placeTried.set(img.uuid, key)
      const K = Kmap.get(img.uuid)
      const r = await placeFromPartners(partners, K, { thresholdPx: essThreshPx, anchorGatePx: pnpThresh }, anchors)
      if (!r.ok) {
        deferReasons.set(
          img.uuid,
          `${deferReasons.get(img.uuid) ?? 'not resected'}; not placed from its pairs: ${r.reason}`,
        )
        log(
          `${img.name} not placed from its relative orientation: ${r.reason}${r.detail ? ` (${r.detail})` : ''}`,
          'debug',
          'Sparse',
        )
        continue
      }
      // The pose must extend existing anchor tracks and/or triangulate fresh points:
      // when anchor-corroborated (extended >= 6), count extended + triangulated against
      // minMatchesForRegistration with tri.added >= minPnpInliers; otherwise keep the
      // stricter 2 * minMatchesForRegistration floor for unanchored placements.
      const newCam = { R: r.R, t: r.t, K }
      const imgI = ids.img(img.uuid)
      const Pnew = camToP34flat(newCam)
      const extendedPts = []
      const usedNewIdx = new Set()
      for (let i = 0; i < corr.pts3.length; i++) {
        const pt = corr.pts3[i]
        const kp = corr.newIdx[i]
        if (tracks.viewKp(pt, imgI) >= 0 || usedNewIdx.has(kp)) continue
        const px = tracks.x(pt),
          py = tracks.y(pt),
          pz = tracks.z(pt)
        if (!(projDepth(Pnew, px, py, pz) > 0)) continue
        const proj = projectPoint(newCam, px, py, pz)
        if (!proj || Math.hypot(proj.u - corr.pts2[i].x, proj.v - corr.pts2[i].y) > filterMaxReprojPx) continue
        tracks.addView(pt, imgI, kp)
        usedNewIdx.add(kp)
        extendedPts.push(pt)
      }
      const extended = extendedPts.length
      cameras.set(img.uuid, newCam)
      registeredUuids.add(img.uuid)
      const tri = await triangulateWithRegistered(img, newCam)
      const accepted =
        extended >= 6
          ? extended + tri.added >= minMatchesForRegistration && tri.added >= minPnpInliers
          : tri.added >= 2 * minMatchesForRegistration
      if (!accepted) {
        // Undo: drop views added to existing tracks and remove newly triangulated points.
        const extSet = new Set(extendedPts)
        for (const pt of extendedPts) tracks.removeView(pt, imgI)
        const drop = []
        tracks.forEachPoint((pt) => {
          if (!extSet.has(pt) && tracks.viewKp(pt, imgI) >= 0) drop.push(pt)
        })
        for (const pt of drop) tracks.removePoint(pt)
        cameras.delete(img.uuid)
        registeredUuids.delete(img.uuid)
        refreshTracks()
        deferReasons.set(
          img.uuid,
          `${deferReasons.get(img.uuid) ?? 'not resected'}; placed from its pairs, but only ${tri.added} points triangulated` +
            `${extended ? ` (+${extended} anchor tracks)` : ''}`,
        )
        continue
      }
      deferReasons.delete(img.uuid)
      markStale(img.uuid)
      ctx.marginPhotos?.push({ uuid: img.uuid, name: img.name, correspondences: extended, placedFromPairs: true })
      placed++
      placedTotal++
      log(
        `Placed ${img.name} from its relative orientation to ${pluralize(r.partners, 'registered photo')} ` +
          (r.method === 'rays'
            ? `(rays crossing at ${r.rayAngleDeg.toFixed(1)}°, ${r.inliers.toLocaleString('en')} pair inliers)`
            : `(${r.inliers.toLocaleString('en')} pair inliers; distance from ${pluralize(r.anchors, 'anchor')}: model points it sees)`) +
          `: too few 3D points to resect it against; +${extended} anchor tracks, +${tri.added.toLocaleString('en')} points`,
        'info',
        'Sparse',
      )
    }
    return placed
  }

  // Repeatedly sweep the unregistered images; each newly-registered camera adds
  // points that may let previously-deferred images register on the next pass.
  // Stop when a full pass registers nothing new.
  const deferReasons = new Map() // uuid → last reason it failed to register
  // PnP attempts per image: each retry draws other P3P samples (the seed), so a
  // correspondence set whose draw missed is not failed the same way on every pass.
  const pnpAttempts = new Map()
  // Enough samples to find an all-inlier triple at the lowest inlier ratio the gate
  // accepts (the floor of 200 at the default 0.3).
  const pnpSamples = pnpSamplesFor(minPnpInlierRatio)
  let progressed = true
  let pass = 0
  let registeredSinceBA = 0 // R3: cameras added since the last interim bundle adjust
  let camerasAtLastBA = 0 // model size at the last interim BA (interimBaGrowth spacing)
  // P1: an image's correspondences depend only on its pairs to registered images and
  // the points those images' keypoints belong to. A per-pass cache built during
  // scoring is reused for the PnP attempt while that holds. A registration changes it
  // only around the new camera (`markStale`); an interim BA and its cleanup change it
  // everywhere (`modelVersion`).
  let modelVersion = 0
  const stale = new Set() // images whose cached correspondences are out of date
  // Registering `uuid` makes it a registered neighbour, extends tracks into it and
  // triangulates points between it and its registered neighbours: every image paired
  // with one of those has new correspondences.
  function markStale(uuid) {
    const touched = [uuid]
    for (const e of donePairsOf(uuid)) {
      const other = e.idA === uuid ? e.idB : e.idA
      if (registeredUuids.has(other)) touched.push(other)
    }
    for (const t of touched) {
      for (const e of corrPairsOf(t)) stale.add(e.idA === t ? e.idB : e.idA)
    }
  }
  // (3) Stalled-strip rescue: `relaxed` loosens the refine-recheck on the one retry
  // sweep the rescue triggers; `rescued` makes it a single shot.
  let relaxed = false
  let rescued = false
  for (;;) {
    while (progressed) {
      progressed = false
      pass++
      // `relaxed` is armed by the rescue block for the *next* sweep only; consume it
      // here so exactly one retry runs loose and everything after reverts to strict.
      const passRelaxed = relaxed
      relaxed = false
      let registeredThisPass = 0
      // P4.1: order by next-best-view score (correspondences to well-triangulated,
      // spatially-spread points). Fall back to raw inlier connectivity as a tie-break
      // (and for candidates that have no well-tri correspondences yet). Correspondences
      // computed here are cached (corrCache) and reused in the attempt loop below.
      const corrCache = new Map()
      stale.clear()
      const remaining = imgs
        .filter((img) => !registeredUuids.has(img.uuid))
        .map((img) => {
          const corr = collectCorrespondences(img)
          corrCache.set(img.uuid, { corr: compact(corr), version: modelVersion })
          return { img, score: nextViewScore(corr, img), links: countMatchesToRegistered(img.uuid) }
        })
        .sort((a, b) => b.score - a.score || b.links - a.links)
        .map((r) => r.img)

      // R2: gate is fixed (pnpThresh, set once above); log it against the model p95
      // so a diverging model is still visible without loosening the gate to match it.
      const modelStats = modelReprojStats()
      log(
        `Registration pass ${pass} — ${pluralize(remaining.length, 'image')} remaining ` +
          `(fixed PnP gate ${pnpThresh.toFixed(1)}px, model p95 ${modelStats.p95.toFixed(1)}px)`,
        'debug',
        'Sparse',
      )

      for (const img of remaining) {
        const K = Kmap.get(img.uuid)
        // Reuse the scoring-time correspondences unless a registration next to this
        // image or an interim BA has changed them since.
        let fresh = null
        if (corrCache.get(img.uuid).version !== modelVersion || stale.has(img.uuid)) {
          fresh = collectCorrespondences(img)
          corrCache.set(img.uuid, { corr: compact(fresh), version: modelVersion })
          stale.delete(img.uuid)
        }
        const { pts3, pts2, newIdx } = fresh ?? expand(corrCache.get(img.uuid).corr, img)
        if (pts3.length < minMatchesForRegistration) {
          const reason = `too few correspondences (${pts3.length}/${minMatchesForRegistration})`
          deferReasons.set(img.uuid, reason)
          log(`${img.name} deferred: ${reason}`, 'debug', 'Sparse')
          continue
        }
        // Best next view: a weak photo waits for a pass in which nothing stronger registers
        // first, then it is ranked again (tuning.js registerWeakCorrFactor). The loop goes on
        // while this pass registered something, so it is tried again.
        if (registeredThisPass > 0 && !passRelaxed && pts3.length < weakCorr) {
          log(
            `${img.name} waits: ${pts3.length} correspondences, below ${weakCorr} while stronger photos register`,
            'debug',
            'Sparse',
          )
          continue
        }

        reportRegister(msg('progress.label.registering', { name: img.name, n: pts3.length }))
        // The correspondences' current positions (solvePnp and the rechecks below).
        const xyz = pts3.map((p) => ({ x: tracks.x(p), y: tracks.y(p), z: tracks.z(p) }))
        const seed = pnpAttempts.get(img.uuid) ?? 0
        pnpAttempts.set(img.uuid, seed + 1)
        const pnp = await solvePnp(xyz, pts2, K, { ransacThreshPx: pnpThresh, maxIters: pnpSamples, seed })
        if (!pnp) {
          // Diagnostic: the solver returns nothing when no P3P hypothesis gathers its
          // 4 inliers at the gate (solvePnp itself refuses fewer than 6 correspondences). Re-probe at looser thresholds — if a 2×/4× gate suddenly
          // finds inliers, the pose is recoverable and the model points are just
          // noisier than the gate (the interim BA should tighten it on a later pass).
          // If even 4× finds nothing, the correspondences themselves are wrong.
          const probe = []
          for (const thr of [pnpThresh * 2, pnpThresh * 4]) {
            const p = await solvePnp(xyz, pts2, K, { ransacThreshPx: thr, maxIters: pnpSamples, seed })
            const ic = p ? p.inlierMask.filter((v) => v > 0.5).length : 0
            probe.push(`${ic}/${pts3.length}@${thr.toFixed(0)}px`)
          }
          const reason =
            `PnP solve failed (${pts3.length} correspondences, gate ${pnpThresh.toFixed(1)}px; ` +
            `at looser gates: ${probe.join(', ')})`
          deferReasons.set(img.uuid, reason)
          log(`${reason} for ${img.name}`, 'warn', 'Sparse')
          continue
        }
        // R1: honest acceptance. The solver only needs 4 inliers to return a pose,
        // but a pose supported by a handful of its correspondences (IMG_4315: 6/137
        // = 4% on baseline B1) is a coincidence fit that poisons the model. Require
        // both an absolute floor AND a fraction of the correspondences; deferring is
        // cheap because the sweep loop retries this image on every later pass.
        const inlierCount = pnp.inlierMask.filter((v) => v > 0.5).length
        const minInliersNeeded = Math.max(minPnpInliers, Math.ceil(minPnpInlierRatio * pts3.length))
        if (inlierCount < minInliersNeeded) {
          const reason =
            `too few PnP inliers (${inlierCount}/${pts3.length} = ` +
            `${((100 * inlierCount) / pts3.length).toFixed(0)}%, need ≥${minInliersNeeded} ` +
            `[max(${minPnpInliers}, ${(100 * minPnpInlierRatio).toFixed(0)}%)], gate ${pnpThresh.toFixed(1)}px)`
          deferReasons.set(img.uuid, reason)
          log(`${reason} for ${img.name}`, 'warn', 'Sparse')
          continue
        }

        // P4.3 refine-then-recheck: solvePnp already Gauss-Newton-polishes the pose,
        // so recount how many correspondences fit at the *tight* reprjThreshold (not
        // the looser PnP gate) and require the ratio again. A pose that only holds up
        // at the loose gate is a weak fit; defer it — a later pass with more/tighter
        // structure may let it register cleanly.
        const newCam = { R: pnp.R, t: pnp.t, K }
        // On the rescue retry (relaxed), recheck at the looser PnP gate + a lower ratio
        // rather than the tight reprjThreshold — a strip-end pose that holds at the gate
        // but not at 4px is admitted as a last resort (post-BA + track filter clean it).
        const recheckPx = passRelaxed ? pnpThresh : reprjThreshold
        const recheckRatio = passRelaxed ? rescueRefineRatio : minPnpRefineInlierRatio
        let refineInliers = 0
        for (let i = 0; i < pts3.length; i++) {
          const proj = projectPoint(newCam, xyz[i].x, xyz[i].y, xyz[i].z)
          if (proj && Math.hypot(proj.u - pts2[i].x, proj.v - pts2[i].y) <= recheckPx) refineInliers++
        }
        const refineNeeded = Math.max(minPnpInliers, Math.ceil(recheckRatio * pts3.length))
        if (refineInliers < refineNeeded) {
          const reason =
            `pose fits loosely — only ${refineInliers}/${pts3.length} correspondences ` +
            `within ${recheckPx.toFixed(1)}px after polish (need ≥${refineNeeded} ` +
            `[${(100 * recheckRatio).toFixed(0)}%]); ${inlierCount} held at the ` +
            `${pnpThresh.toFixed(1)}px gate`
          deferReasons.set(img.uuid, reason)
          log(`${img.name} deferred: ${reason}`, 'warn', 'Sparse')
          continue
        }
        cameras.set(img.uuid, newCam)
        registeredUuids.add(img.uuid)
        deferReasons.delete(img.uuid)
        progressed = true
        registeredThisPass++
        // How far over the correspondence floor it came in (registrationMargin.js).
        ctx.marginPhotos?.push({ uuid: img.uuid, name: img.name, correspondences: pts3.length })
        markStale(img.uuid) // after the track extension and triangulation below, which it covers

        // Reprojection error over the PnP inliers — how well this pose fits.
        const inlierResid = []
        for (let i = 0; i < pts3.length; i++) {
          if (!(pnp.inlierMask[i] > 0.5)) continue
          const proj = projectPoint(newCam, xyz[i].x, xyz[i].y, xyz[i].z)
          if (proj) inlierResid.push(Math.hypot(proj.u - pts2[i].x, proj.v - pts2[i].y))
        }
        const rs = numStats(inlierResid)
        log(
          `Registered ${img.name} (${inlierCount}/${pts3.length} PnP inliers, ` +
            `inlier reproj mean ${rs.mean.toFixed(2)}px / median ${rs.median.toFixed(2)}px)`,
          'debug',
          'Sparse',
        )

        // Extend existing tracks: every inlier correspondence is this image observing
        // a point already in the model. Recording that observation grows the track to
        // 3+ views (a far stronger constraint for BA) instead of the triangulation
        // step below spawning yet another fragile 2-view duplicate of the same point.
        let extended = 0
        const usedNewIdx = new Set()
        const imgI = ids.img(img.uuid)
        for (let i = 0; i < pts3.length; i++) {
          if (!(pnp.inlierMask[i] > 0.5)) continue
          const pt = pts3[i]
          if (tracks.viewKp(pt, imgI) >= 0 || usedNewIdx.has(newIdx[i])) continue
          tracks.addView(pt, imgI, newIdx[i])
          usedNewIdx.add(newIdx[i])
          extended++
        }

        // Triangulate fresh points between the new camera and each registered neighbour.
        const { added, triTotal, lowParallax, badReproj } = await triangulateWithRegistered(img, newCam)
        const pct = triTotal ? ((100 * added) / triTotal).toFixed(0) : '0'
        log(
          `${img.name} — extended ${pluralize(extended, 'track')}, ` +
            `+${added} new points (${added}/${triTotal} survived cheirality + parallax, ${pct}%; ` +
            `${lowParallax} dropped for <${filterMinTriAngleDeg}° parallax, ${badReproj} for >${filterMaxReprojPx.toFixed(1)}px reprojection)`,
          'debug',
          'Sparse',
        )

        // R3: interleaved bundle adjustment. Registering all cameras in one sweep
        // with zero intermediate BA lets the model drift far from the optimum before
        // the single global solve ever runs (B1: pre-BA p95 282px, then BA stuck in a
        // bad minimum). COLMAP-style, run a global BA + a track-filter pass after every
        // `interimBaEvery` new cameras, then continue the sweep against the tightened
        // model — so later PnP registers at the *tight* gate and the final BA starts
        // near the optimum. Poses/points only here (no self-calibration on the pre-
        // filter mess — that's deferred to the post-filter passes, R6).
        // Local BA (localBaWindow > 0): refine the new camera's neighbourhood right away, so
        // the global solves can be spaced further apart (interimBaGrowth) without letting
        // fresh cameras drift until the next one.
        if (localBaWindow > 1 && runLocalBundleAdjust) {
          await runLocalBundleAdjust(img.uuid, localBaWindow, localBaIterations)
          modelVersion++
          stale.clear()
        }
        registeredSinceBA++
        // With `interimBaGrowth` > 1 the solves are also spaced geometrically (COLMAP's
        // ba_global_images_ratio): each one costs the whole model, so a fixed every-N
        // spacing makes registration quadratic — 837 of 998 s on the 347-image quarry.
        // Nor when nearly every image is in: the model-wide solve that follows registration
        // is about to run anyway, and an interim one now is the same solve twice (900
        // synthetic cameras: 9.6 s at 896 cameras, then the final BA). A tenth of the model
        // still to register keeps it.
        const nearlyDone = imgs.length - cameras.size < INTERIM_SKIP_REMAINING * cameras.size
        if (
          baIterations > 0 &&
          interimBaEvery > 0 &&
          registeredSinceBA >= interimBaEvery &&
          !(interimBaGrowth > 1 && cameras.size < interimBaGrowth * camerasAtLastBA) &&
          !nearlyDone &&
          cameras.size >= 3 &&
          tracks.liveCount() >= 10
        ) {
          reportRegister(msg('progress.label.bundleCameras', { n: cameras.size }))
          await runBundleAdjust(
            `interim bundle adjustment (${cameras.size} cameras)`,
            interimBaIterations,
            distortionRefine(cameras.size),
            { preFilter: true },
          )
          const ptsBeforeFilter = tracks.liveCount()
          const f = filterTracks({ maxReprojPx: filterMaxReprojPx * 2, minTriAngleDeg: filterMinTriAngleDeg })
          const mergedTr = mergeTracks(filterMaxReprojPx) // fold split tracks (both-endpoint case)
          refreshTracks() // BA + filter + merge dropped points; compact + reindex first
          const folded = foldOneEndpointMatches(filterMaxReprojPx)
          log(
            `Interim cleanup: removed ${f.obsRemoved} observations and ${f.ptsRemoved} points, ` +
              `merged ${pluralize(mergedTr, 'split track')}, folded ${pluralize(folded, 'track observation')}; ` +
              `${tracks.liveCount()} points`,
            // A cleanup that removes most of the model is the failure itself, not detail:
            // with no points left, nothing further can register (St Nazaire, 2026-10-09,
            // where every point sat under the parallax floor and this line was invisible).
            f.ptsRemoved > 0.5 * ptsBeforeFilter ? 'warn' : 'debug',
            'Sparse',
          )
          registeredSinceBA = 0
          camerasAtLastBA = cameras.size
          modelVersion++
          stale.clear() // the cleanup re-numbered and dropped points
        }
      }

      // R4: after each sweep, fold every one-endpoint-assigned match between two
      // registered images into its existing track (raises the ≥3-view share).
      const foldedPass = foldOneEndpointMatches(pnpThresh)
      if (foldedPass)
        log(
          `Pass ${pass} folded ` + `${pluralize(foldedPass, 'one-endpoint observation')} into existing tracks`,
          'debug',
          'Sparse',
        )

      // (2)+(3) Stalled-strip rescue (one shot). A full sweep registered nothing, but
      // images still link to the model — typically a short film strip whose end frames
      // fail on a slightly-wrong focal + a structure gap in their overlap. Correct the
      // focal (focal-only BA, safe pre-filter), retriangulate to grow structure into
      // the stalled overlaps, then force ONE more sweep with a relaxed refine-recheck.
      //
      // The guard is `>= 2`, i.e. the seed pair itself qualifies. The 2-camera stall is
      // not a rarity to be excluded — it is the *dominant* failure on a distorted
      // consumer lens: the seed absorbs the radial error, every 3rd-view PnP misses the
      // ratio gates, and the D3 in-registration self-cal above (which would fix it) never
      // engages because the model never reaches `distortionCalMinCams`. Chicken-and-egg;
      // the relaxed sweep is what breaks it, after which the model grows past the self-cal
      // threshold, folds the distortion out, and continues on strict gates. This stays
      // self-limiting: the focal-solve guard below is still `>= 3`, so a 2-camera rescue
      // is only retriangulation + one relaxed sweep (f/k1 are not observable from 2 views),
      // and `rescued` keeps it to a single shot.
      if (!progressed && !rescued && rescueStalled && !finalSweep && cameras.size >= 2) {
        const stalledLinked = imgs.filter(
          (img) => !registeredUuids.has(img.uuid) && countMatchesToRegistered(img.uuid) > 0,
        )
        if (stalledLinked.length) {
          rescued = true
          const rescueMode = rescueRefine(cameras.size)
          // At the 2-camera seed the focal solve is skipped (guard below), so say so
          // rather than logging a step that never runs.
          const focalSolve = baIterations > 0 && rescueMode !== 'none' && cameras.size >= 3 && tracks.liveCount() >= 10
          log(
            `Registration stalled at ${pluralize(cameras.size, 'camera')} — ` +
              `${pluralize(stalledLinked.length, 'linked image')} still unregistered; rescue (${focalSolve ? `calibration solve '${rescueMode}' + ` : ''}` +
              `retriangulation, then a relaxed retry${focalSolve ? '' : '; the calibration cannot be solved from 2 views'})`,
            'info',
            'Sparse',
          )
          if (focalSolve) {
            reportRegister(msg('progress.label.rescueFocal'))
            await runBundleAdjust('rescue focal solve', interimBaIterations, rescueMode)
            refreshTracks()
          }
          reportRegister(msg('progress.label.rescueRetri'))
          const { added } = await retriangulatePairs({
            tracks,
            ids,
            cameras,
            pairs: donePairs,
            keypointsAt,
            maxReprojPx: filterMaxReprojPx,
            minTriAngleDeg: filterMinTriAngleDeg,
            triangulate: triangulateDlt,
          })
          refreshTracks()
          // A second pass for the stalled images alone: the keypoints of registered photos
          // they are matched to, triangulated down to rescueMinTriAngleDeg. Between nearby
          // photos most shared points sit under the usual floor, so a photo with hundreds
          // of verified inliers to the model can have too few 3D points to resect against.
          let addedForStalled = 0
          if (rescueMinTriAngleDeg > 0 && rescueMinTriAngleDeg < filterMinTriAngleDeg) {
            const wanted = new Set() // `${img}:${kp}` of registered photos, matched to a stalled one
            for (const img of stalledLinked) {
              for (const entry of corrPairsOf(img.uuid)) {
                const imgIsA = entry.idA === img.uuid
                const reg = imgIsA ? entry.idB : entry.idA
                if (!registeredUuids.has(reg)) continue
                const r = ids.img(reg)
                const m = asPairList(entry.matches)
                for (let i = 0; i < m.length; i++) wanted.add(`${r}:${imgIsA ? m.b(i) : m.a(i)}`)
              }
            }
            ;({ added: addedForStalled } = await retriangulatePairs({
              tracks,
              ids,
              cameras,
              pairs: donePairs,
              keypointsAt,
              maxReprojPx: filterMaxReprojPx,
              minTriAngleDeg: rescueMinTriAngleDeg,
              triangulate: triangulateDlt,
              only: (iA, a, iB, b) => wanted.has(`${iA}:${a}`) || wanted.has(`${iB}:${b}`),
            }))
            refreshTracks()
          }
          log(
            `Rescue retriangulation +${pluralize(added, 'point')}` +
              (addedForStalled
                ? `, and +${pluralize(addedForStalled, 'point')} the stalled photos are matched to ` +
                  `(down to ${rescueMinTriAngleDeg}° between views)`
                : '') +
              `; retrying with a relaxed recheck (${pnpThresh.toFixed(1)}px, ${(100 * rescueRefineRatio).toFixed(0)}%)`,
            'info',
            'Sparse',
          )
          relaxed = true
          modelVersion++ // model changed → invalidate the per-pass correspondence cache
          progressed = true // force one more sweep
        }
      }
    }

    // Stalled for good: place what can be placed from its pairs, and sweep again if any.
    if (!(await placeStalled())) break
    progressed = true
    modelVersion++
  }

  // Report any images that never registered, with the reason they last failed
  // AND their verified-pair connectivity. This distinguishes the two root causes:
  //   • many verified pairs but only to OTHER unregistered images → an isolated
  //     block the chain never bootstrapped (loop-closure / seam matching gap);
  //   • few verified pairs total → genuine low overlap or matcher rejected them
  //     (loosen ratio / verification threshold / min-matches).
  const unregistered = imgs.filter((img) => !registeredUuids.has(img.uuid))
  if (unregistered.length) {
    log(`${pluralize(unregistered.length, 'image')} never registered:`, 'warn', 'Sparse')
    for (const img of unregistered) {
      let regLinks = 0,
        regInliers = 0,
        unregLinks = 0,
        weakRegLinks = 0
      for (const e of corrPairsOf(img.uuid)) {
        const other = e.idA === img.uuid ? e.idB : e.idB === img.uuid ? e.idA : null
        if (!other || !(e.inlierCount > 0)) continue
        const toReg = registeredUuids.has(other)
        if (e.weak) {
          if (toReg) weakRegLinks++
          continue
        }
        if (toReg) {
          regLinks++
          regInliers += e.inlierCount
        } else unregLinks++
      }
      log(
        `  • ${img.name} — ${deferReasons.get(img.uuid) ?? 'no link to the model'} ` +
          `[verified pairs: ${regLinks} to registered (${regInliers} inliers), ${unregLinks} to unregistered` +
          `${weakRegLinks ? `; ${pluralize(weakRegLinks, 'weak bridge')} to registered` : ''}]`,
        'warn',
        'Sparse',
      )
    }
  }

  log(`${cameras.size}/${imgs.length} cameras registered, ${tracks.liveCount()} points`, 'info', 'Sparse')
  return { placed: placedTotal }
}
