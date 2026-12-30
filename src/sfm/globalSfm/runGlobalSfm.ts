import {
  getCameraFxFyCxCy,
  hasBogusCameraParams,
  keystoneModelToColmap,
  projectCamPoint,
  undistortNormalized,
} from '../keystone/cameraModels';
import { bundleAdjustGpu } from '../keystone/gpuSchurBa';
import { tryProgressiveCameraPromotion } from '../keystone/progressiveCamera';
import { refinePoseCauchy, solvePnpPose, tryInitReconstructionWasm } from '../keystone/pnp';
import {
  bundleAdjust,
  estimateSchurOuterBlocks,
  type BundleAdjustOptions,
} from '../keystone/schurBa';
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
  SerializedSecondaryModel,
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
  extractConnectedComponents,
  mul3x3,
  rotationAngleDiffRad,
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
  readonly totalRegisteredWithSecondary?: number;
  readonly points3D: number;
  readonly medianReprojPx: number;
  readonly meanReprojPx: number;
  readonly allFinite: boolean;
  readonly covisComponents?: number;
  readonly medianEdgeRotErrDeg?: number;
  readonly edgeAgreementFrac?: number;
  readonly checkedEdges?: number;
  readonly reprojScaleFactor?: number;
  readonly multiViewScaleComponents?: number;
  readonly hasBogusIntrinsics?: boolean;
  readonly wideBaselineChecked?: number;
  readonly baselineAgreementFrac?: number;
}

export function computeDetectScaleFactor(images: readonly GlobalSfmImageInput[]): number {
  const scales: number[] = [];
  for (let i = 0; i < images.length; i++) {
    const s = images[i].detectScale;
    if (typeof s === 'number' && Number.isFinite(s) && s > 0) {
      scales.push(Math.min(1.0, s));
    }
  }
  if (scales.length === 0) return 1.0;
  scales.sort((a, b) => a - b);
  const med = scales[scales.length >> 1];
  return med < 0.99 ? Math.min(4.0, 1.0 / med) : 1.0;
}

