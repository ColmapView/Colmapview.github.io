struct StructureFilter {
  stage: u32,
  radius: u32,
  level: u32,
  frequency2: f32,
  taps: array<vec4f, ST_TAPS>,
}

@group(0) @binding(1) var<storage, read> gaussians: array<Gaussian>;
@group(0) @binding(2) var<storage, read> projected: array<Projected>;
@group(0) @binding(3) var<storage, read> derivatives: array<PackedGradient>;
@group(0) @binding(5) var<storage, read_write> history: array<History>;
@group(0) @binding(6) var<storage, read> photos: array<u32>;
@group(0) @binding(7) var<storage, read_write> stImage: array<vec4f>;
@group(0) @binding(8) var<storage, read_write> stBase: array<vec4f>;
@group(0) @binding(9) var<storage, read_write> stHorizontal: array<vec4f>;
@group(0) @binding(10) var<storage, read_write> stField: array<vec4f>;
@group(0) @binding(11) var<storage, read_write> stPeak: atomic<u32>;
@group(0) @binding(12) var<uniform> stBlur: StructureFilter;
@group(0) @binding(13) var<storage, read> activeIds: array<u32>;

// Cooperative strips including repeated edge pixels. Even the largest
// vertical halo (ST_COLUMNS = 4, radius = 41) uses only 584 * 16 = 9,344 B.
const ST_ROWS = ST_LANES / ST_COLUMNS;
const ROW_STRIP = ST_LANES + 2u * (ST_TAPS - 1u); // 338 vec4f (5,408 B)
const BASE_SPAN = ST_LANES + 2u * ST_BASE_RADIUS; // 264
const BASE_ROW_STRIDE = BASE_SPAN + 2u; // 266
var<workgroup> strip: array<vec4f, ST_LANES + 2u * ST_COLUMNS * (ST_TAPS - 1u)>; // 584 (9,344 B)
var<workgroup> rowStrip: array<vec4f, ROW_STRIP>;
// Packed SoA RGB rows (9,576 B) + Sobel tensor strip (4,224 B) = 13,800 B (< 16 KiB limit).
var<workgroup> baseR: array<f32, 3u * BASE_ROW_STRIDE>;
var<workgroup> baseG: array<f32, 3u * BASE_ROW_STRIDE>;
var<workgroup> baseB: array<f32, 3u * BASE_ROW_STRIDE>;
var<workgroup> baseTensor: array<vec4f, BASE_SPAN>;
var<workgroup> groupPeak: atomic<u32>;
var<workgroup> traceEpsilon: f32;

fn stConvolveRow(p: u32) -> vec4f {
  var result = stBlur.taps[0].xxxy * rowStrip[p];
  for (var d = 1u; d <= stBlur.radius; d++) {
    result += stBlur.taps[d].xxxy * (rowStrip[p - d] + rowStrip[p + d]);
  }
  return result;
}

fn stConvolve(p: u32, stride: u32) -> vec4f {
  var result = stBlur.taps[0].xxxy * strip[p];
  for (var d = 1u; d <= stBlur.radius; d++) {
    let delta = d * stride;
    result += stBlur.taps[d].xxxy * (strip[p - delta] + strip[p + delta]);
  }
  return result;
}

fn cascadeInput(i: u32) -> vec4f {
  if (stBlur.level == 0u) { return unpack4x8unorm(photos[i]); }
  return stImage[i];
}

@compute @workgroup_size(64)
fn clearPeak(@builtin(local_invocation_index) lane: u32) {
  if (lane > 0u) { return; }
  atomicStore(&stPeak, 0u);
}

