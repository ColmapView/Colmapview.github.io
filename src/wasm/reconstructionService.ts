import type { Camera, Point2D, Reconstruction } from '../types/colmap';
import type { Sim3dEuler } from '../types/sim3d';
import type { WasmReconstructionWrapper } from './reconstruction';
import {
  assertPointViewResult, assertReconstructionSnapshot, isReconstructionRequest, isReconstructionResponse, MAX_OBSERVATION_PAGE,
  isReconstructionExportFiles, isTypedColumn, type ReconstructionCancellation, type ReconstructionOriginalExport, type ReconstructionResponse,
  type ReconstructionExecutionMode, type ReconstructionExportFiles, type ReconstructionExportPayload,
  type ReconstructionLoadFiles, type ReconstructionOperation, type ReconstructionOperationPayloads,
  type ReconstructionOperationResults, type ReconstructionPhase, type ReconstructionPointSource,
  type ReconstructionRequest, type ReconstructionSnapshotData,
} from './reconstructionProtocol';
import { appLogger } from '../utils/logger';
import { createPointMembershipViews } from './compactPointMembership';
import type { PointViewRequest, PointViewResult } from '../paging/pointView';
import { shouldPageReconstruction } from '../paging/policy';
import { awaitWithAbort } from '../utils/awaitWithAbort';
import { adoptExportFiles, discardExportFiles, releaseTemporaryExports, retainExportOriginal } from '../parsers/exportStorage';

interface Authority {
  execute(request: ReconstructionRequest, progress: (phase: ReconstructionPhase) => void, signal?: AbortSignal): Promise<ReconstructionOperationResults[ReconstructionOperation]>;
  dispose(): void | Promise<void>;
}
export interface ReconstructionServiceOptions {
  signal?: AbortSignal;
  onProgress?: (phase: ReconstructionPhase) => void;
  workerFactory?: (() => Worker) | null;
  authorityFactory?: () => Promise<Authority>;
  initializationTimeoutMs?: number;
}

class WorkerTransportError extends Error {}
export function reconstructionAbortError(): DOMException {
  return new DOMException('Reconstruction operation cancelled', 'AbortError');
}

interface PendingRequest {
  operation: ReconstructionOperation;
  resolve(value: ReconstructionOperationResults[ReconstructionOperation]): void;
  reject(error: Error): void;
  cleanup(): void;
}

function isObservationPage(value: unknown): value is Point2D[] {
  if (!Array.isArray(value)) return false;
  for (const point of value) {
    if (!point || typeof point.point3DId !== 'bigint' || !Array.isArray(point.xy) || point.xy.length !== 2
      || typeof point.xy[0] !== 'number' || typeof point.xy[1] !== 'number') return false;
  }
  return true;
}

function releaseOrphan(response: ReconstructionResponse) {
  if (response.type === 'result' && response.temporaryExports) {
    void releaseTemporaryExports(response.temporaryExports, false)
      .catch(error => appLogger.warn('[Reconstruction] Failed to remove unclaimed exports:', error));
  }
}

function discardCancelledExport(files: ReconstructionExportFiles) {
  void discardExportFiles(files).catch(error => appLogger.warn('[Reconstruction] Failed to discard cancelled exports:', error));
}

let nextGeneration = 0;

/** Async operations own all reconstruction records. The UI receives only immutable render snapshots. */
export class ReconstructionService {
  readonly generation = ++nextGeneration;
  mode: ReconstructionExecutionMode = 'worker';
  private worker: Worker | null = null;
  private authority: Authority | null = null;
  private readonly options: ReconstructionServiceOptions;
  private files: ReconstructionLoadFiles | null;
  private pending = new Map<number, PendingRequest>();
  private requestId = 0;
  private disposed = false;
  private revision = 0;
  private pagedCount: number | null = null;
  private queue = Promise.resolve();
  private fallbackUsed = false;
  private journal: ReconstructionRequest[] = [];

  constructor(files: ReconstructionLoadFiles, options: ReconstructionServiceOptions = {}) {
    this.files = files;
    this.options = options;
  }

