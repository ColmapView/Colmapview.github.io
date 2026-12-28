import type { decode as decodeWebp, RawImageData } from '@nktkas/webp';
import { sigmoid } from 'gs-toolbox';
import type { SpatialFile } from '../../paging/spatialFile';
import { anySignal } from '../../utils/abortSignals';
import { IS_LITTLE_ENDIAN } from '../../utils/endianness';
import { gaussianPlyBatch } from '../core/gaussianPlyBatch';
import { readSogTexture, SogBundleError, type SogTexture, type SogTextures } from './sogBundle';
import { WEBGPU_GAUSSIAN_STRIDE_FLOATS } from '../core/gaussianCloudPacking';

const STRIP_BYTES = 1024 * 1024;
const SQRT1_2_OVER_127_5 = 0.7071067811865475 / 127.5;

function writeSmallestThree888(r: number, g: number, b: number, mode: number, out: Float32Array, offset: number) {
  const a = (r - 127.5) * SQRT1_2_OVER_127_5;
  const c = (g - 127.5) * SQRT1_2_OVER_127_5;
  const d = (b - 127.5) * SQRT1_2_OVER_127_5;
  const s = a * a + c * c + d * d;
  if (s <= 1) {
    const largest = Math.sqrt(1 - s);
    switch (mode) {
      case 0: out[offset] = largest; out[offset + 1] = a; out[offset + 2] = c; out[offset + 3] = d; return;
      case 1: out[offset] = a; out[offset + 1] = largest; out[offset + 2] = c; out[offset + 3] = d; return;
      case 2: out[offset] = a; out[offset + 1] = c; out[offset + 2] = largest; out[offset + 3] = d; return;
      case 3: out[offset] = a; out[offset + 1] = c; out[offset + 2] = d; out[offset + 3] = largest; return;
      default: out[offset] = 1; out[offset + 1] = 0; out[offset + 2] = 0; out[offset + 3] = 0; return;
    }
  }
  const inv = 1 / Math.sqrt(s);
  const na = a * inv;
  const nc = c * inv;
  const nd = d * inv;
  switch (mode) {
    case 0: out[offset] = 0; out[offset + 1] = na; out[offset + 2] = nc; out[offset + 3] = nd; break;
    case 1: out[offset] = na; out[offset + 1] = 0; out[offset + 2] = nc; out[offset + 3] = nd; break;
    case 2: out[offset] = na; out[offset + 1] = nc; out[offset + 2] = 0; out[offset + 3] = nd; break;
    case 3: out[offset] = na; out[offset + 1] = nc; out[offset + 2] = nd; out[offset + 3] = 0; break;
    default: out[offset] = 1; out[offset + 1] = 0; out[offset + 2] = 0; out[offset + 3] = 0; break;
  }
}

export interface SogPackedBounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface SogPacker {
  readonly shDegree: number;
  readonly shTotal: number;
  packInto(
    records: Uint8Array,
    dstStart: number,
    gaussianData: Float32Array,
    shData: Float32Array | null,
    bounds: SogPackedBounds,
  ): number;
}

type SogExpandFn = (records: Uint8Array) => Uint8Array<ArrayBuffer>;
const sogPackers = new WeakMap<SogExpandFn, SogPacker>();

export function getSogPacker(
  expand: SogExpandFn | undefined,
): SogPacker | undefined {
  return expand ? sogPackers.get(expand) : undefined;
}

/** V1 uses per-channel ranges; V2 replaces each range with a shared codebook.
 * https://developer.playcanvas.com/user-manual/gaussian-splatting/formats/sog-v2/ */
function range(section: Record<string, unknown>, size: number, label: string) {
  const { mins, maxs } = section;
  if (!Array.isArray(mins) || !Array.isArray(maxs) || mins.length !== size || maxs.length !== size
    || mins.some((min, i) => min > maxs[i] || !Number.isFinite(Math.fround(min)) || !Number.isFinite(Math.fround(maxs[i])))) {
    throw new SogBundleError(`Invalid SOG ${label} range.`);
  }
  return { mins, maxs };
}

function book(section: Record<string, unknown>, label: string) {
  const values = section.codebook;
  if (!Array.isArray(values) || values.length !== 256 || values.some(v => !Number.isFinite(Math.fround(v)))) {
    throw new SogBundleError(`SOG ${label} needs a 256-entry float32 codebook.`);
  }
  return new Float32Array(values);
}

