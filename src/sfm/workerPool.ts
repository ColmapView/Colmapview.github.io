import { createAbortError as createSharedAbortError } from '../utils/abortSignals';
import { addTransferableIfOwned, isTransferableWholeBuffer } from '../utils/transferables';
import type {
  DetectWorkerCodebookSampleSpec,
  DetectWorkerMaskSpec,
  DetectWorkerRequest,
  DetectWorkerResponse,
} from './detect.worker';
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
import type { SfmFeatureRecord } from './types';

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
      const transferSet = new Set<ArrayBuffer>();
      addTransferableIfOwned(task.maskLut, true, transferSet);
      const response = await worker.request<DetectWorkerResponse>(id, request, [...transferSet]);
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
      const req: MatchVerifyWorkerRequest = {
        id,
        type: 'retrieval',
        task,
      };
      const transferSet = new Set<ArrayBuffer>();
      if (task.op === 'trainCodebook') {
        addTransferableIfOwned(task.samples, true, transferSet);
      } else if (task.op === 'vladEncode') {
        addTransferableIfOwned(task.desc, true, transferSet);
      } else if (task.op === 'topKSimilar' && task.transferVectors === true) {
        addTransferableIfOwned(task.vectors, true, transferSet);
      }
      const resp = await worker.request<MatchVerifyWorkerResponse>(id, req, [...transferSet]);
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
    runSparseReconstruct,
    retireDetectWorkers,
    retireSurplusCpuWorkers,
    terminateAll,
  };
}
