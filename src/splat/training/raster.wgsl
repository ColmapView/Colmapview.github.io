const BATCH = 64u;
const MIN_ALPHA = 1.0 / 255.0;
const MAX_ALPHA = 0.99;
const STOP_T = 1e-4;

struct Ray {
  mask: vec2u,          // union of accepted bits across all 4 pixels in final batch
  base: u32,            // final batch start index
  xy: u32,              // cell.x | (cell.y << 16u) (top-left of 2x2 cell)
  lastHitPlus1: vec4u,  // per-pixel (base + k + 1u) of last accepted splat (0u if none/invalid)
  g0_t0: vec4f,         // xyz = grad pixel (x,y),     w = final T pixel (x,y)
  g1_t1: vec4f,         // xyz = grad pixel (x+1,y),   w = final T pixel (x+1,y)
  g2_t2: vec4f,         // xyz = grad pixel (x,y+1),   w = final T pixel (x,y+1)
  g3_t3: vec4f,         // xyz = grad pixel (x+1,y+1), w = final T pixel (x+1,y+1)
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
@group(0) @binding(10) var<storage, read> tileOrder: array<u32>;
@group(0) @binding(12) var<storage, read> viewExposures: array<vec4f>;
@group(0) @binding(13) var<storage, read_write> exposureGrad: array<atomic<i32>>;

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
    // Keep L unscaled so q = dot(w, w) matches bins.wgsl and backward() bit-for-bit.
    qLimit = 2.0 * log(255.0 * p.color.w) + 0.0002;
  }
  cache[lane] = TileSplat(p.center.xy, halfLimit, qLimit, lower, id, p.color);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

// Planar f32 storage (3 planes for image) preserves full f32 precision for
// finite-difference tests while coalescing per-channel writes.
fn loadRgb(index: u32, pixels: u32) -> vec3f {
  return vec3f(image[index], image[pixels + index], image[2u * pixels + index]);
}

fn storeRgb(index: u32, pixels: u32, rgb: vec3f) {
  image[index] = rgb.r;
  image[pixels + index] = rgb.g;
  image[2u * pixels + index] = rgb.b;
}

