import { afterEach, describe, expect, it, vi } from 'vitest';
import { readBlobArrayBuffer, readBlobText } from './opfsIo';
import {
  cleanupAbandonedSessionOverlays,
  createOpfsOverlayMount,
  DEFAULT_MEMORY_OVERLAY_LIMIT_BYTES,
  DOWNLOAD_RETAIN_MARKER,
  SESSION_OVERLAY_PREFIX,
} from './opfsOverlayMount';
import { VFS_ROOT } from './paths';
import type { VfsPath } from './types';

function makeDomError(name: string, message = name): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

class MockFileHandle {
  readonly kind = 'file' as const;
  readonly name: string;
  data: Uint8Array;
  lastModified: number;

  constructor(name: string, data: Uint8Array = new Uint8Array(0), lastModified = 1000) {
    this.name = name;
    this.data = data.slice();
    this.lastModified = lastModified;
  }

  async getFile(): Promise<File> {
    const copy = new Uint8Array(this.data.byteLength);
    copy.set(this.data);
    return new File([copy], this.name, { lastModified: this.lastModified });
  }

  async createWritable(): Promise<FileSystemWritableFileStream> {
    const chunks: Uint8Array[] = [];
    const writable = {
      write: async (chunk: Blob | ArrayBufferView | BufferSource) => {
        if (chunk instanceof Blob) {
          chunks.push(new Uint8Array(await readBlobArrayBuffer(chunk)));
        } else if (ArrayBuffer.isView(chunk)) {
          const copy = new Uint8Array(chunk.byteLength);
          copy.set(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
          chunks.push(copy);
        } else {
          chunks.push(new Uint8Array(chunk).slice());
        }
      },
      close: async () => {
        const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        this.data = merged;
        this.lastModified += 1;
      },
      abort: async () => {},
    };
    return writable as unknown as FileSystemWritableFileStream;
  }
}

class MockDirectoryHandle {
  readonly kind = 'directory' as const;
  readonly name: string;
  readonly children = new Map<string, MockDirectoryHandle | MockFileHandle>();

