/**
 * Texture loading for camera frustum image planes.
 *
 * Strategy: Cache resized ImageBitmaps for image planes and create textures
 * on-demand. This avoids the expensive canvas -> PNG blob -> bitmap round trip
 * while keeping the GPU texture lifecycle separate from decoded bitmap storage.
 */

import * as THREE from 'three';
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { SIZE } from '../theme';
import {
  createFrustumTextureFromBitmap,
  getActiveFrustumTexture,
  getCachedFrustumBitmap,
  touchActiveFrustumTexture,
  type FrustumBitmapCache,
  type FrustumTextureCache,
} from './frustumTextureCache';
import {
  clearSelectedImageTextureCache,
  createSelectedImageTextureFromBitmap,
  getSelectedImageTexture,
  replaceSelectedImageTexture,
  retainSelectedImageTexture,
} from './selectedImageTextureCache';
import {
  createFrustumTextureResource,
  createSelectedImageTextureResource,
  getFrustumTextureCacheKey,
  getSelectedImageTextureCacheKey,
  type FrustumTextureResource,
  type SelectedImageTextureResource,
} from './frustumTextureResources';
import {
  createImageBitmapWithTimeout,
  resizeImageBitmapToMaxSizeWithTimeout,
} from '../utils/asyncImageDecode';
import { createFrustumCacheRetention } from './frustumCacheRetention';
import { createFrustumDecodeQueue, type FrustumDecodePriority } from './frustumDecodeQueue';

const FRUSTUM_BITMAP_DECODE_TIMEOUT = 3000;
let frustumBitmapCacheGeneration = 0;
const frustumTextureCacheListeners = new Set<() => void>();
const frustumBitmapLoads = new Map<string, {
  promise: Promise<ImageBitmap | null>;
  keepForSelection: boolean;
}>();
const fileResourceIds = new WeakMap<File, number>();
const prefetchedResourceKeys = new Map<string, string>();
let nextFileResourceId = 0;
function fileResourceKey(file: File | undefined, name: string): string {
  if (!file) return prefetchedResourceKeys.get(name) ?? `missing\n${name}`;
  let id = fileResourceIds.get(file);
  if (id === undefined) { id = ++nextFileResourceId; fileResourceIds.set(file, id); }
  return `${id}\n${name}`;
}

function notifyFrustumTextureCacheChanged(): void {
  for (const listener of frustumTextureCacheListeners) {
    listener();
  }
}

export function subscribeFrustumTextureCacheChanges(listener: () => void): () => void {
  frustumTextureCacheListeners.add(listener);
  return () => {
    frustumTextureCacheListeners.delete(listener);
  };
}

const bitmapCache: FrustumBitmapCache = new Map();
const activeTextures: FrustumTextureCache = new Map();
const retention = createFrustumCacheRetention(bitmapCache, activeTextures, undefined, key => {
  const name = key.slice(key.indexOf('\n') + 1);
  if (prefetchedResourceKeys.get(name) === key) prefetchedResourceKeys.delete(name);
});
const decodeQueue = createFrustumDecodeQueue();
let trimTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleRetentionTrim(): void {
  if (trimTimer !== undefined) return;
  trimTimer = setTimeout(() => {
    trimTimer = undefined;
    retention.trim();
  }, 0);
}

function getGeneration() {
  return frustumBitmapCacheGeneration;
}

export function useFrustumTextureGeneration(): number {
  return useSyncExternalStore(subscribeFrustumTextureCacheChanges, getGeneration, getGeneration);
}

export function hasFrustumBitmap(name: string): boolean {
  return bitmapCache.has(fileResourceKey(undefined, name));
}

function getCachedFrustumTexture(imageName: string): THREE.Texture | null {
  const existing = getActiveFrustumTexture(activeTextures, imageName);
  if (existing) return existing;

  const cachedBitmap = getCachedFrustumBitmap(bitmapCache, imageName);
  return cachedBitmap ? createTextureFromBitmap(cachedBitmap, imageName) : null;
}

