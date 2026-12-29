import type { SfmSessionLayer } from '../store/core/sceneLayers';
import type { VfsPath, WritableVfsOverlay } from '../vfs/types';
import { buildColmapFromWebSfm, computeMeanReprojectionError } from './commit';
import type { SfmBaseSnapshot } from './extend';
import type { PreparedSfmPhoto } from './inputs';
import type { FeatureMeta, SfmFeatureStore } from './sfmFeatureStore';
import type { SerializedReconstructResult, SerializedSfmCamera } from './sfmReconstructProtocol';
import { featureRecordToKeypointSet } from './siftParse';
import type {
  SfmBakedCopyInfo,
  SfmCommitResult,
  SfmPairMatchRecord,
  SfmPreparedPhotoRef,
  SfmSecondaryModelPayload,
  SfmSecondaryModelSummary,
  SfmSettings,
  SfmSolvedCamera,
  SfmSolvedDistortion,
  SfmSolvedPoint,
} from './types';

interface SelfCalDistortionRow {
  readonly sensorId?: string | number | null;
  readonly cameraGroupKey?: string;
  readonly imageUuid?: string;
  readonly full?: boolean;
  readonly fisheye?: boolean;
  readonly k1?: number;
  readonly k2?: number;
  readonly k3?: number;
  readonly p1?: number;
  readonly p2?: number;
}

