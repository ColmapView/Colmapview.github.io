import { Inflate } from 'fflate';
import { updateArchiveCrc } from '../../archive/crc';
import { readImageDimensions } from '../../utils/imageDimensions';
import { gaussianPlyStride } from '../core/gaussianPlyBatch';
import { inflateSplat } from './splatInflate';

/**
 * Checks a PlayCanvas SOG bundle before Spark decodes it. Reads only the zip's
 * directory, meta.json and the first bytes of each texture, so a malformed or
 * oversized bundle is refused without touching the GPU.
 */
export class SogBundleError extends Error {
  constructor(message: string) { super(message); this.name = 'SogBundleError'; }
}

export interface SogBundleInfo { version: 1 | 2; count: number; shBands: number }

export interface ValidatedSogBundle {
  info: SogBundleInfo;
  /**
   * The bytes to hand Spark: the original file up to its zip directory, then a directory and
   * end record rebuilt from the checked entries. Spark's zip reader skips an end record it cannot
   * parse and falls back to an earlier one, so it must never see the file's own directory.
   */
  bundle: Blob;
}

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_SEARCH_BYTES = 65_535 + 22;
const MAX_ENTRIES = 64;
// 16 KiB per record for 64 entries; real SOG directories are a few KB, so the whole file is never read as one.
const MAX_DIRECTORY_BYTES = 1024 * 1024;
const MAX_META_BYTES = 1024 * 1024;
const MAX_SPLATS = 50_000_000;
const TEXTURE_PREFIX_BYTES = 64;
// Spark allocates each texture from its declared dimensions before decoding it, and its WASM memory
// never shrinks, so sizes are bounded from above too. Per-splat textures get 4× plus 65,536 pixels of
// slack over their count (encoders pad to multiples of 4); the SH palette is flat-capped at 2048 × 2048.
const MAX_TEXTURE_SIDE = 16_384;
const SPLAT_TEXTURE_SLACK_PIXELS = 65_536;
const MAX_PALETTE_PIXELS = 2048 * 2048;
// Deflate input fed per step: a bomb can expand at most ~1000× one step (about 4 MB) before it is checked.
const INFLATE_STEP_BYTES = 4096;
// Deflate input read for a texture's first bytes; covers a full stored block (65,535 bytes plus a 5-byte header).
const TEXTURE_PREFIX_INPUT_BYTES = 128 * 1024;
const UTF8_NAME_FLAG = 0x800;
const UNICODE_PATH_FIELD = 0x7075;
// Rebuilt records: made by and needing zip 2.0 (deflate), dated 1980-01-01 00:00 (the earliest valid DOS date).
const ZIP_VERSION = 20;
const DOS_DATE = (1 << 5) | 1;
// Kept byte-for-byte as Spark's zip reader sees them: invalid UTF-8 is an error there, and a BOM is part of the name.
const utf8Name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

interface ZipEntry {
  name: string;
  nameBytes: Uint8Array;
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  localHeaderOffset: number;
}
interface ZipDirectory { entries: Map<string, ZipEntry>; directoryOffset: number }
interface TextureInfo {
  entry: ZipEntry;
  start: number;
  end: number;
  prefix: Uint8Array;
  width: number;
  height: number;
  pixels: number;
}
export interface SogTexture {
  name: string;
  width: number;
  height: number;
  size: number;
  crc: number;
  deflated: boolean;
  data: Blob;
}
export interface SogTextures extends SogBundleInfo {
  means: Record<string, unknown>;
  scales: Record<string, unknown>;
  quats: Record<string, unknown>;
  sh0: Record<string, unknown>;
  shN?: Record<string, unknown>;
  images: SogTexture[];
}
/** The rebuilt bundle, and where its entry data ends (the start of the rebuilt directory). */
interface Archive { bundle: Blob; dataEnd: number; entries: Map<string, ZipEntry> }
interface ParsedMeta {
  version: 1 | 2;
  count: number;
  shBands: number;
  files: string[];
  /** One pixel per splat: means, scales, quats, sh0 and the SH labels. */
  splatTextures: string[];
  /** The SH palette (centroids), sized by the palette rather than the count. */
  paletteTextures: string[];
}

