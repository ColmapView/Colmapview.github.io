import {
  acquireTemporaryLease, archiveStorageDirectory, cleanupArchiveTemporaryFiles,
  hasArchiveStorage, removeArchiveTemporaryFile,
} from '../archive/temporaryStorage';

/** Scratch files never outlive their worker. Keep file addresses as numbers, not uint32s. */
export interface SpatialFile {
  read(at: number, destination: Uint8Array): void;
  write(at: number, bytes: Uint8Array): void;
  dispose(): Promise<void>;
}

export class SpatialStorageError extends Error {
  constructor(cause: unknown) {
    super(`Spatial storage unavailable: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = 'SpatialStorageError';
  }
}

// createSyncAccessHandle is available in dedicated workers, not in lib.dom.
interface SyncHandle {
  read(bytes: Uint8Array, options: { at: number }): number;
  write(bytes: Uint8Array, options: { at: number }): number;
  close(): void;
}

function transfer(handle: SyncHandle, op: 'read' | 'write', at: number, bytes: Uint8Array): void {
  if (!Number.isSafeInteger(at) || at < 0 || bytes.length > Number.MAX_SAFE_INTEGER - at) {
    throw new RangeError('Invalid spatial file range.');
  }
  try {
    for (let offset = 0; offset < bytes.length;) {
      const n = handle[op](offset === 0 ? bytes : bytes.subarray(offset), { at: at + offset });
      if (!n) throw new Error(`Incomplete spatial file ${op}.`);
      offset += n;
    }
  } catch (cause) {
    throw new SpatialStorageError(cause);
  }
}

/** The lease also covers the interval between closing the sync handle and unlinking. */
export async function openSpatialFile(signal = new AbortController().signal): Promise<SpatialFile> {
  signal.throwIfAborted();
  if (!hasArchiveStorage() || !globalThis.crypto?.randomUUID) throw new SpatialStorageError('OPFS is not available.');
  const name = `spatial-${crypto.randomUUID()}`;
  let handle: SyncHandle | undefined;
  let leased = false;
  async function release() {
    try { handle?.close(); }
    finally { if (leased) await removeArchiveTemporaryFile(name); }
  }
  try {
    await cleanupArchiveTemporaryFiles();
    await acquireTemporaryLease(name, signal);
    leased = true;
    const directory = await archiveStorageDirectory();
    signal.throwIfAborted();
    const file = await directory.getFileHandle(name, { create: true }) as FileSystemFileHandle & {
      createSyncAccessHandle?(): Promise<SyncHandle>;
    };
    if (!file.createSyncAccessHandle) throw new Error('OPFS random access requires a dedicated worker.');
    handle = await file.createSyncAccessHandle();
    signal.throwIfAborted();
  } catch (cause) {
    await release().catch(() => {}); // preserve the original storage or cancellation error
    signal.throwIfAborted();
    throw new SpatialStorageError(cause);
  }
  const opened = handle;
  let disposal: Promise<void> | undefined;
  return {
    read: (at, bytes) => transfer(opened, 'read', at, bytes),
    write: (at, bytes) => transfer(opened, 'write', at, bytes),
    dispose: () => disposal ??= release(),
  };
}
