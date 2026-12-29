import { CacheDisposalPriority, CacheManager } from '../../cache/CacheManager';
import type { DatasetManager } from '../../dataset';
import { MAX_CAMERA_MEDIA_BYTES } from '../../dataset/importers/sourceAccess';
import { hasMobileSceneBudget } from '../../paging/policy';
import { previewOrdinal } from '../../paging/previewOrdinal';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import type { VfsPath, WritableVfsOverlay } from '../../vfs/types';
import { trainingPhotoBytes } from './photoBudget';
import { DEFAULT_TRAINING_SETTINGS } from './settings';
import { computeTrainingTargetSize } from './trainingCamera';
import type { PrewarmPhotoRequest, PrewarmPhotoResponse, WorkerPhotoResponse } from './types';

export interface PrewarmPhotoEntry {
  readonly registeredName: string;
  readonly effectivePath?: string;
  readonly width?: number;
  readonly height?: number;
}

export interface StartTrainingPhotoPrewarmInput {
  readonly sceneKey: unknown;
  readonly photos: readonly PrewarmPhotoEntry[];
  readonly dataset: Pick<DatasetManager, 'getOriginalImage' | 'getSourceType'>;
  readonly overlay?: WritableVfsOverlay | null;
  readonly maxImageSize?: number;
  readonly signal?: AbortSignal;
  readonly preserveExisting?: boolean;
}

interface CachedPrewarmPhoto {
  readonly width: number;
  readonly height: number;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly rgba: Uint8Array<ArrayBuffer>;
}

export const MAX_TRAINING_VIEWS = 512;
// Stay below the fixed-point gradient carry limit even on square 2048x2048 inputs.
export const MAX_RASTER_PIXELS = 4_180_000;
const MAX_CONCURRENCY = 4;

let generation = 0;
let activeSceneKey: unknown = null;
let activeController: AbortController | null = null;
let activeWorkers: (Worker | undefined)[] = [];
let cachedBytes = 0;
let workerReservedBytes = 0;
let externalReservedBytes = 0;
const entries = new Map<string, CachedPrewarmPhoto>();

function terminateActiveWorkers(): void {
  for (const worker of activeWorkers) worker?.terminate();
  activeWorkers = [];
}

function selectPrewarmPhotos(photos: readonly PrewarmPhotoEntry[]): PrewarmPhotoEntry[] {
  if (photos.length <= MAX_TRAINING_VIEWS) return photos.slice();
  const selected = new Array<PrewarmPhotoEntry>(MAX_TRAINING_VIEWS);
  for (let row = 0; row < MAX_TRAINING_VIEWS; row++) {
    selected[row] = photos[previewOrdinal(row, photos.length, MAX_TRAINING_VIEWS)];
  }
  return selected;
}

function resolveConcurrency(photoCount: number): number {
  if (hasMobileSceneBudget()) return 1;
  const rawThreads = globalThis.navigator?.hardwareConcurrency;
  const hw = Number.isFinite(rawThreads) && rawThreads > 0 ? Math.floor(rawThreads) : MAX_CONCURRENCY;
  return Math.max(1, Math.min(MAX_CONCURRENCY, hw, photoCount));
}

export function sendTrainingPhotoRequest<TRequest, TResponse, TResult>(
  worker: Worker,
  request: TRequest,
  signal: AbortSignal,
  handlers: {
    onMessage: (data: TResponse, resolve: (value: TResult) => void, reject: (error: Error) => void) => void;
    onMessageError: (resolve: (value: TResult) => void, reject: (error: Error) => void) => void;
    onError: (event: ErrorEvent, reject: (error: Error) => void) => void;
  },
  transfer?: Transferable[],
): Promise<TResult> {
  const { promise, resolve, reject } = Promise.withResolvers<TResult>();
  worker.onmessage = ({ data }: MessageEvent<TResponse>) => handlers.onMessage(data, resolve, reject);
  worker.onmessageerror = () => handlers.onMessageError(resolve, reject);
  worker.onerror = (event) => handlers.onError(event, reject);
  if (transfer?.length) worker.postMessage(request, transfer);
  else worker.postMessage(request);
  return awaitWithAbort(promise, signal);
}

