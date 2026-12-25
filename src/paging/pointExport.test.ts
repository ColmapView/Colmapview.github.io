import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanupArchiveTemporaryFiles } from '../archive/temporaryStorage';
import { downloadBlob } from '../utils/download';
import { readSceneFile, releaseUninstalledSceneFile } from '../archive/sceneFiles';
import {
  adoptExportFiles, discardExportFiles, disposeExport, downloadExport, releaseTemporaryExports, retainExportOriginal, temporaryExportsFor,
} from '../archive/exportStorage';
import { exportReconstructionSnapshot } from '../reconstruction/export/reconstructionSnapshotExport';
import { writeCameraDatasetPackage } from '../dataset/cameraDatasetPackageExport';
import { checkPagedObservations } from './pointIntegrity';
import { parseCamerasBinary, parseCamerasText } from '../parsers/cameras';
import { writeImagesBinary, writePoints3DBinary } from '../parsers/colmapBinaryWriters';
import { parseFramesBinary, parseFramesText } from '../parsers/frames';
import { parseImagesBinary, parseImagesText } from '../parsers/images';
import { indexImageFile } from '../parsers/lazyImageFile';
import { checkReconstructionObservations } from '../parsers/observationIntegrity';
import { parsePoints3DBinary, parsePoints3DText } from '../parsers/points3d';
import { prepareReconstructionFiles } from '../reconstruction/export/prepareReconstructionFiles';
import { parseRigsBinary, parseRigsText } from '../parsers/rigs';
import { buildCamera, buildFrame, buildImage, buildPoint2D, buildPoint3D, buildReconstruction, buildRig, buildRigData } from '../test/builders/colmapBuilders';
import { filterReconstructionByImageIds } from '../utils/filterReconstruction';
import { createIdentityEuler, createSim3dFromEuler, transformReconstruction } from '../utils/sim3dTransforms';
import type { ReconstructionExportPayload, ReconstructionSnapshotData } from '../reconstruction/reconstructionProtocol';
import { ReconstructionSnapshot, type ReconstructionService } from '../reconstruction/reconstructionService';
import type { PagedModel } from './pagedReconstruction';
import { exportPagedModel } from './pointExport';

