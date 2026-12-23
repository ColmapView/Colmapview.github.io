// User-facing default settings — single source of truth for values a *user* can
// change from a modal. The rule (see CLAUDE.md ▸ Conventions): every knob here is
// prefilled by its modal AND used as the core fallback, so the two can never drift.
// Nothing here is a "dev-only" tuning number — those live in `tuning.js`.
//
// Pure data module: no Vue/Pinia/OPFS, so it bundles into the worker unchanged and
// core code can import it directly. Card labels and blurbs are messages (core/i18n):
// their words are in the catalogues.
import { msg } from './i18n/msg.js'

// Tie-point (feature) detection — SIFT. Mirrored by DetectFeaturesModal.vue's
// `siftSettings` ref. NOTE: the worker op (workers/ops/keypoints.js) keeps its own,
// intentionally-different fallbacks (e.g. tileSize 0 ⇒ auto-derive) — that op is the
// defensive floor, not this user-facing prefill, so the two are allowed to differ.
// Resolution/budget note (2026-07-24): these were originally set for hand-held photo
// sets and were far too conservative for the aerial + scanned-film work this app
// targets. A 10137×9600 film scan detected at 1200px throws away ~98.6% of the pixels,
// and the resulting ~6k keypoints are too few to constrain self-calibration (the CA…V
// run finished with 45 points, all 2-view). Measured cost at 5000px on that set was
// ~2.6 s/image, so the old ceiling was not buying speed that mattered. For reference,
// Metashape's defaults are full image resolution with a 40,000 key point limit.
export const DETECT_SIFT_DEFAULTS = {
  maxDim: 2400, // longest side the detector runs at (px)
  // 'absolute' ⇒ maxDim as written, for every image (the historical behaviour).
  // 'auto' ⇒ a fraction of each image's OWN native size, clamped into a per-preset
  // band whose floor IS the absolute value above — so auto can only add resolution
  // to large images, never take it away. See core/features/detectResolution.js.
  // 'scene' ⇒ By project type: 'auto' in an object project (the close-range band),
  // 'absolute' elsewhere (effectiveDimMode; the evidence is in detectResolution.js).
  // Since 2026-11-27 (audit B5) an object project detects at full size with up to 40,000
  // keypoints (DETECT_CLOSE_RANGE_BANDS, with the measurements); the same raise for every
  // project made film checkpoints worse, so aerial keeps the fixed size below.
  maxDimMode: 'scene',
  // DoG response floor (lower = more, weaker keypoints). COLMAP's 0.0067 was tried and
  // reverted (2026-10-16, HANDOVER ▸ B-full-2026-10-16): with the pair-focal estimate and
  // the registration check in, it registered at most 1–2 more cameras on full blocks,
  // was less accurate on ETH3D courtyard (6.5 → 8.9 mm) and pipes (2.9 → 17 mm), and
  // cost +40–70 % matching time.
  contrastThreshold: 0.01,
  maxKeypoints: 10000, // per-image cap (strongest kept)
  // Detect a faint image (under half the cap) again at half the contrast threshold
  // (core/features/faintRetry.js). More cameras and smaller errors on interiors and
  // plain surfaces (ETH3D office 18 → 20 of 26 cameras), for more matching time where
  // it triggers (quarry, 53 of 347 images: +31 % exhaustive). Off = one detection.
  faintRetry: true,
  tiling: 'off', // 'off' | 'on' — tiled detection for very large images
  tileSize: 1024, // max tile edge (px) when tiling is on
  overlap: 64, // min tile overlap (px); kept keypoints sit ≥ overlap/2 from a cut
}

// Tie-point detection — SuperPoint (no contrast knob; learned threshold is baked in).
// Mirrored by DetectFeaturesModal.vue's `superpointSettings` ref.
export const DETECT_SUPERPOINT_DEFAULTS = {
  maxDim: 1600, // raised with SIFT's, but far less: the cap below binds first
  maxDimMode: 'absolute', // see DETECT_SIFT_DEFAULTS.maxDimMode
  maxKeypoints: 2048, // LightGlue attention is O(N²) — 2048 is the usual sweet spot
  tiling: 'off',
  tileSize: 1024,
  overlap: 64,
}

// Detection quality presets (deltas over the per-detector defaults; medium ≡ defaults).
// One shared card set (meta), two delta maps — the modal applies whichever matches the
// active detector. Only resolution + keypoint budget vary (contrast too for SIFT).
// Brute-force matching is O(Na·Nb), so the keypoint cap costs quadratically at the
// NEXT stage — that, not detection time, is what bounds the Detailed preset.
export const DETECT_SIFT_PRESETS = {
  low: { maxDim: 1400, maxKeypoints: 5000, contrastThreshold: 0.02 },
  medium: {},
  high: { maxDim: 4000, maxKeypoints: 25000, contrastThreshold: 0.005 },
}
// SuperPoint is capped much lower on purpose: LightGlue's attention is O(N²) in
// keypoints, so its budget is a hard constraint rather than a speed/quality dial.
export const DETECT_SUPERPOINT_PRESETS = {
  low: { maxDim: 1200, maxKeypoints: 1024 },
  medium: {},
  high: { maxDim: 2400, maxKeypoints: 4096 },
}
// Tie-point detection — DISK (learned, Apache-2.0; pairs with its own LightGlue).
// Lower resolution than SuperPoint: DISK's U-Net keeps 128 feature channels at FULL
// input resolution (SuperPoint downsamples 8× first), so memory per pixel is far
// higher. 1024 px is the resolution DISK and LightGlue were evaluated at.
export const DETECT_DISK_DEFAULTS = {
  maxDim: 1024,
  maxDimMode: 'absolute',
  maxKeypoints: 2048, // same LightGlue O(N²) budget as SuperPoint
  tiling: 'off',
  tileSize: 1024,
  overlap: 64,
}
export const DETECT_DISK_PRESETS = {
  low: { maxDim: 768, maxKeypoints: 1024 },
  medium: {},
  high: { maxDim: 1600, maxKeypoints: 4096 },
}
// Tie-point detection — ALIKED (learned, BSD-3-Clause; pairs with its own LightGlue).
// Same memory profile as DISK: 128 feature channels at FULL input resolution. 1024 px
// is the resolution cvg/LightGlue resizes ALIKED's input to.
export const DETECT_ALIKED_DEFAULTS = {
  maxDim: 1024,
  maxDimMode: 'absolute',
  maxKeypoints: 2048, // same LightGlue O(N²) budget as SuperPoint
  tiling: 'off',
  tileSize: 1024,
  overlap: 64,
}
export const DETECT_ALIKED_PRESETS = {
  low: { maxDim: 768, maxKeypoints: 1024 },
  medium: {},
  high: { maxDim: 1600, maxKeypoints: 4096 },
}
// Per-detector lookup, so callers never branch on a detector id.
export const DETECT_DEFAULTS_BY_DETECTOR = {
  sift: DETECT_SIFT_DEFAULTS,
  superpoint: DETECT_SUPERPOINT_DEFAULTS,
  disk: DETECT_DISK_DEFAULTS,
  aliked: DETECT_ALIKED_DEFAULTS,
}
export const DETECT_PRESETS_BY_DETECTOR = {
  sift: DETECT_SIFT_PRESETS,
  superpoint: DETECT_SUPERPOINT_PRESETS,
  disk: DETECT_DISK_PRESETS,
  aliked: DETECT_ALIKED_PRESETS,
}
export const DETECT_PRESET_META = ['low', 'medium', 'high'].map((id) => ({
  id,
  label: msg(`detectFeatures.preset.${id}.label`),
  blurb: msg(`detectFeatures.preset.${id}.blurb`),
}))

