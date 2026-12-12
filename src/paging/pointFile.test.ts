import { Blob as NodeBlob } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import { observationBatches, pointBatches, pointFileCount, pointRangeBatches } from './pointFile';

const Blob = NodeBlob as unknown as typeof globalThis.Blob;
const largeId = 2n ** 63n + 17n;
const MiB = 1024 * 1024;

function uint64(value: bigint) {
  const view = new DataView(new ArrayBuffer(8));
  view.setBigUint64(0, value, true);
  return view.buffer;
}

function point(id: bigint, length: number, x = Math.PI, error = 1 / 3) {
  const view = new DataView(new ArrayBuffer(51));
  view.setBigUint64(0, id, true);
  view.setFloat64(8, x, true); view.setFloat64(16, -1.5, true); view.setFloat64(24, 2.25, true);
  view.setUint8(32, 17); view.setUint8(33, 128); view.setUint8(34, 255);
  view.setFloat64(35, error, true);
  view.setBigUint64(43, BigInt(length), true);
  return view.buffer;
}

function pair(image: number, feature: number) {
  const view = new DataView(new ArrayBuffer(8));
  view.setUint32(0, image, true); view.setUint32(4, feature, true);
  return view.buffer;
}

// Only materialize requested byte ranges. There is no whole-file read method.
function sparseFile(size: number, parts: [number, ArrayBuffer][]) {
  const reads: [number, number][] = [];
  const file = {
    size,
    slice(start = 0, end = size) {
      if (start < 0 || end > size || end - start > 2 * MiB) throw new Error('Unbounded read');
      reads.push([start, end]);
      const bytes = new Uint8Array(end - start);
      for (const [offset, part] of parts) {
        const a = Math.max(offset, start), b = Math.min(offset + part.byteLength, end);
        if (a < b) bytes.set(new Uint8Array(part, a - offset, b - a), a - start);
      }
      return new Blob([bytes]);
    },
  } as Blob;
  return { file, reads };
}

async function collect<T>(source: AsyncIterable<T>) {
  const batches: T[] = [];
  for await (const batch of source) batches.push(batch);
  return batches;
}

describe('file-backed binary points', () => {
  it('keeps sparse IDs, doubles, empty points and track order after image deletion', async () => {
    const file = new Blob([
      uint64(3n), point(largeId, 3), pair(7, 0xffffffff), pair(2, 1), pair(7, 11),
      point(3n, 1, 0, -1), pair(2, 3), point(5n, 0, 17),
    ]);
    const [batch] = await collect(pointBatches(file, new Set([2])));
    expect(batch.first).toBe(0);
    expect(batch.count).toBe(3);
    expect([...batch.ids]).toEqual([largeId, 3n, 5n]);
    expect([...batch.xyz]).toEqual([Math.PI, -1.5, 2.25, 0, -1.5, 2.25, 17, -1.5, 2.25]);
    expect([...batch.rgb]).toEqual([17, 128, 255, 17, 128, 255, 17, 128, 255]);
    expect([...batch.errors]).toEqual([1 / 3, -1, 1 / 3]);
    expect([...batch.offsets]).toEqual([0, 2, 2, 2]);
    expect([...batch.imageIds]).toEqual([7, 7]);
    expect([...batch.featureIds]).toEqual([0xffffffff, 11]);
    const [original] = await collect(pointBatches(file));
    expect([...original.offsets]).toEqual([0, 3, 4, 4]);
    expect([...original.imageIds]).toEqual([7, 2, 7, 2]);
    expect(await collect(pointBatches(new Blob([uint64(0n)])))).toEqual([]);
  });

  it('rebases tracks across a split header, split pair and a multi-window row without rescanning the row', async () => {
    const firstLength = 131062, secondLength = 300001;
    const second = 8 + 51 + firstLength * 8, third = second + 51 + secondLength * 8;
    const { file, reads } = sparseFile(third + 2 * 51 + 8, [
      [0, uint64(4n)], [8, point(largeId, firstLength)], [second - 8, pair(1, 5)],
      [second, point(9n, secondLength)], [second + 51, pair(3, 7)],
      [second + 51 + 131065 * 8, pair(0xffffffff, 0xaabbccdd)], [third - 8, pair(4, 9)],
      [third, point(2n, 0)], [third + 51, point(27n, 1)], [third + 102, pair(5, 23)],
    ]);
    const rows: [bigint, number[], number[]][] = [];
    let nextByte = 8;
    for await (const batch of pointBatches(file, new Set([0]))) {
      expect(batch.first).toBe(rows.length);
      expect(batch.firstByte).toBe(nextByte);
      nextByte = batch.endByte;
      expect(batch.offsets[0]).toBe(0);
      expect(batch.offsets.length).toBe(batch.count + 1);
      expect(batch.offsets[batch.count]).toBe(batch.imageIds.length);
      expect(batch.featureIds.length).toBe(batch.imageIds.length);
      for (let i = 0; i < batch.count; i++) {
        const a = batch.offsets[i], b = batch.offsets[i + 1];
        rows.push([batch.ids[i], [...batch.imageIds.subarray(a, b)], [...batch.featureIds.subarray(a, b)]]);
      }
    }
    expect(rows).toEqual([
      [largeId, [1], [5]], [9n, [3, 0xffffffff, 4], [7, 0xaabbccdd, 9]], [2n, [], []], [27n, [5], [23]],
    ]);
    expect(nextByte).toBe(file.size);
    expect(reads.reduce((sum, [a, b]) => sum + b - a, 0)).toBeLessThan(file.size + 512);
  });

  it('revisits only the indexed byte range with absolute row ordinals above 2³²', async () => {
    const first = 2 ** 32 + 5, firstByte = 8 + first * 51 + 16, endByte = firstByte + 2 * 51 + 16;
    const range = { first, count: 2, firstByte, endByte };
    const { file, reads } = sparseFile(endByte + 51, [
      [firstByte, point(largeId, 2)], [firstByte + 51, pair(6, 11)], [firstByte + 59, pair(4, 8)],
      [firstByte + 67, point(13n, 0)],
    ]);
    const [batch] = await collect(pointRangeBatches(file, range, new Set([6])));
    expect(batch).toMatchObject(range);
    expect([...batch.ids]).toEqual([largeId, 13n]);
    expect([...batch.offsets]).toEqual([0, 1, 1]);
    expect([...batch.featureIds]).toEqual([8]);
    expect(reads).toEqual([[firstByte, endByte]]);
    await expect(pointRangeBatches(file, { ...range, first: Number.MAX_SAFE_INTEGER }).next()).rejects.toThrow(/range/i);
    await expect(pointRangeBatches(file, { ...range, endByte: file.size + 1 }).next()).rejects.toThrow(/range/i);
    await expect(pointRangeBatches(file, { ...range, endByte: endByte - 8 }).next()).rejects.toThrow(/track/i);
  });

  it('bounds the first page independently of a greater-than-uint32 row count and stops between pages', async () => {
    const count = 2 ** 32 + 9;
    const { file, reads } = sparseFile(8 + count * 51, [[0, uint64(BigInt(count))], [8, point(largeId, 0)]]);
    expect(await pointFileCount(file)).toBe(count);
    expect(reads).toEqual([[0, 8]]);
    const controller = new AbortController(), pages = pointBatches(file, undefined, controller.signal);
    const { value: page, done } = await pages.next();
    if (done) throw new Error('Missing first page');
    expect(page.ids[0]).toBe(largeId);
    const columns = [page.ids, page.xyz, page.rgb, page.errors, page.offsets, page.imageIds, page.featureIds];
    expect(columns.reduce((sum, column) => sum + column.buffer.byteLength, 0)).toBeLessThan(6 * MiB);
    const beforeAbort = reads.length;
    controller.abort();
    await expect(pages.next()).rejects.toMatchObject({ name: 'AbortError' });
    expect(reads.length).toBe(beforeAbort);
  });

  it('rejects unsafe counts, truncated records, swallowed headers and trailing data', async () => {
    for (const parts of [
      [new ArrayBuffer(7)], [uint64(2n ** 60n)], [uint64(1n), new ArrayBuffer(50)],
      [uint64(1n), point(9n, 1), new ArrayBuffer(7)], [uint64(2n), point(4n, 1), point(5n, 0)],
      [uint64(0n), new ArrayBuffer(1)], [uint64(1n), point(1n, 0), pair(3, 5)],
    ]) await expect(collect(pointBatches(new Blob(parts)))).rejects.toThrow(/count|track|trailing/i);
  });

  it('checks both words of hostile track counts before following them into sparse payloads', async () => {
    for (const length of [100_000_000, 2 ** 32 + 1]) {
      const { file, reads } = sparseFile(59 + length * 8, [[0, uint64(1n)], [8, point(3n, length)]]);
      await expect(pointBatches(file).next()).rejects.toThrow(/track.*limit/i);
      expect(reads.at(-1)![1]).toBeLessThan(2 * MiB);
    }
  });

  it('rejects nonfinite geometry and errors before producing render data', async () => {
    for (const row of [point(1n, 0, Infinity), point(1n, 0, 1, NaN)]) {
      await expect(pointBatches(new Blob([uint64(1n), row])).next()).rejects.toThrow(/nonfinite/i);
    }
  });
});