// A declaration (not a const arrow) so TypeScript's control flow treats calls as never returning.
function fail(message: string): never {
  throw new SogBundleError(message);
}
const read = async (file: Blob, start: number, end: number) => new Uint8Array(await file.slice(start, end).arrayBuffer());
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isFiniteArray = (value: unknown, length?: number): value is number[] =>
  Array.isArray(value) && value.length > 0 && (length === undefined || value.length === length)
  && value.every((item) => typeof item === 'number' && Number.isFinite(item));
const isFileList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string' && item.length > 0);
const inRange = (values: number[], min: number, max: number) => values.every((value) => value >= min && value <= max);
const hasAscii = (bytes: Uint8Array, at: number, text: string) =>
  [...text].every((char, index) => bytes[at + index] === char.charCodeAt(0));
// readImageDimensions also sizes PNG and JPEG, but a SOG's textures are WebP by definition.
const isWebp = (bytes: Uint8Array) => hasAscii(bytes, 0, 'RIFF') && hasAscii(bytes, 8, 'WEBP');

function hasExtraField(view: DataView, start: number, length: number, id: number): boolean {
  for (let at = start; at + 4 <= start + length; at += 4 + view.getUint16(at + 2, true)) {
    if (view.getUint16(at, true) === id) return true;
  }
  return false;
}

function decodeName(nameBytes: Uint8Array, flags: number): string {
  if (!(flags & UTF8_NAME_FLAG)) {
    // Spark's zip reader decodes names without the UTF-8 flag as CP437; only ASCII reads the same both ways.
    if (nameBytes.some((byte) => byte > 0x7f)) fail(`${new TextDecoder().decode(nameBytes)} has a non-ASCII name not marked as UTF-8.`);
    return utf8Name.decode(nameBytes);
  }
  try {
    return utf8Name.decode(nameBytes);
  } catch {
    return fail('its zip directory holds a file name that is not valid UTF-8.');
  }
}