// Tie-point matching (crates/matching via useMatchesStore). Mirrored by
// MatchFeaturesModal.vue's `settings` ref. Internal-only match knobs (not shown to the
// user) live in tuning.js ▸ MATCH_TUNING.
export const MATCH_DEFAULTS = {
  // Lowe ratio test. 0.8 = COLMAP's default. Measured five times against 0.75 (HANDOVER
  // ▸ B-bench, B-match-gpu): +5 % ≥3-view points on South Building at unchanged error,
  // and eagle registers 43/44 cameras at 0.8 but 29/44 at 0.75.
  ratioThreshold: 0.8,
  // Mutual-nearest-neighbour cross-check. ON by default (COLMAP parity): without it a
  // brute-force pass is one-directional, so many A keypoints may claim the SAME B
  // keypoint. Those many-to-one putatives (a) inflate the raw count and depress every
  // pair's inlier ratio, and (b) let F-RANSAC fit a degenerate model through a pencil of
  // epipolar lines — the signature the `inlierSpread` gate then rejects as "positional
  // collapse" (always A-side-full / B-side-collapsed, never the reverse: see the
  // 2026-07-17 building baseline). Cross-check removes the cause rather than the symptom.
  crossCheck: true,
  // Drop putatives that sit at (almost) the same pixel in both images (Metashape's
  // "filter stationary points"): fiducials, frame and data strip, reseau crosses,
  // scanner dust — fixed to the camera, not the scene (core/features/stationary.js).
  // Off by default while it is measured; tolerance in tuning.js ▸ stationaryTolPct.
  filterStationary: false,
  minMatches: 15, // min surviving matches to keep a pair
  geometricVerification: true, // run F-RANSAC verification
  // F-RANSAC inlier threshold, in **detection pixels** — i.e. at the resolution the
  // keypoints were measured at, not at native image resolution. useMatchesStore
  // resolves it per pair via core/scaleContext.js (× the coarser image's 1/scale).
  // A set detected at full resolution is unaffected; a film scan detected at ¼ gets
  // a gate 4× wider in native px, which is what keeps it above the measurement
  // quantum instead of below it. See scaleContext.js for the full argument.
  ransacThreshPx: 2.0,
  // Reject pairs whose inlier fraction is below this. COLMAP has no ratio gate at all
  // (only min_num_inliers=15) and verifies ~3× more pairs on the building set — that tail
  // of 15–40-inlier pairs is what carries its 3.6 mean track length vs our 2.6. 0.15 keeps
  // a guard against the ~0.06 spurious fits while re-admitting the tail.
  minInlierRatio: 0.15,
  // F-RANSAC sample cap. Uniform sampling stops once a clean sample is 99 % certain (a
  // few dozen draws on a pair with geometry); a pair without uses the whole cap
  // (crates/matching ransac_fundamental_ordered). The cap is COLMAP's.
  maxIters: 10000,
  // Robust estimator for the F (and H-vs-F) fit: 'ransac' — inlier count + local
  // optimisation — or 'magsac' — MAGSAC++ (σ-marginalised loss, IRLS polish;
  // crates/matching/src/magsac.rs). Inliers are within ransacThreshPx either way.
  verifier: 'ransac',
  preselectMethod: 'position', // preselect: 'position' (nearest cameras) | 'footprint' (ground overlap)
  maxNeighbors: 10, // preselect (position): k-nearest cameras to consider per image
  minOverlap: 30, // preselect (footprint): min ground-overlap % (of the smaller footprint) to keep a pair
  sequentialOverlap: 10, // sequential: match each image to the next N capture-order images
  sequentialLoopClosure: false, // circular sequence: also connect its end back to its start
  // Sequential: also match each image with the few images that look most like it
  // (core/features/retrieval.js; how many: tuning.js ▸ RETRIEVAL_TUNING.revisitNeighbors),
  // so a second pass over the same place joins the first. On by default: South Building
  // (two laps) registered 85/128 cameras without it and 128/128 with it, for 131 more
  // pairs (11 %) and 7 s.
  sequentialRevisits: true,
  // Similar images: match each image with this many of the images that look most like it
  // (core/features/retrieval.js); a pair is kept when either image chose the other.
  retrievalNeighbors: 20,
  lgMaxKeypoints: 2048, // per-image cap fed to LightGlue (plain path)
  lgTiled: false, // coarse-to-fine tiled guided matching (full density)
  // FlexGlue's depth: 'full' (9 transformer layers) | 'fast' (5: a third faster, a few
  // percent fewer correct matches; exp/2026-12-18-flexglue-probe).
  fgDepth: 'full',
  lgTileBudget: 2048, // max keypoints per tile side when tiled (attention budget)
  subsetGate: true, // cheap coarse pre-test to skip non-overlapping pairs
  // MINIMUM spatially-uniform keypoints per image in the pre-test. The actual
  // sample is sized per pair from the real keypoint counts
  // (core/features/subsetGate.js resolveSubsetGateSize) so the sampling *fraction*
  // — and therefore the meaning of subsetGateThreshold below — stays constant.
  // A fixed size makes the gate ~1/N more severe as keypoint counts rise; at the
  // Detailed detection preset a fixed 200 would veto nearly every pair.
  subsetGateSize: 200,
  // Min subset putatives required to run the full match. Only meaningful together
  // with a stable sampling fraction (see subsetGateSize) — this is a count drawn
  // from a sample, not from the full keypoint sets.
  subsetGateThreshold: 8,
  // When matching leaves the block in pieces, match the most promising pairs between
  // each piece and the main block again with looser gates (core/features/bridgeRepair.js;
  // limits in tuning.js ▸ bridge*).
  repairSplits: true,
  // When pieces are still apart after that, detect their photos again at full size with
  // their partners in the main block, and match their pairs again: only for SIFT photos
  // detected well under their size (core/features/gapRedetect.js; tuning.js ▸ gap*).
  gapRedetect: true,
  // When pieces are still apart and their features are learned (SuperPoint, DISK, ALIKED:
  // they match only photos turned within about ±15°), look for photos turned against the
  // main block — flights in opposite directions — and detect them again turned
  // (core/features/turnSearch.js; tuning.js ▸ turn*).
  turnSearch: true,
  // Keep the result of every pair already matched and match only the others: what adding
  // photos to a matched project needs. The dialog turns it on by itself when some images
  // with features are in no pair yet (stepEffects/match.js onlyNewPairsDefault).
  onlyNewPairs: false,
}
// Matching quality presets — tune the geometric-verification strictness (deltas over
// the defaults; medium ≡ defaults). Strategy/matcher are separate primary choices, not
// preset-controlled. ratioThreshold is inert on the LightGlue path (no ratio test there).
export const MATCH_PRESETS = {
  low: { ratioThreshold: 0.85, minInlierRatio: 0.1 },
  medium: {},
  high: { ratioThreshold: 0.75, minInlierRatio: 0.25 },
}
export const MATCH_PRESET_META = ['low', 'medium', 'high'].map((id) => ({
  id,
  label: msg(`matchFeatures.preset.${id}.label`),
  blurb: msg(`matchFeatures.preset.${id}.blurb`),
}))

