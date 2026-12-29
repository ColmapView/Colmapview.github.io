import initMatchingWasm, { match_descriptors } from 'websfm-core/wasm/matching';
import { verifyPointPairs } from 'websfm-core/features/verify';
import {
  topKSimilar,
  trainCodebook,
  vladEncode,
} from 'websfm-core/features/retrieval';
import { descriptorsAsFloat } from 'websfm-core/features/siftDescriptors';
import { ensureOwnTransferable } from '../utils/transferables';
import type {
  MatchVerifyWorkerRequest,
  MatchVerifyWorkerResponse,
  RetrievalTaskRequest,
} from './matchVerifyProtocol';
import {
  VLAD_MAX_DESCRIPTORS,
  kmeansFarthestInSlice,
  kmeansLloydSlice,
  prepareVladCodebookU8,
  topKSimilarSymmetric,
  vladEncodeU8,
  type CachedVladCodebook,
} from './retrievalMath';
import { buildProsacOrder, computeInlierSpread, toErrorMessage } from './workerUtils';

function subsampleFloatRows(desc: Float32Array, dim: number, maxRows: number): Float32Array {
  const totalRows = Math.floor(desc.length / dim);
  if (totalRows <= maxRows) return desc;
  const out = new Float32Array(maxRows * dim);
  const step = totalRows / maxRows;
  for (let s = 0; s < maxRows; s++) {
    const i = Math.min(totalRows - 1, Math.floor(s * step));
    out.set(desc.subarray(i * dim, (i + 1) * dim), s * dim);
  }
  return out;
}

let matchingInitPromise: Promise<unknown> | null = null;
let cachedCodebook: CachedVladCodebook | null = null;
const kmeansSlices = new Map<number, { samples: Float32Array | Uint8Array; dim: number; assign: Int32Array }>();

// Small LRU f32 descriptor cache for CPU fallback matching (avoids re-widening the
// same uint8 descriptor buffers across repeated pairs).
const MAX_DESC_F32_CACHE_ENTRIES = 6;
interface CachedF32Desc {
  rawU8: Uint8Array;
  hash: number;
  f32: Float32Array;
}
const descF32Cache: CachedF32Desc[] = [];

function hashU8(u8: Uint8Array): number {
  let h = 2166136261 >>> 0;
  const len = u8.length;
  const step = Math.max(1, len >>> 6);
  for (let i = 0; i < len; i += step) {
    h ^= u8[i];
    h = Math.imul(h, 16777619) >>> 0;
  }
  if (len > 0) {
    h ^= u8[len - 1];
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h ^ len;
}

function u8Equal(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function getDescriptorsAsFloatCached(desc: Float32Array | Uint8Array): Float32Array {
  if (desc instanceof Float32Array) return desc;
  const h = hashU8(desc);
  for (let i = descF32Cache.length - 1; i >= 0; i--) {
    const entry = descF32Cache[i];
    if (entry.hash === h && u8Equal(entry.rawU8, desc)) {
      if (i !== descF32Cache.length - 1) {
        descF32Cache.splice(i, 1);
        descF32Cache.push(entry);
      }
      return entry.f32;
    }
  }
  const f32 = descriptorsAsFloat(desc);
  if (desc.byteLength > 0 && desc.byteLength <= 8 * 1024 * 1024) {
    if (descF32Cache.length >= MAX_DESC_F32_CACHE_ENTRIES) {
      descF32Cache.shift();
    }
    descF32Cache.push({ rawU8: desc.slice(), hash: h, f32 });
  }
  return f32;
}

function ensureMatchingWasm(): Promise<unknown> {
  if (!matchingInitPromise) {
    matchingInitPromise = initMatchingWasm().catch((error: unknown) => {
      matchingInitPromise = null;
      throw error;
    });
  }
  return matchingInitPromise;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<MatchVerifyWorkerRequest>) => void) | null;
  postMessage(message: MatchVerifyWorkerResponse, transfer?: Transferable[]): void;
};

workerScope.onmessage = (event: MessageEvent<MatchVerifyWorkerRequest>) => {
  void handleMessage(event.data);
};

