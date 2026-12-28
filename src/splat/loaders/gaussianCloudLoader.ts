import {
  loadPLYFromBuffer as defaultLoadPLYFromBuffer,
  loadSPZFromBuffer as defaultLoadSPZFromBuffer,
} from 'gs-toolbox';
import { CacheDisposalPriority, CacheManager } from '../../cache/CacheManager';
import { getSplatFileExtension } from '../../utils/splatFilePolicy';
import { PAGED_SPLAT_BYTES } from './pagedSplatLimits';
import {
  validateGaussianCloud,
  type GaussianCloud,
  type GaussianCloudFormat,
  type LoadedGaussianCloud,
} from '../core/gaussianCloud';
import {
  cachePackedWebGpuGaussianCloud,
  type PackedWebGpuGaussianCloud,
} from '../core/gaussianCloudPacking';
import type {
  GaussianCloudWorkerDecodeRequest,
  GaussianCloudWorkerResponse,
} from './gaussianCloudLoaderWorkerProtocol';
import {
  getWebGpuSplatTelemetryElapsedMs,
  nowWebGpuSplatTelemetryMs,
  recordWebGpuSplatTelemetryEvent,
} from '../core/webGpuSplatTelemetry';

export type GaussianCloudLoadProgress =
  | {
      phase: 'reading';
      loadedBytes: number;
      totalBytes: number;
    }
  | {
      phase: 'decoding' | 'packing';
    }
  | {
      phase: 'decoded';
      byteLength: number;
      count: number;
      shDegree: number;
    };

export interface GaussianCloudLoaderDeps {
  /** A cancellable view owns its decode and never populates the shared metric cache. */
  signal?: AbortSignal;
  loadPLYFromBuffer?: (buffer: ArrayBuffer) => GaussianCloud;
  loadSPZFromBuffer?: (buffer: ArrayBuffer) => GaussianCloud;
  createWorker?: (() => Worker | null) | null;
  onProgress?: (progress: GaussianCloudLoadProgress) => void;
}

let gaussianCloudLoadCache = new WeakMap<File, Promise<LoadedGaussianCloud>>();
// The picker retains local Files. Keep only the last large selection's decoded
// arrays, but share in-flight reads even across a quick A -> B -> A switch.
let residentCloud = new WeakMap<File, Promise<LoadedGaussianCloud>>();
let nextWorkerRequestId = 1;

export function getGaussianCloudFormatForFile(file: File): GaussianCloudFormat {
  const extension = getSplatFileExtension(file.name);
  switch (extension) {
    case '.spz':
      return 'spz';
    case '.ply':
      return 'ply';
    default:
      throw new Error(`Unsupported Gaussian splat format: ${file.name}`);
  }
}

export function isGaussianCloudFile(file: File): boolean {
  try {
    getGaussianCloudFormatForFile(file);
    return true;
  } catch {
    return false;
  }
}

export async function loadGaussianCloudFromFile(
  file: File,
  deps: GaussianCloudLoaderDeps = {}
): Promise<LoadedGaussianCloud> {
  if (shouldUseGaussianCloudLoadCache(deps)) {
    const large = file.size >= PAGED_SPLAT_BYTES;
    const cached = gaussianCloudLoadCache.get(file) ?? (large ? residentCloud.get(file) : undefined);
    const loaded: Promise<LoadedGaussianCloud> = cached ?? loadGaussianCloudFromFileUncached(file, deps)
      .then(result => {
        if (large && gaussianCloudLoadCache.get(file) === loaded) gaussianCloudLoadCache.delete(file);
        return result;
      }, (error: unknown) => {
        if (gaussianCloudLoadCache.get(file) === loaded) gaussianCloudLoadCache.delete(file);
        if (residentCloud.get(file) === loaded) residentCloud.delete(file);
        throw error;
      });
    if (large && !residentCloud.has(file)) residentCloud = new WeakMap([[file, loaded]]);
    if (cached) {
      return cached.then((loaded) => {
        deps.onProgress?.({
          phase: 'decoded',
          byteLength: loaded.byteLength,
          count: loaded.cloud.count,
          shDegree: loaded.cloud.shDegree,
        });
        return loaded;
      });
    }

    gaussianCloudLoadCache.set(file, loaded);
    return loaded;
  }

  return loadGaussianCloudFromFileUncached(file, deps);
}

