import type { Point3D } from '../types/colmap';

export type PlyCloudKind = 'gaussian-splat' | 'point-cloud' | 'unknown';
export type PlyFormat = 'ascii' | 'binary_little_endian' | 'binary_big_endian';

interface ScalarPlyProperty {
  kind: 'scalar';
  name: string;
  type: string;
}

interface ListPlyProperty {
  kind: 'list';
  name: string;
  countType: string;
  itemType: string;
}

type PlyProperty = ScalarPlyProperty | ListPlyProperty;

interface PlyElement {
  name: string;
  count: number;
  properties: PlyProperty[];
}

interface PlyHeader {
  format: PlyFormat;
  headerByteLength: number;
  elements: PlyElement[];
}

interface PointPropertyIndices {
  xIndex: number;
  yIndex: number;
  zIndex: number;
  colorIndices: [number, number, number] | null;
  normalizedColors: boolean[];
}

export const PLY_HEADER_READ_LIMIT_BYTES = 1024 * 1024;
const PLY_PROBE_BYTES = 64 * 1024;
const PLY_HEADER_END = /^[ \t]*end_header[ \t]*(?:\r\n?|\n|$)/m;
const plyProbes = new WeakMap<Blob, Promise<string>>();
export const GAUSSIAN_PLY_PROPERTIES = [
  'x', 'y', 'z',
  'f_dc_0', 'f_dc_1', 'f_dc_2',
  'opacity',
  'scale_0', 'scale_1', 'scale_2',
  'rot_0', 'rot_1', 'rot_2', 'rot_3',
];
const POINT_POSITION_PROPERTIES = ['x', 'y', 'z'];
const COLOR_PROPERTY_SETS = [
  ['red', 'green', 'blue'],
  ['r', 'g', 'b'],
  ['diffuse_red', 'diffuse_green', 'diffuse_blue'],
];

export async function classifyPlyFile(file: File): Promise<PlyCloudKind> {
  if (!file.name.toLowerCase().endsWith('.ply')) {
    return 'unknown';
  }

  try {
    const header = parsePlyHeader(await readPlyHeaderText(file));
    return classifyPlyHeader(header);
  } catch {
    return 'unknown';
  }
}

export function classifyPlyHeaderText(text: string): PlyCloudKind {
  return classifyPlyHeader(parsePlyHeader(text));
}

/**
 * Vertex count from a PLY header (the `element vertex N` line). Used to gate
 * splat loading on the GPU-relevant number rather than file bytes. Null when
 * the text is not a parseable PLY header or has no vertex element.
 */
export function getPlyHeaderVertexCount(text: string): number | null {
  try {
    const vertex = getVertexElement(parsePlyHeader(text));
    return Number.isFinite(vertex.count) && vertex.count >= 0 ? vertex.count : null;
  } catch {
    return null;
  }
}

export async function parsePointCloudPlyFile(file: File): Promise<Map<bigint, Point3D>> {
  return parsePointCloudPlyBuffer(await readBlobAsArrayBuffer(file));
}

export interface PointCloudPlyHeader {
  header: PlyHeader;
  vertexElement: PlyElement;
  indices: PointPropertyIndices;
}

/** Shared schema and property selection for buffered and file-backed point clouds. */
export function parsePointCloudPlyHeader(buffer: ArrayBuffer): PointCloudPlyHeader {
  const headerText = decodePlyHeaderText(buffer);
  const header = parsePlyHeader(headerText);
  if (classifyPlyHeader(header) !== 'point-cloud') {
    throw new Error('PLY file does not contain a generic XYZ point cloud');
  }

  const vertexElement = getVertexElement(header);
  const propertyLookup = getPropertyLookup(vertexElement);
  const xIndex = requirePropertyIndex(propertyLookup, 'x');
  const yIndex = requirePropertyIndex(propertyLookup, 'y');
  const zIndex = requirePropertyIndex(propertyLookup, 'z');
  const colorIndices = getColorPropertyIndices(propertyLookup);
  for (const index of [xIndex, yIndex, zIndex, ...(colorIndices ?? [])]) {
    if (vertexElement.properties[index].kind !== 'scalar') throw new Error('PLY coordinates and colors must be scalar properties');
  }
  const normalizedColors = (colorIndices ?? []).map(index => {
    const property = vertexElement.properties[index];
    return property.kind === 'scalar' && ['float', 'float32', 'double', 'float64'].includes(property.type);
  });
  const indices = { xIndex, yIndex, zIndex, colorIndices, normalizedColors };
  return { header, vertexElement, indices };
}

