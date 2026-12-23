import {
  CameraModelId,
  UNMATCHED_POINT3D_ID,
  type Image,
} from '../../types/colmap';
import { packColmapParams } from './cameraModels';
import {
  buildCorrespondenceGraph,
  buildVerifiedPairsFromTracks,
} from './correspondenceGraph';
import type { KeystoneWorkerRequest, KeystoneWorkerResponse } from './keystone.worker';
import { runKeystoneRounds } from './refiner';
import {
  CAMERA_PARAM_STRIDE,
  resolveKeystoneOptions,
  type KeystoneDatasetInput,
  type KeystoneInputImage,
  type KeystoneResult,
  type KeystoneSceneState,
  type KeystoneSerializedState,
  type KeystoneVerifiedPair,
  type RunKeystoneInput,
} from './types';

function quatToRotationRowMajor(
  q: readonly [number, number, number, number],
  out: Float64Array,
  offset: number,
): boolean {
  const [qw, qx, qy, qz] = q;
  const norm = Math.hypot(qw, qx, qy, qz);
  if (!(norm > 1e-12) || !Number.isFinite(norm)) return false;
  const w = qw / norm;
  const x = qx / norm;
  const y = qy / norm;
  const z = qz / norm;

  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;

  out[offset] = 1 - 2 * (yy + zz);
  out[offset + 1] = 2 * (xy - wz);
  out[offset + 2] = 2 * (xz + wy);
  out[offset + 3] = 2 * (xy + wz);
  out[offset + 4] = 1 - 2 * (xx + zz);
  out[offset + 5] = 2 * (yz - wx);
  out[offset + 6] = 2 * (xz - wy);
  out[offset + 7] = 2 * (yz + wx);
  out[offset + 8] = 1 - 2 * (xx + yy);
  return true;
}

function isValidPose(img: Image): boolean {
  for (let i = 0; i < 4; i++) {
    if (!Number.isFinite(img.qvec[i])) return false;
  }
  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(img.tvec[i])) return false;
  }
  return Math.hypot(img.qvec[0], img.qvec[1], img.qvec[2], img.qvec[3]) > 1e-12;
}

/**
 * Convert a `KeystoneDatasetInput` (`Reconstruction` or extended dataset with
 * optional pre-verified pairs) into the flat SoA `KeystoneSerializedState`.
 */
