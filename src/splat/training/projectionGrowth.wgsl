struct Growth {
  count: atomic<u32>,
  retained: u32,
  pruned: atomic<u32>,
  vacancies: atomic<u32>,
  moves: atomic<u32>,
  survivor: atomic<u32>,
  bins: array<array<atomic<u32>, 3>, SCORE_BINS>,
}

struct Candidate {
  action: u32, // zero keeps the parent
  levels: u32,
  priority: u32,
  seed: u32,
  tickets: vec3u,
}

@group(0) @binding(6) var<storage, read_write> growth: Growth;
@group(0) @binding(7) var<storage, read_write> candidates: array<Candidate>;
@group(0) @binding(8) var<storage, read_write> vacancies: array<u32>;
@group(0) @binding(9) var<storage, read_write> population: array<u32>;

// A separate dispatch sees every family's tail reservation. Invalid counts
// disable further per-Gaussian dispatches and survive until stats retirement.
@compute @workgroup_size(64)
fn publishGrowth(@builtin(local_invocation_index) lane: u32) {
  if (lane > 0u) { return; }
  let next = atomicLoad(&growth.count);
  let count = select(0u, next, frame.count != 0u && next <= frame.capacity);
  population[3] = count;
  population[4] = (count + PROJECTION_GROUP - 1u) / PROJECTION_GROUP;
  population[5] = 1u;
  population[6] = 1u;
}

const PRUNE = 1u;
const CLONE = 2u;
const JITTER = 3u;
const GRID = 4u;

@compute @workgroup_size(PROJECTION_GROUP)
fn resetOpacity(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let oldAlpha = opacity(gaussians[i].position.w);
  let alpha = select(max(1e-5, oldAlpha), max(0.015, 0.1 * oldAlpha), oldAlpha > 0.015);
  gaussians[i].position.w = log(alpha / (1.0 - alpha));
  moments[i].position.w &= 0x0000ffffu;
  history[i].absGradient = 0.0;
  history[i].views = 0u;
  history[i].blend = 0.0;
  if (frame.structureEvery > 0u && frame.step % frame.structureEvery == 0u) {
    history[i].total = 0u;
    history[i].high = 0u;
    history[i].low = 0u;
    history[i].etaX = 0.0;
    history[i].etaY = 0.0;
    history[i].etaZ = 0.0;
  }
}

// The leading three mantissa bits give eight bins per octave. An upgrade
// doubles the family size, reducing evidence per child by exactly eight bins.
// Eligible evidence is >= 1, so even the third upgrade stays above bin zero.
fn upgradeBin(priority: u32, level: u32) -> u32 {
  let offset = 8u * (level + 1u);
  return min(SCORE_BINS - 1u, select(0u, priority - offset, priority > offset));
}

