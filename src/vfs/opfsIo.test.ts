import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DOWNLOAD_RETAIN_MARKER,
  getNestedDirectoryHandle,
  getNestedFileHandle,
  getOrCreateNestedFileHandle,
  isDedicatedWorker,
  readBlobArrayBuffer,
  removeNestedEntry,
  walkOpfsDirectory,
  writeOpfsFile,
} from './opfsIo';
import { VFS_ROOT, VfsPathError } from './paths';
import type { VfsPath } from './types';

function makeDomError(name: string, message = name): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

interface MockFileRecord {
  data: Uint8Array;
  lastModified: number;
}

class MockFileHandle {
  readonly kind = 'file' as const;
  readonly name: string;
  readonly record: MockFileRecord;
  readonly createWritable = vi.fn(async () => {
    const chunks: Uint8Array[] = [];
    let closed = false;
    let aborted = false;
    const writable = {
      write: vi.fn(async (chunk: Blob | ArrayBufferView | BufferSource) => {
        if (aborted || closed) throw new Error('Writable is closed');
        if (chunk instanceof Blob) {
          chunks.push(new Uint8Array(await readBlobArrayBuffer(chunk)));
        } else if (ArrayBuffer.isView(chunk)) {
          const copy = new Uint8Array(chunk.byteLength);
          copy.set(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
          chunks.push(copy);
        } else {
          chunks.push(new Uint8Array(chunk).slice());
        }
      }),
      close: vi.fn(async () => {
        closed = true;
        const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        this.record.data = merged;
        this.record.lastModified += 1;
      }),
      abort: vi.fn(async () => {
        aborted = true;
      }),
    };
    return writable as unknown as FileSystemWritableFileStream;
  });

  constructor(name: string, data: Uint8Array = new Uint8Array(0), lastModified = 1000) {
    this.name = name;
    this.record = { data: data.slice(), lastModified };
  }

  async getFile(): Promise<File> {
    const copy = new Uint8Array(this.record.data.byteLength);
    copy.set(this.record.data);
    return new File([copy], this.name, { lastModified: this.record.lastModified });
  }

  asHandle(): FileSystemFileHandle {
    return this as unknown as FileSystemFileHandle;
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
      return existing.asHandle();
    }
    if (!options?.create) throw makeDomError('NotFoundError');
    const created = new MockDirectoryHandle(name);
    this.children.set(name, created);
    return created.asHandle();
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandle> {
    const existing = this.children.get(name);
    if (existing) {
      if (existing.kind !== 'file') throw makeDomError('TypeMismatchError');
      return existing.asHandle();
    }
    if (!options?.create) throw makeDomError('NotFoundError');
    const created = new MockFileHandle(name);
    this.children.set(name, created);
    return created.asHandle();
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.children.has(name)) {
      throw makeDomError('NotFoundError');
    }
    this.children.delete(name);
  }

  async *entries(): AsyncIterable<[string, FileSystemHandle]> {
    for (const [name, handle] of this.children.entries()) {
      yield [name, handle as unknown as FileSystemHandle];
    }
  }

  async *values(): AsyncIterable<FileSystemHandle> {
    for (const handle of this.children.values()) {
      yield handle as unknown as FileSystemHandle;
    }
  }

  asHandle(): FileSystemDirectoryHandle {
    return this as unknown as FileSystemDirectoryHandle;
  }
}

