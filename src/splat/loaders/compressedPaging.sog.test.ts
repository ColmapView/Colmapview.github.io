import { Blob as NodeBlob, Buffer, File as NodeFile } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { zipSync } from 'fflate';
import { loadPLYFromBuffer } from 'gs-toolbox';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { webpHeader } from '../../test/imageHeaders';
import { stubSpatialStorage } from '../../test/spatialStorage';
import { openCompressedSplat } from './compressedPaging';
import { shouldPageCompressedSplat } from './compressedPreflight';
import { getSogPacker } from './sogPaging';
import { createPackedWebGpuGaussianCloud, WEBGPU_GAUSSIAN_STRIDE_FLOATS } from '../core/gaussianCloudPacking';

// A lossless header followed by the raw samples that the test VideoFrame will
// return. Chromium exercises the real WebP decoder on the reference fixture.
function texture(width: number, height: number, pixels: Uint8Array) {
  const bytes = new Uint8Array(26 + pixels.length);
  bytes.set(webpHeader('VP8L', width, height));
  const view = new DataView(bytes.buffer);
  view.setUint32(4, bytes.length - 8, true);
  view.setUint32(16, 5 + pixels.length, true);
  bytes.set(pixels, 25);
  return bytes;
}

function webCodecs(incomplete = false) {
  const state = { frames: 0, peak: 0, decoders: 0 };
  class Decoder {
    static async isTypeSupported(type: string) { return type === 'image/webp'; }
    bytes: Uint8Array;
    constructor({ data, colorSpaceConversion }: ImageDecoderInit) {
      expect(colorSpaceConversion).toBe('none');
      this.bytes = data as Uint8Array;
      state.decoders++;
    }
    close() { state.decoders--; }
    async decode() {
      const bits = new DataView(this.bytes.buffer, this.bytes.byteOffset).getUint32(21, true);
      expect(this.bytes[24] & 0x10).toBe(0x10);
      const width = 1 + (bits & 0x3fff), height = 1 + ((bits >>> 14) & 0x3fff);
      const data = this.bytes.subarray(25, -1);
      state.frames++;
      state.peak = Math.max(state.peak, state.frames);
      return { complete: !incomplete, image: {
        format: 'BGRA', codedWidth: width, codedHeight: height,
        close() { state.frames--; },
        async copyTo(dest: Uint8Array, { rect }: { rect: DOMRectInit }) {
          const start = rect.y! * width * 4;
          expect(dest.length).toBeLessThanOrEqual(1024 * 1024);
          for (let i = 0; i < dest.length; i += 4) {
            dest[i] = data[start + i + 2]; dest[i + 1] = data[start + i + 1];
            dest[i + 2] = data[start + i]; dest[i + 3] = data[start + i + 3];
          }
          return [{ offset: 0, stride: width * 4 }];
        },
      } };
    }
  }
  vi.stubGlobal('ImageDecoder', Decoder);
  return state;
}

const codebook = Array.from({ length: 256 }, (_, i) => i / 64 - 2);
interface SceneOptions {
  legacy?: boolean;
  sh?: boolean;
  deflated?: boolean;
  invalidMode?: boolean;
  labelCount?: number;
  width?: number;
  height?: number;
  count?: number;
  scaleBook?: readonly number[];
  replace?: Record<string, Uint8Array>;
}
function scene({ legacy, sh, deflated, invalidMode, labelCount = 258, width = 4, height = 1,
  count = 3, scaleBook = codebook, replace }: SceneOptions = {}) {
  const means = { files: ['lo.webp', 'hi.webp'], mins: [-Math.log(2), 0, 0], maxs: [0, Math.log(3), 0] };
  const meta = {
    ...(legacy ? {} : { version: 2, count }),
    means: { ...means, ...(legacy ? { shape: [count, 3] } : {}) },
    scales: { files: ['scale.webp'], ...(legacy ? { mins: [-3, -2, -1], maxs: [-1, 0, 1] } : { codebook: scaleBook }) },
    quats: { files: ['q.webp'] },
    sh0: { files: ['color.webp'], ...(legacy ? { mins: [-1, -1, -1, -4], maxs: [1, 1, 1, 4] } : { codebook }) },
    ...(sh ? { shN: { files: ['palette.webp', 'labels.webp'], ...(legacy
      ? { mins: -2, maxs: 2, shape: [count, 9] } : { count: labelCount, bands: 1, codebook }) } } : {}),
  };
  const pixels = (...bytes: number[]) => texture(width, height, new Uint8Array([...bytes, 0, 0, 0, 0]));
  const palette = new Uint8Array(192 * 5 * 4);
  palette.set([2, 5, 8, 255, 11, 14, 17, 255, 20, 23, 26, 255], 257 * 3 * 4);
  return zipSync({
    'meta.json': new TextEncoder().encode(JSON.stringify(meta)),
    'lo.webp': pixels(0, 255, 0, 255, 12, 45, 0, 255, 255, 0, 0, 255),
    'hi.webp': pixels(0, 255, 0, 255, 103, 9, 0, 255, 255, 0, 0, 255),
    'scale.webp': pixels(10, 20, 30, 255, 1, 2, 3, 255, 4, 5, 6, 255),
    'q.webp': pixels(128, 128, 128, 252, 128, 128, 128, invalidMode ? 0 : 253, 128, 128, 128, 254),
    'color.webp': pixels(11, 29, 63, 64, 47, 101, 113, 0, 129, 169, 203, 255),
    ...(sh ? { 'palette.webp': texture(192, 5, palette), 'labels.webp': pixels(1, 1, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255) } : {}),
    ...replace,
  }, { level: deflated ? 6 : 0 });
}
const file = (options?: SceneOptions) => new File([scene(options)], 'scene.sog');

