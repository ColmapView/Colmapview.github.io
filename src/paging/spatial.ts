import type { BoundingBox } from '../wasm/types';
import { spatialFrustum } from './spatialFrustum';
import { SpillFailed } from './spatialPages';
import { querySpatialTree, scanSpatialView } from './spatialQuery';
import { SpatialTree } from './spatialTree';

export interface SpatialView {
  /** Column-major local-to-clip matrix. */
  clip: number[];
  limit: number;
}

export interface SpatialBatch {
  positions: Float32Array;
  records: Uint8Array;
  /** Conservative local-space support radii; provide for all batches or none. */
  radii?: Float32Array;
}

export interface SpatialIndex {
  read(view: SpatialView, accept?: (row: DataView, offset: number) => boolean,
    signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>>;
  dispose(): Promise<void>;
  /** Resident page payload, excluding node metadata and the caller-owned result. */
  readonly retainedBytes: number;
  /** Only a storage-limited, streaming fallback needs the source after construction. */
  readonly requiresSource: boolean;
}

interface SpatialOptions {
  stride: number;
  bounds: BoundingBox;
  batches: () => AsyncIterable<SpatialBatch>;
  signal?: AbortSignal;
  cacheBytes?: number;
  /** Existing contiguous little-endian xyz in the payload, if present. */
  positionOffset?: number;
  /** Keep precise float64 payload coordinates; cull at render (float32) precision. */
  positionFloat64?: boolean;
}

export function spatialVisibility(clip: number[]) {
  return spatialFrustum(clip).visible;
}

// OPFS sync access doesn't turn the worker event loop. Let cancellation and
// replacement messages run between bounded units, including cache-only reads.
function work(signal?: AbortSignal, lifetime?: AbortSignal) {
  let deadline = performance.now() + 24;
  return async () => {
    if (performance.now() >= deadline) {
      const { promise, resolve } = Promise.withResolvers<void>();
      setTimeout(resolve, 0);
      await promise;
      deadline = performance.now() + 24;
    }
    signal?.throwIfAborted();
    lifetime?.throwIfAborted();
  };
}

async function* checkedBatches(source: SpatialOptions['batches'], stride: number, pause: () => Promise<void>) {
  for await (const batch of source()) {
    await pause();
    const count = batch.positions.length / 3;
    if (!Number.isInteger(count) || batch.records.length !== count * stride ||
      (batch.radii && batch.radii.length !== count)) throw new Error('Invalid spatial batch layout.');
    if (count) yield batch;
  }
}

function spatialIndex(tree: SpatialTree | undefined, stride: number, source?: SpatialOptions['batches']): SpatialIndex {
  const lifetime = new AbortController();
  let disposal: Promise<void> | undefined;
  return {
    requiresSource: !!source,
    get retainedBytes() { return tree?.pages.retainedBytes ?? 0; },
    async read({ clip, limit }, accept, signal) {
      const pause = work(signal, lifetime.signal);
      await pause();
      if (!Number.isSafeInteger(limit) || limit <= 0) throw new RangeError('Invalid spatial record limit.');
      const frustum = spatialFrustum(clip);
      const bytes = source
        ? await scanSpatialView(checkedBatches(source, stride, pause), stride, frustum, limit, accept)
        : tree ? await querySpatialTree(tree, frustum, limit, accept, pause) : new Uint8Array();
      signal?.throwIfAborted();
      lifetime.signal.throwIfAborted();
      return bytes;
    },
    dispose() {
      if (!disposal) {
        lifetime.abort();
        disposal = tree?.pages.dispose() ?? Promise.resolve();
        tree = undefined;
        source = undefined;
      }
      return disposal;
    },
  };
}

export async function buildSpatialIndex({ stride, bounds, batches, signal,
  cacheBytes = 32 * 1024 * 1024, positionOffset, positionFloat64 = false }: SpatialOptions): Promise<SpatialIndex> {
  signal?.throwIfAborted();
  if (!Number.isSafeInteger(stride) || stride <= 0 || !Number.isSafeInteger(cacheBytes) || cacheBytes < 0 ||
    (positionOffset === undefined ? positionFloat64 : (!Number.isSafeInteger(positionOffset) || positionOffset < 0 ||
      positionOffset + (positionFloat64 ? 24 : 12) > stride))) {
    throw new RangeError('Invalid spatial index layout or cache budget.');
  }
  const pause = work(signal);
  let tree: SpatialTree | undefined;
  try {
    for await (const batch of checkedBatches(batches, stride, pause)) {
      tree ??= new SpatialTree(stride, positionOffset, positionFloat64, !!batch.radii, bounds, cacheBytes);
      await tree.add(batch, signal);
    }
    signal?.throwIfAborted();
    await tree?.finish(pause);
    signal?.throwIfAborted();
    return spatialIndex(tree, stride);
  } catch (error) {
    await tree?.pages.dispose();
    signal?.throwIfAborted();
    if (error instanceof SpillFailed) return spatialIndex(undefined, stride, batches);
    throw error;
  }
}
