import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { File as NodeFile } from 'node:buffer';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ReconstructionAuthority } from './reconstructionAuthority';
import { ReconstructionService } from './reconstructionService';
import { isTypedColumn, reconstructionResultTransfers, type ReconstructionLoadFiles, type ReconstructionOperation, type ReconstructionOperationPayloads, type ReconstructionOperationResults, type ReconstructionRequest } from './reconstructionProtocol';
import type { ColmapWasmModule } from '../wasm/types';
import { resolveColmapWasmFactory } from '../test/builders/wasmFakes';
import { buildCamera, buildImage, buildPoint2D, buildPoint3D, buildReconstruction, buildRig, buildRigData, buildFrame } from '../test/builders/colmapBuilders';
import { writeCamerasBinary, writeImagesBinary, writePoints3DBinary, writeRigsBinary, writeFramesBinary } from '../parsers/colmapBinaryWriters';
import { writeCamerasText, writeImagesText, writePoints3DText, writeRigsText, writeFramesText } from '../parsers/colmapTextWriters';
import { parseCamerasBinary } from '../parsers/cameras';
import { parseImagesBinary, parseImagesText } from '../parsers/images';
import { parsePoints3DBinary } from '../parsers/points3d';
import { parseFramesBinary } from '../parsers/frames';
import { computeImageStats } from '../parsers/imageStats';
import { createIdentityEuler } from '../utils/sim3dTransforms';
import { CameraModelId } from '../types/colmap';
import { SensorType } from '../types/rig';
import { createPointMembershipViews } from '../wasm/compactPointMembership';
import { appLogger } from '../utils/logger';
import { indexImageBuffer } from '../parsers/lazyImageFile';
import { PAGED_POINT_BYTES } from '../paging/policy';
import { PointViewIndex, type PointViewRequest } from '../paging/pointView';

let wasmModule: Promise<ColmapWasmModule> | undefined;
const File = NodeFile as unknown as typeof globalThis.File;
vi.mock('../wasm/init', async original => ({
  ...await original<typeof import('../wasm/init')>(),
  loadColmapWasm: () => wasmModule ??= (async () => {
    const factory = resolveColmapWasmFactory(await import(pathToFileURL(resolve('public/wasm/colmap_wasm.js')).href));
    return factory({ wasmBinary: readFileSync(resolve('public/wasm/colmap_wasm.wasm')) });
  })(),
}));

const pointId = 9007199254740997n;
const camera = buildCamera({ cameraId: 9 });
const images = [7, 42].map((imageId, index) => buildImage({
  imageId, cameraId: camera.cameraId, name: `image-${imageId}.png`, tvec: [index, 0, 0],
  points2D: [buildPoint2D({ xy: [1.25, 2.5], point3DId: pointId }), buildPoint2D({ xy: [9, 8] }), buildPoint2D({ xy: [3, 4], point3DId: 73n })],
}));
const points = [pointId, 73n].map((id, index) => buildPoint3D({
  point3DId: id, xyz: [1 + index, 2 + index, 3 + index], rgb: [10, 100, 250], error: 0.25,
  track: images.map(image => ({ imageId: image.imageId, point2DIdx: index === 0 ? 0 : 2 })),
}));
const sensorId = { type: SensorType.CAMERA, id: 9 };
const original = buildReconstruction({
  cameras: [camera], images, points3D: points,
  rigData: buildRigData({ rigs: [buildRig({ rigId: 11, refSensorId: sensorId, sensors: [{ sensorId, hasPose: false }] })],
    frames: images.map(image => buildFrame({ frameId: image.imageId, rigId: 11, dataIds: [{ sensorId, dataId: image.imageId }] })),
  }),
});

function files(format: 'binary' | 'text'): ReconstructionLoadFiles {
  const binary = format === 'binary';
  const extension = binary ? 'bin' : 'txt';
  return {
    camerasFile: new File([binary ? writeCamerasBinary(original.cameras) : writeCamerasText(original.cameras)], `cameras.${extension}`),
    imagesFile: new File([binary ? writeImagesBinary(original.images) : writeImagesText(original.images)], `images.${extension}`),
    points3DFile: new File([binary ? writePoints3DBinary(original.points3D!) : writePoints3DText(original.points3D!)], `points3D.${extension}`),
    rigsFile: new File([binary ? writeRigsBinary(original.rigData!.rigs) : writeRigsText(original.rigData!.rigs)], `rigs.${extension}`),
    framesFile: new File([binary ? writeFramesBinary(original.rigData!.frames) : writeFramesText(original.rigData!.frames)], `frames.${extension}`),
  };
}

