// ---------------------------------------------------------------------------
// Matrix-free Schur-complement Levenberg-Marquardt Bundle Adjustment (Soft-L1)
//
// Atomic-free, fully deterministic WebGPU compute kernels supporting COLMAP
// camera models:
//   0: SIMPLE_PINHOLE  [f, cx, cy]
//   1: PINHOLE         [fx, fy, cx, cy]
//   2: SIMPLE_RADIAL   [f, cx, cy, k1]
//   3: RADIAL          [f, cx, cy, k1, k2]
//   4: OPENCV          [fx, fy, cx, cy, k1, k2, p1, p2]
//
// Coordinate centering:
//   - 3D points `ptXyz` and image translations `imgPose[9..11]` are shifted
//     on the host in Float64 around the scene median point.
//   - Observed keypoints `obsStatic.u/v` are centered by each camera's
//     initial principal point `(cx0, cy0)` in Float64; `camParams[2..3]`
//     (or `[1..2]` for 1-focal models) store `(cx - cx0, cy - cy0)`.
//
// NOTE: Each entry point uses its own explicit GPUBindGroupLayout in
// `gpuSchurBa.ts`, binds at most 8 storage buffers (within WebGPU's baseline
// guarantee), and writes every bound `read_write` buffer.
// ---------------------------------------------------------------------------

const WG_SIZE: u32 = 64u;
const CAM_PARAM_STRIDE: u32 = 12u;
const IMG_POSE_STRIDE: u32 = 12u;
const MODEL_SIMPLE_PINHOLE: u32 = 0u;
const MODEL_PINHOLE: u32 = 1u;
const MODEL_SIMPLE_RADIAL: u32 = 2u;
const MODEL_RADIAL: u32 = 3u;
const MODEL_OPENCV: u32 = 4u;

const CAM_BLOCK_STRIDE: u32 = 36u; // 8 * 9 / 2 lower-triangle entries
const MAX_POSE_FREE: u32 = 6u;
const MAX_CAM_FREE: u32 = 8u;
const MAX_POSE_TRI: u32 = 21u; // 6 * 7 / 2

struct BaUniforms {
  numObs: u32,
  numPts: u32,
  numY: u32,
  numImages: u32,
  numCameras: u32,
  numCamChunks: u32,
  invRadius: f32,
  depthEps: f32,
};

struct ObsStatic {
  pt: u32,
  img: u32,
  cam: u32,
  csrStart: u32,
  u: f32,       // obs_u - cx0[cam]
  v: f32,       // obs_v - cy0[cam]
  csrLen: u32,
  _pad: u32,
};

struct ImgStatic {
  poseIdx0: i32,
  poseIdx1: i32,
  poseIdx2: i32,
  poseIdx3: i32,
  poseIdx4: i32,
  poseIdx5: i32,
  obsStart: u32,
  obsEnd: u32,
  poseStart: i32,
  poseLen: u32,
  blockOff: u32,
  _pad: u32,
};

struct CamStatic {
  kind: u32,
  obsStart: u32,
  obsEnd: u32,
  blockOff: u32,
  numFree: u32,
  blockStart: i32,
  _pad0: u32,
  _pad1: u32,
  paramIdx: array<i32, 12>,
  freeCols: array<u32, 8>,
};

struct ObsEval {
  jx0: vec3f,
  wrx: f32,
  jx1: vec3f,
  wry: f32,
  s0: f32,
  s1: f32,
  valid: u32,
  _pad: u32,
};

struct PtNormal {
  v00: f32,
  v01: f32,
  v02: f32,
  v11: f32,
  v12: f32,
  v22: f32,
  gx0: f32,
  gx1: f32,
  gx2: f32,
  _p0: f32,
  _p1: f32,
  _p2: f32,
};

struct PtVinv {
  v00: f32,
  v01: f32,
  v02: f32,
  v11: f32,
  v12: f32,
  v22: f32,
  vgx0: f32,
  vgx1: f32,
  vgx2: f32,
  ok: f32,
  _p0: f32,
  _p1: f32,
};

// Shared group-0 binding declarations. Each entry point only statically
// references the bindings listed in its dedicated GPUBindGroupLayout.
@group(0) @binding(0)  var<uniform> uniforms: BaUniforms;
@group(0) @binding(1)  var<storage, read> obsStatic: array<ObsStatic>;
@group(0) @binding(2)  var<storage, read> imgStatic: array<ImgStatic>;
@group(0) @binding(3)  var<storage, read> camStatic: array<CamStatic>;
@group(0) @binding(4)  var<storage, read> sceneParams: array<f32>; // [imgPose (12*numImages), camParams (12*numCameras)]
@group(0) @binding(5)  var<storage, read> ptXyz: array<vec4f>;
@group(0) @binding(6)  var<storage, read_write> obsEvalRW: array<ObsEval>;
@group(0) @binding(7)  var<storage, read_write> obsJyRW: array<vec4f>;
@group(0) @binding(8)  var<storage, read_write> wgStats: array<vec4f>;
@group(0) @binding(9)  var<storage, read> ptPtr: array<u32>;
@group(0) @binding(10) var<storage, read> obsEvalR: array<ObsEval>;
@group(0) @binding(11) var<storage, read_write> ptNormalRW: array<PtNormal>;
@group(0) @binding(12) var<storage, read> ptNormalR: array<PtNormal>;
@group(0) @binding(13) var<storage, read_write> ptVinvRW: array<PtVinv>;
@group(0) @binding(14) var<storage, read> ptVinvR: array<PtVinv>;
@group(0) @binding(15) var<storage, read> obsJyR: array<vec4f>;
@group(0) @binding(16) var<storage, read> imgObsList: array<u32>;
@group(0) @binding(17) var<storage, read> camObsList: array<u32>;
@group(0) @binding(18) var<storage, read> camChunks: array<vec4u>; // (cam, start, end, outOff)
@group(0) @binding(19) var<storage, read_write> outY: array<f32>;
@group(0) @binding(20) var<storage, read_write> poseBlocks: array<f32>;
@group(0) @binding(21) var<storage, read_write> diagY: array<f32>;
@group(0) @binding(22) var<storage, read_write> camPartials: array<f32>;
@group(0) @binding(23) var<storage, read_write> camBlockPartials: array<f32>;
@group(0) @binding(24) var<storage, read> inY: array<f32>;
@group(0) @binding(25) var<storage, read_write> deltaXRW: array<vec4f>;
@group(0) @binding(26) var<storage, read> deltaXR: array<vec4f>;
// Resident-GPU batched PCG bindings (explicit per-entry layouts in gpuSchurBa.ts).
@group(0) @binding(27) var<uniform> pcgParams: vec4u; // (numY, numBlocks, numCamChunks, maxIters)
@group(0) @binding(28) var<storage, read_write> pcgScalars: array<f32>; // [rz, pAp, rNormSq, tolSq, done, qPrev, iter, pad]
@group(0) @binding(29) var<storage, read_write> pcgXRZ: array<vec4f>; // (xY, rY, zOrApY, dampY)
@group(0) @binding(30) var<storage, read> outYR: array<f32>;
@group(0) @binding(31) var<storage, read_write> inYRW: array<f32>;
@group(0) @binding(32) var<storage, read> pcgBlocks: array<vec4u>; // (start, len, lOff, invDOff)
@group(0) @binding(33) var<storage, read> pcgBlockData: array<f32>;
@group(0) @binding(34) var<storage, read> camPartialsR: array<f32>;
@group(0) @binding(35) var<storage, read> rhsYR: array<f32>;
@group(0) @binding(36) var<storage, read_write> pcgIndirect: array<u32>;

var<workgroup> wgBuf0: array<f32, 64>;
var<workgroup> wgBuf1: array<f32, 64>;
var<workgroup> wgU32: array<u32, 64>;
var<workgroup> wgVec: array<f32, 64u * 8u>;

fn isFiniteF32(v: f32) -> bool {
  return (v == v) && (abs(v) < 3.4e38);
}

fn lmDampDiagonal(diag: f32) -> f32 {
  var safeDiag = 0.0;
  if (diag > 0.0 && isFiniteF32(diag)) {
    safeDiag = diag;
  }
  return clamp(safeDiag, 1e-6, 1e32);
}

fn softL1Cost(sq: f32) -> f32 {
  // Numerically stable form of sqrt(1 + sq) - 1 (avoids cancellation for small sq).
  return sq / (sqrt(1.0 + sq) + 1.0);
}

