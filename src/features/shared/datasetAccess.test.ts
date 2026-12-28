import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hfAuth, type HfAuthState } from './huggingfaceAuth';
import { checkHuggingFaceDatasetAccess, fetchHuggingFaceDatasetRequest } from './datasetAccess';
import { HfError } from './http';
import { fetchDatasetResource } from '../../utils/fetchDatasetResource';
import { downloadZip } from '../../archive/zipDownload';
import { UrlMediaScheduler } from '../../utils/urlMediaScheduler';
import { getOrLoadFrustumBitmap } from '../../hooks/frustumTextureCache';
import { startOptionalDatasetViewerSettings } from '../../dataset/loading/urlLoaderViewerState';
import { appLogger } from '../../utils/logger';

vi.mock('./huggingfaceAuth', () => ({ hfAuth: { getReadAccessToken: vi.fn(), getSnapshot: vi.fn(), expire: vi.fn() } }));
const root = 'https://huggingface.co/datasets/owner/scene/resolve/main/';
const info = 'https://huggingface.co/api/datasets/owner/scene';
const request = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const authorization = (init?: RequestInit) => new Headers(init?.headers).get('Authorization');

function connected(token = 'test-private-access') {
  const state: HfAuthState = { status: 'connected', identity: { username: 'owner' }, error: null };
  vi.mocked(hfAuth.getSnapshot).mockReturnValue(state);
  vi.mocked(hfAuth.getReadAccessToken).mockReturnValue(token);
  return state;
}

