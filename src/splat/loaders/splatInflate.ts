import { awaitWithAbort } from '../../utils/awaitWithAbort';

const READ_BYTES = 1024 * 1024;
// A single DEFLATE input can expand ~1032x before the next backpressure check.
const INFLATE_BYTES = 4096;

/** Do not feed browser-dependent (potentially huge) Blob.stream chunks to zlib. */
export async function* inflateSplat(file: Blob, format: 'gzip' | 'deflate-raw', label: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (typeof DecompressionStream === 'undefined') throw new Error(`${label} needs browser streaming decompression.`);
  let offset = 0, cursor = 0;
  let window = new Uint8Array();
  const compressed = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller) {
      signal?.throwIfAborted();
      if (cursor === window.length) {
        if (offset === file.size) { controller.close(); return; }
        const end = Math.min(file.size, offset + READ_BYTES);
        window = new Uint8Array(await awaitWithAbort(file.slice(offset, end).arrayBuffer(), signal));
        if (window.length !== end - offset) throw new Error(`Incomplete ${label} data.`);
        offset = end;
        cursor = 0;
      }
      const next = Math.min(window.length, cursor + INFLATE_BYTES);
      controller.enqueue(window.subarray(cursor, next));
      cursor = next;
    },
  });
  const reader = compressed.pipeThrough(new DecompressionStream(format)).getReader();
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) return;
      yield value;
    }
  } catch (cause) {
    signal?.throwIfAborted();
    throw new Error(`Invalid or incomplete ${label} compressed data.`, { cause });
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
