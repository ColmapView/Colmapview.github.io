import { parseCamerasBinary, parseCamerasText } from '../../parsers/cameras';
import { parseImagesBinary, parseImagesText } from '../../parsers/images';
import { parsePoints3DBinary, parsePoints3DText } from '../../parsers/points3d';
import type { SfmSessionLayer } from '../../store/core/sceneLayers';
import {
  UNMATCHED_POINT3D_ID,
  type Camera,
  type CameraId,
  type Image,
  type ImageId,
  type LoadedFiles,
  type Point2D,
  type Point3D,
  type Point3DId,
  type Reconstruction,
  type TrackElement,
} from '../../types/colmap';
import { readBlobArrayBuffer, throwIfAborted } from '../../vfs/opfsIo';
import { joinVfsPath } from '../../vfs/paths';
import type { VfsPath, WritableVfsOverlay } from '../../vfs/types';
import { createSfmCache } from '../cache';
import { computeDetectFingerprint } from '../settings';
import type { SfmPairMatchRecord } from '../types';
import type { KeystoneDatasetInput } from './types';

/** Structural subset of `WasmReconstructionWrapper` / `ReconstructionSnapshot` used for fallback hydration. */
export interface KeystoneWasmReconstructionLike {
  buildPoints3DMap?(): Map<Point3DId, Point3D>;
  getImagePoints2DArray?(imageId: ImageId): Point2D[];
  observations?(imageIds: ImageId[], signal?: AbortSignal): Promise<Map<ImageId, Point2D[]>>;
  readonly precisePositions?: Float64Array;
  getPositions?(): Float32Array | null;
  getColors?(): Float32Array | null;
  getErrors?(): Float32Array | null;
  getPoint3DIds?(): BigUint64Array | null;
}

export interface HydrateKeystoneDatasetParams {
  readonly reconstruction: Reconstruction;
  readonly wasmReconstruction?: KeystoneWasmReconstructionLike | null;
  readonly loadedFiles?: LoadedFiles | null;
  readonly overlay?: WritableVfsOverlay | null;
  readonly sfmSessionLayer?: SfmSessionLayer | null;
  readonly signal?: AbortSignal;
}

const DEFAULT_SFM_OUTPUT_PREFIX = 'sfm/sparse' as VfsPath;

function hasPopulatedImages(images: ReadonlyMap<ImageId, Image>): boolean {
  for (const img of images.values()) {
    if (img.points2D.length > 0) return true;
  }
  return false;
}

function isTextFile(file: File | Blob): boolean {
  if ('name' in file && typeof file.name === 'string') {
    return file.name.toLowerCase().endsWith('.txt');
  }
  return false;
}

async function readOverlayModelFile(
  overlay: WritableVfsOverlay,
  prefix: VfsPath,
  stem: 'cameras' | 'images' | 'points3D',
  signal?: AbortSignal,
): Promise<{ readonly file: File; readonly isText: boolean } | null> {
  const binPath = joinVfsPath(prefix, `${stem}.bin`);
  if (binPath) {
    const binFile = await overlay.readFile(binPath, { signal }).catch(() => null);
    if (binFile) return { file: binFile, isText: false };
  }
  const txtPath = joinVfsPath(prefix, `${stem}.txt`);
  if (txtPath) {
    const txtFile = await overlay.readFile(txtPath, { signal }).catch(() => null);
    if (txtFile) return { file: txtFile, isText: true };
  }
  return null;
}

async function parseCamerasFile(file: File | Blob, isText: boolean): Promise<Map<CameraId, Camera>> {
  if (isText) {
    const text = await file.text();
    return parseCamerasText(text);
  }
  const buf = await readBlobArrayBuffer(file);
  return parseCamerasBinary(buf);
}

async function parseImagesFile(file: File | Blob, isText: boolean): Promise<Map<ImageId, Image>> {
  if (isText) {
    const text = await file.text();
    return parseImagesText(text, false);
  }
  const buf = await readBlobArrayBuffer(file);
  return parseImagesBinary(buf, false);
}

async function parsePoints3DFile(file: File | Blob, isText: boolean): Promise<Map<Point3DId, Point3D>> {
  if (isText) {
    const text = await file.text();
    return parsePoints3DText(text);
  }
  const buf = await readBlobArrayBuffer(file);
  return parsePoints3DBinary(buf);
}

