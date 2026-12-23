import {
  hasErrorName,
  readBlobArrayBuffer,
  throwIfAborted,
  writeOpfsFile,
} from '../vfs/opfsIo';
import { assertVfsPath } from '../vfs/paths';
import type { VfsPath, WritableVfsOverlay } from '../vfs/types';
import type { SfmFeatureRecord, SfmPairMatchRecord } from './types';

export const SFM_CACHE_PREFIX = assertVfsPath('sfm');
export const SFM_FEATURES_PREFIX = assertVfsPath('sfm/features');
export const SFM_MATCHES_PREFIX = assertVfsPath('sfm/matches');

const FEATURE_MAGIC = [0x53, 0x46, 0x4d, 0x46] as const; // 'SFMF'
const FEATURE_VERSION = 1;
const FEATURE_HEADER_BYTES = 32;
const FEATURE_XY_STRIDE = 5;
const FEATURE_RGB_STRIDE = 3;
const FEATURE_DESC_STRIDE = 128;

const MATCH_MAGIC = [0x53, 0x46, 0x4d, 0x4d] as const; // 'SFMM'
const MATCH_VERSION = 1;
const MATCH_HEADER_BYTES = 24;
const MATCH_F_ELEMENTS = 9;
const MATCH_F_BYTES = MATCH_F_ELEMENTS * 8;

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const IS_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

function writeFloat32Le(
  out: Uint8Array,
  view: DataView,
  offset: number,
  src: Float32Array,
): void {
  if (IS_LITTLE_ENDIAN) {
    out.set(new Uint8Array(src.buffer, src.byteOffset, src.byteLength), offset);
  } else {
    for (let i = 0; i < src.length; i++) {
      view.setFloat32(offset + i * 4, src[i], true);
    }
  }
}

function readFloat32Le(
  input: Uint8Array,
  view: DataView,
  offset: number,
  length: number,
): Float32Array {
  const out = new Float32Array(length);
  if (length === 0) return out;
  if (IS_LITTLE_ENDIAN) {
    new Uint8Array(out.buffer).set(input.subarray(offset, offset + length * 4));
  } else {
    for (let i = 0; i < length; i++) {
      out[i] = view.getFloat32(offset + i * 4, true);
    }
  }
  return out;
}

function writeUint32Le(
  out: Uint8Array,
  view: DataView,
  offset: number,
  src: Uint32Array,
): void {
  if (IS_LITTLE_ENDIAN) {
    out.set(new Uint8Array(src.buffer, src.byteOffset, src.byteLength), offset);
  } else {
    for (let i = 0; i < src.length; i++) {
      view.setUint32(offset + i * 4, src[i], true);
    }
  }
}

function readUint32Le(
  input: Uint8Array,
  view: DataView,
  offset: number,
  length: number,
): Uint32Array {
  const out = new Uint32Array(length);
  if (length === 0) return out;
  if (IS_LITTLE_ENDIAN) {
    new Uint8Array(out.buffer).set(input.subarray(offset, offset + length * 4));
  } else {
    for (let i = 0; i < length; i++) {
      out[i] = view.getUint32(offset + i * 4, true);
    }
  }
  return out;
}

function writeFloat64ArrayLe(
  view: DataView,
  offset: number,
  src: readonly number[],
): void {
  for (let i = 0; i < src.length; i++) {
    view.setFloat64(offset + i * 8, src[i], true);
  }
}

function readFloat64ArrayLe(
  view: DataView,
  offset: number,
  length: number,
): number[] {
  const out = new Array<number>(length);
  for (let i = 0; i < length; i++) {
    out[i] = view.getFloat64(offset + i * 8, true);
  }
  return out;
}

function matchesMagic(bytes: Uint8Array, magic: readonly [number, number, number, number]): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === magic[0] &&
    bytes[1] === magic[1] &&
    bytes[2] === magic[2] &&
    bytes[3] === magic[3]
  );
}

function writeMagic(bytes: Uint8Array, magic: readonly [number, number, number, number]): void {
  bytes[0] = magic[0];
  bytes[1] = magic[1];
  bytes[2] = magic[2];
  bytes[3] = magic[3];
}

function assertNonNegativeUint32(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
    throw new Error(`Invalid ${label}: expected uint32, got ${value}.`);
  }
}

