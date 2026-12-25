import type { DatasetAccessError, MediaPriority } from '../types/datasetAccess';
import type { ColmapManifest } from '../types/manifest';
import type { PublishedViewerState } from '../config/publishedViewerState';

/**
 * Canonical POSIX path relative to a mount's owning scene root:
 * no leading '/', no '.'/'..' segments, no backslashes, no NUL bytes.
 */
export type VfsPath = string & { readonly __brand: 'VfsPath' };

/**
 * Exact external resource reference for absolute, cross-origin, or signed/query-bearing URLs
 * (e.g., manifest imageNameToUrl, camera JSON absolute links, list.txt HTTP entries).
 */
export interface ExternalUrlBinding {
  readonly url: string;
  readonly filename: string;
  readonly size?: number;
}

export type SourceProvenanceKind =
  | 'local-dir'
  | 'dropped'
  | 'local-archive'
  | 'remote-url'
  | 'manifest'
  | 'huggingface'
  | 'google-drive'
  | 'bucket'
  | 'hub';

/** Preserved dataset origin for Share links (#d=...), Publishing, Hub launches, and Reload. */
export interface SourceProvenance {
  readonly kind: SourceProvenanceKind;
  readonly sourceName: string | null;
  readonly sourceUrl?: string | null;
  readonly manifest?: ColmapManifest | null;
  readonly boundViewerState?: PublishedViewerState | null;
}

export interface VfsStat {
  readonly path: VfsPath;
  readonly size: number;
  readonly lastModified?: number;
  readonly kind: 'file' | 'directory';
  /** Immutable identity token used for cache keys (e.g., ETag, size+mtime, archive CRC). */
  readonly fingerprint?: string;
}

export interface VfsReadOptions {
  signal?: AbortSignal;
  priority?: MediaPriority;
  maxBytes?: number;
  onProgress?: (loaded: number, total: number) => void;
  onError?: (error: DatasetAccessError) => void;
}

export type VfsMountKind =
  | 'local-dir'
  | 'dropped'
  | 'archive'
  | 'remote'
  | 'url-table'
  | 'overlay';

export interface VfsMount {
  readonly id: string;
  readonly kind: VfsMountKind;
  readonly readonly: boolean;
  /** True when the mount supports complete enumeration without heuristic probing. */
  readonly enumerable: boolean;
  /**
   * Optional subdirectory inside this mount where the selected camera/COLMAP model lives
   * (keeps '../' sibling media inside the owning scene root).
   */
  readonly modelSubdir?: VfsPath;
  list(prefix?: VfsPath, signal?: AbortSignal): Promise<readonly VfsStat[]>;
  stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null>;
  readFile(path: VfsPath, options?: VfsReadOptions): Promise<File | null>;
  readRange(path: VfsPath, offset: number, length: number, options?: VfsReadOptions): Promise<Uint8Array<ArrayBuffer> | null>;
  /**
   * Returns a StructuredCloneable, disk-backed File supporting file.slice() inside Web Workers
   * (ReconstructionLoadFiles and PagedSplatRequest strictly require File; ArchiveByteSource
   * closures in src/archive/byteSource.ts cannot cross postMessage).
   */
  openSeekableFile(path: VfsPath, options?: VfsReadOptions): Promise<File | null>;
  dispose(): Promise<void>;
}

export interface WritableVfsOverlay extends VfsMount {
  readonly readonly: false;
  /** OPFS directory name when disk-backed, allowing SfM/video workers to open it directly via src/vfs/opfsIo.ts without main-thread copies. */
  readonly opfsDirectoryName: string | null;
  write(path: VfsPath, data: Blob | ArrayBufferView | ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<VfsStat>;
  remove(path: VfsPath, signal?: AbortSignal): Promise<void>;
  removePrefix(prefix: VfsPath, signal?: AbortSignal): Promise<void>;
  getFileHandle?(path: VfsPath): Promise<FileSystemFileHandle | null>;
  retainForDownload?(path: VfsPath, graceMs?: number): void;
}

export interface MountedLayer {
  readonly mountPoint: VfsPath;
  readonly mount: VfsMount;
}

export interface SceneVfs {
  readonly overlay: WritableVfsOverlay | null;
  readonly provenance: SourceProvenance;
  readonly mounts: readonly MountedLayer[];
  ensureWritableOverlay(signal?: AbortSignal): Promise<WritableVfsOverlay>;
  mountLayer(mount: VfsMount, mountPoint?: VfsPath): void;
  unmountLayer(mountId: string): Promise<void>;
  allocateUniquePrefix(baseName: string, existingPaths?: Iterable<string>): VfsPath;
  list(prefix?: VfsPath, signal?: AbortSignal): Promise<readonly VfsStat[]>;
  stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null>;
  readFile(path: VfsPath, options?: VfsReadOptions): Promise<File | null>;
  readRange(path: VfsPath, offset: number, length: number, options?: VfsReadOptions): Promise<Uint8Array<ArrayBuffer> | null>;
  openSeekableFile(path: VfsPath, options?: VfsReadOptions): Promise<File | null>;
  writeOverlay(path: VfsPath, data: Blob | ArrayBufferView | ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<VfsStat>;
  dispose(): Promise<void>;
}