beforeEach(() => { vi.stubGlobal('Blob', NodeBlob); vi.stubGlobal('File', NodeFile); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('SOG paging', () => {
  it.each([
    { legacy: false, sh: true, deflated: true }, { legacy: true, sh: true, deflated: false },
    { legacy: false, sh: false, deflated: false }, { legacy: true, sh: false, deflated: true },
  ])('preserves sample bytes, coordinates, opacity, quaternions and SH ($legacy, $sh, $deflated)', async options => {
    const disk = stubSpatialStorage({ maxTransferBytes: 7 });
    const codecs = webCodecs();
    const input = file(options);
    vi.spyOn(input, 'arrayBuffer').mockRejectedValue(new Error('Do not buffer the whole ZIP'));
    expect(await shouldPageCompressedSplat(input)).toBe(false);
    const source = await openCompressedSplat(input, new AbortController().signal);
    const { packed } = source;
    let batch, compact;
    try {
      expect(codecs.frames).toBe(0);
      expect(codecs.decoders).toBe(0);
      expect(codecs.peak).toBeGreaterThanOrEqual(1);
      expect(codecs.peak).toBeLessThanOrEqual(3);
      if (!packed) throw new Error('Missing packed SOG batches');
      batch = (await source.batches()[Symbol.asyncIterator]().next()).value;
      compact = (await packed.batches()[Symbol.asyncIterator]().next()).value;
      expect(compact.positions).toEqual(batch.positions);
      expect(compact.radii).toEqual(batch.radii);
      const ply = new Blob([source.header(source.count), new Uint8Array(batch.records)]);
      const cloud = loadPLYFromBuffer(await ply.arrayBuffer());
      expect(cloud.count).toBe(3);
      expect(cloud.positions.slice(0, 3)).toEqual(new Float32Array([-1, 2, 0]));
      expect(cloud.positions[3]).toBeCloseTo(-Math.expm1(Math.log(2) * (1 - (103 * 256 + 12) / 65535)), 6);
      expect(cloud.scales[0]).toBeCloseTo(Math.exp(options.legacy ? -3 + 20 / 255 : codebook[10]), 6);
      expect(batch.radii[0]).toBeCloseTo(4 * cloud.scales[2], 6);
      for (let i = 0; i < 3; i++) expect(cloud.rotations[i * 4 + i]).toBeGreaterThan(0.999);
      for (const [c, value] of [11, 29, 63].entries()) {
        expect(cloud.sh0[c]).toBeCloseTo(options.legacy ? -1 + value * 2 / 255 : codebook[value], 6);
      }
      expect(cloud.opacities[0]).toBeCloseTo(options.legacy ? 1 / (1 + Math.exp(4 - 8 * 64 / 255)) : 64 / 255, 6);
      if (!options.legacy) expect([...cloud.opacities.slice(1)]).toEqual([0, 1]);
      expect(cloud.shDegree).toBe(options.sh ? 1 : 0);
      if (options.sh) for (let i = 0; i < 9; i++) {
        const code = 2 + 3 * i;
        expect(cloud.shN?.[i]).toBeCloseTo(options.legacy ? -2 + 4 * code / 255 : codebook[code], 6);
      }
    } finally { await source.dispose(); }
    expect(disk.openHandles).toBe(0);
    expect(disk.files.size).toBe(0);
    // The spatial index keeps only the expansion function after staging is released.
    const { expand } = packed;
    expect(expand(compact.records)).toEqual(batch.records);
    // Direct SOG -> packed WebGPU buffers matches the decoded PLY packed layout exactly.
    const packer = getSogPacker(expand);
    expect(packer).toBeDefined();
    const ply = new Blob([source.header(source.count), new Uint8Array(batch.records)]);
    const expected = createPackedWebGpuGaussianCloud(loadPLYFromBuffer(await ply.arrayBuffer()));
    const gaussianData = new Float32Array(source.count * WEBGPU_GAUSSIAN_STRIDE_FLOATS);
    const shData = packer!.shTotal > 0 ? new Float32Array(source.count * packer!.shTotal) : null;
    const bounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    expect(packer!.packInto(compact.records, 0, gaussianData, shData, bounds)).toBe(source.count);
    for (let i = 0; i < gaussianData.length; i++) {
      expect(gaussianData[i]).toBeCloseTo(expected.gaussianData[i], 5);
    }
    if (expected.shData) {
      expect(shData).not.toBeNull();
      for (let i = 0; i < expected.shData.length; i++) {
        expect(shData![i]).toBeCloseTo(expected.shData[i], 5);
      }
    } else {
      expect(shData).toBeNull();
    }
    expect([bounds.minX, bounds.minY, bounds.minZ]).toEqual(expected.bounds.min);
    expect([bounds.maxX, bounds.maxY, bounds.maxZ]).toEqual(expected.bounds.max);
  });

  it('reads the same ordinal from every staged plane after a batch boundary and drops only padding', async () => {
    stubSpatialStorage(); webCodecs();
    const width = 1024, height = 9, count = 8193;
    const replace: Record<string, Uint8Array> = {};
    for (const name of ['lo', 'hi', 'scale', 'q', 'color', 'labels']) {
      const samples = new Uint8Array(width * height * 4);
      if (name === 'q') {
        samples.fill(128);
        for (let i = 3; i < count * 4; i += 4) samples[i] = 252;
      }
      const final = name === 'q' ? [128, 128, 128, 255] : name === 'labels' ? [1, 1, 0, 255] : [3, 5, 7, 13];
      samples.set(final, (count - 1) * 4);
      replace[`${name}.webp`] = texture(width, height, samples);
    }
    const source = await openCompressedSplat(file({ width, height, count, sh: true, replace }), new AbortController().signal);
    try {
      let last, rows = 0;
      for await (const batch of source.batches()) { rows += batch.positions.length / 3; last = batch; }
      expect(rows).toBe(count);
      if (!last) throw new Error('No SOG rows');
      const ply = new Blob([source.header(last.positions.length / 3), new Uint8Array(last.records)]);
      const cloud = loadPLYFromBuffer(await ply.arrayBuffer());
      expect(cloud.positions.at(-3)).toBeCloseTo(-Math.expm1(Math.log(2) * (1 - 3 / 255)), 6);
      expect(cloud.scales.at(-1)).toBeCloseTo(Math.exp(codebook[7]), 6);
      expect(cloud.rotations.at(-1)).toBeGreaterThan(0.999);
      expect(cloud.sh0.at(-2)).toBeCloseTo(codebook[5], 6);
      expect(cloud.shN?.at(-1)).toBeCloseTo(codebook[26], 6);
      expect(cloud.opacities.at(-1)).toBeCloseTo(13 / 255, 6);
    } finally { await source.dispose(); }
  });

  it('keeps the small reference bundle eager but pages a tiny file with a large count or aggregate texture footprint', async () => {
    const fixture = readFileSync('e2e/fixtures/splats/sog-scene.sog');
    expect(await shouldPageCompressedSplat(new File([fixture], 'torus.sog'))).toBe(false);
    expect(await shouldPageCompressedSplat(file({ width: 2000, height: 2000, count: 1_000_000 }))).toBe(true);
    expect(await shouldPageCompressedSplat(file({ width: 1100, height: 1100, count: 1_210_000 }))).toBe(true);
  });

  it.each([
    ['inconsistent dimensions', { replace: { 'color.webp': texture(2, 2, new Uint8Array(16)) } }, /dimensions/],
    ['lossy WebP', { replace: { 'q.webp': webpHeader('VP8', 4, 1) } }, /lossless/],
    ['oversized decoded image', { width: 8192, height: 8192, count: 20_000_000 }, /texture budget/],
    ['short lookup table', { scaleBook: [0, 1] }, /codebook/],
    ['oversized palette count', { sh: true, labelCount: 500 }, /palette count/],
  ] as const)('rejects %s before any native image allocation', async (_label, options, reason) => {
    const disk = stubSpatialStorage(), codecs = webCodecs();
    await expect(openCompressedSplat(file(options), new AbortController().signal)).rejects.toThrow(reason);
    expect(codecs.peak).toBe(0);
    expect(disk.files.size).toBe(0);
  });

  it.each([
    ['bad mode', { invalidMode: true }, /quaternion mode/],
    ['out-of-range label', { sh: true, labelCount: 257 }, /outside the SH palette/],
    ['incomplete native frame', {}, /complete lossless/],
  ] as const)('discards all staged planes and closes the current frame on %s', async (label, options, reason) => {
    const disk = stubSpatialStorage(), codecs = webCodecs(label === 'incomplete native frame');
    await expect(openCompressedSplat(file(options), new AbortController().signal)).rejects.toThrow(reason);
    expect(codecs.frames).toBe(0);
    expect(codecs.decoders).toBe(0);
    expect(codecs.peak).toBeGreaterThanOrEqual(1);
    expect(codecs.peak).toBeLessThanOrEqual(3);
    expect(disk.files.size).toBe(0);
  });

  describe('lossless WebP without native decoding', () => {
    // The 4×1 color and quaternion samples from scene(), encoded with
    // libwebp's lossless + exact options to preserve RGB even at alpha zero.
    const colors = Buffer.from('UklGRjoAAABXRUJQVlA4TC0AAAAvAwAAEB+gkG0EGE/kbF4hAZnS3bCIQIBMaTLgg0CAkCbdmQCQ+cw/mhPR/wAA', 'base64');
    const quats = Buffer.from('UklGRiYAAABXRUJQVlA4TBkAAAAvAwAAEB8wgAM4gEKCRP5fNgT6AGhORP8DAA==', 'base64');
    const lossless = (replace?: Record<string, Uint8Array>) => file({ deflated: true, replace: {
      'lo.webp': colors, 'hi.webp': colors, 'scale.webp': colors, 'q.webp': quats, 'color.webp': colors, ...replace,
    } });

    beforeEach(() => { vi.stubGlobal('ImageDecoder', undefined); });

    // A real 256×416 lossless WebP plane of (128,128,128,252), including padding.
    const uniform = Buffer.from('UklGRioAAABXRUJQVlA4TB4AAAAv/8BnEAdQwAIWsPwBAkmb9c+//RH9T+7//b//BgA=', 'base64');
    const phoneScene = () => file({ count: 65_537, replace: {
      'lo.webp': uniform, 'hi.webp': uniform, 'scale.webp': uniform, 'q.webp': uniform, 'color.webp': uniform,
    } });

    it('pages a small download beyond one mobile page without OPFS, dropping only texture padding', async () => {
      vi.stubGlobal('navigator', { userAgent: 'iPhone' });
      const input = phoneScene();
      expect(await shouldPageCompressedSplat(input)).toBe(true);
      const source = await openCompressedSplat(input, new AbortController().signal);
      try {
        let rows = 0, last;
        for await (const batch of source.batches()) { rows += batch.positions.length / 3; last = batch; }
        expect(rows).toBe(65_537);
        if (!last) throw new Error('No SOG rows');
        const ply = new Blob([source.header(last.positions.length / 3), new Uint8Array(last.records)]);
        const cloud = loadPLYFromBuffer(await ply.arrayBuffer());
        expect(cloud.opacities.at(-1)).toBeCloseTo(252 / 255, 6);
        expect(cloud.rotations.at(-4)).toBeGreaterThan(0.999);
      } finally { await source.dispose(); }
    });

    it('requires browser storage when the columns together exceed the budget, even if each texture fits', async () => {
      vi.stubGlobal('navigator', { userAgent: 'iPhone' });
      const input = phoneScene(), signal = new AbortController().signal;
      const budget = 65_537 * 5 * 4 - 1;
      await expect(openCompressedSplat(input, signal, budget)).rejects.toThrow(/HTTPS.*storage.*OPFS/);
      const disk = stubSpatialStorage();
      const source = await openCompressedSplat(input, signal, budget);
      try {
        const { value: batch } = await source.batches()[Symbol.asyncIterator]().next();
        expect(batch.positions[0]).toBeCloseTo(-Math.expm1(Math.log(2) * (1 - 128 / 255)), 6);
        expect(disk.reads).toBeGreaterThan(0);
      } finally { await source.dispose(); }
      expect(disk.files.size).toBe(0);
    });

    it('handles an initial storage denial without bypassing cancellation or sample validation', async () => {
      const getDirectory = vi.fn(async () => { throw new DOMException('Storage blocked', 'SecurityError'); });
      vi.stubGlobal('navigator', { userAgent: 'iPhone', storage: { getDirectory } });
      const controller = new AbortController();
      const source = await openCompressedSplat(lossless(), controller.signal);
      try {
        expect(getDirectory).toHaveBeenCalled();
        const { value: batch } = await source.batches()[Symbol.asyncIterator]().next();
        expect(batch.positions[0]).toBeCloseTo(-Math.expm1(Math.log(2) * (1 - 11 / 255)), 6);
        controller.abort();
        await expect(source.packed!.batches()[Symbol.asyncIterator]().next()).rejects.toMatchObject({ name: 'AbortError' });
      } finally { await source.dispose(); }
      await expect(openCompressedSplat(lossless({ 'q.webp': colors }), new AbortController().signal))
        .rejects.toThrow(/quaternion mode/);
    });

    it('does not retry a partially staged OPFS file in memory', async () => {
      const disk = stubSpatialStorage({ quotaBytes: 24 });
      await expect(openCompressedSplat(lossless(), new AbortController().signal)).rejects.toThrow(/storage/i);
      expect(disk.openHandles).toBe(0);
      expect(disk.files.size).toBe(0);
    });

    it.each(['missing', 'without WebP'])('preserves straight RGBA and excludes padding with ImageDecoder %s', async capability => {
      if (capability === 'without WebP') vi.stubGlobal('ImageDecoder', class { static async isTypeSupported() { return false; } });
      const disk = stubSpatialStorage({ maxTransferBytes: 7 });
      const color = Buffer.from(colors);
      color[24] &= ~0x10; // Clear the optional VP8L alpha hint without changing the encoded samples.
      const source = await openCompressedSplat(lossless({ 'color.webp': color }), new AbortController().signal);
      try {
        const { value: batch } = await source.batches()[Symbol.asyncIterator]().next();
        const ply = new Blob([source.header(source.count), new Uint8Array(batch.records)]);
        const cloud = loadPLYFromBuffer(await ply.arrayBuffer());
        expect(cloud.count).toBe(3);
        expect(cloud.sh0).toEqual(new Float32Array([11, 29, 63, 47, 101, 113, 129, 169, 203].map(code => codebook[code])));
        expect(cloud.opacities[0]).toBeCloseTo(64 / 255, 6);
        expect([...cloud.opacities.slice(1)]).toEqual([0, 1]);
        for (let i = 0; i < 3; i++) expect(cloud.rotations[i * 4 + i]).toBeGreaterThan(0.999);
      } finally { await source.dispose(); }
      expect(disk.files.size).toBe(0);
    });

    it.each([
      ['an empty VP8L payload', { 'color.webp': texture(4, 1, new Uint8Array()) }, /color\.webp.*lossless WebP/],
      ['an invalid quaternion mode', { 'q.webp': colors }, /quaternion mode/],
    ] as const)('discards staged data on %s', async (_label, replace, reason) => {
      const disk = stubSpatialStorage();
      await expect(openCompressedSplat(lossless(replace), new AbortController().signal)).rejects.toThrow(reason);
      expect(disk.openHandles).toBe(0);
      expect(disk.files.size).toBe(0);
    });
  });

  it('checks ZIP CRC over the payload, not just the advertised texture dimensions', async () => {
    const disk = stubSpatialStorage(), codecs = webCodecs();
    const bytes = scene();
    const riff = bytes.findIndex((b, i) => b === 82 && bytes[i + 1] === 73 && bytes[i + 2] === 70 && bytes[i + 3] === 70);
    bytes[riff + 25] ^= 1;
    const input = new File([bytes], 'broken.sog');
    await expect(shouldPageCompressedSplat(input)).rejects.toThrow(/CRC/);
    await expect(openCompressedSplat(input, new AbortController().signal)).rejects.toThrow(/CRC/);
    expect(codecs.peak).toBe(0);
    expect(disk.files.size).toBe(0);
  });
});
