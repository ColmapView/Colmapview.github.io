import { parseWithWasm } from '../parsers/wasmParser';
import { parseCamerasBinary, parseCamerasText } from '../parsers/cameras';
import { parseImagesBinary, parseImagesText } from '../parsers/images';
import { isPhotometricImagesText, PHOTOMETRIC_COLMAP_WARNING } from '../parsers/photometricColmap';
import { parsePoints3DBinary, parsePoints3DText } from '../parsers/points3d';
import { parsePointCloudPlyBuffer } from '../parsers/plyPointCloud';
import { detachUntrackedCloudObservations } from '../parsers/untrackedCloudObservations';
import { assertObservationIntegrity, checkReconstructionObservations, observationIntegrityWarning, unavailableObservationIntegrity, type ObservationIntegrity } from '../parsers/observationIntegrity';
import { parseRigsBinary, parseRigsText } from '../parsers/rigs';
import { parseFramesBinary, parseFramesText } from '../parsers/frames';
import { computeImageStats, computeImageStatsFromWasm } from '../parsers/imageStats';
import { writeCamerasBinary, writeImagesBinary, writePoints3DBinary, writeRigsBinary, writeFramesBinary } from '../parsers/colmapBinaryWriters';
import { writeCamerasText, writeImagesText, writePoints3DText, writeRigsText, writeFramesText } from '../parsers/colmapTextWriters';
import { writePointsPLY } from '../parsers/colmapPlyWriter';
import type { Reconstruction, Point2D, Image } from '../types/colmap';
import type { WasmReconstructionWrapper } from './reconstruction';
import type { BoundingBox } from './types';
import { getWasmMemoryStats, releaseColmapWasmModuleCache } from './init';
import { buildPointMembershipFromWasm, packPointMembership } from './compactPointMembership';
import { createSim3dFromEuler, transformReconstruction } from '../utils/sim3dTransforms';
import { filterReconstructionByImageIds } from '../utils/filterReconstruction';
import { awaitWithAbort } from '../utils/awaitWithAbort';
import { detectFloorPlaneFromPositions, getFloorNormalFlippedForCameraDownSide } from '../utils/floorPlaneAlignment';
import { computeHistogramFromMap, computeHistogramFromWasm } from '../utils/histogram';
import { shouldPageReconstruction } from '../paging/policy';
import { editPagedModel, PagedReconstruction, type PagedModel } from '../paging/pagedReconstruction';
import { analyzePoints, pagedConnections, pagedHistogram } from '../paging/pointStats';
import { exportPagedModel } from '../paging/pointExport';
import type {
  ReconstructionExportFiles, ReconstructionExportPayload, ReconstructionLoadFiles,
  ReconstructionPhase, ReconstructionRequest, ReconstructionOperationResults, ReconstructionSnapshotData,
} from './reconstructionProtocol';

/** The sole owner of the authoritative reconstruction, in a Worker or explicit current-thread fallback. */
export class ReconstructionAuthority {
  private data: Reconstruction | null = null;
  private wasm: WasmReconstructionWrapper | null = null;
  private paged: PagedReconstruction | null = null;
  private revision = 0;
  private parser: ReconstructionSnapshotData['diagnostics']['parser'] = 'javascript';
  private parseMs = 0;
  private retainedImageBufferBytes = 0;
  private warnings: string[] = [];
  private observationIntegrity: ObservationIntegrity | null = null;

