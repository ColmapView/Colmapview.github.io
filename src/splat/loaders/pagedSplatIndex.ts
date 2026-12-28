import { parsePLYHeader, sigmoid, type PLYProperty } from 'gs-toolbox';
import { sceneBudget } from '../../paging/policy';
import { buildSpatialIndex, spatialVisibility, type SpatialIndex, type SpatialView } from '../../paging/spatial';
import { copyRow } from '../../paging/spatialTree';
import { IS_LITTLE_ENDIAN } from '../../utils/endianness';
import { getSplatFileExtension } from '../../utils/splatFilePolicy';
import type { BoundingBox } from '../../wasm/types';
import { BATCH_ROWS, openCompressedSplat } from './compressedPaging';
import type { GaussianPageSource } from './pagedSplat';
import { openPlySplat } from './pagedSplatPly';
import type { SplatPageBudget, SplatReadResult } from './pagedSplatProtocol';
import { getSogPacker } from './sogPaging';
import {
  WEBGPU_GAUSSIAN_STRIDE_FLOATS,
  type PackedWebGpuGaussianCloud,
} from '../core/gaussianCloudPacking';

export type SplatIndexView = SpatialView & { format?: 'ply' | 'packed' };

export interface PagedSplatIndex {
  read(view: SplatIndexView): Promise<SplatReadResult>;
  dispose(): Promise<void>;
}

interface PlyPackLayout {
  stride: number;
  shDegree: number;
  shTotal: number;
  allFloat32: boolean;
  pxOff: number;
  pyOff: number;
  pzOff: number;
  sxOff: number;
  syOff: number;
  szOff: number;
  rwOff: number;
  rxOff: number;
  ryOff: number;
  rzOff: number;
  opacOff: number;
  dc0Off: number;
  dc1Off: number;
  dc2Off: number;
  shOffsets: Int32Array;
  shF: Int32Array;
  scratchRows: number;
  scratch: Uint8Array | null;
  scratchF32: Float32Array | null;
  types: {
    px: string; py: string; pz: string;
    sx: string; sy: string; sz: string;
    rw: string; rx: string; ry: string; rz: string;
    opac: string;
    dc0: string; dc1: string; dc2: string;
    sh: string[];
  };
}

