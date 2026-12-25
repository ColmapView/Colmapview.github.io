import { awaitWithAbort } from '../utils/awaitWithAbort';
import { downloadExport, stageExport } from '../archive/exportStorage';
import { ZIP_MIME_TYPE, type ZipCompressionLevel } from './zipExportPolicy';

export type AddZipBlob = (path: string, blob: Blob) => Promise<void>;

/** Sequential entries with backpressure, ZIP64 as needed, and no accumulated archive buffer. */
export async function writeStreamingZip<T>(writable: WritableStream<Uint8Array>, signal: AbortSignal,
  content: (add: AddZipBlob) => Promise<T>, options: { preventClose?: boolean; level?: ZipCompressionLevel } = {}): Promise<T> {
  signal.throwIfAborted();
  // Native/core avoids loading compression WASM and worker bundles for uncompressed originals.
  const { ZipWriter, BlobReader } = await import('@zip.js/zip.js/lib/zip-core-native.js');
  signal.throwIfAborted();
  const zip = new ZipWriter(writable, { level: options.level ?? 0, bufferedWrite: false, useWebWorkers: false, signal, preventClose: options.preventClose });
  const result = await content(async (path, blob) => {
    signal.throwIfAborted();
    await zip.add(path, new BlobReader(blob));
    signal.throwIfAborted();
  });
  signal.throwIfAborted();
  await zip.close();
  signal.throwIfAborted();
  return result;
}

/** The chosen file is committed only after a complete, validated ZIP has been written. */
export async function saveStreamingZip<T>(handle: FileSystemFileHandle, signal: AbortSignal,
  content: (add: AddZipBlob, signal: AbortSignal) => Promise<T>): Promise<T> {
  signal.throwIfAborted();
  let writable: FileSystemWritableFileStream | undefined;
  try {
    writable = await awaitWithAbort(handle.createWritable({ keepExistingData: false }), signal,
      late => { void late.abort(signal.reason).catch(() => {}); });
    const result = await writeStreamingZip(writable, signal, add => content(add, signal), { preventClose: true });
    signal.throwIfAborted();
    // close() commits the file. Once it starts, report the result of that commit;
    // a late cancellation cannot roll back a successfully saved file.
    await writable.close();
    return result;
  } catch (error) {
    await writable?.abort(error).catch(() => {});
    signal.throwIfAborted();
    if ((error as Error)?.name === 'QuotaExceededError') {
      throw new Error('Not enough disk space to save this ZIP. Choose another drive or export a smaller selection.', { cause: error });
    }
    throw error;
  }
}

/** Stage completely before publication/download; a failed late entry must never publish a partial ZIP. */
export function stageStreamingZip<T>(signal: AbortSignal,
  content: (add: AddZipBlob, signal: AbortSignal) => Promise<T>,
  options: { minimumBytes?: number; onChunk?: (chunk: Uint8Array) => void; level?: ZipCompressionLevel } = {}) {
  return stageExport(signal, (writable, exportSignal) =>
    writeStreamingZip(writable, exportSignal, add => content(add, exportSignal), { level: options.level }),
  { type: ZIP_MIME_TYPE, minimumBytes: options.minimumBytes, onChunk: options.onChunk });
}

export async function downloadStreamingZip<T>(filename: string, signal: AbortSignal,
  content: (add: AddZipBlob, signal: AbortSignal) => Promise<T>): Promise<T> {
  const { blob, result } = await stageStreamingZip(signal, content);
  await downloadExport(blob, filename, signal);
  return result;
}
