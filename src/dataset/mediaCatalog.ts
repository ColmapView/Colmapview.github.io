import type { ImportedFileMask, ImportedImageBinding } from './importers/types';
import type { MediaEntry, MediaLayer, MediaMaskBinding, PendingVideoEntry } from '../store/sceneLayers';
import {
  isAuxiliaryImagePath,
  isCanonicalImageRootSegment,
  isDatasetMaskImagePath,
  isImageFile,
  isMaskImagePath,
  isRawVideoPath,
  stripImageExtension,
} from '../utils/imageFileLookupPolicy';
import { compareVfsPaths } from '../vfs/mountUtils';
import { basenameVfsPath, normalizeVfsPath } from '../vfs/paths';
import type { SceneVfs, VfsPath } from '../vfs/types';

export interface BuildMediaLayerOptions {
  signal?: AbortSignal;
  prefix?: VfsPath;
  sourceKind?: 'photo' | 'video-frame';
}

export interface AppendMediaOptions {
  signal?: AbortSignal;
  sourceKind?: 'photo' | 'video-frame';
}

export interface BindingsMediaLayerOptions {
  sourceKind?: 'photo' | 'video-frame';
}

const INTERNAL_OVERLAY_PREFIX_RE = /^(?:media\/oriented|sfm|splats)\//;
const MASK_DIRS = ['masks', 'mask', 'fg_masks', 'foreground_masks', 'obj_masks', 'com_masks'] as const;

function isMaskCandidatePath(path: string): boolean {
  return isImageFile(path) && (isMaskImagePath(path) || isDatasetMaskImagePath(path));
}

function addMaskPath(index: Map<string, VfsPath[]>, path: VfsPath): void {
  const key = path.toLowerCase();
  const list = index.get(key);
  if (list) {
    if (!list.includes(path)) {
      list.push(path);
    }
  } else {
    index.set(key, [path]);
  }
}

function matchPhotoMask(
  photoPath: VfsPath,
  masksByLower: ReadonlyMap<string, readonly VfsPath[]>,
): MediaMaskBinding | undefined {
  if (masksByLower.size === 0) return undefined;

  const matched = new Set<VfsPath>();
  const validityLowerPaths = new Set<string>();

  const addForms = (basePrefix: string, folder: string, relPath: string, markValidity: boolean): void => {
    const join = (suffix: string): string => (basePrefix ? `${basePrefix}/${suffix}` : suffix);
    const appendedPng = `${folder}/${relPath}.png`;
    if (markValidity) {
      validityLowerPaths.add(join(appendedPng).toLowerCase());
    }
    const relStem = stripImageExtension(relPath);
    const forms = [
      appendedPng,
      `${folder}/${relPath}`,
      ...(relStem !== relPath ? [`${folder}/${relStem}.png`, `${folder}/${relStem}_mask.png`] : []),
    ];
    for (const form of forms) {
      const hits = masksByLower.get(join(form).toLowerCase());
      if (!hits) continue;
      for (const hit of hits) {
        matched.add(hit);
      }
    }
  };

  const segments = photoPath.split('/');
  for (let i = 0; i < segments.length; i++) {
    const basePrefix = segments.slice(0, i).join('/');
    const relPath = segments.slice(i).join('/');
    for (const folder of MASK_DIRS) {
      addForms(basePrefix, folder, relPath, folder === 'masks');
    }
  }

  for (let i = 0; i < segments.length - 1; i++) {
    if (!isCanonicalImageRootSegment(segments[i])) continue;
    const basePrefix = segments.slice(0, i).join('/');
    const relPath = segments.slice(i + 1).join('/');
    const isStandardImagesDir = segments[i].toLowerCase() === 'images';
    for (const folder of MASK_DIRS) {
      addForms(basePrefix, folder, relPath, isStandardImagesDir && folder === 'masks');
      // Fallback: standalone root `masks/` folder dropped onto a wrapper-folder scene (e.g. `my_scene/images/001.jpg`).
      if (basePrefix !== '') {
        addForms('', folder, relPath, isStandardImagesDir && folder === 'masks');
      }
    }
  }

  if (matched.size !== 1) return undefined;
  const [maskPath] = matched;
  const role = validityLowerPaths.has(maskPath.toLowerCase()) ? 'validity' : 'unknown';
  return {
    path: maskPath,
    kind: 'file',
    role,
    invert: false,
  };
}

