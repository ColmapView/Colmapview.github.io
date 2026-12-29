import { afterEach, describe, expect, it, vi } from 'vitest';
import { VFS_ROOT, hasPrefixVfsPath } from '../vfs/paths';
import type { VfsPath, WritableVfsOverlay } from '../vfs/types';
import {
  SFM_CACHE_PREFIX,
  SFM_MATCHES_PREFIX,
  createSfmCache,
  decodeFeatureRecord,
  decodeMatchRecord,
  encodeFeatureRecord,
  encodeMatchRecord,
  featureCachePath,
  pairCacheKey,
  readDescriptorsDirectFromOpfs,
  readFeaturesDirectFromOpfs,
  writeFeaturesDirectToOpfs,
} from './cache';
import type { SfmFeatureRecord, SfmPairMatchRecord } from './types';

function makeFeatureRecord(count = 2): SfmFeatureRecord {
  const xyScaleRespAngle = new Float32Array(count * 5);
  const rgb = new Uint8Array(count * 3);
  const descriptorsU8 = new Uint8Array(count * 128);
  for (let i = 0; i < count; i++) {
    xyScaleRespAngle[i * 5 + 0] = 10.5 + i * 25.25;
    xyScaleRespAngle[i * 5 + 1] = 20.75 + i * 15.5;
    xyScaleRespAngle[i * 5 + 2] = 1.5 + i * 0.25;
    xyScaleRespAngle[i * 5 + 3] = 0.04 + i * 0.01;
    xyScaleRespAngle[i * 5 + 4] = -1.2 + i * 0.5;
    rgb[i * 3 + 0] = (i * 37) & 0xff;
    rgb[i * 3 + 1] = (i * 91 + 10) & 0xff;
    rgb[i * 3 + 2] = (i * 13 + 200) & 0xff;
    for (let d = 0; d < 128; d++) {
      descriptorsU8[i * 128 + d] = (i * 17 + d * 3) & 0xff;
    }
  }
  return {
    width: 1920,
    height: 1080,
    detectScale: 0.8333333333333334,
    count,
    xyScaleRespAngle,
    rgb,
    descriptorsU8,
  };
}

function makeMemoryOverlay(): WritableVfsOverlay & { files: Map<VfsPath, Uint8Array> } {
  const files = new Map<VfsPath, Uint8Array>();
  return {
    id: 'mem-overlay',
    kind: 'overlay',
    readonly: false,
    enumerable: true,
    opfsDirectoryName: null,
    files,
    async list(prefix = VFS_ROOT) {
      return [...files.entries()]
        .filter(([p]) => hasPrefixVfsPath(p, prefix))
        .map(([path, data]) => ({ path, size: data.byteLength, kind: 'file' as const }));
    },
    async stat(path) {
      const data = files.get(path);
      return data ? { path, size: data.byteLength, kind: 'file' } : null;
    },
    async readFile(path) {
      const data = files.get(path);
      if (!data) return null;
      return new File([data.slice()], path);
    },
    async readRange(path, offset, length) {
      const data = files.get(path);
      if (!data) return null;
      return data.slice(offset, offset + length);
    },
    async openSeekableFile(path) {
      const data = files.get(path);
      if (!data) return null;
      return new File([data.slice()], path);
    },
    async write(path, data) {
      let bytes: Uint8Array;
      if (data instanceof Uint8Array) {
        bytes = data.slice();
      } else if (ArrayBuffer.isView(data)) {
        bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
      } else if (data instanceof Blob) {
        bytes = new Uint8Array(await data.arrayBuffer());
      } else {
        throw new Error('Unexpected stream write in test overlay');
      }
      files.set(path, bytes);
      return { path, size: bytes.byteLength, kind: 'file' };
    },
    async remove(path) {
      files.delete(path);
    },
    async removePrefix(prefix) {
      for (const path of [...files.keys()]) {
        if (hasPrefixVfsPath(path, prefix)) files.delete(path);
      }
    },
    async dispose() {},
  };
}

