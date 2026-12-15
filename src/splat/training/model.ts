import { SH_C0 } from 'gs-toolbox';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { gaussianPlyLayout } from '../gaussianPlyBatch';
import { CORE_FLOATS, GAUSSIAN_FLOATS, seedGaussians, type SeedRequest, SH_DEGREE, SH_FLOATS } from './seed';

export { seedGaussians };

/** Only transfer inputs owned by this training run; callers can otherwise reuse them. */
export async function seedGaussiansAsync(
  seeds: Float32Array, extent: number, signal: AbortSignal, stereoRadii?: Float32Array, consume = false,
): Promise<Float32Array<ArrayBuffer>> {
  signal.throwIfAborted();
  if (seeds.length <= 4096 * 6 || typeof Worker === 'undefined') return seedGaussians(seeds, extent, stereoRadii);
  const worker = new Worker(new URL('./seed.worker.ts', import.meta.url), { type: 'module', name: 'gaussian-seeds' });
  try {
    const { promise, resolve, reject } = Promise.withResolvers<Float32Array<ArrayBuffer>>();
    worker.onmessage = ({ data }) => resolve(data);
    worker.onerror = event => reject(new Error(event.message || 'Could not initialize Gaussians.'));
    worker.onmessageerror = () => reject(new Error('Could not receive Gaussian seeds.'));
    const transfer: Transferable[] = [];
    if (consume) {
      if (seeds.buffer instanceof ArrayBuffer) transfer.push(seeds.buffer);
      if (stereoRadii?.buffer instanceof ArrayBuffer) transfer.push(stereoRadii.buffer);
    }
    worker.postMessage({ seeds, extent, stereoRadii } satisfies SeedRequest, transfer);
    return await awaitWithAbort(promise, signal);
  } finally {
    worker.terminate();
  }
}

export function encodeGaussianPly(params: Float32Array): File {
  return createGaussianPlyWriter().finish(params);
}

/** Snapshot each encoded chunk as an immutable Blob before reusing the scratch space. */
export function createGaussianPlyWriter(order: 'interleaved' | 'planar' = 'interleaved') {
  const layout = gaussianPlyLayout(SH_DEGREE);
  const parts: Blob[] = [];
  let body: ArrayBuffer | undefined;
  let count = 0;

  function encode(params: Float32Array) {
    const rows = params.length / GAUSSIAN_FLOATS;
    if (!rows || !Number.isInteger(rows)) throw new Error('Expected complete, non-empty Gaussian records.');
    const bytes = rows * layout.stride;
    if (!body || body.byteLength < bytes) body = new ArrayBuffer(bytes);
    const view = new DataView(body, 0, bytes);
    writeGaussianRecords(params, view, rows, order === 'planar');
    count += rows;
    return view;
  }

  return {
    append(params: Float32Array) {
      parts.push(new Blob([encode(params)]));
    },
    finish(params: Float32Array) {
      const last = encode(params);
      return new File([layout.header(count), ...parts, last], `trained-${crypto.randomUUID()}.ply`, {
        type: 'application/octet-stream',
      });
    },
  };
}

/** Bake the world-space mip filter into standard PLY scales and opacity, without an activated cloud. */
function writeGaussianRecords(params: Float32Array, view: DataView, rows: number, planar: boolean) {
  const coreStride = planar ? CORE_FLOATS : GAUSSIAN_FLOATS;
  const bandStride = planar ? SH_FLOATS : GAUSSIAN_FLOATS;
  const bandStart = planar ? rows * CORE_FLOATS : CORE_FLOATS;
  let offset = 0;
  function put(value: number) {
    if (!Number.isFinite(Math.fround(value))) throw new Error('Non-finite trained Gaussian attribute.');
    view.setFloat32(offset, value, true);
    offset += 4;
  }
  for (let i = 0; i < rows; i++) {
    const p = i * coreStride, b = bandStart + i * bandStride;
    put(params[p]); put(params[p + 1]); put(params[p + 2]);
    for (let c = 0; c < 3; c++) put((params[p + 12 + c] - 0.5) / SH_C0);
    // WGSL stores one RGB vector per basis; Graphdeco PLY groups by channel.
    for (let c = 0; c < 3; c++) {
      for (let k = c; k < SH_FLOATS; k += 4) put(params[b + k]);
    }
    const logit = params[p + 3], filter = params[p + 7];
    const x = params[p + 4], y = params[p + 5], z = params[p + 6];
    if (filter === 0) {
      put(logit); put(x); put(y); put(z);
    } else {
      if (!Number.isFinite(filter) || !Number.isFinite(logit)) throw new Error('Non-finite trained Gaussian attribute.');
      if (filter < 0) throw new Error('Invalid Gaussian mip filter.');
      // log(sqrt(s² + f²) / s) per axis. Compensate alpha by the inverse
      // volume ratio in log space, even for nearly opaque or very faint splats.
      const f2 = filter * filter;
      const dx = 0.5 * Math.log1p(f2 * Math.exp(-2 * x));
      const dy = 0.5 * Math.log1p(f2 * Math.exp(-2 * y));
      const dz = 0.5 * Math.log1p(f2 * Math.exp(-2 * z));
      const logAlpha = Math.min(logit, 0) - Math.log1p(Math.exp(-Math.abs(logit))) - (dx + dy + dz);
      put(logAlpha - Math.log(-Math.expm1(logAlpha)));
      put(x + dx); put(y + dy); put(z + dz);
    }
    if (!(params[p + 8] || params[p + 9] || params[p + 10] || params[p + 11])) {
      throw new Error('Invalid zero Gaussian quaternion.');
    }
    put(params[p + 8]); put(params[p + 9]); put(params[p + 10]); put(params[p + 11]);
  }
}
