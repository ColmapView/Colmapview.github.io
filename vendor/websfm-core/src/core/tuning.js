// Internal tuning knobs — the developer control panel. These are NOT exposed in any
// modal; the user never sees them. Collected here so they can be swept during
// development without hunting through the pipeline code (the rationale comments moved
// here with the numbers — this is the one place to read/change them).
//
// The rule (see CLAUDE.md ▸ Conventions): a knob that a modal exposes belongs in
// `defaults.user.js`, never here. A knob owned by a self-contained pure sub-module
// (e.g. `core/sfm/initPair.js` seed thresholds) stays co-located with that module's algorithm + rationale — see the
// pointer notes below rather than duplicating those values here.
//
// Pure data module: no Vue/Pinia/OPFS, so it bundles into the worker unchanged.
//
// How a value's comment is written. Debug ▸ Flags shows each value's help, read from
// this file (core/tuningHelp.js), so a comment has two parts:
//   - the help: the comment's first paragraph, up to its first empty `//` line. It is
//     shown to users who know photogrammetry (Metashape, COLMAP, ODM): what the value
//     does, which way to move it and what that costs or risks, in one to three
//     sentences, in the words of docs/terms.md. No test dataset, bench number, date,
//     plan or note reference, commit or file name.
//   - the evidence: everything after that empty line, read only here: the measurements
//     and the sets they were made on, dates, plan items, the code that reads the value.
//     Keep it when you rewrite the help.
// A comment on the key's own line is help too. A key without a comment shares the help
// of the key above it (or of its sub-group). A `// ── Title ──` line names a section of
// the dialog's tree, in the user's words. tuningHelp.test.js holds the help and the
// section titles of every group to this, those the dialog shows (SFM_TUNING,
// SIFT_TUNING, MATCH_TUNING) and the rest, so any of them can become settable.

// Tie-point detection — SuperPoint safety ceiling. Read by core/features/learnedDetect.js
// (backstop error on OrtRun) AND DetectFeaturesModal.vue (pre-flight tiling prompt), so
// the two agree on one number. SuperPoint is fully convolutional: ONNX Runtime builds
// intermediate tensors at the full network-input size, and past ~this many pixels a
// single untiled pass overflows ORT's int32 shape math (SafeIntOnOverflow) — OrtRun
// fails outright with "Integer overflow". Tiling keeps each pass small and sidesteps it.
// Conservative: a 5000×4735 (23.7 MP) input was the observed failure; ≈4000×4000 leaves
// margin, and the worker's rethrow is the true backstop if a larger input slips past.
export const DETECT_TUNING = {
  // The largest image (pixels at the detection size) one SIFT pass detects without
  // tiles; above it Detect Features asks for Tiling. Memory grows with the pixels and
  // the browser's 4 GB limit for the detector sits a little above this.
  //
  // The crate's peak is ~60 B/px of wasm memory (measured 2026-11-04, Node, synthetic
  // texture: 4 MP 231 MB, 16 MP 917 MB, 36 MP 2.06 GB, 64 MP 3.66 GB), and wasm32 stops
  // at 4 GiB: 74 MP and 100 MP failed ("unreachable"). Above this the Detect Features
  // dialog asks for Tiling (core/features/detectPlan.js); a tile is far below it.
  siftOnePassMaxPx: 64e6,
  // How often (ms) a detection run's progress record is saved while images finish (each
  // image's features are saved as it finishes): what a closed or crashed tab must redo.
  //
  // How often a detection run's journal (core/runJournal.js) is rewritten while images
  // finish. `_journalMs` in a run's settings overrides it; the tests use 0.
  journalIntervalMs: 5000,
  // With the faint-photo retry on, a photo that yields fewer keypoints than this share of
  // the keypoint limit is detected again at a lower contrast threshold
  // (siftFaintRetryContrast). Untiled SIFT only.
  //
  // A faint image — fewer keypoints than this share of the cap at the set contrast —
  // is detected again at siftFaintRetryContrast × that contrast (core/features/
  // faintRetry.js, which has the measurements). On or off is the user's
  // (DETECT_SIFT_DEFAULTS.faintRetry): its cost is in matching, quarry 347 exhaustive
  // +31 %.
  siftFaintRetryShare: 0.5,
  // The retry's contrast threshold, as a multiple of the one set. Lower finds more
  // keypoints in a faint photo, and more noise.
  //
  // See siftFaintRetryShare.
  siftFaintRetryContrast: 0.5,
  // The largest input (pixels) SuperPoint takes in one pass, about 4000 × 4000; above it
  // detection asks for tiles, since one pass would fail.
  //
  // ≈4000×4000; above this (tiling off) → prompt / clean fail. See the group's comment.
  spMaxUntiledInputPx: 16_000_000,
  // The largest input (pixels) DISK takes in one pass; above it detection needs tiles.
  //
  // DISK's U-Net holds 128 float channels at FULL input resolution (SuperPoint
  // downsamples 8× first), i.e. 512 B per input pixel in one tensor, so ORT's int32
  // byte math overflows near 2³¹ / 512 ≈ 4.2 MP. Derived, not yet observed; the
  // worker's overflow rethrow is the backstop either way.
  diskMaxUntiledInputPx: 4_000_000,
  // The largest input (pixels) ALIKED takes in one pass; above it detection needs tiles.
  //
  // ALIKED: the same 128 full-resolution channels (its concatenated feature map),
  // so the same derived ceiling.
  alikedMaxUntiledInputPx: 4_000_000,
}

// The SIFT detector's knobs a detection run reads for each photo (stores/images/detection.js),
// so Debug ▸ Flags and the console's `set detect.…` reach the next detection run.
export const SIFT_TUNING = {
  // SIFT keypoints per scale-space extremum: 2 adds a second keypoint for a secondary
  // orientation peak within 80 % of the strongest, as COLMAP does, so a feature with two
  // near-equal peaks still matches. It costs about a fifth more descriptors to match.
  //
  // Dominant orientation plus secondary histogram peaks within 80 % of it (Lowe 2004 §5;
  // COLMAP max_num_orientations = 2). A feature with two near-equal peaks otherwise gets
  // a different orientation in different images and stops matching — the short-track
  // failure the 2026-10-05 SB runs pointed at (38.7k two-view points with no third
  // correspondence). Siblings count toward maxKeypoints, as in COLMAP. 1 = the
  // pre-2026-10 detector exactly. Default 1, measured: on South Building with identical
  // matching settings, 2 gave 60,480 vs 60,189 >=3-view points (+0.5 %, MAT-08 vs MAT-10)
  // for ~20 % more descriptors to match. Set 2 to reproduce COLMAP's detector.
  siftMaxOrientations: 1,
  // Describe each SIFT keypoint at its refined sub-pixel position instead of the whole
  // pixel the search started from, and keep one keypoint where two candidates refine to
  // the same spot. Turn off only to compare with the older detector.
  //
  // crates/sift `detect_sift(…, subpixel)`, window_anchor. External review 2026-11-28 item
  // 2. GPU gate 2026-12-08 (46bd74a vs main 276ab21), on: courtyard 5.18 → 5.07 mm,
  // delivery 2.16 → 2.28, office 2.29 → 1.72, pipes 1.45 → 1.33, playground 2.16 → 2.29,
  // terrace 2.43 → 2.57, South Building 0.0050 → 0.0054; detection +5 %, 3 % more
  // keypoints. Film and drone off/on 2026-12-09 (exp 2026-12-08-sift-subpixel): no
  // positions in the solve, EuroSDR P4 21.3/13.4 → 5.57/7.69 cm, quarry 19.0/11.6 →
  // 14.9/11.0 cm and 347/347 cameras, PUTI 25.9/22.4 → 25.2/19.9, UseGeo 3.75/7.42 →
  // 4.11/5.61; RTK EuroSDR within the noise floor (keypoint cap ±1 %), quarry +0.1 cm, PUTI
  // vertical 7.95 → 8.87 cm (16 % more pairs, focal 0.35 px shorter: the flat block's
  // focal–height trade); film CG 1.08/1.02 → 1.07/0.98 m, Iceland 1.74/1.03 → 1.81/1.10 m
  // and 125/125 cameras. On by default from then (Felix). Bench off: "detect": { "subpixel": false }.
  siftSubpixel: true,
  // Which SIFT keypoints are kept when a photo has more than the keypoint limit:
  // 'coarse-first' keeps the largest scales (COLMAP's rule), 'response' the strongest
  // contrast, which lets fine texture fill the budget. It matters most where the limit
  // is tight.
  //
  // core/features/keypointCap.js. 'response' ranks by |DoG| (the pre-2026-10 rule).
  // Measured on an 8-image SB strip (node bench, ≥3-image tracks): +1.4 % at 2400 px /
  // 10k, where the cap barely binds, and +10 % at native 3072 px / 10k, where it binds
  // hard. Response-ranked native 10k scored BELOW 2400 px 10k: fine-scale texture filled
  // the budget. It matters most where the cap binds.
  siftCapRule: 'coarse-first',
}