fn getImgPoseIdx(img: ImgStatic, d: u32) -> i32 {
  switch (d) {
    case 0u: { return img.poseIdx0; }
    case 1u: { return img.poseIdx1; }
    case 2u: { return img.poseIdx2; }
    case 3u: { return img.poseIdx3; }
    case 4u: { return img.poseIdx4; }
    default: { return img.poseIdx5; }
  }
}

fn neumaierAdd(sum: ptr<function, f32>, comp: ptr<function, f32>, x: f32) {
  let s = *sum;
  let t = s + x;
  if (abs(s) >= abs(x)) {
    *comp += (s - t) + x;
  } else {
    *comp += (x - t) + s;
  }
  *sum = t;
}

fn wgReduceSum(tid: u32, val: f32) -> f32 {
  wgBuf0[tid] = val;
  workgroupBarrier();
  if (tid < 32u) { wgBuf0[tid] += wgBuf0[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgBuf0[tid] += wgBuf0[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgBuf0[tid] += wgBuf0[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgBuf0[tid] += wgBuf0[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgBuf0[tid] += wgBuf0[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { wgBuf0[tid] += wgBuf0[tid + 1u]; }
  workgroupBarrier();
  let res = wgBuf0[0];
  workgroupBarrier();
  return res;
}

fn wgReduceSumPair(tid: u32, v0: f32, v1: f32) -> vec2f {
  wgBuf0[tid] = v0;
  wgBuf1[tid] = v1;
  workgroupBarrier();
  if (tid < 32u) {
    wgBuf0[tid] += wgBuf0[tid + 32u];
    wgBuf1[tid] += wgBuf1[tid + 32u];
  }
  workgroupBarrier();
  if (tid < 16u) {
    wgBuf0[tid] += wgBuf0[tid + 16u];
    wgBuf1[tid] += wgBuf1[tid + 16u];
  }
  workgroupBarrier();
  if (tid < 8u) {
    wgBuf0[tid] += wgBuf0[tid + 8u];
    wgBuf1[tid] += wgBuf1[tid + 8u];
  }
  workgroupBarrier();
  if (tid < 4u) {
    wgBuf0[tid] += wgBuf0[tid + 4u];
    wgBuf1[tid] += wgBuf1[tid + 4u];
  }
  workgroupBarrier();
  if (tid < 2u) {
    wgBuf0[tid] += wgBuf0[tid + 2u];
    wgBuf1[tid] += wgBuf1[tid + 2u];
  }
  workgroupBarrier();
  if (tid < 1u) {
    wgBuf0[tid] += wgBuf0[tid + 1u];
    wgBuf1[tid] += wgBuf1[tid + 1u];
  }
  workgroupBarrier();
  let res = vec2f(wgBuf0[0], wgBuf1[0]);
  workgroupBarrier();
  return res;
}

fn wgReduceMax(tid: u32, val: f32) -> f32 {
  wgBuf0[tid] = val;
  workgroupBarrier();
  if (tid < 32u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 32u]); }
  workgroupBarrier();
  if (tid < 16u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 16u]); }
  workgroupBarrier();
  if (tid < 8u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 8u]); }
  workgroupBarrier();
  if (tid < 4u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 4u]); }
  workgroupBarrier();
  if (tid < 2u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 2u]); }
  workgroupBarrier();
  if (tid < 1u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 1u]); }
  workgroupBarrier();
  let res = wgBuf0[0];
  workgroupBarrier();
  return res;
}

fn wgReduceOrU32(tid: u32, val: u32) -> u32 {
  wgU32[tid] = val;
  workgroupBarrier();
  if (tid < 32u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 1u]; }
  workgroupBarrier();
  let res = wgU32[0];
  workgroupBarrier();
  return res;
}

struct ProjResult {
  u: f32,
  v: f32,
  ok: bool,
  dPoint0: vec3f,
  dPoint1: vec3f,
  dParam0: array<f32, 8>,
  dParam1: array<f32, 8>,
};

fn projectOnly(camOff: u32, kind: u32, xc: f32, yc: f32, zc: f32) -> vec3f {
  // Returns vec3f(u_centered, v_centered, ok ? 1.0 : 0.0).
  if (!(zc > uniforms.depthEps)) {
    return vec3f(0.0, 0.0, 0.0);
  }
  let invZ = 1.0 / zc;
  let a = xc * invZ;
  let b = yc * invZ;
  var mx = a;
  var my = b;
  var fx = 0.0;
  var fy = 0.0;
  var dcx = 0.0;
  var dcy = 0.0;

  if (kind == MODEL_SIMPLE_PINHOLE) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
  } else if (kind == MODEL_PINHOLE) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
  } else if (kind == MODEL_SIMPLE_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let r2 = a * a + b * b;
    let radial = 1.0 + k1 * r2;
    mx = a * radial;
    my = b * radial;
  } else if (kind == MODEL_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let k2 = sceneParams[camOff + 4u];
    let r2 = a * a + b * b;
    let radial = 1.0 + k1 * r2 + k2 * r2 * r2;
    mx = a * radial;
    my = b * radial;
  } else if (kind == MODEL_OPENCV) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
    let k1 = sceneParams[camOff + 4u];
    let k2 = sceneParams[camOff + 5u];
    let p1 = sceneParams[camOff + 6u];
    let p2 = sceneParams[camOff + 7u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let ab2 = 2.0 * a * b;
    mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    my = b * radial + p1 * (r2 + 2.0 * b * b) + p2 * ab2;
  } else {
    return vec3f(0.0, 0.0, 0.0);
  }

  let u = fx * mx + dcx;
  let v = fy * my + dcy;
  if (!isFiniteF32(u) || !isFiniteF32(v)) {
    return vec3f(0.0, 0.0, 0.0);
  }
  return vec3f(u, v, 1.0);
}

