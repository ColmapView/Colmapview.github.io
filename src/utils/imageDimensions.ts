export interface ImageDimensions { width: number; height: number }
export interface ImageDimensionsOptions { applyOrientation?: boolean; signal?: AbortSignal }

interface PhotoMetadata { size: ImageDimensions | null; orientation: number; canScaleJpeg: boolean }

const JPEG_WINDOW_BYTES = 16 * 1024;
const asciiDecoder = new TextDecoder();
const dimensions = (width: number, height: number): ImageDimensions | null => width > 0 && height > 0 ? { width, height } : null;
const ascii = (view: DataView, offset: number, length: number) =>
  asciiDecoder.decode(new Uint8Array(view.buffer, view.byteOffset + offset, length));
const orient = (size: ImageDimensions | null, orientation: number) =>
  size ? orientedDimensions(size.width, size.height, orientation) : size;

/** Returns true for EXIF orientation tags 5..8, which swap width and height. */
export function isOrientationSwapped(orientation: number): boolean {
  return orientation >= 5 && orientation <= 8;
}

/**
 * Returns the pixel dimensions after applying an EXIF orientation tag.
 * Orientations 5..8 include a 90° or 270° rotation and therefore swap width and height.
 */
export function orientedDimensions(
  width: number,
  height: number,
  orientation: number,
): ImageDimensions {
  return isOrientationSwapped(orientation) ? { width: height, height: width } : { width, height };
}

/**
 * Check whether the leading bytes match little-endian or big-endian TIFF (classic 42 or BigTIFF 43).
 */
export function isTiffBytes(head: Uint8Array): boolean {
  if (head.byteLength < 4) return false;
  const little = head[0] === 0x49 && head[1] === 0x49;
  const big = head[0] === 0x4d && head[1] === 0x4d;
  if (!little && !big) return false;
  const magic = little ? (head[2] | (head[3] << 8)) : ((head[2] << 8) | head[3]);
  return magic === 42 || magic === 43;
}

function readUint64Safe(view: DataView, offset: number, little: boolean): number | null {
  const lo = view.getUint32(little ? offset : offset + 4, little);
  const hi = view.getUint32(little ? offset + 4 : offset, little);
  if (hi > 0x1fffff) return null;
  return hi * 0x1_0000_0000 + lo;
}

/** Only the first IFD's scalar size/orientation tags are needed; offsets and table size are bounded. */
async function readTiffMetadata(source: Blob | DataView): Promise<{ size: ImageDimensions | null; orientation: number } | null> {
  const inMemory = source instanceof DataView;
  const size = inMemory ? source.byteLength : source.size;
  const header = inMemory ? source : new DataView(await source.slice(0, 16).arrayBuffer());
  if (header.byteLength < 8 || !isTiffBytes(new Uint8Array(header.buffer, header.byteOffset, 4))) return null;
  const little = header.getUint16(0) === 0x4949;
  const magic = header.getUint16(2, little);
  if (magic === 43) {
    if (header.byteLength < 16) return null;
    if (header.getUint16(4, little) !== 8 || header.getUint16(6, little) !== 0) return null;
    const offset = readUint64Safe(header, 8, little);
    if (offset === null || offset < 16 || offset + 8 > size) return null;
    const countView = inMemory ? new DataView(source.buffer, source.byteOffset + offset, 8)
      : new DataView(await source.slice(offset, offset + 8).arrayBuffer());
    const count = readUint64Safe(countView, 0, little);
    if (count === null || count > 4096 || offset + 8 + count * 20 > size) return null;
    const fields = inMemory ? source : new DataView(await source.slice(offset + 8, offset + 8 + count * 20).arrayBuffer());
    const start = inMemory ? offset + 8 : 0;
    let width = 0, height = 0, orientation = 1;
    for (let entry = 0; entry < count; entry++) {
      const at = start + entry * 20, tag = fields.getUint16(at, little), type = fields.getUint16(at + 2, little);
      if (readUint64Safe(fields, at + 4, little) !== 1) continue;
      let value: number;
      if (type === 3) value = fields.getUint16(at + 12, little);
      else if (type === 4) value = fields.getUint32(at + 12, little);
      else if (type === 16) {
        const long8 = readUint64Safe(fields, at + 12, little);
        if (long8 === null) continue;
        value = long8;
      } else continue;
      if (tag === 256) width = value;
      if (tag === 257) height = value;
      if (tag === 274 && value >= 1 && value <= 8) orientation = value;
    }
    return { size: dimensions(width, height), orientation };
  }
  if (magic !== 42) return null;
  const offset = header.getUint32(4, little);
  if (offset < 8 || offset + 2 > size) return null;
  const count = inMemory ? source.getUint16(offset, little)
    : new DataView(await source.slice(offset, offset + 2).arrayBuffer()).getUint16(0, little);
  if (count > 4096 || offset + 2 + count * 12 > size) return null;
  const fields = inMemory ? source : new DataView(await source.slice(offset + 2, offset + 2 + count * 12).arrayBuffer());
  const start = inMemory ? offset + 2 : 0;
  let width = 0, height = 0, orientation = 1;
  for (let entry = 0; entry < count; entry++) {
    const at = start + entry * 12, tag = fields.getUint16(at, little), type = fields.getUint16(at + 2, little);
    if (fields.getUint32(at + 4, little) !== 1 || type !== 3 && type !== 4) continue;
    const value = type === 3 ? fields.getUint16(at + 8, little) : fields.getUint32(at + 8, little);
    if (tag === 256) width = value;
    if (tag === 257) height = value;
    if (tag === 274 && value >= 1 && value <= 8) orientation = value;
  }
  return { size: dimensions(width, height), orientation };
}