export function evaluateGlobalSfmQualityGate(
  stats: QualityGateInput,
): { accepted: boolean; reason?: string } {
  if (!stats.allFinite) {
    return { accepted: false, reason: 'Non-finite camera pose or 3D point' };
  }
  if (stats.covisComponents !== undefined && stats.covisComponents > 1) {
    return {
      accepted: false,
      reason: `3D covisibility graph is disconnected into ${stats.covisComponents} components`,
    };
  }
  if (stats.multiViewScaleComponents !== undefined && stats.multiViewScaleComponents > 1) {
    return {
      accepted: false,
      reason: `3+-view scale covisibility graph is disconnected into ${stats.multiViewScaleComponents} multi-camera components`,
    };
  }
  if (stats.hasBogusIntrinsics === true) {
    return {
      accepted: false,
      reason: 'Bogus camera intrinsics or excessive radial distortion',
    };
  }
  if (
    (stats.wideBaselineChecked ?? 0) >= 10 &&
    stats.baselineAgreementFrac !== undefined &&
    !(stats.baselineAgreementFrac >= 0.55)
  ) {
    return {
      accepted: false,
      reason: `Pose-graph baseline direction agreement too low (${(stats.baselineAgreementFrac * 100).toFixed(1)}% < 55%)`,
    };
  }
  if ((stats.checkedEdges ?? 0) >= 3) {
    if (stats.medianEdgeRotErrDeg !== undefined && !(stats.medianEdgeRotErrDeg <= 6.0)) {
      return {
        accepted: false,
        reason: `Pose-graph rotation residual too high (median=${stats.medianEdgeRotErrDeg.toFixed(2)}°)`,
      };
    }
    if (stats.edgeAgreementFrac !== undefined && !(stats.edgeAgreementFrac >= 0.70)) {
      return {
        accepted: false,
        reason: `Pose-graph edge agreement too low (${(stats.edgeAgreementFrac * 100).toFixed(1)}% < 70%)`,
      };
    }
  }
  if (stats.totalImages !== undefined && stats.totalImages >= 6) {
    const minPrimaryReg = Math.floor(0.50 * stats.totalImages);
    if (stats.registered < minPrimaryReg) {
      return {
        accepted: false,
        reason: `Primary model registered ${stats.registered}/${stats.totalImages} below 50% gate (${minPrimaryReg})`,
      };
    }
    const minTotalReg = Math.floor(0.70 * stats.totalImages);
    const totalReg = stats.totalRegisteredWithSecondary ?? stats.registered;
    if (totalReg < minTotalReg) {
      return {
        accepted: false,
        reason: `Registered ${totalReg}/${stats.totalImages} below 70% total-image gate (${minTotalReg})`,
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
  const reprojScale = stats.reprojScaleFactor && stats.reprojScaleFactor > 1 ? stats.reprojScaleFactor : 1.0;
  if (!(stats.medianReprojPx <= 2.0 * reprojScale) || !(stats.meanReprojPx <= 3.5 * reprojScale)) {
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
  readonly groupKey?: string;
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
    groupKey: string;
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
        ? (img.cameraGroupKey ?? `dim:${img.width}x${img.height}`)
        : (img.cameraGroupKey
          ?? (img.sensorId !== null && img.sensorId !== undefined
            ? `sensor:${String(img.sensorId)}`
            : `dim:${img.width}x${img.height}`));
    let camIdx = keyToCam.get(key);
    if (camIdx === undefined) {
      camIdx = accum.length;
      keyToCam.set(key, camIdx);
      accum.push({
        groupKey: key,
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
      groupKey: g.groupKey,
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
  readonly cameraGroupKey?: string;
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
  // Detect sensorIds shared by multiple distinct camera groups (e.g. landscape/portrait)
  // so downstream lookup never collides on sensorId alone.
  const sensorGroupCount = new Map<string | number, number>();
  for (const meta of camMeta) {
    if (meta.sensorId !== null && meta.sensorId !== undefined) {
      sensorGroupCount.set(meta.sensorId, (sensorGroupCount.get(meta.sensorId) ?? 0) + 1);
    }
  }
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
    const sharedSensorCollides =
      meta &&
      meta.sensorId !== null &&
      meta.sensorId !== undefined &&
      (sensorGroupCount.get(meta.sensorId) ?? 0) > 1;
    if (meta && meta.sensorId !== null && meta.sensorId !== undefined && !sharedSensorCollides) {
      rows.push({
        sensorId: meta.sensorId,
        ...(meta.groupKey ? { cameraGroupKey: meta.groupKey } : {}),
        full: true,
        ...coeffs,
      });
    } else if (meta) {
      for (const imgIdx of meta.imageIndices) {
        if (!state.registered[imgIdx]) continue;
        rows.push({
          sensorId: meta.sensorId ?? null,
          ...(meta.groupKey ? { cameraGroupKey: meta.groupKey } : {}),
          imageUuid: state.imageUuids[imgIdx],
          full: true,
          ...coeffs,
        });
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

export function buildGauge(state: KeystoneSceneState, anchorIdx: number): GaugeConstraint {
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
      // Similarity scale mode satisfies d(t_far)/ds = -R_far * (C_far - C_anchor).
      const bx = state.rotation[r] * dx + state.rotation[r + 1] * dy + state.rotation[r + 2] * dz;
      const by = state.rotation[r + 3] * dx + state.rotation[r + 4] * dy + state.rotation[r + 5] * dz;
      const bz = state.rotation[r + 6] * dx + state.rotation[r + 7] * dy + state.rotation[r + 8] * dz;
      const ax = Math.abs(bx);
      const ay = Math.abs(by);
      const az = Math.abs(bz);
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
    if (pt < 0) continue;
    if (!state.alive[pt]) {
      if (prune) state.pointOf[kp] = -1;
      continue;
    }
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
  let killedAny = false;
  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    if (prune && (ptNonFinite[p] || ptObsCount[p] < 2)) {
      state.alive[p] = 0;
      killedAny = true;
      continue;
    }
    if (ptObsCount[p] >= 2) livePoints += 1;
  }
  if (killedAny) {
    for (let kp = 0; kp < state.numKeypoints; kp++) {
      const pt = state.pointOf[kp];
      if (pt >= 0 && !state.alive[pt]) {
        state.pointOf[kp] = -1;
      }
    }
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
    const w = state.cameraWidth[camIdx];
    const h = state.cameraHeight[camIdx];
    const uuid = images[i].uuid;
    viewUuids.push(uuid);
    cameras.push({
      uuid,
      ...(w > 0 && h > 0 ? { width: w, height: h } : {}),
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
  const undOut = new Float64Array(2);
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
      const camIdx = state.imageCamera[img];
      const kind = state.cameraModel[camIdx];
      const [fx, fy, cx, cy] = getCameraFxFyCxCy(state.cameraParams, camIdx, kind);
      const rawU = state.xy[kp * 2];
      const rawV = state.xy[kp * 2 + 1];
      vcam[oOut] = imgToCamOut[img];
      vkp[oOut] = kp - state.imageOffset[img];
      // Emit undistorted pinhole pixels to match websfm-core/extendModel.js contract.
      const xd = fx > 1e-9 ? (rawU - cx) / fx : 0;
      const yd = fy > 1e-9 ? (rawV - cy) / fy : 0;
      if (undistortNormalized(state.cameraParams, camIdx, kind, xd, yd, undOut, 0)) {
        vx[oOut] = fx * undOut[0] + cx;
        vy[oOut] = fy * undOut[1] + cy;
      } else {
        vx[oOut] = rawU;
        vy[oOut] = rawV;
      }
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

export interface DemoteWeakCameraAuditOptions {
  readonly edges?: readonly VerifiedPairRelPose[];
  readonly maxCamEdgeRotDeg?: number;
  readonly checkSpatialOutliers?: boolean;
}

function computeRobustCenterStats(
  state: KeystoneSceneState,
): {
  numRegistered: number;
  centers: Float64Array;
  medCenter: [number, number, number];
  nnDist: Float64Array;
  distCenter: Float64Array;
  medNN: number;
  p90Radius: number;
} | null {
  const regList: number[] = [];
  for (let i = 0; i < state.numImages; i++) {
    if (state.registered[i]) regList.push(i);
  }
  const numRegistered = regList.length;
  if (numRegistered < 8) return null;

  const centers = new Float64Array(state.numImages * 3);
  const xs: number[] = new Array(numRegistered);
  const ys: number[] = new Array(numRegistered);
  const zs: number[] = new Array(numRegistered);
  for (let idx = 0; idx < numRegistered; idx++) {
    const i = regList[idx];
    const r = i * 9;
    const t = i * 3;
    const cx = -(state.rotation[r] * state.translation[t] + state.rotation[r + 3] * state.translation[t + 1] + state.rotation[r + 6] * state.translation[t + 2]);
    const cy = -(state.rotation[r + 1] * state.translation[t] + state.rotation[r + 4] * state.translation[t + 1] + state.rotation[r + 7] * state.translation[t + 2]);
    const cz = -(state.rotation[r + 2] * state.translation[t] + state.rotation[r + 5] * state.translation[t + 1] + state.rotation[r + 8] * state.translation[t + 2]);
    centers[i * 3] = cx;
    centers[i * 3 + 1] = cy;
    centers[i * 3 + 2] = cz;
    xs[idx] = cx;
    ys[idx] = cy;
    zs[idx] = cz;
  }
  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  zs.sort((a, b) => a - b);
  const mid = numRegistered >> 1;
  const medCenter: [number, number, number] = [xs[mid], ys[mid], zs[mid]];

  const distCenter = new Float64Array(state.numImages);
  const distSorted: number[] = new Array(numRegistered);
  const nnDist = new Float64Array(state.numImages);
  const nnSorted: number[] = new Array(numRegistered);
  const step = numRegistered > 1024 ? Math.ceil(numRegistered / 512) : 1;

  for (let a = 0; a < numRegistered; a++) {
    const i = regList[a];
    const ix = centers[i * 3];
    const iy = centers[i * 3 + 1];
    const iz = centers[i * 3 + 2];
    const dc = Math.hypot(ix - medCenter[0], iy - medCenter[1], iz - medCenter[2]);
    distCenter[i] = dc;
    distSorted[a] = dc;
    let bestSq = Infinity;
    for (let b = 0; b < numRegistered; b += step) {
      const j = regList[b];
      if (j === i) continue;
      const dx = ix - centers[j * 3];
      const dy = iy - centers[j * 3 + 1];
      const dz = iz - centers[j * 3 + 2];
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestSq) bestSq = dSq;
    }
    const nn = Math.sqrt(bestSq);
    nnDist[i] = nn;
    nnSorted[a] = nn;
  }
  distSorted.sort((a, b) => a - b);
  nnSorted.sort((a, b) => a - b);
  const p90Idx = Math.min(numRegistered - 1, Math.floor(numRegistered * 0.9));
  return {
    numRegistered,
    centers,
    medCenter,
    nnDist,
    distCenter,
    medNN: nnSorted[mid],
    p90Radius: distSorted[p90Idx],
  };
}

export function demoteWeakCameras(
  state: KeystoneSceneState,
  anchorIdx: number,
  maxReprojPx: number,
  minObs = 12,
  maxCamMedianPx = maxReprojPx * 0.75,
  audit?: DemoteWeakCameraAuditOptions,
): number {
  const ptTrackLen = new Uint32Array(state.pointCount);
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0) continue;
    if (!state.alive[pt]) {
      state.pointOf[kp] = -1;
      continue;
    }
    if (state.registered[state.imageOf[kp]]) {
      ptTrackLen[pt] += 1;
    }
  }

  const imgErrs: number[][] = Array.from({ length: state.numImages }, () => []);
  const multiViewObs = new Uint32Array(state.numImages);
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
      if (ptTrackLen[pt] >= 3) {
        multiViewObs[img] += 1;
      }
    }
  }

  let numRegistered = 0;
  const mvSamples: number[] = [];
  for (let i = 0; i < state.numImages; i++) {
    if (!state.registered[i]) continue;
    numRegistered += 1;
    mvSamples.push(multiViewObs[i]);
  }
  let sceneMed3p = 0;
  if (numRegistered >= 6) {
    mvSamples.sort((a, b) => a - b);
    sceneMed3p = mvSamples[mvSamples.length >> 1];
  }

  let camEdgeErrs: number[][] | null = null;
  const maxCamEdgeRotDeg = audit?.maxCamEdgeRotDeg;
  if (audit?.edges && maxCamEdgeRotDeg !== undefined) {
    camEdgeErrs = Array.from({ length: state.numImages }, () => []);
    const rotIT = new Float64Array(9);
    const rotRel = new Float64Array(9);
    for (let k = 0; k < audit.edges.length; k++) {
      const e = audit.edges[k];
      if (!state.registered[e.idxA] || !state.registered[e.idxB]) continue;
      const Ri = state.rotation.subarray(e.idxA * 9, e.idxA * 9 + 9);
      const Rj = state.rotation.subarray(e.idxB * 9, e.idxB * 9 + 9);
      rotIT[0] = Ri[0]; rotIT[1] = Ri[3]; rotIT[2] = Ri[6];
      rotIT[3] = Ri[1]; rotIT[4] = Ri[4]; rotIT[5] = Ri[7];
      rotIT[6] = Ri[2]; rotIT[7] = Ri[5]; rotIT[8] = Ri[8];
      mul3x3(Rj, rotIT, rotRel);
      const deg = (rotationAngleDiffRad(rotRel, e.R_ab) * 180) / Math.PI;
      if (Number.isFinite(deg)) {
        camEdgeErrs[e.idxA].push(deg);
        camEdgeErrs[e.idxB].push(deg);
      }
    }
  }

  const spatialStats = audit?.checkSpatialOutliers ? computeRobustCenterStats(state) : null;
  const mvRotThresh = sceneMed3p > 0 ? Math.max(6, Math.min(40, Math.floor(0.15 * sceneMed3p))) : 6;
  const mvRotSevereThresh = sceneMed3p > 0 ? Math.max(15, Math.min(80, Math.floor(0.35 * sceneMed3p))) : 15;
  const mvSpatialThresh = sceneMed3p > 0 ? Math.max(8, Math.min(50, Math.floor(0.20 * sceneMed3p))) : 8;
  const mvSpatialSevereThresh = sceneMed3p > 0 ? Math.max(20, Math.min(100, Math.floor(0.40 * sceneMed3p))) : 20;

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

    let isOutlier = obsCount < minObs || medErr > maxCamMedianPx;

    if (!isOutlier && camEdgeErrs && maxCamEdgeRotDeg !== undefined) {
      const eErrs = camEdgeErrs[i];
      if (eErrs.length >= 1) {
        eErrs.sort((a, b) => a - b);
        const medEdgeErr = eErrs[eErrs.length >> 1];
        const mv = multiViewObs[i];
        if (
          (medEdgeErr > maxCamEdgeRotDeg && mv < mvRotThresh) ||
          (eErrs.length >= 2 &&
            medEdgeErr > Math.max(20.0, maxCamEdgeRotDeg * 2.5) &&
            mv < mvRotSevereThresh)
        ) {
          isOutlier = true;
        }
      }
    }

    if (
      !isOutlier &&
      spatialStats &&
      spatialStats.medNN > 1e-9 &&
      spatialStats.p90Radius > 1e-9
    ) {
      const nn = spatialStats.nnDist[i];
      const dc = spatialStats.distCenter[i];
      const mv = multiViewObs[i];
      const { medNN, p90Radius } = spatialStats;
      if (
        ((nn > Math.max(6.0 * medNN, 1.2 * p90Radius) || dc > 3.5 * p90Radius) &&
          mv < mvSpatialThresh) ||
        ((nn > Math.max(12.0 * medNN, 2.5 * p90Radius) || dc > 6.0 * p90Radius) &&
          mv < mvSpatialSevereThresh)
      ) {
        isOutlier = true;
      }
    }

    if (isOutlier) {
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
    pruneOrphanPoints(state);
  }

  return demoted;
}

function pruneOrphanPoints(state: KeystoneSceneState): void {
  const ptObsCount = new Uint32Array(state.pointCount);
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt >= 0 && state.alive[pt] && state.registered[state.imageOf[kp]]) {
      ptObsCount[pt] += 1;
    }
  }
  let killedAny = false;
  for (let p = 0; p < state.pointCount; p++) {
    if (state.alive[p] && ptObsCount[p] < 2) {
      state.alive[p] = 0;
      killedAny = true;
    }
  }
  if (killedAny) {
    for (let kp = 0; kp < state.numKeypoints; kp++) {
      const pt = state.pointOf[kp];
      if (pt >= 0 && !state.alive[pt]) {
        state.pointOf[kp] = -1;
      }
    }
  }
}

/**
 * Kill alive 3D points whose maximum pairwise ray triangulation angle falls below
 * `minTwoViewDeg` (for 2-view tracks) or `minMultiViewDeg` (for 3+-view tracks).
 */
export function pruneLowParallaxPoints(
  state: KeystoneSceneState,
  minTwoViewDeg = 2.0,
  minMultiViewDeg = 1.2,
): number {
  const cosTwoView = Math.cos((minTwoViewDeg * Math.PI) / 180);
  const cosMultiView = Math.cos((minMultiViewDeg * Math.PI) / 180);
  const centers = new Float64Array(state.numImages * 3);
  for (let i = 0; i < state.numImages; i++) {
    if (!state.registered[i]) continue;
    const r = i * 9;
    const t = i * 3;
    centers[i * 3] = -(state.rotation[r] * state.translation[t] + state.rotation[r + 3] * state.translation[t + 1] + state.rotation[r + 6] * state.translation[t + 2]);
    centers[i * 3 + 1] = -(state.rotation[r + 1] * state.translation[t] + state.rotation[r + 4] * state.translation[t + 1] + state.rotation[r + 7] * state.translation[t + 2]);
    centers[i * 3 + 2] = -(state.rotation[r + 2] * state.translation[t] + state.rotation[r + 5] * state.translation[t + 1] + state.rotation[r + 8] * state.translation[t + 2]);
  }

  const ptImgs: number[][] = Array.from({ length: state.pointCount }, () => []);
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0 || !state.alive[pt]) continue;
    const img = state.imageOf[kp];
    if (!state.registered[img]) continue;
    ptImgs[pt].push(img);
  }

  let killed = 0;
  let rx = new Float64Array(16);
  let ry = new Float64Array(16);
  let rz = new Float64Array(16);
  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    const imgs = ptImgs[p];
    const k = imgs.length;
    if (k < 2) {
      state.alive[p] = 0;
      killed += 1;
      continue;
    }
    const px = state.xyz[p * 3];
    const py = state.xyz[p * 3 + 1];
    const pz = state.xyz[p * 3 + 2];
    if (k > rx.length) {
      let cap = rx.length;
      while (cap < k) cap *= 2;
      rx = new Float64Array(cap);
      ry = new Float64Array(cap);
      rz = new Float64Array(cap);
    }
    let valid = 0;
    for (let i = 0; i < k; i++) {
      const c = imgs[i] * 3;
      const dx = px - centers[c];
      const dy = py - centers[c + 1];
      const dz = pz - centers[c + 2];
      const len = Math.hypot(dx, dy, dz);
      if (len > 1e-12 && Number.isFinite(len)) {
        rx[valid] = dx / len;
        ry[valid] = dy / len;
        rz[valid] = dz / len;
        valid += 1;
      }
    }
    if (valid < 2) {
      state.alive[p] = 0;
      killed += 1;
      continue;
    }
    let minDot = 1.0;
    if (valid <= 8) {
      for (let i = 0; i < valid; i++) {
        for (let j = i + 1; j < valid; j++) {
          const d = rx[i] * rx[j] + ry[i] * ry[j] + rz[i] * rz[j];
          if (d < minDot) minDot = d;
        }
      }
    } else {
      let farIdx = 1;
      let dFar = 1.0;
      for (let j = 1; j < valid; j++) {
        const d = rx[0] * rx[j] + ry[0] * ry[j] + rz[0] * rz[j];
        if (d < dFar) {
          dFar = d;
          farIdx = j;
        }
      }
      minDot = dFar;
      for (let j = 0; j < valid; j++) {
        if (j === farIdx) continue;
        const d = rx[farIdx] * rx[j] + ry[farIdx] * ry[j] + rz[farIdx] * rz[j];
        if (d < minDot) minDot = d;
      }
    }
    const maxCos = k === 2 ? cosTwoView : cosMultiView;
    if (minDot > maxCos) {
      state.alive[p] = 0;
      killed += 1;
    }
  }

  if (killed > 0) {
    for (let kp = 0; kp < state.numKeypoints; kp++) {
      const pt = state.pointOf[kp];
      if (pt >= 0 && !state.alive[pt]) {
        state.pointOf[kp] = -1;
      }
    }
  }
  return killed;
}

/**
 * Enforce single strong 3D-point covisibility component across registered images.
 * Demotes cameras outside the largest connected component (edges require >= effMinShared
 * surviving shared 3D points) so disconnected Sim(3) frames can never share one model.
 */
export function enforceCovisibilityComponent(
  state: KeystoneSceneState,
  anchorIdx: number,
  minSharedPts = 6,
): { components: number[][]; anchorIdx: number; demoted: number } {
  const n = state.numImages;
  const regList: number[] = [];
  const obsCount = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    if (state.registered[i]) regList.push(i);
  }
  if (regList.length <= 1) {
    return { components: regList.length === 1 ? [regList] : [], anchorIdx, demoted: 0 };
  }

  const effMinShared = regList.length >= 8 ? minSharedPts : Math.min(3, minSharedPts);
  const ptImgs: number[][] = Array.from({ length: state.pointCount }, () => []);
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0 || !state.alive[pt]) continue;
    const img = state.imageOf[kp];
    if (!state.registered[img]) continue;
    obsCount[img] += 1;
    ptImgs[pt].push(img);
  }

  const shared = new Map<number, number>();
  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    const imgs = ptImgs[p];
    const k = imgs.length;
    if (k < 2) continue;
    for (let i = 0; i < k; i++) {
      const a = imgs[i];
      for (let j = i + 1; j < k; j++) {
        const b = imgs[j];
        if (a === b) continue;
        const lo = a < b ? a : b;
        const hi = a < b ? b : a;
        const key = lo * n + hi;
        shared.set(key, (shared.get(key) ?? 0) + 1);
      }
    }
  }

  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [key, cnt] of shared) {
    if (cnt < effMinShared) continue;
    const a = Math.floor(key / n);
    const b = key - a * n;
    adj[a].push(b);
    adj[b].push(a);
  }

  const visited = new Uint8Array(n);
  const components: number[][] = [];
  for (const start of regList) {
    if (visited[start]) continue;
    const q = [start];
    visited[start] = 1;
    const comp: number[] = [];
    while (q.length > 0) {
      const u = q.pop()!;
      comp.push(u);
      for (const v of adj[u]) {
        if (!visited[v] && state.registered[v]) {
          visited[v] = 1;
          q.push(v);
        }
      }
    }
    comp.sort((a, b) => a - b);
    components.push(comp);
  }
  components.sort((a, b) => b.length - a.length);

  if (components.length <= 1) {
    return { components, anchorIdx, demoted: 0 };
  }

  const keep = new Uint8Array(n);
  for (const i of components[0]) keep[i] = 1;

  let demoted = 0;
  for (const i of regList) {
    if (keep[i]) continue;
    state.registered[i] = 0;
    state.component[i] = -1;
    const start = state.imageOffset[i];
    const end = state.imageOffset[i + 1];
    for (let kp = start; kp < end; kp++) {
      state.pointOf[kp] = -1;
    }
    demoted += 1;
  }

  if (demoted > 0) {
    pruneOrphanPoints(state);
  }

  let nextAnchor = anchorIdx;
  if (!keep[nextAnchor]) {
    let bestObs = -1;
    for (const i of components[0]) {
      if (obsCount[i] > bestObs) {
        bestObs = obsCount[i];
        nextAnchor = i;
      }
    }
  }

  return { components, anchorIdx: nextAnchor, demoted };
}

