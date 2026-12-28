// Batched PROSAC Fundamental-Matrix RANSAC geometric verification.
//
// Binding layout splits the two entry points into disjoint bind groups so each
// entry point statically references only the bindings it uses and writes every
// `read_write` storage binding it binds (zero `gpu.readwrite_binding_unused_write`).

struct VerifyParams {
  pairCount: u32,
  hypPerPair: u32,
  _p0: u32,
  _p1: u32,
};

struct PairMeta {
  ptOffset: u32,
  ptCount: u32,
  hypOffset: u32,
  hypCount: u32,
  threshSq: f32,
  _p0: f32,
  _p1: f32,
  _p2: f32,
};

// Group 0: exclusively for `scoreFundamentalBatch`.
@group(0) @binding(0) var<uniform> params: VerifyParams;
@group(0) @binding(1) var<storage, read> pairMeta: array<PairMeta>;
@group(0) @binding(2) var<storage, read> ptsAB: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> hyps: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> scores: array<vec2<u32>>;

// Group 1: exclusively for `pickBestHypothesis`.
@group(1) @binding(0) var<uniform> pickParams: VerifyParams;
@group(1) @binding(1) var<storage, read> pickPairMeta: array<PairMeta>;
@group(1) @binding(2) var<storage, read> scoresIn: array<vec2<u32>>;
@group(1) @binding(3) var<storage, read_write> bestOut: array<vec4<u32>>;

const WG_SIZE: u32 = 64u;
const MAX_FLOAT: f32 = 3.402823466e+38;

var<workgroup> wgInliers: array<u32, WG_SIZE>;
var<workgroup> wgTrunc: array<f32, WG_SIZE>;

var<workgroup> wgBestHyp: array<u32, WG_SIZE>;
var<workgroup> wgBestInliers: array<u32, WG_SIZE>;
var<workgroup> wgBestTrunc: array<f32, WG_SIZE>;

fn isBetterScore(inliersA: u32, truncA: f32, inliersB: u32, truncB: f32) -> bool {
  return (inliersA > inliersB) || (inliersA == inliersB && truncA < truncB);
}

// Dispatch: [maxHyps, pairCount, 1].
// One workgroup evaluates one (hypIdx, pairIdx) against all matches in pixel coords.
@compute @workgroup_size(64)
fn scoreFundamentalBatch(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_index) lane: u32,
) {
  let hypIdx = wg.x;
  let pairIdx = wg.y;
  let validPair = pairIdx < params.pairCount;

  var validHyp = false;
  var hypOffset: u32 = 0u;
  var localInliers: u32 = 0u;
  var localTrunc: f32 = 0.0;

  if (validPair) {
    let pmeta = pairMeta[pairIdx];
    validHyp = hypIdx < pmeta.hypCount;
    hypOffset = pmeta.hypOffset;
    if (validHyp) {
      let hBase = (hypOffset + hypIdx) * 3u;
      let r0 = hyps[hBase + 0u].xyz;
      let r1 = hyps[hBase + 1u].xyz;
      let r2 = hyps[hBase + 2u].xyz;
      let threshSq = pmeta.threshSq;

      let ptOffset = pmeta.ptOffset;
      let ptCount = pmeta.ptCount;
      for (var m: u32 = lane; m < ptCount; m += WG_SIZE) {
        let p = ptsAB[ptOffset + m];
        let xa = vec3<f32>(p.x, p.y, 1.0);
        let xb = vec3<f32>(p.z, p.w, 1.0);

        let Fxa = vec3<f32>(dot(r0, xa), dot(r1, xa), dot(r2, xa));
        let Ftxb = vec3<f32>(
          r0.x * xb.x + r1.x * xb.y + r2.x,
          r0.y * xb.x + r1.y * xb.y + r2.y,
          r0.z * xb.x + r1.z * xb.y + r2.z,
        );

        let num = dot(xb, Fxa);
        let denom = Fxa.x * Fxa.x + Fxa.y * Fxa.y + Ftxb.x * Ftxb.x + Ftxb.y * Ftxb.y;
        let safeDenom = max(denom, 1e-18);
        let e2 = select(1e30, (num * num) / safeDenom, denom > 1e-18);

        if (e2 <= threshSq) {
          localInliers += 1u;
        }
        localTrunc += min(e2, threshSq);
      }
    }
  }

  wgInliers[lane] = localInliers;
  wgTrunc[lane] = localTrunc;
  workgroupBarrier();

  // Unrolled 64-thread tree reduction (strictly uniform control flow).
  if (lane < 32u) {
    wgInliers[lane] += wgInliers[lane + 32u];
    wgTrunc[lane] += wgTrunc[lane + 32u];
  }
  workgroupBarrier();
  if (lane < 16u) {
    wgInliers[lane] += wgInliers[lane + 16u];
    wgTrunc[lane] += wgTrunc[lane + 16u];
  }
  workgroupBarrier();
  if (lane < 8u) {
    wgInliers[lane] += wgInliers[lane + 8u];
    wgTrunc[lane] += wgTrunc[lane + 8u];
  }
  workgroupBarrier();
  if (lane < 4u) {
    wgInliers[lane] += wgInliers[lane + 4u];
    wgTrunc[lane] += wgTrunc[lane + 4u];
  }
  workgroupBarrier();
  if (lane < 2u) {
    wgInliers[lane] += wgInliers[lane + 2u];
    wgTrunc[lane] += wgTrunc[lane + 2u];
  }
  workgroupBarrier();
  if (lane < 1u) {
    wgInliers[lane] += wgInliers[lane + 1u];
    wgTrunc[lane] += wgTrunc[lane + 1u];
  }
  workgroupBarrier();

  if (validHyp && lane == 0u) {
    scores[hypOffset + hypIdx] = vec2<u32>(wgInliers[0], bitcast<u32>(wgTrunc[0]));
  }
}

