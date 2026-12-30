import {
  CAMERA_MODEL_SPECS,
  getCameraFxFyCxCy,
  hasBogusCameraParams,
  hasMonotonicSensorDistortion,
  keystoneModelToColmap,
  nextProgressiveCameraModel,
  projectCamPoint,
  promoteCameraParamsInPlace,
} from './cameraModels';
import type { BundleAdjustOptions } from './schurBa';
import {
  DEPTH_EPSILON,
  KEYSTONE_CAMERA_MODEL,
  type BundleAdjustStats,
  type GaugeConstraint,
  type KeystoneCameraModelKind,
  type KeystoneSceneState,
} from './types';

export interface ProgressiveCameraOptions {
  /** Maximum model kind allowed during progressive promotion (default `OPENCV`). */
  readonly maxModelKind?: KeystoneCameraModelKind;
  /** Minimum registered images sharing a camera group (default `10`). */
  readonly minRegisteredImages?: number;
  /** Minimum live observations for a camera group (default `500`). */
  readonly minObservations?: number;
  /** Allow promotion starting from `SIMPLE_PINHOLE` or `PINHOLE` (default `false`). */
  readonly allowPromoteFromPinhole?: boolean;
  /** Maximum number of promotion tiers attempted in one call (default `2`). */
  readonly maxTiers?: number;
  /** Minimum outer-ring RMS (px) required by the pre-BA screen (default `0.20`). */
  readonly minPreScreenOuterRmsPx?: number;
  /** Minimum outer-ring / inner-ring RMS ratio required by the pre-BA screen (default `1.25`). */
  readonly minPreScreenOuterOverInner?: number;
  /** Bypass pre-screen when `fromKind < forcePromoteUpTo`. */
  readonly forcePromoteUpTo?: KeystoneCameraModelKind;
  /** Disable pre-BA outer-ring residual pre-screening (default `false`). */
  readonly skipPreScreen?: boolean;
  /** Optional log sink. */
  readonly onLog?: (message: string, level?: 'info' | 'warn') => void;
}

export interface ProgressivePromotionRecord {
  readonly camIdx: number;
  readonly fromKind: KeystoneCameraModelKind;
  readonly toKind: KeystoneCameraModelKind;
  readonly baseRmsPx: number;
  readonly afterRmsPx: number;
  readonly baseOuterRmsPx: number;
  readonly afterOuterRmsPx: number;
  readonly deltaBic: number;
  readonly medianPoseShiftDeg: number;
}

export interface ProgressivePromotionResult {
  readonly promotions: ProgressivePromotionRecord[];
  readonly tiersTried: number;
}

interface FrozenObsSet {
  readonly kps: Int32Array;
  readonly pts: Int32Array;
  readonly cams: Int32Array;
  readonly isInner: Uint8Array;
  readonly isOuter: Uint8Array;
  readonly camObsCount: Int32Array;
  readonly camOuterCount: Int32Array;
  readonly camRegCount: Int32Array;
}

interface CameraMetrics {
  readonly validObs: number;
  readonly sse: number;
  readonly rmsPx: number;
  readonly medPx: number;
  readonly innerValidObs: number;
  readonly innerRmsPx: number;
  readonly outerValidObs: number;
  readonly outerRmsPx: number;
}

interface PromotionSnapshot {
  readonly cameraModel: Uint8Array;
  readonly cameraColmapModelId: Int32Array;
  readonly cameraParams: Float64Array;
  readonly rotation: Float64Array;
  readonly translation: Float64Array;
  readonly xyz: Float64Array;
}

const INNER_RING_MAX_RNORM = 0.55;
const OUTER_RING_MIN_RNORM = 0.65;
const HUBER_CAP_PX = 4.0;
const HUBER_CAP_SQ = HUBER_CAP_PX * HUBER_CAP_PX;
const _projOut = new Float64Array(2);

