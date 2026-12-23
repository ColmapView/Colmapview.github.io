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
      if (seeds.buffer instanceof ArrayBuffer && seeds.byteOffset === 0 && seeds.byteLength === seeds.buffer.byteLength) {
        transfer.push(seeds.buffer);
      }
      if (stereoRadii?.buffer instanceof ArrayBuffer && stereoRadii.byteOffset === 0 && stereoRadii.byteLength === stereoRadii.buffer.byteLength) {
        transfer.push(stereoRadii.buffer);
      }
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

const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
const INV_SH_C0 = 1 / SH_C0;

export type GaussianChunkBounds = [minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number];

function axisDelta(logScale: number, logFilter: number): number {
  // Symmetric overflow-safe 0.5 * log(1 + exp(2 * (logFilter - logScale)))
  // avoids exp(-2 * x) overflowing to Infinity for x < -355.
  const d = logFilter - logScale;
  return Math.max(0, d) + 0.5 * Math.log1p(Math.exp(-2 * Math.abs(d)));
}

/** Snapshot each encoded chunk as an immutable Blob before reusing the scratch space. */
export function createGaussianPlyWriter(order: 'interleaved' | 'planar' = 'interleaved') {
  const layout = gaussianPlyLayout(SH_DEGREE);
  const parts: Blob[] = [];
  let body: ArrayBuffer | undefined;
  let count = 0;

  function encode(params: Float32Array, bounds?: GaussianChunkBounds) {
    const rows = params.length / GAUSSIAN_FLOATS;
    if (!rows || !Number.isInteger(rows)) throw new Error('Expected complete, non-empty Gaussian records.');
    const bytes = rows * layout.stride;
    if (!body || body.byteLength < bytes) body = new ArrayBuffer(bytes);
    if (LITTLE_ENDIAN) {
      const out = new Float32Array(body, 0, bytes / 4);
      writeGaussianRecordsFast(params, out, rows, order === 'planar', bounds);
      count += rows;
      return new Uint8Array(body, 0, bytes);
    }
    const view = new DataView(body, 0, bytes);
    writeGaussianRecords(params, view, rows, order === 'planar', bounds);
    count += rows;
    return view;
  }

  return {
    append(params: Float32Array) {
      parts.push(new Blob([encode(params)]));
    },
    encodeChunk(params: Float32Array, computeBounds = false): { blob: Blob; bounds?: GaussianChunkBounds } {
      const bounds: GaussianChunkBounds | undefined = computeBounds
        ? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
        : undefined;
      const blob = new Blob([encode(params, bounds)]);
      return { blob, bounds };
    },
    finish(params: Float32Array) {
      const last = encode(params);
      return new File([layout.header(count), ...parts, last], `trained-${crypto.randomUUID()}.ply`, {
        type: 'application/octet-stream',
      });
    },
  };
}

