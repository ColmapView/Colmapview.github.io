import { describe, expect, it } from 'vitest';
import { CameraModelId } from '../../../types/colmap';
import {
  hasMonotonicSensorDistortion,
  nextProgressiveCameraModel,
  packColmapParams,
  projectCamPoint,
  promoteCameraParamsInPlace,
} from '../cameraModels';
import { tryProgressiveCameraPromotion } from '../progressiveCamera';
import { runKeystoneRoundsAsync } from '../refiner';
import { bundleAdjust } from '../schurBa';
import {
  CAMERA_PARAM_STRIDE,
  KEYSTONE_CAMERA_MODEL,
  type GaugeConstraint,
  type KeystoneCameraModelKind,
  type KeystoneSceneState,
} from '../types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianRand(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function rotY(theta: number): Float64Array {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return new Float64Array([c, 0, s, 0, 1, 0, -s, 0, c]);
}

function buildSyntheticScene(options: {
  trueModel: CameraModelId;
  trueParams: readonly number[];
  initModel: CameraModelId;
  initParams: readonly number[];
  numViews: number;
  numPts: number;
  noisePx?: number;
  centerOnly?: boolean;
  seed?: number;
}): { state: KeystoneSceneState; gauge: GaugeConstraint } {
  const width = 1000;
  const height = 800;
  const rng = mulberry32(options.seed ?? 42);
  const noisePx = options.noisePx ?? 0;

  const trueBuf = new Float64Array(CAMERA_PARAM_STRIDE);
  const trueKind = packColmapParams(options.trueModel, options.trueParams, width, height, trueBuf, 0);

  const initBuf = new Float64Array(CAMERA_PARAM_STRIDE);
  const initKind = packColmapParams(options.initModel, options.initParams, width, height, initBuf, 0);

  const rotation = new Float64Array(options.numViews * 9);
  const translation = new Float64Array(options.numViews * 3);
  for (let i = 0; i < options.numViews; i++) {
    const yaw = ((i - (options.numViews - 1) * 0.5) / Math.max(1, options.numViews - 1)) * 0.45;
    const R = rotY(yaw);
    rotation.set(R, i * 9);
    const tx = -Math.sin(yaw) * 4.0;
    const ty = (rng() - 0.5) * 0.35;
    const tz = 4.5 + (rng() - 0.5) * 0.2;
    translation[i * 3] = tx;
    translation[i * 3 + 1] = ty;
    translation[i * 3 + 2] = tz;
  }

  // Generate 3D points spanning wide sensor angles (or center-only if requested).
  const xyz = new Float64Array(options.numPts * 3);
  const projOut = new Float64Array(2);
  const xyList: number[] = [];
  const imgOfList: number[] = [];
  const ptOfList: number[] = [];
  const imageOffset = new Int32Array(options.numViews + 1);
  const perViewObs: Array<Array<{ pt: number; u: number; v: number }>> = Array.from(
    { length: options.numViews },
    () => [],
  );

  let ptCount = 0;
  for (let p = 0; p < options.numPts * 4 && ptCount < options.numPts; p++) {
    const spanX = options.centerOnly ? 1.2 : 4.6;
    const spanY = options.centerOnly ? 0.9 : 3.6;
    const wx = (rng() * 2 - 1) * spanX;
    const wy = (rng() * 2 - 1) * spanY;
    const wz = (rng() * 2 - 1) * 1.2;

    const vis: Array<{ img: number; u: number; v: number }> = [];
    for (let i = 0; i < options.numViews; i++) {
      const ro = i * 9;
      const to = i * 3;
      const xc = rotation[ro] * wx + rotation[ro + 1] * wy + rotation[ro + 2] * wz + translation[to];
      const yc = rotation[ro + 3] * wx + rotation[ro + 4] * wy + rotation[ro + 5] * wz + translation[to + 1];
      const zc = rotation[ro + 6] * wx + rotation[ro + 7] * wy + rotation[ro + 8] * wz + translation[to + 2];
      if (!projectCamPoint(trueBuf, 0, trueKind, xc, yc, zc, projOut, 0)) continue;
      const u = projOut[0];
      const v = projOut[1];
      if (u < 15 || u > width - 15 || v < 15 || v > height - 15) continue;
      vis.push({
        img: i,
        u: u + (noisePx > 0 ? gaussianRand(rng) * noisePx : 0),
        v: v + (noisePx > 0 ? gaussianRand(rng) * noisePx : 0),
      });
    }
    if (vis.length < 4) continue;
    xyz[ptCount * 3] = wx;
    xyz[ptCount * 3 + 1] = wy;
    xyz[ptCount * 3 + 2] = wz;
    for (const o of vis) {
      perViewObs[o.img].push({ pt: ptCount, u: o.u, v: o.v });
    }
    ptCount += 1;
  }

  for (let i = 0; i < options.numViews; i++) {
    imageOffset[i] = xyList.length / 2;
    for (const o of perViewObs[i]) {
      xyList.push(o.u, o.v);
      imgOfList.push(i);
      ptOfList.push(o.pt);
    }
  }
  const numKeypoints = xyList.length / 2;
  imageOffset[options.numViews] = numKeypoints;

  const state: KeystoneSceneState = {
    numCameras: 1,
    cameraIds: new Int32Array([1]),
    cameraModel: new Uint8Array([initKind]),
    cameraColmapModelId: new Int32Array([options.initModel]),
    cameraWidth: new Int32Array([width]),
    cameraHeight: new Int32Array([height]),
    cameraParams: initBuf,
    initialParams: initBuf.slice(),
    numImages: options.numViews,
    imageIds: Int32Array.from({ length: options.numViews }, (_, i) => i + 1),
    imageNames: Array.from({ length: options.numViews }, (_, i) => `im${i}.jpg`),
    imageUuids: Array.from({ length: options.numViews }, (_, i) => `u${i}`),
    imageCamera: new Int32Array(options.numViews),
    registered: new Uint8Array(options.numViews).fill(1),
    rotation,
    translation,
    component: new Int32Array(options.numViews),
    imageOffset,
    numKeypoints,
    xy: Float64Array.from(xyList),
    imageOf: Int32Array.from(imgOfList),
    pointOf: Int32Array.from(ptOfList),
    rays: new Float64Array(numKeypoints * 3),
    raysDirty: true,
    corrPtr: new Int32Array(numKeypoints + 1),
    corrTarget: new Int32Array(0),
    pairImages: new Int32Array(0),
    matchPtr: new Int32Array(1),
    matchKpA: new Int32Array(0),
    matchKpB: new Int32Array(0),
    pointCount: ptCount,
    xyz: xyz.slice(0, ptCount * 3),
    rgb: new Uint8Array(ptCount * 3),
    hasColor: new Uint8Array(ptCount),
    alive: new Uint8Array(ptCount).fill(1),
    pixelCenterOffset: 0,
    maxAngleErrorRad: 0.035,
    minTriangulationAngleRad: 0.015,
    maxReprojectionErrorPx: 8.0,
  };

  const constantPose = new Uint8Array(options.numViews);
  constantPose[0] = 1;
  const gauge: GaugeConstraint = {
    constantPose,
    fixedTranslation: [{ image: options.numViews - 1, axis: 0 }],
  };
  return { state, gauge };
}

