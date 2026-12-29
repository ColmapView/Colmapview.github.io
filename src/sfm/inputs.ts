import type { DatasetManager } from '../dataset/DatasetManager';
import { MAX_CAMERA_MEDIA_BYTES } from '../dataset/importers/sourceAccess';
import type { DatasetAccessError } from '../dataset/media/types';
import {
  getActiveMediaEntries,
  type MediaEntry,
  type MediaLayer,
  type MediaMaskBinding,
} from '../store/core/sceneLayers';
import { anySignal, createAbortError as createSharedAbortError, timeoutSignal } from '../utils/abortSignals';
import { formatMiB } from '../utils/formatBytes';
import { isTiffBytes, readPhotoMetadata } from '../utils/imageDimensions';
import { readBlobArrayBuffer } from '../vfs/opfsIo';
import {
  bakeUprightPhoto,
  normalizedRegisteredName,
  orientedDimensions,
  type BakedPhotoResult,
} from '../vfs/exifBake';
import type { VfsPath, WritableVfsOverlay } from '../vfs/types';
import type { SfmProgress, SfmSettings } from './types';

export const SFM_MAX_PHOTO_BYTES = MAX_CAMERA_MEDIA_BYTES;
export const SFM_PHOTO_TIMEOUT_MS = 90_000;
export const SFM_REMOTE_CONCURRENCY = 6;
export const SFM_BLOB_HANDOFF_MAX_BYTES = 128 * 1024 * 1024;
const HEADER_SLICE_BYTES = 64 * 1024;

function isTiffFileNameOrType(file: File): boolean {
  return /tiff/i.test(file.type ?? '') || /\.tiff?$/i.test(file.name ?? '');
}

const MAX_EXIF_CHUNK_BYTES = 4 * 1024 * 1024;
const MAX_CONTAINER_SCAN_CHUNKS = 8192;

function isPngHeader(head: Uint8Array): boolean {
  return (
    head.length >= 8 &&
    head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 &&
    head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a
  );
}

function isWebpWithExifFlag(head: Uint8Array): boolean {
  return (
    head.length >= 21 &&
    head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
    head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50 &&
    head[12] === 0x56 && head[13] === 0x50 && head[14] === 0x38 && head[15] === 0x58 &&
    (head[20] & 0x08) !== 0
  );
}

/**
 * Scan RIFF chunks via 8-byte `file.slice` reads to locate a trailing WebP `EXIF` chunk
 * past the initial 64 KiB header window without reading the entire image payload.
 * Returns a minimal synthetic WebP (`RIFF`/`WEBP`/`VP8X`/`EXIF`) container or `null`.
 */
export async function probeWebpExifContainer(
  file: Blob,
  head: Uint8Array,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!isWebpWithExifFlag(head) || head.length < 30) return null;
  let offset = 12;
  for (let i = 0; i < MAX_CONTAINER_SCAN_CHUNKS && offset + 8 <= file.size; i++) {
    signal?.throwIfAborted();
    let hdr: Uint8Array;
    if (offset + 8 <= head.length) {
      hdr = head.subarray(offset, offset + 8);
    } else {
      hdr = new Uint8Array(await readBlobArrayBuffer(file.slice(offset, offset + 8)));
      if (hdr.length < 8) return null;
    }
    const chunkLen = (hdr[4] | (hdr[5] << 8) | (hdr[6] << 16) | (hdr[7] << 24)) >>> 0;
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkLen;
    if (dataEnd > file.size) return null;
    // 'EXIF'
    if (hdr[0] === 0x45 && hdr[1] === 0x58 && hdr[2] === 0x49 && hdr[3] === 0x46) {
      if (chunkLen === 0 || chunkLen > MAX_EXIF_CHUNK_BYTES) return null;
      const exifBytes =
        dataEnd <= head.length
          ? head.subarray(dataStart, dataEnd)
          : new Uint8Array(await readBlobArrayBuffer(file.slice(dataStart, dataEnd)));
      if (exifBytes.length !== chunkLen) return null;
      const pad = chunkLen & 1;
      const total = 12 + 18 + 8 + chunkLen + pad;
      const out = new Uint8Array(total);
      const view = new DataView(out.buffer);
      out.set([0x52, 0x49, 0x46, 0x46], 0); // 'RIFF'
      view.setUint32(4, total - 8, true);
      out.set([0x57, 0x45, 0x42, 0x50], 8); // 'WEBP'
      out.set(head.subarray(12, 30), 12); // original VP8X chunk (18 bytes)
      out.set([0x45, 0x58, 0x49, 0x46], 30); // 'EXIF'
      view.setUint32(34, chunkLen, true);
      out.set(exifBytes, 38);
      return out;
    }
    const next = dataEnd + (chunkLen & 1);
    if (next <= offset) return null;
    offset = next;
  }
  return null;
}

