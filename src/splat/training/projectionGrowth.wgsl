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
@compute @workgroup_size(1)
fn publishGrowth() {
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
  // A reset replaces a growth tick, so both observation windows stay open.
  let alpha = max(1e-5, 0.1 * opacity(gaussians[i].position.w));
  gaussians[i].position.w = log(alpha / (1.0 - alpha));
  moments[i].position.w = 0u;
}

// The leading three mantissa bits give eight bins per octave. An upgrade
// doubles the family size, reducing evidence per child by exactly eight bins.
// Eligible evidence is >= 1, so even the third upgrade stays above bin zero.
fn upgradeBin(priority: u32, level: u32) -> u32 {
  return min(SCORE_BINS - 1u, priority - 8u * (level + 1u));
}

@compute @workgroup_size(PROJECTION_GROUP)
fn classifyGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let stats = history[i];
  let onStructure = frame.step % STRUCTURE_EVERY == 0u;
  let scale = gaussians[i].scale.xyz;
  let largest = exp(max(scale.x, max(scale.y, scale.z)));
  let floorAlpha = select(0.005, 0.1, onStructure);
  let afterReset = frame.step > RESET_EVERY;
  let resetWindow = afterReset && frame.step % RESET_EVERY <= DENSIFY_EVERY;
  let underweight = frame.step >= BLEND_PRUNE_FROM && !resetWindow
    && stats.views > 0u && stats.blend < 0.25 * f32(stats.views);
  let oversized = !onStructure && afterReset && largest > frame.extent;
  let overresolved = onStructure && stats.total > 0u && stats.low * 5u > stats.total * 4u;
  if (gaussians[i].position.w < log(floorAlpha / (1.0 - floorAlpha))
      || underweight || oversized || overresolved) {
    atomicAdd(&growth.pruned, 1u);
    candidates[i].action = PRUNE;
    return;
  }

  let average = stats.absGradient / f32(max(1u, stats.views));
  let threshold = select(0.00060, 1e-5, onStructure);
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
      let split = vec3u(stats.eta > vec3f(1.0));
      let levels = split.x + split.y + split.z;
      if (levels > 0u) {
        c.action = GRID;
        c.levels = levels;
      }
    } else {
      c.action = JITTER;
      c.seed = 2u * i; // use the pre-compaction slot for both random draws
    }
  }

  c.priority = (bitcast<u32>(average / threshold) >> 20u) - (127u - 16u) * 8u;
  for (var level = 0u; level < c.levels; level++) {
    let bin = upgradeBin(c.priority, level);
    c.tickets[level] = atomicAdd(&growth.bins[bin][level], 1u);
  }
  candidates[i] = c;
}

@compute @workgroup_size(1)
fn budgetGrowth() {
  let retained = frame.count - atomicLoad(&growth.pruned);
  growth.retained = retained;
  atomicStore(&growth.count, max(1u, retained));

  // PERF-GS allocates before pruning. Compact first to avoid a second model
  // buffer, but do not spend the freed slots until the next tick.
  var slots = frame.capacity - frame.count;
  for (var b = SCORE_BINS; b > 0u; b--) {
    // Equal-score upgrades cost 1, 2 or 4 extra slots. Prefer cheaper ties;
    // tickets within each cost class avoid a contended compare/exchange loop.
    for (var level = 0u; level < 3u; level++) {
      let demand = atomicLoad(&growth.bins[b - 1u][level]);
      let admitted = min(demand, slots >> level);
      if (admitted < demand) {
        atomicStore(&growth.bins[b - 1u][level], admitted);
        slots = 0u; // no lower score can displace a cutoff family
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
    var best = atomicLoad(&growth.survivor);
    loop {
      let other = gaussians[best].position.w;
      if (other > value || (other == value && best <= i)) { break; }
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
  bands[dst] = bands[i];
  moments[dst] = moments[i];
  bandMoments[dst] = bandMoments[i];
  history[dst] = history[i];
  candidates[dst] = candidates[i];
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

fn newGaussian(dst: u32, parent: u32, child: Gaussian) {
  gaussians[dst] = child;
  if (dst != parent) { bands[dst] = bands[parent]; }
  moments[dst] = Moments();
  bandMoments[dst] = BandMoments();
  history[dst] = History();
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

  let onStructure = frame.step % STRUCTURE_EVERY == 0u;
  if (onStructure) {
    // All children inherit their parent's opacity, including this 0.8 cap.
    gaussians[i].position.w = min(gaussians[i].position.w, log(4.0));
    moments[i].position.w = 0u;
  }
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
      let dst = atomicAdd(&growth.count, 1u);
      newGaussian(dst, i, gaussians[i]);
    }
    return;
  }

  // One writer owns the entire family. The parent becomes child zero; the
  // rest occupy one contiguous tail reservation, disjoint from every reader.
  let size = 1u << granted;
  let tail = atomicAdd(&growth.count, size - 1u);
  var g = gaussians[i];
  let center = g.position.xyz;
  let sigma = exp(g.scale.xyz);
  let rotation = axes(normalize(g.rotation));
  if (c.action == JITTER) {
    g.scale = vec4f(g.scale.xyz - vec3f(log(1.6)), g.scale.w);
    g.position = vec4f(center + rotation * (sigma * splitNoise(c.seed)), g.position.w);
    newGaussian(i, i, g);
    g.position = vec4f(center + rotation * (sigma * splitNoise(c.seed + 1u)), g.position.w);
    newGaussian(tail, i, g);
    return;
  }

  // Binary splits halve sigma and place children at ±sqrt(3)/2 sigma,
  // preserving the parent's covariance along every admitted axis.
  let mask = splitAxes(history[i].eta, granted);
  g.scale = vec4f(g.scale.xyz - vec3f(mask) * log(2.0), g.scale.w);
  let offset = sigma * 0.8660254037844386;
  for (var j = 0u; j < size; j++) {
    let bits = vec3u(j, j >> mask.x, j >> (mask.x + mask.y)) & mask;
    let direction = 2.0 * vec3f(bits) - vec3f(mask);
    g.position = vec4f(center + rotation * (offset * direction), g.position.w);
    newGaussian(select(i, tail + j - 1u, j != 0u), i, g);
  }
}
