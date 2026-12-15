var<workgroup> currentJob: SortJob;
var<workgroup> keys: array<vec2u, 2u * RUN_SIZE>;
var<workgroup> cuts: array<u32, 2>;

fn loadJob(group: u32, lane: u32) -> SortJob {
  if (lane == 0u) { currentJob = jobs[group]; }
  return workgroupUniformLoad(&currentJob);
}

// Tie-break by splat index: every key in a tile is unique, irrespective of
// the order in which the scatter atomics completed.
fn earlier(a: vec2u, b: vec2u) -> bool {
  return a.x < b.x || (a.x == b.x && a.y < b.y);
}

// Merge two runs in workgroup memory. Each item searches only the opposite
// run, so every lane owns a distinct output and a merge needs just one barrier.
fn mergedRank(key: vec2u, base: u32, i: u32, left: u32, n: u32) -> u32 {
  var lo = select(0u, left, i < left);
  var hi = select(left, n, i < left);
  while (lo < hi) {
    let mid = (lo + hi) >> 1u;
    if (earlier(keys[base + mid], key)) { lo = mid + 1u; }
    else { hi = mid; }
  }
  return i + lo - left;
}

fn storeKey(i: u32, key: vec2u, toScratch: bool) {
  if (toScratch) { scratch[i] = key; }
  else { pairs[i] = key; }
}

fn orderedPair(a: vec2u, b: vec2u) -> vec4u {
  return select(vec4u(a, b), vec4u(b, a), earlier(b, a));
}

const_assert RUN_SIZE == 4u * GROUP_SIZE;

@compute @workgroup_size(GROUP_SIZE)
fn sortRuns(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let job = loadJob(group.x, lane);
  let start = job.start + job.offset;
  let n = min(job.length - job.offset, RUN_SIZE);
  let base = 4u * lane;
  if (base < n) {
    // Read four coalesced rows. Only the last lane can have a partial
    // quartet; its padding sorts beyond n and never enters a merge.
    let stride = n / 4u;
    var a: vec2u;
    var b = vec2u(0xffffffffu);
    var c = b;
    var d = b;
    if (lane < stride) {
      let src = start + lane;
      a = pairs[src];
      b = pairs[src + stride];
      c = pairs[src + 2u * stride];
      d = pairs[src + 3u * stride];
    } else {
      a = pairs[start + base];
      if (base + 1u < n) { b = pairs[start + base + 1u]; }
      if (base + 2u < n) { c = pairs[start + base + 2u]; }
    }

    let ab = orderedPair(a, b);
    let cd = orderedPair(c, d);
    let low = orderedPair(ab.xy, cd.xy);
    let high = orderedPair(ab.zw, cd.zw);
    let middle = orderedPair(low.zw, high.xy);
    keys[base] = low.xy;
    keys[base + 1u] = middle.xy;
    keys[base + 2u] = middle.zw;
    keys[base + 3u] = high.zw;
  }
  workgroupBarrier();
  var bank = 0u;
  for (var width = 4u; width < n; width *= 2u) {
    let next = RUN_SIZE - bank;
    let span = 2u * width;
    for (var i = lane; i < n; i += GROUP_SIZE) {
      let first = i & ~(span - 1u);
      let size = min(n - first, span);
      let key = keys[bank + i];
      let rank = mergedRank(key, bank + first, i - first, min(width, size), size);
      keys[next + first + rank] = key;
    }
    workgroupBarrier();
    bank = next;
  }
  // Choose the first bank per tile so every tile finishes in pairs without a copy.
  let toScratch = (mergeLevels(job.length) & 1u) != 0u;
  for (var i = lane; i < n; i += GROUP_SIZE) {
    storeKey(start + i, keys[bank + i], toScratch);
  }
}

fn readKey(i: u32, fromScratch: bool) -> vec2u {
  if (fromScratch) { return scratch[i]; }
  return pairs[i];
}

// How many of the first k outputs come from the left run? Two such cuts
// restrict a workgroup to exactly RUN_SIZE input items, even on dense tiles.
fn diagonal(start: u32, left: u32, right: u32, k: u32, fromScratch: bool) -> u32 {
  var lo = k - min(k, right);
  var hi = min(k, left);
  while (lo < hi) {
    let mid = (lo + hi) >> 1u;
    let a = readKey(start + mid, fromScratch);
    let b = readKey(start + left + k - mid - 1u, fromScratch);
    if (earlier(a, b)) { lo = mid + 1u; }
    else { hi = mid; }
  }
  return lo;
}

@compute @workgroup_size(GROUP_SIZE)
fn mergeRuns(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let job = loadJob(group.x, lane);
  let width = RUN_SIZE << job.level;
  let fromScratch = ((mergeLevels(job.length) - job.level) & 1u) != 0u;
  let first = job.offset & ~(2u * width - 1u);
  let start = job.start + first;
  let size = min(job.length - first, 2u * width);
  let left = min(width, size);
  let k = job.offset - first;
  let n = min(RUN_SIZE, size - k);
  if (lane == 0u) { jobs[group.x].level = job.level + 1u; }
  if (lane < 2u) {
    cuts[lane] = diagonal(start, left, size - left, k + lane * n, fromScratch);
  }
  workgroupBarrier();
  let a = cuts[0];
  let aCount = cuts[1] - a;
  let b = left + k - a;
  for (var i = lane; i < n; i += GROUP_SIZE) {
    let src = select(b + i - aCount, a + i, i < aCount);
    keys[i] = readKey(start + src, fromScratch);
  }
  workgroupBarrier();
  for (var i = lane; i < n; i += GROUP_SIZE) {
    let key = keys[i];
    let rank = mergedRank(key, 0u, i, aCount, n);
    storeKey(job.start + job.offset + rank, key, !fromScratch);
  }
}