// Sparse SfM knobs read directly in core/sfm/sfm.js (PnP registration + interleaved
// bundle-adjustment / track filtering). `settings` from the caller still overrides.
// NOT here (owned by its module): init-pair thresholds → core/sfm/initPair.js.
export const SFM_TUNING = {
  // ── Film scan focal guess ──
  // The focal length (mm) a film scan starts from when its sensor gives no focal, format
  // or pixel size: a 6-inch lens, the usual aerial mapping camera. Set the camera's
  // calibrated focal here when the sensor lacks it; bundle adjustment refines it from there.
  //
  // reconstruction.js resolveK. A sensor marked film without a format or pixel size:
  // fx = focal ÷ filmScanShortMm × the scan's short side, the focal defaulting to
  // filmGuessFocalMm, a 6-inch lens (the usual aerial mapping camera). Against its
  // certificates (153.46 / 154.40 mm at 25 µm ≈ 6,140 px) the guess is −3.5 % on the
  // verticals and −0.3 % on the obliques; the digital default, the scan width, was +65 %.
  filmGuessFocalMm: 152.4,
  // The width (mm) the scan's short side is taken to span when a film scan has no format
  // or pixel size: the 9-inch frame plus the margins archives keep. The starting focal in
  // pixels is the focal over this width times the short side; lower it for scans cropped
  // close to the frame.
  //
  // The short side is the 9-inch frame plus the margins the archive keeps: Rachel's
  // corner fiducials span 9084 px of a 9872–10200 px short side.
  filmScanShortMm: 254,

  // ── Bundle adjustment solver ──
  // How each bundle adjustment solves for its steps: an iterative solver (PCG) that may
  // stop early, or an exact sparse factorisation on larger blocks. These trade time
  // against how exactly each step is solved; the cameras and points come out the same.
  //
  // bundle/solve.rs SolverOpts. Policy for the reduced camera system of every bundle
  // adjustment. null ⇒ the crate default: PCG from n ≥ 600 (≈ 100 cameras), rel_tol 1e-10,
  // 2,000 iterations, Cholesky fallback at the cap. The policy here is inexact Newton
  // instead: CG to 1e-6, at most 200 iterations, and the capped iterate taken as the step
  // (it still lowers the quadratic model; LM accepts it only if the true cost falls).
  // HANDOVER ▸ B-parity, corrected sweep: SfM −50 % (PUTI), −24 % (quarry), −14 % (South
  // Building) with the same LM solve counts, camera/checkpoint accuracy and point counts —
  // the exact default spent much of its time hitting the 2,000 cap and then paying a dense
  // Cholesky too. Every BA logs what its solves did and the run totals land in
  // summary.baSolver, so a bench compares by overriding keys per run (merged key by key,
  // sfm.js): { pcgMinN: 1e9 } (Cholesky only), { pcgRelTol: 1e-10, pcgMaxIter: 2000,
  // pcgAcceptPartial: false } (the exact solve), { pcgPreconditioner: 'ic0' } (block
  // IC(0), ≤ 12 % in the sweep).
  // functionTolerance: LM stops once an accepted step lowers the robust cost by less than
  // this fraction (Ceres' function_tolerance; 0 ⇒ run to the iteration cap, the old
  // behaviour). St Nazaire SIFT (HANDOVER ▸ B-ba-ftol): BA 608 → 205 s at 1e-6 with the
  // same cameras, points, reprojection and GNSS fit to 4 decimals; 1e-5 saved another
  // 54 s but moved the median reprojection by 0.01 px, so the standard value stays.
  // direct: wherever PCG would run (≥ ~100 cameras), a sparse block Cholesky of the
  // reduced camera system instead (crates/reconstruction sparse_chol.rs): exact steps,
  // where block-Jacobi PCG stalls at its cap on big blocks (1,600 synthetic cameras: 22
  // of 23 solves capped). With exact steps the LM stop is floored at 10⁻⁵ (bundle.rs
  // DIRECT_FUNCTION_TOL; the tail past it changed nothing). plan-sfm-scale ▸ S2, bench
  // 2026-10-16 on identical matches: quarry SfM 259 → 189 s, South Building 85 → 63 s,
  // same cameras, points, final reprojection and RTK camera fit (13.24 / 18.17 vs
  // 18.26 cm); synthetic 1,600 cameras 273 → 218 s. { direct: false } is the PCG path.
  // Where the direct solve would hold more than the memory budget (bundle/solve.rs
  // direct_bytes against BA_MEMORY_BUDGET, 3 GiB of wasm32's 4; `memoryMb` overrides it),
  // the reduced system is never stored: PCG runs on it implicitly, through the points'
  // coupling blocks (Ceres' ITERATIVE_SCHUR). Aerial blocks stay direct to ~10,000
  // cameras; a dense camera graph (thousands of photos of one site) turns implicit
  // first. BAL final-1936: 3,929 → 114 s, final-3068 from a 2 h timeout to 226 s
  // (docs/BENCHMARKS.md ▸ BAL). { direct: 'implicit' } forces it (bench).
  // `threads`: the bundle adjustment's pool size cap (core/sfm/reconstruction.js
  // threadedWasm; one fewer than the machine's cores), 0 = the single-threaded build.
  // The result is the same bits either way. Fixed by the first call in a worker.
  baSolver: {
    // The size of the camera system (unknowns) from which the iterative solver replaces
    // the dense solve; empty (automatic) uses 600, about 100 cameras. A very large value
    // forces the dense solve: exact, but slow on a large block.
    pcgMinN: null,
    // The relative residual at which the iterative solver ends a step. Smaller solves
    // each step more exactly in more iterations; a step only has to lower the cost.
    pcgRelTol: 1e-6,
    // The most iterations the iterative solver spends on one step. Higher solves each
    // step more exactly, at more time per step.
    pcgMaxIter: 200,
    // On: a step that reaches the iteration cap is used as it stands when it lowers the
    // cost. Off: such a step is solved again by a dense factorisation, which is exact but
    // slow on a large block.
    pcgAcceptPartial: true,
    // Bundle adjustment stops once a step lowers the robust cost by less than this
    // fraction (Ceres' function tolerance). Raise it to stop sooner at a small loss of
    // accuracy; 0 runs every iteration up to the cap.
    functionTolerance: 1e-6,
    // On: from about 100 cameras each step is solved exactly by a sparse factorisation,
    // which takes fewer, surer steps on a large block, and the solver switches by itself
    // to 'implicit' (the camera system never stored) where that would not fit in memory.
    // 'implicit' forces that; off uses the iterative solver.
    direct: true,
    // The most threads one bundle adjustment uses (at most one fewer than the machine's
    // cores); 0 runs it on one thread. The result is identical; only the time changes.
    // Takes effect in a fresh worker.
    threads: 16,
    // GCPs, reference-DEM points and camera positions held in bundle adjustment pull with
    // a bounded force once their residual passes this many times the median of their own
    // kind (and at least 3 σ), so one wrong position or mistyped GCP cannot bend the
    // block. 0 weighs them all fully.
    //
    // Huber on the anchor and camera-prior residuals in σ units (bundle/problem.rs
    // ControlDelta, solver slot 13), one threshold per kind of control. Relative to the median so an offset every position
    // shares (a datum, a lever arm) is not cut. Audit 2026-11-27 A5: one position 50 m off
    // among 16 at 3 cm moved no other camera by its σ (lib.rs test), without it more.
    controlHuber: 3,
  },
  // ── Weights by keypoint scale ──
  // Above 1, an observation from a coarse keypoint weighs less in bundle adjustment, down
  // to 1/cap² of the weight of its photo's finest keypoints, and the outlier cut reads each
  // observation in its own precision. 0 = off: every observation weighs the same.
  //
  // baObservations.js tieScaleWeight. > 1: a tie observation weighs
  // 1 / (f · clamp(scale / s₀, 1, cap))² instead of 1 / f² (f the detection scale factor,
  // tieWeightOf), s₀ the finest keypoint scale of its image (keypointSet.js
  // minKeypointScale): a keypoint from a coarse pyramid level counts as proportionally less
  // precise, up to `cap` times its image's finest. With it on, the robust loss reads each
  // observation in its own σ (bundle/model.rs `sig`, solver `sigmaUnits`), so a coarse
  // keypoint is not also cut by a threshold made for fine ones.
  // 0 = off: every tie weighs 1 / f², the loss is in pixels. Off: measured 2026-11-20
  // (plan-ba-next ▸ C1, same matches per set) it is mixed and inside the noise: quarry
  // without priors RTK rms3d 0.203 m (0.233 with the pairs reversed) → 0.198 / 0.197 at
  // cap 4 / 8; PUTI with RTK checkpoints 3.0 / 8.2 → 2.7 / 8.3 cm (cap 4); Casa Grande
  // GCP checkpoints 1.09 / 1.02 → 1.11 / 1.04 m. Not gated with it on.
  tieScaleWeightCap: 0,
  // How much more a tie point weighs against the GCPs, their marks and the camera
  // positions than one detection pixel gives it. Above 1, the ties hold the block's shape
  // more firmly and the control bends it less. Heavier ties made the checkpoints worse on
  // every block measured; lighter ones helped some blocks and cost others their heights.
  //
  // bundleSession.js: multiplies tieWeightOf(detectScaleFactor) in every solve; a solve
  // without control is unchanged by it (all ties share the factor). Measured 2026-12-19
  // (exp/2026-12-19-tie-weight, docs/BENCHMARKS.md ▸ Tie points against the control): the
  // held solves report a tie σ0 of 0.37–0.46 detection px, but weighing the ties by it
  // (×7.3) or more worsens checkpoints on PUTI, quarry, EuroSDR P4, Casa Grande and Iceland
  // (quarry H 3.5 → 6.1 cm, Iceland V 1.10 → 1.75 m) and leaves RSH-5 as it is. Lighter
  // (exp/2026-12-19-tie-weight-light), ×0.25: Iceland H 1.80 → 1.61 m, quarry V 11.9 →
  // 9.6 cm, Casa Grande V 0.98 → 0.92 m, but PUTI V 8.8 → 9.3 and EuroSDR V 1.7 → 2.1 cm.
  tieWeightScale: 1,
  // ── Coarse points in held solves ──
  // Above 1, the bundle adjustments held to survey data (survey-grade camera positions,
  // GCPs, a reference DEM) leave out tie points whose keypoints are coarser than this
  // multiple of their photo's finest; they are triangulated again on the final cameras, so
  // the sparse cloud keeps them. A coarse keypoint can shift with the viewing angle and
  // bias a held block in height. 0 = off.
  //
  // coarseTies.js. > 1: the solves held to survey data (survey-grade camera positions, GCP
  // anchors, the DEM hold) leave out every tie point whose median keypoint scale over its
  // views exceeds this multiple of each photo's finest keypoint scale (keypointSet.js
  // minKeypointScale); the points are triangulated again on the final cameras afterwards
  // and filtered with the track filter's gates, so the cloud keeps them. A coarse blob's
  // centre may shift with the viewing angle, which trades with focal and height and biases
  // a held block in height (inferred). Keypoints without a scale (learned detectors) count
  // as fine.
  // 0 = off. Off: measured 2026-11-21 at 1.3 (dev/baselines.md ▸ B-coarse-2026-11-21, same
  // matches, both pair orders) it is mixed: GCP checkpoints V on PUTI with RTK 7.43 / 7.40 →
  // 6.79 / 6.76 cm at 4,000 px detection and 7.92 → 6.68 at native, quarry with RTK
  // 11.18 / 11.13 → 10.18 / 10.03 cm, Casa Grande 1.025 → 0.991 m, but PUTI at 2,400 px
  // 8.16 / 8.00 → 8.72 / 8.56 cm.
  heldTieMaxScaleRatio: 0,
  // With coarse tie points left out (heldTieMaxScaleRatio), a photo left with fewer
  // observations than this keeps its finest tie points up to this count, so a weak photo
  // is not stripped bare.
  //
  // A photo left with fewer observations than this in the held solves keeps its finest
  // points up to the count (a higher threshold for that photo).
  heldTieMinObsPerPhoto: 1000,
  // ── Loss before the filter ──
  // The robust loss of the bundle adjustments that run while gross mismatches remain
  // (before the track filter): 'huber' limits a mismatch's pull but keeps it; 'cauchy' and
  // 'geman-mcclure' let it go, which can help accuracy but takes more iterations. Later
  // solves, and any solve with GCP marks, always use Huber.
  //
  // plan-ba-next ▸ C3. The interim solves of registration, the first global solve and the
  // one after retriangulation run before the tight filter, on observations that still hold
  // gross mismatches. Huber bounds a mismatch's pull at δ but keeps it; 'cauchy' or
  // 'geman-mcclure' (redescending, same δ: 2.5 × the median residual) release it. Every
  // later solve, and any solve with GCP marks, keeps Huber. 'huber' = as before. Off:
  // measured 2026-11-20 (plan-ba-next ▸ C3, same matches, both pair orders) Cauchy is a
  // trade-off: quarry RTK rms3d 0.203 / 0.233 m → 0.199 / 0.227, PUTI checkpoints V
  // 8.16 / 8.18 → 7.87 / 7.80 cm, Casa Grande equal, the gate's ETH3D medians −11 … +3 %;
  // but the first global solve takes 2–3× the iterations: BA 114 → 160 s on quarry,
  // 131 → 145 s on PUTI. Geman–McClure: mixed (PUTI lost 756 points to filter pass 1 once).
  // Cauchy on the interim solves alone (Huber from the first global solve on) keeps the
  // time but not the gain: quarry 0.203 / 0.227 → 0.202 / 0.234 m, PUTI checkpoints
  // 3.02 / 8.16, 3.19 / 8.00 → 3.05 / 8.06, 3.31 / 7.96 cm, Casa Grande equal; the gate's
  // ETH3D medians −6 … +7 % (plan-ba-next ▸ round 6, item 3): not kept.
  baPreFilterLoss: 'huber',
  // ── Track filtering ──
  // Observations with a reprojection error above this (pixels at the detection size) are
  // removed between bundle adjustments. Lower it for a tighter sparse cloud, at the risk of
  // losing tie points on weak photos; raise it while the lens model does not fit yet.
  //
  // Observation pruning threshold, in **detection pixels** — sfm.js resolves it to
  // native px against the run's detection scale (core/scaleContext.js, which owns
  // the maxFactor/minFactor knobs) before any pass reads it. Bounded separately by
  // core/sfm/cleanupThreshold.js, which caps how much a pass may remove when the
  // residual distribution is shifted by wrong intrinsics — different root cause,
  // and the two compose (the quantile bound applies to the resolved threshold).
  filterMaxReprojPx: 4.0,
  // Tie points whose rays meet at less than this angle (degrees) are dropped: their depth
  // is poorly fixed. Lower it to keep points between photos taken close together, at less
  // precise depths.
  //
  // drop points whose rays are too parallel
  filterMinTriAngleDeg: 1.5,
  // The fewest photos a tie point must be seen in to stay in the finished sparse cloud.
  // Two-view points help while the model grows and are always kept until then; 2 keeps
  // them in the result too, at more noise.
  //
  // Final sparse-cloud corroboration gate. Keep 2-view tracks while incremental SfM
  // needs them, then omit them from the delivered model once a sufficiently large
  // multi-view core proves that doing so will not erase a two-camera/tiny dataset.
  finalMinTrackViews: 3,
  // The final prune of tie points seen in too few photos runs only when at least this many
  // tie points are seen in enough photos, so a tiny project keeps its cloud.
  //
  // Part of the final corroboration gate (finalMinTrackViews): the multi-view core must
  // hold this many tracks (tracks.js minSupportedTracks).
  finalTrackPruneMinCount: 50,
  // The final prune of tie points seen in too few photos runs only when at least this
  // share of the tie points is seen in enough photos, so a weakly linked project keeps its
  // two-view points.
  //
  // Part of the final corroboration gate (finalMinTrackViews): the multi-view core must
  // be this share of the tracks (tracks.js minSupportedShare).
  finalTrackPruneMinShare: 0.2,
  // The final prune removes a two-view tie point only where tie points seen in more photos
  // already cover that part of the photo, on a grid of this many cells a side. 0 prunes
  // everywhere, which can leave empty patches.
  //
  // …and only where corroborated tracks already cover the image area (a grid of this
  // many cells a side per image; 0 = the old blanket prune). Casa Grande 1978: the
  // blanket prune left a lattice of strips around empty squares (tracks.js).
  finalTrackPruneCoverageGrid: 16,
  // One more bundle adjustment after the final prune of two-view tie points, on a model
  // without camera positions, GCPs or a reference DEM: the cameras then fit the points the
  // model keeps. Flattens the dome of a free nadir block a little; costs one solve.
  //
  // Off: mixed on the close-range gate (EuroSDR P4 free network −16.0 → −14.9 cm dome;
  // ETH3D medians up and down, exp/2026-12-10-eurosdr-dome ▸ m6/r17), and small on aerial
  // blocks at main d78628e2 (exp/2026-12-16-solve-after-cleanup, dome at the edge off → on:
  // EuroSDR P4 −24.2 → −22.4 cm, PUTI 444 −49.5 → −49.0, quarry 347 +30.0 → +29.5; rmsV
  // −5 / −1 / −0.5 %, quarry rmsH +0.7 %). Not worth an Auto: the dome is made elsewhere
  // (the tie points, per the 12-10 note). singleModel.js.
  solveAfterCleanup: false,
  // Rounds of track completion after the final bundle adjustment: a verified match with
  // one keypoint in a tie point adds the other when it reprojects within the filter's
  // gate, turning two-view points into points seen in three or more photos. Rounds repeat
  // until nothing is added; later rounds add little.
  //
  // Track completion (tracks.js `completeTracks`, COLMAP's CompleteTracks) after the
  // final BA and before each post-filter pass: verified matches with one endpoint in a
  // point add the other endpoint when it reprojects within the track-filter gate.
  // Rounds repeat until nothing is added (A↔C enables C↔D); 5 is ample — later rounds
  // add almost nothing. On 2026-10-05 SB the final prune still dropped 38,990 two-view
  // points (41 %); completion is the step that turns tracks into ≥3-view ones.
  completeTracksMaxRounds: 5,
  // On: after the first self-calibrated pass, each tie point's projection is searched in
  // every photo that misses it for a keypoint with a matching descriptor, which lengthens
  // tracks. Costs memory for the descriptors (128 bytes a keypoint) and some time.
  //
  // Projection-guided track extension (guidedExtension.js): after the first
  // self-calibrated post-filter BA, search each point's projection in every registered
  // camera that misses it for a keypoint with a matching descriptor. Ships the
  // descriptors to the SfM worker as uint8 RootSIFT (128 B per keypoint; counted by the
  // sparse memory preflight). Bench (HANDOVER ▸ B-bench): ≥3-view points +5 % SB, +28 %
  // building, +7 % eagle, +5.9 % quarry, median error and RTK accuracy unchanged.
  guidedTrackExtension: true,
  // The guided search's radius: the filter gate, capped at this multiple of the model's
  // 90th-percentile reprojection error. Higher finds more points at a looser fit; 0 uses
  // the filter gate alone, which a coarse detection size makes very wide.
  //
  // Search radius = the filter gate capped at this × the model's p90 residual: a coarse
  // detection scale makes the native-px gate far wider than the model resolves (TMA:
  // 16.9 px gate, 1 px median). Capped, SB additions sit at 0.39/0.98 px median/p90 vs
  // the model's 0.31/0.96 (uncapped 0.43/1.42) for −0.6 % points. 0 = gate only.
  guidedRadiusP90Mult: 3,
  // The guided search takes a keypoint only when its descriptor distance is within this
  // quantile of the distances along tracks seen in three or more photos. Higher adds more
  // points and more false ones.
  //
  // Acceptance: best candidate ≤ this quantile of ≥3-view track descriptor distances and
  // ≤ ratio × the runner-up in the same window (0.95 gave +1 % more on SB, untested
  // elsewhere; 0.9 ratio and running in both passes changed nothing).
  guidedQuantile: 0.9,
  // The guided search also takes a keypoint only when its descriptor distance is at most
  // this ratio of the next-best candidate's in the search window (a ratio test). Lower is
  // stricter.
  //
  // See guidedQuantile.
  guidedRatio: 0.8,
  // A global bundle adjustment runs after this many newly registered photos (and once the
  // model has grown by interimBaGrowth). Lower refines more often at more time.
  //
  // run a global BA after this many newly-registered cameras
  interimBaEvery: 5,
  // A global bundle adjustment during registration also waits until the model has grown
  // by this factor since the last one, as in COLMAP. Each solve costs the whole model, so
  // this keeps a large project from slowing down quadratically; 0 solves every
  // interimBaEvery photos.
  //
  // COLMAP's ba_global_images_ratio is 1.1. Each solve costs the whole model, so every-5
  // alone is quadratic: quarry (347 images) registration 1,005 → 143 s, SB 106 → 45 s,
  // points and RTK accuracy unchanged (SB −0.4 %). 0 = every interimBaEvery cameras.
  // 2 since 2026-10-11 (HANDOVER ▸ B-parity, interim-BA spacing): against 1.2, SfM −25…33 %
  // on PUTI, quarry, South Building and St Nazaire with every camera kept and camera /
  // checkpoint accuracy unchanged, and the hard sets (building's weak bridge, eagle) lose
  // nothing either. Local BA between the solves bought nothing on top.
  interimBaGrowth: 2,
  // Iterations of each bundle adjustment during registration, fewer than the final one
  // runs. More settles each step better at more time.
  //
  // fewer iters for the interim solves than the final BA
  interimBaIterations: 12,
  // Local bundle adjustment after each registration: the new photo and this many − 1 of
  // its most co-visible photos are refined, their neighbours held. 0 = off; try it on a
  // project of thousands of photos, where the gaps between global solves grow long.
  //
  // sfm.js runLocalBundleAdjust: the new camera + its localBaWindow − 1 most co-visible
  // cameras free, their neighbours fixed. 0 = off: on six bench sets it only added 5–10 %
  // time at growth 2 (B-parity); kept opt-in for a thousands-of-cameras set, where the gaps
  // between global solves get long.
  localBaWindow: 0,
  // Iterations of each local bundle adjustment (localBaWindow).
  //
  // See localBaWindow.
  localBaIterations: 6,
  // How tracks are stored while the model is built: 'typed' (compact arrays, the fast one)
  // or 'map' (the reference it is tested against). The result is identical.
  //
  // Track storage (core/sfm/trackStore.js): 'typed' is the arena the solver runs on;
  // 'map' is the Map-based reference it is tested against. Same output, bit for bit.
  trackStore: 'typed',
  // Rounds of the final bundle adjustment held to camera positions (imported or from
  // EXIF GPS); the second lets the fit of the positions into the model settle after the
  // first one bends it.
  //
  // Camera-centre priors (imported poses / EXIF GPS) enter one final fixed-K BA.
  // Targets are mapped into the current arbitrary SfM frame by a similarity fit;
  // two rounds let that mapping settle after the first constrained deformation.
  cameraPriorBaRounds: 2,
  // The fewest photos with a camera position for the solve held to camera positions to
  // run.
  //
  // See cameraPriorBaRounds.
  cameraPriorBaMinCameras: 3,
  // How far (px) the solve held to camera positions may raise the reprojection error, so
  // noisy GNSS cannot visibly damage the tie point fit. Raise it to let positions pull
  // harder.
  //
  // A position-constrained solution may trade a little image residual for better
  // geometry. Bound that trade so noisy GPS cannot visibly damage tie-point fit.
  cameraPriorMaxReprojIncreasePx: 0.25,
  // The solve held to camera positions may also raise the reprojection error by at most
  // this fraction of the error before it.
  //
  // See cameraPriorMaxReprojIncreasePx.
  cameraPriorMaxReprojIncreaseFrac: 0.1,
  // The calibration terms the solve held to camera positions refines: 'auto' those the
  // last self-calibrated pass refined, 'none' a fixed calibration, or a comma list
  // (f,k1,…). A fixed calibration cannot remove a dome a slightly wrong focal or
  // distortion leaves in a nadir block.
  //
  // Intrinsics the camera-prior BA refines: 'auto' = the last post-filter pass's
  // self-cal terms, 'none' = fixed K, or a comma list. Fixed K cannot undo a dome caused
  // by slightly wrong f/k (nadir focal–height correlation): RTK benches quarry camera
  // residual 0.43 → 0.20 m, GeoScan checkpoints H 6.1 → 4.4 cm, V 16.4 → 10.8 cm.
  // Loose priors (5 m default, consumer GNSS) carry too little weight to move K.
  cameraPriorRefineIntrinsics: 'auto',
  // The same for the solve held to GCPs, once gcpRefineIntrinsicsMinGcps control points
  // qualify: over a nadir block only control fixes the focal. 'none' keeps the calibration
  // fixed.
  //
  // Same for the GCP-anchored BA (bundleSession.js), once at least
  // gcpRefineIntrinsicsMinGcps control points qualify: over a nadir block only control
  // pins the focal (Casa Grande 1978 film, HANDOVER ▸ B-hist). Checkpoint V with 4 control
  // GCPs, fixed K → refined, Casa Grande 1978 24.8 → 1.14 m, Iceland 26.4 → 6.5 m, DJI
  // Mavic Air 2 52 → 47 cm (gcpw-night).
  gcpRefineIntrinsics: 'auto',
  // The fewest control GCPs for the GCP-held solve to refine the calibration. Four
  // suffice; three do not, since three fit the similarity exactly and leave nothing over
  // for the calibration.
  //
  // Four suffice, three do not (three fit the similarity exactly): with 3, Casa Grande
  // 28 → 18 m, Iceland 331 m either way (exp/2026-11-18-gcpw-3ctl).
  gcpRefineIntrinsicsMinGcps: 4,
  // ── Camera heights and GCP heights ──
  // When the vertical datum of the camera positions or of the GCPs is unknown, the
  // positions' heights join the solve held to GCPs only if they agree with the GCPs
  // within this many of their own height σ. Above it (and above
  // priorHeightOffsetHeightFrac), their heights are moved onto the GCPs' by the
  // offset between the two. Lower it to
  // drop disagreeing heights sooner.
  //
  // surveyConstraints.js priorHeights. Over a nadir block a datum offset N between RTK
  // heights and GCP heights is settled through the focal (error ≈ N / flying height) with
  // every residual small: in the 11-22 review's synthetic block (27 cameras at 60 m, σ 2 cm
  // GCPs, σ 3 cm heights), N = 5 m gave fx +8 % and relief +8 %, N = 43 m fx +70 %.
  priorHeightOffsetSigmas: 5,
  // The other half of that test: an offset under this share of the cameras' height above
  // the GCPs is left to the solve, since a focal error of that size moves the cameras as
  // much. Lower it to drop disagreeing heights sooner, at the cost of the heights no longer
  // correcting a focal error that large.
  //
  // See priorHeightOffsetSigmas. A datum offset and a focal error ε both shift every
  // camera height of a nadir block alike (ε·H), so only the size tells them apart: 2 %
  // is a large self-calibration focal error, and geoid undulations are mostly tens of
  // metres (the Netherlands about 43 m) against flying heights of 50–150 m.
  priorHeightOffsetHeightFrac: 0.02,
  // After the solve held to GCPs and camera heights, a warning when the camera positions
  // sit on average more than this many of their height σ above or below the cameras: a
  // datum or antenna-offset error too small to drop them. Raise it to warn less.
  //
  // bundleSession.js noteHeightResidual. Meant for offsets like the quarry block's
  // suspected one (+18 cm in Metashape, BENCHMARKS ▸ quarry), which the test before the
  // solve leaves held.
  priorHeightResidualSigmas: 5,
  // ── Focal–height warning ──
  // A nadir block held by survey-grade camera positions alone, its focal self-calibrated,
  // gets a warning when the camera heights vary by less than this share of the flying
  // height: the positions then barely fix the focal, and a focal error moves the ground in
  // height. Raise it to warn more readily.
  //
  // focalHeight.js. A nadir block held by survey-grade positions alone (no GCPs, no DEM
  // hold), its focal self-calibrated: a focal error ε moves the ground by ε·H and the
  // cameras' height differences by ε·Δh, so the positions see the share r = Δh / H of it.
  // Warned below this r, the camera heights' NMAD over the flying height above the sparse
  // cloud. Least squares on the camera heights gives σ_ε ≈ σ_z / (NMAD·√N), so the focal's
  // share of the ground's height error is σ_z / (r·√N): at 5 % it equals the positions'
  // own vertical σ_z for a block of about 400 photos. 5 % is also what a second flight 7 %
  // of H higher gives (two heights: NMAD = 1.48 × half the step), short of the 10–20 %
  // apart the remedy asks for, and above what one height holds (altitude hold, wind and
  // gentle terrain: ±1–3 m at 100 m). Chosen from the geometry, not fitted; checked
  // (dev/baselines.md ▸ B-focal-2026-11-21): PUTI RTK 3.1 % warns (σ_z / (NMAD·√N) =
  // 166 ppm against the 170 ppm its focal profile measured), quarry RTK 5.5 % does not.
  focalHeightMaxSpreadRatio: 0.05,
  // A camera counts as oblique beyond this tilt from straight down (degrees). Nadir
  // capture stays within a few degrees on a gimbal and about 15° on a fixed wing in wind;
  // oblique capture tilts 25–45°.
  //
  // PUTI 0 %, quarry 0.6 % of the photos beyond 20°.
  focalHeightNadirMaxTiltDeg: 20,
  // With more than this share of oblique photos the block is not nadir and gets no
  // warning: the obliques' depth varies across the frame, which fixes the focal.
  //
  // See focalHeightNadirMaxTiltDeg.
  focalHeightMaxObliqueShare: 0.05,
  // ── Held to a reference DEM ──
  // Rounds of the bundle adjustment held to a reference DEM, the anchors rebuilt between
  // them, since a point that moves sideways meets the DEM elsewhere. Two usually settle it.
  //
  // F13: bundleSession.js runDemAnchoredBundleAdjust. The synthetic doming block settles in
  // two (demAnchors.ba.test.js). At most demHoldMaxAnchors tie points, spread over the
  // area; fewer than demHoldMinAnchors over stable ground and the pass is skipped. The
  // reference is sampled on at most demHoldGridSide² places over the block.
  demHoldRounds: 2,
  // The most tie points held to the DEM, spread over the area. More holds the block more
  // evenly at more time.
  //
  // See demHoldRounds.
  demHoldMaxAnchors: 4000,
  // With fewer tie points than this over stable ground, the DEM hold is skipped.
  //
  // See demHoldRounds.
  demHoldMinAnchors: 20,
  // The reference DEM is sampled on at most this many places a side over the block.
  //
  // See demHoldRounds.
  demHoldGridSide: 400,
  // ── Control check ──
  // Rounds of the control check after the solves held to camera positions, GCPs or a DEM:
  // each leaves out the camera positions that disagree with the photos and solves again.
  // 0 only reports them.
  //
  // controlTest.js runControlCheck: Baarda's data snooping on the leave-one-out offset of
  // each control item from the selected inverse (bundle/precision.rs). GCPs are never left
  // out, only named. A round costs one more held stage. Synthetic checks: a 12 σ camera
  // position and a 10 σ vertical GCP error are found and located
  // (bundle/tests/precision_tests.rs), the others pass.
  controlCheckRounds: 2,
  // How unlikely a control item's offset must be, if it were right, to fail the check.
  // Lower finds fewer, only the clearest, errors.
  //
  // α of the χ² test with the item's checked directions as its degrees of freedom (1–3);
  // 0.001 is χ²(3) 16.3, the usual choice in geodetic networks.
  controlCheckAlpha: 0.001,
  // From this many checked items of a kind on, their declared precision is scaled to the
  // median disagreement, so a precision given too small does not fail them all.
  //
  // The group scale s² = max(1, median(T / median χ²(dof))) (controlTest.js groupScale).
  controlCheckMinItems: 5,
  // When more than this share of the camera positions fail, none is left out: so many point
  // to a shared error (a datum, an antenna offset, a time offset), which a warning names.
  //
  // controlTest.js controlVerdicts `systematic`.
  controlCheckMaxExcludedShare: 0.1,
  // ── Self-calibration ──
  // From this many photos on, the bundle adjustments during registration refine a shared
  // focal and radial distortion (k1), instead of leaving them to the passes after it.
  // Below it, distortion cannot be told apart from the points' positions. Only when the
  // calibration is self-calibrated.
  //
  // D3. Once the model has this many cameras, the interim BA refines a shared focal +
  // radial k1 and folds the distortion out of the keypoints (+ Kmap) mid-registration,
  // instead of deferring it to the post-filter passes. A 2-view model hides distortion in
  // its points (init reproj looks perfect, 3rd-view PnP collapses at ~13% inliers), so k1
  // is only identifiable once several cameras at different angles are in — below this
  // count the interim BA stays pose/points-only and the fold (which mutates keypoints) is
  // held back. Only active when refineIntrinsics self-calibrates (no calibrated model at
  // ingest).
  distortionCalMinCams: 6,
  // The highest radial term the bundle adjustments during registration solve, under the
  // Auto self-calibration: 'k1', 'k2' or 'k3'. k2 and k3 join once the model is large
  // enough for the passes after registration to solve them too. Lower it if a lens's
  // higher terms run away on small models.
  //
  // registrationRadialTerms in selfCalSchedule.js; register.js.
  registrationLensTerms: 'k3',
  // A focal from the photos' metadata or the sensor table stays fixed while the photos are
  // registered, and is refined with the rest of the lens once the model is complete. Turn it
  // off to refine the focal from the first few photos on, which only helps when the metadata
  // focal is far off.
  //
  // Measured 2026-11-25 on the EuroSDR Wards Hill block (DJI P4 RTK, 500 photos): refined
  // from the start, the focal fell from 3,648 to 2,505 px over the first 28 photos (DJI's
  // calibration: 3,654), bent the model by metres and left the cross strip out, with and
  // without the RTK positions. register.js, selfCalSchedule.js registrationTerms.
  selfCalHoldMeasuredFocal: true,
  // Self-calibration guard: a solve that moves the focal by more than this fraction in
  // one step, away from its starting value, is rejected. A step back towards the starting
  // value is always allowed. These are broad plausibility bounds against runaway solves,
  // not calibration priors.
  //
  // Transactional self-cal guard. These are deliberately broad plausibility bounds,
  // not calibration priors: normal EXIF recovery remains free, while the observed
  // thin-block runaways (focal +48…88%, k1 ≈ -0.5) are rejected before their
  // distortion is destructively folded into every image's keypoints.
  selfCalMaxFocalStepFrac: 0.25,
  // Self-calibration guard: the focal may move at most this fraction from its starting
  // (EXIF or entered) value.
  //
  // See selfCalMaxFocalStepFrac.
  selfCalMaxFocalNominalFrac: 0.35,
  // Self-calibration guard: the principal point may move at most this fraction of the
  // photo's size from the centre.
  //
  // See selfCalMaxFocalStepFrac.
  selfCalMaxPrincipalOffsetFrac: 0.1,
  // Self-calibration guard: the lens distortion (radial and decentring) may shift a
  // photo's corner by at most this fraction of its diagonal.
  //
  // See selfCalMaxFocalStepFrac.
  selfCalMaxCornerShiftFrac: 0.25,
  // Self-calibration guard: the largest decentring term (p1, p2) a solve may propose.
  // Real lenses are a few ten-thousandths; lower it to reject a decentring that trades
  // against the principal point sooner.
  //
  // Review of 2026-11-22 (finding B): the corner check measured the radial terms only,
  // and p1 = p2 = 0.1 moved a 4,000 × 3,000 corner by 876 px (17.5 % of the diagonal) and
  // passed. PUTI's are 0.00019 / −0.00006 (BENCHMARKS ▸ PUTI).
  selfCalMaxDecentring: 0.01,
  // The focal step bound when the starting focal is only a field-of-view guess (no EXIF
  // focal, no sensor format), which is no evidence: wider, so the solve can reach the
  // real focal.
  //
  // The same two focal bounds when the starting focal is only resolveK's default-FOV
  // guess (no EXIF focal, no sensor format). That guess is not evidence: a 153 mm lens
  // on a 230 mm film frame sits 33% below it, and the 25% step bound rejected the focal
  // pre-solve on the CA213732V strip (29.9%), leaving fx at the guess (SFM-12).
  selfCalGuessFocalStepFrac: 0.6,
  // The bound on the focal's move from its start when that start is only a field-of-view
  // guess.
  //
  // See selfCalGuessFocalStepFrac.
  selfCalGuessFocalNominalFrac: 0.7,
  // The decentring terms (p1, p2) are kept only when freeing them lowers the reprojection
  // error by at least this fraction. On undistorted photos they would only trade with the
  // camera poses; lower it to keep them more readily.
  //
  // Brown's decentring terms (p1, p2) under the auto schedule are kept only when the
  // first solve that frees them lowers the reprojection RMS by at least this fraction
  // against the same solve without them (bundleSession.js). Measured 2026-11-06: quarry
  // (a decentred senseFly lens) 4 % better, and its GCP-free dome went from 67 to 13 cm
  // vertical; South Building, ETH3D playground and UseGeo (undistorted photos) 0.0 %,
  // where freeing them moved the cameras 9–24 % further from the reference.
  selfCalDecentringMinGain: 0.01,
  // How much the rolling-shutter readout must lower the reprojection error to be kept.
  // At 0 it is kept unless it makes the fit worse: its effect shows in the heights more
  // than in the reprojection error. Raise it to drop small readouts.
  //
  // Decided once a run, on the first solve after the track filter, like the decentring
  // trial (bundleSession.js readoutTrial); the bound below still drops an unphysical τ.
  // Audit 2026-11-27 (A4) set 1 %. The 1.0 release run (2026-12-05) showed the gain is
  // 0.0-0.3 % on every drone block, so 1 % dropped every readout: quarry with RTK (a
  // senseFly S.O.D.A. on a fixed-wing, τ -5 ms) lost 10 cm of height, checkpoints
  // 3.68 / 11.7 cm with the readout against 4.60 / 22.1 without (mean height +11.4 / +21.8);
  // EuroSDR P4 RTK level (0.95 / 1.09 against 0.97 / 1.04, τ 0.3 ms). The S.O.D.A. has a
  // global shutter: with the camera fixed to the airframe the readout acts as an image
  // affinity along the flight, which the calibration has no term for (TODO: b1).
  // exp 2026-12-05-rs-readout-trial.
  rollingShutterMinGain: 0,
  // The longest readout time accepted, in seconds. A sensor reads a frame in at most a
  // few tens of milliseconds; a solved readout past this is the model trading the time
  // for something else, and the readout is dropped.
  rollingShutterMaxTauS: 0.1,
  // Atmospheric refraction is removed from a photo only where it shifts the photo by at
  // least this many pixels somewhere in the frame: photos taken high above the ground,
  // above all oblique ones. Raise it to leave smaller corrections out (Sparse Model ▸
  // Atmospheric refraction turns it off).
  //
  // The bend is computed per ray against the vertical at the camera (refraction.js), from
  // the ISO standard atmosphere, once GCPs or camera positions place the model in the
  // survey frame (bundleSession.js updateRefraction). Below a few hundred metres it stays
  // under a hundredth of a pixel, so drone blocks are left exactly as they were.
  refractionMinShiftPx: 0.05,
  // Under survey-grade camera positions (at least half within this σ in metres on every
  // axis) p1 and p2 are always kept: with the heights held, a small real decentring
  // trades with the focal and so with the ground height, even when it lowers no error.
  //
  // …but no trial under survey-grade camera positions (cameraPriors.js
  // surveyGradePositions: at least half the priors within this σ on every axis, metres):
  // p1, p2 stay. With the camera heights held, a small real decentring that lowers no RMS
  // (GeoScan PUTI, RTK only: 0.0 %) still trades with the focal and so with the ground
  // height under the cameras. Measured 2026-11-12: PUTI checkpoints V 9.2 → 7.8 cm with
  // Metashape's p1, p2 (Metashape 6.4); UseGeo with its positions at ±3/5 cm even (LiDAR
  // edge dome −3.5 → −2.4 cm). Consumer GPS (PUTI at ±10/20 m) is not held: kept there,
  // checkpoints H 9 → 45 cm. GCP-held film blocks keep the trial (kept: Casa Grande
  // 1.09/1.01 → 1.12/1.05 m, Iceland even).
  selfCalDecentringHeldSigma: 0.1,
  // Adding photos to a saved sparse model stops when the old photos' keypoints differ
  // from those the model was solved from by more than this median (px): their features
  // were detected again, so the model no longer fits them.
  //
  // Adding images to a saved model (extendModel.js) rebuilds the old images' keypoints in
  // the model's frame and compares them with the pixels the model saved: above this
  // median gap (px) they are not the keypoints the model was solved from (re-detected
  // features) and the run stops.
  extendFrameMaxMedianPx: 0.5,
  // ── PnP registration gate ──
  // Scales the inlier gate of a new photo's pose (PnP) from the reprojection threshold,
  // capped at 2. Higher admits more correspondences as inliers, and more false ones.
  //
  // fixed inlier gate = reprjThreshold × min(pnpGateScale, 2)
  pnpGateScale: 2,
  // The fewest PnP inliers for a new photo's pose to be accepted. Lower registers weak
  // photos more readily, at the risk of a wrong pose.
  //
  // absolute PnP-inlier floor to accept a pose
  minPnpInliers: 15,
  // The least share of a new photo's correspondences that must be PnP inliers for its pose
  // to be accepted. Wrong poses fit by coincidence sit below it; lower it only for photos
  // you know are right.
  //
  // Raised 0.15 → 0.3: on the 2026-07-10 building run every mis-registration was admitted
  // in the 10–25% band. With self-calibration on by default (refineIntrinsics 'auto' →
  // 'f,k1'), true poses clear 0.3 comfortably; the band below it is where coincidence
  // fits live.
  minPnpInlierRatio: 0.3,
  // A second check after the pose is refined: the inlier share counted again at the
  // tighter reprojection threshold. A pose that only fits at the loose gate waits for a
  // later round.
  //
  // Second acceptance gate: after the pose is polished, recount inliers at the
  // (tighter) reprjThreshold rather than the looser PnP gate and require the ratio
  // again — a pose that only fits at the loose gate is deferred (P4.3).
  minPnpRefineInlierRatio: 0.3,
  // A photo with fewer correspondences than this many times Min. matches for registration
  // waits while stronger photos register, and is tried when it is the best one left. Raise
  // it on repetitive facades that register into the wrong place; 0 tries every photo in
  // turn.
  //
  // Best next view within a pass (register.js): the pass sorts its photos once, so a photo
  // ranked low at the start could register later in the pass from the few points its new
  // neighbours added, and the photos after it build on that weak pose. South Building with
  // full-size detection (audit 2026-11-27 B5): P1180143 from 24 correspondences, then a
  // chain of 20 photos placed on the wrong facade.
  registerWeakCorrFactor: 2,
  // ── Stalled-strip rescue ──
  // On: when a pass registers nothing but photos still link to the model, one rescue round
  // refines the focal, triangulates again and retries those photos once with a looser
  // second check. The usual cause is a short film strip; off keeps the strict passes.
  //
  // S1. When a full sweep registers nothing but images still link to the model, the
  // usual causes on short film strips are (a) a ~10% wrong focal the post-filter
  // self-cal hasn't corrected yet and (b) strip-end structure gaps. One rescue
  // round runs a focal-only BA + a retriangulation, then retries the stalled
  // images ONCE with a relaxed refine-recheck (at the PnP gate, ratio below). The
  // absolute minPnpInliers floor + gate-1 still apply, and the final BA + track
  // filter clean any loose observations, so this only rescues genuinely-linked
  // end images, never manufactures a pose. Set false to restore the strict sweep.
  rescueStalled: true,
  // The inlier share the rescue's second check asks for, instead of
  // minPnpRefineInlierRatio.
  //
  // relaxed refine-recheck ratio used on the rescue retry
  rescueRefineRatio: 0.2,
  // The rescue triangulates the points a stalled photo is matched to down to this angle
  // (degrees), so a photo taken close to its neighbours finds 3D points to register
  // against. Points still under filterMinTriAngleDeg are dropped once it has added its
  // view.
  //
  // The rescue's second retriangulation: only the points a stalled image is matched to,
  // down to this angle instead of filterMinTriAngleDeg. Between nearby registered photos
  // most shared points sit under 1.5°, so a photo with hundreds of verified inliers to the
  // model found no 3D points to resect against, and half a close-range scene stayed
  // unregistered (ETH3D playground 19/38, office 21/26). At 0.25° and a 0.5 px match the
  // depth is still within ~3 % (enough for PnP); the interim filter drops what is still
  // under filterMinTriAngleDeg once the new photo has added its view.
  rescueMinTriAngleDeg: 0.25,
  // On: a photo still unregistered after the rescue is placed from its relative
  // orientation to registered photos: from two whose directions to it cross at 5° or more,
  // or from one when at least three model points it already sees agree on its distance.
  // Typical at strip ends; off leaves such photos out.
  //
  // core/sfm/relativePlacement.js; register.js placeStalled. HistoriX Iceland 1980 (125
  // scans): four strip-end scans had up to 1,115 verified matches to registered photos and
  // 0-12 of the 20 PnP correspondences; their second partners were weak (17 and 122
  // inliers, the latter 12° off), so two rays could not place them. F-9412 is placed from
  // its 12 tie points: 121 → 122/125, the 67 common control points unchanged at 1.44 /
  // 1.02 m (H / V, left out in turn). Placing two others from their control points after
  // the GCP-anchored solve was tried and dropped: 124/125, but the 67 common control points
  // went from 1.44 / 1.02 m to 1.59 / 1.80 m (H / V) and the new ones were 13-22 m off: a
  // photo held by one partner at a strip end is too weak. A placement is kept only if it
  // triangulates at least twice minMatchesForRegistration points.
  placeFromPairs: true,
  // A photo registered with fewer than this multiple of the minimum correspondences is
  // reported as near the limit (in the log and the summary): a small change upstream could
  // lose it. Changes no result.
  //
  // summary.registrationMargin, a log line, the regression gate's warning. ETH3D
  // playground's hinge photo registered at 34 against 20 (1.7×).
  registrationMarginFactor: 2,
  // ── Secondary-model recovery ──
  // On: photos left outside the main model that link to each other are reconstructed as
  // a second model and aligned to the first through the photos they share.
  //
  // reconstruct coherent blocks stranded outside the primary
  secondaryModels: true,
  // The fewest photos a group needs to become a secondary model; smaller leftovers are
  // usually noise.
  //
  // avoid recursively solving tiny/noisy leftovers
  secondaryMinImages: 8,
  // How many photos of the main model next to a secondary one are used to align the two.
  //
  // registered overlap halo used to align arbitrary frames
  secondaryBoundaryImages: 12,
  // How many other starting pairs are tried when the model stops growing while still
  // small. More tries cost time but rescue a bad start.
  //
  // retry alternate initial pairs when the primary stalls tiny
  seedRetryMax: 4,
  // A model holding less than this share of the photos counts as stalled small, and
  // another starting pair is tried.
  //
  // below this registered share, seed choice is still suspect
  seedRetryMinFraction: 0.5,
  // ── Pairs checked on the model ──
  // A match agrees with the finished model when its epipolar error under the solved poses
  // is within this many pixels (at the detection size). Image pairs that disagree point to
  // photos the model may have placed wrong.
  //
  // core/sfm/pairAgreement.js. A match agrees when its Sampson error under the solved
  // relative pose is within pairCheckEpiPx (detection px, scaled like the reprojection
  // gates); a pair agrees when at least pairCheckAgreeFrac of its matches do and it does
  // not join more keypoints of *different* model points than of the same one
  // (≥ pairCheckMinSplit). A photo is contested when more than pairCheckContestedFrac of
  // its scored pairs conflict with the model (≥ pairCheckMinPairs scored pairs); pairs, not
  // matches, so one strong false pair cannot outvote several true ones; and at most
  // pairCheckMaxHolders of them agree, since a photo with many agreeing pairs is not held
  // in place by any one of them.
  pairCheckEpiPx: 4,
  // An image pair agrees with the model when at least this share of its matches do.
  //
  // See pairCheckEpiPx.
  pairCheckAgreeFrac: 0.5,
  // An image pair also disagrees when it joins keypoints of different tie points more
  // often than of the same one, counted from this many on.
  //
  // See pairCheckEpiPx.
  pairCheckMinSplit: 5,
  // Image pairs with fewer matches than this are not scored.
  //
  // See pairCheckEpiPx.
  pairCheckMinMatches: 15,
  // A photo is flagged as contested when more than this share of its scored image pairs
  // disagree with the model.
  //
  // See pairCheckEpiPx.
  pairCheckContestedFrac: 0.5,
  // A photo is flagged as contested only when it has at least this many scored image
  // pairs.
  //
  // See pairCheckEpiPx.
  pairCheckMinPairs: 2,
  // A photo is flagged as contested only when at most this many of its image pairs agree
  // with the model: a photo with many agreeing pairs is not held in place by any one.
  //
  // See pairCheckEpiPx.
  pairCheckMaxHolders: 2,
  // ── GCP triangulation ──
  // In robust GCP triangulation, a mark is dropped as a misclick when its reprojection
  // error exceeds three times the median or this floor (px), whichever is larger. The
  // floor is a misclick's size, not a marking accuracy.
  //
  // gcpTriangulation.js; guides and target detection. Absolute floor (native px) of the
  // median cut max(3 × median, floor): on a clean set the median is ~0, and a pure
  // multiple would reject honest marks over noise. The cut is for misclicks, so the floor
  // is a misclick's size, not a marking accuracy.
  gcpRobustFloorPx: 25,
}

