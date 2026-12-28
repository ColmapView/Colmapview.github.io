import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubGoogleDriveHost } from '../../test/googleDriveHosting';
import { createGoogleDriveAuth, GOOGLE_DRIVE_SCOPE } from '../googleDrive/auth';
import { createDriveUploadClient, DRIVE_UPLOAD_CHUNK_BYTES, uploadDriveChunk, validateDriveUploadUrl, type DriveUploadRequest } from './googleDriveUpload';

const fileId = 'DRIVE_FILE_123456789';
const session = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=fixture';
beforeEach(() => { vi.stubGlobal('Blob', NodeBlob); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
function clientWith(responses: Response[]) {
  const request = vi.fn<DriveUploadRequest>().mockImplementation(async () => responses.shift()!);
  const expireSession = vi.fn();
  return { request, expireSession, client: createDriveUploadClient({ getAccessToken: () => 'upload-test-token', expireSession, fetchImpl: request, uploadImpl: request }) };
}

describe('Drive resumable upload transport', () => {
  it('blocks metadata, sharing, and chunks on disabled hosts before reading a token or calling transports', async () => {
    stubGoogleDriveHost('https://preview.colmap-webview.pages.dev');
    const request = vi.fn();
    const getAccessToken = vi.fn(() => 'injected-upload-token');
    const client = createDriveUploadClient({ getAccessToken, fetchImpl: request, uploadImpl: request });
    const signal = new AbortController().signal;
    await expect(client.owner(signal)).rejects.toThrow('available at');
    await expect(client.share(fileId, signal)).rejects.toThrow('available at');
    await expect(client.chunk(session, new Blob(['zip']), 0, signal, () => {})).rejects.toThrow('available at');
    expect(request).not.toHaveBeenCalled();
    expect(getAccessToken).not.toHaveBeenCalled();
  });
  it('blocks direct XHR uploads and explicitly disabled loopback API requests', async () => {
    const xhr = vi.fn();
    vi.stubGlobal('XMLHttpRequest', xhr);
    vi.stubEnv('VITE_GOOGLE_DRIVE_ENABLED', 'false');
    await expect(uploadDriveChunk(session, { body: new Blob(['zip']) })).rejects.toThrow('available at');
    const { client, request } = clientWith([]);
    await expect(client.generateId(new AbortController().signal)).rejects.toThrow('available at');
    expect(xhr).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
  it('requires a configured OAuth client in production but does not require Picker-only fields for publishing', async () => {
    stubGoogleDriveHost('https://colmapview.opsiclear.com', { production: true });
    vi.stubEnv('VITE_GOOGLE_DRIVE_CLIENT_ID', '');
    vi.stubEnv('VITE_GOOGLE_DRIVE_API_KEY', '');
    vi.stubEnv('VITE_GOOGLE_DRIVE_APP_ID', '');
    const { client, request } = clientWith([Response.json({ user: { permissionId: 'owner' } })]);
    await expect(client.owner(new AbortController().signal)).rejects.toThrow('not configured');
    const xhr = vi.fn();
    vi.stubGlobal('XMLHttpRequest', xhr);
    await expect(uploadDriveChunk(session, { body: new Blob(['zip']) })).rejects.toThrow('not configured');
    expect(request).not.toHaveBeenCalled();
    expect(xhr).not.toHaveBeenCalled();
    vi.stubEnv('VITE_GOOGLE_DRIVE_CLIENT_ID', '123456-client.apps.googleusercontent.com');
    await expect(client.owner(new AbortController().signal)).resolves.toBe('owner');
    expect(request).toHaveBeenCalledOnce();
  });

  it('creates a ZIP session with a fixed ID and operation marker, then uses the server’s acknowledged offset', async () => {
    const { client, request } = clientWith([new Response(null, { headers: { Location: session } }),
      new Response(null, { status: 308, headers: { Range: 'bytes=0-4194303' } }), new Response('{}')]);
    const signal = new AbortController().signal;
    expect(await client.start(fileId, 'dataset.zip', 'operation-id', DRIVE_UPLOAD_CHUNK_BYTES + 13, signal)).toBe(session);
    const create = request.mock.calls[0][1];
    expect(JSON.parse(create.body as string)).toMatchObject({ id: fileId, name: 'dataset.zip', mimeType: 'application/zip', appProperties: { colmapviewOperation: 'operation-id' } });
    const blob = new Blob([new Uint8Array(DRIVE_UPLOAD_CHUNK_BYTES + 13)]);
    expect(await client.chunk(session, blob, 0, signal, () => {})).toEqual({ complete: false, offset: 4194304 });
    expect(new Headers(request.mock.calls[1][1].headers).get('Content-Range')).toBe(`bytes 0-${DRIVE_UPLOAD_CHUNK_BYTES - 1}/${blob.size}`);
    expect((request.mock.calls[1][1].body as Blob).size).toBe(DRIVE_UPLOAD_CHUNK_BYTES);
    expect(await client.chunk(session, blob, 4194304, signal, () => {})).toEqual({ complete: true, offset: blob.size });
    for (const [, init] of request.mock.calls) {
      expect(init.credentials).toBe('omit');
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer upload-test-token');
    }
  });
  it.each(['https://evil.test/upload?upload_id=bad', 'http://www.googleapis.com/upload/drive/v3/files?upload_id=bad',
    'https://www.googleapis.com/drive/v3/files?upload_id=bad', 'https://user:password@www.googleapis.com/upload/drive/v3/files?upload_id=bad'])('rejects an untrusted upload address without sending credentials: %s', async url => {
    const { client, request } = clientWith([]);
    await expect(client.status(url, 20, new AbortController().signal)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
    expect(() => validateDriveUploadUrl(url)).toThrow();
  });
  it('queries prior upload status without a body and distinguishes an expired session from zero received bytes', async () => {
    const { client, request } = clientWith([new Response(null, { status: 308 }), new Response(null, { status: 404 })]);
    expect(await client.status(session, 20, new AbortController().signal)).toEqual({ complete: false, offset: 0 });
    expect(new Headers(request.mock.calls[0][1].headers).get('Content-Range')).toBe('bytes */20');
    expect(request.mock.calls[0][1].body).toBeUndefined();
    await expect(client.status(session, 20, new AbortController().signal)).rejects.toMatchObject({ status: 404 });
  });
  it.each(['invalid', 'bytes=4-8', 'bytes=0-19', 'bytes=0-9007199254740993'])('rejects invalid or impossible acknowledgements: %s', async range => {
    const { client } = clientWith([new Response(null, { status: 308, headers: { Range: range } })]);
    await expect(client.status(session, 20, new AbortController().signal)).rejects.toThrow('invalid upload progress');
  });
  it('expires rejected credentials and presents safe quota/permission errors without provider data', async () => {
    const { client, expireSession } = clientWith([new Response('secret provider URL', { status: 401 }), new Response('other secret', { status: 403 }), new Response(null, { status: 429 })]);
    await expect(client.owner(new AbortController().signal)).rejects.toThrow('sign-in expired');
    expect(expireSession).toHaveBeenCalledOnce();
    await expect(client.owner(new AbortController().signal)).rejects.toThrow('available storage');
    await expect(client.owner(new AbortController().signal)).rejects.toThrow('limiting requests');
  });
  it('refuses signed-out and cancelled requests before calling the API', async () => {
    const request = vi.fn();
    const client = createDriveUploadClient({ getAccessToken: () => null, fetchImpl: request });
    await expect(client.generateId(new AbortController().signal)).rejects.toThrow('Sign in');
    const controller = new AbortController(); controller.abort();
    await expect(client.owner(controller.signal)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  it('enables reader link access only, with discovery disabled', async () => {
    const { client, request } = clientWith([new Response('{}')]);
    await client.share(fileId, new AbortController().signal);
    expect(JSON.parse(request.mock.calls[0][1].body as string)).toEqual({ type: 'anyone', role: 'reader', allowFileDiscovery: false });
  });
  /** Replays Drive's answers through XMLHttpRequest's onload, as a browser delivers them. */
  function stubDriveXhr(replies: Array<{ status: number; headers: string; body?: string }>) {
    const sent: Array<{ method: string; url: string; headers: Record<string, string>; size: number }> = [];
    class DriveXhrFixture {
      upload: { onprogress?: (event: { loaded: number }) => void } = {};
      onprogress?: () => void; onload?: () => void; onerror?: () => void;
      responseType = ''; status = 0; response: ArrayBuffer | null = null;
      private method = ''; private url = ''; private headers: Record<string, string> = {}; private replyHeaders = '';
      abort = vi.fn();
      open(method: string, url: string) { this.method = method; this.url = url; }
      setRequestHeader(name: string, value: string) { this.headers[name.toLowerCase()] = value; }
      getAllResponseHeaders() { return this.replyHeaders; }
      send(body: Blob) {
        sent.push({ method: this.method, url: this.url, headers: this.headers, size: body.size });
        const reply = replies.shift()!;
        queueMicrotask(() => {
          this.upload.onprogress?.({ loaded: body.size });
          this.status = reply.status;
          this.replyHeaders = reply.headers;
          this.response = new TextEncoder().encode(reply.body ?? '').buffer;
          this.onload?.();
        });
      }
    }
    vi.stubGlobal('XMLHttpRequest', DriveXhrFixture);
    return sent;
  }
  it('reads a resumable 308’s Range and a final 200 through the browser upload transport', async () => {
    const sent = stubDriveXhr([
      { status: 308, headers: `range: bytes=0-${DRIVE_UPLOAD_CHUNK_BYTES - 1}\r\nx-guploader-uploadid: fixture:1\r\ncontent-length: 0\r\n` },
      { status: 200, headers: 'content-type: application/json; charset=UTF-8\r\n', body: `{"id":"${fileId}"}` },
    ]);
    // No uploadImpl: chunks take the real XMLHttpRequest path.
    const client = createDriveUploadClient({ getAccessToken: () => 'upload-test-token', fetchImpl: vi.fn() });
    const blob = new Blob([new Uint8Array(DRIVE_UPLOAD_CHUNK_BYTES + 13)]);
    const progress = vi.fn();
    const signal = new AbortController().signal;
    expect(await client.chunk(session, blob, 0, signal, progress)).toEqual({ complete: false, offset: DRIVE_UPLOAD_CHUNK_BYTES });
    expect(await client.chunk(session, blob, DRIVE_UPLOAD_CHUNK_BYTES, signal, progress)).toEqual({ complete: true, offset: blob.size });
    expect(sent).toEqual([
      { method: 'PUT', url: session, size: DRIVE_UPLOAD_CHUNK_BYTES, headers: { authorization: 'Bearer upload-test-token',
        'content-range': `bytes 0-${DRIVE_UPLOAD_CHUNK_BYTES - 1}/${blob.size}`, 'content-type': 'application/zip' } },
      { method: 'PUT', url: session, size: 13, headers: { authorization: 'Bearer upload-test-token',
        'content-range': `bytes ${DRIVE_UPLOAD_CHUNK_BYTES}-${blob.size - 1}/${blob.size}`, 'content-type': 'application/zip' } },
    ]);
    expect(progress.mock.calls.map(([bytes]) => bytes)).toEqual([DRIVE_UPLOAD_CHUNK_BYTES, 13]);
  });
  it('rejects an upload response that cannot become a Response instead of leaving the chunk pending', async () => {
    // A 204 cannot carry the (empty) array buffer XHR always hands back.
    stubDriveXhr([{ status: 204, headers: '' }]);
    await expect(uploadDriveChunk(session, { method: 'PUT', body: new Blob(['zip']) })).rejects.toMatchObject({
      name: 'GoogleDrivePublishError', message: 'Google Drive returned an unreadable upload response. Retry to check the upload.' });
  });
  it('keeps active XHR uploads alive beyond the inactivity deadline and cleans up on cancellation', async () => {
    vi.useFakeTimers();
    const instances: UploadFixture[] = [];
    class UploadFixture {
      upload: { onprogress?: (event: { loaded: number }) => void } = {};
      abort = vi.fn(); open = vi.fn(); setRequestHeader = vi.fn(); send = vi.fn();
      constructor() { instances.push(this); }
    }
    vi.stubGlobal('XMLHttpRequest', UploadFixture);
    const controller = new AbortController();
    const progress = vi.fn();
    try {
      const pending = uploadDriveChunk(session, { body: new Blob(['zip']), signal: controller.signal }, progress);
      const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
      for (let i = 0; i < 3; i++) {
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        instances[0].upload.onprogress!({ loaded: i + 1 });
      }
      expect(instances[0].abort).not.toHaveBeenCalled();
      expect(progress.mock.calls.map(([bytes]) => bytes)).toEqual([1, 2, 3]);
      controller.abort(); await rejected;
      expect(instances[0].abort).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});

describe('Drive publishing session on a rejected request', () => {
  // Uses the same per-file session contract as reading and publication.
  const auth = createGoogleDriveAuth();
  const signIn = (token: string) => auth.connect('123456-client.apps.googleusercontent.com', {
    initTokenClient: config => ({ requestAccessToken: () => config.callback({ access_token: token, token_type: 'Bearer', expires_in: 3600, scope: GOOGLE_DRIVE_SCOPE }) }),
  });
  const client = (request: DriveUploadRequest) => createDriveUploadClient({
    getAccessToken: auth.getAccessToken, expireSession: auth.expire, fetchImpl: request, uploadImpl: request,
  });
  afterEach(() => { auth.disconnect(); });

  it('keeps a newer sign-in connected when an older chunk upload answers 401', async () => {
    signIn('older-upload-token');
    let answer!: (response: Response) => void;
    const request = vi.fn<DriveUploadRequest>(() => new Promise(resolve => { answer = resolve; }));
    const upload = client(request).chunk(session, new Blob(['zip']), 0, new AbortController().signal, () => {});
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(new Headers(request.mock.calls[0][1].headers).get('Authorization')).toBe('Bearer older-upload-token');
    signIn('newer-upload-token');
    answer(new Response(null, { status: 401 }));
    await expect(upload).rejects.toMatchObject({ status: 401, message: 'Google Drive sign-in expired. Reconnect the same account, then retry.' });
    expect(auth.getSnapshot()).toEqual({ status: 'connected', error: null });
    expect(auth.getAccessToken()).toBe('newer-upload-token');
  });

  it('still expires the session whose request answers 401', async () => {
    signIn('rejected-upload-token');
    const request = vi.fn<DriveUploadRequest>(async () => new Response(null, { status: 401 }));
    await expect(client(request).owner(new AbortController().signal)).rejects.toMatchObject({ status: 401 });
    expect(auth.getSnapshot()).toEqual({ status: 'disconnected', error: 'Google Drive sign-in expired. Sign in again to continue.' });
    expect(auth.getAccessToken()).toBeNull();
  });
});