/**
 * Enforce single 3+-view scale-locked covisibility component across multi-camera blocks.
 * Two-view-only bridges between multi-camera blocks (size >= 2) cannot constrain relative
 * scale or hinge angle during BA. Valid single-camera 2-view leaf cameras sharing at least
 * `minTwoViewLeafShared` alive 2-view points directly with the primary block are preserved.
 */
export function enforceMultiViewScaleComponent(
  state: KeystoneSceneState,
  anchorIdx: number,
  minTwoViewLeafShared = 6,
): { multiCamComponents: number; anchorIdx: number; demoted: number } {
  const n = state.numImages;
  const regList: number[] = [];
  const obsCount = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    if (state.registered[i]) regList.push(i);
  }
  if (regList.length <= 2) {
    return { multiCamComponents: regList.length >= 2 ? 1 : 0, anchorIdx, demoted: 0 };
  }

  const ptImgs: number[][] = Array.from({ length: state.pointCount }, () => []);
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0 || !state.alive[pt]) continue;
    const img = state.imageOf[kp];
    if (!state.registered[img]) continue;
    obsCount[img] += 1;
    ptImgs[pt].push(img);
  }

  // Build 3+-view scale-locked components in O(P * k) via Union-Find star edges.
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let cur = x;
    while (parent[cur] !== r) {
      const nxt = parent[cur];
      parent[cur] = r;
      cur = nxt;
    }
    return r;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  const adj2Counts = new Map<number, number>();
  for (let p = 0; p < state.pointCount; p++) {
    if (!state.alive[p]) continue;
    const imgs = ptImgs[p];
    const k = imgs.length;
    if (k < 2) continue;
    if (k >= 3) {
      const head = imgs[0];
      for (let i = 1; i < k; i++) {
        union(head, imgs[i]);
      }
    } else {
      const a = imgs[0];
      const b = imgs[1];
      if (a === b) continue;
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = lo * n + hi;
      adj2Counts.set(key, (adj2Counts.get(key) ?? 0) + 1);
    }
  }

  const rootToComp = new Map<number, number[]>();
  for (const img of regList) {
    const root = find(img);
    let comp = rootToComp.get(root);
    if (!comp) {
      comp = [];
      rootToComp.set(root, comp);
    }
    comp.push(img);
  }
  const comps: number[][] = [];
  for (const comp of rootToComp.values()) {
    comp.sort((a, b) => a - b);
    comps.push(comp);
  }

  const multiCamComps = comps.filter((c) => c.length >= 2).sort((a, b) => b.length - a.length);
  if (multiCamComps.length <= 1) {
    return { multiCamComponents: multiCamComps.length, anchorIdx, demoted: 0 };
  }

  const primary = multiCamComps[0];
  const keep = new Uint8Array(n);
  for (const i of primary) keep[i] = 1;

  // Preserve valid single-camera 2-view leaf cameras attached directly to the primary block.
  for (const comp of comps) {
    if (comp.length !== 1) continue;
    const u = comp[0];
    let sharedWithPrimary = 0;
    for (const v of primary) {
      const lo = u < v ? u : v;
      const hi = u < v ? v : u;
      sharedWithPrimary += adj2Counts.get(lo * n + hi) ?? 0;
    }
    if (sharedWithPrimary >= minTwoViewLeafShared) {
      keep[u] = 1;
    }
  }

  let demoted = 0;
  for (const i of regList) {
    if (keep[i]) continue;
    state.registered[i] = 0;
    state.component[i] = -1;
    const start = state.imageOffset[i];
    const end = state.imageOffset[i + 1];
    for (let kp = start; kp < end; kp++) {
      state.pointOf[kp] = -1;
    }
    demoted += 1;
  }

  if (demoted > 0) {
    pruneOrphanPoints(state);
  }

  let nextAnchor = anchorIdx;
  if (!keep[nextAnchor]) {
    let bestObs = -1;
    for (const i of primary) {
      if (obsCount[i] > bestObs) {
        bestObs = obsCount[i];
        nextAnchor = i;
      }
    }
  }

  return { multiCamComponents: 1, anchorIdx: nextAnchor, demoted };
}

/**
 * Filter raw verified pairs against solved global poses using normalized Sampson
 * epipolar error and positive-depth cheirality. Returns `VerifiedPairRelPose[]`
 * safe for Union-Find track construction.
 */