function capturePromotionSnapshot(state: KeystoneSceneState): PromotionSnapshot {
  return {
    cameraModel: state.cameraModel.slice(),
    cameraColmapModelId: state.cameraColmapModelId.slice(),
    cameraParams: state.cameraParams.slice(),
    rotation: state.rotation.slice(),
    translation: state.translation.slice(),
    xyz: state.xyz.slice(),
  };
}

function restorePromotionSnapshot(state: KeystoneSceneState, snap: PromotionSnapshot): void {
  state.cameraModel.set(snap.cameraModel);
  state.cameraColmapModelId.set(snap.cameraColmapModelId);
  state.cameraParams.set(snap.cameraParams);
  state.rotation.set(snap.rotation);
  state.translation.set(snap.translation);
  state.xyz.set(snap.xyz);
  state.raysDirty = true;
}

function freezeObservations(state: KeystoneSceneState): FrozenObsSet {
  const camObsCount = new Int32Array(state.numCameras);
  const camOuterCount = new Int32Array(state.numCameras);
  const camRegCount = new Int32Array(state.numCameras);
  for (let i = 0; i < state.numImages; i++) {
    if (state.registered[i]) camRegCount[state.imageCamera[i]] += 1;
  }

  let total = 0;
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0 || !state.alive[pt]) continue;
    const img = state.imageOf[kp];
    if (!state.registered[img]) continue;
    total += 1;
  }

  const numCams = state.numCameras;
  const cxArr = new Float64Array(numCams);
  const cyArr = new Float64Array(numCams);
  const invHalfW = new Float64Array(numCams);
  const invHalfH = new Float64Array(numCams);
  for (let c = 0; c < numCams; c++) {
    const [, , cx, cy] = getCameraFxFyCxCy(state.cameraParams, c, state.cameraModel[c]);
    cxArr[c] = cx;
    cyArr[c] = cy;
    invHalfW[c] = 1.0 / Math.max(1.0, state.cameraWidth[c] * 0.5);
    invHalfH[c] = 1.0 / Math.max(1.0, state.cameraHeight[c] * 0.5);
  }
  const innerSq = INNER_RING_MAX_RNORM * INNER_RING_MAX_RNORM;
  const outerSq = OUTER_RING_MIN_RNORM * OUTER_RING_MIN_RNORM;

  const kps = new Int32Array(total);
  const pts = new Int32Array(total);
  const cams = new Int32Array(total);
  const isInner = new Uint8Array(total);
  const isOuter = new Uint8Array(total);
  let idx = 0;
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0 || !state.alive[pt]) continue;
    const img = state.imageOf[kp];
    if (!state.registered[img]) continue;
    const cam = state.imageCamera[img];
    const nx = (state.xy[kp * 2] - cxArr[cam]) * invHalfW[cam];
    const ny = (state.xy[kp * 2 + 1] - cyArr[cam]) * invHalfH[cam];
    const rNormSq = nx * nx + ny * ny;
    const inner = rNormSq < innerSq ? 1 : 0;
    const outer = rNormSq >= outerSq ? 1 : 0;

    kps[idx] = kp;
    pts[idx] = pt;
    cams[idx] = cam;
    isInner[idx] = inner;
    isOuter[idx] = outer;
    camObsCount[cam] += 1;
    camOuterCount[cam] += outer;
    idx += 1;
  }

  return { kps, pts, cams, isInner, isOuter, camObsCount, camOuterCount, camRegCount };
}

