import { pairCacheKey, type SfmCache } from './cache';
import { MIN_GPU_VERIFY_POINTS } from './gpuVerify';
import type { SfmFeatureStore } from './sfmFeatureStore';
import { SIFT_KP_STRIDE } from './siftParse';
import type { SfmFeatureRecord, SfmPairMatchRecord, SfmProgress } from './types';
import type {
  MatchPairDescriptor,
  MatchSession,
  RawPairMatchResult,
  SfmWorkerPool,
  VerifyPairOutput,
} from './workerPool';
import { buildProsacOrder } from './workerUtils';

export const DEFAULT_MIN_VERIFIED_INLIERS = 15;
export const DEFAULT_MIN_INLIER_RATIO = 0.15;
export const BRIDGE_MIN_INLIER_RATIO = 0.12;
export const BRIDGE_RATIO_THRESHOLD = 0.85;
export const BRIDGE_MIN_REPAIR_INLIERS = 20;
export const DEFAULT_VERIFY_THRESH_PX = 2.0;
export const SKIP_HOMOGRAPHY_THRESHOLD = 1e9;
export const MATCH_BATCH_FLUSH_PAIRS = 2000;
export const MATCH_BATCH_FLUSH_INTERVAL_MS = 15_000;
export const GPU_VERIFY_MIN_POINTS = Math.max(MIN_GPU_VERIFY_POINTS, 128);
export const GPU_VERIFY_BATCH_SIZE = 16;

function sanitizeDetectScale(scale: number): number {
  return Number.isFinite(scale) && scale > 0 ? Math.min(1, scale) : 1;
}

function clampVerifyScaleFactor(detectScale: number): number {
  if (!Number.isFinite(detectScale) || !(detectScale > 0) || detectScale >= 1) return 1;
  const raw = 1 / detectScale;
  return raw < 1.05 ? 1 : Math.min(8, raw);
}