export function buildKeystoneStateFromDataset(
  dataset: KeystoneDatasetInput,
  imagesMeta: readonly KeystoneInputImage[],
  pixelCenterOffset = 0.5,
): KeystoneSerializedState {
  // 1. Pack cameras.
  const camEntries = [...dataset.cameras.values()].sort((a, b) => a.cameraId - b.cameraId);
  const numCameras = camEntries.length;
  const camIdToIdx = new Map<number, number>();
  const cameraIds = new Int32Array(numCameras);
  const cameraModel = new Uint8Array(numCameras);
  const cameraColmapModelId = new Int32Array(numCameras);
  const cameraWidth = new Int32Array(numCameras);
  const cameraHeight = new Int32Array(numCameras);
  const cameraParams = new Float64Array(numCameras * CAMERA_PARAM_STRIDE);

  for (let c = 0; c < numCameras; c++) {
    const cam = camEntries[c];
    camIdToIdx.set(cam.cameraId, c);
    cameraIds[c] = cam.cameraId;
    cameraColmapModelId[c] = cam.modelId;
    cameraWidth[c] = cam.width;
    cameraHeight[c] = cam.height;
    cameraModel[c] = packColmapParams(
      cam.modelId,
      cam.params,
      cam.width,
      cam.height,
      cameraParams,
      c * CAMERA_PARAM_STRIDE,
    );
  }
  const initialParams = cameraParams.slice();

  // 2. Pack images (both posed from dataset.images and any unposed from imagesMeta).
  const metaByName = new Map<string, KeystoneInputImage>();
  for (const m of imagesMeta) metaByName.set(m.name, m);

  const imgEntries = [...dataset.images.values()].sort((a, b) => a.imageId - b.imageId);
  const existingNames = new Set(imgEntries.map((i) => i.name));
  const extraUnposed: KeystoneInputImage[] = [];
  for (const m of imagesMeta) {
    if (!existingNames.has(m.name)) extraUnposed.push(m);
  }

  const numImages = imgEntries.length + extraUnposed.length;
  const imageIds = new Int32Array(numImages);
  const imageNames: string[] = new Array(numImages);
  const imageUuids: string[] = new Array(numImages);
  const imageCamera = new Int32Array(numImages);
  const registered = new Uint8Array(numImages);
  const rotation = new Float64Array(numImages * 9);
  const translation = new Float64Array(numImages * 3);
  const imageOffset = new Int32Array(numImages + 1);

  const imgIdToIdx = new Map<number, number>();
  const uuidToImgIdx = new Map<string, number>();

  let totalKp = 0;
  for (let i = 0; i < imgEntries.length; i++) {
    const img = imgEntries[i];
    imgIdToIdx.set(img.imageId, i);
    const meta = metaByName.get(img.name);
    imageIds[i] = img.imageId;
    imageNames[i] = img.name;
    const uuid = meta?.uuid ?? img.name;
    imageUuids[i] = uuid;
    uuidToImgIdx.set(uuid, i);
    uuidToImgIdx.set(img.name, i);

    const camIdx = camIdToIdx.get(img.cameraId) ?? 0;
    imageCamera[i] = camIdx;

    if (isValidPose(img) && quatToRotationRowMajor(img.qvec, rotation, i * 9)) {
      registered[i] = 1;
      translation[i * 3] = img.tvec[0];
      translation[i * 3 + 1] = img.tvec[1];
      translation[i * 3 + 2] = img.tvec[2];
    }

    const feat = dataset.featuresByImageId?.get(img.imageId);
    const kpCount = img.points2D.length > 0 ? img.points2D.length : (feat?.count ?? 0);
    imageOffset[i] = totalKp;
    totalKp += kpCount;
  }

  let nextSyntheticId = imgEntries.length > 0 ? imgEntries[imgEntries.length - 1].imageId + 1 : 1;
  for (let e = 0; e < extraUnposed.length; e++) {
    const i = imgEntries.length + e;
    const meta = extraUnposed[e];
    const id = meta.imageId ?? nextSyntheticId++;
    imageIds[i] = id;
    imgIdToIdx.set(id, i);
    imageNames[i] = meta.name;
    const uuid = meta.uuid ?? meta.name;
    imageUuids[i] = uuid;
    uuidToImgIdx.set(uuid, i);
    uuidToImgIdx.set(meta.name, i);
    imageCamera[i] = (meta.cameraId !== undefined ? camIdToIdx.get(meta.cameraId) : undefined) ?? 0;
    registered[i] = 0;
    imageOffset[i] = totalKp;
    const feat = dataset.featuresByImageId?.get(id);
    totalKp += feat?.count ?? 0;
  }
  imageOffset[numImages] = totalKp;

  // 3. Pack keypoints.
  const xy = new Float64Array(totalKp * 2);
  const imageOf = new Int32Array(totalKp);
  const pointOf = new Int32Array(totalKp).fill(-1);

  for (let i = 0; i < imgEntries.length; i++) {
    const img = imgEntries[i];
    const off = imageOffset[i];
    const len = imageOffset[i + 1] - off;
    if (img.points2D.length > 0) {
      for (let k = 0; k < len; k++) {
        const g = off + k;
        xy[g * 2] = img.points2D[k].xy[0];
        xy[g * 2 + 1] = img.points2D[k].xy[1];
        imageOf[g] = i;
      }
    } else {
      const feat = dataset.featuresByImageId?.get(img.imageId);
      if (feat) {
        for (let k = 0; k < len; k++) {
          const g = off + k;
          xy[g * 2] = feat.xyScaleRespAngle[k * 5] + pixelCenterOffset;
          xy[g * 2 + 1] = feat.xyScaleRespAngle[k * 5 + 1] + pixelCenterOffset;
          imageOf[g] = i;
        }
      }
    }
  }
  for (let e = 0; e < extraUnposed.length; e++) {
    const i = imgEntries.length + e;
    const off = imageOffset[i];
    const len = imageOffset[i + 1] - off;
    const feat = dataset.featuresByImageId?.get(imageIds[i]);
    if (feat) {
      for (let k = 0; k < len; k++) {
        const g = off + k;
        xy[g * 2] = feat.xyScaleRespAngle[k * 5] + pixelCenterOffset;
        xy[g * 2 + 1] = feat.xyScaleRespAngle[k * 5 + 1] + pixelCenterOffset;
        imageOf[g] = i;
      }
    }
  }

  // 4. Pack 3D points & reciprocal track links.
  const ptsEntries = dataset.points3D ? [...dataset.points3D.values()] : [];
  const pointCount = ptsEntries.length;
  const cap = Math.max(64, pointCount);
  const xyz = new Float64Array(cap * 3);
  const rgb = new Uint8Array(cap * 3);
  const hasColor = new Uint8Array(cap);
  const alive = new Uint8Array(cap);

  for (let p = 0; p < pointCount; p++) {
    const pt = ptsEntries[p];
    xyz[p * 3] = pt.xyz[0];
    xyz[p * 3 + 1] = pt.xyz[1];
    xyz[p * 3 + 2] = pt.xyz[2];
    rgb[p * 3] = pt.rgb[0];
    rgb[p * 3 + 1] = pt.rgb[1];
    rgb[p * 3 + 2] = pt.rgb[2];
    hasColor[p] = 1;
    alive[p] = 1;

    if (pt.track.length > 0) {
      for (const el of pt.track) {
        const iIdx = imgIdToIdx.get(el.imageId);
        if (iIdx === undefined) continue;
        const off = imageOffset[iIdx];
        const len = imageOffset[iIdx + 1] - off;
        if (el.point2DIdx >= 0 && el.point2DIdx < len) {
          pointOf[off + el.point2DIdx] = p;
        }
      }
    }
  }

  // If points3D didn't have populated tracks, rebuild from Image.points2D.point3DId.
  const p3dIdToIdx = new Map<bigint, number>();
  for (let p = 0; p < pointCount; p++) p3dIdToIdx.set(ptsEntries[p].point3DId, p);
  for (let i = 0; i < imgEntries.length; i++) {
    const img = imgEntries[i];
    const off = imageOffset[i];
    for (let k = 0; k < img.points2D.length; k++) {
      const pid = img.points2D[k].point3DId;
      if (pid === UNMATCHED_POINT3D_ID) continue;
      if (pointOf[off + k] >= 0) continue;
      const pIdx = p3dIdToIdx.get(pid);
      if (pIdx !== undefined) pointOf[off + k] = pIdx;
    }
  }

  // 5. Build correspondence graph from explicit verified pairs OR existing 3D tracks.
  let verifiedPairs: KeystoneVerifiedPair[];
  if (dataset.pairs && dataset.pairs.length > 0) {
    verifiedPairs = [];
    for (const pair of dataset.pairs) {
      const iA = uuidToImgIdx.get(pair.idA);
      const iB = uuidToImgIdx.get(pair.idB);
      if (iA === undefined || iB === undefined || iA === iB) continue;
      verifiedPairs.push({
        imageA: iA,
        imageB: iB,
        inliers: pair.inliers,
        planarFallback: false,
      });
    }
  } else {
    verifiedPairs = buildVerifiedPairsFromTracks(
      numImages,
      imageOffset,
      pointCount,
      pointOf,
      imageOf,
      alive,
    );
  }

  const graph = buildCorrespondenceGraph(numImages, imageOffset, verifiedPairs);

  // Ensure default model id isn't dropped from import (strict type hygiene).
  void CameraModelId.PINHOLE;

  return {
    numCameras,
    cameraIds,
    cameraModel,
    cameraColmapModelId,
    cameraWidth,
    cameraHeight,
    cameraParams,
    initialParams,
    numImages,
    imageIds,
    imageNames,
    imageUuids,
    imageCamera,
    registered,
    rotation,
    translation,
    component: graph.component,
    imageOffset,
    numKeypoints: totalKp,
    xy,
    imageOf,
    pointOf,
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
    pixelCenterOffset,
  };
}

