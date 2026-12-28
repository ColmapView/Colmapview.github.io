// Every bundle adjustment one single-model run performs, over that run's shared model
// state: the local window solve, the guarded global solve (acceptance, self-cal
// validation before commit, the self-cal report and the distortion fold via
// selfCalFold.js), the camera-prior and GCP-anchored solves, and the summed solver
// statistics for the run record. Solves read and write `cameras` and the track store
// in place; point ids are held only within one solve (the caller's refreshTracks
// renumbers them between solves).
//
// createBundleSession(ctx) — ctx = {
//   cfg, cameras, tracks, ids, keypointsAt, imageByUuid, sensorIntByUuid,
//   intrinsicsRecord, selfCalRecord, selfCal (createSelfCalFold), cameraPriors, gcps,
//   modelReprojStats, log,
//   fixedCameras?,  Set of uuids no solve may move (extending a saved model,
//                   extendModel.js); a solve then holds K too, and takes only the points
//                   a free camera sees, with the fixed cameras that see them
//   rig?,           rigModel.js: a capture's photos share one pose in the global and
//                   survey solves, whose plain global solves refine the lens offsets
//                   (the local window solves keep every camera its own pose)
// }
// Created before registration: register.js runs the interleaved (R3) and local
// solves through it. `cfg` must already carry the resolved gates and refineIntrinsics.

import { bundleAdjust } from './reconstruction.js'
import { selfCalHolds, holdTermNames } from './selfCalHolds.js'
import { validateSelfCalUpdate } from './selfCalGuard.js'
import { focalSigmaNote, solvedLensSigma } from './focalSigma.js'
import { distortPixel } from './distortion.js'
import {
  buildCameraPriorConstraints as buildSurveyPriorConstraints,
  qualifyingGcps,
  singleMarkGcps,
  buildGcpAnchors,
  priorHeightResidual,
} from './surveyConstraints.js'
import { surveyGradePositions } from './cameraPriors.js'
import { compareRobustCost, projectFullXYZ, solveVerdict } from './baAcceptance.js'
import {
  buildBaObservations,
  appendObservations,
  trackPositions,
  mapObservations,
  tieWeightOf,
  tieScaleWeightCounts,
} from './baObservations.js'
import { fmtStats } from './modelStats.js'
import { attachRollingShutter, captureSeconds } from './rollingShutter.js'
import { capitalize, pluralize } from '../textFormat.js'
import { demAnchors } from './demAnchors.js'
import { demHoldSampler } from './demHoldGrid.js'
import { frameFromSimilarity } from '../products/georef.js'
import { refractionWarps } from './refraction.js'
import { cameraCenter } from './geometry.js'
import { splitCoarseTies, retriangulatePoints } from './coarseTies.js'
import { filterTracks } from './tracks.js'

// The solver stats (core/sfm/reconstruction.js BA_SOLVER_KEYS) the run record sums.
const SUMMED_SOLVER_KEYS = [
  'solves',
  'cholesky',
  'pcgConverged',
  'pcgPartial',
  'pcgFallback',
  'pcgNotPd',
  'pcgIters',
  'implicit',
  'pointFailTries',
  'pointFailPoints',
]

