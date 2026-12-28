import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatasetManager } from './DatasetManager';
import type { DatasetState } from './media/types';
import { createVideoFrameMedia } from './video/videoFrameMedia';

vi.mock('../utils/imageFileUtils', () => ({
  getImageFile: vi.fn(),
  getMaskFile: vi.fn(),
}));

vi.mock('./media/urlImageFiles', () => ({
  fetchUrlImageRaw: vi.fn(),
  getUrlImageCached: vi.fn(),
  getUrlMaskCached: vi.fn(),
  fetchUrlImage: vi.fn(),
  fetchUrlMask: vi.fn(),
  prefetchUrlImages: vi.fn(),
}));

vi.mock('./media/zipImageFiles', () => ({
  getZipImageGeneration: vi.fn(() => 0),
  fetchZipImageRaw: vi.fn(),
  getZipImageCached: vi.fn(),
  getZipMaskCached: vi.fn(),
  fetchZipImage: vi.fn(),
  fetchZipMask: vi.fn(),
  isZipLoadingAvailable: vi.fn(),
}));

import {
  getImageFile,
  getMaskFile,
} from '../utils/imageFileUtils';
import {
  fetchUrlImageRaw,
  getUrlImageCached,
  getUrlMaskCached,
  fetchUrlImage,
  fetchUrlMask,
} from './media/urlImageFiles';
import {
  fetchZipImageRaw,
  getZipImageCached,
  getZipMaskCached,
  fetchZipImage,
  fetchZipMask,
  isZipLoadingAvailable,
} from './media/zipImageFiles';

