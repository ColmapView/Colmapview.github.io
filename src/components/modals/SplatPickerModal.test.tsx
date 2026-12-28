import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useReconstructionStore } from '../../store/stores/reconstructionStore';
import { useSplatBackendStore } from '../../store/stores/splatBackendStore';
import { useUIStore } from '../../store/stores/uiStore';
import { useIsTouchDevice } from '../../hooks/useIsTouchDevice';
import { SplatPickerModal } from './SplatPickerModal';
import { beginReconstructionLoad, markReconstructionSceneCommitted } from '../../wasm/reconstructionLoadLifecycle';

// The device-memory hint must key on the hardware touch signal (detectTouchDevice,
// which drives the auto-load budget), NOT the UI touchMode flag. Post-T9 a
// phone-width desktop window is touchMode=true but keeps the 150MB desktop budget.
vi.mock('../../hooks/useIsTouchDevice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useIsTouchDevice')>();
  return { ...actual, useIsTouchDevice: vi.fn(() => false) };
});

const mockUseIsTouchDevice = vi.mocked(useIsTouchDevice);
const MEMORY_WARNING = "may exceed this device's memory";

// Above the touch download budget, but not large enough to trigger paging.
function openPickerWithOverBudgetSplat() {
  useReconstructionStore.setState({
    showSplatPicker: true,
    loadedFiles: {
      imageFiles: new Map(),
      hasMasks: false,
      splatFileSources: [{ id: 'mid', path: 'splats/mid.ply', url: 'u', size: 55_000_000 }],
    },
  });
}

describe('SplatPickerModal COLMAP-only selection', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useUIStore.setState(useUIStore.getInitialState(), true);
    useSplatBackendStore.setState(useSplatBackendStore.getInitialState(), true);
    mockUseIsTouchDevice.mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
    useReconstructionStore.getState().clear();
    vi.unstubAllGlobals();
  });

  it.each(['None', 'Skip', 'Escape', 'backdrop'])('%s cancels a pending HF PLY without replacing COLMAP data', async choice => {
    let resolveDownload!: (response: Response) => void;
    let downloadSignal: AbortSignal | null | undefined;
    const request = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>(resolve => {
      downloadSignal = init?.signal;
      resolveDownload = resolve;
    }));
    vi.stubGlobal('fetch', request);
    const camerasFile = new File(['cameras'], 'cameras.bin');
    const imagesFile = new File(['images'], 'images.bin');
    const points3DFile = new File(['points'], 'points3D.bin');
    useReconstructionStore.setState({
      showSplatPicker: true,
      loadedFiles: {
        camerasFile, imagesFile, points3DFile, imageFiles: new Map(), hasMasks: false,
        splatFileSources: [{ id: 'mid', path: 'scene.ply',
          url: 'https://huggingface.co/datasets/owner/scene/resolve/main/scene.ply', size: 91_000_000 }],
      },
    });
    render(<SplatPickerModal />);
    let pending!: Promise<void>;
    act(() => { pending = useReconstructionStore.getState().selectSplatSource('mid'); });
    await waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(downloadSignal?.aborted).toBe(false);

    if (choice === 'None') fireEvent.click(screen.getByRole('button', { name: 'None - COLMAP only' }));
    else if (choice === 'Skip') fireEvent.click(screen.getByRole('button', { name: 'Skip (COLMAP only)' }));
    else if (choice === 'Escape') fireEvent.keyDown(document, { key: 'Escape' });
    else fireEvent.click(screen.getByRole('dialog'));

    expect(downloadSignal?.aborted).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useReconstructionStore.getState().urlLoading).toBe(false);
    expect(useReconstructionStore.getState().urlProgress).toBeNull();
    // A provider response arriving after cancellation must not reactivate the tile.
    await act(async () => {
      resolveDownload(new Response(new Uint8Array([1, 2, 3])));
      await pending;
    });
    const state = useReconstructionStore.getState();
    expect(state.loadedFiles).toMatchObject({ camerasFile, imagesFile, points3DFile });
    expect(state.loadedFiles?.splatFile).toBeUndefined();
    expect(state.requestedSplatSourceId).toBeNull();
    expect(state.urlError).toBeNull();
    expect(state.urlLoading).toBe(false);
    expect(request).toHaveBeenCalledOnce();
  });
});