function createPlyPackLayout(headerBytes: Uint8Array): PlyPackLayout {
  const headerBuffer = new Uint8Array(headerBytes).buffer;
  const header = parsePLYHeader(headerBuffer);
  const props = header.properties;
  const propMap = new Map<string, PLYProperty>();
  for (const p of props) propMap.set(p.name, p);
  const stride = props.reduce((sum, p) => sum + p.size, 0);
  let shDegree = 0;
  if (propMap.has('f_rest_0')) shDegree = 1;
  if (propMap.has('f_rest_9')) shDegree = 2;
  if (propMap.has('f_rest_24')) shDegree = 3;
  const shCoeffs = shDegree > 0 ? (shDegree + 1) ** 2 - 1 : 0;
  const shTotal = shCoeffs * 3;
  const shOffsets = new Int32Array(shTotal);
  const shTypes = new Array<string>(shTotal);
  for (let j = 0; j < shCoeffs; j++) {
    const rProp = propMap.get(`f_rest_${j}`);
    const gProp = propMap.get(`f_rest_${j + shCoeffs}`);
    const bProp = propMap.get(`f_rest_${j + shCoeffs * 2}`);
    const dst = j * 3;
    shOffsets[dst] = rProp ? rProp.offset : -1;
    shOffsets[dst + 1] = gProp ? gProp.offset : -1;
    shOffsets[dst + 2] = bProp ? bProp.offset : -1;
    shTypes[dst] = rProp ? rProp.type : '';
    shTypes[dst + 1] = gProp ? gProp.type : '';
    shTypes[dst + 2] = bProp ? bProp.type : '';
  }
  const prop = (name: string) => propMap.get(name);
  const px = prop('x'), py = prop('y'), pz = prop('z');
  const sx = prop('scale_0'), sy = prop('scale_1'), sz = prop('scale_2');
  const rw = prop('rot_0'), rx = prop('rot_1'), ry = prop('rot_2'), rz = prop('rot_3');
  const opac = prop('opacity');
  const dc0 = prop('f_dc_0'), dc1 = prop('f_dc_1'), dc2 = prop('f_dc_2');
  const allFloat32 = IS_LITTLE_ENDIAN && stride > 0 && (stride & 3) === 0
    && props.every(p => (p.type === 'float' || p.type === 'float32') && (p.offset & 3) === 0);
  const shF = new Int32Array(shTotal);
  for (let k = 0; k < shTotal; k++) shF[k] = shOffsets[k] >= 0 ? shOffsets[k] >>> 2 : -1;
  const scratchRows = allFloat32 ? Math.max(1, Math.floor(65536 / stride)) : 0;
  return {
    stride,
    shDegree,
    shTotal,
    allFloat32,
    pxOff: px?.offset ?? -1, pyOff: py?.offset ?? -1, pzOff: pz?.offset ?? -1,
    sxOff: sx?.offset ?? -1, syOff: sy?.offset ?? -1, szOff: sz?.offset ?? -1,
    rwOff: rw?.offset ?? -1, rxOff: rx?.offset ?? -1, ryOff: ry?.offset ?? -1, rzOff: rz?.offset ?? -1,
    opacOff: opac?.offset ?? -1,
    dc0Off: dc0?.offset ?? -1, dc1Off: dc1?.offset ?? -1, dc2Off: dc2?.offset ?? -1,
    shOffsets,
    shF,
    scratchRows,
    scratch: null,
    scratchF32: null,
    types: {
      px: px?.type ?? '', py: py?.type ?? '', pz: pz?.type ?? '',
      sx: sx?.type ?? '', sy: sy?.type ?? '', sz: sz?.type ?? '',
      rw: rw?.type ?? '', rx: rx?.type ?? '', ry: ry?.type ?? '', rz: rz?.type ?? '',
      opac: opac?.type ?? '',
      dc0: dc0?.type ?? '', dc1: dc1?.type ?? '', dc2: dc2?.type ?? '',
      sh: shTypes,
    },
  };
}

function readPlyScalar(view: DataView, pos: number, type: string): number {
  switch (type) {
    case 'float':
    case 'float32': return view.getFloat32(pos, true);
    case 'double':
    case 'float64': return view.getFloat64(pos, true);
    case 'uchar':
    case 'uint8': return view.getUint8(pos);
    case 'char':
    case 'int8': return view.getInt8(pos);
    case 'ushort':
    case 'uint16': return view.getUint16(pos, true);
    case 'short':
    case 'int16': return view.getInt16(pos, true);
    case 'uint':
    case 'uint32': return view.getUint32(pos, true);
    case 'int':
    case 'int32': return view.getInt32(pos, true);
    default: return 0;
  }
}