function sanitizeCacheSegment(raw: string): string {
  const replaced = raw.replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!replaced || replaced === '.' || replaced === '..') {
    throw new Error(`Invalid SfM cache key: ${JSON.stringify(raw)}`);
  }
  return replaced;
}

export function featureCachePath(key: string): VfsPath {
  return assertVfsPath(`sfm/features/${sanitizeCacheSegment(key)}.bin`);
}

export function matchCachePath(pairKey: string): VfsPath {
  return assertVfsPath(`sfm/matches/${sanitizeCacheSegment(pairKey)}.bin`);
}

/**
 * Canonical sorted pair key (locale-independent UTF-16 code unit ordering).
 */
export function pairCacheKey(idA: string, idB: string): string {
  return idA <= idB ? `${idA}__${idB}` : `${idB}__${idA}`;
}

/**
 * Encode an SfmFeatureRecord into the compact little-endian `SFMF` v1 binary format:
 *   Header (32 bytes): magic(4) + version(u32) + width(u32) + height(u32)
 *                      + detectScale(f64) + count(u32) + reserved(u32)
 *   Body: xyScaleRespAngle (count * 5 * f32) + rgb (count * 3 * u8) + descriptorsU8 (count * 128 * u8)
 */
export function encodeFeatureRecord(record: SfmFeatureRecord): Uint8Array<ArrayBuffer> {
  assertNonNegativeUint32(record.width, 'feature record width');
  assertNonNegativeUint32(record.height, 'feature record height');
  assertNonNegativeUint32(record.count, 'feature record count');
  if (!Number.isFinite(record.detectScale)) {
    throw new Error(`Invalid feature record detectScale: ${record.detectScale}.`);
  }
  const expectedXyLen = record.count * FEATURE_XY_STRIDE;
  const expectedRgbLen = record.count * FEATURE_RGB_STRIDE;
  const expectedDescLen = record.count * FEATURE_DESC_STRIDE;
  if (record.xyScaleRespAngle.length !== expectedXyLen) {
    throw new Error(
      `Invalid feature record xyScaleRespAngle length: expected ${expectedXyLen}, got ${record.xyScaleRespAngle.length}.`,
    );
  }
  if (record.rgb.length !== expectedRgbLen) {
    throw new Error(
      `Invalid feature record rgb length: expected ${expectedRgbLen}, got ${record.rgb.length}.`,
    );
  }
  if (record.descriptorsU8.length !== expectedDescLen) {
    throw new Error(
      `Invalid feature record descriptorsU8 length: expected ${expectedDescLen}, got ${record.descriptorsU8.length}.`,
    );
  }

  const xyBytes = expectedXyLen * 4;
  const totalBytes = FEATURE_HEADER_BYTES + xyBytes + expectedRgbLen + expectedDescLen;
  const buffer = new ArrayBuffer(totalBytes);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  writeMagic(bytes, FEATURE_MAGIC);
  view.setUint32(4, FEATURE_VERSION, true);
  view.setUint32(8, record.width, true);
  view.setUint32(12, record.height, true);
  view.setFloat64(16, record.detectScale, true);
  view.setUint32(24, record.count, true);
  view.setUint32(28, 0, true);

  let offset = FEATURE_HEADER_BYTES;
  writeFloat32Le(bytes, view, offset, record.xyScaleRespAngle);
  offset += xyBytes;
  bytes.set(record.rgb, offset);
  offset += expectedRgbLen;
  bytes.set(record.descriptorsU8, offset);

  return bytes;
}

/**
 * Decode an `SFMF` v1 binary record, throwing a descriptive error on corruption.
 */