async function readDirectory(file: Blob): Promise<ZipDirectory> {
  const tailStart = Math.max(0, file.size - EOCD_SEARCH_BYTES);
  const tail = await read(file, tailStart, file.size);
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let eocd = -1;
  for (let offset = tail.length - 22; offset >= 0; offset--) {
    if (tailView.getUint32(offset, true) === EOCD_SIGNATURE) { eocd = offset; break; }
  }
  if (eocd < 0) fail('it is not a valid SOG bundle (no zip directory).');
  // Spark's zip reader skips an end record whose comment runs past the file and falls back to an earlier one.
  if (eocd + 22 + tailView.getUint16(eocd + 20, true) > tail.length) fail('its zip directory is damaged.');
  if (eocd >= 20 && tailView.getUint32(eocd - 20, true) === ZIP64_LOCATOR_SIGNATURE) fail('ZIP64 bundles are not supported.');
  const count = tailView.getUint16(eocd + 10, true);
  const directorySize = tailView.getUint32(eocd + 12, true);
  const directoryOffset = tailView.getUint32(eocd + 16, true);
  if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) fail('ZIP64 bundles are not supported.');
  if (count === 0 || count > MAX_ENTRIES) fail(`it lists ${count} files; a SOG bundle has at most ${MAX_ENTRIES}.`);
  if (directorySize > MAX_DIRECTORY_BYTES) fail('its zip directory is too large.');
  if (directoryOffset + directorySize > tailStart + eocd) fail('its zip directory lies outside the file.');
  // Spark's zip reader treats a gap before the end record as prepended data and shifts every offset by it.
  if (directoryOffset + directorySize < tailStart + eocd) fail('its zip directory is damaged.');

  const directory = await read(file, directoryOffset, directoryOffset + directorySize);
  const view = new DataView(directory.buffer, directory.byteOffset, directory.byteLength);
  const entries = new Map<string, ZipEntry>();
  // One entry per basename, so a folder copy (x/meta.json, x/quats.webp) can never stand in for the root file.
  const basenames = new Set<string>();
  let offset = 0;
  for (let index = 0; index < count; index++) {
    if (offset + 46 > directory.length || view.getUint32(offset, true) !== CENTRAL_SIGNATURE) fail('its zip directory is damaged.');
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    if (offset + 46 + nameLength + extraLength + commentLength > directory.length) fail('its zip directory is damaged.');
    const nameBytes = directory.slice(offset + 46, offset + 46 + nameLength);
    const name = decodeName(nameBytes, flags);
    // Zip readers, Spark's included, rename an entry that carries an Info-ZIP Unicode Path field. The
    // rebuilt directory drops the field, but a bundle whose entries have two names is refused outright.
    if (hasExtraField(view, offset + 46 + nameLength, extraLength, UNICODE_PATH_FIELD)) fail(`${name} carries a second (Unicode) file name.`);
    if (flags & 1) fail(`${name} is encrypted.`);
    if (method !== 0 && method !== 8) fail(`${name} uses an unsupported compression method.`);
    if (localHeaderOffset + 30 + compressedSize > directoryOffset) fail(`${name} lies outside the file.`);
    if (entries.has(name)) fail(`it contains ${name} twice.`);
    const basename = name.split(/[\\/]/).pop()!;
    // Folder entries (names ending in a separator) have no basename, and Spark ignores them.
    if (basename && basenames.has(basename)) fail(`it contains more than one file named ${basename}.`);
    basenames.add(basename);
    entries.set(name, { name, nameBytes, method, crc, compressedSize, size, localHeaderOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return { entries, directoryOffset };
}

/**
 * Rebuilds the zip directory from the parsed entries: no extra fields, no comments, one disk,
 * and an end record that points at it. Everything before the original directory is kept as a
 * Blob slice (no copy), so Spark reads the checked entries through a directory built here.
 * meta.json is listed first: Spark reads the first entry whose name ends in "meta.json", so a
 * look-alike (xmeta.json, a Finder sidecar __MACOSX/._meta.json) can never be read in its place.
 */
function canonicalArchive(file: Blob, { entries, directoryOffset }: ZipDirectory): Archive {
  const meta = entries.get('meta.json');
  const records = meta ? [meta, ...[...entries.values()].filter((entry) => entry !== meta)] : [...entries.values()];
  const directorySize = records.reduce((total, entry) => total + 46 + entry.nameBytes.length, 0);
  const tail = new Uint8Array(directorySize + 22);
  const view = new DataView(tail.buffer);
  let at = 0;
  for (const entry of records) {
    view.setUint32(at, CENTRAL_SIGNATURE, true);
    view.setUint16(at + 4, ZIP_VERSION, true);
    view.setUint16(at + 6, ZIP_VERSION, true);
    view.setUint16(at + 8, entry.nameBytes.some((byte) => byte > 0x7f) ? UTF8_NAME_FLAG : 0, true);
    view.setUint16(at + 10, entry.method, true);
    view.setUint16(at + 14, DOS_DATE, true);
    view.setUint32(at + 16, entry.crc, true);
    view.setUint32(at + 20, entry.compressedSize, true);
    view.setUint32(at + 24, entry.size, true);
    view.setUint16(at + 28, entry.nameBytes.length, true);
    view.setUint32(at + 42, entry.localHeaderOffset, true);
    tail.set(entry.nameBytes, at + 46);
    at += 46 + entry.nameBytes.length;
  }
  view.setUint32(at, EOCD_SIGNATURE, true);
  view.setUint16(at + 8, records.length, true);
  view.setUint16(at + 10, records.length, true);
  view.setUint32(at + 12, directorySize, true);
  view.setUint32(at + 16, directoryOffset, true);
  // Readers look for a ZIP64 locator in the 20 bytes before the end record; if the rebuilt
  // directory's last bytes happen to spell one, Spark would reject this end record and fall back.
  if (directorySize >= 20 && view.getUint32(directorySize - 20, true) === ZIP64_LOCATOR_SIGNATURE) fail('ZIP64 bundles are not supported.');
  return { bundle: new Blob([file.slice(0, directoryOffset), tail]), dataEnd: directoryOffset, entries };
}

async function dataRange(archive: Archive, entry: ZipEntry): Promise<[number, number]> {
  const header = await read(archive.bundle, entry.localHeaderOffset, entry.localHeaderOffset + 30);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  if (header.length < 30 || view.getUint32(0, true) !== LOCAL_SIGNATURE ||
    (view.getUint16(6, true) & 1) || view.getUint16(8, true) !== entry.method) fail(`${entry.name} is damaged.`);
  const start = entry.localHeaderOffset + 30 + view.getUint16(26, true) + view.getUint16(28, true);
  const end = start + entry.compressedSize;
  // Entry data sits before the directory; past it, the checked bytes would not be the ones Spark reads.
  if (end > archive.dataEnd) fail(`${entry.name} lies outside the file.`);
  return [start, end];
}

/**
 * Inflates `compressed` a step at a time until `keep` bytes are out. Output past the entry's declared
 * size fails at the step that produced it, so a deflate bomb never expands far.
 */
function inflateBounded(entry: ZipEntry, compressed: Uint8Array, complete: boolean, keep: number): Uint8Array<ArrayBuffer> {
  const kept = new Uint8Array(keep);
  let produced = 0;
  const inflater = new Inflate((chunk) => {
    if (produced + chunk.length > entry.size) fail(`${entry.name} expands beyond its declared size.`);
    kept.set(chunk.subarray(0, keep - produced), produced);
    produced += chunk.length;
  });
  try {
    // A complete entry must consume the final block even when a previous
    // block happened to produce exactly the declared number of bytes.
    const fullEntry = complete && keep === entry.size;
    for (let at = 0; at < compressed.length && (fullEntry || produced < keep); at += INFLATE_STEP_BYTES) {
      const next = Math.min(compressed.length, at + INFLATE_STEP_BYTES);
      inflater.push(compressed.subarray(at, next), complete && next === compressed.length);
    }
  } catch (error) {
    if (error instanceof SogBundleError) throw error;
    fail(`${entry.name} is damaged.`);
  }
  return kept.subarray(0, Math.min(produced, keep));
}

async function readWholeEntry(archive: Archive, entry: ZipEntry, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  // A stored entry's bytes are its compressed size, so both sizes are bounded.
  const bytes = Math.max(entry.size, entry.compressedSize);
  if (bytes > limit) fail(`${entry.name} is too large (${bytes} bytes).`);
  const [start, end] = await dataRange(archive, entry);
  const data = await read(archive.bundle, start, end);
  return entry.method === 0 ? data : inflateBounded(entry, data, true, entry.size);
}

/** Check geometry before passing any bytes to an image decoder. */
async function textureInfo(archive: Archive, entry: ZipEntry): Promise<TextureInfo> {
  const [start, end] = await dataRange(archive, entry);
  const inputEnd = Math.min(end, start + (entry.method === 0 ? TEXTURE_PREFIX_BYTES : TEXTURE_PREFIX_INPUT_BYTES));
  const input = await read(archive.bundle, start, inputEnd);
  const prefix = entry.method === 0 ? input : inflateBounded(entry, input, inputEnd === end, TEXTURE_PREFIX_BYTES);
  const size = isWebp(prefix) ? await readImageDimensions(new Blob([prefix])) : null;
  if (!size) return fail(`${entry.name} is not a readable WebP image.`);
  if (size.width > MAX_TEXTURE_SIDE || size.height > MAX_TEXTURE_SIDE) {
    fail(`${entry.name} is ${size.width}×${size.height} pixels; a SOG texture is at most 16,384 pixels on a side.`);
  }
  return { entry, start, end, prefix, ...size, pixels: size.width * size.height };
}

function parseCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_SPLATS) {
    return fail(`its splat count (${String(value)}) is not between 1 and ${MAX_SPLATS.toLocaleString()}.`);
  }
  return value;
}

