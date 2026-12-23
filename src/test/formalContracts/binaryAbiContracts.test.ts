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
import { writeCamerasBinary, writeImagesBinary, writePoints3DBinary } from '../../parsers/colmapBinaryWriters';
import { parseCamerasBinary } from '../../parsers/cameras';
import { parseImagesBinary } from '../../parsers/images';
import { parsePoints3DBinary } from '../../parsers/points3d';
import { CameraModelId, UNMATCHED_POINT3D_ID, type Camera, type Image, type Point3D } from '../../types/colmap';
import type { VfsPath, WritableVfsOverlay } from '../../vfs/types';

// ── WGSL ABI layout calculator ───────────────────────────────────────────────

type WgslField =
  | { name: string; type: 'f32' | 'u32' | 'i32' }
  | { name: string; type: 'vec2f' | 'vec2u' | 'vec2i' }
  | { name: string; type: 'vec3f' | 'vec3u' | 'vec3i' }
  | { name: string; type: 'vec4f' | 'vec4u' | 'vec4i' }
  | { name: string; type: 'array<vec4f,6>' | 'array<vec4u,6>' }
  | { name: string; type: 'struct'; struct: WgslStruct };

interface WgslStruct {
  fields: WgslField[];
}

function roundUp(align: number, value: number): number {
  return Math.ceil(value / align) * align;
}

function fieldMetrics(f: WgslField): { align: number; size: number } {
  switch (f.type) {
    case 'f32':
    case 'u32':
    case 'i32':
      return { align: 4, size: 4 };
    case 'vec2f':
    case 'vec2u':
    case 'vec2i':
      return { align: 8, size: 8 };
    case 'vec3f':
    case 'vec3u':
    case 'vec3i':
      return { align: 16, size: 12 };
    case 'vec4f':
    case 'vec4u':
    case 'vec4i':
      return { align: 16, size: 16 };
    case 'array<vec4f,6>':
    case 'array<vec4u,6>':
      return { align: 16, size: 96 };
    case 'struct': {
      const l = computeWgslLayout(f.struct);
      return { align: l.align, size: l.size };
    }
  }
}

function computeWgslLayout(s: WgslStruct): {
  align: number;
  size: number;
  offsets: Record<string, number>;
} {
  let offset = 0;
  let maxAlign = 1;
  const offsets: Record<string, number> = {};
  for (const field of s.fields) {
    const { align, size } = fieldMetrics(field);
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

// ── Tests ────────────────────────────────────────────────────────────────────

describe('binaryAbiContracts: WGSL struct byte sizes & offsets', () => {
  const CameraStruct: WgslStruct = {
    fields: [
      { name: 'right', type: 'vec4f' },
      { name: 'down', type: 'vec4f' },
      { name: 'forward', type: 'vec4f' },
      { name: 'lens', type: 'vec4f' },
      { name: 'size', type: 'vec2f' },
      { name: 'layer', type: 'i32' },
    ],
  };

  const RigStruct: WgslStruct = {
    fields: [
      { name: 'anchor', type: 'struct', struct: CameraStruct },
      { name: 'partner', type: 'struct', struct: CameraStruct },
      { name: 'witness', type: 'struct', struct: CameraStruct },
      { name: 'sphere', type: 'vec4f' },
      { name: 'grid', type: 'vec2u' },
      { name: 'start', type: 'u32' },
      { name: 'maxDepth', type: 'f32' },
    ],
  };

  const AdamRatesStruct: WgslStruct = {
    fields: [
      { name: 'position', type: 'f32' },
      { name: 'scale', type: 'f32' },
      { name: 'rotation', type: 'f32' },
      { name: 'opacity', type: 'f32' },
      { name: 'color', type: 'f32' },
      { name: 'rest', type: 'f32' },
      { name: 'epsilon', type: 'f32' },
      { name: 'bounds', type: 'vec2f' },
    ],
  };

  const CoastStruct: WgslStruct = {
    fields: [
      { name: 'decayM', type: 'f32' },
      { name: 'decayV', type: 'f32' },
      { name: 'floorFactor', type: 'f32' },
      { name: 'pad', type: 'f32' },
      { name: 'rates', type: 'struct', struct: AdamRatesStruct },
    ],
  };

  const HistoryPackedStruct: WgslStruct = {
    fields: [
      { name: 'absGradient', type: 'f32' },
      { name: 'views', type: 'u32' },
      { name: 'blend', type: 'f32' },
      { name: 'updates', type: 'u32' },
      { name: 'total', type: 'u32' },
      { name: 'high', type: 'u32' },
      { name: 'low', type: 'u32' },
      { name: 'etaX', type: 'f32' },
      { name: 'etaY', type: 'f32' },
      { name: 'etaZ', type: 'f32' },
    ],
  };

  it('matches exact WGSL sizes and field offsets across all host-shared structs', () => {
    const cam = computeWgslLayout(CameraStruct);
    expect(cam.size).toBe(80);
    expect(cam.offsets).toMatchObject({ right: 0, down: 16, forward: 32, lens: 48, size: 64, layer: 72 });

    const rig = computeWgslLayout(RigStruct);
    expect(rig.size).toBe(272);
    expect(rig.offsets).toMatchObject({ anchor: 0, partner: 80, witness: 160, sphere: 240, grid: 256, start: 264, maxDepth: 268 });

    // Verified against src/splat/training/kernels.ts and scripts/kernelverify/contracts.json
    const gaussian = computeWgslLayout({
      fields: [
        { name: 'position', type: 'vec4f' },
        { name: 'scale', type: 'vec4f' },
        { name: 'rotation', type: 'vec4f' },
        { name: 'color', type: 'vec4f' },
      ],
    });
    expect(gaussian.size).toBe(64);

    const projected = computeWgslLayout({
      fields: [
        { name: 'center', type: 'vec4f' },
        { name: 'conic', type: 'vec4f' },
        { name: 'color', type: 'vec4f' },
      ],
    });
    expect(projected.size).toBe(48);

    const moments = computeWgslLayout({
      fields: [
        { name: 'position', type: 'vec4u' },
        { name: 'scale', type: 'vec4u' },
        { name: 'rotation', type: 'vec4u' },
        { name: 'color', type: 'vec4u' },
      ],
    });
    expect(moments.size).toBe(64);

    const history = computeWgslLayout(HistoryPackedStruct);
    expect(history.align).toBe(4);
    expect(history.size).toBe(40);
    expect(history.offsets).toMatchObject({ etaX: 28, etaY: 32, etaZ: 36 });

    const coast = computeWgslLayout(CoastStruct);
    expect(coast.align).toBe(8);
    expect(coast.size).toBe(56);
    expect(coast.offsets.rates).toBe(16);

    const packedGradient = computeWgslLayout({
      fields: [
        { name: 'centerConic', type: 'vec4i' },
        { name: 'conicRgb', type: 'vec4i' },
        { name: 'peakStats', type: 'vec4i' },
        { name: 'carries', type: 'vec4i' },
      ],
    });
    expect(packedGradient.size).toBe(64);

    const bands = computeWgslLayout({ fields: [{ name: 'sh', type: 'array<vec4f,6>' }] });
    expect(bands.size).toBe(96);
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
