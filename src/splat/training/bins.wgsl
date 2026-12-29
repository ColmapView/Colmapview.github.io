struct TileCursors {
  mode: u32,
  positions: array<atomic<u32>>,
}

struct SortJob {
  start: u32,   // base of the tile, not the run
  length: u32,
  offset: u32,  // first output in the tile handled by this workgroup
  level: u32,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> projected: array<Projected>;
@group(0) @binding(2) var<storage, read_write> cursors: TileCursors;
@group(0) @binding(3) var<storage, read_write> pairs: array<vec2u>;
@group(0) @binding(4) var<storage, read_write> ranges: array<vec2u>;
@group(0) @binding(5) var<storage, read_write> stats: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> commands: array<vec4u>;
@group(0) @binding(7) var<storage, read_write> jobs: array<SortJob>;
@group(0) @binding(8) var<storage, read_write> scratch: array<vec2u>;
@group(0) @binding(9) var<storage, read_write> tileOrder: array<u32>;
@group(0) @binding(10) var<storage, read_write> rasterDispatch: array<u32>;
@group(0) @binding(11) var<storage, read> activeIds: array<u32>;

// The minimum Mahalanobis distance to the tile is zero inside, otherwise
// it lies on a facing edge. Minimize along both edges and clamp to the box.
// l is the subtraction-free lower-triangular Cholesky factor of Q = L * L^T.
fn overlapsTile(lo: vec2f, hi: vec2f, l: vec3f, slopes: vec2f, limit: f32) -> bool {
  let edge = clamp(vec2f(0.0), lo, hi);
  let along = clamp(slopes * edge.yx, lo, hi);
  let x = vec2f(edge.x, along.x);
  let y = vec2f(along.y, edge.y);
  let u = l.x * x + l.y * y;
  let v = l.z * y;
  let distanceSq = u * u + v * v;
  // Conservative at the support boundary using exact whitened coordinates.
  return any(distanceSq <= vec2f(limit));
}

fn visitTile(tile: u32, key: vec2u, emit: bool) {
  let index = atomicAdd(&cursors.positions[tile], 1u);
  if (emit) {
    pairs[index] = key;
  }
}

struct Footprint {
  key: vec2u,
  first: vec2u,
  extent: vec2u,
  center: vec2f,
  conic: vec3f,
  limit: f32,
  slopes: vec2f,
}

// At most one deferred footprint per lane. Keep its intersection data on chip
// so the team never has to fetch the projected Gaussian again.
var<workgroup> wide: array<Footprint, GROUP_SIZE>;
var<workgroup> wideCount: atomic<u32>;
const TEAM_SIZE = 32u;

fn testTile(f: Footprint, tile: vec2u, size: vec2f) -> bool {
  let corner = vec2f(tile) * 16.0;
  let lower = corner + 0.5 - f.center;
  let upper = min(corner + 16.0, size) - 0.5 - f.center;
  return overlapsTile(lower, upper, f.conic, f.slopes, f.limit);
}

// Scratch holds full depth bits and [first tile:16 | 4x4 hits:16].
// Tile counts fit well under 65,535; 0xffff is reserved for deferred wide boxes.
const WIDE_TAG = 0xffffu;

fn countOrDefer(id: u32, size: vec2f, columns: u32) -> vec2u {
  let g = projected[id];
  if (g.center.z <= 0.0) { return vec2u(0u); }
  let center = g.center.xy;
  let radius = vec2f(g.center.w, g.conic.w);
  let lo = center - radius;
  let hi = center + radius;
  if (any(hi < vec2f(0.0)) || any(lo >= size)) { return vec2u(0u); }
  let first = vec2u(max(lo, vec2f(0.0))) >> vec2u(4u);
  let last = vec2u(min(hi, size - 0.5)) >> vec2u(4u);
  let base = first.y * columns + first.x;
  // Positive f32 bit patterns preserve the full depth order as unsigned keys.
  let depth = bitcast<u32>(g.center.z);
  if (all(first == last) && base < WIDE_TAG) {
    atomicAdd(&cursors.positions[base], 1u);
    return vec2u(depth, (base << 16u) | 1u);
  }
  let l = g.conic.xyz;
  let denom = l.y * l.y + l.z * l.z;
  let slopes = vec2f(-l.y / l.x, select(0.0, -(l.x * l.y) / denom, denom > 0.0));
  let limit = (2.0 * log(255.0 * g.color.w) + 0.005) * 1.001;
  let extent = last - first + vec2u(1u);
  let f = Footprint(vec2u(depth, id), first, extent, center, l, limit, slopes);
  if (base >= WIDE_TAG || extent.x > 4u || extent.y > 4u) {
    wide[atomicAdd(&wideCount, 1u)] = f;
    return vec2u(0u, WIDE_TAG << 16u);
  }
  // Fixed 4x4 row-major bitmask: bit (dy << 2) | dx eliminates shift packing and division.
  var hits = 0u;
  for (var dy = 0u; dy < extent.y; dy++) {
    var bit = 1u << (dy << 2u);
    let y = first.y + dy;
    for (var dx = 0u; dx < extent.x; dx++) {
      let x = first.x + dx;
      if (testTile(f, vec2u(x, y), size)) {
        atomicAdd(&cursors.positions[y * columns + x], 1u);
        hits |= bit;
      }
      bit <<= 1u;
    }
  }
  return vec2u(depth, (base << 16u) | hits);
}

fn visitSplat(id: u32, size: vec2f, columns: u32, emit: bool) {
  visitSplatCompact(id, id, size, columns, emit);
}

fn visitSplatCompact(compactIdx: u32, splatId: u32, size: vec2f, columns: u32, emit: bool) {
  if (emit) {
    let cached = scratch[compactIdx];
    let base = cached.y >> 16u;
    if (base != WIDE_TAG) {
      var hits = cached.y & 0xffffu;
      if (hits == 1u) {
        visitTile(base, vec2u(cached.x, splatId), true);
        return;
      }
      while (hits != 0u) {
        let bit = firstTrailingBit(hits);
        let tile = base + (bit >> 2u) * columns + (bit & 3u);
        visitTile(tile, vec2u(cached.x, splatId), true);
        hits &= hits - 1u;
      }
      return;
    }
  }
  let coverage = countOrDefer(splatId, size, columns);
  if (!emit) { scratch[compactIdx] = coverage; }
}

// Clear per-step tile cursors, mode flag, and stats[0..1] inside the compute pass.
@compute @workgroup_size(ALLOC_GROUP)
fn clearFrame(@builtin(local_invocation_index) lane: u32) {
  let tiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  if (lane == 0u) {
    cursors.mode = 0u;
    atomicStore(&stats[0], 0u);
    atomicStore(&stats[1], 0u);
  }
  for (var i = lane; i < tiles; i += ALLOC_GROUP) {
    atomicStore(&cursors.positions[i], 0u);
  }
}

// Clear only cursors and mode flag so stats[0..1] accumulate across micro-views in B > 1 mode.
@compute @workgroup_size(ALLOC_GROUP)
fn clearCursors(@builtin(local_invocation_index) lane: u32) {
  let tiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  if (lane == 0u) {
    cursors.mode = 0u;
  }
  for (var i = lane; i < tiles; i += ALLOC_GROUP) {
    atomicStore(&cursors.positions[i], 0u);
  }
}

fn processWideBoxes(lane: u32, size: vec2f, columns: u32, emit: bool) {
  let count = atomicLoad(&wideCount);
  let local = lane % TEAM_SIZE;
  for (var j = lane / TEAM_SIZE; j < count; j += GROUP_SIZE / TEAM_SIZE) {
    let f = wide[j];
    let w = f.extent.x;
    let h = f.extent.y;
    if (w <= 4u) {
      for (var y = local; y < h; y += TEAM_SIZE) {
        let ty = f.first.y + y;
        let rowBase = ty * columns;
        for (var x = 0u; x < w; x++) {
          let tx = f.first.x + x;
          if (testTile(f, vec2u(tx, ty), size)) {
            visitTile(rowBase + tx, f.key, emit);
          }
        }
      }
    } else {
      let stepY = TEAM_SIZE / w;
      let stepX = TEAM_SIZE - stepY * w;
      var y = local / w;
      var x = local - y * w;
      while (y < h) {
        let tile = f.first + vec2u(x, y);
        if (testTile(f, tile, size)) {
          visitTile(tile.y * columns + tile.x, f.key, emit);
        }
        x += stepX;
        y += stepY;
        if (x >= w) {
          x -= w;
          y += 1u;
        }
      }
    }
  }
}

// Only wide boxes (>4 cols or >4 rows) repeat the intersection test. Both passes
// use the same compiled team path so their counts agree at the support boundary.
@compute @workgroup_size(GROUP_SIZE)
fn visitTiles(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let size = vec2f(f32(frame.width), f32(frame.height));
  let columns = (frame.width + 15u) / 16u;
  let mode = cursors.mode;
  let emit = mode == 1u;
  if (id.x < frame.count && mode != 2u) {
    visitSplat(id.x, size, columns, emit);
  }
  workgroupBarrier();
  processWideBoxes(lane, size, columns, emit);
}

// Indirect visible-only variant: dispatches over finalized activeIds and indexes
// compact scratch[id.x], skipping all culled Gaussians in both count and emit passes.
@compute @workgroup_size(GROUP_SIZE)
fn visitTilesActive(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let size = vec2f(f32(frame.width), f32(frame.height));
  let columns = (frame.width + 15u) / 16u;
  let mode = cursors.mode;
  let emit = mode == 1u;
  if (mode != 2u) {
    let splatId = activeIds[id.x];
    if (splatId != 0xffffffffu && splatId < frame.count) {
      visitSplatCompact(id.x, splatId, size, columns, emit);
    }
  }
  workgroupBarrier();
  processWideBoxes(lane, size, columns, emit);
}

// ceil(log2(ceil(n / RUN_SIZE))) for n >= 1.
fn mergeLevels(n: u32) -> u32 {
  return 32u - countLeadingZeros((n - 1u) / RUN_SIZE);
}

// Descending log2 bucket: 0 = heaviest, 30 = smallest non-empty, 31 = empty.
fn tileBucket(n: u32) -> u32 {
  if (n == 0u) { return 31u; }
  let msb = 31u - countLeadingZeros(n); // 0..31
  return 30u - min(30u, msb);
}

var<workgroup> sums: array<u32, 2u * ALLOC_GROUP>;
var<workgroup> runCounts: array<atomic<u32>, LEVELS>;
var<workgroup> runHeads: array<atomic<u32>, LEVELS>;
var<workgroup> tileBuckets: array<atomic<u32>, 32>;
var<workgroup> tileHeads: array<atomic<u32>, 32>;

@compute @workgroup_size(ALLOC_GROUP)
fn allocateTiles(@builtin(local_invocation_index) lane: u32) {
  // At most 80 x 80 tiles. Scan one subtotal per lane in a single workgroup.
  let tiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  let batch = (tiles + ALLOC_GROUP - 1u) / ALLOC_GROUP;
  let first = lane * batch;
  let last = min(first + batch, tiles);
  var subtotal = 0u;
  for (var i = first; i < last; i++) {
    subtotal += atomicLoad(&cursors.positions[i]);
  }
  sums[lane] = subtotal;
  var inclusive = subtotal;
  var bank = 0u;
  workgroupBarrier();
  let lanes = min(tiles, ALLOC_GROUP);
  if (lane >= 1u) { inclusive = min(inclusive + sums[bank + lane - 1u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 2u) { inclusive = min(inclusive + sums[bank + lane - 2u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 4u) { inclusive = min(inclusive + sums[bank + lane - 4u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 8u) { inclusive = min(inclusive + sums[bank + lane - 8u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 16u) { inclusive = min(inclusive + sums[bank + lane - 16u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 32u) { inclusive = min(inclusive + sums[bank + lane - 32u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 64u) { inclusive = min(inclusive + sums[bank + lane - 64u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 128u) { inclusive = min(inclusive + sums[bank + lane - 128u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();

  // Reject the whole frame on pool exhaustion. No writes beyond the pool,
  // no partial ranges exposed to raster, and the batch's sticky flag survives.
  let overflow = sums[bank + lanes - 1u] > MAX_PAIRS;
  if (lane == 0u) {
    cursors.mode = select(1u, 2u, overflow);
    if (overflow) { atomicStore(&stats[2], 1u); }
  }
  var start = select(inclusive - subtotal, 0u, overflow);
  for (var i = first; i < last; i++) {
    let n = select(atomicLoad(&cursors.positions[i]), 0u, overflow);
    atomicStore(&cursors.positions[i], start);
    ranges[i] = vec2u(start, start + n);
    start += n;
    if (n > 1u) {
      atomicAdd(&runCounts[mergeLevels(n)], (n + RUN_SIZE - 1u) / RUN_SIZE);
    }
    atomicAdd(&tileBuckets[tileBucket(n)], 1u);
  }
  workgroupBarrier();

  // Put tiles requiring more merges first. Every pass then consumes a shorter
  // prefix of one compact work list; empty and singleton tiles never enter it.
  if (lane < LEVELS) {
    var preceding = 0u;
    for (var level = lane + 1u; level < LEVELS; level++) {
      preceding += atomicLoad(&runCounts[level]);
    }
    atomicStore(&runHeads[lane], preceding);
    commands[lane] = vec4u(preceding + atomicLoad(&runCounts[lane]), 1u, 1u, 0u);
  }
  if (lane < 32u) {
    var tilePreceding = 0u;
    for (var b = 0u; b < lane; b++) {
      tilePreceding += atomicLoad(&tileBuckets[b]);
    }
    atomicStore(&tileHeads[lane], tilePreceding);
    if (lane == 0u) {
      let nonEmpty = tiles - atomicLoad(&tileBuckets[31]);
      rasterDispatch[0] = nonEmpty;
      rasterDispatch[1] = 1u;
      rasterDispatch[2] = 1u;
      rasterDispatch[3] = tiles;
      rasterDispatch[4] = nonEmpty * 2u;
      rasterDispatch[5] = 1u;
      rasterDispatch[6] = 1u;
      rasterDispatch[7] = tiles;
    }
  }
  workgroupBarrier();
  for (var i = first; i < last; i++) {
    let span = ranges[i];
    let n = span.y - span.x;
    let rank = atomicAdd(&tileHeads[tileBucket(n)], 1u);
    tileOrder[rank] = i;
    if (n > 1u) {
      let runs = (n + RUN_SIZE - 1u) / RUN_SIZE;
      let base = atomicAdd(&runHeads[mergeLevels(n)], runs);
      for (var j = 0u; j < runs; j++) {
        jobs[base + j] = SortJob(span.x, n, j * RUN_SIZE, 0u);
      }
    }
  }
}