// Sparse reconstruction (crates/reconstruction via core/sfm/sfm.js).
// Mirrored by ReconstructModal.vue's `settings` ref.
export const RECONSTRUCT_DEFAULTS = {
  minMatchesForRegistration: 20, // min correspondences to a registered image to try PnP
  // Reprojection inlier threshold, in **detection pixels** (see ransacThreshPx).
  // core/sfm/sfm.js resolves it once per run against the set's median detection
  // scale and hands the native-px value to the PnP gates, interim BA and the track
  // filter. RECONSTRUCT_PRESETS below patch it in the same detect-px unit.
  reprjThreshold: 4.0,
  baIterations: 30, // bundle-adjustment iterations
  // BA self-calibration: 'auto' | 'none' | 'f' | 'f,cxcy' | 'f,k1' | …. 'auto' (the
  // default) decides per camera group (core/sfm/runRecord.js autoSelfCalRule): a group
  // with a calibrated lens keeps it; the others solve focal + k1 during registration and
  // more terms (k2, principal point and decentring, k3) as the model grows, each gate
  // counted on the group's own photos (selfCalSchedule.js, selfCalHolds.js). Every
  // group calibrated, or film corrected through its reseau: nothing is solved. The
  // Sensors table's Fixed ticks hold their terms in every mode.
  refineIntrinsics: 'auto',
  // 'off' | 'on': estimate each camera group's rolling-shutter readout time in bundle
  // adjustment, the cameras' motion taken from their capture times (core/sfm/
  // rollingShutter.js). On: a DJI Mavic Air 2 block with 5 RTK GCPs left out in turn
  // (CHANGELOG ▸ Rolling shutter on) gained 4.5× in horizontal checkpoint error. It acts
  // only on photos with capture times and neighbours in time, and the readout is kept
  // only when it lowers the reprojection error and stays a physical time (SFM_TUNING
  // rollingShutterMinGain, rollingShutterMaxTauS; bundleSession.js readout trial).
  rollingShutter: 'on',
  // 'on' | 'off': remove the atmospheric refraction from each photo once GCPs or camera
  // positions place the model (core/sfm/refraction.js), per ray against the vertical, so
  // oblique photos are right to the horizon. Drone photos are left as they are
  // (SFM_TUNING refractionMinShiftPx). A setting, not always on: on a film block with its
  // lens held fixed it uncovered another, opposite error and bent the block further past
  // its control (CHANGELOG ▸ Atmospheric refraction); with self-calibration it changed
  // nothing measured.
  atmosphericRefraction: 'on',
  // 'on' | 'off': a multispectral camera's photos of one trigger share one pose, each
  // band at its lens offset (core/sfm/rigModel.js). Acts only on band photos (MicaSense);
  // the lenses are rigidly mounted, so a pose per band photo only adds unknowns.
  cameraRig: 'on',
  // 'off' | 'on': once the photos are placed, each verified pair searches its free
  // keypoints again along the stretch of the epipolar line their neighbours' depths
  // allow (core/sfm/epipolarGuided.js), for the matches look-alike features hid from
  // matching. A setting, not always on: on the SfM gate it lowered the median camera
  // error on three sets (−6 to −10 %), left one as it was and raised it slightly on three
  // (+1 to +4 %), for about half again the SfM time.
  guidedMatching: 'off',
}

// Products ▸ Reflectance map (core/products/reflectanceMap.js): a multispectral camera's
// bands on the DEM, in reflectance.
export const REFLECTANCE_DEFAULTS = {
  // 'auto' | 'panel+dls' | 'panel' | 'dls' | 'radiance': how radiance becomes
  // reflectance. Auto takes the panel and the sun sensor together where both exist
  // (the panel sets the scale, the sun sensor follows the light through the flight).
  calibration: 'auto',
  // Cell size in the DEM's units; 0 = the reference band's own ground pixel.
  gsd: 0,
}

// Quality presets (WS5): per-modal deltas OVER the defaults above, so `medium` ≡ the
// defaults (empty delta) and the single-source-of-truth contract is preserved. A modal's
// PresetCards applies `{ ...DEFAULTS, ...PRESET[id] }`; editing any field afterwards
// flips the selector to 'custom'. Values are UI units (same as the defaults they patch).
export const RECONSTRUCT_PRESETS = {
  low: { baIterations: 15, reprjThreshold: 6.0 }, // fast: fewer BA iters, looser gate
  medium: {}, // = RECONSTRUCT_DEFAULTS
  high: { baIterations: 60, reprjThreshold: 3.0 }, // thorough: more iters, tighter gate
}
// Card metadata for the PresetCards hero (label + one-line "what you get"). Ordered.
// Kept beside the deltas so a preset's copy and its values live together.
export const RECONSTRUCT_PRESET_META = ['low', 'medium', 'high'].map((id) => ({
  id,
  label: msg(`sparse.preset.${id}.label`),
  blurb: msg(`sparse.preset.${id}.blurb`),
}))

// Dense — Stage A depth maps (PatchMatch MVS). Mirrored by DepthMapsModal.vue.
// NOTE: values here are UI units; the modal's run() transforms some before dispatch
// (filterRelTol is a %, ÷100 on run; maxDim/bestK null ⇒ store/worker auto-derive).
export const DEPTHMAP_DEFAULTS = {
  quality: 'medium', // low = ⅛, medium = ¼, high = ½, ultra = full native
  maxDim: null, // advanced override; null ⇒ derive from quality
  // Source views per image and PatchMatch sweeps: 6 → 10 and 3 → 5 on 2026-10-25. ETH3D
  // (six scenes, from the ground-truth cameras, ETH3D's own evaluator) mean F1 @2 cm
  // 53.6 → 56.4, every scene better (office 37.8 → 43.0); the 11×11 window
  // and a larger best-K did not help. Depth time: GPU +9 % (Aukerman 42), CPU 2.2×.
  maxSources: 10, // source views per image
  window: 3, // ZNCC half-window (7×7)
  iterations: 5, // PatchMatch sweeps
  // The PatchMatch method: 'full' = ACMH view selection, then ACMP's planar prior and
  // geometric-consistency pass (Xu & Tao 2019, 2020); 'fast' = best-K, one pass; 'auto' =
  // full on the GPU, fast on the CPU (core/dense/depthMap.js resolveDepthMethod). ETH3D
  // (six scenes, ETH3D's own evaluator, Medium, F1 @2 cm, object defaults): fast 62.0,
  // full 66.2, every scene better; depth time ~2.2–3× on the GPU, more on the CPU
  // (2026-10-26).
  method: 'auto',
  bestK: null, // advanced override; null ⇒ auto per image
  speckleFilter: true, // median/speckle cleanup on each depth map
  filterRelTol: 10, // speckle relative tolerance, % (÷100 on run)
  // ── Cross-view geometric consistency (COLMAP's filter pass; mvs.js
  // filterDepthMapsGeometric). Runs once after all maps exist and zeroes rejected
  // pixels in the maps themselves, so the orthophoto (which reuses them as a
  // z-buffer) is cleaned too. This is the filter that removes sky/vegetation
  // freckles — the photometric gates below cannot: a bush has genuinely high NCC.
  geomConsistency: true, // enable the cross-view check
  maxGeomCost: 1.0, // max forward–backward reprojection error (px) to call a view consistent
  // Min other views that must agree to keep a pixel; null = auto by the project's scene
  // type (DEPTHMAP_MIN_CONSISTENT_AUTO). One view on close range: ETH3D (six scenes, ETH3D's
  // own evaluator, F1 @2 cm) 57.1 → 62.0, every scene better (office 43.2 → 55.2), the
  // clouds far more complete for −1…−11 pt accuracy. Two on aerial blocks: on a 42-image
  // block one view let ~12 % of the extra points sit far off the surface (no aerial
  // ground truth to settle it, 2026-10-26).
  minConsistent: null,
  minGeomAngleDeg: 3.0, // a view only counts if it sees the point at ≥ this parallax (COLMAP's
  // filter_min_triangulation_angle) — near-duplicate views can't vouch for sky
  minNcc: 0.1, // absolute per-pixel ZNCC floor (drops cost > 1 − minNcc)
  // Keep a saved depth map whose camera and settings are unchanged (core/dense/
  // depthReuse.js): after Add to the model ▸ Fixed only the new images' maps are
  // computed, and the check across views runs over all of them. Off computes every map.
  keepMaps: true,
}
// "auto" consistent views (DEPTHMAP_DEFAULTS.minConsistent null) by project scene type.
export const DEPTHMAP_MIN_CONSISTENT_AUTO = { object: 1, aerial: 2 }

