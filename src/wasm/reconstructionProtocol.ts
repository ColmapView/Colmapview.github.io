import type { Camera, Point2D, Reconstruction } from '../types/colmap';
import type { Sim3dEuler } from '../types/sim3d';
import type { BoundingBox } from './types';
import type { Plane } from '../utils/ransac';
import type { HistogramData } from '../utils/histogram';
import type { PointViewRequest, PointViewResult } from '../paging/pointViewTypes';
import { MAX_PREVIEW_POINTS, sceneBudget } from '../paging/policy';
import { assertCompactPointMembership, pointMembershipTransfers, type CompactPointMembership } from './compactPointMembership';

/** Read-only rendering contract. Returned arrays belong to the source and must not be mutated. */
export interface ReconstructionPointSource {
  /** Number of available column rows. Paged totals live in globalStats.totalPoints. */
  readonly pointCount: number;
  readonly immutableBuffers?: boolean;
  readonly paged?: boolean;
  readonly precisePositions?: Float64Array;
  pointView?(request: PointViewRequest, signal?: AbortSignal): Promise<PointViewResult>;
  /** Selected IDs in preview order when the full membership table was too dense. */
  previewMembership?(imageId: number, signal?: AbortSignal): Promise<BigUint64Array>;
  hasPoints(): boolean;
  getPositions(): Float32Array | null;
  getPositionsCopy(): Float32Array | null;
  getColors(): Float32Array | null;
  getColorsCopy(): Float32Array | null;
  getErrors(): Float32Array | null;
  getTrackLengths(): Uint32Array | null;
  getPoint3DIds(): BigUint64Array | null;
  getBoundingBox(): BoundingBox | null;
}

export interface ReconstructionLoadFiles {
  camerasFile: File;
  imagesFile: File;
  points3DFile: File;
  rigsFile?: File;
  framesFile?: File;
  /** The source has poses but no points file; discard dangling observations. */
  cameraOnly?: boolean;
  /** Row-major companion PLY placement, applied by the streaming decoder. */
  plyTransform?: readonly number[];
}

export type ReconstructionPhase = 'initializing' | 'parsing' | 'statistics' | 'snapshot' | 'editing' | 'exporting';
export type ReconstructionExecutionMode = 'worker' | 'main-thread-fallback';

export interface ReconstructionSnapshotData {
  revision: number;
  paged?: boolean;
  /** Metadata/index only: observations and authoritative 3D records stay with the service. */
  reconstruction: Reconstruction;
  /** Present on compact wire snapshots. The service installs read-only membership views. */
  pointMembership?: CompactPointMembership;
  positions: Float32Array;
  /** Original transformed doubles for accurate picks in the paged preview. */
  precisePositions?: Float64Array;
  colors: Float32Array;
  errors: Float32Array;
  trackLengths: Uint32Array;
  point3DIds: BigUint64Array;
  boundingBox: BoundingBox | null;
  diagnostics: {
    parser: 'wasm' | 'javascript' | 'paged';
    parseMs: number;
    statisticsMs: number;
    snapshotMs: number;
    membershipPackMs?: number;
    membershipBytes?: number;
    renderBytes: number;
    wasmHeapBytes: number | null;
    retainedImageBufferBytes: number;
  };
  warnings: string[];
}

export interface ReconstructionExportPayload {
  format: 'binary' | 'text' | 'ply';
  transform?: Sim3dEuler;
  imageNames?: ReadonlyMap<number, string>;
}
export type ReconstructionExportFiles = Record<string, Uint8Array | Blob>;
export type ReconstructionOriginalExport = 'images.bin' | 'points3D.bin';
export interface ReconstructionFloorResult {
  plane: Plane | null;
  distances: Float32Array | null;
  normalFlipped: boolean;
}

export const MAX_OBSERVATION_PAGE = 65536;

