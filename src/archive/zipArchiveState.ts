import type { ArchiveEntry, ArchiveReader, ArchiveExtractOptions } from './types';
import { appLogger } from '../utils/logger';
import { getZipEntryLookupCandidates } from '../utils/zipLoaderPolicy';

/** Currently active ZIP archive for lazy image extraction. */
let activeArchive: ArchiveReader | null = null;

/** Index of images in the active archive. */
let activeImageIndex: Map<string, ArchiveEntry> | null = null;

/** Size of the active ZIP file in bytes. */
let activeZipFileSize = 0;

/** Actual count of unique images in the archive. */
let activeZipImageCount = 0;

const archiveClosePromises = new WeakMap<ArchiveReader, Promise<void>>();
const originalImagePaths = new WeakMap<Map<string,ArchiveEntry>,{ entries: ReadonlyMap<string,ArchiveEntry>; sceneRoot: string }>();

/** Keep original paths separate from suffix aliases for native COLMAP media. */
export function registerZipImagePaths(index: Map<string,ArchiveEntry>,entries: ReadonlyMap<string,ArchiveEntry>,sceneRoot: string): void {
  originalImagePaths.set(index,{entries,sceneRoot});
}

/** Closing may be requested by both cancellation and ownership cleanup. */
export function closeZipArchive(archive: ArchiveReader): Promise<void> {
  const previous = archiveClosePromises.get(archive);
  if (previous) return previous;
  let closing: Promise<void>;
  try {
    closing = archive.close();
  } catch (error) {
    closing = Promise.reject(error);
  }
  archiveClosePromises.set(archive, closing);
  return closing;
}

/**
 * Set the active ZIP archive for lazy image extraction.
 */
export function setActiveZipArchive(
  archive: ArchiveReader,
  imageIndex: Map<string, ArchiveEntry>,
  fileSize = 0,
  imageCount = 0
): void {
  if (activeArchive !== archive) clearActiveZipArchive();

  activeArchive = archive;
  activeImageIndex = imageIndex;
  activeZipFileSize = fileSize;
  activeZipImageCount = imageCount;
}

/**
 * Get the active ZIP archive reader.
 */
export function getActiveZipArchive(): ArchiveReader | null {
  return activeArchive;
}

/**
 * Get the active ZIP image index.
 */
export function getActiveZipImageIndex(): Map<string, ArchiveEntry> | null {
  return activeImageIndex;
}

/**
 * Check if there's an active ZIP archive.
 */
export function hasActiveZipArchive(): boolean {
  return activeArchive !== null && activeImageIndex !== null;
}

/**
 * Clear the active ZIP archive and release resources.
 */
export function clearActiveZipArchive(): void {
  const previousArchive = activeArchive;
  activeArchive = null;
  activeImageIndex = null;
  activeZipFileSize = 0;
  activeZipImageCount = 0;
  if (previousArchive) {
    void closeZipArchive(previousArchive).catch(error => appLogger.warn('[ZIP] Failed to close archive:', error));
  }
}

/**
 * Get statistics about the active ZIP archive.
 */
export function getActiveZipStats(): { fileSize: number; imageCount: number } {
  return {
    fileSize: activeZipFileSize,
    imageCount: activeZipImageCount,
  };
}

/**
 * Find an entry in a ZIP index by image name.
 */
export function findZipEntry(
  imageName: string,
  index: Map<string, ArchiveEntry>
): ArchiveEntry | null {
  const original=originalImagePaths.get(index);
  if (original) {
    const name=imageName.replace(/\\/g,'/');
    const relative=name.toLowerCase().startsWith('masks/') ? name : `images/${name}`;
    const entry=original.entries.get(original.sceneRoot ? `${original.sceneRoot}/${relative}` : relative);
    if (entry) return entry;
  }
  const candidates = getZipEntryLookupCandidates(imageName);
  // A qualified camera path takes precedence over another camera's basename,
  // including when that qualified path needs a unique case-insensitive match.
  const groups = imageName.replace(/\\/g, '/').includes('/')
    ? [candidates.filter(candidate => candidate.includes('/')), candidates.filter(candidate => !candidate.includes('/'))]
    : [candidates];
  for (const group of groups) {
    if (!group.length) continue;
    for (const candidate of group) {
      const entry = index.get(candidate);
      if (entry) return entry;
    }
    const lowerCandidates = new Set(group.map(candidate => candidate.toLowerCase()));
    let match: ArchiveEntry | null = null;
    for (const [key, entry] of index) {
      if (!lowerCandidates.has(key.toLowerCase())) continue;
      // Several aliases may identify one entry; different entries are ambiguous.
      if (match && match !== entry) return null;
      match = entry;
    }
    if (match) return match;
  }

  return null;
}

/**
 * Extract an image from the active ZIP archive.
 */
export async function extractZipImage(imageName: string, options?: ArchiveExtractOptions): Promise<File | null> {
  if (!activeArchive || !activeImageIndex) {
    return null;
  }

  const archive = activeArchive;
  const entry = findZipEntry(imageName, activeImageIndex);
  if (!entry) {
    return null;
  }

  try {
    const file = options?.bounds ? await entry.extractPreview(options) : await entry.extract(options);
    return activeArchive === archive ? file : null;
  } catch (err) {
    appLogger.warn(`[ZIP] Failed to extract ${imageName}:`, err);
    return null;
  }
}