@compute @workgroup_size(PROJECTION_GROUP)
fn classifyGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let stats = history[i];
  let onStructure = frame.structureEvery > 0u && frame.step % frame.structureEvery == 0u;
  let scale = gaussians[i].scale.xyz;
  let largest = exp(max(scale.x, max(scale.y, scale.z)));
  let afterReset = frame.resetEvery > 0u && frame.step > frame.resetEvery;
  let resetRecovery = afterReset && frame.step % frame.resetEvery <= 2u * DENSIFY_EVERY;
  let floorAlpha = select(
    select(0.005, 0.015, frame.step >= frame.blendPruneFrom && !resetRecovery),
    0.03,
    onStructure && !resetRecovery,
  );
  let underweight = frame.step >= frame.blendPruneFrom && !resetRecovery
    && stats.views >= 2u && stats.blend < 0.05 * f32(stats.views);
  let distFromCenter = length(gaussians[i].position.xyz - frame.sceneCenter.xyz);
  let maxWorldScale = select(
    frame.extent,
    max(0.65 * frame.extent, 0.22 * max(0.0, distFromCenter - frame.extent)),
    frame.sceneCenter.w > 0.5,
  );
  let oversized = frame.step >= frame.densifyFrom + 2u * DENSIFY_EVERY && largest > maxWorldScale;
  let overresolved = onStructure && !resetRecovery && stats.total >= 3u && stats.low * 5u > stats.total * 4u;
  if (!(gaussians[i].position.w >= log(floorAlpha / (1.0 - floorAlpha)))
      || underweight || oversized || overresolved) {
    atomicAdd(&growth.pruned, 1u);
    candidates[i].action = PRUNE;
    return;
  }

  let average = stats.absGradient / f32(max(1u, stats.views));
  let threshold = select(frame.densifyGradThresh, 1e-5, onStructure);
  // Strictly more than 64% of structure observations must vote to split.
  let supported = stats.total > 0u && stats.high * 25u > stats.total * 16u;
  if (stats.views == 0u || !select(average > threshold, supported && average >= threshold, onStructure)) {
    candidates[i].action = 0u;
    return;
  }

  var c: Candidate;
  c.action = CLONE;
  c.levels = 1u;
  if (largest > 0.001 * frame.extent) {
    if (onStructure) {
      // ceil(sqrt(eta)), clamped to [1, 2] in this preset.
      let split = vec3u(vec3f(stats.etaX, stats.etaY, stats.etaZ) > vec3f(1.0));
      let levels = split.x + split.y + split.z;
      if (levels > 0u) {
        c.action = GRID;
        c.levels = levels;
      }
    } else if (largest > 1.6 * gaussians[i].scale.w) {
      c.action = JITTER;
      c.seed = 2u * i;
    }
  }

  let meanBlend = stats.blend / f32(max(1u, stats.views));
  let score = (average / threshold) * pow(clamp(meanBlend, 0.25, 36.0), 0.50);
  let rawPriority = bitcast<u32>(max(1.0, score)) >> 20u;
  c.priority = select(0u, rawPriority - (127u - 3u) * 8u, rawPriority > (127u - 3u) * 8u);
  for (var level = 0u; level < c.levels; level++) {
    let bin = upgradeBin(c.priority, level);
    c.tickets[level] = atomicAdd(&growth.bins[bin][level], 1u);
  }
  candidates[i] = c;
}

var<workgroup> budgetScan: array<u32, 2u * SCORE_BINS>;

fn satAddU32(a: u32, b: u32) -> u32 {
  return select(a + b, 0xffffffffu, a > 0xffffffffu - b);
}