export async function loadFrustumBitmapFromFile(
  imageFile: File,
  sourceImageName: string,
  priority: FrustumDecodePriority,
  signal?: AbortSignal,
): Promise<ImageBitmap | null> {
  if (signal?.aborted) return null;
  const imageName = fileResourceKey(imageFile, sourceImageName);
  const cached = getCachedFrustumBitmap(bitmapCache, imageName);
  if (cached) {
    if (prefetchedResourceKeys.get(sourceImageName) !== imageName) {
      prefetchedResourceKeys.set(sourceImageName, imageName);
      notifyFrustumTextureCacheChanged();
    }
    return cached;
  }

  const existingLoad = frustumBitmapLoads.get(imageName);
  if (existingLoad) {
    if (priority === 'selected') existingLoad.keepForSelection = true;
    decodeQueue.promote(imageName, priority);
    return existingLoad.promise;
  }

  // The decoder itself cannot be stopped. Invalidating its identity also
  // protects a replacement request for the same file after a clear or abort.
  const isCurrent = () => frustumBitmapLoads.get(imageName)?.promise === load;
  const cancel = () => {
    if (!isCurrent() || frustumBitmapLoads.get(imageName)?.keepForSelection) return;
    frustumBitmapLoads.delete(imageName);
    decodeQueue.cancel(imageName);
  };
  const load: Promise<ImageBitmap | null> = decodeQueue.run(imageName, priority, async () => {
    if (!isCurrent()) return null;
    const decoded = await createImageBitmapWithTimeout(imageFile, FRUSTUM_BITMAP_DECODE_TIMEOUT);
    if (!isCurrent()) {
      decoded.close();
      return null;
    }
    return resizeImageBitmapToMaxSizeWithTimeout(decoded, SIZE.frustumMaxSize, FRUSTUM_BITMAP_DECODE_TIMEOUT);
  }).then(bitmap => {
    if (!bitmap) return null;
    // A failed resize can return the original. Never admit full-size originals
    // into the preview budget; the selected-image path owns those separately.
    if (!isCurrent() || bitmap.width > SIZE.frustumMaxSize || bitmap.height > SIZE.frustumMaxSize) {
      bitmap.close();
      return null;
    }
    retention.storeBitmap(imageName, bitmap);
    prefetchedResourceKeys.set(sourceImageName, imageName);
    notifyFrustumTextureCacheChanged();
    scheduleRetentionTrim();
    return bitmap;
  }).finally(() => {
    signal?.removeEventListener('abort', cancel);
    if (isCurrent()) frustumBitmapLoads.delete(imageName);
  });

  frustumBitmapLoads.set(imageName, { promise: load, keepForSelection: priority === 'selected' });
  signal?.addEventListener('abort', cancel, { once: true });
  return load;
}

/**
 * Return a cached resized bitmap for image-plane texture creation.
 */
async function getOrLoadBitmap(_cacheKey: string, imageName: string): Promise<ImageBitmap | null> {
  return getCachedFrustumBitmap(bitmapCache, imageName);
}

/**
 * Create texture from ImageBitmap (synchronous, no async load delay).
 * Returns null if bitmap has invalid dimensions.
 */
function createTextureFromBitmap(bitmap: ImageBitmap, imageName: string): THREE.Texture | null {
  const existing = getActiveFrustumTexture(activeTextures, imageName);
  if (existing) return existing;
  const texture = createFrustumTextureFromBitmap(bitmap, imageName, activeTextures);
  if (texture) retention.noteTexture(imageName);
  scheduleRetentionTrim();
  return texture;
}

/**
 * Clear all cached textures.
 * Call this when loading a new reconstruction.
 */
export function clearFrustumTextureCache(): void {
  frustumBitmapCacheGeneration++;
  frustumBitmapLoads.clear();
  prefetchedResourceKeys.clear();
  decodeQueue.clear();

  // IMPORTANT: Dispose textures BEFORE closing bitmaps to prevent WebGL errors
  // When a texture has needsUpdate=true, Three.js will try to upload the bitmap data
  // on the next render. If we close the bitmap first, we get "source data detached" errors.

  retention.clear();

  // Clear high-res selected image texture
  clearSelectedImageTextureCache();

  // Leased old-generation resources retire only after mounted consumers detach.
  notifyFrustumTextureCacheChanged();
}

