import { refinePoseCauchy, solvePnpPose } from './pnp';
import { bundleAdjust } from './schurBa';
import {
  computeViewingRaysForImage,
  getCameraFxFyCxCy,
  hasBogusCameraParams,
  projectCamPoint,
} from './cameraModels';
import { selectGlobalGauge, selectSharedIntrinsicsGauge } from './correspondenceGraph';
import {
  buildPointObsCSR,
  completeTracks,
  computeMeanReprojectionError,
  countLivePointsAndObservations,
  filterNegativeDepth,
  filterPoints,
  mergeTracks,
  retriangulate,
  triangulateImages,
} from './tracks';
import type { LiveSnapshotPayload } from '../sfmReconstructProtocol';
import {
  CAMERA_PARAM_STRIDE,
  DEPTH_EPSILON,
  KEYSTONE_CAMERA_MODEL,
  resolveKeystoneOptions,
  type KeystoneCameraDistortion,
  type KeystoneCameraModelKind,
  type KeystoneOptions,
  type KeystonePackedPoints,
  type KeystoneProgress,
  type KeystoneReport,
  type KeystoneResult,
  type KeystoneSceneState,
  type KeystoneSerializedCamera,
  type PointObsCSR,
} from './types';

const PYRAMID_LEVELS = 6;
const MAX_REG_TRIALS = 3;
const MAX_REG_ERROR_PX = 12.0;
const MIN_REG_INLIERS_DEFAULT = 12;

// ---------------------------------------------------------------------------
// State snapshot / rollback helpers
// ---------------------------------------------------------------------------

interface SceneSnapshot {
  readonly cameraParams: Float64Array;
  readonly registered: Uint8Array;
  readonly rotation: Float64Array;
  readonly translation: Float64Array;
  readonly pointOf: Int32Array;
  readonly pointCount: number;
  readonly xyz: Float64Array;
  readonly rgb: Uint8Array;
  readonly hasColor: Uint8Array;
  readonly alive: Uint8Array;
}

function captureSnapshot(state: KeystoneSceneState): SceneSnapshot {
  return {
    cameraParams: state.cameraParams.slice(),
    registered: state.registered.slice(),
    rotation: state.rotation.slice(),
    translation: state.translation.slice(),
    pointOf: state.pointOf.slice(),
    pointCount: state.pointCount,
    xyz: state.xyz.slice(),
    rgb: state.rgb.slice(),
    hasColor: state.hasColor.slice(),
    alive: state.alive.slice(),
  };
}

function restoreSnapshot(state: KeystoneSceneState, snap: SceneSnapshot): void {
  state.cameraParams = snap.cameraParams.slice();
  state.registered = snap.registered.slice();
  state.rotation = snap.rotation.slice();
  state.translation = snap.translation.slice();
  state.pointOf = snap.pointOf.slice();
  state.pointCount = snap.pointCount;
  state.xyz = snap.xyz.slice();
  state.rgb = snap.rgb.slice();
  state.hasColor = snap.hasColor.slice();
  state.alive = snap.alive.slice();
  state.raysDirty = true;
}

// ---------------------------------------------------------------------------
// Serialization helpers
// ---------------------------------------------------------------------------

function extractCameraDistortion(
  params: Float64Array,
  camIdx: number,
  kind: number,
): KeystoneCameraDistortion | null {
  const o = camIdx * CAMERA_PARAM_STRIDE;
  if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
    const k1 = params[o + 3];
    if (k1 === 0 || !Number.isFinite(k1)) return null;
    return { k1 };
  }
  if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
    const k1 = params[o + 3];
    const k2 = params[o + 4];
    if ((k1 === 0 && k2 === 0) || !Number.isFinite(k1) || !Number.isFinite(k2)) return null;
    return { k1, k2 };
  }
  if (kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
    const k1 = params[o + 4];
    const k2 = params[o + 5];
    const p1 = params[o + 6];
    const p2 = params[o + 7];
    if (
      (k1 === 0 && k2 === 0 && p1 === 0 && p2 === 0) ||
      !Number.isFinite(k1) ||
      !Number.isFinite(k2) ||
      !Number.isFinite(p1) ||
      !Number.isFinite(p2)
    ) {
      return null;
    }
    return { k1, k2, p1, p2 };
  }
  if (kind === KEYSTONE_CAMERA_MODEL.FULL_OPENCV) {
    const k1 = params[o + 4];
    const k2 = params[o + 5];
    const p1 = params[o + 6];
    const p2 = params[o + 7];
    const k3 = params[o + 8];
    const k4 = params[o + 9];
    const k5 = params[o + 10];
    const k6 = params[o + 11];
    if (
      (k1 === 0 && k2 === 0 && p1 === 0 && p2 === 0 && k3 === 0 && k4 === 0 && k5 === 0 && k6 === 0) ||
      !Number.isFinite(k1) ||
      !Number.isFinite(k2) ||
      !Number.isFinite(p1) ||
      !Number.isFinite(p2) ||
      !Number.isFinite(k3) ||
      !Number.isFinite(k4) ||
      !Number.isFinite(k5) ||
      !Number.isFinite(k6)
    ) {
      return null;
    }
    return { k1, k2, p1, p2, k3, k4, k5, k6 };
  }
  return null;
}

