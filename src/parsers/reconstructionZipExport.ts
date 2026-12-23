import { disposeExport, downloadExport } from './exportStorage';
import { appLogger } from '../utils/logger';
import { awaitWithAbort } from '../utils/awaitWithAbort';
import { needsVideoFrameEncoding, prepareVideoFrameExport } from '../dataset/video/videoFrameFile';
import { compressZip, type ZipFiles } from './zipCompression';
import { stageStreamingZip, type AddZipBlob } from './streamingZipExport';
import { MAX_BUFFERED_ZIP_INPUT, normalizeZipCompressionLevel, zipEntryOverhead } from './zipExportPolicy';
import type { ZipCompressionLevel } from './zipExportPolicy';

export interface ZipExportOptions {
  /** Export format for COLMAP files */
  format: 'binary' | 'text';
  /** Include source images in ZIP */
  includeImages?: boolean;
  /** Include mask images in ZIP */
  includeMasks?: boolean;
  /** Compression level (0-9, default 6) */
  compressionLevel?: number;
  /** Stop preparation/compression and prevent a late download. */
  signal?: AbortSignal;
  /** Optional fallback image fetcher when `includeImages` is true and `imageFiles` is empty. */
  fetchImage?: (name: string, signal?: AbortSignal) => Promise<File | null>;
  /** Image names to fetch via `fetchImage` when `includeImages` is true and `imageFiles` is empty. */
  imageNames?: readonly string[];
}

export type ZipExportProgressCallback = (percent: number, message: string) => void;

export { normalizeZipCompressionLevel };
export type { ZipCompressionLevel };

export interface ReconstructionZipFileWriters {
  writeCameras: () => Uint8Array | Blob;
  writeImages: () => Uint8Array | Blob;
  writePoints3D: () => Uint8Array | Blob;
  writeRigs?: () => Uint8Array | Blob;
  writeFrames?: () => Uint8Array | Blob;
}

export function normalizeReconstructionZipImagePath(path: string): string {
  let imagePath = path.replace(/\\/g, '/');
  if (!imagePath.startsWith('images/')) {
    imagePath = `images/${imagePath}`;
  }
  return imagePath;
}

function shouldIncludeImagePath(path: string, file: File): boolean {
  const normalized = path.replace(/\\/g, '/');
  return normalized.includes('/') || normalized === file.name;
}

function uniqueImagePaths(imageFiles: Map<string, File>) {
  const uniqueFiles = new Map<File, string>();
  for (const [path, file] of imageFiles) {
    const existingPath = uniqueFiles.get(file);
    if (
      existingPath === undefined ||
      (!shouldIncludeImagePath(existingPath, file) && shouldIncludeImagePath(path, file))
    ) {
      uniqueFiles.set(file, path);
    }
  }

  for (const [file, path] of uniqueFiles) if (!shouldIncludeImagePath(path, file)) uniqueFiles.delete(file);
  return uniqueFiles;
}

async function addImageFilesToZip(
  images: Map<File, string>, add: AddZipBlob,
  onProgress?: ZipExportProgressCallback, signal?: AbortSignal,
): Promise<void> {
  onProgress?.(25, 'Adding images...');
  let count = 0;
  for (const [file, path] of images) {
    signal?.throwIfAborted();
    const output = await prepareVideoFrameExport(file, path, signal);
    await add(normalizeReconstructionZipImagePath(path), output);
    if (++count % 10 === 0) {
      const percent = 25 + Math.round((count / images.size) * 50);
      onProgress?.(percent, `Adding images (${count}/${images.size})...`);
    }
  }
}

async function addFetchedImagesToZip(
  imageNames: readonly string[],
  fetchImage: (name: string, signal?: AbortSignal) => Promise<File | null>,
  add: AddZipBlob,
  onProgress?: ZipExportProgressCallback,
  signal?: AbortSignal,
): Promise<void> {
  onProgress?.(25, 'Adding images...');
  let count = 0;
  for (const name of imageNames) {
    signal?.throwIfAborted();
    try {
      const file = await awaitWithAbort(fetchImage(name, signal), signal);
      signal?.throwIfAborted();
      if (file) {
        const output = await prepareVideoFrameExport(file, name, signal);
        await add(normalizeReconstructionZipImagePath(name), output);
      }
    } catch (err) {
      signal?.throwIfAborted();
      appLogger.warn(`[ZIP Export] Failed to add image: ${name}`, err);
    }
    if (++count % 10 === 0) {
      const percent = 25 + Math.round((count / imageNames.length) * 50);
      onProgress?.(percent, `Adding images (${count}/${imageNames.length})...`);
    }
  }
}

