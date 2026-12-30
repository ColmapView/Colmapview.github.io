import type { DatasetManager } from '../dataset/DatasetManager';
import { getActiveMediaEntries, type MediaLayer, type SfmSessionLayer } from '../store/core/sceneLayers';
import { anySignal } from '../utils/abortSignals';
import { mightBeTiffBlob } from '../utils/rasterDecode';
import type { WritableVfsOverlay } from '../vfs/types';
import { createSfmCache } from './cache';
import { buildColmapFromWebSfm } from './commit';
import {
  buildExtendBasePayload,
  classifyExtendImages,
  filterExtendPairs,
  validateExtendSession,
} from './extend';
import { createSfmBlobHandoffCache, hashStableString, prepareSfmMediaMetadata } from './inputs';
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
import {
  assembleWebSfmInputs,
  buildSfmSessionResult,
  extractSolvedDistortion,
} from './sfmAssembly';
import { SfmFeatureStore, featureCacheKey } from './sfmFeatureStore';
import type {
  GlobalSfmImageInput,
  GlobalSfmPairInput,
  SerializedReconstructResult,
} from './sfmReconstructProtocol';
import {
  BRIDGE_RATIO_THRESHOLD,
  SfmMatchVerifyCoordinator,
} from './sfmMatchVerifyCoordinator';
import {
  SIFT_DESC_LEN,
  computeDetectScale,
  planPairStrategy,
  sampleImageRowsU8,
} from './siftParse';
import type {
  SfmBakedCopyInfo,
  SfmCommitResult,
  SfmPairMatchRecord,
  SfmPreparedPhotoRef,
  SfmProgress,
  SfmSecondaryModelPayload,
  SfmSecondaryModelSummary,
  SfmSettings,
} from './types';
import { createSfmWorkerPool } from './workerPool';
import type { MatchPairDescriptor, SfmWorkerPool } from './workerPool';

export { buildColmapFromWebSfm as commitSecondarySfmModel };
export { extractSolvedDistortion, hasSequentialCaptureOrder, planBridgeRepairPairs };

const DEFAULT_MAX_KEYPOINTS = 10_000;
const DEFAULT_CONTRAST_THRESHOLD = 0.01;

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

type SfmDatasetReader = Pick<DatasetManager, 'getOriginalImage' | 'getSourceType'> & {
  readonly getMask?: DatasetManager['getMask'];
};

export interface SfmPrewarmPhotoDims {
  readonly width: number;
  readonly height: number;
  readonly totalPhotos: number;
  readonly maxImageSize?: number;
}

