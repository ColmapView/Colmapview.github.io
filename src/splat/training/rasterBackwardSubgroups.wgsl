const BATCH = 64u;
const MIN_ALPHA = 1.0 / 255.0;
const MAX_ALPHA = 0.99;
const STRIDE = 13u;

override SG_WIDE: bool = false;
// 0u = never track densification stats, 1u = always track, 2u = dynamic from frame.step.
override TRACK_MODE: u32 = 2u;

struct Ray {
  mask: vec2u,
  base: u32,
  xy: u32,
  lastHitPlus1: vec4u,
  g0_t0: vec4f,
  g1_t1: vec4f,
  g2_t2: vec4f,
  g3_t3: vec4f,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> projected: array<Projected>;
@group(0) @binding(2) var<storage, read> ranges: array<vec2u>;
@group(0) @binding(3) var<storage, read> pairs: array<vec2u>;
@group(0) @binding(4) var<storage, read> photographs: array<u32>;
@group(0) @binding(5) var<storage, read_write> gradients: array<Gradient>;
@group(0) @binding(6) var<storage, read_write> stats: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read> masks: array<vec2u>;
@group(0) @binding(8) var<storage, read> image: array<f32>;
@group(0) @binding(9) var<storage, read> rays: array<Ray>;
@group(0) @binding(10) var<storage, read> tileOrder: array<u32>;
@group(0) @binding(11) var<storage, read_write> raysOut: array<Ray>;
@group(0) @binding(12) var<storage, read> viewExposures: array<vec4f>;
@group(0) @binding(13) var<storage, read_write> exposureGrad: array<atomic<i32>>;

struct TileSplat {
  lower: vec3f,
  id: u32,
  color: vec4f,
  center: vec2f,
}

var<workgroup> cache: array<TileSplat, BATCH>;
var<workgroup> partials: array<atomic<i32>, BATCH * STRIDE>;
var<workgroup> replayRange: vec3u;
var<workgroup> batchHits: array<array<atomic<u32>, 2>, 2>;

fn stageSplat(lane: u32, pairIndex: u32) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  cache[lane] = TileSplat(p.conic.xyz, id, p.color, p.center.xy);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

fn toFixedCell(value: f32) -> i32 {
  return select(0, i32(round(clamp(value * 65536.0, -8388606.0, 8388606.0))), value == value);
}

// 1-lane-per-splat publish: zero idle threads when !track, skips zero stores,
// and batches all L2 atomics for a splat onto the same 64 B cache line.
fn publishSplat(k: u32, id: u32, track: bool) {
  let baseIdx = k * STRIDE;
  var carry = vec4i(0);
  var anyWrap = false;
  let limit = select(9u, 12u, track);
  for (var j = 0u; j < limit; j++) {
    let sum = atomicExchange(&partials[baseIdx + j], 0);
    let fixed = i32(round(f32(sum) * 0.25));
    if (fixed != 0) {
      let old = atomicAdd(&gradients[id].values[j], fixed);
      let next = old + fixed;
      if (((next ^ old) & (next ^ fixed)) < 0) {
        let dir = select(-1, 1, fixed > 0);
        let grp = j / 3u;
        let off = j - grp * 3u;
        carry[grp] += dir << (off * 10u);
        anyWrap = true;
      }
    }
  }
  if (anyWrap) {
    if (carry.x != 0) { atomicAdd(&gradients[id].values[12], carry.x); }
    if (carry.y != 0) { atomicAdd(&gradients[id].values[13], carry.y); }
    if (carry.z != 0) { atomicAdd(&gradients[id].values[14], carry.z); }
    if (carry.w != 0) { atomicAdd(&gradients[id].values[15], carry.w); }
  }
}

@compute @workgroup_size(64)
fn backward(@builtin(workgroup_id) tile: vec3u,
            @builtin(local_invocation_index) lane: u32,
            @builtin(subgroup_invocation_id) sgLane: u32,
            @builtin(subgroup_size) sgSize: u32) {
  let totalTiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  let index = tileOrder[tile.x];
  let validTile = index < totalTiles;
  let slot = select(0u, index * BATCH + lane, validTile);
  if (lane == 0u) {
    if (validTile) {
      replayRange = vec3u(ranges[index], rays[slot].base);
    } else {
      replayRange = vec3u(0u);
    }
  }
  let span = workgroupUniformLoad(&replayRange);
  if (!validTile || span.x == span.y) { return; }
  var base = span.z;
  let ray = rays[slot];
  let pixel0 = vec2f(unpackPixel(ray.xy)) + vec2f(0.5);
  let lastHitPlus1 = ray.lastHitPlus1;
  let rg0 = ray.g0_t0.xyz;
  let rg1 = ray.g1_t1.xyz;
  let rg2 = ray.g2_t2.xyz;
  let rg3 = ray.g3_t3.xyz;
  let track = select(
    frame.step > frame.densifyFrom && frame.step <= frame.densifyTo,
    TRACK_MODE == 1u,
    TRACK_MODE < 2u,
  );
  let word = lane >> 5u;
  let local = lane & 31u;
  var curBuf = 0u;
  var curMask = ray.mask;
  var curSubMask = vec2u(subgroupOr(curMask.x), subgroupOr(curMask.y));
  if (subgroupElect()) {
    if (curSubMask.x != 0u) { atomicOr(&batchHits[0][0], curSubMask.x); }
    if (curSubMask.y != 0u) { atomicOr(&batchHits[0][1], curSubMask.y); }
  }
  var t = vec4f(ray.g0_t0.w, ray.g1_t1.w, ray.g2_t2.w, ray.g3_t3.w);
  let bg = frame.bgColor.rgb;
  var tail = vec4f(dot(rg0, bg), dot(rg1, bg), dot(rg2, bg), dot(rg3, bg));
  let activeWords = select(9u, 12u, track);
  loop {
    // Barrier 1: hit-mask writes for curBuf visible; previous publishSplat() clears finished.
    workgroupBarrier();
    let hit0 = atomicLoad(&batchHits[curBuf][0]);
    let hit1 = atomicLoad(&batchHits[curBuf][1]);
    let anyHit = (hit0 | hit1) != 0u;
    let hits = select(hit0, hit1, word != 0u);
    let myHit = (hits & (1u << local)) != 0u;
    if (myHit) { stageSplat(lane, base + lane); }
    // Barrier 2: cache[] writes visible; all loads of batchHits[curBuf] complete before reset.
    workgroupBarrier();
    if (lane == 0u && anyHit) {
      atomicStore(&batchHits[curBuf][0], 0u);
      atomicStore(&batchHits[curBuf][1], 0u);
    }
    // Split 2-word subgroup-uniform walk (32..63 then 0..31) with zero per-splat upper selects.
    // subWord comes from subgroupOr() and only clears bits uniformly per subgroup.
    for (var wIdx = 1; wIdx >= 0; wIdx--) {
      let wordOff = select(0u, 32u, wIdx != 0);
      var subWord = select(curSubMask.x, curSubMask.y, wIdx != 0);
      let laneWord = select(curMask.x, curMask.y, wIdx != 0);
      @diagnostic(off, subgroup_uniformity) while (subWord != 0u) {
        let j = firstLeadingBit(subWord);
        let k = j + wordOff;
        let bit = 1u << j;
        subWord ^= bit;
        let laneHit = (laneWord & bit) != 0u;
        let sIdx = base + k;
        let activePx = vec4u(sIdx) < lastHitPlus1;
        var dCenter = vec2f(0.0);
        var dShape = vec3f(0.0);
        var dColor = vec3f(0.0);
        var dPeak = 0.0;
        var dAbs = vec2f(0.0);
        var dBlend = 0.0;
        if (laneHit && any(activePx)) {
          let g = cache[k];
          let d = pixel0 - g.center;
          let u0 = dot(g.lower.xy, d);
          let vz0 = g.lower.z * d.y;
          let u1 = u0 + g.lower.x;
          let u2 = u0 + g.lower.y;
          let u3 = u1 + g.lower.y;
          let vz1 = vz0 + g.lower.z;
          let vz0_2 = vz0 * vz0;
          let vz1_2 = vz1 * vz1;
          let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
          let density = select(vec4f(0.0), exp2(-0.7213475204444817 * q), activePx);
          let raw = g.color.w * density;
          let hitPx = activePx & (raw >= vec4f(MIN_ALPHA));
          if (any(hitPx)) {
            if (hitPx.x) {
              let a = min(MAX_ALPHA, raw.x);
              t.x = min(1.0, t.x / (1.0 - a));
              let blend = t.x * a;
              let difference = dot(rg0, g.color.rgb) - tail.x;
              tail.x += a * difference;
              dColor += blend * rg0;
              let dAlpha = select(0.0, t.x * difference, raw.x <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u0, vz0);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.x;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.y) {
              let a = min(MAX_ALPHA, raw.y);
              t.y = min(1.0, t.y / (1.0 - a));
              let blend = t.y * a;
              let difference = dot(rg1, g.color.rgb) - tail.y;
              tail.y += a * difference;
              dColor += blend * rg1;
              let dAlpha = select(0.0, t.y * difference, raw.y <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u1, vz0);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.y;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.z) {
              let a = min(MAX_ALPHA, raw.z);
              t.z = min(1.0, t.z / (1.0 - a));
              let blend = t.z * a;
              let difference = dot(rg2, g.color.rgb) - tail.z;
              tail.z += a * difference;
              dColor += blend * rg2;
              let dAlpha = select(0.0, t.z * difference, raw.z <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u2, vz1);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.z;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.w) {
              let a = min(MAX_ALPHA, raw.w);
              t.w = min(1.0, t.w / (1.0 - a));
              let blend = t.w * a;
              let difference = dot(rg3, g.color.rgb) - tail.w;
              tail.w += a * difference;
              dColor += blend * rg3;
              let dAlpha = select(0.0, t.w * difference, raw.w <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u3, vz1);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.w;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
          }
        }
        // Branch-free select keeps every subgroupAdd in uniform control flow and kills each sum immediately.
        let baseIdx = k * STRIDE;
        if (SG_WIDE || sgSize >= 12u) {
          var laneVal = 0;
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dCenter.x)), sgLane == 0u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dCenter.y)), sgLane == 1u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.x)), sgLane == 2u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.y)), sgLane == 3u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.z)), sgLane == 4u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.r)), sgLane == 5u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.g)), sgLane == 6u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.b)), sgLane == 7u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dPeak)), sgLane == 8u);
          if (track) {
            laneVal = select(laneVal, subgroupAdd(toFixedCell(dAbs.x)), sgLane == 9u);
            laneVal = select(laneVal, subgroupAdd(toFixedCell(dAbs.y)), sgLane == 10u);
            laneVal = select(laneVal, subgroupAdd(toFixedCell(dBlend)), sgLane == 11u);
          }
          if (sgLane < activeWords && laneVal != 0) {
            atomicAdd(&partials[baseIdx + sgLane], laneVal);
          }
        } else {
          let s0 = subgroupAdd(toFixedCell(dCenter.x));
          let s1 = subgroupAdd(toFixedCell(dCenter.y));
          let s2 = subgroupAdd(toFixedCell(dShape.x));
          let s3 = subgroupAdd(toFixedCell(dShape.y));
          let s4 = subgroupAdd(toFixedCell(dShape.z));
          let s5 = subgroupAdd(toFixedCell(dColor.r));
          let s6 = subgroupAdd(toFixedCell(dColor.g));
          let s7 = subgroupAdd(toFixedCell(dColor.b));
          let s8 = subgroupAdd(toFixedCell(dPeak));
          var s9 = 0; var s10 = 0; var s11 = 0;
          if (track) {
            s9 = subgroupAdd(toFixedCell(dAbs.x));
            s10 = subgroupAdd(toFixedCell(dAbs.y));
            s11 = subgroupAdd(toFixedCell(dBlend));
          }
          if (sgLane == 0u) {
            if (s0 != 0) { atomicAdd(&partials[baseIdx + 0u], s0); }
            if (s1 != 0) { atomicAdd(&partials[baseIdx + 1u], s1); }
            if (s2 != 0) { atomicAdd(&partials[baseIdx + 2u], s2); }
            if (s3 != 0) { atomicAdd(&partials[baseIdx + 3u], s3); }
            if (s4 != 0) { atomicAdd(&partials[baseIdx + 4u], s4); }
            if (s5 != 0) { atomicAdd(&partials[baseIdx + 5u], s5); }
            if (s6 != 0) { atomicAdd(&partials[baseIdx + 6u], s6); }
            if (s7 != 0) { atomicAdd(&partials[baseIdx + 7u], s7); }
            if (s8 != 0) { atomicAdd(&partials[baseIdx + 8u], s8); }
            if (track) {
              if (s9 != 0) { atomicAdd(&partials[baseIdx + 9u], s9); }
              if (s10 != 0) { atomicAdd(&partials[baseIdx + 10u], s10); }
              if (s11 != 0) { atomicAdd(&partials[baseIdx + 11u], s11); }
            }
          }
        }
      }
    }
    // Prefetch next batch mask right before Barrier 3 so nextMask/nextSubMask stay dead across subWalk.
    let hasNext = base != span.x;
    let nextBuf = curBuf ^ 1u;
    var nextMask = vec2u(0u);
    var nextSubMask = vec2u(0u);
    if (hasNext) {
      nextMask = masks[base - BATCH + lane];
      nextSubMask = vec2u(subgroupOr(nextMask.x), subgroupOr(nextMask.y));
      if (subgroupElect()) {
        if (nextSubMask.x != 0u) { atomicOr(&batchHits[nextBuf][0], nextSubMask.x); }
        if (nextSubMask.y != 0u) { atomicOr(&batchHits[nextBuf][1], nextSubMask.y); }
      }
    }
    // Barrier 3: partials[] writes & batchHits[nextBuf] visible; batchHits[curBuf] reset complete.
    workgroupBarrier();
    if (myHit) {
      publishSplat(lane, cache[lane].id, track);
    }
    if (!hasNext) { break; }
    base -= BATCH;
    curMask = nextMask;
    curSubMask = nextSubMask;
    curBuf = nextBuf;
  }
}

