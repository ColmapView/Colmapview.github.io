import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DropZone } from './DropZone';
import { useUrlLoader } from '../../hooks/useUrlLoader';
import { useDropZoneStoreFacade } from './useDropZoneStoreFacade';
import { useReconstructionStore } from '../../store/reconstructionStore';
import { buildLoadedFiles, buildReconstruction } from '../../test/builders';

const selectedUrl = 'https://drive.google.com/file/d/1DpE-bfPPIVp7TwZeMyhmisfEwCrJ0QDd/view?resourcekey=shared-key';
const { handleDropMock, handleSelectFilesMock } = vi.hoisted(() => ({
  handleDropMock: vi.fn(),
  handleSelectFilesMock: vi.fn(),
}));

vi.mock('../../hooks/useFileDropzone', () => ({
  useFileDropzone: () => ({
    handleDrop: handleDropMock,
    handleDragOver: vi.fn(),
    handleBrowse: vi.fn(),
    handleSelectFiles: handleSelectFilesMock,
  }),
}));
vi.mock('../../hooks/useUrlLoader', () => ({ useUrlLoader: vi.fn() }));
vi.mock('./useDropZoneStoreFacade', () => ({ useDropZoneStoreFacade: vi.fn() }));
vi.mock('./DropZonePanels', () => ({
  DesktopDropZonePanel: ({ onLoadRemoteDataset, onOpenUrlModal, onDismiss }: {
    onLoadRemoteDataset: (url: string) => void; onOpenUrlModal: () => void; onDismiss: () => void;
  }) => <>
    <button type="button" onClick={() => onLoadRemoteDataset(selectedUrl)}>Select desktop Drive archive</button>
    <button type="button" onClick={onOpenUrlModal}>Load URL</button>
    <button type="button" onClick={onDismiss}>Dismiss landing</button>
  </>,
  TouchDropZonePanel: ({ onLoadRemoteDataset, onSelectMedia }: {
    onLoadRemoteDataset: (url: string) => void; onSelectMedia?: () => void;
  }) => <>
    <button type="button" onClick={() => onLoadRemoteDataset(selectedUrl)}>Select touch Drive archive</button>
    <button type="button" onClick={onSelectMedia}>Select photos / videos</button>
  </>,
}));

beforeEach(() => {
  useReconstructionStore.getState().clear();
  vi.mocked(useDropZoneStoreFacade).mockReturnValue({
    data: { error: null, reconstruction: null, hasScene: false, touchMode: false, hasUrlLoadRequest: false },
    actions: { setError: vi.fn(), cancelLoading: vi.fn() },
  });
});
afterEach(() => { cleanup(); useReconstructionStore.getState().clear(); vi.clearAllMocks(); });

describe('DropZone Drive selection loading', () => {
  it.each([false, true])('uses the existing URL loader for selected archives with touch mode %s', async touchMode => {
    const loadFromUrl = vi.fn().mockResolvedValue(true);
    const setUrlLoading = vi.fn();
    const setUrlProgress = vi.fn();
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl, loadFromManifest: vi.fn(), urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading, setUrlProgress,
    });
    vi.mocked(useDropZoneStoreFacade).mockReturnValue({
      data: { error: null, reconstruction: null, hasScene: false, touchMode, hasUrlLoadRequest: false },
      actions: { setError: vi.fn(), cancelLoading: vi.fn() },
    });
    render(<DropZone><div>Viewer</div></DropZone>);
    const initialSplatSelectionRevision = useReconstructionStore.getState().splatSelectionRevision;
    fireEvent.click(screen.getByRole('button', { name: `Select ${touchMode ? 'touch' : 'desktop'} Drive archive` }));
    expect(setUrlLoading).toHaveBeenCalledExactlyOnceWith(true);
    expect(setUrlProgress).toHaveBeenCalledExactlyOnceWith({ percent: 0, message: 'Starting...' });
    await waitFor(() => expect(loadFromUrl).toHaveBeenCalledExactlyOnceWith(selectedUrl, { initialSplatSelectionRevision }));
    expect(screen.queryByRole('dialog', { name: 'Load from URL' })).not.toBeInTheDocument();
  });

  it('leaves alone a URL load that already holds the guard', async () => {
    const loadFromUrl = vi.fn();
    const setUrlLoading = vi.fn();
    const setUrlProgress = vi.fn();
    const setError = vi.fn();
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl, loadFromManifest: vi.fn(), urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading, setUrlProgress,
    });
    vi.mocked(useDropZoneStoreFacade).mockReturnValue({
      data: { error: null, reconstruction: null, hasScene: false, touchMode: false, hasUrlLoadRequest: false },
      actions: { setError, cancelLoading: vi.fn() },
    });
    const holder = useReconstructionStore.getState().tryStartUrlLoad()!;
    render(<DropZone><div>Viewer</div></DropZone>);
    fireEvent.click(screen.getByRole('button', { name: 'Select desktop Drive archive' }));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    expect(setUrlLoading).not.toHaveBeenCalled();
    expect(setUrlProgress).not.toHaveBeenCalled();
    expect(loadFromUrl).not.toHaveBeenCalled();
    expect(setError).not.toHaveBeenCalled();
    expect(useReconstructionStore.getState().urlLoadController?.signal).toBe(holder);
    expect(holder.aborted).toBe(false);
  });
});

