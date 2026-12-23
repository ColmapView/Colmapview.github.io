import {
  freeParamIndices,
  getCameraFxFyCxCy,
  projectCamPoint,
  projectCamPointWithJacobian,
} from './cameraModels';
import { buildPointObsCSR } from './tracks';
import {
  CAMERA_PARAM_STRIDE,
  DEPTH_EPSILON,
  type BundleAdjustStats,
  type GaugeConstraint,
  type KeystoneSceneState,
} from './types';

// ---------------------------------------------------------------------------
// Optional websfm-core WASM bindings (solve_pnp & bundle_adjust)
// ---------------------------------------------------------------------------

type ReconstructionWasmModule = typeof import('websfm-core/wasm/reconstruction');

let _wasmModule: ReconstructionWasmModule | null = null;
let _wasmInitAttempted = false;

export function isReconstructionWasmReady(): boolean {
  return _wasmModule !== null;
}

/**
 * Lazily initialize `websfm-core/wasm/reconstruction` so `solvePnpPose` can
 * delegate P3P (Lambda-Twist) MSAC to the Rust WASM kernel when running in a
 * browser/worker environment. Falls back cleanly to pure-TS if unavailable.
 */
export async function tryInitReconstructionWasm(): Promise<boolean> {
  if (_wasmModule) return true;
  if (_wasmInitAttempted) return false;
  _wasmInitAttempted = true;
  try {
    const mod = await import('websfm-core/wasm/reconstruction');
    if (typeof mod.default === 'function') {
      await mod.default();
    }
    _wasmModule = mod;
    return true;
  } catch {
    return false;
  }
}

/**
 * Expose direct access to `websfm-core`'s WASM `bundle_adjust` when loaded.
 * Used as an optional accelerator when exact Huber + whole-camera fixing is desired;
 * Keystone's default path uses the exact Soft-L1 + 7-DoF TWO_CAMS_FROM_WORLD sparse
 * Schur-complement LM below.
 */
export function runWebSfmWasmBundleAdjust(
  camerasFlat: Float64Array,
  intrinsicsFlat: Float64Array,
  ptsFlat: Float64Array,
  obsIndex: Uint32Array,
  obsPx: Float32Array,
  observationWeight: Float32Array,
  maxIters: number,
  sensorOfCam: Int32Array,
  refineMask: number,
  fixedCam: Uint8Array,
): Float64Array | null {
  if (!_wasmModule?.bundle_adjust) return null;
  return _wasmModule.bundle_adjust(
    camerasFlat,
    intrinsicsFlat,
    ptsFlat,
    obsIndex,
    obsPx,
    observationWeight,
    new Float64Array(0),
    new Float32Array(0),
    new Float64Array(0),
    maxIters,
    sensorOfCam,
    refineMask,
    new Float32Array(0),
    fixedCam,
    new Float64Array(0),
  );
}

// ---------------------------------------------------------------------------
// SO(3) exponential map (Rodrigues formula)
// ---------------------------------------------------------------------------

/**
 * Compute `out = exp([wx, wy, wz]×) * R_in` where `R_in` and `out` are row-major 3×3 matrices.
 */
export function so3LeftMultiply(
  wx: number,
  wy: number,
  wz: number,
  RIn: Float64Array,
  inOffset: number,
  ROut: Float64Array,
  outOffset: number,
): void {
  const thetaSq = wx * wx + wy * wy + wz * wz;
  let coeffA: number;
  let coeffB: number;
  if (thetaSq < 1e-12) {
    coeffA = 1.0 - thetaSq / 6.0;
    coeffB = 0.5 - thetaSq / 24.0;
  } else {
    const theta = Math.sqrt(thetaSq);
    coeffA = Math.sin(theta) / theta;
    coeffB = (1.0 - Math.cos(theta)) / thetaSq;
  }

  // dR = I + A * [w]x + B * [w]x^2
  const wx2 = wx * wx;
  const wy2 = wy * wy;
  const wz2 = wz * wz;
  const wxy = wx * wy;
  const wxz = wx * wz;
  const wyz = wy * wz;

  const d00 = 1.0 - coeffB * (wy2 + wz2);
  const d01 = coeffB * wxy - coeffA * wz;
  const d02 = coeffB * wxz + coeffA * wy;
  const d10 = coeffB * wxy + coeffA * wz;
  const d11 = 1.0 - coeffB * (wx2 + wz2);
  const d12 = coeffB * wyz - coeffA * wx;
  const d20 = coeffB * wxz - coeffA * wy;
  const d21 = coeffB * wyz + coeffA * wx;
  const d22 = 1.0 - coeffB * (wx2 + wy2);

  const r00 = RIn[inOffset];
  const r01 = RIn[inOffset + 1];
  const r02 = RIn[inOffset + 2];
  const r10 = RIn[inOffset + 3];
  const r11 = RIn[inOffset + 4];
  const r12 = RIn[inOffset + 5];
  const r20 = RIn[inOffset + 6];
  const r21 = RIn[inOffset + 7];
  const r22 = RIn[inOffset + 8];

  ROut[outOffset] = d00 * r00 + d01 * r10 + d02 * r20;
  ROut[outOffset + 1] = d00 * r01 + d01 * r11 + d02 * r21;
  ROut[outOffset + 2] = d00 * r02 + d01 * r12 + d02 * r22;
  ROut[outOffset + 3] = d10 * r00 + d11 * r10 + d12 * r20;
  ROut[outOffset + 4] = d10 * r01 + d11 * r11 + d12 * r21;
  ROut[outOffset + 5] = d10 * r02 + d11 * r12 + d12 * r22;
  ROut[outOffset + 6] = d20 * r00 + d21 * r10 + d22 * r20;
  ROut[outOffset + 7] = d20 * r01 + d21 * r11 + d22 * r21;
  ROut[outOffset + 8] = d20 * r02 + d21 * r12 + d22 * r22;
}

// ---------------------------------------------------------------------------
// Dense Cholesky & 3×3 inverse
// ---------------------------------------------------------------------------

function invertSym3x3(
  a00: number,
  a01: number,
  a02: number,
  a11: number,
  a12: number,
  a22: number,
  out: Float64Array,
  o: number,
): boolean {
  const c00 = a11 * a22 - a12 * a12;
  const c01 = -(a01 * a22 - a12 * a02);
  const c02 = a01 * a12 - a11 * a02;
  const c11 = a00 * a22 - a02 * a02;
  const c12 = -(a00 * a12 - a01 * a02);
  const c22 = a00 * a11 - a01 * a01;
  const det = a00 * c00 + a01 * c01 + a02 * c02;
  if (!Number.isFinite(det) || Math.abs(det) <= 1e-30) return false;
  const inv = 1.0 / det;
  out[o] = c00 * inv;
  out[o + 1] = c01 * inv;
  out[o + 2] = c02 * inv;
  out[o + 3] = c01 * inv;
  out[o + 4] = c11 * inv;
  out[o + 5] = c12 * inv;
  out[o + 6] = c02 * inv;
  out[o + 7] = c12 * inv;
  out[o + 8] = c22 * inv;
  return true;
}

/**
 * In-place dense Cholesky factorization and solve `A x = b` for SPD symmetric matrix `A` (n×n).
 * Reads and writes ONLY the lower triangle of `A`.
 * Uses `invDiag`, 4-wide unrolled dot products, and row-contiguous axpy back-substitution.
 * Returns `false` if matrix is not positive definite.
 */
function solveCholesky(
  A: Float64Array,
  b: Float64Array,
  x: Float64Array,
  n: number,
  invDiagScratch?: Float64Array,
): boolean {
  if (n === 0) return true;
  const invDiag =
    invDiagScratch && invDiagScratch.length >= n ? invDiagScratch : new Float64Array(n);

  // Factor A = L L^T in lower triangle of A.
  for (let i = 0; i < n; i++) {
    const rowI = i * n;
    for (let j = 0; j <= i; j++) {
      const rowJ = j * n;
      let sum = A[rowI + j];
      let k = 0;
      for (; k + 3 < j; k += 4) {
        sum -=
          A[rowI + k] * A[rowJ + k] +
          A[rowI + k + 1] * A[rowJ + k + 1] +
          A[rowI + k + 2] * A[rowJ + k + 2] +
          A[rowI + k + 3] * A[rowJ + k + 3];
      }
      for (; k < j; k++) {
        sum -= A[rowI + k] * A[rowJ + k];
      }
      if (i === j) {
        if (!(sum > 0) || !Number.isFinite(sum)) return false;
        const d = Math.sqrt(sum);
        A[rowI + i] = d;
        invDiag[i] = 1.0 / d;
      } else {
        A[rowI + j] = sum * invDiag[j];
      }
    }
  }

  // Forward substitution L y = b (4-wide unrolled inner dot product).
  for (let i = 0; i < n; i++) {
    const rowI = i * n;
    let sum = b[i];
    let k = 0;
    for (; k + 3 < i; k += 4) {
      sum -=
        A[rowI + k] * x[k] +
        A[rowI + k + 1] * x[k + 1] +
        A[rowI + k + 2] * x[k + 2] +
        A[rowI + k + 3] * x[k + 3];
    }
    for (; k < i; k++) {
      sum -= A[rowI + k] * x[k];
    }
    x[i] = sum * invDiag[i];
  }

  // Back substitution L^T x = y (row-contiguous axpy over lower triangle).
  for (let i = n - 1; i >= 0; i--) {
    const val = x[i] * invDiag[i];
    if (!Number.isFinite(val)) return false;
    x[i] = val;
    const rowI = i * n;
    for (let j = 0; j < i; j++) {
      x[j] -= A[rowI + j] * val;
    }
  }
  return true;
}