export function parsePointCloudPlyBuffer(buffer: ArrayBuffer): Map<bigint, Point3D> {
  const { header, indices } = parsePointCloudPlyHeader(buffer);
  return header.format === 'ascii'
    ? parseAsciiPointCloudPly(new TextDecoder('utf-8').decode(new Uint8Array(buffer, header.headerByteLength)), header, indices)
    : parseBinaryPointCloudPly(buffer, header, indices);
}

// Local discovery and Gaussian admission inspect the same immutable header.
// Keep byte offsets exact even with UTF-8 comments and a binary payload.
export function readPlyHeaderPrefix(file: Blob): Promise<string> {
  const known = plyProbes.get(file);
  if (known) return known;
  const length = Math.min(file.size, PLY_PROBE_BYTES);
  const probe = readBlobAsArrayBuffer(file.slice(0, length)).then(buffer => {
    if (buffer.byteLength !== length) throw new Error('Truncated PLY header');
    const text = new TextDecoder('latin1').decode(buffer);
    const end = PLY_HEADER_END.exec(text);
    return end ? text.slice(0, end.index + end[0].length) : text;
  }).catch(error => {
    plyProbes.delete(file);
    throw error;
  });
  plyProbes.set(file, probe);
  return probe;
}

async function readPlyHeaderText(file: File): Promise<string> {
  const prefix = await readPlyHeaderPrefix(file);
  if (PLY_HEADER_END.test(prefix)) return prefix;
  // Generic point clouds can have larger headers than the Gaussian decoders.
  if (prefix.length === file.size) throw new Error('PLY header is missing end_header');
  const headerBlob = file.slice(0, Math.min(file.size, PLY_HEADER_READ_LIMIT_BYTES));
  return decodePlyHeaderText(await readBlobAsArrayBuffer(headerBlob));
}

export function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }

  if (typeof FileReader !== 'function') {
    return Promise.reject(new Error('FileReader is unavailable'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read PLY file'));
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
        return;
      }
      reject(new Error('Failed to read PLY file as an ArrayBuffer'));
    };
    reader.readAsArrayBuffer(blob);
  });
}

function decodePlyHeaderText(buffer: ArrayBuffer): string {
  const end = Math.min(buffer.byteLength, PLY_HEADER_READ_LIMIT_BYTES);
  const text = new TextDecoder('latin1').decode(new Uint8Array(buffer, 0, end));
  const match = PLY_HEADER_END.exec(text);
  if (match) {
    return text.slice(0, match.index + match[0].length);
  }
  throw new Error('PLY header is missing end_header');
}

function parsePlyHeader(text: string): PlyHeader {
  const lines = text.split(/\r\n|\n|\r/);
  if (lines[0]?.trim() !== 'ply') {
    throw new Error('PLY header must start with ply');
  }

  let format: PlyFormat | null = null;
  const elements: PlyElement[] = [];
  let currentElement: PlyElement | null = null;

  for (const rawLine of lines.slice(1)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('comment ') || line.startsWith('obj_info ')) {
      continue;
    }
    if (line === 'end_header') {
      break;
    }

    const parts = line.split(/\s+/);
    if (parts[0] === 'format') {
      if (!isPlyFormat(parts[1])) {
        throw new Error(`Unsupported PLY format: ${parts[1] ?? ''}`);
      }
      format = parts[1];
      continue;
    }

    if (parts[0] === 'element') {
      const count = Number(parts[2]);
      if (!parts[1] || !Number.isInteger(count) || count < 0) {
        throw new Error(`Invalid PLY element declaration: ${line}`);
      }
      currentElement = { name: parts[1], count, properties: [] };
      elements.push(currentElement);
      continue;
    }

    if (parts[0] === 'property' && currentElement) {
      if (parts[1] === 'list') {
        if (!parts[2] || !parts[3] || !parts[4]) {
          throw new Error(`Invalid PLY list property declaration: ${line}`);
        }
        currentElement.properties.push({
          kind: 'list',
          countType: parts[2].toLowerCase(),
          itemType: parts[3].toLowerCase(),
          name: parts[4].toLowerCase(),
        });
      } else {
        if (!parts[1] || !parts[2]) {
          throw new Error(`Invalid PLY property declaration: ${line}`);
        }
        currentElement.properties.push({
          kind: 'scalar',
          type: parts[1].toLowerCase(),
          name: parts[2].toLowerCase(),
        });
      }
    }
  }

  if (!format) {
    throw new Error('PLY header is missing format');
  }

  // Header text from binary buffers is decoded as latin1 (1 code unit per byte),
  // so text.length matches the exact byte offset even when comments contain raw bytes.
  const headerByteLength = text.length;
  return { format, headerByteLength, elements };
}

