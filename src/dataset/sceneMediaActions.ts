export {
  createReadOnlyLocalSceneVfs,
  ensureActiveSceneVfs,
  provenanceKindForSourceType,
  type CreateReadOnlyLocalSceneVfsOptions,
} from './vfsMountActions';

export {
  ADD_MEDIA_ACCEPT,
  appendDroppedFilesToCurrentScene,
  appendMountToCurrentScene,
  classifyLocalMediaPayload,
  isRawVideoFileName,
  openUnposedMediaFromVfs,
  openUnposedSceneWithMounts,
  resolveImageOnlySplatState,
  type LocalMediaPayloadKind,
  type OpenUnposedMediaOptions,
  type OpenUnposedSceneWithMountsOptions,
} from './unposedSceneActions';

export { autoMergeMasksIntoCurrentScene } from './maskMediaActions';

export {
  addMediaFilesToCurrentScene,
  dismissPendingVideoFromCurrentScene,
  extractAndCommitRawVideo,
  extractPendingVideoFromCurrentScene,
  queuePendingVideosInCurrentScene,
  type ExtractAndCommitRawVideoParams,
} from './videoMediaActions';