function makeMockOpfsStorage() {
  const dirs = new Map<string, Map<string, Uint8Array>>();

  const makeDirHandle = (fullPrefix: string): FileSystemDirectoryHandle => {
    if (!dirs.has(fullPrefix)) dirs.set(fullPrefix, new Map());
    return {
      kind: 'directory',
      name: fullPrefix.split('/').pop() ?? '',
      async getDirectoryHandle(name: string, options?: { create?: boolean }) {
        const next = fullPrefix ? `${fullPrefix}/${name}` : name;
        if (!dirs.has(next)) {
          if (!options?.create) {
            throw new DOMException(`Directory not found: ${next}`, 'NotFoundError');
          }
          dirs.set(next, new Map());
        }
        return makeDirHandle(next);
      },
      async getFileHandle(name: string, options?: { create?: boolean }) {
        const map = dirs.get(fullPrefix)!;
        if (!map.has(name)) {
          if (!options?.create) {
            throw new DOMException(`File not found: ${name}`, 'NotFoundError');
          }
          map.set(name, new Uint8Array(0));
        }
        return {
          kind: 'file',
          name,
          async getFile() {
            const bytes = map.get(name) ?? new Uint8Array(0);
            return new File([bytes.slice()], name);
          },
          async createWritable() {
            const chunks: Uint8Array[] = [];
            return {
              async write(chunk: Blob | ArrayBufferView | ArrayBuffer) {
                if (chunk instanceof Blob) {
                  chunks.push(new Uint8Array(await chunk.arrayBuffer()));
                } else if (ArrayBuffer.isView(chunk)) {
                  chunks.push(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength).slice());
                } else {
                  chunks.push(new Uint8Array(chunk).slice());
                }
              },
              async close() {
                const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
                const merged = new Uint8Array(total);
                let off = 0;
                for (const c of chunks) {
                  merged.set(c, off);
                  off += c.byteLength;
                }
                map.set(name, merged);
              },
              async abort() {},
            };
          },
        } as unknown as FileSystemFileHandle;
      },
    } as unknown as FileSystemDirectoryHandle;
  };

  return {
    dirs,
    storage: {
      getDirectory: vi.fn(async () => makeDirHandle('')),
    },
  };
}

describe('cache paths and keys', () => {
  it('builds sanitized VFS cache paths', () => {
    expect(featureCachePath('img-01/raw:key')).toBe('sfm/features/img-01_raw_key.bin');
    expect(() => featureCachePath('..')).toThrow(/Invalid SfM cache key/);
  });

  it('produces canonical sorted pair keys regardless of input order', () => {
    expect(pairCacheKey('b', 'a')).toBe('a__b');
    expect(pairCacheKey('a', 'b')).toBe('a__b');
    expect(pairCacheKey('same', 'same')).toBe('same__same');
  });
});