export interface ReconstructionOperationPayloads {
  init: null;
  load: ReconstructionLoadFiles;
  observations: { imageIds: number[] };
  observationPage: { imageId: number; first: number; count: number };
  imageConnections: { imageId: number };
  pointView: PointViewRequest;
  previewMembership: { imageId: number };
  transform: { transform: Sim3dEuler };
  deleteImages: { imageIds: number[] };
  updateCameras: { cameras: Map<number, Camera> };
  export: ReconstructionExportPayload;
  floor: { transform: Sim3dEuler; params: { distanceThreshold: number; sampleCount: number; maxIterations?: number } };
  histogram: { type: 'trackLength' | 'error' };
  dispose: null;
}
export interface ReconstructionOperationResults {
  init: null;
  load: ReconstructionSnapshotData;
  observations: Map<number, Point2D[]>;
  observationPage: Point2D[];
  imageConnections: Map<number, number>;
  pointView: PointViewResult;
  previewMembership: BigUint64Array;
  transform: ReconstructionSnapshotData;
  deleteImages: ReconstructionSnapshotData;
  updateCameras: ReconstructionSnapshotData;
  export: ReconstructionExportFiles;
  floor: ReconstructionFloorResult;
  histogram: HistogramData;
  dispose: null;
}
export type ReconstructionOperation = keyof ReconstructionOperationPayloads;
export type ReconstructionRequest = {
  [K in ReconstructionOperation]: {
    requestId: number;
    generation: number;
    operation: K;
    payload: ReconstructionOperationPayloads[K];
  }
}[ReconstructionOperation];

/** Cancel a read without queuing another request behind it or losing the scene. */
export interface ReconstructionCancellation {
  type: 'cancel';
  requestId: number;
  generation: number;
}

export type ReconstructionResponse = {
  requestId: number;
  generation: number;
  operation: ReconstructionOperation;
} & (
  | { type: 'progress'; phase: ReconstructionPhase }
  | {
    type: 'result';
    result: ReconstructionOperationResults[ReconstructionOperation];
    /** Only the worker can compare a returned File by identity to its input. */
    originalExports?: ReconstructionOriginalExport[];
    /** Export path -> worker-staged OPFS entry; never inferred from File.name. */
    temporaryExports?: Record<string, string>;
  }
  | { type: 'error'; error: { code: 'input' | 'operation' | 'protocol'; message: string } }
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
function isId(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}
function isTransform(value: unknown): value is Sim3dEuler {
  if (!isRecord(value)) return false;
  return ['scale', 'rotationX', 'rotationY', 'rotationZ', 'translationX', 'translationY', 'translationZ']
    .every(key => typeof value[key] === 'number' && Number.isFinite(value[key])) && (value.scale as number) > 0;
}
function isFile(value: unknown): value is File {
  return isRecord(value) && typeof value.name === 'string' && isId(value.size)
    && typeof value.arrayBuffer === 'function' && typeof value.text === 'function';
}

function isMatrix(value: unknown): value is number[] {
  if (!Array.isArray(value) || value.length !== 16) return false;
  for (const entry of value) if (!Number.isFinite(entry)) return false;
  return true;
}

function isCameraMap(value: unknown): value is Map<number, Camera> {
  if (!(value instanceof Map)) return false;
  for (const [id, camera] of value) {
    if (!isId(id) || !isRecord(camera) || camera.cameraId !== id || !isId(camera.modelId)
      || !isId(camera.width) || !isId(camera.height) || !Array.isArray(camera.params)) return false;
    for (const param of camera.params) if (!Number.isFinite(param)) return false;
  }
  return true;
}

function isImageNames(value: unknown): value is ReadonlyMap<number, string> {
  if (!(value instanceof Map)) return false;
  for (const [id, name] of value) {
    if (!isId(id) || typeof name !== 'string' || !name || name.includes('\0') || /[\r\n]/.test(name)) return false;
  }
  return true;
}

export function isReconstructionCancellation(value: unknown): value is ReconstructionCancellation {
  return isRecord(value) && value.type === 'cancel' && isId(value.generation) && isId(value.requestId);
}

export function isReconstructionRequest(value: unknown): value is ReconstructionRequest {
  if (!isRecord(value) || !isId(value.requestId) || !isId(value.generation)) return false;
  const payload = value.payload;
  switch (value.operation) {
    case 'init': case 'dispose': return payload === null;
    case 'load': return isRecord(payload) && isFile(payload.camerasFile) && isFile(payload.imagesFile)
      && isFile(payload.points3DFile) && (payload.rigsFile === undefined || isFile(payload.rigsFile))
      && (payload.framesFile === undefined || isFile(payload.framesFile))
      && (payload.cameraOnly === undefined || typeof payload.cameraOnly === 'boolean')
      && (payload.plyTransform === undefined || (isMatrix(payload.plyTransform) && payload.points3DFile.name.toLowerCase().endsWith('.ply')));
    case 'pointView': return isRecord(payload) && isMatrix(payload.clip) && isId(payload.limit) && payload.limit > 0
      && isId(payload.minTrackLength) && isId(payload.thinning)
      && typeof payload.maxReprojectionError === 'number' && payload.maxReprojectionError >= 0
      && (payload.selectedImageId === null || isId(payload.selectedImageId));
    case 'observationPage': return isRecord(payload) && isId(payload.imageId) && isId(payload.first)
      && isId(payload.count) && payload.count <= MAX_OBSERVATION_PAGE && Number.isSafeInteger(payload.first + payload.count);
    case 'previewMembership': case 'imageConnections': return isRecord(payload) && isId(payload.imageId);
    case 'observations': case 'deleteImages': return isRecord(payload)
      && Array.isArray(payload.imageIds) && payload.imageIds.every(isId);
    case 'transform': return isRecord(payload) && isTransform(payload.transform);
    case 'histogram': return isRecord(payload) && (payload.type === 'trackLength' || payload.type === 'error');
    case 'updateCameras': return isRecord(payload) && isCameraMap(payload.cameras);
    case 'floor': return isRecord(payload) && isTransform(payload.transform) && isRecord(payload.params)
      && typeof payload.params.distanceThreshold === 'number' && Number.isFinite(payload.params.distanceThreshold) && payload.params.distanceThreshold > 0
      && isId(payload.params.sampleCount) && payload.params.sampleCount > 0
      && (payload.params.maxIterations === undefined || (isId(payload.params.maxIterations) && payload.params.maxIterations > 0));
    case 'export': return isRecord(payload) && (payload.format === 'binary' || payload.format === 'text' || payload.format === 'ply')
      && (payload.transform === undefined || isTransform(payload.transform))
      && (payload.imageNames === undefined || isImageNames(payload.imageNames));
    default: return false;
  }
}

// TextEncoder and structured-clone bridges can create arrays in another
// realm. The native TypedArray getter checks the precise element type without
// trusting an object's constructor or a caller-supplied Symbol.toStringTag.
const typedArrayName = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), Symbol.toStringTag)!.get!;
export function isTypedColumn<T extends ArrayBufferView>(value: unknown, type: { prototype: T; name: string }): value is T {
  return ArrayBuffer.isView(value) && typedArrayName.call(value) === type.name;
}