export function stateToSerializedCameras(state: KeystoneSceneState): KeystoneSerializedCamera[] {
  const out: KeystoneSerializedCamera[] = [];
  const off = state.pixelCenterOffset;
  for (let i = 0; i < state.numImages; i++) {
    if (!state.registered[i]) continue;
    const ro = i * 9;
    const to = i * 3;
    const cam = state.imageCamera[i];
    const kind = state.cameraModel[cam];
    const [fx, fy, cx, cy] = getCameraFxFyCxCy(state.cameraParams, cam, kind);
    const distortion = extractCameraDistortion(state.cameraParams, cam, kind);
    out.push({
      uuid: state.imageUuids[i],
      R: [
        [state.rotation[ro], state.rotation[ro + 1], state.rotation[ro + 2]],
        [state.rotation[ro + 3], state.rotation[ro + 4], state.rotation[ro + 5]],
        [state.rotation[ro + 6], state.rotation[ro + 7], state.rotation[ro + 8]],
      ],
      t: [state.translation[to], state.translation[to + 1], state.translation[to + 2]],
      K: {
        fx,
        fy,
        cx: cx - off,
        cy: cy - off,
      },
      groupKey: String(state.cameraIds[cam]),
      modelKind: kind as KeystoneCameraModelKind,
      ...(distortion ? { distortion } : {}),
    });
  }
  return out;
}

export function stateToPackedPoints(state: KeystoneSceneState): KeystonePackedPoints {
  const csr = buildPointObsCSR(state);
  const { obsKp, ptPtr } = csr;
  const off = state.pixelCenterOffset;

  // Map registered image index -> compact camera slot in serialized cameras.
  const imgToCamSlot = new Int32Array(state.numImages).fill(-1);
  const viewUuids: string[] = [];
  for (let i = 0; i < state.numImages; i++) {
    if (!state.registered[i]) continue;
    imgToCamSlot[i] = viewUuids.length;
    viewUuids.push(state.imageUuids[i]);
  }

  let livePts = 0;
  let totalObs = 0;
  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    let validViews = 0;
    for (let k = ptPtr[p]; k < ptPtr[p + 1]; k++) {
      if (imgToCamSlot[state.imageOf[obsKp[k]]] >= 0) validViews += 1;
    }
    if (validViews < 2) continue;
    livePts += 1;
    totalObs += validViews;
  }

  const pos = new Float64Array(livePts * 3);
  const col = new Uint8Array(livePts * 3);
  const colorMask = new Uint8Array(livePts);
  const errors = new Float32Array(livePts);
  const vcount = new Uint32Array(livePts);
  const vcam = new Uint32Array(totalObs);
  const vkp = new Uint32Array(totalObs);
  const vx = new Float32Array(totalObs);
  const vy = new Float32Array(totalObs);
  const projUV = new Float64Array(2);
  const { rotation, translation, cameraParams, cameraModel, imageCamera, xy } = state;

  let pOut = 0;
  let vOut = 0;
  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    const start = ptPtr[p];
    const end = ptPtr[p + 1];
    let validViews = 0;
    for (let k = start; k < end; k++) {
      if (imgToCamSlot[state.imageOf[obsKp[k]]] >= 0) validViews += 1;
    }
    if (validViews < 2) continue;

    const px = state.xyz[p * 3];
    const py = state.xyz[p * 3 + 1];
    const pz = state.xyz[p * 3 + 2];
    pos[pOut * 3] = px;
    pos[pOut * 3 + 1] = py;
    pos[pOut * 3 + 2] = pz;
    col[pOut * 3] = state.rgb[p * 3];
    col[pOut * 3 + 1] = state.rgb[p * 3 + 1];
    col[pOut * 3 + 2] = state.rgb[p * 3 + 2];
    colorMask[pOut] = state.hasColor[p];
    vcount[pOut] = validViews;

    let errSum = 0;
    let errCount = 0;
    for (let k = start; k < end; k++) {
      const kp = obsKp[k];
      const img = state.imageOf[kp];
      const slot = imgToCamSlot[img];
      if (slot < 0) continue;
      vcam[vOut] = slot;
      vkp[vOut] = kp - state.imageOffset[img];
      const obsX = xy[kp * 2];
      const obsY = xy[kp * 2 + 1];
      vx[vOut] = obsX - off;
      vy[vOut] = obsY - off;
      vOut += 1;

      const ro = img * 9;
      const to = img * 3;
      const xc = rotation[ro] * px + rotation[ro + 1] * py + rotation[ro + 2] * pz + translation[to];
      const yc = rotation[ro + 3] * px + rotation[ro + 4] * py + rotation[ro + 5] * pz + translation[to + 1];
      const zc = rotation[ro + 6] * px + rotation[ro + 7] * py + rotation[ro + 8] * pz + translation[to + 2];
      if (zc > DEPTH_EPSILON) {
        const cam = imageCamera[img];
        if (projectCamPoint(cameraParams, cam, cameraModel[cam], xc, yc, zc, projUV, 0)) {
          const err = Math.hypot(projUV[0] - obsX, projUV[1] - obsY);
          if (Number.isFinite(err)) {
            errSum += err;
            errCount += 1;
          }
        }
      }
    }
    errors[pOut] = errCount > 0 ? errSum / errCount : 0;
    pOut += 1;
  }

  return {
    pos,
    col,
    colorMask,
    errors,
    viewUuids,
    vcount,
    vcam,
    vkp,
    vx,
    vy,
  };
}