export function decodeFeatureRecord(input: Uint8Array): SfmFeatureRecord {
  if (input.byteLength < FEATURE_HEADER_BYTES) {
    throw new Error(
      `Corrupt SfM feature record: truncated header (${input.byteLength} bytes < ${FEATURE_HEADER_BYTES}).`,
    );
  }
  if (!matchesMagic(input, FEATURE_MAGIC)) {
    throw new Error('Corrupt SfM feature record: invalid magic header (expected SFMF).');
  }
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const version = view.getUint32(4, true);
  if (version !== FEATURE_VERSION) {
    throw new Error(`Unsupported SfM feature record version: ${version} (expected ${FEATURE_VERSION}).`);
  }

  const width = view.getUint32(8, true);
  const height = view.getUint32(12, true);
  const detectScale = view.getFloat64(16, true);
  const count = view.getUint32(24, true);
  if (!Number.isFinite(detectScale)) {
    throw new Error(`Corrupt SfM feature record: non-finite detectScale (${detectScale}).`);
  }

  const xyLen = count * FEATURE_XY_STRIDE;
  const xyBytes = xyLen * 4;
  const rgbLen = count * FEATURE_RGB_STRIDE;
  const descLen = count * FEATURE_DESC_STRIDE;
  const expectedTotal = FEATURE_HEADER_BYTES + xyBytes + rgbLen + descLen;
  if (!Number.isSafeInteger(expectedTotal) || input.byteLength !== expectedTotal) {
    throw new Error(
      `Corrupt SfM feature record: unexpected byte length ${input.byteLength} (expected ${expectedTotal} for count=${count}).`,
    );
  }

  let offset = FEATURE_HEADER_BYTES;
  const canZeroCopy =
    IS_LITTLE_ENDIAN &&
    input.buffer instanceof ArrayBuffer &&
    input.byteOffset === 0 &&
    input.byteLength === input.buffer.byteLength &&
    (offset & 3) === 0;

  let xyScaleRespAngle: Float32Array;
  let rgb: Uint8Array;
  let descriptorsU8: Uint8Array;
  if (canZeroCopy) {
    xyScaleRespAngle = new Float32Array(input.buffer, offset, xyLen);
    offset += xyBytes;
    rgb = input.subarray(offset, offset + rgbLen);
    offset += rgbLen;
    descriptorsU8 = input.subarray(offset, offset + descLen);
  } else {
    xyScaleRespAngle = readFloat32Le(input, view, offset, xyLen);
    offset += xyBytes;
    rgb = new Uint8Array(rgbLen);
    rgb.set(input.subarray(offset, offset + rgbLen));
    offset += rgbLen;
    descriptorsU8 = new Uint8Array(descLen);
    descriptorsU8.set(input.subarray(offset, offset + descLen));
  }

  return { width, height, detectScale, count, xyScaleRespAngle, rgb, descriptorsU8 };
}

/**
 * Encode an SfmPairMatchRecord into the compact little-endian `SFMM` v1 binary format:
 *   Header (24 bytes): magic(4) + version(u32) + inlierCount(u32) + hasF(u32)
 *                      + idALen(u32) + idBLen(u32)
 *   Body: utf8(idA) + utf8(idB) + zero-pad to 4 bytes + F (9 * f64 if hasF)
 *         + inliers (inlierCount * 2 * u32)
 */
interface PreparedMatchEncode {
  readonly record: SfmPairMatchRecord;
  readonly idABytes: Uint8Array;
  readonly idBBytes: Uint8Array;
  readonly padBytes: number;
  readonly hasF: boolean;
  readonly byteLength: number;
}

function prepareMatchRecordEncode(record: SfmPairMatchRecord): PreparedMatchEncode {
  assertNonNegativeUint32(record.inlierCount, 'match record inlierCount');
  const expectedInlierLen = record.inlierCount * 2;
  if (record.inliers.length !== expectedInlierLen) {
    throw new Error(
      `Invalid match record inliers length: expected ${expectedInlierLen}, got ${record.inliers.length}.`,
    );
  }
  const hasF = record.F !== null;
  if (record.inlierCount > 0 && !hasF) {
    throw new Error('Invalid match record: inlierCount > 0 requires a fundamental matrix F.');
  }
  if (hasF) {
    if (record.F.length !== MATCH_F_ELEMENTS) {
      throw new Error(
        `Invalid match record F length: expected ${MATCH_F_ELEMENTS}, got ${record.F.length}.`,
      );
    }
    for (let i = 0; i < MATCH_F_ELEMENTS; i++) {
      if (!Number.isFinite(record.F[i])) {
        throw new Error(`Invalid match record F[${i}]: non-finite value (${record.F[i]}).`);
      }
    }
  }

  const idABytes = UTF8_ENCODER.encode(record.idA);
  const idBBytes = UTF8_ENCODER.encode(record.idB);
  const idsLen = idABytes.byteLength + idBBytes.byteLength;
  const padBytes = (4 - (idsLen % 4)) % 4;
  const fBytes = hasF ? MATCH_F_BYTES : 0;
  const inlierBytes = expectedInlierLen * 4;
  const byteLength = MATCH_HEADER_BYTES + idsLen + padBytes + fBytes + inlierBytes;
  return { record, idABytes, idBBytes, padBytes, hasF, byteLength };
}