// Tie-point matching knobs read in useMatchesStore but NOT exposed in
// MatchFeaturesModal — the user-facing match defaults live in defaults.user.js ▸
// MATCH_DEFAULTS. `settings` from the caller still overrides.
export const MATCH_TUNING = {
  // ── Image pair verification ──
  // On: RANSAC draws its samples best match first (PROSAC) instead of at random. It can
  // find a fit sooner on image pairs with few true matches, but it can also settle on a
  // smaller set of inliers and leave photos of close-range scenes unregistered.
  //
  // PROSAC, crates/matching ransac_fundamental_ordered. Off: in 0.8 it cost close-range
  // scenes cameras (ETH3D courtyard 38 → 36, office 26 → 21 and playground 38 → 19
  // registered; on courtyard a 743-match pair kept 475 inliers where uniform sampling
  // finds 558) and gained nothing measured on real data (quarry and PUTI kept their
  // accepted pairs, the film sets their cameras). Uniform: every ETH3D camera registers;
  // quarry 6,592 pairs (6,589) at +5 % matching time. Its gain was on synthetic pairs
  // with 15–30 % true matches; turn it on to try a set that has such pairs.
  prosacSampling: false,
  // ── Saving and caches ──
  // How often (ms) a matching run saves its matches while image pairs finish: what a
  // closed or crashed tab can lose, against the time each save takes (never more often
  // than ten times that time).
  //
  // core/runJournal.js: the matches and the run's journal. `_journalMs` in a run's
  // settings overrides it; the tests use 0.
  journalIntervalMs: 60_000,
  // The memory (MiB) a matching run keeps descriptors in, so an image used by many image
  // pairs is read from project storage once. A smaller budget saves memory and costs
  // reloads; 2,048 holds about 16 million SIFT keypoints.
  //
  // Byte budget of a matching run's descriptor cache in the page
  // (core/features/descriptorCache.js: each image's descriptors and subset-gate sample,
  // the image whose next pair is furthest ahead evicted first). A smaller budget costs
  // reloads from project storage; the gate samples (≤ 0.1 MB an image as bytes, 0.4 MB
  // as an older project's floats) keep a pair the gate skips from loading anything. SIFT
  // is stored as bytes (128 B a keypoint), so 2 GiB holds 16 M keypoints of it (PUTI at
  // 4,000 px is 8.5 M) and a quarter as many of floats.
  descCacheMiB: 2048,
  // The GPU memory (MiB) brute-force matching on WebGPU keeps descriptors in. A smaller
  // budget only costs uploading descriptors again; 1,024 holds about 2 million SIFT
  // keypoints.
  //
  // WebGPU brute-force: byte budget of the per-run GPU descriptor cache (LRU). The GPU
  // holds floats (stored bytes are widened on upload, 512 B a SIFT keypoint): 1 GiB
  // holds a whole 128-image SIFT run at ~8.4k kp (≈ 4.3 MB/image); a smaller budget
  // only costs re-uploads (the worker answers a miss and the store resends).
  gpuDescCacheMiB: 1024,
  // Image pairs a matching run keeps in flight while the GPU matches, so the GPU always
  // has work queued while the CPU workers verify. More costs a little memory per pair;
  // fewer leaves the GPU idle in browsers that answer each GPU read on a timer.
  //
  // Firefox answers every mapAsync on a 100 ms tick, so with POOL_SIZE (8) pairs in
  // flight a run made at most ~80 GPU calls a second whatever the kernel's speed.
  // tests/bench/gpuMatchSpeed.js (24 images, 400 subset-gate + 120 full 10k×10k calls,
  // RTX 5000, 2026-12-17): Firefox 8 → 78.5, 16 → 152, 32 → 199, 64 → 199 calls/s;
  // Chrome 229 at 8 and at 32 (GPU-bound either way).
  gpuPairsInFlight: 32,
  // ── Image pair acceptance ──
  // LightGlue matches below this confidence (0–1) are dropped. Raise it for fewer, surer
  // matches.
  //
  // LightGlue min match confidence
  lgMinConf: 0,
  // A LightGlue pair whose inliers have a median confidence below this is rejected: on
  // repeated structure (a row of windows, a façade pattern) LightGlue can match one stretch
  // to another consistently enough to pass RANSAC, but with low confidence. Lower it to
  // keep more weak pairs, at the risk of false ones.
  //
  // ETH3D courtyard, SIFT LightGlue at 2,048 keypoints, every pair, against the true
  // cameras (exp/2026-12-18-lightglue-courtyard, sim.py/pairconf.py): 40 of 297 verified
  // pairs were false, every inlier off the true epipolar line (up to 246 inliers each,
  // inlier ratio up to 0.73, so the ratio and spread gates keep them); their median inlier
  // confidence was 0.15–0.48, the true pairs' 0.20–0.97 (median 0.73). At 0.5: 0 false
  // pairs kept, 195 true, 94 % of the true pairs' inliers. A per-match cut does worse
  // (lgMinConf 0.8: 2 false pairs, 61 % of the inliers). The app's SfM broke on those
  // false pairs (36/38 cameras at metres of error) with SIFT and with ALIKED LightGlue.
  // In the app at 0.5: courtyard SIFT LightGlue 36/38 at 3.5 m → 37/38 at 7.57 mm; office
  // 2.20 → 2.02 mm median but DSC_0239/0240 2–3 cm off (low-texture true pairs under 0.5).
  // Keeping such pairs as weak (PnP-only) instead of rejecting them: office unchanged, and
  // courtyard broke again (36/38, 4.2 m). ALIKED LightGlue's look-alike pairs (identical
  // arched windows) are confident and pass: courtyard stays broken with ALIKED.
  lgPairMinConf: 0.5,
  // An image pair with at least this many RANSAC inliers is accepted even when its
  // inlier ratio is below Min inlier ratio: dozens of inliers are real geometry, such as a
  // narrow overlap.
  //
  // inlier count that overrides a failed ratio/H-F gate (pairGate.js R5 absolute-inlier
  // override: a medium-overlap façade bridge, not the ~12/100 spurious fit the ratio gate
  // targets)
  overrideInliers: 30,
  // An image pair whose homography holds at least this share of its inliers is labelled
  // degenerate (a plane or a pure rotation): it still links photos but is not used to
  // start a model.
  //
  // homography-vs-fundamental ratio flagging a degenerate fit; a quality label, not a
  // rejection (pairGate.js)
  hfDegenerateRatio: 0.8,
  // An image pair is rejected when its inliers land on fewer distinct spots than this
  // share of their count (many keypoints matched to one place).
  //
  // reject a pair whose inliers collapse to few unique locations
  minInlierUniqueFrac: 0.5,
  // An image pair is rejected when its inliers all lie within a patch this small (px) in
  // one photo, which is no real geometry.
  //
  // …or into a pinhead region (epipole degeneracy), in px
  minInlierSpreadPx: 8,
  // ── Other acceptance floors ──
  // With Ignore stationary points on, a match that moves at most this percentage of the
  // image diagonal between the two photos counts as stationary (frame marks, burnt-in
  // text) and is dropped.
  //
  // Decoupled match-acceptance floors (WS1). `minMatches` (defaults.user.js, user-facing)
  // is the ACCEPT floor + the H-skip floor. This and the next two are the other gates it
  // used to conflate, split out so raising minMatches (e.g. to 500) can never widen the
  // pre-verification kill zone or sever the match graph. filterStationary: a match moving
  // at most this % of the image diagonal between the two images is stationary (1 % =
  // 130 px on a 9139² film scan).
  stationaryTolPct: 1,
  // An image pair with fewer matches than this before verification is skipped (at most
  // Min matches per pair).
  //
  // skip verification below this many RAW putatives (clamped to ≤ minMatches)
  rawSkipFloor: 15,
  // An image pair with a valid fit and at least this many inliers that misses the accept
  // gate is kept as weak: used to register photos, never to start a model or triangulate.
  //
  // valid-F pairs with ≥ this many inliers but below the accept gate → WEAK (kept for PnP
  // registration only; never seed init or triangulate)
  weakMinInliers: 15,
  // ── Tiled guided matching ──
  // LightGlue's Full matching density first matches up to this many of each photo's
  // strongest keypoints to find how the two photos line up. More fits that alignment more
  // surely, at more time.
  //
  // core/features/guidedTiles.js, gated by lgTiled. per-image cap for the coarse pass
  // that fits the guide H
  lgCoarseKeypoints: 1024,
  // With fewer coarse matches than this, the image pair is taken not to overlap and is
  // skipped, rather than matched again in full. Lower it if overlapping pairs are skipped.
  //
  // The coarse pass doubles as the LightGlue pair GATE (the brute-force subset gate
  // is skipped for LightGlue): a near-empty coarse result on 1024×1024 strong
  // keypoints means the pair doesn't overlap, so it's returned as-is (~0.3 s, the
  // store's minMatches then skips it) instead of escalating to the plain capped
  // match — the single most expensive path — just to confirm the non-overlap.
  // coarse matches below this ⇒ no overlap, skip (don't fall back)
  lgCoarseGateMin: 8,
  // The fewest coarse matches before a homography is fitted to guide the tiles; below it
  // the image pair is matched without tiles.
  //
  // min coarse matches before attempting a homography guide
  lgGuideMinMatches: 24,
  // The fewest homography inliers for the guide to be trusted; below it the image pair is
  // matched without tiles.
  //
  // min H-inliers for the guide to be trusted (else fall back)
  lgGuideMinInliers: 15,
  // The guide homography's RANSAC threshold, as a fraction of the image diagonal (at least
  // 3 px). The guide only has to predict where a tile lands, so it is loose by design;
  // lower it only for flat scenes.
  //
  // The guide H only needs to predict *where a tile lands* (locality), not fit the
  // scene tightly — the residual-derived margin absorbs looseness by design. So the
  // guide RANSAC threshold scales with image size (a fixed ~3 px on a 10k-px aerial
  // frame with terrain relief rejects nearly every real pair: the 2026-07-10 CA…V
  // run fell back on 9/10 pairs at ratio 0.04–0.21 while F-RANSAC showed 0.5–0.84
  // inlier ratios), and the inlier-fraction gate is correspondingly permissive.
  // guide-H RANSAC threshold as a fraction of image diagonal (≥3 px)
  lgGuideRelThresh: 0.001,
  // The least share of coarse matches the guide homography must hold; below it (a scene
  // too 3D, or no overlap) the image pair is matched without tiles.
  //
  // min H-inlier fraction (scene too 3D / no overlap ⇒ fall back)
  lgGuideMinInlierRatio: 0.15,
  // A tile with fewer keypoints than this in either photo is skipped.
  //
  // skip a tile with fewer keypoints than this on either side
  lgTileMinKps: 32,
  // ── FlexGlue ──
  // FlexGlue matches at most this many keypoints of each photo, picked spread over the
  // frame. More gives more matches per pair at a little more time; the photos' own
  // features, not the keypoints, take most of a pair's time.
  //
  // core/features/flexglue.js selectQueryKeypoints. 4096 is the sparse setting the
  // FlexGlue paper reports. On WebGPU the readout costs ~70 ms at 2,048 and ~150 ms at
  // ~3,300 keypoints a photo against ~830 ms for the 9 transformer layers, which do not
  // depend on the count (exp/2026-12-18-flexglue-probe, Quadro RTX 5000).
  fgMaxKeypoints: 4096,
  // FlexGlue matches below this confidence (0–1) are dropped. Raise it for fewer, surer
  // matches.
  //
  // The model's filter_threshold input; 0.1 is FlexGlue's own default.
  fgMinConf: 0.1,
  // How far (px, in FlexGlue's 512 px view of the photo) the point FlexGlue predicts may
  // lie from the keypoint it is matched to. Raise it for more matches, at more matches to
  // a neighbouring keypoint that verification may let through.
  //
  // The model's max_distance_px input, scaled inside the graph by the long side / 512
  // (~12 px on a 6,000 px photo at 1). FlexGlue's own default is 3. On ETH3D office in the
  // app (exp/2026-12-18-flexglue-app): 3 → inlier ratio 0.49, camera error p90 7.8 mm, one
  // camera off; 1 → 0.64, 4.4 mm, none off, 43,325 against 51,807 inliers. The probe
  // (2026-12-18-flexglue-probe) kept 94 % of the correct matches at 1 px.
  fgMaxDistancePx: 1,
  // How many photos' FlexGlue features a matching run keeps in memory (4 MB each). A
  // photo missing from it is read and described again, which costs a fraction of a
  // second.
  //
  // 256 × 64 × 64 float32 = 4 MiB a photo; the descriptor takes ~80 ms on WebGPU plus
  // the decode, against ~1 s a pair for the matcher, so a miss costs little.
  fgFeatureCache: 64,
  // The size (px, long side) a photo is read at before FlexGlue shrinks it to its 512 px
  // view. Larger reads the photo more faithfully, at more memory while it is read.
  //
  // FlexGlue resizes the original with bilinear sampling and no antialiasing (as
  // torch.nn.functional.interpolate); reading at ≤ 4,096 px first bounds a 100 MP scan
  // to 64 MB of RGBA and changes the 512 px input only slightly.
  fgDecodeMaxDim: 4096,
  // The time Match Features expects for one image pair with FlexGlue Full and Fast
  // (seconds, on a mid-range GPU), for the estimate in its dialog.
  //
  // Measured on a Quadro RTX 5000 in Chrome, fp32 (exp/2026-12-18-flexglue-probe):
  // 9 layers 1,020 ms, 5 layers 670 ms a pair with the top-64 readout, plus ~80 ms a
  // photo for its features.
  fgSecondsFull: 1.1,
  fgSecondsFast: 0.75,
  // ── Subset gate ──
  // The subset gate runs only with at least this many image pairs. On fewer, matching
  // every pair in full takes seconds, and a skipped real pair could split the photos into
  // pieces.
  //
  // The gate trades a small false-negative rate for skipping O(Na·Nb) matches, which is
  // only a good trade when there are many pairs to skip. Below this count the full
  // exhaustive match costs seconds, so the trade is all risk and no saving — and the
  // risk is severing the graph (the 2026-07-24 CA…V run: 7/10 pairs gated, including
  // the consecutive 33↔34, splitting 5 images into 2 components and registering 3).
  // The gate's *sample size* is not here: it is derived per pair from the real
  // keypoint counts by core/features/subsetGate.js resolveSubsetGateSize (which
  // owns the fraction/floor/ceiling), because a fixed sample makes the gate ~1/N
  // more severe as keypoint counts rise. The CA…V gating above is consistent with
  // that failure mode as well as with the low pair count.
  subsetGateMinPairs: 50,
  // Photos left with fewer accepted image pairs than this test their skipped pairs again
  // on a larger sample (subsetGateRescueScale). Raise it to rescue more photos at more
  // time; 0 = off.
  //
  // Gate rescue (useMatchesStore.matchAll): images left with fewer than this many
  // accepted pairs re-test their gated pairs on a subsetGateRescueScale× larger subset
  // (scale² more expected putatives). 0 = off. Iceland 1980 film: 7 images stranded.
  subsetGateRescueDegree: 6,
  // How many times larger than the default pre-test sample the sample of the rescue test
  // is, in every project type.
  //
  // See subsetGateRescueDegree. An aerial project's own pre-test sample is already
  // subsetGateSceneScale() times the default (core/features/subsetGate.js); matchAll
  // divides by it, so the rescue samples 16 % of each photo in both.
  subsetGateRescueScale: 4,
  // A skipped image pair whose sample reached at least this share of Min subset matches
  // is tested again on a larger sample (subsetGateNearMissScale), against a threshold
  // raised in step. 0 = off.
  //
  // Near misses (matchAll's gate rescue): a gated pair whose sample reached at least
  // subsetGateNearMiss × the threshold is tested again on a subsetGateNearMissScale×
  // larger sample against a threshold as many times higher (the count a real pair
  // reaches grows with the sample size squared, a chance count about linearly).
  // South Building: 102 of the 918 pairs gated at 6–7 of 8 are pairs COLMAP verifies
  // with ≥ 50 inliers (one with 498).
  subsetGateNearMiss: 0.5,
  // How many times larger the sample of a near miss's second test is.
  //
  // See subsetGateNearMiss.
  subsetGateNearMissScale: 2,
  // ── Repair a split graph ──
  // How many rounds Repair a split graph runs while the main block grows, each with fresh
  // image pairs between the pieces and the main block, matched without the subset gate
  // and with looser gates.
  //
  // Bridge repair (MATCH_DEFAULTS.repairSplits; core/features/bridgeRepair.js): a match
  // graph left in pieces of at least bridgeMinComponent images gets up to
  // bridgePerComponent pairs per piece (bridgeMaxPairs in all) between it and the main
  // block matched again, without the subset gate and with these looser gates. F-RANSAC
  // still verifies every pair; LightGlue gets bridgeLgKeypointScale× the keypoints.
  // Pairs rejected with at least bridgeRetryMinRaw putatives are tried first.
  // A piece hanging on the main block by a thread is repaired too: one apart from it
  // without the pairs of fewer than bridgeWeakInliers inliers, and joined to it by fewer
  // than bridgeWeakCut inliers in all (Starbuck, Jorum: TMA flight lines SfM leaves out).
  // again while the main block grows, each round with fresh pairs
  bridgeRounds: 3,
  // The smallest piece of photos the repair links back to the main block.
  //
  // See bridgeRounds.
  bridgeMinComponent: 2,
  // The repair also links a piece hanging on the main block by a thread: one apart from it
  // without the image pairs of fewer inliers than this (and joined by fewer than
  // bridgeWeakCut inliers in all).
  //
  // See bridgeRounds.
  bridgeWeakInliers: 30,
  // A piece joined to the main block by fewer than this many inliers in all, counting the
  // image pairs under bridgeWeakInliers, is repaired too.
  //
  // See bridgeRounds.
  bridgeWeakCut: 100,
  // The most image pairs the repair matches again in one round, over all pieces.
  //
  // See bridgeRounds.
  bridgeMaxPairs: 48,
  // The most image pairs it matches again per piece.
  //
  // See bridgeRounds.
  bridgePerComponent: 12,
  // Rejected image pairs with at least this many matches before verification are tried
  // first.
  //
  // See bridgeRounds.
  bridgeRetryMinRaw: 8,
  // The ratio test threshold of the repair's matching, looser than the dialog's.
  //
  // See bridgeRounds.
  bridgeRatioThreshold: 0.9,
  // The least inlier ratio an image pair of the repair needs, looser than the dialog's.
  //
  // See bridgeRounds.
  bridgeMinInlierRatio: 0.08,
  // The estimator that verifies the repair's image pairs: 'magsac' or 'ransac'.
  //
  // See bridgeRounds.
  bridgeVerifier: 'magsac',
  // How many times as many keypoints LightGlue uses in the repair.
  //
  // See bridgeRounds.
  bridgeLgKeypointScale: 2,
  // ── Detect gaps again ──
  // Photos of the pieces still apart after the repair that were detected at less than
  // this share of their size are detected again at full size.
  //
  // Detecting gaps again (MATCH_DEFAULTS.gapRedetect; core/features/gapRedetect.js): the
  // SIFT photos of the pieces still apart after bridge repair, detected at under
  // gapMaxScale of their size, are detected again at full size with ≤gapMaxKeypoints
  // (their cap scaled with the area), together with gapPartnerShare as many photos of
  // the main block, those with candidate pairs to most of them. Not when they would be
  // more than gapMaxShare of the photos: detecting everything at full size is then the
  // better run. Starbuck subset, 46 gap photos + 30 partners at 10,400 px: 32 posed.
  gapMaxScale: 0.8,
  // The most keypoints a photo detected again gets (its cap scaled with the area).
  //
  // See gapMaxScale.
  gapMaxKeypoints: 40000,
  // How many photos of the main block are detected again with them, as a share of their
  // count: those with candidate image pairs to most of them.
  //
  // See gapMaxScale.
  gapPartnerShare: 0.65,
  // Skipped when the photos to detect again would be more than this share of all photos:
  // running Detect Features at full size is then the better choice.
  //
  // See gapMaxScale.
  gapMaxShare: 0.5,
  // ── Find turned photos ──
  // Rounds of Find turned photos, repeated while photos join. Each photo of a piece still
  // apart is tested for a quarter turn against photos of the main block.
  //
  // Finding turned photos (MATCH_DEFAULTS.turnSearch; core/features/turnSearch.js): each
  // photo of a piece still apart, and the main-block photos it is probed against (those
  // with overlap evidence, else an even spread, ≤turnProbesPerImage), gets a SIFT look
  // at turnProbeMaxDim px with ≤turnProbeKeypoints keypoints; a probe's homography (RANSAC
  // at turnProbeThreshFrac of the photo's long side: it only has to hold the rotation)
  // counts with ≥turnMinInliers inliers, and a photo takes the quarter turn holding
  // turnMinShare of its probes' inliers. Rounds repeat while photos join.
  turnRounds: 2,
  // The most main-block photos each photo is tested against.
  //
  // See turnRounds.
  turnProbesPerImage: 40,
  // The size (px, long side) the test detects keypoints at.
  //
  // See turnRounds.
  turnProbeMaxDim: 1536,
  // The most keypoints per photo in the test.
  //
  // See turnRounds.
  turnProbeKeypoints: 2000,
  // The test's homography threshold, as a fraction of the photo's long side: loose, as it
  // only has to hold the rotation.
  //
  // See turnRounds.
  turnProbeThreshFrac: 0.01,
  // The fewest inliers for a test to count.
  //
  // See turnRounds.
  turnMinInliers: 20,
  // A photo takes the quarter turn that holds at least this share of its tests' inliers.
  //
  // See turnRounds.
  turnMinShare: 0.6,
  // ── Progress ──
  // The share of the progress bar kept for the gate rescue and the split-graph repair,
  // which follow the pass over the image pairs when they run.
  //
  // core/features/matchProgress.js.
  progressPostShare: 0.1,
}

