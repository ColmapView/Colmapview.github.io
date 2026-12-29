// InstantGS-style multi-view mini-batching (B = 2 or 4 views / optimizer step).
// Appended to the projection shader module only when ctx.batchViews > 1 so B = 1
// runs allocate zero extra memory and stay strictly within 8 storage bindings.

struct WorldGradCore {
  posLogit: vec4f, // xyz = world dPosition, w = dLogit
  scale: vec4f,    // xyz = dLogScale, w = bitcast<f32>(frame.step) generation stamp
  rot: vec4f,      // xyzw = dRotation
  dc: vec4f,       // xyz = open-channel dRGB, w = 0
}

@group(0) @binding(19) var<storage, read_write> worldGradCore: array<WorldGradCore>;
@group(0) @binding(20) var<storage, read_write> worldGradBands: array<Bands>;
@group(0) @binding(21) var<storage, read_write> batchActiveIds: array<u32>;
@group(0) @binding(22) var<storage, read_write> batchActiveDispatch: array<atomic<u32>>;

@compute @workgroup_size(64)
fn clearActiveDispatch(@builtin(local_invocation_index) lane: u32) {
  if (lane > 0u) { return; }
  atomicStore(&activeDispatch[0], 0u);
  atomicStore(&activeDispatch[1], 1u);
  atomicStore(&activeDispatch[2], 1u);
  atomicStore(&activeDispatch[3], 0u);
}

