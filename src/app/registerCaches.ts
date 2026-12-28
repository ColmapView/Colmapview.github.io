/**
 * Register all caches with the CacheManager.
 *
 * This file centralizes cache registration to ensure:
 * 1. All caches are registered in one place
 * 2. Dependencies and priorities are documented
 * 3. New caches can be easily added
 * 4. Stats functions are provided for memory display
 *
 * Call registerAllCaches() once at app startup (in main.tsx).
 */

import { CacheManager, CacheDisposalPriority } from '../cache/CacheManager';

// Cache clear and stats functions
import { clearFrustumTextureCache, getFrustumTextureCacheStats } from '../hooks/useFrustumTexture';
import { clearThumbnailCache, getThumbnailCacheStats } from '../hooks/useThumbnail';
import { clearMaskedThumbnailCache, getMaskedThumbnailCacheStats } from '../hooks/useMaskedThumbnail';
import { clearSharedDecodeCache } from '../hooks/useAsyncImageCache';
import {
  clearZipCache,
  getZipImageCacheStats,
  getZipMaskCacheStats,
  removeZipMaskCacheEntries,
} from '../dataset/media/zipImageFiles';
import {
  clearUrlImageCache,
  clearUrlMaskCache,
  getUrlImageCacheStats,
  getUrlMaskCacheStats,
} from '../dataset/media/urlImageFiles';
import { appLogger } from '../utils/logger';
import { getActiveZipStats } from '../archive/zipArchiveState';
import { clearVfsMediaCaches, evictVfsMediaEntries, getVfsMediaCacheStats } from '../dataset/vfsMediaAdapter';
import { resolveDatasetViewerSettings } from '../config/datasetViewerSettings';
import { registerMediaEvictionHandler, registerZipMaskEvictionHandler } from '../utils/mediaEvictionRegistry';
import { registerDatasetViewerSettingsResolver } from '../utils/viewerSettingsResolverRegistry';
import { registerBucketLayoutDiscoverer } from '../utils/bucketDiscoveryRegistry';
import { registerSessionCacheClearer } from '../utils/cacheResetRegistry';
import { registerDatasetRequestProvider } from '../utils/fetchDatasetResource';
import { fetchBucketDatasetRequest } from '../features/bucketStorage/connection';
import { discoverBucketFolderLayout } from '../features/bucketStorage/discovery';
import { fetchHuggingFaceDatasetRequest } from '../features/shared/datasetAccess';
import { classifyPagedSplat } from '../splat/loaders/pagedSplat';
import { registerPagedSplatClassifier } from '../utils/splatPagingPolicy';

// Zustand stores
import { resetSceneDomainStores } from '../store/stores/resetSceneDomainStores';
import { useReconstructionStore } from '../store/stores/reconstructionStore';

let registered = false;

/**
 * Register all caches with the CacheManager.
 * Safe to call multiple times (only registers once).
 */