export async function exportReconstructionZipFromWriters(
  fileWriters: ReconstructionZipFileWriters,
  options: ZipExportOptions,
  imageFiles?: Map<string, File> | null,
  onProgress?: ZipExportProgressCallback
): Promise<Blob> {
  const { signal } = options;
  signal?.throwIfAborted();
  const files: Record<string, Uint8Array | Blob> = {};
  const extension = options.format === 'binary' ? 'bin' : 'txt';

  onProgress?.(5, 'Exporting cameras...');
  files[`sparse/0/cameras.${extension}`] = fileWriters.writeCameras();
  onProgress?.(10, 'Exporting images...');
  files[`sparse/0/images.${extension}`] = fileWriters.writeImages();
  onProgress?.(15, 'Exporting points3D...');
  files[`sparse/0/points3D.${extension}`] = fileWriters.writePoints3D();

  onProgress?.(20, 'Exporting rig data...');
  if (fileWriters.writeRigs) files[`sparse/0/rigs.${extension}`] = fileWriters.writeRigs();
  if (fileWriters.writeFrames) files[`sparse/0/frames.${extension}`] = fileWriters.writeFrames();

  const images = options.includeImages && imageFiles?.size ? uniqueImagePaths(imageFiles) : undefined;
  const fetchedImageNames = options.includeImages && !images && options.fetchImage && options.imageNames?.length
    ? options.imageNames
    : undefined;
  let stream = Boolean(fetchedImageNames), inputBytes = 0, overhead = 0;
  for (const [path, file] of Object.entries(files)) {
    overhead += zipEntryOverhead(path);
    if (ArrayBuffer.isView(file)) inputBytes += file.byteLength;
    else { stream = true; inputBytes += file.size; }
  }
  if (images) for (const [file, path] of images) {
    overhead += zipEntryOverhead(path);
    // A decoded video's lossless PNG size does not bound its exported JPEG.
    if (needsVideoFrameEncoding(file, path)) stream = true;
    else inputBytes += file.size;
  }

  let blob: Blob;
  if (stream || inputBytes + overhead > MAX_BUFFERED_ZIP_INPUT) {
    const level = options.compressionLevel === undefined ? 0 : normalizeZipCompressionLevel(options.compressionLevel);
    const output = await stageStreamingZip(signal ?? new AbortController().signal, async (add, exportSignal) => {
      for (const [path, file] of Object.entries(files)) {
        await add(path, ArrayBuffer.isView(file) ? new Blob([file as Uint8Array<ArrayBuffer>]) : file);
      }
      if (images) await addImageFilesToZip(images, add, onProgress, exportSignal);
      else if (fetchedImageNames && options.fetchImage) {
        await addFetchedImagesToZip(fetchedImageNames, options.fetchImage, add, onProgress, exportSignal);
      }
      onProgress?.(85, 'Finishing ZIP...');
    }, { level, minimumBytes: level === 0 ? inputBytes : 0 });
    blob = output.blob;
  } else {
    // The compression worker transfers ownership. Never detach the caller's arrays.
    const bytes: ZipFiles = {};
    for (const [path, data] of Object.entries(files)) bytes[path] = new Uint8Array(data as Uint8Array);
    if (images) await addImageFilesToZip(images, async (path, file) => {
      try {
        const buffer = await awaitWithAbort(file.arrayBuffer(), signal);
        signal?.throwIfAborted();
        bytes[path] = new Uint8Array(buffer);
      } catch (err) {
        signal?.throwIfAborted();
        appLogger.warn(`[ZIP Export] Failed to add image: ${path}`, err);
      }
    }, onProgress, signal);
    onProgress?.(85, 'Compressing...');
    blob = await compressZip(bytes, { signal, level: options.compressionLevel });
  }
  try {
    signal?.throwIfAborted();
    onProgress?.(100, 'Done');
    signal?.throwIfAborted();
    return blob;
  } catch (error) {
    await disposeExport(blob);
    throw error;
  }
}

export async function downloadReconstructionZipFromWriters(
  fileWriters: ReconstructionZipFileWriters,
  options: ZipExportOptions,
  imageFiles?: Map<string, File> | null,
  onProgress?: ZipExportProgressCallback,
  filename: string = 'reconstruction.zip'
): Promise<void> {
  const blob = await exportReconstructionZipFromWriters(
    fileWriters,
    options,
    imageFiles,
    onProgress
  );

  await downloadExport(blob, filename, options.signal);
}