// Depth-map quality cards. Unlike the other presets these are NOT deltas — `quality` is
// itself a first-class setting the store resolves to a working resolution; the cards are
// a nicer picker over its four values (there is no "custom" quality).
export const DEPTHMAP_QUALITY_META = ['low', 'medium', 'high', 'ultra'].map((id) => ({
  id,
  label: msg(`depthMaps.quality.${id}.label`),
  blurb: msg(`depthMaps.quality.${id}.blurb`),
}))

// Dense — Stage B fusion (fuseDepthMaps). Mirrored by DenseModal.vue.
// UI units: depthTolPct is a %, ÷100 on run; in `auto` mode the modal sends null for
// minViews/maxCost and fusion picks them (minViews from the map count, maxCost below).
export const DENSE_FUSE_DEFAULTS = {
  auto: true, // fusion picks minViews (from the map count) and maxCost (below)
  minViews: 2, // manual cross-view consistency count (when not auto)
  depthTolPct: 1.0, // manual depth agreement tolerance, % of depth
  // Per-pixel cost gate (1 − ZNCC; also what `auto` uses). A loose backstop: the depth
  // maps' cross-view filter has already applied an absolute ZNCC floor, and a tighter
  // gate only removed true surface — 0.8 vs the old adaptive p70 (≈ 0.3): ETH3D mean
  // F1 @2 cm 52.6 → 58.9, accuracy unchanged on all 13 scenes; 0.8 and 1.0 score alike.
  maxCost: 0.8,
  step: 1, // fusion pixel stride (full res; spatial merge dedupes overlap)
  // ── Geometric outlier filters (WS4; 0 disables each) ──
  minTriAngleDeg: 2.0, // min triangulation angle between the reference and an agreeing
  // view — kills sky/haze pixels that only "agree" at ~0° parallax
  maxIncidenceDeg: 80, // max angle between the surface normal and the viewing ray —
  // thins edge-on vegetation shells (0/90 disables; fallback normals inert)
  removeIsolated: true, // drop low-support voxel cells with too few occupied neighbours
  // Where a kept point sits: 'mean' at the mean depth of its own map and the views that
  // agree with it (the views' noise averages out, as in COLMAP's fusion), 'own' at its
  // own map's depth, 'auto' by the project's scene type (DENSE_POSITION_AUTO). A
  // trade-off: on a flat aerial block the mean cut the scatter 5.1 → 4.0 cm (within
  // 10 cm of the LiDAR 92.9 → 97.4 %), on close-range scenes it lowered F1 @2 cm by
  // 0.17 on average, 2026-11-10.
  position: 'auto',
  // Output: add the new product beside the others as the main one (false), or put it
  // in place of the main one (true). Off, so a rebuild never loses a result by default.
  replaceMain: false,
}
// What an 'auto' Point position resolves to, by project scene type (an unknown type
// gets the aerial value, as DEPTHMAP_MIN_CONSISTENT_AUTO).
export const DENSE_POSITION_AUTO = { object: 'own', aerial: 'mean' }
// Dense quality cards: point density by the sample step (deltas; high ≡ the defaults,
// every pixel). A step of n keeps about 1/n² of the points.
export const DENSE_FUSE_PRESETS = {
  low: { step: 4 },
  medium: { step: 2 },
  high: {},
}
export const DENSE_FUSE_PRESET_META = ['low', 'medium', 'high'].map((id) => ({
  id,
  label: msg(`dense.preset.${id}.label`),
  blurb: msg(`dense.preset.${id}.blurb`),
}))

// Accuracies a reference record gets when its source gives none. They weight it in the
// bundle adjustment, and the Reference and GCP tables show and edit them per row.
export const REFERENCE_ACCURACY_DEFAULTS = {
  // Photo GPS and attitude from EXIF/XMP (core/io/exifPose.js): consumer GNSS is metres
  // off, and worse in height.
  exifHorizontalM: 10,
  exifVerticalM: 20,
  exifOrientationDeg: 5,
  // A DJI RTK photo whose epoch was not fixed (`RtkFlag` 34 float, 16 single; 50 fixed)
  // still writes its RtkStd*, often centimetres: its σ is at least these (metres), so a
  // float or single fix is neither weighted nor counted survey grade as a fixed one.
  rtkFloatHorizontalM: 0.3,
  rtkFloatVerticalM: 0.5,
  rtkSingleHorizontalM: 2,
  rtkSingleVerticalM: 4,
  // A camera position or orientation whose source gives no accuracy, such as a
  // reference file without accuracy columns (stores/usePosesStore.js); in project units.
  positionM: 5,
  orientationDeg: 2,
  // A GCP marker in a photo, in pixels (stores/useGcpsStore.js). Ground coordinates
  // have no default accuracy: it must be declared.
  markerPx: 1,
}

// Reconstruct ▸ Find GCPs (composables/useFindGcps.js, FindGcpsModal.vue).
export const FIND_GCPS_DEFAULTS = {
  matcher: 'auto', // 'auto' (SuperPoint if installed, else DISK) | 'disk' | 'superpoint' | 'sift' | 'terrain'
  // Candidates proposed, spread over the block (a √n × √n grid first). The georeference's
  // tilt is pinned by the candidates' heights, each a few metres off on steep rock: on
  // Rachel Glacier 30 left the DEM 2.8 m high after moving the control onto REMA, 90 0.7 m.
  candidates: 90,
}

// Find GCPs ▸ Sentinel-2 (Sentinel2Modal.vue, core/sentinel2.js).
export const SENTINEL2_DEFAULTS = {
  maxCloud: 20, // % cloud over the whole scene, as the catalogue states it
  from: '', // ISO date or '' (any)
  to: '',
  // σ XY declared on the fetched raster, metres: Sentinel-2's geolocation is about
  // 11–12.5 m CE95 (σ ≈ 5 m) before refinement against ESA's Global Reference Image,
  // plus a fraction of a 10 m pixel of matching error.
  horizontalAccuracy: 8,
}

// DEM (core/products/dem.js). Mirrored by DemModal.vue; gsd 0 ⇒ worker auto-suggests.
export const DEM_DEFAULTS = {
  crs: 'local', // 'local' | 'project'
  // Points ▸ Classes…: LAS codes; high vegetation alone gives the canopy's top surface,
  // which minus the DTM is a canopy height model.
  classes: [5],
  // The raster size: by cell size or by pixels on the longer side (the dialog shows one
  // field); a set gsd wins over longSide, and both 0 = auto (core/products/rasterSize.js).
  sizeBy: 'gsd', // 'gsd' | 'px'
  gsd: 0, // ground sample distance; 0 = auto (√(area/n))
  longSide: 0, // cells on the longer side; 0 = auto
  // 'median' | 'max' (top surface) | 'mean' | 'min'. Median by default: in a cell on a
  // slope `max` takes the cell's top edge — +14 m on Rachel Glacier's rock at 20 m
  // cells (NMAD 8.2 vs 5.9 m) — while on flat Casa Grande all four agree within 0.1 m.
  aggregate: 'median',
  fillMethod: 'idw', // 'none' | 'nearest' | 'idw'
  fillRadius: 2, // IDW hole-fill radius (cells); 0 = none
  extent: 'core', // 'core' = the cloud's dense footprint (dem.js coreExtent) | 'all' = raw min/max
  points: 'all', // 'all' (DSM) | 'ground' = only LAS class 2 of a classified cloud (DTM) | 'classes' (above)
  fillHoles: false, // also interpolate every enclosed nodata area (under removed buildings)
  // Output: add the new product beside the others as the main one (false), or put it
  // in place of the main one (true). Off, so a rebuild never loses a result by default.
  replaceMain: false,
}

