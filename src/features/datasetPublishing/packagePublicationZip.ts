import { stageStreamingZip, type AddZipBlob } from '../../parsers/streamingZipExport';
import { disposeExport } from '../../archive/exportStorage';
import { ARCHIVE_SIZE_LIMIT } from '../../archive/zipValidation';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { DATASET_VIEWER_SETTINGS_FILE, serializeDatasetViewerSettings } from '../../config/datasetViewerSettings';
import { HfError } from '../shared/http';
import { publicationPath } from '../shared/publicationPaths';
import { createArchiveImageEncoder } from '../../archive/archiveService';
import { releasePublicationAsset, releasePublicationAssets, stagedPublicationAsset } from '../shared/publicationAssets';
import { summarizePublicationAssets } from '../shared/publicationSummary';
import { PUBLICATION_JPEG_QUALITY, type PreparedPublication, type PublishAsset, type PublicationImageFormat } from '../shared/types';

export type ArchiveProgress = (message: string, filesDone: number, filesTotal: number) => void;
const archiveTooLarge = () => new HfError('The dataset ZIP exceeds the 2 GiB archive limit. Use a smaller dataset or splat.', undefined, true);

/** Consume the input assets and hash the actual ZIP stream. The caller owns the result until disposeExport. */
export async function packagePublicationZip(assets: PublishAsset[], signal: AbortSignal,
  progress: ArchiveProgress, assertCurrent: () => void,
  options: { sizeLimit?: number; onChunk?: (bytes: Uint8Array) => void; imageFormat?: PublicationImageFormat;
    createImageEncoder?: () => ReturnType<typeof createArchiveImageEncoder> } = {}) {
  const sizeLimit = options.sizeLimit ?? ARCHIVE_SIZE_LIMIT;
  const check = () => { signal.throwIfAborted(); assertCurrent(); };
  let encoder: ReturnType<typeof createArchiveImageEncoder> | undefined;
  try {
    check();
    if (assets.length > 60_000) throw new HfError('This dataset has too many files for a ZIP archive.', undefined, true);
    // JPEG output size is unknown until encoding; originals must not reject a ZIP that would fit after conversion.
    if (assets.reduce((sum, asset) => sum + (options.imageFormat === 'jpeg' && asset.kind === 'image'
      ? 0 : asset.size ?? asset.estimatedSize ?? 0), 0) > sizeLimit) throw archiveTooLarge();
    const paths = assets.map(asset => publicationPath(asset.path));
    if (new Set(paths.map(path => path.normalize('NFC'))).size !== paths.length) throw new HfError('Two selected files use the same ZIP path.', undefined, true);
    const files: Array<{ path: string; size: number }> = [];
    const minimumBytes = assets.reduce((sum, asset) => sum + (options.imageFormat === 'jpeg' && asset.kind === 'image'
      ? 0 : asset.size ?? 0), 0);
    let total = 0;
    const writeEntries = async (add: AddZipBlob, exportSignal: AbortSignal) => {
      for (const [index, asset] of assets.entries()) {
        check();
        progress(`Packaging ${asset.path}…`, index, assets.length);
        check();
        const original = await awaitWithAbort(asset.open(exportSignal), exportSignal);
        check();
        const toJpeg = options.imageFormat === 'jpeg' && asset.kind === 'image';
        if (!toJpeg && original.size + total > sizeLimit) throw archiveTooLarge();
        if (asset.size !== null && asset.size !== original.size) throw new HfError(`The source file ${asset.path} changed. Publish again.`, undefined, true);
        let blob = original;
        if (toJpeg) {
          progress(`Converting ${asset.path} to JPEG…`, index, assets.length);
          check();
          encoder ??= options.createImageEncoder?.() ?? createArchiveImageEncoder({ signal: exportSignal });
          try { blob = await encoder.encode(original, PUBLICATION_JPEG_QUALITY, exportSignal); }
          catch (error) {
            exportSignal.throwIfAborted();
            check();
            throw new HfError(`JPEG conversion failed for ${asset.path}: ${error instanceof Error ? error.message : 'Choose Source formats instead.'}`, undefined, true);
          }
          check();
          if (blob.size + total > sizeLimit) throw archiveTooLarge();
        }
        await add(paths[index], blob);
        check();
        files.push({ path: paths[index], size: blob.size });
        await releasePublicationAsset(asset);
        progress(`Packaged ${asset.path}`, index + 1, assets.length);
      }
    };
    const output = await stageStreamingZip(signal, async (add, exportSignal) => {
      // Finish the encoder before committing the archive so a failed close cannot orphan it.
      try { await writeEntries(add, exportSignal); }
      finally { await encoder?.close(); }
      check();
    }, { minimumBytes, onChunk: bytes => {
      check();
      total += bytes.byteLength;
      if (total > sizeLimit) throw archiveTooLarge();
      options.onChunk?.(bytes);
    } });
    return { blob: output.blob, files };
  } catch (error) {
    await releasePublicationAssets(assets);
    throw error;
  }
}

/** Repositories retain a cover and settings sidecar; object storage needs only the ZIP. */
export async function packageZipPublication(prepared: PreparedPublication, signal: AbortSignal,
  progress: (message: string) => void, assertCurrent: () => void,
  options: { repositorySidecars?: boolean } = {}): Promise<PreparedPublication> {
  const payload = options.repositorySidecars ? prepared.assets.filter(asset => asset.kind !== 'preview') : prepared.assets;
  const sidecars = options.repositorySidecars ? prepared.assets.filter(asset => asset.kind === 'preview') : [];
  let archive: Blob | undefined;
  try {
    const { blob, files } = await packagePublicationZip(payload, signal, message => progress(message), assertCurrent,
      { imageFormat: prepared.imageFormat });
    archive = blob;
    signal.throwIfAborted(); assertCurrent();
    const path = 'dataset.zip';
    if (options.repositorySidecars) {
      const settings = new Blob([serializeDatasetViewerSettings(prepared.viewerState)]);
      sidecars.push({ path: DATASET_VIEWER_SETTINGS_FILE, kind: 'viewer-state', size: settings.size,
        open: async target => { target.throwIfAborted(); return settings; } });
    }
    const summary = summarizePublicationAssets(prepared, 'zip');
    if (options.repositorySidecars) summary.viewerSettings = true;
    return { ...prepared, archive: { path, size: blob.size, files, summary },
      assets: [stagedPublicationAsset(path, 'archive', blob), ...sidecars] };
  } catch (error) {
    if (archive) await disposeExport(archive);
    await releasePublicationAssets(sidecars);
    throw error;
  }
}
