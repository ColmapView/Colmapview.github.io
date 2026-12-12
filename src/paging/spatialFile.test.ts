import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubSpatialStorage } from '../test/spatialStorage';
import { openSpatialFile, SpatialStorageError } from './spatialFile';

afterEach(() => { vi.unstubAllGlobals(); });

describe('spatial scratch files', () => {
  it('finishes short transfers at the correct byte offsets without overwriting surrounding bytes', async () => {
    const state = stubSpatialStorage({ maxTransferBytes: 3, quotaBytes: 16 });
    const file = await openSpatialFile();
    try {
      const input = Uint8Array.of(99, 1, 2, 3, 4, 5, 6, 7, 99);
      file.write(5, input.subarray(1, 8));
      file.write(8, Uint8Array.of(40, 50));
      const dest = new Uint8Array(11).fill(99);
      file.read(3, dest.subarray(1, 10));
      expect([...dest]).toEqual([99, 0, 0, 1, 2, 3, 40, 50, 6, 7, 99]);
      expect(() => file.read(11, new Uint8Array(2))).toThrow(SpatialStorageError);
      expect(() => file.write(16, Uint8Array.of(8))).toThrow(SpatialStorageError);
      expect(() => file.read(-1, new Uint8Array(1))).toThrow(RangeError);
    } finally { await file.dispose(); }
    expect(state.openHandles).toBe(0);
    expect(state.files.size).toBe(0);
  });

  it('reports blocked storage but preserves a caller cancellation reason', async () => {
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => { throw new DOMException('Blocked', 'SecurityError'); } } });
    await expect(openSpatialFile()).rejects.toBeInstanceOf(SpatialStorageError);
    const controller = new AbortController();
    const reason = new Error('cancelled');
    controller.abort(reason);
    await expect(openSpatialFile(controller.signal)).rejects.toBe(reason);
  });
});