export function isReconstructionExportFiles(value: unknown): value is ReconstructionExportFiles {
  if (!isRecord(value) || Array.isArray(value)) return false;
  const parts = Object.values(value);
  return parts.length > 0 && parts.every(part => part instanceof Blob || isTypedColumn(part, Uint8Array));
}

function hasValidExportOwnership(value: Record<string, unknown>): boolean {
  const { result, temporaryExports, originalExports } = value;
  if (temporaryExports === undefined && originalExports === undefined) return true;
  if (value.operation !== 'export' || value.type !== 'result' || !isReconstructionExportFiles(result)) return false;
  const paths = new Set<string>();
  if (temporaryExports !== undefined) {
    if (!isRecord(temporaryExports) || Array.isArray(temporaryExports) || !Object.keys(temporaryExports).length) return false;
    const names = new Set<string>();
    for (const [path, name] of Object.entries(temporaryExports)) {
      if (!Object.hasOwn(result, path) || !(result[path] instanceof Blob)
        || typeof name !== 'string' || !/^export-[\da-f-]+$/i.test(name) || names.has(name)) return false;
      names.add(name);
      paths.add(path);
    }
  }
  if (originalExports !== undefined) {
    if (!Array.isArray(originalExports)) return false;
    for (const path of originalExports) {
      if ((path !== 'images.bin' && path !== 'points3D.bin') || !(result[path] instanceof Blob) || paths.has(path)) return false;
      paths.add(path);
    }
  }
  return true;
}

export function isReconstructionResponse(value: unknown): value is ReconstructionResponse {
  if (!isRecord(value) || !isId(value.requestId) || !isId(value.generation)
    || typeof value.operation !== 'string' || !['init', 'load', 'observations', 'observationPage', 'imageConnections', 'pointView', 'previewMembership',
      'transform', 'deleteImages', 'updateCameras', 'export', 'floor', 'histogram', 'dispose'].includes(value.operation)
    || !hasValidExportOwnership(value)) return false;
  if (value.type === 'progress') return ['initializing', 'parsing', 'statistics', 'snapshot', 'editing', 'exporting'].includes(String(value.phase));
  if (value.type === 'error') return isRecord(value.error) && typeof value.error.message === 'string'
    && ['input', 'operation', 'protocol'].includes(String(value.error.code));
  return value.type === 'result' && 'result' in value;
}