@compute @workgroup_size(ST_LANES)
fn structureRowsBase(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let start = group.x * ST_LANES;
  let maxX = i32(frame.width) - 1;
  let maxY = i32(frame.height) - 1;
  let y0 = u32(clamp(i32(group.y) - 1, 0, maxY)) * frame.width;
  let y1 = group.y * frame.width;
  let y2 = u32(clamp(i32(group.y) + 1, 0, maxY)) * frame.width;
  let rowOrigin = i32(start) - i32(ST_BASE_RADIUS) - 1;
  for (var k = lane; k < BASE_ROW_STRIDE; k += ST_LANES) {
    let cx = u32(clamp(rowOrigin + i32(k), 0, maxX));
    let p0 = stImage[y0 + cx].rgb;
    let p1 = stImage[y1 + cx].rgb;
    let p2 = stImage[y2 + cx].rgb;
    baseR[k] = p0.r;
    baseG[k] = p0.g;
    baseB[k] = p0.b;
    let r1 = BASE_ROW_STRIDE + k;
    baseR[r1] = p1.r;
    baseG[r1] = p1.g;
    baseB[r1] = p1.b;
    let r2 = 2u * BASE_ROW_STRIDE + k;
    baseR[r2] = p2.r;
    baseG[r2] = p2.g;
    baseB[r2] = p2.b;
  }
  workgroupBarrier();
  for (var k = lane; k < BASE_SPAN; k += ST_LANES) {
    let rawCx = i32(start + k) - i32(ST_BASE_RADIUS);
    let cx = clamp(rawCx, 0, maxX);
    let maxIdx = i32(BASE_ROW_STRIDE) - 1;
    let xl = u32(clamp(max(cx - 1, 0) - rowOrigin, 0, maxIdx));
    let xm = u32(clamp(cx - rowOrigin, 0, maxIdx));
    let xr = u32(clamp(min(cx + 1, maxX) - rowOrigin, 0, maxIdx));
    let tl = vec3f(baseR[xl], baseG[xl], baseB[xl]);
    let tm = vec3f(baseR[xm], baseG[xm], baseB[xm]);
    let tr = vec3f(baseR[xr], baseG[xr], baseB[xr]);
    let ml = vec3f(baseR[BASE_ROW_STRIDE + xl], baseG[BASE_ROW_STRIDE + xl], baseB[BASE_ROW_STRIDE + xl]);
    let mr = vec3f(baseR[BASE_ROW_STRIDE + xr], baseG[BASE_ROW_STRIDE + xr], baseB[BASE_ROW_STRIDE + xr]);
    let bl = vec3f(baseR[2u * BASE_ROW_STRIDE + xl], baseG[2u * BASE_ROW_STRIDE + xl], baseB[2u * BASE_ROW_STRIDE + xl]);
    let bm = vec3f(baseR[2u * BASE_ROW_STRIDE + xm], baseG[2u * BASE_ROW_STRIDE + xm], baseB[2u * BASE_ROW_STRIDE + xm]);
    let br = vec3f(baseR[2u * BASE_ROW_STRIDE + xr], baseG[2u * BASE_ROW_STRIDE + xr], baseB[2u * BASE_ROW_STRIDE + xr]);
    let diagonal = br - tl;
    let opposite = tr - bl;
    let dx = diagonal + opposite + 2.0 * (mr - ml);
    let dy = diagonal - opposite + 2.0 * (bm - tm);
    baseTensor[k] = vec4f(dot(dx, dx), dot(dx, dy), dot(dy, dy), 0.0);
  }
  workgroupBarrier();
  let x = start + lane;
  if (x < frame.width) {
    let p = ST_BASE_RADIUS + lane;
    var result = stBlur.taps[0].xxxy * baseTensor[p];
    for (var d = 1u; d <= ST_BASE_RADIUS; d++) {
      result += stBlur.taps[d].xxxy * (baseTensor[p - d] + baseTensor[p + d]);
    }
    stHorizontal[y1 + x] = result;
  }
}

@compute @workgroup_size(ST_LANES)
fn structureRows(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let start = group.x * ST_LANES;
  let row = group.y * frame.width;
  let radius = stBlur.radius;
  for (var k = lane; k < ST_LANES + 2u * radius; k += ST_LANES) {
    let x = clamp(i32(start + k) - i32(radius), 0, i32(frame.width) - 1);
    let i = row + u32(x);
    if (stBlur.stage == ST_CASCADE) {
      rowStrip[k] = cascadeInput(i);
    } else {
      rowStrip[k] = stBase[i];
    }
  }
  workgroupBarrier();
  let x = start + lane;
  if (x < frame.width) { stHorizontal[row + x] = stConvolveRow(radius + lane); }
}

