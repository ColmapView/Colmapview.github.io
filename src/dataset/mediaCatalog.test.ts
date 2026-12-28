import { describe, expect, it, vi } from 'vitest';
import type { ImportedFileMask, ImportedImageBinding } from './media/importerTypes';
import {
  appendMediaToLayer,
  buildMediaLayerFromBindings,
  buildMediaLayerFromVfs,
} from './mediaCatalog';
import { createEmptyMediaLayer } from '../store/core/sceneLayers';
import type { SceneVfs, VfsPath, VfsStat } from '../vfs/types';

function makeFileStat(path: string, size = 1024): VfsStat {
  return { path: path as VfsPath, size, kind: 'file' };
}

function makeDirStat(path: string): VfsStat {
  return { path: path as VfsPath, size: 0, kind: 'directory' };
}

function createMockVfs(entries: readonly VfsStat[]): SceneVfs {
  const list = vi.fn(async (prefix?: VfsPath, _signal?: AbortSignal) => {
    if (!prefix) return entries;
    return entries.filter(e => e.path === prefix || e.path.startsWith(`${prefix}/`));
  });

  return {
    overlay: {} as SceneVfs['overlay'],
    provenance: { kind: 'dropped', sourceName: 'test' },
    mounts: [],
    ensureWritableOverlay: vi.fn(async () => ({}) as NonNullable<SceneVfs['overlay']>),
    mountLayer: vi.fn(),
    unmountLayer: vi.fn(async () => undefined),
    allocateUniquePrefix: vi.fn((base: string) => base as VfsPath),
    list,
    stat: vi.fn(async () => null),
    readFile: vi.fn(async () => null),
    readRange: vi.fn(async () => null),
    openSeekableFile: vi.fn(async () => null),
    writeOverlay: vi.fn(async (path: VfsPath) => makeFileStat(path)),
    dispose: vi.fn(async () => undefined),
  };
}

