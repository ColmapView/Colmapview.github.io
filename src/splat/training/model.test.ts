import { loadPLYFromBuffer, SH_C0 } from 'gs-toolbox';
import { describe, expect, it, vi } from 'vitest';
import { readBlobAsArrayBuffer } from '../../parsers/plyPointCloud';
import { field, readGaussianPlyHeader } from '../loaders/readGaussianPlyHeader';
import { createGaussianPlyWriter, encodeGaussianPly, seedGaussians, seedGaussiansAsync } from './model';
import { CORE_FLOATS, GAUSSIAN_FLOATS, interleaveGaussians, mortonReorderSeeds, SH_FLOATS, shFloatsForDegree } from './seed';
import { appendBackgroundShellSeeds } from './trainingPoints';

function line(...xs: number[]) {
  return new Float32Array(xs.flatMap(x => [x, 0, 0, 0.25, 0.5, 1]));
}

describe('sparse Gaussian initialization', () => {
  it('finds the exact three neighbors across spatial partitions without reordering the cloud', () => {
    const points = Array.from({ length: 83 }, (_, i) => [
      (i * 17 % 71) / 16 - 2, (i * 13 % 41) / 8, (i % 7) / 8,
    ]);
    const seeds = new Float32Array(points.flatMap(([x, y, z]) => [x, y, z, z, 0.5, 1]));
    const params = seedGaussians(seeds, 100);
    expect(params).toHaveLength(points.length * CORE_FLOATS);
    points.forEach(([x, y, z], i) => {
      const distances = points.map(([a, b, c], j) => j === i ? Infinity : (x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2);
      distances.sort((a, b) => a - b);
      const rms = Math.sqrt((distances[0] + distances[1] + distances[2]) / 3);
      const p = i * CORE_FLOATS;
      expect([...params.subarray(p, p + 3)]).toEqual([x, y, z]);
      expect(1 / (1 + Math.exp(-params[p + 3]))).toBeCloseTo(0.1, 7);
      for (let c = 4; c < 7; c++) expect(Math.exp(params[p + c])).toBeCloseTo(rms, 6);
      expect([...params.subarray(p + 8, p + 12)]).toEqual([1, 0, 0, 0]);
      expect([...params.subarray(p + 12, p + 15)]).toEqual([z, 0.5, 1]);
    });
  });

  it('uses only available neighbors and a scene-relative scale for a singleton', () => {
    const one = Math.exp(seedGaussians(line(2), 10)[4]);
    expect(one).toBeGreaterThan(0);
    expect(Math.exp(seedGaussians(line(2), 20)[4])).toBeCloseTo(one * 2, 6);
    expect(Math.exp(seedGaussians(line(-2, 1), 100)[4])).toBeCloseTo(3, 6);
    expect(Math.exp(seedGaussians(line(0, 3, 4), 100)[4])).toBeCloseTo(Math.sqrt(12.5), 6);
  });

  it('keeps stereo footprints independent of sparse kNN even for coincident seeds', async () => {
    const radii = new Float32Array([0.025, 0.75]);
    const params = await seedGaussiansAsync(line(0, 2, 4, 6, 0, 0), 100, new AbortController().signal, radii);
    expect(Math.exp(params[4])).toBeCloseTo(Math.sqrt(56 / 3), 6);
    for (const [i, radius] of radii.entries()) {
      const p = (4 + i) * CORE_FLOATS;
      for (let c = 4; c < 7; c++) expect(Math.exp(params[p + c])).toBeCloseTo(radius, 6);
    }
  });

  it('caps isolated sparse kNN outliers and keeps coincident splats within the init scale range', () => {
    const seeds = new Float32Array(256 * 6);
    seeds[0] = 1e30;
    const params = seedGaussians(seeds, 10);
    expect(Math.exp(params[4])).toBeCloseTo(1, 5);
    for (let p = CORE_FLOATS; p < params.length; p += CORE_FLOATS) {
      expect(Math.exp(params[p + 4])).toBeGreaterThan(0);
      expect(Math.exp(params[p + 4])).toBeLessThan(0.01);
    }
  });

  it('rejects malformed input before partitioning and respects cancellation', async () => {
    expect(() => seedGaussians(line(NaN), 10)).toThrow(/non-finite/i);
    expect(() => seedGaussians(line(0), 0)).toThrow(/extent/i);
    expect(() => seedGaussians(line(0), 1, new Float32Array([0]))).toThrow(/radius/i);
    expect(() => seedGaussians(line(0), 1, new Float32Array([1, 1]))).toThrow(/radii/i);
    const controller = new AbortController();
    controller.abort();
    await expect(seedGaussiansAsync(line(1), 10, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('trained Gaussian PLY', () => {
  it('round-trips anisotropy, scalar-first rotation, unclipped DC and every SH2 channel through the viewer', async () => {
    const params = interleaveGaussians(seedGaussians(line(-2, 5), 100));
    params.set([Math.log(3), Math.log(0.25), Math.log(0.5), Math.log(2)], 3);
    params.set([1, -2, 3, -4].map(x => x / Math.sqrt(30)), 8);
    params.set([-0.25, 0.375, 1.25], 12);
    const coefficients = Array.from({ length: 24 }, (_, i) => i - 9);
    params.set(coefficients, CORE_FLOATS);
    params[GAUSSIAN_FLOATS + 3] = 40; // sigmoid rounds to 1; preserve the original logit
    const file = encodeGaussianPly(params);
    expect(file.name).toMatch(/^trained-.+\.ply$/);
    const buffer = await readBlobAsArrayBuffer(file);
    const { vertex } = await readGaussianPlyHeader(file);
    expect(vertex.stride).toBe(152);
    const logit = vertex.offset + vertex.stride + field(vertex, 'opacity').offset;
    expect(new DataView(buffer).getFloat32(logit, true)).toBe(40);
    const cloud = loadPLYFromBuffer(buffer);
    expect([...cloud.positions]).toEqual([-2, 0, 0, 5, 0, 0]);
    expect(cloud.opacities[0]).toBeCloseTo(0.75, 6);
    [0.25, 0.5, 2].forEach((scale, i) => expect(cloud.scales[i]).toBeCloseTo(scale, 6));
    for (let i = 0; i < 4; i++) expect(cloud.rotations[i]).toBeCloseTo(params[8 + i], 6);
    [-0.25, 0.375, 1.25, 0.25, 0.5, 1].forEach((rgb, i) => {
      expect(cloud.sh0[i] * SH_C0 + 0.5).toBeCloseTo(rgb, 6);
    });
    expect(cloud.shDegree).toBe(2);
    expect([...cloud.shN!]).toEqual([...coefficients, ...Array(24).fill(0)]);
  });

  it('bakes mip smoothing into the three scales without changing integrated opacity', async () => {
    const params = interleaveGaussians(seedGaussians(line(0, 1), 10));
    params.set([Math.log(3), Math.log(0.25), Math.log(0.5), Math.log(2), 0.5], 3);
    params.set([100, 0, 0, 0, 1e-9], GAUSSIAN_FLOATS + 3);
    const file = encodeGaussianPly(params);
    const buffer = await readBlobAsArrayBuffer(file);
    const cloud = loadPLYFromBuffer(buffer);
    const [x, y, z] = cloud.scales;
    expect(x).toBeCloseTo(Math.hypot(0.25, 0.5), 6);
    expect(y).toBeCloseTo(Math.hypot(0.5, 0.5), 6);
    expect(z).toBeCloseTo(Math.hypot(2, 0.5), 6);
    expect(cloud.opacities[0] * x * y * z).toBeCloseTo(0.75 * 0.25 * 0.5 * 2, 6);
    // A tiny relative volume change is lost if sigmoid is materialized first.
    const { vertex } = await readGaussianPlyHeader(file);
    const offset = vertex.offset + vertex.stride + field(vertex, 'opacity').offset;
    expect(new DataView(buffer).getFloat32(offset, true)).toBeCloseTo(-Math.log(1.5e-18), 4);
  });

  it('preserves exact record order and bytes across reused chunks and a short filtered tail', async () => {
    const core = seedGaussians(line(-4, -3, -2, -1, 0), 10);
    const bands = Float32Array.from({ length: 5 * SH_FLOATS }, (_, i) => i + 1);
    expect(SH_FLOATS).toBe(24);
    expect(GAUSSIAN_FLOATS).toBe(40);
    core.set([0, 1, -2, 0, 0, 0, 0, 1, -0, 2, -3, 4, -0.25, 0.5, 1.25], 4 * CORE_FLOATS);
    for (let k = 0; k < 8; k++) bands.set([k, k + 8, k + 16], 4 * SH_FLOATS + k * 3);
    const params = interleaveGaussians(core, bands);

    const writer = createGaussianPlyWriter('planar');
    const chunk = new Float32Array(2 * GAUSSIAN_FLOATS);
    function read(start: number, rows: number) {
      chunk.fill(NaN);
      chunk.set(core.subarray(start * CORE_FLOATS, (start + rows) * CORE_FLOATS));
      chunk.set(bands.subarray(start * SH_FLOATS, (start + rows) * SH_FLOATS), rows * CORE_FLOATS);
      return chunk.subarray(0, rows * GAUSSIAN_FLOATS);
    }
    writer.append(read(0, 2));
    writer.append(read(2, 2));
    const file = writer.finish(read(4, 1));
    const bytes = await readBlobAsArrayBuffer(file);
    const { vertex } = await readGaussianPlyHeader(file);
    expect(vertex.count).toBe(5);
    expect(new Uint8Array(bytes)).toEqual(new Uint8Array(await readBlobAsArrayBuffer(encodeGaussianPly(params))));

    // Unit variance and unit filter give sqrt(2) scales, alpha = 1/(4*sqrt(2)).
    const scale = Math.log(Math.SQRT2);
    const fields = [
      0, 1, -2, -0.75 / SH_C0, 0, 0.75 / SH_C0, ...Array.from({ length: 24 }, (_, k) => k),
      -Math.log(4 * Math.SQRT2 - 1), scale, scale, scale, -0, 2, -3, 4,
    ];
    const expected = new DataView(new ArrayBuffer(fields.length * 4));
    fields.forEach((value, i) => expected.setFloat32(i * 4, value, true));
    expect(new Uint8Array(bytes, vertex.offset + 4 * vertex.stride)).toEqual(new Uint8Array(expected.buffer));
  });

  it('rejects an invalid final record rather than returning a partial PLY', () => {
    const params = interleaveGaussians(seedGaussians(line(0), 5));
    const writer = createGaussianPlyWriter();
    writer.append(params);
    params.fill(0, 8, 12);
    expect(() => writer.finish(params)).toThrow(/zero Gaussian quaternion/);
  });

  it('refuses incomplete records or non-finite trained coefficients instead of exporting a broken model', () => {
    const params = interleaveGaussians(seedGaussians(line(0), 5));
    expect(() => encodeGaussianPly(params.subarray(0, -1))).toThrow(/complete/i);
    params[7] = NaN;
    expect(() => encodeGaussianPly(params)).toThrow(/non-finite/i);
    params[7] = 0;
    params[39] = NaN;
    expect(() => encodeGaussianPly(params)).toThrow(/non-finite/i);
  });

  it('bakes mip filters symmetrically without overflow for extreme negative log scales (x = -400)', async () => {
    const params = interleaveGaussians(seedGaussians(line(0), 10));
    params.set([0, -400, -400, -400, 0.5], 3);
    const file = encodeGaussianPly(params);
    const buffer = await readBlobAsArrayBuffer(file);
    const cloud = loadPLYFromBuffer(buffer);
    expect(Number.isFinite(cloud.opacities[0])).toBe(true);
    for (let c = 0; c < 3; c++) {
      expect(cloud.scales[c]).toBeCloseTo(0.5, 6);
    }
  });

  it('clamps stereoRadii upper bound to extent * 0.5 and keeps minRadius scale-invariant', () => {
    const tiny = seedGaussians(line(0, 0), 1e-4, new Float32Array([1e-12]));
    expect(Math.exp(tiny[4])).toBeCloseTo(1e-6, 10); // singleton uses extent * 0.01
    expect(Math.exp(tiny[CORE_FLOATS + 4])).toBeCloseTo(1e-10, 14);
    const huge = seedGaussians(line(0, 1), 10, new Float32Array([1e6]));
    expect(Math.exp(huge[CORE_FLOATS + 4])).toBeCloseTo(5, 4);
  });

  it('computes folded XYZ bounds accurately inside encodeChunk', async () => {
    const core = seedGaussians(line(-5, 2, 11), 10);
    core[1] = -3; core[2] = 4;
    core[CORE_FLOATS + 1] = 7; core[CORE_FLOATS + 2] = -2;
    const bands = new Float32Array(3 * SH_FLOATS);
    const planar = new Float32Array(3 * GAUSSIAN_FLOATS);
    planar.set(core, 0);
    planar.set(bands, 3 * CORE_FLOATS);
    const writer = createGaussianPlyWriter('planar');
    const { blob, bounds } = writer.encodeChunk(planar, true);
    expect(blob.size).toBe(3 * 152);
    expect(bounds).toEqual([-5, -3, -2, 11, 7, 4]);
  });

  it('guards BVH midpoint split against degenerate partitions with extreme outlier magnitudes', () => {
    const seeds = new Float32Array(40 * 6);
    for (let i = 0; i < 39; i++) {
      seeds[i * 6] = 1e12;
      seeds[i * 6 + 1] = i * 1e-6;
    }
    seeds[39 * 6] = -1e12;
    const params = seedGaussians(seeds, 10);
    expect(params).toHaveLength(40 * CORE_FLOATS);
    expect(Number.isFinite(params[4])).toBe(true);
  });

  it.each([
    [0, 56, 0, 'interleaved'],
    [0, 56, 0, 'planar'],
    [1, 92, 9, 'interleaved'],
    [1, 92, 9, 'planar'],
    [2, 152, 24, 'interleaved'],
    [2, 152, 24, 'planar'],
    [3, 236, 45, 'interleaved'],
    [3, 236, 45, 'planar'],
  ] as const)('writes valid headers, exact %i-degree stride (%i B/splat), SH packing and round-trip (%s)', async (shDegree, expectedStride, shFloats, order) => {
    const core = seedGaussians(line(-2, 5), 100);
    core.set([Math.log(3), Math.log(0.25), Math.log(0.5), Math.log(2)], 3);
    core.set([1, -2, 3, -4].map(x => x / Math.sqrt(30)), 8);
    core.set([-0.25, 0.375, 1.25], 12);

    const bandPlaneFloats = shFloatsForDegree(shDegree);
    const rowFloats = CORE_FLOATS + bandPlaneFloats;
    const bands = new Float32Array(2 * bandPlaneFloats);
    // Pack distinct values per (coefficient, channel) so channel transposition errors fail immediately.
    const coeffs = shDegree === 0 ? 0 : (shDegree + 1) ** 2 - 1;
    for (let k = 0; k < coeffs; k++) {
      bands[k * 3] = 10 + k;
      bands[k * 3 + 1] = 20 + k;
      bands[k * 3 + 2] = 30 + k;
      bands[bandPlaneFloats + k * 3] = -(1 + k) * 0.5;
      bands[bandPlaneFloats + k * 3 + 1] = -(2 + k) * 0.5;
      bands[bandPlaneFloats + k * 3 + 2] = -(3 + k) * 0.5;
    }

    let input: Float32Array;
    if (order === 'interleaved') {
      input = interleaveGaussians(core, bands, shDegree);
    } else if (shDegree === 0) {
      // Compact planar SH0 input omits the unused bands plane.
      input = core;
    } else {
      input = new Float32Array(2 * rowFloats);
      input.set(core, 0);
      input.set(bands, 2 * CORE_FLOATS);
    }

    const writer = createGaussianPlyWriter(order, shDegree);
    const file = writer.finish(input);
    const buffer = await readBlobAsArrayBuffer(file);
    const { vertex } = await readGaussianPlyHeader(file);

    expect(vertex.count).toBe(2);
    expect(vertex.stride).toBe(expectedStride);
    expect(buffer.byteLength - vertex.offset).toBe(2 * expectedStride);

    // Verify exact channel-grouped f_rest_* bytes in the raw binary PLY payload.
    const view = new DataView(buffer, vertex.offset, expectedStride);
    if (shFloats > 0) {
      const restOffset = field(vertex, 'f_rest_0').offset;
      for (let c = 0; c < 3; c++) {
        for (let k = 0; k < coeffs; k++) {
          const expected = (c + 1) * 10 + k;
          expect(view.getFloat32(restOffset + (c * coeffs + k) * 4, true)).toBe(expected);
        }
      }
    }

    const cloud = loadPLYFromBuffer(buffer);
    expect([...cloud.positions]).toEqual([-2, 0, 0, 5, 0, 0]);
    expect(cloud.opacities[0]).toBeCloseTo(0.75, 6);
    [0.25, 0.5, 2].forEach((scale, i) => expect(cloud.scales[i]).toBeCloseTo(scale, 6));
    for (let i = 0; i < 4; i++) expect(cloud.rotations[i]).toBeCloseTo(core[8 + i], 6);
    [-0.25, 0.375, 1.25, 0.25, 0.5, 1].forEach((rgb, i) => {
      expect(cloud.sh0[i] * SH_C0 + 0.5).toBeCloseTo(rgb, 6);
    });
    expect(cloud.shDegree).toBe(shDegree);
    if (shDegree === 0) {
      expect(cloud.shN).toBeUndefined();
    } else {
      const expectedFirst = Array.from(bands.subarray(0, shFloats));
      const expectedSecond = Array.from(bands.subarray(bandPlaneFloats, bandPlaneFloats + shFloats));
      expect([...cloud.shN!]).toEqual([...expectedFirst, ...expectedSecond]);
    }
  });
});

describe('multi-view background shell seeding', () => {
  const makeView = (r: number, g: number, b: number, tx = 0) => {
    const width = 4, height = 4;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = 255;
    }
    const camera = new Float32Array([
      1, 0, 0, tx,
      0, 1, 0, 0,
      0, 0, 1, 0,
      2, 2, 2, 2,
    ]);
    return { width, height, camera, rgba };
  };

  it('is a no-op for fewer than 4 views, fewer than 200 steps, or bounded scenes', () => {
    const base = { seeds: line(0, 1), extent: 2, views: [makeView(100, 150, 200), makeView(100, 150, 200), makeView(100, 150, 200)] };
    expect(appendBackgroundShellSeeds(base, 1000)).toBe(base);
    const fourViews = { ...base, views: [...base.views, makeView(100, 150, 200)] };
    expect(appendBackgroundShellSeeds(fourViews, 199)).toBe(fourViews);
    expect(appendBackgroundShellSeeds(fourViews, 1000, 100)).toBe(fourViews);
    // Bounded scene (p99 < 2.8 * extent) skips the sky dome entirely.
    expect(appendBackgroundShellSeeds(fourViews, 1000)).toBe(fourViews);
  });

  it('appends 3072 dome seeds for unbounded scenes with alpha=0.85, projects visible RGB, and fills unseen directions', () => {
    const base = {
      seeds: line(0, 6, 7),
      stereoRadii: new Float32Array([0.25]),
      extent: 2,
      views: [makeView(200, 100, 50, 0), makeView(200, 100, 50, 0.5), makeView(200, 100, 50, -0.5), makeView(200, 100, 50, 1)],
    };
    const augmented = appendBackgroundShellSeeds(base, 1000);
    expect(augmented).not.toBe(base);
    expect(base.seeds).toHaveLength(18);
    expect(base.stereoRadii).toHaveLength(1);
    expect(augmented.shellCount).toBe(3072);
    expect(augmented.seeds).toHaveLength((3 + 3072) * 6);
    expect(augmented.stereoRadii).toHaveLength(1 + 3072);
    expect(augmented.stereoRadii![0]).toBe(0.25);

    const domeSigma = augmented.stereoRadii![1];
    expect(domeSigma).toBeGreaterThan(0);
    for (let k = 0; k < 3072; k++) {
      const o = (3 + k) * 6;
      const dist = Math.hypot(augmented.seeds[o] - (-0.25), augmented.seeds[o + 1], augmented.seeds[o + 2]);
      expect(dist).toBeGreaterThanOrEqual(8 * base.extent - 1e-4);
      expect(augmented.seeds[o + 3]).toBeCloseTo(200 / 255, 2);
      expect(augmented.seeds[o + 4]).toBeCloseTo(100 / 255, 2);
      expect(augmented.seeds[o + 5]).toBeCloseTo(50 / 255, 2);
      expect(augmented.stereoRadii![1 + k]).toBe(domeSigma);
    }

    const params = seedGaussians(augmented.seeds, augmented.extent, augmented.stereoRadii, [-0.25, 0, 0], augmented.shellCount);
    expect(params).toHaveLength((3 + 3072) * CORE_FLOATS);
    // Existing sparse points and stereo seeds stay at alpha=0.1; shell seeds start at alpha=0.85.
    expect(1 / (1 + Math.exp(-params[3]))).toBeCloseTo(0.1, 6);
    expect(1 / (1 + Math.exp(-params[2 * CORE_FLOATS + 3]))).toBeCloseTo(0.1, 6);
    expect(1 / (1 + Math.exp(-params[3 * CORE_FLOATS + 3]))).toBeCloseTo(0.85, 6);
    expect(Math.exp(params[2 * CORE_FLOATS + 4])).toBeCloseTo(0.25, 5);
    expect(Math.exp(params[3 * CORE_FLOATS + 4])).toBeCloseTo(domeSigma, 4);
  });

  it('prefers unoccluded rays (valid day or night) using per-channel median color', () => {
    const viewWithFg = makeView(15, 25, 10, 0);
    // Shift clear cameras so only view 0 is occluded by the foreground points along x=0.
    const clear1 = makeView(240, 242, 250, 4);
    const clear2 = makeView(244, 244, 248, -4);
    const clear3 = makeView(242, 246, 252, 3);
    const base = {
      seeds: new Float32Array([
        0, 0, 2, 0.1, 0.1, 0.1,
        0, 0, 7, 0.5, 0.5, 0.5,
        0, 0, 7.5, 0.5, 0.5, 0.5,
      ]),
      extent: 2,
      views: [viewWithFg, clear1, clear2, clear3],
    };
    const augmented = appendBackgroundShellSeeds(base, 1000);
    // Pick the dome seed closest to the occluded forward ray (x=0, y=0, z>0).
    let bestOffset = 3 * 6;
    let bestErr = Infinity;
    for (let k = 0; k < 3072; k++) {
      const o = (3 + k) * 6;
      const sx = augmented.seeds[o];
      const sy = augmented.seeds[o + 1];
      const sz = augmented.seeds[o + 2];
      if (sz <= 0) continue;
      const err = sx * sx + sy * sy;
      if (err < bestErr) {
        bestErr = err;
        bestOffset = o;
      }
    }
    expect(augmented.seeds[bestOffset + 3]).toBeCloseTo(242 / 255, 2);
    expect(augmented.seeds[bestOffset + 4]).toBeCloseTo(244 / 255, 2);
    expect(augmented.seeds[bestOffset + 5]).toBeCloseTo(250 / 255, 2);
  });

  it('enforces mobile 250k ceiling even when maxGaussians is 0 (Auto)', ({ onTestFinished }) => {
    vi.stubGlobal('navigator', { userAgent: 'iPhone OS 26_0 Mobile' });
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const baseCount = 248_000; // 248_000 + 3072 > 250_000 mobile ceiling
    const seeds = new Float32Array(baseCount * 6);
    for (let i = 0; i < baseCount; i++) {
      seeds[i * 6 + 2] = i < 10 ? 20 : 2;
    }
    const views = [0, 0.5, -0.5, 1].map(tx => makeView(200, 100, 50, tx));
    const data = { seeds, extent: 2, views };
    expect(appendBackgroundShellSeeds(data, 1000, 0)).toBe(data);
  });

  it('reorders sparse and stereo seeds with 3-pass radix Morton sort while preserving shell tail', () => {
    // 4 sparse, 3 stereo non-shell, 2 shell tail.
    const seeds = new Float32Array([
      10, 10, 10, 0.1, 0, 0,
      0, 0, 0, 0.2, 0, 0,
      5, 5, 5, 0.3, 0, 0,
      0, 0, 1, 0.4, 0, 0,
      // Stereo non-shell
      9, 9, 9, 0.5, 0, 0,
      1, 1, 1, 0.6, 0, 0,
      4, 4, 4, 0.7, 0, 0,
      // Shell tail (must stay untouched at end)
      100, 0, 0, 0.8, 0, 0,
      -100, 0, 0, 0.9, 0, 0,
    ]);
    const stereoRadii = new Float32Array([0.9, 0.1, 0.4, 7.0, 8.0]);
    const reordered = mortonReorderSeeds(seeds, stereoRadii, 2);
    // First sparse point must be origin (0,0,0), last sparse point must be (10,10,10).
    expect([...reordered.seeds.subarray(0, 3)]).toEqual([0, 0, 0]);
    expect([...reordered.seeds.subarray(3 * 6, 3 * 6 + 3)]).toEqual([10, 10, 10]);
    // Stereo non-shell sorted by Morton code, keeping radii paired.
    expect([...reordered.stereoRadii!.subarray(0, 3)]).toEqual([0.1, 0.4, 0.9].map(Math.fround));
    // Shell tail preserved identically.
    expect([...reordered.seeds.subarray(7 * 6, 7 * 6 + 3)]).toEqual([100, 0, 0]);
    expect([...reordered.seeds.subarray(8 * 6, 8 * 6 + 3)]).toEqual([-100, 0, 0]);
    expect([...reordered.stereoRadii!.subarray(3, 5)]).toEqual([7.0, 8.0]);
  });
});
