import { describe, expect, it } from 'vitest';
import { parseImagesBinary } from './images';
import { indexImageFile, indexImageBuffer, readImageObservations, visitImageObservations, visitObservationBuffer } from './lazyImageFile';

/** Sparse test data exercises >2 GiB offsets without allocating that payload. */
class SparseBlob {
  readonly size: number;
  readonly parts: Array<[number, Uint8Array]>;
  readonly offset: number;
  readonly reads: number[] = [];
  constructor(size: number, parts: Array<[number, Uint8Array]>, offset = 0) {
    this.size = size; this.parts = parts; this.offset = offset;
  }
  slice(start: number, end = this.size) {
    if (end - start > 1024 * 1024 * 2) throw new Error('Unbounded read');
    const length = Math.max(0, Math.min(end, this.size) - start);
    this.reads.push(length);
    return new SparseBlob(length, this.parts, this.offset + start) as unknown as Blob;
  }
  read() {
    const bytes = new Uint8Array(this.size);
    for (const [offset, part] of this.parts) {
      const first = Math.max(offset, this.offset), last = Math.min(offset + part.length, this.offset + this.size);
      if (last > first) bytes.set(part.subarray(first - offset, last - offset), first - this.offset);
    }
    return bytes.buffer;
  }
  async arrayBuffer() { return this.read(); }
}

function header(id: number, name: string, observations: number) {
  const encoded = new TextEncoder().encode(name), bytes = new Uint8Array(64 + encoded.length + 9);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, id, true); view.setFloat64(4, 1, true); view.setUint32(60, 3, true);
  bytes.set(encoded, 64); view.setBigUint64(65 + encoded.length, BigInt(observations), true);
  return bytes;
}

function fixture(observations = 100_000_000) {
  const first = header(5, 'front/a.png', observations), second = header(9, 'back/α.png', 1);
  const count = new Uint8Array(8); new DataView(count.buffer).setBigUint64(0, 2n, true);
  const offset = 8 + first.length + observations * 24;
  const observation = new Uint8Array(24), view = new DataView(observation.buffer);
  view.setFloat64(0, 123.123456789, true); view.setFloat64(8, 456.987654321, true);
  view.setBigInt64(16, 2n ** 53n + 7n, true);
  const parts: Array<[number, Uint8Array]> = [[0, count], [8, first], [offset, second], [offset + second.length, observation]];
  return new SparseBlob(offset + second.length + observation.length, parts);
}