@compute @workgroup_size(SCORE_BINS)
fn budgetGrowth(@builtin(local_invocation_index) lane: u32) {
  // PERF-GS allocates before pruning. Compact first to avoid a second model
  // buffer, but do not spend the freed slots until the next tick.
  if (lane == 0u) {
    let retained = frame.count - atomicLoad(&growth.pruned);
    growth.retained = retained;
    atomicStore(&growth.count, max(1u, retained));
  }
  let rev = SCORE_BINS - 1u - lane;
  let d0 = atomicLoad(&growth.bins[rev][0]);
  let d1 = atomicLoad(&growth.bins[rev][1]);
  let d2 = atomicLoad(&growth.bins[rev][2]);
  let c1 = select(0xffffffffu, d1 << 1u, d1 < 0x80000000u);
  let c2 = select(0xffffffffu, d2 << 2u, d2 < 0x40000000u);
  let cost = satAddU32(d0, satAddU32(c1, c2));

  budgetScan[lane] = cost;
  var inclusive = cost;
  var bank = 0u;
  workgroupBarrier();
  if (lane >= 1u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 1u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 2u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 2u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 4u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 4u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 8u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 8u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 16u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 16u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 32u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 32u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 64u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 64u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 128u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 128u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();

  let retained = frame.count - atomicLoad(&growth.pruned);
  let ceiling = select(frame.capacity, min(frame.capacity, frame.growthBudget), frame.growthBudget > 0u);
  let totalSlots = select(0u, ceiling - retained, ceiling > retained);
  let prev = select(0u, budgetScan[bank + lane - 1u], lane > 0u);
  if (prev >= totalSlots) {
    if (d0 != 0u) { atomicStore(&growth.bins[rev][0], 0u); }
    if (d1 != 0u) { atomicStore(&growth.bins[rev][1], 0u); }
    if (d2 != 0u) { atomicStore(&growth.bins[rev][2], 0u); }
  } else if (inclusive > totalSlots) {
    // Only the single cutoff bin splits remaining slots across upgrade levels.
    // Equal-score upgrades cost 1, 2 or 4 extra slots; prefer cheaper ties.
    var slots = totalSlots - prev;
    let demand = array<u32, 3>(d0, d1, d2);
    for (var level = 0u; level < 3u; level++) {
      let d = demand[level];
      let admitted = min(d, slots >> level);
      if (admitted < d) {
        atomicStore(&growth.bins[rev][level], admitted);
        slots = 0u;
      } else {
        slots -= admitted << level;
      }
    }
  }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn collectVacancies(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  if (growth.retained == 0u) {
    // Training needs a nonempty model. Elect the most opaque original while
    // all parameters are still immutable, breaking ties by original index.
    let value = gaussians[i].position.w;
    // NaN never beats a finite candidate and must not livelock the CAS loop.
    if (!(value == value)) { return; }
    var best = atomicLoad(&growth.survivor);
    loop {
      let other = gaussians[best].position.w;
      if (other == other && (other > value || (other == value && best <= i))) { break; }
      let result = atomicCompareExchangeWeak(&growth.survivor, best, i);
      if (result.exchanged) { break; }
      best = result.old_value;
    }
  } else if (i < growth.retained && candidates[i].action == PRUNE) {
    vacancies[atomicAdd(&growth.vacancies, 1u)] = i;
  }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn compactGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  // Never read from a prefix slot here: other invocations may overwrite it.
  // Each live tail element has exactly one vacant destination in the prefix.
  if (i < growth.retained || i >= frame.count) { return; }
  var dst = 0u;
  if (growth.retained == 0u) {
    if (i == 0u || i != atomicLoad(&growth.survivor)) { return; }
  } else {
    if (candidates[i].action == PRUNE) { return; }
    dst = vacancies[atomicAdd(&growth.moves, 1u)];
  }
  gaussians[dst] = gaussians[i];
  moments[dst] = moments[i];
  history[dst] = history[i];
  candidates[dst] = candidates[i];
  if (frame.maxShDegree >= 1u && frame.step >= frame.sh1Start) {
    bands[dst] = bands[i];
    bandMoments[dst] = bandMoments[i];
  }
}

// Four Wang-hashed uniforms produce three independent standard normals via
// Box-Muller. Multiplying by the parent's R diag(sigma) gives world jitter.
fn splitNoise(seed: u32) -> vec3f {
  var h = vec4u(seed) + vec4u(1u, 7919u, 73856094u, 73864012u);
  h = (h ^ vec4u(61u)) ^ (h >> vec4u(16u));
  h *= 9u;
  h ^= h >> vec4u(4u);
  h *= 0x27d4eb2du;
  h ^= h >> vec4u(15u);
  let u = vec4f(h) * (1.0 / 4294967296.0);
  let r = sqrt(-2.0 * log(max(u.xz, vec2f(1e-7))));
  let a = 6.28318530718 * u.yw;
  return vec3f(r.x * cos(a.x), r.x * sin(a.x), r.y * cos(a.y));
}

fn clearFirstMoment(m: Moments) -> Moments {
  let mask = vec4u(0x0000ffffu);
  return Moments(m.position & mask, m.scale & mask, m.rotation & mask, m.color & mask);
}

fn newGaussian(dst: u32, parent: u32, child: Gaussian, baseMoments: Moments, shActive: bool) {
  gaussians[dst] = child;
  moments[dst] = baseMoments;
  history[dst] = History();
  if (shActive) {
    if (dst != parent) { bands[dst] = bands[parent]; }
    let mask = vec4u(0x0000ffffu);
    for (var k = 0u; k < SH_SLOTS; k++) {
      bandMoments[dst][k] = bandMoments[parent][k] & mask;
    }
  }
}

fn splitAxes(scores: vec3f, levels: u32) -> vec3u {
  var eta = scores;
  var mask = vec3u(0u);
  for (var level = 0u; level < levels; level++) {
    let xy = select(0u, 1u, eta.y > eta.x);
    let axis = select(xy, 2u, eta.z > eta[xy]);
    mask[axis] = 1u;
    eta[axis] = 0.0;
  }
  return mask;
}

@compute @workgroup_size(PROJECTION_GROUP)
fn splitGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= max(1u, growth.retained)) { return; }

  let c = candidates[i];
  var granted = 0u;
  if (c.action == CLONE || c.action == JITTER || c.action == GRID) {
    for (; granted < c.levels; granted++) {
      let bin = upgradeBin(c.priority, granted);
      if (c.tickets[granted] >= atomicLoad(&growth.bins[bin][granted])) { break; }
    }
  }

  let onStructure = frame.structureEvery > 0u && frame.step % frame.structureEvery == 0u;
  if (onStructure && granted > 0u && gaussians[i].position.w > log(4.0)) {
    // All children inherit their parent's opacity, including this 0.8 cap.
    gaussians[i].position.w = log(4.0);
    moments[i].position.w &= 0x0000ffffu;
  }
  let shActive = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
  if (granted == 0u || c.action == CLONE) {
    // Only existing parents carry Adam. Their structure window also survives
    // the interleaved AbsGS ticks, even when an upgrade was denied.
    if (onStructure) {
      var cleared: History;
      cleared.updates = history[i].updates;
      history[i] = cleared;
    } else {
      history[i].absGradient = 0.0;
      history[i].views = 0u;
      history[i].blend = 0.0;
    }
    if (granted != 0u) {
      let oldA = opacity(gaussians[i].position.w);
      let newA = clamp(1.0 - sqrt(max(1e-6, 1.0 - oldA)), 1e-4, 1.0 - 1e-4);
      gaussians[i].position.w = log(newA / (1.0 - newA));
      moments[i].position.w &= 0x0000ffffu;
      let baseMoments = clearFirstMoment(moments[i]);
      let dst = atomicAdd(&growth.count, 1u);
      newGaussian(dst, i, gaussians[i], baseMoments, shActive);
    }
    return;
  }

  // One writer owns the entire family. The parent becomes child zero; the
  // rest occupy one contiguous tail reservation, disjoint from every reader.
  let size = 1u << granted;
  let tail = atomicAdd(&growth.count, size - 1u);
  var g = gaussians[i];
  let baseMoments = clearFirstMoment(moments[i]);
  let center = g.position.xyz;
  let sigma = exp(g.scale.xyz);
  let qLen2 = dot(g.rotation, g.rotation);
  let qNorm = select(vec4f(1.0, 0.0, 0.0, 0.0), g.rotation * inverseSqrt(qLen2), qLen2 > 1e-24);
  let rotation = axes(qNorm);
  let scaleBounds = log(frame.extent * vec2f(MIN_SCALE, MAX_SCALE));
  let loScale = vec3f(scaleBounds.x);
  let hiScale = vec3f(scaleBounds.y);
  if (c.action == JITTER) {
    if (g.position.w > log(4.0)) {
      g.position.w = log(4.0);
    }
    g.scale = vec4f(clamp(g.scale.xyz - vec3f(log(1.6)), loScale, hiScale), g.scale.w);
    let seed = c.seed ^ (frame.step * 0x9e3779b9u);
    let delta = rotation * (sigma * (0.65 * splitNoise(seed)));
    g.position = vec4f(center - delta, g.position.w);
    newGaussian(i, i, g, baseMoments, shActive);
    g.position = vec4f(center + delta, g.position.w);
    newGaussian(tail, i, g, baseMoments, shActive);
    return;
  }

  // Binary splits halve sigma and place children at ±sqrt(3)/2 sigma,
  // preserving the parent's covariance along every admitted axis.
  let mask = splitAxes(vec3f(history[i].etaX, history[i].etaY, history[i].etaZ), granted);
  g.scale = vec4f(clamp(g.scale.xyz - vec3f(mask) * log(2.0), loScale, hiScale), g.scale.w);
  let offset = sigma * 0.8660254037844386;
  for (var j = 0u; j < size; j++) {
    let bits = vec3u(j, j >> mask.x, j >> (mask.x + mask.y)) & mask;
    let direction = 2.0 * vec3f(bits) - vec3f(mask);
    g.position = vec4f(center + rotation * (offset * direction), g.position.w);
    newGaussian(select(i, tail + j - 1u, j != 0u), i, g, baseMoments, shActive);
  }
}
