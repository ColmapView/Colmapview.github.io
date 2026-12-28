import {
  getCameraFxFyCxCy,
  keystoneModelToColmap,
  projectCamPoint,
  undistortNormalized,
} from '../keystone/cameraModels';
import { bundleAdjustGpu } from '../keystone/gpuSchurBa';
import { refinePoseCauchy, solvePnpPose } from '../keystone/pnp';
import { bundleAdjust, type BundleAdjustOptions } from '../keystone/schurBa';
import {
  CAMERA_PARAM_STRIDE,
  KEYSTONE_CAMERA_MODEL,
  type GaugeConstraint,
  type KeystoneCameraModelKind,
  type KeystoneSceneState,
} from '../keystone/types';
import type {
  PackedSparsePointColumns,
  SerializedReconstructResult,
  SerializedSfmCamera,
} from '../sfmReconstructProtocol';
import {
  solveEpipolarAlignmentGpu,
  solveGlobalRotationsGpu,
  triangulateTracksGpu,
} from './globalSfmGpu';
import {
  buildMstInit,
  buildVerifiedPoseGraph,
  clampFocalPx,
  searchGlobalFocalScale,
} from './relativePose';
import { buildTracks } from './tracks';
import {
  DEFAULT_GLOBAL_SFM_OPTIONS,
  type GlobalSfmImageInput,
  type GlobalSfmOptions,
  type GlobalSfmPairInput,
  type GlobalSfmResult,
  type GlobalSfmStats,
  type PackedTracksCSR,
  type VerifiedPairRelPose,
} from './types';

// ---------------------------------------------------------------------------
// FastMap WebGPU Global SfM Orchestrator (G0 -> G1 -> G2 -> G3 -> Rescue -> G4)
// ---------------------------------------------------------------------------

export interface QualityGateInput {
  readonly registered: number;
  readonly largestComponent: number;
  readonly totalImages?: number;
  readonly points3D: number;
  readonly medianReprojPx: number;
  readonly meanReprojPx: number;
  readonly allFinite: boolean;
}

export function evaluateGlobalSfmQualityGate(
  stats: QualityGateInput,
): { accepted: boolean; reason?: string } {
  if (!stats.allFinite) {
    return { accepted: false, reason: 'Non-finite camera pose or 3D point' };
  }
  if (stats.totalImages !== undefined && stats.totalImages >= 6) {
    const minTotalReg = Math.floor(0.70 * stats.totalImages);
    if (stats.registered < minTotalReg) {
      return {
        accepted: false,
        reason: `Registered ${stats.registered}/${stats.totalImages} below 70% total-image gate (${minTotalReg})`,
      };
    }
  }
  const minReg = Math.max(3, Math.floor(0.85 * stats.largestComponent));
  if (stats.registered < minReg) {
    return {
      accepted: false,
      reason: `Registered ${stats.registered}/${stats.largestComponent} below 85% gate (${minReg})`,
    };
  }
  const minPts = Math.max(50, stats.registered * 25);
  if (stats.points3D < minPts) {
    return {
      accepted: false,
      reason: `3D points ${stats.points3D} below minimum gate (${minPts})`,
    };
  }
  if (!(stats.medianReprojPx <= 2.0) || !(stats.meanReprojPx <= 3.5)) {
    return {
      accepted: false,
      reason: `Reprojection error too high (median=${stats.medianReprojPx.toFixed(2)}px, mean=${stats.meanReprojPx.toFixed(2)}px)`,
    };
  }
  return { accepted: true };
}

export function resolveKeystoneModelKind(
  lensModel?: GlobalSfmOptions['lensModel'],
): KeystoneCameraModelKind {
  switch (lensModel) {
    case 'pinhole':
      return KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE;
    case 'radial2':
      return KEYSTONE_CAMERA_MODEL.RADIAL;
    case 'opencv':
    case 'full_opencv':
      // gpuSchurBa supports up to OPENCV (8-param Brown-Conrady).
      return KEYSTONE_CAMERA_MODEL.OPENCV;
    case 'radial':
    default:
      return KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL;
  }
}

export interface CameraGroupMeta {
  readonly sensorId: string | number | null;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly cy: number;
  readonly focalPriorPx: number;
  readonly imageIndices: number[];
}

export function buildCameraGroups(
  images: readonly GlobalSfmImageInput[],
  cameraGrouping?: GlobalSfmOptions['cameraGrouping'],
): { numCameras: number; imageCamera: Int32Array; camMeta: CameraGroupMeta[] } {
  const mode = cameraGrouping ?? 'auto';
  const keyToCam = new Map<string, number>();
  const imageCamera = new Int32Array(images.length);
  const accum: Array<{
    sensorId: string | number | null;
    width: number;
    height: number;
    cxSum: number;
    cySum: number;
    fSum: number;
    imageIndices: number[];
  }> = [];

  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const key = mode === 'per-image'
      ? `img:${img.uuid}`
      : mode === 'shared'
        ? `dim:${img.width}x${img.height}`
        : (img.cameraGroupKey
          ?? (img.sensorId !== null && img.sensorId !== undefined
            ? `sensor:${String(img.sensorId)}`
            : `dim:${img.width}x${img.height}`));
    let camIdx = keyToCam.get(key);
    if (camIdx === undefined) {
      camIdx = accum.length;
      keyToCam.set(key, camIdx);
      accum.push({
        sensorId: mode === 'per-image' ? null : (img.sensorId ?? null),
        width: img.width,
        height: img.height,
        cxSum: img.cx,
        cySum: img.cy,
        fSum: img.focalPriorPx,
        imageIndices: [i],
      });
    } else {
      const g = accum[camIdx];
      if (g.sensorId !== (img.sensorId ?? null)) {
        // Keep a single shared sensorId only when all grouped images agree.
        g.sensorId = null;
      }
      g.cxSum += img.cx;
      g.cySum += img.cy;
      g.fSum += img.focalPriorPx;
      g.imageIndices.push(i);
    }
    imageCamera[i] = camIdx;
  }

  const camMeta: CameraGroupMeta[] = accum.map((g) => {
    const n = g.imageIndices.length;
    return {
      sensorId: g.sensorId,
      width: g.width,
      height: g.height,
      cx: g.cxSum / n,
      cy: g.cySum / n,
      focalPriorPx: g.fSum / n,
      imageIndices: g.imageIndices,
    };
  });

  return { numCameras: camMeta.length, imageCamera, camMeta };
}

export interface SelfCalDistortionEntry {
  readonly sensorId: string | number | null;
  readonly imageUuid?: string;
  readonly full: true;
  readonly k1?: number;
  readonly k2?: number;
  readonly p1?: number;
  readonly p2?: number;
}