fn projectWithJacobian(camOff: u32, kind: u32, xc: f32, yc: f32, zc: f32) -> ProjResult {
  var res: ProjResult;
  res.u = 0.0;
  res.v = 0.0;
  res.ok = false;
  res.dPoint0 = vec3f(0.0);
  res.dPoint1 = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) {
    res.dParam0[i] = 0.0;
    res.dParam1[i] = 0.0;
  }

  if (!(zc > uniforms.depthEps)) { return res; }
  let invZ = 1.0 / zc;
  let a = xc * invZ;
  let b = yc * invZ;

  var mx = a;
  var my = b;
  var j00 = 1.0;
  var j01 = 0.0;
  var j10 = 0.0;
  var j11 = 1.0;
  var fx = 0.0;
  var fy = 0.0;
  var dcx = 0.0;
  var dcy = 0.0;

  if (kind == MODEL_SIMPLE_PINHOLE) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    res.dParam0[0] = mx;  res.dParam1[0] = my;
    res.dParam0[1] = 1.0; res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0; res.dParam1[2] = 1.0;
  } else if (kind == MODEL_PINHOLE) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return res; }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
    res.dParam0[0] = mx;  res.dParam1[0] = 0.0;
    res.dParam0[1] = 0.0; res.dParam1[1] = my;
    res.dParam0[2] = 1.0; res.dParam1[2] = 0.0;
    res.dParam0[3] = 0.0; res.dParam1[3] = 1.0;
  } else if (kind == MODEL_SIMPLE_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let r2 = a * a + b * b;
    let radial = 1.0 + k1 * r2;
    mx = a * radial;
    my = b * radial;
    j00 = radial + 2.0 * a * a * k1;
    j01 = 2.0 * a * b * k1;
    j10 = j01;
    j11 = radial + 2.0 * b * b * k1;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return res;
    }
    res.dParam0[0] = mx;          res.dParam1[0] = my;
    res.dParam0[1] = 1.0;         res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0;         res.dParam1[2] = 1.0;
    res.dParam0[3] = fx * a * r2; res.dParam1[3] = fy * b * r2;
  } else if (kind == MODEL_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let k2 = sceneParams[camOff + 4u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let rp = k1 + 2.0 * k2 * r2;
    mx = a * radial;
    my = b * radial;
    j00 = radial + 2.0 * a * a * rp;
    j01 = 2.0 * a * b * rp;
    j10 = j01;
    j11 = radial + 2.0 * b * b * rp;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return res;
    }
    res.dParam0[0] = mx;          res.dParam1[0] = my;
    res.dParam0[1] = 1.0;         res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0;         res.dParam1[2] = 1.0;
    res.dParam0[3] = fx * a * r2; res.dParam1[3] = fy * b * r2;
    res.dParam0[4] = fx * a * r4; res.dParam1[4] = fy * b * r4;
  } else if (kind == MODEL_OPENCV) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return res; }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
    let k1 = sceneParams[camOff + 4u];
    let k2 = sceneParams[camOff + 5u];
    let p1 = sceneParams[camOff + 6u];
    let p2 = sceneParams[camOff + 7u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let rp = k1 + 2.0 * k2 * r2;
    let ab2 = 2.0 * a * b;
    mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    my = b * radial + p1 * (r2 + 2.0 * b * b) + p2 * ab2;
    j00 = radial + 2.0 * a * a * rp + 2.0 * p1 * b + 6.0 * p2 * a;
    j01 = ab2 * rp + 2.0 * p1 * a + 2.0 * p2 * b;
    j10 = j01;
    j11 = radial + 2.0 * b * b * rp + 6.0 * p1 * b + 2.0 * p2 * a;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return res;
    }
    res.dParam0[0] = mx;                        res.dParam1[0] = 0.0;
    res.dParam0[1] = 0.0;                       res.dParam1[1] = my;
    res.dParam0[2] = 1.0;                       res.dParam1[2] = 0.0;
    res.dParam0[3] = 0.0;                       res.dParam1[3] = 1.0;
    res.dParam0[4] = fx * a * r2;               res.dParam1[4] = fy * b * r2;
    res.dParam0[5] = fx * a * r4;               res.dParam1[5] = fy * b * r4;
    res.dParam0[6] = fx * ab2;                  res.dParam1[6] = fy * (r2 + 2.0 * b * b);
    res.dParam0[7] = fx * (r2 + 2.0 * a * a);   res.dParam1[7] = fy * ab2;
  } else {
    return res;
  }

  let u = fx * mx + dcx;
  let v = fy * my + dcy;
  if (!isFiniteF32(u) || !isFiniteF32(v)) { return res; }
  res.u = u;
  res.v = v;

  let fxJ00 = fx * j00;
  let fxJ01 = fx * j01;
  let fyJ10 = fy * j10;
  let fyJ11 = fy * j11;
  res.dPoint0 = vec3f(fxJ00 * invZ, fxJ01 * invZ, -(fxJ00 * a + fxJ01 * b) * invZ);
  res.dPoint1 = vec3f(fyJ10 * invZ, fyJ11 * invZ, -(fyJ10 * a + fyJ11 * b) * invZ);
  res.ok = true;
  return res;
}

// ---------------------------------------------------------------------------
// 1. evalObs: per-observation Soft-L1 residual, cost, J_p, J_y (ZERO atomics)
// Bindings: U0, S1..S5 (read), S6..S8 (read_write)  [8 storage buffers]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn evalObs(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let o = gid.x;
  var localCost = 0.0;
  var localErr = 0.0;
  var localValid = 0.0;

  if (o < uniforms.numObs) {
    let obs = obsStatic[o];
    let img = imgStatic[obs.img];
    let cam = camStatic[obs.cam];
    let po = obs.img * IMG_POSE_STRIDE;
    let camOff = uniforms.numImages * IMG_POSE_STRIDE + obs.cam * CAM_PARAM_STRIDE;

    let p = ptXyz[obs.pt].xyz;
    let r0 = vec3f(sceneParams[po], sceneParams[po + 1u], sceneParams[po + 2u]);
    let r1 = vec3f(sceneParams[po + 3u], sceneParams[po + 4u], sceneParams[po + 5u]);
    let r2 = vec3f(sceneParams[po + 6u], sceneParams[po + 7u], sceneParams[po + 8u]);
    let t = vec3f(sceneParams[po + 9u], sceneParams[po + 10u], sceneParams[po + 11u]);

    let rotX = dot(r0, p);
    let rotY = dot(r1, p);
    let rotZ = dot(r2, p);
    let xc = rotX + t.x;
    let yc = rotY + t.y;
    let zc = rotZ + t.z;

    let pr = projectWithJacobian(camOff, cam.kind, xc, yc, zc);
    var ev: ObsEval;
    ev.jx0 = vec3f(0.0);
    ev.wrx = 0.0;
    ev.jx1 = vec3f(0.0);
    ev.wry = 0.0;
    ev.s0 = 0.0;
    ev.s1 = 0.0;
    ev.valid = 0u;
    ev._pad = 0u;

    if (pr.ok) {
      let rx = pr.u - obs.u;
      let ry = pr.v - obs.v;
      let sq = rx * rx + ry * ry;
      let s1 = sqrt(1.0 + sq);
      let w = 1.0 / sqrt(s1);
      let wrx = rx * w;
      let wry = ry * w;

      localCost = softL1Cost(sq);
      localErr = sqrt(sq);
      localValid = 1.0;

      let p0 = pr.dPoint0;
      let p1 = pr.dPoint1;

      ev.jx0 = vec3f(
        (p0.x * r0.x + p0.y * r1.x + p0.z * r2.x) * w,
        (p0.x * r0.y + p0.y * r1.y + p0.z * r2.y) * w,
        (p0.x * r0.z + p0.y * r1.z + p0.z * r2.z) * w,
      );
      ev.jx1 = vec3f(
        (p1.x * r0.x + p1.y * r1.x + p1.z * r2.x) * w,
        (p1.x * r0.y + p1.y * r1.y + p1.z * r2.y) * w,
        (p1.x * r0.z + p1.y * r1.z + p1.z * r2.z) * w,
      );
      ev.wrx = wrx;
      ev.wry = wry;
      ev.s0 = wrx;
      ev.s1 = wry;
      ev.valid = 1u;

      var dPose0: array<f32, 6>;
      var dPose1: array<f32, 6>;
      dPose0[0] = -p0.y * rotZ + p0.z * rotY;
      dPose0[1] =  p0.x * rotZ - p0.z * rotX;
      dPose0[2] = -p0.x * rotY + p0.y * rotX;
      dPose0[3] =  p0.x;
      dPose0[4] =  p0.y;
      dPose0[5] =  p0.z;
      dPose1[0] = -p1.y * rotZ + p1.z * rotY;
      dPose1[1] =  p1.x * rotZ - p1.z * rotX;
      dPose1[2] = -p1.x * rotY + p1.y * rotX;
      dPose1[3] =  p1.x;
      dPose1[4] =  p1.y;
      dPose1[5] =  p1.z;

      var localLen = 0u;
      let csrBase = obs.csrStart;
      for (var d = 0u; d < 6u; d++) {
        let gIdx = getImgPoseIdx(img, d);
        if (gIdx < 0) { continue; }
        obsJyRW[csrBase + localLen] = vec4f(dPose0[d] * w, dPose1[d] * w, bitcast<f32>(u32(gIdx)), 0.0);
        localLen += 1u;
      }
      for (var j = 0u; j < cam.numFree; j++) {
        let col = cam.freeCols[j];
        let gIdx = cam.paramIdx[col];
        if (gIdx < 0) { continue; }
        obsJyRW[csrBase + localLen] = vec4f(pr.dParam0[col] * w, pr.dParam1[col] * w, bitcast<f32>(u32(gIdx)), 0.0);
        localLen += 1u;
      }
    } else {
      let csrBase = obs.csrStart;
      for (var i = 0u; i < obs.csrLen; i++) {
        obsJyRW[csrBase + i] = vec4f(0.0);
      }
    }

    obsEvalRW[o] = ev;
  }

  let pairSum = wgReduceSumPair(lid.x, localCost, localErr);
  let validSum = wgReduceSum(lid.x, localValid);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(pairSum.x, pairSum.y, 0.0, validSum);
  }
}

