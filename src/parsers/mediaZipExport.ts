import { appLogger } from '../utils/logger';
import { awaitWithAbort } from '../utils/awaitWithAbort';
import { compressZip, type ZipFiles } from './zipCompression';
import { MAX_BUFFERED_ZIP_INPUT, zipEntryOverhead } from './zipExportPolicy';
import { stageStreamingZip } from './streamingZipExport';

export interface MediaZipExportSummary {
  total: number;
  exported: number;
  failed: number;
}

export interface MediaZipExportResult {
  blob: Blob;
  summary: MediaZipExportSummary;
}

export class MediaZipPathConflictError extends Error {
  constructor(path: string) {
    super(`Multiple files would be exported as "${path}".`);
    this.name = 'MediaZipPathConflictError';
  }
}

interface MediaZipExportOptions {
  kind: 'Image' | 'Mask';
  imageNames: string[];
  fetchFile: (imageName: string, signal?: AbortSignal) => Promise<File | null>;
  toZipPath: (imageName: string) => string;
  prepareFile?: (file: File, signal?: AbortSignal) => Promise<Blob>;
  onProgress?: (percent: number, message?: string) => void;
  signal?: AbortSignal;
}

export async function exportMediaZip({
  kind,
  imageNames,
  fetchFile,
  toZipPath,
  prepareFile,
  onProgress,
  signal,
}: MediaZipExportOptions): Promise<MediaZipExportResult> {
  signal?.throwIfAborted();
  // Validate every output path before fetching so a collision cannot overwrite an entry.
  const paths = new Set<string>();
  const entries = imageNames.map((imageName) => {
    const path = toZipPath(imageName);
    if (paths.has(path)) throw new MediaZipPathConflictError(path);
    paths.add(path);
    return { imageName, path };
  });
  let processed = 0, exported = 0;
  let activeSignal = signal;
  async function* media() {
    for (const { imageName, path } of entries) {
      activeSignal?.throwIfAborted();
      let skipped = false, body: Blob | undefined;
      try {
        const file = await awaitWithAbort(fetchFile(imageName, activeSignal), activeSignal);
        activeSignal?.throwIfAborted();
        if (file) body = prepareFile ? await awaitWithAbort(prepareFile(file, activeSignal), activeSignal) : file;
        else skipped = true;
      } catch (err) {
        activeSignal?.throwIfAborted();
        appLogger.warn(`[${kind} Export] Failed to process ${imageName}:`, err);
      }
      if (body) yield { path, body, imageName };
      const percent = Math.round((++processed / entries.length) * 100);
      if (skipped) onProgress?.(percent, `Skipped: ${imageName}`);
      else onProgress?.(percent);
    }
  }

  const zipData: ZipFiles = {};
  let totalBytes = 0, overhead = 0, blob: Blob | undefined;
  const source = media();
  for await (const { path, body, imageName } of source) {
    overhead += zipEntryOverhead(path);
    if (totalBytes + body.size + overhead > MAX_BUFFERED_ZIP_INPUT) {
      // Flush only the bounded prefix. Keep consuming the same iterator so neither
      // remote fetches nor JPEG conversions are restarted at the storage boundary.
      const output = await stageStreamingZip(signal ?? new AbortController().signal, async (add, exportSignal) => {
        activeSignal = exportSignal;
        for (const key in zipData) {
          await add(key, new Blob([zipData[key]]));
          delete zipData[key];
        }
        await add(path, body);
        exported++;
        for await (const entry of source) {
          await add(entry.path, entry.body);
          exported++;
        }
      }, { minimumBytes: totalBytes + body.size });
      blob = output.blob;
      break;
    }
    try {
      const bytes = await awaitWithAbort(body.arrayBuffer(), signal);
      signal?.throwIfAborted();
      zipData[path] = new Uint8Array(bytes);
      totalBytes += bytes.byteLength;
      exported++;
    } catch (err) {
      signal?.throwIfAborted();
      appLogger.warn(`[${kind} Export] Failed to process ${imageName}:`, err);
    }
  }

  const summary = { total: entries.length, exported, failed: entries.length - exported };
  if (summary.failed > 0) {
    appLogger.warn(`[${kind} Export] ${summary.failed}/${summary.total} ${kind.toLowerCase()}s failed to export`);
  }

  return { blob: blob ?? await compressZip(zipData, { signal }), summary };
}
