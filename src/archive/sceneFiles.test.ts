import { Blob as NativeBlob, File as NativeFile } from 'node:buffer';
import { gzipSync } from 'fflate';
import { shouldPageSplat } from '../splat/loaders/pagedSplat';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanupArchiveTemporaryFiles, removeArchiveTemporaryFile } from './temporaryStorage';
import { fetchManifestColmapFiles, fetchManifestFile } from '../dataset/loading/urlLoaderManifestFetch';
import { loadSplatUrlSource } from '../dataset/loading/urlLoaderSplatSource';
import { useReconstructionStore } from '../store/stores/reconstructionStore';
import { buildReconstruction } from '../test/builders';
import { stubStreamStorage } from '../test/streamStorage';
import { preserveSceneDownloads, readDownloadedBlob, readSceneFile, releaseUninstalledSceneFile, retainSceneFile } from './sceneFiles';

const state = useReconstructionStore.getState;
beforeEach(() => {
  vi.stubGlobal('File', NativeFile);
  vi.stubGlobal('Blob', NativeBlob);
  useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
});
afterEach(() => {
  state().clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function body(...parts: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    pull(controller) {
      const part = parts.shift();
      if (part === undefined) controller.close();
      else controller.enqueue(new TextEncoder().encode(part));
    },
  }, { highWaterMark: 0 });
}

describe('scene input storage', () => {
  it('stages an unknown-length manifest input with backpressure and preserves the original bytes and metadata', async () => {
    const { write, files, held } = stubStreamStorage();
    const started = Promise.withResolvers<void>(), resume = Promise.withResolvers<void>();
    write.mockImplementationOnce(async () => { started.resolve(); await resume.promise; });
    const response = new Response(body('first', 'second'), { headers: { 'Content-Type': 'application/octet-stream' } });
    const progress = vi.fn();
    const pending = fetchManifestFile('https://example.com/', 'sparse/0/images.bin', { fetchImpl: async () => response, onProgress: progress });
    await started.promise;
    expect(progress.mock.calls).toEqual([[0, 0], [5, 0]]);
    resume.resolve();
    const file = await pending;
    expect(file.name).toBe('images.bin');
    expect(file.type).toBe('application/octet-stream');
    expect(await file.text()).toBe('firstsecond');
    expect(progress.mock.calls.at(-1)).toEqual([11, 0]);
    expect(files.size).toBe(1);
    await releaseUninstalledSceneFile(file);
    expect(files.size).toBe(0);
    expect(held.size).toBe(0);
  });

  it('does not preallocate a large declared body, or consume it at all when storage is unavailable', async () => {
    const total = 3 * 1024 ** 3;
    const headers = { 'content-length': String(total) };
    const progress = vi.fn();
    const { write } = stubStreamStorage();
    const file = await readSceneFile(new Response(body('first', 'last'), { headers }), 'scan.ply', { onProgress: progress });
    expect(write.mock.calls.map(([bytes]) => bytes.length)).toEqual([5, 4]);
    expect(await file.text()).toBe('firstlast');
    expect(progress).toHaveBeenLastCalledWith(9, total);
    await releaseUninstalledSceneFile(file);

    vi.stubGlobal('navigator', {});
    const cancel = vi.fn(), pull = vi.fn();
    const stream = new ReadableStream<Uint8Array>({ cancel, pull }, { highWaterMark: 0 });
    await expect(readSceneFile(new Response(stream, { headers }), 'scan.ply')).rejects.toThrow(/enable browser storage/i);
    expect(pull).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('moves the buffered prefix into the same stream if a compressed response crosses its declared length', async () => {
    const { write, removeEntry } = stubStreamStorage();
    const response = new Response(body('ab', 'cd', 'e'), { headers: { 'content-length': '2' } });
    const progress = vi.fn();
    const { blob, temporaryName } = await readDownloadedBlob(response, {
      kind: 'download', name: 'images.bin', memoryLimit: 3, onProgress: progress,
    });
    expect(await blob.text()).toBe('abcde');
    expect(progress.mock.calls).toEqual([[0, 2], [2, 2], [4, 2], [5, 2]]);
    expect(write.mock.calls.map(([bytes]) => bytes.length)).toEqual([2, 2, 1]);
    await removeArchiveTemporaryFile(temporaryName!);
    expect(removeEntry).toHaveBeenCalledOnce();
  });

  it.each([undefined, '1'])('caps the real transfer and cancels before EOF without browser storage, Content-Length %s', async length => {
    vi.stubGlobal('navigator', {});
    const cancel = vi.fn();
    const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => controller.enqueue(new Uint8Array([1, 2])));
    const stream = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 });
    const response = new Response(stream, { headers: length ? { 'content-length': length } : {} });
    await expect(readDownloadedBlob(response, { name: 'tile.spz', kind: 'export', memoryLimit: 5 })).rejects.toThrow(/enable browser storage/i);
    expect(pull).toHaveBeenCalledTimes(3);
    expect(cancel).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
  });

  it('cancels a stalled input and releases the partial file and lock', async () => {
    const { abort, removeEntry, held } = stubStreamStorage();
    const cancel = vi.fn(), stalled = Promise.withResolvers<void>();
    const stream = new ReadableStream<Uint8Array>({ pull() { stalled.resolve(); }, cancel }, { highWaterMark: 0 });
    const controller = new AbortController();
    const pending = readSceneFile(new Response(stream), 'points3D.bin', { signal: controller.signal });
    await stalled.promise;
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(cancel).toHaveBeenCalledOnce();
    expect(abort).toHaveBeenCalledOnce();
    expect(removeEntry).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
    expect(held.size).toBe(0);
  });

  it('does not replay a transfer after a partial write fails', async () => {
    const { write, removeEntry, held } = stubStreamStorage();
    write.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new DOMException('Quota exceeded', 'QuotaExceededError'));
    const fetchImpl = vi.fn(async () => new Response(body('one', 'two', 'three')));
    await expect(fetchManifestFile('https://example.com/', 'points3D.bin', { fetchImpl })).rejects.toMatchObject({ name: 'QuotaExceededError' });
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledTimes(2);
    expect(removeEntry).toHaveBeenCalledOnce();
    expect(held.size).toBe(0);
  });
});