// ---------------------------------------------------------------------------
// 2a. reducePoints: deterministic point-grouped V_p (sym 3x3) and gX_p
// Bindings: U0, S9 (read), S10 (read), S11 (rw), S8 (rw)  [4 storage buffers]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn reducePoints(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let p = gid.x;
  var localMaxGx = 0.0;

  if (p < uniforms.numPts) {
    let start = ptPtr[p];
    let end = ptPtr[p + 1u];

    var v00 = 0.0; var c00 = 0.0;
    var v01 = 0.0; var c01 = 0.0;
    var v02 = 0.0; var c02 = 0.0;
    var v11 = 0.0; var c11 = 0.0;
    var v12 = 0.0; var c12 = 0.0;
    var v22 = 0.0; var c22 = 0.0;
    var gx0 = 0.0; var cg0 = 0.0;
    var gx1 = 0.0; var cg1 = 0.0;
    var gx2 = 0.0; var cg2 = 0.0;

    for (var o = start; o < end; o++) {
      let ev = obsEvalR[o];
      if (ev.valid == 0u) { continue; }
      let j0 = ev.jx0;
      let j1 = ev.jx1;
      neumaierAdd(&v00, &c00, j0.x * j0.x + j1.x * j1.x);
      neumaierAdd(&v01, &c01, j0.x * j0.y + j1.x * j1.y);
      neumaierAdd(&v02, &c02, j0.x * j0.z + j1.x * j1.z);
      neumaierAdd(&v11, &c11, j0.y * j0.y + j1.y * j1.y);
      neumaierAdd(&v12, &c12, j0.y * j0.z + j1.y * j1.z);
      neumaierAdd(&v22, &c22, j0.z * j0.z + j1.z * j1.z);
      neumaierAdd(&gx0, &cg0, j0.x * ev.wrx + j1.x * ev.wry);
      neumaierAdd(&gx1, &cg1, j0.y * ev.wrx + j1.y * ev.wry);
      neumaierAdd(&gx2, &cg2, j0.z * ev.wrx + j1.z * ev.wry);
    }

    var n: PtNormal;
    n.v00 = v00 + c00;
    n.v01 = v01 + c01;
    n.v02 = v02 + c02;
    n.v11 = v11 + c11;
    n.v12 = v12 + c12;
    n.v22 = v22 + c22;
    n.gx0 = gx0 + cg0;
    n.gx1 = gx1 + cg1;
    n.gx2 = gx2 + cg2;
    n._p0 = 0.0;
    n._p1 = 0.0;
    n._p2 = 0.0;
    ptNormalRW[p] = n;

    localMaxGx = max(abs(n.gx0), max(abs(n.gx1), abs(n.gx2)));
  }

  let maxGx = wgReduceMax(lid.x, localMaxGx);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(0.0, 0.0, maxGx, 0.0);
  }
}

// ---------------------------------------------------------------------------
// 2b. invertPointsAndRhsObs: damp V_p, diagonally equilibrated 3x3 inverse,
//     compute vInvGx, and write obsEval.s0/s1 = Jx_o * vInvGx for rhsY.
// Bindings: U0, S9 (read), S12 (read), S13 (rw), S6 (rw), S8 (rw) [5 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn invertPointsAndRhsObs(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let p = gid.x;
  var singular = 0u;

  if (p < uniforms.numPts) {
    let n = ptNormalR[p];
    let a00 = n.v00 + lmDampDiagonal(n.v00) * uniforms.invRadius;
    let a11 = n.v11 + lmDampDiagonal(n.v11) * uniforms.invRadius;
    let a22 = n.v22 + lmDampDiagonal(n.v22) * uniforms.invRadius;

    var out: PtVinv;
    out.v00 = 0.0; out.v01 = 0.0; out.v02 = 0.0;
    out.v11 = 0.0; out.v12 = 0.0; out.v22 = 0.0;
    out.vgx0 = 0.0; out.vgx1 = 0.0; out.vgx2 = 0.0;
    out.ok = 0.0; out._p0 = 0.0; out._p1 = 0.0;

    if (!(a00 > 0.0) || !(a11 > 0.0) || !(a22 > 0.0) ||
        !isFiniteF32(a00) || !isFiniteF32(a11) || !isFiniteF32(a22)) {
      singular = 1u;
    } else {
      // Diagonal equilibration prevents f32 underflow/overflow in cofactor det.
      let s0 = 1.0 / sqrt(a00);
      let s1 = 1.0 / sqrt(a11);
      let s2 = 1.0 / sqrt(a22);
      let b01 = n.v01 * s0 * s1;
      let b02 = n.v02 * s0 * s2;
      let b12 = n.v12 * s1 * s2;

      let c00 = 1.0 - b12 * b12;
      let c01 = -(b01 - b12 * b02);
      let c02 = b01 * b12 - b02;
      let c11 = 1.0 - b02 * b02;
      let c12 = -(b12 - b01 * b02);
      let c22 = 1.0 - b01 * b01;
      let det = c00 + b01 * c01 + b02 * c02;

      if (!isFiniteF32(det) || abs(det) <= 1e-12) {
        singular = 1u;
      } else {
        let invDet = 1.0 / det;
        out.v00 = c00 * invDet * s0 * s0;
        out.v01 = c01 * invDet * s0 * s1;
        out.v02 = c02 * invDet * s0 * s2;
        out.v11 = c11 * invDet * s1 * s1;
        out.v12 = c12 * invDet * s1 * s2;
        out.v22 = c22 * invDet * s2 * s2;

        let vgx0 = out.v00 * n.gx0 + out.v01 * n.gx1 + out.v02 * n.gx2;
        let vgx1 = out.v01 * n.gx0 + out.v11 * n.gx1 + out.v12 * n.gx2;
        let vgx2 = out.v02 * n.gx0 + out.v12 * n.gx1 + out.v22 * n.gx2;
        if (!isFiniteF32(vgx0) || !isFiniteF32(vgx1) || !isFiniteF32(vgx2)) {
          singular = 1u;
        } else {
          out.vgx0 = vgx0;
          out.vgx1 = vgx1;
          out.vgx2 = vgx2;
          out.ok = 1.0;

          let start = ptPtr[p];
          let end = ptPtr[p + 1u];
          let vg = vec3f(vgx0, vgx1, vgx2);
          for (var o = start; o < end; o++) {
            let ev = obsEvalRW[o];
            if (ev.valid == 0u) {
              obsEvalRW[o].s0 = 0.0;
              obsEvalRW[o].s1 = 0.0;
            } else {
              obsEvalRW[o].s0 = dot(ev.jx0, vg);
              obsEvalRW[o].s1 = dot(ev.jx1, vg);
            }
          }
        }
      }
    }
    ptVinvRW[p] = out;
  }

  let anySingular = wgReduceOrU32(lid.x, singular);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(0.0, 0.0, 0.0, f32(anySingular));
  }
}