// Image retrieval for Match Features ▸ Pairing ▸ Similar images (core/features/
// retrieval.js). On South Building (128 images, against COLMAP's exhaustive verified
// pairs) 64 words kept 88.5 % of all inliers at k = 15; 16 words 84.7 %, 256 words 89.6 %
// (4× the encoding and similarity cost); query expansion gained < 1 point. A codebook
// from 20 k descriptors in 8 iterations (4 s in one worker) kept 88.7 %, as 50 k in 15
// (18 s) did: within the ±0.5 points two seeds differ by.
export const RETRIEVAL_TUNING = {
  words: 64, // codebook size (vector length = words × descriptor length)
  trainSamples: 20_000, // descriptors the codebook is learned from, spread over the photos
  minPerImage: 20, // at least this many from each photo
  kmeansIterations: 8, // Lloyd iterations (stops earlier when nothing moves)
  seed: 1, // the codebook's random seed: same project, same pairs
  // Sequential ▸ Find revisits: each image's most similar images added to its window.
  revisitNeighbors: 5,
  // Match Features opens on Similar images for more images than this without camera
  // positions; below it, exhaustive pairs cost little and miss nothing.
  //
  // core/recommend.js initialMatchStrategy. Quarry 347 without priors: 347/347
  // cameras at 8 % of the pairs in half the match time, against 346/347 exhaustively;
  // South Building 128: the same cameras and accuracy either way, so exhaustive stays below.
  autoAboveImages: 200,
  // Similar images: besides its k most similar, each image takes up to k × spreadOut more
  // that spread over the scene, from its `diversePool` best, so a large oblique block is
  // tied across its strips and not only along them. More costs pairs.
  //
  // retrieval.js diverseSimilar. Without them a 1,940-image oblique block (Mill19 building) matched every photo
  // only with its own strip, and a strip of 77 hung off one end, 105–355 m out; with them
  // it is tied to its neighbours (worst camera 5.5 m against PixSfM) for a third more
  // pairs. 128–347-image sets: the same cameras and accuracy, +16–23 % pairs. Few
  // candidates qualify: spreadOut 0.5 and 1 gave nearly the same pairs.
  spreadOut: 1,
  diversePool: 200,
}

