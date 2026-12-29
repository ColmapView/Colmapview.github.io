// WebGPU VLAD encoding (packed u8 RootSIFT descriptors) and top-K cosine similarity.
//
// Each entry point uses its own read vs. read_write storage bindings so no pipeline
// ever declares a read_write binding that it does not write.

struct VladParams {
  batchCount: u32,
  dim4: u32,
  words: u32,
  pad0: u32,
};

struct TopKParams {
  n: u32,
  dim4: u32,
  k: u32,
  pad0: u32,
};

// Fixed-point scale for residual accumulation into atomic<i32>.
// For u8 residuals in [-255, 255] across <= 4000 sampled rows:
// 255 * 64 * 4000 = 65,280,000 << 2,147,483,647 (i32 max).
// The scale cancels out completely in per-word L2 intra-normalization.
const VLAD_ACCUM_SCALE: f32 = 64.0;
const VLAD_ACCUM_INV_SCALE: f32 = 1.0 / 64.0;
const VLAD_RESIDUAL_CLAMP: f32 = 131072.0;

// ── Entry point 1: assignAndAccumVlad ────────────────────────────────────────
// Dispatch: (ceil(maxUseRows / 64), batchCount, 1)
@group(0) @binding(0) var<uniform> params: VladParams;
@group(0) @binding(1) var<storage, read> imgMeta: array<vec4<u32>>;
@group(0) @binding(2) var<storage, read> descPacked: array<u32>;
@group(0) @binding(3) var<storage, read> cbScaled: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> wordNorms: array<f32>;
@group(0) @binding(5) var<storage, read_write> vladAccum: array<atomic<i32>>;

// Fixed-point scale for centroid sum accumulation into atomic<i32>.
// Each scaled component is clamped to [-65536, 65536] so <= 25,000 samples
// (and RootSIFT values in [0, 1] up to 65,536 samples) cannot overflow i32.
const KM_SCALE: f32 = 1024.0;
const KM_INV_SCALE: f32 = 1.0 / 1024.0;
const KM_CLAMP: f32 = 65536.0;

fn unpackU8Vec4(packed: u32) -> vec4<f32> {
  return vec4<f32>(
    f32(packed & 0xffu),
    f32((packed >> 8u) & 0xffu),
    f32((packed >> 16u) & 0xffu),
    f32((packed >> 24u) & 0xffu),
  );
}

