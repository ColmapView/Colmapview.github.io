import { File as NodeFile } from 'node:buffer';
import { webcrypto } from 'node:crypto';
import { Matrix4 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGeometryLookup, createPointCloudKernel } from '../hooks/pointCloud/pointCloudKernel';
import { writeImagesBinary, writePoints3DBinary } from '../parsers/colmapBinaryWriters';
import { computeImageStats } from '../parsers/imageStats';
import { indexImageFile } from '../parsers/lazyImageFile';
import { checkReconstructionObservations, unavailableObservationIntegrity } from '../parsers/observationIntegrity';
import { buildImage, buildPoint2D, buildPoint3D, buildReconstruction } from '../test/builders/colmapBuilders';
import { stubSpatialStorage } from '../test/spatialStorage';
import { createIdentityEuler, createSim3dFromEuler, transformPoint } from '../utils/sim3dTransforms';
import { imagePointBatches } from './imagePointBatches';
import type { PagedModel } from './pagedReconstruction';
import { PointSelection } from './pointSelection';
import { PointViewIndex, type PointViewRequest } from './pointView';
import { previewOrdinal } from './previewOrdinal';

class SourceFile extends (NodeFile as unknown as typeof globalThis.File) {
  bytesRead = 0;
  override slice(start?: number, end?: number, type?: string) {
    const part = super.slice(start, end, type);
    this.bytesRead += part.size;
    return part;
  }
}

const high = 2n ** 63n + 17n;
const ids = [1n, 2n, 2n ** 53n + 7n, high, high + 1n, high + 2n, high + 3n, high + 4n, 2n ** 64n - 2n];
const views = [[], [7, 42], [7, 42], [7], [42], [7, 42], [7, 42], [42], [7, 42, 7]];
const x = [-0.9, -0.625, -1 / 3, -0.125, 1 + 2 ** -26, 0.2, 0.4, 0.625, 0.875];
const errors = [1001, 0.5, 1 + Number.EPSILON, 0, 0, 0.8, 1.01, 0.9, 1 / 3];
const request: PointViewRequest = {
  clip: new Matrix4().toArray(), limit: 32, minTrackLength: 1, maxReprojectionError: 1000, thinning: 0, selectedImageId: 7,
};
const bounds = { minX: -1, minY: -1, minZ: -1, maxX: x[4], maxY: 1, maxZ: 1 };
const indexes: PointViewIndex[] = [];
function own(model: PagedModel, box: typeof bounds | null = bounds) {
  const index = new PointViewIndex(model, box);
  indexes.push(index);
  return index;
}
afterEach(async () => {
  await Promise.all(indexes.splice(0).map(index => index.dispose()));
  vi.unstubAllGlobals();
});

async function scene(links: 'assigned' | 'glomap' | 'conflict' | 'untracked' = 'assigned') {
  const images = [7, 42].map(imageId => buildImage({ imageId, name: `${imageId}.png` }));
  const points = ids.map((point3DId, row) => buildPoint3D({
    point3DId, xyz: [x[row], Math.sin(row) / 4, row / 16], rgb: [row, 127, 255 - row], error: errors[row],
    track: (links === 'untracked' ? [] : views[row]).map(imageId => {
      const image = images[imageId === 7 ? 0 : 1];
      const point2DIdx = image.points2D.length;
      const assigned = imageId !== 7 || links === 'assigned' ? point3DId : links === 'glomap' ? -1n : 37n;
      image.points2D.push(buildPoint2D({ point3DId: assigned }));
      return { imageId, point2DIdx };
    }),
  }));
  const original = buildReconstruction({ images, points3D: points });
  const file = new SourceFile([writePoints3DBinary(original.points3D!)], 'points3D.bin');
  const imagesFile = new SourceFile([writeImagesBinary(original.images)], 'images.bin');
  const indexed = await indexImageFile(imagesFile);
  const { imageStats, globalStats } = computeImageStats(original.images, original.points3D!);
  const model: PagedModel = {
    file, imagesFile, ranges: indexed.ranges, count: points.length, signal: new AbortController().signal,
    deleted: new Set(), transforms: [], completeTracks: links === 'glomap',
    data: { ...original, images: indexed.images, points3D: undefined, imageStats, globalStats, imageToPoint3DIds: new Map(),
      observationIntegrity: checkReconstructionObservations(original) },
  };
  return { model, file, imagesFile, points };
}

