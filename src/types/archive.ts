/** Public archive session contracts, independent of archive codecs. */
import type { MediaPriority } from './datasetAccess';

export interface CacheDimensionBounds {
  maxWidth: number;
  maxHeight: number;
}

export interface ArchiveExtractOptions {
  signal?: AbortSignal;
  priority?: MediaPriority;
  getPriority?: () => MediaPriority;
  bounds?: CacheDimensionBounds;
}

export interface ArchiveEntry {
  name: string;
  size: number;
  lastModified: number;
  extract(options?: ArchiveExtractOptions): Promise<File>;
  extractPreview(options: ArchiveExtractOptions): Promise<File>;
}

export interface ArchiveFileEntry {
  file: ArchiveEntry;
  path: string;
}

export interface ArchiveReader {
  getFilesArray(): Promise<ArchiveFileEntry[]>;
  close(): Promise<void>;
}
