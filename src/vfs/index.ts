export type {
  VfsPath,
  ExternalUrlBinding,
  SourceProvenanceKind,
  SourceProvenance,
  VfsStat,
  VfsReadOptions,
  VfsMountKind,
  VfsMount,
  WritableVfsOverlay,
  MountedLayer,
  SceneVfs,
} from './types';

export {
  VFS_ROOT,
  VfsPathError,
  normalizeVfsPath,
  assertVfsPath,
  joinVfsPath,
  dirnameVfsPath,
  basenameVfsPath,
  hasPrefixVfsPath,
  stripPrefixVfsPath,
  detectNormalizedCollisions,
} from './paths';
export type { NormalizedCollision, NormalizedPathIndex } from './paths';

export {
  isDedicatedWorker,
  getOrCreateNestedFileHandle,
  getNestedFileHandle,
  getNestedDirectoryHandle,
  removeNestedEntry,
  walkOpfsDirectory,
  writeOpfsFile,
} from './opfsIo';

export {
  SESSION_OVERLAY_PREFIX,
  DOWNLOAD_RETAIN_MARKER,
  DEFAULT_MEMORY_OVERLAY_LIMIT_BYTES,
  cleanupAbandonedSessionOverlays,
  createOpfsOverlayMount,
} from './opfsOverlayMount';

export { createLocalDirectoryMount } from './localDirectoryMount';

export { createDroppedFilesMount } from './droppedFilesMount';
export type { DroppedFilesMount } from './droppedFilesMount';

export { createArchiveMount, createArchiveEntriesMount } from './archiveMount';
export type { ArchiveMount } from './archiveMount';

export {
  discoverRemotePhotoPaths,
  createRemoteHttpMount,
} from './remoteHttpMount';
export type { RemoteHttpMount } from './remoteHttpMount';

export { createUrlTableMount } from './urlTableMount';

export { createSceneVfs, openReadOnlySceneVfs, openSceneVfs } from './sceneVfs';
export type {
  CreateSceneVfsOptions,
  OpenReadOnlySceneVfsOptions,
  OpenSceneVfsOptions,
} from './sceneVfs';
