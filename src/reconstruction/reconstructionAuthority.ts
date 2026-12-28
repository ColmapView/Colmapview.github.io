import { parseWithWasm } from './wasmParser';
import { parseCamerasFile, parseImagesFile, parseOptionalRigFiles, parsePoints3DFile } from './jsReconstructionParser';
import { exportNonPagedFiles } from './nonPagedExport';
import { detachUntrackedCloudObservations } from '../parsers/untrackedCloudObservations';
import { checkReconstructionObservations, observationIntegrityWarning, unavailableObservationIntegrity, type ObservationIntegrity } from '../parsers/observationIntegrity';
import { computeImageStats, computeImageStatsFromWasm } from '../parsers/imageStats';
import type { Reconstruction, Point2D, Image } from '../types/colmap';
import type { WasmReconstructionWrapper } from './wasmReconstruction';
import type { BoundingBox } from '../wasm/types';
import { getWasmMemoryStats, releaseColmapWasmModuleCache } from '../wasm/init';
import { buildPointMembershipFromWasm, packPointMembership } from '../wasm/compactPointMembership';
import { createSim3dFromEuler, transformReconstruction } from '../utils/sim3dTransforms';
import { filterReconstructionByImageIds } from '../utils/filterReconstruction';
import { detectFloorPlaneFromPositions, getFloorNormalFlippedForCameraDownSide } from '../utils/floorPlaneAlignment';
import { computeHistogramFromMap, computeHistogramFromWasm } from '../utils/histogram';
import { shouldPageReconstruction } from '../paging/policy';
import { PagedBackend } from '../paging/pagedBackend';
import { editPagedModel, PagedReconstruction, type PagedModel } from '../paging/pagedReconstruction';
import { analyzePoints, pagedConnections } from '../paging/pointStats';
import type {
  ReconstructionExportFiles, ReconstructionExportPayload, ReconstructionLoadFiles,
  ReconstructionPhase, ReconstructionRequest, ReconstructionOperationResults, ReconstructionSnapshotData,
} from './reconstructionProtocol';

interface ReconstructionBackend {
  readonly kind: 'paged' | 'wasm' | 'javascript';
  readonly parser: ReconstructionSnapshotData['diagnostics']['parser'];
  readonly retainedImageBufferBytes: number;
  data: Reconstruction | null;
  observationIntegrity: ObservationIntegrity | null;
  readonly wasmWrapper: WasmReconstructionWrapper | null;
  readonly pagedInstance: PagedReconstruction | null;
  observations(imageIds: number[], signal?: AbortSignal): Promise<Map<number, Point2D[]>>;
  exportFiles(payload: ReconstructionExportPayload, signal?: AbortSignal): Promise<ReconstructionExportFiles>;
  histogram(type: 'error' | 'trackLength', signal?: AbortSignal): Promise<ReturnType<typeof computeHistogramFromMap>>;
  floorPositions(): Float32Array;
  dispose(): Promise<void>;
}

function serializePoints3DPositions(data: Reconstruction): Float32Array {
  const positions = new Float32Array(data.points3D!.size * 3);
  let index = 0;
  for (const point of data.points3D!.values()) {
    positions.set(point.xyz, index);
    index += 3;
  }
  return positions;
}

function requireDataset(backend: ReconstructionBackend | null): Reconstruction {
  if (!backend?.data) throw new Error('Reconstruction service has no loaded dataset');
  return backend.data;
}

class WasmBackend implements ReconstructionBackend {
  readonly kind = 'wasm' as const;
  readonly parser = 'wasm' as const;
  readonly pagedInstance = null;
  readonly wasmWrapper: WasmReconstructionWrapper;
  readonly retainedImageBufferBytes: number;
  data: Reconstruction | null;
  observationIntegrity: ObservationIntegrity | null = null;
  constructor(
    wasmWrapper: WasmReconstructionWrapper,
    retainedImageBufferBytes: number,
    data: Reconstruction | null = null,
  ) {
    this.wasmWrapper = wasmWrapper;
    this.retainedImageBufferBytes = retainedImageBufferBytes;
    this.data = data;
  }