@compute @workgroup_size(64)
fn assignAndAccumVlad(
  @builtin(global_invocation_id) gid: vec3<u32>,
) {
  let imgIdx = gid.y;
  let s = gid.x;
  if (imgIdx >= params.batchCount) {
    return;
  }

  let imgInfo = imgMeta[imgIdx];
  let totalRows = imgInfo.y;
  let useRows = imgInfo.z;
  if (s >= useRows || totalRows == 0u || params.words == 0u || params.dim4 == 0u) {
    return;
  }

  // Exact overflow-free stride mapping matching Math.floor(s * (totalRows / useRows)).
  let q = totalRows / useRows;
  let r = totalRows % useRows;
  let row = select(min(totalRows - 1u, s * q + (s * r) / useRows), s, useRows == totalRows);
  let od4 = imgInfo.x + row * params.dim4;

  var best: u32 = 0u;
  var bestD: f32 = 0.0;
  let dim = params.dim4 * 4u;
  let clampLo = vec4<f32>(-VLAD_RESIDUAL_CLAMP);
  let clampHi = vec4<f32>(VLAD_RESIDUAL_CLAMP);

  if (params.dim4 == 32u) {
    // Named registers (zero dynamic var<function> array indexing — Naga/Metal safe).
    let p0 = descPacked[od4 + 0u];   let p1 = descPacked[od4 + 1u];
    let p2 = descPacked[od4 + 2u];   let p3 = descPacked[od4 + 3u];
    let p4 = descPacked[od4 + 4u];   let p5 = descPacked[od4 + 5u];
    let p6 = descPacked[od4 + 6u];   let p7 = descPacked[od4 + 7u];
    let p8 = descPacked[od4 + 8u];   let p9 = descPacked[od4 + 9u];
    let p10 = descPacked[od4 + 10u]; let p11 = descPacked[od4 + 11u];
    let p12 = descPacked[od4 + 12u]; let p13 = descPacked[od4 + 13u];
    let p14 = descPacked[od4 + 14u]; let p15 = descPacked[od4 + 15u];
    let p16 = descPacked[od4 + 16u]; let p17 = descPacked[od4 + 17u];
    let p18 = descPacked[od4 + 18u]; let p19 = descPacked[od4 + 19u];
    let p20 = descPacked[od4 + 20u]; let p21 = descPacked[od4 + 21u];
    let p22 = descPacked[od4 + 22u]; let p23 = descPacked[od4 + 23u];
    let p24 = descPacked[od4 + 24u]; let p25 = descPacked[od4 + 25u];
    let p26 = descPacked[od4 + 26u]; let p27 = descPacked[od4 + 27u];
    let p28 = descPacked[od4 + 28u]; let p29 = descPacked[od4 + 29u];
    let p30 = descPacked[od4 + 30u]; let p31 = descPacked[od4 + 31u];

    for (var w: u32 = 0u; w < params.words; w = w + 1u) {
      let oc4 = w * 32u;
      var dotSum: f32 = 0.0;
      dotSum += dot(unpackU8Vec4(p0), cbScaled[oc4 + 0u]);
      dotSum += dot(unpackU8Vec4(p1), cbScaled[oc4 + 1u]);
      dotSum += dot(unpackU8Vec4(p2), cbScaled[oc4 + 2u]);
      dotSum += dot(unpackU8Vec4(p3), cbScaled[oc4 + 3u]);
      dotSum += dot(unpackU8Vec4(p4), cbScaled[oc4 + 4u]);
      dotSum += dot(unpackU8Vec4(p5), cbScaled[oc4 + 5u]);
      dotSum += dot(unpackU8Vec4(p6), cbScaled[oc4 + 6u]);
      dotSum += dot(unpackU8Vec4(p7), cbScaled[oc4 + 7u]);
      dotSum += dot(unpackU8Vec4(p8), cbScaled[oc4 + 8u]);
      dotSum += dot(unpackU8Vec4(p9), cbScaled[oc4 + 9u]);
      dotSum += dot(unpackU8Vec4(p10), cbScaled[oc4 + 10u]);
      dotSum += dot(unpackU8Vec4(p11), cbScaled[oc4 + 11u]);
      dotSum += dot(unpackU8Vec4(p12), cbScaled[oc4 + 12u]);
      dotSum += dot(unpackU8Vec4(p13), cbScaled[oc4 + 13u]);
      dotSum += dot(unpackU8Vec4(p14), cbScaled[oc4 + 14u]);
      dotSum += dot(unpackU8Vec4(p15), cbScaled[oc4 + 15u]);
      dotSum += dot(unpackU8Vec4(p16), cbScaled[oc4 + 16u]);
      dotSum += dot(unpackU8Vec4(p17), cbScaled[oc4 + 17u]);
      dotSum += dot(unpackU8Vec4(p18), cbScaled[oc4 + 18u]);
      dotSum += dot(unpackU8Vec4(p19), cbScaled[oc4 + 19u]);
      dotSum += dot(unpackU8Vec4(p20), cbScaled[oc4 + 20u]);
      dotSum += dot(unpackU8Vec4(p21), cbScaled[oc4 + 21u]);
      dotSum += dot(unpackU8Vec4(p22), cbScaled[oc4 + 22u]);
      dotSum += dot(unpackU8Vec4(p23), cbScaled[oc4 + 23u]);
      dotSum += dot(unpackU8Vec4(p24), cbScaled[oc4 + 24u]);
      dotSum += dot(unpackU8Vec4(p25), cbScaled[oc4 + 25u]);
      dotSum += dot(unpackU8Vec4(p26), cbScaled[oc4 + 26u]);
      dotSum += dot(unpackU8Vec4(p27), cbScaled[oc4 + 27u]);
      dotSum += dot(unpackU8Vec4(p28), cbScaled[oc4 + 28u]);
      dotSum += dot(unpackU8Vec4(p29), cbScaled[oc4 + 29u]);
      dotSum += dot(unpackU8Vec4(p30), cbScaled[oc4 + 30u]);
      dotSum += dot(unpackU8Vec4(p31), cbScaled[oc4 + 31u]);
      let dist = wordNorms[w] - 2.0 * dotSum;
      if (w == 0u || dist < bestD) {
        bestD = dist;
        best = w;
      }
    }
    let wordAccumBase = imgIdx * params.words * dim + best * dim;
    let bestCbBase = best * 32u;
    for (var d4: u32 = 0u; d4 < 32u; d4 = d4 + 1u) {
      let x = unpackU8Vec4(descPacked[od4 + d4]);
      let diff = (x - cbScaled[bestCbBase + d4]) * VLAD_ACCUM_SCALE;
      let scaled = clamp(round(diff), clampLo, clampHi);
      let outBase = wordAccumBase + d4 * 4u;
      atomicAdd(&vladAccum[outBase + 0u], i32(scaled.x));
      atomicAdd(&vladAccum[outBase + 1u], i32(scaled.y));
      atomicAdd(&vladAccum[outBase + 2u], i32(scaled.z));
      atomicAdd(&vladAccum[outBase + 3u], i32(scaled.w));
    }
    return;
  }

  for (var w: u32 = 0u; w < params.words; w = w + 1u) {
    let oc4 = w * params.dim4;
    var dotSum: f32 = 0.0;
    for (var d4: u32 = 0u; d4 < params.dim4; d4 = d4 + 1u) {
      let x = unpackU8Vec4(descPacked[od4 + d4]);
      dotSum = dotSum + dot(x, cbScaled[oc4 + d4]);
    }
    let dist = wordNorms[w] - 2.0 * dotSum;
    if (w == 0u || dist < bestD) {
      bestD = dist;
      best = w;
    }
  }

  let wordAccumBase = imgIdx * params.words * dim + best * dim;
  let bestCbBase = best * params.dim4;
  for (var d4: u32 = 0u; d4 < params.dim4; d4 = d4 + 1u) {
    let x = unpackU8Vec4(descPacked[od4 + d4]);
    let diff = (x - cbScaled[bestCbBase + d4]) * VLAD_ACCUM_SCALE;
    let scaled = clamp(round(diff), clampLo, clampHi);
    let outBase = wordAccumBase + d4 * 4u;
    atomicAdd(&vladAccum[outBase + 0u], i32(scaled.x));
    atomicAdd(&vladAccum[outBase + 1u], i32(scaled.y));
    atomicAdd(&vladAccum[outBase + 2u], i32(scaled.z));
    atomicAdd(&vladAccum[outBase + 3u], i32(scaled.w));
  }
}

