import type { GpuVladTopKResult } from './gpuVlad';
import type { GpuVerifyPairInput, GpuVerifyPairResult } from './gpuVerify';
import type {
  GlobalSfmImageInput,
  GlobalSfmOptions,
  GlobalSfmPairInput,
  GlobalSfmResult,
} from './sfmReconstructProtocol';
import { addTransferableIfOwned } from '../utils/transferables';
import { GpuDescriptorLru } from './gpuDescriptorLru';
import type {
  GpuMatchBatchItemResult,
  GpuMatchBatchPairInput,
  GpuMatchWorkerRequest,
  GpuMatchWorkerResponse,
  GpuSiftWorkerOutput,
} from './matchGpuProtocol';
import type { MatchVerifyWorkerRequest, MatchVerifyWorkerResponse } from './matchVerifyProtocol';
import type {
  LoadDescriptorsFn,
  LoadedDescriptors,
  MatchPairDescriptor,
  MatchPairsOptions,
  MatchPairsSummary,
  RawPairMatchResult,
} from './matchTypes';
import { toErrorMessage } from './workerUtils';

export { addTransferableIfOwned };

export const DEFAULT_GPU_CACHE_BUDGET_BYTES = 384 * 1024 * 1024;
export const GPU_MIN_CACHE_BUDGET_BYTES = 16 * 1024 * 1024;
export const GPU_DEFAULT_AVG_ENTRY_BYTES = 1_350_000;
export const DEFAULT_SIFT_DIM = 128;
export const DEFAULT_RATIO_THRESHOLD = 0.8;
export const GPU_MIN_TILE_SIZE = 8;
export const GPU_MAX_TILE_SIZE = 36;
export const GPU_PIPELINE_DEPTH = 8;
export const GPU_BATCH_SIZE = 8;
export const GPU_MAX_INFLIGHT_BATCHES = 2;
export const GPU_MAX_MATCH_ATTEMPTS = 3;
export const GPU_MIN_BUFFER_BYTES = 16;

export interface MatchSessionPairOptions {
  readonly ratioThreshold?: number;
  readonly crossCheck?: boolean;
}

export interface OpenMatchSessionOptions extends MatchPairsOptions {
  readonly deferCpuFallback?: boolean;
  readonly photoOrder?: readonly string[];
}

export interface MatchSessionDetectGpuOptions {
  readonly uuid: string;
  readonly blob: Blob;
  readonly bitmap?: ImageBitmap;
  readonly maxImageSize: number;
  readonly contrastThreshold?: number;
  readonly maxKeypoints?: number;
  readonly maxOrientations?: number;
  readonly faintRetry?: boolean;
  readonly prewarmTarget?: { readonly targetWidth: number; readonly targetHeight: number } | null;
}

export interface MatchSession {
  readonly isGpuActive: boolean;
  preloadDescriptor?(id: string, desc: Uint8Array | Float32Array): void;
  detectPhotoGpu?(options: MatchSessionDetectGpuOptions): Promise<GpuSiftWorkerOutput | null>;
  encodeVladBatchGpu?(
    images: readonly Uint8Array[],
    codebook: Float32Array,
    dim: number,
    words: number,
  ): Promise<Float32Array | null>;
  encodeVladResidentBatchGpu?(
    ids: readonly string[],
    codebook: Float32Array,
    dim: number,
    words: number,
  ): Promise<(Float32Array | null)[] | null>;
  runGlobalSfmGpu?(
    images: readonly GlobalSfmImageInput[],
    pairs: readonly GlobalSfmPairInput[],
    options?: Omit<GlobalSfmOptions, 'onLog' | 'onProgress'>,
  ): Promise<GlobalSfmResult | null>;
  topKVladGpu?(
    vectors: Float32Array,
    count: number,
    dim: number,
    k: number,
  ): Promise<GpuVladTopKResult | null>;
  trainCodebookGpu?(
    samples: Float32Array,
    dim: number,
    words: number,
    iterations?: number,
    seed?: number,
  ): Promise<{ codebook: Float32Array; words: number; iterations: number } | null>;
  verifyBatchGpu?(
    pairs: readonly GpuVerifyPairInput[],
  ): Promise<readonly (GpuVerifyPairResult | null)[] | null>;
  enqueuePairs(pairs: readonly MatchPairDescriptor[], overrides?: MatchSessionPairOptions): void;
  setAllowCpuFallback(allow: boolean): void;
  drain(): Promise<void>;
  finish(): Promise<MatchPairsSummary>;
  close(): Promise<void>;
}

export interface SessionManagedWorker {
  readonly dead: boolean;
  request<T>(
    id: number,
    message: unknown,
    transfer?: Transferable[],
  ): Promise<T>;
  terminate(reason?: unknown): void;
}

export interface MatchSessionDeps {
  readonly concurrency: number;
  readonly hasWebGpu: boolean;
  readonly signal?: AbortSignal;
  readonly isTerminated: () => boolean;
  readonly ensureAlive: () => void;
  readonly allocId: () => number;
  readonly allocGpuRunId: () => string;
  readonly createAbortError: (message?: string) => DOMException;
  readonly createGpuWorker: () => SessionManagedWorker;
  readonly onActiveGpuWorkerChange: (worker: SessionManagedWorker | null) => void;
  readonly withCpuWorker: <T>(fn: (worker: SessionManagedWorker) => Promise<T>) => Promise<T>;
}

export function computeGpuTileSize(effectiveBudgetBytes: number, avgBytesPerImage: number): number {
  const safeAvg = Math.max(GPU_MIN_BUFFER_BYTES, avgBytesPerImage);
  const raw = Math.floor((0.85 * effectiveBudgetBytes) / (2 * safeAvg));
  return Math.max(GPU_MIN_TILE_SIZE, Math.min(GPU_MAX_TILE_SIZE, raw));
}

export function approxGpuEntryBytes(desc: Uint8Array | Float32Array, dim: number): number {
  const n = Math.floor(desc.length / dim);
  const bpe = desc instanceof Uint8Array && (desc.byteLength & 3) === 0 && (dim & 3) === 0 ? 1 : 4;
  const descBytes = Math.max(GPU_MIN_BUFFER_BYTES, n * dim * bpe);
  const normBytes = Math.max(GPU_MIN_BUFFER_BYTES, n * 4);
  return descBytes + normBytes;
}

