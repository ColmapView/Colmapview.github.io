// ---------------------------------------------------------------------------
// FastMap WebGPU Global SfM Compute Shaders
//   G1: First-order Huber-weighted SO(3) rotation averaging
//   G2: Scale-invariant normalized coplanarity (epipolar) + cheirality-anchor alignment
//   G3: Parallel multi-view DLT triangulation (4x4 cyclic Jacobi in registers)
// ---------------------------------------------------------------------------

struct RowMat3 {
  r0: vec3f,
  r1: vec3f,
  r2: vec3f,
};

struct RotAvgParams {
  numCams: u32,
  numEdges: u32,
  anchorIdx: u32,
  _pad: u32,
  lr: f32,
  delta: f32,
  beta1: f32,
  beta2: f32,
  invBc1: f32,
  invBc2: f32,
  _p0: f32,
  _p1: f32,
};

struct EdgeRec {
  idxA: u32,
  idxB: u32,
  weight: f32,
  _pad: f32,
};

struct EpiParams {
  numCams: u32,
  numCorr: u32,
  numEdges: u32,
  anchorIdx: u32,
  lrC: f32,
  lrR: f32,
  delta: f32,
  lambdaDir: f32,
  beta1: f32,
  beta2: f32,
  invBc1: f32,
  invBc2: f32,
};

struct TriParams {
  numTracks: u32,
  numCams: u32,
  _p0: u32,
  _p1: u32,
  maxReprojPx: f32,
  minTriangCos: f32, // cos(minTriangAngleRad)
  _p2: f32,
  _p3: f32,
};

const GRAD_SCALE_ROT: f32 = 65536.0;
const GRAD_SCALE_EPI: f32 = 32768.0;
const MAX_ROT_EDGE_GRAD: f32 = 0.25;
const MAX_EPI_CORR_GRAD: f32 = 0.5;
const MAX_EPI_EDGE_GRAD: f32 = 16.0;

// Globally unique bindings across all entry points (max 7 storage buffers/stage).
@group(0) @binding(0) var<uniform> rotParams: RotAvgParams;
@group(0) @binding(1) var<storage, read_write> rotMats: array<vec4f>;
@group(0) @binding(2) var<storage, read> rotEdges: array<EdgeRec>;
@group(0) @binding(3) var<storage, read> rotEdgeR: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> gradOmega: array<atomic<i32>>;
@group(0) @binding(5) var<storage, read_write> rotAdamM: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> rotAdamV: array<vec4f>;

@group(0) @binding(7) var<uniform> epiParams: EpiParams;
@group(0) @binding(8) var<storage, read_write> camCenters: array<vec4f>;
@group(0) @binding(9) var<storage, read_write> gradC: array<atomic<i32>>;
@group(0) @binding(10) var<storage, read> epiCorrMeta: array<vec4u>;
@group(0) @binding(11) var<storage, read> epiCorrRays: array<vec4f>;
@group(0) @binding(12) var<storage, read> epiEdgeT: array<vec4f>;
@group(0) @binding(13) var<storage, read_write> epiAdamM: array<vec4f>;
@group(0) @binding(14) var<storage, read_write> epiAdamV: array<vec4f>;

@group(0) @binding(15) var<uniform> triParams: TriParams;
@group(0) @binding(16) var<storage, read> triCamIntr: array<vec4f>;
@group(0) @binding(17) var<storage, read> triTrackPtr: array<u32>;
@group(0) @binding(18) var<storage, read> triObsMeta: array<u32>;
@group(0) @binding(19) var<storage, read> triObsData: array<vec2f>;
@group(0) @binding(20) var<storage, read_write> triOutPts: array<vec4f>;

// ---------------------------------------------------------------------------
// SO(3) / Row-Major 3x3 helpers
// ---------------------------------------------------------------------------

fn loadRot(cam: u32) -> RowMat3 {
  let b = cam * 3u;
  return RowMat3(rotMats[b].xyz, rotMats[b + 1u].xyz, rotMats[b + 2u].xyz);
}