/**
 * Pause frustum texture processing (e.g., during camera movement).
 */
export function pauseFrustumTextureCache(): void {
  decodeQueue.pause();
}

/**
 * Resume frustum texture processing after pause.
 */
export function resumeFrustumTextureCache(): void {
  decodeQueue.resume();
}

/**
 * Get frustum texture cache statistics.
 * Returns counts for decoded images (in RAM) and active textures (in GPU).
 */
export function getFrustumTextureCacheStats(): {
  urlCache: { count: number; loading: number; pending: number };
  bitmaps: number;
  textures: number;
  retention: ReturnType<typeof retention.getStats>;
  decodeQueue: ReturnType<typeof decodeQueue.getStats>;
} {
  return {
    urlCache: {
      count: bitmapCache.size,
      loading: frustumBitmapLoads.size,
      pending: 0,
    },
    bitmaps: bitmapCache.size,
    textures: activeTextures.size,
    retention: retention.getStats(),
    decodeQueue: decodeQueue.getStats(),
  };
}

/**
 * Prioritize loading of a specific frustum texture.
 * Useful when user selects or navigates to an image.
 */
export async function prioritizeFrustumTexture(
  imageFile: File,
  sourceImageName: string
): Promise<THREE.Texture | null> {
  const imageName = fileResourceKey(imageFile, sourceImageName);
  const bitmap = await loadFrustumBitmapFromFile(imageFile, sourceImageName, 'selected');
  if (!bitmap || bitmapCache.get(imageName)?.bitmap !== bitmap) return null;

  // Check if texture already exists
  const existing = activeTextures.get(imageName);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing.texture;
  }

  return createTextureFromBitmap(bitmap, imageName);
}

/**
 * Hook to get a frustum texture with caching and optimization.
 *
 * Strategy:
 * 1. Cache resized ImageBitmaps for fast low-resolution image-plane display
 * 2. Keep active Three textures valid while mounted image planes may reference them
 *
 * @param imageFile - The image file to load
 * @param imageName - Unique identifier for caching
 * @param enabled - Whether to load the texture (e.g., showImagePlanes)
 * @returns The loaded texture or null
 */
export function useFrustumTexture(
  imageFile: File | undefined,
  sourceImageName: string,
  enabled: boolean,
  priority: 'selected' | 'visible' = 'visible',
): THREE.Texture | null {
  const cacheGeneration = useFrustumTextureGeneration();
  // The cache publishes one wake signal for the scene. React consumers only
  // need to rerender for their own bitmap, not every other plane's completion.
  const getBitmap = () => enabled
    ? bitmapCache.get(fileResourceKey(imageFile, sourceImageName))?.bitmap ?? null
    : null;
  const cachedBitmap = useSyncExternalStore(subscribeFrustumTextureCacheChanges, getBitmap, getBitmap);
  const imageName = fileResourceKey(imageFile, sourceImageName);

  useLayoutEffect(() => {
    if (!enabled) return;
    const release = retention.acquire(imageName);
    // React may run cleanup before the material update in this commit. Retire
    // only after that commit, so a pending upload never sees a closed bitmap.
    return () => { setTimeout(release, 0); };
  }, [enabled, imageName, cacheGeneration]);

  useEffect(() => {
    if (!enabled || !imageFile) return;
    if (getCachedFrustumBitmap(bitmapCache, imageName)) return;
    void loadFrustumBitmapFromFile(imageFile, sourceImageName, priority);
  }, [enabled, imageFile, imageName, sourceImageName, cacheGeneration, priority]);

  const cacheToken = cachedBitmap ? `bitmap:${cacheGeneration}:${imageName}` : null;
  const resourceRef = useRef<FrustumTextureResource | null>(null);
  resourceRef.current ??= createFrustumTextureResource({
    getCachedTexture: getCachedFrustumTexture,
    getOrLoadBitmap,
    createTextureFromBitmap,
  });
  const resource = resourceRef.current;
  const snapshot = useSyncExternalStore(
    resource.subscribe,
    resource.getSnapshot,
    resource.getSnapshot
  );
  const cacheKey = getFrustumTextureCacheKey(cacheToken, imageName, enabled);

  useEffect(() => {
    resource.sync({
      cachedUrl: cacheToken,
      enabled,
      imageName,
    });
    return () => resource.sync({ cachedUrl: null, enabled: false, imageName });
  }, [cacheToken, enabled, imageName, resource]);

  const texture = snapshot.cacheKey === cacheKey ? snapshot.texture : null;

  // Update lastUsed time when texture is accessed
  useEffect(() => {
    if (texture && imageName) {
      touchActiveFrustumTexture(activeTextures, imageName);
    }
  }, [texture, imageName]);

  return texture;
}

