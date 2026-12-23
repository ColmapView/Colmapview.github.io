/**
 * Thumbnail loading for gallery images.
 *
 * Uses the generic async image cache with blob URL output.
 */

import { createImageCache } from './useAsyncImageCache';
import { isOffscreenCanvas } from '../utils/canvasTypeGuards';

const THUMBNAIL_SIZE = 256;
const DEFAULT_THUMBNAIL_CACHE_MAX_BYTES = 64 * 1024 * 1024;
const thumbnailBlobSizes = new Map<string, number>();

/**
 * Process canvas to blob URL for thumbnails.
 */
async function canvasToBlobUrl(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<string | null> {
  return new Promise((resolve) => {
    const finish = (blob: Blob | null) => {
      if (!blob) {
        resolve(null);
        return;
      }
      const url = URL.createObjectURL(blob);
      thumbnailBlobSizes.set(url, blob.size);
      resolve(url);
    };
    if (isOffscreenCanvas(canvas)) {
      canvas.convertToBlob({ type: 'image/jpeg', quality: 0.75 }).then(finish).catch(() => {
        resolve(null);
      });
    } else {
      canvas.toBlob(finish, 'image/jpeg', 0.75);
    }
  });
}

// Create the thumbnail cache instance
const thumbnailCache = createImageCache<string>({
  maxSize: THUMBNAIL_SIZE,
  processCanvas: canvasToBlobUrl,
  dispose: (url) => {
    thumbnailBlobSizes.delete(url);
    URL.revokeObjectURL(url);
  },
  idleTimeout: 100,
  idleFallback: 16,
  maxBytes: DEFAULT_THUMBNAIL_CACHE_MAX_BYTES,
  estimateSize: (url) => thumbnailBlobSizes.get(url) ?? 0,
});

/**
 * Clear all cached thumbnails.
 * Call this when loading a new reconstruction.
 */
export function clearThumbnailCache(): void {
  thumbnailCache.clear();
  thumbnailBlobSizes.clear();
}

/**
 * Pause thumbnail processing (e.g., during scroll).
 */
export function pauseThumbnailCache(): void {
  thumbnailCache.pause();
}

/**
 * Resume thumbnail processing after pause.
 */
export function resumeThumbnailCache(): void {
  thumbnailCache.resume();
}

/**
 * Get a cached thumbnail URL synchronously if available.
 * Returns null if not cached.
 */
export function getCachedThumbnailUrl(imageName: string): string | null {
  return thumbnailCache.getCached(imageName);
}

/**
 * Get thumbnail cache statistics.
 */
export function getThumbnailCacheStats(): { count: number; loading: number; pending: number } {
  return thumbnailCache.getStats();
}

/**
 * Prefetch thumbnails for a list of images.
 */
export function prefetchThumbnails(
  images: Array<{ file: File; name: string }>,
  onProgress?: (progress: number) => void
): Promise<void> {
  return thumbnailCache.prefetch(images, onProgress);
}

/**
 * Hook to get a thumbnail URL with caching and optimization.
 *
 * @param imageFile - The image file to load
 * @param imageName - Unique identifier for caching
 * @param enabled - Whether to load the thumbnail
 * @param options.retainCached - Keep an existing thumbnail visible while new loads are paused
 * @returns The thumbnail URL or null
 */
export function useThumbnail(
  imageFile: File | undefined,
  imageName: string,
  enabled: boolean,
  { retainCached = false }: { retainCached?: boolean } = {}
): string | null {
  const cached = retainCached && thumbnailCache.getCached(imageName) !== null;
  return thumbnailCache.useCache(imageFile, imageName, enabled || cached);
}
