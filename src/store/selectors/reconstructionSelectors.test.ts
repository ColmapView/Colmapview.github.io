import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCamera, buildReconstruction } from '../../test/builders';
import { assertVfsPath } from '../../vfs/paths';
import { useReconstructionStore } from '../reconstructionStore';
import { usePointPickingStore } from '../stores/pointPickingStore';
import {
  getLiveReconstructionState,
  subscribeReconstructionState,
  useCacheStatsSource,
  useCameraMatchesSource,
  useMultiCamera,
  usePickingCursorState,
  useReconstructionModel,
} from './reconstructionSelectors';

beforeEach(() => {
  useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
  usePointPickingStore.setState(usePointPickingStore.getInitialState(), true);
});

describe('reconstructionSelectors', () => {
  it('supports live state reads and subscriptions', () => {
    const listener = vi.fn();
    const unsub = subscribeReconstructionState(listener);
    useReconstructionStore.setState({ sceneGeneration: 7 });
    expect(getLiveReconstructionState().sceneGeneration).toBe(7);
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('exposes model, multiCamera, matches source, picking cursor, and cache stats', () => {
    const model = renderHook(useReconstructionModel);
    const multi = renderHook(useMultiCamera);
    const matches = renderHook(useCameraMatchesSource);
    const picking = renderHook(usePickingCursorState);
    const cache = renderHook(useCacheStatsSource);

    expect(model.result.current).toBeNull();
    expect(multi.result.current).toBe(false);
    expect(matches.result.current.reconstruction).toBeNull();
    expect(picking.result.current).toEqual({ pickingMode: 'off', selectedPointsLength: 0 });
    expect(cache.result.current).toEqual({
      reconstruction: null,
      hasSplatFile: false,
      hasMediaLayer: false,
      unposedPhotoCount: 0,
    });

    const rec = buildReconstruction({ cameras: [buildCamera({ cameraId: 1 }), buildCamera({ cameraId: 2 })] });
    act(() => {
      useReconstructionStore.setState({
        reconstruction: rec,
        mediaLayer: {
          entries: new Map([[assertVfsPath('a.jpg'), {
            path: assertVfsPath('a.jpg'),
            registeredName: 'a.jpg',
            orientation: 1,
            sourceKind: 'photo',
            registrationStatus: 'unposed',
          }]]),
          order: [assertVfsPath('a.jpg')],
          hasMasks: false,
          pendingVideos: [],
        },
      });
      usePointPickingStore.setState({ pickingMode: 'origin-1pt' });
    });

    expect(model.result.current).toBe(rec);
    expect(multi.result.current).toBe(true);
    expect(matches.result.current.reconstruction).toBe(rec);
    expect(picking.result.current.pickingMode).toBe('origin-1pt');
    expect(cache.result.current.hasMediaLayer).toBe(true);
  });
});