@compute @workgroup_size(8, 8)
fn render(@builtin(workgroup_id) tile: vec3u,
          @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) lane: u32) {
  let dims = vec2u(frame.width, frame.height);
  let tileCols = (dims.x + 15u) / 16u;
  let totalTiles = tileCols * ((dims.y + 15u) / 16u);
  let index = tileOrder[tile.x];
  let validTile = index < totalTiles;
  if (lane == 0u) {
    if (validTile) {
      tileRange = ranges[index];
    } else {
      tileRange = vec2u(0u);
    }
  }
  let span = workgroupUniformLoad(&tileRange);
  if (!validTile) { return; }

  // Each lane composites one 2x2 cell in canonical order: (0,0), (1,0), (0,1), (1,1).
  // All four pixels are supervised every step (100% full-resolution supervision).
  let pixels = dims.x * dims.y;
  let tileXY = vec2u(index % tileCols, index / tileCols);
  let origin = tileXY * 16u;
  let cell = origin + lid.xy * 2u;
  let validCell = all(cell < dims);
  // Even edge cells stay within 3.5 pixels of this half's midpoint.
  let halfY = f32(origin.y + (lid.y / 4u) * 8u + 4u);
  let xy = vec4u(cell, cell + vec2u(1u));
  let pixel = vec2f(cell) + vec2f(0.5);
  let valid = (xy.xzxz < vec4u(dims.x)) & (xy.yyww < vec4u(dims.y));
  let cellTotal = ((min(vec2u(16u), dims - origin) + vec2u(1u)) / 2u);
  let maxStopped = cellTotal.x * cellTotal.y;
  var rgb0 = vec3f(0.0);
  var rgb1 = vec3f(0.0);
  var rgb2 = vec3f(0.0);
  var rgb3 = vec3f(0.0);
  var t = select(vec4f(0.0), vec4f(1.0), valid);
  var lastHitPlus1 = vec4u(0u);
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
        let u1 = u0 + g.lower.x;
        let u2 = u0 + g.lower.y;
        let u3 = u1 + g.lower.y;
        let vz1 = vz0 + g.lower.z;
        let vz0_2 = vz0 * vz0;
        let vz1_2 = vz1 * vz1;
        let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
        let eligible = (q <= vec4f(g.qLimit)) & (t >= vec4f(STOP_T));
        if (!any(eligible)) { continue; }
        let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-0.7213475204444817 * q));
        // Freeze each ray at its own stopping hit, including its residual T.
        let accepted = eligible & (alpha >= vec4f(MIN_ALPHA));
        let a = select(vec4f(0.0), alpha, accepted);
        let blend = t * a;
        rgb0 += blend.x * g.color.rgb;
        rgb1 += blend.y * g.color.rgb;
        rgb2 += blend.z * g.color.rgb;
        rgb3 += blend.w * g.color.rgb;
        t *= vec4f(1.0) - a;
        if (any(accepted)) {
          lastHitPlus1 = select(lastHitPlus1, vec4u(base + k + 1u), accepted);
          mask.x |= 1u << k;
        }
        if (all(t < vec4f(STOP_T))) { break; }
      }
      if (any(t >= vec4f(STOP_T))) {
        for (var k = 32u; k < size; k++) {
          let g = cache[k];
          if (abs(g.center.y - halfY) > g.halfLimit) { continue; }
          let d = pixel - g.center;
          let u0 = dot(g.lower.xy, d);
          let vz0 = g.lower.z * d.y;
          let u1 = u0 + g.lower.x;
          let u2 = u0 + g.lower.y;
          let u3 = u1 + g.lower.y;
          let vz1 = vz0 + g.lower.z;
          let vz0_2 = vz0 * vz0;
          let vz1_2 = vz1 * vz1;
          let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
          let eligible = (q <= vec4f(g.qLimit)) & (t >= vec4f(STOP_T));
          if (!any(eligible)) { continue; }
          let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-0.7213475204444817 * q));
          let accepted = eligible & (alpha >= vec4f(MIN_ALPHA));
          let a = select(vec4f(0.0), alpha, accepted);
          let blend = t * a;
          rgb0 += blend.x * g.color.rgb;
          rgb1 += blend.y * g.color.rgb;
          rgb2 += blend.z * g.color.rgb;
          rgb3 += blend.w * g.color.rgb;
          t *= vec4f(1.0) - a;
          if (any(accepted)) {
            lastHitPlus1 = select(lastHitPlus1, vec4u(base + k + 1u), accepted);
            mask.y |= 1u << (k - 32u);
          }
          if (all(t < vec4f(STOP_T))) { break; }
        }
      }
      if (validCell && all(t < vec4f(STOP_T))) {
        if (atomicAdd(&stopped, 1u) + 1u == maxStopped) { tileDone = 1u; }
      }
    }
    if (base + size == span.y) { break; }
    if (workgroupUniformLoad(&tileDone) != 0u) { break; }
    masks[base + lane] = mask;
    base += BATCH;
  }
  let bg = frame.bgColor.rgb;
  rgb0 += t.x * bg;
  rgb1 += t.y * bg;
  rgb2 += t.z * bg;
  rgb3 += t.w * bg;
  let indices = xy.yyww * dims.x + xy.xzxz;
  if (valid.x) { storeRgb(indices.x, pixels, rgb0); }
  if (valid.y) { storeRgb(indices.y, pixels, rgb1); }
  if (valid.z) { storeRgb(indices.z, pixels, rgb2); }
  if (valid.w) { storeRgb(indices.w, pixels, rgb3); }
  if (span.x != span.y) {
    let slot = index * BATCH + lane;
    rays[slot].mask = mask;
    rays[slot].base = base;
    rays[slot].xy = cell.x | (cell.y << 16u);
    rays[slot].lastHitPlus1 = lastHitPlus1;
    rays[slot].g0_t0.w = t.x;
    rays[slot].g1_t1.w = t.y;
    rays[slot].g2_t2.w = t.z;
    rays[slot].g3_t3.w = t.w;
  }
}

// Fused single-pass 7x7 separable SSIM (sigma = 1.0, radius = 3) + L1 + gentle L2.
// Operates on 16x8 half-tiles (@workgroup_size(128)), dispatched (tileCols, tileRows * 2, 1).
// Eliminates the global SSIM maps buffer (48 B/px) entirely!
// Weights sum to 1.00000000: GW0 + 2 * (GW1 + GW2 + GW3).
const GW0 = 0.39905028;
const GW1 = 0.24203623;
const GW2 = 0.05400558;
const GW3 = 0.00443305;

const LOSS_IN_W = 28u;
const LOSS_IN_H = 20u;
const LOSS_IN = LOSS_IN_W * LOSS_IN_H;         // 560 px: [-6..21] x [-6..13]
const LOSS_HM_W = 22u;
const LOSS_HM_H = 20u;
const LOSS_HM = LOSS_HM_W * LOSS_HM_H;         // 440 vec4f: [-3..18] x [-6..13]
const LOSS_BRP_W = 22u;
const LOSS_BRP_H = 14u;
const LOSS_BRP = LOSS_BRP_W * LOSS_BRP_H;      // 308 triples: [-3..18] x [-3..10]
const LOSS_HBRP_W = 16u;
const LOSS_HBRP_H = 14u;
const LOSS_HBRP = LOSS_HBRP_W * LOSS_HBRP_H;   // 224 vec4f: [0..15] x [-3..10]