describe('feature record codec', () => {
  it('round-trips non-empty and empty records including unaligned input slices', () => {
    for (const count of [0, 1, 5]) {
      const record = makeFeatureRecord(count);
      const encoded = encodeFeatureRecord(record);
      // Verify 32-byte header + count * (20 + 3 + 128)
      expect(encoded.byteLength).toBe(32 + count * 151);

      // Test decoding from an unaligned byteOffset view.
      const padded = new Uint8Array(encoded.byteLength + 3);
      padded.set(encoded, 3);
      const decoded = decodeFeatureRecord(padded.subarray(3));
      expect(decoded.width).toBe(record.width);
      expect(decoded.height).toBe(record.height);
      expect(decoded.detectScale).toBe(record.detectScale);
      expect(decoded.count).toBe(record.count);
      expect(decoded.xyScaleRespAngle).toEqual(record.xyScaleRespAngle);
      expect(decoded.rgb).toEqual(record.rgb);
      expect(decoded.descriptorsU8).toEqual(record.descriptorsU8);
    }
  });

  it('rejects invalid input records on encode', () => {
    const valid = makeFeatureRecord(1);
    expect(() => encodeFeatureRecord({ ...valid, width: -1 })).toThrow(/width/);
    expect(() => encodeFeatureRecord({ ...valid, detectScale: Number.NaN })).toThrow(/detectScale/);
    expect(() =>
      encodeFeatureRecord({ ...valid, xyScaleRespAngle: new Float32Array(2) }),
    ).toThrow(/xyScaleRespAngle/);
    expect(() => encodeFeatureRecord({ ...valid, rgb: new Uint8Array(2) })).toThrow(/rgb/);
    expect(() =>
      encodeFeatureRecord({ ...valid, descriptorsU8: new Uint8Array(64) }),
    ).toThrow(/descriptorsU8/);
  });

  it('throws descriptive errors on corrupt feature buffers', () => {
    expect(() => decodeFeatureRecord(new Uint8Array(10))).toThrow(/truncated header/i);

    const encoded = encodeFeatureRecord(makeFeatureRecord(1));

    const badMagic = encoded.slice();
    badMagic[0] = 0x58;
    expect(() => decodeFeatureRecord(badMagic)).toThrow(/invalid magic/i);

    const badVersion = encoded.slice();
    new DataView(badVersion.buffer).setUint32(4, 99, true);
    expect(() => decodeFeatureRecord(badVersion)).toThrow(/unsupported.*version/i);

    const badScale = encoded.slice();
    new DataView(badScale.buffer).setFloat64(16, Number.POSITIVE_INFINITY, true);
    expect(() => decodeFeatureRecord(badScale)).toThrow(/non-finite detectScale/i);

    expect(() => decodeFeatureRecord(encoded.subarray(0, encoded.byteLength - 1))).toThrow(
      /unexpected byte length/i,
    );
  });
});