describe('progressive camera model promotion', () => {
  it('promotes camera parameters losslessly with bit-identical projection', () => {
    const cases: Array<{ from: KeystoneCameraModelKind; to: KeystoneCameraModelKind; model: CameraModelId; params: number[] }> = [
      { from: KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE, to: KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, model: CameraModelId.SIMPLE_PINHOLE, params: [720, 500, 400] },
      { from: KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, to: KEYSTONE_CAMERA_MODEL.RADIAL, model: CameraModelId.SIMPLE_RADIAL, params: [720, 500, 400, -0.14] },
      { from: KEYSTONE_CAMERA_MODEL.RADIAL, to: KEYSTONE_CAMERA_MODEL.OPENCV, model: CameraModelId.RADIAL, params: [720, 500, 400, -0.14, 0.05] },
      { from: KEYSTONE_CAMERA_MODEL.PINHOLE, to: KEYSTONE_CAMERA_MODEL.OPENCV, model: CameraModelId.PINHOLE, params: [720, 725, 500, 400] },
    ];
    const uvBefore = new Float64Array(2);
    const uvAfter = new Float64Array(2);
    for (const c of cases) {
      expect(nextProgressiveCameraModel(c.from)).toBe(c.to);
      const buf = new Float64Array(CAMERA_PARAM_STRIDE);
      packColmapParams(c.model, c.params, 1000, 800, buf, 0);
      expect(projectCamPoint(buf, 0, c.from, 0.6, -0.4, 1.5, uvBefore, 0)).toBe(true);
      promoteCameraParamsInPlace(buf, 0, c.from, c.to);
      expect(projectCamPoint(buf, 0, c.to, 0.6, -0.4, 1.5, uvAfter, 0)).toBe(true);
      expect(uvAfter[0]).toBe(uvBefore[0]);
      expect(uvAfter[1]).toBe(uvBefore[1]);
    }
    expect(nextProgressiveCameraModel(KEYSTONE_CAMERA_MODEL.OPENCV)).toBeNull();
    expect(nextProgressiveCameraModel(KEYSTONE_CAMERA_MODEL.FULL_OPENCV)).toBeNull();
  });

  it('validates sensor monotonicity and physical bounds across the full sensor grid', () => {
    const buf = new Float64Array(CAMERA_PARAM_STRIDE);
    packColmapParams(CameraModelId.RADIAL, [650, 500, 400, -0.18, 0.05], 1000, 800, buf, 0);
    expect(hasMonotonicSensorDistortion(buf, 0, KEYSTONE_CAMERA_MODEL.RADIAL, 1000, 800)).toBe(true);

    // Extreme barrel distortion causes fold-over / non-monotonicity
    packColmapParams(CameraModelId.RADIAL, [650, 500, 400, -0.8, 0.0], 1000, 800, buf, 0);
    expect(hasMonotonicSensorDistortion(buf, 0, KEYSTONE_CAMERA_MODEL.RADIAL, 1000, 800)).toBe(false);

    // Huge k2 rejected
    packColmapParams(CameraModelId.RADIAL, [650, 500, 400, -0.1, 0.8], 1000, 800, buf, 0);
    expect(hasMonotonicSensorDistortion(buf, 0, KEYSTONE_CAMERA_MODEL.RADIAL, 1000, 800)).toBe(false);

    // Excessive tangential p1 rejected
    packColmapParams(CameraModelId.OPENCV, [650, 650, 500, 400, -0.1, 0.02, 0.05, 0.0], 1000, 800, buf, 0);
    expect(hasMonotonicSensorDistortion(buf, 0, KEYSTONE_CAMERA_MODEL.OPENCV, 1000, 800)).toBe(false);

    // Excessive aspect ratio drift rejected
    packColmapParams(CameraModelId.OPENCV, [650, 700, 500, 400, -0.1, 0.02, 0.0, 0.0], 1000, 800, buf, 0);
    expect(hasMonotonicSensorDistortion(buf, 0, KEYSTONE_CAMERA_MODEL.OPENCV, 1000, 800)).toBe(false);
  });

  it('promotes strong true RADIAL from SIMPLE_RADIAL without over-promoting to OPENCV', async () => {
    const { state, gauge } = buildSyntheticScene({
      trueModel: CameraModelId.RADIAL,
      trueParams: [620, 500, 400, -0.25, 0.08],
      initModel: CameraModelId.SIMPLE_RADIAL,
      initParams: [620, 500, 400, -0.18],
      numViews: 14,
      numPts: 140,
      noisePx: 0.05,
      seed: 101,
    });
    const solveBa = async (g: GaugeConstraint, opts: Parameters<typeof bundleAdjust>[2]) =>
      bundleAdjust(state, g, opts);
    // Converge baseline SIMPLE_RADIAL first.
    await solveBa(gauge, {
      refineFocalLength: true,
      refinePrincipalPoint: false,
      refineExtraParams: true,
      maxIterations: 25,
      functionTolerance: 1e-6,
    });
    const res = await tryProgressiveCameraPromotion(state, solveBa, gauge);
    expect(res.promotions.length).toBe(1);
    expect(state.cameraModel[0]).toBe(KEYSTONE_CAMERA_MODEL.RADIAL);
    expect(state.cameraColmapModelId[0]).toBe(CameraModelId.RADIAL);
    expect(res.promotions[0].afterRmsPx).toBeLessThan(res.promotions[0].baseRmsPx * 0.5);
  });

  it('does not overfit true SIMPLE_RADIAL with pixel noise', async () => {
    const { state, gauge } = buildSyntheticScene({
      trueModel: CameraModelId.SIMPLE_RADIAL,
      trueParams: [620, 500, 400, -0.12],
      initModel: CameraModelId.SIMPLE_RADIAL,
      initParams: [620, 500, 400, -0.10],
      numViews: 14,
      numPts: 140,
      noisePx: 0.35,
      seed: 202,
    });
    const solveBa = async (g: GaugeConstraint, opts: Parameters<typeof bundleAdjust>[2]) =>
      bundleAdjust(state, g, opts);
    await solveBa(gauge, {
      refineFocalLength: true,
      refinePrincipalPoint: false,
      refineExtraParams: true,
      maxIterations: 25,
      functionTolerance: 1e-6,
    });
    const res = await tryProgressiveCameraPromotion(state, solveBa, gauge, { skipPreScreen: true });
    expect(res.tiersTried).toBe(1);
    expect(res.promotions.length).toBe(0);
    expect(state.cameraModel[0]).toBe(KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL);
  });

  it('promotes strong true OPENCV stepwise SIMPLE_RADIAL -> RADIAL -> OPENCV', async () => {
    const { state, gauge } = buildSyntheticScene({
      trueModel: CameraModelId.OPENCV,
      trueParams: [620, 622, 500, 400, -0.20, 0.06, 0.008, -0.007],
      initModel: CameraModelId.SIMPLE_RADIAL,
      initParams: [620, 500, 400, -0.12],
      numViews: 16,
      numPts: 160,
      noisePx: 0.05,
      seed: 303,
    });
    const solveBa = async (g: GaugeConstraint, opts: Parameters<typeof bundleAdjust>[2]) =>
      bundleAdjust(state, g, opts);
    await solveBa(gauge, {
      refineFocalLength: true,
      refinePrincipalPoint: false,
      refineExtraParams: true,
      maxIterations: 25,
      functionTolerance: 1e-6,
    });
    const res = await tryProgressiveCameraPromotion(state, solveBa, gauge);
    expect(res.promotions.length).toBe(2);
    expect(res.promotions[0].toKind).toBe(KEYSTONE_CAMERA_MODEL.RADIAL);
    expect(res.promotions[1].toKind).toBe(KEYSTONE_CAMERA_MODEL.OPENCV);
    expect(state.cameraModel[0]).toBe(KEYSTONE_CAMERA_MODEL.OPENCV);
    expect(state.cameraColmapModelId[0]).toBe(CameraModelId.OPENCV);
  });

  it('skips promotion when view count < 10 or observations are center-only', async () => {
    const few = buildSyntheticScene({
      trueModel: CameraModelId.RADIAL,
      trueParams: [620, 500, 400, -0.25, 0.08],
      initModel: CameraModelId.SIMPLE_RADIAL,
      initParams: [620, 500, 400, -0.18],
      numViews: 8,
      numPts: 140,
      seed: 404,
    });
    const rFew = await tryProgressiveCameraPromotion(
      few.state,
      async (g, opts) => bundleAdjust(few.state, g, opts),
      few.gauge,
    );
    expect(rFew.tiersTried).toBe(0);
    expect(few.state.cameraModel[0]).toBe(KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL);

    const center = buildSyntheticScene({
      trueModel: CameraModelId.RADIAL,
      trueParams: [620, 500, 400, -0.25, 0.08],
      initModel: CameraModelId.SIMPLE_RADIAL,
      initParams: [620, 500, 400, -0.18],
      numViews: 14,
      numPts: 140,
      centerOnly: true,
      seed: 505,
    });
    const rCenter = await tryProgressiveCameraPromotion(
      center.state,
      async (g, opts) => bundleAdjust(center.state, g, opts),
      center.gauge,
    );
    expect(rCenter.tiersTried).toBe(0);
    expect(center.state.cameraModel[0]).toBe(KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL);
  });

  it('pre-screens well-fit SIMPLE_RADIAL scenes with zero trial BA calls', async () => {
    const { state, gauge } = buildSyntheticScene({
      trueModel: CameraModelId.SIMPLE_RADIAL,
      trueParams: [620, 500, 400, -0.12],
      initModel: CameraModelId.SIMPLE_RADIAL,
      initParams: [620, 500, 400, -0.10],
      numViews: 14,
      numPts: 140,
      noisePx: 0.25,
      seed: 606,
    });
    let baCalls = 0;
    const solveBa = async (g: GaugeConstraint, opts: Parameters<typeof bundleAdjust>[2]) => {
      baCalls += 1;
      return bundleAdjust(state, g, opts);
    };
    await solveBa(gauge, {
      refineFocalLength: true,
      refinePrincipalPoint: false,
      refineExtraParams: true,
      maxIterations: 25,
      functionTolerance: 1e-6,
    });
    baCalls = 0;
    const res = await tryProgressiveCameraPromotion(state, solveBa, gauge);
    expect(baCalls).toBe(0);
    expect(res.tiersTried).toBe(0);
    expect(res.promotions.length).toBe(0);
    expect(state.cameraModel[0]).toBe(KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL);
  });

  it('runKeystoneRoundsAsync promotes distorted cam on CPU while keeping 2-image cam constant', async () => {
    const { state } = buildSyntheticScene({
      trueModel: CameraModelId.RADIAL,
      trueParams: [620, 500, 400, -0.25, 0.08],
      initModel: CameraModelId.SIMPLE_RADIAL,
      initParams: [620, 500, 400, -0.18],
      numViews: 14,
      numPts: 140,
      noisePx: 0.05,
      seed: 707,
    });
    // Add a second camera shared by 2 images (below constant-camera threshold = 3)
    const numImages = state.numImages + 2;
    const cam1Params = new Float64Array([500, 500, 400, -0.05, 0, 0, 0, 0, 0, 0, 0, 0]);
    const cameraParams = new Float64Array(2 * CAMERA_PARAM_STRIDE);
    cameraParams.set(state.cameraParams.subarray(0, CAMERA_PARAM_STRIDE), 0);
    cameraParams.set(cam1Params, CAMERA_PARAM_STRIDE);
    const rotation = new Float64Array(numImages * 9);
    rotation.set(state.rotation, 0);
    rotation.set([1, 0, 0, 0, 1, 0, 0, 0, 1], state.numImages * 9);
    rotation.set([1, 0, 0, 0, 1, 0, 0, 0, 1], (state.numImages + 1) * 9);
    const translation = new Float64Array(numImages * 3);
    translation.set(state.translation, 0);
    translation.set([0, 0, 4.5, 0.2, 0, 4.5], state.numImages * 3);
    const imageOffset = new Int32Array(numImages + 1);
    imageOffset.set(state.imageOffset, 0);
    imageOffset[state.numImages + 1] = state.numKeypoints;
    imageOffset[state.numImages + 2] = state.numKeypoints;
    const multiState: KeystoneSceneState = {
      ...state,
      numCameras: 2,
      cameraIds: new Int32Array([1, 2]),
      cameraModel: new Uint8Array([KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL, KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL]),
      cameraColmapModelId: new Int32Array([CameraModelId.SIMPLE_RADIAL, CameraModelId.SIMPLE_RADIAL]),
      cameraWidth: new Int32Array([1000, 1000]),
      cameraHeight: new Int32Array([800, 800]),
      cameraParams,
      initialParams: cameraParams.slice(),
      numImages,
      imageIds: Int32Array.from({ length: numImages }, (_, i) => i + 1),
      imageNames: Array.from({ length: numImages }, (_, i) => `im${i}.jpg`),
      imageUuids: Array.from({ length: numImages }, (_, i) => `u${i}`),
      imageCamera: Int32Array.from({ length: numImages }, (_, i) => (i < state.numImages ? 0 : 1)),
      registered: new Uint8Array(numImages).fill(1),
      rotation,
      translation,
      component: new Int32Array(numImages),
      imageOffset,
    };

    const res = await runKeystoneRoundsAsync(
      multiState,
      {
        numRounds: 1,
        numInnerIterations: 1,
        baMaxIterations: 25,
        refineFocalLength: true,
        refineExtraParams: true,
        progressiveCameraModel: true,
      },
      { gpuDevice: null },
    );
    expect(res.report.rolledBack).toBe(false);
    expect(multiState.cameraModel[0]).toBe(KEYSTONE_CAMERA_MODEL.RADIAL);
    expect(multiState.cameraModel[1]).toBe(KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL);
    expect(multiState.cameraParams[CAMERA_PARAM_STRIDE]).toBe(500);
    expect(multiState.cameraParams[CAMERA_PARAM_STRIDE + 3]).toBe(-0.05);
  });
});