function inMemory(value: Uint8Array | Blob) {
  if (!isTypedColumn(value, Uint8Array)) throw new Error('Small native exports must remain in memory');
  return value;
}

const owners: ReconstructionAuthority[] = [];
function owner() { const value = new ReconstructionAuthority(); owners.push(value); return value; }
// The WASM parser and the on-demand points rebuild report their timings at info level.
beforeEach(() => { vi.spyOn(appLogger, 'info').mockImplementation(() => undefined); });
afterEach(() => { owners.splice(0).forEach(value => value.dispose()); vi.restoreAllMocks(); });
async function execute<K extends ReconstructionOperation>(authority: ReconstructionAuthority, operation: K, payload: ReconstructionOperationPayloads[K]): Promise<ReconstructionOperationResults[K]> {
  return await authority.execute({ generation: 1, requestId: 1, operation, payload } as ReconstructionRequest, () => undefined) as ReconstructionOperationResults[K];
}

describe.each(['text', 'binary'] as const)('reconstruction authority %s parity', format => {
  it('warns on inconsistent source links, suppresses matches, blocks native exports, and preserves point viewing/PLY', async () => {
    const input = files(format), authority = owner();
    const changed = new Map([...original.points3D!].map(([id, point]) => [id + 1n, { ...point, point3DId: id + 1n }]));
    input.points3DFile = new File([format === 'binary' ? writePoints3DBinary(changed) : writePoints3DText(changed)], `points3D.${format === 'binary' ? 'bin' : 'txt'}`);
    const snapshot = await execute(authority, 'load', input);
    expect(snapshot.reconstruction.observationIntegrity).toMatchObject({ status: 'invalid', checkedTracks: 4, checkedObservations: 6, issues: { conflictingPoint: 4 } });
    expect(snapshot.point3DIds.length).toBe(2);
    expect(snapshot.reconstruction.images.size).toBe(2);
    expect(snapshot.reconstruction.connectedImagesIndex.size).toBe(0);
    expect(snapshot.pointMembership!.pointIds.length).toBe(0);
    expect(snapshot.warnings.join(' ')).toContain('Source feature links are inconsistent');
    for (const format of ['binary', 'text'] as const) await expect(execute(authority, 'export', { format })).rejects.toThrow('COLMAP export');
    expect(Object.keys(await execute(authority, 'export', { format: 'ply' }))).toEqual(['points.ply']);
    const transformed = await execute(authority, 'transform', { transform: { ...createIdentityEuler(), scale: 2 } });
    expect(transformed.reconstruction.observationIntegrity?.status).toBe('invalid');
    await expect(execute(authority, 'export', { format: 'binary' })).rejects.toThrow('COLMAP export');
    // Reusing the owner for a valid source clears the earlier warning and guard.
    const valid = await execute(authority, 'load', files(format));
    expect(valid.reconstruction.observationIntegrity?.status).toBe('valid');
    expect(valid.warnings).toEqual([]);
    expect(Object.keys(await execute(authority, 'export', { format: 'binary' }))).toContain('points3D.bin');
  });
  it('detects uppercase native extensions consistently with path discovery', async () => {
    const input=files(format);
    const uppercase=Object.fromEntries(Object.entries(input).map(([key,file])=>[key,new File([file],file.name.toUpperCase())])) as unknown as ReconstructionLoadFiles;
    const snapshot=await execute(owner(),'load',uppercase);
    expect(snapshot.reconstruction.images.size).toBe(original.images.size);
    expect(snapshot.point3DIds.length).toBe(original.points3D!.size);
    expect(snapshot.reconstruction.rigData?.frames.size).toBe(original.rigData!.frames.size);
  });
  it('loads missing-points camera models without allocating or exporting dangling observations', async () => {
    const authority = owner();
    const input = files(format);
    const snapshot = await execute(authority, 'load', { ...input, cameraOnly: true, points3DFile: new File([new Uint8Array(8)], 'points3D.bin') });
    expect(snapshot.point3DIds.length).toBe(0);
    expect(snapshot.reconstruction.images.size).toBe(original.images.size);
    expect([...snapshot.reconstruction.images.values()].every(image => image.numPoints2D === 0)).toBe(true);
    const result = await execute(authority, 'export', { format: 'binary' });
    const exported = parseImagesBinary(inMemory(result['images.bin']).buffer as ArrayBuffer);
    for (const [id, image] of exported) {
      expect(image.qvec).toEqual(original.images.get(id)!.qvec);
      expect(image.tvec).toEqual(original.images.get(id)!.tvec);
      expect(image.points2D).toEqual([]);
    }
    expect(parsePoints3DBinary(inMemory(result['points3D.bin']).buffer as ArrayBuffer).size).toBe(0);
    expect(snapshot.warnings.join(' ')).toContain('Camera-only model');
  });
  it('keeps source feature coordinates but never joins unrelated COLMAP IDs to generic PLY vertex numbers',async()=>{
    const authority=owner(),input=files(format);
    input.points3DFile=new File(['ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nend_header\n1 2 3\n'],'points3D.ply');
    const snapshot=await execute(authority,'load',input);
    expect(snapshot.point3DIds).toEqual(new BigUint64Array([1n]));
    expect(snapshot.reconstruction.globalStats.totalObservations).toBe(0);
    const result=await execute(authority,'export',{format:'binary'}),images=parseImagesBinary(inMemory(result['images.bin']).buffer as ArrayBuffer);
    for (const [id,image] of images) {
      expect(image.points2D.map(point=>point.xy)).toEqual(original.images.get(id)!.points2D.map(point=>point.xy));
      expect(image.points2D.every(point=>point.point3DId===-1n || point.point3DId===0xffffffffffffffffn)).toBe(true);
    }
    expect([...parsePoints3DBinary(inMemory(result['points3D.bin']).buffer as ArrayBuffer).values()][0].track).toEqual([]);
    expect(snapshot.warnings.join(' ')).toContain('no COLMAP point IDs');
  });
  it.skipIf(format === 'binary' && !existsSync(resolve('public/wasm/colmap_wasm.wasm')))('keeps observations/records in its owner while transferring stable render data, IDs, statistics and rigs', async () => {
    const authority = owner();
    const snapshot = await execute(authority, 'load', files(format));
    expect(snapshot.diagnostics.parser).toBe(format === 'binary' ? 'wasm' : 'javascript');
    expect(snapshot.reconstruction.points3D).toBeUndefined();
    expect([...snapshot.reconstruction.images.values()].every(image => image.points2D.length === 0 && image.numPoints2D === 3)).toBe(true);
    expect(snapshot.point3DIds).toEqual(new BigUint64Array([73n, pointId]));
    expect(snapshot.reconstruction.imageStats).toEqual(computeImageStats(original.images, original.points3D!).imageStats);
    expect(snapshot.reconstruction.imageToPoint3DIds.size).toBe(0);
    expect(new Set(createPointMembershipViews(snapshot.pointMembership!).get(7))).toEqual(new Set([pointId, 73n]));
    expect(snapshot.diagnostics.membershipBytes).toBe(60);
    expect(snapshot.diagnostics.membershipPackMs).toBeGreaterThanOrEqual(0);
    expect(snapshot.reconstruction.connectedImagesIndex.get(7)?.get(42)).toBe(2);
    expect(snapshot.reconstruction.rigData).toEqual(original.rigData);

    const copied = structuredClone(snapshot, { transfer: reconstructionResultTransfers(snapshot) });
    expect(snapshot.positions.byteLength).toBe(0);
    expect(snapshot.pointMembership!.pointIds.byteLength).toBe(0);
    expect([...copied.positions]).toEqual([2, 3, 4, 1, 2, 3]);
    expect(new Set(createPointMembershipViews(copied.pointMembership!).get(42))).toEqual(new Set([pointId, 73n]));
    const observations = await execute(authority, 'observations', { imageIds: [7, 42] });
    expect(observations.get(7)).toEqual(images[0].points2D);
    const exported = await execute(authority, 'export', { format: 'binary' });
    expect(parseImagesBinary(inMemory(exported['images.bin']).buffer as ArrayBuffer).get(7)?.points2D).toEqual(images[0].points2D);
    expect(parsePoints3DBinary(inMemory(exported['points3D.bin']).buffer as ArrayBuffer)).toEqual(original.points3D);
  });

  it('preserves export fidelity through transform, deletion, camera conversion, and all export formats', async () => {
    const authority = owner();
    await execute(authority, 'load', files(format));
    const previewExport = await execute(authority, 'export', { format: 'binary', transform: { ...createIdentityEuler(), scale: 2, translationX: 5 } });
    expect(parsePoints3DBinary(inMemory(previewExport['points3D.bin']).buffer as ArrayBuffer).get(pointId)?.xyz).toEqual([7, 4, 6]);
    const transformed = await execute(authority, 'transform', { transform: { ...createIdentityEuler(), scale: 2, translationX: 5 } });
    const pointIndex = [...transformed.point3DIds].indexOf(pointId);
    expect(transformed.positions.slice(pointIndex * 3, pointIndex * 3 + 3)).toEqual(new Float32Array([7, 4, 6]));
    expect(transformed.reconstruction.points3D).toBeUndefined();
    const deleted = await execute(authority, 'deleteImages', { imageIds: [42] });
    expect(deleted.reconstruction.images.has(42)).toBe(false);
    expect(deleted.trackLengths).toEqual(new Uint32Array([1, 1]));
    expect(createPointMembershipViews(deleted.pointMembership!).has(42)).toBe(false);
    expect(new Set(createPointMembershipViews(deleted.pointMembership!).get(7))).toEqual(new Set([pointId, 73n]));
    expect(deleted.reconstruction.globalStats.totalObservations).toBe(2);
    expect(deleted.reconstruction.rigData?.frames.has(42)).toBe(false);
    const converted = { ...camera, modelId: CameraModelId.SIMPLE_PINHOLE, params: [500, 320, 240] };
    await execute(authority, 'updateCameras', { cameras: new Map([[9, converted]]) });
    const exported = await execute(authority, 'export', { format: 'binary' });
    expect(parseCamerasBinary(inMemory(exported['cameras.bin']).buffer as ArrayBuffer).get(9)).toEqual(converted);
    const exportedImages = parseImagesBinary(inMemory(exported['images.bin']).buffer as ArrayBuffer);
    const exportedPoints = parsePoints3DBinary(inMemory(exported['points3D.bin']).buffer as ArrayBuffer);
    for (const point of exportedPoints.values()) for (const track of point.track) {
      expect(exportedImages.get(track.imageId)?.points2D[track.point2DIdx].point3DId).toBe(point.point3DId);
    }
    expect(parseFramesBinary(inMemory(exported['frames.bin']).buffer as ArrayBuffer).get(7)?.rigFromWorld.tvec).toEqual([-5, 0, 0]);
    const text = await execute(authority, 'export', { format: 'text' });
    expect(parseImagesText(new TextDecoder().decode(inMemory(text['images.txt']))).get(7)?.points2D).toEqual(images[0].points2D);
    expect(new TextDecoder().decode(inMemory((await execute(authority, 'export', { format: 'ply' }))['points.ply']))).toContain('element vertex 2');
  });
});