function linearTable(min: number, max: number) {
  return Float32Array.from({ length: 256 }, (_, i) => min + (max - min) * (i / 255));
}

function channelTables(section: Record<string, unknown>, size: number, label: string) {
  const { mins, maxs } = range(section, size, label);
  return mins.map((min, i) => linearTable(min, maxs[i]));
}

function palette(meta: SogTextures) {
  if (!meta.shN) return undefined;
  const { width, height } = meta.images[6];
  const degree = [0, 192, 512, 960].indexOf(width);
  if (degree < 1 || height > 1024 || (meta.shN.bands !== undefined && degree !== meta.shN.bands)) {
    throw new SogBundleError('SOG SH palette dimensions do not match its bands or 16-bit labels.');
  }
  const entries = meta.version === 1 && meta.shN.count === undefined ? 64 * height : meta.shN.count;
  if (typeof entries !== 'number' || !Number.isInteger(entries) || entries < 1 || entries > 64 * height) {
    throw new SogBundleError('Invalid SOG SH palette count.');
  }
  let values: Float32Array;
  if (meta.version === 2) {
    values = book(meta.shN, 'SH');
  } else {
    const { mins, maxs } = meta.shN;
    if (typeof mins !== 'number' || typeof maxs !== 'number' || mins > maxs
      || !Number.isFinite(Math.fround(mins)) || !Number.isFinite(Math.fround(maxs))) {
      throw new SogBundleError('Unsupported SOG v1 SH palette range.');
    }
    values = linearTable(mins, maxs);
  }
  // At most 65,536 entries × 15 coefficients × RGBA8 (<4 MiB).
  return { entries, degree, coeffs: width / 64, values, pixels: new Uint8Array(width * height * 4) };
}

interface SogTables {
  position: ((code: number) => number)[];
  scales: Float32Array[];
  rawScales: Float32Array[];
  colors: Float32Array[];
  alpha: Float32Array;
  rawAlpha: Float32Array;
  sh?: { entries: number; degree: number; coeffs: number; values: Float32Array; pixels: Uint8Array };
}

function positionDecoder(min: number, max: number, count: number) {
  const step = (max - min) / 65535;
  function decode(code: number) {
    const log = min + step * code;
    return Math.sign(log) * Math.expm1(Math.abs(log));
  }
  // The bounds scan, index build and visible pages all use the same 16-bit codes.
  if (count < 65536) return decode;
  const table = new Float32Array(65536);
  for (let i = 0; i < table.length; i++) table[i] = decode(i);
  return (code: number) => table[code];
}

function scaleTable(values: Float32Array) {
  // Validate every possible scale and support radius before any row can be
  // hidden by culling. Precompute raw log-scales once so expandPacked writes
  // directly without per-splat exp/log round-trips.
  const raw = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const linear = Math.exp(values[i]);
    if (!(linear > 0) || !Number.isFinite(Math.fround(4 * linear))) {
      throw new SogBundleError('Invalid SOG scale or support radius.');
    }
    values[i] = linear;
    raw[i] = Math.log(values[i]);
  }
  return { linear: values, raw };
}

function decodeTables(meta: SogTextures): SogTables {
  if (meta.version === 1) {
    for (const [name, section, channels] of [
      ['means', meta.means, 3], ['scales', meta.scales, 3], ['quats', meta.quats, 4], ['sh0', meta.sh0, 4],
    ] as const) {
      const { shape } = section;
      if (shape !== undefined && (!Array.isArray(shape) || shape.length < 2 || shape[0] !== meta.count
        || shape[shape.length - 1] !== channels || shape.slice(1, -1).some(size => size !== 1))) {
        throw new SogBundleError(`Invalid SOG v1 ${name} shape.`);
      }
    }
  }
  const { mins, maxs } = range(meta.means, 3, 'position');
  if (mins.some((min, i) => min < -30 || maxs[i] > 30)) throw new SogBundleError('Invalid SOG log position bounds.');
  if (meta.quats.encoding !== undefined && meta.quats.encoding !== 'quaternion_packed') {
    throw new SogBundleError('Unsupported SOG quaternion encoding.');
  }
  const position = mins.map((min, i) => positionDecoder(min, maxs[i], meta.count));
  let scales: Float32Array[], rawScales: Float32Array[], colors: Float32Array[], alpha: Float32Array;
  if (meta.version === 2) {
    const { linear: scale, raw: rawScale } = scaleTable(book(meta.scales, 'scale'));
    const color = book(meta.sh0, 'colour');
    scales = [scale, scale, scale];
    rawScales = [rawScale, rawScale, rawScale];
    colors = [color, color, color];
    alpha = linearTable(0, 1);
  } else {
    const scalePairs = channelTables(meta.scales, 3, 'scale').map(scaleTable);
    scales = scalePairs.map(pair => pair.linear);
    rawScales = scalePairs.map(pair => pair.raw);
    colors = channelTables(meta.sh0, 4, 'colour');
    alpha = colors[3].map(sigmoid);
  }
  const rawAlpha = Float32Array.from({ length: alpha.length }, (_, i) => {
    const a = alpha[i];
    return a === 0 ? -128 : a === 1 ? 128 : Math.log(a / (1 - a));
  });
  return { position, scales, rawScales, colors, alpha, rawAlpha, sh: palette(meta) };
}

