import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DatasetDiagnostics, type DatasetDiagnosticsState } from './DatasetDiagnostics';
import { buildPagedSnapshot } from '../test/builders/pagedSnapshot';
import type { LoadedFiles, Reconstruction } from '../types/colmap';
import { buildCamera, buildImage, buildPoint2D, buildPoint3D, buildReconstruction } from '../test/builders';
import type { getFrustumTextureCacheStats } from '../hooks/useFrustumTexture';

vi.mock('../utils/imageFileUtils', () => ({
  getLocalImageStats: vi.fn(),
}));

vi.mock('../utils/urlImageFiles', () => ({
  getUrlFileRetentionStats: vi.fn(() => ({ budgetBytes: 128 * 1024 * 1024, retainedBytes: 0, count: 0, evictions: 0, oversizedBypasses: 0 })),
  getUrlImageCacheStats: vi.fn(),
  getUrlMaskCacheStats: vi.fn(),
}));

vi.mock('../utils/zipImageFiles', () => ({
  getZipImageCacheStats: vi.fn(),
  getZipMaskCacheStats: vi.fn(),
}));

vi.mock('./vfsMediaAdapter', () => ({
  getVfsMediaCacheStats: vi.fn(),
  vfsMediaAdapter: {
    hasImages: vi.fn(() => false),
    hasMasks: vi.fn(() => false),
  },
}));

import { getLocalImageStats } from '../utils/imageFileUtils';
import { getUrlImageCacheStats, getUrlMaskCacheStats } from '../utils/urlImageFiles';
import { getZipImageCacheStats, getZipMaskCacheStats } from '../utils/zipImageFiles';
import { getVfsMediaCacheStats, vfsMediaAdapter } from './vfsMediaAdapter';

/** Frustum texture cache stats with `cached` decoded bitmaps and textures, and an idle cache. */
function frustumCacheStats(cached: number): ReturnType<typeof getFrustumTextureCacheStats> {
  return {
    urlCache: { count: cached, loading: 0, pending: 0 },
    bitmaps: cached,
    textures: cached,
    retention: {
      bitmapBytes: 0, textureBytes: 0, pinnedBitmapBytes: 0, pinnedTextureBytes: 0,
      inactiveBitmapBytes: 0, inactiveTextureBytes: 0, retiredBytes: 0, evictions: 0,
      bitmapBudgetBytes: 0, textureBudgetBytes: 0,
    },
    decodeQueue: { active: 0, queued: 0, paused: false, maxActive: 4 },
  };
}

