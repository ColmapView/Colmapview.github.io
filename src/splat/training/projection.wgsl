// Each u32 stores the high halves of two floats: first moment in bits
// 31..16, second in 15..0. Arithmetic, parameters and gradients stay f32.
struct Moments {
  position: vec4u,
  scale: vec4u,
  rotation: vec4u,
  color: vec4u,
}

// Tightly packed BF16 moments matching Bands (96 B for SH2, 192 B for SH3).
alias BandMoments = array<vec4u, SH_SLOTS>;

struct AdamRates {
  position: f32,
  scale: f32,
  rotation: f32,
  opacity: f32,
  color: f32,
  rest: f32,
  epsilon: f32,
  @size(16) bounds: vec2f,
}

struct Coast {
  decayM: f32,
  decayV: f32,
  floorFactor: f32,
  meanStep: f32,
  @align(16) rates: AdamRates,
}

const MAX_COAST_GAP = 24u;

struct CoastTable {
  entries: array<Coast, 24>,
}

@group(0) @binding(1) var<storage, read_write> gaussians: array<Gaussian>;
@group(0) @binding(2) var<storage, read_write> projected: array<Projected>;
@group(0) @binding(3) var<storage, read_write> derivatives: array<PackedGradient>;
@group(0) @binding(4) var<storage, read_write> moments: array<Moments>;
@group(0) @binding(5) var<storage, read_write> history: array<History>;
@group(0) @binding(13) var<storage, read_write> bands: array<Bands>;
@group(0) @binding(14) var<storage, read_write> bandMoments: array<BandMoments>;
@group(0) @binding(15) var<storage, read_write> coastTable: array<Coast, 24>;
@group(0) @binding(16) var<storage, read_write> activeIds: array<u32>;
@group(0) @binding(17) var<storage, read_write> activeDispatch: array<atomic<u32>>;
@group(0) @binding(18) var<uniform> coastTableRead: CoastTable;

const SH_C0 = 0.2820947918;
const SH_C1 = 0.4886025119;
const SH_XY = 1.0925484306;
const SH_ZZ = 0.3153915653;
const MIN_SCALE = 1e-6;
const MAX_SCALE = 16.0;
const PIXEL_VARIANCE = 0.3;

fn opacity(logit: f32) -> f32 {
  return 1.0 / (1.0 + exp(-logit));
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
// Takes a pre-loaded local Bands copy so updateGaussians loads bands[i] once.
fn appearance(i: u32, sh: Bands) -> Appearance {
  var a: Appearance;
  a.rgb = gaussians[i].color.xyz;
  if (frame.maxShDegree < 1u || frame.step < frame.sh1Start) { return a; }

  let ray = cameraToPoint(gaussians[i].position.xyz);
  a.invDistance = inverseSqrt(dot(ray, ray));
  let n = ray * a.invDistance;
  a.direction = n;
  let b = SH_C1 * vec3f(-n.y, n.z, -n.x);
  a.band1 = b;
  let b0 = sh[0];
  let b1 = sh[1];
  let b2 = sh[2];
  let sh1 = b0.xyz;
  let sh2 = vec3f(b0.w, b1.xy);
  let sh3 = vec3f(b1.zw, b2.x);
  a.rgb += b.x * sh1 + b.y * sh2 + b.z * sh3;
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) { return a; }

  let b3 = sh[3];
  let b4 = sh[4];
  let b5 = sh[5];
  let sh4 = b2.yzw;
  let sh5 = b3.xyz;
  let sh6 = vec3f(b3.w, b4.xy);
  let sh7 = vec3f(b4.zw, b5.x);
  let sh8 = b5.yzw;
  let c = vec4f(SH_XY * n.x * n.y, -SH_XY * n.y * n.z,
                SH_ZZ * (3.0 * n.z * n.z - 1.0), -SH_XY * n.x * n.z);
  a.band2 = c;
  a.last = (0.5 * SH_XY) * (n.x * n.x - n.y * n.y);
  a.rgb += c.x * sh4 + c.y * sh5 + c.z * sh6 + c.w * sh7 + a.last * sh8;
  if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
    a.rgb += addSh3ColorLoaded(n, sh);
  }
  return a;
}

