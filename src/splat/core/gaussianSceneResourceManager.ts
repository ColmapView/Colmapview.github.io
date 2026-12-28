import type { GaussianCloud } from './gaussianCloud';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import type { PackedWebGpuGaussianCloud, WebGpuGaussianCloudBounds } from './gaussianCloudPacking';
import {
  createGpuDeviceBufferUploader,
  uploadPackedWebGpuGaussianSceneResourcesAsync,
  uploadWebGpuGaussianSceneResourcesAsync,
  uploadWebGpuGaussianSceneResources,
  type WebGpuGaussianBufferUploader,
  type WebGpuGaussianSceneResources,
  type WebGpuGaussianSceneUploadAsyncOptions,
  type WebGpuUploadedBuffer,
} from './gaussianSceneResources';
import {
  assertWebGpuDeviceMeetsSplatRequiredLimits,
  getWebGpuSplatRequiredLimitsForCloud,
} from './webGpuSplatLimits';

export interface GaussianSceneResource {
  sceneId: string;
  cloud: GaussianCloud;
  labelPrefix?: string;
}

export interface PackedGaussianSceneResource {
  sceneId: string;
  packed: PackedWebGpuGaussianCloud;
  labelPrefix?: string;
}

export interface GpuGaussianSceneRef {
  sceneId: string;
  device: GPUDevice;
  count: number;
  shDegree: number;
  bounds: WebGpuGaussianCloudBounds;
  gaussianBuffer: WebGpuUploadedBuffer;
  shBuffer: WebGpuUploadedBuffer;
  gaussianByteLength: number;
  shByteLength: number;
  release: () => void;
}

export interface GaussianSceneResourceManagerDeps {
  createBufferUploader?: (device: GPUDevice) => WebGpuGaussianBufferUploader;
  uploadResources?: (
    uploader: WebGpuGaussianBufferUploader,
    cloud: GaussianCloud,
    options?: { labelPrefix?: string }
  ) => WebGpuGaussianSceneResources;
}

interface ResourceEntry {
  resources: WebGpuGaussianSceneResources;
  refCount: number;
  disposed: boolean;
}

interface InFlightUpload {
  promise: Promise<ResourceEntry>;
  controller: AbortController;
  waiters: number;
}

export class GaussianSceneResourceManager {
  private readonly createBufferUploader: NonNullable<GaussianSceneResourceManagerDeps['createBufferUploader']>;
  private readonly uploadResources: NonNullable<GaussianSceneResourceManagerDeps['uploadResources']>;
  private readonly entriesByDevice = new Map<GPUDevice, Map<string, ResourceEntry>>();
  private readonly inFlightByDevice = new Map<GPUDevice, Map<string, InFlightUpload>>();
  private readonly deviceEpochs = new WeakMap<GPUDevice, number>();

  constructor(deps: GaussianSceneResourceManagerDeps = {}) {
    this.createBufferUploader = deps.createBufferUploader ?? createGpuDeviceBufferUploader;
    this.uploadResources = deps.uploadResources ?? uploadWebGpuGaussianSceneResources;
  }

  acquireExisting(device: GPUDevice, rawSceneId: string): GpuGaussianSceneRef | null {
    const sceneId = requireSceneId(rawSceneId);
    const entry = this.entriesByDevice.get(device)?.get(sceneId);
    if (!entry || entry.disposed) return null;
    entry.refCount += 1;
    return this.createSceneRef(device, sceneId, entry);
  }

  acquire(device: GPUDevice, resource: GaussianSceneResource): GpuGaussianSceneRef {
    const sceneId = requireSceneId(resource.sceneId);
    let entries = this.entriesByDevice.get(device);
    if (!entries) {
      entries = new Map();
      this.entriesByDevice.set(device, entries);
    }

    let entry = entries.get(sceneId);
    if (!entry) {
      assertWebGpuDeviceMeetsSplatRequiredLimits(
        device,
        getWebGpuSplatRequiredLimitsForCloud(resource.cloud)
      );
      const uploader = this.createBufferUploader(device);
      const resources = this.uploadResources(uploader, resource.cloud, {
        labelPrefix: resource.labelPrefix ?? sceneId,
      });
      entry = {
        resources,
        refCount: 0,
        disposed: false,
      };
      entries.set(sceneId, entry);
    }

    entry.refCount += 1;
    return this.createSceneRef(device, sceneId, entry);
  }