/**
 * Scan PNG 8-byte chunk headers via `file.slice`, skipping `IDAT` bodies so large PNGs
 * are never read entirely into RAM just to check for an `eXIf` chunk.
 * Returns a minimal synthetic PNG (`sig` + `IHDR` + `eXIf` + `IEND`) or `null`.
 */
export async function probePngExifContainer(
  file: Blob,
  head: Uint8Array,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!isPngHeader(head)) return null;
  let offset = 8;
  for (let i = 0; i < MAX_CONTAINER_SCAN_CHUNKS && offset + 8 <= file.size; i++) {
    signal?.throwIfAborted();
    let hdr: Uint8Array;
    if (offset + 8 <= head.length) {
      hdr = head.subarray(offset, offset + 8);
    } else {
      hdr = new Uint8Array(await readBlobArrayBuffer(file.slice(offset, offset + 8)));
      if (hdr.length < 8) return null;
    }
    const chunkLen = ((hdr[0] << 24) | (hdr[1] << 16) | (hdr[2] << 8) | hdr[3]) >>> 0;
    const t0 = hdr[4], t1 = hdr[5], t2 = hdr[6], t3 = hdr[7];
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkLen;
    if (dataEnd > file.size) return null;
    // 'IEND'
    if (t0 === 0x49 && t1 === 0x45 && t2 === 0x4e && t3 === 0x44) return null;
    // 'eXIf'
    if (t0 === 0x65 && t1 === 0x58 && t2 === 0x49 && t3 === 0x66) {
      if (chunkLen === 0 || chunkLen > MAX_EXIF_CHUNK_BYTES) return null;
      const exifBytes =
        dataEnd <= head.length
          ? head.subarray(dataStart, dataEnd)
          : new Uint8Array(await readBlobArrayBuffer(file.slice(dataStart, dataEnd)));
      if (exifBytes.length !== chunkLen) return null;
      const hasIhdr =
        head.length >= 33 &&
        head[12] === 0x49 && head[13] === 0x48 && head[14] === 0x44 && head[15] === 0x52;
      const ihdrLen = hasIhdr ? 25 : 0;
      const total = 8 + ihdrLen + (12 + chunkLen) + 12;
      const out = new Uint8Array(total);
      const view = new DataView(out.buffer);
      out.set(head.subarray(0, 8), 0);
      let cursor = 8;
      if (hasIhdr) {
        out.set(head.subarray(8, 33), cursor);
        cursor += 25;
      }
      view.setUint32(cursor, chunkLen, false);
      out.set([0x65, 0x58, 0x49, 0x66], cursor + 4);
      out.set(exifBytes, cursor + 8);
      cursor += 12 + chunkLen; // leaves 4-byte CRC placeholder
      out.set([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82], cursor);
      return out;
    }
    const next = dataEnd + 4;
    if (next <= offset) return null;
    offset = next;
  }
  return null;
}

/**
 * Zero-alloc synchronous JPEG header probe for EXIF-free JPEGs (no APP1 segment
 * before Start Of Scan). Returns `{ width, height, orientation: 1 }` iff a valid
 * SOF frame header AND SOS/EOI are reached with zero `0xFFE1` (APP1) segments.
 */
