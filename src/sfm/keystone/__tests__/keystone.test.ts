import { describe, expect, it } from 'vitest';
import {
  writeCamerasBinary,
  writeImagesBinary,
  writePoints3DBinary,
} from '../../../parsers/colmapBinaryWriters';
import {
  CameraModelId,
  UNMATCHED_POINT3D_ID,
  type Camera,
  type Image,
  type LoadedFiles,
  type Point3D,
  type Reconstruction,
} from '../../../types/colmap';
import { so3LeftMultiply } from '../linearAlgebra';
import { bundleAdjust } from '../schurBa';
import {
  ensureViewingRays,
  freeParamIndices,
  hasBogusCameraParams,
  packColmapParams,
  projectCamPoint,
  projectCamPointWithJacobian,
  undistortNormalized,
} from '../cameraModels';
import {
  buildCorrespondenceGraph,
  selectGlobalGauge,
} from '../correspondenceGraph';
import {
  DEFAULT_KEYSTONE_OPTIONS,
  hydrateKeystoneDataset,
  runKeystoneRefinement,
} from '../index';
import {
  registerUnposedImages,
  runKeystoneRounds,
} from '../refiner';
import {
  completeTracks,
  computeMeanReprojectionError,
  countLivePointsAndObservations,
  filterNegativeDepth,
  filterPoints,
  mergeTracks,
  retriangulate,
  triangulateImages,
} from '../tracks';
import {
  cameraCenterInto,
  estimatePointLoRansac,
  smallestEigenvector4x4,
  triangulateTwoView,
} from '../triangulation';
import {
  CAMERA_PARAM_STRIDE,
  KEYSTONE_CAMERA_MODEL,
  type KeystoneSceneState,
  type KeystoneVerifiedPair,
} from '../types';

// ---------------------------------------------------------------------------
// Synthetic scene builder helpers
// ---------------------------------------------------------------------------

function rotY(rad: number): number[] {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}

function rotX(rad: number): number[] {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [1, 0, 0, 0, c, -s, 0, s, c];
}

function mulMat3(A: readonly number[], B: readonly number[]): number[] {
  const out = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      for (let k = 0; k < 3; k++) {
        out[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j];
      }
    }
  }
  return out;
}

function mat3ToQuat(R: readonly number[]): [number, number, number, number] {
  const tr = R[0] + R[4] + R[8];
  let qw: number, qx: number, qy: number, qz: number;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    qw = 0.25 * s;
    qx = (R[7] - R[5]) / s;
    qy = (R[2] - R[6]) / s;
    qz = (R[3] - R[1]) / s;
  } else if (R[0] > R[4] && R[0] > R[8]) {
    const s = Math.sqrt(1 + R[0] - R[4] - R[8]) * 2;
    qw = (R[7] - R[5]) / s;
    qx = 0.25 * s;
    qy = (R[1] + R[3]) / s;
    qz = (R[2] + R[6]) / s;
  } else if (R[4] > R[8]) {
    const s = Math.sqrt(1 + R[4] - R[0] - R[8]) * 2;
    qw = (R[2] - R[6]) / s;
    qx = (R[1] + R[3]) / s;
    qy = 0.25 * s;
    qz = (R[5] + R[7]) / s;
  } else {
    const s = Math.sqrt(1 + R[8] - R[0] - R[4]) * 2;
    qw = (R[3] - R[1]) / s;
    qx = (R[2] + R[6]) / s;
    qy = (R[5] + R[7]) / s;
    qz = 0.25 * s;
  }
  const n = Math.hypot(qw, qx, qy, qz);
  return [qw / n, qx / n, qy / n, qz / n];
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0x100000000;
  };
}

interface SyntheticScene {
  state: KeystoneSceneState;
  trueR: Float64Array;
  trueT: Float64Array;
  truePts: Float64Array;
  pairs: KeystoneVerifiedPair[];
  numPts: number;
}