function decodePrewarmPhoto(
  worker: Worker,
  request: PrewarmPhotoRequest,
  signal: AbortSignal,
): Promise<PrewarmPhotoResponse | 'fallback' | null> {
  return sendTrainingPhotoRequest<PrewarmPhotoRequest, WorkerPhotoResponse, PrewarmPhotoResponse | 'fallback' | null>(
    worker,
    request,
    signal,
    {
      onMessage: (data, resolve) => {
        if ('error' in data) resolve(data.fallbackMainThread ? 'fallback' : null);
        else if ('mode' in data && data.mode === 'prewarm') resolve(data);
        else resolve(null);
      },
      onMessageError: (resolve) => resolve(null),
      onError: (_event, reject) => reject(new Error('Prewarm photo decoder worker error.')),
    },
  );
}

async function readPrewarmFile(
  entry: PrewarmPhotoEntry,
  dataset: Pick<DatasetManager, 'getOriginalImage' | 'getSourceType'>,
  overlay: WritableVfsOverlay | null | undefined,
  signal: AbortSignal,
): Promise<File | null> {
  if (overlay && entry.effectivePath) {
    try {
      const file = await awaitWithAbort(
        overlay.readFile(entry.effectivePath as VfsPath, { signal, maxBytes: MAX_CAMERA_MEDIA_BYTES }),
        signal,
      );
      if (file) return file;
    } catch {
      if (signal.aborted) throw signal.reason;
    }
  }
  try {
    return await awaitWithAbort(
      dataset.getOriginalImage(entry.registeredName, { priority: 'prefetch', signal, maxBytes: MAX_CAMERA_MEDIA_BYTES }),
      signal,
    );
  } catch {
    if (signal.aborted) throw signal.reason;
    return null;
  }
}

export function stopTrainingPhotoPrewarmWorkers(): void {
  generation++;
  activeController?.abort();
  activeController = null;
  workerReservedBytes = 0;
  terminateActiveWorkers();
}

export function clearTrainingPhotoPrewarm(): void {
  stopTrainingPhotoPrewarmWorkers();
  entries.clear();
  cachedBytes = 0;
  workerReservedBytes = 0;
  externalReservedBytes = 0;
  activeSceneKey = null;
}

export function hasPrewarmedPhoto(sceneKey: unknown, name: string): boolean {
  return sceneKey === activeSceneKey && entries.has(name);
}

function matchesSourceDims(
  entry: CachedPrewarmPhoto,
  sourceWidth?: number,
  sourceHeight?: number,
): boolean {
  if (sourceWidth !== undefined && sourceHeight !== undefined) {
    // Allow aspect-ratio match for downscaled datasets (images_2 / images_4) with 1px rounding tolerance.
    const diff = Math.abs(entry.sourceWidth * sourceHeight - entry.sourceHeight * sourceWidth);
    return diff <= Math.max(sourceWidth, sourceHeight);
  }
  if (sourceWidth !== undefined && entry.sourceWidth !== sourceWidth) return false;
  if (sourceHeight !== undefined && entry.sourceHeight !== sourceHeight) return false;
  return true;
}

export function takePrewarmedPhoto(
  sceneKey: unknown,
  name: string,
  width: number,
  height: number,
  sourceWidth?: number,
  sourceHeight?: number,
): Uint8Array<ArrayBuffer> | null {
  if (sceneKey !== activeSceneKey) return null;
  const entry = entries.get(name);
  if (!entry) return null;
  entries.delete(name);
  cachedBytes -= entry.rgba.byteLength;
  if (entry.width !== width || entry.height !== height) return null;
  if (!matchesSourceDims(entry, sourceWidth, sourceHeight)) return null;
  return entry.rgba;
}

/**
 * Consume a prewarmed photo if it matches the target dimensions (or fits within the
 * pyramid/budget tolerance when N_registered < N_all) and source aspect ratio.
 */