  async observations(imageIds: number[]): Promise<Map<number, Point2D[]>> {
    const images = requireDataset(this).images;
    const result = new Map<number, Point2D[]>();
    for (const id of imageIds) {
      if (images.has(id)) result.set(id, this.wasmWrapper.getImagePoints2DArray(id));
    }
    return result;
  }
  async exportFiles(payload: ReconstructionExportPayload): Promise<ReconstructionExportFiles> {
    return exportNonPagedFiles(requireDataset(this), this.wasmWrapper, this.observationIntegrity, payload);
  }
  async histogram(type: 'error' | 'trackLength'): Promise<ReturnType<typeof computeHistogramFromMap>> {
    return computeHistogramFromWasm(this.wasmWrapper, type);
  }
  floorPositions(): Float32Array {
    return this.wasmWrapper.getPositions() ?? new Float32Array(0);
  }
  async dispose(): Promise<void> {
    this.data = null;
    this.observationIntegrity = null;
    this.wasmWrapper.dispose();
    releaseColmapWasmModuleCache();
  }
}

class InMemoryBackend implements ReconstructionBackend {
  readonly kind = 'javascript' as const;
  readonly parser = 'javascript' as const;
  readonly retainedImageBufferBytes = 0;
  readonly wasmWrapper = null;
  readonly pagedInstance = null;
  data: Reconstruction | null;
  observationIntegrity: ObservationIntegrity | null;
  constructor(
    data: Reconstruction | null = null,
    observationIntegrity: ObservationIntegrity | null = null,
  ) {
    this.data = data;
    this.observationIntegrity = observationIntegrity;
  }

  async observations(imageIds: number[]): Promise<Map<number, Point2D[]>> {
    const images = requireDataset(this).images;
    const result = new Map<number, Point2D[]>();
    for (const id of imageIds) {
      if (images.has(id)) result.set(id, images.get(id)!.points2D);
    }
    return result;
  }
  async exportFiles(payload: ReconstructionExportPayload): Promise<ReconstructionExportFiles> {
    return exportNonPagedFiles(requireDataset(this), null, this.observationIntegrity, payload);
  }
  async histogram(type: 'error' | 'trackLength'): Promise<ReturnType<typeof computeHistogramFromMap>> {
    return computeHistogramFromMap(requireDataset(this).points3D!, type);
  }
  floorPositions(): Float32Array {
    return serializePoints3DPositions(requireDataset(this));
  }
  async dispose(): Promise<void> {
    this.data = null;
    this.observationIntegrity = null;
  }
}

/** The sole owner of the authoritative reconstruction, in a Worker or explicit current-thread fallback. */
export class ReconstructionAuthority {
  private backend: ReconstructionBackend | null = null;
  private revision = 0;
  private parseMs = 0;
  private warnings: string[] = [];