/**
 * Ceres' LM diagonal damping with Jacobi scaling, clamped to `[1e-6, 1e32]`.
 */
function lmDampDiagonal(diag: number): number {
  const safeDiag = diag > 0 && Number.isFinite(diag) ? diag : 0;
  const scale = 1.0 + Math.sqrt(safeDiag);
  const scaleSq = scale * scale;
  let scaled = safeDiag / scaleSq;
  if (scaled < 1e-6) scaled = 1e-6;
  else if (scaled > 1e32) scaled = 1e32;
  return scaled * scaleSq;
}

// ---------------------------------------------------------------------------
// Sparse Schur-complement Levenberg-Marquardt Bundle Adjustment (Soft-L1)
// ---------------------------------------------------------------------------

export interface BundleAdjustOptions {
  readonly refineFocalLength: boolean;
  readonly refinePrincipalPoint: boolean;
  readonly refineExtraParams: boolean;
  readonly maxIterations: number;
  readonly functionTolerance: number;
  readonly gradientTolerance?: number;
  readonly constantCamera?: Uint8Array;
  /** Optional subset mask of images to include (length numImages). */
  readonly includeImages?: Uint8Array;
}

const MAX_OBS_PARAMS = 14; // 6 pose + max 8 intrinsics (OPENCV)
const DENSE_SCHUR_MAX_SIZE = 1500;

/**
 * Bundle adjustment with Soft-L1 robust loss `ρ(r²) = 2*(sqrt(1 + r²) - 1)`,
 * exact 7-DoF `TWO_CAMS_FROM_WORLD` gauge clamping, and sparse Schur complement
 * elimination of 3D points (dense Cholesky or Jacobi-PCG on reduced camera system).
 */
