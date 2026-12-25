import { yieldToMain } from '../../dataset/importers/yieldToMain';
import { BRIGHTNESS } from '../../theme/colors';
import type { Reconstruction } from '../../types/colmap';
import { appLogger } from '../../utils/logger';
import type { ReconstructionPointSource } from '../../reconstruction/reconstructionProtocol';
import { type PointCloudFilterOptions, shouldUsePointCloudFastPath } from '../../paging/pointCloudDataPolicy';
import {
  createPointCloudKernel,
  type PointCloudColumns,
  type PointCloudFrame,
  type PointCloudKernel,
  type PointCloudRequest,
} from './pointCloudKernel';
import {
  createPointCloudUpload,
  restorePointCloudFrame,
  type PointCloudUpload,
  type PointCloudWorkerReply,
} from './pointCloudWorkerProtocol';

const WORKER_STARTUP_TIMEOUT_MS = 15_000;
const MAX_LOCAL_PREVIEW_POINTS = 32_768;

export interface PointCloudInput {
  wasmReconstruction: ReconstructionPointSource | null;
  points3D: Reconstruction['points3D'];
}

export interface PointCloudSession {
  render(request: PointCloudRequest, geometry: boolean): Promise<PointCloudFrame>;
  cancel(): void;
  dispose(): void;
}

// Live heap views may be detached by the next WASM call. Snapshot them before
// yielding; reconstruction-service snapshots already own immutable buffers.
function readWasmColumns(source: ReconstructionPointSource): PointCloudColumns | null {
  const count = source.pointCount;
  const positions = source.getPositions();
  if (!positions || positions.length !== count * 3 || !Number.isFinite(positions[0])) return null;
  const immutable = source.immutableBuffers;
  function snapshot<T extends { length: number; slice(): T }>(view: T | null, length = count): T | null {
    if (!view || view.length !== length) return null;
    return immutable ? view : view.slice();
  }
  return {
    fromMap: false,
    positions: immutable ? positions : positions.slice(),
    colors: snapshot(source.getColors(), count * 3),
    errors: snapshot(source.getErrors()),
    trackLengths: snapshot(source.getTrackLengths()),
    point3DIds: snapshot(source.getPoint3DIds()),
  };
}

function* readMapColumns(points3D: PointCloudInput['points3D']): Generator<undefined, PointCloudColumns> {
  if (!points3D?.size) {
    return {
      fromMap: true, positions: new Float32Array(0), colors: null,
      errors: null, trackLengths: null, point3DIds: null,
    };
  }

  // A large Map cannot be cloned to the worker without cloning every track.
  // Leave cancellation points between batches.
  const count = points3D.size;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const errors = new Float64Array(count);
  const trackLengths = new Uint32Array(count);
  const point3DIds = new BigUint64Array(count);
  let i = 0;
  for (const point of points3D.values()) {
    const offset = i * 3;
    positions[offset] = point.xyz[0];
    positions[offset + 1] = point.xyz[1];
    positions[offset + 2] = point.xyz[2];
    colors[offset] = point.rgb[0] / BRIGHTNESS.max;
    colors[offset + 1] = point.rgb[1] / BRIGHTNESS.max;
    colors[offset + 2] = point.rgb[2] / BRIGHTNESS.max;
    errors[i] = point.error;
    trackLengths[i] = point.track.length;
    point3DIds[i] = point.point3DId;
    i++;
    if (i % 16_384 === 0 && i < count) yield;
  }
  return { fromMap: true, positions, colors, errors, trackLengths, point3DIds };
}

export interface PointCloudColumnSource {
  readBatch(filters: PointCloudFilterOptions): PointCloudColumns | undefined;
  read(filters: PointCloudFilterOptions): PointCloudColumns;
}

/** Snapshot WASM once. Pack the Map only if a request needs it, keeping all
 * columns (especially IDs) in the same source's row order. */
export function preparePointCloudColumns({ wasmReconstruction, points3D }: PointCloudInput): PointCloudColumnSource {
  const wasm = wasmReconstruction?.hasPoints() ? readWasmColumns(wasmReconstruction) : null;
  const needsMapForFilters = wasm && points3D?.size && (!wasm.errors || !wasm.trackLengths);
  let packing: Generator<undefined, PointCloudColumns> | undefined;
  let map: PointCloudColumns | undefined;

  function readBatch(filters: PointCloudFilterOptions) {
    if (wasm && (!needsMapForFilters || shouldUsePointCloudFastPath(filters))) return wasm;
    packing ??= readMapColumns(points3D);
    return map ??= packing.next().value;
  }

  function read(filters: PointCloudFilterOptions): PointCloudColumns {
    let columns = readBatch(filters);
    while (!columns) columns = readBatch(filters);
    return columns;
  }

  return { readBatch, read };
}

interface RenderJob {
  id: number;
  request: PointCloudRequest;
  geometry: boolean;
  resolve: (frame: PointCloudFrame) => void;
  reject: (reason: unknown) => void;
}