describe('DropZone preparation cancellation', () => {
  it('forwards the selection revision from before manifest reading to the loader', async () => {
    useReconstructionStore.getState().setLoadedFiles(buildLoadedFiles());
    let resolve!: (content: string) => void;
    const read = vi.fn(() => new Promise<string>(ok => { resolve = ok; }));
    const file = new File(['manifest'], 'manifest.json');
    Object.defineProperty(file, 'text', { value: read });
    const loadFromManifest = vi.fn().mockResolvedValue(true);
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl: vi.fn(), loadFromManifest, urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading: vi.fn(), setUrlProgress: vi.fn(),
    });
    const { container } = render(<DropZone><div>Viewer</div></DropZone>);
    const input = container.querySelector<HTMLInputElement>('input[accept=".json"]')!;
    const initialSplatSelectionRevision = useReconstructionStore.getState().splatSelectionRevision;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(read).toHaveBeenCalledOnce());
    await useReconstructionStore.getState().selectSplatSource('');
    expect(useReconstructionStore.getState().splatSelectionRevision).toBeGreaterThan(initialSplatSelectionRevision);
    const manifest = { version: 1, baseUrl: 'https://example.com/',
      files: { cameras: 'cameras.bin', images: 'images.bin', points3D: 'points3D.bin' } };
    await act(async () => { resolve(JSON.stringify(manifest)); });
    expect(loadFromManifest).toHaveBeenCalledExactlyOnceWith(manifest, { initialSplatSelectionRevision });
  });

  it.each(['resolve', 'reject'] as const)('ignores a cancelled manifest read that later %ss', async outcome => {
    let resolve!: (content: string) => void;
    let reject!: (error: Error) => void;
    const read = vi.fn(() => new Promise<string>((ok, fail) => { resolve = ok; reject = fail; }));
    const file = new File(['manifest'], 'manifest.json');
    Object.defineProperty(file, 'text', { value: read });
    const loadFromManifest = vi.fn();
    const setUrlLoading = vi.fn();
    const setError = vi.fn();
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl: vi.fn(), loadFromManifest, urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading, setUrlProgress: vi.fn(),
    });
    vi.mocked(useDropZoneStoreFacade).mockReturnValue({
      data: { error: null, reconstruction: null, hasScene: false, touchMode: false, hasUrlLoadRequest: false },
      actions: { setError, cancelLoading: useReconstructionStore.getState().cancelLoading },
    });
    const { container } = render(<DropZone><div>Viewer</div></DropZone>);
    const input = container.querySelector<HTMLInputElement>('input[accept=".json"]')!;
    fireEvent.change(input, { target: { files: [file] } });
    // The Cancel action owns the read before any file bytes are available.
    expect(useReconstructionStore.getState().urlLoadActive).toBe(true);
    await waitFor(() => expect(read).toHaveBeenCalledOnce());
    const oldSignal = useReconstructionStore.getState().urlLoadController!.signal;
    useReconstructionStore.getState().cancelLoading();
    const newSignal = useReconstructionStore.getState().tryStartUrlLoad();
    await act(async () => {
      if (outcome === 'resolve') resolve(JSON.stringify({ version: 1, baseUrl: 'https://example.com/',
        files: { cameras: 'cameras.bin', images: 'images.bin', points3D: 'points3D.bin' } }));
      else reject(new Error('Late read failure'));
    });
    expect(oldSignal.aborted).toBe(true);
    expect(loadFromManifest).not.toHaveBeenCalled();
    expect(setError).not.toHaveBeenCalled();
    expect(setUrlLoading).toHaveBeenCalledExactlyOnceWith(true);
    expect(useReconstructionStore.getState().urlLoadController?.signal).toBe(newSignal);
    expect(input.value).toBe('');
  });

  it('does not hand off a URL after cancellation during the initial paint', async () => {
    const loadFromUrl = vi.fn();
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl, loadFromManifest: vi.fn(), urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading: vi.fn(), setUrlProgress: vi.fn(),
    });
    render(<DropZone><div>Viewer</div></DropZone>);
    fireEvent.click(screen.getByRole('button', { name: 'Select desktop Drive archive' }));
    useReconstructionStore.getState().cancelLoading();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    expect(loadFromUrl).not.toHaveBeenCalled();
    expect(useReconstructionStore.getState().urlLoadActive).toBe(false);
  });
});

