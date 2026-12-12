import { indexImageFile, type ObservationRange } from '../parsers/lazyImageFile';
import type { Point2D, Reconstruction } from '../types/colmap';
import type { Sim3dEuler } from '../types/sim3d';
import { anySignal } from '../utils/abortSignals';
import { awaitWithAbort } from '../utils/awaitWithAbort';
import { filterReconstructionByImageIds } from '../utils/filterReconstruction';
import { appLogger } from '../utils/logger';
import { createSim3dFromEuler, transformReconstruction } from '../utils/sim3dTransforms';
import { MAX_OBSERVATION_PAGE, type ReconstructionLoadFiles, type ReconstructionRequest } from '../wasm/reconstructionProtocol';
import type { BoundingBox } from '../wasm/types';
import { normalizePagedInputs } from './normalizeInputs';
import { observationBatches, pointFileCount } from './pointFile';
import { resolveObservationPage } from './pointStats';
import { PointViewIndex, type PointViewRequest } from './pointView';

export interface PagedModel {
  file: File;
  imagesFile: File;
  ranges: Map<number, ObservationRange>;
  data: Reconstruction;
  deleted: Set<number>;
  transforms: Sim3dEuler[];
  count: number;
  signal: AbortSignal;
  cameraOnly?: boolean;
  /** At least one otherwise valid track claims a feature with an unassigned ID. */
  completeTracks?: boolean;
}

type Edit = Extract<ReconstructionRequest, { operation: 'updateCameras' | 'transform' | 'deleteImages' }>;

/** Original bytes and pose ranges are shared. Only edited metadata and the
 * ordered transform journal change. Never mutate maps in a published revision. */
export function editPagedModel(model: PagedModel, request: Edit): PagedModel {
  const data: Reconstruction = {
    ...model.data, observationIntegrity: undefined, imageStats: new Map(), imageToPoint3DIds: new Map(),
    connectedImagesIndex: new Map(), globalStats: { ...model.data.globalStats },
  };
  const next = { ...model, data, completeTracks: false };
  switch (request.operation) {
    case 'updateCameras':
      data.cameras = request.payload.cameras;
      break;
    case 'transform': {
      const { transform } = request.payload;
      next.data = transformReconstruction(createSim3dFromEuler(transform), data);
      // The shared pose transform also returns an empty points map when invoked
      // without a point source. Our sole source is still the original file.
      delete next.data.points3D;
      next.transforms = [...model.transforms, transform];
      break;
    }
    case 'deleteImages': {
      const removed = new Set(request.payload.imageIds);
      next.data = filterReconstructionByImageIds(data, removed) ?? data;
      next.deleted = new Set(model.deleted);
      for (const id of removed) if (data.images.has(id)) next.deleted.add(id);
      break;
    }
  }
  return next;
}

async function readPage(model: PagedModel, imageId: number, first: number, count: number): Promise<Point2D[]> {
  const range = model.ranges.get(imageId);
  if (!range || !model.data.images.has(imageId)) throw new Error(`Unknown image ${imageId}`);
  if (count > MAX_OBSERVATION_PAGE || first < 0 || count < 0 || first + count > range.count) {
    throw new Error(`Invalid observation page for image ${imageId}`);
  }
  const points = new Array<Point2D>(count);
  const page = { offset: range.offset + 24 * first, count };
  for await (const batch of observationBatches(model.imagesFile, page, model.signal)) {
    const view = batch.data;
    for (let byte = 0, row = batch.first; byte < view.byteLength; byte += 24, row++) {
      const id = view.getBigUint64(byte + 16, true);
      points[row] = {
        xy: [view.getFloat64(byte, true), view.getFloat64(byte + 8, true)],
        point3DId: id === 0xffffffffffffffffn ? -1n : id,
      };
    }
  }
  if (model.completeTracks && count) await resolveObservationPage(model, imageId, first, points);
  model.signal.throwIfAborted();
  return points;
}

interface PagedRevision {
  model: PagedModel;
  floorPositions: Float32Array;
  deferredPreviewIds?: BigUint64Array;
  bounds: BoundingBox | null;
  index?: PointViewIndex;
}

/** One file lifetime spans all the immutable revisions of a single scene. */
export class PagedReconstruction {
  private readonly lifetime: AbortController;
  private normalized?: { dispose(): Promise<void> };
  private revision?: PagedRevision;

  constructor(lifetime: AbortController) {
    this.lifetime = lifetime;
  }

