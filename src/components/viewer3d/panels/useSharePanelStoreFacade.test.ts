import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useCameraStore,
  useNotificationStore,
  useReconstructionStore,
  useDeletionStore,
  usePublicationStatusStore,
  useDrivePublicationStatus,
} from '../../../store';
import type { CameraViewState } from '../../../store/types';
import type { LoadedFiles, SplatFileSource } from '../../../types/colmap';
import { buildReconstruction } from '../../../test/builders';
import type { ColmapManifest } from '../../../types/manifest';
import { useSharePanelStoreFacade } from './useSharePanelStoreFacade';
import { hubShareLinks } from '../../../features/colmapviewHub/hubShareLinks';
import { capturePublicationInput, getHubSourceKey, getPublicationSourceKey } from '../../../features/datasetPublishing/publicationSnapshot';
import { carryOverSplatState } from '../../../utils/splatFileSourcePolicy';

const manifest: ColmapManifest = {
  version: 1,
  baseUrl: 'https://example.com/dataset/',
  files: {
    cameras: 'sparse/cameras.bin',
    images: 'sparse/images.bin',
    points3D: 'sparse/points3D.bin',
  },
};

const viewState: CameraViewState = {
  position: [1, 2, 3],
  quaternion: [1, 0, 0, 0],
  target: [0, 0, 0],
  distance: 4,
};

describe('useSharePanelStoreFacade', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useCameraStore.setState(useCameraStore.getInitialState(), true);
    useNotificationStore.setState(useNotificationStore.getInitialState(), true);
    usePublicationStatusStore.setState({ phase: 'idle' });
    useDrivePublicationStatus.setState({ active: false });
  });

  it('collects share data dependencies from owning stores', () => {
    const reconstruction = buildReconstruction();
    useReconstructionStore.setState({
      reconstruction,
      sourceUrl: 'https://example.com/manifest.json',
      sourceManifest: manifest,
    });
    useCameraStore.setState({ currentViewState: viewState });

    const { result } = renderHook(() => useSharePanelStoreFacade());

    expect(result.current.data).toMatchObject({
      reconstruction,
      sourceUrl: 'https://example.com/manifest.json',
      sourceManifest: manifest,
      currentViewState: viewState,
    });
  });

  it('routes notifications through the notification store', () => {
    const { result } = renderHook(() => useSharePanelStoreFacade());

    act(() => {
      result.current.addNotification('info', 'Share copied', 4000);
    });

    expect(useNotificationStore.getState().notifications).toHaveLength(1);
    expect(useNotificationStore.getState().notifications[0]).toMatchObject({
      type: 'info',
      message: 'Share copied',
      duration: 4000,
    });
  });

  it('keeps Share active while either publisher has a pending publication', () => {
    const { result } = renderHook(() => useSharePanelStoreFacade());
    expect(result.current.data.publicationActive).toBe(false);
    act(() => usePublicationStatusStore.setState({ phase: 'uploading' }));
    expect(result.current.data.publicationActive).toBe(true);
    act(() => {
      usePublicationStatusStore.setState({ phase: 'idle' });
      useDrivePublicationStatus.setState({ active: true });
    });
    expect(result.current.data.publicationActive).toBe(true);
    act(() => useDrivePublicationStatus.setState({ active: false }));
    expect(result.current.data.publicationActive).toBe(false);
  });
});

const splatFiles = (splatFile: File, splatFileSources: SplatFileSource[]): LoadedFiles => ({ imageFiles: new Map(), hasMasks: false, splatFile, splatFileSources });

