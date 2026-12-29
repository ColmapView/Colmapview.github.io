// Zero-Copy WebGPU SIFT / DoG Front-End
//
// Pipeline:
//   1. rgbaTexToLuma      : texture_2d<f32> -> [0, 1] luma (area-averaged resize / 2x upsample)
//   2. gaussBlurH / V     : shared-memory tiled separable Gaussian blur (max radius 16) + fused DoG write
//   3. downsample2x       : 2x decimation between octaves
//   4. detectExtremaNms   : 3x3x3 NMS + 5-iter 3D Taylor refinement + Harris edge filter
//   5. assignOrientations : 36-bin Gaussian histogram, 1x 5-tap smooth, up to 2 peaks
//   6. extractRootSiftU8  : 1 workgroup (64 threads) per kp -> 4x4x8 RootSIFT packed u32 (matchDp4a layout)
//   7. sampleKeypointRgb  : GPU bilinear RGB sampling at native-px coords -> packed RGB u32
//   8. rgbaTexToPrewarmRgba: area-averaged premultiplied-alpha resize onto opaque black
//
// All entry points bind <= 8 storage buffers via explicit GPUBindGroupLayout in gpuSift.ts,
// avoid dynamic-indexed `var<function>` arrays (Naga-safe), avoid reserved WGSL keywords,
// and write every bound `read_write` storage buffer.

const PI: f32 = 3.14159265358979323846;
const TWO_PI: f32 = 6.28318530717958647692;

struct ResizeParams {
  dstW: u32,
  dstH: u32,
  srcW: u32,
  srcH: u32,
};

struct BlurParams {
  w: u32,
  h: u32,
  radius: u32,
  // 0 = write blurOut only, 1 = write blurOut + dogOut, 2 = write dogOut only.
  mode: u32,
};

struct DownParams {
  dstW: u32,
  dstH: u32,
  srcW: u32,
  srcH: u32,
};

struct ExtremaParams {
  w: u32,
  h: u32,
  scaleIdx: u32,
  octave: u32,
  contrastThresh: f32,
  edgeThresh: f32,
  maxCands: u32,
  sigmaBase: f32,
  sigmaK: f32,
  octaveScale: f32,
  _p0: f32,
  _p1: f32,
};

// Candidate keypoint: (x_oct, y_oct, sigma_full, response, x_full, y_full, octave_f, _pad)
struct CandKp {
  xOct: f32,
  yOct: f32,
  sigmaFull: f32,
  response: f32,
  xFull: f32,
  yFull: f32,
  octaveF: f32,
  scaleF: f32,
};

struct OrientParams {
  w: u32,
  h: u32,
  numCands: u32,
  maxOut: u32,
  octave: u32,
  scaleIdx: u32,
  maxOrientations: u32,
  octaveScale: f32,
  targetW: f32,
  targetH: f32,
  _p0: f32,
  _p1: f32,
};

// Oriented keypoint: (xOct, yOct, sigmaOct, response, xFull, yFull, sigmaFull, angle)
struct OrientedKp {
  xOct: f32,
  yOct: f32,
  sigmaOct: f32,
  response: f32,
  xFull: f32,
  yFull: f32,
  sigmaFull: f32,
  angle: f32,
};

struct DescParams {
  w: u32,
  h: u32,
  numKps: u32,
  octave: u32,
  scaleIdx: u32,
  dstOffset: u32,
  _p1: u32,
  _p2: u32,
};

struct RgbParams {
  count: u32,
  nativeW: u32,
  nativeH: u32,
  _pad: u32,
};

// ---------------------------------------------------------------------------
// 1. rgbaTexToLuma: sample input RGBA texture with bilinear resize -> [0, 1] luma
// ---------------------------------------------------------------------------
// 1. rgbaTexToLuma: U0, T1, S2, RW3  [1 storage]
@group(0) @binding(0) var<uniform> rszP: ResizeParams;
@group(0) @binding(1) var inputTex: texture_2d<f32>;
@group(0) @binding(2) var inputSampler: sampler;
@group(0) @binding(3) var<storage, read_write> lumaOut: array<f32>;

