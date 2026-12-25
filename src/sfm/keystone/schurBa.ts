import {
  freeParamIndices,
  projectCamPoint,
  projectCamPointWithJacobian,
} from './cameraModels';
import {
  invertSym3x3,
  lmDampDiagonal,
  so3LeftMultiply,
  solveCholesky,
} from './linearAlgebra';
import { buildPointObsCSR } from './tracks';
import {
  CAMERA_PARAM_STRIDE,
  DEPTH_EPSILON,
  type BundleAdjustStats,
  type GaugeConstraint,
  type KeystoneSceneState,
} from './types';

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

const DENSE_SCHUR_MAX_SIZE = 900;

interface BaProblemIndex {
  readonly activePts: number[];
  readonly numPts: number;
  readonly numObs: number;
  readonly numY: number;
  readonly obsKp: Int32Array;
  readonly obsPt: Int32Array;
  readonly obsImg: Int32Array;
  readonly obsCam: Int32Array;
  readonly activePtPtr: Int32Array;
  readonly usedImg: Uint8Array;
  readonly poseParamIdx: Int32Array;
  readonly imgPoseStart: Int32Array;
  readonly imgPoseLen: Int32Array;
  readonly yToImg: Int32Array;
  readonly camFreeCols: number[][];
  readonly camParamIdx: Int32Array;
  readonly obsPtr: Int32Array;
}