  async execute(request: ReconstructionRequest, progress: (phase: ReconstructionPhase) => void, signal?: AbortSignal): Promise<ReconstructionOperationResults[keyof ReconstructionOperationResults]> {
    signal?.throwIfAborted();
    if (this.backend?.pagedInstance && (request.operation === 'transform' || request.operation === 'deleteImages' || request.operation === 'updateCameras')) {
      progress('editing');
      return this.snapshot(progress, editPagedModel(this.backend.pagedInstance.current.model, request));
    }
    switch (request.operation) {
      case 'init': return null;
      case 'load': {
        // Install the new lifetime before yielding to previous-scene cleanup:
        // a fallback caller can dispose synchronously or from onProgress.
        const releasing = this.dispose();
        const lifetime = shouldPageReconstruction(request.payload) ? new AbortController() : undefined;
        const incoming = lifetime ? new PagedBackend(new PagedReconstruction(lifetime)) : null;
        this.backend = incoming;
        const abort = () => lifetime?.abort(signal?.reason);
        if (lifetime) signal?.addEventListener('abort', abort, { once: true });
        try {
          await releasing;
          return await this.load(request.payload, progress, incoming, lifetime?.signal ?? signal);
        } catch (error) {
          if (incoming ? this.backend === incoming : this.backend === null) {
            await this.dispose();
          }
          throw error;
        } finally {
          if (lifetime) signal?.removeEventListener('abort', abort);
        }
      }
      case 'pointView': return this.requirePaged().pointView(request.payload, signal);
      case 'previewMembership': return this.requirePaged().previewMembership(request.payload.imageId, signal);
      case 'observationPage': {
        const { imageId, first, count } = request.payload;
        return this.requirePaged().observationPage(imageId, first, count, signal);
      }
      case 'imageConnections': return this.requirePaged().forRequest(signal, model => pagedConnections(model, request.payload.imageId));
      case 'observations': return this.requireBackendWithData().observations(request.payload.imageIds, signal);
      case 'transform': {
        progress('editing');
        const backend = this.materialize();
        backend.data = transformReconstruction(createSim3dFromEuler(request.payload.transform), requireDataset(backend));
        return this.snapshot(progress);
      }
      case 'deleteImages': {
        progress('editing');
        const backend = this.materialize();
        backend.data = filterReconstructionByImageIds(requireDataset(backend), new Set(request.payload.imageIds)) ?? backend.data;
        backend.observationIntegrity = null;
        return this.snapshot(progress);
      }
      case 'updateCameras': {
        const backend = this.requireBackendWithData();
        backend.data = { ...requireDataset(backend), cameras: request.payload.cameras };
        return this.snapshot(progress);
      }
      case 'export':
        progress('exporting');
        return this.requireBackendWithData().exportFiles(request.payload, signal);
      case 'histogram':
        return this.requireBackendWithData().histogram(request.payload.type, signal);
      case 'floor': {
        const backend = this.requireBackendWithData();
        const data = requireDataset(backend);
        const result = detectFloorPlaneFromPositions(backend.floorPositions(), request.payload.transform, request.payload.params);
        return {
          plane: result.plane, distances: result.distances,
          normalFlipped: getFloorNormalFlippedForCameraDownSide(result.plane, data.images.values(), request.payload.transform, undefined, result.positions),
        };
      }
      case 'dispose': await this.dispose(); return null;
    }
  }

  private async load(
    files: ReconstructionLoadFiles,
    progress: (phase: ReconstructionPhase) => void,
    incomingPaged: PagedBackend | null,
    signal?: AbortSignal,
  ): Promise<ReconstructionSnapshotData> {
    signal?.throwIfAborted();
    this.warnings = [];
    const started = performance.now();
    performance.mark('colmap-parse-start');
    progress('parsing');
    signal?.throwIfAborted();
    let source: Omit<PagedModel, 'data'> | undefined;
    const parsed = files.cameraOnly || incomingPaged ? null : await parseWithWasm(files.camerasFile, files.imagesFile, files.points3DFile, files.rigsFile, files.framesFile);
    let cameras: Reconstruction['cameras'];
    let images: Reconstruction['images'];
    let points3D: Reconstruction['points3D'];
    let rigData = parsed?.rigData;
    let activeBackend: ReconstructionBackend;
    if (parsed) {
      const retainedBytes = files.imagesFile.size >= 1024 ** 3 ? parsed.wasmWrapper.retainedImageBufferBytes : files.imagesFile.size;
      activeBackend = new WasmBackend(parsed.wasmWrapper, retainedBytes);
      this.backend = activeBackend;
      cameras = parsed.cameras;
      images = parsed.images;
    } else {
      const cameraData = parseCamerasFile(files.camerasFile, this.warnings, signal);
      if (incomingPaged) {
        activeBackend = incomingPaged;
        [cameras, { images, source }] = await Promise.all([cameraData, incomingPaged.pagedInstance.open(files, this.warnings)]);
      } else {
        activeBackend = new InMemoryBackend();
        this.backend = activeBackend;
        // Ordinary fallback editing/export needs all records in this owner.
        [cameras, images, points3D] = await Promise.all([
          cameraData,
          parseImagesFile(files.imagesFile, Boolean(files.cameraOnly), this.warnings),
          parsePoints3DFile(files.points3DFile),
        ]);
      }
    }
    if (files.cameraOnly) {
      for (const image of images.values()) { image.points2D = []; image.numPoints2D = 0; }
      this.warnings.push('Camera-only model: no points3D file was supplied. Observations were omitted from the exported model.');
    }
    if (!incomingPaged && files.points3DFile.name.toLowerCase().endsWith('.ply')) {
      const detached = detachUntrackedCloudObservations(images);
      if (detached) this.warnings.push(`XYZ PLY has no COLMAP point IDs. Preserved feature coordinates and disconnected ${detached.toLocaleString()} source 3D references; no matches were inferred.`);
    }
    if (!rigData) {
      rigData = await parseOptionalRigFiles(files.rigsFile, files.framesFile, this.warnings, signal);
    }
    signal?.throwIfAborted();
    activeBackend.data = {
      cameras, images, points3D, rigData,
      imageStats: new Map(), connectedImagesIndex: new Map(), imageToPoint3DIds: new Map(),
      globalStats: { minError: 0, maxError: 0, avgError: 0, minTrackLength: 0, maxTrackLength: 0, avgTrackLength: 0, totalObservations: 0, totalPoints: 0 },
    };
    this.parseMs = performance.now() - started;
    performance.mark('colmap-parse-end');
    performance.measure('colmap-parse', 'colmap-parse-start', 'colmap-parse-end');
    return this.snapshot(progress, source && { ...source, data: activeBackend.data });
  }

