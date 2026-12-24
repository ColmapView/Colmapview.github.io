import type { DatasetManager } from '../dataset/DatasetManager';
import { getActiveMediaEntries, type MediaLayer, type SfmSessionLayer } from '../store/sceneLayers';
import { anySignal } from '../utils/abortSignals';
import type { VfsPath, WritableVfsOverlay } from '../vfs/types';
import {
  createSfmCache,
  pairCacheKey,
  readDescriptorsDirectFromOpfs,
  readFeaturesDirectFromOpfs,
} from './cache';
import { buildColmapFromWebSfm, distortNormalizedPoint, distortPixelPoint } from './commit';
import {
  buildExtendBasePayload,
  classifyExtendImages,
  filterExtendPairs,
  validateExtendSession,
} from './extend';
import type { SfmBaseSnapshot } from './extend';
import { createSfmBlobHandoffCache, prepareSfmMediaMetadata } from './inputs';
import type { PreparedSfmPhoto } from './inputs';
import {
  buildEarlyAdjacency,
  extractGpsCoords,
  hasSequentialCaptureOrder,
  planBridgeRepairPairs,
  selectPairs,
  selectStratifiedTrainIndices,
  sortPhotosByName,
} from './pairPlanning';
import { clearSfmPreview, convertLiveSnapshotToPreview, setSfmPreview } from './previewChannel';
import type { SfmCameraDims } from './previewChannel';
import {
  DEFAULT_SFM_SETTINGS,
  computeDetectFingerprint,
  resolveRefineIntrinsics,
} from './settings';
import type { SerializedReconstructResult, SerializedSfmCamera } from './sfm.worker';
import { trainingPhotoBytes } from '../splat/training/photoBudget';
import { DEFAULT_TRAINING_SETTINGS } from '../splat/training/settings';
import { computeTrainingTargetSize } from '../splat/training/trainingCamera';
import {
  SIFT_DESC_LEN,
  SIFT_KP_STRIDE,
  computeDetectScale,
  featureRecordToKeypointSet,
  planPairStrategy,
  sampleImageRowsU8,
} from './siftParse';
import type {
  SfmBakedCopyInfo,
  SfmCommitResult,
  SfmFeatureRecord,
  SfmPairMatchRecord,
  SfmPreparedPhotoRef,
  SfmProgress,
  SfmSecondaryModelPayload,
  SfmSecondaryModelSummary,
  SfmSettings,
  SfmSolvedCamera,
  SfmSolvedDistortion,
  SfmSolvedPoint,
} from './types';
import { createSfmWorkerPool } from './workerPool';
import type {
  LoadedDescriptors,
  MatchPairDescriptor,
  MatchSession,
  RawPairMatchResult,
  SfmWorkerPool,
} from './workerPool';

export { buildColmapFromWebSfm as commitSecondarySfmModel };
export { hasSequentialCaptureOrder, planBridgeRepairPairs };

const DEFAULT_MIN_VERIFIED_INLIERS = 15;
const DEFAULT_MIN_INLIER_RATIO = 0.15;
const BRIDGE_MIN_INLIER_RATIO = 0.10;
const BRIDGE_RATIO_THRESHOLD = 0.85;
const DEFAULT_MAX_KEYPOINTS = 10_000;
const DEFAULT_CONTRAST_THRESHOLD = 0.01;
const DEFAULT_VERIFY_THRESH_PX = 2.0;
const SKIP_HOMOGRAPHY_THRESHOLD = 1e9;
const MATCH_BATCH_FLUSH_PAIRS = 2000;
const MATCH_BATCH_FLUSH_INTERVAL_MS = 15_000;
const KEYPOINTS_RESIDENT_MAX_BYTES = 256 * 1024 * 1024;

interface ResidentKeypoints {
  readonly width: number;
  readonly height: number;
  readonly detectScale: number;
  readonly count: number;
  readonly xyScaleRespAngle: Float32Array;
  readonly rgb: Uint8Array;
}

function estimateKeypointsBytes(kp: Pick<ResidentKeypoints, 'xyScaleRespAngle' | 'rgb'>): number {
  return kp.xyScaleRespAngle.byteLength + kp.rgb.byteLength;
}

function toStandaloneUint8(view: Uint8Array): Uint8Array {
  if (
    view.buffer instanceof ArrayBuffer &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength
  ) {
    return view;
  }
  return view.slice();
}

function getFeatureLruMaxBytes(): number {
  const memGb =
    typeof navigator !== 'undefined'
      ? ((navigator as { deviceMemory?: number }).deviceMemory ?? 0)
      : 0;
  return memGb >= 8 ? 128 * 1024 * 1024 : 64 * 1024 * 1024;
}