  async acquireAsync(
    device: GPUDevice,
    resource: GaussianSceneResource,
    options: WebGpuGaussianSceneUploadAsyncOptions = {}
  ): Promise<GpuGaussianSceneRef> {
    return this.acquireWithUploadAsync(
      device,
      resource.sceneId,
      resource.cloud,
      (uploader, uploadOptions) => uploadWebGpuGaussianSceneResourcesAsync(uploader, resource.cloud, uploadOptions),
      options,
      resource.labelPrefix
    );
  }

  async acquirePackedAsync(
    device: GPUDevice,
    resource: PackedGaussianSceneResource,
    options: WebGpuGaussianSceneUploadAsyncOptions = {}
  ): Promise<GpuGaussianSceneRef> {
    return this.acquireWithUploadAsync(
      device,
      resource.sceneId,
      resource.packed,
      (uploader, uploadOptions) => uploadPackedWebGpuGaussianSceneResourcesAsync(uploader, resource.packed, uploadOptions),
      options,
      resource.labelPrefix
    );
  }

  private async acquireWithUploadAsync(
    device: GPUDevice,
    rawSceneId: string,
    shape: Pick<GaussianCloud, 'count' | 'shDegree'>,
    upload: (
      uploader: WebGpuGaussianBufferUploader,
      uploadOptions: WebGpuGaussianSceneUploadAsyncOptions
    ) => Promise<WebGpuGaussianSceneResources>,
    options: WebGpuGaussianSceneUploadAsyncOptions = {},
    fallbackLabelPrefix?: string
  ): Promise<GpuGaussianSceneRef> {
    options.signal?.throwIfAborted();
    const sceneId = requireSceneId(rawSceneId);
    let entries = this.entriesByDevice.get(device);
    if (!entries) {
      entries = new Map();
      this.entriesByDevice.set(device, entries);
    }

    const existing = entries.get(sceneId);
    if (existing && !existing.disposed) {
      existing.refCount += 1;
      return this.createSceneRef(device, sceneId, existing);
    }

    const epoch = this.deviceEpochs.get(device) ?? 0;
    let inFlightMap = this.inFlightByDevice.get(device);
    if (!inFlightMap) {
      inFlightMap = new Map();
      this.inFlightByDevice.set(device, inFlightMap);
    }

    let flight = inFlightMap.get(sceneId);
    if (!flight) {
      assertWebGpuDeviceMeetsSplatRequiredLimits(
        device,
        getWebGpuSplatRequiredLimitsForCloud(shape)
      );
      const controller = new AbortController();
      const uploader = this.createBufferUploader(device);
      const targetEntries = entries;
      let createdFlight: InFlightUpload | undefined;
      const promise = upload(uploader, {
        ...options,
        signal: controller.signal,
        labelPrefix: options.labelPrefix ?? fallbackLabelPrefix ?? sceneId,
      }).then((resources) => {
        if (
          controller.signal.aborted
          || createdFlight?.waiters === 0
          || this.entriesByDevice.get(device) !== targetEntries
          || (this.deviceEpochs.get(device) ?? 0) !== epoch
        ) {
          resources.dispose();
          throw new DOMException('Gaussian scene device was cleared during upload', 'AbortError');
        }
        const created: ResourceEntry = {
          resources,
          refCount: 0,
          disposed: false,
        };
        targetEntries.set(sceneId, created);
        return created;
      }).finally(() => {
        const currentInFlight = this.inFlightByDevice.get(device);
        if (currentInFlight?.get(sceneId)?.promise === promise) {
          currentInFlight.delete(sceneId);
          if (currentInFlight.size === 0) {
            this.inFlightByDevice.delete(device);
          }
        }
      });
      flight = createdFlight = { promise, controller, waiters: 0 };
      inFlightMap.set(sceneId, flight);
    }

    flight.waiters += 1;
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      flight!.waiters = Math.max(0, flight!.waiters - 1);
      if (flight!.waiters === 0) {
        flight!.controller.abort(options.signal?.reason);
      }
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    let resolvedEntry: ResourceEntry | undefined;
    const cleanupOrphanEntry = (orphan: ResourceEntry | undefined) => {
      if (orphan && !orphan.disposed && orphan.refCount === 0 && flight!.waiters === 0) {
        this.disposeEntry(orphan);
        const currentEntries = this.entriesByDevice.get(device);
        if (currentEntries?.get(sceneId) === orphan) {
          currentEntries.delete(sceneId);
          if (currentEntries.size === 0) {
            this.entriesByDevice.delete(device);
          }
        }
      }
    };
    try {
      const entry = await awaitWithAbort(flight.promise, options.signal, cleanupOrphanEntry);
      resolvedEntry = entry;
      if (!settled) {
        settled = true;
        flight.waiters = Math.max(0, flight.waiters - 1);
      }
      options.signal?.throwIfAborted();
      if (
        entry.disposed
        || this.entriesByDevice.get(device) !== entries
        || (this.deviceEpochs.get(device) ?? 0) !== epoch
      ) {
        throw new DOMException('Gaussian scene device was cleared during upload', 'AbortError');
      }
      entry.refCount += 1;
      return this.createSceneRef(device, sceneId, entry);
    } catch (error) {
      if (!settled) {
        settled = true;
        flight.waiters = Math.max(0, flight.waiters - 1);
      }
      cleanupOrphanEntry(resolvedEntry);
      throw error;
    } finally {
      options.signal?.removeEventListener('abort', onAbort);
      if (!settled) {
        settled = true;
        flight.waiters = Math.max(0, flight.waiters - 1);
      }
    }
  }