describe('DatasetManager', () => {
  let manager: DatasetManager;
  let mockState: DatasetState;

  beforeEach(() => {
    vi.clearAllMocks();

    mockState = {
      sourceType: null,
      imageUrlBase: null,
      maskUrlBase: null,
      imageNameToUrl: null,
      loadedFiles: null,
    };

    manager = new DatasetManager(() => mockState);
  });

  describe('getSourceType', () => {
    it('returns null when no dataset loaded', () => {
      expect(manager.getSourceType()).toBeNull();
    });

    it('returns correct source type when loaded', () => {
      mockState.sourceType = 'local';
      expect(manager.getSourceType()).toBe('local');

      mockState.sourceType = 'url';
      expect(manager.getSourceType()).toBe('url');

      mockState.sourceType = 'zip';
      expect(manager.getSourceType()).toBe('zip');
    });
  });

  describe('isLoaded', () => {
    it('returns false when no dataset loaded', () => {
      expect(manager.isLoaded()).toBe(false);
    });

    it('returns true when dataset is loaded', () => {
      mockState.sourceType = 'local';
      expect(manager.isLoaded()).toBe(true);
    });
  });

  it('exposes camera video metadata without reads and prevents stale managers from opening it', () => {
    const media = createVideoFrameMedia(new Map([['a.png', { url: 'https://data.test/a.mp4', bytes: 1000, timestamp: 0, width: 10, height: 10 }]]), true);
    mockState.sourceType = 'manifest';
    mockState.loadedFiles = { imageFiles: new Map(), hasMasks: false, videoFrames: media };
    let current = mockState;
    const bound = new DatasetManager(() => mockState, () => current);
    expect(bound.getVideoSource('a.png')).toBe(media.getSource('a.png'));
    current = { ...mockState, loadedFiles: null };
    expect(bound.getVideoSource('a.png')).toBeUndefined();
    media.dispose();
  });

  describe('getImage (local source)', () => {
    beforeEach(() => {
      mockState.sourceType = 'local';
      mockState.loadedFiles = {
        imageFiles: new Map([['test.jpg', new File([], 'test.jpg')]]),
        hasMasks: false,
      };
    });

    it('returns file from local imageFiles', async () => {
      const mockFile = new File([], 'test.jpg');
      vi.mocked(getImageFile).mockReturnValue(mockFile);

      const result = await manager.getImage('test.jpg');
      expect(result).toBe(mockFile);
      expect(getImageFile).toHaveBeenCalledWith(mockState.loadedFiles?.imageFiles, 'test.jpg');
    });

    it('returns null when file not found', async () => {
      vi.mocked(getImageFile).mockReturnValue(undefined);

      const result = await manager.getImage('missing.jpg');
      expect(result).toBeNull();
    });
  });

  describe('getImage (url source)', () => {
    beforeEach(() => {
      mockState.sourceType = 'url';
      mockState.imageUrlBase = 'https://example.com/images/';
    });

    it('uses the consumer request path for cached images so recency is refreshed', async () => {
      const cachedFile = new File([], 'cached.jpg');
      vi.mocked(getUrlImageCached).mockReturnValue(cachedFile);
      vi.mocked(fetchUrlImage).mockResolvedValue(cachedFile);

      const result = await manager.getImage('test.jpg');
      expect(result).toBe(cachedFile);
      expect(fetchUrlImage).toHaveBeenCalledWith('https://example.com/images/', 'test.jpg', undefined, undefined);
      expect(getUrlImageCached).not.toHaveBeenCalled();
    });

    it('fetches image if not cached', async () => {
      const fetchedFile = new File([], 'fetched.jpg');
      vi.mocked(getUrlImageCached).mockReturnValue(undefined);
      vi.mocked(fetchUrlImage).mockResolvedValue(fetchedFile);

      const result = await manager.getImage('test.jpg');
      expect(result).toBe(fetchedFile);
      expect(fetchUrlImage).toHaveBeenCalledWith('https://example.com/images/', 'test.jpg', undefined, undefined);
    });

    it('returns null when no imageUrlBase', async () => {
      mockState.imageUrlBase = null;

      const result = await manager.getImage('test.jpg');
      expect(result).toBeNull();
    });

    it('fetches raw URL images for metric computation', async () => {
      const rawFile = new File(['raw'], 'raw.jpg');
      vi.mocked(fetchUrlImageRaw).mockResolvedValue(rawFile);

      const result = await manager.getMetricImage('test.jpg');

      expect(result).toBe(rawFile);
      expect(fetchUrlImageRaw).toHaveBeenCalledWith('https://example.com/images/', 'test.jpg', undefined, { priority: 'metric' });
      expect(fetchUrlImage).not.toHaveBeenCalled();
    });
  });

  describe('getImage (zip source)', () => {
    beforeEach(() => {
      mockState.sourceType = 'zip';
      vi.mocked(isZipLoadingAvailable).mockReturnValue(true);
    });

    it('returns cached image if available', async () => {
      const cachedFile = new File([], 'cached.jpg');
      vi.mocked(getZipImageCached).mockReturnValue(cachedFile);

      const result = await manager.getImage('test.jpg');
      expect(result).toBe(cachedFile);
      expect(fetchZipImage).not.toHaveBeenCalled();
    });

    it('extracts image if not cached', async () => {
      const extractedFile = new File([], 'extracted.jpg');
      vi.mocked(getZipImageCached).mockReturnValue(undefined);
      vi.mocked(fetchZipImage).mockResolvedValue(extractedFile);

      const result = await manager.getImage('test.jpg');
      expect(result).toBe(extractedFile);
      expect(fetchZipImage).toHaveBeenCalledWith('test.jpg', undefined);
    });

    it('returns null when ZIP not available', async () => {
      vi.mocked(isZipLoadingAvailable).mockReturnValue(false);

      const result = await manager.getImage('test.jpg');
      expect(result).toBeNull();
    });

    it('extracts raw ZIP images for metric computation', async () => {
      const rawFile = new File(['raw'], 'raw.jpg');
      vi.mocked(fetchZipImageRaw).mockResolvedValue(rawFile);

      const result = await manager.getMetricImage('test.jpg');

      expect(result).toBe(rawFile);
      expect(fetchZipImageRaw).toHaveBeenCalledWith('test.jpg', { priority: 'metric' });
      expect(fetchZipImage).not.toHaveBeenCalled();
    });
  });

  describe('getImageSync', () => {
    it.each(['url', 'zip'] as const)('exports original %s images even when a display preview is cached', async sourceType => {
      mockState.sourceType = sourceType;
      mockState.imageUrlBase = 'https://example.com/images/';
      vi.mocked(isZipLoadingAvailable).mockReturnValue(true);
      const preview = new File(['preview'], 'photo.jpg');
      const original = new File(['full-resolution'], 'photo.jpg');
      vi.mocked(getUrlImageCached).mockReturnValue(preview);
      vi.mocked(getZipImageCached).mockReturnValue(preview);
      vi.mocked(fetchUrlImageRaw).mockResolvedValue(original);
      vi.mocked(fetchZipImageRaw).mockResolvedValue(original);
      const signal = new AbortController().signal;

      await expect(manager.getOriginalImage('photo.jpg', { signal })).resolves.toBe(original);

      if (sourceType === 'url') expect(fetchUrlImageRaw).toHaveBeenCalledWith(mockState.imageUrlBase, 'photo.jpg', undefined, { signal });
      else expect(fetchZipImageRaw).toHaveBeenCalledWith('photo.jpg', { signal });
      expect(fetchUrlImage).not.toHaveBeenCalled();
      expect(fetchZipImage).not.toHaveBeenCalled();
    });

    it('discards original bytes if cancelled or the source changes during the request', async () => {
      mockState.sourceType = 'url';
      mockState.imageUrlBase = 'https://example.com/images/';
      let finish!: (file: File) => void;
      vi.mocked(fetchUrlImageRaw).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
      const controller = new AbortController();
      const pending = manager.getOriginalImage('photo.jpg', { signal: controller.signal });
      controller.abort();
      finish(new File(['original'], 'photo.jpg'));
      await expect(pending).resolves.toBeNull();

      const obsolete = manager.getOriginalImage('photo.jpg');
      mockState = { ...mockState, imageUrlBase: 'https://example.com/other/' };
      finish(new File(['old-source'], 'photo.jpg'));
      await expect(obsolete).resolves.toBeNull();
    });

    it('returns local file directly', () => {
      mockState.sourceType = 'local';
      mockState.loadedFiles = {
        imageFiles: new Map(),
        hasMasks: false,
      };
      const mockFile = new File([], 'test.jpg');
      vi.mocked(getImageFile).mockReturnValue(mockFile);

      expect(manager.getImageSync('test.jpg')).toBe(mockFile);
    });

    it('returns cached URL image only', () => {
      mockState.sourceType = 'url';
      mockState.imageUrlBase = 'https://example.com/images/';
      const cachedFile = new File([], 'cached.jpg');
      vi.mocked(getUrlImageCached).mockReturnValue(cachedFile);

      expect(manager.getImageSync('test.jpg')).toBe(cachedFile);
    });

    it('returns undefined for uncached URL image', () => {
      mockState.sourceType = 'url';
      mockState.imageUrlBase = 'https://example.com/images/';
      vi.mocked(getUrlImageCached).mockReturnValue(undefined);

      expect(manager.getImageSync('test.jpg')).toBeUndefined();
    });
  });

  describe('getMask', () => {
    it('returns local mask file', async () => {
      mockState.sourceType = 'local';
      mockState.loadedFiles = {
        imageFiles: new Map(),
        hasMasks: true,
      };
      const maskFile = new File([], 'mask.png');
      vi.mocked(getMaskFile).mockReturnValue(maskFile);

      const result = await manager.getMask('test.jpg');
      expect(result).toBe(maskFile);
    });

    it('fetches URL mask', async () => {
      mockState.sourceType = 'url';
      mockState.maskUrlBase = 'https://example.com/masks/';
      const maskFile = new File([], 'mask.png');
      vi.mocked(fetchUrlMask).mockResolvedValue(maskFile);

      const result = await manager.getMask('test.jpg');
      expect(result).toBe(maskFile);
      expect(fetchUrlMask).toHaveBeenCalledWith('https://example.com/masks/', 'test.jpg', undefined);
    });

    it('returns cached URL mask synchronously', () => {
      mockState.sourceType = 'url';
      mockState.maskUrlBase = 'https://example.com/masks/';
      const maskFile = new File([], 'mask.png');
      vi.mocked(getUrlMaskCached).mockReturnValue(maskFile);

      expect(manager.getMaskSync('test.jpg')).toBe(maskFile);
    });

    it('returns null when no maskUrlBase for URL source', async () => {
      mockState.sourceType = 'url';
      mockState.maskUrlBase = null;

      const result = await manager.getMask('test.jpg');
      expect(result).toBeNull();
    });

    it('extracts ZIP mask', async () => {
      mockState.sourceType = 'zip';
      vi.mocked(isZipLoadingAvailable).mockReturnValue(true);
      const maskFile = new File([], 'mask.png');
      vi.mocked(fetchZipMask).mockResolvedValue(maskFile);

      const result = await manager.getMask('test.jpg');
      expect(result).toBe(maskFile);
    });

    it('returns cached ZIP mask synchronously', () => {
      mockState.sourceType = 'zip';
      const maskFile = new File([], 'mask.png');
      vi.mocked(getZipMaskCached).mockReturnValue(maskFile);

      expect(manager.getMaskSync('test.jpg')).toBe(maskFile);
    });
  });

  describe('hasImages', () => {
    it('does not treat an uncached remote photo as known missing', () => {
      mockState.sourceType = 'url';
      mockState.imageUrlBase = 'https://example.com/images/';

      expect(manager.getImageSync('pending.jpg')).toBeUndefined();
      expect(manager.isImageKnownMissing('pending.jpg')).toBe(false);
      expect(fetchUrlImage).not.toHaveBeenCalled();
    });

    it('returns false when no source', () => {
      expect(manager.hasImages()).toBe(false);
    });

    it('returns true for local with images', () => {
      mockState.sourceType = 'local';
      mockState.loadedFiles = {
        imageFiles: new Map([['test.jpg', new File([], 'test.jpg')]]),
        hasMasks: false,
      };
      expect(manager.hasImages()).toBe(true);
    });

    it('returns false for local without images', () => {
      mockState.sourceType = 'local';
      mockState.loadedFiles = {
        imageFiles: new Map(),
        hasMasks: false,
      };
      expect(manager.hasImages()).toBe(false);
    });

    it('returns true for URL with imageUrlBase', () => {
      mockState.sourceType = 'url';
      mockState.imageUrlBase = 'https://example.com/images/';
      expect(manager.hasImages()).toBe(true);
    });

    it('returns true for ZIP when available', () => {
      mockState.sourceType = 'zip';
      vi.mocked(isZipLoadingAvailable).mockReturnValue(true);
      expect(manager.hasImages()).toBe(true);
    });
  });

  describe('hasMasks', () => {
    it('returns false when no source', () => {
      expect(manager.hasMasks()).toBe(false);
    });

    it('returns true for local with masks', () => {
      mockState.sourceType = 'local';
      mockState.loadedFiles = {
        imageFiles: new Map(),
        hasMasks: true,
      };
      expect(manager.hasMasks()).toBe(true);
    });

    it('returns true for URL with maskUrlBase', () => {
      mockState.sourceType = 'url';
      mockState.maskUrlBase = 'https://example.com/masks/';
      expect(manager.hasMasks()).toBe(true);
    });
  });

  describe('principled scene identity', () => {
    it('survives mediaLayer updates and reads the live mediaLayer', async () => {
      const photo = new File(['img'], '00000.png', { type: 'image/png' });
      const path = 'train/00000.png' as import('../vfs/types').VfsPath;
      const vfs = {
        mounts: [],
        overlay: { stat: vi.fn(async () => null) },
        readFile: vi.fn(async () => photo),
      } as unknown as import('../vfs/types').SceneVfs;
      const makeLayer = (deleted: boolean) => ({
        entries: new Map([[path, {
          path,
          registeredName: 'train/00000.png',
          orientation: 1,
          sourceKind: 'photo' as const,
          registrationStatus: 'unposed' as const,
          ...(deleted ? { deleted: true } : {}),
        }]]),
        order: [path],
        hasMasks: false,
        pendingVideos: [],
      });

      const boundState: DatasetState = {
        sceneGeneration: 1,
        sourceType: 'local',
        imageUrlBase: null,
        maskUrlBase: null,
        imageNameToUrl: null,
        loadedFiles: { imageFiles: new Map(), hasMasks: false },
        sceneVfs: vfs,
        mediaLayer: makeLayer(false),
      };
      let currentState = boundState;
      const bound = new DatasetManager(() => boundState, () => currentState);

      await expect(bound.getOriginalImage('train/00000.png')).resolves.toBe(photo);
      expect(bound.hasImages()).toBe(true);

      // Update mediaLayer in-place (delete the entry) while keeping the same scene.
      currentState = { ...boundState, mediaLayer: makeLayer(true) };
      expect(bound.hasImages()).toBe(false);
      await expect(bound.getOriginalImage('train/00000.png')).resolves.toBeNull();
    });

    it('survives on-demand null -> vfs1 attachment, then invalidates when vfs1 changes to vfs2 or null', async () => {
      const photo = new File(['img'], '00000.png', { type: 'image/png' });
      const path = 'train/00000.png' as import('../vfs/types').VfsPath;
      const vfs1 = {
        mounts: [],
        overlay: { stat: vi.fn(async () => null) },
        readFile: vi.fn(async () => photo),
      } as unknown as import('../vfs/types').SceneVfs;
      const vfs2 = {
        mounts: [],
        overlay: { stat: vi.fn(async () => null) },
        readFile: vi.fn(async () => photo),
      } as unknown as import('../vfs/types').SceneVfs;
      const mediaLayer = {
        entries: new Map([[path, {
          path,
          registeredName: 'train/00000.png',
          orientation: 1,
          sourceKind: 'photo' as const,
          registrationStatus: 'unposed' as const,
        }]]),
        order: [path],
        hasMasks: false,
        pendingVideos: [],
      };
      const boundState: DatasetState = {
        sceneGeneration: 1,
        sourceType: 'local',
        imageUrlBase: null,
        maskUrlBase: null,
        imageNameToUrl: null,
        loadedFiles: { imageFiles: new Map(), hasMasks: false },
        sceneVfs: null,
        mediaLayer,
      };
      let currentState = boundState;
      const bound = new DatasetManager(() => boundState, () => currentState);

      currentState = { ...boundState, sceneVfs: vfs1 };
      await expect(bound.getOriginalImage('train/00000.png')).resolves.toBe(photo);
      expect(vfs1.readFile).toHaveBeenCalledTimes(1);

      currentState = { ...boundState, sceneVfs: vfs2 };
      await expect(bound.getOriginalImage('train/00000.png')).resolves.toBeNull();

      currentState = { ...boundState, sceneVfs: null };
      await expect(bound.getOriginalImage('train/00000.png')).resolves.toBeNull();
    });

    it('survives splat-tile switches on loadedFiles, then invalidates on imageFiles or sceneGeneration change', async () => {
      const photo = new File(['img'], 'test.jpg');
      vi.mocked(getImageFile).mockReturnValue(photo);
      const imageFiles = new Map([['test.jpg', photo]]);
      const boundState: DatasetState = {
        sceneGeneration: 2,
        sourceType: 'local',
        imageUrlBase: null,
        maskUrlBase: null,
        imageNameToUrl: null,
        loadedFiles: { imageFiles, hasMasks: false, splatFile: new File(['a'], 'a.ply') },
        sceneVfs: null,
        mediaLayer: null,
      };
      let currentState = boundState;
      const bound = new DatasetManager(() => boundState, () => currentState);

      // Switching splat tile wraps loadedFiles while keeping identical media references.
      currentState = {
        ...boundState,
        loadedFiles: { imageFiles, hasMasks: false, splatFile: new File(['b'], 'b.ply') },
      };
      await expect(bound.getOriginalImage('test.jpg')).resolves.toBe(photo);

      // Replacing imageFiles invalidates the handle.
      currentState = {
        ...boundState,
        loadedFiles: { imageFiles: new Map(), hasMasks: false },
      };
      await expect(bound.getOriginalImage('test.jpg')).resolves.toBeNull();

      // Incrementing sceneGeneration invalidates even when imageFiles match.
      currentState = { ...boundState, sceneGeneration: 3 };
      await expect(bound.getOriginalImage('test.jpg')).resolves.toBeNull();
    });
  });
});
