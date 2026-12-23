import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useReconstructionStore } from '../../store/reconstructionStore';
import { buildFile, buildLoadedFiles, buildReconstruction } from '../../test/builders/colmapBuilders';
import { useCacheStatsIndicatorStoreFacade } from './useCacheStatsIndicatorStoreFacade';
import { assertVfsPath } from '../../vfs/paths';

describe('useCacheStatsIndicatorStoreFacade', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
  });

  it('collects cache stats reconstruction state from the reconstruction store', () => {
    const reconstruction = buildReconstruction();
    useReconstructionStore.setState({
      reconstruction,
      loadedFiles: buildLoadedFiles({ splatFile: buildFile('scene.ply') }),
    });

    const { result } = renderHook(() => useCacheStatsIndicatorStoreFacade());

    expect(result.current.reconstruction).toBe(reconstruction);
    expect(result.current.hasSplatFile).toBe(true);
    expect(result.current.hasMediaLayer).toBe(false);
    expect(result.current.unposedPhotoCount).toBe(0);
  });

  it('reports active photo counts for unposed mediaLayer scenes', () => {
    const a = assertVfsPath('a.jpg');
    const b = assertVfsPath('b.jpg');
    useReconstructionStore.setState({
      reconstruction: null,
      mediaLayer: {
        entries: new Map([
          [a, { path: a, registeredName: 'a.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'unposed' }],
          [b, { path: b, registeredName: 'b.jpg', orientation: 1, sourceKind: 'photo', registrationStatus: 'unposed', deleted: true }],
        ]),
        order: [a, b],
        hasMasks: false,
        pendingVideos: [],
      },
    });

    const { result } = renderHook(() => useCacheStatsIndicatorStoreFacade());

    expect(result.current.hasMediaLayer).toBe(true);
    expect(result.current.unposedPhotoCount).toBe(1);
  });
});
