import { SH_C0 } from 'gs-toolbox';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { IS_LITTLE_ENDIAN } from '../../utils/endianness';
import { gaussianPlyLayout } from '../core/gaussianPlyBatch';
import { CORE_FLOATS, seedGaussians, type SeedRequest, SH_DEGREE, shFloatsForDegree, type TrainingShDegree } from './seed';

export { seedGaussians };

/** Only transfer inputs owned by this training run; callers can otherwise reuse them. */
export async function seedGaussiansAsync(
  seeds: Float32Array, extent: number, signal: AbortSignal, stereoRadii?: Float32Array, consume = false,
  sceneCenter?: readonly [number, number, number],
  shellCount?: number,
): Promise<Float32Array<ArrayBuffer>> {
  signal.throwIfAborted();
  if (seeds.length <= 4096 * 6 || typeof Worker === 'undefined') {
    return seedGaussians(seeds, extent, stereoRadii, sceneCenter, shellCount);
  }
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
    worker.postMessage({ seeds, extent, stereoRadii, sceneCenter, shellCount } satisfies SeedRequest, transfer);
    return await awaitWithAbort(promise, signal);
  } finally {
    worker.terminate();
  }
}

export function encodeGaussianPly(params: Float32Array): File {
  return createGaussianPlyWriter().finish(params);
}

const INV_SH_C0 = 1 / SH_C0;

export type GaussianChunkBounds = [minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number];

function axisDelta(logScale: number, logFilter: number): number {
  // Symmetric overflow-safe 0.5 * log(1 + exp(2 * (logFilter - logScale)))
  // avoids exp(-2 * x) overflowing to Infinity for x < -355.
  const d = logFilter - logScale;
  return Math.max(0, d) + 0.5 * Math.log1p(Math.exp(-2 * Math.abs(d)));
}

