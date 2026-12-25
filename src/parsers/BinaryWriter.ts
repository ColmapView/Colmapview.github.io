const UTF8_ENCODER = new TextEncoder();
const INITIAL_CHUNK_SIZE = 64 * 1024; // 64 KiB
const MAX_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB

/**
 * Binary writer utility for creating COLMAP binary files.
 * All COLMAP binary data is stored in little-endian byte order.
 *
 * This is the counterpart to BinaryReader.ts for export functionality.
 */
export class BinaryWriter {
  private chunks: Uint8Array<ArrayBuffer>[] = [];
  private chunkBytes = 0;
  private currentBuffer: ArrayBuffer;
  private currentView: DataView;
  private offset = 0;
  private chunkSize = INITIAL_CHUNK_SIZE;

  constructor() {
    this.currentBuffer = new ArrayBuffer(this.chunkSize);
    this.currentView = new DataView(this.currentBuffer);
  }

  /**
   * Ensure there's enough space in the current chunk for the next write.
   * If not, seal the active subarray view (zero-copy) and allocate a larger chunk.
   */
  private ensureCapacity(bytes: number): void {
    if (this.offset + bytes > this.currentBuffer.byteLength) {
      if (this.offset > 0) {
        this.chunks.push(new Uint8Array(this.currentBuffer, 0, this.offset));
        this.chunkBytes += this.offset;
      }
      this.chunkSize = Math.min(MAX_CHUNK_SIZE, this.chunkSize * 2);
      const nextSize = Math.max(this.chunkSize, bytes);
      this.currentBuffer = new ArrayBuffer(nextSize);
      this.currentView = new DataView(this.currentBuffer);
      this.offset = 0;
    }
  }

  writeUint8(value: number): void {
    this.ensureCapacity(1);
    this.currentView.setUint8(this.offset, value);
    this.offset += 1;
  }

  writeUint32(value: number): void {
    this.ensureCapacity(4);
    this.currentView.setUint32(this.offset, value, true); // little-endian
    this.offset += 4;
  }

  writeInt32(value: number): void {
    this.ensureCapacity(4);
    this.currentView.setInt32(this.offset, value, true); // little-endian
    this.offset += 4;
  }

  /**
   * Write unsigned 64-bit integer (for point3D_id, counts, etc.)
   * COLMAP uses uint64_t for point3D_t
   */
  writeUint64(value: bigint): void {
    this.ensureCapacity(8);
    this.currentView.setBigUint64(this.offset, value, true); // little-endian
    this.offset += 8;
  }

  /**
   * Write unsigned 64-bit integer from low and high 32-bit unsigned halves (little-endian).
   * Avoids BigInt allocation on hot export loops (`images.bin`, `points3D.bin`).
   */
  writeUint64Pair(lo: number, hi: number): void {
    this.ensureCapacity(8);
    this.currentView.setUint32(this.offset, lo, true);
    this.currentView.setUint32(this.offset + 4, hi, true);
    this.offset += 8;
  }

  /**
   * Convenience method to write a non-negative integer as uint64 (little-endian).
   */
  writeUint64FromNumber(value: number): void {
    const lo = value >>> 0;
    const hi = Math.floor(value / 0x100000000) >>> 0;
    this.writeUint64Pair(lo, hi);
  }

  /**
   * Write signed 64-bit integer
   */
  writeInt64(value: bigint): void {
    this.ensureCapacity(8);
    this.currentView.setBigInt64(this.offset, value, true); // little-endian
    this.offset += 8;
  }

  writeFloat64(value: number): void {
    this.ensureCapacity(8);
    this.currentView.setFloat64(this.offset, value, true); // little-endian
    this.offset += 8;
  }

  /**
   * Write a null-terminated UTF-8 filename.
   * Matches COLMAP's string format in binary files.
   */
  writeString(str: string): void {
    const encoded = UTF8_ENCODER.encode(str);
    this.ensureCapacity(encoded.byteLength + 1);
    new Uint8Array(this.currentBuffer, this.offset, encoded.byteLength).set(encoded);
    this.offset += encoded.byteLength;
    this.currentView.setUint8(this.offset, 0); // null terminator
    this.offset += 1;
  }

  /**
   * Get the final ArrayBuffer containing all written data.
   * Non-mutating and idempotent: safe to call multiple times or keep writing afterwards.
   */
  toArrayBuffer(): ArrayBuffer {
    const totalSize = this.chunkBytes + this.offset;
    const result = new ArrayBuffer(totalSize);
    const resultView = new Uint8Array(result);
    let position = 0;

    for (const chunk of this.chunks) {
      resultView.set(chunk, position);
      position += chunk.byteLength;
    }

    if (this.offset > 0) {
      resultView.set(new Uint8Array(this.currentBuffer, 0, this.offset), position);
    }

    return result;
  }

  /**
   * Get as Blob for download without concatenating chunks into an intermediate buffer.
   */
  toBlob(): Blob {
    const parts: BlobPart[] = this.offset > 0
      ? [...this.chunks, new Uint8Array(this.currentBuffer, 0, this.offset)]
      : this.chunks;
    return new Blob(parts, { type: 'application/octet-stream' });
  }

  /**
   * Get current total bytes written (across all chunks)
   */
  get bytesWritten(): number {
    return this.chunkBytes + this.offset;
  }
}
