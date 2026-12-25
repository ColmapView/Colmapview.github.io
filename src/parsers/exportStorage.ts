import {
  acquireTemporaryLease, ArchiveStorageUnavailableError, hasArchiveStorage, releaseArchiveTemporaryLease,
  removeArchiveTemporaryFile, storeArchiveStream,
} from '../archive/temporaryStorage';
import { anySignal } from '../utils/abortSignals';
import { downloadBlob } from '../utils/download';
import { appLogger } from '../utils/logger';
import { preserveSceneDownloads, retainSceneFile } from '../archive/sceneFiles';
import type { ReconstructionExportFiles } from '../wasm/reconstructionProtocol';

export const MEMORY_EXPORT_LIMIT = 256 * 1024 * 1024;
const STORAGE_REQUIRED = 'Large exports require writable browser storage. Use Save ZIP to file if available, allow site storage, export a smaller selection, or export the model only.';

type Producer<T> = (writable: WritableStream<Uint8Array>, signal: AbortSignal) => Promise<T>;
interface StagingOptions {
  type?: string;
  onChunk?: (chunk: Uint8Array) => void;
  minimumBytes?: number;
  memoryLimit?: number;
}

// Ownership is by object identity, not File.name: a local input can have any
// filename, and structured cloning across the worker boundary loses identity.
const staged = new WeakMap<Blob, string>();
const originals = new WeakMap<Blob, { file: File; release(): Promise<void> }>();

/** Register a completed OPFS write whose active lease is already held here. */
export function registerStagedExport(blob: Blob, temporaryName: string): void {
  staged.set(blob, temporaryName);
}

export function retainExportOriginal(blob: Blob, file: File): Blob {
  const release = retainSceneFile(file);
  if (!release) return blob;
  // In-process exports may share the very same File. Give simultaneous readers
  // distinct keys so one cancellation cannot release another reader's lease.
  const key = blob === file ? blob.slice(0, blob.size, blob.type) : blob;
  originals.set(key, { file, release });
  return key;
}

async function unlinkExport(name: string): Promise<void> {
  try { await removeArchiveTemporaryFile(name); }
  catch (error) { appLogger.warn('Could not release temporary export:', error); }
}

/** Only files explicitly staged by this worker may change owners. */
export function temporaryExportsFor(files: ReconstructionExportFiles): Record<string, string> | undefined {
  let leases: Record<string, string> | undefined;
  for (const [path, file] of Object.entries(files)) {
    if (ArrayBuffer.isView(file)) continue;
    const name = staged.get(file);
    if (name) (leases ??= {})[path] = name;
  }
  return leases;
}

/** After postMessage the export-* grace interval bridges the short gap between
 * exclusive Web Locks. Unsent or cancelled responses have no future owner. */
export async function releaseTemporaryExports(leases: Record<string, string>, adopted: boolean): Promise<void> {
  await Promise.all(Object.values(leases).map(adopted ? releaseArchiveTemporaryLease : unlinkExport));
}

export async function adoptExportFiles(files: ReconstructionExportFiles, leases: Record<string, string>): Promise<void> {
  const signal = new AbortController().signal;
  try {
    for (const name of Object.values(leases)) await acquireTemporaryLease(name, signal);
    for (const [path, name] of Object.entries(leases)) registerStagedExport(files[path] as Blob, name);
  } catch (error) {
    await releaseTemporaryExports(leases, false);
    throw error;
  }
}

/** Consume exactly one owner's claim. Never unlink user-supplied originals. */
export async function disposeExport(blob: Blob): Promise<void> {
  const name = staged.get(blob);
  if (name) {
    staged.delete(blob);
    await unlinkExport(name);
  } else {
    const original = originals.get(blob);
    if (!original) return;
    originals.delete(blob);
    await original.release();
  }
}

export async function discardExportFiles(files: ReconstructionExportFiles): Promise<void> {
  await Promise.all(Object.values(files).map(file => ArrayBuffer.isView(file) ? undefined : disposeExport(file)));
}