// Single-warp half-tile backward (@workgroup_size(32), requires sgMin==sgMax==32).
// Eliminates partials[] and batchHits[] shared memory and publishes directly per splat.
@compute @workgroup_size(32)
fn backwardWarp32(@builtin(workgroup_id) wg: vec3u,
                  @builtin(local_invocation_index) lane: u32,
                  @builtin(subgroup_invocation_id) sgLane: u32) {
  let totalTiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  let tileRank = wg.x >> 1u;
  let halfIdx = wg.x & 1u;
  let index = tileOrder[tileRank];
  let validTile = index < totalTiles;
  let cellLane = halfIdx * 32u + lane;
  let slot = select(0u, index * BATCH + cellLane, validTile);
  if (lane == 0u) {
    if (validTile) {
      replayRange = vec3u(ranges[index], rays[slot].base);
    } else {
      replayRange = vec3u(0u);
    }
  }
  let span = workgroupUniformLoad(&replayRange);
  if (!validTile || span.x == span.y) { return; }
  var base = span.z;
  let ray = rays[slot];
  let pixel0 = vec2f(unpackPixel(ray.xy)) + vec2f(0.5);
  let lastHitPlus1 = ray.lastHitPlus1;
  let rg0 = ray.g0_t0.xyz;
  let rg1 = ray.g1_t1.xyz;
  let rg2 = ray.g2_t2.xyz;
  let rg3 = ray.g3_t3.xyz;
  let track = select(
    frame.step > frame.densifyFrom && frame.step <= frame.densifyTo,
    TRACK_MODE == 1u,
    TRACK_MODE < 2u,
  );
  var curMask = ray.mask;
  var curSubMask = vec2u(subgroupOr(curMask.x), subgroupOr(curMask.y));
  var t = vec4f(ray.g0_t0.w, ray.g1_t1.w, ray.g2_t2.w, ray.g3_t3.w);
  let bg = frame.bgColor.rgb;
  var tail = vec4f(dot(rg0, bg), dot(rg1, bg), dot(rg2, bg), dot(rg3, bg));
  let activeWords = select(9u, 12u, track);
  loop {
    let bit = 1u << lane;
    if ((curSubMask.x & bit) != 0u) { stageSplat(lane, base + lane); }
    if ((curSubMask.y & bit) != 0u) { stageSplat(32u + lane, base + 32u + lane); }
    workgroupBarrier();
    for (var wIdx = 1; wIdx >= 0; wIdx--) {
      let wordOff = select(0u, 32u, wIdx != 0);
      var subWord = select(curSubMask.x, curSubMask.y, wIdx != 0);
      let laneWord = select(curMask.x, curMask.y, wIdx != 0);
      @diagnostic(off, subgroup_uniformity) while (subWord != 0u) {
        let j = firstLeadingBit(subWord);
        let k = j + wordOff;
        let bitJ = 1u << j;
        subWord ^= bitJ;
        let laneHit = (laneWord & bitJ) != 0u;
        let sIdx = base + k;
        let activePx = vec4u(sIdx) < lastHitPlus1;
        var dCenter = vec2f(0.0);
        var dShape = vec3f(0.0);
        var dColor = vec3f(0.0);
        var dPeak = 0.0;
        var dAbs = vec2f(0.0);
        var dBlend = 0.0;
        if (laneHit && any(activePx)) {
          let g = cache[k];
          let d = pixel0 - g.center;
          let u0 = dot(g.lower.xy, d);
          let vz0 = g.lower.z * d.y;
          let u1 = u0 + g.lower.x;
          let u2 = u0 + g.lower.y;
          let u3 = u1 + g.lower.y;
          let vz1 = vz0 + g.lower.z;
          let vz0_2 = vz0 * vz0;
          let vz1_2 = vz1 * vz1;
          let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
          let density = select(vec4f(0.0), exp2(-0.7213475204444817 * q), activePx);
          let raw = g.color.w * density;
          let hitPx = activePx & (raw >= vec4f(MIN_ALPHA));
          if (any(hitPx)) {
            if (hitPx.x) {
              let a = min(MAX_ALPHA, raw.x);
              t.x = min(1.0, t.x / (1.0 - a));
              let blend = t.x * a;
              let difference = dot(rg0, g.color.rgb) - tail.x;
              tail.x += a * difference;
              dColor += blend * rg0;
              let dAlpha = select(0.0, t.x * difference, raw.x <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u0, vz0);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.x;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.y) {
              let a = min(MAX_ALPHA, raw.y);
              t.y = min(1.0, t.y / (1.0 - a));
              let blend = t.y * a;
              let difference = dot(rg1, g.color.rgb) - tail.y;
              tail.y += a * difference;
              dColor += blend * rg1;
              let dAlpha = select(0.0, t.y * difference, raw.y <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u1, vz0);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.y;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.z) {
              let a = min(MAX_ALPHA, raw.z);
              t.z = min(1.0, t.z / (1.0 - a));
              let blend = t.z * a;
              let difference = dot(rg2, g.color.rgb) - tail.z;
              tail.z += a * difference;
              dColor += blend * rg2;
              let dAlpha = select(0.0, t.z * difference, raw.z <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u2, vz1);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.z;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.w) {
              let a = min(MAX_ALPHA, raw.w);
              t.w = min(1.0, t.w / (1.0 - a));
              let blend = t.w * a;
              let difference = dot(rg3, g.color.rgb) - tail.w;
              tail.w += a * difference;
              dColor += blend * rg3;
              let dAlpha = select(0.0, t.w * difference, raw.w <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u3, vz1);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.w;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
          }
        }
        var laneVal = 0;
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dCenter.x)), sgLane == 0u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dCenter.y)), sgLane == 1u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.x)), sgLane == 2u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.y)), sgLane == 3u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.z)), sgLane == 4u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.r)), sgLane == 5u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.g)), sgLane == 6u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.b)), sgLane == 7u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dPeak)), sgLane == 8u);
        if (track) {
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dAbs.x)), sgLane == 9u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dAbs.y)), sgLane == 10u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dBlend)), sgLane == 11u);
        }
        let gId = cache[k].id;
        let fixed = i32(round(f32(laneVal) * 0.25));
        var wrapped = false;
        if (sgLane < activeWords && fixed != 0) {
          let old = atomicAdd(&gradients[gId].values[sgLane], fixed);
          let next = old + fixed;
          wrapped = ((next ^ old) & (next ^ fixed)) < 0;
        }
        if (subgroupAny(wrapped)) {
          if (wrapped) {
            let dir = select(-1, 1, fixed > 0);
            let grp = sgLane / 3u;
            let off = sgLane - grp * 3u;
            atomicAdd(&gradients[gId].values[12u + grp], dir << (off * 10u));
          }
        }
      }
    }
    if (base == span.x) { break; }
    base -= BATCH;
    curMask = masks[base + cellLane];
    curSubMask = vec2u(subgroupOr(curMask.x), subgroupOr(curMask.y));
    workgroupBarrier();
  }
}

