import { createAbortError as createSharedAbortError } from '../utils/abortSignals';
import { addTransferableIfOwned, isTransferableWholeBuffer } from '../utils/transferables';
import type {
  DetectWorkerCodebookSampleSpec,
  DetectWorkerMaskSpec,
  DetectWorkerRequest,
  DetectWorkerResponse,
} from './detect.worker';
import { rasterizeDetectBlobOnMainThread } from './detectRaster';
import type {
  MatchVerifyWorkerRequest,
  MatchVerifyWorkerResponse,
  RetrievalTaskRequest,
} from './matchVerifyProtocol';
import type {
  SerializedReconstructResult,
  SfmReconstructWorkerRequest,
  SfmReconstructWorkerResponse,
} from './sfmReconstructProtocol';
import {
  createMatchSession,
  type MatchSession,
  type MatchSessionPairOptions,
  type OpenMatchSessionOptions,
} from './matchSession';
import type {
  LoadDescriptorsFn,
  LoadedDescriptors,
  MatchPairDescriptor,
  MatchPairsOptions,
  MatchPairsSummary,
  RawPairMatchResult,
} from './matchTypes';
import {
  DEFAULT_KMEANS_ITERATIONS,
  initCodebookKmeansPP,
  reduceKmeansLloydPartials,
  unscaleCodebookU8,
} from './retrievalMath';
import type { SfmFeatureRecord } from './types';

export type {
  LoadDescriptorsFn,
  LoadedDescriptors,
  MatchPairDescriptor,
  MatchPairsOptions,
  MatchPairsSummary,
  MatchSession,
  MatchSessionPairOptions,
  OpenMatchSessionOptions,
  RawPairMatchResult,
};

