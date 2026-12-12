import { vi } from 'vitest';

/** Per-test OPFS writers and Web Locks. Set lastModified to exercise cleanup of old files. */
export function stubStreamStorage(lastModified?: number) {
  const files = new Map<string, File>();
  const held = new Set<string>();
  const removeEntry = vi.fn(async (name: string) => { files.delete(name); });
  const write = vi.fn(async (_bytes: Uint8Array) => {});
  const abort = vi.fn(async () => {});
  const directory = {
    removeEntry,
    async *keys() { yield* files.keys(); },
    async getFileHandle(name: string) {
      const parts: BlobPart[] = [];
      return {
        async createWritable() {
          return {
            async write(bytes: Uint8Array<ArrayBuffer>) { await write(bytes); parts.push(bytes); },
            async close() { files.set(name, new File(parts, name, { lastModified })); },
            abort,
          };
        },
        async getFile() { return files.get(name)!; },
      };
    },
  };
  vi.stubGlobal('navigator', {
    storage: { getDirectory: async () => ({ getDirectoryHandle: async () => directory }) },
    locks: {
      async request(name: string, options: LockOptions, callback: (lock: Lock | null) => unknown) {
        if (options.ifAvailable) return callback(held.has(name) ? null : { name } as Lock);
        held.add(name);
        try { return await callback({ name } as Lock); }
        finally { held.delete(name); }
      },
    },
  });
  return { files, held, removeEntry, write, abort };
}