fn loadEdgeRot(e: u32) -> RowMat3 {
  let b = e * 3u;
  return RowMat3(rotEdgeR[b].xyz, rotEdgeR[b + 1u].xyz, rotEdgeR[b + 2u].xyz);
}

fn storeRot(cam: u32, m: RowMat3) {
  let b = cam * 3u;
  rotMats[b] = vec4f(m.r0, 0.0);
  rotMats[b + 1u] = vec4f(m.r1, 0.0);
  rotMats[b + 2u] = vec4f(m.r2, 0.0);
}

fn transposeRot(m: RowMat3) -> RowMat3 {
  return RowMat3(
    vec3f(m.r0.x, m.r1.x, m.r2.x),
    vec3f(m.r0.y, m.r1.y, m.r2.y),
    vec3f(m.r0.z, m.r1.z, m.r2.z),
  );
}

fn mulRot(a: RowMat3, b: RowMat3) -> RowMat3 {
  let bt = transposeRot(b);
  return RowMat3(
    vec3f(dot(a.r0, bt.r0), dot(a.r0, bt.r1), dot(a.r0, bt.r2)),
    vec3f(dot(a.r1, bt.r0), dot(a.r1, bt.r1), dot(a.r1, bt.r2)),
    vec3f(dot(a.r2, bt.r0), dot(a.r2, bt.r1), dot(a.r2, bt.r2)),
  );
}

fn mulRotVec(m: RowMat3, v: vec3f) -> vec3f {
  return vec3f(dot(m.r0, v), dot(m.r1, v), dot(m.r2, v));
}

fn mulRotTVec(m: RowMat3, v: vec3f) -> vec3f {
  return m.r0 * v.x + m.r1 * v.y + m.r2 * v.z;
}

fn so3Exp(w: vec3f) -> RowMat3 {
  let t2 = dot(w, w);
  var a = 1.0 - t2 / 6.0;
  var b = 0.5 - t2 / 24.0;
  if (t2 >= 1e-8) {
    let t = max(sqrt(t2), 1e-4);
    a = sin(t) / t;
    b = (1.0 - cos(t)) / max(t2, 1e-8);
  }
  let wx2 = w.x * w.x;
  let wy2 = w.y * w.y;
  let wz2 = w.z * w.z;
  let wxy = w.x * w.y;
  let wxz = w.x * w.z;
  let wyz = w.y * w.z;
  return RowMat3(
    vec3f(1.0 - b * (wy2 + wz2), b * wxy - a * w.z, b * wxz + a * w.y),
    vec3f(b * wxy + a * w.z, 1.0 - b * (wx2 + wz2), b * wyz - a * w.x),
    vec3f(b * wxz - a * w.y, b * wyz + a * w.x, 1.0 - b * (wx2 + wy2)),
  );
}

fn so3Log(m: RowMat3) -> vec3f {
  let tr = m.r0.x + m.r1.y + m.r2.z;
  let cosTheta = clamp((tr - 1.0) * 0.5, -1.0, 1.0);
  let theta = acos(cosTheta);
  let v = vec3f(m.r2.y - m.r1.z, m.r0.z - m.r2.x, m.r1.x - m.r0.y);
  if (theta < 1e-4) {
    return 0.5 * v;
  }
  let s = sin(theta);
  if (abs(s) > 1e-4) {
    return (0.5 * theta / s) * v;
  }
  // Near pi: extract dominant axis from symmetric part (R + I) / 2.
  let d = vec3f(
    max(0.0, (m.r0.x + 1.0) * 0.5),
    max(0.0, (m.r1.y + 1.0) * 0.5),
    max(0.0, (m.r2.z + 1.0) * 0.5),
  );
  var axis = vec3f(1.0, 0.0, 0.0);
  if (d.x >= d.y && d.x >= d.z) {
    axis = normalize(vec3f(sqrt(d.x), (m.r0.y + m.r1.x) * 0.25 / max(1e-6, sqrt(d.x)), (m.r0.z + m.r2.x) * 0.25 / max(1e-6, sqrt(d.x))));
  } else if (d.y >= d.z) {
    axis = normalize(vec3f((m.r0.y + m.r1.x) * 0.25 / max(1e-6, sqrt(d.y)), sqrt(d.y), (m.r1.z + m.r2.y) * 0.25 / max(1e-6, sqrt(d.y))));
  } else {
    axis = normalize(vec3f((m.r0.z + m.r2.x) * 0.25 / max(1e-6, sqrt(d.z)), (m.r1.z + m.r2.y) * 0.25 / max(1e-6, sqrt(d.z)), sqrt(d.z)));
  }
  return axis * theta;
}