// ---------------------------------------------------------------------------
// 3a. buildPoseBlocks: 1 workgroup per image -> lower-tri pose block + diagY
// Bindings: U0, S2, S16, S1, S10, S15 (read), S20, S21 (rw)  [7 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn buildPoseBlocks(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let imgIdx = wid.x;
  let tid = lid.x;
  let validImg = imgIdx < uniforms.numImages;
  var k = 0u;
  var obsStart = 0u;
  var obsEnd = 0u;
  var blockOff = 0u;
  var pStart = 0u;
  if (validImg) {
    let img = imgStatic[imgIdx];
    k = min(img.poseLen, MAX_POSE_FREE);
    obsStart = img.obsStart;
    obsEnd = img.obsEnd;
    blockOff = img.blockOff;
    if (k > 0u) {
      pStart = u32(img.poseStart);
    }
  }
  let isActive = validImg && (k > 0u);

  var tri: array<f32, MAX_POSE_TRI>;
  var comp: array<f32, MAX_POSE_TRI>;
  for (var t = 0u; t < MAX_POSE_TRI; t++) {
    tri[t] = 0.0;
    comp[t] = 0.0;
  }

  if (isActive) {
    for (var idx = obsStart + tid; idx < obsEnd; idx += WG_SIZE) {
      let o = imgObsList[idx];
      if (obsEvalR[o].valid == 0u) { continue; }
      let csrBase = obsStatic[o].csrStart;
      var j0: array<f32, MAX_POSE_FREE>;
      var j1: array<f32, MAX_POSE_FREE>;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        j0[i] = e.x;
        j1[i] = e.y;
      }
      var tIdx = 0u;
      for (var j = 0u; j < k; j++) {
        let jx = j0[j];
        let jy = j1[j];
        for (var i = 0u; i <= j; i++) {
          let x = j0[i] * jx + j1[i] * jy;
          let s = tri[tIdx];
          let t = s + x;
          if (abs(s) >= abs(x)) {
            comp[tIdx] += (s - t) + x;
          } else {
            comp[tIdx] += (x - t) + s;
          }
          tri[tIdx] = t;
          tIdx += 1u;
        }
      }
    }
  }

  // Unrolled pair reductions (11 calls vs 21): identical tree order, ~48% fewer barriers, strictly uniform.
  let p0 = wgReduceSumPair(tid, tri[0] + comp[0], tri[1] + comp[1]);
  let p1 = wgReduceSumPair(tid, tri[2] + comp[2], tri[3] + comp[3]);
  let p2 = wgReduceSumPair(tid, tri[4] + comp[4], tri[5] + comp[5]);
  let p3 = wgReduceSumPair(tid, tri[6] + comp[6], tri[7] + comp[7]);
  let p4 = wgReduceSumPair(tid, tri[8] + comp[8], tri[9] + comp[9]);
  let p5 = wgReduceSumPair(tid, tri[10] + comp[10], tri[11] + comp[11]);
  let p6 = wgReduceSumPair(tid, tri[12] + comp[12], tri[13] + comp[13]);
  let p7 = wgReduceSumPair(tid, tri[14] + comp[14], tri[15] + comp[15]);
  let p8 = wgReduceSumPair(tid, tri[16] + comp[16], tri[17] + comp[17]);
  let p9 = wgReduceSumPair(tid, tri[18] + comp[18], tri[19] + comp[19]);
  let p10 = wgReduceSum(tid, tri[20] + comp[20]);
  if (tid == 0u && isActive) {
    if (0u < k) {
      poseBlocks[blockOff + 0u] = p0.x; diagY[pStart + 0u] = p0.x;
    }
    if (1u < k) {
      poseBlocks[blockOff + 1u * k + 0u] = p0.y;
      poseBlocks[blockOff + 1u * k + 1u] = p1.x; diagY[pStart + 1u] = p1.x;
    }
    if (2u < k) {
      poseBlocks[blockOff + 2u * k + 0u] = p1.y;
      poseBlocks[blockOff + 2u * k + 1u] = p2.x;
      poseBlocks[blockOff + 2u * k + 2u] = p2.y; diagY[pStart + 2u] = p2.y;
    }
    if (3u < k) {
      poseBlocks[blockOff + 3u * k + 0u] = p3.x;
      poseBlocks[blockOff + 3u * k + 1u] = p3.y;
      poseBlocks[blockOff + 3u * k + 2u] = p4.x;
      poseBlocks[blockOff + 3u * k + 3u] = p4.y; diagY[pStart + 3u] = p4.y;
    }
    if (4u < k) {
      poseBlocks[blockOff + 4u * k + 0u] = p5.x;
      poseBlocks[blockOff + 4u * k + 1u] = p5.y;
      poseBlocks[blockOff + 4u * k + 2u] = p6.x;
      poseBlocks[blockOff + 4u * k + 3u] = p6.y;
      poseBlocks[blockOff + 4u * k + 4u] = p7.x; diagY[pStart + 4u] = p7.x;
    }
    if (5u < k) {
      poseBlocks[blockOff + 5u * k + 0u] = p7.y;
      poseBlocks[blockOff + 5u * k + 1u] = p8.x;
      poseBlocks[blockOff + 5u * k + 2u] = p8.y;
      poseBlocks[blockOff + 5u * k + 3u] = p9.x;
      poseBlocks[blockOff + 5u * k + 4u] = p9.y;
      poseBlocks[blockOff + 5u * k + 5u] = p10; diagY[pStart + 5u] = p10;
    }
  }
}

// ---------------------------------------------------------------------------
// 3b. buildCamBlocksChunked: 1 workgroup per cam chunk -> partial lower-tri
// Bindings: U0, S18, S3, S17, S1, S2, S10, S15 (read), S23 (rw)  [8 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn buildCamBlocksChunked(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let chIdx = wid.x;
  let tid = lid.x;
  let validCh = chIdx < uniforms.numCamChunks;
  var cLen = 0u;
  var chStart = 0u;
  var chEnd = 0u;
  var outOff = 0u;
  if (validCh) {
    let ch = camChunks[chIdx];
    let cam = camStatic[ch.x];
    cLen = min(cam.numFree, MAX_CAM_FREE);
    chStart = ch.y;
    chEnd = ch.z;
    outOff = ch.w * CAM_BLOCK_STRIDE;
  }
  let isActive = validCh && (cLen > 0u);

  var tri: array<f32, CAM_BLOCK_STRIDE>;
  var comp: array<f32, CAM_BLOCK_STRIDE>;
  for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) {
    tri[t] = 0.0;
    comp[t] = 0.0;
  }

  if (isActive) {
    for (var idx = chStart + tid; idx < chEnd; idx += WG_SIZE) {
      let o = camObsList[idx];
      if (obsEvalR[o].valid == 0u) { continue; }
      let obs = obsStatic[o];
      let pLen = imgStatic[obs.img].poseLen;
      let cBase = obs.csrStart + pLen;
      var j0: array<f32, MAX_CAM_FREE>;
      var j1: array<f32, MAX_CAM_FREE>;
      for (var i = 0u; i < cLen; i++) {
        let e = obsJyR[cBase + i];
        j0[i] = e.x;
        j1[i] = e.y;
      }
      var tIdx = 0u;
      for (var j = 0u; j < cLen; j++) {
        let jx = j0[j];
        let jy = j1[j];
        for (var i = 0u; i <= j; i++) {
          let x = j0[i] * jx + j1[i] * jy;
          let s = tri[tIdx];
          let t = s + x;
          if (abs(s) >= abs(x)) {
            comp[tIdx] += (s - t) + x;
          } else {
            comp[tIdx] += (x - t) + s;
          }
          tri[tIdx] = t;
          tIdx += 1u;
        }
      }
    }
  }

  // Unrolled pair reductions (18 calls vs 36): identical tree order, 50% fewer barriers, strictly uniform.
  let c0 = wgReduceSumPair(tid, tri[0] + comp[0], tri[1] + comp[1]);
  let c1 = wgReduceSumPair(tid, tri[2] + comp[2], tri[3] + comp[3]);
  let c2 = wgReduceSumPair(tid, tri[4] + comp[4], tri[5] + comp[5]);
  let c3 = wgReduceSumPair(tid, tri[6] + comp[6], tri[7] + comp[7]);
  let c4 = wgReduceSumPair(tid, tri[8] + comp[8], tri[9] + comp[9]);
  let c5 = wgReduceSumPair(tid, tri[10] + comp[10], tri[11] + comp[11]);
  let c6 = wgReduceSumPair(tid, tri[12] + comp[12], tri[13] + comp[13]);
  let c7 = wgReduceSumPair(tid, tri[14] + comp[14], tri[15] + comp[15]);
  let c8 = wgReduceSumPair(tid, tri[16] + comp[16], tri[17] + comp[17]);
  let c9 = wgReduceSumPair(tid, tri[18] + comp[18], tri[19] + comp[19]);
  let c10 = wgReduceSumPair(tid, tri[20] + comp[20], tri[21] + comp[21]);
  let c11 = wgReduceSumPair(tid, tri[22] + comp[22], tri[23] + comp[23]);
  let c12 = wgReduceSumPair(tid, tri[24] + comp[24], tri[25] + comp[25]);
  let c13 = wgReduceSumPair(tid, tri[26] + comp[26], tri[27] + comp[27]);
  let c14 = wgReduceSumPair(tid, tri[28] + comp[28], tri[29] + comp[29]);
  let c15 = wgReduceSumPair(tid, tri[30] + comp[30], tri[31] + comp[31]);
  let c16 = wgReduceSumPair(tid, tri[32] + comp[32], tri[33] + comp[33]);
  let c17 = wgReduceSumPair(tid, tri[34] + comp[34], tri[35] + comp[35]);
  let cTri = (cLen * (cLen + 1u)) >> 1u;
  if (tid == 0u && isActive) {
    if (0u < cTri) { camBlockPartials[outOff + 0u] = c0.x; }
    if (1u < cTri) { camBlockPartials[outOff + 1u] = c0.y; }
    if (2u < cTri) { camBlockPartials[outOff + 2u] = c1.x; }
    if (3u < cTri) { camBlockPartials[outOff + 3u] = c1.y; }
    if (4u < cTri) { camBlockPartials[outOff + 4u] = c2.x; }
    if (5u < cTri) { camBlockPartials[outOff + 5u] = c2.y; }
    if (6u < cTri) { camBlockPartials[outOff + 6u] = c3.x; }
    if (7u < cTri) { camBlockPartials[outOff + 7u] = c3.y; }
    if (8u < cTri) { camBlockPartials[outOff + 8u] = c4.x; }
    if (9u < cTri) { camBlockPartials[outOff + 9u] = c4.y; }
    if (10u < cTri) { camBlockPartials[outOff + 10u] = c5.x; }
    if (11u < cTri) { camBlockPartials[outOff + 11u] = c5.y; }
    if (12u < cTri) { camBlockPartials[outOff + 12u] = c6.x; }
    if (13u < cTri) { camBlockPartials[outOff + 13u] = c6.y; }
    if (14u < cTri) { camBlockPartials[outOff + 14u] = c7.x; }
    if (15u < cTri) { camBlockPartials[outOff + 15u] = c7.y; }
    if (16u < cTri) { camBlockPartials[outOff + 16u] = c8.x; }
    if (17u < cTri) { camBlockPartials[outOff + 17u] = c8.y; }
    if (18u < cTri) { camBlockPartials[outOff + 18u] = c9.x; }
    if (19u < cTri) { camBlockPartials[outOff + 19u] = c9.y; }
    if (20u < cTri) { camBlockPartials[outOff + 20u] = c10.x; }
    if (21u < cTri) { camBlockPartials[outOff + 21u] = c10.y; }
    if (22u < cTri) { camBlockPartials[outOff + 22u] = c11.x; }
    if (23u < cTri) { camBlockPartials[outOff + 23u] = c11.y; }
    if (24u < cTri) { camBlockPartials[outOff + 24u] = c12.x; }
    if (25u < cTri) { camBlockPartials[outOff + 25u] = c12.y; }
    if (26u < cTri) { camBlockPartials[outOff + 26u] = c13.x; }
    if (27u < cTri) { camBlockPartials[outOff + 27u] = c13.y; }
    if (28u < cTri) { camBlockPartials[outOff + 28u] = c14.x; }
    if (29u < cTri) { camBlockPartials[outOff + 29u] = c14.y; }
    if (30u < cTri) { camBlockPartials[outOff + 30u] = c15.x; }
    if (31u < cTri) { camBlockPartials[outOff + 31u] = c15.y; }
    if (32u < cTri) { camBlockPartials[outOff + 32u] = c16.x; }
    if (33u < cTri) { camBlockPartials[outOff + 33u] = c16.y; }
    if (34u < cTri) { camBlockPartials[outOff + 34u] = c17.x; }
    if (35u < cTri) { camBlockPartials[outOff + 35u] = c17.y; }
  }
}