// Only this combination gathers sampled rows without scanning membership or
// normalizing a color channel over the whole cloud. Leave dense jobs to the worker.
function canPreviewLocally(columns: PointCloudColumns, { request, geometry }: RenderJob): boolean {
  const { filters, style, limit } = request;
  const total = columns.positions.length / 3;
  return geometry && !columns.fromMap && total > MAX_LOCAL_PREVIEW_POINTS
    && limit <= MAX_LOCAL_PREVIEW_POINTS && limit * 3 <= total
    && style.colorMode === 'rgb' && style.floorColorMode === 'off'
    && shouldUsePointCloudFastPath(filters);
}

/** One source, one in-flight worker operation, and only the newest consumer. */
export function createPointCloudSession(input: PointCloudInput): PointCloudSession {
  let source: PointCloudColumnSource | null = preparePointCloudColumns(input);
  let columns: PointCloudColumns | undefined;
  let local: PointCloudKernel | null = null;
  let worker: Worker | null | undefined = typeof Worker === 'undefined' ? null : undefined;
  let startupTimer: number | undefined;
  let upload: PointCloudUpload | null = null;
  let pending: RenderJob | null = null;
  let nextId = 0;
  let busy = false;

  function clearStartupTimer() {
    if (startupTimer === undefined) return;
    window.clearTimeout(startupTimer);
    startupTimer = undefined;
  }

  function closeWorker() {
    clearStartupTimer();
    if (worker) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
    worker = null;
    upload = null;
  }

  function fail(error: unknown) {
    pending?.reject(error);
    pending = null;
    busy = false;
  }

  function fallback(error: unknown) {
    closeWorker();
    appLogger.warn('[PointCloud] Rendering worker unavailable; using local renderer', error);
    dispatch();
  }

  function receive({ data }: MessageEvent<PointCloudWorkerReply>) {
    if (data?.type === 'error') {
      fallback(data.message);
      return;
    }
    if (data?.type !== 'received' && data?.type !== 'frame') return;
    clearStartupTimer();
    if (data.type === 'frame' && pending?.id === data.id && columns) {
      pending.resolve(restorePointCloudFrame(data.frame, columns));
      pending = null;
    }
    // A stale frame or upload acknowledgement frees the slot for the latest
    // request. Never enqueue a backlog of full-size jobs in the worker.
    dispatch();
  }

  function renderLocal() {
    if (pending && columns) {
      try {
        local ??= createPointCloudKernel(columns);
        pending.resolve(local.render(pending.request, pending.geometry));
        pending = null;
      } catch (error) {
        fail(error);
      }
    }
    busy = false;
  }

  function dispatch() {
    if (!pending || !source) {
      busy = false;
      return;
    }
    let next: PointCloudColumns | undefined;
    try {
      next = source.readBatch(pending.request.filters);
    } catch (error) {
      source = null;
      fail(error);
      return;
    }
    if (!next) {
      void yieldToMain().then(dispatch, fail);
      return;
    }
    if (columns !== next) {
      // The worker's uploaded columns and membership cache belong to one row
      // order. Never mix them with the other source on a filter change.
      if (worker) {
        closeWorker();
        worker = undefined;
      }
      local = null;
      columns = next;
    }
    if (worker === null || canPreviewLocally(next, pending)) {
      // Preview directly from the retained views. Refinement can start or
      // resume the upload later. Re-select columns if superseded at the yield.
      const job = pending;
      void yieldToMain().then(() => pending === job ? renderLocal() : dispatch(), fail);
      return;
    }
    try {
      if (!worker) {
        const active = new Worker(new URL('./pointCloud.worker.ts', import.meta.url), {
          type: 'module', name: 'point-cloud-render',
        });
        worker = active;
        active.onmessage = event => {
          if (worker === active) receive(event);
        };
        active.onmessageerror = event => {
          if (worker === active) fallback(event);
        };
        active.onerror = event => {
          if (worker !== active) return;
          event.preventDefault();
          fallback(event.message);
        };
        // Bound module startup only, not uploads or rendering of large clouds.
        startupTimer = window.setTimeout(() => {
          if (worker === active) fallback(new Error('Point-cloud worker initialization timed out'));
        }, WORKER_STARTUP_TIMEOUT_MS);
      }
      upload ??= createPointCloudUpload(next);
      const message = upload(pending.id, pending.request, pending.geometry);
      worker.postMessage(message, message.type === 'column' ? [message.bytes] : []);
    } catch (error) {
      fallback(error);
    }
  }

  function cancel() {
    pending?.reject(new DOMException('Point-cloud render cancelled', 'AbortError'));
    pending = null;
  }

  function render(request: PointCloudRequest, geometry: boolean): Promise<PointCloudFrame> {
    if (!source) return Promise.reject(new DOMException('Point-cloud session disposed', 'AbortError'));
    cancel();
    const { promise, resolve, reject } = Promise.withResolvers<PointCloudFrame>();
    pending = { id: ++nextId, request, geometry, resolve, reject };
    if (busy) return promise;
    busy = true;
    // Give a new preview priority over refinement, but don't delay a preview
    // or a recolor behind another frame. Coalesce even same-task churn.
    if (geometry && request.limit === Infinity && worker !== null) {
      void yieldToMain().then(dispatch, fail);
    } else {
      queueMicrotask(dispatch);
    }
    return promise;
  }

  function dispose() {
    cancel();
    closeWorker();
    source = null;
    columns = undefined;
    local = null;
  }

  return { render, cancel, dispose };
}