function classifyPlyHeader(header: PlyHeader): PlyCloudKind {
  const vertexElement = getVertexElement(header);
  const propertyNames = new Set(vertexElement.properties.map((property) => property.name));
  if (GAUSSIAN_PLY_PROPERTIES.every((property) => propertyNames.has(property))) {
    return 'gaussian-splat';
  }

  return POINT_POSITION_PROPERTIES.every((property) => propertyNames.has(property))
    ? 'point-cloud'
    : 'unknown';
}

function finalizeCloudColors(
  points: Map<bigint, Point3D>,
  indices: PointPropertyIndices,
  rawFloatColors: number[] | null,
  rawPointIds: bigint[] | null,
  sawFloatOutOfUnit: boolean,
): void {
  if (!indices.colorIndices || !rawFloatColors || !rawPointIds) return;
  const scaleFloat = !sawFloatOutOfUnit;
  for (let i = 0; i < rawPointIds.length; i++) {
    const pt = points.get(rawPointIds[i]);
    if (!pt) continue;
    const base = i * 3;
    pt.rgb = [
      normalizeColor(rawFloatColors[base], indices.normalizedColors[0] && scaleFloat),
      normalizeColor(rawFloatColors[base + 1], indices.normalizedColors[1] && scaleFloat),
      normalizeColor(rawFloatColors[base + 2], indices.normalizedColors[2] && scaleFloat),
    ];
  }
}

function recordPointRaw(
  points: Map<bigint, Point3D>,
  index: number,
  x: number,
  y: number,
  z: number,
  r: number,
  g: number,
  b: number,
  indices: PointPropertyIndices,
  rawFloatColors: number[] | null,
  rawPointIds: bigint[] | null,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return false;
  }
  const point3DId = BigInt(index + 1);
  let outOfUnit = false;
  let rgb: [number, number, number];
  if (!indices.colorIndices) {
    rgb = [255, 255, 255];
  } else if (rawFloatColors && rawPointIds) {
    if (
      (indices.normalizedColors[0] && Number.isFinite(r) && (r < 0 || r > 1)) ||
      (indices.normalizedColors[1] && Number.isFinite(g) && (g < 0 || g > 1)) ||
      (indices.normalizedColors[2] && Number.isFinite(b) && (b < 0 || b > 1))
    ) {
      outOfUnit = true;
    }
    rawFloatColors.push(r, g, b);
    rawPointIds.push(point3DId);
    rgb = [255, 255, 255];
  } else {
    rgb = [
      normalizeColor(r, false),
      normalizeColor(g, false),
      normalizeColor(b, false),
    ];
  }
  points.set(point3DId, {
    point3DId,
    xyz: [x, y, z],
    rgb,
    error: 0,
    track: [],
  });
  return outOfUnit;
}

function skipAsciiListElementLines(lines: string[], startLine: number, element: PlyElement): number {
  let cursor = startLine;
  for (let i = 0; i < element.count; i++) {
    while (cursor < lines.length && lines[cursor].trim() === '') cursor++;
    if (cursor >= lines.length) throw new Error(`PLY element ${element.name} row is truncated`);
    cursor++;
  }
  return cursor;
}