function asVfsPath(p: string): VfsPath {
  return p as VfsPath;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('isDedicatedWorker', () => {
  it('returns false when WorkerGlobalScope is absent', () => {
    expect(isDedicatedWorker()).toBe(false);
  });

  it('returns true when globalThis is an instance of WorkerGlobalScope', () => {
    class FakeWorkerGlobalScope {}
    const originalProto = Object.getPrototypeOf(globalThis) as object;
    Object.setPrototypeOf(globalThis, FakeWorkerGlobalScope.prototype);
    vi.stubGlobal('WorkerGlobalScope', FakeWorkerGlobalScope);
    try {
      expect(isDedicatedWorker()).toBe(true);
    } finally {
      Object.setPrototypeOf(globalThis, originalProto);
    }
  });
});

describe('nested OPFS handle helpers', () => {
  it('creates intermediate directories and rejects VFS_ROOT for file handles', async () => {
    const root = new MockDirectoryHandle();
    await expect(getOrCreateNestedFileHandle(root.asHandle(), VFS_ROOT)).rejects.toThrow(VfsPathError);

    const handle = await getOrCreateNestedFileHandle(root.asHandle(), asVfsPath('a/b/file.bin'));
    expect(handle.name).toBe('file.bin');
    expect(await getNestedFileHandle(root.asHandle(), asVfsPath('a/b/file.bin'))).not.toBeNull();
  });

  it('returns null on NotFoundError and for VFS_ROOT in getNestedFileHandle', async () => {
    const root = new MockDirectoryHandle();
    expect(await getNestedFileHandle(root.asHandle(), VFS_ROOT)).toBeNull();
    expect(await getNestedFileHandle(root.asHandle(), asVfsPath('missing/file.txt'))).toBeNull();
  });

  it('handles getNestedDirectoryHandle with create false/true and VFS_ROOT', async () => {
    const root = new MockDirectoryHandle();
    expect(await getNestedDirectoryHandle(root.asHandle(), VFS_ROOT)).toBe(root.asHandle());
    expect(await getNestedDirectoryHandle(root.asHandle(), asVfsPath('x/y'), false)).toBeNull();

    const created = await getNestedDirectoryHandle(root.asHandle(), asVfsPath('x/y'), true);
    expect(created).not.toBeNull();
    expect(created?.name).toBe('y');
    expect(await getNestedDirectoryHandle(root.asHandle(), asVfsPath('x/y'), false)).not.toBeNull();
  });

  it('removes nested entries and treats NotFoundError as a no-op', async () => {
    const root = new MockDirectoryHandle();
    await expect(removeNestedEntry(root.asHandle(), VFS_ROOT)).rejects.toThrow(VfsPathError);

    await expect(removeNestedEntry(root.asHandle(), asVfsPath('no/such/file.txt'))).resolves.toBeUndefined();
    await getOrCreateNestedFileHandle(root.asHandle(), asVfsPath('dir/item.txt'));
    await removeNestedEntry(root.asHandle(), asVfsPath('dir/item.txt'));
    expect(await getNestedFileHandle(root.asHandle(), asVfsPath('dir/item.txt'))).toBeNull();
    await expect(removeNestedEntry(root.asHandle(), asVfsPath('dir/item.txt'))).resolves.toBeUndefined();
  });

  it('walks directories recursively, sorts results, skips retain marker, and supports values()', async () => {
    const root = new MockDirectoryHandle();
    const f1 = await getOrCreateNestedFileHandle(root.asHandle(), asVfsPath('z.txt'));
    await writeOpfsFile(f1, new Uint8Array([1, 2, 3]));
    const f2 = await getOrCreateNestedFileHandle(root.asHandle(), asVfsPath('images/b.png'));
    await writeOpfsFile(f2, new Uint8Array([4, 5]));
    const f3 = await getOrCreateNestedFileHandle(root.asHandle(), asVfsPath('images/a.png'));
    await writeOpfsFile(f3, new Uint8Array([6]));
    const marker = await getOrCreateNestedFileHandle(root.asHandle(), asVfsPath(DOWNLOAD_RETAIN_MARKER));
    await writeOpfsFile(marker, new TextEncoder().encode('{}'));

    const all = await walkOpfsDirectory(root.asHandle());
    expect(all.map((s) => s.path)).toEqual(['images/a.png', 'images/b.png', 'z.txt']);
    expect(all[0]).toMatchObject({
      kind: 'file',
      size: 1,
      fingerprint: `1:${all[0].lastModified}`,
    });

    const sub = await walkOpfsDirectory(root.asHandle(), asVfsPath('images'));
    expect(sub.map((s) => s.path)).toEqual(['images/a.png', 'images/b.png']);

    expect(await walkOpfsDirectory(root.asHandle(), asVfsPath('nonexistent'))).toEqual([]);

    // Exercise values()-only fallback
    const valuesOnlyDir = {
      kind: 'directory' as const,
      name: 'root',
      getDirectoryHandle: root.getDirectoryHandle.bind(root),
      getFileHandle: root.getFileHandle.bind(root),
      removeEntry: root.removeEntry.bind(root),
      values: root.values.bind(root),
    } as unknown as FileSystemDirectoryHandle;
    const fromValues = await walkOpfsDirectory(valuesOnlyDir);
    expect(fromValues.map((s) => s.path)).toEqual(['images/a.png', 'images/b.png', 'z.txt']);

    const ac = new AbortController();
    ac.abort();
    await expect(walkOpfsDirectory(root.asHandle(), VFS_ROOT, ac.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('writeOpfsFile', () => {
  it('writes Blob, sliced ArrayBufferView, and ReadableStream via createWritable on main thread', async () => {
    const file = new MockFileHandle('out.bin');
    await writeOpfsFile(file.asHandle(), new Blob(['hello']));
    expect(new TextDecoder().decode(file.record.data)).toBe('hello');

    const backing = new Uint8Array([9, 1, 2, 3, 9]);
    await writeOpfsFile(file.asHandle(), backing.subarray(1, 4));
    expect(Array.from(file.record.data)).toEqual([1, 2, 3]);

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([10, 20]));
        controller.enqueue(new Uint8Array([30, 40]));
        controller.close();
      },
    });
    await writeOpfsFile(file.asHandle(), stream);
    expect(Array.from(file.record.data)).toEqual([10, 20, 30, 40]);
  });

  it('aborts writable and cancels stream reader when aborted mid-stream', async () => {
    const file = new MockFileHandle('abort.bin');
    const cancel = vi.fn();
    const ac = new AbortController();
    let reads = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        reads += 1;
        if (reads === 1) {
          controller.enqueue(new Uint8Array([1, 2, 3]));
        } else {
          ac.abort();
        }
      },
      cancel,
    });

    await expect(writeOpfsFile(file.asHandle(), stream, ac.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    const writable = await file.createWritable.mock.results[0].value;
    expect(writable.abort).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalled();
  });

  it('uses createSyncAccessHandle in a Dedicated Worker with sequential advancing offsets', async () => {
    class FakeWorkerGlobalScope {}
    const originalProto = Object.getPrototypeOf(globalThis) as object;
    Object.setPrototypeOf(globalThis, FakeWorkerGlobalScope.prototype);
    vi.stubGlobal('WorkerGlobalScope', FakeWorkerGlobalScope);

    try {
      const writes: Array<{ bytes: number[]; at: number }> = [];
      const syncHandle = {
        truncate: vi.fn(),
        write: vi.fn((buffer: Uint8Array, options?: { at?: number }) => {
          const slice = buffer.slice(0, Math.min(2, buffer.byteLength));
          writes.push({ bytes: Array.from(slice), at: options?.at ?? 0 });
          return slice.byteLength;
        }),
        flush: vi.fn(),
        close: vi.fn(),
      };
      const file = new MockFileHandle('worker.bin');
      const handleWithSync = Object.assign(file.asHandle(), {
        createSyncAccessHandle: vi.fn(async () => syncHandle),
      });

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]));
          controller.enqueue(new Uint8Array([4, 5]));
          controller.close();
        },
      });
      await writeOpfsFile(handleWithSync, stream);

      expect(syncHandle.truncate).toHaveBeenCalledWith(0);
      expect(writes).toEqual([
        { bytes: [1, 2], at: 0 },
        { bytes: [3], at: 2 },
        { bytes: [4, 5], at: 3 },
      ]);
      expect(syncHandle.flush).toHaveBeenCalledTimes(1);
      expect(syncHandle.close).toHaveBeenCalledTimes(1);
      expect(file.createWritable).not.toHaveBeenCalled();
    } finally {
      Object.setPrototypeOf(globalThis, originalProto);
    }
  });

  it('falls back to createWritable if createSyncAccessHandle throws NoModificationAllowedError', async () => {
    class FakeWorkerGlobalScope {}
    const originalProto = Object.getPrototypeOf(globalThis) as object;
    Object.setPrototypeOf(globalThis, FakeWorkerGlobalScope.prototype);
    vi.stubGlobal('WorkerGlobalScope', FakeWorkerGlobalScope);

    try {
      const file = new MockFileHandle('fallback.bin');
      const handleWithSync = Object.assign(file.asHandle(), {
        createSyncAccessHandle: vi.fn(async () => {
          throw makeDomError('NoModificationAllowedError');
        }),
      });

      await writeOpfsFile(handleWithSync, new Uint8Array([7, 8, 9]));
      expect(file.createWritable).toHaveBeenCalledTimes(1);
      expect(Array.from(file.record.data)).toEqual([7, 8, 9]);
    } finally {
      Object.setPrototypeOf(globalThis, originalProto);
    }
  });

  it('closes sync access handle and rethrows on abort during worker write', async () => {
    class FakeWorkerGlobalScope {}
    const originalProto = Object.getPrototypeOf(globalThis) as object;
    Object.setPrototypeOf(globalThis, FakeWorkerGlobalScope.prototype);
    vi.stubGlobal('WorkerGlobalScope', FakeWorkerGlobalScope);

    try {
      const syncHandle = {
        truncate: vi.fn(),
        write: vi.fn((buffer: Uint8Array) => buffer.byteLength),
        flush: vi.fn(),
        close: vi.fn(),
      };
      const file = new MockFileHandle('worker-abort.bin');
      const handleWithSync = Object.assign(file.asHandle(), {
        createSyncAccessHandle: vi.fn(async () => syncHandle),
      });

      const ac = new AbortController();
      let step = 0;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          step += 1;
          if (step === 1) {
            controller.enqueue(new Uint8Array([1]));
          } else {
            ac.abort();
          }
        },
      });

      await expect(writeOpfsFile(handleWithSync, stream, ac.signal)).rejects.toMatchObject({
        name: 'AbortError',
      });
      expect(syncHandle.flush).not.toHaveBeenCalled();
      expect(syncHandle.close).toHaveBeenCalledTimes(1);
    } finally {
      Object.setPrototypeOf(globalThis, originalProto);
    }
  });

  it('skips SyncAccessHandle.flush when durable is false', async () => {
    class FakeWorkerGlobalScope {}
    const originalProto = Object.getPrototypeOf(globalThis) as object;
    Object.setPrototypeOf(globalThis, FakeWorkerGlobalScope.prototype);
    vi.stubGlobal('WorkerGlobalScope', FakeWorkerGlobalScope);

    try {
      const syncHandle = {
        truncate: vi.fn(),
        write: vi.fn((buffer: Uint8Array) => buffer.byteLength),
        flush: vi.fn(),
        close: vi.fn(),
      };
      const file = new MockFileHandle('ephemeral.bin');
      const handleWithSync = Object.assign(file.asHandle(), {
        createSyncAccessHandle: vi.fn(async () => syncHandle),
      });

      await writeOpfsFile(handleWithSync, new Uint8Array([1, 2, 3]), undefined, { durable: false });
      expect(syncHandle.flush).not.toHaveBeenCalled();
      expect(syncHandle.close).toHaveBeenCalledTimes(1);
    } finally {
      Object.setPrototypeOf(globalThis, originalProto);
    }
  });
});
