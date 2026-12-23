import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UrlMediaScheduler } from '../dataset/urlMediaScheduler';
import { assertVfsPath } from './paths';
import type { ExternalUrlBinding, VfsPath } from './types';
import { createUrlTableMount } from './urlTableMount';

describe('createUrlTableMount', () => {
  beforeEach(() => {
    vi.stubGlobal('File', NodeFile);
    vi.stubGlobal('Blob', NodeBlob);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('exposes url-table metadata, lists sorted entries, and handles stat', async () => {
    const bindings = new Map<VfsPath, ExternalUrlBinding>([
      [assertVfsPath('images/002.png'), {
        url: 'https://cdn.example.test/b.png?X-Amz-Signature=sig%2F2&foo=bar+baz',
        filename: 'b.png',
        size: 200,
      }],
      [assertVfsPath('images/001.png'), {
        url: 'https://cdn.example.test/a.png?token=alpha&v=1',
        filename: 'a.png',
      }],
      [assertVfsPath('splats/scene.ply'), {
        url: 'https://bucket.example.test/rev-9/scene.ply?raw=1',
        filename: 'scene.ply',
        size: 4096,
      }],
    ]);
    const mount = createUrlTableMount(bindings, {
      id: 'manifest-urls',
      modelSubdir: assertVfsPath('sparse/0'),
    });

    // External mutations should not affect the mount.
    bindings.clear();

    expect(mount.id).toBe('manifest-urls');
    expect(mount.kind).toBe('url-table');
    expect(mount.readonly).toBe(true);
    expect(mount.enumerable).toBe(true);
    expect(mount.modelSubdir).toBe('sparse/0');

    expect(await mount.list()).toEqual([
      { path: 'images/001.png', size: 0, kind: 'file' },
      { path: 'images/002.png', size: 200, kind: 'file' },
      { path: 'splats/scene.ply', size: 4096, kind: 'file' },
    ]);
    expect((await mount.list(assertVfsPath('images'))).map(s => s.path)).toEqual([
      'images/001.png',
      'images/002.png',
    ]);
    expect(await mount.stat(assertVfsPath('images/002.png'))).toEqual({
      path: 'images/002.png',
      size: 200,
      kind: 'file',
    });
    expect(await mount.stat(assertVfsPath('images/absent.png'))).toBeNull();
  });

  it('preserves exact URLs and query strings verbatim across readFile, readRange, and openSeekableFile', async () => {
    const exactUrl = 'https://cdn.example.test/path%20with%20spaces/frame%231.png?X-Amz-Signature=a%2Fb%3Dc&keep=1+2&empty=';
    const bindings = new Map<VfsPath, ExternalUrlBinding>([
      [assertVfsPath('images/frame #1.png'), { url: exactUrl, filename: 'frame #1.png', size: 6 }],
    ]);

    const seenUrls: string[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      seenUrls.push(url);
      if (init?.headers && (init.headers as Record<string, string>).Range) {
        return new Response(new Uint8Array([2, 3, 4]), {
          status: 206,
          headers: { 'content-range': 'bytes 1-3/6' },
        });
      }
      return new Response(new Uint8Array([1, 2, 3, 4, 5, 6]), {
        status: 200,
        headers: { 'content-type': 'image/png', 'content-length': '6' },
      });
    });

    const mount = createUrlTableMount(bindings, { fetchImpl: fetchImpl as unknown as typeof fetch });

    const file = await mount.readFile(assertVfsPath('images/frame #1.png'));
    expect(file?.name).toBe('frame #1.png');
    expect(new Uint8Array(await file!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4, 5, 6]));

    const range = await mount.readRange(assertVfsPath('images/frame #1.png'), 1, 3);
    expect(range).toEqual(new Uint8Array([2, 3, 4]));

    const seekable = await mount.openSeekableFile(assertVfsPath('images/frame #1.png'));
    expect(seekable?.name).toBe('frame #1.png');
    expect(new Uint8Array(await seekable!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4, 5, 6]));

    expect(seenUrls).toEqual([exactUrl, exactUrl, exactUrl]);
  });

  it('routes readFile via scheduler with exact verbatim URL and returns null for unbound paths', async () => {
    const exactUrl = 'https://cdn.example.test/raw.jpg?sig=Keep%2BMe&a=1';
    const bindings = new Map<VfsPath, ExternalUrlBinding>([
      [assertVfsPath('images/raw.jpg'), { url: exactUrl, filename: 'raw.jpg' }],
    ]);
    const transfer = vi.fn().mockResolvedValue({
      kind: 'success',
      blob: new Blob([new Uint8Array([7, 8, 9])], { type: 'image/jpeg' }),
    });
    const scheduler = { transfer } as unknown as UrlMediaScheduler;
    const mount = createUrlTableMount(bindings, { scheduler });

    const file = await mount.readFile(assertVfsPath('images/raw.jpg'), { priority: 'visible', maxBytes: 512 });
    expect(file?.name).toBe('raw.jpg');
    expect(new Uint8Array(await file!.arrayBuffer())).toEqual(new Uint8Array([7, 8, 9]));
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(transfer.mock.calls[0][0]).toBe(exactUrl);
    expect(transfer.mock.calls[0][1].maxBytes).toBe(512);

    expect(await mount.readFile(assertVfsPath('images/missing.jpg'))).toBeNull();
    expect(await mount.readRange(assertVfsPath('images/missing.jpg'), 0, 4)).toBeNull();
    expect(await mount.openSeekableFile(assertVfsPath('images/missing.jpg'))).toBeNull();
    expect(transfer).toHaveBeenCalledTimes(1);
  });

  it('enforces maxBytes and range bounds errors on custom fetchImpl', async () => {
    const bindings = new Map<VfsPath, ExternalUrlBinding>([
      [assertVfsPath('data.bin'), { url: 'https://example.test/data.bin?v=1', filename: 'data.bin' }],
    ]);
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(new Uint8Array(32), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1]), { status: 206 }));
    const mount = createUrlTableMount(bindings, { fetchImpl: fetchImpl as unknown as typeof fetch });

    await expect(mount.readFile(assertVfsPath('data.bin'), { maxBytes: 8 })).rejects.toThrow(/budget/);
    await expect(mount.readRange(assertVfsPath('data.bin'), 0, 4)).rejects.toThrow(/Truncated range/);
    await expect(mount.readRange(assertVfsPath('images/missing.jpg'), -1, 4)).rejects.toThrow(RangeError);
  });
});
