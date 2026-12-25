import { describe, expect, it, vi } from 'vitest';
import { buildFile } from '../../test/builders';
import {
  fetchSplatUrlFile,
  isSplatUrl,
  loadSplatUrlSource,
} from './urlLoaderSplatSource';

describe('URL loader splat source helpers', () => {
  it('detects direct splat URLs by path extension', () => {
    expect(isSplatUrl('https://example.com/model.spz#viewer')).toBe(true);
    expect(isSplatUrl('https://example.com/model.ply')).toBe(true);
    expect(isSplatUrl('https://example.com/model.zip')).toBe(false);
    expect(isSplatUrl('model.txt')).toBe(false);
    expect(isSplatUrl('model.spz')).toBe(true);
  });

  it('fetches a direct splat URL as a named File', async () => {
    const response = new Response(new Blob(['splat'], { type: 'application/octet-stream' }), {
      status: 200,
      statusText: 'OK',
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    const fetchImpl = vi.fn(async () => response);

    const file = await fetchSplatUrlFile('https://example.com/assets/scene.spz', fetchImpl);

    expect(fetchImpl).toHaveBeenCalledWith('https://example.com/assets/scene.spz');
    expect(file.name).toBe('scene.spz');
    expect(file.type).toBe('application/octet-stream');
  });

  it('loads a direct splat URL through the file processing workflow', async () => {
    const splatFile = buildFile('scene.spz', 'splat');
    const deps = {
      fetchSplatFile: vi.fn(async () => splatFile),
      log: vi.fn(),
      // Like processFiles: report the scene this file replaced.
      processFiles: vi.fn(async (_files: Map<string, File>, _range?: unknown, options?: { onSceneReplaced?: () => void }) => {
        options?.onSceneReplaced?.();
      }),
      setSourceInfo: vi.fn(),
      setUrlProgress: vi.fn(),
      beforeSceneCommit: vi.fn(async () => {}),
    };

    await expect(loadSplatUrlSource('https://example.com/scene.spz', deps)).resolves.toBe(true);

    expect(deps.log).toHaveBeenNthCalledWith(1, '[URL Loader] Loading splat or point cloud from URL: https://example.com/scene.spz');
    expect(deps.fetchSplatFile).toHaveBeenCalledWith('https://example.com/scene.spz');
    expect(deps.setUrlProgress).toHaveBeenNthCalledWith(1, {
      percent: 5,
      message: 'Downloading 3D file...',
    });
    expect(deps.setUrlProgress).toHaveBeenNthCalledWith(2, {
      percent: 80,
      message: 'Parsing 3D scene...',
      currentFile: 'scene.spz',
    });
    expect(deps.setSourceInfo).toHaveBeenCalledWith('url', 'https://example.com/scene.spz', null, null);
    expect(deps.processFiles).toHaveBeenCalledWith(
      new Map([['scene.spz', splatFile]]),
      { start: 80, end: 100 },
      expect.objectContaining({
        replaceSplatScene: true,
        throwOnError: true,
        // The settings beside the file settle before its scene appears.
        beforeSceneCommit: deps.beforeSceneCommit,
      })
    );
    expect(deps.setUrlProgress).not.toHaveBeenCalledWith({ percent: 100, message: 'Complete' });
    expect(deps.log).toHaveBeenCalledWith('[URL Loader] Successfully loaded 3D file from URL: scene.spz');
  });

  it('propagates direct splat fetch failures before processing files', async () => {
    const error = { type: 'not_found' as const, message: 'Missing', failedFile: 'scene.spz' };
    const deps = {
      fetchSplatFile: vi.fn(async () => {
        throw error;
      }),
      log: vi.fn(),
      processFiles: vi.fn(),
      setSourceInfo: vi.fn(),
      setUrlProgress: vi.fn(),
    };

    await expect(loadSplatUrlSource('https://example.com/scene.spz', deps)).rejects.toBe(error);

    expect(deps.setSourceInfo).not.toHaveBeenCalled();
    expect(deps.processFiles).not.toHaveBeenCalled();
  });

  it('leaves source metadata alone when processing keeps the open scene', async () => {
    // Processing that succeeds without reporting a replacement left the open scene in place.
    const deps = {
      fetchSplatFile: vi.fn(async () => buildFile('scene.spz')),
      log: vi.fn(), setSourceInfo: vi.fn(), setUrlProgress: vi.fn(),
      processFiles: vi.fn(async () => true),
    };
    await expect(loadSplatUrlSource('https://example.com/scene.spz', deps)).resolves.toBe(true);
    expect(deps.setSourceInfo).not.toHaveBeenCalled();
  });

  it.each(['failure', 'cancelled'] as const)('keeps the previous source metadata after processing is %s', async outcome => {
    const deps = {
      fetchSplatFile: vi.fn(async () => buildFile('scene.ply')),
      log: vi.fn(), setSourceInfo: vi.fn(), setUrlProgress: vi.fn(),
      processFiles: vi.fn(async () => { if (outcome === 'failure') throw new Error('invalid PLY'); return false; }),
    };
    const loading = loadSplatUrlSource('https://example.com/scene.ply', deps);
    if (outcome === 'failure') await expect(loading).rejects.toThrow('invalid PLY');
    else await expect(loading).resolves.toBe(false);
    expect(deps.setSourceInfo).not.toHaveBeenCalled();
  });
});