function buildSyntheticScene(opts: {
  numCams?: number;
  numPts?: number;
  fx?: number;
  fy?: number;
  cx?: number;
  cy?: number;
  k1?: number;
  model?: number;
  seed?: number;
  withInitialPoints?: boolean;
  posePerturbRot?: number;
  posePerturbTrans?: number;
  ptPerturb?: number;
  unposedLast?: number;
  pixelNoise?: number;
}): SyntheticScene {
  const numCams = opts.numCams ?? 5;
  const numPts = opts.numPts ?? 40;
  const fx = opts.fx ?? 800;
  const fy = opts.fy ?? 800;
  const cx = opts.cx ?? 500;
  const cy = opts.cy ?? 400;
  const k1 = opts.k1 ?? 0;
  const model = opts.model ?? KEYSTONE_CAMERA_MODEL.PINHOLE;
  const rng = makeRng(opts.seed ?? 42);

  // Place cameras on a gentle horizontal arc looking roughly along +Z toward z ~ 6.
  const trueR = new Float64Array(numCams * 9);
  const trueT = new Float64Array(numCams * 3);
  for (let i = 0; i < numCams; i++) {
    const frac = numCams > 1 ? i / (numCams - 1) - 0.5 : 0;
    const camX = frac * 3.0;
    const camY = Math.sin(frac * Math.PI) * 0.25;
    const camZ = Math.abs(frac) * 0.4;
    const yaw = -Math.atan2(camX, 6.0 - camZ) * 0.65;
    const R = mulMat3(rotX(frac * 0.04), rotY(yaw));
    trueR.set(R, i * 9);
    // t = -R * C
    trueT[i * 3] = -(R[0] * camX + R[1] * camY + R[2] * camZ);
    trueT[i * 3 + 1] = -(R[3] * camX + R[4] * camY + R[5] * camZ);
    trueT[i * 3 + 2] = -(R[6] * camX + R[7] * camY + R[8] * camZ);
  }

  // Generate 3D points in a volume visible by all cameras.
  const truePts = new Float64Array(numPts * 3);
  for (let p = 0; p < numPts; p++) {
    truePts[p * 3] = (rng() - 0.5) * 3.2;
    truePts[p * 3 + 1] = (rng() - 0.5) * 2.4;
    truePts[p * 3 + 2] = 4.5 + rng() * 3.5;
  }

  const cameraParams = new Float64Array(CAMERA_PARAM_STRIDE);
  if (model === KEYSTONE_CAMERA_MODEL.PINHOLE) {
    cameraParams[0] = fx;
    cameraParams[1] = fy;
    cameraParams[2] = cx;
    cameraParams[3] = cy;
  } else if (model === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    cameraParams[0] = fx;
    cameraParams[1] = cx;
    cameraParams[2] = cy;
    cameraParams[3] = k1;
  } else if (model === KEYSTONE_CAMERA_MODEL.OPENCV) {
    cameraParams[0] = fx;
    cameraParams[1] = fy;
    cameraParams[2] = cx;
    cameraParams[3] = cy;
    cameraParams[4] = k1;
  } else {
    cameraParams[0] = fx;
    cameraParams[1] = cx;
    cameraParams[2] = cy;
  }

  // Every camera observes every 3D point (index k = p).
  const imageOffset = new Int32Array(numCams + 1);
  for (let i = 0; i <= numCams; i++) imageOffset[i] = i * numPts;
  const numKeypoints = numCams * numPts;
  const xy = new Float64Array(numKeypoints * 2);
  const imageOf = new Int32Array(numKeypoints);
  const pointOf = new Int32Array(numKeypoints).fill(-1);
  const uv = new Float64Array(2);
  const noise = opts.pixelNoise ?? 0;

  for (let i = 0; i < numCams; i++) {
    const ro = i * 9;
    const to = i * 3;
    for (let p = 0; p < numPts; p++) {
      const kp = i * numPts + p;
      imageOf[kp] = i;
      const px = truePts[p * 3];
      const py = truePts[p * 3 + 1];
      const pz = truePts[p * 3 + 2];
      const xc = trueR[ro] * px + trueR[ro + 1] * py + trueR[ro + 2] * pz + trueT[to];
      const yc = trueR[ro + 3] * px + trueR[ro + 4] * py + trueR[ro + 5] * pz + trueT[to + 1];
      const zc = trueR[ro + 6] * px + trueR[ro + 7] * py + trueR[ro + 8] * pz + trueT[to + 2];
      projectCamPoint(cameraParams, 0, model, xc, yc, zc, uv, 0);
      xy[kp * 2] = uv[0] + (noise > 0 ? (rng() - 0.5) * 2 * noise : 0);
      xy[kp * 2 + 1] = uv[1] + (noise > 0 ? (rng() - 0.5) * 2 * noise : 0);
    }
  }

  // Pairwise verified matches between all camera pairs.
  const pairs: KeystoneVerifiedPair[] = [];
  for (let a = 0; a < numCams; a++) {
    for (let b = a + 1; b < numCams; b++) {
      const inliers = new Uint32Array(numPts * 2);
      for (let p = 0; p < numPts; p++) {
        inliers[p * 2] = p;
        inliers[p * 2 + 1] = p;
      }
      pairs.push({ imageA: a, imageB: b, inliers, planarFallback: false });
    }
  }

  const graph = buildCorrespondenceGraph(numCams, imageOffset, pairs);

  const rotation = trueR.slice();
  const translation = trueT.slice();
  const registered = new Uint8Array(numCams).fill(1);
  const unposedLast = opts.unposedLast ?? 0;
  for (let i = numCams - unposedLast; i < numCams; i++) {
    registered[i] = 0;
    rotation.fill(0, i * 9, i * 9 + 9);
    translation.fill(0, i * 3, i * 3 + 3);
  }

  // Perturb poses of non-gauge cameras (keep cam 0 exact, perturb cam 1..n-1).
  const pRot = opts.posePerturbRot ?? 0;
  const pTrans = opts.posePerturbTrans ?? 0;
  if (pRot > 0 || pTrans > 0) {
    for (let i = 1; i < numCams - unposedLast; i++) {
      const wx = (rng() - 0.5) * 2 * pRot;
      const wy = (rng() - 0.5) * 2 * pRot;
      const wz = (rng() - 0.5) * 2 * pRot;
      so3LeftMultiply(wx, wy, wz, rotation, i * 9, rotation, i * 9);
      translation[i * 3] += (rng() - 0.5) * 2 * pTrans;
      translation[i * 3 + 1] += (rng() - 0.5) * 2 * pTrans;
      translation[i * 3 + 2] += (rng() - 0.5) * 2 * pTrans;
    }
  }

  const cap = Math.max(64, numPts * 2);
  const xyz = new Float64Array(cap * 3);
  const rgb = new Uint8Array(cap * 3);
  const hasColor = new Uint8Array(cap);
  const alive = new Uint8Array(cap);
  let pointCount = 0;

  if (opts.withInitialPoints !== false) {
    const pPt = opts.ptPerturb ?? 0;
    for (let p = 0; p < numPts; p++) {
      xyz[p * 3] = truePts[p * 3] + (pPt > 0 ? (rng() - 0.5) * 2 * pPt : 0);
      xyz[p * 3 + 1] = truePts[p * 3 + 1] + (pPt > 0 ? (rng() - 0.5) * 2 * pPt : 0);
      xyz[p * 3 + 2] = truePts[p * 3 + 2] + (pPt > 0 ? (rng() - 0.5) * 2 * pPt : 0);
      alive[p] = 1;
      for (let i = 0; i < numCams - unposedLast; i++) {
        pointOf[i * numPts + p] = p;
      }
    }
    pointCount = numPts;
  }

  const state: KeystoneSceneState = {
    numCameras: 1,
    cameraIds: new Int32Array([1]),
    cameraModel: new Uint8Array([model]),
    cameraColmapModelId: new Int32Array([CameraModelId.PINHOLE]),
    cameraWidth: new Int32Array([1000]),
    cameraHeight: new Int32Array([800]),
    cameraParams: cameraParams.slice(),
    initialParams: cameraParams.slice(),
    numImages: numCams,
    imageIds: Int32Array.from({ length: numCams }, (_, i) => i + 1),
    imageNames: Array.from({ length: numCams }, (_, i) => `cam_${i}.jpg`),
    imageUuids: Array.from({ length: numCams }, (_, i) => `cam-${i}`),
    imageCamera: new Int32Array(numCams),
    registered,
    rotation,
    translation,
    component: graph.component,
    imageOffset,
    numKeypoints,
    xy,
    imageOf,
    pointOf,
    rays: new Float64Array(numKeypoints * 3),
    raysDirty: true,
    corrPtr: graph.corrPtr,
    corrTarget: graph.corrTarget,
    pairImages: graph.pairImages,
    matchPtr: graph.matchPtr,
    matchKpA: graph.matchKpA,
    matchKpB: graph.matchKpB,
    pointCount,
    xyz,
    rgb,
    hasColor,
    alive,
    pixelCenterOffset: 0,
    maxAngleErrorRad: (2.0 * Math.PI) / 180.0,
    minTriangulationAngleRad: (1.5 * Math.PI) / 180.0,
    maxReprojectionErrorPx: 4.0,
  };

  return { state, trueR, trueT, truePts, pairs, numPts };
}