@compute @workgroup_size(64)
fn clearBatchActive(@builtin(local_invocation_index) lane: u32) {
  if (lane > 0u) { return; }
  atomicStore(&batchActiveDispatch[0], 0u);
  atomicStore(&batchActiveDispatch[1], 1u);
  atomicStore(&batchActiveDispatch[2], 1u);
  atomicStore(&batchActiveDispatch[3], 0u);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn finalizeBatchActiveDispatch(@builtin(local_invocation_index) lane: u32) {
  let activeCount = min(frame.capacity, atomicLoad(&batchActiveDispatch[3]));
  let wgX = (activeCount + PROJECTION_GROUP - 1u) / PROJECTION_GROUP;
  if (lane == 0u) {
    atomicStore(&batchActiveDispatch[0], wgX);
    atomicStore(&batchActiveDispatch[1], 1u);
    atomicStore(&batchActiveDispatch[2], 1u);
  }
  let paddedEnd = wgX * PROJECTION_GROUP;
  let padIdx = activeCount + lane;
  if (padIdx < paddedEnd) {
    batchActiveIds[padIdx] = 0xffffffffu;
  }
}

var<workgroup> wgBatchActiveCount: atomic<u32>;
var<workgroup> wgBatchActiveBase: u32;

// Dispatched indirectly over each micro-view's activeIds. Accumulates (1 / B)
// world-space gradients using micro-view camera frame, with zero-clear
// generation-stamped deduplication (safe because micro-views run sequentially
// in one compute pass).
@compute @workgroup_size(PROJECTION_GROUP)
fn accumulateWorldGrads(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  var isFirstActive = false;
  var activeId = 0u;
  let i = activeIds[id.x];
  if (i != 0xffffffffu && i < frame.count) {
    let p = projected[i];
    if (p.center.z != 0.0) {
      let d = derivatives[i];
      if (frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
        recordObservation(i, vec4i(d.peakStats.yzw, d.carries.w));
      }
      let observed = any((d.centerConic | d.conicRgb | vec4i(d.peakStats.x, d.carries.xyz)) != vec4i(0));
      if (observed) {
        let first = unpackTriple(d.centerConic.xyz, d.carries.x);
        let second = unpackTriple(vec3i(d.centerConic.w, d.conicRgb.xy), d.carries.y);
        let third = unpackTriple(vec3i(d.conicRgb.zw, d.peakStats.x), d.carries.z);
        let center = first.xy;
        let conic = vec3f(first.z, second.xy);
        let rgb = vec3f(second.z, third.xy);
        let peak = third.z;

        let g = gaussians[i];
        let sh1Active = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
        let sh2Active = frame.maxShDegree >= 2u && frame.step >= frame.sh2Start;
        let unit = gradientScale();
        let hasShape = any(center != vec2f(0.0)) || any(conic != vec3f(0.0)) || peak != 0.0;
        let hasColor = any(rgb != vec3f(0.0));

        var geometry: GeometryGradient;
        var dLogit = 0.0;
        var a: Appearance;
        var dc = vec3f(0.0);
        if (hasShape) {
          let dLogPeak = peak * unit * p.color.w;
          geometry = geometryGradient(g, p, center * unit, conic * unit, dLogPeak);
          let oneMinusAlpha = select(1.0 - opacity(g.position.w), 1.0 / (1.0 + exp(g.position.w)), g.position.w >= 0.0);
          dLogit = dLogPeak * oneMinusAlpha;
        }
        if (hasColor) {
          if (sh1Active) {
            let sh = bands[i];
            a = appearance(i, sh);
            let dRgb = rgb * unit;
            let openChannel = ((a.rgb > vec3f(0.0)) | (dRgb < vec3f(0.0)))
              & ((a.rgb < vec3f(1.0)) | (dRgb > vec3f(0.0)));
            dc = select(vec3f(0.0), dRgb, openChannel);
            geometry.position += viewGradient(sh, a, dc);
          } else {
            let gRgb = g.color.xyz;
            let dRgb = rgb * unit;
            let openChannel = ((gRgb > vec3f(0.0)) | (dRgb < vec3f(0.0)))
              & ((gRgb < vec3f(1.0)) | (dRgb > vec3f(0.0)));
            dc = select(vec3f(0.0), dRgb, openChannel);
          }
        }

        if (all(abs(geometry.position) < vec3f(1e8)) && all(abs(geometry.scale) < vec3f(1e8))
            && all(abs(geometry.rotation) < vec4f(1e8))
            && abs(dLogit) < 1e8 && all(abs(dc) < vec3f(1e8))) {
          let w = frame.bgColor.w;
          let corePos = vec4f(w * geometry.position, w * dLogit);
          let coreScale = w * geometry.scale;
          let coreRot = w * geometry.rotation;
          let coreDc = vec4f(w * dc, 0.0);

          let stamp = frame.step;
          let isFirst = bitcast<u32>(worldGradCore[i].scale.w) != stamp;
          if (isFirst) {
            worldGradCore[i] = WorldGradCore(corePos, vec4f(coreScale, bitcast<f32>(stamp)), coreRot, coreDc);
            isFirstActive = true;
            activeId = i;
          } else {
            let prev = worldGradCore[i];
            worldGradCore[i] = WorldGradCore(
              prev.posLogit + corePos,
              vec4f(prev.scale.xyz + coreScale, prev.scale.w),
              prev.rot + coreRot,
              prev.dc + coreDc,
            );
          }

          if (sh1Active && (isFirst || hasColor)) {
            if (!hasColor) {
              worldGradBands[i] = Bands();
            } else {
              let dc3 = coreDc.xyz;
              let b = a.band1;
              let g1 = b.x * dc3;
              let g2 = b.y * dc3;
              let g3 = b.z * dc3;
              let s0 = vec4f(g1, g2.x);
              let s1 = vec4f(g2.yz, g3.xy);
              if (sh2Active) {
                let c = a.band2;
                let g4 = c.x * dc3;
                let g5 = c.y * dc3;
                let g6 = c.z * dc3;
                let g7 = c.w * dc3;
                let g8 = a.last * dc3;
                let s2 = vec4f(g3.z, g4);
                let s3 = vec4f(g5, g6.x);
                let s4 = vec4f(g6.yz, g7.xy);
                let s5 = vec4f(g7.z, g8);
                if (isFirst) {
                  worldGradBands[i][0] = s0;
                  worldGradBands[i][1] = s1;
                  worldGradBands[i][2] = s2;
                  worldGradBands[i][3] = s3;
                  worldGradBands[i][4] = s4;
                  worldGradBands[i][5] = s5;
                } else {
                  let pb = worldGradBands[i];
                  worldGradBands[i][0] = pb[0] + s0;
                  worldGradBands[i][1] = pb[1] + s1;
                  worldGradBands[i][2] = pb[2] + s2;
                  worldGradBands[i][3] = pb[3] + s3;
                  worldGradBands[i][4] = pb[4] + s4;
                  worldGradBands[i][5] = pb[5] + s5;
                }
                if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
                  writeSh3WorldGrad(i, isFirst, true, a.direction, dc3);
                } else if (isFirst) {
                  writeSh3WorldGrad(i, true, false, a.direction, dc3);
                }
              } else if (isFirst) {
                worldGradBands[i] = Bands();
                worldGradBands[i][0] = s0;
                worldGradBands[i][1] = s1;
                worldGradBands[i][2] = vec4f(g3.z, 0.0, 0.0, 0.0);
              } else {
                let pb = worldGradBands[i];
                worldGradBands[i][0] = pb[0] + s0;
                worldGradBands[i][1] = pb[1] + s1;
                worldGradBands[i][2].x = pb[2].x + g3.z;
              }
            }
          }
        }
      }
    }
  }
  var localSlot = 0u;
  if (isFirstActive) { localSlot = atomicAdd(&wgBatchActiveCount, 1u); }
  workgroupBarrier();
  if (lane == 0u) {
    let n = atomicLoad(&wgBatchActiveCount);
    wgBatchActiveBase = select(0u, atomicAdd(&batchActiveDispatch[3], n), n > 0u);
  }
  let batchBase = workgroupUniformLoad(&wgBatchActiveBase);
  if (isFirstActive && batchBase + localSlot < frame.capacity) {
    batchActiveIds[batchBase + localSlot] = activeId;
  }
}

