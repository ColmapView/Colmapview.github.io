import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { gzipSync } from 'fflate';
import { loadPLYFromBuffer, loadSPZFromBuffer, saveSPZ, toHalf } from 'gs-toolbox';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubSpatialStorage } from '../../test/spatialStorage';
import { openCompressedSplat } from './compressedPaging';
import { shouldPageCompressedSplat } from './compressedPreflight';

// Deliberately nonuniform columns so that incorrect ordinal/field offsets in
// later pages, channel transposition, or a lost SH band change the result.
function ngsp(version: number, count: number, degree: number) {
  const center = version === 1 ? 6 : 9, rotation = version === 3 ? 4 : 3;
  const sh = 3 * ((degree + 1) ** 2 - 1);
  const data = new Uint8Array(16 + (center + 7 + rotation + sh) * count);
  const view = new DataView(data.buffer);
  data.set([78, 71, 83, 80]);
  view.setUint32(4, version, true);
  view.setUint32(8, count, true);
  data.set([degree, 12, 1, 0], 12);
  const a = 16 + count * center, color = a + count, scale = color + count * 3;
  const q = scale + count * 3, rest = q + count * rotation;
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      const coord = i + c * 19 - 12;
      const at = 16 + center * i + c * (center / 3);
      if (version === 1) view.setUint16(at, toHalf(coord / 8), true);
      else { data[at] = coord; data[at + 1] = coord >> 8; data[at + 2] = coord >> 16; }
      data[color + 3 * i + c] = i * 7 + c * 23;
      data[scale + 3 * i + c] = 93 + (i + c) % 54;
    }
    data[a + i] = i === count - 1 ? 255 : i;
    if (version === 3) view.setUint32(q + 4 * i, 0xc0000000 | (i & 255), true);
    else data.set([126 + i % 5, 138, 97], q + 3 * i);
    for (let k = 0; k < sh; k++) data[rest + i * sh + k] = i + k * 11;
  }
  return data;
}

function packed(data: Uint8Array) {
  return new File([gzipSync(data, { level: 0 })], 'scene.SPZ');
}

