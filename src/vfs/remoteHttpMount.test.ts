import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaTransferOutcome, UrlMediaScheduler } from '../dataset/urlMediaScheduler';
import { assertVfsPath } from './paths';
import { createRemoteHttpMount, discoverRemotePhotoPaths } from './remoteHttpMount';

function makeMockScheduler(outcome: MediaTransferOutcome): {
  scheduler: UrlMediaScheduler;
  transfer: ReturnType<typeof vi.fn>;
} {
  const transfer = vi.fn().mockResolvedValue(outcome);
  const scheduler = { transfer } as unknown as UrlMediaScheduler;
  return { scheduler, transfer };
}

describe('discoverRemotePhotoPaths', () => {
  it('filters out non-image and auxiliary paths and returns sorted canonical VfsPaths', () => {
    const paths = discoverRemotePhotoPaths([
      'sparse/0/cameras.bin',
      'transforms.json',
      'masks/001.png',
      'depth/001.png',
      'normals/001.png',
      'alpha/001.png',
      'sky_mask/001.png',
      'semantic/001.png',
      'images/b.jpg',
      'images/A.png',
      'images/a.png',
      'images/a.png',
      './images/c.PNG',
      '../outside.png',
    ]);
    expect(paths).toEqual([
      'images/A.png',
      'images/a.png',
      'images/b.jpg',
      'images/c.PNG',
    ]);
  });

  it('returns an empty array if distinct raw paths collide after normalization', () => {
    const paths = discoverRemotePhotoPaths([
      'images/001.png',
      './images/001.png',
      'images/002.png',
    ]);
    expect(paths).toEqual([]);
  });

  it('rejects listings when non-image entries collide', () => {
    const paths = discoverRemotePhotoPaths([
      'images/001.png',
      'sparse\\0\\cameras.bin',
      'sparse/0/cameras.bin',
    ]);
    expect(paths).toEqual([]);
  });
});

