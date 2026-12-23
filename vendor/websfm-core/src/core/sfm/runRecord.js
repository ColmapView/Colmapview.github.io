// The run record of one single-model run: what it was asked to do and what it measured.
// Up front — the requested knobs (captured before anything mutates `cfg`), the
// detect-px → native-px gate resolution and the 'auto' self-calibration resolution
// (both of which DO mutate `cfg`, in that order), and the match-graph health line.
// At the end — the per-camera residual table, the totals lines, the unregistered
// components, the final intrinsics and the persisted `summary`. Each function is a
// function of its arguments (plus `log`); none holds state between calls.

import { SELF_CAL_BASE_TERMS } from './selfCalSchedule.js'
import { projectPoint } from './geometry.js'
import { hasKp, kpX, kpY } from './keypointSet.js'
import { graphHealth } from '../eval/matchGraph.js'
import { buildScaleContext, describeScaleContext, resolveScaledPx } from '../scaleContext.js'
import { numStats } from './modelStats.js'
import { pluralize } from '../textFormat.js'

// ── Run record (baseline bookkeeping) ────────────────────────────────────────
// Everything below feeds `summary` so the Debug ▸ Project Summary digest can state
// WHAT was run, not just how it scored — a measured number without its settings is
// not a baseline. Captured before the 'auto' resolutions and the detect-px →
// native-px gate scaling (resolveGates / resolveRefineIntrinsics) mutate `cfg`, so
// these are the knobs as *requested*.
export function captureRunConfig({ cfg, settings, cameraPriors }) {
  return {
    minMatchesForRegistration: cfg.minMatchesForRegistration,
    reprjThresholdDetectPx: cfg.reprjThreshold,
    filterMaxReprojDetectPx: cfg.filterMaxReprojPx,
    baIterations: cfg.baIterations,
    refineIntrinsics: cfg.refineIntrinsics,
    secondaryModels: settings.secondaryModels !== false,
    selfCalMaxFocalStepFrac: cfg.selfCalMaxFocalStepFrac,
    selfCalMaxFocalNominalFrac: cfg.selfCalMaxFocalNominalFrac,
    selfCalGuessFocalStepFrac: cfg.selfCalGuessFocalStepFrac,
    selfCalGuessFocalNominalFrac: cfg.selfCalGuessFocalNominalFrac,
    selfCalMaxPrincipalOffsetFrac: cfg.selfCalMaxPrincipalOffsetFrac,
    selfCalMaxCornerShiftFrac: cfg.selfCalMaxCornerShiftFrac,
    cameraPositionPriors: cameraPriors.length,
    cameraOrientationPriors: cameraPriors.filter((p) => [p.omega, p.phi, p.kappa].every(Number.isFinite)).length,
  }
}

// Reprojection gates are configured in DETECTION pixels but applied to keypoints
// in NATIVE pixels, so resolve them against this set's detection scale before
// anything reads them. Done here, on `cfg`, because both consumers (the
// orchestrator's BA/filter passes and register.js's PnP gates) destructure from
// it — there is no second place to keep in sync. A set detected at full
// resolution has factor 1 and every value resolves to itself.
//
// A nested run (seed retry / secondary model) receives the already-resolved
// factor through `settings` so it cannot re-derive a different one from its
// camera subset — the gates must mean the same thing in every sub-run.
//
// Mutates cfg.detectScaleFactor / reprjThreshold / filterMaxReprojPx; returns the
// gate record (resolved reprojection gates + the detection-scale factor).
export function resolveGates({ cfg, settings, images, log }) {
  // `reconstruct()` resolves the factor once from the FULL image set and injects
  // it, so a secondary model built from a stranded subset cannot derive a
  // different one — a gate that means different things in the primary and
  // secondary frames would make the merge gates incomparable. The fallback
  // covers direct callers (tests, a dev harness) that skip that entry point.
  const injected = Number.isFinite(settings.detectScaleFactor)
  const scaleCtx = injected ? { n: images.length, factor: settings.detectScaleFactor } : buildScaleContext(images)
  cfg.detectScaleFactor = scaleCtx.factor

  if (scaleCtx.factor !== 1 || scaleCtx.mixed) {
    // Only the deriving run reports the inputs behind the factor; an inheriting
    // sub-run has no set of its own to describe and would be fabricating them.
    if (!injected)
      log(describeScaleContext(scaleCtx, 'Reprojection gates'), scaleCtx.clamped ? 'warn' : 'info', 'Sparse')
    log(
      `Reprojection limits at full photo size (×${scaleCtx.factor.toFixed(2)} from the detection size): ` +
        `registration and bundle adjustment ${cfg.reprjThreshold} → ${resolveScaledPx(cfg.reprjThreshold, scaleCtx).toFixed(2)}px, ` +
        `track filter ${cfg.filterMaxReprojPx} → ${resolveScaledPx(cfg.filterMaxReprojPx, scaleCtx).toFixed(2)}px`,
      'info',
      'Sparse',
    )
  }
  cfg.reprjThreshold = resolveScaledPx(cfg.reprjThreshold, scaleCtx)
  cfg.filterMaxReprojPx = resolveScaledPx(cfg.filterMaxReprojPx, scaleCtx)
  // Recorded even when the factor is 1: "no correction applied" is itself the
  // measurement the data-relative-gates work needs from a full-resolution set.
  return {
    detectScaleFactor: scaleCtx.factor,
    inherited: injected,
    medianScale: injected ? null : scaleCtx.medianScale,
    minScale: injected ? null : scaleCtx.minScale,
    maxScale: injected ? null : scaleCtx.maxScale,
    clamped: injected ? false : !!scaleCtx.clamped,
    mixed: injected ? false : !!scaleCtx.mixed,
    reprjThresholdPx: cfg.reprjThreshold,
    filterMaxReprojPx: cfg.filterMaxReprojPx,
  }
}