describe('paged point views', () => {
  it.each([request, { ...request, thinning: 1, minTrackLength: 2, maxReprojectionError: 1 }])(
    'matches the float32 kernel, including exact uint64 picking and RGB, with thinning $thinning', async filters => {
      const { model, points } = await scene();
      const page = await own(model).read(filters);
      const kernel = createPointCloudKernel({
        positions: new Float32Array(points.flatMap(p => p.xyz)),
        colors: Float32Array.from(points.flatMap(p => p.rgb), byte => byte / 255),
        errors: new Float32Array(errors), trackLengths: Uint32Array.from(views, v => v.length),
        point3DIds: new BigUint64Array(ids), fromMap: false,
      });
      const expected = kernel.render({ filters, limit: Infinity,
        style: { colorMode: 'rgb', floorColorMode: 'off', pointDistances: null, distanceThreshold: 0 } }, true);
      const geometry = expected.geometry!, lookup = createGeometryLookup(geometry);
      expect(page.point3DIds.toSorted()).toEqual(geometry.point3DIds);
      expect(page.selectedIds).toEqual(page.point3DIds.filter(id => views[ids.indexOf(id)].includes(7)));
      for (const [i, id] of page.point3DIds.entries()) {
        const row = lookup.findIndex!(id), source = points[ids.indexOf(id)];
        expect(page.positions.subarray(3 * i, 3 * i + 3)).toEqual(geometry.positions.subarray(3 * row, 3 * row + 3));
        expect([...page.precisePositions.subarray(3 * i, 3 * i + 3)]).toEqual(source.xyz);
        expect(page.colors.subarray(3 * i, 3 * i + 3)).toEqual(expected.colors.subarray(3 * row, 3 * row + 3));
        expect(page.errors[i]).toBe(Math.fround(source.error));
        expect(page.trackLengths[i]).toBe(source.track.length);
      }
    },
  );

  it('skips source reads above the track maximum but includes rows at the maximum', async () => {
    const { model, file } = await scene();
    const index = own(model);
    const impossible = await index.read({ ...request, minTrackLength: 4 });
    for (const column of Object.values(impossible)) expect(column.length).toBe(0);
    expect(file.bytesRead).toBe(0);
    const exact = await index.read({ ...request, minTrackLength: 3 });
    expect(exact.point3DIds).toEqual(new BigUint64Array([ids[8]]));
    expect(exact.selectedIds).toEqual(exact.point3DIds);
  });

  it('still renders an untracked cloud on the fast path after an impossible filter', async () => {
    const { model, file } = await scene('untracked');
    const index = own(model);
    const filtered = await index.read({ ...request, thinning: 1 });
    expect(filtered.point3DIds.length).toBe(0);
    expect(file.bytesRead).toBe(0);
    const full = await index.read(request);
    expect(full.point3DIds.toSorted()).toEqual(new BigUint64Array(ids));
    expect(full.trackLengths).toEqual(new Uint32Array(ids.length));
  });

  it('clips before the cap at rendered precision, keeps exact off-preview GLOMAP IDs and reuses the selection', async () => {
    const { model, file, imagesFile } = await scene('glomap');
    const index = own(model);
    const first = await index.read(request);
    expect(first.selectedIds).toEqual(first.point3DIds.filter(id => views[ids.indexOf(id)].includes(7)));
    expect(first.selectedIds).toContain(high);
    expect(first.selectedIds).not.toContain(high + 1n);
    const reads = [file.bytesRead, imagesFile.bytesRead];
    structuredClone(first, { transfer: Object.values(first).map(column => column.buffer as ArrayBuffer) });

    // x in [0.75, 1]: row 4 is barely outside in float64 but visible in float32.
    const clip = new Matrix4().makeScale(8, 1, 1).setPosition(-7, 0, 0).toArray();
    const edge = await index.read({ ...request, clip });
    expect(edge.point3DIds.toSorted()).toEqual(new BigUint64Array([high + 1n, ids[8]]));
    expect(edge.selectedIds).toEqual(new BigUint64Array([ids[8]]));
    const picked = await index.read({ ...request, clip, limit: 1, minTrackLength: 2 });
    expect(picked.point3DIds).toEqual(new BigUint64Array([ids[8]]));
    expect(picked.selectedIds).toEqual(picked.point3DIds);
    expect([file.bytesRead, imagesFile.bytesRead]).toEqual(reads);
    const reverse = await index.read({ ...request, clip, selectedImageId: 42 });
    expect(reverse.selectedIds).toEqual(reverse.point3DIds);
    const behind = await index.read({ ...request, clip: new Matrix4().makePerspective(-1, 1, 1, -1, 1, 10).toArray() });
    expect(behind.point3DIds.length).toBe(0);
    expect(behind.selectedIds.length).toBe(0);
  });

  it('thins by absolute ordinal beyond the first read window and revisits only overlapping image windows', async () => {
    const count = 24_003, raw = new DataView(new ArrayBuffer(8 + 51 * count + 16));
    const idAt = (row: number) => high + 3n * BigInt(row);
    raw.setBigUint64(0, BigInt(count), true);
    let at = 8;
    for (let row = 0; row < count; row++) {
      raw.setBigUint64(at, idAt(row), true);
      raw.setFloat64(at + 8, row === 24_000 ? -0.25 : row === 24_001 ? 0.25 : 2, true);
      if (row === 0 || row === count - 1) {
        raw.setBigUint64(at + 43, 1n, true);
        raw.setUint32(at + 51, 7, true);
        raw.setUint32(at + 55, row === 0 ? 0 : 1, true);
        at += 8;
      }
      at += 51;
    }
    const file = new SourceFile([raw.buffer], 'points3D.bin');
    const image = buildImage({ imageId: 7, points2D: [0, count - 1].map(row => buildPoint2D({ point3DId: idAt(row) })) });
    const data = buildReconstruction({ images: [image], globalStats: { totalPoints: count } });
    const imagesFile = new SourceFile([writeImagesBinary(data.images)], 'images.bin');
    const { ranges } = await indexImageFile(imagesFile);
    const model: PagedModel = {
      file, imagesFile, ranges, count, data, signal: new AbortController().signal, deleted: new Set(), transforms: [],
    };
    const index = own(model, { ...bounds, maxX: 2 });
    const page = await index.read({ ...request, minTrackLength: 0, thinning: 2, limit: 1, selectedImageId: null });
    expect(page.point3DIds).toEqual(new BigUint64Array([idAt(24_000)]));
    expect(page.positions).toEqual(new Float32Array([-0.25, 0, 0]));

    async function targets(feature: number) {
      const result: bigint[] = [];
      for await (const batch of imagePointBatches(model, 7, model.signal, feature, feature + 1)) {
        for (let row = 0; row < batch.count; row++) {
          for (let t = batch.offsets[row]; t < batch.offsets[row + 1]; t++) {
            if (batch.imageIds[t] === 7 && batch.featureIds[t] === feature) result.push(batch.ids[row]);
          }
        }
      }
      return result;
    }
    expect(await targets(0)).toEqual([idAt(0)]);
    const before = file.bytesRead;
    expect(await targets(1)).toEqual([idAt(count - 1)]);
    expect(file.bytesRead - before).toBeLessThan(file.size / 2);
  });

  it('applies edits in order before rounding and filters on surviving tracks, retaining merged features', async () => {
    const { model, points } = await scene();
    model.deleted.add(42);
    model.data.images.delete(42);
    model.transforms = [
      { ...createIdentityEuler(), translationX: 50_000_000.12345 },
      { ...createIdentityEuler(), scale: 1.2, rotationZ: Math.PI / 2, translationY: -60_000_000 },
    ];
    const index = own(model, { minX: -2, minY: -2, minZ: -2, maxX: 2, maxY: 2, maxZ: 2 });
    const narrow = { ...request, clip: new Matrix4().makeScale(0.5, 0.5, 0.5).toArray(), minTrackLength: 2 };
    const page = await index.read(narrow);
    const expected = model.transforms.reduce((xyz, step) => transformPoint(createSim3dFromEuler(step), xyz), points[8].xyz);
    expect(page.point3DIds).toEqual(new BigUint64Array([ids[8]]));
    expect(page.precisePositions).toEqual(new Float64Array(expected));
    expect(page.positions).toEqual(new Float32Array(expected));
    expect(page.trackLengths).toEqual(new Uint32Array([2]));
    expect(page.selectedIds).toEqual(page.point3DIds);
    expect((await index.read({ ...narrow, selectedImageId: 42 })).selectedIds.length).toBe(0);
  });

  it('keeps geometry but suppresses highlights on conflicting or unavailable links', async () => {
    const { model } = await scene('conflict');
    for (const integrity of [model.data.observationIntegrity, unavailableObservationIntegrity('No original tracks')]) {
      const page = await own({ ...model, data: { ...model.data, observationIntegrity: integrity } }).read(request);
      expect(page.point3DIds.toSorted()).toEqual(new BigUint64Array(ids));
      expect(page.selectedIds.length).toBe(0);
    }
  });

  it('can cancel a camera query during lazy indexing without cancelling its replacement', async () => {
    const { model } = await scene();
    const index = own(model), controller = new AbortController();
    const pending = index.read(request, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect((await index.read(request)).point3DIds.toSorted()).toEqual(new BigUint64Array(ids));
    await index.dispose();
    await expect(index.read(request)).rejects.toMatchObject({ name: 'AbortError' });
    const empty = await own({ ...model, count: 0 }, null).read(request);
    for (const column of Object.values(empty)) expect(column.length).toBe(0);
  });

  it('resolves preview highlights without building the spatial index and shares membership on refinement', async () => {
    const { model, file, imagesFile } = await scene();
    const index = own(model);
    const preview = new BigUint64Array(ids);
    expect(await index.previewMembership(7, preview)).toEqual(preview.filter((_, i) => views[i].includes(7)));
    expect(file.bytesRead).toBe(0);
    const observationBytes = imagesFile.bytesRead;
    const page = await index.read(request);
    expect(page.selectedIds).toEqual(page.point3DIds.filter(id => views[ids.indexOf(id)].includes(7)));
    expect(imagesFile.bytesRead).toBe(observationBytes);
  });

  it('maps sampled preview rows back to source ordinals for track masks', async () => {
    const { model } = await scene();
    // Without verified observation counts the source tracks supply membership.
    model.data.observationIntegrity = undefined;
    const rows = Array.from({ length: 4 }, (_, i) => previewOrdinal(i, model.count, 4));
    const preview = BigUint64Array.from(rows, row => ids[row]);
    const selected = await own(model).previewMembership(42, preview);
    expect(selected).toEqual(preview.filter((_, i) => views[rows[i]].includes(42)));
  });

  it.each([2, 128])('selects every occurrence of a matched ID in geometry order under a %i-byte budget', async budget => {
    const { model, file } = await scene();
    // The untracked first row shares its ID with the later tracked row 3.
    const records = await file.arrayBuffer();
    new DataView(records).setBigUint64(8, high, true);
    model.file = new SourceFile([records], 'points3D.bin');
    const rows = [0, 4, 1, 3];
    const page = new BigUint64Array([high, high + 1n, ids[1], high]);
    const selection = new PointSelection(model, budget);
    try {
      const selected = await selection.read(7, page, i => rows[i], model.signal);
      expect(selected).toEqual(new BigUint64Array([high, ids[1], high]));
    } finally { await selection.dispose(); }
  });

  it.each([1, 16])('returns page-order selections under a one-byte cache and %i bytes of disk quota', async quotaBytes => {
    const { model } = await scene('glomap');
    vi.stubGlobal('crypto', webcrypto);
    const disk = stubSpatialStorage({ quotaBytes, maxTransferBytes: 1 });
    const selection = new PointSelection(model, 1);
    const rows = [8, 4, 3, 7, 0, 2, 6, 1, 5];
    const page = BigUint64Array.from(rows, i => ids[i]);
    try {
      for (const imageId of [7, 42]) {
        const result = await selection.read(imageId, page, i => rows[i], model.signal);
        expect(result).toEqual(page.filter((_, i) => views[rows[i]].includes(imageId)));
      }
      if (quotaBytes > 1) expect(disk.reads).toBeGreaterThan(0);
    } finally { await selection.dispose(); }
    expect(disk.openHandles).toBe(0);
    expect(disk.files.size).toBe(0);
  });
});