  async open(files: ReconstructionLoadFiles, warnings: string[]) {
    const { signal } = this.lifetime;
    signal.throwIfAborted();
    if (!files.imagesFile.name.toLowerCase().endsWith('.bin') || !files.points3DFile.name.toLowerCase().endsWith('.bin')) {
      const normalized = await normalizePagedInputs(files, signal);
      if (signal.aborted) { await normalized.dispose(); signal.throwIfAborted(); }
      this.normalized = normalized;
      warnings.push(...normalized.warnings);
      files = normalized.files;
    }
    const { imagesFile, cameraOnly } = files;
    const file = cameraOnly && files.points3DFile.size !== 8 ? new File([new Uint8Array(8)], 'points3D.bin') : files.points3DFile;
    const count = await awaitWithAbort(pointFileCount(file), signal);
    const { ranges, images } = await indexImageFile(imagesFile, signal);
    if (cameraOnly) for (const range of ranges.values()) range.count = 0;
    const source: Omit<PagedModel, 'data'> = {
      file, imagesFile, ranges, count, cameraOnly, signal, deleted: new Set(), transforms: [],
    };
    return { source, images };
  }

  get current(): PagedRevision {
    if (!this.revision) throw new Error('No paged reconstruction is loaded');
    return this.revision;
  }

  /** Transfers detach preview columns. Retain floor XYZ and, only when
   * membership overflowed, the bounded ID column for single-image queries. */
  async commit(model: PagedModel, positions: Float32Array, bounds: BoundingBox | null, deferredIds?: BigUint64Array) {
    model.signal.throwIfAborted();
    const next = { model, floorPositions: positions.slice(), bounds, deferredPreviewIds: deferredIds?.slice() };
    await this.releaseIndex();
    model.signal.throwIfAborted();
    this.revision = next;
  }

  private async releaseIndex() {
    const previous = this.revision;
    if (!previous?.index) return;
    const index = previous.index;
    previous.index = undefined;
    try { await index.dispose(); }
    catch (error) {
      // A failed temporary-file unlink must not invalidate authoritative edits
      // or leave a disposed index attached to a surviving revision.
      appLogger.warn('[Reconstruction] Could not release the previous point index:', error);
    }
  }

  async forRequest<T>(signal: AbortSignal | undefined, read: (model: PagedModel) => Promise<T>): Promise<T> {
    const { model } = this.current;
    if (!signal) return read(model);
    const scope = new AbortController();
    try {
      const query = anySignal([model.signal, signal, scope.signal]);
      query.throwIfAborted();
      return await read({ ...model, signal: query });
    } finally {
      // The anySignal polyfill releases its listeners only on abort. Close the
      // per-request link on success and failure, never the scene's lifetime.
      scope.abort();
    }
  }

  pointView(request: PointViewRequest, signal?: AbortSignal) {
    const revision = this.current;
    revision.index ??= new PointViewIndex(revision.model, revision.bounds);
    return revision.index.read(request, signal);
  }

  async previewMembership(imageId: number, signal?: AbortSignal) {
    const revision = this.current;
    const { deferredPreviewIds, model } = revision;
    if (!deferredPreviewIds) {
      const ids = model.data.imageToPoint3DIds.get(imageId);
      return ids ? BigUint64Array.from(ids) : new BigUint64Array(0);
    }
    revision.index ??= new PointViewIndex(model, revision.bounds);
    return revision.index.previewMembership(imageId, deferredPreviewIds, signal);
  }

  observationPage(imageId: number, first: number, count: number, signal?: AbortSignal) {
    return this.forRequest(signal, model => readPage(model, imageId, first, count));
  }

  observations(imageIds: number[], signal?: AbortSignal) {
    return this.forRequest(signal, async model => {
      const result = new Map<number, Point2D[]>();
      let total = 0;
      for (const id of imageIds) {
        if (result.has(id) || !model.data.images.has(id)) continue;
        const count = model.ranges.get(id)!.count;
        total += count;
        if (total > MAX_OBSERVATION_PAGE) throw new Error('Too many observations; request bounded observation pages instead.');
        result.set(id, await readPage(model, id, 0, count));
      }
      return result;
    });
  }

  async dispose(): Promise<void> {
    this.lifetime.abort();
    const releasing = this.releaseIndex(), normalized = this.normalized;
    this.revision = undefined;
    this.normalized = undefined;
    await releasing;
    await normalized?.dispose();
  }
}
