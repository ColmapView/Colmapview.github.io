import type { PublishedViewerState } from '../../types/viewerConfig';
import type {
  PublicationFormat,
  PublicationImageFormat,
  PublicationPhase,
  PublicationVisibility,
} from '../../types/publication';

export {
  MAX_BUFFERED_PUBLICATION_FILE_BYTES,
  MAX_PUBLICATION_BATCH_BYTES,
  MAX_PUBLICATION_BATCH_FILES,
  PUBLICATION_JPEG_QUALITY,
  type PublicationVisibility,
  type PublicationFormat,
  type PublicationImageFormat,
  type PublicationPhase,
} from '../../types/publication';

export interface PublishAsset {
  path: string;
  kind: 'colmap' | 'image' | 'mask' | 'splat' | 'viewer-state' | 'preview' | 'archive';
  /** The exact byte count, checked against the opened file; null when unknown. */
  size: number | null;
  /** A size read when the dataset loaded: it plans batches and the ZIP limit, but the source may have changed since, so it is never checked. */
  estimatedSize?: number;
  open: (signal: AbortSignal) => Promise<Blob>;
  /** Drop buffers and storage leases once consumed or when the job is abandoned. */
  release?: () => void | Promise<void>;
}
export interface PublicationAssetSummary {
  format: PublicationFormat;
  imageFormat: PublicationImageFormat;
  colmap: { files: number; cameras: number; points: number };
  images: number;
  masks: number;
  splats: number;
  viewerSettings: boolean;
  preview: boolean;
}
export interface PublicationDetails {
  /** Repository name, also used as the dataset title. */
  name: string;
  description: string; license: string;
  visibility: PublicationVisibility;
  format?: PublicationFormat;
  imageFormat?: PublicationImageFormat;
  licenseName?: string; licenseUrl?: string;
}
export interface PreparedPublication {
  operationId: string;
  sourceKey: string;
  modelRevision: number;
  assets: PublishAsset[];
  viewerState: PublishedViewerState;
  counts: { cameras: number; images: number; points: number };
  /** Matched video images in this snapshot, retained when ZIP packaging replaces loose assets. */
  videoFrameCount?: number;
  imageNameToPath: Record<string, string>;
  splatPaths: string[];
  viewerBaseUrl: string;
  previewPath?: string;
  /** ZIP image encoding, applied while packaging. Source formats keep photo bytes and encode matched video frames to their registered PNG/JPEG names. */
  imageFormat?: PublicationImageFormat;
  /** ZIP payload inventory; assets contain the ZIP and repository sidecars instead of loose dataset files. */
  archive?: { path: string; size: number; files: Array<{ path: string; size: number }>; summary?: PublicationAssetSummary };
}
export interface PublicationReceipt {
  repoId: string; repoUrl: string; dataCommit: string; metadataCommit: string; viewerUrl: string;
  visibility: PublicationVisibility;
  assets?: PublicationAssetSummary;
}
export interface PublicationState {
  phase: PublicationPhase;
  message: string;
  filesDone: number;
  filesTotal: number;
  bytesDone: number;
  repoUrl?: string;
  receipt?: PublicationReceipt;
  error?: string;
  uncertain?: boolean;
  canRetry: boolean;
}
