import type { GpuMatchWorkerRequest, GpuMatchWorkerResponse } from './matchGpu.worker';
import type { SfmWorkerRequest, SfmWorkerResponse } from './sfm.worker';
import type {
  LoadDescriptorsFn,
  LoadedDescriptors,
  MatchPairDescriptor,
  MatchPairsOptions,
  MatchPairsSummary,
  RawPairMatchResult,
} from './workerPool';
import { toErrorMessage } from './workerUtils';

export const DEFAULT_GPU_CACHE_BUDGET_BYTES = 384 * 1024 * 1024;
export const GPU_MIN_CACHE_BUDGET_BYTES = 16 * 1024 * 1024;
export const GPU_DEFAULT_AVG_ENTRY_BYTES = 1_350_000;
export const DEFAULT_SIFT_DIM = 128;
export const DEFAULT_RATIO_THRESHOLD = 0.8;
export const GPU_MIN_TILE_SIZE = 8;
export const GPU_MAX_TILE_SIZE = 36;
export const GPU_PIPELINE_DEPTH = 8;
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

export interface MatchSession {
  readonly isGpuActive: boolean;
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
  const descBytes = Math.max(GPU_MIN_BUFFER_BYTES, n * dim * 4);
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

export function addTransferableIfOwned(
  view: Uint8Array | Float32Array | null,
  owned: boolean,
  transferSet: Set<ArrayBuffer>,
): void {
  if (
    owned &&
    view &&
    view.buffer instanceof ArrayBuffer &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength
  ) {
    transferSet.add(view.buffer);
  }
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
  const gpuResident = new Map<string, number>();
  const pinnedIds = new Map<string, number>();
  let residentBytes = 0;
  let effectiveBudgetBytes = cacheBudgetBytes;
  let currentTileSize = computeGpuTileSize(cacheBudgetBytes, GPU_DEFAULT_AVG_ENTRY_BYTES);

  let nextSeq = 0;
  let completed = 0;
  let gpuSucceededCount = 0;
  let fallbackReason: string | undefined;
  let allowCpuFallback = !(matchOptions.deferCpuFallback ?? false);
  let gpuWorker: SessionManagedWorker | null = null;
  let gpuReady = false;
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
  const wakeWaiters: Array<() => void> = [];

  const pinId = (id: string) => {
    pinnedIds.set(id, (pinnedIds.get(id) ?? 0) + 1);
  };
  const unpinId = (id: string) => {
    const next = (pinnedIds.get(id) ?? 0) - 1;
    if (next <= 0) pinnedIds.delete(id);
    else pinnedIds.set(id, next);
  };
  const touchResident = (id: string) => {
    const bytes = gpuResident.get(id);
    if (bytes === undefined) return;
    gpuResident.delete(id);
    gpuResident.set(id, bytes);
  };
  const markResident = (id: string, approxBytes: number) => {
    if (gpuResident.has(id)) {
      residentBytes -= gpuResident.get(id)!;
      gpuResident.delete(id);
    }
    gpuResident.set(id, approxBytes);
    residentBytes += approxBytes;
    if (residentBytes > effectiveBudgetBytes && gpuResident.size > 2) {
      for (const oldestKey of gpuResident.keys()) {
        if (residentBytes <= effectiveBudgetBytes || gpuResident.size <= 2) break;
        if (pinnedIds.has(oldestKey) || oldestKey === id) continue;
        residentBytes -= gpuResident.get(oldestKey)!;
        gpuResident.delete(oldestKey);
      }
    }
  };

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
    while (wakeWaiters.length > 0) wakeWaiters.shift()?.();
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
            effectiveBudgetBytes = Math.min(
              cacheBudgetBytes,
              Math.max(GPU_MIN_CACHE_BUDGET_BYTES, rawBudget),
            );
            currentTileSize = computeGpuTileSize(effectiveBudgetBytes, GPU_DEFAULT_AVG_ENTRY_BYTES);
          }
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
                const req: SfmWorkerRequest = {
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
                const resp = await worker.request<SfmWorkerResponse>(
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
          while (inFlightGpu.size >= GPU_PIPELINE_DEPTH && !gpuFailed && !closed && !fatalError) {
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
          const item = pendingQueue.shift();
          if (!item) break;
          const workerRef = gpuWorker;
          if (!workerRef || workerRef.dead) {
            pendingCpu.push(item);
            failGpu('WebGPU worker terminated unexpectedly.');
            break;
          }

          const sameSide = item.idB === item.idA;
          pinId(item.idA);
          if (!sameSide) pinId(item.idB);
          preloadingGpuCount++;
          let handedToTask = false;
          try {
            const needA = !gpuResident.has(item.idA);
            const needB = !sameSide && !gpuResident.has(item.idB);
            if (!needA) touchResident(item.idA);
            if (!sameSide && !needB) touchResident(item.idB);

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

            const missingA = needA && !preloadA;
            const missingB = sameSide ? missingA : needB && !preloadB;
            if (missingA || missingB) {
              finishPair(item, emptyPairResult(item.idA, item.idB), true);
              notifyWaiters();
              continue;
            }
            if (preloadA) markResident(item.idA, approxGpuEntryBytes(preloadA.desc, dim));
            if (!sameSide && preloadB) markResident(item.idB, approxGpuEntryBytes(preloadB.desc, dim));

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
                  const highPressure = residentBytes > effectiveBudgetBytes * 0.75 || attempt >= 1;
                  const fetchA = highPressure || needSet.has(item.idA);
                  const fetchB = !sameSide && (highPressure || needSet.has(item.idB));
                  if (!fetchA) touchResident(item.idA);
                  if (!sameSide && !fetchB) touchResident(item.idB);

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
                  if (descA) markResident(item.idA, approxGpuEntryBytes(descA, dim));
                  if (!sameSide && descB) markResident(item.idB, approxGpuEntryBytes(descB, dim));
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
              } finally {
                unpinId(item.idA);
                if (!sameSide) unpinId(item.idB);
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
              unpinId(item.idA);
              if (!sameSide) unpinId(item.idB);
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
        if (inFlightGpu.size === 0 && gpuWorker && !gpuWorker.dead && gpuReady && !gpuFailed) {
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

  return {
    get isGpuActive() {
      return !closed && !gpuFailed && (gpuReady || hasWebGpu);
    },
    enqueuePairs,
    setAllowCpuFallback,
    drain,
    finish,
    close,
  };
}