class WindowedFile extends File {
  offline = false;
  maxRead = 2 * 1024 * 1024;
  override arrayBuffer(): Promise<ArrayBuffer> { throw new Error('Unexpected whole-file read'); }
  override slice(start = 0, end = this.size, type?: string): Blob {
    if (this.offline) throw new Error('Source temporarily offline');
    if (end - start > this.maxRead) throw new Error('Oversized source read');
    return super.slice(start, end, type);
  }
}

const exactId = 2n ** 63n + 17n;
const exactX = 1.000000000012345;
const pagedView: PointViewRequest = {
  clip: [0.01, 0, 0, 0, 0, 0.01, 0, 0, 0, 0, 0.01, 0, 0, 0, 0, 1],
  limit: 10, minTrackLength: 1, maxReprojectionError: Infinity, thinning: 0, selectedImageId: null,
};

// A repeated immutable Blob supplies the large unmatched region. Only the
// first image spans many windows; after deletion the remaining file is sparse.
function pagedFiles(glomap = false) {
  const poses = new Map(original.images);
  for (const [id, image] of poses) {
    const features = image.points2D.slice();
    features[0] = { ...features[0], point3DId: exactId };
    if (glomap && id === 42) features[2] = { ...features[2], point3DId: -1n };
    poses.set(id, { ...image, points2D: features });
  }
  const bytes = new Uint8Array(writeImagesBinary(poses));
  const { offset, count } = indexImageBuffer(bytes.buffer).get(7)!;
  const end = offset + count * 24;
  const rows = 65536, padding = new Uint8Array(rows * 24);
  for (let index = 0; index < rows; index++) padding.fill(255, index * 24 + 16, index * 24 + 24);
  const block = new File([padding], 'unassigned');
  const blocks = Math.ceil(PAGED_POINT_BYTES / block.size);
  const total = count + rows * blocks;
  new DataView(bytes.buffer).setBigUint64(offset - 8, BigInt(total), true);
  const imagesFile = new WindowedFile([bytes.subarray(0, end), ...Array<File>(blocks).fill(block), bytes.subarray(end)], 'IMAGES.BIN');
  const source = new Map(original.points3D!);
  source.delete(pointId);
  source.set(exactId, { ...points[0], point3DId: exactId, xyz: [exactX, 1, 0] });
  source.set(73n, { ...points[1], xyz: [2, 1, 0] });
  source.set(91n, buildPoint3D({ point3DId: 91n, xyz: [1, 2, 0], track: [] }));
  const points3DFile = new WindowedFile([writePoints3DBinary(source)], 'POINTS3D.BIN');
  return { input: { ...files('binary'), imagesFile, points3DFile }, total };
}

