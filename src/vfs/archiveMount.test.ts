import { describe, expect, it, vi } from 'vitest';
import type { ArchiveEntry, ArchiveExtractOptions, ArchiveFileEntry, ArchiveReader } from '../archive/types';
import { createArchiveMount } from './archiveMount';
import { assertVfsPath } from './paths';

function attachBlobReaders<T extends Blob>(blob: T, bytes: Uint8Array<ArrayBuffer>): T {
  // jsdom's Blob/File lack arrayBuffer() and text(), including on values returned by slice().
  if (typeof blob.arrayBuffer !== 'function') {
    Object.defineProperties(blob, {
      arrayBuffer: {
        configurable: true,
        value: async () => bytes.slice().buffer,
      },
      text: {
        configurable: true,
        value: async () => new TextDecoder().decode(bytes),
      },
      slice: {
        configurable: true,
        value: (start?: number, end?: number, contentType?: string) => {
          const sliced = bytes.slice(start, end);
          return attachBlobReaders(new Blob([sliced], { type: contentType ?? '' }), sliced);
        },
      },
    });
  }
  return blob;
}

function makeTestFile(bytes: Uint8Array<ArrayBuffer>, name: string, lastModified: number): File {
  return attachBlobReaders(new File([bytes], name, { lastModified }), bytes);
}

function makeEntry(
  name: string,
  content: string | Uint8Array<ArrayBuffer>,
  options?: { size?: number; lastModified?: number; extract?: ArchiveEntry['extract'] },
): ArchiveEntry {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const lastModified = options?.lastModified ?? 1_700_000_000_000;
  const defaultExtract = async (extractOptions?: ArchiveExtractOptions): Promise<File> => {
    extractOptions?.signal?.throwIfAborted();
    return makeTestFile(bytes, name, lastModified);
  };
  return {
    name,
    size: options?.size ?? bytes.byteLength,
    lastModified,
    extract: options?.extract ?? vi.fn(defaultExtract),
    extractPreview: vi.fn(defaultExtract),
  };
}

function makeReader(entries: ArchiveFileEntry[]): ArchiveReader & { close: ReturnType<typeof vi.fn<() => Promise<void>>> } {
  return {
    getFilesArray: vi.fn(async () => entries),
    close: vi.fn(async () => {}),
  };
}