// ---------------------------------------------------------------------------
// Subgroup-accelerated fused 7x7 separable SSIM + L1 + L2 loss kernel.
// Identical math to raster.wgsl::loss with a 1-barrier subgroupAdd reduction.
// ---------------------------------------------------------------------------
const GW0 = 0.39905028;
const GW1 = 0.24203623;
const GW2 = 0.05400558;
const GW3 = 0.00443305;

const LOSS_IN_W = 28u;
const LOSS_IN_H = 20u;
const LOSS_IN = LOSS_IN_W * LOSS_IN_H;
const LOSS_HM_W = 22u;
const LOSS_HM_H = 20u;
const LOSS_HM = LOSS_HM_W * LOSS_HM_H;
const LOSS_BRP_W = 22u;
const LOSS_BRP_H = 14u;
const LOSS_BRP = LOSS_BRP_W * LOSS_BRP_H;
const LOSS_HBRP_W = 16u;
const LOSS_HBRP_H = 14u;
const LOSS_HBRP = LOSS_HBRP_W * LOSS_HBRP_H;

var<workgroup> slPhoto: array<u32, LOSS_IN>;
var<workgroup> slWorkA: array<vec4f, LOSS_HM>;
var<workgroup> slWorkB: array<f32, 3u * LOSS_BRP>;
var<workgroup> wgLossErr: atomic<u32>;
var<workgroup> wgLossCnt: atomic<u32>;

