import type { VfsPath } from '../../vfs/types';

export interface VideoExtractRequest {
  readonly id: string;
  readonly file: File;
  readonly mode: 'new-scene' | 'append-to-scene';
  readonly pendingVideoPath?: VfsPath;
}

type VideoExtractListener = () => void;

const listeners = new Set<VideoExtractListener>();
let activeRequest: VideoExtractRequest | null = null;
let requestCounter = 0;

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function nextRequestId(): string {
  requestCounter += 1;
  return `video-extract-${Date.now()}-${requestCounter}`;
}

export function subscribeVideoExtractRequest(listener: VideoExtractListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getActiveVideoExtractRequest(): VideoExtractRequest | null {
  return activeRequest;
}

export function requestVideoExtraction(req: Omit<VideoExtractRequest, 'id'>): void {
  activeRequest = {
    ...req,
    id: nextRequestId(),
  };
  emitChange();
}

export function dismissVideoExtractRequest(): void {
  if (activeRequest === null) return;
  activeRequest = null;
  emitChange();
}