/** PNG decoders read orientation metadata preceding the first pixel chunk. */
async function readPngOrientation(blob: Blob, signal?: AbortSignal): Promise<number> {
  let offset = 8;
  for (let chunks = 0; chunks < 1024 && offset + 8 <= blob.size; chunks++) {
    signal?.throwIfAborted();
    const chunk = new DataView(await blob.slice(offset, offset + 8).arrayBuffer());
    const size = chunk.getUint32(0), name = ascii(chunk, 4, 4);
    const end = offset + 8 + size;
    if (end > blob.size) break;
    // Browser PNG decoders establish orientation before reading IDAT, ignoring later Exif chunks.
    if (name === 'IDAT') break;
    if (name === 'eXIf') {
      return (await readTiffMetadata(blob.slice(offset + 8, end)))?.orientation ?? 1;
    }
    offset = end + 4;
  }
  return 1;
}

/** Most JPEG headers fit in one window. Skip long segments by their absolute offsets, not by reading their bodies. */
async function readJpegMetadata(blob: Blob, view: DataView, withOrientation: boolean, signal?: AbortSignal): Promise<PhotoMetadata | null> {
  let base = 0, offset = 2, orientation = 1;
  let frame: ImageDimensions | null = null;
  let jfif = false, compatible = true, canScaleJpeg = false;
  for (let segments = 0; segments < 1024 && offset + 9 <= blob.size; segments++) {
    signal?.throwIfAborted();
    if (offset + 10 > base + view.byteLength) {
      base = offset;
      view = new DataView(await blob.slice(base, base + JPEG_WINDOW_BYTES).arrayBuffer());
    }
    const at = offset - base;
    if (view.getUint8(at) !== 0xff) return null;
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) { offset += 1; continue; } // Fill byte.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { offset += 2; continue; } // Markers without a length.
    if (marker === 0xd9) break;
    const length = view.getUint16(at + 2), end = offset + 2 + length;
    if (marker === 0xda) {
      // Only opt in at the first scan: Exif and colour profiles can follow the frame header.
      canScaleJpeg = jfif && compatible && !!frame && length === 12 && end <= blob.size && view.getUint8(at + 4) === 3;
      break;
    }
    if (length < 2 || end > blob.size) return null;
    // SOF0–SOF15 except DHT (C4), JPG (C8) and DAC (CC): precision, height, width.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (length < 8) return null;
      compatible &&= !frame && marker === 0xc0 && length === 17 && view.getUint8(at + 4) === 8 && view.getUint8(at + 9) === 3;
      frame = dimensions(view.getUint16(at + 7), view.getUint16(at + 5));
      if (!withOrientation) break;
    }
    if (marker === 0xe0 && length >= 16 && ascii(view, at + 4, 5) === 'JFIF\0') jfif = true;
    // Stay on the browser bitmap path for APP1 (Exif/XMP), APP2 (ICC) and APP14 (Adobe).
    if (marker === 0xe1 || marker === 0xe2 || marker === 0xee) compatible = false;
    if (marker === 0xe1 && withOrientation && length >= 8 && ascii(view, at + 4, 6) === 'Exif\0\0') {
      const tiff = end <= base + view.byteLength
        ? new DataView(view.buffer, view.byteOffset + at + 10, length - 8)
        : blob.slice(offset + 10, end);
      orientation = (await readTiffMetadata(tiff))?.orientation ?? orientation;
    }
    offset = end;
  }
  return { size: frame, orientation, canScaleJpeg };
}