// ── Entry point 2: normalizeVlad ─────────────────────────────────────────────
// Dispatch: (batchCount, 1, 1) — one workgroup per image.
@group(0) @binding(6) var<storage, read> vladAccumIn: array<i32>;
@group(0) @binding(7) var<storage, read_write> vladOut: array<f32>;

var<workgroup> wgSum: array<f32, 64>;

@compute @workgroup_size(64)
fn normalizeVlad(
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let imgIdx = wgId.x;
  let tid = lid.x;
  let valid = imgIdx < params.batchCount;
  let dim = params.dim4 * 4u;
  let outLen = params.words * dim;
  let imgBase = imgIdx * outLen;

  // Each invocation owns whole word(s) w = tid, tid + 64, ... so per-word L2
  // intra-normalization and signed-sqrt power normalization need zero barriers
  // inside the word loop (keeping all barriers at top-level uniform flow).
  var localTotal: f32 = 0.0;
  if (valid) {
    for (var w: u32 = tid; w < params.words; w = w + 64u) {
      let ow = imgBase + w * dim;
      var wordSq: f32 = 0.0;
      for (var d: u32 = 0u; d < dim; d = d + 1u) {
        let v = f32(vladAccumIn[ow + d]) * VLAD_ACCUM_INV_SCALE;
        wordSq = wordSq + v * v;
      }
      let invWord = select(0.0, 1.0 / sqrt(max(1e-30, wordSq)), wordSq > 0.0);
      for (var d: u32 = 0u; d < dim; d = d + 1u) {
        let v = f32(vladAccumIn[ow + d]) * VLAD_ACCUM_INV_SCALE * invWord;
        let r = sign(v) * sqrt(abs(v));
        vladOut[ow + d] = r;
        localTotal = localTotal + r * r;
      }
    }
  }

  // Unrolled 64-thread reduction for global L2 normalization (7 barriers total).
  wgSum[tid] = localTotal;
  workgroupBarrier();
  if (tid < 32u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 1u]; }
  workgroupBarrier();

  let totalSq = max(0.0, wgSum[0u]);
  let invTotal = select(0.0, 1.0 / sqrt(max(1e-30, totalSq)), totalSq > 0.0);
  if (valid) {
    // Re-walk the same thread-owned word(s) so vladOut has zero cross-thread RAW hazard.
    for (var w: u32 = tid; w < params.words; w = w + 64u) {
      let ow = imgBase + w * dim;
      for (var d: u32 = 0u; d < dim; d = d + 1u) {
        vladOut[ow + d] = vladOut[ow + d] * invTotal;
      }
    }
  }
}