// ── Resolve 'auto' self-calibration ──────────────────────────────────────
// A guessed pinhole (EXIF-only cameras, film scans) is the single biggest
// source of downstream error: a 24 mm lens has tens of px of uncorrected
// radial distortion, and a wrong film pitch skews focal ~10%. When no sensor
// carries a *calibrated* distortion model, solve one shared focal + radial k1
// in BA (folded back into keypoints after each pass — see CLAUDE.md). When a
// calibrated Brown model already removed distortion at ingest, leave it off so
// we don't double-correct.
//
// Mutates cfg.refineIntrinsics / cfg.selfCalStaged and records the resolution on
// `selfCalRecord`. Runs after ingest (it needs `anyCalibratedDistortion`).
// A reseau-calibrated film camera (SAT-5) is held too: its film's deformation is
// measured per image, and the certificate gives the rest. Self-calibrating radial
// distortion against a short strip of wide-angle frames bowed the block instead
// (synthetic KH-9, 28 µm: checkpoints V 5.5 m with a +20 m bowl at 125 km under 'auto',
// 3.5 m and none held; plan-satellite ▸ SAT-5).
// Self-calibration ▸ Auto, per sensor (the dialog's effect line words the same rule,
// stepEffects/sparse.js): a sensor whose lens is calibrated (non-zero distortion entered
// or imported) keeps it; the others self-calibrate on the staged schedule. Every sensor
// calibrated, or a reseau-calibrated film camera: nothing is solved.
//   → { mode: 'none' | 'staged', kept: Set of sensor ids held | null, why }
//     why: 'reseau' | 'calibrated' (every sensor) | 'mixed' | 'uncalibrated'
export function autoSelfCalRule({
  calibratedSensorIds = null,
  sensorIds = null,
  anyCalibrated = false,
  anyReseau = false,
}) {
  if (anyReseau) return { mode: 'none', kept: null, why: 'reseau' }
  const calibrated = calibratedSensorIds ?? new Set()
  if (!sensorIds)
    return anyCalibrated
      ? { mode: 'none', kept: null, why: 'calibrated' }
      : { mode: 'staged', kept: null, why: 'uncalibrated' }
  const free = [...sensorIds].filter((id) => !calibrated.has(id))
  if (!free.length && sensorIds.size) return { mode: 'none', kept: null, why: 'calibrated' }
  const kept = [...sensorIds].filter((id) => calibrated.has(id))
  return kept.length
    ? { mode: 'staged', kept: new Set(kept), why: 'mixed' }
    : { mode: 'staged', kept: null, why: 'uncalibrated' }
}