describe('match record codec', () => {
  it('round-trips match records with and without F and across ID padding sizes', () => {
    const cases: SfmPairMatchRecord[] = [
      {
        idA: 'a',
        idB: 'b',
        F: [1, 2, 3, 4, 5, 6, 7, 8, 9],
        inliers: new Uint32Array([0, 1, 2, 3, 10, 20]),
        inlierCount: 3,
      },
      {
        idA: 'cam-1',
        idB: 'cam-22',
        F: null,
        inliers: new Uint32Array([]),
        inlierCount: 0,
      },
      {
        idA: 'αβ',
        idB: 'γ',
        F: [0.1, -0.2, 0.3, 0.4, -0.5, 0.6, 0.7, -0.8, 1.0],
        inliers: new Uint32Array([7, 9]),
        inlierCount: 1,
      },
    ];

    for (const record of cases) {
      const encoded = encodeMatchRecord(record);
      const padded = new Uint8Array(encoded.byteLength + 1);
      padded.set(encoded, 1);
      const decoded = decodeMatchRecord(padded.subarray(1));
      expect(decoded).toEqual(record);
    }
  });

  it('rejects invalid input records on encode', () => {
    expect(() =>
      encodeMatchRecord({
        idA: 'a',
        idB: 'b',
        inliers: new Uint32Array([0, 1]),
        inlierCount: 1,
        F: null,
      }),
    ).toThrow(/inlierCount > 0 requires a fundamental matrix F/i);
    expect(() =>
      encodeMatchRecord({
        idA: 'a',
        idB: 'b',
        inliers: new Uint32Array([1]),
        inlierCount: 1,
        F: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      }),
    ).toThrow(/inliers length/);
    expect(() =>
      encodeMatchRecord({
        idA: 'a',
        idB: 'b',
        inliers: new Uint32Array([]),
        inlierCount: 0,
        F: [1, 2, 3],
      }),
    ).toThrow(/F length/);
    expect(() =>
      encodeMatchRecord({
        idA: 'a',
        idB: 'b',
        inliers: new Uint32Array([]),
        inlierCount: 0,
        F: [1, 0, 0, 0, Number.NaN, 0, 0, 0, 1],
      }),
    ).toThrow(/F\[4\]: non-finite/i);
  });

  it('throws descriptive errors on corrupt match buffers', () => {
    expect(() => decodeMatchRecord(new Uint8Array(8))).toThrow(/truncated header/i);

    const encoded = encodeMatchRecord({
      idA: 'idA',
      idB: 'idB',
      F: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      inliers: new Uint32Array([4, 5]),
      inlierCount: 1,
    });

    const badMagic = encoded.slice();
    badMagic[3] = 0x58;
    expect(() => decodeMatchRecord(badMagic)).toThrow(/invalid magic/i);

    const badVersion = encoded.slice();
    new DataView(badVersion.buffer).setUint32(4, 2, true);
    expect(() => decodeMatchRecord(badVersion)).toThrow(/unsupported.*version/i);

    const badFlags = encoded.slice();
    new DataView(badFlags.buffer).setUint32(12, 4, true);
    expect(() => decodeMatchRecord(badFlags)).toThrow(/invalid flags/i);

    const missingFWithInliers = encodeMatchRecord({
      idA: 'idA',
      idB: 'idB',
      F: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      inliers: new Uint32Array([4, 5]),
      inlierCount: 1,
    });
    new DataView(missingFWithInliers.buffer).setUint32(12, 0, true);
    expect(() => decodeMatchRecord(missingFWithInliers)).toThrow(
      /inlierCount > 0 without fundamental matrix F/i,
    );

    const badF = encoded.slice();
    // offset = 24 (header) + 3 + 3 (ids) + 2 (pad) = 32
    new DataView(badF.buffer).setFloat64(32 + 8, Number.POSITIVE_INFINITY, true);
    expect(() => decodeMatchRecord(badF)).toThrow(/non-finite F\[1\]/i);

    expect(() => decodeMatchRecord(encoded.subarray(0, encoded.byteLength - 4))).toThrow(
      /unexpected byte length/i,
    );

    const badUtf8 = encoded.slice();
    badUtf8[24] = 0xff;
    expect(() => decodeMatchRecord(badUtf8)).toThrow(/invalid UTF-8/i);
  });

  it('round-trips SFMM weak flag while staying backward-compatible with v1 flags 0 and 1', () => {
    const weakWithF: SfmPairMatchRecord = {
      idA: 'img-1',
      idB: 'img-2',
      F: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      inliers: new Uint32Array([0, 1, 2, 3]),
      inlierCount: 2,
      weak: true,
    };
    const encodedWeak = encodeMatchRecord(weakWithF);
    expect(new DataView(encodedWeak.buffer).getUint32(12, true)).toBe(3);
    expect(decodeMatchRecord(encodedWeak)).toEqual(weakWithF);

    const weakEmpty: SfmPairMatchRecord = {
      idA: 'img-3',
      idB: 'img-4',
      F: null,
      inliers: new Uint32Array(0),
      inlierCount: 0,
      weak: true,
    };
    const encodedWeakEmpty = encodeMatchRecord(weakEmpty);
    expect(new DataView(encodedWeakEmpty.buffer).getUint32(12, true)).toBe(2);
    expect(decodeMatchRecord(encodedWeakEmpty)).toEqual(weakEmpty);

    // Legacy v1 record with flags=1 (hasF only) decodes without weak property.
    const legacy = encodeMatchRecord({
      idA: 'img-1',
      idB: 'img-2',
      F: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      inliers: new Uint32Array([0, 1]),
      inlierCount: 1,
    });
    expect(new DataView(legacy.buffer).getUint32(12, true)).toBe(1);
    const decodedLegacy = decodeMatchRecord(legacy);
    expect(decodedLegacy.weak).toBeUndefined();
    expect('weak' in decodedLegacy).toBe(false);
  });

  it('round-trips match batches via single-pass encodeMatchBatch and rejects non-finite F', async () => {
    const overlay = makeMemoryOverlay();
    const cache = createSfmCache(overlay);
    const records: SfmPairMatchRecord[] = [
      {
        idA: 'b',
        idB: 'a',
        F: [1, 0, 0, 0, 1, 0, 0, 0, 1],
        inliers: new Uint32Array([0, 1, 2, 3]),
        inlierCount: 2,
      },
      {
        idA: 'c',
        idB: 'd',
        F: null,
        inliers: new Uint32Array(0),
        inlierCount: 0,
      },
    ];
    await cache.writeMatchBatch('fp-1', records);
    const raw = overlay.files.get('sfm/matches/batch-fp-1.bin' as VfsPath)!;
    // Verify canonical ASCII 'SFMB' magic bytes.
    expect(Array.from(raw.subarray(0, 4))).toEqual([0x53, 0x46, 0x4d, 0x42]);
    const loaded = await cache.readMatchBatch('fp-1');
    expect(loaded.size).toBe(2);
    expect(loaded.get(pairCacheKey('a', 'b'))).toEqual(records[0]);
    expect(loaded.get(pairCacheKey('c', 'd'))).toEqual(records[1]);

    // Verify backwards compatibility with legacy reversed 'BMFS' header.
    const legacy = raw.slice();
    legacy.set([0x42, 0x4d, 0x46, 0x53], 0);
    await overlay.write('sfm/matches/batch-legacy.bin' as VfsPath, legacy);
    const loadedLegacy = await cache.readMatchBatch('legacy');
    expect(loadedLegacy.size).toBe(2);
    expect(loadedLegacy.get(pairCacheKey('a', 'b'))).toEqual(records[0]);
  });

  it('returns zero-copy subviews from decodeFeatureRecord for owned aligned buffers', () => {
    const record = makeFeatureRecord(2);
    const encoded = encodeFeatureRecord(record);
    const decoded = decodeFeatureRecord(encoded);
    expect(decoded.xyScaleRespAngle.buffer).toBe(encoded.buffer);
    expect(decoded.rgb.buffer).toBe(encoded.buffer);
    expect(decoded.descriptorsU8.buffer).toBe(encoded.buffer);
    expect(decoded.xyScaleRespAngle).toEqual(record.xyScaleRespAngle);
    expect(decoded.rgb).toEqual(record.rgb);
    expect(decoded.descriptorsU8).toEqual(record.descriptorsU8);

    // Subview input must copy rather than alias the outer buffer.
    const padded = new Uint8Array(encoded.byteLength + 8);
    padded.set(encoded, 4);
    const decodedSlice = decodeFeatureRecord(padded.subarray(4, 4 + encoded.byteLength));
    expect(decodedSlice.xyScaleRespAngle.buffer).not.toBe(padded.buffer);
    expect(decodedSlice.descriptorsU8.buffer).not.toBe(padded.buffer);
  });
});