beforeEach(() => { vi.stubGlobal('Blob', NodeBlob); vi.stubGlobal('File', NodeFile); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('SPZ paging', () => {
  it.each([[1, 0, 4], [2, 2, 5], [3, 3, 17_001]])(
    'preserves every decoded field of NGSP v%d, including SH%d across column windows', async (version, degree, count) => {
      const disk = stubSpatialStorage({ maxTransferBytes: 4093 });
      const file = packed(ngsp(version, count, degree));
      const expected = loadSPZFromBuffer(await file.arrayBuffer());
      const original = file.slice.bind(file);
      vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new Error('Whole-file reads are not allowed'));
      vi.spyOn(file, 'slice').mockImplementation((start = 0, end = file.size) => {
        if (end - start > 1024 * 1024) throw new Error('Oversized SPZ read');
        return original(start, end);
      });
      expect(await shouldPageCompressedSplat(file)).toBe(false);
      const source = await openCompressedSplat(file, new AbortController().signal);
      try {
        let offset = 0;
        for await (const { positions, records, radii } of source.batches()) {
          const rows = records.length / source.stride;
          expect(records.length).toBeLessThanOrEqual(2 * 1024 * 1024);
          const header = source.header(rows);
          const ply = new Uint8Array(header.length + records.length);
          ply.set(header); ply.set(records, header.length);
          const cloud = loadPLYFromBuffer(ply.buffer);
          expect(cloud.shDegree).toBe(degree);
          for (const row of [0, rows - 1]) {
            const global = offset + row;
            for (let c = 0; c < 3; c++) {
              expect(positions[3 * row + c]).toBe(expected.positions[3 * global + c]);
              expect(cloud.positions[3 * row + c]).toBe(expected.positions[3 * global + c]);
              expect(cloud.scales[3 * row + c]).toBeCloseTo(expected.scales[3 * global + c], 6);
              expect(cloud.sh0[3 * row + c]).toBe(expected.sh0[3 * global + c]);
            }
            expect(radii?.[row]).toBeCloseTo(4 * Math.max(...expected.scales.subarray(3 * global, 3 * global + 3)), 6);
            expect(cloud.opacities[row]).toBeCloseTo(expected.opacities[global], 6);
            for (let k = 0; k < 4; k++) expect(cloud.rotations[row * 4 + k]).toBeCloseTo(expected.rotations[global * 4 + k], 6);
            const width = 3 * ((degree + 1) ** 2 - 1);
            expect(cloud.shN?.subarray(row * width, (row + 1) * width)).toEqual(expected.shN?.subarray(global * width, (global + 1) * width));
          }
          offset += rows;
        }
        expect(offset).toBe(count);
      } finally { await source.dispose(); }
      expect(disk.files.size).toBe(0);
      expect(disk.openHandles).toBe(0);
    },
  );

  it('supports the different field order of toolbox SPZ and repeatable scans', async () => {
    stubSpatialStorage();
    const bytes = saveSPZ({
      count: 1, shDegree: 1,
      positions: new Float32Array([3, -1, 7]), rotations: new Float32Array([1, 0, 0, 0]),
      scales: new Float32Array([0.1, 0.2, 0.3]), opacities: new Float32Array([0.25]),
      sh0: new Float32Array([-0.1, 0.5, 0.7]), shN: Float32Array.from({ length: 9 }, (_, i) => i * 0.1),
    });
    const expected = loadSPZFromBuffer(bytes);
    const source = await openCompressedSplat(new File([bytes], 'toolbox.spz'), new AbortController().signal);
    try {
      for (let pass = 0; pass < 2; pass++) {
        const { value: batch } = await source.batches()[Symbol.asyncIterator]().next();
        expect(batch.positions).toEqual(expected.positions);
        const page = new Blob([source.header(1), new Uint8Array(batch.records)]);
        const cloud = loadPLYFromBuffer(await page.arrayBuffer());
        expect(cloud.shN).toEqual(expected.shN);
        expect(cloud.sh0).toEqual(expected.sh0);
        expect(cloud.opacities[0]).toBeCloseTo(expected.opacities[0], 6);
      }
    } finally { await source.dispose(); }
  });

  it('does not admit a tiny gzip advertising a huge cloud, or publish rows from its truncated body', async () => {
    const disk = stubSpatialStorage();
    const data = ngsp(3, 1, 3);
    new DataView(data.buffer).setUint32(8, 2_000_000, true);
    const file = packed(data);
    expect(await shouldPageCompressedSplat(file)).toBe(true);
    await expect(openCompressedSplat(file, new AbortController().signal)).rejects.toThrow(/truncated/i);
    expect(disk.files.size).toBe(0);
  });

  it.each([
    ['missing SH bytes', (data: Uint8Array) => data.subarray(0, -1), /truncated/i],
    ['extra columns', (data: Uint8Array) => { data[12] = 0; return data; }, /declared column/],
    ['unknown extension', (data: Uint8Array) => { data[14] = 2; return data; }, /extension/],
    ['unrepresentable SH', (data: Uint8Array) => { data[12] = 4; return data; }, /SH degree/],
    ['unsupported precision', (data: Uint8Array) => { data[13] = 32; return data; }, /precision/],
  ] as const)('fails closed during preflight and paging for %s', async (_label, corrupt, reason) => {
    const disk = stubSpatialStorage();
    const file = packed(corrupt(ngsp(2, 3, 1)));
    await expect(shouldPageCompressedSplat(file)).rejects.toThrow(reason);
    await expect(openCompressedSplat(file, new AbortController().signal)).rejects.toThrow(reason);
    expect(disk.files.size).toBe(0);
  });

  it('checks gzip integrity, rejects built-in Spark LOD rather than flattening it, and cleans up quota failures', async () => {
    const disk = stubSpatialStorage({ quotaBytes: 16 });
    const gzip = gzipSync(ngsp(3, 3, 0));
    gzip[gzip.length - 8] ^= 1;
    await expect(shouldPageCompressedSplat(new File([gzip], 'bad.spz'))).rejects.toThrow(/compressed data/);
    const lod = ngsp(3, 3, 0);
    lod[14] = 0x80;
    const signal = new AbortController().signal;
    await expect(openCompressedSplat(packed(lod), signal)).rejects.toThrow(/LOD tree/);
    await expect(openCompressedSplat(packed(ngsp(3, 3, 0)), signal)).rejects.toThrow(/storage/i);
    expect(disk.openHandles).toBe(0);
    expect(disk.files.size).toBe(0);
  });

  it('cancels a staged scan before another disk read', async () => {
    const disk = stubSpatialStorage();
    const controller = new AbortController();
    const source = await openCompressedSplat(packed(ngsp(2, 9000, 0)), controller.signal);
    try {
      const it = source.batches()[Symbol.asyncIterator]();
      await it.next();
      const reads = disk.reads;
      controller.abort();
      await expect(it.next()).rejects.toMatchObject({ name: 'AbortError' });
      expect(disk.reads).toBe(reads);
    } finally { await source.dispose(); }
    expect(disk.files.size).toBe(0);
  });
});
