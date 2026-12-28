import { getTouchMediaState, shouldUseTouchMode } from '../../utils/touchDevicePolicy';
import { hasMobileSceneBudget, sceneBudget } from '../../paging/policy';
import type { SpatialBatch } from '../../paging/spatial';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { getBrowserWebGpuCompatibilityBlockReason } from '../../utils/splatBackendPolicy';
import { getSplatFileExtension } from '../../utils/splatFilePolicy';
import { shouldPageCompressedSplat, sogEagerCountLimit } from './compressedPreflight';
import { gaussianPlyStride } from '../core/gaussianPlyBatch';
import { preflightGaussianPly } from './readGaussianPlyHeader';
import { PAGED_COMPRESSED_SPLAT_BYTES, PAGED_SPLAT_BYTES, RESIDENT_PLY_RAM_BYTES } from './pagedSplatLimits';
import { getBrowserWebGpuProvider, requestPreferredWebGpuSplatAdapter } from '../core/webGpuSplatDevice';
import {
  getWebGpuSplatBufferRequirementsForCloudShape, type WebGpuSplatCloudShape, type WebGpuSplatRequiredLimits,
} from '../core/webGpuSplatLimits';
import type { PagedSplatRequest, PagedSplatResponse } from './pagedSplatProtocol';
import type { PackedWebGpuGaussianCloud } from '../core/gaussianCloudPacking';
import { disposeWorker } from '../../utils/disposeWorker';

import {
  registerPagedSplatClassifier,
  registerSogEagerCountLimitProvider,
  shouldPageSplat,
  shouldPageSplatMetadata,
  splatPagingClassification as classification,
} from '../../utils/splatPagingPolicy';
export { shouldPageSplat, shouldPageSplatMetadata };

// Chromium moved the fallback flag from GPUAdapter to GPUAdapterInfo.
type SplatAdapter = {
  limits: WebGpuSplatRequiredLimits;
  isFallbackAdapter?: boolean;
  info?: GPUAdapterInfo & { isFallbackAdapter?: boolean };
};

function allowDesktopPly(file: File) {
  return 2 * file.size < RESIDENT_PLY_RAM_BYTES && !hasMobileSceneBudget()
    && !shouldUseTouchMode(getTouchMediaState(globalThis.matchMedia?.bind(globalThis)))
    && !getBrowserWebGpuCompatibilityBlockReason();
}

function residentPlyLimits(file: File, shape: WebGpuSplatCloudShape & { decodedBytes: number }) {
  const required = getWebGpuSplatBufferRequirementsForCloudShape(shape);
  // Original Blob, FileReader buffer, decoded columns and packed positions /
  // shape / color coexist during worker decode. SH reuses the decoded array.
  return 2 * file.size + shape.decodedBytes + required.gaussianBufferBytes <= RESIDENT_PLY_RAM_BYTES ? required : null;
}

function adapterRequiresPaging(adapter: SplatAdapter | null, required: WebGpuSplatRequiredLimits) {
  if (!adapter?.limits || adapter.isFallbackAdapter || adapter.info?.isFallbackAdapter
    || /swiftshader|llvmpipe|lavapipe|basic render driver/i.test(
      `${adapter.info?.vendor} ${adapter.info?.architecture} ${adapter.info?.description}`)) return true;

  // Require every binding, including all higher-order SH, not just the SH0
  // preview. Unknown limits are not evidence that a full upload will fit.
  const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits;
  return !(Number.isSafeInteger(maxBufferSize) && maxBufferSize >= required.maxBufferSize
    && Number.isSafeInteger(maxStorageBufferBindingSize) && maxStorageBufferBindingSize >= required.maxStorageBufferBindingSize);
}

async function shouldPagePly(file: File, signal?: AbortSignal): Promise<boolean> {
  // Small files can still expand past the threshold (packed PLY, ASCII).
  // Only standard binary records, at least as wide as their decoded columns,
  // can qualify for the larger desktop budget.
  if (file.size < PAGED_SPLAT_BYTES) {
    return ((await preflightGaussianPly(file, signal))?.decodedBytes ?? 0) >= PAGED_SPLAT_BYTES;
  }
  if (!allowDesktopPly(file)) return true;
  const gpu = getBrowserWebGpuProvider();
  if (!gpu) return true;
  const shape = await preflightGaussianPly(file, signal);
  if (!shape?.standard) return true;
  const required = residentPlyLimits(file, shape);
  if (!required) return true;
  signal?.throwIfAborted();
  const adapter = await awaitWithAbort(requestPreferredWebGpuSplatAdapter(gpu), signal);
  return adapterRequiresPaging(adapter, required);
}

/** Our encoder writes standard, uncompressed rows. Reuse the known shape and
 * training adapter, including for later file-based fallback after device loss. */
export function classifyTrainedPly(file: File, count: number, shDegree: number, adapter: SplatAdapter): boolean {
  let paged = false;
  if (file.size >= PAGED_SPLAT_BYTES) {
    const required = allowDesktopPly(file) && residentPlyLimits(file, {
      count, shDegree, decodedBytes: count * gaussianPlyStride(shDegree),
    });
    paged = !required || adapterRequiresPaging(adapter, required);
  }
  classification.set(file, paged);
  return paged;
}

