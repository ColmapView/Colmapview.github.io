import { describe, expect, it } from 'vitest';
import { BinaryWriter } from '../../parsers/BinaryWriter';

/** Whole-buffer ownership guard matching src/sfm/workerPool.ts transfer checks. */
function isTransferableWholeBuffer(view: ArrayBufferView): boolean {
  return (
    view.buffer instanceof ArrayBuffer &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength
  );
}

describe('transferOwnershipContracts: whole-buffer transfer guard', () => {
  it('accepts full owning ArrayBuffer views and rejects sliced/subarray views', () => {
    const owned = new Uint8Array(64);
    expect(isTransferableWholeBuffer(owned)).toBe(true);

    const f32Owned = new Float32Array(new ArrayBuffer(32));
    expect(isTransferableWholeBuffer(f32Owned)).toBe(true);

    const slice = owned.subarray(8, 32);
    expect(isTransferableWholeBuffer(slice)).toBe(false);

    const offsetView = new Uint8Array(owned.buffer, 4, 60);
    expect(isTransferableWholeBuffer(offsetView)).toBe(false);

    const truncatedView = new Uint8Array(owned.buffer, 0, 32);
    expect(isTransferableWholeBuffer(truncatedView)).toBe(false);
  });

  it('rejects empty views backed by non-empty buffers', () => {
    const backing = new ArrayBuffer(16);
    const emptySub = new Uint8Array(backing, 0, 0);
    expect(isTransferableWholeBuffer(emptySub)).toBe(false);
    expect(isTransferableWholeBuffer(new Uint8Array(0))).toBe(true);
  });
});

async function blobToBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsArrayBuffer(blob);
  });
  return new Uint8Array(buffer);
}

describe('transferOwnershipContracts: BinaryWriter.toBlob() byte equality', () => {
  it('produces identical bytes to toArrayBuffer() across multi-chunk writes and stays idempotent', async () => {
    const writer = new BinaryWriter();
    writer.writeUint32(0x12345678);
    writer.writeInt32(-42);
    writer.writeUint64(0xffffffffffffffffn);
    writer.writeFloat64(Math.PI);
    writer.writeString('images/cam_001.jpg');
    // Force chunk rollover past INITIAL_CHUNK_SIZE (64 KiB)
    for (let i = 0; i < 10_000; i++) {
      writer.writeFloat64(i * 0.25);
    }

    const buf1 = new Uint8Array(writer.toArrayBuffer());
    const blobBytes = await blobToBytes(writer.toBlob());
    expect(blobBytes.byteLength).toBe(writer.bytesWritten);
    expect(blobBytes).toEqual(buf1);

    // Calling toArrayBuffer / toBlob is non-mutating and safe to append after
    writer.writeUint8(0xaa);
    const buf2 = new Uint8Array(writer.toArrayBuffer());
    const blob2Bytes = await blobToBytes(writer.toBlob());
    expect(buf2.byteLength).toBe(buf1.byteLength + 1);
    expect(buf2[buf2.byteLength - 1]).toBe(0xaa);
    expect(blob2Bytes).toEqual(buf2);
  });
});
