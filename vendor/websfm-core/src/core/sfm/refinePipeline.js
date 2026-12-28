// Post-registration refinement of one single-model run (Phase 2 + 3): the default-FOV
// focal pre-solve, the pre-BA gross cleanup, the first global BA, retriangulation +
// split-track merge, the filter → BA loop (track completion, guided extension, the
// staged / identifiability-guarded self-cal mode per pass) with the guided-extension
// audit, and — separately, after the survey-constrained solves — the final 2-view
// prune. Mutates the shared model in place; every point id is re-read after each
// `refreshTracks()` (it renumbers them), none is held across one.
//
// ctx = {
//   cfg, images, imgs, cameras, tracks, ids, keypointsAt, donePairs, refreshTracks,
//   modelResiduals, runBundleAdjust (bundleSession.js), selfCalRecord, intrinsicsRecord,
//   imageByUuid, defaultKCount, log, report, memoryMark,
//   selfCalLensTerms,  // most self-calibratable k terms of any camera's lens (4 ⇒ k4 can stage)
// }

import { msg } from '../i18n/msg.js'
import { triangulateDlt } from './reconstruction.js'
import { projectPoint } from './geometry.js'
import {
  retriangulatePairs,
  mergeSplitTracks,
  pruneFinalTwoViewTracks,
  completeTracks,
  filterTracks,
} from './tracks.js'
import {
  stagedSelfCalTerms,
  stagedSelfCalDeferred,
  distortionIdentifiable,
  withoutDistortionTerms,
} from './selfCalSchedule.js'
import { adaptiveReprojThreshold, CLEANUP_THRESHOLD_DEFAULTS } from './cleanupThreshold.js'
import { guidedExtendTracks, auditGuidedAdditions, trackDistanceThreshold } from './guidedExtension.js'
import { epipolarGuidedMatches } from './epipolarGuided.js'
import { hasKp, kpX, kpY } from './keypointSet.js'
import { trackHist } from './modelStats.js'
import { capitalize, pluralize } from '../textFormat.js'

