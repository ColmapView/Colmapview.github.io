import {
  freeParamIndices,
  hasBogusCameraParams,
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
  type PointObsCSR,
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
  /** Optional prebuilt CSR structure; entries mutated to `pointOf[kp] !== p` are skipped. */
  readonly existingCsr?: PointObsCSR;
  /** Optional full-baseline per-point observation cap (preserves endpoints and sparse images). */
  readonly maxObsPerPoint?: number;
}

const DENSE_SCHUR_MAX_SIZE = 900;
const DENSE_SCHUR_MAX_OUTER_BLOCKS = 2_000_000;

/**
 * Estimate total lower-triangular 6x6 outer-product blocks `sum_{p: k>=2} k(k+1)/2`
 * accumulated in dense Schur complement BA for alive registered observations.
 */
export function estimateSchurOuterBlocks(
  state: KeystoneSceneState,
  includeImages?: Uint8Array,
): number {
  const counts = new Uint32Array(state.pointCount);
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0 || !state.alive[pt]) continue;
    const img = state.imageOf[kp];
    if (!state.registered[img]) continue;
    if (includeImages && !includeImages[img]) continue;
    counts[pt] += 1;
  }
  let total = 0;
  for (let p = 0; p < state.pointCount; p++) {
    const k = counts[p];
    if (k >= 2) total += (k * (k + 1)) * 0.5;
  }
  return total;
}

interface BaProblemIndex {
  readonly activePts: number[];
  readonly numPts: number;
  readonly numObs: number;
  readonly numPoseY: number;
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
  readonly camFreeCols: number[][];
  readonly camParamIdx: Int32Array;
  readonly obsPtr: Int32Array;
}

