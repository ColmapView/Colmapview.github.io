import type { MediaPriority } from './datasetAccess';

export type MediaTransferOutcome =
  | { kind: 'success'; blob: Blob }
  | { kind: 'absent' | 'aborted' }
  | { kind: 'failure'; status?: number; message?: string };

export interface UrlMediaTransferOptions {
  signal: AbortSignal;
  getPriority(): MediaPriority;
  maxBytes?: number;
  headers?: HeadersInit;
  validateResponse?: (response: Response) => Promise<void> | void;
}

export interface UrlMediaSchedulerLike {
  transfer(url: string, options: UrlMediaTransferOptions): Promise<MediaTransferOutcome>;
}
