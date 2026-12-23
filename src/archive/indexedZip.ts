import { Inflate } from 'fflate';
import { validateByteRange } from './byteSource';
import { archiveError, ARCHIVE_ENTRY_COUNT_LIMIT, ARCHIVE_INDEX_SIZE_LIMIT, type ArchiveMetadata, type ArchiveStream } from './protocol';
import { assembleEntry, canStreamModel, IndexedArchiveBackend } from './indexedEntry';
import { updateArchiveCrc } from './crc';

interface ZipEntry extends ArchiveMetadata { offset: number; compressedSize: number; method: number; crc: number }
const decoder = new TextDecoder();
function safe64(view: DataView, offset: number): number {
  const value = view.getBigUint64(offset, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('ZIP offset exceeds the supported integer range.');
  return Number(value);
}
function view(bytes: Uint8Array): DataView { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }

/** Central-directory indexing keeps the archive outside the WASM heap. */
export class IndexedZipBackend extends IndexedArchiveBackend<ZipEntry> {
  private dataEnd = 0;

  async list(signal: AbortSignal): Promise<ArchiveMetadata[]> {
    this.entries.clear();
    const length = Math.min(this.source.size, 65557);
    const tail = await this.source.read(this.source.size - length, length);
    const end = view(tail);
    let position = tail.length - 22;
    for (; position >= 0; position--) {
      if (end.getUint32(position, true) === 0x06054b50
        && position + 22 + end.getUint16(position + 20, true) === tail.length) break;
    }
    if (position < 0) throw new Error('ZIP central directory is missing or truncated.');
    if (end.getUint16(position + 4, true) || end.getUint16(position + 6, true)) {
      throw archiveError('Multi-volume ZIP archives are unsupported.', 'ArchiveUnsupportedFeatureError');
    }
    let count = end.getUint16(position + 10, true);
    if (end.getUint16(position + 8, true) !== count) throw new Error('Invalid ZIP volume entry count.');
    let indexSize = end.getUint32(position + 12, true);
    let indexOffset = end.getUint32(position + 16, true);
    const endOffset = this.source.size - length + position;
    if (count === 0xffff || indexSize === 0xffffffff || indexOffset === 0xffffffff) {
      const locator = view(await this.source.read(endOffset - 20, 20));
      if (locator.getUint32(0, true) !== 0x07064b50 || locator.getUint32(4, true) || locator.getUint32(16, true) !== 1) {
        throw new Error('Invalid ZIP64 locator.');
      }
      const record = view(await this.source.read(safe64(locator, 8), 56));
      if (record.getUint32(0, true) !== 0x06064b50 || record.getUint32(16, true) || record.getUint32(20, true)) {
        throw new Error('Invalid ZIP64 central directory.');
      }
      count = safe64(record, 32); indexSize = safe64(record, 40); indexOffset = safe64(record, 48);
    }
    if (count > ARCHIVE_ENTRY_COUNT_LIMIT || indexSize > ARCHIVE_INDEX_SIZE_LIMIT) throw new Error('ZIP file index is too large.');
    validateByteRange(endOffset, indexOffset, indexSize);
    this.dataEnd = indexOffset;
    const index = await this.source.read(indexOffset, indexSize);
    const central = view(index);
    let cursor = 0;
    for (let item = 0; item < count; item++) {
      signal.throwIfAborted();
      if (cursor + 46 > index.length || central.getUint32(cursor, true) !== 0x02014b50) throw new Error('Invalid ZIP entry.');
      const flags = central.getUint16(cursor + 8, true);
      const method = central.getUint16(cursor + 10, true);
      let compressedSize = central.getUint32(cursor + 20, true);
      let size = central.getUint32(cursor + 24, true);
      const nameLength = central.getUint16(cursor + 28, true);
      const extraLength = central.getUint16(cursor + 30, true);
      const commentLength = central.getUint16(cursor + 32, true);
      let offset = central.getUint32(cursor + 42, true);
      const next = cursor + 46 + nameLength + extraLength + commentLength;
      if (next > index.length) throw new Error('Truncated ZIP entry metadata.');
      const nameBytes = index.subarray(cursor + 46, cursor + 46 + nameLength);
      let path = decoder.decode(nameBytes), unicodeName = false;
      const extraEnd = cursor + 46 + nameLength + extraLength;
      for (let extra = cursor + 46 + nameLength; extra + 4 <= extraEnd;) {
        const type = central.getUint16(extra, true), bytes = central.getUint16(extra + 2, true);
        const fieldEnd = extra + 4 + bytes;
        if (fieldEnd > extraEnd) throw new Error('Invalid ZIP extra field.');
        if (type === 1) {
          let field = extra + 4;
          const read = () => { if (field + 8 > fieldEnd) throw new Error('Truncated ZIP64 entry.'); const value = safe64(central, field); field += 8; return value; };
          if (size === 0xffffffff) size = read();
          if (compressedSize === 0xffffffff) compressedSize = read();
          if (offset === 0xffffffff) offset = read();
        } else if (type === 0x7075 && bytes >= 5 && index[extra + 4] === 1
          && central.getUint32(extra + 5, true) === ((updateArchiveCrc(0xffffffff, nameBytes) ^ 0xffffffff) >>> 0)) {
          path = decoder.decode(index.subarray(extra + 9, fieldEnd)); unicodeName = true;
        }
        extra = fieldEnd;
      }
      if (flags & 1 || method !== 0 && method !== 8 || !(flags & 2048) && !unicodeName && nameBytes.some(byte => byte >= 128)) {
        throw archiveError('This ZIP requires the compatibility decoder.', 'ArchiveUnsupportedFeatureError');
      }
      if (central.getUint16(cursor + 34, true)) throw new Error('Multi-volume ZIP entries are unsupported.');
      validateByteRange(indexOffset, offset, compressedSize);
      if (path && !path.endsWith('/')) {
        if (this.entries.has(path)) throw new Error(`Archive contains duplicate file path: ${path}`);
        this.entries.set(path, {
          path, size, compressedSize, offset, method, lastModified: 0, crc: central.getUint32(cursor + 16, true),
        });
      }
      cursor = next;
    }
    return this.metadata();
  }

  async readEntry(path: string, signal: AbortSignal): Promise<File | ArchiveStream> {
    signal.throwIfAborted();
    const entry = this.entries.get(path);
    if (!entry) throw new Error('Archive entry is unavailable.');
    const stored = entry.method === 0;
    const stream = canStreamModel(entry, !stored);
    if (stored && entry.compressedSize !== entry.size) throw new Error('Invalid stored ZIP entry size.');
    const header = view(await this.source.read(entry.offset, 30));
    if (header.getUint32(0, true) !== 0x04034b50 || header.getUint16(8, true) !== entry.method
      || (header.getUint16(6, true) & 1)) throw new Error('Invalid ZIP local header.');
    const start = entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
    validateByteRange(this.dataEnd, start, entry.compressedSize);
    signal.throwIfAborted();
    const original = stored ? this.source.slice?.(start, entry.size) : undefined;
    return assembleEntry(entry, stream, this.verifiedChunks(entry, start, signal), original);
  }

  private async *verifiedChunks(entry: ZipEntry, start: number, signal: AbortSignal) {
    let crc = 0xffffffff, loaded = 0;
    const pending: Uint8Array<ArrayBuffer>[] = [];
    const accept = (bytes: Uint8Array<ArrayBuffer>) => {
      loaded += bytes.length;
      if (loaded > entry.size) throw new Error('ZIP entry exceeds its declared uncompressed size.');
      crc = updateArchiveCrc(crc, bytes);
      if (bytes.length) pending.push(bytes);
    };
    const inflater = entry.method === 8 ? new Inflate(accept) : null;
    // Read larger deflated chunks (256 KiB) to cut HTTP range / IPC round trips 16x,
    // while still feeding 16 KiB slices to Inflate to bound synchronous output.
    const readStep = inflater ? 256 * 1024 : 1024 * 1024;
    const inflateSlice = 16384;
    for (let offset = 0; offset < entry.compressedSize; offset += readStep) {
      signal.throwIfAborted();
      const bytes = await this.source.read(start + offset, Math.min(readStep, entry.compressedSize - offset));
      signal.throwIfAborted();
      if (inflater) {
        const isLastBlock = offset + bytes.length === entry.compressedSize;
        for (let inner = 0; inner < bytes.length; inner += inflateSlice) {
          signal.throwIfAborted();
          const end = Math.min(inner + inflateSlice, bytes.length);
          inflater.push(bytes.subarray(inner, end), isLastBlock && end === bytes.length);
          for (const chunk of pending) yield chunk;
          pending.length = 0;
        }
      } else {
        accept(bytes);
        for (const chunk of pending) yield chunk;
        pending.length = 0;
      }
    }
    signal.throwIfAborted();
    if (loaded !== entry.size || ((crc ^ 0xffffffff) >>> 0) !== entry.crc) throw new Error('ZIP entry failed its size or CRC integrity check.');
  }
}