function parseAsciiPointCloudPly(
  dataText: string,
  header: PlyHeader,
  indices: PointPropertyIndices
): Map<bigint, Point3D> {
  const vertexElement = getVertexElement(header);
  const lines = dataText.split(/\r\n|\n|\r/);
  let cursor = 0;
  for (const element of header.elements) {
    if (element.name === vertexElement.name) break;
    cursor = skipAsciiListElementLines(lines, cursor, element);
  }
  const points = new Map<bigint, Point3D>();
  const variable = vertexElement.properties.some(property => property.kind === 'list');
  const needFloatScale = Boolean(indices.colorIndices && indices.normalizedColors.some(Boolean));
  const rawFloatColors: number[] | null = needFloatScale ? [] : null;
  const rawPointIds: bigint[] | null = needFloatScale ? [] : null;
  let sawFloatOutOfUnit = false;
  const colorIdx = indices.colorIndices;
  const props = vertexElement.properties;
  const scalarValues = new Array<number>(props.length);

  for (let index = 0; index < vertexElement.count; index += 1) {
    while (cursor < lines.length && lines[cursor].trim() === '') cursor++;
    const line = lines[cursor++];
    if (line === undefined) {
      throw new Error('PLY vertex row is truncated');
    }
    const tokens = line.trim().split(/\s+/);
    if (variable) {
      let offset = 0;
      for (let p = 0; p < props.length; p++) {
        const property = props[p];
        if (property.kind === 'scalar') {
          if (offset >= tokens.length) throw new Error('PLY vertex row is truncated');
          scalarValues[p] = Number(tokens[offset++]);
        } else {
          validateListCountType(property.countType);
          if (offset >= tokens.length) throw new Error('PLY vertex row is truncated');
          const count = Number(tokens[offset++]);
          if (!Number.isSafeInteger(count) || count < 0 || count > tokens.length - offset) {
            throw new Error('Invalid or truncated PLY list');
          }
          offset += count;
          scalarValues[p] = NaN;
        }
      }
      if (offset !== tokens.length) throw new Error('PLY vertex row has unexpected values');
      const r = colorIdx ? scalarValues[colorIdx[0]] : 255;
      const g = colorIdx ? scalarValues[colorIdx[1]] : 255;
      const b = colorIdx ? scalarValues[colorIdx[2]] : 255;
      if (recordPointRaw(
        points, index,
        scalarValues[indices.xIndex], scalarValues[indices.yIndex], scalarValues[indices.zIndex],
        r, g, b, indices, rawFloatColors, rawPointIds,
      )) sawFloatOutOfUnit = true;
    } else {
      if (tokens.length < props.length) {
        throw new Error('PLY vertex row is truncated');
      }
      const x = Number(tokens[indices.xIndex]);
      const y = Number(tokens[indices.yIndex]);
      const z = Number(tokens[indices.zIndex]);
      const r = colorIdx ? Number(tokens[colorIdx[0]]) : 255;
      const g = colorIdx ? Number(tokens[colorIdx[1]]) : 255;
      const b = colorIdx ? Number(tokens[colorIdx[2]]) : 255;
      if (recordPointRaw(points, index, x, y, z, r, g, b, indices, rawFloatColors, rawPointIds)) {
        sawFloatOutOfUnit = true;
      }
    }
  }

  finalizeCloudColors(points, indices, rawFloatColors, rawPointIds, sawFloatOutOfUnit);
  return points;
}

function skipBinaryElementBytes(
  view: DataView,
  startOffset: number,
  element: PlyElement,
  littleEndian: boolean,
): number {
  let offset = startOffset;
  if (!element.properties.some(p => p.kind === 'list')) {
    let rowBytes = 0;
    for (const property of element.properties) {
      if (property.kind === 'scalar') rowBytes += getScalarTypeSize(property.type);
    }
    const total = rowBytes * element.count;
    if (!Number.isSafeInteger(total) || total > view.byteLength - offset) {
      throw new Error(`PLY element ${element.name} is truncated`);
    }
    return offset + total;
  }

  for (let i = 0; i < element.count; i++) {
    for (const property of element.properties) {
      if (property.kind === 'scalar') {
        const size = getScalarTypeSize(property.type);
        if (size > view.byteLength - offset) throw new Error(`PLY element ${element.name} is truncated`);
        offset += size;
      } else {
        validateListCountType(property.countType);
        const countSize = getScalarTypeSize(property.countType);
        if (countSize > view.byteLength - offset) throw new Error(`PLY element ${element.name} is truncated`);
        const count = readScalar(view, offset, property.countType, littleEndian);
        offset += countSize;
        const itemBytes = count * getScalarTypeSize(property.itemType);
        if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(itemBytes) || itemBytes > view.byteLength - offset) {
          throw new Error(`Invalid or truncated PLY list in element ${element.name}`);
        }
        offset += itemBytes;
      }
    }
  }
  return offset;
}