fn orthonormalize(m: RowMat3) -> RowMat3 {
  let l0 = max(1e-8, length(m.r0));
  let r0 = m.r0 / l0;
  let r1Raw = m.r1 - dot(m.r1, r0) * r0;
  let l1 = max(1e-8, length(r1Raw));
  let r1 = r1Raw / l1;
  let r2 = cross(r0, r1);
  return RowMat3(r0, r1, r2);
}

// ---------------------------------------------------------------------------
// G1: GPU SO(3) Rotation Averaging
// ---------------------------------------------------------------------------

@compute @workgroup_size(128)
fn rotAvgZeroGrad(@builtin(global_invocation_id) gid: vec3u) {
  let cam = gid.x;
  if (cam >= rotParams.numCams) { return; }
  let b = cam * 3u;
  atomicStore(&gradOmega[b], 0);
  atomicStore(&gradOmega[b + 1u], 0);
  atomicStore(&gradOmega[b + 2u], 0);
  rotAdamM[cam] = vec4f(0.0);
  rotAdamV[cam] = vec4f(0.0);
}

@compute @workgroup_size(128)
fn rotAvgPairGrad(@builtin(global_invocation_id) gid: vec3u) {
  let e = gid.x;
  if (e >= rotParams.numEdges) { return; }
  let edge = rotEdges[e];
  let Ri = loadRot(edge.idxA);
  let Rj = loadRot(edge.idxB);
  let Rij = loadEdgeRot(e);

  // E = R_j^T * R_ij * R_i  (should equal I)
  let RjT = transposeRot(Rj);
  let E = mulRot(mulRot(RjT, Rij), Ri);
  let theta = so3Log(E);
  let r = length(theta);
  let hw = select(rotParams.delta / max(r, 1e-8), 1.0, r <= rotParams.delta);
  let g = clamp(edge.weight * hw * theta, vec3f(-MAX_ROT_EDGE_GRAD), vec3f(MAX_ROT_EDGE_GRAD));

  let gi = vec3i(round(g * GRAD_SCALE_ROT));
  let bi = edge.idxA * 3u;
  let bj = edge.idxB * 3u;
  // Right-perturbation R_k <- R_k exp(d_k): dE ~ d_i - d_j => +g on i, -g on j.
  atomicAdd(&gradOmega[bi], gi.x);
  atomicAdd(&gradOmega[bi + 1u], gi.y);
  atomicAdd(&gradOmega[bi + 2u], gi.z);
  atomicAdd(&gradOmega[bj], -gi.x);
  atomicAdd(&gradOmega[bj + 1u], -gi.y);
  atomicAdd(&gradOmega[bj + 2u], -gi.z);
}

@compute @workgroup_size(128)
fn rotAvgAdamStep(@builtin(global_invocation_id) gid: vec3u) {
  let cam = gid.x;
  if (cam >= rotParams.numCams) { return; }
  let b = cam * 3u;
  let gx = f32(atomicExchange(&gradOmega[b], 0)) / GRAD_SCALE_ROT;
  let gy = f32(atomicExchange(&gradOmega[b + 1u], 0)) / GRAD_SCALE_ROT;
  let gz = f32(atomicExchange(&gradOmega[b + 2u], 0)) / GRAD_SCALE_ROT;
  if (cam == rotParams.anchorIdx) { return; }

  let g = vec3f(gx, gy, gz);
  let m = rotParams.beta1 * rotAdamM[cam].xyz + (1.0 - rotParams.beta1) * g;
  let v = rotParams.beta2 * rotAdamV[cam].xyz + (1.0 - rotParams.beta2) * (g * g);
  rotAdamM[cam] = vec4f(m, 0.0);
  rotAdamV[cam] = vec4f(v, 0.0);

  let mHat = m * rotParams.invBc1;
  let vHat = v * rotParams.invBc2;
  var step = -rotParams.lr * mHat / (sqrt(vHat) + vec3f(1e-8));
  let sLen = length(step);
  if (sLen > 0.15) {
    step = step * (0.15 / sLen);
  }
  let Rold = loadRot(cam);
  let Rnew = orthonormalize(mulRot(Rold, so3Exp(step)));
  storeRot(cam, Rnew);
}

