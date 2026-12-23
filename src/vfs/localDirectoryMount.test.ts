import { File as NodeFile } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { createLocalDirectoryMount } from './localDirectoryMount';
import { assertVfsPath, VFS_ROOT } from './paths';
import type { VfsPath } from './types';

interface MockFileEntry {
  kind: 'file';
  name: string;
  file: File;
  getFileError?: () => Error;
  getFileCalls: number;
  readBytesCalls: number;
}

interface MockDirEntry {
  kind: 'directory';
  name: string;
  children: Map<string, MockFileEntry | MockDirEntry>;
  valuesCalls: number;
  getDirectoryHandleCalls: number;
  getFileHandleCalls: number;
}

function makeTrackedFile(
  name: string,
  content: string | Uint8Array<ArrayBuffer>,
  lastModified = 1700000000000,
): { file: File; entry: MockFileEntry } {
  const file = new NodeFile([content], name, { lastModified }) as unknown as File;
  const entry: MockFileEntry = {
    kind: 'file',
    name,
    file,
    getFileCalls: 0,
    readBytesCalls: 0,
  };
  const originalArrayBuffer = file.arrayBuffer.bind(file);
  const originalStream = file.stream.bind(file);
  const originalText = file.text.bind(file);
  vi.spyOn(file, 'arrayBuffer').mockImplementation(() => {
    entry.readBytesCalls += 1;
    return originalArrayBuffer();
  });
  vi.spyOn(file, 'stream').mockImplementation(() => {
    entry.readBytesCalls += 1;
    return originalStream();
  });
  vi.spyOn(file, 'text').mockImplementation(() => {
    entry.readBytesCalls += 1;
    return originalText();
  });
  return { file, entry };
}

function makeFileHandle(entry: MockFileEntry): FileSystemFileHandle {
  return {
    kind: 'file',
    name: entry.name,
    getFile: vi.fn(async () => {
      entry.getFileCalls += 1;
      if (entry.getFileError) throw entry.getFileError();
      return entry.file;
    }),
    isSameEntry: vi.fn(async () => false),
  } as unknown as FileSystemFileHandle;
}

function makeDir(name: string): MockDirEntry {
  return {
    kind: 'directory',
    name,
    children: new Map(),
    valuesCalls: 0,
    getDirectoryHandleCalls: 0,
    getFileHandleCalls: 0,
  };
}

function makeDirHandle(dir: MockDirEntry): FileSystemDirectoryHandle {
  const handleCache = new Map<string, FileSystemFileHandle | FileSystemDirectoryHandle>();
  const getChildHandle = (child: MockFileEntry | MockDirEntry) => {
    let handle = handleCache.get(child.name);
    if (!handle) {
      handle = child.kind === 'file' ? makeFileHandle(child) : makeDirHandle(child);
      handleCache.set(child.name, handle);
    }
    return handle;
  };

  return {
    kind: 'directory',
    name: dir.name,
    values: vi.fn(async function* () {
      dir.valuesCalls += 1;
      for (const child of dir.children.values()) {
        yield getChildHandle(child);
      }
    }),
    getDirectoryHandle: vi.fn(async (name: string) => {
      dir.getDirectoryHandleCalls += 1;
      const child = dir.children.get(name);
      if (!child) throw new DOMException(`Directory not found: ${name}`, 'NotFoundError');
      if (child.kind !== 'directory') throw new DOMException(`Not a directory: ${name}`, 'TypeMismatchError');
      return getChildHandle(child) as FileSystemDirectoryHandle;
    }),
    getFileHandle: vi.fn(async (name: string) => {
      dir.getFileHandleCalls += 1;
      const child = dir.children.get(name);
      if (!child) throw new DOMException(`File not found: ${name}`, 'NotFoundError');
      if (child.kind !== 'file') throw new DOMException(`Not a file: ${name}`, 'TypeMismatchError');
      return getChildHandle(child) as FileSystemFileHandle;
    }),
    isSameEntry: vi.fn(async () => false),
  } as unknown as FileSystemDirectoryHandle;
}

