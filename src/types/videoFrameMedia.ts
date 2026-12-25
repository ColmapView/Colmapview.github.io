import type { DatasetAccessOptions } from './datasetAccess';
import type { ManifestVideoImage } from './manifest';

export type VideoImageBinding = ManifestVideoImage & {
  width: number;
  height: number;
};

export type ResolvedVideoImageBinding = Omit<VideoImageBinding, 'frameIndex' | 'timestamp'> & {
  timestamp: number;
};

/** Stable, read-only binding; a disposed scene also cancels an open player. */
export type CameraVideoSource = Readonly<VideoImageBinding> & {
  readonly signal: AbortSignal;
  readonly resolveFrame?: (signal: AbortSignal) => Promise<ResolvedVideoImageBinding>;
};

export interface VideoFrameMedia {
  readonly size: number;
  readonly exclusive: boolean;
  has(name: string): boolean;
  getSource(name: string): CameraVideoSource | undefined;
  getImage(name: string, options?: DatasetAccessOptions): Promise<File | null>;
  getImageSync(name: string): File | undefined;
  getStats(): { count: number; sizeBytes: number };
  clear(): void;
  dispose(): void;
}