/** Run at discovery, before the original File is handed to any eager renderer
 * or metric. Compressed bytes alone cannot bound the decoded working set. */
export async function classifyPagedSplat(file: File, signal?: AbortSignal): Promise<boolean> {
  signal?.throwIfAborted();
  const known = classification.get(file);
  if (known !== undefined) return known !== false;
  const extension = getSplatFileExtension(file.name);
  if (!file.size || !extension) return false;
  // Catalog counts are hints only. Inspect the actual bytes of small files.
  if (extension !== '.ply' && file.size >= PAGED_COMPRESSED_SPLAT_BYTES) return true;
  let decision: boolean | Error;
  try {
    decision = extension === '.ply'
      ? await shouldPagePly(file, signal)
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

registerSogEagerCountLimitProvider(sogEagerCountLimit);
registerPagedSplatClassifier(classifyPagedSplat);

/** Repeatable batches of standard binary little-endian Gaussian PLY rows. */
export interface GaussianPageSource {
  count: number;
  stride: number;
  positionOffset?: number;
  header: (count: number) => Uint8Array<ArrayBuffer>;
  batches: () => AsyncIterable<SpatialBatch>;
  /** Optional compact index payload. Positions and radii travel separately;
   * selected rows expand to PLY even after the source storage is released. */
  packed?: {
    stride: number;
    batches: () => AsyncIterable<SpatialBatch>;
    expand: (records: Uint8Array) => Uint8Array<ArrayBuffer>;
  };
  dispose: () => void | Promise<void>;
}

/** The original File is cloned into the worker once, not copied into a JS buffer. */
export class PagedSplatSource {
  private initialFile?: File;
  private readonly onPreview: (page: File) => void;
  private readonly onPreviewPacked?: (cloud: PackedWebGpuGaussianCloud) => void;
  private worker?: Worker;
  private pending?: {
    format: 'ply' | 'packed';
    resolve: (value: File | PackedWebGpuGaussianCloud | null) => void;
    reject: (reason?: unknown) => void;
  };
  private lastPage: File | null = null;
  private lastPackedRef: WeakRef<PackedWebGpuGaussianCloud> | null = null;
  private lastPackedEmpty = false;

  constructor(
    file: File,
    onPreview: (page: File) => void,
    onPreviewPacked?: (cloud: PackedWebGpuGaussianCloud) => void,
  ) {
    this.initialFile = file;
    this.onPreview = onPreview;
    this.onPreviewPacked = onPreviewPacked;
  }

  async read(clip: number[], limit: number): Promise<File | null> {
    return this.requestRead(clip, limit, 'ply') as Promise<File | null>;
  }

  async readPacked(clip: number[], limit: number): Promise<PackedWebGpuGaussianCloud | null> {
    return this.requestRead(clip, limit, 'packed') as Promise<PackedWebGpuGaussianCloud | null>;
  }

  private async requestRead(
    clip: number[],
    limit: number,
    format: 'ply' | 'packed',
  ): Promise<File | PackedWebGpuGaussianCloud | null> {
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
    if (format === 'packed') {
      this.lastPage = null;
    } else {
      this.lastPackedRef = null;
      this.lastPackedEmpty = false;
    }
    const deferred = Promise.withResolvers<File | PackedWebGpuGaussianCloud | null>();
    this.pending = { format, resolve: deferred.resolve, reject: deferred.reject };
    const request: PagedSplatRequest = {
      type: 'read',
      clip,
      limit,
      ...(format === 'packed' ? { format: 'packed' } : {}),
    };
    if (this.initialFile) {
      request.file = this.initialFile;
      // A worker cannot query the primary pointer on a desktop-UA iPad.
      request.budget = sceneBudget();
      this.initialFile = undefined;
    }
    try {
      this.worker.postMessage(request);
    } catch (error) {
      this.fail(error);
    }
    return deferred.promise;
  }

  private receive(message: PagedSplatResponse): void {
    if (message.type === 'error') return this.fail(new Error(message.message));
    if (message.type === 'preview') {
      this.onPreview(message.page);
      return;
    }
    if (message.type === 'preview-packed') {
      this.onPreviewPacked?.(message.cloud);
      return;
    }
    if (message.type === 'page') {
      this.lastPage = message.page;
      this.lastPackedRef = null;
      this.lastPackedEmpty = false;
    }
    if (message.type === 'packed') {
      this.lastPage = null;
      this.lastPackedEmpty = message.cloud === null;
      this.lastPackedRef = message.cloud ? new WeakRef(message.cloud) : null;
      const current = this.pending;
      this.pending = undefined;
      current?.resolve(message.cloud);
      return;
    }
    const current = this.pending;
    this.pending = undefined;
    if (!current) return;
    current.resolve(
      current.format === 'packed'
        ? (this.lastPackedEmpty ? null : (this.lastPackedRef?.deref() ?? null))
        : this.lastPage,
    );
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
    this.lastPackedRef = null;
    this.lastPackedEmpty = false;
    const worker = this.worker;
    if (!worker) return;
    this.worker = undefined;
    disposeWorker<PagedSplatResponse>(worker, { type: 'dispose' } satisfies PagedSplatRequest, data => data.type === 'disposed');
  }
}