export function extractSelfCalDistortion(
  state: KeystoneSceneState,
  camMeta: readonly CameraGroupMeta[],
): SelfCalDistortionEntry[] {
  const rows: SelfCalDistortionEntry[] = [];
  for (let c = 0; c < state.numCameras; c++) {
    const kind = state.cameraModel[c];
    const o = c * CAMERA_PARAM_STRIDE;
    let k1 = 0;
    let k2 = 0;
    let p1 = 0;
    let p2 = 0;
    if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
      k1 = state.cameraParams[o + 3];
    } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
      k1 = state.cameraParams[o + 3];
      k2 = state.cameraParams[o + 4];
    } else if (kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
      k1 = state.cameraParams[o + 4];
      k2 = state.cameraParams[o + 5];
      p1 = state.cameraParams[o + 6];
      p2 = state.cameraParams[o + 7];
    } else {
      continue;
    }
    if (Math.abs(k1) === 0 && Math.abs(k2) === 0 && Math.abs(p1) === 0 && Math.abs(p2) === 0) {
      continue;
    }
    const meta = camMeta[c];
    const coeffs = {
      ...(Number.isFinite(k1) && k1 !== 0 ? { k1 } : {}),
      ...(Number.isFinite(k2) && k2 !== 0 ? { k2 } : {}),
      ...(Number.isFinite(p1) && p1 !== 0 ? { p1 } : {}),
      ...(Number.isFinite(p2) && p2 !== 0 ? { p2 } : {}),
    };
    if (Object.keys(coeffs).length === 0) continue;
    if (meta && meta.sensorId !== null && meta.sensorId !== undefined) {
      rows.push({ sensorId: meta.sensorId, full: true, ...coeffs });
    } else if (meta) {
      for (const imgIdx of meta.imageIndices) {
        if (!state.registered[imgIdx]) continue;
        rows.push({ sensorId: null, imageUuid: state.imageUuids[imgIdx], full: true, ...coeffs });
      }
    }
  }
  return rows;
}

function emptyResult(reason: string): SerializedReconstructResult {
  return {
    status: 'rejected',
    reason,
    cameras: [],
    points: {
      pos: new Float64Array(0),
      col: null,
      colorMask: null,
      viewUuids: [],
      vcount: new Uint32Array(0),
      vcam: new Uint32Array(0),
      vkp: new Uint32Array(0),
      vx: null,
      vy: null,
    },
    summary: { solver: 'fastmap-gpu', rejected: true, reason },
    secondaryModels: [],
  };
}

function rejectResult(
  reason: string,
  stats: Partial<GlobalSfmStats> & { stageMs: Record<string, number> },
): GlobalSfmResult {
  return {
    accepted: false,
    rejectReason: reason,
    result: emptyResult(reason),
    stats: {
      registered: stats.registered ?? 0,
      largestComponent: stats.largestComponent ?? 0,
      points3D: stats.points3D ?? 0,
      medianReprojPx: stats.medianReprojPx ?? Infinity,
      meanReprojPx: stats.meanReprojPx ?? Infinity,
      focalScale: stats.focalScale,
      stageMs: stats.stageMs,
    },
  };
}

function initCameraParamsRow(
  cameraParams: Float64Array,
  camIdx: number,
  modelKind: KeystoneCameraModelKind,
  focal: number,
  cx: number,
  cy: number,
): void {
  const o = camIdx * CAMERA_PARAM_STRIDE;
  cameraParams.fill(0, o, o + CAMERA_PARAM_STRIDE);
  if (modelKind === KEYSTONE_CAMERA_MODEL.OPENCV) {
    cameraParams[o] = focal;
    cameraParams[o + 1] = focal;
    cameraParams[o + 2] = cx;
    cameraParams[o + 3] = cy;
  } else {
    cameraParams[o] = focal;
    cameraParams[o + 1] = cx;
    cameraParams[o + 2] = cy;
  }
}

function buildKeystoneState(
  images: readonly GlobalSfmImageInput[],
  focals: Float64Array,
  rotations: Float64Array,
  centers: Float64Array,
  registered: Uint8Array,
  tracks: PackedTracksCSR,
  triPts: Float32Array,
  maxReprojPx: number,
  minTriangAngleDeg: number,
  modelKind: KeystoneCameraModelKind,
  cameraGrouping?: GlobalSfmOptions['cameraGrouping'],
): { state: KeystoneSceneState; imgOffset: Int32Array; trackToPt: Int32Array; camMeta: CameraGroupMeta[] } {
  const numImages = images.length;
  const { numCameras, imageCamera, camMeta } = buildCameraGroups(images, cameraGrouping);
  const cameraIds = new Int32Array(numCameras);
  const cameraModel = new Uint8Array(numCameras);
  const cameraColmapModelId = new Int32Array(numCameras);
  const cameraWidth = new Int32Array(numCameras);
  const cameraHeight = new Int32Array(numCameras);
  const cameraParams = new Float64Array(numCameras * CAMERA_PARAM_STRIDE);
  const colmapModelId = keystoneModelToColmap(modelKind);

  for (let c = 0; c < numCameras; c++) {
    const meta = camMeta[c];
    let fSum = 0;
    for (const imgIdx of meta.imageIndices) fSum += focals[imgIdx];
    const groupFocal = fSum / meta.imageIndices.length;
    cameraIds[c] = c + 1;
    cameraModel[c] = modelKind;
    cameraColmapModelId[c] = colmapModelId;
    cameraWidth[c] = meta.width;
    cameraHeight[c] = meta.height;
    initCameraParamsRow(cameraParams, c, modelKind, groupFocal, meta.cx, meta.cy);
  }

  const imageIds = new Int32Array(numImages);
  const imageNames: string[] = new Array(numImages);
  const imageUuids: string[] = new Array(numImages);
  const component = new Int32Array(numImages);
  const translation = new Float64Array(numImages * 3);
  const imgOffset = new Int32Array(numImages + 1);

  for (let i = 0; i < numImages; i++) {
    const img = images[i];
    imageIds[i] = i + 1;
    imageNames[i] = img.uuid;
    imageUuids[i] = img.uuid;
    component[i] = registered[i] ? 0 : -1;

    // t = -R * C
    const r = i * 9;
    const c = i * 3;
    const cx = centers[c], cy = centers[c + 1], cz = centers[c + 2];
    translation[c] = -(rotations[r] * cx + rotations[r + 1] * cy + rotations[r + 2] * cz);
    translation[c + 1] = -(rotations[r + 3] * cx + rotations[r + 4] * cy + rotations[r + 5] * cz);
    translation[c + 2] = -(rotations[r + 6] * cx + rotations[r + 7] * cy + rotations[r + 8] * cz);

    imgOffset[i + 1] = imgOffset[i] + (img.xy.length >>> 1);
  }

  const numKeypoints = imgOffset[numImages];
  const xy = new Float64Array(numKeypoints * 2);
  const imageOf = new Int32Array(numKeypoints);
  for (let i = 0; i < numImages; i++) {
    const src = images[i].xy;
    const off = imgOffset[i];
    const n = src.length >>> 1;
    for (let k = 0; k < n; k++) {
      xy[(off + k) * 2] = src[k * 2];
      xy[(off + k) * 2 + 1] = src[k * 2 + 1];
      imageOf[off + k] = i;
    }
  }

  const pointOf = new Int32Array(numKeypoints).fill(-1);
  const trackToPt = new Int32Array(tracks.numTracks).fill(-1);
  const xyzList: number[] = [];
  const rgbList: number[] = [];
  const hasColorList: number[] = [];
  const projUV = new Float64Array(2);
  const initThresh = maxReprojPx * 2.0;

  for (let t = 0; t < tracks.numTracks; t++) {
    if (!(triPts[t * 4 + 3] >= 0)) continue;
    const px = triPts[t * 4];
    const py = triPts[t * 4 + 1];
    const pz = triPts[t * 4 + 2];
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) continue;

    const s = tracks.trackPtr[t];
    const e = tracks.trackPtr[t + 1];
    const inlierObs: number[] = [];
    let rSum = 0, gSum = 0, bSum = 0, cCount = 0;
    for (let k = s; k < e; k++) {
      const img = tracks.obsImg[k];
      const kp = tracks.obsKp[k];
      const gKp = imgOffset[img] + kp;
      const r = img * 9;
      const tr = img * 3;
      const xc = rotations[r] * px + rotations[r + 1] * py + rotations[r + 2] * pz + translation[tr];
      const yc = rotations[r + 3] * px + rotations[r + 4] * py + rotations[r + 5] * pz + translation[tr + 1];
      const zc = rotations[r + 6] * px + rotations[r + 7] * py + rotations[r + 8] * pz + translation[tr + 2];
      const camIdx = imageCamera[img];
      if (!projectCamPoint(cameraParams, camIdx, cameraModel[camIdx], xc, yc, zc, projUV, 0)) continue;
      const err = Math.hypot(projUV[0] - xy[gKp * 2], projUV[1] - xy[gKp * 2 + 1]);
      if (!Number.isFinite(err) || err > initThresh) continue;
      inlierObs.push(k);
      const rgb = images[img].rgb;
      if (rgb && kp * 3 + 2 < rgb.length) {
        rSum += rgb[kp * 3];
        gSum += rgb[kp * 3 + 1];
        bSum += rgb[kp * 3 + 2];
        cCount += 1;
      }
    }
    if (inlierObs.length < 2) continue;

    const ptIdx = xyzList.length / 3;
    trackToPt[t] = ptIdx;
    xyzList.push(px, py, pz);
    for (let m = 0; m < inlierObs.length; m++) {
      const k = inlierObs[m];
      pointOf[imgOffset[tracks.obsImg[k]] + tracks.obsKp[k]] = ptIdx;
    }
    if (cCount > 0) {
      rgbList.push(Math.round(rSum / cCount), Math.round(gSum / cCount), Math.round(bSum / cCount));
      hasColorList.push(1);
    } else {
      rgbList.push(180, 180, 180);
      hasColorList.push(0);
    }
  }

  const pointCount = xyzList.length / 3;
  const alive = new Uint8Array(pointCount).fill(1);

  const state: KeystoneSceneState = {
    numCameras,
    cameraIds,
    cameraModel,
    cameraColmapModelId,
    cameraWidth,
    cameraHeight,
    cameraParams,
    initialParams: new Float64Array(cameraParams),
    numImages,
    imageIds,
    imageNames,
    imageUuids,
    imageCamera,
    registered: new Uint8Array(registered),
    rotation: new Float64Array(rotations),
    translation,
    component,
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
    xyz: Float64Array.from(xyzList),
    rgb: Uint8Array.from(rgbList),
    hasColor: Uint8Array.from(hasColorList),
    alive,
    pixelCenterOffset: 0,
    maxAngleErrorRad: (2.0 * Math.PI) / 180,
    minTriangulationAngleRad: (minTriangAngleDeg * Math.PI) / 180,
    maxReprojectionErrorPx: maxReprojPx,
  };
  return { state, imgOffset, trackToPt, camMeta };
}