describe('SplatPickerModal while a dataset replaces its scene', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useUIStore.setState(useUIStore.getInitialState(), true);
    mockUseIsTouchDevice.mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
    useReconstructionStore.getState().clear();
  });

  function openPicker() {
    const file = new File(['splat'], 'scene.spz');
    useReconstructionStore.setState({ showSplatPicker: true,
      loadedFiles: { imageFiles: new Map(), hasMasks: false, splatFiles: [file],
        splatFileSources: [{ id: file.name, path: file.name, file }] } });
    render(<SplatPickerModal />);
    return file;
  }

  describe.each(['parsing', 'URL download'] as const)('during %s', phase => {
    it.each(['None', 'tile', 'Skip', 'Escape'] as const)('keeps the dataset progress and Cancel after %s in the old picker', choice => {
      openPicker();
      const store = useReconstructionStore.getState;
      const parsing = phase === 'parsing' ? beginReconstructionLoad() : null;
      const signal = parsing?.signal ?? store().tryStartUrlLoad()!;
      const progress = { percent: 25, message: phase === 'parsing' ? 'Parsing COLMAP files...' : 'Downloading dataset ZIP...' };
      const revision = store().splatSelectionRevision;
      try {
        act(() => useReconstructionStore.setState({ urlLoading: true, urlProgress: progress }));
        if (choice === 'Escape') fireEvent.keyDown(document, { key: 'Escape' });
        else fireEvent.click(screen.getByRole('button', { name: choice === 'None' ? 'None - COLMAP only'
          : choice === 'Skip' ? 'Skip (COLMAP only)' : 'scene.spz' }));
        expect(store()).toMatchObject({ urlLoading: true, urlProgress: progress, splatSelectionRevision: revision });
        expect(store().loadedFiles?.splatFile).toBeUndefined();
        act(() => store().cancelLoading());
        expect(signal.aborted).toBe(true);
      } finally {
        parsing?.finish();
        if (!parsing) act(() => store().finishUrlLoad(signal));
      }
    });
  });

  it('allows picking the committed scene while its URL restoration continues', () => {
    const file = openPicker();
    const store = useReconstructionStore.getState;
    const signal = store().tryStartUrlLoad()!;
    const parsing = beginReconstructionLoad();
    markReconstructionSceneCommitted(parsing.signal, signal);
    parsing.finish();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'scene.spz' }));
      expect(store().loadedFiles?.splatFile).toBe(file);
      expect(signal.aborted).toBe(false);
      expect(store().urlLoadActive).toBe(true);
    } finally {
      act(() => store().finishUrlLoad(signal));
    }
  });
});

describe('SplatPickerModal closing over an activated splat', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useUIStore.setState(useUIStore.getInitialState(), true);
    mockUseIsTouchDevice.mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
    useReconstructionStore.getState().clear();
  });

  function openPickerOverTwoTiles() {
    const a = new File(['a'], 'a.spz');
    useReconstructionStore.setState({
      showSplatPicker: true,
      loadedFiles: { imageFiles: new Map(), hasMasks: false, splatFiles: [a], splatFileSources: [
        { id: 'a.spz', path: 'a.spz', url: 'https://example.com/a.spz', file: a },
        { id: 'b.spz', path: 'b.spz', url: 'https://example.com/b.spz', size: 100 }] },
    });
    render(<SplatPickerModal />);
    return a;
  }

  it.each(['Close', 'Escape', 'backdrop'] as const)('keeps a splat activated while it was open on %s', async close => {
    const a = openPickerOverTwoTiles();
    // What n does with the picker open: show the next tile.
    await act(async () => { await useReconstructionStore.getState().selectSplatSource('a.spz'); });

    if (close === 'Close') fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    else if (close === 'Escape') fireEvent.keyDown(document, { key: 'Escape' });
    else fireEvent.click(screen.getByRole('dialog'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const state = useReconstructionStore.getState();
    expect(state.loadedFiles?.splatFile).toBe(a);
    expect(state.loadedFiles?.splatFileSources?.[0].file).toBe(a);
  });

  it('still chooses None from its None row while a splat shows', async () => {
    openPickerOverTwoTiles();
    await act(async () => { await useReconstructionStore.getState().selectSplatSource('a.spz'); });
    fireEvent.click(screen.getByRole('button', { name: 'None - COLMAP only' }));
    expect(useReconstructionStore.getState().loadedFiles?.splatFile).toBeUndefined();
  });
});

describe('SplatPickerModal device-memory hint', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useUIStore.setState(useUIStore.getInitialState(), true);
    mockUseIsTouchDevice.mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
  });

  it('warns when the hardware is a touch device even if UI touch mode is off', () => {
    mockUseIsTouchDevice.mockReturnValue(true);
    useUIStore.setState({ touchMode: false });
    openPickerWithOverBudgetSplat();

    render(<SplatPickerModal />);

    expect(screen.getByText(MEMORY_WARNING)).toBeInTheDocument();
  });

  it('does not warn on non-touch hardware even when UI touch mode is on (phone-width desktop)', () => {
    mockUseIsTouchDevice.mockReturnValue(false);
    useUIStore.setState({ touchMode: true });
    openPickerWithOverBudgetSplat();

    render(<SplatPickerModal />);

    expect(screen.queryByText(MEMORY_WARNING)).not.toBeInTheDocument();
  });
});

describe('SplatPickerModal paged sources', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useUIStore.setState(useUIStore.getInitialState(), true);
    mockUseIsTouchDevice.mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
  });

  it.each([
    { path: 'huge.ply', size: 1_040_000_634, splatCount: 10_000_000 },
    { path: 'packed.ply', size: 56_000_000, splatCount: 3_500_000 },
    { path: 'scene.sog', size: 40_000_000 },
    { path: 'bicycle.sog', size: 68_200_000, splatCount: 5_000_000 },
  ])('lets a phone explicitly select paged $path, including sources above the download budget', source => {
    const selectSplatSource = vi.fn();
    mockUseIsTouchDevice.mockReturnValue(true);
    useReconstructionStore.setState({
      showSplatPicker: true,
      loadedFiles: {
        imageFiles: new Map(),
        hasMasks: false,
        splatFileSources: [{ id: 'tile', url: 'u', ...source }],
      },
      selectSplatSource,
    });
    render(<SplatPickerModal />);
    expect(screen.getByText('shown in pages')).toBeInTheDocument();
    fireEvent.click(screen.getByText(source.path));
    expect(selectSplatSource).toHaveBeenCalledWith('tile');
  });
});