// Runs the bundle-adjustment + track-filtering stages. Returns the records they fill
// for the run summary: `guidedRecord` (projection-guided track extension,
// guidedExtension.js — null when it didn't run) and `trackCompletionRecord` (final-stage
// track completion, one row per pass). Post-filter passes append to
// `selfCalRecord.passes`, which the camera-prior solve's 'auto' mode reads afterwards.
export async function refineModel(ctx) {
  const {
    cfg,
    images,
    imgs,
    cameras,
    tracks,
    ids,
    keypointsAt,
    donePairs,
    refreshTracks,
    modelResiduals,
    runBundleAdjust,
    lastSolve = () => null,
    selfCalRecord,
    intrinsicsRecord,
    imageByUuid,
    defaultKCount,
    log,
    report,
    memoryMark,
    selfCalLensTerms = 0,
  } = ctx
  // Defaults + rationale for these live in defaults.user.js (baIterations,
  // refineIntrinsics) and tuning.js (the rest); `cfg` already merged them.
  const { baIterations, filterMaxReprojPx, filterMinTriAngleDeg, refineIntrinsics } = cfg
  let guidedRecord = null // projection-guided track extension (guidedExtension.js)
  const guidedAdds = [] // its accepted observations, audited after the final pass
  // Final-stage track completion, one row per pass (completeTracksFinal below).
  const trackCompletionRecord = []

  const filterModelTracks = (gates) => filterTracks({ tracks, ids, cameras, keypointsAt, ...gates })

  // What fraction of observations are still gross outliers (the junk tracks BA
  // can only down-weight, not delete). Logged before/after filtering.
  const logOutlierShare = (label) => {
    const resid = modelResiduals()
    const nr = resid.length || 1
    log(
      `${capitalize(label)} — ${((100 * resid.filter((r) => r > 5).length) / nr).toFixed(1)}% of observations over 5 px, ` +
        `${((100 * resid.filter((r) => r > 20).length) / nr).toFixed(1)}% over 20px`,
      'info',
      'Sparse',
    )
  }

  // Track completion to a fixpoint (tracks.js `completeTracks`, COLMAP's
  // CompleteTracks) against the CURRENT poses. Registration's fold judged
  // observations against rough poses and pre-self-cal keypoints; retriangulation
  // creates only 2-view points. Runs after
  // the retriangulation/merge below and before each post-filter pass, so every added
  // observation is then filtered and bundle-adjusted like any other. Gate = the
  // tight track-filter threshold, whichever pass it precedes.
  const completeTracksFinal = (label) => {
    refreshTracks()
    const before = trackHist(tracks)
    const res = completeTracks({
      tracks,
      ids,
      cameras,
      pairs: donePairs,
      keypointsAt,
      maxReprojPx: filterMaxReprojPx,
      maxRounds: cfg.completeTracksMaxRounds,
    })
    const after = trackHist(tracks)
    trackCompletionRecord.push({
      stage: label,
      added: res.added,
      rounds: res.rounds,
      lifted: res.lifted,
      gatePx: filterMaxReprojPx,
      before,
      after,
    })
    const total = res.added
    if (total) {
      log(
        `${capitalize(label)} track completion +${pluralize(total, 'observation')} (` +
          `${pluralize(res.rounds, 'round')}, ≤${filterMaxReprojPx.toFixed(1)}px) — ${pluralize(res.lifted, 'point')} lifted to ≥3 views; ` +
          `track lengths (2/3/4+ view) ${before.t2}/${before.t3}/${before.t4} → ${after.t2}/${after.t3}/${after.t4}`,
        'info',
        'Sparse',
      )
    } else {
      log(`${capitalize(label)} track completion found nothing to add`, 'debug', 'Sparse')
    }
    return total
  }

  if (cameras.size >= 2 && tracks.liveCount() >= 10 && baIterations > 0) {
    report('bundle', 1, msg('progress.label.bundle'), { done: cameras.size, total: imgs.length })

    // With no focal length anywhere, resolveK fell back to `fx = max(w,h)` — a
    // guess that can be ~50% off on a scanned aerial frame, shifting EVERY
    // residual above the cleanup gate below. Solve focal only first (cx/cy and
    // the radial terms stay fixed; the R6 concern is principal-point drift, not
    // f) so the gate judges tracks rather than the intrinsics guess. Only the
    // default-FOV groups are refined: a project with real calibration is untouched,
    // and in a mixed one the calibrated sensors keep their K (authoritative px focals
    // are not refitted on the pre-cleanup outlier soup) — the crate cannot hold a group
    // fixed, so their K is restored and the poses re-settled around it. An explicit
    // refineIntrinsics 'none' turns it off; 'auto' resolved to 'none' (a calibrated
    // distortion model on some sensor) keeps it — that only spares the radial terms,
    // and a guessed focal is the error this pass exists for.
    const focalIsGuess = (uuid) => {
      const img = imageByUuid(uuid)
      return !!intrinsicsRecord.get(img?.sensorId ?? `image:${uuid}`)?.source?.startsWith('default')
    }
    const regUuids = [...cameras.keys()]
    let focalPreSolved = false
    if (defaultKCount > 0 && selfCalRecord.requested !== 'none' && regUuids.some(focalIsGuess)) {
      const mixed = !regUuids.every(focalIsGuess)
      const pre = await runBundleAdjust(
        'focal pre-solve (default field of view)',
        baIterations,
        'f',
        mixed ? { refineOnly: focalIsGuess } : {},
      )
      if (pre && mixed) {
        await runBundleAdjust('focal pre-solve re-settle (entered calibration kept)', baIterations, 'none')
      }
      focalPreSolved = !!pre
    }

    // Registration can leave a tiny tail of catastrophic observations (the South
    // Building baseline had a 180px maximum). Running global BA on that known
    // outlier soup was both wasted work and capable of producing two guarded
    // rejections before the existing filter finally cleaned it. Strip only gross
    // residuals here using the same generous first-pass gate used below; the tighter
    // pass and all parallax checks remain unchanged.
    //
    // The gate is floored at a residual quantile so this pass can never remove
    // more than a tenth of the observations: an absolute threshold applied to a
    // model whose intrinsics are still wrong deletes the model, not its tail
    // (cleanupThreshold.js). No-op whenever the model is healthy.
    const preThr = adaptiveReprojThreshold(modelResiduals(), filterMaxReprojPx * 2, {
      maxRemovedFrac: CLEANUP_THRESHOLD_DEFAULTS.preBaMaxRemovedFrac,
    })
    if (preThr.adaptive) {
      log(
        `Cleanup before bundle adjustment relaxed ${preThr.absolutePx.toFixed(1)}px → ` +
          `${preThr.px.toFixed(1)}px — the absolute gate would have removed over ` +
          `${(100 * CLEANUP_THRESHOLD_DEFAULTS.preBaMaxRemovedFrac).toFixed(0)}% of observations. ` +
          `The residual distribution is shifted as a whole, which points at the calibration ` +
          `(focal length / principal point), not at bad tracks.`,
        'warn',
        'Sparse',
      )
    }
    const preClean = filterModelTracks({
      maxReprojPx: preThr.px,
      minTriAngleDeg: filterMinTriAngleDeg,
    })
    log(
      `Cleanup before bundle adjustment (≤${preThr.px.toFixed(1)}px, ` +
        `≥${filterMinTriAngleDeg}° parallax) — removed ${preClean.obsRemoved} observations and ` +
        `${preClean.ptsRemoved} points; ${tracks.liveCount()} points remain`,
      preClean.obsRemoved || preClean.ptsRemoved ? 'info' : 'debug',
      'Sparse',
    )
    refreshTracks()

    // Pre-filter solve stays pinhole ('none'): self-calibration before the tighter
    // cleanup can drift cx/cy badly (R6). Intrinsics are refined only below.
    // Skip when focal pre-solve (or its re-settle) just converged/plateaued on the
    // exact same points and observations (preClean removed nothing) under the same loss.
    const preFilterLoss = cfg.baPreFilterLoss && cfg.baPreFilterLoss !== 'huber' ? cfg.baPreFilterLoss : 'huber'
    const preFilterPrev = lastSolve()
    if (
      focalPreSolved &&
      preClean.obsRemoved === 0 &&
      preClean.ptsRemoved === 0 &&
      (preFilterPrev?.converged || preFilterPrev?.plateaued) &&
      (preFilterPrev.loss ?? 'huber') === preFilterLoss
    ) {
      log(
        `Bundle adjustment skipped — cleanup removed nothing and the preceding focal pre-solve ` +
          `already ${preFilterPrev.converged ? 'converged' : 'plateaued (<0.5% drop on last 2 iters)'}`,
        'info',
        'Sparse',
      )
    } else {
      await runBundleAdjust('bundle adjustment', baIterations, 'none', { preFilter: true })
    }
    logOutlierShare('pre-filter residuals')

    // A3: retriangulate missed matches + merge split tracks under the improved
    // poses, then one more BA so the new/merged structure settles jointly.
    {
      report('retriangulate', 1, msg('progress.label.retriangulating'), { done: cameras.size, total: imgs.length })
      const before = trackHist(tracks)
      const { added, lowParallax } = await retriangulatePairs({
        tracks,
        ids,
        cameras,
        pairs: donePairs,
        keypointsAt,
        maxReprojPx: filterMaxReprojPx,
        minTriAngleDeg: filterMinTriAngleDeg,
        triangulate: triangulateDlt,
      })
      const { merged } = mergeSplitTracks({
        tracks,
        ids,
        cameras,
        pairs: donePairs,
        keypointsAt,
        maxReprojPx: filterMaxReprojPx,
      })
      const completed = completeTracksFinal('after bundle adjustment')
      if (added || merged || completed) {
        const after = trackHist(tracks)
        log(
          `Retriangulation +${pluralize(added, 'point')}, merged ${pluralize(merged, 'split track')}` +
            `${lowParallax ? `, rejected ${pluralize(lowParallax, 'low-parallax candidate')}` : ''}; ` +
            `${tracks.liveCount()} points`,
          'info',
          'Sparse',
        )
        log(
          `Track lengths (2/3/4+ view) ${before.t2}/${before.t3}/${before.t4} → ` +
            `${after.t2}/${after.t3}/${after.t4}`,
          'info',
          'Sparse',
        )
        await runBundleAdjust('post-retriangulation bundle adjustment', baIterations, 'none', {
          warm: true,
          preFilter: true,
        })
      } else if (lowParallax) {
        log(
          `Retriangulation found no stable missed structure — rejected ` +
            `${pluralize(lowParallax, 'candidate point')} below ${filterMinTriAngleDeg}° parallax`,
          'info',
          'Sparse',
        )
      } else {
        log('Retriangulation found no missed structure', 'debug', 'Sparse')
      }
      memoryMark('first BA + retriangulation')
    }

    // Filter → re-BA, twice: a generous pass to strip gross junk, then a tighter
    // pass once the model has settled. Each re-solve runs on the cleaned set.
    // Set once a pass that first freed k4 was refused by the self-cal guard: k4 is then
    // not staged again in this run (the lens behaves as a three-term one).
    let k4Refused = false
    for (const [round, maxPx] of [
      [1, filterMaxReprojPx * 2],
      [2, filterMaxReprojPx],
    ]) {
      report('trackFilter', round / 2, msg('progress.label.trackFilter', { pass: round }), {
        done: cameras.size,
        total: imgs.length,
      })
      // Merge the tracks still split in two points first. A long track is triangulated in
      // pieces as its photos register, and a piece that failed the merge test on the bent
      // model of the registration passes it on the solved one; left split, its pieces
      // stop tying their photos together, and over a free nadir block the heights keep a
      // dome. Then complete (against the poses + folded keypoints the previous BA left),
      // so the threshold, filter and BA below treat the added observations like any other.
      const merged = mergeSplitTracks({
        tracks,
        ids,
        cameras,
        pairs: donePairs,
        keypointsAt,
        maxReprojPx: filterMaxReprojPx,
      }).merged
      if (merged) log(`Post-filter pass ${round}: merged ${pluralize(merged, 'split track')}`, 'info', 'Sparse')
      const completedObs = completeTracksFinal(`pre-filter pass ${round}`)
      let guidedObs = 0
      memoryMark(`track completion ${round}`)
      // Guided extension runs once, before the tight pass: by then the first
      // self-calibrated BA has folded the distortion, so projections and keypoints
      // share the final pinhole frame, and the pass-2 filter + BA below treat the
      // additions like any other observation (guidedExtension.js).
      // Search radius of both guided searches: the filter gate, capped at a multiple of the
      // model's own p90 residual (a coarse detection scale makes the native-px gate far
      // wider than what the model actually resolves — tuning.js guidedRadiusP90Mult).
      const guidedGatePx = () => {
        let gatePx = filterMaxReprojPx
        if (cfg.guidedRadiusP90Mult > 0) {
          const res = Float64Array.from(modelResiduals()).sort()
          const p90 = res.length ? res[Math.floor(0.9 * (res.length - 1))] : Infinity
          gatePx = Math.min(filterMaxReprojPx, cfg.guidedRadiusP90Mult * p90)
        }
        return gatePx
      }
      const descOfImg = (img, k) => {
        const d = images[img]?.descU8
        return d && (k + 1) * 128 <= d.length ? { arr: d, off: k * 128 } : null
      }
      // Epipolar-guided matching first (epipolarGuided.js): new two-view points from the
      // verified pairs' keypoints no track uses, which the guided extension below then
      // lengthens like any other.
      if (round === 2 && cfg.guidedMatching === 'on' && imgs.some((im) => im.descU8)) {
        refreshTracks()
        const t0 = Date.now()
        const gatePx = guidedGatePx()
        const tau2 = trackDistanceThreshold(tracks, descOfImg, { quantile: cfg.guidedQuantile ?? 0.9 })
        const e = epipolarGuidedMatches({
          tracks,
          ids,
          cameras,
          pairs: donePairs,
          keypointsAt,
          descriptorsAt: (img) => images[img]?.descU8 ?? null,
          gatePx,
          maxDist2: tau2,
          ratio: cfg.guidedRatio ?? 0.8,
        })
        const { added, lowParallax } = e.pairs.length
          ? await retriangulatePairs({
              tracks,
              ids,
              cameras,
              pairs: e.pairs,
              keypointsAt,
              maxReprojPx: gatePx,
              minTriAngleDeg: filterMinTriAngleDeg,
              triangulate: triangulateDlt,
            })
          : { added: 0, lowParallax: 0 }
        log(
          `Epipolar-guided matching +${pluralize(added, 'point')} from ${pluralize(e.stats.matches, 'new match', 'new matches')} ` +
            `on ${pluralize(e.stats.pairs, 'pair')} (≤${gatePx.toFixed(1)}px from the epipolar line, ` +
            `${pluralize(e.stats.searched, 'keypoint')} searched` +
            `${lowParallax ? `, ${pluralize(lowParallax, 'low-parallax candidate')} rejected` : ''}) in ` +
            `${((Date.now() - t0) / 1000).toFixed(1)} s`,
          'info',
          'Sparse',
        )
        memoryMark('epipolar-guided matching')
      }
      if (round === 2 && cfg.guidedTrackExtension && imgs.some((im) => im.descU8)) {
        refreshTracks()
        const before = trackHist(tracks)
        const gatePx = guidedGatePx()
        const g = guidedExtendTracks({
          tracks,
          ids,
          cameras,
          keypointsAt,
          gatePx,
          ratio: cfg.guidedRatio ?? 0.8,
          quantile: cfg.guidedQuantile ?? 0.9,
          onAdd: (p, img, kp) => guidedAdds.push({ uuid: ids.uuid(img), kp }),
          descOf: descOfImg,
          descriptorsAt: (img) => images[img]?.descU8 ?? null,
        })
        const after = trackHist(tracks)
        guidedRecord = [...(guidedRecord ?? []), { pass: round, ...g, gatePx, before, after }]
        guidedObs = g.added
        log(
          `Guided track extension (pass ${round}) +${pluralize(g.added, 'observation')} on ${pluralize(g.pointsExtended, 'point')} — ` +
            `${g.lifted} lifted from 2 to ≥3 views (≤${gatePx.toFixed(1)}px, descriptor ≤ ` +
            `${g.tau?.toFixed(3) ?? '–'} measured from ≥3-view tracks, ratio ${cfg.guidedRatio ?? 0.8}; ${pluralize(g.windows, 'search window')}, ` +
            `${pluralize(g.proposals, 'proposal')}, searched on ${pluralize(g.threads, 'thread')}); track lengths (2/3/4+ view) ${before.t2}/${before.t3}/${before.t4} → ` +
            `${after.t2}/${after.t3}/${after.t4}`,
          'info',
          'Sparse',
        )
        memoryMark('guided extension')
      } else if (round === 2 && cfg.guidedSkippedForMemory) {
        // The store's memory preflight turned guided extension off so the run fits
        // (memBudget.js): record it, so the summary and the verdict say what was lost.
        const m = cfg.guidedSkippedForMemory
        guidedRecord = [{ pass: round, skipped: 'memory', ...m }]
        log(
          `Guided track extension skipped — the memory preflight projected the worker past its ` +
            `ceiling with it on${m.reason ? ` (${m.reason})` : ''}; the model is complete without it, ` +
            'with fewer ≥3-view tracks',
          'warn',
          'Sparse',
        )
      }
      // Same quantile floor as the pre-BA pass, but a deliberately loose bound: these
      // passes ARE the real filter and a hard block can legitimately lose a lot, so it
      // guards only against annihilating the model (cleanupThreshold.js).
      const thr = adaptiveReprojThreshold(modelResiduals(), maxPx, {
        maxRemovedFrac: CLEANUP_THRESHOLD_DEFAULTS.filterMaxRemovedFrac,
      })
      if (thr.adaptive) {
        log(
          `Track filter pass ${round} relaxed ${maxPx.toFixed(1)}px → ${thr.px.toFixed(1)}px — ` +
            `the absolute gate would have removed over half the observations; check the calibration`,
          'warn',
          'Sparse',
        )
      }
      const { obsRemoved, ptsRemoved } = filterModelTracks({
        maxReprojPx: thr.px,
        minTriAngleDeg: filterMinTriAngleDeg,
      })
      log(
        `Track filter pass ${round} (≤${thr.px.toFixed(1)}px, ≥${filterMinTriAngleDeg}° parallax) — ` +
          `removed ${obsRemoved} observations and ${ptsRemoved} points; ${tracks.liveCount()} points remain`,
        'info',
        'Sparse',
      )
      // Staged self-cal (WS2): under 'auto' the post-filter passes escalate the refined
      // terms (k2 / cx,cy / k3, then k4 on a four-term fisheye) as the camera + observation counts clear each gate; an
      // explicit user refine string is used verbatim (selfCalStaged is false).
      let refineMode = refineIntrinsics
      let reducedReason = null
      if (cfg.selfCalStaged) {
        let nObs = 0
        tracks.forEachPoint((p) => {
          nObs += tracks.viewCount(p)
        })
        // k4 (four-term fisheye only) waits for a pass that has already refined k3.
        const k3Settled = selfCalRecord.passes.some((p) => !p.skipped && /(^|,)k3(,|$)/.test(p.mode))
        const counts = {
          nCams: cameras.size,
          nObs,
          lensTerms: k4Refused ? Math.min(3, selfCalLensTerms) : selfCalLensTerms,
          k3Settled,
        }
        refineMode = stagedSelfCalTerms(counts)
        const deferred = stagedSelfCalDeferred(counts)
        log(
          `Post-filter pass ${round} self-cal terms '${refineMode}'` +
            `${deferred.length ? ` — deferred ${deferred.join('; ')}` : ' — all terms unlocked'}`,
          'info',
          'Sparse',
        )
      }
      // WS-C1: radial distortion is identifiable only from multi-view track redundancy,
      // NOT from camera count — see selfCalSchedule.js ▸ distortionIdentifiable. Too few
      // cameras ⇒ refine nothing; enough cameras but 2-view-dominated tracks ⇒ drop the
      // radial terms and keep solving focal (still observable from camera geometry).
      if (refineMode !== 'none') {
        const hist = trackHist(tracks)
        const ident = distortionIdentifiable({
          nCams: cameras.size,
          nTracks: tracks.liveCount(),
          nMultiViewTracks: hist.t3 + hist.t4,
        })
        if (!ident.ok) {
          const next = ident.scope === 'all' ? 'none' : withoutDistortionTerms(refineMode)
          if (next !== refineMode) {
            log(
              `Post-filter pass ${round} self-cal ${next === 'none' ? 'skipped' : `reduced to '${next}'`} — ` +
                `${ident.reason}`,
              'info',
              'Sparse',
            )
          }
          refineMode = next
          reducedReason = ident.reason
        }
      }
      // One row per post-filter pass: what was actually refined, and why it was cut
      // back if it was. The escalation schedule is invisible in the final numbers.
      // Nothing to solve when the model is exactly what the last solve left and that
      // solve converged with the same terms: no observation added or removed, no point
      // gone. Re-solving it re-ran a full BA for nothing (1,600 cameras: 7 s a pass).
      const prev = lastSolve()
      const unchanged = !merged && !completedObs && !guidedObs && !obsRemoved && !ptsRemoved
      if (
        unchanged &&
        (prev?.converged || prev?.plateaued) &&
        prev.mode === refineMode &&
        (prev.loss ?? 'huber') === 'huber'
      ) {
        selfCalRecord.passes.push({ pass: round, mode: refineMode, reducedReason, skipped: 'unchanged' })
        log(
          `Post-filter bundle adjustment ${round} skipped — nothing changed since the last solve, ` +
            `which ${prev.converged ? 'converged' : 'plateaued (<0.5% drop on last 2 iters)'} with the same terms ('${refineMode}')`,
          'info',
          'Sparse',
        )
      } else {
        selfCalRecord.passes.push({ pass: round, mode: refineMode, reducedReason })
        const label = `post-filter bundle adjustment ${round}`
        await runBundleAdjust(label, baIterations, refineMode, { warm: true, lensSigma: true })
        // The first k4 can bend a wide fisheye's lens curve so that it folds before the
        // image corner (selfCalGuard.js); the guard then refuses the whole pass, k1–k3
        // with it. Solve the pass again without k4, and stage no k4 for the rest of the run.
        const last = selfCalRecord.adjustments?.at(-1)
        if (cfg.selfCalStaged && /(^|,)k4(,|$)/.test(refineMode) && last?.label === label && !last.accepted) {
          k4Refused = true
          const withoutK4 = refineMode
            .split(',')
            .filter((t) => t !== 'k4')
            .join(',')
          log(
            `${capitalize(label)} again without k4 — the self-cal guard refused the k4 fit; k4 keeps its value for this run`,
            'info',
            'Sparse',
          )
          selfCalRecord.passes.push({ pass: round, mode: withoutK4, reducedReason: 'k4 refused by the self-cal guard' })
          await runBundleAdjust(`${label} (without k4)`, baIterations, withoutK4, { warm: true, lensSigma: true })
        }
      }
      memoryMark(`filter + BA ${round}`)
    }
    logOutlierShare('post-filter residuals')
    if (guidedAdds.length) {
      const audit = auditGuidedAdditions(guidedAdds, (visit) =>
        tracks.forEachPoint((p) => {
          const x = tracks.x(p),
            y = tracks.y(p),
            z = tracks.z(p)
          tracks.forEachView(p, (img, kp) => {
            const uuid = ids.uuid(img)
            const cam = cameras.get(uuid),
              set = keypointsAt(img)
            const pr = cam?.K && hasKp(set, kp) ? projectPoint(cam, x, y, z) : null
            visit(uuid, kp, pr ? Math.hypot(pr.u - kpX(set, kp), pr.v - kpY(set, kp)) : null)
          })
        }),
      )
      guidedRecord.at(-1).audit = audit
      const f = (v) => (v == null ? '–' : v.toFixed(2))
      log(
        `Guided track extension audit — ${audit.survived}/${pluralize(audit.proposed, 'added observation')} survived the ` +
          `filter and bundle adjustment; their residuals median ${f(audit.medianPx)}px, p90 ${f(audit.p90Px)}px vs every other ` +
          `observation's ${f(audit.restMedianPx)}px / ${f(audit.restP90Px)}px`,
        'info',
        'Sparse',
      )
    }

    log('Bundle adjustment + filtering complete', 'info', 'Sparse')
  } else {
    log(
      `Bundle adjustment skipped (cameras=${cameras.size}, ` + `points=${tracks.liveCount()}, iters=${baIterations})`,
      'debug',
      'Sparse',
    )
  }
  return { guidedRecord, trackCompletionRecord }
}