// Dense MVS knobs read in core/dense/mvs.js but NOT exposed in DepthMapsModal /
// DenseModal — the user-facing dense defaults live in defaults.user.js
// (DEPTHMAP_DEFAULTS / DENSE_FUSE_DEFAULTS). `settings`/`opts` from the caller override.
export const DENSE_TUNING = {
  // GPU depth maps: how long one GPU command (a band of rows of one pass) may take, in ms.
  // An integrated GPU also draws the screen, and the OS resets one that runs a single
  // command for about 2 s (Windows TDR): long commands froze the display on Intel
  // laptops. A dedicated GPU runs a whole pass within this and is not slowed.
  gpuBandMs: 30,
  // Bands are queued until this many of the browser's fixed waits for finished GPU work
  // (measured per device) are reached before one wait, when that is more than gpuBandMs:
  // Firefox answers on a 100 ms timer, so it queues 400 ms of 30 ms bands per wait.
  gpuWaitsPerQueue: 4,
  // A fixed wait shorter than this (ms) is left out of the band timing.
  gpuWaitMinMs: 1,
  // A first GPU map slower than this (ms) has the second map computed on the CPU to
  // compare, and the run continues on the faster of the two.
  //
  // workers/ops/dense.js.
  gpuProbeMs: 8000,
  // The GPU check on a run's first map: the median difference between the GPU's matching
  // cost and the CPU's for the same planes. Over gpuCheckWarn the log warns (more than the
  // GPU's rounding explains); over gpuCheckMax the run, and later runs in the session, move
  // to the CPU, since the GPU computes something else (a broken kernel or driver).
  //
  // depthMap.js hooks.validate against mvs.rs plane_costs; the move in workers/ops/dense.js.
  // Smaller drift between the kernels is the nightly browser suite's to catch
  // (tests/browser/gpu-depth.spec.js, exact f32 on SwiftShader), not a user's run.
  // The median, not the RMS: a hardware sampler's 8-bit filter weights leave a few
  // low-texture pixels far off, so a correct kernel's RMS reaches 7e-3 on an NVIDIA Turing
  // (synthetic scenes, tests/bench/patchmatchCases.js) while its median is ≤ 1.3e-5 there
  // and 1.4e-4 on five Aukerman photos (SwiftShader: ~5e-7). The shader with its homography
  // sign flipped (the old "freckle" bug): 2e-1 on the same photos. Rust against itself with
  // a setting changed: best-K +1 or the other window step 1.5e-4–1.1e-3, a 2 % warp error
  // 5.5e-3–9e-3 (2026-11-04).
  gpuCheckWarn: 1e-3,
  gpuCheckMax: 1e-2,
  // The CPU map of that comparison gives up after a pyramid level once it is on course
  // to take this many times the GPU's time for it.
  //
  // core/dense/gpuProbe.js. Melville, 10,500 px film scans at High: the GPU map 94 s,
  // the CPU map 78 min.
  gpuProbeGiveUp: 2,
  // How often (ms) a depth-map run's journal is rewritten while maps finish: what a closed
  // tab's run can lose and recompute on Continue, against one small write each time.
  //
  // core/runJournal.js. (A run's `_journalMs` setting overrides it; the tests use 0.)
  journalIntervalMs: 5000,
  // The long side (px) of the coarsest pyramid level depth maps start from; the run adds
  // levels up to the working resolution. Lower adds levels: a coarser start that can help
  // large plain surfaces, at a little more time.
  //
  // depthMap.js pyramidLevelCount.
  coarseLong: 600,
  // Side of a depth-map tile, in working pixels, when a map is too large for one pass on
  // the GPU or the CPU. Larger tiles run fewer passes and share less overlap; smaller ones
  // need less GPU memory per pass.
  //
  // core/dense/depthTiles.js, read by the depth run (workers/ops/dense.js) when a map
  // passes the GPU's texture side or its memory share; coarser pyramid levels run whole.
  depthTilePx: 4096,
  // Pixels each tile reaches past its share on every side; only the share is kept, so the
  // window and the propagation near a tile's edge, which see less, never reach the map.
  // More costs a little time; less can leave seams.
  //
  // depthMap.js tilingOf; the window radius is at most 5 px.
  depthTileOverlap: 64,
  // How much the matching window weighs pixels of a different grey level from the centre
  // (σ in grey levels; 0 weighs all alike). Lower favours accuracy at edges over
  // completeness; COLMAP uses 51.
  //
  // mvs.rs Bilateral (bilateral-weighted NCC). ETH3D six scenes, F1 @2 cm (approximate
  // scorer): plain 52.6, 51 53.2, 25 53.5, 12 53.3, 6 52.3 (narrower: more accuracy, less
  // completeness); official evaluator plain 56.4 → 25 57.1. 25 better than
  // plain on every scene. Aukerman 42 unchanged (roughness, points −0.4 %); GPU time
  // unchanged, CPU +10 % (2026-10-26, docs/METHODS.md §7.1).
  bilateralSigmaColor: 25,
  // Depth maps on the CPU: each map on the threaded build's pool, one worker for the run,
  // with the same result as one thread. Off computes each map on one thread.
  //
  // mvs.rs sweeps over rows. 640×480, 6 sources, natively:
  // best-K 91.8 → 8.9 s, ACMH 246 → 22.1 s on 20 cores (2026-10-26).
  cpuDepthThreads: true,
  // ACMP planar priors: support points, one per priorGrid² cell below priorMaxCost, then
  // priorIterations sweeps from the finished map with the prior in the cost (the paper's
  // α, γ, σ_n; σ_d = depth range / 64). On or off is Depth Maps ▸ Method's; this is only
  // the fallback of a run that names none.
  //
  // core/dense/planarPrior.js, depthMapForImage. ETH3D +0.7 F1 (3 sweeps; 5 gave +0.8).
  // The store resolves DEPTHMAP_DEFAULTS.method.
  planarPrior: false,
  priorGrid: 5,
  priorAlpha: 0.18,
  priorGamma: 0.5,
  priorSigNDeg: 5,
  priorPerturbStart: 0.125,
  // Full method: the matching cost under which a pixel of the first pass anchors the
  // planar prior. Lower takes fewer, surer anchors; higher fills more plain surface and
  // can carry a wrong plane further.
  priorMaxCost: 0.1,
  // Full method: the sweeps run again with the planar prior in the cost. More fills plain
  // surfaces a little better; each costs about one sweep.
  priorIterations: 3,
  // The geometric-consistency pass: ACMP's λ 0.1, cap 5 px, 2 sweeps from the saved
  // first-pass maps; the worker keeps the last geomDepthCache neighbour depth planes it
  // read, so fewer reads at more memory.
  //
  // depthMap.js geomDepthMapForImage; mvs.rs Geom. ETH3D +2.0 F1 on ACMH + prior maps.
  geomDepthCache: 24,
  geomWeight: 0.1,
  geomMaxPx: 5,
  geomIterations: 2,
  geomPerturbStart: 0.0625,
  // Step between PatchMatch window samples: 1 = every pixel, 2 = every other row and
  // column (COLMAP, ACMM), about 30 % faster at a small loss of accuracy.
  //
  // mvs.rs Patch. Measured 2026-10-26 (ETH3D six scenes, official
  // evaluator, GPU, ACMH): 7×7 step 1 63.4; radius 5 step 2 61.9, radius 4 step 2 62.1,
  // both ~30 % faster — a speed knob, not a default.
  windowStep: 1,
  // The smallest angle (degrees) between a photo's rays and a candidate source photo's for
  // that source to be used. Higher leaves out near-duplicate views, whose depth is noisy;
  // too high leaves a photo few sources.
  minAngleDeg: 3,
  maxAngleDeg: 60, // …and ceiling (too wide = poor photo-consistency)
  consistencyPx: 2, // fusion reprojection agreement threshold (px)
  // The cross-view filter's expected cost per depth-map pixel (µs), weighed against the
  // measured time per map to give the filter its share of the progress bar. The run logs
  // the measured value.
  //
  // workers/ops/dense.js (Stage A progress split). 0.3–0.5 µs/px measured on synthetic 1.25 MP nadir
  // sets of 24–60 maps (Node/V8, dev machine, 2026-10-07); it rises slowly with map
  // count and sky share. The run logs the measured value — retune from those.
  geomFilterUsPerPx: 0.4,
  // The cross-view filter checks each reference against at most this many overlapping
  // views, nearest cameras first (0 = all). More views judge a pixel on more evidence but
  // cost time, and memory where the views' depth maps are held at once.
  //
  // A pixel that fails is tested against every candidate, and the candidates' planes are
  // resident while a reference is judged unless one worker cannot hold them (then one at a
  // time, depthSplit.js filterSplit): with ~50 overlapping views a map on a 58-scan film
  // block at High, that was 5.4 GB per worker and 25 min on the one worker it allowed.
  filterMaxViews: 12,
  // Where only two photos see the ground, the depth filter keeps a depth that the other
  // photo confirms, even when Consistent views asks for two: there is no third photo to
  // ask. Turn it off to keep only ground that three or more photos see.
  //
  // Measured 2026-11-25 on HistoriX Casa Grande and Iceland (scanned film, 60 % forward,
  // 20–30 % side overlap): with two required everywhere, the DEM covered 197 and
  // 1,906 km² of a common 8 m grid against Metashape's 335 and 2,828 km², in a comb of
  // gaps along every strip; Metashape's DEM in those gaps was 97 % and 74 % within 5 m
  // of the reference. geomFilter.js judgeReference counts the views that see each pixel.
  filterTwoPhotoStereo: true,
  // The depth filter drops a depth that more of the other photos see past than confirm:
  // their own surface lies beyond it along the same line of sight, so it floats in space
  // they saw empty. It removes floaters at the cost of asking every view about each pixel.
  //
  // Merrell et al. 2007 (visibility-based fusion). geomFilter.js judgeReference and
  // judgeByView count the views that see past a pixel (`free`).
  filterFreeSpace: true,
  // A photo sees past a depth when its own depth there is beyond it by more than this share
  // of the distance. Larger forgives noisier depth maps and drops fewer floaters.
  freeSpaceRelTol: 0.02,
  // The cross-view filter over saved maps takes at most one worker per this many maps
  // (and no more than the pool or the memory budget holds): contiguous chunks keep each
  // worker's candidate planes warm.
  //
  // It hardly matters on the sets where it binds: 48 quarry
  // maps at Medium, 3 workers, filter 16.8 s of a 1,872 s depth run (2026-10-24).
  filterMapsPerWorker: 16,
  // Fusion's consistency check, likewise: at most this many overlapping views per map,
  // those with enough parallax first (0 = all).
  //
  // core/dense/fusionPlan.js fusionViews.
  fuseMaxViews: 12,
  // ── Fusion ──
  // The scene's extent, which sizes the merge cells, is estimated from every Nth row and
  // column of each depth map: a larger stride is quicker and rougher.
  //
  // core/dense/mvs.js fuseDepthMaps. Fusion accumulates kept pixels directly into a
  // voxel-merge structure (never a raw per-pixel point list — that was the OOM); the
  // coarse grid is a few thousand unprojections a map, negligible against the full fuse.
  fuseBboxStride: 16, // coarse-grid stride for the scene-bbox estimate
  fuseProgressMs: 250, // min ms between fusion progress emits (~4/s; no postMessage spam)
  fuseCostMaxSamples: 2_000_000, // cost-histogram sample budget (stride-subsampled, sorted once)
  fuseMaxCells: 2 ** 50, // packed-key exactness ceiling (float64); clamp cellSize up past this
  // Measured pre-flight (fusionCellEstimateSteps): distinct merge cells counted by hash
  // sampling. The cap bounds the tracked set (~1/√cap ≈ 0.4% relative error once the
  // scene exceeds it); the margin covers that error so the accumulator presized from
  // the estimate rarely has to grow.
  fuseEstimateSampleCap: 65536,
  fuseEstimateMargin: 1.05,
  // Over budget at the requested sample step, fusion plans again at 2× (then up to this
  // many times) the step before it refuses. 1 = never coarsen.
  //
  // fusionPlan.js.
  fuseAutoStepMax: 4,
  // Over budget with the automatic merge cell: the cell grows 2^¼ at a time, up to this many
  // ground samples, before the sample step rises. A coarser cell still uses every pixel, so
  // the cloud stays complete at a wider spacing; 1 goes straight to a larger step.
  //
  // Added after IL aerial GA2 (124 maps at 4,050 px, 2026-12-03): 597 M cells at the automatic
  // cell against a 14 GB budget went to step 4 px, 1/16 of the pixels, 91 M points, voids in the
  // cloud's extent 0.60 (0.37 at 244 M points). The same maps re-fused with this rule: cell
  // 1.41×, step 1, 3 slabs, 258 M points, voids 0.36; NMAD on the ground both clouds cover
  // 4.70 → 4.69 m (stable mask), the added ground 5.37 m, so the whole cloud 4.76 → 4.95.
  // Fusion 478 → 3,758 s (the second run shared the CPU with an unrelated 12-worker job).
  // Read in fusionPlan.js planSteps.
  fuseAutoCellMax: 2,
  // Most workers fusion splits over (fewer when the memory budget cannot hold their
  // inputs).
  //
  // Store densifyParallel; at most POOL_SIZE, fewer when the plan cannot hold their inputs
  // in the budget and the tab's buffer pool. It was 1
  // while 8 workers ran slower (quarry 630 vs 557 s, bound by plane reads); with the view
  // cap, light pre-passes and slabs in shared memory, quarry at Medium (347 maps, 95 M
  // points) 478 → 308 s, at half the merge cell (208 M points) 922 → 200 s, the same cloud.
  fuseWorkers: 8,
  // Fusion splits over the workers once the depth maps hold this many pixels together, as
  // it does from 16 maps on: a few very large maps (film frames at full size) are as big a
  // job as many small ones. Lower it to split smaller jobs; each split adds a join.
  //
  // Store fusionRun.js (the worker choice). Added for HistoriX CG MC (4 KH-9 half frames at
  // 19,200 px, 728 M px, 2026-12-17): one worker took 1,432 s, 32 slabs in sequence.
  fuseParallelMinPx: 200e6,
  // ── Lone points after fusion ──
  // Only cells with few contributing pixels are tested. One stays if at least
  // isolatedMinNeighbors of its neighbour cells are occupied; otherwise it is dropped as a
  // lone point (sky, vegetation). Above a Point density step of 1 px the cells are judged
  // that many times as large, since the samples land that far apart.
  //
  // WS4, run when removeIsolated is on. A ≥3-pixel cell is never a floater, so this stays
  // O(noise tail); radius 1 is the 26-neighbourhood.
  isolatedRadius: 1, // neighbour search radius in cells (26-neighbourhood)
  isolatedMinNeighbors: 2, // min occupied neighbours to keep a low-support cell
  isolatedMaxSupport: 2, // only cells with ≤ this many contributing pixels are tested
  // The depth-map preview (the image viewer's overlay, stretched to the image) is
  // rendered at most this many pixels on its long side: a full 27 MP PNG per map was
  // seconds of encode each for a picture nobody sees at that size.
  depthPreviewMaxDim: 2048,
  // A worker streaming depth maps waits while more than this many of its maps are not
  // saved yet (each is ~15 B/px held on the page until its write lands).
  depthMapsUnsaved: 2,
  // ... and while the unsaved maps would hold more than this many bytes, so very large
  // maps wait for each save instead of piling up on the page. Higher keeps the GPU busier
  // on large maps; lower leaves more of the memory budget for the map size.
  //
  // memBudget.js depthMapsUnsavedFor, read by the depth run's wait (workers/ops/dense.js
  // untilSaved) and its memory plan (streamedRetainedMaps). Two 240-MP maps of a KH-9 scan
  // waiting on the page were 7 GB.
  depthUnsavedBytes: 2 * 1024 ** 3,
  // The parallel depth filter's comparison cache per worker (MiB): a quarter of the memory
  // budget split over the workers, at most this.
  //
  // stores/reconstruction/dense.js densifyParallel. An eighth of the budget split K ways
  // starved the cache (96 MB each on quarry).
  densifyCacheMaxMiB: 512,
}

