import { describe, expect, it } from 'vitest';
import { parseCamerasBinary } from '../../../parsers/cameras';
import { parseImagesBinary } from '../../../parsers/images';
import {
  CameraModelId,
  UNMATCHED_POINT3D_ID,
  type Camera,
  type Image,
  type Point3D,
} from '../../../types/colmap';
import { readBlobArrayBuffer } from '../../../vfs/opfsIo';
import type { VfsPath, WritableVfsOverlay } from '../../../vfs/types';
import { buildColmapFromWebSfm } from '../../commit';
import { mapKeystoneCamera, mapKeystonePoints } from '../../controller/commitAdapter';
import { refinePoseCauchy, solvePnpPose } from '../pnp';
import { bundleAdjust } from '../schurBa';
import {
  colmapModelToKeystone,
  ensureViewingRays,
  packColmapParams,
  projectCamPoint,
  projectCamPointWithJacobian,
} from '../cameraModels';
import {
  buildCorrespondenceGraph,
  selectGlobalGauge,
} from '../correspondenceGraph';
import { registerUnposedImages, runKeystoneRounds, stateToPackedPoints, stateToSerializedCameras } from '../refiner';
import {
  buildKeystoneStateFromDataset,
  runKeystoneRefinement,
} from '../runKeystoneRefinement';
import {
  buildPointObsCSR,
  mergeTracks,
  retriangulate,
  triangulateImages,
} from '../tracks';
import {
  cameraCenterInto,
  estimatePointLoRansac,
  triangulateMultiView,
} from '../triangulation';
import {
  CAMERA_PARAM_STRIDE,
  KEYSTONE_CAMERA_MODEL,
  type KeystoneSceneState,
  type KeystoneVerifiedPair,
} from '../types';

function rotY(rad: number): number[] {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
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

function mat3PoseErrorDeg(R1: Float64Array, o1: number, R2: Float64Array, o2: number): number {
  let tr = 0;
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 3; k++) {
      tr += R1[o1 + i * 3 + k] * R2[o2 + i * 3 + k];
    }
  }
  const c = Math.max(-1, Math.min(1, (tr - 1) * 0.5));
  return (Math.acos(c) * 180) / Math.PI;
}

function makeInMemoryOverlay(): WritableVfsOverlay & { readonly files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  return {
    id: 'memory-overlay',
    kind: 'overlay',
    readonly: false,
    enumerable: true,
    opfsDirectoryName: null,
    files,
    list: async () =>
      [...files.entries()].map(([path, data]) => ({
        path: path as VfsPath,
        size: data.byteLength,
        kind: 'file' as const,
      })),
    stat: async (path) => {
      const data = files.get(path);
      return data ? { path, size: data.byteLength, kind: 'file' } : null;
    },
    readFile: async (path) => {
      const data = files.get(path);
      if (!data) return null;
      return new File([new Uint8Array(data)], path.split('/').pop() ?? path);
    },
    readRange: async (path, offset, length) => {
      const data = files.get(path);
      if (!data) return null;
      return data.subarray(offset, offset + length).slice();
    },
    openSeekableFile: async (path) => {
      const data = files.get(path);
      if (!data) return null;
      return new File([new Uint8Array(data)], path.split('/').pop() ?? path);
    },
    write: async (path, data) => {
      let bytes: Uint8Array;
      if (data instanceof Blob) {
        bytes = new Uint8Array(await data.arrayBuffer());
      } else if (ArrayBuffer.isView(data)) {
        bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
      } else {
        throw new Error('Unexpected stream in test overlay');
      }
      files.set(path, bytes);
      return { path, size: bytes.byteLength, kind: 'file' };
    },
    remove: async (path) => {
      files.delete(path);
    },
    removePrefix: async (prefix) => {
      for (const key of [...files.keys()]) {
        if (key === prefix || key.startsWith(`${prefix}/`)) files.delete(key);
      }
    },
    dispose: async () => {},
  };
}

function makeSceneFromPoses(opts: {
  Rs: readonly (readonly number[])[];
  Cs: readonly (readonly [number, number, number])[];
  pts: readonly (readonly [number, number, number])[];
  cameraParams: Float64Array;
  model: number;
  colmapModelId?: CameraModelId;
  pairs?: KeystoneVerifiedPair[];
  registeredMask?: Uint8Array;
  pixelCenterOffset?: number;
  width?: number;
  height?: number;
}): {
  state: KeystoneSceneState;
  trueR: Float64Array;
  trueT: Float64Array;
} {
  const numCams = opts.Rs.length;
  const numPts = opts.pts.length;
  const trueR = new Float64Array(numCams * 9);
  const trueT = new Float64Array(numCams * 3);

  for (let i = 0; i < numCams; i++) {
    const R = opts.Rs[i];
    const [cx, cy, cz] = opts.Cs[i];
    trueR.set(R, i * 9);
    trueT[i * 3] = -(R[0] * cx + R[1] * cy + R[2] * cz);
    trueT[i * 3 + 1] = -(R[3] * cx + R[4] * cy + R[5] * cz);
    trueT[i * 3 + 2] = -(R[6] * cx + R[7] * cy + R[8] * cz);
  }

  const imageOffset = new Int32Array(numCams + 1);
  for (let i = 0; i <= numCams; i++) imageOffset[i] = i * numPts;
  const numKeypoints = numCams * numPts;
  const xy = new Float64Array(numKeypoints * 2);
  const imageOf = new Int32Array(numKeypoints);
  const pointOf = new Int32Array(numKeypoints).fill(-1);
  const uv = new Float64Array(2);

  for (let i = 0; i < numCams; i++) {
    const ro = i * 9;
    const to = i * 3;
    for (let p = 0; p < numPts; p++) {
      const kp = i * numPts + p;
      imageOf[kp] = i;
      const [px, py, pz] = opts.pts[p];
      const xc = trueR[ro] * px + trueR[ro + 1] * py + trueR[ro + 2] * pz + trueT[to];
      const yc = trueR[ro + 3] * px + trueR[ro + 4] * py + trueR[ro + 5] * pz + trueT[to + 1];
      const zc = trueR[ro + 6] * px + trueR[ro + 7] * py + trueR[ro + 8] * pz + trueT[to + 2];
      projectCamPoint(opts.cameraParams, 0, opts.model, xc, yc, zc, uv, 0);
      xy[kp * 2] = uv[0];
      xy[kp * 2 + 1] = uv[1];
    }
  }

  const pairs =
    opts.pairs ??
    (() => {
      const out: KeystoneVerifiedPair[] = [];
      for (let a = 0; a < numCams; a++) {
        for (let b = a + 1; b < numCams; b++) {
          const inliers = new Uint32Array(numPts * 2);
          for (let p = 0; p < numPts; p++) {
            inliers[p * 2] = p;
            inliers[p * 2 + 1] = p;
          }
          out.push({ imageA: a, imageB: b, inliers, planarFallback: false });
        }
      }
      return out;
    })();

  const graph = buildCorrespondenceGraph(numCams, imageOffset, pairs);
  const registered = opts.registeredMask ? opts.registeredMask.slice() : new Uint8Array(numCams).fill(1);
  const cap = Math.max(64, numPts * 2);
  const xyz = new Float64Array(cap * 3);
  const rgb = new Uint8Array(cap * 3);
  const hasColor = new Uint8Array(cap);
  const alive = new Uint8Array(cap);

  for (let p = 0; p < numPts; p++) {
    xyz[p * 3] = opts.pts[p][0];
    xyz[p * 3 + 1] = opts.pts[p][1];
    xyz[p * 3 + 2] = opts.pts[p][2];
    alive[p] = 1;
    for (let i = 0; i < numCams; i++) {
      if (registered[i]) pointOf[i * numPts + p] = p;
    }
  }

  const rotation = trueR.slice();
  const translation = trueT.slice();
  for (let i = 0; i < numCams; i++) {
    if (!registered[i]) {
      rotation.fill(0, i * 9, i * 9 + 9);
      translation.fill(0, i * 3, i * 3 + 3);
    }
  }

  return {
    trueR,
    trueT,
    state: {
      numCameras: 1,
      cameraIds: new Int32Array([1]),
      cameraModel: new Uint8Array([opts.model]),
      cameraColmapModelId: new Int32Array([opts.colmapModelId ?? CameraModelId.PINHOLE]),
      cameraWidth: new Int32Array([opts.width ?? 1000]),
      cameraHeight: new Int32Array([opts.height ?? 800]),
      cameraParams: opts.cameraParams.slice(),
      initialParams: opts.cameraParams.slice(),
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
      pointCount: numPts,
      xyz,
      rgb,
      hasColor,
      alive,
      pixelCenterOffset: opts.pixelCenterOffset ?? 0,
      maxAngleErrorRad: (2.0 * Math.PI) / 180.0,
      minTriangulationAngleRad: (1.5 * Math.PI) / 180.0,
      maxReprojectionErrorPx: 4.0,
    },
  };
}