// Lightweight color-only SH evaluation for projectGaussians (avoids initializing Appearance).
fn evalColor(i: u32) -> vec3f {
  var rgb = gaussians[i].color.xyz;
  if (frame.maxShDegree < 1u || frame.step < frame.sh1Start) { return rgb; }

  let ray = cameraToPoint(gaussians[i].position.xyz);
  let n = ray * inverseSqrt(dot(ray, ray));
  let b = SH_C1 * vec3f(-n.y, n.z, -n.x);
  let b0 = bands[i][0];
  let b1 = bands[i][1];
  let b2 = bands[i][2];
  let sh1 = b0.xyz;
  let sh2 = vec3f(b0.w, b1.xy);
  let sh3 = vec3f(b1.zw, b2.x);
  rgb += b.x * sh1 + b.y * sh2 + b.z * sh3;
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) { return rgb; }

  let b3 = bands[i][3];
  let b4 = bands[i][4];
  let b5 = bands[i][5];
  let sh4 = b2.yzw;
  let sh5 = b3.xyz;
  let sh6 = vec3f(b3.w, b4.xy);
  let sh7 = vec3f(b4.zw, b5.x);
  let sh8 = b5.yzw;
  let c = vec4f(SH_XY * n.x * n.y, -SH_XY * n.y * n.z,
                SH_ZZ * (3.0 * n.z * n.z - 1.0), -SH_XY * n.x * n.z);
  let last = (0.5 * SH_XY) * (n.x * n.x - n.y * n.y);
  rgb += c.x * sh4 + c.y * sh5 + c.z * sh6 + c.w * sh7 + last * sh8;
  if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
    rgb += addSh3Color(n, i);
  }
  return rgb;
}

// The same coefficients also move the mean through the normalized ray.
fn viewGradient(sh: Bands, a: Appearance, dc: vec3f) -> vec3f {
  let n = a.direction;
  let b0 = sh[0];
  let b1 = sh[1];
  let b2 = sh[2];
  let sh1 = b0.xyz;
  let sh2 = vec3f(b0.w, b1.xy);
  let sh3 = vec3f(b1.zw, b2.x);
  var dn = SH_C1 * vec3f(-dot(dc, sh3), -dot(dc, sh1), dot(dc, sh2));
  if (frame.maxShDegree >= 2u && frame.step >= frame.sh2Start) {
    let b3 = sh[3];
    let b4 = sh[4];
    let b5 = sh[5];
    let xy = dot(dc, b2.yzw);
    let yz = dot(dc, b3.xyz);
    let zz = dot(dc, vec3f(b3.w, b4.xy));
    let xz = dot(dc, vec3f(b4.zw, b5.x));
    let diff = dot(dc, b5.yzw);
    dn += vec3f(SH_XY * (xy * n.y - xz * n.z + diff * n.x),
                SH_XY * (xy * n.x - yz * n.z - diff * n.y),
                6.0 * SH_ZZ * zz * n.z - SH_XY * (yz * n.y + xz * n.x));
    if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
      dn += addSh3ViewGrad(n, sh, dc);
    }
  }
  return (dn - n * dot(n, dn)) * a.invDistance;
}

struct Footprint {
  sigma: vec3f,
  ratio: vec3f,
  mip: vec3f,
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
  let sigma2 = s * s + scale.w * scale.w;
  let invSigma = select(vec3f(0.0), inverseSqrt(sigma2), sigma2 > vec3f(0.0));
  let sigma = sigma2 * invSigma;
  let ratio = s * invSigma;
  let mip = scale.w * invSigma;
  let u = (j.u * r) * sigma;
  let v = (j.v * r) * sigma;
  let area = cross(u, v);
  let det = dot(area, area);
  let raw = vec3f(dot(u, u), dot(u, v), dot(v, v));
  let cov = raw + vec3f(PIXEL_VARIANCE, 0.0, PIXEL_VARIANCE);
  let blurredDet = det + PIXEL_VARIANCE * (raw.x + raw.z + PIXEL_VARIANCE);
  return Footprint(sigma, ratio, mip, u, v, area, det, cov, blurredDet);
}

var<workgroup> wgActiveCount: atomic<u32>;
var<workgroup> wgActiveBase: u32;