fn sampleAreaRgba(x: u32, y: u32, premulAlpha: bool) -> vec4f {
  let dstWf = f32(rszP.dstW);
  let dstHf = f32(rszP.dstH);
  if (rszP.srcW <= rszP.dstW && rszP.srcH <= rszP.dstH) {
    let u = (f32(x) + 0.5) / dstWf;
    let v = (f32(y) + 0.5) / dstHf;
    let c = textureSampleLevel(inputTex, inputSampler, vec2f(u, v), 0.0);
    if (premulAlpha) {
      let a = clamp(c.a, 0.0, 1.0);
      return vec4f(c.rgb * a, 1.0);
    }
    return c;
  }
  let x0 = f32(x) / dstWf;
  let x1 = f32(x + 1u) / dstWf;
  let y0 = f32(y) / dstHf;
  let y1 = f32(y + 1u) / dstHf;
  let scaleX = f32(rszP.srcW) / dstWf;
  let scaleY = f32(rszP.srcH) / dstHf;
  let tapsX = select(1u, min(6u, u32(ceil(scaleX))), rszP.srcW > rszP.dstW);
  let tapsY = select(1u, min(6u, u32(ceil(scaleY))), rszP.srcH > rszP.dstH);
  let invX = 1.0 / f32(tapsX);
  let invY = 1.0 / f32(tapsY);
  var acc = vec3f(0.0, 0.0, 0.0);
  var accA = 0.0;
  for (var ty = 0u; ty < tapsY; ty++) {
    let v = mix(y0, y1, (f32(ty) + 0.5) * invY);
    for (var tx = 0u; tx < tapsX; tx++) {
      let u = mix(x0, x1, (f32(tx) + 0.5) * invX);
      let c = textureSampleLevel(inputTex, inputSampler, vec2f(u, v), 0.0);
      if (premulAlpha) {
        let a = clamp(c.a, 0.0, 1.0);
        acc += c.rgb * a;
      } else {
        acc += c.rgb;
      }
      accA += c.a;
    }
  }
  let invN = invX * invY;
  return vec4f(acc * invN, accA * invN);
}

@compute @workgroup_size(16, 16)
fn rgbaTexToLuma(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= rszP.dstW || y >= rszP.dstH) { return; }
  let c = sampleAreaRgba(x, y, false);
  // Rec. 601 luma matching websfm-core grayscale conversion.
  let g = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  lumaOut[y * rszP.dstW + x] = g;
}

// ---------------------------------------------------------------------------
// 2. Separable Gaussian blur (horizontal & vertical, clamped border)
// ---------------------------------------------------------------------------
// 2. gaussBlurH: U4, R5, R6, RW7  [3 storage]
//    gaussBlurV: U4, R5, R6, RW7, R12, RW14  [5 storage]
@group(0) @binding(4) var<uniform> blurP: BlurParams;
@group(0) @binding(5) var<storage, read> blurIn: array<f32>;
@group(0) @binding(6) var<storage, read> blurKernel: array<f32>;
@group(0) @binding(7) var<storage, read_write> blurOut: array<f32>;
@group(0) @binding(12) var<storage, read> blurPrev: array<f32>;
@group(0) @binding(14) var<storage, read_write> dogOut: array<f32>;

var<workgroup> tileH: array<f32, 768>; // 16 rows x (16 + 2 * 16) cols
var<workgroup> tileV: array<f32, 768>; // (16 + 2 * 16) rows x 16 cols

@compute @workgroup_size(16, 16)
fn gaussBlurH(
  @builtin(workgroup_id) wgid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(global_invocation_id) gid: vec3u,
) {
  let validSize = blurP.w > 0u && blurP.h > 0u;
  let maxX = i32(max(blurP.w, 1u)) - 1;
  let maxY = i32(max(blurP.h, 1u)) - 1;
  let rad = i32(min(blurP.radius, 16u));
  let lx = i32(lid.x);
  let ly = i32(lid.y);
  let x = i32(gid.x);
  let y = i32(gid.y);
  let loadRow = u32(clamp(y, 0, maxY)) * blurP.w;
  let baseX = i32(wgid.x) * 16 - 16;
  let tileRow = ly * 48;

  // Cooperatively load center [16..31], left apron [16-rad..15], right apron [32..31+rad].
  if (validSize) {
    let cx = u32(clamp(baseX + lx + 16, 0, maxX));
    tileH[tileRow + lx + 16] = blurIn[loadRow + cx];
    if (lx >= 16 - rad) {
      let lxCoord = u32(clamp(baseX + lx, 0, maxX));
      tileH[tileRow + lx] = blurIn[loadRow + lxCoord];
    }
    if (lx < rad) {
      let rxCoord = u32(clamp(baseX + lx + 32, 0, maxX));
      tileH[tileRow + lx + 32] = blurIn[loadRow + rxCoord];
    }
  }
  workgroupBarrier();

  if (validSize && x <= maxX && y <= maxY) {
    let tMid = tileRow + lx + 16;
    var sum = tileH[tMid] * blurKernel[0];
    for (var k = 1; k <= rad; k++) {
      sum += (tileH[tMid - k] + tileH[tMid + k]) * blurKernel[u32(k)];
    }
    let idx = u32(y) * blurP.w + u32(x);
    blurOut[idx] = sum;
  }
}

