import { File as NodeFile } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { createDroppedFilesMount } from './droppedFilesMount';
import { assertVfsPath, VFS_ROOT } from './paths';

function makeFile(
  content: string | Uint8Array<ArrayBuffer>,
  name: string,
  options?: { lastModified?: number },
): File {
  return new NodeFile([content], name, options) as unknown as File;
}

describe('createDroppedFilesMount', () => {
  it('exposes metadata, normalizes paths, and detects collisions', async () => {
    const first = new File(['first'], 'a.png', { lastModified: 100 });
    const dup = new File(['dup'], 'a.png', { lastModified: 200 });
    const other = new File(['other'], 'b.png', { lastModified: 300 });
    const files = new Map<string, File>([
      ['images/a.png', first],
      ['./images/a.png', dup],
      ['images\\b.png', other],
      ['../escaped.png', new File(['bad'], 'escaped.png')],
    ]);

    const mount = createDroppedFilesMount(files, {
      id: 'drop-1',
      modelSubdir: assertVfsPath('sparse/0'),
    });

    expect(mount.id).toBe('drop-1');
    expect(mount.kind).toBe('dropped');
    expect(mount.readonly).toBe(true);
    expect(mount.enumerable).toBe(true);
    expect(mount.modelSubdir).toBe('sparse/0');
    expect(mount.collisions).toEqual([
      { canonical: 'images/a.png', originals: ['images/a.png', './images/a.png'] },
    ]);

    expect(await mount.readFile(assertVfsPath('images/a.png'))).toBe(first);
    expect(await mount.readFile(assertVfsPath('images/b.png'))).toBe(other);
    expect(await mount.list()).toEqual([
      { path: 'images/a.png', size: 5, lastModified: 100, kind: 'file', fingerprint: '5:100' },
      { path: 'images/b.png', size: 5, lastModified: 300, kind: 'file', fingerprint: '5:300' },
    ]);
  });

  it('lists by segment prefix and stats files and synthetic directories', async () => {
    const files = new Map<string, File>([
      ['images/001.jpg', new File(['111'], '001.jpg', { lastModified: 1 })],
      ['images_2/002.jpg', new File(['222'], '002.jpg', { lastModified: 2 })],
      ['sparse/0/cameras.bin', new File([new Uint8Array([0, 1, 2, 3, 4])], 'cameras.bin', { lastModified: 3 })],
    ]);
    const mount = createDroppedFilesMount(files);

    const listed = await mount.list(assertVfsPath('images'));
    expect(listed.map((item) => item.path)).toEqual(['images/001.jpg']);

    expect(await mount.stat(VFS_ROOT)).toEqual({ path: VFS_ROOT, size: 0, kind: 'directory' });
    expect(await mount.stat(assertVfsPath('sparse'))).toEqual({ path: 'sparse', size: 0, kind: 'directory' });
    expect(await mount.stat(assertVfsPath('sparse/0'))).toEqual({ path: 'sparse/0', size: 0, kind: 'directory' });
    expect(await mount.stat(assertVfsPath('sparse/0/cameras.bin'))).toEqual({
      path: 'sparse/0/cameras.bin',
      size: 5,
      lastModified: 3,
      kind: 'file',
      fingerprint: '5:3',
    });
    expect(await mount.stat(assertVfsPath('missing'))).toBeNull();
  });

  it('enforces maxBytes, reports abort via onError, and reads exact ranges', async () => {
    const data = new Uint8Array([10, 20, 30, 40, 50, 60]);
    const file = makeFile(data, 'blob.bin', { lastModified: 55 });
    const mount = createDroppedFilesMount(new Map([['blob.bin', file]]));
    const onError = vi.fn();

    expect(await mount.openSeekableFile(assertVfsPath('blob.bin'))).toBe(file);

    expect(await mount.readFile(assertVfsPath('blob.bin'), { maxBytes: 4, onError })).toBeNull();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'network',
      message: expect.stringContaining('maxBytes'),
    }));

    const slice = await mount.readRange(assertVfsPath('blob.bin'), 2, 3);
    expect(Array.from(slice!)).toEqual([30, 40, 50]);

    const empty = await mount.readRange(assertVfsPath('blob.bin'), 6, 0);
    expect(empty).toEqual(new Uint8Array(0));

    await expect(mount.readRange(assertVfsPath('blob.bin'), -1, 1)).rejects.toThrow(RangeError);
    await expect(mount.readRange(assertVfsPath('blob.bin'), 4, 4)).rejects.toThrow(RangeError);

    onError.mockClear();
    expect(await mount.readRange(assertVfsPath('blob.bin'), 0, 5, { maxBytes: 3, onError })).toBeNull();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ kind: 'network' }));

    const ac = new AbortController();
    ac.abort(new DOMException('Cancelled', 'AbortError'));
    onError.mockClear();
    await expect(mount.readFile(assertVfsPath('blob.bin'), { signal: ac.signal, onError })).rejects.toMatchObject({ name: 'AbortError' });
    await expect(mount.list(VFS_ROOT, ac.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await expect(mount.stat(assertVfsPath('blob.bin'), ac.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('clears internal map on dispose()', async () => {
    const mount = createDroppedFilesMount(new Map([['a.txt', new File(['hi'], 'a.txt')]]));
    expect(await mount.list()).toHaveLength(1);

    await mount.dispose();
    expect(await mount.list()).toEqual([]);
    expect(await mount.stat(VFS_ROOT)).toBeNull();
    expect(await mount.readFile(assertVfsPath('a.txt'))).toBeNull();
  });
});
