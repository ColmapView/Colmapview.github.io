import { afterEach, describe, expect, it, vi } from 'vitest';
import { File as NodeFile } from 'node:buffer';
import { ReconstructionService, type ReconstructionServiceOptions } from './reconstructionService';
import { isReconstructionExportFiles, isReconstructionRequest, isReconstructionResponse, MAX_OBSERVATION_PAGE, reconstructionResultTransfers, type ReconstructionRequest, type ReconstructionSnapshotData } from './reconstructionProtocol';
import type { PointViewRequest, PointViewResult } from '../paging/pointView';
import { buildReconstruction } from '../test/builders/colmapBuilders';
import { createIdentityEuler } from '../utils/sim3dTransforms';
import { beginReconstructionLoad, cancelPendingReconstructionLoad, isReconstructionLoadPending } from '../wasm/reconstructionLoadLifecycle';
import { packPointMembership } from '../wasm/compactPointMembership';
import { appLogger } from '../utils/logger';
import { discardExportFiles } from '../archive/exportStorage';

const File = NodeFile as unknown as typeof globalThis.File;

function data(revision = 1): ReconstructionSnapshotData {
  const reconstruction = buildReconstruction();
  delete reconstruction.points3D;
  return {
    revision, reconstruction, positions: new Float32Array([1, 2, 3]), colors: new Float32Array([1, 1, 1]),
    errors: new Float32Array([0]), trackLengths: new Uint32Array([1]), point3DIds: new BigUint64Array([9007199254740997n]),
    boundingBox: { minX: 1, maxX: 1, minY: 2, maxY: 2, minZ: 3, maxZ: 3 }, warnings: [],
    diagnostics: { parser: 'wasm', parseMs: 1, statisticsMs: 1, snapshotMs: 1, renderBytes: 40, wasmHeapBytes: 65536, retainedImageBufferBytes: 64 },
  };
}
const cameraView: PointViewRequest = {
  clip: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], limit: 12,
  minTrackLength: 1, maxReprojectionError: Infinity, thinning: 0, selectedImageId: 7,
};

function pagedData(revision = 1, total = 2 ** 32 + 1) {
  const value = data(revision);
  value.paged = true;
  value.diagnostics.parser = 'paged';
  value.precisePositions = new Float64Array([1 + 1e-9, 2, 3]);
  value.reconstruction.globalStats.totalPoints = total;
  return value;
}

const files = {
  camerasFile: new File(['cameras'], 'cameras.bin'), imagesFile: new File(['images'], 'images.bin'), points3DFile: new File(['points'], 'points3D.bin'),
};

class FakeWorker {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  requests: ReconstructionRequest[] = [];
  revision = 1;
  autoLoad = true;
  terminate = vi.fn();
  postMessage = vi.fn((request: ReconstructionRequest) => {
    this.requests.push(request);
    queueMicrotask(() => {
      if (request.operation === 'init' || request.operation === 'dispose') this.result(request, null);
      if (request.operation === 'load' && this.autoLoad) this.result(request, data(this.revision));
      if (request.operation === 'transform') this.result(request, data(++this.revision));
    });
  });
  result(request: ReconstructionRequest, result: unknown): void {
    this.onmessage?.({ data: { requestId: request.requestId, generation: request.generation, operation: request.operation, type: 'result', result } } as MessageEvent);
  }
  fail(request: ReconstructionRequest): void {
    this.onmessage?.({ data: { requestId: request.requestId, generation: request.generation, operation: request.operation, type: 'error', error: { code: 'input', message: 'Malformed input' } } } as MessageEvent);
  }
  crash(): void { this.onerror?.({ message: 'Worker crashed', preventDefault: () => undefined } as ErrorEvent); }
}

