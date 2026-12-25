import { encodeUrlPath } from './urlUtils';

export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.tiff', '.tif'] as const;
export const RAW_VIDEO_EXTENSION_RE = /\.(mp4|m4v|mov|webm)$/i;
export const YAML_CONFIG_FILE_RE = /\.ya?ml$/i;
export const ADD_MEDIA_ACCEPT = 'image/*,video/mp4,video/quicktime,video/webm,.tif,.tiff,.mov,.m4v';

export const IMAGE_EXTENSION_RE = /\.(?:jpg|jpeg|png|gif|bmp|webp|tiff|tif)$/i;

export const COLMAP_CORE_FILENAMES: ReadonlySet<string> = new Set([
  'cameras.bin',
  'cameras.txt',
  'images.bin',
  'images.txt',
  'points3d.bin',
  'points3d.txt',
]);

export const COLMAP_FILENAMES: ReadonlySet<string> = new Set([
  ...COLMAP_CORE_FILENAMES,
  'rigs.bin',
  'rigs.txt',
  'frames.bin',
  'frames.txt',
]);

export function isYamlConfigPath(path: string): boolean {
  return YAML_CONFIG_FILE_RE.test(path);
}

export function isColmapFilename(name: string): boolean {
  return COLMAP_FILENAMES.has(name.toLowerCase());
}

export function isCoreColmapFilename(name: string): boolean {
  return COLMAP_CORE_FILENAMES.has(name.toLowerCase());
}

export function isCoreColmapPath(path: string): boolean {
  const filename = path.split('/').pop() ?? path;
  return isCoreColmapFilename(filename);
}

export function isRawVideoPath(path: string): boolean {
  return RAW_VIDEO_EXTENSION_RE.test(path);
}

export function stripVideoExtension(filename: string): string {
  const stripped = filename.replace(RAW_VIDEO_EXTENSION_RE, '');
  return stripped.length > 0 ? stripped : filename;
}

export function stripImageExtension(path: string): string {
  return path.replace(IMAGE_EXTENSION_RE, '');
}

/** Canonical physical mask directory names shared across media cataloging and native lookup. */
export const CANONICAL_MASK_DIRS = [
  'masks',
  'mask',
  'fg_masks',
  'foreground_masks',
  'obj_masks',
  'com_masks',
] as const;

export function getMaskFilenameVariants(
  value: string,
  stripExtension: (path: string) => string = stripImageExtension,
): string[] {
  const stem = stripExtension(value);
  return [
    `${value}.png`,
    value,
    ...(stem !== value ? [`${stem}.png`, `${stem}_mask.png`] : []),
  ];
}

const AUXILIARY_IMAGE_SEGMENTS = new Set([
  'alpha',
  'alphas',
  'confidence',
  'confidences',
  'depth',
  'depths',
  'mask',
  'masks',
  'fg_mask',
  'fg_masks',
  'foreground_mask',
  'foreground_masks',
  'obj_masks',
  'com_masks',
  'normal',
  'normals',
  'segmentation',
  'segmentations',
  'semantic',
  'semantics',
]);
const generatedMaskDirectory = /^(?:sky|actor|dynamic|static)[_-]masks?$/i;

export function isCanonicalImageRootSegment(segment: string): boolean {
  const lowerSegment = segment.toLowerCase();
  return (
    lowerSegment === 'image'
    || lowerSegment === 'images'
    || /^images[_-]\d+$/.test(lowerSegment)
    || lowerSegment === 'rgb'
    || lowerSegment === 'color'
    || lowerSegment === 'frames'
  );
}

function getSegmentIndex(
  segments: string[],
  predicate: (segment: string) => boolean
): number {
  for (let i = 0; i < segments.length; i++) {
    if (predicate(segments[i])) {
      return i;
    }
  }

  return -1;
}

export interface UrlCandidate {
  url: string;
  filename: string;
}

/** A mask URL folder with no mask for this many images before its first one is treated as absent. */
export const URL_MASK_ABSENCE_THRESHOLD = 8;

export function normalizeImagePath(path: string): string {
  return path.replace(/\\/g, '/');
}

export function isImageFile(path: string): boolean {
  const lowerPath = path.toLowerCase();
  return IMAGE_EXTENSIONS.some(ext => lowerPath.endsWith(ext));
}

export function getPathSuffixes(path: string): string[] {
  const parts = normalizeImagePath(path).split('/');
  const suffixes: string[] = [];

  for (let i = 0; i < parts.length; i++) {
    suffixes.push(parts.slice(i).join('/'));
  }

  return suffixes;
}

export function isAuxiliaryImagePath(path: string): boolean {
  const segments = normalizeImagePath(path)
    .split('/')
    .filter(Boolean);
  const firstAuxiliarySegment = getSegmentIndex(
    segments,
    segment => AUXILIARY_IMAGE_SEGMENTS.has(segment.toLowerCase()) || /^masks?[_-]\d+$/i.test(segment) || generatedMaskDirectory.test(segment)
  );

  if (firstAuxiliarySegment === -1) {
    return false;
  }

  const firstImageRootSegment = getSegmentIndex(segments, isCanonicalImageRootSegment);
  return firstImageRootSegment === -1 || firstAuxiliarySegment < firstImageRootSegment;
}