export function resolveRefineIntrinsics({
  cfg,
  anyCalibratedDistortion,
  calibratedSensorIds = null,
  sensorIds = null,
  sensorLabel = (id) => id,
  anyReseauCalibrated = false,
  selfCalRecord,
  log,
}) {
  if (cfg.refineIntrinsics === 'auto') {
    const rule = autoSelfCalRule({
      calibratedSensorIds,
      sensorIds,
      anyCalibrated: anyCalibratedDistortion,
      anyReseau: anyReseauCalibrated,
    })
    if (rule.why === 'calibrated') {
      cfg.refineIntrinsics = 'none'
      log(
        `RefineIntrinsics 'auto' → 'none' ` +
          '(every camera has a calibrated distortion model — self-calibration off to avoid double-correcting)',
        'info',
        'Sparse',
      )
    } else if (rule.why === 'reseau') {
      cfg.refineIntrinsics = 'none'
      log(
        `RefineIntrinsics 'auto' → 'none' (a reseau-calibrated film camera, half frames stitched through ` +
          "their reseau, or panoramic strip segments: the film's geometry is corrected and the certificate holds; " +
          'choose a self-calibration explicitly to refine it)',
        'info',
        'Sparse',
      )
    } else {
      // Staged self-cal (WS2): registration + rescue solve the base 'f,k1', adding k2 / k3
      // as the model grows (registrationLensTerms); the post-filter passes escalate to k2 / principal-point / k3 as the camera and
      // observation counts allow (selfCalSchedule.js). `selfCalStaged` flags that the
      // post-filter refineMode is computed per pass rather than fixed.
      cfg.refineIntrinsics = SELF_CAL_BASE_TERMS
      cfg.selfCalStaged = true
      // A calibrated sensor beside uncalibrated ones keeps its lens (bundleSession.js
      // holds its terms) while the others self-calibrate.
      if (rule.kept) {
        cfg.selfCalKeptSensors = new Set([...rule.kept].filter((id) => !String(id).startsWith('image:')))
        log(
          `RefineIntrinsics 'auto': ${[...rule.kept].map((id) => `"${sensorLabel(id)}"`).join(', ')} ` +
            `${rule.kept.size === 1 ? 'keeps its' : 'keep their'} calibrated lens; the other cameras self-calibrate`,
          'info',
          'Sparse',
        )
      }
      log(
        `RefineIntrinsics 'auto' → staged (base '${SELF_CAL_BASE_TERMS}'` +
          (cfg.registrationLensTerms && cfg.registrationLensTerms !== 'k1'
            ? `, radial terms up to ${cfg.registrationLensTerms} also during registration as the model grows; `
            : '; ') +
          'the post-filter passes escalate to cx,cy / k2 / k3, then k4 on a four-term fisheye)',
        'info',
        'Sparse',
      )
    }
  }
  selfCalRecord.resolved = cfg.refineIntrinsics
  selfCalRecord.staged = !!cfg.selfCalStaged
}

// ── Match-graph health ───────────────────────────────────────────────────
// SfM can only grow within a connected component. If the largest component is
// a small fraction of the images, the rest can never register no matter how
// good PnP is — that's a matching problem, not a reconstruction one. Sparse
// per-image connectivity (low pairs/image) also makes the chain fragile.
export function logMatchGraphHealth({ imgs, donePairs, log }) {
  const parent = new Map(imgs.map((im) => [im.uuid, im.uuid]))
  const find = (a) => {
    while (parent.get(a) !== a) {
      parent.set(a, parent.get(parent.get(a)))
      a = parent.get(a)
    }
    return a
  }
  const deg = new Map(imgs.map((im) => [im.uuid, 0]))
  for (const e of donePairs) {
    if (!parent.has(e.idA) || !parent.has(e.idB)) continue
    deg.set(e.idA, deg.get(e.idA) + 1)
    deg.set(e.idB, deg.get(e.idB) + 1)
    parent.set(find(e.idA), find(e.idB))
  }
  const comps = new Map()
  for (const im of imgs) {
    const r = find(im.uuid)
    comps.set(r, (comps.get(r) || 0) + 1)
  }
  const sizes = [...comps.values()].sort((a, b) => b - a)
  const med = (arr) => (arr.length ? [...arr].sort((a, b) => a - b)[arr.length >> 1] : 0)
  const isolated = [...deg.values()].filter((d) => d === 0).length
  log(
    `Match graph — ${pluralize(sizes.length, 'component')}, largest ${sizes[0] ?? 0}/${imgs.length} images` +
      `${isolated ? `, ${isolated} isolated` : ''}; median ${med([...deg.values()])} pairs/image, ` +
      `median ${med(donePairs.map((e) => e.inlierCount))} inliers/pair`,
    (sizes[0] ?? 0) < imgs.length ? 'warn' : 'info',
    'Sparse',
  )
}

