// Shared publication constants and lifecycle types (used by archive worker, store, features).
export const MAX_BUFFERED_PUBLICATION_FILE_BYTES = 128 * 1024 * 1024;
export const MAX_PUBLICATION_BATCH_BYTES = 128 * 1024 * 1024;
export const MAX_PUBLICATION_BATCH_FILES = 49; // Plus one atomic batch receipt.
export const PUBLICATION_JPEG_QUALITY = 0.85;

export type PublicationVisibility = 'private' | 'public';
export type PublicationFormat = 'folder' | 'zip';
export type PublicationImageFormat = 'original' | 'jpeg';
export type PublicationPhase =
  | 'idle'
  | 'preparing'
  | 'creating-repo'
  | 'uploading'
  | 'publishing-metadata'
  | 'verifying'
  | 'reconciling'
  | 'cancelling'
  | 'cancelled'
  | 'failed'
  | 'completed';