  async load(): Promise<ReconstructionSnapshot> {
    const { signal } = this.options;
    if (this.disposed || signal?.aborted) throw reconstructionAbortError();
    const abort = () => this.dispose();
    signal?.addEventListener('abort', abort, { once: true });
    try {
      try {
        if (this.options.workerFactory === null || (this.options.workerFactory === undefined && typeof Worker === 'undefined')) {
          throw new WorkerTransportError('Workers unavailable');
        }
        this.worker = this.options.workerFactory
          ? this.options.workerFactory()
          : new Worker(new URL('./reconstruction.worker.ts', import.meta.url), { type: 'module', name: 'colmap-reconstruction' });
        this.worker.onmessage = event => this.receive(event.data);
        this.worker.onerror = event => {
          event.preventDefault();
          this.failWorker(new WorkerTransportError(event.message || 'Reconstruction worker crashed'));
        };
        this.worker.onmessageerror = () => this.failWorker(new WorkerTransportError('Invalid reconstruction worker message'));
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            this.send('init', null),
            new Promise<never>((_, reject) => {
              timeout = setTimeout(() => reject(new WorkerTransportError('Reconstruction worker initialization timed out')),
                this.options.initializationTimeoutMs ?? 15000);
            }),
          ]);
        } finally {
          clearTimeout(timeout);
        }
      } catch (error) {
        if (this.disposed) throw reconstructionAbortError();
        await this.startFallback(error);
      }
      const result = await this.requestWithRecovery('load', this.files!, signal);
      return this.install(result);
    } catch (error) {
      this.dispose();
      throw error;
    } finally {
      signal?.removeEventListener('abort', abort);
    }
  }

  private receive(value: unknown): void {
    if (this.disposed) return;
    if (!isReconstructionResponse(value)) {
      this.failWorker(new WorkerTransportError('Malformed reconstruction worker response'));
      return;
    }
    const pending = this.pending.get(value.requestId);
    if (value.generation !== this.generation || !pending || pending.operation !== value.operation) {
      releaseOrphan(value);
      return;
    }
    if (value.type === 'progress') {
      if (value.operation === 'load' || value.operation === 'init') this.options.onProgress?.(value.phase);
      return;
    }
    this.pending.delete(value.requestId);
    pending.cleanup();
    if (value.type === 'error') pending.reject(new Error(value.error.message));
    else if (value.temporaryExports || value.originalExports) {
      // The envelope validator checked every sideband entry against a Blob.
      void this.acceptExport(value.result as ReconstructionExportFiles, value.originalExports, value.temporaryExports)
        .then(pending.resolve, pending.reject);
    } else pending.resolve(value.result);
  }

  private async acceptExport(files: ReconstructionExportFiles, originals?: ReconstructionOriginalExport[], staged?: Record<string, string>, input = this.files) {
    try {
      if (input) {
        for (const path of ['images.bin', 'points3D.bin'] as const) {
          const source = path === 'images.bin' ? input.imagesFile : input.points3DFile;
          const part = files[path];
          // In-process exports retain object identity; structured cloning does not.
          if (part instanceof Blob && (part === source || originals?.includes(path))) {
            files[path] = retainExportOriginal(part, source);
          }
        }
      }
      if (staged) await adoptExportFiles(files, staged);
      return files;
    } catch (error) {
      await discardExportFiles(files);
      throw error;
    }
  }

  private async send<K extends ReconstructionOperation>(operation: K, payload: ReconstructionOperationPayloads[K], signal?: AbortSignal): Promise<ReconstructionOperationResults[K]> {
    if (this.disposed || signal?.aborted) throw reconstructionAbortError();
    const request = { requestId: ++this.requestId, generation: this.generation, operation, payload } as ReconstructionRequest;
    if (!isReconstructionRequest(request)) throw new Error('Invalid reconstruction operation payload');
    const authority = this.authority;
    if (authority) {
      const input = this.files;
      const result = await authority.execute(request, phase => {
        if (!this.disposed && !signal?.aborted && (operation === 'load' || operation === 'init')) this.options.onProgress?.(phase);
      }, signal);
      // Claim a separate key even if the caller cancelled during the last
      // await. A previous export may still be consuming the same original.
      if (operation === 'export' && this.pagedCount !== null && isReconstructionExportFiles(result)) {
        await this.acceptExport(result, undefined, undefined, input);
      }
      if (this.disposed || signal?.aborted) {
        if (operation === 'export' && isReconstructionExportFiles(result)) await discardExportFiles(result);
        if (this.disposed) await authority.dispose();
        throw reconstructionAbortError();
      }
      return result as ReconstructionOperationResults[K];
    }
    const worker = this.worker;
    if (!worker) throw new WorkerTransportError('Reconstruction worker is unavailable');
    return new Promise<ReconstructionOperationResults[K]>((resolve, reject) => {
      const abort = () => {
        const pending = this.pending.get(request.requestId);
        if (!pending) return;
        this.pending.delete(request.requestId);
        pending.cleanup();
        reject(reconstructionAbortError());
        if (this.pagedCount !== null) {
          try {
            worker.postMessage({ type: 'cancel', requestId: request.requestId, generation: this.generation } satisfies ReconstructionCancellation);
          } catch (error) {
            this.failWorker(new WorkerTransportError(error instanceof Error ? error.message : String(error)));
          }
        }
      };
      this.pending.set(request.requestId, {
        operation,
        resolve: result => resolve(result as ReconstructionOperationResults[K]), reject,
        cleanup: () => signal?.removeEventListener('abort', abort),
      });
      signal?.addEventListener('abort', abort, { once: true });
      try {
        worker.postMessage(request);
      } catch (error) {
        this.failWorker(new WorkerTransportError(error instanceof Error ? error.message : String(error)));
      }
    });
  }

  private failWorker(error: Error): void {
    const worker = this.worker;
    this.worker = null;
    for (const pending of this.pending.values()) { pending.cleanup(); pending.reject(error); }
    this.pending.clear();
    if (!worker) return;
    if (!this.disposed || (this.pagedCount === null && (!this.files || !shouldPageReconstruction(this.files)))) {
      // Synchronous WASM parses cannot process a cancellation message.
      worker.terminate();
      return;
    }
    // Let a paged owner abort its scans and unlink temporary files before the
    // hard stop. Never leave a stuck worker alive after its scene is replaced.
    const request = { operation: 'dispose', requestId: ++this.requestId, generation: this.generation, payload: null } satisfies ReconstructionRequest;
    const stop = () => { clearTimeout(deadline); worker.terminate(); };
    const deadline = setTimeout(stop, 5000);
    worker.onmessage = ({ data }) => {
      if (!isReconstructionResponse(data)) return;
      if (data.operation === 'dispose' && data.requestId === request.requestId
        && data.generation === request.generation && data.type !== 'progress') stop();
      else releaseOrphan(data);
    };
    worker.onerror = worker.onmessageerror = stop;
    try { worker.postMessage(request); }
    catch { stop(); }
  }

  private async startFallback(reason: unknown): Promise<void> {
    if (this.fallbackUsed || this.disposed) throw this.disposed ? reconstructionAbortError() : reason;
    this.fallbackUsed = true;
    this.failWorker(new WorkerTransportError('Switching to compatible current-thread fallback'));
    this.mode = 'main-thread-fallback';
    appLogger.warn('[Reconstruction] Using current-thread fallback:', reason);
    const authority = await (this.options.authorityFactory?.()
      ?? import('./reconstructionAuthority').then(module => new module.ReconstructionAuthority()));
    if (this.disposed) { await authority.dispose(); throw reconstructionAbortError(); }
    this.authority = authority;
  }

  private async requestWithRecovery<K extends ReconstructionOperation>(operation: K, payload: ReconstructionOperationPayloads[K], signal?: AbortSignal): Promise<ReconstructionOperationResults[K]> {
    try {
      return await this.send(operation, payload, signal);
    } catch (error) {
      // Input/operation errors never cause another parse. Only transport failure permits one replay.
      if (!(error instanceof WorkerTransportError) || this.fallbackUsed || signal?.aborted) throw error;
      await this.startFallback(error);
      if (operation !== 'load') {
        try {
          let restored: unknown = await this.send('load', this.files!);
          for (const edit of this.journal) restored = await this.authority!.execute(edit, () => undefined);
          assertReconstructionSnapshot(restored);
          if (restored.revision !== this.revision || (restored.paged ? restored.reconstruction.globalStats.totalPoints : null) !== this.pagedCount) {
            throw new Error('Could not restore the active reconstruction revision');
          }
        } catch (replayError) {
          // A partial replay must never become the authority for a live snapshot.
          this.dispose();
          throw replayError;
        }
      }
      return this.send(operation, payload, signal);
    }
  }

  private install(data: ReconstructionSnapshotData): ReconstructionSnapshot {
    assertReconstructionSnapshot(data);
    const total = data.paged ? data.reconstruction.globalStats.totalPoints : null;
    if (data.revision !== this.revision + 1 || (this.revision !== 0 && this.pagedCount !== total)) {
      throw new Error('Invalid reconstruction revision or total point count');
    }
    this.revision = data.revision;
    this.pagedCount = total;
    // No postMessage clone separates fallback metadata from the caller. Keep
    // mutable UI maps and pose arrays out of the authoritative edit journal.
    if (data.paged && this.authority) data = { ...data, reconstruction: structuredClone(data.reconstruction) };
    if (data.pointMembership) {
      data = { ...data, reconstruction: {
        ...data.reconstruction, imageToPoint3DIds: createPointMembershipViews(data.pointMembership),
      } };
    }
    return new ReconstructionSnapshot(data, this);
  }

  private serialized<T>(revision: number, operation: () => Promise<T>, signal?: AbortSignal, discard?: (value: T) => void): Promise<T> {
    const result = this.queue.then(() => {
      if (this.disposed || signal?.aborted) throw reconstructionAbortError();
      if (revision !== this.revision) throw new Error('Reconstruction changed before the operation started');
      return operation();
    });
    this.queue = result.then(() => undefined, () => undefined);
    return awaitWithAbort(result, signal, discard);
  }

  pointView(revision: number, request: PointViewRequest, signal?: AbortSignal): Promise<PointViewResult> {
    return this.serialized(revision, async () => {
      const result = await this.requestWithRecovery('pointView', request, signal);
      assertPointViewResult(result, request);
      return result;
    }, signal);
  }

  previewMembership(revision: number, imageId: number, previewIds: BigUint64Array, signal?: AbortSignal): Promise<BigUint64Array> {
    return this.serialized(revision, async () => {
      const result = await this.requestWithRecovery('previewMembership', { imageId }, signal);
      if (!isTypedColumn(result, BigUint64Array) || result.length > previewIds.length) throw new Error('Invalid preview membership');
      // Verify an ordered subset without allocating a second index.
      let row = 0;
      for (const id of result) {
        row = previewIds.indexOf(id, row);
        if (row === -1) throw new Error('Invalid preview membership');
        row++;
      }
      return result;
    }, signal);
  }

  observationPage(revision: number, imageId: number, first: number, count: number, signal?: AbortSignal): Promise<Point2D[]> {
    return this.serialized(revision, async () => {
      const result = await this.requestWithRecovery('observationPage', { imageId, first, count }, signal);
      if (!isObservationPage(result) || result.length !== count) throw new Error('Invalid observation page response');
      return result;
    }, signal);
  }

  imageConnections(revision: number, imageId: number, signal?: AbortSignal): Promise<Map<number, number>> {
    return this.serialized(revision, async () => {
      const result = await this.requestWithRecovery('imageConnections', { imageId }, signal);
      if (!(result instanceof Map)) throw new Error('Invalid image connections');
      for (const [id, matches] of result) {
        if (!Number.isSafeInteger(id) || id < 0 || !Number.isSafeInteger(matches) || matches < 0) throw new Error('Invalid image connections');
      }
      return this.authority ? new Map(result) : result;
    }, signal);
  }

  observations(revision: number, imageIds: number[], signal?: AbortSignal): Promise<Map<number, Point2D[]>> {
    return this.serialized(revision, async () => {
      const result = await this.requestWithRecovery('observations', { imageIds }, signal);
      if (!(result instanceof Map)) throw new Error('Invalid observation response');
      if (this.pagedCount !== null) {
        let rows = 0;
        for (const [id, values] of result) {
          if (!Number.isSafeInteger(id) || id < 0 || !isObservationPage(values)) throw new Error('Invalid observation response');
          rows += values.length;
          if (rows > MAX_OBSERVATION_PAGE) throw new Error('Oversized observation response');
        }
      }
      return result;
    }, signal);
  }

  edit(revision: number, operation: 'transform' | 'deleteImages' | 'updateCameras', payload: ReconstructionOperationPayloads['transform'] | ReconstructionOperationPayloads['deleteImages'] | ReconstructionOperationPayloads['updateCameras']): Promise<ReconstructionSnapshot> {
    // Capture the submitted edit before the queue yields, not mutable UI
    // controls that could change before a crash/replay or the first dispatch.
    const edit = structuredClone(payload);
    return this.serialized(revision, async () => {
      const result = await this.requestWithRecovery(operation, edit);
      let snapshot: ReconstructionSnapshot;
      try { snapshot = this.install(result); }
      catch (error) { this.dispose(); throw error; }
      this.journal.push({ requestId: ++this.requestId, generation: this.generation, operation, payload: edit } as ReconstructionRequest);
      return snapshot;
    });
  }

  export(revision: number, payload: ReconstructionExportPayload, signal?: AbortSignal): Promise<ReconstructionExportFiles> {
    return this.serialized(revision, async () => {
      const result = await this.requestWithRecovery('export', payload, signal);
      if (!isReconstructionExportFiles(result)) throw new Error('Invalid export response');
      if (this.disposed || signal?.aborted) {
        await discardExportFiles(result);
        throw reconstructionAbortError();
      }
      return result;
    }, signal, discardCancelledExport);
  }

  floor(revision: number, payload: ReconstructionOperationPayloads['floor'], signal?: AbortSignal) {
    return this.serialized(revision, () => this.requestWithRecovery('floor', payload, signal), signal);
  }
  histogram(revision: number, type: 'trackLength' | 'error', signal?: AbortSignal) {
    return this.serialized(revision, () => this.requestWithRecovery('histogram', { type }, signal), signal);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.failWorker(reconstructionAbortError());
    const cleanup = this.authority?.dispose();
    if (cleanup) void cleanup.catch(error => appLogger.warn('[Reconstruction] Failed to release the scene:', error));
    this.authority = null;
    this.journal = [];
    this.files = null;
  }

  get isDisposed(): boolean { return this.disposed; }
}

