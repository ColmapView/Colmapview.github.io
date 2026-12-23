import { describe, expect, it, vi } from 'vitest';
import {
  acquireGpuJob,
  getActiveGpuJob,
  releaseGpuJob,
  subscribeActiveGpuJob,
} from './gpuJobLock';

describe('gpuJobLock', () => {
  it('enforces mutual exclusion and owner-safe token release', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeActiveGpuJob(listener);
    try {
      expect(getActiveGpuJob()).toBeNull();

      const sfmToken = acquireGpuJob('sfm');
      expect(sfmToken).toEqual({ kind: 'sfm' });
      expect(getActiveGpuJob()).toBe('sfm');
      expect(listener).toHaveBeenCalledTimes(1);

      // Cannot acquire while held by another job.
      expect(acquireGpuJob('training')).toBeNull();
      expect(acquireGpuJob('sfm')).toBeNull();
      expect(listener).toHaveBeenCalledTimes(1);

      // Releasing with a wrong/forged/null token must not clobber the active lock.
      expect(releaseGpuJob({ kind: 'sfm' })).toBe(false);
      expect(releaseGpuJob(null)).toBe(false);
      expect(getActiveGpuJob()).toBe('sfm');

      // Releasing with the owning token clears the lock.
      expect(releaseGpuJob(sfmToken)).toBe(true);
      expect(getActiveGpuJob()).toBeNull();
      expect(listener).toHaveBeenCalledTimes(2);

      // Releasing an already-released stale token must not clobber a new owner.
      const trainingToken = acquireGpuJob('training');
      expect(trainingToken).toEqual({ kind: 'training' });
      expect(releaseGpuJob(sfmToken)).toBe(false);
      expect(getActiveGpuJob()).toBe('training');

      expect(releaseGpuJob(trainingToken)).toBe(true);
      expect(getActiveGpuJob()).toBeNull();
    } finally {
      unsubscribe();
    }
  });
});
