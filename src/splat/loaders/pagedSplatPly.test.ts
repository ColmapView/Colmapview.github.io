import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { loadPLYFromBuffer, SH_C0 } from 'gs-toolbox';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyPlyFile } from '../../parsers/plyPointCloud';
import { gaussianPlyLayout } from '../core/gaussianPlyBatch';
import { classifyPagedSplat, classifyTrainedPly, PagedSplatSource, shouldPageSplat } from './pagedSplat';
import { openPlySplat } from './pagedSplatPly';
import { readGaussianPlyHeader } from './readGaussianPlyHeader';

const File = NodeFile as unknown as typeof globalThis.File;
const FLOATS = ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2',
  'rot_0', 'rot_1', 'rot_2', 'rot_3'];

function standardHeader(count: number) {
  return ['ply', 'format binary_little_endian 1.0', `element vertex ${count}`,
    ...FLOATS.map(name => `property float ${name}`), 'end_header', ''].join('\n');
}

function packedHeader(count: number, sh: 'inline' | 'separate' | 'none', colorPrefix?: '' | 'color_') {
  const bounds = ['min_x', 'min_y', 'min_z', 'max_x', 'max_y', 'max_z', 'min_scale_x', 'min_scale_y', 'min_scale_z',
    'max_scale_x', 'max_scale_y', 'max_scale_z'];
  if (colorPrefix !== undefined) {
    for (const bound of ['min', 'max']) for (const channel of 'rgb') bounds.push(`${bound}_${colorPrefix}${channel}`);
  }
  return ['ply', 'format binary_little_endian 1.0', `element chunk ${Math.ceil(count / 256)}`,
    ...bounds.map(name => `property float ${name}`), `element vertex ${count}`,
    ...['position', 'rotation', 'scale', 'color'].map(name => `property uint packed_${name}`),
    ...(sh === 'separate' ? [`element sh ${count}`] : []),
    ...(sh === 'none' ? [] : Array.from({ length: 9 }, (_, i) => `property uchar f_rest_${i}`)),
    'end_header', ''].join('\n');
}

/** No backing store or whole-file arrayBuffer(): synthesize requested windows only. */
function virtualPly(header: string, bodyBytes: number) {
  const prefix = new TextEncoder().encode(header);
  const size = prefix.byteLength + bodyBytes;
  const reads: [number, number][] = [];
  const file = {
    name: 'virtual.ply', size,
    slice(start = 0, end = size) {
      if (start < 0 || end > size || end - start > 2 * 1024 * 1024) throw new Error('Oversized PLY read');
      reads.push([start, end]);
      const bytes = new Uint8Array(end - start);
      if (start === 0) bytes.set(prefix);
      else new DataView(bytes.buffer).setFloat32(0, (start - prefix.length) / 56, true);
      return new NodeBlob([bytes]);
    },
  } as unknown as File;
  return { file, reads };
}