export function clearGaussianCloudLoadCache(): void {
  gaussianCloudLoadCache = new WeakMap<File, Promise<LoadedGaussianCloud>>();
  residentCloud = new WeakMap<File, Promise<LoadedGaussianCloud>>();
}

CacheManager.register({
  name: 'gaussianCloudLoader',
  label: 'Gaussian Cloud Cache',
  priority: CacheDisposalPriority.FILE_CACHE,
  clear: clearGaussianCloudLoadCache,
});

export function clearGaussianCloudLoadCacheForTests(): void {
  clearGaussianCloudLoadCache();
}

async function loadGaussianCloudFromFileUncached(
  file: File,
  deps: GaussianCloudLoaderDeps
): Promise<LoadedGaussianCloud> {
  deps.signal?.throwIfAborted();
  const telemetryStart = nowWebGpuSplatTelemetryMs();
  const format = getGaussianCloudFormatForFile(file);
  deps.onProgress?.({
    phase: 'reading',
    loadedBytes: 0,
    totalBytes: file.size,
  });
  let byteLength = file.size;
  let loaded: { cloud: GaussianCloud; packed: PackedWebGpuGaussianCloud | null };
  const worker = createGaussianCloudWorkerIfAvailable(deps);
  if (worker) {
    // Pass the File/Blob directly to the worker to avoid a main-thread FileReader stall.
    loaded = await decodeGaussianCloudFileInWorker(worker, format, file, deps);
    deps.signal?.throwIfAborted();
  } else {
    const buffer = await readFileAsArrayBuffer(file, (loadedBytes, totalBytes) => {
      deps.onProgress?.({
        phase: 'reading',
        loadedBytes,
        totalBytes,
      });
    }, deps.signal);
    deps.signal?.throwIfAborted();
    byteLength = buffer.byteLength;
    deps.onProgress?.({
      phase: 'reading',
      loadedBytes: byteLength,
      totalBytes: byteLength,
    });
    deps.onProgress?.({ phase: 'decoding' });
    deps.signal?.throwIfAborted();
    loaded = {
      cloud: await decodeGaussianCloudInProcess(format, buffer, deps),
      packed: null,
    };
  }
  deps.signal?.throwIfAborted();
  const cloud = loaded.cloud;

  validateGaussianCloud(cloud);
  if (loaded.packed) {
    cachePackedWebGpuGaussianCloud(cloud, loaded.packed);
  }
  recordWebGpuSplatTelemetryEvent({
    name: 'gaussian-decode',
    durationMs: getWebGpuSplatTelemetryElapsedMs(telemetryStart),
    bytes: byteLength,
    details: {
      fileName: file.name,
      format,
      count: cloud.count,
      shDegree: cloud.shDegree,
    },
  });
  deps.onProgress?.({
    phase: 'decoded',
    byteLength,
    count: cloud.count,
    shDegree: cloud.shDegree,
  });
  return {
    file,
    format,
    byteLength,
    cloud,
  };
}

function shouldUseGaussianCloudLoadCache(deps: GaussianCloudLoaderDeps): boolean {
  return deps.signal === undefined
    && deps.loadPLYFromBuffer === undefined
    && deps.loadSPZFromBuffer === undefined
    && deps.createWorker === undefined;
}