// ---------------------------------------------------------------------------
// 4a. reducePoses: 1 workgroup per image -> outY[poseStart..+k] = sum Jy^T * s
// Bindings: U0, S2, S16, S1, S10, S15 (read), S19 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn reducePoses(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let imgIdx = wid.x;
  let tid = lid.x;
  let validImg = imgIdx < uniforms.numImages;
  var k = 0u;
  var obsStart = 0u;
  var obsEnd = 0u;
  var pStart = 0u;
  if (validImg) {
    let img = imgStatic[imgIdx];
    k = min(img.poseLen, MAX_POSE_FREE);
    obsStart = img.obsStart;
    obsEnd = img.obsEnd;
    if (k > 0u) {
      pStart = u32(img.poseStart);
    }
  }
  let isActive = validImg && (k > 0u);

  var acc: array<f32, MAX_POSE_FREE>;
  var comp: array<f32, MAX_POSE_FREE>;
  for (var i = 0u; i < MAX_POSE_FREE; i++) {
    acc[i] = 0.0;
    comp[i] = 0.0;
  }

  if (isActive) {
    for (var idx = obsStart + tid; idx < obsEnd; idx += WG_SIZE) {
      let o = imgObsList[idx];
      let ev = obsEvalR[o];
      if (ev.valid == 0u) { continue; }
      let s0 = ev.s0;
      let s1 = ev.s1;
      let csrBase = obsStatic[o].csrStart;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        let x = e.x * s0 + e.y * s1;
        let s = acc[i];
        let t = s + x;
        if (abs(s) >= abs(x)) {
          comp[i] += (s - t) + x;
        } else {
          comp[i] += (x - t) + s;
        }
        acc[i] = t;
      }
    }
  }

  // Single 6-step parallel tree reduction (7 barriers vs 24).
  let base = tid * 8u;
  wgVec[base + 0u] = acc[0] + comp[0];
  wgVec[base + 1u] = acc[1] + comp[1];
  wgVec[base + 2u] = acc[2] + comp[2];
  wgVec[base + 3u] = acc[3] + comp[3];
  wgVec[base + 4u] = acc[4] + comp[4];
  wgVec[base + 5u] = acc[5] + comp[5];
  workgroupBarrier();
  for (var stride = 32u; stride > 0u; stride >>= 1u) {
    if (tid < stride) {
      let dst = tid * 8u;
      let src = (tid + stride) * 8u;
      for (var j = 0u; j < 6u; j++) {
        wgVec[dst + j] += wgVec[src + j];
      }
    }
    workgroupBarrier();
  }
  if (tid == 0u && isActive) {
    for (var j = 0u; j < k; j++) {
      outY[pStart + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 4b. reduceCamsChunked: 1 workgroup per cam chunk -> camPartials[outOff*8+i]
// Bindings: U0, S18, S17, S3, S1, S2, S10, S15 (read), S22 (rw)  [8 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn reduceCamsChunked(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let chIdx = wid.x;
  let tid = lid.x;
  let validCh = chIdx < uniforms.numCamChunks;
  var cLen = 0u;
  var chStart = 0u;
  var chEnd = 0u;
  var outOff = 0u;
  if (validCh) {
    let ch = camChunks[chIdx];
    let cam = camStatic[ch.x];
    cLen = min(cam.numFree, MAX_CAM_FREE);
    chStart = ch.y;
    chEnd = ch.z;
    outOff = ch.w * MAX_CAM_FREE;
  }
  let isActive = validCh && (cLen > 0u);

  var acc: array<f32, MAX_CAM_FREE>;
  var comp: array<f32, MAX_CAM_FREE>;
  for (var i = 0u; i < MAX_CAM_FREE; i++) {
    acc[i] = 0.0;
    comp[i] = 0.0;
  }

  if (isActive) {
    for (var idx = chStart + tid; idx < chEnd; idx += WG_SIZE) {
      let o = camObsList[idx];
      let ev = obsEvalR[o];
      if (ev.valid == 0u) { continue; }
      let obs = obsStatic[o];
      let pLen = imgStatic[obs.img].poseLen;
      let cBase = obs.csrStart + pLen;
      let s0 = ev.s0;
      let s1 = ev.s1;
      for (var i = 0u; i < cLen; i++) {
        let e = obsJyR[cBase + i];
        let x = e.x * s0 + e.y * s1;
        let s = acc[i];
        let t = s + x;
        if (abs(s) >= abs(x)) {
          comp[i] += (s - t) + x;
        } else {
          comp[i] += (x - t) + s;
        }
        acc[i] = t;
      }
    }
  }

  // Single 6-step parallel tree reduction (7 barriers vs 32).
  let base = tid * 8u;
  wgVec[base + 0u] = acc[0] + comp[0];
  wgVec[base + 1u] = acc[1] + comp[1];
  wgVec[base + 2u] = acc[2] + comp[2];
  wgVec[base + 3u] = acc[3] + comp[3];
  wgVec[base + 4u] = acc[4] + comp[4];
  wgVec[base + 5u] = acc[5] + comp[5];
  wgVec[base + 6u] = acc[6] + comp[6];
  wgVec[base + 7u] = acc[7] + comp[7];
  workgroupBarrier();
  for (var stride = 32u; stride > 0u; stride >>= 1u) {
    if (tid < stride) {
      let dst = tid * 8u;
      let src = (tid + stride) * 8u;
      for (var j = 0u; j < 8u; j++) {
        wgVec[dst + j] += wgVec[src + j];
      }
    }
    workgroupBarrier();
  }
  if (tid == 0u && isActive) {
    for (var j = 0u; j < cLen; j++) {
      camPartials[outOff + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 5. schurMatVecPoints: 1 thread per point -> obsEval.s = Jy*vec - Jx*Vinv*b
// Bindings: U0, S9, S1, S15, S14, S24 (read), S6 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn schurMatVecPoints(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x;
  if (p >= uniforms.numPts) { return; }

  let start = ptPtr[p];
  let end = ptPtr[p + 1u];
  var b = vec3f(0.0);

  for (var o = start; o < end; o++) {
    let ev = obsEvalRW[o];
    if (ev.valid == 0u) {
      obsEvalRW[o].s0 = 0.0;
      obsEvalRW[o].s1 = 0.0;
      continue;
    }
    let obs = obsStatic[o];
    let csrBase = obs.csrStart;
    var jv0 = 0.0;
    var jv1 = 0.0;
    for (var i = 0u; i < obs.csrLen; i++) {
      let e = obsJyR[csrBase + i];
      let vi = inY[bitcast<u32>(e.z)];
      jv0 += e.x * vi;
      jv1 += e.y * vi;
    }
    obsEvalRW[o].s0 = jv0;
    obsEvalRW[o].s1 = jv1;
    b += ev.jx0 * jv0 + ev.jx1 * jv1;
  }

  let vi = ptVinvR[p];
  let t = vec3f(
    vi.v00 * b.x + vi.v01 * b.y + vi.v02 * b.z,
    vi.v01 * b.x + vi.v11 * b.y + vi.v12 * b.z,
    vi.v02 * b.x + vi.v12 * b.y + vi.v22 * b.z,
  );

  for (var o = start; o < end; o++) {
    let ev = obsEvalRW[o];
    if (ev.valid == 0u) { continue; }
    obsEvalRW[o].s0 = ev.s0 - dot(ev.jx0, t);
    obsEvalRW[o].s1 = ev.s1 - dot(ev.jx1, t);
  }
}

// ---------------------------------------------------------------------------
// 6. backSubstituteX: deltaX_p = -Vinv_p * gX_p - Vinv_p * (W_p^T * deltaY)
// Bindings: U0, S9, S1, S15, S10, S14, S24 (read), S25, S8 (rw)  [8 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn backSubstituteX(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let p = gid.x;
  var bad = 0u;

  if (p < uniforms.numPts) {
    let start = ptPtr[p];
    let end = ptPtr[p + 1u];
    var wt0 = 0.0;
    var wt1 = 0.0;
    var wt2 = 0.0;

    for (var o = start; o < end; o++) {
      let ev = obsEvalR[o];
      if (ev.valid == 0u) { continue; }
      let obs = obsStatic[o];
      let csrBase = obs.csrStart;
      var jv0 = 0.0;
      var jv1 = 0.0;
      for (var i = 0u; i < obs.csrLen; i++) {
        let e = obsJyR[csrBase + i];
        let dyi = inY[bitcast<u32>(e.z)];
        jv0 += e.x * dyi;
        jv1 += e.y * dyi;
      }
      wt0 += ev.jx0.x * jv0 + ev.jx1.x * jv1;
      wt1 += ev.jx0.y * jv0 + ev.jx1.y * jv1;
      wt2 += ev.jx0.z * jv0 + ev.jx1.z * jv1;
    }

    let vi = ptVinvR[p];
    let dx0 = -vi.vgx0 - (vi.v00 * wt0 + vi.v01 * wt1 + vi.v02 * wt2);
    let dx1 = -vi.vgx1 - (vi.v01 * wt0 + vi.v11 * wt1 + vi.v12 * wt2);
    let dx2 = -vi.vgx2 - (vi.v02 * wt0 + vi.v12 * wt1 + vi.v22 * wt2);
    if (!isFiniteF32(dx0) || !isFiniteF32(dx1) || !isFiniteF32(dx2)) {
      bad = 1u;
      deltaXRW[p] = vec4f(0.0);
    } else {
      deltaXRW[p] = vec4f(dx0, dx1, dx2, 1.0);
    }
  }

  let anyBad = wgReduceOrU32(lid.x, bad);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(0.0, 0.0, 0.0, f32(anyBad));
  }
}

// ---------------------------------------------------------------------------
// 7. evalModelChange: predicted decrease -(r^T J d + 0.5 ||J d||^2)
// Bindings: U0, S1, S10, S15, S26, S24 (read), S8 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn evalModelChange(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let o = gid.x;
  var rJd = 0.0;
  var jdSq = 0.0;

  if (o < uniforms.numObs) {
    let ev = obsEvalR[o];
    if (ev.valid != 0u) {
      let obs = obsStatic[o];
      let dx = deltaXR[obs.pt].xyz;
      var jd0 = dot(ev.jx0, dx);
      var jd1 = dot(ev.jx1, dx);
      let csrBase = obs.csrStart;
      for (var i = 0u; i < obs.csrLen; i++) {
        let e = obsJyR[csrBase + i];
        let dyi = inY[bitcast<u32>(e.z)];
        jd0 += e.x * dyi;
        jd1 += e.y * dyi;
      }
      rJd = ev.wrx * jd0 + ev.wry * jd1;
      jdSq = jd0 * jd0 + jd1 * jd1;
    }
  }

  let pairSum = wgReduceSumPair(lid.x, rJd, jdSq);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(pairSum.x, pairSum.y, 0.0, 0.0);
  }
}

// ---------------------------------------------------------------------------
// 8. evalTrialCost: Soft-L1 cost & depth validity on candidate params + X+dX
// Bindings: U0, S1, S3, S4, S5, S26, S10 (read), S8 (rw)  [7 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn evalTrialCost(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let o = gid.x;
  var localCost = 0.0;
  var invalid = 0u;

  if (o < uniforms.numObs) {
    let obs = obsStatic[o];
    let cam = camStatic[obs.cam];
    let po = obs.img * IMG_POSE_STRIDE;
    let camOff = uniforms.numImages * IMG_POSE_STRIDE + obs.cam * CAM_PARAM_STRIDE;

    let p = ptXyz[obs.pt].xyz + deltaXR[obs.pt].xyz;
    let r0 = vec3f(sceneParams[po], sceneParams[po + 1u], sceneParams[po + 2u]);
    let r1 = vec3f(sceneParams[po + 3u], sceneParams[po + 4u], sceneParams[po + 5u]);
    let r2 = vec3f(sceneParams[po + 6u], sceneParams[po + 7u], sceneParams[po + 8u]);
    let t = vec3f(sceneParams[po + 9u], sceneParams[po + 10u], sceneParams[po + 11u]);

    let xc = dot(r0, p) + t.x;
    let yc = dot(r1, p) + t.y;
    let zc = dot(r2, p) + t.z;

    let pr = projectOnly(camOff, cam.kind, xc, yc, zc);
    if (pr.z > 0.5) {
      let rx = pr.x - obs.u;
      let ry = pr.y - obs.v;
      let sq = rx * rx + ry * ry;
      localCost = softL1Cost(sq);
    } else if (obsEvalR[o].valid != 0u) {
      invalid = 1u;
    }
  }

  let costSum = wgReduceSum(lid.x, localCost);
  let anyInvalid = wgReduceOrU32(lid.x, invalid);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(costSum, 0.0, 0.0, f32(anyInvalid));
  }
}

