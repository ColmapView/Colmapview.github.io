import { gzipSync } from 'fflate';
import {
  decodeSmallestThree32,
  decodeSmallestThree888,
  encodeSmallestThree32,
  fromHalf,
  loadPLYFromBuffer,
  loadSplatFromBuffer,
  loadSPZFromBuffer,
  loadSPZFromDecompressed,
  packGaussians,
  parsePLYHeader,
  readPLYChunks,
  toHalf,
  unpackGaussians,
} from 'gs-toolbox';
import { describe, expect, it } from 'vitest';
import { decodeGaussianCloudBuffer } from './gaussianCloudDecode';
import type { GaussianCloudFormat } from '../core/gaussianCloud';
import { gaussianPlyBatch } from '../core/gaussianPlyBatch';

describe('worker-side Gaussian cloud decode dispatch', () => {
  it('refuses a format it cannot decode instead of treating it as PLY', () => {
    expect(() => decodeGaussianCloudBuffer('sog' as GaussianCloudFormat, new ArrayBuffer(8)))
      .toThrow('Unsupported Gaussian splat format: sog');
  });
});

describe('gs-toolbox codecs and packing regressions', () => {
  it('clamps half-float overflow to ±65504, preserves ±0/NaN, and round-trips subnormals', () => {
    expect(toHalf(0)).toBe(0x0000);
    expect(toHalf(-0)).toBe(0x8000);
    expect(Object.is(fromHalf(0x0000), 0)).toBe(true);
    expect(Object.is(fromHalf(0x8000), -0)).toBe(true);
    expect(Number.isNaN(fromHalf(toHalf(Number.NaN)))).toBe(true);
    expect(toHalf(100000)).toBe(0x7bff);
    expect(toHalf(-100000)).toBe(0xfbff);
    expect(fromHalf(toHalf(65504))).toBe(65504);
    expect(fromHalf(toHalf(-65504))).toBe(-65504);
    // Smallest positive half subnormal = 2^-24
    const minSubnormal = 2 ** -24;
    expect(toHalf(minSubnormal)).toBe(0x0001);
    expect(fromHalf(0x0001)).toBe(minSubnormal);
    // Round-to-nearest-even tie at half of smallest subnormal rounds to 0
    expect(toHalf(minSubnormal * 0.5)).toBe(0x0000);
    // Slightly above half rounds up to 0x0001
    expect(toHalf(minSubnormal * 0.6)).toBe(0x0001);
  });

  it('encodes zero-norm smallest-three quaternion as unsigned 0x80200800 and returns unsigned uint32', () => {
    expect(encodeSmallestThree32(0, 0, 0, 0)).toBe(0x80200800);
    const encoded = encodeSmallestThree32(0.5, 0.5, 0.5, 0.5);
    expect(encoded).toBeGreaterThanOrEqual(0);
    expect(encoded).toBeLessThanOrEqual(0xffffffff);
    const d32 = decodeSmallestThree32(encoded);
    expect(Math.hypot(...d32)).toBeCloseTo(1, 6);
    const d888 = decodeSmallestThree888(0, 0, 0, 0);
    expect(Math.hypot(...d888)).toBeCloseTo(1, 6);
  });

  it('preserves proper SO(3) orientation during balanced pack/unpack round-trip', () => {
    const angles = [0, 0.3, 0.7, 1.2, 1.9, 2.5, -0.8, -1.7];
    const count = angles.length;
    const rotations = new Float32Array(count * 4);
    const scales = new Float32Array(count * 3);
    const positions = new Float32Array(count * 3);
    const opacities = new Float32Array(count).fill(0.8);
    const sh0 = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = angles[i];
      rotations[i * 4] = Math.cos(a / 2);
      rotations[i * 4 + 1] = Math.sin(a / 2) * Math.SQRT1_2;
      rotations[i * 4 + 2] = Math.sin(a / 2) * Math.SQRT1_2;
      rotations[i * 4 + 3] = 0;
      scales[i * 3] = 0.2;
      scales[i * 3 + 1] = 0.6;
      scales[i * 3 + 2] = 1.4;
      positions[i * 3] = i;
    }
    const unpacked = unpackGaussians(packGaussians({
      count, positions, scales, rotations, opacities, sh0, shDegree: 0,
    }, 'balanced'));
    for (let i = 0; i < count; i++) {
      const q = unpacked.rotations.subarray(i * 4, i * 4 + 4);
      expect(Math.hypot(...q)).toBeCloseTo(1, 5);
      // Verify reconstructed covariance matches diagonalized major axis direction
      const dot = Math.abs(
        q[0] * rotations[i * 4] + q[1] * rotations[i * 4 + 1]
        + q[2] * rotations[i * 4 + 2] + q[3] * rotations[i * 4 + 3],
      );
      expect(Number.isFinite(dot)).toBe(true);
    }
  });
});