function parseBinaryPointCloudPly(
  buffer: ArrayBuffer,
  header: PlyHeader,
  indices: PointPropertyIndices
): Map<bigint, Point3D> {
  const vertexElement = getVertexElement(header);
  const littleEndian = header.format === 'binary_little_endian';
  const fullView = new DataView(buffer);
  if (header.headerByteLength > buffer.byteLength) {
    throw new Error('PLY vertex data is truncated');
  }
  let vertexOffset = header.headerByteLength;
  let foundVertex = false;
  for (const element of header.elements) {
    if (element.name === vertexElement.name) {
      foundVertex = true;
      break;
    }
    vertexOffset = skipBinaryElementBytes(fullView, vertexOffset, element, littleEndian);
  }
  if (!foundVertex) {
    throw new Error(`PLY element not found: ${vertexElement.name}`);
  }

  const view = new DataView(buffer, vertexOffset);
  const points = new Map<bigint, Point3D>();
  const needFloatScale = Boolean(indices.colorIndices && indices.normalizedColors.some(Boolean));
  const rawFloatColors: number[] | null = needFloatScale ? [] : null;
  const rawPointIds: bigint[] | null = needFloatScale ? [] : null;
  let sawFloatOutOfUnit = false;
  const colorIdx = indices.colorIndices;
  let offset = 0;

  if (vertexElement.properties.some(property => property.kind === 'list')) {
    const props = vertexElement.properties;
    const values = new Array<number>(props.length);
    for (let index = 0; index < vertexElement.count; index++) {
      for (let p = 0; p < props.length; p++) {
        const property = props[p];
        const type = property.kind === 'scalar' ? property.type : property.countType;
        if (property.kind === 'list') validateListCountType(type);
        const size = getScalarTypeSize(type);
        if (size > view.byteLength - offset) throw new Error('PLY vertex row is truncated');
        const value = readScalar(view, offset, type, littleEndian);
        offset += size;
        if (property.kind === 'scalar') {
          values[p] = value;
        } else {
          const bytes = value * getScalarTypeSize(property.itemType);
          if (!Number.isSafeInteger(value) || value < 0 || !Number.isSafeInteger(bytes) || bytes > view.byteLength - offset) {
            throw new Error('Invalid or truncated PLY list');
          }
          offset += bytes;
          values[p] = NaN;
        }
      }
      const r = colorIdx ? values[colorIdx[0]] : 255;
      const g = colorIdx ? values[colorIdx[1]] : 255;
      const b = colorIdx ? values[colorIdx[2]] : 255;
      if (recordPointRaw(
        points, index,
        values[indices.xIndex], values[indices.yIndex], values[indices.zIndex],
        r, g, b, indices, rawFloatColors, rawPointIds,
      )) sawFloatOutOfUnit = true;
    }
    finalizeCloudColors(points, indices, rawFloatColors, rawPointIds, sawFloatOutOfUnit);
    return points;
  }

  const rowLayout = getFixedScalarRowLayout(vertexElement);
  const requiredBytes = vertexElement.count * rowLayout.byteLength;
  if (!Number.isSafeInteger(requiredBytes) || requiredBytes > view.byteLength) {
    throw new Error('PLY vertex data is truncated');
  }

  const xProp = rowLayout.properties[indices.xIndex];
  const yProp = rowLayout.properties[indices.yIndex];
  const zProp = rowLayout.properties[indices.zIndex];
  const rProp = colorIdx ? rowLayout.properties[colorIdx[0]] : null;
  const gProp = colorIdx ? rowLayout.properties[colorIdx[1]] : null;
  const bProp = colorIdx ? rowLayout.properties[colorIdx[2]] : null;

  for (let index = 0; index < vertexElement.count; index += 1) {
    const x = readScalar(view, offset + xProp.offset, xProp.type, littleEndian);
    const y = readScalar(view, offset + yProp.offset, yProp.type, littleEndian);
    const z = readScalar(view, offset + zProp.offset, zProp.type, littleEndian);
    const r = rProp ? readScalar(view, offset + rProp.offset, rProp.type, littleEndian) : 255;
    const g = gProp ? readScalar(view, offset + gProp.offset, gProp.type, littleEndian) : 255;
    const b = bProp ? readScalar(view, offset + bProp.offset, bProp.type, littleEndian) : 255;
    offset += rowLayout.byteLength;
    if (recordPointRaw(points, index, x, y, z, r, g, b, indices, rawFloatColors, rawPointIds)) {
      sawFloatOutOfUnit = true;
    }
  }

  finalizeCloudColors(points, indices, rawFloatColors, rawPointIds, sawFloatOutOfUnit);
  return points;
}