export function takePrewarmedPhotoEntry(
  sceneKey: unknown,
  name: string,
  targetWidth: number,
  targetHeight: number,
  maxPixels: number,
  maxImageSize: number,
  sourceWidth?: number,
  sourceHeight?: number,
): { width: number; height: number; rgba: Uint8Array<ArrayBuffer> } | null {
  if (sceneKey !== activeSceneKey) return null;
  const entry = entries.get(name);
  if (!entry) return null;
  if (!matchesSourceDims(entry, sourceWidth, sourceHeight)) {
    entries.delete(name);
    cachedBytes -= entry.rgba.byteLength;
    return null;
  }
  const exact = entry.width === targetWidth && entry.height === targetHeight;
  const compatible = !exact
    && entry.width >= 2
    && entry.height >= 2
    && entry.width * entry.height <= maxPixels
    && Math.max(entry.width, entry.height) <= maxImageSize
    && entry.width >= 0.8 * targetWidth
    && entry.height >= 0.8 * targetHeight;
  if (!exact && !compatible) {
    entries.delete(name);
    cachedBytes -= entry.rgba.byteLength;
    return null;
  }
  entries.delete(name);
  cachedBytes -= entry.rgba.byteLength;
  return { width: entry.width, height: entry.height, rgba: entry.rgba };
}

export function initTrainingPhotoPrewarmSession(sceneKey: unknown): void {
  clearTrainingPhotoPrewarm();
  activeSceneKey = sceneKey;
}

/**
 * Rebind cached prewarmed photos when SfM/Keystone commits a new immutable
 * `MediaLayer` object reference representing the same photo set.
 */
export function rebindTrainingPhotoPrewarmSceneKey(prevSceneKey: unknown, nextSceneKey: unknown): void {
  if (prevSceneKey != null && nextSceneKey != null && activeSceneKey === prevSceneKey) {
    activeSceneKey = nextSceneKey;
  }
}

export function getTrainingPhotoPrewarmRemainingBytes(sceneKey: unknown): number {
  if (sceneKey !== activeSceneKey) return 0;
  return Math.max(0, trainingPhotoBytes() - cachedBytes - workerReservedBytes - externalReservedBytes);
}

/** Atomically reserve prewarm budget before dispatching an async decode. */
export function reserveTrainingPhotoPrewarmBytes(sceneKey: unknown, bytes: number): boolean {
  if (sceneKey !== activeSceneKey || bytes <= 0) return false;
  const budgetBytes = trainingPhotoBytes();
  if (cachedBytes + workerReservedBytes + externalReservedBytes + bytes > budgetBytes) {
    return false;
  }
  externalReservedBytes += bytes;
  return true;
}

/** Release a budget reservation created by `reserveTrainingPhotoPrewarmBytes`. */
export function releaseTrainingPhotoPrewarmBytes(sceneKey: unknown, bytes: number): void {
  if (sceneKey !== activeSceneKey || bytes <= 0) return;
  externalReservedBytes = Math.max(0, externalReservedBytes - bytes);
}

export function putPrewarmedPhoto(
  sceneKey: unknown,
  name: string,
  entry: CachedPrewarmPhoto,
): boolean {
  if (sceneKey !== activeSceneKey || entries.has(name)) return false;
  const budgetBytes = trainingPhotoBytes();
  if (cachedBytes + entry.rgba.byteLength > budgetBytes) return false;
  entries.set(name, entry);
  cachedBytes += entry.rgba.byteLength;
  return true;
}