fn updateBandsFromWorld(i: u32, bg: Bands, rates: AdamRates, missed: Coast, seed: u32) {
  let emptySh = Bands();
  let stepF = f32(frame.step);
  let w1 = bandWarmup(stepF, frame.sh1Start);
  let mw1 = select(1.0, bandWarmup(missed.meanStep, frame.sh1Start), missed.meanStep > 0.0);
  let r1 = vec4f(rates.rest * w1);
  let mr1 = vec4f(missed.rates.rest * mw1);
  let v1 = select(0.0, 1e-15, frame.maxShDegree >= 1u && frame.step > frame.sh1Start);
  let f1 = vec4f(v1);
  updateBandSlot(i, 0u, emptySh, false, bg[0], r1, mr1, rates.epsilon, missed, seed + 16u, f1);
  updateBandSlot(i, 1u, emptySh, false, bg[1], r1, mr1, rates.epsilon, missed, seed + 20u, f1);
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) {
    let packed2 = bandMoments[i][2];
    if (!(bg[2].x == 0.0 && packed2.x == 0u)) {
      let s2 = adamBand(bands[i][2], vec4f(bg[2].x, 0.0, 0.0, 0.0), packed2, r1, mr1, rates.epsilon,
        missed, seed + 24u, vec4f(v1, 0.0, 0.0, 0.0));
      bands[i][2].x = s2.value.x;
      bandMoments[i][2].x = s2.packed.x;
    }
    return;
  }
  let w2 = bandWarmup(stepF, frame.sh2Start);
  let mw2 = select(1.0, bandWarmup(missed.meanStep, frame.sh2Start), missed.meanStep > 0.0);
  let r2 = vec4f(rates.rest * w2);
  let mr2 = vec4f(missed.rates.rest * mw2);
  let v2 = select(0.0, 1e-15, frame.maxShDegree >= 2u && frame.step > frame.sh2Start);
  let f2 = vec4f(v2);
  updateBandSlot(i, 2u, emptySh, false, bg[2], vec4f(r1.x, r2.yzw), vec4f(mr1.x, mr2.yzw),
    rates.epsilon, missed, seed + 24u, vec4f(v1, v2, v2, v2));
  updateBandSlot(i, 3u, emptySh, false, bg[3], r2, mr2, rates.epsilon, missed, seed + 28u, f2);
  updateBandSlot(i, 4u, emptySh, false, bg[4], r2, mr2, rates.epsilon, missed, seed + 32u, f2);
  updateBandSlot(i, 5u, emptySh, false, bg[5], r2, mr2, rates.epsilon, missed, seed + 36u, f2);
  if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
    updateSh3BandsFromWorld(i, bg, rates, missed, seed);
  }
}

