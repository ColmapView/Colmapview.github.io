/**
 * File classification utilities for COLMAP file handling.
 * Extracted from useFileDropzone.ts for better organization.
 */

import type { Reconstruction, GlobalStats, SplatFileSource } from '../types/colmap';
import {
  compareSplatCandidates,
  isSplatFilePath,
  type SplatCandidate,
} from './splatFilePolicy';
import { resolveColmapPaths } from './colmapPathResolver';
import { isImageFile } from './imageFileLookupPolicy';

export interface ColmapFileSelection {
  camerasFile?: File;
  imagesFile?: File;
  points3DFile?: File;
  rigsFile?: File;
  framesFile?: File;
}

/**
 * Find a configuration file (YAML) in the file map
 */
export function findConfigFile(files: Map<string, File>): File | null {
  for (const [, file] of files) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.yaml') || name.endsWith('.yml')) {
      return file;
    }
  }
  return null;
}

/**
 * Find the best complete COLMAP file set from scanned files.
 * Prefers complete sparse/0 directories and binary files over text files.
 */
export function findColmapFiles(files: Map<string, File>): ColmapFileSelection {
  return findColmapFilesInternal(files, { requirePoints3D: true });
}

export function findColmapCameraImageFiles(files: Map<string, File>): ColmapFileSelection {
  return findColmapFilesInternal(files, { requirePoints3D: false });
}

function findColmapFilesInternal(
  files: Map<string, File>,
  options: { requirePoints3D: boolean }
): ColmapFileSelection {
  // Resolve the best COLMAP model directory from the dropped/scanned paths.
  // The resolver returns the exact map keys it selected, so each maps straight
  // back to its File. Works for sparse/0, colmap/, the root, or nested layouts.
  const selection = resolveColmapPaths(files.keys(), {
    requirePoints3D: options.requirePoints3D,
  });
  if (!selection) {
    return {};
  }

  return {
    camerasFile: selection.cameras ? files.get(selection.cameras) : undefined,
    imagesFile: selection.images ? files.get(selection.images) : undefined,
    points3DFile: selection.points3D ? files.get(selection.points3D) : undefined,
    rigsFile: selection.rigs ? files.get(selection.rigs) : undefined,
    framesFile: selection.frames ? files.get(selection.frames) : undefined,
  };
}

/**
 * Check if the file map contains COLMAP files
 */
export function hasColmapFiles(files: Map<string, File>): boolean {
  for (const [, file] of files) {
    const name = file.name.toLowerCase();
    if (
      name === 'cameras.bin' || name === 'cameras.txt' ||
      name === 'images.bin' || name === 'images.txt' ||
      name === 'points3d.bin' || name === 'points3d.txt'
    ) {
      return true;
    }
  }
  return false;
}

interface LocalSplatCandidate extends SplatCandidate {
  file: File;
}

function normalizeSplatSourcePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '');
}

function getLocalSplatCandidates(files: Map<string, File>): LocalSplatCandidate[] {
  const seen = new Set<File>();
  const candidates: LocalSplatCandidate[] = [];

  for (const [path, file] of files) {
    const candidatePath = normalizeSplatSourcePath(isSplatFilePath(path) ? path : file.name);
    if (!isSplatFilePath(candidatePath) || seen.has(file)) {
      continue;
    }

    seen.add(file);
    candidates.push({
      path: candidatePath,
      size: file.size,
      file,
    });
  }

  return candidates;
}

export function findSplatFileSources(files: Map<string, File>): SplatFileSource[] {
  return getLocalSplatCandidates(files)
    .sort((a, b) => compareSplatCandidates(b, a))
    .map((candidate) => ({
      id: candidate.path,
      path: candidate.path,
      file: candidate.file,
    }));
}

/**
 * Check if the dropped files contain image files
 */
export function hasImageFiles(files: Map<string, File>): boolean {
  for (const [, file] of files) {
    if (isImageFile(file.name)) {
      return true;
    }
  }
  return false;
}

function createEmptyGlobalStats(): GlobalStats {
  return {
    minError: 0,
    maxError: 0,
    avgError: 0,
    minTrackLength: 0,
    maxTrackLength: 0,
    avgTrackLength: 0,
    totalObservations: 0,
    totalPoints: 0,
  };
}

export function createEmptyReconstruction(): Reconstruction {
  return {
    cameras: new Map(),
    images: new Map(),
    imageStats: new Map(),
    connectedImagesIndex: new Map(),
    globalStats: createEmptyGlobalStats(),
    imageToPoint3DIds: new Map(),
  };
}
