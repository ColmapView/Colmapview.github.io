import type {
  DetectWorkerCodebookSampleSpec,
  DetectWorkerMaskSpec,
  DetectWorkerRequest,
  DetectWorkerResponse,
} from './detect.worker';
import type { GpuMatchWorkerRequest, GpuMatchWorkerResponse } from './matchGpu.worker';
import type {
  RetrievalTaskRequest,
  SerializedReconstructResult,
  SfmWorkerRequest,
  SfmWorkerResponse,
} from './sfm.worker';
import {
  DEFAULT_GPU_CACHE_BUDGET_BYTES,
  DEFAULT_RATIO_THRESHOLD,
  DEFAULT_SIFT_DIM,
  GPU_DEFAULT_AVG_ENTRY_BYTES,
  GPU_MAX_MATCH_ATTEMPTS,
  GPU_MIN_CACHE_BUDGET_BYTES,
  GPU_PIPELINE_DEPTH,
  addTransferableIfOwned,
  approxGpuEntryBytes,
  computeGpuTileSize,
  createMatchSession,
  emptyPairResult,
  unwrapLoadedDescriptors,
  type MatchSession,
  type MatchSessionPairOptions,
  type OpenMatchSessionOptions,
} from './matchSession';
import type { SfmFeatureRecord } from './types';
import { toErrorMessage } from './workerUtils';

export type { MatchSession, MatchSessionPairOptions, OpenMatchSessionOptions };

export interface WorkerLike {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
}

export interface SfmWorkerPoolOptions {
  readonly concurrency?: number;
  readonly signal?: AbortSignal;
  readonly hasWebGpu?: boolean;
  readonly createDetectWorker?: () => WorkerLike;
  readonly createCpuWorker?: () => WorkerLike;
  readonly createReconstructWorker?: () => WorkerLike;
  readonly createGpuWorker?: () => WorkerLike;
}

export interface DetectTaskInput {
  readonly uuid: string;
  readonly blob: Blob;
  readonly maxImageSize: number;
  readonly width?: number;
  readonly height?: number;
  readonly contrastThreshold?: number;
  readonly maxKeypoints?: number;
  readonly maxOrientations?: number;
  readonly subpixel?: boolean;
  readonly faintRetry?: boolean;
  readonly maskLut?: Uint8Array | null;
  readonly mask?: DetectWorkerMaskSpec | null;
  readonly sampleForCodebook?: DetectWorkerCodebookSampleSpec | null;
  readonly cacheDirect?: {
    readonly dirName: string;
    readonly key: string;
  } | null;
  readonly prewarmTraining?: {
    readonly targetWidth: number;
    readonly targetHeight: number;
  } | null;
}

export type DetectTaskOutput =
  | {
      readonly uuid: string;
      readonly width: number;
      readonly height: number;
      readonly detectScale: number;
      readonly count: number;
      readonly ms: number;
      readonly storedDirect: true;
      readonly xyScaleRespAngle?: Float32Array;
      readonly rgb?: Uint8Array;
      readonly skippedMaskReason?: string;
      readonly codebookSample?: Float32Array;
      readonly prewarmRgba?: Uint8Array<ArrayBuffer>;
      readonly prewarmWidth?: number;
      readonly prewarmHeight?: number;
    }
  | {
      readonly uuid: string;
      readonly features: SfmFeatureRecord;
      readonly ms: number;
      readonly storedDirect: false;
      readonly skippedMaskReason?: string;
      readonly codebookSample?: Float32Array;
      readonly prewarmRgba?: Uint8Array<ArrayBuffer>;
      readonly prewarmWidth?: number;
      readonly prewarmHeight?: number;
    };

export interface MatchPairDescriptor {
  readonly idA: string;
  readonly idB: string;
}

export interface RawPairMatchResult {
  readonly idA: string;
  readonly idB: string;
  readonly pairs: Uint32Array;
  readonly distances: Float32Array;
  readonly count: number;
}

export interface LoadedDescriptors {
  readonly desc: Uint8Array | Float32Array;
  readonly owned: boolean;
}

export type LoadDescriptorsFn = (
  uuid: string,
) => Promise<Uint8Array | Float32Array | LoadedDescriptors | null>;

export interface MatchPairsOptions {
  readonly dim?: number;
  readonly ratioThreshold?: number;
  readonly crossCheck?: boolean;
  readonly cacheBudgetBytes?: number;
  /** Optional backpressure hook invoked before dispatching each pair (including GPU cache hits). */
  readonly beforeDispatch?: () => Promise<void> | void;
  readonly onPairDone?: (result: RawPairMatchResult, completed: number, total: number) => void;
}

export interface MatchPairsSummary {
  readonly results: RawPairMatchResult[];
  readonly backend: 'webgpu' | 'wasm' | 'mixed';
  readonly fallbackReason?: string;
}