function hasMaskDirectory(path: string, predicate: (segment: string) => boolean): boolean {
  const segments = normalizeImagePath(path)
    .split('/')
    .filter(Boolean);
  const firstMaskSegment = getSegmentIndex(
    segments,
    predicate
  );

  if (firstMaskSegment === -1) {
    return false;
  }

  const firstImageRootSegment = getSegmentIndex(segments, isCanonicalImageRootSegment);
  return firstImageRootSegment === -1 || firstMaskSegment < firstImageRootSegment;
}

/** The original COLMAP masks/ convention used by legacy alias indexes. */
export function isMaskImagePath(path: string): boolean {
  return hasMaskDirectory(path, segment => segment.toLowerCase() === 'masks');
}

/** Physical dataset mask variants; these require exact native media bindings. */
export function isDatasetMaskImagePath(path: string): boolean {
  return hasMaskDirectory(path, segment => /^(?:masks?(?:[_-]\d+)?|fg_masks?|foreground_masks?|obj_masks|com_masks)$/i.test(segment) || generatedMaskDirectory.test(segment));
}

export function getImagePathLookupSuffixes(path: string): string[] {
  const suffixes = getPathSuffixes(path);
  if (!isAuxiliaryImagePath(path)) {
    return suffixes;
  }

  return suffixes.filter(isAuxiliaryImagePath);
}

export function getImageLookupKeys(path: string): string[] {
  const keys: string[] = [];

  for (const suffix of getImagePathLookupSuffixes(path)) {
    keys.push(suffix);

    const lowerSuffix = suffix.toLowerCase();
    if (lowerSuffix !== suffix) {
      keys.push(lowerSuffix);
    }
  }

  return keys;
}

export function buildImageUrl(imageUrlBase: string, imageName: string): UrlCandidate {
  let normalizedName = normalizeImagePath(imageName);

  const urlBaseLower = imageUrlBase.toLowerCase();
  const nameLower = normalizedName.toLowerCase();
  if (urlBaseLower.endsWith('/images/') && nameLower.startsWith('images/')) {
    normalizedName = normalizedName.slice(7);
  }

  // COLMAP names are raw filenames, including literal %, # and ? characters.
  const encodedName = encodeUrlPath(normalizedName);
  const url = imageUrlBase.endsWith('/')
    ? `${imageUrlBase}${encodedName}`
    : `${imageUrlBase}/${encodedName}`;
  const filename = normalizedName.split('/').pop() || normalizedName;

  return { url, filename };
}

export function getMaskLookupPaths(imageName: string): string[] {
  const normalized = normalizeImagePath(imageName);
  const replaced = normalized.replace(/\/images\//i, '/masks/').replace(/^images\//i, 'masks/');
  const hasImagesInPath = replaced !== normalized;
  const stripped = normalized.replace(/^images\//i, '');
  const maskPath = `masks/${stripped}`;
  const filename = normalized.split('/').pop() || '';
  const maskByFilename = `masks/${filename}`;
  const tryPaths: string[] = [];

  if (hasImagesInPath) {
    tryPaths.push(replaced, `${replaced}.png`);
  }

  tryPaths.push(maskPath, `${maskPath}.png`);

  if (maskByFilename !== maskPath) {
    tryPaths.push(maskByFilename, `${maskByFilename}.png`);
  }

  return tryPaths;
}

export function getMaskPathVariants(imageName: string): string[] {
  const normalized = normalizeImagePath(imageName);
  const basePath = normalized.toLowerCase().startsWith('images/')
    ? normalized.slice(7)
    : normalized;
  const filename = basePath.split('/').pop() || basePath;

  return [
    `masks/${basePath}`,
    `masks/${basePath}.png`,
    `masks/${filename}`,
    `masks/${filename}.png`,
  ];
}

export function buildMaskUrlCandidates(maskUrlBase: string, imageName: string): UrlCandidate[] {
  let normalizedName = normalizeImagePath(imageName);

  const urlBaseLower = maskUrlBase.toLowerCase();
  const nameLower = normalizedName.toLowerCase();
  if (urlBaseLower.endsWith('/masks/') && nameLower.startsWith('masks/')) {
    normalizedName = normalizedName.slice(6);
  }

  if (normalizedName.toLowerCase().startsWith('images/')) {
    normalizedName = normalizedName.slice(7);
  }

  const baseUrl = maskUrlBase.endsWith('/') ? maskUrlBase : `${maskUrlBase}/`;
  const maskNames = [normalizedName, `${normalizedName}.png`];

  return maskNames.map((maskName) => ({
    url: `${baseUrl}${encodeUrlPath(maskName)}`,
    filename: maskName.split('/').pop() || maskName,
  }));
}
