import type { PLYProperty } from 'gs-toolbox';
import { GAUSSIAN_PLY_PROPERTIES, getScalarTypeSize, readBlobAsArrayBuffer, readPlyHeaderPrefix } from '../../parsers/plyPointCloud';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { gaussianPlyStride } from '../core/gaussianPlyBatch';
import { RENDERER_PLY_HEADER_BYTES } from './pagedSplatLimits';

export const MAX_READ = 2 * 1024 * 1024;
export const CHUNK_ROWS = 256;
const SH_FIELDS = [0, 9, 24, 45];
const FLOATS = ['float', 'float32', 'double', 'float64'];

export interface Element {
  count: number;
  offset: number;
  stride: number;
  fields: Map<string, PLYProperty>;
}

export interface PackedLayout {
  chunk: Element;
  sh?: Element;
  rest: PLYProperty[];
}

interface GaussianPlyHeader {
  format: string;
  vertex: Element;
  packed?: PackedLayout;
  degree: number;
}

export async function range(file: Blob, offset: number, length: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const buffer = await awaitWithAbort(readBlobAsArrayBuffer(file.slice(offset, offset + length)), signal);
  if (buffer.byteLength !== length) throw new Error(`Truncated Gaussian PLY at byte ${offset}`);
  return buffer;
}

export function field(element: Element, name: string, types = FLOATS) {
  const property = element.fields.get(name);
  if (!property || !types.includes(property.type)) throw new Error(`Missing or invalid Gaussian PLY field: ${name}`);
  return property;
}

function shFields(element: Element, types: string[]) {
  let count = 0;
  for (const name of element.fields.keys()) if (name.startsWith('f_rest_')) count++;
  if (!SH_FIELDS.includes(count)) throw new Error('Unsupported or incomplete Gaussian PLY spherical harmonics');
  return Array.from({ length: count }, (_, i) => field(element, `f_rest_${i}`, types));
}

function readPrefix(file: Blob, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (!Number.isSafeInteger(file.size)) throw new Error('Unsafe Gaussian PLY file size');
  return awaitWithAbort(readPlyHeaderPrefix(file), signal);
}

// Eager decoders allocate from the declarations before reading any records.
// Even a tiny truncated file can therefore request gigabytes of arrays.
export async function preflightGaussianPly(file: Blob, signal?: AbortSignal) {
  const text = await readPrefix(file, signal);
  // Without an element declaration in the entire input there is no allocation
  // to guard. Leave format detection and its errors to the original renderer.
  if (text.length === file.size && !text.includes('element')) return null;
  const { vertex, degree, packed, format } = parseHeader(text, file.size, true);
  // gs-toolbox scans a fixed prefix and measures the body offset in decoded
  // characters. The pager can normalize longer headers and multibyte comments.
  const standard = !packed && format === 'binary_little_endian'
    && vertex.offset <= RENDERER_PLY_HEADER_BYTES && !/[\u0080-\uffff]/.test(text)
    && GAUSSIAN_PLY_PROPERTIES.every(name => FLOATS.includes(vertex.fields.get(name)?.type ?? ''));
  return { count: vertex.count, shDegree: degree, decodedBytes: vertex.count * gaussianPlyStride(degree), standard };
}

export async function readGaussianPlyHeader(file: Blob, signal?: AbortSignal): Promise<GaussianPlyHeader> {
  return parseHeader(await readPrefix(file, signal), file.size, false);
}

// Paging needs exact byte offsets for every element, including a separate SH block.
function parseHeader(text: string, fileSize: number, preflight: boolean): GaussianPlyHeader {
  const end = /^[ \t]*end_header[ \t]*\r?\n/m.exec(text);
  if (!end) throw new Error('Missing or oversized Gaussian PLY header');
  const lines = text.slice(0, end.index).split('\n');
  if (lines.shift()?.trim() !== 'ply') throw new Error('Invalid Gaussian PLY signature');
  const elements = new Map<string, Element>();
  let current: Element | undefined;
  let format = '';
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    const [directive, type, name] = parts;
    if (!directive || directive === 'comment' || directive === 'obj_info') continue;
    if (directive === 'format' && !format) {
      const eagerFormat = preflight && (type === 'ascii' || type === 'binary_big_endian');
      if (parts.length !== 3 || (type !== 'binary_little_endian' && !eagerFormat) || name !== '1.0') {
        throw new Error('Large Gaussian PLY requires binary_little_endian 1.0');
      }
      format = type;
    } else if (directive === 'element' && format) {
      const count = Number(name);
      if (parts.length !== 3 || !/^\d+$/.test(name) || !Number.isSafeInteger(count) || elements.has(type)) {
        throw new Error(`Invalid Gaussian PLY element: ${line}`);
      }
      // SHARP and other exporters append fixed-width camera and scene metadata.
      // Validate its extent below, but never include it in the Gaussian rows.
      if (count && !elements.has('vertex') && type !== 'vertex' && type !== 'chunk') {
        throw new Error(`Unsupported Gaussian PLY element before vertices: ${type}`);
      }
      current = { count, offset: 0, stride: 0, fields: new Map() };
      elements.set(type, current);
    } else if (directive === 'property' && current) {
      if (!current.count) continue; // A zero-face list has no payload.
      if (parts.length !== 3 || !/^[!-~]+$/.test(name) || current.fields.has(name)) {
        throw new Error(`Invalid or unsupported Gaussian PLY property: ${line}`);
      }
      const size = getScalarTypeSize(type);
      current.fields.set(name, { type, name, size, offset: current.stride });
      current.stride += size;
    } else {
      throw new Error(`Invalid Gaussian PLY header: ${line}`);
    }
  }
  let offset = end.index + end[0].length;
  for (const element of elements.values()) {
    if (element.count && (!element.stride || element.stride > MAX_READ / CHUNK_ROWS)) {
      throw new Error('Invalid or oversized Gaussian PLY record');
    }
    element.offset = offset;
    // For a small ASCII input only a lower bound is known: one character per
    // scalar and at least one separator between consecutive values.
    offset += element.count * (format === 'ascii' ? element.fields.size * 2 : element.stride);
    if (offset > fileSize + (format === 'ascii' ? 1 : 0)) throw new Error('Truncated Gaussian PLY element data');
  }
  if (format !== 'ascii' && offset !== fileSize) throw new Error('Unexpected trailing Gaussian PLY data');
  const vertex = elements.get('vertex'), chunk = elements.get('chunk'), sh = elements.get('sh');
  if (!vertex?.count) throw new Error('Missing or empty Gaussian PLY vertex element');
  if (!chunk?.count) {
    if (sh?.count) throw new Error('Unsupported separate SH block on a standard Gaussian PLY');
    const rest = shFields(vertex, FLOATS);
    return { format, vertex, degree: SH_FIELDS.indexOf(rest.length) };
  }

  if (chunk.count !== Math.ceil(vertex.count / CHUNK_ROWS)) throw new Error('Invalid packed Gaussian PLY chunk count');
  const inline = shFields(vertex, ['uchar', 'uint8']);
  const rest = sh?.count ? shFields(sh, ['uchar', 'uint8']) : inline;
  if (sh?.count && (sh.count !== vertex.count || !rest.length || inline.length)) {
    throw new Error('Invalid packed Gaussian PLY SH block');
  }
  return { format, vertex, degree: SH_FIELDS.indexOf(rest.length), packed: { chunk, sh: sh?.count ? sh : undefined, rest } };
}
