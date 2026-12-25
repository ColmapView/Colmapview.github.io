import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createSfmCache,
  decodeFeatureRecord,
  decodeMatchRecord,
  encodeFeatureRecord,
  encodeMatchRecord,
  pairCacheKey,
} from '../../sfm/cache';
import type { SfmFeatureRecord, SfmPairMatchRecord } from '../../sfm/types';
import { FRAME_BYTES, CORE_BYTES, SH_BYTES, GAUSSIAN_BYTES } from '../../splat/training/kernels';
import { writeCamerasBinary, writeImagesBinary, writePoints3DBinary } from '../../parsers/colmapBinaryWriters';
import { parseCamerasBinary } from '../../parsers/cameras';
import { parseImagesBinary } from '../../parsers/images';
import { parsePoints3DBinary } from '../../parsers/points3d';
import { CameraModelId, UNMATCHED_POINT3D_ID, type Camera, type Image, type Point3D } from '../../types/colmap';
import type { VfsPath, WritableVfsOverlay } from '../../vfs/types';

// ── Live WGSL struct parser & ABI layout calculator ──────────────────────────

interface WgslField {
  name: string;
  type: string;
}

interface WgslStruct {
  name: string;
  fields: WgslField[];
}

function roundUp(align: number, value: number): number {
  return Math.ceil(value / align) * align;
}

function parseWgslStructs(source: string): Map<string, WgslStruct> {
  const cleaned = source.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const map = new Map<string, WgslStruct>();
  const re = /struct\s+([A-Za-z_]\w*)\s*\{([^}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(cleaned)) !== null) {
    const [, name, body] = match;
    const fields: WgslField[] = [];
    for (const rawEntry of body.split(',')) {
      const entry = rawEntry.trim();
      if (!entry) continue;
      const fieldMatch = /^([A-Za-z_]\w*)\s*:\s*(.+)$/.exec(entry);
      if (!fieldMatch) continue;
      fields.push({ name: fieldMatch[1], type: fieldMatch[2].replace(/\s+/g, '') });
    }
    map.set(name, { name, fields });
  }
  return map;
}

function resolveTypeMetrics(
  rawType: string,
  structs: ReadonlyMap<string, WgslStruct>,
): { align: number; size: number } {
  switch (rawType) {
    case 'f32':
    case 'u32':
    case 'i32':
      return { align: 4, size: 4 };
    case 'vec2f':
    case 'vec2u':
    case 'vec2i':
    case 'vec2<f32>':
    case 'vec2<u32>':
    case 'vec2<i32>':
      return { align: 8, size: 8 };
    case 'vec3f':
    case 'vec3u':
    case 'vec3i':
    case 'vec3<f32>':
    case 'vec3<u32>':
    case 'vec3<i32>':
      return { align: 16, size: 12 };
    case 'vec4f':
    case 'vec4u':
    case 'vec4i':
    case 'vec4<f32>':
    case 'vec4<u32>':
    case 'vec4<i32>':
      return { align: 16, size: 16 };
  }
  const arrMatch = /^array<(.+),(\d+)>$/.exec(rawType);
  if (arrMatch) {
    const elem = resolveTypeMetrics(arrMatch[1], structs);
    const count = Number(arrMatch[2]);
    return { align: elem.align, size: roundUp(elem.align, elem.size) * count };
  }
  const sub = structs.get(rawType);
  if (sub) {
    const layout = computeWgslLayout(sub, structs);
    return { align: layout.align, size: layout.size };
  }
  throw new Error(`Unsupported WGSL field type in ABI parser: ${rawType}`);
}

function computeWgslLayout(
  s: WgslStruct,
  structs: ReadonlyMap<string, WgslStruct>,
): { align: number; size: number; offsets: Record<string, number> } {
  let offset = 0;
  let maxAlign = 1;
  const offsets: Record<string, number> = {};
  for (const field of s.fields) {
    const { align, size } = resolveTypeMetrics(field.type, structs);
    maxAlign = Math.max(maxAlign, align);
    offset = roundUp(align, offset);
    offsets[field.name] = offset;
    offset += size;
  }
  return { align: maxAlign, size: roundUp(maxAlign, offset), offsets };
}

function makeMemoryOverlay(): WritableVfsOverlay {
  const store = new Map<string, Blob>();
  return {
    async readFile(path: VfsPath) {
      return (store.get(path) as File | undefined) ?? null;
    },
    async write(path: VfsPath, data: Uint8Array | Blob) {
      const blob = data instanceof Blob ? data : new Blob([data.slice()]);
      store.set(path, new File([blob], path));
    },
    async removePrefix(prefix: VfsPath) {
      for (const k of Array.from(store.keys())) {
        if (k.startsWith(prefix)) store.delete(k);
      }
    },
  } as unknown as WritableVfsOverlay;
}

