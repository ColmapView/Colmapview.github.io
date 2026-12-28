import { describe, expect, it } from 'vitest';
import {
  buildMstInit,
  buildVerifiedPoseGraph,
  decomposeEssentialAndCheirality,
  fundamentalToEssential,
  mul3x3,
  pruneLoopInconsistentEdges,
  rotationAngleDiffRad,
  searchGlobalFocalScale,
  svd3x3,
} from './relativePose';
import { CAMERA_PARAM_STRIDE, KEYSTONE_CAMERA_MODEL, type KeystoneSceneState } from '../keystone/types';
import {
  buildCameraGroups,
  demoteWeakCameras,
  evaluateGlobalSfmQualityGate,
  extractSelfCalDistortion,
  pruneAndComputeReprojStats,
  resolveKeystoneModelKind,
} from './runGlobalSfm';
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
    expect(dist).toEqual([{ sensorId: 'camA', full: true, k1: -0.12 }]);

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
});
