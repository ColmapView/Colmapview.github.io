import { describe, expect, it } from 'vitest';
import {
  buildMstInit,
  buildVerifiedPoseGraph,
  clampFocalPx,
  decomposeEssentialAndCheirality,
  fundamentalToEssential,
  mul3x3,
  pruneLoopInconsistentEdges,
  rotationAngleDiffRad,
  searchGlobalFocalScale,
  svd3x3,
} from './relativePose';
import { bundleAdjust, estimateSchurOuterBlocks } from '../keystone/schurBa';
import { CAMERA_PARAM_STRIDE, KEYSTONE_CAMERA_MODEL, type KeystoneSceneState } from '../keystone/types';
import {
  buildCameraGroups,
  buildGauge,
  computeDetectScaleFactor,
  demoteWeakCameras,
  enforceCovisibilityComponent,
  enforceMultiViewScaleComponent,
  evaluateGlobalSfmQualityGate,
  extractSelfCalDistortion,
  hasExcessiveDistortionOrFocalRunaway,
  pruneAndComputeReprojStats,
  pruneLowParallaxPoints,
  rescueUnregisteredImages,
  resolveKeystoneModelKind,
} from './runGlobalSfm';
import { extractSolvedDistortion } from '../sfmAssembly';
import { buildTracks } from './tracks';
import type { GlobalSfmImageInput, GlobalSfmPairInput, VerifiedPairRelPose } from './types';

function rotY(angleRad: number): Float64Array {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return new Float64Array([c, 0, s, 0, 1, 0, -s, 0, c]);
}

function skew(v: ArrayLike<number>): Float64Array {
  return new Float64Array([0, -v[2], v[1], v[2], 0, -v[0], -v[1], v[0], 0]);
}

function transpose3(M: ArrayLike<number>): Float64Array {
  return new Float64Array([M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]);
}

function projectPoint(
  R: ArrayLike<number>,
  t: ArrayLike<number>,
  X: readonly [number, number, number],
  f: number,
  cx: number,
  cy: number,
): [number, number] {
  const xc = R[0] * X[0] + R[1] * X[1] + R[2] * X[2] + t[0];
  const yc = R[3] * X[0] + R[4] * X[1] + R[5] * X[2] + t[1];
  const zc = R[6] * X[0] + R[7] * X[1] + R[8] * X[2] + t[2];
  return [f * (xc / zc) + cx, f * (yc / zc) + cy];
}

function buildFundamental(
  R_ab: Float64Array,
  t_ab: Float64Array,
  fA: number,
  cxA: number,
  cyA: number,
  fB: number,
  cxB: number,
  cyB: number,
): number[] {
  // E = [t_ab]_x * R_ab, F = K_B^{-T} * E * K_A^{-1}
  const E = mul3x3(skew(t_ab), R_ab);
  const invKA = new Float64Array([1 / fA, 0, -cxA / fA, 0, 1 / fA, -cyA / fA, 0, 0, 1]);
  const invKBt = new Float64Array([1 / fB, 0, 0, 0, 1 / fB, 0, -cxB / fB, -cyB / fB, 1]);
  return Array.from(mul3x3(invKBt, mul3x3(E, invKA)));
}

function makeScenePoints(count: number, seed = 42): Array<[number, number, number]> {
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < count; i++) {
    pts.push([(rand() - 0.5) * 3.0, (rand() - 0.5) * 2.5, (rand() - 0.5) * 1.5]);
  }
  return pts;
}