function section(meta: Record<string, unknown>, name: string): Record<string, unknown> {
  const value = meta[name];
  return isRecord(value) ? value : fail(`meta.json has no ${name} section.`);
}

function files(sectionValue: Record<string, unknown>, name: string): string[] {
  return isFileList(sectionValue.files) ? sectionValue.files : fail(`meta.json lists no ${name} textures.`);
}

/** Sorts the listed textures by what bounds their size. Spark reads shN.files by position: [0] is the palette, [1] the labels. */
function textureRoles(
  means: Record<string, unknown>,
  scales: Record<string, unknown>,
  quats: Record<string, unknown>,
  sh0: Record<string, unknown>,
  shN: Record<string, unknown> | undefined,
): Pick<ParsedMeta, 'files' | 'splatTextures' | 'paletteTextures'> {
  const splatTextures = [...files(means, 'means'), ...files(scales, 'scales'), ...files(quats, 'quats'), ...files(sh0, 'sh0')];
  if (!shN) return { files: splatTextures, splatTextures, paletteTextures: [] };
  const shFiles = files(shN, 'shN');
  if (shFiles.length < 2) fail('meta.json lists no spherical-harmonic labels texture.');
  return { files: [...splatTextures, ...shFiles], splatTextures: [...splatTextures, shFiles[1]], paletteTextures: [shFiles[0]] };
}