function hashStableString(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function computePhotoMaskFingerprint(photo: Pick<PreparedSfmPhoto, 'mask' | 'orientation'>): string {
  const mask = photo.mask;
  if (!mask || mask.role === 'label' || mask.role === 'unknown') return '';
  const payload = [
    mask.kind,
    mask.role,
    mask.invert ? '1' : '0',
    mask.normalization ?? '',
    mask.path ?? '',
    `o=${photo.orientation ?? 1}`,
  ].join('|');
  return hashStableString(payload);
}

export function computeAggregateMaskFingerprint(
  photos: readonly Pick<PreparedSfmPhoto, 'uuid' | 'mask' | 'orientation'>[],
): string {
  const masked: string[] = [];
  for (const photo of photos) {
    const fp = computePhotoMaskFingerprint(photo);
    if (fp) masked.push(`${photo.uuid}:${fp}`);
  }
  if (masked.length === 0) return '';
  masked.sort();
  return hashStableString(masked.join(','));
}

function deterministicPhotoUuid(entry: { path: string }): string {
  return `img-${hashStableString(entry.path)}`;
}

function sanitizeDetectScale(scale: number): number {
  return Number.isFinite(scale) && scale > 0 ? Math.min(1, scale) : 1;
}

function clampVerifyScaleFactor(detectScale: number): number {
  if (!Number.isFinite(detectScale) || !(detectScale > 0) || detectScale >= 1) return 1;
  const raw = 1 / detectScale;
  return raw < 1.05 ? 1 : Math.min(8, raw);
}

function estimateFeatureBytes(feat: SfmFeatureRecord): number {
  return feat.xyScaleRespAngle.byteLength + feat.rgb.byteLength + feat.descriptorsU8.byteLength;
}

function computeMeanReprojectionError(
  xyz: readonly [number, number, number],
  views: SfmSolvedPoint['views'],
  cameraByUuid: ReadonlyMap<string, SfmSolvedCamera>,
  rawKeypointsByUuid?: ReadonlyMap<string, Float32Array>,
): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < views.length; i++) {
    const view = views[i];
    const cam = cameraByUuid.get(view.uuid);
    if (!cam) continue;
    const xc = cam.R[0][0] * xyz[0] + cam.R[0][1] * xyz[1] + cam.R[0][2] * xyz[2] + cam.t[0];
    const yc = cam.R[1][0] * xyz[0] + cam.R[1][1] * xyz[1] + cam.R[1][2] * xyz[2] + cam.t[1];
    const zc = cam.R[2][0] * xyz[0] + cam.R[2][1] * xyz[1] + cam.R[2][2] * xyz[2] + cam.t[2];
    if (!(zc > 1e-9)) continue;
    const [xd, yd] = distortNormalizedPoint(xc / zc, yc / zc, cam.distortion);
    const u = cam.K.fx * xd + cam.K.cx;
    const v = cam.K.fy * yd + cam.K.cy;

    let obsX = Number.NaN;
    let obsY = Number.NaN;
    const rawKp = rawKeypointsByUuid?.get(view.uuid);
    const kpIdx = view.featureIdx;
    if (
      rawKp &&
      Number.isInteger(kpIdx) &&
      kpIdx >= 0 &&
      (kpIdx + 1) * SIFT_KP_STRIDE <= rawKp.length
    ) {
      const off = kpIdx * SIFT_KP_STRIDE;
      obsX = rawKp[off];
      obsY = rawKp[off + 1];
    } else if (Number.isFinite(view.x) && Number.isFinite(view.y)) {
      const [dx, dy] = distortPixelPoint(view.x, view.y, cam);
      obsX = dx;
      obsY = dy;
    }
    if (!Number.isFinite(obsX) || !Number.isFinite(obsY)) continue;

    const err = Math.hypot(u - obsX, v - obsY);
    if (Number.isFinite(err)) {
      sum += err;
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

type SfmDatasetReader = Pick<DatasetManager, 'getOriginalImage' | 'getSourceType'> & {
  readonly getMask?: DatasetManager['getMask'];
};

export interface SfmRunOptions {
  readonly mediaLayer: MediaLayer;
  readonly dataset: SfmDatasetReader;
  readonly overlay: WritableVfsOverlay;
  readonly settings?: Partial<SfmSettings>;
  readonly opfsDirectoryName?: string | null;
  readonly readMaskBlob?: (photo: PreparedSfmPhoto, signal: AbortSignal) => Promise<Blob | null>;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: SfmProgress) => void;
  readonly onLog?: (message: string, level: string, category: string) => void;
  readonly pool?: SfmWorkerPool;
  /** Optional hook to downsample training RGBA frames during Stage 2 SIFT decode. */
  readonly prewarmTraining?: {
    readonly maxImageSize?: number;
    readonly hasBudget: (bytes: number) => boolean;
    readonly onDecoded: (
      registeredName: string,
      entry: {
        width: number;
        height: number;
        sourceWidth: number;
        sourceHeight: number;
        rgba: Uint8Array<ArrayBuffer>;
      },
    ) => void;
  };
}

export interface SfmExtendOptions extends SfmRunOptions {
  readonly baseSession: SfmSessionLayer;
}

export interface SfmRunResult {
  readonly commit: SfmCommitResult;
  readonly sessionLayer: SfmSessionLayer;
  readonly secondaryModels: readonly SfmSecondaryModelSummary[];
  readonly secondaryModelPayloads: readonly SfmSecondaryModelPayload[];
  readonly bakedCopies: readonly SfmBakedCopyInfo[];
  readonly preparedPhotos: readonly SfmPreparedPhotoRef[];
  readonly rawKeypointsByUuid: ReadonlyMap<string, Float32Array>;
}

interface SelfCalDistortionRow {
  readonly sensorId?: string | number | null;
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

function featureCacheKey(fingerprint: string, uuid: string): string {
  return `${fingerprint}__${uuid}`;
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
): SfmSolvedDistortion | null {
  const rows = summary?.selfCalDistortion;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const typed = rows as readonly SelfCalDistortionRow[];
  const row =
    typed.find((entry) => entry.imageUuid === cameraUuid) ??
    (sensorId !== null && sensorId !== undefined
      ? typed.find((entry) => entry.sensorId === sensorId)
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

function mapSerializedCamera(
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
    distortion: extractSolvedDistortion(summary, cam.uuid, sensorId),
    groupKey: photo?.sensorGroupKey,
  };
}

function mapSerializedPoints(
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

function mapSecondaryModelPayloads(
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

function packMatchedCoords(
  featA: Pick<SfmFeatureRecord, 'xyScaleRespAngle'>,
  featB: Pick<SfmFeatureRecord, 'xyScaleRespAngle'>,
  pairs: Uint32Array,
): { ptsA: Float32Array; ptsB: Float32Array } {
  const count = pairs.length >>> 1;
  const ptsA = new Float32Array(count * 2);
  const ptsB = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const ia = pairs[i * 2];
    const ib = pairs[i * 2 + 1];
    ptsA[i * 2] = featA.xyScaleRespAngle[ia * SIFT_KP_STRIDE];
    ptsA[i * 2 + 1] = featA.xyScaleRespAngle[ia * SIFT_KP_STRIDE + 1];
    ptsB[i * 2] = featB.xyScaleRespAngle[ib * SIFT_KP_STRIDE];
    ptsB[i * 2 + 1] = featB.xyScaleRespAngle[ib * SIFT_KP_STRIDE + 1];
  }
  return { ptsA, ptsB };
}

function filterVerifiedInliers(pairs: Uint32Array, mask: Float32Array): Uint32Array {
  const count = Math.min(pairs.length >>> 1, mask.length);
  let kept = 0;
  for (let i = 0; i < count; i++) {
    if (mask[i] > 0.5) kept++;
  }
  const out = new Uint32Array(kept * 2);
  let o = 0;
  for (let i = 0; i < count; i++) {
    if (mask[i] > 0.5) {
      out[o++] = pairs[i * 2];
      out[o++] = pairs[i * 2 + 1];
    }
  }
  return out;
}

async function readMaskBlobDefault(
  photo: PreparedSfmPhoto,
  catalogLookupName: string,
  overlay: WritableVfsOverlay,
  dataset: SfmDatasetReader,
  signal: AbortSignal,
): Promise<Blob | null> {
  if (!photo.mask) return null;
  if (photo.mask.kind === 'alpha') {
    return dataset.getOriginalImage(catalogLookupName, { signal, priority: 'metric' });
  }
  const fromDataset = dataset.getMask
    ? await dataset.getMask(catalogLookupName, { signal, priority: 'metric' })
    : null;
  if (fromDataset) return fromDataset;
  if (!photo.mask.path) return null;
  return overlay.readFile(photo.mask.path, { signal });
}

async function executeSfmPipeline(
  options: SfmRunOptions,
  baseSession: SfmSessionLayer | null,
): Promise<SfmRunResult> {
  const settings: SfmSettings = {
    ...DEFAULT_SFM_SETTINGS,
    ...options.settings,
  };

  if (baseSession) {
    const validation = validateExtendSession(baseSession, settings);
    if (!validation.ok) {
      throw new Error(validation.reason);
    }
  }

  const runController = new AbortController();
  const signal = options.signal ? anySignal([options.signal, runController.signal]) : runController.signal;
  const ownsPool = !options.pool;
  const pool = options.pool ?? createSfmWorkerPool({ signal });
  const cache = createSfmCache(options.overlay);
  const fingerprint = computeDetectFingerprint(settings);
  const opfsDirectoryName = options.opfsDirectoryName ?? baseSession?.opfsDirectoryName ?? null;
  const sourceType = options.dataset.getSourceType();
  const blobHandoff =
    sourceType !== 'local' && sourceType !== null
      ? createSfmBlobHandoffCache()
      : undefined;
  const onExternalAbort = () => {
    if (!ownsPool) {
      // Abort active and queued tasks on an externally supplied pool when caller cancels.
      pool.terminateAll();
    }
  };
  if (!ownsPool && options.signal) {
    if (options.signal.aborted) {
      pool.terminateAll();
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const report = (progress: SfmProgress) => {
    options.onProgress?.(progress);
  };

  let matchSession: MatchSession | null = null;
  try {
    // 0. Pre-Stage-1/2 planning for pipelined detection -> matching -> verification
    const activeEntries = getActiveMediaEntries(options.mediaLayer);
    const hasAnyActiveMask =
      options.mediaLayer.hasMasks || activeEntries.some((entry) => entry.mask !== undefined);
    const preUuids = activeEntries.map(
      (entry) => baseSession?.pathToUuid.get(entry.path) ?? deterministicPhotoUuid(entry),
    );
    const prePhotoRefs = activeEntries.map((entry) => ({
      uuid: baseSession?.pathToUuid.get(entry.path) ?? deterministicPhotoUuid(entry),
      registeredName: entry.effectiveName ?? entry.registeredName,
    }));
    const preSequentialOrder = hasSequentialCaptureOrder(prePhotoRefs);
    const preStrategy = planPairStrategy(
      activeEntries.map((entry) => ({ kind: entry.sourceKind })),
      settings.pairing,
    );
    const { trainIndexByUuid, perImageSamples: prePerImageSamples } =
      selectStratifiedTrainIndices(preUuids);
    const baseRegisteredSet = baseSession
      ? classifyExtendImages(baseSession, preUuids).existingRegisteredUuids
      : null;
    const earlyAdj = !hasAnyActiveMask
      ? buildEarlyAdjacency(prePhotoRefs, preStrategy, preSequentialOrder, baseRegisteredSet)
      : new Map<string, string[]>();

    // 1. + 2. Overlap Stage 1 (EXIF/dimension prep) with Stage 2 (SIFT detection)
    const featureLruMaxBytes = getFeatureLruMaxBytes();
    const featuresByUuid = new Map<string, SfmFeatureRecord>();
    const featuresLruBytes = { total: 0 };
    const keypointsByUuid = new Map<string, ResidentKeypoints>();
    const keypointsLruBytes = { total: 0 };
    const featureMetaByUuid = new Map<
      string,
      { width: number; height: number; detectScale: number; count: number }
    >();
    const featureKeyByUuid = new Map<string, string>();
    const useBoundedLru = opfsDirectoryName !== null;

    const rememberKeypoints = (uuid: string, kp: ResidentKeypoints) => {
      const prev = keypointsByUuid.get(uuid);
      if (prev) {
        keypointsLruBytes.total -= estimateKeypointsBytes(prev);
        keypointsByUuid.delete(uuid);
      }
      const nextBytes = estimateKeypointsBytes(kp);
      if (nextBytes <= KEYPOINTS_RESIDENT_MAX_BYTES) {
        keypointsByUuid.set(uuid, kp);
        keypointsLruBytes.total += nextBytes;
        while (keypointsLruBytes.total > KEYPOINTS_RESIDENT_MAX_BYTES && keypointsByUuid.size > 2) {
          const oldestKey = keypointsByUuid.keys().next().value;
          if (oldestKey === undefined) break;
          const oldest = keypointsByUuid.get(oldestKey)!;
          keypointsLruBytes.total -= estimateKeypointsBytes(oldest);
          keypointsByUuid.delete(oldestKey);
        }
      }
      featureMetaByUuid.set(uuid, {
        width: kp.width,
        height: kp.height,
        detectScale: kp.detectScale,
        count: kp.count,
      });
    };

    const rememberFeatures = (uuid: string, feat: SfmFeatureRecord) => {
      const prev = featuresByUuid.get(uuid);
      if (prev) {
        featuresLruBytes.total -= estimateFeatureBytes(prev);
        featuresByUuid.delete(uuid);
      }
      featuresByUuid.set(uuid, feat);
      featuresLruBytes.total += estimateFeatureBytes(feat);
      rememberKeypoints(uuid, {
        width: feat.width,
        height: feat.height,
        detectScale: feat.detectScale,
        count: feat.count,
        xyScaleRespAngle: feat.xyScaleRespAngle,
        rgb: feat.rgb,
      });
      if (useBoundedLru) {
        while (featuresLruBytes.total > featureLruMaxBytes && featuresByUuid.size > 2) {
          const oldestKey = featuresByUuid.keys().next().value;
          if (oldestKey === undefined) break;
          const oldest = featuresByUuid.get(oldestKey)!;
          featuresLruBytes.total -= estimateFeatureBytes(oldest);
          featuresByUuid.delete(oldestKey);
        }
      }
    };

    const inFlightFeatureLoads = new Map<string, Promise<SfmFeatureRecord | null>>();

    const loadFeatures = async (uuid: string): Promise<SfmFeatureRecord | null> => {
      const mem = featuresByUuid.get(uuid);
      if (mem) {
        // Touch LRU order.
        if (useBoundedLru) {
          featuresByUuid.delete(uuid);
          featuresByUuid.set(uuid, mem);
        }
        return mem;
      }
      const inFlight = inFlightFeatureLoads.get(uuid);
      if (inFlight) {
        return inFlight;
      }
      const loadPromise = (async (): Promise<SfmFeatureRecord | null> => {
        const key = featureKeyByUuid.get(uuid) ?? featureCacheKey(fingerprint, uuid);
        if (opfsDirectoryName !== null) {
          try {
            const direct = await readFeaturesDirectFromOpfs(opfsDirectoryName, key, signal);
            if (direct) {
              rememberFeatures(uuid, direct);
              return direct;
            }
          } catch (err) {
            if (signal.aborted) throw err;
            // Treat truncated/corrupt OPFS feature cache files (e.g. from hard abort) as cache misses.
            options.onLog?.(
              `Recovering corrupt cached features for ${uuid}; re-detecting.`,
              'info',
              'Cache',
            );
          }
          // When OPFS direct access is active, do not double-probe cache.readFeatures on a miss.
          return null;
        }
        try {
          const cached = await cache.readFeatures(key, signal);
          if (cached) {
            rememberFeatures(uuid, cached);
            return cached;
          }
        } catch (err) {
          if (signal.aborted) throw err;
        }
        return null;
      })();
      inFlightFeatureLoads.set(uuid, loadPromise);
      try {
        return await loadPromise;
      } finally {
        inFlightFeatureLoads.delete(uuid);
      }
    };

    const loadKeypoints = async (uuid: string): Promise<ResidentKeypoints | null> => {
      const kp = keypointsByUuid.get(uuid);
      if (kp) {
        keypointsByUuid.delete(uuid);
        keypointsByUuid.set(uuid, kp);
        return kp;
      }
      const mem = featuresByUuid.get(uuid);
      if (mem) {
        const entry: ResidentKeypoints = {
          width: mem.width,
          height: mem.height,
          detectScale: mem.detectScale,
          count: mem.count,
          xyScaleRespAngle: mem.xyScaleRespAngle,
          rgb: mem.rgb,
        };
        rememberKeypoints(uuid, entry);
        return entry;
      }
      const feat = await loadFeatures(uuid);
      if (!feat) return null;
      return (
        keypointsByUuid.get(uuid) ?? {
          width: feat.width,
          height: feat.height,
          detectScale: feat.detectScale,
          count: feat.count,
          xyScaleRespAngle: feat.xyScaleRespAngle,
          rgb: feat.rgb,
        }
      );
    };

    const inFlightDescLoads = new Map<
      string,
      { shared: boolean; promise: Promise<Uint8Array | null> | null }
    >();

    const loadDescriptors = async (uuid: string): Promise<LoadedDescriptors | null> => {
      const mem = featuresByUuid.get(uuid);
      if (mem) {
        if (useBoundedLru) {
          featuresByUuid.delete(uuid);
          featuresByUuid.set(uuid, mem);
        }
        return { desc: mem.descriptorsU8, owned: false };
      }
      if (opfsDirectoryName !== null) {
        let entry = inFlightDescLoads.get(uuid);
        if (entry) {
          entry.shared = true;
        } else {
          const key = featureKeyByUuid.get(uuid) ?? featureCacheKey(fingerprint, uuid);
          const knownCount = keypointsByUuid.get(uuid)?.count ?? featureMetaByUuid.get(uuid)?.count;
          const created: { shared: boolean; promise: Promise<Uint8Array | null> | null } = {
            shared: false,
            promise: null,
          };
          created.promise = (async () => {
            try {
              return await readDescriptorsDirectFromOpfs(opfsDirectoryName, key, signal, knownCount);
            } catch (err) {
              if (signal.aborted) throw err;
              return null;
            } finally {
              if (inFlightDescLoads.get(uuid) === created) {
                inFlightDescLoads.delete(uuid);
              }
            }
          })();
          entry = created;
          inFlightDescLoads.set(uuid, created);
        }
        const direct = await entry.promise;
        if (direct) {
          return { desc: direct, owned: !entry.shared };
        }
      }
      const feat = await loadFeatures(uuid);
      return feat ? { desc: feat.descriptorsU8, owned: false } : null;
    };

    // Match/verify state initialized ahead of Stage 2 so persistent MatchSession can pipeline.
    let matchBatchFingerprint = fingerprint;
    let cachedBatch = hasAnyActiveMask
      ? new Map<string, SfmPairMatchRecord>()
      : await cache.readMatchBatch(matchBatchFingerprint, signal);
    const updatedBatch = new Map<string, SfmPairMatchRecord>(cachedBatch);
    const verifiedMatches: SfmPairMatchRecord[] = [];
    const dispatchedPairKeys = new Set<string>();
    const repairPairKeys = new Set<string>();
    const inFlightCodebookSamples = new Map<string, Float32Array>();
    const detectedUuids = new Set<string>();

    let batchDirty = false;
    let dirtySinceFlush = 0;
    let lastBatchFlushAt = Date.now();
    let activeFlush: Promise<void> | null = null;
    let flushQueued = false;

    const maybeFlushMatchBatch = (force = false): void => {
      if (!batchDirty && !force) return;
      const now = Date.now();
      if (
        !force &&
        dirtySinceFlush < MATCH_BATCH_FLUSH_PAIRS &&
        now - lastBatchFlushAt < MATCH_BATCH_FLUSH_INTERVAL_MS
      ) {
        return;
      }
      if (activeFlush) {
        flushQueued = true;
        return;
      }
      dirtySinceFlush = 0;
      lastBatchFlushAt = now;
      batchDirty = false;
      const snapshot = Array.from(updatedBatch.values());
      activeFlush = (async () => {
        try {
          await cache.writeMatchBatch(matchBatchFingerprint, snapshot, signal);
        } catch (err) {
          if (!signal.aborted) {
            batchDirty = true;
            options.onLog?.(
              `Deferred match cache flush failed: ${err instanceof Error ? err.message : String(err)}`,
              'warn',
              'Cache',
            );
          }
        } finally {
          activeFlush = null;
          if (flushQueued && batchDirty && !signal.aborted) {
            flushQueued = false;
            maybeFlushMatchBatch(true);
          } else {
            flushQueued = false;
          }
        }
      })();
    };

    const verifyQueue: RawPairMatchResult[] = [];
    // Cap verify concurrency during Stage 2 so CPU RANSAC doesn't starve SIFT detection.
    let maxVerifyConcurrency = Math.max(1, Math.floor(pool.concurrency / 4));
    const maxVerifyQueueDepth = Math.max(1, pool.concurrency) * 4;
    let activeVerifyCount = 0;
    let totalMatchCount = 0;
    let matchedCount = 0;
    let verifiedCount = 0;
    let maxReportedMatchProgress = 0;
    let verifyUsedCallback = false;
    let verifyError: unknown = null;
    let matchProgressEnabled = false;
    const verifyIdleWaiters: Array<() => void> = [];
    const verifyResumeWaiters: Array<() => void> = [];

    const drainVerifyResumeWaiters = () => {
      while (verifyResumeWaiters.length > 0) {
        verifyResumeWaiters.shift()?.();
      }
    };

    const notifyVerifyIdle = () => {
      if (activeVerifyCount === 0 && verifyQueue.length === 0) {
        while (verifyIdleWaiters.length > 0) {
          verifyIdleWaiters.shift()?.();
        }
      }
    };

    const reportMatchVerifyProgress = () => {
      if (!matchProgressEnabled) return;
      const totalSteps = Math.max(1, totalMatchCount * 2);
      const rawCombined = Math.min(totalSteps, matchedCount + verifiedCount);
      if (rawCombined > maxReportedMatchProgress) {
        maxReportedMatchProgress = rawCombined;
      }
      report({
        stage: 'matching',
        label: `Matching (${matchedCount}/${Math.max(1, totalMatchCount)}) · Verifying (${verifiedCount}/${Math.max(1, totalMatchCount)})`,
        completed: maxReportedMatchProgress,
        total: totalSteps,
      });
    };

    const waitForVerifyBackpressure = async (): Promise<void> => {
      while (verifyQueue.length >= maxVerifyQueueDepth && !verifyError && !signal.aborted) {
        await new Promise<void>((resolve) => {
          verifyResumeWaiters.push(resolve);
        });
      }
    };

    const verifyOnePair = async (raw: RawPairMatchResult, minInlierRatio: number): Promise<void> => {
      const key = pairCacheKey(raw.idA, raw.idB);
      if (raw.count < 8) {
        const empty: SfmPairMatchRecord = {
          idA: raw.idA,
          idB: raw.idB,
          inliers: new Uint32Array(0),
          F: null,
          inlierCount: 0,
        };
        updatedBatch.set(key, empty);
        batchDirty = true;
        dirtySinceFlush++;
        maybeFlushMatchBatch();
        return;
      }

      const [featA, featB] = await Promise.all([loadKeypoints(raw.idA), loadKeypoints(raw.idB)]);
      if (!featA || !featB) return;

      const detectScale = Math.min(
        sanitizeDetectScale(featA.detectScale),
        sanitizeDetectScale(featB.detectScale),
      );
      const scaleFactor = clampVerifyScaleFactor(detectScale);
      const { ptsA, ptsB } = packMatchedCoords(featA, featB, raw.pairs);
      const verified = await pool.runVerifyPair({
        ptsA,
        ptsB,
        ransacThreshPx: DEFAULT_VERIFY_THRESH_PX * scaleFactor,
        hSkipBelow: SKIP_HOMOGRAPHY_THRESHOLD,
        distances: raw.distances,
      });

      const inliers = verified ? filterVerifiedInliers(raw.pairs, verified.inlierMask) : new Uint32Array(0);
      const inlierCount = inliers.length >>> 1;
      const ratioOk = inlierCount >= 30 || (raw.count > 0 && inlierCount / raw.count >= minInlierRatio);
      const uniqueMin = Math.max(8, Math.ceil(inlierCount * 0.5));
      let spreadOk = true;
      if (verified?.spread) {
        const minExtentA = Math.min(20, Math.min(featA.width, featA.height) * 0.05);
        const minExtentB = Math.min(20, Math.min(featB.width, featB.height) * 0.05);
        spreadOk =
          verified.spread.uniqueA >= uniqueMin &&
          verified.spread.uniqueB >= uniqueMin &&
          verified.spread.extentA >= minExtentA &&
          verified.spread.extentB >= minExtentB;
      }
      const fFlat = verified ? verified.F.flat() : null;
      const fFinite = fFlat !== null && fFlat.length === 9 && fFlat.every(Number.isFinite);
      const accepted = inlierCount >= DEFAULT_MIN_VERIFIED_INLIERS && ratioOk && spreadOk && fFinite;
      const record: SfmPairMatchRecord = {
        idA: raw.idA,
        idB: raw.idB,
        inliers: accepted ? inliers : new Uint32Array(0),
        F: accepted && fFlat ? fFlat : null,
        inlierCount: accepted ? inlierCount : 0,
      };
      updatedBatch.set(key, record);
      batchDirty = true;
      dirtySinceFlush++;
      maybeFlushMatchBatch();
      if (record.inlierCount > 0) {
        verifiedMatches.push(record);
      }
    };

    const pumpVerify = () => {
      while (activeVerifyCount < maxVerifyConcurrency && verifyQueue.length > 0 && !verifyError) {
        const raw = verifyQueue.shift()!;
        if (verifyQueue.length < maxVerifyQueueDepth) {
          drainVerifyResumeWaiters();
        }
        activeVerifyCount++;
        const key = pairCacheKey(raw.idA, raw.idB);
        const minInlierRatio = repairPairKeys.has(key)
          ? BRIDGE_MIN_INLIER_RATIO
          : DEFAULT_MIN_INLIER_RATIO;
        void (async () => {
          try {
            signal.throwIfAborted();
            await verifyOnePair(raw, minInlierRatio);
            verifiedCount++;
            reportMatchVerifyProgress();
          } catch (err) {
            if (!verifyError) {
              verifyError = err;
              verifyQueue.length = 0;
              drainVerifyResumeWaiters();
              runController.abort(err);
            }
          } finally {
            activeVerifyCount--;
            pumpVerify();
            notifyVerifyIdle();
          }
        })();
      }
    };

    const beforeMatchDispatch = async (): Promise<void> => {
      await waitForVerifyBackpressure();
      signal.throwIfAborted();
    };

    if (typeof pool.openMatchSession === 'function') {
      const prePhotoOrder = sortPhotosByName(prePhotoRefs).map((i) => prePhotoRefs[i].uuid);
      matchSession = pool.openMatchSession(loadDescriptors, {
        deferCpuFallback: true,
        photoOrder: prePhotoOrder,
        beforeDispatch: beforeMatchDispatch,
        onPairDone: (item) => {
          verifyUsedCallback = true;
          matchedCount++;
          reportMatchVerifyProgress();
          if (!verifyError && item) {
            verifyQueue.push(item);
            pumpVerify();
          }
        },
      });
    }

    const queuedOrProcessedDetect = new Set<string>();
    const detectQueue: Array<{ photo: PreparedSfmPhoto; blob: Blob | null }> = [];
    const detectWakeWaiters: Array<() => void> = [];
    let stage1Done = false;
    let detectError: unknown = null;
    let detectedCount = 0;
    let detectTotalHint = options.mediaLayer.order.length;

    const wakeDetectWorkers = () => {
      while (detectWakeWaiters.length > 0) {
        detectWakeWaiters.shift()?.();
      }
    };

    const enqueueDetectPhoto = (photo: PreparedSfmPhoto, blob: Blob | null) => {
      if (queuedOrProcessedDetect.has(photo.uuid)) {
        blobHandoff?.take(photo.effectivePath);
        return;
      }
      queuedOrProcessedDetect.add(photo.uuid);
      const maskFp = computePhotoMaskFingerprint(photo);
      const photoFingerprint = computeDetectFingerprint(settings, maskFp);
      featureKeyByUuid.set(photo.uuid, featureCacheKey(photoFingerprint, photo.uuid));
      detectQueue.push({ photo, blob });
      wakeDetectWorkers();
    };

    const detectOnePhoto = async (photo: PreparedSfmPhoto, passedBlob: Blob | null): Promise<void> => {
      signal.throwIfAborted();
      const key =
        featureKeyByUuid.get(photo.uuid) ??
        featureCacheKey(computeDetectFingerprint(settings, computePhotoMaskFingerprint(photo)), photo.uuid);
      featureKeyByUuid.set(photo.uuid, key);

      const existing = await loadFeatures(photo.uuid);
      // Always consume any Stage 1 handoff blob immediately (even on cache hit).
      let handedBlob: Blob | null = passedBlob ?? blobHandoff?.take(photo.effectivePath) ?? null;
      if (passedBlob) {
        blobHandoff?.take(photo.effectivePath);
      }
      if (!existing) {
        const catalogLookupName =
          options.mediaLayer.entries.get(photo.path)?.registeredName ?? photo.registeredName;
        const blob =
          handedBlob ??
          (await options.overlay.readFile(photo.effectivePath, { signal })) ??
          (await options.dataset.getOriginalImage(catalogLookupName, {
            signal,
            priority: 'metric',
          }));
        handedBlob = null;
        if (!blob) {
          throw new Error(`Failed to read image "${photo.registeredName}" for feature detection.`);
        }

        let maskSpec:
          | {
              readonly blob?: Blob | null;
              readonly role: NonNullable<PreparedSfmPhoto['mask']>['role'];
              readonly invert: boolean;
              readonly normalization?: 'binary-luminance';
              readonly channel: 'red' | 'alpha';
              readonly photoOrientation?: number;
            }
          | null = null;
        if (photo.mask) {
          if (photo.mask.role === 'label' || photo.mask.role === 'unknown') {
            options.onLog?.(
              `Skipping ${photo.mask.role} mask (unverified role for SfM).`,
              'info',
              'Mask',
            );
          } else if (photo.mask.kind === 'alpha' && !options.readMaskBlob) {
            // Reuse the photo blob inside detect.worker.ts for alpha masks (zero extra fetch).
            maskSpec = {
              blob: null,
              role: photo.mask.role,
              invert: photo.mask.invert,
              normalization: photo.mask.normalization,
              channel: 'alpha',
            };
          } else {
            const maskBlob = options.readMaskBlob
              ? await options.readMaskBlob(photo, signal)
              : await readMaskBlobDefault(
                  photo,
                  catalogLookupName,
                  options.overlay,
                  options.dataset,
                  signal,
                );
            if (maskBlob) {
              maskSpec = {
                blob: maskBlob,
                role: photo.mask.role,
                invert: photo.mask.invert,
                normalization: photo.mask.normalization,
                channel: photo.mask.kind === 'alpha' ? 'alpha' : 'red',
                ...(photo.mask.kind === 'file' ? { photoOrientation: photo.orientation } : {}),
              };
            }
          }
        }

        const trainImageIdx = trainIndexByUuid.get(photo.uuid);
        let prewarmTarget: { readonly targetWidth: number; readonly targetHeight: number } | null = null;
        if (options.prewarmTraining && photo.width > 0 && photo.height > 0) {
          try {
            const viewCount = Math.min(512, Math.max(1, detectTotalHint));
            const maxPixels = Math.floor(trainingPhotoBytes() / (4 * viewCount));
            const target = computeTrainingTargetSize(
              { width: photo.width, height: photo.height },
              maxPixels,
              options.prewarmTraining.maxImageSize ?? DEFAULT_TRAINING_SETTINGS.maxImageSize,
            );
            const detectScaled = computeDetectScale(photo.width, photo.height, settings.maxImageSize);
            if (
              detectScaled.targetWidth >= target.width &&
              detectScaled.targetHeight >= target.height &&
              options.prewarmTraining.hasBudget(target.width * target.height * 4)
            ) {
              prewarmTarget = { targetWidth: target.width, targetHeight: target.height };
            }
          } catch {
            prewarmTarget = null;
          }
        }
        const out = await pool.runDetect({
          uuid: photo.uuid,
          blob,
          maxImageSize: settings.maxImageSize,
          width: photo.width,
          height: photo.height,
          maxKeypoints: DEFAULT_MAX_KEYPOINTS,
          contrastThreshold: DEFAULT_CONTRAST_THRESHOLD,
          mask: maskSpec,
          sampleForCodebook:
            trainImageIdx !== undefined
              ? {
                  maxSamples: prePerImageSamples,
                  seed: 1,
                  imageIndex: trainImageIdx,
                }
              : null,
          cacheDirect: opfsDirectoryName ? { dirName: opfsDirectoryName, key } : null,
          prewarmTraining: prewarmTarget,
        });

        if (
          options.prewarmTraining &&
          out.prewarmRgba &&
          out.prewarmWidth &&
          out.prewarmHeight
        ) {
          options.prewarmTraining.onDecoded(catalogLookupName, {
            width: out.prewarmWidth,
            height: out.prewarmHeight,
            sourceWidth: photo.width,
            sourceHeight: photo.height,
            rgba: out.prewarmRgba,
          });
        }

        if (out.skippedMaskReason) {
          options.onLog?.(out.skippedMaskReason, 'info', 'Mask');
        }
        if (out.codebookSample && out.codebookSample.length > 0) {
          inFlightCodebookSamples.set(photo.uuid, out.codebookSample);
        }

        if (out.storedDirect) {
          // Keep only lightweight keypoints + RGB resident so verifyOnePair never hits OPFS,
          // while descriptors remain strictly in OPFS until needed.
          if (out.xyScaleRespAngle && out.rgb) {
            rememberKeypoints(photo.uuid, {
              width: out.width,
              height: out.height,
              detectScale: out.detectScale,
              count: out.count,
              xyScaleRespAngle: out.xyScaleRespAngle,
              rgb: out.rgb,
            });
          } else {
            featureMetaByUuid.set(photo.uuid, {
              width: out.width,
              height: out.height,
              detectScale: out.detectScale,
              count: out.count,
            });
          }
        } else {
          rememberFeatures(photo.uuid, out.features);
          await cache.writeFeatures(key, out.features, signal);
        }
      } else {
        handedBlob = null;
        const trainImageIdx = trainIndexByUuid.get(photo.uuid);
        if (
          trainImageIdx !== undefined &&
          !inFlightCodebookSamples.has(photo.uuid) &&
          existing.descriptorsU8.length >= SIFT_DESC_LEN
        ) {
          inFlightCodebookSamples.set(
            photo.uuid,
            sampleImageRowsU8(
              existing.descriptorsU8,
              SIFT_DESC_LEN,
              prePerImageSamples,
              1,
              trainImageIdx,
            ),
          );
        }
      }

      // Stream early-known pairs directly to the warm WebGPU MatchSession as soon as both endpoints are detected.
      detectedUuids.add(photo.uuid);
      if (matchSession && !hasAnyActiveMask && earlyAdj.size > 0 && !verifyError) {
        const neighbors = earlyAdj.get(photo.uuid);
        if (neighbors && neighbors.length > 0) {
          const toEnqueue: MatchPairDescriptor[] = [];
          for (const other of neighbors) {
            if (!detectedUuids.has(other)) continue;
            const pairKey = pairCacheKey(photo.uuid, other);
            if (dispatchedPairKeys.has(pairKey)) continue;
            dispatchedPairKeys.add(pairKey);
            const cachedMatch = cachedBatch.get(pairKey);
            if (cachedMatch) {
              if (cachedMatch.inlierCount > 0) {
                verifiedMatches.push(cachedMatch);
              }
            } else {
              totalMatchCount++;
              toEnqueue.push(photo.uuid <= other ? { idA: photo.uuid, idB: other } : { idA: other, idB: photo.uuid });
            }
          }
          if (toEnqueue.length > 0) {
            matchSession.enqueuePairs(toEnqueue);
          }
        }
      }

      detectedCount++;
      const totalDisplay = Math.max(1, detectTotalHint || detectedCount);
      report({
        stage: 'detecting',
        label: `Detected features (${detectedCount}/${totalDisplay})`,
        completed: detectedCount,
        total: totalDisplay,
      });
    };

    const detectWorkerCount = Math.max(1, pool.concurrency);
    const detectWorkers = Array.from({ length: detectWorkerCount }, async () => {
      for (;;) {
        if (detectError || signal.aborted) return;
        const next = detectQueue.shift();
        if (!next) {
          if (stage1Done) return;
          await new Promise<void>((resolve) => {
            detectWakeWaiters.push(resolve);
          });
          continue;
        }
        try {
          await detectOnePhoto(next.photo, next.blob);
        } catch (err) {
          if (!detectError) {
            detectError = err;
            detectQueue.length = 0;
            wakeDetectWorkers();
            runController.abort(err);
          }
          return;
        }
      }
    });

    let prepared: Awaited<ReturnType<typeof prepareSfmMediaMetadata>>;
    try {
      prepared = await prepareSfmMediaMetadata(
        options.mediaLayer,
        options.dataset,
        options.overlay,
        settings,
        {
          signal,
          onProgress: report,
          createUuid: (entry) => baseSession?.pathToUuid.get(entry.path) ?? deterministicPhotoUuid(entry),
          seedSensorIds: baseSession?.sensorIdByGroupKey,
          ...(blobHandoff ? { blobHandoff } : {}),
          onPhotoPrepared: (photo, _index, blob) => {
            enqueueDetectPhoto(photo, blob);
          },
        },
      );
    } catch (err) {
      stage1Done = true;
      detectQueue.length = 0;
      wakeDetectWorkers();
      await Promise.allSettled(detectWorkers);
      throw err;
    }

    const { photos: preparedPhotos, sensors, uuidToPath, pathToUuid } = prepared;
    const metaByUuid = new Map(preparedPhotos.map((p) => [p.uuid, p]));
    const dimsByUuid = new Map<string, SfmCameraDims>(
      preparedPhotos.map((p) => [p.uuid, { width: p.width, height: p.height }]),
    );
    const totalPhotos = preparedPhotos.length;
    detectTotalHint = totalPhotos;

    const aggregateMaskFp = computeAggregateMaskFingerprint(preparedPhotos);
    matchBatchFingerprint = computeDetectFingerprint(settings, aggregateMaskFp);
    if (hasAnyActiveMask) {
      cachedBatch = await cache.readMatchBatch(matchBatchFingerprint, signal);
      for (const [k, v] of cachedBatch) updatedBatch.set(k, v);
    }

    const extendClass = baseSession
      ? classifyExtendImages(
          baseSession,
          preparedPhotos.map((p) => p.uuid),
        )
      : null;

    // Enqueue any photos not already delivered via onPhotoPrepared (e.g. mocked Stage 1 in tests).
    for (const photo of preparedPhotos) {
      enqueueDetectPhoto(photo, null);
    }
    stage1Done = true;
    wakeDetectWorkers();
    await Promise.all(detectWorkers);
    if (detectError) {
      throw detectError;
    }

    // All Stage 1 handoff blobs are no longer needed once Stage 2 finishes.
    blobHandoff?.clear();

    // Free idle detect WASM worker heaps, then unlock full CPU verification & fallback matching.
    pool.retireDetectWorkers();
    maxVerifyConcurrency = Math.max(1, pool.concurrency);
    pumpVerify();
    matchSession?.setAllowCpuFallback(true);

    // 3. Pair selection (reuses any in-flight codebook samples captured during Stage 2)
    const strategyInput = preparedPhotos.map((p) => {
      const entry = options.mediaLayer.entries.get(p.path);
      const gps = extractGpsCoords(p);
      return {
        kind: entry?.sourceKind,
        gps,
      };
    });
    const strategy = planPairStrategy(strategyInput, settings.pairing);
    const sequentialOrderHint = hasSequentialCaptureOrder(preparedPhotos);
    report({
      stage: 'selecting-pairs',
      label: `Selecting pairs (${strategy})`,
      completed: 0,
      total: totalPhotos,
    });
    const {
      pairs: allCandidatePairs,
      vladVectors,
      vladVecLen,
    } = await selectPairs(
      preparedPhotos,
      strategy,
      loadDescriptors,
      pool,
      report,
      sequentialOrderHint,
      inFlightCodebookSamples,
    );
    inFlightCodebookSamples.clear();
    const pairsToMatch = extendClass
      ? filterExtendPairs(allCandidatePairs, extendClass.existingRegisteredUuids)
      : allCandidatePairs;

    // 4. Match & verify remaining net-new pairs using the warm MatchSession (or runMatchPairs fallback)
    matchProgressEnabled = true;
    const uncachedPairs: MatchPairDescriptor[] = [];
    for (const pair of pairsToMatch) {
      const pairKey = pairCacheKey(pair.idA, pair.idB);
      if (dispatchedPairKeys.has(pairKey)) continue;
      dispatchedPairKeys.add(pairKey);
      const cachedMatch = cachedBatch.get(pairKey);
      if (cachedMatch) {
        if (cachedMatch.inlierCount > 0) {
          verifiedMatches.push(cachedMatch);
        }
      } else {
        uncachedPairs.push(pair);
      }
    }

    totalMatchCount += uncachedPairs.length;
    reportMatchVerifyProgress();

    const waitForVerifyDrain = async () => {
      drainVerifyResumeWaiters();
      if (activeVerifyCount > 0 || verifyQueue.length > 0) {
        await new Promise<void>((resolve) => {
          verifyIdleWaiters.push(resolve);
          notifyVerifyIdle();
        });
      }
      if (activeFlush) {
        await activeFlush;
      }
    };

    try {
      if (matchSession) {
        if (uncachedPairs.length > 0) {
          matchSession.enqueuePairs(uncachedPairs);
        }
        await matchSession.drain();
      } else {
        verifyUsedCallback = false;
        const matchSummary = await pool.runMatchPairs(uncachedPairs, loadDescriptors, {
          beforeDispatch: beforeMatchDispatch,
          onPairDone: (item, completed) => {
            verifyUsedCallback = true;
            matchedCount = Math.max(matchedCount, completed);
            reportMatchVerifyProgress();
            if (!verifyError && item) {
              verifyQueue.push(item);
              pumpVerify();
            }
          },
        });

        // Fallback for mocked pools that return results without calling onPairDone.
        if (!verifyUsedCallback && matchSummary.results.length > 0 && !verifyError) {
          matchedCount = totalMatchCount;
          reportMatchVerifyProgress();
          for (const raw of matchSummary.results) {
            if (raw) verifyQueue.push(raw);
          }
          pumpVerify();
        }
      }
    } catch (err) {
      verifyQueue.length = 0;
      throw err;
    } finally {
      if (verifyError || signal.aborted) {
        verifyQueue.length = 0;
      }
      await waitForVerifyDrain();
    }
    if (verifyError) {
      throw verifyError;
    }

    // 4C. Automatic match-graph component bridge repair & low-degree camera rescue
    const triedPairKeys = new Set<string>([...updatedBatch.keys(), ...dispatchedPairKeys]);
    const rawBridgePairs = planBridgeRepairPairs(
      preparedPhotos,
      verifiedMatches,
      triedPairKeys,
      vladVectors,
      vladVecLen,
      sequentialOrderHint,
    );
    const bridgePairs = extendClass
      ? filterExtendPairs(rawBridgePairs, extendClass.existingRegisteredUuids)
      : rawBridgePairs;
    if (bridgePairs.length > 0 && !signal.aborted) {
      options.onLog?.(
        `Running bridge repair pass on ${bridgePairs.length} candidate pair(s).`,
        'info',
        'Matching',
      );
      for (const p of bridgePairs) {
        const key = pairCacheKey(p.idA, p.idB);
        dispatchedPairKeys.add(key);
        repairPairKeys.add(key);
      }
      totalMatchCount += bridgePairs.length;
      try {
        if (matchSession) {
          matchSession.enqueuePairs(bridgePairs, { ratioThreshold: BRIDGE_RATIO_THRESHOLD });
          await matchSession.finish();
        } else {
          verifyUsedCallback = false;
          const bridgeSummary = await pool.runMatchPairs(bridgePairs, loadDescriptors, {
            ratioThreshold: BRIDGE_RATIO_THRESHOLD,
            beforeDispatch: beforeMatchDispatch,
            onPairDone: (item, completed) => {
              verifyUsedCallback = true;
              matchedCount = Math.max(matchedCount, totalMatchCount - bridgePairs.length + completed);
              reportMatchVerifyProgress();
              if (!verifyError && item) {
                verifyQueue.push(item);
                pumpVerify();
              }
            },
          });
          if (!verifyUsedCallback && bridgeSummary.results.length > 0 && !verifyError) {
            matchedCount = totalMatchCount;
            reportMatchVerifyProgress();
            for (const raw of bridgeSummary.results) {
              if (raw) verifyQueue.push(raw);
            }
            pumpVerify();
          }
        }
      } catch (err) {
        verifyQueue.length = 0;
        throw err;
      } finally {
        if (verifyError || signal.aborted) {
          verifyQueue.length = 0;
        }
        await waitForVerifyDrain();
      }
      if (verifyError) {
        throw verifyError;
      }
    } else if (matchSession) {
      await matchSession.finish();
    }

    if (batchDirty) {
      await cache.writeMatchBatch(matchBatchFingerprint, updatedBatch.values(), signal);
    }

    // Release warm GPU worker and VRAM before launching the dedicated BA reconstruct worker.
    if (matchSession) {
      await matchSession.close();
      matchSession = null;
    }

    // Free surplus CPU match/verify workers before launching the dedicated BA reconstruct worker.
    pool.retireSurplusCpuWorkers();

    // 5. Incremental sparse reconstruction with live preview snapshots
    report({
      stage: 'reconstructing',
      label: 'Running incremental SfM',
      completed: 0,
      total: totalPhotos,
    });

    const rawKeypointsByUuid = new Map<string, Float32Array>();
    const webSfmImages = new Array<Record<string, unknown>>(totalPhotos);
    let assembleCursor = 0;
    const assembleConcurrency = Math.max(1, Math.min(pool.concurrency, totalPhotos));
    await Promise.all(
      Array.from({ length: assembleConcurrency }, async () => {
        for (;;) {
          signal.throwIfAborted();
          const idx = assembleCursor++;
          if (idx >= totalPhotos) return;
          const photo = preparedPhotos[idx];
          const resKp = keypointsByUuid.get(photo.uuid);
          let kpSource: {
            readonly width: number;
            readonly height: number;
            readonly detectScale: number;
            readonly count: number;
            readonly xyScaleRespAngle: Float32Array;
            readonly rgb: Uint8Array;
          } | null = null;
          let descU8: Uint8Array | null = null;

          if (resKp) {
            // Keep resident keypoints/RGB and read only descriptors (single slice) so
            // both descriptorsU8 and rgb live in standalone byteOffset === 0 ArrayBuffers.
            keypointsByUuid.delete(photo.uuid);
            keypointsLruBytes.total = Math.max(
              0,
              keypointsLruBytes.total - estimateKeypointsBytes(resKp),
            );
            const loadedDesc = await loadDescriptors(photo.uuid);
            const cachedFeat = featuresByUuid.get(photo.uuid);
            if (cachedFeat) {
              featuresByUuid.delete(photo.uuid);
              featuresLruBytes.total = Math.max(
                0,
                featuresLruBytes.total - estimateFeatureBytes(cachedFeat),
              );
            }
            const feat = loadedDesc?.desc instanceof Uint8Array ? loadedDesc.desc : null;
            if (feat) {
              descU8 =
                loadedDesc!.owned &&
                feat.buffer instanceof ArrayBuffer &&
                feat.byteOffset === 0 &&
                feat.byteLength === feat.buffer.byteLength
                  ? feat
                  : toStandaloneUint8(feat);
            }
            kpSource = resKp;
          } else {
            const feat = await loadFeatures(photo.uuid);
            if (feat) {
              featuresByUuid.delete(photo.uuid);
              featuresLruBytes.total = Math.max(
                0,
                featuresLruBytes.total - estimateFeatureBytes(feat),
              );
              keypointsByUuid.delete(photo.uuid);
              descU8 = toStandaloneUint8(feat.descriptorsU8);
              kpSource = feat;
            }
          }

          if (kpSource) {
            rawKeypointsByUuid.set(photo.uuid, kpSource.xyScaleRespAngle);
          }
          const standaloneRgb = kpSource && kpSource.count > 0 && kpSource.rgb.length === kpSource.count * 3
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
            detectScale: kpSource?.detectScale ?? featureMetaByUuid.get(photo.uuid)?.detectScale ?? 1,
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
      }));
    // Release match retention maps so webSfmPairs owns inlier buffers for zero-copy transfer.
    updatedBatch.clear();
    verifiedMatches.length = 0;

    const refineIntrinsics = resolveRefineIntrinsics(settings.lensModel);
    const input: Record<string, unknown> = {
      images: webSfmImages,
      pairs: webSfmPairs,
      settings: {
        refineIntrinsics,
        rollingShutter: 'off',
      },
      ...(baseSession ? { base: buildExtendBasePayload(baseSession) } : {}),
    };

    const rawResult = await pool.runSparseReconstruct(input, {
      liveSnapshots: true,
      onLog: options.onLog,
      onProgress: (done, total, label) => {
        report({
          stage: done >= total * 0.8 ? 'optimizing' : 'reconstructing',
          label: label || 'Reconstructing sparse model',
          completed: done,
          total: Math.max(1, total),
        });
      },
      onSnapshot: (snap) => {
        const frame = convertLiveSnapshotToPreview(snap, signal, dimsByUuid);
        setSfmPreview(frame);
      },
    });

    if (rawResult.status !== 'done') {
      throw new Error(rawResult.reason ?? `SfM reconstruction finished with status "${rawResult.status}".`);
    }

    // 6. Finalize and commit to COLMAP format
    report({
      stage: 'finalizing',
      label: 'Writing COLMAP reconstruction files',
      completed: 0,
      total: 1,
      registeredCameras: rawResult.cameras.length,
      sparsePoints: rawResult.points.vcount.length,
    });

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
      overlay: options.overlay,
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
      sensorIdByGroupKey: prepared.sensorIdByGroupKey,
      extendable: rawResult.cameras.length >= 2 && hasPixels,
      nonExtendableReason:
        rawResult.cameras.length < 2
          ? 'Fewer than two cameras registered.'
          : !hasPixels
            ? 'Sparse model did not retain image observations.'
            : undefined,
    };

    report({
      stage: 'finalizing',
      label: 'Reconstruction complete',
      completed: 1,
      total: 1,
      registeredCameras: commit.cameraCount,
      sparsePoints: commit.pointCount,
    });

    return {
      commit,
      sessionLayer,
      secondaryModels,
      secondaryModelPayloads,
      bakedCopies,
      preparedPhotos: preparedPhotoRefs,
      rawKeypointsByUuid,
    };
  } finally {
    if (matchSession) {
      await matchSession.close().catch(() => {});
      matchSession = null;
    }
    options.signal?.removeEventListener('abort', onExternalAbort);
    blobHandoff?.clear();
    clearSfmPreview();
    runController.abort();
    if (ownsPool) {
      pool.terminateAll();
    }
  }
}

/** Run a fresh WebSfM incremental sparse reconstruction. */
export async function runSfmReconstruction(options: SfmRunOptions): Promise<SfmRunResult> {
  return executeSfmPipeline(options, null);
}

/** Extend an existing WebSfM session layer with new or previously unregistered images. */
export async function extendSfmReconstruction(options: SfmExtendOptions): Promise<SfmRunResult> {
  return executeSfmPipeline(options, options.baseSession);
}
