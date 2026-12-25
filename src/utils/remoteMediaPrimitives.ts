import { encodeUrlPath } from './urlUtils';

export const MAX_CAMERA_MEDIA_BYTES = 64 * 1024 * 1024;

export const isAbsoluteResourceUrl = (path: string): boolean => /^https?:\/\//i.test(path);

export function imageResourceUrl(baseUrl: string, path: string): string {
  return isAbsoluteResourceUrl(path) ? path : new URL(encodeUrlPath(path), baseUrl).href;
}

export interface BoundedReadErrorFactory {
  (code: 'IMPORT_LIMIT_EXCEEDED' | 'SOURCE_ACCESS_FAILED', message: string): never;
}

const defaultBoundedReadError: BoundedReadErrorFactory = (code, message) => {
  const err = new Error(message) as Error & { code?: string };
  err.code = code;
  throw err;
};

/** Bound actual streamed bytes, including hosts that hide or misreport Content-Length. */
export async function readBoundedResponseBytes(
  response: Response,
  name: string,
  maxBytes: number,
  signal?: AbortSignal,
  onError: BoundedReadErrorFactory = defaultBoundedReadError,
): Promise<Uint8Array<ArrayBuffer>[]> {
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel().catch(() => {});
    return onError('IMPORT_LIMIT_EXCEEDED', `${name} exceeds the ${Math.round(maxBytes / 1024 / 1024)} MiB read budget.`);
  }
  if (!response.body) return onError('SOURCE_ACCESS_FAILED', `No response body for ${name}.`);
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  const cancel = () => { void reader.cancel(signal?.reason).catch(() => {}); };
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) return onError('IMPORT_LIMIT_EXCEEDED', `${name} exceeds its read budget.`);
      chunks.push(
        value.buffer instanceof ArrayBuffer && value.byteOffset === 0 && value.byteLength === value.buffer.byteLength
          ? (value as Uint8Array<ArrayBuffer>)
          : new Uint8Array(value)
      );
    }
    signal?.throwIfAborted();
    return chunks;
  } finally {
    signal?.removeEventListener('abort', cancel);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