function buildBaProblemIndex(
  state: KeystoneSceneState,
  gauge: GaugeConstraint,
  options: BundleAdjustOptions,
): BaProblemIndex {
  const { obsKp: allObsKp, ptPtr: allPtPtr } = options.existingCsr ?? buildPointObsCSR(state);
  const checkPointOf = options.existingCsr !== undefined;

  const maxObs =
    options.maxObsPerPoint !== undefined && options.maxObsPerPoint >= 4
      ? Math.floor(options.maxObsPerPoint)
      : 0;
  let rawImgObs: Uint32Array | null = null;
  if (maxObs > 0) {
    rawImgObs = new Uint32Array(state.numImages);
    for (let p = 0; p < state.pointCount; p++) {
      if (!state.alive[p]) continue;
      const start = allPtPtr[p];
      const end = allPtPtr[p + 1];
      for (let k = start; k < end; k++) {
        const kp = allObsKp[k];
        if (checkPointOf && state.pointOf[kp] !== p) continue;
        const img = state.imageOf[kp];
        if (!state.registered[img]) continue;
        if (options.includeImages && !options.includeImages[img]) continue;
        rawImgObs[img] += 1;
      }
    }
  }

  const activePts: number[] = [];
  const obsListKp: number[] = [];
  const obsListPt: number[] = [];
  const activePtPtrList: number[] = [0];
  const ptKps: number[] = [];
  let strideKeep = new Uint8Array(0);

  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    const start = allPtPtr[p];
    const end = allPtPtr[p + 1];
    ptKps.length = 0;
    let isSorted = true;
    let prevImg = -1;
    for (let k = start; k < end; k++) {
      const kp = allObsKp[k];
      if (checkPointOf && state.pointOf[kp] !== p) continue;
      const img = state.imageOf[kp];
      if (!state.registered[img]) continue;
      if (options.includeImages && !options.includeImages[img]) continue;
      if (img < prevImg) isSorted = false;
      prevImg = img;
      ptKps.push(kp);
    }
    if (ptKps.length < 2) continue;
    if (!isSorted) {
      ptKps.sort((a, b) => state.imageOf[a] - state.imageOf[b]);
    }
    const apIdx = activePts.length;
    activePts.push(p);
    if (maxObs > 0 && rawImgObs && ptKps.length > maxObs) {
      const len = ptKps.length;
      if (strideKeep.length < len) {
        strideKeep = new Uint8Array(len);
      } else {
        strideKeep.fill(0, 0, len);
      }
      strideKeep[0] = 1;
      strideKeep[len - 1] = 1;
      for (let j = 1; j < maxObs - 1; j++) {
        strideKeep[Math.round((j * (len - 1)) / (maxObs - 1))] = 1;
      }
      for (let k = 0; k < len; k++) {
        const kp = ptKps[k];
        if (strideKeep[k] || rawImgObs[state.imageOf[kp]] < 24) {
          obsListKp.push(kp);
          obsListPt.push(apIdx);
        }
      }
    } else {
      for (let k = 0; k < ptKps.length; k++) {
        obsListKp.push(ptKps[k]);
        obsListPt.push(apIdx);
      }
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

  const numPoseY = numY;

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

  const obsPtr = new Int32Array(numObs + 1);
  for (let o = 0; o < numObs; o++) {
    obsPtr[o + 1] = obsPtr[o] + imgPoseLen[obsImg[o]] + camFreeCols[obsCam[o]].length;
  }

  return {
    activePts,
    numPts,
    numObs,
    numPoseY,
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
    numPoseY,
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
  let schurOuterBlocks = 0;
  for (let p = 0; p < numPts; p++) {
    const span = activePtPtr[p + 1] - activePtPtr[p];
    schurOuterBlocks += (span * (span + 1)) * 0.5;
  }
  const useDense = numY <= DENSE_SCHUR_MAX_SIZE && schurOuterBlocks <= DENSE_SCHUR_MAX_OUTER_BLOCKS;
  const obsW = useDense ? new Float64Array(totalObsEntries * 3) : new Float64Array(0); // J_y^T * J_x per obs (dense mode only)
  const baseU = useDense ? new Float64Array(numY * numY) : new Float64Array(0);

  // Per-image pose & per-camera intrinsic block-Jacobi preconditioner storage (PCG mode only).
  const poseBlockOff = useDense ? new Int32Array(0) : new Int32Array(state.numImages);
  const poseBlockValid = useDense ? new Uint8Array(0) : new Uint8Array(state.numImages);
  let totalPoseBlockCells = 0;
  const camBlockStart = useDense ? new Int32Array(0) : new Int32Array(state.numCameras).fill(-1);
  const camBlockOff = useDense ? new Int32Array(0) : new Int32Array(state.numCameras);
  const camBlockValid = useDense ? new Uint8Array(0) : new Uint8Array(state.numCameras);
  let totalCamBlockCells = 0;
  if (!useDense) {
    for (let i = 0; i < state.numImages; i++) {
      poseBlockOff[i] = totalPoseBlockCells;
      const k = imgPoseLen[i];
      totalPoseBlockCells += k * k;
    }
    for (let c = 0; c < state.numCameras; c++) {
      camBlockOff[c] = totalCamBlockCells;
      const cols = camFreeCols[c];
      if (cols.length > 0) {
        camBlockStart[c] = camParamIdx[c * CAMERA_PARAM_STRIDE + cols[0]];
        totalCamBlockCells += cols.length * cols.length;
      }
    }
  }
  const basePoseBlock = useDense ? new Float64Array(0) : new Float64Array(totalPoseBlockCells);
  const poseBlockL = useDense ? new Float64Array(0) : new Float64Array(totalPoseBlockCells);
  const poseBlockInvD = useDense ? new Float64Array(0) : new Float64Array(state.numImages * 6);
  const baseCamBlock = useDense ? new Float64Array(0) : new Float64Array(totalCamBlockCells);
  const camBlockL = useDense ? new Float64Array(0) : new Float64Array(totalCamBlockCells);
  const camBlockInvD = useDense ? new Float64Array(0) : new Float64Array(state.numCameras * CAMERA_PARAM_STRIDE);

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

  const computeMeanReprojError = (
    R: Float64Array,
    T: Float64Array,
    P: Float64Array,
    X: Float64Array,
  ): number => {
    let errSum = 0.0;
    let validCount = 0;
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
      const xc = R[ro] * px + R[ro + 1] * py + R[ro + 2] * pz + T[to];
      const yc = R[ro + 3] * px + R[ro + 4] * py + R[ro + 5] * pz + T[to + 1];
      const zc = R[ro + 6] * px + R[ro + 7] * py + R[ro + 8] * pz + T[to + 2];
      if (!(zc > DEPTH_EPSILON)) continue;
      if (!projectCamPoint(P, cam, kind, xc, yc, zc, projUV, 0)) continue;
      const rx = projUV[0] - state.xy[kp * 2];
      const ry = projUV[1] - state.xy[kp * 2 + 1];
      errSum += Math.hypot(rx, ry);
      validCount += 1;
    }
    return validCount > 0 ? errSum / validCount : 0;
  };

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
      if (useDense) {
        baseU.fill(0);
      } else {
        basePoseBlock.fill(0);
        baseCamBlock.fill(0);
      }
    }

    for (let o = 0; o < numObs; o++) {
      // Evaluate trial cost strictly over the active linearized observation set
      // so costDiff = curCost - candCost is apples-to-apples.
      if (!withJacobians && !obsValid[o]) continue;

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
        if (!withJacobians) {
          return { cost: Infinity, meanErr: Infinity };
        }
        obsLen[o] = 0;
        obsRes[o * 2] = 0;
        obsRes[o * 2 + 1] = 0;
        obsJx.fill(0, o * 6, o * 6 + 6);
        continue;
      }

      const ok = withJacobians
        ? projectCamPointWithJacobian(P, cam, kind, xc, yc, zc, projUV, dPoint, dParams)
        : projectCamPoint(P, cam, kind, xc, yc, zc, projUV, 0);
      if (!ok) {
        if (!withJacobians) {
          return { cost: Infinity, meanErr: Infinity };
        }
        obsLen[o] = 0;
        obsRes[o * 2] = 0;
        obsRes[o * 2 + 1] = 0;
        obsJx.fill(0, o * 6, o * 6 + 6);
        continue;
      }

      const rx = projUV[0] - state.xy[kp * 2];
      const ry = projUV[1] - state.xy[kp * 2 + 1];
      const sq = rx * rx + ry * ry;
      const s1 = Math.sqrt(1.0 + sq);
      // Numerically stable sqrt(1 + sq) - 1 (avoids cancellation for sq < 1e-12).
      cost += sq / (s1 + 1.0);
      validCount += 1;

      if (!withJacobians) continue;
      errSum += Math.sqrt(sq);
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
        if (useDense) {
          obsW[wBase + localLen * 3] = j0 * jx00 + j1 * jx10;
          obsW[wBase + localLen * 3 + 1] = j0 * jx01 + j1 * jx11;
          obsW[wBase + localLen * 3 + 2] = j0 * jx02 + j1 * jx12;
        }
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
        if (useDense) {
          obsW[wBase + localLen * 3] = j0 * jx00 + j1 * jx10;
          obsW[wBase + localLen * 3 + 1] = j0 * jx01 + j1 * jx11;
          obsW[wBase + localLen * 3 + 2] = j0 * jx02 + j1 * jx12;
        }
        localLen += 1;
      }
      obsLen[o] = localLen;

      if (useDense && localLen > 0) {
        const pLen = imgPoseLen[img];
        if (pLen === 6) {
          // Hot path: contiguous 6×6 pose-pose lower triangle directly into baseU.
          const pStart = imgPoseStart[img];
          const j00 = obsJy0[csrBase], j10 = obsJy1[csrBase];
          const j01 = obsJy0[csrBase + 1], j11 = obsJy1[csrBase + 1];
          const j02 = obsJy0[csrBase + 2], j12 = obsJy1[csrBase + 2];
          const j03 = obsJy0[csrBase + 3], j13 = obsJy1[csrBase + 3];
          const j04 = obsJy0[csrBase + 4], j14 = obsJy1[csrBase + 4];
          const j05 = obsJy0[csrBase + 5], j15 = obsJy1[csrBase + 5];
          let rOff = pStart * numY + pStart;
          baseU[rOff] += j00 * j00 + j10 * j10;
          rOff += numY;
          baseU[rOff] += j01 * j00 + j11 * j10;
          baseU[rOff + 1] += j01 * j01 + j11 * j11;
          rOff += numY;
          baseU[rOff] += j02 * j00 + j12 * j10;
          baseU[rOff + 1] += j02 * j01 + j12 * j11;
          baseU[rOff + 2] += j02 * j02 + j12 * j12;
          rOff += numY;
          baseU[rOff] += j03 * j00 + j13 * j10;
          baseU[rOff + 1] += j03 * j01 + j13 * j11;
          baseU[rOff + 2] += j03 * j02 + j13 * j12;
          baseU[rOff + 3] += j03 * j03 + j13 * j13;
          rOff += numY;
          baseU[rOff] += j04 * j00 + j14 * j10;
          baseU[rOff + 1] += j04 * j01 + j14 * j11;
          baseU[rOff + 2] += j04 * j02 + j14 * j12;
          baseU[rOff + 3] += j04 * j03 + j14 * j13;
          baseU[rOff + 4] += j04 * j04 + j14 * j14;
          rOff += numY;
          baseU[rOff] += j05 * j00 + j15 * j10;
          baseU[rOff + 1] += j05 * j01 + j15 * j11;
          baseU[rOff + 2] += j05 * j02 + j15 * j12;
          baseU[rOff + 3] += j05 * j03 + j15 * j13;
          baseU[rOff + 4] += j05 * j04 + j15 * j14;
          baseU[rOff + 5] += j05 * j05 + j15 * j15;
          // Camera rows (>= numPoseY) against pose cols and camera cols.
          for (let j = 6; j < localLen; j++) {
            const gjRow = obsIdx[csrBase + j] * numY;
            const c0 = obsJy0[csrBase + j];
            const c1 = obsJy1[csrBase + j];
            baseU[gjRow + pStart] += c0 * j00 + c1 * j10;
            baseU[gjRow + pStart + 1] += c0 * j01 + c1 * j11;
            baseU[gjRow + pStart + 2] += c0 * j02 + c1 * j12;
            baseU[gjRow + pStart + 3] += c0 * j03 + c1 * j13;
            baseU[gjRow + pStart + 4] += c0 * j04 + c1 * j14;
            baseU[gjRow + pStart + 5] += c0 * j05 + c1 * j15;
            for (let i = 6; i <= j; i++) {
              baseU[gjRow + obsIdx[csrBase + i]] += c0 * obsJy0[csrBase + i] + c1 * obsJy1[csrBase + i];
            }
          }
        } else {
          // obsIdx[csrBase .. csrBase + localLen) is strictly increasing by construction,
          // so gj >= gi always holds for j >= i (lower triangle).
          for (let i = 0; i < localLen; i++) {
            const gi = obsIdx[csrBase + i];
            const i0 = obsJy0[csrBase + i];
            const i1 = obsJy1[csrBase + i];
            for (let j = i; j < localLen; j++) {
              const gj = obsIdx[csrBase + j];
              baseU[gj * numY + gi] += i0 * obsJy0[csrBase + j] + i1 * obsJy1[csrBase + j];
            }
          }
        }
      } else if (!useDense && localLen > 0) {
        const k = imgPoseLen[img];
        if (k > 0) {
          const off = poseBlockOff[img];
          for (let i = 0; i < k; i++) {
            const si = csrBase + i;
            const i0 = obsJy0[si];
            const i1 = obsJy1[si];
            for (let j = i; j < k; j++) {
              const sj = csrBase + j;
              basePoseBlock[off + j * k + i] += i0 * obsJy0[sj] + i1 * obsJy1[sj];
            }
          }
        }
        const cLen = freeCols.length;
        if (cLen > 0) {
          const cOff = camBlockOff[cam];
          const cBase = csrBase + k;
          for (let i = 0; i < cLen; i++) {
            const si = cBase + i;
            const i0 = obsJy0[si];
            const i1 = obsJy1[si];
            for (let j = i; j < cLen; j++) {
              const sj = cBase + j;
              baseCamBlock[cOff + j * cLen + i] += i0 * obsJy0[sj] + i1 * obsJy1[sj];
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
  let ptBlkStart = useDense ? new Int32Array(32) : new Int32Array(0);
  let ptBlkLen = useDense ? new Int32Array(32) : new Int32Array(0);
  let ptBlkWOff = useDense ? new Int32Array(32) : new Int32Array(0);
  let curPtStamp = 0;

  // PCG buffers when numY > DENSE_SCHUR_MAX_SIZE
  const pcgR = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgZ = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgP = useDense ? new Float64Array(0) : new Float64Array(numY);
  const pcgAp = useDense ? new Float64Array(0) : new Float64Array(numY);
  const schurDiag = useDense ? new Float64Array(0) : new Float64Array(numY);
  let applyJv0 = useDense ? new Float64Array(0) : new Float64Array(32);
  let applyJv1 = useDense ? new Float64Array(0) : new Float64Array(32);
  const sjPoseW = useDense ? new Float64Array(0) : new Float64Array(6 * 3);
  const sjPoseT = useDense ? new Float64Array(0) : new Float64Array(6 * 3);
  const sjCamStamp = useDense ? new Int32Array(0) : new Int32Array(state.numCameras);
  const sjCamList = useDense ? new Int32Array(0) : new Int32Array(state.numCameras);
  const sjCamW = useDense ? new Float64Array(0) : new Float64Array(state.numCameras * CAMERA_PARAM_STRIDE * 3);
  const sjCamT = useDense ? new Float64Array(0) : new Float64Array(CAMERA_PARAM_STRIDE * 3);
  let sjCurStamp = 0;

  // Fused single-scatter Schur complement matvec: S * vec = (U - W V^-1 W^T + D_y) * vec.
  const applySchur = (vec: Float64Array, out: Float64Array): void => {
    out.fill(0);
    for (let p = 0; p < numPts; p++) {
      const start = activePtPtr[p];
      const end = activePtPtr[p + 1];
      const span = end - start;
      if (span > applyJv0.length) {
        let cap = applyJv0.length;
        while (cap < span) cap *= 2;
        applyJv0 = new Float64Array(cap);
        applyJv1 = new Float64Array(cap);
      }
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let o = start; o < end; o++) {
        const len = obsLen[o];
        const k = o - start;
        if (len === 0) {
          applyJv0[k] = 0;
          applyJv1[k] = 0;
          continue;
        }
        const csrBase = obsPtr[o];
        let jv0 = 0;
        let jv1 = 0;
        if (len === 6) {
          const v0 = vec[obsIdx[csrBase]];
          const v1 = vec[obsIdx[csrBase + 1]];
          const v2 = vec[obsIdx[csrBase + 2]];
          const v3 = vec[obsIdx[csrBase + 3]];
          const v4 = vec[obsIdx[csrBase + 4]];
          const v5 = vec[obsIdx[csrBase + 5]];
          jv0 =
            obsJy0[csrBase] * v0 +
            obsJy0[csrBase + 1] * v1 +
            obsJy0[csrBase + 2] * v2 +
            obsJy0[csrBase + 3] * v3 +
            obsJy0[csrBase + 4] * v4 +
            obsJy0[csrBase + 5] * v5;
          jv1 =
            obsJy1[csrBase] * v0 +
            obsJy1[csrBase + 1] * v1 +
            obsJy1[csrBase + 2] * v2 +
            obsJy1[csrBase + 3] * v3 +
            obsJy1[csrBase + 4] * v4 +
            obsJy1[csrBase + 5] * v5;
        } else {
          for (let i = 0; i < len; i++) {
            const slot = csrBase + i;
            const vi = vec[obsIdx[slot]];
            jv0 += obsJy0[slot] * vi;
            jv1 += obsJy1[slot] * vi;
          }
        }
        applyJv0[k] = jv0;
        applyJv1[k] = jv1;
        const jxBase = o * 6;
        b0 += obsJx[jxBase] * jv0 + obsJx[jxBase + 3] * jv1;
        b1 += obsJx[jxBase + 1] * jv0 + obsJx[jxBase + 4] * jv1;
        b2 += obsJx[jxBase + 2] * jv0 + obsJx[jxBase + 5] * jv1;
      }
      const vo = p * 9;
      const t0 = Vinv[vo] * b0 + Vinv[vo + 1] * b1 + Vinv[vo + 2] * b2;
      const t1 = Vinv[vo + 3] * b0 + Vinv[vo + 4] * b1 + Vinv[vo + 5] * b2;
      const t2 = Vinv[vo + 6] * b0 + Vinv[vo + 7] * b1 + Vinv[vo + 8] * b2;
      for (let o = start; o < end; o++) {
        const len = obsLen[o];
        if (len === 0) continue;
        const k = o - start;
        const jxBase = o * 6;
        const r0 = applyJv0[k] - (obsJx[jxBase] * t0 + obsJx[jxBase + 1] * t1 + obsJx[jxBase + 2] * t2);
        const r1 = applyJv1[k] - (obsJx[jxBase + 3] * t0 + obsJx[jxBase + 4] * t1 + obsJx[jxBase + 5] * t2);
        const csrBase = obsPtr[o];
        if (len === 6) {
          out[obsIdx[csrBase]] += obsJy0[csrBase] * r0 + obsJy1[csrBase] * r1;
          out[obsIdx[csrBase + 1]] += obsJy0[csrBase + 1] * r0 + obsJy1[csrBase + 1] * r1;
          out[obsIdx[csrBase + 2]] += obsJy0[csrBase + 2] * r0 + obsJy1[csrBase + 2] * r1;
          out[obsIdx[csrBase + 3]] += obsJy0[csrBase + 3] * r0 + obsJy1[csrBase + 3] * r1;
          out[obsIdx[csrBase + 4]] += obsJy0[csrBase + 4] * r0 + obsJy1[csrBase + 4] * r1;
          out[obsIdx[csrBase + 5]] += obsJy0[csrBase + 5] * r0 + obsJy1[csrBase + 5] * r1;
        } else {
          for (let i = 0; i < len; i++) {
            const slot = csrBase + i;
            out[obsIdx[slot]] += obsJy0[slot] * r0 + obsJy1[slot] * r1;
          }
        }
      }
    }
    for (let i = 0; i < numY; i++) out[i] += dampY[i] * vec[i];
  };

  const camCount = numY - numPoseY;
  const camYStamp = useDense && camCount > 0 ? new Int32Array(camCount) : new Int32Array(0);
  const camYLocal = useDense && camCount > 0 ? new Int32Array(camCount) : new Int32Array(0);
  let camYIdx = useDense && camCount > 0 ? new Int32Array(Math.min(camCount, 16)) : new Int32Array(0);
  let camW = useDense && camCount > 0 ? new Float64Array(Math.min(camCount, 16) * 3) : new Float64Array(0);
  let curCamStamp = 0;

  const ensurePtCap = (needed: number): void => {
    if (needed > ptYIdx.length) {
      let nextLen = ptYIdx.length;
      while (nextLen < needed) nextLen *= 2;
      const nextIdx = new Int32Array(nextLen);
      nextIdx.set(ptYIdx);
      ptYIdx = nextIdx;
    }
    if (needed * 3 > ptW.length) {
      let nextCap = ptW.length;
      while (nextCap < needed * 3) nextCap *= 2;
      const nextW = new Float64Array(nextCap);
      nextW.set(ptW);
      ptW = nextW;
      wVinv = new Float64Array(nextCap);
    }
  };

  const ensureCamCap = (needed: number): void => {
    if (needed > camYIdx.length) {
      let nextLen = camYIdx.length;
      while (nextLen < needed) nextLen *= 2;
      const nextIdx = new Int32Array(nextLen);
      nextIdx.set(camYIdx);
      camYIdx = nextIdx;
    }
    if (needed * 3 > camW.length) {
      let nextCap = camW.length;
      while (nextCap < needed * 3) nextCap *= 2;
      const nextW = new Float64Array(nextCap);
      nextW.set(camW);
      camW = nextW;
    }
  };

  const solveDenseSchur = (): boolean => {
    // Copy precomputed lower-triangular U and add damping diagonal.
    schur.set(baseU);
    for (let i = 0; i < numY; i++) schur[i * numY + i] += dampY[i];

    // Subtract W_p * V_p^-1 * W_p^T per point (row-contiguous lower triangle).
    // Pose indices (< numPoseY) are strictly ascending per point; only shared camera
    // columns (>= numPoseY) require stamped merging and sorting.
    for (let p = 0; p < numPts; p++) {
      const start = activePtPtr[p];
      const end = activePtPtr[p + 1];
      let wCount = 0;
      let prevPoseGi = -1;
      let sortedPoses = true;
      let cCount = 0;
      curCamStamp += 1;
      if (curCamStamp === 0x7fffffff) {
        camYStamp.fill(0);
        curCamStamp = 1;
      }

      // Pre-size scratch buffers once per point so the inner observation loop has zero capacity checks.
      let maxPointW = 0;
      const obsSpan = end - start;
      for (let o = start; o < end; o++) maxPointW += obsLen[o];
      if (maxPointW === 0) continue;
      ensurePtCap(maxPointW);
      if (obsSpan > ptBlkStart.length) {
        let nextLen = ptBlkStart.length;
        while (nextLen < obsSpan) nextLen *= 2;
        ptBlkStart = new Int32Array(nextLen);
        ptBlkLen = new Int32Array(nextLen);
        ptBlkWOff = new Int32Array(nextLen);
      }
      if (camCount > 0) ensureCamCap(Math.min(camCount, maxPointW));
      let blkCount = 0;
      for (let o = start; o < end; o++) {
        const len = obsLen[o];
        if (len === 0) continue;
        const csrBase = obsPtr[o];
        const wBase = csrBase * 3;
        const img = obsImg[o];
        const pLen = imgPoseLen[img];
        if (pLen > 0) {
          const pStart = imgPoseStart[img];
          if (pStart <= prevPoseGi) {
            sortedPoses = false;
            break;
          }
          prevPoseGi = pStart + pLen - 1;
          ptBlkStart[blkCount] = pStart;
          ptBlkLen[blkCount] = pLen;
          ptBlkWOff[blkCount] = wCount * 3;
          blkCount += 1;
          for (let i = 0; i < pLen; i++) {
            const l3 = (wCount + i) * 3;
            const wi = wBase + i * 3;
            ptW[l3] = obsW[wi];
            ptW[l3 + 1] = obsW[wi + 1];
            ptW[l3 + 2] = obsW[wi + 2];
          }
          wCount += pLen;
        }
        for (let i = pLen; i < len; i++) {
          const gi = obsIdx[csrBase + i];
          const wi = wBase + i * 3;
          const ci = gi - numPoseY;
          let local: number;
          if (camYStamp[ci] === curCamStamp) {
            local = camYLocal[ci];
          } else {
            local = cCount++;
            camYStamp[ci] = curCamStamp;
            camYLocal[ci] = local;
            camYIdx[local] = gi;
            const l3 = local * 3;
            camW[l3] = 0;
            camW[l3 + 1] = 0;
            camW[l3 + 2] = 0;
          }
          const l3 = local * 3;
          camW[l3] += obsW[wi];
          camW[l3 + 1] += obsW[wi + 1];
          camW[l3 + 2] += obsW[wi + 2];
        }
      }

      const poseWCount = wCount;
      if (sortedPoses) {
        if (cCount > 0) {
          // Insertion-sort tiny shared camera column list ascending.
          for (let i = 1; i < cCount; i++) {
            const key = camYIdx[i];
            const k0 = camW[i * 3];
            const k1 = camW[i * 3 + 1];
            const k2 = camW[i * 3 + 2];
            let j = i - 1;
            while (j >= 0 && camYIdx[j] > key) {
              camYIdx[j + 1] = camYIdx[j];
              camW[(j + 1) * 3] = camW[j * 3];
              camW[(j + 1) * 3 + 1] = camW[j * 3 + 1];
              camW[(j + 1) * 3 + 2] = camW[j * 3 + 2];
              j -= 1;
            }
            camYIdx[j + 1] = key;
            camW[(j + 1) * 3] = k0;
            camW[(j + 1) * 3 + 1] = k1;
            camW[(j + 1) * 3 + 2] = k2;
          }
          ensurePtCap(wCount + cCount);
          for (let i = 0; i < cCount; i++) {
            const dst = wCount++;
            ptYIdx[dst] = camYIdx[i];
            ptW[dst * 3] = camW[i * 3];
            ptW[dst * 3 + 1] = camW[i * 3 + 1];
            ptW[dst * 3 + 2] = camW[i * 3 + 2];
          }
        }
      } else {
        // Fallback stamped merge if a point ever contains duplicate/unsorted pose entries.
        curPtStamp += 1;
        if (curPtStamp === 0x7fffffff) {
          ptYStamp.fill(0);
          curPtStamp = 1;
        }
        wCount = 0;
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
              ensurePtCap(wCount);
              ptYIdx[local] = gi;
              ptW[local * 3] = 0;
              ptW[local * 3 + 1] = 0;
              ptW[local * 3 + 2] = 0;
            }
            ptW[local * 3] += obsW[wBase + i * 3];
            ptW[local * 3 + 1] += obsW[wBase + i * 3 + 1];
            ptW[local * 3 + 2] += obsW[wBase + i * 3 + 2];
          }
        }
      }

      if (wCount === 0) continue;
      const vo = p * 9;
      const v00 = Vinv[vo];
      const v01 = Vinv[vo + 1];
      const v02 = Vinv[vo + 2];
      const v10 = Vinv[vo + 3];
      const v11 = Vinv[vo + 4];
      const v12 = Vinv[vo + 5];
      const v20 = Vinv[vo + 6];
      const v21 = Vinv[vo + 7];
      const v22 = Vinv[vo + 8];
      for (let i = 0; i < wCount; i++) {
        const i3 = i * 3;
        const wi0 = ptW[i3];
        const wi1 = ptW[i3 + 1];
        const wi2 = ptW[i3 + 2];
        wVinv[i3] = wi0 * v00 + wi1 * v10 + wi2 * v20;
        wVinv[i3 + 1] = wi0 * v01 + wi1 * v11 + wi2 * v21;
        wVinv[i3 + 2] = wi0 * v02 + wi1 * v12 + wi2 * v22;
      }
      if (sortedPoses) {
        // Block-6 contiguous pose Schur subtraction (zero ptYIdx indirection in hot loop).
        for (let a = 0; a < blkCount; a++) {
          const colA = ptBlkStart[a];
          const lenA = ptBlkLen[a];
          const offA = ptBlkWOff[a];
          for (let b = 0; b < a; b++) {
            const colB = ptBlkStart[b];
            const lenB = ptBlkLen[b];
            const offB = ptBlkWOff[b];
            if (lenB === 6) {
              const w00 = ptW[offB], w01 = ptW[offB + 1], w02 = ptW[offB + 2];
              const w10 = ptW[offB + 3], w11 = ptW[offB + 4], w12 = ptW[offB + 5];
              const w20 = ptW[offB + 6], w21 = ptW[offB + 7], w22 = ptW[offB + 8];
              const w30 = ptW[offB + 9], w31 = ptW[offB + 10], w32 = ptW[offB + 11];
              const w40 = ptW[offB + 12], w41 = ptW[offB + 13], w42 = ptW[offB + 14];
              const w50 = ptW[offB + 15], w51 = ptW[offB + 16], w52 = ptW[offB + 17];
              let rowOff = colA * numY + colB;
              for (let r = 0; r < lenA; r++) {
                const r3 = offA + r * 3;
                const t0 = wVinv[r3];
                const t1 = wVinv[r3 + 1];
                const t2 = wVinv[r3 + 2];
                schur[rowOff] -= t0 * w00 + t1 * w01 + t2 * w02;
                schur[rowOff + 1] -= t0 * w10 + t1 * w11 + t2 * w12;
                schur[rowOff + 2] -= t0 * w20 + t1 * w21 + t2 * w22;
                schur[rowOff + 3] -= t0 * w30 + t1 * w31 + t2 * w32;
                schur[rowOff + 4] -= t0 * w40 + t1 * w41 + t2 * w42;
                schur[rowOff + 5] -= t0 * w50 + t1 * w51 + t2 * w52;
                rowOff += numY;
              }
            } else {
              let rowOff = colA * numY + colB;
              for (let r = 0; r < lenA; r++) {
                const r3 = offA + r * 3;
                const t0 = wVinv[r3];
                const t1 = wVinv[r3 + 1];
                const t2 = wVinv[r3 + 2];
                for (let c = 0; c < lenB; c++) {
                  const c3 = offB + c * 3;
                  schur[rowOff + c] -= t0 * ptW[c3] + t1 * ptW[c3 + 1] + t2 * ptW[c3 + 2];
                }
                rowOff += numY;
              }
            }
          }
          // Diagonal block b === a (lower triangle).
          let rowOff = colA * numY + colA;
          for (let r = 0; r < lenA; r++) {
            const r3 = offA + r * 3;
            const t0 = wVinv[r3];
            const t1 = wVinv[r3 + 1];
            const t2 = wVinv[r3 + 2];
            for (let c = 0; c <= r; c++) {
              const c3 = offA + c * 3;
              schur[rowOff + c] -= t0 * ptW[c3] + t1 * ptW[c3 + 1] + t2 * ptW[c3 + 2];
            }
            rowOff += numY;
          }
        }
        // Shared camera rows (>= numPoseY) against contiguous pose blocks and earlier camera cols.
        for (let ci = 0; ci < cCount; ci++) {
          const i = poseWCount + ci;
          const i3 = i * 3;
          const rowGi = ptYIdx[i] * numY;
          const t0 = wVinv[i3];
          const t1 = wVinv[i3 + 1];
          const t2 = wVinv[i3 + 2];
          for (let b = 0; b < blkCount; b++) {
            const colB = ptBlkStart[b];
            const lenB = ptBlkLen[b];
            const offB = ptBlkWOff[b];
            const dst = rowGi + colB;
            if (lenB === 6) {
              schur[dst] -= t0 * ptW[offB] + t1 * ptW[offB + 1] + t2 * ptW[offB + 2];
              schur[dst + 1] -= t0 * ptW[offB + 3] + t1 * ptW[offB + 4] + t2 * ptW[offB + 5];
              schur[dst + 2] -= t0 * ptW[offB + 6] + t1 * ptW[offB + 7] + t2 * ptW[offB + 8];
              schur[dst + 3] -= t0 * ptW[offB + 9] + t1 * ptW[offB + 10] + t2 * ptW[offB + 11];
              schur[dst + 4] -= t0 * ptW[offB + 12] + t1 * ptW[offB + 13] + t2 * ptW[offB + 14];
              schur[dst + 5] -= t0 * ptW[offB + 15] + t1 * ptW[offB + 16] + t2 * ptW[offB + 17];
            } else {
              for (let c = 0; c < lenB; c++) {
                const c3 = offB + c * 3;
                schur[dst + c] -= t0 * ptW[c3] + t1 * ptW[c3 + 1] + t2 * ptW[c3 + 2];
              }
            }
          }
          for (let cj = 0; cj <= ci; cj++) {
            const j = poseWCount + cj;
            const j3 = j * 3;
            schur[rowGi + ptYIdx[j]] -= t0 * ptW[j3] + t1 * ptW[j3 + 1] + t2 * ptW[j3 + 2];
          }
        }
      } else {
        for (let i = 0; i < wCount; i++) {
          const i3 = i * 3;
          const gi = ptYIdx[i];
          const rowGi = gi * numY;
          const t0 = wVinv[i3];
          const t1 = wVinv[i3 + 1];
          const t2 = wVinv[i3 + 2];
          for (let j = i; j < wCount; j++) {
            const j3 = j * 3;
            const gj = ptYIdx[j];
            const sub = t0 * ptW[j3] + t1 * ptW[j3 + 1] + t2 * ptW[j3 + 2];
            if (gi >= gj) {
              schur[rowGi + gj] -= sub;
            } else {
              schur[gj * numY + gi] -= sub;
            }
          }
        }
      }
    }
    return solveCholesky(schur, rhsY, deltaY, numY, cholInvDiag);
  };

  const factorBlockInPlace = (
    blockL: Float64Array,
    off: number,
    invD: Float64Array,
    dOff: number,
    k: number,
    start: number,
  ): boolean => {
    for (let r = 0; r < k; r++) {
      blockL[off + r * k + r] += dampY[start + r];
    }
    for (let i = 0; i < k; i++) {
      for (let j = 0; j <= i; j++) {
        let sum = blockL[off + i * k + j];
        for (let m = 0; m < j; m++) {
          sum -= blockL[off + i * k + m] * blockL[off + j * k + m];
        }
        if (i === j) {
          if (!(sum > 1e-18) || !Number.isFinite(sum)) {
            return false;
          }
          const d = Math.sqrt(sum);
          blockL[off + i * k + i] = d;
          invD[dOff + i] = 1.0 / d;
        } else {
          blockL[off + i * k + j] = sum * invD[dOff + j];
        }
      }
    }
    return true;
  };

  const buildPoseBlockJacobi = (): void => {
    // True Schur-Jacobi preconditioner: S_ii = U_ii + D_y,i - sum_p W_ip V_p^-1 W_ip^T.
    poseBlockL.set(basePoseBlock);
    if (baseCamBlock.length > 0) {
      camBlockL.set(baseCamBlock);
    }

    for (let p = 0; p < numPts; p++) {
      const start = activePtPtr[p];
      const end = activePtPtr[p + 1];
      const vo = p * 9;
      const v00 = Vinv[vo];
      const v01 = Vinv[vo + 1];
      const v02 = Vinv[vo + 2];
      const v11 = Vinv[vo + 4];
      const v12 = Vinv[vo + 5];
      const v22 = Vinv[vo + 8];

      sjCurStamp += 1;
      if (sjCurStamp === 0x7fffffff) {
        sjCamStamp.fill(0);
        sjCurStamp = 1;
      }
      let touchedCams = 0;

      for (let o = start; o < end; o++) {
        if (!obsValid[o]) continue;
        const len = obsLen[o];
        if (len === 0) continue;
        const csrBase = obsPtr[o];
        const jxBase = o * 6;
        const jx00 = obsJx[jxBase];
        const jx01 = obsJx[jxBase + 1];
        const jx02 = obsJx[jxBase + 2];
        const jx10 = obsJx[jxBase + 3];
        const jx11 = obsJx[jxBase + 4];
        const jx12 = obsJx[jxBase + 5];

        const img = obsImg[o];
        const k = imgPoseLen[img];
        if (k > 0) {
          for (let i = 0; i < k; i++) {
            const slot = csrBase + i;
            const j0 = obsJy0[slot];
            const j1 = obsJy1[slot];
            const w0 = j0 * jx00 + j1 * jx10;
            const w1 = j0 * jx01 + j1 * jx11;
            const w2 = j0 * jx02 + j1 * jx12;
            const i3 = i * 3;
            sjPoseW[i3] = w0;
            sjPoseW[i3 + 1] = w1;
            sjPoseW[i3 + 2] = w2;
            sjPoseT[i3] = w0 * v00 + w1 * v01 + w2 * v02;
            sjPoseT[i3 + 1] = w0 * v01 + w1 * v11 + w2 * v12;
            sjPoseT[i3 + 2] = w0 * v02 + w1 * v12 + w2 * v22;
          }
          const off = poseBlockOff[img];
          for (let j = 0; j < k; j++) {
            const j3 = j * 3;
            const t0 = sjPoseT[j3];
            const t1 = sjPoseT[j3 + 1];
            const t2 = sjPoseT[j3 + 2];
            const rowOff = off + j * k;
            for (let i = 0; i <= j; i++) {
              const i3 = i * 3;
              poseBlockL[rowOff + i] -= t0 * sjPoseW[i3] + t1 * sjPoseW[i3 + 1] + t2 * sjPoseW[i3 + 2];
            }
          }
        }

        if (baseCamBlock.length > 0) {
          const cam = obsCam[o];
          const cLen = camFreeCols[cam].length;
          if (cLen > 0) {
            const cwBase = cam * CAMERA_PARAM_STRIDE * 3;
            if (sjCamStamp[cam] !== sjCurStamp) {
              sjCamStamp[cam] = sjCurStamp;
              sjCamList[touchedCams++] = cam;
              sjCamW.fill(0, cwBase, cwBase + cLen * 3);
            }
            const cBase = csrBase + k;
            for (let i = 0; i < cLen; i++) {
              const slot = cBase + i;
              const j0 = obsJy0[slot];
              const j1 = obsJy1[slot];
              const dst = cwBase + i * 3;
              sjCamW[dst] += j0 * jx00 + j1 * jx10;
              sjCamW[dst + 1] += j0 * jx01 + j1 * jx11;
              sjCamW[dst + 2] += j0 * jx02 + j1 * jx12;
            }
          }
        }
      }

      if (touchedCams > 0) {
        for (let t = 0; t < touchedCams; t++) {
          const cam = sjCamList[t];
          const cLen = camFreeCols[cam].length;
          const cwBase = cam * CAMERA_PARAM_STRIDE * 3;
          for (let i = 0; i < cLen; i++) {
            const i3 = i * 3;
            const w0 = sjCamW[cwBase + i3];
            const w1 = sjCamW[cwBase + i3 + 1];
            const w2 = sjCamW[cwBase + i3 + 2];
            sjCamT[i3] = w0 * v00 + w1 * v01 + w2 * v02;
            sjCamT[i3 + 1] = w0 * v01 + w1 * v11 + w2 * v12;
            sjCamT[i3 + 2] = w0 * v02 + w1 * v12 + w2 * v22;
          }
          const cOff = camBlockOff[cam];
          for (let j = 0; j < cLen; j++) {
            const j3 = j * 3;
            const t0 = sjCamT[j3];
            const t1 = sjCamT[j3 + 1];
            const t2 = sjCamT[j3 + 2];
            const rowOff = cOff + j * cLen;
            for (let i = 0; i <= j; i++) {
              const i3 = i * 3;
              camBlockL[rowOff + i] -=
                t0 * sjCamW[cwBase + i3] +
                t1 * sjCamW[cwBase + i3 + 1] +
                t2 * sjCamW[cwBase + i3 + 2];
            }
          }
        }
      }
    }

    // Record true Schur diagonal fallback before in-place Cholesky overwrites blocks.
    for (let img = 0; img < state.numImages; img++) {
      const k = imgPoseLen[img];
      if (k === 0) continue;
      const start = imgPoseStart[img];
      const off = poseBlockOff[img];
      for (let i = 0; i < k; i++) {
        const d = poseBlockL[off + i * k + i] + dampY[start + i];
        schurDiag[start + i] = d > 1e-12 && Number.isFinite(d) ? 1.0 / d : schurDiag[start + i];
      }
      poseBlockValid[img] = factorBlockInPlace(
        poseBlockL,
        off,
        poseBlockInvD,
        img * 6,
        k,
        start,
      )
        ? 1
        : 0;
    }
    if (baseCamBlock.length > 0) {
      for (let c = 0; c < state.numCameras; c++) {
        const cLen = camFreeCols[c].length;
        if (cLen === 0) continue;
        const start = camBlockStart[c];
        const cOff = camBlockOff[c];
        for (let i = 0; i < cLen; i++) {
          const d = camBlockL[cOff + i * cLen + i] + dampY[start + i];
          schurDiag[start + i] = d > 1e-12 && Number.isFinite(d) ? 1.0 / d : schurDiag[start + i];
        }
        camBlockValid[c] = factorBlockInPlace(
          camBlockL,
          cOff,
          camBlockInvD,
          c * CAMERA_PARAM_STRIDE,
          cLen,
          start,
        )
          ? 1
          : 0;
      }
    }
  };

  const solveBlockCholesky = (
    blockL: Float64Array,
    off: number,
    invD: Float64Array,
    dOff: number,
    k: number,
    start: number,
    r: Float64Array,
    z: Float64Array,
  ): void => {
    for (let i = 0; i < k; i++) {
      let sum = r[start + i];
      for (let j = 0; j < i; j++) {
        sum -= blockL[off + i * k + j] * z[start + j];
      }
      z[start + i] = sum * invD[dOff + i];
    }
    for (let i = k - 1; i >= 0; i--) {
      const val = z[start + i] * invD[dOff + i];
      z[start + i] = val;
      for (let j = 0; j < i; j++) {
        z[start + j] -= blockL[off + i * k + j] * val;
      }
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
      solveBlockCholesky(poseBlockL, poseBlockOff[img], poseBlockInvD, img * 6, k, start, r, z);
    }
    if (baseCamBlock.length > 0) {
      for (let c = 0; c < state.numCameras; c++) {
        const cLen = camFreeCols[c].length;
        if (cLen === 0) continue;
        const start = camBlockStart[c];
        if (!camBlockValid[c]) {
          for (let i = 0; i < cLen; i++) z[start + i] = r[start + i] * schurDiag[start + i];
          continue;
        }
        solveBlockCholesky(
          camBlockL,
          camBlockOff[c],
          camBlockInvD,
          c * CAMERA_PARAM_STRIDE,
          cLen,
          start,
          r,
          z,
        );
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
    if (!Number.isFinite(rz) || !(rz > 0)) return false;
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
      if (!Number.isFinite(alpha)) return false;
      let q = 0;
      let rNorm = 0;
      for (let i = 0; i < numY; i++) {
        deltaY[i] += alpha * pcgP[i];
        pcgR[i] -= alpha * pcgAp[i];
        q -= deltaY[i] * (rhsY[i] + pcgR[i]);
        rNorm += pcgR[i] * pcgR[i];
      }
      if (!Number.isFinite(rNorm)) return false;
      if (rNorm <= rTolSq || (iter >= 2 && q !== 0 && (iter * (q - qPrev)) / q < 0.1)) break;
      qPrev = q;
      applyPreconditioner(pcgR, pcgZ);
      let rzNew = 0;
      for (let i = 0; i < numY; i++) rzNew += pcgR[i] * pcgZ[i];
      if (!Number.isFinite(rzNew) || !(rzNew >= 0)) return false;
      const beta = rzNew / Math.max(rz, 1e-30);
      if (!Number.isFinite(beta) || beta < 0) return false;
      for (let i = 0; i < numY; i++) pcgP[i] = pcgZ[i] + beta * pcgP[i];
      rz = rzNew;
    }
    if (!solveOk) return false;
    for (let i = 0; i < numY; i++) {
      if (!Number.isFinite(deltaY[i])) return false;
    }
    return true;
  };

  const intrinsicsChanged =
    options.refineFocalLength || options.refinePrincipalPoint || options.refineExtraParams;
  const initialBogusCam = new Uint8Array(state.numCameras);
  if (intrinsicsChanged) {
    for (let c = 0; c < state.numCameras; c++) {
      if (camFreeCols[c].length === 0 || options.constantCamera?.[c]) continue;
      if (
        hasBogusCameraParams(
          curParams,
          c,
          state.cameraModel[c],
          state.cameraWidth[c],
          state.cameraHeight[c],
        )
      ) {
        initialBogusCam[c] = 1;
      }
    }
  }

  let radius = 1e4;
  let decreaseFactor = 2.0;
  let invalidSteps = 0;
  let iterations = 0;
  let acceptedSteps = 0;
  let curEvalHasMeanErr = true;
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
      const xo = obsPt[o] * 3;
      const vg0 = vInvGx[xo];
      const vg1 = vInvGx[xo + 1];
      const vg2 = vInvGx[xo + 2];
      if (useDense) {
        const wBase = csrBase * 3;
        for (let i = 0; i < len; i++) {
          rhsY[obsIdx[csrBase + i]] +=
            obsW[wBase + i * 3] * vg0 +
            obsW[wBase + i * 3 + 1] * vg1 +
            obsW[wBase + i * 3 + 2] * vg2;
        }
      } else {
        const jxBase = o * 6;
        const s0 = obsJx[jxBase] * vg0 + obsJx[jxBase + 1] * vg1 + obsJx[jxBase + 2] * vg2;
        const s1 = obsJx[jxBase + 3] * vg0 + obsJx[jxBase + 4] * vg1 + obsJx[jxBase + 5] * vg2;
        for (let i = 0; i < len; i++) {
          const slot = csrBase + i;
          rhsY[obsIdx[slot]] += obsJy0[slot] * s0 + obsJy1[slot] * s1;
        }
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

    // 4. Verify deltaY is finite and back-substitute deltaX = V^-1 * (-gX - W^T * deltaY).
    let stepFinite = true;
    for (let i = 0; i < numY; i++) {
      if (!Number.isFinite(deltaY[i])) {
        stepFinite = false;
        break;
      }
    }
    if (!stepFinite) {
      invalidSteps += 1;
      radius /= decreaseFactor;
      decreaseFactor *= 2.0;
      if (invalidSteps >= 10 || radius < 1e-32) break;
      continue;
    }
    wtDy.fill(0);
    for (let o = 0; o < numObs; o++) {
      const len = obsLen[o];
      if (len === 0) continue;
      const csrBase = obsPtr[o];
      const xo = obsPt[o] * 3;
      if (useDense) {
        const wBase = csrBase * 3;
        for (let i = 0; i < len; i++) {
          const dyi = deltaY[obsIdx[csrBase + i]];
          wtDy[xo] += obsW[wBase + i * 3] * dyi;
          wtDy[xo + 1] += obsW[wBase + i * 3 + 1] * dyi;
          wtDy[xo + 2] += obsW[wBase + i * 3 + 2] * dyi;
        }
      } else {
        let jv0 = 0;
        let jv1 = 0;
        for (let i = 0; i < len; i++) {
          const slot = csrBase + i;
          const dyi = deltaY[obsIdx[slot]];
          jv0 += obsJy0[slot] * dyi;
          jv1 += obsJy1[slot] * dyi;
        }
        const jxBase = o * 6;
        wtDy[xo] += obsJx[jxBase] * jv0 + obsJx[jxBase + 3] * jv1;
        wtDy[xo + 1] += obsJx[jxBase + 1] * jv0 + obsJx[jxBase + 4] * jv1;
        wtDy[xo + 2] += obsJx[jxBase + 2] * jv0 + obsJx[jxBase + 5] * jv1;
      }
    }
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
    // Iterate over ALL valid observations (including fixed-pose/anchor obs where len === 0)
    // so pure 3D point BA and gauge-fixed observations contribute accurately.
    let rJd = 0;
    let jdSq = 0;
    for (let o = 0; o < numObs; o++) {
      if (!obsValid[o]) continue;
      const len = obsLen[o];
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

    let hasBogusCand = false;
    if (intrinsicsChanged) {
      for (let c = 0; c < state.numCameras; c++) {
        if (camFreeCols[c].length === 0 || options.constantCamera?.[c] || initialBogusCam[c]) {
          continue;
        }
        if (
          hasBogusCameraParams(
            candParams,
            c,
            state.cameraModel[c],
            state.cameraWidth[c],
            state.cameraHeight[c],
          )
        ) {
          hasBogusCand = true;
          break;
        }
      }
    }
    if (hasBogusCand) {
      radius /= decreaseFactor;
      decreaseFactor *= 2.0;
      if (radius < 1e-32) break;
      continue;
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
      acceptedSteps += 1;
      curR.set(candR);
      curT.set(candT);
      curParams.set(candParams);
      curXyz.set(candXyz);

      const funcConverged =
        Math.abs(costDiff) <= options.functionTolerance * Math.max(1e-12, curEval.cost);
      if (funcConverged || iterations >= options.maxIterations) {
        curEval = candEval;
        curEvalHasMeanErr = false;
        if (funcConverged) converged = true;
        break;
      }

      curEval = evaluate(curR, curT, curParams, curXyz, true);
      curEvalHasMeanErr = true;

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

  // Write optimized state back only when at least one LM step was accepted.
  if (acceptedSteps > 0) {
    state.rotation.set(curR);
    state.translation.set(curT);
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
  }

  const finalMeanErr = curEvalHasMeanErr
    ? curEval.meanErr
    : computeMeanReprojError(curR, curT, curParams, curXyz);

  return {
    iterations,
    initialCost,
    finalCost: curEval.cost,
    numObservations: numObs,
    meanReprojErrorPx: finalMeanErr,
    converged,
  };
}
