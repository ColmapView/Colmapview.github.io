import { fetchDatasetResource } from '../../utils/fetchDatasetResource';
import { readSceneFile } from '../../archive/sceneFiles';
import { getFilenameFromUrl } from '../../utils/urlUtils';
import {
  MAX_CAMERA_MEDIA_BYTES,
  readBoundedResponseBytes as readBoundedResponseBytesCore,
} from '../../utils/remoteMediaPrimitives';
import { imageResourceUrl, leafPath } from './sourcePaths';
import { importError, type CameraDatasetSource } from '../media/importerTypes';

export { MAX_CAMERA_MEDIA_BYTES };

export function cameraSourceArchiveEntry(source: CameraDatasetSource, path: string) {
  return source.kind === 'archive' ? source.entries.get(path)
    : source.kind === 'url' ? source.archiveEntries?.get(imageResourceUrl(source.baseUrl, path)) : undefined;
}

/** Bound actual streamed bytes, including hosts that hide or misreport Content-Length. */
export async function readBoundedResponseBytes(
  response: Response,
  name: string,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>[]> {
  return readBoundedResponseBytesCore(response, name, maxBytes, signal, importError);
}

export async function readBoundedResponseFile(response: Response, name: string, maxBytes: number, signal?: AbortSignal): Promise<File> {
  const chunks = await readBoundedResponseBytes(response, name, maxBytes, signal);
  return new File(chunks, name, { type: response.headers.get('content-type') ?? 'application/octet-stream' });
}

async function fetchCameraResponse(url: string, path: string, signal?: AbortSignal): Promise<Response | null> {
  const response = await fetchDatasetResource(url, undefined, { signal });
  if (response.ok) return response;
  await response.body?.cancel().catch(() => {});
  if (response.status === 404 || response.status === 410) return null;
  return importError('SOURCE_ACCESS_FAILED', `HTTP ${response.status}: could not read ${path}.`);
}

/** Only seekable files and streamed downloads can bypass the in-memory media budget. */
export async function readCameraPlyFile(source: CameraDatasetSource, path: string, signal?: AbortSignal): Promise<File | null> {
  signal?.throwIfAborted();
  if (source.kind === 'local') return source.files.get(path) ?? null;
  if (source.kind === 'archive' || cameraSourceArchiveEntry(source, path)) {
    return readCameraSourceFile(source, path, signal);
  }
  const url = imageResourceUrl(source.baseUrl, path);
  const response = await fetchCameraResponse(url, path, signal);
  if (!response) return null;
  if (!response.body) return importError('SOURCE_ACCESS_FAILED', `No response body for ${path}.`);
  return readSceneFile(response, getFilenameFromUrl(url), { signal });
}

export async function readCameraSourceFile(source: CameraDatasetSource, path: string, signal?: AbortSignal,
  maxBytes=MAX_CAMERA_MEDIA_BYTES): Promise<File|null> {
  signal?.throwIfAborted();
  let file: File|null;
  if (source.kind==='local') file=source.files.get(path) ?? null;
  else if (source.kind==='archive' || cameraSourceArchiveEntry(source, path)) {
    const entry=cameraSourceArchiveEntry(source, path);
    if (!entry) return null;
    if (entry.size > maxBytes) return importError('IMPORT_LIMIT_EXCEEDED',`${path} exceeds its read budget.`);
    file=await entry.extract({ signal });
  } else {
    const response=await fetchCameraResponse(imageResourceUrl(source.baseUrl,path),path,signal);
    if (!response) return null;
    file=await readBoundedResponseFile(response,leafPath(path),maxBytes,signal);
  }
  signal?.throwIfAborted();
  if (file && file.size > maxBytes) return importError('IMPORT_LIMIT_EXCEEDED',`${path} exceeds its read budget.`);
  return file;
}