export interface VerifyPairInput {
  readonly ptsA: Float32Array;
  readonly ptsB: Float32Array;
  readonly ransacThreshPx?: number;
  readonly maxIters?: number;
  readonly hSkipBelow?: number;
  readonly verifier?: 'ransac' | 'magsac';
  readonly order?: Uint32Array | null;
  readonly distances?: Float32Array | null;
}

export interface VerifyPairOutput {
  readonly F: readonly (readonly number[])[];
  readonly inlierMask: Float32Array;
  readonly inlierCount: number;
  readonly hInlierCount: number | null;
  readonly spread?: {
    readonly count: number;
    readonly uniqueA: number;
    readonly uniqueB: number;
    readonly extentA: number;
    readonly extentB: number;
  };
}

export interface SparseReconstructHooks {
  readonly liveSnapshots?: boolean;
  readonly snapshotIntervalMs?: number;
  readonly onProgress?: (done: number, total: number, label: string) => void;
  readonly onLog?: (message: string, level: string, category: string) => void;
  readonly onSnapshot?: (snapshot: {
    readonly cameras: readonly {
      readonly uuid: string;
      readonly R: readonly (readonly number[])[];
      readonly t: readonly [number, number, number];
      readonly K: {
        readonly fx: number;
        readonly fy: number;
        readonly cx: number;
        readonly cy: number;
      };
    }[];
    readonly pos: Float64Array;
    readonly col: Uint8Array | null;
  }) => void;
}

export interface SfmWorkerPool {
  readonly concurrency: number;
  runDetect(task: DetectTaskInput): Promise<DetectTaskOutput>;
  runMatchPairs(
    pairs: readonly MatchPairDescriptor[],
    loadDescriptors: LoadDescriptorsFn,
    options?: MatchPairsOptions,
  ): Promise<MatchPairsSummary>;
  openMatchSession?(
    loadDescriptors: LoadDescriptorsFn,
    options?: OpenMatchSessionOptions,
  ): MatchSession;
  runVerifyPair(task: VerifyPairInput): Promise<VerifyPairOutput | null>;
  runRetrieval<T extends Record<string, unknown>>(task: RetrievalTaskRequest): Promise<T>;
  runSparseReconstruct(
    input: Record<string, unknown>,
    hooks?: SparseReconstructHooks,
  ): Promise<SerializedReconstructResult>;
  retireDetectWorkers(): void;
  retireSurplusCpuWorkers(): void;
  terminateAll(): void;
}

function defaultConcurrency(): number {
  const hw =
    typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
      ? navigator.hardwareConcurrency
      : 4;
  return Math.min(32, Math.max(1, hw - 1));
}

function detectHasWebGpu(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean(navigator.gpu);
}

function createAbortError(message = 'SfM operation was aborted.'): DOMException {
  return new DOMException(message, 'AbortError');
}

function defaultCreateDetectWorker(): WorkerLike {
  return new Worker(new URL('./detect.worker.ts', import.meta.url), { type: 'module' });
}

function defaultCreateCpuWorker(): WorkerLike {
  return new Worker(new URL('./matchVerify.worker.ts', import.meta.url), { type: 'module' });
}

function defaultCreateReconstructWorker(): WorkerLike {
  return new Worker(new URL('./sfm.worker.ts', import.meta.url), { type: 'module' });
}

function defaultCreateGpuWorker(): WorkerLike {
  return new Worker(new URL('./matchGpu.worker.ts', import.meta.url), { type: 'module' });
}

interface PendingCall<T> {
  readonly resolve: (value: T) => void;
  readonly reject: (error: unknown) => void;
  readonly onEvent?: (event: unknown) => void;
}

class ManagedWorker {
  readonly worker: WorkerLike;
  private readonly pending = new Map<number, PendingCall<unknown>>();
  dead = false;

  constructor(worker: WorkerLike) {
    this.worker = worker;
    this.worker.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data as { id?: number; ok?: boolean; error?: string; type?: string } | null;
      if (!data || typeof data.id !== 'number') return;
      const entry = this.pending.get(data.id);
      if (!entry) return;

      if (data.type === 'progress' || data.type === 'log' || data.type === 'snapshot') {
        entry.onEvent?.(data);
        return;
      }

      this.pending.delete(data.id);
      if (data.ok === false) {
        entry.reject(new Error(data.error ?? 'Worker operation failed.'));
      } else {
        entry.resolve(data);
      }
    };
    this.worker.onerror = (event: ErrorEvent) => {
      const err = new Error(event?.message || 'Worker crashed unexpectedly.');
      this.dead = true;
      this.failAll(err);
      try {
        this.worker.terminate();
      } catch {
        // Ignore terminate errors on crashed workers.
      }
    };
  }

  request<T>(
    id: number,
    message: unknown,
    transfer?: Transferable[],
    onEvent?: (event: unknown) => void,
  ): Promise<T> {
    if (this.dead) {
      return Promise.reject(createAbortError('Worker has been terminated.'));
    }
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        onEvent,
      });
      try {
        if (transfer && transfer.length > 0) {
          this.worker.postMessage(message, transfer);
        } else {
          this.worker.postMessage(message);
        }
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  terminate(reason?: unknown): void {
    if (this.dead) return;
    this.dead = true;
    this.failAll(reason ?? createAbortError());
    try {
      this.worker.terminate();
    } catch {
      // Ignore double-terminate errors.
    }
  }

  private failAll(error: unknown): void {
    for (const entry of this.pending.values()) {
      entry.reject(error);
    }
    this.pending.clear();
  }
}