function buildFixture() {
  const root = makeDir('scene');
  const images = makeDir('images');
  const sparse = makeDir('sparse');
  const sparse0 = makeDir('0');
  const imgA = makeTrackedFile('a.jpg', 'alpha-bytes', 1000);
  const imgB = makeTrackedFile('b.jpg', 'beta', 2000);
  const cams = makeTrackedFile('cameras.bin', new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), 3000);

  images.children.set('b.jpg', imgB.entry);
  images.children.set('a.jpg', imgA.entry);
  sparse0.children.set('cameras.bin', cams.entry);
  sparse.children.set('0', sparse0);
  root.children.set('images', images);
  root.children.set('sparse', sparse);

  return {
    root,
    images,
    sparse,
    sparse0,
    imgA: imgA.entry,
    imgB: imgB.entry,
    cams: cams.entry,
    rootHandle: makeDirHandle(root),
  };
}

describe('createLocalDirectoryMount', () => {
  it('exposes expected mount metadata', () => {
    const { rootHandle } = buildFixture();
    const mount = createLocalDirectoryMount(rootHandle, {
      id: 'local-1',
      modelSubdir: assertVfsPath('sparse/0'),
    });
    expect(mount.id).toBe('local-1');
    expect(mount.kind).toBe('local-dir');
    expect(mount.readonly).toBe(true);
    expect(mount.enumerable).toBe(true);
    expect(mount.modelSubdir).toBe('sparse/0');
  });

  it('lists only the subtree under prefix without reading file bytes', async () => {
    const { rootHandle, images, sparse, imgA, imgB, cams } = buildFixture();
    const mount = createLocalDirectoryMount(rootHandle);

    const listed = await mount.list(assertVfsPath('images'));
    expect(listed).toEqual([
      { path: 'images/a.jpg', size: 11, lastModified: 1000, kind: 'file', fingerprint: '11:1000' },
      { path: 'images/b.jpg', size: 4, lastModified: 2000, kind: 'file', fingerprint: '4:2000' },
    ]);

    expect(images.valuesCalls).toBe(1);
    expect(sparse.valuesCalls).toBe(0);
    expect(cams.getFileCalls).toBe(0);
    expect(imgA.readBytesCalls).toBe(0);
    expect(imgB.readBytesCalls).toBe(0);
  });

  it('stats files and directories lazily without calling values()', async () => {
    const { root, rootHandle, images, sparse, sparse0 } = buildFixture();
    const mount = createLocalDirectoryMount(rootHandle);

    const rootStat = await mount.stat(VFS_ROOT);
    expect(rootStat).toEqual({ path: VFS_ROOT, size: 0, kind: 'directory' });

    const camStat = await mount.stat(assertVfsPath('sparse/0/cameras.bin'));
    expect(camStat).toEqual({
      path: 'sparse/0/cameras.bin',
      size: 10,
      lastModified: 3000,
      kind: 'file',
      fingerprint: '10:3000',
    });

    expect(root.valuesCalls).toBe(0);
    expect(images.valuesCalls).toBe(0);
    expect(sparse.valuesCalls).toBe(0);
    expect(sparse0.valuesCalls).toBe(0);
    expect(sparse.getDirectoryHandleCalls).toBe(1);
    expect(sparse0.getFileHandleCalls).toBe(1);

    // Cached handle avoids re-resolving parent directory/file handle
    await mount.stat(assertVfsPath('sparse/0/cameras.bin'));
    expect(sparse.getDirectoryHandleCalls).toBe(1);
    expect(sparse0.getFileHandleCalls).toBe(1);

    const dirStat = await mount.stat(assertVfsPath('images'));
    expect(dirStat).toEqual({ path: 'images', size: 0, kind: 'directory' });
    expect(await mount.stat(assertVfsPath('missing.txt'))).toBeNull();
    expect(await mount.stat('../escape' as VfsPath)).toBeNull();
  });

  it('surfaces NotReadableError from stat and evicts deleted handles on NotFoundError', async () => {
    const { rootHandle, imgA } = buildFixture();
    const mount = createLocalDirectoryMount(rootHandle);

    expect(await mount.stat(assertVfsPath('images/a.jpg'))).not.toBeNull();

    imgA.getFileError = () => new DOMException('Permission revoked', 'NotReadableError');
    await expect(mount.stat(assertVfsPath('images/a.jpg'))).rejects.toMatchObject({
      name: 'NotReadableError',
      message: expect.stringContaining('images/a.jpg'),
    });

    imgA.getFileError = () => new DOMException('Removed', 'NotFoundError');
    expect(await mount.stat(assertVfsPath('images/a.jpg'))).toBeNull();
  });

  it('skips NotFoundError and NotReadableError entries during list()', async () => {
    const { rootHandle, imgA, imgB } = buildFixture();
    imgA.getFileError = () => new DOMException('Locked', 'NotReadableError');
    imgB.getFileError = () => new DOMException('Gone', 'NotFoundError');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const mount = createLocalDirectoryMount(rootHandle);
      const listed = await mount.list(assertVfsPath('images'));
      expect(listed).toEqual([]);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('reads disk-backed File, enforces maxBytes, and reports read/abort errors via onError', async () => {
    const { rootHandle, imgA } = buildFixture();
    const mount = createLocalDirectoryMount(rootHandle);
    const onError = vi.fn();

    const file = await mount.readFile(assertVfsPath('images/a.jpg'), { onError });
    expect(file).toBe(imgA.file);
    expect(onError).not.toHaveBeenCalled();

    // openSeekableFile returns the same native disk-backed File
    expect(await mount.openSeekableFile(assertVfsPath('images/a.jpg'))).toBe(imgA.file);

    // maxBytes violation
    const tooLarge = await mount.readFile(assertVfsPath('images/a.jpg'), { maxBytes: 5, onError });
    expect(tooLarge).toBeNull();
    expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({
      kind: 'network',
      message: expect.stringContaining('maxBytes'),
    }));

    // Missing file is not an error
    onError.mockClear();
    expect(await mount.readFile(assertVfsPath('images/missing.jpg'), { onError })).toBeNull();
    expect(onError).not.toHaveBeenCalled();

    // NotReadableError surfaced via onError
    imgA.getFileError = () => new DOMException('Disk error', 'NotReadableError');
    expect(await mount.readFile(assertVfsPath('images/a.jpg'), { onError })).toBeNull();
    expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({
      kind: 'network',
      message: expect.stringContaining('NotReadableError'),
    }));

    // Pre-aborted signal throws AbortError consistently with other mounts
    const ac = new AbortController();
    ac.abort(new DOMException('Cancelled by user', 'AbortError'));
    onError.mockClear();
    await expect(mount.readFile(assertVfsPath('images/a.jpg'), { signal: ac.signal, onError })).rejects.toMatchObject({
      name: 'AbortError',
      message: 'Cancelled by user',
    });
  });

  it('reads exact byte ranges and validates bounds', async () => {
    const { rootHandle } = buildFixture();
    const mount = createLocalDirectoryMount(rootHandle);

    const slice = await mount.readRange(assertVfsPath('sparse/0/cameras.bin'), 2, 4);
    expect(slice).toBeInstanceOf(Uint8Array);
    expect(Array.from(slice!)).toEqual([2, 3, 4, 5]);

    const empty = await mount.readRange(assertVfsPath('sparse/0/cameras.bin'), 10, 0);
    expect(empty).toEqual(new Uint8Array(0));

    await expect(mount.readRange(assertVfsPath('sparse/0/cameras.bin'), -1, 2)).rejects.toThrow(RangeError);
    await expect(mount.readRange(assertVfsPath('sparse/0/cameras.bin'), 0, 1.5)).rejects.toThrow(RangeError);
    await expect(mount.readRange(assertVfsPath('sparse/0/cameras.bin'), 8, 5)).rejects.toThrow(RangeError);

    const onError = vi.fn();
    expect(await mount.readRange(assertVfsPath('sparse/0/cameras.bin'), 0, 6, { maxBytes: 4, onError })).toBeNull();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ kind: 'network' }));

    expect(await mount.readRange(assertVfsPath('nope.bin'), 0, 2)).toBeNull();
  });

  it('aborts list() and stat() cleanly when signal is aborted', async () => {
    const { rootHandle } = buildFixture();
    const mount = createLocalDirectoryMount(rootHandle);
    const ac = new AbortController();
    ac.abort(new DOMException('Stop', 'AbortError'));

    await expect(mount.list(VFS_ROOT, ac.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await expect(mount.stat(assertVfsPath('images/a.jpg'), ac.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('clears cached handles on dispose()', async () => {
    const { rootHandle } = buildFixture();
    const mount = createLocalDirectoryMount(rootHandle);

    expect(await mount.list()).toHaveLength(3);
    await mount.dispose();

    expect(await mount.list()).toEqual([]);
    expect(await mount.stat(VFS_ROOT)).toBeNull();
    expect(await mount.stat(assertVfsPath('images/a.jpg'))).toBeNull();
    expect(await mount.readFile(assertVfsPath('images/a.jpg'))).toBeNull();
  });
});