export function bundleAdjust(
  state: KeystoneSceneState,
  gauge: GaugeConstraint,
  options: BundleAdjustOptions,
): BundleAdjustStats {
  const gradientTolerance = options.gradientTolerance ?? 1e-4;
  const csr = buildPointObsCSR(state);
  const { obsKp: allObsKp, ptPtr: allPtPtr } = csr;

  // Filter live points to those with >= 2 observations in included images.
  const activePts: number[] = [];
  const activePtOfOrig = new Int32Array(state.pointCount).fill(-1);
  const obsListKp: number[] = [];
  const obsListPt: number[] = [];
  const activePtPtrList: number[] = [0];

  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    const start = allPtPtr[p];
    const end = allPtPtr[p + 1];
    let kept = 0;
    for (let k = start; k < end; k++) {
      const kp = allObsKp[k];
      const img = state.imageOf[kp];
      if (!state.registered[img]) continue;
      if (options.includeImages && !options.includeImages[img]) continue;
      kept += 1;
    }
    if (kept < 2) continue;
    const apIdx = activePts.length;
    activePts.push(p);
    activePtOfOrig[p] = apIdx;
    for (let k = start; k < end; k++) {
      const kp = allObsKp[k];
      const img = state.imageOf[kp];
      if (!state.registered[img]) continue;
      if (options.includeImages && !options.includeImages[img]) continue;
      obsListKp.push(kp);
      obsListPt.push(apIdx);
    }
    activePtPtrList.push(obsListKp.length);
  }

  const numPts = activePts.length;
  const numObs = obsListKp.length;
  if (numPts === 0 || numObs === 0) {
    return {
      iterations: 0,
      initialCost: 0,
      finalCost: 0,
      numObservations: 0,
      meanReprojErrorPx: 0,
      converged: true,
    };
  }

  const obsKp = Int32Array.from(obsListKp);
  const obsPt = Int32Array.from(obsListPt);
  const activePtPtr = Int32Array.from(activePtPtrList);
  const obsImg = new Int32Array(numObs);
  const obsCam = new Int32Array(numObs);
  const usedImg = new Uint8Array(state.numImages);
  const usedCam = new Uint8Array(state.numCameras);
  for (let o = 0; o < numObs; o++) {
    const img = state.imageOf[obsKp[o]];
    obsImg[o] = img;
    const cam = state.imageCamera[img];
    obsCam[o] = cam;
    usedImg[img] = 1;
    usedCam[cam] = 1;
  }

  // Assign compact indices for free pose parameters (6 per image minus gauge).
  const poseFixed = new Uint8Array(state.numImages * 6);
  for (let i = 0; i < state.numImages; i++) {
    if (!usedImg[i] || gauge.constantPose[i]) {
      for (let d = 0; d < 6; d++) poseFixed[i * 6 + d] = 1;
    }
  }
  for (const ft of gauge.fixedTranslation) {
    if (ft.image >= 0 && ft.image < state.numImages) {
      poseFixed[ft.image * 6 + 3 + ft.axis] = 1;
    }
  }

  let numY = 0;
  const poseParamIdx = new Int32Array(state.numImages * 6).fill(-1);
  for (let i = 0; i < state.numImages; i++) {
    for (let d = 0; d < 6; d++) {
      if (!poseFixed[i * 6 + d]) {
        poseParamIdx[i * 6 + d] = numY++;
      }
    }
  }

  // Assign compact indices for free intrinsic parameters per camera.
  const camFreeCols: number[][] = new Array(state.numCameras);
  const camParamIdx = new Int32Array(state.numCameras * CAMERA_PARAM_STRIDE).fill(-1);
  for (let c = 0; c < state.numCameras; c++) {
    if (!usedCam[c] || options.constantCamera?.[c]) {
      camFreeCols[c] = [];
      continue;
    }
    const cols = freeParamIndices(
      state.cameraModel[c],
      options.refineFocalLength,
      options.refinePrincipalPoint,
      options.refineExtraParams,
    );
    camFreeCols[c] = cols;
    for (let j = 0; j < cols.length; j++) {
      camParamIdx[c * CAMERA_PARAM_STRIDE + cols[j]] = numY++;
    }
  }

  // Working copies of parameters.
  const curR = new Float64Array(state.rotation);
  const curT = new Float64Array(state.translation);
  const curParams = new Float64Array(state.cameraParams);
  const curXyz = new Float64Array(numPts * 3);
  for (let i = 0; i < numPts; i++) {
    const orig = activePts[i] * 3;
    curXyz[i * 3] = state.xyz[orig];
    curXyz[i * 3 + 1] = state.xyz[orig + 1];
    curXyz[i * 3 + 2] = state.xyz[orig + 2];
  }

  // Next-candidate buffers.
  const candR = new Float64Array(state.rotation.length);
  const candT = new Float64Array(state.translation.length);
  const candParams = new Float64Array(state.cameraParams.length);
  const candXyz = new Float64Array(numPts * 3);

  // Per-observation Jacobian & residual storage.
  const obsLen = new Int32Array(numObs);
  const obsIdx = new Int32Array(numObs * MAX_OBS_PARAMS);
  const obsRes = new Float64Array(numObs * 2); // weighted residuals
  const obsJy = new Float64Array(numObs * 2 * MAX_OBS_PARAMS); // weighted d(u,v)/d(y_local)
  const obsJx = new Float64Array(numObs * 6); // weighted d(u,v)/d(X)
  const obsW = new Float64Array(numObs * MAX_OBS_PARAMS * 3); // J_y^T * J_x per obs

  const gY = new Float64Array(numY);
  const gX = new Float64Array(numPts * 3);
  const diagY = new Float64Array(numY);
  const diagX = new Float64Array(numPts * 3);
  const V = new Float64Array(numPts * 9);
  const Vinv = new Float64Array(numPts * 9);

  // Scratch for per-observation projection & Jacobians.
  const projUV = new Float64Array(2);
  const dPoint = new Float64Array(6);
  const dParams = new Float64Array(16);
  const dPose = new Float64Array(12); // 2×6
  const dX = new Float64Array(6); // 2×3
  const jLocalRow0 = new Float64Array(MAX_OBS_PARAMS);
  const jLocalRow1 = new Float64Array(MAX_OBS_PARAMS);

  // Evaluate cost (and optionally Jacobians + normal equations).
  const evaluate = (
    R: Float64Array,
    T: Float64Array,
    P: Float64Array,
    X: Float64Array,
    withJacobians: boolean,
  ): { cost: number; meanErr: number } => {
    let cost = 0.0;
    let errSum = 0.0;
    let validCount = 0;

    if (withJacobians) {
      gY.fill(0);
      gX.fill(0);
      diagY.fill(0);
      diagX.fill(0);
      V.fill(0);
    }

    for (let o = 0; o < numObs; o++) {
      const kp = obsKp[o];
      const img = obsImg[o];
      const cam = obsCam[o];
      const ap = obsPt[o];
      const kind = state.cameraModel[cam];

      const ro = img * 9;
      const to = img * 3;
      const xo = ap * 3;
      const px = X[xo];
      const py = X[xo + 1];
      const pz = X[xo + 2];

      const rotX = R[ro] * px + R[ro + 1] * py + R[ro + 2] * pz;
      const rotY = R[ro + 3] * px + R[ro + 4] * py + R[ro + 5] * pz;
      const rotZ = R[ro + 6] * px + R[ro + 7] * py + R[ro + 8] * pz;
      const xc = rotX + T[to];
      const yc = rotY + T[to + 1];
      const zc = rotZ + T[to + 2];

      if (!(zc > DEPTH_EPSILON)) {
        if (withJacobians) {
          obsLen[o] = 0;
          obsRes[o * 2] = 0;
          obsRes[o * 2 + 1] = 0;
          obsJx.fill(0, o * 6, o * 6 + 6);
        }
        continue;
      }

      const ok = withJacobians
        ? projectCamPointWithJacobian(P, cam, kind, xc, yc, zc, projUV, dPoint, dParams)
        : projectCamPoint(P, cam, kind, xc, yc, zc, projUV, 0);
      if (!ok) {
        if (withJacobians) {
          obsLen[o] = 0;
          obsRes[o * 2] = 0;
          obsRes[o * 2 + 1] = 0;
          obsJx.fill(0, o * 6, o * 6 + 6);
        }
        continue;
      }

      const rx = projUV[0] - state.xy[kp * 2];
      const ry = projUV[1] - state.xy[kp * 2 + 1];
      const sq = rx * rx + ry * ry;
      const s1 = Math.sqrt(1.0 + sq);
      cost += s1 - 1.0; // 1/2 * rho(sq) where rho(s) = 2*(sqrt(1+s)-1)
      errSum += Math.sqrt(sq);
      validCount += 1;

      if (!withJacobians) continue;

      const w = 1.0 / Math.sqrt(s1); // sqrt(rho'(sq)) = (1 + sq)^(-1/4)
      const wrx = rx * w;
      const wry = ry * w;
      obsRes[o * 2] = wrx;
      obsRes[o * 2 + 1] = wry;

      // dX = dPoint * R (2×3) * w
      const p00 = dPoint[0];
      const p01 = dPoint[1];
      const p02 = dPoint[2];
      const p10 = dPoint[3];
      const p11 = dPoint[4];
      const p12 = dPoint[5];

      const jx00 = (p00 * R[ro] + p01 * R[ro + 3] + p02 * R[ro + 6]) * w;
      const jx01 = (p00 * R[ro + 1] + p01 * R[ro + 4] + p02 * R[ro + 7]) * w;
      const jx02 = (p00 * R[ro + 2] + p01 * R[ro + 5] + p02 * R[ro + 8]) * w;
      const jx10 = (p10 * R[ro] + p11 * R[ro + 3] + p12 * R[ro + 6]) * w;
      const jx11 = (p10 * R[ro + 1] + p11 * R[ro + 4] + p12 * R[ro + 7]) * w;
      const jx12 = (p10 * R[ro + 2] + p11 * R[ro + 5] + p12 * R[ro + 8]) * w;

      const jxBase = o * 6;
      obsJx[jxBase] = jx00;
      obsJx[jxBase + 1] = jx01;
      obsJx[jxBase + 2] = jx02;
      obsJx[jxBase + 3] = jx10;
      obsJx[jxBase + 4] = jx11;
      obsJx[jxBase + 5] = jx12;

      gX[xo] += jx00 * wrx + jx10 * wry;
      gX[xo + 1] += jx01 * wrx + jx11 * wry;
      gX[xo + 2] += jx02 * wrx + jx12 * wry;

      const vBase = ap * 9;
      const v00 = jx00 * jx00 + jx10 * jx10;
      const v01 = jx00 * jx01 + jx10 * jx11;
      const v02 = jx00 * jx02 + jx10 * jx12;
      const v11 = jx01 * jx01 + jx11 * jx11;
      const v12 = jx01 * jx02 + jx11 * jx12;
      const v22 = jx02 * jx02 + jx12 * jx12;
      V[vBase] += v00;
      V[vBase + 1] += v01;
      V[vBase + 2] += v02;
      V[vBase + 3] += v01;
      V[vBase + 4] += v11;
      V[vBase + 5] += v12;
      V[vBase + 6] += v02;
      V[vBase + 7] += v12;
      V[vBase + 8] += v22;
      diagX[xo] += v00;
      diagX[xo + 1] += v11;
      diagX[xo + 2] += v22;

      // dPose = [dPoint * (-[rot]×), dPoint]
      // -[rot]× = [[0, rotZ, -rotY], [-rotZ, 0, rotX], [rotY, -rotX, 0]]
      dPose[0] = -p01 * rotZ + p02 * rotY;
      dPose[1] = p00 * rotZ - p02 * rotX;
      dPose[2] = -p00 * rotY + p01 * rotX;
      dPose[3] = p00;
      dPose[4] = p01;
      dPose[5] = p02;
      dPose[6] = -p11 * rotZ + p12 * rotY;
      dPose[7] = p10 * rotZ - p12 * rotX;
      dPose[8] = -p10 * rotY + p11 * rotX;
      dPose[9] = p10;
      dPose[10] = p11;
      dPose[11] = p12;

      let localLen = 0;
      const idxBase = o * MAX_OBS_PARAMS;
      const jyBase = o * 2 * MAX_OBS_PARAMS;
      const wBase = o * MAX_OBS_PARAMS * 3;

      for (let d = 0; d < 6; d++) {
        const gIdx = poseParamIdx[img * 6 + d];
        if (gIdx < 0) continue;
        const j0 = dPose[d] * w;
        const j1 = dPose[6 + d] * w;
        obsIdx[idxBase + localLen] = gIdx;
        jLocalRow0[localLen] = j0;
        jLocalRow1[localLen] = j1;
        obsJy[jyBase + localLen] = j0;
        obsJy[jyBase + MAX_OBS_PARAMS + localLen] = j1;
        gY[gIdx] += j0 * wrx + j1 * wry;
        diagY[gIdx] += j0 * j0 + j1 * j1;
        obsW[wBase + localLen * 3] = j0 * jx00 + j1 * jx10;
        obsW[wBase + localLen * 3 + 1] = j0 * jx01 + j1 * jx11;
        obsW[wBase + localLen * 3 + 2] = j0 * jx02 + j1 * jx12;
        localLen += 1;
      }

      const freeCols = camFreeCols[cam];
      for (let j = 0; j < freeCols.length; j++) {
        const col = freeCols[j];
        const gIdx = camParamIdx[cam * CAMERA_PARAM_STRIDE + col];
        if (gIdx < 0) continue;
        const j0 = dParams[col] * w;
        const j1 = dParams[8 + col] * w;
        obsIdx[idxBase + localLen] = gIdx;
        jLocalRow0[localLen] = j0;
        jLocalRow1[localLen] = j1;
        obsJy[jyBase + localLen] = j0;
        obsJy[jyBase + MAX_OBS_PARAMS + localLen] = j1;
        gY[gIdx] += j0 * wrx + j1 * wry;
        diagY[gIdx] += j0 * j0 + j1 * j1;
        obsW[wBase + localLen * 3] = j0 * jx00 + j1 * jx10;
        obsW[wBase + localLen * 3 + 1] = j0 * jx01 + j1 * jx11;
        obsW[wBase + localLen * 3 + 2] = j0 * jx02 + j1 * jx12;
        localLen += 1;
      }
      obsLen[o] = localLen;

      // Unused dX check avoided cleanly.
      void dX;
    }

    return {
      cost,
      meanErr: validCount > 0 ? errSum / validCount : 0,
    };
  };

  let curEval = evaluate(curR, curT, curParams, curXyz, true);
  const initialCost = curEval.cost;

  const maxGrad = (): number => {
    let m = 0;
    for (let i = 0; i < numY; i++) {
      const a = Math.abs(gY[i]);
      if (a > m) m = a;
    }
    for (let i = 0; i < numPts * 3; i++) {
      const a = Math.abs(gX[i]);
      if (a > m) m = a;
    }
    return m;
  };

  if (maxGrad() <= gradientTolerance) {
    return {
      iterations: 0,
      initialCost,
      finalCost: curEval.cost,
      numObservations: numObs,
      meanReprojErrorPx: curEval.meanErr,
      converged: true,
    };
  }

  const dampY = new Float64Array(numY);
  const vInvGx = new Float64Array(numPts * 3);
  const rhsY = new Float64Array(numY);
  const deltaY = new Float64Array(numY);
  const deltaX = new Float64Array(numPts * 3);
  const wtDy = new Float64Array(numPts * 3);

  const useDense = numY <= DENSE_SCHUR_MAX_SIZE;
  const schur = useDense ? new Float64Array(numY * numY) : new Float64Array(0);
  const cholInvDiag = useDense ? new Float64Array(numY) : new Float64Array(0);
  const wVinv = new Float64Array(MAX_OBS_PARAMS * 3);
  const ptYStamp = useDense ? new Int32Array(numY) : new Int32Array(0);
  const ptYLocal = useDense ? new Int32Array(numY) : new Int32Array(0);
  let ptYIdx = useDense ? new Int32Array(Math.min(numY, 128)) : new Int32Array(0);
  let ptW = useDense ? new Float64Array(MAX_OBS_PARAMS * 3 * 4) : new Float64Array(0);
  let curPtStamp = 0;

  // PCG buffers when numY > DENSE_SCHUR_MAX_SIZE
  const pcgR = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgZ = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgP = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgAp = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgTempPt = useDense ? new Float64Array(0) : new Float64Array(numPts * 3);
  const pcgTempV = useDense ? new Float64Array(0) : new Float64Array(numPts * 3);
  const schurDiag = useDense ? new Float64Array(0) : new Float64Array(numY);

  const applySchur = (vec: Float64Array, out: Float64Array): void => {
    out.fill(0);
    pcgTempPt.fill(0);
    for (let o = 0; o < numObs; o++) {
      const len = obsLen[o];
      if (len === 0) continue;
      const idxBase = o * MAX_OBS_PARAMS;
      const jyBase = o * 2 * MAX_OBS_PARAMS;
      const wBase = o * MAX_OBS_PARAMS * 3;
      const ap = obsPt[o] * 3;

      let jv0 = 0;
      let jv1 = 0;
      for (let i = 0; i < len; i++) {
        const vi = vec[obsIdx[idxBase + i]];
        jv0 += obsJy[jyBase + i] * vi;
        jv1 += obsJy[jyBase + MAX_OBS_PARAMS + i] * vi;
        pcgTempPt[ap] += obsW[wBase + i * 3] * vi;
        pcgTempPt[ap + 1] += obsW[wBase + i * 3 + 1] * vi;
        pcgTempPt[ap + 2] += obsW[wBase + i * 3 + 2] * vi;
      }
      for (let i = 0; i < len; i++) {
        out[obsIdx[idxBase + i]] += obsJy[jyBase + i] * jv0 + obsJy[jyBase + MAX_OBS_PARAMS + i] * jv1;
      }
    }
    for (let p = 0; p < numPts; p++) {
      const vo = p * 9;
      const xo = p * 3;
      const b0 = pcgTempPt[xo];
      const b1 = pcgTempPt[xo + 1];
      const b2 = pcgTempPt[xo + 2];
      pcgTempV[xo] = Vinv[vo] * b0 + Vinv[vo + 1] * b1 + Vinv[vo + 2] * b2;
      pcgTempV[xo + 1] = Vinv[vo + 3] * b0 + Vinv[vo + 4] * b1 + Vinv[vo + 5] * b2;
      pcgTempV[xo + 2] = Vinv[vo + 6] * b0 + Vinv[vo + 7] * b1 + Vinv[vo + 8] * b2;
    }
    for (let o = 0; o < numObs; o++) {
      const len = obsLen[o];
      if (len === 0) continue;
      const idxBase = o * MAX_OBS_PARAMS;
      const wBase = o * MAX_OBS_PARAMS * 3;
      const xo = obsPt[o] * 3;
      const t0 = pcgTempV[xo];
      const t1 = pcgTempV[xo + 1];
      const t2 = pcgTempV[xo + 2];
      for (let i = 0; i < len; i++) {
        out[obsIdx[idxBase + i]] -=
          obsW[wBase + i * 3] * t0 +
          obsW[wBase + i * 3 + 1] * t1 +
          obsW[wBase + i * 3 + 2] * t2;
      }
    }
    for (let i = 0; i < numY; i++) out[i] += dampY[i] * vec[i];
  };

  let radius = 1e4;
  let decreaseFactor = 2.0;
  let invalidSteps = 0;
  let iterations = 0;
  let converged = false;

  while (iterations < options.maxIterations) {
    iterations += 1;

    // 1. Invert damped 3×3 point blocks V_p + dampX_p.
    let vOk = true;
    for (let p = 0; p < numPts; p++) {
      const vo = p * 9;
      const xo = p * 3;
      const d0 = lmDampDiagonal(diagX[xo]) / radius;
      const d1 = lmDampDiagonal(diagX[xo + 1]) / radius;
      const d2 = lmDampDiagonal(diagX[xo + 2]) / radius;
      if (
        !invertSym3x3(
          V[vo] + d0,
          V[vo + 1],
          V[vo + 2],
          V[vo + 4] + d1,
          V[vo + 5],
          V[vo + 8] + d2,
          Vinv,
          vo,
        )
      ) {
        vOk = false;
        break;
      }
      const gx0 = gX[xo];
      const gx1 = gX[xo + 1];
      const gx2 = gX[xo + 2];
      vInvGx[xo] = Vinv[vo] * gx0 + Vinv[vo + 1] * gx1 + Vinv[vo + 2] * gx2;
      vInvGx[xo + 1] = Vinv[vo + 3] * gx0 + Vinv[vo + 4] * gx1 + Vinv[vo + 5] * gx2;
      vInvGx[xo + 2] = Vinv[vo + 6] * gx0 + Vinv[vo + 7] * gx1 + Vinv[vo + 8] * gx2;
    }

    if (!vOk) {
      invalidSteps += 1;
      radius /= decreaseFactor;
      decreaseFactor *= 2.0;
      if (invalidSteps >= 10 || radius < 1e-32) break;
      continue;
    }

    // 2. Compute reduced RHS: rhsY = -gY + W * V^-1 * gX.
    for (let i = 0; i < numY; i++) {
      dampY[i] = lmDampDiagonal(diagY[i]) / radius;
      rhsY[i] = -gY[i];
    }
    for (let o = 0; o < numObs; o++) {
      const len = obsLen[o];
      if (len === 0) continue;
      const idxBase = o * MAX_OBS_PARAMS;
      const wBase = o * MAX_OBS_PARAMS * 3;
      const xo = obsPt[o] * 3;
      const vg0 = vInvGx[xo];
      const vg1 = vInvGx[xo + 1];
      const vg2 = vInvGx[xo + 2];
      for (let i = 0; i < len; i++) {
        rhsY[obsIdx[idxBase + i]] +=
          obsW[wBase + i * 3] * vg0 +
          obsW[wBase + i * 3 + 1] * vg1 +
          obsW[wBase + i * 3 + 2] * vg2;
      }
    }

    // 3. Solve Schur complement system S * deltaY = rhsY.
    let solveOk = true;
    if (numY > 0) {
      if (useDense) {
        schur.fill(0);
        // Add U + dampY (lower triangle only: gi >= gj).
        for (let i = 0; i < numY; i++) schur[i * numY + i] = dampY[i];
        for (let o = 0; o < numObs; o++) {
          const len = obsLen[o];
          if (len === 0) continue;
          const idxBase = o * MAX_OBS_PARAMS;
          const jyBase = o * 2 * MAX_OBS_PARAMS;
          for (let i = 0; i < len; i++) {
            const gi = obsIdx[idxBase + i];
            const i0 = obsJy[jyBase + i];
            const i1 = obsJy[jyBase + MAX_OBS_PARAMS + i];
            for (let j = i; j < len; j++) {
              const gj = obsIdx[idxBase + j];
              const val = i0 * obsJy[jyBase + j] + i1 * obsJy[jyBase + MAX_OBS_PARAMS + j];
              if (gi >= gj) {
                schur[gi * numY + gj] += val;
              } else {
                schur[gj * numY + gi] += val;
              }
            }
          }
        }
        // Subtract W_p * V_p^-1 * W_p^T per point using stamped Int32Array (lower triangle only).
        for (let p = 0; p < numPts; p++) {
          const start = activePtPtr[p];
          const end = activePtPtr[p + 1];
          curPtStamp += 1;
          if (curPtStamp === 0x7fffffff) {
            ptYStamp.fill(0);
            curPtStamp = 1;
          }
          let wCount = 0;
          for (let o = start; o < end; o++) {
            const len = obsLen[o];
            if (len === 0) continue;
            const idxBase = o * MAX_OBS_PARAMS;
            const wBase = o * MAX_OBS_PARAMS * 3;
            for (let i = 0; i < len; i++) {
              const gi = obsIdx[idxBase + i];
              let local: number;
              if (ptYStamp[gi] === curPtStamp) {
                local = ptYLocal[gi];
              } else {
                local = wCount++;
                ptYStamp[gi] = curPtStamp;
                ptYLocal[gi] = local;
                if (wCount > ptYIdx.length) {
                  const nextIdx = new Int32Array(ptYIdx.length * 2);
                  nextIdx.set(ptYIdx);
                  ptYIdx = nextIdx;
                }
                ptYIdx[local] = gi;
                if (wCount * 3 > ptW.length) {
                  const nextW = new Float64Array(ptW.length * 2);
                  nextW.set(ptW);
                  ptW = nextW;
                }
                ptW[local * 3] = 0;
                ptW[local * 3 + 1] = 0;
                ptW[local * 3 + 2] = 0;
              }
              ptW[local * 3] += obsW[wBase + i * 3];
              ptW[local * 3 + 1] += obsW[wBase + i * 3 + 1];
              ptW[local * 3 + 2] += obsW[wBase + i * 3 + 2];
            }
          }
          if (wCount === 0) continue;
          const vo = p * 9;
          if (wCount * 3 > wVinv.length) {
            // Compute directly without growing shared buffer.
            for (let i = 0; i < wCount; i++) {
              const wi0 = ptW[i * 3];
              const wi1 = ptW[i * 3 + 1];
              const wi2 = ptW[i * 3 + 2];
              const t0 = wi0 * Vinv[vo] + wi1 * Vinv[vo + 3] + wi2 * Vinv[vo + 6];
              const t1 = wi0 * Vinv[vo + 1] + wi1 * Vinv[vo + 4] + wi2 * Vinv[vo + 7];
              const t2 = wi0 * Vinv[vo + 2] + wi1 * Vinv[vo + 5] + wi2 * Vinv[vo + 8];
              const gi = ptYIdx[i];
              for (let j = i; j < wCount; j++) {
                const gj = ptYIdx[j];
                const sub = t0 * ptW[j * 3] + t1 * ptW[j * 3 + 1] + t2 * ptW[j * 3 + 2];
                if (gi >= gj) {
                  schur[gi * numY + gj] -= sub;
                } else {
                  schur[gj * numY + gi] -= sub;
                }
              }
            }
          } else {
            for (let i = 0; i < wCount; i++) {
              const wi0 = ptW[i * 3];
              const wi1 = ptW[i * 3 + 1];
              const wi2 = ptW[i * 3 + 2];
              wVinv[i * 3] = wi0 * Vinv[vo] + wi1 * Vinv[vo + 3] + wi2 * Vinv[vo + 6];
              wVinv[i * 3 + 1] = wi0 * Vinv[vo + 1] + wi1 * Vinv[vo + 4] + wi2 * Vinv[vo + 7];
              wVinv[i * 3 + 2] = wi0 * Vinv[vo + 2] + wi1 * Vinv[vo + 5] + wi2 * Vinv[vo + 8];
            }
            for (let i = 0; i < wCount; i++) {
              const gi = ptYIdx[i];
              const t0 = wVinv[i * 3];
              const t1 = wVinv[i * 3 + 1];
              const t2 = wVinv[i * 3 + 2];
              for (let j = i; j < wCount; j++) {
                const gj = ptYIdx[j];
                const sub = t0 * ptW[j * 3] + t1 * ptW[j * 3 + 1] + t2 * ptW[j * 3 + 2];
                if (gi >= gj) {
                  schur[gi * numY + gj] -= sub;
                } else {
                  schur[gj * numY + gi] -= sub;
                }
              }
            }
          }
        }
        solveOk = solveCholesky(schur, rhsY, deltaY, numY, cholInvDiag);
      } else {
        // Jacobi-preconditioned Conjugate Gradient fallback for large systems.
        let r0NormSq = 0;
        for (let i = 0; i < numY; i++) {
          const d = diagY[i] + dampY[i];
          schurDiag[i] = d > 1e-12 ? 1.0 / d : 1.0;
          deltaY[i] = 0;
          const ri = rhsY[i];
          pcgR[i] = ri;
          r0NormSq += ri * ri;
          pcgZ[i] = ri * schurDiag[i];
          pcgP[i] = pcgZ[i];
        }
        const rTolSq = Math.max(1e-20, 1e-16 * r0NormSq); // rNorm <= 1e-8 * r0Norm
        let rz = 0;
        for (let i = 0; i < numY; i++) rz += pcgR[i] * pcgZ[i];
        let qPrev = 0;
        for (let iter = 1; iter <= 200; iter++) {
          applySchur(pcgP, pcgAp);
          let pAp = 0;
          for (let i = 0; i < numY; i++) pAp += pcgP[i] * pcgAp[i];
          if (!(pAp > 1e-30) || !Number.isFinite(pAp)) {
            solveOk = iter > 1;
            break;
          }
          const alpha = rz / pAp;
          let q = 0;
          let rNorm = 0;
          for (let i = 0; i < numY; i++) {
            deltaY[i] += alpha * pcgP[i];
            pcgR[i] -= alpha * pcgAp[i];
            q -= deltaY[i] * (rhsY[i] + pcgR[i]);
            rNorm += pcgR[i] * pcgR[i];
          }
          if (rNorm <= rTolSq || (q !== 0 && (iter * (q - qPrev)) / q < 0.1)) break;
          qPrev = q;
          let rzNew = 0;
          for (let i = 0; i < numY; i++) {
            pcgZ[i] = pcgR[i] * schurDiag[i];
            rzNew += pcgR[i] * pcgZ[i];
          }
          const beta = rzNew / Math.max(rz, 1e-30);
          for (let i = 0; i < numY; i++) pcgP[i] = pcgZ[i] + beta * pcgP[i];
          rz = rzNew;
        }
      }
    }

    if (!solveOk) {
      invalidSteps += 1;
      radius /= decreaseFactor;
      decreaseFactor *= 2.0;
      if (invalidSteps >= 10 || radius < 1e-32) break;
      continue;
    }

    // 4. Back-substitute deltaX = V^-1 * (-gX - W^T * deltaY).
    wtDy.fill(0);
    for (let o = 0; o < numObs; o++) {
      const len = obsLen[o];
      if (len === 0) continue;
      const idxBase = o * MAX_OBS_PARAMS;
      const wBase = o * MAX_OBS_PARAMS * 3;
      const xo = obsPt[o] * 3;
      for (let i = 0; i < len; i++) {
        const dyi = deltaY[obsIdx[idxBase + i]];
        wtDy[xo] += obsW[wBase + i * 3] * dyi;
        wtDy[xo + 1] += obsW[wBase + i * 3 + 1] * dyi;
        wtDy[xo + 2] += obsW[wBase + i * 3 + 2] * dyi;
      }
    }
    let stepFinite = true;
    for (let p = 0; p < numPts; p++) {
      const vo = p * 9;
      const xo = p * 3;
      const b0 = -gX[xo] - wtDy[xo];
      const b1 = -gX[xo + 1] - wtDy[xo + 1];
      const b2 = -gX[xo + 2] - wtDy[xo + 2];
      const dx0 = Vinv[vo] * b0 + Vinv[vo + 1] * b1 + Vinv[vo + 2] * b2;
      const dx1 = Vinv[vo + 3] * b0 + Vinv[vo + 4] * b1 + Vinv[vo + 5] * b2;
      const dx2 = Vinv[vo + 6] * b0 + Vinv[vo + 7] * b1 + Vinv[vo + 8] * b2;
      if (!Number.isFinite(dx0) || !Number.isFinite(dx1) || !Number.isFinite(dx2)) {
        stepFinite = false;
        break;
      }
      deltaX[xo] = dx0;
      deltaX[xo + 1] = dx1;
      deltaX[xo + 2] = dx2;
    }

    if (!stepFinite) {
      invalidSteps += 1;
      radius /= decreaseFactor;
      decreaseFactor *= 2.0;
      if (invalidSteps >= 10 || radius < 1e-32) break;
      continue;
    }
    invalidSteps = 0;

    // 5. Compute predicted linear model decrease: -(r^T J d + 0.5 ||J d||^2).
    let rJd = 0;
    let jdSq = 0;
    for (let o = 0; o < numObs; o++) {
      const len = obsLen[o];
      if (len === 0) continue;
      const idxBase = o * MAX_OBS_PARAMS;
      const jyBase = o * 2 * MAX_OBS_PARAMS;
      const jxBase = o * 6;
      const xo = obsPt[o] * 3;
      const dx0 = deltaX[xo];
      const dx1 = deltaX[xo + 1];
      const dx2 = deltaX[xo + 2];
      let jd0 = obsJx[jxBase] * dx0 + obsJx[jxBase + 1] * dx1 + obsJx[jxBase + 2] * dx2;
      let jd1 = obsJx[jxBase + 3] * dx0 + obsJx[jxBase + 4] * dx1 + obsJx[jxBase + 5] * dx2;
      for (let i = 0; i < len; i++) {
        const dyi = deltaY[obsIdx[idxBase + i]];
        jd0 += obsJy[jyBase + i] * dyi;
        jd1 += obsJy[jyBase + MAX_OBS_PARAMS + i] * dyi;
      }
      rJd += obsRes[o * 2] * jd0 + obsRes[o * 2 + 1] * jd1;
      jdSq += jd0 * jd0 + jd1 * jd1;
    }
    const modelChange = -(rJd + 0.5 * jdSq);

    // 6. Apply candidate update.
    candR.set(curR);
    candT.set(curT);
    candParams.set(curParams);
    for (let i = 0; i < state.numImages; i++) {
      if (!usedImg[i]) continue;
      const pi = i * 6;
      const i0 = poseParamIdx[pi];
      const i1 = poseParamIdx[pi + 1];
      const i2 = poseParamIdx[pi + 2];
      const wx = i0 >= 0 ? deltaY[i0] : 0;
      const wy = i1 >= 0 ? deltaY[i1] : 0;
      const wz = i2 >= 0 ? deltaY[i2] : 0;
      if (wx !== 0 || wy !== 0 || wz !== 0) {
        so3LeftMultiply(wx, wy, wz, curR, i * 9, candR, i * 9);
      }
      const i3 = poseParamIdx[pi + 3];
      const i4 = poseParamIdx[pi + 4];
      const i5 = poseParamIdx[pi + 5];
      if (i3 >= 0) candT[i * 3] += deltaY[i3];
      if (i4 >= 0) candT[i * 3 + 1] += deltaY[i4];
      if (i5 >= 0) candT[i * 3 + 2] += deltaY[i5];
    }
    for (let c = 0; c < state.numCameras; c++) {
      const freeCols = camFreeCols[c];
      for (let j = 0; j < freeCols.length; j++) {
        const col = freeCols[j];
        const gi = camParamIdx[c * CAMERA_PARAM_STRIDE + col];
        if (gi >= 0) candParams[c * CAMERA_PARAM_STRIDE + col] += deltaY[gi];
      }
    }
    for (let i = 0; i < numPts * 3; i++) {
      candXyz[i] = curXyz[i] + deltaX[i];
    }

    const candEval = evaluate(candR, candT, candParams, candXyz, false);
    if (!Number.isFinite(candEval.cost)) {
      radius /= decreaseFactor;
      decreaseFactor *= 2.0;
      if (radius < 1e-32) break;
      continue;
    }

    const costDiff = curEval.cost - candEval.cost;
    const quality = modelChange > 0 ? costDiff / modelChange : -1.0;

    if (quality > 1e-3) {
      curR.set(candR);
      curT.set(candT);
      curParams.set(candParams);
      curXyz.set(candXyz);
      curEval = evaluate(curR, curT, curParams, curXyz, true);

      const twoQm1 = 2.0 * quality - 1.0;
      const factor = Math.max(1.0 / 3.0, 1.0 - twoQm1 * twoQm1 * twoQm1);
      radius = Math.min(radius / factor, 1e16);
      decreaseFactor = 2.0;

      if (Math.abs(costDiff) <= options.functionTolerance * Math.max(1e-12, curEval.cost + costDiff)) {
        converged = true;
        break;
      }
      if (maxGrad() <= gradientTolerance) {
        converged = true;
        break;
      }
    } else {
      radius /= decreaseFactor;
      decreaseFactor *= 2.0;
      if (radius < 1e-32) break;
    }
  }

  // Write optimized state back.
  state.rotation.set(curR);
  state.translation.set(curT);
  const intrinsicsChanged =
    options.refineFocalLength || options.refinePrincipalPoint || options.refineExtraParams;
  if (intrinsicsChanged) {
    state.cameraParams.set(curParams);
    state.raysDirty = true;
  }
  for (let i = 0; i < numPts; i++) {
    const orig = activePts[i] * 3;
    state.xyz[orig] = curXyz[i * 3];
    state.xyz[orig + 1] = curXyz[i * 3 + 1];
    state.xyz[orig + 2] = curXyz[i * 3 + 2];
  }

  return {
    iterations,
    initialCost,
    finalCost: curEval.cost,
    numObservations: numObs,
    meanReprojErrorPx: curEval.meanErr,
    converged,
  };
}

