import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubSpatialStorage } from '../test/spatialStorage';
import { buildSpatialIndex, spatialVisibility, type SpatialBatch } from './spatial';
import { SpatialStorageError } from './spatialFile';

const bounds = { minX: -1, minY: -1, minZ: -1, maxX: 1, maxY: 1, maxZ: 1 };
const base = 0xf000000000000001n;
const clip = (x = 0, y = 0, sx = 1, sy = 1) => [
  sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 1, 0, -x * sx, -y * sy, 0, 1,
];
const ordinal = (view: DataView, offset: number) => Number(view.getBigUint64(offset, true) - base);
function ids(bytes: Uint8Array, stride = 8) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: bytes.length / stride }, (_, i) => ordinal(view, i * stride));
}

/** Reuse both source buffers immediately on advancing the iterator. */
async function* line(count: number, stride = 8): AsyncGenerator<SpatialBatch> {
  const rows = 257;
  const positions = new Float32Array(rows * 3);
  const bytes = new Uint8Array(7 + rows * stride).subarray(7);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let start = 0; start < count; start += rows) {
    const n = Math.min(rows, count - start);
    for (let i = 0; i < n; i++) {
      positions[i * 3] = (2 * (start + i) + 1 - count) / count;
      view.setBigUint64(i * stride, base + BigInt(start + i), true);
    }
    yield { positions: positions.subarray(0, n * 3), records: bytes.subarray(0, n * stride) };
    bytes.fill(0);
    positions.fill(0);
  }
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('spatial LOD', () => {
  it('reads a distributed overview from coarse pages, refines a translated window and never duplicates promoted IDs', async () => {
    const disk = stubSpatialStorage();
    const count = 16384, stride = 64, budget = 64 * 1024;
    const index = await buildSpatialIndex({ stride, bounds, cacheBytes: budget, batches: () => line(count, stride) });
    try {
      expect(index.requiresSource).toBe(false);
      const before = disk.reads;
      const overview = ids(await index.read({ clip: clip(), limit: 12 }), stride);
      expect(overview.filter(i => i < count / 2)).toHaveLength(6);
      expect(overview.filter(i => i >= count / 2)).toHaveLength(6);
      expect(disk.reads - before).toBeLessThanOrEqual(2);

      const single = await index.read({ clip: clip(1 / count, 0, count), limit: count });
      expect(ids(single, stride)).toEqual([count / 2]);
      expect(single.buffer.byteLength).toBe(single.byteLength);
      const zoom = ids(await index.read({ clip: clip(0.15625, 0, 32), limit: count }), stride);
      expect(zoom.sort((a, b) => a - b)).toEqual(Array.from({ length: count / 32 }, (_, i) => 9 * count / 16 + i));
      const accept = (row: DataView, offset: number) => {
        const i = ordinal(row, offset);
        return i === count - 1 || (i < count / 2 && i % 31 === 0);
      };
      const filtered = ids(await index.read({ clip: clip(), limit: 9 }, accept), stride);
      expect(new Set(filtered).size).toBe(9);
      expect(filtered).toContain(count - 1);
      expect(filtered.every(i => i === count - 1 || (i < count / 2 && i % 31 === 0))).toBe(true);
      expect(ids(await index.read({ clip: clip(), limit: 9 }, accept), stride)).toEqual(filtered);

      const all = ids(await index.read({ clip: clip(), limit: Number.MAX_SAFE_INTEGER }), stride);
      expect(all.sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i));
      expect(index.retainedBytes).toBeLessThanOrEqual(budget);
    } finally { await index.dispose(); }
    expect(disk.files.size).toBe(0);
  });

  it('spends a small detail budget on spatially separated pages instead of touching every dense sibling', async () => {
    const disk = stubSpatialStorage();
    const stride = 244, rows = 256; // 256 bytes per stored row including xyz
    const index = await buildSpatialIndex({ stride, bounds, cacheBytes: 0, async *batches() {
      let i = 0;
      for await (const batch of line(64 * rows, stride)) {
        for (let j = 0; j < batch.positions.length; j += 3) {
          const cell = Math.floor(i++ / rows);
          for (let axis = 0; axis < 3; axis++) batch.positions[j + axis] = (1 + ((cell >> (2 * axis)) & 3)) / 8;
        }
        yield batch;
      }
    } });
    try {
      const before = disk.reads;
      const view = { clip: clip(), limit: rows * 3 };
      const selected = ids(await index.read(view), stride);
      expect(new Set(selected).size).toBe(view.limit);
      expect(disk.reads - before).toBeLessThanOrEqual(6);
      const perCell = new Uint32Array(64);
      for (const id of selected) perCell[Math.floor(id / rows)]++;
      const detailed = Array.from(perCell.keys()).filter(cell => perCell[cell] > rows / 2);
      for (const mask of [2, 8, 32]) {
        expect(detailed.some(cell => !(cell & mask))).toBe(true);
        expect(detailed.some(cell => !!(cell & mask))).toBe(true);
      }
      expect(ids(await index.read(view), stride)).toEqual(selected);
      const filtered = await index.read(view, (src, offset) => ordinal(src, offset) < 2 * rows);
      expect(ids(filtered, stride).sort((a, b) => a - b)).toEqual(Array.from({ length: 2 * rows }, (_, i) => i));
    } finally { await index.dispose(); }
  });

  it('keeps recently revisited cells resident and skips disjoint cells without loading them', async () => {
    const disk = stubSpatialStorage();
    const centers = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5]];
    const index = await buildSpatialIndex({ stride: 8, bounds, cacheBytes: 80, async *batches() {
      for await (const batch of line(6)) {
        centers.forEach(([x, y], i) => batch.positions.set([x, y, 0, x, y, 0], i * 6));
        yield batch;
      }
    } });
    const cell = async (i: number) => {
      const [x, y] = centers[i];
      const bytes = await index.read({ clip: clip(x, y, 8, 8), limit: 6 });
      expect(ids(bytes)).toEqual([i * 2, i * 2 + 1]);
      expect(index.retainedBytes).toBeLessThanOrEqual(80);
    };
    try {
      await cell(0); await cell(1); await cell(0); await cell(2);
      const reads = disk.reads;
      expect(reads).toBeGreaterThan(0);
      await cell(0);
      expect((await index.read({ clip: clip(10, 10), limit: 6 })).length).toBe(0);
      expect(disk.reads).toBe(reads);
      await cell(1);
      expect(disk.reads).toBeGreaterThan(reads);
    } finally { await index.dispose(); }
    await index.dispose();
    expect(index.retainedBytes).toBe(0);
    expect(disk.openHandles).toBe(0);
    expect(disk.files.size).toBe(0);
    await expect(index.read({ clip: clip(), limit: 1 })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('culls at render precision but preserves unaligned float64 coordinates for picking', async () => {
    const precise = 1 + 2 ** -26;
    const index = await buildSpatialIndex({ bounds, stride: 33, positionOffset: 9, positionFloat64: true,
      async *batches() {
        const records = new Uint8Array(66);
        const view = new DataView(records.buffer);
        view.setFloat64(9, precise, true);
        view.setFloat64(42, 1.5, true);
        yield { positions: new Float32Array([precise, 0, 0, 1.5, 0, 0]), records };
      } });
    try {
      const visible = await index.read({ clip: clip(), limit: 2 });
      expect(visible.length).toBe(33);
      expect(new DataView(visible.buffer, visible.byteOffset).getFloat64(9, true)).toBe(precise);
    } finally { await index.dispose(); }
  });

  it('keeps splats intersecting a sheared clip plane without spending the cap on hidden centers', async () => {
    const matrix = clip(0, 0, 2);
    matrix[4] = 1; // right edge: 2x + y <= 1
    const index = await buildSpatialIndex({ bounds, stride: 8, async *batches() {
      for await (const batch of line(3)) {
        batch.positions.set([0.625, 0, 0, 0.625, 0, 0, 0.75, 0, 0]);
        yield { ...batch, radii: new Float32Array([0.01, 0.125, 0.125]) };
      }
    } });
    try {
      expect(ids(await index.read({ clip: matrix, limit: 1 }))).toEqual([1]);
      const perspective = clip();
      perspective[11] = -1; perspective[15] = 0;
      const visible = spatialVisibility(perspective);
      expect(visible(0, 0, 1)).toBe(false);
      expect(visible(0, 0, -1)).toBe(true);
    } finally { await index.dispose(); }
  });
});

