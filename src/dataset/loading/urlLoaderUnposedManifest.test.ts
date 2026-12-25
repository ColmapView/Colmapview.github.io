import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ColmapManifest } from '../../types/manifest';
import { assertVfsPath, type SceneVfs } from '../../vfs';
import * as archiveService from '../../archive/archiveService';
import * as sceneMediaActions from '../sceneMediaActions';
import { loadManifestSource } from './urlLoaderManifestSource';
import {
  isUnposedManifest,
  resolveManifestMediaEntries,
} from './urlLoaderUnposedManifest';

const baseUrl = 'https://example.com/dataset';

function makePosedManifest(): ColmapManifest {
  return {
    version: 1,
    baseUrl,
    files: {
      cameras: 'sparse/0/cameras.bin',
      images: 'sparse/0/images.bin',
      points3D: 'sparse/0/points3D.bin',
    },
  };
}

function makeBaseDeps() {
  return {
    fetchImpl: vi.fn(async () => new Response('', { status: 404 })),
    mediaFetchImpl: vi.fn(async (url: string) => new Response(`bytes:${url}`, { status: 200 })),
    fetchColmapFiles: vi.fn(async () => new Map<string, File>()),
    discoverSplatCatalog: vi.fn(async () => []),
    log: vi.fn(),
    processFiles: vi.fn(async () => true),
    setSourceInfo: vi.fn(),
    setUrlProgress: vi.fn(),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('isUnposedManifest', () => {
  it('returns true only when manifest.files is omitted', () => {
    expect(isUnposedManifest({ version: 1, baseUrl, images: ['images/001.jpg'] })).toBe(true);
    expect(isUnposedManifest({ version: 1, baseUrl, videos: ['videos/clip.mp4'] })).toBe(true);
    expect(isUnposedManifest(makePosedManifest())).toBe(false);
  });
});

describe('resolveManifestMediaEntries', () => {
  it('resolves relative images, videos, masks, and name mappings safely', () => {
    const entries = resolveManifestMediaEntries({
      version: 1,
      baseUrl: 'https://example.com/dataset/',
      images: ['images/001.jpg', 'images/shot 02.jpg'],
      videos: ['videos/tour.mp4'],
      masks: ['masks/001.jpg.png'],
      imageNameToPath: {
        'cam1/frame.jpg': 'raw/frame_01.jpg',
        'cam2/ext.jpg': 'https://cdn.example.org/signed/ext.jpg?sig=abc',
      },
      maskNameToPath: {
        'cam1/frame.jpg': 'masks/cam1/frame.jpg.png',
        'cam2/ext.jpg': 'https://cdn.example.org/signed/ext_mask.png?sig=xyz',
      },
    });

    expect(entries).toEqual([
      { path: 'images/001.jpg', url: 'https://example.com/dataset/images/001.jpg' },
      { path: 'images/shot 02.jpg', url: 'https://example.com/dataset/images/shot%2002.jpg' },
      { path: 'videos/tour.mp4', url: 'https://example.com/dataset/videos/tour.mp4' },
      { path: 'masks/001.jpg.png', url: 'https://example.com/dataset/masks/001.jpg.png' },
      { path: 'cam1/frame.jpg', url: 'https://example.com/dataset/raw/frame_01.jpg' },
      { path: 'cam2/ext.jpg', url: 'https://cdn.example.org/signed/ext.jpg?sig=abc' },
      { path: 'masks/cam1/frame.jpg.png', url: 'https://example.com/dataset/masks/cam1/frame.jpg.png' },
      { path: 'masks/cam2/ext.jpg', url: 'https://cdn.example.org/signed/ext_mask.png?sig=xyz' },
    ]);
  });

  it('strips same-origin baseUrl prefix from absolute URLs and deduplicates identical entries', () => {
    const entries = resolveManifestMediaEntries({
      version: 1,
      baseUrl: 'https://example.com/dataset',
      images: [
        'images/001.jpg',
        'https://example.com/dataset/images/001.jpg',
        'https://example.com/dataset/images/002.jpg',
      ],
    });

    expect(entries).toEqual([
      { path: 'images/001.jpg', url: 'https://example.com/dataset/images/001.jpg' },
      { path: 'images/002.jpg', url: 'https://example.com/dataset/images/002.jpg' },
    ]);
  });

  it('rejects conflicting URLs for the same path', () => {
    expect(() => resolveManifestMediaEntries({
      version: 1,
      baseUrl,
      images: ['images/001.jpg'],
      imageNameToPath: { 'images/001.jpg': 'other/001.jpg' },
    })).toThrow(/Conflicting manifest media entries/);
  });

  it.each([
    '../secret.jpg',
    'images/../../secret.jpg',
    'images\\001.jpg',
    '/leading/slash.jpg',
    'images//empty.jpg',
    'images/./dot.jpg',
    'images/a.jpg?foo=1',
    'images/a.jpg#frag',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:image/png;base64,AA==',
    'ftp://example.com/a.jpg',
    '//evil.example/a.jpg',
    'https://user:pass@example.com/a.jpg',
    'https://example.com/a.jpg#frag',
    'https://example.com/%2e%2e/secret.jpg',
    'images/bad\nname.jpg',
  ])('rejects unsafe media path or URL: %s', (unsafe) => {
    expect(() => resolveManifestMediaEntries({
      version: 1,
      baseUrl,
      images: [unsafe],
    })).toThrow();
  });

  it('rejects non-HTTP(S) baseUrl', () => {
    expect(() => resolveManifestMediaEntries({
      version: 1,
      baseUrl: 'file:///tmp/dataset',
      images: ['a.jpg'],
    })).toThrow(/HTTP\(S\)/);
  });
});

describe('loadManifestSource unposed dispatch', () => {
  it('dispatches unposed manifests directly to openUnposedMediaFromVfs without fetching COLMAP files', async () => {
    let capturedVfs: SceneVfs | null = null;
    let capturedOptions: sceneMediaActions.OpenUnposedMediaOptions | null = null;
    const openSpy = vi.spyOn(sceneMediaActions, 'openUnposedMediaFromVfs').mockImplementation(
      async (vfs, options) => {
        capturedVfs = vfs;
        capturedOptions = options;
        return { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] };
      },
    );

    const manifest: ColmapManifest = {
      version: 1,
      name: 'Unposed tour',
      baseUrl,
      images: ['images/001.jpg'],
      videos: ['videos/clip.mp4'],
      imageNameToPath: { 'cam/ext.jpg': 'https://cdn.example.org/ext.jpg?token=1' },
    };
    const deps = makeBaseDeps();

    await expect(loadManifestSource(manifest, {
      type: 'url',
      sourceUrl: 'https://example.com/scene.json',
    }, deps)).resolves.toBe(true);

    expect(deps.fetchColmapFiles).not.toHaveBeenCalled();
    expect(deps.processFiles).not.toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalledOnce();
    expect(capturedOptions).toMatchObject({
      sourceType: 'url',
      sourceUrl: 'https://example.com/scene.json',
      sourceName: 'Unposed tour',
    });
    expect(capturedVfs).not.toBeNull();

    const stats = await capturedVfs!.list();
    expect(stats.map(stat => stat.path)).toEqual([
      'cam/ext.jpg',
      'images/001.jpg',
      'videos/clip.mp4',
    ]);

    const readText = (file: File) => new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
    const file = await capturedVfs!.readFile(assertVfsPath('images/001.jpg'));
    expect(file).not.toBeNull();
    expect(await readText(file!)).toBe('bytes:https://example.com/dataset/images/001.jpg');
    const extFile = await capturedVfs!.readFile(assertVfsPath('cam/ext.jpg'));
    expect(extFile).not.toBeNull();
    expect(await readText(extFile!)).toBe('bytes:https://cdn.example.org/ext.jpg?token=1');

    expect(deps.setUrlProgress).toHaveBeenLastCalledWith({ percent: 100, message: 'Complete' });
    await capturedVfs!.dispose();
  });

  it('sets sourceType to manifest and sourceUrl to null for inline manifest loads', async () => {
    const openSpy = vi.spyOn(sceneMediaActions, 'openUnposedMediaFromVfs').mockImplementation(
      async (vfs) => {
        await vfs.dispose();
        return { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] };
      },
    );
    const deps = makeBaseDeps();

    await expect(loadManifestSource({
      version: 1,
      name: 'Inline photos',
      baseUrl,
      images: ['images/001.jpg'],
    }, { type: 'manifest' }, deps)).resolves.toBe(true);

    expect(openSpy.mock.calls[0][1]).toMatchObject({
      sourceType: 'manifest',
      sourceUrl: null,
      sourceName: 'Inline photos',
    });
  });

  it('mounts mediaArchives on unposed manifests using openManifestMediaArchives', async () => {
    let capturedPaths: string[] = [];
    vi.spyOn(sceneMediaActions, 'openUnposedMediaFromVfs').mockImplementation(async (vfs) => {
      capturedPaths = (await vfs.list()).map(stat => stat.path);
      await vfs.dispose();
      return { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] };
    });

    const close = vi.fn(async () => {});
    const openReader = vi.spyOn(archiveService, 'openArchiveReader').mockResolvedValue({
      close,
      getFilesArray: async () => [{
        path: 'capture',
        file: {
          name: '001.jpg',
          size: 4,
          lastModified: 0,
          extract: async () => new File([new Uint8Array([1, 2, 3, 4])], '001.jpg'),
          extractPreview: vi.fn(),
        },
      }],
    });

    const deps = makeBaseDeps();
    await expect(loadManifestSource({
      version: 2,
      baseUrl,
      mediaArchives: [{
        url: 'https://example.com/photos.zip',
        bytes: 4096,
        mountPath: 'images',
        stripPrefix: 'capture',
      }],
    }, { type: 'manifest' }, deps)).resolves.toBe(true);

    expect(openReader).toHaveBeenCalledOnce();
    expect(capturedPaths).toEqual(['images/001.jpg']);
    expect(close).toHaveBeenCalledOnce();
  });

  it('disposes the VFS when openUnposedMediaFromVfs fails', async () => {
    const error = new Error('install failed');
    let disposeSpy: ReturnType<typeof vi.spyOn> | null = null;
    vi.spyOn(sceneMediaActions, 'openUnposedMediaFromVfs').mockImplementation(async (vfs) => {
      disposeSpy = vi.spyOn(vfs, 'dispose');
      throw error;
    });

    const deps = makeBaseDeps();
    await expect(loadManifestSource({
      version: 1,
      baseUrl,
      images: ['images/001.jpg'],
    }, { type: 'manifest' }, deps)).rejects.toBe(error);

    expect(disposeSpy).not.toBeNull();
    expect(disposeSpy).toHaveBeenCalledOnce();
  });

  it('throws a clear error when an unposed manifest has no loadable media entries', async () => {
    const openSpy = vi.spyOn(sceneMediaActions, 'openUnposedMediaFromVfs');
    const deps = makeBaseDeps();

    await expect(loadManifestSource({
      version: 2,
      baseUrl,
      skipImages: true,
      mediaArchives: [{
        url: 'https://example.com/photos.zip',
        bytes: 4096,
        mountPath: 'images',
      }],
    }, { type: 'manifest' }, deps)).rejects.toThrow(/does not declare any loadable media sources/i);

    expect(openSpy).not.toHaveBeenCalled();
  });

  it('applies manifest access hints to media reads', async () => {
    let capturedVfs: SceneVfs | null = null;
    vi.spyOn(sceneMediaActions, 'openUnposedMediaFromVfs').mockImplementation(async (vfs) => {
      capturedVfs = vfs;
      return { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] };
    });

    const deps = {
      ...makeBaseDeps(),
      mediaFetchImpl: vi.fn(async () => new Response('', { status: 403 })),
    };

    await loadManifestSource({
      version: 1,
      baseUrl: 'https://huggingface.co/datasets/owner/data/resolve/main/',
      access: [{ provider: 'huggingface', repository: 'owner/data', requirement: 'gated' }],
      images: ['images/001.jpg'],
    }, { type: 'manifest' }, deps);

    await expect(capturedVfs!.readFile(assertVfsPath('images/001.jpg'))).rejects.toMatchObject({
      access: { provider: 'hf' },
      message: expect.stringContaining('approved account'),
    });
    await capturedVfs!.dispose();
  });

  it('aborts cleanly when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort(new DOMException('cancelled', 'AbortError'));
    const openSpy = vi.spyOn(sceneMediaActions, 'openUnposedMediaFromVfs');
    const deps = { ...makeBaseDeps(), signal: controller.signal };

    await expect(loadManifestSource({
      version: 1,
      baseUrl,
      images: ['images/001.jpg'],
    }, { type: 'manifest' }, deps)).rejects.toMatchObject({ name: 'AbortError' });

    expect(openSpy).not.toHaveBeenCalled();
  });
});