// ---------------------------------------------------------------------------
// Cauchy-loss 6-DoF (+ optional focal/extra) pose refinement for registration
// ---------------------------------------------------------------------------

/**
 * Refine a single camera pose `(R, t)` (and optionally camera intrinsics) against
 * fixed 3D-2D correspondences using Cauchy robust loss `log(1 + r²)`.
 */
export function refinePoseCauchy(
  state: KeystoneSceneState,
  imgIdx: number,
  worldPts: Float64Array,
  imagePts: Float64Array,
  count: number,
  refineFocal: boolean,
  refineExtra: boolean,
  maxIterations = 100,
): { ok: boolean; meanErrPx: number } {
  const cam = state.imageCamera[imgIdx];
  const kind = state.cameraModel[cam];
  const freeCols = freeParamIndices(kind, refineFocal, false, refineExtra);
  const nParams = 6 + freeCols.length;

  const curR = state.rotation.slice(imgIdx * 9, imgIdx * 9 + 9);
  const curT = state.translation.slice(imgIdx * 3, imgIdx * 3 + 3);
  const curP = state.cameraParams.slice(cam * CAMERA_PARAM_STRIDE, (cam + 1) * CAMERA_PARAM_STRIDE);

  const candR = new Float64Array(9);
  const candT = new Float64Array(3);
  const candP = new Float64Array(CAMERA_PARAM_STRIDE);
  const tmpP = new Float64Array(CAMERA_PARAM_STRIDE);
  const projUV = new Float64Array(2);
  const dPoint = new Float64Array(6);
  const dParams = new Float64Array(16);
  const jRow0 = new Float64Array(nParams);
  const jRow1 = new Float64Array(nParams);

  const H = new Float64Array(nParams * nParams);
  const Hd = new Float64Array(nParams * nParams);
  const g = new Float64Array(nParams);
  const step = new Float64Array(nParams);

  const evalPose = (
    R: Float64Array,
    t: Float64Array,
    P: Float64Array,
    buildNormal: boolean,
  ): { cost: number; meanErr: number; valid: number } => {
    let cost = 0;
    let errSum = 0;
    let valid = 0;
    if (buildNormal) {
      H.fill(0);
      g.fill(0);
    }
    for (let i = 0; i < count; i++) {
      const px = worldPts[i * 3];
      const py = worldPts[i * 3 + 1];
      const pz = worldPts[i * 3 + 2];
      const rotX = R[0] * px + R[1] * py + R[2] * pz;
      const rotY = R[3] * px + R[4] * py + R[5] * pz;
      const rotZ = R[6] * px + R[7] * py + R[8] * pz;
      const xc = rotX + t[0];
      const yc = rotY + t[1];
      const zc = rotZ + t[2];
      if (!(zc > DEPTH_EPSILON)) continue;

      const ok = buildNormal
        ? projectCamPointWithJacobian(P, 0, kind, xc, yc, zc, projUV, dPoint, dParams)
        : projectCamPoint(P, 0, kind, xc, yc, zc, projUV, 0);
      if (!ok) continue;

      const rx = projUV[0] - imagePts[i * 2];
      const ry = projUV[1] - imagePts[i * 2 + 1];
      const sq = rx * rx + ry * ry;
      cost += Math.log1p(sq);
      errSum += Math.sqrt(sq);
      valid += 1;

      if (!buildNormal) continue;
      const w = 1.0 / Math.sqrt(1.0 + sq);
      const wrx = rx * w;
      const wry = ry * w;
      const p00 = dPoint[0];
      const p01 = dPoint[1];
      const p02 = dPoint[2];
      const p10 = dPoint[3];
      const p11 = dPoint[4];
      const p12 = dPoint[5];

      jRow0[0] = (-p01 * rotZ + p02 * rotY) * w;
      jRow0[1] = (p00 * rotZ - p02 * rotX) * w;
      jRow0[2] = (-p00 * rotY + p01 * rotX) * w;
      jRow0[3] = p00 * w;
      jRow0[4] = p01 * w;
      jRow0[5] = p02 * w;
      jRow1[0] = (-p11 * rotZ + p12 * rotY) * w;
      jRow1[1] = (p10 * rotZ - p12 * rotX) * w;
      jRow1[2] = (-p10 * rotY + p11 * rotX) * w;
      jRow1[3] = p10 * w;
      jRow1[4] = p11 * w;
      jRow1[5] = p12 * w;
      for (let j = 0; j < freeCols.length; j++) {
        const col = freeCols[j];
        jRow0[6 + j] = dParams[col] * w;
        jRow1[6 + j] = dParams[8 + col] * w;
      }

      for (let a = 0; a < nParams; a++) {
        g[a] += jRow0[a] * wrx + jRow1[a] * wry;
        for (let b = a; b < nParams; b++) {
          const val = jRow0[a] * jRow0[b] + jRow1[a] * jRow1[b];
          H[a * nParams + b] += val;
          if (a !== b) H[b * nParams + a] += val;
        }
      }
    }
    return { cost, meanErr: valid > 0 ? errSum / valid : Infinity, valid };
  };

  let damping = 1e-4;
  let curEval = evalPose(curR, curT, curP, true);
  if (curEval.valid < 4) return { ok: false, meanErrPx: Infinity };

  for (let iter = 0; iter < maxIterations; iter++) {
    Hd.set(H);
    for (let i = 0; i < nParams; i++) {
      const diag = Math.max(H[i * nParams + i], 1e-12);
      Hd[i * nParams + i] += damping * diag;
    }
    const negG = new Float64Array(nParams);
    for (let i = 0; i < nParams; i++) negG[i] = -g[i];
    if (!solveCholesky(Hd, negG, step, nParams)) {
      damping *= 10;
      if (damping > 1e8) break;
      continue;
    }

    so3LeftMultiply(step[0], step[1], step[2], curR, 0, candR, 0);
    candT[0] = curT[0] + step[3];
    candT[1] = curT[1] + step[4];
    candT[2] = curT[2] + step[5];
    candP.set(curP);
    for (let j = 0; j < freeCols.length; j++) {
      candP[freeCols[j]] += step[6 + j];
    }

    const candEval = evalPose(candR, candT, candP, false);
    if (candEval.valid >= 4 && candEval.cost < curEval.cost) {
      const converged = curEval.cost - candEval.cost <= 1e-10 * Math.max(1e-12, curEval.cost);
      curR.set(candR);
      curT.set(candT);
      curP.set(candP);
      curEval = evalPose(curR, curT, curP, true);
      damping = Math.max(damping / 10, 1e-12);
      if (converged) break;
    } else {
      damping *= 10;
      if (damping > 1e8) break;
    }
  }

  for (let i = 0; i < 9; i++) {
    if (!Number.isFinite(curR[i])) return { ok: false, meanErrPx: Infinity };
  }
  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(curT[i])) return { ok: false, meanErrPx: Infinity };
  }
  for (let i = 0; i < CAMERA_PARAM_STRIDE; i++) {
    if (!Number.isFinite(curP[i])) return { ok: false, meanErrPx: Infinity };
  }

  tmpP.set(curP);
  state.rotation.set(curR, imgIdx * 9);
  state.translation.set(curT, imgIdx * 3);
  if (freeCols.length > 0) {
    state.cameraParams.set(tmpP, cam * CAMERA_PARAM_STRIDE);
    state.raysDirty = true;
  }
  return { ok: true, meanErrPx: curEval.meanErr };
}