function buildGauge(state: KeystoneSceneState, anchorIdx: number): GaugeConstraint {
  const constantPose = new Uint8Array(state.numImages);
  constantPose[anchorIdx] = 1;

  // Fix dominant translation axis of the farthest registered image from the anchor.
  const ar = anchorIdx * 9;
  const at = anchorIdx * 3;
  const acx = -(state.rotation[ar] * state.translation[at] + state.rotation[ar + 3] * state.translation[at + 1] + state.rotation[ar + 6] * state.translation[at + 2]);
  const acy = -(state.rotation[ar + 1] * state.translation[at] + state.rotation[ar + 4] * state.translation[at + 1] + state.rotation[ar + 7] * state.translation[at + 2]);
  const acz = -(state.rotation[ar + 2] * state.translation[at] + state.rotation[ar + 5] * state.translation[at + 1] + state.rotation[ar + 8] * state.translation[at + 2]);

  let farIdx = -1;
  let farDistSq = -1;
  let farAxis: 0 | 1 | 2 = 0;
  for (let i = 0; i < state.numImages; i++) {
    if (i === anchorIdx || !state.registered[i]) continue;
    const r = i * 9;
    const t = i * 3;
    const cx = -(state.rotation[r] * state.translation[t] + state.rotation[r + 3] * state.translation[t + 1] + state.rotation[r + 6] * state.translation[t + 2]);
    const cy = -(state.rotation[r + 1] * state.translation[t] + state.rotation[r + 4] * state.translation[t + 1] + state.rotation[r + 7] * state.translation[t + 2]);
    const cz = -(state.rotation[r + 2] * state.translation[t] + state.rotation[r + 5] * state.translation[t + 1] + state.rotation[r + 8] * state.translation[t + 2]);
    const dx = cx - acx, dy = cy - acy, dz = cz - acz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > farDistSq) {
      farDistSq = d2;
      farIdx = i;
      const ax = Math.abs(state.translation[t]);
      const ay = Math.abs(state.translation[t + 1]);
      const az = Math.abs(state.translation[t + 2]);
      farAxis = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
    }
  }

  return {
    constantPose,
    fixedTranslation: farIdx >= 0 ? [{ image: farIdx, axis: farAxis }] : [],
  };
}

export function pruneAndComputeReprojStats(
  state: KeystoneSceneState,
  maxReprojPx: number,
  prune: boolean,
): { livePoints: number; medianPx: number; meanPx: number; allFinite: boolean } {
  const errs: number[] = [];
  let allFinite = true;
  const projUV = new Float64Array(2);

  for (let i = 0; i < state.numImages; i++) {
    if (!state.registered[i]) continue;
    for (let k = 0; k < 9; k++) if (!Number.isFinite(state.rotation[i * 9 + k])) allFinite = false;
    for (let k = 0; k < 3; k++) if (!Number.isFinite(state.translation[i * 3 + k])) allFinite = false;
    const camIdx = state.imageCamera[i];
    const [fx, fy, cx, cy] = getCameraFxFyCxCy(state.cameraParams, camIdx, state.cameraModel[camIdx]);
    if (
      !Number.isFinite(fx) || !(fx > 1) ||
      !Number.isFinite(fy) || !(fy > 1) ||
      !Number.isFinite(cx) || !Number.isFinite(cy)
    ) {
      allFinite = false;
    }
  }

  const ptObsCount = new Uint32Array(state.pointCount);
  const ptNonFinite = new Uint8Array(state.pointCount);

  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0 || !state.alive[pt]) continue;
    const img = state.imageOf[kp];
    if (!state.registered[img]) continue;

    const px = state.xyz[pt * 3];
    const py = state.xyz[pt * 3 + 1];
    const pz = state.xyz[pt * 3 + 2];
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
      allFinite = false;
      ptNonFinite[pt] = 1;
      if (prune) state.pointOf[kp] = -1;
      continue;
    }

    const r = img * 9;
    const t = img * 3;
    const xc = state.rotation[r] * px + state.rotation[r + 1] * py + state.rotation[r + 2] * pz + state.translation[t];
    const yc = state.rotation[r + 3] * px + state.rotation[r + 4] * py + state.rotation[r + 5] * pz + state.translation[t + 1];
    const zc = state.rotation[r + 6] * px + state.rotation[r + 7] * py + state.rotation[r + 8] * pz + state.translation[t + 2];
    const camIdx = state.imageCamera[img];
    const ok = projectCamPoint(state.cameraParams, camIdx, state.cameraModel[camIdx], xc, yc, zc, projUV, 0);
    if (!ok) {
      // Detach only this bad observation; keep point alive if >= 2 clean views survive.
      if (prune) state.pointOf[kp] = -1;
      continue;
    }

    const err = Math.hypot(projUV[0] - state.xy[kp * 2], projUV[1] - state.xy[kp * 2 + 1]);
    if (!Number.isFinite(err) || (prune && err > maxReprojPx)) {
      if (prune) state.pointOf[kp] = -1;
      continue;
    }
    ptObsCount[pt] += 1;
    errs.push(err);
  }

  let livePoints = 0;
  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    if (prune && (ptNonFinite[p] || ptObsCount[p] < 2)) {
      state.alive[p] = 0;
      continue;
    }
    if (ptObsCount[p] >= 2) livePoints += 1;
  }

  if (errs.length === 0) {
    return { livePoints, medianPx: Infinity, meanPx: Infinity, allFinite };
  }
  let sum = 0;
  for (let i = 0; i < errs.length; i++) sum += errs[i];
  errs.sort((a, b) => a - b);
  return {
    livePoints,
    medianPx: errs[errs.length >> 1],
    meanPx: sum / errs.length,
    allFinite,
  };
}