function finiteOrUndefined(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function toStandaloneUint8(view: Uint8Array): Uint8Array {
  if (
    view.buffer instanceof ArrayBuffer &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength
  ) {
    return view;
  }
  return view.slice();
}

/**
 * Safely extract Brown-Conrady distortion terms from WebSfM's `summary.selfCalDistortion`.
 * Matches `selfCalFold.js`'s `distortionSummary()` shape:
 * - per-image entries carry `{ sensorId: null, imageUuid, full: true, k1, k2, k3, p1, p2 }`
 * - per-sensor entries carry `{ sensorId, full: true, k1, k2, k3, p1, p2 }`
 */
export function extractSolvedDistortion(
  summary: Record<string, unknown> | null,
  cameraUuid: string,
  sensorId: string | number | null,
  cameraGroupKey?: string,
): SfmSolvedDistortion | null {
  const rows = summary?.selfCalDistortion;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const typed = rows as readonly SelfCalDistortionRow[];
  const row =
    typed.find((entry) => entry.imageUuid === cameraUuid) ??
    (cameraGroupKey !== undefined
      ? typed.find((entry) => entry.cameraGroupKey === cameraGroupKey)
      : undefined) ??
    (sensorId !== null && sensorId !== undefined
      ? typed.find((entry) => entry.sensorId === sensorId && entry.cameraGroupKey === undefined)
      : undefined);

  if (!row || row.fisheye) return null;

  const k1 = finiteOrUndefined(row.k1);
  const k2 = finiteOrUndefined(row.k2);
  const k3 = finiteOrUndefined(row.k3);
  const p1 = finiteOrUndefined(row.p1);
  const p2 = finiteOrUndefined(row.p2);

  if (
    (k1 ?? 0) === 0 &&
    (k2 ?? 0) === 0 &&
    (k3 ?? 0) === 0 &&
    (p1 ?? 0) === 0 &&
    (p2 ?? 0) === 0
  ) {
    return null;
  }

  return {
    ...(k1 !== undefined ? { k1 } : {}),
    ...(k2 !== undefined ? { k2 } : {}),
    ...(k3 !== undefined ? { k3 } : {}),
    ...(p1 !== undefined ? { p1 } : {}),
    ...(p2 !== undefined ? { p2 } : {}),
  };
}

export function mapSerializedCamera(
  cam: SerializedSfmCamera,
  metaByUuid: ReadonlyMap<string, PreparedSfmPhoto>,
  summary: Record<string, unknown> | null,
  featureMetaByUuid?: ReadonlyMap<string, { width: number; height: number }>,
): SfmSolvedCamera {
  const photo = metaByUuid.get(cam.uuid);
  const featureMeta = featureMetaByUuid?.get(cam.uuid);
  const sensorId = photo?.sensorId ?? null;
  const width =
    photo && photo.width > 0
      ? photo.width
      : featureMeta && featureMeta.width > 0
        ? featureMeta.width
        : Math.round(cam.K.cx * 2 + 1);
  const height =
    photo && photo.height > 0
      ? photo.height
      : featureMeta && featureMeta.height > 0
        ? featureMeta.height
        : Math.round(cam.K.cy * 2 + 1);
  return {
    uuid: cam.uuid,
    width,
    height,
    R: cam.R,
    t: cam.t,
    K: cam.K,
    distortion: extractSolvedDistortion(summary, cam.uuid, sensorId, photo?.sensorGroupKey),
    groupKey: photo?.sensorGroupKey,
  };
}

export function mapSerializedPoints(
  result: Pick<SerializedReconstructResult, 'points'>,
  cameraByUuid?: ReadonlyMap<string, SfmSolvedCamera>,
  rawKeypointsByUuid?: ReadonlyMap<string, Float32Array>,
): SfmSolvedPoint[] {
  const cols = result.points;
  const n = cols.vcount.length;
  const out: SfmSolvedPoint[] = new Array(n);
  let slot = 0;

  for (let i = 0; i < n; i++) {
    const viewCount = cols.vcount[i];
    const views: SfmSolvedPoint['views'][number][] = new Array(viewCount);
    for (let v = 0; v < viewCount; v++) {
      const s = slot++;
      views[v] = {
        uuid: cols.viewUuids[cols.vcam[s]] ?? '',
        featureIdx: cols.vkp[s],
        x: cols.vx ? cols.vx[s] : Number.NaN,
        y: cols.vy ? cols.vy[s] : Number.NaN,
      };
    }

    const hasColor = cols.col !== null && (!cols.colorMask || cols.colorMask[i] === 1);
    const rgb: readonly [number, number, number] =
      hasColor && cols.col
        ? [cols.col[i * 3], cols.col[i * 3 + 1], cols.col[i * 3 + 2]]
        : [200, 200, 200];

    const xyz: readonly [number, number, number] = [
      cols.pos[i * 3],
      cols.pos[i * 3 + 1],
      cols.pos[i * 3 + 2],
    ];
    out[i] = {
      xyz,
      rgb,
      error: cameraByUuid
        ? computeMeanReprojectionError(xyz, views, cameraByUuid, rawKeypointsByUuid)
        : 0,
      views,
    };
  }

  return out;
}

export function mapSecondaryModelPayloads(
  result: SerializedReconstructResult,
  metaByUuid: ReadonlyMap<string, PreparedSfmPhoto>,
  uuidToPath: ReadonlyMap<string, VfsPath>,
  featureMetaByUuid?: ReadonlyMap<string, { width: number; height: number }>,
  rawKeypointsByUuid?: ReadonlyMap<string, Float32Array>,
): {
  summaries: SfmSecondaryModelSummary[];
  payloads: SfmSecondaryModelPayload[];
} {
  const summaries: SfmSecondaryModelSummary[] = [];
  const payloads: SfmSecondaryModelPayload[] = [];
  for (let index = 0; index < result.secondaryModels.length; index++) {
    const model = result.secondaryModels[index];
    const imagePaths: VfsPath[] = [];
    for (const cam of model.cameras) {
      const path = uuidToPath.get(cam.uuid);
      if (path) imagePaths.push(path);
    }
    const summary: SfmSecondaryModelSummary = {
      index,
      cameraCount: model.cameras.length,
      pointCount: model.points.vcount.length,
      imagePaths,
    };
    const modelSummary = model.summary ?? null;
    const solvedCameras = model.cameras.map((cam) =>
      mapSerializedCamera(cam, metaByUuid, modelSummary, featureMetaByUuid),
    );
    const camByUuid = new Map(solvedCameras.map((c) => [c.uuid, c]));
    const solvedPoints = mapSerializedPoints(model, camByUuid, rawKeypointsByUuid);
    summaries.push(summary);
    payloads.push({
      summary,
      solvedCameras,
      solvedPoints,
    });
  }
  return { summaries, payloads };
}

export interface WebSfmAssemblyInputs {
  readonly preparedPhotos: readonly PreparedSfmPhoto[];
  readonly sensors: ReadonlyMap<number, { readonly sensor: unknown }>;
  readonly featureStore: SfmFeatureStore;
  readonly verifiedMatches: readonly SfmPairMatchRecord[];
  readonly concurrency: number;
  readonly signal: AbortSignal;
}

export interface AssembledWebSfmPayload {
  readonly webSfmImages: Record<string, unknown>[];
  readonly webSfmPairs: Record<string, unknown>[];
  readonly rawKeypointsByUuid: Map<string, Float32Array>;
}

/**
 * Concurrently assemble `webSfmImages` and `webSfmPairs` with ownership stripping
 * so descriptor and RGB buffers live in standalone ArrayBuffers ready for zero-copy transfer.
 */
export async function assembleWebSfmInputs(
  params: WebSfmAssemblyInputs,
): Promise<AssembledWebSfmPayload> {
  const { preparedPhotos, sensors, featureStore, verifiedMatches, concurrency, signal } = params;
  const totalPhotos = preparedPhotos.length;
  const rawKeypointsByUuid = new Map<string, Float32Array>();
  const webSfmImages = new Array<Record<string, unknown>>(totalPhotos);
  let assembleCursor = 0;
  const assembleConcurrency = Math.max(1, Math.min(concurrency, totalPhotos));

  await Promise.all(
    Array.from({ length: assembleConcurrency }, async () => {
      for (;;) {
        signal.throwIfAborted();
        const idx = assembleCursor++;
        if (idx >= totalPhotos) return;
        const photo = preparedPhotos[idx];
        const { kpSource, loadedDesc, fullFeature } = await featureStore.takeForAssembly(photo.uuid);
        let descU8: Uint8Array | null = null;
        if (fullFeature) {
          descU8 = toStandaloneUint8(fullFeature.descriptorsU8);
        } else if (loadedDesc?.desc instanceof Uint8Array) {
          const feat = loadedDesc.desc;
          descU8 =
            loadedDesc.owned &&
            feat.buffer instanceof ArrayBuffer &&
            feat.byteOffset === 0 &&
            feat.byteLength === feat.buffer.byteLength
              ? feat
              : toStandaloneUint8(feat);
        }

        if (kpSource) {
          rawKeypointsByUuid.set(photo.uuid, kpSource.xyScaleRespAngle);
        }
        const standaloneRgb =
          kpSource && kpSource.count > 0 && kpSource.rgb.length === kpSource.count * 3
            ? toStandaloneUint8(kpSource.rgb)
            : null;
        const kp = kpSource
          ? featureRecordToKeypointSet({
              width: kpSource.width,
              height: kpSource.height,
              detectScale: kpSource.detectScale,
              count: kpSource.count,
              xyScaleRespAngle: kpSource.xyScaleRespAngle,
              rgb: standaloneRgb ?? new Uint8Array(0),
              descriptorsU8: new Uint8Array(0),
            })
          : {
              n: 0,
              xy: new Float64Array(0),
              scale: null,
              rgb: null,
              hasColor: null,
            };
        webSfmImages[idx] = {
          uuid: photo.uuid,
          name: photo.registeredName,
          kpStatus: 'done',
          kp,
          descU8,
          detectScale: kpSource?.detectScale ?? featureStore.getFeatureMeta(photo.uuid)?.detectScale ?? 1,
          meta: photo.metadata,
          sensorId: photo.sensorId,
          sensor: sensors.get(photo.sensorId)?.sensor ?? photo.sensor,
        };
      }
    }),
  );

  const webSfmPairs = verifiedMatches
    .filter(
      (m) =>
        m.inlierCount > 0 &&
        m.F !== null &&
        m.F.length === 9 &&
        m.F.every(Number.isFinite),
    )
    .map((m) => ({
      idA: m.idA,
      idB: m.idB,
      F: [
        [m.F![0], m.F![1], m.F![2]],
        [m.F![3], m.F![4], m.F![5]],
        [m.F![6], m.F![7], m.F![8]],
      ],
      matches: m.inliers,
      inlierCount: m.inlierCount,
      status: 'done',
      ...(m.weak ? { weak: true } : {}),
    }));

  return { webSfmImages, webSfmPairs, rawKeypointsByUuid };
}

export interface BuildSfmSessionResultParams {
  readonly rawResult: SerializedReconstructResult;
  readonly preparedPhotos: readonly PreparedSfmPhoto[];
  readonly metaByUuid: ReadonlyMap<string, PreparedSfmPhoto>;
  readonly uuidToPath: ReadonlyMap<string, VfsPath>;
  readonly pathToUuid: ReadonlyMap<VfsPath, string>;
  readonly sensorIdByGroupKey: ReadonlyMap<string, number>;
  readonly featureMetaByUuid: ReadonlyMap<string, FeatureMeta>;
  readonly rawKeypointsByUuid: ReadonlyMap<string, Float32Array>;
  readonly opfsDirectoryName: string | null;
  readonly fingerprint: string;
  readonly settings: SfmSettings;
  readonly overlay: WritableVfsOverlay;
  readonly signal: AbortSignal;
}

export interface BuiltSfmSessionResult {
  readonly commit: SfmCommitResult;
  readonly sessionLayer: SfmSessionLayer;
  readonly secondaryModels: SfmSecondaryModelSummary[];
  readonly secondaryModelPayloads: SfmSecondaryModelPayload[];
  readonly bakedCopies: SfmBakedCopyInfo[];
  readonly preparedPhotoRefs: SfmPreparedPhotoRef[];
}

export async function buildSfmSessionResult(
  params: BuildSfmSessionResultParams,
): Promise<BuiltSfmSessionResult> {
  const {
    rawResult,
    preparedPhotos,
    metaByUuid,
    uuidToPath,
    pathToUuid,
    sensorIdByGroupKey,
    featureMetaByUuid,
    rawKeypointsByUuid,
    opfsDirectoryName,
    fingerprint,
    settings,
    overlay,
    signal,
  } = params;

  const solvedCameras = rawResult.cameras.map((cam) =>
    mapSerializedCamera(cam, metaByUuid, rawResult.summary, featureMetaByUuid),
  );
  const camByUuid = new Map(solvedCameras.map((cam) => [cam.uuid, cam]));
  const solvedPoints = mapSerializedPoints(rawResult, camByUuid, rawKeypointsByUuid);

  const preparedPhotoRefs: SfmPreparedPhotoRef[] = preparedPhotos.map((p) => ({
    uuid: p.uuid,
    path: p.path,
    registeredName: p.registeredName,
  }));

  const bakedCopies: SfmBakedCopyInfo[] = preparedPhotos
    .filter((p) => p.wasBaked)
    .map((p) => ({
      path: p.path,
      effectivePath: p.effectivePath,
      effectiveName: p.registeredName,
      width: p.width,
      height: p.height,
      originalOrientation: p.orientation,
      rawExifMetadata: p.metadata,
    }));

  const commit = await buildColmapFromWebSfm({
    solvedCameras,
    solvedPoints,
    photos: preparedPhotoRefs,
    rawKeypointsByUuid,
    lensModel: settings.lensModel,
    overlay,
    signal,
  });

  const { summaries: secondaryModels, payloads: secondaryModelPayloads } =
    mapSecondaryModelPayloads(
      rawResult,
      metaByUuid,
      uuidToPath,
      featureMetaByUuid,
      rawKeypointsByUuid,
    );
  const baseSnapshot: SfmBaseSnapshot = {
    cameras: rawResult.cameras,
    points: rawResult.points,
    summary: rawResult.summary,
    calibration: null,
  };

  const hasPixels =
    rawResult.points.vx !== null &&
    rawResult.points.vy !== null &&
    rawResult.points.vx.length > 0;

  const sessionLayer: SfmSessionLayer = {
    opfsDirectoryName,
    detectSettingsFingerprint: fingerprint,
    settings,
    uuidToPath,
    pathToUuid,
    baseSnapshot,
    secondaryModels,
    sensorIdByGroupKey,
    extendable: rawResult.cameras.length >= 2 && hasPixels,
    nonExtendableReason:
      rawResult.cameras.length < 2
        ? 'Fewer than two cameras registered.'
        : !hasPixels
          ? 'Sparse model did not retain image observations.'
          : undefined,
  };

  return {
    commit,
    sessionLayer,
    secondaryModels,
    secondaryModelPayloads,
    bakedCopies,
    preparedPhotoRefs,
  };
}
