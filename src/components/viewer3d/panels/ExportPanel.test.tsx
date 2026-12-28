import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDeletionStore, useNotificationStore, useReconstructionStore, useTransformStore } from '../../../store';
import { withTrainedSplat } from '../../../store/core/trainedSplat';
import type { MediaLayer } from '../../../store/core/sceneLayers';
import { buildLoadedFiles, buildReconstruction } from '../../../test/builders';
import { assertVfsPath } from '../../../vfs/paths';
import type { SceneVfs } from '../../../vfs/types';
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

  it('guards Close scene with confirmCloseScene copy and resets session when confirmed', async () => {
    const transform = { ...createIdentityEuler(), scale: 2 };
    useTransformStore.setState({ transform });
    requestConfirmationMock.mockResolvedValueOnce(false);
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Close scene' }));
    await waitFor(() => expect(requestConfirmationMock).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Close scene?',
      confirmLabel: 'Close scene',
    })));
    expect(useReconstructionStore.getState().reconstruction).not.toBeNull();

    requestConfirmationMock.mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close scene' }));
    await waitFor(() => expect(useReconstructionStore.getState().reconstruction).toBeNull());
    expect(useTransformStore.getState().transform).toEqual(createIdentityEuler());
  });

  it('enables Export panel for unposed mediaLayer scenes while keeping COLMAP download disabled', () => {
    const mediaPath = assertVfsPath('photos/001.jpg');
    const mediaLayer: MediaLayer = {
      entries: new Map([[mediaPath, {
        path: mediaPath,
        registeredName: 'photos/001.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'unposed',
      }]]),
      order: [mediaPath],
      hasMasks: false,
      pendingVideos: [],
    };
    useReconstructionStore.setState({ reconstruction: null, mediaLayer });
    renderPanel();

    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Download COLMAP' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete Images from Model' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Download Images' })).toBeEnabled();
  });

  it('enables Export and Close scene for pending-video-only scenes', () => {
    const videoPath = assertVfsPath('clips/scene.mp4');
    const mediaLayer: MediaLayer = {
      entries: new Map(),
      order: [],
      hasMasks: false,
      pendingVideos: [{ path: videoPath, name: 'scene.mp4' }],
    };
    useReconstructionStore.setState({ reconstruction: null, mediaLayer });
    renderPanel();

    expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Download COLMAP' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete Images from Model' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Close scene' })).toBeEnabled();
  });

  it('retains sfmSessionLayer activeOutputPrefix and synthesizes mask bindings from mediaLayer', async () => {
    const retainForDownload = vi.fn();
    const sceneVfs = {
      overlay: {
        retainForDownload,
        list: vi.fn(async () => []),
      },
    } as unknown as SceneVfs;
    const outputPrefix = assertVfsPath('sfm/runs/run-1/sparse/0');
    const photoPath = assertVfsPath('images/001.jpg');
    const maskPath = assertVfsPath('masks/001.png');
    const mediaLayer: MediaLayer = {
      entries: new Map([[photoPath, {
        path: photoPath,
        registeredName: '001.jpg',
        orientation: 1,
        width: 800,
        height: 600,
        sourceKind: 'photo',
        registrationStatus: 'registered',
        mask: { path: maskPath, kind: 'file', role: 'validity', invert: false },
      }]]),
      order: [photoPath],
      hasMasks: true,
      pendingVideos: [],
    };
    useReconstructionStore.setState({
      sceneVfs,
      mediaLayer,
      reconstructionOrigin: 'websfm',
      sfmSessionLayer: {
        opfsDirectoryName: null,
        detectSettingsFingerprint: 'fp',
        settings: {} as never,
        uuidToPath: new Map(),
        pathToUuid: new Map(),
        baseSnapshot: null,
        secondaryModels: [],
        activeOutputPrefix: outputPrefix,
        extendable: false,
      },
    });
    renderPanel();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zip-masks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Download COLMAP' }));

    await waitFor(() => expect(runReconstructionExport).toHaveBeenCalledOnce());
    expect(retainForDownload).toHaveBeenCalledWith(outputPrefix);
    const exportArgs = vi.mocked(runReconstructionExport).mock.calls[0][0];
    expect(exportArgs.media?.getBinding?.('001.jpg')).toEqual({
      sourceImagePath: photoPath,
      width: 800,
      height: 600,
      frameIndex: 0,
      mask: { kind: 'file', path: maskPath, role: 'validity', invert: false },
    });
  });

  it('keeps an active reconstruction export alive across mediaLayer updates, but aborts when the dataset changes', async () => {
    const photoPath = assertVfsPath('images/001.jpg');
    const mediaLayer: MediaLayer = {
      entries: new Map([[photoPath, {
        path: photoPath,
        registeredName: '001.jpg',
        orientation: 1,
        sourceKind: 'photo',
        registrationStatus: 'registered',
      }]]),
      order: [photoPath],
      hasMasks: false,
      pendingVideos: [],
    };
    useReconstructionStore.setState({
      loadedFiles: buildLoadedFiles(),
      mediaLayer,
    });
    let activeSignal: AbortSignal | undefined;
    let finishExport!: () => void;
    vi.mocked(runReconstructionExport).mockImplementationOnce(async (options) => {
      activeSignal = options.signal;
      await new Promise<void>((resolve) => {
        finishExport = resolve;
      });
    });

    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Download COLMAP' }));

    await waitFor(() => expect(activeSignal).toBeDefined());
    expect(activeSignal?.aborted).toBe(false);

    // Updating mediaLayer (as applyDeletionsToData does) must not cancel the in-flight export.
    act(() => {
      useReconstructionStore.getState().markDeletedMediaPaths(['001.jpg']);
    });
    expect(activeSignal?.aborted).toBe(false);

    // Replacing loadedFiles (a new dataset) must abort the in-flight export.
    act(() => {
      useReconstructionStore.setState({ loadedFiles: buildLoadedFiles() });
    });
    expect(activeSignal?.aborted).toBe(true);

    await act(async () => {
      finishExport();
    });
  });
});