function emptyResult(status: 'aborted' | 'rollback', elapsedMs = 0): KeystoneResult {
  return {
    status,
    cameras: [],
    points: {
      pos: new Float64Array(0),
      col: null,
      colorMask: null,
      errors: null,
      viewUuids: [],
      vcount: new Uint32Array(0),
      vcam: new Uint32Array(0),
      vkp: new Uint32Array(0),
      vx: null,
      vy: null,
    },
    report: {
      roundsCompleted: 0,
      initialRegistered: 0,
      finalRegistered: 0,
      initialPoints: 0,
      finalPoints: 0,
      meanReprojErrorPx: 0,
      rolledBack: status === 'rollback',
      elapsedMs,
    },
  };
}

function ownBuffer(view: ArrayBufferView, transfer: Set<ArrayBuffer>): void {
  const buf = view.buffer;
  if (buf instanceof ArrayBuffer && view.byteOffset === 0 && view.byteLength === buf.byteLength) {
    transfer.add(buf);
  }
}

function runInWorker(
  serializedState: KeystoneSerializedState,
  input: RunKeystoneInput,
): Promise<KeystoneResult> {
  return new Promise<KeystoneResult>((resolve, reject) => {
    const worker = new Worker(new URL('./keystone.worker.ts', import.meta.url), {
      type: 'module',
    });
    const reqId = 1;
    let settled = false;

    const cleanup = () => {
      input.signal?.removeEventListener('abort', onAbort);
      try {
        worker.terminate();
      } catch {
        // Ignore terminate errors.
      }
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(emptyResult('aborted'));
    };

    if (input.signal?.aborted) {
      cleanup();
      resolve(emptyResult('aborted'));
      return;
    }
    input.signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<KeystoneWorkerResponse>) => {
      if (settled) return;
      const data = event.data;
      if (!data || data.id !== reqId) return;

      if ('type' in data) {
        if (data.type === 'progress') {
          input.onProgress?.(data.progress);
          return;
        }
        if (data.type === 'snapshot') {
          input.onLiveSnapshot?.(data.snapshot);
          return;
        }
        settled = true;
        cleanup();
        resolve(data.result);
        return;
      }

      settled = true;
      cleanup();
      reject(new Error(data.error));
    };

    worker.onerror = (event: ErrorEvent) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(event?.message || 'Keystone worker crashed.'));
    };

    const transfer = new Set<ArrayBuffer>();
    ownBuffer(serializedState.cameraParams, transfer);
    ownBuffer(serializedState.initialParams, transfer);
    ownBuffer(serializedState.rotation, transfer);
    ownBuffer(serializedState.translation, transfer);
    ownBuffer(serializedState.xy, transfer);
    ownBuffer(serializedState.imageOf, transfer);
    ownBuffer(serializedState.pointOf, transfer);
    ownBuffer(serializedState.corrPtr, transfer);
    ownBuffer(serializedState.corrTarget, transfer);
    ownBuffer(serializedState.pairImages, transfer);
    ownBuffer(serializedState.matchPtr, transfer);
    ownBuffer(serializedState.matchKpA, transfer);
    ownBuffer(serializedState.matchKpB, transfer);
    ownBuffer(serializedState.xyz, transfer);
    ownBuffer(serializedState.rgb, transfer);
    ownBuffer(serializedState.hasColor, transfer);
    ownBuffer(serializedState.alive, transfer);

    const request: KeystoneWorkerRequest = {
      id: reqId,
      type: 'refine',
      state: serializedState,
      options: input.options,
    };
    worker.postMessage(request, [...transfer]);
  });
}