async function handleRetrieval(task: RetrievalTaskRequest, transferSet: Set<ArrayBuffer>): Promise<Record<string, unknown>> {
  if (task.op === 'trainCodebook') {
    const samples = task.samples instanceof Float32Array ? task.samples : descriptorsAsFloat(task.samples);
    const trained = trainCodebook(samples, task.dim, {
      words: task.words,
      iterations: task.iterations,
      seed: task.seed,
    });
    return {
      codebook: ensureOwnTransferable(trained.codebook, transferSet),
      words: trained.words,
      iterations: trained.iterations,
    };
  }
  if (task.op === 'vladEncode') {
    let codebook: Float32Array;
    let prepared: CachedVladCodebook | null = null;
    if (task.codebook) {
      codebook = task.codebook;
      if (task.codebookId !== undefined) {
        prepared = prepareVladCodebookU8(codebook, task.dim, task.words, task.codebookId);
        cachedCodebook = prepared;
      }
    } else if (task.codebookId !== undefined) {
      if (
        cachedCodebook &&
        cachedCodebook.id === task.codebookId &&
        cachedCodebook.dim === task.dim &&
        cachedCodebook.words === task.words
      ) {
        codebook = cachedCodebook.codebook;
        prepared = cachedCodebook;
      } else {
        throw new Error(`VLAD codebook id ${task.codebookId} is not cached in this worker.`);
      }
    } else {
      throw new Error('vladEncode requires either codebook or a cached codebookId.');
    }
    const vector =
      task.desc instanceof Uint8Array
        ? vladEncodeU8(task.desc, task.dim, codebook, task.words, prepared)
        : vladEncode(
            subsampleFloatRows(task.desc, task.dim, VLAD_MAX_DESCRIPTORS),
            task.dim,
            codebook,
            task.words,
          );
    return { vector: ensureOwnTransferable(vector, transferSet) };
  }
  if (task.op === 'topKSimilar') {
    const n = task.len > 0 ? Math.floor(task.vectors.length / task.len) : 0;
    const isFullMatrix =
      (task.from === undefined && task.to === undefined) ||
      ((task.from ?? 0) === 0 && (task.to ?? n) === n);
    const out = isFullMatrix
      ? topKSimilarSymmetric(task.vectors, n, task.len, task.k)
      : topKSimilar(task.vectors, task.len, task.k, task.from, task.to);
    return {
      index: ensureOwnTransferable(out.index, transferSet),
      score: ensureOwnTransferable(out.score, transferSet),
      k: out.k,
    };
  }
  if (task.op === 'kmeansLoadSlice') {
    const rows = task.dim > 0 ? Math.floor(task.samples.length / task.dim) : 0;
    kmeansSlices.set(task.sliceId, {
      samples: task.samples,
      dim: task.dim,
      assign: new Int32Array(rows).fill(-1),
    });
    return { ok: true };
  }
  if (task.op === 'kmeansLloydStep') {
    const slice = kmeansSlices.get(task.sliceId);
    if (!slice) throw new Error(`Unknown kmeans sliceId ${task.sliceId}`);
    const partial = kmeansLloydSlice(slice.samples, slice.dim, task.codebook, task.words, slice.assign);
    return {
      sums: ensureOwnTransferable(partial.sums, transferSet),
      counts: ensureOwnTransferable(partial.counts, transferSet),
      changed: partial.changed,
    };
  }
  if (task.op === 'kmeansFarthest') {
    const slice = kmeansSlices.get(task.sliceId);
    if (!slice) throw new Error(`Unknown kmeans sliceId ${task.sliceId}`);
    const far = kmeansFarthestInSlice(slice.samples, slice.dim, task.codebook, slice.assign);
    return {
      row: ensureOwnTransferable(far.row, transferSet),
      dist: far.dist,
    };
  }
  if (task.op === 'kmeansFreeSlice') {
    kmeansSlices.delete(task.sliceId);
    return { ok: true };
  }
  throw new Error(`Unsupported retrieval op in matchVerify worker: ${String((task as { op?: unknown }).op)}`);
}

async function handleMessage(msg: MatchVerifyWorkerRequest): Promise<void> {
  if (!msg) return;
  try {
    if (msg.type === 'matchWasm') {
      await ensureMatchingWasm();
      const raw = match_descriptors(
        getDescriptorsAsFloatCached(msg.descA),
        getDescriptorsAsFloatCached(msg.descB),
        msg.dim,
        msg.ratioThreshold,
        msg.crossCheck,
      );
      const count = Math.floor(raw.length / 3);
      const pairs = new Uint32Array(count * 2);
      const distances = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const base = i * 3;
        pairs[i * 2] = raw[base];
        pairs[i * 2 + 1] = raw[base + 1];
        distances[i] = raw[base + 2];
      }
      workerScope.postMessage(
        { id: msg.id, ok: true, type: 'matchWasm', pairs, distances, count },
        [pairs.buffer, distances.buffer],
      );
      return;
    }

    if (msg.type === 'verify') {
      const order =
        msg.order ??
        (msg.distances ? buildProsacOrder(msg.distances, msg.ptsA.length >>> 1) : null);
      const verified = await verifyPointPairs(msg.ptsA, msg.ptsB, {
        ransacThreshPx: msg.ransacThreshPx,
        maxIters: msg.maxIters,
        hSkipBelow: msg.hSkipBelow,
        verifier: msg.verifier,
        order,
      });
      if (!verified) {
        workerScope.postMessage({ id: msg.id, ok: true, type: 'verify', result: null });
        return;
      }
      const spread = computeInlierSpread(msg.ptsA, msg.ptsB, verified.inlierMask);
      const transferSet = new Set<ArrayBuffer>();
      const inlierMask = ensureOwnTransferable(verified.inlierMask, transferSet);
      workerScope.postMessage(
        {
          id: msg.id,
          ok: true,
          type: 'verify',
          result: {
            F: verified.F,
            inlierMask,
            inlierCount: verified.inlierCount,
            hInlierCount: verified.hInlierCount,
            spread,
          },
        },
        [...transferSet],
      );
      return;
    }

    if (msg.type === 'retrieval') {
      const transferSet = new Set<ArrayBuffer>();
      const result = await handleRetrieval(msg.task, transferSet);
      workerScope.postMessage({ id: msg.id, ok: true, type: 'retrieval', result }, [...transferSet]);
      return;
    }

    throw new Error(`Unsupported op in matchVerify worker: ${String((msg as { type: unknown }).type)}`);
  } catch (error) {
    workerScope.postMessage({ id: msg.id, ok: false, error: toErrorMessage(error) });
  }
}