export function stateToLiveSnapshot(state: KeystoneSceneState): LiveSnapshotPayload {
  const cameras = stateToSerializedCameras(state);
  let livePts = 0;
  for (let p = 0; p < state.pointCount; p++) {
    if (state.alive[p]) livePts += 1;
  }
  const pos = new Float64Array(livePts * 3);
  const col = new Uint8Array(livePts * 3);
  let w = 0;
  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    pos[w * 3] = state.xyz[p * 3];
    pos[w * 3 + 1] = state.xyz[p * 3 + 1];
    pos[w * 3 + 2] = state.xyz[p * 3 + 2];
    col[w * 3] = state.rgb[p * 3];
    col[w * 3 + 1] = state.rgb[p * 3 + 1];
    col[w * 3 + 2] = state.rgb[p * 3 + 2];
    w += 1;
  }
  return { cameras, pos, col };
}

function countRegistered(state: KeystoneSceneState): number {
  let c = 0;
  for (let i = 0; i < state.numImages; i++) c += state.registered[i];
  return c;
}

function buildObservedMask(state: KeystoneSceneState, includeImages?: Uint8Array): Uint8Array {
  const obs = new Uint8Array(state.numImages);
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const p = state.pointOf[kp];
    if (p < 0 || !state.alive[p]) continue;
    const img = state.imageOf[kp];
    if (!state.registered[img]) continue;
    if (includeImages && !includeImages[img]) continue;
    obs[img] = 1;
  }
  return obs;
}

const MAX_COVIS_TRACK_VIEWS = 64;

