import { afterEach, describe, expect, it, vi } from 'vitest';
import { CacheDisposalPriority, CacheManager } from '../../cache/CacheManager';
import {
  acquireGpuJob,
  getActiveGpuJob,
  releaseGpuJob,
  subscribeActiveGpuJob,
} from '../../utils/gpuJobLock';
import {
  beginReconstructionLoad,
  cancelPendingReconstructionLoad,
  getReconstructionLoadGeneration,
  hasReconstructionSceneCommitted,
  isReconstructionLoadPending,
  markReconstructionSceneCommitted,
} from '../../wasm/reconstructionLoadLifecycle';

describe('concurrencyStateMachines: GpuJobLock', () => {
  afterEach(() => {
    // Ensure clean state even if a test fails mid-lock
    const current = getActiveGpuJob();
    if (current !== null) {
      // No force-reset export exists; tests must release their own tokens cleanly.
    }
  });

  it('enforces mutual exclusion and prevents stale tokens from releasing newer owners', () => {
    const events: (string | null)[] = [];
    const unsubscribe = subscribeActiveGpuJob(() => events.push(getActiveGpuJob()));

    expect(getActiveGpuJob()).toBeNull();
    const sfmToken = acquireGpuJob('sfm');
    expect(sfmToken).not.toBeNull();
    expect(Object.isFrozen(sfmToken)).toBe(true);
    expect(getActiveGpuJob()).toBe('sfm');

    // Concurrent acquire is rejected
    expect(acquireGpuJob('training')).toBeNull();
    expect(acquireGpuJob('sfm')).toBeNull();

    // Release with valid token transitions back to Idle
    expect(releaseGpuJob(null)).toBe(false);
    expect(releaseGpuJob(undefined)).toBe(false);
    expect(releaseGpuJob(sfmToken)).toBe(true);
    expect(getActiveGpuJob()).toBeNull();

    // Re-acquire for training, then attempt stale release with old sfmToken
    const trainToken = acquireGpuJob('training');
    expect(trainToken).not.toBeNull();
    expect(releaseGpuJob(sfmToken)).toBe(false);
    expect(getActiveGpuJob()).toBe('training');

    // Double-release safety after valid release
    expect(releaseGpuJob(trainToken)).toBe(true);
    expect(releaseGpuJob(trainToken)).toBe(false);
    expect(getActiveGpuJob()).toBeNull();
    expect(events).toEqual(['sfm', null, 'training', null]);
    unsubscribe();
  });
});

describe('concurrencyStateMachines: LoadGeneration staleness guard', () => {
  afterEach(() => {
    cancelPendingReconstructionLoad();
  });

  it('strictly increments generation, aborts superseded loads, and rejects stale commits', () => {
    const g0 = getReconstructionLoadGeneration();
    const load1 = beginReconstructionLoad();
    expect(getReconstructionLoadGeneration()).toBe(g0 + 1);
    expect(isReconstructionLoadPending()).toBe(true);
    expect(() => load1.assertCurrent()).not.toThrow();

    // Start load2 -> load1 is aborted and stale
    const load2 = beginReconstructionLoad();
    expect(getReconstructionLoadGeneration()).toBe(g0 + 2);
    expect(load1.signal.aborted).toBe(true);
    expect(() => load1.assertCurrent()).toThrow();
    expect(() => load2.assertCurrent()).not.toThrow();

    // Stale commit and finish must not clobber load2
    markReconstructionSceneCommitted(load1.signal);
    expect(hasReconstructionSceneCommitted(load1.signal)).toBe(false);
    expect(hasReconstructionSceneCommitted(load2.signal)).toBe(false);
    load1.finish();
    expect(isReconstructionLoadPending()).toBe(true);

    // Valid commit for load2 succeeds
    markReconstructionSceneCommitted(load2.signal);
    expect(hasReconstructionSceneCommitted(load2.signal)).toBe(true);

    // Cancel aborts load2 and bumps generation
    cancelPendingReconstructionLoad();
    expect(getReconstructionLoadGeneration()).toBe(g0 + 3);
    expect(load2.signal.aborted).toBe(true);
    expect(hasReconstructionSceneCommitted(load2.signal)).toBe(false);
    expect(isReconstructionLoadPending()).toBe(false);
  });
});

describe('concurrencyStateMachines: CacheManager priority eviction DAG', () => {
  afterEach(() => {
    CacheManager.reset();
  });

  it('disposes caches in strict priority order and respects intra-priority dependsOn DAG', () => {
    const order: string[] = [];
    CacheManager.register({
      name: 'zipCache',
      label: 'ZIP',
      priority: CacheDisposalPriority.ARCHIVE,
      clear: () => order.push('zipCache'),
    });
    CacheManager.register({
      name: 'fileB',
      label: 'File B',
      priority: CacheDisposalPriority.FILE_CACHE,
      dependsOn: ['fileA'],
      clear: () => order.push('fileB'),
    });
    CacheManager.register({
      name: 'fileA',
      label: 'File A',
      priority: CacheDisposalPriority.FILE_CACHE,
      clear: () => order.push('fileA'),
    });
    CacheManager.register({
      name: 'blobs',
      label: 'Blobs',
      priority: CacheDisposalPriority.BLOB_URL,
      clear: () => order.push('blobs'),
    });
    CacheManager.register({
      name: 'bitmaps',
      label: 'Bitmaps',
      priority: CacheDisposalPriority.BITMAP,
      clear: () => order.push('bitmaps'),
    });
    CacheManager.register({
      name: 'textures',
      label: 'Textures',
      priority: CacheDisposalPriority.TEXTURE,
      clear: () => {
        order.push('textures');
        // Re-entrant clearAll must be safely ignored
        CacheManager.clearAll();
      },
    });

    CacheManager.clearAll();
    expect(order).toEqual(['textures', 'bitmaps', 'blobs', 'fileA', 'fileB', 'zipCache']);

    // preserveZip skips zipCache
    order.length = 0;
    CacheManager.clearAll({ preserveZip: true });
    expect(order).toEqual(['textures', 'bitmaps', 'blobs', 'fileA', 'fileB']);
  });

  it('continues clearing remaining caches when one clear() throws', () => {
    const order: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      CacheManager.register({
        name: 'failing',
        label: 'Failing',
        priority: CacheDisposalPriority.TEXTURE,
        clear: () => {
          order.push('failing');
          throw new Error('boom');
        },
      });
      CacheManager.register({
        name: 'survivor',
        label: 'Survivor',
        priority: CacheDisposalPriority.ARCHIVE,
        clear: () => order.push('survivor'),
      });
      CacheManager.clearAll();
      expect(order).toEqual(['failing', 'survivor']);
    } finally {
      spy.mockRestore();
    }
  });
});