  async execute(request: ReconstructionRequest, progress: (phase: ReconstructionPhase) => void, signal?: AbortSignal): Promise<ReconstructionOperationResults[keyof ReconstructionOperationResults]> {
    signal?.throwIfAborted();
    if (this.paged && (request.operation === 'transform' || request.operation === 'deleteImages' || request.operation === 'updateCameras')) {
      progress('editing');
      return this.snapshot(progress, editPagedModel(this.paged.current.model, request));
    }
    switch (request.operation) {
      case 'init': return null;
      case 'load': {
        // Install the new lifetime before yielding to previous-scene cleanup:
        // a fallback caller can dispose synchronously or from onProgress.
        const releasing = this.dispose();
        const lifetime = shouldPageReconstruction(request.payload) ? new AbortController() : undefined;
        const paged = lifetime ? new PagedReconstruction(lifetime) : null;
        this.paged = paged;
        const abort = () => lifetime?.abort(signal?.reason);
        if (lifetime) signal?.addEventListener('abort', abort, { once: true });
        try {
          await releasing;
          return await this.load(request.payload, progress, lifetime?.signal ?? signal);
        } catch (error) {
          if (this.paged === paged) await this.dispose();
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
      case 'observations': {
        if (this.paged) return this.paged.observations(request.payload.imageIds, signal);
        const images = this.requireData().images;
        const result = new Map<number, Point2D[]>();
        for (const id of request.payload.imageIds) {
          if (images.has(id)) result.set(id, this.wasm?.getImagePoints2DArray(id) ?? images.get(id)!.points2D);
        }
        return result;
      }
      case 'transform': {
        progress('editing');
        this.materialize();
        this.data = transformReconstruction(createSim3dFromEuler(request.payload.transform), this.requireData());
        return this.snapshot(progress);
      }
      case 'deleteImages': {
        progress('editing');
        this.materialize();
        this.data = filterReconstructionByImageIds(this.requireData(), new Set(request.payload.imageIds)) ?? this.data;
        this.observationIntegrity = null;
        return this.snapshot(progress);
      }
      case 'updateCameras': {
        this.data = { ...this.requireData(), cameras: request.payload.cameras };
        return this.snapshot(progress);
      }
      case 'export':
        progress('exporting');
        return this.paged ? this.paged.forRequest(signal, model => exportPagedModel(model, request.payload)) : this.exportFiles(request.payload);
      case 'histogram':
        if (this.paged) return this.paged.forRequest(signal, model => pagedHistogram(model, request.payload.type));
        return this.wasm ? computeHistogramFromWasm(this.wasm, request.payload.type)
          : computeHistogramFromMap(this.requireData().points3D!, request.payload.type);
      case 'floor': {
        const data = this.requireData();
        let positions = this.paged?.current.floorPositions ?? this.wasm?.getPositions();
        if (!positions) {
          positions = new Float32Array(data.points3D!.size * 3);
          let index = 0;
          for (const point of data.points3D!.values()) { positions.set(point.xyz, index); index += 3; }
        }
        const result = detectFloorPlaneFromPositions(positions, request.payload.transform, request.payload.params);
        return {
          plane: result.plane, distances: result.distances,
          normalFlipped: getFloorNormalFlippedForCameraDownSide(result.plane, data.images.values(), request.payload.transform, undefined, result.positions),
        };
      }
      case 'dispose': await this.dispose(); return null;
    }
  }

  private async load(files: ReconstructionLoadFiles, progress: (phase: ReconstructionPhase) => void, signal?: AbortSignal): Promise<ReconstructionSnapshotData> {
    signal?.throwIfAborted();
    this.warnings = [];
    const started = performance.now();
    performance.mark('colmap-parse-start');
    const paged = this.paged;
    progress('parsing');
    signal?.throwIfAborted();
    let source: Omit<PagedModel, 'data'> | undefined;
    const parsed = files.cameraOnly || paged ? null : await parseWithWasm(files.camerasFile, files.imagesFile, files.points3DFile, files.rigsFile, files.framesFile);
    let cameras: Reconstruction['cameras'];
    let images: Reconstruction['images'];
    let points3D: Reconstruction['points3D'];
    let rigData = parsed?.rigData;
    if (parsed) {
      this.wasm = parsed.wasmWrapper;
      this.parser = 'wasm';
      this.retainedImageBufferBytes = files.imagesFile.size >= 1024 ** 3 ? parsed.wasmWrapper.retainedImageBufferBytes : files.imagesFile.size;
      cameras = parsed.cameras;
      images = parsed.images;
    } else {
      const cameraData = files.camerasFile.name.toLowerCase().endsWith('.bin')
        ? awaitWithAbort(files.camerasFile.arrayBuffer(), signal).then(parseCamerasBinary)
        : awaitWithAbort(files.camerasFile.text(), signal).then(text => parseCamerasText(text, {
          onSkip: camera => this.warnings.push(`Skipped camera with unsupported model: ${camera.modelName}`),
        }));
      if (paged) {
        this.parser = 'paged';
        [cameras, { images, source }] = await Promise.all([cameraData, paged.open(files, this.warnings)]);
      } else {
        this.parser = 'javascript';
        // Ordinary fallback editing/export needs all records in this owner.
        [cameras, images, points3D] = await Promise.all([
          cameraData,
          files.imagesFile.name.toLowerCase().endsWith('.bin')
            ? files.imagesFile.arrayBuffer().then(buffer => parseImagesBinary(buffer, Boolean(files.cameraOnly)))
            : files.imagesFile.text().then(text => {
              if (isPhotometricImagesText(text)) this.warnings.push(PHOTOMETRIC_COLMAP_WARNING);
              const result = parseImagesText(text, Boolean(files.cameraOnly));
              if (!result.size && text.split(/\r?\n/).some(line => line.trim() && !line.trimStart().startsWith('#'))) {
                throw new Error('No valid image poses were recognized in images.txt. Check the text schema and camera IDs; convert custom formats to COLMAP first.');
              }
              return result;
            }),
          files.points3DFile.name.toLowerCase().endsWith('.bin')
            ? files.points3DFile.arrayBuffer().then(parsePoints3DBinary)
            : files.points3DFile.name.toLowerCase().endsWith('.ply')
              ? files.points3DFile.arrayBuffer().then(parsePointCloudPlyBuffer)
              : files.points3DFile.text().then(parsePoints3DText),
        ]);
      }
    }
    if (files.cameraOnly) {
      for (const image of images.values()) { image.points2D = []; image.numPoints2D = 0; }
      this.warnings.push('Camera-only model: no points3D file was supplied. Observations were omitted from the exported model.');
    }
    if (!paged && files.points3DFile.name.toLowerCase().endsWith('.ply')) {
      const detached = detachUntrackedCloudObservations(images);
      if (detached) this.warnings.push(`XYZ PLY has no COLMAP point IDs. Preserved feature coordinates and disconnected ${detached.toLocaleString()} source 3D references; no matches were inferred.`);
    }
    if (!rigData && files.rigsFile && files.framesFile) {
      try {
        const [rigs, frames] = await Promise.all([
          files.rigsFile.name.toLowerCase().endsWith('.bin')
            ? awaitWithAbort(files.rigsFile.arrayBuffer(), signal).then(parseRigsBinary)
            : awaitWithAbort(files.rigsFile.text(), signal).then(parseRigsText),
          files.framesFile.name.toLowerCase().endsWith('.bin')
            ? awaitWithAbort(files.framesFile.arrayBuffer(), signal).then(parseFramesBinary)
            : awaitWithAbort(files.framesFile.text(), signal).then(parseFramesText),
        ]);
        rigData = { rigs, frames };
      } catch (error) {
        signal?.throwIfAborted();
        this.warnings.push(`Could not load optional rigs/frames: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    signal?.throwIfAborted();
    this.data = {
      cameras, images, points3D, rigData,
      imageStats: new Map(), connectedImagesIndex: new Map(), imageToPoint3DIds: new Map(),
      globalStats: { minError: 0, maxError: 0, avgError: 0, minTrackLength: 0, maxTrackLength: 0, avgTrackLength: 0, totalObservations: 0, totalPoints: 0 },
    };
    this.parseMs = performance.now() - started;
    performance.mark('colmap-parse-end');
    performance.measure('colmap-parse', 'colmap-parse-start', 'colmap-parse-end');
    return this.snapshot(progress, source && { ...source, data: this.data });
  }

  private requirePaged(): PagedReconstruction {
    if (!this.paged) throw new Error('This reconstruction is not paged');
    return this.paged;
  }

  private requireData(): Reconstruction {
    if (!this.data) throw new Error('Reconstruction service has no loaded dataset');
    return this.data;
  }

  private async snapshot(progress: (phase: ReconstructionPhase) => void, model?: PagedModel): Promise<ReconstructionSnapshotData> {
    const data = model?.data ?? this.requireData();
    progress('statistics');
    if (!model && !this.observationIntegrity) {
      try { this.observationIntegrity = checkReconstructionObservations(data, this.wasm); }
      catch (error) { this.observationIntegrity = unavailableObservationIntegrity(error instanceof Error ? error.message : String(error)); }
    }
    const statsStart = performance.now();
    performance.mark('colmap-statistics-start');
    const preview = model && await analyzePoints(model);
    if (model && model.count !== data.globalStats.totalPoints) throw new Error('Point count changed during paged analysis');
    const integrity = (model ? data.observationIntegrity : this.observationIntegrity)
      ?? unavailableObservationIntegrity('No integrity check has completed.');
    const integrityWarning = observationIntegrityWarning(integrity);
    const stats = model ? data : this.wasm
      ? computeImageStatsFromWasm(data.images, this.wasm, { includePointMembership: false })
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
    const count = preview?.point3DIds.length ?? this.wasm?.pointCount ?? data.points3D!.size;
    // These are dedicated transfer-owned copies, never views into live WASM memory.
    const positions = preview?.positions ?? this.wasm?.getPositionsCopy() ?? new Float32Array(count * 3);
    const colors = preview?.colors ?? this.wasm?.getColorsCopy() ?? new Float32Array(count * 3);
    const errors = preview?.errors ?? this.wasm?.getErrors()?.slice() ?? new Float32Array(count);
    const trackLengths = preview?.trackLengths ?? this.wasm?.getTrackLengths()?.slice() ?? new Uint32Array(count);
    const point3DIds = preview?.point3DIds ?? this.wasm?.getPoint3DIds()?.slice() ?? new BigUint64Array(count);
    let boundingBox: BoundingBox | null = preview?.boundingBox ?? this.wasm?.getBoundingBox() ?? null;
    if (!this.wasm && !preview) {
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
    const pointMembership = integrityWarning ? packPointMembership(new Map()) : this.wasm
      ? buildPointMembershipFromWasm(data.images, this.wasm)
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
      this.data = data;
    }
    performance.mark('colmap-snapshot-end');
    performance.measure('colmap-snapshot', 'colmap-snapshot-start', 'colmap-snapshot-end');
    return {
      revision: ++this.revision, paged: Boolean(model), reconstruction, pointMembership, positions, precisePositions: preview?.precisePositions,
      colors, errors, trackLengths, point3DIds, boundingBox,
      warnings: integrityWarning ? [...this.warnings, integrityWarning] : this.warnings,
      diagnostics: {
        parser: this.parser, parseMs: this.parseMs, statisticsMs, snapshotMs: performance.now() - snapshotStart,
        membershipPackMs,
        membershipBytes: pointMembership.imageIds.byteLength + pointMembership.offsets.byteLength + pointMembership.pointIds.byteLength,
        renderBytes: positions.byteLength + (preview?.precisePositions.byteLength ?? 0) + colors.byteLength
          + errors.byteLength + trackLengths.byteLength + point3DIds.byteLength,
        wasmHeapBytes: this.wasm ? this.wasm.getPositions()?.buffer.byteLength ?? getWasmMemoryStats()?.heapSize ?? null : null,
        retainedImageBufferBytes: this.retainedImageBufferBytes,
      },
    };
  }

  /** Edits replace WASM ownership with full records in this same owner, never a second UI reconstruction. */
  private materialize(): void {
    const data = this.requireData();
    if (!this.wasm) return;
    const points3D = this.wasm.buildPoints3DMap();
    const images = new Map<number, Image>();
    for (const [id, image] of data.images) images.set(id, { ...image, points2D: this.wasm.getImagePoints2DArray(id) });
    this.data = { ...data, points3D, images };
    this.wasm.dispose();
    this.wasm = null;
    releaseColmapWasmModuleCache();
    this.retainedImageBufferBytes = 0;
  }

  private exportFiles(payload: ReconstructionExportPayload): ReconstructionExportFiles {
    let data = this.requireData();
    if (payload.format !== 'ply') assertObservationIntegrity(this.observationIntegrity ?? unavailableObservationIntegrity('No integrity check has completed.'));
    // Export realization is temporary. Loaded datasets remain in WASM lazy mode until edited.
    if (payload.transform) data = transformReconstruction(createSim3dFromEuler(payload.transform), data, this.wasm);
    const points = data.points3D ?? this.wasm!.buildPoints3DMap();
    const encoder = new TextEncoder();
    if (payload.format === 'ply') return { 'points.ply': encoder.encode(writePointsPLY(points)) };
    const binary = payload.format === 'binary';
    const extension = binary ? 'bin' : 'txt';
    const bytes = (value: ArrayBuffer | string) => typeof value === 'string' ? encoder.encode(value) : new Uint8Array(value);
    const files: ReconstructionExportFiles = {
      [`cameras.${extension}`]: bytes(binary ? writeCamerasBinary(data.cameras) : writeCamerasText(data.cameras)),
      [`images.${extension}`]: bytes(binary ? writeImagesBinary(data.images, this.wasm) : writeImagesText(data.images, this.wasm)),
      [`points3D.${extension}`]: bytes(binary ? writePoints3DBinary(points) : writePoints3DText(points)),
    };
    if (data.rigData?.rigs.size) files[`rigs.${extension}`] = bytes(binary ? writeRigsBinary(data.rigData.rigs) : writeRigsText(data.rigData.rigs));
    if (data.rigData?.frames.size) files[`frames.${extension}`] = bytes(binary ? writeFramesBinary(data.rigData.frames) : writeFramesText(data.rigData.frames));
    return files;
  }

  async dispose(): Promise<void> {
    const paged = this.paged;
    this.paged = null;
    this.wasm?.dispose();
    this.wasm = null;
    releaseColmapWasmModuleCache();
    this.data = null;
    this.observationIntegrity = null;
    this.retainedImageBufferBytes = 0;
    await paged?.dispose();
  }
}
