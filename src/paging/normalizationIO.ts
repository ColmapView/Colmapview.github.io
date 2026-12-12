import {
  acquireTemporaryLease, archiveStorageDirectory, cleanupArchiveTemporaryFiles, hasArchiveStorage,
  releaseArchiveTemporaryLease, removeArchiveTemporaryFile,
} from '../archive/temporaryStorage';

export const WINDOW_BYTES = 1024 * 1024;
const IO_TIMEOUT_MS = 30_000;

/** Blob reads and most OPFS operations have no AbortSignal parameter. Bound each
 * wait, not the duration of a multi-gigabyte conversion, and clean up late opens. */
async function runIO<T>(signal: AbortSignal, start: () => Promise<T>, abandoned?: (value: T) => Promise<void>): Promise<T> {
  signal.throwIfAborted();
  const stop = Promise.withResolvers<never>();
  const abort = () => stop.reject(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => stop.reject(new DOMException('Reading or staging model data timed out.', 'TimeoutError')), IO_TIMEOUT_MS);
  try {
    const operation = start();
    try { return await Promise.race([operation, stop.promise]); }
    catch (error) {
      if (abandoned) void operation.then(abandoned).catch(() => {});
      throw error;
    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

export async function readWindow(file: File, start: number, signal: AbortSignal, size = WINDOW_BYTES): Promise<ArrayBuffer> {
  const end = Math.min(start + size, file.size);
  const buffer = await runIO(signal, () => file.slice(start, end).arrayBuffer());
  if (buffer.byteLength !== end - start) throw new Error(`Truncated ${file.name} at byte ${start}: short read.`);
  return buffer;
}

/** A conversion owns its staged files until the paged model closes. Writes are
 * strictly sequential, except for count fields patched at explicit positions. */
export class ModelStorage {
  readonly signal: AbortSignal;
  private readonly names: string[] = [];
  private readonly staged: WeakSet<File>;
  private handle?: FileSystemFileHandle;
  private writable?: FileSystemWritableFileStream;

  constructor(signal: AbortSignal, staged: WeakSet<File>) {
    this.signal = signal;
    this.staged = staged;
  }

  private async open() {
    const { signal } = this;
    if (!hasArchiveStorage()) throw new Error('Large text and PLY models require browser file storage (OPFS).');
    if (!this.names.length) await runIO(signal, cleanupArchiveTemporaryFiles);
    const directory = await runIO(signal, archiveStorageDirectory);
    const name = `model-${crypto.randomUUID()}`;
    await runIO(signal, () => acquireTemporaryLease(name, signal), () => releaseArchiveTemporaryLease(name));
    this.names.push(name);
    const handle = await runIO(signal, () => directory.getFileHandle(name, { create: true }), () => removeArchiveTemporaryFile(name));
    this.handle = handle;
    this.writable = await runIO(signal, () => handle.createWritable(), async writer => {
      await writer.abort().catch(() => {});
      await removeArchiveTemporaryFile(name);
    });
  }

  async write(position: number, data: Uint8Array<ArrayBuffer>) {
    if (!this.writable) await this.open();
    await runIO(this.signal, () => this.writable!.write({ type: 'write', position, data }));
  }

  async close(name: string, size: number): Promise<File> {
    await runIO(this.signal, () => this.writable!.close());
    this.writable = undefined;
    const file = await runIO(this.signal, () => this.handle!.getFile());
    this.handle = undefined;
    if (file.size !== size) throw new Error(`Incomplete staged ${name}: expected ${size} bytes, got ${file.size}.`);
    // A File part retains its disk backing; do not read it into an ArrayBuffer.
    const result = new File([file], name);
    this.staged.add(result);
    return result;
  }

  async dispose() {
    // Aborting a writable can itself wait for an outstanding stalled write.
    if (this.writable) void this.writable.abort().catch(() => {});
    this.writable = undefined;
    this.handle = undefined;
    await Promise.all(this.names.splice(0).map(name => removeArchiveTemporaryFile(name).catch(() => {})));
  }
}

/** One reusable output window. No OPFS dependency for a tiny mixed-format
 * sidecar; once spilled, even a single long row can span any number of writes. */
export class NativeWriter {
  readonly bytes = new Uint8Array(WINDOW_BYTES);
  readonly view = new DataView(this.bytes.buffer);
  readonly storage: ModelStorage;
  used = 8; // reserve the file's uint64 record count
  private base = 0;
  private readonly patch = new DataView(new ArrayBuffer(8));

  constructor(storage: ModelStorage) { this.storage = storage; }

  get position() { return this.base + this.used; }
  get remaining() { return this.bytes.length - this.used; }

  async flush() {
    await this.storage.write(this.base, this.bytes.subarray(0, this.used));
    this.base += this.used;
    this.used = 0;
  }

  count(position: number, value: number): void | Promise<void> {
    if (position >= this.base) {
      this.view.setBigUint64(position - this.base, BigInt(value), true);
    } else {
      this.patch.setBigUint64(0, BigInt(value), true);
      return this.storage.write(position, new Uint8Array(this.patch.buffer));
    }
  }

  point(id: bigint, x: number, y: number, z: number, r: number, g: number, b: number, error: number) {
    const v = this.view, p = this.used;
    v.setBigUint64(p, id, true);
    v.setFloat64(p + 8, x, true); v.setFloat64(p + 16, y, true); v.setFloat64(p + 24, z, true);
    v.setUint8(p + 32, r); v.setUint8(p + 33, g); v.setUint8(p + 34, b);
    v.setFloat64(p + 35, error, true);
    v.setBigUint64(p + 43, 0n, true);
    this.used += 51;
  }

  async finish(name: string, count: number): Promise<File> {
    await this.count(0, count);
    if (!this.base) return new File([this.bytes.subarray(0, this.used)], name);
    if (this.used) await this.flush();
    return this.storage.close(name, this.position);
  }
}