describe('buildMediaLayerFromVfs', () => {
  it('preserves nested repeated basenames keyed by canonical VfsPath in deterministic code-unit order', async () => {
    const vfs = createMockVfs([
      makeDirStat('cam0'),
      makeFileStat('cam1/0001.jpg'),
      makeFileStat('cam0/0001.jpg'),
      makeFileStat('CamA/0001.jpg'),
      makeFileStat('cam0/0002.PNG'),
      makeFileStat('depth/0001.png'),
      makeFileStat('normals/0001.jpg'),
      makeFileStat('README.txt'),
    ]);

    const layer = await buildMediaLayerFromVfs(vfs);

    expect(layer.order).toEqual([
      'CamA/0001.jpg',
      'cam0/0001.jpg',
      'cam0/0002.PNG',
      'cam1/0001.jpg',
    ]);
    expect(layer.entries.size).toBe(4);
    expect(layer.hasMasks).toBe(false);
    expect(layer.pendingVideos).toEqual([]);

    const cam0 = layer.entries.get('cam0/0001.jpg' as VfsPath);
    const cam1 = layer.entries.get('cam1/0001.jpg' as VfsPath);
    expect(cam0).toEqual({
      path: 'cam0/0001.jpg',
      registeredName: 'cam0/0001.jpg',
      orientation: 1,
      sourceKind: 'photo',
      registrationStatus: 'unposed',
    });
    expect(cam1?.path).toBe('cam1/0001.jpg');
    expect(cam1?.registeredName).toBe('cam1/0001.jpg');
  });

  it('forwards prefix, signal, and sourceKind options', async () => {
    const controller = new AbortController();
    const vfs = createMockVfs([
      makeFileStat('extra/frame_001.jpg'),
      makeFileStat('other/frame_002.jpg'),
    ]);

    const layer = await buildMediaLayerFromVfs(vfs, {
      prefix: 'extra' as VfsPath,
      signal: controller.signal,
      sourceKind: 'video-frame',
    });

    expect(vfs.list).toHaveBeenCalledWith('extra', controller.signal);
    expect(layer.order).toEqual(['extra/frame_001.jpg']);
    expect(layer.entries.get('extra/frame_001.jpg' as VfsPath)?.sourceKind).toBe('video-frame');
  });

  it('records raw videos in pendingVideos without blocking photo discovery', async () => {
    const vfs = createMockVfs([
      makeFileStat('clips/tour.MOV'),
      makeFileStat('a.mp4'),
      makeFileStat('sub/clip.m4v'),
      makeFileStat('sub/out.webm'),
      makeFileStat('photos/0001.jpg'),
    ]);

    const layer = await buildMediaLayerFromVfs(vfs);

    expect(layer.order).toEqual(['photos/0001.jpg']);
    expect(layer.pendingVideos).toEqual([
      { path: 'a.mp4', name: 'a.mp4' },
      { path: 'clips/tour.MOV', name: 'tour.MOV' },
      { path: 'sub/clip.m4v', name: 'clip.m4v' },
      { path: 'sub/out.webm', name: 'out.webm' },
    ]);
  });

  it('binds exact masks/<photo-path>.png and sibling images/->masks/ .png as validity masks', async () => {
    const vfs = createMockVfs([
      makeFileStat('cam0/0001.jpg'),
      makeFileStat('masks/cam0/0001.jpg.png'),
      makeFileStat('images/0002.jpg'),
      makeFileStat('masks/0002.jpg.png'),
      makeFileStat('scene/images/0003.png'),
      makeFileStat('scene/masks/0003.png.png'),
      makeFileStat('0004.jpg'),
      makeFileStat('masks/0004.jpg.png'),
    ]);

    const layer = await buildMediaLayerFromVfs(vfs);

    expect(layer.hasMasks).toBe(true);
    expect(layer.order).toEqual([
      '0004.jpg',
      'cam0/0001.jpg',
      'images/0002.jpg',
      'scene/images/0003.png',
    ]);
    expect(layer.entries.get('cam0/0001.jpg' as VfsPath)?.mask).toEqual({
      path: 'masks/cam0/0001.jpg.png',
      kind: 'file',
      role: 'validity',
      invert: false,
    });
    expect(layer.entries.get('images/0002.jpg' as VfsPath)?.mask).toEqual({
      path: 'masks/0002.jpg.png',
      kind: 'file',
      role: 'validity',
      invert: false,
    });
    expect(layer.entries.get('scene/images/0003.png' as VfsPath)?.mask).toEqual({
      path: 'scene/masks/0003.png.png',
      kind: 'file',
      role: 'validity',
      invert: false,
    });
    expect(layer.entries.get('0004.jpg' as VfsPath)?.mask).toEqual({
      path: 'masks/0004.jpg.png',
      kind: 'file',
      role: 'validity',
      invert: false,
    });
  });

  it('marks non-standard mask variants and alternative directories as unknown without treating them as photos', async () => {
    const vfs = createMockVfs([
      makeFileStat('a/0001.jpg'),
      makeFileStat('masks/a/0001.jpg'),
      makeFileStat('b/0002.jpg'),
      makeFileStat('masks/b/0002.png'),
      makeFileStat('c/0003.jpg'),
      makeFileStat('masks/c/0003_mask.png'),
      makeFileStat('d/0004.jpg'),
      makeFileStat('mask/d/0004.jpg.png'),
      makeFileStat('e/0005.jpg'),
      makeFileStat('fg_masks/e/0005.png'),
      makeFileStat('f/0006.jpg'),
      makeFileStat('foreground_masks/f/0006_mask.png'),
      makeFileStat('g/0007.jpg'),
      makeFileStat('obj_masks/g/0007.png'),
      makeFileStat('h/0008.jpg'),
      makeFileStat('com_masks/h/0008.png'),
    ]);

    const layer = await buildMediaLayerFromVfs(vfs);

    expect(layer.hasMasks).toBe(true);
    expect(layer.order).toEqual([
      'a/0001.jpg',
      'b/0002.jpg',
      'c/0003.jpg',
      'd/0004.jpg',
      'e/0005.jpg',
      'f/0006.jpg',
      'g/0007.jpg',
      'h/0008.jpg',
    ]);

    const expected: Array<[string, string]> = [
      ['a/0001.jpg', 'masks/a/0001.jpg'],
      ['b/0002.jpg', 'masks/b/0002.png'],
      ['c/0003.jpg', 'masks/c/0003_mask.png'],
      ['d/0004.jpg', 'mask/d/0004.jpg.png'],
      ['e/0005.jpg', 'fg_masks/e/0005.png'],
      ['f/0006.jpg', 'foreground_masks/f/0006_mask.png'],
      ['g/0007.jpg', 'obj_masks/g/0007.png'],
      ['h/0008.jpg', 'com_masks/h/0008.png'],
    ];

    for (const [photo, maskPath] of expected) {
      expect(layer.entries.get(photo as VfsPath)?.mask).toEqual({
        path: maskPath,
        kind: 'file',
        role: 'unknown',
        invert: false,
      });
    }
  });

  it('skips ambiguous masks when more than one distinct mask matches a photo', async () => {
    const vfs = createMockVfs([
      makeFileStat('images/0001.jpg'),
      makeFileStat('masks/0001.jpg.png'),
      makeFileStat('masks/0001.png'),
      makeFileStat('images/0002.jpg'),
      makeFileStat('masks/0002.png'),
      makeFileStat('fg_masks/0002.png'),
      makeFileStat('images/0003.jpg'),
      makeFileStat('masks/0003.jpg.png'),
      makeFileStat('masks/0003.JPG.png'),
    ]);

    const layer = await buildMediaLayerFromVfs(vfs);

    expect(layer.hasMasks).toBe(false);
    expect(layer.entries.get('images/0001.jpg' as VfsPath)?.mask).toBeUndefined();
    expect(layer.entries.get('images/0002.jpg' as VfsPath)?.mask).toBeUndefined();
    expect(layer.entries.get('images/0003.jpg' as VfsPath)?.mask).toBeUndefined();
  });

  it('does not leak an unqualified mask across sibling camera directories with repeated basenames', async () => {
    const vfs = createMockVfs([
      makeFileStat('cam0/0001.jpg'),
      makeFileStat('cam1/0001.jpg'),
      makeFileStat('masks/0001.jpg.png'),
    ]);

    const layer = await buildMediaLayerFromVfs(vfs);

    expect(layer.hasMasks).toBe(false);
    expect(layer.entries.get('cam0/0001.jpg' as VfsPath)?.mask).toBeUndefined();
    expect(layer.entries.get('cam1/0001.jpg' as VfsPath)?.mask).toBeUndefined();
  });

  it('distinguishes masks/<png>.png (validity) from masks/<png> (unknown) for PNG photos', async () => {
    const vfs = createMockVfs([
      makeFileStat('images/0001.png'),
      makeFileStat('masks/0001.png'),
    ]);

    const layer = await buildMediaLayerFromVfs(vfs);

    expect(layer.entries.get('images/0001.png' as VfsPath)?.mask).toEqual({
      path: 'masks/0001.png',
      kind: 'file',
      role: 'unknown',
      invert: false,
    });
  });
});