beforeEach(() => {
  vi.clearAllMocks();
  request.mockReset();
  vi.stubGlobal('fetch', request);
  vi.mocked(hfAuth.getSnapshot).mockReturnValue({ status: 'disconnected', identity: null, error: null });
  vi.mocked(hfAuth.getReadAccessToken).mockReturnValue(null);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const CONTINUE_AFTER_FAILED_CHECK = '[Hugging Face] Dataset access check failed; continuing with the dataset files.';

describe('Hugging Face private dataset reads', () => {
  it('checks access using only the privacy expansion and discards the body without reading metadata', async () => {
    const pull = vi.fn();
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ pull, cancel }, { highWaterMark: 0 }));
    const json = vi.spyOn(response, 'json');
    const text = vi.spyOn(response, 'text');
    const fetchImpl = vi.fn(async () => response);
    await expect(checkHuggingFaceDatasetAccess(info + '?expand=siblings&expand%5B%5D=cardData', fetchImpl)).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(info + '?expand=private');
    expect(pull).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
    expect(text).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('keeps the lean public preflight anonymous even when connected', async () => {
    connected();
    request.mockResolvedValueOnce(Response.json({ id: 'owner/scene', private: false }));
    await checkHuggingFaceDatasetAccess(info, url => fetchDatasetResource(url));
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0][0]).toBe(info + '?expand=private');
    expect(authorization(request.mock.calls[0][1])).toBeNull();
    expect(hfAuth.getReadAccessToken).not.toHaveBeenCalled();
  });

  it.each([401, 403, 404])('preserves private authorization fallback for the lean preflight (%s)', async status => {
    connected();
    request.mockResolvedValueOnce(new Response(null, { status }))
      .mockResolvedValueOnce(Response.json({ id: 'owner/scene', private: true }));
    await checkHuggingFaceDatasetAccess(info, url => fetchDatasetResource(url));
    expect(request.mock.calls.map(([url]) => url)).toEqual([info + '?expand=private', info + '?expand=private']);
    expect(authorization(request.mock.calls[0][1])).toBeNull();
    expect(authorization(request.mock.calls[1][1])).toBe('Bearer test-private-access');
    expect(hfAuth.expire).not.toHaveBeenCalled();
  });

  it('keeps public reads anonymous even when connected', async () => {
    connected();
    request.mockResolvedValue(new Response('public'));
    expect(await (await fetchDatasetResource(root + 'cameras.bin')).text()).toBe('public');
    expect(request).toHaveBeenCalledOnce();
    expect(authorization(request.mock.calls[0][1])).toBeNull();
    expect(request.mock.calls[0][1]?.credentials).toBe('omit');
    expect(hfAuth.getReadAccessToken).not.toHaveBeenCalled();
  });

  it.each([401, 403, 404])('retries a private %s with a header token and preserves Range', async status => {
    connected();
    const cancel = vi.fn();
    request.mockResolvedValueOnce(new Response(new ReadableStream({ cancel }), { status }))
      .mockResolvedValueOnce(new Response('private', { status: 206 }));
    const response = await fetchDatasetResource(root + 'splats/scene.ply', undefined, { headers: { Range: 'bytes=0-63' } });
    expect(await response.text()).toBe('private');
    expect(cancel).toHaveBeenCalledOnce();
    const init = request.mock.calls[1][1];
    expect(authorization(init)).toBe('Bearer test-private-access');
    expect(new Headers(init?.headers).get('Range')).toBe('bytes=0-63');
    expect(init).toMatchObject({ credentials: 'omit', cache: 'no-store' });
    expect(request.mock.calls.map(([url]) => url)).toEqual([root + 'splats/scene.ply', root + 'splats/scene.ply']);
  });

  it('reuses private routing for lazy media, then resets it on reconnect and for other repos', async () => {
    connected();
    request.mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ id: 'owner/scene' }))
      .mockResolvedValueOnce(new Response('image'))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response('new session'))
      .mockResolvedValueOnce(new Response('another public repo'));
    await checkHuggingFaceDatasetAccess(info, url => fetchDatasetResource(url));
    expect(await (await fetchDatasetResource(root + 'images/photo.png')).text()).toBe('image');
    expect(authorization(request.mock.calls[2][1])).toBe('Bearer test-private-access');
    connected('second-session');
    expect(await (await fetchDatasetResource(root + 'images/photo.png')).text()).toBe('new session');
    expect(authorization(request.mock.calls[3][1])).toBeNull();
    expect(authorization(request.mock.calls[4][1])).toBe('Bearer second-session');
    await (await fetchDatasetResource(root.replace('owner/scene', 'other/public') + 'images/photo.png')).text();
    expect(authorization(request.mock.calls[5][1])).toBeNull();
  });

  it.each([
    'https://huggingface.co.evil.test/datasets/owner/scene/resolve/main/file',
    'https://cdn.huggingface.co/datasets/owner/scene/resolve/main/file',
    'http://huggingface.co/datasets/owner/scene/resolve/main/file',
    'https://token@huggingface.co/datasets/owner/scene/resolve/main/file',
    'https://huggingface.co/api/whoami-v2',
    'https://huggingface.co/api/datasets/owner/scene/settings',
    'https://huggingface.co/datasets/owner/scene/discussions',
    'https://example.com/images/photo.jpg',
  ])('never supplies the account token to %s', async url => {
    connected();
    request.mockResolvedValue(new Response(null, { status: 401 }));
    await fetchHuggingFaceDatasetRequest(url);
    expect(authorization(request.mock.calls[0][1])).toBeNull();
    expect(hfAuth.getReadAccessToken).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
  });

  it('never authenticates writes or replaces an explicit caller authorization header', async () => {
    connected();
    request.mockImplementation(async () => new Response(null));
    await fetchHuggingFaceDatasetRequest(info, { method: 'POST' });
    await fetchHuggingFaceDatasetRequest(info, { headers: { Authorization: 'Bearer caller-token' } });
    expect(authorization(request.mock.calls[0][1])).toBeNull();
    expect(authorization(request.mock.calls[1][1])).toBe('Bearer caller-token');
    expect(hfAuth.getReadAccessToken).not.toHaveBeenCalled();
  });

  it('explains private access without opening OAuth or accepting missing credentials', async () => {
    request.mockImplementation(async () => new Response('provider error', { status: 401 }));
    await expect(fetchDatasetResource(info)).rejects.toThrow('Sign in with Hugging Face');
    expect(request).toHaveBeenCalledOnce();
    expect(hfAuth.expire).not.toHaveBeenCalled();
  });

  it.each([false, true])('explains ambiguous private/not-found metadata with connected=%s', async signedIn => {
    if (signedIn) connected();
    request.mockImplementation(async () => new Response(null, { status: 404 }));
    await expect(checkHuggingFaceDatasetAccess(info, url => fetchDatasetResource(url)))
      .rejects.toThrow(signedIn ? 'repository permissions' : 'Sign in with Hugging Face');
  });

  it.each(['EntryNotFound', 'RevisionNotFound'])('keeps a signed-in reader anonymous for a %s 404', async code => {
    connected();
    request.mockResolvedValue(new Response('Entry not found', { status: 404, headers: { 'X-Error-Code': code } }));
    const response = await fetchDatasetResource(root + 'colmapview.yaml');
    expect(response.status).toBe(404);
    await response.body?.cancel();
    expect(request).toHaveBeenCalledOnce();
    expect(authorization(request.mock.calls[0][1])).toBeNull();
    expect(hfAuth.getReadAccessToken).not.toHaveBeenCalled();
  });

  it('walks a public repo’s settings folders with one anonymous request each while signed in', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    connected();
    request.mockImplementation(async url => url === root + 'colmapview.yaml'
      ? new Response('ui:\n  background_color: "#123456"\n')
      : new Response('Entry not found', { status: 404, headers: { 'X-Error-Code': 'EntryNotFound' } }));
    await expect(startOptionalDatasetViewerSettings(root + 'a/b/scene.spz',
      (url, init) => fetchDatasetResource(url, undefined, init), true).settle())
      .resolves.toMatchObject({ timedOut: false, state: { config: { ui: { backgroundColor: '#123456' } } } });
    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls.every(([, init]) => authorization(init) === null)).toBe(true);
  });

  it('tells a signed-out reader that a 401 repo may be missing, not only private', async () => {
    // The Hub answers anonymous reads of missing and private repos alike, without an error code.
    request.mockImplementation(async () => new Response('Invalid username or password.', { status: 401 }));
    await expect(checkHuggingFaceDatasetAccess(info, url => fetchDatasetResource(url)))
      .rejects.toThrow('Hugging Face dataset not found, or it is private. Check the URL.');
  });

  it('names a gated dataset to a signed-out reader', async () => {
    request.mockImplementation(async () => new Response(null, { status: 401, headers: { 'X-Error-Code': 'GatedRepo' } }));
    await expect(fetchDatasetResource(root + 'sparse/0/cameras.bin')).rejects.toThrow('gated');
    await expect(fetchDatasetResource(root + 'sparse/0/cameras.bin')).rejects.toMatchObject({ access: { provider: 'hf' } });
  });

  it('keeps a signed-in session when a gate returns 401 rather than an expired-token response', async () => {
    connected();
    request.mockResolvedValue(new Response(null, { status: 401, headers: { 'X-Error-Code': 'GatedRepo' } }));
    await expect(fetchDatasetResource(root + 'sparse/0/cameras.bin')).rejects.toMatchObject({ access: { provider: 'hf' } });
    expect(hfAuth.expire).not.toHaveBeenCalled();
  });

  it('names a gated dataset to a signed-in reader its owner has not approved', async () => {
    connected();
    // Anonymous reads of a gated repo answer 401; an account without access gets 403, both marked GatedRepo.
    request.mockImplementation(async (_url, init) => new Response(null, { status: authorization(init) ? 403 : 401,
      headers: { 'X-Error-Code': 'GatedRepo' } }));
    await expect(fetchDatasetResource(root + 'sparse/0/cameras.bin')).rejects.toThrow('gated');
    expect(request).toHaveBeenCalledTimes(2);
    expect(hfAuth.expire).not.toHaveBeenCalled();
  });

  it('forgets a rejected current token without exposing the provider response', async () => {
    connected();
    request.mockImplementation(async () => new Response('secret provider payload', { status: 401 }));
    await expect(fetchDatasetResource(info)).rejects.toThrow('connection expired');
    expect(hfAuth.expire).toHaveBeenCalledOnce();
  });

  it('does not expire a newer account when an old authorized response arrives', async () => {
    connected('old-session');
    request.mockImplementation(async (_url, init) => {
      if (!authorization(init)) return new Response(null, { status: 401 });
      connected('new-session');
      return new Response(null, { status: 401 });
    });
    await expect(fetchDatasetResource(info)).rejects.toThrow('connection expired');
    expect(hfAuth.expire).not.toHaveBeenCalled();
    expect(hfAuth.getReadAccessToken()).toBe('new-session');
  });

  it('reports denied repository/organization access without disconnecting the account', async () => {
    connected();
    request.mockImplementation(async () => new Response(null, { status: 403 }));
    await expect(fetchDatasetResource(info)).rejects.toThrow('organization permissions');
    expect(hfAuth.expire).not.toHaveBeenCalled();
  });

  it('keeps ordinary optional-file 404s after authenticated access', async () => {
    connected();
    request.mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(new Response('image'))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    await (await fetchDatasetResource(root + 'images/photo.jpg')).text();
    const response = await fetchDatasetResource(root + 'masks/photo.jpg.png');
    expect(response.status).toBe(404);
    await response.body?.cancel();
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('does not retry authorization after cancellation', async () => {
    connected();
    const controller = new AbortController();
    request.mockImplementationOnce(async () => { controller.abort(); return new Response(null, { status: 401 }); });
    await expect(fetchDatasetResource(info, undefined, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(request).toHaveBeenCalledOnce();
    expect(hfAuth.getReadAccessToken).not.toHaveBeenCalled();
    expect(hfAuth.expire).not.toHaveBeenCalled();
  });

  it('keeps inactivity timeout and body cancellation after the authorization retry', async () => {
    vi.useFakeTimers();
    connected();
    const cancel = vi.fn();
    request.mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(new ReadableStream({ cancel })));
    const response = await fetchDatasetResource(info, 100);
    const body = expect(response.text()).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(100);
    await body;
    expect(cancel).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['zip', 'tar'])('downloads private %s archives through the same authenticated path', async extension => {
    vi.stubGlobal('Blob', NodeBlob);
    connected();
    request.mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response('archive', { headers: { 'content-length': '7' } }));
    const progress = vi.fn();
    const blob = await downloadZip(root + `scene.${extension}`, progress);
    expect(await blob.text()).toBe('archive');
    expect(progress).toHaveBeenLastCalledWith(expect.objectContaining({ bytesLoaded: 7, bytesTotal: 7 }));
    expect(authorization(request.mock.calls[1][1])).toBe('Bearer test-private-access');
  });

  it('authenticates lazy image, mask and frustum texture requests', async () => {
    connected();
    request.mockImplementation(async (_url, init) => new Response(authorization(init) ? 'media' : null,
      { status: authorization(init) ? 200 : 401 }));
    const options = { signal: new AbortController().signal, getPriority: () => 'selected' as const };
    const scheduler = new UrlMediaScheduler();
    expect(await scheduler.transfer(root + 'images/photo.png', options)).toMatchObject({ kind: 'success' });
    expect(await scheduler.transfer(root + 'masks/photo.png', options)).toMatchObject({ kind: 'success' });
    const bitmap = { width: 4, height: 3 } as ImageBitmap;
    expect(await getOrLoadFrustumBitmap(root + 'images/other.png', 'other.png', new Map(),
      { createBitmap: vi.fn(async () => bitmap) })).toBe(bitmap);
    expect(request.mock.calls.slice(1).every(([, init]) => authorization(init) === 'Bearer test-private-access')).toBe(true);
  });

  it.each([408, 429, 500, 503])('lets the dataset files decide when the access check returns %s', async status => {
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    const fetchImpl = vi.fn(async () => new Response(null, { status }));
    await expect(checkHuggingFaceDatasetAccess(info, fetchImpl)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledExactlyOnceWith(`[Hugging Face] Dataset access check returned ${status}; continuing with the dataset files.`);
  });

  it('lets the dataset files decide when the Hub API cannot be reached', async () => {
    const error = new TypeError('Failed to fetch');
    const fetchImpl = vi.fn(async (): Promise<Response> => { throw error; });
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    await expect(checkHuggingFaceDatasetAccess(info, fetchImpl)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledExactlyOnceWith(CONTINUE_AFTER_FAILED_CHECK, error);
  });

  it('lets the dataset files decide when a stalled Hub API times out', async () => {
    // fetchWithTimeout aborts a stalled request with a TimeoutError while the load itself is live.
    const error = new DOMException('Request timed out', 'TimeoutError');
    const fetchImpl = vi.fn(async (): Promise<Response> => { throw error; });
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    await expect(checkHuggingFaceDatasetAccess(info, fetchImpl, new AbortController().signal)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledExactlyOnceWith(CONTINUE_AFTER_FAILED_CHECK, error);
  });

  it('lets the dataset files decide when a stalled Hub API times out on an engine without abort reasons', async () => {
    vi.useFakeTimers();
    // Such engines reject the aborted fetch with their own AbortError; fetchWithTimeout reports its timeout.
    request.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
    }));
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    const checked = checkHuggingFaceDatasetAccess(info, url => fetchDatasetResource(url, 100));
    await vi.advanceTimersByTimeAsync(100);
    await expect(checked).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledExactlyOnceWith(CONTINUE_AFTER_FAILED_CHECK, expect.objectContaining({ name: 'TimeoutError' }));
  });

  it.each([
    ['cancellation', new DOMException('Dataset load cancelled', 'AbortError')],
    ['a sign-in answer', new HfError('Sign in with Hugging Face to open private datasets, then retry the URL.', 401)],
  ])('still stops on %s', async (_label, error) => {
    const fetchImpl = vi.fn(async (): Promise<Response> => { throw error; });
    await expect(checkHuggingFaceDatasetAccess(info, fetchImpl)).rejects.toBe(error);
  });

  it('lets the dataset files decide when a stalled Hub API times out as a plain AbortError', async () => {
    // Engines without abort-reason propagation report the transport timeout this way.
    const error = new DOMException('The operation was aborted.', 'AbortError');
    const fetchImpl = vi.fn(async (): Promise<Response> => { throw error; });
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    await expect(checkHuggingFaceDatasetAccess(info, fetchImpl, new AbortController().signal)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledExactlyOnceWith(CONTINUE_AFTER_FAILED_CHECK, error);
  });

  it('still stops when the load was cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    const error = new DOMException('The operation was aborted.', 'AbortError');
    const fetchImpl = vi.fn(async (): Promise<Response> => { throw error; });
    await expect(checkHuggingFaceDatasetAccess(info, fetchImpl, controller.signal)).rejects.toBe(error);
  });

  it.each([400, 401, 403, 410])('still stops on a definitive %s answer', async status => {
    const fetchImpl = vi.fn(async () => new Response(null, { status }));
    await expect(checkHuggingFaceDatasetAccess(info, fetchImpl)).rejects.toMatchObject({ status });
  });
});