describe('createArchiveMount', () => {
  it('lists sorted stats, filters by prefix, and stats entries', async () => {
    const imgB = makeEntry('b.jpg', 'bbbb', { lastModified: 200 });
    const imgA = makeEntry('a.jpg', 'aa', { lastModified: 100 });
    const otherDir = makeEntry('c.jpg', 'ccc', { lastModified: 300 });
    const sparse = makeEntry('cameras.bin', '12345', { lastModified: 400 });
    const reader = makeReader([
      { path: 'images', file: imgB },
      { path: 'sparse/0', file: sparse },
      { path: 'images_2', file: otherDir },
      { path: './images', file: imgA },
    ]);

    const mount = await createArchiveMount(reader, {
      id: 'scene-zip',
      modelSubdir: assertVfsPath('sparse/0'),
    });

    expect(mount.id).toBe('scene-zip');
    expect(mount.kind).toBe('archive');
    expect(mount.readonly).toBe(true);
    expect(mount.enumerable).toBe(true);
    expect(mount.modelSubdir).toBe('sparse/0');
    expect(mount.collisions).toEqual([]);

    expect(await mount.list()).toEqual([
      { path: 'images/a.jpg', size: 2, lastModified: 100, kind: 'file', fingerprint: '2:100' },
      { path: 'images/b.jpg', size: 4, lastModified: 200, kind: 'file', fingerprint: '4:200' },
      { path: 'images_2/c.jpg', size: 3, lastModified: 300, kind: 'file', fingerprint: '3:300' },
      { path: 'sparse/0/cameras.bin', size: 5, lastModified: 400, kind: 'file', fingerprint: '5:400' },
    ]);

    expect(await mount.list(assertVfsPath('images'))).toEqual([
      { path: 'images/a.jpg', size: 2, lastModified: 100, kind: 'file', fingerprint: '2:100' },
      { path: 'images/b.jpg', size: 4, lastModified: 200, kind: 'file', fingerprint: '4:200' },
    ]);

    expect(await mount.stat(assertVfsPath('sparse/0/cameras.bin'))).toEqual({
      path: 'sparse/0/cameras.bin',
      size: 5,
      lastModified: 400,
      kind: 'file',
      fingerprint: '5:400',
    });
    expect(await mount.stat(assertVfsPath('missing.txt'))).toBeNull();
    expect(await mount.stat('../escape' as never)).toBeNull();
  });

  it('detects normalized path collisions and keeps the first raw entry', async () => {
    const first = makeEntry('a.png', 'first');
    const second = makeEntry('a.png', 'second');
    const backslash = makeEntry('b.png', 'backslash');
    const forward = makeEntry('b.png', 'forward');
    const reader = makeReader([
      { path: 'images', file: first },
      { path: './images', file: second },
      { path: 'images\\sub', file: backslash },
      { path: 'images/sub', file: forward },
      { path: 'images', file: makeEntry('A.png', 'upper') },
      { path: '..', file: makeEntry('ignored.png', 'bad') },
    ]);

    const mount = await createArchiveMount(reader);

    expect(mount.collisions).toEqual([
      { canonical: 'images/a.png', originals: ['images/a.png', './images/a.png'] },
      { canonical: 'images/sub/b.png', originals: ['images\\sub/b.png', 'images/sub/b.png'] },
    ]);
    expect(await (await mount.readFile(assertVfsPath('images/a.png')))?.text()).toBe('first');
    expect(await (await mount.readFile(assertVfsPath('images/sub/b.png')))?.text()).toBe('backslash');
    expect(await mount.readFile(assertVfsPath('ignored.png'))).toBeNull();
  });

  it('enforces maxBytes before calling extract and after extraction for misleading metadata', async () => {
    const bigEntry = makeEntry('big.bin', '0123456789');
    const lyingEntry = makeEntry('lying.bin', '0123456789', { size: 4 });
    const reader = makeReader([
      { path: '', file: bigEntry },
      { path: '', file: lyingEntry },
    ]);
    const mount = await createArchiveMount(reader);

    const onErrorPre = vi.fn();
    await expect(
      mount.readFile(assertVfsPath('big.bin'), { maxBytes: 5, onError: onErrorPre }),
    ).rejects.toThrow('big.bin exceeds the 5 byte read budget.');
    expect(bigEntry.extract).not.toHaveBeenCalled();
    expect(onErrorPre).toHaveBeenCalledExactlyOnceWith({
      kind: 'network',
      message: 'big.bin exceeds the 5 byte read budget.',
    });

    const onErrorPost = vi.fn();
    await expect(
      mount.readFile(assertVfsPath('lying.bin'), { maxBytes: 5, onError: onErrorPost }),
    ).rejects.toThrow('lying.bin exceeds the 5 byte read budget.');
    expect(lyingEntry.extract).toHaveBeenCalledOnce();
    expect(onErrorPost).toHaveBeenCalledExactlyOnceWith({
      kind: 'network',
      message: 'lying.bin exceeds the 5 byte read budget.',
    });

    // Observer errors must not hide the budget error.
    await expect(
      mount.readFile(assertVfsPath('big.bin'), {
        maxBytes: 5,
        onError: () => {
          throw new Error('observer boom');
        },
      }),
    ).rejects.toThrow('big.bin exceeds the 5 byte read budget.');
  });

  it('reads exact byte ranges and rejects invalid or out-of-bounds ranges', async () => {
    const entry = makeEntry('data.bin', 'abcdefghij');
    const reader = makeReader([{ path: '', file: entry }]);
    const mount = await createArchiveMount(reader);

    const slice = await mount.readRange(assertVfsPath('data.bin'), 2, 4);
    expect(slice).not.toBeNull();
    expect(new TextDecoder().decode(slice!)).toBe('cdef');

    const emptyAtEnd = await mount.readRange(assertVfsPath('data.bin'), 10, 0);
    expect(emptyAtEnd).toEqual(new Uint8Array(0));

    expect(await mount.readRange(assertVfsPath('missing.bin'), 0, 2)).toBeNull();

    await expect(mount.readRange(assertVfsPath('data.bin'), -1, 2)).rejects.toThrow(RangeError);
    await expect(mount.readRange(assertVfsPath('data.bin'), 0, -1)).rejects.toThrow(RangeError);
    await expect(mount.readRange(assertVfsPath('data.bin'), 1.5, 2)).rejects.toThrow(RangeError);
    await expect(mount.readRange(assertVfsPath('data.bin'), 0, Number.MAX_SAFE_INTEGER + 1)).rejects.toThrow(RangeError);
    await expect(mount.readRange(assertVfsPath('data.bin'), 11, 0)).rejects.toThrow(RangeError);
    await expect(mount.readRange(assertVfsPath('data.bin'), 8, 3)).rejects.toThrow(RangeError);
  });

  it('delegates openSeekableFile to readFile with options', async () => {
    const extract = vi.fn(async (opts?: ArchiveExtractOptions) => {
      opts?.signal?.throwIfAborted();
      return makeTestFile(new TextEncoder().encode('hello'), 'model.ply', 42);
    });
    const entry = makeEntry('model.ply', 'hello', { lastModified: 42, extract });
    const reader = makeReader([{ path: '', file: entry }]);
    const mount = await createArchiveMount(reader);

    const controller = new AbortController();
    const file = await mount.openSeekableFile(assertVfsPath('model.ply'), {
      priority: 'selected',
      signal: controller.signal,
    });
    expect(file).toBeInstanceOf(File);
    expect(await file?.text()).toBe('hello');
    expect(extract).toHaveBeenCalledExactlyOnceWith({
      priority: 'selected',
      signal: controller.signal,
    });
    expect(await mount.openSeekableFile(assertVfsPath('missing.ply'))).toBeNull();
  });

  it('respects ownsReader on dispose and makes dispose idempotent', async () => {
    const ownedReader = makeReader([{ path: '', file: makeEntry('a.txt', 'a') }]);
    const ownedMount = await createArchiveMount(ownedReader, { ownsReader: true });

    await Promise.all([ownedMount.dispose(), ownedMount.dispose()]);
    await ownedMount.dispose();
    expect(ownedReader.close).toHaveBeenCalledOnce();
    expect(await ownedMount.list()).toEqual([]);
    expect(await ownedMount.stat(assertVfsPath('a.txt'))).toBeNull();
    expect(await ownedMount.readFile(assertVfsPath('a.txt'))).toBeNull();

    const sharedReader = makeReader([{ path: '', file: makeEntry('b.txt', 'b') }]);
    const sharedMount = await createArchiveMount(sharedReader, { ownsReader: false });
    await sharedMount.dispose();
    await sharedMount.dispose();
    expect(sharedReader.close).not.toHaveBeenCalled();
    expect(await sharedMount.list()).toEqual([]);
  });

  it('supports AbortSignal cancellation across creation and operations', async () => {
    const preAborted = new AbortController();
    preAborted.abort(new DOMException('Cancelled', 'AbortError'));

    const reader = makeReader([{ path: '', file: makeEntry('a.txt', 'abc') }]);
    await expect(createArchiveMount(reader, { signal: preAborted.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(reader.getFilesArray).not.toHaveBeenCalled();

    const midController = new AbortController();
    const slowReader: ArchiveReader = {
      getFilesArray: vi.fn(async () => {
        midController.abort(new DOMException('Aborted mid-index', 'AbortError'));
        return [{ path: '', file: makeEntry('a.txt', 'abc') }];
      }),
      close: vi.fn(async () => {}),
    };
    await expect(createArchiveMount(slowReader, { signal: midController.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });

    const mount = await createArchiveMount(reader);
    await expect(mount.list(undefined, preAborted.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await expect(mount.stat(assertVfsPath('a.txt'), preAborted.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await expect(mount.readFile(assertVfsPath('a.txt'), { signal: preAborted.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(mount.readRange(assertVfsPath('a.txt'), 0, 2, { signal: preAborted.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(
      mount.openSeekableFile(assertVfsPath('a.txt'), { signal: preAborted.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