  constructor(name = 'root') {
    this.name = name;
  }

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FileSystemDirectoryHandle> {
    const existing = this.children.get(name);
    if (existing) {
      if (existing.kind !== 'directory') throw makeDomError('TypeMismatchError');
      return existing as unknown as FileSystemDirectoryHandle;
    }
    if (!options?.create) throw makeDomError('NotFoundError');
    const created = new MockDirectoryHandle(name);
    this.children.set(name, created);
    return created as unknown as FileSystemDirectoryHandle;
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandle> {
    const existing = this.children.get(name);
    if (existing) {
      if (existing.kind !== 'file') throw makeDomError('TypeMismatchError');
      return existing as unknown as FileSystemFileHandle;
    }
    if (!options?.create) throw makeDomError('NotFoundError');
    const created = new MockFileHandle(name);
    this.children.set(name, created);
    return created as unknown as FileSystemFileHandle;
  }

  async removeEntry(name: string, options?: { recursive?: boolean }): Promise<void> {
    const existing = this.children.get(name);
    if (!existing) throw makeDomError('NotFoundError');
    if (existing.kind === 'directory' && existing.children.size > 0 && !options?.recursive) {
      throw makeDomError('InvalidModificationError');
    }
    this.children.delete(name);
  }

  async *keys(): AsyncIterable<string> {
    for (const key of this.children.keys()) {
      yield key;
    }
  }

  async *entries(): AsyncIterable<[string, FileSystemHandle]> {
    for (const [name, handle] of this.children.entries()) {
      yield [name, handle as unknown as FileSystemHandle];
    }
  }
}

interface MockLocksState {
  active: Set<string>;
  locks: {
    request: ReturnType<typeof vi.fn>;
  };
}

function createMockLocks(activeNames: Iterable<string> = []): MockLocksState {
  const active = new Set<string>(activeNames);
  const request = vi.fn(
    async (
      name: string,
      optionsOrCallback: LockOptions | ((lock: Lock | null) => Promise<unknown>),
      maybeCallback?: (lock: Lock | null) => Promise<unknown>,
    ) => {
      const options = typeof optionsOrCallback === 'function' ? {} : optionsOrCallback;
      const callback = typeof optionsOrCallback === 'function' ? optionsOrCallback : maybeCallback!;
      if (options.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (active.has(name)) {
        if (options.ifAvailable) {
          return callback(null);
        }
        throw new Error(`Lock ${name} already held`);
      }
      active.add(name);
      try {
        return await callback({ name, mode: 'exclusive' } as Lock);
      } finally {
        active.delete(name);
      }
    },
  );
  return { active, locks: { request } };
}

function installMockNavigator(
  root: MockDirectoryHandle | null,
  locksState: MockLocksState | null,
): void {
  const nav = {
    storage: root
      ? {
          getDirectory: vi.fn(async () => root as unknown as FileSystemDirectoryHandle),
        }
      : undefined,
    locks: locksState ? locksState.locks : undefined,
  };
  vi.stubGlobal('navigator', nav);
}

function asVfsPath(p: string): VfsPath {
  return p as VfsPath;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('cleanupAbandonedSessionOverlays', () => {
  it('returns 0 when storage or locks APIs are unavailable', async () => {
    installMockNavigator(null, createMockLocks());
    expect(await cleanupAbandonedSessionOverlays()).toBe(0);

    installMockNavigator(new MockDirectoryHandle(), null);
    expect(await cleanupAbandonedSessionOverlays()).toBe(0);
  });

  it('removes abandoned and expired overlays while skipping active locks, retained markers, and unrelated entries', async () => {
    const now = 1_000_000;
    const root = new MockDirectoryHandle();

    // Unrelated directory - untouched
    await root.getDirectoryHandle('unrelated-dir', { create: true });

    // Abandoned session overlay with nested files - should be recursively removed
    const abandoned = (await root.getDirectoryHandle(`${SESSION_OVERLAY_PREFIX}11111111-1111-1111-1111-111111111111`, {
      create: true,
    })) as unknown as MockDirectoryHandle;
    const sub = await abandoned.getDirectoryHandle('images', { create: true });
    await sub.getFileHandle('frame.png', { create: true });

    // Active lock overlay - should be skipped
    const activeId = '22222222-2222-2222-2222-222222222222';
    await root.getDirectoryHandle(`${SESSION_OVERLAY_PREFIX}${activeId}`, { create: true });

    // Retained marker overlay (keepUntil > now) - should be skipped
    const retained = (await root.getDirectoryHandle(`${SESSION_OVERLAY_PREFIX}33333333-3333-3333-3333-333333333333`, {
      create: true,
    })) as unknown as MockDirectoryHandle;
    const retainedFile = retained.children.set(
      DOWNLOAD_RETAIN_MARKER,
      new MockFileHandle(DOWNLOAD_RETAIN_MARKER, new TextEncoder().encode(JSON.stringify({ keepUntil: now + 5000 }))),
    );
    void retainedFile;

    // Expired marker overlay (keepUntil <= now) - should be removed
    const expired = (await root.getDirectoryHandle(`${SESSION_OVERLAY_PREFIX}44444444-4444-4444-4444-444444444444`, {
      create: true,
    })) as unknown as MockDirectoryHandle;
    expired.children.set(
      DOWNLOAD_RETAIN_MARKER,
      new MockFileHandle(DOWNLOAD_RETAIN_MARKER, new TextEncoder().encode(JSON.stringify({ keepUntil: now - 1 }))),
    );

    const mockLocks = createMockLocks([`colmapview-session:${activeId}`]);
    installMockNavigator(root, mockLocks);

    const removed = await cleanupAbandonedSessionOverlays({ now });
    expect(removed).toBe(2);
    expect(root.children.has('unrelated-dir')).toBe(true);
    expect(root.children.has(`${SESSION_OVERLAY_PREFIX}11111111-1111-1111-1111-111111111111`)).toBe(false);
    expect(root.children.has(`${SESSION_OVERLAY_PREFIX}${activeId}`)).toBe(true);
    expect(root.children.has(`${SESSION_OVERLAY_PREFIX}33333333-3333-3333-3333-333333333333`)).toBe(true);
    expect(root.children.has(`${SESSION_OVERLAY_PREFIX}44444444-4444-4444-4444-444444444444`)).toBe(false);
  });
});

describe('createOpfsOverlayMount (OPFS-backed)', () => {
  it('supports CRUD, range reads, maxBytes, removePrefix, getFileHandle, and idempotent dispose', async () => {
    const root = new MockDirectoryHandle();
    const mockLocks = createMockLocks();
    installMockNavigator(root, mockLocks);

    const overlay = await createOpfsOverlayMount({ id: 'test-overlay' });
    expect(overlay.id).toBe('test-overlay');
    expect(overlay.kind).toBe('overlay');
    expect(overlay.readonly).toBe(false);
    expect(overlay.enumerable).toBe(true);
    expect(overlay.opfsDirectoryName?.startsWith(SESSION_OVERLAY_PREFIX)).toBe(true);

    const dirName = overlay.opfsDirectoryName!;
    const lockName = `colmapview-session:${dirName.slice(SESSION_OVERLAY_PREFIX.length)}`;
    expect(mockLocks.active.has(lockName)).toBe(true);

    const written = await overlay.write(asVfsPath('models/points.bin'), new Uint8Array([0, 1, 2, 3, 4, 5]));
    expect(written).toMatchObject({ path: 'models/points.bin', kind: 'file', size: 6 });

    await overlay.write(asVfsPath('images/a.png'), new Blob(['abc']));
    await overlay.write(asVfsPath('images/b.png'), new Uint8Array([9, 8]));

    const listed = await overlay.list();
    expect(listed.map((s) => s.path)).toEqual(['images/a.png', 'images/b.png', 'models/points.bin']);

    const subListed = await overlay.list(asVfsPath('images'));
    expect(subListed.map((s) => s.path)).toEqual(['images/a.png', 'images/b.png']);

    const stat = await overlay.stat(asVfsPath('models/points.bin'));
    expect(stat?.size).toBe(6);
    expect(await overlay.stat(asVfsPath('missing.bin'))).toBeNull();

    const handle = await overlay.getFileHandle?.(asVfsPath('models/points.bin'));
    expect(handle?.name).toBe('points.bin');
    expect(await overlay.getFileHandle?.(asVfsPath('.session-created'))).toBeNull();

    const range = await overlay.readRange(asVfsPath('models/points.bin'), 2, 3);
    expect(Array.from(range!)).toEqual([2, 3, 4]);
    expect(Array.from((await overlay.readRange(asVfsPath('models/points.bin'), 99, 5))!)).toEqual([]);
    expect(Array.from((await overlay.readRange(asVfsPath('models/points.bin'), 2, 0))!)).toEqual([]);

    const onError = vi.fn();
    expect(await overlay.readFile(asVfsPath('models/points.bin'), { maxBytes: 4, onError })).toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0].message).toContain('budget');

    const file = await overlay.openSeekableFile(asVfsPath('images/a.png'));
    expect(file).not.toBeNull();
    expect(await readBlobText(file!)).toBe('abc');

    await overlay.removePrefix(asVfsPath('images'));
    expect((await overlay.list()).map((s) => s.path)).toEqual(['models/points.bin']);

    await overlay.remove(asVfsPath('models/points.bin'));
    expect(await overlay.list()).toEqual([]);

    await overlay.dispose();
    await overlay.dispose();
    expect(root.children.has(dirName)).toBe(false);
    expect(mockLocks.active.has(lockName)).toBe(false);
  });

  it('defers OPFS directory removal on dispose after retainForDownload and writes retain marker', async () => {
    const root = new MockDirectoryHandle();
    const mockLocks = createMockLocks();
    installMockNavigator(root, mockLocks);

    const overlay = await createOpfsOverlayMount();
    const dirName = overlay.opfsDirectoryName!;
    await overlay.write(asVfsPath('export.zip'), new Uint8Array([1, 2, 3, 4]));
    overlay.retainForDownload?.(asVfsPath('export.zip'), 60_000);

    // removePrefix(VFS_ROOT) preserves the retain marker while clearing user files
    await overlay.dispose();

    expect(root.children.has(dirName)).toBe(true);
    const dir = root.children.get(dirName) as MockDirectoryHandle;
    const marker = dir.children.get(DOWNLOAD_RETAIN_MARKER) as MockFileHandle;
    expect(marker).toBeDefined();
    const parsed = JSON.parse(new TextDecoder().decode(marker.data)) as { keepUntil: number };
    expect(parsed.keepUntil).toBeGreaterThan(Date.now());
  });

  it('preserves retain marker on removePrefix(VFS_ROOT) and hides it from stat/list', async () => {
    const root = new MockDirectoryHandle();
    installMockNavigator(root, createMockLocks());

    const overlay = await createOpfsOverlayMount();
    await overlay.write(asVfsPath('a.txt'), new Uint8Array([1]));
    overlay.retainForDownload?.(asVfsPath('a.txt'), 60_000);

    await overlay.removePrefix(VFS_ROOT);
    expect(await overlay.list()).toEqual([]);
    expect(await overlay.stat(asVfsPath(DOWNLOAD_RETAIN_MARKER))).toBeNull();
    expect(await overlay.readFile(asVfsPath(DOWNLOAD_RETAIN_MARKER))).toBeNull();
    await overlay.dispose();
  });

  it('awaits a second retainForDownload marker write queued during dispose before releasing the Web Lock', async () => {
    const createDeferred = () => {
      let resolve!: () => void;
      const promise = new Promise<void>((res) => {
        resolve = res;
      });
      return { promise, resolve };
    };

    const root = new MockDirectoryHandle();
    const mockLocks = createMockLocks();
    installMockNavigator(root, mockLocks);

    const overlay = await createOpfsOverlayMount();
    const dirName = overlay.opfsDirectoryName!;
    const lockName = `colmapview-session:${dirName.slice(SESSION_OVERLAY_PREFIX.length)}`;
    const dir = root.children.get(dirName) as MockDirectoryHandle;
    const originalGetFileHandle = dir.getFileHandle.bind(dir);

    const firstStarted = createDeferred();
    const firstGate = createDeferred();
    const secondStarted = createDeferred();
    const secondGate = createDeferred();
    let markerCalls = 0;

    vi.spyOn(dir, 'getFileHandle').mockImplementation(async (name, options) => {
      if (name === DOWNLOAD_RETAIN_MARKER) {
        markerCalls += 1;
        const callIndex = markerCalls;
        if (callIndex === 1) {
          firstStarted.resolve();
          await firstGate.promise;
        } else if (callIndex === 2) {
          secondStarted.resolve();
          await secondGate.promise;
        }
      }
      return originalGetFileHandle(name, options);
    });

    overlay.retainForDownload?.(asVfsPath('first.zip'), 60_000);
    await firstStarted.promise;

    let disposeSettled = false;
    const disposePromise = overlay.dispose().then(() => {
      disposeSettled = true;
    });

    // Queue a second marker write while the first is still in flight.
    overlay.retainForDownload?.(asVfsPath('second.zip'), 120_000);

    // Completing the first write must not let dispose release the Web Lock before the second finishes.
    firstGate.resolve();
    await secondStarted.promise;
    await Promise.resolve();
    await Promise.resolve();

    expect(disposeSettled).toBe(false);
    expect(mockLocks.active.has(lockName)).toBe(true);

    secondGate.resolve();
    await disposePromise;

    expect(disposeSettled).toBe(true);
    expect(mockLocks.active.has(lockName)).toBe(false);
    expect(markerCalls).toBe(2);
    expect(root.children.has(dirName)).toBe(true);
    const marker = dir.children.get(DOWNLOAD_RETAIN_MARKER) as MockFileHandle;
    expect(marker).toBeDefined();
    const parsed = JSON.parse(new TextDecoder().decode(marker.data)) as { paths?: string[] };
    expect(parsed.paths).toEqual(['first.zip', 'second.zip']);
  });

  it('ignores retainForDownload calls after dispose has started removing the directory', async () => {
    const createDeferred = () => {
      let resolve!: () => void;
      const promise = new Promise<void>((res) => {
        resolve = res;
      });
      return { promise, resolve };
    };

    const root = new MockDirectoryHandle();
    const mockLocks = createMockLocks();
    installMockNavigator(root, mockLocks);

    const overlay = await createOpfsOverlayMount();
    const dirName = overlay.opfsDirectoryName!;
    const dir = root.children.get(dirName) as MockDirectoryHandle;
    const getFileHandleSpy = vi.spyOn(dir, 'getFileHandle');

    const originalRemoveEntry = root.removeEntry.bind(root);
    const removalStarted = createDeferred();
    const removalGate = createDeferred();
    vi.spyOn(root, 'removeEntry').mockImplementation(async (name, options) => {
      if (name === dirName) {
        removalStarted.resolve();
        await removalGate.promise;
      }
      return originalRemoveEntry(name, options);
    });

    const disposePromise = overlay.dispose();
    await removalStarted.promise;

    // Calling retainForDownload during or after removal must not write the retain marker.
    overlay.retainForDownload?.(asVfsPath('late.zip'), 60_000);
    removalGate.resolve();
    await disposePromise;
    overlay.retainForDownload?.(asVfsPath('after-dispose.zip'), 60_000);
    await Promise.resolve();
    await Promise.resolve();

    expect(root.children.has(dirName)).toBe(false);
    expect(
      getFileHandleSpy.mock.calls.filter(([name]) => name === DOWNLOAD_RETAIN_MARKER),
    ).toHaveLength(0);
  });

  it('throws AbortError when signal is already aborted', async () => {
    const root = new MockDirectoryHandle();
    installMockNavigator(root, createMockLocks());
    const ac = new AbortController();
    ac.abort();

    await expect(createOpfsOverlayMount({ signal: ac.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('createOpfsOverlayMount (in-memory fallback)', () => {
  it('exports default memory limit constant', () => {
    expect(DEFAULT_MEMORY_OVERLAY_LIMIT_BYTES).toBe(256 * 1024 * 1024);
  });

  it('uses memory backend when forceMemory is true or OPFS is unavailable', async () => {
    installMockNavigator(null, null);
    const overlayNoOpfs = await createOpfsOverlayMount();
    expect(overlayNoOpfs.opfsDirectoryName).toBeNull();
    expect(overlayNoOpfs.getFileHandle).toBeUndefined();

    installMockNavigator(new MockDirectoryHandle(), createMockLocks());
    const overlayForced = await createOpfsOverlayMount({ forceMemory: true });
    expect(overlayForced.opfsDirectoryName).toBeNull();
    expect(overlayForced.getFileHandle).toBeUndefined();
  });

  it('falls back cleanly when navigator.storage.getDirectory throws', async () => {
    vi.stubGlobal('navigator', {
      storage: {
        getDirectory: vi.fn(async () => {
          throw makeDomError('SecurityError', 'OPFS blocked');
        }),
      },
    });
    const overlay = await createOpfsOverlayMount();
    expect(overlay.opfsDirectoryName).toBeNull();
  });

  it('enforces memoryLimitBytes across Blob, ArrayBufferView, ReadableStream, and replacements', async () => {
    const overlay = await createOpfsOverlayMount({ forceMemory: true, memoryLimitBytes: 10 });

    await overlay.write(asVfsPath('a.bin'), new Uint8Array([1, 2, 3, 4, 5, 6]));
    await expect(overlay.write(asVfsPath('b.bin'), new Uint8Array([1, 2, 3, 4, 5]))).rejects.toThrow(/limit exceeded/i);
    expect(await overlay.stat(asVfsPath('b.bin'))).toBeNull();

    // Replacing a.bin with 6 bytes reclaims old 6 bytes first
    await overlay.write(asVfsPath('a.bin'), new Blob([new Uint8Array([9, 8, 7, 6, 5, 4])]));

    // Streaming write exceeding limit fails without committing
    const tooLargeStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]));
        controller.enqueue(new Uint8Array([4, 5, 6]));
        controller.close();
      },
    });
    await expect(overlay.write(asVfsPath('c.bin'), tooLargeStream)).rejects.toThrow(/limit exceeded/i);
    expect(await overlay.stat(asVfsPath('c.bin'))).toBeNull();

    // Range read returns an isolated copy
    const range = await overlay.readRange(asVfsPath('a.bin'), 1, 3);
    expect(Array.from(range!)).toEqual([8, 7, 6]);
    range![0] = 0;
    expect(Array.from((await overlay.readRange(asVfsPath('a.bin'), 1, 3))!)).toEqual([8, 7, 6]);

    // maxBytes + onError
    const onError = vi.fn();
    expect(await overlay.readFile(asVfsPath('a.bin'), { maxBytes: 3, onError })).toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);

    await overlay.write(asVfsPath('dir/x.bin'), new Uint8Array([1, 2]));
    await overlay.removePrefix(asVfsPath('dir'));
    expect((await overlay.list()).map((s) => s.path)).toEqual(['a.bin']);

    await overlay.dispose();
    expect(await overlay.list()).toEqual([]);
  });
});