describe('resident desktop Gaussian PLY', () => {
  const limits = { maxBufferSize: 512 * 1024 * 1024, maxStorageBufferBindingSize: 512 * 1024 * 1024 };
  function desktop(adapter: unknown = { limits }, hints = {}) {
    const requestAdapter = vi.fn().mockResolvedValue(adapter);
    vi.stubGlobal('navigator', { platform: 'Win32', deviceMemory: 8, hardwareConcurrency: 16, gpu: { requestAdapter }, ...hints });
    return requestAdapter;
  }
  function sh2(count: number) {
    const layout = gaussianPlyLayout(2);
    return virtualPly(new TextDecoder().decode(layout.header(count)), count * layout.stride);
  }
  afterEach(() => { vi.unstubAllGlobals(); });

  it.each([1_707_211, 1_850_000])('admits all %i SH2 rows at the exact storage binding limit', async count => {
    const request = desktop({ limits: { ...limits, maxStorageBufferBindingSize: count * 96 } });
    const { file, reads } = sh2(count);
    expect(shouldPageSplat(file)).toBe(true);
    expect(await classifyPlyFile(file)).toBe('gaussian-splat');
    expect(await classifyPagedSplat(file)).toBe(false);
    expect(shouldPageSplat(file)).toBe(false);
    expect(await classifyPagedSplat(file)).toBe(false);
    expect(reads).toHaveLength(1);
    expect(reads[0][1]).toBeLessThanOrEqual(65536);
    expect(request).toHaveBeenCalledOnce();
  });

  it.each([false, true])('classifies trained SH2 without reading the export or probing a new adapter (fallback=%s)', async fallback => {
    const request = desktop();
    const count = 1_850_000;
    const { file, reads } = sh2(count);
    const trainingAdapter = { limits: { ...limits, maxStorageBufferBindingSize: count * 96 }, isFallbackAdapter: fallback };
    expect(classifyTrainedPly(file, count, 2, trainingAdapter)).toBe(fallback);
    expect(shouldPageSplat(file)).toBe(fallback);
    expect(await classifyPagedSplat(file)).toBe(fallback);
    expect(reads).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });

  it('uses the actual SH0 vertex count, not the size of extra PLY properties, for the packed binding', async () => {
    const count = 2_200_000;
    const header = standardHeader(count).replace('end_header', 'property float nx\nproperty float ny\nproperty float nz\nend_header');
    for (const margin of [-4, 0]) {
      desktop({ limits: { ...limits, maxStorageBufferBindingSize: count * 64 + margin } });
      expect(await classifyPagedSplat(virtualPly(header, count * 68).file)).toBe(margin < 0);
    }
  });

  it.each([
    ['insufficient SH binding', { limits: { ...limits, maxStorageBufferBindingSize: 1_707_211 * 96 - 4 } }],
    ['insufficient buffer size', { limits: { ...limits, maxBufferSize: 1_707_211 * 96 - 4 } }],
    ['unknown binding size', { limits: { maxBufferSize: limits.maxBufferSize } }],
    ['fallback adapter', { limits, isFallbackAdapter: true }],
    ['fallback adapter info', { limits, info: { isFallbackAdapter: true } }],
    ['software adapter', { limits, info: { architecture: 'SwiftShader' } }],
    ['no adapter', null],
  ] as const)('keeps the original available for paging with %s', async (_, adapter) => {
    desktop(adapter);
    const { file } = sh2(1_707_211);
    expect(await classifyPagedSplat(file)).toBe(true);
    expect(shouldPageSplat(file)).toBe(true);
  });

  it.each([{ userAgent: 'Android Mobile' }, { deviceMemory: 4 }])('keeps mobile and constrained hardware paged (%o)', async hints => {
    const request = desktop({ limits }, hints);
    expect(await classifyPagedSplat(sh2(1_707_211).file)).toBe(true);
    expect(request).not.toHaveBeenCalled();
  });

  it('bounds host memory even when the adapter supports very large buffers', async () => {
    const request = desktop();
    // The original is smaller than the trained SH2 model but the additional
    // packed Gaussian array pushes peak host memory over the ceiling.
    const count = 4_800_000;
    expect(await classifyPagedSplat(virtualPly(standardHeader(count), count * 56).file)).toBe(true);
    const huge = virtualPly(standardHeader(80_000_000), 80_000_000 * 56);
    expect(await classifyPagedSplat(huge.file)).toBe(true);
    expect(huge.reads).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });

  it('does not promote packed, unsupported or misaligned layouts on a large adapter', async () => {
    const request = desktop();
    const count = 1_300_000;
    const header = standardHeader(count);
    for (const text of [
      header.replace('little_endian', 'big_endian'),
      header.replace('rot_1', 'other'),
      header.replace('element vertex', 'comment é\nelement vertex'),
      header.replace('element vertex', `comment ${'a'.repeat(8192)}\nelement vertex`),
    ]) {
      expect(await classifyPagedSplat(virtualPly(text, count * 56).file)).toBe(true);
    }
    const packed = virtualPly(packedHeader(count, 'none'), Math.ceil(count / 256) * 48 + count * 16);
    expect(await classifyPagedSplat(packed.file)).toBe(true);
    expect(request).not.toHaveBeenCalled();
  });

  it('cancels a pending adapter probe without poisoning the next selection of the same file', async () => {
    const started = Promise.withResolvers<void>(), adapter = Promise.withResolvers<null>();
    const request = desktop();
    request.mockImplementationOnce(() => { started.resolve(); return adapter.promise; });
    const cancel = new AbortController();
    const { file } = sh2(1_707_211);
    const first = classifyPagedSplat(file, cancel.signal);
    await started.promise;
    cancel.abort();
    try {
      await expect(first).rejects.toMatchObject({ name: 'AbortError' });
      expect(shouldPageSplat(file)).toBe(true);
      expect(await classifyPagedSplat(file)).toBe(false);
      expect(shouldPageSplat(file)).toBe(false);
    } finally { adapter.resolve(null); }
  });
});