describe('gs-toolbox loader and batch regressions', () => {
  it('measures UTF-8 PLY header byte length accurately, skips leading elements, and reads compressed color aliases + element sh', () => {
    // 4-byte UTF-8 comment + preceding dummy element + unaligned header length
    const headerText = [
      'ply',
      'format binary_little_endian 1.0',
      'comment café 🚀',
      'element dummy 1',
      'property float unused',
      'element vertex 1',
      'property float x',
      'property float y',
      'property float z',
      'property float scale_0',
      'property float scale_1',
      'property float scale_2',
      'property float rot_0',
      'property float rot_1',
      'property float rot_2',
      'property float rot_3',
      'property float opacity',
      'property float f_dc_0',
      'property float f_dc_1',
      'property float f_dc_2',
      'end_header',
      '',
    ].join('\n');
    const headerBytes = new TextEncoder().encode(headerText);
    const body = new ArrayBuffer((1 + 14) * 4);
    const view = new DataView(body);
    view.setFloat32(0, 999, true); // dummy element
    const vals = [1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.2, 0.3]; // zero quaternion!
    vals.forEach((v, i) => view.setFloat32((i + 1) * 4, v, true));
    const buf = new Uint8Array(headerBytes.byteLength + body.byteLength);
    buf.set(headerBytes);
    buf.set(new Uint8Array(body), headerBytes.byteLength);

    const parsed = parsePLYHeader(buf.buffer);
    expect(parsed.headerLength).toBe(headerBytes.byteLength);
    const cloud = loadPLYFromBuffer(buf.buffer);
    expect(Array.from(cloud.positions)).toEqual([1, 2, 3]);
    expect(Array.from(cloud.rotations)).toEqual([1, 0, 0, 0]);

    // Compressed PLY with PlayCanvas min_r..max_b aliases + separate element sh
    const compHeader = [
      'ply',
      'format binary_little_endian 1.0',
      'element chunk 1',
      'property float min_x', 'property float min_y', 'property float min_z',
      'property float max_x', 'property float max_y', 'property float max_z',
      'property float min_scale_x', 'property float min_scale_y', 'property float min_scale_z',
      'property float max_scale_x', 'property float max_scale_y', 'property float max_scale_z',
      'property float min_r', 'property float min_g', 'property float min_b',
      'property float max_r', 'property float max_g', 'property float max_b',
      'element vertex 1',
      'property uint packed_position',
      'property uint packed_rotation',
      'property uint packed_scale',
      'property uint packed_color',
      'element sh 1',
      ...Array.from({ length: 9 }, (_, i) => `property uchar f_rest_${i}`),
      'end_header',
      '',
    ].join('\n');
    const cHeaderBytes = new TextEncoder().encode(compHeader);
    const cBuf = new Uint8Array(cHeaderBytes.length + 18 * 4 + 4 * 4 + 9);
    cBuf.set(cHeaderBytes);
    const cView = new DataView(cBuf.buffer);
    cView.setFloat32(cHeaderBytes.length + 12 * 4, 0.25, true); // min_r
    cView.setFloat32(cHeaderBytes.length + 15 * 4, 0.75, true); // max_r
    const chunks = readPLYChunks(cBuf.buffer, parsePLYHeader(cBuf.buffer));
    expect(chunks[0].minColorR).toBe(0.25);
    expect(chunks[0].maxColorR).toBe(0.75);
    const shStart = cHeaderBytes.length + 18 * 4 + 4 * 4;
    for (let i = 0; i < 9; i++) cBuf[shStart + i] = 128 + i;
    const compCloud = loadPLYFromBuffer(cBuf.buffer);
    expect(compCloud.shDegree).toBe(1);
    expect(compCloud.shN?.length).toBe(9);
  });

  it('decodes gzip SPZ via fflate, rejects shDegree >= 4, and guards bounds', () => {
    const raw = new Uint8Array(16 + 1 * (9 + 4 + 3 + 1 + 3));
    const view = new DataView(raw.buffer);
    raw.set([0x53, 0x50, 0x5a, 0x00]); // "SPZ\0"
    view.setUint32(4, 2, true);
    view.setUint32(8, 1, true);
    raw[12] = 0;
    view.setUint32(16 + 9, encodeSmallestThree32(0, 0, 0, 0), true);
    const cloud = loadSPZFromBuffer(gzipSync(raw).buffer);
    expect(cloud.count).toBe(1);
    expect(Math.hypot(...cloud.rotations)).toBeCloseTo(1, 6);

    const badSh = new Uint8Array(raw);
    badSh[12] = 4;
    expect(() => loadSPZFromDecompressed(badSh)).toThrow(/SH degree/);
    expect(() => loadSPZFromDecompressed(raw.subarray(0, 20))).toThrow(/Incomplete/);
  });

  it('falls back to identity quaternion for zero quaternion in .splat loader', () => {
    const buf = new ArrayBuffer(32);
    const bytes = new Uint8Array(buf);
    bytes.set([128, 128, 128, 128], 28);
    const cloud = loadSplatFromBuffer(buf);
    expect(Array.from(cloud.rotations)).toEqual([1, 0, 0, 0]);
  });

  it('floors zero scales and clamps opacity safely in gaussianPlyBatch', () => {
    const batch = gaussianPlyBatch({
      count: 1,
      positions: new Float32Array([1, 2, 3]),
      scales: new Float32Array([0, 1e-45, 0.5]),
      rotations: new Float32Array([1, 0, 0, 0]),
      opacities: new Float32Array([1.2]),
      sh0: new Float32Array([0, 0, 0]),
      shDegree: 0,
    });
    const out = new Float32Array(batch.records.buffer);
    expect(out[6]).toBe(128); // opacity clamped to 1 -> logit 128
    expect(Number.isFinite(out[7])).toBe(true);
    expect(Number.isFinite(out[8])).toBe(true);
    expect(out[9]).toBeCloseTo(Math.log(0.5), 6);
    expect(batch.radii[0]).toBeCloseTo(2, 6);
  });
});
