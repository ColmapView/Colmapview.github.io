// Match Features (components/modals/pipeline/MatchFeaturesModal.vue), its step effects
// (core/stepEffects/match.js) and the subset gate's reasons (core/features/matchPlan.js).
export default {
  title: 'Match Features',
  run: 'Run Matching',
  preset: {
    low: { label: 'Lenient', blurb: 'More matches, looser verification' },
    medium: { label: 'Balanced', blurb: 'Default ratio and inlier gates' },
    high: { label: 'Strict', blurb: 'Fewer, high-confidence matches' },
  },
  selection:
    'Only pairs with one of the {n, plural, one {# selected image} other {# selected images}}, matched with every other image the pairing below allows.',
  step: {
    pairs: 'Choose image pairs',
    descriptors: 'Match descriptors',
    verify: 'Verify geometry',
    accept: 'Accept the pair',
    repair: 'Repair a split graph',
  },
  strategy: {
    label: 'Pairing',
    hint: 'Exhaustive matches all pairs. Sequential uses a capture-order neighbour window and needs no GPS. Similar images pairs each image with the images that look most like it, for large sets without positions. Preselect prunes pairs by camera position or footprint overlap (EXIF GPS, imported poses, or footprints).',
    exhaustive: 'Exhaustive',
    sequential: 'Sequential',
    retrieval: 'Similar images',
    preselect: 'Preselect',
    preselectReason: 'Needs camera positions (EXIF GPS or imported poses) or footprints on at least two images',
    useRecommended: 'Use recommended: {label}',
    recommended: '✓ Recommended for this dataset',
  },
  preselect: {
    label: 'Preselect by',
    hint: "Camera position keeps each image's nearest cameras (EXIF GPS or imported poses). Footprint overlap keeps pairs whose footprints share ground (needs footprints) — better when views converge or point different ways.",
    position: 'Camera position',
    positionReason: 'Needs camera positions: EXIF GPS or imported poses',
    footprint: 'Footprint overlap',
    footprintReason: 'Needs footprints (Tools ▸ Model ▸ Footprints from poses)',
  },
  field: {
    sequentialOverlap: {
      label: 'Following images',
      hint: 'Match each image to this many following images in capture order. Ten is a strong starting point for an orbit and is much denser than adjacent-only matching.',
    },
    sequentialLoopClosure: {
      label: 'Close capture loop',
      hint: 'For a complete orbit, also match the last images to the first images so the match graph closes around the object.',
    },
    sequentialRevisits: {
      label: 'Find revisits',
      hint: 'Also match each image with the few images that look most like it, wherever they are in the sequence, so a second pass over the same place joins the first.',
    },
    retrievalNeighbors: {
      label: 'Similar images per image',
      hint: 'Match each image with this many of the images that look most like it. Raise it for a set with much overlap between photos, lower it to match fewer pairs.',
    },
    maxNeighbors: {
      label: 'Neighbours per image',
      hint: 'Match each image to its N nearest by camera position. Needs EXIF GPS or imported poses.',
    },
    minOverlap: {
      label: 'Minimum overlap %',
      hint: 'Keep a pair when the smaller footprint shares at least this much of its area with the other. Needs image footprints.',
    },
    onlyNewPairs: {
      label: 'Match only new pairs',
      hint: 'Pairs that already have a result keep it, and only the others are matched: for photos added since the last run. Off matches every pair again, as the settings above say.',
    },
    matcher: {
      label: 'Matcher',
      hintLightglue:
        "Learned joint matcher for images all detected with one detector (SIFT, ALIKED, DISK or SuperPoint). It matches each image's strongest keypoints, so on a block brute-force aligns it gives fewer tie points: try it for pairs brute-force cannot link.",
      hintBruteforce: "Nearest-neighbour descriptor matching with Lowe's ratio test. Works with any detector.",
      bruteforce: 'Brute-force + RANSAC',
      lightglue: 'LightGlue (learned)',
      hintFlexglue:
        'Learned matcher that compares whole photos as well as keypoints: finds more matches on hard pairs (repeated structures, large changes of view), on any detector, at about a second a pair on the GPU. For blocks the others leave in pieces.',
      flexglue: 'FlexGlue (learned)',
      noWebgpu: 'FlexGlue runs on WebGPU only: use Chrome or Edge on a computer with a GPU',
    },
    fgDepth: {
      label: 'FlexGlue depth',
      full: 'Full',
      fast: 'Fast',
      hint: 'Full runs all nine layers of the matcher; Fast runs five, a third faster with a few percent fewer correct matches.',
    },
    ratioThreshold: {
      label: 'Ratio threshold',
      hint: "Lowe's ratio test. Lower = fewer but more reliable matches.",
    },
    density: {
      label: 'Matching density',
      hintFull: 'Matches every detected keypoint in homography-guided tiles. Slower — best with GPU + tiled detection.',
      hintFast: 'Matches only the strongest keypoints per image (LightGlue attention is O(N²)).',
      fast: 'Fast (strongest {n, number})',
      fastAll: 'Fast (all — uncapped)',
      full: 'Full (tiled — all keypoints)',
    },
    lgTileBudget: {
      label: 'Keypoints per tile',
      hint: 'Attention budget per tile. Higher = denser matches per tile, slower.',
    },
    lgMaxKeypoints: {
      label: 'Keypoints per image',
      hint: 'The strongest keypoints per image are matched. Runtime grows with the square of this; 0 = no cap.',
      fallbackLabel: 'Fallback keypoints per image',
      fallbackHint:
        'Used only when the coarse alignment fails for a pair: it is then matched unguided with this many strongest keypoints.',
    },
    crossCheck: {
      label: 'Cross-check (mutual NN)',
      hint: 'Keeps only mutual nearest neighbours. Slower but more precise.',
    },
    filterStationary: {
      label: 'Ignore stationary points',
      hint: 'Drops matches that stay at the same pixel in both images — fiducials, frame edges, data strips, reseau crosses, scanner dust. For film and satellite scans; a real scene point moves with the baseline.',
    },
    subsetGate: {
      label: 'Subset gate (fast pre-test)',
      hint: "Match a small spatially-uniform subset first; skip the full match for pairs that clearly don't overlap.",
      notUsed: 'Not used for this run',
    },
    subsetGateSize: { label: 'Subset size' },
    subsetGateThreshold: { label: 'Min subset matches' },
    geometricVerification: {
      label: 'RANSAC verification',
      hint: 'Filter outliers using the fundamental matrix. Strongly recommended.',
    },
    verifier: {
      ransac: 'RANSAC',
      magsac: 'MAGSAC++',
      label: 'Estimator',
      hintMagsac: 'Scores each model by a loss averaged over noise levels and refines it by weighted least squares.',
      hintRansac: 'Scores each model by its inlier count and refits it on the inliers.',
    },
    ransacThreshPx: {
      label: 'RANSAC threshold',
      unit: 'detection px',
      hint: 'Sampson distance threshold for inlier classification. Measured at the detection resolution, so it scales automatically on downscaled images.',
    },
    maxIters: { label: 'RANSAC iterations' },
    minMatches: {
      label: 'Min matches per pair',
      hintVerify: "Accept floor: pairs whose verified matches fall below this aren't accepted.",
      hintRaw: 'Only lowers the skip floor without verification; raising it above {floor, number} has no effect.',
    },
    minInlierRatio: {
      label: 'Min inlier ratio',
      hint: 'Reject pairs whose verified/putative share is below this — kills false matches on repetitive structure.',
    },
    repairSplits: {
      label: 'Repair a split graph',
      hint: 'Match the most promising pairs between the pieces again, with looser gates.',
    },
    gapRedetect: {
      label: 'Detect gaps again at full size',
      hint: 'Detect the images of pieces still apart again at full size, with their partners, and match their pairs again.',
    },
    turnSearch: {
      label: 'Find turned photos',
      hint: 'Find photos of pieces still apart that are turned against the main block, and detect them again turned (learned features only).',
    },
  },
  warn: {
    capBites:
      'Detection stored up to {max, number} keypoints — only the strongest {cap, number} will be matched. Switch to <strong>Full</strong> density to use all of them.',
    minMatches:
      'A high min-matches threshold can sever the match graph on low-overlap datasets. Pairs above the weak-pair floor are kept as <strong>PnP registration bridges</strong>, but 15 is recommended unless you have a specific reason to raise it.',
  },
  gate: {
    lightglue: 'LightGlue matches every pair in full.',
    flexglue: 'FlexGlue matches every pair in full: it is made for the hard pairs a quick look would turn away.',
    sequential:
      'Not used with Sequential pairing: capture order has already chosen overlapping pairs, and a false veto would break the chain.',
    preselect: 'Not used with Preselect: camera positions or footprints have already chosen overlapping pairs.',
    retrieval: 'Not used with Similar images: image similarity has already chosen the likely overlapping pairs.',
    few: 'Not used for {n, plural, one {# pair} other {# pairs}} (fewer than {min, number}): matching them in full is cheap.',
  },
  effect: {
    needTwo: 'Needs at least 2 images with keypoints.',
    footprint: '{n, number} images: pairs whose footprints overlap enough, out of {all, number} possible.',
    pairs: '{n, number} images → {exact, select, yes {} other {at most }}{count, number} pairs{share}.{kept}',
    share: ' ({pct, number} % of all {all, number})',
    kept: ' {line}',
    selection: {
      none: 'None of the selected images has keypoints: detect them first.',
      all: '{k, plural, one {# selected image} other {# selected images}} with every other image: {pairs, plural, one {# pair} other {# pairs}}.',
      chosen:
        '{k, plural, one {# selected image} other {# selected images}}: of the pairs the {chooser, select, sequential {capture order} retrieval {image similarity} other {preselection}} chooses, those with one of them.',
    },
    onlyNew: {
      keep: 'The {n, plural, one {# pair} other {# pairs}} already matched keep their result; only the others are matched{added}.',
      again: 'The {n, plural, one {# pair} other {# pairs}} already matched are matched again{added}.',
      added: ' ({n, plural, one {# image} other {# images}} in no pair yet)',
    },
    bruteforce:
      'Each keypoint is paired with its nearest descriptor in the other image if it is clearly closer than the runner-up (ratio {ratio, number}){mutual, select, yes {, and only if the choice is mutual} other {}}.',
    lgFull:
      'LightGlue first matches a coarse sample to align the images, then matches every keypoint in aligned tiles.',
    lgFast: 'LightGlue matches the strongest {n, number} per image in one pass.',
    lgFastAll: 'LightGlue matches the strongest keypoints (all) per image in one pass.',
    flexglue:
      'FlexGlue ({depth, select, fast {Fast, 5 layers} other {Full, 9 layers}}) compares each pair of photos as a whole and matches up to {n, number} keypoints of each, spread over the frame{known, select, yes {: {unit, select, min {about {v, number} min} h {about {v, number} h} other {under a minute}} on a mid-range GPU} other {}}.',
    verify: {
      on: 'Matches that do not fit one epipolar geometry (within {px, number} px at detection resolution) are discarded.',
      off: 'Off — every putative match is kept, including the wrong ones.',
    },
    accept: {
      on: 'A pair is kept with at least {min, number} verified matches and at least {pct, number} % of its putatives surviving ({override, number}+ verified matches pass regardless of the share).',
      off: 'Without verification a pair is kept with at least {floor, number} putative matches.',
    },
    repair: {
      off: 'Off: a block that matching leaves in pieces stays in pieces, and SfM can only place them apart.',
      on:
        'If matching leaves the block in pieces, or a piece hangs on it by a few weak pairs, up to {per, number} pairs between each piece ' +
        'and the main block ({max, number} in all) are matched again with looser gates; F-RANSAC still verifies them. {gap}{turn}',
      gapOff: 'Pieces still apart then keep the features they were detected with.',
      gapLightglue:
        'With LightGlue, pieces still apart keep their features: only brute-force matching detects them again.',
      gapSelection: 'A run on a selection never detects its images again: pieces still apart keep their features.',
      gapNone: 'Every image was detected at full size or by a learned detector: nothing to detect again.',
      gap:
        'Pieces still apart then are detected again at full size ({n, plural, one {# image was} other {# images were}} detected at ' +
        '{scale, number, ::.00}× of up to {native, number} px), with about {pct, number} % as many images of the main block, and their pairs matched again.',
      turnOff: ' Photos turned against the main block (flights in opposite directions) stay apart.',
      turnOn:
        ' Pieces of photos turned against the main block (flights in opposite directions) are found with a small SIFT look, and those photos detected again turned and matched again.',
    },
  },
  short: {
    needTwo: 'need 2 images',
    selection: 'selection',
    footprint: 'footprint pairs',
    pairs: '{exact, select, yes {} other {≤ }}{count, number} pairs',
    bruteforce: 'ratio {ratio, number}{mutual, select, yes { · mutual} other {}}',
    lgTiled: 'LightGlue · tiled',
    lgCap: 'LightGlue · ≤ {n, number}',
    lgAll: 'LightGlue · all',
    flexglue:
      'FlexGlue · {depth, select, fast {Fast} other {Full}}{known, select, yes { · {unit, select, min {~{v, number} min} h {~{v, number} h} other {< 1 min}}} other {}}',
    ransac: 'RANSAC {px, number} px',
    bridge: 'bridge pairs',
    bridgeTurned: 'bridge · turned photos',
    bridgeRedetect: 'bridge · redetect',
    accept: '≥ {min, number} · {pct, number} %',
    acceptRaw: '≥ {floor, number} putatives',
  },
}