export class ReconstructionSnapshot implements ReconstructionPointSource {
  readonly immutableBuffers = true;
  readonly data: ReconstructionSnapshotData;
  readonly service: ReconstructionService;
  constructor(data: ReconstructionSnapshotData, service: ReconstructionService) {
    this.data = data;
    this.service = service;
  }
  get revision(): number { return this.data.revision; }
  get reconstruction(): Reconstruction { return this.data.reconstruction; }
  get pointCount(): number { return this.data.point3DIds.length; }
  get paged(): boolean { return this.data.paged === true; }
  get precisePositions(): Float64Array | undefined { return this.data.precisePositions; }
  pointView(request: PointViewRequest, signal?: AbortSignal) { return this.service.pointView(this.revision, request, signal); }
  previewMembership(imageId: number, signal?: AbortSignal) {
    return this.service.previewMembership(this.revision, imageId, this.data.point3DIds, signal);
  }
  hasPoints(): boolean { return !this.service.isDisposed && this.pointCount > 0; }
  getPositions(): Float32Array { return this.data.positions; }
  getPositionsCopy(): Float32Array { return this.data.positions.slice(); }
  getColors(): Float32Array { return this.data.colors; }
  getColorsCopy(): Float32Array { return this.data.colors.slice(); }
  getErrors(): Float32Array { return this.data.errors; }
  getTrackLengths(): Uint32Array { return this.data.trackLengths; }
  getPoint3DIds(): BigUint64Array { return this.data.point3DIds; }
  getBoundingBox() { return this.data.boundingBox; }
  observations(imageIds: number[], signal?: AbortSignal) { return this.service.observations(this.revision, imageIds, signal); }
  observationPage(imageId: number, first: number, count: number, signal?: AbortSignal) {
    return this.service.observationPage(this.revision, imageId, first, count, signal);
  }
  imageConnections(imageId: number, signal?: AbortSignal) { return this.service.imageConnections(this.revision, imageId, signal); }
  transform(transform: Sim3dEuler) { return this.service.edit(this.revision, 'transform', { transform }); }
  deleteImages(imageIds: number[]) { return this.service.edit(this.revision, 'deleteImages', { imageIds }); }
  updateCameras(cameras: Map<number, Camera>) { return this.service.edit(this.revision, 'updateCameras', { cameras }); }
  export(payload: ReconstructionExportPayload, signal?: AbortSignal) { return this.service.export(this.revision, payload, signal); }
  floor(payload: ReconstructionOperationPayloads['floor'], signal?: AbortSignal) { return this.service.floor(this.revision, payload, signal); }
  histogram(type: 'trackLength' | 'error', signal?: AbortSignal) { return this.service.histogram(this.revision, type, signal); }
  dispose(): void { this.service.dispose(); }
}

export type ReconstructionSource = WasmReconstructionWrapper | ReconstructionSnapshot;
export function isReconstructionSnapshot(source: ReconstructionSource | null | undefined): source is ReconstructionSnapshot {
  return source instanceof ReconstructionSnapshot;
}
