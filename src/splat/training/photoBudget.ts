import { hasMobileSceneBudget, sceneBudget } from '../../paging/policy';
import type { Image, Reconstruction } from '../../types/colmap';
import { supportsJpegDecode } from './trainingJpeg';

const WORKSTATION_CACHE_BYTES = 192 * 1024 * 1024;
const DECODE_SCRATCH_BYTES = 1024 ** 3;
export const MAX_GAUSSIANS = 1_850_000;
export const MOBILE_MAX_GAUSSIANS = 250_000;

export function modelMaxGaussians(mobile = hasMobileSceneBudget()): number {
  return mobile ? MOBILE_MAX_GAUSSIANS : MAX_GAUSSIANS;
}

/** Packed RGBA targets, shared by input sizing and the GPU upload cache. */
export function trainingPhotoBytes(): number {
  const { cacheBytes } = sceneBudget();
  return cacheBytes * (cacheBytes >= WORKSTATION_CACHE_BYTES ? 4 : 2);
}

/** Estimate from the bounded selection, without opening any photos or planning
 * lens maps. Only the worker can tell whether a particular JPEG can be scaled. */
export async function localPhotoWorkers(
  images: readonly Image[], cameras: Reconstruction['cameras'], maxPixels: number, maxImageSize: number,
): Promise<number> {
  if (images.length < 2 || sceneBudget().cacheBytes < WORKSTATION_CACHE_BYTES) return 1;
  const targetPixels = Math.min(maxPixels, maxImageSize ** 2);
  let largest = 0, largeJpegs = true;
  for (const { cameraId, name } of images) {
    const camera = cameras.get(cameraId);
    if (!camera) continue; // Report missing cameras in registration order.
    const pixels = camera.width * camera.height;
    if (pixels > largest) largest = pixels;
    largeJpegs &&= pixels >= 8 * targetPixels && camera.width % 2 === 0 && camera.height % 2 === 0
      && /\.jpe?g$/i.test(name);
  }

  // Charge a full native RGBA decode even if WebCodecs falls back, plus a
  // resize bitmap, canvas, readback and two-float lens map at working size.
  const scratch = 4 * largest + 20 * targetPixels;
  const rawThreads = globalThis.navigator?.hardwareConcurrency;
  const threads = Number.isFinite(rawThreads) && rawThreads > 0 ? rawThreads : 4;
  const slots = Math.max(1, Math.min(12, Math.floor(threads * 2 / 3), Math.floor(DECODE_SCRATCH_BYTES / scratch),
    Math.max(2, Math.ceil(images.length / 4))));
  const fallback = threads >= 16 ? 4 : 3;
  if (slots <= fallback || !largeJpegs) return Math.min(slots, fallback);
  return await supportsJpegDecode() ? slots : fallback;
}
