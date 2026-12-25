import {
  ArchiveStorageUnavailableError, canUseArchiveStorage, removeArchiveTemporaryFile, storeArchiveStream,
} from './temporaryStorage';
import type { LoadedFiles } from '../types/colmap';
import { appLogger } from '../utils/logger';
import { parseSafeIntegerString } from '../utils/numberParsing';

// Never grow a renderer-side collection to the full size of a large asset, even
// if Content-Length describes the compressed transfer or is simply wrong.
const MEMORY_BYTES = 16 * 1024 * 1024;
// Match the existing single-source budgets for video and publication fallback.
const BLOB_LIMIT = 256 * 1024 * 1024;
const DOWNLOAD_GRACE_MS = 24 * 60 * 60 * 1000;
interface SceneLease { name: string; installed: boolean; reload: boolean; readers: number; keepUntil: number }
const leases = new Map<File, SceneLease>();

/** Browser downloads can outlive the scene and have no completion callback. */
export function preserveSceneDownloads(...files: (File | undefined)[]): void {
  for (const file of files) {
    const lease = file && leases.get(file);
    if (lease) lease.keepUntil = Date.now() + DOWNLOAD_GRACE_MS;
  }
}

/** Capture the exact source at the start of work that may outlive a tile switch. */
export function retainSceneFile(file: File): (() => Promise<void>) | undefined {
  const lease = leases.get(file);
  if (!lease) return;
  lease.readers++;
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    lease.readers--;
    await releaseUninstalledSceneFile(file);
  };
}

/** A loader owns the file until the store adopts it, including across failed scene switches. */
export async function releaseUninstalledSceneFile(file: File): Promise<void> {
  const lease = leases.get(file);
  if (!lease || lease.installed || lease.readers > 0) return;
  leases.delete(file);
  // The scene can be days old by the time the browser starts reading it.
  // Retain its Web Lock from handoff, not just from the file creation date.
  const delay = lease.keepUntil - Date.now();
  if (delay > 0) setTimeout(unlinkSceneFile, delay, lease.name);
  else await unlinkSceneFile(lease.name);
}

async function unlinkSceneFile(name: string): Promise<void> {
  try { await removeArchiveTemporaryFile(name); }
  catch (error) { appLogger.warn('Could not release temporary scene file:', error); }
}

interface SceneFiles {
  loadedFiles: LoadedFiles | null;
  droppedFiles: ReadonlyMap<string, File> | null;
}

/** Reload and the visible scene can independently hold the same original File. */
export function syncSceneFiles(state: SceneFiles, previous: SceneFiles): void {
  if (!leases.size || state.loadedFiles === previous.loadedFiles && state.droppedFiles === previous.droppedFiles) return;
  if (state.droppedFiles !== previous.droppedFiles) {
    for (const lease of leases.values()) lease.reload = false;
    if (state.droppedFiles) for (const file of state.droppedFiles.values()) {
      const lease = leases.get(file);
      if (lease) lease.reload = true;
    }
  }
  const loaded = state.loadedFiles;
  const retained = new Set(loaded?.splatFiles);
  for (const source of loaded?.splatFileSources ?? []) if (source.file) retained.add(source.file);
  for (const [file, lease] of leases) {
    if (lease.reload || retained.has(file) || loaded?.splatFile === file || loaded?.imagesFile === file
      || loaded?.points3DFile === file || loaded?.camerasFile === file || loaded?.rigsFile === file || loaded?.framesFile === file) {
      lease.installed = true;
    } else if (lease.installed) {
      lease.installed = false;
      void releaseUninstalledSceneFile(file);
    }
  }
}

interface ReadOptions {
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
}

async function readBlobBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Could not read downloaded Blob.'));
    reader.readAsArrayBuffer(blob);
  });
}