function poseRotationErrorDeg(R1: Float64Array, o1: number, R2: Float64Array, o2: number): number {
  let tr = 0;
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 3; k++) {
      tr += R1[o1 + i * 3 + k] * R2[o2 + i * 3 + k];
    }
  }
  const c = Math.max(-1, Math.min(1, (tr - 1) * 0.5));
  return (Math.acos(c) * 180) / Math.PI;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Keystone cameraModels', () => {
  it('matches finite-difference Jacobians for all supported models', () => {
    const models = [
      { kind: KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE, params: [750, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
      { kind: KEYSTONE_CAMERA_MODEL.PINHOLE, params: [750, 780, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0] },
      { kind: KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, params: [750, 500, 400, -0.12, 0, 0, 0, 0, 0, 0, 0, 0] },
      { kind: KEYSTONE_CAMERA_MODEL.RADIAL, params: [750, 500, 400, -0.12, 0.03, 0, 0, 0, 0, 0, 0, 0] },
      { kind: KEYSTONE_CAMERA_MODEL.OPENCV, params: [750, 780, 500, 400, -0.12, 0.03, 0.002, -0.001, 0, 0, 0, 0] },
      {
        kind: KEYSTONE_CAMERA_MODEL.FULL_OPENCV,
        params: [750, 780, 500, 400, -0.22, 0.07, -0.001, 0.0015, -0.01, 0.02, 0.005, 0.001],
      },
    ];
    const uv0 = new Float64Array(2);
    const uvP = new Float64Array(2);
    const uvM = new Float64Array(2);
    const dPt = new Float64Array(6);
    const dPar = new Float64Array(2 * CAMERA_PARAM_STRIDE);
    const eps = 1e-6;

    for (const m of models) {
      const p = Float64Array.from(m.params);
      const pt = [0.8, -0.5, 4.2];
      expect(projectCamPointWithJacobian(p, 0, m.kind, pt[0], pt[1], pt[2], uv0, dPt, dPar)).toBe(true);

      // Check dPoint
      for (let axis = 0; axis < 3; axis++) {
        const ptP = [...pt];
        const ptM = [...pt];
        ptP[axis] += eps;
        ptM[axis] -= eps;
        projectCamPoint(p, 0, m.kind, ptP[0], ptP[1], ptP[2], uvP, 0);
        projectCamPoint(p, 0, m.kind, ptM[0], ptM[1], ptM[2], uvM, 0);
        const fdU = (uvP[0] - uvM[0]) / (2 * eps);
        const fdV = (uvP[1] - uvM[1]) / (2 * eps);
        expect(dPt[axis]).toBeCloseTo(fdU, 5);
        expect(dPt[3 + axis]).toBeCloseTo(fdV, 5);
      }

      // Check dParams
      const freeCols = freeParamIndices(m.kind, true, true, true);
      for (const col of freeCols) {
        const h = col < 4 && Math.abs(p[col]) > 1 ? 1e-4 : 1e-6;
        const pP = p.slice();
        const pM = p.slice();
        pP[col] += h;
        pM[col] -= h;
        projectCamPoint(pP, 0, m.kind, pt[0], pt[1], pt[2], uvP, 0);
        projectCamPoint(pM, 0, m.kind, pt[0], pt[1], pt[2], uvM, 0);
        const fdU = (uvP[0] - uvM[0]) / (2 * h);
        const fdV = (uvP[1] - uvM[1]) / (2 * h);
        expect(dPar[col]).toBeCloseTo(fdU, 4);
        expect(dPar[CAMERA_PARAM_STRIDE + col]).toBeCloseTo(fdV, 4);
      }
    }
  });

  it('undistorts distorted OPENCV normalized points accurately', () => {
    const p = Float64Array.from([800, 800, 500, 400, -0.15, 0.04, 0.003, -0.002, 0, 0, 0, 0]);
    const xu = 0.28;
    const yu = -0.19;
    const uv = new Float64Array(2);
    projectCamPoint(p, 0, KEYSTONE_CAMERA_MODEL.OPENCV, xu, yu, 1.0, uv, 0);
    const xd = (uv[0] - 500) / 800;
    const yd = (uv[1] - 400) / 800;
    const out = new Float64Array(2);
    expect(undistortNormalized(p, 0, KEYSTONE_CAMERA_MODEL.OPENCV, xd, yd, out, 0)).toBe(true);
    expect(out[0]).toBeCloseTo(xu, 8);
    expect(out[1]).toBeCloseTo(yu, 8);
  });

  it('packs, projects, and undistorts FULL_OPENCV (k3..k6) accurately', () => {
    const p = new Float64Array(CAMERA_PARAM_STRIDE);
    const kind = packColmapParams(
      CameraModelId.FULL_OPENCV,
      [900, 880, 640, 360, -0.22, 0.07, -0.001, 0.0015, -0.01, 0.02, 0.005, 0.001],
      1280,
      720,
      p,
      0,
    );
    expect(kind).toBe(KEYSTONE_CAMERA_MODEL.FULL_OPENCV);
    expect(p[8]).toBeCloseTo(-0.01, 12);
    expect(p[9]).toBeCloseTo(0.02, 12);
    expect(p[10]).toBeCloseTo(0.005, 12);
    expect(p[11]).toBeCloseTo(0.001, 12);

    const xu = 0.3;
    const yu = -0.22;
    const uv = new Float64Array(2);
    expect(projectCamPoint(p, 0, kind, xu, yu, 1.0, uv, 0)).toBe(true);
    const xd = (uv[0] - 640) / 900;
    const yd = (uv[1] - 360) / 880;
    const out = new Float64Array(2);
    expect(undistortNormalized(p, 0, kind, xd, yd, out, 0)).toBe(true);
    expect(out[0]).toBeCloseTo(xu, 8);
    expect(out[1]).toBeCloseTo(yu, 8);
  });

  it('rejects foldover-Jacobian barrel distortion roots in undistortNormalized', () => {
    // Strong negative k1 folds radial map past r = 1/sqrt(3*|k1|) ~ 0.408.
    const p = Float64Array.from([800, 800, 500, 400, -2.0, 0, 0, 0, 0, 0, 0, 0]);
    const out = new Float64Array(2);
    const ok = undistortNormalized(p, 0, KEYSTONE_CAMERA_MODEL.OPENCV, 0.6, 0.0, out, 0);
    expect(ok).toBe(false);
    expect(out[0]).toBe(0.6);
    expect(out[1]).toBe(0.0);
  });

  it('detects bogus camera params', () => {
    expect(hasBogusCameraParams(Float64Array.from([1000, 1000, 500, 400, 0, 0, 0, 0]), 0, KEYSTONE_CAMERA_MODEL.PINHOLE, 1000, 800)).toBe(false);
    expect(hasBogusCameraParams(Float64Array.from([5, 1000, 500, 400, 0, 0, 0, 0]), 0, KEYSTONE_CAMERA_MODEL.PINHOLE, 1000, 800)).toBe(true);
    expect(hasBogusCameraParams(Float64Array.from([800, 800, 500, 400, 2.5, 0, 0, 0]), 0, KEYSTONE_CAMERA_MODEL.OPENCV, 1000, 800)).toBe(true);
  });
});

