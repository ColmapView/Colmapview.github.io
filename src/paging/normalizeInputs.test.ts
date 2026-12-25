import { File as NodeFile } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeImagesBinary } from '../parsers/colmapBinaryWriters';
import { parseImagesBinary } from '../parsers/images';
import { indexImageBuffer } from '../parsers/lazyImageFile';
import { checkReconstructionObservations } from '../parsers/observationIntegrity';
import { PHOTOMETRIC_COLMAP_WARNING } from '../parsers/photometricColmap';
import { parsePoints3DBinary } from '../parsers/points3d';
import { buildImage, buildPoint2D } from '../test/builders/colmapBuilders';
import type { ReconstructionLoadFiles } from '../types/reconstructionProtocol';
import { WINDOW_BYTES } from './normalizationIO';
import { isNormalizedInput, normalizePagedInputs } from './normalizeInputs';

beforeEach(() => { vi.stubGlobal('File', NodeFile); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function input(name: string, ...parts: BlobPart[]) {
  const file = new File(parts, name), slice = file.slice.bind(file);
  file.slice = (start = 0, end = file.size) => {
    if (end - start > WINDOW_BYTES) throw new Error('Unbounded input read');
    return slice(start, end);
  };
  file.arrayBuffer = file.text = () => { throw new Error('Whole input read'); };
  return file;
}

function files(points3DFile: File, imagesFile = input('images.bin', new ArrayBuffer(8))): ReconstructionLoadFiles {
  return { camerasFile: input('cameras.txt', ''), imagesFile, points3DFile };
}

/** Positioned writes and leases are observable independently of the File
 * objects, which Node would otherwise keep readable after deletion. */
function storage(writeError?: Error) {
  const active = new Set<string>(), held = new Set<string>(), removed: string[] = [];
  let aborted = 0;
  const directory = {
    async *keys() { yield* active; },
    async removeEntry(name: string) { removed.push(name); active.delete(name); },
    async getFileHandle(name: string) {
      active.add(name);
      const bytes = new Uint8Array(2 * WINDOW_BYTES);
      let size = 0, closed = false;
      return {
        async createWritable() {
          return {
            async write({ position, data }: { position: number; data: Uint8Array }) {
              if (writeError) throw writeError;
              if (data.byteLength > WINDOW_BYTES) throw new Error('Unbounded output write');
              bytes.set(data, position);
              size = Math.max(size, position + data.length);
            },
            async close() { closed = true; },
            async abort() { aborted++; },
          };
        },
        async getFile() {
          if (!closed) throw new Error('Read before close');
          return new File([bytes.subarray(0, size)], name);
        },
      };
    },
  };
  vi.stubGlobal('navigator', {
    storage: { async getDirectory() { return { async getDirectoryHandle() { return directory; } }; } },
    locks: { async request(name: string, options: LockOptions, callback: (lock: Lock | null) => unknown) {
      if (options.ifAvailable) return callback(held.has(name) ? null : { name } as Lock);
      held.add(name);
      try { return await callback({ name } as Lock); } finally { held.delete(name); }
    } },
  });
  return { active, held, removed, get aborted() { return aborted; } };
}

const image = '3 1 0 0 0 123.12345678901235 -1e-11 9 2 camera one.png';
const id = 18446744073709551614n;
const ply = 'ply\nformat ascii 1.0\nelement vertex 1\nproperty double x\nproperty double y\nproperty double z\nend_header\n';

function spilledPly() {
  return input('cloud.ply', ply.replace('vertex 1', 'vertex 21000'), '1 2 3\n'.repeat(21000));
}

describe('paged native input conversion', () => {
  it('retains native files and converts only a text sidecar, including exact uint64 references, UTF-8 and omitted feature rows', async () => {
    const prefix = image + '\r\n4 1 0 0 0 0 0 0 2 ';
    const padding = '#' + 'a'.repeat(WINDOW_BYTES - prefix.length - 4) + '\r\n';
    const original = files(input('points3D.BIN', new ArrayBuffer(8)), input('IMAGES.TXT', padding, prefix, `β two.jpg\r\n.125 2e-3 ${id} 3 4 -1`));
    const normalized = await normalizePagedInputs(original, new AbortController().signal);
    expect(normalized.files.points3DFile).toBe(original.points3DFile);
    expect(normalized.files.camerasFile).toBe(original.camerasFile);
    const buffer = await normalized.files.imagesFile.arrayBuffer(), poses = parseImagesBinary(buffer);
    expect(poses.get(3)).toMatchObject({ name: 'camera one.png', tvec: [123.12345678901235, -1e-11, 9], points2D: [] });
    expect(poses.get(4)?.name).toBe('β two.jpg');
    const range = indexImageBuffer(buffer).get(4)!;
    expect(range.count).toBe(2);
    expect(new DataView(buffer).getBigUint64(range.offset + 16, true)).toBe(id);
    expect(poses.get(4)?.points2D[1]).toEqual({ xy: [3, 4], point3DId: -1n });
    await normalized.dispose();
  });

  it('retains nonfinite feature indices and recovers signed text forms of high-bit point IDs', async () => {
    const points = input('points3D.txt', '-2 1 2 3 4 5 6 0 3 1\n-9223372036854775808 4 5 6 7 8 9 0 3 2');
    const poses = input('images.txt', image, '\nNaN 0 -1 10 20 -2 30 40 -9223372036854775808');
    const normalized = await normalizePagedInputs(files(points, poses), new AbortController().signal);
    const points3D = parsePoints3DBinary(await normalized.files.points3DFile.arrayBuffer());
    const buffer = await normalized.files.imagesFile.arrayBuffer(), images = parseImagesBinary(buffer);
    expect([...points3D.keys()]).toEqual([id, 1n << 63n]);
    expect(images.get(3)?.points2D[0]).toEqual({ xy: [NaN, 0], point3DId: -1n });
    const { offset, count } = indexImageBuffer(buffer).get(3)!;
    expect(count).toBe(3);
    expect(new DataView(buffer).getBigUint64(offset + 24 + 16, true)).toBe(id);
    expect(checkReconstructionObservations({ points3D, images })).toMatchObject({ status: 'valid', checkedObservations: 3 });
    await normalized.dispose();
  });

  it('does not treat a late nonfinite coordinate as a filename or drop a tracked nonfinite feature', async () => {
    const points = input('points3D.txt', '1 1 2 3 4 5 6 0 3 2\n2 1 2 3 4 5 6 0 3 3');
    const poses = input('images.txt', image, '\n1 0 -1 0 0 -1 0 0 1 NaN -Inf 2');
    const normalized = await normalizePagedInputs(files(points, poses), new AbortController().signal);
    const points3D = parsePoints3DBinary(await normalized.files.points3DFile.arrayBuffer());
    const images = parseImagesBinary(await normalized.files.imagesFile.arrayBuffer());
    expect(images.get(3)?.points2D[3]).toEqual({ xy: [NaN, -Infinity], point3DId: 2n });
    expect(checkReconstructionObservations({ points3D, images }).issues.nonfiniteTrackedXY).toBe(1);
    await normalized.dispose();
  });

  it.each(['bad 2 1 3 4 -1', '1 2 invalid 3 4 -1', '1 2 -1 3 4'])('rejects malformed features without renumbering later tracks: %s', async row => {
    const source = files(input('points3D.bin', new ArrayBuffer(8)), input('images.txt', image, '\n', row));
    await expect(normalizePagedInputs(source, new AbortController().signal)).rejects.toThrow(/feature .*images\.txt/);
  });

  it('patches track and observation counts across input and output windows without shifting IDs or rounding doubles', async () => {
    const disk = storage(), signal = new AbortController();
    const xyz = 0.12345678901234566, error = 0.10000000000000002;
    const points = input('points3D.txt', `${id} ${xyz} 0 0 255 128 1 ${error} `,
      '4294967295 4294967294 '.repeat(132000), '3 99\r\n8 0 0 0 1 2 3 .5');
    const images = input('images.txt', image, '\n', `${xyz} -987.00000000003 ${id} `.repeat(45000), '\n9 1 0 0 0 0 0 0 2 last.png\n');
    const normalized = await normalizePagedInputs(files(points, images), signal.signal);
    const { points3DFile, imagesFile } = normalized.files;
    expect(isNormalizedInput(points3DFile)).toBe(true);
    expect(isNormalizedInput(imagesFile)).toBe(true);
    const v = new DataView(await points3DFile.arrayBuffer());
    expect(v.getBigUint64(0, true)).toBe(2n);
    expect(v.getBigUint64(8, true)).toBe(id);
    expect(v.getFloat64(16, true)).toBe(xyz);
    expect(v.getFloat64(43, true)).toBe(error);
    expect(v.getBigUint64(51, true)).toBe(132001n);
    expect(v.getUint32(59, true)).toBe(0xffffffff);
    expect(v.getUint32(63, true)).toBe(0xfffffffe);
    expect(v.getUint32(59 + 132000 * 8 + 4, true)).toBe(99);
    expect(v.getBigUint64(59 + 132001 * 8, true)).toBe(8n);
    const buffer = await imagesFile.arrayBuffer(), ranges = indexImageBuffer(buffer);
    expect(ranges.get(3)?.count).toBe(45000);
    expect(ranges.get(9)?.count).toBe(0);
    const last = ranges.get(3)!.offset + 44999 * 24;
    expect(new DataView(buffer).getFloat64(last, true)).toBe(xyz);
    expect(new DataView(buffer).getBigUint64(last + 16, true)).toBe(id);
    expect(disk.active.size).toBe(2);
    expect(disk.held.size).toBe(2);
    signal.abort(); await normalized.dispose();
    expect(disk.active.size).toBe(0);
    expect(disk.held.size).toBe(0);
    expect(disk.removed).toEqual([expect.stringMatching(/^model-[\da-f-]+$/), expect.stringMatching(/^model-[\da-f-]+$/)]);
  });

  it('uses declared PhoMo columns, ignoring malformed pairs without changing later IDs', async () => {
    const points = input('points3D.txt', '# POINT3D_ID, X, Y, Z, NX, NY, NZ, ALBEDO, R, G, B, ERROR, TRACK[] as (IMAGE_ID, POINT2D_IDX)\n',
      '7 1 2 3 0 0 0 1.5 10 20 30 .25 3x 9 3 0');
    const images = input('images.txt', '# IMAGE_ID, QW, QX, QY, QZ, TX, TY, TZ, SX, SY, SZ, CAMERA_ID, NAME, SCALE, BIAS\n',
      '# POINTS2D[] as (X,Y,INTENSITY,POINT3D_ID)\n3 1 0 0 0 0 0 0 1 2 3 8 camera one.FIT .5 .25\n1 2 .9 7');
    const normalized = await normalizePagedInputs(files(points, images), new AbortController().signal);
    expect(normalized.warnings).toContain(PHOTOMETRIC_COLMAP_WARNING);
    expect(parsePoints3DBinary(await normalized.files.points3DFile.arrayBuffer()).get(7n)).toMatchObject({
      xyz: [1, 2, 3], rgb: [10, 20, 30], error: .25, track: [{ imageId: 3, point2DIdx: 0 }],
    });
    expect(parseImagesBinary(await normalized.files.imagesFile.arrayBuffer()).get(3)).toMatchObject({
      name: 'camera one.FIT', cameraId: 8, points2D: [{ xy: [1, 2], point3DId: 7n }],
    });
    await normalized.dispose();
  });

  it('converts untracked ASCII PLY with lists, source ordinal gaps and a row-major transform; detaches only text feature IDs', async () => {
    const cloud = input('cloud.PLY', ply.replace('vertex 1', 'vertex 2').replace('end_header',
      'property list uint uint views\nproperty float diffuse_red\nproperty float diffuse_green\nproperty float diffuse_blue\nend_header'),
      'NaN 0 0 0 1 1 1\r\n.5 2 -3 2 5 6 0 .5 1');
    const source = files(cloud, input('images.txt', image, '\n.125 1.25 2 3 4 -1'));
    source.plyTransform = [0, -2, 0, 5, 2, 0, 0, 10, 0, 0, 2, 1, 0, 0, 0, 1];
    const normalized = await normalizePagedInputs(source, new AbortController().signal);
    const points = parsePoints3DBinary(await normalized.files.points3DFile.arrayBuffer());
    expect([...points.values()]).toEqual([{ point3DId: 2n, xyz: [1, 11, -5], rgb: [0, 128, 255], error: 0, track: [] }]);
    expect(parseImagesBinary(await normalized.files.imagesFile.arrayBuffer()).get(3)?.points2D).toEqual([
      { xy: [.125, 1.25], point3DId: -1n }, { xy: [3, 4], point3DId: -1n },
    ]);
    expect(normalized.warnings.join(' ')).toContain('disconnected 1 source 3D');
    await normalized.dispose();
  });

  it.each(['binary_little_endian', 'binary_big_endian'])('reads a double split by a window after a PLY list (%s)', async format => {
    const header = `ply\nformat ${format} 1.0\nelement vertex 1\nproperty list uint uchar views\nproperty double x\nproperty double y\nproperty double z\nproperty uchar r\nproperty uchar g\nproperty uchar b\nend_header\n`;
    const little = format === 'binary_little_endian', n = WINDOW_BYTES - header.length - 7;
    const data = new DataView(new ArrayBuffer(4 + n + 27));
    data.setUint32(0, n, little);
    const xyz = [1.0000000000000002, -1234.5678901234567, 3];
    xyz.forEach((x, i) => data.setFloat64(n + 4 + i * 8, x, little));
    data.setUint8(n + 28, 1); data.setUint8(n + 30, 255);
    const images = input('images.bin', writeImagesBinary(new Map([[1, buildImage({ points2D: [buildPoint2D()] })]])));
    const original = files(input('cloud.ply', header, data.buffer), images);
    const normalized = await normalizePagedInputs(original, new AbortController().signal);
    expect(normalized.files.imagesFile).toBe(images);
    expect(parsePoints3DBinary(await normalized.files.points3DFile.arrayBuffer()).get(1n)).toMatchObject({ xyz, rgb: [1, 0, 255], track: [] });
    await normalized.dispose();
  });

  it('copies the untouched binary prefix when the first associated PLY feature occurs in a later window', async () => {
    const disk = storage(), count = 44000;
    const header = writeImagesBinary(new Map([[1, buildImage()]]));
    new DataView(header).setBigUint64(header.byteLength - 8, BigInt(count), true);
    const data = new DataView(new ArrayBuffer(count * 24));
    for (let n = 0; n < count; n++) data.setBigInt64(n * 24 + 16, -1n, true);
    data.setFloat64(0, -0.0000000000001, true);
    data.setFloat64(data.byteLength - 16, 0.12345678901234566, true);
    data.setBigUint64(data.byteLength - 8, 1n, true);
    const images = input('images.bin', header, data.buffer);
    const normalized = await normalizePagedInputs(files(input('cloud.ply', ply, '1 2 3'), images), new AbortController().signal);
    const result = await normalized.files.imagesFile.arrayBuffer(), view = new DataView(result);
    expect(indexImageBuffer(result).get(1)).toEqual({ offset: header.byteLength, count });
    expect(view.getFloat64(header.byteLength, true)).toBe(-0.0000000000001);
    expect(view.getFloat64(view.byteLength - 16, true)).toBe(0.12345678901234566);
    expect(view.getBigInt64(view.byteLength - 8, true)).toBe(-1n);
    await normalized.dispose();
    expect(disk.held.size).toBe(0);
  });

  it.each([
    ['points3D.txt', '18446744073709551616 0 0 0 1 2 3 4', /uint64/],
    ['points3D.txt', '-9223372036854775809 0 0 0 1 2 3 4', /uint64/],
    ['points3D.txt', '7 0 0 0 1 2 3 4 4294967296 0', /uint32/],
    ['points3D.txt', '# POINT3D_ID,X,Y,Z,CUSTOM,R,G,B,ERROR\n1 0 0 0 1 2 3 4 5', /column layout/],
    ['cloud.ply', ply.replace('vertex 1', 'vertex 2') + '1 2 3\n', /truncated/],
    ['cloud.ply', ply.replace('end_header', 'property list uint int views\nend_header') + '1 2 3 5 1', /list/],
    ['cloud.ply', ply.replace('end_header', 'f_dc_0 f_dc_1 f_dc_2 opacity scale_0 scale_1 scale_2 rot_0 rot_1 rot_2 rot_3'.split(' ').map(n => `property float ${n}\n`).join('') + 'end_header'), /generic XYZ/],
  ] as const)('rejects unsupported or malformed %s rather than wrapping or falling back to whole input', async (name, body, message) => {
    await expect(normalizePagedInputs(files(input(name, body)), new AbortController().signal)).rejects.toThrow(message);
  });

  it('releases already staged data on a short read of the next input', async () => {
    const disk = storage(), short = input('images.txt', image);
    short.slice = () => new File(['x'], 'partial');
    await expect(normalizePagedInputs(files(spilledPly(), short), new AbortController().signal)).rejects.toThrow(/short read/);
    expect(disk.removed).toHaveLength(1);
    expect(disk.held.size).toBe(0);
  });

  it('rejects a large conversion without OPFS instead of growing an in-memory model', async () => {
    vi.stubGlobal('navigator', {});
    await expect(normalizePagedInputs(files(spilledPly()), new AbortController().signal)).rejects.toThrow(/OPFS/);
  });

  it('omits camera-only feature rows, including when consecutive poses lack the optional blank line', async () => {
    const poses = input('images.txt', `${image}\n4 1 0 0 0 0 0 0 2 second.jpg\n10 20 7\n`);
    const source = files(input('points3D.bin', new ArrayBuffer(8)), poses);
    const normalized = await normalizePagedInputs({ ...source, cameraOnly: true }, new AbortController().signal);
    const images = parseImagesBinary(await normalized.files.imagesFile.arrayBuffer());
    expect([...images.values()].map(pose => [pose.imageId, pose.points2D])).toEqual([[3, []], [4, []]]);
    await normalized.dispose();
  });

  it('aborts and removes a partially written model on storage failure', async () => {
    const disk = storage(new DOMException('Storage full', 'QuotaExceededError'));
    await expect(normalizePagedInputs(files(spilledPly()), new AbortController().signal)).rejects.toMatchObject({ name: 'QuotaExceededError' });
    expect(disk.aborted).toBe(1);
    expect(disk.removed).toHaveLength(1);
    expect(disk.held.size).toBe(0);
  });

  it.each(['AbortError', 'TimeoutError'])('cleans up a stalled read without waiting for the source (%s)', async reason => {
    vi.useFakeTimers();
    const disk = storage(), pending = input('images.txt', image), controller = new AbortController();
    const started = Promise.withResolvers<void>();
    pending.slice = () => {
      const blob = new File([image], 'stalled');
      blob.arrayBuffer = () => { started.resolve(); return new Promise(() => {}); };
      return blob;
    };
    const failure = expect(normalizePagedInputs(files(spilledPly(), pending), controller.signal)).rejects.toMatchObject({ name: reason });
    await started.promise;
    if (reason === 'AbortError') controller.abort();
    else await vi.advanceTimersByTimeAsync(30_000);
    await failure;
    expect(disk.removed).toHaveLength(1);
    expect(disk.held.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