describe('file-backed image observations', () => {
  it('stops indexing before a cancelled read and between sparse seeks', async () => {
    const file = fixture(), cancelled = new AbortController();
    cancelled.abort();
    await expect(indexImageFile(file as unknown as Blob, cancelled.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(file.reads).toEqual([]);

    const pending = new AbortController();
    const indexing = indexImageFile(file as unknown as Blob, pending.signal);
    pending.abort();
    await expect(indexing).rejects.toMatchObject({ name: 'AbortError' });
    expect(file.reads).toEqual([8]);
  });

  it('accepts exactly one zero count header for point-only scenes', async () => {
    const empty = new SparseBlob(8, []);
    const indexed = await indexImageFile(empty as unknown as Blob);
    expect(indexed.images.size).toBe(0);
    expect(indexed.ranges.size).toBe(0);
    await expect(indexImageFile(new SparseBlob(9, []) as unknown as Blob)).rejects.toThrow('trailing');
  });
  it('batches dense records and returns the same poses and original offsets as the retained parser', async () => {
    const count = 2048, record = header(1, 'α.png', 1), stride = record.length + 24;
    const bytes = new Uint8Array(8 + count * stride), view = new DataView(bytes.buffer);
    view.setBigUint64(0, BigInt(count), true);
    for (let i = 0; i < count; i++) {
      const pos = 8 + i * stride;
      bytes.set(record, pos);
      view.setUint32(pos, i + 1, true);
      view.setFloat64(pos + 36, i + 0.25, true);
      view.setBigInt64(pos + stride - 8, 2n ** 53n + BigInt(i), true);
    }
    const file = new SparseBlob(bytes.length, [[0, bytes]]);
    const indexed = await indexImageFile(file as unknown as Blob);
    expect(file.reads.length).toBeLessThan(16);
    expect(file.reads.reduce((total, size) => total + size, 0)).toBeLessThan(bytes.length * 1.05);
    expect([...indexed.images]).toEqual([...parseImagesBinary(bytes.buffer, true)]);
    expect([...indexed.ranges]).toEqual([...indexImageBuffer(bytes.buffer)]);
    expect(indexed.buffer.byteLength).toBe(8 + count * record.length);
    expect(indexImageBuffer(indexed.buffer).get(count)!.count).toBe(0);
    const points = readImageObservations(file as unknown as Blob, indexed.ranges.get(count)!, part => (part as unknown as SparseBlob).read());
    expect(points).toEqual([{ xy: [0, 0], point3DId: 2n ** 53n + BigInt(count - 1) }]);
  });

  it('keeps sparse seeks small across many multi-GiB observation blocks', async () => {
    const count = 32, observations = 100_000_000;
    const prefix = new Uint8Array(8);
    new DataView(prefix.buffer).setBigUint64(0, BigInt(count), true);
    const parts: Array<[number, Uint8Array]> = [[0, prefix]];
    const expected = new Map<number, { offset: number; count: number }>();
    let offset = 8;
    for (let id = 1; id <= count; id++) {
      const pose = header(id, `${id}.png`, observations);
      parts.push([offset, pose]);
      offset += pose.length;
      expected.set(id, { offset, count: observations });
      offset += observations * 24;
    }
    const file = new SparseBlob(offset, parts);
    const indexed = await indexImageFile(file as unknown as Blob);
    expect(file.reads.length).toBeLessThanOrEqual(count + 1);
    expect(file.reads.reduce((total, size) => total + size, 0)).toBeLessThanOrEqual(count * 4096 + 8);
    expect(indexed.ranges).toEqual(expected);
    expect([...indexed.images.values()].map(image => [image.name, image.numPoints2D]))
      .toEqual([...expected.keys()].map(id => [`${id}.png`, observations]));
  });

  it.each([3, 65, 75])('handles a probe ending %i bytes into the next header, UTF-8 name or count', async tail => {
    const first = header(1, 'x'.repeat(4096 - tail - 73), 0), second = header(2, 'α.png', 1);
    const bytes = new Uint8Array(8 + first.length + second.length + 24);
    new DataView(bytes.buffer).setBigUint64(0, 2n, true);
    bytes.set(first, 8);
    bytes.set(second, 8 + first.length);
    const file = new SparseBlob(bytes.length, [[0, bytes]]);
    const indexed = await indexImageFile(file as unknown as Blob);
    expect(indexed.images).toEqual(parseImagesBinary(bytes.buffer, true));
    expect(indexed.ranges).toEqual(indexImageBuffer(bytes.buffer));
    await expect(indexImageFile(file.slice(0, 8 + 4096))).rejects.toThrow('Truncated');
  });

  it('bounds long names and rejects an impossible metadata budget before reading headers', async () => {
    const count = new Uint8Array(8), view = new DataView(count.buffer);
    view.setBigUint64(0, 1n, true);
    const name = 'a'.repeat(1024 * 1024 - 73);
    const indexName = (value: string) => {
      const pose = header(1, value, 0);
      return indexImageFile(new SparseBlob(8 + pose.length, [[0, count], [8, pose]]) as unknown as Blob);
    };
    const indexed = await indexName(name);
    expect(indexed.images.get(1)!.name).toBe(name);
    await expect(indexName(name + 'a')).rejects.toThrow('oversized');
    await expect(indexName('')).rejects.toThrow('name');
    view.setBigUint64(0, 2_000_000n, true);
    const file = new SparseBlob(8 + 2_000_000 * 74, [[0, count]]);
    await expect(indexImageFile(file as unknown as Blob)).rejects.toThrow('128 MiB');
    expect(file.reads).toEqual([8]);
  });

  it('visits original float64 records at the same indices through retained buffers and bounded Blob reads', async () => {
    const file = fixture(65537), buffer = file.read();
    const indexed = await indexImageFile(file as unknown as Blob);
    expect(indexImageBuffer(buffer)).toEqual(indexed.ranges);
    const fromBuffer: unknown[] = [], fromBlob: unknown[] = [];
    visitObservationBuffer(buffer, indexed.ranges.get(9)!, (...point) => fromBuffer.push(point));
    visitImageObservations(file as unknown as Blob, indexed.ranges.get(9)!, part => (part as unknown as SparseBlob).read(), (...point) => fromBlob.push(point));
    expect(fromBuffer).toEqual([[0, 2n ** 53n + 7n, 123.123456789, 456.987654321]]);
    expect(fromBlob).toEqual(fromBuffer);
    const indices: number[] = [];
    visitImageObservations(file as unknown as Blob, indexed.ranges.get(5)!, part => (part as unknown as SparseBlob).read(), index => indices.push(index));
    expect(indices.length).toBe(65537);
    expect(indices.at(-1)).toBe(65536);
    expect(() => indexImageBuffer(buffer.slice(0, -1))).toThrow();
  });
  it('indexes original poses and counts beyond 2 GiB without reading observation payloads', async () => {
    const file = fixture();
    const indexed = await indexImageFile(file as unknown as Blob);
    expect(file.size).toBeGreaterThan(2 ** 31);
    expect(indexed.buffer.byteLength).toBeLessThan(256);
    expect([...indexed.images.values()].map(image => [image.imageId, image.name, image.numPoints2D]))
      .toEqual([[5, 'front/a.png', 100_000_000], [9, 'back/α.png', 1]]);
    expect(indexed.ranges.get(9)!.offset).toBeGreaterThan(2 ** 31);
    const points = readImageObservations(file as unknown as Blob, indexed.ranges.get(9)!, slice => (slice as unknown as SparseBlob).read());
    expect(points).toEqual([{ xy: [123.123456789, 456.987654321], point3DId: 2n ** 53n + 7n }]);
  });

  it('rejects truncated observations, duplicate IDs and trailing data', async () => {
    const original = fixture(2);
    for (const size of [original.size - 1, original.size + 1]) {
      await expect(indexImageFile(new SparseBlob(size, original.parts) as unknown as Blob)).rejects.toThrow();
    }
    const duplicate = fixture(2);
    new DataView(duplicate.parts[2][1].buffer).setUint32(0, 5, true);
    await expect(indexImageFile(duplicate as unknown as Blob)).rejects.toThrow('duplicate');
  });

  it('rejects unsafe declared counts and failed on-demand reads', async () => {
    const file = fixture(2);
    const indexed = await indexImageFile(file as unknown as Blob);
    expect(() => readImageObservations(file as unknown as Blob, indexed.ranges.get(9)!, () => new ArrayBuffer(0))).toThrow('Truncated');
    new DataView(file.parts[0][1].buffer).setBigUint64(0, 2n ** 60n, true);
    await expect(indexImageFile(file as unknown as Blob)).rejects.toThrow('count');
  });

  it('decodes point3DId as unsigned uint64 and maps only UINT64_MAX to -1n', () => {
    const highId = 0x8000000000000001n;
    const buffer = new ArrayBuffer(48);
    const view = new DataView(buffer);
    view.setFloat64(0, 1.25, true);
    view.setFloat64(8, 2.5, true);
    view.setBigUint64(16, highId, true);
    view.setFloat64(24, 3.75, true);
    view.setFloat64(32, 4.5, true);
    view.setBigUint64(40, 0xFFFFFFFFFFFFFFFFn, true);

    const visited: Array<[number, bigint, number, number]> = [];
    visitObservationBuffer(buffer, { offset: 0, count: 2 }, (i, id, x, y) => visited.push([i, id, x, y]));
    expect(visited).toEqual([
      [0, highId, 1.25, 2.5],
      [1, -1n, 3.75, 4.5],
    ]);
  });
});