// Total workgroup memory: 560*4 + 440*16 + 924*4 = 2,240 + 7,040 + 3,696 = 12,976 B (< 16 KiB).
var<workgroup> slPhoto: array<u32, LOSS_IN>;
var<workgroup> slWorkA: array<vec4f, LOSS_HM>;     // horizM[0..439], then horizBRP[0..223]
var<workgroup> slWorkB: array<f32, 3u * LOSS_BRP>; // tileX[0..559], then coeffB/R/P, then reduction

fn products(x: f32, y: f32) -> vec4f {
  return vec4f(x, y, x * x + y * y, x * y);
}

fn unpackChannel(packed: u32, shift: u32) -> f32 {
  return f32((packed >> shift) & 255u) * (1.0 / 255.0);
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

@compute @workgroup_size(128)
fn loss(@builtin(workgroup_id) block: vec3u, @builtin(local_invocation_index) lane: u32) {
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
    // Stage packed RGBA photographs once across all three channels (stride 128 = 4*28 + 16).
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
      // 1) Horizontal 7-tap moment pass: 28x20 -> 22x20 (440 vec4f in slWorkA).
      // Stride 128 = 5 * 22 + 18 eliminates per-iteration / 22u integer divisions.
      let initHmY = lane / LOSS_HM_W;
      let initHmX = lane - initHmY * LOSS_HM_W;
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
      // 2) Vertical 7-tap moment pass + ssimCoefficients: 22x20 -> 22x14 (308 triples in slWorkB).
      // Zero-pad (b, r, p) outside [0, dims) to match exact image-border SSIM derivatives.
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
      // 3) Horizontal 7-tap filter on (b, r, p): 22x14 -> 16x14 (224 vec4f in slWorkA).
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
      // 4) Vertical 7-tap filter directly for the 32 supervised rays.
      if (valid) {
        let center = (local.y + 3u) * LOSS_HBRP_W + local.x;
        let brp = (GW0 * slWorkA[center]
          + GW1 * (slWorkA[center - LOSS_HBRP_W] + slWorkA[center + LOSS_HBRP_W])
          + GW2 * (slWorkA[center - 2u * LOSS_HBRP_W] + slWorkA[center + 2u * LOSS_HBRP_W])
          + GW3 * (slWorkA[center - 3u * LOSS_HBRP_W] + slWorkA[center + 3u * LOSS_HBRP_W])).xyz;
        dSsim[channel] = brp.x + brp.y * x[channel] + brp.z * y[channel];
      }
      // Unconditional barrier prevents DXC/D3D12 from miscompiling shared-memory sync across channels.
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
    // Stationary Charbonnier L1 + D-SSIM + constant L2 (0.5; no late-stage surge).
    // Average RGB here; projection normalizes by the full pixel count.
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
        rays[cellSlot].g0_t0.x = gradOut.x;
        rays[cellSlot].g0_t0.y = gradOut.y;
        rays[cellSlot].g0_t0.z = gradOut.z;
      }
      case 1u: {
        rays[cellSlot].g1_t1.x = gradOut.x;
        rays[cellSlot].g1_t1.y = gradOut.y;
        rays[cellSlot].g1_t1.z = gradOut.z;
      }
      case 2u: {
        rays[cellSlot].g2_t2.x = gradOut.x;
        rays[cellSlot].g2_t2.y = gradOut.y;
        rays[cellSlot].g2_t2.z = gradOut.z;
      }
      default: {
        rays[cellSlot].g3_t3.x = gradOut.x;
        rays[cellSlot].g3_t3.y = gradOut.y;
        rays[cellSlot].g3_t3.z = gradOut.z;
      }
    }
    err = u32(round(dot(abs(diff), vec3f(1024.0 / 3.0))));
    cnt = 1u;
  } else if (tileValid) {
    switch sub {
      case 0u: {
        rays[cellSlot].g0_t0.x = 0.0;
        rays[cellSlot].g0_t0.y = 0.0;
        rays[cellSlot].g0_t0.z = 0.0;
      }
      case 1u: {
        rays[cellSlot].g1_t1.x = 0.0;
        rays[cellSlot].g1_t1.y = 0.0;
        rays[cellSlot].g1_t1.z = 0.0;
      }
      case 2u: {
        rays[cellSlot].g2_t2.x = 0.0;
        rays[cellSlot].g2_t2.y = 0.0;
        rays[cellSlot].g2_t2.z = 0.0;
      }
      default: {
        rays[cellSlot].g3_t3.x = 0.0;
        rays[cellSlot].g3_t3.y = 0.0;
        rays[cellSlot].g3_t3.z = 0.0;
      }
    }
  }
  // Reuse slWorkB[0..255] for 128-lane tree reduction (zero extra shared memory).
  slWorkB[lane] = bitcast<f32>(err);
  slWorkB[128u + lane] = bitcast<f32>(cnt);
  workgroupBarrier();
  for (var s = 64u; s > 0u; s >>= 1u) {
    if (lane < s) {
      slWorkB[lane] = bitcast<f32>(bitcast<u32>(slWorkB[lane]) + bitcast<u32>(slWorkB[lane + s]));
      slWorkB[128u + lane] = bitcast<f32>(bitcast<u32>(slWorkB[128u + lane]) + bitcast<u32>(slWorkB[128u + lane + s]));
    }
    workgroupBarrier();
  }
  if (lane == 0u) {
    let totalErr = bitcast<u32>(slWorkB[0]);
    let totalCnt = bitcast<u32>(slWorkB[128u]);
    if (totalErr != 0u) { atomicAdd(&stats[0], totalErr); }
    if (totalCnt != 0u) { atomicAdd(&stats[1], totalCnt); }
    if (all(block.xy == vec2u(0u))) {
      atomicStore(&stats[3], frame.count);
    }
  }
  if (useExposure) {
    // Ensure lane 0 finished reading slWorkB[0]/slWorkB[128] for stats before reusing slWorkB.
    workgroupBarrier();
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

// 2-bank warp-split odd-stride accumulator (2*64*13*4 = 6,656 B; total < 10 KiB).
const STRIDE = 13u;
const BANK_STRIDE = BATCH * STRIDE;
var<workgroup> partials: array<atomic<i32>, 2u * BANK_STRIDE>;
var<workgroup> replayRange: vec3u;
var<workgroup> batchHits: array<atomic<u32>, 2>;
var<workgroup> batchHitUnion: vec2u;

fn toFixedCell(value: f32) -> i32 {
  return select(0, i32(round(clamp(value * 65536.0, -8388606.0, 8388606.0))), value == value);
}

fn accumulate(bank: u32, slot: u32, j: u32, value: f32) {
  let fixed = toFixedCell(value);
  if (fixed != 0) {
    atomicAdd(&partials[bank + slot * STRIDE + j], fixed);
  }
}

fn takeSum(slot: u32, j: u32) -> i32 {
  let idx = slot * STRIDE + j;
  let sum = atomicExchange(&partials[idx], 0)
    + atomicExchange(&partials[BANK_STRIDE + idx], 0);
  return i32(round(f32(sum) * 0.25));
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
fn backward(@builtin(workgroup_id) tile: vec3u,
            @builtin(local_invocation_index) lane: u32) {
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
  let track = frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  let groups = select(3u, 4u, track);
  let word = lane >> 5u;
  let bank = word * BANK_STRIDE;
  let local = lane & 31u;
  let rot = lane & 3u;
  var mask = ray.mask;
  var t = vec4f(ray.g0_t0.w, ray.g1_t1.w, ray.g2_t2.w, ray.g3_t3.w);
  let bg = frame.bgColor.rgb;
  var tail = vec4f(dot(rg0, bg), dot(rg1, bg), dot(rg2, bg), dot(rg3, bg));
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
      let sIdx = base + k;
      let activePx = vec4u(sIdx) < lastHitPlus1;
      if (!any(activePx)) { continue; }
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
      if (!any(hitPx)) { continue; }
      var dCenter = vec2f(0.0);
      var dShape = vec3f(0.0);
      var dColor = vec3f(0.0);
      var dPeak = 0.0;
      var dAbs = vec2f(0.0);
      var dBlend = 0.0;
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
      let hasShape = any(dCenter != vec2f(0.0)) || any(dShape != vec3f(0.0)) || dPeak != 0.0;
      // Rotate channel group accumulation order by (lane & 3u) to cut bank conflicts.
      for (var c = 0u; c < groups; c++) {
        let grpSum = c + rot;
        let grp = select(grpSum, grpSum - groups, grpSum >= groups);
        switch grp {
          case 0u: {
            if (hasShape) {
              accumulate(bank, k, 0u, dCenter.x);
              accumulate(bank, k, 1u, dCenter.y);
              accumulate(bank, k, 2u, dShape.x);
            }
          }
          case 1u: {
            if (hasShape) {
              accumulate(bank, k, 3u, dShape.y);
              accumulate(bank, k, 4u, dShape.z);
            }
            accumulate(bank, k, 5u, dColor.r);
          }
          case 2u: {
            accumulate(bank, k, 6u, dColor.g);
            accumulate(bank, k, 7u, dColor.b);
            if (hasShape) {
              accumulate(bank, k, 8u, dPeak);
            }
          }
          default: {
            if (hasShape) {
              accumulate(bank, k, 9u, dAbs.x);
              accumulate(bank, k, 10u, dAbs.y);
            }
            accumulate(bank, k, 11u, dBlend);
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