describe('Keystone Wave 10 regressions', () => {
  it('selectGlobalGauge fixes a nonzero baseline axis in camera B frame for a 90° orbit pair and bundleAdjust converges', () => {
    const rng = makeRng(1001);
    const camA_R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const camB_R = rotY(Math.PI / 2); // 90° orbit around Y
    const camA_C: [number, number, number] = [0, 0, 0];
    const camB_C: [number, number, number] = [5, 0, 5];
    const camC_R = rotY(Math.PI / 4);
    const camC_C: [number, number, number] = [3.5, 0, 1.5];

    // Points positioned around (0, 0, 5) — visible to all three cameras (cam B looks along -X toward (0,0,5)).
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i < 30; i++) {
      pts.push([(rng() - 0.5) * 1.6, (rng() - 0.5) * 1.6, 5.0 + (rng() - 0.5) * 1.6]);
    }

    const params = Float64Array.from([800, 800, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    const { state } = makeSceneFromPoses({
      Rs: [camA_R, camB_R, camC_R],
      Cs: [camA_C, camB_C, camC_C],
      pts,
      cameraParams: params,
      model: KEYSTONE_CAMERA_MODEL.PINHOLE,
    });

    // Build exact 2-camera pair baseline check where cam A's baseline max coordinate maps to cam B's ZERO component.
    const twoCamR = new Float64Array([...camA_R, ...camB_R]);
    const twoCamT = new Float64Array([0, 0, 0, 0, 0, 5]); // C_b = [5,0,0], R_b = rotY(+pi/2) -> t_b = [0,0,5]
    // In cam A's frame: t_a - R_a R_b^T t_b = [5, 0, 0] -> max axis is 0 (X).
    // In cam B's frame: t_b - R_b R_a^T t_a = [0, 0, 5] -> axis 0 is ZERO, max axis is 2 (Z)!
    const comp2 = new Int32Array([0, 0]);
    const obs2 = new Uint8Array([1, 1]);

    const checkGauge = (covis?: ReadonlyMap<number, number> | Int32Array) => {
      const g = selectGlobalGauge(2, comp2, obs2, twoCamR, twoCamT, covis);
      expect(g.constantPose[0]).toBe(1);
      expect(g.fixedTranslation).toHaveLength(1);
      const { image, axis } = g.fixedTranslation[0];
      expect(image).toBe(1);
      // Compute b_B = t_b - R_b R_a^T t_a (camera B's frame).
      const bB = [twoCamT[3], twoCamT[4], twoCamT[5]];
      expect(Math.abs(bB[axis])).toBeGreaterThan(1.0);
      expect(axis).toBe(2);
    };

    checkGauge(); // fallback path
    checkGauge(new Map([[1, 20]])); // sparse Map covisibility path
    const denseCovis = new Int32Array(4);
    denseCovis[1] = 20;
    checkGauge(denseCovis); // dense Int32Array covisibility path

    // Perturb cameras 1 and 2 and verify bundleAdjust converges cleanly under the selected gauge.
    state.translation[3] += 0.15;
    state.translation[4] -= 0.1;
    state.translation[6] -= 0.12;
    state.translation[8] += 0.08;
    const obs = new Uint8Array([1, 1, 1]);
    const gauge = selectGlobalGauge(3, state.component, obs, state.rotation, state.translation);
    const ft = gauge.fixedTranslation[0];
    const fixedBefore = state.translation[ft.image * 3 + ft.axis];

    const stats = bundleAdjust(state, gauge, {
      refineFocalLength: false,
      refinePrincipalPoint: false,
      refineExtraParams: false,
      maxIterations: 80,
      functionTolerance: 1e-8,
    });
    expect(state.translation[ft.image * 3 + ft.axis]).toBe(fixedBefore);
    expect(stats.meanReprojErrorPx).toBeLessThan(0.05);
  });

  it('computes viewing rays for >=2 newly registered unposed images even when raysDirty starts false', () => {
    const rng = makeRng(2002);
    const numCams = 5;
    const Rs = Array.from({ length: numCams }, (_, i) => rotY(-((i - 2) * 0.14)));
    const Cs: Array<[number, number, number]> = Array.from({ length: numCams }, (_, i) => [
      (i - 2) * 0.9,
      0,
      0,
    ]);
    // 24 shared points observed by all cameras + 8 extra points observed ONLY by unposed cams 3 and 4.
    const sharedPts: Array<[number, number, number]> = [];
    for (let i = 0; i < 24; i++) {
      sharedPts.push([(rng() - 0.5) * 2.0, (rng() - 0.5) * 1.6, 5.0 + rng() * 2.5]);
    }
    const newOnlyPts: Array<[number, number, number]> = [];
    for (let i = 0; i < 8; i++) {
      newOnlyPts.push([1.0 + (rng() - 0.5) * 1.2, (rng() - 0.5) * 1.2, 5.5 + rng() * 2.0]);
    }
    const allPts = [...sharedPts, ...newOnlyPts];
    const totalPts = allPts.length;

    const params = Float64Array.from([800, 800, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    const regMask = new Uint8Array([1, 1, 1, 0, 0]);
    const { state } = makeSceneFromPoses({
      Rs,
      Cs,
      pts: allPts,
      cameraParams: params,
      model: KEYSTONE_CAMERA_MODEL.PINHOLE,
      registeredMask: regMask,
    });

    // Clear new-only points from initially registered images so they can ONLY be triangulated
    // once BOTH unposed images 3 and 4 are registered and have computed viewing rays.
    for (let p = sharedPts.length; p < totalPts; p++) {
      state.alive[p] = 0;
      for (let c = 0; c < numCams; c++) {
        state.pointOf[c * totalPts + p] = -1;
      }
    }

    // Precompute rays ONLY for initially registered images and mark raysDirty = false.
    state.raysDirty = true;
    ensureViewingRays(state);
    expect(state.raysDirty).toBe(false);
    // Confirm unposed images 3 and 4 start with all-zero rays.
    for (const img of [3, 4]) {
      for (let kp = state.imageOffset[img]; kp < state.imageOffset[img + 1]; kp++) {
        expect(state.rays[kp * 3 + 2]).toBe(0);
      }
    }

    const beforePts = state.pointCount;
    const added = registerUnposedImages(state, false, false, 12);
    expect(added).toBe(2);
    expect(state.registered[3]).toBe(1);
    expect(state.registered[4]).toBe(1);

    // Viewing rays must now be populated (unit length) for both newly registered images.
    for (const img of [3, 4]) {
      for (let kp = state.imageOffset[img]; kp < state.imageOffset[img + 1]; kp++) {
        const norm = Math.hypot(state.rays[kp * 3], state.rays[kp * 3 + 1], state.rays[kp * 3 + 2]);
        expect(norm).toBeCloseTo(1.0, 10);
      }
    }

    // New 3D points visible only to cams 3 and 4 must have been triangulated.
    expect(state.pointCount).toBeGreaterThan(beforePts);
    let newTriangulated = 0;
    for (let p = beforePts; p < state.pointCount; p++) {
      if (state.alive[p]) newTriangulated += 1;
    }
    expect(newTriangulated).toBe(newOnlyPts.length);

    // Also verify runKeystoneRounds path with raysDirty = false.
    const { state: state2 } = makeSceneFromPoses({
      Rs,
      Cs,
      pts: allPts,
      cameraParams: params,
      model: KEYSTONE_CAMERA_MODEL.PINHOLE,
      registeredMask: new Uint8Array([1, 1, 1, 0, 0]),
    });
    for (let p = sharedPts.length; p < totalPts; p++) {
      state2.alive[p] = 0;
      for (let c = 0; c < numCams; c++) state2.pointOf[c * totalPts + p] = -1;
    }
    state2.raysDirty = true;
    ensureViewingRays(state2);
    const res = runKeystoneRounds(state2, {
      numRounds: 2,
      numInnerIterations: 2,
      refineFocalLength: false,
      refineExtraParams: false,
      registerUnposed: true,
    });
    expect(res.status).toBe('ok');
    expect(state2.registered[3]).toBe(1);
    expect(state2.registered[4]).toBe(1);
  });

  it('recovers accurate pose and inliers in pure-TS solvePnpPose for distorted SIMPLE_RADIAL and OPENCV cameras', () => {
    const rng = makeRng(3003);
    const R = rotY(0.28);
    const C: [number, number, number] = [0.8, -0.3, 0.2];
    const t = [
      -(R[0] * C[0] + R[1] * C[1] + R[2] * C[2]),
      -(R[3] * C[0] + R[4] * C[1] + R[5] * C[2]),
      -(R[6] * C[0] + R[7] * C[1] + R[8] * C[2]),
    ];

    const configs = [
      {
        name: 'SIMPLE_RADIAL',
        kind: KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL,
        params: Float64Array.from([750, 500, 400, -0.25, 0, 0, 0, 0, 0, 0, 0, 0]),
      },
      {
        name: 'OPENCV',
        kind: KEYSTONE_CAMERA_MODEL.OPENCV,
        params: Float64Array.from([760, 790, 500, 400, -0.22, 0.06, 0.008, -0.006, 0, 0, 0, 0]),
      },
    ];

    const inlierCount = 24;
    const outlierCount = 6;
    const total = inlierCount + outlierCount;
    const worldPts = new Float64Array(total * 3);
    for (let i = 0; i < total; i++) {
      worldPts[i * 3] = (rng() - 0.5) * 4.0;
      worldPts[i * 3 + 1] = (rng() - 0.5) * 3.0;
      worldPts[i * 3 + 2] = 4.5 + rng() * 3.5;
    }

    for (const cfg of configs) {
      const imagePts = new Float64Array(total * 2);
      const uv = new Float64Array(2);
      for (let i = 0; i < total; i++) {
        const px = worldPts[i * 3];
        const py = worldPts[i * 3 + 1];
        const pz = worldPts[i * 3 + 2];
        const xc = R[0] * px + R[1] * py + R[2] * pz + t[0];
        const yc = R[3] * px + R[4] * py + R[5] * pz + t[1];
        const zc = R[6] * px + R[7] * py + R[8] * pz + t[2];
        expect(projectCamPoint(cfg.params, 0, cfg.kind, xc, yc, zc, uv, 0)).toBe(true);
        imagePts[i * 2] = uv[0] + (i >= inlierCount ? 140 : 0);
        imagePts[i * 2 + 1] = uv[1] - (i >= inlierCount ? 120 : 0);
      }

      const sol = solvePnpPose(worldPts, imagePts, total, cfg.params, 0, cfg.kind, 4.0, 500, 17);
      expect(sol, cfg.name).not.toBeNull();
      expect(sol!.inlierCount, cfg.name).toBe(inlierCount);
      for (let i = 0; i < inlierCount; i++) expect(sol!.inliers[i], `${cfg.name} inlier ${i}`).toBe(1);
      for (let i = inlierCount; i < total; i++) expect(sol!.inliers[i], `${cfg.name} outlier ${i}`).toBe(0);
      expect(mat3PoseErrorDeg(sol!.R, 0, Float64Array.from(R), 0), cfg.name).toBeLessThan(0.5);
      expect(Math.hypot(sol!.t[0] - t[0], sol!.t[1] - t[1], sol!.t[2] - t[2]), cfg.name).toBeLessThan(0.05);
    }
  });

  it('rejects behind-camera LM candidates in refinePoseCauchy and bundleAdjust', () => {
    const params = Float64Array.from([800, 800, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    // 5 well-conditioned points far in front, plus 1 valid point barely in front (zc = 0.05).
    const pts: Array<[number, number, number]> = [
      [-1.0, -0.8, 5.0],
      [1.0, -0.8, 5.0],
      [-1.0, 0.8, 5.0],
      [1.0, 0.8, 5.0],
      [0.0, 0.0, 6.0],
      [0.0, 0.0, 0.05], // barely in front of cam 0 at origin
    ];
    const { state } = makeSceneFromPoses({
      Rs: [
        [1, 0, 0, 0, 1, 0, 0, 0, 1],
        [1, 0, 0, 0, 1, 0, 0, 0, 1],
      ],
      Cs: [
        [0, 0, 0],
        [1.2, 0, 0],
      ],
      pts,
      cameraParams: params,
      model: KEYSTONE_CAMERA_MODEL.PINHOLE,
    });

    // Shift cam 0 observations of the 5 far points so LM wants to pull cam 0 backward (t_z < -0.5),
    // which would drop the near point (zc = 0.05) behind the camera if not rejected.
    const worldPts = new Float64Array(pts.length * 3);
    const imagePts = new Float64Array(pts.length * 2);
    const uv = new Float64Array(2);
    for (let i = 0; i < pts.length; i++) {
      worldPts[i * 3] = pts[i][0];
      worldPts[i * 3 + 1] = pts[i][1];
      worldPts[i * 3 + 2] = pts[i][2];
      // Project as if camera were at t_z = -0.6 (pulling zc of point 5 to -0.55 if accepted!).
      const zShift = i < 5 ? 0.6 : 0.0;
      projectCamPoint(params, 0, KEYSTONE_CAMERA_MODEL.PINHOLE, pts[i][0], pts[i][1], pts[i][2] + zShift, uv, 0);
      imagePts[i * 2] = uv[0];
      imagePts[i * 2 + 1] = uv[1];
    }

    const refined = refinePoseCauchy(state, 0, worldPts, imagePts, pts.length, false, false, 50);
    expect(refined.ok).toBe(true);
    // Point 5 must remain strictly in front of camera 0.
    const zcNear =
      state.rotation[6] * pts[5][0] +
      state.rotation[7] * pts[5][1] +
      state.rotation[8] * pts[5][2] +
      state.translation[2];
    expect(zcNear).toBeGreaterThan(0);

    // Verify bundleAdjust similarly refuses to accept a candidate step pushing an initially valid observation behind camera.
    const baState = makeSceneFromPoses({
      Rs: [
        [1, 0, 0, 0, 1, 0, 0, 0, 1],
        [1, 0, 0, 0, 1, 0, 0, 0, 1],
      ],
      Cs: [
        [0, 0, 0],
        [0.8, 0, 0],
      ],
      pts,
      cameraParams: params,
      model: KEYSTONE_CAMERA_MODEL.PINHOLE,
    }).state;
    // Perturb cam 1 t_z slightly while keeping near point barely in front (zc = 0.05).
    baState.translation[5] = 0.6;
    const gauge = selectGlobalGauge(2, baState.component, new Uint8Array([1, 1]), baState.rotation, baState.translation);
    const stats = bundleAdjust(baState, gauge, {
      refineFocalLength: false,
      refinePrincipalPoint: false,
      refineExtraParams: false,
      maxIterations: 40,
      functionTolerance: 1e-8,
    });
    expect(Number.isFinite(stats.finalCost)).toBe(true);
    expect(stats.finalCost).toBeLessThanOrEqual(stats.initialCost + 1e-12);
    for (let i = 0; i < 2; i++) {
      const ro = i * 9;
      const to = i * 3;
      for (let p = 0; p < pts.length; p++) {
        const zc =
          baState.rotation[ro + 6] * baState.xyz[p * 3] +
          baState.rotation[ro + 7] * baState.xyz[p * 3 + 1] +
          baState.rotation[ro + 8] * baState.xyz[p * 3 + 2] +
          baState.translation[to + 2];
        expect(zc).toBeGreaterThan(0);
      }
    }
  });

  it('solvePcgSchur returns true when rhsY === 0 for numY > 900', () => {
    // 152 cameras -> 151 free poses * 6 - 1 gauge = 905 > DENSE_SCHUR_MAX_SIZE (900).
    const numCams = 152;
    const numPts = numCams;
    const params = Float64Array.from([800, 800, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    const R = Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const rotation = new Float64Array(numCams * 9);
    const translation = new Float64Array(numCams * 3);
    for (let i = 0; i < numCams; i++) {
      rotation.set(R, i * 9);
      translation[i * 3] = -i * 0.5;
    }

    // Ring of 2-view tracks so every camera is connected in component 0 and numObs = 304 (very fast).
    const imageOffset = new Int32Array(numCams + 1);
    for (let i = 0; i <= numCams; i++) imageOffset[i] = i * 2;
    const numKeypoints = numCams * 2;
    const xy = new Float64Array(numKeypoints * 2);
    const imageOf = new Int32Array(numKeypoints);
    const pointOf = new Int32Array(numKeypoints);
    const xyz = new Float64Array(numPts * 3);
    const alive = new Uint8Array(numPts).fill(1);
    const uv = new Float64Array(2);

    for (let p = 0; p < numPts; p++) {
      const a = p;
      const b = (p + 1) % numCams;
      const px = (a * 0.5 + b * 0.5) * 0.5;
      const py = (p % 5) * 0.1;
      const pz = 5.0;
      xyz[p * 3] = px;
      xyz[p * 3 + 1] = py;
      xyz[p * 3 + 2] = pz;

      const kpA = a * 2;
      const kpB = b * 2 + 1;
      imageOf[kpA] = a;
      imageOf[kpB] = b;
      pointOf[kpA] = p;
      pointOf[kpB] = p;

      projectCamPoint(params, 0, KEYSTONE_CAMERA_MODEL.PINHOLE, px + translation[a * 3], py, pz, uv, 0);
      xy[kpA * 2] = uv[0];
      xy[kpA * 2 + 1] = uv[1];
      projectCamPoint(params, 0, KEYSTONE_CAMERA_MODEL.PINHOLE, px + translation[b * 3], py, pz, uv, 0);
      xy[kpB * 2] = uv[0];
      xy[kpB * 2 + 1] = uv[1];
    }

    const state: KeystoneSceneState = {
      numCameras: 1,
      cameraIds: new Int32Array([1]),
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.PINHOLE]),
      cameraColmapModelId: new Int32Array([CameraModelId.PINHOLE]),
      cameraWidth: new Int32Array([1000]),
      cameraHeight: new Int32Array([800]),
      cameraParams: params.slice(),
      initialParams: params.slice(),
      numImages: numCams,
      imageIds: Int32Array.from({ length: numCams }, (_, i) => i + 1),
      imageNames: Array.from({ length: numCams }, (_, i) => `cam_${i}.jpg`),
      imageUuids: Array.from({ length: numCams }, (_, i) => `cam-${i}`),
      imageCamera: new Int32Array(numCams),
      registered: new Uint8Array(numCams).fill(1),
      rotation,
      translation,
      component: new Int32Array(numCams),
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
      alive,
      pixelCenterOffset: 0,
      maxAngleErrorRad: (2.0 * Math.PI) / 180.0,
      minTriangulationAngleRad: (1.5 * Math.PI) / 180.0,
      maxReprojectionErrorPx: 4.0,
    };

    const gauge = selectGlobalGauge(
      numCams,
      state.component,
      new Uint8Array(numCams).fill(1),
      state.rotation,
      state.translation,
    );
    // Negative gradientTolerance forces LM to enter the loop even at exact zero gradient/RHS.
    // solvePcgSchur returning true yields invalidSteps=0 and exits via trust-region radius < 1e-32 at iter 15
    // (1e4 / 2^(15*16/2) < 1e-32), whereas returning false would hit invalidSteps===10 at iter 10.
    const stats = bundleAdjust(state, gauge, {
      refineFocalLength: false,
      refinePrincipalPoint: false,
      refineExtraParams: false,
      maxIterations: 20,
      functionTolerance: 1e-8,
      gradientTolerance: -1,
    });
    expect(stats.iterations).toBe(15);
    expect(stats.finalCost).toBeCloseTo(0, 12);
  });

  it('round-trips FULL_OPENCV (k4..k6), keeps shared cameras shared, and preserves imported PINHOLE through commitAdapter -> buildColmapFromWebSfm', async () => {
    const fullParams = [900, 880, 640.5, 360.5, -0.22, 0.07, -0.001, 0.0015, -0.01, 0.02, 0.005, 0.001];
    const pinholeParams = [800, 800, 500.5, 400.5];

    const cameras = new Map<number, Camera>([
      [1, { cameraId: 1, modelId: CameraModelId.FULL_OPENCV, width: 1280, height: 720, params: fullParams }],
      [2, { cameraId: 2, modelId: CameraModelId.PINHOLE, width: 1000, height: 800, params: pinholeParams }],
    ]);

    const pt: Point3D = {
      point3DId: 1n,
      xyz: [0, 0, 5],
      rgb: [120, 130, 140],
      error: 0,
      track: [
        { imageId: 1, point2DIdx: 0 },
        { imageId: 2, point2DIdx: 0 },
        { imageId: 3, point2DIdx: 0 },
      ],
    };

    const images = new Map<number, Image>([
      [1, { imageId: 1, qvec: [1, 0, 0, 0], tvec: [0, 0, 0], cameraId: 1, name: 'a.jpg', points2D: [{ xy: [640.5, 360.5], point3DId: 1n }] }],
      [2, { imageId: 2, qvec: [1, 0, 0, 0], tvec: [0.5, 0, 0], cameraId: 1, name: 'b.jpg', points2D: [{ xy: [730.5, 360.5], point3DId: 1n }] }],
      [3, { imageId: 3, qvec: [1, 0, 0, 0], tvec: [-0.5, 0, 0], cameraId: 2, name: 'c.jpg', points2D: [{ xy: [420.5, 400.5], point3DId: 1n }] }],
    ]);

    const serialized = buildKeystoneStateFromDataset(
      { cameras, images, points3D: new Map([[1n, pt]]) },
      [
        { uuid: 'u-a', name: 'a.jpg', width: 1280, height: 720 },
        { uuid: 'u-b', name: 'b.jpg', width: 1280, height: 720 },
        { uuid: 'u-c', name: 'c.jpg', width: 1000, height: 800 },
      ],
    );
    const state: KeystoneSceneState = {
      ...serialized,
      rays: new Float64Array(serialized.numKeypoints * 3),
      raysDirty: true,
      maxAngleErrorRad: (2 * Math.PI) / 180,
      minTriangulationAngleRad: (1.5 * Math.PI) / 180,
      maxReprojectionErrorPx: 4,
    };

    const serCams = stateToSerializedCameras(state);
    expect(serCams[0].distortion?.k4).toBeCloseTo(0.02, 12);
    expect(serCams[0].distortion?.k5).toBeCloseTo(0.005, 12);
    expect(serCams[0].distortion?.k6).toBeCloseTo(0.001, 12);
    expect(serCams[0].groupKey).toBe(serCams[1].groupKey);
    expect(serCams[2].modelKind).toBe(KEYSTONE_CAMERA_MODEL.PINHOLE);

    const dimsByUuid = new Map([
      ['u-a', { width: 1280, height: 720 }],
      ['u-b', { width: 1280, height: 720 }],
      ['u-c', { width: 1000, height: 800 }],
    ]);
    const solvedCameras = serCams.map((c) => mapKeystoneCamera(c, dimsByUuid));
    const solvedPoints = mapKeystonePoints(stateToPackedPoints(state), solvedCameras);

    const overlay = makeInMemoryOverlay();
    const commit = await buildColmapFromWebSfm({
      solvedCameras,
      solvedPoints,
      photos: [
        { uuid: 'u-a', path: 'images/a.jpg' as VfsPath, registeredName: 'a.jpg' },
        { uuid: 'u-b', path: 'images/b.jpg' as VfsPath, registeredName: 'b.jpg' },
        { uuid: 'u-c', path: 'images/c.jpg' as VfsPath, registeredName: 'c.jpg' },
      ],
      viewsAlreadyDistorted: true,
      // Use 'radial' intentionally to confirm imported PINHOLE stays PINHOLE instead of switching.
      lensModel: 'radial',
      overlay,
    });

    const parsedCams = parseCamerasBinary(await readBlobArrayBuffer(commit.camerasFile));
    const parsedImgs = parseImagesBinary(await readBlobArrayBuffer(commit.imagesFile), false);

    // Only 2 cameras in cameras.bin (shared FULL_OPENCV cam kept shared, PINHOLE stays separate).
    expect(parsedCams.size).toBe(2);
    expect(parsedImgs.get(1)!.cameraId).toBe(parsedImgs.get(2)!.cameraId);
    expect(parsedImgs.get(3)!.cameraId).not.toBe(parsedImgs.get(1)!.cameraId);

    const outFull = parsedCams.get(parsedImgs.get(1)!.cameraId)!;
    expect(outFull.modelId).toBe(CameraModelId.FULL_OPENCV);
    expect(outFull.params).toHaveLength(12);
    expect(outFull.params[8]).toBeCloseTo(-0.01, 12);
    expect(outFull.params[9]).toBeCloseTo(0.02, 12);
    expect(outFull.params[10]).toBeCloseTo(0.005, 12);
    expect(outFull.params[11]).toBeCloseTo(0.001, 12);

    const outPinhole = parsedCams.get(parsedImgs.get(3)!.cameraId)!;
    expect(outPinhole.modelId).toBe(CameraModelId.PINHOLE);
    expect(outPinhole.params).toEqual(pinholeParams);
  });

  it('rejects unsupported camera models with a clean descriptive error', async () => {
    const unsupportedModels: CameraModelId[] = [
      CameraModelId.OPENCV_FISHEYE,
      CameraModelId.SIMPLE_RADIAL_FISHEYE,
      CameraModelId.EUCM,
    ];
    const buf = new Float64Array(CAMERA_PARAM_STRIDE);

    for (const modelId of unsupportedModels) {
      expect(() => colmapModelToKeystone(modelId)).toThrow(
        new RegExp(`does not support camera model ID ${modelId}`),
      );
      expect(() => packColmapParams(modelId, [500, 500, 320, 240], 640, 480, buf, 0)).toThrow(
        new RegExp(`does not support camera model ID ${modelId}`),
      );

      const cameras = new Map<number, Camera>([
        [7, { cameraId: 7, modelId, width: 640, height: 480, params: [500, 500, 320, 240, 0, 0, 0, 0] }],
      ]);
      expect(() =>
        buildKeystoneStateFromDataset({ cameras, images: new Map() }, []),
      ).toThrow(new RegExp(`camera 7 model ID ${modelId}`));

      await expect(
        runKeystoneRefinement({
          dataset: { cameras, images: new Map() },
          sceneId: 'unsupported',
          images: [],
        }),
      ).rejects.toThrow(new RegExp(`camera 7 model ID ${modelId}`));
    }
  });

  it('preserves track integrity: failedKp isolation, mergeTracks image-uniqueness, and zero-norm ray skipping', () => {
    const params = Float64Array.from([800, 800, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);

    // 1. failedKp does not poison neighbor keypoints with independent valid neighbors.
    // 3 cameras: cam 0 at origin, cam 1 at x=0.01 (tiny baseline ~0.11° < 1.5° -> kp 0 fails!),
    // cam 2 at x=1.5 (good baseline with cam 1!).
    const R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const { state: failState } = makeSceneFromPoses({
      Rs: [R, R, R],
      Cs: [
        [0, 0, 0],
        [0.01, 0, 0], // tiny angle with cam 0
        [1.5, 0, 0],  // good angle with cam 1
      ],
      pts: [[0, 0, 5]],
      cameraParams: params,
      model: KEYSTONE_CAMERA_MODEL.PINHOLE,
      pairs: [
        { imageA: 0, imageB: 1, inliers: new Uint32Array([0, 0]), planarFallback: false },
        { imageA: 1, imageB: 2, inliers: new Uint32Array([0, 0]), planarFallback: false },
      ],
    });
    failState.alive[0] = 0;
    failState.pointCount = 0;
    failState.pointOf.fill(-1);
    // Confirm kp 0 genuinely fails on its own (angle ~0.11° < 1.5°), marking failedKp[0] = 1.
    expect(triangulateImages(failState, new Uint8Array([1, 0, 0]))).toBe(0);
    // Full pass runs img 0 (sets failedKp[0]=1) then img 1: kp 1 must NOT be poisoned by failedKp[0].
    const addedFromValid = triangulateImages(failState);
    expect(addedFromValid).toBe(3);
    expect(failState.pointOf[1]).toBeGreaterThanOrEqual(0);
    expect(failState.pointOf[2]).toBe(failState.pointOf[1]);

    // 2. mergeTracks rejects merges sharing any image ID.
    const { state: mergeState } = makeSceneFromPoses({
      Rs: [R, R, R],
      Cs: [
        [0, 0, 0],
        [1.0, 0, 0],
        [2.0, 0, 0],
      ],
      pts: [
        [0, 0, 5],
        [0, 0, 5], // identical 3D point
      ],
      cameraParams: params,
      model: KEYSTONE_CAMERA_MODEL.PINHOLE,
      pairs: [
        { imageA: 0, imageB: 1, inliers: new Uint32Array([0, 0, 1, 1]), planarFallback: false },
        { imageA: 1, imageB: 2, inliers: new Uint32Array([0, 1]), planarFallback: false },
      ],
    });
    // Track 0 observed by (img 0 kp 0, img 1 kp 0); Track 1 observed by (img 0 kp 1, img 2 kp 1).
    // They share image 0 AND are linked by correspondence (img 1 kp 0 <-> img 2 kp 1)!
    mergeState.pointOf.fill(-1);
    mergeState.pointOf[0] = 0; // img 0, kp 0
    mergeState.pointOf[2] = 0; // img 1, kp 0
    mergeState.pointOf[1] = 1; // img 0, kp 1
    mergeState.pointOf[5] = 1; // img 2, kp 1
    // Also link img 1 kp 0 (global 2) to img 2 kp 1 (global 5) via verified pair above.
    const mergedCount = mergeTracks(mergeState);
    expect(mergedCount).toBe(0);
    expect(mergeState.alive[0]).toBe(1);
    expect(mergeState.alive[1]).toBe(1);

    // 3. Zero-norm rays are skipped cleanly without NaNs or attaching invalid keypoints.
    const { state: rayState } = makeSceneFromPoses({
      Rs: [R, R, R],
      Cs: [
        [0, 0, 0],
        [1.0, 0, 0],
        [2.0, 0, 0],
      ],
      pts: [[0, 0, 5]],
      cameraParams: params,
      model: KEYSTONE_CAMERA_MODEL.PINHOLE,
    });
    rayState.alive[0] = 0;
    rayState.pointCount = 0;
    rayState.pointOf.fill(-1);
    rayState.raysDirty = true;
    ensureViewingRays(rayState);
    // Zero out cam 0's ray (simulating failed undistortion).
    rayState.rays[0] = 0;
    rayState.rays[1] = 0;
    rayState.rays[2] = 0;

    const centers = new Float64Array(9);
    for (let i = 0; i < 3; i++) cameraCenterInto(rayState.rotation, rayState.translation, i, centers, i * 3);
    const inlierMask = new Uint8Array(3);
    const triRes = estimatePointLoRansac(
      rayState.rotation,
      rayState.translation,
      rayState.rays,
      rayState.imageOf,
      centers,
      Int32Array.from([0, 1, 2]),
      3,
      (2 * Math.PI) / 180,
      (1.5 * Math.PI) / 180,
      inlierMask,
    );
    expect(triRes.ok).toBe(true);
    expect(inlierMask[0]).toBe(0);
    expect(inlierMask[1]).toBe(1);
    expect(inlierMask[2]).toBe(1);

    const mvOut = new Float64Array(3);
    expect(
      triangulateMultiView(
        rayState.rotation,
        rayState.translation,
        rayState.rays,
        rayState.imageOf,
        Int32Array.from([0, 1, 2]),
        new Uint8Array([1, 1, 1]),
        3,
        mvOut,
        0,
      ),
    ).toBe(true);
    expect(Number.isFinite(mvOut[0]) && Number.isFinite(mvOut[1]) && Number.isFinite(mvOut[2])).toBe(true);

    expect(triangulateImages(rayState)).toBe(2);
    expect(rayState.pointOf[0]).toBe(-1);
    expect(rayState.pointOf[1]).toBeGreaterThanOrEqual(0);
    expect(rayState.pointOf[2]).toBe(rayState.pointOf[1]);

    // Retriangulate also skips zero-norm ray kp 0 cleanly.
    rayState.pointOf[0] = -1;
    expect(retriangulate(rayState)).toBe(0);
    expect(rayState.pointOf[0]).toBe(-1);
    expect(UNMATCHED_POINT3D_ID).toBe(-1n);
  });

  it('rejects non-positive focal lengths, folding distortion Jacobians, bogus BA steps, and leaves raysDirty false when 0 steps accepted', () => {
    const out = new Float64Array(2);
    const dPt = new Float64Array(6);
    const dPar = new Float64Array(2 * CAMERA_PARAM_STRIDE);

    // Non-positive focal lengths rejected by projectCamPoint & projectCamPointWithJacobian.
    const badFocal = Float64Array.from([0, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(projectCamPoint(badFocal, 0, KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE, 0.1, 0.1, 1.0, out, 0)).toBe(false);
    expect(projectCamPoint(badFocal, 0, KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, 0.1, 0.1, 1.0, out, 0)).toBe(false);
    const badFy = Float64Array.from([800, -10, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(projectCamPoint(badFy, 0, KEYSTONE_CAMERA_MODEL.PINHOLE, 0.1, 0.1, 1.0, out, 0)).toBe(false);
    expect(projectCamPoint(badFy, 0, KEYSTONE_CAMERA_MODEL.OPENCV, 0.1, 0.1, 1.0, out, 0)).toBe(false);

    // Folding radial distortion Jacobian rejected for SIMPLE_RADIAL, RADIAL, and OPENCV.
    const foldSimpleRadial = Float64Array.from([800, 500, 400, -0.5, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(
      projectCamPointWithJacobian(foldSimpleRadial, 0, KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, 1.2, 0.0, 1.0, out, dPt, dPar),
    ).toBe(false);
    const foldRadial = Float64Array.from([800, 500, 400, -0.5, -0.1, 0, 0, 0, 0, 0, 0, 0]);
    expect(
      projectCamPointWithJacobian(foldRadial, 0, KEYSTONE_CAMERA_MODEL.RADIAL, 1.2, 0.0, 1.0, out, dPt, dPar),
    ).toBe(false);
    const foldOpencv = Float64Array.from([800, 800, 500, 400, -0.5, 0, 0, 0, 0, 0, 0, 0]);
    expect(
      projectCamPointWithJacobian(foldOpencv, 0, KEYSTONE_CAMERA_MODEL.OPENCV, 1.2, 0.0, 1.0, out, dPt, dPar),
    ).toBe(false);

    // Verify 0 accepted LM steps does NOT set raysDirty = true.
    const params = Float64Array.from([800, 800, 500, 400, 0, 0, 0, 0, 0, 0, 0, 0]);
    const pts: Array<[number, number, number]> = [
      [-1, -1, 5],
      [1, -1, 5],
      [-1, 1, 5],
      [1, 1, 5],
      [0, 0, 6],
    ];
    const { state } = makeSceneFromPoses({
      Rs: [
        [1, 0, 0, 0, 1, 0, 0, 0, 1],
        [1, 0, 0, 0, 1, 0, 0, 0, 1],
      ],
      Cs: [
        [0, 0, 0],
        [1.0, 0, 0],
      ],
      pts,
      cameraParams: params,
      model: KEYSTONE_CAMERA_MODEL.PINHOLE,
    });
    state.raysDirty = false;
    const gauge = selectGlobalGauge(2, state.component, new Uint8Array([1, 1]), state.rotation, state.translation);
    const zeroStats = bundleAdjust(state, gauge, {
      refineFocalLength: true,
      refinePrincipalPoint: false,
      refineExtraParams: false,
      maxIterations: 10,
      functionTolerance: 1e-8,
      gradientTolerance: 1e-4,
    });
    expect(zeroStats.iterations).toBe(0);
    expect(state.raysDirty).toBe(false);

    // Verify existingCsr respects pointOf mutations from filterNegativeDepth without rebuild.
    const csr = buildPointObsCSR(state);
    state.pointOf[0] = -1; // detach obs of point 0 from img 0 (leaving only 1 obs -> skipped)
    state.translation[3] += 0.05;
    const csrStats = bundleAdjust(state, gauge, {
      refineFocalLength: false,
      refinePrincipalPoint: false,
      refineExtraParams: false,
      maxIterations: 20,
      functionTolerance: 1e-8,
      existingCsr: csr,
    });
    expect(csrStats.numObservations).toBe((pts.length - 1) * 2);
    expect(csrStats.meanReprojErrorPx).toBeLessThan(0.05);
  });

  it('selectGlobalGauge down-weights near-zero-baseline pairs using median baseline', () => {
    const R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const rotation = new Float64Array([...R, ...R, ...R, ...R]);
    // Cam 0 at origin, cam 1 almost coincident (baseline 0.01), cams 2 & 3 at x=2.0 and x=4.0.
    const translation = new Float64Array([
      0, 0, 0,
      -0.01, 0, 0,
      -2.0, 0, 0,
      -4.0, 0, 0,
    ]);
    const comp = new Int32Array([0, 0, 0, 0]);
    const obs = new Uint8Array([1, 1, 1, 1]);

    // Map covisibility: pair (0,1) has huge covisibility (500) but tiny baseline (0.01);
    // pairs (0,2) and (2,3) have lower covisibility (200, 150) but healthy baseline (2.0).
    const covisMap = new Map<number, number>([
      [0 * 4 + 1, 500],
      [0 * 4 + 2, 200],
      [2 * 4 + 3, 150],
    ]);
    const gMap = selectGlobalGauge(4, comp, obs, rotation, translation, covisMap);
    expect(gMap.constantPose[0]).toBe(1);
    expect(gMap.fixedTranslation).toHaveLength(1);
    expect(gMap.fixedTranslation[0].image).toBe(2);

    // Flat Int32Array covisibility path produces the same result.
    const covisArr = new Int32Array(16);
    covisArr[0 * 4 + 1] = 500;
    covisArr[0 * 4 + 2] = 200;
    covisArr[2 * 4 + 3] = 150;
    const gArr = selectGlobalGauge(4, comp, obs, rotation, translation, covisArr);
    expect(gArr.constantPose[0]).toBe(1);
    expect(gArr.fixedTranslation).toHaveLength(1);
    expect(gArr.fixedTranslation[0].image).toBe(2);
  });

  it('converges accurately in PCG mode (numY > 900) with fused applySchur and pre-accumulated pose/camera blocks', () => {
    const rng = makeRng(4004);
    // 151 cameras with 1 shared SIMPLE_RADIAL camera (4 free intrinsics):
    // 150 free poses * 6 - 1 gauge + 4 intrinsics = 903 > DENSE_SCHUR_MAX_SIZE (900).
    const numCams = 151;
    const numPts = numCams * 2;
    const params = Float64Array.from([800, 500, 400, -0.05, 0, 0, 0, 0, 0, 0, 0, 0]);
    const R = Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const rotation = new Float64Array(numCams * 9);
    const translation = new Float64Array(numCams * 3);
    for (let i = 0; i < numCams; i++) {
      rotation.set(R, i * 9);
      translation[i * 3] = -i * 0.4;
    }

    const ptObs: number[][] = Array.from({ length: numPts }, () => []);
    const xyz = new Float64Array(numPts * 3);
    // Non-wrapping linear strip of 3-view tracks keeps all observations within the lens FOV.
    for (let p = 0; p < numPts; p++) {
      const baseCam = p % (numCams - 2);
      const cams = [baseCam, baseCam + 1, baseCam + 2];
      const cx = (cams[0] * 0.4 + cams[1] * 0.4 + cams[2] * 0.4) / 3;
      xyz[p * 3] = cx + (rng() - 0.5) * 0.6;
      xyz[p * 3 + 1] = (rng() - 0.5) * 1.2;
      xyz[p * 3 + 2] = 5.0 + rng() * 1.5;
      for (const c of cams) ptObs[p].push(c);
    }

    const imgCounts = new Int32Array(numCams);
    for (let p = 0; p < numPts; p++) for (const c of ptObs[p]) imgCounts[c] += 1;
    const imageOffset = new Int32Array(numCams + 1);
    for (let i = 0; i < numCams; i++) imageOffset[i + 1] = imageOffset[i] + imgCounts[i];
    const numKeypoints = imageOffset[numCams];
    const xy = new Float64Array(numKeypoints * 2);
    const imageOf = new Int32Array(numKeypoints);
    const pointOf = new Int32Array(numKeypoints);
    const write = new Int32Array(imageOffset.subarray(0, numCams));
    const uv = new Float64Array(2);

    for (let p = 0; p < numPts; p++) {
      const px = xyz[p * 3];
      const py = xyz[p * 3 + 1];
      const pz = xyz[p * 3 + 2];
      for (const c of ptObs[p]) {
        const kp = write[c]++;
        imageOf[kp] = c;
        pointOf[kp] = p;
        const xc = px + translation[c * 3];
        const yc = py + translation[c * 3 + 1];
        const zc = pz + translation[c * 3 + 2];
        projectCamPoint(params, 0, KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, xc, yc, zc, uv, 0);
        xy[kp * 2] = uv[0];
        xy[kp * 2 + 1] = uv[1];
      }
    }

    const perturbedParams = params.slice();
    perturbedParams[0] = 815; // slight focal perturbation
    perturbedParams[3] = -0.03; // slight k1 perturbation
    const perturbedT = translation.slice();
    for (let i = 2; i < numCams; i++) perturbedT[i * 3 + 1] += (rng() - 0.5) * 0.04;

    const state: KeystoneSceneState = {
      numCameras: 1,
      cameraIds: new Int32Array([1]),
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL]),
      cameraColmapModelId: new Int32Array([CameraModelId.SIMPLE_RADIAL]),
      cameraWidth: new Int32Array([1000]),
      cameraHeight: new Int32Array([800]),
      cameraParams: perturbedParams,
      initialParams: perturbedParams.slice(),
      numImages: numCams,
      imageIds: Int32Array.from({ length: numCams }, (_, i) => i + 1),
      imageNames: Array.from({ length: numCams }, (_, i) => `cam_${i}.jpg`),
      imageUuids: Array.from({ length: numCams }, (_, i) => `cam-${i}`),
      imageCamera: new Int32Array(numCams),
      registered: new Uint8Array(numCams).fill(1),
      rotation,
      translation: perturbedT,
      component: new Int32Array(numCams),
      imageOffset,
      numKeypoints,
      xy,
      imageOf,
      pointOf,
      rays: new Float64Array(numKeypoints * 3),
      raysDirty: false,
      corrPtr: new Int32Array(numKeypoints + 1),
      corrTarget: new Int32Array(0),
      pairImages: new Int32Array(0),
      matchPtr: new Int32Array(1),
      matchKpA: new Int32Array(0),
      matchKpB: new Int32Array(0),
      pointCount: numPts,
      xyz: xyz.slice(),
      rgb: new Uint8Array(numPts * 3),
      hasColor: new Uint8Array(numPts),
      alive: new Uint8Array(numPts).fill(1),
      pixelCenterOffset: 0,
      maxAngleErrorRad: (2.0 * Math.PI) / 180.0,
      minTriangulationAngleRad: (1.5 * Math.PI) / 180.0,
      maxReprojectionErrorPx: 4.0,
    };

    const gauge = selectGlobalGauge(
      numCams,
      state.component,
      new Uint8Array(numCams).fill(1),
      state.rotation,
      state.translation,
    );
    const stats = bundleAdjust(state, gauge, {
      refineFocalLength: true,
      refinePrincipalPoint: true,
      refineExtraParams: true,
      maxIterations: 20,
      functionTolerance: 1e-8,
    });
    expect(stats.finalCost).toBeLessThan(stats.initialCost * 0.05);
    expect(stats.meanReprojErrorPx).toBeLessThan(0.5);
    expect(state.raysDirty).toBe(true);
  });
});