export interface WorkerLike {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror?: ((event: MessageEvent<unknown>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
}

export interface SfmWorkerPoolOptions {
  readonly concurrency?: number;
  readonly signal?: AbortSignal;
  readonly hasWebGpu?: boolean;
  readonly rasterizeOnMainThread?: boolean;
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
  runParallelKmeans?(
    samples: Float32Array | Uint8Array,
    dim: number,
    words: number,
    maxIter?: number,
    seed?: number,
  ): Promise<{ codebook: Float32Array; words: number; iterations: number }>;
  runSparseReconstruct(
    input: Record<string, unknown>,
    hooks?: SparseReconstructHooks,
  ): Promise<SerializedReconstructResult>;
  retireDetectWorkers(): void;
  retireSurplusCpuWorkers(): void;
  terminateAll(): void;
}

const WEBKIT_MAX_WASM_CONCURRENCY = 2;

export function isWebKitBrowser(ua?: string): boolean {
  const agent =
    ua ??
    (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
      ? navigator.userAgent
      : '');
  if (!/AppleWebKit/i.test(agent)) return false;
  if (/iPhone|iPad|iPod/i.test(agent)) return true;
  return !/Chrome|Chromium|Edg|OPR|Firefox|jsdom|HeadlessChrome/i.test(agent);
}

export function defaultConcurrency(
  hw: number = typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
    ? navigator.hardwareConcurrency
    : 4,
  ua?: string,
): number {
  // JavaScriptCore reserves multi-GiB fast-memory guard regions per WebAssembly.Memory;
  // capping concurrent detect + matchVerify workers keeps simultaneous WASM instances <= 6
  // while leaving Chromium/Firefox concurrency untouched.
  const cap = isWebKitBrowser(ua) ? WEBKIT_MAX_WASM_CONCURRENCY : 32;
  return Math.min(cap, Math.max(1, hw - 1));
}

function detectHasWebGpu(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean(navigator.gpu);
}

function createAbortError(message = 'SfM operation was aborted.'): DOMException {
  return createSharedAbortError(message);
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
  return new Worker(new URL('./workers/matchGpu.worker.ts', import.meta.url), { type: 'module' });
}

interface PendingCall<T> {
  readonly resolve: (value: T) => void;
  readonly reject: (error: unknown) => void;
  readonly onEvent?: (event: unknown) => void;
}

class ManagedWorker {
  readonly worker: WorkerLike;
  private readonly pending = new Map<number, PendingCall<unknown>>();
  cachedCodebookId: number | null = null;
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
    this.worker.onmessageerror = () => {
      const err = new Error('Worker message deserialization failed.');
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
  const shouldRasterizeOnMainThread =
    options.rasterizeOnMainThread ??
    (!options.createDetectWorker &&
      typeof OffscreenCanvas !== 'function' &&
      typeof document !== 'undefined' &&
      typeof createImageBitmap === 'function');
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
    const raster = shouldRasterizeOnMainThread
      ? await (async () => {
          ensureAlive();
          const decoded = await rasterizeDetectBlobOnMainThread({
            blob: task.blob,
            maxImageSize: task.maxImageSize,
            width: task.width,
            height: task.height,
            maskLut: task.maskLut,
            mask: task.mask,
            prewarmTraining: task.prewarmTraining,
          });
          ensureAlive();
          return decoded;
        })()
      : null;

    return withDetectWorker(async (worker) => {
      const id = allocId();
      const transferSet = new Set<ArrayBuffer>();
      let request: DetectWorkerRequest;
      if (raster) {
        addTransferableIfOwned(raster.rgba, true, transferSet);
        addTransferableIfOwned(raster.maskLut, true, transferSet);
        request = {
          id,
          type: 'detect',
          uuid: task.uuid,
          blob: null,
          preDecoded: {
            rgba: raster.rgba,
            width: raster.width,
            height: raster.height,
            nativeWidth: raster.nativeWidth,
            nativeHeight: raster.nativeHeight,
            detectScale: raster.detectScale,
            detectScaleX: raster.detectScaleX,
            detectScaleY: raster.detectScaleY,
            maskLut: raster.maskLut,
            ...(raster.maskWidth !== undefined ? { maskWidth: raster.maskWidth } : {}),
            ...(raster.maskHeight !== undefined ? { maskHeight: raster.maskHeight } : {}),
            ...(raster.skippedMaskReason ? { skippedMaskReason: raster.skippedMaskReason } : {}),
          },
          maxImageSize: task.maxImageSize,
          width: task.width,
          height: task.height,
          contrastThreshold: task.contrastThreshold,
          maxKeypoints: task.maxKeypoints,
          maxOrientations: task.maxOrientations,
          subpixel: task.subpixel,
          faintRetry: task.faintRetry,
          maskLut: null,
          mask: null,
          sampleForCodebook: task.sampleForCodebook ?? null,
          cacheDirect: task.cacheDirect ?? null,
          prewarmTraining: null,
        };
      } else {
        request = {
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
        addTransferableIfOwned(task.maskLut, true, transferSet);
      }
      const response = await worker.request<DetectWorkerResponse>(id, request, [...transferSet]);
      if (!response.ok) {
        throw new Error(response.error);
      }
      const prewarmRgba = raster?.prewarmRgba ?? response.prewarmRgba;
      const prewarmWidth = raster?.prewarmWidth ?? response.prewarmWidth;
      const prewarmHeight = raster?.prewarmHeight ?? response.prewarmHeight;
      const skippedMaskReason = raster?.skippedMaskReason ?? response.skippedMaskReason;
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
          ...(skippedMaskReason ? { skippedMaskReason } : {}),
          ...(response.codebookSample ? { codebookSample: response.codebookSample } : {}),
          ...(prewarmRgba && prewarmWidth && prewarmHeight
            ? { prewarmRgba, prewarmWidth, prewarmHeight }
            : {}),
        };
      }
      return {
        uuid: response.uuid,
        features: response.features,
        ms: response.ms,
        storedDirect: false,
        ...(skippedMaskReason ? { skippedMaskReason } : {}),
        ...(response.codebookSample ? { codebookSample: response.codebookSample } : {}),
        ...(prewarmRgba && prewarmWidth && prewarmHeight
          ? { prewarmRgba, prewarmWidth, prewarmHeight }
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
    if (pairs.length === 0) {
      return { results: [], backend: hasWebGpu ? 'webgpu' : 'wasm' };
    }

    let originalResults: RawPairMatchResult[] | null = null;
    let sessionOptions: OpenMatchSessionOptions = matchOptions;
    if (!matchOptions.onPairDone) {
      const indexQueues = new Map<string, number[]>();
      for (let i = 0; i < pairs.length; i++) {
        const key = `${pairs[i].idA}\0${pairs[i].idB}`;
        const queue = indexQueues.get(key);
        if (queue) queue.push(i);
        else indexQueues.set(key, [i]);
      }
      originalResults = new Array<RawPairMatchResult>(pairs.length);
      sessionOptions = {
        ...matchOptions,
        onPairDone: (res) => {
          const queue = indexQueues.get(`${res.idA}\0${res.idB}`);
          const idx = queue?.shift();
          if (idx !== undefined) {
            originalResults![idx] = res;
          }
        },
      };
    }

    const session = openMatchSession(loadDescriptors, sessionOptions);
    try {
      session.enqueuePairs(pairs);
      const summary = await session.finish();
      return originalResults ? { ...summary, results: originalResults } : summary;
    } finally {
      await session.close();
    }
  };

  const runVerifyPair = async (task: VerifyPairInput): Promise<VerifyPairOutput | null> => {
    return withCpuWorker(async (worker) => {
      const id = allocId();
      const req: MatchVerifyWorkerRequest = {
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
      const transferSet = new Set<ArrayBuffer>();
      addTransferableIfOwned(task.ptsA, true, transferSet);
      addTransferableIfOwned(task.ptsB, true, transferSet);
      addTransferableIfOwned(task.order, true, transferSet);
      addTransferableIfOwned(task.distances, true, transferSet);
      const resp = await worker.request<MatchVerifyWorkerResponse>(id, req, [...transferSet]);
      if (!('ok' in resp) || !resp.ok || resp.type !== 'verify') {
        throw new Error('ok' in resp && !resp.ok ? resp.error : 'Unexpected verify response.');
      }
      return resp.result;
    });
  };

  const runRetrieval = async <T extends Record<string, unknown>>(task: RetrievalTaskRequest): Promise<T> => {
    return withCpuWorker(async (worker) => {
      const id = allocId();
      let effectiveTask: RetrievalTaskRequest = task;
      const shouldCacheCodebook =
        task.op === 'vladEncode' && task.codebookId !== undefined && task.codebook !== undefined;
      if (shouldCacheCodebook && worker.cachedCodebookId === task.codebookId) {
        const { codebook: _omitted, ...withoutCodebook } = task;
        void _omitted;
        effectiveTask = withoutCodebook;
      }
      const req: MatchVerifyWorkerRequest = {
        id,
        type: 'retrieval',
        task: effectiveTask,
      };
      const transferSet = new Set<ArrayBuffer>();
      if (effectiveTask.op === 'trainCodebook') {
        addTransferableIfOwned(effectiveTask.samples, true, transferSet);
      } else if (effectiveTask.op === 'vladEncode') {
        addTransferableIfOwned(effectiveTask.desc, true, transferSet);
      } else if (effectiveTask.op === 'topKSimilar' && effectiveTask.transferVectors === true) {
        addTransferableIfOwned(effectiveTask.vectors, true, transferSet);
      } else if (effectiveTask.op === 'kmeansLoadSlice') {
        addTransferableIfOwned(effectiveTask.samples, true, transferSet);
      }
      const resp = await worker.request<MatchVerifyWorkerResponse>(id, req, [...transferSet]);
      if (!('ok' in resp) || !resp.ok || resp.type !== 'retrieval') {
        throw new Error('ok' in resp && !resp.ok ? resp.error : 'Unexpected retrieval response.');
      }
      if (shouldCacheCodebook) {
        worker.cachedCodebookId = task.codebookId!;
      }
      return resp.result as T;
    });
  };

  let nextKmeansSliceId = 1;
  const runParallelKmeans = async (
    samples: Float32Array | Uint8Array,
    dim: number,
    wordsRequested: number,
    maxIter: number = DEFAULT_KMEANS_ITERATIONS,
    seed = 1,
  ): Promise<{ codebook: Float32Array; words: number; iterations: number }> => {
    const totalRows = dim > 0 ? Math.floor(samples.length / dim) : 0;
    const workerCount = Math.min(concurrency, 8, Math.max(1, Math.floor(totalRows / 256)));
    if (workerCount <= 1 || totalRows < 1024) {
      return runRetrieval<{ codebook: Float32Array; words: number; iterations: number }>({
        op: 'trainCodebook',
        samples,
        dim,
        words: wordsRequested,
        iterations: maxIter,
        seed,
      });
    }

    const { codebook, words } = initCodebookKmeansPP(samples, dim, wordsRequested, seed);
    if (words === 0) return { codebook, words: 0, iterations: 0 };

    const sliceId = nextKmeansSliceId++;
    const rowsPerWorker = Math.ceil(totalRows / workerCount);
    const sendTask = async <T extends Record<string, unknown>>(
      worker: ManagedWorker,
      task: RetrievalTaskRequest,
      transfer: Transferable[] = [],
    ): Promise<T> => {
      const id = allocId();
      const resp = await worker.request<MatchVerifyWorkerResponse>(id, { id, type: 'retrieval', task }, transfer);
      if (!('ok' in resp) || !resp.ok || resp.type !== 'retrieval') {
        throw new Error('ok' in resp && !resp.ok ? resp.error : 'Unexpected retrieval response.');
      }
      return resp.result as T;
    };

    const workers: ManagedWorker[] = [];
    let releaseGateFn!: () => void;
    let released = false;
    const releaseGate = new Promise<void>((resolve) => {
      releaseGateFn = resolve;
    });
    let allAcquiredFn!: () => void;
    let allAcquiredErr!: (err: unknown) => void;
    const allAcquired = new Promise<void>((resolve, reject) => {
      allAcquiredFn = resolve;
      allAcquiredErr = reject;
    });
    const acquirePromises = Array.from({ length: workerCount }, () =>
      withCpuWorker(async (worker) => {
        workers.push(worker);
        if (workers.length === workerCount) allAcquiredFn();
        await releaseGate;
      }).catch((err: unknown) => {
        allAcquiredErr(err);
        throw err;
      }),
    );

    try {
      await allAcquired;
    } catch (err) {
      released = true;
      releaseGateFn();
      await Promise.allSettled(acquirePromises);
      throw err;
    }

    let iterations = 0;
    try {
      await Promise.all(
        workers.map((worker, s) => {
          const start = s * rowsPerWorker;
          const end = Math.min(totalRows, start + rowsPerWorker);
          const slice = samples.slice(start * dim, end * dim);
          return sendTask(worker, { op: 'kmeansLoadSlice', sliceId, samples: slice, dim }, [slice.buffer]);
        }),
      );

      for (; iterations < maxIter; iterations++) {
        const partials = await Promise.all(
          workers.map((worker) =>
            sendTask<{ sums: Float64Array; counts: Int32Array; changed: number }>(
              worker,
              { op: 'kmeansLloydStep', sliceId, codebook, words },
            ),
          ),
        );
        const reduced = reduceKmeansLloydPartials(partials, words, dim, codebook);
        if (reduced.changed === 0) break;
        if (reduced.emptyWords.length === 1) {
          const emptyWord = reduced.emptyWords[0];
          const farthests = await Promise.all(
            workers.map((worker) =>
              sendTask<{ row: Float32Array; dist: number }>(worker, { op: 'kmeansFarthest', sliceId, codebook }),
            ),
          );
          let bestDist = -1;
          let bestRow: Float32Array | null = null;
          for (let s = 0; s < farthests.length; s++) {
            if (farthests[s].dist > bestDist) {
              bestDist = farthests[s].dist;
              bestRow = farthests[s].row;
            }
          }
          if (bestRow) codebook.set(bestRow, emptyWord * dim);
        } else if (reduced.emptyWords.length > 1) {
          // Pick distinct farthest samples relative to all currently occupied centroids
          // so multiple empty words never collapse onto duplicate centroids.
          const skipWords = new Set<number>(reduced.emptyWords);
          const usedRows = new Set<number>();
          for (const emptyWord of reduced.emptyWords) {
            let bestRowIdx = 0;
            let bestMinDist = -1;
            for (let i = 0; i < totalRows; i++) {
              if (usedRows.has(i)) continue;
              const ox = i * dim;
              let minDist = Infinity;
              for (let w = 0; w < words; w++) {
                if (skipWords.has(w)) continue;
                const oc = w * dim;
                let dist = 0;
                for (let d = 0; d < dim; d++) {
                  const diff = samples[ox + d] - codebook[oc + d];
                  dist += diff * diff;
                }
                if (dist < minDist) minDist = dist;
              }
              if (minDist > bestMinDist) {
                bestMinDist = minDist;
                bestRowIdx = i;
              }
            }
            usedRows.add(bestRowIdx);
            skipWords.delete(emptyWord);
            const srcBase = bestRowIdx * dim;
            const dstBase = emptyWord * dim;
            for (let d = 0; d < dim; d++) codebook[dstBase + d] = samples[srcBase + d];
          }
        }
      }
    } finally {
      await Promise.allSettled(
        workers.map((worker) => sendTask(worker, { op: 'kmeansFreeSlice', sliceId })),
      );
      if (!released) {
        released = true;
        releaseGateFn();
      }
      await Promise.allSettled(acquirePromises);
    }

    if (samples instanceof Uint8Array) unscaleCodebookU8(codebook);
    return { codebook, words, iterations };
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
      if (ArrayBuffer.isView(view) && isTransferableWholeBuffer(view)) {
        transferSet.add(view.buffer as ArrayBuffer);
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
      const req: SfmReconstructWorkerRequest = {
        id,
        type: 'reconstruct',
        input,
        liveSnapshots: hooks.liveSnapshots ?? true,
        snapshotIntervalMs: hooks.snapshotIntervalMs,
      };
      const resp = await recWorker.request<SfmReconstructWorkerResponse>(id, req, [...transferSet], (event) => {
        const evt = event as SfmReconstructWorkerResponse;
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
    runParallelKmeans,
    runSparseReconstruct,
    retireDetectWorkers,
    retireSurplusCpuWorkers,
    terminateAll,
  };
}