export function createBundleSession(ctx) {
  const {
    cfg,
    cameras,
    tracks,
    ids,
    keypointsAt,
    imageByUuid,
    sensorIntByUuid,
    intrinsicsRecord,
    selfCalRecord,
    selfCal,
    cameraPriors,
    gcps,
    modelReprojStats,
    log,
    fixedCameras = null,
    rig = null,
    demHold = null,
    // { earthRadius, metresPerUnit } of the survey frame the GCPs and camera positions
    // are in (sparseRun.js), or null: the atmospheric refraction needs it.
    refractionFrame = null,
  } = ctx
  const isFixed = (uuid) => !!fixedCameras?.has(uuid)
  // Defaults + rationale for these live in defaults.user.js (baIterations,
  // refineIntrinsics); `cfg` already merged them.
  const { baIterations, refineIntrinsics } = cfg
  // Ties weigh what one detection pixel measures against the survey terms (tieWeightOf),
  // and, with tieScaleWeightCap, less for a coarser keypoint (tieScaleWeight).
  const tieWeight = tieWeightOf(cfg.detectScaleFactor) * (cfg.tieWeightScale > 0 ? cfg.tieWeightScale : 1)
  const tieScaleCap = cfg.tieScaleWeightCap > 1 ? cfg.tieScaleWeightCap : 0
  // With scale weights the robust loss reads each observation in its own σ (bundle/model.rs
  // `sig`), so a coarse keypoint is not cut by a threshold made for the fine ones.
  const baSolver =
    tieScaleCap && cfg.baSolver?.sigmaUnits == null ? { ...cfg.baSolver, sigmaUnits: true } : cfg.baSolver
  let tieScaleLogged = false
  const tieObservations = (ptIds, camIdxOfFn) => {
    const obs = buildBaObservations(tracks, ptIds, camIdxOfFn, keypointsAt, tieWeight, tieScaleCap)
    if (tieScaleCap && !tieScaleLogged) {
      tieScaleLogged = true
      const { n, lowered, bands } = tieScaleWeightCounts(obs, tieWeight)
      const pct = (v) => ((100 * v) / Math.max(1, n)).toFixed(1)
      log(
        `Bundle adjustment: tie points weighed by keypoint scale (up to ${tieScaleCap}× the image's finest): ` +
          `in the first solve ${lowered.toLocaleString('en')} of ${n.toLocaleString('en')} observations weigh less; by scale ` +
          `1–2× ${pct(bands[0])} %, 2–4× ${pct(bands[1])} %, 4–8× ${pct(bands[2])} %, 8× and more ${pct(bands[3])} %`,
        'info',
        'Sparse',
      )
    }
    return obs
  }
  // Coarse tie points out of the survey-held solves (coarseTies.js, SFM_TUNING
  // heldTieMaxScaleRatio): the points a held solve uses. The split is the same in every
  // held solve of a run (keypoint scales do not change, and no held solve adds or removes
  // points), so the DEM hold's anchor indices and its solve agree. The points left out
  // are kept in `coarseOut` and triangulated again by restoreCoarsePoints. Camera positions
  // hold a solve to survey data only when they are survey grade (RTK, PPK: the same test
  // as the decentring hold, surveyGradePositions); GCP anchors and a DEM hold always do.
  const coarseRatio = cfg.heldTieMaxScaleRatio > 1 ? cfg.heldTieMaxScaleRatio : 0
  const coarseByPositions =
    !!coarseRatio &&
    surveyGradePositions(cameraPriors ?? [], cfg.selfCalDecentringHeldSigma, cfg.cameraPriorBaMinCameras).held
  let coarseOut = null
  let coarseLogged = false
  const heldIds = () => {
    const live = tracks.liveIds()
    if (!coarseRatio) return live
    const split = splitCoarseTies(tracks, live, keypointsAt, {
      maxRatio: coarseRatio,
      minObsPerPhoto: cfg.heldTieMinObsPerPhoto ?? 0,
    })
    if (!split.active || !split.out.length) return live
    coarseOut = new Set(split.out)
    if (!coarseLogged) {
      coarseLogged = true
      const st = split.stats
      const en = (v) => v.toLocaleString('en')
      log(
        `Survey-held bundle adjustment: tie points whose keypoints are coarser than ${coarseRatio}× their photo's ` +
          `finest keypoint scale (median ${st.s0Median.toFixed(2)} px → ${(coarseRatio * st.s0Median).toFixed(2)} px) ` +
          `left out: ${en(st.points - st.pointsKept)} of ${en(st.points)} points, ${en(st.obs - st.obsKept)} of ` +
          `${en(st.obs)} observations; ${en(st.obsKept)} kept, ${en(st.obsPerPhotoMedian)} a photo (median, ` +
          `fewest ${en(st.obsPerPhotoMin)})` +
          (st.relaxed
            ? `; ${pluralize(st.relaxed, 'photo')} kept coarser points (up to ${st.relaxedMaxRatio.toFixed(2)}×) ` +
              `to keep ${en(cfg.heldTieMinObsPerPhoto)} observations each`
            : '') +
          '. They are triangulated again on the final cameras.',
        'info',
        'Sparse',
      )
    }
    return split.keep
  }

  if (tieWeight !== 1 && (cameraPriors?.length || gcps?.length || demHold))
    log(
      `Bundle adjustment: a tie point counts as ${Math.sqrt(1 / tieWeight).toFixed(2)} px ` +
        (cfg.tieWeightScale > 0 && cfg.tieWeightScale !== 1
          ? `(one detection pixel, weighed ${cfg.tieWeightScale}× more) `
          : '(one detection pixel) ') +
        'against the GCPs and camera positions',
      'info',
      'Sparse',
    )

  // Rolling shutter (cfg.rollingShutter 'on', rollingShutter.js): before each solve every
  // registered camera gets its velocity from its neighbours in the current model and its
  // group's readout time, which the global solves refine (bundle.rs bundle_adjust_rs).
  const rollingShutter = cfg.rollingShutter === 'on'
  // The readout trial (readoutTrial below): null until the first solve after the track
  // filter that estimates a readout, then 'kept' or 'dropped' for the rest of the run.
  let readoutVerdict = null
  const readoutOn = () => rollingShutter && readoutVerdict !== 'dropped'
  const stripRs = (cam) => {
    if (!cam?.rs) return cam
    // eslint-disable-next-line no-unused-vars
    const { rs, ...rest } = cam
    return rest
  }
  const rsFrame = (uuid) => {
    const img = imageByUuid(uuid)
    if (!img) return null
    return {
      t: captureSeconds(img.meta),
      h: img.meta?.height || img.sensor?.height || null,
      w: img.meta?.width || img.sensor?.width || null,
      orientation: img.meta?.orientation ?? null,
      group: sensorIntByUuid.get(uuid) ?? `image:${uuid}`,
      // A film scan has no readout, and its file times are the scanner's.
      film: img.sensor?.kind === 'film' || !!img.sensor?.fiducialCalibration,
    }
  }
  const prepareRollingShutter = () => {
    if (readoutOn()) attachRollingShutter(cameras, rsFrame)
    else if (rollingShutter) for (const [u, c] of cameras) if (c.rs) cameras.set(u, stripRs(c))
  }

  // A BA's camera index by image index (−1 = not in the solve), from its uuid → index map.
  const camIdxOfImg = (camIdxOf) => (img) => camIdxOf.get(ids.uuid(img)) ?? -1
  // Write a solve's refined positions back: solve point r is point ptIds[r].
  const setTrackPositions = (ptIds, pos) => {
    for (let r = 0; r < ptIds.length; r++) tracks.setPosition(ptIds[r], pos[3 * r], pos[3 * r + 1], pos[3 * r + 2])
  }

  // What every bundle adjustment's linear solves did (bundle.rs SolveStats), summed for
  // the run record: the PCG-vs-Cholesky decision is made from these.
  const baSolverTotals = {
    calls: 0,
    ms: 0,
    maxN: 0,
    solves: 0,
    cholesky: 0,
    pcgConverged: 0,
    pcgPartial: 0,
    pcgFallback: 0,
    pcgNotPd: 0,
    pcgIters: 0,
    pcgItersMax: 0,
    implicit: 0,
    pointFailTries: 0,
    pointFailPoints: 0,
    threads: 1,
  }
  const noteBaSolver = (label, result) => {
    const s = result?.solver
    if (!s) return
    const T = baSolverTotals
    T.calls++
    T.ms += result.ms ?? 0
    T.maxN = Math.max(T.maxN, s.n)
    for (const k of SUMMED_SOLVER_KEYS) T[k] += s[k] ?? 0
    T.pcgItersMax = Math.max(T.pcgItersMax, s.pcgItersMax)
    T.threads = Math.max(T.threads, result.threads ?? 1)
    const pcg = s.pcgConverged + s.pcgPartial + s.pcgFallback + s.pcgNotPd
    log(
      `${capitalize(label)} solver — n ${s.n}, ${pluralize(s.solves, 'solve')}: ` +
        (pcg
          ? `PCG${s.implicit ? ' on the implicit reduced system (past the memory budget)' : ''} ` +
            `${s.pcgConverged} converged / ${s.pcgPartial} partial / ${s.pcgFallback} → Cholesky / ` +
            `${s.pcgNotPd} not PD, ${s.pcgIters} CG it (max ${s.pcgItersMax})`
          : `${s.cholesky} Cholesky`) +
        (s.pointFailTries
          ? `; ${pluralize(s.pointFailTries, 'try', 'tries')} refused for ${pluralize(s.pointFailPoints, 'point')} ` +
            'whose block could not be inverted'
          : '') +
        `; ${((result.ms ?? 0) / 1000).toFixed(1)}s`,
      'debug',
      'Sparse',
    )
  }

  // The frame a solve runs in: every camera's observations in the pixels its lens
  // recorded — the view re-distorted with the K and lens it was undistorted about, which
  // recovers them exactly — with that whole lens on its K (selfCalFold.js baLensOf), so
  // bundle.rs fits the lens itself: Brown k1–k3, p1, p2 (and the frame's b1, b2) or a
  // fisheye's Kannala–Brandt
  // k1–k4. An honest pixel error at any field angle, and self-calibration solves the
  // lens rather than a correction to it. A rational lens's camera stays in the pinhole
  // view. Returns the solve's kList, observations and whether it needs `fullLens`.
  function lensFrame(uuidList, kList, observations) {
    const lenses = uuidList.map((u) => selfCal.baLensOf(u))
    const fullLens = lenses.some((l) => l && !l.fisheye)
    if (!lenses.some(Boolean)) return { kList, observations, fullLens }
    const distorts = (l) => !!l && (l.fisheye || !!(l.k1 || l.k2 || l.k3 || l.p1 || l.p2 || l.b1 || l.b2))
    return {
      kList: kList.map((K, ci) =>
        lenses[ci] ? { ...K, ...lenses[ci] } : { ...K, k1: 0, k2: 0, k3: 0, p1: 0, p2: 0, b1: 0, b2: 0 },
      ),
      observations: mapObservations(observations, (ci) => {
        const lens = lenses[ci],
          K = kList[ci]
        return distorts(lens) ? (x, y) => distortPixel(x, y, K, lens) : null
      }),
      fullLens,
    }
  }

  // Local bundle adjustment (COLMAP's, between the geometric global solves): the newly
  // registered camera and the `window − 1` registered cameras sharing the most points
  // with it are free, with every point the new camera observes; the other cameras
  // observing those points stay fixed (bundle.rs `fixed_cam`), so their observations
  // constrain the window without moving the rest of the model. Poses and points only —
  // self-calibration stays with the global solves. Off unless cfg.localBaWindow > 0.
  async function runLocalBundleAdjust(uuid, window, iters) {
    const img = ids.img(uuid)
    const set = keypointsAt(img)
    if (!(window > 1) || !(iters > 0) || !set || !cameras.has(uuid) || cameras.size <= 2) return
    const ptSet = new Set()
    for (let kp = 0, n = set.xy.length / 2; kp < n; kp++) {
      const p = tracks.pointAt(img, kp)
      if (p >= 0) ptSet.add(p)
    }
    if (ptSet.size < 10) return
    const shared = new Map() // camera uuid → points shared with the new camera
    for (const p of ptSet)
      tracks.forEachView(p, (vi) => {
        const u = ids.uuid(vi)
        if (u !== uuid && cameras.has(u)) shared.set(u, (shared.get(u) ?? 0) + 1)
      })
    const free = [
      uuid,
      ...[...shared]
        .filter(([u]) => !isFixed(u))
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
        .slice(0, window - 1)
        .map(([u]) => u),
    ]
    const freeSet = new Set(free)
    const fixed = [...shared.keys()].filter((u) => !freeSet.has(u))
    const uuidList = [...free, ...fixed]
    prepareRollingShutter()
    const camList = uuidList.map((u) => cameras.get(u))
    const camIdxOf = new Map(uuidList.map((u, i) => [u, i]))
    const ptIds = [...ptSet]
    const { kList, observations, fullLens } = lensFrame(
      uuidList,
      camList.map((c) => c.K),
      tieObservations(ptIds, (vi) => camIdxOf.get(ids.uuid(vi)) ?? -1),
    )
    const posBefore = trackPositions(tracks, ptIds)
    const result = await bundleAdjust(camList, kList, posBefore, observations, {
      maxIters: iters,
      refineIntrinsics: 'none',
      fullLens,
      solver: baSolver,
      flatPoints: true,
      fixedCams: fixed.map((_, k) => free.length + k),
    })
    noteBaSolver('local BA', result)
    if (!result) return
    if (result.costAfter > result.costBefore) {
      const robust = compareRobustCost({
        before: { cams: camList, Ks: kList, points: posBefore },
        after: { cams: result.cameras, Ks: kList, points: result.pos },
        observations,
        sigmaUnits: !!baSolver?.sigmaUnits,
      })
      if (!robust.improved) return
    }
    free.forEach((u, ci) => {
      const old = cameras.get(u)
      cameras.set(u, { ...old, ...result.cameras[ci], K: old.K })
    })
    setTrackPositions(ptIds, result.pos)
    log(
      `Local BA (${imageByUuid(uuid)?.name ?? uuid}) — ${free.length} free + ${fixed.length} fixed cameras, ` +
        `${ptIds.length} points: RMS ${result.costBefore.toFixed(2)} → ${result.costAfter.toFixed(2)}px`,
      'debug',
      'Sparse',
    )
  }

  // Convert project-CRS camera poses into targets in the current arbitrary SfM
  // frame. The best-fit position similarity removes the global gauge; imported
  // orientations are then composed through its rotation into the same frame.
  // Constraint construction lives in surveyConstraints.js (shared with gradual
  // selection, so a refinement can never drop what this solve was held to).
  const buildCameraPriorConstraints = (uuidList, reference = null) =>
    buildSurveyPriorConstraints({
      cameras,
      cameraPriors: excludedPositions.size ? cameraPriors.filter((p) => !excludedPositions.has(p.uuid)) : cameraPriors,
      uuidList,
      minCameras: cfg.cameraPriorBaMinCameras,
      reference,
      heightTest: {
        sigmas: cfg.priorHeightOffsetSigmas,
        heightFrac: cfg.priorHeightOffsetHeightFrac,
      },
    })

  // Whether the camera heights joined the GCPs in the anchored solve
  // (surveyConstraints.js priorHeightRule), said once per run when they did not.
  let heightsNoted = false
  const noteHeldHeights = (heights) => {
    if (!heights || heights.held || heightsNoted) return
    heightsNoted = true
    const m = (v) => `${(v / heights.perMetre).toFixed(2)} m`
    const why =
      heights.rule === 'plan'
        ? `their heights are in ${heights.datums.priors.join(' / ')} and the GCPs' in ` +
          `${heights.datums.gcps.join(' / ')}, which do not convert into each other`
        : `their heights sit ${m(Math.abs(heights.offset))} ${heights.offset > 0 ? 'above' : 'below'} the cameras ` +
          `the GCPs place (median of ${heights.n}), more than noise or a focal error explains ` +
          `(${m(heights.limit)}): most likely another vertical datum, such as ellipsoidal heights from ` +
          `the drone and orthometric heights from the survey`
    log(
      `GCP-anchored bundle adjustment: the camera heights are moved by ${m(-heights.offset)} onto the GCPs', ` +
        `as ${why}. The GCPs set the heights; the cameras' height differences still hold the block`,
      'warn',
      'Sparse',
    )
  }

  // After a joint solve that held the camera heights: a mean offset of several σ Z
  // between them and the cameras is a datum offset too small for the test before it.
  const noteHeightResidual = (uuidList, frame) => {
    const r = priorHeightResidual({ cameras, cameraPriors, uuidList, frame })
    if (!r || !(Math.abs(r.offset) > cfg.priorHeightResidualSigmas * r.sigmaZ)) return
    const perMetre = cameraPriors.find((p) => p.unitsPerMetre)?.unitsPerMetre ?? 1
    log(
      `GCP-anchored bundle adjustment: the camera positions sit ${(Math.abs(r.offset) / perMetre).toFixed(2)} m ` +
        `${r.offset > 0 ? 'above' : 'below'} the solved cameras on average (${r.n} cameras, σ Z ` +
        `${(r.sigmaZ / perMetre).toFixed(2)} m). Check that the camera positions, their GNSS antenna offset ` +
        `and the GCPs share one vertical datum`,
      'warn',
      'Sparse',
    )
  }

  // Survey-grade positions that a prior solve can use on these cameras, or null.
  const positionsHoldBlock = (uuidList) => {
    const grade = surveyGradePositions(cameraPriors, cfg.selfCalDecentringHeldSigma, cfg.cameraPriorBaMinCameras)
    return grade.held && buildCameraPriorConstraints(uuidList) ? grade : null
  }

  const cameraPriorReprojectionAccepts = (result) => {
    const allowance = Math.max(
      cfg.cameraPriorMaxReprojIncreasePx,
      result.costBefore * cfg.cameraPriorMaxReprojIncreaseFrac,
    )
    return result.costAfter <= result.costBefore + allowance
  }

  // Run one global bundle adjustment, apply it (guarded: never commit a result
  // that worsens the cost), and log RMS / convergence trace. Reused for the interim
  // (R3) solves and each post-filter re-solve. `refineMode` overrides `refineIntrinsics`
  // per call: interim/pre-filter solves pass 'none' (self-calibration against the
  // pre-filter mess drifted cx/cy 180px on B1), only post-filter passes refine.
  // `cameraPriors` (optional) adds GNSS/pose centre constraints. A prior-constrained
  // solve is SUPPOSED to trade some image residual for geometry, so it is judged by
  // the bounded-increase rule (cameraPriorReprojectionAccepts), not "cost must fall".
  //
  // `refineOnly(uuid)` (optional) limits which cameras' refined intrinsics are kept:
  // the others keep their K, as if their group had been held fixed (the crate cannot
  // hold one group fixed while refining another). Their poses still come from the
  // joint solve, so a caller re-settles with a 'none' solve afterwards.
  // `gcp` (optional, from buildGcpAnchors): GCP anchor points appended after the real
  // tracks, their mark observations and the anchor residuals — so a GCP-anchored solve
  // can refine intrinsics through the same validation + fold path as every other pass.
  let lastSolve = null // see runBundleAdjust
  // Survey-held solves refused by the bounded-increase rule: { kind: 'positions' | 'gcps'
  // | 'dem', before, after (reprojection RMS, px) }. The control did not hold the block;
  // the run summary carries it to the closing line and the Quality Report.
  const refusedSolves = []
  let demHolding = false // inside runDemAnchoredBundleAdjust
  const noteRefused = (kind, result) => refusedSolves.push({ kind, before: result.costBefore, after: result.costAfter })
  // Control the solve weighed less (solver slot 13, reconstruction.js controlOutliers):
  // named once a run, a wrong position or GCP being the usual cause.
  const controlLogged = new Set()
  // `demCount`: a DEM-held solve lists its held tie points first among the anchors, the
  // GCPs after them (demAnchoredRounds).
  const noteControl = (label, result, uuidList, demCount = 0) => {
    const dw = result?.controlDownweighted
    if (!dw) return
    // The held stages are followed by the control check (controlTest.js), which gives the
    // verdict: this line is the record of the robust loss at work.
    const { line, level } = controlNote(label, dw, demCount, (ci) => imageByUuid(uuidList[ci])?.name ?? uuidList[ci], {
      checked: true,
    })
    if (controlLogged.has(line)) return
    controlLogged.add(line)
    log(line, level, 'Sparse')
  }
  // Whether a solve held by GCPs (or a DEM) was kept: the ground's height is then
  // controlled, not only the cameras' (focalHeight.js).
  let controlHeld = false
  // The a posteriori precision of the last kept survey-held solve, asked for on each
  // stage's last round (reconstruction.js parsePrecision; controlTest.js reads it):
  // { stage: 'positions' | 'gcps' | 'dem', precision, uuids (the solve's cameras), fit
  // (SfM → survey), nTies (its points before the GCP points), anchorNames, demCount }.
  let lastPrecision = null
  // Camera positions left out after they failed the control check (controlTest.js).
  const excludedPositions = new Set()
  // The request for a solve in the survey frame `fit`: the up direction in the solver's
  // frame is the third row of its rotation.
  const precisionAsk = (fit) => (fit?.R ? { up: [...fit.R[2]] } : null)
  const notePrecision = (stage, result, { uuidList, fit, nTies, anchors = [], demCount = 0 }) => {
    // A kept solve without it (an earlier round) leaves no record: the last one would be stale.
    if (!result?.precision) {
      lastPrecision = null
      return
    }
    lastPrecision = {
      stage,
      precision: result.precision,
      uuids: uuidList.slice(),
      fit: { scale: fit.scale, R: fit.R.map((row) => [...row]) },
      nTies,
      anchorNames: anchors.map((a) => a.name ?? null),
      demCount,
    }
  }
  const LOSS_LABEL = { 'huber': 'Huber', 'cauchy': 'Cauchy', 'geman-mcclure': 'Geman–McClure' }
  // `warm`: the model is already converged (a re-solve after a filter, a
  // retriangulation or with survey constraints added), so the solve may stop earlier.
  // Brown's decentring terms under the auto schedule are a model-selection decision, made
  // once a run: null until the first solve that would free them, then 'kept' or 'dropped'.
  let decentring = null
  // Each hold line once a run: interim solves repeat them.
  const holdLogged = new Set()
  const HOLD_WHY = {
    'fixed': 'ticked Fixed in the Sensors table',
    'calibrated': 'its calibrated lens is kept while other cameras self-calibrate',
    'gates': 'too few of its own photos or observations for them yet',
    'few cameras': 'too few of its photos in the model for its lens',
  }
  const withoutDecentring = (mode) =>
    String(mode)
      .split(',')
      .filter((t) => t.trim() !== 'p')
      .join(',') || 'none'

  async function runBundleAdjust(
    label,
    iters,
    refineMode = refineIntrinsics,
    {
      cameraPriors = null,
      refineOnly = null,
      gcp = null,
      warm = false,
      lensSigma = false,
      preFilter = false,
      // { up }: also return the a posteriori precision (precisionAsk), as `result.precision`.
      precision = null,
    } = {},
  ) {
    // Any solve replaces the record of the last one; it is set again below only when
    // this one leaves a converged model (refinePipeline.js skips a re-solve of it).
    lastSolve = null
    if (!(cameras.size >= 2 && tracks.liveCount() >= 10 && iters > 0)) {
      log(
        `${capitalize(label)} skipped (cameras=${cameras.size}, ` + `points=${tracks.liveCount()}, iters=${iters})`,
        'debug',
        'Sparse',
      )
      return
    }
    // With fixed cameras: the points a free camera sees, and the fixed cameras that see
    // them (the rest of the model is already solved and cannot move).
    // The held solves leave the coarse tie points out (heldIds).
    let ptIds = (cameraPriors && coarseByPositions) || gcp ? heldIds() : tracks.liveIds()
    let uuidList = [...cameras.keys()]
    if (fixedCameras?.size) {
      refineMode = 'none'
      const freeImg = new Set(uuidList.filter((u) => !isFixed(u)).map((u) => ids.img(u)))
      const seen = new Set()
      ptIds = ptIds.filter((p) => {
        let free = false
        tracks.forEachView(p, (vi) => {
          if (freeImg.has(vi)) free = true
        })
        if (free) tracks.forEachView(p, (vi) => seen.add(ids.uuid(vi)))
        return free
      })
      uuidList = [...uuidList.filter((u) => !isFixed(u)), ...uuidList.filter((u) => isFixed(u) && seen.has(u))]
      if (!freeImg.size || ptIds.length < 10) {
        log(`${capitalize(label)} skipped (no free camera with points)`, 'debug', 'Sparse')
        return
      }
    }
    // Decentring (p1, p2) under the auto schedule: freed only where it explains the
    // observations. The first solve that would free it runs with and without it from the
    // same start (below); a run that dropped it keeps it off. An explicit refine string
    // that asks for it is used as given.
    const hasP = /(^|,)\s*p\s*(,|$)/.test(String(refineMode))
    if (hasP && cfg.selfCalStaged && decentring === 'dropped') refineMode = withoutDecentring(refineMode)
    const trialP = hasP && cfg.selfCalStaged && decentring === null
    prepareRollingShutter()
    const camList = uuidList.map((u) => cameras.get(u))
    const sensorOfCam = uuidList.map((u) => sensorIntByUuid.get(u) ?? -1)
    const camIdxOf = new Map(uuidList.map((u, i) => [u, i]))
    const fixedCams = fixedCameras?.size ? uuidList.flatMap((u, i) => (isFixed(u) ? [i] : [])) : null
    // Point rank in this solve → point id; the solve's point i is ptIds[i].
    const tieObs = tieObservations(ptIds, camIdxOfImg(camIdxOf))
    // kList / observations in the solve's frame: a fisheye camera's in recorded pixels
    // with its lens on K (lensFrame). Everything below — the diagnostic, the robust
    // acceptance, the validation — judges the solve in that same frame.
    const { kList, observations, fullLens } = lensFrame(
      uuidList,
      camList.map((c) => c.K),
      gcp ? appendObservations(tieObs, gcp.observations) : tieObs,
    )
    const posBefore = gcp ? trackPositions(tracks, ptIds, gcp.anchorPts) : trackPositions(tracks, ptIds)
    // A survey-constrained solve (camera priors or GCP anchors) is judged by the
    // bounded-increase rule, not "cost must fall".
    const constrained = !!(cameraPriors || gcp)
    // A solve before the track filter may descend a redescending loss (SFM_TUNING
    // baPreFilterLoss), never one with GCP marks in it; every other keeps Huber.
    const loss =
      preFilter && !gcp && cfg.baPreFilterLoss && cfg.baPreFilterLoss !== 'huber' ? cfg.baPreFilterLoss : null
    log(
      `${capitalize(label)} — ${camList.length} cameras, ${ptIds.length} points, ` +
        `${observations.n} observations, ${iters} iters${loss ? `, ${LOSS_LABEL[loss]} loss` : ''}`,
      'info',
      'Sparse',
    )
    // Diagnostic: where do the gross pre-solve residuals sit? Grouped by camera, split
    // by the observed point's track length (2 = freshly triangulated, ≥3 = extended).
    {
      const { cam: oCam, pt: oPt, x: oX, y: oY } = observations
      const errs = new Float64Array(observations.n)
      for (let i = 0; i < observations.n; i++) {
        const j = oPt[i]
        const q = projectFullXYZ(
          camList[oCam[i]],
          kList[oCam[i]],
          posBefore[3 * j],
          posBefore[3 * j + 1],
          posBefore[3 * j + 2],
        )
        errs[i] = q ? Math.hypot(q.x - oX[i], q.y - oY[i]) : Infinity
      }
      // A typed array sorts numerically and natively (a comparator sort of ~10⁶
      // residuals was seconds a run, every BA logs this): the same order, the same median.
      const sorted = errs.filter(Number.isFinite).sort()
      const med = sorted[Math.floor(sorted.length / 2)] ?? 0
      const gross = Math.max(50, 20 * med)
      const byCam = new Map()
      errs.forEach((e, i) => {
        if (!(e > gross)) return
        const ci = oCam[i]
        const rec = byCam.get(ci) ?? { n: 0, fresh: 0, max: 0 }
        const pid = ptIds[oPt[i]]
        rec.n++
        if (pid != null && tracks.viewCount(pid) <= 2) rec.fresh++
        rec.max = Math.max(rec.max, e)
        byCam.set(ci, rec)
      })
      if (byCam.size) {
        const top = [...byCam]
          .sort((a, b) => b[1].n - a[1].n)
          .slice(0, 6)
          .map(
            ([ci, r]) =>
              `${imageByUuid(uuidList[ci])?.name ?? ci} ${r.n} (${r.fresh} on 2-view pts, max ${r.max.toFixed(0)}px)`,
          )
        const total = [...byCam.values()].reduce((s, r) => s + r.n, 0)
        log(
          `${capitalize(label)} pre-solve gross residuals (>${gross.toFixed(0)}px): ${pluralize(total, 'observation')} on ${pluralize(byCam.size, 'camera')}; ` +
            `top: ${top.join('; ')}`,
          'debug',
          'Sparse',
        )
      }
    }

    const solverOf = () => {
      const s = warm ? { ...baSolver, warm: true } : baSolver
      return loss ? { ...s, loss } : s
    }
    // The terms each group holds while the others self-calibrate (selfCalHolds.js): the
    // Sensors table's Fixed ticks, a calibration Auto keeps, a group too small for a term.
    const holdsFor = (mode) => {
      const h = selfCalHolds({
        uuidList,
        groupOf: (u) => sensorIntByUuid.get(u) ?? `image:${u}`,
        sensorOf: (u) => {
          const im = imageByUuid(u)
          return im?.sensor
            ? { id: im.sensorId ?? null, label: im.sensor.label ?? im.sensorId, fixed: im.sensor.fixed }
            : null
        },
        obsCamIdx: observations.cam?.subarray ? observations.cam.subarray(0, observations.n) : observations.cam,
        mode,
        staged: !!cfg.selfCalStaged,
        keptSensorIds: cfg.selfCalKeptSensors ?? null,
      })
      for (const g of h.groups) {
        const line =
          `Self-calibration holds ${holdTermNames(g.held)} for ${g.label}` +
          ` (${g.why.map((w) => HOLD_WHY[w]).join('; ')})`
        if (holdLogged.has(line)) continue
        holdLogged.add(line)
        log(line, 'info', 'Sparse')
      }
      return h.holdOfCam
    }
    const solve = (mode, { readout = readoutOn() } = {}) =>
      bundleAdjust(readout ? camList : camList.map(stripRs), kList, posBefore, observations, {
        maxIters: iters,
        refineIntrinsics: mode,
        holdOfCam: holdsFor(mode),
        fullLens,
        refineReadout: readout,
        ...(rig ? { rig: rig.attach(uuidList), refineRig: !fixedCameras?.size } : {}),
        sensorOfCam,
        solver: solverOf(),
        flatPoints: true,
        ...(fixedCams?.length ? { fixedCams } : {}),
        ...(cameraPriors ? { cameraPriors } : {}),
        ...(gcp ? { gcpAnchors: gcp.anchors } : {}),
        // The lens terms' σ: only on the solves that settle the lens (post-filter, and
        // those held by priors, GCPs or a DEM), not the many interim ones.
        lensSigma: lensSigma && mode !== 'none',
        ...(precision ? { precision: true, precisionUp: precision.up } : {}),
      })
    let result = await solve(refineMode)
    noteBaSolver(label, result)
    if (constrained) noteControl(label, result, uuidList, gcp?.demCount ?? 0)
    // The readout trial: the first solve after the track filter that estimates a readout
    // also runs without one. The readout stays only if it lowers the reprojection RMS by
    // at least rollingShutterMinGain (0: it may not raise it) and every group's |τ| is
    // within rollingShutterMaxTauS (a physical readout); else the photos are solved as
    // read at one instant from here on.
    const readouts = result?.readout?.filter((t) => t != null) ?? []
    if (readoutOn() && readoutVerdict === null && !preFilter && readouts.length && !fixedCameras?.size) {
      const without = await solve(refineMode, { readout: false })
      noteBaSolver(`${label} (without the readout)`, without)
      const maxTau = Math.max(...readouts.map(Math.abs))
      const gain = without?.costAfter > 0 && result.costAfter != null ? 1 - result.costAfter / without.costAfter : 0
      const bounded = maxTau <= cfg.rollingShutterMaxTauS
      readoutVerdict = bounded && gain >= cfg.rollingShutterMinGain ? 'kept' : 'dropped'
      log(
        `${capitalize(label)} rolling-shutter readout ${readoutVerdict}: RMS ${result.costAfter.toFixed(3)}px with, ` +
          `${without?.costAfter?.toFixed(3) ?? '–'}px without (${(100 * gain).toFixed(1)}% better; ` +
          (cfg.rollingShutterMinGain > 0
            ? `kept from ${(100 * cfg.rollingShutterMinGain).toFixed(1)}%`
            : 'kept unless it fits worse') +
          `), longest readout ${(1000 * maxTau).toFixed(1)} ms` +
          (bounded ? '' : ` (over the ${(1000 * cfg.rollingShutterMaxTauS).toFixed(0)} ms a sensor can take)`),
        'info',
        'Sparse',
      )
      if (readoutVerdict === 'dropped' && without) {
        result = without
        for (const [u, c] of cameras) if (c.rs) cameras.set(u, stripRs(c))
      }
    }
    // The decentring trial: the same solve without p1, p2. They stay only if they lower
    // the reprojection RMS by selfCalDecentringMinGain: a decentred lens does (quarry,
    // 4 %); on a centred or already undistorted one they only trade with the poses.
    // Under survey-grade camera positions they stay without a trial: the positions hold
    // the camera heights, and a decentring too small to lower the RMS still moves the
    // ground under them through the focal (tuning.js selfCalDecentringHeldSigma).
    const held = trialP && result ? positionsHoldBlock(uuidList) : null
    if (held) {
      decentring = 'kept'
      log(
        `${capitalize(label)} decentring p1, p2 kept without a trial: ${held.surveyGrade} of ${held.total} camera ` +
          `positions within ${cfg.selfCalDecentringHeldSigma} m hold the block`,
        'info',
        'Sparse',
      )
    } else if (trialP && result) {
      const without = await solve(withoutDecentring(refineMode))
      noteBaSolver(`${label} (without p1, p2)`, without)
      if (without?.costAfter != null && result.costAfter != null) {
        const gain = 1 - result.costAfter / without.costAfter
        decentring = gain >= cfg.selfCalDecentringMinGain ? 'kept' : 'dropped'
        log(
          `${capitalize(label)} decentring p1, p2 ${decentring}: RMS ${result.costAfter.toFixed(3)}px with, ` +
            `${without.costAfter.toFixed(3)}px without (${(100 * gain).toFixed(1)}% better; kept from ` +
            `${(100 * cfg.selfCalDecentringMinGain).toFixed(0)}%)`,
          'info',
          'Sparse',
        )
        if (decentring === 'dropped') {
          result = without
          refineMode = withoutDecentring(refineMode)
        }
      }
    }
    if (!result) {
      log(`${capitalize(label)} returned no result (skipped)`, 'warn', 'Sparse')
      return
    }
    if (constrained && result.costAfter > result.costBefore + 0.01 && !cameraPriorReprojectionAccepts(result)) {
      log(
        `${capitalize(label)} not kept: reprojection RMS ${result.costBefore.toFixed(2)}px → ` +
          `${result.costAfter.toFixed(2)}px exceeds the survey-constraint safety bound`,
        'warn',
        'Sparse',
      )
      noteRefused(demHolding ? 'dem' : gcp ? 'gcps' : 'positions', result)
      return
    }
    // A correct bundle adjustment can only lower the cost; reject a worsening
    // result rather than commit a diverged model. The guard judges the solve by the cost
    // it minimised (baAcceptance.js solveVerdict). The crate descends a Huber-robust cost
    // but reports plain RMS, and a correct robust solve can raise plain RMS by letting
    // down-weighted outliers drift. Rejecting those kept newly registered cameras
    // unrefined and seeded the later RMS 185–902 px interim starts. So a plain-RMS rise
    // is a rejection only when the robust cost rose too, and below 0.01 px it is a
    // converged model ticking up on a no-op re-solve, not a divergence. A solve whose
    // robust cost fell is kept however little the plain RMS rose: dropping those as
    // "converged" threw away paid-for solves.
    if (!constrained && result.costBefore != null && result.costAfter != null && result.costAfter > result.costBefore) {
      const afterKs =
        refineMode !== 'none' && result.intrinsics ? kList.map((k, ci) => ({ ...k, ...result.intrinsics[ci] })) : kList
      const robust = compareRobustCost({
        before: { cams: camList, Ks: kList, points: posBefore },
        after: { cams: result.cameras, Ks: afterKs, points: result.pos },
        observations,
        loss: loss ?? 'huber',
        sigmaUnits: !!baSolver?.sigmaUnits,
      })
      const verdict = solveVerdict({ rmsBefore: result.costBefore, rmsAfter: result.costAfter, robust })
      if (verdict === 'converged') {
        log(
          `${capitalize(label)} already converged (RMS ${result.costBefore.toFixed(2)}px unchanged); ` +
            'the earlier estimate stays',
          'debug',
          'Sparse',
        )
        lastSolve = {
          mode: refineMode,
          converged: true,
          plateaued: true,
          loss: loss ?? 'huber',
          costAfter: result.costBefore ?? null,
          relImprovement: 0,
        }
        return
      }
      if (verdict === 'rejected') {
        log(
          `${capitalize(label)} not kept: RMS ${result.costBefore.toFixed(2)}px → ` +
            `${result.costAfter.toFixed(2)}px and robust cost ${robust.before.toFixed(2)} → ` +
            `${robust.after.toFixed(2)}px (${LOSS_LABEL[loss ?? 'huber']} δ ${robust.delta.toFixed(1)}px) would worsen the model; ` +
            'the earlier estimate stays',
          'warn',
          'Sparse',
        )
        return
      }
      log(
        `${capitalize(label)} accepted — plain RMS ${result.costBefore.toFixed(2)}px → ${result.costAfter.toFixed(2)}px rose, ` +
          `but the robust cost it minimises fell ${robust.before.toFixed(2)} → ${robust.after.toFixed(2)}px ` +
          `(${LOSS_LABEL[loss ?? 'huber']} δ ${robust.delta.toFixed(1)}px): outliers were down-weighted, not the fit worsened`,
        'info',
        'Sparse',
      )
    }

    // The refined intrinsics this solve proposes, per camera; null where none are
    // kept (no self-calibration, or a camera `refineOnly` excludes).
    const refined =
      refineMode !== 'none' && result.intrinsics
        ? result.intrinsics.map((rk, ci) => (!refineOnly || refineOnly(uuidList[ci]) ? rk : null))
        : null

    // Self-calibration is destructive only after this point: accepted radial terms
    // are folded into every image's keypoints. Validate the detached BA result first,
    // and reject the whole update transaction if any shared sensor is implausible.
    // Reprojection cost alone cannot catch focal/distortion overfit on thin blocks.
    if (refined) {
      const checkedGroups = new Set()
      const proposals = []
      let rejected = null
      for (let ci = 0; ci < uuidList.length; ci++) {
        if (!refined[ci]) continue
        const groupKey = selfCal.groupOf(uuidList[ci])
        if (checkedGroups.has(groupKey)) continue
        checkedGroups.add(groupKey)
        const uuid = uuidList[ci]
        const img = imageByUuid(uuid)
        const sid = img?.sensorId ?? `image:${uuid}`
        const rec = intrinsicsRecord.get(sid)
        const nominalFx = rec?.fxNominal ?? kList[ci]?.fx
        // A default-FOV focal is a guess, not a measurement: wide bounds (selfCalGuard.js).
        const focalIsGuess = !!rec?.source?.startsWith('default')
        const { width, height } = selfCal.kFrameDims(img)
        const proposed = refined[ci]
        const verdict = validateSelfCalUpdate(
          {
            before: kList[ci],
            proposed,
            nominalFx,
            width,
            height,
            focalIsGuess,
          },
          {
            maxFocalStepFrac: cfg.selfCalMaxFocalStepFrac,
            maxFocalNominalFrac: cfg.selfCalMaxFocalNominalFrac,
            maxGuessFocalStepFrac: cfg.selfCalGuessFocalStepFrac,
            maxGuessFocalNominalFrac: cfg.selfCalGuessFocalNominalFrac,
            maxPrincipalOffsetFrac: cfg.selfCalMaxPrincipalOffsetFrac,
            maxCornerShiftFrac: cfg.selfCalMaxCornerShiftFrac,
            maxDecentring: cfg.selfCalMaxDecentring,
          },
        )
        proposals.push({
          sensorId: img?.sensorId ?? null,
          fxBefore: kList[ci]?.fx ?? null,
          fxProposed: proposed?.fx ?? null,
          fxSigma: result.lensSigma?.[ci]?.fx ?? null,
          k1: proposed?.k1 ?? 0,
          k2: proposed?.k2 ?? 0,
          k3: proposed?.k3 ?? 0,
          accepted: verdict.ok,
          rejectionCode: verdict.code,
          rejectionReason: verdict.reason,
        })
        if (!verdict.ok && !rejected) rejected = verdict
      }
      // `held`: what held the solve, 'control' (GCPs or a DEM) or 'positions' (camera
      // positions alone); the focal–height check reads it (focalHeight.js).
      selfCalRecord.adjustments.push({
        label,
        mode: refineMode,
        accepted: !rejected,
        held: gcp ? 'control' : cameraPriors ? 'positions' : null,
        sensors: proposals,
      })
      if (rejected) {
        log(
          `${capitalize(label)}: the lens fit is not kept (${rejected.reason}); ` +
            'cameras, points, calibration and keypoints are unchanged',
          'warn',
          'Sparse',
        )
        return
      }
    }
    uuidList.forEach((uuid, ci) => {
      const old = cameras.get(uuid)
      // Merge refined intrinsics into K (keeps impliedFilmWidthMm / source meta)
      // so subsequent BA passes and reprojection stats use the calibrated focal. The
      // radial terms are zeroed: the fold below moves them into the keypoints.
      const rk = refined?.[ci]
      // Only the pinhole K lands on the camera; a fisheye's lens lives in the
      // self-cal state (selfCalFold.js lensOf) and Brown terms fold into the keypoints.
      const K = rk ? { ...old.K, fx: rk.fx, fy: rk.fy, cx: rk.cx, cy: rk.cy, k1: 0, k2: 0, k3: 0 } : old.K
      if (!isFixed(uuid)) cameras.set(uuid, { ...old, ...result.cameras[ci], K })
    })
    setTrackPositions(ptIds, result.pos)
    rig?.update(cameras)

    // Each self-cal group this solve refined → the index of its first camera here.
    const solvedGroups = new Map()
    if (refined) {
      uuidList.forEach((uuid, ci) => {
        const key = selfCal.groupOf(uuid)
        if (refined[ci] && !solvedGroups.has(key)) solvedGroups.set(key, ci)
      })
    }

    // Self-calibration report: one line per group (before → after focal, the refined
    // principal-point offset + radial coeffs, and the implied film width). Never
    // written back to the sensor table — the user decides whether to adopt it.
    const wantsCxcy = refineMode.includes('cxcy')
    if (solvedGroups.size) {
      for (const [key, ci] of solvedGroups) {
        const g = sensorOfCam[ci]
        const rk = refined[ci]
        const fx0 = kList[ci].fx,
          fx1 = rk.fx
        const pct = fx0 ? (100 * (fx1 - fx0)) / fx0 : 0
        let implied = ''
        const w0 = kList[ci].impliedFilmWidthMm
        if (w0 != null && fx1) implied = `, implied film width ${w0.toFixed(0)}mm → ${((w0 * fx0) / fx1).toFixed(0)}mm`
        const cxcy = wantsCxcy
          ? `, cx ${kList[ci].cx.toFixed(1)}→${rk.cx.toFixed(1)}, cy ${kList[ci].cy.toFixed(1)}→${rk.cy.toFixed(1)}`
          : ''
        // The group's whole solved lens: Brown k1–k3, p1, p2 and the frame's b1, b2 (the
        // non-zero ones), or a fisheye's Kannala–Brandt terms, before → after.
        const kterms = rk.fisheye
          ? ['k1', 'k2', 'k3', 'k4']
              .slice(0, rk.fisheyeTerms || 4)
              .map((k) => `${k} ${(kList[ci][k] ?? 0).toFixed(5)}→${(rk[k] ?? 0).toFixed(5)}`)
          : ['k1', 'k2', 'k3', 'p1', 'p2', 'b1', 'b2']
              .filter((k) => rk[k])
              .map((k) => `${k} ${rk[k].toFixed(k[0] === 'b' ? 2 : 5)}${k[0] === 'b' ? ' px' : ''}`)
        const kdist = kterms.length ? `, ${rk.fisheye ? 'fisheye ' : ''}${kterms.join(', ')}` : ''
        // A sensorless camera is a group of its own: one line each, so debug-level
        // (a sensorless set would otherwise print a line per image per pass).
        const who = g >= 0 ? `sensor group ${g}` : `camera ${imageByUuid(uuidList[ci])?.name ?? key} (no sensor)`
        const sigma = result.lensSigma?.[ci]?.fx
        const pm = sigma > 0 ? ` ± ${sigma.toFixed(1)}` : ''
        log(
          `${capitalize(label)} self-calibration — ${who}: ` +
            `fx ${fx0.toFixed(1)} → ${fx1.toFixed(1)}${pm} (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)${cxcy}${kdist}${implied}`,
          g >= 0 ? 'info' : 'debug',
          'Sparse',
        )
        if (g >= 0) {
          // The last solve of the focal is the run's σ (finaliseIntrinsics keeps the row);
          // one that moved it without a σ leaves none rather than an earlier solve's.
          const rec = intrinsicsRecord.get(imageByUuid(uuidList[ci])?.sensorId ?? `image:${uuidList[ci]}`)
          if (rec) {
            rec.fxSigma = sigma > 0 ? sigma : null
            // Every solved term's σ, { fx, cx, cy, k1, … } (px for fx, cx, cy; a held
            // term has none): Export ▸ Calibration writes them beside the lens.
            rec.lensSigma = sigma > 0 ? solvedLensSigma(result.lensSigma[ci]) : null
            // The correlations of the solved lens terms, [[a, b, r], …] (bundle.rs ▸ lens σ).
            const corr = result.lensSigma?.[ci]?.correlations
            rec.lensCorrelations = sigma > 0 && corr?.length ? corr : null
          }
          if (sigma > 0) log(`${capitalize(label)}: ${focalSigmaNote(fx1, sigma)}`, 'info', 'Sparse')
        }
      }
    }

    // Propagate the refined calibration to every image of each solved group and fold
    // the radial terms into the keypoints (selfCalFold.js ▸ fold).
    if (solvedGroups.size) selfCal.fold({ label, refineMode, solvedGroups, refined, kList, camIdxOf })

    if (result.costBefore != null && result.costAfter != null) {
      log(
        `${capitalize(label)} RMS ${result.costBefore.toFixed(2)}px → ${result.costAfter.toFixed(2)}px ` +
          `(${result.costAfter <= result.costBefore ? '−' : '+'}${Math.abs(result.costBefore - result.costAfter).toFixed(2)}px)`,
        'info',
        'Sparse',
      )
    }
    const trace = result.costTrace ?? []
    if (trace.length >= 2) {
      const fmtTrace =
        trace.length <= 8
          ? trace.map((c) => c.toFixed(1))
          : [...trace.slice(0, 3), '…', ...trace.slice(-3)].map((c) => (typeof c === 'number' ? c.toFixed(1) : c))
      const last = trace[trace.length - 1],
        prev = trace[trace.length - 2]
      const lastDrop = prev > 0 ? (prev - last) / prev : 0
      const verdict =
        lastDrop > 0.02
          ? `still descending (${(lastDrop * 100).toFixed(1)}% on last iter — raising baIterations may help)`
          : // Saying "converged" at the cap hid that every BA ran all its iterations
            // (St Nazaire: 30 × ~4 s each after the first had already converged).
            trace.length >= iters
            ? `plateaued, but ran all ${trace.length} iterations (no stopping rule fired)`
            : `converged in ${trace.length} iter`
      log(`${capitalize(label)} convergence (RMS px) — ${fmtTrace.join(' → ')}; ${verdict}`, 'debug', 'Sparse')
    }
    log(`${capitalize(label)} reprojection — ${fmtStats(modelReprojStats())}`, 'info', 'Sparse')
    // Converged: LM stopped on its own rule before the iteration cap.
    // Plateaued: stopped early OR hit the cap with < 0.5% RMS drop on the last 2
    // iterations and no cost increase — safe for skipping an unchanged re-solve.
    const relImprovement =
      result.costBefore > 0 && result.costAfter != null
        ? (result.costBefore - result.costAfter) / result.costBefore
        : null
    const stoppedEarly = trace.length > 0 && trace.length < iters
    const plateaued =
      stoppedEarly ||
      (result.costAfter != null &&
        result.costBefore != null &&
        result.costAfter <= result.costBefore &&
        trace.length >= 3 &&
        trace[trace.length - 2] > 0 &&
        trace[trace.length - 3] > 0 &&
        (trace[trace.length - 2] - trace[trace.length - 1]) / trace[trace.length - 2] < 0.005 &&
        (trace[trace.length - 3] - trace[trace.length - 2]) / trace[trace.length - 3] < 0.005)
    lastSolve = {
      mode: refineMode,
      converged: stoppedEarly,
      plateaued,
      loss: loss ?? 'huber',
      costAfter: result.costAfter ?? null,
      relImprovement,
    }
    // With the precision: the cameras and the tie points it is indexed by.
    return precision ? { ...result, solveUuids: uuidList, solveTies: ptIds.length } : result
  }

  // ── Atmospheric refraction (refraction.js) ─────────────────────────────────────
  // Once the model sits in the survey frame (`fit`, model → survey), each photo's
  // height above the ground it sees and its vertical are known: its refraction warp is
  // computed and removed from its view with the lens (selfCalFold.js setRefraction).
  // Called at the start of every survey-held round, so the warps follow the poses; a
  // photo whose warp hardly moved keeps its view. Returns whether any view moved (marks
  // included: a caller holding triangulated GCPs builds them again).
  let refractionLogged = false
  function updateRefraction(fit) {
    if (!refractionFrame || !fit || !(cfg.refractionMinShiftPx >= 0)) return false
    // The datum height of the tie points each camera sees, its median their ground. A
    // sample: a few thousand points per camera say as much as all of them.
    const perCam = new Map()
    for (const u of cameras.keys()) perCam.set(u, [])
    const { scale, R: F, t: T } = fit
    const Rearth = refractionFrame.earthRadius
    const live = tracks.liveIds()
    const step = Math.max(1, Math.floor(live.length / 200000))
    for (let i = 0; i < live.length; i += step) {
      const p = live[i]
      const x = tracks.x(p),
        y = tracks.y(p),
        z = tracks.z(p)
      const sx = scale * (F[0][0] * x + F[0][1] * y + F[0][2] * z) + T[0]
      const sy = scale * (F[1][0] * x + F[1][1] * y + F[1][2] * z) + T[1]
      const sz = scale * (F[2][0] * x + F[2][1] * y + F[2][2] * z) + T[2]
      const h = sz + (sx * sx + sy * sy) / (2 * Rearth)
      if (!Number.isFinite(h)) continue
      tracks.forEachView(p, (vi) => {
        const list = perCam.get(ids.uuid(vi))
        if (list && list.length < 4000) list.push(h)
      })
    }
    const groundHeights = new Map()
    for (const [u, list] of perCam) {
      if (list.length < 10) continue
      list.sort((a, b) => a - b)
      groundHeights.set(u, list[list.length >> 1])
    }
    const warps = refractionWarps({
      cameras,
      fit,
      groundHeights,
      earthRadius: Rearth,
      metresPerUnit: refractionFrame.metresPerUnit ?? 1,
      frameDims: (u) => selfCal.kFrameDims(imageByUuid(u)),
      minShiftPx: cfg.refractionMinShiftPx,
    })
    const moved = selfCal.setRefraction(warps)
    if (!moved.images) return false
    const ws = [...warps.values()]
    const range = (f) => {
      const v = ws.map(f).sort((a, b) => a - b)
      return [v[0], v[v.length - 1]]
    }
    const en = (v, d = 0) => v.toLocaleString('en', { maximumFractionDigits: d, minimumFractionDigits: d })
    const [hLo, hHi] = range((w) => w.cameraM - w.groundM)
    const [kLo, kHi] = range((w) => w.k * 1e6)
    const [, sHi] = range((w) => w.shiftPx)
    log(
      `Atmospheric refraction ${refractionLogged ? 'updated' : 'removed'} on ${pluralize(ws.length, 'photo')} ` +
        `${en(hLo)}–${en(hHi)} m above the ground they see (refraction coefficient ${en(kLo, 1)}–${en(kHi, 1)} µrad): ` +
        `up to ${en(sHi, 2)} px at the frame edge, keypoints moved ${en(moved.shift, 2)} px on average` +
        (ws.length < cameras.size
          ? `; ${pluralize(cameras.size - ws.length, 'photo')} below ${cfg.refractionMinShiftPx} px left as they are`
          : ''),
      refractionLogged ? 'debug' : 'info',
      'Sparse',
    )
    if (!refractionLogged)
      for (const [u, w] of warps)
        log(
          `${imageByUuid(u)?.name ?? u}: refraction ${en(w.k * 1e6, 1)} µrad, camera ${en(w.cameraM)} m over ground ` +
            `at ${en(w.groundM)} m, up to ${en(w.shiftPx, 2)} px`,
          'debug',
          'Sparse',
        )
    refractionLogged = true
    return true
  }

  async function runCameraPriorBundleAdjust() {
    if (!(
      cameraPriors.length >= cfg.cameraPriorBaMinCameras &&
      cameras.size >= cfg.cameraPriorBaMinCameras &&
      tracks.liveCount() >= 10 &&
      baIterations > 0
    ))
      return
    for (let round = 0; round < cfg.cameraPriorBaRounds; round++) {
      const lastRound = round === cfg.cameraPriorBaRounds - 1
      const uuidList = [...cameras.keys()]
      const constrained = buildCameraPriorConstraints(uuidList)
      if (!constrained) {
        log(
          `Camera-prior bundle adjustment skipped — fewer than ${cfg.cameraPriorBaMinCameras} ` +
            'registered, non-collinear 3D camera positions',
          'debug',
          'Sparse',
        )
        return
      }
      // Camera priors read no image positions: nothing to build again when views move.
      updateRefraction(constrained.fit)
      prepareRollingShutter()
      const camList = uuidList.map((u) => cameras.get(u))
      const camIdxOf = new Map(uuidList.map((u, i) => [u, i]))
      log(
        `Camera-prior bundle adjustment (round ${round + 1}/${cfg.cameraPriorBaRounds}) — ` +
          `${pluralize(constrained.priors.length, 'camera')}, seed RMS ${constrained.fit.rms.toPrecision(3)} project units`,
        'info',
        'Sparse',
      )
      // Experiment (cameraPriorRefineIntrinsics): let the GNSS-constrained solve re-estimate
      // focal / principal point / distortion. With fixed K a self-calibration that is
      // slightly wrong (the nadir focal–height correlation that domes a block) cannot be
      // corrected by the priors: the quarry stalled at 0.43 m centre residual against
      // ±3 cm RTK. Routed through runBundleAdjust so the distortion fold, the composed
      // self-cal record and the self-cal validation all apply exactly as elsewhere.
      // 'auto' takes the mode of the last post-filter pass (refinePipeline.js records it).
      if (cfg.cameraPriorRefineIntrinsics && cfg.cameraPriorRefineIntrinsics !== 'none') {
        const mode =
          cfg.cameraPriorRefineIntrinsics === 'auto'
            ? (selfCalRecord.passes.at(-1)?.mode ?? refineIntrinsics)
            : cfg.cameraPriorRefineIntrinsics
        const r = await runBundleAdjust(
          `camera-prior bundle adjustment (round ${round + 1}, calibration '${mode}')`,
          baIterations,
          mode,
          {
            cameraPriors: constrained.priors,
            warm: true,
            lensSigma: true,
            precision: lastRound ? precisionAsk(constrained.fit) : null,
          },
        )
        if (!r) return
        notePrecision('positions', r, { uuidList: r.solveUuids ?? uuidList, fit: constrained.fit, nTies: r.solveTies })
        log(
          `Camera-prior bundle adjustment centre residual → ` +
            `${(r.cameraPriorRmsAfter * constrained.fit.scale).toPrecision(3)} project units`,
          'info',
          'Sparse',
        )
        continue
      }
      const ptIds = coarseByPositions ? heldIds() : tracks.liveIds()
      const lf = lensFrame(
        uuidList,
        camList.map((c) => c.K),
        tieObservations(ptIds, camIdxOfImg(camIdxOf)),
      )
      const result = await bundleAdjust(camList, lf.kList, trackPositions(tracks, ptIds), lf.observations, {
        maxIters: baIterations,
        refineIntrinsics: 'none',
        fullLens: lf.fullLens,
        flatPoints: true,
        sensorOfCam: uuidList.map((u) => sensorIntByUuid.get(u) ?? -1),
        cameraPriors: constrained.priors,
        ...(rig ? { rig: rig.attach(uuidList) } : {}),
        solver: baSolver,
        ...(lastRound ? { precision: true, precisionUp: precisionAsk(constrained.fit)?.up } : {}),
      })
      noteBaSolver(`camera-prior bundle adjustment (round ${round + 1})`, result)
      noteControl('camera-prior bundle adjustment', result, uuidList)
      if (!result) return
      if (!cameraPriorReprojectionAccepts(result)) {
        log(
          `Camera-prior bundle adjustment not kept: reprojection RMS ` +
            `${result.costBefore.toFixed(2)}px → ${result.costAfter.toFixed(2)}px exceeds the safety bound`,
          'warn',
          'Sparse',
        )
        noteRefused('positions', result)
        return
      }
      uuidList.forEach((uuid, ci) => cameras.set(uuid, { ...cameras.get(uuid), ...result.cameras[ci] }))
      setTrackPositions(ptIds, result.pos)
      notePrecision('positions', result, { uuidList, fit: constrained.fit, nTies: ptIds.length })
      log(
        `Camera-prior bundle adjustment RMS ${result.costBefore.toFixed(2)}px → ` +
          `${result.costAfter.toFixed(2)}px; centre residual → ` +
          `${(result.cameraPriorRmsAfter * constrained.fit.scale).toPrecision(3)} project units`,
        'info',
        'Sparse',
      )
    }
  }

  // GCP-in-BA (F2, deferred half): once the pipeline has settled, pull the
  // triangulated position of each GCP toward its surveyed position via
  // bundle.rs's anchor residual — GCPs constrain the reconstruction directly
  // rather than only fitting a post-hoc similarity. `gcps[].observations` are
  // pre-resolved to `{ uuid, px, py, accuracyX, accuracyY }` (the store maps imageId → uuid before
  // crossing into the worker).
  //
  // Runs (triangulate → fit → anchored BA) twice — hard-coded, not a user
  // setting — as cheap insurance against a poor seed similarity on the first
  // pass; the *actual* georeference used for products is a fresh post-hoc fit
  // (useReconstructionStore.georeference()) run on demand against whatever
  // cameras this leaves in the sparse cloud, so this step only needs to be
  // "good enough to help the poses converge", not final.
  async function runGcpAnchoredBundleAdjust() {
    const qualifying = qualifyingGcps(gcps, cameras)
    const singles = singleMarkGcps(gcps, cameras)
    if (qualifying.length < 3) {
      if (gcps.length) {
        log(`GCP anchoring skipped (${qualifying.length}/3 GCPs ` + `with ≥2 registered views)`, 'debug', 'Sparse')
      }
      return
    }

    // The last solve that held the camera heights with the GCPs, checked after both rounds.
    let heldHeights = null
    for (let round = 0; round < 2; round++) {
      const lastRound = round === 1
      const uuidList = [...cameras.keys()]
      prepareRollingShutter()
      const camList = uuidList.map((u) => cameras.get(u))
      const kList = camList.map((c) => c.K)
      const sensorOfCam = uuidList.map((u) => sensorIntByUuid.get(u) ?? -1)
      const camIdxOf = new Map(uuidList.map((u, i) => [u, i]))
      const ptIds = heldIds()
      let setup = await buildGcpAnchors({ cameras, qualifying, camIdxOf, firstPointIndex: ptIds.length, singles })
      if (setup.error) {
        log(`GCP anchoring stopped (${setup.error})`, 'warn', 'Sparse')
        break
      }
      // The GCP marks moved with the views: triangulate them again.
      if (updateRefraction(setup.fit)) {
        const again = await buildGcpAnchors({ cameras, qualifying, camIdxOf, firstPointIndex: ptIds.length, singles })
        if (!again.error) setup = again
      }
      const { fit, frame, anchorPts, anchors } = setup
      // GCPs define the one project↔SfM similarity for all survey constraints
      // in this joint pass, keeping point and camera targets in the same gauge. The
      // camera heights join only in the GCPs' vertical datum (priorHeightRule).
      const constrainedCameras = buildCameraPriorConstraints(uuidList, { fit, frame, control: setup.control })
      noteHeldHeights(constrainedCameras?.heights)

      log(
        `GCP-anchored bundle adjustment (round ${round + 1}/2) — ` +
          `${pluralize(anchors.length, 'GCP')}` +
          `${setup.singleCount ? ` (${setup.singleCount.toLocaleString('en')} marked in one photo)` : ''}, ` +
          `seed scale ${fit.scale.toPrecision(4)}, ` +
          `seed RMS ${fit.rms.toPrecision(3)}`,
        'info',
        'Sparse',
      )

      // With enough control, let the anchored solve re-estimate the intrinsics, as
      // Metashape's GCP optimisation does. Fixed K cannot undo a focal error: over a
      // nadir block f and flying height trade off, so the free network's relief scales
      // with it and only control at different heights pins it down. Casa Grande 1978
      // (certificate 152.9 mm, self-cal 5687 px, Metashape with GCPs ≈ 133 mm): fixed K
      // left checkpoints at 8.6 m vertical RMS. Routed through runBundleAdjust, so the
      // self-cal validation, the distortion fold (GCP marks move with it) and the
      // composed self-cal record apply exactly as in every other pass.
      const gcpMode =
        cfg.gcpRefineIntrinsics === 'auto'
          ? (selfCalRecord.passes.at(-1)?.mode ?? refineIntrinsics)
          : (cfg.gcpRefineIntrinsics ?? 'none')
      // Triangulated GCPs only: one seen in a single photo pins its ray, not the relief
      // that separates the focal length from the flying height.
      const triangulated = anchors.length - (setup.singleCount ?? 0)
      if (gcpMode && gcpMode !== 'none' && triangulated >= (cfg.gcpRefineIntrinsicsMinGcps ?? 4)) {
        const r = await runBundleAdjust(
          `GCP-anchored bundle adjustment (round ${round + 1}, calibration '${gcpMode}')`,
          baIterations,
          gcpMode,
          {
            cameraPriors: constrainedCameras?.priors ?? null,
            gcp: setup,
            lensSigma: true,
            precision: lastRound ? precisionAsk(fit) : null,
          },
        )
        if (!r) break
        notePrecision('gcps', r, { uuidList: r.solveUuids ?? uuidList, fit, nTies: r.solveTies, anchors })
        controlHeld = true
        heldHeights = constrainedCameras?.heights?.held ? { uuidList, frame } : null
        log(
          `GCP-anchored bundle adjustment anchor residual → ${(r.anchorRmsAfter * fit.scale).toPrecision(3)} project units`,
          'info',
          'Sparse',
        )
        continue
      }

      const lf = lensFrame(
        uuidList,
        kList,
        appendObservations(tieObservations(ptIds, camIdxOfImg(camIdxOf)), setup.observations),
      )

      const result = await bundleAdjust(camList, lf.kList, trackPositions(tracks, ptIds, anchorPts), lf.observations, {
        maxIters: baIterations,
        refineIntrinsics: 'none',
        fullLens: lf.fullLens,
        sensorOfCam,
        gcpAnchors: anchors,
        flatPoints: true,
        cameraPriors: constrainedCameras?.priors ?? [],
        ...(rig ? { rig: rig.attach(uuidList) } : {}),
        solver: baSolver,
        ...(lastRound ? { precision: true, precisionUp: precisionAsk(fit)?.up } : {}),
      })
      noteBaSolver(`GCP-anchored bundle adjustment (round ${round + 1})`, result)
      noteControl('GCP-anchored bundle adjustment', result, uuidList)
      if (!result) {
        log('GCP-anchored bundle adjustment returned no result (skipped)', 'warn', 'Sparse')
        break
      }
      // Like a camera-prior solve, an anchored solve is SUPPOSED to trade some image
      // residual for geometry: pulling a domed or bent free network onto its control
      // costs reprojection by construction. So it is judged by the same bounded-increase
      // rule, not "cost must fall". The old 0.01 px gate rejected Casa Grande's 1978
      // block at 1.69 → 1.71 px and left its checkpoints at 10.6 m vertical RMS.
      if (result.costAfter > result.costBefore + 0.01 && !cameraPriorReprojectionAccepts(result)) {
        log(
          `GCP-anchored bundle adjustment not kept: reprojection RMS ` +
            `${result.costBefore.toFixed(2)}px → ${result.costAfter.toFixed(2)}px exceeds the survey-constraint safety bound`,
          'warn',
          'Sparse',
        )
        noteRefused('gcps', result)
        break
      }
      uuidList.forEach((uuid, ci) => {
        cameras.set(uuid, { ...cameras.get(uuid), ...result.cameras[ci] })
      })
      // Only the original (non-anchor) points are kept — the synthetic anchor
      // points were scratch space for this BA pass, not real SIFT tracks.
      setTrackPositions(ptIds, result.pos)
      notePrecision('gcps', result, { uuidList, fit, nTies: ptIds.length, anchors })
      controlHeld = true
      heldHeights = constrainedCameras?.heights?.held ? { uuidList, frame } : null
      log(
        `GCP-anchored bundle adjustment RMS ${result.costBefore.toFixed(2)}px → ` +
          `${result.costAfter.toFixed(2)}px, anchor residual → ${(result.anchorRmsAfter * fit.scale).toPrecision(3)} project units` +
          (constrainedCameras
            ? `, camera-centre residual → ` + `${(result.cameraPriorRmsAfter * fit.scale).toPrecision(3)} project units`
            : ''),
        'info',
        'Sparse',
      )
    }
    if (heldHeights) noteHeightResidual(heldHeights.uuidList, heldHeights.frame)
  }

  // F13 — Georeference ▸ Hold to a reference DEM: the settled model solved again with
  // its tie points over stable ground held to a reference DEM along the vertical
  // (demAnchors.js), so a block held only by drone GPS or a few GCPs cannot bend. The
  // frame comes from the GCPs (three or more triangulated) or else the camera
  // positions, and is held inside the solve by them; the anchors are rebuilt each
  // round, as a point that moves sideways meets the DEM elsewhere. The intrinsics are
  // re-estimated as in the GCP pass: the bend is the focal and radial distortion
  // trading against the block's curvature, which fixed intrinsics cannot undo.
  //   demHold = { grid (demHoldGrid.js, survey frame), sigma (survey units), reference }
  // → a record for the run summary ({ reference, sigma, rounds, after, frame: 'gcps' |
  //   'cameras', sim: the SfM → survey-frame similarity when the cameras placed it,
  //   shift: the height it was moved by between the cameras and the DEM }),
  //   or null when it did not run.
  async function runDemAnchoredBundleAdjust() {
    if (!demHold?.grid || fixedCameras?.size) return null
    demHolding = true
    try {
      return await demAnchoredRounds()
    } finally {
      demHolding = false
    }
  }
  async function demAnchoredRounds() {
    const sample = demHoldSampler(demHold.grid)
    const sigma = demHold.sigma
    // Both heights in one known datum (sparseRun.js demHoldInput): the DEM also sets the
    // model's height. Otherwise it holds the shape only, the median difference taken out
    // as an unknown datum shift, and the GCPs or camera positions place the model.
    const absolute = demHold.absolute !== false
    const rounds = cfg.demHoldRounds ?? 2
    const record = { reference: demHold.reference ?? null, sigma, rounds: [], after: null, frame: null }
    // The frame of this model now: GCPs when three or more triangulate, else the
    // camera positions. null when there is neither.
    const frameNow = async (uuidList, ptCount) => {
      const camIdxOf = new Map(uuidList.map((u, i) => [u, i]))
      const qualifying = qualifyingGcps(gcps, cameras)
      let gcpSetup = null
      if (qualifying.length >= 3) {
        const setup = await buildGcpAnchors({
          cameras,
          qualifying,
          camIdxOf,
          firstPointIndex: ptCount,
          singles: singleMarkGcps(gcps, cameras),
        })
        if (!setup.error) gcpSetup = setup
      }
      const priorSet = buildCameraPriorConstraints(
        uuidList,
        gcpSetup ? { fit: gcpSetup.fit, frame: gcpSetup.frame, control: gcpSetup.control } : null,
      )
      if (gcpSetup) return { gcpSetup, priorSet, frame: gcpSetup.frame, fit: gcpSetup.fit, source: 'gcps' }
      if (priorSet) {
        return {
          gcpSetup: null,
          priorSet,
          frame: frameFromSimilarity(priorSet.fit, 'camera-prior'),
          fit: priorSet.fit,
          source: 'cameras',
        }
      }
      return null
    }
    const anchorsNow = (ptIds, frame) =>
      demAnchors({
        points: {
          pos: trackPositions(tracks, ptIds),
          vcount: Uint32Array.from(ptIds, (p) => tracks.viewCount(p)),
        },
        frame,
        sample,
        sigma,
        maxAnchors: cfg.demHoldMaxAnchors ?? 4000,
        relative: !absolute,
      })
    const fmt = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`
    // Each round fits the frame to the cameras again (an outer iteration: a focal far
    // off at the start, as a default FOV guess, is pulled in over the rounds rather than
    // traded for the camera heights), then solves with the anchors in it. The model is
    // placed in the LAST round's frame (record.sim → the cloud's heldFrame), not in a
    // fresh fit after it: that solve weighed the camera positions against the DEM, and
    // a refit to the cameras alone would lift a block held onto the DEM back onto loose
    // GPS heights. GCPs held in the solve are accurate enough to refit to, as the
    // georeference does after it.
    let last = null
    for (let round = 0; round < rounds; round++) {
      if (!(cameras.size >= 2 && tracks.liveCount() >= 10 && baIterations > 0)) return null
      const uuidList = [...cameras.keys()]
      const ptIds = heldIds()
      let held = await frameNow(uuidList, ptIds.length)
      // GCP marks moved with the views: place the model again.
      if (held && updateRefraction(held.fit)) held = (await frameNow(uuidList, ptIds.length)) ?? held
      if (!held) {
        log(
          'Hold to a reference DEM skipped — the model needs three or more GCPs or camera positions to place it on the DEM',
          'warn',
          'Sparse',
        )
        return null
      }
      record.frame = held.source
      const { anchors, stats } = anchorsNow(ptIds, held.frame)
      if (anchors.length < (cfg.demHoldMinAnchors ?? 20)) {
        log(
          `Hold to a reference DEM skipped — ${pluralize(stats.candidates, 'tie point')} over stable ground on the ` +
            `reference, ${stats.used} usable; it needs at least ${cfg.demHoldMinAnchors ?? 20}`,
          'warn',
          'Sparse',
        )
        return round ? record : null
      }
      record.rounds.push({ ...stats })
      last = held
      // The SfM → survey-frame similarity this round holds the model in (plain data for
      // the store); the last round's stays.
      if (absolute && held.source === 'cameras')
        record.sim = { scale: held.fit.scale, R: held.fit.R.map((row) => [...row]), t: [...held.fit.t] }
      else delete record.sim
      log(
        `Hold to a reference DEM (round ${round + 1}/${rounds}) — ${pluralize(anchors.length, 'tie point')} held ` +
          `(σ ${stats.sigma.toPrecision(3)}${stats.sigma > sigma ? `: the DEM disagrees with the photos by ${stats.scatter.toPrecision(3)} about a smooth surface, more than the ${sigma.toPrecision(3)} given` : ''}), ` +
          `${stats.rejected} left out as too far from the DEM; height against the ` +
          `DEM ${fmt(stats.median)} median, NMAD ${stats.nmad.toFixed(2)}, in the ${held.source === 'gcps' ? 'GCPs' : 'camera positions'}' frame`,
        'info',
        'Sparse',
      )
      const gcpSetup = held.gcpSetup
      const gcp = {
        anchorPts: gcpSetup?.anchorPts ?? [],
        observations: gcpSetup?.observations ?? [],
        anchors: [...anchors, ...(gcpSetup?.anchors ?? [])],
        demCount: anchors.length,
      }
      const mode =
        cfg.gcpRefineIntrinsics === 'auto'
          ? (selfCalRecord.passes.at(-1)?.mode ?? refineIntrinsics)
          : (cfg.gcpRefineIntrinsics ?? 'none')
      const r = await runBundleAdjust(
        `DEM-held bundle adjustment (round ${round + 1}, calibration '${mode}')`,
        baIterations,
        mode,
        {
          cameraPriors: held.priorSet?.priors ?? null,
          gcp,
          lensSigma: true,
          precision: round === rounds - 1 ? precisionAsk(held.fit) : null,
        },
      )
      if (!r) return record.rounds.length > 1 ? record : null
      notePrecision('dem', r, {
        uuidList: r.solveUuids ?? uuidList,
        fit: held.fit,
        nTies: r.solveTies,
        anchors: gcp.anchors,
        demCount: gcp.demCount,
      })
    }
    // Where the tie points sit against the DEM now, in the frame they were held in.
    const uuidList = [...cameras.keys()]
    const ptIds = heldIds()
    const held = last?.source === 'cameras' ? last : await frameNow(uuidList, ptIds.length)
    if (held) {
      record.after = anchorsNow(ptIds, held.frame).stats
      // The block's height between the two kinds of control, in closed form. A shift of
      // the whole block up or down changes no image residual, so only the camera
      // positions and the held tie points weigh it, and at a DEM's σ of metres they are a
      // ten-thousandth of the solve's cost: the iterative solve does not settle that
      // direction. Its least-squares value moves the frame the model is placed in:
      // d = (W_dem·m + Σ wᵢ·cᵢ) / (W_dem + Σ wᵢ), m the median height above the DEM, cᵢ
      // each camera's height above its position, W and w the inverse vertical variances.
      if (record.sim && Number.isFinite(record.after.median)) {
        const s2 = held.fit.scale * held.fit.scale
        let wCams = 0,
          wc = 0
        for (const p of held.priorSet?.priors ?? []) {
          const cam = cameras.get(uuidList[p.camIdx])
          const w = (p.weights?.[2] ?? 0) / s2
          if (!cam || !(w > 0)) continue
          const c = held.frame.fromSfm(cameraCenter(cam))[2] - held.frame.fromSfm(p.target)[2]
          if (!Number.isFinite(c)) continue
          wCams += w
          wc += w * c
        }
        const wDem = record.after.used / (record.after.sigma * record.after.sigma)
        const d = (wDem * record.after.median + wc) / (wDem + wCams)
        record.sim.t[2] -= d
        record.after = { ...record.after, median: record.after.median - d }
        record.shift = d
        log(
          `Hold to a reference DEM: the block placed ${fmt(-d)} in height, between the camera positions ` +
            `(${pluralize(held.priorSet?.priors?.length ?? 0, 'camera')}, now ${fmt(wCams ? wc / wCams - d : 0)} ` +
            `from them) and the DEM by their weights`,
          'info',
          'Sparse',
        )
      }
      if (!absolute)
        log(
          'Hold to a reference DEM held the shape only: the heights of the ' +
            `${held.source === 'gcps' ? 'GCPs' : 'camera positions'} and of the DEM are not in one known datum, so ` +
            'the offset between them was left out. Declare both datums to let the DEM set the height too.',
          'info',
          'Sparse',
        )
      const before = record.rounds[0]
      log(
        `Hold to a reference DEM: height against the DEM NMAD ${before.nmad.toFixed(2)} → ` +
          `${record.after.nmad.toFixed(2)}, median ${fmt(before.median)} → ${fmt(record.after.median)} ` +
          `(${pluralize(record.after.used, 'tie point')})`,
        'info',
        'Sparse',
      )
    }
    return record
  }

  // After the held solves: the coarse points they left out, triangulated on the final
  // cameras and put through the track filter's gates (only they), so the sparse cloud and
  // every later stage see them. Returns { points, moved, obsRemoved, ptsRemoved } or null
  // when no held solve left any out. The caller compacts the track store.
  function restoreCoarsePoints() {
    if (!coarseOut?.size) return null
    const out = Int32Array.from(coarseOut)
    const moved = retriangulatePoints(tracks, out, { cameras, ids, keypointsAt })
    const { obsRemoved, ptsRemoved } = filterTracks({
      tracks,
      ids,
      cameras,
      keypointsAt,
      maxReprojPx: cfg.filterMaxReprojPx,
      minTriAngleDeg: cfg.filterMinTriAngleDeg,
      only: coarseOut,
    })
    const record = { points: out.length, moved, obsRemoved, ptsRemoved }
    const en = (v) => v.toLocaleString('en')
    log(
      `Survey-held bundle adjustment: ${en(out.length)} coarse tie points triangulated again on the final ` +
        `cameras; the track filter (≤${cfg.filterMaxReprojPx.toFixed(1)} px, ≥${cfg.filterMinTriAngleDeg}° parallax) ` +
        `removed ${en(obsRemoved)} of their observations and ${en(ptsRemoved)} of them`,
      'info',
      'Sparse',
    )
    coarseOut = null
    return record
  }

  return {
    runBundleAdjust,
    runLocalBundleAdjust,
    restoreCoarsePoints,
    runCameraPriorBundleAdjust,
    runGcpAnchoredBundleAdjust,
    runDemAnchoredBundleAdjust,
    // { mode, converged } of the last runBundleAdjust, or null (none, rejected, skipped).
    lastSolve: () => lastSolve,
    // A GCP-anchored solve was kept (the DEM hold returns its own record).
    controlHeld: () => controlHeld,
    // Survey-held solves the safety bound refused (see refusedSolves above).
    refusedSolves: () => refusedSolves.slice(),
    solverTotals: baSolverTotals,
    // The readout trial's verdict: 'kept', 'dropped', or null (not run).
    readoutVerdict: () => readoutVerdict,
    // The a posteriori precision of the last kept survey-held solve, or null (notePrecision).
    lastPrecision: () => lastPrecision,
    // Leave these camera positions out of every later solve held to positions.
    excludePositions: (uuids) => uuids.forEach((u) => excludedPositions.add(u)),
  }
}