@compute @workgroup_size(16, 16)
fn gaussBlurV(
  @builtin(workgroup_id) wgid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(global_invocation_id) gid: vec3u,
) {
  let validSize = blurP.w > 0u && blurP.h > 0u;
  let maxX = i32(max(blurP.w, 1u)) - 1;
  let maxY = i32(max(blurP.h, 1u)) - 1;
  let rad = i32(min(blurP.radius, 16u));
  let lx = i32(lid.x);
  let ly = i32(lid.y);
  let x = i32(gid.x);
  let y = i32(gid.y);
  let loadX = u32(clamp(x, 0, maxX));
  let baseY = i32(wgid.y) * 16 - 16;

  // Cooperatively load center [16..31], top apron [16-rad..15], bottom apron [32..31+rad].
  if (validSize) {
    let cy = u32(clamp(baseY + ly + 16, 0, maxY));
    tileV[(ly + 16) * 16 + lx] = blurIn[cy * blurP.w + loadX];
    if (ly >= 16 - rad) {
      let ty = u32(clamp(baseY + ly, 0, maxY));
      tileV[ly * 16 + lx] = blurIn[ty * blurP.w + loadX];
    }
    if (ly < rad) {
      let by = u32(clamp(baseY + ly + 32, 0, maxY));
      tileV[(ly + 32) * 16 + lx] = blurIn[by * blurP.w + loadX];
    }
  }
  workgroupBarrier();

  if (validSize && x <= maxX && y <= maxY) {
    let tMid = (ly + 16) * 16 + lx;
    var sum = tileV[tMid] * blurKernel[0];
    for (var k = 1; k <= rad; k++) {
      sum += (tileV[tMid - k * 16] + tileV[tMid + k * 16]) * blurKernel[u32(k)];
    }
    let idx = u32(y) * blurP.w + u32(x);
    if (blurP.mode != 2u) {
      blurOut[idx] = sum;
    }
    if (blurP.mode != 0u) {
      dogOut[idx] = sum - blurPrev[idx];
    }
  }
}

// ---------------------------------------------------------------------------
// 3. downsample2x: decimate octave base image
// ---------------------------------------------------------------------------
// 3. downsample2x: U8, R9, RW10  [2 storage]
@group(0) @binding(8) var<uniform> downP: DownParams;
@group(0) @binding(9) var<storage, read> downIn: array<f32>;
@group(0) @binding(10) var<storage, read_write> downOut: array<f32>;

@compute @workgroup_size(16, 16)
fn downsample2x(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= downP.dstW || y >= downP.dstH) { return; }
  let sx = min(x * 2u, downP.srcW - 1u);
  let sy = min(y * 2u, downP.srcH - 1u);
  downOut[y * downP.dstW + x] = downIn[sy * downP.srcW + sx];
}

// ---------------------------------------------------------------------------
// 4. detectExtremaNms: 3x3x3 extrema + 5-iter 3D quadratic refinement + Harris edge filter
// ---------------------------------------------------------------------------
// 4. detectExtremaNms: U15, R16, R17, R18, RW19, RW20  [5 storage]
@group(0) @binding(15) var<uniform> extP: ExtremaParams;
@group(0) @binding(16) var<storage, read> dogPrev: array<f32>;
@group(0) @binding(17) var<storage, read> dogCurr: array<f32>;
@group(0) @binding(18) var<storage, read> dogNext: array<f32>;
@group(0) @binding(19) var<storage, read_write> candCount: array<atomic<u32>>;
@group(0) @binding(20) var<storage, read_write> candOut: array<CandKp>;

fn solve3x3Sym(
  h00: f32, h01: f32, h02: f32,
  h11: f32, h12: f32, h22: f32,
  b0: f32, b1: f32, b2: f32,
) -> vec4f {
  // Returns (x, y, z, ok) solving H * sol = -b via adjugate / det.
  let c00 = h11 * h22 - h12 * h12;
  let c01 = h02 * h12 - h01 * h22;
  let c02 = h01 * h12 - h02 * h11;
  let c11 = h00 * h22 - h02 * h02;
  let c12 = h01 * h02 - h00 * h12;
  let c22 = h00 * h11 - h01 * h01;
  let det = h00 * c00 + h01 * c01 + h02 * c02;
  if (abs(det) < 1e-12) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  let inv = -1.0 / det;
  let x = (c00 * b0 + c01 * b1 + c02 * b2) * inv;
  let y = (c01 * b0 + c11 * b1 + c12 * b2) * inv;
  let z = (c02 * b0 + c12 * b1 + c22 * b2) * inv;
  return vec4f(x, y, z, 1.0);
}