function writeMatchRecordAt(
  bytes: Uint8Array,
  view: DataView,
  startOffset: number,
  prepared: PreparedMatchEncode,
): number {
  const { record, idABytes, idBBytes, padBytes, hasF, byteLength } = prepared;
  writeMagic(bytes.subarray(startOffset, startOffset + 4), MATCH_MAGIC);
  view.setUint32(startOffset + 4, MATCH_VERSION, true);
  view.setUint32(startOffset + 8, record.inlierCount, true);
  view.setUint32(startOffset + 12, hasF ? 1 : 0, true);
  view.setUint32(startOffset + 16, idABytes.byteLength, true);
  view.setUint32(startOffset + 20, idBBytes.byteLength, true);

  let offset = startOffset + MATCH_HEADER_BYTES;
  bytes.set(idABytes, offset);
  offset += idABytes.byteLength;
  bytes.set(idBBytes, offset);
  offset += idBBytes.byteLength + padBytes;

  if (hasF && record.F !== null) {
    writeFloat64ArrayLe(view, offset, record.F);
    offset += MATCH_F_BYTES;
  }

  writeUint32Le(bytes, view, offset, record.inliers);
  return startOffset + byteLength;
}

export function encodeMatchRecord(record: SfmPairMatchRecord): Uint8Array<ArrayBuffer> {
  const prepared = prepareMatchRecordEncode(record);
  const buffer = new ArrayBuffer(prepared.byteLength);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  writeMatchRecordAt(bytes, view, 0, prepared);
  return bytes;
}

/**
 * Decode an `SFMM` v1 binary record, throwing a descriptive error on corruption.
 */
export function decodeMatchRecord(input: Uint8Array): SfmPairMatchRecord {
  if (input.byteLength < MATCH_HEADER_BYTES) {
    throw new Error(
      `Corrupt SfM match record: truncated header (${input.byteLength} bytes < ${MATCH_HEADER_BYTES}).`,
    );
  }
  if (!matchesMagic(input, MATCH_MAGIC)) {
    throw new Error('Corrupt SfM match record: invalid magic header (expected SFMM).');
  }
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const version = view.getUint32(4, true);
  if (version !== MATCH_VERSION) {
    throw new Error(`Unsupported SfM match record version: ${version} (expected ${MATCH_VERSION}).`);
  }

  const inlierCount = view.getUint32(8, true);
  const hasF = view.getUint32(12, true);
  if (hasF !== 0 && hasF !== 1) {
    throw new Error(`Corrupt SfM match record: invalid hasF flag (${hasF}).`);
  }
  if (inlierCount > 0 && hasF === 0) {
    throw new Error('Corrupt SfM match record: inlierCount > 0 without fundamental matrix F.');
  }
  const idALen = view.getUint32(16, true);
  const idBLen = view.getUint32(20, true);
  const idsLen = idALen + idBLen;
  const padBytes = (4 - (idsLen % 4)) % 4;
  const fBytes = hasF === 1 ? MATCH_F_BYTES : 0;
  const inlierLen = inlierCount * 2;
  const inlierBytes = inlierLen * 4;
  const expectedTotal = MATCH_HEADER_BYTES + idsLen + padBytes + fBytes + inlierBytes;
  if (!Number.isSafeInteger(expectedTotal) || input.byteLength !== expectedTotal) {
    throw new Error(
      `Corrupt SfM match record: unexpected byte length ${input.byteLength} (expected ${expectedTotal}).`,
    );
  }

  let offset = MATCH_HEADER_BYTES;
  let idA: string;
  let idB: string;
  try {
    idA = UTF8_DECODER.decode(input.subarray(offset, offset + idALen));
    offset += idALen;
    idB = UTF8_DECODER.decode(input.subarray(offset, offset + idBLen));
    offset += idBLen + padBytes;
  } catch (error) {
    throw new Error(`Corrupt SfM match record: invalid UTF-8 camera ID (${String(error)}).`);
  }

  let fundamental: number[] | null = null;
  if (hasF === 1) {
    fundamental = readFloat64ArrayLe(view, offset, MATCH_F_ELEMENTS);
    for (let i = 0; i < MATCH_F_ELEMENTS; i++) {
      if (!Number.isFinite(fundamental[i])) {
        throw new Error(`Corrupt SfM match record: non-finite F[${i}] (${fundamental[i]}).`);
      }
    }
    offset += MATCH_F_BYTES;
  }

  const inliers = readUint32Le(input, view, offset, inlierLen);

  return { idA, idB, inliers, F: fundamental, inlierCount };
}