// ---------------------------------------------------------------------------
// PnP solver (websfm-core WASM P3P MSAC + pure-TS DLT+RANSAC fallback)
// ---------------------------------------------------------------------------

/**
 * Estimate absolute camera pose from 3D-2D correspondences.
 * Uses `websfm-core`'s Rust WASM `solve_pnp` (P3P Lambda-Twist MSAC + Gauss-Newton)
 * when initialized; otherwise runs a pure-TS normalized DLT + RANSAC + Cauchy LM.
 */
export function solvePnpPose(
  worldPts: Float64Array,
  imagePts: Float64Array,
  count: number,
  params: Float64Array,
  camIdx: number,
  kind: number,
  maxErrorPx = 12.0,
  maxIters = 500,
  seed = 0,
): { R: Float64Array; t: Float64Array; inliers: Uint8Array; inlierCount: number } | null {
  if (count < 6) return null;
  const [fx, fy, cx, cy] = getCameraFxFyCxCy(params, camIdx, kind);

  // Fast path: websfm-core WASM P3P MSAC!
  if (_wasmModule?.solve_pnp) {
    const flat3 = new Float32Array(count * 3);
    const flat2 = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      flat3[i * 3] = worldPts[i * 3];
      flat3[i * 3 + 1] = worldPts[i * 3 + 1];
      flat3[i * 3 + 2] = worldPts[i * 3 + 2];
      flat2[i * 2] = imagePts[i * 2];
      flat2[i * 2 + 1] = imagePts[i * 2 + 1];
    }
    const raw = _wasmModule.solve_pnp(flat3, flat2, fx, fy, cx, cy, maxErrorPx, maxIters, seed >>> 0);
    if (raw && raw.length >= 12 + count) {
      const R = new Float64Array(9);
      for (let i = 0; i < 9; i++) R[i] = raw[i];
      const t = new Float64Array([raw[9], raw[10], raw[11]]);
      const inliers = new Uint8Array(count);
      let inlierCount = 0;
      for (let i = 0; i < count; i++) {
        if (raw[12 + i] > 0.5) {
          inliers[i] = 1;
          inlierCount += 1;
        }
      }
      if (inlierCount >= 6) {
        return { R, t, inliers, inlierCount };
      }
    }
  }

  // Fallback: Pure-TS normalized DLT PnP with RANSAC + orthonormalization.
  const normPts = new Float64Array(count * 2);
  const invFx = fx > 1e-9 ? 1.0 / fx : 1.0;
  const invFy = fy > 1e-9 ? 1.0 / fy : 1.0;
  for (let i = 0; i < count; i++) {
    normPts[i * 2] = (imagePts[i * 2] - cx) * invFx;
    normPts[i * 2 + 1] = (imagePts[i * 2 + 1] - cy) * invFy;
  }

  const solveDltSubset = (indices: readonly number[]): { R: Float64Array; t: Float64Array } | null => {
    const m = indices.length;
    if (m < 6) return null;
    // Build centered 11-param linear system (or 12-param AtA eigenvector).
    // Normalize 3D points for conditioning.
    let mx = 0;
    let my = 0;
    let mz = 0;
    for (let i = 0; i < m; i++) {
      const k = indices[i] * 3;
      mx += worldPts[k];
      my += worldPts[k + 1];
      mz += worldPts[k + 2];
    }
    mx /= m;
    my /= m;
    mz /= m;
    let distSum = 0;
    for (let i = 0; i < m; i++) {
      const k = indices[i] * 3;
      distSum += Math.hypot(worldPts[k] - mx, worldPts[k + 1] - my, worldPts[k + 2] - mz);
    }
    const scale = distSum > 1e-12 ? Math.sqrt(3.0) * m / distSum : 1.0;

    // 12×12 symmetric A^T A solved via inverse-power / Jacobi eigensolver.
    const AtA = new Float64Array(144);
    const row = new Float64Array(12);
    for (let i = 0; i < m; i++) {
      const idx = indices[i];
      const X = (worldPts[idx * 3] - mx) * scale;
      const Y = (worldPts[idx * 3 + 1] - my) * scale;
      const Z = (worldPts[idx * 3 + 2] - mz) * scale;
      const u = normPts[idx * 2];
      const v = normPts[idx * 2 + 1];

      row[0] = X; row[1] = Y; row[2] = Z; row[3] = 1;
      row[4] = 0; row[5] = 0; row[6] = 0; row[7] = 0;
      row[8] = -u * X; row[9] = -u * Y; row[10] = -u * Z; row[11] = -u;
      for (let a = 0; a < 12; a++) {
        const ra = row[a];
        for (let b = a; b < 12; b++) AtA[a * 12 + b] += ra * row[b];
      }

      row[0] = 0; row[1] = 0; row[2] = 0; row[3] = 0;
      row[4] = X; row[5] = Y; row[6] = Z; row[7] = 1;
      row[8] = -v * X; row[9] = -v * Y; row[10] = -v * Z; row[11] = -v;
      for (let a = 0; a < 12; a++) {
        const ra = row[a];
        for (let b = a; b < 12; b++) AtA[a * 12 + b] += ra * row[b];
      }
    }
    for (let a = 0; a < 12; a++) {
      for (let b = a + 1; b < 12; b++) AtA[b * 12 + a] = AtA[a * 12 + b];
    }

    const pVec = smallestEigenvectorNxN(AtA, 12);
    if (!pVec) return null;

    // Extract unnormalized R (3×3) and t (3).
    const Rraw = new Float64Array([
      pVec[0], pVec[1], pVec[2],
      pVec[4], pVec[5], pVec[6],
      pVec[8], pVec[9], pVec[10],
    ]);
    // Choose global sign so the normalized centroid has positive depth along z.
    let sT0 = pVec[3];
    let sT1 = pVec[7];
    let sT2 = pVec[11];
    if (sT2 < 0) {
      for (let i = 0; i < 9; i++) Rraw[i] = -Rraw[i];
      sT0 = -sT0;
      sT1 = -sT1;
      sT2 = -sT2;
    }

    // Polar decomposition R = U V^T via fast iterative Higham/Newton step on 3×3 matrix.
    const rScale = Math.hypot(
      Rraw[0], Rraw[1], Rraw[2],
      Rraw[3], Rraw[4], Rraw[5],
      Rraw[6], Rraw[7], Rraw[8],
    ) / Math.sqrt(3.0);
    if (!(rScale > 1e-12) || !Number.isFinite(rScale)) return null;
    const R = new Float64Array(9);
    for (let i = 0; i < 9; i++) R[i] = Rraw[i] / rScale;
    let tScaled0 = sT0 / rScale;
    let tScaled1 = sT1 / rScale;
    let tScaled2 = sT2 / rScale;

    // Ensure proper rotation (det > 0): negate BOTH R and t to preserve projection!
    const det =
      R[0] * (R[4] * R[8] - R[5] * R[7]) -
      R[1] * (R[3] * R[8] - R[5] * R[6]) +
      R[2] * (R[3] * R[7] - R[4] * R[6]);
    if (det < 0) {
      for (let i = 0; i < 9; i++) R[i] = -R[i];
      tScaled0 = -tScaled0;
      tScaled1 = -tScaled1;
      tScaled2 = -tScaled2;
    }
    orthonormalize3x3(R);

    // Undo 3D centering: P * (s*(X - m)) = s*R*X + (t' - s*R*m) -> divide by s
    const t = new Float64Array([
      tScaled0 / scale - (R[0] * mx + R[1] * my + R[2] * mz),
      tScaled1 / scale - (R[3] * mx + R[4] * my + R[5] * mz),
      tScaled2 / scale - (R[6] * mx + R[7] * my + R[8] * mz),
    ]);
    // Verify majority positive depth; if not, keep only valid cheirality hypotheses.
    let posCount = 0;
    for (let i = 0; i < m; i++) {
      const k = indices[i] * 3;
      const zc = R[6] * worldPts[k] + R[7] * worldPts[k + 1] + R[8] * worldPts[k + 2] + t[2];
      if (zc > DEPTH_EPSILON) posCount += 1;
    }
    if (posCount < m * 0.5) return null;
    return { R, t };
  };

  const maxSq = maxErrorPx * maxErrorPx;
  const projUV = new Float64Array(2);
  let bestR: Float64Array | null = null;
  let bestT: Float64Array | null = null;
  const bestInliers = new Uint8Array(count);
  let bestCount = 0;

  let rngState = (seed ^ 0x9e3779b9) >>> 0 || 12345;
  const nextInt = (max: number): number => {
    rngState ^= rngState << 13;
    rngState ^= rngState >>> 17;
    rngState ^= rngState << 5;
    return (rngState >>> 0) % max;
  };

  const trials = Math.min(maxIters, count <= 10 ? 20 : 120);
  const sample: number[] = [];
  const evalMask = new Uint8Array(count);

  const evalCandidate = (R: Float64Array, t: Float64Array): number => {
    let inl = 0;
    for (let i = 0; i < count; i++) {
      const px = worldPts[i * 3];
      const py = worldPts[i * 3 + 1];
      const pz = worldPts[i * 3 + 2];
      const xc = R[0] * px + R[1] * py + R[2] * pz + t[0];
      const yc = R[3] * px + R[4] * py + R[5] * pz + t[1];
      const zc = R[6] * px + R[7] * py + R[8] * pz + t[2];
      if (!(zc > DEPTH_EPSILON)) {
        evalMask[i] = 0;
        continue;
      }
      if (!projectCamPoint(params, camIdx, kind, xc, yc, zc, projUV, 0)) {
        evalMask[i] = 0;
        continue;
      }
      const dx = projUV[0] - imagePts[i * 2];
      const dy = projUV[1] - imagePts[i * 2 + 1];
      if (dx * dx + dy * dy <= maxSq) {
        evalMask[i] = 1;
        inl += 1;
      } else {
        evalMask[i] = 0;
      }
    }
    return inl;
  };

  // First try all points (very fast & clean when outlier fraction is low).
  const allIndices = Array.from({ length: count }, (_, i) => i);
  const fullSol = solveDltSubset(allIndices);
  if (fullSol) {
    const inl = evalCandidate(fullSol.R, fullSol.t);
    if (inl > bestCount) {
      bestCount = inl;
      bestR = fullSol.R;
      bestT = fullSol.t;
      bestInliers.set(evalMask);
    }
  }

  for (let tr = 0; tr < trials && bestCount < count * 0.9; tr++) {
    sample.length = 0;
    while (sample.length < 6) {
      const idx = nextInt(count);
      if (!sample.includes(idx)) sample.push(idx);
    }
    const sol = solveDltSubset(sample);
    if (!sol) continue;
    const inl = evalCandidate(sol.R, sol.t);
    if (inl > bestCount) {
      bestCount = inl;
      bestR = sol.R;
      bestT = sol.t;
      bestInliers.set(evalMask);
    }
  }

  if (!bestR || !bestT || bestCount < 6) return null;

  // Polish on inliers via one more DLT pass.
  const inlIdx: number[] = [];
  for (let i = 0; i < count; i++) {
    if (bestInliers[i]) inlIdx.push(i);
  }
  const polished = solveDltSubset(inlIdx);
  if (polished) {
    const inl = evalCandidate(polished.R, polished.t);
    if (inl >= bestCount) {
      bestCount = inl;
      bestR = polished.R;
      bestT = polished.t;
      bestInliers.set(evalMask);
    }
  }

  return { R: bestR, t: bestT, inliers: bestInliers, inlierCount: bestCount };
}

