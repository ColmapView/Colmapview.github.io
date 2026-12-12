import type { SpatialBatch } from '../paging/spatial';
import { getSplatFileExtension } from '../utils/splatFilePolicy';
import { shouldPageCompressedSplat } from './compressedPreflight';
import { gaussianPlyStride } from './gaussianPlyBatch';
import { gaussianPlyDecodedBytes } from './readGaussianPlyHeader';
import { PAGED_COMPRESSED_SPLAT_BYTES, PAGED_SPLAT_BYTES } from './pagedSplatLimits';
import type { PagedSplatRequest, PagedSplatResponse } from './pagedSplatProtocol';

const classification = new WeakMap<Pick<File, 'name' | 'size'>, boolean | Error>();

export function shouldPageSplat(file: Pick<File, 'name' | 'size'> & { splatCount?: number | null }): boolean {
  const known = classification.get(file);
  if (known !== undefined) return known !== false;
  const extension = getSplatFileExtension(file.name);
  if (!extension || !file.size) return false;
  // A remote catalog may know the actual count before it has any file bytes.
  // Even SH0 expands to 14 float32 values per Gaussian.
  return file.size >= (extension === '.ply' ? PAGED_SPLAT_BYTES : PAGED_COMPRESSED_SPLAT_BYTES)
    || (file.splatCount ?? 0) * gaussianPlyStride(0) >= PAGED_SPLAT_BYTES;
}

/** Run at discovery, before the original File is handed to any eager renderer
 * or metric. Compressed bytes alone cannot bound the decoded working set. */
export async function classifyPagedSplat(file: File, signal?: AbortSignal): Promise<boolean> {
  signal?.throwIfAborted();
  if (shouldPageSplat(file)) return true;
  const extension = getSplatFileExtension(file.name);
  if (!file.size || !extension || classification.has(file)) return false;
  let decision: boolean | Error;
  try {
    decision = extension === '.ply'
      ? await gaussianPlyDecodedBytes(file, signal) >= PAGED_SPLAT_BYTES
      : await shouldPageCompressedSplat(file, signal);
  } catch (error) {
    // A bad optional tile must not prevent loading the reconstruction. Report
    // its actual failure when selected, never fall through to the eager loader.
    decision = error instanceof Error ? error : new Error(String(error));
  }
  signal?.throwIfAborted();
  classification.set(file, decision);
  return decision !== false;
}

/** Repeatable batches of standard binary little-endian Gaussian PLY rows. */
export interface GaussianPageSource {
  count: number;
  stride: number;
  positionOffset?: number;
  header: (count: number) => Uint8Array<ArrayBuffer>;
  batches: () => AsyncIterable<SpatialBatch>;
  dispose: () => void | Promise<void>;
}

/** The original File is cloned into the worker once, not copied into a JS buffer. */
export class PagedSplatSource {
  private initialFile?: File;
  private readonly onPreview: (page: File) => void;
  private worker?: Worker;
  private pending?: PromiseWithResolvers<File | null>;
  private lastPage: File | null = null;

  constructor(file: File, onPreview: (page: File) => void) {
    this.initialFile = file;
    this.onPreview = onPreview;
  }

  async read(clip: number[], limit: number): Promise<File | null> {
    if (this.pending) throw new Error('A Gaussian view is already loading');
    if (!this.worker) {
      if (!this.initialFile) throw new DOMException('Gaussian source disposed', 'AbortError');
      if (!this.initialFile.size) throw new Error('Cannot page a Gaussian source without file bytes');
      const decision = classification.get(this.initialFile);
      if (decision instanceof Error) throw decision;
      const worker = new Worker(new URL('./pagedSplat.worker.ts', import.meta.url), {
        type: 'module', name: 'paged-splat',
      });
      worker.onmessage = (event: MessageEvent<PagedSplatResponse>) => this.receive(event.data);
      worker.onmessageerror = () => this.fail(new Error('Unable to receive the Gaussian view'));
      worker.onerror = event => {
        worker.terminate();
        this.worker = undefined;
        this.fail(new Error(event.message || 'Gaussian paging worker failed'));
      };
      this.worker = worker;
    }
    const pending = this.pending = Promise.withResolvers<File | null>();
    const request: PagedSplatRequest = { type: 'read', clip, limit };
    if (this.initialFile) request.file = this.initialFile;
    this.initialFile = undefined;
    try {
      this.worker.postMessage(request);
    } catch (error) {
      this.fail(error);
    }
    return pending.promise;
  }

  private receive(message: PagedSplatResponse): void {
    if (message.type === 'error') return this.fail(new Error(message.message));
    if (message.type === 'preview') {
      this.onPreview(message.page);
      return;
    }
    if (message.type === 'page') this.lastPage = message.page;
    this.pending?.resolve(this.lastPage);
    this.pending = undefined;
  }

  private fail(error: unknown): void {
    this.pending?.reject(error);
    this.pending = undefined;
    this.dispose();
  }

  dispose(): void {
    this.pending?.reject(new DOMException('Gaussian source disposed', 'AbortError'));
    this.pending = undefined;
    this.initialFile = undefined;
    this.lastPage = null;
    const worker = this.worker;
    if (!worker) return;
    this.worker = undefined;
    // Give the owner time to unlink temporary files, but don't leave a stuck
    // OPFS read and its index alive after a scene switch.
    const stop = () => {
      clearTimeout(deadline);
      worker.onmessage = worker.onmessageerror = worker.onerror = null;
      worker.terminate();
    };
    const deadline = setTimeout(stop, 5000);
    worker.onmessage = ({ data }: MessageEvent<PagedSplatResponse>) => {
      if (data.type === 'disposed') stop();
    };
    worker.onmessageerror = worker.onerror = stop;
    try { worker.postMessage({ type: 'dispose' } satisfies PagedSplatRequest); }
    catch { stop(); }
  }
}