async function loadCachedPairs(
  overlay: WritableVfsOverlay,
  sfmSessionLayer: SfmSessionLayer,
  signal?: AbortSignal,
): Promise<SfmPairMatchRecord[] | undefined> {
  try {
    const cache = createSfmCache(overlay);
    const candidateKeys: string[] = [];
    const settingsFp = computeDetectFingerprint(sfmSessionLayer.settings);
    candidateKeys.push(settingsFp);
    if (
      sfmSessionLayer.detectSettingsFingerprint &&
      sfmSessionLayer.detectSettingsFingerprint !== settingsFp
    ) {
      candidateKeys.push(sfmSessionLayer.detectSettingsFingerprint);
    }

    for (const key of candidateKeys) {
      throwIfAborted(signal);
      const batch = await cache.readMatchBatch(key, signal);
      if (batch.size === 0) continue;
      const pairs: SfmPairMatchRecord[] = [];
      for (const rec of batch.values()) {
        if (rec.inlierCount > 0 && rec.inliers.length >= 2) {
          pairs.push(rec);
        }
      }
      if (pairs.length > 0) return pairs;
    }
  } catch {
    // Missing or unreadable match cache is non-fatal: Keystone falls back to track-derived pairs.
  }
  return undefined;
}

function filterPairsByKeypointBounds(
  pairs: readonly SfmPairMatchRecord[] | undefined,
  images: ReadonlyMap<ImageId, Image>,
  sfmSessionLayer?: SfmSessionLayer | null,
): SfmPairMatchRecord[] | undefined {
  if (!pairs || pairs.length === 0) return undefined;
  const maxKpByKey = new Map<string, number>();
  for (const img of images.values()) {
    const count = img.points2D.length;
    if (count <= 0) continue;
    maxKpByKey.set(img.name, count);
    if (sfmSessionLayer) {
      for (const [uuid, path] of sfmSessionLayer.uuidToPath) {
        if (path === img.name || path.endsWith(`/${img.name}`) || path.endsWith(`\\${img.name}`)) {
          maxKpByKey.set(uuid, count);
        }
      }
    }
  }
  const kept: SfmPairMatchRecord[] = [];
  for (const rec of pairs) {
    const lenA = maxKpByKey.get(rec.idA);
    const lenB = maxKpByKey.get(rec.idB);
    if (lenA === undefined || lenB === undefined) {
      kept.push(rec);
      continue;
    }
    const inl = rec.inliers;
    let valid = true;
    for (let i = 0; i + 1 < inl.length; i += 2) {
      if (inl[i] >= lenA || inl[i + 1] >= lenB) {
        valid = false;
        break;
      }
    }
    if (valid) kept.push(rec);
  }
  return kept.length > 0 ? kept : undefined;
}

function buildPoints3DFromSnapshot(
  wasmReconstruction: KeystoneWasmReconstructionLike,
  images: ReadonlyMap<ImageId, Image>,
): Map<Point3DId, Point3D> | null {
  if (
    typeof wasmReconstruction.getPoint3DIds !== 'function' ||
    (typeof wasmReconstruction.getPositions !== 'function' && !wasmReconstruction.precisePositions)
  ) {
    return null;
  }
  const point3DIds = wasmReconstruction.getPoint3DIds();
  const positions = wasmReconstruction.precisePositions ?? wasmReconstruction.getPositions?.();
  if (!point3DIds || !positions || point3DIds.length === 0) return null;
  const colors = typeof wasmReconstruction.getColors === 'function' ? wasmReconstruction.getColors() : null;
  const errors = typeof wasmReconstruction.getErrors === 'function' ? wasmReconstruction.getErrors() : null;

  const trackByPid = new Map<Point3DId, TrackElement[]>();
  for (const img of images.values()) {
    for (let idx = 0; idx < img.points2D.length; idx++) {
      const pid = img.points2D[idx].point3DId;
      if (pid === UNMATCHED_POINT3D_ID) continue;
      let list = trackByPid.get(pid);
      if (!list) {
        list = [];
        trackByPid.set(pid, list);
      }
      list.push({ imageId: img.imageId, point2DIdx: idx });
    }
  }

  const clampByte = (v: number): number =>
    Number.isFinite(v) ? Math.max(0, Math.min(255, Math.round(v * 255))) : 200;

  const points3D = new Map<Point3DId, Point3D>();
  const count = point3DIds.length;
  for (let i = 0; i < count; i++) {
    if (i * 3 + 2 >= positions.length) break;
    const pid = point3DIds[i];
    const p3 = i * 3;
    const hasCol = colors !== null && p3 + 2 < colors.length;
    points3D.set(pid, {
      point3DId: pid,
      xyz: [positions[p3], positions[p3 + 1], positions[p3 + 2]],
      rgb: hasCol
        ? [clampByte(colors[p3]), clampByte(colors[p3 + 1]), clampByte(colors[p3 + 2])]
        : [200, 200, 200],
      error: errors && i < errors.length ? errors[i] : 0,
      track: trackByPid.get(pid) ?? [],
    });
  }
  return points3D.size > 0 ? points3D : null;
}