fn integrateBand(i: u32, value: vec4f) {
  let weight = value.w * value.w * value.w;
  let orientation = value.xyz / (value.x + value.z + traceEpsilon);
  var sum = vec4f(orientation * (stBlur.frequency2 * weight), weight);
  if (stBlur.level == 0u) {
    // Move DoG_1 (stashed by CASCADE 1) into stBase[i].w before overwriting stField[i].
    stBase[i].w = stField[i].x;
  } else {
    sum += stField[i];
  }
  if (stBlur.level + 1u == ST_LEVELS) {
    sum = vec4f(sum.xyz / (sum.w + 1e-6), sum.w);
  }
  stField[i] = sum;
}

@compute @workgroup_size(ST_COLUMNS, ST_ROWS)
fn structureColumnsBase(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let x = group.x * ST_COLUMNS + lane % ST_COLUMNS;
  let start = group.y * ST_ROWS;
  let halo = stBlur.radius * ST_COLUMNS;
  if (x < frame.width) {
    for (var k = lane; k < ST_LANES + 2u * halo; k += ST_LANES) {
      let y = clamp(i32(start + k / ST_COLUMNS) - i32(stBlur.radius), 0, i32(frame.height) - 1);
      strip[k] = stHorizontal[u32(y) * frame.width + x];
    }
  }
  workgroupBarrier();
  let y = start + lane / ST_COLUMNS;
  let valid = x < frame.width && y < frame.height;
  if (valid) {
    let value = stConvolve(halo + lane, ST_COLUMNS);
    // The trace is nonnegative, so its bit pattern preserves ordering.
    atomicMax(&groupPeak, bitcast<u32>(value.x + value.z));
    let i = y * frame.width + x;
    // Preserve DoG_0 written to stBase[i].w by CASCADE 0.
    stBase[i] = vec4f(value.xyz, stBase[i].w);
  }
  workgroupBarrier();
  if (lane == 0u) {
    atomicMax(&stPeak, atomicLoad(&groupPeak));
  }
}

@compute @workgroup_size(ST_COLUMNS, ST_ROWS)
fn structureColumns(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let x = group.x * ST_COLUMNS + lane % ST_COLUMNS;
  let start = group.y * ST_ROWS;
  let halo = stBlur.radius * ST_COLUMNS;
  if (x < frame.width) {
    for (var k = lane; k < ST_LANES + 2u * halo; k += ST_LANES) {
      let y = clamp(i32(start + k / ST_COLUMNS) - i32(stBlur.radius), 0, i32(frame.height) - 1);
      strip[k] = stHorizontal[u32(y) * frame.width + x];
    }
  }
  if (lane == 0u && stBlur.stage == ST_INTEGRATE) {
    // Dividing the base tensor by the image-wide max trace commutes with
    // the linear blur and cancels in T / trace(T), except in its epsilon.
    traceEpsilon = 1e-8 * (bitcast<f32>(atomicLoad(&stPeak)) + 1e-6);
  }
  workgroupBarrier();
  let y = start + lane / ST_COLUMNS;
  if (x >= frame.width || y >= frame.height) { return; }
  let value = stConvolve(halo + lane, ST_COLUMNS);
  let i = y * frame.width + x;
  if (stBlur.stage == ST_CASCADE) {
    // The preceding horizontal pass consumed the old image. Only the
    // same pixel is needed now, so the RGB cascade can advance in place.
    let dog = length(cascadeInput(i).xyz - value.xyz);
    if (stBlur.level == 1u) {
      // Stash DoG_1 in stField[i].x while BASE runs next and preserves DoG_0 in stBase[i].w.
      stField[i].x = dog;
    } else {
      stBase[i].w = dog;
    }
    if (stBlur.level + 1u < ST_LEVELS) { stImage[i] = value; }
  } else {
    integrateBand(i, value);
  }
}

// Wang hashes of adjacent seeds give the two uniforms for Box-Muller.
// This observation precedes Adam, so use the number of completed steps.
fn structureNoise(i: u32) -> vec2f {
  let seed = i * 2654435761u + ((frame.step - 1u) & 65535u) * 40503u;
  var pair = vec2u(seed, seed + 1u);
  pair = (pair ^ (pair >> vec2u(16u)) ^ vec2u(61u)) * 9u;
  pair = (pair ^ (pair >> vec2u(4u))) * 0x27d4eb2du;
  let uv = vec2f(pair ^ (pair >> vec2u(15u))) * (1.0 / 4294967295.0);
  let angle = 6.28318530718 * uv.y;
  return sqrt(-2.0 * log(max(uv.x, 1e-7))) * vec2f(cos(angle), sin(angle));
}