function evaluateCamerasOnFrozen(
  state: KeystoneSceneState,
  frozen: FrozenObsSet,
  targetCams: readonly number[],
): Map<number, CameraMetrics> {
  const isTarget = new Uint8Array(state.numCameras);
  for (const c of targetCams) isTarget[c] = 1;

  const errsByCam = new Map<number, number[]>();
  const sseByCam = new Float64Array(state.numCameras);
  const validByCam = new Int32Array(state.numCameras);
  const innerSseByCam = new Float64Array(state.numCameras);
  const innerValidByCam = new Int32Array(state.numCameras);
  const outerSseByCam = new Float64Array(state.numCameras);
  const outerValidByCam = new Int32Array(state.numCameras);
  for (const c of targetCams) errsByCam.set(c, []);

  const R = state.rotation;
  const t = state.translation;
  const xyz = state.xyz;
  const xy = state.xy;

  for (let i = 0; i < frozen.kps.length; i++) {
    const cam = frozen.cams[i];
    if (!isTarget[cam]) continue;
    const kp = frozen.kps[i];
    const pt = frozen.pts[i];
    const img = state.imageOf[kp];
    const ro = img * 9;
    const to = img * 3;
    const po = pt * 3;
    const wx = xyz[po];
    const wy = xyz[po + 1];
    const wz = xyz[po + 2];
    const xc = R[ro] * wx + R[ro + 1] * wy + R[ro + 2] * wz + t[to];
    const yc = R[ro + 3] * wx + R[ro + 4] * wy + R[ro + 5] * wz + t[to + 1];
    const zc = R[ro + 6] * wx + R[ro + 7] * wy + R[ro + 8] * wz + t[to + 2];
    if (!(zc > DEPTH_EPSILON)) continue;
    if (!projectCamPoint(state.cameraParams, cam, state.cameraModel[cam], xc, yc, zc, _projOut, 0)) {
      continue;
    }
    const dx = _projOut[0] - xy[kp * 2];
    const dy = _projOut[1] - xy[kp * 2 + 1];
    const e2 = dx * dx + dy * dy;
    if (!Number.isFinite(e2)) continue;
    const clampedE2 = e2 > HUBER_CAP_SQ ? HUBER_CAP_SQ : e2;
    sseByCam[cam] += clampedE2;
    validByCam[cam] += 1;
    errsByCam.get(cam)!.push(Math.sqrt(e2));
    if (frozen.isInner[i]) {
      innerSseByCam[cam] += clampedE2;
      innerValidByCam[cam] += 1;
    }
    if (frozen.isOuter[i]) {
      outerSseByCam[cam] += clampedE2;
      outerValidByCam[cam] += 1;
    }
  }

  const out = new Map<number, CameraMetrics>();
  for (const c of targetCams) {
    const errs = errsByCam.get(c)!;
    const validObs = validByCam[c];
    const innerValidObs = innerValidByCam[c];
    const outerValidObs = outerValidByCam[c];
    let medPx = Infinity;
    if (errs.length > 0) {
      errs.sort((a, b) => a - b);
      medPx = errs[errs.length >> 1];
    }
    const sse = sseByCam[c];
    out.set(c, {
      validObs,
      sse,
      rmsPx: validObs > 0 ? Math.sqrt(sse / validObs) : Infinity,
      medPx,
      innerValidObs,
      innerRmsPx: innerValidObs > 0 ? Math.sqrt(innerSseByCam[c] / innerValidObs) : Infinity,
      outerValidObs,
      outerRmsPx: outerValidObs > 0 ? Math.sqrt(outerSseByCam[c] / outerValidObs) : Infinity,
    });
  }
  return out;
}

function medianRotationDeltaDeg(
  state: KeystoneSceneState,
  baseRot: Float64Array,
  camIdx: number,
): number {
  const deltas: number[] = [];
  const R = state.rotation;
  for (let i = 0; i < state.numImages; i++) {
    if (!state.registered[i] || state.imageCamera[i] !== camIdx) continue;
    const o = i * 9;
    // trace(R * baseR^T) = sum_k R[k] * baseR[k]
    let trace = 0;
    for (let k = 0; k < 9; k++) trace += R[o + k] * baseRot[o + k];
    const c = Math.max(-1, Math.min(1, 0.5 * (trace - 1)));
    deltas.push((Math.acos(c) * 180) / Math.PI);
  }
  if (deltas.length === 0) return 0;
  deltas.sort((a, b) => a - b);
  return deltas[deltas.length >> 1];
}

