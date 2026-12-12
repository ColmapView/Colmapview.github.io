import { decodeSmallestThree888, sigmoid } from 'gs-toolbox';
import { sceneBudget } from '../paging/policy';
import type { SpatialFile } from '../paging/spatialFile';
import { openSogTextures, readSogTexture, SogBundleError, type SogTexture, type SogTextures } from './sogBundle';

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

function decodeTables(meta: SogTextures) {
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
  const positionSteps = mins.map((min, i) => (maxs[i] - min) / 65535);
  let scales: Float32Array[], colors: Float32Array[], alpha: Float32Array;
  if (meta.version === 2) {
    const scale = book(meta.scales, 'scale').map(Math.exp);
    const color = book(meta.sh0, 'colour');
    scales = [scale, scale, scale];
    colors = [color, color, color];
    alpha = linearTable(0, 1);
  } else {
    scales = channelTables(meta.scales, 3, 'scale').map(values => values.map(Math.exp));
    colors = channelTables(meta.sh0, 4, 'colour');
    alpha = colors[3].map(sigmoid);
  }
  return { mins, positionSteps, scales, colors, alpha, sh: palette(meta) };
}

/** WebCodecs exposes the native, unpremultiplied frame. A 2D canvas round trip
 * would silently change codebook indices and quaternion components under alpha. */
async function copyTexture(texture: SogTexture, count: number, signal: AbortSignal, accept: (offset: number, pixels: Uint8Array) => void) {
  const { name, width, height } = texture;
  const bytes = await readSogTexture(texture, signal);
  signal.throwIfAborted();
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

/** Decode one bounded texture at a time. Only the small, randomly addressed
 * SH palette stays resident; per-Gaussian planes go directly to OPFS. */
export async function stageSog(file: File, storage: SpatialFile, signal: AbortSignal, batchRows: number) {
  const meta = await openSogTextures(file, sceneBudget().cacheBytes, signal);
  const { count, images } = meta;
  const { mins, positionSteps, scales, colors, alpha, sh } = decodeTables(meta);
  if (typeof ImageDecoder === 'undefined' || !await ImageDecoder.isTypeSupported('image/webp')) {
    throw new SogBundleError('Large SOG files require WebCodecs lossless WebP image decoding in a worker.');
  }
  const planeBytes = count * 4;
  for (const [index, texture] of images.entries()) {
    const samples = index === 6 ? texture.width * texture.height : count;
    await copyTexture(texture, samples, signal, (offset, part) => {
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
  const planes = Array.from({ length: sh ? 6 : 5 }, () => new Uint8Array(4 * Math.min(count, batchRows)));
  return {
    count, shDegree: sh?.degree ?? 0,
    read(first: number, rows: number) {
      for (let i = 0; i < planes.length; i++) storage.read(i * planeBytes + 4 * first, planes[i].subarray(0, rows * 4));
      const [low, high, scale, quat, color, labels] = planes;
      const positions = new Float32Array(3 * rows), sizes = new Float32Array(3 * rows);
      const rotations = new Float32Array(4 * rows), opacities = new Float32Array(rows);
      const sh0 = new Float32Array(3 * rows), shN = sh && new Float32Array(3 * sh.coeffs * rows);
      for (let row = 0; row < rows; row++) {
        const pixel = row * 4;
        for (let c = 0; c < 3; c++) {
          const code = low[pixel + c] | (high[pixel + c] << 8);
          const log = mins[c] + positionSteps[c] * code;
          positions[3 * row + c] = Math.sign(log) * Math.expm1(Math.abs(log));
          sizes[3 * row + c] = scales[c][scale[pixel + c]];
          sh0[3 * row + c] = colors[c][color[pixel + c]];
        }
        opacities[row] = alpha[color[pixel + 3]];
        rotations.set(decodeSmallestThree888(quat[pixel], quat[pixel + 1], quat[pixel + 2], quat[pixel + 3] - 252), pixel);
        if (sh && shN) {
          const label = labels[pixel] | (labels[pixel + 1] << 8);
          for (let i = 0; i < sh.coeffs; i++) {
            const src = (label * sh.coeffs + i) * 4, dst = (row * sh.coeffs + i) * 3;
            for (let c = 0; c < 3; c++) shN[dst + c] = sh.values[sh.pixels[src + c]];
          }
        }
      }
      return { count: rows, positions, scales: sizes, rotations, opacities, sh0, shN, shDegree: sh?.degree ?? 0 };
    },
  };
}