@compute @workgroup_size(PROJECTION_GROUP)
fn projectGaussians(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let i = id.x;
  let inBounds = i < frame.count;
  var visible = false;
  if (inBounds) {
    let p = gaussians[i].position;
    let point = vec4f(p.xyz, 1.0);
    let z = dot(frame.row2, point);
    // Scale-invariant near plane matching viewer/eval, and 1.25 NDC cull margin.
    let near = max(1e-4, 0.005 * frame.extent);
    if (z >= near) {
      let invZ = 1.0 / z;
      let ray = vec2f(dot(frame.row0, point), dot(frame.row1, point)) * invZ;
      let center = frame.intrinsics.xy * ray + frame.intrinsics.zw;
      let size = vec2f(f32(frame.width), f32(frame.height));
      if (all(abs(center - 0.5 * size) <= 1.25 * size) && p.w >= -5.5373343) {
        let centerRay = (0.5 * size - frame.intrinsics.zw) / frame.intrinsics.xy;
        let lim = 0.65 * size / abs(frame.intrinsics.xy);
        let clampedRay = clamp(ray, centerRay - lim, centerRay + lim);
        let scale = gaussians[i].scale;
        // Conservative pre-axes(q) bounding-sphere screen cull for off-screen centers.
        let outside = any(center < vec2f(0.5)) || any(center > size - vec2f(0.5));
        var passSphere = true;
        if (outside) {
          let maxS = exp(max(scale.x, max(scale.y, scale.z)));
          let maxSigma = maxS + abs(scale.w);
          let k = sqrt(max(0.0, 2.0 * log(255.0 * opacity(p.w))));
          let jBound = abs(frame.intrinsics.xy) * invZ * (vec2f(1.0) + abs(clampedRay)) * 1.01;
          let boundR = k * (jBound * maxSigma + vec2f(0.55)) + vec2f(0.02);
          passSphere = !any(center + boundR < vec2f(0.5)) && !any(center - boundR > size - vec2f(0.5));
        }
        if (passSphere) {
          let j = jacobian(clampedRay, invZ);
          let qLen = max(1e-8, length(gaussians[i].rotation));
          let r = axes(gaussians[i].rotation / qLen);
          let shape = footprint(j, r, scale);
          let cov = shape.covariance;
          // Preserve integrated mass under both filters. Export bakes the world
          // filter into scale and opacity; the viewer applies the pixel filter.
          let mass = shape.ratio.x * shape.ratio.y * shape.ratio.z;
          let invSqrtDet = inverseSqrt(shape.blurredDet);
          let alpha = opacity(p.w) * mass * (sqrt(shape.det) * invSqrtDet);
          if (alpha > 1.0 / 255.0) {
            // Exact coordinate extrema of the alpha >= 1/255 ellipse, with a small
            // outward rounding margin for covariance inversion in single precision.
            let radius = sqrt((2.0 * log(255.0 * alpha)) * cov.xz) + vec2f(0.01);
            if (!any(center + radius < vec2f(0.5)) && !any(center - radius > size - vec2f(0.5))) {
              // Only accepted splats can reach raster. Clear even fresh children here:
              // the last growth pass may have used these same bytes for vacancies.
              derivatives[i] = PackedGradient();
              // Store the subtraction-free lower-triangular Cholesky factor L of Q = L L^T.
              // Both cov.z and blurredDet are strictly positive (>= PIXEL_VARIANCE and its square).
              let invSqrtZ = inverseSqrt(cov.z);
              let lower = vec3f((cov.z * invSqrtZ) * invSqrtDet, (-cov.y * invSqrtZ) * invSqrtDet, invSqrtZ);
              let rgb = clamp(evalColor(i), vec3f(0.0), vec3f(1.0));
              projected[i] = Projected(vec4f(center, z, radius.x), vec4f(lower, radius.y), vec4f(rgb, alpha));
              visible = true;
            }
          }
        }
      }
    }
    if (!visible) {
      projected[i].center.z = 0.0;
    }
  }
  // WebGPU zero-initializes wgActiveCount at workgroup start; no clear barrier needed.
  var localIdx = 0u;
  if (visible) { localIdx = atomicAdd(&wgActiveCount, 1u); }
  workgroupBarrier();
  if (lane == 0u) {
    let n = atomicLoad(&wgActiveCount);
    wgActiveBase = select(0u, atomicAdd(&activeDispatch[3], n), n > 0u);
  }
  let base = workgroupUniformLoad(&wgActiveBase);
  if (visible && base + localIdx < frame.capacity) {
    activeIds[base + localIdx] = i;
  }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn finalizeActiveDispatch(@builtin(local_invocation_index) lane: u32) {
  let activeCount = min(frame.capacity, atomicLoad(&activeDispatch[3]));
  let wgX = (activeCount + PROJECTION_GROUP - 1u) / PROJECTION_GROUP;
  let paddedCount = wgX * PROJECTION_GROUP;
  if (lane == 0u) {
    atomicStore(&activeDispatch[0], wgX);
    atomicStore(&activeDispatch[1], 1u);
    atomicStore(&activeDispatch[2], 1u);
  }
  let tailIdx = activeCount + lane;
  if (tailIdx < paddedCount) {
    activeIds[tailIdx] = 0xffffffffu;
  }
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
  let size = vec2f(f32(frame.width), f32(frame.height));
  let centerRay = (0.5 * size - frame.intrinsics.zw) / frame.intrinsics.xy;
  let lim = 0.65 * size / abs(frame.intrinsics.xy);
  let clampedRay = clamp(ray, centerRay - lim, centerRay + lim);
  let jCenter = jacobian(ray, invZ);
  let j = jacobian(clampedRay, invZ);
  let qLen2 = dot(g.rotation, g.rotation);
  let invNorm = select(1.0, inverseSqrt(qLen2), qLen2 > 1e-24);
  let q = select(vec4f(1.0, 0.0, 0.0, 0.0), g.rotation * invNorm, qLen2 > 1e-24);
  let r = axes(q);
  let shape = footprint(j, r, g.scale);

  // Raster accumulates conic seeds in whitened coordinates, w = L^T d
  // for Q = L L^T. Thus the inverse-covariance adjoint gives -L H L^T
  // on covariance. Apply -2 L H L^T U; H.xy is half the packed xy seed.
  let l = p.conic.xyz;
  let crossVA = cross(shape.v, shape.area);
  let x = (crossVA + PIXEL_VARIANCE * shape.u) * (l.z * inverseSqrt(shape.blurredDet));
  let y = l.z * shape.v;
  let dx = -2.0 * dConic.x * x - dConic.y * y;
  let dy = -dConic.y * x - 2.0 * dConic.z * y;
  var du = l.x * dx;
  var dv = l.y * dx + l.z * dy;

  // d log(sqrt(det / blurredDet)) through the two rows. The cutoff on
  // compensated peak opacity guarantees det > 0 for any raster seed.
  let invBdet = 1.0 / shape.blurredDet;
  let weight = dLogPeak * PIXEL_VARIANCE * invBdet;
  let coeff = (shape.covariance.x + shape.covariance.z - PIXEL_VARIANCE) / shape.det;
  let wCoeff = weight * coeff;
  du += wCoeff * crossVA - weight * shape.u;
  dv += wCoeff * cross(shape.area, shape.u) - weight * shape.v;

  let r2 = shape.u * shape.u + shape.v * shape.v;
  let a2 = shape.area * shape.area;
  let dLogSigma = (x * dx + y * dy)
    + weight * (vec3f(r2.y + r2.z, r2.x + r2.z, r2.x + r2.y) + vec3f(PIXEL_VARIANCE))
    - wCoeff * a2;
  // d log(sigma)/d log(s) = (s/sigma)². The other term differentiates
  // the 3D peak correction prod(s/sigma); the filter itself is fixed.
  let mip = shape.mip;
  let dLogScale = shape.ratio * shape.ratio * dLogSigma + mip * mip * dLogPeak;
  let dJu = r * (shape.sigma * du);
  let dJv = r * (shape.sigma * dv);

  // Each perspective row has Hessian -(J_i^T R_z + R_z^T J_i) / z.
  // Sum dJ_i·J_i = sum dLogSigma, before differentiating the 3D filter.
  let rz = frame.row2.xyz;
  let dPosition = jCenter.u * dCenter.x + jCenter.v * dCenter.y
    - j.u * select(0.0, dot(dJu, rz) * invZ, abs(ray.x - centerRay.x) <= lim.x)
    - j.v * select(0.0, dot(dJv, rz) * invZ, abs(ray.y - centerRay.y) <= lim.y)
    - rz * (dot(dLogSigma, vec3f(1.0)) * invZ);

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
  let mc = clamp(m, vec4f(-3.3895313e38), vec4f(3.3895313e38));
  let vc = clamp(v, vec4f(0.0), vec4f(3.3895313e38));
  let first = bitcast<vec4u>(mc) + (bits & vec4u(0xffffu));
  let second = bitcast<vec4u>(vc) + (bits >> vec4u(16u));
  return (first & vec4u(0xffff0000u)) | (second >> vec4u(16u));
}

// Exponential decay uses zero-based progress. Bias correction and the
// cosine ramp use the global one-based clock, never a splat's hit count.
fn adamRates(t: f32, weight: f32) -> AdamRates {
  let progress = (t - 1.0) / f32(frame.steps);
  let ramp = shortRamp(u32(round(t)), frame.steps);
  let root = sqrt(1.0 - pow(0.999, t));
  let bias = weight * frame.lrScale * root / (1.0 - pow(0.9, t));
  var resetDamp = 1.0;
  if (frame.resetEvery > 0u) {
    let stepU = u32(max(1.0, round(t)));
    let lastReset = (stepU / frame.resetEvery) * frame.resetEvery;
    if (lastReset > frame.densifyFrom && lastReset <= frame.densifyTo
        && lastReset < frame.steps && stepU > lastReset) {
      let since = t - f32(lastReset);
      if (since < f32(DENSIFY_EVERY)) {
        let u = clamp(since / f32(DENSIFY_EVERY), 0.0, 1.0);
        resetDamp = 0.25 + 0.75 * (0.5 - 0.5 * cos(3.14159265359 * u));
      }
    }
  }
  let shapePolish = bias * inverseSqrt(max(1.0, frame.lrScale)) * pow(0.55, ramp) * resetDamp;
  let posLr = 0.00032 * frame.extent * pow(0.02, progress) * bias * resetDamp;
  let colorDc = bias * pow(0.45, progress) * pow(0.6, ramp);
  return AdamRates(
    posLr,
    0.012 * pow(0.35, progress) * shapePolish,
    0.006 * pow(0.20, progress) * shapePolish,
    0.055 * colorDc,
    SH_C0 * 0.0075 * colorDc,
    0.00030 * colorDc,
    1e-8 * root,
    log(frame.extent * vec2f(MIN_SCALE, MAX_SCALE)),
  );
}

var<workgroup> groupRates: AdamRates;

// During a gap, m_j / sqrt(v_j) falls as q^j. Sum that series for
// j = 1..n, sampling the varying schedule and epsilon at its weighted
// mean step. The current gradient is separate, with its own exact rates.
fn missedSteps(previous: u32) -> Coast {
  if (previous == 0u || previous + 1u == frame.step) { return Coast(); }
  let n = f32(frame.step - previous - 1u);
  let decayM = pow(0.9, n);
  let decayV = pow(0.999, n);
  const q = 0.9 / sqrt(0.999);
  let power = pow(q, n);
  let weight = (q / (1.0 - q)) * (1.0 - power);
  let mean = 1.0 / (1.0 - q) - n * power / (1.0 - power);
  let meanStep = f32(previous) + mean;
  var rates = adamRates(meanStep, weight);
  // Factoring sqrt(0.999^j) out of the denominator also rescales
  // epsilon and the SH variance floor (applied before each decay).
  let invRoot = pow(0.999, -0.5 * mean);
  rates.epsilon *= invRoot;
  return Coast(decayM, decayV, 0.999 * invRoot * invRoot, meanStep, rates);
}

// Precompute the 24-entry lazy-Adam coast lookup and clear activeDispatch once per step.
@compute @workgroup_size(32)
fn prepareCoast(@builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) {
    atomicStore(&activeDispatch[0], 0u);
    atomicStore(&activeDispatch[1], 1u);
    atomicStore(&activeDispatch[2], 1u);
    atomicStore(&activeDispatch[3], 0u);
  }
  let flushEvery = min(25u, min(DENSIFY_EVERY, max(1u, frame.steps / 30u)));
  if (frame.step <= flushEvery) { return; }
  let maxGap = select(0u, frame.step - 1u, frame.step > 0u) % flushEvery;
  let gap = lane + 1u;
  if (gap > MAX_COAST_GAP || gap + 1u >= frame.step || gap > maxGap) { return; }
  coastTable[lane] = missedSteps(frame.step - 1u - gap);
}