function buildCovisibilityCounts(
  state: KeystoneSceneState,
  existingCsr?: PointObsCSR,
): Map<number, number> {
  const csr = existingCsr ?? buildPointObsCSR(state);
  const { obsKp, ptPtr } = csr;
  const { imageOf, registered, alive, pointOf } = state;
  const n = state.numImages;
  const counts = new Map<number, number>();
  const regImages: number[] = [];

  for (let p = 0; p < state.pointCount; p++) {
    if (!alive[p]) continue;
    const s = ptPtr[p];
    const e = ptPtr[p + 1];
    regImages.length = 0;
    for (let k = s; k < e; k++) {
      const kp = obsKp[k];
      if (existingCsr && pointOf[kp] !== p) continue;
      const img = imageOf[kp];
      if (registered[img]) regImages.push(img);
    }
    const len = regImages.length;
    if (len < 2) continue;

    // For mega-tracks (> 64 views), sample bounded pairs evenly to prevent O(V^2) blow-up.
    if (len > MAX_COVIS_TRACK_VIEWS) {
      const step = len / MAX_COVIS_TRACK_VIEWS;
      for (let a = 0; a < MAX_COVIS_TRACK_VIEWS; a++) {
        const ia = regImages[Math.floor(a * step)];
        for (let b = a + 1; b < MAX_COVIS_TRACK_VIEWS; b++) {
          const ib = regImages[Math.floor(b * step)];
          if (ia === ib) continue;
          const lo = ia < ib ? ia : ib;
          const hi = ia < ib ? ib : ia;
          const key = lo * n + hi;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      }
      continue;
    }

    for (let a = 0; a < len; a++) {
      const ia = regImages[a];
      for (let b = a + 1; b < len; b++) {
        const ib = regImages[b];
        if (ia === ib) continue;
        const lo = ia < ib ? ia : ib;
        const hi = ia < ib ? ib : ia;
        const key = lo * n + hi;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  return counts;
}

function hasAnyBogusCameras(state: KeystoneSceneState): boolean {
  for (let c = 0; c < state.numCameras; c++) {
    if (
      hasBogusCameraParams(
        state.cameraParams,
        c,
        state.cameraModel[c],
        state.cameraWidth[c],
        state.cameraHeight[c],
      )
    ) {
      return true;
    }
  }
  return false;
}

function hasNonFiniteState(state: KeystoneSceneState): boolean {
  for (let i = 0; i < state.cameraParams.length; i++) {
    if (!Number.isFinite(state.cameraParams[i])) return true;
  }
  for (let i = 0; i < state.numImages; i++) {
    if (!state.registered[i]) continue;
    const ro = i * 9;
    for (let k = 0; k < 9; k++) {
      if (!Number.isFinite(state.rotation[ro + k])) return true;
    }
    const to = i * 3;
    for (let k = 0; k < 3; k++) {
      if (!Number.isFinite(state.translation[to + k])) return true;
    }
  }
  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    const po = p * 3;
    if (
      !Number.isFinite(state.xyz[po]) ||
      !Number.isFinite(state.xyz[po + 1]) ||
      !Number.isFinite(state.xyz[po + 2])
    ) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Unposed image registration (6-level visibility pyramid + PnP + Cauchy LM)
// ---------------------------------------------------------------------------

/**
 * Collect unique `(kpIdx, ptId)` 2D-3D correspondences for an unposed image
 * from its verified correspondence edges pointing at live 3D points observed
 * by registered images.
 */
function gather2D3DMatches(
  state: KeystoneSceneState,
  imgIdx: number,
): { kpIdx: number[]; ptId: number[] } {
  const startKp = state.imageOffset[imgIdx];
  const endKp = state.imageOffset[imgIdx + 1];
  const kpIdx: number[] = [];
  const ptId: number[] = [];
  const seenKey = new Set<number>();

  for (let kp = startKp; kp < endKp; kp++) {
    const cStart = state.corrPtr[kp];
    const cEnd = state.corrPtr[kp + 1];
    for (let e = cStart; e < cEnd; e++) {
      const tgt = state.corrTarget[e];
      const tImg = state.imageOf[tgt];
      if (!state.registered[tImg]) continue;
      const p = state.pointOf[tgt];
      if (p < 0 || !state.alive[p]) continue;
      const dedupKey = kp * (state.pointCount + 1) + p;
      if (seenKey.has(dedupKey)) continue;
      seenKey.add(dedupKey);
      kpIdx.push(kp);
      ptId.push(p);
    }
  }
  return { kpIdx, ptId };
}

/**
 * Score unposed images using COLMAP/Keystone's 6-level 2D-3D visibility pyramid:
 * untried images first, then descending pyramid cell-coverage score.
 */
export function rankUnposedImages(
  state: KeystoneSceneState,
  trials: Int32Array,
  minVisiblePoints = MIN_REG_INLIERS_DEFAULT,
): number[] {
  const finest = 1 << PYRAMID_LEVELS;
  const scored: Array<{ readonly img: number; readonly tried: boolean; readonly score: number }> = [];

  for (let img = 0; img < state.numImages; img++) {
    if (state.registered[img]) continue;
    if (trials[img] >= MAX_REG_TRIALS) continue;

    const startKp = state.imageOffset[img];
    const endKp = state.imageOffset[img + 1];
    const cam = state.imageCamera[img];
    const width = Math.max(1, state.cameraWidth[cam] || 1000);
    const height = Math.max(1, state.cameraHeight[cam] || 1000);

    // Collect keypoints that see at least one live 3D point in a registered image.
    const visKp: number[] = [];
    for (let kp = startKp; kp < endKp; kp++) {
      const cStart = state.corrPtr[kp];
      const cEnd = state.corrPtr[kp + 1];
      let seesPoint = false;
      for (let e = cStart; e < cEnd; e++) {
        const tgt = state.corrTarget[e];
        if (!state.registered[state.imageOf[tgt]]) continue;
        const p = state.pointOf[tgt];
        if (p >= 0 && state.alive[p]) {
          seesPoint = true;
          break;
        }
      }
      if (seesPoint) visKp.push(kp);
    }
    if (visKp.length < minVisiblePoints) continue;

    let score = 0;
    for (let level = 0; level < PYRAMID_LEVELS; level++) {
      const shift = PYRAMID_LEVELS - 1 - level;
      const dim = 1 << (level + 1);
      const cellSet = new Set<number>();
      for (let i = 0; i < visKp.length; i++) {
        const kp = visKp[i];
        const gx = Math.max(0, Math.min(finest - 1, Math.floor((finest * state.xy[kp * 2]) / width)));
        const gy = Math.max(0, Math.min(finest - 1, Math.floor((finest * state.xy[kp * 2 + 1]) / height)));
        cellSet.add((gy >> shift) * dim + (gx >> shift));
      }
      score += cellSet.size * dim * dim;
    }

    scored.push({ img, tried: trials[img] > 0, score });
  }

  scored.sort((a, b) => {
    if (a.tried !== b.tried) return a.tried ? 1 : -1;
    return b.score - a.score;
  });
  return scored.map((s) => s.img);
}

/**
 * Register unposed images one at a time via PnP + Cauchy-loss LM pose refinement,
 * continuing inlier tracks and triangulating the newly registered image immediately.
 */
export function registerUnposedImages(
  state: KeystoneSceneState,
  refineFocal: boolean,
  refineExtra: boolean,
  minInliers = MIN_REG_INLIERS_DEFAULT,
): number {
  const trials = new Int32Array(state.numImages);
  const regPerCam = new Int32Array(state.numCameras);
  for (let i = 0; i < state.numImages; i++) {
    if (state.registered[i]) regPerCam[state.imageCamera[i]] += 1;
  }

  let registeredCount = 0;
  for (;;) {
    const candidates = rankUnposedImages(state, trials, minInliers);
    let addedOne = false;

    for (const imgIdx of candidates) {
      trials[imgIdx] += 1;
      const { kpIdx, ptId } = gather2D3DMatches(state, imgIdx);
      if (kpIdx.length < minInliers) continue;

      const count = kpIdx.length;
      const worldPts = new Float64Array(count * 3);
      const imagePts = new Float64Array(count * 2);
      for (let i = 0; i < count; i++) {
        const po = ptId[i] * 3;
        worldPts[i * 3] = state.xyz[po];
        worldPts[i * 3 + 1] = state.xyz[po + 1];
        worldPts[i * 3 + 2] = state.xyz[po + 2];
        const ko = kpIdx[i] * 2;
        imagePts[i * 2] = state.xy[ko];
        imagePts[i * 2 + 1] = state.xy[ko + 1];
      }

      const cam = state.imageCamera[imgIdx];
      const kind = state.cameraModel[cam];
      const pnp = solvePnpPose(
        worldPts,
        imagePts,
        count,
        state.cameraParams,
        cam,
        kind,
        MAX_REG_ERROR_PX,
        500,
        imgIdx,
      );
      if (!pnp || pnp.inlierCount < minInliers) continue;

      // Save old pose/params in case Cauchy refinement produces non-finite values.
      const prevR = state.rotation.slice(imgIdx * 9, imgIdx * 9 + 9);
      const prevT = state.translation.slice(imgIdx * 3, imgIdx * 3 + 3);
      const prevP = state.cameraParams.slice(cam * CAMERA_PARAM_STRIDE, (cam + 1) * CAMERA_PARAM_STRIDE);

      state.rotation.set(pnp.R, imgIdx * 9);
      state.translation.set(pnp.t, imgIdx * 3);

      const inlW = new Float64Array(pnp.inlierCount * 3);
      const inlI = new Float64Array(pnp.inlierCount * 2);
      let wi = 0;
      for (let i = 0; i < count; i++) {
        if (!pnp.inliers[i]) continue;
        inlW[wi * 3] = worldPts[i * 3];
        inlW[wi * 3 + 1] = worldPts[i * 3 + 1];
        inlW[wi * 3 + 2] = worldPts[i * 3 + 2];
        inlI[wi * 2] = imagePts[i * 2];
        inlI[wi * 2 + 1] = imagePts[i * 2 + 1];
        wi += 1;
      }

      const canRefineCam =
        regPerCam[cam] === 0 ||
        hasBogusCameraParams(
          state.cameraParams,
          cam,
          kind,
          state.cameraWidth[cam],
          state.cameraHeight[cam],
        );
      const refined = refinePoseCauchy(
        state,
        imgIdx,
        inlW,
        inlI,
        pnp.inlierCount,
        canRefineCam && refineFocal,
        canRefineCam && refineExtra,
        100,
      );

      if (
        !refined.ok ||
        (canRefineCam &&
          hasBogusCameraParams(
            state.cameraParams,
            cam,
            kind,
            state.cameraWidth[cam],
            state.cameraHeight[cam],
          ))
      ) {
        state.rotation.set(prevR, imgIdx * 9);
        state.translation.set(prevT, imgIdx * 3);
        state.cameraParams.set(prevP, cam * CAMERA_PARAM_STRIDE);
        continue;
      }

      // Re-evaluate 2D-3D reprojection error with the refined pose to compute post-refinement
      // inliers, enforcing unique imageOf per 3D point (lowest error wins per point).
      const maxErrSq = MAX_REG_ERROR_PX * MAX_REG_ERROR_PX;
      const ro = imgIdx * 9;
      const to = imgIdx * 3;
      const projUV = new Float64Array(2);
      const bestKpByPt = new Map<number, { kp: number; errSq: number }>();
      let postInlierCount = 0;

      for (let i = 0; i < count; i++) {
        const px = worldPts[i * 3];
        const py = worldPts[i * 3 + 1];
        const pz = worldPts[i * 3 + 2];
        const xc = state.rotation[ro] * px + state.rotation[ro + 1] * py + state.rotation[ro + 2] * pz + state.translation[to];
        const yc = state.rotation[ro + 3] * px + state.rotation[ro + 4] * py + state.rotation[ro + 5] * pz + state.translation[to + 1];
        const zc = state.rotation[ro + 6] * px + state.rotation[ro + 7] * py + state.rotation[ro + 8] * pz + state.translation[to + 2];
        if (!(zc > DEPTH_EPSILON)) continue;
        if (!projectCamPoint(state.cameraParams, cam, kind, xc, yc, zc, projUV, 0)) continue;
        const dx = projUV[0] - imagePts[i * 2];
        const dy = projUV[1] - imagePts[i * 2 + 1];
        const errSq = dx * dx + dy * dy;
        if (errSq > maxErrSq) continue;
        postInlierCount += 1;
        const kp = kpIdx[i];
        const p = ptId[i];
        const prev = bestKpByPt.get(p);
        if (!prev || errSq < prev.errSq) {
          bestKpByPt.set(p, { kp, errSq });
        }
      }

      if (postInlierCount < minInliers) {
        state.rotation.set(prevR, imgIdx * 9);
        state.translation.set(prevT, imgIdx * 3);
        state.cameraParams.set(prevP, cam * CAMERA_PARAM_STRIDE);
        continue;
      }

      state.registered[imgIdx] = 1;
      regPerCam[cam] += 1;

      // Ensure viewing rays exist for the newly registered image before triangulation.
      computeViewingRaysForImage(state, imgIdx);

      // Build set of 3D points already observed by this image (defensive check).
      const alreadyObserved = new Set<number>();
      for (let kp = state.imageOffset[imgIdx]; kp < state.imageOffset[imgIdx + 1]; kp++) {
        const p = state.pointOf[kp];
        if (p >= 0 && state.alive[p]) alreadyObserved.add(p);
      }

      // Continue tracks for post-refinement inlier keypoints (unique image per 3D point).
      for (const [p, { kp }] of bestKpByPt.entries()) {
        if (alreadyObserved.has(p)) continue;
        if (state.pointOf[kp] < 0) {
          state.pointOf[kp] = p;
          alreadyObserved.add(p);
        }
      }

      // Immediately triangulate the newly registered image so later views can resect against it.
      const onlyMask = new Uint8Array(state.numImages);
      onlyMask[imgIdx] = 1;
      triangulateImages(state, onlyMask);

      registeredCount += 1;
      addedOne = true;
      break;
    }

    if (!addedOne) break;
  }

  return registeredCount;
}

// ---------------------------------------------------------------------------
// Iterative global refinement & outer Keystone rounds
// ---------------------------------------------------------------------------

export interface RunKeystoneRoundsHooks {
  readonly signal?: AbortSignal;
  readonly onProgress?: (p: KeystoneProgress) => void;
  readonly onLiveSnapshot?: (snap: LiveSnapshotPayload) => void;
  readonly minRegInliers?: number;
}

function getComponentsList(state: KeystoneSceneState): number[][] {
  const map = new Map<number, number[]>();
  for (let i = 0; i < state.numImages; i++) {
    const c = state.component[i];
    if (c < 0) continue;
    let list = map.get(c);
    if (!list) {
      list = [];
      map.set(c, list);
    }
    list.push(i);
  }
  return [...map.values()];
}

function hasSharedCameraAcrossComponents(state: KeystoneSceneState): boolean {
  const compByCam = new Map<number, Set<number>>();
  for (let i = 0; i < state.numImages; i++) {
    const comp = state.component[i];
    if (comp < 0) continue;
    const cam = state.imageCamera[i];
    let set = compByCam.get(cam);
    if (!set) {
      set = new Set();
      compByCam.set(cam, set);
    }
    set.add(comp);
  }
  for (const set of compByCam.values()) {
    if (set.size > 1) return true;
  }
  return false;
}

/**
 * Execute the full Keystone refinement loop in place on `state` and return a `KeystoneResult`.
 */
export function runKeystoneRounds(
  state: KeystoneSceneState,
  rawOptions?: KeystoneOptions,
  hooks: RunKeystoneRoundsHooks = {},
): KeystoneResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const options = resolveKeystoneOptions(rawOptions);
  state.maxAngleErrorRad = (options.maxAngleErrorDeg * Math.PI) / 180.0;
  state.minTriangulationAngleRad = (options.minTriangulationAngleDeg * Math.PI) / 180.0;
  state.maxReprojectionErrorPx = options.maxReprojectionErrorPx;

  const initialRegistered = countRegistered(state);
  const initialPoints = countLivePointsAndObservations(state).numPoints;
  const initialReprojErrorPx = computeMeanReprojectionError(state);
  const initialBogus = hasAnyBogusCameras(state);
  const initialSnapshot = captureSnapshot(state);

  const components = getComponentsList(state);
  const sharedIntrinsics =
    (options.refineFocalLength || options.refinePrincipalPoint || options.refineExtraParams) &&
    hasSharedCameraAcrossComponents(state);

  const innerRefineFocal = sharedIntrinsics ? false : options.refineFocalLength;
  const innerRefinePrincipal = sharedIntrinsics ? false : options.refinePrincipalPoint;
  const innerRefineExtra = sharedIntrinsics ? false : options.refineExtraParams;

  const totalRounds = Math.max(1, options.numRounds);
  let roundsCompleted = 0;
  let aborted = false;

  const hasUnposed = initialRegistered < state.numImages;

  for (let round = 0; round < totalRounds; round++) {
    if (hooks.signal?.aborted) {
      aborted = true;
      break;
    }

    const roundBaseProgress = round / totalRounds;
    const roundSpan = 1 / totalRounds;

    // 1. Triangulate all registered images.
    hooks.onProgress?.({
      phase: 'triangulation',
      round: round + 1,
      totalRounds,
      progress: roundBaseProgress + roundSpan * 0.1,
      message: `Round ${round + 1}/${totalRounds}: triangulating tracks…`,
      registeredCameras: countRegistered(state),
      pointCount: countLivePointsAndObservations(state).numPoints,
    });

    if (state.corrTarget.length > 0) {
      triangulateImages(state);
    }

    // 2. Iterative global refinement.
    const countsBeforeRef = countLivePointsAndObservations(state);
    if (countsBeforeRef.numPoints > 0) {
      if (state.corrTarget.length > 0) {
        completeTracks(state);
        mergeTracks(state);
        retriangulate(state);
      }

      for (let inner = 0; inner < options.numInnerIterations; inner++) {
        if (hooks.signal?.aborted) {
          aborted = true;
          break;
        }
        const { numObservations } = countLivePointsAndObservations(state);
        const csr = buildPointObsCSR(state);
        filterNegativeDepth(state, csr);

        hooks.onProgress?.({
          phase: 'refinement',
          round: round + 1,
          totalRounds,
          progress: roundBaseProgress + roundSpan * (0.2 + 0.6 * ((inner + 1) / Math.max(1, options.numInnerIterations))),
          message: `Round ${round + 1}/${totalRounds}: bundle adjustment (${inner + 1}/${options.numInnerIterations})…`,
          registeredCameras: countRegistered(state),
          pointCount: countLivePointsAndObservations(state).numPoints,
        });

        const covis = buildCovisibilityCounts(state, csr);
        if (components.length === 0) {
          // Fallback: treat all registered images as one component if no correspondence edges exist.
          const allObs = buildObservedMask(state);
          const tempComp = new Int32Array(state.numImages).fill(0);
          const gauge = selectGlobalGauge(
            state.numImages,
            tempComp,
            allObs,
            state.rotation,
            state.translation,
            covis,
          );
          bundleAdjust(state, gauge, {
            refineFocalLength: innerRefineFocal,
            refinePrincipalPoint: innerRefinePrincipal,
            refineExtraParams: innerRefineExtra,
            maxIterations: options.baMaxIterations,
            functionTolerance: options.baFunctionTolerance,
          });
        } else {
          for (const compImages of components) {
            const include = new Uint8Array(state.numImages);
            let regInComp = 0;
            for (const img of compImages) {
              if (state.registered[img]) {
                include[img] = 1;
                regInComp += 1;
              }
            }
            if (regInComp < 2) continue;
            const obs = buildObservedMask(state, include);
            const gauge = selectGlobalGauge(
              state.numImages,
              state.component,
              obs,
              state.rotation,
              state.translation,
              covis,
            );
            bundleAdjust(state, gauge, {
              refineFocalLength: innerRefineFocal,
              refinePrincipalPoint: innerRefinePrincipal,
              refineExtraParams: innerRefineExtra,
              maxIterations: options.baMaxIterations,
              functionTolerance: options.baFunctionTolerance,
              includeImages: include,
            });
          }
        }

        let changed = 0;
        if (state.corrTarget.length > 0) {
          changed += completeTracks(state);
          changed += mergeTracks(state);
        }
        changed += filterPoints(state);

        if (numObservations === 0 || changed / numObservations < options.minObservationChange) {
          break;
        }
      }
    }

    if (aborted) break;

    // 3. Register unposed images at the end of round 0.
    if (round === 0 && options.registerUnposed && hasUnposed && state.corrTarget.length > 0) {
      hooks.onProgress?.({
        phase: 'registration',
        round: round + 1,
        totalRounds,
        progress: roundBaseProgress + roundSpan * 0.85,
        message: 'Registering unposed images…',
        registeredCameras: countRegistered(state),
        pointCount: countLivePointsAndObservations(state).numPoints,
      });
      registerUnposedImages(
        state,
        options.refineFocalLength,
        options.refineExtraParams,
        hooks.minRegInliers ?? MIN_REG_INLIERS_DEFAULT,
      );
    }

    // 4. Shared-intrinsics cross-component BA (if cameras are shared across components).
    if (sharedIntrinsics && countLivePointsAndObservations(state).numPoints > 0) {
      const obs = buildObservedMask(state);
      const covis = buildCovisibilityCounts(state);
      const gauge = selectSharedIntrinsicsGauge(
        state.numImages,
        state.component,
        obs,
        state.rotation,
        state.translation,
        covis,
      );
      bundleAdjust(state, gauge, {
        refineFocalLength: options.refineFocalLength,
        refinePrincipalPoint: options.refinePrincipalPoint,
        refineExtraParams: options.refineExtraParams,
        maxIterations: options.baMaxIterations,
        functionTolerance: options.baFunctionTolerance,
      });
      filterPoints(state);
    }

    roundsCompleted = round + 1;
    hooks.onLiveSnapshot?.(stateToLiveSnapshot(state));
  }

  // Finalize & rollback check.
  hooks.onProgress?.({
    phase: 'finalize',
    round: roundsCompleted,
    totalRounds,
    progress: 1,
    message: aborted ? 'Keystone refinement aborted.' : 'Finalizing refined scene…',
    registeredCameras: countRegistered(state),
    pointCount: countLivePointsAndObservations(state).numPoints,
  });

  const finalCounts = countLivePointsAndObservations(state);
  let rolledBack = false;
  let rollbackReason: string | undefined;
  if (aborted) {
    restoreSnapshot(state, initialSnapshot);
  } else {
    if (finalCounts.numPoints === 0) {
      rollbackReason = '0 triangulated 3D points';
    } else if (hasNonFiniteState(state)) {
      rollbackReason = 'non-finite pose or point coordinates';
    } else if (!initialBogus && hasAnyBogusCameras(state)) {
      rollbackReason = 'diverged camera intrinsics';
    }
    if (rollbackReason) {
      restoreSnapshot(state, initialSnapshot);
      rolledBack = true;
    }
  }

  const endCounts = countLivePointsAndObservations(state);
  const meanReprojErrorPx = computeMeanReprojectionError(state);
  const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  const report: KeystoneReport = {
    roundsCompleted,
    initialRegistered,
    finalRegistered: countRegistered(state),
    initialPoints,
    finalPoints: endCounts.numPoints,
    initialReprojErrorPx,
    meanReprojErrorPx,
    rolledBack,
    ...(rollbackReason ? { rollbackReason } : {}),
    elapsedMs,
  };

  return {
    status: aborted ? 'aborted' : rolledBack ? 'rollback' : 'ok',
    cameras: stateToSerializedCameras(state),
    points: stateToPackedPoints(state),
    report,
  };
}
