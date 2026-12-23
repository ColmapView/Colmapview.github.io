import { File as NodeFile } from 'node:buffer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeImagesBinary, writePoints3DBinary } from '../parsers/colmapBinaryWriters';
import { computeImageStats } from '../parsers/imageStats';
import { indexImageFile } from '../parsers/lazyImageFile';
import { assertObservationIntegrity, checkReconstructionObservations } from '../parsers/observationIntegrity';
import { buildImage, buildPoint2D, buildPoint3D, buildReconstruction } from '../test/builders/colmapBuilders';
import { stubSpatialStorage } from '../test/spatialStorage';
import type { Image, Point3D } from '../types/colmap';
import { computeHistogramFromMap } from '../utils/histogram';
import { createIdentityEuler } from '../utils/sim3dTransforms';
import type { PagedModel } from './pagedReconstruction';
import { analyzePoints, pagedConnections, pagedHistogram, resolveObservationPage } from './pointStats';
import { MAX_PREVIEW_POINTS } from './policy';
import { previewOrdinal } from './previewOrdinal';
import { FEATURES_PER_WINDOW } from './trackWindows';

const File = NodeFile as unknown as typeof globalThis.File;
const high = 2n ** 63n + 17n;

async function scene(images: Image[], points: Point3D[], deleted = new Set<number>()): Promise<PagedModel> {
  const original = buildReconstruction({ images, points3D: points });
  const file = new File([writePoints3DBinary(original.points3D!)], 'points3D.bin');
  const imagesFile = new File([writeImagesBinary(original.images)], 'images.bin');
  const indexed = await indexImageFile(imagesFile);
  const retained = [...indexed.images.values()].filter(image => !deleted.has(image.imageId));
  return {
    file, imagesFile, ranges: indexed.ranges, data: buildReconstruction({ images: retained }),
    transforms: [], deleted, count: points.length, signal: new AbortController().signal,
  };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('paged reconstruction statistics', () => {
  it('keeps original sparse IDs, double positions and chronological transforms while trimming deleted tracks only', async () => {
    const images = [
      buildImage({ imageId: 7, points2D: [buildPoint2D({ point3DId: high }), buildPoint2D({ point3DId: high })] }),
      buildImage({ imageId: 42, points2D: [buildPoint2D({ point3DId: high })] }),
      buildImage({ imageId: 99, points2D: [buildPoint2D({ point3DId: 11n })] }),
    ];
    const points = [
      buildPoint3D({ point3DId: 11n, xyz: [-1, 4, 0], error: -1, track: [{ imageId: 99, point2DIdx: 0 }] }),
      buildPoint3D({ point3DId: high, xyz: [Math.PI, 0, 1], rgb: [0, 123, 255], error: 0.25,
        track: [{ imageId: 7, point2DIdx: 0 }, { imageId: 42, point2DIdx: 0 }, { imageId: 7, point2DIdx: 1 }] }),
    ];
    const model = await scene(images, points, new Set([99]));
    model.transforms = [{ ...createIdentityEuler(), translationX: 3 }, { ...createIdentityEuler(), scale: 2, translationY: -1 }];
    const preview = await analyzePoints(model);
    const expected = new Map(points.map(point => [point.point3DId, { ...point, track: point.track.filter(t => t.imageId !== 99) }]));
    const stats = computeImageStats(model.data.images, expected);
    expect(model.data.observationIntegrity).toMatchObject({ status: 'valid', checkedObservations: 3, checkedTracks: 3 });
    expect(model.data.globalStats).toEqual(stats.globalStats);
    expect(model.data.imageStats).toEqual(stats.imageStats);
    expect(model.data.connectedImagesIndex).toEqual(stats.connectedImagesIndex);
    expect(model.data.imageToPoint3DIds).toEqual(stats.imageToPoint3DIds);
    expect([...preview.point3DIds]).toEqual([11n, high]);
    expect([...preview.trackLengths]).toEqual([0, 3]);
    expect([...preview.precisePositions]).toEqual([4, 7, 0, 2 * (Math.PI + 3), -1, 2]);
    expect(preview.positions).toEqual(new Float32Array(preview.precisePositions));
    expect([...preview.colors]).toEqual([1, 1, 1, 0, Math.fround(123 / 255), 1]);
    expect(preview.boundingBox).toEqual({ minX: 4, maxX: 2 * (Math.PI + 3), minY: -1, maxY: 7, minZ: 0, maxZ: 2 });
    for (const type of ['error', 'trackLength'] as const) {
      expect(await pagedHistogram(model, type)).toEqual(computeHistogramFromMap(expected, type));
    }
  });

  it('completes GLOMAP links only in the requested page and ignores untracked nonfinite coordinates', async () => {
    const image = buildImage({ points2D: [buildPoint2D({ xy: [NaN, Infinity] }), buildPoint2D(), buildPoint2D(), buildPoint2D()] });
    const model = await scene([image], [buildPoint3D({ point3DId: high, track: [{ imageId: 1, point2DIdx: 2 }] })]);
    await analyzePoints(model);
    expect(model.data.observationIntegrity?.status).toBe('valid');
    const page = [buildPoint2D(), buildPoint2D()];
    await resolveObservationPage(model, 1, 1, page);
    expect(page.map(p => p.point3DId)).toEqual([-1n, high]);
    const tail = [buildPoint2D()];
    await resolveObservationPage(model, 1, 3, tail);
    expect(tail[0].point3DId).toBe(-1n);
    const offset = model.ranges.get(1)!.offset + 2 * 24 + 16;
    const source = new DataView(await model.imagesFile.slice(offset, offset + 8).arrayBuffer());
    expect(source.getBigInt64(0, true)).toBe(-1n);
  });

  it('counts every invalid edge in both directions, keeps geometry and blocks matching and native export', async () => {
    const images = [buildImage({ imageId: 7, points2D: [
      buildPoint2D({ point3DId: high }), buildPoint2D({ point3DId: 17n }), buildPoint2D({ xy: [Infinity, 2] }),
    ] })];
    const points = [
      buildPoint3D({ point3DId: high, track: [{ imageId: 7, point2DIdx: 0 }, { imageId: 7, point2DIdx: 2 }] }),
      buildPoint3D({ point3DId: 17n, track: [{ imageId: 7, point2DIdx: 0 }, { imageId: 7, point2DIdx: 3 }, { imageId: 80, point2DIdx: 1 }] }),
    ];
    const model = await scene(images, points);
    const preview = await analyzePoints(model);
    const expected = checkReconstructionObservations(buildReconstruction({ images, points3D: points }));
    expect(model.data.observationIntegrity).toMatchObject({ status: 'invalid', checkedTracks: 5, checkedObservations: 3, issues: expected.issues });
    expect([...preview.point3DIds]).toEqual([17n, high]);
    expect(model.data.connectedImagesIndex.size).toBe(0);
    expect(model.data.imageToPoint3DIds.size).toBe(0);
    expect(await pagedConnections(model, 7)).toEqual(new Map());
    expect(() => assertObservationIntegrity(model.data.observationIntegrity!)).toThrow('inconsistent');
  });

  it('never completes a track with the reserved unmatched uint64 ID', async () => {
    const model = await scene([buildImage({ points2D: [buildPoint2D()] })], [
      buildPoint3D({ point3DId: 0xffffffffffffffffn, track: [{ imageId: 1, point2DIdx: 0 }] }),
    ]);
    await analyzePoints(model);
    expect(model.data.observationIntegrity).toMatchObject({ status: 'invalid', issues: { conflictingPoint: 1 } });
  });

  it('distinguishes unreadable source observations from a cancelled analysis', async () => {
    const model = await scene([buildImage({ points2D: [buildPoint2D()] })], []);
    model.imagesFile = new File([], 'images.bin');
    const preview = await analyzePoints(model);
    expect(preview.boundingBox).toBeNull();
    expect(model.data.observationIntegrity?.status).toBe('unavailable');
    expect(() => assertObservationIntegrity(model.data.observationIntegrity!)).toThrow('could not be verified');
    const controller = new AbortController();
    controller.abort();
    await expect(analyzePoints({ ...model, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it.each([2e38, -2e38])('rejects a transformed coordinate outside Float32 before publishing geometry (%s)', async x => {
    const model = await scene([buildImage()], [buildPoint3D({ xyz: [x, 0, 0] })]);
    model.transforms = [{ ...createIdentityEuler(), scale: 2 }];
    await expect(analyzePoints(model)).rejects.toThrow('Float32 rendering range');
  });

  it('keeps both ID words and distinct feature markers across a single large image', async () => {
    const count = FEATURES_PER_WINDOW + 1;
    const model = await scene([buildImage()], [buildPoint3D({ point3DId: high, track: [
      { imageId: 1, point2DIdx: 0 }, { imageId: 1, point2DIdx: count - 1 },
    ] })]);
    const first = new DataView(new ArrayBuffer(24)), last = new DataView(new ArrayBuffer(24));
    first.setBigUint64(16, high, true);
    last.setBigUint64(16, 17n, true);
    // Reuse one block of unassociated features rather than building the pose file in memory.
    const block = new File([new Uint8Array(24 * 65536).fill(0xff)], 'block');
    const middle = new File(new Array<File>(Math.ceil(count / 65536)).fill(block), 'unassigned');
    model.imagesFile = new File([first.buffer, middle.slice(0, 24 * (count - 2)), last.buffer], 'images.bin');
    model.data.images.get(1)!.numPoints2D = count;
    model.ranges.set(1, { offset: 0, count });
    await analyzePoints(model);
    expect(model.data.observationIntegrity).toMatchObject({
      status: 'invalid', checkedTracks: 2, checkedObservations: count,
      issues: { conflictingPoint: 1, duplicateTrack: 0, missingTrack: 0, nonfiniteTrackedXY: 0 },
    });
    expect(model.data.observationIntegrity?.example).toContain(`1:${count - 1}`);
  });

  it('uses exact linear-time lazy rows for a merged track with millions of directed pairs', async () => {
    const copies = 4096;
    const images = [
      buildImage({ imageId: 7, points2D: Array.from({ length: copies }, () => buildPoint2D()) }),
      buildImage({ imageId: 42, points2D: [buildPoint2D()] }),
      buildImage({ imageId: 91, points2D: [buildPoint2D()] }),
    ];
    const track = Array.from({ length: copies }, (_, point2DIdx) => ({ imageId: 7, point2DIdx }));
    track.push({ imageId: 42, point2DIdx: 0 }, { imageId: 91, point2DIdx: 0 });
    const model = await scene(images, [buildPoint3D({ point3DId: high, track })]);
    await analyzePoints(model);
    expect(model.data.imageStats.get(7)).toMatchObject({ numPoints3D: copies, covisibleCount: -1 });
    expect(model.data.connectedImagesIndex.has(7)).toBe(false);
    expect(await pagedConnections(model, 7)).toEqual(new Map([[7, copies * (copies - 1)], [42, copies], [91, copies]]));
    expect(await pagedConnections(model, 42)).toEqual(new Map([[7, copies], [91, 1]]));
  });

  it('includes omitted outliers in transformed bounds, counts and histograms without collapsing repeated IDs', async () => {
    const model = await scene([buildImage()], []);
    const count = 2 * MAX_PREVIEW_POINTS + 1;
    const view = new DataView(new ArrayBuffer(8 + 51 * count));
    view.setBigUint64(0, BigInt(count), true);
    for (let i = 0; i < count; i++) {
      const at = 8 + i * 51;
      view.setBigUint64(at, i === 2 || i === 3 ? high : high + BigInt(i), true);
      view.setFloat64(at + 8, i === 1 ? -100 : i, true);
      view.setFloat64(at + 35, i === 1 ? 13 : 0, true);
    }
    model.file = new File([view.buffer], 'points3D.bin');
    model.count = count;
    model.transforms = [{ ...createIdentityEuler(), translationX: 11 }];
    const preview = await analyzePoints(model);
    expect(preview.point3DIds.length).toBeLessThanOrEqual(MAX_PREVIEW_POINTS);
    expect([...preview.point3DIds.subarray(0, 2)]).toEqual([high, high]);
    expect(preview.point3DIds.at(-1)).toBe(high + BigInt(count - 1));
    expect(preview.positions[0]).toBe(11);
    expect(preview.positions[3]).toBeGreaterThan(11);
    expect(preview.errors.every(error => error === 0)).toBe(true);
    expect(preview.boundingBox).toMatchObject({ minX: -89, maxX: count + 10 });
    expect(model.data.globalStats).toMatchObject({ totalPoints: count, maxError: 13, avgError: 13 / count });
    const histogram = await pagedHistogram(model, 'error');
    expect(histogram.total).toBe(count);
    expect(histogram.bins.at(-1)?.count).toBe(1);
  });

  it('retains both floor surfaces and the wall in an interleaved 96:1 preview', () => {
    const total = 3_145_728, size = MAX_PREVIEW_POINTS;
    const rows = Float64Array.from({ length: size }, (_, i) => previewOrdinal(i, total, size));
    expect(rows[0]).toBe(0);
    expect(rows.at(-1)).toBe(total - 1);
    expect(rows.every((row, i) => i === 0 || rows[i - 1] < row)).toBe(true);
    expect(rows.every((row, i) => row === previewOrdinal(i, total, size))).toBe(true);
    const counts = [0, 0, 0];
    for (const row of rows) counts[row % 3]++;
    for (const count of counts) expect(count).toBeGreaterThan(size * 0.3);
  });

  it('keeps all floor geometry when dense preview membership would exceed the graph budget', async () => {
    const count = 100, cameras = 3000, stride = 51 + cameras * 8;
    const records = new DataView(new ArrayBuffer(8 + stride * count));
    records.setBigUint64(0, BigInt(count), true);
    const observations = new DataView(new ArrayBuffer(count * 24));
    for (let i = 0; i < count; i++) {
      const at = 8 + i * stride, id = high + BigInt(i);
      observations.setBigUint64(i * 24 + 16, id, true);
      records.setBigUint64(at, id, true);
      records.setFloat64(at + 8, i, true);
      records.setBigUint64(at + 43, BigInt(cameras), true);
      for (let camera = 0; camera < cameras; camera++) {
        records.setUint32(at + 51 + 8 * camera, camera + 1, true);
        records.setUint32(at + 55 + 8 * camera, i, true);
      }
    }
    const images = Array.from({ length: cameras }, (_, i) => buildImage({ imageId: i + 1, numPoints2D: count }));
    const source = new File([observations.buffer], 'observations');
    const model: PagedModel = {
      data: buildReconstruction({ images }), count, file: new File([records.buffer], 'points3D.bin'),
      imagesFile: new File(new Array<File>(cameras).fill(source), 'images.bin'),
      ranges: new Map(images.map(({ imageId }, i) => [imageId, { offset: i * source.size, count }])),
      deleted: new Set(), transforms: [], signal: new AbortController().signal,
    };
    const preview = await analyzePoints(model);
    expect(model.data.observationIntegrity?.status).toBe('valid');
    expect(preview.positions.length).toBe(3 * count);
    expect(preview.precisePositions[3 * (count - 1)]).toBe(count - 1);
    expect(preview.point3DIds.at(-1)).toBe(high + BigInt(count - 1));
    expect(model.data.imageToPoint3DIds.size).toBe(0);
    expect((await pagedConnections(model, cameras)).get(1)).toBe(count);
  });

  it.each([Infinity, 0])('joins spilled and resident targets exactly, including a duplicate (scratch quota: %s)', async quotaBytes => {
    const storage = stubSpatialStorage({ quotaBytes });
    const count = 2 ** 19;
    const pairs = new Uint32Array(count * 2);
    for (let i = 0; i < count; i++) { pairs[2 * i] = 7; pairs[2 * i + 1] = i; }
    const first = new DataView(new ArrayBuffer(8 + 51));
    first.setBigUint64(0, 2n, true);
    first.setBigUint64(8 + 43, BigInt(count), true);
    const next = new DataView(new ArrayBuffer(51));
    next.setBigUint64(0, high, true);
    next.setBigUint64(43, 2n, true);
    const last = new DataView(new ArrayBuffer(24));
    last.setBigUint64(16, high, true);
    // All first-row associations have point ID zero, not the unmatched sentinel.
    const model: PagedModel = {
      file: new File([first.buffer, pairs, next.buffer, new Uint32Array([7, 0, 7, count])], 'points3D.bin'),
      count: 2, imagesFile: new File([new Uint8Array(24 * count), last.buffer], 'images.bin'),
      ranges: new Map([[7, { offset: 0, count: count + 1 }]]),
      data: buildReconstruction({ images: [buildImage({ imageId: 7, numPoints2D: count + 1 })] }),
      deleted: new Set(), transforms: [], signal: new AbortController().signal,
    };
    await analyzePoints(model);
    expect(model.data.observationIntegrity).toMatchObject({
      status: 'invalid', checkedTracks: count + 2, checkedObservations: count + 1,
      issues: { conflictingPoint: 1, duplicateTrack: 1, missingTrack: 0 },
    });
    expect(storage.openHandles).toBe(0);
    expect(storage.files.size).toBe(0);
  });

  it('excludes negative sentinel errors from paged error histogram', async () => {
    const points: Point3D[] = [];
    for (let i = 0; i < 1000; i++) {
      points.push(buildPoint3D({ point3DId: BigInt(i + 1), error: -1, track: [] }));
    }
    for (let i = 0; i < 1000; i++) {
      points.push(buildPoint3D({ point3DId: BigInt(i + 1001), error: 1.0, track: [] }));
    }
    const model = await scene([buildImage()], points);
    await analyzePoints(model);

    const histogram = await pagedHistogram(model, 'error');
    expect(histogram.total).toBe(1000);
    expect(histogram.mean).toBe(1.0);
    expect(histogram.bins.find(bin => bin.label === '1-1.25')).toMatchObject({ count: 1000, percentage: 100 });
  });
});