// ---------------------------------------------------------------------------
// G2: FastMap Normalized Coplanarity (Epipolar) + Anchor Alignment
// ---------------------------------------------------------------------------

@compute @workgroup_size(128)
fn epipolarZeroGrad(@builtin(global_invocation_id) gid: vec3u) {
  let cam = gid.x;
  if (cam >= epiParams.numCams) { return; }
  let b = cam * 3u;
  atomicStore(&gradC[b], 0);
  atomicStore(&gradC[b + 1u], 0);
  atomicStore(&gradC[b + 2u], 0);
  atomicStore(&gradOmega[b], 0);
  atomicStore(&gradOmega[b + 1u], 0);
  atomicStore(&gradOmega[b + 2u], 0);
  let a = cam * 2u;
  epiAdamM[a] = vec4f(0.0);
  epiAdamM[a + 1u] = vec4f(0.0);
  epiAdamV[a] = vec4f(0.0);
  epiAdamV[a + 1u] = vec4f(0.0);
}

@compute @workgroup_size(128)
fn epipolarPairGrad(@builtin(global_invocation_id) gid: vec3u) {
  let m = gid.x;
  if (m >= epiParams.numCorr) { return; }
  let cMeta = epiCorrMeta[m];
  let camI = cMeta.x;
  let camJ = cMeta.y;
  let w = bitcast<f32>(cMeta.z);
  let rays = epiCorrRays[m];

  let Ri = loadRot(camI);
  let Rj = loadRot(camJ);
  let xi = normalize(vec3f(rays.x, rays.y, 1.0));
  let xj = normalize(vec3f(rays.z, rays.w, 1.0));
  let ui = mulRotTVec(Ri, xi);
  let uj = mulRotTVec(Rj, xj);

  let Ci = camCenters[camI].xyz;
  let Cj = camCenters[camJ].xyz;
  let bVec = Cj - Ci;
  let nb = sqrt(dot(bVec, bVec) + 1e-8);
  let bHat = bVec / nb;

  let eVec = cross(ui, uj);
  let ne = sqrt(dot(eVec, eVec) + 1e-4);
  let eHat = eVec / ne;
  let r = dot(bHat, eHat);
  let invD = 1.0 / max(1e-5, epiParams.delta);
  let u = r * invD;
  // Normalize Pseudo-Huber derivative by delta so fine-stage gradients do not
  // quantize to 0 under GRAD_SCALE_EPI = 32768.0. Floor ne with 1e-4 so
  // near-collinear rays (< 0.6 deg parallax) cannot blow up 1/ne.
  let dLdr = w * u * inverseSqrt(1.0 + u * u);

  let gb = clamp(dLdr * (eHat - r * bHat) / nb, vec3f(-MAX_EPI_CORR_GRAD), vec3f(MAX_EPI_CORR_GRAD));
  let ge = dLdr * (bHat - r * eHat) / ne;
  let gui = cross(uj, ge);
  let guj = cross(ge, ui);
  let gwi = clamp(cross(gui, ui), vec3f(-MAX_EPI_CORR_GRAD), vec3f(MAX_EPI_CORR_GRAD));
  let gwj = clamp(cross(guj, uj), vec3f(-MAX_EPI_CORR_GRAD), vec3f(MAX_EPI_CORR_GRAD));

  let qGb = vec3i(round(gb * GRAD_SCALE_EPI));
  let qGwi = vec3i(round(gwi * GRAD_SCALE_EPI));
  let qGwj = vec3i(round(gwj * GRAD_SCALE_EPI));
  let bi = camI * 3u;
  let bj = camJ * 3u;

  atomicAdd(&gradC[bi], -qGb.x);
  atomicAdd(&gradC[bi + 1u], -qGb.y);
  atomicAdd(&gradC[bi + 2u], -qGb.z);
  atomicAdd(&gradC[bj], qGb.x);
  atomicAdd(&gradC[bj + 1u], qGb.y);
  atomicAdd(&gradC[bj + 2u], qGb.z);

  atomicAdd(&gradOmega[bi], qGwi.x);
  atomicAdd(&gradOmega[bi + 1u], qGwi.y);
  atomicAdd(&gradOmega[bi + 2u], qGwi.z);
  atomicAdd(&gradOmega[bj], qGwj.x);
  atomicAdd(&gradOmega[bj + 1u], qGwj.y);
  atomicAdd(&gradOmega[bj + 2u], qGwj.z);
}