describe('observation windows', () => {
  it('reads exact contiguous original records at unaligned offsets above 4 GiB', async () => {
    const offset = 2 ** 32 + 19, count = 100001, end = offset + count * 24;
    const markers = new Map([[0, largeId], [65535, 3n], [65536, 4n], [count - 1, 2n ** 64n - 1n]]);
    const { file, reads } = sparseFile(end + 99, Array.from(markers, ([i, id]) => [offset + i * 24 + 16, uint64(id)]));
    let next = 0;
    for await (const { first, data } of observationBatches(file, { offset, count })) {
      expect(first).toBe(next);
      expect(data.byteLength % 24).toBe(0);
      next += data.byteLength / 24;
      for (const [index, id] of markers) {
        if (index >= first && index < next) expect(data.getBigUint64((index - first) * 24 + 16, true)).toBe(id);
      }
    }
    expect(next).toBe(count);
    expect(reads[0][0]).toBe(offset);
    expect(reads.at(-1)![1]).toBe(end);
    expect(reads.reduce((sum, [a, b]) => sum + b - a, 0)).toBe(count * 24);
  });

  it('rejects invalid spans before reading and accepts an empty range at EOF', async () => {
    const { file, reads } = sparseFile(24, []);
    for (const [offset, count] of [[-1, 1], [0.5, 0], [25, 0], [1, 1], [0, -1], [0, 0.5], [0, 2 ** 54]]) {
      await expect(observationBatches(file, { offset, count }).next()).rejects.toThrow(/bounds/i);
    }
    expect(await collect(observationBatches(file, { offset: file.size, count: 0 }))).toEqual([]);
    expect(reads).toEqual([]);
  });

  it('reports a short read and propagates cancellation while waiting for a slice', async () => {
    const file = { size: 24, slice: () => new Blob([new ArrayBuffer(23)]) } as Blob;
    const range = { offset: 0, count: 1 };
    await expect(observationBatches(file, range).next()).rejects.toThrow(/truncated/i);
    const controller = new AbortController(), reason = new Error('Model disposed');
    const pending = observationBatches(file, range, controller.signal).next();
    controller.abort(reason);
    await expect(pending).rejects.toBe(reason);
  });
});