describe('Hub link for the Share panel', () => {
  // The stores and the Hub link registry are module singletons; leave them as the next test expects.
  afterEach(() => {
    vi.unstubAllGlobals();
    hubShareLinks.set('huggingFace', null);
    hubShareLinks.set('googleDrive', null);
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useDeletionStore.setState(useDeletionStore.getInitialState(), true);
  });

  it('offers the Hub link made from this dataset state, and none after an edit or with pending deletions', () => {
    useReconstructionStore.setState({ reconstruction: buildReconstruction(), sourceType: 'url', sourceUrl: 'https://example.test/a/', reconstructionEditRevision: 0 });
    hubShareLinks.set('huggingFace', { url: 'https://hub.invalid/hub/HappyTree', source: { key: getHubSourceKey(), revision: 0 }, readyAt: 1 });
    const { result } = renderHook(() => useSharePanelStoreFacade());
    expect(result.current.data.hubLink).toBe('https://hub.invalid/hub/HappyTree');
    act(() => { useDeletionStore.setState({ pendingDeletions: new Set([1]) }); });
    expect(result.current.data.hubLink).toBeNull();
    act(() => { useDeletionStore.setState({ pendingDeletions: new Set() }); useReconstructionStore.setState({ reconstructionEditRevision: 1 }); });
    expect(result.current.data.hubLink).toBeNull();
  });

  it('stops offering the Hub link once another splat is chosen or a replacement is dropped under the same name', () => {
    const splatA = new File(['a'], 'scene.ply');
    useReconstructionStore.setState({ reconstruction: buildReconstruction(), sourceType: 'url', sourceUrl: 'https://example.test/a/', reconstructionEditRevision: 0,
      loadedFiles: splatFiles(splatA, [{ id: 'a', path: 'a.ply', file: splatA }]) });
    const publicationKey = getPublicationSourceKey();
    hubShareLinks.set('googleDrive', { url: 'https://hub.invalid/hub/HappyTree', source: { key: getHubSourceKey(), revision: 0 }, readyAt: 1 });
    const { result } = renderHook(() => useSharePanelStoreFacade());
    expect(result.current.data.hubLink).toBe('https://hub.invalid/hub/HappyTree');
    const splatB = new File(['b'], 'other.ply');
    act(() => { useReconstructionStore.setState({ loadedFiles: splatFiles(splatB, [{ id: 'a', path: 'a.ply', file: splatA }, { id: 'b', path: 'other.ply', file: splatB }]) }); });
    expect(result.current.data.hubLink).toBeNull();
    const replacement = new File(['c'], 'scene.ply');
    act(() => { useReconstructionStore.setState({ loadedFiles: splatFiles(replacement, [{ id: 'a', path: 'a.ply', file: replacement }]) }); });
    expect(result.current.data.hubLink).toBeNull();
    act(() => { useReconstructionStore.setState({ loadedFiles: splatFiles(splatA, [{ id: 'a', path: 'a.ply', file: splatA }]) }); });
    expect(result.current.data.hubLink).toBe('https://hub.invalid/hub/HappyTree');
    // The upload job itself is unaffected: the publication source key ignores the splat.
    expect(getPublicationSourceKey()).toBe(publicationKey);
  });

  it('keeps a remote Hub link through download and reload, but not unload', async () => {
    vi.stubGlobal('fetch', async () => new Response('bytes'));
    const remote = { id: 'r', path: 'tiles/remote.ply', url: 'https://example.test/a/tiles/remote.ply' };
    const files = { imageFiles: new Map(), hasMasks: false, splatFileSources: [
      { id: 'other', path: 'other/remote.ply', url: 'https://example.test/a/other/remote.ply' }, remote,
    ] };
    useReconstructionStore.setState({ reconstruction: buildReconstruction(), sourceType: 'url', sourceUrl: 'https://example.test/a/', loadedFiles: files });
    const previousKey = getHubSourceKey();
    const store = useReconstructionStore.getState();
    const download = store.selectSplatSource(remote.id);
    const key = getHubSourceKey();
    expect(key).not.toBe(previousKey);
    expect(capturePublicationInput().activeSplatId).toBe(remote.id);
    hubShareLinks.set('googleDrive', { url: 'https://hub.invalid/hub/HappyTree', source: { key, revision: 0 }, readyAt: 1 });
    const { result } = renderHook(() => useSharePanelStoreFacade());

    await act(async () => { await download; });
    const loaded = useReconstructionStore.getState().loadedFiles;
    expect(loaded?.splatFile?.size).toBe(5);
    expect(getHubSourceKey()).toBe(key);
    expect(result.current.data.hubLink).toBe('https://hub.invalid/hub/HappyTree');

    act(() => store.setLoadedFiles({ ...files, ...carryOverSplatState(loaded, {}) }));
    expect(result.current.data.hubLink).toBe('https://hub.invalid/hub/HappyTree');
    await act(() => store.selectSplatSource(''));
    expect(result.current.data.hubLink).toBeNull();
  });

  it.each([200, 404])('withdraws the pending Hub match in the rejection notification (HTTP %i)', async status => {
    vi.stubGlobal('fetch', async () => new Response('', { status }));
    const remote = { id: 'r', path: 'remote.ply', url: 'https://example.test/a/remote.ply' };
    useReconstructionStore.setState({ reconstruction: buildReconstruction(), loadedFiles: {
      imageFiles: new Map(), hasMasks: false, camerasFile: new File(['c'], 'cameras.bin'), splatFileSources: [remote],
    } });
    const initialKey = getHubSourceKey();
    let rejectedKey: string | undefined;
    const unsubscribe = useReconstructionStore.subscribe((state, previous) => {
      const file = state.loadedFiles?.splatFile;
      // A renderer can drop an empty successful response before the download hands back control.
      if (file?.size === 0) state.dropFailedSplat(file);
      if (status === 200 ? previous.loadedFiles?.splatFile : state.urlError) rejectedKey = getHubSourceKey(state);
    });
    try {
      const download = useReconstructionStore.getState().selectSplatSource(remote.id);
      expect(getHubSourceKey()).not.toBe(initialKey);
      await download;
      expect(rejectedKey).toBe(initialKey);
    } finally {
      unsubscribe();
    }
  });

  it('treats websfm sparseLayer, sfmSessionLayer, and trained splats as local edits and suppresses Hub link', () => {
    const reconstruction = buildReconstruction();
    useReconstructionStore.setState({
      reconstruction,
      sourceType: 'url',
      sourceUrl: 'https://example.test/a/',
      reconstructionEditRevision: 0,
    });
    hubShareLinks.set('huggingFace', {
      url: 'https://hub.invalid/hub/HappyTree',
      source: { key: getHubSourceKey(), revision: 0 },
      readyAt: 1,
    });
    const { result } = renderHook(() => useSharePanelStoreFacade());
    expect(result.current.data.hasEdits).toBe(false);
    expect(result.current.data.hubLink).toBe('https://hub.invalid/hub/HappyTree');

    act(() => {
      useReconstructionStore.setState({
        sparseLayer: { reconstruction, source: null, origin: 'websfm' },
      });
    });
    expect(result.current.data.hasEdits).toBe(true);
    expect(result.current.data.hubLink).toBeNull();

    act(() => {
      useReconstructionStore.setState({
        sparseLayer: null,
        sfmSessionLayer: {
          opfsDirectoryName: null,
          detectSettingsFingerprint: 'fp',
          settings: {} as never,
          uuidToPath: new Map(),
          pathToUuid: new Map(),
          baseSnapshot: null,
          secondaryModels: [],
          extendable: false,
        },
      });
    });
    expect(result.current.data.hasEdits).toBe(true);
    expect(result.current.data.hubLink).toBeNull();

    act(() => {
      useReconstructionStore.setState({
        sfmSessionLayer: null,
        loadedFiles: { imageFiles: new Map(), hasMasks: false },
      });
      const trainedFile = new File(['ply'], 'trained.ply');
      expect(useReconstructionStore.getState().installTrainedSplat(reconstruction, trainedFile, 10)).toBe(true);
    });
    expect(result.current.data.hasEdits).toBe(true);
    expect(result.current.data.hubLink).toBeNull();
  });

  it('keeps publishing the current file during a same-named tile download and after cancellation', async () => {
    vi.stubGlobal('fetch', async () => new Response('bytes'));
    const remote = { id: 'r', path: 'tiles/remote.ply', url: 'https://example.test/a/tiles/remote.ply' };
    const local = new File(['local'], 'remote.ply');
    useReconstructionStore.setState({ reconstruction: buildReconstruction(),
      loadedFiles: splatFiles(local, [{ id: 'local', path: 'remote.ply', file: local }, remote]) });
    const localKey = getHubSourceKey();
    const store = useReconstructionStore.getState();
    const download = store.selectSplatSource(remote.id);
    expect(getHubSourceKey()).toBe(localKey);
    expect(capturePublicationInput().activeSplatId).toBe('local');
    store.cancelLoading();
    await download;
    expect(getHubSourceKey()).toBe(localKey);
  });
});