// Mesh (screened Poisson) internals read in core/products/mesh.js but NOT exposed in
// MeshModal — the user-facing knobs (depth/screening/trim/fillHoles/removeFloaters/
// colorize) live in defaults.user.js (MESH_DEFAULTS). `settings` from the caller override.
export const MESH_TUNING = {
  // Octree depth Auto: the depths it picks from, and the one it uses when the cloud's
  // spacing or extent is unknown.
  //
  // products/mesh.js autoMeshDepth.
  autoDepthRange: [6, 11],
  autoDepthFallback: 8,
  // Triangles per covered leaf in predictMeshTriangles, fitted on six meshes (aerial
  // blocks, subsets, a close-range object): the prediction is 0.9–1.4× the real count.
  trianglesPerLeaf: 1.6,
  // A depth set by hand that predicts more triangles than this gets a warning: a mesh much
  // larger can outgrow the tab's memory after its solve.
  //
  // An 11 M triangle mesh outgrew the 32 GB a tab had after its solve (2026-11-09).
  warnTriangles: 4_000_000,
  colorSearchRadius: 1, // vertex-colour transfer: search ±N voxel cells (3³ nhood)
  // Tiled meshing (Tiles: Auto): a scene whose solve would pass what one solve holds is
  // solved in tiles of at most tileHeapBytes each, with at least tileOverlapCells leaves
  // of overlap. More overlap leaves fewer open edges at the seams, at more time.
  //
  // meshTiles.js; one solve holds the worker's `oneSolveBytes` (~12 GiB with Memory64, the
  // 32-bit heap otherwise), and the faster 32-bit build holds a tile. The density trim's
  // support cell is 4 leaves and reaches 2 cells, plus a cell of lattice rounding. Where a trimmed border (a hole) crosses a seam, the tiles can still decide
  // the refill differently and leave short open edges there (synthetic terrain with holes:
  // +1.7 % open seam-band edges at 8 leaves, +0.6 % at 12; none without holes).
  tileHeapBytes: 3 * 2 ** 30,
  tileOverlapCells: 12,
  oneSolveBytes: 3.5 * 2 ** 30,
  grayFallback: [180, 180, 180], // colour for a vertex with no dense point nearby
  // Input thinning: a cloud denser than the octree's finest cells is thinned to about one
  // point per this many cells before the solve, since the solve cannot use finer detail.
  // Lower keeps more points, at more time; colours still come from the whole cloud.
  //
  // A depth-D octree can't resolve detail finer than one leaf cell (extent / 2^D); octree
  // build, matrix assembly and the CG solve all scale ~linearly with point count. The
  // subsample only kicks in when it would actually thin the cloud; a sparse cloud passes
  // through untouched. Each kept sample carries how many raw points it stands for — the
  // support weight the trim and the floater filter read.
  inputLeafCellsPerPoint: 1,
  // Support-density trim: drop surface whose support is below this fraction of the median
  // sample's (crates/mesh `density_ratio`). 0.1 removes the fixture's speck shells and the
  // bridged cap of a sphere while keeping an open rim (≈ ½ median); 0.3 also eats thinly
  // observed surface. A ratio, so it means the same at every scale.
  trimRatio: { off: 0, gentle: 0.1, strong: 0.3 },
  // Hole refill: a region the trim removed that is closed all round and no larger than this
  // share of the surface around it is put back, as a hole the solve had bridged. Higher
  // closes larger holes; 0 leaves every trimmed hole open.
  //
  // Relative to the bordering piece, never the whole mesh (crates/mesh `refill_holes`).
  holeAreaRatio: 0.05,
  // Robust extent. The octree spans the input's bounding box, so a few stragglers far from
  // the object coarsen every leaf. Points outside the [lo, hi] per-axis quantile box,
  // grown by `robustMargin` × its size on each side, are left out of the solve. The margin
  // keeps the object's real extremities (they are inside the 1–99 % box ± 25 %).
  robustQuantiles: [0.01, 0.99],
  robustMargin: 0.25,
  robustSampleMax: 200000, // positions sampled to estimate the quantiles
  // Stray points: before the solve, points nearly alone in a cell this many octree leaves
  // wide are left out. Larger cells drop more; 0 keeps every point.
  //
  // cloudEdit `removeIsolated` at this many leaf widths: a cell holding ≤ 2 points with < 2
  // occupied neighbours is a stray. A converged solve ignores lone strays geometrically,
  // but each still costs ~125 finest-layer octree nodes.
  isolatedCellLeaves: 2,
  // The auto depth cap: never refine leaves below this many input spacings — finer cells
  // than the samples resolve nothing and multiply the solve's cost by ~4 per level.
  minLeafSpacings: 1,
  minDepth: 5,
  // Spacing estimate for a cloud without a fusion merge cell (an imported cloud): median
  // nearest-neighbour distance over this many sampled points.
  spacingSampleMax: 20000,
}

