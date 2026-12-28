import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { DecompressionStream, ReadableStream } from 'node:stream/web';
import { gzipSync } from 'node:zlib';
import { loadPLYFromBuffer, parsePLYHeader } from 'gs-toolbox';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubSpatialStorage } from '../../test/spatialStorage';
import { classifyPagedSplat, PagedSplatSource, shouldPageSplat } from './pagedSplat';
import { openPagedSplatIndex, type PagedSplatIndex } from './pagedSplatIndex';
import type { PagedSplatRequest, PagedSplatResponse } from './pagedSplatProtocol';

const MIB = 1024 * 1024;
const budget = { cacheBytes: 65536, splatLimit: 4 };

beforeEach(() => {
  vi.stubGlobal('File', NodeFile);
  vi.stubGlobal('ReadableStream', ReadableStream);
  vi.stubGlobal('DecompressionStream', DecompressionStream);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function view(center = 0, limit = 20) {
  return { clip: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -center, 0, 0, 1], limit };
}

async function pageBytes(index: PagedSplatIndex, center: number) {
  const result = await index.read(view(center));
  if (result.type !== 'page' || !result.page) throw new Error('Expected a visible PLY page');
  return result.page.arrayBuffer();
}

// UTF-8 comment, CRLF, unaligned double, arbitrary label, and full degree-1 SH.
function mixedPly(centers: number[]) {
  const floats = ['y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2', ...Array.from({ length: 9 }, (_, i) => `f_rest_${i}`),
    'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
  const header = ['ply', 'format binary_little_endian 1.0', 'comment é end_header', `element vertex ${centers.length}`,
    'property uchar label', 'property double x', ...floats.map(name => `property float ${name}`), 'end_header', ''].join('\r\n');
  const rows = centers.map((x, i) => {
    const row = new DataView(new ArrayBuffer(9 + 4 * floats.length));
    row.setUint8(0, 41 + i);
    row.setFloat64(1, x, true);
    const values = [0, 0, 0.25, 0.5, 0.75, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, -10, -10, Math.log(0.1), 1, 0, 0, 0];
    values.forEach((v, j) => row.setFloat32(9 + 4 * j, v, true));
    return new Uint8Array(row.buffer);
  });
  return { file: new File([header, ...rows], 'mixed.ply'), rows };
}

function spzFile(extraBytes = 0) {
  const data = new Uint8Array(16 + 19 * 4 + extraBytes);
  data.set([0x4e, 0x47, 0x53, 0x50, 2, 0, 0, 0, 4]); // NGSP v2, SH0, integer positions.
  for (let i = 0; i < 4; i++) data[16 + i * 9] = i * 4;
  data.fill(255, 52, 56);
  data.fill(128, 56, 68);
  data.fill(128, 80, 92);
  return new File([new Uint8Array(gzipSync(data))], 'tiny.spz');
}

describe('Gaussian paging policy and worker ownership', () => {
  it('pages by actual file size and format but never attempts to decode a byte-less placeholder', async () => {
    expect(shouldPageSplat({ name: 'scene.PLY', size: 64 * MIB })).toBe(true);
    expect(shouldPageSplat({ name: 'scene.ply', size: 64 * MIB - 1 })).toBe(false);
    expect(shouldPageSplat({ name: 'packed.ply', size: 56 * MIB, splatCount: 3_500_000 })).toBe(true);
    expect(shouldPageSplat({ name: 'placeholder.ply', size: 0, splatCount: 3_500_000 })).toBe(false);
    for (const name of ['scene.SpZ', 'scene.sog']) {
      expect(shouldPageSplat({ name, size: 16 * MIB })).toBe(true);
      expect(shouldPageSplat({ name, size: 16 * MIB - 1 })).toBe(false);
    }
    expect(shouldPageSplat({ name: 'scene.ply.zip', size: 512 * MIB })).toBe(false);
    const empty = new File([], 'placeholder.ply');
    expect(await classifyPagedSplat(empty)).toBe(false);
    await expect(new PagedSplatSource(empty, vi.fn()).read(view().clip, 1)).rejects.toThrow(/without file bytes/);
  });

  it('keeps valid small SPZ eager; malformed compressed bytes fail on selection instead of falling through', async () => {
    const valid = spzFile();
    const malformed = spzFile(1);
    const cancel = new AbortController();
    cancel.abort();
    await expect(classifyPagedSplat(valid, cancel.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(await classifyPagedSplat(valid)).toBe(false);
    expect(await classifyPagedSplat(malformed)).toBe(true);
    expect(shouldPageSplat(valid)).toBe(false);
    expect(shouldPageSplat(malformed)).toBe(true);
    const source = new PagedSplatSource(malformed, vi.fn());
    await expect(source.read(view().clip, 1)).rejects.toThrow(/declared column lengths/);
    source.dispose();
  });

  it('keeps a repeated display file by identity and rejects an in-flight view when its source is replaced', async () => {
    let deliver!: (response: PagedSplatResponse) => void;
    const terminate = vi.fn();
    vi.stubGlobal('Worker', class {
      terminate = terminate;
      onmessage?: (event: { data: PagedSplatResponse }) => void;
      postMessage(request: PagedSplatRequest) {
        if (request.type === 'read') deliver = data => this.onmessage?.({ data });
      }
    });
    const preview = vi.fn();
    const source = new PagedSplatSource(mixedPly([0, 1]).file, preview);
    const page = mixedPly([0]).file;
    const first = source.read(view().clip, 1);
    deliver({ type: 'preview', page });
    expect(preview).toHaveBeenCalledWith(page);
    await expect(source.read(view().clip, 2)).rejects.toThrow(/already loading/);
    deliver({ type: 'page', page });
    expect(await first).toBe(page);
    const repeated = source.read(view(0.1).clip, 1);
    deliver({ type: 'unchanged' });
    expect(await repeated).toBe(page);
    const stale = source.read(view(10).clip, 1);
    source.dispose();
    deliver({ type: 'preview', page });
    expect(terminate).not.toHaveBeenCalled();
    deliver({ type: 'disposed' });
    expect(terminate).toHaveBeenCalledOnce();
    await expect(stale).rejects.toMatchObject({ name: 'AbortError' });
    expect(preview).toHaveBeenCalledTimes(1);
    await expect(source.read(view().clip, 1)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('stops a worker still blocked on storage after the shutdown deadline', async () => {
    vi.useFakeTimers();
    const terminate = vi.fn();
    vi.stubGlobal('Worker', class {
      terminate = terminate;
      postMessage = vi.fn();
    });
    const source = new PagedSplatSource(mixedPly([0]).file, vi.fn());
    const pending = source.read(view().clip, 1);
    source.dispose();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    vi.advanceTimersByTime(4999);
    expect(terminate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(terminate).toHaveBeenCalledOnce();
  });
});

describe('Gaussian spatial pages', () => {
  it('clips exact rows before the cap, including edge footprints, and preserves arbitrary PLY bytes and SH', async () => {
    const { file, rows } = mixedPly([-7.5, 0.125, 1.25, 7.50000000001]);
    const preview: File[] = [];
    const index = await openPagedSplatIndex(file, view(0, 2), new AbortController().signal, page => preview.push(page), budget);
    try {
      expect(preview).toHaveLength(1);
      for (const bytes of [await preview[0].arrayBuffer(), await pageBytes(index, 0)]) {
        const cloud = loadPLYFromBuffer(bytes);
        expect([...cloud.positions].filter((_, i) => i % 3 === 0).sort((a, b) => a - b)).toEqual([0.125, 1.25]);
        expect(cloud.shDegree).toBe(1);
        expect([...cloud.shN!.subarray(0, 9)]).toEqual([1, 4, 7, 2, 5, 8, 3, 6, 9]);
      }
      const right = await pageBytes(index, 7.5);
      expect(new Uint8Array(right, parsePLYHeader(right).headerLength)).toEqual(rows[3]);
      expect(await index.read(view(7.6))).toEqual({ type: 'unchanged' });
      const left = await pageBytes(index, -7.5);
      expect(new Uint8Array(left, parsePLYHeader(left).headerLength)).toEqual(rows[0]);
      expect(await index.read(view(50))).toEqual({ type: 'page', page: null });
      await expect(index.read(view(0, 0))).rejects.toThrow(/limit/);
    } finally { await index.dispose(); }
  });

  it('bounds preview and later views even if a caller requests the whole population', async () => {
    const { file } = mixedPly([0, 0.1, 0.2, 0.3, 0.4, 0.5]);
    const preview: File[] = [];
    const index = await openPagedSplatIndex(file, view(0, Number.MAX_SAFE_INTEGER), new AbortController().signal,
      page => preview.push(page), { ...budget, splatLimit: 2 });
    try {
      const cloud = loadPLYFromBuffer(await pageBytes(index, 0));
      expect(loadPLYFromBuffer(await preview[0].arrayBuffer()).count).toBe(2);
      expect(cloud.count).toBe(2);
      expect(cloud.positions[0]).not.toBe(cloud.positions[3]);
    } finally { await index.dispose(); }
  });

  it('queries compact SOG rows after releasing the planes and caps both pages by expanded bytes', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    vi.stubGlobal('ImageDecoder', undefined);
    // The packed torus fits in this cache, but its degree-1 PLY rows do not.
    const cacheBytes = 96 * 1024;
    const storage = stubSpatialStorage({ quotaBytes: cacheBytes });
    const file = new File([readFileSync('e2e/fixtures/splats/sog-scene.sog')], 'torus.sog');
    const preview: File[] = [];
    const request = view(0, 2000);
    const index = await openPagedSplatIndex(file, request, new AbortController().signal, page => preview.push(page),
      { cacheBytes, splatLimit: request.limit });
    try {
      expect(storage.files.size).toBe(0);
      const result = await index.read(request);
      if (result.type !== 'page' || !result.page) throw new Error('Expected a visible SOG page');
      for (const bytes of [await preview[0].arrayBuffer(), await result.page.arrayBuffer()]) {
        const cloud = loadPLYFromBuffer(bytes);
        const stride = (bytes.byteLength - parsePLYHeader(bytes).headerLength) / cloud.count;
        expect(cloud.count).toBe(Math.floor(cacheBytes / (2 * stride)));
        expect(cloud.shDegree).toBe(1);
        expect(cloud.shN?.some(value => value !== 0)).toBe(true);
      }
      expect(await index.read(request)).toEqual({ type: 'unchanged' });
      const { count, positions, scales } = loadPLYFromBuffer(await pageBytes(index, -0.85));
      for (let i = 0; i < count * 3; i += 3) {
        const radius = 4 * Math.max(scales[i], scales[i + 1], scales[i + 2]);
        expect(positions[i] - radius).toBeLessThanOrEqual(0.150001);
      }
    } finally { await index.dispose(); }
  });

  it.each([false, true])('holds an SPZ column store only for a storage-limited rescan (limited=%s)', async limited => {
    const storage = stubSpatialStorage({ quotaBytes: limited ? 92 : Infinity });
    const index = await openPagedSplatIndex(spzFile(), view(), new AbortController().signal, vi.fn(),
      { cacheBytes: limited ? 112 : budget.cacheBytes, splatLimit: 1 });
    try {
      expect(storage.files.size).toBe(limited ? 1 : 0);
      expect([...loadPLYFromBuffer(await pageBytes(index, 8)).positions]).toEqual([8, 0, 0]);
      expect([...loadPLYFromBuffer(await pageBytes(index, 12)).positions]).toEqual([12, 0, 0]);
    } finally { await index.dispose(); }
    expect(storage.files.size).toBe(0);
    expect(storage.openHandles).toBe(0);
  });

  it('unlinks staged SPZ bytes when a scene switch cancels the index after preview', async () => {
    const storage = stubSpatialStorage();
    const cancel = new AbortController();
    await expect(openPagedSplatIndex(spzFile(), view(), cancel.signal, () => cancel.abort(), budget))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(storage.files.size).toBe(0);
    expect(storage.openHandles).toBe(0);
  });
});