function modelShortName(kind: KeystoneCameraModelKind): string {
  switch (kind) {
    case KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE:
      return 'SIMPLE_PINHOLE';
    case KEYSTONE_CAMERA_MODEL.PINHOLE:
      return 'PINHOLE';
    case KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL:
      return 'SIMPLE_RADIAL';
    case KEYSTONE_CAMERA_MODEL.RADIAL:
      return 'RADIAL';
    case KEYSTONE_CAMERA_MODEL.OPENCV:
      return 'OPENCV';
    case KEYSTONE_CAMERA_MODEL.FULL_OPENCV:
      return 'FULL_OPENCV';
  }
}

interface PreScreenCamStats {
  readonly camRegCount: Int32Array;
  readonly camObsCount: Int32Array;
  readonly camOuterCount: Int32Array;
  readonly validObs: Int32Array;
  readonly rmsPx: Float64Array;
  readonly innerValidObs: Int32Array;
  readonly innerRmsPx: Float64Array;
  readonly outerValidObs: Int32Array;
  readonly outerRmsPx: Float64Array;
}

function scanCameraPreScreenStats(state: KeystoneSceneState): PreScreenCamStats {
  const numCams = state.numCameras;
  const camRegCount = new Int32Array(numCams);
  const camObsCount = new Int32Array(numCams);
  const camOuterCount = new Int32Array(numCams);
  const validObs = new Int32Array(numCams);
  const innerValidObs = new Int32Array(numCams);
  const outerValidObs = new Int32Array(numCams);
  const sseByCam = new Float64Array(numCams);
  const innerSseByCam = new Float64Array(numCams);
  const outerSseByCam = new Float64Array(numCams);

  const cxArr = new Float64Array(numCams);
  const cyArr = new Float64Array(numCams);
  const invHalfW = new Float64Array(numCams);
  const invHalfH = new Float64Array(numCams);
  for (let c = 0; c < numCams; c++) {
    const [, , cx, cy] = getCameraFxFyCxCy(state.cameraParams, c, state.cameraModel[c]);
    cxArr[c] = cx;
    cyArr[c] = cy;
    invHalfW[c] = 1.0 / Math.max(1.0, state.cameraWidth[c] * 0.5);
    invHalfH[c] = 1.0 / Math.max(1.0, state.cameraHeight[c] * 0.5);
  }
  for (let i = 0; i < state.numImages; i++) {
    if (state.registered[i]) camRegCount[state.imageCamera[i]] += 1;
  }

  const R = state.rotation;
  const t = state.translation;
  const xyz = state.xyz;
  const xy = state.xy;
  const alive = state.alive;
  const registered = state.registered;
  const pointOf = state.pointOf;
  const imageOf = state.imageOf;
  const imageCamera = state.imageCamera;
  const cameraModel = state.cameraModel;
  const cameraParams = state.cameraParams;
  const innerSq = INNER_RING_MAX_RNORM * INNER_RING_MAX_RNORM;
  const outerSq = OUTER_RING_MIN_RNORM * OUTER_RING_MIN_RNORM;

  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = pointOf[kp];
    if (pt < 0 || !alive[pt]) continue;
    const img = imageOf[kp];
    if (!registered[img]) continue;
    const cam = imageCamera[img];
    const u = xy[kp * 2];
    const v = xy[kp * 2 + 1];
    const nx = (u - cxArr[cam]) * invHalfW[cam];
    const ny = (v - cyArr[cam]) * invHalfH[cam];
    const rNormSq = nx * nx + ny * ny;
    const isOuter = rNormSq >= outerSq;
    camObsCount[cam] += 1;
    if (isOuter) camOuterCount[cam] += 1;

    const ro = img * 9;
    const to = img * 3;
    const po = pt * 3;
    const wx = xyz[po];
    const wy = xyz[po + 1];
    const wz = xyz[po + 2];
    const xc = R[ro] * wx + R[ro + 1] * wy + R[ro + 2] * wz + t[to];
    const yc = R[ro + 3] * wx + R[ro + 4] * wy + R[ro + 5] * wz + t[to + 1];
    const zc = R[ro + 6] * wx + R[ro + 7] * wy + R[ro + 8] * wz + t[to + 2];
    if (!(zc > DEPTH_EPSILON)) continue;
    if (!projectCamPoint(cameraParams, cam, cameraModel[cam], xc, yc, zc, _projOut, 0)) continue;
    const dx = _projOut[0] - u;
    const dy = _projOut[1] - v;
    const e2 = dx * dx + dy * dy;
    if (!Number.isFinite(e2)) continue;
    const clampedE2 = e2 > HUBER_CAP_SQ ? HUBER_CAP_SQ : e2;
    sseByCam[cam] += clampedE2;
    validObs[cam] += 1;
    if (rNormSq < innerSq) {
      innerSseByCam[cam] += clampedE2;
      innerValidObs[cam] += 1;
    } else if (isOuter) {
      outerSseByCam[cam] += clampedE2;
      outerValidObs[cam] += 1;
    }
  }

  const rmsPx = new Float64Array(numCams);
  const innerRmsPx = new Float64Array(numCams);
  const outerRmsPx = new Float64Array(numCams);
  for (let c = 0; c < numCams; c++) {
    rmsPx[c] = validObs[c] > 0 ? Math.sqrt(sseByCam[c] / validObs[c]) : Infinity;
    innerRmsPx[c] = innerValidObs[c] > 0 ? Math.sqrt(innerSseByCam[c] / innerValidObs[c]) : Infinity;
    outerRmsPx[c] = outerValidObs[c] > 0 ? Math.sqrt(outerSseByCam[c] / outerValidObs[c]) : Infinity;
  }

  return {
    camRegCount,
    camObsCount,
    camOuterCount,
    validObs,
    rmsPx,
    innerValidObs,
    innerRmsPx,
    outerValidObs,
    outerRmsPx,
  };
}

