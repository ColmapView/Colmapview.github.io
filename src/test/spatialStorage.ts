import { vi } from 'vitest';

/** Per-test OPFS with exclusive sync handles, logical file sizes and optional short transfers.
 * Restore the navigator with vi.unstubAllGlobals() in afterEach. */
export function stubSpatialStorage({ quotaBytes = Infinity, maxTransferBytes = Infinity, readError }: {
  quotaBytes?: number; maxTransferBytes?: number; readError?: Error;
} = {}) {
  const files = new Map<string, Uint8Array>();
  const opened = new Set<string>();
  const state = { files, reads: 0, writes: 0, get openHandles() { return opened.size; } };
  let used = 0;
  const directory = {
    async removeEntry(name: string) {
      if (opened.has(name)) throw new DOMException('Still open', 'InvalidStateError');
      const bytes = files.get(name);
      if (!bytes) throw new DOMException('No such file', 'NotFoundError');
      used -= bytes.length;
      files.delete(name);
    },
    async getFileHandle(name: string, options?: { create?: boolean }) {
      if (!files.has(name)) {
        if (!options?.create) throw new DOMException('No such file', 'NotFoundError');
        files.set(name, new Uint8Array());
      }
      return {
        async createSyncAccessHandle() {
          if (opened.has(name)) throw new DOMException('Already open', 'NoModificationAllowedError');
          opened.add(name);
          let closed = false;
          function current(at: number) {
            if (closed) throw new DOMException('Closed', 'InvalidStateError');
            if (!Number.isSafeInteger(at) || at < 0) throw new RangeError('Invalid file offset.');
            return files.get(name)!;
          }
          return {
            read(dest: Uint8Array, { at }: { at: number }) {
              const file = current(at);
              state.reads++;
              if (readError) throw readError;
              const n = Math.min(maxTransferBytes, dest.length, Math.max(0, file.length - at));
              dest.set(file.subarray(at, at + n));
              return n;
            },
            write(source: Uint8Array, { at }: { at: number }) {
              let file = current(at);
              const n = Math.min(maxTransferBytes, source.length);
              const end = at + n;
              if (end > file.length) {
                if (used + end - file.length > quotaBytes) throw new DOMException('No space', 'QuotaExceededError');
                used += end - file.length;
                let buffer = file.buffer;
                if (end > buffer.byteLength) {
                  const next = new Uint8Array(Math.max(end, buffer.byteLength * 2));
                  next.set(file);
                  buffer = next.buffer;
                }
                file = new Uint8Array(buffer, 0, end);
                files.set(name, file);
              }
              file.set(source.subarray(0, n), at);
              state.writes++;
              return n;
            },
            close() { if (!closed) opened.delete(name); closed = true; },
          };
        },
      };
    },
  };
  const storage = { async getDirectory() { return { async getDirectoryHandle() { return directory; } }; } };
  vi.stubGlobal('navigator', { userAgent: globalThis.navigator?.userAgent ?? '', storage });
  return state;
}
