import { describe, expect, it, vi } from 'vitest';
import { VFS_ROOT, VfsPathError, assertVfsPath, hasPrefixVfsPath } from './paths';
import { createSceneVfs } from './sceneVfs';
import type {
  SourceProvenance,
  VfsMount,
  VfsMountKind,
  VfsPath,
  VfsReadOptions,
  VfsStat,
  WritableVfsOverlay,
} from './types';

function readFileText(file: File | null): Promise<string | null> {
  if (file === null) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

function createMemoryMount(
  id: string,
  files: Record<string, string>,
  options: { kind?: VfsMountKind; enumerable?: boolean } = {},
): VfsMount & {
  listCalls: VfsPath[];
  statCalls: VfsPath[];
  readFileCalls: VfsPath[];
  readRangeCalls: Array<{ path: VfsPath; offset: number; length: number }>;
  openSeekableFileCalls: VfsPath[];
  dispose: ReturnType<typeof vi.fn<() => Promise<void>>>;
} {
  const store = new Map<VfsPath, Uint8Array<ArrayBuffer>>();
  const encoder = new TextEncoder();
  for (const [rawPath, content] of Object.entries(files)) {
    const encoded = encoder.encode(content);
    const buffer = new Uint8Array(new ArrayBuffer(encoded.byteLength));
    buffer.set(encoded);
    store.set(assertVfsPath(rawPath), buffer);
  }

  const listCalls: VfsPath[] = [];
  const statCalls: VfsPath[] = [];
  const readFileCalls: VfsPath[] = [];
  const readRangeCalls: Array<{ path: VfsPath; offset: number; length: number }> = [];
  const openSeekableFileCalls: VfsPath[] = [];
  const dispose = vi.fn(async () => {});

  return {
    id,
    kind: options.kind ?? 'dropped',
    readonly: true,
    enumerable: options.enumerable ?? true,
    listCalls,
    statCalls,
    readFileCalls,
    readRangeCalls,
    openSeekableFileCalls,
    async list(prefix = VFS_ROOT, signal?: AbortSignal): Promise<readonly VfsStat[]> {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      listCalls.push(prefix);
      const out: VfsStat[] = [];
      for (const [path, data] of store) {
        if (hasPrefixVfsPath(path, prefix)) {
          out.push({ path, size: data.byteLength, kind: 'file', fingerprint: `${id}:${path}` });
        }
      }
      return out;
    },
    async stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null> {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      statCalls.push(path);
      const data = store.get(path);
      if (!data) return null;
      return { path, size: data.byteLength, kind: 'file', fingerprint: `${id}:${path}` };
    },
    async readFile(path: VfsPath, opts?: VfsReadOptions): Promise<File | null> {
      if (opts?.signal?.aborted) throw opts.signal.reason ?? new DOMException('Aborted', 'AbortError');
      readFileCalls.push(path);
      const data = store.get(path);
      if (!data) return null;
      return new File([data], `${id}:${path}`);
    },
    async readRange(
      path: VfsPath,
      offset: number,
      length: number,
      opts?: VfsReadOptions,
    ): Promise<Uint8Array<ArrayBuffer> | null> {
      if (opts?.signal?.aborted) throw opts.signal.reason ?? new DOMException('Aborted', 'AbortError');
      readRangeCalls.push({ path, offset, length });
      const data = store.get(path);
      if (!data) return null;
      return data.slice(offset, offset + length);
    },
    async openSeekableFile(path: VfsPath, opts?: VfsReadOptions): Promise<File | null> {
      if (opts?.signal?.aborted) throw opts.signal.reason ?? new DOMException('Aborted', 'AbortError');
      openSeekableFileCalls.push(path);
      const data = store.get(path);
      if (!data) return null;
      return new File([data], `seekable:${id}:${path}`);
    },
    dispose,
  };
}

function createMemoryOverlay(initialFiles: Record<string, string> = {}): WritableVfsOverlay & {
  dispose: ReturnType<typeof vi.fn<() => Promise<void>>>;
  write: ReturnType<typeof vi.fn<WritableVfsOverlay['write']>>;
} {
  const store = new Map<VfsPath, Uint8Array<ArrayBuffer>>();
  const encoder = new TextEncoder();
  for (const [rawPath, content] of Object.entries(initialFiles)) {
    const encoded = encoder.encode(content);
    const buffer = new Uint8Array(new ArrayBuffer(encoded.byteLength));
    buffer.set(encoded);
    store.set(assertVfsPath(rawPath), buffer);
  }

  const dispose = vi.fn(async () => {});
  const write = vi.fn<WritableVfsOverlay['write']>(async (path, data, signal) => {
    if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    let bytes: Uint8Array<ArrayBuffer>;
    if (data instanceof Blob) {
      const ab = await data.arrayBuffer();
      bytes = new Uint8Array(ab);
    } else if (ArrayBuffer.isView(data)) {
      bytes = new Uint8Array(new ArrayBuffer(data.byteLength));
      bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    } else {
      const reader = data.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.byteLength;
      }
      bytes = new Uint8Array(new ArrayBuffer(total));
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    }
    store.set(path, bytes);
    return { path, size: bytes.byteLength, kind: 'file', fingerprint: `overlay:${path}` };
  });

  return {
    id: 'overlay',
    kind: 'overlay',
    readonly: false,
    enumerable: true,
    opfsDirectoryName: null,
    async list(prefix = VFS_ROOT, signal?: AbortSignal): Promise<readonly VfsStat[]> {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      const out: VfsStat[] = [];
      for (const [path, data] of store) {
        if (hasPrefixVfsPath(path, prefix)) {
          out.push({ path, size: data.byteLength, kind: 'file', fingerprint: `overlay:${path}` });
        }
      }
      return out;
    },
    async stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null> {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      const data = store.get(path);
      if (!data) return null;
      return { path, size: data.byteLength, kind: 'file', fingerprint: `overlay:${path}` };
    },
    async readFile(path: VfsPath, opts?: VfsReadOptions): Promise<File | null> {
      if (opts?.signal?.aborted) throw opts.signal.reason ?? new DOMException('Aborted', 'AbortError');
      const data = store.get(path);
      if (!data) return null;
      return new File([data], `overlay:${path}`);
    },
    async readRange(
      path: VfsPath,
      offset: number,
      length: number,
      opts?: VfsReadOptions,
    ): Promise<Uint8Array<ArrayBuffer> | null> {
      if (opts?.signal?.aborted) throw opts.signal.reason ?? new DOMException('Aborted', 'AbortError');
      const data = store.get(path);
      if (!data) return null;
      return data.slice(offset, offset + length);
    },
    async openSeekableFile(path: VfsPath, opts?: VfsReadOptions): Promise<File | null> {
      if (opts?.signal?.aborted) throw opts.signal.reason ?? new DOMException('Aborted', 'AbortError');
      const data = store.get(path);
      if (!data) return null;
      return new File([data], `seekable:overlay:${path}`);
    },
    write,
    async remove(path: VfsPath): Promise<void> {
      store.delete(path);
    },
    async removePrefix(prefix: VfsPath): Promise<void> {
      for (const path of [...store.keys()]) {
        if (hasPrefixVfsPath(path, prefix)) store.delete(path);
      }
    },
    dispose,
  };
}

