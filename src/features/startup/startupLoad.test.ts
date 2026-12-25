import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runStartupLoadPlan } from './startupLoad';
import { startupLinkRetry } from './startupRetry';
import { getAppStartupLoadPlan } from './startupPolicy';
import { hasUrlToLoad, useCameraStore, useReconstructionStore } from '../../store';
import { decodeCameraState } from '../../hooks/useUrlState';
import { decodeShareData, encodeShareData } from '../../utils/shareDataCodec';
import { beginReconstructionLoad } from '../../wasm/reconstructionLoadLifecycle';
import { clearUrlLoadAttempt } from '../../utils/urlLoadAttemptGuard';
import { createDefaultManifest } from '../../dataset/loading/urlLoaderPolicy';
import { loadBrowsedDirectory, loadDropPayload } from '../../dataset/loading/fileDropzoneLocalSources';
import { buildFile, buildFileSystemDirectoryHandle } from '../../test/builders';
import { appLogger } from '../../utils/logger';
import type { UrlLoadError } from '../../types/manifest';

const datasetUrl = 'https://huggingface.co/datasets/owner/private';
const accessDenied: UrlLoadError = { type: 'unknown', message: 'Hugging Face dataset not found, or it is private.' };
const sharedLink = (manifestUrl: string | null, manifest = null as ReturnType<typeof createDefaultManifest> | null) =>
  getAppStartupLoadPlan({ shareData: { manifestUrl, manifest, viewState: null, config: { camera: { selectedImageId: 7 } } },
    legacyManifestUrl: null });
/** Like runLoad: a new attempt clears the previous error; a failure records its own. */
const loader = (...outcomes: boolean[]) => vi.fn(async () => {
  useReconstructionStore.getState().setUrlError(null);
  const loaded = outcomes.shift() ?? true;
  if (!loaded) useReconstructionStore.getState().setUrlError({ ...accessDenied });
  return loaded;
});

/** The landing page's local loaders, with their default load lifecycle; only the UI and file system are stubbed. */
function localSourceDeps() {
  return {
    isLoading: () => false,
    setUrlLoading: vi.fn(),
    setUrlProgress: vi.fn(),
    setError: vi.fn(),
    setSourceInfo: vi.fn(),
    clearCaches: vi.fn(),
    processFiles: vi.fn(async () => false),
    waitForPaint: async () => {},
    log: vi.fn(),
    errorLog: vi.fn(),
  };
}

function reset() {
  clearUrlLoadAttempt();
  useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
  useCameraStore.setState(useCameraStore.getInitialState(), true);
}
beforeEach(() => {
  reset();
  vi.spyOn(appLogger, 'info').mockImplementation(() => undefined);
});
afterEach(() => {
  reset();
  vi.restoreAllMocks();
});

