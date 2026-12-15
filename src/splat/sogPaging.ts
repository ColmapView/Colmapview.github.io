import type { decode as decodeWebp, RawImageData } from '@nktkas/webp';
import { decodeSmallestThree888, sigmoid } from 'gs-toolbox';
import type { SpatialFile } from '../paging/spatialFile';
import { gaussianPlyBatch } from './gaussianPlyBatch';
import { readSogTexture, SogBundleError, type SogTexture, type SogTextures } from './sogBundle';

const STRIP_BYTES = 1024 * 1024;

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
  colors: Float32Array[];
  alpha: Float32Array;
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
  // hidden by culling. Expansion must also be able to take the logarithm.
  for (let i = 0; i < values.length; i++) {
    values[i] = Math.exp(values[i]);
    if (!(values[i] > 0) || !Number.isFinite(Math.fround(4 * values[i]))) {
      throw new SogBundleError('Invalid SOG scale or support radius.');
    }
  }
  return values;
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
  let scales: Float32Array[], colors: Float32Array[], alpha: Float32Array;
  if (meta.version === 2) {
    const scale = scaleTable(book(meta.scales, 'scale'));
    const color = book(meta.sh0, 'colour');
    scales = [scale, scale, scale];
    colors = [color, color, color];
    alpha = linearTable(0, 1);
  } else {
    scales = channelTables(meta.scales, 3, 'scale').map(scaleTable);
    colors = channelTables(meta.sh0, 4, 'colour');
    alpha = colors[3].map(sigmoid);
  }
  return { position, scales, colors, alpha, sh: palette(meta) };
}

function decodeRgba(decode: typeof decodeWebp, { name, width, height }: SogTexture, bytes: Uint8Array) {
  // VP8L's alpha_is_used is only a hint. Set it on our CRC-checked, private
  // buffer so the decoder never replaces opacity or quaternion modes with 255.
  bytes[24] |= 0x10;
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
async function copyTexture(texture: SogTexture, count: number, signal: AbortSignal, fallback: typeof decodeWebp | undefined,
  accept: (offset: number, pixels: Uint8Array) => void) {
  const { name, width, height } = texture;
  const bytes = await readSogTexture(texture, signal);
  signal.throwIfAborted();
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
    rotations.set(decodeSmallestThree888(quat[pixel], quat[pixel + 1], quat[pixel + 2], quat[pixel + 3] - 252), 4 * row);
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
  const planes = Array.from({ length: stride / 4 }, (_, i) => records.subarray(i * 4));
  return gaussianPlyBatch(decodeCloud(tables, planes, rows, stride)).records;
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
  for (const [index, texture] of images.entries()) {
    const samples = index === 6 ? texture.width * texture.height : count;
    await copyTexture(texture, samples, signal, fallback, (offset, part) => {
      if (index === 6 && sh) { sh.pixels.set(part, offset); return; }
      if (index === 3) for (let i = 3; i < part.length; i += 4) {
        if (part[i] < 252) throw new SogBundleError('Invalid SOG quaternion mode.');
      }
      if (index === 5 && sh) for (let i = 0; i < part.length; i += 4) {
        if ((part[i] | (part[i + 1] << 8)) >= sh.entries) throw new SogBundleError('SOG label is outside the SH palette.');
      }
      storage.write(index * planeBytes + offset, part);
    });
  }
  const stride = sh ? 24 : 20;
  const words = Array.from({ length: stride / 4 }, () => new Uint32Array(Math.min(count, batchRows)));
  const planes = words.map(column => new Uint8Array(column.buffer));
  function readPlanes(first: number, rows: number) {
    for (let i = 0; i < planes.length; i++) {
      const plane = planes[i];
      storage.read(i * planeBytes + 4 * first, rows * 4 === plane.length ? plane : plane.subarray(0, rows * 4));
    }
  }
  return {
    count, shDegree: sh?.degree ?? 0,
    read(first: number, rows: number) {
      readPlanes(first, rows);
      return decodeCloud(tables, planes, rows, 4);
    },
    packed: {
      stride,
      expand: expandPacked.bind(null, tables, stride),
      read(first: number, rows: number) {
        readPlanes(first, rows);
        // Transpose whole RGBA words without conversion or per-row views.
        const packed = new Uint32Array(rows * words.length);
        for (let i = 0; i < words.length; i++) {
          const column = words[i];
          for (let row = 0, dst = i; row < rows; row++, dst += words.length) packed[dst] = column[row];
        }
        const positions = decodePositions(tables, planes, rows, 4);
        const radii = new Float32Array(rows);
        const scale = planes[2], [sx, sy, sz] = tables.scales;
        for (let row = 0, pixel = 0; row < rows; row++, pixel += 4) {
          radii[row] = 4 * Math.max(sx[scale[pixel]], sy[scale[pixel + 1]], sz[scale[pixel + 2]]);
        }
        return { positions, radii, records: new Uint8Array(packed.buffer) };
      },
    },
  };
}