function packPlyRowsInto(
  layout: PlyPackLayout,
  bytes: Uint8Array,
  dstStart: number,
  gaussianData: Float32Array,
  shData: Float32Array | null,
  bounds: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number }
): number {
  const { stride, shTotal, allFloat32, shOffsets, types } = layout;
  const rows = Math.floor(bytes.byteLength / stride);
  if (rows <= 0) return 0;

  if (allFloat32) {
    const strideF = stride >>> 2;
    const aligned = (bytes.byteOffset & 3) === 0;
    const scratchRows = aligned ? rows : Math.min(rows, layout.scratchRows);
    let scratch: Uint8Array | null = null;
    let scratchF32: Float32Array | null = null;
    if (!aligned) {
      if (!layout.scratch || !layout.scratchF32) {
        layout.scratch = new Uint8Array(layout.scratchRows * stride);
        layout.scratchF32 = new Float32Array(layout.scratch.buffer);
      }
      scratch = layout.scratch;
      scratchF32 = layout.scratchF32;
    }
    const directF32 = aligned ? new Float32Array(bytes.buffer, bytes.byteOffset, rows * strideF) : null;
    const pxF = layout.pxOff >= 0 ? layout.pxOff >>> 2 : -1;
    const pyF = layout.pyOff >= 0 ? layout.pyOff >>> 2 : -1;
    const pzF = layout.pzOff >= 0 ? layout.pzOff >>> 2 : -1;
    const sxF = layout.sxOff >= 0 ? layout.sxOff >>> 2 : -1;
    const syF = layout.syOff >= 0 ? layout.syOff >>> 2 : -1;
    const szF = layout.szOff >= 0 ? layout.szOff >>> 2 : -1;
    const rwF = layout.rwOff >= 0 ? layout.rwOff >>> 2 : -1;
    const rxF = layout.rxOff >= 0 ? layout.rxOff >>> 2 : -1;
    const ryF = layout.ryOff >= 0 ? layout.ryOff >>> 2 : -1;
    const rzF = layout.rzOff >= 0 ? layout.rzOff >>> 2 : -1;
    const opacF = layout.opacOff >= 0 ? layout.opacOff >>> 2 : -1;
    const dc0F = layout.dc0Off >= 0 ? layout.dc0Off >>> 2 : -1;
    const dc1F = layout.dc1Off >= 0 ? layout.dc1Off >>> 2 : -1;
    const dc2F = layout.dc2Off >= 0 ? layout.dc2Off >>> 2 : -1;
    const { shF } = layout;

    for (let start = 0; start < rows; start += scratchRows) {
      const chunk = Math.min(scratchRows, rows - start);
      const f32 = directF32 ?? (scratch!.set(bytes.subarray(start * stride, (start + chunk) * stride)), scratchF32!);
      const baseRow = directF32 ? start : 0;
      for (let v = 0; v < chunk; v++) {
        const i = dstStart + start + v;
        const base = (baseRow + v) * strideF;
        const out = i * WEBGPU_GAUSSIAN_STRIDE_FLOATS;
        const x = pxF >= 0 ? f32[base + pxF] : 0;
        const y = pyF >= 0 ? f32[base + pyF] : 0;
        const z = pzF >= 0 ? f32[base + pzF] : 0;
        const opacity = sigmoid(opacF >= 0 ? f32[base + opacF] : 0);
        const sx = Math.exp(sxF >= 0 ? f32[base + sxF] : 0);
        const sy = Math.exp(syF >= 0 ? f32[base + syF] : 0);
        const sz = Math.exp(szF >= 0 ? f32[base + szF] : 0);
        let qw = rwF >= 0 ? f32[base + rwF] : 0;
        let qx = rxF >= 0 ? f32[base + rxF] : 0;
        let qy = ryF >= 0 ? f32[base + ryF] : 0;
        let qz = rzF >= 0 ? f32[base + rzF] : 0;
        const qLenSq = qw * qw + qx * qx + qy * qy + qz * qz;
        if (qLenSq > 1e-20) {
          if (Math.abs(qLenSq - 1) >= 1e-12) {
            const inv = 1 / Math.sqrt(qLenSq);
            qw *= inv; qx *= inv; qy *= inv; qz *= inv;
          }
        } else {
          qw = 1; qx = 0; qy = 0; qz = 0;
        }
        const sh0r = dc0F >= 0 ? f32[base + dc0F] : 0;
        const sh0g = dc1F >= 0 ? f32[base + dc1F] : 0;
        const sh0b = dc2F >= 0 ? f32[base + dc2F] : 0;
        gaussianData[out + 0] = x;
        gaussianData[out + 1] = y;
        gaussianData[out + 2] = z;
        gaussianData[out + 3] = opacity;
        gaussianData[out + 4] = sx;
        gaussianData[out + 5] = sy;
        gaussianData[out + 6] = sz;
        gaussianData[out + 7] = 0;
        gaussianData[out + 8] = qw;
        gaussianData[out + 9] = qx;
        gaussianData[out + 10] = qy;
        gaussianData[out + 11] = qz;
        gaussianData[out + 12] = sh0r;
        gaussianData[out + 13] = sh0g;
        gaussianData[out + 14] = sh0b;
        gaussianData[out + 15] = 0;
        if (shData) {
          const shBase = i * shTotal;
          for (let k = 0; k < shTotal; k++) {
            const off = shF[k];
            shData[shBase + k] = off >= 0 ? f32[base + off] : 0;
          }
        }
        if (x < bounds.minX) bounds.minX = x;
        if (y < bounds.minY) bounds.minY = y;
        if (z < bounds.minZ) bounds.minZ = z;
        if (x > bounds.maxX) bounds.maxX = x;
        if (y > bounds.maxY) bounds.maxY = y;
        if (z > bounds.maxZ) bounds.maxZ = z;
      }
    }
    return rows;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const read = (base: number, off: number, type: string) => (off >= 0 ? readPlyScalar(view, base + off, type) : 0);
  for (let v = 0; v < rows; v++) {
    const i = dstStart + v;
    const base = v * stride;
    const out = i * WEBGPU_GAUSSIAN_STRIDE_FLOATS;
    const x = read(base, layout.pxOff, types.px);
    const y = read(base, layout.pyOff, types.py);
    const z = read(base, layout.pzOff, types.pz);
    const opacity = sigmoid(read(base, layout.opacOff, types.opac));
    const sx = Math.exp(read(base, layout.sxOff, types.sx));
    const sy = Math.exp(read(base, layout.syOff, types.sy));
    const sz = Math.exp(read(base, layout.szOff, types.sz));
    let qw = read(base, layout.rwOff, types.rw);
    let qx = read(base, layout.rxOff, types.rx);
    let qy = read(base, layout.ryOff, types.ry);
    let qz = read(base, layout.rzOff, types.rz);
    const qLenSq = qw * qw + qx * qx + qy * qy + qz * qz;
    if (qLenSq > 1e-20) {
      if (Math.abs(qLenSq - 1) >= 1e-12) {
        const inv = 1 / Math.sqrt(qLenSq);
        qw *= inv; qx *= inv; qy *= inv; qz *= inv;
      }
    } else {
      qw = 1; qx = 0; qy = 0; qz = 0;
    }
    const sh0r = read(base, layout.dc0Off, types.dc0);
    const sh0g = read(base, layout.dc1Off, types.dc1);
    const sh0b = read(base, layout.dc2Off, types.dc2);
    gaussianData[out + 0] = x;
    gaussianData[out + 1] = y;
    gaussianData[out + 2] = z;
    gaussianData[out + 3] = opacity;
    gaussianData[out + 4] = sx;
    gaussianData[out + 5] = sy;
    gaussianData[out + 6] = sz;
    gaussianData[out + 7] = 0;
    gaussianData[out + 8] = qw;
    gaussianData[out + 9] = qx;
    gaussianData[out + 10] = qy;
    gaussianData[out + 11] = qz;
    gaussianData[out + 12] = sh0r;
    gaussianData[out + 13] = sh0g;
    gaussianData[out + 14] = sh0b;
    gaussianData[out + 15] = 0;
    if (shData) {
      const shBase = i * shTotal;
      for (let k = 0; k < shTotal; k++) {
        const off = shOffsets[k];
        shData[shBase + k] = off >= 0 ? readPlyScalar(view, base + off, types.sh[k]) : 0;
      }
    }
    if (x < bounds.minX) bounds.minX = x;
    if (y < bounds.minY) bounds.minY = y;
    if (z < bounds.minZ) bounds.minZ = z;
    if (x > bounds.maxX) bounds.maxX = x;
    if (y > bounds.maxY) bounds.maxY = y;
    if (z > bounds.maxZ) bounds.maxZ = z;
  }
  return rows;
}

// The bounds pass already visits every center. Publish the first visible batch
// before finishing the scan, without retaining an unbounded sample of the file.
async function scanBounds(
  source: GaussianPageSource, view: SpatialView, signal: AbortSignal,
  onPreview: (rows: Uint8Array<ArrayBuffer>) => Promise<void>,
): Promise<BoundingBox> {
  const visible = spatialVisibility(view.clip);
  const { stride, batches } = source.packed ?? source;
  const capacity = Math.min(view.limit, 16384, Math.floor(4 * 1024 * 1024 / source.stride));
  let preview: DataView<ArrayBuffer> | undefined = new DataView(new ArrayBuffer(capacity * stride));
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let count = 0;
  for await (const { positions, records, radii } of batches()) {
    signal.throwIfAborted();
    const input = preview && new DataView(records.buffer, records.byteOffset, records.byteLength);
    let used = 0;
    for (let i = 0, p = 0; p < positions.length; i++, p += 3) {
      const x = positions[p], y = positions[p + 1], z = positions[p + 2];
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      if (preview && input && used < preview.byteLength && visible(x, y, z, radii?.[i])) {
        copyRow(preview, used, input, i * stride, stride);
        used += stride;
      }
    }
    count += positions.length / 3;
    if (preview && used) {
      await onPreview(new Uint8Array(preview.buffer, 0, used));
      preview = undefined;
    }
  }
  if (count !== source.count) throw new Error(`Expected ${source.count} Gaussian records, received ${count}`);
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

function sameRows(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  if ((a.byteOffset | b.byteOffset | a.length) % 4 === 0) {
    const left = new Uint32Array(a.buffer, a.byteOffset, a.length / 4);
    const right = new Uint32Array(b.buffer, b.byteOffset, b.length / 4);
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
  } else {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  }
  return true;
}

export async function openPagedSplatIndex(
  file: File,
  initial: SplatIndexView,
  signal: AbortSignal,
  onPreview: (page: File) => void,
  budget?: SplatPageBudget,
  onPreviewPacked?: (cloud: PackedWebGpuGaussianCloud) => void,
): Promise<PagedSplatIndex> {
  signal.throwIfAborted();
  const local = sceneBudget();
  const cacheBytes = Math.min(local.cacheBytes, budget?.cacheBytes ?? Infinity);
  const splatLimit = Math.min(local.splatLimit, budget?.splatLimit ?? Infinity);
  let source: GaussianPageSource | undefined = getSplatFileExtension(file.name) === '.ply'
    ? await openPlySplat(file, signal)
    : await openCompressedSplat(file, signal, cacheBytes);
  const { stride: plyStride, count, header } = source;
  // Subdivision rewrites each record at every level. Store the SOG samples
  // plus xyz/radius, not a copy of the entire SH vector per Gaussian.
  const { stride, batches } = source.packed ?? source;
  const positionOffset = source.packed ? undefined : source.positionOffset;
  let expand = source.packed?.expand;
  let sogPacker = getSogPacker(expand);
  let packLayout: PlyPackLayout | undefined;
  // The renderer and the page handoff still need the expanded PLY rows.
  const maxRows = Math.min(count, splatLimit, Math.floor(cacheBytes / (2 * plyStride)));
  function cappedView({ clip, limit }: SpatialView): SpatialView {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid Gaussian view limit');
    return { clip, limit: Math.min(limit, maxRows) };
  }
  function getPackLayout(): PlyPackLayout {
    packLayout ??= createPlyPackLayout(header(0));
    return packLayout;
  }
  async function pageFile(rows: Uint8Array<ArrayBuffer>): Promise<File> {
    const parts: BlobPart[] = [header(rows.byteLength / stride)];
    const decode = expand;
    const batchBytes = BATCH_ROWS * stride;
    if (!decode || rows.length <= batchBytes) parts.push(decode ? decode(rows) : rows);
    else {
      // Keep decoder scratch bounded and let File join the decoded parts
      // without building another page-sized intermediate buffer.
      for (let at = 0; at < rows.length; at += batchBytes) {
        if (at && at % (8 * batchBytes) === 0) {
          const { promise, resolve } = Promise.withResolvers<void>();
          setTimeout(resolve, 0);
          await promise;
          signal.throwIfAborted();
        }
        parts.push(decode(rows.subarray(at, at + batchBytes)));
      }
    }
    return new File(parts, 'page.ply', { type: 'application/octet-stream' });
  }
  function finalizePackedCloud(
    written: number,
    shDegree: number,
    gaussianData: Float32Array,
    shData: Float32Array | null,
    bounds: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number },
  ): PackedWebGpuGaussianCloud {
    const size = written > 0
      ? Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, bounds.maxZ - bounds.minZ)
      : 1;
    return {
      count: written,
      shDegree,
      gaussianData,
      shData,
      bounds: written > 0
        ? {
          min: [bounds.minX, bounds.minY, bounds.minZ],
          max: [bounds.maxX, bounds.maxY, bounds.maxZ],
          center: [
            (bounds.minX + bounds.maxX) / 2,
            (bounds.minY + bounds.maxY) / 2,
            (bounds.minZ + bounds.maxZ) / 2,
          ],
          size: Number.isFinite(size) && size > 0 ? size : 1,
        }
        : { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0], size: 1 },
    };
  }
  async function pagePacked(rows: Uint8Array<ArrayBuffer>): Promise<PackedWebGpuGaussianCloud> {
    const rowCount = rows.byteLength / stride;
    const bounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    const batchBytes = BATCH_ROWS * stride;
    const directPacker = sogPacker;
    if (directPacker) {
      const gaussianData = new Float32Array(rowCount * WEBGPU_GAUSSIAN_STRIDE_FLOATS);
      const shData = directPacker.shTotal > 0 ? new Float32Array(rowCount * directPacker.shTotal) : null;
      let written = 0;
      if (rows.length <= batchBytes) {
        written = directPacker.packInto(rows, 0, gaussianData, shData, bounds);
      } else {
        for (let at = 0; at < rows.length; at += batchBytes) {
          if (at && at % (8 * batchBytes) === 0) {
            const { promise, resolve } = Promise.withResolvers<void>();
            setTimeout(resolve, 0);
            await promise;
            signal.throwIfAborted();
          }
          written += directPacker.packInto(rows.subarray(at, at + batchBytes), written, gaussianData, shData, bounds);
        }
      }
      return finalizePackedCloud(written, directPacker.shDegree, gaussianData, shData, bounds);
    }
    const layout = getPackLayout();
    const gaussianData = new Float32Array(rowCount * WEBGPU_GAUSSIAN_STRIDE_FLOATS);
    const shData = layout.shTotal > 0 ? new Float32Array(rowCount * layout.shTotal) : null;
    const decode = expand;
    let written = 0;
    if (!decode || rows.length <= batchBytes) {
      written = packPlyRowsInto(layout, decode ? decode(rows) : rows, 0, gaussianData, shData, bounds);
    } else {
      for (let at = 0; at < rows.length; at += batchBytes) {
        if (at && at % (8 * batchBytes) === 0) {
          const { promise, resolve } = Promise.withResolvers<void>();
          setTimeout(resolve, 0);
          await promise;
          signal.throwIfAborted();
        }
        written += packPlyRowsInto(
          layout,
          decode(rows.subarray(at, at + batchBytes)),
          written,
          gaussianData,
          shData,
          bounds
        );
      }
    }
    return finalizePackedCloud(written, layout.shDegree, gaussianData, shData, bounds);
  }
  async function releaseSource() {
    const current = source;
    source = undefined;
    await current?.dispose();
  }

  let spatial: SpatialIndex | undefined;
  let previous: Uint8Array | undefined;
  let previousFormat: 'ply' | 'packed' | undefined;
  async function dispose() {
    previous = undefined;
    previousFormat = undefined;
    expand = undefined;
    sogPacker = undefined;
    packLayout = undefined;
    try { await spatial?.dispose(); } finally { await releaseSource(); }
  }
  try {
    if (maxRows < 1) throw new Error('Gaussian source is empty or its records exceed the page budget');
    const initialFormat = initial.format ?? 'ply';
    const bounds = await scanBounds(source, cappedView(initial), signal, async rows => {
      if (initialFormat === 'packed' && onPreviewPacked) {
        onPreviewPacked(await pagePacked(rows));
      } else {
        onPreview(await pageFile(rows));
      }
    });
    const index = spatial = await buildSpatialIndex({ stride, bounds, batches, positionOffset, cacheBytes, signal });
    if (!index.requiresSource) await releaseSource();
    signal.throwIfAborted();
    return {
      async read(view) {
        signal.throwIfAborted();
        const format = view.format ?? 'ply';
        const rows = await index.read(cappedView(view), undefined, signal);
        signal.throwIfAborted();
        // A small camera move often returns exactly the same rows. Keep just
        // the last bounded result to avoid repeating both decode and GPU upload.
        if (previous && previousFormat === format && sameRows(previous, rows)) return { type: 'unchanged' };
        if (format === 'packed') {
          const cloud = rows.length ? await pagePacked(rows) : null;
          previous = rows.length ? rows : undefined;
          previousFormat = format;
          return { type: 'packed', cloud };
        }
        const page = rows.length ? await pageFile(rows) : null;
        previous = rows.length ? rows : undefined;
        previousFormat = format;
        return { type: 'page', page };
      },
      dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}