struct AdamState {
  value: vec4f,
  m: vec4f,
  v: vec4f,
}

fn coast(value: vec4f, packed: vec4u, missed: Coast, rate: vec4f, vFloor: vec4f) -> AdamState {
  var x = value;
  var m = bitcast<vec4f>(packed & vec4u(0xffff0000u));
  var v = bitcast<vec4f>(packed << vec4u(16u));
  if (missed.meanStep > 0.0) {
    let variance = max(v, vFloor * missed.floorFactor);
    x -= rate * m / (sqrt(variance) + vec4f(missed.rates.epsilon));
    m *= missed.decayM;
    v *= missed.decayV;
  }
  return AdamState(x, m, max(v, vFloor));
}

fn adam(state: AdamState, grad: vec4f, rate: vec4f, seed: u32, epsilon: f32) -> AdamStep {
  let m = 0.9 * state.m + 0.1 * grad;
  let v = 0.999 * state.v + 0.001 * grad * grad;
  let delta = rate * m / (sqrt(v) + vec4f(epsilon));
  return AdamStep(state.value - delta, packMoments(m, v, seed));
}

fn bandWarmup(stepF: f32, startStep: u32) -> f32 {
  let age = max(1.0, stepF - f32(startStep) + 1.0);
  if (age >= stepF) { return 1.0; }
  let localBias = sqrt(1.0 - pow(0.999, age)) / (1.0 - pow(0.9, age));
  let globalBias = sqrt(1.0 - pow(0.999, stepF)) / (1.0 - pow(0.9, stepF));
  return min(1.0, localBias / max(globalBias, 1e-12));
}