function parseV2(meta: Record<string, unknown>): ParsedMeta {
  const count = parseCount(meta.count);
  const means = section(meta, 'means');
  const scales = section(meta, 'scales');
  const quats = section(meta, 'quats');
  const sh0 = section(meta, 'sh0');
  if (!isFiniteArray(means.mins, 3) || !isFiniteArray(means.maxs, 3)
    || !inRange(means.mins, -30, 30) || !inRange(means.maxs, -30, 30)) fail('its position bounds are invalid.');
  if (!isFiniteArray(scales.codebook) || !inRange(scales.codebook, -30, 20)) fail('its scale codebook holds invalid or extreme values.');
  if (!isFiniteArray(sh0.codebook)) fail('its colour codebook holds invalid values.');
  let shBands = 0;
  let shN: Record<string, unknown> | undefined;
  if (meta.shN !== undefined) {
    shN = section(meta, 'shN');
    if (typeof shN.bands !== 'number' || !Number.isInteger(shN.bands) || shN.bands < 1 || shN.bands > 3) fail('its spherical-harmonic band count is invalid.');
    if (!isFiniteArray(shN.codebook)) fail('its spherical-harmonic codebook holds invalid values.');
    shBands = shN.bands as number;
  }
  return { version: 2, count, shBands, ...textureRoles(means, scales, quats, sh0, shN) };
}

function parseV1(meta: Record<string, unknown>): ParsedMeta {
  const means = section(meta, 'means');
  const scales = section(meta, 'scales');
  const quats = section(meta, 'quats');
  const sh0 = section(meta, 'sh0');
  const count = parseCount(Array.isArray(means.shape) ? means.shape[0] : undefined);
  if (!isFiniteArray(means.mins, 3) || !isFiniteArray(means.maxs, 3)) fail('its position bounds are invalid.');
  if (!isFiniteArray(scales.mins) || !isFiniteArray(scales.maxs)
    || !inRange(scales.mins, -30, 20) || !inRange(scales.maxs, -30, 20)) fail('its scale range holds invalid or extreme values.');
  if (!isFiniteArray(sh0.mins) || !isFiniteArray(sh0.maxs)) fail('its colour range holds invalid values.');
  const shN = meta.shN === undefined ? undefined : section(meta, 'shN');
  return { version: 1, count, shBands: 0, ...textureRoles(means, scales, quats, sh0, shN) };
}