function packSerializedOutput(
  state: KeystoneSceneState,
  images: readonly GlobalSfmImageInput[],
): { cameras: SerializedSfmCamera[]; points: PackedSparsePointColumns; registeredCount: number } {
  const cameras: SerializedSfmCamera[] = [];
  const viewUuids: string[] = [];
  const imgToCamOut = new Int32Array(state.numImages).fill(-1);

  for (let i = 0; i < state.numImages; i++) {
    if (!state.registered[i]) continue;
    const outIdx = cameras.length;
    imgToCamOut[i] = outIdx;
    const r = i * 9;
    const t = i * 3;
    const camIdx = state.imageCamera[i];
    const [fx, fy, cx, cy] = getCameraFxFyCxCy(state.cameraParams, camIdx, state.cameraModel[camIdx]);
    const uuid = images[i].uuid;
    viewUuids.push(uuid);
    cameras.push({
      uuid,
      R: [
        [state.rotation[r], state.rotation[r + 1], state.rotation[r + 2]],
        [state.rotation[r + 3], state.rotation[r + 4], state.rotation[r + 5]],
        [state.rotation[r + 6], state.rotation[r + 7], state.rotation[r + 8]],
      ],
      t: [state.translation[t], state.translation[t + 1], state.translation[t + 2]],
      K: { fx, fy, cx, cy },
    });
  }

  // Gather observations per alive point.
  const ptObs: number[][] = Array.from({ length: state.pointCount }, () => []);
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0 || !state.alive[pt]) continue;
    if (imgToCamOut[state.imageOf[kp]] < 0) continue;
    ptObs[pt].push(kp);
  }

  let liveCount = 0;
  let totalObs = 0;
  for (let p = 0; p < state.pointCount; p++) {
    if (state.alive[p] && ptObs[p].length >= 2) {
      liveCount += 1;
      totalObs += ptObs[p].length;
    }
  }

  const pos = new Float64Array(liveCount * 3);
  const col = new Uint8Array(liveCount * 3);
  const colorMask = new Uint8Array(liveCount);
  const vcount = new Uint32Array(liveCount);
  const vcam = new Uint32Array(totalObs);
  const vkp = new Uint32Array(totalObs);
  const vx = new Float32Array(totalObs);
  const vy = new Float32Array(totalObs);

  let pOut = 0;
  let oOut = 0;
  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p] || ptObs[p].length < 2) continue;
    pos[pOut * 3] = state.xyz[p * 3];
    pos[pOut * 3 + 1] = state.xyz[p * 3 + 1];
    pos[pOut * 3 + 2] = state.xyz[p * 3 + 2];
    col[pOut * 3] = state.rgb[p * 3];
    col[pOut * 3 + 1] = state.rgb[p * 3 + 1];
    col[pOut * 3 + 2] = state.rgb[p * 3 + 2];
    colorMask[pOut] = state.hasColor[p];

    const list = ptObs[p];
    vcount[pOut] = list.length;
    for (let k = 0; k < list.length; k++) {
      const kp = list[k];
      const img = state.imageOf[kp];
      vcam[oOut] = imgToCamOut[img];
      vkp[oOut] = kp - state.imageOffset[img];
      vx[oOut] = state.xy[kp * 2];
      vy[oOut] = state.xy[kp * 2 + 1];
      oOut += 1;
    }
    pOut += 1;
  }

  return {
    cameras,
    points: { pos, col, colorMask, viewUuids, vcount, vcam, vkp, vx, vy },
    registeredCount: cameras.length,
  };
}

export function demoteWeakCameras(
  state: KeystoneSceneState,
  anchorIdx: number,
  maxReprojPx: number,
  minObs = 12,
  maxCamMedianPx = maxReprojPx * 0.75,
): number {
  const imgErrs: number[][] = Array.from({ length: state.numImages }, () => []);
  const projUV = new Float64Array(2);

  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0 || !state.alive[pt]) continue;
    const img = state.imageOf[kp];
    if (!state.registered[img]) continue;
    const px = state.xyz[pt * 3];
    const py = state.xyz[pt * 3 + 1];
    const pz = state.xyz[pt * 3 + 2];
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) continue;
    const r = img * 9;
    const t = img * 3;
    const xc = state.rotation[r] * px + state.rotation[r + 1] * py + state.rotation[r + 2] * pz + state.translation[t];
    const yc = state.rotation[r + 3] * px + state.rotation[r + 4] * py + state.rotation[r + 5] * pz + state.translation[t + 1];
    const zc = state.rotation[r + 6] * px + state.rotation[r + 7] * py + state.rotation[r + 8] * pz + state.translation[t + 2];
    const camIdx = state.imageCamera[img];
    if (!projectCamPoint(state.cameraParams, camIdx, state.cameraModel[camIdx], xc, yc, zc, projUV, 0)) continue;
    const err = Math.hypot(projUV[0] - state.xy[kp * 2], projUV[1] - state.xy[kp * 2 + 1]);
    if (Number.isFinite(err) && err <= maxReprojPx * 2.0) {
      imgErrs[img].push(err);
    }
  }

  let demoted = 0;
  for (let i = 0; i < state.numImages; i++) {
    if (!state.registered[i] || i === anchorIdx) continue;
    const errs = imgErrs[i];
    const obsCount = errs.length;
    let medErr = Infinity;
    if (obsCount > 0) {
      errs.sort((a, b) => a - b);
      medErr = errs[obsCount >> 1];
    }
    if (obsCount < minObs || medErr > maxCamMedianPx) {
      state.registered[i] = 0;
      state.component[i] = -1;
      const start = state.imageOffset[i];
      const end = state.imageOffset[i + 1];
      for (let kp = start; kp < end; kp++) {
        state.pointOf[kp] = -1;
      }
      demoted += 1;
    }
  }

  if (demoted > 0) {
    const ptObsCount = new Uint32Array(state.pointCount);
    for (let kp = 0; kp < state.numKeypoints; kp++) {
      const pt = state.pointOf[kp];
      if (pt >= 0 && state.alive[pt] && state.registered[state.imageOf[kp]]) {
        ptObsCount[pt] += 1;
      }
    }
    for (let p = 0; p < state.pointCount; p++) {
      if (state.alive[p] && ptObsCount[p] < 2) {
        state.alive[p] = 0;
      }
    }
  }

  return demoted;
}