class BoundedWorkerGroup {
  private readonly factory: () => WorkerLike;
  private readonly maxWorkers: number;
  private readonly workers: ManagedWorker[] = [];
  private readonly idle: ManagedWorker[] = [];
  private readonly waiters: Array<{
    resolve: (worker: ManagedWorker) => void;
    reject: (error: unknown) => void;
  }> = [];
  private disposed = false;

  constructor(factory: () => WorkerLike, maxWorkers: number) {
    this.factory = factory;
    this.maxWorkers = Math.max(1, maxWorkers);
  }

  acquire(): Promise<ManagedWorker> {
    if (this.disposed) {
      return Promise.reject(createAbortError());
    }
    const existing = this.idle.pop();
    if (existing) {
      return Promise.resolve(existing);
    }
    if (this.workers.length < this.maxWorkers) {
      const created = new ManagedWorker(this.factory());
      this.workers.push(created);
      return Promise.resolve(created);
    }
    return new Promise<ManagedWorker>((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }

  release(worker: ManagedWorker): void {
    if (this.disposed || worker.dead) {
      const idx = this.workers.indexOf(worker);
      if (idx >= 0) this.workers.splice(idx, 1);
      worker.terminate();
      if (!this.disposed && this.waiters.length > 0 && this.workers.length < this.maxWorkers) {
        try {
          const replacement = new ManagedWorker(this.factory());
          this.workers.push(replacement);
          this.waiters.shift()?.resolve(replacement);
        } catch (error) {
          while (this.waiters.length > 0) {
            this.waiters.shift()?.reject(error);
          }
        }
      }
      return;
    }
    const next = this.waiters.shift();
    if (next) {
      next.resolve(worker);
      return;
    }
    this.idle.push(worker);
  }

  terminateIdle(): void {
    while (this.idle.length > 0) {
      const worker = this.idle.pop()!;
      const idx = this.workers.indexOf(worker);
      if (idx >= 0) this.workers.splice(idx, 1);
      worker.terminate();
    }
  }

  terminateAll(reason?: unknown): void {
    if (this.disposed) return;
    this.disposed = true;
    const err = reason ?? createAbortError();
    while (this.waiters.length > 0) {
      this.waiters.shift()?.reject(err);
    }
    this.idle.length = 0;
    while (this.workers.length > 0) {
      this.workers.pop()?.terminate(err);
    }
  }
}

/**
 * Create a bounded WebSfM worker pool with:
 * - Lazy CPU workers for detection, WASM matching, verification, retrieval, and sparse SfM.
 * - Ephemeral WebGPU matching worker that is ALWAYS terminated in `finally` to release VRAM,
 *   with transparent fallback to WASM matching on unavailability or error.
 * - Immediate `terminateAll()` wired to the provided `AbortSignal`.
 */
export function createSfmWorkerPool(options: SfmWorkerPoolOptions = {}): SfmWorkerPool {
  const concurrency = Math.max(1, Math.min(32, Math.round(options.concurrency ?? defaultConcurrency())));
  const signal = options.signal;
  const hasWebGpu = options.hasWebGpu ?? detectHasWebGpu();
  const createDetectWorker = options.createDetectWorker ?? defaultCreateDetectWorker;
  const createCpuWorker = options.createCpuWorker ?? defaultCreateCpuWorker;
  const createReconstructWorker = options.createReconstructWorker ?? defaultCreateReconstructWorker;
  const createGpuWorker = options.createGpuWorker ?? defaultCreateGpuWorker;

  const detectGroup = new BoundedWorkerGroup(createDetectWorker, concurrency);
  const cpuGroup = new BoundedWorkerGroup(createCpuWorker, concurrency);

  let activeGpuWorker: ManagedWorker | null = null;
  let activeReconstructWorker: ManagedWorker | null = null;
  let terminated = false;
  let nextId = 1;
  let gpuRunCounter = 1;

  const allocId = () => nextId++;

  const ensureAlive = () => {
    if (terminated || signal?.aborted) {
      throw createAbortError();
    }
  };

  const terminateAll = () => {
    if (terminated) return;
    terminated = true;
    const reason = createAbortError();
    if (activeGpuWorker) {
      const gpu = activeGpuWorker;
      activeGpuWorker = null;
      gpu.terminate(reason);
    }
    if (activeReconstructWorker) {
      const rec = activeReconstructWorker;
      activeReconstructWorker = null;
      rec.terminate(reason);
    }
    detectGroup.terminateAll(reason);
    cpuGroup.terminateAll(reason);
    if (signal) {
      signal.removeEventListener('abort', onAbort);
    }
  };

  const retireDetectWorkers = () => {
    detectGroup.terminateIdle();
  };

  const retireSurplusCpuWorkers = () => {
    cpuGroup.terminateIdle();
  };

  const onAbort = () => {
    terminateAll();
  };

  if (signal) {
    if (signal.aborted) {
      terminated = true;
    } else {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  async function withDetectWorker<T>(fn: (worker: ManagedWorker) => Promise<T>): Promise<T> {
    ensureAlive();
    const worker = await detectGroup.acquire();
    try {
      ensureAlive();
      return await fn(worker);
    } finally {
      detectGroup.release(worker);
    }
  }

  async function withCpuWorker<T>(fn: (worker: ManagedWorker) => Promise<T>): Promise<T> {
    ensureAlive();
    const worker = await cpuGroup.acquire();
    try {
      ensureAlive();
      return await fn(worker);
    } finally {
      cpuGroup.release(worker);
    }
  }

  const runDetect = async (task: DetectTaskInput): Promise<DetectTaskOutput> => {
    return withDetectWorker(async (worker) => {
      const id = allocId();
      const request: DetectWorkerRequest = {
        id,
        type: 'detect',
        uuid: task.uuid,
        blob: task.blob,
        maxImageSize: task.maxImageSize,
        width: task.width,
        height: task.height,
        contrastThreshold: task.contrastThreshold,
        maxKeypoints: task.maxKeypoints,
        maxOrientations: task.maxOrientations,
        subpixel: task.subpixel,
        faintRetry: task.faintRetry,
        maskLut: task.maskLut ?? null,
        mask: task.mask ?? null,
        sampleForCodebook: task.sampleForCodebook ?? null,
        cacheDirect: task.cacheDirect ?? null,
        prewarmTraining: task.prewarmTraining ?? null,
      };
      const transfer: Transferable[] = [];
      if (
        task.maskLut &&
        task.maskLut.byteOffset === 0 &&
        task.maskLut.byteLength === task.maskLut.buffer.byteLength
      ) {
        transfer.push(task.maskLut.buffer);
      }
      const response = await worker.request<DetectWorkerResponse>(id, request, transfer);
      if (!response.ok) {
        throw new Error(response.error);
      }
      if (response.storedDirect) {
        return {
          uuid: response.uuid,
          width: response.width,
          height: response.height,
          detectScale: response.detectScale,
          count: response.count,
          ms: response.ms,
          storedDirect: true,
          ...(response.xyScaleRespAngle ? { xyScaleRespAngle: response.xyScaleRespAngle } : {}),
          ...(response.rgb ? { rgb: response.rgb } : {}),
          ...(response.skippedMaskReason ? { skippedMaskReason: response.skippedMaskReason } : {}),
          ...(response.codebookSample ? { codebookSample: response.codebookSample } : {}),
          ...(response.prewarmRgba && response.prewarmWidth && response.prewarmHeight
            ? {
                prewarmRgba: response.prewarmRgba,
                prewarmWidth: response.prewarmWidth,
                prewarmHeight: response.prewarmHeight,
              }
            : {}),
        };
      }
      return {
        uuid: response.uuid,
        features: response.features,
        ms: response.ms,
        storedDirect: false,
        ...(response.skippedMaskReason ? { skippedMaskReason: response.skippedMaskReason } : {}),
        ...(response.codebookSample ? { codebookSample: response.codebookSample } : {}),
        ...(response.prewarmRgba && response.prewarmWidth && response.prewarmHeight
          ? {
              prewarmRgba: response.prewarmRgba,
              prewarmWidth: response.prewarmWidth,
              prewarmHeight: response.prewarmHeight,
            }
          : {}),
      };
    });
  };

  const runMatchPairs = async (
    pairs: readonly MatchPairDescriptor[],
    loadDescriptors: LoadDescriptorsFn,
    matchOptions: MatchPairsOptions = {},
  ): Promise<MatchPairsSummary> => {
    ensureAlive();
    const total = pairs.length;
    if (total === 0) {
      return { results: [], backend: hasWebGpu ? 'webgpu' : 'wasm' };
    }

    const dim = matchOptions.dim ?? DEFAULT_SIFT_DIM;
    const ratioThreshold = matchOptions.ratioThreshold ?? DEFAULT_RATIO_THRESHOLD;
    const crossCheck = matchOptions.crossCheck ?? true;
    const requestedBudgetBytes = matchOptions.cacheBudgetBytes ?? DEFAULT_GPU_CACHE_BUDGET_BYTES;
    const cacheBudgetBytes = Math.max(GPU_MIN_CACHE_BUDGET_BYTES, requestedBudgetBytes);

    // Cache-block pair ordering by image tile so working sets stay resident in the GPU LRU.
    const nodeIndex = new Map<string, number>();
    for (const pair of pairs) {
      if (!nodeIndex.has(pair.idA)) nodeIndex.set(pair.idA, nodeIndex.size);
      if (!nodeIndex.has(pair.idB)) nodeIndex.set(pair.idB, nodeIndex.size);
    }
    const order = Array.from({ length: total }, (_, idx) => idx);
    const sortOrderByTileSize = (tileSize: number) => {
      order.sort((a, b) => {
        const pa = pairs[a];
        const pb = pairs[b];
        const ta = Math.floor(Math.min(nodeIndex.get(pa.idA)!, nodeIndex.get(pa.idB)!) / tileSize);
        const tb = Math.floor(Math.min(nodeIndex.get(pb.idA)!, nodeIndex.get(pb.idB)!) / tileSize);
        if (ta !== tb) return ta - tb;
        const ua = Math.floor(Math.max(nodeIndex.get(pa.idA)!, nodeIndex.get(pa.idB)!) / tileSize);
        const ub = Math.floor(Math.max(nodeIndex.get(pb.idA)!, nodeIndex.get(pb.idB)!) / tileSize);
        if (ua !== ub) return ua - ub;
        return a - b;
      });
    };
    let currentTileSize = computeGpuTileSize(cacheBudgetBytes, GPU_DEFAULT_AVG_ENTRY_BYTES);
    sortOrderByTileSize(currentTileSize);

    const results: RawPairMatchResult[] = matchOptions.onPairDone ? [] : new Array(total);
    const completedFlags = new Uint8Array(total);
    let completed = 0;
    let gpuSucceededCount = 0;
    let fallbackReason: string | undefined;

    if (hasWebGpu) {
      let gpuWorker: ManagedWorker | null = null;
      const runId = `gpu-match-${gpuRunCounter++}`;
      const gpuResident = new Map<string, number>();
      const pinnedIds = new Map<string, number>();
      let residentBytes = 0;
      let effectiveBudgetBytes = cacheBudgetBytes;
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

      const inFlight = new Set<Promise<void>>();
      let gpuError: unknown = null;
      let loadError: unknown = null;

      try {
        ensureAlive();
        gpuWorker = new ManagedWorker(createGpuWorker());
        activeGpuWorker = gpuWorker;

        const beginId = allocId();
        const beginReq: GpuMatchWorkerRequest = {
          id: beginId,
          type: 'begin',
          runId,
          cacheBudgetBytes,
        };
        const beginResp = await gpuWorker.request<GpuMatchWorkerResponse>(beginId, beginReq);
        if (!beginResp.ok || beginResp.type !== 'begin' || !beginResp.result.ok) {
          fallbackReason =
            beginResp.ok && beginResp.type === 'begin' && !beginResp.result.ok
              ? beginResp.result.reason
              : beginResp.ok
                ? 'Unexpected WebGPU begin response.'
                : beginResp.error;
        } else {
          const rawBudget = (beginResp.result as { budgetBytes?: number }).budgetBytes;
          if (typeof rawBudget === 'number' && Number.isFinite(rawBudget) && rawBudget > 0) {
            effectiveBudgetBytes = Math.min(
              cacheBudgetBytes,
              Math.max(GPU_MIN_CACHE_BUDGET_BYTES, rawBudget),
            );
          }
          const nextTileSize = computeGpuTileSize(effectiveBudgetBytes, GPU_DEFAULT_AVG_ENTRY_BYTES);
          if (nextTileSize !== currentTileSize) {
            currentTileSize = nextTileSize;
            sortOrderByTileSize(nextTileSize);
          }

          const workerRef = gpuWorker;
          const callGpu = (
            idA: string,
            idB: string,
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
              idA,
              idB,
              descA,
              descB,
              dim,
              ratioThreshold,
              crossCheck,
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

          const finishGpuPair = (pos: number, origIdx: number, item: RawPairMatchResult) => {
            if (completedFlags[pos]) return;
            completedFlags[pos] = 1;
            completed++;
            gpuSucceededCount++;
            if (matchOptions.onPairDone) {
              matchOptions.onPairDone(item, completed, total);
            } else {
              results[origIdx] = item;
            }
          };

          for (let pos = 0; pos < total; pos++) {
            if (gpuError || loadError) break;
            ensureAlive();

            while (inFlight.size >= GPU_PIPELINE_DEPTH && !gpuError) {
              await Promise.race(inFlight);
            }
            if (gpuError || loadError) break;
            ensureAlive();

            if (matchOptions.beforeDispatch) {
              await matchOptions.beforeDispatch();
              if (gpuError || loadError) break;
              ensureAlive();
            }

            const origIdx = order[pos];
            const pair = pairs[origIdx];
            const sameSide = pair.idB === pair.idA;

            // Pin both IDs before any await so concurrent markResident() calls never evict them.
            pinId(pair.idA);
            if (!sameSide) pinId(pair.idB);

            let handedToTask = false;
            try {
              const needA = !gpuResident.has(pair.idA);
              const needB = !sameSide && !gpuResident.has(pair.idB);
              if (!needA) touchResident(pair.idA);
              if (!sameSide && !needB) touchResident(pair.idB);

              // Pre-load descriptors missing from our host LRU mirror in parallel.
              // Do NOT swallow non-abort loadDescriptors I/O errors (symmetric with WASM fallback).
              let preloadA: LoadedDescriptors | null = null;
              let preloadB: LoadedDescriptors | null = null;
              try {
                const [rawA, rawB] = await Promise.all([
                  needA ? loadDescriptors(pair.idA) : Promise.resolve(null),
                  needB ? loadDescriptors(pair.idB) : Promise.resolve(null),
                ]);
                preloadA = unwrapLoadedDescriptors(rawA);
                preloadB = sameSide ? preloadA : unwrapLoadedDescriptors(rawB);
              } catch (err) {
                loadError = err;
                break;
              }
              ensureAlive();

              const missingA = needA && !preloadA;
              const missingB = sameSide ? missingA : needB && !preloadB;
              if (missingA || missingB) {
                finishGpuPair(pos, origIdx, emptyPairResult(pair.idA, pair.idB));
                continue;
              }
              if (preloadA) markResident(pair.idA, approxGpuEntryBytes(preloadA.desc, dim));
              if (!sameSide && preloadB) markResident(pair.idB, approxGpuEntryBytes(preloadB.desc, dim));

              handedToTask = true;
              const taskPromise = (async () => {
                try {
                  let descA: Uint8Array | Float32Array | null = preloadA?.desc ?? null;
                  let ownedA = preloadA?.owned ?? false;
                  let descB: Uint8Array | Float32Array | null = preloadB?.desc ?? null;
                  let ownedB = preloadB?.owned ?? false;
                  let resp: GpuMatchWorkerResponse | null = null;

                  for (let attempt = 0; attempt < GPU_MAX_MATCH_ATTEMPTS; attempt++) {
                    resp = await callGpu(pair.idA, pair.idB, descA, ownedA, descB, ownedB);
                    if (!resp.ok || resp.type !== 'match') {
                      throw new Error(resp.ok ? 'Unexpected WebGPU match response.' : resp.error);
                    }
                    if (!resp.needs || resp.needs.length === 0) {
                      break;
                    }
                    if (attempt === GPU_MAX_MATCH_ATTEMPTS - 1) {
                      throw new Error(`WebGPU descriptor cache miss persisted for ${resp.needs.join(', ')}.`);
                    }

                    const needSet = new Set(resp.needs);
                    const highPressure = residentBytes > effectiveBudgetBytes * 0.75 || attempt >= 1;
                    const fetchA = highPressure || needSet.has(pair.idA);
                    const fetchB = !sameSide && (highPressure || needSet.has(pair.idB));
                    if (!fetchA) touchResident(pair.idA);
                    if (!sameSide && !fetchB) touchResident(pair.idB);

                    let retryA: LoadedDescriptors | null = null;
                    let retryB: LoadedDescriptors | null = null;
                    try {
                      const [rawA, rawB] = await Promise.all([
                        fetchA ? loadDescriptors(pair.idA) : Promise.resolve(null),
                        fetchB ? loadDescriptors(pair.idB) : Promise.resolve(null),
                      ]);
                      retryA = unwrapLoadedDescriptors(rawA);
                      retryB = sameSide ? retryA : unwrapLoadedDescriptors(rawB);
                    } catch (err) {
                      loadError = err;
                      throw err;
                    }
                    ensureAlive();

                    const retryMissingA = fetchA && !retryA;
                    const retryMissingB = sameSide ? retryMissingA : fetchB && !retryB;
                    if (retryMissingA || retryMissingB) {
                      finishGpuPair(pos, origIdx, emptyPairResult(pair.idA, pair.idB));
                      return;
                    }
                    descA = retryA?.desc ?? null;
                    ownedA = retryA?.owned ?? false;
                    descB = retryB?.desc ?? null;
                    ownedB = retryB?.owned ?? false;
                    if (descA) markResident(pair.idA, approxGpuEntryBytes(descA, dim));
                    if (!sameSide && descB) markResident(pair.idB, approxGpuEntryBytes(descB, dim));
                  }

                  if (!resp || !resp.ok || resp.type !== 'match') {
                    throw new Error('Unexpected WebGPU match state.');
                  }

                  finishGpuPair(pos, origIdx, {
                    idA: pair.idA,
                    idB: pair.idB,
                    pairs: resp.pairs ?? new Uint32Array(0),
                    distances: resp.distances ?? new Float32Array(0),
                    count: resp.count ?? 0,
                  });
                } finally {
                  unpinId(pair.idA);
                  if (!sameSide) unpinId(pair.idB);
                }
              })();

              const tracked = taskPromise.catch((err) => {
                if (!gpuError) gpuError = err;
              }).finally(() => {
                inFlight.delete(tracked);
              });
              inFlight.add(tracked);
            } finally {
              if (!handedToTask) {
                unpinId(pair.idA);
                if (!sameSide) unpinId(pair.idB);
              }
            }
          }

          if (inFlight.size > 0) {
            await Promise.all(inFlight);
          }

          if (loadError) {
            throw loadError;
          }
          if (gpuError) {
            throw gpuError;
          }

          try {
            const endId = allocId();
            const endReq: GpuMatchWorkerRequest = { id: endId, type: 'end', runId };
            await gpuWorker.request<GpuMatchWorkerResponse>(endId, endReq);
          } catch {
            // Worker is terminated unconditionally in finally.
          }
        }
      } catch (error) {
        if (terminated || signal?.aborted || loadError) {
          throw error;
        }
        fallbackReason = toErrorMessage(error);
      } finally {
        if (gpuWorker) {
          if (activeGpuWorker === gpuWorker) {
            activeGpuWorker = null;
          }
          gpuWorker.terminate();
        }
      }
    }

    const remainingPositions: number[] = [];
    for (let pos = 0; pos < total; pos++) {
      if (!completedFlags[pos]) {
        remainingPositions.push(pos);
      }
    }

    if (remainingPositions.length > 0) {
      let cursor = 0;
      const workerCount = Math.min(concurrency, remainingPositions.length);
      const runners: Promise<void>[] = [];

      for (let w = 0; w < workerCount; w++) {
        runners.push(
          (async () => {
            while (true) {
              ensureAlive();
              const rIdx = cursor++;
              if (rIdx >= remainingPositions.length) return;
              if (matchOptions.beforeDispatch) {
                await matchOptions.beforeDispatch();
                ensureAlive();
              }
              const pos = remainingPositions[rIdx];
              const idx = order[pos];
              const pair = pairs[idx];
              const sameSide = pair.idB === pair.idA;
              const [rawA, rawB] = await Promise.all([
                loadDescriptors(pair.idA),
                sameSide ? Promise.resolve(null) : loadDescriptors(pair.idB),
              ]);
              const loadedA = unwrapLoadedDescriptors(rawA);
              const loadedB = sameSide ? loadedA : unwrapLoadedDescriptors(rawB);
              ensureAlive();
              let item: RawPairMatchResult;
              if (!loadedA || !loadedB || loadedA.desc.length === 0 || loadedB.desc.length === 0) {
                item = emptyPairResult(pair.idA, pair.idB);
              } else {
                item = await withCpuWorker(async (worker) => {
                  const id = allocId();
                  const req: SfmWorkerRequest = {
                    id,
                    type: 'matchWasm',
                    descA: loadedA.desc,
                    descB: loadedB.desc,
                    dim,
                    ratioThreshold,
                    crossCheck,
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
                    idA: pair.idA,
                    idB: pair.idB,
                    pairs: resp.pairs,
                    distances: resp.distances,
                    count: resp.count,
                  };
                });
              }
              completedFlags[pos] = 1;
              completed++;
              if (matchOptions.onPairDone) {
                matchOptions.onPairDone(item, completed, total);
              } else {
                results[idx] = item;
              }
            }
          })(),
        );
      }

      await Promise.all(runners);
    }

    const backend: 'webgpu' | 'wasm' | 'mixed' =
      gpuSucceededCount === total ? 'webgpu' : gpuSucceededCount > 0 ? 'mixed' : 'wasm';

    return { results, backend, fallbackReason };
  };

  const runVerifyPair = async (task: VerifyPairInput): Promise<VerifyPairOutput | null> => {
    return withCpuWorker(async (worker) => {
      const id = allocId();
      const req: SfmWorkerRequest = {
        id,
        type: 'verify',
        ptsA: task.ptsA,
        ptsB: task.ptsB,
        ransacThreshPx: task.ransacThreshPx,
        maxIters: task.maxIters,
        hSkipBelow: task.hSkipBelow,
        verifier: task.verifier,
        order: task.order ?? null,
        distances: task.distances ?? null,
      };
      const transfer: Transferable[] = [];
      if (task.ptsA.byteOffset === 0 && task.ptsA.byteLength === task.ptsA.buffer.byteLength) {
        transfer.push(task.ptsA.buffer);
      }
      if (task.ptsB.byteOffset === 0 && task.ptsB.byteLength === task.ptsB.buffer.byteLength) {
        transfer.push(task.ptsB.buffer);
      }
      if (task.order && task.order.byteOffset === 0 && task.order.byteLength === task.order.buffer.byteLength) {
        transfer.push(task.order.buffer);
      }
      if (
        task.distances &&
        task.distances.byteOffset === 0 &&
        task.distances.byteLength === task.distances.buffer.byteLength
      ) {
        transfer.push(task.distances.buffer);
      }
      const resp = await worker.request<SfmWorkerResponse>(id, req, transfer);
      if (!('ok' in resp) || !resp.ok || resp.type !== 'verify') {
        throw new Error('ok' in resp && !resp.ok ? resp.error : 'Unexpected verify response.');
      }
      return resp.result;
    });
  };

  const runRetrieval = async <T extends Record<string, unknown>>(task: RetrievalTaskRequest): Promise<T> => {
    return withCpuWorker(async (worker) => {
      const id = allocId();
      const req: SfmWorkerRequest = {
        id,
        type: 'retrieval',
        task,
      };
      const transfer: Transferable[] = [];
      if (
        task.op === 'trainCodebook' &&
        task.samples.buffer instanceof ArrayBuffer &&
        task.samples.byteOffset === 0 &&
        task.samples.byteLength === task.samples.buffer.byteLength
      ) {
        transfer.push(task.samples.buffer);
      } else if (
        task.op === 'vladEncode' &&
        task.desc.buffer instanceof ArrayBuffer &&
        task.desc.byteOffset === 0 &&
        task.desc.byteLength === task.desc.buffer.byteLength
      ) {
        transfer.push(task.desc.buffer);
      } else if (
        task.op === 'topKSimilar' &&
        task.transferVectors === true &&
        task.vectors.buffer instanceof ArrayBuffer &&
        task.vectors.byteOffset === 0 &&
        task.vectors.byteLength === task.vectors.buffer.byteLength
      ) {
        transfer.push(task.vectors.buffer);
      }
      const resp = await worker.request<SfmWorkerResponse>(id, req, transfer);
      if (!('ok' in resp) || !resp.ok || resp.type !== 'retrieval') {
        throw new Error('ok' in resp && !resp.ok ? resp.error : 'Unexpected retrieval response.');
      }
      return resp.result as T;
    });
  };

  const runSparseReconstruct = async (
    input: Record<string, unknown>,
    hooks: SparseReconstructHooks = {},
  ): Promise<SerializedReconstructResult> => {
    ensureAlive();
    const recWorker = new ManagedWorker(createReconstructWorker());
    activeReconstructWorker = recWorker;
    const transferSet = new Set<ArrayBuffer>();
    const addOwned = (view: unknown) => {
      if (
        ArrayBuffer.isView(view) &&
        view.buffer instanceof ArrayBuffer &&
        view.byteOffset === 0 &&
        view.byteLength === view.buffer.byteLength
      ) {
        transferSet.add(view.buffer);
      }
    };
    const images = (input as { images?: Array<{ kp?: Record<string, unknown>; descU8?: unknown }> }).images;
    if (Array.isArray(images)) {
      for (const img of images) {
        if (img.kp) {
          addOwned(img.kp.xy);
          addOwned(img.kp.scale);
          addOwned(img.kp.rgb);
          addOwned(img.kp.hasColor);
        }
        addOwned(img.descU8);
      }
    }
    const pairs = (input as { pairs?: Array<{ matches?: unknown }> }).pairs;
    if (Array.isArray(pairs)) {
      for (const pair of pairs) {
        addOwned(pair.matches);
      }
    }

    try {
      const id = allocId();
      const req: SfmWorkerRequest = {
        id,
        type: 'reconstruct',
        input,
        liveSnapshots: hooks.liveSnapshots ?? true,
        snapshotIntervalMs: hooks.snapshotIntervalMs,
      };
      const resp = await recWorker.request<SfmWorkerResponse>(id, req, [...transferSet], (event) => {
        const evt = event as SfmWorkerResponse;
        if (!('type' in evt)) return;
        if (evt.type === 'progress') {
          hooks.onProgress?.(evt.done, evt.total, evt.label);
        } else if (evt.type === 'log') {
          hooks.onLog?.(evt.message, evt.level, evt.category);
        } else if (evt.type === 'snapshot') {
          hooks.onSnapshot?.(evt.snapshot);
        }
      });
      if (!('ok' in resp) || !resp.ok || resp.type !== 'reconstruct') {
        throw new Error('ok' in resp && !resp.ok ? resp.error : 'Unexpected reconstruct response.');
      }
      return resp.result;
    } finally {
      if (activeReconstructWorker === recWorker) {
        activeReconstructWorker = null;
      }
      recWorker.terminate();
    }
  };

  const openMatchSession = (
    loadDescriptors: LoadDescriptorsFn,
    matchOptions: OpenMatchSessionOptions = {},
  ): MatchSession =>
    createMatchSession(
      {
        concurrency,
        hasWebGpu,
        signal,
        isTerminated: () => terminated,
        ensureAlive,
        allocId,
        allocGpuRunId: () => `gpu-match-${gpuRunCounter++}`,
        createAbortError,
        createGpuWorker: () => new ManagedWorker(createGpuWorker()),
        onActiveGpuWorkerChange: (worker) => {
          activeGpuWorker = worker as ManagedWorker | null;
        },
        withCpuWorker: (fn) => withCpuWorker(fn),
      },
      loadDescriptors,
      matchOptions,
    );

  return {
    concurrency,
    runDetect,
    runMatchPairs,
    openMatchSession,
    runVerifyPair,
    runRetrieval,
    runSparseReconstruct,
    retireDetectWorkers,
    retireSurplusCpuWorkers,
    terminateAll,
  };
}
