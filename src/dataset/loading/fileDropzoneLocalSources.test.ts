import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArchiveEntry } from '../../archive/types';
import { useReconstructionStore } from '../../store';
import { beginReconstructionLoad } from '../../wasm/reconstructionLoadLifecycle';
import { createArchiveMount, type WritableVfsOverlay } from '../../vfs';
import { createOpfsOverlayMount } from '../../vfs/opfsOverlayMount';
import type { FileDropzoneWorkflowOptions } from './fileDropzoneWorkflow';
import type { ZipLoadResult, ZipProgress } from '../../utils/zipLoader';
import {
  buildArchiveEntry,
  buildArchiveReader,
  buildFile,
  buildFileSystemDirectoryHandle,
  buildFileSystemFileHandle,
} from '../../test/builders';
import {
  loadBrowsedDirectory,
  loadDropPayload,
  loadLocalZipFile,
  routeVideoFilesToExtract,
  type SmartMediaRoutingDeps,
} from './fileDropzoneLocalSources';
import { classifyPlyFile } from '../../parsers';

vi.mock('../../parsers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../parsers')>();
  return {
    ...actual,
    classifyPlyFile: vi.fn(actual.classifyPlyFile),
  };
});

vi.mock('../../vfs/opfsOverlayMount', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../vfs/opfsOverlayMount')>();
  return {
    ...actual,
    createOpfsOverlayMount: vi.fn(actual.createOpfsOverlayMount),
  };
});

vi.mock('../../vfs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../vfs')>();
  return {
    ...actual,
    createArchiveMount: vi.fn(actual.createArchiveMount),
  };
});

function makeBaseDeps() {
  return {
    isLoading: vi.fn(() => false),
    cancelUrlLoad: vi.fn(),
    setUrlLoading: vi.fn(),
    setUrlProgress: vi.fn(),
    setError: vi.fn(),
    setSourceInfo: vi.fn(),
    clearCaches: vi.fn(),
    processFiles: vi.fn(async (_files: Map<string, File>, _progress?: { start: number; end: number },
      _options?: FileDropzoneWorkflowOptions): Promise<void | boolean> => {}),
    waitForPaint: vi.fn(async () => {}),
    log: vi.fn(),
    errorLog: vi.fn(),
  };
}