describe('bounded Gaussian PLY input', () => {
  it('streams whole records from a >4 GiB file and stops at an aborted window', async () => {
    const count = 80_000_000;
    const { file, reads } = virtualPly(standardHeader(count), 56 * count);
    const cancel = new AbortController();
    const source = await openPlySplat(file, cancel.signal);
    expect(source.count).toBe(count);
    const iterator = source.batches()[Symbol.asyncIterator]();
    const first = await iterator.next();
    const second = await iterator.next();
    expect(first.done).toBe(false);
    expect(second.value.positions[0]).toBe(first.value.records.length / 56);
    expect(second.value.records.length % 56).toBe(0);
    expect(reads[2][0]).toBe(reads[1][1]);
    cancel.abort();
    await expect(iterator.next()).rejects.toMatchObject({ name: 'AbortError' });
    expect(reads).toHaveLength(3);
    await source.dispose();
  });

  it.each([1_100_000, 1_300_000])('uses decoded size before admitting a small packed PLY (%i rows)', async count => {
    const { file, reads } = virtualPly(packedHeader(count, 'none'), Math.ceil(count / 256) * 48 + count * 16);
    expect(shouldPageSplat(file)).toBe(false);
    const large = count === 1_300_000;
    expect(await classifyPagedSplat(file)).toBe(large);
    expect(shouldPageSplat(file)).toBe(large);
    expect(await classifyPagedSplat(file)).toBe(large);
    expect(reads).toHaveLength(1);
    expect(reads[0][1]).toBeLessThanOrEqual(65536);
  });

  it('blocks even a tiny truncated SH3 tile before either eager renderer can allocate from its header', async () => {
    const coefficients = Array.from({ length: 45 }, (_, i) => `property float f_rest_${i}`).join('\n');
    const header = standardHeader(5_000_000).replace('end_header', `${coefficients}\nend_header`);
    const { file, reads } = virtualPly(header, 236);
    expect(await classifyPagedSplat(file)).toBe(true);
    expect(shouldPageSplat(file)).toBe(true);
    const source = new PagedSplatSource(file, vi.fn());
    await expect(source.read([], 1)).rejects.toThrow(/Truncated/);
    expect(reads).toEqual([[0, file.size]]);
    source.dispose();
  });

  it('keeps valid small ASCII Gaussian inputs on their original renderer', async () => {
    const header = standardHeader(1).replace('binary_little_endian', 'ascii');
    const file = new File([header, '1 2 3 0 0 0 0 -1 -1 -1 1 0 0 0'], 'small.ply');
    expect(await classifyPagedSplat(file)).toBe(false);
    await expect(openPlySplat(file, new AbortController().signal)).rejects.toThrow(/little_endian/);
  });

  it('accounts for trailing SHARP camera metadata without including it in Gaussian records', async () => {
    const metadata = [
      'element extrinsic 16', 'property float extrinsic', 'element intrinsic 9', 'property float intrinsic',
      'element image_size 2', 'property uint image_size', 'element frame 2', 'property int frame',
      'element disparity 2', 'property float disparity', 'element color_space 1', 'property uchar color_space',
      'element version 3', 'property uchar version', 'end_header',
    ].join('\n');
    const header = (count: number) => standardHeader(count).replace('end_header', metadata);
    const count = 1_179_648;
    expect(await classifyPagedSplat(virtualPly(header(count), count * 56 + 128).file)).toBe(false);
    const row = new Float32Array([1, 2, 3, 0, 0, 0, 0, -1, -1, -1, 1, 0, 0, 0]);
    const file = new File([header(1), row, new Uint8Array(128).fill(255)], 'sharp.ply');
    const source = await openPlySplat(file, new AbortController().signal);
    const records = [];
    for await (const batch of source.batches()) records.push(batch.records);
    expect(records).toEqual([new Uint8Array(row.buffer)]);
    expect(new TextDecoder().decode(source.header(1))).not.toContain('extrinsic');
    await source.dispose();
    await expect(readGaussianPlyHeader(file.slice(0, -1))).rejects.toThrow(/Truncated/);
  });

  it.each([['inline', ''], ['separate', 'color_'], ['inline', undefined]] as const)(
    'uses the correct %s SH and chunk palette (%s) across batch boundaries', async (sh, prefix) => {
    const count = 8193;
    const width = prefix === undefined ? 12 : 18;
    const table = new Float32Array(Math.ceil(count / 256) * width);
    for (let i = 0; i < table.length / width; i++) {
      table.set([i, 0, 0, i, 0, 0, -6, -5, -4, -6, -5, -4], i * width);
      if (width === 18) table.set([0.125, 0.25, 0.375, 0.5 + i / 256, 0.75, 0.875], i * width + 12);
    }
    const body = new Uint8Array(count * 25);
    const data = new DataView(body.buffer);
    for (let i = 0; i < count; i++) {
      const at = i * (sh === 'inline' ? 25 : 16);
      data.setUint32(at + 4, (512 << 20) | (512 << 10) | 512, true);
      data.setUint32(at + 12, 0xff8040ff, true);
      const offset = sh === 'inline' ? at + 16 : count * 16 + i * 9;
      body.set([0, 1, 2, 126, 127, 128, 253, 254, 255], offset);
    }
    const file = new File([packedHeader(count, sh, prefix), table, body], 'packed.ply');
    const source = await openPlySplat(file, new AbortController().signal);
    let processed = 0;
    for await (const batch of source.batches()) {
      const rows = batch.positions.length / 3;
      expect(batch.positions[0]).toBe(Math.floor(processed / 256));
      processed += rows;
      if (processed !== count) continue;
      const { buffer, byteOffset } = batch.records;
      if (!(buffer instanceof ArrayBuffer)) throw new Error('Expected an owned PLY batch');
      const last = new Uint8Array(buffer, byteOffset + (rows - 1) * source.stride, source.stride);
      const page = new NodeBlob([source.header(1), last]);
      const cloud = loadPLYFromBuffer(await page.arrayBuffer());
      expect([...cloud.positions]).toEqual([32, 0, 0]);
      const expected = width === 18 ? [0.625, 0.25 + 0.5 * 128 / 255, 0.375 + 0.5 * 64 / 255] : [1, 128 / 255, 64 / 255];
      expected.forEach((color, i) => expect(cloud.sh0[i] * SH_C0 + 0.5).toBeCloseTo(color, 6));
      expect(cloud.opacities[0]).toBe(1);
      expect(cloud.scales[2]).toBeCloseTo(Math.exp(-4));
      expect(cloud.shDegree).toBe(1);
      expect([...cloud.shN!]).toEqual([0, 126, 253, 1, 127, 254, 2, 128, 255].map(byte => Math.fround(byte * (8 / 255) - 4)));
    }
    expect(processed).toBe(count);
    await source.dispose();
  });

  it('refuses corrupt, ambiguous or unsupported Gaussian layouts before allocating any rows', async () => {
    const header = standardHeader(1);
    const body = new Uint8Array(56);
    const signal = new AbortController().signal;
    for (const [bad, reason] of [
      [header.replace('little_endian', 'big_endian'), /little_endian/],
      [header.replace('vertex 1', 'vertex 9007199254740993'), /element/],
      [header.replace('float y', 'float x'), /property/],
      [header.replace('float z', 'list uchar int z'), /property/],
      [header.replace('rot_2', 'f_rest_0'), /spherical harmonics/],
      [header.replace('f_dc_2', 'unused'), /f_dc_2/],
    ] as const) {
      await expect(openPlySplat(new File([bad, body], 'bad.ply'), signal)).rejects.toThrow(reason);
    }
    await expect(readGaussianPlyHeader(new File([header, body.subarray(1)], 'truncated.ply'))).rejects.toThrow(/Truncated/);
    await expect(readGaussianPlyHeader(new File([header, body, 'x'], 'trailing.ply'))).rejects.toThrow(/trailing/);
  });
});