export function unwrapLoadedDescriptors(
  raw: Uint8Array | Float32Array | LoadedDescriptors | null,
): LoadedDescriptors | null {
  if (!raw) return null;
  if (raw instanceof Uint8Array || raw instanceof Float32Array) {
    return { desc: raw, owned: false };
  }
  return raw;
}

export function emptyPairResult(idA: string, idB: string): RawPairMatchResult {
  return {
    idA,
    idB,
    pairs: new Uint32Array(0),
    distances: new Float32Array(0),
    count: 0,
  };
}

export function createMatchSession(
  deps: MatchSessionDeps,
  loadDescriptors: LoadDescriptorsFn,
  matchOptions: OpenMatchSessionOptions = {},
): MatchSession {
  deps.ensureAlive();

  const {
    concurrency,
    hasWebGpu,
    signal,
    isTerminated,
    ensureAlive,
    allocId,
    createAbortError,
    createGpuWorker,
    onActiveGpuWorkerChange,
    withCpuWorker,
  } = deps;

  const dim = matchOptions.dim ?? DEFAULT_SIFT_DIM;
  const defaultRatioThreshold = matchOptions.ratioThreshold ?? DEFAULT_RATIO_THRESHOLD;
  const defaultCrossCheck = matchOptions.crossCheck ?? true;
  const requestedBudgetBytes = matchOptions.cacheBudgetBytes ?? DEFAULT_GPU_CACHE_BUDGET_BYTES;
  const cacheBudgetBytes = Math.max(GPU_MIN_CACHE_BUDGET_BYTES, requestedBudgetBytes);

  interface QueuedPair {
    readonly idA: string;
    readonly idB: string;
    readonly ratioThreshold: number;
    readonly crossCheck: boolean;
    readonly seq: number;
  }

  const nodeIndex = new Map<string, number>();
  if (matchOptions.photoOrder) {
    for (const id of matchOptions.photoOrder) {
      if (!nodeIndex.has(id)) nodeIndex.set(id, nodeIndex.size);
    }
  }
  const pendingQueue: QueuedPair[] = [];
  const pendingCpu: QueuedPair[] = [];
  const results: RawPairMatchResult[] = [];
  const inFlightGpu = new Set<Promise<void>>();
  const inFlightPreloads = new Map<string, Promise<boolean>>();
  const gpuLru = new GpuDescriptorLru(cacheBudgetBytes);
  let pendingPreloadBytes = 0;
  let currentTileSize = computeGpuTileSize(cacheBudgetBytes, GPU_DEFAULT_AVG_ENTRY_BYTES);

  let nextSeq = 0;
  let completed = 0;
  let gpuSucceededCount = 0;
  let fallbackReason: string | undefined;
  let allowCpuFallback = !(matchOptions.deferCpuFallback ?? false);
  let gpuWorker: SessionManagedWorker | null = null;
  let gpuReady = false;
  let gpuSupportsBatch = false;
  let gpuFailed = !hasWebGpu;
  let closed = false;
  let closePromise: Promise<void> | null = null;
  let fatalError: unknown = null;
  let activeCpuCount = 0;
  let preloadingGpuCount = 0;
  let pumping = false;
  let wakePending = false;
  const runId = deps.allocGpuRunId();

  const drainWaiters: Array<{ resolve: () => void; reject: (err: unknown) => void }> = [];

  const finishPair = (item: QueuedPair, out: RawPairMatchResult, viaGpu: boolean) => {
    completed++;
    if (viaGpu) gpuSucceededCount++;
    if (matchOptions.onPairDone) {
      matchOptions.onPairDone(out, completed, nextSeq);
    } else {
      results[item.seq] = out;
    }
  };

  const isIdle = () =>
    pendingQueue.length === 0 &&
    preloadingGpuCount === 0 &&
    inFlightGpu.size === 0 &&
    pendingCpu.length === 0 &&
    activeCpuCount === 0;

  const notifyWaiters = () => {
    if (fatalError || closed || isTerminated() || signal?.aborted) {
      const err = fatalError ?? createAbortError();
      while (drainWaiters.length > 0) {
        drainWaiters.shift()?.reject(err);
      }
      return;
    }
    if (isIdle()) {
      while (drainWaiters.length > 0) {
        drainWaiters.shift()?.resolve();
      }
    }
  };

  const teardownGpuWorker = () => {
    if (gpuWorker) {
      const w = gpuWorker;
      gpuWorker = null;
      onActiveGpuWorkerChange(null);
      w.terminate();
    }
    gpuReady = false;
    gpuSupportsBatch = false;
    inFlightPreloads.clear();
    pendingPreloadBytes = 0;
  };

  let kickPump = () => {};

  const failGpu = (reason: string) => {
    if (gpuFailed) return;
    gpuFailed = true;
    fallbackReason = fallbackReason ?? reason;
    teardownGpuWorker();
    while (pendingQueue.length > 0) {
      pendingCpu.push(pendingQueue.shift()!);
    }
    notifyWaiters();
    kickPump();
  };

  const setFatal = (err: unknown) => {
    if (!fatalError) fatalError = err;
    pendingQueue.length = 0;
    pendingCpu.length = 0;
    notifyWaiters();
  };

  const callGpu = (
    workerRef: SessionManagedWorker,
    item: QueuedPair,
    descA: Uint8Array | Float32Array | null,
    ownedA: boolean,
    descB: Uint8Array | Float32Array | null,
    ownedB: boolean,
  ): Promise<GpuMatchWorkerResponse> => {
    const id = allocId();
    const req: GpuMatchWorkerRequest = {
      id,
      type: 'match',
      runId,
      idA: item.idA,
      idB: item.idB,
      descA,
      descB,
      dim,
      ratioThreshold: item.ratioThreshold,
      crossCheck: item.crossCheck,
    };
    const transferSet = new Set<ArrayBuffer>();
    addTransferableIfOwned(descA, ownedA, transferSet);
    addTransferableIfOwned(descB, ownedB, transferSet);
    return workerRef.request<GpuMatchWorkerResponse>(
      id,
      req,
      transferSet.size > 0 ? [...transferSet] : undefined,
    );
  };

  const buildBatchPayload = (
    items: readonly QueuedPair[],
    loadedMap: ReadonlyMap<string, LoadedDescriptors | null>,
  ): { reqPairs: GpuMatchBatchPairInput[]; transfer: Transferable[] | undefined } => {
    const sentIds = new Set<string>();
    const transferSet = new Set<ArrayBuffer>();
    const reqPairs: GpuMatchBatchPairInput[] = [];
    for (const item of items) {
      let descA: Uint8Array | Float32Array | null = null;
      let descB: Uint8Array | Float32Array | null = null;
      const loadedA = loadedMap.get(item.idA);
      if (loadedA && !sentIds.has(item.idA)) {
        descA = loadedA.desc;
        addTransferableIfOwned(loadedA.desc, loadedA.owned, transferSet);
        sentIds.add(item.idA);
      }
      if (item.idB !== item.idA) {
        const loadedB = loadedMap.get(item.idB);
        if (loadedB && !sentIds.has(item.idB)) {
          descB = loadedB.desc;
          addTransferableIfOwned(loadedB.desc, loadedB.owned, transferSet);
          sentIds.add(item.idB);
        }
      }
      reqPairs.push({
        idA: item.idA,
        idB: item.idB,
        descA,
        descB,
        dim,
        ratioThreshold: item.ratioThreshold,
        crossCheck: item.crossCheck,
      });
    }
    return { reqPairs, transfer: transferSet.size > 0 ? [...transferSet] : undefined };
  };

  const loadIdsIntoMap = async (
    ids: Iterable<string>,
    out: Map<string, LoadedDescriptors | null>,
  ): Promise<void> => {
    const list = [...ids];
    const loaded = await Promise.all(list.map((id) => loadDescriptors(id)));
    for (let i = 0; i < list.length; i++) {
      const id = list[i];
      const entry = unwrapLoadedDescriptors(loaded[i]);
      out.set(id, entry);
      if (entry) {
        gpuLru.mark(id, approxGpuEntryBytes(entry.desc, dim));
      }
    }
  };

  const gpuInitPromise: Promise<void> = hasWebGpu
    ? (async () => {
        try {
          ensureAlive();
          const created = createGpuWorker();
          gpuWorker = created;
          onActiveGpuWorkerChange(created);
          const beginId = allocId();
          const beginReq: GpuMatchWorkerRequest = {
            id: beginId,
            type: 'begin',
            runId,
            cacheBudgetBytes,
          };
          const beginResp = await created.request<GpuMatchWorkerResponse>(beginId, beginReq);
          if (closed || isTerminated() || signal?.aborted) {
            teardownGpuWorker();
            return;
          }
          if (!beginResp.ok || beginResp.type !== 'begin' || !beginResp.result.ok) {
            const reason =
              beginResp.ok && beginResp.type === 'begin' && !beginResp.result.ok
                ? beginResp.result.reason
                : beginResp.ok
                  ? 'Unexpected WebGPU begin response.'
                  : beginResp.error;
            failGpu(reason);
            return;
          }
          const rawBudget = (beginResp.result as { budgetBytes?: number }).budgetBytes;
          if (typeof rawBudget === 'number' && Number.isFinite(rawBudget) && rawBudget > 0) {
            const clampedBudget = Math.min(
              cacheBudgetBytes,
              Math.max(GPU_MIN_CACHE_BUDGET_BYTES, rawBudget),
            );
            gpuLru.setEffectiveBudgetBytes(clampedBudget);
            currentTileSize = computeGpuTileSize(clampedBudget, GPU_DEFAULT_AVG_ENTRY_BYTES);
          }
          const caps = (beginResp.result as { capabilities?: unknown }).capabilities;
          gpuSupportsBatch = caps != null && typeof caps === 'object';
          gpuReady = true;
        } catch (error) {
          if (closed || isTerminated() || signal?.aborted) {
            teardownGpuWorker();
            return;
          }
          failGpu(toErrorMessage(error));
        } finally {
          notifyWaiters();
          kickPump();
        }
      })()
    : Promise.resolve();

  const startCpuFallbackWorkers = () => {
    if (!allowCpuFallback || closed || fatalError || isTerminated() || signal?.aborted) return;
    while (activeCpuCount < concurrency && pendingCpu.length > 0) {
      activeCpuCount++;
      void (async () => {
        try {
          while (allowCpuFallback && !closed && !fatalError && pendingCpu.length > 0) {
            ensureAlive();
            if (matchOptions.beforeDispatch) {
              await matchOptions.beforeDispatch();
              if (closed || fatalError) break;
              ensureAlive();
            }
            const item = pendingCpu.shift();
            if (!item) break;
            const sameSide = item.idB === item.idA;
            const [rawA, rawB] = await Promise.all([
              loadDescriptors(item.idA),
              sameSide ? Promise.resolve(null) : loadDescriptors(item.idB),
            ]);
            const loadedA = unwrapLoadedDescriptors(rawA);
            const loadedB = sameSide ? loadedA : unwrapLoadedDescriptors(rawB);
            ensureAlive();
            let out: RawPairMatchResult;
            if (!loadedA || !loadedB || loadedA.desc.length === 0 || loadedB.desc.length === 0) {
              out = emptyPairResult(item.idA, item.idB);
            } else {
              out = await withCpuWorker(async (worker) => {
                const id = allocId();
                const req: MatchVerifyWorkerRequest = {
                  id,
                  type: 'matchWasm',
                  descA: loadedA.desc,
                  descB: loadedB.desc,
                  dim,
                  ratioThreshold: item.ratioThreshold,
                  crossCheck: item.crossCheck,
                };
                const transferSet = new Set<ArrayBuffer>();
                addTransferableIfOwned(loadedA.desc, loadedA.owned, transferSet);
                addTransferableIfOwned(loadedB.desc, loadedB.owned, transferSet);
                const resp = await worker.request<MatchVerifyWorkerResponse>(
                  id,
                  req,
                  transferSet.size > 0 ? [...transferSet] : undefined,
                );
                if (!('ok' in resp) || !resp.ok || resp.type !== 'matchWasm') {
                  throw new Error('ok' in resp && !resp.ok ? resp.error : 'Unexpected WASM match response.');
                }
                return {
                  idA: item.idA,
                  idB: item.idB,
                  pairs: resp.pairs,
                  distances: resp.distances,
                  count: resp.count,
                };
              });
            }
            finishPair(item, out, false);
          }
        } catch (err) {
          if (!closed) {
            setFatal(err);
          }
        } finally {
          activeCpuCount--;
          if (pendingCpu.length > 0 && allowCpuFallback && !closed && !fatalError) {
            startCpuFallbackWorkers();
          }
          notifyWaiters();
        }
      })();
    }
  };

  const runPump = async () => {
    if (pumping) {
      wakePending = true;
      return;
    }
    pumping = true;
    try {
      for (;;) {
        wakePending = false;
        if (closed || fatalError || isTerminated() || signal?.aborted) {
          notifyWaiters();
          return;
        }
        if (!gpuReady && !gpuFailed) {
          await gpuInitPromise;
          continue;
        }
        if (gpuFailed) {
          while (pendingQueue.length > 0) {
            pendingCpu.push(pendingQueue.shift()!);
          }
          if (allowCpuFallback && pendingCpu.length > 0) {
            startCpuFallbackWorkers();
          }
          notifyWaiters();
          if (!wakePending) return;
          continue;
        }

        while (pendingQueue.length > 0 && !closed && !fatalError && !gpuFailed) {
          if (isTerminated() || signal?.aborted) {
            setFatal(createAbortError());
            return;
          }
          const maxInFlight = gpuSupportsBatch ? GPU_MAX_INFLIGHT_BATCHES : GPU_PIPELINE_DEPTH;
          while (inFlightGpu.size >= maxInFlight && !gpuFailed && !closed && !fatalError) {
            await Promise.race(inFlightGpu);
          }
          if (closed || fatalError || gpuFailed) break;
          if (matchOptions.beforeDispatch) {
            await matchOptions.beforeDispatch();
            if (closed || fatalError || gpuFailed) break;
          }
          if (isTerminated() || signal?.aborted) {
            setFatal(createAbortError());
            return;
          }
          const workerRef = gpuWorker;
          if (!workerRef || workerRef.dead) {
            while (pendingQueue.length > 0) pendingCpu.push(pendingQueue.shift()!);
            failGpu('WebGPU worker terminated unexpectedly.');
            break;
          }

          if (gpuSupportsBatch) {
            const batchItems = pendingQueue.splice(0, GPU_BATCH_SIZE);
            if (batchItems.length === 0) break;

            const batchIds = new Set<string>();
            for (const item of batchItems) {
              batchIds.add(item.idA);
              batchIds.add(item.idB);
            }
            for (const id of batchIds) gpuLru.pin(id);
            preloadingGpuCount++;
            let handedToTask = false;
            try {
              const needIds = new Set<string>();
              const pendingPreloadPromises: Promise<boolean>[] = [];
              for (const id of batchIds) {
                if (gpuLru.has(id)) {
                  gpuLru.touch(id);
                } else {
                  const inflight = inFlightPreloads.get(id);
                  if (inflight) pendingPreloadPromises.push(inflight);
                  needIds.add(id);
                }
              }
              if (pendingPreloadPromises.length > 0) {
                await Promise.all(pendingPreloadPromises);
                for (const id of [...needIds]) {
                  if (gpuLru.has(id)) {
                    gpuLru.touch(id);
                    needIds.delete(id);
                  }
                }
              }

              const loadedMap = new Map<string, LoadedDescriptors | null>();
              try {
                if (needIds.size > 0) {
                  await loadIdsIntoMap(needIds, loadedMap);
                }
              } catch (err) {
                setFatal(err);
                return;
              }
              if (closed || fatalError || isTerminated() || signal?.aborted) {
                return;
              }
              if (gpuFailed) {
                for (const item of batchItems) pendingCpu.push(item);
                if (allowCpuFallback) startCpuFallbackWorkers();
                kickPump();
                break;
              }

              const gpuItems: QueuedPair[] = [];
              for (const item of batchItems) {
                const missingA = needIds.has(item.idA) && !loadedMap.get(item.idA);
                const missingB = needIds.has(item.idB) && !loadedMap.get(item.idB);
                if (missingA || missingB) {
                  finishPair(item, emptyPairResult(item.idA, item.idB), true);
                } else {
                  gpuItems.push(item);
                }
              }
              if (gpuItems.length === 0) {
                notifyWaiters();
                continue;
              }

              handedToTask = true;
              const taskPromise = (async () => {
                const completedSet = new Set<QueuedPair>();
                try {
                  let activeItems: QueuedPair[] = gpuItems;
                  let batchLoaded = loadedMap;
                  for (let attempt = 0; attempt < GPU_MAX_MATCH_ATTEMPTS; attempt++) {
                    const { reqPairs, transfer } = buildBatchPayload(activeItems, batchLoaded);
                    const id = allocId();
                    const req: GpuMatchWorkerRequest = {
                      id,
                      type: 'matchBatch',
                      runId,
                      pairs: reqPairs,
                    };
                    const resp = await workerRef.request<GpuMatchWorkerResponse>(id, req, transfer);
                    if (!resp.ok || resp.type !== 'matchBatch') {
                      throw new Error(
                        resp.ok ? 'Unexpected WebGPU matchBatch response.' : resp.error,
                      );
                    }
                    const resByIndex = new Map<number, GpuMatchBatchItemResult>();
                    for (let i = 0; i < resp.results.length; i++) {
                      const res = resp.results[i];
                      if (res) resByIndex.set(res.index ?? i, res);
                    }
                    const pendingRetry: QueuedPair[] = [];
                    for (let i = 0; i < activeItems.length; i++) {
                      const item = activeItems[i];
                      const res = resByIndex.get(i);
                      if (res) {
                        finishPair(
                          item,
                          {
                            idA: item.idA,
                            idB: item.idB,
                            pairs: res.pairs,
                            distances: res.distances,
                            count: res.count,
                          },
                          true,
                        );
                        completedSet.add(item);
                      } else {
                        pendingRetry.push(item);
                      }
                    }
                    if (pendingRetry.length === 0) break;
                    if (attempt === GPU_MAX_MATCH_ATTEMPTS - 1) {
                      throw new Error(
                        `WebGPU descriptor batch cache miss persisted for ${resp.needs.join(', ')}.`,
                      );
                    }
                    const needSet = new Set(resp.needs);
                    const refetchIds = new Set<string>();
                    const highPressure = gpuLru.isHighPressure(0.75) || attempt >= 1;
                    for (const item of pendingRetry) {
                      if (highPressure || needSet.has(item.idA)) refetchIds.add(item.idA);
                      if (highPressure || needSet.has(item.idB)) refetchIds.add(item.idB);
                    }
                    if (refetchIds.size === 0) {
                      for (const item of pendingRetry) {
                        refetchIds.add(item.idA);
                        refetchIds.add(item.idB);
                      }
                    }
                    for (const item of pendingRetry) {
                      if (!refetchIds.has(item.idA)) gpuLru.touch(item.idA);
                      if (item.idB !== item.idA && !refetchIds.has(item.idB)) {
                        gpuLru.touch(item.idB);
                      }
                    }
                    const retryLoaded = new Map<string, LoadedDescriptors | null>();
                    try {
                      await loadIdsIntoMap(refetchIds, retryLoaded);
                    } catch (err) {
                      setFatal(err);
                      return;
                    }
                    if (closed || fatalError || isTerminated() || signal?.aborted) return;

                    const nextActive: QueuedPair[] = [];
                    for (const item of pendingRetry) {
                      const missA = refetchIds.has(item.idA) && !retryLoaded.get(item.idA);
                      const missB = refetchIds.has(item.idB) && !retryLoaded.get(item.idB);
                      if (missA || missB) {
                        finishPair(item, emptyPairResult(item.idA, item.idB), true);
                        completedSet.add(item);
                      } else {
                        nextActive.push(item);
                      }
                    }
                    activeItems = nextActive;
                    batchLoaded = retryLoaded;
                    if (activeItems.length === 0) break;
                  }
                } catch (err) {
                  if (closed || fatalError) return;
                  if (isTerminated() || signal?.aborted) {
                    setFatal(err);
                    return;
                  }
                  for (const item of gpuItems) {
                    if (!completedSet.has(item)) pendingCpu.push(item);
                  }
                  failGpu(toErrorMessage(err));
                  if (allowCpuFallback) startCpuFallbackWorkers();
                  kickPump();
                } finally {
                  for (const id of batchIds) gpuLru.unpin(id);
                }
              })();

              const tracked = taskPromise.finally(() => {
                inFlightGpu.delete(tracked);
                notifyWaiters();
              });
              inFlightGpu.add(tracked);
            } finally {
              preloadingGpuCount--;
              if (!handedToTask) {
                for (const id of batchIds) gpuLru.unpin(id);
              }
            }
            continue;
          }

          const item = pendingQueue.shift();
          if (!item) break;

          const sameSide = item.idB === item.idA;
          gpuLru.pin(item.idA);
          if (!sameSide) gpuLru.pin(item.idB);
          preloadingGpuCount++;
          let handedToTask = false;
          try {
            const needA = !gpuLru.has(item.idA);
            const needB = !sameSide && !gpuLru.has(item.idB);
            if (!needA) gpuLru.touch(item.idA);
            if (!sameSide && !needB) gpuLru.touch(item.idB);

            let preloadA: LoadedDescriptors | null = null;
            let preloadB: LoadedDescriptors | null = null;
            try {
              const [rawA, rawB] = await Promise.all([
                needA ? loadDescriptors(item.idA) : Promise.resolve(null),
                needB ? loadDescriptors(item.idB) : Promise.resolve(null),
              ]);
              preloadA = unwrapLoadedDescriptors(rawA);
              preloadB = sameSide ? preloadA : unwrapLoadedDescriptors(rawB);
            } catch (err) {
              setFatal(err);
              return;
            }
            if (closed || fatalError || isTerminated() || signal?.aborted) {
              return;
            }
            if (gpuFailed) {
              pendingCpu.push(item);
              if (allowCpuFallback) startCpuFallbackWorkers();
              kickPump();
              break;
            }

            const missingA = needA && !preloadA;
            const missingB = sameSide ? missingA : needB && !preloadB;
            if (missingA || missingB) {
              finishPair(item, emptyPairResult(item.idA, item.idB), true);
              notifyWaiters();
              continue;
            }
            if (preloadA) gpuLru.mark(item.idA, approxGpuEntryBytes(preloadA.desc, dim));
            if (!sameSide && preloadB) gpuLru.mark(item.idB, approxGpuEntryBytes(preloadB.desc, dim));

            handedToTask = true;
            const taskPromise = (async () => {
              let completedThis = false;
              try {
                let descA: Uint8Array | Float32Array | null = preloadA?.desc ?? null;
                let ownedA = preloadA?.owned ?? false;
                let descB: Uint8Array | Float32Array | null = preloadB?.desc ?? null;
                let ownedB = preloadB?.owned ?? false;
                let resp: GpuMatchWorkerResponse | null = null;

                for (let attempt = 0; attempt < GPU_MAX_MATCH_ATTEMPTS; attempt++) {
                  resp = await callGpu(workerRef, item, descA, ownedA, descB, ownedB);
                  if (!resp.ok || resp.type !== 'match') {
                    throw new Error(resp.ok ? 'Unexpected WebGPU match response.' : resp.error);
                  }
                  if (!resp.needs || resp.needs.length === 0) break;
                  if (attempt === GPU_MAX_MATCH_ATTEMPTS - 1) {
                    throw new Error(`WebGPU descriptor cache miss persisted for ${resp.needs.join(', ')}.`);
                  }
                  const needSet = new Set(resp.needs);
                  const highPressure = gpuLru.isHighPressure(0.75) || attempt >= 1;
                  const fetchA = highPressure || needSet.has(item.idA);
                  const fetchB = !sameSide && (highPressure || needSet.has(item.idB));
                  if (!fetchA) gpuLru.touch(item.idA);
                  if (!sameSide && !fetchB) gpuLru.touch(item.idB);

                  let retryA: LoadedDescriptors | null = null;
                  let retryB: LoadedDescriptors | null = null;
                  try {
                    const [rawA, rawB] = await Promise.all([
                      fetchA ? loadDescriptors(item.idA) : Promise.resolve(null),
                      fetchB ? loadDescriptors(item.idB) : Promise.resolve(null),
                    ]);
                    retryA = unwrapLoadedDescriptors(rawA);
                    retryB = sameSide ? retryA : unwrapLoadedDescriptors(rawB);
                  } catch (err) {
                    setFatal(err);
                    return;
                  }
                  if (closed || fatalError || isTerminated() || signal?.aborted) return;

                  const retryMissingA = fetchA && !retryA;
                  const retryMissingB = sameSide ? retryMissingA : fetchB && !retryB;
                  if (retryMissingA || retryMissingB) {
                    finishPair(item, emptyPairResult(item.idA, item.idB), true);
                    completedThis = true;
                    return;
                  }
                  descA = retryA?.desc ?? null;
                  ownedA = retryA?.owned ?? false;
                  descB = retryB?.desc ?? null;
                  ownedB = retryB?.owned ?? false;
                  if (descA) gpuLru.mark(item.idA, approxGpuEntryBytes(descA, dim));
                  if (!sameSide && descB) gpuLru.mark(item.idB, approxGpuEntryBytes(descB, dim));
                }

                if (!resp || !resp.ok || resp.type !== 'match') {
                  throw new Error('Unexpected WebGPU match state.');
                }

                finishPair(
                  item,
                  {
                    idA: item.idA,
                    idB: item.idB,
                    pairs: resp.pairs ?? new Uint32Array(0),
                    distances: resp.distances ?? new Float32Array(0),
                    count: resp.count ?? 0,
                  },
                  true,
                );
                completedThis = true;
              } catch (err) {
                if (closed || fatalError) return;
                if (isTerminated() || signal?.aborted) {
                  setFatal(err);
                  return;
                }
                if (!completedThis) {
                  pendingCpu.push(item);
                }
                failGpu(toErrorMessage(err));
                if (allowCpuFallback) startCpuFallbackWorkers();
                kickPump();
              } finally {
                gpuLru.unpin(item.idA);
                if (!sameSide) gpuLru.unpin(item.idB);
              }
            })();

            const tracked = taskPromise.finally(() => {
              inFlightGpu.delete(tracked);
              notifyWaiters();
            });
            inFlightGpu.add(tracked);
          } finally {
            preloadingGpuCount--;
            if (!handedToTask) {
              gpuLru.unpin(item.idA);
              if (!sameSide) gpuLru.unpin(item.idB);
            }
          }
        }

        notifyWaiters();
        if (!wakePending && pendingQueue.length === 0) return;
      }
    } finally {
      pumping = false;
      if (wakePending && !closed && !fatalError) {
        kickPump();
      }
    }
  };

  kickPump = () => {
    if (closed || fatalError) return;
    if (pumping) {
      wakePending = true;
      return;
    }
    void runPump();
  };

  const enqueuePairs = (
    batch: readonly MatchPairDescriptor[],
    overrides: MatchSessionPairOptions = {},
  ) => {
    if (closed || batch.length === 0) return;
    if (fatalError) throw fatalError;
    ensureAlive();
    const ratioThreshold = overrides.ratioThreshold ?? defaultRatioThreshold;
    const crossCheck = overrides.crossCheck ?? defaultCrossCheck;

    const newIds: string[] = [];
    for (const pair of batch) {
      if (!nodeIndex.has(pair.idA)) {
        nodeIndex.set(pair.idA, -1);
        newIds.push(pair.idA);
      }
      if (!nodeIndex.has(pair.idB)) {
        nodeIndex.set(pair.idB, -1);
        newIds.push(pair.idB);
      }
    }
    if (newIds.length > 0) {
      newIds.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
      let nextNodeIdx = nodeIndex.size - newIds.length;
      for (const id of newIds) {
        nodeIndex.set(id, nextNodeIdx++);
      }
    }

    let ordered: readonly MatchPairDescriptor[] = batch;
    if (batch.length > 1) {
      const tileSize = Math.max(1, currentTileSize);
      ordered = [...batch].sort((pa, pb) => {
        const ta = Math.floor(Math.min(nodeIndex.get(pa.idA)!, nodeIndex.get(pa.idB)!) / tileSize);
        const tb = Math.floor(Math.min(nodeIndex.get(pb.idA)!, nodeIndex.get(pb.idB)!) / tileSize);
        if (ta !== tb) return ta - tb;
        const ua = Math.floor(Math.max(nodeIndex.get(pa.idA)!, nodeIndex.get(pa.idB)!) / tileSize);
        const ub = Math.floor(Math.max(nodeIndex.get(pb.idA)!, nodeIndex.get(pb.idB)!) / tileSize);
        return ua - ub;
      });
    }

    for (const pair of ordered) {
      const q: QueuedPair = {
        idA: pair.idA,
        idB: pair.idB,
        ratioThreshold,
        crossCheck,
        seq: nextSeq++,
      };
      if (gpuFailed) {
        pendingCpu.push(q);
      } else {
        pendingQueue.push(q);
      }
    }
    if (gpuFailed && allowCpuFallback) {
      startCpuFallbackWorkers();
    }
    kickPump();
  };

  const setAllowCpuFallback = (allow: boolean) => {
    allowCpuFallback = allow;
    if (allow && gpuFailed && pendingCpu.length > 0) {
      startCpuFallbackWorkers();
    }
    kickPump();
  };

  const drain = async (): Promise<void> => {
    if (fatalError) throw fatalError;
    if (closed) return;
    ensureAlive();
    await gpuInitPromise;
    if (fatalError) throw fatalError;
    if (gpuFailed && !allowCpuFallback) {
      allowCpuFallback = true;
    }
    kickPump();
    if (gpuFailed && pendingCpu.length > 0) {
      startCpuFallbackWorkers();
    }
    if (isIdle()) return;
    await new Promise<void>((resolve, reject) => {
      drainWaiters.push({ resolve, reject });
      notifyWaiters();
    });
  };

  const finish = async (): Promise<MatchPairsSummary> => {
    await drain();
    const backend: 'webgpu' | 'wasm' | 'mixed' =
      nextSeq === 0
        ? hasWebGpu && !gpuFailed
          ? 'webgpu'
          : 'wasm'
        : gpuSucceededCount === nextSeq
          ? 'webgpu'
          : gpuSucceededCount > 0
            ? 'mixed'
            : 'wasm';
    return {
      results: matchOptions.onPairDone ? [] : results,
      backend,
      fallbackReason,
    };
  };

  const close = (): Promise<void> => {
    if (closePromise) return closePromise;
    closed = true;
    pendingQueue.length = 0;
    pendingCpu.length = 0;
    notifyWaiters();
    closePromise = (async () => {
      try {
        if (!fatalError && inFlightGpu.size === 0 && gpuWorker && !gpuWorker.dead && gpuReady && !gpuFailed) {
          try {
            const endId = allocId();
            const endReq: GpuMatchWorkerRequest = { id: endId, type: 'end', runId };
            await gpuWorker.request<GpuMatchWorkerResponse>(endId, endReq);
          } catch {
            // Worker is terminated unconditionally in finally.
          }
        }
      } finally {
        teardownGpuWorker();
        if (inFlightGpu.size > 0) {
          await Promise.allSettled([...inFlightGpu]);
        }
      }
    })();
    return closePromise;
  };

  const preloadDescriptor = (id: string, desc: Uint8Array | Float32Array): void => {
    if (
      closed ||
      gpuFailed ||
      !gpuReady ||
      !gpuSupportsBatch ||
      !gpuWorker ||
      gpuWorker.dead ||
      desc.length === 0 ||
      gpuLru.has(id) ||
      inFlightPreloads.has(id)
    ) {
      return;
    }
    const approxBytes = approxGpuEntryBytes(desc, dim);
    if (
      gpuLru.isHighPressure(0.85) ||
      gpuLru.residentBytes + pendingPreloadBytes + approxBytes > gpuLru.effectiveBudgetBytes
    ) {
      return;
    }
    const workerRef = gpuWorker;
    pendingPreloadBytes += approxBytes;
    const reqId = allocId();
    const req: GpuMatchWorkerRequest = {
      id: reqId,
      type: 'upload',
      runId,
      key: id,
      desc,
      dim,
    };
    const preloadPromise = workerRef
      .request<GpuMatchWorkerResponse>(reqId, req)
      .then((resp) => {
        if (!closed && !gpuFailed && resp.ok && resp.type === 'upload' && resp.result.ok) {
          gpuLru.mark(id, approxBytes);
          return true;
        }
        return false;
      })
      .catch(() => false)
      .finally(() => {
        inFlightPreloads.delete(id);
        pendingPreloadBytes = Math.max(0, pendingPreloadBytes - approxBytes);
      });
    inFlightPreloads.set(id, preloadPromise);
    void preloadPromise;
  };

  const encodeVladBatchGpu = async (
    images: readonly Uint8Array[],
    codebook: Float32Array,
    vladDim: number,
    words: number,
  ): Promise<Float32Array | null> => {
    if (closed || gpuFailed) return null;
    await gpuInitPromise;
    if (closed || gpuFailed || !gpuReady || !gpuWorker || gpuWorker.dead) return null;
    try {
      const reqId = allocId();
      const cbCopy = codebook.slice();
      const imgCopies = images.map((arr) => arr.slice());
      const transferSet = new Set<ArrayBuffer>();
      addTransferableIfOwned(cbCopy, true, transferSet);
      for (const arr of imgCopies) addTransferableIfOwned(arr, true, transferSet);
      const req: GpuMatchWorkerRequest = {
        id: reqId,
        type: 'vladEncodeBatch',
        runId,
        images: imgCopies,
        codebook: cbCopy,
        dim: vladDim,
        words,
      };
      const resp = await gpuWorker.request<GpuMatchWorkerResponse>(
        reqId,
        req,
        transferSet.size > 0 ? [...transferSet] : undefined,
      );
      if (resp.ok && resp.type === 'vladEncodeBatch' && resp.vectors) {
        return resp.vectors;
      }
      return null;
    } catch {
      return null;
    }
  };

  const topKVladGpu = async (
    vectors: Float32Array,
    count: number,
    vecDim: number,
    k: number,
  ): Promise<GpuVladTopKResult | null> => {
    if (closed || gpuFailed) return null;
    await gpuInitPromise;
    if (closed || gpuFailed || !gpuReady || !gpuWorker || gpuWorker.dead) return null;
    try {
      const reqId = allocId();
      const vecCopy = vectors.slice();
      const req: GpuMatchWorkerRequest = {
        id: reqId,
        type: 'vladTopK',
        runId,
        vectors: vecCopy,
        count,
        dim: vecDim,
        k,
      };
      const transfer = vecCopy.buffer instanceof ArrayBuffer ? [vecCopy.buffer] : undefined;
      const resp = await gpuWorker.request<GpuMatchWorkerResponse>(reqId, req, transfer);
      if (resp.ok && resp.type === 'vladTopK' && resp.result) {
        return resp.result;
      }
      return null;
    } catch {
      return null;
    }
  };

  const trainCodebookGpu = async (
    samples: Float32Array,
    sampleDim: number,
    words: number,
    iterations?: number,
    seed?: number,
  ): Promise<{ codebook: Float32Array; words: number; iterations: number } | null> => {
    if (closed || gpuFailed) return null;
    await gpuInitPromise;
    if (closed || gpuFailed || !gpuReady || !gpuWorker || gpuWorker.dead) return null;
    try {
      const reqId = allocId();
      const samplesCopy = samples.slice();
      const req: GpuMatchWorkerRequest = {
        id: reqId,
        type: 'vladTrainCodebook',
        runId,
        samples: samplesCopy,
        dim: sampleDim,
        words,
        ...(iterations !== undefined ? { iterations } : {}),
        ...(seed !== undefined ? { seed } : {}),
      };
      const transfer = samplesCopy.buffer instanceof ArrayBuffer ? [samplesCopy.buffer] : undefined;
      const resp = await gpuWorker.request<GpuMatchWorkerResponse>(reqId, req, transfer);
      if (resp.ok && resp.type === 'vladTrainCodebook' && resp.result) {
        return resp.result;
      }
      return null;
    } catch {
      return null;
    }
  };

  const verifyBatchGpu = async (
    pairs: readonly GpuVerifyPairInput[],
  ): Promise<readonly (GpuVerifyPairResult | null)[] | null> => {
    if (closed || gpuFailed || pairs.length === 0) return null;
    await gpuInitPromise;
    if (closed || gpuFailed || !gpuReady || !gpuWorker || gpuWorker.dead) return null;
    try {
      const reqId = allocId();
      const transferSet = new Set<ArrayBuffer>();
      const reqPairs: GpuVerifyPairInput[] = pairs.map((p) => {
        addTransferableIfOwned(p.ptsA, true, transferSet);
        addTransferableIfOwned(p.ptsB, true, transferSet);
        if (p.order) addTransferableIfOwned(p.order, true, transferSet);
        return p;
      });
      const req: GpuMatchWorkerRequest = {
        id: reqId,
        type: 'verifyBatch',
        runId,
        pairs: reqPairs,
      };
      const resp = await gpuWorker.request<GpuMatchWorkerResponse>(
        reqId,
        req,
        transferSet.size > 0 ? [...transferSet] : undefined,
      );
      if (resp.ok && resp.type === 'verifyBatch' && resp.results) {
        return resp.results;
      }
      return null;
    } catch {
      return null;
    }
  };

  const encodeVladResidentBatchGpu = async (
    ids: readonly string[],
    codebook: Float32Array,
    vladDim: number,
    words: number,
  ): Promise<(Float32Array | null)[] | null> => {
    if (closed || gpuFailed || ids.length === 0) return null;
    await gpuInitPromise;
    if (closed || gpuFailed || !gpuReady || !gpuWorker || gpuWorker.dead) return null;
    try {
      const reqId = allocId();
      const cbCopy = codebook.slice();
      const transfer: Transferable[] = cbCopy.buffer instanceof ArrayBuffer ? [cbCopy.buffer] : [];
      const req: GpuMatchWorkerRequest = {
        id: reqId,
        type: 'vladEncodeResidentBatch',
        runId,
        ids: [...ids],
        codebook: cbCopy,
        dim: vladDim,
        words,
      };
      const resp = await gpuWorker.request<GpuMatchWorkerResponse>(
        reqId,
        req,
        transfer.length > 0 ? transfer : undefined,
      );
      if (resp.ok && resp.type === 'vladEncodeResidentBatch' && resp.vectors) {
        return [...resp.vectors];
      }
      return null;
    } catch {
      return null;
    }
  };

  const runGlobalSfmGpu = async (
    images: readonly GlobalSfmImageInput[],
    pairs: readonly GlobalSfmPairInput[],
    options?: Omit<GlobalSfmOptions, 'onLog' | 'onProgress'>,
  ): Promise<GlobalSfmResult | null> => {
    if (closed || gpuFailed) return null;
    await gpuInitPromise;
    if (closed || gpuFailed || !gpuReady || !gpuWorker || gpuWorker.dead) return null;
    try {
      const reqId = allocId();
      const transferSet = new Set<ArrayBuffer>();
      // Only transfer caller-owned im.xy; im.rgb and p.inliers stay shared with
      // featureStore and verifiedMatches so incremental fallback still reads them
      // if Global SfM rejects.
      for (const im of images) {
        addTransferableIfOwned(im.xy, true, transferSet);
      }
      const req: GpuMatchWorkerRequest = {
        id: reqId,
        type: 'runGlobalSfm',
        runId,
        images,
        pairs,
        ...(options ? { options } : {}),
      };
      const resp = await gpuWorker.request<GpuMatchWorkerResponse>(
        reqId,
        req,
        transferSet.size > 0 ? [...transferSet] : undefined,
      );
      if (resp.ok && resp.type === 'runGlobalSfm' && resp.result) {
        return resp.result;
      }
      return null;
    } catch {
      return null;
    }
  };

  const detectPhotoGpu = async (
    options: MatchSessionDetectGpuOptions,
  ): Promise<GpuSiftWorkerOutput | null> => {
    if (closed || gpuFailed) {
      options.bitmap?.close();
      return null;
    }
    await gpuInitPromise;
    if (closed || gpuFailed || !gpuReady || !gpuWorker || gpuWorker.dead) {
      options.bitmap?.close();
      return null;
    }
    try {
      const reqId = allocId();
      const req: GpuMatchWorkerRequest = {
        id: reqId,
        type: 'detectGpu',
        runId,
        uuid: options.uuid,
        blob: options.blob,
        ...(options.bitmap ? { bitmap: options.bitmap } : {}),
        maxImageSize: options.maxImageSize,
        ...(options.contrastThreshold !== undefined ? { contrastThreshold: options.contrastThreshold } : {}),
        ...(options.maxKeypoints !== undefined ? { maxKeypoints: options.maxKeypoints } : {}),
        ...(options.maxOrientations !== undefined ? { maxOrientations: options.maxOrientations } : {}),
        ...(options.faintRetry !== undefined ? { faintRetry: options.faintRetry } : {}),
        ...(options.prewarmTarget ? { prewarmTarget: options.prewarmTarget } : {}),
      };
      const transfer: Transferable[] | undefined = options.bitmap ? [options.bitmap] : undefined;
      const resp = await gpuWorker.request<GpuMatchWorkerResponse>(reqId, req, transfer);
      if (resp.ok && resp.type === 'detectGpu' && resp.result) {
        if (resp.result.cachedOnGpu && resp.result.count > 0) {
          gpuLru.mark(options.uuid, approxGpuEntryBytes(resp.result.descriptorsU8, dim));
        }
        return resp.result;
      }
      return null;
    } catch {
      options.bitmap?.close();
      return null;
    }
  };

  return {
    get isGpuActive() {
      return !closed && !gpuFailed && (gpuReady || hasWebGpu);
    },
    preloadDescriptor,
    detectPhotoGpu,
    encodeVladBatchGpu,
    encodeVladResidentBatchGpu,
    runGlobalSfmGpu,
    topKVladGpu,
    trainCodebookGpu,
    verifyBatchGpu,
    enqueuePairs,
    setAllowCpuFallback,
    drain,
    finish,
    close,
  };
}