/**
 * Hook to get a high-resolution texture for the selected image.
 * Loads directly from the original file without downscaling.
 * Only one high-res texture exists at a time (the selected image).
 *
 * @param imageFile - The original image file
 * @param imageName - Unique identifier
 * @param isSelected - Whether this image is currently selected
 * @returns High-res texture if selected, null otherwise
 */
export function useSelectedImageTexture(
  imageFile: File | undefined,
  sourceImageName: string,
  isSelected: boolean,
  delayMs = 0
): THREE.Texture | null {
  const imageName = fileResourceKey(imageFile, sourceImageName);
  const cacheGeneration = useFrustumTextureGeneration();
  const resourceRef = useRef<SelectedImageTextureResource | null>(null);
  resourceRef.current ??= createSelectedImageTextureResource({
    getCachedTexture: getSelectedImageTexture,
    clearTextureCache: clearSelectedImageTextureCache,
    createBitmap: async (file, isCurrent) => {
      const bitmap = await decodeQueue.run(`selected:${fileResourceKey(file, '')}`, 'selected', async () => {
        if (!isCurrent()) return null;
        return createImageBitmapWithTimeout(file, FRUSTUM_BITMAP_DECODE_TIMEOUT);
      });
      if (!bitmap) throw new Error('Selected image decode cancelled or failed');
      return bitmap;
    },
    createTextureFromBitmap: createSelectedImageTextureFromBitmap,
    replaceTexture: replaceSelectedImageTexture,
  });
  const resource = resourceRef.current;
  const snapshot = useSyncExternalStore(
    resource.subscribe,
    resource.getSnapshot,
    resource.getSnapshot
  );
  const cacheKey = getSelectedImageTextureCacheKey(imageFile, imageName, isSelected);

  useEffect(() => () => resource.cancel(), [resource, imageName, isSelected, cacheGeneration]);

  useEffect(() => {
    if (!isSelected || !imageFile) {
      resource.sync({
        imageFile,
        imageName,
        isSelected: false,
      });
      return;
    }

    if (delayMs <= 0 || getSelectedImageTexture(imageName)) {
      resource.sync({
        imageFile,
        imageName,
        isSelected,
      });
      return;
    }

    resource.sync({
      imageFile: undefined,
      imageName,
      isSelected: false,
    });

    const timeoutId = setTimeout(() => {
      resource.sync({
        imageFile,
        imageName,
        isSelected,
      });
    }, delayMs);

    return () => {
      clearTimeout(timeoutId);
      resource.cancel();
    };
  }, [delayMs, imageFile, imageName, isSelected, resource, cacheGeneration]);

  const texture = snapshot.cacheKey === cacheKey ? snapshot.texture : null;
  useLayoutEffect(() => {
    if (!texture) return;
    const release = retainSelectedImageTexture(texture);
    return () => { setTimeout(release, 0); };
  }, [texture]);
  return texture;
}

/**
 * Clear the high-resolution selected image texture.
 * Call this when loading a new reconstruction.
 */
export function clearSelectedImageTexture(): void {
  clearSelectedImageTextureCache();
}