// Reseau crosses (Tools ▸ Images ▾ ▸ Detect reseau, SAT-5): the KH-9 mapping camera's
// 1 cm grid of crosses. Film size comes from the scans (image size × scan pitch).
export const RESEAU_DEFAULTS = {
  spacingMm: 10, // cross spacing on the film
  armMm: 0.5, // half-length of a cross arm
  widthMm: 0.03, // line width
}

// Split panoramic strips (core/sfm/panoramic.js). Mirrored by PanoramicModal.vue.
export const PANORAMIC_DEFAULTS = {
  segments: 0, // segments per strip; 0 = near-square (one per strip height of scan)
  overlapPct: 10, // added to each side of a segment, as a % of its share of the scan
  removeStrips: true,
}

// Orthophoto (core/products/ortho.js). Mirrored by OrthoModal.vue.
// UI units: depthTolRel is a %, ÷100 on run; maxCost 0 ⇒ Infinity (no gate).
export const ORTHO_DEFAULTS = {
  // Which surface supplies the height per ground cell (core/products/surface.js).
  // 'dem' reuses the built DEM (and its frame); 'mesh' rasterises the mesh cloud
  // (watertight ⇒ no holes); 'plane' fits a plane through the cloud (flat scenes).
  surface: 'dem',
  crs: 'local', // frame for a mesh/plane surface; 'dem' reuses the DEM's frame
  sizeBy: 'gsd', // 'gsd' | 'px', as DEM_DEFAULTS
  gsd: 0, // ortho cell size; 0 = the surface's own (auto) resolution
  longSide: 0, // cells on the longer side; 0 = auto
  // 'mosaic' (one photo per area, seamlines, gains, seam blending) |
  // 'best' (lowest matching cost per cell) | 'average' (every visible view).
  blend: 'mosaic',
  // mosaic: where the seams run — 'graphcut' (min cut over colour difference + nadir
  // cost, so seams avoid buildings and trees) | 'nadir' (each cell's most nadir photo).
  seamline: 'graphcut',
  // mosaic: how seams are hidden — 'multiband' (Laplacian pyramid, 5 bands) |
  // 'feather' (linear cross-fade over seamWidth).
  seamBlend: 'multiband',
  colourBalance: true, // mosaic: per-image gains over the overlaps (Brown & Lowe)
  seamWidth: 1, // mosaic + feather: seam band, % of the ortho's short side; 0 = hard seams
  depthTolRel: 2, // occlusion tolerance, % of depth
  maxCost: 0, // 0 = no cost gate; else drop matches above this cost
  fillMethod: 'idw', // colour interpolation: 'none' | 'nearest' | 'idw'
  fillRadius: 2, // fill unsampled pixels inside the chosen surface (cells)
  extent: 'core', // mesh/plane surface extent, as DEM_DEFAULTS.extent; 'dem' follows the DEM grid
  // Output: add the new product beside the others as the main one (false), or put it
  // in place of the main one (true). Off, so a rebuild never loses a result by default.
  replaceMain: false,
}
// Orthophoto quality cards: the mosaic's seamlines and seam blending, its cost lever
// (deltas; medium ≡ defaults). Quarry-80 (METHODS §8.4): nadir + feather 68 s, graph
// cut + multiband 116 s; graph cut keeps seams off roofs, multiband ~7 % more detail.
export const ORTHO_PRESETS = {
  low: { seamline: 'nadir', seamBlend: 'feather' },
  medium: {},
}
export const ORTHO_PRESET_META = ['low', 'medium'].map((id) => ({
  id,
  label: msg(`raster.ortho.preset.${id}.label`),
  blurb: msg(`raster.ortho.preset.${id}.blurb`),
}))

// Product export (core/products/exporters.js + geotiff.js). Mirrored by ExportModal.vue.
// `format` is not here — it's chosen dynamically per export kind in the modal.
export const EXPORT_DEFAULTS = {
  includeColor: true, // point cloud RGB
  includeTracks: true, // model tracks
  nodata: -9999, // DEM no-data sentinel
  compression: 'none', // DEM/ortho GeoTIFF: 'none' | 'deflate'
  applyGeoref: true, // cloud: transform into the project CRS when a georef fit exists
  downsampleCell: 0, // cloud: voxel downsample cell in world units; 0 = off
  insideRegion: false, // cloud: write only the points inside the reconstruction Region
  meshTriangles: 0, // mesh: reduce to this many triangles for the file (decimation); 0 = keep all
  jpegQuality: 0.9, // ortho JPEG quality (0–1)
  // Ortho MBTiles / XYZ tiles: 'png' (transparent edges, larger), 'jpeg' (smaller, white
  // edges) or 'webp' (both, for newer viewers). PNG reads everywhere.
  tileFormat: 'png',
  // Ortho GeoTIFF / PNG: transparent empty pixels (an alpha band), or, unticked, three
  // bands with empty pixels at `orthoNodata` (0–255; a JPEG always uses it).
  orthoAlpha: true,
  orthoNodata: 0,
  // DEM/ortho on another grid (core/products/warp.js): 'product' = as built, 'other' =
  // reprojected to the CRS picked in the dialog; the cell size in the output CRS's units
  // (0 = as built); how cells are resampled.
  rasterCrs: 'product', // 'product' | 'other'
  cellSize: 0,
  snapGrid: false, // the corner on whole multiples of the cell size
  // DEM heights: 'product' = as built, else a core/verticalDatum.js id to convert into.
  heightDatum: 'product',
  resampling: 'bilinear', // 'bilinear' | 'nearest'
  // DEM / orthophoto: a STAC Item (core/products/stacItem.js) beside a one-file export.
  stac: false,
  // Saved measurements as GeoJSON (core/products/measurementExport.js): 'project' =
  // the project CRS in the legacy `crs` member, heights kept; 'wgs84' = RFC 7946.
  measurementCoords: 'project',
  // 3D Tiles (core/products/tiles3d.js). `tiling` null = by size: a hierarchy of
  // tiles ('lod') from these sizes up, else one tile ('single'). A mesh's tiles hold
  // up to `tileTriangles` triangles each (about 1–2 MB of glTF).
  tiling: null,
  tilesLodMinPoints: 1_000_000,
  tilesLodMinTriangles: 250_000,
  tileTriangles: 65_536,
  // Undistorted images (COLMAP image_undistorter parity).
  // `mode` 'crop' keeps only the region every output pixel of which samples inside
  // the source — the alternative leaves a clamped-edge smear a downstream matcher
  // reads as real content. `undistortMaxDim` 0 = native resolution.
  undistortMode: 'crop', // 'crop' | 'full'
  undistortQuality: 0.92, // JPEG quality; above the ortho default since these feed MVS
  undistortMaxDim: 0,
  // Camera poses (Export ▸ Camera Poses): the omega/phi/kappa columns, and the
  // accuracy columns (imported poses only; estimated ones have none).
  poseOrientation: true,
  poseAccuracy: true,
  // Camera poses and vector layers as GeoJSON: 'project' = the project CRS in the
  // legacy `crs` member; 'wgs84' = longitude/latitude (RFC 7946).
  geoJsonCoords: 'project',
  // Matches: 'matches' = every pair with its keypoint index pairs; 'pairs' = the pair
  // list with its counts alone.
  matchContent: 'matches',
  // Allmaps (core/io/allmaps.js): each photo's IIIF image address, {name} standing for
  // its file name and {stem} for the name without its extension; the IIIF Image API
  // version the server speaks (2 or 3).
  iiifTemplate: '',
  iiifVersion: 2,
}

