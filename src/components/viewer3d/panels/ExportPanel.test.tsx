import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDeletionStore, useNotificationStore, useReconstructionStore, useTransformStore } from '../../../store';
import { withTrainedSplat } from '../../../store/trainedSplat';
import { buildLoadedFiles, buildReconstruction } from '../../../test/builders';
import { downloadBlob } from '../../../utils/download';
import { createIdentityEuler } from '../../../utils/sim3dTransforms';
import { clearActiveSplatFile, getLoadedFilesWithActiveSplatSource } from '../../../utils/splatFileSourcePolicy';
import { ExportPanel } from './ExportPanel';
import { runReconstructionExport } from './exportPanelReconstructionExport';

const { reloadFilesMock, processFilesMock, requestConfirmationMock } = vi.hoisted(() => ({
  reloadFilesMock: vi.fn(async () => true),
  processFilesMock: vi.fn(async () => true),
  requestConfirmationMock: vi.fn(async () => true),
}));

vi.mock('../../../hooks/useFileDropzone', () => ({
  useFileDropzone: () => ({ reloadFiles: reloadFilesMock, processFiles: processFilesMock }),
}));

vi.mock('./exportPanelReconstructionExport', () => ({ runReconstructionExport: vi.fn(async () => {}) }));

vi.mock(import('../../../utils/download'), async (importOriginal) => ({
  ...await importOriginal(),
  downloadBlob: vi.fn(),
}));

vi.mock('../../../utils/confirmation', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../utils/confirmation')>(),
  requestConfirmation: requestConfirmationMock,
}));

function renderPanel() {
  return render(<ExportPanel activePanel="export" setActivePanel={vi.fn()}
    onOpenDeletionModal={vi.fn()} onOpenConversionModal={vi.fn()} />);
}

describe('ExportPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useTransformStore.setState(useTransformStore.getInitialState(), true);
    useDeletionStore.setState(useDeletionStore.getInitialState(), true);
    useNotificationStore.setState(useNotificationStore.getInitialState(), true);
    useReconstructionStore.setState({ reconstruction: buildReconstruction() });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('downloads the current file after training, switching splats and choosing COLMAP only', () => {
    const original = new File(['source'], 'garden.spz');
    const trained = new File(['first'], 'garden.ply');
    const latest = new File(['second'], 'garden-2.ply');
    const applied = { ...createIdentityEuler(), scale: 2 };
    const first = withTrainedSplat(buildLoadedFiles({ splatFile: original }), trained, 1, applied);
    useTransformStore.setState({ splatTransform: applied });
    useReconstructionStore.setState({ loadedFiles: first });
    renderPanel();

    const next = withTrainedSplat(first, latest, 2, applied);
    act(() => useReconstructionStore.setState({ loadedFiles: next }));
    const download = screen.getByRole('button', { name: 'Download PLY' });
    expect(download).toHaveAccessibleDescription(/garden-2\.ply/);
    fireEvent.click(download);
    expect(downloadBlob).toHaveBeenCalledExactlyOnceWith(latest, latest.name);
    expect(vi.mocked(downloadBlob).mock.calls[0][0]).toBe(latest);
    expect(useNotificationStore.getState().notifications).toHaveLength(0);

    const selected = getLoadedFilesWithActiveSplatSource(next, original.name);
    act(() => useReconstructionStore.setState({ loadedFiles: selected }));
    expect(screen.queryByRole('button', { name: 'Download PLY' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Download Splat File' }));
    expect(downloadBlob).toHaveBeenLastCalledWith(original, original.name);
    expect(useNotificationStore.getState().notifications).toMatchObject([
      { type: 'warning', message: expect.stringContaining('transforms are not baked') },
    ]);

    act(() => useReconstructionStore.setState({ loadedFiles: clearActiveSplatFile(selected) }));
    expect(screen.queryByRole('button', { name: /Download (PLY|Splat File)/ })).toBeNull();
    expect(runReconstructionExport).not.toHaveBeenCalled();
  });

  it('dispatches direct saves separately from the ordinary download click event', async () => {
    vi.stubGlobal('showSaveFilePicker', vi.fn());
    renderPanel();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zip-images' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save ZIP to file' }));
    await waitFor(() => expect(runReconstructionExport).toHaveBeenCalledWith(
      expect.objectContaining({ exportFormat: 'zip-images', saveToFile: true }), expect.any(Object),
    ));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download COLMAP' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Download COLMAP' }));
    await waitFor(() => expect(runReconstructionExport).toHaveBeenLastCalledWith(
      expect.objectContaining({ exportFormat: 'zip-images', saveToFile: false }), expect.any(Object),
    ));
  });

  it('reloads the dropped files through the Reload path, which keeps remote splat tiles', async () => {
    const droppedFiles = new Map([['sparse/0/cameras.bin', new File(['c'], 'cameras.bin')]]);
    useReconstructionStore.setState({ droppedFiles });
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));

    await waitFor(() => expect(reloadFilesMock).toHaveBeenCalledExactlyOnceWith(droppedFiles));
    expect(processFilesMock).not.toHaveBeenCalled();
  });

  it('leaves the transform to the reloaded scene to discard once confirmed', async () => {
    const droppedFiles = new Map([['sparse/0/cameras.bin', new File(['c'], 'cameras.bin')]]);
    const transform = { ...createIdentityEuler(), scale: 1.5 };
    useReconstructionStore.setState({ droppedFiles });
    useTransformStore.setState({ transform });
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));

    await waitFor(() => expect(reloadFilesMock).toHaveBeenCalledExactlyOnceWith(droppedFiles));
    expect(requestConfirmationMock).toHaveBeenCalledOnce();
    // This stand-in never commits a scene, so a cancelled or failed Reload would keep the transform.
    expect(useTransformStore.getState().transform).toEqual(transform);
  });

  it('asks before a Reload that would discard a pending transform, and stays put when declined', async () => {
    const droppedFiles = new Map([['sparse/0/cameras.bin', new File(['c'], 'cameras.bin')]]);
    const transform = { ...createIdentityEuler(), scale: 1.5 };
    useReconstructionStore.setState({ droppedFiles });
    useTransformStore.setState({ transform });
    requestConfirmationMock.mockResolvedValueOnce(false);
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));

    await waitFor(() => expect(requestConfirmationMock).toHaveBeenCalledOnce());
    expect(reloadFilesMock).not.toHaveBeenCalled();
    expect(useTransformStore.getState().transform).toEqual(transform);
  });
});