@compute @workgroup_size(16, 16)
fn detectExtremaNms(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  let w = extP.w;
  let h = extP.h;
  if (x < 2u || y < 2u || x + 2u >= w || y + 2u >= h) { return; }

  let cIdx = y * w + x;
  let val = dogCurr[cIdx];
  let preThresh = 0.8 * extP.contrastThresh;
  if (abs(val) < preThresh) { return; }

  var isMax = true;
  var isMin = true;
  for (var dy = -1; dy <= 1; dy++) {
    let yy = u32(i32(y) + dy);
    let rOff = yy * w;
    for (var dx = -1; dx <= 1; dx++) {
      let xx = u32(i32(x) + dx);
      let idx = rOff + xx;
      let vp = dogPrev[idx];
      let vn = dogNext[idx];
      if (vp >= val || vn >= val) { isMax = false; }
      if (vp <= val || vn <= val) { isMin = false; }
      if (dx != 0 || dy != 0) {
        let vc = dogCurr[idx];
        if (vc >= val) { isMax = false; }
        if (vc <= val) { isMin = false; }
      }
      if (!isMax && !isMin) { return; }
    }
  }

  // 5-iteration 3D quadratic Taylor refinement (Lowe 2004).
  var ix = i32(x);
  var iy = i32(y);
  var ox = 0.0;
  var oy = 0.0;
  var os = 0.0;
  var refVal = val;
  var finalDxx = 0.0;
  var finalDyy = 0.0;
  var finalDxy = 0.0;
  var converged = false;
  let maxX = i32(w) - 2;
  let maxY = i32(h) - 2;
  let maxStep = f32(max(w, h));

  for (var it = 0; it < 5; it++) {
    let ux = u32(ix);
    let uy = u32(iy);
    let cc = dogCurr[uy * w + ux];
    let dx = 0.5 * (dogCurr[uy * w + ux + 1u] - dogCurr[uy * w + ux - 1u]);
    let dy = 0.5 * (dogCurr[(uy + 1u) * w + ux] - dogCurr[(uy - 1u) * w + ux]);
    let ds = 0.5 * (dogNext[uy * w + ux] - dogPrev[uy * w + ux]);

    let dxx = dogCurr[uy * w + ux + 1u] + dogCurr[uy * w + ux - 1u] - 2.0 * cc;
    let dyy = dogCurr[(uy + 1u) * w + ux] + dogCurr[(uy - 1u) * w + ux] - 2.0 * cc;
    let dss = dogNext[uy * w + ux] + dogPrev[uy * w + ux] - 2.0 * cc;
    let dxy = 0.25 * (
      dogCurr[(uy + 1u) * w + ux + 1u] - dogCurr[(uy + 1u) * w + ux - 1u] -
      dogCurr[(uy - 1u) * w + ux + 1u] + dogCurr[(uy - 1u) * w + ux - 1u]
    );
    let dxs = 0.25 * (
      dogNext[uy * w + ux + 1u] - dogNext[uy * w + ux - 1u] -
      dogPrev[uy * w + ux + 1u] + dogPrev[uy * w + ux - 1u]
    );
    let dys = 0.25 * (
      dogNext[(uy + 1u) * w + ux] - dogNext[(uy - 1u) * w + ux] -
      dogPrev[(uy + 1u) * w + ux] + dogPrev[(uy - 1u) * w + ux]
    );

    let sol = solve3x3Sym(dxx, dxy, dxs, dyy, dys, dss, dx, dy, ds);
    if (sol.w < 0.5) { return; }
    ox = sol.x;
    oy = sol.y;
    os = sol.z;
    if (!(abs(ox) < 1e6 && abs(oy) < 1e6 && abs(os) < 1e6)) { return; }
    if (abs(ox) < 0.5 && abs(oy) < 0.5) {
      if (abs(os) >= 0.5) { return; }
      refVal = cc + 0.5 * (dx * ox + dy * oy + ds * os);
      finalDxx = dxx;
      finalDyy = dyy;
      finalDxy = dxy;
      converged = true;
      break;
    }
    ix = ix + i32(round(clamp(ox, -maxStep, maxStep)));
    iy = iy + i32(round(clamp(oy, -maxStep, maxStep)));
    if (ix < 2 || iy < 2 || ix > maxX || iy > maxY) { return; }
  }

  if (!converged || abs(refVal) < extP.contrastThresh) { return; }

  // Edge response rejection (trace^2 / det < (r+1)^2 / r), reusing final Taylor Hessian terms.
  let tr = finalDxx + finalDyy;
  let det = finalDxx * finalDyy - finalDxy * finalDxy;
  let r = extP.edgeThresh;
  let ratioLim = ((r + 1.0) * (r + 1.0)) / r;
  if (det <= 0.0 || tr * tr >= ratioLim * det) { return; }

  let slot = atomicAdd(&candCount[0], 1u);
  if (slot >= extP.maxCands) { return; }

  let xOct = f32(ix) + ox;
  let yOct = f32(iy) + oy;
  let sEff = f32(extP.scaleIdx) + os;
  let sigmaOct = extP.sigmaBase * pow(extP.sigmaK, sEff);
  let xFull = xOct * extP.octaveScale;
  let yFull = yOct * extP.octaveScale;
  candOut[slot] = CandKp(
    xOct,
    yOct,
    sigmaOct * extP.octaveScale,
    abs(refVal),
    xFull,
    yFull,
    f32(extP.octave),
    f32(extP.scaleIdx),
  );
}