// Point-cloud / mesh import (ImportCloudModal.vue → useReconstructionStore.importCloud).
// Coordinates import verbatim into the current frame — no CRS reprojection.
export const IMPORT_CLOUD_DEFAULTS = {
  unitScale: 1, // multiply coordinates: 1 = m, 0.01 = cm, 0.001 = mm source units
  swapYZ: false, // Y-up source (many mesh tools) → Z-up
  subsampleCell: 0, // voxel subsample cell in world units after scaling; 0 = off
}

// Video import (ImportVideoModal.vue → core/io/videoFrames.js): which frames of a
// video become images, and how they are stored.
export const VIDEO_IMPORT_DEFAULTS = {
  mode: 'auto', // 'auto' (spaced by motion, sharpest kept) | 'interval'
  every: 1, // interval: one frame every `every` `unit`
  unit: 'seconds', // interval: 'seconds' | 'frames'
  // Auto: consecutive frames share about this much of the view (% of the frame
  // width). 80 % keeps every point in ~5 frames, plenty for sequential matching
  // with its 10-image window.
  overlap: 80,
  maxFrames: 200, // auto: the spacing widens until the count fits
  minSharpness: 0.5, // auto: blurry below this × the median sharpness of nearby moments
  format: 'jpeg', // 'jpeg' | 'png' (lossless, ~5× larger)
  jpegQuality: 0.95, // the frames are already compressed once; keep the second pass light
  maxDim: 0, // long side of the saved frames in px; 0 = the video's own size
}

// Mesh (screened Poisson, core/products/mesh.js + crates/mesh). Mirrored by
// MeshModal.vue. `screening` is the Poisson point-fitting weight (the vendored
// library's quality lever; the classic PoissonRecon "samples per node" knob is not
// exposed — see crates/mesh/src/lib.rs). The cleanup after the solve (crates/mesh
// `MeshOptions`) is what makes the surface usable on a photogrammetric cloud:
// `trim` drops surface the samples don't support (the extrapolated hull, the shell
// around a stray speck), `fillHoles` closes small holes that opens, `removeFloaters`
// drops disconnected pieces explaining < `minPiecePct` % of the main surface's
// samples. `distanceTrim` is the older proximity trim (× the input sample spacing;
// 0 = off), kept as an advanced option.
export const MESH_DEFAULTS = {
  // Octree depth (detail vs time and memory); 0 = Auto (products/mesh.js autoMeshDepth):
  // leaves of about `leafSpacings` point spacings, lowered until the mesh has at most
  // about `maxTriangles`. A depth set by hand is still lowered when the cloud can't use it.
  depth: 0,
  leafSpacings: 8,
  maxTriangles: 1_000_000,
  screening: 4, // Poisson point-fitting weight; 0 disables screening
  trim: 'gentle', // 'off' | 'gentle' | 'strong' — support-density trim (MESH_TUNING.trimRatio)
  fillHoles: true, // re-add small closed holes the trim opened
  removeFloaters: true, // drop disconnected pieces with little sample support
  minPiecePct: 1, // … below this % of the best-supported piece's support
  distanceTrim: 0, // proximity trim radius in input-sample cells; 0 = off
  colorize: true, // transfer dense-cloud colour onto the mesh vertices
  // Texture the new mesh from the registered photos (Texture Mesh's run, at the texture
  // card `textureQuality`: TEXTURE_PRESETS). Without a registered photo the mesh keeps
  // its vertex colours.
  texture: true,
  textureQuality: 'high', // 'low' | 'medium' | 'high' (Draft · Medium · Full)
  tiles: 'auto', // 'auto' | 'off' — solve in tiles when one solve would not fit (meshTiles.js)
  // Output: add the new product beside the others as the main one (false), or put it
  // in place of the main one (true). Off, so a rebuild never loses a result by default.
  replaceMain: false,
}
// Mesh quality presets (deltas; medium ≡ defaults): how fine Auto goes and the mesh size
// it stops at. Each also puts the depth back on Auto. On a 347-photo aerial block they
// give depth 8 / 9 / 10 (≈ 0.15 / 0.65 / 2.8 M triangles, the tab at 8 / 10 / 19 GB);
// a small block's cloud stops them sooner (CHANGELOG ▸ Mesh size follows the block).
export const MESH_PRESETS = {
  low: { depth: 0, leafSpacings: 16, maxTriangles: 250_000 },
  medium: {},
  high: { depth: 0, leafSpacings: 4, maxTriangles: 4_000_000 },
}
export const MESH_PRESET_META = ['low', 'medium', 'high'].map((id) => ({
  id,
  label: msg(`mesh.preset.${id}.label`),
  blurb: msg(`mesh.preset.${id}.blurb`),
}))

// Mesh texture (core/products/texture/). `maxScale` is the finest texel size as a share
// of a native photo pixel (1 = full photo resolution); the run lowers it until the atlas
// fits `maxPages` pages of `pageSize`². `smoothness` is the seam penalty of the view
// selection: higher means fewer, larger charts from slightly worse views.
export const TEXTURE_DEFAULTS = {
  pageSize: 4096, // atlas page side in texels
  maxPages: 8, // page cap; the texel scale drops until the atlas fits
  maxScale: 1, // finest texel scale relative to the photos' native pixels
  smoothness: 0.5, // view-selection seam penalty per cut edge
  levelColours: true, // per-image exposure/white-balance gains before the bake
  useMasks: true, // leave masked photo pixels out of the texture
  unseen: 'colour', // faces no photo sees: 'colour' (flat, from the vertex colours) | 'remove'
  // Drop a face's photos that saw something the others did not (people, cars that
  // moved). Off by default: on a static scene it mostly drops views of things that
  // look different from different angles (a vine standing off a wall: South Building).
  photoConsistency: false,
}
// Texture quality cards: the finest texel scale and the page cap (deltas; high ≡ the
// defaults, native photo pixels on up to 8 pages).
export const TEXTURE_PRESETS = {
  low: { maxScale: 0.25, maxPages: 2 },
  medium: { maxScale: 0.5, maxPages: 4 },
  high: {},
}
export const TEXTURE_PRESET_META = ['low', 'medium', 'high'].map((id) => ({
  id,
  label: msg(`textureMesh.preset.${id}.label`),
  blurb: msg(`textureMesh.preset.${id}.blurb`),
}))

// Cloud editing (core/products/cloudEdit.js). Mirrored by FilterCloudModal.vue /
// CropCloudModal.vue / MergeCloudsModal.vue. These edit **dense** clouds only — a
// sparse cloud carries the per-point view-tracks the dense/ortho/COLMAP paths read,
// so it is not editable here (see the module docstring).
//
// The filter's `methods` list is ordered and each stage feeds the next, so the
// default order is deliberate: cheap linear rejections first, the O(N·27-cell)
// neighbour sweep last, over the smallest cloud.
export const FILTER_CLOUD_DEFAULTS = {
  methods: ['sor'], // any of 'range' | 'voxel' | 'isolated' | 'sor', in run order
  // Statistical outlier removal.
  sorK: 12, // neighbours averaged per point
  sorStdRatio: 1.5, // drop above mean + ratio·σ; lower = more aggressive
  // Voxel downsample. 0 ⇒ auto (the dense run's merge cell, filled in by the store).
  voxelCell: 0,
  // Isolated-cluster removal. 0 ⇒ auto (4× the estimated point spacing).
  isolatedCell: 0,
  isolatedMinNeighbors: 2, // occupied neighbour cells needed to keep a low-support cell
  isolatedMaxSupport: 2, // cells with more points than this are never tested
  // Elevation / brightness band. null ⇒ unbounded on that side.
  zMin: null,
  zMax: null,
  lumaMin: null,
  lumaMax: null,
}
// Filter presets — deltas over the defaults; 'medium' ≡ defaults.
export const FILTER_CLOUD_PRESETS = {
  light: { methods: ['sor'], sorStdRatio: 2.5 },
  medium: {},
  strong: { methods: ['isolated', 'sor'], sorStdRatio: 1.0 },
}
export const FILTER_CLOUD_PRESET_META = ['light', 'medium', 'strong'].map((id) => ({
  id,
  label: msg(`filterCloud.preset.${id}.label`),
  blurb: msg(`filterCloud.preset.${id}.blurb`),
}))