export function startTrainingPhotoPrewarm(input: StartTrainingPhotoPrewarmInput): void {
  const {
    sceneKey,
    photos,
    dataset,
    overlay,
    maxImageSize = DEFAULT_TRAINING_SETTINGS.maxImageSize,
    signal: externalSignal,
    preserveExisting = false,
  } = input;
  if (preserveExisting && activeSceneKey === sceneKey) {
    stopTrainingPhotoPrewarmWorkers();
  } else {
    clearTrainingPhotoPrewarm();
  }
  if (!photos.length || externalSignal?.aborted || typeof Worker === 'undefined') return;

  const selected = selectPrewarmPhotos(photos);
  const budgetBytes = trainingPhotoBytes();
  const maxPixels = Math.min(MAX_RASTER_PIXELS, Math.floor(budgetBytes / (4 * selected.length)));
  if (maxPixels < 4) return;

  const runId = generation;
  const controller = new AbortController();
  const { signal } = controller;
  activeSceneKey = sceneKey;
  activeController = controller;

  const onExternalAbort = () => {
    if (runId === generation) clearTrainingPhotoPrewarm();
  };
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const workers: (Worker | undefined)[] = [];
  activeWorkers = workers;
  const concurrency = resolveConcurrency(selected.length);
  let next = 0;

  async function runSlot(slot: number): Promise<void> {
    while (runId === generation && !signal.aborted && next < selected.length) {
      if (cachedBytes >= budgetBytes) return;
      const entry = selected[next++];
      if (entries.has(entry.registeredName)) continue;
      let reserved = 0;
      if (entry.width && entry.height && entry.width > 0 && entry.height > 0) {
        try {
          const estimate = computeTrainingTargetSize(
            { width: entry.width, height: entry.height },
            maxPixels,
            maxImageSize,
          );
          const estBytes = estimate.width * estimate.height * 4;
          if (cachedBytes + workerReservedBytes + externalReservedBytes + estBytes > budgetBytes) continue;
          workerReservedBytes += estBytes;
          reserved = estBytes;
        } catch {
          continue;
        }
      }
      try {
        const file = await readPrewarmFile(entry, dataset, overlay, signal);
        if (runId !== generation || signal.aborted) return;
        if (!file || file.size > MAX_CAMERA_MEDIA_BYTES) continue;

        const worker = workers[slot] ??= new Worker(
          new URL('./trainingPhoto.worker.ts', import.meta.url),
          { type: 'module', name: 'training-photo-prewarm' },
        );
        const decoded = await decodePrewarmPhoto(worker, { mode: 'prewarm', file, maxPixels, maxImageSize }, signal);
        if (runId !== generation || signal.aborted) return;
        if (decoded === 'fallback') {
          stopTrainingPhotoPrewarmWorkers();
          return;
        }
        if (!decoded) continue;

        const rgba = decoded.rgba.buffer instanceof ArrayBuffer
          ? (decoded.rgba as Uint8Array<ArrayBuffer>)
          : new Uint8Array(decoded.rgba);
        if (cachedBytes + rgba.byteLength > budgetBytes) continue;

        const existing = entries.get(entry.registeredName);
        if (existing) cachedBytes -= existing.rgba.byteLength;
        entries.set(entry.registeredName, {
          width: decoded.width,
          height: decoded.height,
          sourceWidth: decoded.sourceWidth,
          sourceHeight: decoded.sourceHeight,
          rgba,
        });
        cachedBytes += rgba.byteLength;
      } catch {
        if (runId !== generation || signal.aborted) return;
        workers[slot]?.terminate();
        workers[slot] = undefined;
      } finally {
        if (reserved > 0 && runId === generation) {
          workerReservedBytes = Math.max(0, workerReservedBytes - reserved);
        }
      }
    }
  }

  void Promise.all(Array.from({ length: concurrency }, (_, slot) => runSlot(slot)))
    .finally(() => {
      externalSignal?.removeEventListener('abort', onExternalAbort);
      if (runId === generation) {
        terminateActiveWorkers();
        activeController = null;
      }
    });
}

CacheManager.register({
  name: 'trainingPhotoPrewarm',
  label: 'Training Photo Prewarm',
  priority: CacheDisposalPriority.FILE_CACHE,
  clear: clearTrainingPhotoPrewarm,
  getStats: () => ({ count: entries.size, sizeBytes: cachedBytes }),
  strategy: 'lazy',
  memoryType: 'js',
  showInStats: false,
});