// Per-camera median-residual table (flags cameras > 2× the global median). The
// global stats hide a handful of badly-placed cameras that each still triangulate
// hundreds of points at their own bad quality (the pass-2 cameras on B1); this
// surfaces them by name so a bad registration is diagnosable at a glance.
export function logPerCameraResiduals({ tracks, ids, cameras, keypointsAt, imageByUuid, modelResiduals, log }) {
  const perCam = new Map() // uuid → residuals[]
  tracks.forEachPoint((p) =>
    tracks.forEachView(p, (img, kpIdx) => {
      const uuid = ids.uuid(img)
      const cam = cameras.get(uuid),
        set = keypointsAt(img)
      if (!cam || !hasKp(set, kpIdx)) return
      const proj = projectPoint(cam, tracks.x(p), tracks.y(p), tracks.z(p))
      if (!proj) return
      if (!perCam.has(uuid)) perCam.set(uuid, [])
      perCam.get(uuid).push(Math.hypot(proj.u - kpX(set, kpIdx), proj.v - kpY(set, kpIdx)))
    }),
  )
  const globalMed = numStats(modelResiduals()).median || 0
  const rows = [...perCam.entries()]
    .map(([uuid, rs]) => ({ uuid, name: imageByUuid(uuid)?.name ?? uuid, s: numStats(rs) }))
    .sort((a, b) => b.s.median - a.s.median)
  const flagged = rows.filter((r) => globalMed > 0 && r.s.median > 2 * globalMed)
  log(
    `Per-camera residuals — global median ${globalMed.toFixed(2)}px; ` +
      `${flagged.length}/${pluralize(rows.length, 'camera')} over 2× (${(2 * globalMed).toFixed(2)}px)`,
    flagged.length ? 'warn' : 'info',
    'Sparse',
  )
  for (const r of flagged) {
    log(
      `  ⚠ ${r.name} — median ${r.s.median.toFixed(2)}px, ` +
        `p95 ${r.s.p95.toFixed(2)}px (${pluralize(r.s.count, 'observation')})`,
      'warn',
      'Sparse',
    )
  }
}