describe('DropZone drops over an open dialog', () => {
  it('ignores files dropped on the Load URL dialog, without letting the browser open them', async () => {
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl: vi.fn(), loadFromManifest: vi.fn(), urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading: vi.fn(), setUrlProgress: vi.fn(),
    });
    render(<DropZone><div>Viewer</div></DropZone>);
    fireEvent.click(screen.getByRole('button', { name: 'Load URL' }));
    const dialog = await screen.findByRole('dialog', { name: 'Load from URL' });
    const dataTransfer = { types: ['Files'], files: [new File(['x'], 'cameras.bin')], items: [] };

    fireEvent.dragEnter(dialog, { dataTransfer });
    expect(screen.queryByText('Drop dataset folder or ZIP here')).not.toBeInTheDocument();
    // false: the default was prevented, so the browser does not open the dropped file either.
    expect(fireEvent.drop(dialog, { dataTransfer })).toBe(false);

    // A load started under the dialog would hide Cancel loading behind it, and leave it open over the scene.
    expect(handleDropMock).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Load from URL' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.drop(screen.getByTestId('drop-zone'), { dataTransfer });
    expect(handleDropMock).toHaveBeenCalledOnce();
  });
});

describe('DropZone loading overlay', () => {
  it('cancels only the work in progress', () => {
    const cancelLoading = vi.fn();
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl: vi.fn(), loadFromManifest: vi.fn(), urlLoading: true,
      urlProgress: { percent: 40, message: 'Downloading...' },
      urlError: null, clearUrlError: vi.fn(), setUrlLoading: vi.fn(), setUrlProgress: vi.fn(),
    });
    vi.mocked(useDropZoneStoreFacade).mockReturnValue({
      data: { error: null, reconstruction: buildReconstruction(), hasScene: true, touchMode: false, hasUrlLoadRequest: false },
      actions: { setError: vi.fn(), cancelLoading },
    });
    render(<DropZone><div>Viewer</div></DropZone>);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel loading' }));
    expect(cancelLoading).toHaveBeenCalledOnce();
  });
});