function rescueUnregisteredImages(
  state: KeystoneSceneState,
  images: readonly GlobalSfmImageInput[],
  pairs: readonly GlobalSfmPairInput[],
  maxReprojPx: number,
): number {
  const imgOffset = state.imageOffset;
  const adjMatches: Array<Array<[number, number]>> = Array.from({ length: images.length }, () => []);
  for (const p of pairs) {
    const aReg = state.registered[p.idxA] !== 0;
    const bReg = state.registered[p.idxB] !== 0;
    if (aReg === bReg) continue;
    const unreg = aReg ? p.idxB : p.idxA;
    const reg = aReg ? p.idxA : p.idxB;
    const inl = p.inliers;
    const count = Math.min(p.inlierCount, inl.length >>> 1);
    for (let k = 0; k < count; k++) {
      const kpReg = aReg ? inl[k * 2] : inl[k * 2 + 1];
      const kpUnreg = aReg ? inl[k * 2 + 1] : inl[k * 2];
      const pt = state.pointOf[imgOffset[reg] + kpReg];
      if (pt >= 0 && state.alive[pt]) {
        adjMatches[unreg].push([kpUnreg, pt]);
      }
    }
  }

  let rescued = 0;
  for (let i = 0; i < images.length; i++) {
    if (state.registered[i]) continue;
    const matches = adjMatches[i];
    if (matches.length < 12) continue;
    const ptByKp = new Map<number, number>();
    const wList: number[] = [];
    const iList: number[] = [];
    const kList: number[] = [];
    for (const [kp, pt] of matches) {
      if (ptByKp.has(kp)) continue;
      ptByKp.set(kp, pt);
      wList.push(state.xyz[pt * 3], state.xyz[pt * 3 + 1], state.xyz[pt * 3 + 2]);
      iList.push(state.xy[(imgOffset[i] + kp) * 2], state.xy[(imgOffset[i] + kp) * 2 + 1]);
      kList.push(kp);
    }
    const n = kList.length;
    if (n < 12) continue;
    const wArr = Float64Array.from(wList);
    const iArr = Float64Array.from(iList);
    const camIdx = state.imageCamera[i];
    const pnp = solvePnpPose(
      wArr,
      iArr,
      n,
      state.cameraParams,
      camIdx,
      state.cameraModel[camIdx],
      maxReprojPx * 2.5,
      150,
      i + 1,
    );
    if (!pnp || pnp.inlierCount < 12) continue;
    state.rotation.set(pnp.R, i * 9);
    state.translation.set(pnp.t, i * 3);
    const ref = refinePoseCauchy(state, i, wArr, iArr, n, false, false, 40);
    if (ref.ok && ref.meanErrPx <= maxReprojPx * 1.5) {
      state.registered[i] = 1;
      state.component[i] = 0;
      rescued += 1;
      for (let k = 0; k < n; k++) {
        if (pnp.inliers[k]) {
          const kp = kList[k];
          state.pointOf[imgOffset[i] + kp] = ptByKp.get(kp)!;
        }
      }
    }
  }
  return rescued;
}