describe('file dropzone local source loading', () => {
  afterEach(() => useReconstructionStore.getState().clear());
  it('ignores duplicate local ZIP loads while another load is active', async () => {
    const deps = {
      ...makeBaseDeps(),
      isLoading: vi.fn(() => true),
      loadZipFromFile: vi.fn(),
      setActiveZipArchive: vi.fn(),
    };

    await expect(loadLocalZipFile(buildFile('scene.zip'), deps)).resolves.toBe(false);

    expect(deps.log).toHaveBeenCalledWith('[ZIP Loader] Already loading, ignoring duplicate request');
    expect(deps.setUrlLoading).not.toHaveBeenCalled();
    expect(deps.loadZipFromFile).not.toHaveBeenCalled();
    expect(deps.cancelUrlLoad).not.toHaveBeenCalled();
  });

  it('loads a local ZIP, activates lazy image extraction, and processes extracted COLMAP files', async () => {
    const zipFile = buildFile('scene.zip');
    const colmapFiles = new Map([['cameras.bin', buildFile('cameras.bin')]]);
    const imageIndex = new Map([['images/a.jpg', buildArchiveEntry({ name: 'a.jpg' })]]);
    const archive = buildArchiveReader();
    const deps = {
      ...makeBaseDeps(),
      loadZipFromFile: vi.fn(async (_file: File, onProgress: (progress: ZipProgress) => void) => {
        onProgress({ percent: 40, message: 'Reading archive contents...' });
        return { colmapFiles, imageIndex, archive, fileSize: 4096, imageCount: 1 };
      }),
      setActiveZipArchive: vi.fn(),
    };

    deps.processFiles.mockImplementation(async (_files, _progress, options) => { options?.onSceneReplaced?.(); return true; });

    await expect(loadLocalZipFile(zipFile, deps)).resolves.toBe(true);

    expect(deps.setUrlLoading).toHaveBeenCalledWith(true);
    expect(deps.setUrlProgress).toHaveBeenNthCalledWith(1, { percent: 0, message: 'Opening ZIP archive...' });
    expect(deps.setUrlProgress).toHaveBeenNthCalledWith(2, { percent: 4, message: 'Extracting ZIP archive...' });
    expect(deps.clearCaches).toHaveBeenCalledTimes(1);
    expect(deps.setActiveZipArchive).toHaveBeenCalledWith(archive, imageIndex, 4096, 1);
    expect(deps.setSourceInfo).toHaveBeenCalledWith('zip', null, null, null, null, null, expect.anything());
    expect(deps.processFiles).toHaveBeenCalledWith(colmapFiles, undefined, expect.objectContaining({
      load: expect.objectContaining({ signal: expect.any(AbortSignal) }), onSceneReplaced: expect.any(Function),
    }));
    expect(deps.cancelUrlLoad.mock.invocationCallOrder[0]).toBeLessThan(deps.loadZipFromFile.mock.invocationCallOrder[0]);
  });

  it('cleans up partial ZIP state and exposes ZIP errors', async () => {
    const deps = {
      ...makeBaseDeps(),
      loadZipFromFile: vi.fn(async () => {
        throw new Error('bad archive');
      }),
      setActiveZipArchive: vi.fn(),
    };

    await expect(loadLocalZipFile(buildFile('bad.zip'), deps)).resolves.toBe(false);

    expect(deps.errorLog).toHaveBeenCalledWith('[ZIP Loader] Error processing ZIP file:', expect.any(Error));
    expect(deps.clearCaches).not.toHaveBeenCalled();
    expect(deps.setError).toHaveBeenCalledWith('bad archive');
    expect(deps.setUrlLoading).toHaveBeenLastCalledWith(false);
  });

  it('delegates single archive drops to the ZIP loader', async () => {
    const archiveFile = buildFile('scene.zip');
    const deps = {
      ...makeBaseDeps(),
      collectDroppedFiles: vi.fn(),
      isArchiveFile: vi.fn(() => true),
      processZipFile: vi.fn(async () => {}),
      scanEntry: vi.fn(),
    };

    await expect(loadDropPayload({
      singleFile: archiveFile,
      entries: [],
      fallbackFiles: [archiveFile],
    }, deps)).resolves.toBe(true);

    expect(deps.log).toHaveBeenCalledWith('[Drop] Detected archive file: scene.zip');
    expect(deps.processZipFile).toHaveBeenCalledWith(archiveFile);
    expect(deps.collectDroppedFiles).not.toHaveBeenCalled();
  });

  it('loads non-archive dropped files as a local source', async () => {
    const files = new Map([['images/a.jpg', buildFile('a.jpg')]]);
    const deps = {
      ...makeBaseDeps(),
      collectDroppedFiles: vi.fn(async () => files),
      isArchiveFile: vi.fn(() => false),
      processZipFile: vi.fn(),
      scanEntry: vi.fn(),
    };

    await expect(loadDropPayload({
      singleFile: null,
      entries: [],
      fallbackFiles: [],
    }, deps)).resolves.toBe(true);

    expect(deps.setUrlLoading).toHaveBeenCalledWith(true);
    expect(deps.setUrlProgress).toHaveBeenCalledWith({ percent: 0, message: 'Scanning files...' });
    expect(deps.clearCaches).not.toHaveBeenCalled();
    expect(deps.setSourceInfo).not.toHaveBeenCalled();
    expect(deps.processFiles).toHaveBeenCalledWith(files, undefined, expect.objectContaining({
      onSceneReplaced: expect.any(Function),
    }));
    expect(deps.cancelUrlLoad.mock.invocationCallOrder[0]).toBeLessThan(deps.collectDroppedFiles.mock.invocationCallOrder[0]);
  });

  it('commits dropped files as a local source only when the workflow replaces the scene', async () => {
    const files = new Map([['images/a.jpg', buildFile('a.jpg')]]);
    const deps = {
      ...makeBaseDeps(),
      collectDroppedFiles: vi.fn(async () => files),
      isArchiveFile: vi.fn(() => false),
      processZipFile: vi.fn(),
      scanEntry: vi.fn(),
    };
    deps.processFiles.mockImplementation(async (_files, _progress, options) => {
      options?.onSceneReplaced?.();
    });

    await expect(loadDropPayload({
      singleFile: null,
      entries: [],
      fallbackFiles: [],
    }, deps)).resolves.toBe(true);

    expect(deps.clearCaches).toHaveBeenCalledTimes(1);
    expect(deps.setSourceInfo).toHaveBeenCalledWith('local', null, null, null, null, null, expect.toBeOneOf([expect.any(String), null]));
  });

  it('reports non-archive dropped-file load failures', async () => {
    const deps = {
      ...makeBaseDeps(),
      collectDroppedFiles: vi.fn(async () => {
        throw new Error('scan failed');
      }),
      isArchiveFile: vi.fn(() => false),
      processZipFile: vi.fn(),
      scanEntry: vi.fn(),
    };

    await expect(loadDropPayload({
      singleFile: null,
      entries: [],
      fallbackFiles: [],
    }, deps)).resolves.toBe(false);

    expect(deps.errorLog).toHaveBeenCalledWith('[File Dropzone] Error processing drop:', expect.any(Error));
    expect(deps.setError).toHaveBeenCalledWith('scan failed');
    expect(deps.setUrlLoading).toHaveBeenLastCalledWith(false);
  });

  it('reports unsupported directory browse APIs without starting a load', async () => {
    const deps = {
      ...makeBaseDeps(),
      scanDirectoryHandle: vi.fn(),
    };

    await expect(loadBrowsedDirectory(deps)).resolves.toBe(false);

    expect(deps.setError).toHaveBeenCalledWith(
      'Your browser does not support folder selection. Please use drag and drop, or try Chrome/Edge.'
    );
    expect(deps.setUrlLoading).not.toHaveBeenCalled();
  });

  it('loads browsed directories as a local source', async () => {
    const dirHandle = buildFileSystemDirectoryHandle();
    const browsedFile = buildFile('cameras.bin');
    const deps = {
      ...makeBaseDeps(),
      pickDirectory: vi.fn(async () => dirHandle),
      scanDirectoryHandle: vi.fn(async (_handle: FileSystemDirectoryHandle, _path: string, files: Map<string, File>) => {
        files.set('cameras.bin', browsedFile);
      }),
    };

    await expect(loadBrowsedDirectory(deps)).resolves.toBe(true);

    expect(deps.pickDirectory).toHaveBeenCalledOnce();
    expect(deps.setUrlLoading).toHaveBeenCalledWith(true);
    expect(deps.setUrlProgress).toHaveBeenCalledWith({ percent: 0, message: 'Scanning folder...' });
    expect(deps.scanDirectoryHandle).toHaveBeenCalledWith(dirHandle, '', expect.any(Map), expect.any(AbortSignal));
    expect(deps.cancelUrlLoad.mock.invocationCallOrder[0]).toBeLessThan(deps.scanDirectoryHandle.mock.invocationCallOrder[0]);
    expect(deps.clearCaches).not.toHaveBeenCalled();
    expect(deps.setSourceInfo).not.toHaveBeenCalled();
    expect(deps.processFiles).toHaveBeenCalledWith(new Map([['cameras.bin', browsedFile]]), undefined, expect.objectContaining({
      onSceneReplaced: expect.any(Function),
    }));
  });

  it('commits browsed directories as a local source only when the workflow replaces the scene', async () => {
    const dirHandle = buildFileSystemDirectoryHandle();
    const browsedFile = buildFile('cameras.bin');
    const deps = {
      ...makeBaseDeps(),
      pickDirectory: vi.fn(async () => dirHandle),
      scanDirectoryHandle: vi.fn(async (_handle: FileSystemDirectoryHandle, _path: string, files: Map<string, File>) => {
        files.set('cameras.bin', browsedFile);
      }),
    };
    deps.processFiles.mockImplementation(async (_files, _progress, options) => {
      options?.onSceneReplaced?.();
    });

    await expect(loadBrowsedDirectory(deps)).resolves.toBe(true);

    expect(deps.clearCaches).toHaveBeenCalledTimes(1);
    expect(deps.setSourceInfo).toHaveBeenCalledWith('local', null, null, null, null, null, expect.toBeOneOf([expect.any(String), null]));
  });

  it.each([
    ['a local ZIP', (deps: ReturnType<typeof makeBaseDeps>) => loadLocalZipFile(buildFile('scene.zip'), { ...deps,
      setActiveZipArchive: vi.fn(), loadZipFromFile: vi.fn(async () => ({ colmapFiles: new Map(), imageIndex: new Map(),
        archive: buildArchiveReader(), fileSize: 1, imageCount: 0 })) })],
    ['a dropped folder', (deps: ReturnType<typeof makeBaseDeps>) => loadDropPayload({ singleFile: null, entries: [], fallbackFiles: [buildFile('cameras.bin')] },
      { ...deps, isArchiveFile: vi.fn(() => false), processZipFile: vi.fn(), scanEntry: vi.fn(),
        collectDroppedFiles: vi.fn(async () => new Map([['cameras.bin', buildFile('cameras.bin')]])) })],
    ['a browsed folder', (deps: ReturnType<typeof makeBaseDeps>) => loadBrowsedDirectory({ ...deps,
      pickDirectory: vi.fn(async () => buildFileSystemDirectoryHandle()), scanDirectoryHandle: vi.fn(async () => {}) })],
  ])('tells its load when %s replaces the scene, and only then', async (_name, load) => {
    const onSceneReplaced = vi.fn();
    const deps = { ...makeBaseDeps(), beginLoad: () => ({ ...beginReconstructionLoad(), onSceneReplaced }) };
    deps.processFiles.mockImplementationOnce(async () => false);
    await expect(load(deps)).resolves.toBe(false);
    expect(onSceneReplaced).not.toHaveBeenCalled();
    deps.processFiles.mockImplementationOnce(async (_files, _progress, options) => { options?.onSceneReplaced?.(); return true; });
    await expect(load(deps)).resolves.toBe(true);
    expect(onSceneReplaced).toHaveBeenCalledOnce();
  });

  it('reports a folder picker that fails for another reason, without starting a load', async () => {
    const blocked = Object.assign(new Error('Must be handling a user gesture to show a file picker.'), { name: 'SecurityError' });
    const deps = { ...makeBaseDeps(), beginLoad: vi.fn(beginReconstructionLoad), scanDirectoryHandle: vi.fn(),
      pickDirectory: vi.fn(async () => { throw blocked; }) };

    await expect(loadBrowsedDirectory(deps)).resolves.toBe(false);

    expect(deps.errorLog).toHaveBeenCalledWith('Error browsing for folder:', blocked);
    expect(deps.setError).toHaveBeenCalledWith('Must be handling a user gesture to show a file picker.');
    expect(deps.beginLoad).not.toHaveBeenCalled();
    expect(deps.cancelUrlLoad).not.toHaveBeenCalled();
    expect(deps.scanDirectoryHandle).not.toHaveBeenCalled();
  });

  it('treats cancelled directory browsing as a no-op', async () => {
    const abortError = new Error('cancelled');
    abortError.name = 'AbortError';
    const deps = {
      ...makeBaseDeps(),
      beginLoad: vi.fn(beginReconstructionLoad),
      pickDirectory: vi.fn(async () => {
        throw abortError;
      }),
      scanDirectoryHandle: vi.fn(),
    };

    await expect(loadBrowsedDirectory(deps)).resolves.toBe(false);

    expect(deps.setError).not.toHaveBeenCalled();
    expect(deps.setUrlLoading).not.toHaveBeenCalled();
    expect(deps.cancelUrlLoad).not.toHaveBeenCalled();
    // A cancelled picker is not a load start.
    expect(deps.beginLoad).not.toHaveBeenCalled();
  });

  it.each(['scene.zip', 'scene.tar'])('cancels %s extraction without late progress, activation, or handoff', async name => {
    let resolve!: (result: ZipLoadResult) => void;
    let report!: (progress: { percent: number; message: string }) => void;
    const close = vi.fn(async () => {});
    const archive = buildArchiveReader({ close });
    const deps = { ...makeBaseDeps(), setActiveZipArchive: vi.fn(),
      loadZipFromFile: vi.fn((_file: File, onProgress: (progress: ZipProgress) => void, _signal?: AbortSignal) => {
        report = onProgress;
        return new Promise<ZipLoadResult>(done => { resolve = done; });
      }),
    };
    const pending = loadLocalZipFile(buildFile(name), deps);
    await vi.waitFor(() => expect(deps.loadZipFromFile).toHaveBeenCalledOnce());
    const signal = deps.loadZipFromFile.mock.calls[0][2] as AbortSignal;
    useReconstructionStore.getState().clear();
    await expect(pending).resolves.toBe(false);
    expect(signal.aborted).toBe(true);
    const progressCount = deps.setUrlProgress.mock.calls.length;
    report({ percent: 90, message: 'late extraction' });
    resolve({ colmapFiles: new Map(), imageIndex: new Map(), archive, fileSize: 1, imageCount: 0 });
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(deps.setUrlProgress).toHaveBeenCalledTimes(progressCount);
    expect(deps.processFiles).not.toHaveBeenCalled();
    expect(deps.setActiveZipArchive).not.toHaveBeenCalled();
    expect(deps.clearCaches).not.toHaveBeenCalled();
    expect(deps.setError).not.toHaveBeenCalled();
  });

  it('retains the previous archive when replacement processing fails and closes the staged reader', async () => {
    const close = vi.fn(async () => {});
    const deps = { ...makeBaseDeps(), setActiveZipArchive: vi.fn(),
      loadZipFromFile: vi.fn(async () => ({ colmapFiles: new Map(), imageIndex: new Map(),
        archive: buildArchiveReader({ close }), fileSize: 1, imageCount: 0 })),
    };
    deps.processFiles.mockResolvedValue(false);
    await expect(loadLocalZipFile(buildFile('replacement.zip'), deps)).resolves.toBe(false);
    expect(close).toHaveBeenCalledOnce();
    expect(deps.clearCaches).not.toHaveBeenCalled();
    expect(deps.setActiveZipArchive).not.toHaveBeenCalled();
    expect(deps.setSourceInfo).not.toHaveBeenCalled();
  });

  it.each(['clear', 'replacement'])('stops dropped-folder scanning after %s and ignores a late result', async action => {
    let resolve!: (files: Map<string, File>) => void;
    const deps = { ...makeBaseDeps(), isArchiveFile: vi.fn(() => false), processZipFile: vi.fn(), scanEntry: vi.fn(),
      collectDroppedFiles: vi.fn(() => new Promise<Map<string, File>>(done => { resolve = done; })),
    };
    const pending = loadDropPayload({ singleFile: null, entries: [], fallbackFiles: [] }, deps);
    await vi.waitFor(() => expect(deps.collectDroppedFiles).toHaveBeenCalledOnce());
    const replacement = action === 'replacement' ? beginReconstructionLoad() : null;
    if (!replacement) useReconstructionStore.getState().clear();
    await expect(pending).resolves.toBe(false);
    resolve(new Map([['cameras.bin', buildFile('cameras.bin')]]));
    await Promise.resolve();
    expect(deps.processFiles).not.toHaveBeenCalled();
    expect(deps.setSourceInfo).not.toHaveBeenCalled();
    expect(deps.setError).not.toHaveBeenCalled();
    replacement?.finish();
  });

  it.each(['picker', 'scan'])('cancels folder browsing during the %s stage', async stage => {
    let resolve!: () => void;
    const handle = buildFileSystemDirectoryHandle();
    const deps = { ...makeBaseDeps(), beginLoad: vi.fn(beginReconstructionLoad),
      pickDirectory: vi.fn(() => stage === 'picker' ? new Promise<FileSystemDirectoryHandle>(done => { resolve = () => done(handle); }) : Promise.resolve(handle)),
      scanDirectoryHandle: vi.fn(() => new Promise<void>(done => { resolve = done; })),
    };
    const pending = loadBrowsedDirectory(deps);
    await vi.waitFor(() => expect(stage === 'picker' ? deps.pickDirectory : deps.scanDirectoryHandle).toHaveBeenCalledOnce());
    useReconstructionStore.getState().clear();
    // The native picker cannot be aborted: it answers after the clear.
    if (stage === 'picker') resolve();
    await expect(pending).resolves.toBe(false);
    if (stage === 'scan') resolve();
    await Promise.resolve();
    expect(deps.processFiles).not.toHaveBeenCalled();
    expect(deps.setError).not.toHaveBeenCalled();
    if (stage === 'picker') {
      expect(deps.scanDirectoryHandle).not.toHaveBeenCalled();
      expect(deps.beginLoad).not.toHaveBeenCalled();
      expect(deps.setUrlLoading).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['another load started', () => { beginReconstructionLoad().finish(); return false; }],
    ['a URL load is running', () => true],
  ])('ignores a folder picked after %s while the picker was open', async (_name, during) => {
    let pick!: () => void;
    let loading = false;
    const deps = { ...makeBaseDeps(), isLoading: vi.fn(() => loading), beginLoad: vi.fn(beginReconstructionLoad), scanDirectoryHandle: vi.fn(),
      pickDirectory: vi.fn(() => new Promise<FileSystemDirectoryHandle>(done => { pick = () => done(buildFileSystemDirectoryHandle()); })) };
    const pending = loadBrowsedDirectory(deps);
    await vi.waitFor(() => expect(deps.pickDirectory).toHaveBeenCalledOnce());
    loading = during();
    pick();
    await expect(pending).resolves.toBe(false);
    expect(deps.beginLoad).not.toHaveBeenCalled();
    expect(deps.cancelUrlLoad).not.toHaveBeenCalled();
    expect(deps.scanDirectoryHandle).not.toHaveBeenCalled();
  });

  it('records a single dropped folder name for upload defaults, and none for several entries', async () => {
    const files = new Map([['sparse/0/cameras.bin', buildFile('cameras.bin')]]);
    const make = () => {
      const deps = { ...makeBaseDeps(), collectDroppedFiles: vi.fn(async () => files), isArchiveFile: () => false,
        processZipFile: vi.fn(), scanEntry: vi.fn() };
      deps.processFiles.mockImplementation(async (_files, _progress, options) => { options?.onSceneReplaced?.(); return true; });
      return deps;
    };
    const folder = (name: string) => ({ name, isDirectory: true, isFile: false }) as FileSystemEntry;
    const single = make();
    await loadDropPayload({ singleFile: null, entries: [folder('garden')], fallbackFiles: [] }, single);
    expect(single.setSourceInfo).toHaveBeenLastCalledWith('local', null, null, null, null, null, 'garden');
    const several = make();
    await loadDropPayload({ singleFile: null, entries: [folder('garden'), folder('more')], fallbackFiles: [] }, several);
    expect(several.setSourceInfo).toHaveBeenLastCalledWith('local', null, null, null, null, null, null);
  });

  it('records a picked folder name and a local archive name', async () => {
    const browse = { ...makeBaseDeps(), pickDirectory: vi.fn(async () => buildFileSystemDirectoryHandle({ name: 'garden' })),
      scanDirectoryHandle: vi.fn(async (_handle: FileSystemDirectoryHandle, _path: string, found: Map<string, File>) => { found.set('cameras.bin', buildFile('cameras.bin')); }) };
    browse.processFiles.mockImplementation(async (_files, _progress, options) => { options?.onSceneReplaced?.(); return true; });
    await loadBrowsedDirectory(browse);
    expect(browse.setSourceInfo).toHaveBeenLastCalledWith('local', null, null, null, null, null, 'garden');
    const zip = { ...makeBaseDeps(), setActiveZipArchive: vi.fn(),
      loadZipFromFile: vi.fn(async () => ({ colmapFiles: new Map([['cameras.bin', buildFile('cameras.bin')]]), imageIndex: new Map(), archive: buildArchiveReader(), fileSize: 1, imageCount: 0 })) };
    zip.processFiles.mockImplementation(async (_files, _progress, options) => { options?.onSceneReplaced?.(); return true; });
    await loadLocalZipFile(buildFile('garden.v2.zip'), zip);
    expect(zip.setSourceInfo).toHaveBeenLastCalledWith('zip', null, null, null, null, null, 'garden.v2');
  });

  it.each(['failure', 'abort'] as const)(
    'disposes the OPFS overlay and closes the archive reader on createArchiveMount %s for an image-only archive',
    async (outcome) => {
      const close = vi.fn(async () => {});
      const archive = buildArchiveReader({ close });
      const disposeOverlay = vi.fn(async () => {});
      const mountError = outcome === 'abort'
        ? Object.assign(new Error('aborted'), { name: 'AbortError' })
        : new Error('archive mount failed');
      vi.mocked(createOpfsOverlayMount).mockResolvedValueOnce({ dispose: disposeOverlay } as unknown as WritableVfsOverlay);
      vi.mocked(createArchiveMount).mockRejectedValueOnce(mountError);

      const deps = {
        ...makeBaseDeps(),
        setActiveZipArchive: vi.fn(),
        loadZipFromFile: vi.fn(async () => ({
          colmapFiles: new Map<string, File>(),
          imageIndex: new Map([['images/a.jpg', buildArchiveEntry({ name: 'a.jpg' })]]),
          archive,
          fileSize: 2048,
          imageCount: 1,
        })),
      };

      await expect(loadLocalZipFile(buildFile('photos.zip'), deps)).resolves.toBe(false);

      expect(disposeOverlay).toHaveBeenCalledOnce();
      expect(close).toHaveBeenCalledOnce();
      expect(deps.setActiveZipArchive).not.toHaveBeenCalled();
      if (outcome === 'abort') {
        expect(deps.setError).not.toHaveBeenCalled();
      } else {
        expect(deps.setError).toHaveBeenCalledWith('archive mount failed');
        expect(deps.setUrlLoading).toHaveBeenLastCalledWith(false);
      }
    }
  );
});

function makeSmartRouting(overrides: Partial<SmartMediaRoutingDeps> = {}): SmartMediaRoutingDeps {
  return {
    hasActiveScene: vi.fn(() => false),
    requestChoice: vi.fn(async () => 'add' as const),
    openUnposedFromVfs: vi.fn(async () => ({ entries: new Map(), order: [], hasMasks: false, pendingVideos: [] })),
    appendMount: vi.fn(async () => ({ addedCount: 1, pendingVideoCount: 0 })),
    appendDroppedFiles: vi.fn(async () => ({ addedCount: 1, pendingVideoCount: 0 })),
    autoMergeMasks: vi.fn(async () => 1),
    openVideoExtract: vi.fn(),
    queuePendingVideos: vi.fn(async () => 1),
    ...overrides,
  };
}

describe('file dropzone smart media routing', () => {
  afterEach(() => {
    useReconstructionStore.getState().clear();
    vi.clearAllMocks();
  });

  it('routeVideoFilesToExtract opens first video and queues the rest when appending', async () => {
    const v1 = buildFile('clip1.mp4');
    const v2 = buildFile('clip2.mov');
    const smartRouting = makeSmartRouting({
      hasActiveScene: vi.fn(() => true),
      requestChoice: vi.fn(async () => 'add' as const),
    });
    const hideLoading = vi.fn();

    await expect(routeVideoFilesToExtract([v1, v2], smartRouting, { hideLoading })).resolves.toBe(true);

    expect(hideLoading).toHaveBeenCalledOnce();
    expect(smartRouting.queuePendingVideos).toHaveBeenCalledExactlyOnceWith([v2]);
    expect(smartRouting.openVideoExtract).toHaveBeenCalledExactlyOnceWith({
      file: v1,
      mode: 'append-to-scene',
    });
  });

  it('hides scanning overlay before prompting and defers beginLoad until Replace is confirmed on photo drop', async () => {
    const photo = buildFile('a.jpg');
    const files = new Map([['photos/a.jpg', photo]]);
    const events: string[] = [];
    const beginLoad = vi.fn(() => {
      events.push('beginLoad');
      return beginReconstructionLoad();
    });
    const smartRouting = makeSmartRouting({
      hasActiveScene: vi.fn(() => true),
      requestChoice: vi.fn(async () => {
        events.push('prompt');
        return 'replace' as const;
      }),
      openUnposedFromVfs: vi.fn(async () => {
        events.push('openUnposed');
        return { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] };
      }),
    });
    const deps = {
      ...makeBaseDeps(),
      beginLoad,
      setUrlLoading: vi.fn((loading: boolean) => { events.push(`loading:${loading}`); }),
      collectDroppedFiles: vi.fn(async () => files),
      isArchiveFile: vi.fn(() => false),
      processZipFile: vi.fn(),
      scanEntry: vi.fn(),
      smartRouting,
    };

    await expect(loadDropPayload({ singleFile: null, entries: [], fallbackFiles: [] }, deps)).resolves.toBe(true);

    const promptIdx = events.indexOf('prompt');
    expect(events.indexOf('loading:false')).toBeLessThan(promptIdx);
    expect(events.lastIndexOf('beginLoad')).toBeGreaterThan(promptIdx);
    expect(beginLoad).toHaveBeenCalledTimes(2);
    expect(smartRouting.openUnposedFromVfs).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ droppedFiles: files }),
    );
  });

  it('routes empty drops silently and masks-only drops without an active scene to a clear error', async () => {
    const smartRouting = makeSmartRouting({ hasActiveScene: vi.fn(() => false) });
    const emptyDeps = {
      ...makeBaseDeps(),
      collectDroppedFiles: vi.fn(async () => new Map<string, File>()),
      isArchiveFile: vi.fn(() => false),
      processZipFile: vi.fn(),
      scanEntry: vi.fn(),
      smartRouting,
    };
    await expect(loadDropPayload({ singleFile: null, entries: [], fallbackFiles: [] }, emptyDeps)).resolves.toBe(false);
    expect(emptyDeps.setError).not.toHaveBeenCalled();
    expect(emptyDeps.processFiles).not.toHaveBeenCalled();

    const maskDeps = {
      ...makeBaseDeps(),
      collectDroppedFiles: vi.fn(async () => new Map([['masks/a.png', buildFile('a.png')]])),
      isArchiveFile: vi.fn(() => false),
      processZipFile: vi.fn(),
      scanEntry: vi.fn(),
      smartRouting,
    };
    await expect(loadDropPayload({ singleFile: null, entries: [], fallbackFiles: [] }, maskDeps)).resolves.toBe(false);
    expect(maskDeps.setError).toHaveBeenCalledWith('Drop photos or a reconstruction before adding masks.');
    expect(smartRouting.autoMergeMasks).not.toHaveBeenCalled();
  });

  it('routes photos+YAML through processFiles and passes replaceSplatScene on photos+splat Replace', async () => {
    const smartRouting = makeSmartRouting({
      hasActiveScene: vi.fn(() => false),
    });
    const yamlFiles = new Map([
      ['images/a.jpg', buildFile('a.jpg')],
      ['colmapview.yaml', buildFile('colmapview.yaml')],
    ]);
    const yamlDeps = {
      ...makeBaseDeps(),
      collectDroppedFiles: vi.fn(async () => yamlFiles),
      isArchiveFile: vi.fn(() => false),
      processZipFile: vi.fn(),
      scanEntry: vi.fn(),
      smartRouting,
    };
    await expect(loadDropPayload({ singleFile: null, entries: [], fallbackFiles: [] }, yamlDeps)).resolves.toBe(true);
    expect(yamlDeps.processFiles).toHaveBeenCalledOnce();
    expect(smartRouting.openUnposedFromVfs).not.toHaveBeenCalled();

    const splatSmartRouting = makeSmartRouting({
      hasActiveScene: vi.fn(() => true),
      requestChoice: vi.fn(async () => 'replace' as const),
    });
    const splatFiles = new Map([
      ['images/a.jpg', buildFile('a.jpg')],
      ['model.ply', buildFile('model.ply')],
    ]);
    const splatDeps = {
      ...makeBaseDeps(),
      collectDroppedFiles: vi.fn(async () => splatFiles),
      isArchiveFile: vi.fn(() => false),
      processZipFile: vi.fn(),
      scanEntry: vi.fn(),
      smartRouting: splatSmartRouting,
    };
    await expect(loadDropPayload({ singleFile: null, entries: [], fallbackFiles: [] }, splatDeps)).resolves.toBe(true);
    expect(splatDeps.processFiles).toHaveBeenCalledWith(
      splatFiles,
      undefined,
      expect.objectContaining({ replaceSplatScene: true }),
    );
  });

  it('classifies browsed directories by entry name only and defers beginLoad until confirmed', async () => {
    const photoHandle = buildFileSystemFileHandle({ name: 'a.jpg', file: buildFile('a.jpg') });
    const getFileSpy = vi.spyOn(photoHandle, 'getFile');
    const dirHandle = buildFileSystemDirectoryHandle({ name: 'photos', entries: [photoHandle] });
    const beginLoad = vi.fn(beginReconstructionLoad);
    const smartRouting = makeSmartRouting({
      hasActiveScene: vi.fn(() => true),
      requestChoice: vi.fn(async () => {
        expect(getFileSpy).not.toHaveBeenCalled();
        expect(beginLoad).not.toHaveBeenCalled();
        return 'cancel' as const;
      }),
    });
    const deps = {
      ...makeBaseDeps(),
      beginLoad,
      pickDirectory: vi.fn(async () => dirHandle),
      scanDirectoryHandle: vi.fn(),
      smartRouting,
    };

    await expect(loadBrowsedDirectory(deps)).resolves.toBe(false);
    expect(getFileSpy).not.toHaveBeenCalled();
    expect(beginLoad).not.toHaveBeenCalled();
    expect(deps.setUrlLoading).not.toHaveBeenCalled();
  });

  it('prompts Add/Replace for media-only ZIP onto an active scene and filters point-cloud PLYs', async () => {
    vi.mocked(classifyPlyFile).mockResolvedValueOnce('point-cloud');
    const archive = buildArchiveReader({ getFilesArray: async () => [] });
    const smartRouting = makeSmartRouting({
      hasActiveScene: vi.fn(() => true),
      requestChoice: vi.fn(async () => 'replace' as const),
    });
    const deps = {
      ...makeBaseDeps(),
      setActiveZipArchive: vi.fn(),
      smartRouting,
      openUnposedFromVfs: smartRouting.openUnposedFromVfs,
      loadZipFromFile: vi.fn(async () => ({
        colmapFiles: new Map([['cloud.ply', buildFile('cloud.ply')]]),
        imageIndex: new Map([['images/a.jpg', buildArchiveEntry({ name: 'a.jpg' })]]),
        archive,
        fileSize: 1024,
        imageCount: 1,
        videoCount: 0,
      })),
    };

    await expect(loadLocalZipFile(buildFile('photos.zip'), deps)).resolves.toBe(true);
    expect(smartRouting.requestChoice).toHaveBeenCalledOnce();
    expect(deps.setUrlLoading).toHaveBeenCalledWith(false);
    expect(classifyPlyFile).toHaveBeenCalledOnce();
    expect(smartRouting.openUnposedFromVfs).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ splatState: undefined }),
    );
  });

  it('opens a video-only ZIP as pending videos through openUnposedFromVfs', async () => {
    const archive = buildArchiveReader({ getFilesArray: async () => [] });
    const openUnposedFromVfs = vi.fn(async () => ({ entries: new Map(), order: [], hasMasks: false, pendingVideos: [] }));
    const deps = {
      ...makeBaseDeps(),
      setActiveZipArchive: vi.fn(),
      openUnposedFromVfs,
      loadZipFromFile: vi.fn(async () => ({
        colmapFiles: new Map<string, File>(),
        imageIndex: new Map<string, ArchiveEntry>(),
        archive,
        fileSize: 2048,
        imageCount: 0,
        videoCount: 1,
      })),
    };

    await expect(loadLocalZipFile(buildFile('clip.zip'), deps)).resolves.toBe(true);
    expect(openUnposedFromVfs).toHaveBeenCalledOnce();
    expect(deps.processFiles).not.toHaveBeenCalled();
  });
});