// ---------------------------------------------------------------------------
// 6. assignOrientations: 1 workgroup (64 threads) per candidate keypoint
// ---------------------------------------------------------------------------
// 6. assignOrientations: U21, R22, R23, RW24, RW25  [4 storage]
@group(0) @binding(21) var<uniform> oriP: OrientParams;
@group(0) @binding(22) var<storage, read> gaussImg: array<f32>;
@group(0) @binding(23) var<storage, read> candIn: array<CandKp>;
@group(0) @binding(24) var<storage, read_write> outCount: array<atomic<u32>>;
@group(0) @binding(25) var<storage, read_write> kpOut: array<OrientedKp>;

const ORI_FIXED_SCALE: f32 = 16384.0;
var<workgroup> oriHistAtom: array<atomic<i32>, 36>;
var<workgroup> oriHist: array<f32, 36>;
var<workgroup> oriSmooth: array<f32, 36>;

@compute @workgroup_size(64)
fn assignOrientations(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let cIdx = wid.x;
  let tid = lid.x;
  let activeCand = cIdx < oriP.numCands;

  var c = CandKp(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  var sigmaOct = 1.0;
  if (activeCand) {
    c = candIn[cIdx];
    sigmaOct = c.sigmaFull / oriP.octaveScale;
  }

  if (tid < 36u) {
    atomicStore(&oriHistAtom[tid], 0);
  }
  workgroupBarrier();

  if (activeCand) {
    let winSigma = 1.5 * sigmaOct;
    let rad = clamp(i32(ceil(3.0 * winSigma)), 1, 18);
    let inv2SigSq = 1.0 / (2.0 * winSigma * winSigma);
    let cx = i32(round(c.xOct));
    let cy = i32(round(c.yOct));
    let w = i32(oriP.w);
    let h = i32(oriP.h);

    let radC = min(rad, 15);
    let span = 2 * radC + 1;
    let nPix = u32(span * span);

    for (var p = tid; p < nPix; p += 64u) {
      let dy = i32(p / u32(span)) - radC;
      let dx = i32(p % u32(span)) - radC;
      let py = cy + dy;
      let px = cx + dx;
      if (py < 1 || py >= h - 1 || px < 1 || px >= w - 1) { continue; }
      let row = u32(py) * oriP.w;
      let u = u32(px);
      let gx = gaussImg[row + u + 1u] - gaussImg[row + u - 1u];
      let gy = gaussImg[row + oriP.w + u] - gaussImg[row - oriP.w + u];
      let mag = sqrt(gx * gx + gy * gy);
      if (mag <= 1e-7) { continue; }
      let dxf = f32(px) - c.xOct;
      let dyf = f32(py) - c.yOct;
      let wgt = exp(-(dxf * dxf + dyf * dyf) * inv2SigSq);
      var ang = atan2(gy, gx);
      if (ang < 0.0) { ang += TWO_PI; }
      let bin = min(35u, u32(floor((ang / TWO_PI) * 36.0)));
      let qv = i32(round(mag * wgt * ORI_FIXED_SCALE));
      if (qv > 0) {
        atomicAdd(&oriHistAtom[bin], qv);
      }
    }
  }
  workgroupBarrier();

  if (tid < 36u) {
    oriHist[tid] = f32(atomicLoad(&oriHistAtom[tid]));
  }
  workgroupBarrier();

  // Single exact 5-tap pass equivalent to 2x circular [0.25, 0.5, 0.25] smoothing (1 barrier vs 4).
  if (tid < 36u) {
    let hL2 = oriHist[(tid + 34u) % 36u];
    let hL1 = oriHist[(tid + 35u) % 36u];
    let hC = oriHist[tid];
    let hR1 = oriHist[(tid + 1u) % 36u];
    let hR2 = oriHist[(tid + 2u) % 36u];
    oriSmooth[tid] = 0.0625 * (hL2 + hR2) + 0.25 * (hL1 + hR1) + 0.375 * hC;
  }
  workgroupBarrier();

  if (activeCand && tid == 0u) {
    var maxPeak = 0.0;
    for (var b = 0u; b < 36u; b++) {
      maxPeak = max(maxPeak, oriSmooth[b]);
    }
    if (maxPeak <= 1e-7) { return; }
    let thresh = 0.8 * maxPeak;
    var bestB = 0u;
    var bestV = -1.0;
    var secB = 0u;
    var secV = -1.0;

    for (var b = 0u; b < 36u; b++) {
      let v = oriSmooth[b];
      let vl = oriSmooth[(b + 35u) % 36u];
      let vr = oriSmooth[(b + 1u) % 36u];
      if (v >= vl && v > vr && v >= thresh) {
        if (v > bestV) {
          secB = bestB;
          secV = bestV;
          bestB = b;
          bestV = v;
        } else if (v > secV) {
          secB = b;
          secV = v;
        }
      }
    }

    let nEmit = select(0u, select(1u, min(oriP.maxOrientations, 2u), secV >= thresh), bestV >= thresh);
    for (var e = 0u; e < nEmit; e++) {
      let b = select(bestB, secB, e == 1u);
      let vl = oriSmooth[(b + 35u) % 36u];
      let vc = oriSmooth[b];
      let vr = oriSmooth[(b + 1u) % 36u];
      let denom = vl - 2.0 * vc + vr;
      var interp = 0.0;
      if (abs(denom) > 1e-9) {
        interp = clamp(0.5 * (vl - vr) / denom, -0.5, 0.5);
      }
      var ang = ((f32(b) + 0.5 + interp) * TWO_PI) / 36.0;
      if (ang >= TWO_PI) { ang -= TWO_PI; }
      if (ang < 0.0) { ang += TWO_PI; }
      let slot = atomicAdd(&outCount[0], 1u);
      if (slot < oriP.maxOut) {
        kpOut[slot] = OrientedKp(
          c.xOct,
          c.yOct,
          sigmaOct,
          c.response,
          c.xFull,
          c.yFull,
          c.sigmaFull,
          ang,
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 7. extractRootSiftU8: 1 workgroup (64 threads) per surviving keypoint
//    Accumulates rotated 4x4x8 trilinear histogram in workgroup atomic<i32>
//    fixed-point (exact, fast, zero dynamic-indexed var<function> arrays!),
//    then L2-norm -> clip 0.2 -> L2-norm -> RootSIFT -> pack 4 x u8 into u32.
// ---------------------------------------------------------------------------
// 7. extractRootSiftU8: U26, R27, R28, RW29  [3 storage]
@group(0) @binding(26) var<uniform> descP: DescParams;
@group(0) @binding(27) var<storage, read> dGauss: array<f32>;
@group(0) @binding(28) var<storage, read> dKps: array<OrientedKp>;
@group(0) @binding(29) var<storage, read_write> descOutU32: array<u32>;

const HIST_FIXED_SCALE: f32 = 16384.0;
var<workgroup> histAtom: array<atomic<i32>, 128>;
var<workgroup> histF32: array<f32, 128>;
var<workgroup> reduceBuf: array<f32, 64>;

@compute @workgroup_size(64)
fn extractRootSiftU8(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let kpIdx = wid.x;
  let tid = lid.x;
  let activeKp = kpIdx < descP.numKps;

  atomicStore(&histAtom[tid], 0);
  atomicStore(&histAtom[tid + 64u], 0);
  workgroupBarrier();

  if (activeKp) {
    let kp = dKps[kpIdx];
    let w = i32(descP.w);
    let h = i32(descP.h);
    let histWidth = 3.0 * kp.sigmaOct;
    let rad = clamp(i32(round(histWidth * 1.41421356 * 2.5)), 2, 36);
    let cosT = cos(kp.angle);
    let sinT = sin(kp.angle);
    let invExp = -1.0 / 8.0; // -1 / (2 * (d/2)^2), d=4
    let halfSpan = 2.5 * histWidth;
    let baseX = i32(round(kp.xOct));
    let baseY = i32(round(kp.yOct));
    let yMin = max(1 - baseY, -rad);
    let yMax = min(h - 2 - baseY, rad);
    let minDxBound = max(1 - baseX, -rad);
    let maxDxBound = min(w - 2 - baseX, rad);
    let xBias = kp.xOct - f32(baseX);
    var pixelIdx = 0u;

    // Walk tight per-row intervals of the rotated square/diamond, skipping ~50% empty corners.
    for (var dy = yMin; dy <= yMax; dy++) {
      let py = baseY + dy;
      let dyf = f32(py) - kp.yOct;
      var lo = -1e9;
      var hi = 1e9;
      if (abs(sinT) > 1e-6) {
        let a = (dyf * cosT - halfSpan) / sinT;
        let b = (dyf * cosT + halfSpan) / sinT;
        lo = max(lo, min(a, b));
        hi = min(hi, max(a, b));
      } else if (abs(dyf * cosT) >= halfSpan) {
        continue;
      }
      if (abs(cosT) > 1e-6) {
        let a = (-dyf * sinT - halfSpan) / cosT;
        let b = (-dyf * sinT + halfSpan) / cosT;
        lo = max(lo, min(a, b));
        hi = min(hi, max(a, b));
      } else if (abs(dyf * sinT) >= halfSpan) {
        continue;
      }
      let dxMin = max(minDxBound, i32(floor(xBias + lo)));
      let dxMax = min(maxDxBound, i32(ceil(xBias + hi)));
      if (dxMin > dxMax) { continue; }
      let rowLen = u32(dxMax - dxMin + 1);
      let startIdx = (tid + 64u - (pixelIdx & 63u)) & 63u;
      let row = u32(py) * descP.w;

      for (var local = startIdx; local < rowLen; local += 64u) {
        let dx = dxMin + i32(local);
        let px = baseX + dx;
        let dxf = f32(px) - kp.xOct;
        let rRot = (-(dxf * sinT) + dyf * cosT) / histWidth;
        let cRot = (dxf * cosT + dyf * sinT) / histWidth;
        let rBin = rRot + 1.5;
        let cBin = cRot + 1.5;
        if (rBin <= -1.0 || rBin >= 4.0 || cBin <= -1.0 || cBin >= 4.0) { continue; }

        let u = u32(px);
        let gx = dGauss[row + u + 1u] - dGauss[row + u - 1u];
        let gy = dGauss[row + descP.w + u] - dGauss[row - descP.w + u];
        let mag = sqrt(gx * gx + gy * gy);
        if (mag <= 1e-7) { continue; }

        var ang = atan2(gy, gx) - kp.angle;
        while (ang < 0.0) { ang += TWO_PI; }
        while (ang >= TWO_PI) { ang -= TWO_PI; }
        let oBin = (ang / TWO_PI) * 8.0;
        let wgt = mag * exp((rRot * rRot + cRot * cRot) * invExp);

        let r0 = i32(floor(rBin));
        let c0 = i32(floor(cBin));
        let o0 = i32(floor(oBin));
        let dr = rBin - f32(r0);
        let dc = cBin - f32(c0);
        let do_ = oBin - f32(o0);

        for (var ri = 0; ri < 2; ri++) {
          let rb = r0 + ri;
          if (rb < 0 || rb >= 4) { continue; }
          let wr = select(1.0 - dr, dr, ri == 1);
          for (var ci = 0; ci < 2; ci++) {
            let cb = c0 + ci;
            if (cb < 0 || cb >= 4) { continue; }
            let wc = wr * select(1.0 - dc, dc, ci == 1);
            for (var oi = 0; oi < 2; oi++) {
              let ob = (o0 + oi) & 7;
              let wo = wc * select(1.0 - do_, do_, oi == 1);
              let hIdx = u32((rb * 4 + cb) * 8 + ob);
              let qv = i32(round(wgt * wo * HIST_FIXED_SCALE));
              if (qv > 0) {
                atomicAdd(&histAtom[hIdx], qv);
              }
            }
          }
        }
      }
      pixelIdx += rowLen;
    }
  }
  workgroupBarrier();

  let f0 = f32(atomicLoad(&histAtom[tid]));
  let f1 = f32(atomicLoad(&histAtom[tid + 64u]));
  histF32[tid] = f0;
  histF32[tid + 64u] = f1;
  reduceBuf[tid] = f0 * f0 + f1 * f1;
  workgroupBarrier();

  // Unrolled 64-thread tree reduction for L2 norm (strictly uniform control flow).
  if (tid < 32u) { reduceBuf[tid] += reduceBuf[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { reduceBuf[tid] += reduceBuf[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { reduceBuf[tid] += reduceBuf[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { reduceBuf[tid] += reduceBuf[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { reduceBuf[tid] += reduceBuf[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { reduceBuf[tid] += reduceBuf[tid + 1u]; }
  workgroupBarrier();

  let invL2 = 1.0 / (sqrt(reduceBuf[0]) + 1e-12);
  let c0 = min(0.2, histF32[tid] * invL2);
  let c1 = min(0.2, histF32[tid + 64u] * invL2);
  histF32[tid] = c0;
  histF32[tid + 64u] = c1;
  reduceBuf[tid] = c0 * c0 + c1 * c1;
  workgroupBarrier();

  if (tid < 32u) { reduceBuf[tid] += reduceBuf[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { reduceBuf[tid] += reduceBuf[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { reduceBuf[tid] += reduceBuf[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { reduceBuf[tid] += reduceBuf[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { reduceBuf[tid] += reduceBuf[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { reduceBuf[tid] += reduceBuf[tid + 1u]; }
  workgroupBarrier();

  let invL2b = 1.0 / (sqrt(reduceBuf[0]) + 1e-12);
  let n0 = histF32[tid] * invL2b;
  let n1 = histF32[tid + 64u] * invL2b;
  histF32[tid] = n0;
  histF32[tid + 64u] = n1;
  // L1 norm for RootSIFT conversion.
  reduceBuf[tid] = n0 + n1;
  workgroupBarrier();

  if (tid < 32u) { reduceBuf[tid] += reduceBuf[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { reduceBuf[tid] += reduceBuf[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { reduceBuf[tid] += reduceBuf[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { reduceBuf[tid] += reduceBuf[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { reduceBuf[tid] += reduceBuf[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { reduceBuf[tid] += reduceBuf[tid + 1u]; }
  workgroupBarrier();

  let l1 = reduceBuf[0];
  let invL1 = select(0.0, 1.0 / l1, l1 > 1e-12);
  histF32[tid] = clamp(round(sqrt(max(0.0, n0 * invL1)) * 512.0), 0.0, 255.0);
  histF32[tid + 64u] = clamp(round(sqrt(max(0.0, n1 * invL1)) * 512.0), 0.0, 255.0);
  workgroupBarrier();

  // Pack 4 x u8 into one u32 word (32 words per descriptor, exact matchDp4a.wgsl layout).
  if (activeKp && tid < 32u) {
    let b = tid * 4u;
    let packed =
      u32(histF32[b]) |
      (u32(histF32[b + 1u]) << 8u) |
      (u32(histF32[b + 2u]) << 16u) |
      (u32(histF32[b + 3u]) << 24u);
    descOutU32[(descP.dstOffset + kpIdx) * 32u + tid] = packed;
  }
}

// ---------------------------------------------------------------------------
// 8. sampleKeypointRgb: sample native inputTex at keypoint (x, y) coords
//    Pack r | (g << 8) | (b << 16) into u32 (eliminates full-image CPU readback).
// ---------------------------------------------------------------------------
// 8. sampleKeypointRgb: U30, T1, S2, R31, RW32  [2 storage]
@group(0) @binding(30) var<uniform> rgbP: RgbParams;
@group(0) @binding(31) var<storage, read> rgbCoords: array<vec2f>;
@group(0) @binding(32) var<storage, read_write> rgbOutU32: array<u32>;

@compute @workgroup_size(64)
fn sampleKeypointRgb(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= rgbP.count) { return; }
  let coord = rgbCoords[idx];
  let uv = vec2f(
    (coord.x + 0.5) / f32(rgbP.nativeW),
    (coord.y + 0.5) / f32(rgbP.nativeH),
  );
  let c = textureSampleLevel(inputTex, inputSampler, uv, 0.0);
  let r = u32(round(clamp(c.r, 0.0, 1.0) * 255.0));
  let g = u32(round(clamp(c.g, 0.0, 1.0) * 255.0));
  let b = u32(round(clamp(c.b, 0.0, 1.0) * 255.0));
  rgbOutU32[idx] = r | (g << 8u) | (b << 16u);
}

// ---------------------------------------------------------------------------
// 9. rgbaTexToPrewarmRgba: bilinearly resize native inputTex onto opaque black
//    for zero-redundancy 3DGS training photo prewarm in the same GPU decode.
// ---------------------------------------------------------------------------
// 9. rgbaTexToPrewarmRgba: U0, T1, S2, RW33  [1 storage]
@group(0) @binding(33) var<storage, read_write> prewarmOutU32: array<u32>;

@compute @workgroup_size(16, 16)
fn rgbaTexToPrewarmRgba(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= rszP.dstW || y >= rszP.dstH) { return; }
  // Premultiplied alpha averaged per tap before rounding eliminates straight-alpha bleed.
  let c = sampleAreaRgba(x, y, true);
  let r = u32(round(clamp(c.r, 0.0, 1.0) * 255.0));
  let g = u32(round(clamp(c.g, 0.0, 1.0) * 255.0));
  let b = u32(round(clamp(c.b, 0.0, 1.0) * 255.0));
  prewarmOutU32[y * rszP.dstW + x] = r | (g << 8u) | (b << 16u) | (255u << 24u);
}