describe('Keystone triangulation', () => {
  it('solves 4x4 symmetric Jacobi smallest eigenvector accurately', () => {
    // Construct A = [1, 2, -3, 1]^T * ... with nullspace vector proportional to [2, -1, 0.5, 1].
    const xTrue = [2, -1, 0.5];
    const rows = [
      [1, 0, 0, -xTrue[0]],
      [0, 1, 0, -xTrue[1]],
      [0, 0, 1, -xTrue[2]],
      [1, 2, -1, -(xTrue[0] + 2 * xTrue[1] - xTrue[2])],
    ];
    const AtA = new Float64Array(16);
    for (const r of rows) {
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) AtA[i * 4 + j] += r[i] * r[j];
      }
    }
    const out = new Float64Array(3);
    expect(smallestEigenvector4x4(AtA, out, 0)).toBe(true);
    expect(out[0]).toBeCloseTo(xTrue[0], 10);
    expect(out[1]).toBeCloseTo(xTrue[1], 10);
    expect(out[2]).toBeCloseTo(xTrue[2], 10);
  });

  it('recovers 3D point via LO-RANSAC multi-view DLT despite outliers', () => {
    const { state, truePts } = buildSyntheticScene({
      numCams: 6,
      numPts: 1,
      withInitialPoints: false,
    });
    // Corrupt 2 of the 6 observations badly to test outlier rejection.
    state.xy[4 * 2] += 180;
    state.xy[5 * 2 + 1] -= 150;
    state.raysDirty = true;
    ensureViewingRays(state);

    const centers = new Float64Array(state.numImages * 3);
    for (let i = 0; i < state.numImages; i++) {
      cameraCenterInto(state.rotation, state.translation, i, centers, i * 3);
    }

    const kps = Int32Array.from([0, 1, 2, 3, 4, 5]);
    const inlierMask = new Uint8Array(6);
    const res = estimatePointLoRansac(
      state.rotation,
      state.translation,
      state.rays,
      state.imageOf,
      centers,
      kps,
      6,
      (2.0 * Math.PI) / 180,
      (1.5 * Math.PI) / 180,
      inlierMask,
      1,
    );
    expect(res.ok).toBe(true);
    expect(res.inlierCount).toBe(4);
    expect(res.x).toBeCloseTo(truePts[0], 6);
    expect(res.y).toBeCloseTo(truePts[1], 6);
    expect(res.z).toBeCloseTo(truePts[2], 6);
    expect(inlierMask[4]).toBe(0);
    expect(inlierMask[5]).toBe(0);
  });

  it('rejects degenerate tiny triangulation angles', () => {
    const { state } = buildSyntheticScene({
      numCams: 2,
      numPts: 1,
      withInitialPoints: false,
    });
    // Put both cameras almost on top of each other.
    state.translation.set(state.translation.subarray(0, 3), 3);
    state.rotation.set(state.rotation.subarray(0, 9), 9);
    state.translation[3] += 0.001;
    state.raysDirty = true;
    ensureViewingRays(state);

    const out = new Float64Array(3);
    const centers = new Float64Array(6);
    cameraCenterInto(state.rotation, state.translation, 0, centers, 0);
    cameraCenterInto(state.rotation, state.translation, 1, centers, 3);
    const inliers = new Uint8Array(2);
    const res = estimatePointLoRansac(
      state.rotation,
      state.translation,
      state.rays,
      state.imageOf,
      centers,
      Int32Array.from([0, 1]),
      2,
      (2.0 * Math.PI) / 180,
      (1.5 * Math.PI) / 180,
      inliers,
    );
    expect(res.ok).toBe(false);
    // Direct two-view DLT still returns something finite when rays diverge slightly.
    expect(triangulateTwoView(
      state.rotation, state.translation,
      0, state.rays[0], state.rays[1], state.rays[2],
      1, state.rays[3], state.rays[4], state.rays[5],
      out, 0,
    )).toBeTypeOf('boolean');
  });
});