async function inspectSogBundle(file: Blob, maxSplats?: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const archive = canonicalArchive(file, await readDirectory(file));
  const { entries } = archive;
  const metaEntry = entries.get('meta.json') ?? fail('meta.json is missing.');
  if (metaEntry.size > MAX_META_BYTES) fail(`meta.json is too large (${metaEntry.size} bytes).`);
  const bytes = await readWholeEntry(archive, metaEntry, MAX_META_BYTES);
  if (bytes.length !== metaEntry.size || ((updateArchiveCrc(0xffffffff, bytes) ^ 0xffffffff) >>> 0) !== metaEntry.crc) {
    fail('meta.json failed its size or CRC integrity check.');
  }
  let meta: unknown;
  try {
    meta = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    fail('meta.json is not valid JSON.');
  }
  if (!isRecord(meta)) return fail('meta.json is not a JSON object.');
  const parsed = meta.version === 2 ? parseV2(meta)
    : meta.version === undefined ? parseV1(meta)
    : fail(`SOG version ${String(meta.version)} is not supported.`);
  if (maxSplats !== undefined && parsed.count > maxSplats) {
    fail(`it has ${parsed.count.toLocaleString()} splats; this device supports up to ${maxSplats.toLocaleString()}. Open it on a desktop to view.`);
  }
  for (const name of parsed.files) if (!entries.has(name)) fail(`${name} is missing.`);
  const splatTextureLimit = 4 * parsed.count + SPLAT_TEXTURE_SLACK_PIXELS;
  const textures: TextureInfo[] = [];
  for (const name of new Set(parsed.splatTextures)) {
    signal?.throwIfAborted();
    const texture = await textureInfo(archive, entries.get(name)!);
    if (texture.pixels < parsed.count) fail(`${name} holds ${texture.pixels} splats but the bundle declares ${parsed.count}.`);
    if (texture.pixels > splatTextureLimit) fail(`${name} is larger than its ${parsed.count.toLocaleString()} splats need.`);
    textures.push(texture);
  }
  for (const name of new Set(parsed.paletteTextures)) {
    signal?.throwIfAborted();
    const texture = await textureInfo(archive, entries.get(name)!);
    if (texture.pixels > MAX_PALETTE_PIXELS) fail(`${name} is larger than a spherical-harmonic palette needs.`);
    textures.push(texture);
  }
  const info = { version: parsed.version, count: parsed.count, shBands: parsed.shBands };
  return { info, bundle: archive.bundle, meta, textures };
}

/** Every entry is read through the same canonical bundle that Spark will receive. */
export async function validateSogBundle(file: Blob, { maxSplats }: { maxSplats?: number } = {}): Promise<ValidatedSogBundle> {
  const { info, bundle } = await inspectSogBundle(file, maxSplats);
  return { info, bundle };
}

/** Deflated textures may be much larger than their ZIP directory claims.
 * Only the paged decoder retains the encoded image, one texture at a time. */
async function inflateTexture(data: Blob, name: string, size: number, crc: number, signal?: AbortSignal, dest?: Uint8Array) {
  let length = 0, checksum = 0xffffffff;
  for await (const chunk of inflateSplat(data, 'deflate-raw', name, signal)) {
    if (length + chunk.length > size) fail(`${name} expands beyond its declared size.`);
    dest?.set(chunk, length);
    checksum = updateArchiveCrc(checksum, chunk);
    length += chunk.length;
  }
  if (length !== size || ((checksum ^ 0xffffffff) >>> 0) !== crc) fail(`${name} failed its size or CRC integrity check.`);
}

export async function sogNeedsPaging(file: Blob, eagerBytes: number, eagerCount: number, signal?: AbortSignal): Promise<boolean> {
  const { info, bundle, meta, textures } = await inspectSogBundle(file, undefined, signal);
  if (info.count > eagerCount) return true;
  // V1 does not declare its degree; use the largest supported layout until
  // the palette is inspected. VP8X can contain a second image size.
  const degree = info.version === 1 && meta.shN ? 3 : info.shBands;
  if (info.count * gaussianPlyStride(degree) >= eagerBytes) return true;
  let total = 0;
  for (const { entry, pixels, prefix } of textures) {
    total += Math.max(entry.size, entry.compressedSize, pixels * 4);
    if (total >= eagerBytes || hasAscii(prefix, 12, 'VP8X')) return true;
  }
  for (const { entry, start, end } of textures) {
    signal?.throwIfAborted();
    if (entry.method === 8) {
      await inflateTexture(bundle.slice(start, end), entry.name, entry.size, entry.crc, signal);
    } else {
      if (entry.size !== entry.compressedSize) fail(`${entry.name} has an invalid stored size.`);
      let crc = 0xffffffff;
      for (let at = start; at < end; at += 1024 * 1024) {
        signal?.throwIfAborted();
        const next = Math.min(at + 1024 * 1024, end);
        const bytes = await read(bundle, at, next);
        if (bytes.length !== next - at) fail(`${entry.name} is truncated.`);
        crc = updateArchiveCrc(crc, bytes);
      }
      if (((crc ^ 0xffffffff) >>> 0) !== entry.crc) fail(`${entry.name} failed its CRC integrity check.`);
    }
  }
  return false;
}