// Dispatch: [pairCount, 1, 1].
// One workgroup selects the best (highest inlier count, lowest MSAC trunc cost) hypothesis per pair.
@compute @workgroup_size(64)
fn pickBestHypothesis(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_index) lane: u32,
) {
  let pairIdx = wg.x;
  let validPair = pairIdx < pickParams.pairCount;

  var bestHyp: u32 = 0u;
  var bestInliers: u32 = 0u;
  var bestTrunc: f32 = MAX_FLOAT;

  if (validPair) {
    let pmeta = pickPairMeta[pairIdx];
    let hypOffset = pmeta.hypOffset;
    let hypCount = min(pmeta.hypCount, pickParams.hypPerPair);
    let scoresLen = arrayLength(&scoresIn);

    for (var h: u32 = lane; h < pickParams.hypPerPair; h += WG_SIZE) {
      if (h < hypCount && hypOffset < scoresLen && h < scoresLen - hypOffset) {
        let s = scoresIn[hypOffset + h];
        let inl = s.x;
        let trunc = bitcast<f32>(s.y);
        if (isBetterScore(inl, trunc, bestInliers, bestTrunc)) {
          bestHyp = h;
          bestInliers = inl;
          bestTrunc = trunc;
        }
      }
    }
  }

  wgBestHyp[lane] = bestHyp;
  wgBestInliers[lane] = bestInliers;
  wgBestTrunc[lane] = bestTrunc;
  workgroupBarrier();

  // Unrolled 64-thread tree reduction (strictly uniform control flow).
  if (lane < 32u) {
    let otherInl = wgBestInliers[lane + 32u];
    let otherTrunc = wgBestTrunc[lane + 32u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 32u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();
  if (lane < 16u) {
    let otherInl = wgBestInliers[lane + 16u];
    let otherTrunc = wgBestTrunc[lane + 16u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 16u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();
  if (lane < 8u) {
    let otherInl = wgBestInliers[lane + 8u];
    let otherTrunc = wgBestTrunc[lane + 8u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 8u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();
  if (lane < 4u) {
    let otherInl = wgBestInliers[lane + 4u];
    let otherTrunc = wgBestTrunc[lane + 4u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 4u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();
  if (lane < 2u) {
    let otherInl = wgBestInliers[lane + 2u];
    let otherTrunc = wgBestTrunc[lane + 2u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 2u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();
  if (lane < 1u) {
    let otherInl = wgBestInliers[lane + 1u];
    let otherTrunc = wgBestTrunc[lane + 1u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 1u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();

  if (validPair && lane == 0u) {
    bestOut[pairIdx] = vec4<u32>(
      wgBestHyp[0],
      wgBestInliers[0],
      bitcast<u32>(wgBestTrunc[0]),
      0u,
    );
  }
}