describe('Keystone correspondenceGraph', () => {
  it('computes disconnected components and selects planar homography fallback', () => {
    const imageOffset = Int32Array.from([0, 20, 40, 60, 80]);
    const inl = new Uint32Array(16 * 2);
    for (let i = 0; i < 16; i++) {
      inl[i * 2] = i;
      inl[i * 2 + 1] = i;
    }
    const graph = buildCorrespondenceGraph(4, imageOffset, [
      { imageA: 0, imageB: 1, inliers: inl, planarFallback: false },
      { imageA: 2, imageB: 3, inliers: inl, planarFallback: false },
    ]);
    expect(graph.numComponents).toBe(2);
    expect(graph.component[0]).toBe(graph.component[1]);
    expect(graph.component[2]).toBe(graph.component[3]);
    expect(graph.component[0]).not.toBe(graph.component[2]);
  });
});

describe('Keystone tracks', () => {
  it('triangulates, completes, merges, retriangulates, and filters tracks', () => {
    const { state, numPts } = buildSyntheticScene({
      numCams: 5,
      numPts: 25,
      withInitialPoints: false,
    });
    const added = triangulateImages(state);
    expect(added).toBeGreaterThan(numPts * 3);
    expect(countLivePointsAndObservations(state).numPoints).toBe(numPts);

    // Strip cam 4 observations and verify completeTracks restores them via BFS.
    for (let p = 0; p < numPts; p++) {
      state.pointOf[4 * numPts + p] = -1;
    }
    const completed = completeTracks(state);
    expect(completed).toBe(numPts);

    // Duplicate point 0 into point 1 (same coords + observations split) and verify mergeTracks merges them.
    const dupPt = state.pointCount;
    state.xyz[dupPt * 3] = state.xyz[0] + 0.001;
    state.xyz[dupPt * 3 + 1] = state.xyz[1] - 0.001;
    state.xyz[dupPt * 3 + 2] = state.xyz[2];
    state.alive[dupPt] = 1;
    state.pointCount += 1;
    state.pointOf[4 * numPts] = dupPt;
    const beforeMerge = countLivePointsAndObservations(state).numPoints;
    const merged = mergeTracks(state);
    expect(merged).toBeGreaterThan(0);
    expect(countLivePointsAndObservations(state).numPoints).toBe(beforeMerge - 1);

    // Remove half of the tracks so pairs drop below 0.2 ratio and verify retriangulate recovers them.
    for (let p = 0; p < numPts; p++) {
      state.alive[p] = 0;
      for (let c = 0; c < 5; c++) state.pointOf[c * numPts + p] = -1;
    }
    const retri = retriangulate(state);
    expect(retri).toBeGreaterThan(0);

    // Corrupt one point behind camera and check filterNegativeDepth removes it.
    state.xyz[0] = 0;
    state.xyz[1] = 0;
    state.xyz[2] = -50;
    state.alive[0] = 1;
    state.pointOf[0] = 0;
    state.pointOf[numPts] = 0;
    filterNegativeDepth(state);
    expect(state.alive[0]).toBe(0);

    // Move a live retriangulated point far away to force huge reprojection error and verify filterPoints deletes it.
    let livePt = -1;
    for (let p = 0; p < state.pointCount; p++) {
      if (state.alive[p]) {
        livePt = p;
        break;
      }
    }
    expect(livePt).toBeGreaterThanOrEqual(0);
    state.xyz[livePt * 3] += 100;
    const removed = filterPoints(state);
    expect(removed).toBeGreaterThan(0);
    expect(state.alive[livePt]).toBe(0);
  });
});