/**
 * Stepwise, rollback-safe progressive camera model promotion.
 * Evaluates each promotion tier on a frozen observation set and accepts only
 * cameras that pass monotonicity, corner round-trip, pose/focal stability,
 * strong BIC evidence, and meaningful RMS/outer-ring error reduction.
 */
export async function tryProgressiveCameraPromotion(
  state: KeystoneSceneState,
  solveBa: (gauge: GaugeConstraint, baOpts: BundleAdjustOptions) => Promise<BundleAdjustStats | null | void>,
  gauge: GaugeConstraint,
  options: ProgressiveCameraOptions = {},
): Promise<ProgressivePromotionResult> {
  const maxModelKind = options.maxModelKind ?? KEYSTONE_CAMERA_MODEL.OPENCV;
  const minRegisteredImages = options.minRegisteredImages ?? 10;
  const minObservations = options.minObservations ?? 500;
  const allowPromoteFromPinhole = options.allowPromoteFromPinhole ?? false;
  const maxTiers = options.maxTiers ?? 2;
  const minPreScreenOuterRmsPx = options.minPreScreenOuterRmsPx ?? 0.20;
  const minPreScreenOuterOverInner = options.minPreScreenOuterOverInner ?? 1.25;
  const forcePromoteUpTo = options.forcePromoteUpTo;
  const skipPreScreen = options.skipPreScreen ?? false;
  const log = options.onLog ?? (() => {});

  let frozen: FrozenObsSet | null = null;
  const promotions: ProgressivePromotionRecord[] = [];
  let tiersTried = 0;

  for (let tier = 0; tier < maxTiers; tier++) {
    const candidates: Array<{ camIdx: number; fromKind: KeystoneCameraModelKind; toKind: KeystoneCameraModelKind }> = [];
    let reusedBaseMetrics: Map<number, CameraMetrics> | null = null;
    if (frozen === null) {
      const scan = scanCameraPreScreenStats(state);
      for (let c = 0; c < state.numCameras; c++) {
        const fromKind = state.cameraModel[c] as KeystoneCameraModelKind;
        if (
          !allowPromoteFromPinhole &&
          (fromKind === KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE || fromKind === KEYSTONE_CAMERA_MODEL.PINHOLE)
        ) {
          continue;
        }
        const toKind = nextProgressiveCameraModel(fromKind, maxModelKind);
        if (toKind === null) continue;
        if (scan.camRegCount[c] < minRegisteredImages) continue;
        if (scan.camObsCount[c] < minObservations) continue;
        const minOuter = Math.max(60, Math.ceil(0.10 * scan.camObsCount[c]));
        if (scan.camOuterCount[c] < minOuter) continue;

        if (!skipPreScreen && !(forcePromoteUpTo !== undefined && fromKind < forcePromoteUpTo)) {
          const innerRms = scan.innerRmsPx[c];
          const outerRms = scan.outerRmsPx[c];
          const hasInner = scan.innerValidObs[c] >= 30 && innerRms > 1e-9;
          const pass =
            outerRms >= minPreScreenOuterRmsPx &&
            (!hasInner || outerRms >= innerRms * minPreScreenOuterOverInner);
          if (!pass) {
            const ratioStr = hasInner ? (outerRms / innerRms).toFixed(3) : 'n/a';
            log(
              `Progressive camera pre-screen skip cam ${c}: ${modelShortName(fromKind)} -> ${modelShortName(toKind)} (rms=${scan.rmsPx[c].toFixed(3)}px, inner=${innerRms.toFixed(3)}px, outer=${outerRms.toFixed(3)}px, ratio=${ratioStr})`,
            );
            continue;
          }
        }
        candidates.push({ camIdx: c, fromKind, toKind });
      }
      if (candidates.length === 0) break;
      frozen = freezeObservations(state);
    } else {
      const eligible: Array<{ camIdx: number; fromKind: KeystoneCameraModelKind; toKind: KeystoneCameraModelKind }> = [];
      for (let c = 0; c < state.numCameras; c++) {
        const fromKind = state.cameraModel[c] as KeystoneCameraModelKind;
        if (
          !allowPromoteFromPinhole &&
          (fromKind === KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE || fromKind === KEYSTONE_CAMERA_MODEL.PINHOLE)
        ) {
          continue;
        }
        const toKind = nextProgressiveCameraModel(fromKind, maxModelKind);
        if (toKind === null) continue;
        if (frozen.camRegCount[c] < minRegisteredImages) continue;
        if (frozen.camObsCount[c] < minObservations) continue;
        const minOuter = Math.max(60, Math.ceil(0.10 * frozen.camObsCount[c]));
        if (frozen.camOuterCount[c] < minOuter) continue;
        eligible.push({ camIdx: c, fromKind, toKind });
      }
      if (eligible.length === 0) break;

      const screenMetrics = evaluateCamerasOnFrozen(
        state,
        frozen,
        eligible.map((cand) => cand.camIdx),
      );
      for (const cand of eligible) {
        if (!skipPreScreen && !(forcePromoteUpTo !== undefined && cand.fromKind < forcePromoteUpTo)) {
          const base = screenMetrics.get(cand.camIdx)!;
          const hasInner = base.innerValidObs >= 30 && base.innerRmsPx > 1e-9;
          const pass =
            base.outerRmsPx >= minPreScreenOuterRmsPx &&
            (!hasInner || base.outerRmsPx >= base.innerRmsPx * minPreScreenOuterOverInner);
          if (!pass) {
            const ratioStr = hasInner ? (base.outerRmsPx / base.innerRmsPx).toFixed(3) : 'n/a';
            log(
              `Progressive camera pre-screen skip cam ${cand.camIdx}: ${modelShortName(cand.fromKind)} -> ${modelShortName(cand.toKind)} (rms=${base.rmsPx.toFixed(3)}px, inner=${base.innerRmsPx.toFixed(3)}px, outer=${base.outerRmsPx.toFixed(3)}px, ratio=${ratioStr})`,
            );
            continue;
          }
        }
        candidates.push(cand);
      }
      if (candidates.length === 0) break;
      reusedBaseMetrics = screenMetrics;
    }

    const activeFrozen = frozen;
    const baseMetrics = reusedBaseMetrics ?? evaluateCamerasOnFrozen(
      state,
      activeFrozen,
      candidates.map((cand) => cand.camIdx),
    );

    tiersTried += 1;
    const baseFocals = new Float64Array(state.numCameras);
    for (const cand of candidates) {
      baseFocals[cand.camIdx] = getCameraFxFyCxCy(state.cameraParams, cand.camIdx, cand.fromKind)[0];
    }
    const snap = capturePromotionSnapshot(state);

    for (const cand of candidates) {
      promoteCameraParamsInPlace(state.cameraParams, cand.camIdx, cand.fromKind, cand.toKind);
      state.cameraModel[cand.camIdx] = cand.toKind;
    }
    state.raysDirty = true;

    const baOpts: BundleAdjustOptions = {
      refineFocalLength: true,
      refinePrincipalPoint: false,
      refineExtraParams: true,
      maxIterations: 20,
      functionTolerance: 1e-6,
      gradientTolerance: 1e-5,
    };
    const baStats = await solveBa(gauge, baOpts);
    const baOk = baStats !== null;

    const checkSubset = (
      subset: readonly { camIdx: number; fromKind: KeystoneCameraModelKind; toKind: KeystoneCameraModelKind }[],
      runOk: boolean,
    ): ProgressivePromotionRecord[] => {
      if (!runOk) {
        for (const cand of subset) {
          const base = baseMetrics.get(cand.camIdx)!;
          log(
            `Progressive camera reject cam ${cand.camIdx}: ${modelShortName(cand.fromKind)} -> ${modelShortName(cand.toKind)} (baseRms=${base.rmsPx.toFixed(3)}, baseOuter=${base.outerRmsPx.toFixed(3)}, reason=ba-failed)`,
          );
        }
        return [];
      }
      const afterMetrics = evaluateCamerasOnFrozen(state, activeFrozen, subset.map((s) => s.camIdx));
      const passed: ProgressivePromotionRecord[] = [];
      for (const cand of subset) {
        const c = cand.camIdx;
        const w = state.cameraWidth[c];
        const h = state.cameraHeight[c];
        const base = baseMetrics.get(c)!;
        const after = afterMetrics.get(c)!;
        const medianPoseShiftDeg = medianRotationDeltaDeg(state, snap.rotation, c);
        const nObs = 2 * after.validObs;
        const deltaK = CAMERA_MODEL_SPECS[cand.toKind].numParams - CAMERA_MODEL_SPECS[cand.fromKind].numParams;
        const deltaBic =
          nObs > 0
            ? nObs * Math.log(Math.max(after.sse, 1e-12) / Math.max(base.sse, 1e-12)) +
              deltaK * Math.log(Math.max(2, nObs))
            : Infinity;
        const logReject = (reason: string) => {
          log(
            `Progressive camera reject cam ${c}: ${modelShortName(cand.fromKind)} -> ${modelShortName(cand.toKind)} (rms ${base.rmsPx.toFixed(3)} -> ${after.rmsPx.toFixed(3)}px, outer ${base.outerRmsPx.toFixed(3)} -> ${after.outerRmsPx.toFixed(3)}px, dBIC=${Number.isFinite(deltaBic) ? deltaBic.toFixed(1) : 'inf'}, poseShift=${Number.isFinite(medianPoseShiftDeg) ? medianPoseShiftDeg.toFixed(3) : 'inf'}°, reason=${reason})`,
          );
        };

        if (hasBogusCameraParams(state.cameraParams, c, cand.toKind, w, h, 0.25, 5.0, 0.65)) {
          logReject('bogus-params');
          continue;
        }
        if (!hasMonotonicSensorDistortion(state.cameraParams, c, cand.toKind, w, h)) {
          logReject('non-monotonic-distortion');
          continue;
        }

        if (base.validObs === 0 || after.validObs < base.validObs * 0.995) {
          logReject('obs-retention');
          continue;
        }

        const baseFx = baseFocals[c];
        const [afterFx] = getCameraFxFyCxCy(state.cameraParams, c, cand.toKind);
        if (!(baseFx > 0) || !Number.isFinite(afterFx) || Math.abs(afterFx - baseFx) / baseFx > 0.15) {
          logReject('focal-drift');
          continue;
        }

        if (!Number.isFinite(medianPoseShiftDeg) || medianPoseShiftDeg > 1.5) {
          logReject('pose-shift');
          continue;
        }
        if (after.medPx > base.medPx * 1.01) {
          logReject('median-regression');
          continue;
        }

        if (!(deltaBic < -20)) {
          logReject('bic');
          continue;
        }

        const minRelDrop = cand.toKind === KEYSTONE_CAMERA_MODEL.OPENCV ? 0.05 : 0.04;
        const globalImproved = after.rmsPx <= base.rmsPx * (1 - minRelDrop);
        const outerImproved =
          base.outerValidObs > 0 &&
          after.outerValidObs >= base.outerValidObs * 0.99 &&
          after.outerRmsPx <= base.outerRmsPx * (1 - 0.07) &&
          after.rmsPx <= base.rmsPx * (1 - 0.025);
        if (!globalImproved && !outerImproved) {
          logReject('rms-drop');
          continue;
        }

        passed.push({
          camIdx: c,
          fromKind: cand.fromKind,
          toKind: cand.toKind,
          baseRmsPx: base.rmsPx,
          afterRmsPx: after.rmsPx,
          baseOuterRmsPx: base.outerRmsPx,
          afterOuterRmsPx: after.outerRmsPx,
          deltaBic,
          medianPoseShiftDeg,
        });
      }
      return passed;
    };

    let accepted = checkSubset(candidates, baOk);
    if (accepted.length === 0) {
      restorePromotionSnapshot(state, snap);
      break;
    }

    if (accepted.length < candidates.length) {
      // Partial acceptance: roll back and re-run BA with only the passing subset promoted.
      restorePromotionSnapshot(state, snap);
      const passedIds = new Set(accepted.map((a) => a.camIdx));
      const subset = candidates.filter((c) => passedIds.has(c.camIdx));
      for (const cand of subset) {
        promoteCameraParamsInPlace(state.cameraParams, cand.camIdx, cand.fromKind, cand.toKind);
        state.cameraModel[cand.camIdx] = cand.toKind;
      }
      state.raysDirty = true;
      const reStats = await solveBa(gauge, baOpts);
      accepted = checkSubset(subset, reStats !== null);
      if (accepted.length === 0) {
        restorePromotionSnapshot(state, snap);
        break;
      }
      if (accepted.length < subset.length) {
        restorePromotionSnapshot(state, snap);
        break;
      }
    }

    for (const rec of accepted) {
      state.cameraColmapModelId[rec.camIdx] = keystoneModelToColmap(rec.toKind);
      promotions.push(rec);
      log(
        `Progressive camera upgrade cam ${rec.camIdx}: ${modelShortName(rec.fromKind)} -> ${modelShortName(rec.toKind)} (rms ${rec.baseRmsPx.toFixed(3)} -> ${rec.afterRmsPx.toFixed(3)}px, outer ${rec.baseOuterRmsPx.toFixed(3)} -> ${rec.afterOuterRmsPx.toFixed(3)}px, dBIC=${rec.deltaBic.toFixed(1)}, poseShift=${rec.medianPoseShiftDeg.toFixed(3)}°)`,
      );
    }
    state.raysDirty = true;
  }

  return { promotions, tiersTried };
}