/** Only a browser-activated download gets the grace period. Source files may
 * predate this click by days; sceneFiles extends their lease from handoff. */
export async function preserveExportDownload(blob: Blob): Promise<void> {
  const name = staged.get(blob);
  if (name) {
    staged.delete(blob);
    await releaseArchiveTemporaryLease(name);
  } else {
    const original = originals.get(blob);
    if (!original) return;
    preserveSceneDownloads(original.file);
    await disposeExport(blob);
  }
}

export async function downloadExport(blob: Blob, filename: string, signal?: AbortSignal): Promise<void> {
  try {
    signal?.throwIfAborted();
    downloadBlob(blob, filename);
  } catch (error) {
    await disposeExport(blob);
    throw error;
  }
  await preserveExportDownload(blob);
}

/** Start the producer exactly once, after choosing its sink. The producer closes
 * the writable. The caller owns the Blob until disposal or browser handoff. */
export async function stageExport<T>(signal: AbortSignal, produce: Producer<T>, options: StagingOptions = {}):
Promise<{ result: T; blob: Blob }> {
  signal.throwIfAborted();
  if (hasArchiveStorage()) {
    const name = `export-${crypto.randomUUID()}`;
    const controller = new AbortController();
    const exportSignal = anySignal([signal, controller.signal]);
    let written = 0;
    const stream = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, sink) {
        options.onChunk?.(chunk);
        written += chunk.byteLength;
        sink.enqueue(chunk);
      },
    });
    const { promise: opened, resolve: ready } = Promise.withResolvers<void>();
    let storageError: unknown;
    const stored = storeArchiveStream(stream.readable, name, exportSignal, undefined, ready).catch(error => {
      storageError = error;
      controller.abort(error);
      ready();
      return null;
    });
    await opened;
    const setupFailed = storageError instanceof ArchiveStorageUnavailableError;
    try {
      exportSignal.throwIfAborted();
      const result = await produce(stream.writable, exportSignal);
      const file = await stored;
      exportSignal.throwIfAborted();
      if (!file) throw storageError;
      if (file.size !== written) throw new Error('The browser stored an incomplete export.');
      const blob = options.type ? file.slice(0, file.size, options.type) : file;
      registerStagedExport(blob, name);
      return { result, blob };
    } catch (error) {
      controller.abort(error);
      await stream.writable.abort(error).catch(() => {});
      if (await stored) await removeArchiveTemporaryFile(name).catch(() => {});
      signal.throwIfAborted();
      const failure = storageError ?? error;
      const cause = failure instanceof ArchiveStorageUnavailableError ? failure.cause : failure;
      if ((cause as Error)?.name === 'QuotaExceededError') {
        throw new Error('Not enough browser storage for this export. Use Save ZIP to file if available, free disk/site storage, export a smaller selection, or export the model only.', { cause: failure });
      }
      if (!setupFailed) throw failure;
    }
  }

  // Private mode or site storage disabled. Never grow the fallback past its ceiling.
  const limit = options.memoryLimit ?? MEMORY_EXPORT_LIMIT;
  if ((options.minimumBytes ?? 0) > limit) throw new Error(STORAGE_REQUIRED);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  const result = await produce(new WritableStream<Uint8Array>({ write(chunk) {
    signal.throwIfAborted();
    bytes += chunk.byteLength;
    if (bytes > limit) throw new Error(STORAGE_REQUIRED);
    options.onChunk?.(chunk);
    chunks.push(
      chunk.buffer instanceof ArrayBuffer && chunk.byteOffset === 0 && chunk.byteLength === chunk.buffer.byteLength
        ? (chunk as Uint8Array<ArrayBuffer>)
        : new Uint8Array(chunk)
    );
  } }), signal);
  signal.throwIfAborted();
  return { result, blob: new Blob(chunks, { type: options.type }) };
}
