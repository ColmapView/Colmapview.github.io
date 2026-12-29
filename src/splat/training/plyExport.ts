import { hasMobileSceneBudget } from '../../paging/policy';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { gaussianPlyLayout } from '../core/gaussianPlyBatch';
import type { Vec3Tuple, WebGpuGaussianCloudBounds } from '../core/gaussianCloudPacking';
import { CORE_BYTES, gaussianBytesForDegree, type KernelContext, shBytesForDegree } from './kernels';
import { createGaussianPlyWriter } from './model';
import type { PlyChunkReply, PlyChunkRequest } from './plyExport.worker';
import { SH_DEGREE, type TrainingShDegree } from './seed';

type GaussianModel = Pick<KernelContext, 'device' | 'params' | 'bands'>;

function resolveExportWorkers(chunkCount: number, mobile: boolean): number {
  const rawThreads = globalThis.navigator?.hardwareConcurrency;
  const hw = Number.isFinite(rawThreads) && rawThreads > 0 ? Math.floor(rawThreads) : 1;
  return Math.min(chunkCount, mobile ? 2 : 6, Math.max(1, hw - 1));
}

/** Pack live ranges into one mapping, with SH immediately after the cores when shDegree > 0. */
export function mapGaussianPlanes(
  { device, params, bands }: GaussianModel,
  staging: GPUBuffer,
  start: number,
  rows: number,
  shDegree: TrainingShDegree = SH_DEGREE,
): Promise<void> {
  const copyBands = shDegree > 0;
  const shBytes = shBytesForDegree(shDegree);
  const rowBytes = copyBands ? gaussianBytesForDegree(shDegree) : CORE_BYTES;
  const encoder = device.createCommandEncoder({ label: 'Read Gaussian parameter planes' });
  const coreBytes = rows * CORE_BYTES;
  encoder.copyBufferToBuffer(params, start * CORE_BYTES, staging, 0, coreBytes);
  if (copyBands) {
    encoder.copyBufferToBuffer(bands, start * shBytes, staging, coreBytes, rows * shBytes);
  }
  device.queue.submit([encoder.finish()]);
  return staging.mapAsync(GPUMapMode.READ, 0, rows * rowBytes);
}