export function packMatchedCoords(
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

export function filterVerifiedInliers(pairs: Uint32Array, mask: Float32Array): Uint32Array {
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

export interface SfmMatchVerifyCoordinatorOptions {
  readonly cache: SfmCache;
  readonly pool: SfmWorkerPool;
  readonly featureStore: SfmFeatureStore;
  readonly initialFingerprint: string;
  readonly initialCachedBatch: Map<string, SfmPairMatchRecord>;
  readonly signal: AbortSignal;
  readonly abortRun: (reason: unknown) => void;
  readonly onProgress: (progress: SfmProgress) => void;
  readonly onLog?: (message: string, level: string, category: string) => void;
}

/**
 * Coordinates pipelined matching, backpressured geometric verification,
 * debounced match-batch OPFS flushing, and the unified Stage 4 / Stage 4C pass runner.
 */
export class SfmMatchVerifyCoordinator {
  private readonly cache: SfmCache;
  private readonly pool: SfmWorkerPool;
  private readonly featureStore: SfmFeatureStore;
  private readonly signal: AbortSignal;
  private readonly abortRun: (reason: unknown) => void;
  private readonly onProgress: (progress: SfmProgress) => void;
  private readonly onLog?: (message: string, level: string, category: string) => void;

  private matchBatchFingerprint: string;
  private cachedBatch: Map<string, SfmPairMatchRecord>;
  readonly updatedBatch: Map<string, SfmPairMatchRecord>;
  readonly verifiedMatches: SfmPairMatchRecord[] = [];
  private readonly verifiedMatchIndexByKey = new Map<string, number>();
  readonly verifiedPairKeys = new Set<string>();
  readonly dispatchedPairKeys = new Set<string>();
  readonly repairPairKeys = new Set<string>();
  readonly detectedUuids = new Set<string>();

  private batchDirty = false;
  private dirtySinceFlush = 0;
  private lastBatchFlushAt = Date.now();
  private activeFlush: Promise<void> | null = null;
  private flushQueued = false;

  private readonly verifyQueue: RawPairMatchResult[] = [];
  private maxVerifyConcurrency: number;
  private readonly maxGpuVerifyBatches = 2;
  private readonly maxVerifyQueueDepth: number;
  private activeGpuVerifyBatches = 0;
  private activeCpuVerifyCount = 0;
  private pumpScheduled = false;
  private totalMatchCount = 0;
  private matchedCount = 0;
  private verifiedCount = 0;
  private maxReportedMatchProgress = 0;
  private verifyUsedCallback = false;
  private verifyError: unknown = null;
  private matchProgressEnabled = false;
  private readonly verifyIdleWaiters: Array<() => void> = [];
  private readonly verifyResumeWaiters: Array<() => void> = [];

  private matchSession: MatchSession | null = null;

  constructor(options: SfmMatchVerifyCoordinatorOptions) {
    this.cache = options.cache;
    this.pool = options.pool;
    this.featureStore = options.featureStore;
    this.matchBatchFingerprint = options.initialFingerprint;
    this.cachedBatch = options.initialCachedBatch;
    this.updatedBatch = new Map<string, SfmPairMatchRecord>(options.initialCachedBatch);
    for (const [k, v] of options.initialCachedBatch) {
      if (v.inlierCount > 0 && !v.weak) this.verifiedPairKeys.add(k);
    }
    this.signal = options.signal;
    this.abortRun = options.abortRun;
    this.onProgress = options.onProgress;
    this.onLog = options.onLog;
    // Cap verify concurrency during Stage 2 so CPU RANSAC doesn't starve SIFT detection.
    this.maxVerifyConcurrency = Math.max(1, Math.floor(this.pool.concurrency / 4));
    this.maxVerifyQueueDepth = Math.max(1, this.pool.concurrency) * 4;
  }

  get activeMatchSession(): MatchSession | null {
    return this.matchSession;
  }

  openSession(photoOrder: readonly string[]): MatchSession | null {
    if (typeof this.pool.openMatchSession !== 'function') return null;
    this.matchSession = this.pool.openMatchSession(this.featureStore.loadDescriptors, {
      deferCpuFallback: true,
      photoOrder,
      beforeDispatch: this.beforeMatchDispatch,
      onPairDone: (item) => {
        this.verifyUsedCallback = true;
        this.matchedCount++;
        this.reportMatchVerifyProgress();
        if (!this.verifyError && item) {
          this.verifyQueue.push(item);
          this.schedulePumpVerify();
        }
      },
    });
    return this.matchSession;
  }

  async mergeCachedBatchForMask(fingerprint: string): Promise<void> {
    this.matchBatchFingerprint = fingerprint;
    this.cachedBatch = await this.cache.readMatchBatch(fingerprint, this.signal);
    for (const [k, v] of this.cachedBatch) {
      this.updatedBatch.set(k, v);
      if (v.inlierCount > 0 && !v.weak) this.verifiedPairKeys.add(k);
    }
  }

  setMatchBatchFingerprint(fingerprint: string): void {
    this.matchBatchFingerprint = fingerprint;
  }

  unlockFullVerifyConcurrency(): void {
    this.maxVerifyConcurrency = Math.max(1, this.pool.concurrency);
    this.schedulePumpVerify();
    this.matchSession?.setAllowCpuFallback(true);
  }

  enqueueEarlyNeighbors(uuid: string, earlyAdj: ReadonlyMap<string, string[]>): void {
    this.detectedUuids.add(uuid);
    if (!this.matchSession || earlyAdj.size === 0 || this.verifyError) return;
    const neighbors = earlyAdj.get(uuid);
    if (!neighbors || neighbors.length === 0) return;
    const toEnqueue: MatchPairDescriptor[] = [];
    for (const other of neighbors) {
      if (!this.detectedUuids.has(other)) continue;
      const pairKey = pairCacheKey(uuid, other);
      if (this.dispatchedPairKeys.has(pairKey)) continue;
      this.dispatchedPairKeys.add(pairKey);
      const cachedMatch = this.cachedBatch.get(pairKey);
      if (cachedMatch) {
        if (cachedMatch.inlierCount > 0) {
          this.pushVerifiedMatch(pairKey, cachedMatch);
        }
      } else {
        this.totalMatchCount++;
        toEnqueue.push(uuid <= other ? { idA: uuid, idB: other } : { idA: other, idB: uuid });
      }
    }
    if (toEnqueue.length > 0) {
      this.matchSession.enqueuePairs(toEnqueue);
    }
  }

  collectUncachedPairs(pairsToMatch: readonly MatchPairDescriptor[]): MatchPairDescriptor[] {
    this.matchProgressEnabled = true;
    const uncachedPairs: MatchPairDescriptor[] = [];
    for (const pair of pairsToMatch) {
      const pairKey = pairCacheKey(pair.idA, pair.idB);
      if (this.dispatchedPairKeys.has(pairKey)) continue;
      this.dispatchedPairKeys.add(pairKey);
      const cachedMatch = this.cachedBatch.get(pairKey);
      if (cachedMatch) {
        if (cachedMatch.inlierCount > 0) {
          this.pushVerifiedMatch(pairKey, cachedMatch);
        }
      } else {
        uncachedPairs.push(pair);
      }
    }
    return uncachedPairs;
  }

  /**
   * Unified runner for both Stage 4 (main match/verify) and Stage 4C (bridge repair).
   */
  async runMatchPass(
    pairs: readonly MatchPairDescriptor[],
    options: {
      readonly isRepair: boolean;
      readonly finishSession: boolean;
      readonly ratioThreshold?: number;
    },
  ): Promise<void> {
    if (options.isRepair) {
      for (const p of pairs) {
        const key = pairCacheKey(p.idA, p.idB);
        this.dispatchedPairKeys.add(key);
        this.repairPairKeys.add(key);
      }
    }
    this.totalMatchCount += pairs.length;
    this.reportMatchVerifyProgress();

    try {
      if (this.matchSession) {
        if (pairs.length > 0) {
          const pairOverrides =
            options.ratioThreshold !== undefined
              ? { ratioThreshold: options.ratioThreshold }
              : undefined;
          this.matchSession.enqueuePairs(pairs, pairOverrides);
        }
        if (options.finishSession) {
          await this.matchSession.finish();
        } else {
          await this.matchSession.drain();
        }
      } else if (pairs.length > 0 || !options.isRepair) {
        this.verifyUsedCallback = false;
        const baseMatched = this.totalMatchCount - pairs.length;
        const matchSummary = await this.pool.runMatchPairs(pairs, this.featureStore.loadDescriptors, {
          ...(options.ratioThreshold !== undefined ? { ratioThreshold: options.ratioThreshold } : {}),
          beforeDispatch: this.beforeMatchDispatch,
          onPairDone: (item, completed) => {
            this.verifyUsedCallback = true;
            this.matchedCount = Math.max(
              this.matchedCount,
              options.isRepair ? baseMatched + completed : completed,
            );
            this.reportMatchVerifyProgress();
            if (!this.verifyError && item) {
              this.verifyQueue.push(item);
              this.schedulePumpVerify();
            }
          },
        });

        // Fallback for mocked pools that return results without calling onPairDone.
        if (!this.verifyUsedCallback && matchSummary.results.length > 0 && !this.verifyError) {
          this.matchedCount = this.totalMatchCount;
          this.reportMatchVerifyProgress();
          for (const raw of matchSummary.results) {
            if (raw) this.verifyQueue.push(raw);
          }
          this.pumpVerify();
        }
      }
    } catch (err) {
      this.verifyQueue.length = 0;
      throw err;
    } finally {
      if (this.verifyError || this.signal.aborted) {
        this.verifyQueue.length = 0;
      }
      await this.waitForVerifyDrain();
    }
    if (this.verifyError) {
      throw this.verifyError;
    }
  }

  async finishSessionIfIdle(): Promise<void> {
    if (this.matchSession) {
      await this.matchSession.finish();
    }
  }

  async flushIfDirty(): Promise<void> {
    while (this.activeFlush) {
      await this.activeFlush;
    }
    if (this.batchDirty) {
      await this.cache.writeMatchBatch(this.matchBatchFingerprint, this.updatedBatch.values(), this.signal);
      this.batchDirty = false;
    }
  }

  async closeSession(): Promise<void> {
    if (this.matchSession) {
      const session = this.matchSession;
      this.matchSession = null;
      await session.close();
    }
  }

  async closeSessionSafe(): Promise<void> {
    if (this.matchSession) {
      const session = this.matchSession;
      this.matchSession = null;
      await session.close().catch(() => {});
    }
  }

  getTriedPairKeys(): Set<string> {
    return new Set<string>([...this.updatedBatch.keys(), ...this.dispatchedPairKeys]);
  }

  getVerifiedPairKeys(): Set<string> {
    return new Set<string>(this.verifiedPairKeys);
  }

  releaseMatchRetention(): void {
    this.updatedBatch.clear();
    this.verifiedMatches.length = 0;
    this.verifiedMatchIndexByKey.clear();
  }

  private pushVerifiedMatch(key: string, record: SfmPairMatchRecord): void {
    const existingIdx = this.verifiedMatchIndexByKey.get(key);
    if (existingIdx !== undefined) {
      this.verifiedMatches[existingIdx] = record;
    } else {
      this.verifiedMatchIndexByKey.set(key, this.verifiedMatches.length);
      this.verifiedMatches.push(record);
    }
  }

  private readonly beforeMatchDispatch = async (): Promise<void> => {
    await this.waitForVerifyBackpressure();
    this.signal.throwIfAborted();
  };

  private maybeFlushMatchBatch(force = false): void {
    if (!this.batchDirty && !force) return;
    const now = Date.now();
    if (
      !force &&
      this.dirtySinceFlush < MATCH_BATCH_FLUSH_PAIRS &&
      now - this.lastBatchFlushAt < MATCH_BATCH_FLUSH_INTERVAL_MS
    ) {
      return;
    }
    if (this.activeFlush) {
      this.flushQueued = true;
      return;
    }
    this.dirtySinceFlush = 0;
    this.lastBatchFlushAt = now;
    this.batchDirty = false;
    const snapshot = Array.from(this.updatedBatch.values());
    this.activeFlush = (async () => {
      try {
        await this.cache.writeMatchBatch(this.matchBatchFingerprint, snapshot, this.signal);
      } catch (err) {
        if (!this.signal.aborted) {
          this.batchDirty = true;
          this.onLog?.(
            `Deferred match cache flush failed: ${err instanceof Error ? err.message : String(err)}`,
            'warn',
            'Cache',
          );
        }
      } finally {
        this.activeFlush = null;
        if (this.flushQueued && this.batchDirty && !this.signal.aborted) {
          this.flushQueued = false;
          this.maybeFlushMatchBatch(true);
        } else {
          this.flushQueued = false;
        }
      }
    })();
  }

  private drainVerifyResumeWaiters(): void {
    while (this.verifyResumeWaiters.length > 0) {
      this.verifyResumeWaiters.shift()?.();
    }
  }

  private notifyVerifyIdle(): void {
    if (
      this.activeGpuVerifyBatches === 0 &&
      this.activeCpuVerifyCount === 0 &&
      this.verifyQueue.length === 0
    ) {
      while (this.verifyIdleWaiters.length > 0) {
        this.verifyIdleWaiters.shift()?.();
      }
    }
  }

  private reportMatchVerifyProgress(): void {
    if (!this.matchProgressEnabled) return;
    const totalSteps = Math.max(1, this.totalMatchCount * 2);
    const rawCombined = Math.min(totalSteps, this.matchedCount + this.verifiedCount);
    if (rawCombined > this.maxReportedMatchProgress) {
      this.maxReportedMatchProgress = rawCombined;
    }
    this.onProgress({
      stage: 'matching',
      label: `Matching (${this.matchedCount}/${Math.max(1, this.totalMatchCount)}) · Verifying (${this.verifiedCount}/${Math.max(1, this.totalMatchCount)})`,
      completed: this.maxReportedMatchProgress,
      total: totalSteps,
    });
  }

  private async waitForVerifyBackpressure(): Promise<void> {
    while (this.verifyQueue.length >= this.maxVerifyQueueDepth && !this.verifyError && !this.signal.aborted) {
      let onAbort: (() => void) | undefined;
      try {
        await new Promise<void>((resolve) => {
          onAbort = () => {
            const idx = this.verifyResumeWaiters.indexOf(resolve);
            if (idx >= 0) this.verifyResumeWaiters.splice(idx, 1);
            resolve();
          };
          this.verifyResumeWaiters.push(resolve);
          this.signal.addEventListener('abort', onAbort, { once: true });
        });
      } finally {
        if (onAbort) this.signal.removeEventListener('abort', onAbort);
      }
    }
  }

  private async waitForVerifyDrain(): Promise<void> {
    this.drainVerifyResumeWaiters();
    if (this.verifyQueue.length > 0 && !this.verifyError && !this.signal.aborted) {
      this.pumpVerify();
    }
    if (
      this.activeGpuVerifyBatches > 0 ||
      this.activeCpuVerifyCount > 0 ||
      this.verifyQueue.length > 0
    ) {
      await new Promise<void>((resolve) => {
        this.verifyIdleWaiters.push(resolve);
        this.notifyVerifyIdle();
      });
    }
    while (this.activeFlush) {
      await this.activeFlush;
    }
  }

  private commitVerifiedPairResult(
    raw: RawPairMatchResult,
    featA: Pick<SfmFeatureRecord, 'width' | 'height'>,
    featB: Pick<SfmFeatureRecord, 'width' | 'height'>,
    verified: VerifyPairOutput | null,
    minInlierRatio: number,
  ): void {
    const key = pairCacheKey(raw.idA, raw.idB);
    const isRepair = this.repairPairKeys.has(key);
    const inliers = verified ? filterVerifiedInliers(raw.pairs, verified.inlierMask) : new Uint32Array(0);
    const inlierCount = inliers.length >>> 1;
    const ratioOk = inlierCount >= 30 || (raw.count > 0 && inlierCount / raw.count >= minInlierRatio);
    const defaultRatioOk = raw.count > 0 && inlierCount / raw.count >= DEFAULT_MIN_INLIER_RATIO;
    const repairStrongOk = !isRepair || inlierCount >= BRIDGE_MIN_REPAIR_INLIERS || defaultRatioOk;
    const uniqueMin = Math.max(8, Math.ceil(inlierCount * 0.35));
    let spreadOk = true;
    if (verified?.spread) {
      const minExtentA = Math.min(12, Math.min(featA.width, featA.height) * 0.03);
      const minExtentB = Math.min(12, Math.min(featB.width, featB.height) * 0.03);
      spreadOk =
        verified.spread.uniqueA >= uniqueMin &&
        verified.spread.uniqueB >= uniqueMin &&
        verified.spread.extentA >= minExtentA &&
        verified.spread.extentB >= minExtentB;
    }
    const fFlat = verified ? verified.F.flat() : null;
    const fFinite = fFlat !== null && fFlat.length === 9 && fFlat.every(Number.isFinite);
    const geometryOk = inlierCount >= DEFAULT_MIN_VERIFIED_INLIERS && spreadOk && fFinite;
    const accepted = geometryOk && ratioOk && repairStrongOk;
    const weak = geometryOk && !accepted;
    const kept = accepted || weak;
    const record: SfmPairMatchRecord = {
      idA: raw.idA,
      idB: raw.idB,
      inliers: kept ? inliers : new Uint32Array(0),
      F: kept && fFlat ? fFlat : null,
      inlierCount: kept ? inlierCount : 0,
      ...(weak ? { weak: true } : {}),
    };
    const prev = this.updatedBatch.get(key);
    const keepPrevWeak =
      prev !== undefined &&
      prev.inlierCount > 0 &&
      prev.weak === true &&
      (record.inlierCount === 0 || (record.weak === true && record.inlierCount < prev.inlierCount));
    if (keepPrevWeak) {
      return;
    }
    this.updatedBatch.set(key, record);
    this.batchDirty = true;
    this.dirtySinceFlush++;
    this.maybeFlushMatchBatch();
    if (record.inlierCount > 0) {
      this.pushVerifiedMatch(key, record);
      if (!record.weak) {
        this.verifiedPairKeys.add(key);
      }
    }
  }

  private async verifyOnePair(raw: RawPairMatchResult, minInlierRatio: number): Promise<void> {
    const key = pairCacheKey(raw.idA, raw.idB);
    if (raw.count < 8) {
      const prev = this.updatedBatch.get(key);
      if (prev !== undefined && prev.inlierCount > 0 && prev.weak === true) {
        return;
      }
      const empty: SfmPairMatchRecord = {
        idA: raw.idA,
        idB: raw.idB,
        inliers: new Uint32Array(0),
        F: null,
        inlierCount: 0,
      };
      this.updatedBatch.set(key, empty);
      this.batchDirty = true;
      this.dirtySinceFlush++;
      this.maybeFlushMatchBatch();
      return;
    }

    const [featA, featB] = await Promise.all([
      this.featureStore.loadKeypoints(raw.idA),
      this.featureStore.loadKeypoints(raw.idB),
    ]);
    if (!featA || !featB) return;

    const detectScale = Math.min(
      sanitizeDetectScale(featA.detectScale),
      sanitizeDetectScale(featB.detectScale),
    );
    const scaleFactor = clampVerifyScaleFactor(detectScale);
    const { ptsA, ptsB } = packMatchedCoords(featA, featB, raw.pairs);
    const distances = raw.distances.length >= raw.count ? raw.distances : null;
    const order = distances ? buildProsacOrder(distances, raw.count) : null;
    const verified = await this.pool.runVerifyPair({
      ptsA,
      ptsB,
      order,
      distances,
      ransacThreshPx: DEFAULT_VERIFY_THRESH_PX * scaleFactor,
      hSkipBelow: SKIP_HOMOGRAPHY_THRESHOLD,
    });
    this.commitVerifiedPairResult(raw, featA, featB, verified, minInlierRatio);
  }

  private async verifyBatchOnGpu(items: readonly RawPairMatchResult[]): Promise<void> {
    const loaded = await Promise.all(
      items.map(async (raw) => {
        const [featA, featB] = await Promise.all([
          this.featureStore.loadKeypoints(raw.idA),
          this.featureStore.loadKeypoints(raw.idB),
        ]);
        if (!featA || !featB) return null;
        const detectScale = Math.min(
          sanitizeDetectScale(featA.detectScale),
          sanitizeDetectScale(featB.detectScale),
        );
        const scaleFactor = clampVerifyScaleFactor(detectScale);
        const { ptsA, ptsB } = packMatchedCoords(featA, featB, raw.pairs);
        const order =
          raw.distances.length >= raw.count ? buildProsacOrder(raw.distances, raw.count) : null;
        return {
          raw,
          featA,
          featB,
          ptsA,
          ptsB,
          order,
          ransacThreshPx: DEFAULT_VERIFY_THRESH_PX * scaleFactor,
        };
      }),
    );
    const ready = loaded.filter((x): x is NonNullable<typeof x> => x !== null);
    if (ready.length === 0) return;

    const gpuResults = await this.matchSession?.verifyBatchGpu?.(
      ready.map((item) => ({
        ptsA: item.ptsA,
        ptsB: item.ptsB,
        count: item.raw.count,
        order: item.order,
        ransacThreshPx: item.ransacThreshPx,
      })),
    );
    if (gpuResults && gpuResults.length === ready.length) {
      const fallbackItems: typeof ready = [];
      for (let i = 0; i < ready.length; i++) {
        const item = ready[i];
        const res = gpuResults[i];
        if (res === null) {
          fallbackItems.push(item);
          continue;
        }
        const key = pairCacheKey(item.raw.idA, item.raw.idB);
        const minInlierRatio = this.repairPairKeys.has(key)
          ? BRIDGE_MIN_INLIER_RATIO
          : DEFAULT_MIN_INLIER_RATIO;
        this.commitVerifiedPairResult(item.raw, item.featA, item.featB, res, minInlierRatio);
      }
      if (fallbackItems.length > 0) {
        await Promise.all(
          fallbackItems.map(async (item) => {
            const key = pairCacheKey(item.raw.idA, item.raw.idB);
            const minInlierRatio = this.repairPairKeys.has(key)
              ? BRIDGE_MIN_INLIER_RATIO
              : DEFAULT_MIN_INLIER_RATIO;
            const detached = item.ptsA.byteLength === 0 || item.ptsB.byteLength === 0;
            const coords = detached
              ? packMatchedCoords(item.featA, item.featB, item.raw.pairs)
              : { ptsA: item.ptsA, ptsB: item.ptsB };
            const distances = item.raw.distances.length >= item.raw.count ? item.raw.distances : null;
            const order =
              item.order && item.order.byteLength > 0
                ? item.order
                : distances
                  ? buildProsacOrder(distances, item.raw.count)
                  : null;
            const verified = await this.pool.runVerifyPair({
              ptsA: coords.ptsA,
              ptsB: coords.ptsB,
              order,
              distances,
              ransacThreshPx: item.ransacThreshPx,
              hSkipBelow: SKIP_HOMOGRAPHY_THRESHOLD,
            });
            this.commitVerifiedPairResult(item.raw, item.featA, item.featB, verified, minInlierRatio);
          }),
        );
      }
      return;
    }

    // Fallback cleanly to CPU WASM verify per pair when GPU batch returns null.
    await Promise.all(
      ready.map(async (item) => {
        const key = pairCacheKey(item.raw.idA, item.raw.idB);
        const minInlierRatio = this.repairPairKeys.has(key)
          ? BRIDGE_MIN_INLIER_RATIO
          : DEFAULT_MIN_INLIER_RATIO;
        const detached = item.ptsA.byteLength === 0 || item.ptsB.byteLength === 0;
        const coords = detached
          ? packMatchedCoords(item.featA, item.featB, item.raw.pairs)
          : { ptsA: item.ptsA, ptsB: item.ptsB };
        const distances = item.raw.distances.length >= item.raw.count ? item.raw.distances : null;
        const order =
          item.order && item.order.byteLength > 0
            ? item.order
            : distances
              ? buildProsacOrder(distances, item.raw.count)
              : null;
        const verified = await this.pool.runVerifyPair({
          ptsA: coords.ptsA,
          ptsB: coords.ptsB,
          order,
          distances,
          ransacThreshPx: item.ransacThreshPx,
          hSkipBelow: SKIP_HOMOGRAPHY_THRESHOLD,
        });
        this.commitVerifiedPairResult(item.raw, item.featA, item.featB, verified, minInlierRatio);
      }),
    );
  }

  private schedulePumpVerify(): void {
    if (this.pumpScheduled) return;
    this.pumpScheduled = true;
    queueMicrotask(() => {
      this.pumpScheduled = false;
      if (!this.verifyError && !this.signal.aborted) {
        this.pumpVerify();
      }
    });
  }

  private pumpVerify(): void {
    const canGpuBatch = Boolean(
      this.matchSession?.isGpuActive && this.matchSession.verifyBatchGpu,
    );
    while (
      canGpuBatch &&
      this.activeGpuVerifyBatches < this.maxGpuVerifyBatches &&
      this.verifyQueue.length > 0 &&
      !this.verifyError
    ) {
      const batch: RawPairMatchResult[] = [];
      for (let i = 0; i < this.verifyQueue.length && batch.length < GPU_VERIFY_BATCH_SIZE; ) {
        if (this.verifyQueue[i].count >= GPU_VERIFY_MIN_POINTS) {
          batch.push(this.verifyQueue.splice(i, 1)[0]);
        } else {
          i++;
        }
      }
      if (batch.length === 0) break;
      if (this.verifyQueue.length < this.maxVerifyQueueDepth) {
        this.drainVerifyResumeWaiters();
      }
      this.activeGpuVerifyBatches++;
      void (async () => {
        try {
          this.signal.throwIfAborted();
          await this.verifyBatchOnGpu(batch);
          this.verifiedCount += batch.length;
          this.reportMatchVerifyProgress();
        } catch (err) {
          if (!this.verifyError) {
            this.verifyError = err;
            this.verifyQueue.length = 0;
            this.drainVerifyResumeWaiters();
            this.abortRun(err);
          }
        } finally {
          this.activeGpuVerifyBatches--;
          this.pumpVerify();
          this.notifyVerifyIdle();
        }
      })();
    }

    while (
      this.activeCpuVerifyCount < this.maxVerifyConcurrency &&
      this.verifyQueue.length > 0 &&
      !this.verifyError
    ) {
      let pickIdx = -1;
      if (!canGpuBatch) {
        pickIdx = 0;
      } else {
        for (let i = 0; i < this.verifyQueue.length; i++) {
          if (this.verifyQueue[i].count < GPU_VERIFY_MIN_POINTS) {
            pickIdx = i;
            break;
          }
        }
      }
      if (pickIdx < 0) break;
      const raw = this.verifyQueue.splice(pickIdx, 1)[0];
      if (this.verifyQueue.length < this.maxVerifyQueueDepth) {
        this.drainVerifyResumeWaiters();
      }
      this.activeCpuVerifyCount++;
      const key = pairCacheKey(raw.idA, raw.idB);
      const minInlierRatio = this.repairPairKeys.has(key)
        ? BRIDGE_MIN_INLIER_RATIO
        : DEFAULT_MIN_INLIER_RATIO;
      void (async () => {
        try {
          this.signal.throwIfAborted();
          await this.verifyOnePair(raw, minInlierRatio);
          this.verifiedCount++;
          this.reportMatchVerifyProgress();
        } catch (err) {
          if (!this.verifyError) {
            this.verifyError = err;
            this.verifyQueue.length = 0;
            this.drainVerifyResumeWaiters();
            this.abortRun(err);
          }
        } finally {
          this.activeCpuVerifyCount--;
          this.pumpVerify();
          this.notifyVerifyIdle();
        }
      })();
    }
  }
}