describe('DropZone landing reopen and touch media picker', () => {
  it('shows Load dataset button when landing panel is dismissed and reopens it on click', () => {
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl: vi.fn(), loadFromManifest: vi.fn(), urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading: vi.fn(), setUrlProgress: vi.fn(),
    });
    render(<DropZone><div>Viewer</div></DropZone>);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss landing' }));
    expect(screen.queryByRole('button', { name: 'Load URL' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Load dataset' }));
    expect(screen.getByRole('button', { name: 'Load URL' })).toBeInTheDocument();
  });

  it('forwards touch media picker files to handleSelectFiles', async () => {
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl: vi.fn(), loadFromManifest: vi.fn(), urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading: vi.fn(), setUrlProgress: vi.fn(),
    });
    vi.mocked(useDropZoneStoreFacade).mockReturnValue({
      data: { error: null, reconstruction: null, hasScene: false, touchMode: true, hasUrlLoadRequest: false },
      actions: { setError: vi.fn(), cancelLoading: vi.fn() },
    });
    const { container } = render(<DropZone><div>Viewer</div></DropZone>);
    const input = container.querySelector<HTMLInputElement>('input[multiple][accept*="video/mp4"]')!;
    const photo = new File(['img'], 'frame.jpg', { type: 'image/jpeg' });
    const clickSpy = vi.spyOn(input, 'click');

    fireEvent.click(screen.getByRole('button', { name: 'Select photos / videos' }));
    expect(clickSpy).toHaveBeenCalledOnce();

    fireEvent.change(input, { target: { files: [photo] } });
    await waitFor(() => expect(handleSelectFilesMock).toHaveBeenCalledExactlyOnceWith([photo]));
    expect(input.value).toBe('');
  });
});

describe('DropZone manifest drag-and-drop', () => {
  it('loads a single dropped manifest.json via loadFromManifest', async () => {
    const manifest = {
      version: 1,
      baseUrl: 'https://example.com/',
      files: { cameras: 'cameras.bin', images: 'images.bin', points3D: 'points3D.bin' },
    };
    const file = new File([JSON.stringify(manifest)], 'manifest.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: vi.fn(async () => JSON.stringify(manifest)) });
    const loadFromManifest = vi.fn().mockResolvedValue(true);
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl: vi.fn(), loadFromManifest, urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading: vi.fn(), setUrlProgress: vi.fn(),
    });

    render(<DropZone><div>Viewer</div></DropZone>);
    const initialSplatSelectionRevision = useReconstructionStore.getState().splatSelectionRevision;
    fireEvent.drop(screen.getByTestId('drop-zone'), {
      dataTransfer: { types: ['Files'], files: [file], items: [] },
    });

    await waitFor(() => expect(loadFromManifest).toHaveBeenCalledExactlyOnceWith(manifest, { initialSplatSelectionRevision }));
    expect(handleDropMock).not.toHaveBeenCalled();
  });

  it('routes a non-manifest .json file through normal handleDrop', () => {
    const loadFromManifest = vi.fn();
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl: vi.fn(), loadFromManifest, urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading: vi.fn(), setUrlProgress: vi.fn(),
    });

    render(<DropZone><div>Viewer</div></DropZone>);
    const file = new File(['{}'], 'transforms.json', { type: 'application/json' });
    fireEvent.drop(screen.getByTestId('drop-zone'), {
      dataTransfer: { types: ['Files'], files: [file], items: [] },
    });

    expect(loadFromManifest).not.toHaveBeenCalled();
    expect(handleDropMock).toHaveBeenCalledOnce();
  });

  it('routes multiple dropped files through normal handleDrop even when one is manifest.json', () => {
    const loadFromManifest = vi.fn();
    vi.mocked(useUrlLoader).mockReturnValue({
      loadFromUrl: vi.fn(), loadFromManifest, urlLoading: false, urlProgress: null,
      urlError: null, clearUrlError: vi.fn(), setUrlLoading: vi.fn(), setUrlProgress: vi.fn(),
    });

    render(<DropZone><div>Viewer</div></DropZone>);
    const manifestFile = new File(['{}'], 'manifest.json', { type: 'application/json' });
    const imageFile = new File(['x'], 'frame.jpg', { type: 'image/jpeg' });
    fireEvent.drop(screen.getByTestId('drop-zone'), {
      dataTransfer: { types: ['Files'], files: [manifestFile, imageFile], items: [] },
    });

    expect(loadFromManifest).not.toHaveBeenCalled();
    expect(handleDropMock).toHaveBeenCalledOnce();
  });
});