function toBindingVfsPath(raw: string): VfsPath | null {
  if (!raw || raw.includes('\0')) return null;
  if (/^https?:\/\//i.test(raw)) return raw as VfsPath;
  const normalized = normalizeVfsPath(raw);
  return normalized === '' ? null : normalized;
}

function translateMaskBinding(
  mask: ImportedImageBinding['mask'] | ImportedFileMask | undefined,
): MediaMaskBinding | undefined {
  if (!mask) return undefined;
  if (mask.kind === 'alpha') {
    return {
      kind: 'alpha',
      role: mask.role,
      invert: false,
    };
  }
  const maskPath = toBindingVfsPath(mask.path);
  return {
    ...(maskPath ? { path: maskPath } : {}),
    kind: 'file',
    role: mask.role,
    invert: mask.invert,
    ...(mask.normalization !== undefined ? { normalization: mask.normalization } : {}),
  };
}

/**
 * Build a canonical MediaLayer from a SceneVfs listing without collapsing
 * repeated basenames across directories.
 */
export async function buildMediaLayerFromVfs(
  vfs: SceneVfs,
  options?: BuildMediaLayerOptions,
): Promise<MediaLayer> {
  const stats = await vfs.list(options?.prefix, options?.signal);
  const sourceKind = options?.sourceKind ?? 'photo';

  const photoPaths = new Set<VfsPath>();
  const pendingVideosByPath = new Map<VfsPath, PendingVideoEntry>();
  const masksByLower = new Map<string, VfsPath[]>();

  for (const stat of stats) {
    if (stat.kind !== 'file') continue;
    const { path } = stat;
    if (INTERNAL_OVERLAY_PREFIX_RE.test(path)) continue;
    if (isRawVideoPath(path)) {
      if (!pendingVideosByPath.has(path)) {
        pendingVideosByPath.set(path, {
          path,
          name: basenameVfsPath(path),
        });
      }
      continue;
    }
    if (isMaskCandidatePath(path)) {
      addMaskPath(masksByLower, path);
      continue;
    }
    if (isImageFile(path) && !isAuxiliaryImagePath(path) && !isMaskImagePath(path)) {
      photoPaths.add(path);
    }
  }

  const order = [...photoPaths].sort(compareVfsPaths);
  const entries = new Map<VfsPath, MediaEntry>();
  let hasMasks = false;

  for (const path of order) {
    const mask = matchPhotoMask(path, masksByLower);
    if (mask) hasMasks = true;
    entries.set(path, {
      path,
      registeredName: path,
      orientation: 1,
      sourceKind,
      registrationStatus: 'unposed',
      ...(mask ? { mask } : {}),
    });
  }

  const pendingVideos = [...pendingVideosByPath.values()].sort((a, b) =>
    compareVfsPaths(a.path, b.path),
  );

  return {
    entries,
    order,
    hasMasks,
    pendingVideos,
  };
}

/**
 * Append media discovered under `mountPoint` into an existing MediaLayer,
 * preserving all existing entries, ordering, and pending videos.
 */
export async function appendMediaToLayer(
  existing: MediaLayer,
  vfs: SceneVfs,
  mountPoint: VfsPath,
  options?: AppendMediaOptions,
): Promise<MediaLayer> {
  const added = await buildMediaLayerFromVfs(vfs, {
    signal: options?.signal,
    prefix: mountPoint,
    sourceKind: options?.sourceKind,
  });

  const newPaths: VfsPath[] = [];
  for (const path of added.order) {
    if (!existing.entries.has(path)) {
      newPaths.push(path);
    }
  }

  const existingVideoPaths = new Set(existing.pendingVideos.map(video => video.path));
  const newVideos: PendingVideoEntry[] = [];
  for (const video of added.pendingVideos) {
    if (!existingVideoPaths.has(video.path)) {
      newVideos.push(video);
    }
  }

  if (newPaths.length === 0 && newVideos.length === 0) {
    return existing;
  }

  const entries = new Map(existing.entries);
  let addedHasMask = false;
  for (const path of newPaths) {
    const entry = added.entries.get(path);
    if (entry) {
      entries.set(path, entry);
      if (entry.mask) addedHasMask = true;
    }
  }

  const order = newPaths.length > 0 ? [...existing.order, ...newPaths] : existing.order;
  const pendingVideos = newVideos.length > 0
    ? [...existing.pendingVideos, ...newVideos]
    : existing.pendingVideos;

  return {
    entries,
    order,
    hasMasks: existing.hasMasks || addedHasMask,
    pendingVideos,
  };
}

/**
 * Convert CameraDatasetImportContext bindings (native COLMAP and non-native
 * camera adapters) into a canonical registered MediaLayer.
 */
export function buildMediaLayerFromBindings(
  bindings: ReadonlyMap<string, ImportedImageBinding>,
  nativeMasks?: ReadonlyMap<string, ImportedFileMask>,
  options?: BindingsMediaLayerOptions,
): MediaLayer {
  const sourceKind = options?.sourceKind ?? 'photo';
  const entries = new Map<VfsPath, MediaEntry>();
  let hasMasks = nativeMasks !== undefined && nativeMasks.size > 0;

  for (const [name, binding] of bindings) {
    const path = toBindingVfsPath(binding.sourceImagePath)
      ?? toBindingVfsPath(name)
      ?? (name as VfsPath);
    const mask = translateMaskBinding(binding.mask ?? nativeMasks?.get(name));
    if (mask) hasMasks = true;

    entries.set(path, {
      path,
      registeredName: name,
      orientation: 1,
      width: binding.width,
      height: binding.height,
      sourceKind,
      ...(mask ? { mask } : {}),
      registrationStatus: 'registered',
    });
  }

  const order = [...entries.keys()].sort(compareVfsPaths);

  return {
    entries,
    order,
    hasMasks,
    pendingVideos: [],
  };
}