/** Fast little-endian Float32Array packing path (avoids DataView.setFloat32, closures, and divisions). */
function writeGaussianRecordsFast(
  params: Float32Array, out: Float32Array, rows: number, planar: boolean, bounds?: GaussianChunkBounds,
) {
  const coreStride = planar ? CORE_FLOATS : GAUSSIAN_FLOATS;
  const bandStride = planar ? SH_FLOATS : GAUSSIAN_FLOATS;
  const bandStart = planar ? rows * CORE_FLOATS : CORE_FLOATS;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let o = 0;
  for (let i = 0; i < rows; i++, o += 38) {
    const p = i * coreStride, b = bandStart + i * bandStride;
    const px = params[p], py = params[p + 1], pz = params[p + 2];
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
    out[o] = px;
    out[o + 1] = py;
    out[o + 2] = pz;

    out[o + 3] = (params[p + 12] - 0.5) * INV_SH_C0;
    out[o + 4] = (params[p + 13] - 0.5) * INV_SH_C0;
    out[o + 5] = (params[p + 14] - 0.5) * INV_SH_C0;

    // WGSL stores packed RGB triples (8 x 3 = 24 floats); Graphdeco PLY groups by channel.
    out[o + 6] = params[b];
    out[o + 7] = params[b + 3];
    out[o + 8] = params[b + 6];
    out[o + 9] = params[b + 9];
    out[o + 10] = params[b + 12];
    out[o + 11] = params[b + 15];
    out[o + 12] = params[b + 18];
    out[o + 13] = params[b + 21];

    out[o + 14] = params[b + 1];
    out[o + 15] = params[b + 4];
    out[o + 16] = params[b + 7];
    out[o + 17] = params[b + 10];
    out[o + 18] = params[b + 13];
    out[o + 19] = params[b + 16];
    out[o + 20] = params[b + 19];
    out[o + 21] = params[b + 22];

    out[o + 22] = params[b + 2];
    out[o + 23] = params[b + 5];
    out[o + 24] = params[b + 8];
    out[o + 25] = params[b + 11];
    out[o + 26] = params[b + 14];
    out[o + 27] = params[b + 17];
    out[o + 28] = params[b + 20];
    out[o + 29] = params[b + 23];

    const logit = params[p + 3], filter = params[p + 7];
    const x = params[p + 4], y = params[p + 5], z = params[p + 6];
    if (filter === 0) {
      out[o + 30] = logit;
      out[o + 31] = x;
      out[o + 32] = y;
      out[o + 33] = z;
    } else {
      if (!Number.isFinite(filter) || !Number.isFinite(logit)) throw new Error('Non-finite trained Gaussian attribute.');
      if (filter < 0) throw new Error('Invalid Gaussian mip filter.');
      const logFilter = Math.log(filter);
      const dx = axisDelta(x, logFilter);
      const dy = axisDelta(y, logFilter);
      const dz = axisDelta(z, logFilter);
      const logAlpha = Math.min(logit, 0) - Math.log1p(Math.exp(-Math.abs(logit))) - (dx + dy + dz);
      out[o + 30] = logAlpha === 0 ? logit : logAlpha - Math.log(-Math.expm1(logAlpha));
      out[o + 31] = x + dx;
      out[o + 32] = y + dy;
      out[o + 33] = z + dz;
    }
    const qw = params[p + 8], qx = params[p + 9], qy = params[p + 10], qz = params[p + 11];
    if (!(qw || qx || qy || qz)) {
      throw new Error('Invalid zero Gaussian quaternion.');
    }
    out[o + 34] = qw;
    out[o + 35] = qx;
    out[o + 36] = qy;
    out[o + 37] = qz;

    // Summing 38 Float32 values in Float64 cannot overflow; any NaN/±Infinity taints the sum.
    if (!Number.isFinite(
      out[o] + out[o + 1] + out[o + 2] + out[o + 3] + out[o + 4] + out[o + 5]
      + out[o + 6] + out[o + 7] + out[o + 8] + out[o + 9] + out[o + 10] + out[o + 11]
      + out[o + 12] + out[o + 13] + out[o + 14] + out[o + 15] + out[o + 16] + out[o + 17]
      + out[o + 18] + out[o + 19] + out[o + 20] + out[o + 21] + out[o + 22] + out[o + 23]
      + out[o + 24] + out[o + 25] + out[o + 26] + out[o + 27] + out[o + 28] + out[o + 29]
      + out[o + 30] + out[o + 31] + out[o + 32] + out[o + 33] + out[o + 34] + out[o + 35]
      + out[o + 36] + out[o + 37],
    )) {
      throw new Error('Non-finite trained Gaussian attribute.');
    }
  }
  if (bounds) {
    bounds[0] = minX; bounds[1] = minY; bounds[2] = minZ;
    bounds[3] = maxX; bounds[4] = maxY; bounds[5] = maxZ;
  }
}

/** Bake the world-space mip filter into standard PLY scales and opacity, without an activated cloud. */
function writeGaussianRecords(
  params: Float32Array, view: DataView, rows: number, planar: boolean, bounds?: GaussianChunkBounds,
) {
  const coreStride = planar ? CORE_FLOATS : GAUSSIAN_FLOATS;
  const bandStride = planar ? SH_FLOATS : GAUSSIAN_FLOATS;
  const bandStart = planar ? rows * CORE_FLOATS : CORE_FLOATS;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let offset = 0;
  function put(value: number) {
    if (!Number.isFinite(Math.fround(value))) throw new Error('Non-finite trained Gaussian attribute.');
    view.setFloat32(offset, value, true);
    offset += 4;
  }
  for (let i = 0; i < rows; i++) {
    const p = i * coreStride, b = bandStart + i * bandStride;
    const px = params[p], py = params[p + 1], pz = params[p + 2];
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
    put(px); put(py); put(pz);
    for (let c = 0; c < 3; c++) put((params[p + 12 + c] - 0.5) * INV_SH_C0);
    // WGSL stores packed RGB triples (8 x 3 = 24 floats); Graphdeco PLY groups by channel.
    for (let c = 0; c < 3; c++) {
      for (let k = c; k < SH_FLOATS; k += 3) put(params[b + k]);
    }
    const logit = params[p + 3], filter = params[p + 7];
    const x = params[p + 4], y = params[p + 5], z = params[p + 6];
    if (filter === 0) {
      put(logit); put(x); put(y); put(z);
    } else {
      if (!Number.isFinite(filter) || !Number.isFinite(logit)) throw new Error('Non-finite trained Gaussian attribute.');
      if (filter < 0) throw new Error('Invalid Gaussian mip filter.');
      const logFilter = Math.log(filter);
      const dx = axisDelta(x, logFilter);
      const dy = axisDelta(y, logFilter);
      const dz = axisDelta(z, logFilter);
      const logAlpha = Math.min(logit, 0) - Math.log1p(Math.exp(-Math.abs(logit))) - (dx + dy + dz);
      put(logAlpha === 0 ? logit : logAlpha - Math.log(-Math.expm1(logAlpha)));
      put(x + dx); put(y + dy); put(z + dz);
    }
    if (!(params[p + 8] || params[p + 9] || params[p + 10] || params[p + 11])) {
      throw new Error('Invalid zero Gaussian quaternion.');
    }
    put(params[p + 8]); put(params[p + 9]); put(params[p + 10]); put(params[p + 11]);
  }
  if (bounds) {
    bounds[0] = minX; bounds[1] = minY; bounds[2] = minZ;
    bounds[3] = maxX; bounds[4] = maxY; bounds[5] = maxZ;
  }
}