describe('FastMap Global SfM — Pure Geometry Modules', () => {
  it('svd3x3 produces accurate proper orthogonal factors for an Essential matrix', () => {
    const R = rotY(0.35);
    const t = new Float64Array([0.8, -0.2, 0.5]);
    const tLen = Math.hypot(t[0], t[1], t[2]);
    t[0] /= tLen; t[1] /= tLen; t[2] /= tLen;
    const E = mul3x3(skew(t), R);

    const svd = svd3x3(E);
    expect(svd).not.toBeNull();
    const { U, S, V } = svd!;
    expect(S[0]).toBeCloseTo(1.0, 10);
    expect(S[1]).toBeCloseTo(1.0, 10);
    expect(S[2]).toBeLessThan(1e-7);

    // Reconstruct U * diag(S) * V^T ≈ E
    const US = new Float64Array([
      U[0] * S[0], U[1] * S[1], U[2] * S[2],
      U[3] * S[0], U[4] * S[1], U[5] * S[2],
      U[6] * S[0], U[7] * S[1], U[8] * S[2],
    ]);
    const recon = mul3x3(US, transpose3(V));
    for (let i = 0; i < 9; i++) {
      expect(recon[i]).toBeCloseTo(E[i], 7);
    }
  });

  it('decomposeEssentialAndCheirality recovers exact (R, t_hat) from synthetic F', () => {
    const f = 900;
    const cx = 640;
    const cy = 360;
    const pts = makeScenePoints(48, 7);

    // Cam A at (0, 0, -6) looking at origin; Cam B rotated around origin.
    const RA = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const tA = new Float64Array([0, 0, 6]);
    const RB = rotY(-0.3);
    const tB = new Float64Array([0.8, 0.15, 6.2]);

    // X_B = R_ab X_A + t_ab where R_ab = R_B * R_A^T, t_ab = t_B - R_ab * t_A
    const Rab = mul3x3(RB, transpose3(RA));
    const tabRaw = new Float64Array([
      tB[0] - (Rab[0] * tA[0] + Rab[1] * tA[1] + Rab[2] * tA[2]),
      tB[1] - (Rab[3] * tA[0] + Rab[4] * tA[1] + Rab[5] * tA[2]),
      tB[2] - (Rab[6] * tA[0] + Rab[7] * tA[1] + Rab[8] * tA[2]),
    ]);
    const tNorm = Math.hypot(tabRaw[0], tabRaw[1], tabRaw[2]);
    const tabUnit = new Float64Array([tabRaw[0] / tNorm, tabRaw[1] / tNorm, tabRaw[2] / tNorm]);

    const xyA = new Float32Array(pts.length * 2);
    const xyB = new Float32Array(pts.length * 2);
    const inliers = new Uint32Array(pts.length * 2);
    for (let i = 0; i < pts.length; i++) {
      const [ua, va] = projectPoint(RA, tA, pts[i], f, cx, cy);
      const [ub, vb] = projectPoint(RB, tB, pts[i], f, cx, cy);
      xyA[i * 2] = ua; xyA[i * 2 + 1] = va;
      xyB[i * 2] = ub; xyB[i * 2 + 1] = vb;
      inliers[i * 2] = i; inliers[i * 2 + 1] = i;
    }

    const F = buildFundamental(Rab, tabUnit, f, cx, cy, f, cx, cy);
    const E = fundamentalToEssential(F, f, cx, cy, f, cx, cy);
    const res = decomposeEssentialAndCheirality(E, xyA, xyB, inliers, f, cx, cy, f, cx, cy);

    expect(res).not.toBeNull();
    expect(res!.cheiralityScore).toBe(1.0);
    expect(res!.medianDepthOk).toBe(true);
    expect(rotationAngleDiffRad(res!.R, Rab)).toBeLessThan(1e-6);
    const tDot = res!.t[0] * tabUnit[0] + res!.t[1] * tabUnit[1] + res!.t[2] * tabUnit[2];
    expect(tDot).toBeCloseTo(1.0, 6);
  });

  it('buildMstInit recovers consistent global poses on a synthetic 6-camera ring', () => {
    const N = 6;
    const radius = 5.0;
    const trueR: Float64Array[] = [];
    const trueC: Float64Array[] = [];
    for (let i = 0; i < N; i++) {
      const theta = (i * Math.PI * 2) / N;
      const cx = radius * Math.sin(theta);
      const cz = -radius * Math.cos(theta);
      trueC.push(new Float64Array([cx, 0, cz]));
      // Camera looks toward origin along +Z in camera frame => rotate by +theta around Y
      trueR.push(rotY(-theta));
    }

    const edges: VerifiedPairRelPose[] = [];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const Rab = mul3x3(trueR[j], transpose3(trueR[i]));
      const dc = [
        trueC[j][0] - trueC[i][0],
        trueC[j][1] - trueC[i][1],
        trueC[j][2] - trueC[i][2],
      ];
      // t_ab = -R_j * (C_j - C_i)
      const Rj = trueR[j];
      const tRaw = [
        -(Rj[0] * dc[0] + Rj[1] * dc[1] + Rj[2] * dc[2]),
        -(Rj[3] * dc[0] + Rj[4] * dc[1] + Rj[5] * dc[2]),
        -(Rj[6] * dc[0] + Rj[7] * dc[1] + Rj[8] * dc[2]),
      ];
      const tLen = Math.hypot(tRaw[0], tRaw[1], tRaw[2]);
      edges.push({
        idxA: i,
        idxB: j,
        R_ab: Rab,
        t_ab: new Float64Array([tRaw[0] / tLen, tRaw[1] / tLen, tRaw[2] / tLen]),
        inliers: new Uint32Array(0),
        weight: 100 - i, // deterministic spanning tree
        cheiralityScore: 0.98,
      });
    }

    const mst = buildMstInit(N, edges);
    expect(mst.componentImages.length).toBe(N);
    expect(mst.registered.every((v) => v === 1)).toBe(true);

    // Every pairwise relative rotation in the recovered MST must match ground truth.
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const Ri = mst.rotations.subarray(i * 9, i * 9 + 9);
        const Rj = mst.rotations.subarray(j * 9, j * 9 + 9);
        const relEst = mul3x3(Rj, transpose3(Ri));
        const relTrue = mul3x3(trueR[j], transpose3(trueR[i]));
        expect(rotationAngleDiffRad(relEst, relTrue)).toBeLessThan(1e-6);
      }
    }

    // Center distances between consecutive cameras on the ring must be uniform.
    const dists: number[] = [];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      dists.push(
        Math.hypot(
          mst.centers[j * 3] - mst.centers[i * 3],
          mst.centers[j * 3 + 1] - mst.centers[i * 3 + 1],
          mst.centers[j * 3 + 2] - mst.centers[i * 3 + 2],
        ),
      );
    }
    const meanD = dists.reduce((a, b) => a + b, 0) / dists.length;
    for (const d of dists) {
      expect(Math.abs(d - meanD) / meanD).toBeLessThan(1e-5);
    }
  });

  it('searchGlobalFocalScale recovers ground-truth focal length within 3%', () => {
    const trueF = 1100;
    const perturbedPrior = 800; // ~27% off
    const cx = 640;
    const cy = 360;
    const pts = makeScenePoints(40, 123);

    const poses: Array<{ R: Float64Array; t: Float64Array }> = [
      { R: rotY(0), t: new Float64Array([0, 0, 7]) },
      { R: rotY(-0.35), t: new Float64Array([0.6, 0.25, 6.8]) },
      { R: rotY(0.35), t: new Float64Array([-0.7, -0.3, 6.5]) },
      { R: rotY(0.15), t: new Float64Array([0.2, 0.9, 6.9]) },
    ];

    const images: GlobalSfmImageInput[] = poses.map((p, idx) => {
      const xy = new Float32Array(pts.length * 2);
      for (let i = 0; i < pts.length; i++) {
        const [u, v] = projectPoint(p.R, p.t, pts[i], trueF, cx, cy);
        xy[i * 2] = u;
        xy[i * 2 + 1] = v;
      }
      return {
        uuid: `img-${idx}`,
        width: 1280,
        height: 720,
        focalPriorPx: perturbedPrior,
        cx,
        cy,
        xy,
      };
    });

    const pairs: GlobalSfmPairInput[] = [];
    for (let i = 0; i < poses.length; i++) {
      for (let j = i + 1; j < poses.length; j++) {
        const Rab = mul3x3(poses[j].R, transpose3(poses[i].R));
        const tRaw = new Float64Array([
          poses[j].t[0] - (Rab[0] * poses[i].t[0] + Rab[1] * poses[i].t[1] + Rab[2] * poses[i].t[2]),
          poses[j].t[1] - (Rab[3] * poses[i].t[0] + Rab[4] * poses[i].t[1] + Rab[5] * poses[i].t[2]),
          poses[j].t[2] - (Rab[6] * poses[i].t[0] + Rab[7] * poses[i].t[1] + Rab[8] * poses[i].t[2]),
        ]);
        const tLen = Math.hypot(tRaw[0], tRaw[1], tRaw[2]);
        tRaw[0] /= tLen; tRaw[1] /= tLen; tRaw[2] /= tLen;
        const F = buildFundamental(Rab, tRaw, trueF, cx, cy, trueF, cx, cy);
        const inliers = new Uint32Array(pts.length * 2);
        for (let k = 0; k < pts.length; k++) {
          inliers[k * 2] = k;
          inliers[k * 2 + 1] = k;
        }
        pairs.push({ idxA: i, idxB: j, F, inliers, inlierCount: pts.length });
      }
    }

    const scale = searchGlobalFocalScale(images, pairs);
    const estF = perturbedPrior * scale;
    const relErr = Math.abs(estF - trueF) / trueF;
    expect(relErr).toBeLessThan(0.03);
  });

  it('buildTracks merges observations across pairs, rejects same-image conflicts, and packs CSR', () => {
    const images: GlobalSfmImageInput[] = [0, 1, 2].map((idx) => ({
      uuid: `cam-${idx}`,
      width: 1000,
      height: 1000,
      focalPriorPx: 1000,
      cx: 500,
      cy: 500,
      xy: new Float32Array([
        600, 500, // kp 0: clean track across 0-1-2
        700, 600, // kp 1: clean track across 0-1
        400, 400, // kp 2: conflict chain 0:2 <-> 1:2 <-> 0:3
        405, 405, // kp 3: conflicting kp in cam 0
      ]),
    }));
    const focals = new Float64Array([1000, 1000, 1000]);
    const reg = new Uint8Array([1, 1, 1]);
    const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const t = new Float64Array([1, 0, 0]);
    const edges: VerifiedPairRelPose[] = [
      {
        idxA: 0,
        idxB: 1,
        R_ab: I,
        t_ab: t,
        inliers: new Uint32Array([0, 0, 1, 1, 2, 2, 3, 2]),
        weight: 10,
        cheiralityScore: 1,
      },
      {
        idxA: 1,
        idxB: 2,
        R_ab: I,
        t_ab: t,
        inliers: new Uint32Array([0, 0]),
        weight: 10,
        cheiralityScore: 1,
      },
    ];

    const csr = buildTracks(images, edges, focals, reg);
    // Track 0 (3 views) and track 1 (2 views) survive; conflicted track (0:2, 1:2, 0:3) rejected.
    expect(csr.numTracks).toBe(2);
    expect(csr.numObs).toBe(5);
    expect(csr.trackPtr.length).toBe(3);

    const lens = [csr.trackPtr[1] - csr.trackPtr[0], csr.trackPtr[2] - csr.trackPtr[1]].sort((a, b) => b - a);
    expect(lens).toEqual([3, 2]);

    // Check normalized ray conversion for kp 0 in cam 0: (600-500)/1000 = 0.1, (500-500)/1000 = 0.0
    const firstObs = csr.obsNormXY[0];
    expect(firstObs).toBeCloseTo(0.1, 6);
    expect(csr.obsNormXY[1]).toBeCloseTo(0.0, 6);
  });

  it('buildTracks strips only conflicting duplicate-image observations and preserves clean views', () => {
    const images: GlobalSfmImageInput[] = [0, 1, 2].map((idx) => ({
      uuid: `cam-${idx}`,
      width: 1000,
      height: 1000,
      focalPriorPx: 1000,
      cx: 500,
      cy: 500,
      xy: new Float32Array([
        600, 500,
        610, 505,
      ]),
    }));
    const focals = new Float64Array([1000, 1000, 1000]);
    const reg = new Uint8Array([1, 1, 1]);
    const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const t = new Float64Array([1, 0, 0]);
    // Component links 0:0 <-> 1:0 <-> 2:0 AND falsely merges 0:1 <-> 1:0 (cam 0 conflicts, cams 1 & 2 stay clean).
    const edges: VerifiedPairRelPose[] = [
      { idxA: 0, idxB: 1, R_ab: I, t_ab: t, inliers: new Uint32Array([0, 0, 1, 0]), weight: 10, cheiralityScore: 1 },
      { idxA: 1, idxB: 2, R_ab: I, t_ab: t, inliers: new Uint32Array([0, 0]), weight: 10, cheiralityScore: 1 },
    ];
    const csr = buildTracks(images, edges, focals, reg, 80_000, (_img, u, v) => [(u - 500) / 500, (v - 500) / 500]);
    expect(csr.numTracks).toBe(1);
    expect(csr.numObs).toBe(2);
    expect(Array.from(csr.obsImg).sort()).toEqual([1, 2]);
    // Custom undistortFn is honored.
    expect(csr.obsNormXY[0]).toBeCloseTo(0.2, 6);
  });

  it('groups shared cameras, serializes selfCalDistortion, and prunes per observation', () => {
    const imgs: GlobalSfmImageInput[] = [0, 1, 2].map((i) => ({
      uuid: `u-${i}`,
      width: 618,
      height: 411,
      focalPriorPx: 700 + i * 10,
      cx: 308.5,
      cy: 205,
      sensorId: 'camA',
      cameraGroupKey: 'sensor:camA',
      xy: new Float32Array([308.5, 205]),
    }));
    expect(resolveKeystoneModelKind('pinhole')).toBe(KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE);
    expect(resolveKeystoneModelKind('radial')).toBe(KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL);
    expect(resolveKeystoneModelKind('radial2')).toBe(KEYSTONE_CAMERA_MODEL.RADIAL);
    expect(resolveKeystoneModelKind('full_opencv')).toBe(KEYSTONE_CAMERA_MODEL.OPENCV);

    const grouped = buildCameraGroups(imgs, 'auto');
    expect(grouped.numCameras).toBe(1);
    expect(Array.from(grouped.imageCamera)).toEqual([0, 0, 0]);
    expect(grouped.camMeta[0].focalPriorPx).toBeCloseTo(710, 6);

    const perImage = buildCameraGroups(imgs, 'per-image');
    expect(perImage.numCameras).toBe(3);

    const cameraParams = new Float64Array(CAMERA_PARAM_STRIDE);
    cameraParams[0] = 580;
    cameraParams[1] = 308.5;
    cameraParams[2] = 205;
    cameraParams[3] = -0.12;
    const state = {
      numCameras: 1,
      cameraIds: new Int32Array([1]),
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL]),
      cameraColmapModelId: new Int32Array([2]),
      cameraWidth: new Int32Array([618]),
      cameraHeight: new Int32Array([411]),
      cameraParams,
      initialParams: new Float64Array(cameraParams),
      numImages: 3,
      imageIds: new Int32Array([1, 2, 3]),
      imageNames: ['u-0', 'u-1', 'u-2'],
      imageUuids: ['u-0', 'u-1', 'u-2'],
      imageCamera: new Int32Array([0, 0, 0]),
      registered: new Uint8Array([1, 1, 1]),
      rotation: new Float64Array([
        1, 0, 0, 0, 1, 0, 0, 0, 1,
        1, 0, 0, 0, 1, 0, 0, 0, 1,
        1, 0, 0, 0, 1, 0, 0, 0, 1,
      ]),
      translation: new Float64Array(9),
      component: new Int32Array([0, 0, 0]),
      imageOffset: new Int32Array([0, 1, 2, 3]),
      numKeypoints: 3,
      // kp 0 and kp 1 project accurately to (308.5, 205); kp 2 is a 50px outlier.
      xy: new Float64Array([308.5, 205, 308.5, 205, 358.5, 205]),
      imageOf: new Int32Array([0, 1, 2]),
      pointOf: new Int32Array([0, 0, 0]),
      rays: new Float64Array(9),
      raysDirty: true,
      corrPtr: new Int32Array(4),
      corrTarget: new Int32Array(0),
      pairImages: new Int32Array(0),
      matchPtr: new Int32Array(1),
      matchKpA: new Int32Array(0),
      matchKpB: new Int32Array(0),
      pointCount: 1,
      xyz: new Float64Array([0, 0, 5]),
      rgb: new Uint8Array([100, 100, 100]),
      hasColor: new Uint8Array([1]),
      alive: new Uint8Array([1]),
      pixelCenterOffset: 0,
      maxAngleErrorRad: 0.03,
      minTriangulationAngleRad: 0.02,
      maxReprojectionErrorPx: 4,
    } as KeystoneSceneState;

    const dist = extractSelfCalDistortion(state, grouped.camMeta);
    expect(dist).toEqual([{ sensorId: 'camA', cameraGroupKey: 'sensor:camA', full: true, k1: -0.12 }]);

    const stats = pruneAndComputeReprojStats(state, 4.0, true);
    expect(stats.livePoints).toBe(1);
    expect(state.alive[0]).toBe(1);
    expect(state.pointOf[0]).toBe(0);
    expect(state.pointOf[1]).toBe(0);
    expect(state.pointOf[2]).toBe(-1);
  });

  it('demoteWeakCameras demotes under-constrained and high-error cameras while preserving anchor and good cameras', () => {
    const numImages = 4;
    const obsPerGood = 12;
    const obsWeak = 4;
    const obsBad = 12;
    const imgOffset = new Int32Array([
      0,
      obsPerGood, // img 0 (anchor, 12 clean)
      obsPerGood * 2, // img 1 (good, 12 clean)
      obsPerGood * 2 + obsWeak, // img 2 (under-constrained, only 4 obs)
      obsPerGood * 2 + obsWeak + obsBad, // img 3 (12 obs, all shifted by +5px -> high median)
    ]);
    const numKeypoints = imgOffset[numImages];
    const pointCount = obsPerGood;
    const xyz = new Float64Array(pointCount * 3);
    for (let p = 0; p < pointCount; p++) {
      xyz[p * 3] = 0;
      xyz[p * 3 + 1] = 0;
      xyz[p * 3 + 2] = 5;
    }
    const xy = new Float64Array(numKeypoints * 2);
    const imageOf = new Int32Array(numKeypoints);
    const pointOf = new Int32Array(numKeypoints);
    for (let img = 0; img < numImages; img++) {
      for (let kp = imgOffset[img]; kp < imgOffset[img + 1]; kp++) {
        const local = kp - imgOffset[img];
        imageOf[kp] = img;
        pointOf[kp] = local % pointCount;
        xy[kp * 2] = img === 3 ? 313.5 : 308.5;
        xy[kp * 2 + 1] = 205;
      }
    }
    const cameraParams = new Float64Array(CAMERA_PARAM_STRIDE);
    cameraParams[0] = 580;
    cameraParams[1] = 308.5;
    cameraParams[2] = 205;
    const rotation = new Float64Array(numImages * 9);
    for (let i = 0; i < numImages; i++) {
      rotation[i * 9] = 1;
      rotation[i * 9 + 4] = 1;
      rotation[i * 9 + 8] = 1;
    }
    const state = {
      numCameras: 1,
      cameraIds: new Int32Array([1]),
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE]),
      cameraColmapModelId: new Int32Array([0]),
      cameraWidth: new Int32Array([618]),
      cameraHeight: new Int32Array([411]),
      cameraParams,
      initialParams: new Float64Array(cameraParams),
      numImages,
      imageIds: new Int32Array([1, 2, 3, 4]),
      imageNames: ['i0', 'i1', 'i2', 'i3'],
      imageUuids: ['u0', 'u1', 'u2', 'u3'],
      imageCamera: new Int32Array([0, 0, 0, 0]),
      registered: new Uint8Array([1, 1, 1, 1]),
      rotation,
      translation: new Float64Array(numImages * 3),
      component: new Int32Array([0, 0, 0, 0]),
      imageOffset: imgOffset,
      numKeypoints,
      xy,
      imageOf,
      pointOf,
      rays: new Float64Array(numKeypoints * 3),
      raysDirty: true,
      corrPtr: new Int32Array(numKeypoints + 1),
      corrTarget: new Int32Array(0),
      pairImages: new Int32Array(0),
      matchPtr: new Int32Array(1),
      matchKpA: new Int32Array(0),
      matchKpB: new Int32Array(0),
      pointCount,
      xyz,
      rgb: new Uint8Array(pointCount * 3),
      hasColor: new Uint8Array(pointCount),
      alive: new Uint8Array(pointCount).fill(1),
      pixelCenterOffset: 0,
      maxAngleErrorRad: 0.03,
      minTriangulationAngleRad: 0.02,
      maxReprojectionErrorPx: 4,
    } as KeystoneSceneState;

    const demoted = demoteWeakCameras(state, 0, 4.0, 12, 3.0);
    expect(demoted).toBe(2);
    expect(Array.from(state.registered)).toEqual([1, 1, 0, 0]);
    expect(Array.from(state.component)).toEqual([0, 0, -1, -1]);
    // All observations from demoted cameras are detached; anchor and good camera points survive.
    for (let kp = imgOffset[2]; kp < numKeypoints; kp++) {
      expect(state.pointOf[kp]).toBe(-1);
    }
    expect(state.alive.every((a) => a === 1)).toBe(true);
  });

  it('evaluateGlobalSfmQualityGate accepts good results and rejects bad/incomplete ones', () => {
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 58,
        largestComponent: 64,
        totalImages: 64,
        points3D: 3000,
        medianReprojPx: 0.7,
        meanReprojPx: 1.1,
        allFinite: true,
      }).accepted,
    ).toBe(true);

    // Total-image 70% floor catches partial reconstructions like 18/24
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 18,
        largestComponent: 18,
        totalImages: 24,
        points3D: 1800,
        medianReprojPx: 0.5,
        meanReprojPx: 0.8,
        allFinite: true,
      }).accepted,
    ).toBe(true);

    expect(
      evaluateGlobalSfmQualityGate({
        registered: 15,
        largestComponent: 15,
        totalImages: 24,
        points3D: 1800,
        medianReprojPx: 0.5,
        meanReprojPx: 0.8,
        allFinite: true,
      }).accepted,
    ).toBe(false);

    // Too few registered cameras
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 40,
        largestComponent: 64,
        points3D: 3000,
        medianReprojPx: 0.7,
        meanReprojPx: 1.1,
        allFinite: true,
      }).accepted,
    ).toBe(false);

    // Too few 3D points (25 pts/cam floor)
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 60,
        largestComponent: 64,
        points3D: 1400,
        medianReprojPx: 0.7,
        meanReprojPx: 1.1,
        allFinite: true,
      }).accepted,
    ).toBe(false);

    // Reprojection error too high
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 60,
        largestComponent: 64,
        points3D: 3000,
        medianReprojPx: 2.4,
        meanReprojPx: 3.1,
        allFinite: true,
      }).accepted,
    ).toBe(false);

    // Non-finite values
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 60,
        largestComponent: 64,
        points3D: 3000,
        medianReprojPx: 0.5,
        meanReprojPx: 0.8,
        allFinite: false,
      }).accepted,
    ).toBe(false);
  });

  it('buildVerifiedPoseGraph repairs a planar-degenerate F via calibrated 5-point E', () => {
    const f = 900;
    const cx = 640;
    const cy = 360;
    const Rtrue = rotY(0.22); // ~12.6 deg yaw
    const tRaw = new Float64Array([1.0, 0.08, 0.15]);
    const tLen = Math.hypot(tRaw[0], tRaw[1], tRaw[2]);
    const tTrue = new Float64Array([tRaw[0] / tLen, tRaw[1] / tLen, tRaw[2] / tLen]);

    // Deterministic 3D point cloud spanning depth & lateral spread.
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i < 40; i++) {
      const a = i * 2.3999632;
      const r = 0.6 + (i % 7) * 0.35;
      const z = 4.5 + (i % 5) * 1.1;
      pts.push([Math.cos(a) * r, Math.sin(a) * r * 0.7, z]);
    }
    const xyA = new Float32Array(pts.length * 2);
    const xyB = new Float32Array(pts.length * 2);
    const inliers = new Uint32Array(pts.length * 2);
    const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const z3 = new Float64Array([0, 0, 0]);
    for (let i = 0; i < pts.length; i++) {
      const [ua, va] = projectPoint(I, z3, pts[i], f, cx, cy);
      const [ub, vb] = projectPoint(Rtrue, tTrue, pts[i], f, cx, cy);
      xyA[i * 2] = ua;
      xyA[i * 2 + 1] = va;
      xyB[i * 2] = ub;
      xyB[i * 2 + 1] = vb;
      inliers[i * 2] = i;
      inliers[i * 2 + 1] = i;
    }

    const images: GlobalSfmImageInput[] = [
      { uuid: 'a', width: 1280, height: 720, focalPriorPx: f, cx, cy, xy: xyA },
      { uuid: 'b', width: 1280, height: 720, focalPriorPx: f, cx, cy, xy: xyB },
    ];
    // Corrupted rank-1-like F whose E has S[1]/S[0] << 0.85 and wrong relative rotation.
    const badF = [1, 0, 0, 0, 0, 0, 0, 0, 0];
    const pairs: GlobalSfmPairInput[] = [
      { idxA: 0, idxB: 1, F: badF, inliers, inlierCount: pts.length },
    ];

    const { edges, componentImages } = buildVerifiedPoseGraph(
      images,
      pairs,
      new Float64Array([f, f]),
    );
    expect(componentImages).toEqual([0, 1]);
    expect(edges.length).toBe(1);
    const rotErrDeg = (rotationAngleDiffRad(edges[0].R_ab, Rtrue) * 180) / Math.PI;
    expect(rotErrDeg).toBeLessThan(2.0);
  });

  it('pruneLoopInconsistentEdges rejects median-inconsistent edges while protecting node connectivity', () => {
    const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const t = new Float64Array([1, 0, 0]);
    const emptyInl = new Uint32Array(0);
    const mkEdge = (idxA: number, idxB: number, R_ab: Float64Array, weight: number): VerifiedPairRelPose => ({
      idxA,
      idxB,
      R_ab,
      t_ab: t,
      inliers: emptyInl,
      weight,
      cheiralityScore: 1,
    });

    // Core 5-node clique 0-1-2-3-4 with identity rotations, EXCEPT edge (0,1) is rotated by 30°:
    // - For badEdge01, triangles (0,1,2), (0,1,3), (0,1,4) all have 30° error (median 30° > 10°).
    // - For good edges touching 0 or 1 (e.g. (0,2)), triangles are [0°, 0°, 30°] (median 0° <= 10°).
    // - For node 5 connected to 2 (weight=80, I) and 3 (weight=40, 18°), triangle (2,3,5) has 18° error
    //   (> 10° pruned, <= 25° fallback eligible), so connectivity protection must rescue edge25.
    const badEdge01 = mkEdge(0, 1, rotY((30 * Math.PI) / 180), 50);
    const edge02 = mkEdge(0, 2, I, 100);
    const edge03 = mkEdge(0, 3, I, 100);
    const edge04 = mkEdge(0, 4, I, 100);
    const edge12 = mkEdge(1, 2, I, 100);
    const edge13 = mkEdge(1, 3, I, 100);
    const edge14 = mkEdge(1, 4, I, 100);
    const edge23 = mkEdge(2, 3, I, 100);
    const edge24 = mkEdge(2, 4, I, 100);
    const edge34 = mkEdge(3, 4, I, 100);
    const edge25 = mkEdge(2, 5, I, 80);
    const edge35 = mkEdge(3, 5, rotY((18 * Math.PI) / 180), 40);

    const edges = [
      badEdge01,
      edge02, edge03, edge04,
      edge12, edge13, edge14,
      edge23, edge24, edge34,
      edge25, edge35,
    ];
    const kept = pruneLoopInconsistentEdges(6, edges, (10 * Math.PI) / 180);

    // badEdge01 must be pruned because its median triangle error is 30° and nodes 0,1 stay connected.
    expect(kept.includes(badEdge01)).toBe(false);
    // Consistent core clique edges survive.
    for (const good of [edge02, edge03, edge04, edge12, edge13, edge14, edge23, edge24, edge34]) {
      expect(kept.includes(good)).toBe(true);
    }
    // Node 5 must remain connected via its higher-weight edge (connectivity protection).
    expect(kept.includes(edge25)).toBe(true);
    expect(kept.filter((e) => e.idxA === 5 || e.idxB === 5).length).toBe(1);
  });

  it('pruneLoopInconsistentEdges restores a bridge edge between disconnected cliques while pruning bad intra-clique cycles', () => {
    const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const t = new Float64Array([1, 0, 0]);
    const emptyInl = new Uint32Array(0);
    const mkEdge = (idxA: number, idxB: number, R_ab: Float64Array, weight: number): VerifiedPairRelPose => ({
      idxA,
      idxB,
      R_ab,
      t_ab: t,
      inliers: emptyInl,
      weight,
      cheiralityScore: 1,
    });

    // Clique A: 5-node clique 0,1,2,3,4 (all edges I except badCycle01 rotated by 30° -> pruned, not restored).
    // With 5 nodes, good edges touching 0 or 1 have triangle errs [0, 0, 30] (median 0° <= 10°).
    const badCycle01 = mkEdge(0, 1, rotY((30 * Math.PI) / 180), 50);
    const a02 = mkEdge(0, 2, I, 100);
    const a03 = mkEdge(0, 3, I, 100);
    const a04 = mkEdge(0, 4, I, 100);
    const a12 = mkEdge(1, 2, I, 100);
    const a13 = mkEdge(1, 3, I, 100);
    const a14 = mkEdge(1, 4, I, 100);
    const a23 = mkEdge(2, 3, I, 100);
    const a24 = mkEdge(2, 4, I, 100);
    const a34 = mkEdge(3, 4, I, 100);

    // Clique B: 4-node clique 5,6,7,8 (all edges I, every node has degree >= 3).
    // b56 participates in triangles (5,6,7) 0°, (5,6,8) 0°, and (2,5,6) 18° (median 0° <= 10°).
    const b56 = mkEdge(5, 6, I, 100);
    const b57 = mkEdge(5, 7, I, 100);
    const b58 = mkEdge(5, 8, I, 100);
    const b67 = mkEdge(6, 7, I, 100);
    const b68 = mkEdge(6, 8, I, 100);
    const b78 = mkEdge(7, 8, I, 100);

    // Bridge edges between clique A and clique B forming triangles (2,3,5) and (2,5,6)
    // whose median loop error is 18° (> 10° pruned, <= 30° fallback tier).
    // Even though every node already has degree >= 3, Union-Find must restore ONE bridge.
    const bridge25 = mkEdge(2, 5, rotY((18 * Math.PI) / 180), 90);
    const bridge35 = mkEdge(3, 5, I, 60);
    const bridge26 = mkEdge(2, 6, I, 40);

    const edges = [
      badCycle01, a02, a03, a04, a12, a13, a14, a23, a24, a34,
      b56, b57, b58, b67, b68, b78,
      bridge25, bridge35, bridge26,
    ];
    const kept = pruneLoopInconsistentEdges(9, edges, (10 * Math.PI) / 180);

    // Bad intra-clique cycle edge stays pruned.
    expect(kept.includes(badCycle01)).toBe(false);
    // All consistent clique edges survive.
    for (const good of [a02, a03, a04, a12, a13, a14, a23, a24, a34, b56, b57, b58, b67, b68, b78]) {
      expect(kept.includes(good)).toBe(true);
    }
    // Exactly one bridge edge is restored to reconnect clique A and clique B.
    const bridgesKept = [bridge25, bridge35, bridge26].filter((e) => kept.includes(e));
    expect(bridgesKept.length).toBe(1);
    expect(bridgesKept[0]).toBe(bridge25);
  });

  it('produces non-zero quantized fine-stage G2 epipolar gradients and reduces residual', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const wgsl = readFileSync(resolve(__dirname, 'globalSfm.wgsl'), 'utf8');

    // Verify P0 shader invariants directly.
    expect(wgsl).toContain('let u = r * invD;');
    expect(wgsl).toContain('let dLdr = w * u * inverseSqrt(1.0 + u * u);');
    expect(wgsl).toContain('if (abs(apq) <= 1e-11) { continue; }');
    expect(wgsl).toContain('triObsData: array<vec2f>;');
    const dfIdx = wgsl.indexOf('let df = dot(rayFar, ray);');
    const rfIdx = wgsl.indexOf('rayFar = ray;', wgsl.indexOf('if (d0 < minDot)'));
    expect(dfIdx).toBeGreaterThan(-1);
    expect(rfIdx).toBeGreaterThan(dfIdx);

    // Numeric verification of fine-stage G2 (delta = 0.004, w = 1/96, GRAD_SCALE_EPI = 32768).
    const GRAD_SCALE_EPI = 32768.0;
    const delta = 0.004;
    const w = 1 / 96;
    const r = 0.001;
    const invD = 1 / delta;
    const u = r * invD;

    // Old unnormalized Pseudo-Huber derivative quantized to 0 at fine stage.
    const oldGrad = w * r / Math.sqrt(1 + u * u);
    expect(Math.round(oldGrad * GRAD_SCALE_EPI)).toBe(0);

    // New delta-normalized Pseudo-Huber derivative produces crisp non-zero quantized gradient.
    const newGrad = w * u / Math.sqrt(1 + u * u);
    const qGrad = Math.round(newGrad * GRAD_SCALE_EPI);
    expect(Math.abs(qGrad)).toBeGreaterThan(50);

    // Descent step reduces |r| cleanly.
    const dequant = qGrad / GRAD_SCALE_EPI;
    const rNext = r - 0.05 * dequant;
    expect(Math.abs(rNext)).toBeLessThan(Math.abs(r));
  });

  it('pruneLoopInconsistentEdges uses active spanning-forest minimum on sparse subgraphs', () => {
    const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const t = new Float64Array([1, 0, 0]);
    const emptyInl = new Uint32Array(0);
    const mkEdge = (idxA: number, idxB: number, R_ab: Float64Array, weight: number): VerifiedPairRelPose => ({
      idxA,
      idxB,
      R_ab,
      t_ab: t,
      inliers: emptyInl,
      weight,
      cheiralityScore: 1,
    });

    // Only nodes 0..4 are active inside a 20-image dataset; bad01 must still be pruned
    // because activeNodes - activeComponents = 4, not numImages - 1 = 19.
    const bad01 = mkEdge(0, 1, rotY((30 * Math.PI) / 180), 50);
    const e02 = mkEdge(0, 2, I, 100);
    const e03 = mkEdge(0, 3, I, 100);
    const e04 = mkEdge(0, 4, I, 100);
    const e12 = mkEdge(1, 2, I, 100);
    const e13 = mkEdge(1, 3, I, 100);
    const e14 = mkEdge(1, 4, I, 100);
    const e23 = mkEdge(2, 3, I, 100);
    const e24 = mkEdge(2, 4, I, 100);
    const e34 = mkEdge(3, 4, I, 100);
    const kept = pruneLoopInconsistentEdges(
      20,
      [bad01, e02, e03, e04, e12, e13, e14, e23, e24, e34],
      (10 * Math.PI) / 180,
    );
    expect(kept.includes(bad01)).toBe(false);
    expect(kept.length).toBe(9);
  });

  it('extractSelfCalDistortion avoids sensorId collision across landscape and portrait groups', () => {
    const images: GlobalSfmImageInput[] = [
      { uuid: 'land', width: 4000, height: 3000, focalPriorPx: 3000, cx: 2000, cy: 1500, sensorId: 's1', cameraGroupKey: 's1:4000x3000', xy: new Float32Array(0) },
      { uuid: 'port', width: 3000, height: 4000, focalPriorPx: 3000, cx: 1500, cy: 2000, sensorId: 's1', cameraGroupKey: 's1:3000x4000', xy: new Float32Array(0) },
    ];
    const grouped = buildCameraGroups(images, 'auto');
    expect(grouped.numCameras).toBe(2);

    const state = {
      numCameras: 2,
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL]),
      cameraParams: new Float64Array([
        3000, 2000, 1500, -0.05, 0, 0, 0, 0, 0, 0, 0, 0,
        3000, 1500, 2000, 0.08, 0, 0, 0, 0, 0, 0, 0, 0,
      ]),
      registered: new Uint8Array([1, 1]),
      imageUuids: ['land', 'port'],
    } as unknown as KeystoneSceneState;

    const rows = extractSelfCalDistortion(state, grouped.camMeta);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.imageUuid === 'land')?.k1).toBe(-0.05);
    expect(rows.find((r) => r.imageUuid === 'port')?.k1).toBe(0.08);
    expect(rows.find((r) => r.imageUuid === 'land')?.cameraGroupKey).toBe('s1:4000x3000');
    expect(rows.find((r) => r.imageUuid === 'port')?.cameraGroupKey).toBe('s1:3000x4000');
  });

  it('pruneAndComputeReprojStats clears dangling state.pointOf entries for newly killed points', () => {
    const numImages = 2;
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const state = {
      numCameras: 1,
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE]),
      cameraParams: new Float64Array([500, 320, 240, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
      numImages,
      imageCamera: new Int32Array([0, 0]),
      registered: new Uint8Array([1, 1]),
      rotation: new Float64Array([...I, ...I]),
      translation: new Float64Array([0, 0, 0, -1, 0, 0]),
      numKeypoints: 2,
      imageOffset: new Int32Array([0, 1, 2]),
      imageOf: new Int32Array([0, 1]),
      // kp 0 is an exact inlier; kp 1 is far away (pruned) -> point 0 drops to 1 obs -> killed!
      xy: new Float64Array([320, 240, 9999, 9999]),
      pointOf: new Int32Array([0, 0]),
      pointCount: 1,
      xyz: new Float64Array([0, 0, 10]),
      alive: new Uint8Array([1]),
    } as unknown as KeystoneSceneState;

    const stats = pruneAndComputeReprojStats(state, 4.0, true);
    expect(stats.livePoints).toBe(0);
    expect(state.alive[0]).toBe(0);
    expect(state.pointOf[0]).toBe(-1);
    expect(state.pointOf[1]).toBe(-1);
  });

  it('buildTracks drops observations where undistortFn fails to converge', () => {
    const xy = new Float32Array([100, 100, 200, 200]);
    const images: GlobalSfmImageInput[] = [
      { uuid: 'a', width: 640, height: 480, focalPriorPx: 500, cx: 320, cy: 240, xy },
      { uuid: 'b', width: 640, height: 480, focalPriorPx: 500, cx: 320, cy: 240, xy },
      { uuid: 'c', width: 640, height: 480, focalPriorPx: 500, cx: 320, cy: 240, xy },
    ];
    const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const t = new Float64Array([1, 0, 0]);
    const edges: VerifiedPairRelPose[] = [
      { idxA: 0, idxB: 1, R_ab: I, t_ab: t, inliers: new Uint32Array([0, 0]), weight: 1, cheiralityScore: 1 },
      { idxA: 1, idxB: 2, R_ab: I, t_ab: t, inliers: new Uint32Array([0, 0]), weight: 1, cheiralityScore: 1 },
    ];
    const tracks = buildTracks(
      images,
      edges,
      new Float64Array([500, 500, 500]),
      new Uint8Array([1, 1, 1]),
      100,
      (imgIdx, u, v) => (imgIdx === 1 ? null : [(u - 320) / 500, (v - 240) / 500]),
    );
    expect(tracks.numTracks).toBe(1);
    expect(tracks.numObs).toBe(2);
    expect(Array.from(tracks.obsImg).sort()).toEqual([0, 2]);
  });

  it('pruneLoopInconsistentEdges never restores >22° bridges and catches bad 4-cycle shortcuts', () => {
    const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const t = new Float64Array([1, 0, 0]);
    const mkEdge = (idxA: number, idxB: number, R_ab: Float64Array, weight: number, nInl = 0): VerifiedPairRelPose => ({
      idxA,
      idxB,
      R_ab,
      t_ab: t,
      inliers: new Uint32Array(nInl * 2),
      weight,
      cheiralityScore: 0.9,
    });

    // 4-cycle: 0-1-2-3 all identity, shortcut (0,3) has 147° error and tri.count === 0.
    const e01 = mkEdge(0, 1, I, 100);
    const e12 = mkEdge(1, 2, I, 100);
    const e23 = mkEdge(2, 3, I, 100);
    const badShortcut = mkEdge(0, 3, rotY((147 * Math.PI) / 180), 40, 20);
    const kept4 = pruneLoopInconsistentEdges(4, [e01, e12, e23, badShortcut], (10 * Math.PI) / 180);
    expect(kept4.includes(badShortcut)).toBe(false);
    expect(kept4.length).toBe(3);

    // Two cliques connected only by a 165° corrupted bridge (must NOT be restored by Kruskal guard).
    const cA = [mkEdge(0, 1, I, 100), mkEdge(1, 2, I, 100), mkEdge(0, 2, I, 100)];
    const cB = [mkEdge(3, 4, I, 100), mkEdge(4, 5, I, 100), mkEdge(3, 5, I, 100)];
    const badBridge = mkEdge(2, 3, rotY((165 * Math.PI) / 180), 50, 18);
    const keptSplit = pruneLoopInconsistentEdges(6, [...cA, ...cB, badBridge], (10 * Math.PI) / 180);
    expect(keptSplit.includes(badBridge)).toBe(false);
    expect(keptSplit.length).toBe(6);
  });

  it('enforceCovisibilityComponent splits disconnected 3D sub-clouds to the largest component', () => {
    const numImages = 5;
    // Component A: {0, 1, 2} share 4 points; Component B: {3, 4} share 4 points (0 shared across A-B).
    const pointCount = 8;
    const obsList: Array<{ img: number; pt: number }> = [];
    for (let p = 0; p < 4; p++) {
      obsList.push({ img: 0, pt: p }, { img: 1, pt: p }, { img: 2, pt: p });
    }
    for (let p = 4; p < 8; p++) {
      obsList.push({ img: 3, pt: p }, { img: 4, pt: p });
    }
    const imageOffset = new Int32Array(numImages + 1);
    const imageOf = new Int32Array(obsList.length);
    const pointOf = new Int32Array(obsList.length);
    let cursor = 0;
    for (let img = 0; img < numImages; img++) {
      imageOffset[img] = cursor;
      for (const o of obsList) {
        if (o.img === img) {
          imageOf[cursor] = o.img;
          pointOf[cursor] = o.pt;
          cursor += 1;
        }
      }
    }
    imageOffset[numImages] = cursor;
    const state = {
      numImages,
      imageOffset,
      imageOf,
      pointOf,
      numKeypoints: obsList.length,
      registered: new Uint8Array(numImages).fill(1),
      component: new Int32Array(numImages),
      pointCount,
      alive: new Uint8Array(pointCount).fill(1),
    } as unknown as KeystoneSceneState;

    const res = enforceCovisibilityComponent(state, 3, 3);
    expect(res.components.length).toBe(2);
    expect(res.demoted).toBe(2);
    expect(Array.from(state.registered)).toEqual([1, 1, 1, 0, 0]);
    expect([0, 1, 2].includes(res.anchorIdx)).toBe(true);
    expect(Array.from(state.alive)).toEqual([1, 1, 1, 1, 0, 0, 0, 0]);
  });

  it('pruneLowParallaxPoints kills <2° 2-view points while retaining well-triangulated points', () => {
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const state = {
      numImages: 2,
      registered: new Uint8Array([1, 1]),
      rotation: new Float64Array([...I, ...I]),
      // Camera 0 at (0,0,0), Camera 1 at (1,0,0).
      translation: new Float64Array([0, 0, 0, -1, 0, 0]),
      pointCount: 2,
      // Point 0 at z=200 (parallax ~0.29° < 2° -> killed); Point 1 at z=5 (parallax ~11.4° -> kept).
      xyz: new Float64Array([0, 0, 200, 0.5, 0, 5]),
      alive: new Uint8Array([1, 1]),
      numKeypoints: 4,
      imageOf: new Int32Array([0, 1, 0, 1]),
      pointOf: new Int32Array([0, 0, 1, 1]),
    } as unknown as KeystoneSceneState;

    const killed = pruneLowParallaxPoints(state, 2.0, 1.2);
    expect(killed).toBe(1);
    expect(Array.from(state.alive)).toEqual([0, 1]);
    expect(Array.from(state.pointOf)).toEqual([-1, -1, 1, 1]);
  });

  it('evaluateGlobalSfmQualityGate enforces covisibility and pose-graph agreement, and counts secondary models', () => {
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 24,
        largestComponent: 24,
        totalImages: 24,
        points3D: 2000,
        medianReprojPx: 0.2,
        meanReprojPx: 0.3,
        allFinite: true,
        covisComponents: 2,
      }).accepted,
    ).toBe(false);

    expect(
      evaluateGlobalSfmQualityGate({
        registered: 24,
        largestComponent: 24,
        totalImages: 24,
        points3D: 2000,
        medianReprojPx: 0.2,
        meanReprojPx: 0.3,
        allFinite: true,
        covisComponents: 1,
        medianEdgeRotErrDeg: 8.5,
        edgeAgreementFrac: 0.9,
        checkedEdges: 20,
      }).accepted,
    ).toBe(false);

    expect(
      evaluateGlobalSfmQualityGate({
        registered: 24,
        largestComponent: 24,
        totalImages: 24,
        points3D: 2000,
        medianReprojPx: 0.2,
        meanReprojPx: 0.3,
        allFinite: true,
        covisComponents: 1,
        medianEdgeRotErrDeg: 1.0,
        edgeAgreementFrac: 0.6,
        checkedEdges: 20,
      }).accepted,
    ).toBe(false);

    // 44 primary + 20 secondary = 64/64 passes the 70% total-image gate.
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 44,
        largestComponent: 44,
        totalImages: 64,
        totalRegisteredWithSecondary: 64,
        points3D: 4000,
        medianReprojPx: 0.2,
        meanReprojPx: 0.35,
        allFinite: true,
        covisComponents: 1,
        medianEdgeRotErrDeg: 0.4,
        edgeAgreementFrac: 0.99,
        checkedEdges: 100,
      }).accepted,
    ).toBe(true);
  });

  it('pruneLoopInconsistentEdges iteratively peels weak corrupted neighbors and vets unverified bridges by inlier count', () => {
    const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const t = new Float64Array([1, 0, 0]);
    const mkEdge = (
      idxA: number,
      idxB: number,
      R_ab: Float64Array,
      weight: number,
      nInl = 0,
      cheiralityScore = 0.9,
    ): VerifiedPairRelPose => ({
      idxA,
      idxB,
      R_ab,
      t_ab: t,
      inliers: new Uint32Array(nInl * 2),
      weight,
      cheiralityScore,
    });

    // Edge (0,1) is strong & exact (weight 250, I), sharing:
    //   - 1 strong exact triangle through node 2 (weights 200, 200, I)
    //   - 2 weak corrupted triangles through nodes 3 and 4 (bad 30° edges of weight 25)
    // Single-shot unweighted median would see [0°, 30°, 30°] -> 30° and wrongly prune (0,1).
    // Iterative weighted peeling removes the weak bad edges first and keeps (0,1).
    const e01 = mkEdge(0, 1, I, 250);
    const e02 = mkEdge(0, 2, I, 200);
    const e12 = mkEdge(1, 2, I, 200);
    const e03 = mkEdge(0, 3, I, 100);
    const bad13 = mkEdge(1, 3, rotY((30 * Math.PI) / 180), 25);
    const e04 = mkEdge(0, 4, I, 100);
    const bad14 = mkEdge(1, 4, rotY((30 * Math.PI) / 180), 25);
    // Also add 2->3 and 2->4 exact edges so bad13 and bad14 fail against multiple clean triangles.
    const e23 = mkEdge(2, 3, I, 150);
    const e24 = mkEdge(2, 4, I, 150);

    // Phase-2 unverified bridges (no triangles):
    //   - high-inlier bridge (node 5, 45 inl, cheir 0.70) -> kept
    //   - low-inlier bridge (node 6, 20 inl, cheir 0.70) -> hard-rejected
    const strongBridge = mkEdge(2, 5, I, 31.5, 45, 0.70);
    const weakBridge = mkEdge(2, 6, I, 14.0, 20, 0.70);

    const kept = pruneLoopInconsistentEdges(
      7,
      [e01, e02, e12, e03, bad13, e04, bad14, e23, e24, strongBridge, weakBridge],
      (10 * Math.PI) / 180,
    );

    expect(kept.includes(e01)).toBe(true);
    expect(kept.includes(bad13)).toBe(false);
    expect(kept.includes(bad14)).toBe(false);
    expect(kept.includes(strongBridge)).toBe(true);
    expect(kept.includes(weakBridge)).toBe(false);
  });

  it('Phase 3 Kruskal does not restore a weak <24-inlier bridge even if cycle error <= 22°', () => {
    const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const t = new Float64Array([1, 0, 0]);
    const mkEdge = (
      idxA: number,
      idxB: number,
      R_ab: Float64Array,
      weight: number,
      nInl = 0,
      cheiralityScore = 0.9,
    ): VerifiedPairRelPose => ({
      idxA,
      idxB,
      R_ab,
      t_ab: t,
      inliers: new Uint32Array(nInl * 2),
      weight,
      cheiralityScore,
    });

    // Two clean cliques connected by two bridges forming an 18° triangle (pruned in Phase 1,
    // eligible under the 22° cap in Phase 3), but only 18 inliers (< 24 bridge gate).
    const cA = [mkEdge(0, 1, I, 100), mkEdge(1, 2, I, 100), mkEdge(0, 2, I, 100)];
    const cB = [mkEdge(3, 4, I, 100), mkEdge(4, 5, I, 100), mkEdge(3, 5, I, 100)];
    const weakB1 = mkEdge(2, 3, rotY((18 * Math.PI) / 180), 16.2, 18, 0.9);
    const weakB2 = mkEdge(1, 3, I, 16.2, 18, 0.9);
    const kept = pruneLoopInconsistentEdges(6, [...cA, ...cB, weakB1, weakB2], (10 * Math.PI) / 180);
    expect(kept.includes(weakB1)).toBe(false);
    expect(kept.includes(weakB2)).toBe(false);
    expect(kept.length).toBe(6);
  });

  it('evaluateGlobalSfmQualityGate rejects shattered <50% primary even with secondary fragments summing to 100%', () => {
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 9,
        largestComponent: 9,
        totalImages: 24,
        totalRegisteredWithSecondary: 24,
        points3D: 1133,
        medianReprojPx: 0.16,
        meanReprojPx: 0.23,
        allFinite: true,
        covisComponents: 1,
        medianEdgeRotErrDeg: 0.5,
        edgeAgreementFrac: 1.0,
        checkedEdges: 12,
      }).accepted,
    ).toBe(false);

    // 44/64 primary (68.75% >= 50%) + 20 secondary = 64/64 total still passes.
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 44,
        largestComponent: 44,
        totalImages: 64,
        totalRegisteredWithSecondary: 64,
        points3D: 5305,
        medianReprojPx: 0.19,
        meanReprojPx: 0.31,
        allFinite: true,
        covisComponents: 1,
        medianEdgeRotErrDeg: 0.4,
        edgeAgreementFrac: 0.99,
        checkedEdges: 100,
      }).accepted,
    ).toBe(true);
  });

  it('computeDetectScaleFactor and evaluateGlobalSfmQualityGate scale pixel thresholds for downsampled detection', () => {
    const mkImg = (detectScale?: number): GlobalSfmImageInput => ({
      uuid: 'u',
      width: 4946,
      height: 3286,
      focalPriorPx: 4600,
      cx: 2472.5,
      cy: 1642.5,
      ...(detectScale !== undefined ? { detectScale } : {}),
      xy: new Float32Array(0),
    });
    expect(computeDetectScaleFactor([mkImg(undefined)])).toBe(1.0);
    expect(computeDetectScaleFactor([mkImg(1.0), mkImg(0.995)])).toBe(1.0);
    expect(computeDetectScaleFactor([mkImg(0.5), mkImg(0.5)])).toBeCloseTo(2.0, 6);
    expect(computeDetectScaleFactor([mkImg(0.1)])).toBe(4.0);

    expect(
      evaluateGlobalSfmQualityGate({
        registered: 48,
        largestComponent: 48,
        totalImages: 48,
        points3D: 5000,
        medianReprojPx: 3.1,
        meanReprojPx: 4.5,
        allFinite: true,
        reprojScaleFactor: 2.0,
      }).accepted,
    ).toBe(true);
    expect(
      evaluateGlobalSfmQualityGate({
        registered: 48,
        largestComponent: 48,
        totalImages: 48,
        points3D: 5000,
        medianReprojPx: 3.1,
        meanReprojPx: 4.5,
        allFinite: true,
        reprojScaleFactor: 1.0,
      }).accepted,
    ).toBe(false);
  });

  it('demoteWeakCameras audit catches bogus 2-view rotation/spatial outliers while preserving good 2-view cameras', () => {
    // 10 cameras: 0..7 clean ring with 3+-view points, 8 = good 2-view camera (0.3° edge err),
    // 9 = bad 2-view rotation outlier (12° edge err, 0 multi-view obs),
    // 10 = bad 2-view spatial outlier (at 220% radius, 0° edge err, 0 multi-view obs).
    const numImages = 11;
    const obsClean = 40;
    const obsGood2v = 40;
    const obsRotOutlier = 30;
    const obsSpatOutlier = 30;
    const counts = [
      obsClean, obsClean, obsClean, obsClean, obsClean, obsClean, obsClean, obsClean,
      obsGood2v, obsRotOutlier, obsSpatOutlier,
    ];
    const imageOffset = new Int32Array(numImages + 1);
    for (let i = 0; i < numImages; i++) imageOffset[i + 1] = imageOffset[i] + counts[i];
    const numKeypoints = imageOffset[numImages];

    // 40 shared 3+-view points for cams 0..7 + 40 2-view pts (cam0,cam8) + 30 (cam1,cam9) + 30 (cam2,cam10)
    const ptCount = 40 + 40 + 30 + 30;
    const xyz = new Float64Array(ptCount * 3);
    const xy = new Float64Array(numKeypoints * 2);
    const imageOf = new Int32Array(numKeypoints);
    const pointOf = new Int32Array(numKeypoints);

    const f = 580, cx = 309, cy = 205.5;
    const rotation = new Float64Array(numImages * 9);
    const translation = new Float64Array(numImages * 3);
    for (let i = 0; i < numImages; i++) {
      const R = i === 9 ? rotY((12 * Math.PI) / 180) : rotY(0);
      rotation.set(R, i * 9);
      let C: [number, number, number] = [i * 0.2, 0, 0];
      if (i === 8) C = [0.1, 0, 0];
      if (i === 9) C = [0.2, 0, 0];
      if (i === 10) C = [50, 0, 0]; // huge spatial outlier relative to medNN=0.2, p90≈1.4
      translation[i * 3] = -(R[0] * C[0] + R[1] * C[1] + R[2] * C[2]);
      translation[i * 3 + 1] = -(R[3] * C[0] + R[4] * C[1] + R[5] * C[2]);
      translation[i * 3 + 2] = -(R[6] * C[0] + R[7] * C[1] + R[8] * C[2]);
    }

    const proj = (img: number, p: number) => {
      const [u, v] = projectPoint(
        rotation.subarray(img * 9, img * 9 + 9),
        translation.subarray(img * 3, img * 3 + 3),
        [xyz[p * 3], xyz[p * 3 + 1], xyz[p * 3 + 2]],
        f, cx, cy,
      );
      return [u, v];
    };

    for (let p = 0; p < 40; p++) {
      xyz[p * 3] = (p - 20) * 0.1;
      xyz[p * 3 + 1] = 0;
      xyz[p * 3 + 2] = 6;
    }
    for (let i = 0; i < 8; i++) {
      for (let k = 0; k < 40; k++) {
        const kp = imageOffset[i] + k;
        imageOf[kp] = i;
        pointOf[kp] = k;
        const [u, v] = proj(i, k);
        xy[kp * 2] = u; xy[kp * 2 + 1] = v;
      }
    }
    // Cam 8 good 2-view (linked to cam 0 via points 40..79)
    for (let k = 0; k < 40; k++) {
      const p = 40 + k;
      xyz[p * 3] = (k - 20) * 0.05;
      xyz[p * 3 + 1] = 0.2;
      xyz[p * 3 + 2] = 6;
      const kp = imageOffset[8] + k;
      imageOf[kp] = 8;
      pointOf[kp] = p;
      const [u, v] = proj(8, p);
      xy[kp * 2] = u; xy[kp * 2 + 1] = v;
    }
    // Cam 9 bogus 2-view (self-consistent low reproj err, 12° edge rot err)
    for (let k = 0; k < 30; k++) {
      const p = 80 + k;
      xyz[p * 3] = (k - 15) * 0.05;
      xyz[p * 3 + 1] = -0.2;
      xyz[p * 3 + 2] = 6;
      const kp = imageOffset[9] + k;
      imageOf[kp] = 9;
      pointOf[kp] = p;
      const [u, v] = proj(9, p);
      xy[kp * 2] = u; xy[kp * 2 + 1] = v;
    }
    // Cam 10 bogus 2-view (self-consistent low reproj err, 50m away)
    for (let k = 0; k < 30; k++) {
      const p = 110 + k;
      xyz[p * 3] = 50 + (k - 15) * 0.05;
      xyz[p * 3 + 1] = 0;
      xyz[p * 3 + 2] = 6;
      const kp = imageOffset[10] + k;
      imageOf[kp] = 10;
      pointOf[kp] = p;
      const [u, v] = proj(10, p);
      xy[kp * 2] = u; xy[kp * 2 + 1] = v;
    }

    const cameraParams = new Float64Array(CAMERA_PARAM_STRIDE);
    cameraParams[0] = f; cameraParams[1] = cx; cameraParams[2] = cy;

    const state = {
      numCameras: 1,
      cameraIds: new Int32Array([1]),
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE]),
      cameraColmapModelId: new Int32Array([0]),
      cameraWidth: new Int32Array([618]),
      cameraHeight: new Int32Array([411]),
      cameraParams,
      initialParams: new Float64Array(cameraParams),
      numImages,
      imageIds: Int32Array.from({ length: numImages }, (_, i) => i + 1),
      imageNames: Array.from({ length: numImages }, (_, i) => `i${i}`),
      imageUuids: Array.from({ length: numImages }, (_, i) => `u${i}`),
      imageCamera: new Int32Array(numImages),
      registered: new Uint8Array(numImages).fill(1),
      rotation,
      translation,
      component: new Int32Array(numImages),
      imageOffset,
      numKeypoints,
      xy,
      imageOf,
      pointOf,
      rays: new Float64Array(numKeypoints * 3),
      raysDirty: true,
      corrPtr: new Int32Array(numKeypoints + 1),
      corrTarget: new Int32Array(0),
      pairImages: new Int32Array(0),
      matchPtr: new Int32Array(1),
      matchKpA: new Int32Array(0),
      matchKpB: new Int32Array(0),
      pointCount: ptCount,
      xyz,
      rgb: new Uint8Array(ptCount * 3),
      hasColor: new Uint8Array(ptCount),
      alive: new Uint8Array(ptCount).fill(1),
      pixelCenterOffset: 0,
      maxAngleErrorRad: 0.03,
      minTriangulationAngleRad: 0.02,
      maxReprojectionErrorPx: 4,
    } as KeystoneSceneState;

    const edges: VerifiedPairRelPose[] = [
      // Good 2-view cam 8 matches cam 0 within 0.3°
      {
        idxA: 0,
        idxB: 8,
        R_ab: rotY((0.3 * Math.PI) / 180),
        t_ab: new Float64Array([1, 0, 0]),
        inliers: new Uint32Array(0),
        weight: 50,
        cheiralityScore: 0.9,
      },
      // Bad 2-view cam 9 has true R_ab = I while solved R_9 = rotY(12°) -> 12° error!
      {
        idxA: 1,
        idxB: 9,
        R_ab: rotY(0),
        t_ab: new Float64Array([1, 0, 0]),
        inliers: new Uint32Array(0),
        weight: 50,
        cheiralityScore: 0.9,
      },
    ];

    const demoted = demoteWeakCameras(state, 0, 4.0, 12, 3.0, {
      edges,
      maxCamEdgeRotDeg: 5.0,
      checkSpatialOutliers: true,
    });
    expect(demoted).toBe(2);
    expect(state.registered[8]).toBe(1); // good 2-view end camera preserved!
    expect(state.registered[9]).toBe(0); // rotation outlier demoted!
    expect(state.registered[10]).toBe(0); // spatial outlier demoted!
  });

  it('rescueUnregisteredImages rejects a PnP pose violating edge rotation constraint while accepting consistent one', () => {
    const pts = makeScenePoints(30, 99).map(([x, y, z]) => [x, y, z + 6] as [number, number, number]);
    const f = 800, cx = 500, cy = 400;
    const trueR0 = rotY(0);
    const trueR1 = rotY(0.15);
    const trueT0 = new Float64Array([0, 0, 0]);
    const trueT1 = new Float64Array([-0.5, 0.1, 0]);

    const numImages = 2;
    const nPts = pts.length;
    const imageOffset = new Int32Array([0, nPts, nPts * 2]);
    const numKeypoints = nPts * 2;
    const xy = new Float64Array(numKeypoints * 2);
    const imageOf = new Int32Array(numKeypoints);
    const pointOf = new Int32Array(numKeypoints).fill(-1);
    const xyz = new Float64Array(nPts * 3);
    const inliers = new Uint32Array(nPts * 2);
    const imgs: GlobalSfmImageInput[] = [];
    for (let i = 0; i < nPts; i++) {
      xyz[i * 3] = pts[i][0]; xyz[i * 3 + 1] = pts[i][1]; xyz[i * 3 + 2] = pts[i][2];
      pointOf[i] = i;
      imageOf[i] = 0;
      imageOf[nPts + i] = 1;
      inliers[i * 2] = i;
      inliers[i * 2 + 1] = i;
      const [u0, v0] = projectPoint(trueR0, trueT0, pts[i], f, cx, cy);
      const [u1, v1] = projectPoint(trueR1, trueT1, pts[i], f, cx, cy);
      xy[i * 2] = u0; xy[i * 2 + 1] = v0;
      xy[(nPts + i) * 2] = u1; xy[(nPts + i) * 2 + 1] = v1;
    }
    for (let img = 0; img < 2; img++) {
      imgs.push({
        uuid: `u${img}`,
        width: 1000,
        height: 800,
        focalPriorPx: f,
        cx,
        cy,
        xy: Float32Array.from(xy.subarray(img * nPts * 2, (img + 1) * nPts * 2)),
      });
    }
    const cameraParams = new Float64Array(CAMERA_PARAM_STRIDE);
    cameraParams[0] = f; cameraParams[1] = cx; cameraParams[2] = cy;
    const makeState = () => ({
      numCameras: 1,
      cameraIds: new Int32Array([1]),
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE]),
      cameraColmapModelId: new Int32Array([0]),
      cameraWidth: new Int32Array([1000]),
      cameraHeight: new Int32Array([800]),
      cameraParams: new Float64Array(cameraParams),
      initialParams: new Float64Array(cameraParams),
      numImages,
      imageIds: new Int32Array([1, 2]),
      imageNames: ['i0', 'i1'],
      imageUuids: ['u0', 'u1'],
      imageCamera: new Int32Array([0, 0]),
      registered: new Uint8Array([1, 0]),
      rotation: new Float64Array([...trueR0, 1, 0, 0, 0, 1, 0, 0, 0, 1]),
      translation: new Float64Array([0, 0, 0, 0, 0, 0]),
      component: new Int32Array([0, -1]),
      imageOffset,
      numKeypoints,
      xy,
      imageOf,
      pointOf: new Int32Array(pointOf),
      rays: new Float64Array(numKeypoints * 3),
      raysDirty: true,
      corrPtr: new Int32Array(numKeypoints + 1),
      corrTarget: new Int32Array(0),
      pairImages: new Int32Array(0),
      matchPtr: new Int32Array(1),
      matchKpA: new Int32Array(0),
      matchKpB: new Int32Array(0),
      pointCount: nPts,
      xyz,
      rgb: new Uint8Array(nPts * 3),
      hasColor: new Uint8Array(nPts),
      alive: new Uint8Array(nPts).fill(1),
      pixelCenterOffset: 0,
      maxAngleErrorRad: 0.03,
      minTriangulationAngleRad: 0.02,
      maxReprojectionErrorPx: 4,
    } as KeystoneSceneState);

    const pairs: GlobalSfmPairInput[] = [{ idxA: 0, idxB: 1, F: [], inliers, inlierCount: nPts }];
    const badEdges: VerifiedPairRelPose[] = [{
      idxA: 0,
      idxB: 1,
      R_ab: rotY(0.15 + (25 * Math.PI) / 180), // 25° mismatch with true PnP pose
      t_ab: new Float64Array([1, 0, 0]),
      inliers: new Uint32Array(0),
      weight: nPts,
      cheiralityScore: 0.9,
    }];
    const goodEdges: VerifiedPairRelPose[] = [{
      idxA: 0,
      idxB: 1,
      R_ab: trueR1,
      t_ab: new Float64Array([1, 0, 0]),
      inliers: new Uint32Array(0),
      weight: nPts,
      cheiralityScore: 0.9,
    }];

    const stBad = makeState();
    expect(rescueUnregisteredImages(stBad, imgs, pairs, 4.0, badEdges)).toBe(0);
    expect(stBad.registered[1]).toBe(0);

    const stGood = makeState();
    expect(rescueUnregisteredImages(stGood, imgs, pairs, 4.0, goodEdges)).toBe(1);
    expect(stGood.registered[1]).toBe(1);
  });

  it('enforceMultiViewScaleComponent detaches 2-view-bridged multi-camera blocks while preserving 2-view leaf cameras', () => {
    // 7 registered cameras:
    // - Block A (0,1,2): share 10 3-view points (pts 0..9)
    // - Block B (3,4,5): share 10 3-view points (pts 10..19)
    // - 8 2-view-only bridge points between cam 2 and cam 3 (pts 20..27)
    // - 8 2-view-only leaf points between cam 0 and leaf cam 6 (pts 28..35)
    const numImages = 7;
    const obsByImg: number[][] = Array.from({ length: numImages }, () => []);
    const addObs = (img: number, pt: number) => obsByImg[img].push(pt);
    for (let p = 0; p < 10; p++) { addObs(0, p); addObs(1, p); addObs(2, p); }
    for (let p = 10; p < 20; p++) { addObs(3, p); addObs(4, p); addObs(5, p); }
    for (let p = 20; p < 28; p++) { addObs(2, p); addObs(3, p); }
    for (let p = 28; p < 36; p++) { addObs(0, p); addObs(6, p); }

    const imageOffset = new Int32Array(numImages + 1);
    for (let i = 0; i < numImages; i++) imageOffset[i + 1] = imageOffset[i] + obsByImg[i].length;
    const numKeypoints = imageOffset[numImages];
    const imageOf = new Int32Array(numKeypoints);
    const pointOf = new Int32Array(numKeypoints);
    let cursor = 0;
    for (let i = 0; i < numImages; i++) {
      for (const pt of obsByImg[i]) {
        imageOf[cursor] = i;
        pointOf[cursor] = pt;
        cursor += 1;
      }
    }
    const ptCount = 36;
    const state = {
      numCameras: 1,
      cameraIds: new Int32Array([1]),
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE]),
      cameraColmapModelId: new Int32Array([0]),
      cameraWidth: new Int32Array([640]),
      cameraHeight: new Int32Array([480]),
      cameraParams: new Float64Array(CAMERA_PARAM_STRIDE),
      initialParams: new Float64Array(CAMERA_PARAM_STRIDE),
      numImages,
      imageIds: Int32Array.from({ length: numImages }, (_, i) => i + 1),
      imageNames: Array.from({ length: numImages }, (_, i) => `i${i}`),
      imageUuids: Array.from({ length: numImages }, (_, i) => `u${i}`),
      imageCamera: new Int32Array(numImages),
      registered: new Uint8Array(numImages).fill(1),
      rotation: new Float64Array(numImages * 9),
      translation: new Float64Array(numImages * 3),
      component: new Int32Array(numImages),
      imageOffset,
      numKeypoints,
      xy: new Float64Array(numKeypoints * 2),
      imageOf,
      pointOf,
      rays: new Float64Array(numKeypoints * 3),
      raysDirty: true,
      corrPtr: new Int32Array(numKeypoints + 1),
      corrTarget: new Int32Array(0),
      pairImages: new Int32Array(0),
      matchPtr: new Int32Array(1),
      matchKpA: new Int32Array(0),
      matchKpB: new Int32Array(0),
      pointCount: ptCount,
      xyz: new Float64Array(ptCount * 3),
      rgb: new Uint8Array(ptCount * 3),
      hasColor: new Uint8Array(ptCount),
      alive: new Uint8Array(ptCount).fill(1),
      pixelCenterOffset: 0,
      maxAngleErrorRad: 0.03,
      minTriangulationAngleRad: 0.02,
      maxReprojectionErrorPx: 4,
    } as KeystoneSceneState;

    const res = enforceMultiViewScaleComponent(state, 0, 6);
    expect(res.multiCamComponents).toBe(1);
    expect(res.demoted).toBe(3);
    expect(Array.from(state.registered)).toEqual([1, 1, 1, 0, 0, 0, 1]); // Block A + leaf 6 kept; Block B demoted
  });

  it('evaluateGlobalSfmQualityGate rejects multiViewScaleComponents > 1 and accepts 1', () => {
    const base = {
      registered: 40,
      largestComponent: 40,
      totalImages: 40,
      points3D: 3000,
      medianReprojPx: 0.4,
      meanReprojPx: 0.6,
      allFinite: true,
      covisComponents: 1,
    };
    expect(evaluateGlobalSfmQualityGate({ ...base, multiViewScaleComponents: 2 }).accepted).toBe(false);
    expect(evaluateGlobalSfmQualityGate({ ...base, multiViewScaleComponents: 1 }).accepted).toBe(true);
  });

  it('clampFocalPx allows wide-angle lenses down to 0.30 * maxDim', () => {
    expect(clampFocalPx(200, 640, 360)).toBeCloseTo(200, 6);
    expect(clampFocalPx(100, 640, 360)).toBeCloseTo(192, 6);
    expect(clampFocalPx(240, 640, 360)).toBeCloseTo(240, 6);
    expect(clampFocalPx(3000, 640, 360)).toBeCloseTo(1920, 6);
  });

  it('searchGlobalFocalScale recovers a wide-angle lens and returns 1.0 on pure translation', () => {
    const w = 640;
    const h = 360;
    const cx = 319.5;
    const cy = 179.5;
    const trueF = 0.38 * w; // 243.2px (wide-angle!)
    const priorF = 1.2 * w; // 768px
    const pts = makeScenePoints(48, 77);

    // Wide-angle rotation-observable poses.
    const widePoses = [
      { R: rotY(0), t: new Float64Array([0, 0, 3.0]) },
      { R: rotY(-0.45), t: new Float64Array([0.9, 0.2, 2.8]) },
      { R: rotY(0.45), t: new Float64Array([-0.8, -0.2, 2.9]) },
      { R: rotY(0.25), t: new Float64Array([0.4, 0.6, 2.7]) },
    ];
    const wideImgs: GlobalSfmImageInput[] = widePoses.map((p, idx) => {
      const xy = new Float32Array(pts.length * 2);
      for (let i = 0; i < pts.length; i++) {
        const [u, v] = projectPoint(p.R, p.t, pts[i], trueF, cx, cy);
        xy[i * 2] = u;
        xy[i * 2 + 1] = v;
      }
      return { uuid: `w-${idx}`, width: w, height: h, focalPriorPx: priorF, cx, cy, xy };
    });
    const widePairs: GlobalSfmPairInput[] = [];
    for (let i = 0; i < widePoses.length; i++) {
      for (let j = i + 1; j < widePoses.length; j++) {
        const Rab = mul3x3(widePoses[j].R, transpose3(widePoses[i].R));
        const tRaw = new Float64Array([
          widePoses[j].t[0] - (Rab[0] * widePoses[i].t[0] + Rab[1] * widePoses[i].t[1] + Rab[2] * widePoses[i].t[2]),
          widePoses[j].t[1] - (Rab[3] * widePoses[i].t[0] + Rab[4] * widePoses[i].t[1] + Rab[5] * widePoses[i].t[2]),
          widePoses[j].t[2] - (Rab[6] * widePoses[i].t[0] + Rab[7] * widePoses[i].t[1] + Rab[8] * widePoses[i].t[2]),
        ]);
        const tLen = Math.hypot(tRaw[0], tRaw[1], tRaw[2]);
        tRaw[0] /= tLen; tRaw[1] /= tLen; tRaw[2] /= tLen;
        const F = buildFundamental(Rab, tRaw, trueF, cx, cy, trueF, cx, cy);
        const inliers = new Uint32Array(pts.length * 2);
        for (let k = 0; k < pts.length; k++) { inliers[k * 2] = k; inliers[k * 2 + 1] = k; }
        widePairs.push({ idxA: i, idxB: j, F, inliers, inlierCount: pts.length });
      }
    }
    const scale = searchGlobalFocalScale(wideImgs, widePairs);
    expect(Math.abs(priorF * scale - trueF) / trueF).toBeLessThan(0.06);

    // Pure-translation poses (R = I): symFrac ≈ 0, must return 1.0 instead of collapsing to 0.30.
    const transPoses = [
      { R: rotY(0), t: new Float64Array([0, 0, 5.0]) },
      { R: rotY(0), t: new Float64Array([0.1, 0, 4.9]) },
      { R: rotY(0), t: new Float64Array([0.2, 0, 4.8]) },
      { R: rotY(0), t: new Float64Array([0.3, 0, 4.7]) },
    ];
    const transImgs: GlobalSfmImageInput[] = transPoses.map((p, idx) => {
      const xy = new Float32Array(pts.length * 2);
      for (let i = 0; i < pts.length; i++) {
        const [u, v] = projectPoint(p.R, p.t, pts[i], 600, cx, cy);
        xy[i * 2] = u;
        xy[i * 2 + 1] = v;
      }
      return { uuid: `t-${idx}`, width: w, height: h, focalPriorPx: priorF, cx, cy, xy };
    });
    const transPairs: GlobalSfmPairInput[] = [];
    for (let i = 0; i < transPoses.length; i++) {
      for (let j = i + 1; j < transPoses.length; j++) {
        const Rab = rotY(0);
        const tRaw = new Float64Array([
          transPoses[j].t[0] - transPoses[i].t[0],
          transPoses[j].t[1] - transPoses[i].t[1],
          transPoses[j].t[2] - transPoses[i].t[2],
        ]);
        const tLen = Math.hypot(tRaw[0], tRaw[1], tRaw[2]);
        tRaw[0] /= tLen; tRaw[1] /= tLen; tRaw[2] /= tLen;
        const F = buildFundamental(Rab, tRaw, 600, cx, cy, 600, cx, cy);
        const inliers = new Uint32Array(pts.length * 2);
        for (let k = 0; k < pts.length; k++) { inliers[k * 2] = k; inliers[k * 2 + 1] = k; }
        transPairs.push({ idxA: i, idxB: j, F, inliers, inlierCount: pts.length });
      }
    }
    expect(searchGlobalFocalScale(transImgs, transPairs)).toBe(1.0);
  });

  it('decomposeEssentialAndCheirality reports medianParallaxDeg and ignores low-parallax outliers', () => {
    const f = 500;
    const cx = 320;
    const cy = 240;
    const RA = rotY(0);
    const tA = new Float64Array([0, 0, 5]);
    const RB = rotY(0);
    const tB = new Float64Array([1.0, 0, 5]);
    const Rab = rotY(0);
    const tabUnit = new Float64Array([1, 0, 0]);
    const nearPts = makeScenePoints(16, 99);
    // Add 16 very distant points (~0.15° parallax) with flipped sign noise.
    const allPts: Array<[number, number, number]> = [...nearPts];
    for (let i = 0; i < 16; i++) {
      allPts.push([(i - 8) * 10, (i % 4) * 10, 380]);
    }
    const xyA = new Float32Array(allPts.length * 2);
    const xyB = new Float32Array(allPts.length * 2);
    const inliers = new Uint32Array(allPts.length * 2);
    for (let i = 0; i < allPts.length; i++) {
      const [ua, va] = projectPoint(RA, tA, allPts[i], f, cx, cy);
      const [ub, vb] = projectPoint(RB, tB, allPts[i], f, cx, cy);
      xyA[i * 2] = ua; xyA[i * 2 + 1] = va;
      xyB[i * 2] = ub + (i >= 16 ? 1.5 : 0); // push low-parallax distant points across infinity
      xyB[i * 2 + 1] = vb;
      inliers[i * 2] = i; inliers[i * 2 + 1] = i;
    }
    const F = buildFundamental(Rab, tabUnit, f, cx, cy, f, cx, cy);
    const E = fundamentalToEssential(F, f, cx, cy, f, cx, cy);
    const res = decomposeEssentialAndCheirality(E, xyA, xyB, inliers, f, cx, cy, f, cx, cy);
    expect(res).not.toBeNull();
    expect(res!.cheiralityScore).toBeGreaterThan(0.95);
    expect(res!.medianParallaxDeg).toBeGreaterThan(5.0);
  });

  it('hasExcessiveDistortionOrFocalRunaway and quality gate reject runaway distortion and folded baselines', () => {
    const state = {
      numCameras: 1,
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL]),
      cameraWidth: new Int32Array([640]),
      cameraHeight: new Int32Array([360]),
      cameraParams: new Float64Array(CAMERA_PARAM_STRIDE),
      numImages: 1,
      imageCamera: new Int32Array([0]),
      registered: new Uint8Array([1]),
    } as KeystoneSceneState;
    state.cameraParams[0] = 1375;
    state.cameraParams[1] = 320;
    state.cameraParams[2] = 180;
    state.cameraParams[3] = 0.99;
    expect(hasExcessiveDistortionOrFocalRunaway(state, new Float64Array([491]), 0.65)).toBe(true);

    state.cameraParams[0] = 380;
    state.cameraParams[3] = -0.04;
    expect(hasExcessiveDistortionOrFocalRunaway(state, new Float64Array([390]), 0.65)).toBe(false);

    const base = {
      registered: 40,
      largestComponent: 40,
      totalImages: 40,
      points3D: 3000,
      medianReprojPx: 0.4,
      meanReprojPx: 0.6,
      allFinite: true,
      covisComponents: 1,
      multiViewScaleComponents: 1,
    };
    expect(evaluateGlobalSfmQualityGate({ ...base, hasBogusIntrinsics: true }).accepted).toBe(false);
    expect(evaluateGlobalSfmQualityGate({ ...base, wideBaselineChecked: 20, baselineAgreementFrac: 0.4 }).accepted).toBe(false);
    expect(evaluateGlobalSfmQualityGate({ ...base, wideBaselineChecked: 20, baselineAgreementFrac: 0.85 }).accepted).toBe(true);
  });

  it('estimateSchurOuterBlocks computes exact sum k(k+1)/2 for alive registered points', () => {
    const state = {
      pointCount: 3,
      alive: new Uint8Array([1, 0, 1]),
      numKeypoints: 8,
      pointOf: new Int32Array([0, 0, 0, 1, 1, 2, 2, 2]),
      imageOf: new Int32Array([0, 1, 2, 0, 1, 0, 1, 3]),
      registered: new Uint8Array([1, 1, 1, 0]),
    } as KeystoneSceneState;
    // pt 0: 3 registered obs -> 3*4/2 = 6; pt 1: dead; pt 2: 2 registered obs -> 2*3/2 = 3; total = 9.
    expect(estimateSchurOuterBlocks(state)).toBe(9);
  });

  it('searchGlobalFocalScale returns 1.0 when SV residual decreases monotonically to boundary', () => {
    const w = 640;
    const h = 360;
    const cx = 319.5;
    const cy = 179.5;
    const trueF = 600;
    const priorF = 768;
    const pts = makeScenePoints(40, 202);
    // Tiny rotation + forward translation with realistic pixel quantization noise.
    const poses = [
      { R: rotY(0), t: new Float64Array([0, 0, 8.0]) },
      { R: rotY(0.025), t: new Float64Array([0.05, 0.01, 7.6]) },
      { R: rotY(0.05), t: new Float64Array([0.1, 0.02, 7.2]) },
      { R: rotY(0.075), t: new Float64Array([0.15, 0.03, 6.8]) },
    ];
    const imgs: GlobalSfmImageInput[] = poses.map((p, idx) => {
      const xy = new Float32Array(pts.length * 2);
      for (let i = 0; i < pts.length; i++) {
        const [u, v] = projectPoint(p.R, p.t, pts[i], trueF, cx, cy);
        xy[i * 2] = u;
        xy[i * 2 + 1] = v;
      }
      return { uuid: `m-${idx}`, width: w, height: h, focalPriorPx: priorF, cx, cy, xy };
    });
    // Construct F with a slight systematic bias consistent with unobservable small-rotation skew collapse.
    const pairs: GlobalSfmPairInput[] = [];
    for (let i = 0; i < poses.length; i++) {
      for (let j = i + 1; j < poses.length; j++) {
        const Rab = rotY(0.03 * (j - i));
        const tRaw = new Float64Array([0.05, 0, -1]);
        const tLen = Math.hypot(tRaw[0], tRaw[1], tRaw[2]);
        tRaw[0] /= tLen; tRaw[1] /= tLen; tRaw[2] /= tLen;
        // Build F using a true focal below the 0.28 * priorF floor so curve strictly descends to boundary 0.28.
        const F = buildFundamental(Rab, tRaw, 150, cx, cy, 150, cx, cy);
        const inliers = new Uint32Array(pts.length * 2);
        for (let k = 0; k < pts.length; k++) { inliers[k * 2] = k; inliers[k * 2 + 1] = k; }
        pairs.push({ idxA: i, idxB: j, F, inliers, inlierCount: pts.length });
      }
    }
    expect(searchGlobalFocalScale(imgs, pairs)).toBe(1.0);
  });

  it('bundleAdjust with maxObsPerPoint converges on long-track scenes without mutating pointOf', () => {
    const numImages = 10;
    const numPts = 18;
    const f = 500;
    const cx = 320;
    const cy = 240;
    const pts = makeScenePoints(numPts, 313);
    const trueR: Float64Array[] = [];
    const trueT: Float64Array[] = [];
    for (let i = 0; i < numImages; i++) {
      trueR.push(rotY((i - 4.5) * 0.08));
      trueT.push(new Float64Array([(i - 4.5) * 0.25, (i % 2) * 0.05, 6.0]));
    }
    const imageOffset = new Int32Array(numImages + 1);
    const numKeypoints = numImages * numPts;
    const xy = new Float64Array(numKeypoints * 2);
    const imageOf = new Int32Array(numKeypoints);
    const pointOf = new Int32Array(numKeypoints);
    for (let i = 0; i < numImages; i++) {
      imageOffset[i] = i * numPts;
      for (let p = 0; p < numPts; p++) {
        const kp = i * numPts + p;
        const [u, v] = projectPoint(trueR[i], trueT[i], pts[p], f, cx, cy);
        xy[kp * 2] = u;
        xy[kp * 2 + 1] = v;
        imageOf[kp] = i;
        pointOf[kp] = p;
      }
    }
    imageOffset[numImages] = numKeypoints;
    const savedPointOf = new Int32Array(pointOf);

    const rotation = new Float64Array(numImages * 9);
    const translation = new Float64Array(numImages * 3);
    for (let i = 0; i < numImages; i++) {
      rotation.set(trueR[i], i * 9);
      translation.set(trueT[i], i * 3);
    }
    const xyz = new Float64Array(numPts * 3);
    for (let p = 0; p < numPts; p++) {
      xyz[p * 3] = pts[p][0] + (p % 2 === 0 ? 0.08 : -0.06);
      xyz[p * 3 + 1] = pts[p][1] + 0.05;
      xyz[p * 3 + 2] = pts[p][2] - 0.07;
    }
    const cameraParams = new Float64Array(CAMERA_PARAM_STRIDE);
    cameraParams[0] = f;
    cameraParams[1] = cx;
    cameraParams[2] = cy;

    const state: KeystoneSceneState = {
      numCameras: 1,
      cameraIds: new Int32Array([1]),
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE]),
      cameraColmapModelId: new Int32Array([0]),
      cameraWidth: new Int32Array([640]),
      cameraHeight: new Int32Array([480]),
      cameraParams,
      initialParams: new Float64Array(cameraParams),
      numImages,
      imageIds: Int32Array.from({ length: numImages }, (_, i) => i + 1),
      imageNames: Array.from({ length: numImages }, (_, i) => `im${i}`),
      imageUuids: Array.from({ length: numImages }, (_, i) => `u${i}`),
      imageCamera: new Int32Array(numImages),
      registered: new Uint8Array(numImages).fill(1),
      rotation,
      translation,
      component: new Int32Array(numImages),
      imageOffset,
      numKeypoints,
      xy,
      imageOf,
      pointOf,
      rays: new Float64Array(numKeypoints * 3),
      raysDirty: true,
      corrPtr: new Int32Array(numKeypoints + 1),
      corrTarget: new Int32Array(0),
      pairImages: new Int32Array(0),
      matchPtr: new Int32Array(1),
      matchKpA: new Int32Array(0),
      matchKpB: new Int32Array(0),
      pointCount: numPts,
      xyz,
      rgb: new Uint8Array(numPts * 3),
      hasColor: new Uint8Array(numPts),
      alive: new Uint8Array(numPts).fill(1),
      pixelCenterOffset: 0,
      maxAngleErrorRad: 0.03,
      minTriangulationAngleRad: 0.02,
      maxReprojectionErrorPx: 4,
    };

    const constantPose = new Uint8Array(numImages);
    constantPose[0] = 1;
    const stats = bundleAdjust(
      state,
      { constantPose, fixedTranslation: [{ image: numImages - 1, axis: 0 }] },
      {
        refineFocalLength: false,
        refinePrincipalPoint: false,
        refineExtraParams: false,
        maxIterations: 20,
        functionTolerance: 1e-6,
        maxObsPerPoint: 6,
      },
    );
    expect(stats.finalCost).toBeLessThan(stats.initialCost * 1e-3);
    expect(stats.meanReprojErrorPx).toBeLessThan(0.05);
    expect(Array.from(state.pointOf)).toEqual(Array.from(savedPointOf));
  });

  it('searchGlobalFocalScale recovers genuine wide-angle scale at lower boundary while rejecting pure-translation collapse', () => {
    const w = 640, h = 480, cx = 320, cy = 240;
    const fPrior = 768; // 1.2 * maxDim (typical default prior)
    const fTrue = 368;  // ~0.48 * fPrior (wide-angle action-cam / drone)
    const pts = makeScenePoints(40, 123);
    const numCams = 6;
    const imgs: GlobalSfmImageInput[] = [];
    const Rs: Float64Array[] = [];
    const ts: Float64Array[] = [];
    for (let i = 0; i < numCams; i++) {
      const ang = (i - 2.5) * 0.22;
      const R = rotY(ang);
      const t = new Float64Array([-(i - 2.5) * 0.5, 0.1 * Math.sin(i), 3.8]);
      Rs.push(R);
      ts.push(t);
      const xy = new Float32Array(pts.length * 2);
      for (let p = 0; p < pts.length; p++) {
        const [u, v] = projectPoint(R, t, pts[p], fTrue, cx, cy);
        xy[p * 2] = u;
        xy[p * 2 + 1] = v;
      }
      imgs.push({ uuid: `w${i}`, width: w, height: h, focalPriorPx: fPrior, cx, cy, xy });
    }
    const widePairs: GlobalSfmPairInput[] = [];
    for (let i = 0; i < numCams; i++) {
      for (let j = i + 1; j < numCams; j++) {
        // R_ij = R_j * R_i^T, t_ij = t_j - R_ij * t_i
        const Rij = mul3x3(Rs[j], transpose3(Rs[i]));
        const tij = new Float64Array([
          ts[j][0] - (Rij[0] * ts[i][0] + Rij[1] * ts[i][1] + Rij[2] * ts[i][2]),
          ts[j][1] - (Rij[3] * ts[i][0] + Rij[4] * ts[i][1] + Rij[5] * ts[i][2]),
          ts[j][2] - (Rij[6] * ts[i][0] + Rij[7] * ts[i][1] + Rij[8] * ts[i][2]),
        ]);
        const F = buildFundamental(Rij, tij, fTrue, cx, cy, fTrue, cx, cy);
        const inliers = new Uint32Array(pts.length * 2);
        for (let p = 0; p < pts.length; p++) {
          inliers[p * 2] = p;
          inliers[p * 2 + 1] = p;
        }
        widePairs.push({ idxA: i, idxB: j, F, inliers, inlierCount: pts.length });
      }
    }
    const sWide = searchGlobalFocalScale(imgs, widePairs);
    expect(sWide).toBeGreaterThan(0.35);
    expect(sWide).toBeLessThan(0.65);

    // Pure-translation skew-symmetric E must still return 1.0 (no focal collapse).
    const transImgs: GlobalSfmImageInput[] = imgs.map((im) => ({ ...im }));
    const transPairs: GlobalSfmPairInput[] = widePairs.map((pair) => {
      const I = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
      const t = new Float64Array([0, 0, 1]);
      const F = buildFundamental(I, t, fPrior, cx, cy, fPrior, cx, cy);
      return { ...pair, F };
    });
    expect(searchGlobalFocalScale(transImgs, transPairs)).toBe(1.0);
  });

  it('preserves solved distortion in shared cameraGrouping mode via cameraGroupKey', () => {
    const imgs: GlobalSfmImageInput[] = [0, 1, 2].map((i) => ({
      uuid: `sh-${i}`,
      width: 4000,
      height: 3000,
      focalPriorPx: 3000,
      cx: 1999.5,
      cy: 1499.5,
      sensorId: 1,
      cameraGroupKey: '4000x3000',
      xy: new Float32Array(0),
    }));
    const grouped = buildCameraGroups(imgs, 'shared');
    expect(grouped.numCameras).toBe(1);
    expect(grouped.camMeta[0].groupKey).toBe('4000x3000');

    const cameraParams = new Float64Array(CAMERA_PARAM_STRIDE);
    cameraParams[0] = 3000;
    cameraParams[1] = 1999.5;
    cameraParams[2] = 1499.5;
    cameraParams[3] = -0.085;
    const state = {
      numCameras: 1,
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL]),
      cameraParams,
    } as KeystoneSceneState;
    const selfCalDistortion = extractSelfCalDistortion(state, grouped.camMeta);
    const solved = extractSolvedDistortion(
      { selfCalDistortion },
      'sh-0',
      1,
      '4000x3000',
    );
    expect(solved).toEqual({ k1: -0.085 });
  });

  it('buildGauge picks fixedTranslation axis from -R_far * (C_far - C_anchor)', () => {
    // Anchor at C_anchor = (0, 0, -100) so t_anchor = (0, 0, 100);
    // far camera at C_far = (1, 0, -100) so (C_far - C_anchor) = (1, 0, 0) -> axis 0,
    // even though |t_far| is dominated by z = 100 (axis 2).
    const state = {
      numImages: 2,
      registered: new Uint8Array([1, 1]),
      rotation: new Float64Array([
        1, 0, 0, 0, 1, 0, 0, 0, 1,
        1, 0, 0, 0, 1, 0, 0, 0, 1,
      ]),
      translation: new Float64Array([
        0, 0, 100,
        -1, 0, 100,
      ]),
    } as KeystoneSceneState;
    const gauge = buildGauge(state, 0);
    expect(gauge.fixedTranslation).toEqual([{ image: 1, axis: 0 }]);
  });

  it('decomposeEssentialAndCheirality prefers clean strict-tier candidate over noisy loose-tier', () => {
    const f = 800;
    const cx = 400;
    const cy = 300;
    const R = rotY(0.18);
    const t = new Float64Array([1, 0, 0]);
    const E = fundamentalToEssential(
      buildFundamental(R, t, f, cx, cy, f, cx, cy),
      f,
      cx,
      cy,
      f,
      cx,
      cy,
    );
    const pts = makeScenePoints(40, 777);
    const xyA = new Float32Array(pts.length * 2);
    const xyB = new Float32Array(pts.length * 2);
    const inliers = new Uint32Array(pts.length * 2);
    for (let i = 0; i < pts.length; i++) {
      const [ua, va] = projectPoint(rotY(0), new Float64Array([0, 0, 6]), pts[i], f, cx, cy);
      const [ub, vb] = projectPoint(R, new Float64Array([1, 0, 6]), pts[i], f, cx, cy);
      xyA[i * 2] = ua;
      xyA[i * 2 + 1] = va;
      xyB[i * 2] = ub;
      xyB[i * 2 + 1] = vb;
      inliers[i * 2] = i;
      inliers[i * 2 + 1] = i;
    }
    const res = decomposeEssentialAndCheirality(E, xyA, xyB, inliers, f, cx, cy, f, cx, cy);
    expect(res).not.toBeNull();
    expect(rotationAngleDiffRad(res!.R, R)).toBeLessThan(0.05);
    expect(res!.cheiralityScore).toBeGreaterThan(0.9);
  });
});
