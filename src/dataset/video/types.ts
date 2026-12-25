export type {
  VideoImageBinding,
  ResolvedVideoImageBinding,
  CameraVideoSource,
  VideoFrameMedia,
} from '../../types/videoFrameMedia';

/** Each cached source and prepared playback copy stays within this file budget. */
export const MAX_CACHED_VIDEO_BYTES = 256 * 1024 * 1024;

export interface CameraVideoProgress { phase: 'download' | 'prepare'; percent: number }
