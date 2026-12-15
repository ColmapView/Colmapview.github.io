import { createBins } from './bins';
import { COMMON, type KernelContext, type Population } from './kernels';

// Full-resolution compositing and SSIM; only the reverse traversal is sparse.
// The sort scratch holds the acceptance bits for complete 64-splat batches.
const RASTER = /* wgsl */ `
${COMMON}

const BATCH = 64u;
const MIN_ALPHA = 1.0 / 255.0;
const MAX_ALPHA = 0.99;
const STOP_T = 1e-4;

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
@group(0) @binding(8) var<storage, read_write> image: array<vec3f>;
@group(0) @binding(9) var<storage, read_write> rays: array<Ray>;
@group(0) @binding(10) var<storage, read_write> maps: array<vec3f>;

struct TileSplat {
  center: vec2f,
  halfLimit: f32,
  lower: vec3f,
  id: u32,
  color: vec4f,
}

var<workgroup> tileRange: vec2u;
var<workgroup> cache: array<TileSplat, BATCH>;
var<workgroup> stopped: atomic<u32>;
var<workgroup> tileDone: u32;

fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  let lower = cholesky(p.conic.xyz);
  var halfLimit = 0.0;
  if (forward) {
    // q >= (lower.z * dy)^2. Use the actual rounded factor: cancellation
    // in thin ellipses can widen support beyond the projected Y radius.
    // Pad the alpha cutoff in q as in binning, then include all eight rows.
    halfLimit = sqrt(2.0 * log(255.0 * p.color.w) + 0.0001) + 3.5 * lower.z;
  }
  cache[lane] = TileSplat(p.center.xy, halfLimit, lower, id, p.color);
}

// Q = L L^T. Use ||L^T d||² instead of d^T Q d to avoid subtracting
// large nearly equal terms for thin, obliquely oriented ellipses.
fn whiten(g: TileSplat, pixel: vec2f) -> vec2f {
  let d = pixel - g.center;
  return vec2f(dot(g.lower.xy, d), g.lower.z * d.y);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

@compute @workgroup_size(8, 8)
fn render(@builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) grid: vec3u,
          @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) lane: u32) {
  let index = tile.y * grid.x + tile.x;
  if (lane == 0u) { tileRange = ranges[index]; }
  let span = workgroupUniformLoad(&tileRange);

  // Each lane composites one 2x2 cell. Put the supervised pixel first,
  // rotating the scramble over four visits and clamping partial edge cells.
  // The X, Y and XY flips complete the full-resolution SSIM image.
  let dims = vec2u(frame.width, frame.height);
  let origin = tile.xy * 16u;
  let cell = origin + lid.xy * 2u;
  // Even clamped edge cells stay within 3.5 pixels of this half's midpoint.
  let halfY = f32(origin.y + (lid.y / 4u) * 8u + 4u);
  let hash = (cell.x * 0x9e3779b9u) ^ (cell.y * 0x85ebca6bu);
  let offset = (((hash ^ (hash >> 16u)) * 0x7feb352du) >> 30u) ^ frame.phase;
  let first = min(vec2u(offset & 1u, offset >> 1u), dims - vec2u(1u) - cell);
  let xy = vec4u(cell + first, cell + (first ^ vec2u(1u)));
  let pixel = vec4f(xy) + vec4f(0.5);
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
      for (var k = 0u; k < size; k++) {
        let g = cache[k];
        if (abs(g.center.y - halfY) * g.lower.z > g.halfLimit) { continue; }
        let w0 = whiten(g, pixel.xy);
        let w1 = whiten(g, pixel.zy);
        let w2 = whiten(g, pixel.xw);
        let w3 = whiten(g, pixel.zw);
        let q = vec4f(dot(w0, w0), dot(w1, w1), dot(w2, w2), dot(w3, w3));
        let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp(-0.5 * q));
        // Freeze each ray at its own stopping hit, including its residual T.
        let accepted = (alpha >= vec4f(MIN_ALPHA)) & (t >= vec4f(STOP_T));
        let a = select(vec4f(0.0), alpha, accepted);
        let blend = t * a;
        rgb0 += blend.x * g.color.rgb;
        rgb1 += blend.y * g.color.rgb;
        rgb2 += blend.z * g.color.rgb;
        rgb3 += blend.w * g.color.rgb;
        t *= vec4f(1.0) - a;
        let bit = select(0u, 1u << (k & 31u), accepted.x);
        mask |= select(vec2u(0u, bit), vec2u(bit, 0u), k < 32u);
      }
      if (all(t < vec4f(STOP_T))) {
        if (atomicAdd(&stopped, 1u) + 1u == cells.x * cells.y) { tileDone = 1u; }
      }
    }
    if (base + size == span.y) { break; }
    if (workgroupUniformLoad(&tileDone) != 0u) { break; }
    masks[base + lane] = mask;
    base += BATCH;
  }
  let indices = xy.yyww * frame.width + xy.xzxz;
  if (valid.x) { image[indices.x] = rgb0; }
  if (valid.y) { image[indices.y] = rgb1; }
  if (valid.z) { image[indices.z] = rgb2; }
  if (valid.w) { image[indices.w] = rgb3; }
  let slot = index * BATCH + lane;
  rays[slot].mask = mask;
  rays[slot].base = base;
  rays[slot].t = t.x;
  rays[slot].xy = xy.x | (xy.y << 16u);
}

// Normalized 11-tap Gaussian (sigma 1.5). Both convolutions use zero padding.
const GAUSS = array<f32, 11>(
  0.00102838, 0.00759876, 0.03600077, 0.10936069, 0.21300554, 0.26601172,
  0.21300554, 0.10936069, 0.03600077, 0.00759876, 0.00102838);
const ROWS = 16u * 18u;
var<workgroup> moments: array<mat3x4f, ROWS>;

fn rowStart(block: vec2u, row: u32) -> vec2u {
  // Negative apron coordinates wrap unsigned and fail the bounds check.
  return block * vec2u(16u, 8u) + vec2u(row % 16u, row / 16u) - vec2u(5u);
}

fn products(x: f32, y: f32) -> vec4f {
  return vec4f(x, y, x*x + y*y, x*y);
}

// The derivative at a pixel in this window is Gaussian weight times
// dot(coefficients, [1, rendered, target]). Differentiate both means and
// centered second moments, including the derivative of the local mean.
fn ssimCoefficients(m: vec4f) -> vec3f {
  let meansSq = dot(m.xy, m.xy);
  let lumDen = meansSq + 0.0001;
  let varDen = max(0.0, m.z - meansSq) + 0.0009;
  let lum = (2.0 * m.x * m.y + 0.0001) / lumDen;
  let structure = (2.0 * (m.w - m.x * m.y) + 0.0009) / varDen;
  let dMean = 2.0 * structure * (m.y - lum * m.x) / lumDen;
  let dCov = 2.0 * lum / varDen;
  return vec3f(dMean + dCov * (structure * m.x - m.y), -dCov * structure, dCov);
}

@compute @workgroup_size(16, 8)
fn ssim(@builtin(workgroup_id) block: vec3u, @builtin(local_invocation_index) lane: u32,
        @builtin(global_invocation_id) pixel: vec3u) {
  let dims = vec2u(frame.width, frame.height);
  for (var row = lane; row < ROWS; row += 128u) {
    let start = rowStart(block.xy, row);
    // Explicitly reset every row: SwiftShader can carry implicit matrix
    // initializers across loop iterations, corrupting even constant images.
    var sum = mat3x4f(vec4f(0), vec4f(0), vec4f(0));
    for (var k = 0u; k < 11u; k++) {
      let xy = start + vec2u(k, 0u);
      if (all(xy < dims)) {
        let i = xy.y * frame.width + xy.x;
        let x = image[i];
        let y = unpack4x8unorm(photographs[i]).rgb;
        sum += GAUSS[k] * mat3x4f(products(x.r, y.r), products(x.g, y.g), products(x.b, y.b));
      }
    }
    moments[row] = sum;
  }
  workgroupBarrier();
  if (any(pixel.xy >= dims)) { return; }
  var m = mat3x4f(vec4f(0), vec4f(0), vec4f(0));
  for (var k = 0u; k < 11u; k++) { m += GAUSS[k] * moments[lane + 16u*k]; }
  // Store the three terms in separate RGB planes so the transpose pass
  // can fetch a contiguous tile of one term at a time.
  let rows = transpose(mat3x3f(
    ssimCoefficients(m[0]), ssimCoefficients(m[1]), ssimCoefficients(m[2])));
  let i = pixel.y * frame.width + pixel.x;
  let pixels = frame.width * frame.height;
  maps[i] = rows[0];
  maps[pixels + i] = rows[1];
  maps[2u * pixels + i] = rows[2];
}

// One 16x16 tile plus the five-pixel apron on every side. The horizontal
// sums use a 12-byte stride so both stages fit together in 16 KiB.
const SIDE = 26u;
var<workgroup> coefficients: array<vec3f, SIDE * SIDE>;
var<workgroup> horizontal: array<array<f32, 3>, 16u * SIDE>;
var<workgroup> errorSum: atomic<u32>;

fn filterPlane(base: u32, origin: vec2u, lane: u32, local: vec2u, valid: bool) -> vec3f {
  let dims = vec2u(frame.width, frame.height);
  for (var i = lane; i < SIDE * SIDE; i += 256u) {
    let xy = origin + vec2u(i % SIDE, i / SIDE) - vec2u(5u);
    var value = vec3f(0.0);
    if (all(xy < dims)) { value = maps[base + xy.y * frame.width + xy.x]; }
    coefficients[i] = value;
  }
  workgroupBarrier();
  for (var i = lane; i < 16u * SIDE; i += 256u) {
    let start = (i / 16u) * SIDE + i % 16u;
    var sum = vec3f(0.0);
    for (var k = 0u; k < 11u; k++) { sum += GAUSS[k] * coefficients[start + k]; }
    horizontal[i] = array<f32, 3>(sum.r, sum.g, sum.b);
  }
  workgroupBarrier();
  // Only the supervised rays need the vertical convolution. The next
  // plane's first barrier protects these reads before horizontal is reused.
  var result = vec3f(0.0);
  if (valid) {
    for (var k = 0u; k < 11u; k++) {
      let row = horizontal[(local.y + k) * 16u + local.x];
      result += GAUSS[k] * vec3f(row[0], row[1], row[2]);
    }
  }
  return result;
}

@compute @workgroup_size(256)
fn loss(@builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) grid: vec3u,
        @builtin(local_invocation_index) lane: u32) {
  let dims = vec2u(frame.width, frame.height);
  let origin = tile.xy * 16u;
  let slot = (tile.y * grid.x + tile.x) * BATCH + lane;
  var xy = origin;
  if (lane < BATCH) { xy = unpackPixel(rays[slot].xy); }
  let valid = lane < BATCH && all(xy < dims);
  let local = xy - origin;
  let pixels = frame.width * frame.height;
  let bias = filterPlane(0u, origin, lane, local, valid);
  let rendered = filterPlane(pixels, origin, lane, local, valid);
  let photo = filterPlane(2u * pixels, origin, lane, local, valid);
  if (valid) {
    let i = xy.y * frame.width + xy.x;
    let x = image[i];
    let y = unpack4x8unorm(photographs[i]).rgb;
    let dSsim = bias + rendered * x + photo * y;
    let diff = x - y;
    // SHORT: 0.7 L1 + 0.3 (1 - SSIM) + lambda L2, lambda 6 -> 15.
    // Average RGB here; projection normalizes by the sampled pixel count.
    let lambda = 6.0 + 9.0 * shortRamp(frame.step, frame.steps);
    rays[slot].gradient = (0.7 * sign(diff) - 0.3 * dSsim + 2.0 * lambda * diff) / 3.0;
    atomicAdd(&errorSum, u32(round(dot(abs(diff), vec3f(4096.0 / 3.0)))));
  }
  workgroupBarrier();
  if (lane == 0u) {
    // Progress reports mean RGB absolute error, including empty black tiles.
    atomicAdd(&stats[0], atomicLoad(&errorSum));
    if (slot == 0u) {
      let strata = (dims + vec2u(1u)) / 2u;
      atomicStore(&stats[1], strata.x * strata.y);
      atomicStore(&stats[3], frame.count);
    }
  }
}

// An odd stride spreads different splats' same-channel atomic updates
// across shared-memory banks, including when all 12 channels are active.
const STRIDE = 13u;
var<workgroup> partials: array<atomic<i32>, BATCH * STRIDE>;
var<workgroup> replayRange: vec3u;
var<workgroup> batchHits: array<atomic<u32>, 2>;

fn accumulate(slot: u32, j: u32, value: f32) {
  // Four extra fractional bits locally. At most 64 lanes contribute, and
  // the whitened quadratic derivatives no longer grow with radius squared.
  let fixed = i32(round(clamp(value * 262144.0, -33554430.0, 33554430.0)));
  atomicAdd(&partials[slot * STRIDE + j], fixed);
}

fn takeSum(slot: u32, j: u32) -> i32 {
  let sum = atomicExchange(&partials[slot * STRIDE + j], 0);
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
  let track = frame.step <= DENSIFY_TO;
  let groups = select(3u, 4u, track);
  let word = lane >> 5u;
  let local = lane & 31u;
  var mask = ray.mask;
  var t = ray.t;
  var tail = 0.0;
  loop {
    // Only fetch and publish splats hit by at least one supervised ray.
    // No bit can be set past the end of a partial batch. This barrier also
    // protects the preceding batch's cross-lane reads of cache during publish.
    if (mask.x != 0u) { atomicOr(&batchHits[0], mask.x); }
    if (mask.y != 0u) { atomicOr(&batchHits[1], mask.y); }
    workgroupBarrier();
    let hits = atomicLoad(&batchHits[word]);
    if ((hits & (1u << local)) != 0u) { stageSplat(lane, base + lane, false); }
    workgroupBarrier();
    if (lane < 2u) { atomicStore(&batchHits[lane], 0u); }
    // Replay only accepted hits. Store T directly, not 1 - accumulated
    // opacity: the last accepted hit can leave as little as 1e-6.
    while (any(mask != vec2u(0u))) {
      let upper = mask.y != 0u;
      let j = firstLeadingBit(select(mask.x, mask.y, upper));
      let k = j + select(0u, 32u, upper);
      let bit = 1u << j;
      mask ^= select(vec2u(bit, 0u), vec2u(0u, bit), upper);
      let g = cache[k];
      let w = whiten(g, pixel);
      let density = exp(-0.5 * dot(w, w));
      let raw = g.color.w * density;
      let a = min(MAX_ALPHA, raw);
      t = min(1.0, t / (1.0 - a));
      let blend = t * a;
      // tail is dot(dRgb, color behind this splat). Saturation stops only
      // the coverage derivative, not color, occlusion or blend tracking.
      let difference = dot(ray.gradient, g.color.rgb) - tail;
      tail += a * difference;
      let dAlpha = select(0.0, t * difference, raw <= MAX_ALPHA);
      let dExponent = dAlpha * a;
      let dCenter = dExponent * vec2f(g.lower.x * w.x, dot(g.lower.yz, w));
      let dShape = -dExponent * vec3f(0.5 * w.x*w.x, w.x*w.y, 0.5 * w.y*w.y);
      let dColor = blend * ray.gradient;
      accumulate(k, 0u, dCenter.x);
      accumulate(k, 1u, dCenter.y);
      accumulate(k, 2u, dShape.x);
      accumulate(k, 3u, dShape.y);
      accumulate(k, 4u, dShape.z);
      accumulate(k, 5u, dColor.r);
      accumulate(k, 6u, dColor.g);
      accumulate(k, 7u, dColor.b);
      accumulate(k, 8u, dAlpha * density);
      if (track) {
        accumulate(k, 9u, abs(dCenter.x));
        accumulate(k, 10u, abs(dCenter.y));
        accumulate(k, 11u, blend);
      }
    }
    workgroupBarrier();
    // Four neighboring lanes publish the triples of one Gradient together
    // rather than scattering every channel across unrelated cache lines.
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

type Raster = (encoder: GPUCommandEncoder, count: Population, width: number, height: number) => void;

export async function createRaster(ctx: KernelContext): Promise<Raster> {
  const { device } = ctx;
  const label = '3DGS tile raster and gradients';
  const module = device.createShaderModule({ label, code: RASTER });
  const compile = (entryPoint: string) => device.createComputePipelineAsync({
    label: entryPoint, layout: 'auto', compute: { module, entryPoint },
  });
  const [bins, render, ssim, loss, backward] = await Promise.all([
    createBins(ctx), compile('render'), compile('ssim'), compile('loss'), compile('backward'),
  ]);
  const storage = (label: string, size: number) => ctx.createBuffer({
    label, size, usage: GPUBufferUsage.STORAGE,
  });
  const pixels = ctx.target.size / 4;
  const buffers = [
    ctx.frame, ctx.projected, bins.ranges, bins.pairs, ctx.target, ctx.gradients, ctx.stats, bins.scratch,
    storage('Rendered RGB', pixels * 16),
    storage('Supervised rays', ctx.maxTiles * 64 * 32),
    storage('SSIM derivatives', pixels * 48),
  ];
  function kernel(pipeline: GPUComputePipeline, ...bindings: number[]) {
    const group = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: bindings.map(binding => ({ binding, resource: { buffer: buffers[binding] } })),
    });
    return (pass: GPUComputePassEncoder, x: number, y: number) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(x, y);
    };
  }
  const forward = kernel(render, 0, 1, 2, 3, 7, 8, 9);
  const windows = kernel(ssim, 0, 4, 8, 10);
  const supervise = kernel(loss, 0, 4, 6, 8, 9, 10);
  const reverse = kernel(backward, 0, 1, 2, 3, 5, 7, 9);
  return (encoder, count, width, height) => {
    bins.bin(encoder, count, width, height);
    const pass = encoder.beginComputePass({ label });
    const columns = Math.ceil(width / 16);
    const tiles = Math.ceil(height / 16);
    const blocks = Math.ceil(height / 8);
    forward(pass, columns, tiles);
    windows(pass, columns, blocks);
    supervise(pass, columns, tiles);
    reverse(pass, columns, tiles);
    pass.end();
  };
}