vi.mock('../utils/download', () => ({ downloadBlob: vi.fn(), downloadFile: vi.fn() }));
beforeEach(() => { vi.stubGlobal('Blob', NodeBlob); vi.stubGlobal('File', NodeFile); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const id = 9007199254740997n, other = 2n ** 63n + 17n;
const applied = { ...createIdentityEuler(), translationX: 11, rotationY: 0.25 };
const pending = { ...createIdentityEuler(), scale: 3, translationZ: 7, rotationX: -0.5 };

async function scene() {
  const original = buildReconstruction({
    images: [
      buildImage({ name: 'café/first.png', numPoints2D: 2, points2D: [buildPoint2D(), buildPoint2D({ xy: [Math.PI, 1 / 3], point3DId: id })] }),
      buildImage({ imageId: 42, name: 'other.png', numPoints2D: 2, points2D: [buildPoint2D({ point3DId: id }), buildPoint2D({ point3DId: other })] }),
    ],
    points3D: [
      buildPoint3D({ point3DId: id, xyz: [Math.PI, 1e-10, -2.5], rgb: [0, 77, 255], error: 1 / 3,
        track: [{ imageId: 1, point2DIdx: 1 }, { imageId: 42, point2DIdx: 0 }] }),
      buildPoint3D({ point3DId: other, xyz: [0, 1, 2], track: [{ imageId: 42, point2DIdx: 1 }] }),
    ],
    globalStats: { totalPoints: 2, totalObservations: 3 }, rigData: buildRigData(),
  });
  const file = new File([writePoints3DBinary(original.points3D!)], 'points3D.bin');
  const imagesFile = new File([writeImagesBinary(original.images)], 'images.bin');
  const { ranges, images } = await indexImageFile(imagesFile);
  const controller = new AbortController();
  const model: PagedModel = {
    file, imagesFile, ranges, signal: controller.signal, deleted: new Set(), transforms: [], count: 2,
    data: { ...original, images, points3D: undefined, observationIntegrity: checkReconstructionObservations(original) },
  };
  vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new Error('Whole point read'));
  vi.spyOn(imagesFile, 'arrayBuffer').mockRejectedValue(new Error('Whole observation read'));
  return { model, original, controller };
}

function snapshotFor(model: PagedModel) {
  return new ReconstructionSnapshot({ paged: true, revision: 1, reconstruction: model.data } as ReconstructionSnapshotData,
    { export: (_revision: number, payload: ReconstructionExportPayload) => exportPagedModel(model, payload) } as ReconstructionService);
}

function disk(onWrite?: () => void) {
  const entries = new Map<string, File>(), held = new Set<string>();
  const directory = {
    async *keys() { yield* entries.keys(); },
    async getFileHandle(name: string) {
      const parts: Uint8Array<ArrayBuffer>[] = [];
      return {
        createWritable: async () => ({
          write: async (data: Uint8Array) => { onWrite?.(); parts.push(data.slice()); },
          close: async () => { entries.set(name, new File(parts, name)); }, abort: async () => {},
        }),
        getFile: async () => entries.get(name)!,
      };
    },
    removeEntry: vi.fn(async (name: string) => { entries.delete(name); }),
  };
  vi.stubGlobal('navigator', {
    storage: { getDirectory: async () => ({ getDirectoryHandle: async () => directory }) },
    locks: { request: async (name: string, options: LockOptions, run: (lock: Lock | null) => unknown) => {
      if (options.ifAvailable) return run(held.has(name) ? null : { name } as Lock);
      held.add(name);
      try { return await run({ name } as Lock); } finally { held.delete(name); }
    } },
  });
  return { entries, held, directory };
}

const blob = (value: Uint8Array | Blob) => ArrayBuffer.isView(value) ? new Blob([value as Uint8Array<ArrayBuffer>]) : value;

describe('file-backed reconstruction export', () => {
  it('hands off unchanged originals without reading either file and sends replacement names to the owner for publishing', async () => {
    const { model, original } = await scene();
    const snapshot = snapshotFor(model);
    const unchanged = await prepareReconstructionFiles(model.data, snapshot, createIdentityEuler(), model.signal);
    expect(unchanged['points3D.bin']).toBe(model.file);
    expect(unchanged['images.bin']).toBe(model.imagesFile);
    const renamed = await prepareReconstructionFiles(model.data, snapshot, createIdentityEuler(), model.signal, new Map([[1, 'nested/árbol.jpg']]));
    expect(renamed['points3D.bin']).toBe(model.file);
    const image = parseImagesBinary(await renamed['images.bin'].arrayBuffer()).get(1)!;
    expect(image.name).toBe('nested/árbol.jpg');
    expect(image.points2D).toEqual(original.images.get(1)!.points2D);
    expect(model.data.images.get(1)!.name).toBe('café/first.png');
  });

  it.each(['binary', 'text'] as const)('round-trips edited %s doubles, sparse uint64 IDs, trimmed tracks, camera poses and rigs', async format => {
    const { model, original, controller } = await scene();
    const { entries, held } = disk();
    model.deleted.add(42);
    model.transforms.push(applied);
    const remaining = filterReconstructionByImageIds(original, model.deleted)!;
    const transformed = transformReconstruction(createSim3dFromEuler(applied), remaining);
    const expected = transformReconstruction(createSim3dFromEuler(pending), transformed);
    model.data = { ...transformed, points3D: undefined,
      images: new Map([[1, { ...transformed.images.get(1)!, points2D: [] }]]),
      globalStats: { ...transformed.globalStats, totalObservations: 1 }, observationIntegrity: checkReconstructionObservations(remaining) };
    const output = await exportPagedModel(model, { format, transform: pending });
    controller.abort();
    await cleanupArchiveTemporaryFiles();
    expect(held.size).toBe(2);
    expect(entries.size).toBe(2);
    const read = (name: string) => blob(output[`${name}.${format === 'binary' ? 'bin' : 'txt'}`]);
    const binary = format === 'binary';
    const points = binary ? parsePoints3DBinary(await read('points3D').arrayBuffer()) : parsePoints3DText(await read('points3D').text());
    const images = binary ? parseImagesBinary(await read('images').arrayBuffer()) : parseImagesText(await read('images').text());
    const rigs = binary ? parseRigsBinary(await read('rigs').arrayBuffer()) : parseRigsText(await read('rigs').text());
    const frames = binary ? parseFramesBinary(await read('frames').arrayBuffer()) : parseFramesText(await read('frames').text());
    expect(points).toEqual(expected.points3D);
    expect(points.get(other)!.track).toEqual([]);
    const { name, cameraId, qvec, tvec, points2D } = expected.images.get(1)!;
    expect([...images.keys()]).toEqual([1]);
    expect(images.get(1)).toMatchObject({ name, cameraId, qvec, tvec, points2D });
    expect({ rigs, frames }).toEqual(expected.rigData);
    expect(checkReconstructionObservations({ images, points3D: points }).status).toBe('valid');
    await discardExportFiles(output);
    expect(entries.size).toBe(0);
    expect(held.size).toBe(0);
  });

  it.each(['binary', 'text'] as const)('completes reciprocal links in %s GLOMAP observations without modifying the originals', async format => {
    const { model, original } = await scene();
    const source = writeImagesBinary(original.images);
    const view = new DataView(source);
    for (const range of model.ranges.values()) {
      for (let i = 0; i < range.count; i++) view.setBigInt64(range.offset + 24 * i + 16, -1n, true);
    }
    model.imagesFile = new File([source], 'images.bin');
    let checked = 0;
    model.data.observationIntegrity = await checkPagedObservations(model, batch => { checked += batch.count; });
    expect(checked).toBe(model.count);
    const output = await exportPagedModel(model, { format });
    const images = format === 'binary' ? parseImagesBinary(await blob(output['images.bin']).arrayBuffer())
      : parseImagesText(await blob(output['images.txt']).text());
    for (const [id, image] of original.images) expect(images.get(id)?.points2D).toEqual(image.points2D);
    expect(await model.imagesFile.arrayBuffer()).toEqual(source);
  });

  it.each(['binary', 'text'] as const)('continues a large %s rig and frame without repeating headers or losing the next row', async format => {
    const { model } = await scene();
    const sensors = Array.from({ length: 4100 }, (_, index) => ({
      sensorId: { type: 0 as const, id: index + 1 }, hasPose: false,
    }));
    for (const { sensorId } of sensors) model.data.cameras.set(sensorId.id, buildCamera({ cameraId: sensorId.id }));
    const dataIds = sensors.map(({ sensorId }) => ({ sensorId, dataId: sensorId.id }));
    model.data.rigData = buildRigData({
      rigs: [buildRig({ sensors }), buildRig({ rigId: 2 })],
      frames: [buildFrame({ dataIds }), buildFrame({ frameId: 2, rigId: 2 })],
    });
    const output = await exportPagedModel(model, { format });
    const binary = format === 'binary';
    const read = (name: string) => blob(output[`${name}.${binary ? 'bin' : 'txt'}`]);
    const cameras = binary ? parseCamerasBinary(await read('cameras').arrayBuffer()) : parseCamerasText(await read('cameras').text());
    const rigs = binary ? parseRigsBinary(await read('rigs').arrayBuffer()) : parseRigsText(await read('rigs').text());
    const frames = binary ? parseFramesBinary(await read('frames').arrayBuffer()) : parseFramesText(await read('frames').text());
    expect(cameras.size).toBe(sensors.length);
    expect(cameras.get(4100)).toEqual(model.data.cameras.get(4100));
    expect(rigs.get(1)!.sensors.map(sensor => sensor.sensorId.id)).toEqual(sensors.map(sensor => sensor.sensorId.id));
    expect(frames.get(1)!.dataIds.map(row => row.dataId)).toEqual(dataIds.map(row => row.dataId));
    expect(rigs.get(2)).toEqual(model.data.rigData.rigs.get(2));
    expect(frames.get(2)).toEqual(model.data.rigData.frames.get(2));
  });

  it('keeps invalid feature links out of COLMAP but exports all transformed PLY vertices', async () => {
    const { model } = await scene();
    model.data.observationIntegrity!.status = 'invalid';
    await expect(exportPagedModel(model, { format: 'binary' })).rejects.toThrow('Source feature links');
    model.data.observationIntegrity = undefined;
    await expect(exportPagedModel(model, { format: 'text' })).rejects.toThrow('could not be verified');
    const output = await exportPagedModel(model, { format: 'ply', transform: { ...createIdentityEuler(), scale: 2 } });
    const text = await blob(output['points.ply']).text();
    expect(text).toContain('element vertex 2\n');
    expect(text.split('end_header\n')[1]).toBe(`${2 * Math.PI} 2e-10 -5 0 77 255\n0 2 4 255 255 255\n`);
  });

  it('does not reattach dangling original observations to a camera-only model', async () => {
    const { model } = await scene();
    model.cameraOnly = true;
    model.file = new File([new Uint8Array(8)], 'points3D.bin');
    model.count = 0;
    for (const range of model.ranges.values()) range.count = 0;
    const output = await exportPagedModel(model, { format: 'binary' });
    const images = parseImagesBinary(await blob(output['images.bin']).arrayBuffer());
    expect([...images.values()].map(image => image.points2D)).toEqual([[], []]);
  });

  it('keeps worker-cloned model inputs leased across delayed publication retries, until each is consumed', async () => {
    const { model, controller } = await scene();
    const { entries, held } = disk();
    const files = await prepareReconstructionFiles(model.data, snapshotFor(model), pending, model.signal);
    const leases = temporaryExportsFor(files)!;
    const received = structuredClone(files);
    await releaseTemporaryExports(leases, true);
    controller.abort();
    await cleanupArchiveTemporaryFiles();
    await adoptExportFiles(received, leases);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * 60 * 60 * 1000);
    await cleanupArchiveTemporaryFiles();
    expect(entries.size).toBe(2);
    expect(held.size).toBe(2);
    // Never infer ownership from a supplied File's name, even an exact match.
    await disposeExport(new File(['original'], leases['images.bin']));
    expect(entries.has(leases['images.bin'])).toBe(true);
    await disposeExport(received['images.bin']);
    expect([...entries.keys()]).toEqual([leases['points3D.bin']]);
    await discardExportFiles(received);
    expect(held.size).toBe(0);
    expect(entries.size).toBe(0);
  });

  it.each(['binary', 'zip'] as const)('preserves only browser-activated %s files after packaging and reclaims them later', async format => {
    const { model, controller } = await scene();
    const { entries, held } = disk();
    await exportReconstructionSnapshot(snapshotFor(model), format, undefined, pending, model.signal);
    controller.abort();
    await cleanupArchiveTemporaryFiles();
    const expected = format === 'zip' ? 1 : 2;
    expect(downloadBlob).toHaveBeenCalledTimes(expected);
    expect(entries.size).toBe(expected);
    expect(held.size).toBe(0);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * 60 * 60 * 1000);
    await cleanupArchiveTemporaryFiles();
    expect(entries.size).toBe(0);
  });

  it('disposes both intermediate models and the ZIP when cancellation wins before browser activation', async () => {
    const { model, controller } = await scene();
    const { entries, held } = disk();
    await expect(exportReconstructionSnapshot(snapshotFor(model), 'zip', undefined, pending, model.signal, percent => {
      if (percent === 100) controller.abort();
    })).rejects.toMatchObject({ name: 'AbortError' });
    expect(downloadBlob).not.toHaveBeenCalled();
    expect(entries.size).toBe(0);
    expect(held.size).toBe(0);
  });

  it('disposes the whole model when the camera package sink fails on its first input', async () => {
    const { model } = await scene();
    const { entries, held } = disk();
    await expect(writeCameraDatasetPackage(model.data, snapshotFor(model), pending, {
      getOriginalImage: vi.fn(), getMask: vi.fn(),
    }, false, model.signal, async () => { throw new Error('Destination full'); })).rejects.toThrow('Destination full');
    expect(entries.size).toBe(0);
    expect(held.size).toBe(0);
  });

  it('keeps an old original alive across concurrent fallback exports and extends browser grace from activation', async () => {
    const { entries, held } = disk();
    const source = await readSceneFile(new Response('old points'), 'points3D.bin');
    const first = retainExportOriginal(source, source), second = retainExportOriginal(source, source);
    await releaseUninstalledSceneFile(source);
    await disposeExport(first);
    await disposeExport(first);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
    await downloadExport(second, 'points3D.bin');
    await cleanupArchiveTemporaryFiles();
    expect(entries.size).toBe(1);
    expect(held.size).toBe(1);
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(entries.size).toBe(0);
    expect(held.size).toBe(0);
  });

  it('removes already completed sibling files when a later input is truncated', async () => {
    const { model } = await scene();
    const { entries, held, directory } = disk();
    model.file = new File([new Uint8Array(7)], 'points3D.bin');
    await expect(exportPagedModel(model, { format: 'text' })).rejects.toThrow(/truncated/i);
    expect(directory.removeEntry).toHaveBeenCalledTimes(2);
    expect(entries.size).toBe(0);
    expect(held.size).toBe(0);
  });

  it('aborts the active spool on cancellation, without retaining partial output', async () => {
    const { model, controller } = await scene();
    const { entries, held, directory } = disk(() => controller.abort());
    await expect(exportPagedModel(model, { format: 'text' })).rejects.toMatchObject({ name: 'AbortError' });
    expect(directory.removeEntry).toHaveBeenCalledOnce();
    expect(entries.size).toBe(0);
    expect(held.size).toBe(0);
  });
});