/** Consume a successful provider response without trusting its advertised size. */
export async function readSceneFile(response: Response, name: string, options: ReadOptions & {
  lastModified?: number;
} = {}): Promise<File> {
  // Use the export namespace so a subsequent download can outlive this page.
  const source = await readDownload(response, { ...options, name, kind: 'export' });
  const temporaryName = 'temporaryName' in source ? source.temporaryName : undefined;
  try {
    options.signal?.throwIfAborted();
    const fileOptions: FilePropertyBag = {
      type: response.headers.get('content-type') ?? ('blob' in source ? source.blob.type : ''),
      lastModified: options.lastModified,
    };
    // Small transfers already have byte parts. Construct the File directly:
    // an intermediate Blob can be stringified by a different File implementation.
    let file = new File('chunks' in source ? source.chunks : [source.blob], name, fileOptions);
    if ('blob' in source && file.size !== source.blob.size) {
      const bytes = await readBlobBytes(source.blob);
      options.signal?.throwIfAborted();
      file = new File([bytes], name, fileOptions);
    }
    if (temporaryName) leases.set(file, { name: temporaryName, installed: false, reload: false, readers: 0, keepUntil: 0 });
    return file;
  } catch (error) {
    if (temporaryName) await unlinkSceneFile(temporaryName);
    throw error;
  }
}

interface DownloadOptions extends ReadOptions {
  name: string;
  kind: 'download' | 'export';
  expectedSize?: number;
  memoryLimit?: number;
  validateSize?: (bytes: number) => void;
}

interface DownloadedBlob { blob: Blob; temporaryName?: string }

/** The consumer owns temporaryName on success and must release it once finished. */
export async function readDownloadedBlob(response: Response, options: DownloadOptions): Promise<DownloadedBlob> {
  const source = await readDownload(response, options);
  return 'chunks' in source ? { blob: new Blob(source.chunks) } : source;
}

async function readDownload(response: Response, options: DownloadOptions): Promise<DownloadedBlob | { chunks: Uint8Array<ArrayBuffer>[] }> {
  const { name, signal = new AbortController().signal, onProgress, validateSize, memoryLimit = BLOB_LIMIT } = options;
  const threshold = Math.min(MEMORY_BYTES, memoryLimit);
  const total = options.expectedSize ?? parseSafeIntegerString(response.headers.get('content-length') ?? '') ?? 0;
  function checkFallback(size: number) {
    if (size > memoryLimit) throw new Error(`Download exceeds the browser memory size limit. Enable browser storage or open ${name} locally.`);
  }
  if (!response.body) {
    signal.throwIfAborted();
    validateSize?.(total);
    checkFallback(total);
    const blob = await response.blob();
    signal.throwIfAborted();
    validateSize?.(blob.size);
    checkFallback(blob.size);
    return { blob };
  }
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel(signal.reason).catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  let loaded = 0;
  const read = async () => {
    signal.throwIfAborted();
    const { done, value } = await reader.read();
    signal.throwIfAborted();
    if (done) return;
    loaded += value.byteLength;
    validateSize?.(loaded);
    onProgress?.(loaded, total);
    signal.throwIfAborted();
    return value;
  };
  try {
    signal.throwIfAborted();
    validateSize?.(total);
    onProgress?.(0, total);
    // Small known-length responses stay in memory. If a transfer was
    // under-reported, feed this prefix to the writer before reading more.
    const prefix: Uint8Array<ArrayBuffer>[] = [];
    const small = total > 0 && total < threshold;
    let disk = !small && await canUseArchiveStorage(signal);
    if (!disk) {
      checkFallback(total);
      while (loaded < threshold && prefix.length < 4096) {
        const bytes = await read();
        if (!bytes) return { chunks: prefix };
        if (bytes.length) prefix.push(bytes as Uint8Array<ArrayBuffer>);
      }
      if (small) disk = await canUseArchiveStorage(signal);
    }
    // No pulls before OPFS setup. Only capability/setup failures are eligible
    // for in-place fallback; never replay an HTTP request or a partial write.
    let next = 0;
    const stream = (fallback: boolean) => new ReadableStream<Uint8Array>({
      async pull(controller) {
        const bytes = next < prefix.length ? prefix[next++] : await read();
        if (fallback) checkFallback(loaded);
        if (bytes) controller.enqueue(bytes);
        else controller.close();
      },
    }, { highWaterMark: 0 });
    if (disk) {
      const temporaryName = `${options.kind}-${crypto.randomUUID()}`;
      try {
        const blob = await storeArchiveStream(stream(false), temporaryName, signal);
        return { blob, temporaryName };
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof ArchiveStorageUnavailableError)) throw error;
      }
    }
    // The browser owns this bounded fallback Blob; it need not be disk-backed.
    checkFallback(Math.max(total, loaded));
    const blob = await new Response(stream(true)).blob();
    signal.throwIfAborted();
    return { blob };
  } finally {
    signal.removeEventListener('abort', cancel);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