describe('appendMediaToLayer', () => {
  it('merges newly mounted photos and pending videos while preserving existing entries and order', async () => {
    const existing = {
      entries: new Map([
        ['base/0001.jpg' as VfsPath, {
          path: 'base/0001.jpg' as VfsPath,
          registeredName: '0001.jpg',
          orientation: 1,
          width: 1920,
          height: 1080,
          sourceKind: 'photo' as const,
          registrationStatus: 'registered' as const,
        }],
      ]),
      order: ['base/0001.jpg' as VfsPath],
      hasMasks: false,
      pendingVideos: [{ path: 'base/intro.mp4' as VfsPath, name: 'intro.mp4' }],
    };

    const vfs = createMockVfs([
      makeFileStat('base/0001.jpg'),
      makeFileStat('base/intro.mp4'),
      makeFileStat('extra/z.jpg'),
      makeFileStat('extra/a.jpg'),
      makeFileStat('extra/masks/a.jpg.png'),
      makeFileStat('extra/clip.mov'),
    ]);

    const merged = await appendMediaToLayer(existing, vfs, 'extra' as VfsPath, {
      sourceKind: 'video-frame',
    });

    expect(merged.order).toEqual(['base/0001.jpg', 'extra/a.jpg', 'extra/z.jpg']);
    expect(merged.entries.get('base/0001.jpg' as VfsPath)?.registrationStatus).toBe('registered');
    expect(merged.entries.get('extra/a.jpg' as VfsPath)?.sourceKind).toBe('video-frame');
    expect(merged.entries.get('extra/a.jpg' as VfsPath)?.mask).toEqual({
      path: 'extra/masks/a.jpg.png',
      kind: 'file',
      role: 'validity',
      invert: false,
    });
    expect(merged.hasMasks).toBe(true);
    expect(merged.pendingVideos).toEqual([
      { path: 'base/intro.mp4', name: 'intro.mp4' },
      { path: 'extra/clip.mov', name: 'clip.mov' },
    ]);
  });

  it('returns existing reference when mountPoint adds no new photos or videos', async () => {
    const existing = createEmptyMediaLayer();
    const vfs = createMockVfs([makeFileStat('other/0001.jpg')]);

    const result = await appendMediaToLayer(existing, vfs, 'empty' as VfsPath);
    expect(result).toBe(existing);
  });

  it('does not overwrite existing entry or falsely set hasMasks when an existing path is revisited', async () => {
    const existing = {
      entries: new Map([
        ['extra/a.jpg' as VfsPath, {
          path: 'extra/a.jpg' as VfsPath,
          registeredName: 'extra/a.jpg',
          orientation: 1,
          sourceKind: 'photo' as const,
          registrationStatus: 'registered' as const,
        }],
      ]),
      order: ['extra/a.jpg' as VfsPath],
      hasMasks: false,
      pendingVideos: [],
    };
    const vfs = createMockVfs([
      makeFileStat('extra/a.jpg'),
      makeFileStat('extra/masks/a.jpg.png'),
      makeFileStat('extra/b.jpg'),
    ]);

    const merged = await appendMediaToLayer(existing, vfs, 'extra' as VfsPath);

    expect(merged.hasMasks).toBe(false);
    expect(merged.entries.get('extra/a.jpg' as VfsPath)?.mask).toBeUndefined();
    expect(merged.order).toEqual(['extra/a.jpg', 'extra/b.jpg']);
  });
});

