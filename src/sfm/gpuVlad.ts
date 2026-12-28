import shaderSrc from './gpuVlad.wgsl?raw';
import {
  DEFAULT_KMEANS_ITERATIONS,
  initCodebookKmeansPP,
  prepareVladCodebookU8,
  reduceKmeansLloydPartials,
  topKSimilarSymmetric,
  VLAD_MAX_DESCRIPTORS,
  vladEncodeU8,
} from './retrievalMath';

export const GPU_VLAD_MAX_TOPK = 64;
const GPU_KMEANS_MAX_SAMPLES = 65_536;
const GPU_KMEANS_INV_SCALE = 1 / 1024;
const GPU_KMEANS_CONVERGE_EPS_SQ = 1e-10;
const MIN_BUFFER_BYTES = 16;
const MAX_CHUNK_BYTES = 64 * 1024 * 1024;
const WORKGROUP_SIZE = 64;
const MIN_WG_STORAGE_BYTES = 1024; // 64 * vec4<f32>

export interface GpuVladTopKResult {
  readonly index: Int32Array;
  readonly score: Float32Array;
  readonly k: number;
}

export interface GpuResidentVladInput {
  readonly descBuf: GPUBuffer; // packed uint8 descriptors in u32 words
  readonly count: number; // number of descriptors (rows)
  readonly isU8: boolean;
  readonly fallbackDesc?: Uint8Array; // optional CPU copy if !isU8
}

export interface GpuVladRunner {
  /**
   * Encode a batch of packed uint8 RootSIFT descriptors into row-major VLAD vectors
   * of length `images.length * words * dim`.
   */
  encodeBatch(
    images: readonly Uint8Array[],
    codebook: Float32Array,
    dim: number,
    words: number,
  ): Promise<Float32Array>;

  /**
   * Zero-bounce VLAD encoding directly from already-resident GPU packed uint8
   * descriptor buffers (zero CPU->GPU descriptor re-upload). Returns `null` for
   * entries that are null, `!isU8`, empty, or exceed device binding limits so the
   * caller can fall back seamlessly for only those images.
   */
  encodeResidentBatch(
    entries: readonly (GpuResidentVladInput | null)[],
    codebook: Float32Array,
    dim: number,
    words: number,
  ): Promise<(Float32Array | null)[]>;

  /**
   * Exact top-K cosine/dot-product similarity search over row-major vectors.
   * Uses the WebGPU kernel for `k <= 64` (within device limits) and falls back
   * transparently to `topKSimilarSymmetric` otherwise.
   */
  topK(
    vectors: Float32Array,
    count: number,
    dim: number,
    k: number,
  ): Promise<GpuVladTopKResult>;

  /**
   * Train a VLAD k-means codebook using WebGPU Lloyd iterations.
   * Returns `null` when inputs exceed supported GPU limits so callers can fall back to CPU.
   */
  trainCodebook(
    samples: Float32Array,
    dim: number,
    words: number,
    iterations?: number,
    seed?: number,
  ): Promise<{ codebook: Float32Array; words: number; iterations: number } | null>;

  dispose(): void;
}

interface CachedCodebookGpu {
  codebook: Float32Array;
  dim: number;
  words: number;
  cbBuf: GPUBuffer;
  normBuf: GPUBuffer;
}

function alignUp(n: number, alignment: number): number {
  return Math.ceil(n / alignment) * alignment;
}

function emptyTopK(n: number, k: number): GpuVladTopKResult {
  if (n <= 0 || k <= 0) {
    return { index: new Int32Array(0), score: new Float32Array(0), k };
  }
  const total = n * k;
  return {
    index: new Int32Array(total).fill(-1),
    score: new Float32Array(total).fill(NaN),
    k,
  };
}

/**
 * Compile WebGPU VLAD encoding and top-K similarity pipelines on `device`.
 * Returns `null` if the device lacks required capabilities/limits or compilation fails.
 */