// Crop. Bounds are prefilled from the source cloud's bbox by the modal; a null
// component means "unbounded on that side", so a Z-only crop needs no X/Y numbers.
export const CROP_CLOUD_DEFAULTS = {
  minX: null,
  minY: null,
  minZ: null,
  maxX: null,
  maxY: null,
  maxZ: null,
  invert: false, // keep what falls OUTSIDE the box instead
}

// Merge. `cell` voxel-dedupes the result — the seam where two overlapping clouds
// meet is otherwise double-density. 0 ⇒ plain concatenation.
export const MERGE_CLOUDS_DEFAULTS = {
  cell: 0,
}

// ── Tools ▸ Mesh ▾ (core/products/meshEdit.js, meshDecimate.js) ──────────────
// Every mesh edit adds a NEW derived mesh; the source is never modified.

// Clean mesh: an ordered chain, each step on the previous output.
export const CLEAN_MESH_DEFAULTS = {
  // 'weld' first: an STL-style import (every triangle its own corners) must share
  // vertices before pieces, edges or holes mean anything. Its ε is relative to the
  // mesh (meshEdit.js WELD_REL_*), so a mesh that already shares vertices is untouched.
  methods: ['weld', 'components', 'longEdges', 'holes', 'compact'],
  // Drop pieces smaller than this share of the largest piece (Poisson specks).
  minFraction: 0.01,
  minTriangles: 50,
  // Bridge triangles: any edge longer than this × the median edge.
  maxEdgeFactor: 6,
  // Fill boundary loops up to this many edges. A terrain's outer rim is itself a
  // loop, so "all" (0) closes an open surface — only for objects you want watertight.
  maxHoleEdges: 64,
}
// Taubin λ/μ smoothing: λ > 0 smooths, μ < −λ re-inflates, so the mesh does not
// shrink the way repeated Laplacian smoothing does.
export const SMOOTH_MESH_DEFAULTS = {
  iterations: 10,
  lambda: 0.5,
  mu: -0.53,
  fixBoundary: true,
}
export const DECIMATE_MESH_DEFAULTS = {
  targetMode: 'ratio', // 'ratio' | 'count'
  targetRatio: 0.25,
  targetTriangles: 200_000,
  preserveBoundary: true,
}
export const SAMPLE_MESH_DEFAULTS = {
  count: 1_000_000,
}

// ── Tools ▸ Point Cloud ▾ (core/products/cloudNormals.js, icp.js, …) ──

export const NORMALS_DEFAULTS = {
  k: 16,
  // 'auto' ⇒ towards the cameras for a computed cloud, +Z (up) for an imported one.
  orient: 'auto', // 'auto' | 'cameras' | 'up' | 'existing'
}
// Classify ground (core/products/groundFilter.js, cloth simulation). Lengths in
// metres; a project without metric scale is refused. Mirrored by ClassifyGroundModal.vue.
// Tools ▸ Model ▾ ▸ Optimize cameras (OptimizeCamerasModal.vue): which intrinsics the
// re-solve frees: 'f' (focal length) | 'f,cxcy' (and the principal point).
export const OPTIMIZE_CAMERAS_DEFAULTS = {
  refine: 'f',
}
// Tools ▸ Model ▾ ▸ Gradual selection (core/sfm/gradualSelection.js): the criterion the
// tie points are selected by ('error' above, 'track' or 'angle' below the threshold) and
// the threshold, in px, views or degrees by the criterion.
export const GRADUAL_SELECTION_DEFAULTS = {
  metric: 'error',
  threshold: 3,
}
// Sparse Model ▸ Add to the model (core/sfm/extendModel.js). Existing cameras: 'auto'
// keeps them fixed when depth maps, clouds or rasters were built from them (those stay
// current), and lets them move with the new ones (Optimize cameras) when nothing was.
export const EXTEND_DEFAULTS = {
  existingCameras: 'auto',
  // Quality Report ▸ Images added ▸ Try again…: the registration gates the dialog opens
  // with for the photos a run could not place (the defaults: 20 and 4 px).
  retryGates: { minMatchesForRegistration: 12, reprjThreshold: 6 },
}
export const GROUND_DEFAULTS = {
  // Cloth particle spacing. 1 m spans roofs up to ~40 m and follows slopes up to
  // ~30 %; a large hall needs 2 m, steep mountain terrain 0.5 m.
  clothResolution: 1,
  rigidness: 2, // 1 steep terrain | 2 rolling relief | 3 flat (stiffest)
  classThreshold: 0.5, // max distance from the cloth for a ground point
  slopeSmoothing: true, // spread the cloth onto continuous steep ground
  extent: 'core', // 'core' = the DEM's dense core (outside → class 0) | 'all'
}
// Classify Points ▸ steps 3 and 4, on the points above the cloth (core/products/
// pointClasses.js). Heights are above the cloth, in metres; an area in m².
export const CLASSIFY_DEFAULTS = {
  vegetation: true,
  // ASPRS leaves the bands to the user; under a metre is grass and low crops, up to
  // 3 m shrubs and hedges, above that trees.
  lowVegetationMax: 1,
  mediumVegetationMax: 3,
  buildings: true,
  // A plane this high and this large: a garden shed is about 2.5 m and 6–10 m², a car
  // roof 1.5 m and 4 m², which stays unclassified.
  minBuildingHeight: 2.5,
  minBuildingArea: 10,
}
// Classify Points' whole dialog: the ground and the classes above it.
export const CLASSIFY_POINTS_DEFAULTS = { ...GROUND_DEFAULTS, ...CLASSIFY_DEFAULTS }
export const ICP_DEFAULTS = {
  // A real dense cloud (noisy normals) needs tens: South Building, 2° start, 40–71 in
  // point-to-plane; at 30 it stopped 1.9 cm off. A converged run stops early.
  maxIterations: 100,
  // Correspondence rejection radius, in the clouds' units. 0 ⇒ auto (10× the
  // source's point spacing) — ICP only refines; it needs a rough alignment first.
  maxDistance: 0,
  sampleCount: 50_000,
  pointToPlane: true,
  estimateScale: false,
}
export const DISTANCE_DEFAULTS = {
  maxDistance: 0, // 0 ⇒ unlimited
  signed: true, // along the reference's normals, when it has them
}
export const SECTION_DEFAULTS = {
  thickness: 0, // 0 ⇒ auto (about 3× the point spacing)
  extend: false,
}

// ── Tools ▸ Products ▾ (core/products/contours.js, terrain.js, rasterClip.js) ─