function webpDimensions(head: DataView): ImageDimensions | null {
  if (head.byteLength >= 16) {
    const chunk = ascii(head, 12, 4);
    if (chunk === 'VP8 ' && head.byteLength >= 30 && head.getUint8(23) === 0x9d && head.getUint8(24) === 0x01 && head.getUint8(25) === 0x2a) {
      return dimensions(head.getUint16(26, true) & 0x3fff, head.getUint16(28, true) & 0x3fff);
    }
    if (chunk === 'VP8L' && head.byteLength >= 25 && head.getUint8(20) === 0x2f) {
      const bits = head.getUint32(21, true);
      return dimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (chunk === 'VP8X' && head.byteLength >= 30) {
      return dimensions((head.getUint16(24, true) | (head.getUint8(26) << 16)) + 1, (head.getUint16(27, true) | (head.getUint8(29) << 16)) + 1);
    }
  }
  return null;
}

async function readMetadata(blob: Blob, mode: 'size' | 'display' | 'photo', signal?: AbortSignal): Promise<PhotoMetadata> {
  signal?.throwIfAborted();
  const head = new DataView(await blob.slice(0, mode === 'photo' ? JPEG_WINDOW_BYTES : 30).arrayBuffer());
  let size: ImageDimensions | null = null, orientation = 1;
  if (head.byteLength >= 2 && head.getUint16(0) === 0xffd8) {
    const jpeg = await readJpegMetadata(blob, head, mode !== 'size', signal);
    if (jpeg) return jpeg;
  } else if (head.byteLength >= 8 && head.getUint32(0) === 0x89504e47) {
    if (head.byteLength >= 24 && ascii(head, 12, 4) === 'IHDR') size = dimensions(head.getUint32(16), head.getUint32(20));
    if (mode !== 'size') orientation = await readPngOrientation(blob, signal);
  } else if (head.byteLength >= 12 && ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 4) === 'WEBP') {
    size = webpDimensions(head);
    // Browser previews use WebP canvas dimensions, but training still needs to reject rotated photos.
    if (mode === 'photo') orientation = await readWebpOrientation(blob, signal);
  } else if (head.byteLength >= 10 && ['GIF87a', 'GIF89a'].includes(ascii(head, 0, 6))) {
    size = dimensions(head.getUint16(6, true), head.getUint16(8, true));
  } else if (head.byteLength >= 26 && ascii(head, 0, 2) === 'BM') {
    const dibSize = head.getUint32(14, true);
    if (dibSize === 12) size = dimensions(head.getUint16(18, true), head.getUint16(20, true));
    if (dibSize >= 40) size = dimensions(head.getInt32(18, true), Math.abs(head.getInt32(22, true)));
  } else if (head.byteLength >= 8 && isTiffBytes(new Uint8Array(head.buffer, head.byteOffset, 4))) {
    const tiff = await readTiffMetadata(head.byteLength === blob.size ? head : blob);
    size = tiff?.size ?? null;
    orientation = tiff?.orientation ?? 1;
  }
  return { size, orientation, canScaleJpeg: false };
}

async function readWebpOrientation(blob: Blob, signal?: AbortSignal): Promise<number> {
  for (let offset = 12, chunks = 0; chunks < 1024 && offset + 8 <= blob.size; chunks++) {
    signal?.throwIfAborted();
    const header = new DataView(await blob.slice(offset, offset + 8).arrayBuffer());
    const size = header.getUint32(4, true), end = offset + 8 + size;
    if (end > blob.size) break;
    if (ascii(header, 0, 4) === 'EXIF') {
      let exif = blob.slice(offset + 8, end);
      const prefix = new DataView(await exif.slice(0, 6).arrayBuffer());
      if (prefix.byteLength === 6 && ascii(prefix, 0, 6) === 'Exif\0\0') exif = exif.slice(6);
      return (await readTiffMetadata(exif))?.orientation ?? 1;
    }
    offset = end + size % 2;
  }
  return 1;
}

/** Raw camera coordinates and the orientation the browser would apply, from a single header walk. */
export async function readPhotoMetadata(blob: Blob): Promise<PhotoMetadata> {
  return readMetadata(blob, 'photo');
}

/** Read common raster headers without decoding pixels; orientation is opt-in for display previews. */
export async function readImageDimensions(blob: Blob, options: ImageDimensionsOptions = {}): Promise<ImageDimensions | null> {
  const { size, orientation } = await readMetadata(blob, options.applyOrientation ? 'display' : 'size', options.signal);
  return options.applyOrientation ? orient(size, orientation) : size;
}

/** Read the orientation the browser applies, so a full-resolution export can undo it and retain model pixel coordinates. */
export async function readImageOrientation(blob: Blob, signal?: AbortSignal): Promise<number> {
  return (await readMetadata(blob, 'photo', signal)).orientation;
}