/** Snapshot each encoded chunk as an immutable Blob before reusing the scratch space. */
export function createGaussianPlyWriter(
  order: 'interleaved' | 'planar' = 'interleaved',
  shDegree: TrainingShDegree = SH_DEGREE,
) {
  const layout = gaussianPlyLayout(shDegree);
  const planar = order === 'planar';
  const rowFloats = CORE_FLOATS + shFloatsForDegree(shDegree);
  const inputRowFloats = planar && shDegree === 0 ? CORE_FLOATS : rowFloats;
  const parts: Blob[] = [];
  let body: ArrayBuffer | undefined;
  let count = 0;

  function encode(params: Float32Array, bounds?: GaussianChunkBounds) {
    const rows = params.length / inputRowFloats;
    if (!rows || !Number.isInteger(rows)) throw new Error('Expected complete, non-empty Gaussian records.');
    const bytes = rows * layout.stride;
    if (!body || body.byteLength < bytes) body = new ArrayBuffer(bytes);
    if (IS_LITTLE_ENDIAN) {
      const out = new Float32Array(body, 0, bytes / 4);
      writeGaussianRecordsFast(params, out, rows, planar, shDegree, bounds);
      count += rows;
      return new Uint8Array(body, 0, bytes);
    }
    const view = new DataView(body, 0, bytes);
    writeGaussianRecords(params, view, rows, planar, shDegree, bounds);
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
  params: Float32Array,
  out: Float32Array,
  rows: number,
  planar: boolean,
  shDegree: TrainingShDegree,
  bounds?: GaussianChunkBounds,
) {
  const shFloats = shFloatsForDegree(shDegree);
  const rowFloats = CORE_FLOATS + shFloats;
  const coreStride = planar ? CORE_FLOATS : rowFloats;
  const bandStride = planar ? shFloats : rowFloats;
  const bandStart = planar ? rows * CORE_FLOATS : CORE_FLOATS;
  const shCoeffs = (shDegree + 1) ** 2 - 1;
  const shOutFloats = shCoeffs * 3;
  const outFloats = 14 + shOutFloats;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let o = 0;
  for (let i = 0; i < rows; i++, o += outFloats) {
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

    // WGSL stores packed RGB triples (up to 8 x 3 = 24 floats); Graphdeco PLY groups by channel.
    let dst = o + 6;
    if (shDegree === 3) {
      for (let c = 0; c < 3; c++) {
        for (let k = 0; k < 15; k++) out[dst++] = params[b + k * 3 + c];
      }
    } else if (shDegree === 2) {
      out[dst] = params[b];
      out[dst + 1] = params[b + 3];
      out[dst + 2] = params[b + 6];
      out[dst + 3] = params[b + 9];
      out[dst + 4] = params[b + 12];
      out[dst + 5] = params[b + 15];
      out[dst + 6] = params[b + 18];
      out[dst + 7] = params[b + 21];

      out[dst + 8] = params[b + 1];
      out[dst + 9] = params[b + 4];
      out[dst + 10] = params[b + 7];
      out[dst + 11] = params[b + 10];
      out[dst + 12] = params[b + 13];
      out[dst + 13] = params[b + 16];
      out[dst + 14] = params[b + 19];
      out[dst + 15] = params[b + 22];

      out[dst + 16] = params[b + 2];
      out[dst + 17] = params[b + 5];
      out[dst + 18] = params[b + 8];
      out[dst + 19] = params[b + 11];
      out[dst + 20] = params[b + 14];
      out[dst + 21] = params[b + 17];
      out[dst + 22] = params[b + 20];
      out[dst + 23] = params[b + 23];
      dst += 24;
    } else if (shDegree === 1) {
      out[dst] = params[b];
      out[dst + 1] = params[b + 3];
      out[dst + 2] = params[b + 6];
      out[dst + 3] = params[b + 1];
      out[dst + 4] = params[b + 4];
      out[dst + 5] = params[b + 7];
      out[dst + 6] = params[b + 2];
      out[dst + 7] = params[b + 5];
      out[dst + 8] = params[b + 8];
      dst += 9;
    }

    const logit = params[p + 3], filter = params[p + 7];
    const x = params[p + 4], y = params[p + 5], z = params[p + 6];
    if (filter === 0) {
      out[dst] = logit;
      out[dst + 1] = x;
      out[dst + 2] = y;
      out[dst + 3] = z;
    } else {
      if (!Number.isFinite(filter) || !Number.isFinite(logit)) throw new Error('Non-finite trained Gaussian attribute.');
      if (filter < 0) throw new Error('Invalid Gaussian mip filter.');
      const logFilter = Math.log(filter);
      const dx = axisDelta(x, logFilter);
      const dy = axisDelta(y, logFilter);
      const dz = axisDelta(z, logFilter);
      const logAlpha = Math.min(logit, 0) - Math.log1p(Math.exp(-Math.abs(logit))) - (dx + dy + dz);
      out[dst] = logAlpha === 0 ? logit : logAlpha - Math.log(-Math.expm1(logAlpha));
      out[dst + 1] = x + dx;
      out[dst + 2] = y + dy;
      out[dst + 3] = z + dz;
    }
    const qw = params[p + 8], qx = params[p + 9], qy = params[p + 10], qz = params[p + 11];
    if (!(qw || qx || qy || qz)) {
      throw new Error('Invalid zero Gaussian quaternion.');
    }
    out[dst + 4] = qw;
    out[dst + 5] = qx;
    out[dst + 6] = qy;
    out[dst + 7] = qz;

    // Summing up to 38 Float32 values in Float64 cannot overflow; any NaN/±Infinity taints the sum.
    let finiteSum = 0;
    for (let f = 0; f < outFloats; f++) finiteSum += out[o + f];
    if (!Number.isFinite(finiteSum)) {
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
  params: Float32Array,
  view: DataView,
  rows: number,
  planar: boolean,
  shDegree: TrainingShDegree,
  bounds?: GaussianChunkBounds,
) {
  const shFloats = shFloatsForDegree(shDegree);
  const rowFloats = CORE_FLOATS + shFloats;
  const coreStride = planar ? CORE_FLOATS : rowFloats;
  const bandStride = planar ? shFloats : rowFloats;
  const bandStart = planar ? rows * CORE_FLOATS : CORE_FLOATS;
  const shCoeffs = (shDegree + 1) ** 2 - 1;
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
    // WGSL stores packed RGB triples (up to 8 x 3 = 24 floats); Graphdeco PLY groups by channel.
    if (shCoeffs > 0) {
      for (let c = 0; c < 3; c++) {
        for (let k = 0; k < shCoeffs; k++) put(params[b + k * 3 + c]);
      }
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