  private requirePaged(): PagedReconstruction {
    if (!this.backend?.pagedInstance) throw new Error('This reconstruction is not paged');
    return this.backend.pagedInstance;
  }

  private requireBackendWithData(): ReconstructionBackend {
    if (!this.backend?.data) throw new Error('Reconstruction service has no loaded dataset');
    return this.backend;
  }

  private async snapshot(progress: (phase: ReconstructionPhase) => void, model?: PagedModel): Promise<ReconstructionSnapshotData> {
    const backend = this.requireBackendWithData();
    const wasm = backend.wasmWrapper;
    const data = model?.data ?? requireDataset(backend);
    progress('statistics');
    if (!model && !backend.observationIntegrity) {
      try { backend.observationIntegrity = checkReconstructionObservations(data, wasm); }
      catch (error) { backend.observationIntegrity = unavailableObservationIntegrity(error instanceof Error ? error.message : String(error)); }
    }
    const statsStart = performance.now();
    performance.mark('colmap-statistics-start');
    const preview = model && await analyzePoints(model);
    if (model && model.count !== data.globalStats.totalPoints) throw new Error('Point count changed during paged analysis');
    const integrity = (model ? data.observationIntegrity : backend.observationIntegrity)
      ?? unavailableObservationIntegrity('No integrity check has completed.');
    const integrityWarning = observationIntegrityWarning(integrity);
    const stats = model ? data : wasm
      ? computeImageStatsFromWasm(data.images, wasm, { includePointMembership: false })
      : computeImageStats(data.images, data.points3D!);
    if (integrityWarning) {
      stats.connectedImagesIndex = new Map();
      stats.imageToPoint3DIds = new Map();
      for (const stat of stats.imageStats.values()) stat.covisibleCount = 0;
    }
    const statisticsMs = performance.now() - statsStart;
    performance.mark('colmap-statistics-end');
    performance.measure('colmap-statistics', 'colmap-statistics-start', 'colmap-statistics-end');
    progress('snapshot');
    const snapshotStart = performance.now();
    performance.mark('colmap-snapshot-start');
    const count = preview?.point3DIds.length ?? wasm?.pointCount ?? data.points3D!.size;
    // These are dedicated transfer-owned copies, never views into live WASM memory.
    const positions = preview?.positions ?? wasm?.getPositionsCopy() ?? new Float32Array(count * 3);
    const colors = preview?.colors ?? wasm?.getColorsCopy() ?? new Float32Array(count * 3);
    const errors = preview?.errors ?? wasm?.getErrors()?.slice() ?? new Float32Array(count);
    const trackLengths = preview?.trackLengths ?? wasm?.getTrackLengths()?.slice() ?? new Uint32Array(count);
    const point3DIds = preview?.point3DIds ?? wasm?.getPoint3DIds()?.slice() ?? new BigUint64Array(count);
    let boundingBox: BoundingBox | null = preview?.boundingBox ?? wasm?.getBoundingBox() ?? null;
    if (!wasm && !preview) {
      let index = 0;
      boundingBox = count ? { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity } : null;
      for (const point of data.points3D!.values()) {
        positions.set(point.xyz, index * 3);
        colors.set(point.rgb.map(channel => channel / 255), index * 3);
        errors[index] = point.error;
        trackLengths[index] = point.track.length;
        point3DIds[index] = point.point3DId;
        if (boundingBox) {
          boundingBox.minX = Math.min(boundingBox.minX, point.xyz[0]); boundingBox.maxX = Math.max(boundingBox.maxX, point.xyz[0]);
          boundingBox.minY = Math.min(boundingBox.minY, point.xyz[1]); boundingBox.maxY = Math.max(boundingBox.maxY, point.xyz[1]);
          boundingBox.minZ = Math.min(boundingBox.minZ, point.xyz[2]); boundingBox.maxZ = Math.max(boundingBox.maxZ, point.xyz[2]);
        }
        index++;
      }
    }
    const images = model ? data.images : new Map<number, Image>();
    if (!model) for (const [id, image] of data.images) images.set(id, {
      ...image, points2D: [], numPoints2D: image.numPoints2D ?? image.points2D.length,
    });
    // Transfer packed membership instead of structured-cloning millions of boxed
    // bigint Set entries. The UI creates read-only views without expanding them.
    const membershipStarted = performance.now();
    const pointMembership = integrityWarning ? packPointMembership(new Map()) : wasm
      ? buildPointMembershipFromWasm(data.images, wasm)
      : packPointMembership(stats.imageToPoint3DIds);
    const membershipPackMs = performance.now() - membershipStarted;
    const reconstruction: Reconstruction = {
      cameras: data.cameras, images, rigData: data.rigData, imageStats: stats.imageStats,
      globalStats: stats.globalStats, connectedImagesIndex: stats.connectedImagesIndex,
      imageToPoint3DIds: new Map(), observationIntegrity: integrity,
    };
    if (model) {
      const deferred = integrity.status === 'valid' && !stats.imageToPoint3DIds.size && trackLengths.some(length => length > 0);
      await this.requirePaged().commit(model, positions, boundingBox, deferred ? point3DIds : undefined);
      backend.data = data;
    }
    performance.mark('colmap-snapshot-end');
    performance.measure('colmap-snapshot', 'colmap-snapshot-start', 'colmap-snapshot-end');
    return {
      revision: ++this.revision, paged: Boolean(model), reconstruction, pointMembership, positions, precisePositions: preview?.precisePositions,
      colors, errors, trackLengths, point3DIds, boundingBox,
      warnings: integrityWarning ? [...this.warnings, integrityWarning] : this.warnings,
      diagnostics: {
        parser: backend.parser, parseMs: this.parseMs, statisticsMs, snapshotMs: performance.now() - snapshotStart,
        membershipPackMs,
        membershipBytes: pointMembership.imageIds.byteLength + pointMembership.offsets.byteLength + pointMembership.pointIds.byteLength,
        renderBytes: positions.byteLength + (preview?.precisePositions.byteLength ?? 0) + colors.byteLength
          + errors.byteLength + trackLengths.byteLength + point3DIds.byteLength,
        wasmHeapBytes: wasm ? wasm.getPositions()?.buffer.byteLength ?? getWasmMemoryStats()?.heapSize ?? null : null,
        retainedImageBufferBytes: backend.retainedImageBufferBytes,
      },
    };
  }

  /** Edits replace WASM ownership with full records in this same owner, never a second UI reconstruction. */
  private materialize(): InMemoryBackend {
    const backend = this.requireBackendWithData();
    const data = requireDataset(backend);
    if (!backend.wasmWrapper) {
      return backend instanceof InMemoryBackend ? backend : new InMemoryBackend(data, backend.observationIntegrity);
    }
    const points3D = backend.wasmWrapper.buildPoints3DMap();
    const images = new Map<number, Image>();
    for (const [id, image] of data.images) images.set(id, { ...image, points2D: backend.wasmWrapper.getImagePoints2DArray(id) });
    const materialized = new InMemoryBackend({ ...data, points3D, images }, backend.observationIntegrity);
    // Atomically swap ownership before releasing WASM resources.
    this.backend = materialized;
    backend.wasmWrapper.dispose();
    releaseColmapWasmModuleCache();
    return materialized;
  }

  async dispose(): Promise<void> {
    const previous = this.backend;
    this.backend = null;
    await previous?.dispose();
  }
}