describe('startup link loading', () => {
  it('keeps a failed shared link retryable in this tab, with its settings and selection', async () => {
    const loadFromUrl = loader(false, true);
    await runStartupLoadPlan(sharedLink(datasetUrl), { loadFromUrl, loadFromManifest: vi.fn() });
    const retry = startupLinkRetry.getSnapshot();
    expect(retry).not.toBeNull();
    useCameraStore.setState({ selectedImageId: null });
    await retry!();
    expect(loadFromUrl.mock.calls).toEqual([[datasetUrl], [datasetUrl]]);
    expect(useCameraStore.getState().selectedImageId).toBe(7);
    expect(startupLinkRetry.getSnapshot()).toBeNull();
  });

  it('retries a shared inline manifest the same way', async () => {
    const manifest = createDefaultManifest(datasetUrl + '/resolve/main/');
    const loadFromManifest = loader(false, true);
    await runStartupLoadPlan(sharedLink(null, manifest), { loadFromUrl: vi.fn(), loadFromManifest });
    await startupLinkRetry.getSnapshot()!();
    expect(loadFromManifest.mock.calls).toEqual([[manifest], [manifest]]);
  });

  it('offers it again when the retry fails too', async () => {
    const loadFromUrl = loader(false, false);
    await runStartupLoadPlan(sharedLink(datasetUrl), { loadFromUrl, loadFromManifest: vi.fn() });
    await startupLinkRetry.getSnapshot()!();
    expect(startupLinkRetry.getSnapshot()).not.toBeNull();
  });

  it('offers nothing when the link was cancelled or refused, which leaves no error', async () => {
    await runStartupLoadPlan(sharedLink(datasetUrl), { loadFromUrl: vi.fn(async () => false), loadFromManifest: vi.fn() });
    expect(startupLinkRetry.getSnapshot()).toBeNull();
  });

  it('withdraws the retry once any other load starts or the viewer is cleared', async () => {
    await runStartupLoadPlan(sharedLink(datasetUrl), { loadFromUrl: loader(false), loadFromManifest: vi.fn() });
    expect(startupLinkRetry.getSnapshot()).not.toBeNull();
    useReconstructionStore.getState().setUrlError(null);
    expect(startupLinkRetry.getSnapshot()).toBeNull();
    await runStartupLoadPlan(sharedLink(datasetUrl), { loadFromUrl: loader(false), loadFromManifest: vi.fn() });
    useReconstructionStore.getState().clear();
    expect(startupLinkRetry.getSnapshot()).toBeNull();
  });

  // Local loads never touch urlError, so only the load lifecycle sees them start.
  it.each([
    ['a dropped folder that fails', (deps: ReturnType<typeof localSourceDeps>) => loadDropPayload(
      { entries: [], fallbackFiles: [buildFile('cameras.bin')], singleFile: null },
      { ...deps, collectDroppedFiles: async () => { throw new Error('Unreadable folder'); },
        isArchiveFile: () => false, processZipFile: vi.fn(), scanEntry: vi.fn() })],
    ['a browsed folder that fails to scan', (deps: ReturnType<typeof localSourceDeps>) => loadBrowsedDirectory(
      { ...deps, pickDirectory: async () => buildFileSystemDirectoryHandle(),
        scanDirectoryHandle: async () => { throw new Error('Unreadable folder'); } })],
  ])('withdraws the retry once a local load starts: %s', async (_name, startLocalLoad) => {
    await runStartupLoadPlan(sharedLink(datasetUrl), { loadFromUrl: loader(false), loadFromManifest: vi.fn() });
    expect(startupLinkRetry.getSnapshot()).not.toBeNull();
    const deps = localSourceDeps();
    await expect(startLocalLoad(deps)).resolves.toBe(false);
    expect(deps.setError).toHaveBeenCalledWith('Unreadable folder');
    // The shared link's failure is still the one the landing page shows.
    expect(useReconstructionStore.getState().urlError).toEqual(accessDenied);
    expect(startupLinkRetry.getSnapshot()).toBeNull();
  });

  describe('a failed link in the address bar', () => {
    const view = { position: [90, 190, 307] as [number, number, number], quaternion: [0, 0, 0, 1] as [number, number, number, number],
      target: [90, 190, 290] as [number, number, number], distance: 17 };
    async function failLinkInAddressBar(loadFromUrl: (url: string) => Promise<boolean> = loader(false)) {
      window.history.replaceState(null, '', '/?keep=1#' + encodeShareData(datasetUrl, view) + '&other=1');
      const plan = getAppStartupLoadPlan({ shareData: await decodeShareData(window.location.hash), legacyManifestUrl: null });
      await runStartupLoadPlan(plan, { loadFromUrl, loadFromManifest: vi.fn() });
      expect(startupLinkRetry.getSnapshot()).not.toBeNull();
    }
    afterEach(() => window.history.replaceState(null, '', '/'));

    it('stays there for its retry, which reads the view from it', async () => {
      // The App's loader reads the link's view and settings from the address bar.
      const hashes: string[] = [];
      const outcomes = loader(false, true);
      await failLinkInAddressBar(async () => { hashes.push(window.location.hash); return outcomes(); });
      await startupLinkRetry.getSnapshot()!();
      expect(hashes).toHaveLength(2);
      expect(await decodeCameraState(hashes[1])).toEqual(view);
      expect(hasUrlToLoad()).toBe(true);
    });

    it.each([
      ['a local load starts', () => beginReconstructionLoad().finish()],
      ['a URL load starts', () => useReconstructionStore.getState().setUrlError(null)],
      ['the viewer is cleared', () => useReconstructionStore.getState().clear()],
    ])('leaves it, with its view, once %s', async (_name, withdraw) => {
      await failLinkInAddressBar();
      withdraw();
      expect(startupLinkRetry.getSnapshot()).toBeNull();
      // A reload no longer runs the dead link, and the next scene's view restore finds no view.
      expect(hasUrlToLoad()).toBe(false);
      expect(await decodeCameraState(window.location.hash)).toBeNull();
      expect(window.location.search).toBe('?keep=1');
      expect(window.location.hash).toBe('#other=1');
    });
  });

  it('keeps the retry when the folder picker is cancelled, since nothing loads', async () => {
    await runStartupLoadPlan(sharedLink(datasetUrl), { loadFromUrl: loader(false), loadFromManifest: vi.fn() });
    const deps = localSourceDeps();
    await expect(loadBrowsedDirectory({ ...deps, scanDirectoryHandle: vi.fn(),
      pickDirectory: async () => { throw new DOMException('The user aborted a request.', 'AbortError'); } })).resolves.toBe(false);
    expect(startupLinkRetry.getSnapshot()).not.toBeNull();
    expect(useReconstructionStore.getState().urlError).toEqual(accessDenied);
    expect(deps.setError).not.toHaveBeenCalled();
  });
});