/**
 * Hydrate a `KeystoneDatasetInput` with populated `points2D` and `points3D.track` arrays.
 *
 * In `colmap_webview`, WASM-backed reconstructions keep `reconstruction.points3D`
 * empty (`size === 0`) and `image.points2D` empty (`[]`) in memory. Calling Keystone
 * directly on those stubs yields 0 points and an immediate rollback.
 *
 * Resolution order when stubs are empty:
 * 1. `overlay` (`sfmSessionLayer.activeOutputPrefix` or `'sfm/sparse'`) `.bin` / `.txt`
 * 2. `loadedFiles` (`camerasFile`, `imagesFile`, `points3DFile`)
 * 3. `wasmReconstruction` (`getImagePoints2DArray`, `buildPoints3DMap`)
 *
 * Also performs a best-effort read of cached verified pairwise matches from the
 * OPFS/VFS SfM match cache when `overlay` and `sfmSessionLayer` are provided.
 */
export async function hydrateKeystoneDataset(
  params: HydrateKeystoneDatasetParams,
): Promise<KeystoneDatasetInput> {
  const {
    reconstruction,
    wasmReconstruction,
    loadedFiles,
    overlay,
    sfmSessionLayer,
    signal,
  } = params;

  throwIfAborted(signal);

  const rawPairs =
    overlay && sfmSessionLayer
      ? await loadCachedPairs(overlay, sfmSessionLayer, signal)
      : undefined;

  const baseOverlayMeta = {
    ...(overlay ? { overlay } : {}),
    ...(overlay?.opfsDirectoryName !== undefined
      ? { opfsDirectoryName: overlay.opfsDirectoryName }
      : {}),
  };

  const hasPoints3D = Boolean(reconstruction.points3D && reconstruction.points3D.size > 0);
  const hasImages2D = hasPopulatedImages(reconstruction.images);
  if (hasPoints3D && hasImages2D) {
    const pairs = filterPairsByKeypointBounds(rawPairs, reconstruction.images, sfmSessionLayer);
    return {
      cameras: reconstruction.cameras,
      images: reconstruction.images,
      points3D: reconstruction.points3D,
      ...baseOverlayMeta,
      ...(pairs ? { pairs } : {}),
    };
  }

  let cameras: ReadonlyMap<CameraId, Camera> = reconstruction.cameras;
  let images: ReadonlyMap<ImageId, Image> = reconstruction.images;
  let points3D: ReadonlyMap<Point3DId, Point3D> | undefined = reconstruction.points3D;

  // Source 1: VFS overlay (active SfM session output prefix or default 'sfm/sparse').
  // Guard with sfmSessionLayer so stale overlay files from an earlier SfM run never
  // contaminate an imported COLMAP model whose cameras came from loadedFiles/WASM.
  if (overlay && sfmSessionLayer) {
    const prefix = sfmSessionLayer.activeOutputPrefix ?? DEFAULT_SFM_OUTPUT_PREFIX;
    const [camEntry, imgEntry, ptsEntry] = await Promise.all([
      cameras.size === 0 ? readOverlayModelFile(overlay, prefix, 'cameras', signal) : Promise.resolve(null),
      !hasPopulatedImages(images) ? readOverlayModelFile(overlay, prefix, 'images', signal) : Promise.resolve(null),
      !points3D || points3D.size === 0
        ? readOverlayModelFile(overlay, prefix, 'points3D', signal)
        : Promise.resolve(null),
    ]);
    throwIfAborted(signal);

    if (camEntry) {
      const parsed = await parseCamerasFile(camEntry.file, camEntry.isText).catch(() => null);
      if (parsed && parsed.size > 0) cameras = parsed;
    }
    if (imgEntry) {
      const parsed = await parseImagesFile(imgEntry.file, imgEntry.isText).catch(() => null);
      if (parsed && hasPopulatedImages(parsed)) images = parsed;
    }
    if (ptsEntry) {
      const parsed = await parsePoints3DFile(ptsEntry.file, ptsEntry.isText).catch(() => null);
      if (parsed && parsed.size > 0) points3D = parsed;
    }
    throwIfAborted(signal);
  }

  // Source 2: Original loaded COLMAP files (camerasFile, imagesFile, points3DFile).
  if (loadedFiles) {
    if (cameras.size === 0 && loadedFiles.camerasFile) {
      const parsed = await parseCamerasFile(
        loadedFiles.camerasFile,
        isTextFile(loadedFiles.camerasFile),
      ).catch(() => null);
      if (parsed && parsed.size > 0) cameras = parsed;
      throwIfAborted(signal);
    }
    if (!hasPopulatedImages(images) && loadedFiles.imagesFile) {
      const parsed = await parseImagesFile(
        loadedFiles.imagesFile,
        isTextFile(loadedFiles.imagesFile),
      ).catch(() => null);
      if (parsed && hasPopulatedImages(parsed)) images = parsed;
      throwIfAborted(signal);
    }
    if ((!points3D || points3D.size === 0) && loadedFiles.points3DFile) {
      const parsed = await parsePoints3DFile(
        loadedFiles.points3DFile,
        isTextFile(loadedFiles.points3DFile),
      ).catch(() => null);
      if (parsed && parsed.size > 0) points3D = parsed;
      throwIfAborted(signal);
    }
  }

  // Source 3: On-demand extraction from WASM reconstruction wrapper or worker-backed snapshot.
  if (wasmReconstruction) {
    if (!hasPopulatedImages(images)) {
      if (typeof wasmReconstruction.observations === 'function') {
        const missingIds: ImageId[] = [];
        for (const [imageId, img] of images) {
          if (img.points2D.length === 0) missingIds.push(imageId);
        }
        if (missingIds.length > 0) {
          const obsByImage = await wasmReconstruction.observations(missingIds, signal).catch((error) => {
            if (signal?.aborted) throw error;
            return null;
          });
          throwIfAborted(signal);
          if (obsByImage && obsByImage.size > 0) {
            const hydrated = new Map<ImageId, Image>();
            let anyPopulated = false;
            for (const [imageId, img] of images) {
              const pts2d = img.points2D.length > 0 ? img.points2D : (obsByImage.get(imageId) ?? []);
              if (pts2d.length > 0) anyPopulated = true;
              hydrated.set(imageId, pts2d.length > 0 ? { ...img, points2D: pts2d } : img);
            }
            if (anyPopulated) images = hydrated;
          }
        }
      } else if (typeof wasmReconstruction.getImagePoints2DArray === 'function') {
        const hydrated = new Map<ImageId, Image>();
        let anyPopulated = false;
        for (const [imageId, img] of images) {
          const pts2d = img.points2D.length > 0
            ? img.points2D
            : wasmReconstruction.getImagePoints2DArray(imageId);
          if (pts2d.length > 0) anyPopulated = true;
          hydrated.set(imageId, pts2d.length > 0 ? { ...img, points2D: pts2d } : img);
        }
        if (anyPopulated) images = hydrated;
      }
    }
    if (!points3D || points3D.size === 0) {
      if (typeof wasmReconstruction.buildPoints3DMap === 'function') {
        const built = wasmReconstruction.buildPoints3DMap();
        if (built.size > 0) points3D = built;
      } else {
        const fromSnap = buildPoints3DFromSnapshot(wasmReconstruction, images);
        if (fromSnap) points3D = fromSnap;
      }
    }
  }

  const pairs = filterPairsByKeypointBounds(rawPairs, images, sfmSessionLayer);
  return {
    cameras,
    images,
    ...(points3D ? { points3D } : {}),
    ...baseOverlayMeta,
    ...(pairs ? { pairs } : {}),
  };
}