describe('installed scene originals', () => {
  it('keeps the same file through finishUrlLoad, edits, a failed replacement and reload; only clear unlinks it', async () => {
    const { files, removeEntry } = stubStreamStorage();
    const signal = state().tryStartUrlLoad()!;
    const loaded = await loadSplatUrlSource('https://example.com/scan.ply', {
      signal, log: vi.fn(), fetchImpl: async () => new Response(body('ply', ' original')),
      setUrlProgress: vi.fn(), setSourceInfo: vi.fn(),
      processFiles: async inputs => {
        state().setDroppedFiles(inputs);
        state().setLoadedFiles({ imageFiles: new Map(), hasMasks: false, splatFile: inputs.get('scan.ply') });
        return true;
      },
    });
    expect(loaded).toBe(true);
    state().finishUrlLoad(signal);
    expect(signal.aborted).toBe(true);
    const original = state().loadedFiles!.splatFile!;
    const [originalName] = files.keys();
    state().setReconstruction(buildReconstruction(), { edited: true });
    // The active view need not show the original; the reload map still owns it.
    state().setLoadedFiles({ imageFiles: new Map(), hasMasks: false });
    await expect(loadSplatUrlSource('https://example.com/rejected.spz', {
      log: vi.fn(), fetchImpl: async () => new Response(body('other')),
      setUrlProgress: vi.fn(), setSourceInfo: vi.fn(), processFiles: async () => false,
    })).resolves.toBe(false);
    expect([...files.keys()]).toEqual([originalName]);
    expect(state().droppedFiles!.get('scan.ply')).toBe(original);
    state().setLoadedFiles({ imageFiles: new Map(), hasMasks: false, splatFile: original });
    state().setDroppedFiles(new Map());
    await releaseUninstalledSceneFile(original);
    expect(await original.text()).toBe('ply original');
    expect(removeEntry).not.toHaveBeenCalledWith(originalName);
    state().clear();
    await vi.waitFor(() => expect(removeEntry).toHaveBeenCalledWith(originalName));
  });

  it('discards both completed and blocked sibling downloads on a required manifest failure', async () => {
    const { files, held } = stubStreamStorage();
    const cancel = vi.fn(), failed = Promise.withResolvers<Response>();
    const blocked = new ReadableStream<Uint8Array>({ cancel });
    const pending = fetchManifestColmapFiles({
      version: 1, baseUrl: 'https://example.com', files: { cameras: 'cameras.bin', images: 'images.bin', points3D: 'points3D.bin' },
    }, {
      setUrlProgress: vi.fn(),
      fetchImpl: async url => url.endsWith('cameras.bin') ? new Response(body('cameras'))
        : url.endsWith('images.bin') ? new Response(blocked) : failed.promise,
    });
    await vi.waitFor(() => expect(files.size).toBe(1));
    failed.resolve(new Response(null, { status: 404 }));
    await expect(pending).rejects.toMatchObject({ type: 'not_found' });
    await vi.waitFor(() => expect(held.size).toBe(0));
    expect(files.size).toBe(0);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('recognizes a large decoded SPZ before publishing a tiny lazy download to the renderer', async () => {
    const header = new Uint8Array(16);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x5053474e, true);
    view.setUint32(4, 2, true);
    view.setUint32(8, 3_500_000, true);
    const bytes = Uint8Array.from(gzipSync(header));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(bytes)));
    state().setLoadedFiles({
      imageFiles: new Map(), hasMasks: false,
      splatFileSources: [{ id: 'dense', path: 'dense.spz', size: bytes.length, url: 'https://example.com/dense.spz' }],
    });
    const activation: boolean[] = [];
    const unsubscribe = useReconstructionStore.subscribe(({ loadedFiles }) => {
      if (loadedFiles?.splatFile) activation.push(shouldPageSplat(loadedFiles.splatFile));
    });
    try {
      await state().selectSplatSource('dense');
      expect(activation[0]).toBe(true);
      const original = state().loadedFiles!.splatFile!;
      expect(new Uint8Array(await original.arrayBuffer())).toEqual(bytes);
    } finally { unsubscribe(); }
  });

  it('keeps the original on a lazy tile switch failure and releases it after a successful switch', async () => {
    const { files } = stubStreamStorage();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(body('first')))
      .mockResolvedValueOnce(new Response(null, { status: 404 })).mockResolvedValueOnce(new Response(body('second'))));
    state().setLoadedFiles({
      imageFiles: new Map(), hasMasks: false,
      splatFileSources: ['a.ply', 'b.ply'].map(path => ({ id: path, path, size: 500_000_000, url: `https://example.com/${path}` })),
    });
    await state().selectSplatSource('a.ply');
    const first = state().loadedFiles!.splatFile!;
    expect(await first.text()).toBe('first');
    expect(state().loadedFiles!.splatFileSources![0].file).toBe(first);
    const [original] = files.keys();
    await state().selectSplatSource('b.ply');
    expect(state().loadedFiles!.splatFile).toBe(first);
    expect(files.has(original)).toBe(true);
    await state().selectSplatSource('b.ply');
    expect(await state().loadedFiles!.splatFile!.text()).toBe('second');
    await vi.waitFor(() => expect(files.has(original)).toBe(false));
    expect(files.size).toBe(1);
    state().clear();
    await vi.waitFor(() => expect(files.size).toBe(0));
  });

  it('lets independent publications finish reading the original after a same-name tile replacement', async () => {
    const { files, removeEntry } = stubStreamStorage();
    const original = await readSceneFile(new Response(body('first')), 'model.ply');
    const [key] = files.keys();
    state().setLoadedFiles({ imageFiles: new Map(), hasMasks: false, splatFile: original });
    const first = retainSceneFile(original)!;
    const second = retainSceneFile(original)!;
    const replacement = await readSceneFile(new Response(body('second')), 'model.ply');
    state().setLoadedFiles({ imageFiles: new Map(), hasMasks: false, splatFile: replacement });
    await first();
    await first();
    await releaseUninstalledSceneFile(original);
    expect(await files.get(key)?.text()).toBe('first');
    await second();
    expect(removeEntry).toHaveBeenCalledExactlyOnceWith(key);
    expect(files.size).toBe(1);
    expect(await state().loadedFiles?.splatFile?.text()).toBe('second');
    state().clear();
    await vi.waitFor(() => expect(files.size).toBe(0));
  });

  it('protects browser handoff on a scene older than the abandoned-export grace period', async () => {
    vi.useFakeTimers();
    const { files, held } = stubStreamStorage();
    const original = await readSceneFile(new Response(body('original')), 'model.ply');
    state().setLoadedFiles({ imageFiles: new Map(), hasMasks: false, splatFile: original });
    vi.setSystemTime(Date.now() + 48 * 60 * 60_000);
    preserveSceneDownloads(original);
    state().clear();
    await cleanupArchiveTemporaryFiles();
    expect(files.size).toBe(1);
    expect(held.size).toBe(1);
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
    expect(files.size).toBe(0);
    expect(held.size).toBe(0);
  });
});
