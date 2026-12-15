import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { CORE_BYTES, GAUSSIAN_BYTES, type KernelContext, SH_BYTES } from './kernels';
import type { PlyChunk } from './plyExport.worker';

const CHUNK_ROWS = Math.floor((8 * 1024 * 1024) / GAUSSIAN_BYTES);

type GaussianModel = Pick<KernelContext, 'device' | 'params' | 'bands'>;

/** Pack both live ranges into one mapping, with SH immediately after the cores. */
export function mapGaussianPlanes(
  { device, params, bands }: GaussianModel, staging: GPUBuffer, start: number, rows: number,
): Promise<void> {
  const encoder = device.createCommandEncoder({ label: 'Read Gaussian parameter planes' });
  const coreBytes = rows * CORE_BYTES;
  encoder.copyBufferToBuffer(params, start * CORE_BYTES, staging, 0, coreBytes);
  encoder.copyBufferToBuffer(bands, start * SH_BYTES, staging, coreBytes, rows * SH_BYTES);
  device.queue.submit([encoder.finish()]);
  return staging.mapAsync(GPUMapMode.READ, 0, rows * GAUSSIAN_BYTES);
}

/** Read only the frozen live prefix. The caller retains both parameter buffers. */
export async function exportGaussianPly(model: GaussianModel, count: number, signal: AbortSignal): Promise<File> {
  signal.throwIfAborted();
  if (!Number.isInteger(count) || count < 1 || count * CORE_BYTES > model.params.size || count * SH_BYTES > model.bands.size) {
    throw new Error('Invalid Gaussian count for PLY export.');
  }
  const size = Math.min(count, CHUNK_ROWS) * GAUSSIAN_BYTES;
  const staging = model.device.createBuffer({
    label: 'Gaussian PLY readback', size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  async function read(start: number) {
    const rows = Math.min(CHUNK_ROWS, count - start);
    await mapGaussianPlanes(model, staging, start, rows);
    return rows;
  }

  let worker: Worker | undefined;
  try {
    let rows = await awaitWithAbort(read(0), signal);
    signal.throwIfAborted();
    worker = new Worker(new URL('./plyExport.worker.ts', import.meta.url), { type: 'module', name: 'gaussian-ply' });
    // WebGPU mapped ranges cannot be transferred. Recycle one transferable
    // buffer, overlapping the next map with encoding of the current chunk.
    let buffer = new ArrayBuffer(size);
    let offset = 0;
    for (;;) {
      const length = rows * GAUSSIAN_BYTES;
      const chunk = new Float32Array(buffer, 0, length / 4);
      chunk.set(new Float32Array(staging.getMappedRange(0, length)));
      staging.unmap();
      offset += rows;
      const final = offset === count;
      const { promise, resolve, reject } = Promise.withResolvers<ArrayBuffer | File>();
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = event => {
        event.preventDefault();
        reject(new Error(event.message || 'Could not encode Gaussian PLY.'));
      };
      worker.onmessageerror = () => reject(new Error('Could not receive Gaussian PLY.'));
      worker.postMessage({ params: chunk, final } satisfies PlyChunk, [buffer]);
      const [reply, next] = await awaitWithAbort(Promise.all([promise, final ? 0 : read(offset)]), signal);
      signal.throwIfAborted();
      if (reply instanceof File) return reply;
      buffer = reply;
      rows = next;
    }
  } finally {
    worker?.terminate();
    staging.destroy();
  }
}