const TEST_PROVENANCE: SourceProvenance = {
  kind: 'dropped',
  sourceName: 'test-scene',
};

describe('createSceneVfs', () => {
  it('shadows read-only mounts with overlay across all read operations and list', async () => {
    const overlay = createMemoryOverlay({ 'sparse/0/cameras.bin': 'overlay-data' });
    const base = createMemoryMount('base', {
      'sparse/0/cameras.bin': 'base-data',
      'images/a.jpg': 'img-a',
    });
    const vfs = createSceneVfs({
      overlay,
      provenance: TEST_PROVENANCE,
      initialMounts: [{ mount: base }],
    });

    const camerasPath = assertVfsPath('sparse/0/cameras.bin');
    expect((await vfs.stat(camerasPath))?.fingerprint).toBe('overlay:sparse/0/cameras.bin');
    expect(await readFileText(await vfs.readFile(camerasPath))).toBe('overlay-data');
    expect(new TextDecoder().decode(await vfs.readRange(camerasPath, 0, 7) ?? new Uint8Array())).toBe('overlay');
    expect(await readFileText(await vfs.openSeekableFile(camerasPath))).toBe('overlay-data');
    expect(base.statCalls).toEqual([]);
    expect(base.readFileCalls).toEqual([]);

    const entries = await vfs.list();
    expect(entries.map(e => [e.path, e.fingerprint])).toEqual([
      ['images/a.jpg', 'base:images/a.jpg'],
      ['sparse/0/cameras.bin', 'overlay:sparse/0/cameras.bin'],
    ]);

    const written = await vfs.writeOverlay(assertVfsPath('images/a.jpg'), new TextEncoder().encode('new-a'));
    expect(written.fingerprint).toBe('overlay:images/a.jpg');
    expect(await readFileText(await vfs.readFile(assertVfsPath('images/a.jpg')))).toBe('new-a');
  });

  it('resolves mounts in reverse mount order (most recently mounted wins)', async () => {
    const overlay = createMemoryOverlay();
    const older = createMemoryMount('older', {
      'shared.txt': 'older-content',
      'only-older.txt': '1',
    });
    const newer = createMemoryMount('newer', {
      'shared.txt': 'newer-content',
      'only-newer.txt': '2',
    });
    const vfs = createSceneVfs({ overlay, provenance: TEST_PROVENANCE });
    vfs.mountLayer(older);
    vfs.mountLayer(newer);

    const shared = assertVfsPath('shared.txt');
    expect((await vfs.stat(shared))?.fingerprint).toBe('newer:shared.txt');
    expect(await readFileText(await vfs.readFile(shared))).toBe('newer-content');
    expect(new TextDecoder().decode(await vfs.readRange(shared, 0, 5) ?? new Uint8Array())).toBe('newer');
    expect((await vfs.openSeekableFile(shared))?.name).toBe('seekable:newer:shared.txt');
    expect(older.statCalls).toEqual([]);

    const onlyOlder = assertVfsPath('only-older.txt');
    expect(await readFileText(await vfs.readFile(onlyOlder))).toBe('1');
    expect(await vfs.readFile(assertVfsPath('missing.txt'))).toBeNull();

    const entries = await vfs.list();
    expect(entries.map(e => [e.path, e.fingerprint])).toEqual([
      ['only-newer.txt', 'newer:only-newer.txt'],
      ['only-older.txt', 'older:only-older.txt'],
      ['shared.txt', 'newer:shared.txt'],
    ]);
  });

  it('scopes list, stat, readFile, readRange, and openSeekableFile by mountPoint', async () => {
    const overlay = createMemoryOverlay();
    const subMount = createMemoryMount('sub', {
      'cam/001.jpg': '0123456789',
      'cam/002.jpg': 'abcdef',
    });
    const vfs = createSceneVfs({ overlay, provenance: TEST_PROVENANCE });
    vfs.mountLayer(subMount, assertVfsPath('extra/photos'));

    // Exact segment boundary: sibling prefix must not match mountPoint.
    expect(await vfs.stat(assertVfsPath('extra/photos_2/cam/001.jpg'))).toBeNull();
    expect(await vfs.list(assertVfsPath('extra/photos_2'))).toEqual([]);
    expect(subMount.statCalls).toEqual([]);
    expect(subMount.listCalls).toEqual([]);

    // Querying above mountPoint lists VFS_ROOT of subMount and re-prefixes paths.
    const above = await vfs.list(assertVfsPath('extra'));
    expect(above.map(e => e.path)).toEqual(['extra/photos/cam/001.jpg', 'extra/photos/cam/002.jpg']);
    expect(subMount.listCalls).toEqual([VFS_ROOT]);

    // Querying inside mountPoint strips mountPoint before delegating.
    const inside = await vfs.list(assertVfsPath('extra/photos/cam'));
    expect(inside.map(e => e.path)).toEqual(['extra/photos/cam/001.jpg', 'extra/photos/cam/002.jpg']);
    expect(subMount.listCalls).toEqual([VFS_ROOT, 'cam']);

    const fullPath = assertVfsPath('extra/photos/cam/001.jpg');
    expect((await vfs.stat(fullPath))?.path).toBe('extra/photos/cam/001.jpg');
    expect(await readFileText(await vfs.readFile(fullPath))).toBe('0123456789');
    expect(new TextDecoder().decode(await vfs.readRange(fullPath, 2, 4) ?? new Uint8Array())).toBe('2345');
    expect((await vfs.openSeekableFile(fullPath))?.name).toBe('seekable:sub:cam/001.jpg');
    expect(subMount.statCalls).toEqual(['cam/001.jpg']);
    expect(subMount.readFileCalls).toEqual(['cam/001.jpg']);
    expect(subMount.readRangeCalls).toEqual([{ path: 'cam/001.jpg', offset: 2, length: 4 }]);
    expect(subMount.openSeekableFileCalls).toEqual(['cam/001.jpg']);
  });

  it('skips non-enumerable mounts during list while still serving direct lookups', async () => {
    const overlay = createMemoryOverlay();
    const remote = createMemoryMount(
      'remote',
      { 'images/remote.jpg': 'remote-bytes' },
      { kind: 'remote', enumerable: false },
    );
    const local = createMemoryMount('local', { 'images/local.jpg': 'local-bytes' });
    const vfs = createSceneVfs({
      overlay,
      provenance: TEST_PROVENANCE,
      initialMounts: [{ mount: local }, { mount: remote }],
    });

    const entries = await vfs.list();
    expect(entries.map(e => e.path)).toEqual(['images/local.jpg']);
    expect(remote.listCalls).toEqual([]);

    expect(await readFileText(await vfs.readFile(assertVfsPath('images/remote.jpg')))).toBe('remote-bytes');
    expect((await vfs.stat(assertVfsPath('images/remote.jpg')))?.fingerprint).toBe('remote:images/remote.jpg');
  });

  it('sorts list results deterministically by code-unit order', async () => {
    const overlay = createMemoryOverlay();
    const mount = createMemoryMount('m1', {
      'b.txt': '1',
      'A.txt': '2',
      'a.txt': '3',
      'Z/1.txt': '4',
    });
    const vfs = createSceneVfs({ overlay, provenance: TEST_PROVENANCE, initialMounts: [{ mount }] });
    expect((await vfs.list()).map(e => e.path)).toEqual(['A.txt', 'Z/1.txt', 'a.txt', 'b.txt']);
  });

  it('rejects duplicate mount ids, invalid mountPoints, exposes frozen snapshots, and disposes on unmount', async () => {
    const overlay = createMemoryOverlay();
    const first = createMemoryMount('dup', { 'a.txt': 'a' });
    const second = createMemoryMount('dup', { 'b.txt': 'b' });
    const vfs = createSceneVfs({ overlay, provenance: TEST_PROVENANCE });

    vfs.mountLayer(first);
    expect(() => vfs.mountLayer(second)).toThrow(/dup/);
    expect(() => vfs.mountLayer(createMemoryMount('bad', {}), '../escape' as VfsPath)).toThrow(VfsPathError);

    const snapshot = vfs.mounts;
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(snapshot).toHaveLength(1);

    // Unmounting unknown id is a no-op.
    await expect(vfs.unmountLayer('does-not-exist')).resolves.toBeUndefined();
    expect(first.dispose).not.toHaveBeenCalled();

    await vfs.unmountLayer('dup');
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(vfs.mounts).toHaveLength(0);
    // Earlier snapshot stays intact.
    expect(snapshot).toHaveLength(1);
  });

  it('sanitizes and deduplicates prefixes in allocateUniquePrefix', () => {
    const overlay = createMemoryOverlay();
    const m1 = createMemoryMount('m1', {});
    const m2 = createMemoryMount('m2', {});
    const vfs = createSceneVfs({ overlay, provenance: TEST_PROVENANCE });
    vfs.mountLayer(m1, assertVfsPath('photos'));
    vfs.mountLayer(m2, assertVfsPath('photos-2/nested'));

    expect(vfs.allocateUniquePrefix('photos', ['photos-3/img.jpg'])).toBe('photos-4');
    expect(vfs.allocateUniquePrefix('..My Photos!! (v1)--')).toBe('My-Photos-v1');
    expect(vfs.allocateUniquePrefix('...---!!!')).toBe('added');
    expect(vfs.allocateUniquePrefix('', ['added', 'added-2/file.txt'])).toBe('added-3');
    expect(vfs.allocateUniquePrefix('  ../bad  ')).toBe('bad');
  });

  it('disposes idempotently and clears mounts', async () => {
    const overlay = createMemoryOverlay();
    const m1 = createMemoryMount('m1', {});
    const m2 = createMemoryMount('m2', {});
    const vfs = createSceneVfs({
      overlay,
      provenance: TEST_PROVENANCE,
      initialMounts: [{ mount: m1 }, { mount: m2 }],
    });

    const p1 = vfs.dispose();
    const p2 = vfs.dispose();
    expect(p1).toBe(p2);
    await Promise.all([p1, p2]);

    expect(vfs.mounts).toHaveLength(0);
    expect(m1.dispose).toHaveBeenCalledTimes(1);
    expect(m2.dispose).toHaveBeenCalledTimes(1);
    expect(overlay.dispose).toHaveBeenCalledTimes(1);
  });

  it('disposes all layers and overlay even if one throws', async () => {
    const overlay = createMemoryOverlay();
    const boom = new Error('dispose failed');
    const m1 = createMemoryMount('m1', {});
    const m2 = createMemoryMount('m2', {});
    m1.dispose.mockRejectedValueOnce(boom);

    const vfs = createSceneVfs({
      overlay,
      provenance: TEST_PROVENANCE,
      initialMounts: [{ mount: m1 }, { mount: m2 }],
    });

    await expect(vfs.dispose()).rejects.toBe(boom);
    expect(m1.dispose).toHaveBeenCalledTimes(1);
    expect(m2.dispose).toHaveBeenCalledTimes(1);
    expect(overlay.dispose).toHaveBeenCalledTimes(1);
  });

  it('propagates AbortSignal cancellations and errors immediately', async () => {
    const overlay = createMemoryOverlay();
    const mount = createMemoryMount('m1', { 'a.txt': 'hello' });
    const vfs = createSceneVfs({
      overlay,
      provenance: TEST_PROVENANCE,
      initialMounts: [{ mount }],
    });

    const preAborted = new AbortController();
    const reason = new DOMException('Cancelled', 'AbortError');
    preAborted.abort(reason);

    await expect(vfs.list(VFS_ROOT, preAborted.signal)).rejects.toBe(reason);
    await expect(vfs.stat(assertVfsPath('a.txt'), preAborted.signal)).rejects.toBe(reason);
    await expect(vfs.readFile(assertVfsPath('a.txt'), { signal: preAborted.signal })).rejects.toBe(reason);
    await expect(vfs.readRange(assertVfsPath('a.txt'), 0, 2, { signal: preAborted.signal })).rejects.toBe(reason);
    await expect(vfs.openSeekableFile(assertVfsPath('a.txt'), { signal: preAborted.signal })).rejects.toBe(reason);
    await expect(vfs.writeOverlay(assertVfsPath('a.txt'), new Uint8Array([1]), preAborted.signal)).rejects.toBe(reason);
    expect(mount.statCalls).toEqual([]);
    expect(mount.listCalls).toEqual([]);

    // Abort triggered while awaiting overlay prevents querying lower layers.
    const midAbort = new AbortController();
    vi.spyOn(overlay, 'stat').mockImplementationOnce(async () => {
      midAbort.abort(reason);
      return null;
    });
    await expect(vfs.stat(assertVfsPath('a.txt'), midAbort.signal)).rejects.toBe(reason);
    expect(mount.statCalls).toEqual([]);

    // Non-abort errors propagate immediately.
    const netError = new Error('network boom');
    vi.spyOn(mount, 'readFile').mockRejectedValueOnce(netError);
    await expect(vfs.readFile(assertVfsPath('a.txt'))).rejects.toBe(netError);
  });

  describe('read-only SceneVfs and lazy overlay materialization', () => {
    it('serves list, stat, readFile, readRange, and openSeekableFile with overlay === null and zero overlay calls', async () => {
      const overlayFactory = vi.fn(async () => createMemoryOverlay());
      const base = createMemoryMount('base', { 'images/a.jpg': '0123456789' });
      const vfs = createSceneVfs({
        overlay: null,
        overlayFactory,
        provenance: TEST_PROVENANCE,
        initialMounts: [{ mount: base }],
      });

      expect(vfs.overlay).toBeNull();
      const target = assertVfsPath('images/a.jpg');
      expect((await vfs.list()).map(e => e.path)).toEqual(['images/a.jpg']);
      expect((await vfs.stat(target))?.fingerprint).toBe('base:images/a.jpg');
      expect(await readFileText(await vfs.readFile(target))).toBe('0123456789');
      expect(new TextDecoder().decode(await vfs.readRange(target, 2, 4) ?? new Uint8Array())).toBe('2345');
      expect((await vfs.openSeekableFile(target))?.name).toBe('seekable:base:images/a.jpg');
      expect(overlayFactory).not.toHaveBeenCalled();
      expect(vfs.overlay).toBeNull();
    });

    it('coalesces concurrent ensureWritableOverlay calls into a single factory invocation', async () => {
      const created = createMemoryOverlay();
      let resolveFactory!: (overlay: WritableVfsOverlay) => void;
      const overlayFactory = vi.fn(() => new Promise<WritableVfsOverlay>((resolve) => {
        resolveFactory = resolve;
      }));
      const vfs = createSceneVfs({
        overlay: null,
        overlayFactory,
        provenance: TEST_PROVENANCE,
      });

      const p1 = vfs.ensureWritableOverlay();
      const p2 = vfs.ensureWritableOverlay();
      expect(overlayFactory).toHaveBeenCalledTimes(1);

      resolveFactory(created);
      const [o1, o2] = await Promise.all([p1, p2]);
      expect(o1).toBe(created);
      expect(o2).toBe(created);
      expect(vfs.overlay).toBe(created);

      // Subsequent calls return immediately without invoking factory again.
      expect(await vfs.ensureWritableOverlay()).toBe(created);
      expect(overlayFactory).toHaveBeenCalledTimes(1);

      await vfs.dispose();
      expect(created.dispose).toHaveBeenCalledTimes(1);
    });

    it('materializes overlay lazily on first writeOverlay call', async () => {
      const created = createMemoryOverlay();
      const overlayFactory = vi.fn(async () => created);
      const vfs = createSceneVfs({
        overlay: null,
        overlayFactory,
        provenance: TEST_PROVENANCE,
      });

      expect(vfs.overlay).toBeNull();
      const target = assertVfsPath('media/frame.jpg');
      const stat = await vfs.writeOverlay(target, new TextEncoder().encode('frame-bytes'));
      expect(overlayFactory).toHaveBeenCalledTimes(1);
      expect(vfs.overlay).toBe(created);
      expect(stat.path).toBe(target);
      expect(await readFileText(await vfs.readFile(target))).toBe('frame-bytes');
    });

    it('throws a clear error when ensureWritableOverlay is called without an overlayFactory', async () => {
      const vfs = createSceneVfs({
        overlay: null,
        provenance: TEST_PROVENANCE,
      });
      await expect(vfs.ensureWritableOverlay()).rejects.toThrow(/read-only/i);
    });

    it('never invokes overlayFactory if disposed before first write', async () => {
      const overlayFactory = vi.fn(async () => createMemoryOverlay());
      const vfs = createSceneVfs({
        overlay: null,
        overlayFactory,
        provenance: TEST_PROVENANCE,
      });

      await vfs.dispose();
      expect(overlayFactory).not.toHaveBeenCalled();
      await expect(vfs.ensureWritableOverlay()).rejects.toThrow(/disposed/i);
    });

    it('disposes a late-resolved overlay cleanly if dispose() runs while overlayFactory is in flight', async () => {
      const lateOverlay = createMemoryOverlay();
      let resolveFactory!: (overlay: WritableVfsOverlay) => void;
      let capturedSignal: AbortSignal | undefined;
      const overlayFactory = vi.fn((signal?: AbortSignal) => {
        capturedSignal = signal;
        return new Promise<WritableVfsOverlay>((resolve) => {
          resolveFactory = resolve;
        });
      });

      const vfs = createSceneVfs({
        overlay: null,
        overlayFactory,
        provenance: TEST_PROVENANCE,
      });

      const pendingEnsure = vfs.ensureWritableOverlay();
      const pendingDispose = vfs.dispose();
      expect(capturedSignal?.aborted).toBe(true);

      resolveFactory(lateOverlay);
      await expect(pendingEnsure).rejects.toThrow(/disposed/i);
      await pendingDispose;

      expect(lateOverlay.dispose).toHaveBeenCalledTimes(1);
      expect(vfs.overlay).toBeNull();
    });

    it('lets one caller abort without cancelling another concurrent ensureWritableOverlay caller', async () => {
      const created = createMemoryOverlay();
      let resolveFactory!: (overlay: WritableVfsOverlay) => void;
      const overlayFactory = vi.fn(() => new Promise<WritableVfsOverlay>((resolve) => {
        resolveFactory = resolve;
      }));
      const vfs = createSceneVfs({
        overlay: null,
        overlayFactory,
        provenance: TEST_PROVENANCE,
      });

      const controller1 = new AbortController();
      const p1 = vfs.ensureWritableOverlay(controller1.signal);
      const p2 = vfs.ensureWritableOverlay();
      const reason = new DOMException('Caller 1 aborted', 'AbortError');
      controller1.abort(reason);

      await expect(p1).rejects.toBe(reason);
      resolveFactory(created);
      await expect(p2).resolves.toBe(created);
      expect(overlayFactory).toHaveBeenCalledTimes(1);
      expect(vfs.overlay).toBe(created);
    });
  });
});