@compute @workgroup_size(128)
fn epipolarEdgeGrad(@builtin(global_invocation_id) gid: vec3u) {
  let e = gid.x;
  if (e >= epiParams.numEdges) { return; }
  let edge = rotEdges[e];
  let tw = epiEdgeT[e];
  let Rj = loadRot(edge.idxB);
  // World baseline direction from A to B: b_dir = -R_B^T * t_ab
  let bDir = -mulRotTVec(Rj, tw.xyz);

  let Ci = camCenters[edge.idxA].xyz;
  let Cj = camCenters[edge.idxB].xyz;
  let bVec = Cj - Ci;
  let nb = sqrt(dot(bVec, bVec) + 1e-6);
  let bHat = bVec / nb;

  let c = dot(bHat, bDir);
  let robustScale = inverseSqrt(1.0 + max(0.0, 1.0 - c) * 4.0);
  let coeff = -epiParams.lambdaDir * tw.w * robustScale;
  let gb = clamp(coeff * (bDir - c * bHat) / nb, vec3f(-MAX_EPI_EDGE_GRAD), vec3f(MAX_EPI_EDGE_GRAD));
  let qGb = vec3i(round(gb * GRAD_SCALE_EPI));
  let bi = edge.idxA * 3u;
  let bj = edge.idxB * 3u;
  atomicAdd(&gradC[bi], -qGb.x);
  atomicAdd(&gradC[bi + 1u], -qGb.y);
  atomicAdd(&gradC[bi + 2u], -qGb.z);
  atomicAdd(&gradC[bj], qGb.x);
  atomicAdd(&gradC[bj + 1u], qGb.y);
  atomicAdd(&gradC[bj + 2u], qGb.z);
}

var<workgroup> wgAnchorPos: vec3f;
var<workgroup> wgSumSq: array<f32, 256>;
var<workgroup> wgInvRms: f32;