describe('createSfmCache', () => {
  it('stores and reads feature entries and exposes cache prefixes', async () => {
    const overlay = makeMemoryOverlay();
    const cache = createSfmCache(overlay);

    expect(await cache.readFeatures('missing')).toBeNull();

    const feat = makeFeatureRecord(2);
    await cache.writeFeatures('img-a', feat);
    expect(await cache.readFeatures('img-a')).toEqual(feat);

    expect(SFM_MATCHES_PREFIX).toBe('sfm/matches');
    expect(SFM_CACHE_PREFIX).toBe('sfm');
  });

  it('propagates AbortError when signal is already aborted', async () => {
    const overlay = makeMemoryOverlay();
    const cache = createSfmCache(overlay);
    const controller = new AbortController();
    controller.abort();

    await expect(cache.readFeatures('k', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(
      cache.writeFeatures('k', makeFeatureRecord(0), controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    await expect(cache.readMatchBatch('b', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(cache.writeMatchBatch('b', [], controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('worker-direct OPFS helpers', () => {
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
    });
  });

  it('returns null when directory or file does not exist and round-trips after write', async () => {
    const mock = makeMockOpfsStorage();
    Object.defineProperty(globalThis, 'navigator', {
      value: { storage: mock.storage },
      configurable: true,
    });

    expect(await readFeaturesDirectFromOpfs('absent-dir', 'k1')).toBeNull();

    const feat = makeFeatureRecord(3);
    await writeFeaturesDirectToOpfs('sfm-dir', 'k1', feat);
    expect(await readFeaturesDirectFromOpfs('sfm-dir', 'missing')).toBeNull();
    expect(await readFeaturesDirectFromOpfs('sfm-dir', 'k1')).toEqual(feat);
  });

  it('aborts before touching storage when signal is aborted', async () => {
    const mock = makeMockOpfsStorage();
    Object.defineProperty(globalThis, 'navigator', {
      value: { storage: mock.storage },
      configurable: true,
    });

    const controller = new AbortController();
    controller.abort();
    await expect(
      writeFeaturesDirectToOpfs('sfm-dir', 'k1', makeFeatureRecord(0), controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    await expect(
      readFeaturesDirectFromOpfs('sfm-dir', 'k1', controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(mock.storage.getDirectory).not.toHaveBeenCalled();
  });

  it('reads descriptors in a single slice when knownCount is provided', async () => {
    const mock = makeMockOpfsStorage();
    Object.defineProperty(globalThis, 'navigator', {
      value: { storage: mock.storage },
      configurable: true,
    });

    const feat = makeFeatureRecord(3);
    await writeFeaturesDirectToOpfs('sfm-dir', 'k-desc', feat);

    const sliceSpy = vi.spyOn(Blob.prototype, 'slice');
    try {
      const desc = await readDescriptorsDirectFromOpfs('sfm-dir', 'k-desc', undefined, feat.count);
      expect(desc).toEqual(feat.descriptorsU8);
      expect(sliceSpy).toHaveBeenCalledTimes(1);

      sliceSpy.mockClear();
      const descTwoSlice = await readDescriptorsDirectFromOpfs('sfm-dir', 'k-desc');
      expect(descTwoSlice).toEqual(feat.descriptorsU8);
      expect(sliceSpy).toHaveBeenCalledTimes(2);
    } finally {
      sliceSpy.mockRestore();
    }

    await expect(
      readDescriptorsDirectFromOpfs('sfm-dir', 'k-desc', undefined, feat.count + 1),
    ).rejects.toThrow(/unexpected byte length/i);
  });

  it('does not poison opfsFeaturesDirCache when one caller aborts mid-resolution', async () => {
    const mock = makeMockOpfsStorage();
    let releaseGetDir!: () => void;
    const getDirGate = new Promise<void>((resolve) => {
      releaseGetDir = resolve;
    });
    const baseGetDir = mock.storage.getDirectory;
    let firstCall = true;
    mock.storage.getDirectory = vi.fn(async () => {
      if (firstCall) {
        firstCall = false;
        await getDirGate;
      }
      return baseGetDir();
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: { storage: mock.storage },
      configurable: true,
    });

    const cA = new AbortController();
    const cB = new AbortController();
    const feat = makeFeatureRecord(1);
    const pA = writeFeaturesDirectToOpfs('shared-dir', 'a', feat, cA.signal);
    const pB = writeFeaturesDirectToOpfs('shared-dir', 'b', feat, cB.signal);
    cA.abort();
    await expect(pA).rejects.toMatchObject({ name: 'AbortError' });
    releaseGetDir();
    await expect(pB).resolves.toBeUndefined();
    expect(await readFeaturesDirectFromOpfs('shared-dir', 'b')).toEqual(feat);
    expect(mock.storage.getDirectory).toHaveBeenCalledTimes(1);
  });
});