export function createGpuVladRunner(device: GPUDevice): GpuVladRunner | null {
  if (
    !device ||
    typeof device.createShaderModule !== 'function' ||
    typeof device.createComputePipeline !== 'function' ||
    typeof device.createBuffer !== 'function'
  ) {
    return null;
  }

  const lim = device.limits;
  if (
    typeof lim?.maxComputeWorkgroupStorageSize === 'number' &&
    lim.maxComputeWorkgroupStorageSize < MIN_WG_STORAGE_BYTES
  ) {
    return null;
  }

  let assignPipeline: GPUComputePipeline;
  let normalizePipeline: GPUComputePipeline;
  let topKPipeline: GPUComputePipeline;
  let kmeansPipeline: GPUComputePipeline;
  try {
    const module = device.createShaderModule({ code: shaderSrc });
    assignPipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module, entryPoint: 'assignAndAccumVlad' },
    });
    normalizePipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module, entryPoint: 'normalizeVlad' },
    });
    topKPipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module, entryPoint: 'topKCosine' },
    });
    kmeansPipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module, entryPoint: 'kmeansAssignAccum' },
    });
  } catch {
    return null;
  }

  const maxBindBytes = Math.min(
    lim?.maxStorageBufferBindingSize ?? MAX_CHUNK_BYTES,
    lim?.maxBufferSize ?? MAX_CHUNK_BYTES,
  );
  const maxWorkgroups = lim?.maxComputeWorkgroupsPerDimension ?? 65535;
  const maxChunkBytes = Math.max(MIN_BUFFER_BYTES, Math.min(MAX_CHUNK_BYTES, maxBindBytes));
  const storageAlign = Math.max(256, lim?.minStorageBufferOffsetAlignment ?? 256);

  let disposed = false;
  let opChain: Promise<void> = Promise.resolve();
  let cachedCb: CachedCodebookGpu | null = null;

  const enqueueOp = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = opChain.then(() => {
      if (disposed) throw new Error('GpuVladRunner has been disposed.');
      return fn();
    });
    opChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const destroyCodebook = () => {
    if (!cachedCb) return;
    cachedCb.cbBuf.destroy();
    cachedCb.normBuf.destroy();
    cachedCb = null;
  };

  const ensureCodebook = (codebook: Float32Array, dim: number, words: number): CachedCodebookGpu => {
    if (
      cachedCb &&
      cachedCb.codebook === codebook &&
      cachedCb.dim === dim &&
      cachedCb.words === words
    ) {
      return cachedCb;
    }
    destroyCodebook();
    const prepared = prepareVladCodebookU8(codebook, dim, words);
    const normsF32 = new Float32Array(words);
    for (let w = 0; w < words; w++) {
      normsF32[w] = prepared.norms[w];
    }
    const cbBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, prepared.cbScaled.byteLength),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    const normBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, normsF32.byteLength),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(
      cbBuf,
      0,
      prepared.cbScaled.buffer,
      prepared.cbScaled.byteOffset,
      prepared.cbScaled.byteLength,
    );
    device.queue.writeBuffer(
      normBuf,
      0,
      normsF32.buffer,
      normsF32.byteOffset,
      normsF32.byteLength,
    );
    cachedCb = { codebook, dim, words, cbBuf, normBuf };
    return cachedCb;
  };

  const encodeBatchCpu = (
    images: readonly Uint8Array[],
    codebook: Float32Array,
    dim: number,
    words: number,
  ): Float32Array => {
    const outLen = Math.max(0, words * dim);
    const result = new Float32Array(images.length * outLen);
    if (outLen === 0 || images.length === 0) return result;
    const prepared = prepareVladCodebookU8(codebook, dim, words);
    for (let i = 0; i < images.length; i++) {
      const vec = vladEncodeU8(images[i], dim, codebook, words, prepared);
      result.set(vec, i * outLen);
    }
    return result;
  };

  const encodeChunkGpu = async (
    chunk: readonly { index: number; desc: Uint8Array; totalRows: number; useRows: number }[],
    cbGpu: CachedCodebookGpu,
    dim: number,
    words: number,
    out: Float32Array,
  ): Promise<void> => {
    const batchCount = chunk.length;
    const dim4 = dim >>> 2;
    const outLen = words * dim;

    let totalDescBytes = 0;
    let maxUseRows = 0;
    const metaData = new Uint32Array(batchCount * 4);
    for (let i = 0; i < batchCount; i++) {
      const item = chunk[i];
      const byteLen = item.totalRows * dim;
      metaData[i * 4 + 0] = totalDescBytes >>> 2;
      metaData[i * 4 + 1] = item.totalRows;
      metaData[i * 4 + 2] = item.useRows;
      metaData[i * 4 + 3] = 0;
      totalDescBytes += byteLen;
      if (item.useRows > maxUseRows) maxUseRows = item.useRows;
    }

    const outBytes = batchCount * outLen * 4;
    if (maxUseRows === 0) {
      return; // Output Float32Array is already zero-initialized.
    }

    const S = GPUBufferUsage;
    const paramsBuf = device.createBuffer({
      size: 16,
      usage: S.UNIFORM | S.COPY_DST,
    });
    const metaBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, metaData.byteLength),
      usage: S.STORAGE | S.COPY_DST,
    });
    const descBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, totalDescBytes),
      usage: S.STORAGE | S.COPY_DST,
    });
    const accumBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, outBytes),
      usage: S.STORAGE | S.COPY_DST,
    });
    const outBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, outBytes),
      usage: S.STORAGE | S.COPY_SRC,
    });
    const readBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, outBytes),
      usage: S.COPY_DST | S.MAP_READ,
    });

    try {
      const paramsData = new Uint32Array([batchCount, dim4, words, 0]);
      device.queue.writeBuffer(paramsBuf, 0, paramsData);
      device.queue.writeBuffer(metaBuf, 0, metaData);

      let offset = 0;
      for (let i = 0; i < batchCount; i++) {
        const item = chunk[i];
        const byteLen = item.totalRows * dim;
        if (byteLen > 0) {
          device.queue.writeBuffer(
            descBuf,
            offset,
            item.desc.buffer,
            item.desc.byteOffset,
            byteLen,
          );
          offset += byteLen;
        }
      }

      const bgAssign = device.createBindGroup({
        layout: assignPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: paramsBuf } },
          { binding: 1, resource: { buffer: metaBuf } },
          { binding: 2, resource: { buffer: descBuf } },
          { binding: 3, resource: { buffer: cbGpu.cbBuf } },
          { binding: 4, resource: { buffer: cbGpu.normBuf } },
          { binding: 5, resource: { buffer: accumBuf } },
        ],
      });

      const bgNorm = device.createBindGroup({
        layout: normalizePipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: paramsBuf } },
          { binding: 6, resource: { buffer: accumBuf } },
          { binding: 7, resource: { buffer: outBuf } },
        ],
      });

      const encoder = device.createCommandEncoder();
      encoder.clearBuffer(accumBuf, 0, outBytes);

      const pass = encoder.beginComputePass();
      pass.setPipeline(assignPipeline);
      pass.setBindGroup(0, bgAssign);
      pass.dispatchWorkgroups(Math.ceil(maxUseRows / WORKGROUP_SIZE), batchCount, 1);

      pass.setPipeline(normalizePipeline);
      pass.setBindGroup(0, bgNorm);
      pass.dispatchWorkgroups(batchCount, 1, 1);
      pass.end();

      encoder.copyBufferToBuffer(outBuf, 0, readBuf, 0, outBytes);
      device.queue.submit([encoder.finish()]);

      await readBuf.mapAsync(GPUMapMode.READ, 0, outBytes);
      try {
        const mapped = new Float32Array(readBuf.getMappedRange(0, outBytes));
        for (let i = 0; i < batchCount; i++) {
          const srcOffset = i * outLen;
          out.set(mapped.subarray(srcOffset, srcOffset + outLen), chunk[i].index * outLen);
        }
      } finally {
        readBuf.unmap();
      }
    } finally {
      paramsBuf.destroy();
      metaBuf.destroy();
      descBuf.destroy();
      accumBuf.destroy();
      outBuf.destroy();
      readBuf.destroy();
    }
  };

  const encodeBatch = async (
    images: readonly Uint8Array[],
    codebook: Float32Array,
    dim: number,
    words: number,
  ): Promise<Float32Array> => {
    if (disposed) throw new Error('GpuVladRunner has been disposed.');
    const outLen = Math.max(0, words * dim);
    const out = new Float32Array(images.length * outLen);
    if (images.length === 0 || outLen === 0) return out;

    const cbBytes = words * dim * 4;
    const normBytes = words * 4;
    if (
      dim <= 0 ||
      (dim & 3) !== 0 ||
      words <= 0 ||
      codebook.length < words * dim ||
      cbBytes > maxBindBytes ||
      normBytes > maxBindBytes ||
      outLen * 4 > maxBindBytes
    ) {
      return encodeBatchCpu(images, codebook, dim, words);
    }

    const cbGpu = ensureCodebook(codebook, dim, words);
    const maxBatchByAccum = Math.max(1, Math.floor(maxChunkBytes / (outLen * 4)));
    const maxBatch = Math.min(maxBatchByAccum, maxWorkgroups);

    type ChunkItem = { index: number; desc: Uint8Array; totalRows: number; useRows: number };
    let chunk: ChunkItem[] = [];
    let chunkDescBytes = 0;
    const cpuFallbackItems: ChunkItem[] = [];

    const flush = async () => {
      if (chunk.length === 0) return;
      const toRun = chunk;
      chunk = [];
      chunkDescBytes = 0;
      await encodeChunkGpu(toRun, cbGpu, dim, words, out);
    };

    for (let i = 0; i < images.length; i++) {
      const desc = images[i];
      const totalRows = Math.floor(desc.length / dim);
      const useRows = Math.min(totalRows, VLAD_MAX_DESCRIPTORS);
      const byteLen = totalRows * dim;
      if (byteLen > maxChunkBytes) {
        cpuFallbackItems.push({ index: i, desc, totalRows, useRows });
        continue;
      }
      if (
        chunk.length > 0 &&
        (chunk.length >= maxBatch || chunkDescBytes + byteLen > maxChunkBytes)
      ) {
        await flush();
      }
      chunk.push({ index: i, desc, totalRows, useRows });
      chunkDescBytes += byteLen;
    }
    await flush();

    if (cpuFallbackItems.length > 0) {
      const prepared = prepareVladCodebookU8(codebook, dim, words);
      for (const item of cpuFallbackItems) {
        const vec = vladEncodeU8(item.desc, dim, codebook, words, prepared);
        out.set(vec, item.index * outLen);
      }
    }

    return out;
  };

  const encodeResidentChunkGpu = async (
    chunk: readonly { index: number; descBuf: GPUBuffer; totalRows: number; useRows: number }[],
    paramsBuf: GPUBuffer,
    cbGpu: CachedCodebookGpu,
    outLen: number,
    outBytes: number,
    alignedOutBytes: number,
    out: (Float32Array | null)[],
  ): Promise<void> => {
    const S = GPUBufferUsage;
    const count = chunk.length;
    const metaBytes = count * storageAlign;
    const totalAccumBytes = count * alignedOutBytes;

    const metaBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, metaBytes),
      usage: S.STORAGE | S.COPY_DST,
    });
    const accumBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, totalAccumBytes),
      usage: S.STORAGE | S.COPY_DST,
    });
    const outBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, totalAccumBytes),
      usage: S.STORAGE | S.COPY_SRC,
    });
    const readBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, totalAccumBytes),
      usage: S.COPY_DST | S.MAP_READ,
    });

    try {
      const metaData = new Uint32Array(metaBytes >>> 2);
      const metaStrideU32 = storageAlign >>> 2;
      for (let k = 0; k < count; k++) {
        const base = k * metaStrideU32;
        metaData[base + 0] = 0; // read directly from offset 0 of entry.descBuf
        metaData[base + 1] = chunk[k].totalRows;
        metaData[base + 2] = chunk[k].useRows;
        metaData[base + 3] = 0;
      }
      device.queue.writeBuffer(metaBuf, 0, metaData);

      const encoder = device.createCommandEncoder();
      encoder.clearBuffer(accumBuf, 0, totalAccumBytes);

      const pass = encoder.beginComputePass();
      pass.setPipeline(assignPipeline);
      for (let k = 0; k < count; k++) {
        const item = chunk[k];
        const bgAssign = device.createBindGroup({
          layout: assignPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: paramsBuf } },
            {
              binding: 1,
              resource: { buffer: metaBuf, offset: k * storageAlign, size: 16 },
            },
            { binding: 2, resource: { buffer: item.descBuf } },
            { binding: 3, resource: { buffer: cbGpu.cbBuf } },
            { binding: 4, resource: { buffer: cbGpu.normBuf } },
            {
              binding: 5,
              resource: { buffer: accumBuf, offset: k * alignedOutBytes, size: outBytes },
            },
          ],
        });
        pass.setBindGroup(0, bgAssign);
        pass.dispatchWorkgroups(Math.ceil(item.useRows / WORKGROUP_SIZE), 1, 1);
      }

      pass.setPipeline(normalizePipeline);
      for (let k = 0; k < count; k++) {
        const bgNorm = device.createBindGroup({
          layout: normalizePipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: paramsBuf } },
            {
              binding: 6,
              resource: { buffer: accumBuf, offset: k * alignedOutBytes, size: outBytes },
            },
            {
              binding: 7,
              resource: { buffer: outBuf, offset: k * alignedOutBytes, size: outBytes },
            },
          ],
        });
        pass.setBindGroup(0, bgNorm);
        pass.dispatchWorkgroups(1, 1, 1);
      }
      pass.end();

      encoder.copyBufferToBuffer(outBuf, 0, readBuf, 0, totalAccumBytes);
      device.queue.submit([encoder.finish()]);

      await readBuf.mapAsync(GPUMapMode.READ, 0, totalAccumBytes);
      try {
        const mapped = new Float32Array(readBuf.getMappedRange(0, totalAccumBytes));
        const strideF32 = alignedOutBytes >>> 2;
        for (let k = 0; k < count; k++) {
          const srcOffset = k * strideF32;
          out[chunk[k].index] = mapped.slice(srcOffset, srcOffset + outLen);
        }
      } finally {
        readBuf.unmap();
      }
    } finally {
      metaBuf.destroy();
      accumBuf.destroy();
      outBuf.destroy();
      readBuf.destroy();
    }
  };

  const encodeResidentBatch = async (
    entries: readonly (GpuResidentVladInput | null)[],
    codebook: Float32Array,
    dim: number,
    words: number,
  ): Promise<(Float32Array | null)[]> => {
    if (disposed) throw new Error('GpuVladRunner has been disposed.');
    const out: (Float32Array | null)[] = new Array(entries.length).fill(null);
    if (entries.length === 0) return out;

    const outLen = Math.max(0, words * dim);
    const outBytes = outLen * 4;
    const cbBytes = words * dim * 4;
    const normBytes = words * 4;
    if (
      dim <= 0 ||
      (dim & 3) !== 0 ||
      words <= 0 ||
      outLen === 0 ||
      codebook.length < outLen ||
      cbBytes > maxBindBytes ||
      normBytes > maxBindBytes ||
      outBytes > maxBindBytes
    ) {
      return out;
    }

    const eligible: { index: number; descBuf: GPUBuffer; totalRows: number; useRows: number }[] = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || !entry.isU8 || !entry.descBuf) continue;
      const totalRows = Math.floor(entry.count);
      if (totalRows <= 0) continue;
      const descBytes = totalRows * dim;
      if (descBytes > maxBindBytes) continue;
      eligible.push({
        index: i,
        descBuf: entry.descBuf,
        totalRows,
        useRows: Math.min(totalRows, VLAD_MAX_DESCRIPTORS),
      });
    }
    if (eligible.length === 0) return out;

    const cbGpu = ensureCodebook(codebook, dim, words);
    const dim4 = dim >>> 2;
    const alignedOutBytes = alignUp(Math.max(MIN_BUFFER_BYTES, outBytes), storageAlign);
    const maxBatchByAccum = Math.max(1, Math.floor(maxChunkBytes / alignedOutBytes));
    const maxBatch = Math.min(maxBatchByAccum, maxWorkgroups);
    const paramsBuf = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    try {
      device.queue.writeBuffer(paramsBuf, 0, new Uint32Array([1, dim4, words, 0]));
      for (let start = 0; start < eligible.length; start += maxBatch) {
        const chunk = eligible.slice(start, start + maxBatch);
        await encodeResidentChunkGpu(
          chunk,
          paramsBuf,
          cbGpu,
          outLen,
          outBytes,
          alignedOutBytes,
          out,
        );
      }
    } finally {
      paramsBuf.destroy();
    }

    return out;
  };

  const topK = async (
    vectors: Float32Array,
    count: number,
    dim: number,
    requestedK: number,
  ): Promise<GpuVladTopKResult> => {
    if (disposed) throw new Error('GpuVladRunner has been disposed.');
    const k = Math.max(0, Math.floor(requestedK));
    const n =
      dim > 0 ? Math.min(Math.max(0, Math.floor(count)), Math.floor(vectors.length / dim)) : 0;
    if (n === 0 || k === 0 || n === 1) {
      return emptyTopK(n, k);
    }

    const vecBytes = n * dim * 4;
    const outBytes = alignUp(n * k * 4, 4);
    const numWorkgroups = Math.ceil(n / WORKGROUP_SIZE);
    if (
      k > GPU_VLAD_MAX_TOPK ||
      (dim & 3) !== 0 ||
      vecBytes > maxBindBytes ||
      outBytes > maxBindBytes ||
      numWorkgroups > maxWorkgroups
    ) {
      return topKSimilarSymmetric(vectors, n, dim, k);
    }

    const dim4 = dim >>> 2;
    const S = GPUBufferUsage;
    const paramsBuf = device.createBuffer({
      size: 16,
      usage: S.UNIFORM | S.COPY_DST,
    });
    const vecBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, vecBytes),
      usage: S.STORAGE | S.COPY_DST,
    });
    const indexBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, outBytes),
      usage: S.STORAGE | S.COPY_SRC,
    });
    const scoreBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, outBytes),
      usage: S.STORAGE | S.COPY_SRC,
    });
    const readIndexBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, outBytes),
      usage: S.COPY_DST | S.MAP_READ,
    });
    const readScoreBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, outBytes),
      usage: S.COPY_DST | S.MAP_READ,
    });

    try {
      const paramsData = new Uint32Array([n, dim4, k, 0]);
      device.queue.writeBuffer(paramsBuf, 0, paramsData);
      device.queue.writeBuffer(vecBuf, 0, vectors.buffer, vectors.byteOffset, vecBytes);

      const bg = device.createBindGroup({
        layout: topKPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 8, resource: { buffer: paramsBuf } },
          { binding: 9, resource: { buffer: vecBuf } },
          { binding: 10, resource: { buffer: indexBuf } },
          { binding: 11, resource: { buffer: scoreBuf } },
        ],
      });

      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(topKPipeline);
      pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(numWorkgroups, 1, 1);
      pass.end();

      encoder.copyBufferToBuffer(indexBuf, 0, readIndexBuf, 0, outBytes);
      encoder.copyBufferToBuffer(scoreBuf, 0, readScoreBuf, 0, outBytes);
      device.queue.submit([encoder.finish()]);

      await Promise.all([
        readIndexBuf.mapAsync(GPUMapMode.READ, 0, outBytes),
        readScoreBuf.mapAsync(GPUMapMode.READ, 0, outBytes),
      ]);

      const total = n * k;
      let index: Int32Array;
      let score: Float32Array;
      try {
        index = new Int32Array(new Int32Array(readIndexBuf.getMappedRange(0, outBytes)).subarray(0, total));
        score = new Float32Array(new Float32Array(readScoreBuf.getMappedRange(0, outBytes)).subarray(0, total));
      } finally {
        readIndexBuf.unmap();
        readScoreBuf.unmap();
      }
      return { index, score, k };
    } finally {
      paramsBuf.destroy();
      vecBuf.destroy();
      indexBuf.destroy();
      scoreBuf.destroy();
      readIndexBuf.destroy();
      readScoreBuf.destroy();
    }
  };

  const findFarthestSampleRow = (
    samples: Float32Array,
    nSamples: number,
    dim: number,
    codebook: Float32Array,
    words: number,
    skipWords: ReadonlySet<number>,
    usedSamples: ReadonlySet<number>,
  ): number => {
    let farIdx = 0;
    let farDist = -1;
    const lim = dim & ~3;
    for (let i = 0; i < nSamples; i++) {
      if (usedSamples.has(i)) continue;
      const ox = i * dim;
      let nearest = Infinity;
      for (let w = 0; w < words; w++) {
        if (skipWords.has(w)) continue;
        const oc = w * dim;
        let s0 = 0;
        let s1 = 0;
        let s2 = 0;
        let s3 = 0;
        let d = 0;
        for (; d < lim; d += 4) {
          const t0 = samples[ox + d] - codebook[oc + d];
          const t1 = samples[ox + d + 1] - codebook[oc + d + 1];
          const t2 = samples[ox + d + 2] - codebook[oc + d + 2];
          const t3 = samples[ox + d + 3] - codebook[oc + d + 3];
          s0 += t0 * t0;
          s1 += t1 * t1;
          s2 += t2 * t2;
          s3 += t3 * t3;
        }
        let dist = (s0 + s1) + (s2 + s3);
        for (; d < dim; d++) {
          const t = samples[ox + d] - codebook[oc + d];
          dist += t * t;
        }
        if (dist < nearest) nearest = dist;
      }
      if (nearest > farDist) {
        farDist = nearest;
        farIdx = i;
      }
    }
    return farIdx;
  };

  const trainCodebook = async (
    samples: Float32Array,
    dim: number,
    requestedWords: number,
    maxIterations: number = DEFAULT_KMEANS_ITERATIONS,
    seed = 1,
  ): Promise<{ codebook: Float32Array; words: number; iterations: number } | null> => {
    if (disposed) throw new Error('GpuVladRunner has been disposed.');
    const nSamples = dim > 0 ? Math.floor(samples.length / dim) : 0;
    const words = Math.floor(requestedWords);
    if (
      dim <= 0 ||
      (dim & 3) !== 0 ||
      words < 1 ||
      nSamples < words ||
      nSamples > GPU_KMEANS_MAX_SAMPLES
    ) {
      return null;
    }

    const sampleBytes = nSamples * dim * 4;
    const cbBytes = words * dim * 4;
    const normBytes = words * 4;
    const sumsBytes = cbBytes;
    const countsBytes = normBytes;
    const countsOffset = sumsBytes;
    const readBytes = sumsBytes + countsBytes;
    const numWorkgroups = Math.ceil(nSamples / WORKGROUP_SIZE);
    if (
      sampleBytes > maxBindBytes ||
      cbBytes > maxBindBytes ||
      normBytes > maxBindBytes ||
      numWorkgroups > maxWorkgroups
    ) {
      return null;
    }

    const { codebook } = initCodebookKmeansPP(samples, dim, words, seed);
    if (maxIterations <= 0) {
      return { codebook, words, iterations: 0 };
    }

    const dim4 = dim >>> 2;
    const totalCbLen = words * dim;
    const centroidNorms = new Float32Array(words);
    const prevCodebook = new Float32Array(totalCbLen);
    const sumsF64 = new Float64Array(totalCbLen);
    const countsI32 = new Int32Array(words);

    const S = GPUBufferUsage;
    const paramsBuf = device.createBuffer({
      size: 16,
      usage: S.UNIFORM | S.COPY_DST,
    });
    const samplesBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, sampleBytes),
      usage: S.STORAGE | S.COPY_DST,
    });
    const centroidsBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, cbBytes),
      usage: S.STORAGE | S.COPY_DST,
    });
    const normsBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, normBytes),
      usage: S.STORAGE | S.COPY_DST,
    });
    const sumsBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, sumsBytes),
      usage: S.STORAGE | S.COPY_DST | S.COPY_SRC,
    });
    const countsBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, countsBytes),
      usage: S.STORAGE | S.COPY_DST | S.COPY_SRC,
    });
    const readBuf = device.createBuffer({
      size: Math.max(MIN_BUFFER_BYTES, readBytes),
      usage: S.COPY_DST | S.MAP_READ,
    });

    let iterations = 0;
    try {
      const paramsData = new Uint32Array([nSamples, dim4, words, 0]);
      device.queue.writeBuffer(paramsBuf, 0, paramsData);
      device.queue.writeBuffer(samplesBuf, 0, samples.buffer, samples.byteOffset, sampleBytes);

      const bg = device.createBindGroup({
        layout: kmeansPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 12, resource: { buffer: paramsBuf } },
          { binding: 13, resource: { buffer: samplesBuf } },
          { binding: 14, resource: { buffer: centroidsBuf } },
          { binding: 15, resource: { buffer: normsBuf } },
          { binding: 16, resource: { buffer: sumsBuf } },
          { binding: 17, resource: { buffer: countsBuf } },
        ],
      });

      const runLloydIteration = async (): Promise<void> => {
        for (let w = 0; w < words; w++) {
          const ow = w * dim;
          let normSq = 0;
          for (let d = 0; d < dim; d++) {
            const c = codebook[ow + d];
            normSq += c * c;
          }
          centroidNorms[w] = normSq;
        }

        device.queue.writeBuffer(centroidsBuf, 0, codebook.buffer, codebook.byteOffset, cbBytes);
        device.queue.writeBuffer(
          normsBuf,
          0,
          centroidNorms.buffer,
          centroidNorms.byteOffset,
          normBytes,
        );

        const encoder = device.createCommandEncoder();
        encoder.clearBuffer(sumsBuf, 0, sumsBytes);
        encoder.clearBuffer(countsBuf, 0, countsBytes);

        const pass = encoder.beginComputePass();
        pass.setPipeline(kmeansPipeline);
        pass.setBindGroup(0, bg);
        pass.dispatchWorkgroups(numWorkgroups, 1, 1);
        pass.end();

        encoder.copyBufferToBuffer(sumsBuf, 0, readBuf, 0, sumsBytes);
        encoder.copyBufferToBuffer(countsBuf, 0, readBuf, countsOffset, countsBytes);
        device.queue.submit([encoder.finish()]);

        await readBuf.mapAsync(GPUMapMode.READ, 0, readBytes);
        try {
          const range = readBuf.getMappedRange(0, readBytes);
          const rawSums = new Int32Array(range, 0, totalCbLen);
          const rawCounts = new Uint32Array(range, countsOffset, words);
          for (let i = 0; i < totalCbLen; i++) {
            sumsF64[i] = rawSums[i] * GPU_KMEANS_INV_SCALE;
          }
          for (let w = 0; w < words; w++) {
            countsI32[w] = rawCounts[w];
          }
        } finally {
          readBuf.unmap();
        }
      };

      for (; iterations < maxIterations; iterations++) {
        await runLloydIteration();

        prevCodebook.set(codebook);
        const reduced = reduceKmeansLloydPartials(
          [{ sums: sumsF64, counts: countsI32, changed: 1 }],
          words,
          dim,
          codebook,
        );

        if (reduced.emptyWords.length > 0) {
          const skipWords = new Set<number>(reduced.emptyWords);
          const usedSamples = new Set<number>();
          for (const emptyWord of reduced.emptyWords) {
            const farIdx = findFarthestSampleRow(
              samples,
              nSamples,
              dim,
              codebook,
              words,
              skipWords,
              usedSamples,
            );
            usedSamples.add(farIdx);
            skipWords.delete(emptyWord);
            const srcBase = farIdx * dim;
            codebook.set(samples.subarray(srcBase, srcBase + dim), emptyWord * dim);
          }
        } else {
          let maxMoveSq = 0;
          for (let w = 0; w < words; w++) {
            const ow = w * dim;
            let moveSq = 0;
            for (let d = 0; d < dim; d++) {
              const diff = codebook[ow + d] - prevCodebook[ow + d];
              moveSq += diff * diff;
            }
            if (moveSq > maxMoveSq) maxMoveSq = moveSq;
          }
          if (maxMoveSq <= GPU_KMEANS_CONVERGE_EPS_SQ) {
            break;
          }
        }
      }
    } finally {
      paramsBuf.destroy();
      samplesBuf.destroy();
      centroidsBuf.destroy();
      normsBuf.destroy();
      sumsBuf.destroy();
      countsBuf.destroy();
      readBuf.destroy();
    }

    return { codebook, words, iterations };
  };

  return {
    encodeBatch: (images, codebook, dim, words) =>
      enqueueOp(() => encodeBatch(images, codebook, dim, words)),
    encodeResidentBatch: (entries, codebook, dim, words) =>
      enqueueOp(() => encodeResidentBatch(entries, codebook, dim, words)),
    topK: (vectors, count, dim, requestedK) =>
      enqueueOp(() => topK(vectors, count, dim, requestedK)),
    trainCodebook: (samples, dim, requestedWords, maxIterations, seed) =>
      enqueueOp(() => trainCodebook(samples, dim, requestedWords, maxIterations, seed)),
    dispose() {
      if (disposed) return;
      disposed = true;
      void opChain.finally(destroyCodebook);
    },
  };
}