// Field lookup uses zero padding, not the clamped edges of the blurs.
fn fieldTap(p: vec2i) -> vec4f {
  if (any(vec2u(p) >= vec2u(frame.width, frame.height))) { return vec4f(0.0); }
  return stField[u32(p.y) * frame.width + u32(p.x)];
}

// Bilinear structure tensor and accumulated DoG energy weight at half-integer pixel center p.
fn structureFrequency(p: vec2f) -> vec4f {
  let q = p - vec2f(0.5);
  let top = vec2i(floor(q));
  let bottom = top + vec2i(0, 1);
  let f = fract(q);
  let a = mix(fieldTap(top), fieldTap(top + vec2i(1, 0)), f.x);
  let b = mix(fieldTap(bottom), fieldTap(bottom + vec2i(1, 0)), f.x);
  return mix(a, b, f.y);
}

const MIN_STRUCTURE_LOGIT = -2.944439; // log(0.05 / 0.95)

fn scoreOneGaussian(i: u32) {
  let center = projected[i].center;
  if (center.z <= 0.0 || absScreenGradient(i) < 2e-5 || !(gaussians[i].position.w > MIN_STRUCTURE_LOGIT)) {
    return;
  }

  // Score the three actual axes, without mip smoothing or footprint caps.
  let invFocal = 1.0 / frame.intrinsics.xy;
  let ray = (center.xy - frame.intrinsics.zw) * invFocal;
  let size = vec2f(f32(frame.width), f32(frame.height));
  let centerRay = (0.5 * size - frame.intrinsics.zw) * invFocal;
  let limit = 0.65 * size * abs(invFocal);
  let j = jacobian(clamp(ray, centerRay - limit, centerRay + limit), 1.0 / center.z);
  let rawRot = gaussians[i].rotation;
  let rotation = axes(rawRot / max(1e-8, length(rawRot)));
  let scale = exp(gaussians[i].scale.xyz);
  let u = (j.u * rotation) * scale;
  let v = (j.v * rotation) * scale;

  // Subtraction-free 2D Cholesky factor of U U^T + 0.3 I.
  let area = cross(u, v);
  let det = dot(area, area);
  let uu = dot(u, u);
  let vv = dot(v, v);
  let xx2 = uu + 0.3;
  let invXx = inverseSqrt(xx2);
  let xx = xx2 * invXx;
  let yx = dot(u, v) * invXx;
  let yy = sqrt(det + 0.3 * (uu + vv + 0.3)) * invXx;
  let noise = structureNoise(i);
  let p = center.xy + vec2f(xx * noise.x, yx * noise.x + yy * noise.y);
  // Ignore out-of-bounds samples and flat zero-energy regions so skies/walls/borders
  // are never pruned as overresolved.
  if (any(p < vec2f(0.0)) || any(p >= vec2f(f32(frame.width), f32(frame.height)))) { return; }
  let sw = structureFrequency(p);
  if (sw.w < 1e-6) { return; }
  let s = sw.xyz;
  let etaSq = u * u * s.x + (2.0 * u * v) * s.y + v * v * s.z;
  let eta = sqrt(max(vec3f(0.0), etaSq));
  let strongest = max(eta.x, max(eta.y, eta.z));
  history[i].total += 1u;
  if (strongest > 1.0) { history[i].high += 1u; }
  if (strongest <= 0.1) { history[i].low += 1u; }
  // Quantize only the running maxima, not the per-view threshold tests.
  let nextEta = max(vec3f(history[i].etaX, history[i].etaY, history[i].etaZ), floor(eta * 65536.0) / 65536.0);
  history[i].etaX = nextEta.x;
  history[i].etaY = nextEta.y;
  history[i].etaZ = nextEta.z;
}

@compute @workgroup_size(PROJECTION_GROUP)
fn scoreStructure(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  scoreOneGaussian(i);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn scoreStructureActive(@builtin(global_invocation_id) id: vec3u) {
  let rawId = activeIds[id.x];
  if (rawId == 0xffffffffu || rawId >= frame.count) { return; }
  scoreOneGaussian(rawId);
}