it('reuses both unchanged binary files when every track already has its reciprocal feature ID', async () => {
  const authority = owner(), { input } = pagedFiles();
  await execute(authority, 'load', input);
  const unchanged = await execute(authority, 'export', { format: 'binary' });
  expect(unchanged['images.bin']).toBe(input.imagesFile);
  expect(unchanged['points3D.bin']).toBe(input.points3DFile);
});

it('keeps GLOMAP feature windows, exact IDs and an independent floor sample through transfers and paged edits', async () => {
  const authority = owner(), { input, total } = pagedFiles(true);
  const loaded = await execute(authority, 'load', input);
  const snapshot = structuredClone(loaded, { transfer: reconstructionResultTransfers(loaded) });
  expect(loaded.precisePositions?.byteLength).toBe(0);
  expect(snapshot.diagnostics).toMatchObject({ parser: 'paged', retainedImageBufferBytes: 0, wasmHeapBytes: null });
  expect(snapshot.reconstruction.points3D).toBeUndefined();
  expect(snapshot.reconstruction.globalStats).toMatchObject({ totalPoints: 3, totalObservations: 4 });
  expect(snapshot.reconstruction.observationIntegrity).toMatchObject({ status: 'valid', checkedObservations: total + 3 });
  expect(snapshot.reconstruction.images.get(7)).toMatchObject({ numPoints2D: total, points2D: [] });
  expect(snapshot.precisePositions?.[snapshot.point3DIds.indexOf(exactId) * 3]).toBe(exactX);
  expect((await execute(authority, 'imageConnections', { imageId: 7 })).get(42)).toBe(2);
  expect([...(await execute(authority, 'previewMembership', { imageId: 7 }))]).toEqual([...snapshot.point3DIds].filter(id => id !== 91n));
  await expect(execute(authority, 'observations', { imageIds: [7] })).rejects.toThrow('bounded observation pages');
  expect(await execute(authority, 'observationPage', { imageId: 7, first: total - 1, count: 1 }))
    .toEqual([{ xy: [0, 0], point3DId: -1n }]);
  const late = await execute(authority, 'observationPage', { imageId: 42, first: 0, count: 3 });
  expect(late.map(point => point.point3DId)).toEqual([exactId, -1n, 73n]);
  await expect(execute(authority, 'observationPage', { imageId: 42, first: 2, count: 2 })).rejects.toThrow('Invalid observation page');
  const floor = await execute(authority, 'floor', { transform: createIdentityEuler(), params: { distanceThreshold: 0.1, sampleCount: 3 } });
  expect(floor.distances).toHaveLength(3);
  expect(floor.distances?.every(distance => distance === 0)).toBe(true);

  const view = await execute(authority, 'pointView', pagedView);
  expect(new Set(view.point3DIds)).toEqual(new Set([73n, exactId, 91n]));
  // A failed re-analysis must not invalidate the existing spatial index. Keep
  // the source offline until the old revision has rendered another page.
  input.points3DFile.offline = true;
  await expect(execute(authority, 'transform', { transform: { ...createIdentityEuler(), scale: 30 } })).rejects.toThrow('offline');
  expect((await execute(authority, 'pointView', pagedView)).precisePositions).toEqual(view.precisePositions);
  input.points3DFile.offline = false;

  const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
  const release = PointViewIndex.prototype.dispose;
  vi.spyOn(PointViewIndex.prototype, 'dispose').mockImplementationOnce(async function (this: PointViewIndex) {
    await release.call(this);
    throw new Error('Temporary storage unlink failed');
  });
  const deleted = await execute(authority, 'deleteImages', { imageIds: [7] });
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('point index'), expect.any(Error));
  expect(deleted.revision).toBe(snapshot.revision + 1);
  expect(deleted.reconstruction.rigData?.frames.has(7)).toBe(false);
  expect(snapshot.reconstruction.rigData?.frames.has(7)).toBe(true);
  expect(deleted.reconstruction.globalStats).toMatchObject({ totalPoints: 3, totalObservations: 2 });
  expect(await execute(authority, 'histogram', { type: 'trackLength' })).toMatchObject({ total: 0, mean: 0 });
  await expect(execute(authority, 'observationPage', { imageId: 7, first: 0, count: 1 })).rejects.toThrow('Unknown image');
  await execute(authority, 'transform', { transform: { ...createIdentityEuler(), translationX: 1 } });
  await execute(authority, 'transform', { transform: { ...createIdentityEuler(), scale: 3 } });
  const updated = await execute(authority, 'updateCameras', { cameras: new Map([[9, { ...camera, width: 1280 }]]) });
  expect(updated.reconstruction.cameras.get(9)?.width).toBe(1280);
  const edited = await execute(authority, 'pointView', { ...pagedView, selectedImageId: 42 });
  expect(edited.precisePositions[edited.point3DIds.indexOf(exactId) * 3]).toBe((exactX + 1) * 3);
  expect(edited.trackLengths[edited.point3DIds.indexOf(91n)]).toBe(0);
  expect(new Set(edited.selectedIds)).toEqual(new Set([73n, exactId]));
  expect(snapshot.precisePositions?.[snapshot.point3DIds.indexOf(exactId) * 3]).toBe(exactX);
  await authority.dispose();
  await expect(execute(authority, 'pointView', pagedView)).rejects.toThrow('not paged');
});