function orthonormalize3x3(R: Float64Array): void {
  // Newton-Schulz polar iteration: R_{k+1} = 0.5 * (R_k + R_k^{-T})
  const invT = new Float64Array(9);
  for (let iter = 0; iter < 8; iter++) {
    const a00 = R[0], a01 = R[1], a02 = R[2];
    const a10 = R[3], a11 = R[4], a12 = R[5];
    const a20 = R[6], a21 = R[7], a22 = R[8];
    const c00 = a11 * a22 - a12 * a21;
    const c01 = -(a10 * a22 - a12 * a20);
    const c02 = a10 * a21 - a11 * a20;
    const det = a00 * c00 + a01 * c01 + a02 * c02;
    if (Math.abs(det) < 1e-18 || !Number.isFinite(det)) break;
    const inv = 1.0 / det;
    invT[0] = c00 * inv;
    invT[1] = c01 * inv;
    invT[2] = c02 * inv;
    invT[3] = -(a01 * a22 - a02 * a21) * inv;
    invT[4] = (a00 * a22 - a02 * a20) * inv;
    invT[5] = -(a00 * a21 - a01 * a20) * inv;
    invT[6] = (a01 * a12 - a02 * a11) * inv;
    invT[7] = -(a00 * a12 - a02 * a10) * inv;
    invT[8] = (a00 * a11 - a01 * a10) * inv;
    for (let i = 0; i < 9; i++) R[i] = 0.5 * (R[i] + invT[i]);
  }
}

