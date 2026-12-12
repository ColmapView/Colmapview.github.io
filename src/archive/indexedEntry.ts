import { readSceneFile, releaseUninstalledSceneFile } from '../utils/sceneFiles';
import type { ArchiveBackend } from './backend';
import { archiveFileType, type ArchiveByteSource } from './byteSource';
import { MAX_GEOMETRY_MEMBER_BYTES } from './geometryLimits';
import { ARCHIVE_ENTRY_SIZE_LIMIT, type ArchiveMetadata, type ArchiveStream } from './protocol';

/** Keep the existing cap for non-model data and for every compressed member. */
export function canStreamModel({ path, size }: ArchiveMetadata, compressed: boolean): boolean {
  // Manifest geometry receipts consume up to this many bytes after reader.close().
  const stream = size > MAX_GEOMETRY_MEMBER_BYTES
    && /(?:\.(?:ply|sog|spz)|(?:^|[/\\])(?:points3D|images)\.(?:bin|txt))$/i.test(path);
  if (size > ARCHIVE_ENTRY_SIZE_LIMIT && (!stream || compressed)) throw new Error('An archive entry exceeds the 2 GiB extraction limit.');
  return stream;
}

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export function entryFile({ path, lastModified }: ArchiveMetadata, parts: BlobPart[]): File {
  return new File(parts, fileName(path), { type: archiveFileType(path), lastModified });
}

export async function assembleEntry(
  entry: ArchiveMetadata, shouldStream: boolean, chunks: AsyncGenerator<Uint8Array<ArrayBuffer>>, original?: Blob,
): Promise<File | ArchiveStream> {
  if (original || !shouldStream) {
    // Even when reusing a stored ZIP slice, exhaust the generator for size and CRC checks.
    const parts: BlobPart[] = original ? [original] : [];
    for await (const bytes of chunks) if (!original) parts.push(bytes);
    return entryFile(entry, parts);
  }

  // Advance only when the receiver is ready to write another chunk.
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await chunks.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel() { await chunks.return(undefined); },
  }, { highWaterMark: 0 });
  const { path, size, lastModified } = entry;
  return { path, size, lastModified, stream };
}

/** The reader owns staged files only until the installed scene adopts them. */
export class ArchiveEntryFiles {
  private readonly staged = new Set<File>();

  async consume(entry: ArchiveStream, signal: AbortSignal): Promise<File> {
    const { stream, path, size, lastModified } = entry;
    const response = new Response(stream, { headers: { 'content-type': archiveFileType(path), 'content-length': String(size) } });
    const file = await readSceneFile(response, fileName(path), { signal, lastModified });
    if (signal.aborted || file.size !== size) {
      await releaseUninstalledSceneFile(file);
      signal.throwIfAborted();
      throw new Error('Archive entry was incomplete.');
    }
    this.staged.add(file);
    return file;
  }

  async close(): Promise<void> {
    await Promise.all(Array.from(this.staged, releaseUninstalledSceneFile));
    this.staged.clear();
  }
}

export abstract class IndexedArchiveBackend<Entry extends ArchiveMetadata> implements ArchiveBackend {
  protected readonly source: ArchiveByteSource;
  protected readonly entries = new Map<string, Entry>();
  private readonly files = new ArchiveEntryFiles();

  constructor(source: ArchiveByteSource) { this.source = source; }
  abstract list(signal: AbortSignal): Promise<ArchiveMetadata[]>;
  abstract readEntry(path: string, signal: AbortSignal): Promise<File | ArchiveStream>;

  protected metadata(): ArchiveMetadata[] {
    return Array.from(this.entries.values(), ({ path, size, lastModified }) => ({ path, size, lastModified }));
  }

  async extract(path: string, signal: AbortSignal): Promise<File> {
    const result = await this.readEntry(path, signal);
    return 'path' in result ? this.files.consume(result, signal) : result;
  }

  async close(): Promise<void> {
    this.entries.clear();
    await this.files.close();
  }
}
