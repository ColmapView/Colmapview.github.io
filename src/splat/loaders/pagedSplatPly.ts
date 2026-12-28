import {
  decodeCompressedSH, readCompressedPLYBody, readPLYChunks,
  type PLYHeader, type PLYProperty,
} from 'gs-toolbox';
import type { SpatialBatch } from '../../paging/spatial';
import { gaussianPlyBatch, gaussianPlyLayout } from '../core/gaussianPlyBatch';
import type { GaussianPageSource } from './pagedSplat';
import { RENDERER_PLY_HEADER_BYTES } from './pagedSplatLimits';
import {
  CHUNK_ROWS, MAX_READ, field, range, readGaussianPlyHeader, type Element, type PackedLayout,
} from './readGaussianPlyHeader';

interface Layout extends Pick<GaussianPageSource, 'stride' | 'positionOffset' | 'header'> {
  read(file: Blob, signal: AbortSignal): AsyncIterable<SpatialBatch>;
}

function scalar(view: DataView, base: number, property: PLYProperty) {
  const at = base + property.offset;
  return property.size === 4 ? view.getFloat32(at, true) : view.getFloat64(at, true);
}

function standardLayout(vertex: Element): Layout {
  const { count, stride, fields } = vertex;
  const [x, y, z, sx, sy, sz] = ['x', 'y', 'z', 'scale_0', 'scale_1', 'scale_2'].map(name => field(vertex, name));
  for (const name of ['f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'rot_0', 'rot_1', 'rot_2', 'rot_3']) field(vertex, name);
  const packedXYZ = x.size === 4 && y.size === 4 && z.size === 4 && y.offset === x.offset + 4 && z.offset === x.offset + 8;
  const properties = Array.from(fields.values(), p => `property ${p.type} ${p.name}`).join('\n');
  const header = (rows: number) => new TextEncoder().encode(
    `ply\nformat binary_little_endian 1.0\nelement vertex ${rows}\n${properties}\nend_header\n`);
  if (header(count).length > RENDERER_PLY_HEADER_BYTES) throw new Error('Gaussian PLY properties exceed the renderer header limit');
  return {
    stride, header, positionOffset: packedXYZ ? x.offset : undefined,
    async *read(file, signal) {
      const capacity = Math.min(count, Math.floor(MAX_READ / stride));
      const positions = new Float32Array(capacity * 3), radii = new Float32Array(capacity);
      for (let first = 0; first < count; first += capacity) {
        const rows = Math.min(capacity, count - first);
        const bytes = await range(file, vertex.offset + first * stride, rows * stride, signal);
        const view = new DataView(bytes);
        for (let i = 0, at = 0; i < rows; i++, at += stride) {
          positions[3 * i] = scalar(view, at, x);
          positions[3 * i + 1] = scalar(view, at, y);
          positions[3 * i + 2] = scalar(view, at, z);
          // A four-sigma sphere encloses the rotated anisotropic footprint.
          radii[i] = 4 * Math.exp(Math.max(scalar(view, at, sx), scalar(view, at, sy), scalar(view, at, sz)));
          if (!Number.isFinite(positions[3 * i]) || !Number.isFinite(positions[3 * i + 1]) ||
            !Number.isFinite(positions[3 * i + 2]) || !Number.isFinite(radii[i])) {
            throw new Error(`Nonfinite Gaussian PLY center or radius at vertex ${first + i}`);
          }
        }
        yield { positions: positions.subarray(0, 3 * rows), radii: radii.subarray(0, rows), records: new Uint8Array(bytes) };
      }
    },
  };
}

function packedLayout(vertex: Element, { chunk, sh, rest }: PackedLayout, degree: number): Layout {
  const bounds = ['min_x', 'min_y', 'min_z', 'max_x', 'max_y', 'max_z',
    'min_scale_x', 'min_scale_y', 'min_scale_z', 'max_scale_x', 'max_scale_y', 'max_scale_z'];
  const floats = ['float', 'float32'];
  const chunkProperties = bounds.map(name => field(chunk, name, floats));
  // PlayCanvas writes min_r, etc. gs-toolbox looks up min_color_r, etc.
  // Preserve the actual offsets; older 12-float chunks have no RGB bounds.
  const colors = ['min_r', 'min_g', 'min_b', 'max_r', 'max_g', 'max_b'];
  const aliases = colors.map(name => name.replace('_', '_color_'));
  const short = colors.some(name => chunk.fields.has(name));
  const long = aliases.some(name => chunk.fields.has(name));
  if (short && long) throw new Error('Ambiguous packed Gaussian PLY color bounds');
  if (short || long) {
    for (let i = 0; i < colors.length; i++) {
      const property = field(chunk, short ? colors[i] : aliases[i], floats);
      chunkProperties.push(short ? { ...property, name: aliases[i] } : property);
    }
  }
  const properties = ['packed_position', 'packed_rotation', 'packed_scale', 'packed_color']
    .map(name => field(vertex, name, ['uint', 'uint32']));
  const template: PLYHeader = {
    format: 'binary_little_endian', headerLength: 0,
    chunkCount: 0, chunkProperties, rowChunkLength: chunk.stride,
    vertexCount: 0, properties: sh ? properties : properties.concat(rest), rowVertexLength: vertex.stride,
  };
  return {
    ...gaussianPlyLayout(degree),
    async *read(file, signal) {
      // Each batch starts on a real 256-row chunk boundary. The decoder never
      // sees a partial chunk table, or the SH bytes as additional vertices.
      const capacity = Math.min(8192, CHUNK_ROWS * Math.floor(MAX_READ / (CHUNK_ROWS * Math.max(vertex.stride, sh?.stride ?? 0))));
      for (let first = 0; first < vertex.count; first += capacity) {
        const rows = Math.min(capacity, vertex.count - first);
        const chunks = Math.ceil(rows / CHUNK_ROWS);
        const [table, body, coefficients] = await Promise.all([
          range(file, chunk.offset + first / CHUNK_ROWS * chunk.stride, chunks * chunk.stride, signal),
          range(file, vertex.offset + first * vertex.stride, rows * vertex.stride, signal),
          sh && range(file, sh.offset + first * sh.stride, rows * sh.stride, signal),
        ]);
        const header = { ...template, vertexCount: rows, chunkCount: chunks };
        const palette = readPLYChunks(table, header);
        // Positions start at byte zero in the separately fetched vertex block.
        const cloud = readCompressedPLYBody(body, { ...header, rowChunkLength: 0 }, palette);
        if (sh && coefficients) {
          const bytes = new Uint8Array(coefficients);
          const channels = rest.length / 3;
          const values = new Float32Array(rows * rest.length);
          for (let i = 0; i < rows; i++) {
            for (let j = 0; j < rest.length; j++) {
              const dest = i * rest.length + (j % channels) * 3 + Math.floor(j / channels);
              values[dest] = decodeCompressedSH(bytes[i * sh.stride + rest[j].offset]);
            }
          }
          cloud.shDegree = degree;
          cloud.shN = values;
        }
        yield gaussianPlyBatch(cloud);
      }
    },
  };
}

export async function openPlySplat(file: Blob, signal: AbortSignal): Promise<GaussianPageSource> {
  const { vertex, packed, degree } = await readGaussianPlyHeader(file, signal);
  const { read, ...layout } = packed ? packedLayout(vertex, packed, degree) : standardLayout(vertex);
  let backing: Blob | undefined = file;
  return {
    ...layout, count: vertex.count,
    batches() {
      if (!backing) throw new DOMException('Gaussian PLY disposed', 'AbortError');
      return read(backing, signal);
    },
    dispose() { backing = undefined; },
  };
}
