import type { SfmFeatureRecord, SfmPairingMode } from './types';

export const SIFT_DESC_LEN = 128;
export const SIFT_KP_STRIDE = 5;
export const SIFT_FLAT_STRIDE = SIFT_KP_STRIDE + SIFT_DESC_LEN;
export const SIFT_U8_SCALE = 512;

export type SfmResolvedPairStrategy = 'exhaustive' | 'sequential' | 'preselect' | 'retrieval';

export interface DetectScaleResult {
  readonly targetWidth: number;
  readonly targetHeight: number;
  readonly scale: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

export interface ParseSiftFlatBufferOptions {
  readonly width: number;
  readonly height: number;
  readonly detectScale: number;
  readonly detectScaleX?: number;
  readonly detectScaleY?: number;
  readonly rgba?: Uint8ClampedArray | Uint8Array;
  readonly rgbaWidth?: number;
  readonly rgbaHeight?: number;
  readonly maskLut?: Uint8Array | null;
  readonly maskWidth?: number;
  readonly maskHeight?: number;
}

export interface PairStrategyImageLike {
  readonly kind?: string;
  readonly mediaKind?: string;
  readonly source?: string;
  readonly lat?: number | null;
  readonly lon?: number | null;
  readonly gps?: {
    readonly lat?: number | null;
    readonly lon?: number | null;
  } | null;
}

export interface SfmKeypointSet {
  readonly n: number;
  readonly xy: Float64Array;
  readonly scale: Float32Array | null;
  readonly rgb: Uint8Array | null;
  readonly hasColor: Uint8Array | null;
}

/**
 * Center-aligned coordinate back-mapping from detection pixels to native pixels.
 * Pixel center `c` at detection scale `s` corresponds to native pixel `((c + 0.5) / s) - 0.5`.
 */
export function backMapCenterAligned(coord: number, scale: number): number {
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return ((coord + 0.5) / safeScale) - 0.5;
}

/**
 * Compute target raster dimensions and uniform downscale factor for SIFT detection.
 * Never upscales; returns `scale = 1` when `maxImageSize <= 0` or already within limit.
 */
export function computeDetectScale(width: number, height: number, maxImageSize: number): DetectScaleResult {
  const safeW = Math.max(0, Math.round(width));
  const safeH = Math.max(0, Math.round(height));
  if (safeW === 0 || safeH === 0) {
    return { targetWidth: safeW, targetHeight: safeH, scale: 1, scaleX: 1, scaleY: 1 };
  }
  const longSide = Math.max(safeW, safeH);
  if (!(maxImageSize > 0) || longSide <= maxImageSize) {
    return { targetWidth: safeW, targetHeight: safeH, scale: 1, scaleX: 1, scaleY: 1 };
  }
  const scale = maxImageSize / longSide;
  const targetWidth = Math.max(1, Math.round(safeW * scale));
  const targetHeight = Math.max(1, Math.round(safeH * scale));
  return {
    targetWidth,
    targetHeight,
    scale: Math.min(targetWidth / safeW, targetHeight / safeH),
    scaleX: targetWidth / safeW,
    scaleY: targetHeight / safeH,
  };
}

/**
 * Convert a single SIFT L2 descriptor row into COLMAP-compatible uint8 RootSIFT:
 * L1-normalize -> element-wise sqrt -> round(v * 512) clamped to [0, 255].
 */
export function rootSiftRowToU8(
  flat: Float32Array,
  descOffset: number,
  out: Uint8Array,
  outOffset: number,
  dim: number = SIFT_DESC_LEN,
): void {
  const lim = dim & ~3;
  let j = 0;
  let l1 = 0;
  for (; j < lim; j += 4) {
    const o = descOffset + j;
    const v0 = flat[o];
    const v1 = flat[o + 1];
    const v2 = flat[o + 2];
    const v3 = flat[o + 3];
    l1 += v0 < 0 ? -v0 : v0;
    l1 += v1 < 0 ? -v1 : v1;
    l1 += v2 < 0 ? -v2 : v2;
    l1 += v3 < 0 ? -v3 : v3;
  }
  for (; j < dim; j++) {
    const v = flat[descOffset + j];
    l1 += v < 0 ? -v : v;
  }
  if (!(l1 > 0)) {
    return;
  }
  const inv = 1 / l1;
  j = 0;
  for (; j < lim; j += 4) {
    const o = descOffset + j;
    const d = outOffset + j;
    const v0 = flat[o];
    const v1 = flat[o + 1];
    const v2 = flat[o + 2];
    const v3 = flat[o + 3];
    const q0 = (Math.sqrt((v0 < 0 ? -v0 : v0) * inv) * SIFT_U8_SCALE + 0.5) | 0;
    const q1 = (Math.sqrt((v1 < 0 ? -v1 : v1) * inv) * SIFT_U8_SCALE + 0.5) | 0;
    const q2 = (Math.sqrt((v2 < 0 ? -v2 : v2) * inv) * SIFT_U8_SCALE + 0.5) | 0;
    const q3 = (Math.sqrt((v3 < 0 ? -v3 : v3) * inv) * SIFT_U8_SCALE + 0.5) | 0;
    out[d] = q0 <= 0 ? 0 : q0 >= 255 ? 255 : q0;
    out[d + 1] = q1 <= 0 ? 0 : q1 >= 255 ? 255 : q1;
    out[d + 2] = q2 <= 0 ? 0 : q2 >= 255 ? 255 : q2;
    out[d + 3] = q3 <= 0 ? 0 : q3 >= 255 ? 255 : q3;
  }
  for (; j < dim; j++) {
    const v = flat[descOffset + j];
    const q = (Math.sqrt((v < 0 ? -v : v) * inv) * SIFT_U8_SCALE + 0.5) | 0;
    out[outOffset + j] = q <= 0 ? 0 : q >= 255 ? 255 : q;
  }
}

/**
 * Parse WebSfM's flat SIFT detection buffer into a compact `SfmFeatureRecord`.
 * Skips the two trailing sentinel floats (`rawFound`, `suppressed`), back-maps
 * coordinates with center-aligned scaling, drops keypoints where `maskLut === 1`,
 * samples RGB from the detection RGBA raster, and encodes descriptors as uint8 RootSIFT.
 */
export function parseSiftFlatBuffer(
  flat: Float32Array,
  options: ParseSiftFlatBufferOptions,
): SfmFeatureRecord {
  const {
    width,
    height,
    detectScale,
    detectScaleX,
    detectScaleY,
    rgba,
    rgbaWidth = 0,
    rgbaHeight = 0,
    maskLut = null,
    maskWidth,
    maskHeight,
  } = options;
  const safeScale = Number.isFinite(detectScale) && detectScale > 0 ? detectScale : 1;
  const safeScaleX =
    detectScaleX !== undefined && Number.isFinite(detectScaleX) && detectScaleX > 0
      ? detectScaleX
      : safeScale;
  const safeScaleY =
    detectScaleY !== undefined && Number.isFinite(detectScaleY) && detectScaleY > 0
      ? detectScaleY
      : safeScale;
  const geomScale = Math.sqrt(safeScaleX * safeScaleY);
  const kept = Math.max(0, Math.floor((flat.length - 2) / SIFT_FLAT_STRIDE));

  if (kept === 0) {
    return {
      width,
      height,
      detectScale: safeScale,
      count: 0,
      xyScaleRespAngle: new Float32Array(0),
      rgb: new Uint8Array(0),
      descriptorsU8: new Uint8Array(0),
    };
  }

  const xyScratch = new Float32Array(kept * SIFT_KP_STRIDE);
  const rgbScratch = new Uint8Array(kept * 3);
  const descScratch = new Uint8Array(kept * SIFT_DESC_LEN);

  const effMaskW = maskWidth ?? width;
  const effMaskH = maskHeight ?? height;
  const hasMask = maskLut !== null && effMaskW > 0 && effMaskH > 0 && maskLut.length >= effMaskW * effMaskH;
  const maskAtDetectionRes =
    hasMask && rgbaWidth > 0 && rgbaHeight > 0 && effMaskW === rgbaWidth && effMaskH === rgbaHeight;
  const hasRgba =
    rgba !== undefined &&
    rgbaWidth > 0 &&
    rgbaHeight > 0 &&
    rgba.length >= rgbaWidth * rgbaHeight * 4;

  let outCount = 0;
  for (let i = 0; i < kept; i++) {
    const base = i * SIFT_FLAT_STRIDE;
    const rawX = flat[base];
    const rawY = flat[base + 1];
    const rawScale = flat[base + 2];
    const response = flat[base + 3];
    const angle = flat[base + 4];

    const nativeX = backMapCenterAligned(rawX, safeScaleX);
    const nativeY = backMapCenterAligned(rawY, safeScaleY);
    const nativeScale = rawScale / geomScale;

    if (hasMask) {
      let mx: number;
      let my: number;
      if (maskAtDetectionRes) {
        mx = Math.max(0, Math.min(effMaskW - 1, Math.round(rawX)));
        my = Math.max(0, Math.min(effMaskH - 1, Math.round(rawY)));
      } else if (effMaskW === width && effMaskH === height) {
        mx = Math.max(0, Math.min(width - 1, Math.round(nativeX)));
        my = Math.max(0, Math.min(height - 1, Math.round(nativeY)));
      } else {
        mx = Math.max(0, Math.min(effMaskW - 1, Math.round(((nativeX + 0.5) * effMaskW) / width - 0.5)));
        my = Math.max(0, Math.min(effMaskH - 1, Math.round(((nativeY + 0.5) * effMaskH) / height - 0.5)));
      }
      if (maskLut[my * effMaskW + mx] === 1) {
        continue;
      }
    }

    const kpOut = outCount * SIFT_KP_STRIDE;
    xyScratch[kpOut] = nativeX;
    xyScratch[kpOut + 1] = nativeY;
    xyScratch[kpOut + 2] = nativeScale;
    xyScratch[kpOut + 3] = response;
    xyScratch[kpOut + 4] = angle;

    const rgbOut = outCount * 3;
    if (hasRgba) {
      const sx = Math.max(0, Math.min(rgbaWidth - 1, Math.round(rawX)));
      const sy = Math.max(0, Math.min(rgbaHeight - 1, Math.round(rawY)));
      const px = (sy * rgbaWidth + sx) * 4;
      rgbScratch[rgbOut] = rgba[px];
      rgbScratch[rgbOut + 1] = rgba[px + 1];
      rgbScratch[rgbOut + 2] = rgba[px + 2];
    }

    rootSiftRowToU8(flat, base + SIFT_KP_STRIDE, descScratch, outCount * SIFT_DESC_LEN, SIFT_DESC_LEN);
    outCount++;
  }

  if (outCount === kept) {
    return {
      width,
      height,
      detectScale: safeScale,
      count: outCount,
      xyScaleRespAngle: xyScratch,
      rgb: rgbScratch,
      descriptorsU8: descScratch,
    };
  }

  return {
    width,
    height,
    detectScale: safeScale,
    count: outCount,
    xyScaleRespAngle: xyScratch.slice(0, outCount * SIFT_KP_STRIDE),
    rgb: rgbScratch.slice(0, outCount * 3),
    descriptorsU8: descScratch.slice(0, outCount * SIFT_DESC_LEN),
  };
}

function isVideoFrame(image: PairStrategyImageLike): boolean {
  return (
    image.kind === 'video-frame' ||
    image.mediaKind === 'video-frame' ||
    image.source === 'video-frame'
  );
}

function hasGpsCoords(image: PairStrategyImageLike): boolean {
  const lat = image.lat ?? image.gps?.lat;
  const lon = image.lon ?? image.gps?.lon;
  return typeof lat === 'number' && Number.isFinite(lat) && typeof lon === 'number' && Number.isFinite(lon);
}

/**
 * Resolve pairing mode into a concrete pair-selection strategy.
 * For `'auto'`:
 * - `n <= 30` -> `'exhaustive'`
 * - majority video frames -> `'sequential'`
 * - majority with GPS lat/lon -> `'preselect'`
 * - otherwise -> `'retrieval'`
 */
export function planPairStrategy(
  images: readonly PairStrategyImageLike[],
  mode: SfmPairingMode,
): SfmResolvedPairStrategy {
  if (mode !== 'auto') {
    return mode;
  }
  const n = images.length;
  if (n <= 30) {
    return 'exhaustive';
  }
  let videoCount = 0;
  let gpsCount = 0;
  for (const img of images) {
    if (isVideoFrame(img)) videoCount++;
    if (hasGpsCoords(img)) gpsCount++;
  }
  if (videoCount * 2 > n) {
    return 'sequential';
  }
  if (gpsCount * 2 > n) {
    return 'preselect';
  }
  return 'retrieval';
}

/** Canonical sorted pair key matching upstream WebSfM (`idA--idB`). */
export function pairKeySorted(idA: string, idB: string): string {
  return idA < idB ? `${idA}--${idB}` : `${idB}--${idA}`;
}

/** Convert an `SfmFeatureRecord` to WebSfM's typed `KeypointSet` shape without per-keypoint objects. */
export function featureRecordToKeypointSet(record: SfmFeatureRecord): SfmKeypointSet {
  const n = record.count;
  const xy = new Float64Array(n * 2);
  const scale = n > 0 ? new Float32Array(n) : null;
  for (let i = 0; i < n; i++) {
    const o = i * SIFT_KP_STRIDE;
    xy[i * 2] = record.xyScaleRespAngle[o];
    xy[i * 2 + 1] = record.xyScaleRespAngle[o + 1];
    if (scale) {
      scale[i] = record.xyScaleRespAngle[o + 2];
    }
  }
  const hasRgb = n > 0 && record.rgb.length === n * 3;
  return {
    n,
    xy,
    scale,
    rgb: hasRgb ? record.rgb : null,
    hasColor: hasRgb ? new Uint8Array(n).fill(1) : null,
  };
}

/**
 * Deterministic stratified sampling without replacement of uint8 RootSIFT rows,
 * widening directly into a `Float32Array` (`byte / 512`) with zero intermediate
 * `Uint8Array` allocation. Shared by `detect.worker.ts` (in-flight sampling) and
 * `reconstruct.ts` (cache-hit fallback) so codebook inputs are bit-identical.
 */
export function sampleImageRowsU8(
  descU8: Uint8Array,
  dim: number,
  maxSamples: number,
  seed: number,
  imageIndex: number,
): Float32Array {
  const rows = Math.floor(descU8.length / dim);
  if (rows === 0 || maxSamples <= 0) return new Float32Array(0);
  const take = Math.min(rows, maxSamples);
  const out = new Float32Array(take * dim);
  const inv = 1 / SIFT_U8_SCALE;
  if (take === rows) {
    const total = rows * dim;
    for (let k = 0; k < total; k++) {
      out[k] = descU8[k] * inv;
    }
    return out;
  }
  let state = (seed ^ Math.imul(imageIndex + 1, 0x9e3779b1)) >>> 0;
  for (let i = 0; i < take; i++) {
    const lo = Math.floor((i * rows) / take);
    const hi = Math.floor(((i + 1) * rows) / take);
    const span = Math.max(1, hi - lo);
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const row = lo + (state % span);
    const srcOff = row * dim;
    const dstOff = i * dim;
    for (let d = 0; d < dim; d++) {
      out[dstOff + d] = descU8[srcOff + d] * inv;
    }
  }
  return out;
}