// The run's closing totals: track lengths (points seen by only 2 images are the
// fragile ones; a model dominated by 2-view tracks is weakly constrained), wall
// clock per stage, and the summed BA solver statistics (bundleSession.js).
export function logRunTotals({ hist, totalMs, stageTimes, solverTotals, baSolver, log }) {
  const { t2: tracks2, t3: tracks3, t4: tracks4 } = hist
  log(`Track lengths — ${tracks2} ×2-view, ${tracks3} ×3-view, ${tracks4} ×4+-view`, 'info', 'Sparse')
  log(
    `Total time ${(totalMs / 1000).toFixed(1)}s ` +
      `(${Object.entries(stageTimes)
        .map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}s`)
        .join(', ')})`,
    'info',
    'Sparse',
  )
  if (solverTotals.calls) {
    const T = solverTotals
    log(
      `Bundle adjustment solver — ${pluralize(T.calls, 'solve call')}, ${(T.ms / 1000).toFixed(1)}s` +
        `${T.threads > 1 ? ` on ${T.threads} threads` : ''}, largest n ${T.maxN}; ` +
        `${T.solves} solves: ${T.cholesky} Cholesky, PCG ${T.pcgConverged} converged / ${T.pcgPartial} partial / ` +
        `${T.pcgFallback} → Cholesky / ${T.pcgNotPd} not PD (${T.pcgIters} CG it, max ${T.pcgItersMax})` +
        `${T.implicit ? `, ${T.implicit} implicit (past the memory budget)` : ''}; ` +
        `${T.pointFailTries ? `${T.pointFailTries} tries refused for ${T.pointFailPoints} points whose block could not be inverted; ` : ''}` +
        `policy ${JSON.stringify(baSolver ?? {})}`,
      'debug',
      'Sparse',
    )
  }
}

// Diagnose coherent blocks left outside the chosen incremental model. This is
// materially different from isolated failures: a sizeable remaining component
// has enough internal geometry to seed a second model and should be routed to a
// future multi-model/merge pass, not described as "too few keypoints".
// Returns the components (≥2 images) for the summary — reconstruct() routes them to
// secondary-model recovery (multiModel.js secondaryJobs).
export function unregisteredComponents({ imgs, cameras, donePairs, imageByUuid, cfg, log }) {
  const unregisteredIds = imgs.filter((im) => !cameras.has(im.uuid)).map((im) => im.uuid)
  const unregisteredSet = new Set(unregisteredIds)
  const remainingGraph = graphHealth(
    donePairs.filter((e) => unregisteredSet.has(e.idA) && unregisteredSet.has(e.idB)),
    unregisteredIds,
  )
  const remainingComponents = remainingGraph.components
    .filter((c) => c.length >= 2)
    .map((c) => ({
      size: c.length,
      imageUuids: c,
      imageNames: c.map((u) => imageByUuid(u)?.name ?? u),
    }))
  if (remainingComponents.length) {
    // Say which components the secondary pass will actually take: it skips any
    // below `secondaryMinImages` (multiModel.js secondaryJobs), so "routing" them
    // all promised a recovery that never ran (eagle: 6, 4, 4 images vs a floor of 8).
    const floor = cfg.secondaryMinImages ?? 8
    const viable = remainingComponents.filter((c) => c.size >= floor).length
    const routing =
      cfg.secondaryModels === false
        ? 'secondary-model recovery is off'
        : viable === remainingComponents.length
          ? 'all go to secondary-model recovery'
          : viable
            ? `${viable} reach the ${floor}-image floor for secondary-model recovery; the rest stay unregistered`
            : `none reaches the ${floor}-image floor for secondary-model recovery, so they stay unregistered`
    log(
      `${pluralize(remainingComponents.length, 'unregistered component')} ${remainingComponents.length === 1 ? 'remains' : 'remain'} ` +
        `(${remainingComponents.map((c) => c.size).join(', ')} images); largest starts ` +
        `${remainingComponents[0].imageNames.slice(0, 4).join(', ')}` +
        `${remainingComponents[0].size > 4 ? ', …' : ''}. ${routing[0].toUpperCase()}${routing.slice(1)}; ` +
        `looser global PnP gates are not used.`,
      'warn',
      'Sparse',
    )
  }
  return remainingComponents
}

// Final focal per sensor, from the registered cameras' K (BA writes refined
// intrinsics back onto it) and falling back to Kmap for an unregistered sensor.
// Prefer an actually registered camera for each sensor. The previous image-order
// loop could see an unregistered first image, mark the shared sensor false, and
// then suppress every later registered image because fxFinal was already filled.
// Fills fxFinal / cx / cy / registered on the `intrinsicsRecord` rows in place.
export function finaliseIntrinsics({ imgs, cameras, Kmap, intrinsicsRecord }) {
  const finalIntrinsicsImages = [
    ...imgs.filter((img) => cameras.has(img.uuid)),
    ...imgs.filter((img) => !cameras.has(img.uuid)),
  ]
  for (const img of finalIntrinsicsImages) {
    const sid = img.sensorId ?? `image:${img.uuid}`
    const rec = intrinsicsRecord.get(sid)
    if (!rec || rec.fxFinal != null) continue
    const K = cameras.get(img.uuid)?.K ?? Kmap.get(img.uuid)
    if (!K) continue
    rec.fxFinal = K.fx
    rec.cx = K.cx
    rec.cy = K.cy
    rec.registered = cameras.has(img.uuid)
  }
}

// Q3: persistable run summary so successive runs are honestly comparable
// ("did it improve" becomes a number, not a feeling). Persisted next to
// georef in reconstruction.json by the store.
export function assembleSummary({
  cameras,
  nPoints,
  pct3plusViewTracks,
  preBaStats,
  finalStats,
  bestPair,
  imgA,
  imgB,
  best,
  seedPointCount,
  perPairInitReproj,
  runConfig,
  gateRecord,
  guidedRecord,
  selfCalRecord,
  trackCompletionRecord,
  intrinsicsRecord,
  stageTimes,
  t0,
  solverTotals,
  baSolver,
  finalTrackPrune,
  finalMinTrackViews,
  remainingComponents,
  selfCalDistortion,
  fiducialTransforms,
  refraction = [],
  // An extension has no seed pair of its own: the model's record, as it was.
  initPairRecord,
}) {
  return {
    date: new Date().toISOString(),
    nCameras: cameras.size,
    nPoints,
    pct3plusViewTracks,
    preBaP95px: preBaStats.p95,
    postBaMedianPx: finalStats.median,
    initPair:
      initPairRecord !== undefined
        ? initPairRecord
        : {
            idA: bestPair.idA,
            idB: bestPair.idB,
            nameA: imgA.name,
            nameB: imgB.name,
            // The seed record IS the SB acceptance test: which pair won, on
            // what evidence, and how close the runner-up was.
            angleDeg: best.angle,
            inliers: best.inliers,
            // How a planar twin was settled (initPair.js settleTwin), when there was one:
            // 'open' lets a seed retry try the other twin (sfm.js).
            ...(best.twinChoice ? { twin: best.twinChoice } : {}),
            points: seedPointCount,
            score: best.score ?? null,
            // Graph degree + PnP-ready third views come from the candidate table (the
            // scorer computes them there); they are the two signals the 2026-07-22
            // heuristic changes turn on, so a run is not reviewable without them.
            ...(() => {
              const rows = perPairInitReproj || []
              const sel = rows.find((p) => p.selected)
              const others = rows.filter((p) => !p.selected && p.score != null)
              const up = others.length ? others.reduce((a, b) => (b.score > a.score ? b : a)) : null
              return {
                degree: sel?.degree ?? null,
                readyViews: sel?.growthViews ?? null,
                candidatesScored: rows.length,
                runnerUp: up ? { pair: up.pair, score: up.score, parallaxDeg: up.parallaxDeg } : null,
              }
            })(),
          },
    // Run record (baseline bookkeeping) — see captureRunConfig above.
    config: runConfig,
    gates: gateRecord,
    guidedExtension: guidedRecord,
    selfCal: selfCalRecord,
    trackCompletion: trackCompletionRecord,
    intrinsics: [...intrinsicsRecord.values()].map((r) => ({
      ...r,
      deltaPct: r.fxNominal && r.fxFinal != null ? (100 * (r.fxFinal - r.fxNominal)) / r.fxNominal : null,
    })),
    // Per-stage wall clock. Already measured for the debug log; persisted because
    // "is Stage X negligible?" is a question several TODO items ask of real runs.
    timings: { ...stageTimes, totalMs: performance.now() - t0 },
    baSolver: { ...solverTotals, policy: { ...(baSolver ?? {}) } },
    finalTrackCleanup: {
      applied: finalTrackPrune.applied,
      removedTwoView: finalTrackPrune.removed,
      supportedBefore: finalTrackPrune.supported,
      totalBefore: finalTrackPrune.total,
      minViews: finalMinTrackViews,
    },
    unregisteredComponents: remainingComponents,
    perPairInitReproj,
    // The solved lens of every self-calibration group whose lens the run changed: the
    // WHOLE lens (`full: true`; Brown k1–k3, p1, p2 with the frame's b1, b2 (px) when it has
    // them, or a fisheye's k1–k4 with `fisheye:
    // true`), which replaces the sensor's for dense and the exports
    // (displayFrame.js makeFrameModelResolver), about the final camera K. An image
    // without a sensor self-calibrates alone: its row carries `sensorId: null` and its
    // `imageUuid`. Empty when no lens changed. `fitRmsPx` is 0 (the view is derived from
    // the recorded pixels with exactly this lens). Rows from selfCalFold.js ▸
    // distortionSummary. A row without `full` (a run before the lens state) is a radial
    // correction composed on top of the sensor's lens.
    selfCalDistortion,
    // F4: per-image scan→canonical transform for each film image, so the dense
    // stage reproduces the exact same frame (it must NOT re-fit — the sparse run
    // defines the frame). Empty for all-digital projects.
    fiducialTransforms: [...fiducialTransforms].map(([uuid, t]) => ({
      uuid,
      A: t.A,
      transform: t.transform,
      frame: t.frame,
    })),
    // Each photo's atmospheric refraction warp (refraction.js): { uuid, up (the vertical
    // in the camera frame), k (rad), cameraM, groundM (m above the datum) }, removed from its keypoints with the lens, and
    // added back with it wherever a raster or a mark is mapped to the photo
    // (displayFrame.js makeFrameModelResolver). Empty when no photo needed one.
    refraction: refraction.map((r) => ({
      uuid: r.uuid,
      up: [...r.up],
      k: r.k,
      cameraM: r.cameraM,
      groundM: r.groundM,
    })),
  }
}