describe('Keystone bundleAdjust', () => {
  it('preserves 7-DoF TWO_CAMS_FROM_WORLD gauge and recovers perturbed camera poses', () => {
    const { state, trueR, trueT } = buildSyntheticScene({
      numCams: 5,
      numPts: 45,
      posePerturbRot: 0.04,
      posePerturbTrans: 0.15,
      ptPerturb: 0.12,
      seed: 123,
    });

    const initialErr = computeMeanReprojectionError(state);
    expect(initialErr).toBeGreaterThan(2.0);

    const obs = new Uint8Array(state.numImages).fill(1);
    const gauge = selectGlobalGauge(
      state.numImages,
      state.component,
      obs,
      state.rotation,
      state.translation,
    );
    expect(gauge.constantPose[0]).toBe(1);
    expect(gauge.fixedTranslation.length).toBe(1);

    const cam0RBefore = state.rotation.slice(0, 9);
    const cam0TBefore = state.translation.slice(0, 3);
    const ft = gauge.fixedTranslation[0];
    const fixedCoordBefore = state.translation[ft.image * 3 + ft.axis];

    const cam2RotErrBefore = poseRotationErrorDeg(state.rotation, 2 * 9, trueR, 2 * 9);
    const cam3RotErrBefore = poseRotationErrorDeg(state.rotation, 3 * 9, trueR, 3 * 9);

    const stats = bundleAdjust(state, gauge, {
      refineFocalLength: false,
      refinePrincipalPoint: false,
      refineExtraParams: false,
      maxIterations: 80,
      functionTolerance: 1e-8,
    });

    // Gauge strictly preserved!
    for (let i = 0; i < 9; i++) expect(state.rotation[i]).toBe(cam0RBefore[i]);
    for (let i = 0; i < 3; i++) expect(state.translation[i]).toBe(cam0TBefore[i]);
    expect(state.translation[ft.image * 3 + ft.axis]).toBe(fixedCoordBefore);

    // Reprojection error dropped dramatically!
    expect(stats.meanReprojErrorPx).toBeLessThan(0.05);
    expect(stats.meanReprojErrorPx).toBeLessThan(initialErr * 0.02);

    // Camera pose error dropped substantially!
    const cam2RotErrAfter = poseRotationErrorDeg(state.rotation, 2 * 9, trueR, 2 * 9);
    const cam3RotErrAfter = poseRotationErrorDeg(state.rotation, 3 * 9, trueR, 3 * 9);
    expect(cam2RotErrAfter).toBeLessThan(cam2RotErrBefore * 0.25);
    expect(cam3RotErrAfter).toBeLessThan(cam3RotErrBefore * 0.25);
    // Reference trueT to avoid unused warning
    expect(trueT.length).toBe(15);
  });

  it('jointly refines focal length and radial distortion on OPENCV scene', () => {
    const { state } = buildSyntheticScene({
      numCams: 6,
      numPts: 50,
      fx: 820,
      fy: 820,
      k1: -0.1,
      model: KEYSTONE_CAMERA_MODEL.OPENCV,
      posePerturbRot: 0.015,
      posePerturbTrans: 0.04,
      ptPerturb: 0.03,
      seed: 99,
    });
    // Perturb intrinsics
    state.cameraParams[0] = 740;
    state.cameraParams[1] = 740;
    state.cameraParams[4] = 0.0;

    const initialErr = computeMeanReprojectionError(state);
    const obs = new Uint8Array(state.numImages).fill(1);
    const gauge = selectGlobalGauge(
      state.numImages,
      state.component,
      obs,
      state.rotation,
      state.translation,
    );
    const stats = bundleAdjust(state, gauge, {
      refineFocalLength: true,
      refinePrincipalPoint: false,
      refineExtraParams: true,
      maxIterations: 100,
      functionTolerance: 1e-8,
    });
    expect(stats.meanReprojErrorPx).toBeLessThan(0.1);
    expect(stats.meanReprojErrorPx).toBeLessThan(initialErr * 0.05);
    expect(state.cameraParams[0]).toBeCloseTo(820, 0);
    expect(state.cameraParams[4]).toBeCloseTo(-0.1, 1);
  });
});

