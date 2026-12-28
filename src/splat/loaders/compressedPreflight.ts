import { hasMobileSceneBudget, sceneBudget } from '../../paging/policy';
import type { SpatialFile } from '../../paging/spatialFile';
import { getSplatFileExtension } from '../../utils/splatFilePolicy';
import { gaussianPlyStride } from '../core/gaussianPlyBatch';
import { PAGED_SPLAT_BYTES } from './pagedSplatLimits';
import { sogNeedsPaging } from './sogBundle';
import { inflateSplat } from './splatInflate';

const SPZ_HEADER_BYTES = 16;
const NGSP_MAGIC = 0x5053474e;
const TOOLBOX_MAGIC = 0x005a5053;

/** Both gzip layouts accepted by gs-toolbox, with their original column order. */
function spzLayout(header: Uint8Array, paging: boolean) {
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const magic = view.getUint32(0, true), version = view.getUint32(4, true);
  const count = view.getUint32(8, true), shDegree = header[12];
  if (magic !== NGSP_MAGIC && magic !== TOOLBOX_MAGIC) throw new Error('Invalid SPZ signature.');
  if (count === 0) throw new Error('Invalid SPZ splat count.');
  if (shDegree > 3) throw new Error(`Unsupported SPZ SH degree: ${shDegree}.`);
  const sh = ((shDegree + 1) ** 2 - 1) * 3;
  const large = count * gaussianPlyStride(shDegree) >= PAGED_SPLAT_BYTES;
  let fields: number[];
  if (magic === NGSP_MAGIC) {
    if (version < 1 || version > 3) throw new Error(`Unsupported NGSP version ${version}; expected gzip SPZ v1–3.`);
    if (version !== 1 && header[13] > 30) throw new Error('Invalid SPZ fixed-point precision.');
    const flags = header[14];
    if ((flags & ~0x81) || header[15]) throw new Error('Unsupported SPZ extension flags.');
    // Spark LOD has extra tree columns and opacity up to 2. Flattening this to
    // independent PLY splats would render parent and child nodes together.
    const lod = (flags & 0x80) !== 0;
    if (lod && paging) throw new Error('Spark SPZ with a built-in LOD tree cannot be paged as ordinary Gaussians.');
    fields = [version === 1 ? 6 : 9, 1, 3, 3, version === 3 ? 4 : 3, sh];
    if (lod) fields.push(2, 4);
  } else {
    if (version !== 2 || header[13] || header[14] || header[15]) throw new Error('Unsupported gs-toolbox SPZ version or flags.');
    fields = [9, 4, 3, 1, 3, sh];
  }
  const stride = fields.reduce((total, width) => total + width, 0);
  return { header, count, shDegree, fields, stride, large };
}

/** Eager mode checks the entire small stream, not just a forgeable gzip size
 * trailer. For a large declaration, defer decompression to the paging worker. */
export async function scanSpz(file: Blob, signal?: AbortSignal, output?: SpatialFile) {
  signal?.throwIfAborted();
  const signature = new DataView(await file.slice(0, 8).arrayBuffer());
  if (signature.byteLength >= 8 && signature.getUint32(0, true) === NGSP_MAGIC) {
    throw new Error(`Unsupported uncompressed NGSP header (version ${signature.getUint32(4, true)}); expected gzip SPZ v1–3.`);
  }
  if (signature.byteLength < 2 || signature.getUint16(0) !== 0x1f8b) throw new Error('Invalid SPZ gzip signature.');
  const header = new Uint8Array(SPZ_HEADER_BYTES);
  let layout, offset = 0;
  for await (const chunk of inflateSplat(file, 'gzip', 'SPZ', signal)) {
    if (!layout) {
      header.set(chunk.subarray(0, SPZ_HEADER_BYTES - offset), offset);
      if (offset + chunk.length >= SPZ_HEADER_BYTES) {
        layout = spzLayout(header, !!output);
        if (!output && layout.large) return layout;
      }
    }
    if (layout && offset + chunk.length > SPZ_HEADER_BYTES + layout.count * layout.stride) {
      throw new Error('SPZ expands past its declared column lengths.');
    }
    output?.write(offset, chunk);
    offset += chunk.length;
  }
  if (!layout || offset !== SPZ_HEADER_BYTES + layout.count * layout.stride) throw new Error('Truncated SPZ header or column data.');
  return layout;
}

/** Storage availability must not lift the phone's whole-scene limit. */
export function sogEagerCountLimit(): number {
  const budget = sceneBudget();
  return hasMobileSceneBudget(budget) ? budget.splatLimit : Infinity;
}

/** Run before admitting a small compressed file to either whole-scene decoder. */
export async function shouldPageCompressedSplat(file: File, signal?: AbortSignal): Promise<boolean> {
  signal?.throwIfAborted();
  if (!file.size) return false;
  switch (getSplatFileExtension(file.name)) {
    case '.sog': return sogNeedsPaging(file, PAGED_SPLAT_BYTES, sogEagerCountLimit(), signal);
    case '.spz': return (await scanSpz(file, signal)).large;
    default: return false;
  }
}