it('loads a camera-only paged source without scanning or exposing its dangling observations', async () => {
  const authority = owner(), { input } = pagedFiles();
  input.imagesFile.maxRead = 4096;
  const snapshot = await execute(authority, 'load', { ...input, cameraOnly: true, points3DFile: new File([new Uint8Array(8)], 'points3D.bin') });
  expect(snapshot.paged).toBe(true);
  expect(snapshot.reconstruction.images.get(7)?.numPoints2D).toBe(0);
  expect(snapshot.reconstruction.observationIntegrity).toMatchObject({ status: 'valid', checkedObservations: 0 });
  expect(await execute(authority, 'observations', { imageIds: [7] })).toEqual(new Map([[7, []]]));
  expect((await execute(authority, 'pointView', pagedView)).positions).toHaveLength(0);
});

it.each(['points3DFile', 'imagesFile'] as const)('cancels an unresolved paged %s header without waiting for the Blob', async key => {
  const authority = owner(), input = files('binary');
  const file = input[key], header = file.slice(0, 8), original = await header.arrayBuffer();
  Object.defineProperty(file, 'size', { value: 2 ** 33 });
  const started = Promise.withResolvers<void>(), release = Promise.withResolvers<ArrayBuffer>();
  vi.spyOn(header, 'arrayBuffer').mockImplementation(() => { started.resolve(); return release.promise; });
  vi.spyOn(file, 'slice').mockReturnValueOnce(header);
  const controller = new AbortController();
  const loading = authority.execute({ requestId: 1, generation: 1, operation: 'load', payload: input }, () => undefined, controller.signal);
  await started.promise;
  controller.abort();
  try { await expect(loading).rejects.toMatchObject({ name: 'AbortError' }); }
  finally { release.resolve(original); }
  await expect(execute(authority, 'observations', { imageIds: [7] })).rejects.toThrow('no loaded dataset');
});