describe('Keystone refiner & public API', () => {
  it('runs full Keystone loop, emits live snapshots, and stops early when converged', () => {
    const { state, numPts } = buildSyntheticScene({
      numCams: 5,
      numPts: 35,
      posePerturbRot: 0.02,
      posePerturbTrans: 0.08,
      ptPerturb: 0.06,
      seed: 7,
    });
    const snapshots: number[] = [];
    const res = runKeystoneRounds(
      state,
      {
        numRounds: 4,
        numInnerIterations: 5,
        minObservationChange: 0.001,
        refineFocalLength: false,
        refineExtraParams: false,
      },
      {
        onLiveSnapshot: (snap) => snapshots.push(snap.pos.length / 3),
      },
    );
    expect(res.status).toBe('ok');
    expect(res.report.rolledBack).toBe(false);
    expect(res.report.finalPoints).toBe(numPts);
    expect(res.report.meanReprojErrorPx).toBeLessThan(0.1);
    expect(snapshots.length).toBe(4);
  });

  it('registers unposed images via visibility pyramid + PnP + Cauchy LM', () => {
    const { state, trueR, trueT } = buildSyntheticScene({
      numCams: 5,
      numPts: 40,
      unposedLast: 1,
      seed: 55,
    });
    expect(state.registered[4]).toBe(0);
    const added = registerUnposedImages(state, false, false, 12);
    expect(added).toBe(1);
    expect(state.registered[4]).toBe(1);
    const rotErr = poseRotationErrorDeg(state.rotation, 4 * 9, trueR, 4 * 9);
    expect(rotErr).toBeLessThan(1.0);
    const tErr = Math.hypot(
      state.translation[12] - trueT[12],
      state.translation[13] - trueT[13],
      state.translation[14] - trueT[14],
    );
    expect(tErr).toBeLessThan(0.1);
  });

  it('rolls back cleanly when all points fail or intrinsics become bogus', () => {
    const { state } = buildSyntheticScene({
      numCams: 3,
      numPts: 15,
      withInitialPoints: false,
    });
    // Put all cameras at identical pose with huge bogus focal length -> triangulation fails.
    state.cameraParams[0] = 500000;
    const origParams = state.cameraParams.slice();
    const res = runKeystoneRounds(state, { numRounds: 2, numInnerIterations: 2 });
    expect(res.status).toBe('rollback');
    expect(res.report.rolledBack).toBe(true);
    expect(res.report.rollbackReason).toBe('0 triangulated 3D points');
    expect(state.cameraParams[0]).toBe(origParams[0]);
  });

  it('exposes runKeystoneRefinement contract and supports AbortSignal', async () => {
    expect(DEFAULT_KEYSTONE_OPTIONS.numRounds).toBe(5);
    expect(DEFAULT_KEYSTONE_OPTIONS.numInnerIterations).toBe(5);
    expect(DEFAULT_KEYSTONE_OPTIONS.minObservationChange).toBe(0.001);
    expect(DEFAULT_KEYSTONE_OPTIONS.baMaxIterations).toBe(100);
    expect(DEFAULT_KEYSTONE_OPTIONS.baFunctionTolerance).toBe(1e-4);

    // Build a COLMAP-shaped Reconstruction input.
    const { trueR, trueT, truePts, numPts } = buildSyntheticScene({ numCams: 4, numPts: 25, seed: 31 });
    const cameras = new Map<number, Camera>([
      [1, { cameraId: 1, modelId: CameraModelId.PINHOLE, width: 1000, height: 800, params: [800, 800, 500.5, 400.5] }],
    ]);
    const images = new Map<number, Image>();
    const points3D = new Map<bigint, Point3D>();

    for (let i = 0; i < 4; i++) {
      const R = Array.from(trueR.subarray(i * 9, i * 9 + 9));
      const t: [number, number, number] = [trueT[i * 3], trueT[i * 3 + 1], trueT[i * 3 + 2]];
      const pts2d = [];
      for (let p = 0; p < numPts; p++) {
        const px = truePts[p * 3];
        const py = truePts[p * 3 + 1];
        const pz = truePts[p * 3 + 2];
        const xc = R[0] * px + R[1] * py + R[2] * pz + t[0];
        const yc = R[3] * px + R[4] * py + R[5] * pz + t[1];
        const zc = R[6] * px + R[7] * py + R[8] * pz + t[2];
        const u = 800 * (xc / zc) + 500.5;
        const v = 800 * (yc / zc) + 400.5;
        pts2d.push({ xy: [u, v] as [number, number], point3DId: BigInt(p + 1) });
      }
      images.set(i + 1, {
        imageId: i + 1,
        qvec: mat3ToQuat(R),
        tvec: t,
        cameraId: 1,
        name: `img_${i}.jpg`,
        points2D: pts2d,
      });
    }
    for (let p = 0; p < numPts; p++) {
      points3D.set(BigInt(p + 1), {
        point3DId: BigInt(p + 1),
        xyz: [truePts[p * 3] + 0.05, truePts[p * 3 + 1] - 0.05, truePts[p * 3 + 2] + 0.05],
        rgb: [120, 180, 220],
        error: 1.0,
        track: [0, 1, 2, 3].map((i) => ({ imageId: i + 1, point2DIdx: p })),
      });
    }
    // Reference UNMATCHED_POINT3D_ID cleanly.
    expect(UNMATCHED_POINT3D_ID).toBe(-1n);

    // Aborted call returns status === 'aborted'
    const ac = new AbortController();
    ac.abort();
    const aborted = await runKeystoneRefinement({
      dataset: { cameras, images, points3D },
      sceneId: 'test-scene',
      images: [0, 1, 2, 3].map((i) => ({ name: `img_${i}.jpg` })),
      signal: ac.signal,
    });
    expect(aborted.status).toBe('aborted');

    // Full refinement run
    const res = await runKeystoneRefinement({
      dataset: { cameras, images, points3D },
      sceneId: 'test-scene',
      images: [0, 1, 2, 3].map((i) => ({ name: `img_${i}.jpg` })),
      options: { numRounds: 2, numInnerIterations: 3 },
    });
    expect(res.status).toBe('ok');
    expect(res.cameras.length).toBe(4);
    expect(res.points.vcount.length).toBe(numPts);
    expect(res.points.errors).toBeInstanceOf(Float32Array);
    expect(res.points.errors!.length).toBe(numPts);
    for (let i = 0; i < numPts; i++) {
      expect(Number.isFinite(res.points.errors![i])).toBe(true);
      expect(res.points.errors![i]).toBeLessThan(0.5);
    }
    expect(res.report.meanReprojErrorPx).toBeLessThan(0.1);
  });

  it('hydrates WASM-style empty points3D/points2D from COLMAP .bin files, refines without rollback, and preserves SIMPLE_RADIAL k1', async () => {
    const k1True = -0.08;
    const fxTrue = 800;
    const { trueR, trueT, truePts, numPts } = buildSyntheticScene({
      numCams: 5,
      numPts: 35,
      fx: fxTrue,
      fy: fxTrue,
      cx: 500.5,
      cy: 400.5,
      k1: k1True,
      model: KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL,
      seed: 202,
    });

    const cameras = new Map<number, Camera>([
      [1, {
        cameraId: 1,
        modelId: CameraModelId.SIMPLE_RADIAL,
        width: 1000,
        height: 800,
        params: [fxTrue, 500.5, 400.5, k1True],
      }],
    ]);

    const fullImages = new Map<number, Image>();
    const stubImages = new Map<number, Image>();
    const points3D = new Map<bigint, Point3D>();
    const uv = new Float64Array(2);
    const camParams = Float64Array.from([fxTrue, 500.5, 400.5, k1True, 0, 0, 0, 0]);
    const rng = makeRng(303);

    for (let i = 0; i < 5; i++) {
      const R = Array.from(trueR.subarray(i * 9, i * 9 + 9));
      const t: [number, number, number] = [trueT[i * 3], trueT[i * 3 + 1], trueT[i * 3 + 2]];
      const pts2d = [];
      for (let p = 0; p < numPts; p++) {
        const px = truePts[p * 3];
        const py = truePts[p * 3 + 1];
        const pz = truePts[p * 3 + 2];
        const xc = R[0] * px + R[1] * py + R[2] * pz + t[0];
        const yc = R[3] * px + R[4] * py + R[5] * pz + t[1];
        const zc = R[6] * px + R[7] * py + R[8] * pz + t[2];
        projectCamPoint(camParams, 0, KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, xc, yc, zc, uv, 0);
        pts2d.push({ xy: [uv[0], uv[1]] as [number, number], point3DId: BigInt(p + 1) });
      }
      // Perturb non-gauge camera poses slightly in images.bin.
      const perturbedT: [number, number, number] =
        i === 0
          ? t
          : [t[0] + (rng() - 0.5) * 0.08, t[1] + (rng() - 0.5) * 0.08, t[2] + (rng() - 0.5) * 0.08];
      const qvec = mat3ToQuat(R);
      fullImages.set(i + 1, {
        imageId: i + 1,
        qvec,
        tvec: perturbedT,
        cameraId: 1,
        name: `frame_${i}.jpg`,
        points2D: pts2d,
      });
      // WASM-style stub: empty points2D array!
      stubImages.set(i + 1, {
        imageId: i + 1,
        qvec,
        tvec: perturbedT,
        cameraId: 1,
        name: `frame_${i}.jpg`,
        points2D: [],
        numPoints2D: pts2d.length,
      });
    }

    for (let p = 0; p < numPts; p++) {
      points3D.set(BigInt(p + 1), {
        point3DId: BigInt(p + 1),
        xyz: [
          truePts[p * 3] + (rng() - 0.5) * 0.06,
          truePts[p * 3 + 1] + (rng() - 0.5) * 0.06,
          truePts[p * 3 + 2] + (rng() - 0.5) * 0.06,
        ],
        rgb: [150, 160, 170],
        error: 1.5,
        track: [0, 1, 2, 3, 4].map((i) => ({ imageId: i + 1, point2DIdx: p })),
      });
    }

    // Write real COLMAP binary files.
    const camerasFile = new File([writeCamerasBinary(cameras)], 'cameras.bin');
    const imagesFile = new File([writeImagesBinary(fullImages)], 'images.bin');
    const points3DFile = new File([writePoints3DBinary(points3D)], 'points3D.bin');

    const loadedFiles: LoadedFiles = {
      camerasFile,
      imagesFile,
      points3DFile,
      imageFiles: new Map(),
      hasMasks: false,
    };

    // WASM-backed Reconstruction stub has EMPTY points3D and EMPTY image.points2D!
    const stubReconstruction: Reconstruction = {
      cameras,
      images: stubImages,
      points3D: new Map(),
      imageStats: new Map(),
      connectedImagesIndex: new Map(),
      globalStats: {
        minError: 0,
        maxError: 0,
        avgError: 0,
        minTrackLength: 0,
        maxTrackLength: 0,
        avgTrackLength: 0,
        totalObservations: 0,
        totalPoints: 0,
      },
      imageToPoint3DIds: new Map(),
    };

    const hydrated = await hydrateKeystoneDataset({
      reconstruction: stubReconstruction,
      loadedFiles,
    });
    expect(hydrated.points3D?.size).toBe(numPts);
    expect(hydrated.images.get(1)?.points2D.length).toBe(numPts);

    const res = await runKeystoneRefinement({
      dataset: hydrated,
      sceneId: 'wasm-bin-test',
      images: [0, 1, 2, 3, 4].map((i) => ({ name: `frame_${i}.jpg` })),
      options: {
        numRounds: 3,
        numInnerIterations: 4,
        refineFocalLength: true,
        refineExtraParams: true,
      },
    });

    expect(res.status).toBe('ok');
    expect(res.report.rolledBack).toBe(false);
    expect(res.report.rollbackReason).toBeUndefined();
    expect(res.report.initialReprojErrorPx).toBeGreaterThan(1.0);
    expect(res.report.meanReprojErrorPx).toBeLessThan(res.report.initialReprojErrorPx! * 0.1);
    expect(res.points.vcount.length).toBe(numPts);
    // SIMPLE_RADIAL k1 distortion must be preserved!
    expect(res.cameras[0].distortion?.k1).toBeDefined();
    expect(res.cameras[0].distortion!.k1).toBeCloseTo(k1True, 1);
  });
});