function buildBaProblemIndex(
  state: KeystoneSceneState,
  gauge: GaugeConstraint,
  options: BundleAdjustOptions,
): BaProblemIndex {
  const { obsKp: allObsKp, ptPtr: allPtPtr } = buildPointObsCSR(state);

  const activePts: number[] = [];
  const obsListKp: number[] = [];
  const obsListPt: number[] = [];
  const activePtPtrList: number[] = [0];

  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    const start = allPtPtr[p];
    const end = allPtPtr[p + 1];
    let kept = 0;
    for (let k = start; k < end; k++) {
      const img = state.imageOf[allObsKp[k]];
      if (!state.registered[img]) continue;
      if (options.includeImages && !options.includeImages[img]) continue;
      kept += 1;
    }
    if (kept < 2) continue;
    const apIdx = activePts.length;
    activePts.push(p);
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

  // Assign compact indices for free pose parameters (6 per image minus 7-DoF gauge).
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
  const imgPoseStart = new Int32Array(state.numImages).fill(-1);
  const imgPoseLen = new Int32Array(state.numImages);
  for (let i = 0; i < state.numImages; i++) {
    let len = 0;
    for (let d = 0; d < 6; d++) {
      if (!poseFixed[i * 6 + d]) {
        if (len === 0) imgPoseStart[i] = numY;
        poseParamIdx[i * 6 + d] = numY++;
        len += 1;
      }
    }
    imgPoseLen[i] = len;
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

  const yToImg = new Int32Array(numY).fill(-1);
  for (let i = 0; i < state.numImages; i++) {
    const start = imgPoseStart[i];
    const len = imgPoseLen[i];
    for (let k = 0; k < len; k++) yToImg[start + k] = i;
  }

  const obsPtr = new Int32Array(numObs + 1);
  for (let o = 0; o < numObs; o++) {
    obsPtr[o + 1] = obsPtr[o] + imgPoseLen[obsImg[o]] + camFreeCols[obsCam[o]].length;
  }

  return {
    activePts,
    numPts,
    numObs,
    numY,
    obsKp,
    obsPt,
    obsImg,
    obsCam,
    activePtPtr,
    usedImg,
    poseParamIdx,
    imgPoseStart,
    imgPoseLen,
    yToImg,
    camFreeCols,
    camParamIdx,
    obsPtr,
  };
}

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
  const prob = buildBaProblemIndex(state, gauge, options);
  const {
    activePts,
    numPts,
    numObs,
    numY,
    obsKp,
    obsPt,
    obsImg,
    obsCam,
    activePtPtr,
    usedImg,
    poseParamIdx,
    imgPoseStart,
    imgPoseLen,
    yToImg,
    camFreeCols,
    camParamIdx,
    obsPtr,
  } = prob;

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

  // Per-observation compact CSR Jacobian & residual storage.
  const totalObsEntries = obsPtr[numObs];
  const obsLen = new Int32Array(numObs);
  const obsValid = new Uint8Array(numObs);
  const obsIdx = new Int32Array(totalObsEntries);
  const obsRes = new Float64Array(numObs * 2); // weighted residuals
  const obsJy0 = new Float64Array(totalObsEntries); // weighted du/d(y_local)
  const obsJy1 = new Float64Array(totalObsEntries); // weighted dv/d(y_local)
  const obsJx = new Float64Array(numObs * 6); // weighted d(u,v)/d(X)
  const obsW = new Float64Array(totalObsEntries * 3); // J_y^T * J_x per obs

  const useDense = numY <= DENSE_SCHUR_MAX_SIZE;
  const baseU = useDense ? new Float64Array(numY * numY) : new Float64Array(0);

  const gY = new Float64Array(numY);
  const gX = new Float64Array(numPts * 3);
  const diagY = new Float64Array(numY);
  const diagX = new Float64Array(numPts * 3);
  const V = new Float64Array(numPts * 9);
  const Vinv = new Float64Array(numPts * 9);

  // Scratch for per-observation projection & Jacobians.
  const projUV = new Float64Array(2);
  const dPoint = new Float64Array(6);
  const dParams = new Float64Array(2 * CAMERA_PARAM_STRIDE);
  const dPose = new Float64Array(12); // 2×6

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
      obsValid.fill(0);
      if (useDense) baseU.fill(0);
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
        if (!withJacobians && obsValid[o]) {
          return { cost: Infinity, meanErr: Infinity };
        }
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
        if (!withJacobians && obsValid[o]) {
          return { cost: Infinity, meanErr: Infinity };
        }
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
      obsValid[o] = 1;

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
      const csrBase = obsPtr[o];
      const wBase = csrBase * 3;

      for (let d = 0; d < 6; d++) {
        const gIdx = poseParamIdx[img * 6 + d];
        if (gIdx < 0) continue;
        const j0 = dPose[d] * w;
        const j1 = dPose[6 + d] * w;
        const slot = csrBase + localLen;
        obsIdx[slot] = gIdx;
        obsJy0[slot] = j0;
        obsJy1[slot] = j1;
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
        const j1 = dParams[CAMERA_PARAM_STRIDE + col] * w;
        const slot = csrBase + localLen;
        obsIdx[slot] = gIdx;
        obsJy0[slot] = j0;
        obsJy1[slot] = j1;
        gY[gIdx] += j0 * wrx + j1 * wry;
        diagY[gIdx] += j0 * j0 + j1 * j1;
        obsW[wBase + localLen * 3] = j0 * jx00 + j1 * jx10;
        obsW[wBase + localLen * 3 + 1] = j0 * jx01 + j1 * jx11;
        obsW[wBase + localLen * 3 + 2] = j0 * jx02 + j1 * jx12;
        localLen += 1;
      }
      obsLen[o] = localLen;

      if (useDense && localLen > 0) {
        for (let i = 0; i < localLen; i++) {
          const gi = obsIdx[csrBase + i];
          const i0 = obsJy0[csrBase + i];
          const i1 = obsJy1[csrBase + i];
          for (let j = i; j < localLen; j++) {
            const gj = obsIdx[csrBase + j];
            const val = i0 * obsJy0[csrBase + j] + i1 * obsJy1[csrBase + j];
            if (gi >= gj) {
              baseU[gi * numY + gj] += val;
            } else {
              baseU[gj * numY + gi] += val;
            }
          }
        }
      }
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

  const schur = useDense ? new Float64Array(numY * numY) : new Float64Array(0);
  const cholInvDiag = useDense ? new Float64Array(numY) : new Float64Array(0);
  let wVinv = useDense ? new Float64Array(18 * 3 * 4) : new Float64Array(0);
  const ptYStamp = useDense ? new Int32Array(numY) : new Int32Array(0);
  const ptYLocal = useDense ? new Int32Array(numY) : new Int32Array(0);
  let ptYIdx = useDense ? new Int32Array(Math.min(numY, 128)) : new Int32Array(0);
  let ptW = useDense ? new Float64Array(18 * 3 * 4) : new Float64Array(0);
  let curPtStamp = 0;

  // PCG buffers & per-image pose block-Jacobi preconditioner when numY > DENSE_SCHUR_MAX_SIZE
  const pcgR = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgZ = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgP = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgAp = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgTempPt = useDense ? new Float64Array(0) : new Float64Array(numPts * 3);
  const pcgTempV = useDense ? new Float64Array(0) : new Float64Array(numPts * 3);
  const schurDiag = useDense ? new Float64Array(0) : new Float64Array(numY);

  // Per-image pose block-Jacobi storage (<= 6x6 lower triangle + inverse diag per image).
  const poseBlockOff = new Int32Array(state.numImages);
  const poseBlockValid = new Uint8Array(state.numImages);
  let totalPoseBlockCells = 0;
  if (!useDense) {
    for (let i = 0; i < state.numImages; i++) {
      poseBlockOff[i] = totalPoseBlockCells;
      const k = imgPoseLen[i];
      totalPoseBlockCells += k * k;
    }
  }
  const poseBlockL = useDense ? new Float64Array(0) : new Float64Array(totalPoseBlockCells);
  const poseBlockInvD = useDense ? new Float64Array(0) : new Float64Array(state.numImages * 6);

  const applySchur = (vec: Float64Array, out: Float64Array): void => {
    out.fill(0);
    pcgTempPt.fill(0);
    for (let o = 0; o < numObs; o++) {
      const len = obsLen[o];
      if (len === 0) continue;
      const csrBase = obsPtr[o];
      const wBase = csrBase * 3;
      const ap = obsPt[o] * 3;

      let jv0 = 0;
      let jv1 = 0;
      for (let i = 0; i < len; i++) {
        const slot = csrBase + i;
        const vi = vec[obsIdx[slot]];
        jv0 += obsJy0[slot] * vi;
        jv1 += obsJy1[slot] * vi;
        pcgTempPt[ap] += obsW[wBase + i * 3] * vi;
        pcgTempPt[ap + 1] += obsW[wBase + i * 3 + 1] * vi;
        pcgTempPt[ap + 2] += obsW[wBase + i * 3 + 2] * vi;
      }
      for (let i = 0; i < len; i++) {
        const slot = csrBase + i;
        out[obsIdx[slot]] += obsJy0[slot] * jv0 + obsJy1[slot] * jv1;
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
      const csrBase = obsPtr[o];
      const wBase = csrBase * 3;
      const xo = obsPt[o] * 3;
      const t0 = pcgTempV[xo];
      const t1 = pcgTempV[xo + 1];
      const t2 = pcgTempV[xo + 2];
      for (let i = 0; i < len; i++) {
        out[obsIdx[csrBase + i]] -=
          obsW[wBase + i * 3] * t0 +
          obsW[wBase + i * 3 + 1] * t1 +
          obsW[wBase + i * 3 + 2] * t2;
      }
    }
    for (let i = 0; i < numY; i++) out[i] += dampY[i] * vec[i];
  };

  const solveDenseSchur = (): boolean => {
    // Copy precomputed lower-triangular U and add damping diagonal.
    schur.set(baseU);
    for (let i = 0; i < numY; i++) schur[i * numY + i] += dampY[i];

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
        const csrBase = obsPtr[o];
        const wBase = csrBase * 3;
        for (let i = 0; i < len; i++) {
          const gi = obsIdx[csrBase + i];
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
              const nextCap = ptW.length * 2;
              const nextW = new Float64Array(nextCap);
              nextW.set(ptW);
              ptW = nextW;
              const nextWV = new Float64Array(nextCap);
              wVinv = nextWV;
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
    return solveCholesky(schur, rhsY, deltaY, numY, cholInvDiag);
  };

  const buildPoseBlockJacobi = (): void => {
    poseBlockL.fill(0);
    poseBlockValid.fill(0);
    for (let o = 0; o < numObs; o++) {
      const len = obsLen[o];
      if (len === 0) continue;
      const img = obsImg[o];
      const k = imgPoseLen[img];
      if (k === 0) continue;
      const start = imgPoseStart[img];
      const off = poseBlockOff[img];
      const csrBase = obsPtr[o];
      for (let i = 0; i < len; i++) {
        const gi = obsIdx[csrBase + i];
        if (gi < start || gi >= start + k) break;
        const li = gi - start;
        const i0 = obsJy0[csrBase + i];
        const i1 = obsJy1[csrBase + i];
        for (let j = i; j < len; j++) {
          const gj = obsIdx[csrBase + j];
          if (gj < start || gj >= start + k) break;
          const lj = gj - start;
          const val = i0 * obsJy0[csrBase + j] + i1 * obsJy1[csrBase + j];
          if (li >= lj) {
            poseBlockL[off + li * k + lj] += val;
          } else {
            poseBlockL[off + lj * k + li] += val;
          }
        }
      }
    }
    for (let img = 0; img < state.numImages; img++) {
      const k = imgPoseLen[img];
      if (k === 0) continue;
      const start = imgPoseStart[img];
      const off = poseBlockOff[img];
      for (let r = 0; r < k; r++) {
        poseBlockL[off + r * k + r] += dampY[start + r];
      }
      // Factor lower triangle of k×k block into Cholesky factor L in-place.
      let ok = true;
      for (let i = 0; i < k && ok; i++) {
        for (let j = 0; j <= i; j++) {
          let sum = poseBlockL[off + i * k + j];
          for (let m = 0; m < j; m++) {
            sum -= poseBlockL[off + i * k + m] * poseBlockL[off + j * k + m];
          }
          if (i === j) {
            if (!(sum > 1e-18) || !Number.isFinite(sum)) {
              ok = false;
              break;
            }
            const d = Math.sqrt(sum);
            poseBlockL[off + i * k + i] = d;
            poseBlockInvD[img * 6 + i] = 1.0 / d;
          } else {
            poseBlockL[off + i * k + j] = sum * poseBlockInvD[img * 6 + j];
          }
        }
      }
      poseBlockValid[img] = ok ? 1 : 0;
    }
  };

  const applyPreconditioner = (r: Float64Array, z: Float64Array): void => {
    for (let img = 0; img < state.numImages; img++) {
      const k = imgPoseLen[img];
      if (k === 0) continue;
      const start = imgPoseStart[img];
      if (!poseBlockValid[img]) {
        for (let i = 0; i < k; i++) z[start + i] = r[start + i] * schurDiag[start + i];
        continue;
      }
      const off = poseBlockOff[img];
      const dOff = img * 6;
      // Forward substitution L y = r
      for (let i = 0; i < k; i++) {
        let sum = r[start + i];
        for (let j = 0; j < i; j++) {
          sum -= poseBlockL[off + i * k + j] * z[start + j];
        }
        z[start + i] = sum * poseBlockInvD[dOff + i];
      }
      // Back substitution L^T z = y
      for (let i = k - 1; i >= 0; i--) {
        const val = z[start + i] * poseBlockInvD[dOff + i];
        z[start + i] = val;
        for (let j = 0; j < i; j++) {
          z[start + j] -= poseBlockL[off + i * k + j] * val;
        }
      }
    }
    for (let g = 0; g < numY; g++) {
      if (yToImg[g] < 0) {
        z[g] = r[g] * schurDiag[g];
      }
    }
  };

  const solvePcgSchur = (): boolean => {
    let solveOk = true;
    let r0NormSq = 0;
    for (let i = 0; i < numY; i++) {
      const d = diagY[i] + dampY[i];
      schurDiag[i] = d > 1e-12 ? 1.0 / d : 1.0;
      deltaY[i] = 0;
      const ri = rhsY[i];
      pcgR[i] = ri;
      r0NormSq += ri * ri;
    }
    if (r0NormSq <= 1e-24) {
      return true;
    }
    buildPoseBlockJacobi();
    applyPreconditioner(pcgR, pcgZ);
    pcgP.set(pcgZ);

    const rTolSq = Math.max(1e-20, 1e-16 * r0NormSq);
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
      applyPreconditioner(pcgR, pcgZ);
      let rzNew = 0;
      for (let i = 0; i < numY; i++) rzNew += pcgR[i] * pcgZ[i];
      const beta = rzNew / Math.max(rz, 1e-30);
      for (let i = 0; i < numY; i++) pcgP[i] = pcgZ[i] + beta * pcgP[i];
      rz = rzNew;
    }
    return solveOk;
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
      const csrBase = obsPtr[o];
      const wBase = csrBase * 3;
      const xo = obsPt[o] * 3;
      const vg0 = vInvGx[xo];
      const vg1 = vInvGx[xo + 1];
      const vg2 = vInvGx[xo + 2];
      for (let i = 0; i < len; i++) {
        rhsY[obsIdx[csrBase + i]] +=
          obsW[wBase + i * 3] * vg0 +
          obsW[wBase + i * 3 + 1] * vg1 +
          obsW[wBase + i * 3 + 2] * vg2;
      }
    }

    // 3. Solve Schur complement system S * deltaY = rhsY.
    const solveOk = numY === 0 ? true : useDense ? solveDenseSchur() : solvePcgSchur();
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
      const csrBase = obsPtr[o];
      const wBase = csrBase * 3;
      const xo = obsPt[o] * 3;
      for (let i = 0; i < len; i++) {
        const dyi = deltaY[obsIdx[csrBase + i]];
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
      const csrBase = obsPtr[o];
      const jxBase = o * 6;
      const xo = obsPt[o] * 3;
      const dx0 = deltaX[xo];
      const dx1 = deltaX[xo + 1];
      const dx2 = deltaX[xo + 2];
      let jd0 = obsJx[jxBase] * dx0 + obsJx[jxBase + 1] * dx1 + obsJx[jxBase + 2] * dx2;
      let jd1 = obsJx[jxBase + 3] * dx0 + obsJx[jxBase + 4] * dx1 + obsJx[jxBase + 5] * dx2;
      for (let i = 0; i < len; i++) {
        const slot = csrBase + i;
        const dyi = deltaY[obsIdx[slot]];
        jd0 += obsJy0[slot] * dyi;
        jd1 += obsJy1[slot] * dyi;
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

      const funcConverged =
        Math.abs(costDiff) <= options.functionTolerance * Math.max(1e-12, curEval.cost);
      if (funcConverged || iterations >= options.maxIterations) {
        curEval = candEval;
        if (funcConverged) converged = true;
        break;
      }

      curEval = evaluate(curR, curT, curParams, curXyz, true);

      const twoQm1 = 2.0 * quality - 1.0;
      const factor = Math.max(1.0 / 3.0, 1.0 - twoQm1 * twoQm1 * twoQm1);
      radius = Math.min(radius / factor, 1e16);
      decreaseFactor = 2.0;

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