// The incremental solver needs 2-view points to bootstrap and register cameras,
// but final products do not need to expose them when a strong multi-view core is
// available. This removes the one class of point for which a wrong match along an
// epipolar line can retain low reprojection error with no independent witness.
// Returns the prune result (tracks.js pruneFinalTwoViewTracks) for the run summary.
// Coverage-aware (tracks.js): a 2-view point that is the only witness of its image
// area stays, so a block seen mostly by image pairs keeps a continuous sparse cloud.
export function pruneFinalTracks({ cfg, tracks, refreshTracks, keypointsAt = null, log }) {
  const { finalMinTrackViews, finalTrackPruneMinCount, finalTrackPruneMinShare, finalTrackPruneCoverageGrid } = cfg
  const finalTrackPrune = pruneFinalTwoViewTracks(tracks, {
    minViews: finalMinTrackViews,
    minSupportedTracks: finalTrackPruneMinCount,
    minSupportedShare: finalTrackPruneMinShare,
    keypointsAt,
    coverageGrid: finalTrackPruneCoverageGrid ?? 16,
  })
  if (finalTrackPrune.applied) {
    refreshTracks()
    log(
      `Final track-quality cleanup — removed ` +
        `${pluralize(finalTrackPrune.removed, 'uncorroborated 2-view point')}; ${pluralize(finalTrackPrune.supported, 'point')} with ≥${finalMinTrackViews} views remain` +
        (finalTrackPrune.keptForCoverage
          ? `, plus ${pluralize(finalTrackPrune.keptForCoverage, '2-view point')} kept as the only ` +
            'coverage of their image area'
          : ''),
      finalTrackPrune.removed ? 'info' : 'debug',
      'Sparse',
    )
  } else if (finalTrackPrune.total > 0 && finalMinTrackViews > 2) {
    log(
      `Final track-quality cleanup kept 2-view points — only ${finalTrackPrune.supported}/` +
        `${finalTrackPrune.total} (${(100 * finalTrackPrune.supportedShare).toFixed(1)}%) have ` +
        `≥${finalMinTrackViews} views, below the safe automatic-pruning floor`,
      'warn',
      'Sparse',
    )
  }
  return finalTrackPrune
}