function filterPoseConsistentPairs(
  images: readonly GlobalSfmImageInput[],
  pairs: readonly GlobalSfmPairInput[],
  focals: Float64Array,
  rotations: Float64Array,
  centers: Float64Array,
  registeredMask: Uint8Array,
  maxEpipolarPx: number,
  seedEdges?: readonly VerifiedPairRelPose[],
  minPassFrac = 0.50,
): VerifiedPairRelPose[] {
  const numImages = images.length;
  const out: VerifiedPairRelPose[] = [];
  const seen = new Set<number>();
  if (seedEdges) {
    for (const e of seedEdges) {
      if (!registeredMask[e.idxA] || !registeredMask[e.idxB]) continue;
      const lo = e.idxA < e.idxB ? e.idxA : e.idxB;
      const hi = e.idxA < e.idxB ? e.idxB : e.idxA;
      seen.add(lo * numImages + hi);
      out.push(e);
    }
  }

  const identityR = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const zeroT = new Float64Array(3);
  const Rab = new Float64Array(9);
  const E = new Float64Array(9);

  for (let k = 0; k < pairs.length; k++) {
    const p = pairs[k];
    if (!registeredMask[p.idxA] || !registeredMask[p.idxB] || p.idxA === p.idxB) continue;
    const lo = p.idxA < p.idxB ? p.idxA : p.idxB;
    const hi = p.idxA < p.idxB ? p.idxB : p.idxA;
    const pairKey = lo * numImages + hi;
    if (seen.has(pairKey)) continue;

    const count = Math.min(p.inlierCount, p.inliers.length >>> 1);
    if (count < 12) continue;

    const oA = p.idxA;
    const oB = p.idxB;
    const RA = rotations.subarray(oA * 9, oA * 9 + 9);
    const RB = rotations.subarray(oB * 9, oB * 9 + 9);

    // dc = C_B - C_A, t_ab = -R_B * dc
    const dcx = centers[oB * 3] - centers[oA * 3];
    const dcy = centers[oB * 3 + 1] - centers[oA * 3 + 1];
    const dcz = centers[oB * 3 + 2] - centers[oA * 3 + 2];
    const t0 = -(RB[0] * dcx + RB[1] * dcy + RB[2] * dcz);
    const t1 = -(RB[3] * dcx + RB[4] * dcy + RB[5] * dcz);
    const t2 = -(RB[6] * dcx + RB[7] * dcy + RB[8] * dcz);
    const tLen = Math.hypot(t0, t1, t2);
    if (!(tLen > 1e-9)) continue;
    const tx = t0 / tLen;
    const ty = t1 / tLen;
    const tz = t2 / tLen;

    // R_ab = R_B * R_A^T
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        Rab[r * 3 + c] =
          RB[r * 3] * RA[c * 3] +
          RB[r * 3 + 1] * RA[c * 3 + 1] +
          RB[r * 3 + 2] * RA[c * 3 + 2];
      }
    }

    // E = [t_ab]_x * R_ab
    E[0] = -tz * Rab[3] + ty * Rab[6];
    E[1] = -tz * Rab[4] + ty * Rab[7];
    E[2] = -tz * Rab[5] + ty * Rab[8];
    E[3] = tz * Rab[0] - tx * Rab[6];
    E[4] = tz * Rab[1] - tx * Rab[7];
    E[5] = tz * Rab[2] - tx * Rab[8];
    E[6] = -ty * Rab[0] + tx * Rab[3];
    E[7] = -ty * Rab[1] + tx * Rab[4];
    E[8] = -ty * Rab[2] + tx * Rab[5];

    const imgA = images[oA];
    const imgB = images[oB];
    const fA = focals[oA];
    const fB = focals[oB];
    const invFA = 1.0 / fA;
    const invFB = 1.0 / fB;
    const threshNorm = maxEpipolarPx / Math.min(fA, fB);
    const threshSq = threshNorm * threshNorm;

    const sampleCount = Math.min(64, count);
    const minPass = Math.max(12, Math.ceil(minPassFrac * sampleCount));
    let passCount = 0;
    let posDepthCount = 0;

    for (let s = 0; s < sampleCount; s++) {
      const m = sampleCount === count ? s : Math.floor((s * count) / sampleCount);
      const ia = p.inliers[m * 2];
      const ib = p.inliers[m * 2 + 1];
      const xa = (imgA.xy[ia * 2] - imgA.cx) * invFA;
      const ya = (imgA.xy[ia * 2 + 1] - imgA.cy) * invFA;
      const xb = (imgB.xy[ib * 2] - imgB.cx) * invFB;
      const yb = (imgB.xy[ib * 2 + 1] - imgB.cy) * invFB;

      const ex0 = E[0] * xa + E[1] * ya + E[2];
      const ex1 = E[3] * xa + E[4] * ya + E[5];
      const ex2 = E[6] * xa + E[7] * ya + E[8];
      const etx0 = E[0] * xb + E[3] * yb + E[6];
      const etx1 = E[1] * xb + E[4] * yb + E[7];
      const r = xb * ex0 + yb * ex1 + ex2;
      const d = ex0 * ex0 + ex1 * ex1 + etx0 * etx0 + etx1 * etx1;
      if (!(d > 1e-18) || (r * r) / d > threshSq) continue;
      passCount += 1;

      // Positive-depth cheirality check via ray closest approach in frame A.
      const lenA = Math.hypot(xa, ya, 1.0);
      const rax = xa / lenA, ray = ya / lenA, raz = 1.0 / lenA;
      const lenB = Math.hypot(xb, yb, 1.0);
      const rbx = xb / lenB, rby = yb / lenB, rbz = 1.0 / lenB;
      const rbxA = Rab[0] * rbx + Rab[3] * rby + Rab[6] * rbz;
      const rbyA = Rab[1] * rbx + Rab[4] * rby + Rab[7] * rbz;
      const rbzA = Rab[2] * rbx + Rab[5] * rby + Rab[8] * rbz;
      const cbx = -(Rab[0] * tx + Rab[3] * ty + Rab[6] * tz);
      const cby = -(Rab[1] * tx + Rab[4] * ty + Rab[7] * tz);
      const cbz = -(Rab[2] * tx + Rab[5] * ty + Rab[8] * tz);
      const cosA = rax * rbxA + ray * rbyA + raz * rbzA;
      const denom = 1.0 - cosA * cosA;
      if (denom > 1e-10) {
        const rhsA = cbx * rax + cby * ray + cbz * raz;
        const rhsB = cbx * rbxA + cby * rbyA + cbz * rbzA;
        const sA = (rhsA - cosA * rhsB) / denom;
        const sB = (cosA * rhsA - rhsB) / denom;
        if (sA * raz > 1e-4 && sB * rbz > 1e-4) posDepthCount += 1;
      }
    }

    if (passCount >= minPass && posDepthCount >= Math.max(8, Math.ceil(0.50 * passCount))) {
      seen.add(pairKey);
      out.push({
        idxA: oA,
        idxB: oB,
        R_ab: identityR,
        t_ab: zeroT,
        inliers: p.inliers.subarray(0, count * 2),
        weight: count,
        cheiralityScore: posDepthCount / Math.max(1, passCount),
      });
    }
  }
  return out;
}

/**
 * Detect runaway radial distortion or focal/distortion trading after BA2.
 */
export function hasExcessiveDistortionOrFocalRunaway(
  state: KeystoneSceneState,
  preBa2Focals: Float64Array,
  maxExtra = 0.65,
): boolean {
  const usedCam = new Uint8Array(state.numCameras);
  for (let i = 0; i < state.numImages; i++) {
    if (state.registered[i]) usedCam[state.imageCamera[i]] = 1;
  }
  for (let c = 0; c < state.numCameras; c++) {
    if (!usedCam[c]) continue;
    const kind = state.cameraModel[c];
    const w = state.cameraWidth[c];
    const h = state.cameraHeight[c];
    if (hasBogusCameraParams(state.cameraParams, c, kind, w, h, 0.25, 5.0, maxExtra)) {
      return true;
    }
    const preFx = preBa2Focals[c];
    if (preFx > 0) {
      const [fx] = getCameraFxFyCxCy(state.cameraParams, c, kind);
      const ratio = fx / preFx;
      if (ratio > 2.5 || ratio < 0.4) {
        const o = c * CAMERA_PARAM_STRIDE;
        let maxAbsExtra = 0;
        if (kind === KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL) {
          maxAbsExtra = Math.abs(state.cameraParams[o + 3]);
        } else if (kind === KEYSTONE_CAMERA_MODEL.RADIAL) {
          maxAbsExtra = Math.max(Math.abs(state.cameraParams[o + 3]), Math.abs(state.cameraParams[o + 4]));
        } else if (kind === KEYSTONE_CAMERA_MODEL.OPENCV) {
          for (let j = 4; j < 8; j++) {
            const v = Math.abs(state.cameraParams[o + j]);
            if (v > maxAbsExtra) maxAbsExtra = v;
          }
        } else if (kind === KEYSTONE_CAMERA_MODEL.FULL_OPENCV) {
          for (let j = 4; j < 12; j++) {
            const v = Math.abs(state.cameraParams[o + j]);
            if (v > maxAbsExtra) maxAbsExtra = v;
          }
        }
        if (maxAbsExtra > 0.35) return true;
      }
    }
  }
  return false;
}

function computePoseGraphAgreement(
  state: KeystoneSceneState,
  edges: readonly VerifiedPairRelPose[],
): {
  checkedEdges: number;
  medianEdgeRotErrDeg: number;
  edgeAgreementFrac: number;
  wideBaselineChecked: number;
  baselineAgreementFrac: number;
} {
  const errsDeg: number[] = [];
  const rotIT = new Float64Array(9);
  const rotRel = new Float64Array(9);
  let agree = 0;
  let wideBaselineChecked = 0;
  let wideBaselineAgree = 0;

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!state.registered[e.idxA] || !state.registered[e.idxB]) continue;
    const Ri = state.rotation.subarray(e.idxA * 9, e.idxA * 9 + 9);
    const Rj = state.rotation.subarray(e.idxB * 9, e.idxB * 9 + 9);
    rotIT[0] = Ri[0]; rotIT[1] = Ri[3]; rotIT[2] = Ri[6];
    rotIT[3] = Ri[1]; rotIT[4] = Ri[4]; rotIT[5] = Ri[7];
    rotIT[6] = Ri[2]; rotIT[7] = Ri[5]; rotIT[8] = Ri[8];
    mul3x3(Rj, rotIT, rotRel);
    const deg = (rotationAngleDiffRad(rotRel, e.R_ab) * 180) / Math.PI;
    if (Number.isFinite(deg)) {
      errsDeg.push(deg);
      if (deg <= 15.0) agree += 1;
    }

    if ((e.parallaxDeg ?? 0) >= 2.0) {
      const ti = e.idxA * 3;
      const tj = e.idxB * 3;
      const cix = -(Ri[0] * state.translation[ti] + Ri[3] * state.translation[ti + 1] + Ri[6] * state.translation[ti + 2]);
      const ciy = -(Ri[1] * state.translation[ti] + Ri[4] * state.translation[ti + 1] + Ri[7] * state.translation[ti + 2]);
      const ciz = -(Ri[2] * state.translation[ti] + Ri[5] * state.translation[ti + 1] + Ri[8] * state.translation[ti + 2]);
      const cjx = -(Rj[0] * state.translation[tj] + Rj[3] * state.translation[tj + 1] + Rj[6] * state.translation[tj + 2]);
      const cjy = -(Rj[1] * state.translation[tj] + Rj[4] * state.translation[tj + 1] + Rj[7] * state.translation[tj + 2]);
      const cjz = -(Rj[2] * state.translation[tj] + Rj[5] * state.translation[tj + 1] + Rj[8] * state.translation[tj + 2]);
      const bx = cjx - cix;
      const by = cjy - ciy;
      const bz = cjz - ciz;
      const bLen = Math.hypot(bx, by, bz);
      if (bLen > 1e-9 && Number.isFinite(bLen)) {
        const t = e.t_ab;
        const dx = -(Rj[0] * t[0] + Rj[3] * t[1] + Rj[6] * t[2]);
        const dy = -(Rj[1] * t[0] + Rj[4] * t[1] + Rj[7] * t[2]);
        const dz = -(Rj[2] * t[0] + Rj[5] * t[1] + Rj[8] * t[2]);
        wideBaselineChecked += 1;
        if ((bx * dx + by * dy + bz * dz) / bLen > 0) {
          wideBaselineAgree += 1;
        }
      }
    }
  }

  const baselineAgreementFrac =
    wideBaselineChecked > 0 ? wideBaselineAgree / wideBaselineChecked : 1;
  if (errsDeg.length === 0) {
    return {
      checkedEdges: 0,
      medianEdgeRotErrDeg: 0,
      edgeAgreementFrac: 1,
      wideBaselineChecked,
      baselineAgreementFrac,
    };
  }
  errsDeg.sort((a, b) => a - b);
  return {
    checkedEdges: errsDeg.length,
    medianEdgeRotErrDeg: errsDeg[errsDeg.length >> 1],
    edgeAgreementFrac: agree / errsDeg.length,
    wideBaselineChecked,
    baselineAgreementFrac,
  };
}