export const CONTOUR_DEFAULTS = {
  interval: 0, // 0 ⇒ auto (≈ 25 levels over the DEM's height range)
  indexEvery: 5,
  smooth: 1,
  // Smooth the heights first (Gaussian σ, cells) and drop lines shorter than minCells:
  // a photogrammetric DEM's noise otherwise traces as thousands of tiny rings (Aukerman
  // DSM: 31,436 lines → 733). 0 turns either off.
  generalize: 2,
  minCells: 20,
  // The lines always go on the map (when the DEM has a CRS); this is the download too:
  // 'none' | 'geojson' | 'dxf'. A DEM without a CRS is always downloaded.
  format: 'none',
}
// Co-register DEM… (core/products/demCoregistration.js): the steps xDEM chains, each
// optional. Melville (Find GCPs control, 20 m DEM, rock vs REMA): NMAD 6.9 m as built,
// 5.2 with the shifts, 5.0 with a plane, 4.9 with a quadratic. The tilt stays off by
// default: fitted on stable ground in one corner, it extrapolates over the rest.
export const COREG_DEFAULTS = {
  horizontal: true, // Nuth & Kääb
  // The DEM's size against the reference, about the middle of the stable ground: for a
  // block whose scale is weakly held (few film frames over flat ground).
  scale: false,
  vertical: true, // the median height difference
  tilt: 'off', // 'off' | 'plane' | 'quadratic'
  // 'dem': a co-registered copy of the DEM (as xDEM), 'georeference': the georeference
  // moves onto the reference, and the products are rebuilt.
  applyTo: 'dem',
}
// ── Georeference ▸ Hold to a reference DEM (F13, bundleSession.js) ───────────────
// The reference's vertical uncertainty (metres), when it declares none: about what the
// Copernicus and SRTM DEMs reach over open, flat ground. A raster's own declared
// vertical accuracy (Raster ▸ Accuracy) takes its place.
export const DEM_HOLD_DEFAULTS = {
  sigma: 2,
}
export const TERRAIN_DEFAULTS = {
  products: ['slope', 'hillshade'],
  slopeUnits: 'degrees', // 'degrees' | 'percent'
  azimuth: 315,
  altitude: 45,
  multidirectional: false,
}

// ── Tools ▸ Images ▾ (core/features/imageQuality.js) ─────────────────────────
export const IMAGE_QUALITY_DEFAULTS = {
  // Sharpness relative to the batch median below which an image is flagged blurry.
  minRelative: 0.5,
}

// Tools ▸ Images ▾ ▸ Detect targets (core/sfm/targetDetect.js, composables/useDetectTargets.js).
export const TARGET_DEFAULTS = {
  kind: 'checker', // 'checker' (mats found where the model expects them) | 'apriltag' (tag36h11) | 'aruco', found anywhere
  arucoDict: '4x4_50', // ArUco: the OpenCV dictionary the markers were printed from (core/sfm/tags/aruco.js)
  sizeM: 0.6, // side of the checker mat, metres (common survey mats are 0.5–1 m)
  searchPx: 30, // how far from the predicted place the centre may be, photo pixels
  minScore: 0.4, // quadrant contrast (0–1) a detection needs
  replaceDetected: true, // a new run replaces earlier detections (never marks placed by hand)
  addMarkers: true, // AprilTag: a tag no GCP is named after becomes a marker "Tag N"
}

// Tools ▸ Images ▾ ▸ Reduce overlap (core/sfm/reduceOverlap.js).
export const REDUCE_OVERLAP_DEFAULTS = {
  // A photo counts as seeing a point within this angle of the point's mean viewing
  // direction (degrees): the surface's likely facing, so the far side of an object
  // does not count.
  maxAngle: 60,
  // Every surface point keeps at least this many photos (all it has when fewer see it).
  // Quarry: 6 keeps 145 of 347 photos and 97.8 % of the full DEM; 3 keeps 87 and 89.9 %.
  coverage: 6,
}

// Footprints from imported poses (core/footprint.js). Mirrored by
// FootprintFromPosesModal.vue's `settings` ref (the intrinsics override is seeded
// from sensor data, not a static default).
export const FOOTPRINT_DEFAULTS = {
  ground: 'dem', // 'dem' (follow a terrain model) | 'absolute' (one plane) | 'agl' (camera Z − agl)
  demSource: 'terrain', // 'dem': 'terrain' (global terrain tiles) | a reference DEM's id
  poseDatum: 'unknown', // 'dem': vertical datum of the camera heights; 'unknown' = the DEM's
  groundElev: 0, // 'absolute': ground elevation
  agl: 1000, // 'agl': flying height above ground
  assumeNadir: true, // treat cameras as looking straight down when angles are missing
}

// Anonymous structural detection. Calibration has a separate modal/defaults.
export const FIDUCIAL_SPOT_DEFAULTS = {
  family: 'generic',
  positions: 'corners',
  polarity: 'auto',
  tolerance: 0.5,
  overwrite: false,
  generateMasks: false,
}

// Masks (AutoMaskModal.vue; src/guide/masks.md edges / border / linked / frameInset /
// text / textPad / textRecurring / colour / colourTolerance / colourEdge / colourGrow /
// flat / flatThreshold / flatEdge / flatGrow / object / objectMargin / existing): masks the
// edges of the photos (a fixed strip or the film frame), the text on them, a colour, the
// flat areas, all but the object, or any of them together.
export const AUTO_MASK_DEFAULTS = {
  // Step 1, the edges: 'off' | 'strip' (a fixed band) | 'frame' (the film frame found on
  // each scan). Every rule starts off; the dialog keeps the last run's choice per project.
  edges: 'off',
  border: 40, // px excluded on each side
  linked: true, // editing one side sets all four
  existing: 'merge', // 'merge' (add to the base of the image's mask) | 'replace' it; painting stays
  frameInset: 0.5, // % of the long side masked inside the frame found (notches, corners)
  text: false, // step 2: read and mask the text on the photos
  textPad: 20, // px added around each text box
  textRecurring: true, // mask text a camera prints at the same place on every photo
  // Step 3, a colour key: 'off' | 'dark' (near black) | 'bright' (near white) | 'pick'
  // (near colourPick). core/maskContent.js.
  colour: 'off',
  colourPick: '#ffffff',
  colourTolerance: 15, // % of the brightness range (dark, bright) or per channel (pick)
  colourEdge: true, // only the areas that touch the photo's edge
  colourGrow: 10, // px the masked areas are grown by
  // Step 4, the flat areas: where the photo has no texture (sky, open water, plain snow).
  flat: false,
  flatThreshold: 2, // grey levels: the mean step between neighbouring pixels below which an area is flat
  flatEdge: true, // only the areas that touch the photo's edge
  flatGrow: 10, // px the masked areas are grown by
  // Step 5, the object: all but the object the capture is about is masked. 'off' |
  // 'centre' (the object at each photo's centre: a turntable) | 'model' (the point the
  // sparse model's cameras look at: a camera moved around a still object).
  // core/objectMask.js.
  object: 'off',
  objectMargin: 20, // px of the photo kept around the object
}

// Mask files imported without a choice (stores/images/maskImport.js; Masks ▸ Files passes
// the dialog's own): one mask file per image, paired by name, or one for all.
export const MASK_IMPORT_DEFAULTS = {
  existing: 'replace', // 'replace' the base of the image's mask with the file | 'merge' (union)
}

// The 3D view's turntable (View ▸ Present ▸ Turntable; src/guide/3d-view.md). Persisted
// per browser by useViewerSettings.
export const TURNTABLE_DEFAULTS = {
  secondsPerTurn: 24, // one full turn; also the length of a recorded video
}

// The assistant (Settings ▸ Assistant; src/guide/assistant.md): a chat that reads the
// log, the project summary and the help to answer questions. Off until the user turns it
// on with their own API keys, one per provider. `provider` and `model`: the chat's model
// until the user picks another beside the chat's Send (an id of core/assistant/providers/
// and one of its models; each other provider's list comes from its API).
export const ASSISTANT_DEFAULTS = {
  enabled: false,
  provider: 'anthropic',
  model: 'claude-opus-5-5',
}