fn applyBatchAdamOne(i: u32, rates: AdamRates, flush: bool) {
  let wg = worldGradCore[i];
  let observed = bitcast<u32>(wg.scale.w) == frame.step;
  if (!observed && !flush) { return; }
  let previous = history[i].updates;
  let decayActive = frame.resetEvery == 0u && frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  if (!observed && previous == 0u && !decayActive) { return; }

  var g = gaussians[i];
  let sh1Active = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
  let posGrad = select(vec4f(0.0), wg.posLogit, observed);
  let scaleGrad = select(vec3f(0.0), wg.scale.xyz, observed);
  let rotGrad = select(vec4f(0.0), wg.rot, observed);
  let dcGrad = select(vec3f(0.0), wg.dc.xyz, observed);
  var bg: Bands;
  if (observed && sh1Active) { bg = worldGradBands[i]; }

  var missed: Coast;
  if (previous != 0u && previous + 1u < frame.step) {
    let gap = frame.step - previous - 1u;
    if (gap <= MAX_COAST_GAP) {
      missed = coastTableRead.entries[gap - 1u];
    } else {
      missed = missedSteps(previous);
    }
  }
  history[i].updates = frame.step;
  let seed = frame.step * 0x9e3779b9u + i * select(48u, 64u, SH_SLOTS > 6u);
  var m = moments[i];
  let posDistScale = select(
    1.0,
    clamp(length(g.position.xyz - frame.sceneCenter.xyz) / max(frame.extent, 1e-4), 1.0, 4.0),
    frame.sceneCenter.w > 0.5,
  );
  let position = coast(g.position, m.position, missed,
    vec4f(vec3f(missed.rates.position * posDistScale), missed.rates.opacity), vec4f(0.0));
  let pos = adam(position, posGrad,
    vec4f(vec3f(rates.position * posDistScale), rates.opacity), seed, rates.epsilon);
  var nextLogit = pos.value.w;
  if (decayActive) {
    let flushEvery = min(25u, min(DENSIFY_EVERY, max(1u, frame.steps / 30u)));
    let decaySteps = select(
      select(1.0, min(f32(flushEvery), f32(frame.step - frame.densifyFrom)), !observed),
      f32(frame.step - max(previous, frame.densifyFrom)),
      previous > 0u,
    );
    let curAlpha = opacity(g.position.w);
    let decayPerStep = (4.0 / f32(max(frame.steps, 1000u))) * curAlpha * (1.0 - curAlpha);
    nextLogit -= decaySteps * decayPerStep;
  }
  g.position = vec4f(pos.value.xyz, clamp(nextLogit, -10.0, 10.0));
  m.position = pos.packed;

  var logs = coast(g.scale, m.scale, missed, vec4f(missed.rates.scale), vec4f(0.0));
  let lo = vec3f(rates.bounds.x);
  let hi = vec3f(rates.bounds.y);
  if (missed.meanStep > 0.0) { logs.value = vec4f(clamp(logs.value.xyz, lo, hi), logs.value.w); }
  let scale = adam(logs, vec4f(scaleGrad, 0.0), vec4f(rates.scale), seed + 4u, rates.epsilon);
  var nextScale = scale.value.xyz;
  if (frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
    let decayStart = select(frame.step - 1u, max(previous, frame.densifyFrom), previous > 0u);
    let decaySteps = f32(frame.step - decayStart);
    let distScale = select(
      frame.extent,
      max(frame.extent, length(g.position.xyz - frame.sceneCenter.xyz)),
      frame.sceneCenter.w > 0.5,
    );
    let scaleExcess = clamp(exp(g.scale.xyz) / max(distScale, 1e-4) - vec3f(0.10), vec3f(0.0), vec3f(1.0));
    let scaleReg = (0.3 / f32(max(frame.steps, 1000u))) * scaleExcess;
    nextScale -= decaySteps * scaleReg;
  }
  g.scale = vec4f(clamp(nextScale, lo, hi), g.scale.w);
  m.scale = scale.packed;

  var q = coast(g.rotation, m.rotation, missed, vec4f(missed.rates.rotation), vec4f(0.0));
  if (missed.meanStep > 0.0) { q.value = safeNormalize4(q.value); }
  let rot = adam(q, rotGrad, vec4f(rates.rotation), seed + 8u, rates.epsilon);
  g.rotation = safeNormalize4(rot.value);
  m.rotation = rot.packed;

  let dcState = coast(g.color, m.color, missed, vec4f(missed.rates.color), vec4f(0.0));
  let color = adam(dcState, SH_C0 * vec4f(dcGrad, 0.0), vec4f(rates.color), seed + 12u, rates.epsilon);
  g.color = color.value;
  m.color = color.packed;
  gaussians[i] = g;
  moments[i] = m;
  if (sh1Active) { updateBandsFromWorld(i, bg, rates, missed, seed); }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn applyBatchAdam(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { groupRates = adamRates(f32(frame.step), 1.0); }
  let rates = workgroupUniformLoad(&groupRates);
  let rawId = batchActiveIds[id.x];
  if (rawId == 0xffffffffu || rawId >= frame.count) { return; }
  applyBatchAdamOne(rawId, rates, false);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn applyBatchAdamFull(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { groupRates = adamRates(f32(frame.step), 1.0); }
  let rates = workgroupUniformLoad(&groupRates);
  let i = id.x;
  if (i >= frame.count) { return; }
  let flushEvery = min(25u, min(DENSIFY_EVERY, max(1u, frame.steps / 30u)));
  let flush = frame.step <= flushEvery || frame.step % flushEvery == 0u
    || frame.step % DENSIFY_EVERY == 0u || frame.step == frame.steps;
  applyBatchAdamOne(i, rates, flush);
}