function getVertexElement(header: PlyHeader): PlyElement {
  const vertexElement = header.elements.find((element) => element.name.toLowerCase() === 'vertex');
  if (!vertexElement) {
    throw new Error('PLY header is missing vertex element');
  }
  return vertexElement;
}

function getPropertyLookup(element: PlyElement): Map<string, number> {
  const lookup = new Map<string, number>();
  element.properties.forEach((property, index) => {
    lookup.set(property.name, index);
  });
  return lookup;
}

function requirePropertyIndex(lookup: Map<string, number>, name: string): number {
  const index = lookup.get(name);
  if (index === undefined) {
    throw new Error(`PLY vertex property ${name} is required`);
  }
  return index;
}

function getColorPropertyIndices(lookup: Map<string, number>): [number, number, number] | null {
  for (const names of COLOR_PROPERTY_SETS) {
    const indices = names.map((name) => lookup.get(name));
    if (indices.every((index) => index !== undefined)) {
      return indices as [number, number, number];
    }
  }

  return null;
}

function getFixedScalarRowLayout(element: PlyElement): {
  byteLength: number;
  properties: Array<{ type: string; offset: number }>;
} {
  let byteLength = 0;
  const properties: Array<{ type: string; offset: number }> = [];
  for (const property of element.properties) {
    if (property.kind !== 'scalar') {
      throw new Error(`PLY list property ${property.name} is not supported for point cloud parsing`);
    }
    const size = getScalarTypeSize(property.type);
    properties.push({ type: property.type, offset: byteLength });
    byteLength += size;
  }

  return { byteLength, properties };
}

export function validateListCountType(type: string): void {
  if (!['char', 'int8', 'uchar', 'uint8', 'short', 'int16', 'ushort', 'uint16', 'int', 'int32', 'uint', 'uint32'].includes(type)) {
    throw new Error('PLY list counts must use an integer type');
  }
}

export function normalizeColor(value: number, normalized: boolean): number {
  if (!Number.isFinite(value)) {
    return 255;
  }

  const scaled = normalized && value >= 0 && value <= 1 ? value * 255 : value;
  return Math.max(0, Math.min(255, Math.round(scaled)));
}

export function getScalarTypeSize(type: string): number {
  switch (type) {
    case 'char':
    case 'int8':
    case 'uchar':
    case 'uint8':
      return 1;
    case 'short':
    case 'int16':
    case 'ushort':
    case 'uint16':
      return 2;
    case 'int':
    case 'int32':
    case 'uint':
    case 'uint32':
    case 'float':
    case 'float32':
      return 4;
    case 'double':
    case 'float64':
      return 8;
    default:
      throw new Error(`Unsupported PLY scalar type: ${type}`);
  }
}

export function readScalar(view: DataView, offset: number, type: string, littleEndian: boolean): number {
  switch (type) {
    case 'char':
    case 'int8':
      return view.getInt8(offset);
    case 'uchar':
    case 'uint8':
      return view.getUint8(offset);
    case 'short':
    case 'int16':
      return view.getInt16(offset, littleEndian);
    case 'ushort':
    case 'uint16':
      return view.getUint16(offset, littleEndian);
    case 'int':
    case 'int32':
      return view.getInt32(offset, littleEndian);
    case 'uint':
    case 'uint32':
      return view.getUint32(offset, littleEndian);
    case 'float':
    case 'float32':
      return view.getFloat32(offset, littleEndian);
    case 'double':
    case 'float64':
      return view.getFloat64(offset, littleEndian);
    default:
      throw new Error(`Unsupported PLY scalar type: ${type}`);
  }
}

function isPlyFormat(value: string | undefined): value is PlyFormat {
  return value === 'ascii' ||
    value === 'binary_little_endian' ||
    value === 'binary_big_endian';
}