// Mesh texture internals (core/products/texture/). User-facing knobs are
// TEXTURE_DEFAULTS in defaults.user.js.
// DEM and orthophoto size at Auto (core/products/rasterSize.js). A DEM keeps about one
// point per cell; past one 4,096 plane it is built in blocks, up to `demAutoMaxSide`. An
// ortho is `orthoAutoPhotoPx` photo pixels a cell, the photos then read at about native
// resolution, up to `orthoAutoMaxSide` (never coarser than its surface). Quarry, 347
// photos (2026-11-09): DEM 4,096 → 6,305 px 40 → 78 s; ortho 4,096 → 12,600 px
// 253 → 469 s, the tab at 9.1 → 13.2 GB, GeoTIFF 31 → 260 MB.
export const RASTER_TUNING = {
  // The longest side, in cells, a DEM gets at Auto. It keeps about one point per cell and
  // past one plane is built in blocks; a larger cap is finer and slower.
  demAutoMaxSide: 8192,
  // Photo pixels per orthophoto cell at Auto: 2 reads the photos at about their native
  // resolution; 1 is twice as fine each way, at four times the cells.
  orthoAutoPhotoPx: 2,
  // The longest side, in cells, an orthophoto gets at Auto (never coarser than its
  // surface).
  orthoAutoMaxSide: 16384,
  // Photos an orthophoto worker decodes ahead of the one it paints, so decoding overlaps
  // painting. More can be faster on many cores; each one in flight holds a photo in memory,
  // which comes off the photo cache.
  //
  // workers/ops/ortho.js (its cache plan), core/products/orthoVisits.js.
  orthoPhotoPrefetch: 4,
  // Spacing, in output pixels, of the grid a photo's lens and film frame are worked out on
  // when its pixels are moved into the pinhole frame (depth maps, undistorted exports);
  // pixels between the grid points are interpolated. Smaller is closer to working out
  // every pixel, and slower.
  //
  // core/products/undistort.js rowSampler. Calling the whole chain per pixel cost ~510 ns
  // a pixel on a KH-9 half frame (fiducial frame and Brown lens): 93 s a raster at
  // 19,200 px, 382 s of a 652 s depth run on CG MC (2026-12-17).
  resampleGridStep: 8,
  // How far, in pixels, an interpolated sample position may stray from the exact one
  // before its grid cell is worked out pixel by pixel instead. Larger is faster on strong
  // lenses; the sample moves at most this much.
  //
  // Checked at each cell's centre and the middle of its edges, where bilinear
  // interpolation strays most; a cell with a corner the lens model cannot place is always
  // exact.
  resampleGridTolPx: 0.005,
}

// The 2D map's Photos layer and photo ground grids (core/products/photoGrid.js).
//   gridCells     cells a side of the grid each aligned photo is cast on the ground with:
//                 its mesh follows relief and lens at this spacing, 12 → 169 rays a photo
//   heightCellPts sparse points the height surface wants per cell on average; its cell
//                 is √(area / points × this), so a median of several decides each cell
//   heightMinPts  fewer points than this leave a cell to be filled from its neighbours,
//                 so a lone stray point never sets a height
//   heightMaxSide longest side of the height surface in cells
export const PHOTO_GRID_TUNING = {
  // Cells a side of the grid each aligned photo is cast on the ground with: its mesh
  // follows relief and lens at this spacing (12 is 169 rays a photo).
  gridCells: 12,
  // Tie points the height surface wants per cell on average, so a median of several
  // decides each cell; more gives a smoother, coarser surface.
  heightCellPts: 8,
  // A cell with fewer tie points than this is filled from its neighbours, so a lone
  // stray point never sets a height.
  heightMinPts: 3,
  // The longest side of the height surface, in cells.
  heightMaxSide: 512,
}

export const TEXTURE_TUNING = {
  // Visibility z-buffer: the mesh is rasterised per view onto a grid of at most this
  // many pixels on the long side. Visibility needs occlusion, not texel detail.
  bufferSide: 1536,
  maxCandidates: 8, // best views kept per face for the view selection
  minCos: 0.1, // faces seen at more than ~84° from their normal are not candidates
  depthTolRel: 0.01, // depth-test slack as a share of depth, on top of the pixel-footprint term
  // A face no view sees whole is textured from the view that hides least of it (else
  // it would get a flat colour).
  occludedFallback: true,
  // View selection (min-sum loopy BP, Potts).
  bpIterations: 12,
  // Charts under this many faces are merged into a neighbour's photo where possible.
  minChartFaces: 12,
  bpDamping: 0.5,
  // Charts: padding texels around each chart rectangle (filled with real photo content,
  // so mipmaps don't bleed); a rectangle less than `minFill` covered by its triangles
  // and larger than `minSplitTexels` is bisected.
  padding: 2,
  minFill: 0.35,
  minSplitTexels: 1024,
  gainSamples: 65536, // faces sampled for the colour-levelling fit
  consistencyMinTol: 0.25, // photo consistency never rejects within ±28 % (log colour)
  // Seam levelling: how much a chart's colour offset is kept smooth along its edges,
  // against a seam's two sides meeting; seams far beyond the model's median seam
  // difference count as misaligned detail and pull less.
  //
  // texture/seamLevel.js; seamEpsilon is a small pull to 0.
  seamLevelling: true,
  seamSmoothWeight: 1,
  seamDelta: 2, // Cauchy scale, × the model's median seam difference
  seamEpsilon: 1e-3,
  seamChromaWeight: 0, // colour-difference offsets pull at this share of brightness (0: brightness only)
  seamMaxOffset: 40, // levels; colour differences get half
  seamMaxIterations: 2000,
  // Faces no view sees get a flat colour from a palette of cellSize² cells, the colour
  // quantised to `paletteBits` per channel.
  cellSize: 4,
  paletteBits: 5,
  grayFallback: [128, 128, 128],
  jpegQuality: 0.9, // atlas pages are stored as JPEG
  // A mesh with more open edges than this share is taken as unwelded (an STL: every
  // face its own corners) and welded first; without shared vertices every face would
  // be a chart of its own.
  weldOpenShare: 0.5,
  // GPU against CPU visibility on the first view the mesh covers enough of to judge (at
  // least gpuCheckCoverage of its grid): below gpuAgreeMin of the covered pixels agreeing,
  // the run falls back to the CPU.
  //
  // workers/ops/texture.js. Rasterisers differ by a
  // pixel along occluder edges, which weigh more among covered pixels than among all of
  // them. A view that covers less is not judged: it takes the CPU pass, and the next
  // view is checked.
  gpuAgreeMin: 0.95,
  gpuCheckCoverage: 0.02,
}

// ── Resident feature data (stores) ─────────────────────────────
// Keypoints and matches live on disk and are read per image / per pair on demand
// (utils/byteLru.js). These budgets bound the CLEAN copies kept for re-use — the open
// image tabs, the match preview, a matching run's working set. Unsaved results are
// pinned and never count against eviction. A bulk consumer (SfM input, exports,
// fingerprints) streams past the cache rather than through it. 256 MiB is ~470 images
// of 20 k keypoints, or ~33 M matches.
export const RESIDENT_TUNING = {
  // Keypoints kept in memory for re-use (MiB), read back from project storage when they
  // were let go; unsaved results never count. 256 MiB holds about 470 photos of 20,000
  // keypoints.
  keypointCacheMiB: 256,
  // Matches kept in memory for re-use (MiB), likewise; 256 MiB holds about 33 million
  // matches.
  matchCacheMiB: 256,
  // Decoded tiles of very large scans kept in each compute worker (MiB), for the windows
  // that revisit the same tiles; the pool may hold this many times its size.
  //
  // workers/rasterSource.js.
  rasterTileCacheMiB: 256,
  // One read of the matches file serves every consecutive pair inside this window (MiB):
  // larger is fewer reads, at more memory per read.
  //
  // core/features/matchStorage.js planMatchReads.
  matchReadWindowMiB: 32,
}

// Earlier versions of a project's small documents (GCPs, scale bars, sensors, camera
// positions, measurements, vector layers, workflows), kept beside the project and put
// back by Other ▸ Earlier Versions (core/documentHistory.js, utils/opfs/documents.js).
export const HISTORY_TUNING = {
  // How many earlier versions of each document are kept; the oldest goes first. Each
  // is a copy of a small file.
  versionsKept: 20,
  // A version is kept when the newest one kept is at least this old (min), so a burst of
  // edits keeps the state from before it rather than every step. Lower keeps more
  // steps, over a shorter span.
  minGapMinutes: 5,
}

// The storage forecast before a run (core/storageForecast.js): what a run will write,
// held against the space the browser reports free, for a project in browser storage.
export const STORAGE_FORECAST_TUNING = {
  // The forecast is raised by this factor before it is compared, for the files a run
  // writes beside the ones it keeps until it commits. Higher asks sooner.
  margin: 1.25,
  // Chrome reports at most about this much free (GiB) whatever the disk holds, and grants
  // more as a site writes; free space at or above it is not taken as a limit there.
  // Firefox's and Safari's reported quota is the limit itself.
  //
  // utils/projectFile.js importProjectArchive: 12.9 GB written raised the reported quota
  // from usage + 10 GiB to 23.6 GB.
  reportedFreeCapGiB: 9.5,
}

// The turntable video (components/viewers/useTurntable.js): MediaRecorder bitrate from
// the canvas size. Point clouds are all fine detail, which a low bitrate smears into
// blocks; 4 bits per pixel and second is ~8 Mbit/s for a 1920×1080 view.
export const TURNTABLE_TUNING = {
  // The video's bitrate per pixel of the view and second: point clouds are all fine
  // detail, which a low bitrate smears into blocks.
  bitsPerPixel: 4,
  // The bitrate's floor and ceiling (bit/s), whatever the view's size.
  minBitrate: 4e6,
  maxBitrate: 25e6,
  // The shortest and longest turn the recorder accepts (s).
  minSecondsPerTurn: 5,
  maxSecondsPerTurn: 600,
}

// Cloud and mesh exports (composables/exports/clouds.js): from this estimated size on,
// Chrome and Edge ask where to save before the export runs and write the file there
// (core/io/exportSize.js), instead of a download of the finished file.
export const EXPORT_TUNING = {
  // From this estimated size on (MiB), Chrome and Edge ask where to save before a cloud or
  // mesh export runs and write the file there, instead of a download of the finished
  // file held in memory.
  savePickerMinMiB: 256,
  // Export ▸ Allmaps reads each photo's IIIF info.json for its served size; a server
  // that has not answered in this long counts as not reached (the photo keeps its size).
  iiifInfoTimeoutMs: 15_000,
}

// Tools ▸ Images ▸ Image quality (core/features/imageQuality.js). The sharpness score is
// the Laplacian variance of the image resampled to `analysisMaxDim` (a fixed unit across
// cameras), over a `tiles`×`tiles` grid. The blur threshold is a user setting
// (defaults.user.js IMAGE_QUALITY_DEFAULTS.minRelative).
export const IMAGE_QUALITY_TUNING = {
  // The sharpness score is measured on each photo resampled to this long side (px), the
  // same unit across cameras.
  analysisMaxDim: 1024,
  // …over a grid of this many tiles a side, so a photo sharp only in part still scores.
  tiles: 4,
  // Luma at or above this (of 255) counts as clipped highlight, at or below
  // `underexposedLevel` as crushed shadow.
  overexposedLevel: 250,
  underexposedLevel: 5,
  // A tile needs this many valid Laplacian samples to report a variance.
  minTileSamples: 16,
  // Over- or underexposed when that share of valid pixels is clipped.
  maxClipped: 0.25,
  // Near-duplicates are found on a thumbnail of each photo this many pixels on its long
  // side. Larger tells smaller moves apart, and costs more to keep with the project.
  //
  // 40 px keeps the signature at 1.2 kB a photo (saved with the scores); a pixel is then
  // 2.5 % of the frame, so the band-pass correlation falls off over a move of about that.
  signatureDim: 40,
  // Two photos are near-duplicates when their thumbnails' fine detail correlates at least
  // this well. Lower it to also flag photos a little further apart.
  //
  // Synthetic multi-scale terrain (imageQuality.test.js): 1.00 at the same view with noise
  // and an exposure change, 0.94 after a move of 1 % of the frame, 0.78 at 2 %, 0.58 at
  // 3 %, 0.17 at 5 %: 0.8 flags moves under about 2 % of the frame, a base under about
  // 1/40 of the distance, which adds no usable intersection angle.
  duplicateSimilarity: 0.8,
  // Each photo is compared with this many photos taken after it (capture time, else
  // import order): a hovering drone's repeats come one after another.
  duplicateWindow: 8,
}

