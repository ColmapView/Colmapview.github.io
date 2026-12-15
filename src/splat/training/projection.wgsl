// Each u32 stores the high halves of two floats: first moment in bits
// 31..16, second in 15..0. Arithmetic, parameters and gradients stay f32.
struct Moments {
  position: vec4u,
  scale: vec4u,
  rotation: vec4u,
  color: vec4u,
}

struct BandMoments {
  sh1: vec4u,
  sh2: vec4u,
  sh3: vec4u,
  sh4: vec4u,
  sh5: vec4u,
  sh6: vec4u,
  sh7: vec4u,
  sh8: vec4u,
}

struct History {
  absGradient: f32,
  views: u32,
  blend: f32,
  updates: u32, // last materialized global Adam step; zero for fresh moments
  total: u32,
  high: u32,
  low: u32,
  pad: u32,
  eta: vec3f,
  reserved: f32,
}

// Same 16 words as raster's atomic Gradient. Only raster needs atomics;
// projection and Adam can clear and load the record in aligned vectors.
struct PackedGradient {
  centerConic: vec4i, // center.xy, conic.xy
  conicRgb: vec4i,    // conic.z, rgb
  peakStats: vec4i,   // peak, abs(center.xy), blend
  carries: vec4i,     // one signed carry triple per three low words
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read_write> gaussians: array<Gaussian>;
@group(0) @binding(2) var<storage, read_write> projected: array<Projected>;
@group(0) @binding(3) var<storage, read_write> derivatives: array<PackedGradient>;
@group(0) @binding(4) var<storage, read_write> moments: array<Moments>;
@group(0) @binding(5) var<storage, read_write> history: array<History>;
@group(0) @binding(13) var<storage, read_write> bands: array<Bands>;
@group(0) @binding(14) var<storage, read_write> bandMoments: array<BandMoments>;

const SH_C0 = 0.2820947918;
const SH_C1 = 0.4886025119;
const SH_XY = 1.0925484306;
const SH_ZZ = 0.3153915653;
const SH1_START = 500u;
const SH2_START = 1000u;
const MIN_SCALE = 1e-6;
const MAX_SCALE = 16.0;
const PIXEL_VARIANCE = 0.3;
const INV_FIXED = 1.0 / 16384.0;

fn gradientScale() -> f32 {
  let samples = (vec2u(frame.width, frame.height) + vec2u(1u)) / 2u;
  return INV_FIXED / f32(samples.x * samples.y);
}

// Bias all three base-1024 digits together before separating them: a
// negative carry can borrow from its neighbor in the stored sum.
fn unpackTriple(low: vec3i, high: i32) -> vec3f {
  let biased = high + 512 * (1 + 1024 + 1024 * 1024);
  let carry = ((vec3i(biased) >> vec3u(0u, 10u, 20u)) & vec3i(1023)) - vec3i(512);
  return vec3f(low) + vec3f(carry) * 4294967296.0;
}

// AbsGS sums unsigned x and y derivatives separately, then takes the
// norm in normalized screen coordinates, not in pixels.
fn screenNorm(sums: vec2f) -> f32 {
  let screen = vec2f(f32(frame.width), f32(frame.height));
  return length(sums * screen) * (0.5 * gradientScale());
}

fn absScreenGradient(i: u32) -> f32 {
  let stats = unpackTriple(derivatives[i].peakStats.yzw, derivatives[i].carries.w);
  return screenNorm(stats.xy);
}

fn opacity(logit: f32) -> f32 {
  return 1.0 / (1.0 + exp(-logit));
}

// The columns are the three principal axes in world space. q is unit wxyz.
fn axes(q: vec4f) -> mat3x3f {
  let xx = 2.0 * q.y * q.yzw;
  let yy = 2.0 * q.z * q.zw;
  let zz = 2.0 * q.w * q.w;
  let w = 2.0 * q.x * q.yzw;
  return mat3x3f(
    vec3f(1.0 - yy.x - zz, xx.y + w.z, xx.z - w.y),
    vec3f(xx.y - w.z, 1.0 - xx.x - zz, yy.y + w.x),
    vec3f(xx.z + w.y, yy.y - w.x, 1.0 - xx.x - yy.x),
  );
}

fn cameraToPoint(point: vec3f) -> vec3f {
  // COLMAP's camera origin in world coordinates is -R^T t.
  return point + (frame.row0.xyz * frame.row0.w + frame.row1.xyz * frame.row1.w
    + frame.row2.xyz * frame.row2.w);
}

struct Appearance {
  rgb: vec3f,
  invDistance: f32,
  direction: vec3f,
  band1: vec3f,
  band2: vec4f,
  last: f32,
}

// Real SH in viewer order. Only the DC term is stored as RGB rather
// than as a coefficient. Leave inactive bands entirely out of the pass.
fn appearance(i: u32) -> Appearance {
  var a: Appearance;
  a.rgb = gaussians[i].color.xyz;
  if (frame.step < SH1_START) { return a; }

  let ray = cameraToPoint(gaussians[i].position.xyz);
  a.invDistance = inverseSqrt(dot(ray, ray));
  let n = ray * a.invDistance;
  a.direction = n;
  let b = SH_C1 * vec3f(-n.y, n.z, -n.x);
  a.band1 = b;
  a.rgb += b.x * bands[i].sh1.xyz + b.y * bands[i].sh2.xyz + b.z * bands[i].sh3.xyz;
  if (frame.step < SH2_START) { return a; }

  let c = vec4f(SH_XY * n.x * n.y, -SH_XY * n.y * n.z,
                SH_ZZ * (3.0 * n.z * n.z - 1.0), -SH_XY * n.x * n.z);
  a.band2 = c;
  a.last = (0.5 * SH_XY) * (n.x * n.x - n.y * n.y);
  a.rgb += c.x * bands[i].sh4.xyz + c.y * bands[i].sh5.xyz
    + c.z * bands[i].sh6.xyz + c.w * bands[i].sh7.xyz + a.last * bands[i].sh8.xyz;
  return a;
}

// The same coefficients also move the mean through the normalized ray.
fn viewGradient(i: u32, a: Appearance, dc: vec3f) -> vec3f {
  let n = a.direction;
  var dn = SH_C1 * vec3f(-dot(dc, bands[i].sh3.xyz),
                         -dot(dc, bands[i].sh1.xyz), dot(dc, bands[i].sh2.xyz));
  if (frame.step >= SH2_START) {
    let xy = dot(dc, bands[i].sh4.xyz);
    let yz = dot(dc, bands[i].sh5.xyz);
    let zz = dot(dc, bands[i].sh6.xyz);
    let xz = dot(dc, bands[i].sh7.xyz);
    let diff = dot(dc, bands[i].sh8.xyz);
    dn += vec3f(SH_XY * (xy * n.y - xz * n.z + diff * n.x),
                SH_XY * (xy * n.x - yz * n.z - diff * n.y),
                6.0 * SH_ZZ * zz * n.z - SH_XY * (yz * n.y + xz * n.x));
  }
  return (dn - n * dot(n, dn)) * a.invDistance;
}

struct Jacobian {
  u: vec3f,
  v: vec3f,
}

fn jacobian(ray: vec2f, invZ: f32) -> Jacobian {
  let f = frame.intrinsics.xy * invZ;
  return Jacobian(f.x * (frame.row0.xyz - ray.x * frame.row2.xyz),
                  f.y * (frame.row1.xyz - ray.y * frame.row2.xyz));
}

struct Footprint {
  sigma: vec3f,
  ratio: vec3f,
  u: vec3f,
  v: vec3f,
  area: vec3f,
  det: f32,
  covariance: vec3f,
  blurredDet: f32,
}

// scale.w is the fixed world-space Mip filter for this optimization window.
// U = J R diag(sigma) has just two rows. det(U U^T) = |u × v|² avoids
// subtracting nearly equal products for large, thin ellipses.
fn footprint(j: Jacobian, r: mat3x3f, scale: vec4f) -> Footprint {
  let s = exp(scale.xyz);
  let sigma = sqrt(s * s + vec3f(scale.w * scale.w));
  let u = (j.u * r) * sigma;
  let v = (j.v * r) * sigma;
  let area = cross(u, v);
  let det = dot(area, area);
  let raw = vec3f(dot(u, u), dot(u, v), dot(v, v));
  let cov = raw + vec3f(PIXEL_VARIANCE, 0.0, PIXEL_VARIANCE);
  let blurredDet = det + PIXEL_VARIANCE * (raw.x + raw.z + PIXEL_VARIANCE);
  return Footprint(sigma, s / sigma, u, v, area, det, cov, blurredDet);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn projectGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let p = gaussians[i].position;
  let point = vec4f(p.xyz, 1.0);
  let z = dot(frame.row2, point);
  // Match the viewer's near plane and 1.2 NDC cull margin.
  if (z < 0.1) {
    projected[i].center.z = 0.0;
    return;
  }
  let invZ = 1.0 / z;
  let ray = vec2f(dot(frame.row0, point), dot(frame.row1, point)) * invZ;
  let center = frame.intrinsics.xy * ray + frame.intrinsics.zw;
  let size = vec2f(f32(frame.width), f32(frame.height));
  if (any(abs(center - 0.5 * size) > 0.6 * size) || p.w < -5.5373343) {
    projected[i].center.z = 0.0;
    return;
  }

  let j = jacobian(ray, invZ);
  let r = axes(normalize(gaussians[i].rotation));
  let shape = footprint(j, r, gaussians[i].scale);
  let cov = shape.covariance;
  // Preserve integrated mass under both filters. Export bakes the world
  // filter into scale and opacity; the viewer applies the pixel filter.
  let mass = shape.ratio.x * shape.ratio.y * shape.ratio.z;
  let alpha = opacity(p.w) * mass * sqrt(shape.det / shape.blurredDet);
  if (!(alpha > 1.0 / 255.0)) {
    projected[i].center.z = 0.0;
    return;
  }
  // Exact coordinate extrema of the alpha >= 1/255 ellipse, with a small
  // outward rounding margin for covariance inversion in single precision.
  let radius = sqrt((2.0 * log(255.0 * alpha)) * cov.xz) + vec2f(0.01);
  if (any(center + radius < vec2f(0.5)) || any(center - radius > size - vec2f(0.5))) {
    projected[i].center.z = 0.0;
    return;
  }
  // Only accepted splats can reach raster. Clear even fresh children here:
  // the last growth pass may have used these same bytes for vacancies.
  derivatives[i] = PackedGradient();
  let conic = vec3f(cov.z, -cov.y, cov.x) / shape.blurredDet;
  let rgb = clamp(appearance(i).rgb, vec3f(0.0), vec3f(1.0));
  projected[i] = Projected(vec4f(center, z, radius.x), vec4f(conic, radius.y), vec4f(rgb, alpha));
}

struct GeometryGradient {
  position: vec3f,
  scale: vec3f,
  rotation: vec4f,
}

fn geometryGradient(g: Gaussian, p: Projected, dCenter: vec2f, dConic: vec3f,
                    dLogPeak: f32) -> GeometryGradient {
  let invZ = 1.0 / p.center.z;
  let point = vec4f(g.position.xyz, 1.0);
  let ray = vec2f(dot(frame.row0, point), dot(frame.row1, point)) * invZ;
  let j = jacobian(ray, invZ);
  let invNorm = inverseSqrt(dot(g.rotation, g.rotation));
  let q = g.rotation * invNorm;
  let r = axes(q);
  let shape = footprint(j, r, g.scale);

  // Raster accumulates conic seeds in whitened coordinates, w = L^T d
  // for Q = L L^T. Thus the inverse-covariance adjoint gives -L H L^T
  // on covariance. Apply -2 L H L^T U; H.xy is half the packed xy seed.
  let l = cholesky(p.conic.xyz);
  let x = l.x * shape.u + l.y * shape.v;
  let y = l.z * shape.v;
  let dx = -2.0 * dConic.x * x - dConic.y * y;
  let dy = -dConic.y * x - 2.0 * dConic.z * y;
  var du = l.x * dx;
  var dv = l.y * dx + l.z * dy;

  // d log(sqrt(det / blurredDet)) through the two rows. The cutoff on
  // compensated peak opacity guarantees det > 0 for any raster seed.
  let weight = dLogPeak * PIXEL_VARIANCE / shape.blurredDet;
  let coeff = (shape.covariance.x + shape.covariance.z - PIXEL_VARIANCE) / shape.det;
  du += weight * (coeff * cross(shape.v, shape.area) - shape.u);
  dv += weight * (coeff * cross(shape.area, shape.u) - shape.v);

  let dLogSigma = du * shape.u + dv * shape.v;
  // d log(sigma)/d log(s) = (s/sigma)². The other term differentiates
  // the 3D peak correction prod(s/sigma); the filter itself is fixed.
  let mip = vec3f(g.scale.w) / shape.sigma;
  let dLogScale = shape.ratio * shape.ratio * dLogSigma + mip * mip * dLogPeak;
  let dJu = r * (shape.sigma * du);
  let dJv = r * (shape.sigma * dv);

  // Each perspective row has Hessian -(J_i^T R_z + R_z^T J_i) / z.
  // Sum dJ_i·J_i = sum dLogSigma, before differentiating the 3D filter.
  let rz = frame.row2.xyz;
  let dPosition = j.u * (dCenter.x - dot(dJu, rz) * invZ)
    + j.v * (dCenter.y - dot(dJv, rz) * invZ) - rz * (dot(dLogSigma, vec3f(1.0)) * invZ);

  // For a world-space infinitesimal rotation ω, δR = [ω]x R. Convert its
  // torque to the tangent of the normalized scalar-first quaternion.
  let torque = cross(dJu, j.u) + cross(dJv, j.v);
  let dRotation = (2.0 * invNorm) * vec4f(-dot(torque, q.yzw), q.x * torque + cross(torque, q.yzw));
  return GeometryGradient(dPosition, dLogScale, dRotation);
}

struct AdamStep {
  value: vec4f,
  packed: vec4u,
}

// BF16 keeps f32's exponent range for both moments. Round stochastically:
// nearest rounding alone would lose the 0.001 decay of the second moment.
fn packMoments(m: vec4f, v: vec4f, seed: u32) -> vec4u {
  var bits = vec4u(seed) + vec4u(0u, 1u, 2u, 3u);
  bits = (bits ^ (bits >> vec4u(16u))) * 0x9e3779b9u;
  bits = (bits ^ (bits >> vec4u(16u))) * 0x85ebca6bu;
  bits ^= bits >> vec4u(16u);
  let first = bitcast<vec4u>(m) + (bits & vec4u(0xffffu));
  let second = bitcast<vec4u>(v) + (bits >> vec4u(16u));
  return (first & vec4u(0xffff0000u)) | (second >> vec4u(16u));
}

struct AdamRates {
  position: f32,
  scale: f32,
  rotation: f32,
  opacity: f32,
  color: f32,
  rest: f32,
  epsilon: f32,
  bounds: vec2f,
}

// Exponential decay uses zero-based progress. Bias correction and the
// cosine ramp use the global one-based clock, never a splat's hit count.
fn adamRates(t: f32, weight: f32) -> AdamRates {
  let progress = (t - 1.0) / f32(frame.steps);
  let ramp = shortRamp(u32(round(t)), frame.steps);
  let root = sqrt(1.0 - pow(0.999, t));
  let bias = weight * root / (1.0 - pow(0.9, t));
  let shape = bias * pow(0.08, ramp);
  let color = bias * pow(0.3, progress) * pow(0.6, ramp);
  return AdamRates(
    0.00032 * frame.extent * pow(0.01, progress) * shape,
    0.01 * shape,
    0.006 * pow(1.0 / 6.0, progress) * shape,
    0.035 * color,
    SH_C0 * 0.0025 * color,
    0.00075 * color,
    1e-8 * root,
    log(frame.extent * vec2f(MIN_SCALE, MAX_SCALE)),
  );
}

var<workgroup> groupRates: AdamRates;

struct Coast {
  decayM: f32,
  decayV: f32,
  floorFactor: f32,
  rates: AdamRates,
}

// During a gap, m_j / sqrt(v_j) falls as q^j. Sum that series for
// j = 1..n, sampling the varying schedule and epsilon at its weighted
// mean step. The current gradient is separate, with its own exact rates.
fn missedSteps(previous: u32) -> Coast {
  if (previous == 0u || previous + 1u == frame.step) { return Coast(); }
  let n = f32(frame.step - previous - 1u);
  let decayM = pow(0.9, n);
  let decayV = pow(0.999, n);
  const q = 0.9 / sqrt(0.999);
  let power = decayM * inverseSqrt(decayV);
  let weight = (q / (1.0 - q)) * (1.0 - power);
  let mean = 1.0 / (1.0 - q) - n * power / (1.0 - power);
  var rates = adamRates(f32(previous) + mean, weight);
  // Factoring sqrt(0.999^j) out of the denominator also rescales
  // epsilon and the SH variance floor (applied before each decay).
  let invRoot = pow(0.999, -0.5 * mean);
  rates.epsilon *= invRoot;
  return Coast(decayM, decayV, 0.999 * invRoot * invRoot, rates);
}

struct AdamState {
  value: vec4f,
  m: vec4f,
  v: vec4f,
}

fn coast(value: vec4f, packed: vec4u, missed: Coast, rate: vec4f, vFloor: f32) -> AdamState {
  var x = value;
  var m = bitcast<vec4f>(packed & vec4u(0xffff0000u));
  var v = bitcast<vec4f>(packed << vec4u(16u));
  if (missed.decayM != 0.0) {
    let variance = max(v, vec4f(vFloor * missed.floorFactor));
    x -= rate * m / (sqrt(variance) + vec4f(missed.rates.epsilon));
    m *= missed.decayM;
    v *= missed.decayV;
  }
  return AdamState(x, m, max(v, vec4f(vFloor)));
}

fn adam(state: AdamState, grad: vec4f, rate: vec4f, seed: u32, epsilon: f32) -> AdamStep {
  let m = 0.9 * state.m + 0.1 * grad;
  let v = 0.999 * state.v + 0.001 * grad * grad;
  let delta = rate * m / (sqrt(v) + vec4f(epsilon));
  return AdamStep(state.value - delta, packMoments(m, v, seed));
}

fn adamBand(value: vec4f, grad: vec4f, packed: vec4u, rates: AdamRates, missed: Coast,
            seed: u32, vFloor: f32) -> AdamStep {
  let state = coast(value, packed, missed, vec4f(missed.rates.rest), vFloor);
  return adam(state, grad, vec4f(rates.rest), seed, rates.epsilon);
}

fn updateBands(i: u32, a: Appearance, dc: vec4f, rates: AdamRates, missed: Coast, seed: u32) {
  // Apply the SH second-moment floor on load, so never-hit splats need
  // no initialization or writes while a newly active band remains zero.
  let v1 = select(0.0, 1e-15, frame.step > SH1_START);
  let b = a.band1;
  let sh1 = adamBand(bands[i].sh1, b.x * dc, bandMoments[i].sh1, rates, missed, seed + 16u, v1);
  let sh2 = adamBand(bands[i].sh2, b.y * dc, bandMoments[i].sh2, rates, missed, seed + 20u, v1);
  let sh3 = adamBand(bands[i].sh3, b.z * dc, bandMoments[i].sh3, rates, missed, seed + 24u, v1);
  bands[i].sh1 = sh1.value;
  bands[i].sh2 = sh2.value;
  bands[i].sh3 = sh3.value;
  bandMoments[i].sh1 = sh1.packed;
  bandMoments[i].sh2 = sh2.packed;
  bandMoments[i].sh3 = sh3.packed;
  if (frame.step < SH2_START) { return; }

  let v2 = select(0.0, 1e-15, frame.step > SH2_START);
  let c = a.band2;
  let sh4 = adamBand(bands[i].sh4, c.x * dc, bandMoments[i].sh4, rates, missed, seed + 28u, v2);
  let sh5 = adamBand(bands[i].sh5, c.y * dc, bandMoments[i].sh5, rates, missed, seed + 32u, v2);
  let sh6 = adamBand(bands[i].sh6, c.z * dc, bandMoments[i].sh6, rates, missed, seed + 36u, v2);
  let sh7 = adamBand(bands[i].sh7, c.w * dc, bandMoments[i].sh7, rates, missed, seed + 40u, v2);
  let sh8 = adamBand(bands[i].sh8, a.last * dc, bandMoments[i].sh8, rates, missed, seed + 44u, v2);
  bands[i].sh4 = sh4.value;
  bands[i].sh5 = sh5.value;
  bands[i].sh6 = sh6.value;
  bands[i].sh7 = sh7.value;
  bands[i].sh8 = sh8.value;
  bandMoments[i].sh4 = sh4.packed;
  bandMoments[i].sh5 = sh5.packed;
  bandMoments[i].sh6 = sh6.packed;
  bandMoments[i].sh7 = sh7.packed;
  bandMoments[i].sh8 = sh8.packed;
}

// Observation statistics can be nonzero even when every Adam seed is zero.
fn recordObservation(i: u32, packed: vec4i) {
  if (all(packed == vec4i(0))) { return; }
  let stats = unpackTriple(packed.xyz, packed.w);
  let absolute = screenNorm(stats.xy);
  if (absolute != 0.0) {
    history[i].absGradient += absolute;
    history[i].views += 1u;
  }
  // Pixels per megapixel. A well-matched splat can have substantial
  // blend weight even when its color and geometry gradients vanish.
  if (frame.step > BLEND_PRUNE_FROM - DENSIFY_EVERY && stats.z != 0.0) {
    history[i].blend += stats.z * (gradientScale() * 1e6);
  }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn updateGaussians(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { groupRates = adamRates(f32(frame.step), 1.0); }
  let rates = workgroupUniformLoad(&groupRates);
  let i = id.x;
  if (i >= frame.count) { return; }
  // Rejected splats have stale storage. Keep their local seeds at zero so
  // a flush still advances any pending trajectory, without replaying a hit.
  var d: PackedGradient;
  var observed = false;
  if (projected[i].center.z != 0.0) {
    d = derivatives[i];
    if (frame.step <= DENSIFY_TO) {
      recordObservation(i, vec4i(d.peakStats.yzw, d.carries.w));
    }
    // Test all nine low words AND their three signed carry triples before
    // touching cold history, model or moment records.
    observed = any((d.centerConic | d.conicRgb | vec4i(d.peakStats.x, d.carries.xyz)) != vec4i(0));
  }
  // Keep the first window dense while Adam's bias correction changes rapidly.
  // Materialize every live trajectory before growth, resets, Mip refreshes and export.
  let flush = frame.step <= DENSIFY_EVERY || frame.step % DENSIFY_EVERY == 0u || frame.step == frame.steps;
  if (!observed && !flush) { return; }
  let previous = history[i].updates;
  if (!observed && previous == 0u) { return; }

  let unit = gradientScale();
  let first = unpackTriple(d.centerConic.xyz, d.carries.x);
  let second = unpackTriple(vec3i(d.centerConic.w, d.conicRgb.xy), d.carries.y);
  let third = unpackTriple(vec3i(d.conicRgb.zw, d.peakStats.x), d.carries.z);
  let center = first.xy;
  let conic = vec3f(first.z, second.xy);
  let rgb = vec3f(second.z, third.xy);
  let peak = third.z;
  let hasShape = any(center != vec2f(0.0)) || any(conic != vec3f(0.0)) || peak != 0.0;
  let hasColor = any(rgb != vec3f(0.0));

  var geometry: GeometryGradient;
  var dLogit = 0.0;
  if (hasShape) {
    let p = projected[i];
    let dLogPeak = peak * unit * p.color.w;
    geometry = geometryGradient(gaussians[i], p, center * unit, conic * unit, dLogPeak);
    dLogit = dLogPeak * (1.0 - opacity(gaussians[i].position.w));
  }

  var a: Appearance;
  var dc: vec3f;
  if (hasColor) {
    a = appearance(i);
    let dRgb = rgb * unit;
    dc = select(vec3f(0.0), dRgb, (a.rgb >= vec3f(0.0)) & (a.rgb <= vec3f(1.0)));
    if (frame.step >= SH1_START) {
      geometry.position += viewGradient(i, a, dc);
    }
  }

  // Reject a singular projection before a squared derivative can poison
  // the packed optimizer state. Color and logit seeds are fixed-point bounded.
  if (!all(abs(geometry.position) < vec3f(1e19)) || !all(abs(geometry.scale) < vec3f(1e19))
      || !all(abs(geometry.rotation) < vec4f(1e19))) {
    if (!flush || previous == 0u) { return; }
    geometry = GeometryGradient();
    dLogit = 0.0;
    dc = vec3f(0.0);
    a = Appearance();
  }

  // Differentiate the parameters used for this projection, then apply the
  // pending displacement before incorporating the new gradient.
  let missed = missedSteps(previous);
  history[i].updates = frame.step;
  // Keep stochastic rounding indexed by the original interleaved parameter order.
  let seed = frame.step * 0x9e3779b9u + i * 48u;
  let position = coast(gaussians[i].position, moments[i].position, missed,
    vec4f(vec3f(missed.rates.position), missed.rates.opacity), 0.0);
  let pos = adam(position, vec4f(geometry.position, dLogit),
    vec4f(vec3f(rates.position), rates.opacity), seed, rates.epsilon);
  gaussians[i].position = pos.value;
  moments[i].position = pos.packed;

  var logs = coast(gaussians[i].scale, moments[i].scale, missed, vec4f(missed.rates.scale), 0.0);
  let lo = vec3f(rates.bounds.x);
  let hi = vec3f(rates.bounds.y);
  if (missed.decayM != 0.0) { logs.value = vec4f(clamp(logs.value.xyz, lo, hi), logs.value.w); }
  let scale = adam(logs, vec4f(geometry.scale, 0.0), vec4f(rates.scale), seed + 4u, rates.epsilon);
  gaussians[i].scale = vec4f(clamp(scale.value.xyz, lo, hi), gaussians[i].scale.w);
  moments[i].scale = scale.packed;

  var q = coast(gaussians[i].rotation, moments[i].rotation, missed, vec4f(missed.rates.rotation), 0.0);
  if (missed.decayM != 0.0) { q.value = normalize(q.value); }
  let rot = adam(q, geometry.rotation, vec4f(rates.rotation), seed + 8u, rates.epsilon);
  gaussians[i].rotation = normalize(rot.value);
  moments[i].rotation = rot.packed;

  // Adam's DC moments live in SH0 space. Apply C0 to both its incoming
  // derivative and its outgoing step to keep the parameter in direct RGB.
  let colorGrad = vec4f(dc, 0.0);
  let dcState = coast(gaussians[i].color, moments[i].color, missed, vec4f(missed.rates.color), 0.0);
  let color = adam(dcState, SH_C0 * colorGrad, vec4f(rates.color), seed + 12u, rates.epsilon);
  gaussians[i].color = color.value;
  moments[i].color = color.packed;
  if (frame.step >= SH1_START) { updateBands(i, a, colorGrad, rates, missed, seed); }
}