function parseJpegHeaderFast(
  head: Uint8Array,
): { readonly width: number; readonly height: number; readonly orientation: 1 } | null {
  const len = head.length;
  if (len < 4 || head[0] !== 0xff || head[1] !== 0xd8) return null;
  let i = 2;
  let width = 0;
  let height = 0;
  while (i + 1 < len) {
    if (head[i] !== 0xff) return null;
    while (i < len && head[i] === 0xff) i += 1;
    if (i >= len) return null;
    const marker = head[i++];
    if (marker === 0xe1) return null; // APP1 (EXIF / XMP) present -> full parser path.
    if (marker === 0xda || marker === 0xd9) {
      return width > 0 && height > 0 ? { width, height, orientation: 1 } : null;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (i + 1 >= len) return null;
    const segLen = (head[i] << 8) | head[i + 1];
    if (segLen < 2 || i + segLen > len) return null;
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc &&
      segLen >= 8
    ) {
      height = (head[i + 3] << 8) | head[i + 4];
      width = (head[i + 5] << 8) | head[i + 6];
    }
    i += segLen;
  }
  return null;
}

/**
 * Fast container scan to decide whether EXIF could appear past the header slice.
 * JPEG APP1 must precede SOS (0xFFDA); WebP marks EXIF in VP8X flags bit 3 (0x08);
 * PNG checks whether an IEND chunk was reached without an eXIf chunk.
 */
function canHaveTrailingExif(head: Uint8Array): boolean {
  const len = head.length;
  // JPEG: 0xFF 0xD8
  if (len >= 4 && head[0] === 0xff && head[1] === 0xd8) {
    let i = 2;
    while (i + 1 < len) {
      if (head[i] !== 0xff) return false;
      while (i < len && head[i] === 0xff) i += 1;
      if (i >= len) return true;
      const marker = head[i++];
      if (marker === 0xda) return false; // Start Of Scan reached without EXIF.
      if (marker === 0xd9) return false; // EOI reached.
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
      if (i + 1 >= len) return true;
      const segLen = (head[i] << 8) | head[i + 1];
      if (segLen < 2) return false;
      i += segLen;
    }
    return true;
  }
  // PNG: handled via probePngExifContainer skipping IDAT bodies.
  if (isPngHeader(head)) {
    return false;
  }
  // WebP: 'RIFF' .... 'WEBP' (handled via probeWebpExifContainer when VP8X EXIF bit is set).
  if (
    len >= 21 &&
    head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
    head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
  ) {
    return isWebpWithExifFlag(head);
  }
  return true;
}

function defaultLocalConcurrency(): number {
  const hw =
    typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
      ? navigator.hardwareConcurrency
      : 4;
  return Math.min(20, Math.max(4, hw));
}

export interface SfmBlobHandoffCache {
  set(key: VfsPath, file: File): void;
  take(key: VfsPath): File | null;
  clear(): void;
  readonly totalBytes: number;
}

/**
 * Bounded FIFO/LRU in-memory cache for handing fetched photo blobs from Stage 1
 * (EXIF/dimension probing) directly to Stage 2 (feature detection) on non-local
 * sources so remote/ZIP photos are never downloaded or decompressed twice.
 */
export function createSfmBlobHandoffCache(
  maxBytes: number = SFM_BLOB_HANDOFF_MAX_BYTES,
): SfmBlobHandoffCache {
  const entries = new Map<VfsPath, File>();
  let totalBytes = 0;
  return {
    get totalBytes() {
      return totalBytes;
    },
    set(key, file) {
      const prev = entries.get(key);
      if (prev) {
        totalBytes = Math.max(0, totalBytes - prev.size);
        entries.delete(key);
      }
      if (file.size <= 0 || file.size > maxBytes) return;
      while (totalBytes + file.size > maxBytes && entries.size > 0) {
        const oldestKey = entries.keys().next().value;
        if (oldestKey === undefined) break;
        const oldest = entries.get(oldestKey)!;
        totalBytes = Math.max(0, totalBytes - oldest.size);
        entries.delete(oldestKey);
      }
      if (totalBytes + file.size <= maxBytes) {
        entries.set(key, file);
        totalBytes += file.size;
      }
    },
    take(key) {
      const file = entries.get(key);
      if (!file) return null;
      entries.delete(key);
      totalBytes = Math.max(0, totalBytes - file.size);
      return file;
    },
    clear() {
      entries.clear();
      totalBytes = 0;
    },
  };
}