function decodeRgba(decode: typeof decodeWebp, { name, width, height }: SogTexture, bytes: Uint8Array) {
  let image: RawImageData;
  try {
    image = decode(bytes);
  } catch (error) {
    throw new SogBundleError(`${name} failed lossless WebP decoding: ${String(error)}`);
  }
  if (image.width !== width || image.height !== height || image.data.byteLength !== width * height * 4) {
    throw new SogBundleError(`${name} did not decode to a complete RGBA8 frame at its declared size.`);
  }
  return image.data;
}

/** Both decoders expose unpremultiplied samples. A 2D canvas round trip would
 * silently change codebook indices and quaternion components under alpha. */
async function decodeTextureBytes(
  texture: SogTexture,
  bytes: Uint8Array<ArrayBuffer>,
  count: number,
  signal: AbortSignal,
  fallback: typeof decodeWebp | undefined,
  accept: (offset: number, pixels: Uint8Array) => void,
) {
  const { name, width, height } = texture;
  signal.throwIfAborted();
  // VP8L's alpha_is_used is only a hint. Set it on our CRC-checked, private
  // buffer before branching so neither native nor JS decoders replace opacity
  // or quaternion modes with 255.
  if (bytes.byteLength > 24) bytes[24] |= 0x10;
  if (fallback) {
    const data = decodeRgba(fallback, texture, bytes);
    const end = count * 4;
    for (let offset = 0; offset < end; offset += STRIP_BYTES) {
      signal.throwIfAborted();
      accept(offset, data.subarray(offset, Math.min(offset + STRIP_BYTES, end)));
    }
    return;
  }
  const decoder = new ImageDecoder({ type: 'image/webp', data: bytes, transfer: [bytes.buffer], colorSpaceConversion: 'none' });
  const cancel = () => decoder.close();
  signal.addEventListener('abort', cancel, { once: true });
  let image: VideoFrame | undefined;
  try {
    const frame = await decoder.decode({ completeFramesOnly: true });
    image = frame.image;
    signal.throwIfAborted();
    const format = image.format;
    if (!frame.complete || image.codedWidth !== width || image.codedHeight !== height
      || (format !== 'RGBA' && format !== 'RGBX' && format !== 'BGRA' && format !== 'BGRX')) {
      throw new SogBundleError(`${name} did not decode to a complete lossless 8-bit RGB frame at its declared size.`);
    }
    const swap = format === 'BGRA' || format === 'BGRX';
    const opaque = format === 'RGBX' || format === 'BGRX';
    const used = Math.ceil(count / width);
    const stride = width * 4, rows = Math.min(used, Math.floor(STRIP_BYTES / stride));
    const strip = new Uint8Array(rows * stride);
    for (let y = 0; y < used; y += rows) {
      const n = Math.min(rows, used - y);
      const pixels = strip.subarray(0, n * stride);
      const [plane] = await image.copyTo(pixels, {
        rect: { x: 0, y, width, height: n }, layout: [{ offset: 0, stride }],
      });
      signal.throwIfAborted();
      if (plane.offset !== 0 || plane.stride !== stride) throw new SogBundleError(`${name} has an unsupported pixel layout.`);
      if (swap || opaque) for (let i = 0; i < pixels.length; i += 4) {
        if (swap) {
          const b = pixels[i]; pixels[i] = pixels[i + 2]; pixels[i + 2] = b;
        }
        if (opaque) pixels[i + 3] = 255;
      }
      accept(y * stride, pixels.subarray(0, count * 4 - y * stride));
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    image?.close();
    if (!signal.aborted) decoder.close();
  }
}

// Staged columns step by one RGBA pixel; interleaved index records step by
// one whole splat. The same lookup math is used for both representations.
function decodePositions({ position }: SogTables, [low, high]: Uint8Array[], rows: number, step: number) {
  const positions = new Float32Array(3 * rows);
  for (let row = 0, pixel = 0; row < rows; row++, pixel += step) {
    for (let c = 0; c < 3; c++) {
      positions[3 * row + c] = position[c](low[pixel + c] | (high[pixel + c] << 8));
    }
  }
  return positions;
}

function decodeCloud(tables: SogTables, planes: Uint8Array[], rows: number, step: number) {
  const { scales, colors, alpha, sh } = tables;
  const [, , scale, quat, color, labels] = planes;
  const positions = decodePositions(tables, planes, rows, step);
  const sizes = new Float32Array(3 * rows), rotations = new Float32Array(4 * rows), opacities = new Float32Array(rows);
  const sh0 = new Float32Array(3 * rows), shN = sh && new Float32Array(3 * sh.coeffs * rows);
  for (let row = 0, pixel = 0; row < rows; row++, pixel += step) {
    for (let c = 0; c < 3; c++) {
      sizes[3 * row + c] = scales[c][scale[pixel + c]];
      sh0[3 * row + c] = colors[c][color[pixel + c]];
    }
    opacities[row] = alpha[color[pixel + 3]];
    writeSmallestThree888(quat[pixel], quat[pixel + 1], quat[pixel + 2], quat[pixel + 3] - 252, rotations, 4 * row);
    if (sh && shN) {
      const label = labels[pixel] | (labels[pixel + 1] << 8);
      for (let i = 0; i < sh.coeffs; i++) {
        const src = (label * sh.coeffs + i) * 4, dst = (row * sh.coeffs + i) * 3;
        for (let c = 0; c < 3; c++) shN[dst + c] = sh.values[sh.pixels[src + c]];
      }
    }
  }
  return { count: rows, positions, scales: sizes, rotations, opacities, sh0, shN, shDegree: sh?.degree ?? 0 };
}

// Bound only to the lookup tables and stride: the sealed index can release
// the staging file, source textures and column scratch before the first view.
function expandPacked(tables: SogTables, stride: number, records: Uint8Array) {
  const rows = records.byteLength / stride;
  if (!Number.isInteger(rows)) throw new SogBundleError('Incomplete packed SOG row.');
  if (!IS_LITTLE_ENDIAN) {
    const planes = Array.from({ length: stride / 4 }, (_, i) => records.subarray(i * 4));
    return gaussianPlyBatch(decodeCloud(tables, planes, rows, stride)).records;
  }
  const { position, rawScales, colors, rawAlpha, sh } = tables;
  const [posX, posY, posZ] = position;
  const [rsx, rsy, rsz] = rawScales;
  const [c0, c1, c2] = colors;
  const shFloats = sh ? sh.coeffs * 3 : 0;
  const floatsPerRow = 14 + shFloats;
  const out = new Float32Array(rows * floatsPerRow);
  for (let row = 0, base = 0, dst = 0; row < rows; row++, base += stride) {
    // Positions (lo at base+0..2, hi at base+4..6)
    out[dst++] = posX(records[base] | (records[base + 4] << 8));
    out[dst++] = posY(records[base + 1] | (records[base + 5] << 8));
    out[dst++] = posZ(records[base + 2] | (records[base + 6] << 8));
    // SH0 DC (color at base+16..18)
    out[dst++] = c0[records[base + 16]];
    out[dst++] = c1[records[base + 17]];
    out[dst++] = c2[records[base + 18]];
    // Higher-order SH in PLY channel-first order (labels at base+20..21)
    if (sh) {
      const label = records[base + 20] | (records[base + 21] << 8);
      const palBase = label * sh.coeffs * 4;
      const { pixels, values, coeffs } = sh;
      for (let channel = 0; channel < 3; channel++) {
        for (let k = 0; k < coeffs; k++) {
          out[dst++] = values[pixels[palBase + k * 4 + channel]];
        }
      }
    }
    // Raw logit opacity & log scales (no exp/log or sigmoid/logit round-trip)
    out[dst++] = rawAlpha[records[base + 19]];
    out[dst++] = rsx[records[base + 8]];
    out[dst++] = rsy[records[base + 9]];
    out[dst++] = rsz[records[base + 10]];
    // Normalized smallest-three quaternion (quat at base+12..15)
    writeSmallestThree888(records[base + 12], records[base + 13], records[base + 14], records[base + 15] - 252, out, dst);
    dst += 4;
  }
  return new Uint8Array(out.buffer);
}

function packIntoPacked(
  tables: SogTables,
  stride: number,
  records: Uint8Array,
  dstStart: number,
  gaussianData: Float32Array,
  shData: Float32Array | null,
  bounds: SogPackedBounds,
): number {
  const rows = records.byteLength / stride;
  if (!Number.isInteger(rows)) throw new SogBundleError('Incomplete packed SOG row.');
  const { position, scales, colors, alpha, sh } = tables;
  const [posX, posY, posZ] = position;
  const [sxT, syT, szT] = scales;
  const [c0, c1, c2] = colors;
  const shTotal = sh ? sh.coeffs * 3 : 0;
  let minX = bounds.minX;
  let minY = bounds.minY;
  let minZ = bounds.minZ;
  let maxX = bounds.maxX;
  let maxY = bounds.maxY;
  let maxZ = bounds.maxZ;
  for (let row = 0, base = 0; row < rows; row++, base += stride) {
    const i = dstStart + row;
    const out = i * WEBGPU_GAUSSIAN_STRIDE_FLOATS;
    const x = Math.fround(posX(records[base] | (records[base + 4] << 8)));
    const y = Math.fround(posY(records[base + 1] | (records[base + 5] << 8)));
    const z = Math.fround(posZ(records[base + 2] | (records[base + 6] << 8)));
    gaussianData[out + 0] = x;
    gaussianData[out + 1] = y;
    gaussianData[out + 2] = z;
    gaussianData[out + 3] = alpha[records[base + 19]];
    gaussianData[out + 4] = sxT[records[base + 8]];
    gaussianData[out + 5] = syT[records[base + 9]];
    gaussianData[out + 6] = szT[records[base + 10]];
    gaussianData[out + 7] = 0;
    writeSmallestThree888(records[base + 12], records[base + 13], records[base + 14], records[base + 15] - 252, gaussianData, out + 8);
    gaussianData[out + 12] = c0[records[base + 16]];
    gaussianData[out + 13] = c1[records[base + 17]];
    gaussianData[out + 14] = c2[records[base + 18]];
    gaussianData[out + 15] = 0;
    if (sh && shData) {
      const label = records[base + 20] | (records[base + 21] << 8);
      const palBase = label * sh.coeffs * 4;
      const { pixels, values, coeffs } = sh;
      let shBase = i * shTotal;
      for (let k = 0; k < coeffs; k++) {
        const src = palBase + k * 4;
        shData[shBase++] = values[pixels[src]];
        shData[shBase++] = values[pixels[src + 1]];
        shData[shBase++] = values[pixels[src + 2]];
      }
    }
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  bounds.minX = minX;
  bounds.minY = minY;
  bounds.minZ = minZ;
  bounds.maxX = maxX;
  bounds.maxY = maxY;
  bounds.maxZ = maxZ;
  return rows;
}

/** Decode one bounded texture at a time. Only the small, randomly addressed
 * SH palette stays resident; per-Gaussian planes go directly to storage. */
export async function stageSog(meta: SogTextures, storage: SpatialFile, signal: AbortSignal, batchRows: number) {
  const { count, images } = meta;
  const tables = decodeTables(meta);
  const { sh } = tables;
  // Load the JS codec only in workers without native WebP, never to retry a failed decode.
  const fallback = typeof ImageDecoder !== 'undefined' && await ImageDecoder.isTypeSupported('image/webp')
    ? undefined : (await import('@nktkas/webp')).decode;
  const planeBytes = count * 4;
  const maxConcurrency = Math.min(3, images.length);
  const active = new Set<Promise<void>>();
  const abortOnFail = new AbortController();
  const workSignal = anySignal([signal, abortOnFail.signal]);
  let failed = false;
  let firstError: unknown;
  try {
    for (let index = 0; index < images.length; index++) {
      signal.throwIfAborted();
      if (failed) throw firstError;
      while (active.size >= maxConcurrency) {
        await Promise.race(active);
        signal.throwIfAborted();
        if (failed) throw firstError;
      }
      const texture = images[index];
      const bytes = await readSogTexture(texture, workSignal);
      signal.throwIfAborted();
      if (failed) throw firstError;
      const samples = index === 6 ? texture.width * texture.height : count;
      const task = decodeTextureBytes(texture, bytes, samples, workSignal, fallback, (offset, part) => {
        if (index === 6 && sh) { sh.pixels.set(part, offset); return; }
        if (index === 3) for (let i = 3; i < part.length; i += 4) {
          if (part[i] < 252) throw new SogBundleError('Invalid SOG quaternion mode.');
        }
        if (index === 5 && sh) for (let i = 0; i < part.length; i += 4) {
          if ((part[i] | (part[i + 1] << 8)) >= sh.entries) throw new SogBundleError('SOG label is outside the SH palette.');
        }
        storage.write(index * planeBytes + offset, part);
      }).catch((error: unknown) => {
        if (!failed) {
          failed = true;
          firstError = error;
          abortOnFail.abort(error);
        }
      });
      active.add(task);
      void task.finally(() => active.delete(task));
    }
    if (active.size) await Promise.all(active);
    if (failed) throw firstError;
  } finally {
    abortOnFail.abort();
    if (active.size) await Promise.allSettled(active);
  }
  const stride = sh ? 24 : 20;
  const maxBatchRows = Math.min(count, batchRows);
  const words = Array.from({ length: stride / 4 }, () => new Uint32Array(maxBatchRows));
  const planes = words.map(column => new Uint8Array(column.buffer));
  const packedScratch = new Uint32Array(maxBatchRows * words.length);
  const positionsScratch = new Float32Array(3 * maxBatchRows);
  const radiiScratch = new Float32Array(maxBatchRows);
  function readPlanes(first: number, rows: number) {
    for (let i = 0; i < planes.length; i++) {
      const plane = planes[i];
      storage.read(i * planeBytes + 4 * first, rows * 4 === plane.length ? plane : plane.subarray(0, rows * 4));
    }
  }
  const expand = expandPacked.bind(null, tables, stride);
  const shDegree = sh?.degree ?? 0;
  const packer: SogPacker = {
    shDegree,
    shTotal: sh ? sh.coeffs * 3 : 0,
    packInto: packIntoPacked.bind(null, tables, stride),
  };
  sogPackers.set(expand, packer);
  return {
    count, shDegree,
    read(first: number, rows: number) {
      readPlanes(first, rows);
      return decodeCloud(tables, planes, rows, 4);
    },
    packed: {
      stride,
      expand,
      packInto: packer.packInto,
      read(first: number, rows: number) {
        readPlanes(first, rows);
        // Transpose whole RGBA words without conversion or per-row views, reusing batch scratch.
        const packedLen = rows * words.length;
        const packed = packedLen === packedScratch.length ? packedScratch : packedScratch.subarray(0, packedLen);
        for (let i = 0; i < words.length; i++) {
          const column = words[i];
          for (let row = 0, dst = i; row < rows; row++, dst += words.length) packed[dst] = column[row];
        }
        const posLen = 3 * rows;
        const positions = posLen === positionsScratch.length ? positionsScratch : positionsScratch.subarray(0, posLen);
        const [low, high] = planes;
        for (let row = 0, pixel = 0; row < rows; row++, pixel += 4) {
          for (let c = 0; c < 3; c++) {
            positions[3 * row + c] = tables.position[c](low[pixel + c] | (high[pixel + c] << 8));
          }
        }
        const radii = rows === radiiScratch.length ? radiiScratch : radiiScratch.subarray(0, rows);
        const scale = planes[2], [sx, sy, sz] = tables.scales;
        for (let row = 0, pixel = 0; row < rows; row++, pixel += 4) {
          radii[row] = 4 * Math.max(sx[scale[pixel]], sy[scale[pixel + 1]], sz[scale[pixel + 2]]);
        }
        return { positions, radii, records: new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength) };
      },
    },
  };
}