function createGaussianCloudWorkerIfAvailable(
  deps: GaussianCloudLoaderDeps
): Worker | null {
  if (deps.loadPLYFromBuffer || deps.loadSPZFromBuffer) {
    return null;
  }

  const workerFactory = deps.createWorker === undefined
    ? createDefaultGaussianCloudLoaderWorker
    : deps.createWorker;
  return workerFactory?.() ?? null;
}

async function decodeGaussianCloudInProcess(
  format: GaussianCloudFormat,
  buffer: ArrayBuffer,
  deps: GaussianCloudLoaderDeps
): Promise<GaussianCloud> {
  switch (format) {
    case 'spz':
      return (deps.loadSPZFromBuffer ?? defaultLoadSPZFromBuffer)(buffer);
    case 'ply':
      return (deps.loadPLYFromBuffer ?? defaultLoadPLYFromBuffer)(buffer);
  }
}

function createDefaultGaussianCloudLoaderWorker(): Worker | null {
  if (typeof Worker !== 'function') {
    return null;
  }

  try {
    return new Worker(new URL('./gaussianCloudLoader.worker.ts', import.meta.url), {
      type: 'module',
      name: 'gaussian-cloud-loader',
    });
  } catch {
    return null;
  }
}

type GaussianCloudWorkerFileDecodeRequest = Omit<GaussianCloudWorkerDecodeRequest, 'buffer'> & {
  file: Blob;
};

function decodeGaussianCloudFileInWorker(
  worker: Worker,
  format: GaussianCloudFormat,
  file: Blob,
  { onProgress, signal }: GaussianCloudLoaderDeps
): Promise<{ cloud: GaussianCloud; packed: PackedWebGpuGaussianCloud }> {
  const id = nextWorkerRequestId++;
  return new Promise((resolve, reject) => {
    let settled = false;
    const abort = () => settle(() => reject(signal?.reason));
    const cleanup = () => {
      signal?.removeEventListener('abort', abort);
      worker.onmessage = worker.onmessageerror = worker.onerror = null;
      worker.terminate();
    };
    const settle = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };

    worker.onmessage = (event: MessageEvent<GaussianCloudWorkerResponse>) => {
      const response = event.data;
      if (response.id !== id) {
        return;
      }

      if (response.type === 'loaded') {
        settle(() => resolve({
          cloud: response.cloud,
          packed: response.packed,
        }));
        return;
      }

      if (response.type === 'progress') {
        onProgress?.({ phase: response.phase });
        return;
      }

      settle(() => {
        const error = new Error(response.message);
        if (response.stack) {
          error.stack = response.stack;
        }
        reject(error);
      });
    };
    worker.onerror = (event) => {
      settle(() => reject(new Error(event.message || 'Gaussian cloud worker failed')));
    };

    worker.onmessageerror = () => settle(() => reject(new Error('Unable to receive the decoded Gaussian cloud')));
    signal?.addEventListener('abort', abort, { once: true });
    const request: GaussianCloudWorkerFileDecodeRequest = {
      type: 'decode',
      id,
      format,
      file,
    };
    try {
      worker.postMessage(request);
    } catch (error) {
      settle(() => reject(error));
    }
  });
}

function readFileAsArrayBuffer(
  file: File,
  onProgress: (loadedBytes: number, totalBytes: number) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  signal?.throwIfAborted();

  if (typeof FileReader !== 'function') {
    return file.arrayBuffer();
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    if (signal) {
      const abort = () => reader.abort();
      signal.addEventListener('abort', abort, { once: true });
      reader.onabort = () => reject(signal.reason);
      reader.onloadend = () => signal.removeEventListener('abort', abort);
    }
    reader.onerror = () => reject(reader.error ?? new Error(`Failed to read ${file.name}`));
    reader.onprogress = (event) => {
      onProgress(
        event.loaded,
        event.lengthComputable ? event.total : file.size
      );
    };
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
        return;
      }
      reject(new Error(`Failed to read ${file.name} as an ArrayBuffer`));
    };
    reader.readAsArrayBuffer(file);
  });
}