const services: ReconstructionService[] = [];
function service(worker: FakeWorker, options: ReconstructionServiceOptions = {}): ReconstructionService {
  const result = new ReconstructionService(files, { workerFactory: () => worker as unknown as Worker, ...options });
  services.push(result);
  return result;
}
afterEach(() => {
  services.splice(0).forEach(value => value.dispose());
  cancelPendingReconstructionLoad();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('reconstruction worker lifecycle', () => {
  it('passes Files to its owner and keeps transfer-owned snapshot buffers stable', async () => {
    const worker = new FakeWorker();
    const snapshot = await service(worker).load();
    expect(worker.requests[1].payload).toBe(files);
    expect(snapshot.immutableBuffers).toBe(true);
    expect(snapshot.getPositions()).toBe(snapshot.getPositions());
    expect(snapshot.getPoint3DIds()?.[0]).toBe(9007199254740997n);
    const changed = await snapshot.transform({ ...createIdentityEuler(), scale: 2 });
    expect(changed.revision).toBe(2);
    expect(changed.getPositions()).not.toBe(snapshot.getPositions());
    expect(snapshot.getPositions()).toEqual(new Float32Array([1, 2, 3]));
    await expect(snapshot.export({ format: 'binary' })).rejects.toThrow('changed');
  });

  it('installs compact reverse membership in worker and current-thread modes without boxed Set expansion', async () => {
    // Only the current-thread pass may warn, to report its fallback.
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    for (const fallback of [false, true]) {
      const packedData = data();
      packedData.reconstruction.imageToPoint3DIds = new Map();
      packedData.pointMembership = packPointMembership(new Map([[7, new Set([9007199254740997n])], [42, new Set<bigint>()]]));
      const worker = new FakeWorker();
      worker.autoLoad = false;
      const current = service(worker, fallback ? {
        workerFactory: null,
        authorityFactory: async () => ({ execute: async () => packedData, dispose: vi.fn() }),
      } : {});
      const loading = current.load();
      if (!fallback) {
        await vi.waitFor(() => expect(worker.requests.at(-1)?.operation).toBe('load'));
        worker.result(worker.requests.at(-1)!, packedData);
      }
      const snapshot = await loading;
      const ids = snapshot.reconstruction.imageToPoint3DIds.get(7)!;
      expect(ids).not.toBeInstanceOf(Set);
      expect([...ids]).toEqual([9007199254740997n]);
      expect(ids.has(9007199254740997n)).toBe(true);
      expect(snapshot.reconstruction.imageToPoint3DIds.get(42)?.size).toBe(0);
      expect(packedData.reconstruction.imageToPoint3DIds.size).toBe(0);
    }
    expect(warn).toHaveBeenCalledExactlyOnceWith('[Reconstruction] Using current-thread fallback:', expect.anything());
  });

  it('terminates a busy parse immediately, settles cancellation, and ignores late messages', async () => {
    const worker = new FakeWorker(); worker.autoLoad = false;
    const controller = new AbortController();
    const onProgress = vi.fn();
    const result = service(worker, { signal: controller.signal, onProgress }).load().catch(error => error);
    await vi.waitFor(() => expect(worker.requests.some(request => request.operation === 'load')).toBe(true));
    const load = worker.requests.find(request => request.operation === 'load')!;
    controller.abort();
    expect((await result).name).toBe('AbortError');
    expect(worker.terminate).toHaveBeenCalledOnce();
    worker.result(load, data());
    worker.onmessage?.({ data: { ...load, type: 'progress', phase: 'statistics' } } as MessageEvent);
    expect(onProgress).not.toHaveBeenCalled();
  });

  it('cancels an observation consumer without terminating other observation work', async () => {
    const worker = new FakeWorker();
    const snapshot = await service(worker).load();
    const controller = new AbortController();
    const first = snapshot.observations([7], controller.signal).catch(error => error);
    const second = snapshot.observations([42]);
    await vi.waitFor(() => expect(worker.requests.some(request => request.operation === 'observations')).toBe(true));
    const oldRequest = worker.requests.at(-1)!;
    controller.abort();
    expect((await first).name).toBe('AbortError');
    await vi.waitFor(() => expect(worker.requests.at(-1)?.payload).toEqual({ imageIds: [42] }));
    const newRequest = worker.requests.at(-1)!;
    worker.result(oldRequest, new Map([[7, []]]));
    worker.result(newRequest, new Map([[42, []]]));
    expect(await second).toEqual(new Map([[42, []]]));
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it('rejects malformed input without retrying the parser or entering fallback', async () => {
    const worker = new FakeWorker(); worker.autoLoad = false;
    const authorityFactory = vi.fn();
    const result = service(worker, { authorityFactory }).load().catch(error => error);
    await vi.waitFor(() => expect(worker.requests.at(-1)?.operation).toBe('load'));
    worker.fail(worker.requests.at(-1)!);
    expect((await result).message).toBe('Malformed input');
    expect(authorityFactory).not.toHaveBeenCalled();
    expect(worker.requests.filter(request => request.operation === 'load')).toHaveLength(1);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('cancels an export consumer without losing the model or a later export', async () => {
    const worker = new FakeWorker();
    const snapshot = await service(worker).load();
    const controller = new AbortController();
    const first = snapshot.export({ format: 'binary' }, controller.signal).catch(error => error);
    const second = snapshot.export({ format: 'text' });
    await vi.waitFor(() => expect(worker.requests.at(-1)?.operation).toBe('export'));
    const oldRequest = worker.requests.at(-1)!;
    controller.abort();
    expect((await first).name).toBe('AbortError');
    await vi.waitFor(() => expect(worker.requests.at(-1)?.payload).toEqual({ format: 'text' }));
    const newRequest = worker.requests.at(-1)!;
    const textFiles = { 'points3D.txt': new Uint8Array([42]) };
    worker.result(oldRequest, { 'points3D.bin': new Uint8Array([7]) });
    worker.result(newRequest, textFiles);
    expect(await second).toEqual(textFiles);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(snapshot.getPositions()).toEqual(new Float32Array([1, 2, 3]));
  });

  it('uses one compatible fallback after a crash and replays confirmed edits before exporting', async () => {
    const worker = new FakeWorker();
    const operations: string[] = [];
    const authority = {
      execute: vi.fn(async (request: ReconstructionRequest) => {
        operations.push(request.operation);
        if (request.operation === 'load') return data();
        if (request.operation === 'transform') return data(2);
        if (request.operation === 'export') return { 'points.ply': new Uint8Array([1]) };
        return null;
      }), dispose: vi.fn(),
    };
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const owner = service(worker, { authorityFactory: async () => authority });
    const first = await owner.load();
    const transform = { ...createIdentityEuler(), scale: 2 };
    const editing = first.transform(transform);
    transform.scale = 5;
    const edited = await editing;
    worker.crash();
    expect(await edited.export({ format: 'ply' })).toEqual({ 'points.ply': new Uint8Array([1]) });
    expect(operations).toEqual(['load', 'transform', 'export']);
    expect(authority.execute.mock.calls[1][0].payload).toEqual({ transform: { ...createIdentityEuler(), scale: 2 } });
    expect(owner.mode).toBe('main-thread-fallback');
    expect(worker.terminate).toHaveBeenCalledOnce();
    owner.dispose();
    expect(authority.dispose).toHaveBeenCalledOnce();
  });

  it('times out initialization once and settles all worker requests before fallback', async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker(); worker.postMessage.mockImplementation(request => { worker.requests.push(request); });
    const authority = { execute: vi.fn(async () => data()), dispose: vi.fn() };
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const owner = service(worker, { initializationTimeoutMs: 20, authorityFactory: async () => authority });
    const loading = owner.load();
    await vi.advanceTimersByTimeAsync(21);
    expect((await loading).pointCount).toBe(1);
    expect(owner.mode).toBe('main-thread-fallback');
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('invalidates dataset load generations on replacement and clear', () => {
    const first = beginReconstructionLoad();
    const second = beginReconstructionLoad();
    expect(first.signal.aborted).toBe(true);
    expect(() => first.assertCurrent()).toThrow();
    first.finish();
    second.assertCurrent();
    cancelPendingReconstructionLoad();
    expect(second.signal.aborted).toBe(true);
    expect(() => second.assertCurrent()).toThrow();
  });

  it('reports a dataset load as pending until the current one finishes or is cancelled', () => {
    expect(isReconstructionLoadPending()).toBe(false);
    const first = beginReconstructionLoad();
    const second = beginReconstructionLoad();
    first.finish();
    expect(isReconstructionLoadPending()).toBe(true);
    second.finish();
    expect(isReconstructionLoadPending()).toBe(false);
    beginReconstructionLoad();
    cancelPendingReconstructionLoad();
    expect(isReconstructionLoadPending()).toBe(false);
  });

  it('cancels a paged read at its worker, ignores late pages, and preserves exact coordinates on the next view', async () => {
    const worker = new FakeWorker();
    worker.autoLoad = false;
    const loading = service(worker).load();
    await vi.waitFor(() => expect(worker.requests.at(-1)?.operation).toBe('load'));
    worker.result(worker.requests.at(-1)!, pagedData());
    const snapshot = await loading;
    expect(snapshot.paged).toBe(true);
    expect(snapshot.pointCount).toBe(1);
    expect(snapshot.reconstruction.globalStats.totalPoints).toBe(2 ** 32 + 1);

    const controller = new AbortController();
    const waiting = snapshot.pointView(cameraView, controller.signal).catch(error => error);
    await vi.waitFor(() => expect(worker.requests.at(-1)?.operation).toBe('pointView'));
    const first = worker.requests.at(-1)!;
    controller.abort();
    expect((await waiting).name).toBe('AbortError');
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'cancel', generation: first.generation, requestId: first.requestId });
    const reading = snapshot.pointView(cameraView);
    await vi.waitFor(() => expect(worker.requests.at(-1)?.operation).toBe('pointView'));
    const page: PointViewResult = {
      positions: new Float32Array([1, 0, 0]), precisePositions: new Float64Array([1 - 1e-10, 0, 0]),
      colors: new Float32Array([1, 0, 0]), errors: new Float32Array([0]), trackLengths: new Uint32Array([1]),
      point3DIds: new BigUint64Array([2n ** 63n + 7n]), selectedIds: new BigUint64Array([2n ** 63n + 7n]),
    };
    worker.result(first, { ...page, precisePositions: new Float64Array(3) });
    const copy = structuredClone(page, { transfer: reconstructionResultTransfers(page) });
    expect(page.precisePositions.byteLength).toBe(0);
    worker.result(worker.requests.at(-1)!, copy);
    const selected = await reading;
    expect(selected.precisePositions[0]).toBe(1 - 1e-10);
    expect(selected.selectedIds[0]).toBe(2n ** 63n + 7n);
    expect(snapshot.precisePositions?.[0]).toBe(1 + 1e-9);
  });

  it('accepts transferred preview selections only for IDs in the active preview', async () => {
    const worker = new FakeWorker(), scene = pagedData();
    const selected = scene.point3DIds.slice();
    const copy = structuredClone(selected, { transfer: reconstructionResultTransfers(selected) });
    expect(selected.byteLength).toBe(0);
    const responses = [scene, copy, new BigUint64Array([17n]), new Uint32Array([1])];
    worker.postMessage.mockImplementation(request => worker.result(request, request.operation === 'init' ? null : responses.shift()));
    const snapshot = await service(worker).load();
    expect([...(await snapshot.previewMembership(7))]).toEqual([...scene.point3DIds]);
    await expect(snapshot.previewMembership(7)).rejects.toThrow('Invalid preview membership');
    await expect(snapshot.previewMembership(7)).rejects.toThrow('Invalid preview membership');
  });

  it('rejects inconsistent page columns, short observation pages and edits changing the authoritative total', async () => {
    const worker = new FakeWorker();
    const responses = [pagedData(), { ...pagedData(), precisePositions: new Float64Array(0), selectedIds: new BigUint64Array(0) },
      [], pagedData(2, 4)];
    worker.postMessage.mockImplementation(request => worker.result(request, request.operation === 'init' ? null : responses.shift()));
    const snapshot = await service(worker).load();
    await expect(snapshot.pointView(cameraView)).rejects.toThrow('Invalid point view');
    await expect(snapshot.observationPage(7, 100, 1)).rejects.toThrow('Invalid observation');
    await expect(snapshot.deleteImages([7])).rejects.toThrow('total point count');
    await expect(snapshot.pointView(cameraView)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects queued views of the old revision and waits for paged cleanup before terminating', async () => {
    const worker = new FakeWorker();
    worker.postMessage.mockImplementation(request => {
      if (request.operation === 'dispose') worker.requests.push(request);
      else worker.result(request, request.operation === 'init' ? null : pagedData(request.operation === 'load' ? 1 : 2));
    });
    const first = await service(worker).load();
    const editing = first.deleteImages([7]);
    const stale = first.pointView(cameraView);
    const edited = await editing;
    await expect(stale).rejects.toThrow('changed');
    expect(edited.revision).toBe(2);
    edited.dispose();
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.result(worker.requests[0], null);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('keeps Blob-backed exports out of the transfer list', async () => {
    const worker = new FakeWorker();
    const snapshot = await service(worker).load();
    const exported = { 'images.bin': new Blob(['original poses']), 'cameras.bin': new Uint8Array([4, 5]) };
    worker.postMessage.mockImplementation(request => worker.result(request, exported));
    expect(reconstructionResultTransfers(exported)).toEqual([exported['cameras.bin'].buffer]);
    expect((await snapshot.export({ format: 'binary' }))['images.bin']).toBe(exported['images.bin']);
  });

  it('transfers encoded bytes across realms but rejects signed and disguised columns', () => {
    const encoded = { 'images.txt': new TextEncoder().encode('two cameras') };
    expect(isReconstructionExportFiles(encoded)).toBe(true);
    const transferred = structuredClone(encoded, { transfer: reconstructionResultTransfers(encoded) });
    expect(encoded['images.txt'].byteLength).toBe(0);
    expect(new TextDecoder().decode(transferred['images.txt'])).toBe('two cameras');
    const signed = new Int8Array([42]);
    Object.defineProperty(signed, Symbol.toStringTag, { value: 'Uint8Array' });
    expect(isReconstructionExportFiles({ 'images.bin': signed })).toBe(false);
    expect(isReconstructionExportFiles({ 'images.bin': new Uint8ClampedArray([42]) })).toBe(false);
  });

  it('accepts ownership only for distinct staged Blob paths in an export result', () => {
    const response = {
      requestId: 2, generation: 1, operation: 'export', type: 'result',
      result: { 'images.bin': new Blob(['poses']), 'points3D.bin': new Blob(['points']), 'cameras.bin': new Uint8Array([1]) },
      temporaryExports: { 'images.bin': 'export-abc' },
    };
    expect(isReconstructionResponse({ ...response, originalExports: ['points3D.bin'] })).toBe(true);
    expect(isReconstructionResponse({ ...response, originalExports: ['images.bin'] })).toBe(false);
    expect(isReconstructionResponse({ ...response, operation: 'load' })).toBe(false);
    expect(isReconstructionResponse({ ...response, type: 'progress', phase: 'exporting' })).toBe(false);
    for (const temporaryExports of [
      { 'images.bin': 'export-abc', 'points3D.bin': 'export-abc' },
      { 'images.bin': 'archive-abc' }, { 'missing.bin': 'export-abc' }, { 'cameras.bin': 'export-abc' },
    ]) expect(isReconstructionResponse({ ...response, temporaryExports })).toBe(false);
  });

  it('adopts only explicitly staged outputs and removes late exports after their caller cancels', async () => {
    const removed: string[] = [];
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => ({
      getDirectoryHandle: async () => ({ removeEntry: async (name: string) => { removed.push(name); } }),
    }) } });
    const worker = new FakeWorker(), snapshot = await service(worker).load();
    const deliver = (request: ReconstructionRequest, name: string) => {
      worker.onmessage?.({ data: {
        ...request, type: 'result',
        result: { 'images.bin': new globalThis.File(['original'], 'export-ffff'), 'points3D.bin': new Blob(['staged']) },
        originalExports: ['images.bin'], temporaryExports: { 'points3D.bin': name },
      } } as MessageEvent);
    };
    const first = snapshot.export({ format: 'binary' });
    await vi.waitFor(() => expect(worker.requests.at(-1)?.operation).toBe('export'));
    deliver(worker.requests.at(-1)!, 'export-aaaa');
    const files = await first;
    expect(removed).toEqual([]);
    await discardExportFiles(files);
    expect(removed).toEqual(['export-aaaa']);

    const controller = new AbortController();
    const aborted = snapshot.export({ format: 'binary' }, controller.signal);
    await vi.waitFor(() => expect(worker.requests.filter(request => request.operation === 'export')).toHaveLength(2));
    const late = worker.requests.at(-1)!;
    controller.abort();
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
    deliver(late, 'export-bbbb');
    await vi.waitFor(() => expect(removed).toEqual(['export-aaaa', 'export-bbbb']));
  });

  it('bounds paged requests while accepting the ordinary unfiltered error limit', () => {
    const envelope = { requestId: 7, generation: 2 };
    const view = { ...envelope, operation: 'pointView', payload: cameraView };
    expect(isReconstructionRequest(view)).toBe(true);
    for (const invalid of [
      { clip: [1, 2] }, { clip: new Array(16) }, { clip: Array(16).fill(Infinity) }, { limit: 0 },
      { limit: 1.5 }, { selectedImageId: -1 }, { thinning: -1 }, { maxReprojectionError: NaN }, { maxReprojectionError: -Infinity },
    ]) expect(isReconstructionRequest({ ...view, payload: { ...cameraView, ...invalid } })).toBe(false);
    const page = { ...envelope, operation: 'observationPage' };
    expect(isReconstructionRequest({ ...page, payload: { imageId: 7, first: 0, count: MAX_OBSERVATION_PAGE + 1 } })).toBe(false);
    expect(isReconstructionRequest({ ...page, payload: { imageId: 7, first: 2 ** 31, count: MAX_OBSERVATION_PAGE } })).toBe(true);
    expect(isReconstructionRequest({ ...envelope, operation: 'export', payload: { format: 'binary', imageNames: new Map([[7, 'bad\0name']]) } })).toBe(false);
  });

  it('validates protocol envelopes and payloads', () => {
    expect(isReconstructionRequest({ requestId: 1, generation: 1, operation: 'load', payload: files })).toBe(true);
    expect(isReconstructionRequest({ requestId: 1, generation: 1, operation: 'observations', payload: { imageIds: [-1] } })).toBe(false);
    expect(isReconstructionRequest({ requestId: 1, generation: 1, operation: 'transform', payload: { transform: { ...createIdentityEuler(), scale: NaN } } })).toBe(false);
    expect(isReconstructionResponse({ requestId: 1, generation: 1, operation: 'load', type: 'error', error: { code: 'input', message: 'Bad input' } })).toBe(true);
    expect(isReconstructionResponse({ requestId: 1, generation: 1, operation: 'load', type: 'progress', phase: 'unknown' })).toBe(false);
  });
});