export type SfmPrewarmPlanner = (
  photoDims: SfmPrewarmPhotoDims,
) => { readonly targetWidth: number; readonly targetHeight: number } | null;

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
  /** Optional planner callback decoupling Stage 2 prewarm sizing from training modules. */
  readonly prewarmPlanner?: SfmPrewarmPlanner;
  /** Optional hook to downsample training RGBA frames during Stage 2 SIFT decode. */
  readonly prewarmTraining?: {
    readonly maxImageSize?: number;
    readonly hasBudget: (bytes: number) => boolean;
    readonly reserveBudget?: (bytes: number) => boolean;
    readonly releaseBudget?: (bytes: number) => void;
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
  if (!ownsPool) {
    if (signal.aborted) {
      pool.terminateAll();
    } else {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const report = (progress: SfmProgress) => {
    options.onProgress?.(progress);
  };

  const featureStore = new SfmFeatureStore({
    cache,
    opfsDirectoryName,
    fingerprint,
    signal,
    onLog: options.onLog,
  });

  let coordinator: SfmMatchVerifyCoordinator | null = null;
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

    // Match/verify state initialized ahead of Stage 2 so persistent MatchSession can pipeline.
    const initialCachedBatch = hasAnyActiveMask
      ? new Map<string, SfmPairMatchRecord>()
      : await cache.readMatchBatch(fingerprint, signal);
    coordinator = new SfmMatchVerifyCoordinator({
      cache,
      pool,
      featureStore,
      initialFingerprint: fingerprint,
      initialCachedBatch,
      signal,
      abortRun: (reason) => runController.abort(reason),
      onProgress: report,
      onLog: options.onLog,
    });
    const prePhotoOrder = sortPhotosByName(prePhotoRefs).map((i) => prePhotoRefs[i].uuid);
    coordinator.openSession(prePhotoOrder);

    // 1. + 2. Overlap Stage 1 (EXIF/dimension prep) with Stage 2 (SIFT detection)
    const inFlightCodebookSamples = new Map<string, Float32Array>();
    const queuedOrProcessedDetect = new Set<string>();
    const detectQueue: Array<{ photo: PreparedSfmPhoto; blob: Blob | null }> = [];
    const detectWakeWaiters: Array<() => void> = [];
    const pendingFeatureWrites: Promise<void>[] = [];
    let stage1Done = false;
    let detectError: unknown = null;
    let detectedCount = 0;
    let detectTotalHint = activeEntries.length;
    let gpuSiftAvailable = true;
    let gpuSiftEverSucceeded = false;
    let gpuSiftConsecutiveFailures = 0;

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
      featureStore.setFeatureKey(
        photo.uuid,
        featureCacheKey(computeDetectFingerprint(settings, maskFp), photo.uuid),
      );
      detectQueue.push({ photo, blob });
      wakeDetectWorkers();
    };

    const detectOnePhoto = async (photo: PreparedSfmPhoto, passedBlob: Blob | null): Promise<void> => {
      signal.throwIfAborted();
      const key = featureStore.ensureFeatureKeyForSettings(
        photo.uuid,
        settings,
        computePhotoMaskFingerprint(photo),
      );

      const existing = await featureStore.loadFeatures(photo.uuid);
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
        const activeSession = coordinator!.activeMatchSession;
        const canUseGpuSift =
          gpuSiftAvailable &&
          settings.useGpuSift !== false &&
          !maskSpec &&
          !mightBeTiffBlob(blob) &&
          Boolean(activeSession?.isGpuActive && activeSession.detectPhotoGpu);

        let prewarmTarget: { readonly targetWidth: number; readonly targetHeight: number } | null = null;
        let reservedPrewarmBytes = 0;
        const releasePrewarmReservation = () => {
          if (reservedPrewarmBytes > 0) {
            options.prewarmTraining?.releaseBudget?.(reservedPrewarmBytes);
            reservedPrewarmBytes = 0;
          }
        };
        if (options.prewarmTraining && options.prewarmPlanner && photo.width > 0 && photo.height > 0) {
          try {
            const planned = options.prewarmPlanner({
              width: photo.width,
              height: photo.height,
              totalPhotos: detectTotalHint,
              maxImageSize: options.prewarmTraining.maxImageSize,
            });
            if (planned) {
              const fitsSource = canUseGpuSift
                // gpuSift keeps full native inputTex on GPU, so it can prewarm even if SfM size < 3DGS size.
                ? planned.targetWidth <= photo.width && planned.targetHeight <= photo.height
                : (() => {
                    const detectScaled = computeDetectScale(photo.width, photo.height, settings.maxImageSize);
                    return (
                      detectScaled.targetWidth >= planned.targetWidth &&
                      detectScaled.targetHeight >= planned.targetHeight
                    );
                  })();
              if (fitsSource) {
                const reqBytes = planned.targetWidth * planned.targetHeight * 4;
                const reserved = options.prewarmTraining.reserveBudget
                  ? options.prewarmTraining.reserveBudget(reqBytes)
                  : options.prewarmTraining.hasBudget(reqBytes);
                if (reserved) {
                  prewarmTarget = planned;
                  reservedPrewarmBytes = reqBytes;
                }
              }
            }
          } catch {
            releasePrewarmReservation();
            prewarmTarget = null;
          }
        }

        try {
          let gpuOut: Awaited<ReturnType<NonNullable<NonNullable<typeof activeSession>['detectPhotoGpu']>>> = null;
          if (canUseGpuSift) {
            let preDecoded: ImageBitmap | undefined;
            if (typeof createImageBitmap === 'function') {
              try {
                preDecoded = await createImageBitmap(blob);
              } catch {
                preDecoded = undefined;
              }
            }
            gpuOut = await activeSession!.detectPhotoGpu!({
              uuid: photo.uuid,
              blob,
              ...(preDecoded ? { bitmap: preDecoded } : {}),
              maxImageSize: settings.maxImageSize,
              maxKeypoints: DEFAULT_MAX_KEYPOINTS,
              contrastThreshold: DEFAULT_CONTRAST_THRESHOLD,
              ...(prewarmTarget ? { prewarmTarget } : {}),
            });
            if (gpuOut) {
              gpuSiftEverSucceeded = true;
              gpuSiftConsecutiveFailures = 0;
            } else if (preDecoded && photo.width >= 16 && photo.height >= 16) {
              gpuSiftConsecutiveFailures += 1;
              if (!gpuSiftEverSucceeded || gpuSiftConsecutiveFailures >= 3) {
                gpuSiftAvailable = false;
              }
            }
          }

          if (gpuOut) {
            if (
              options.prewarmTraining &&
              gpuOut.prewarmRgba &&
              gpuOut.prewarmWidth &&
              gpuOut.prewarmHeight
            ) {
              releasePrewarmReservation();
              options.prewarmTraining.onDecoded(photo.registeredName, {
                width: gpuOut.prewarmWidth,
                height: gpuOut.prewarmHeight,
                sourceWidth: photo.width,
                sourceHeight: photo.height,
                rgba: gpuOut.prewarmRgba,
              });
            }
            const gpuFeatures = {
              width: gpuOut.width,
              height: gpuOut.height,
              detectScale: gpuOut.detectScale,
              count: gpuOut.count,
              xyScaleRespAngle: gpuOut.xyScaleRespAngle,
              rgb: gpuOut.rgb,
              descriptorsU8: gpuOut.descriptorsU8,
            };
            if (trainImageIdx !== undefined && gpuFeatures.descriptorsU8.length >= SIFT_DESC_LEN) {
              inFlightCodebookSamples.set(
                photo.uuid,
                sampleImageRowsU8(
                  gpuFeatures.descriptorsU8,
                  SIFT_DESC_LEN,
                  prePerImageSamples,
                  1,
                  trainImageIdx,
                ),
              );
            }
            featureStore.rememberFeatures(photo.uuid, gpuFeatures);
            const writePromise = cache.writeFeatures(key, gpuFeatures, signal);
            writePromise.catch(() => {});
            pendingFeatureWrites.push(writePromise);
            if (!gpuOut.cachedOnGpu && gpuFeatures.descriptorsU8.length >= SIFT_DESC_LEN) {
              activeSession?.preloadDescriptor?.(photo.uuid, gpuFeatures.descriptorsU8);
            }
          } else {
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
              releasePrewarmReservation();
              options.prewarmTraining.onDecoded(photo.registeredName, {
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
                featureStore.rememberKeypoints(photo.uuid, {
                  width: out.width,
                  height: out.height,
                  detectScale: out.detectScale,
                  count: out.count,
                  xyScaleRespAngle: out.xyScaleRespAngle,
                  rgb: out.rgb,
                });
              } else {
                featureStore.setFeatureMeta(photo.uuid, {
                  width: out.width,
                  height: out.height,
                  detectScale: out.detectScale,
                  count: out.count,
                });
              }
            } else {
              featureStore.rememberFeatures(photo.uuid, out.features);
              const writePromise = cache.writeFeatures(key, out.features, signal);
              writePromise.catch(() => {});
              pendingFeatureWrites.push(writePromise);
              if (out.features.descriptorsU8.length >= SIFT_DESC_LEN) {
                coordinator!.activeMatchSession?.preloadDescriptor?.(
                  photo.uuid,
                  out.features.descriptorsU8,
                );
              }
            }
          }
        } finally {
          releasePrewarmReservation();
        }
      } else {
        handedBlob = null;
        if (existing.descriptorsU8.length >= SIFT_DESC_LEN) {
          coordinator!.activeMatchSession?.preloadDescriptor?.(
            photo.uuid,
            existing.descriptorsU8,
          );
        }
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
      if (!hasAnyActiveMask) {
        coordinator!.enqueueEarlyNeighbors(photo.uuid, earlyAdj);
      } else {
        coordinator!.detectedUuids.add(photo.uuid);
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
    const maxDetectQueueDepth = Math.max(8, 2 * detectWorkerCount);
    const detectQueueWaiters: Array<() => void> = [];
    const wakeDetectQueueWaiters = () => {
      while (detectQueueWaiters.length > 0) {
        detectQueueWaiters.shift()?.();
      }
    };
    const waitForDetectBackpressure = async (): Promise<void> => {
      while (
        detectQueue.length >= maxDetectQueueDepth &&
        !detectError &&
        !signal.aborted
      ) {
        let onAbort: (() => void) | undefined;
        try {
          await new Promise<void>((resolve) => {
            onAbort = () => {
              const idx = detectQueueWaiters.indexOf(resolve);
              if (idx >= 0) detectQueueWaiters.splice(idx, 1);
              resolve();
            };
            detectQueueWaiters.push(resolve);
            signal.addEventListener('abort', onAbort, { once: true });
          });
        } finally {
          if (onAbort) signal.removeEventListener('abort', onAbort);
        }
      }
    };

    const detectWorkers = Array.from({ length: detectWorkerCount }, async () => {
      for (;;) {
        if (detectError || signal.aborted) return;
        const next = detectQueue.shift();
        if (next && detectQueue.length < maxDetectQueueDepth) {
          wakeDetectQueueWaiters();
        }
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
            wakeDetectQueueWaiters();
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
          onPhotoPrepared: async (photo, _index, blob) => {
            await waitForDetectBackpressure();
            enqueueDetectPhoto(photo, blob);
          },
        },
      );
    } catch (err) {
      stage1Done = true;
      detectQueue.length = 0;
      wakeDetectWorkers();
      wakeDetectQueueWaiters();
      await Promise.allSettled(detectWorkers);
      await Promise.allSettled(pendingFeatureWrites);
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
    const matchBatchFingerprint = computeDetectFingerprint(settings, aggregateMaskFp);
    if (hasAnyActiveMask) {
      await coordinator.mergeCachedBatchForMask(matchBatchFingerprint);
    } else {
      coordinator.setMatchBatchFingerprint(matchBatchFingerprint);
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
      await Promise.allSettled(pendingFeatureWrites);
      throw detectError;
    }
    await Promise.all(pendingFeatureWrites);

    // All Stage 1 handoff blobs are no longer needed once Stage 2 finishes.
    blobHandoff?.clear();

    // Free idle detect WASM worker heaps, then unlock full CPU verification & fallback matching.
    pool.retireDetectWorkers();
    coordinator.unlockFullVerifyConcurrency();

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
      simTopIndex,
      simTopK,
      similarityMatrix,
    } = await selectPairs(
      preparedPhotos,
      strategy,
      featureStore.loadDescriptors,
      pool,
      report,
      sequentialOrderHint,
      inFlightCodebookSamples,
      coordinator.activeMatchSession,
    );
    inFlightCodebookSamples.clear();
    const pairsToMatch = extendClass
      ? filterExtendPairs(allCandidatePairs, extendClass.existingRegisteredUuids)
      : allCandidatePairs;

    // 4. Match & verify remaining net-new pairs using the warm MatchSession (or runMatchPairs fallback)
    const uncachedPairs: MatchPairDescriptor[] = coordinator.collectUncachedPairs(pairsToMatch);
    await coordinator.runMatchPass(uncachedPairs, {
      isRepair: false,
      finishSession: false,
    });

    // 4C. Automatic match-graph component bridge repair & low-degree camera rescue
    const verifiedPairKeys = coordinator.getVerifiedPairKeys();
    const rawBridgePairs = planBridgeRepairPairs(
      preparedPhotos,
      coordinator.verifiedMatches,
      verifiedPairKeys,
      vladVectors,
      vladVecLen,
      sequentialOrderHint,
      simTopIndex,
      simTopK,
      similarityMatrix,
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
      await coordinator.runMatchPass(bridgePairs, {
        isRepair: true,
        finishSession: true,
        ratioThreshold: BRIDGE_RATIO_THRESHOLD,
      });
    } else {
      await coordinator.finishSessionIfIdle();
    }

    await coordinator.flushIfDirty();

    // 5A. Try FastMap WebGPU Global SfM on the warm GPU device before closing it.
    let rawResult: SerializedReconstructResult | null = null;
    let rawKeypointsByUuid = new Map<string, Float32Array>();
    const activeForGlobal = coordinator.activeMatchSession;
    const canTryGlobalSfm =
      settings.useGpuGlobalSfm !== false &&
      !baseSession &&
      preparedPhotos.length >= 4 &&
      coordinator.verifiedMatches.length >= 3 &&
      Boolean(activeForGlobal?.isGpuActive && activeForGlobal.runGlobalSfmGpu);
    if (canTryGlobalSfm && !signal.aborted) {
      report({
        stage: 'reconstructing',
        label: 'Running GPU Global SfM (FastMap)',
        completed: 0,
        total: totalPhotos,
      });
      const uuidToIdx = new Map<string, number>();
      const globalImages: GlobalSfmImageInput[] = [];
      const loadedKps = new Array<Awaited<ReturnType<typeof featureStore.loadKeypoints>>>(preparedPhotos.length);
      const loadConcurrency = Math.max(1, Math.min(preparedPhotos.length, Math.max(4, pool.concurrency)));
      let nextKpIdx = 0;
      let loadFailed = false;
      await Promise.all(
        Array.from({ length: loadConcurrency }, async () => {
          while (!loadFailed && !signal.aborted) {
            const idx = nextKpIdx++;
            if (idx >= preparedPhotos.length) return;
            const kp = await featureStore.loadKeypoints(preparedPhotos[idx].uuid);
            if (!kp) {
              loadFailed = true;
              return;
            }
            loadedKps[idx] = kp;
          }
        }),
      );
      if (!loadFailed && !signal.aborted) {
        for (let i = 0; i < preparedPhotos.length; i++) {
          const photo = preparedPhotos[i];
          const kp = loadedKps[i]!;
          rawKeypointsByUuid.set(photo.uuid, kp.xyScaleRespAngle);
          // Skip 0-keypoint photos cleanly instead of aborting GPU Global SfM.
          if (kp.count === 0) continue;
          const xy = new Float32Array(kp.count * 2);
          for (let k = 0; k < kp.count; k++) {
            xy[k * 2] = kp.xyScaleRespAngle[k * 5];
            xy[k * 2 + 1] = kp.xyScaleRespAngle[k * 5 + 1];
          }
          const meta = photo.metadata as {
            focalLength35?: number;
            focalLength?: number;
            focalPlaneXRes?: number;
            focalPlaneResUnit?: number;
            orientation?: number;
          };
          const sensor = photo.sensor as {
            focal?: number;
            focalUnit?: string;
            sensorWidthMm?: number;
            pixelSize?: number;
          } | null;
          const turned = (typeof meta.orientation === 'number' ? meta.orientation : 1) >= 5;
          const alongSensorWidth = turned ? photo.height : photo.width;
          const sensorFocalMm =
            sensor && typeof sensor.focal === 'number' && Number.isFinite(sensor.focal) && sensor.focal > 0 && sensor.focalUnit !== 'px'
              ? sensor.focal
              : null;
          let focalPriorPx = Math.max(photo.width, photo.height) * 1.2;
          if (sensor && typeof sensor.focal === 'number' && Number.isFinite(sensor.focal) && sensor.focal > 0 && sensor.focalUnit === 'px') {
            focalPriorPx = sensor.focal;
          } else if (sensorFocalMm !== null && sensor && typeof sensor.sensorWidthMm === 'number' && Number.isFinite(sensor.sensorWidthMm) && sensor.sensorWidthMm > 0) {
            focalPriorPx = (sensorFocalMm / sensor.sensorWidthMm) * alongSensorWidth;
          } else if (sensorFocalMm !== null && sensor && typeof sensor.pixelSize === 'number' && Number.isFinite(sensor.pixelSize) && sensor.pixelSize > 0) {
            focalPriorPx = sensorFocalMm / sensor.pixelSize;
          } else if (typeof meta.focalLength35 === 'number' && Number.isFinite(meta.focalLength35) && meta.focalLength35 > 0) {
            focalPriorPx = (meta.focalLength35 / Math.hypot(36, 24)) * Math.hypot(photo.width, photo.height);
          } else {
            const focalMm =
              sensorFocalMm ??
              (typeof meta.focalLength === 'number' && Number.isFinite(meta.focalLength) && meta.focalLength > 0
                ? meta.focalLength
                : null);
            const fpRes = typeof meta.focalPlaneXRes === 'number' && Number.isFinite(meta.focalPlaneXRes) && meta.focalPlaneXRes > 0
              ? meta.focalPlaneXRes
              : null;
            if (focalMm !== null && fpRes !== null) {
              const unitMm = meta.focalPlaneResUnit === 3 ? 10 : meta.focalPlaneResUnit === 4 ? 1 : 25.4;
              const swMm = (alongSensorWidth / fpRes) * unitMm;
              if (swMm > 1 && swMm < 80) {
                focalPriorPx = (focalMm / swMm) * alongSensorWidth;
              }
            }
          }
          uuidToIdx.set(photo.uuid, globalImages.length);
          globalImages.push({
            uuid: photo.uuid,
            width: photo.width,
            height: photo.height,
            focalPriorPx,
            cx: (photo.width - 1) * 0.5,
            cy: (photo.height - 1) * 0.5,
            detectScale: kp.detectScale,
            sensorId: photo.sensorId ?? null,
            cameraGroupKey: photo.sensorGroupKey,
            xy,
            rgb: kp.rgb.length === kp.count * 3 ? kp.rgb : undefined,
          });
        }
      }
      if (!loadFailed && !signal.aborted && globalImages.length >= 4) {
        const globalPairs: GlobalSfmPairInput[] = [];
        for (const m of coordinator.verifiedMatches) {
          if (m.weak || !m.F || m.F.length !== 9 || m.inlierCount < 16) continue;
          const idxA = uuidToIdx.get(m.idA);
          const idxB = uuidToIdx.get(m.idB);
          if (idxA === undefined || idxB === undefined || idxA === idxB) continue;
          globalPairs.push({
            idxA,
            idxB,
            F: m.F,
            inliers: m.inliers,
            inlierCount: m.inlierCount,
          });
        }
        if (globalPairs.length >= 3) {
          const globalOut = await activeForGlobal!.runGlobalSfmGpu!(globalImages, globalPairs, {
            lensModel: settings.lensModel,
            cameraGrouping: settings.cameraGrouping,
            ...(settings.progressiveCameraModel !== undefined
              ? { progressiveCameraModel: settings.progressiveCameraModel }
              : {}),
          });
          if (globalOut?.accepted) {
            rawResult = globalOut.result;
            const st = globalOut.stats;
            const progMs = st.stageMs?.g4ProgCam;
            const progSuffix = progMs !== undefined ? `, progCam ${progMs.toFixed(1)}ms` : '';
            options.onLog?.(
              `FastMap GPU Global SfM accepted: ${st.registered}/${globalImages.length} cameras, ${st.points3D} points, median ${st.medianReprojPx.toFixed(2)}px, mean ${st.meanReprojPx.toFixed(2)}px${progSuffix}`,
              'info',
              'Sparse',
            );
            const progCamLogs = rawResult.summary?.progCamLogs;
            if (Array.isArray(progCamLogs)) {
              for (const msg of progCamLogs) {
                if (typeof msg === 'string') {
                  options.onLog?.(msg, 'info', 'Sparse');
                }
              }
            }
            coordinator.releaseMatchRetention();
          } else {
            options.onLog?.(
              `FastMap GPU Global SfM fell back to incremental SfM: ${globalOut?.rejectReason ?? 'unavailable'}`,
              'info',
              'Sparse',
            );
          }
        }
      }
    }

    // Release warm GPU worker and VRAM before launching the dedicated BA reconstruct worker.
    await coordinator.closeSession();
    // Free surplus CPU match/verify workers before launching the dedicated BA reconstruct worker.
    pool.retireSurplusCpuWorkers();

    if (!rawResult) {
      // 5B. Incremental sparse reconstruction fallback with live preview snapshots
      report({
        stage: 'reconstructing',
        label: 'Running incremental SfM',
        completed: 0,
        total: totalPhotos,
      });

      const assembled = await assembleWebSfmInputs({
        preparedPhotos,
        sensors,
        featureStore,
        verifiedMatches: coordinator.verifiedMatches,
        concurrency: pool.concurrency,
        signal,
      });
      rawKeypointsByUuid = assembled.rawKeypointsByUuid;
      // Release match retention maps so webSfmPairs owns inlier buffers for zero-copy transfer.
      coordinator.releaseMatchRetention();

      const refineIntrinsics = resolveRefineIntrinsics(settings.lensModel);
      const input: Record<string, unknown> = {
        images: assembled.webSfmImages,
        pairs: assembled.webSfmPairs,
        settings: {
          refineIntrinsics,
          rollingShutter: settings.rollingShutter ?? 'off',
        },
        ...(baseSession ? { base: buildExtendBasePayload(baseSession) } : {}),
      };

      rawResult = await pool.runSparseReconstruct(input, {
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
    }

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

    const built = await buildSfmSessionResult({
      rawResult,
      preparedPhotos,
      metaByUuid,
      uuidToPath,
      pathToUuid,
      sensorIdByGroupKey: prepared.sensorIdByGroupKey,
      featureMetaByUuid: featureStore.featureMetaByUuid,
      rawKeypointsByUuid,
      opfsDirectoryName,
      fingerprint,
      settings,
      overlay: options.overlay,
      signal,
    });

    report({
      stage: 'finalizing',
      label: 'Reconstruction complete',
      completed: 1,
      total: 1,
      registeredCameras: built.commit.cameraCount,
      sparsePoints: built.commit.pointCount,
    });

    return {
      commit: built.commit,
      sessionLayer: built.sessionLayer,
      secondaryModels: built.secondaryModels,
      secondaryModelPayloads: built.secondaryModelPayloads,
      bakedCopies: built.bakedCopies,
      preparedPhotos: built.preparedPhotoRefs,
      rawKeypointsByUuid,
    };
  } finally {
    await coordinator?.closeSessionSafe();
    signal.removeEventListener('abort', onExternalAbort);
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