fn products(x: f32, y: f32) -> vec4f {
  return vec4f(x, y, x * x + y * y, x * y);
}

fn unpackChannel(packed: u32, shift: u32) -> f32 {
  return f32((packed >> shift) & 255u) * (1.0 / 255.0);
}

fn ssimCoefficients(m: vec4f) -> vec3f {
  let meansSq = dot(m.xy, m.xy);
  let invLumDen = 1.0 / (meansSq + 0.0001);
  let invVarDen = 1.0 / (max(0.0, m.z - meansSq) + 0.0009);
  let lum = (2.0 * m.x * m.y + 0.0001) * invLumDen;
  let structure = (2.0 * (m.w - m.x * m.y) + 0.0009) * invVarDen;
  let dMean = (2.0 * structure * (m.y - lum * m.x)) * invLumDen;
  let dCov = (2.0 * lum) * invVarDen;
  return vec3f(dMean + dCov * (structure * m.x - m.y), -dCov * structure, dCov);
}

fn loadRgb(index: u32, pixels: u32) -> vec3f {
  return vec3f(image[index], image[pixels + index], image[2u * pixels + index]);
}

@compute @workgroup_size(128)
fn lossSubgroups(@builtin(workgroup_id) block: vec3u, @builtin(local_invocation_index) lane: u32) {
  let dims = vec2u(frame.width, frame.height);
  let dimsI = vec2i(min(dims, vec2u(65535u)));
  let pixels = dims.x * dims.y;
  let tileCols = (dims.x + 15u) / 16u;
  let tileRows = (dims.y + 15u) / 16u;
  let tileCol = block.x;
  let tileRow = block.y >> 1u;
  let halfIdx = block.y & 1u;
  let tileValid = tileCol < tileCols && tileRow < tileRows;
  let halfOrigin = vec2u(tileCol * 16u, tileRow * 16u + halfIdx * 8u);
  let originI = vec2i(halfOrigin);
  let local = vec2u(lane & 15u, lane >> 4u);
  let xy = halfOrigin + local;
  let valid = tileValid && all(xy < dims);
  let useExposure = frame.exposureEnabled != 0u;
  var expR0 = vec4f(1.0, 0.0, 0.0, 0.0);
  var expR1 = vec4f(0.0, 1.0, 0.0, 0.0);
  var expR2 = vec4f(0.0, 0.0, 1.0, 0.0);
  if (useExposure) {
    let eb = frame.viewIndex * 3u;
    expR0 = viewExposures[eb];
    expR1 = viewExposures[eb + 1u];
    expR2 = viewExposures[eb + 2u];
  }
  var xRaw = vec3f(0.0);
  var x = vec3f(0.0);
  var y = vec3f(0.0);
  if (valid) {
    let i = xy.y * dims.x + xy.x;
    xRaw = loadRgb(i, pixels);
    x = select(xRaw, vec3f(dot(expR0.xyz, xRaw) + expR0.w, dot(expR1.xyz, xRaw) + expR1.w, dot(expR2.xyz, xRaw) + expR2.w), useExposure);
    y = unpack4x8unorm(photographs[i]).rgb;
  }
  var dSsim = vec3f(0.0);
  if (frame.ssimWeight > 0.0) {
    let inOrigin = originI - vec2i(6, 6);
    let initInY = lane / LOSS_IN_W;
    let initInX = lane - initInY * LOSS_IN_W;
    var lx = initInX;
    var ly = initInY;
    for (var idx = lane; idx < LOSS_IN; idx += 128u) {
      let px = inOrigin + vec2i(i32(lx), i32(ly));
      var p = 0u;
      if (all(px >= vec2i(0)) && all(px < dimsI)) {
        p = photographs[u32(px.y) * dims.x + u32(px.x)];
      }
      slPhoto[idx] = p;
      lx += 16u;
      ly += 4u;
      if (lx >= LOSS_IN_W) { lx -= LOSS_IN_W; ly += 1u; }
    }
    let initHmY = lane / LOSS_HM_W;
    let initHmX = lane - initHmY * LOSS_HM_W;
    for (var channel = 0u; channel < 3u; channel++) {
      let planeBase = channel * pixels;
      let shift = channel * 8u;
      lx = initInX;
      ly = initInY;
      for (var idx = lane; idx < LOSS_IN; idx += 128u) {
        let px = inOrigin + vec2i(i32(lx), i32(ly));
        var xv = 0.0;
        if (all(px >= vec2i(0)) && all(px < dimsI)) {
          let pIdx = u32(px.y) * dims.x + u32(px.x);
          if (useExposure) {
            let prgb = loadRgb(pIdx, pixels);
            let er = select(select(expR0, expR1, channel == 1u), expR2, channel == 2u);
            xv = dot(er.xyz, prgb) + er.w;
          } else {
            xv = image[planeBase + pIdx];
          }
        }
        slWorkB[idx] = xv;
        lx += 16u;
        ly += 4u;
        if (lx >= LOSS_IN_W) { lx -= LOSS_IN_W; ly += 1u; }
      }
      workgroupBarrier();
      var hx = initHmX;
      var hy = initHmY;
      for (var row = lane; row < LOSS_HM; row += 128u) {
        let center = hy * LOSS_IN_W + hx + 3u;
        slWorkA[row] = GW0 * products(slWorkB[center], unpackChannel(slPhoto[center], shift))
          + GW1 * (products(slWorkB[center - 1u], unpackChannel(slPhoto[center - 1u], shift))
                 + products(slWorkB[center + 1u], unpackChannel(slPhoto[center + 1u], shift)))
          + GW2 * (products(slWorkB[center - 2u], unpackChannel(slPhoto[center - 2u], shift))
                 + products(slWorkB[center + 2u], unpackChannel(slPhoto[center + 2u], shift)))
          + GW3 * (products(slWorkB[center - 3u], unpackChannel(slPhoto[center - 3u], shift))
                 + products(slWorkB[center + 3u], unpackChannel(slPhoto[center + 3u], shift)));
        hx += 18u;
        hy += 5u;
        if (hx >= LOSS_HM_W) { hx -= LOSS_HM_W; hy += 1u; }
      }
      workgroupBarrier();
      var cx = initHmX;
      var cy = initHmY;
      for (var idx = lane; idx < LOSS_BRP; idx += 128u) {
        let px = originI + vec2i(i32(cx) - 3, i32(cy) - 3);
        var c = vec3f(0.0);
        if (all(px >= vec2i(0)) && all(px < dimsI)) {
          let center = (cy + 3u) * LOSS_HM_W + cx;
          let m = GW0 * slWorkA[center]
            + GW1 * (slWorkA[center - LOSS_HM_W] + slWorkA[center + LOSS_HM_W])
            + GW2 * (slWorkA[center - 2u * LOSS_HM_W] + slWorkA[center + 2u * LOSS_HM_W])
            + GW3 * (slWorkA[center - 3u * LOSS_HM_W] + slWorkA[center + 3u * LOSS_HM_W]);
          c = ssimCoefficients(m);
        }
        slWorkB[idx] = c.x;
        slWorkB[LOSS_BRP + idx] = c.y;
        slWorkB[2u * LOSS_BRP + idx] = c.z;
        cx += 18u;
        cy += 5u;
        if (cx >= LOSS_BRP_W) { cx -= LOSS_BRP_W; cy += 1u; }
      }
      workgroupBarrier();
      for (var idx = lane; idx < LOSS_HBRP; idx += 128u) {
        let hy = idx >> 4u;
        let hx = idx & 15u;
        let cB = hy * LOSS_BRP_W + hx + 3u;
        let cR = LOSS_BRP + cB;
        let cP = 2u * LOSS_BRP + cB;
        let hb = GW0 * slWorkB[cB]
          + GW1 * (slWorkB[cB - 1u] + slWorkB[cB + 1u])
          + GW2 * (slWorkB[cB - 2u] + slWorkB[cB + 2u])
          + GW3 * (slWorkB[cB - 3u] + slWorkB[cB + 3u]);
        let hr = GW0 * slWorkB[cR]
          + GW1 * (slWorkB[cR - 1u] + slWorkB[cR + 1u])
          + GW2 * (slWorkB[cR - 2u] + slWorkB[cR + 2u])
          + GW3 * (slWorkB[cR - 3u] + slWorkB[cR + 3u]);
        let hp = GW0 * slWorkB[cP]
          + GW1 * (slWorkB[cP - 1u] + slWorkB[cP + 1u])
          + GW2 * (slWorkB[cP - 2u] + slWorkB[cP + 2u])
          + GW3 * (slWorkB[cP - 3u] + slWorkB[cP + 3u]);
        slWorkA[idx] = vec4f(hb, hr, hp, 0.0);
      }
      workgroupBarrier();
      if (valid) {
        let center = (local.y + 3u) * LOSS_HBRP_W + local.x;
        let brp = (GW0 * slWorkA[center]
          + GW1 * (slWorkA[center - LOSS_HBRP_W] + slWorkA[center + LOSS_HBRP_W])
          + GW2 * (slWorkA[center - 2u * LOSS_HBRP_W] + slWorkA[center + 2u * LOSS_HBRP_W])
          + GW3 * (slWorkA[center - 3u * LOSS_HBRP_W] + slWorkA[center + 3u * LOSS_HBRP_W])).xyz;
        dSsim[channel] = brp.x + brp.y * x[channel] + brp.z * y[channel];
      }
      workgroupBarrier();
    }
  }
  var err = 0u;
  var cnt = 0u;
  var expGradOut = vec3f(0.0);
  let cellSlot = (tileRow * tileCols + tileCol) * BATCH + halfIdx * 32u + (local.y >> 1u) * 8u + (local.x >> 1u);
  let sub = ((local.y & 1u) << 1u) | (local.x & 1u);
  if (valid) {
    let diff = x - y;
    let clampedSsim = clamp(dSsim, vec3f(-25.0), vec3f(25.0));
    let charb = diff * inverseSqrt(diff * diff + 1e-4);
    let grad = ((1.0 - frame.ssimWeight) * charb - frame.ssimWeight * clampedSsim + diff) / 3.0;
    expGradOut = grad;
    let gradOut = select(
      grad,
      vec3f(
        expR0.x * grad.x + expR1.x * grad.y + expR2.x * grad.z,
        expR0.y * grad.x + expR1.y * grad.y + expR2.y * grad.z,
        expR0.z * grad.x + expR1.z * grad.y + expR2.z * grad.z,
      ),
      useExposure,
    );
    switch sub {
      case 0u: {
        raysOut[cellSlot].g0_t0.x = gradOut.x;
        raysOut[cellSlot].g0_t0.y = gradOut.y;
        raysOut[cellSlot].g0_t0.z = gradOut.z;
      }
      case 1u: {
        raysOut[cellSlot].g1_t1.x = gradOut.x;
        raysOut[cellSlot].g1_t1.y = gradOut.y;
        raysOut[cellSlot].g1_t1.z = gradOut.z;
      }
      case 2u: {
        raysOut[cellSlot].g2_t2.x = gradOut.x;
        raysOut[cellSlot].g2_t2.y = gradOut.y;
        raysOut[cellSlot].g2_t2.z = gradOut.z;
      }
      default: {
        raysOut[cellSlot].g3_t3.x = gradOut.x;
        raysOut[cellSlot].g3_t3.y = gradOut.y;
        raysOut[cellSlot].g3_t3.z = gradOut.z;
      }
    }
    err = u32(round(dot(abs(diff), vec3f(1024.0 / 3.0))));
    cnt = 1u;
  } else if (tileValid) {
    switch sub {
      case 0u: {
        raysOut[cellSlot].g0_t0.x = 0.0;
        raysOut[cellSlot].g0_t0.y = 0.0;
        raysOut[cellSlot].g0_t0.z = 0.0;
      }
      case 1u: {
        raysOut[cellSlot].g1_t1.x = 0.0;
        raysOut[cellSlot].g1_t1.y = 0.0;
        raysOut[cellSlot].g1_t1.z = 0.0;
      }
      case 2u: {
        raysOut[cellSlot].g2_t2.x = 0.0;
        raysOut[cellSlot].g2_t2.y = 0.0;
        raysOut[cellSlot].g2_t2.z = 0.0;
      }
      default: {
        raysOut[cellSlot].g3_t3.x = 0.0;
        raysOut[cellSlot].g3_t3.y = 0.0;
        raysOut[cellSlot].g3_t3.z = 0.0;
      }
    }
  }
  let sErr = subgroupAdd(err);
  let sCnt = subgroupAdd(cnt);
  if (subgroupElect()) {
    if (sErr != 0u) { atomicAdd(&wgLossErr, sErr); }
    if (sCnt != 0u) { atomicAdd(&wgLossCnt, sCnt); }
  }
  workgroupBarrier();
  if (lane == 0u) {
    let totalErr = atomicLoad(&wgLossErr);
    let totalCnt = atomicLoad(&wgLossCnt);
    if (totalErr != 0u) { atomicAdd(&stats[0], totalErr); }
    if (totalCnt != 0u) { atomicAdd(&stats[1], totalCnt); }
    if (all(block.xy == vec2u(0u))) {
      atomicStore(&stats[3], frame.count);
    }
  }
  if (useExposure) {
    let pxScale = 16777216.0 / max(1.0, f32(pixels));
    let xr = vec4f(xRaw, 1.0);
    for (var row = 0u; row < 3u; row++) {
      let gv = select(vec4f(0.0), expGradOut[row] * xr, valid);
      slWorkB[lane] = gv.x;
      slWorkB[128u + lane] = gv.y;
      slWorkB[256u + lane] = gv.z;
      slWorkB[384u + lane] = gv.w;
      workgroupBarrier();
      for (var s = 64u; s > 0u; s >>= 1u) {
        if (lane < s) {
          slWorkB[lane] += slWorkB[lane + s];
          slWorkB[128u + lane] += slWorkB[128u + lane + s];
          slWorkB[256u + lane] += slWorkB[256u + lane + s];
          slWorkB[384u + lane] += slWorkB[384u + lane + s];
        }
        workgroupBarrier();
      }
      if (lane < 4u) {
        let sum = slWorkB[lane * 128u];
        let fixed = i32(round(clamp(sum * pxScale, -134217728.0, 134217728.0)));
        if (fixed != 0) {
          atomicAdd(&exposureGrad[row * 4u + lane], fixed);
        }
      }
      workgroupBarrier();
    }
  }
}