@compute @workgroup_size(256)
fn epipolarAdamStep(@builtin(local_invocation_id) lidVec: vec3u) {
  let lid = lidVec.x;
  let n = epiParams.numCams;
  let anchor = epiParams.anchorIdx;

  // Phase 1: Per-camera Adam updates on C and R (grid-stride for any n).
  var cam = lid;
  loop {
    if (cam >= n) { break; }
    let b = cam * 3u;
    let gC = vec3f(
      f32(atomicExchange(&gradC[b], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradC[b + 1u], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradC[b + 2u], 0)) / GRAD_SCALE_EPI,
    );
    let gW = vec3f(
      f32(atomicExchange(&gradOmega[b], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradOmega[b + 1u], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradOmega[b + 2u], 0)) / GRAD_SCALE_EPI,
    );
    if (cam != anchor) {
      let mC = epiParams.beta1 * epiAdamM[cam].xyz + (1.0 - epiParams.beta1) * gC;
      let vC = epiParams.beta2 * epiAdamV[cam].xyz + (1.0 - epiParams.beta2) * (gC * gC);
      epiAdamM[cam] = vec4f(mC, 0.0);
      epiAdamV[cam] = vec4f(vC, 0.0);
      var stepC = -epiParams.lrC * (mC * epiParams.invBc1) / (sqrt(max(vec3f(0.0), vC * epiParams.invBc2)) + vec3f(1e-8));
      let lenC = length(stepC);
      if (lenC > 0.25) { stepC = stepC * (0.25 / max(lenC, 1e-8)); }
      camCenters[cam] = vec4f(camCenters[cam].xyz + stepC, 0.0);

      if (epiParams.lrR > 0.0) {
        let mW = epiParams.beta1 * epiAdamM[n + cam].xyz + (1.0 - epiParams.beta1) * gW;
        let vW = epiParams.beta2 * epiAdamV[n + cam].xyz + (1.0 - epiParams.beta2) * (gW * gW);
        epiAdamM[n + cam] = vec4f(mW, 0.0);
        epiAdamV[n + cam] = vec4f(vW, 0.0);
        var stepW = -epiParams.lrR * (mW * epiParams.invBc1) / (sqrt(max(vec3f(0.0), vW * epiParams.invBc2)) + vec3f(1e-8));
        let lenW = length(stepW);
        if (lenW > 0.05) { stepW = stepW * (0.05 / max(lenW, 1e-8)); }
        let Rold = loadRot(cam);
        storeRot(cam, orthonormalize(mulRot(Rold, so3Exp(stepW))));
      }
    }
    cam += 256u;
  }
  workgroupBarrier();

  // Phase 2: Pin anchor to origin.
  if (lid == 0u) {
    wgAnchorPos = camCenters[anchor].xyz;
  }
  workgroupBarrier();

  var localSq = 0.0;
  cam = lid;
  loop {
    if (cam >= n) { break; }
    let shifted = camCenters[cam].xyz - wgAnchorPos;
    camCenters[cam] = vec4f(shifted, 0.0);
    localSq += dot(shifted, shifted);
    cam += 256u;
  }
  wgSumSq[lid] = localSq;
  workgroupBarrier();

  // Uniform unrolled tree reduction for RMS scale (0 barriers inside loops).
  if (lid < 128u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 128u]; }
  workgroupBarrier();
  if (lid < 64u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 64u]; }
  workgroupBarrier();
  if (lid < 32u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 32u]; }
  workgroupBarrier();
  if (lid < 16u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 16u]; }
  workgroupBarrier();
  if (lid < 8u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 8u]; }
  workgroupBarrier();
  if (lid < 4u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 4u]; }
  workgroupBarrier();
  if (lid < 2u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 2u]; }
  workgroupBarrier();
  if (lid < 1u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 1u]; }
  workgroupBarrier();

  if (lid == 0u) {
    let rms = sqrt(max(0.0, wgSumSq[0] / f32(max(1u, n))));
    wgInvRms = select(1.0, 1.0 / max(rms, 1e-6), rms > 1e-6);
  }
  workgroupBarrier();

  cam = lid;
  loop {
    if (cam >= n) { break; }
    camCenters[cam] = vec4f(camCenters[cam].xyz * wgInvRms, 0.0);
    cam += 256u;
  }
}

// ---------------------------------------------------------------------------
// G3: Parallel Multi-View DLT Triangulation (4x4 Cyclic Jacobi)
// ---------------------------------------------------------------------------

fn m4Get(m: ptr<function, array<f32, 16>>, r: u32, c: u32) -> f32 {
  return (*m)[r * 4u + c];
}

fn m4Set(m: ptr<function, array<f32, 16>>, r: u32, c: u32, val: f32) {
  (*m)[r * 4u + c] = val;
}

