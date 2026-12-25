import { createBins } from './bins';
import {
  type BufferSlice, COMMON, createDynamicPipeline, createFrameBindGroupCache,
  FRAME_BYTES, type KernelContext, type Population,
} from './kernels';

// Full-resolution compositing and SSIM; only the reverse traversal is sparse.
// The sort scratch holds the acceptance bits for complete 64-splat batches.
const RASTER = /* wgsl */ `
${COMMON}

const BATCH = 64u;
const MIN_ALPHA = 1.0 / 255.0;
const MAX_ALPHA = 0.99;
const STOP_T = 1e-4;
const SQRT_HALF_LOG2E = 0.8493218002880191; // sqrt(0.5 * log2(e))

struct Ray {
  mask: vec2u,  // final (possibly partial) batch
  base: u32,
  t: f32,
  gradient: vec3f,
  xy: u32,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> projected: array<Projected>;
@group(0) @binding(2) var<storage, read> ranges: array<vec2u>;
@group(0) @binding(3) var<storage, read> pairs: array<vec2u>;
@group(0) @binding(4) var<storage, read> photographs: array<u32>;
@group(0) @binding(5) var<storage, read_write> gradients: array<Gradient>;
@group(0) @binding(6) var<storage, read_write> stats: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> masks: array<vec2u>;
@group(0) @binding(8) var<storage, read_write> image: array<f32>;
@group(0) @binding(9) var<storage, read_write> rays: array<Ray>;
@group(0) @binding(10) var<storage, read_write> maps: array<f32>;

struct TileSplat {
  center: vec2f,
  halfLimit: f32,
  qLimit: f32,   // packed into free 4-byte padding at offset 12 (size remains 48 B)
  lower: vec3f,
  id: u32,
  color: vec4f,
}

var<workgroup> tileRange: vec2u;
var<workgroup> cache: array<TileSplat, BATCH>;
var<workgroup> stopped: atomic<u32>;
var<workgroup> batchHitUnion: vec2u;
var<workgroup> tileDone: u32;

fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  // Read subtraction-free Cholesky factor L directly from Projected.conic.xyz.
  var lower = p.conic.xyz;
  var halfLimit = 0.0;
  var qLimit = 0.0;
  if (forward) {
    // p.conic.w = sqrt(2*ln(255*alpha) * cov.z) + 0.01; add 3.5 for half-tile rows.
    halfLimit = p.conic.w + 3.5;
    // Pre-scale L by sqrt(0.5 * LOG2E) so ||L^T d||^2 feeds exp2(-q) directly.
    qLimit = log2(255.0 * p.color.w) + 0.0001;
    lower *= SQRT_HALF_LOG2E;
  }
  cache[lane] = TileSplat(p.center.xy, halfLimit, qLimit, lower, id, p.color);
}

// Q = L L^T. Use ||L^T d||² instead of d^T Q d to avoid subtracting
// large nearly equal terms for thin, obliquely oriented ellipses.
fn whiten(g: TileSplat, pixel: vec2f) -> vec2f {
  let d = pixel - g.center;
  return vec2f(dot(g.lower.xy, d), g.lower.z * d.y);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

// Planar f32 storage (3 planes for image, 9 planes for maps) preserves full
// f32 precision for finite-difference tests while coalescing per-channel writes.
fn loadRgb(index: u32, pixels: u32) -> vec3f {
  return vec3f(image[index], image[pixels + index], image[2u * pixels + index]);
}

fn storeRgb(index: u32, pixels: u32, rgb: vec3f) {
  image[index] = rgb.r;
  image[pixels + index] = rgb.g;
  image[2u * pixels + index] = rgb.b;
}

@compute @workgroup_size(8, 8)
fn render(@builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) grid: vec3u,
          @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) lane: u32) {
  let index = tile.y * grid.x + tile.x;
  if (lane == 0u) { tileRange = ranges[index]; }
  let span = workgroupUniformLoad(&tileRange);

  // Each lane composites one 2x2 cell. Put the supervised pixel first,
  // rotating the scramble over four visits without clamping odd edge cells so
  // border pixels are supervised 1-in-4 phases like interior pixels.
  // The X, Y and XY flips complete the full-resolution SSIM image.
  let dims = vec2u(frame.width, frame.height);
  let pixels = dims.x * dims.y;
  let origin = tile.xy * 16u;
  let cell = origin + lid.xy * 2u;
  let validCell = all(cell < dims);
  // Even edge cells stay within 3.5 pixels of this half's midpoint.
  let halfY = f32(origin.y + (lid.y / 4u) * 8u + 4u);
  let hash = (cell.x * 0x9e3779b9u) ^ (cell.y * 0x85ebca6bu);
  let offset = (((hash ^ (hash >> 16u)) * 0x7feb352du) >> 30u) ^ frame.phase;
  let first = vec2u(offset & 1u, offset >> 1u);
  let sx = select(1.0, -1.0, first.x != 0u);
  let sy = select(1.0, -1.0, first.y != 0u);
  let xy = vec4u(cell + first, cell + (first ^ vec2u(1u)));
  let pixel = vec2f(xy.xy) + vec2f(0.5);
  let valid = (xy.xzxz < vec4u(dims.x)) & (xy.yyww < vec4u(dims.y));
  let cells = (min(vec2u(16u), dims - origin) + vec2u(1u)) / 2u;
  var rgb0 = vec3f(0.0);
  var rgb1 = vec3f(0.0);
  var rgb2 = vec3f(0.0);
  var rgb3 = vec3f(0.0);
  var t = select(vec4f(0.0), vec4f(1.0), valid);
  var base = span.x;
  var mask = vec2u(0u);
  while (base < span.y) {
    mask = vec2u(0u);
    let size = min(BATCH, span.y - base);
    if (lane < size) { stageSplat(lane, base + lane, true); }
    workgroupBarrier();
    if (any(t >= vec4f(STOP_T))) {
      let lowEnd = min(size, 32u);
      for (var k = 0u; k < lowEnd; k++) {
        let g = cache[k];
        if (abs(g.center.y - halfY) > g.halfLimit) { continue; }
        let d = pixel - g.center;
        let u0 = dot(g.lower.xy, d);
        let vz0 = g.lower.z * d.y;
        let stepX = sx * g.lower.x;
        let stepY = sy * g.lower.y;
        let u1 = u0 + stepX;
        let u2 = u0 + stepY;
        let u3 = u1 + stepY;
        let vz1 = vz0 + sy * g.lower.z;
        let vz0_2 = vz0 * vz0;
        let vz1_2 = vz1 * vz1;
        let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
        let eligible = (q <= vec4f(g.qLimit)) & (t >= vec4f(STOP_T));
        if (!any(eligible)) { continue; }
        let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-q));
        // Freeze each ray at its own stopping hit, including its residual T.
        let accepted = eligible & (alpha >= vec4f(MIN_ALPHA));
        let a = select(vec4f(0.0), alpha, accepted);
        let blend = t * a;
        rgb0 += blend.x * g.color.rgb;
        rgb1 += blend.y * g.color.rgb;
        rgb2 += blend.z * g.color.rgb;
        rgb3 += blend.w * g.color.rgb;
        t *= vec4f(1.0) - a;
        if (accepted.x) { mask.x |= 1u << k; }
        if (all(t < vec4f(STOP_T))) { break; }
      }
      if (any(t >= vec4f(STOP_T))) {
        for (var k = 32u; k < size; k++) {
          let g = cache[k];
          if (abs(g.center.y - halfY) > g.halfLimit) { continue; }
          let d = pixel - g.center;
          let u0 = dot(g.lower.xy, d);
          let vz0 = g.lower.z * d.y;
          let stepX = sx * g.lower.x;
          let stepY = sy * g.lower.y;
          let u1 = u0 + stepX;
          let u2 = u0 + stepY;
          let u3 = u1 + stepY;
          let vz1 = vz0 + sy * g.lower.z;
          let vz0_2 = vz0 * vz0;
          let vz1_2 = vz1 * vz1;
          let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
          let eligible = (q <= vec4f(g.qLimit)) & (t >= vec4f(STOP_T));
          if (!any(eligible)) { continue; }
          let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-q));
          let accepted = eligible & (alpha >= vec4f(MIN_ALPHA));
          let a = select(vec4f(0.0), alpha, accepted);
          let blend = t * a;
          rgb0 += blend.x * g.color.rgb;
          rgb1 += blend.y * g.color.rgb;
          rgb2 += blend.z * g.color.rgb;
          rgb3 += blend.w * g.color.rgb;
          t *= vec4f(1.0) - a;
          if (accepted.x) { mask.y |= 1u << (k - 32u); }
          if (all(t < vec4f(STOP_T))) { break; }
        }
      }
      if (validCell && all(t < vec4f(STOP_T))) {
        if (atomicAdd(&stopped, 1u) + 1u == cells.x * cells.y) { tileDone = 1u; }
      }
    }
    if (base + size == span.y) { break; }
    if (workgroupUniformLoad(&tileDone) != 0u) { break; }
    masks[base + lane] = mask;
    base += BATCH;
  }
  let indices = xy.yyww * dims.x + xy.xzxz;
  if (valid.x) { storeRgb(indices.x, pixels, rgb0); }
  if (valid.y) { storeRgb(indices.y, pixels, rgb1); }
  if (valid.z) { storeRgb(indices.z, pixels, rgb2); }
  if (valid.w) { storeRgb(indices.w, pixels, rgb3); }
  let slot = index * BATCH + lane;
  rays[slot].mask = mask;
  rays[slot].base = base;
  rays[slot].t = t.x;
  rays[slot].xy = xy.x | (xy.y << 16u);
}

// Symmetric half of normalized 11-tap Gaussian (sigma 1.5). Zero padding.
const GAUSS_HALF = array<f32, 6>(
  0.26601172, 0.21300554, 0.10936069, 0.03600077, 0.00759876, 0.00102838);
const SSIM_W = 26u;
const SSIM_H = 26u;
const TILE_PIXELS = SSIM_W * SSIM_H; // 676 pixels
const ROWS = 16u * SSIM_H;           // 416 horizontal sums
// Total workgroup memory: 676*4 + 676*4 + 416*16 = 12,064 B (< 16 KiB).
var<workgroup> tileX: array<f32, TILE_PIXELS>;
var<workgroup> tilePhoto: array<u32, TILE_PIXELS>;
var<workgroup> moments1: array<vec4f, ROWS>;

fn products(x: f32, y: f32) -> vec4f {
  return vec4f(x, y, x * x + y * y, x * y);
}

// The derivative at a pixel in this window is Gaussian weight times
// dot(coefficients, [1, rendered, target]). Use 2 reciprocal divisions instead of 4.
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

@compute @workgroup_size(16, 16)
fn ssim(@builtin(workgroup_id) block: vec3u, @builtin(local_invocation_id) lid: vec3u,
        @builtin(local_invocation_index) lane: u32, @builtin(global_invocation_id) pixel: vec3u) {
  let dims = vec2u(frame.width, frame.height);
  let pixels = dims.x * dims.y;
  let origin = block.xy * 16u - vec2u(5u);
  // Stage photographs once across all three channels.
  for (var idx = lane; idx < TILE_PIXELS; idx += 256u) {
    let xy = origin + vec2u(idx % SSIM_W, idx / SSIM_W);
    var p = 0u;
    if (all(xy < dims)) { p = photographs[xy.y * dims.x + xy.x]; }
    tilePhoto[idx] = p;
  }
  let valid = all(pixel.xy < dims);
  let outIdx = pixel.y * dims.x + pixel.x;
  for (var channel = 0u; channel < 3u; channel++) {
    let planeBase = channel * pixels;
    for (var idx = lane; idx < TILE_PIXELS; idx += 256u) {
      let xy = origin + vec2u(idx % SSIM_W, idx / SSIM_W);
      var x = 0.0;
      if (all(xy < dims)) { x = image[planeBase + xy.y * dims.x + xy.x]; }
      tileX[idx] = x;
    }
    workgroupBarrier();
    let shift = channel * 8u;
    for (var row = lane; row < ROWS; row += 256u) {
      let center = (row / 16u) * SSIM_W + (row % 16u) + 5u;
      let xc = tileX[center];
      let yc = f32((tilePhoto[center] >> shift) & 255u) * (1.0 / 255.0);
      var sum = GAUSS_HALF[0] * products(xc, yc);
      for (var k = 1u; k <= 5u; k++) {
        let lo = center - k;
        let hi = center + k;
        let xlo = tileX[lo];
        let ylo = f32((tilePhoto[lo] >> shift) & 255u) * (1.0 / 255.0);
        let xhi = tileX[hi];
        let yhi = f32((tilePhoto[hi] >> shift) & 255u) * (1.0 / 255.0);
        sum += GAUSS_HALF[k] * (products(xlo, ylo) + products(xhi, yhi));
      }
      moments1[row] = sum;
    }
    workgroupBarrier();
    if (valid) {
      let center = (lid.y + 5u) * 16u + lid.x;
      var m = GAUSS_HALF[0] * moments1[center];
      for (var k = 1u; k <= 5u; k++) {
        m += GAUSS_HALF[k] * (moments1[center - k * 16u] + moments1[center + k * 16u]);
      }
      let c = ssimCoefficients(m);
      maps[planeBase + outIdx] = c.x;
      maps[(3u + channel) * pixels + outIdx] = c.y;
      maps[(6u + channel) * pixels + outIdx] = c.z;
    }
    // Skip trailing barrier after the final channel.
    if (channel < 2u) { workgroupBarrier(); }
  }
}

// One 32x32 super-tile (4 raster tiles = 256 rays = 100% thread utilization)
// plus 5-pixel apron on every side: 42*42*4 + 32*42*4 = 12,432 B shared memory.
const LOSS_SIDE = 42u;
var<workgroup> coefficients: array<f32, LOSS_SIDE * LOSS_SIDE>;
var<workgroup> horizontal: array<f32, 32u * LOSS_SIDE>;

fn filterScalarPlane(base: u32, origin: vec2u, lane: u32, local: vec2u, valid: bool) -> f32 {
  let dims = vec2u(frame.width, frame.height);
  for (var i = lane; i < LOSS_SIDE * LOSS_SIDE; i += 256u) {
    let xy = origin + vec2u(i % LOSS_SIDE, i / LOSS_SIDE) - vec2u(5u);
    var value = 0.0;
    if (all(xy < dims)) { value = maps[base + xy.y * dims.x + xy.x]; }
    coefficients[i] = value;
  }
  workgroupBarrier();
  for (var i = lane; i < 32u * LOSS_SIDE; i += 256u) {
    let center = (i / 32u) * LOSS_SIDE + (i % 32u) + 5u;
    var sum = GAUSS_HALF[0] * coefficients[center];
    for (var k = 1u; k <= 5u; k++) {
      sum += GAUSS_HALF[k] * (coefficients[center - k] + coefficients[center + k]);
    }
    horizontal[i] = sum;
  }
  workgroupBarrier();
  // Only the supervised rays need the vertical convolution. The next
  // plane's first barrier protects these reads before horizontal is reused.
  var result = 0.0;
  if (valid) {
    let center = (local.y + 5u) * 32u + local.x;
    result = GAUSS_HALF[0] * horizontal[center];
    for (var k = 1u; k <= 5u; k++) {
      result += GAUSS_HALF[k] * (horizontal[center - k * 32u] + horizontal[center + k * 32u]);
    }
  }
  return result;
}

@compute @workgroup_size(256)
fn loss(@builtin(workgroup_id) block: vec3u, @builtin(local_invocation_index) lane: u32) {
  let dims = vec2u(frame.width, frame.height);
  let pixels = dims.x * dims.y;
  let tileCols = (dims.x + 15u) / 16u;
  let tileRows = (dims.y + 15u) / 16u;
  let sub = lane >> 6u;
  let subLane = lane & 63u;
  let tileCoord = block.xy * 2u + vec2u(sub & 1u, sub >> 1u);
  let tileValid = all(tileCoord < vec2u(tileCols, tileRows));
  let slot = (tileCoord.y * tileCols + tileCoord.x) * BATCH + subLane;
  let origin = block.xy * 32u;
  var xy = origin;
  if (tileValid) { xy = unpackPixel(rays[slot].xy); }
  let valid = tileValid && all(xy < dims);
  let local = xy - origin;
  var x = vec3f(0.0);
  var y = vec3f(0.0);
  var i = 0u;
  if (valid) {
    i = xy.y * dims.x + xy.x;
    x = loadRgb(i, pixels);
    y = unpack4x8unorm(photographs[i]).rgb;
  }
  var dSsim = vec3f(0.0);
  if (frame.ssimWeight > 0.0) {
    for (var c = 0u; c < 3u; c++) {
      let b = filterScalarPlane(c * pixels, origin, lane, local, valid);
      let r = filterScalarPlane((3u + c) * pixels, origin, lane, local, valid);
      let p = filterScalarPlane((6u + c) * pixels, origin, lane, local, valid);
      dSsim[c] = b + r * x[c] + p * y[c];
    }
  }
  var err = 0u;
  var cnt = 0u;
  if (valid) {
    let diff = x - y;
    // L1 + D-SSIM + lambda L2, lambda 6 -> 15.
    // Average RGB here; projection normalizes by the sampled pixel count.
    let lambda = 6.0 + 9.0 * shortRamp(frame.step, frame.steps);
    rays[slot].gradient = ((1.0 - frame.ssimWeight) * sign(diff) - frame.ssimWeight * dSsim + 2.0 * lambda * diff) / 3.0;
    err = u32(round(dot(abs(diff), vec3f(4096.0 / 3.0))));
    cnt = 1u;
  }
  // Reuse coefficients[0..255] and horizontal[0..255] for tree reduction (zero extra shared mem).
  workgroupBarrier();
  coefficients[lane] = bitcast<f32>(err);
  horizontal[lane] = bitcast<f32>(cnt);
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (lane < s) {
      coefficients[lane] = bitcast<f32>(bitcast<u32>(coefficients[lane]) + bitcast<u32>(coefficients[lane + s]));
      horizontal[lane] = bitcast<f32>(bitcast<u32>(horizontal[lane]) + bitcast<u32>(horizontal[lane + s]));
    }
    workgroupBarrier();
  }
  if (lane == 0u) {
    let totalErr = bitcast<u32>(coefficients[0]);
    let totalCnt = bitcast<u32>(horizontal[0]);
    if (totalErr != 0u) { atomicAdd(&stats[0], totalErr); }
    if (totalCnt != 0u) { atomicAdd(&stats[1], totalCnt); }
    if (all(block.xy == vec2u(0u))) {
      atomicStore(&stats[3], frame.count);
    }
  }
}

// 2-bank warp-split odd-stride accumulator (2*64*13*4 = 6,656 B; total < 10 KiB).
const STRIDE = 13u;
const BANK_STRIDE = BATCH * STRIDE;
var<workgroup> partials: array<atomic<i32>, 2u * BANK_STRIDE>;
var<workgroup> replayRange: vec3u;
var<workgroup> batchHits: array<atomic<u32>, 2>;

fn toFixed(value: f32) -> i32 {
  return i32(round(clamp(value * 262144.0, -33554430.0, 33554430.0)));
}

fn accumulate(bank: u32, slot: u32, j: u32, value: f32) {
  let fixed = toFixed(value);
  if (fixed != 0) {
    atomicAdd(&partials[bank + slot * STRIDE + j], fixed);
  }
}

fn takeSum(slot: u32, j: u32) -> i32 {
  let idx = slot * STRIDE + j;
  let sum = atomicExchange(&partials[idx], 0)
    + atomicExchange(&partials[BANK_STRIDE + idx], 0);
  return i32(round(f32(sum) * 0.0625));
}

fn publish(slot: u32, id: u32, group: u32) {
  let j = 3u * group;
  let fixed = vec3i(takeSum(slot, j), takeSum(slot, j + 1u), takeSum(slot, j + 2u));
  var old = vec3i(0);
  if (fixed.x != 0) { old.x = atomicAdd(&gradients[id].values[j], fixed.x); }
  if (fixed.y != 0) { old.y = atomicAdd(&gradients[id].values[j + 1u], fixed.y); }
  if (fixed.z != 0) { old.z = atomicAdd(&gradients[id].values[j + 2u], fixed.z); }

  // A signed wrap flips the sign relative to both operands. Only wraps
  // touch the high word: three signed base-1024 digits added as a unit.
  let sum = old + fixed;
  let wrapped = ((sum ^ old) & (sum ^ fixed)) < vec3i(0);
  if (any(wrapped)) {
    let direction = select(vec3i(-1), vec3i(1), fixed > vec3i(0));
    let carry = select(vec3i(0), direction, wrapped);
    atomicAdd(&gradients[id].values[12u + group], carry.x + (carry.y << 10u) + (carry.z << 20u));
  }
}

@compute @workgroup_size(64)
fn backward(@builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) grid: vec3u,
            @builtin(local_invocation_index) lane: u32) {
  let index = tile.y * grid.x + tile.x;
  let slot = index * BATCH + lane;
  if (lane == 0u) { replayRange = vec3u(ranges[index], rays[slot].base); }
  let span = workgroupUniformLoad(&replayRange);
  if (span.x == span.y) { return; }
  var base = span.z;
  let ray = rays[slot];
  let pixel = vec2f(unpackPixel(ray.xy)) + vec2f(0.5);
  let track = frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  let groups = select(3u, 4u, track);
  let word = lane >> 5u;
  let bank = word * BANK_STRIDE;
  let local = lane & 31u;
  let rot = lane & 3u;
  var mask = ray.mask;
  var t = ray.t;
  var tail = 0.0;
  loop {
    if (mask.x != 0u) { atomicOr(&batchHits[0], mask.x); }
    if (mask.y != 0u) { atomicOr(&batchHits[1], mask.y); }
    workgroupBarrier();
    if (lane == 0u) {
      batchHitUnion = vec2u(atomicLoad(&batchHits[0]), atomicLoad(&batchHits[1]));
      atomicStore(&batchHits[0], 0u);
      atomicStore(&batchHits[1], 0u);
    }
    let allHits = workgroupUniformLoad(&batchHitUnion);
    let hit0 = allHits.x;
    let hit1 = allHits.y;
    if ((hit0 | hit1) == 0u) {
      if (base == span.x) { break; }
      base -= BATCH;
      mask = masks[base + lane];
      continue;
    }
    let hits = select(hit0, hit1, word != 0u);
    if ((hits & (1u << local)) != 0u) { stageSplat(lane, base + lane, false); }
    workgroupBarrier();
    while (any(mask != vec2u(0u))) {
      let upper = mask.y != 0u;
      let j = firstLeadingBit(select(mask.x, mask.y, upper));
      let k = j + select(0u, 32u, upper);
      let bit = 1u << j;
      mask ^= select(vec2u(bit, 0u), vec2u(0u, bit), upper);
      let g = cache[k];
      let w = whiten(g, pixel);
      let density = exp2(-0.7213475204444817 * dot(w, w));
      let raw = g.color.w * density;
      let a = min(MAX_ALPHA, raw);
      t = min(1.0, t / (1.0 - a));
      let blend = t * a;
      let difference = dot(ray.gradient, g.color.rgb) - tail;
      tail += a * difference;
      let dAlpha = select(0.0, t * difference, raw <= MAX_ALPHA);
      let dColor = blend * ray.gradient;
      var dCenter = vec2f(0.0);
      var dShape = vec3f(0.0);
      if (dAlpha != 0.0) {
        let dExponent = dAlpha * a;
        let eW = dExponent * w;
        dCenter = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
        dShape = -vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
      }
      // Rotate channel group accumulation order by (lane & 3u) to cut bank conflicts.
      for (var c = 0u; c < groups; c++) {
        let grpSum = c + rot;
        let grp = select(grpSum, grpSum - groups, grpSum >= groups);
        switch grp {
          case 0u: {
            if (dAlpha != 0.0) {
              accumulate(bank, k, 0u, dCenter.x);
              accumulate(bank, k, 1u, dCenter.y);
              accumulate(bank, k, 2u, dShape.x);
            }
          }
          case 1u: {
            if (dAlpha != 0.0) {
              accumulate(bank, k, 3u, dShape.y);
              accumulate(bank, k, 4u, dShape.z);
            }
            accumulate(bank, k, 5u, dColor.r);
          }
          case 2u: {
            accumulate(bank, k, 6u, dColor.g);
            accumulate(bank, k, 7u, dColor.b);
            if (dAlpha != 0.0) {
              accumulate(bank, k, 8u, dAlpha * density);
            }
          }
          default: {
            if (dAlpha != 0.0) {
              accumulate(bank, k, 9u, abs(dCenter.x));
              accumulate(bank, k, 10u, abs(dCenter.y));
            }
            accumulate(bank, k, 11u, blend);
          }
        }
      }
    }
    workgroupBarrier();
    let group = local & 3u;
    if (group < groups) {
      for (var bit = local >> 2u; bit < 32u; bit += 8u) {
        if ((hits & (1u << bit)) != 0u) {
          let k = word * 32u + bit;
          publish(k, cache[k].id, group);
        }
      }
    }
    if (base == span.x) { break; }
    base -= BATCH;
    mask = masks[base + lane];
  }
}
`;