export interface PreparedSfmPhoto {
  readonly uuid: string;
  readonly path: VfsPath;
  readonly effectivePath: VfsPath;
  readonly registeredName: string;
  readonly width: number;
  readonly height: number;
  readonly orientation: number;
  readonly wasBaked: boolean;
  readonly sensorId: number;
  readonly sensorGroupKey: string;
  readonly metadata: Record<string, unknown>;
  readonly sensor: Record<string, unknown> | null;
  readonly hasMask: boolean;
  readonly mask?: MediaMaskBinding;
}

export interface PreparedSfmSensorGroup {
  readonly sensorId: number;
  readonly groupKey: string;
  readonly width: number;
  readonly height: number;
  readonly sensor: Record<string, unknown> | null;
}

export interface PreparedSfmMediaResult {
  readonly photos: readonly PreparedSfmPhoto[];
  readonly sensors: ReadonlyMap<number, PreparedSfmSensorGroup>;
  readonly sensorIdByGroupKey: ReadonlyMap<string, number>;
  readonly uuidToPath: ReadonlyMap<string, VfsPath>;
  readonly pathToUuid: ReadonlyMap<VfsPath, string>;
}

export interface BakeUprightPhotoArgs {
  readonly orientation: number;
  readonly hashKey: string;
  readonly overlay: WritableVfsOverlay;
  readonly signal?: AbortSignal;
}

export type BakeUprightPhotoFn = (
  file: File,
  args: BakeUprightPhotoArgs,
) => Promise<BakedPhotoResult | null>;

export interface PrepareSfmMediaMetadataOptions {
  readonly signal?: AbortSignal;
  readonly concurrency?: number;
  readonly maxPhotoBytes?: number;
  readonly photoTimeoutMs?: number;
  readonly onProgress?: (progress: SfmProgress) => void;
  readonly createUuid?: (entry: MediaEntry, index: number) => string;
  readonly seedSensorIds?: ReadonlyMap<string, number>;
  /** Optional header probe override for unit tests. */
  readonly readMetadata?: (blob: Blob) => Promise<{
    readonly size: { readonly width: number; readonly height: number } | null;
    readonly orientation: number;
  }>;
  /** Optional upright baking override for unit tests. */
  readonly bakePhoto?: BakeUprightPhotoFn;
  /** Optional bounded cache to hand off fetched blobs from Stage 1 to Stage 2 for non-local sources. */
  readonly blobHandoff?: SfmBlobHandoffCache;
  /**
   * Optional streaming hook invoked as each photo finishes Stage 1 prep so Stage 2
   * feature extraction can overlap with remaining Stage 1 reads. `sensorId` is 0
   * until deterministic assignment finishes at the end of `prepareSfmMediaMetadata`.
   */
  readonly onPhotoPrepared?: (
    photo: PreparedSfmPhoto,
    index: number,
    blob: Blob | null,
  ) => void | Promise<void>;
}

interface RawPreparedPhoto {
  readonly uuid: string;
  readonly path: VfsPath;
  readonly effectivePath: VfsPath;
  readonly registeredName: string;
  readonly width: number;
  readonly height: number;
  readonly orientation: number;
  readonly wasBaked: boolean;
  readonly sensorGroupKey: string;
  readonly metadata: Record<string, unknown>;
  readonly sensor: Record<string, unknown> | null;
  readonly hasMask: boolean;
  readonly mask?: MediaMaskBinding;
}

type SfmDatasetReader = Pick<DatasetManager, 'getOriginalImage' | 'getSourceType'>;