function hasPointColumns(value: Record<string, unknown>): value is Record<string, unknown> & Omit<PointViewResult, 'selectedIds' | 'precisePositions'> {
  if (!isTypedColumn(value.point3DIds, BigUint64Array)) return false;
  const count = value.point3DIds.length;
  return isTypedColumn(value.positions, Float32Array) && value.positions.length === count * 3
    && isTypedColumn(value.colors, Float32Array) && value.colors.length === count * 3
    && isTypedColumn(value.errors, Float32Array) && value.errors.length === count
    && isTypedColumn(value.trackLengths, Uint32Array) && value.trackLengths.length === count;
}

export function assertPointViewResult(value: unknown, request: PointViewRequest): asserts value is PointViewResult {
  if (!isRecord(value) || !hasPointColumns(value) || value.point3DIds.length > Math.min(request.limit, sceneBudget().pointLimit)
    || !isTypedColumn(value.precisePositions, Float64Array) || value.precisePositions.length !== value.positions.length
    || !isTypedColumn(value.selectedIds, BigUint64Array) || value.selectedIds.length > value.point3DIds.length
    || (request.selectedImageId === null && value.selectedIds.length !== 0)) throw new Error('Invalid point view response');
}

export function assertReconstructionSnapshot(value: unknown): asserts value is ReconstructionSnapshotData {
  if (!isRecord(value) || !isId(value.revision) || !hasPointColumns(value)
    || !isRecord(value.reconstruction) || !(value.reconstruction.cameras instanceof Map)
    || !(value.reconstruction.images instanceof Map) || !(value.reconstruction.imageStats instanceof Map)
    || !(value.reconstruction.imageToPoint3DIds instanceof Map) || !(value.reconstruction.connectedImagesIndex instanceof Map)
    || value.reconstruction.points3D !== undefined || !isRecord(value.diagnostics) || !Array.isArray(value.warnings)
    || (value.paged !== undefined && typeof value.paged !== 'boolean')
    || (value.paged === true) !== (value.diagnostics.parser === 'paged')) throw new Error('Invalid reconstruction snapshot');
  if (value.paged) {
    const count = value.point3DIds.length, stats = value.reconstruction.globalStats;
    if (!isRecord(stats) || !isId(stats.totalPoints) || count > MAX_PREVIEW_POINTS || count > stats.totalPoints
      || !isTypedColumn(value.precisePositions, Float64Array) || value.precisePositions.length !== value.positions.length
      || (count === 0) !== (stats.totalPoints === 0) || (count === 0) !== (value.boundingBox === null)) {
      throw new Error('Invalid paged reconstruction counts');
    }
    if (count) {
      const bounds = value.boundingBox;
      if (!isRecord(bounds) || !['minX', 'minY', 'minZ', 'maxX', 'maxY', 'maxZ'].every(key => Number.isFinite(bounds[key]))) {
        throw new Error('Invalid paged reconstruction bounds');
      }
    }
  }
  if (value.pointMembership !== undefined) assertCompactPointMembership(value.pointMembership);
}

/** Only copies owned by the message are transferable. Live WASM memory is never passed here. */
export function reconstructionResultTransfers(result: ReconstructionOperationResults[ReconstructionOperation]): ArrayBuffer[] {
  if (!result || result instanceof Map || Array.isArray(result)) return [];
  if (isTypedColumn(result, BigUint64Array)) return [result.buffer as ArrayBuffer];
  if ('bins' in result) return [];
  if ('distances' in result) return isTypedColumn(result.distances, Float32Array) ? [result.distances.buffer as ArrayBuffer] : [];
  if ('revision' in result) {
    const snapshot = result as ReconstructionSnapshotData;
    const buffers = [snapshot.positions, snapshot.colors, snapshot.errors, snapshot.trackLengths, snapshot.point3DIds]
      .map(array => array.buffer as ArrayBuffer);
    if (snapshot.precisePositions) buffers.push(snapshot.precisePositions.buffer as ArrayBuffer);
    if (snapshot.pointMembership) buffers.push(...pointMembershipTransfers(snapshot.pointMembership));
    return buffers;
  }
  // Point pages consist only of transfer-owned columns. Blob exports, including
  // original Files, are structured-cloned by reference and have no transfer list.
  const buffers = new Set<ArrayBuffer>();
  for (const value of Object.values(result)) {
    if (ArrayBuffer.isView(value) && Object.prototype.toString.call(value.buffer) === '[object ArrayBuffer]') {
      buffers.add(value.buffer as ArrayBuffer);
    }
  }
  return [...buffers];
}