describe('spatial lifetime and storage fallback', () => {
  it.each(['unavailable', 'quota'])('rescans within the view budget when OPFS is %s', async mode => {
    const disk = mode === 'quota' ? stubSpatialStorage({ quotaBytes: 64 }) : undefined;
    if (!disk) vi.stubGlobal('navigator', {});
    const index = await buildSpatialIndex({ stride: 8, bounds, batches: () => line(1024), cacheBytes: 64 });
    try {
      expect(index.requiresSource).toBe(true);
      expect(disk?.files.size ?? 0).toBe(0);
      const request = { clip: clip(0.5, 0, 2), limit: 7 };
      const accept = (row: DataView, at: number) => ordinal(row, at) % 11 === 0;
      const selected = ids(await index.read(request, accept));
      expect(new Set(selected).size).toBe(7);
      expect(selected.every(i => i >= 512 && i % 11 === 0)).toBe(true);
      expect(ids(await index.read(request, accept))).toEqual(selected);
      const all = ids(await index.read({ ...request, limit: 1024 }, accept));
      expect(all).toEqual(Array.from({ length: 1024 }, (_, i) => i).filter(i => i >= 512 && i % 11 === 0));
      expect(index.retainedBytes).toBe(0);
    } finally { await index.dispose(); }
  });

  it('unlinks failed subdivision storage and rescans the original records after a consuming read fault', async () => {
    const disk = stubSpatialStorage({ readError: new DOMException('Lost scratch file', 'NotReadableError') });
    const index = await buildSpatialIndex({ bounds, stride: 8, cacheBytes: 0, batches: () => line(8192) });
    try {
      expect(disk.reads).toBeGreaterThan(0);
      expect(disk.openHandles).toBe(0);
      expect(disk.files.size).toBe(0);
      expect(index.requiresSource).toBe(true);
      const page = await index.read({ clip: clip(1 / 8192, 0, 8192), limit: 8192 });
      expect(ids(page)).toEqual([4096]);
      expect(page.buffer.byteLength).toBe(page.byteLength);
    } finally { await index.dispose(); }
  });

  it('does not reinterpret input storage failures or cancellation as an index spill failure', async () => {
    const disk = stubSpatialStorage();
    const controller = new AbortController();
    const reason = new Error('dataset replaced');
    const sourceError = new SpatialStorageError('source lost');
    for (const failure of [sourceError, reason]) {
      const building = buildSpatialIndex({ stride: 8, bounds, cacheBytes: 0, signal: controller.signal, async *batches() {
        yield* line(128);
        if (failure === reason) controller.abort(reason);
        else throw sourceError;
      } });
      await expect(building).rejects.toBe(failure);
      expect(disk.openHandles).toBe(0);
      expect(disk.files.size).toBe(0);
    }
  });

  it('cancels a read without invalidating the next view and rejects malformed layouts', async () => {
    const controller = new AbortController();
    const index = await buildSpatialIndex({ bounds, stride: 8, batches: () => line(20) });
    try {
      const request = { clip: clip(), limit: 5 };
      await expect(index.read(request, () => { controller.abort(); return true; }, controller.signal))
        .rejects.toMatchObject({ name: 'AbortError' });
      expect(ids(await index.read(request))).toHaveLength(5);
      await expect(index.read({ ...request, limit: -1 })).rejects.toThrow(/limit/);
      await expect(index.read({ ...request, clip: [1] })).rejects.toThrow(/clip/);
    } finally { await index.dispose(); }
    await expect(buildSpatialIndex({ bounds, stride: 7, batches: () => line(3) })).rejects.toThrow(/batch layout/);
  });
});