// ---------------------------------------------------------------------------
// 9. Resident-GPU Batched PCG (block-Jacobi preconditioned, 1 workgroup)
// Eliminates per-PCG-iteration mapAsync() round-trips.
// ---------------------------------------------------------------------------

// Solve L * L^T * z = r in place into pcgXRZ[start..start+len].z (exact match with factorBlockInPlace).
// Assumes pcgXRZ[start..start+len].y holds r; falls back to diagonal when lOff == 0xffffffffu.
fn applyPcgBlock(blk: vec4u) {
  let start = blk.x;
  let k = min(blk.y, MAX_CAM_FREE);
  let lOff = blk.z;
  let dOff = blk.w;
  let xrzLen = arrayLength(&pcgXRZ);
  let dataLen = arrayLength(&pcgBlockData);
  if (k == 0u || start > xrzLen || k > xrzLen - start || dOff > dataLen || k > dataLen - dOff) {
    return;
  }
  if (lOff == 0xffffffffu) {
    for (var i = 0u; i < MAX_CAM_FREE; i++) {
      if (i < k) {
        pcgXRZ[start + i].z = pcgXRZ[start + i].y * pcgBlockData[dOff + i];
      }
    }
    return;
  }
  let kk = k * k;
  if (lOff > dataLen || kk > dataLen - lOff) {
    return;
  }
  // Forward substitution: L * y = r (store y in .z)
  for (var i = 0u; i < MAX_CAM_FREE; i++) {
    if (i < k) {
      var s = pcgXRZ[start + i].y;
      let rowOff = lOff + i * k;
      for (var j = 0u; j < MAX_CAM_FREE; j++) {
        if (j < i) {
          s -= pcgBlockData[rowOff + j] * pcgXRZ[start + j].z;
        }
      }
      pcgXRZ[start + i].z = s * pcgBlockData[dOff + i];
    }
  }
  // Backward substitution: L^T * z = y
  for (var rev = 0u; rev < MAX_CAM_FREE; rev++) {
    if (rev < k) {
      let i = k - 1u - rev;
      let val = pcgXRZ[start + i].z * pcgBlockData[dOff + i];
      pcgXRZ[start + i].z = val;
      let rowOff = lOff + i * k;
      for (var j = 0u; j < MAX_CAM_FREE; j++) {
        if (j < i) {
          pcgXRZ[start + j].z -= pcgBlockData[rowOff + j] * val;
        }
      }
    }
  }
}

