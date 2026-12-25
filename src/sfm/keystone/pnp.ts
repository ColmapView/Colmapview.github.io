import {
  freeParamIndices,
  getCameraFxFyCxCy,
  projectCamPoint,
  projectCamPointWithJacobian,
  undistortNormalized,
} from './cameraModels';
import {
  orthonormalize3x3,
  smallestEigenvectorNxN,
  so3LeftMultiply,
  solveCholesky,
} from './linearAlgebra';
import {
  CAMERA_PARAM_STRIDE,
  DEPTH_EPSILON,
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
  const dParams = new Float64Array(2 * CAMERA_PARAM_STRIDE);
  const jRow0 = new Float64Array(nParams);
  const jRow1 = new Float64Array(nParams);

  const H = new Float64Array(nParams * nParams);
  const Hd = new Float64Array(nParams * nParams);
  const g = new Float64Array(nParams);
  const negG = new Float64Array(nParams);
  const step = new Float64Array(nParams);
  const validMask = new Uint8Array(count);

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
      validMask.fill(0);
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
      if (!(zc > DEPTH_EPSILON)) {
        if (!buildNormal && validMask[i]) {
          return { cost: Infinity, meanErr: Infinity, valid: 0 };
        }
        continue;
      }

      const ok = buildNormal
        ? projectCamPointWithJacobian(P, 0, kind, xc, yc, zc, projUV, dPoint, dParams)
        : projectCamPoint(P, 0, kind, xc, yc, zc, projUV, 0);
      if (!ok) {
        if (!buildNormal && validMask[i]) {
          return { cost: Infinity, meanErr: Infinity, valid: 0 };
        }
        continue;
      }

      if (buildNormal) {
        validMask[i] = 1;
      }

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
        jRow1[6 + j] = dParams[CAMERA_PARAM_STRIDE + col] * w;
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
      negG[i] = -g[i];
    }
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
    if (candEval.valid >= 4 && candEval.valid >= curEval.valid && candEval.cost < curEval.cost) {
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
  const invFx = fx > 1e-9 ? 1.0 / fx : 1.0;
  const invFy = fy > 1e-9 ? 1.0 / fy : 1.0;
  const maxSq = maxErrorPx * maxErrorPx;
  const projUV = new Float64Array(2);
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

  // Undistort observations into pinhole normalized coords before WASM P3P or TS DLT.
  const undOut = new Float64Array(2);
  const validIdx: number[] = [];
  const origToValid = new Int32Array(count).fill(-1);
  const normPts = new Float64Array(count * 2);
  for (let i = 0; i < count; i++) {
    const xd = (imagePts[i * 2] - cx) * invFx;
    const yd = (imagePts[i * 2 + 1] - cy) * invFy;
    if (undistortNormalized(params, camIdx, kind, xd, yd, undOut, 0)) {
      const vIdx = validIdx.length;
      origToValid[i] = vIdx;
      validIdx.push(i);
      normPts[vIdx * 2] = undOut[0];
      normPts[vIdx * 2 + 1] = undOut[1];
    }
  }
  const validCount = validIdx.length;
  if (validCount < 6) return null;

  // Fast path: websfm-core WASM P3P MSAC on undistorted pinhole pixels.
  if (_wasmModule?.solve_pnp) {
    const flat3 = new Float32Array(validCount * 3);
    const flat2 = new Float32Array(validCount * 2);
    for (let v = 0; v < validCount; v++) {
      const i = validIdx[v];
      flat3[v * 3] = worldPts[i * 3];
      flat3[v * 3 + 1] = worldPts[i * 3 + 1];
      flat3[v * 3 + 2] = worldPts[i * 3 + 2];
      flat2[v * 2] = fx * normPts[v * 2] + cx;
      flat2[v * 2 + 1] = fy * normPts[v * 2 + 1] + cy;
    }
    const raw = _wasmModule.solve_pnp(flat3, flat2, fx, fy, cx, cy, maxErrorPx, maxIters, seed >>> 0);
    if (raw && raw.length >= 12 + validCount) {
      const R = new Float64Array(9);
      for (let i = 0; i < 9; i++) R[i] = raw[i];
      const t = new Float64Array([raw[9], raw[10], raw[11]]);
      // Re-evaluate final inliers across all observations against raw distorted imagePts.
      const inlierCount = evalCandidate(R, t);
      if (inlierCount >= 6) {
        return { R, t, inliers: evalMask.slice(), inlierCount };
      }
    }
  }

  // Fallback: Pure-TS normalized DLT PnP with RANSAC + orthonormalization.
  const solveDltSubset = (indices: readonly number[]): { R: Float64Array; t: Float64Array } | null => {
    const m = indices.length;
    if (m < 6) return null;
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

    // 12×12 symmetric A^T A solved via cyclic Jacobi eigensolver.
    const AtA = new Float64Array(144);
    const row = new Float64Array(12);
    for (let i = 0; i < m; i++) {
      const idx = indices[i];
      const vIdx = origToValid[idx];
      if (vIdx < 0) continue;
      const X = (worldPts[idx * 3] - mx) * scale;
      const Y = (worldPts[idx * 3 + 1] - my) * scale;
      const Z = (worldPts[idx * 3 + 2] - mz) * scale;
      const u = normPts[vIdx * 2];
      const v = normPts[vIdx * 2 + 1];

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

    const Rraw = new Float64Array([
      pVec[0], pVec[1], pVec[2],
      pVec[4], pVec[5], pVec[6],
      pVec[8], pVec[9], pVec[10],
    ]);
    let sT0 = pVec[3];
    let sT1 = pVec[7];
    let sT2 = pVec[11];
    if (sT2 < 0) {
      for (let i = 0; i < 9; i++) Rraw[i] = -Rraw[i];
      sT0 = -sT0;
      sT1 = -sT1;
      sT2 = -sT2;
    }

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

    // Ensure proper rotation (det > 0): negate BOTH R and t to preserve projection.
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

    const t = new Float64Array([
      tScaled0 / scale - (R[0] * mx + R[1] * my + R[2] * mz),
      tScaled1 / scale - (R[3] * mx + R[4] * my + R[5] * mz),
      tScaled2 / scale - (R[6] * mx + R[7] * my + R[8] * mz),
    ]);
    let posCount = 0;
    for (let i = 0; i < m; i++) {
      const k = indices[i] * 3;
      const zc = R[6] * worldPts[k] + R[7] * worldPts[k + 1] + R[8] * worldPts[k + 2] + t[2];
      if (zc > DEPTH_EPSILON) posCount += 1;
    }
    if (posCount < m * 0.5) return null;
    return { R, t };
  };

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

  const trials = Math.min(maxIters, validCount <= 10 ? 20 : 120);
  const sample: number[] = [];

  const fullSol = solveDltSubset(validIdx);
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
      const idx = validIdx[nextInt(validCount)];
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

  const inlIdx: number[] = [];
  for (let i = 0; i < count; i++) {
    if (bestInliers[i] && origToValid[i] >= 0) inlIdx.push(i);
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