// Optional subgroup-reduced backward kernel compiled only when the device enables 'subgroups'.
// Minimal standalone header avoids re-parsing render/ssim/loss and uses a single-bank
// partials array (64 * 13 * 4 = 3,328 B). Ping-pong batchHits[2][2] drops barriers to 3/batch.
const BACKWARD_SUBGROUPS = /* wgsl */ `
enable subgroups;
${COMMON}

const BATCH = 64u;
const MAX_ALPHA = 0.99;
const STRIDE = 13u;

struct Ray {
  mask: vec2u,
  base: u32,
  t: f32,
  gradient: vec3f,
  xy: u32,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> projected: array<Projected>;
@group(0) @binding(2) var<storage, read> ranges: array<vec2u>;
@group(0) @binding(3) var<storage, read> pairs: array<vec2u>;
@group(0) @binding(5) var<storage, read_write> gradients: array<Gradient>;
@group(0) @binding(7) var<storage, read_write> masks: array<vec2u>;
@group(0) @binding(9) var<storage, read_write> rays: array<Ray>;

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

fn whiten(g: TileSplat, pixel: vec2f) -> vec2f {
  let d = pixel - g.center;
  return vec2f(dot(g.lower.xy, d), g.lower.z * d.y);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

fn toFixed(value: f32) -> i32 {
  return i32(round(clamp(value * 262144.0, -33554430.0, 33554430.0)));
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
    let fixed = i32(round(f32(sum) * 0.0625));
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
fn backward(@builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) grid: vec3u,
            @builtin(local_invocation_index) lane: u32,
            @builtin(subgroup_invocation_id) sgLane: u32,
            @builtin(subgroup_size) sgSize: u32) {
  let index = tile.y * grid.x + tile.x;
  let slot = index * BATCH + lane;
  if (lane == 0u) { replayRange = vec3u(ranges[index], rays[slot].base); }
  let span = workgroupUniformLoad(&replayRange);
  if (span.x == span.y) { return; }
  var base = span.z;
  let ray = rays[slot];
  let pixel = vec2f(unpackPixel(ray.xy)) + vec2f(0.5);
  let track = frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  let word = lane >> 5u;
  let local = lane & 31u;
  var curBuf = 0u;
  var curMask = ray.mask;
  var subMask = vec2u(subgroupOr(curMask.x), subgroupOr(curMask.y));
  if (subgroupElect()) {
    if (subMask.x != 0u) { atomicOr(&batchHits[0][0], subMask.x); }
    if (subMask.y != 0u) { atomicOr(&batchHits[0][1], subMask.y); }
  }
  var t = ray.t;
  var tail = 0.0;
  loop {
    // Barrier 1: batchHits[curBuf] writes visible; previous publishSplat() reads finished.
    workgroupBarrier();
    let hit0 = atomicLoad(&batchHits[curBuf][0]);
    let hit1 = atomicLoad(&batchHits[curBuf][1]);
    let anyHit = (hit0 | hit1) != 0u;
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
    let hits = select(hit0, hit1, word != 0u);
    let myHit = (hits & (1u << local)) != 0u;
    if (myHit) { stageSplat(lane, base + lane); }
    // Barrier 2: cache[] populated; all lanes finished reading batchHits[curBuf].
    workgroupBarrier();
    if (lane == 0u && anyHit) {
      atomicStore(&batchHits[curBuf][0], 0u);
      atomicStore(&batchHits[curBuf][1], 0u);
    }
    // Walk subgroup union mask uniformly so every lane participates in subgroupAdd.
    // When !anyHit, subMask is already 0 so the loop runs zero times.
    while (any(subMask != vec2u(0u))) {
      let upper = subMask.y != 0u;
      let j = firstLeadingBit(select(subMask.x, subMask.y, upper));
      let k = j + select(0u, 32u, upper);
      let bit = 1u << j;
      subMask ^= select(vec2u(bit, 0u), vec2u(0u, bit), upper);
      let laneHit = (select(curMask.x, curMask.y, upper) & bit) != 0u;
      var f5 = 0; var f6 = 0; var f7 = 0;
      var dAlpha = 0.0;
      var a = 0.0;
      var density = 0.0;
      var blend = 0.0;
      var w = vec2f(0.0);
      var lower = vec3f(0.0);
      if (laneHit) {
        let g = cache[k];
        lower = g.lower;
        w = whiten(g, pixel);
        density = exp2(-0.7213475204444817 * dot(w, w));
        let raw = g.color.w * density;
        a = min(MAX_ALPHA, raw);
        t = min(1.0, t / (1.0 - a));
        blend = t * a;
        let difference = dot(ray.gradient, g.color.rgb) - tail;
        tail += a * difference;
        dAlpha = select(0.0, t * difference, raw <= MAX_ALPHA);
        let dColor = blend * ray.gradient;
        f5 = toFixed(dColor.r);
        f6 = toFixed(dColor.g);
        f7 = toFixed(dColor.b);
      }
      // Parallelize subgroup atomicAdds across lanes 0..11 (1 conflict-free op when sgSize >= 12).
      var laneVal = 0;
      let s5 = subgroupAdd(f5);
      let s6 = subgroupAdd(f6);
      let s7 = subgroupAdd(f7);
      if (sgSize >= 12u) {
        if (sgLane == 5u) { laneVal = s5; }
        else if (sgLane == 6u) { laneVal = s6; }
        else if (sgLane == 7u) { laneVal = s7; }
      } else if (sgLane == 0u) {
        let baseIdx = k * STRIDE;
        if (s5 != 0) { atomicAdd(&partials[baseIdx + 5u], s5); }
        if (s6 != 0) { atomicAdd(&partials[baseIdx + 6u], s6); }
        if (s7 != 0) { atomicAdd(&partials[baseIdx + 7u], s7); }
      }
      var f0 = 0; var f1 = 0; var f2 = 0; var f3 = 0;
      var f4 = 0; var f8 = 0; var f9 = 0; var f10 = 0; var f11 = 0;
      if (laneHit) {
        if (dAlpha != 0.0) {
          let dExponent = dAlpha * a;
          let eW = dExponent * w;
          let dCenter = vec2f(lower.x * eW.x, dot(lower.yz, eW));
          let dShape = -vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
          f0 = toFixed(dCenter.x);
          f1 = toFixed(dCenter.y);
          f2 = toFixed(dShape.x);
          f3 = toFixed(dShape.y);
          f4 = toFixed(dShape.z);
          f8 = toFixed(dAlpha * density);
          if (track) {
            f9 = toFixed(abs(dCenter.x));
            f10 = toFixed(abs(dCenter.y));
          }
        }
        if (track) { f11 = toFixed(blend); }
      }
      if (subgroupAny(laneHit && dAlpha != 0.0)) {
        let s0 = subgroupAdd(f0);
        let s1 = subgroupAdd(f1);
        let s2 = subgroupAdd(f2);
        let s3 = subgroupAdd(f3);
        let s4 = subgroupAdd(f4);
        let s8 = subgroupAdd(f8);
        if (sgSize >= 12u) {
          if (sgLane == 0u) { laneVal = s0; }
          else if (sgLane == 1u) { laneVal = s1; }
          else if (sgLane == 2u) { laneVal = s2; }
          else if (sgLane == 3u) { laneVal = s3; }
          else if (sgLane == 4u) { laneVal = s4; }
          else if (sgLane == 8u) { laneVal = s8; }
        } else if (sgLane == 0u) {
          let baseIdx = k * STRIDE;
          if (s0 != 0) { atomicAdd(&partials[baseIdx + 0u], s0); }
          if (s1 != 0) { atomicAdd(&partials[baseIdx + 1u], s1); }
          if (s2 != 0) { atomicAdd(&partials[baseIdx + 2u], s2); }
          if (s3 != 0) { atomicAdd(&partials[baseIdx + 3u], s3); }
          if (s4 != 0) { atomicAdd(&partials[baseIdx + 4u], s4); }
          if (s8 != 0) { atomicAdd(&partials[baseIdx + 8u], s8); }
        }
        if (track) {
          let s9 = subgroupAdd(f9);
          let s10 = subgroupAdd(f10);
          if (sgSize >= 12u) {
            if (sgLane == 9u) { laneVal = s9; }
            else if (sgLane == 10u) { laneVal = s10; }
          } else if (sgLane == 0u) {
            let baseIdx = k * STRIDE;
            if (s9 != 0) { atomicAdd(&partials[baseIdx + 9u], s9); }
            if (s10 != 0) { atomicAdd(&partials[baseIdx + 10u], s10); }
          }
        }
      }
      if (track) {
        let s11 = subgroupAdd(f11);
        if (sgSize >= 12u) {
          if (sgLane == 11u) { laneVal = s11; }
        } else if (sgLane == 0u && s11 != 0) {
          atomicAdd(&partials[k * STRIDE + 11u], s11);
        }
      }
      if (sgSize >= 12u && sgLane < 12u && laneVal != 0) {
        atomicAdd(&partials[k * STRIDE + sgLane], laneVal);
      }
    }
    // Barrier 3: partials[] finished; batchHits[curBuf] reset visible before next reuse.
    workgroupBarrier();
    if (myHit) {
      publishSplat(lane, cache[lane].id, track);
    }
    if (!hasNext) { break; }
    base -= BATCH;
    curMask = nextMask;
    subMask = nextSubMask;
    curBuf = nextBuf;
  }
}
`;