async function retriangulateAllRegistered(
  device: GPUDevice,
  state: KeystoneSceneState,
  images: readonly GlobalSfmImageInput[],
  pairs: readonly GlobalSfmPairInput[],
  maxReprojPx: number,
  minTriangAngleDeg: number,
): Promise<{ updated: number; added: number }> {
  const regOrigToLocal = new Int32Array(state.numImages).fill(-1);
  const regLocalToOrig: number[] = [];
  for (let i = 0; i < state.numImages; i++) {
    if (state.registered[i]) {
      regOrigToLocal[i] = regLocalToOrig.length;
      regLocalToOrig.push(i);
    }
  }
  const numReg = regLocalToOrig.length;
  if (numReg < 2) return { updated: 0, added: 0 };

  const identityR = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const zeroT = new Float64Array(3);
  const regEdges: VerifiedPairRelPose[] = [];
  for (const p of pairs) {
    if (!state.registered[p.idxA] || !state.registered[p.idxB]) continue;
    const count = Math.min(p.inlierCount, p.inliers.length >>> 1);
    if (count < 2) continue;
    regEdges.push({
      idxA: p.idxA,
      idxB: p.idxB,
      R_ab: identityR,
      t_ab: zeroT,
      inliers: p.inliers.subarray(0, count * 2),
      weight: count,
      cheiralityScore: 1,
    });
  }
  if (regEdges.length === 0) return { updated: 0, added: 0 };

  const curFocals = new Float64Array(state.numImages);
  const fxByImg = new Float64Array(state.numImages);
  const fyByImg = new Float64Array(state.numImages);
  const cxByImg = new Float64Array(state.numImages);
  const cyByImg = new Float64Array(state.numImages);
  for (let i = 0; i < state.numImages; i++) {
    const camIdx = state.imageCamera[i];
    const [fx, fy, cx, cy] = getCameraFxFyCxCy(state.cameraParams, camIdx, state.cameraModel[camIdx]);
    curFocals[i] = fx;
    fxByImg[i] = fx;
    fyByImg[i] = fy;
    cxByImg[i] = cx;
    cyByImg[i] = cy;
  }

  const undOut = new Float64Array(2);
  const undistortFn = (imgIdx: number, u: number, v: number): readonly [number, number] => {
    const camIdx = state.imageCamera[imgIdx];
    const xd = (u - cxByImg[imgIdx]) / fxByImg[imgIdx];
    const yd = (v - cyByImg[imgIdx]) / fyByImg[imgIdx];
    undistortNormalized(state.cameraParams, camIdx, state.cameraModel[camIdx], xd, yd, undOut, 0);
    return [undOut[0], undOut[1]];
  };

  const allTracks = buildTracks(images, regEdges, curFocals, state.registered, 80_000, undistortFn);
  if (allTracks.numTracks === 0) return { updated: 0, added: 0 };

  const localObsImg = new Uint32Array(allTracks.numObs);
  for (let k = 0; k < allTracks.numObs; k++) {
    localObsImg[k] = regOrigToLocal[allTracks.obsImg[k]];
  }
  const localTracks: PackedTracksCSR = { ...allTracks, obsImg: localObsImg };

  const updR = new Float64Array(numReg * 9);
  const updC = new Float64Array(numReg * 3);
  const updIntr = new Float32Array(numReg * 4);
  for (let l = 0; l < numReg; l++) {
    const o = regLocalToOrig[l];
    const r = o * 9;
    const t = o * 3;
    updR.set(state.rotation.subarray(r, r + 9), l * 9);
    updC[l * 3] = -(state.rotation[r] * state.translation[t] + state.rotation[r + 3] * state.translation[t + 1] + state.rotation[r + 6] * state.translation[t + 2]);
    updC[l * 3 + 1] = -(state.rotation[r + 1] * state.translation[t] + state.rotation[r + 4] * state.translation[t + 1] + state.rotation[r + 7] * state.translation[t + 2]);
    updC[l * 3 + 2] = -(state.rotation[r + 2] * state.translation[t] + state.rotation[r + 5] * state.translation[t + 1] + state.rotation[r + 8] * state.translation[t + 2]);
    updIntr[l * 4] = fxByImg[o];
    updIntr[l * 4 + 1] = fyByImg[o];
    updIntr[l * 4 + 2] = cxByImg[o];
    updIntr[l * 4 + 3] = cyByImg[o];
  }

  const reTri = await triangulateTracksGpu(
    device,
    numReg,
    updR,
    updC,
    updIntr,
    localTracks,
    maxReprojPx,
    minTriangAngleDeg,
  );
  if (!reTri) return { updated: 0, added: 0 };

  const projUV = new Float64Array(2);
  const newXyz: number[] = [];
  const newRgb: number[] = [];
  const newHasColor: number[] = [];
  let updated = 0;
  let added = 0;

  for (let t = 0; t < allTracks.numTracks; t++) {
    if (!(reTri[t * 4 + 3] >= 0)) continue;
    const px = reTri[t * 4];
    const py = reTri[t * 4 + 1];
    const pz = reTri[t * 4 + 2];
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) continue;

    const s = allTracks.trackPtr[t];
    const e = allTracks.trackPtr[t + 1];
    const inlierObs: number[] = [];
    let existingPt = -1;
    let rSum = 0, gSum = 0, bSum = 0, cCount = 0;

    for (let k = s; k < e; k++) {
      const img = allTracks.obsImg[k];
      const kp = allTracks.obsKp[k];
      const gKp = state.imageOffset[img] + kp;
      const r = img * 9;
      const tr = img * 3;
      const xc = state.rotation[r] * px + state.rotation[r + 1] * py + state.rotation[r + 2] * pz + state.translation[tr];
      const yc = state.rotation[r + 3] * px + state.rotation[r + 4] * py + state.rotation[r + 5] * pz + state.translation[tr + 1];
      const zc = state.rotation[r + 6] * px + state.rotation[r + 7] * py + state.rotation[r + 8] * pz + state.translation[tr + 2];
      const camIdx = state.imageCamera[img];
      if (!projectCamPoint(state.cameraParams, camIdx, state.cameraModel[camIdx], xc, yc, zc, projUV, 0)) continue;
      const err = Math.hypot(projUV[0] - state.xy[gKp * 2], projUV[1] - state.xy[gKp * 2 + 1]);
      if (!Number.isFinite(err) || err > maxReprojPx) continue;
      inlierObs.push(k);
      const curPt = state.pointOf[gKp];
      if (existingPt < 0 && curPt >= 0 && state.alive[curPt]) {
        existingPt = curPt;
      }
      const rgb = images[img].rgb;
      if (rgb && kp * 3 + 2 < rgb.length) {
        rSum += rgb[kp * 3];
        gSum += rgb[kp * 3 + 1];
        bSum += rgb[kp * 3 + 2];
        cCount += 1;
      }
    }
    if (inlierObs.length < 2) continue;

    if (existingPt >= 0) {
      state.xyz[existingPt * 3] = px;
      state.xyz[existingPt * 3 + 1] = py;
      state.xyz[existingPt * 3 + 2] = pz;
      for (let m = 0; m < inlierObs.length; m++) {
        const k = inlierObs[m];
        const gKp = state.imageOffset[allTracks.obsImg[k]] + allTracks.obsKp[k];
        if (state.pointOf[gKp] < 0) {
          state.pointOf[gKp] = existingPt;
        }
      }
      updated += 1;
    } else {
      const newPtIdx = state.pointCount + added;
      newXyz.push(px, py, pz);
      if (cCount > 0) {
        newRgb.push(Math.round(rSum / cCount), Math.round(gSum / cCount), Math.round(bSum / cCount));
        newHasColor.push(1);
      } else {
        newRgb.push(180, 180, 180);
        newHasColor.push(0);
      }
      for (let m = 0; m < inlierObs.length; m++) {
        const k = inlierObs[m];
        const gKp = state.imageOffset[allTracks.obsImg[k]] + allTracks.obsKp[k];
        if (state.pointOf[gKp] < 0) {
          state.pointOf[gKp] = newPtIdx;
        }
      }
      added += 1;
    }
  }

  if (added > 0) {
    const oldCount = state.pointCount;
    const totalCount = oldCount + added;
    const mergedXyz = new Float64Array(totalCount * 3);
    mergedXyz.set(state.xyz, 0);
    mergedXyz.set(newXyz, oldCount * 3);
    const mergedRgb = new Uint8Array(totalCount * 3);
    mergedRgb.set(state.rgb, 0);
    mergedRgb.set(newRgb, oldCount * 3);
    const mergedHasColor = new Uint8Array(totalCount);
    mergedHasColor.set(state.hasColor, 0);
    mergedHasColor.set(newHasColor, oldCount);
    const mergedAlive = new Uint8Array(totalCount);
    mergedAlive.set(state.alive, 0);
    mergedAlive.fill(1, oldCount);
    state.xyz = mergedXyz;
    state.rgb = mergedRgb;
    state.hasColor = mergedHasColor;
    state.alive = mergedAlive;
    state.pointCount = totalCount;
  }

  return { updated, added };
}

// Match schurBa.ts DENSE_SCHUR_MAX_SIZE = 900 (145 * 6 + 12 = 882 <= 900) so
// exact FP64 Cholesky solves shared-camera arrowhead coupling to machine precision.
const EXACT_CHOLESKY_MAX_REGISTERED = 145;

async function runBaPass(
  device: GPUDevice,
  state: KeystoneSceneState,
  gauge: GaugeConstraint,
  options: BundleAdjustOptions,
) {
  let regCount = 0;
  for (let i = 0; i < state.numImages; i++) {
    if (state.registered[i]) regCount += 1;
  }
  if (regCount <= EXACT_CHOLESKY_MAX_REGISTERED) {
    return bundleAdjust(state, gauge, options);
  }
  const gpuStats = await bundleAdjustGpu(device, state, gauge, options);
  return gpuStats ?? bundleAdjust(state, gauge, options);
}

/**
 * Execute the full FastMap WebGPU Global SfM pipeline:
 *   G0 (Focal Search + Essential Decomposition + 5-Point Repair + Loop Pruning + MST Init)
 *   -> G1 (GPU SO(3) Rotation Averaging)
 *   -> G2 (GPU Normalized Coplanarity / Epipolar Alignment)
 *   -> G3 (GPU Multi-View DLT Triangulation)
 *   -> Optional CPU PnP rescue for unregistered images
 *   -> G4 (2-Stage Exact FP64 Cholesky / GPU Schur-PCG BA: poses+focal -> prune/demote/retriangulate/rescue -> poses+focal+distortion)
 */