// 9a. pcgInit: U27, S28(rw), S29(rw), S31(rw), S32(r), S33(r)  [5 storage]
@compute @workgroup_size(64)
fn pcgInit(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let numBlocks = pcgParams.y;

  // Initialize x=0, compute rNormSq; r is pre-loaded in pcgXRZ[i].y and damp in .w.
  var rNormLocal = 0.0;
  for (var i = tid; i < numY; i += WG_SIZE) {
    let ri = pcgXRZ[i].y;
    pcgXRZ[i].x = 0.0;
    pcgXRZ[i].z = 0.0;
    rNormLocal += ri * ri;
  }
  let rNormSq = wgReduceSum(tid, rNormLocal);
  workgroupBarrier();

  for (var b = tid; b < numBlocks; b += WG_SIZE) {
    applyPcgBlock(pcgBlocks[b]);
  }
  workgroupBarrier();

  var rzLocal = 0.0;
  for (var i = tid; i < numY; i += WG_SIZE) {
    let ri = pcgXRZ[i].y;
    let zi = pcgXRZ[i].z;
    inYRW[i] = zi;
    rzLocal += ri * zi;
  }
  let rz = wgReduceSum(tid, rzLocal);

  if (tid == 0u) {
    let tolSq = pcgScalars[3];
    let done = select(0.0, 1.0, rNormSq <= tolSq || !isFiniteF32(rz) || rNormSq <= 1e-24);
    pcgScalars[0] = rz;
    pcgScalars[1] = 0.0;
    pcgScalars[2] = rNormSq;
    pcgScalars[4] = done;
    pcgScalars[5] = 0.0;
    pcgScalars[6] = 0.0;
    pcgScalars[7] = select(1.0, 0.0, isFiniteF32(rz));
    if (done > 0.5) {
      pcgIndirect[0] = 0u;
      pcgIndirect[4] = 0u;
      pcgIndirect[8] = 0u;
    }
  }
}

// 9b. pcgFoldApAndDot: U27, S3(r), S18(r), S24(r), S28(rw), S29(rw), S30(r), S34(r)  [7 storage]
@compute @workgroup_size(64)
fn pcgFoldApAndDot(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let numCamChunks = pcgParams.z;
  let done = pcgScalars[4] > 0.5;

  if (!done) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      pcgXRZ[i].z = outYR[i] + pcgXRZ[i].w * inY[i];
    }
  }
  workgroupBarrier();

  // Fold camPartialsR deterministically on lane 0 (few chunks/free params).
  if (!done && tid == 0u && numCamChunks > 0u) {
    for (var ch = 0u; ch < numCamChunks; ch++) {
      let cInfo = camChunks[ch];
      let cam = camStatic[cInfo.x];
      let cLen = cam.numFree;
      if (cLen == 0u) { continue; }
      let start = u32(cam.blockStart);
      let off = cInfo.w * MAX_CAM_FREE;
      for (var j = 0u; j < cLen; j++) {
        pcgXRZ[start + j].z += camPartialsR[off + j];
      }
    }
  }
  workgroupBarrier();

  var pApLocal = 0.0;
  if (!done) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      pApLocal += inY[i] * pcgXRZ[i].z;
    }
  }
  let pAp = wgReduceSum(tid, pApLocal);
  if (tid == 0u) {
    if (done) {
      pcgScalars[1] = 0.0;
    } else {
      pcgScalars[1] = pAp;
      if (!(pAp > 1e-30) || !isFiniteF32(pAp)) {
        pcgScalars[4] = 1.0;
        pcgIndirect[0] = 0u;
        pcgIndirect[4] = 0u;
        pcgIndirect[8] = 0u;
        if (pcgScalars[6] < 0.5) {
          pcgScalars[7] = 0.0;
        }
      }
    }
  }
}

// 9c. pcgStepUpdate: U27, S28(rw), S29(rw), S31(rw), S32(r), S33(r), S35(r)  [6 storage]
@compute @workgroup_size(64)
fn pcgStepUpdate(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let numBlocks = pcgParams.y;
  let maxIters = f32(pcgParams.w);

  let doneFlag = pcgScalars[4];
  let wasDone = doneFlag > 0.5;
  let rz = pcgScalars[0];
  let pAp = pcgScalars[1];
  let tolSq = pcgScalars[3];
  let qPrev = pcgScalars[5];
  let iter = pcgScalars[6] + 1.0;
  let alpha = rz / max(pAp, 1e-30);
  let badAlpha = !isFiniteF32(alpha);

  var qLocal = 0.0;
  var rNormLocal = 0.0;
  if (!wasDone) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      let pi = inYRW[i];
      let api = pcgXRZ[i].z;
      let xi = pcgXRZ[i].x + select(alpha, 0.0, badAlpha) * pi;
      let ri = pcgXRZ[i].y - select(alpha, 0.0, badAlpha) * api;
      pcgXRZ[i].x = xi;
      pcgXRZ[i].y = ri;
      qLocal -= xi * (rhsYR[i] + ri);
      rNormLocal += ri * ri;
    }
  }
  let qr = wgReduceSumPair(tid, qLocal, rNormLocal);
  let qCur = qr.x;
  let rNormSq = qr.y;
  workgroupBarrier();

  let convergedEarly =
    wasDone ||
    badAlpha ||
    !isFiniteF32(rNormSq) ||
    rNormSq <= tolSq ||
    iter >= maxIters ||
    (iter >= 2.0 && qCur != 0.0 && (iter * (qCur - qPrev)) / qCur < 0.1);

  if (!convergedEarly) {
    for (var b = tid; b < numBlocks; b += WG_SIZE) {
      applyPcgBlock(pcgBlocks[b]);
    }
  }
  workgroupBarrier();

  var rzNewLocal = 0.0;
  if (!convergedEarly) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      rzNewLocal += pcgXRZ[i].y * pcgXRZ[i].z;
    }
  }
  let rzNew = wgReduceSum(tid, rzNewLocal);
  let badBeta = !isFiniteF32(rzNew);
  let beta = select(rzNew / max(rz, 1e-30), 0.0, badBeta);

  if (!convergedEarly) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      inYRW[i] = pcgXRZ[i].z + beta * inYRW[i];
    }
  }

  if (tid == 0u) {
    if (wasDone) {
      pcgScalars[4] = doneFlag;
    } else if (convergedEarly) {
      pcgScalars[2] = rNormSq;
      pcgScalars[4] = 1.0;
      pcgIndirect[0] = 0u;
      pcgIndirect[4] = 0u;
      pcgIndirect[8] = 0u;
      pcgScalars[5] = qCur;
      pcgScalars[6] = iter;
      if (badAlpha || !isFiniteF32(rNormSq)) {
        pcgScalars[7] = 0.0;
      }
    } else {
      pcgScalars[0] = rzNew;
      pcgScalars[2] = rNormSq;
      pcgScalars[4] = select(0.0, 1.0, badBeta);
      if (badBeta) {
        pcgIndirect[0] = 0u;
        pcgIndirect[4] = 0u;
        pcgIndirect[8] = 0u;
      }
      pcgScalars[5] = qCur;
      pcgScalars[6] = iter;
      if (badBeta) {
        pcgScalars[7] = 0.0;
      }
    }
  }
}
