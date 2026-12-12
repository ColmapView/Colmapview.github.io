import {
  getScalarTypeSize, normalizeColor, parsePointCloudPlyHeader, PLY_HEADER_READ_LIMIT_BYTES,
  readScalar, validateListCountType, type PointCloudPlyHeader,
} from '../parsers/plyPointCloud';
import { NativeWriter, readWindow, type ModelStorage } from './normalizationIO';
import { textBlocks } from './textInput';

async function asciiVertices(file: File, first: ArrayBuffer, cloud: PointCloudPlyHeader, out: NativeWriter,
  values: Float64Array, emit: (row: number) => void) {
  const { header, vertexElement } = cloud, properties = vertexElement.properties;
  let skipRows = 0;
  for (const element of header.elements) {
    if (element === vertexElement) break;
    skipRows += element.count;
  }
  for (const property of properties) if (property.kind === 'list') validateListCountType(property.countType);
  if (!vertexElement.count) return;
  let row = 0, field = 0, skipItems = 0;
  const token = /\S+/g;
  for await (const rows of textBlocks(file, out.storage.signal, { first, offset: header.headerByteLength })) {
    for (const { text, last } of rows) {
      if (skipRows) { if (last) skipRows--; continue; }
      token.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = token.exec(text))) {
        if (skipItems) { skipItems--; continue; }
        const property = properties[field];
        if (!property) throw new Error('PLY vertex row has unexpected values.');
        const value = Number(match[0]);
        if (property.kind === 'list') {
          if (!Number.isSafeInteger(value) || value < 0 || value > file.size) throw new Error('Invalid or truncated PLY list.');
          skipItems = value;
        } else values[field] = value;
        field++;
      }
      if (!last) continue;
      if (skipItems) throw new Error('Invalid or truncated PLY list.');
      if (field !== properties.length) throw new Error('PLY vertex row is truncated.');
      if (out.remaining < 51) await out.flush();
      emit(row++);
      if (row === vertexElement.count) return;
      field = 0;
    }
  }
  throw new Error('PLY vertex data is truncated.');
}

async function binaryVertices(file: File, first: ArrayBuffer, cloud: PointCloudPlyHeader, out: NativeWriter,
  values: Float64Array, emit: (row: number) => void) {
  const { header, vertexElement, indices } = cloud;
  const selected = [indices.xIndex, indices.yIndex, indices.zIndex, ...(indices.colorIndices ?? [])];
  const little = header.format === 'binary_little_endian';
  let base = 0, view = new DataView(first), offset = header.headerByteLength;
  for (const element of header.elements) {
    // Coalesce unused scalar fields (e.g. normals) into byte skips. Variable
    // visibility lists need just their count, never an array of their elements.
    const plan: Array<{ index: number; skip: number; type: string; size: number; itemBytes: number }> = [];
    let skip = 0;
    for (let index = 0; index < element.properties.length; index++) {
      const property = element.properties[index];
      const type = property.kind === 'scalar' ? property.type : property.countType;
      const size = getScalarTypeSize(type);
      if (property.kind === 'scalar' && (element !== vertexElement || !selected.includes(index))) { skip += size; continue; }
      if (property.kind === 'list') validateListCountType(type);
      plan.push({ index, skip, type, size, itemBytes: property.kind === 'list' ? getScalarTypeSize(property.itemType) : 0 });
      skip = 0;
    }
    if (!plan.length) {
      offset += skip * element.count;
      if (offset > file.size) throw new Error('PLY element data is truncated.');
      continue;
    }
    for (let row = 0; row < element.count; row++) {
      for (const field of plan) {
        offset += field.skip;
        if (offset + field.size > file.size) throw new Error('PLY vertex row is truncated.');
        if (offset + field.size > base + view.byteLength) {
          base = offset;
          view = new DataView(await readWindow(file, base, out.storage.signal));
        }
        const value = readScalar(view, offset - base, field.type, little);
        offset += field.size;
        if (field.itemBytes) {
          const bytes = value * field.itemBytes;
          if (bytes < 0 || bytes > file.size - offset) throw new Error('Invalid or truncated PLY list.');
          offset += bytes;
        } else values[field.index] = value;
      }
      offset += skip;
      if (offset > file.size) throw new Error('PLY vertex row is truncated.');
      if (element === vertexElement) {
        if (out.remaining < 51) await out.flush();
        emit(row);
      }
    }
    if (element === vertexElement) return;
  }
}

export async function normalizePly(file: File, storage: ModelStorage, warnings: string[], matrix?: readonly number[]) {
  const first = await readWindow(file, 0, storage.signal, PLY_HEADER_READ_LIMIT_BYTES);
  const cloud = parsePointCloudPlyHeader(first);
  const { header, vertexElement, indices } = cloud;
  if (header.elements.some(element => !Number.isSafeInteger(element.count))) throw new Error('Invalid PLY element count.');
  const { colorIndices, normalizedColors } = indices;
  const values = new Float64Array(vertexElement.properties.length), out = new NativeWriter(storage);
  let count = 0;
  function emit(row: number) {
    const x = values[indices.xIndex], y = values[indices.yIndex], z = values[indices.zIndex];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    const tx = matrix ? matrix[0] * x + matrix[1] * y + matrix[2] * z + matrix[3] : x;
    const ty = matrix ? matrix[4] * x + matrix[5] * y + matrix[6] * z + matrix[7] : y;
    const tz = matrix ? matrix[8] * x + matrix[9] * y + matrix[10] * z + matrix[11] : z;
    if (!Number.isFinite(Math.fround(tx)) || !Number.isFinite(Math.fround(ty)) || !Number.isFinite(Math.fround(tz))) {
      throw new Error('Point coordinates exceed finite float32 geometry.');
    }
    const r = colorIndices ? normalizeColor(values[colorIndices[0]], normalizedColors[0]) : 255;
    const g = colorIndices ? normalizeColor(values[colorIndices[1]], normalizedColors[1]) : 255;
    const b = colorIndices ? normalizeColor(values[colorIndices[2]], normalizedColors[2]) : 255;
    // IDs are one-based source ordinals, even across skipped non-finite rows.
    out.point(BigInt(row + 1), tx, ty, tz, r, g, b, 0);
    count++;
  }
  if (header.format === 'ascii') await asciiVertices(file, first, cloud, out, values, emit);
  else await binaryVertices(file, first, cloud, out, values, emit);
  if (count !== vertexElement.count) warnings.push(`Skipped ${(vertexElement.count - count).toLocaleString()} nonfinite XYZ PLY vertices.`);
  return out.finish('points3D.bin', count);
}
