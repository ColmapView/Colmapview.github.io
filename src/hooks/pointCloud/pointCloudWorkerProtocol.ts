import { shouldUsePointCloudFastPath } from '../../paging/pointCloudDataPolicy';
import {
  createPointCloudKernel,
  type PointCloudColumns,
  type PointCloudFrame,
  type PointCloudGeometry,
  type PointCloudKernel,
  type PointCloudRequest,
} from './pointCloudKernel';

type Column = Exclude<keyof PointCloudColumns, 'fromMap'> | 'pointDistances';

interface ColumnChunk {
  type: 'column';
  column: Column;
  fromMap: boolean;
  offset: number;
  size: number;
  bytes: ArrayBuffer;
}

export type PointCloudWorkerRequest = ColumnChunk | {
  type: 'render'; id: number; request: PointCloudRequest; geometry: boolean;
};

export type PointCloudUpload = (id: number, request: PointCloudRequest, geometry: boolean) => PointCloudWorkerRequest;

// For identity geometry the receiver owns exactly the same positions and IDs.
interface WireFrame {
  geometry: PointCloudGeometry | Pick<PointCloudGeometry, 'sphere' | 'order'> | null;
  colors: Float32Array;
}

export type PointCloudWorkerReply =
  | { type: 'received' }
  | { type: 'frame'; id: number; frame: WireFrame }
  | { type: 'error'; message: string };

// Only one chunk can be outstanding, even while the worker module is loading.
const CHUNK_BYTES = 4 * 1024 * 1024;

/** Choose the next required column after each acknowledgement. Only the
 * requested channels cross the boundary; a superseded upload can pause here. */
export function createPointCloudUpload(columns: PointCloudColumns): PointCloudUpload {
  const sent: Partial<Record<Column, number>> = {};
  let distances: Float32Array | null = null;

  function chunk(column: Column, view: ArrayBufferView | null): ColumnChunk | null {
    const offset = sent[column] ?? 0;
    if (!view || offset === view.byteLength) return null;
    const size = Math.min(CHUNK_BYTES, view.byteLength - offset);
    // A source view may cover only a small range of a much larger backing
    // buffer. Transfer a private slice, never the reconstruction or floor data.
    const bytes = new Uint8Array(view.buffer, view.byteOffset + offset, size).slice().buffer;
    sent[column] = offset + size;
    return { type: 'column', column, fromMap: columns.fromMap, offset, size: view.byteLength, bytes };
  }

  return (id, request, geometry) => {
    const { filters, style } = request;
    const floor = !columns.fromMap && style.floorColorMode !== 'off'
      && style.pointDistances?.length === columns.positions.length / 3 ? style.pointDistances : null;
    if (distances !== floor) {
      distances = floor;
      sent.pointDistances = 0;
    }
    const filter = columns.fromMap || !shouldUsePointCloudFastPath(filters);
    const error = !floor && style.colorMode === 'error';
    const track = !floor && style.colorMode === 'trackLength';
    return chunk('positions', columns.positions)
      ?? (geometry ? chunk('point3DIds', columns.point3DIds) : null)
      ?? (filter || error ? chunk('errors', columns.errors) : null)
      ?? (filter || track ? chunk('trackLengths', columns.trackLengths) : null)
      ?? (floor ? chunk('pointDistances', floor) : !error && !track ? chunk('colors', columns.colors) : null)
      ?? {
        type: 'render', id, geometry,
        request: {
          filters, limit: request.limit,
          style: { ...style, floorColorMode: floor ? style.floorColorMode : 'off', pointDistances: null },
        },
      };
  };
}

export function restorePointCloudFrame({ colors, geometry }: WireFrame, source: PointCloudColumns): PointCloudFrame {
  if (geometry && !('positions' in geometry)) {
    return { colors, geometry: { ...geometry, positions: source.positions, point3DIds: source.point3DIds } };
  }
  return { colors, geometry };
}

type SendReply = (reply: PointCloudWorkerReply, transfer: Transferable[]) => void;

/** Worker-side session. Publish a column to the kernel only once it is complete. */
export function createPointCloudWorkerRenderer(send: SendReply) {
  const columns: PointCloudColumns = {
    fromMap: false, positions: new Float32Array(0), colors: null,
    errors: null, trackLengths: null, point3DIds: null,
  };
  const partial: Partial<Record<Column, Uint8Array<ArrayBuffer>>> = {};
  let distances: Float32Array | null = null;
  let kernel: PointCloudKernel | undefined;

  function receiveColumn({ column, offset, size, bytes, fromMap }: ColumnChunk) {
    let buffer = bytes;
    if (bytes.byteLength !== size) {
      if (!offset) partial[column] = new Uint8Array(size);
      const destination = partial[column]!;
      destination.set(new Uint8Array(bytes), offset);
      if (offset + bytes.byteLength !== size) return;
      buffer = destination.buffer;
      delete partial[column];
    }
    columns.fromMap = fromMap;
    switch (column) {
      case 'errors': columns.errors = fromMap ? new Float64Array(buffer) : new Float32Array(buffer); break;
      case 'trackLengths': columns.trackLengths = new Uint32Array(buffer); break;
      case 'point3DIds': columns.point3DIds = new BigUint64Array(buffer); break;
      case 'pointDistances': distances = new Float32Array(buffer); break;
      default: columns[column] = new Float32Array(buffer);
    }
  }

  return (message: PointCloudWorkerRequest) => {
    if (message.type === 'column') {
      receiveColumn(message);
      send({ type: 'received' }, []);
      return;
    }
    const { request, id } = message;
    if (request.style.floorColorMode === 'off') {
      distances = null;
      delete partial.pointDistances;
    } else {
      request.style.pointDistances = distances;
    }
    kernel ??= createPointCloudKernel(columns);
    const { colors, geometry } = kernel.render(request, message.geometry);
    const transfer: Transferable[] = [colors.buffer as ArrayBuffer];
    let output: WireFrame['geometry'] = geometry;
    if (geometry) {
      const { order, sphere, positions, point3DIds } = geometry;
      if (order && order !== 'duplicates') transfer.push(order.buffer as ArrayBuffer);
      if (positions === columns.positions) {
        output = { sphere, order };
      } else {
        transfer.push(positions.buffer as ArrayBuffer);
        if (point3DIds) transfer.push(point3DIds.buffer as ArrayBuffer);
      }
    }
    send({ type: 'frame', id, frame: { colors, geometry: output } }, transfer);
  };
}