export async function readSogTexture(texture: SogTexture, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const { data, name, deflated, size, crc } = texture;
  signal.throwIfAborted();
  if (deflated) {
    const bytes = new Uint8Array(size);
    await inflateTexture(data, name, size, crc, signal, bytes);
    return bytes;
  }
  const bytes = new Uint8Array(await data.arrayBuffer());
  signal.throwIfAborted();
  if (bytes.length !== size || ((updateArchiveCrc(0xffffffff, bytes) ^ 0xffffffff) >>> 0) !== crc) {
    fail(`${name} failed its size or CRC integrity check.`);
  }
  return bytes;
}

/** Paging needs the original lossless samples, not colour-managed or premultiplied images. */
export async function openSogTextures(file: Blob, maxTextureBytes: number, signal: AbortSignal): Promise<SogTextures> {
  const { info, bundle, meta, textures } = await inspectSogBundle(file, undefined, signal);
  if (meta.opacity !== undefined || meta.blind !== undefined || (meta.model !== undefined && meta.model !== 'antialiased')) {
    fail('Unsupported SOG model or extended attribute encoding for paged Gaussians.');
  }
  const means = section(meta, 'means'), scales = section(meta, 'scales');
  const quats = section(meta, 'quats'), sh0 = section(meta, 'sh0');
  const shN = meta.shN === undefined ? undefined : section(meta, 'shN');
  if (files(means, 'means').length !== 2 || files(scales, 'scales').length !== 1 || files(quats, 'quats').length !== 1
    || files(sh0, 'sh0').length !== 1 || (shN && files(shN, 'shN').length !== 2)
    || new Set(textures.map(({ entry }) => entry.name)).size !== (shN ? 7 : 5)) {
    fail('Paged SOG requires a distinct texture for each property and a single SH palette and labels pair when present.');
  }
  // textureRoles orders these as low/high means, scales, quats, sh0, then labels and palette.
  const images = textures.map(({ entry, prefix, start, end, pixels, width, height }, index) => {
    const { name, size, compressedSize, method, crc } = entry;
    if (index < 6 && (width !== textures[0].width || height !== textures[0].height)) {
      fail(`${name} dimensions do not match the SOG position texture.`);
    }
    if (pixels * 4 > maxTextureBytes || Math.max(size, compressedSize) > maxTextureBytes) {
      fail(`${name} exceeds the ${maxTextureBytes / (1024 * 1024)} MiB SOG texture budget.`);
    }
    // A single VP8L chunk has just one dimension declaration. VP8X can instead
    // describe a small canvas around a second, much larger embedded image.
    if (prefix.length < 25 || !hasAscii(prefix, 12, 'VP8L') || prefix[20] !== 0x2f) {
      fail(`${name} must be a single lossless VP8L WebP image for paged SOG.`);
    }
    const view = new DataView(prefix.buffer, prefix.byteOffset, prefix.byteLength);
    const chunk = view.getUint32(16, true);
    if (view.getUint32(4, true) + 8 !== size || chunk < 5 || 20 + chunk + (chunk & 1) !== size
      || (method === 0 && size !== compressedSize) || (prefix[24] & 0xe0)) {
      fail(`${name} has an invalid lossless WebP layout.`);
    }
    return { name, width, height, size, crc, deflated: method === 8, data: bundle.slice(start, end) };
  });
  return { ...info, means, scales, quats, sh0, shN, images };
}