export interface SfmCache {
  readFeatures(key: string, signal?: AbortSignal): Promise<SfmFeatureRecord | null>;
  writeFeatures(key: string, record: SfmFeatureRecord, signal?: AbortSignal): Promise<void>;
  readMatches(idA: string, idB: string, signal?: AbortSignal): Promise<SfmPairMatchRecord | null>;
  writeMatches(record: SfmPairMatchRecord, signal?: AbortSignal): Promise<void>;
  readMatchBatch(batchKey: string, signal?: AbortSignal): Promise<Map<string, SfmPairMatchRecord>>;
  writeMatchBatch(
    batchKey: string,
    records: Iterable<SfmPairMatchRecord>,
    signal?: AbortSignal,
  ): Promise<void>;
  clearMatches(signal?: AbortSignal): Promise<void>;
  clearAll(signal?: AbortSignal): Promise<void>;
}

const MATCH_BATCH_MAGIC = [0x53, 0x46, 0x4d, 0x42] as const; // 'SFMB'
const MATCH_BATCH_LEGACY_MAGIC = [0x42, 0x4d, 0x46, 0x53] as const; // legacy reversed 'BMFS'
const MATCH_BATCH_VERSION = 1;

function matchBatchPath(batchKey: string): VfsPath {
  return assertVfsPath(`${SFM_MATCHES_PREFIX}/batch-${sanitizeCacheSegment(batchKey)}.bin`);
}

function encodeMatchBatch(records: Iterable<SfmPairMatchRecord>): Uint8Array<ArrayBuffer> {
  const preparedList: PreparedMatchEncode[] = [];
  let totalBytes = 12; // magic(4) + version(4) + count(4)
  for (const record of records) {
    const prepared = prepareMatchRecordEncode(record);
    preparedList.push(prepared);
    totalBytes += 4 + prepared.byteLength;
  }
  const buffer = new ArrayBuffer(totalBytes);
  const out = new Uint8Array(buffer);
  const view = new DataView(buffer);
  writeMagic(out, MATCH_BATCH_MAGIC);
  view.setUint32(4, MATCH_BATCH_VERSION, true);
  view.setUint32(8, preparedList.length, true);
  let offset = 12;
  for (const prepared of preparedList) {
    view.setUint32(offset, prepared.byteLength, true);
    offset += 4;
    offset = writeMatchRecordAt(out, view, offset, prepared);
  }
  return out;
}

function decodeMatchBatch(raw: Uint8Array): Map<string, SfmPairMatchRecord> {
  const out = new Map<string, SfmPairMatchRecord>();
  if (raw.byteLength < 12) return out;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (
    (!matchesMagic(raw, MATCH_BATCH_MAGIC) && !matchesMagic(raw, MATCH_BATCH_LEGACY_MAGIC)) ||
    view.getUint32(4, true) !== MATCH_BATCH_VERSION
  ) {
    return out;
  }
  const count = view.getUint32(8, true);
  let offset = 12;
  for (let i = 0; i < count; i++) {
    if (offset + 4 > raw.byteLength) break;
    const len = view.getUint32(offset, true);
    offset += 4;
    if (offset + len > raw.byteLength) break;
    try {
      const rec = decodeMatchRecord(raw.subarray(offset, offset + len));
      out.set(pairCacheKey(rec.idA, rec.idB), rec);
    } catch {
      break;
    }
    offset += len;
  }
  return out;
}