// ── Entry point 3: topKCosine (zero dynamic var<function> arrays) ────────────
// Dispatch: (n, 1, 1) — one workgroup per query image, handles arbitrary k cleanly.
@group(0) @binding(8) var<uniform> tkParams: TopKParams;
@group(0) @binding(9) var<storage, read> vectors: array<vec4<f32>>;
@group(0) @binding(10) var<storage, read_write> topKIndex: array<i32>;
@group(0) @binding(11) var<storage, read_write> topKScore: array<f32>;

var<workgroup> wgTkScore: array<f32, 64>;
var<workgroup> wgTkIdx: array<i32, 64>;

@compute @workgroup_size(64)
fn topKCosine(
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let i = wgId.x;
  let tid = lid.x;
  let n = tkParams.n;
  let dim4 = tkParams.dim4;
  let k = tkParams.k;
  if (i >= n) {
    return;
  }
  let baseI = i * dim4;
  let outBase = i * k;
  let qNaN = bitcast<f32>(0x7fc00000u | (i & 0u));
  let negInf = -3.402823466e+38;

  var prevS: f32 = 3.402823466e+38;
  var prevI: i32 = -1;

  for (var q: u32 = 0u; q < k; q = q + 1u) {
    var localBestS: f32 = negInf;
    var localBestI: i32 = -1;

    for (var j: u32 = tid; j < n; j = j + 64u) {
      if (j == i) { continue; }
      let baseJ = j * dim4;
      var dotSum: f32 = 0.0;
      for (var d: u32 = 0u; d < dim4; d = d + 1u) {
        dotSum = dotSum + dot(vectors[baseI + d], vectors[baseJ + d]);
      }
      // Guard NaN so invalid entries never poison ranking.
      let s = select(0.0, dotSum, dotSum == dotSum);
      let eligible = (q == 0u) || (s < prevS) || (s == prevS && i32(j) > prevI);
      if (eligible && (s > localBestS || (s == localBestS && (localBestI < 0 || i32(j) < localBestI)))) {
        localBestS = s;
        localBestI = i32(j);
      }
    }

    wgTkScore[tid] = localBestS;
    wgTkIdx[tid] = localBestI;
    workgroupBarrier();

    for (var stride: u32 = 32u; stride > 0u; stride = stride >> 1u) {
      if (tid < stride) {
        let oS = wgTkScore[tid + stride];
        let oI = wgTkIdx[tid + stride];
        let mS = wgTkScore[tid];
        let mI = wgTkIdx[tid];
        let takeOther = oI >= 0 && (mI < 0 || oS > mS || (oS == mS && oI < mI));
        if (takeOther) {
          wgTkScore[tid] = oS;
          wgTkIdx[tid] = oI;
        }
      }
      workgroupBarrier();
    }

    let winI = wgTkIdx[0u];
    let winS = wgTkScore[0u];
    if (tid == 0u) {
      if (winI >= 0) {
        topKIndex[outBase + q] = winI;
        topKScore[outBase + q] = winS;
      } else {
        topKIndex[outBase + q] = -1;
        topKScore[outBase + q] = qNaN;
      }
    }
    prevS = winS;
    prevI = winI;
    workgroupBarrier();
  }
}