export function registerAllCaches(): void {
  if (registered) {
    return;
  }
  registered = true;

  // ========================================================================
  // Priority 0: THREE.Texture objects (must dispose first)
  // ========================================================================

  CacheManager.register({
    name: 'frustumTextures',
    label: 'Frustum Textures',
    priority: CacheDisposalPriority.TEXTURE,
    clear: clearFrustumTextureCache,
    getStats: () => {
      const stats = getFrustumTextureCacheStats();
      // Estimate from actual texture dimensions and mipmap policy.
      return {
        count: stats.textures,
        sizeBytes: stats.retention.textureBytes,
        pinnedBytes: stats.retention.pinnedTextureBytes,
      };
    },
    strategy: 'lazy',
    memoryType: 'js',
    showInStats: true,
  });

  CacheManager.register({
    name: 'frustumBitmaps',
    label: 'Decoded Bitmaps',
    priority: CacheDisposalPriority.BITMAP,
    clear: () => {}, // Cleared with frustumTextures
    getStats: () => {
      const stats = getFrustumTextureCacheStats();
      return {
        count: stats.bitmaps,
        sizeBytes: stats.retention.bitmapBytes,
        pinnedBytes: stats.retention.pinnedBitmapBytes,
      };
    },
    strategy: 'lazy',
    memoryType: 'js',
    showInStats: true,
  });

  // ========================================================================
  // Priority 20: Blob URLs (revoke after textures release references)
  // Note: thumbnailCache creates blob URLs from decoded images
  // ========================================================================

  CacheManager.register({
    name: 'thumbnails',
    label: 'Thumbnails',
    priority: CacheDisposalPriority.BLOB_URL,
    clear: clearThumbnailCache,
    getStats: () => {
      const stats = getThumbnailCacheStats();
      // Thumbnails: ~75KB each (256px JPEG blob)
      return {
        count: stats.count,
        sizeBytes: stats.count * 75000,
      };
    },
    strategy: 'lazy',
    memoryType: 'js',
    showInStats: true,
  });

  CacheManager.register({
    name: 'maskedThumbnails',
    label: 'Masked Thumbnails',
    priority: CacheDisposalPriority.BLOB_URL,
    clear: clearMaskedThumbnailCache,
    getStats: () => {
      const stats = getMaskedThumbnailCacheStats();
      return {
        count: stats.count,
        sizeBytes: stats.sizeBytes,
      };
    },
    strategy: 'lazy',
    memoryType: 'js',
    showInStats: true,
  });

  // ========================================================================
  // Priority 30: Simple file/Map caches
  // ========================================================================

  CacheManager.register({
    name: 'sharedDecode',
    label: 'Shared Decode',
    priority: CacheDisposalPriority.FILE_CACHE,
    clear: clearSharedDecodeCache,
  });

  CacheManager.register({
    name: 'urlImages',
    label: 'URL Images',
    priority: CacheDisposalPriority.FILE_CACHE,
    clear: clearUrlImageCache,
    getStats: getUrlImageCacheStats,
    strategy: 'lazy',
    memoryType: 'js',
    showInStats: true,
  });

  CacheManager.register({
    name: 'videoFrames', label: 'Video Frames', priority: CacheDisposalPriority.FILE_CACHE,
    clear: () => useReconstructionStore.getState().loadedFiles?.videoFrames?.clear(),
    getStats: () => useReconstructionStore.getState().loadedFiles?.videoFrames?.getStats() ?? { count: 0, sizeBytes: 0 },
    strategy: 'lazy', memoryType: 'js', showInStats: true,
  });

  CacheManager.register({
    name: 'urlMasks',
    label: 'URL Masks',
    priority: CacheDisposalPriority.FILE_CACHE,
    clear: clearUrlMaskCache,
    getStats: getUrlMaskCacheStats,
    strategy: 'lazy',
    memoryType: 'js',
    showInStats: true,
  });

  CacheManager.register({
    name: 'zipImages',
    label: 'ZIP Images',
    priority: CacheDisposalPriority.FILE_CACHE,
    clear: () => {}, // Cleared with zipCache
    getStats: getZipImageCacheStats,
    strategy: 'lazy',
    memoryType: 'js',
    showInStats: true,
  });

  CacheManager.register({
    name: 'zipMasks',
    label: 'ZIP Masks',
    priority: CacheDisposalPriority.FILE_CACHE,
    clear: () => {}, // Cleared with zipCache
    getStats: getZipMaskCacheStats,
    strategy: 'lazy',
    memoryType: 'js',
    showInStats: true,
  });

  CacheManager.register({
    name: 'vfsImages',
    label: 'VFS Images',
    priority: CacheDisposalPriority.FILE_CACHE,
    clear: clearVfsMediaCaches,
    getStats: () => getVfsMediaCacheStats().images,
    strategy: 'lazy',
    memoryType: 'js',
    showInStats: true,
  });

  CacheManager.register({
    name: 'vfsMasks',
    label: 'VFS Masks',
    priority: CacheDisposalPriority.FILE_CACHE,
    clear: () => {}, // Cleared with vfsImages
    getStats: () => getVfsMediaCacheStats().masks,
    strategy: 'lazy',
    memoryType: 'js',
    showInStats: true,
  });

  // ========================================================================
  // Priority 40: Zustand store resets (no stats - internal state)
  // ========================================================================

  CacheManager.register({
    name: 'sceneDomainStores',
    label: 'Scene Domain Stores',
    priority: CacheDisposalPriority.STORE_STATE,
    clear: () => {
      resetSceneDomainStores();
    },
  });

  // ========================================================================
  // Priority 50: ZIP archive (last, allows garbage collection)
  // ========================================================================

  CacheManager.register({
    name: 'zipCache',
    label: 'ZIP Archive',
    priority: CacheDisposalPriority.ARCHIVE,
    clear: clearZipCache,
    getStats: () => {
      const stats = getActiveZipStats();
      return {
        count: stats.imageCount,
        sizeBytes: stats.fileSize,
      };
    },
    strategy: 'memory',
    memoryType: 'js',
    showInStats: true,
  });

  registerMediaEvictionHandler(evictVfsMediaEntries);
  registerZipMaskEvictionHandler(removeZipMaskCacheEntries);
  registerDatasetViewerSettingsResolver(resolveDatasetViewerSettings);
  registerBucketLayoutDiscoverer(discoverBucketFolderLayout);
  registerDatasetRequestProvider('bucket', 10, fetchBucketDatasetRequest);
  registerDatasetRequestProvider('huggingface', 20, fetchHuggingFaceDatasetRequest);
  registerSessionCacheClearer(options => CacheManager.clearAll(options ?? {}));
  registerPagedSplatClassifier(classifyPagedSplat);

  appLogger.info(`[CacheManager] Registered ${CacheManager.getRegisteredNames().length} caches`);
}

/**
 * Reset registration state (for testing).
 */
export function resetCacheRegistration(): void {
  registered = false;
  CacheManager.reset();
}