  getRefCount(device: GPUDevice, sceneId: string): number {
    return this.entriesByDevice.get(device)?.get(sceneId)?.refCount ?? 0;
  }

  clearDevice(device: GPUDevice): void {
    this.deviceEpochs.set(device, (this.deviceEpochs.get(device) ?? 0) + 1);
    const inFlight = this.inFlightByDevice.get(device);
    if (inFlight) {
      for (const flight of inFlight.values()) {
        flight.controller.abort(new DOMException('Gaussian scene device was cleared', 'AbortError'));
      }
      this.inFlightByDevice.delete(device);
    }
    const entries = this.entriesByDevice.get(device);
    if (!entries) return;

    for (const entry of entries.values()) {
      this.disposeEntry(entry);
    }
    this.entriesByDevice.delete(device);
  }

  dispose(): void {
    const devices = new Set<GPUDevice>([
      ...this.entriesByDevice.keys(),
      ...this.inFlightByDevice.keys(),
    ]);
    for (const device of devices) {
      this.clearDevice(device);
    }
  }

  private createSceneRef(
    device: GPUDevice,
    sceneId: string,
    entry: ResourceEntry
  ): GpuGaussianSceneRef {
    let released = false;
    const { resources } = entry;
    return {
      sceneId,
      device,
      count: resources.count,
      shDegree: resources.shDegree,
      bounds: resources.bounds,
      gaussianBuffer: resources.gaussianBuffer,
      shBuffer: resources.shBuffer,
      gaussianByteLength: resources.gaussianByteLength,
      shByteLength: resources.shByteLength,
      release: () => {
        if (released) return;
        released = true;
        this.releaseEntry(device, sceneId, entry);
      },
    };
  }

  private releaseEntry(device: GPUDevice, sceneId: string, entry: ResourceEntry): void {
    if (entry.disposed) return;

    entry.refCount = Math.max(0, entry.refCount - 1);
    if (entry.refCount > 0) return;

    this.disposeEntry(entry);
    const entries = this.entriesByDevice.get(device);
    entries?.delete(sceneId);
    if (entries?.size === 0) {
      this.entriesByDevice.delete(device);
    }
  }

  private disposeEntry(entry: ResourceEntry): void {
    if (entry.disposed) return;

    entry.disposed = true;
    entry.refCount = 0;
    entry.resources.dispose();
  }
}

function requireSceneId(sceneId: string): string {
  const trimmed = sceneId.trim();
  if (!trimmed) {
    throw new Error('Gaussian scene resource requires a non-empty sceneId');
  }
  return trimmed;
}