// ── Entry point 3b: computeSimSymmetric (tiled SGEMM S = V * V^T) ────────────
// Dispatch: (ceil(n / 16), ceil(n / 16), 1) — upper triangle + mirror.
struct SimParams {
  n: u32,
  dim4: u32,
  pad0: u32,
  pad1: u32,
};

@group(0) @binding(18) var<uniform> simParams: SimParams;
@group(0) @binding(19) var<storage, read_write> simOut: array<f32>;

var<workgroup> wgSimA: array<vec4<f32>, 128>; // 16 rows x 8 vec4<f32> = 2 KiB
var<workgroup> wgSimB: array<vec4<f32>, 128>; // 16 cols x 8 vec4<f32> = 2 KiB

@compute @workgroup_size(16, 16)
fn computeSimSymmetric(
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  // Skip lower triangle completely (2x compute reduction).
  if (wgId.y > wgId.x) {
    return;
  }
  let n = simParams.n;
  let dim4 = simParams.dim4;
  let lx = lid.x;
  let ly = lid.y;
  let t = ly * 16u + lx;
  let row = wgId.y * 16u + ly;
  let col = wgId.x * 16u + lx;

  var acc: f32 = 0.0;
  for (var k0: u32 = 0u; k0 < dim4; k0 = k0 + 8u) {
    if (t < 128u) {
      let r = t / 8u;
      let kk = t & 7u;
      let gr = wgId.y * 16u + r;
      let kIdx = k0 + kk;
      wgSimA[t] = select(vec4<f32>(0.0), vectors[gr * dim4 + kIdx], gr < n && kIdx < dim4);
    } else {
      let u = t - 128u;
      let c = u / 8u;
      let kk = u & 7u;
      let gc = wgId.x * 16u + c;
      let kIdx = k0 + kk;
      wgSimB[u] = select(vec4<f32>(0.0), vectors[gc * dim4 + kIdx], gc < n && kIdx < dim4);
    }
    workgroupBarrier();

    let aBase = ly * 8u;
    let bBase = lx * 8u;
    for (var kk: u32 = 0u; kk < 8u; kk = kk + 1u) {
      acc = acc + dot(wgSimA[aBase + kk], wgSimB[bBase + kk]);
    }
    workgroupBarrier();
  }

  if (row < n && col < n && row <= col) {
    let clean = select(0.0, acc, acc == acc);
    simOut[row * n + col] = clean;
    if (row != col) {
      simOut[col * n + row] = clean;
    }
  }
}

// ── Entry point 4: kmeansAssignAccum ─────────────────────────────────────────
// Dispatch: (ceil(nSamples / 64), 1, 1) — one thread per sample descriptor.
struct KmeansParams {
  nSamples: u32,
  dim4: u32,
  words: u32,
  pad0: u32,
};