/**
 * Orchestrate Keystone refinement on a COLMAP dataset:
 * 1. Convert existing dataset cameras, keypoints, tracks, and verified pairs
 *    into a compact SoA state (reusing cached OPFS features/matches when provided).
 * 2. Dispatch refinement to `keystone.worker.ts` (off the main thread!) with
 *    transferable TypedArrays, progress callbacks, live viewport snapshots, and
 *    clean `AbortSignal` termination. Falls back to in-process execution when
 *    Web Workers are unavailable (e.g. Node/Vitest environments).
 */
export async function runKeystoneRefinement(input: RunKeystoneInput): Promise<KeystoneResult> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (input.signal?.aborted) {
    return emptyResult('aborted', 0);
  }

  const options = resolveKeystoneOptions(input.options);
  input.onProgress?.({
    phase: 'correspondences',
    round: 0,
    totalRounds: options.numRounds,
    progress: 0,
    message: 'Building correspondence graph…',
  });

  const serializedState = buildKeystoneStateFromDataset(input.dataset, input.images);
  if (input.signal?.aborted) {
    return emptyResult('aborted', (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
  }

  const canUseWorker = typeof Worker === 'function';
  if (canUseWorker) {
    return runInWorker(serializedState, input);
  }

  // In-process fallback (e.g. Node / Vitest without Web Worker polyfill).
  const state: KeystoneSceneState = {
    ...serializedState,
    rays: new Float64Array(serializedState.numKeypoints * 3),
    raysDirty: true,
    maxAngleErrorRad: (options.maxAngleErrorDeg * Math.PI) / 180.0,
    minTriangulationAngleRad: (options.minTriangulationAngleDeg * Math.PI) / 180.0,
    maxReprojectionErrorPx: options.maxReprojectionErrorPx,
  };
  return runKeystoneRounds(state, options, {
    signal: input.signal,
    onProgress: input.onProgress,
    onLiveSnapshot: input.onLiveSnapshot,
  });
}