export function createSfmCache(overlay: WritableVfsOverlay): SfmCache {
  return {
    async readFeatures(key, signal) {
      throwIfAborted(signal);
      const file = await overlay.readFile(featureCachePath(key), { signal });
      if (!file) return null;
      throwIfAborted(signal);
      const buffer = await readBlobArrayBuffer(file);
      throwIfAborted(signal);
      return decodeFeatureRecord(new Uint8Array(buffer));
    },

    async writeFeatures(key, record, signal) {
      throwIfAborted(signal);
      const bytes = encodeFeatureRecord(record);
      await overlay.write(featureCachePath(key), bytes, signal);
    },

    async readMatches(idA, idB, signal) {
      throwIfAborted(signal);
      const file = await overlay.readFile(matchCachePath(pairCacheKey(idA, idB)), { signal });
      if (!file) return null;
      throwIfAborted(signal);
      const buffer = await readBlobArrayBuffer(file);
      throwIfAborted(signal);
      return decodeMatchRecord(new Uint8Array(buffer));
    },

    async writeMatches(record, signal) {
      throwIfAborted(signal);
      const bytes = encodeMatchRecord(record);
      await overlay.write(matchCachePath(pairCacheKey(record.idA, record.idB)), bytes, signal);
    },

    async readMatchBatch(batchKey, signal) {
      throwIfAborted(signal);
      const file = await overlay.readFile(matchBatchPath(batchKey), { signal });
      if (!file) return new Map();
      throwIfAborted(signal);
      const buffer = await readBlobArrayBuffer(file);
      throwIfAborted(signal);
      return decodeMatchBatch(new Uint8Array(buffer));
    },

    async writeMatchBatch(batchKey, records, signal) {
      throwIfAborted(signal);
      const bytes = encodeMatchBatch(records);
      await overlay.write(matchBatchPath(batchKey), bytes, signal);
    },

    async clearMatches(signal) {
      throwIfAborted(signal);
      await overlay.removePrefix(SFM_MATCHES_PREFIX, signal);
    },

    async clearAll(signal) {
      throwIfAborted(signal);
      await overlay.removePrefix(SFM_CACHE_PREFIX, signal);
    },
  };
}

const opfsFeaturesDirCache = new Map<
  string,
  { readonly storage: StorageManager; readonly promise: Promise<FileSystemDirectoryHandle> }
>();

function invalidateOpfsFeaturesDirCache(dirName: string): void {
  opfsFeaturesDirCache.delete(dirName);
}

async function resolveOpfsFeaturesDir(
  dirName: string,
  create: boolean,
  signal?: AbortSignal,
): Promise<FileSystemDirectoryHandle | null> {
  const storage = navigator.storage;
  const cached = opfsFeaturesDirCache.get(dirName);
  if (cached && cached.storage === storage) {
    try {
      return await cached.promise;
    } catch {
      opfsFeaturesDirCache.delete(dirName);
    }
  } else if (cached) {
    opfsFeaturesDirCache.delete(dirName);
  }

  const resolvePromise = (async () => {
    throwIfAborted(signal);
    const opfsRoot = await storage.getDirectory();
    throwIfAborted(signal);
    const overlayDir = await opfsRoot.getDirectoryHandle(dirName, { create });
    throwIfAborted(signal);
    const sfmDir = await overlayDir.getDirectoryHandle('sfm', { create });
    throwIfAborted(signal);
    return sfmDir.getDirectoryHandle('features', { create });
  })();

  if (create) {
    opfsFeaturesDirCache.set(dirName, { storage, promise: resolvePromise });
  }
  try {
    const handle = await resolvePromise;
    if (!create) {
      opfsFeaturesDirCache.set(dirName, { storage, promise: resolvePromise });
    }
    return handle;
  } catch (error) {
    const entry = opfsFeaturesDirCache.get(dirName);
    if (entry && entry.promise === resolvePromise) {
      opfsFeaturesDirCache.delete(dirName);
    }
    if (!create && hasErrorName(error, 'NotFoundError')) {
      return null;
    }
    throw error;
  }
}

function featureFileName(key: string): string {
  return `${sanitizeCacheSegment(key)}.bin`;
}

/**
 * Worker-direct OPFS write helper for feature records (uses SyncAccessHandle inside workers).
 */
export async function writeFeaturesDirectToOpfs(
  dirName: string,
  key: string,
  record: SfmFeatureRecord,
  signal?: AbortSignal,
  options?: { readonly durable?: boolean },
): Promise<void> {
  throwIfAborted(signal);
  const bytes = encodeFeatureRecord(record);
  const fileName = featureFileName(key);
  let featuresDir = await resolveOpfsFeaturesDir(dirName, true, signal);
  throwIfAborted(signal);
  let handle: FileSystemFileHandle;
  try {
    handle = await featuresDir!.getFileHandle(fileName, { create: true });
  } catch (error) {
    invalidateOpfsFeaturesDirCache(dirName);
    throwIfAborted(signal);
    featuresDir = await resolveOpfsFeaturesDir(dirName, true, signal);
    if (!featuresDir) throw error;
    handle = await featuresDir.getFileHandle(fileName, { create: true });
  }
  throwIfAborted(signal);
  await writeOpfsFile(handle, bytes, signal, { durable: options?.durable ?? false });
}