// The line for the control a solve weighed less (reconstruction.js controlOutliers):
// `dw` = { delta: { gcps, dem, positions }, anchors: [anchor index], priors: [camera
// index] }, one threshold per kind; the first `demCount` anchors are tie points held to a
// reference DEM, the rest GCPs. Held tie points alone are the robust loss doing its work
// (ground that changed since the DEM, vegetation, a DEM error), not a value the user
// typed: a record at info. A camera position or a GCP is the usual sign of a wrong value:
// a warning, unless the control check tests them after the solve (`checked`) and warns
// itself. → { line, level }
export function controlNote(label, dw, demCount, nameOfCam, { checked = false } = {}) {
  const names = dw.priors.map(nameOfCam)
  const demHeld = dw.anchors.filter((i) => i < demCount).length
  const gcps = dw.anchors.length - demHeld
  const parts = [
    names.length && {
      text: `${pluralize(names.length, 'camera position')} (${names.slice(0, 6).join(', ')}${names.length > 6 ? ', …' : ''})`,
      delta: dw.delta.positions,
    },
    gcps && { text: pluralize(gcps, 'GCP'), delta: dw.delta.gcps },
    demHeld && {
      text: pluralize(demHeld, 'tie point held to the DEM', 'tie points held to the DEM'),
      delta: dw.delta.dem,
    },
  ].filter(Boolean)
  const what = parts.map((x) => x.text).join(' and ')
  const past =
    parts.length === 1
      ? `their residual is past ${parts[0].delta.toFixed(1)} σ, far beyond the others'`
      : `their residuals are past ${parts.map((x) => `${x.delta.toFixed(1)} σ`).join(' and ')}, far beyond the others of their kind`
  const demOnly = !names.length && !gcps
  const line =
    `${capitalize(label)}: ${what} weighed less: ${past}. ` +
    (demOnly
      ? 'The ground there may differ from the reference DEM (changed since, vegetation, a DEM error)'
      : checked
        ? 'The control check after the solve tests them'
        : 'Check them for a wrong value (Quality Report ▸ GCP and pose tables)')
  return { line, level: demOnly || checked ? 'info' : 'warn' }
}
