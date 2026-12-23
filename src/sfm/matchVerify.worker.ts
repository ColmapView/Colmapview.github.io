import initMatchingWasm, { match_descriptors } from 'websfm-core/wasm/matching';
import { verifyPointPairs } from 'websfm-core/features/verify';
import {
  topKSimilar,
  trainCodebook,
  vladEncode,
} from 'websfm-core/features/retrieval';
import { descriptorsAsFloat, SIFT_U8_SCALE } from 'websfm-core/features/siftDescriptors';
import type { RetrievalTaskRequest, SfmWorkerRequest, SfmWorkerResponse } from './sfm.worker';
import { buildProsacOrder, computeInlierSpread, toErrorMessage } from './workerUtils';

const VLAD_MAX_DESCRIPTORS = 4_000;

/**
 * VLAD encoding directly over packed uint8 RootSIFT descriptors (skipping the ~5 MB
 * float32 widening copy) with stride subsampling above VLAD_MAX_DESCRIPTORS rows.
 * Scaling the codebook by 512 preserves nearest-word assignment and cancels out in
 * per-word L2 intra-normalization.
 */
function vladEncodeU8(
  desc: Uint8Array,
  dim: number,
  codebook: Float32Array,
  words: number,
): Float32Array {
  const totalRows = Math.floor(desc.length / dim);
  const outLen = words * dim;
  if (totalRows === 0 || words === 0) return new Float32Array(outLen);

  const cbLen = words * dim;
  const cbScaled = new Float32Array(cbLen);
  for (let k = 0; k < cbLen; k++) cbScaled[k] = codebook[k] * SIFT_U8_SCALE;

  const norms = new Float64Array(words);
  for (let w = 0; w < words; w++) {
    const ow = w * dim;
    let s = 0;
    for (let d = 0; d < dim; d++) {
      const c = cbScaled[ow + d];
      s += c * c;
    }
    norms[w] = s;
  }

  const acc = new Float64Array(outLen);
  const useRows = Math.min(totalRows, VLAD_MAX_DESCRIPTORS);
  const step = totalRows / useRows;
  for (let s = 0; s < useRows; s++) {
    const i = useRows === totalRows ? s : Math.min(totalRows - 1, Math.floor(s * step));
    const od = i * dim;
    let best = 0;
    let bestD = Infinity;
    for (let w = 0; w < words; w++) {
      const oc = w * dim;
      let dot = 0;
      for (let d = 0; d < dim; d++) dot += desc[od + d] * cbScaled[oc + d];
      const v = norms[w] - 2 * dot;
      if (v < bestD) {
        bestD = v;
        best = w;
      }
    }
    const ow = best * dim;
    for (let d = 0; d < dim; d++) acc[ow + d] += desc[od + d] - cbScaled[ow + d];
  }

  const out = new Float32Array(outLen);
  let total = 0;
  for (let w = 0; w < words; w++) {
    const ow = w * dim;
    let s = 0;
    for (let d = 0; d < dim; d++) s += acc[ow + d] * acc[ow + d];
    if (!(s > 0)) continue;
    const inv = 1 / Math.sqrt(s);
    for (let d = 0; d < dim; d++) {
      const v = acc[ow + d] * inv;
      const r = Math.sign(v) * Math.sqrt(Math.abs(v));
      out[ow + d] = r;
      total += r * r;
    }
  }
  if (total > 0) {
    const inv = 1 / Math.sqrt(total);
    for (let j = 0; j < outLen; j++) out[j] *= inv;
  }
  return out;
}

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

function ensureMatchingWasm(): Promise<unknown> {
  if (!matchingInitPromise) {
    matchingInitPromise = initMatchingWasm().catch((error: unknown) => {
      matchingInitPromise = null;
      throw error;
    });
  }
  return matchingInitPromise;
}

function ownBuffer<T extends ArrayBufferView>(view: T, transferSet: Set<ArrayBuffer>): T {
  if (
    view.buffer instanceof ArrayBuffer &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength
  ) {
    transferSet.add(view.buffer);
    return view;
  }
  const copy = (view.buffer as ArrayBuffer).slice(view.byteOffset, view.byteOffset + view.byteLength);
  transferSet.add(copy);
  const Ctor = view.constructor as new (buf: ArrayBuffer) => T;
  return new Ctor(copy);
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<SfmWorkerRequest>) => void) | null;
  postMessage(message: SfmWorkerResponse, transfer?: Transferable[]): void;
};

workerScope.onmessage = (event: MessageEvent<SfmWorkerRequest>) => {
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
      codebook: ownBuffer(trained.codebook, transferSet),
      words: trained.words,
      iterations: trained.iterations,
    };
  }
  if (task.op === 'vladEncode') {
    const vector =
      task.desc instanceof Uint8Array
        ? vladEncodeU8(task.desc, task.dim, task.codebook, task.words)
        : vladEncode(
            subsampleFloatRows(task.desc, task.dim, VLAD_MAX_DESCRIPTORS),
            task.dim,
            task.codebook,
            task.words,
          );
    return { vector: ownBuffer(vector, transferSet) };
  }
  if (task.op === 'topKSimilar') {
    const out = topKSimilar(task.vectors, task.len, task.k, task.from, task.to);
    return {
      index: ownBuffer(out.index, transferSet),
      score: ownBuffer(out.score, transferSet),
      k: out.k,
    };
  }
  throw new Error(`Unsupported retrieval op in matchVerify worker: ${String((task as { op?: unknown }).op)}`);
}

async function handleMessage(msg: SfmWorkerRequest): Promise<void> {
  if (!msg) return;
  try {
    if (msg.type === 'matchWasm') {
      await ensureMatchingWasm();
      const raw = match_descriptors(
        descriptorsAsFloat(msg.descA),
        descriptorsAsFloat(msg.descB),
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
      const inlierMask = ownBuffer(verified.inlierMask, transferSet);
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

    throw new Error(`Unsupported op in matchVerify worker: ${msg.type}`);
  } catch (error) {
    workerScope.postMessage({ id: msg.id, ok: false, error: toErrorMessage(error) });
  }
}