@group(0) @binding(12) var<uniform> kmParams: KmeansParams;
@group(0) @binding(13) var<storage, read> kmSamples: array<vec4<f32>>;
@group(0) @binding(14) var<storage, read> kmCentroids: array<vec4<f32>>;
@group(0) @binding(15) var<storage, read> kmCentroidNorms: array<f32>;
@group(0) @binding(16) var<storage, read_write> kmSums: array<atomic<i32>>;
@group(0) @binding(17) var<storage, read_write> kmCounts: array<atomic<u32>>;

@compute @workgroup_size(64)
fn kmeansAssignAccum(
  @builtin(global_invocation_id) gid: vec3<u32>,
) {
  let s = gid.x;
  if (s >= kmParams.nSamples || kmParams.words == 0u || kmParams.dim4 == 0u) {
    return;
  }

  let dim4 = kmParams.dim4;
  let sampleBase = s * dim4;
  var best: u32 = 0u;
  var bestD: f32 = 0.0;
  for (var w: u32 = 0u; w < kmParams.words; w = w + 1u) {
    let centBase = w * dim4;
    var dotSum: f32 = 0.0;
    for (var d4: u32 = 0u; d4 < dim4; d4 = d4 + 1u) {
      dotSum = dotSum + dot(kmSamples[sampleBase + d4], kmCentroids[centBase + d4]);
    }
    let dist = kmCentroidNorms[w] - 2.0 * dotSum;
    if (w == 0u || dist < bestD) {
      bestD = dist;
      best = w;
    }
  }

  let dim = dim4 * 4u;
  let sumBase = best * dim;
  let clampLo = vec4<f32>(-KM_CLAMP);
  let clampHi = vec4<f32>(KM_CLAMP);
  for (var d4: u32 = 0u; d4 < dim4; d4 = d4 + 1u) {
    let scaled = clamp(round(kmSamples[sampleBase + d4] * KM_SCALE), clampLo, clampHi);
    let outBase = sumBase + d4 * 4u;
    atomicAdd(&kmSums[outBase + 0u], i32(scaled.x));
    atomicAdd(&kmSums[outBase + 1u], i32(scaled.y));
    atomicAdd(&kmSums[outBase + 2u], i32(scaled.z));
    atomicAdd(&kmSums[outBase + 3u], i32(scaled.w));
  }
  atomicAdd(&kmCounts[best], 1u);
}

// ── Entry point 5: kmeansUpdateCentroids ─────────────────────────────────────
// Dispatch: (words, 1, 1) — one workgroup updates centroid w and its squared norm
// on GPU so all Lloyd iterations execute in a single command submit + readback.
@group(0) @binding(20) var<storage, read> kmSumsIn: array<i32>;
@group(0) @binding(21) var<storage, read> kmCountsIn: array<u32>;
@group(0) @binding(22) var<storage, read_write> kmCentroidsOut: array<f32>;
@group(0) @binding(23) var<storage, read_write> kmCentroidNormsOut: array<f32>;

@compute @workgroup_size(64)
fn kmeansUpdateCentroids(
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let w = wgId.x;
  let tid = lid.x;
  let valid = w < kmParams.words;
  let dim = kmParams.dim4 * 4u;
  let base = w * dim;
  var cnt: u32 = 0u;
  if (valid) {
    cnt = kmCountsIn[w];
  }
  let hasMembers = valid && cnt > 0u;
  let invCnt = select(0.0, KM_INV_SCALE / f32(max(1u, cnt)), hasMembers);

  var localNormSq: f32 = 0.0;
  if (hasMembers) {
    for (var d: u32 = tid; d < dim; d = d + 64u) {
      let val = f32(kmSumsIn[base + d]) * invCnt;
      kmCentroidsOut[base + d] = val;
      localNormSq = localNormSq + val * val;
    }
  }

  wgSum[tid] = localNormSq;
  workgroupBarrier();
  if (tid < 32u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 1u]; }
  workgroupBarrier();

  if (tid == 0u && hasMembers) {
    kmCentroidNormsOut[w] = wgSum[0u];
  }
}