describe('buildMediaLayerFromBindings', () => {
  it('translates file and alpha masks, normalizes canonical keys, and preserves native metadata', () => {
    const bindings = new Map<string, ImportedImageBinding>([
      ['cam1/frame.png', {
        sourceImagePath: './images\\cam1/frame.png',
        width: 800,
        height: 600,
        frameIndex: 1,
        mask: { kind: 'alpha', role: 'foreground' },
      }],
      ['cam0/frame.jpg', {
        sourceImagePath: 'images/cam0/frame.jpg',
        width: 1280,
        height: 720,
        frameIndex: 0,
        mask: {
          kind: 'file',
          path: './masks\\cam0/frame.jpg.png',
          role: 'validity',
          invert: true,
          normalization: 'binary-luminance',
        },
      }],
      ['fallback.jpg', {
        sourceImagePath: '',
        width: 640,
        height: 480,
        frameIndex: 2,
      }],
    ]);

    const layer = buildMediaLayerFromBindings(bindings);

    expect(layer.order).toEqual([
      'fallback.jpg',
      'images/cam0/frame.jpg',
      'images/cam1/frame.png',
    ]);
    expect(layer.hasMasks).toBe(true);
    expect(layer.pendingVideos).toEqual([]);

    expect(layer.entries.get('images/cam0/frame.jpg' as VfsPath)).toEqual({
      path: 'images/cam0/frame.jpg',
      registeredName: 'cam0/frame.jpg',
      orientation: 1,
      width: 1280,
      height: 720,
      sourceKind: 'photo',
      mask: {
        path: 'masks/cam0/frame.jpg.png',
        kind: 'file',
        role: 'validity',
        invert: true,
        normalization: 'binary-luminance',
      },
      registrationStatus: 'registered',
    });

    expect(layer.entries.get('images/cam1/frame.png' as VfsPath)?.mask).toEqual({
      kind: 'alpha',
      role: 'foreground',
      invert: false,
    });

    expect(layer.entries.get('fallback.jpg' as VfsPath)).toEqual({
      path: 'fallback.jpg',
      registeredName: 'fallback.jpg',
      orientation: 1,
      width: 640,
      height: 480,
      sourceKind: 'photo',
      registrationStatus: 'registered',
    });
  });

  it('sets hasMasks when nativeMasks exist even if bindings carry no masks', () => {
    const bindings = new Map<string, ImportedImageBinding>([
      ['0001.jpg', {
        sourceImagePath: 'images/0001.jpg',
        width: 100,
        height: 100,
        frameIndex: 0,
      }],
    ]);
    const nativeMasks = new Map<string, ImportedFileMask>([
      ['missing_photo.jpg', {
        kind: 'file',
        path: 'masks/missing_photo.jpg.png',
        role: 'validity',
        invert: false,
      }],
    ]);

    const layer = buildMediaLayerFromBindings(bindings, nativeMasks, { sourceKind: 'video-frame' });

    expect(layer.hasMasks).toBe(true);
    expect(layer.entries.get('images/0001.jpg' as VfsPath)?.sourceKind).toBe('video-frame');
    expect(layer.entries.get('images/0001.jpg' as VfsPath)?.mask).toBeUndefined();
  });

  it('attaches matching nativeMasks entry when binding has no inline mask', () => {
    const bindings = new Map<string, ImportedImageBinding>([
      ['0001.jpg', {
        sourceImagePath: 'images/0001.jpg',
        width: 100,
        height: 100,
        frameIndex: 0,
      }],
    ]);
    const nativeMasks = new Map<string, ImportedFileMask>([
      ['0001.jpg', {
        kind: 'file',
        path: 'masks/0001.jpg.png',
        role: 'unknown',
        invert: false,
      }],
    ]);

    const layer = buildMediaLayerFromBindings(bindings, nativeMasks);

    expect(layer.hasMasks).toBe(true);
    expect(layer.entries.get('images/0001.jpg' as VfsPath)?.mask).toEqual({
      path: 'masks/0001.jpg.png',
      kind: 'file',
      role: 'unknown',
      invert: false,
    });
  });

  it('preserves absolute http(s) URLs in sourceImagePath without collapsing scheme slashes', () => {
    const bindings = new Map<string, ImportedImageBinding>([
      ['0001.jpg', {
        sourceImagePath: 'https://cdn.example.com/images/0001.jpg',
        width: 100,
        height: 100,
        frameIndex: 0,
        mask: {
          kind: 'file',
          path: 'https://cdn.example.com/masks/0001.jpg.png',
          role: 'validity',
          invert: false,
        },
      }],
    ]);

    const layer = buildMediaLayerFromBindings(bindings);
    expect(layer.entries.get('https://cdn.example.com/images/0001.jpg' as VfsPath)?.mask?.path).toBe(
      'https://cdn.example.com/masks/0001.jpg.png',
    );
  });

  it('skips internal OPFS overlay prefixes while retaining extracted video frames', async () => {
    const vfs = createMockVfs([
      makeFileStat('cam0/view.jpg'),
      makeFileStat('media/oriented/8af7dc12.jpg'),
      makeFileStat('sfm/features/abc.bin'),
      makeFileStat('sfm/sparse/preview.png'),
      makeFileStat('splats/job1.png'),
      makeFileStat('media/video/clip1/frame-0000.jpg'),
    ]);

    const layer = await buildMediaLayerFromVfs(vfs);
    expect(layer.order).toEqual([
      'cam0/view.jpg',
      'media/video/clip1/frame-0000.jpg',
    ]);
  });
});