export function rescueUnregisteredImages(
  state: KeystoneSceneState,
  images: readonly GlobalSfmImageInput[],
  pairs: readonly GlobalSfmPairInput[],
  maxReprojPx: number,
  edges?: readonly VerifiedPairRelPose[],
): number {
  const imgOffset = state.imageOffset;
  const ptTrackLen = new Uint32Array(state.pointCount);
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt >= 0 && state.alive[pt] && state.registered[state.imageOf[kp]]) {
      ptTrackLen[pt] += 1;
    }
  }

  const spatialStats = computeRobustCenterStats(state);
  const regIndices: number[] = [];
  if (spatialStats) {
    for (let i = 0; i < state.numImages; i++) {
      if (state.registered[i]) regIndices.push(i);
    }
  }
  const nnStep = regIndices.length > 1024 ? Math.ceil(regIndices.length / 512) : 1;

  const edgesByImg: Array<VerifiedPairRelPose[]> | null = edges
    ? Array.from({ length: images.length }, () => [])
    : null;
  if (edges && edgesByImg) {
    for (let k = 0; k < edges.length; k++) {
      const e = edges[k];
      if (e.idxA >= 0 && e.idxA < images.length) edgesByImg[e.idxA].push(e);
      if (e.idxB >= 0 && e.idxB < images.length) edgesByImg[e.idxB].push(e);
    }
  }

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

  const rotIT = new Float64Array(9);
  const rotRel = new Float64Array(9);
  const savedR = new Float64Array(9);
  const savedT = new Float64Array(3);

  let rescued = 0;
  for (let i = 0; i < images.length; i++) {
    if (state.registered[i]) continue;
    const matches = adjMatches[i];
    if (matches.length < 12) continue;
    const ptByKp = new Map<number, number>();
    for (const [kp, pt] of matches) {
      const existing = ptByKp.get(kp);
      if (existing === undefined || ptTrackLen[pt] > ptTrackLen[existing]) {
        ptByKp.set(kp, pt);
      }
    }
    if (ptByKp.size < 12) continue;

    let mvCount = 0;
    for (const pt of ptByKp.values()) {
      if (ptTrackLen[pt] >= 3) mvCount += 1;
    }
    const useOnlyMultiView = mvCount >= 24;

    const wList: number[] = [];
    const iList: number[] = [];
    const kList: number[] = [];
    for (const [kp, pt] of ptByKp) {
      if (useOnlyMultiView && ptTrackLen[pt] < 3) continue;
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
    // Filter strictly to PnP inliers before Cauchy refinement so outliers don't skew the pose.
    const inlWList: number[] = [];
    const inlIList: number[] = [];
    for (let k = 0; k < n; k++) {
      if (!pnp.inliers[k]) continue;
      inlWList.push(wList[k * 3], wList[k * 3 + 1], wList[k * 3 + 2]);
      inlIList.push(iList[k * 2], iList[k * 2 + 1]);
    }
    const inlCount = inlIList.length >>> 1;
    if (inlCount < 12) continue;
    const inlWArr = Float64Array.from(inlWList);
    const inlIArr = Float64Array.from(inlIList);
    savedR.set(state.rotation.subarray(i * 9, i * 9 + 9));
    savedT.set(state.translation.subarray(i * 3, i * 3 + 3));
    state.rotation.set(pnp.R, i * 9);
    state.translation.set(pnp.t, i * 3);
    const ref = refinePoseCauchy(state, i, inlWArr, inlIArr, inlCount, false, false, 40);
    if (!ref.ok || !(ref.meanErrPx <= maxReprojPx * 1.5)) {
      state.rotation.set(savedR, i * 9);
      state.translation.set(savedT, i * 3);
      continue;
    }

    // Validate rescued pose against verified pose-graph edges and spatial bounds.
    let poseValid = true;
    if (edgesByImg) {
      const imgEdges = edgesByImg[i];
      const edgeErrs: number[] = [];
      let minEdgeErr = Infinity;
      const Rcand = state.rotation.subarray(i * 9, i * 9 + 9);
      for (let k = 0; k < imgEdges.length; k++) {
        const e = imgEdges[k];
        const other = e.idxA === i ? e.idxB : e.idxA;
        if (!state.registered[other]) continue;
        const Ra = e.idxA === i ? Rcand : state.rotation.subarray(e.idxA * 9, e.idxA * 9 + 9);
        const Rb = e.idxB === i ? Rcand : state.rotation.subarray(e.idxB * 9, e.idxB * 9 + 9);
        rotIT[0] = Ra[0]; rotIT[1] = Ra[3]; rotIT[2] = Ra[6];
        rotIT[3] = Ra[1]; rotIT[4] = Ra[4]; rotIT[5] = Ra[7];
        rotIT[6] = Ra[2]; rotIT[7] = Ra[5]; rotIT[8] = Ra[8];
        mul3x3(Rb, rotIT, rotRel);
        const deg = (rotationAngleDiffRad(rotRel, e.R_ab) * 180) / Math.PI;
        if (Number.isFinite(deg)) {
          edgeErrs.push(deg);
          if (deg < minEdgeErr) minEdgeErr = deg;
        }
      }
      if (edgeErrs.length >= 1) {
        edgeErrs.sort((a, b) => a - b);
        const medEdgeErr = edgeErrs[edgeErrs.length >> 1];
        if (medEdgeErr > 12.0 && minEdgeErr > 8.0) {
          poseValid = false;
        }
      }
    }

    if (poseValid && spatialStats && spatialStats.medNN > 1e-9 && spatialStats.p90Radius > 1e-9) {
      const r = i * 9;
      const tr = i * 3;
      const cx = -(state.rotation[r] * state.translation[tr] + state.rotation[r + 3] * state.translation[tr + 1] + state.rotation[r + 6] * state.translation[tr + 2]);
      const cy = -(state.rotation[r + 1] * state.translation[tr] + state.rotation[r + 4] * state.translation[tr + 1] + state.rotation[r + 7] * state.translation[tr + 2]);
      const cz = -(state.rotation[r + 2] * state.translation[tr] + state.rotation[r + 5] * state.translation[tr + 1] + state.rotation[r + 8] * state.translation[tr + 2]);
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)) {
        poseValid = false;
      } else {
        const candDist = Math.hypot(
          cx - spatialStats.medCenter[0],
          cy - spatialStats.medCenter[1],
          cz - spatialStats.medCenter[2],
        );
        let bestSq = Infinity;
        for (let b = 0; b < regIndices.length; b += nnStep) {
          const j = regIndices[b];
          const dx = cx - spatialStats.centers[j * 3];
          const dy = cy - spatialStats.centers[j * 3 + 1];
          const dz = cz - spatialStats.centers[j * 3 + 2];
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < bestSq) bestSq = dSq;
        }
        const candNN = Math.sqrt(bestSq);
        if (
          candNN > Math.max(8.0 * spatialStats.medNN, 1.8 * spatialStats.p90Radius) ||
          candDist > 4.0 * spatialStats.p90Radius
        ) {
          poseValid = false;
        }
      }
    }

    if (!poseValid) {
      state.rotation.set(savedR, i * 9);
      state.translation.set(savedT, i * 3);
      continue;
    }

    // Re-score inliers across all matched points on the refined pose before attaching any observation.
    const projUV = new Float64Array(2);
    const r = i * 9;
    const tr = i * 3;
    const postInliers: Array<[number, number]> = [];
    for (const [kp, pt] of ptByKp) {
      const px = state.xyz[pt * 3];
      const py = state.xyz[pt * 3 + 1];
      const pz = state.xyz[pt * 3 + 2];
      const xc = state.rotation[r] * px + state.rotation[r + 1] * py + state.rotation[r + 2] * pz + state.translation[tr];
      const yc = state.rotation[r + 3] * px + state.rotation[r + 4] * py + state.rotation[r + 5] * pz + state.translation[tr + 1];
      const zc = state.rotation[r + 6] * px + state.rotation[r + 7] * py + state.rotation[r + 8] * pz + state.translation[tr + 2];
      if (!projectCamPoint(state.cameraParams, camIdx, state.cameraModel[camIdx], xc, yc, zc, projUV, 0)) continue;
      const u = state.xy[(imgOffset[i] + kp) * 2];
      const v = state.xy[(imgOffset[i] + kp) * 2 + 1];
      const err = Math.hypot(projUV[0] - u, projUV[1] - v);
      if (Number.isFinite(err) && err <= maxReprojPx * 1.5) {
        postInliers.push([kp, pt]);
      }
    }
    if (postInliers.length < 12) {
      state.rotation.set(savedR, i * 9);
      state.translation.set(savedT, i * 3);
      continue;
    }

    state.registered[i] = 1;
    state.component[i] = 0;
    rescued += 1;
    for (const [kp, pt] of postInliers) {
      state.pointOf[imgOffset[i] + kp] = pt;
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
  trackPolicy?: {
    readonly minTwoViewDeg: number;
    readonly maxMultiViewReprojPx: number;
  },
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

  const curFocals = new Float64Array(state.numImages);
  const curCenters = new Float64Array(state.numImages * 3);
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
    const r = i * 9;
    const t = i * 3;
    curCenters[i * 3] = -(state.rotation[r] * state.translation[t] + state.rotation[r + 3] * state.translation[t + 1] + state.rotation[r + 6] * state.translation[t + 2]);
    curCenters[i * 3 + 1] = -(state.rotation[r + 1] * state.translation[t] + state.rotation[r + 4] * state.translation[t + 1] + state.rotation[r + 7] * state.translation[t + 2]);
    curCenters[i * 3 + 2] = -(state.rotation[r + 2] * state.translation[t] + state.rotation[r + 5] * state.translation[t + 1] + state.rotation[r + 8] * state.translation[t + 2]);
  }

  const regEdges = filterPoseConsistentPairs(
    images,
    pairs,
    curFocals,
    state.rotation,
    curCenters,
    state.registered,
    maxReprojPx * 2.0,
    undefined,
    0.35,
  );
  if (regEdges.length === 0) return { updated: 0, added: 0 };

  const undOut = new Float64Array(2);
  const undistortFn = (imgIdx: number, u: number, v: number): readonly [number, number] | null => {
    const camIdx = state.imageCamera[imgIdx];
    const xd = (u - cxByImg[imgIdx]) / fxByImg[imgIdx];
    const yd = (v - cyByImg[imgIdx]) / fyByImg[imgIdx];
    if (!undistortNormalized(state.cameraParams, camIdx, state.cameraModel[camIdx], xd, yd, undOut, 0)) {
      return null;
    }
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
  const existingImgsByPt = new Map<number, Set<number>>();
  const existingKpsByPt = new Map<number, number[]>();
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const pt = state.pointOf[kp];
    if (pt < 0 || !state.alive[pt]) continue;
    const img = state.imageOf[kp];
    let imgSet = existingImgsByPt.get(pt);
    if (!imgSet) {
      imgSet = new Set([img]);
      existingImgsByPt.set(pt, imgSet);
      existingKpsByPt.set(pt, [kp]);
    } else {
      imgSet.add(img);
      existingKpsByPt.get(pt)!.push(kp);
    }
  }
  const detachDeadDonor = (donorPt: number): void => {
    const kps = existingKpsByPt.get(donorPt);
    if (!kps) {
      state.alive[donorPt] = 0;
      return;
    }
    const liveKps: number[] = [];
    for (let i = 0; i < kps.length; i++) {
      const dkp = kps[i];
      if (state.pointOf[dkp] === donorPt) liveKps.push(dkp);
    }
    if (liveKps.length < 2) {
      state.alive[donorPt] = 0;
      for (let i = 0; i < liveKps.length; i++) {
        state.pointOf[liveKps[i]] = -1;
      }
      existingKpsByPt.delete(donorPt);
      existingImgsByPt.delete(donorPt);
    } else {
      existingKpsByPt.set(donorPt, liveKps);
    }
  };
  const newPtImgEpoch = new Int32Array(state.numImages);
  let newPtEpoch = 0;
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
    const alivePtsInTrack = new Set<number>();
    let rSum = 0, gSum = 0, bSum = 0, cCount = 0;
    let maxObsErr = 0;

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
      if (err > maxObsErr) maxObsErr = err;
      inlierObs.push(k);
      const curPt = state.pointOf[gKp];
      if (curPt >= 0 && state.alive[curPt]) {
        alivePtsInTrack.add(curPt);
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

    if (alivePtsInTrack.size > 0) {
      // Pick the alive point with the largest observation count as merge target.
      let targetPt = -1;
      let bestObsCount = -1;
      for (const pt of alivePtsInTrack) {
        const cnt = existingKpsByPt.get(pt)?.length ?? 0;
        if (cnt > bestObsCount) {
          bestObsCount = cnt;
          targetPt = pt;
        }
      }
      const epx = state.xyz[targetPt * 3];
      const epy = state.xyz[targetPt * 3 + 1];
      const epz = state.xyz[targetPt * 3 + 2];
      let targetImgs = existingImgsByPt.get(targetPt);
      if (!targetImgs) {
        targetImgs = new Set();
        existingImgsByPt.set(targetPt, targetImgs);
      }
      let targetKps = existingKpsByPt.get(targetPt);
      if (!targetKps) {
        targetKps = [];
        existingKpsByPt.set(targetPt, targetKps);
      }
      let attached = 0;

      // Merge compatible observations from fragmented donor points into targetPt.
      for (const donorPt of alivePtsInTrack) {
        if (donorPt === targetPt || !state.alive[donorPt]) continue;
        const donorKps = existingKpsByPt.get(donorPt);
        if (!donorKps) continue;
        const donorImgs = existingImgsByPt.get(donorPt);
        const snapshot = donorKps.slice();
        const remaining: number[] = [];
        for (let m = 0; m < snapshot.length; m++) {
          const dkp = snapshot[m];
          if (state.pointOf[dkp] !== donorPt) continue;
          const dImg = state.imageOf[dkp];
          if (targetImgs.has(dImg)) {
            remaining.push(dkp);
            continue;
          }
          const r = dImg * 9;
          const tr = dImg * 3;
          const xc = state.rotation[r] * epx + state.rotation[r + 1] * epy + state.rotation[r + 2] * epz + state.translation[tr];
          const yc = state.rotation[r + 3] * epx + state.rotation[r + 4] * epy + state.rotation[r + 5] * epz + state.translation[tr + 1];
          const zc = state.rotation[r + 6] * epx + state.rotation[r + 7] * epy + state.rotation[r + 8] * epz + state.translation[tr + 2];
          const camIdx = state.imageCamera[dImg];
          if (!projectCamPoint(state.cameraParams, camIdx, state.cameraModel[camIdx], xc, yc, zc, projUV, 0)) {
            remaining.push(dkp);
            continue;
          }
          const err = Math.hypot(projUV[0] - state.xy[dkp * 2], projUV[1] - state.xy[dkp * 2 + 1]);
          if (!Number.isFinite(err) || err > maxReprojPx) {
            remaining.push(dkp);
            continue;
          }
          state.pointOf[dkp] = targetPt;
          targetImgs.add(dImg);
          targetKps.push(dkp);
          donorImgs?.delete(dImg);
          attached += 1;
        }
        existingKpsByPt.set(donorPt, remaining);
        detachDeadDonor(donorPt);
      }

      // Attach any unattached observations from images not yet observing targetPt.
      for (let m = 0; m < inlierObs.length; m++) {
        const k = inlierObs[m];
        const img = allTracks.obsImg[k];
        const gKp = state.imageOffset[img] + allTracks.obsKp[k];
        if (state.pointOf[gKp] >= 0 || targetImgs.has(img)) continue;
        const r = img * 9;
        const tr = img * 3;
        const xc = state.rotation[r] * epx + state.rotation[r + 1] * epy + state.rotation[r + 2] * epz + state.translation[tr];
        const yc = state.rotation[r + 3] * epx + state.rotation[r + 4] * epy + state.rotation[r + 5] * epz + state.translation[tr + 1];
        const zc = state.rotation[r + 6] * epx + state.rotation[r + 7] * epy + state.rotation[r + 8] * epz + state.translation[tr + 2];
        const camIdx = state.imageCamera[img];
        if (!projectCamPoint(state.cameraParams, camIdx, state.cameraModel[camIdx], xc, yc, zc, projUV, 0)) continue;
        const err = Math.hypot(projUV[0] - state.xy[gKp * 2], projUV[1] - state.xy[gKp * 2 + 1]);
        if (!Number.isFinite(err) || err > maxReprojPx) continue;
        state.pointOf[gKp] = targetPt;
        targetImgs.add(img);
        targetKps.push(gKp);
        attached += 1;
      }
      if (attached > 0) updated += 1;
    } else {
      if (trackPolicy) {
        if (inlierObs.length >= 3) {
          if (maxObsErr > trackPolicy.maxMultiViewReprojPx) continue;
        } else {
          // Enforce strict parallax floor on new 2-view tracks.
          const imgA = allTracks.obsImg[inlierObs[0]];
          const imgB = allTracks.obsImg[inlierObs[1]];
          const vxA = px - curCenters[imgA * 3];
          const vyA = py - curCenters[imgA * 3 + 1];
          const vzA = pz - curCenters[imgA * 3 + 2];
          const vxB = px - curCenters[imgB * 3];
          const vyB = py - curCenters[imgB * 3 + 1];
          const vzB = pz - curCenters[imgB * 3 + 2];
          const lenAB = Math.hypot(vxA, vyA, vzA) * Math.hypot(vxB, vyB, vzB);
          const minCos = Math.cos((trackPolicy.minTwoViewDeg * Math.PI) / 180);
          if (!(lenAB > 1e-12) || (vxA * vxB + vyA * vyB + vzA * vzB) / lenAB > minCos) continue;
        }
      }
      newPtEpoch += 1;
      const newPtIdx = state.pointCount + added;
      const newImgs = new Set<number>();
      const newKps: number[] = [];
      let attached = 0;
      for (let m = 0; m < inlierObs.length; m++) {
        const k = inlierObs[m];
        const img = allTracks.obsImg[k];
        const gKp = state.imageOffset[img] + allTracks.obsKp[k];
        if (state.pointOf[gKp] >= 0 || newPtImgEpoch[img] === newPtEpoch) continue;
        newPtImgEpoch[img] = newPtEpoch;
        state.pointOf[gKp] = newPtIdx;
        newImgs.add(img);
        newKps.push(gKp);
        attached += 1;
      }
      if (attached < 2) {
        for (let m = 0; m < inlierObs.length; m++) {
          const k = inlierObs[m];
          const gKp = state.imageOffset[allTracks.obsImg[k]] + allTracks.obsKp[k];
          if (state.pointOf[gKp] === newPtIdx) state.pointOf[gKp] = -1;
        }
        continue;
      }
      existingImgsByPt.set(newPtIdx, newImgs);
      existingKpsByPt.set(newPtIdx, newKps);
      newXyz.push(px, py, pz);
      if (cCount > 0) {
        newRgb.push(Math.round(rSum / cCount), Math.round(gSum / cCount), Math.round(bSum / cCount));
        newHasColor.push(1);
      } else {
        newRgb.push(180, 180, 180);
        newHasColor.push(0);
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
// For long-track video scenes (outerBlocks > 1.2M), stride observations per track
// preserving endpoints and sparse views instead of falling back to f32 PCG.
const EXACT_CHOLESKY_MAX_REGISTERED = 145;
const EXACT_CHOLESKY_STRIDE_OUTER_BLOCKS = 1_200_000;
const EXACT_CHOLESKY_MAX_OBS_PER_POINT = 12;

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
    const outerBlocks = estimateSchurOuterBlocks(state, options.includeImages);
    const baOptions =
      outerBlocks > EXACT_CHOLESKY_STRIDE_OUTER_BLOCKS && options.maxObsPerPoint === undefined
        ? { ...options, maxObsPerPoint: EXACT_CHOLESKY_MAX_OBS_PER_POINT }
        : options;
    return bundleAdjust(state, gauge, baOptions);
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
  return runGlobalSfmInternal(device, images, pairs, options, true);
}

async function runGlobalSfmInternal(
  device: GPUDevice | null,
  images: readonly GlobalSfmImageInput[],
  pairs: readonly GlobalSfmPairInput[],
  options: GlobalSfmOptions | undefined,
  allowSecondary: boolean,
): Promise<GlobalSfmResult> {
  const effDetectScaleFactor = computeDetectScaleFactor(images);
  const stageMs: Record<string, number> = {};
  const opts = {
    rotAvgIters: options?.rotAvgIters ?? DEFAULT_GLOBAL_SFM_OPTIONS.rotAvgIters,
    epipolarIters: options?.epipolarIters ?? DEFAULT_GLOBAL_SFM_OPTIONS.epipolarIters,
    minTriangAngleDeg: options?.minTriangAngleDeg ?? DEFAULT_GLOBAL_SFM_OPTIONS.minTriangAngleDeg,
    maxReprojPx: options?.maxReprojPx ?? DEFAULT_GLOBAL_SFM_OPTIONS.maxReprojPx * effDetectScaleFactor,
    focalSearch: options?.focalSearch ?? DEFAULT_GLOBAL_SFM_OPTIONS.focalSearch,
    lensModel: options?.lensModel ?? 'radial',
    cameraGrouping: options?.cameraGrouping ?? 'auto',
    progressiveCameraModel: options?.progressiveCameraModel ?? true,
  };
  const initLensModel =
    opts.progressiveCameraModel && (opts.lensModel === 'opencv' || opts.lensModel === 'full_opencv')
      ? 'radial'
      : opts.lensModel;
  const modelKind = resolveKeystoneModelKind(initLensModel);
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
  const tG0Focal = now();
  const focalScale = opts.focalSearch ? searchGlobalFocalScale(images, pairs) : 1.0;
  stageMs.g0Focal = now() - tG0Focal;
  const focals = new Float64Array(images.length);
  for (let i = 0; i < images.length; i++) {
    focals[i] = clampFocalPx(images[i].focalPriorPx * focalScale, images[i].width, images[i].height);
  }
  const tG0Graph = now();
  const { edges, componentImages, timing: g0Timing } = buildVerifiedPoseGraph(images, pairs, focals);
  stageMs.g0Graph = now() - tG0Graph;
  if (g0Timing) {
    stageMs.g0Pass1 = g0Timing.pass1Ms;
    stageMs.g0Pass2 = g0Timing.pass2Ms;
    stageMs.g0RepairCount = g0Timing.repairCount;
    stageMs.g0Prune = g0Timing.pruneMs;
  }
  const largestComponent = componentImages.length;
  if (largestComponent < 3 || edges.length < 2) {
    stageMs.g0 = now() - tG0;
    return rejectResult(`Insufficient connected component (${largestComponent} images)`, {
      largestComponent,
      focalScale,
      stageMs,
    });
  }

  const tG0Mst = now();
  const mst = buildMstInit(images.length, edges);
  stageMs.g0Mst = now() - tG0Mst;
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
  let meanEdgeCorrW = 0;
  for (const e of localEdges) {
    totalCorr += Math.min(MAX_CORR_PER_EDGE, e.inliers.length >>> 1);
    const pFactor = e.parallaxDeg !== undefined
      ? Math.max(0.25, Math.min(1.0, e.parallaxDeg / 1.5))
      : 1.0;
    meanEdgeCorrW += e.weight * pFactor;
  }
  meanEdgeCorrW = localEdges.length > 0 ? meanEdgeCorrW / localEdges.length : 1;
  const invMeanEdgeCorrW = meanEdgeCorrW > 1e-12 ? 1.0 / meanEdgeCorrW : 1.0;

  const corrMeta = new Uint32Array(Math.max(4, totalCorr * 4));
  const corrRays = new Float32Array(Math.max(4, totalCorr * 4));
  const f32View = new Float32Array(corrMeta.buffer);
  let cOff = 0;
  for (const e of localEdges) {
    const pairCount = e.inliers.length >>> 1;
    const sample = Math.min(MAX_CORR_PER_EDGE, pairCount);
    if (sample === 0) continue;
    const pFactor = e.parallaxDeg !== undefined
      ? Math.max(0.25, Math.min(1.0, e.parallaxDeg / 1.5))
      : 1.0;
    const wCorr = (e.weight * pFactor * invMeanEdgeCorrW) / sample;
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

  // --- G3: Tracks (edges union pose-consistent pairs) + GPU Parallel Multi-View DLT Triangulation ---
  progress(3, 6, 'FastMap G3: GPU multi-view triangulation');
  const tG3 = now();
  // Scatter dense poses back to global image indexing ahead of track filtering.
  const globalR = new Float64Array(mst.rotations);
  const globalC = new Float64Array(mst.centers);
  for (let l = 0; l < M; l++) {
    const o = localToOrig[l];
    globalR.set(epiRes.rotations.subarray(l * 9, l * 9 + 9), o * 9);
    globalC.set(epiRes.centers.subarray(l * 3, l * 3 + 3), o * 3);
  }
  const trackEdges = filterPoseConsistentPairs(
    images,
    pairs,
    focals,
    globalR,
    globalC,
    mst.registered,
    opts.maxReprojPx * 3.0,
    edges,
  );
  const tracks = buildTracks(images, trackEdges, focals, mst.registered);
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

  // Audit initial G0/G2 poses gently before BA1 so slightly rough bridge cameras get a chance to converge.
  const initialDemoted = demoteWeakCameras(state, mst.anchorIdx, opts.maxReprojPx, 12, opts.maxReprojPx * 1.5, {
    edges,
    maxCamEdgeRotDeg: 25.0,
    checkSpatialOutliers: false,
  });
  if (initialDemoted > 0) {
    log(`[FastMap] Demoted ${initialDemoted} weak initial cameras for PnP re-localization`);
  }

  // --- Initial CPU PnP rescue for unregistered or demoted images ---
  const tRescue = now();
  await tryInitReconstructionWasm().catch(() => false);
  let rescued = 0;
  if (M < images.length || initialDemoted > 0) {
    rescued += rescueUnregisteredImages(state, images, pairs, opts.maxReprojPx, edges);
  }
  stageMs.rescue = now() - tRescue;
  if (rescued > 0) log(`[FastMap] PnP rescued ${rescued} additional images`);

  // --- G4: Exact FP64 Cholesky / GPU Schur-PCG BA + Parallax/Covisibility Polish ---
  progress(4, 6, 'FastMap G4: Bundle Adjustment polish');
  const tG4 = now();
  const activeAnchorInit = mst.anchorIdx;
  let activeAnchorIdx = activeAnchorInit;
  const minSharedMultiView = images.length <= 40 ? 3 : 6;
  const minTwoViewDeg = Math.max(opts.minTriangAngleDeg, 1.5);
  const minMultiViewDeg = Math.min(opts.minTriangAngleDeg, 1.0);
  const tightThresh = Math.min(opts.maxReprojPx, 3.0 * effDetectScaleFactor);

  const gauge1 = buildGauge(state, activeAnchorIdx);
  const tBa1 = now();
  const ba1 = await runBaPass(device, state, gauge1, {
    refineFocalLength: true,
    refinePrincipalPoint: false,
    refineExtraParams: false,
    maxIterations: 20,
    functionTolerance: 5e-5,
    gradientTolerance: 1e-4,
  });
  stageMs.g4Ba1 = now() - tBa1;
  stageMs.g4Ba1Iters = ba1?.iterations ?? 0;
  if (!ba1) {
    stageMs.g4 = now() - tG4;
    return rejectResult('Bundle Adjustment polish failed', { largestComponent, focalScale, stageMs });
  }

  // Observation-level prune, parallax prune, and one retriangulation pass FIRST so sparse
  // bridges recover 3+-view tracks before covisibility splitting and tight outlier auditing.
  pruneAndComputeReprojStats(state, opts.maxReprojPx, true);
  pruneLowParallaxPoints(state, minTwoViewDeg, minMultiViewDeg);

  const tRetri = now();
  let totalAdded = 0;
  const rtPreCovis = await retriangulateAllRegistered(
    device,
    state,
    images,
    pairs,
    opts.maxReprojPx,
    opts.minTriangAngleDeg,
  );
  totalAdded += rtPreCovis.added;

  const covisAfterBa1 = enforceCovisibilityComponent(state, activeAnchorIdx, minSharedMultiView);
  activeAnchorIdx = covisAfterBa1.anchorIdx;
  if (covisAfterBa1.demoted > 0) {
    log(`[FastMap] Demoted ${covisAfterBa1.demoted} disconnected post-BA1 camera(s) for PnP re-localization`);
  }
  const postBa1Demoted = demoteWeakCameras(state, activeAnchorIdx, opts.maxReprojPx, 12, opts.maxReprojPx * 0.75, {
    edges,
    maxCamEdgeRotDeg: 5.0,
    checkSpatialOutliers: true,
  });
  if (postBa1Demoted > 0) {
    log(`[FastMap] Demoted ${postBa1Demoted} post-BA1 outlier cameras for PnP re-localization`);
  }

  for (let pass = 0; pass < 3; pass++) {
    const passRescued = rescueUnregisteredImages(state, images, pairs, opts.maxReprojPx, edges);
    if (passRescued > 0) {
      rescued += passRescued;
      log(`[FastMap] Post-BA pass ${pass + 1} PnP rescued ${passRescued} images`);
      const rt = await retriangulateAllRegistered(
        device,
        state,
        images,
        pairs,
        opts.maxReprojPx,
        opts.minTriangAngleDeg,
      );
      totalAdded += rt.added;
    } else {
      break;
    }
  }
  stageMs.g4Retri = now() - tRetri;

  let effectiveRefineExtra = modelKind !== KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE;
  const gauge2 = buildGauge(state, activeAnchorIdx);
  let preBa2R: Float64Array | null = null;
  let preBa2T: Float64Array | null = null;
  let preBa2Params: Float64Array | null = null;
  let preBa2Xyz: Float64Array | null = null;
  const preBa2Focals = new Float64Array(state.numCameras);
  if (effectiveRefineExtra) {
    preBa2R = new Float64Array(state.rotation);
    preBa2T = new Float64Array(state.translation);
    preBa2Params = new Float64Array(state.cameraParams);
    preBa2Xyz = new Float64Array(state.xyz);
    for (let c = 0; c < state.numCameras; c++) {
      preBa2Focals[c] = getCameraFxFyCxCy(state.cameraParams, c, state.cameraModel[c])[0];
    }
  }
  const tBa2 = now();
  const ba2 = await runBaPass(device, state, gauge2, {
    refineFocalLength: true,
    refinePrincipalPoint: false,
    refineExtraParams: effectiveRefineExtra,
    maxIterations: 30,
    functionTolerance: 5e-6,
    gradientTolerance: 1e-5,
  });
  stageMs.g4Ba2 = now() - tBa2;
  stageMs.g4Ba2Iters = ba2?.iterations ?? 0;
  if (
    effectiveRefineExtra &&
    (!ba2 || hasExcessiveDistortionOrFocalRunaway(state, preBa2Focals, 0.65))
  ) {
    if (preBa2R && preBa2T && preBa2Params && preBa2Xyz) {
      state.rotation.set(preBa2R);
      state.translation.set(preBa2T);
      state.cameraParams.set(preBa2Params);
      state.xyz.set(preBa2Xyz);
      state.raysDirty = true;
    }
    effectiveRefineExtra = false;
    log('[FastMap] BA2 distortion/focal runaway detected — retrying without radial distortion refinement', 'warn');
    // Fallback without distortion refinement if extra-param step blows up or hits numerical limits.
    await runBaPass(device, state, gauge2, {
      refineFocalLength: true,
      refinePrincipalPoint: false,
      refineExtraParams: false,
      maxIterations: 25,
      functionTolerance: 1e-5,
      gradientTolerance: 1e-4,
    });
  }

  const progCamLogs: string[] = [];
  if (opts.progressiveCameraModel && opts.lensModel !== 'pinhole' && effectiveRefineExtra) {
    const tProgCam = now();
    const forcePromoteUpTo =
      opts.lensModel === 'radial2' || opts.lensModel === 'opencv' || opts.lensModel === 'full_opencv'
        ? resolveKeystoneModelKind(opts.lensModel)
        : undefined;
    const progRes = await tryProgressiveCameraPromotion(
      state,
      (g, baOpts) => runBaPass(device, state, g, baOpts),
      gauge2,
      {
        maxModelKind: KEYSTONE_CAMERA_MODEL.OPENCV,
        allowPromoteFromPinhole: false,
        forcePromoteUpTo,
        onLog: (msg, level) => {
          progCamLogs.push(msg);
          log(`[FastMap] ${msg}`, level);
        },
      },
    );
    stageMs.g4ProgCam = now() - tProgCam;
    if (progRes.promotions.length > 0) {
      effectiveRefineExtra = true;
    }
  } else {
    stageMs.g4ProgCam = 0;
  }

  let finalMetrics = pruneAndComputeReprojStats(state, tightThresh, true);
  const lowParKilled = pruneLowParallaxPoints(state, minTwoViewDeg, minMultiViewDeg);
  // Post-BA2 wide-baseline re-triangulation with converged intrinsics/distortion:
  // allow 3+-view tracks down to 0.75 deg parallax when tightly reprojected (< 0.65 * tightThresh).
  const tPostRetri = now();
  const rtPostBa2 = await retriangulateAllRegistered(
    device,
    state,
    images,
    pairs,
    tightThresh,
    0.75,
    {
      minTwoViewDeg,
      maxMultiViewReprojPx: tightThresh * 0.65,
    },
  );
  totalAdded += rtPostBa2.added;
  stageMs.g4PostRetri = now() - tPostRetri;
  const postBa2AddedSignificant =
    rtPostBa2.added > Math.max(100, Math.floor(state.pointCount * 0.08));

  const covisAfterBa2 = enforceCovisibilityComponent(state, activeAnchorIdx, minSharedMultiView);
  activeAnchorIdx = covisAfterBa2.anchorIdx;
  if (covisAfterBa2.demoted > 0) {
    log(`[FastMap] Demoted ${covisAfterBa2.demoted} disconnected post-BA2 camera(s)`);
  }
  const finalDemoted = demoteWeakCameras(state, activeAnchorIdx, tightThresh, 8, tightThresh, {
    edges,
    maxCamEdgeRotDeg: 5.0,
    checkSpatialOutliers: true,
  });
  if (finalDemoted > 0) {
    log(`[FastMap] Dropped ${finalDemoted} under-constrained/outlier cameras after final BA`);
  }
  const mvScaleAfterBa2 = enforceMultiViewScaleComponent(state, activeAnchorIdx, minSharedMultiView);
  activeAnchorIdx = mvScaleAfterBa2.anchorIdx;
  if (mvScaleAfterBa2.demoted > 0) {
    log(`[FastMap] Detached ${mvScaleAfterBa2.demoted} camera(s) lacking 3+-view scale lock to primary component`);
  }

  // Sparse-capture rescue pass if cameras were demoted after BA2.
  if (covisAfterBa2.demoted > 0 || finalDemoted > 0 || mvScaleAfterBa2.demoted > 0) {
    const postRescued = rescueUnregisteredImages(state, images, pairs, opts.maxReprojPx, edges);
    if (postRescued > 0) {
      rescued += postRescued;
      log(`[FastMap] Post-BA2 rescue re-localized ${postRescued} camera(s)`);
      const rtRescue = await retriangulateAllRegistered(
        device,
        state,
        images,
        pairs,
        tightThresh,
        opts.minTriangAngleDeg,
      );
      totalAdded += rtRescue.added;
    }
  }

  let regAfterPrune = 0;
  for (let i = 0; i < state.numImages; i++) {
    if (state.registered[i]) regAfterPrune += 1;
  }
  const needsBa3 =
    covisAfterBa2.demoted > 0 ||
    finalDemoted > 0 ||
    mvScaleAfterBa2.demoted > 0 ||
    postBa2AddedSignificant ||
    lowParKilled > Math.max(50, Math.floor(state.pointCount * 0.05));
  if (needsBa3 && regAfterPrune >= 3) {
    const tBa3 = now();
    const gauge3 = buildGauge(state, activeAnchorIdx);
    const ba3Iters =
      covisAfterBa2.demoted > 0 || finalDemoted > 0 || mvScaleAfterBa2.demoted > 0
        ? 15
        : 8;
    let preBa3R: Float64Array | null = null;
    let preBa3T: Float64Array | null = null;
    let preBa3Params: Float64Array | null = null;
    let preBa3Xyz: Float64Array | null = null;
    const preBa3Focals = new Float64Array(state.numCameras);
    if (effectiveRefineExtra) {
      preBa3R = new Float64Array(state.rotation);
      preBa3T = new Float64Array(state.translation);
      preBa3Params = new Float64Array(state.cameraParams);
      preBa3Xyz = new Float64Array(state.xyz);
      for (let c = 0; c < state.numCameras; c++) {
        preBa3Focals[c] = getCameraFxFyCxCy(state.cameraParams, c, state.cameraModel[c])[0];
      }
    }
    const ba3 = await runBaPass(device, state, gauge3, {
      refineFocalLength: true,
      refinePrincipalPoint: false,
      refineExtraParams: effectiveRefineExtra,
      maxIterations: ba3Iters,
      functionTolerance: 1e-5,
      gradientTolerance: 1e-4,
    });
    if (
      effectiveRefineExtra &&
      (!ba3 || hasExcessiveDistortionOrFocalRunaway(state, preBa3Focals, 0.65))
    ) {
      if (preBa3R && preBa3T && preBa3Params && preBa3Xyz) {
        state.rotation.set(preBa3R);
        state.translation.set(preBa3T);
        state.cameraParams.set(preBa3Params);
        state.xyz.set(preBa3Xyz);
        state.raysDirty = true;
      }
      effectiveRefineExtra = false;
      log('[FastMap] BA3 distortion/focal runaway detected — retrying without radial distortion refinement', 'warn');
      await runBaPass(device, state, gauge3, {
        refineFocalLength: true,
        refinePrincipalPoint: false,
        refineExtraParams: false,
        maxIterations: ba3Iters,
        functionTolerance: 1e-5,
        gradientTolerance: 1e-4,
      });
    }
    stageMs.g4Ba3 = now() - tBa3;
    finalMetrics = pruneAndComputeReprojStats(state, tightThresh, true);
    const covisFinal = enforceCovisibilityComponent(state, activeAnchorIdx, minSharedMultiView);
    activeAnchorIdx = covisFinal.anchorIdx;
    const mvScaleFinal = enforceMultiViewScaleComponent(state, activeAnchorIdx, minSharedMultiView);
    activeAnchorIdx = mvScaleFinal.anchorIdx;
    if (covisFinal.demoted > 0 || mvScaleFinal.demoted > 0) {
      finalMetrics = pruneAndComputeReprojStats(state, tightThresh, true);
    }
  } else if (rtPostBa2.added > 0 || lowParKilled > 0 || covisAfterBa2.demoted > 0 || finalDemoted > 0 || mvScaleAfterBa2.demoted > 0) {
    stageMs.g4Ba3 = 0;
    finalMetrics = pruneAndComputeReprojStats(state, tightThresh, true);
  } else {
    stageMs.g4Ba3 = 0;
  }
  stageMs.g4 = now() - tG4;

  // --- Quality Gate, Secondary Models & Pack ---
  progress(5, 6, 'FastMap: Quality gate & packing');
  const covisCheck = enforceCovisibilityComponent(state, activeAnchorIdx, minSharedMultiView);
  const mvScaleCheck = enforceMultiViewScaleComponent(state, covisCheck.anchorIdx, minSharedMultiView);
  if (covisCheck.demoted > 0 || mvScaleCheck.demoted > 0) {
    finalMetrics = pruneAndComputeReprojStats(state, tightThresh, true);
  }
  const agreement = computePoseGraphAgreement(state, edges);
  const packed = packSerializedOutput(state, images);
  const selfCalDistortion = extractSelfCalDistortion(state, camMeta);

  const usedRegCam = new Uint8Array(state.numCameras);
  for (let i = 0; i < state.numImages; i++) {
    if (state.registered[i]) usedRegCam[state.imageCamera[i]] = 1;
  }
  let hasBogusIntrinsics = false;
  for (let c = 0; c < state.numCameras; c++) {
    if (!usedRegCam[c]) continue;
    if (
      hasBogusCameraParams(
        state.cameraParams,
        c,
        state.cameraModel[c],
        state.cameraWidth[c],
        state.cameraHeight[c],
        0.25,
        5.0,
        0.75,
      )
    ) {
      hasBogusIntrinsics = true;
      break;
    }
  }

  // Reconstruct clean secondary components (>= 6 unregistered images) at depth 1
  // only when the primary model can pass the quality gate (avoid wasted GPU runs).
  const secondaryModels: SerializedSecondaryModel[] = [];
  let secondaryRegistered = 0;
  if (allowSecondary) {
    const primaryPreGate = evaluateGlobalSfmQualityGate({
      registered: packed.registeredCount,
      largestComponent,
      totalImages: images.length,
      totalRegisteredWithSecondary: images.length,
      points3D: packed.points.vcount.length,
      medianReprojPx: finalMetrics.medianPx,
      meanReprojPx: finalMetrics.meanPx,
      allFinite: finalMetrics.allFinite,
      covisComponents: covisCheck.components.length,
      medianEdgeRotErrDeg: agreement.medianEdgeRotErrDeg,
      edgeAgreementFrac: agreement.edgeAgreementFrac,
      checkedEdges: agreement.checkedEdges,
      reprojScaleFactor: effDetectScaleFactor,
      multiViewScaleComponents: mvScaleCheck.multiCamComponents,
      hasBogusIntrinsics,
      wideBaselineChecked: agreement.wideBaselineChecked,
      baselineAgreementFrac: agreement.baselineAgreementFrac,
    });
    if (!primaryPreGate.accepted) {
      const stats: GlobalSfmStats = {
        registered: packed.registeredCount,
        largestComponent,
        points3D: packed.points.vcount.length,
        medianReprojPx: finalMetrics.medianPx,
        meanReprojPx: finalMetrics.meanPx,
        focalScale,
        stageMs,
      };
      log(`[FastMap] Rejected: ${primaryPreGate.reason}`, 'warn');
      return {
        accepted: false,
        rejectReason: primaryPreGate.reason,
        result: emptyResult(primaryPreGate.reason ?? 'Quality gate failed'),
        stats,
      };
    }
    const unregGlobalToSub = new Int32Array(images.length).fill(-1);
    const unregSubToGlobal: number[] = [];
    for (let i = 0; i < images.length; i++) {
      if (!state.registered[i]) {
        unregGlobalToSub[i] = unregSubToGlobal.length;
        unregSubToGlobal.push(i);
      }
    }
    if (unregSubToGlobal.length >= 6) {
      const subPairsRaw: Array<{ idxA: number; idxB: number; pair: GlobalSfmPairInput }> = [];
      for (const p of pairs) {
        const sA = unregGlobalToSub[p.idxA];
        const sB = unregGlobalToSub[p.idxB];
        if (sA >= 0 && sB >= 0 && sA !== sB) {
          subPairsRaw.push({ idxA: sA, idxB: sB, pair: p });
        }
      }
      const subComps = extractConnectedComponents(unregSubToGlobal.length, subPairsRaw).filter(
        (comp) => comp.length >= 6,
      );
      for (let ci = 0; ci < Math.min(4, subComps.length); ci++) {
        const comp = subComps[ci];
        const compToLocal = new Int32Array(unregSubToGlobal.length).fill(-1);
        const compImages: GlobalSfmImageInput[] = [];
        for (let l = 0; l < comp.length; l++) {
          const origIdx = unregSubToGlobal[comp[l]];
          compToLocal[comp[l]] = l;
          compImages.push(images[origIdx]);
        }
        const compPairs: GlobalSfmPairInput[] = [];
        for (const sp of subPairsRaw) {
          const lA = compToLocal[sp.idxA];
          const lB = compToLocal[sp.idxB];
          if (lA >= 0 && lB >= 0 && lA !== lB) {
            compPairs.push({ ...sp.pair, idxA: lA, idxB: lB });
          }
        }
        if (compPairs.length < 3) continue;
        const subRes = await runGlobalSfmInternal(device, compImages, compPairs, {
          ...opts,
          onLog: undefined,
          onProgress: undefined,
        }, false);
        if (subRes.accepted && subRes.result.cameras.length >= 6) {
          secondaryRegistered += subRes.result.cameras.length;
          secondaryModels.push({
            name: `Component ${secondaryModels.length + 2}`,
            cameras: subRes.result.cameras,
            points: subRes.result.points,
            componentImageUuids: compImages.map((img) => img.uuid),
            summary: subRes.result.summary,
          });
        }
      }
    }
  }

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
    totalRegisteredWithSecondary: stats.registered + secondaryRegistered,
    points3D: stats.points3D,
    medianReprojPx: stats.medianReprojPx,
    meanReprojPx: stats.meanReprojPx,
    allFinite: finalMetrics.allFinite,
    covisComponents: covisCheck.components.length,
    medianEdgeRotErrDeg: agreement.medianEdgeRotErrDeg,
    edgeAgreementFrac: agreement.edgeAgreementFrac,
    checkedEdges: agreement.checkedEdges,
    reprojScaleFactor: effDetectScaleFactor,
    multiViewScaleComponents: mvScaleCheck.multiCamComponents,
    hasBogusIntrinsics,
    wideBaselineChecked: agreement.wideBaselineChecked,
    baselineAgreementFrac: agreement.baselineAgreementFrac,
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

  const secSuffix =
    secondaryModels.length > 0
      ? `, +${secondaryModels.length} secondary (${secondaryRegistered} cams, ${stats.registered + secondaryRegistered}/${images.length} total)`
      : '';
  log(
    `[FastMap] Accepted: ${stats.registered}/${images.length} cams (${state.numCameras} shared), ${stats.points3D} pts (+${totalAdded} retri, -${lowParKilled} low-par), median=${stats.medianReprojPx.toFixed(2)}px, mean=${stats.meanReprojPx.toFixed(2)}px, edgeMed=${agreement.medianEdgeRotErrDeg.toFixed(2)}°${secSuffix}`,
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
        ...(progCamLogs.length > 0 ? { progCamLogs } : {}),
        stageMs,
      },
      secondaryModels,
    },
    stats,
  };
}
