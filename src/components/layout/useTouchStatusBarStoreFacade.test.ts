import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useReconstructionStore } from '../../store/reconstructionStore';
import { useUIStore } from '../../store/stores/uiStore';
import { buildReconstruction } from '../../test/builders/colmapBuilders';
import { useTouchStatusBarStoreFacade } from './useTouchStatusBarStoreFacade';

describe('useTouchStatusBarStoreFacade', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useUIStore.setState(useUIStore.getInitialState(), true);
  });

  it('collects touch status bar dependencies from owning stores', () => {
    const reconstruction = buildReconstruction();

    useReconstructionStore.setState({
      reconstruction,
      urlLoading: true,
    });
    useUIStore.setState({
      touchUI: {
        statusBar: false,
        galleryFAB: true,
        galleryDrawer: false,
        modalControls: true,
      },
      isIdle: true,
      showAutoHideEditor: true,
    });

    const { result } = renderHook(() => useTouchStatusBarStoreFacade());

    expect(result.current).toEqual({
      touchUI: {
        statusBar: false,
        galleryFAB: true,
        galleryDrawer: false,
        modalControls: true,
      },
      autoHideButtons: true,
      isIdle: true,
      showAutoHideEditor: true,
      urlLoading: true,
      reconstruction,
      hasMediaLayer: false,
      setShowHotkeyHelp: useUIStore.getState().setShowHotkeyHelp,
    });
  });

  it('reports hasMediaLayer for unposed mediaLayer scenes', () => {
    useReconstructionStore.setState({
      reconstruction: null,
      mediaLayer: {
        entries: new Map(),
        order: [],
        hasMasks: false,
        pendingVideos: [],
      },
    });

    const { result } = renderHook(() => useTouchStatusBarStoreFacade());
    expect(result.current.hasMediaLayer).toBe(true);
    expect(result.current.reconstruction).toBeNull();
  });

  it('routes the help entry back to the ui store', () => {
    const { result } = renderHook(() => useTouchStatusBarStoreFacade());

    act(() => {
      result.current.setShowHotkeyHelp(true);
    });

    expect(useUIStore.getState().showHotkeyHelp).toBe(true);
  });
});