fn solveDlt4x4(mIn: array<f32, 16>) -> vec4f {
  var M = mIn;
  var diagMax = 1e-12;
  for (var i = 0u; i < 4u; i++) {
    diagMax = max(diagMax, abs(M[i * 4u + i]));
  }
  let invScale = 1.0 / diagMax;
  for (var r = 0u; r < 4u; r++) {
    for (var c = r; c < 4u; c++) {
      let val = M[r * 4u + c] * invScale;
      M[r * 4u + c] = val;
      M[c * 4u + r] = val;
    }
  }

  var V: array<f32, 16>;
  for (var i = 0u; i < 16u; i++) { V[i] = 0.0; }
  V[0] = 1.0; V[5] = 1.0; V[10] = 1.0; V[15] = 1.0;

  let pairP = array<u32, 6>(0u, 0u, 0u, 1u, 1u, 2u);
  let pairQ = array<u32, 6>(1u, 2u, 3u, 2u, 3u, 3u);

  for (var sweep = 0u; sweep < 14u; sweep++) {
    for (var idx = 0u; idx < 6u; idx++) {
      let p = pairP[idx];
      let q = pairQ[idx];
      let apq = m4Get(&M, p, q);
      if (abs(apq) <= 1e-11) { continue; }
      let app = m4Get(&M, p, p);
      let aqq = m4Get(&M, q, q);
      let tau = (aqq - app) / (2.0 * apq);
      let tStep = select(
        -1.0 / (-tau + sqrt(1.0 + tau * tau)),
        1.0 / (tau + sqrt(1.0 + tau * tau)),
        tau >= 0.0,
      );
      let cRot = inverseSqrt(1.0 + tStep * tStep);
      let sRot = tStep * cRot;

      m4Set(&M, p, p, app - tStep * apq);
      m4Set(&M, q, q, aqq + tStep * apq);
      m4Set(&M, p, q, 0.0);
      m4Set(&M, q, p, 0.0);

      for (var r = 0u; r < 4u; r++) {
        if (r == p || r == q) { continue; }
        let arp = m4Get(&M, r, p);
        let arq = m4Get(&M, r, q);
        let nrp = cRot * arp - sRot * arq;
        let nrq = sRot * arp + cRot * arq;
        m4Set(&M, r, p, nrp);
        m4Set(&M, p, r, nrp);
        m4Set(&M, r, q, nrq);
        m4Set(&M, q, r, nrq);
      }
      for (var r = 0u; r < 4u; r++) {
        let vrp = m4Get(&V, r, p);
        let vrq = m4Get(&V, r, q);
        m4Set(&V, r, p, cRot * vrp - sRot * vrq);
        m4Set(&V, r, q, sRot * vrp + cRot * vrq);
      }
    }
  }

  var minCol = 0u;
  var minEig = M[0];
  for (var i = 1u; i < 4u; i++) {
    let e = M[i * 4u + i];
    if (e < minEig) {
      minEig = e;
      minCol = i;
    }
  }

  let vw = m4Get(&V, 3u, minCol);
  if (abs(vw) < 1e-6) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  let X = vec3f(m4Get(&V, 0u, minCol), m4Get(&V, 1u, minCol), m4Get(&V, 2u, minCol)) / vw;
  if (!(all(X == X)) || length(X) > 1e5) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  return vec4f(X, 1.0);
}

fn obsReprojErr(cam: u32, od: vec2f, X: vec3f) -> f32 {
  let R = loadRot(cam);
  let C = camCenters[cam].xyz;
  let xc = mulRotVec(R, X - C);
  if (!(xc.z > 1e-4)) {
    return 1e9;
  }
  let intr = triCamIntr[cam];
  // Compare directly in undistorted pixel space without redundant principal-point terms.
  return length(vec2f(intr.x * (xc.x / xc.z - od.x), intr.y * (xc.y / xc.z - od.y)));
}