function smallestEigenvectorNxN(src: Float64Array, n: number): Float64Array | null {
  const A = new Float64Array(src);
  const V = new Float64Array(n * n);
  for (let i = 0; i < n; i++) V[i * n + i] = 1.0;

  for (let sweep = 0; sweep < 25; sweep++) {
    let offSq = 0;
    let diagSq = 0;
    for (let p = 0; p < n; p++) {
      diagSq += A[p * n + p] * A[p * n + p];
      for (let q = p + 1; q < n; q++) {
        const apq = A[p * n + q];
        offSq += apq * apq;
      }
    }
    if (offSq <= 1e-24 * (diagSq + offSq) || offSq === 0) break;

    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = A[p * n + q];
        if (Math.abs(apq) <= 1e-24) continue;
        const app = A[p * n + p];
        const aqq = A[q * n + q];
        const theta = (aqq - app) / (2.0 * apq);
        const t =
          theta === 0
            ? 1.0
            : (theta > 0 ? 1.0 : -1.0) / (Math.abs(theta) + Math.sqrt(theta * theta + 1.0));
        const c = 1.0 / Math.sqrt(t * t + 1.0);
        const s = t * c;

        A[p * n + p] = app - t * apq;
        A[q * n + q] = aqq + t * apq;
        A[p * n + q] = 0;
        A[q * n + p] = 0;
        for (let r = 0; r < n; r++) {
          if (r === p || r === q) continue;
          const arp = A[r * n + p];
          const arq = A[r * n + q];
          const nrp = c * arp - s * arq;
          const nrq = s * arp + c * arq;
          A[r * n + p] = nrp;
          A[p * n + r] = nrp;
          A[r * n + q] = nrq;
          A[q * n + r] = nrq;
        }
        for (let r = 0; r < n; r++) {
          const vrp = V[r * n + p];
          const vrq = V[r * n + q];
          V[r * n + p] = c * vrp - s * vrq;
          V[r * n + q] = s * vrp + c * vrq;
        }
      }
    }
  }

  let minCol = 0;
  let minVal = A[0];
  for (let i = 1; i < n; i++) {
    const d = A[i * n + i];
    if (d < minVal) {
      minVal = d;
      minCol = i;
    }
  }
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = V[i * n + minCol];
  return out;
}