/** Read only the frozen live prefix. The caller retains both parameter buffers. */
export async function exportGaussianPly(
  model: GaussianModel,
  count: number,
  signal: AbortSignal,
  onBounds?: (bounds: WebGpuGaussianCloudBounds) => void,
  shDegree: TrainingShDegree = SH_DEGREE,
): Promise<File> {
  signal.throwIfAborted();
  const copyBands = shDegree > 0;
  const shBytes = shBytesForDegree(shDegree);
  if (
    !Number.isInteger(count)
    || count < 1
    || count * CORE_BYTES > model.params.size
    || (copyBands && count * shBytes > model.bands.size)
  ) {
    throw new Error('Invalid Gaussian count for PLY export.');
  }
  const mobile = hasMobileSceneBudget();
  const rowBytes = copyBands ? gaussianBytesForDegree(shDegree) : CORE_BYTES;
  const chunkBytes = (mobile ? 4 : 16) * 1024 * 1024;
  const chunkRows = Math.max(1, Math.floor(chunkBytes / rowBytes));
  const chunkCount = Math.ceil(count / chunkRows);
  const useWorkers = typeof Worker !== 'undefined';
  const workerCount = useWorkers ? resolveExportWorkers(chunkCount, mobile) : 0;
  const size = Math.min(count, chunkRows) * rowBytes;
  const stagingCount = chunkCount > 1 ? 2 : 1;
  const stagingPool = Array.from({ length: stagingCount }, (_, i) => model.device.createBuffer({
    label: `Gaussian PLY readback ${i}`, size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  }));
  async function read(slot: number, start: number) {
    const rows = Math.min(chunkRows, count - start);
    await mapGaussianPlanes(model, stagingPool[slot], start, rows, shDegree);
    return rows;
  }

  const workers: Worker[] = [];
  const parts = new Array<Blob>(chunkCount);
  const freeBuffers: ArrayBuffer[] = [];
  const idleWorkers: Worker[] = [];
  const inFlight = new Set<Promise<void>>();
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let workerWaiter: PromiseWithResolvers<void> | undefined;
  let firstError: unknown;
  let hasError = false;
  const computeBounds = Boolean(onBounds);

  function wakeWorkerWaiter() {
    workerWaiter?.resolve();
    workerWaiter = undefined;
  }

  function recordError(error: unknown) {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
    wakeWorkerWaiter();
  }

  function dispatchChunk(worker: Worker, index: number, buffer: ArrayBuffer, length: number) {
    const chunk = new Float32Array(buffer, 0, length / 4);
    const { promise, resolve, reject } = Promise.withResolvers<PlyChunkReply>();
    worker.onmessage = ({ data }: MessageEvent<PlyChunkReply>) => resolve(data);
    worker.onerror = event => {
      event.preventDefault();
      reject(new Error(event.message || 'Could not encode Gaussian PLY.'));
    };
    worker.onmessageerror = () => reject(new Error('Could not receive Gaussian PLY.'));
    worker.postMessage({ index, params: chunk, computeBounds, shDegree } satisfies PlyChunkRequest, [buffer]);
    const task = promise.then(
      reply => {
        parts[reply.index] = reply.blob;
        if (reply.bounds) {
          if (reply.bounds[0] < minX) minX = reply.bounds[0];
          if (reply.bounds[1] < minY) minY = reply.bounds[1];
          if (reply.bounds[2] < minZ) minZ = reply.bounds[2];
          if (reply.bounds[3] > maxX) maxX = reply.bounds[3];
          if (reply.bounds[4] > maxY) maxY = reply.bounds[4];
          if (reply.bounds[5] > maxZ) maxZ = reply.bounds[5];
        }
        freeBuffers.push(reply.buffer);
        idleWorkers.push(worker);
        wakeWorkerWaiter();
      },
      error => {
        recordError(error);
      },
    ).finally(() => {
      inFlight.delete(task);
    });
    inFlight.add(task);
  }

  try {
    const mainWriter = useWorkers ? undefined : createGaussianPlyWriter('planar', shDegree);
    // Spawn the worker pool before awaiting chunk 0 mapAsync to overlap startup latency.
    for (let w = 0; w < workerCount; w++) {
      const worker = new Worker(new URL('./plyExport.worker.ts', import.meta.url), { type: 'module', name: 'gaussian-ply' });
      workers.push(worker);
      idleWorkers.push(worker);
    }

    let pendingRead = read(0, 0);
    pendingRead.catch(() => {});
    let offset = 0;
    for (let index = 0; index < chunkCount; index++) {
      const slot = index % stagingCount;
      const rows = await awaitWithAbort(pendingRead, signal);
      signal.throwIfAborted();
      if (hasError) throw firstError;

      const length = rows * rowBytes;
      offset += rows;
      // Double-buffered: issue next GPU readback into the alternate staging buffer
      // BEFORE copying out and unmapping the current buffer.
      if (offset < count) {
        pendingRead = read((index + 1) % stagingCount, offset);
        pendingRead.catch(() => {});
      }

      if (mainWriter) {
        const src = new Float32Array(stagingPool[slot].getMappedRange(0, length));
        const { blob, bounds } = mainWriter.encodeChunk(src, computeBounds);
        stagingPool[slot].unmap();
        parts[index] = blob;
        if (bounds) {
          if (bounds[0] < minX) minX = bounds[0];
          if (bounds[1] < minY) minY = bounds[1];
          if (bounds[2] < minZ) minZ = bounds[2];
          if (bounds[3] > maxX) maxX = bounds[3];
          if (bounds[4] > maxY) maxY = bounds[4];
          if (bounds[5] > maxZ) maxZ = bounds[5];
        }
        continue;
      }

      const buffer = freeBuffers.pop() ?? new ArrayBuffer(size);
      const chunk = new Float32Array(buffer, 0, length / 4);
      const src = new Float32Array(stagingPool[slot].getMappedRange(0, length));
      chunk.set(src);
      stagingPool[slot].unmap();

      while (!idleWorkers.length && !hasError) {
        await awaitWithAbort((workerWaiter ??= Promise.withResolvers<void>()).promise, signal);
        signal.throwIfAborted();
      }
      if (hasError) throw firstError;
      dispatchChunk(idleWorkers.pop()!, index, buffer, length);
    }

    if (inFlight.size) {
      await awaitWithAbort(Promise.all(inFlight), signal);
      signal.throwIfAborted();
    }
    if (hasError) throw firstError;

    if (onBounds && Number.isFinite(minX)) {
      const min: Vec3Tuple = [minX, minY, minZ];
      const max: Vec3Tuple = [maxX, maxY, maxZ];
      const center: Vec3Tuple = [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5];
      const extentSize = Math.max(maxX - minX, maxY - minY, maxZ - minZ);
      onBounds({ min, max, center, size: extentSize });
    }
    const layout = gaussianPlyLayout(shDegree);
    return new File([layout.header(count), ...parts], `trained-${crypto.randomUUID()}.ply`, {
      type: 'application/octet-stream',
    });
  } finally {
    wakeWorkerWaiter();
    for (const worker of workers) worker.terminate();
    for (const s of stagingPool) s.destroy();
  }
}
