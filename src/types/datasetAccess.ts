export type MediaPriority = 'selected' | 'visible' | 'metric' | 'prefetch';

export interface DatasetAccessError {
  kind: 'http' | 'network' | 'aborted';
  message: string;
  status?: number;
  url?: string;
}

export interface DatasetAccessOptions {
  /** Called before a failed request resolves null; definitive absence is not an error. */
  onError?: (error: DatasetAccessError) => void;
  signal?: AbortSignal;
  priority?: MediaPriority;
  /** Maximum original bytes permitted for this read. */
  maxBytes?: number;
}