function loadLiveWgslStructs(): Map<string, WgslStruct> {
  const base = resolve(__dirname, '../../splat/training');
  const kernelsSrc = readFileSync(resolve(base, 'kernels.ts'), 'utf8');
  const commonMatch = /export const COMMON = \/\* wgsl \*\/ `([\s\S]*?)`;/.exec(kernelsSrc);
  expect(commonMatch).not.toBeNull();
  const projectionSrc = readFileSync(resolve(base, 'projection.wgsl'), 'utf8');
  const stereoSrc = readFileSync(resolve(base, 'stereo.wgsl'), 'utf8');

  const structs = new Map<string, WgslStruct>();
  for (const src of [commonMatch![1], projectionSrc, stereoSrc]) {
    for (const [name, def] of parseWgslStructs(src)) {
      structs.set(name, def);
    }
  }
  return structs;
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('binaryAbiContracts: live WGSL struct byte sizes & offsets', () => {
  it('parses live kernels.ts / .wgsl structs and matches host byte constants', () => {
    const structs = loadLiveWgslStructs();

    const frame = computeWgslLayout(structs.get('Frame')!, structs);
    expect(frame.align).toBe(16);
    expect(frame.size).toBe(144);
    expect(frame.size).toBe(FRAME_BYTES);
    expect(frame.offsets).toMatchObject({
      row0: 0, row1: 16, row2: 32, intrinsics: 48,
      width: 64, height: 68, capacity: 72, step: 76,
      steps: 80, phase: 84, extent: 88, count: 92,
      densifyFrom: 96, densifyTo: 100, resetEvery: 104, structureEvery: 108,
      blendPruneFrom: 112, sh1Start: 116, sh2Start: 120, maxShDegree: 124,
      lrScale: 128, densifyGradThresh: 132, ssimWeight: 136, _pad0: 140,
    });

    const cam = computeWgslLayout(structs.get('Camera')!, structs);
    expect(cam.size).toBe(80);
    expect(cam.offsets).toMatchObject({ right: 0, down: 16, forward: 32, lens: 48, size: 64, layer: 72 });

    const rig = computeWgslLayout(structs.get('Rig')!, structs);
    expect(rig.size).toBe(272);
    expect(rig.offsets).toMatchObject({ anchor: 0, partner: 80, witness: 160, sphere: 240, grid: 256, start: 264, maxDepth: 268 });

    const gaussian = computeWgslLayout(structs.get('Gaussian')!, structs);
    expect(gaussian.size).toBe(64);
    expect(gaussian.size).toBe(CORE_BYTES);

    const projected = computeWgslLayout(structs.get('Projected')!, structs);
    expect(projected.size).toBe(48);

    const moments = computeWgslLayout(structs.get('Moments')!, structs);
    expect(moments.size).toBe(64);

    const history = computeWgslLayout(structs.get('History')!, structs);
    expect(history.align).toBe(4);
    expect(history.size).toBe(40);
    expect(history.offsets).toMatchObject({ etaX: 28, etaY: 32, etaZ: 36 });

    const coast = computeWgslLayout(structs.get('Coast')!, structs);
    expect(coast.align).toBe(8);
    expect(coast.size).toBe(56);
    expect(coast.offsets).toMatchObject({ meanStep: 12, rates: 16 });

    const packedGradient = computeWgslLayout(structs.get('PackedGradient')!, structs);
    expect(packedGradient.size).toBe(64);

    expect(SH_BYTES).toBe(96);
    expect(GAUSSIAN_BYTES).toBe(CORE_BYTES + SH_BYTES);
  });
});

describe('binaryAbiContracts: SFMF / SFMM / SFMB wire formats', () => {
  it('round-trips SFMF feature records with exact byte length 32 + 151*K', () => {
    const count = 3;
    const record: SfmFeatureRecord = {
      width: 1920,
      height: 1080,
      detectScale: 0.75,
      count,
      xyScaleRespAngle: Float32Array.from({ length: count * 5 }, (_, i) => i * 0.5),
      rgb: Uint8Array.from({ length: count * 3 }, (_, i) => (i * 37) & 255),
      descriptorsU8: Uint8Array.from({ length: count * 128 }, (_, i) => (i * 13) & 255),
    };
    const encoded = encodeFeatureRecord(record);
    expect(encoded.byteLength).toBe(32 + 151 * count);
    expect(String.fromCharCode(...encoded.subarray(0, 4))).toBe('SFMF');
    const decoded = decodeFeatureRecord(encoded);
    expect(decoded.width).toBe(1920);
    expect(decoded.height).toBe(1080);
    expect(decoded.detectScale).toBe(0.75);
    expect(decoded.count).toBe(count);
    expect(decoded.xyScaleRespAngle).toEqual(record.xyScaleRespAngle);
    expect(decoded.rgb).toEqual(record.rgb);
    expect(decoded.descriptorsU8).toEqual(record.descriptorsU8);
  });

  it('round-trips SFMM match records and enforces canonical pair keys & finite F', () => {
    expect(pairCacheKey('camB', 'camA')).toBe('camA__camB');
    const rec: SfmPairMatchRecord = {
      idA: 'img_001',
      idB: 'img_02',
      inlierCount: 2,
      F: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      inliers: new Uint32Array([10, 20, 30, 40]),
    };
    const encoded = encodeMatchRecord(rec);
    expect(String.fromCharCode(...encoded.subarray(0, 4))).toBe('SFMM');
    const decoded = decodeMatchRecord(encoded);
    expect(decoded).toEqual(rec);

    // Rejects non-finite F
    expect(() => encodeMatchRecord({ ...rec, F: [NaN, 0, 0, 0, 0, 0, 0, 0, 0] })).toThrow();
    // Rejects inlierCount > 0 with null F
    expect(() => encodeMatchRecord({ ...rec, F: null })).toThrow();
  });

  it('round-trips SFMB match batches and supports legacy BMFS read compatibility', async () => {
    const overlay = makeMemoryOverlay();
    const cache = createSfmCache(overlay);
    const records: SfmPairMatchRecord[] = [
      { idA: 'a', idB: 'b', inlierCount: 1, F: [0, 0, 0, 0, 0, 0, 0, 0, 1], inliers: new Uint32Array([1, 2]) },
      { idA: 'b', idB: 'c', inlierCount: 0, F: null, inliers: new Uint32Array(0) },
    ];
    await cache.writeMatchBatch('test-batch', records);
    const loaded = await cache.readMatchBatch('test-batch');
    expect(loaded.size).toBe(2);
    expect(loaded.get('a__b')).toEqual(records[0]);
    expect(loaded.get('b__c')).toEqual(records[1]);

    // Verify legacy little-endian 0x53464d42 ('BMFS' bytes) batch reads cleanly
    const legacyOverlay = makeMemoryOverlay();
    const recBytes = encodeMatchRecord(records[0]);
    const buf = new ArrayBuffer(12 + 4 + recBytes.byteLength);
    const view = new DataView(buf);
    view.setUint32(0, 0x53464d42, true); // legacy LE integer -> bytes 'B','M','F','S'
    view.setUint32(4, 1, true);
    view.setUint32(8, 1, true);
    view.setUint32(12, recBytes.byteLength, true);
    new Uint8Array(buf, 16).set(recBytes);
    await legacyOverlay.write('sfm/matches/batch-legacy.bin' as VfsPath, new Uint8Array(buf));
    const legacyLoaded = await createSfmCache(legacyOverlay).readMatchBatch('legacy');
    expect(legacyLoaded.get('a__b')).toEqual(records[0]);
  });
});

describe('binaryAbiContracts: COLMAP .bin round-trips', () => {
  it('round-trips cameras.bin, images.bin (incl. UINT64_MAX unmatched), and points3D.bin', () => {
    const cameras = new Map<number, Camera>([
      [1, { cameraId: 1, modelId: CameraModelId.SIMPLE_RADIAL, width: 1920, height: 1080, params: [1500, 960, 540, -0.05] }],
    ]);
    const parsedCams = parseCamerasBinary(writeCamerasBinary(cameras));
    expect(parsedCams.get(1)).toEqual(cameras.get(1));

    const images = new Map<number, Image>([
      [
        7,
        {
          imageId: 7,
          qvec: [1, 0, 0, 0],
          tvec: [1.5, -2.5, 3.5],
          cameraId: 1,
          name: 'frame_0007.jpg',
          points2D: [
            { xy: [100.5, 200.5], point3DId: 42n },
            { xy: [300.5, 400.5], point3DId: UNMATCHED_POINT3D_ID },
          ],
        },
      ],
    ]);
    const parsedImgs = parseImagesBinary(writeImagesBinary(images));
    expect(parsedImgs.get(7)).toEqual({ ...images.get(7)!, numPoints2D: 2 });

    const points = new Map<bigint, Point3D>([
      [
        42n,
        {
          point3DId: 42n,
          xyz: [1.25, -2.5, 8.75],
          rgb: [12, 180, 240],
          error: 0.42,
          track: [{ imageId: 7, point2DIdx: 0 }],
        },
      ],
    ]);
    const parsedPts = parsePoints3DBinary(writePoints3DBinary(points));
    expect(parsedPts.get(42n)).toEqual(points.get(42n));
  });
});