fn adamBand(value: vec4f, grad: vec4f, packed: vec4u, rate: vec4f, missedRate: vec4f,
            epsilon: f32, missed: Coast, seed: u32, vFloor: vec4f) -> AdamStep {
  let state = coast(value, packed, missed, missedRate, vFloor);
  return adam(state, grad, rate, seed, epsilon);
}

fn updateBandSlot(i: u32, slot: u32, sh: Bands, shLoaded: bool, grad: vec4f, rate: vec4f, missedRate: vec4f,
                  epsilon: f32, missed: Coast, seed: u32, vFloor: vec4f) {
  let packed = bandMoments[i][slot];
  // Skip zero-grad zero-momentum writes; the variance floor is re-applied on load.
  if (all(grad == vec4f(0.0)) && all(packed == vec4u(0u))) { return; }
  var value = sh[slot];
  if (!shLoaded) { value = bands[i][slot]; }
  let s = adamBand(value, grad, packed, rate, missedRate, epsilon, missed, seed, vFloor);
  bands[i][slot] = s.value;
  bandMoments[i][slot] = s.packed;
}

fn updateBands(i: u32, sh: Bands, shLoaded: bool, a: Appearance, dc: vec4f, rates: AdamRates, missed: Coast, seed: u32) {
  // Apply the SH second-moment floor on load, so never-hit splats need
  // no initialization or writes while a newly active band remains zero.
  let stepF = f32(frame.step);
  let w1 = bandWarmup(stepF, frame.sh1Start);
  let mw1 = select(1.0, bandWarmup(missed.meanStep, frame.sh1Start), missed.meanStep > 0.0);
  let r1 = vec4f(rates.rest * w1);
  let mr1 = vec4f(missed.rates.rest * mw1);
  let v1 = select(0.0, 1e-15, frame.maxShDegree >= 1u && frame.step > frame.sh1Start);
  let f1 = vec4f(v1);
  let dc3 = dc.xyz;
  let b = a.band1;
  let g1 = b.x * dc3;
  let g2 = b.y * dc3;
  let g3 = b.z * dc3;
  updateBandSlot(i, 0u, sh, shLoaded, vec4f(g1, g2.x), r1, mr1, rates.epsilon, missed, seed + 16u, f1);
  updateBandSlot(i, 1u, sh, shLoaded, vec4f(g2.yz, g3.xy), r1, mr1, rates.epsilon, missed, seed + 20u, f1);
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) {
    let packed2 = bandMoments[i][2];
    if (!(g3.z == 0.0 && packed2.x == 0u)) {
      var v2 = sh[2];
      if (!shLoaded) { v2 = bands[i][2]; }
      let s2 = adamBand(v2, vec4f(g3.z, 0.0, 0.0, 0.0), packed2, r1, mr1, rates.epsilon,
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
  let c = a.band2;
  let g4 = c.x * dc3;
  let g5 = c.y * dc3;
  let g6 = c.z * dc3;
  let g7 = c.w * dc3;
  let g8 = a.last * dc3;
  updateBandSlot(i, 2u, sh, shLoaded, vec4f(g3.z, g4), vec4f(r1.x, r2.yzw), vec4f(mr1.x, mr2.yzw),
    rates.epsilon, missed, seed + 24u, vec4f(v1, v2, v2, v2));
  updateBandSlot(i, 3u, sh, shLoaded, vec4f(g5, g6.x), r2, mr2, rates.epsilon, missed, seed + 28u, f2);
  updateBandSlot(i, 4u, sh, shLoaded, vec4f(g6.yz, g7.xy), r2, mr2, rates.epsilon, missed, seed + 32u, f2);
  updateBandSlot(i, 5u, sh, shLoaded, vec4f(g7.z, g8), r2, mr2, rates.epsilon, missed, seed + 36u, f2);
  if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
    updateSh3Bands(i, sh, shLoaded, a.direction, dc3, rates, missed, seed);
  }
}

fn safeNormalize4(v: vec4f) -> vec4f {
  let n2 = dot(v, v);
  let ok = n2 > 1e-24 && n2 < 1e38;
  return select(vec4f(1.0, 0.0, 0.0, 0.0), v * inverseSqrt(n2), ok);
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
  // Actual integrated pixel weight (resolution-invariant from 360p to 4K).
  if (stats.z != 0.0) {
    history[i].blend += stats.z * INV_FIXED;
  }
}

fn updateOneGaussian(i: u32, rates: AdamRates, flush: bool) {
  // Rejected splats have stale storage. Keep their local seeds at zero so
  // a flush still advances any pending trajectory, without replaying a hit.
  let p = projected[i];
  var observed = false;
  var center = vec2f(0.0);
  var conic = vec3f(0.0);
  var rgb = vec3f(0.0);
  var peak = 0.0;
  if (p.center.z != 0.0) {
    let d = derivatives[i];
    if (frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
      recordObservation(i, vec4i(d.peakStats.yzw, d.carries.w));
    }
    // Test all nine low words AND their three signed carry triples before
    // touching cold history, model or moment records.
    observed = any((d.centerConic | d.conicRgb | vec4i(d.peakStats.x, d.carries.xyz)) != vec4i(0));
    if (observed) {
      let first = unpackTriple(d.centerConic.xyz, d.carries.x);
      let second = unpackTriple(vec3i(d.centerConic.w, d.conicRgb.xy), d.carries.y);
      let third = unpackTriple(vec3i(d.conicRgb.zw, d.peakStats.x), d.carries.z);
      center = first.xy;
      conic = vec3f(first.z, second.xy);
      rgb = vec3f(second.z, third.xy);
      peak = third.z;
    }
  }
  if (!observed && !flush) { return; }
  let previous = history[i].updates;
  let decayActive = frame.resetEvery == 0u && frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  if (!observed && previous == 0u && !decayActive) { return; }

  // Load Gaussian once so Tint/DXC does not reload across read_write stores.
  var g = gaussians[i];
  let sh1Active = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
  var sh: Bands;
  var shLoaded = false;
  var geometry: GeometryGradient;
  var dLogit = 0.0;
  var a: Appearance;
  var dc = vec3f(0.0);
  if (observed) {
    let unit = gradientScale();
    let hasShape = any(center != vec2f(0.0)) || any(conic != vec3f(0.0)) || peak != 0.0;
    let hasColor = any(rgb != vec3f(0.0));

    if (hasShape) {
      let dLogPeak = peak * unit * p.color.w;
      geometry = geometryGradient(g, p, center * unit, conic * unit, dLogPeak);
      let oneMinusAlpha = select(1.0 - opacity(g.position.w), 1.0 / (1.0 + exp(g.position.w)), g.position.w >= 0.0);
      dLogit = dLogPeak * oneMinusAlpha;
    }

    if (hasColor) {
      if (sh1Active) {
        sh = bands[i];
        shLoaded = true;
        a = appearance(i, sh);
        let dRgb = rgb * unit;
        let openChannel = ((a.rgb > vec3f(0.0)) | (dRgb < vec3f(0.0)))
          & ((a.rgb < vec3f(1.0)) | (dRgb > vec3f(0.0)));
        dc = select(vec3f(0.0), dRgb, openChannel);
        geometry.position += viewGradient(sh, a, dc);
      } else {
        let gRgb = g.color.xyz;
        a.rgb = gRgb;
        let dRgb = rgb * unit;
        let openChannel = ((gRgb > vec3f(0.0)) | (dRgb < vec3f(0.0)))
          & ((gRgb < vec3f(1.0)) | (dRgb > vec3f(0.0)));
        dc = select(vec3f(0.0), dRgb, openChannel);
      }
    }
  }

  // Reject a singular projection before a squared derivative can poison
  // the packed optimizer state. Color and logit seeds are fixed-point bounded.
  if (!all(abs(geometry.position) < vec3f(1e8)) || !all(abs(geometry.scale) < vec3f(1e8))
      || !all(abs(geometry.rotation) < vec4f(1e8))
      || !(abs(dLogit) < 1e8) || !all(abs(dc) < vec3f(1e8))) {
    if (!flush || previous == 0u) { return; }
    geometry = GeometryGradient();
    dLogit = 0.0;
    dc = vec3f(0.0);
    a = Appearance();
  }

  // Differentiate the parameters used for this projection, then apply the
  // pending displacement before incorporating the new gradient.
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
  // Keep stochastic rounding indexed by the original interleaved parameter order.
  let seed = frame.step * 0x9e3779b9u + i * select(48u, 64u, SH_SLOTS > 6u);
  var m = moments[i];
  let posDistScale = select(
    1.0,
    clamp(length(g.position.xyz - frame.sceneCenter.xyz) / max(frame.extent, 1e-4), 1.0, 4.0),
    frame.sceneCenter.w > 0.5,
  );
  let position = coast(g.position, m.position, missed,
    vec4f(vec3f(missed.rates.position * posDistScale), missed.rates.opacity), vec4f(0.0));
  let pos = adam(position, vec4f(geometry.position, dLogit),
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
  let scale = adam(logs, vec4f(geometry.scale, 0.0), vec4f(rates.scale), seed + 4u, rates.epsilon);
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
  let rot = adam(q, geometry.rotation, vec4f(rates.rotation), seed + 8u, rates.epsilon);
  g.rotation = safeNormalize4(rot.value);
  m.rotation = rot.packed;

  // Adam's DC moments live in SH0 space. Apply C0 to both its incoming
  // derivative and its outgoing step to keep the parameter in direct RGB.
  let colorGrad = vec4f(dc, 0.0);
  let dcState = coast(g.color, m.color, missed, vec4f(missed.rates.color), vec4f(0.0));
  let color = adam(dcState, SH_C0 * colorGrad, vec4f(rates.color), seed + 12u, rates.epsilon);
  g.color = color.value;
  m.color = color.packed;
  gaussians[i] = g;
  moments[i] = m;
  if (sh1Active) { updateBands(i, sh, shLoaded, a, colorGrad, rates, missed, seed); }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn updateGaussians(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { groupRates = adamRates(f32(frame.step), 1.0); }
  let rates = workgroupUniformLoad(&groupRates);
  let i = id.x;
  if (i >= frame.count) { return; }
  // Keep the first window dense while Adam's bias correction changes rapidly.
  // Materialize every live trajectory before growth, resets, Mip refreshes and export.
  let flushEvery = min(25u, min(DENSIFY_EVERY, max(1u, frame.steps / 30u)));
  let flush = frame.step <= flushEvery || frame.step % flushEvery == 0u
    || frame.step % DENSIFY_EVERY == 0u || frame.step == frame.steps;
  updateOneGaussian(i, rates, flush);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn updateActiveGaussians(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { groupRates = adamRates(f32(frame.step), 1.0); }
  let rates = workgroupUniformLoad(&groupRates);
  let rawId = activeIds[id.x];
  if (rawId == 0xffffffffu || rawId >= frame.count) { return; }
  updateOneGaussian(rawId, rates, false);
}
