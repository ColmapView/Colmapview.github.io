import { describe, expect, it, vi } from 'vitest';
import gpuSchurBaWgsl from '../gpuSchurBa.wgsl?raw';
import {
  CameraModelId,
  type Camera,
  type Image,
  type Point3D,
} from '../../../types/colmap';
import { projectCamPoint, projectCamPointWithJacobian } from '../cameraModels';
import {
  buildCorrespondenceGraph,
  buildVerifiedPairsFromTracks,
  selectGlobalGauge,
} from '../correspondenceGraph';
import {
  GPU_BA_MIN_Y,
  checkGpuLimits,
  computeBufferSizes,
  shouldUseGpuBa,
} from '../gpuSchurBaProblem';
import { invertSym3x3, orthonormalize3x3 } from '../linearAlgebra';
import { hydrateKeystoneDataset } from '../hydrateDataset';
import { registerUnposedImages, runKeystoneRounds, stateToSerializedCameras } from '../refiner';
import { buildKeystoneStateFromDataset } from '../runKeystoneRefinement';
import { bundleAdjust } from '../schurBa';
import * as triangulationMod from '../triangulation';
import { triangulateImages } from '../tracks';
import {
  CAMERA_PARAM_STRIDE,
  KEYSTONE_CAMERA_MODEL,
  type KeystoneSceneState,
  type KeystoneVerifiedPair,
} from '../types';

function makeEmptyState(overrides: Partial<KeystoneSceneState> & Pick<
  KeystoneSceneState,
  'numCameras' | 'numImages' | 'numKeypoints' | 'imageOffset' | 'xy' | 'imageOf' | 'pointOf'
>): KeystoneSceneState {
  const numPtsCap = Math.max(64, overrides.pointCount ?? 0);
  return {
    cameraIds: new Int32Array(overrides.numCameras).map((_, i) => i + 1),
    cameraModel: new Uint8Array(overrides.numCameras).fill(KEYSTONE_CAMERA_MODEL.PINHOLE),
    cameraColmapModelId: new Int32Array(overrides.numCameras).fill(CameraModelId.PINHOLE),
    cameraWidth: new Int32Array(overrides.numCameras).fill(1000),
    cameraHeight: new Int32Array(overrides.numCameras).fill(800),
    cameraParams: new Float64Array(overrides.numCameras * CAMERA_PARAM_STRIDE),
    initialParams: new Float64Array(overrides.numCameras * CAMERA_PARAM_STRIDE),
    imageIds: Int32Array.from({ length: overrides.numImages }, (_, i) => i + 1),
    imageNames: Array.from({ length: overrides.numImages }, (_, i) => `img_${i}.jpg`),
    imageUuids: Array.from({ length: overrides.numImages }, (_, i) => `img-${i}`),
    imageCamera: new Int32Array(overrides.numImages),
    registered: new Uint8Array(overrides.numImages).fill(1),
    rotation: new Float64Array(overrides.numImages * 9),
    translation: new Float64Array(overrides.numImages * 3),
    component: new Int32Array(overrides.numImages),
    rays: new Float64Array(overrides.numKeypoints * 3),
    raysDirty: true,
    corrPtr: new Int32Array(overrides.numKeypoints + 1),
    corrTarget: new Int32Array(0),
    pairImages: new Int32Array(0),
    matchPtr: new Int32Array(1),
    matchKpA: new Int32Array(0),
    matchKpB: new Int32Array(0),
    pointCount: 0,
    xyz: new Float64Array(numPtsCap * 3),
    rgb: new Uint8Array(numPtsCap * 3),
    hasColor: new Uint8Array(numPtsCap),
    alive: new Uint8Array(numPtsCap),
    pixelCenterOffset: 0,
    maxAngleErrorRad: (2.0 * Math.PI) / 180.0,
    minTriangulationAngleRad: (1.5 * Math.PI) / 180.0,
    maxReprojectionErrorPx: 4.0,
    ...overrides,
  };
}