/**
 * Worker-direct OPFS read helper for feature records. Returns null if directory or file is missing.
 */
export async function readFeaturesDirectFromOpfs(
  dirName: string,
  key: string,
  signal?: AbortSignal,
): Promise<SfmFeatureRecord | null> {
  throwIfAborted(signal);
  const fileName = featureFileName(key);
  const featuresDir = await resolveOpfsFeaturesDir(dirName, false, signal);
  if (!featuresDir) return null;
  throwIfAborted(signal);
  let handle: FileSystemFileHandle;
  try {
    handle = await featuresDir.getFileHandle(fileName, { create: false });
  } catch (error) {
    if (hasErrorName(error, 'NotFoundError')) {
      return null;
    }
    invalidateOpfsFeaturesDirCache(dirName);
    throw error;
  }
  throwIfAborted(signal);
  const file = await handle.getFile();
  throwIfAborted(signal);
  const buffer = await readBlobArrayBuffer(file);
  throwIfAborted(signal);
  return decodeFeatureRecord(new Uint8Array(buffer));
}

const FEATURE_META_BYTES_PER_KP = FEATURE_XY_STRIDE * 4 + FEATURE_RGB_STRIDE; // 23 bytes

/**
 * Worker-direct OPFS read helper that slices only the descriptor payload
 * (`file.slice(32 + count * 23)`), avoiding reading/decoding keypoints and RGB
 * when only descriptors are needed (e.g., VLAD codebook sampling or matching).
 * When `knownCount` is supplied, reads only the descriptor slice (1 slice read).
 */
export async function readDescriptorsDirectFromOpfs(
  dirName: string,
  key: string,
  signal?: AbortSignal,
  knownCount?: number,
): Promise<Uint8Array | null> {
  throwIfAborted(signal);
  const fileName = featureFileName(key);
  const featuresDir = await resolveOpfsFeaturesDir(dirName, false, signal);
  if (!featuresDir) return null;
  throwIfAborted(signal);
  let handle: FileSystemFileHandle;
  try {
    handle = await featuresDir.getFileHandle(fileName, { create: false });
  } catch (error) {
    if (hasErrorName(error, 'NotFoundError')) {
      return null;
    }
    invalidateOpfsFeaturesDirCache(dirName);
    throw error;
  }
  throwIfAborted(signal);
  const file = await handle.getFile();
  throwIfAborted(signal);
  if (file.size < FEATURE_HEADER_BYTES) {
    throw new Error(
      `Corrupt SfM feature record: truncated header (${file.size} bytes < ${FEATURE_HEADER_BYTES}).`,
    );
  }
  let count: number;
  if (typeof knownCount === 'number' && Number.isInteger(knownCount) && knownCount >= 0) {
    count = knownCount;
  } else {
    const headerBuf = await readBlobArrayBuffer(file.slice(0, FEATURE_HEADER_BYTES));
    throwIfAborted(signal);
    const headerBytes = new Uint8Array(headerBuf);
    if (!matchesMagic(headerBytes, FEATURE_MAGIC)) {
      throw new Error('Corrupt SfM feature record: invalid magic header (expected SFMF).');
    }
    const view = new DataView(headerBuf);
    const version = view.getUint32(4, true);
    if (version !== FEATURE_VERSION) {
      throw new Error(`Unsupported SfM feature record version: ${version} (expected ${FEATURE_VERSION}).`);
    }
    count = view.getUint32(24, true);
  }
  const descOffset = FEATURE_HEADER_BYTES + count * FEATURE_META_BYTES_PER_KP;
  const descBytes = count * FEATURE_DESC_STRIDE;
  const expectedTotal = descOffset + descBytes;
  if (!Number.isSafeInteger(expectedTotal) || file.size !== expectedTotal) {
    throw new Error(
      `Corrupt SfM feature record: unexpected byte length ${file.size} (expected ${expectedTotal} for count=${count}).`,
    );
  }
  if (count === 0) return new Uint8Array(0);
  const descBuf = await readBlobArrayBuffer(file.slice(descOffset, expectedTotal));
  throwIfAborted(signal);
  return new Uint8Array(descBuf);
}