describe('DatasetDiagnostics', () => {
  let state: DatasetDiagnosticsState;
  let diagnostics: DatasetDiagnostics;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUrlImageCacheStats).mockReturnValue({ count: 0, sizeBytes: 0 });
    vi.mocked(getUrlMaskCacheStats).mockReturnValue({ count: 0, sizeBytes: 0 });
    vi.mocked(getZipImageCacheStats).mockReturnValue({ count: 0, sizeBytes: 0 });
    vi.mocked(getZipMaskCacheStats).mockReturnValue({ count: 0, sizeBytes: 0 });
    vi.mocked(getLocalImageStats).mockReturnValue({ count: 0, sizeBytes: 0 });
    vi.mocked(getVfsMediaCacheStats).mockReturnValue({
      images: { count: 0, sizeBytes: 0 },
      masks: { count: 0, sizeBytes: 0 },
    });
    vi.mocked(vfsMediaAdapter.hasImages).mockReturnValue(false);
    vi.mocked(vfsMediaAdapter.hasMasks).mockReturnValue(false);

    state = {
      sourceType: null,
      imageUrlBase: null,
      maskUrlBase: null,
      imageNameToUrl: null,
      loadedFiles: null,
      reconstruction: null,
      wasmReconstruction: null,
    };

    diagnostics = new DatasetDiagnostics(() => state, {
      getThumbnailCacheStats: vi.fn(() => ({ count: 0, loading: 0, pending: 0 })),
      getFrustumTextureCacheStats: vi.fn(() => frustumCacheStats(0)),
      getActiveZipStats: vi.fn(() => ({ fileSize: 0, imageCount: 0 })),
    });
  });

  it('returns cache stats without requiring dataset access APIs', () => {
    state.sourceType = 'zip';
    vi.mocked(getUrlImageCacheStats).mockReturnValue({ count: 10, sizeBytes: 1024 * 1024 });
    vi.mocked(getUrlMaskCacheStats).mockReturnValue({ count: 3, sizeBytes: 256 * 1024 });
    vi.mocked(getZipImageCacheStats).mockReturnValue({ count: 20, sizeBytes: 2 * 1024 * 1024 });
    vi.mocked(getZipMaskCacheStats).mockReturnValue({ count: 5, sizeBytes: 512 * 1024 });
    vi.mocked(getLocalImageStats).mockReturnValue({ count: 50, sizeBytes: 5 * 1024 * 1024 });

    const stats = diagnostics.getCacheStats();

    expect(stats.sourceType).toBe('zip');
    expect(stats.urlMasks.sizeFormatted).toBe('256 KB');
    expect(stats.zipImages.sizeFormatted).toBe('2.00 MB');
    expect(stats.total.count).toBe(88);
    expect(stats.total.sizeBytes).toBe(1024 * 1024 + 256 * 1024 + 2 * 1024 * 1024 + 512 * 1024 + 5 * 1024 * 1024);
  });

  it('separates file-backed totals from the cost of the resident preview', () => {
    const reconstruction = buildReconstruction({
      images: [buildImage({ numPoints2D: 4_000_000_000 })],
      globalStats: { totalPoints: 6_000_000_000, totalObservations: 3_000_000_000 },
    });
    const source = buildPagedSnapshot(reconstruction);
    state.reconstruction = reconstruction;
    state.wasmReconstruction = source;
    const stats = diagnostics.getMemoryStats();
    expect(stats.points3D).toMatchObject({ strategy: 'lazy', memoryType: 'js', memory: { count: 6_000_000_000, sizeBytes: 40 } });
    expect(stats.points2D).toMatchObject({ strategy: 'lazy', memory: { count: 4_000_000_000, sizeBytes: 0 } });
    expect(stats.matches).toMatchObject({ strategy: 'lazy', memory: { count: 3_000_000_000, sizeBytes: 0 } });
    expect(stats.totalWasm.sizeBytes).toBe(0);
    expect(stats.totalJs.sizeBytes).toBeLessThan(1024);
    source.dispose();
  });

  it('builds memory stats from reconstruction, source, and cache readers', () => {
    const reconstruction = buildDiagnosticsReconstruction();
    state.sourceType = 'local';
    state.loadedFiles = buildLoadedFiles();
    state.reconstruction = reconstruction;
    vi.mocked(getLocalImageStats).mockReturnValue({ count: 2, sizeBytes: 3000 });

    diagnostics = new DatasetDiagnostics(() => state, {
      getThumbnailCacheStats: vi.fn(() => ({ count: 2, loading: 0, pending: 0 })),
      getFrustumTextureCacheStats: vi.fn(() => frustumCacheStats(1)),
      getActiveZipStats: vi.fn(() => ({ fileSize: 0, imageCount: 0 })),
    });

    const stats = diagnostics.getMemoryStats();

    expect(stats.points3D.memory).toMatchObject({ count: 1, sizeBytes: 80 });
    expect(stats.points2D.memory).toMatchObject({ count: 5, sizeBytes: 80 });
    expect(stats.matches.memory).toMatchObject({ count: 9, sizeBytes: 108 });
    expect(stats.cameras.memory).toMatchObject({ count: 2, sizeBytes: 400 });
    expect(stats.imagePoses.memory).toMatchObject({ count: 2, sizeBytes: 400 });
    expect(stats.imageFiles.memory).toMatchObject({ count: 2, sizeBytes: 3000 });
    expect(stats.imageFiles.strategy).toBe('memory');
    expect(stats.imagesDecoded.memory).toMatchObject({ count: 3, sizeBytes: 215000 });
    expect(stats.rigs.memory).toMatchObject({ count: 1, sizeBytes: 8 });
    expect(stats.splats.memory).toMatchObject({ count: 1, sizeBytes: 9 });
    expect(stats.totalJs.sizeBytes).toBe(80 + 80 + 400 + 400 + 108 + 8 + 9);
  });

  it('includes VFS cache stats and delegates hasImages/hasMasks to vfsMediaAdapter', () => {
    state.sourceType = 'local';
    vi.mocked(getVfsMediaCacheStats).mockReturnValue({
      images: { count: 4, sizeBytes: 2048 },
      masks: { count: 2, sizeBytes: 512 },
    });
    vi.mocked(vfsMediaAdapter.hasImages).mockReturnValue(true);
    vi.mocked(vfsMediaAdapter.hasMasks).mockReturnValue(true);

    const cacheStats = diagnostics.getCacheStats();
    expect(cacheStats.vfsImages).toMatchObject({ count: 4, sizeBytes: 2048 });
    expect(cacheStats.vfsMasks).toMatchObject({ count: 2, sizeBytes: 512 });
    expect(cacheStats.total).toMatchObject({ count: 6, sizeBytes: 2560 });

    const memoryStats = diagnostics.getMemoryStats();
    expect(memoryStats.imageFiles.available).toBe(true);
    expect(memoryStats.imageFiles.memory).toMatchObject({ count: 4, sizeBytes: 2048 });
    expect(memoryStats.maskFiles.available).toBe(true);
    expect(memoryStats.maskFiles.memory).toMatchObject({ count: 2, sizeBytes: 512 });
  });
});

function buildDiagnosticsReconstruction(): Reconstruction {
  const cameras = [
    buildCamera({ cameraId: 1 }),
    buildCamera({ cameraId: 2 }),
  ];

  return buildReconstruction({
    cameras,
    images: [
      buildImage({
        imageId: 1,
        cameraId: 1,
        numPoints2D: 3,
      }),
      buildImage({
        imageId: 2,
        cameraId: 2,
        points2D: [buildPoint2D(), buildPoint2D()],
      }),
    ],
    points3D: [buildPoint3D()],
    globalStats: { totalObservations: 9 },
  });
}

function buildLoadedFiles(): LoadedFiles {
  return {
    rigsFile: new File(['rigs-bin'], 'rigs.bin'),
    splatFile: new File(['splat-bin'], 'scene.ply'),
    imageFiles: new Map([['image.jpg', new File(['image'], 'image.jpg')]]),
    hasMasks: false,
  };
}