export type RasterController = {
  (encoder: GPUCommandEncoder, count: Population, width: number, height: number): void;
  clearBins: (encoder: GPUCommandEncoder, count: Population, width: number, height: number) => void;
  clearBinsInPass: (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => void;
  dispatchInPass: (
    pass: GPUComputePassEncoder,
    count: Population,
    width: number,
    height: number,
    frameSlice?: BufferSlice,
    photoSlice?: BufferSlice,
  ) => void;
};

export async function createRaster(ctx: KernelContext): Promise<RasterController> {
  const { device } = ctx;
  const label = '3DGS tile raster and gradients';
  const module = device.createShaderModule({ label, code: RASTER });
  const pixels = ctx.target.size / 4;
  const storage = (name: string, size: number) => ctx.createBuffer({
    label: name, size, usage: GPUBufferUsage.STORAGE,
  });
  const useSsim = ctx.ssimWeight > 0;
  const binsPromise = createBins(ctx);
  const renderedBuf = storage('Rendered RGB', pixels * 12);
  const raysBuf = storage('Supervised rays', ctx.maxTiles * 64 * 32);
  const mapsBuf = storage(useSsim ? 'SSIM derivatives' : 'SSIM derivatives (unused)', useSsim ? pixels * 36 : 64);

  const types: GPUBufferBindingType[] = [
    'uniform', 'read-only-storage', 'read-only-storage', 'read-only-storage', 'read-only-storage',
    'storage', 'storage', 'storage', 'storage', 'storage', 'storage',
  ];
  const makeSpecs = (buffers: GPUBuffer[], bindings: number[]) => bindings.map(binding => ({
    binding,
    buffer: buffers[binding],
    type: types[binding],
    dynamic: binding === 0 || binding === 4,
    size: binding === 0 ? FRAME_BYTES : binding === 4 ? ctx.target.size : undefined,
  }));

  const bins = await binsPromise;
  const buffers = [
    ctx.frame, ctx.projected, bins.ranges, bins.pairs, ctx.target, ctx.gradients, ctx.stats, bins.scratch,
    renderedBuf, raysBuf, mapsBuf,
  ];
  const compile = (entryPoint: string, bindings: number[], mod = module) =>
    createDynamicPipeline(device, entryPoint, mod, entryPoint, makeSpecs(buffers, bindings));

  const useSubgroups = Boolean(device.features?.has('subgroups'));
  let backwardPromise: Promise<GPUComputePipeline>;
  if (useSubgroups) {
    let fellBack = false;
    device.pushErrorScope('validation');
    try {
      const backwardModule = device.createShaderModule({ label: `${label} (subgroups)`, code: BACKWARD_SUBGROUPS });
      backwardPromise = compile('backward', [0, 1, 2, 3, 5, 7, 9], backwardModule).catch(error => {
        if (!(error instanceof GPUPipelineError)) throw error;
        fellBack = true;
        return compile('backward', [0, 1, 2, 3, 5, 7, 9], module);
      });
    } catch {
      fellBack = true;
      backwardPromise = compile('backward', [0, 1, 2, 3, 5, 7, 9], module);
    }
    const validation = device.popErrorScope();
    backwardPromise = backwardPromise.then(async pipeline => {
      const error = await validation;
      if (error && !fellBack) return compile('backward', [0, 1, 2, 3, 5, 7, 9], module);
      return pipeline;
    }, async error => {
      await validation;
      throw error;
    });
  } else {
    backwardPromise = compile('backward', [0, 1, 2, 3, 5, 7, 9], module);
  }
  const [render, ssim, loss, backward] = await Promise.all([
    compile('render', [0, 1, 2, 3, 7, 8, 9]),
    useSsim ? compile('ssim', [0, 4, 8, 10]) : undefined,
    compile('loss', [0, 4, 6, 8, 9, 10]),
    backwardPromise,
  ]);

  function makeKernel(pipeline: GPUComputePipeline, bindings: number[]) {
    const specs = makeSpecs(buffers, bindings);
    const hasPhoto = bindings.includes(4);
    const cache = createFrameBindGroupCache(device, pipeline, specs, pipeline.label);
    return (pass: GPUComputePassEncoder, x: number, y: number, frameSlice?: BufferSlice, photoSlice?: BufferSlice) => {
      const f = frameSlice?.buffer ?? ctx.frame;
      const fOff = frameSlice?.offset ?? 0;
      pass.setPipeline(pipeline);
      if (hasPhoto) {
        const p = photoSlice?.buffer ?? ctx.target;
        const pOff = photoSlice?.offset ?? 0;
        pass.setBindGroup(0, cache.get(f, p), [fOff, pOff]);
      } else {
        pass.setBindGroup(0, cache.get(f), [fOff]);
      }
      pass.dispatchWorkgroups(x, y);
    };
  }
  const forward = makeKernel(render, [0, 1, 2, 3, 7, 8, 9]);
  const windows = ssim ? makeKernel(ssim, [0, 4, 8, 10]) : undefined;
  const supervise = makeKernel(loss, [0, 4, 6, 8, 9, 10]);
  const reverse = makeKernel(backward, [0, 1, 2, 3, 5, 7, 9]);
  function dispatchRaster(
    pass: GPUComputePassEncoder,
    width: number,
    height: number,
    frameSlice?: BufferSlice,
    photoSlice?: BufferSlice,
  ) {
    const columns = Math.ceil(width / 16);
    const tiles = Math.ceil(height / 16);
    const superX = Math.ceil(width / 32);
    const superY = Math.ceil(height / 32);
    forward(pass, columns, tiles, frameSlice);
    windows?.(pass, columns, tiles, frameSlice, photoSlice);
    supervise(pass, superX, superY, frameSlice, photoSlice);
    reverse(pass, columns, tiles, frameSlice);
  }
  const run = ((encoder, count, width, height) => {
    bins.bin(encoder, count, width, height);
    const pass = encoder.beginComputePass({ label });
    dispatchRaster(pass, width, height);
    pass.end();
  }) as RasterController;
  run.clearBins = bins.clear;
  run.clearBinsInPass = bins.clearInPass;
  run.dispatchInPass = (pass, count, width, height, frameSlice, photoSlice) => {
    bins.dispatch(pass, count, frameSlice);
    dispatchRaster(pass, width, height, frameSlice, photoSlice);
  };
  return run;
}