describe('Keystone Stratum III fixes', () => {
  it('converges in pure 3D point BA (numY === 0) with fixed poses via modelChange fix', () => {
    const params = Float64Array.from([800, 800, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    const R = Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const truePts: Array<[number, number, number]> = [
      [-0.8, -0.5, 5.0],
      [0.9, -0.4, 5.5],
      [-0.5, 0.7, 6.0],
      [0.6, 0.6, 4.8],
    ];
    const numCams = 3;
    const numPts = truePts.length;
    const numKp = numCams * numPts;
    const imageOffset = new Int32Array(numCams + 1);
    for (let i = 0; i <= numCams; i++) imageOffset[i] = i * numPts;
    const xy = new Float64Array(numKp * 2);
    const imageOf = new Int32Array(numKp);
    const pointOf = new Int32Array(numKp);
    const rotation = new Float64Array(numCams * 9);
    const translation = new Float64Array(numCams * 3);
    const uv = new Float64Array(2);

    for (let c = 0; c < numCams; c++) {
      rotation.set(R, c * 9);
      translation[c * 3] = -c * 0.8;
      for (let p = 0; p < numPts; p++) {
        const kp = c * numPts + p;
        imageOf[kp] = c;
        pointOf[kp] = p;
        const [px, py, pz] = truePts[p];
        projectCamPoint(params, 0, KEYSTONE_CAMERA_MODEL.PINHOLE, px + translation[c * 3], py, pz, uv, 0);
        xy[kp * 2] = uv[0];
        xy[kp * 2 + 1] = uv[1];
      }
    }

    const xyz = new Float64Array(64 * 3);
    const alive = new Uint8Array(64);
    for (let p = 0; p < numPts; p++) {
      xyz[p * 3] = truePts[p][0] + 0.15;
      xyz[p * 3 + 1] = truePts[p][1] - 0.12;
      xyz[p * 3 + 2] = truePts[p][2] + 0.25;
      alive[p] = 1;
    }

    const state = makeEmptyState({
      numCameras: 1,
      numImages: numCams,
      numKeypoints: numKp,
      imageOffset,
      xy,
      imageOf,
      pointOf,
      cameraParams: params,
      rotation,
      translation,
      pointCount: numPts,
      xyz,
      alive,
    });

    // Lock ALL poses (numY === 0).
    const gauge = {
      constantPose: new Uint8Array(numCams).fill(1),
      fixedTranslation: [],
    };
    const stats = bundleAdjust(state, gauge, {
      refineFocalLength: false,
      refinePrincipalPoint: false,
      refineExtraParams: false,
      maxIterations: 30,
      functionTolerance: 1e-10,
    });
    expect(stats.initialCost).toBeGreaterThan(10);
    expect(stats.finalCost).toBeLessThan(1e-6);
    expect(stats.meanReprojErrorPx).toBeLessThan(1e-3);
  });

  it('enforces distortion monotonicity guard identically in projectCamPoint and projectCamPointWithJacobian', () => {
    const uv = new Float64Array(2);
    const dPt = new Float64Array(6);
    const dPr = new Float64Array(2 * CAMERA_PARAM_STRIDE);

    const cases = [
      {
        kind: KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL,
        params: Float64Array.from([800, 500, 400, -0.5, 0, 0, 0, 0, 0, 0, 0, 0]),
        x: 1.0,
        y: 0.0,
      },
      {
        kind: KEYSTONE_CAMERA_MODEL.RADIAL,
        params: Float64Array.from([800, 500, 400, -0.4, -0.2, 0, 0, 0, 0, 0, 0, 0]),
        x: 0.9,
        y: 0.4,
      },
      {
        kind: KEYSTONE_CAMERA_MODEL.OPENCV,
        params: Float64Array.from([800, 800, 500, 400, -0.5, -0.1, 0.02, -0.02, 0, 0, 0, 0]),
        x: 0.9,
        y: 0.3,
      },
      {
        kind: KEYSTONE_CAMERA_MODEL.FULL_OPENCV,
        params: Float64Array.from([800, 800, 500, 400, -0.5, -0.1, 0.01, 0.01, 0, 0, 0, 0]),
        x: 0.9,
        y: 0.3,
      },
    ];

    for (const tc of cases) {
      const okOnly = projectCamPoint(tc.params, 0, tc.kind, tc.x, tc.y, 1.0, uv, 0);
      const okJac = projectCamPointWithJacobian(tc.params, 0, tc.kind, tc.x, tc.y, 1.0, uv, dPt, dPr);
      expect(okOnly).toBe(false);
      expect(okJac).toBe(false);
    }
  });

  it('diagonally equilibrates invertSym3x3 and rejects indefinite 3x3 blocks', () => {
    const out = new Float64Array(9);
    // Extreme scale ratio (1e36 condition on raw det) succeeds with diagonal equilibration.
    expect(invertSym3x3(1e-18, 0, 0, 1.0, 0, 1e18, out, 0)).toBe(true);
    expect(out[0]).toBeCloseTo(1e18, -5);
    expect(out[4]).toBeCloseTo(1.0, 12);
    expect(out[8]).toBeCloseTo(1e-18, 28);

    // Indefinite diagonal.
    expect(invertSym3x3(1, 0, 0, 1, 0, -1, out, 0)).toBe(false);
    // Positive diagonals but negative 2x2 principal minor (indefinite).
    expect(invertSym3x3(1, 2, 0, 1, 0, 1, out, 0)).toBe(false);
    // Non-positive diagonal.
    expect(invertSym3x3(0, 0, 0, 1, 0, 1, out, 0)).toBe(false);
  });

  it('verifies SO(3) orthogonality and proper determinant in orthonormalize3x3', () => {
    const good = new Float64Array([1.02, -0.01, 0.01, 0.02, 0.98, -0.01, -0.01, 0.02, 1.01]);
    expect(orthonormalize3x3(good)).toBe(true);

    const reflection = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, -1]);
    expect(orthonormalize3x3(reflection)).toBe(false);

    const singular = new Float64Array([1, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(orthonormalize3x3(singular)).toBe(false);
  });

  it('triangulateMultiView is origin-invariant under large world offsets', () => {
    const offset: [number, number, number] = [1e7, -2e7, 5e6];
    const target: [number, number, number] = [offset[0] + 0.5, offset[1] - 0.3, offset[2] + 6.0];
    const camCenters: Array<[number, number, number]> = [
      [offset[0] - 1.5, offset[1], offset[2]],
      [offset[0], offset[1] + 0.8, offset[2]],
      [offset[0] + 1.5, offset[1] - 0.4, offset[2]],
    ];
    const rotation = new Float64Array(27);
    const translation = new Float64Array(9);
    const rays = new Float64Array(9);
    const imageOf = Int32Array.from([0, 1, 2]);
    const kps = Int32Array.from([0, 1, 2]);
    const mask = Uint8Array.from([1, 1, 1]);

    for (let i = 0; i < 3; i++) {
      rotation[i * 9] = 1;
      rotation[i * 9 + 4] = 1;
      rotation[i * 9 + 8] = 1;
      translation[i * 3] = -camCenters[i][0];
      translation[i * 3 + 1] = -camCenters[i][1];
      translation[i * 3 + 2] = -camCenters[i][2];
      const dx = target[0] - camCenters[i][0];
      const dy = target[1] - camCenters[i][1];
      const dz = target[2] - camCenters[i][2];
      const n = Math.hypot(dx, dy, dz);
      rays[i * 3] = dx / n;
      rays[i * 3 + 1] = dy / n;
      rays[i * 3 + 2] = dz / n;
    }

    const out = new Float64Array(3);
    expect(
      triangulationMod.triangulateMultiView(rotation, translation, rays, imageOf, kps, mask, 3, out, 0),
    ).toBe(true);
    expect(Math.hypot(out[0] - target[0], out[1] - target[1], out[2] - target[2])).toBeLessThan(1e-6);
  });

  it('estimatePointLoRansac enforces 1-inlier-per-image in evalSupport', () => {
    const R = Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const rotation = new Float64Array(3 * 9);
    const translation = new Float64Array(3 * 3);
    const centers = new Float64Array([0, 0, 0, 1.5, 0, 0, 3.0, 0, 0]);
    for (let i = 0; i < 3; i++) {
      rotation.set(R, i * 9);
      translation[i * 3] = -centers[i * 3];
    }

    // 5 duplicate keypoints on img 0, 1 on img 1, 1 on img 2 all observing (1.5, 0, 5.0).
    const count = 7;
    const imageOf = Int32Array.from([0, 0, 0, 0, 0, 1, 2]);
    const kps = Int32Array.from([0, 1, 2, 3, 4, 5, 6]);
    const rays = new Float64Array(count * 3);
    for (let i = 0; i < count; i++) {
      const img = imageOf[i];
      const dx = 1.5 - centers[img * 3];
      const dy = 0.0;
      const dz = 5.0;
      const n = Math.hypot(dx, dy, dz);
      rays[i * 3] = dx / n;
      rays[i * 3 + 1] = dy / n;
      rays[i * 3 + 2] = dz / n;
    }

    const mask = new Uint8Array(count);
    const res = triangulationMod.estimatePointLoRansac(
      rotation,
      translation,
      rays,
      imageOf,
      centers,
      kps,
      count,
      (2.0 * Math.PI) / 180.0,
      (1.5 * Math.PI) / 180.0,
      mask,
      1,
    );
    expect(res.ok).toBe(true);
    // Exactly 1 inlier per distinct image (3 total, NOT 7).
    expect(res.inlierCount).toBe(3);
    const seen = new Set<number>();
    for (let i = 0; i < count; i++) {
      if (mask[i]) {
        expect(seen.has(imageOf[i])).toBe(false);
        seen.add(imageOf[i]);
      }
    }
    expect(seen.size).toBe(3);
  });

  it('memoizes failedKp across all members of an untriangulable V-view clique', () => {
    const numCams = 4;
    const params = Float64Array.from([800, 800, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    const R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const rotation = new Float64Array(numCams * 9);
    const translation = new Float64Array(numCams * 3);
    const xy = new Float64Array(numCams * 2);
    const uv = new Float64Array(2);
    const imageOffset = new Int32Array([0, 1, 2, 3, 4]);
    const imageOf = new Int32Array([0, 1, 2, 3]);
    const pointOf = new Int32Array([-1, -1, -1, -1]);

    // Tiny baseline (0.01 m at depth 5 m -> ~0.11° < 1.5° min angle).
    for (let i = 0; i < numCams; i++) {
      rotation.set(R, i * 9);
      translation[i * 3] = -i * 0.01;
      projectCamPoint(params, 0, KEYSTONE_CAMERA_MODEL.PINHOLE, translation[i * 3], 0, 5.0, uv, 0);
      xy[i * 2] = uv[0];
      xy[i * 2 + 1] = uv[1];
    }

    const pairs: KeystoneVerifiedPair[] = [];
    for (let a = 0; a < numCams; a++) {
      for (let b = a + 1; b < numCams; b++) {
        pairs.push({ imageA: a, imageB: b, inliers: new Uint32Array([0, 0]), planarFallback: false });
      }
    }
    const graph = buildCorrespondenceGraph(numCams, imageOffset, pairs);
    const state = makeEmptyState({
      numCameras: 1,
      numImages: numCams,
      numKeypoints: numCams,
      imageOffset,
      xy,
      imageOf,
      pointOf,
      cameraParams: params,
      rotation,
      translation,
      corrPtr: graph.corrPtr,
      corrTarget: graph.corrTarget,
      component: graph.component,
    });

    const spy = vi.spyOn(triangulationMod, 'estimatePointLoRansac');
    try {
      expect(triangulateImages(state)).toBe(0);
      // Must try the untriangulable 4-view clique ONLY ONCE (not 4 times).
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('rejects unposed image registration when duplicate (kp, pt) pairs inflate count above minInliers', () => {
    const params = Float64Array.from([800, 800, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    const R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    // 8 distinct 3D points -> cannot reach minInliers = 12 uniquely even with duplicate keypoints!
    const pts: Array<[number, number, number]> = [
      [-1.0, -0.8, 5.0],
      [1.0, -0.8, 5.0],
      [-1.0, 0.8, 5.0],
      [1.0, 0.8, 5.0],
      [-0.5, 0.0, 6.2],
      [0.5, 0.0, 6.2],
      [0.0, -0.5, 4.5],
      [0.0, 0.5, 4.5],
    ];
    // Image 0 (registered, 8 kps), Image 1 (unposed, 16 kps where each point is duplicated twice at same xy!).
    const imageOffset = new Int32Array([0, 8, 24]);
    const xy = new Float64Array(24 * 2);
    const imageOf = new Int32Array(24);
    const pointOf = new Int32Array(24).fill(-1);
    const rotation = new Float64Array(18);
    const translation = new Float64Array(6);
    rotation.set(R, 0);
    rotation.set(R, 9);
    translation[3] = -0.6;
    const uv = new Float64Array(2);
    const xyz = new Float64Array(64 * 3);
    const alive = new Uint8Array(64);

    for (let p = 0; p < 8; p++) {
      xyz[p * 3] = pts[p][0];
      xyz[p * 3 + 1] = pts[p][1];
      xyz[p * 3 + 2] = pts[p][2];
      alive[p] = 1;
      imageOf[p] = 0;
      pointOf[p] = p;
      projectCamPoint(params, 0, KEYSTONE_CAMERA_MODEL.PINHOLE, pts[p][0], pts[p][1], pts[p][2], uv, 0);
      xy[p * 2] = uv[0];
      xy[p * 2 + 1] = uv[1];

      // Two duplicate keypoints on unposed image 1 observing point p.
      projectCamPoint(params, 0, KEYSTONE_CAMERA_MODEL.PINHOLE, pts[p][0] + translation[3], pts[p][1], pts[p][2], uv, 0);
      for (const copy of [0, 1]) {
        const kp = 8 + p * 2 + copy;
        imageOf[kp] = 1;
        xy[kp * 2] = uv[0];
        xy[kp * 2 + 1] = uv[1];
      }
    }

    const inliers = new Uint32Array(16 * 2);
    for (let p = 0; p < 8; p++) {
      inliers[p * 4] = p;
      inliers[p * 4 + 1] = p * 2;
      inliers[p * 4 + 2] = p;
      inliers[p * 4 + 3] = p * 2 + 1;
    }
    const graph = buildCorrespondenceGraph(2, imageOffset, [
      { imageA: 0, imageB: 1, inliers, planarFallback: false },
    ]);
    const state = makeEmptyState({
      numCameras: 1,
      numImages: 2,
      numKeypoints: 24,
      imageOffset,
      xy,
      imageOf,
      pointOf,
      cameraParams: params,
      rotation,
      translation,
      registered: new Uint8Array([1, 0]),
      corrPtr: graph.corrPtr,
      corrTarget: graph.corrTarget,
      component: graph.component,
      pointCount: 8,
      xyz,
      alive,
    });

    // Only 8 unique (kp, pt) pairs exist, even though 16 duplicate pairs reproject within threshold.
    expect(registerUnposedImages(state, false, false, 12)).toBe(0);
    expect(state.registered[1]).toBe(0);
  });

  it('unions track adjacency into component and clears pointOf for unregistered images', () => {
    const cameras = new Map<number, Camera>([
      [1, { cameraId: 1, modelId: CameraModelId.PINHOLE, width: 1000, height: 800, params: [800, 800, 500, 400] }],
    ]);
    const pt: Point3D = {
      point3DId: 1n,
      xyz: [0, 0, 5],
      rgb: [128, 128, 128],
      error: 0,
      track: [
        { imageId: 2, point2DIdx: 0 },
        { imageId: 3, point2DIdx: 0 },
        { imageId: 5, point2DIdx: 0 }, // image 5 is unregistered!
      ],
    };
    const images = new Map<number, Image>([
      [1, { imageId: 1, qvec: [1, 0, 0, 0], tvec: [0, 0, 0], cameraId: 1, name: 'a.jpg', points2D: [{ xy: [500, 400], point3DId: -1n }] }],
      [2, { imageId: 2, qvec: [1, 0, 0, 0], tvec: [1, 0, 0], cameraId: 1, name: 'b.jpg', points2D: [{ xy: [500, 400], point3DId: 1n }] }],
      [3, { imageId: 3, qvec: [1, 0, 0, 0], tvec: [2, 0, 0], cameraId: 1, name: 'c.jpg', points2D: [{ xy: [500, 400], point3DId: 1n }] }],
      [4, { imageId: 4, qvec: [1, 0, 0, 0], tvec: [3, 0, 0], cameraId: 1, name: 'd.jpg', points2D: [{ xy: [500, 400], point3DId: -1n }] }],
      // Unregistered image (zero quaternion) with lingering point3DId reference.
      [5, { imageId: 5, qvec: [0, 0, 0, 0], tvec: [0, 0, 0], cameraId: 1, name: 'e.jpg', points2D: [{ xy: [500, 400], point3DId: 1n }] }],
    ]);

    const serialized = buildKeystoneStateFromDataset(
      {
        cameras,
        images,
        points3D: new Map([[1n, pt]]),
        pairs: [
          { idA: 'a.jpg', idB: 'b.jpg', inliers: new Uint32Array([0, 0]), F: null, inlierCount: 1 },
          { idA: 'c.jpg', idB: 'd.jpg', inliers: new Uint32Array([0, 0]), F: null, inlierCount: 1 },
        ],
      },
      [
        { name: 'a.jpg' },
        { name: 'b.jpg' },
        { name: 'c.jpg' },
        { name: 'd.jpg' },
        { name: 'e.jpg' },
      ],
    );

    // Track links image 2 (idx 1) and image 3 (idx 2), uniting {0, 1} and {2, 3}.
    expect(serialized.component[0]).toBe(serialized.component[1]);
    expect(serialized.component[1]).toBe(serialized.component[2]);
    expect(serialized.component[2]).toBe(serialized.component[3]);
    // Unregistered image 5 (idx 4) must have pointOf cleared to -1.
    expect(serialized.registered[4]).toBe(0);
    for (let kp = serialized.imageOffset[4]; kp < serialized.imageOffset[5]; kp++) {
      expect(serialized.pointOf[kp]).toBe(-1);
    }
  });

  it('caps O(L^2) clique expansion in buildVerifiedPairsFromTracks while staying connected', () => {
    const L = 100;
    const imageOffset = new Int32Array(L + 1);
    const imageOf = new Int32Array(L);
    const pointOf = new Int32Array(L);
    for (let i = 0; i < L; i++) {
      imageOffset[i + 1] = i + 1;
      imageOf[i] = i;
      pointOf[i] = 0;
    }
    const pairs = buildVerifiedPairsFromTracks(L, imageOffset, 1, pointOf, imageOf, new Uint8Array([1]));
    expect(pairs.length).toBeLessThan(1000); // Full clique would be 4950 pairs.
    const graph = buildCorrespondenceGraph(L, imageOffset, pairs);
    expect(graph.numComponents).toBe(1);
    expect(graph.components[0].length).toBe(L);
  });

  it('enforces GPU BA pcgScalars[7]=1.0 failure flag, compacted buffers, limits, and crossover threshold', () => {
    // 1. pcgScalars[7] must never be assigned 0.0 inside pcgFoldApAndDot / pcgStepPrimal / pcgStepBeta.
    const foldIdx = gpuSchurBaWgsl.indexOf('fn pcgFoldApAndDot');
    const pcgTail = gpuSchurBaWgsl.slice(foldIdx);
    expect(pcgTail).not.toMatch(/pcgScalars\[7\]\s*=\s*0\.0/);
    expect(pcgTail.match(/pcgScalars\[7\]\s*=\s*1\.0/g)?.length ?? 0).toBe(3);

    // 2. Compacted vec2f obsJy, split vec2f obsS, parallel pcgApplyBlocks, and distortion guard in projectOnly.
    expect(gpuSchurBaWgsl).toContain('obsJyRW: array<vec2f>');
    expect(gpuSchurBaWgsl).toContain('obsSRW: array<vec2f>');
    expect(gpuSchurBaWgsl).toContain('fn pcgApplyBlocks(');
    expect(gpuSchurBaWgsl).toContain('fn softL1CostNorm(');
    expect(gpuSchurBaWgsl).toContain('fn buildPoseSchurBlocks(');

    // 3. GPU dispatch threshold aligned with dense Cholesky crossover (900).
    expect(GPU_BA_MIN_Y).toBe(900);
    expect(shouldUseGpuBa(1000, 500)).toBe(false);
    expect(shouldUseGpuBa(1000, 901)).toBe(true);

    // 4. Compact buffer byte sizes & checkGpuLimits checks PCG buffers.
    const sizes = computeBufferSizes(100, 50, 200, 35, 1, 1, 600, 1260, 2, 36, 1500);
    expect(sizes.obsEvalBytes).toBe(100 * 32);
    expect(sizes.obsJyBytes).toBe(600 * 8);
    expect(sizes.obsSBytes).toBe(100 * 8);
    expect(sizes.pcgXRZBytes).toBe(200 * 16);
    expect(sizes.pcgBlocksBytes).toBe(36 * 16);
    expect(sizes.pcgBlockDataBytes).toBe(1500 * 4);

    const mockLimits = {
      maxStorageBufferBindingSize: sizes.pcgBlockDataBytes - 1,
      maxBufferSize: 1e9,
      maxComputeWorkgroupsPerDimension: 65535,
    } as GPUSupportedLimits;
    expect(checkGpuLimits(mockLimits, sizes, 2, 35, 1, 1)).toBe(false);

    const okLimits = {
      maxStorageBufferBindingSize: 1e9,
      maxBufferSize: 1e9,
      maxComputeWorkgroupsPerDimension: 65535,
    } as GPUSupportedLimits;
    expect(checkGpuLimits(okLimits, sizes, 2, 35, 1, 1)).toBe(true);
  });

  it('stateToSerializedCameras emits cameraWidth and cameraHeight', () => {
    const numCams = 2;
    const params = new Float64Array(numCams * CAMERA_PARAM_STRIDE);
    params[0] = 580; params[1] = 580; params[2] = 309; params[3] = 205.5;
    const R = Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const rotation = new Float64Array(numCams * 9);
    rotation.set(R, 0); rotation.set(R, 9);
    const state = makeEmptyState({
      numCameras: 1,
      numImages: numCams,
      numKeypoints: 0,
      imageOffset: new Int32Array(numCams + 1),
      xy: new Float64Array(0),
      imageOf: new Int32Array(0),
      pointOf: new Int32Array(0),
      cameraWidth: new Int32Array([618]),
      cameraHeight: new Int32Array([411]),
      cameraParams: params,
      rotation,
    });
    const serialized = stateToSerializedCameras(state);
    expect(serialized).toHaveLength(2);
    expect(serialized[0].width).toBe(618);
    expect(serialized[0].height).toBe(411);
  });

  it('hydrateKeystoneDataset skips stale overlay sfm/sparse when sfmSessionLayer is null', async () => {
    const readFile = vi.fn(async () => null);
    const overlay = {
      id: 'overlay',
      kind: 'overlay' as const,
      readonly: false as const,
      enumerable: true,
      opfsDirectoryName: 'stale-opfs',
      list: async () => [],
      stat: async () => null,
      readFile,
      readRange: async () => null,
      openSeekableFile: async () => null,
      write: async () => ({ path: 'a' as never, size: 0, kind: 'file' as const }),
      remove: async () => {},
      removePrefix: async () => {},
      dispose: async () => {},
    };
    const cameras = new Map<number, Camera>([
      [1, { cameraId: 1, modelId: CameraModelId.PINHOLE, width: 4946, height: 3286, params: [4600, 4600, 2473, 1643] }],
    ]);
    const images = new Map<number, Image>([
      [1, { imageId: 1, qvec: [1, 0, 0, 0], tvec: [0, 0, 0], cameraId: 1, name: 'a.jpg', points2D: [] }],
    ]);
    const wasmPts = new Map<bigint, Point3D>([
      [1n, { point3DId: 1n, xyz: [0, 0, 5], rgb: [120, 120, 120], error: 0.2, track: [{ imageId: 1, point2DIdx: 0 }] }],
    ]);
    const hydrated = await hydrateKeystoneDataset({
      reconstruction: {
        cameras,
        images,
        points3D: new Map(),
        imageStats: new Map(),
        connectedImagesIndex: new Map(),
        globalStats: {
          minError: 0, maxError: 0, avgError: 0,
          minTrackLength: 0, maxTrackLength: 0, avgTrackLength: 0,
          totalObservations: 0, totalPoints: 0,
        },
        imageToPoint3DIds: new Map(),
      },
      wasmReconstruction: {
        buildPoints3DMap: () => wasmPts,
        getImagePoints2DArray: () => [{ xy: [2473, 1643], point3DId: 1n }],
      },
      overlay,
      sfmSessionLayer: null,
    });
    expect(readFile).not.toHaveBeenCalled();
    expect(hydrated.points3D?.size).toBe(1);
    expect(hydrated.images.get(1)?.points2D.length).toBe(1);
  });

  it('runKeystoneRounds rolls back when catastrophic point collapse occurs (>=50 initial points)', () => {
    const numPts = 60;
    const numCams = 3;
    const params = Float64Array.from([500, 500, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    const numKp = numPts * numCams;
    const imageOffset = new Int32Array([0, numPts, numPts * 2, numPts * 3]);
    const xy = new Float64Array(numKp * 2);
    const imageOf = new Int32Array(numKp);
    const pointOf = new Int32Array(numKp);
    const rotation = new Float64Array(numCams * 9);
    const translation = new Float64Array(numCams * 3);
    const xyz = new Float64Array(numPts * 3);
    const alive = new Uint8Array(numPts).fill(1);
    for (let c = 0; c < numCams; c++) {
      rotation[c * 9] = 1; rotation[c * 9 + 4] = 1; rotation[c * 9 + 8] = 1;
      translation[c * 3] = -c * 1.0;
    }
    const uv = new Float64Array(2);
    for (let p = 0; p < numPts; p++) {
      const px = ((p % 10) - 5) * 0.3;
      const py = (Math.floor(p / 10) - 3) * 0.3;
      const pz = 5.0;
      xyz[p * 3] = px; xyz[p * 3 + 1] = py; xyz[p * 3 + 2] = pz;
      for (let c = 0; c < numCams; c++) {
        const kp = c * numPts + p;
        imageOf[kp] = c;
        pointOf[kp] = p;
        projectCamPoint(params, 0, KEYSTONE_CAMERA_MODEL.PINHOLE, px + translation[c * 3], py, pz, uv, 0);
        // Corrupt 55 of 60 points with deterministic per-(p,c) pseudo-random offsets in [-180, 180] px
        // so no rigid 3-camera pose can reconcile >15 of them.
        if (p < 55) {
          const h1 = Math.sin((p + 1) * 12.9898 + (c + 1) * 78.233) * 43758.5453;
          const r1 = h1 - Math.floor(h1);
          const h2 = Math.sin((p + 1) * 93.9898 + (c + 1) * 67.345) * 28461.1234;
          const r2 = h2 - Math.floor(h2);
          xy[kp * 2] = uv[0] + (r1 * 2 - 1) * 180;
          xy[kp * 2 + 1] = uv[1] + (r2 * 2 - 1) * 180;
        } else {
          xy[kp * 2] = uv[0];
          xy[kp * 2 + 1] = uv[1];
        }
      }
    }
    const state = makeEmptyState({
      numCameras: 1,
      numImages: numCams,
      numKeypoints: numKp,
      imageOffset,
      xy,
      imageOf,
      pointOf,
      cameraParams: params,
      initialParams: new Float64Array(params),
      rotation,
      translation,
      pointCount: numPts,
      xyz,
      alive,
    });
    const res = runKeystoneRounds(state, {
      numRounds: 1,
      numInnerIterations: 2,
      maxReprojectionErrorPx: 2.0,
    });
    expect(res.status).toBe('rollback');
    expect(res.report.rolledBack).toBe(true);
    expect(res.report.finalPoints).toBe(numPts);
    expect(res.cameras[0].K.fx).toBeCloseTo(500, 6);
  });
});

// Keep import used cleanly.
void selectGlobalGauge;