// Quality Report ▸ Sparse ▸ Not registered, and the photos a Sparse Model run left
// out (core/eval/imageStats.js unregisteredReasonKind).
export const SPARSE_REPORT_TUNING = {
  // A photo left out of the sparse model with fewer keypoints than this is said to have
  // too few to match. Raise it to blame the keypoints sooner.
  //
  // Registration needs a few dozen verified matches to photos already in the model;
  // under a few hundred keypoints a photo seldom has them.
  fewKeypoints: 300,
}

// Find GCPs ▸ Sentinel-2 (core/sentinel2.js, workers/ops/io.js fetchSentinel2Window).
export const SENTINEL2_TUNING = {
  searchLimit: 50, // scenes asked of the catalogue
  // The window read around the search area: a quarter of its larger side, at least
  // `minPad` m, and at most `maxPx` 10 m pixels a side (60 km: 3 × 6,000² 16-bit
  // reads, about 200 MB).
  padFraction: 0.25,
  minPad: 1000,
  maxPx: 6000,
  // The stretch to 8 bits: these quantiles of the valid reflectances.
  loQ: 0.005,
  hiQ: 0.995,
}

// Find GCPs ▸ Mark on a map (SearchAreaMapModal.vue, core/areaBox.js).
export const SEARCH_AREA_TUNING = {
  // The side of the box drawn around typed coordinates, km. Raise it when the
  // photos cover more ground than this around the point; the box can be redrawn by
  // hand either way.
  //
  // A drone block is usually under a kilometre across, and Find GCPs pads the area
  // by a quarter on top.
  pointBoxKm: 2,
}

// Co-register DEM ▸ Copernicus DEM (core/copernicusDem.js, workers/ops/io.js
// fetchCopDemMosaic). The box read around the DEM: a tenth of its larger side, at least
// `minPadDeg` (about 1 km), so a DEM that is shifted still lies on the reference; at most
// `maxPx` 1″ cells a side (about 180 km, a 140 MB Float32 grid).
export const COP_DEM_TUNING = {
  // The Copernicus box reaches this share of the DEM's larger side past it on each side,
  // so a DEM that is shifted still lies on the reference.
  pad: 0.1,
  // …and at least this many degrees (about 1 km).
  minPadDeg: 0.01,
  // At most this many 1″ cells a side (about 180 km, a 140 MB grid).
  maxPx: 6000,
}

// Classify Points ▸ vegetation and buildings (core/products/pointClasses.js). Lengths
// in metres. The features are computed on voxel centroids: `voxel` sets the cost (a
// dense cloud's points collapse to a few per voxel), `radius` the neighbourhood the
// covariance sees (a roof plane is flat over a metre; a canopy is not).
export const CLASSIFY_TUNING = {
  // The voxel the features are computed on (m): larger is quicker and blurs small
  // objects.
  voxel: 0.25,
  // The neighbourhood each voxel's shape is measured over (m): a roof plane is flat over
  // a metre, a canopy is not.
  radius: 1,
  // A plane: (λ2 − λ3)/λ1 at least this, λ3/λ1 at most `maxScatter`. Above that
  // scatter a voxel reads as vegetation.
  minPlanarity: 0.5,
  maxScatter: 0.06,
  // Neighbouring plane voxels join one segment when their normals agree within this.
  normalAngleDeg: 20,
  // Mean ExG (2g − r − b on chromatic coordinates) above which a voxel is green.
  greenExg: 0.06,
  // A segment whose mean |normal z| is below this is a wall (steeper than about 60°): a
  // building only beside a roof.
  wallNormalZ: 0.5,
}

// Adding photos to a project in browser storage (core/io/folderProject.js bigImportOffer):
// from this many GiB of photos in the project, counting the ones being added, WebSfM
// offers to move it to a folder on disk first, once per project and page. Keypoints,
// matches, depth maps and products come to several times the photos, and a browser may
// cap or clear its storage; a folder is bounded by the disk alone.
export const FOLDER_OFFER_TUNING = {
  // From this many GiB of photos in a project in browser storage, the ones being added
  // counted, WebSfM offers to move it to a folder on disk first (once per project and
  // page): the project's other data comes to several times the photos.
  photosGiB: 3,
}

// Import ▸ Project into this project (composables/useProjectMerge.js).
export const PROJECT_IMPORT_TUNING = {
  // Photos read and ingested at a time: the page never holds a whole project as blobs.
  photosPerBatch: 16,
}

// Adding photos, masks and reference rasters (stores/images/ingest.js, maskImport.js,
// thumbnails.js; workers/ops/io.js).
export const IMPORT_TUNING = {
  // Photos whose stored copies are looked up at a time after an import: the lookups are
  // storage round trips (~5 ms each, measured on 300 images).
  readBackConcurrency: 16,
  // TIFF transcodes in flight, bounded by pixels rather than by count. Each holds about
  // 12 bytes per pixel in the tab's own process; a file larger than the budget still
  // runs, alone. Lower it if importing large scans closes the tab.
  //
  // The decoded RGBA, its canvas and the JPEG + PNG encodes, all in the renderer process
  // (the workers share it). A batch used to transcode all its files at once: 32 Iceland 1980 scans (130 MP each) killed the renderer, and with
  // GPU canvas the overlapping readbacks failed 31 of 125 images.
  tiffTranscodePixels: 400e6,
  // The share of the tab's buffer pool a mask import may hold; image transcodes of the
  // same folder may still be running beside it.
  maskPoolShare: 0.25,
  // Thumbnails generated at a time, in their own worker.
  //
  // workers/thumbnail.worker.js.
  thumbnailConcurrency: 2,
  // Import ▸ Reference raster: the memory a conversion to a tiled COG may decode the
  // source into; a source needing more is used as it is.
  rasterConversionMiB: 512,
}

// File ▸ Save project file (utils/projectFile.js): archived files up to this size are
// read into memory once, so the archive holds the version they had when it started.
export const PROJECT_FILE_TUNING = {
  // Files up to this size (MiB) are read into memory once when a project file is saved,
  // so the archive holds the version they had when it started.
  snapshotInMemoryMiB: 64,
}

// Tools ▸ Cloud and Mesh edits (stores/reconstruction/cloudEdits.js).
export const CLOUD_EDIT_TUNING = {
  // Undo of point edits in the 3D view: at most this many steps back, holding at most
  // this many bytes of replaced points between them (the last step is always kept). On a
  // dense cloud the bytes bind first, on a small one the steps.
  //
  // core/editHistory.js. A step of a 25 M-point cloud holds ~400 MB.
  undoSteps: 10,
  undoBytes: 2 ** 30,
  // Steps of a streamed cloud keep its old octree files on disk (gigabytes for a big
  // cloud) instead of points in memory: at most this many of them.
  undoStreamedSteps: 3,
  // A crop of a streamed cloud becomes a resident one: at most this many points.
  streamedCropMaxPoints: 25_000_000,
  // From this many points the outlier filter and normals split the cloud into slabs over
  // the worker pool (each slab with a margin); below it one worker is as quick.
  splitMinPoints: 1_000_000,
  splitPointsPerWorker: 400_000,
  // From this many triangles Decimate splits an untextured mesh into blocks over the
  // workers, each taking at least splitTrianglesPerWorker.
  //
  // core/products/meshBlocks.js.
  decimateSplitMinTriangles: 500_000,
  splitTrianglesPerWorker: 250_000,
  // A streamed REFERENCE (alignment, distance) is read where the source is, at full
  // detail up to this many points, coarser beyond (the log says so).
  streamedReferenceMaxPoints: 12_000_000,
}

// Tools ▸ Georeferencing ▸ Find GCPs, the learned look (workers/ops/referenceGcps.js).
export const FIND_GCPS_TUNING = {
  // The coarse look reads both rasters at up to this many samples a side.
  coarseDim: 1536,
  // A learned look reads both rasters at up to learnedDim samples a side (a 4-band
  // orthophoto read stays inside rasterWindow's 16 M-sample budget), detects in tiles
  // of learnedTile px and gives LightGlue the strongest lightglueKeypoints of each.
  learnedDim: 2000,
  learnedTile: 1024,
  lightglueKeypoints: 2048,
  // A learned look counts when this many matches agree on one homography; lower finds
  // more and risks a wrong rotation.
  //
  // hist-sfm's minimum; wrong rotations on Rachel gave at most 8.
  learnedMinInliers: 20,
  // A part of the block without control is searched again: the block is cut into
  // gapGrid × gapGrid parts, and one without a candidate takes a sparse track up to
  // gapMaxDistance working px from a match (the usual gate is 2 px). Raise the distance to
  // fill more gaps with less exact picks; 0 turns the second search off.
  //
  // Why: a candidate needs a sparse track within a pixel or two of a verified match, and on
  // a block of tens of thousands of tracks over a large orthophoto only a small share of
  // the matches lands that close. Which parts of the block end with control is then down to
  // chance; a side without any lets the GCP-held adjustment roll the block about the rest.
  // The tile's homography carries the offset, accurate over a few pixels.
  gapGrid: 3,
  gapMaxDistance: 8,
  // The second search takes at most this many candidates from one tile: one tile is one
  // local model, and a clump of control from it pulls the block towards that model's error.
  // Raise it to take more control from a part with few tiles.
  //
  // Why: on the Iceland aerial block with edge bands the second search gave 10–20 GCPs in
  // single tiles (probe 2026-12-03 ga_edge), a few with tens of metres of height residual,
  // and the checkpoints' mean height error went from +0.15 to +2.9 m.
  gapPerTile: 3,
  // Each side of the block is searched again too where its outermost gapEdge of the block's
  // size holds no candidate, though the part behind it has control. Lower it to push control
  // closer to the edges, at the cost of a longer search; 0 checks the parts only.
  //
  // Why: a part counts as held by a candidate anywhere in it, so control a third of the way
  // in passed, and the block beyond it was extrapolated. HistoriX Iceland aerial GA (r4 ga2,
  // 2026-12-03 probe il_ga_east_gcps): the 42 automatic GCPs stopped at 639.4 km E on a block
  // to 657.8 km (21 % of its 87 km width); the checkpoints past it sagged with the distance,
  // about −1.5 m/km, to −19 m at 652 km. The parts' east third began at 629 km.
  gapEdge: 0.15,
  // A part of the block where no fine tile aligned gets gapTilesPerAxis² more tiles of
  // gapTileScale times the size, accepted from gapMinInliers inliers making up gapMinRatio
  // of the tile's matches (the first pass asks for 10 and 0.3). Raise the size or lower the
  // acceptance to find control in weak texture, at the risk of a wrong tile model there.
  gapTilesPerAxis: 2,
  gapTileScale: 2,
  gapMinInliers: 8,
  gapMinRatio: 0.2,
}

// Tools ▸ Products ▸ Co-register DEM… (core/products/demCoregistration.js).
export const COREG_TUNING = {
  // DEM cells used, on a regular sub-grid: each costs about a dozen reference samples,
  // and 20,000 pin a metre-scale shift (as Quality Report ▸ DEM vs reference).
  maxPoints: 20000,
  // Fewer cells with a reference height than this: no co-registration.
  minPoints: 200,
  // Nuth & Kääb on slopes in this range (flat ground shows no shift, cliffs are noise),
  // until the step is under `tolerance` of a cell, at most maxIterations passes.
  minSlopeDeg: 5,
  maxSlopeDeg: 45,
  maxIterations: 8,
  tolerance: 0.05,
  // The tilt fit keeps cells within this many NMAD of the median, then of the first fit.
  trimNmad: 3,
  // Points kept with a co-registered georeference, to compose it again after a refit.
  anchors: 200,
}

// Sidebar ▸ Sensors: which camera groups may hold photos of more than one camera
// (core/sensors/splitSuggestions.js).
export const SENSOR_TUNING = {
  // A new group with fewer photos than this is marked small: self-calibration frees the
  // principal point only from 10 cameras on.
  //
  // core/sfm/selfCalSchedule.js cxcyMinCams.
  splitMinImages: 10,
  // A scan batch has one exact size, so sizes a few pixels apart can be different cameras.
  // Exact sizes count when at least exactShare of the photos share theirs with
  // exactMinPhotos or more; otherwise the frames were cropped one by one, and sizes that
  // differ by less than formatTolFrac in both dimensions are one format.
  //
  // Melville: 10137, 10140 and 10141 px wide were three cameras.
  exactMinPhotos: 3,
  exactShare: 0.9,
  formatTolFrac: 0.01,
  // A roll whose median fiducial residual is this many times the rest's, and over half a
  // scan pixel, fits the group's mark layout badly.
  //
  // Melville: 171 µm against about 30.
  fiducialMisfitFactor: 3,
}

// Tools ▸ Images ▸ Detect targets ▸ AprilTag (core/sfm/tagDetect.js, workers/ops/targets.js
// detectTagsInPhoto).
export const TAG_DETECT_TUNING = {
  // The photo is searched in native tiles of `tile` px overlapping by `overlap`: a tag up
  // to `overlap` px across lies whole in the tile whose core holds its centre, and a
  // worker holds a few tile-sized buffers instead of the whole photo's.
  tile: 2048,
  overlap: 400,
  // Larger tags are found in the photo downscaled to `tile` px.
  minSide: 16,
  // Wrong bits a tag may have (tag36h11 tells codes apart by 11; 2 keeps false tags out).
  // A 4×4 ArUco dictionary reads exactly: with one bit corrected, 5 % of random patterns
  // inside a dark ring decode to some id of 4x4_50.
  //
  // tagDetect.js.
  maxHamming: 2,
  // With a model, a tag farther than max(gateMinPx, gateFrac × the photo's long side)
  // from its GCP's predicted place is not placed.
  //
  // useDetectTargets.js runTags.
  gateMinPx: 40,
  gateFrac: 0.02,
}

// Text on the photographs (core/ocr/: Masks ▸ Text and the text read from the
// photos). The detector and recogniser are PaddleOCR's PP-OCRv5 mobile models; the DB
// post-processing values are theirs (inference.yml ▸ DBPostProcess).
export const OCR_TUNING = {
  // A photograph is searched at most this many px on its long side: about 1/4 of a
  // 10,000 px film scan, where the printed data line is 20-30 px high, which the
  // detector reads best; a smaller photo is searched as it is.
  detMaxDim: 2560,
  // The detector reads tiles of `detTile` px overlapping by `detOverlap`, so a worker
  // holds one tile's activations, not the whole scan's.
  detTile: 960,
  detOverlap: 128,
  detThresh: 0.3, // probability above which a pixel is text
  detBoxThresh: 0.6, // mean probability a box needs
  unclipRatio: 1.5,
  detMinSize: 3, // px, the shorter side of a box
  detMaxCandidates: 1000,
  // A box this many times taller than wide is a line running up or down the photo.
  verticalRatio: 1.5,
  // A line cut out wider than this many px (at 48 px high) is read only so far.
  recMaxWidth: 1600,
  recBatch: 16,
}

// Masks ▸ Frame (core/maskFrame.js): finding the film frame on a scan.
export const FRAME_MASK_TUNING = {
  maxDim: 1024, // px on the long side the scan is searched at
  maxFrac: 0.25, // the frame is looked for within this share of each side
  band: 0.6, // a side's profile is the median across this middle share of the other axis
  minContrast: 0.15, // a frame darker than the photograph by less, over the scan's range, is none
  photoRun: 0.03, // the photograph begins where the profile stays bright this share of the side
  frameStart: 0.05, // the dark frame begins within this share of the edge (a scanner bed is narrower)
  groupTolerance: 0.015, // a side this share of the scan off its group's median takes the median
}

// Masks ▸ Object (core/objectMask.js): the object a capture is about, kept, the rest masked.
export const OBJECT_MASK_TUNING = {
  minShare: 0.01, // a segment smaller than this share of the photo is no object: the photo is left as it was
  maxShare: 0.95, // a segment larger took the background or the whole photo: left as it was
  minSpread: 0.02, // cameras whose viewing axes spread less (near parallel) look at no one point
  minAhead: 0.8, // the point the cameras look at must lie in front of this share of them
}

// Masks ▸ Colour and Flat areas (core/maskContent.js): masking by what a photo shows.
export const CONTENT_MASK_TUNING = {
  maxDim: 2048, // px on the long side the photo is judged at; smaller takes fine texture (asphalt) for flat
  blur: 0, // px radius of a blur before texture is measured; raise it for grainy scans
  window: 14, // px radius over which texture is averaged; larger is smoother, slower to follow edges
  smooth: 3, // px radius of the open and close that drop specks and fill pinholes
  minShare: 0.002, // islands and holes smaller than this share of the photo are dropped and filled
  maxShare: 0.9, // a photo this much masked is left as it was: the rule misfired on it
}