interface MetadataModule {
  extractMetadata(
    file: Blob | ArrayBuffer | Uint8Array,
    url: string,
    presetDims?: { width: number; height: number } | null,
  ): Promise<Record<string, unknown>>;
}

interface SensorModule {
  sensorGroupOf(meta: Record<string, unknown>, name?: string): unknown;
  sensorFromExif(meta: Record<string, unknown>): Record<string, unknown> | null;
}

let defaultUuidCounter = 0;

function defaultCreateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  defaultUuidCounter += 1;
  return `sfm-photo-${Date.now().toString(36)}-${defaultUuidCounter.toString(36)}`;
}

export function hashStableString(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function makeHashKey(path: VfsPath, file: File, orientation: number): string {
  return hashStableString(`${path}|${file.size}|${file.lastModified}|${orientation}`);
}

function extractSensorGroupKey(raw: unknown): string | null {
  if (typeof raw === 'string') {
    return raw.length > 0 ? raw : null;
  }
  if (raw && typeof raw === 'object' && 'key' in raw) {
    const key = (raw as { key?: unknown }).key;
    return typeof key === 'string' && key.length > 0 ? key : null;
  }
  return null;
}

function createAbortError(signal: AbortSignal): Error {
  if (signal.reason instanceof Error) return signal.reason;
  if (typeof signal.reason === 'string' && signal.reason.length > 0) {
    return createSharedAbortError(signal.reason);
  }
  return createSharedAbortError('The operation was aborted.');
}

function defaultBakePhoto(
  file: File,
  args: BakeUprightPhotoArgs,
): Promise<BakedPhotoResult | null> {
  return bakeUprightPhoto(file, args);
}

/**
 * Stream active scene photos with bounded concurrency to probe dimensions,
 * EXIF orientation, camera/sensor metadata, and GPS tags.
 *
 * Raw `File` references are dropped immediately after probing each photo so
 * full-resolution source images are never retained simultaneously in RAM.
 */
export async function prepareSfmMediaMetadata(
  mediaLayer: MediaLayer,
  dataset: SfmDatasetReader,
  overlay: WritableVfsOverlay,
  settings: SfmSettings,
  options: PrepareSfmMediaMetadataOptions = {},
): Promise<PreparedSfmMediaResult> {
  const {
    signal,
    maxPhotoBytes = SFM_MAX_PHOTO_BYTES,
    photoTimeoutMs = SFM_PHOTO_TIMEOUT_MS,
    onProgress,
    createUuid = defaultCreateUuid,
    readMetadata = readPhotoMetadata,
    bakePhoto = defaultBakePhoto,
    blobHandoff,
    onPhotoPrepared,
  } = options;

  signal?.throwIfAborted();

  const entries = getActiveMediaEntries(mediaLayer);
  const total = entries.length;
  if (total === 0) {
    return {
      photos: [],
      sensors: new Map(),
      sensorIdByGroupKey: new Map(options.seedSensorIds),
      uuidToPath: new Map(),
      pathToUuid: new Map(),
    };
  }

  const [{ extractMetadata }, { sensorGroupOf, sensorFromExif }] = await Promise.all([
    import('websfm-core/metadata') as Promise<MetadataModule>,
    import('websfm-core/sensor') as Promise<SensorModule>,
  ]);

  signal?.throwIfAborted();

  const sourceType = dataset.getSourceType();
  const isRemote = sourceType === 'url' || sourceType === 'manifest';
  const keepBlobHandoff = Boolean(blobHandoff && sourceType !== 'local' && sourceType !== null);
  const concurrency = Math.max(
    1,
    Math.min(
      total,
      Math.floor(options.concurrency ?? (isRemote ? SFM_REMOTE_CONCURRENCY : defaultLocalConcurrency())),
    ),
  );

  onProgress?.({
    stage: 'normalizing',
    label: `Preparing photos (0/${total})`,
    completed: 0,
    total,
  });

  const rawResults = new Array<RawPreparedPhoto>(total);
  const existingNames = new Set<string>(entries.map((entry) => entry.effectiveName ?? entry.registeredName));
  let nextIndex = 0;
  let completed = 0;

  async function processEntry(index: number): Promise<void> {
    const entry = entries[index];
    const uuid = createUuid(entry, index);
    const photoTimeoutSignal = timeoutSignal(photoTimeoutMs);
    const photoSignal = signal ? anySignal([signal, photoTimeoutSignal]) : photoTimeoutSignal;

    let readError: DatasetAccessError | null = null;
    let file: File | null = null;
    let handoffFile: File | null = null;
    let preparedBlob: File | null = null;
    try {
      photoSignal.throwIfAborted();
      // If a photo was already baked upright and we still have its original raw EXIF cached,
      // reuse that metadata so Extend/re-run never loses focal length/make/model/GPS.
      const reuseCachedExif = Boolean(entry.effectivePath && entry.rawExifMetadata);
      if (entry.effectivePath) {
        const bakedBlob = await overlay.readFile(entry.effectivePath, { signal: photoSignal }).catch(() => null);
        if (bakedBlob) {
          file = bakedBlob;
        }
      }
      if (!file) {
        file = await dataset.getOriginalImage(entry.registeredName, {
          signal: photoSignal,
          maxBytes: maxPhotoBytes,
          priority: 'metric',
          onError: (err) => {
            readError = err;
          },
        });
        if (file && keepBlobHandoff) {
          handoffFile = file;
        }
      }

      if (photoSignal.aborted) {
        throw createAbortError(photoSignal);
      }

      if (!file) {
        const errorDetail = (readError as DatasetAccessError | null)?.message;
        const reason = errorDetail ?? `Failed to read photo "${entry.registeredName}".`;
        throw new Error(reason);
      }

      if (file.size > maxPhotoBytes) {
        throw new Error(
          `Photo "${entry.registeredName}" (${file.size} bytes) exceeds the ${formatMiB(maxPhotoBytes, 0)} SfM limit.`,
        );
      }

      const useSharedHeadSlice =
        readMetadata === readPhotoMetadata && file.size > 0 && !isTiffFileNameOrType(file);
      const slicedHead = useSharedHeadSlice
        ? new Uint8Array(await file.slice(0, Math.min(file.size, HEADER_SLICE_BYTES)).arrayBuffer())
        : null;
      const headBytes = slicedHead && !isTiffBytes(slicedHead) ? slicedHead : null;
      photoSignal.throwIfAborted();

      const fastJpeg = headBytes ? parseJpegHeaderFast(headBytes) : null;
      let headerMeta = fastJpeg
        ? { size: { width: fastJpeg.width, height: fastJpeg.height }, orientation: 1 as const, canScaleJpeg: false }
        : await readMetadata(headBytes ? new Blob([headBytes]) : file);
      if (!fastJpeg && headBytes && !headerMeta.size && file.size > HEADER_SLICE_BYTES) {
        headerMeta = await readMetadata(file);
      }
      let webpExifContainer: Uint8Array<ArrayBuffer> | null = null;
      if (headBytes && file.size > HEADER_SLICE_BYTES && isWebpWithExifFlag(headBytes)) {
        webpExifContainer = await probeWebpExifContainer(file, headBytes, photoSignal);
        if (webpExifContainer && headerMeta.orientation === 1) {
          const exifMeta = await readMetadata(new Blob([webpExifContainer]));
          if (exifMeta.orientation !== 1) {
            headerMeta = {
              ...headerMeta,
              orientation: exifMeta.orientation,
            };
          }
        }
      }
      photoSignal.throwIfAborted();

      const orientation = entry.originalOrientation ?? (headerMeta.orientation || entry.orientation || 1);
      const validHeaderW = headerMeta.size?.width && headerMeta.size.width > 0 ? headerMeta.size.width : undefined;
      const validHeaderH = headerMeta.size?.height && headerMeta.size.height > 0 ? headerMeta.size.height : undefined;
      const validEntryW = entry.width && entry.width > 0 ? entry.width : undefined;
      const validEntryH = entry.height && entry.height > 0 ? entry.height : undefined;
      // Preserve upright dimensions when an effectivePath copy is already set.
      let width = entry.effectivePath ? (validEntryW ?? validHeaderW ?? 0) : (validHeaderW ?? validEntryW ?? 0);
      let height = entry.effectivePath ? (validEntryH ?? validHeaderH ?? 0) : (validHeaderH ?? validEntryH ?? 0);
      let effectivePath: VfsPath = entry.effectivePath ?? entry.path;
      let registeredName = entry.effectiveName ?? entry.registeredName;
      let wasBaked = false;

      if (!entry.effectivePath && orientation !== 1) {
        const hashKey = makeHashKey(entry.path, file, orientation);
        const baked = await bakePhoto(file, {
          orientation,
          hashKey,
          overlay,
          signal: photoSignal,
        });
        photoSignal.throwIfAborted();

        if (baked) {
          effectivePath = baked.effectivePath;
          let candidateName = normalizedRegisteredName(registeredName, baked.extension);
          if (candidateName !== registeredName && existingNames.has(candidateName)) {
            const dot = candidateName.lastIndexOf('.');
            const base = dot > 0 ? candidateName.slice(0, dot) : candidateName;
            const ext = dot > 0 ? candidateName.slice(dot) : '';
            let suffix = 1;
            while (existingNames.has(`${base}_baked${suffix > 1 ? `_${suffix}` : ''}${ext}`)) {
              suffix += 1;
            }
            candidateName = `${base}_baked${suffix > 1 ? `_${suffix}` : ''}${ext}`;
          }
          existingNames.add(candidateName);
          registeredName = candidateName;
          wasBaked = true;
          width = baked.width;
          height = baked.height;
          preparedBlob = baked.file;
          if (keepBlobHandoff) {
            handoffFile = baked.file;
          }
        } else {
          const oriented = orientedDimensions(width, height, orientation);
          width = oriented.width;
          height = oriented.height;
        }
      }

      const presetDims = width > 0 && height > 0 ? { width, height } : null;
      let metadata: Record<string, unknown>;
      if (reuseCachedExif && entry.rawExifMetadata) {
        metadata = { ...entry.rawExifMetadata };
      } else if (entry.effectivePath && entry.effectivePath !== entry.path) {
        // Baked copy lost EXIF; read original file from overlay/source when available.
        const rawSource =
          (await overlay.readFile(entry.path, { signal: photoSignal }).catch(() => null)) ??
          (await dataset.getOriginalImage(entry.registeredName, {
            signal: photoSignal,
            maxBytes: maxPhotoBytes,
            priority: 'metric',
          }).catch(() => null));
        metadata = await extractMetadata(rawSource ?? file, '', presetDims);
      } else if (headBytes) {
        metadata = await extractMetadata(headBytes, '', presetDims);
        metadata.fileSize = file.size;
        if (
          file.size > HEADER_SLICE_BYTES &&
          metadata.make == null &&
          metadata.model == null &&
          metadata.focalLength == null &&
          metadata.focalLength35 == null
        ) {
          if (isPngHeader(headBytes)) {
            const pngContainer = await probePngExifContainer(file, headBytes, photoSignal);
            if (pngContainer) {
              metadata = await extractMetadata(pngContainer, '', presetDims);
              metadata.fileSize = file.size;
            }
          } else if (isWebpWithExifFlag(headBytes)) {
            const container = webpExifContainer ?? (await probeWebpExifContainer(file, headBytes, photoSignal));
            if (container) {
              metadata = await extractMetadata(container, '', presetDims);
              metadata.fileSize = file.size;
            }
          } else if (canHaveTrailingExif(headBytes)) {
            metadata = await extractMetadata(file, '', presetDims);
          }
        }
      } else {
        metadata = await extractMetadata(file, '', presetDims);
      }
      photoSignal.throwIfAborted();

      // Ensure dimensions stored in metadata match the upright working frame.
      if (width > 0 && height > 0) {
        metadata.width = width;
        metadata.height = height;
      }

      const sensor = sensorFromExif(metadata);
      const dimsKey = width > 0 && height > 0 ? `${width}x${height}` : `image:${uuid}`;
      let sensorGroupKey: string;
      if (settings.cameraGrouping === 'per-image') {
        sensorGroupKey = `image:${uuid}`;
      } else if (settings.cameraGrouping === 'shared') {
        sensorGroupKey = width > 0 && height > 0 ? `${width}x${height}` : 'unknown';
      } else {
        const rawKey = extractSensorGroupKey(sensorGroupOf(metadata, registeredName));
        if (!rawKey) {
          sensorGroupKey = dimsKey;
        } else if (rawKey.startsWith('roll:') && width > 0 && height > 0) {
          // Include dimensions on roll-based keys so portrait/landscape EXIF-less photos
          // never collapse onto a single sensor with a wrong principal point (cx, cy).
          sensorGroupKey = `${rawKey}|${dimsKey}`;
        } else {
          sensorGroupKey = rawKey;
        }
      }

      if (keepBlobHandoff && handoffFile && blobHandoff) {
        blobHandoff.set(effectivePath, handoffFile);
      }
      const rawPrepared: RawPreparedPhoto = {
        uuid,
        path: entry.path,
        effectivePath,
        registeredName,
        width,
        height,
        orientation,
        wasBaked,
        sensorGroupKey,
        metadata,
        sensor,
        hasMask: entry.mask !== undefined,
        ...(entry.mask !== undefined ? { mask: entry.mask } : {}),
      };
      rawResults[index] = rawPrepared;
      if (onPhotoPrepared) {
        await onPhotoPrepared({ ...rawPrepared, sensorId: 0 }, index, preparedBlob ?? handoffFile ?? file);
      }
    } finally {
      // Immediately drop raw File references so GC can reclaim them before the next photo loads.
      file = null;
      handoffFile = null;
      preparedBlob = null;
    }

    completed += 1;
    onProgress?.({
      stage: 'normalizing',
      label: `Preparing photos (${completed}/${total})`,
      completed,
      total,
    });
  }

  async function worker(): Promise<void> {
    for (;;) {
      signal?.throwIfAborted();
      const index = nextIndex;
      if (index >= total) return;
      nextIndex += 1;
      await processEntry(index);
    }
  }

  const workers: Promise<void>[] = [];
  for (let i = 0; i < concurrency; i++) {
    workers.push(worker());
  }
  await Promise.all(workers);

  // Assign deterministic 1-based sensor IDs, preserving any seeded IDs from a base session.
  const sensorIdByKey = new Map<string, number>();
  let nextSensorId = 1;
  if (options.seedSensorIds) {
    for (const [groupKey, id] of options.seedSensorIds) {
      sensorIdByKey.set(groupKey, id);
      if (id >= nextSensorId) {
        nextSensorId = id + 1;
      }
    }
  }
  const sensors = new Map<number, PreparedSfmSensorGroup>();
  const uuidToPath = new Map<string, VfsPath>();
  const pathToUuid = new Map<VfsPath, string>();
  const photos: PreparedSfmPhoto[] = [];

  for (const raw of rawResults) {
    let sensorId = sensorIdByKey.get(raw.sensorGroupKey);
    if (sensorId === undefined) {
      sensorId = nextSensorId++;
      sensorIdByKey.set(raw.sensorGroupKey, sensorId);
    }
    if (!sensors.has(sensorId)) {
      sensors.set(sensorId, {
        sensorId,
        groupKey: raw.sensorGroupKey,
        width: raw.width,
        height: raw.height,
        sensor: raw.sensor,
      });
    }

    uuidToPath.set(raw.uuid, raw.path);
    pathToUuid.set(raw.path, raw.uuid);
    photos.push({
      ...raw,
      sensorId,
    });
  }

  return {
    photos,
    sensors,
    sensorIdByGroupKey: sensorIdByKey,
    uuidToPath,
    pathToUuid,
  };
}