it.each(['cleanup', 'progress'])('does not start a detached paged scan when disposed during %s', async phase => {
  const authority = owner(), input = files('binary');
  Object.defineProperty(input.points3DFile, 'size', { value: 2 ** 33 });
  const reads = vi.spyOn(input.points3DFile, 'slice');
  const loading = authority.execute({ requestId: 1, generation: 1, operation: 'load', payload: input }, () => {
    if (phase === 'progress') void authority.dispose();
  });
  if (phase === 'cleanup') void authority.dispose();
  await expect(loading).rejects.toMatchObject({ name: 'AbortError' });
  expect(reads).not.toHaveBeenCalled();
});

it('detaches completed load and request signals even without AbortSignal.any', async () => {
  const native = Object.getOwnPropertyDescriptor(AbortSignal, 'any');
  Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true });
  try {
    const authority = owner(), { input } = pagedFiles();
    const load = new AbortController(), reads = new AbortController();
    const add = vi.spyOn(reads.signal, 'addEventListener'), remove = vi.spyOn(reads.signal, 'removeEventListener');
    const payload = { ...input, cameraOnly: true, points3DFile: new File([new Uint8Array(8)], 'points3D.bin') };
    await authority.execute({ generation: 1, requestId: 1, operation: 'load', payload }, () => undefined, load.signal);
    // Completing a load ends the caller's ownership of its signal.
    load.abort();
    const first = { generation: 1, requestId: 2, operation: 'observationPage', payload: { imageId: 7, first: 0, count: 0 } } as const;
    expect(await authority.execute(first, () => undefined, reads.signal)).toEqual([]);
    const invalid = { ...first, requestId: 3, payload: { ...first.payload, count: 1 } };
    await expect(authority.execute(invalid, () => undefined, reads.signal)).rejects.toThrow('Invalid observation page');
    expect(add.mock.calls.length).toBeGreaterThan(0);
    for (const [type, listener] of add.mock.calls) expect(remove).toHaveBeenCalledWith(type, listener);
    expect(reads.signal.aborted).toBe(false);
    expect((await execute(authority, 'histogram', { type: 'error' })).total).toBe(0);
  } finally {
    if (native) Object.defineProperty(AbortSignal, 'any', native);
    else Reflect.deleteProperty(AbortSignal, 'any');
  }
});

it('rejects an impossible multi-GiB point count from the header even when workers are unavailable', async () => {
  const points3DFile = new WindowedFile([new Uint8Array(8).fill(255)], 'points3D.bin');
  // Only the header should be touched. The declared count cannot possibly fit.
  Object.defineProperty(points3DFile, 'size', { value: 2 ** 33 });
  points3DFile.maxRead = 8;
  vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
  const service = new ReconstructionService({ ...files('binary'), points3DFile }, { workerFactory: null });
  await expect(service.load()).rejects.toThrow('binary point count');
  expect(service.isDisposed).toBe(true);
});

it('rejects malformed data and releases the owner on disposal', async () => {
  const authority = owner();
  const invalid = files('text');
  invalid.camerasFile = new File([new Uint8Array(2)], 'cameras.bin');
  await expect(execute(authority, 'load', invalid)).rejects.toThrow();
  authority.dispose();
  await expect(execute(authority, 'observations', { imageIds: [7] })).rejects.toThrow('no loaded dataset');
});