@compute @workgroup_size(64)
fn triangulateTracks(@builtin(global_invocation_id) gid: vec3u) {
  let tIdx = gid.x;
  if (tIdx >= triParams.numTracks) { return; }

  let start = triTrackPtr[tIdx];
  let end = triTrackPtr[tIdx + 1u];
  let nObs = end - start;
  if (nObs < 2u) {
    triOutPts[tIdx] = vec4f(0.0, 0.0, 0.0, -1.0);
    return;
  }

  // Symmetric 4x4 normal matrix M = sum (a a^T + b b^T)
  var M: array<f32, 16>;
  for (var i = 0u; i < 16u; i++) { M[i] = 0.0; }

  for (var k = start; k < end; k++) {
    let cam = triObsMeta[k];
    let od = triObsData[k];
    let xn = od.x;
    let yn = od.y;

    let R = loadRot(cam);
    let C = camCenters[cam].xyz;
    let t = -mulRotVec(R, C);
    let p0 = vec4f(R.r0, t.x);
    let p1 = vec4f(R.r1, t.y);
    let p2 = vec4f(R.r2, t.z);

    let w = inverseSqrt(1.0 + xn * xn + yn * yn);
    let a = (xn * p2 - p0) * w;
    let b = (yn * p2 - p1) * w;

    for (var r = 0u; r < 4u; r++) {
      let ar = a[r];
      let br = b[r];
      for (var c = r; c < 4u; c++) {
        M[r * 4u + c] += ar * a[c] + br * b[c];
      }
    }
  }

  let sol1 = solveDlt4x4(M);
  if (sol1.w < 0.5) {
    triOutPts[tIdx] = vec4f(0.0, 0.0, 0.0, -1.0);
    return;
  }
  var X = sol1.xyz;

  // 2nd-pass inlier-only DLT refit when nObs >= 3 and some (not all) observations exceed 1.5x threshold.
  if (nObs >= 3u) {
    let refitThresh = triParams.maxReprojPx * 1.5;
    var inlierCount1 = 0u;
    for (var k = start; k < end; k++) {
      let err1 = obsReprojErr(triObsMeta[k], triObsData[k], X);
      if (err1 <= refitThresh) {
        inlierCount1 += 1u;
      }
    }
    if (inlierCount1 >= 2u && inlierCount1 < nObs) {
      var M2: array<f32, 16>;
      for (var i = 0u; i < 16u; i++) { M2[i] = 0.0; }
      for (var k = start; k < end; k++) {
        let cam = triObsMeta[k];
        let od = triObsData[k];
        let err1 = obsReprojErr(cam, od, X);
        if (err1 > refitThresh) { continue; }

        let xn = od.x;
        let yn = od.y;
        let R = loadRot(cam);
        let C = camCenters[cam].xyz;
        let t = -mulRotVec(R, C);
        let p0 = vec4f(R.r0, t.x);
        let p1 = vec4f(R.r1, t.y);
        let p2 = vec4f(R.r2, t.z);
        let w = inverseSqrt(1.0 + xn * xn + yn * yn);
        let a = (xn * p2 - p0) * w;
        let b = (yn * p2 - p1) * w;
        for (var r = 0u; r < 4u; r++) {
          let ar = a[r];
          let br = b[r];
          for (var c = r; c < 4u; c++) {
            M2[r * 4u + c] += ar * a[c] + br * b[c];
          }
        }
      }
      let sol2 = solveDlt4x4(M2);
      if (sol2.w > 0.5) {
        X = sol2.xyz;
      }
    }
  }

  // Verify positive depth, reprojection error, and minimum triangulation parallax angle over inliers.
  var errSum = 0.0;
  var inlierCount = 0u;
  var ray0 = vec3f(0.0, 0.0, 1.0);
  var rayFar = vec3f(0.0, 0.0, 1.0);
  var minDot = 1.0;

  for (var k = start; k < end; k++) {
    let cam = triObsMeta[k];
    let od = triObsData[k];
    let err = obsReprojErr(cam, od, X);
    if (!(err <= triParams.maxReprojPx)) {
      continue;
    }
    errSum += err;

    let dW = X - camCenters[cam].xyz;
    let dLen = length(dW);
    if (dLen > 1e-6) {
      let ray = dW / dLen;
      if (inlierCount == 0u) {
        ray0 = ray;
        rayFar = ray;
      } else {
        let d0 = dot(ray0, ray);
        let df = dot(rayFar, ray);
        if (d0 < minDot) {
          minDot = d0;
          rayFar = ray;
        }
        if (df < minDot) {
          minDot = df;
        }
      }
    }
    inlierCount += 1u;
  }

  if (inlierCount < 2u || minDot > triParams.minTriangCos) {
    triOutPts[tIdx] = vec4f(0.0, 0.0, 0.0, -1.0);
    return;
  }

  triOutPts[tIdx] = vec4f(X, errSum / f32(inlierCount));
}