describe('createRemoteHttpMount', () => {
  beforeEach(() => {
    vi.stubGlobal('File', NodeFile);
    vi.stubGlobal('Blob', NodeBlob);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('exposes mount metadata and resolves URLs preserving revisions, special chars, and query strings', () => {
    const baseWithSlash = 'https://huggingface.co/datasets/u/d/resolve/pinned-rev/scene/';
    const mount = createRemoteHttpMount({
      baseUrl: baseWithSlash,
      id: 'hf-scene',
      modelSubdir: assertVfsPath('sparse/0'),
    });

    expect(mount.id).toBe('hf-scene');
    expect(mount.kind).toBe('remote');
    expect(mount.readonly).toBe(true);
    expect(mount.enumerable).toBe(false);
    expect(mount.baseUrl).toBe(baseWithSlash);
    expect(mount.modelSubdir).toBe('sparse/0');
    expect(mount.collisions).toEqual([]);
    expect(mount.resolveUrl(assertVfsPath('images/A #?%.png'))).toBe(
      'https://huggingface.co/datasets/u/d/resolve/pinned-rev/scene/images/A%20%23%3F%25.png',
    );

    const signedBase = 'https://storage.example.test/rev-123?token=abc%2Fdef&sig=xyz';
    const signedMount = createRemoteHttpMount({ baseUrl: signedBase });
    expect(signedMount.resolveUrl(assertVfsPath('images/001 #1.jpg'))).toBe(
      'https://storage.example.test/rev-123/images/001%20%231.jpg?token=abc%2Fdef&sig=xyz',
    );

    const signedSlashMount = createRemoteHttpMount({
      baseUrl: 'https://storage.example.test/rev-123/?token=abc&sig=xyz',
    });
    expect(signedSlashMount.resolveUrl(assertVfsPath('sparse/0/cameras.bin'))).toBe(
      'https://storage.example.test/rev-123/sparse/0/cameras.bin?token=abc&sig=xyz',
    );
  });

  it('enumerates sorted entries with known sizes and filters by prefix', async () => {
    const sizes = new Map<string, number>([
      ['images/002.jpg', 2048],
      ['./images/001.jpg', 1024],
    ]);
    const mount = createRemoteHttpMount({
      baseUrl: 'https://example.test/scene/',
      filePaths: ['sparse/0/cameras.bin', 'images/002.jpg', './images/001.jpg'],
      knownSizes: sizes,
    });

    expect(mount.enumerable).toBe(true);
    expect(mount.collisions).toEqual([]);

    const all = await mount.list();
    expect(all).toEqual([
      { path: 'images/001.jpg', size: 1024, kind: 'file' },
      { path: 'images/002.jpg', size: 2048, kind: 'file' },
      { path: 'sparse/0/cameras.bin', size: 0, kind: 'file' },
    ]);

    const images = await mount.list(assertVfsPath('images'));
    expect(images.map(s => s.path)).toEqual(['images/001.jpg', 'images/002.jpg']);

    expect(await mount.stat(assertVfsPath('images/002.jpg'))).toEqual({
      path: 'images/002.jpg',
      size: 2048,
      kind: 'file',
    });
    expect(await mount.stat(assertVfsPath('images/missing.jpg'))).toBeNull();
  });

  it('discards authoritative listing when normalized collisions exist', async () => {
    const mount = createRemoteHttpMount({
      baseUrl: 'https://example.test/scene/',
      filePaths: ['images/a.png', './images/a.png', 'images/b.png'],
    });

    expect(mount.enumerable).toBe(false);
    expect(mount.collisions).toEqual([
      { canonical: 'images/a.png', originals: ['images/a.png', './images/a.png'] },
    ]);
    expect(await mount.list()).toEqual([]);
    expect(await mount.stat(assertVfsPath('images/b.png'))).toBeNull();
  });

  it('returns empty list and null stat without network requests when not enumerable', async () => {
    const fetchImpl = vi.fn();
    const mount = createRemoteHttpMount({
      baseUrl: 'https://example.test/scene/',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(await mount.list()).toEqual([]);
    expect(await mount.stat(assertVfsPath('images/001.png'))).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  describe('scheduler integration', () => {
    it('routes readFile through scheduler on success and preserves priority and maxBytes', async () => {
      const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
      const { scheduler, transfer } = makeMockScheduler({ kind: 'success', blob });
      const fetchImpl = vi.fn();
      const mount = createRemoteHttpMount({
        baseUrl: 'https://example.test/scene/',
        scheduler,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      const file = await mount.readFile(assertVfsPath('images/001.png'), {
        priority: 'selected',
        maxBytes: 1024,
      });
      expect(file).not.toBeNull();
      expect(file?.name).toBe('001.png');
      expect(file?.type).toBe('image/png');
      expect(new Uint8Array(await file!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(transfer).toHaveBeenCalledTimes(1);
      const [calledUrl, callOptions] = transfer.mock.calls[0];
      expect(calledUrl).toBe('https://example.test/scene/images/001.png');
      expect(callOptions.getPriority()).toBe('selected');
      expect(callOptions.maxBytes).toBe(1024);
    });

    it('returns null without calling onError when scheduler reports absent', async () => {
      const { scheduler } = makeMockScheduler({ kind: 'absent' });
      const onError = vi.fn();
      const mount = createRemoteHttpMount({ baseUrl: 'https://example.test/scene/', scheduler });

      const file = await mount.readFile(assertVfsPath('images/missing.png'), { onError });
      expect(file).toBeNull();
      expect(onError).not.toHaveBeenCalled();
    });

    it('calls onError and returns null when scheduler reports failure', async () => {
      const { scheduler } = makeMockScheduler({ kind: 'failure', status: 503, message: 'Unavailable' });
      const onError = vi.fn();
      const mount = createRemoteHttpMount({ baseUrl: 'https://example.test/scene/', scheduler });

      const file = await mount.readFile(assertVfsPath('images/001.png'), { onError });
      expect(file).toBeNull();
      expect(onError).toHaveBeenCalledWith({
        kind: 'http',
        status: 503,
        message: 'Unavailable',
        url: 'https://example.test/scene/images/001.png',
      });
    });

    it('throws AbortError when scheduler reports aborted', async () => {
      const { scheduler } = makeMockScheduler({ kind: 'aborted' });
      const mount = createRemoteHttpMount({ baseUrl: 'https://example.test/scene/', scheduler });

      await expect(mount.readFile(assertVfsPath('images/001.png'))).rejects.toMatchObject({
        name: 'AbortError',
      });
    });

    it('throws before calling scheduler when signal is already aborted', async () => {
      const { scheduler, transfer } = makeMockScheduler({ kind: 'absent' });
      const mount = createRemoteHttpMount({ baseUrl: 'https://example.test/scene/', scheduler });
      const controller = new AbortController();
      controller.abort();

      await expect(
        mount.readFile(assertVfsPath('images/001.png'), { signal: controller.signal }),
      ).rejects.toMatchObject({ name: 'AbortError' });
      expect(transfer).not.toHaveBeenCalled();
    });
  });

  describe('custom fetchImpl readFile', () => {
    it('returns File within maxBytes and rejects oversized responses', async () => {
      const fetchImpl = vi.fn(async () => new Response(new Uint8Array([10, 20, 30]), {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      }));
      const mount = createRemoteHttpMount({
        baseUrl: 'https://example.test/scene/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      const okFile = await mount.readFile(assertVfsPath('images/photo.jpg'), { maxBytes: 10 });
      expect(okFile?.name).toBe('photo.jpg');
      expect(okFile?.type).toBe('image/jpeg');
      expect(new Uint8Array(await okFile!.arrayBuffer())).toEqual(new Uint8Array([10, 20, 30]));

      fetchImpl.mockResolvedValueOnce(new Response(new Uint8Array(20), { status: 200 }));
      await expect(
        mount.readFile(assertVfsPath('images/photo.jpg'), { maxBytes: 10 }),
      ).rejects.toThrow(/budget/);
    });

    it('cancels body and returns null on 404/410 without calling onError', async () => {
      const cancel = vi.fn().mockResolvedValue(undefined);
      const stream = new ReadableStream<Uint8Array>({ start() {}, cancel });
      const fetchImpl = vi.fn().mockResolvedValueOnce(new Response(stream, { status: 404 }));
      const onError = vi.fn();
      const mount = createRemoteHttpMount({
        baseUrl: 'https://example.test/scene/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      expect(await mount.readFile(assertVfsPath('images/missing.jpg'), { onError })).toBeNull();
      expect(cancel).toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();
    });

    it('cancels body, reports HTTP error via onError, and returns null on 500', async () => {
      const cancel = vi.fn().mockResolvedValue(undefined);
      const stream = new ReadableStream<Uint8Array>({ start() {}, cancel });
      const fetchImpl = vi.fn().mockResolvedValueOnce(new Response(stream, { status: 500 }));
      const onError = vi.fn();
      const mount = createRemoteHttpMount({
        baseUrl: 'https://example.test/scene/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      expect(await mount.readFile(assertVfsPath('images/bad.jpg'), { onError })).toBeNull();
      expect(cancel).toHaveBeenCalled();
      expect(onError).toHaveBeenCalledWith({
        kind: 'http',
        status: 500,
        message: 'HTTP 500',
        url: 'https://example.test/scene/images/bad.jpg',
      });
    });
  });

  describe('readRange', () => {
    it('returns empty Uint8Array without fetching when length is 0', async () => {
      const fetchImpl = vi.fn();
      const mount = createRemoteHttpMount({
        baseUrl: 'https://example.test/scene/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      const empty = await mount.readRange(assertVfsPath('model.ply'), 4, 0);
      expect(empty).toEqual(new Uint8Array(0));
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('rejects negative or non-integer offsets and lengths', async () => {
      const mount = createRemoteHttpMount({ baseUrl: 'https://example.test/scene/' });
      await expect(mount.readRange(assertVfsPath('a.bin'), -1, 4)).rejects.toThrow(RangeError);
      await expect(mount.readRange(assertVfsPath('a.bin'), 0, 1.5)).rejects.toThrow(RangeError);
    });

    it('handles 206 partial content and verifies exact byte length', async () => {
      const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
        expect((init?.headers as Record<string, string>).Range).toBe('bytes=2-5');
        return new Response(new Uint8Array([2, 3, 4, 5]), {
          status: 206,
          headers: { 'content-range': 'bytes 2-5/10' },
        });
      });
      const mount = createRemoteHttpMount({
        baseUrl: 'https://example.test/scene/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      const bytes = await mount.readRange(assertVfsPath('model.ply'), 2, 4);
      expect(bytes).toEqual(new Uint8Array([2, 3, 4, 5]));
    });

    it('slices exact range from 200 full responses and rejects oversized bodies', async () => {
      const fetchImpl = vi.fn(async () => new Response(new Uint8Array([0, 1, 2, 3, 4, 5, 6]), {
        status: 200,
      }));
      const mount = createRemoteHttpMount({
        baseUrl: 'https://example.test/scene/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      const bytes = await mount.readRange(assertVfsPath('model.ply'), 2, 3);
      expect(bytes).toEqual(new Uint8Array([2, 3, 4]));
      expect(bytes?.buffer.byteLength).toBe(3);

      fetchImpl.mockResolvedValueOnce(new Response('x'.repeat(100), {
        status: 200,
        headers: { 'content-length': '100' },
      }));
      await expect(
        mount.readRange(assertVfsPath('model.ply'), 0, 4, { maxBytes: 16 }),
      ).rejects.toThrow(/budget/);
    });

    it('returns null on 404 and throws on truncated 206 response', async () => {
      const fetchImpl = vi.fn()
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { status: 206 }));
      const mount = createRemoteHttpMount({
        baseUrl: 'https://example.test/scene/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      expect(await mount.readRange(assertVfsPath('missing.ply'), 0, 4)).toBeNull();
      await expect(mount.readRange(assertVfsPath('short.ply'), 0, 4)).rejects.toThrow(/Truncated range/);
    });
  });

  describe('openSeekableFile', () => {
    it('streams responses through readSceneFile and reports progress', async () => {
      const payload = new Uint8Array([11, 22, 33, 44]);
      const fetchImpl = vi.fn(async () => new Response(payload, {
        status: 200,
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(payload.byteLength),
        },
      }));
      const onProgress = vi.fn();
      const mount = createRemoteHttpMount({
        baseUrl: 'https://example.test/scene/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      const file = await mount.openSeekableFile(assertVfsPath('splats/scene.ply'), { onProgress });
      expect(file).not.toBeNull();
      expect(file?.name).toBe('scene.ply');
      expect(new Uint8Array(await file!.arrayBuffer())).toEqual(payload);
      expect(onProgress).toHaveBeenCalledWith(4, 4);
    });

    it('returns null on 404 and throws on non-OK HTTP status', async () => {
      const fetchImpl = vi.fn()
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(new Response(null, { status: 502 }));
      const mount = createRemoteHttpMount({
        baseUrl: 'https://example.test/scene/',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });

      expect(await mount.openSeekableFile(assertVfsPath('splats/missing.ply'))).toBeNull();
      await expect(mount.openSeekableFile(assertVfsPath('splats/fail.ply'))).rejects.toThrow(/HTTP 502/);
    });
  });
});