export async function runGlobalSfm(
  device: GPUDevice | null,
  images: readonly GlobalSfmImageInput[],
  pairs: readonly GlobalSfmPairInput[],
  options?: GlobalSfmOptions,
): Promise<GlobalSfmResult> {
  const stageMs: Record<string, number> = {};
  const opts = {
    rotAvgIters: options?.rotAvgIters ?? DEFAULT_GLOBAL_SFM_OPTIONS.rotAvgIters,
    epipolarIters: options?.epipolarIters ?? DEFAULT_GLOBAL_SFM_OPTIONS.epipolarIters,
    minTriangAngleDeg: options?.minTriangAngleDeg ?? DEFAULT_GLOBAL_SFM_OPTIONS.minTriangAngleDeg,
    maxReprojPx: options?.maxReprojPx ?? DEFAULT_GLOBAL_SFM_OPTIONS.maxReprojPx,
    focalSearch: options?.focalSearch ?? DEFAULT_GLOBAL_SFM_OPTIONS.focalSearch,
    lensModel: options?.lensModel ?? 'radial',
    cameraGrouping: options?.cameraGrouping ?? 'auto',
  };
  const modelKind = resolveKeystoneModelKind(opts.lensModel);
  const log = options?.onLog ?? (() => {});
  const progress = options?.onProgress ?? (() => {});

  if (!device) {
    return rejectResult('WebGPU device unavailable', { stageMs });
  }
  if (images.length < 3 || pairs.length < 2) {
    return rejectResult('Too few images or verified pairs for Global SfM', { stageMs });
  }

  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // --- G0: Focal Search, Essential Decomposition, Loop Pruning, MST Init ---
  progress(0, 6, 'FastMap G0: Relative pose graph & MST init');
  const tG0 = now();
  const focalScale = opts.focalSearch ? searchGlobalFocalScale(images, pairs) : 1.0;
  const focals = new Float64Array(images.length);
  for (let i = 0; i < images.length; i++) {
    focals[i] = clampFocalPx(images[i].focalPriorPx * focalScale, images[i].width, images[i].height);
  }
  const { edges, componentImages } = buildVerifiedPoseGraph(images, pairs, focals);
  const largestComponent = componentImages.length;
  if (largestComponent < 3 || edges.length < 2) {
    stageMs.g0 = now() - tG0;
    return rejectResult(`Insufficient connected component (${largestComponent} images)`, {
      largestComponent,
      focalScale,
      stageMs,
    });
  }

  const mst = buildMstInit(images.length, edges);
  stageMs.g0 = now() - tG0;
  log(
    `[FastMap] G0 done in ${stageMs.g0.toFixed(1)} ms — focalScale=${focalScale.toFixed(3)}, comp=${largestComponent}/${images.length}, edges=${edges.length}`,
  );

  // Remap largest connected component densely to [0..M-1], placing anchor at index 0.
  const M = mst.componentImages.length;
  const origToLocal = new Int32Array(images.length).fill(-1);
  const localToOrig = new Int32Array(M);
  let cursor = 1;
  origToLocal[mst.anchorIdx] = 0;
  localToOrig[0] = mst.anchorIdx;
  for (const origIdx of mst.componentImages) {
    if (origIdx === mst.anchorIdx) continue;
    origToLocal[origIdx] = cursor;
    localToOrig[cursor] = origIdx;
    cursor += 1;
  }

  const localR = new Float64Array(M * 9);
  const localC = new Float64Array(M * 3);
  const camIntr = new Float32Array(M * 4);
  for (let l = 0; l < M; l++) {
    const o = localToOrig[l];
    localR.set(mst.rotations.subarray(o * 9, o * 9 + 9), l * 9);
    localC.set(mst.centers.subarray(o * 3, o * 3 + 3), l * 3);
    camIntr[l * 4] = focals[o];
    camIntr[l * 4 + 1] = focals[o];
    camIntr[l * 4 + 2] = images[o].cx;
    camIntr[l * 4 + 3] = images[o].cy;
  }

  const localEdges: VerifiedPairRelPose[] = [];
  for (const e of edges) {
    const lA = origToLocal[e.idxA];
    const lB = origToLocal[e.idxB];
    if (lA < 0 || lB < 0) continue;
    localEdges.push({ ...e, idxA: lA, idxB: lB });
  }

  // --- G1: GPU SO(3) Rotation Averaging ---
  progress(1, 6, 'FastMap G1: GPU global rotation averaging');
  const tG1 = now();
  const rotRes = await solveGlobalRotationsGpu(device, M, localR, localEdges, 0, opts.rotAvgIters);
  stageMs.g1 = now() - tG1;
  if (!rotRes) {
    return rejectResult('GPU rotation averaging failed', { largestComponent, focalScale, stageMs });
  }

  // --- G2: GPU Epipolar Translation & Joint Rotation Alignment ---
  progress(2, 6, 'FastMap G2: GPU epipolar alignment');
  const tG2 = now();
  const MAX_CORR_PER_EDGE = 96;
  let totalCorr = 0;
  let meanEdgeW = 0;
  for (const e of localEdges) {
    totalCorr += Math.min(MAX_CORR_PER_EDGE, e.inliers.length >>> 1);
    meanEdgeW += e.weight;
  }
  meanEdgeW = localEdges.length > 0 ? meanEdgeW / localEdges.length : 1;
  const invMeanEdgeW = meanEdgeW > 1e-12 ? 1.0 / meanEdgeW : 1.0;

  const corrMeta = new Uint32Array(Math.max(4, totalCorr * 4));
  const corrRays = new Float32Array(Math.max(4, totalCorr * 4));
  const f32View = new Float32Array(corrMeta.buffer);
  let cOff = 0;
  for (const e of localEdges) {
    const pairCount = e.inliers.length >>> 1;
    const sample = Math.min(MAX_CORR_PER_EDGE, pairCount);
    if (sample === 0) continue;
    const wCorr = (e.weight * invMeanEdgeW) / sample;
    const oA = localToOrig[e.idxA];
    const oB = localToOrig[e.idxB];
    const imgA = images[oA];
    const imgB = images[oB];
    const invFA = 1.0 / focals[oA];
    const invFB = 1.0 / focals[oB];
    for (let s = 0; s < sample; s++) {
      const k = Math.floor((s * pairCount) / sample);
      const ia = e.inliers[k * 2];
      const ib = e.inliers[k * 2 + 1];
      corrMeta[cOff * 4] = e.idxA;
      corrMeta[cOff * 4 + 1] = e.idxB;
      f32View[cOff * 4 + 2] = wCorr;
      corrMeta[cOff * 4 + 3] = 0;
      corrRays[cOff * 4] = (imgA.xy[ia * 2] - imgA.cx) * invFA;
      corrRays[cOff * 4 + 1] = (imgA.xy[ia * 2 + 1] - imgA.cy) * invFA;
      corrRays[cOff * 4 + 2] = (imgB.xy[ib * 2] - imgB.cx) * invFB;
      corrRays[cOff * 4 + 3] = (imgB.xy[ib * 2 + 1] - imgB.cy) * invFB;
      cOff += 1;
    }
  }

  const epiRes = await solveEpipolarAlignmentGpu(
    device,
    M,
    rotRes.rotations,
    localC,
    localEdges,
    corrMeta,
    corrRays,
    0,
    opts.epipolarIters,
  );
  stageMs.g2 = now() - tG2;
  if (!epiRes) {
    return rejectResult('GPU epipolar alignment failed', { largestComponent, focalScale, stageMs });
  }

  // --- G3: Tracks + GPU Parallel Multi-View DLT Triangulation ---
  progress(3, 6, 'FastMap G3: GPU multi-view triangulation');
  const tG3 = now();
  const tracks = buildTracks(images, edges, focals, mst.registered);
  if (tracks.numTracks === 0) {
    stageMs.g3 = now() - tG3;
    return rejectResult('No valid feature tracks formed', { largestComponent, focalScale, stageMs });
  }

  const localObsImg = new Uint32Array(tracks.numObs);
  for (let k = 0; k < tracks.numObs; k++) {
    localObsImg[k] = origToLocal[tracks.obsImg[k]];
  }
  const localTracks: PackedTracksCSR = { ...tracks, obsImg: localObsImg };
  // Loose initial triangulation threshold (2x maxReprojPx) before BA polish.
  const triPts = await triangulateTracksGpu(
    device,
    M,
    epiRes.rotations,
    epiRes.centers,
    camIntr,
    localTracks,
    opts.maxReprojPx * 2.0,
    opts.minTriangAngleDeg,
  );
  stageMs.g3 = now() - tG3;
  if (!triPts) {
    return rejectResult('GPU triangulation failed', { largestComponent, focalScale, stageMs });
  }

  // Scatter dense poses back to global image indexing.
  const globalR = new Float64Array(mst.rotations);
  const globalC = new Float64Array(mst.centers);
  for (let l = 0; l < M; l++) {
    const o = localToOrig[l];
    globalR.set(epiRes.rotations.subarray(l * 9, l * 9 + 9), o * 9);
    globalC.set(epiRes.centers.subarray(l * 3, l * 3 + 3), o * 3);
  }

  const { state, camMeta } = buildKeystoneState(
    images,
    focals,
    globalR,
    globalC,
    mst.registered,
    tracks,
    triPts,
    opts.maxReprojPx,
    opts.minTriangAngleDeg,
    modelKind,
    opts.cameraGrouping,
  );

  // Audit initial G0/G2 poses and demote weak/outlier cameras so RANSAC P3P PnP re-localizes them.
  const initialDemoted = demoteWeakCameras(state, mst.anchorIdx, opts.maxReprojPx, 12, opts.maxReprojPx * 1.5);
  if (initialDemoted > 0) {
    log(`[FastMap] Demoted ${initialDemoted} weak initial cameras for PnP re-localization`);
  }

  // --- Initial CPU PnP rescue for unregistered or demoted images ---
  const tRescue = now();
  let rescued = 0;
  if (M < images.length || initialDemoted > 0) {
    rescued += rescueUnregisteredImages(state, images, pairs, opts.maxReprojPx);
  }
  stageMs.rescue = now() - tRescue;
  if (rescued > 0) log(`[FastMap] PnP rescued ${rescued} additional images`);

  // --- G4: 2-Stage Exact FP64 Cholesky / GPU Schur-PCG BA ---
  progress(4, 6, 'FastMap G4: Bundle Adjustment polish');
  const tG4 = now();
  const gauge1 = buildGauge(state, mst.anchorIdx);
  const ba1 = await runBaPass(device, state, gauge1, {
    refineFocalLength: true,
    refinePrincipalPoint: false,
    refineExtraParams: false,
    maxIterations: 25,
    functionTolerance: 1e-5,
    gradientTolerance: 1e-4,
  });
  if (!ba1) {
    stageMs.g4 = now() - tG4;
    return rejectResult('Bundle Adjustment polish failed', { largestComponent, focalScale, stageMs });
  }

  // Observation-level prune and demote any camera that still converged poorly before re-triangulation.
  pruneAndComputeReprojStats(state, opts.maxReprojPx, true);
  const postBa1Demoted = demoteWeakCameras(state, mst.anchorIdx, opts.maxReprojPx, 12, opts.maxReprojPx * 0.75);
  if (postBa1Demoted > 0) {
    log(`[FastMap] Demoted ${postBa1Demoted} post-BA1 outlier cameras for PnP re-localization`);
  }

  let totalAdded = 0;
  let rescuedInPostLoop = 0;
  for (let pass = 0; pass < 3; pass++) {
    const rt = await retriangulateAllRegistered(
      device,
      state,
      images,
      pairs,
      opts.maxReprojPx,
      opts.minTriangAngleDeg,
    );
    totalAdded += rt.added;
    const passRescued = rescueUnregisteredImages(state, images, pairs, opts.maxReprojPx);
    if (passRescued > 0) {
      rescued += passRescued;
      rescuedInPostLoop += passRescued;
      log(`[FastMap] Post-BA pass ${pass + 1} PnP rescued ${passRescued} images`);
    } else {
      rescuedInPostLoop = 0;
      break;
    }
  }
  if (rescuedInPostLoop > 0) {
    const rt = await retriangulateAllRegistered(
      device,
      state,
      images,
      pairs,
      opts.maxReprojPx,
      opts.minTriangAngleDeg,
    );
    totalAdded += rt.added;
  }

  const refineExtraParams = modelKind !== KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE;
  const gauge2 = buildGauge(state, mst.anchorIdx);
  const ba2 = await runBaPass(device, state, gauge2, {
    refineFocalLength: true,
    refinePrincipalPoint: false,
    refineExtraParams,
    maxIterations: 30,
    functionTolerance: 1e-6,
    gradientTolerance: 1e-5,
  });
  if (!ba2 && refineExtraParams) {
    // Fallback without distortion refinement if extra-param step hits numerical limits.
    await runBaPass(device, state, gauge2, {
      refineFocalLength: true,
      refinePrincipalPoint: false,
      refineExtraParams: false,
      maxIterations: 15,
      functionTolerance: 1e-5,
      gradientTolerance: 1e-4,
    });
  }

  let finalMetrics = pruneAndComputeReprojStats(state, opts.maxReprojPx, true);
  const finalDemoted = demoteWeakCameras(state, mst.anchorIdx, opts.maxReprojPx, 8, opts.maxReprojPx);
  if (finalDemoted > 0) {
    log(`[FastMap] Dropped ${finalDemoted} under-constrained/outlier cameras after final BA`);
    finalMetrics = pruneAndComputeReprojStats(state, opts.maxReprojPx, true);
  }
  stageMs.g4 = now() - tG4;

  // --- Quality Gate & Pack ---
  progress(5, 6, 'FastMap: Quality gate & packing');
  const packed = packSerializedOutput(state, images);
  const selfCalDistortion = extractSelfCalDistortion(state, camMeta);
  const stats: GlobalSfmStats = {
    registered: packed.registeredCount,
    largestComponent,
    points3D: packed.points.vcount.length,
    medianReprojPx: finalMetrics.medianPx,
    meanReprojPx: finalMetrics.meanPx,
    focalScale,
    stageMs,
  };

  const gate = evaluateGlobalSfmQualityGate({
    registered: stats.registered,
    largestComponent: stats.largestComponent,
    totalImages: images.length,
    points3D: stats.points3D,
    medianReprojPx: stats.medianReprojPx,
    meanReprojPx: stats.meanReprojPx,
    allFinite: finalMetrics.allFinite,
  });

  if (!gate.accepted) {
    log(`[FastMap] Rejected: ${gate.reason}`, 'warn');
    return {
      accepted: false,
      rejectReason: gate.reason,
      result: emptyResult(gate.reason ?? 'Quality gate failed'),
      stats,
    };
  }

  log(
    `[FastMap] Accepted: ${stats.registered}/${images.length} cams (${state.numCameras} shared), ${stats.points3D} pts (+${totalAdded} retri), median=${stats.medianReprojPx.toFixed(2)}px, mean=${stats.meanReprojPx.toFixed(2)}px`,
  );

  return {
    accepted: true,
    result: {
      status: 'done',
      cameras: packed.cameras,
      points: packed.points,
      summary: {
        solver: 'fastmap-gpu',
        finalReprojMean: stats.meanReprojPx,
        finalReprojMedian: stats.medianReprojPx,
        registered: stats.registered,
        largestComponent: stats.largestComponent,
        uniqueCameras: state.numCameras,
        points3D: stats.points3D,
        focalScale,
        rescued,
        retriAdded: totalAdded,
        ...(selfCalDistortion.length > 0 ? { selfCalDistortion } : {}),
        stageMs,
      },
      secondaryModels: [],
    },
    stats,
  };
}
