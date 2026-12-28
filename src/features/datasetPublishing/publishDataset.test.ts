import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { cleanupArchiveTemporaryFiles } from '../../archive/temporaryStorage';
import { stubStreamStorage } from '../../test/streamStorage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HubClient } from '../shared/hubClient';
import { HfError } from '../shared/http';
import { createPublicationController } from './publishDataset';
import { packageZipPublication } from './packagePublicationZip';
import { unzipSync } from 'fflate';
import { downloadRemoteFile } from '../shared/downloadRemoteFile';
import { MAX_BUFFERED_PUBLICATION_FILE_BYTES, MAX_PUBLICATION_BATCH_BYTES, MAX_PUBLICATION_BATCH_FILES, type PreparedPublication } from '../shared/types';
import { createIdentityEuler } from '../../utils/sim3dTransforms';

const details = { name: 'scene', description: 'Test dataset', license: 'cc-by-4.0', visibility: 'public' as const };
function fixture(count = 3): PreparedPublication {
  return { operationId: 'test-operation', sourceKey: 'source', modelRevision: 1, counts: { cameras: 1, images: 1, points: 1 },
    imageNameToPath: {}, splatPaths: [], viewerBaseUrl: 'https://viewer.example/',
    viewerState: { version: 1, viewerVersion: 'test', viewState: null, config: { transform: createIdentityEuler() } },
    assets: Array.from({ length: count }, (_, index) => ({ path: `sparse/0/${index}.bin`, kind: 'colmap' as const, size: 1,
      open: async () => new Blob(['x']) })) };
}
function setup() {
  let commit = 1;
  const client: HubClient = { create: vi.fn().mockResolvedValue('a'.repeat(40)), head: vi.fn(),
    upload: vi.fn().mockImplementation(async () => (++commit).toString(16).padStart(40, '0')),
    reconcile: vi.fn().mockResolvedValue(null), files: vi.fn(), request: vi.fn(), assertVisibility: vi.fn().mockResolvedValue(undefined) };
  const verify = vi.fn().mockResolvedValue(undefined);
  return { client, verify, controller: createPublicationController(client, verify) };
}
beforeEach(() => vi.stubGlobal('Blob', NodeBlob));
afterEach(() => vi.unstubAllGlobals());

describe('publication controller', () => {
  it('releases each confirmed batch before uploading the next one, and only once', async () => {
    const { controller, client, verify } = setup();
    const input = fixture(MAX_PUBLICATION_BATCH_FILES + 1);
    const releases = input.assets.map(asset => asset.release = vi.fn());
    let commits = 0;
    vi.mocked(client.upload).mockImplementation(async () => {
      if (commits === 1) {
        releases.slice(0, MAX_PUBLICATION_BATCH_FILES).forEach(release => expect(release).toHaveBeenCalledOnce());
        expect(releases.at(-1)).not.toHaveBeenCalled();
      }
      return (++commits).toString(16).padStart(40, '0');
    });
    verify.mockImplementation(async () => { releases.forEach(release => expect(release).toHaveBeenCalledOnce()); });
    await controller.publish('owner', details, async () => input);
    expect(controller.getSnapshot().phase).toBe('completed');
    releases.forEach(release => expect(release).toHaveBeenCalledOnce());
  });

  it('retains failed batches for retry and releases their buffers after confirmation', async () => {
    const { controller, client } = setup();
    const input = fixture();
    const releases = input.assets.map(asset => asset.release = vi.fn());
    vi.mocked(client.upload).mockRejectedValueOnce(new HfError('Offline'));
    await controller.publish('owner', details, async () => input);
    expect(controller.getSnapshot().canRetry).toBe(true);
    releases.forEach(release => expect(release).not.toHaveBeenCalled());
    await controller.retry();
    expect(controller.getSnapshot().phase).toBe('completed');
    releases.forEach(release => expect(release).toHaveBeenCalledOnce());
  });

  it.each(['conflict', 'reset'] as const)('releases unused preparation buffers when a publication is discarded by %s', async reason => {
    const { controller, client } = setup();
    const input = fixture();
    const releases = input.assets.map(asset => asset.release = vi.fn());
    vi.mocked(client.create).mockRejectedValueOnce(new HfError('Unavailable', reason === 'conflict' ? 409 : undefined));
    await controller.publish('owner', details, async () => input);
    if (reason === 'reset') {
      releases.forEach(release => expect(release).not.toHaveBeenCalled());
      controller.reset();
    }
    releases.forEach(release => expect(release).toHaveBeenCalledOnce());
    expect(client.upload).not.toHaveBeenCalled();
  });

  it('releases a prepared snapshot returned after cancellation instead of leaving it unowned', async () => {
    const { controller, client } = setup();
    const input = fixture();
    const releases = input.assets.map(asset => asset.release = vi.fn());
    await controller.publish('owner', details, async () => { controller.cancel(); return input; });
    expect(controller.getSnapshot().phase).toBe('cancelled');
    releases.forEach(release => expect(release).toHaveBeenCalledOnce());
    expect(client.create).not.toHaveBeenCalled();
  });
  it('retries the captured ZIP without reopening released sources or adopting a changed format', async () => {
    vi.stubGlobal('File', NodeFile);
    const { files, held } = stubStreamStorage(0);
    const { controller, client } = setup();
    const settings = { ...details, format: 'zip' as 'zip' | 'folder' };
    const work = vi.fn((signal: AbortSignal, progress: (message: string) => void) => packageZipPublication(fixture(), signal, progress, () => {}));
    vi.mocked(client.upload).mockRejectedValueOnce(new HfError('Offline'));
    await controller.publish('owner', settings, work);
    await cleanupArchiveTemporaryFiles();
    expect(files.size).toBe(1);
    settings.format = 'folder';
    await controller.retry();
    expect(controller.getSnapshot().phase).toBe('completed');
    expect(files.size).toBe(0);
    expect(held.size).toBe(0);
    expect(work).toHaveBeenCalledOnce();
    const uploads = vi.mocked(client.upload).mock.calls;
    expect(uploads[0][1][0].path).toBe('dataset.zip');
    expect(uploads[1][1][0].content).toBe(uploads[0][1][0].content);
    expect(uploads[2][1].some(file => file.path === 'colmapview.json')).toBe(false);
  });
  it('releases the ZIP when a source switch leaves only a receipt to reconcile', async () => {
    vi.stubGlobal('File', NodeFile);
    const { files, held } = stubStreamStorage();
    const { controller, client } = setup();
    vi.mocked(client.upload).mockRejectedValueOnce(new HfError('Interrupted'));
    vi.mocked(client.reconcile).mockRejectedValueOnce(new HfError('Offline')).mockResolvedValueOnce('b'.repeat(40));
    await controller.publish('owner', { ...details, format: 'zip' },
      (signal, progress) => packageZipPublication(fixture(), signal, progress, () => {}));
    expect(files.size).toBe(1);
    controller.invalidate();
    await vi.waitFor(() => expect(held.size).toBe(0));
    expect(files.size).toBe(0);
    await controller.retry();
    expect(client.upload).toHaveBeenCalledOnce();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', uncertain: false, canRetry: false });
  });

  it('uploads ZIP as a native Blob with repository metadata and a pinned private viewer link', async () => {
    const { controller, client } = setup();
    const input = fixture();
    await controller.publish('owner', { ...details, format: 'zip', visibility: 'private', license: '' },
      (signal, progress) => packageZipPublication(input, signal, progress, () => {}, { repositorySidecars: true }));
    expect(controller.getSnapshot().phase).toBe('completed');
    const data = vi.mocked(client.upload).mock.calls[0][1];
    expect(data.map(file => file.path)).toEqual(['dataset.zip', 'colmapview.yaml', 'colmapview-upload.json']);
    expect(Object.keys(unzipSync(new Uint8Array(await data[0].content.arrayBuffer())))).toEqual(input.assets.map(file => file.path));
    const metadata = vi.mocked(client.upload).mock.calls[1][1];
    expect(metadata.map(file => file.path)).toEqual(['README.md', 'colmapview-inventory.json', 'colmapview-upload.json']);
    const receipt = controller.getSnapshot().receipt!;
    expect(new URL(receipt.viewerUrl).searchParams.get('url')).toBe(`https://huggingface.co/datasets/owner/scene/resolve/${receipt.dataCommit}/dataset.zip`);
    expect(receipt.visibility).toBe('private');
  });

  it('cancels ZIP packaging before creating a repository', async () => {
    const { controller, client } = setup();
    await controller.publish('owner', { ...details, format: 'zip' }, (signal, progress) => packageZipPublication(fixture(), signal, message => {
      progress(message); if (message.startsWith('Packaged')) controller.cancel();
    }, () => {}));
    expect(controller.getSnapshot().phase).toBe('cancelled');
    expect(client.create).not.toHaveBeenCalled();
    expect(client.upload).not.toHaveBeenCalled();
  });
  it('keeps private access through a failed upload and retry even if the form details change', async () => {
    const { controller, client, verify } = setup();
    const privateDetails = { ...details, visibility: 'private' as 'private' | 'public', license: '' };
    vi.mocked(client.upload).mockRejectedValueOnce(new HfError('Offline'));
    await controller.publish('owner', privateDetails, async () => fixture());
    privateDetails.visibility = 'public';
    await controller.retry();
    expect(client.create).toHaveBeenCalledExactlyOnceWith('owner/scene', 'test-operation', 'private', expect.any(AbortSignal));
    expect(verify).toHaveBeenCalledWith(expect.objectContaining({ visibility: 'private' }), expect.anything(), expect.anything(), expect.any(AbortSignal));
    expect(controller.getSnapshot()).toMatchObject({ phase: 'completed', receipt: { visibility: 'private' } });
  });

  it('stops before transferring files if private access changed and allows a fresh destination', async () => {
    const { controller, client } = setup();
    vi.mocked(client.assertVisibility).mockRejectedValueOnce(new HfError('Repository access changed.', undefined, true));
    await controller.publish('owner', { ...details, visibility: 'private' }, async () => fixture());
    expect(client.upload).not.toHaveBeenCalled();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false, uncertain: false });
    controller.reset();
    expect(controller.getSnapshot().phase).toBe('idle');
  });

  it('prepares, then commits data and metadata and verifies before success in one publish', async () => {
    const { controller, client, verify } = setup();
    const work = vi.fn(async () => {
      expect(controller.getSnapshot().phase).toBe('preparing');
      expect(client.create).not.toHaveBeenCalled();
      return fixture();
    });
    await controller.publish('owner', details, work);
    expect(work).toHaveBeenCalledOnce();
    expect(client.create).toHaveBeenCalledTimes(1);
    expect(client.upload).toHaveBeenCalledTimes(2);
    expect(verify).toHaveBeenCalledTimes(1);
    const state = controller.getSnapshot();
    expect(state.phase).toBe('completed');
    expect(state.canRetry).toBe(false);
    expect(state.receipt?.dataCommit).not.toBe(state.receipt?.metadataCommit);
    expect(state.receipt?.repoId).toBe('owner/scene');
    expect(state.filesDone).toBe(3);
  });

  it('returns a finished publication to a fresh form when the source dataset changes', async () => {
    const { controller } = setup();
    await controller.publish('owner', details, async () => fixture());
    expect(controller.getSnapshot().phase).toBe('completed');

    controller.invalidate();
    const state = controller.getSnapshot();
    expect(state.phase).toBe('idle');
    expect(state.receipt).toBeUndefined();
    expect(state.repoUrl).toBeUndefined();
  });

  it('bounds file batches and ignores a duplicate publish click', async () => {
    const { controller, client } = setup();
    const work = vi.fn(async () => fixture(110));
    await Promise.all([controller.publish('owner', details, work), controller.publish('owner', details, work)]);
    expect(work).toHaveBeenCalledOnce();
    expect(client.create).toHaveBeenCalledTimes(1);
    expect(client.upload).toHaveBeenCalledTimes(4);
    for (const call of vi.mocked(client.upload).mock.calls) expect(call[1].length).toBeLessThanOrEqual(50);
  });

  it.each([false, true])('uploads a large PLY alone and retries the same Blob (unknown size: %s)', async unknown => {
    const { controller, client } = setup();
    const prepared = fixture(2);
    const large = new Blob(['ply']);
    Object.defineProperty(large, 'size', { value: MAX_PUBLICATION_BATCH_BYTES * 10 });
    const open = vi.fn().mockResolvedValue(large);
    prepared.assets.splice(1, 0, { path: 'splats/large.ply', kind: 'splat', size: unknown ? null : large.size, open });
    vi.mocked(client.upload).mockResolvedValueOnce('b'.repeat(40)).mockRejectedValueOnce(new HfError('Transfer stalled'));
        await controller.publish('owner', details, async () => prepared);
    expect(controller.getSnapshot().phase).toBe('failed');
    await controller.retry();
    expect(controller.getSnapshot().phase).toBe('completed');
    expect(open).toHaveBeenCalledTimes(1);
    const calls = vi.mocked(client.upload).mock.calls;
    expect(calls).toHaveLength(5); // Small file, failed PLY, retried PLY, small file, metadata.
    for (const call of calls.slice(1, 3)) {
      expect(call[1].map(file => file.path)).toEqual(['splats/large.ply', 'colmapview-upload.json']);
      expect(call[1][0].content).toBe(large);
    }
    expect(controller.getSnapshot().bytesDone).toBe(large.size + 2);
  });

  it('batches remote files of unknown size instead of committing each one alone', async () => {
    const { controller, client } = setup();
    const prepared = fixture();
    for (let index = 0; index < 5; index++) {
      prepared.assets.push({ path: `images/${index}.jpg`, kind: 'image', size: null, open: async () => new Blob(['jpeg']) });
    }
        await controller.publish('owner', details, async () => prepared);
    expect(controller.getSnapshot().phase).toBe('completed');
    const calls = vi.mocked(client.upload).mock.calls;
    expect(calls).toHaveLength(2); // All data files, then metadata.
    expect(calls[0][1].map(file => file.path)).toEqual(['sparse/0/0.bin', 'sparse/0/1.bin', 'sparse/0/2.bin',
      'images/0.jpg', 'images/1.jpg', 'images/2.jpg', 'images/3.jpg', 'images/4.jpg', 'colmapview-upload.json']);
  });

  it('plans batches with a remote splat’s load-time estimate but publishes the bytes it downloads', async () => {
    const { controller, client } = setup();
    const prepared = fixture();
    prepared.assets.push({ path: 'splats/tile.ply', kind: 'splat', size: null, estimatedSize: 5, open: async () => new Blob(['changed splat']) });
    await controller.publish('owner', details, async () => prepared);
    expect(controller.getSnapshot().phase).toBe('completed');
    expect(vi.mocked(client.upload).mock.calls[0][1].map(file => file.path)).toEqual(['sparse/0/0.bin', 'sparse/0/1.bin', 'sparse/0/2.bin',
      'splats/tile.ply', 'colmapview-upload.json']);
  });

  it('carries an unknown-size file that would overflow a batch into the next one without reopening it', async () => {
    const { controller, client } = setup();
    const prepared = fixture(1);
    const nearlyFull = new Blob(['a']);
    Object.defineProperty(nearlyFull, 'size', { value: MAX_PUBLICATION_BATCH_BYTES - 10 });
    const overflow = new Blob(['b'.repeat(100)]);
    const openOverflow = vi.fn().mockResolvedValue(overflow);
    prepared.assets.push({ path: 'images/a.jpg', kind: 'image', size: null, open: async () => nearlyFull },
      { path: 'images/b.jpg', kind: 'image', size: null, open: openOverflow });
        await controller.publish('owner', details, async () => prepared);
    expect(controller.getSnapshot().phase).toBe('completed');
    const batches = vi.mocked(client.upload).mock.calls.map(call => call[1].map(file => file.path));
    expect(batches.slice(0, 2)).toEqual([['sparse/0/0.bin', 'images/a.jpg', 'colmapview-upload.json'], ['images/b.jpg', 'colmapview-upload.json']]);
    expect(openOverflow).toHaveBeenCalledTimes(1);
  });

  it('reconciles a commit that succeeded after a timeout without uploading it again', async () => {
    const { controller, client } = setup();
    vi.mocked(client.upload).mockRejectedValueOnce(new HfError('Uncertain commit'));
    vi.mocked(client.reconcile).mockResolvedValueOnce('b'.repeat(40));
        await controller.publish('owner', details, async () => fixture());
    expect(controller.getSnapshot().phase).toBe('completed');
    expect(client.upload).toHaveBeenCalledTimes(2);
    expect(vi.mocked(client.upload).mock.calls[1][2]).toBe('b'.repeat(40));
  });

  it('retries metadata without reuploading confirmed data', async () => {
    const { controller, client } = setup();
    vi.mocked(client.upload).mockResolvedValueOnce('b'.repeat(40)).mockRejectedValueOnce(new HfError('Metadata failed')).mockResolvedValueOnce('c'.repeat(40));
    const prepared = fixture();
    const preview = new Blob(['reviewed preview'], { type: 'image/png' });
    prepared.previewPath = 'colmapview-preview.png';
    prepared.assets.push({ path: prepared.previewPath, kind: 'preview', size: preview.size, open: async () => preview });
        await controller.publish('owner', details, async () => prepared);
    expect(controller.getSnapshot().phase).toBe('failed');
    expect(controller.getSnapshot().uncertain).toBe(true);
    expect(controller.getSnapshot().canRetry).toBe(true);
    controller.reset();
    expect(controller.getSnapshot().phase).toBe('failed');
    await controller.retry();
    expect(controller.getSnapshot().phase).toBe('completed');
    expect(client.upload).toHaveBeenCalledTimes(3);
    const retriedPaths = vi.mocked(client.upload).mock.calls[2][1].map(file => file.path);
    expect(retriedPaths).toContain('colmapview.json');
    expect(retriedPaths.some(path => path.startsWith('sparse/'))).toBe(false);
    expect(retriedPaths).not.toContain(prepared.previewPath);
    expect(vi.mocked(client.upload).mock.calls[0][1].find(file => file.path === prepared.previewPath)?.content).toBe(preview);
    const readme = vi.mocked(client.upload).mock.calls[2][1].find(file => file.path === 'README.md')!;
    expect(await readme.content.text()).toContain(`![Dataset preview](https://huggingface.co/datasets/owner/scene/resolve/${'b'.repeat(40)}/colmapview-preview.png)`);
  });

  it('keeps an unverified result out of success and retries only verification', async () => {
    const { controller, client, verify } = setup();
    verify.mockRejectedValueOnce(new HfError('Not yet readable'));
        await controller.publish('owner', details, async () => fixture());
    expect(controller.getSnapshot().receipt).toBeUndefined();
    expect(controller.getSnapshot().phase).toBe('failed');
    await controller.retry();
    expect(controller.getSnapshot().phase).toBe('completed');
    expect(client.upload).toHaveBeenCalledTimes(2);
  });

  it('cancels without a success result when an in-flight commit finishes', async () => {
    const { controller, client, verify } = setup();
    let finish!: (value: string) => void;
    vi.mocked(client.upload).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
        const pending = controller.publish('owner', details, async () => fixture());
    await vi.waitFor(() => expect(client.upload).toHaveBeenCalledTimes(1));
    controller.cancel(); finish('b'.repeat(40)); await pending;
    expect(controller.getSnapshot().phase).toBe('cancelled');
    expect(controller.getSnapshot().repoUrl).toBeTruthy();
    expect(controller.getSnapshot().receipt).toBeUndefined();
    expect(verify).not.toHaveBeenCalled();
  });

  const abortableUpload: HubClient['upload'] = (_repo, _files, _parent, _marker, signal) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));

  it('allows a new publication after cancelling an upload the repository confirms was not committed', async () => {
    const { controller, client } = setup();
    vi.mocked(client.upload).mockImplementationOnce(abortableUpload);
        const pending = controller.publish('owner', details, async () => fixture());
    await vi.waitFor(() => expect(client.upload).toHaveBeenCalledTimes(1));
    controller.cancel(); await pending;
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', uncertain: false });
    controller.reset();
    expect(controller.getSnapshot().phase).toBe('idle');
  });

  it('keeps a cancelled upload uncertain when the repository cannot be checked', async () => {
    const { controller, client } = setup();
    vi.mocked(client.upload).mockImplementationOnce(abortableUpload);
    vi.mocked(client.reconcile).mockRejectedValueOnce(new HfError('Offline'));
        const pending = controller.publish('owner', details, async () => fixture());
    await vi.waitFor(() => expect(client.upload).toHaveBeenCalledTimes(1));
    controller.cancel(); await pending;
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', uncertain: true });
    controller.reset();
    expect(controller.getSnapshot().phase).toBe('cancelled');
  });

  it('allows abandoning a retry once the earlier unchecked attempt is confirmed absent', async () => {
    const { controller, client } = setup();
    vi.mocked(client.upload).mockRejectedValueOnce(new HfError('Transfer stalled'));
    vi.mocked(client.reconcile).mockRejectedValueOnce(new HfError('Offline'))
      .mockImplementationOnce(async () => { controller.cancel(); return null; });
        await controller.publish('owner', details, async () => fixture());
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', uncertain: true });
    await controller.retry();
    expect(client.upload).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', uncertain: false });
  });

  it('reconciles an uncertain old job after a source switch without resuming writes', async () => {
    const { controller, client } = setup();
    vi.mocked(client.upload).mockRejectedValueOnce(new HfError('Uncertain commit'));
    vi.mocked(client.reconcile).mockRejectedValueOnce(new HfError('Offline')).mockResolvedValueOnce('b'.repeat(40));
    await controller.publish('owner', details, async () => fixture());
    controller.invalidate(); await controller.retry();
    expect(client.upload).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', uncertain: false, canRetry: false });
    controller.reset(); expect(controller.getSnapshot().phase).toBe('idle');
  });

  it.each([new HfError('Exists', 409), { statusCode: 409 }])('requires a new destination after a repository conflict: %j', async error => {
    const { controller, client } = setup();
    vi.mocked(client.create).mockRejectedValueOnce(error);
    await controller.publish('owner', details, async () => fixture());
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false, uncertain: false, repoUrl: undefined });
    expect(controller.getSnapshot().error).toBeTruthy();
    expect(client.upload).not.toHaveBeenCalled();
    await controller.retry();
    expect(client.create).toHaveBeenCalledTimes(1);
  });

  it('publishes under another name right after the first name was taken', async () => {
    const { controller, client } = setup();
    vi.mocked(client.create).mockRejectedValueOnce(new HfError('Exists', 409));
    await controller.publish('owner', details, async () => fixture());
    await controller.publish('owner', { ...details, name: 'other-scene' }, async () => fixture());
    expect(controller.getSnapshot()).toMatchObject({ phase: 'completed', error: undefined });
    expect(controller.getSnapshot().receipt?.repoId).toBe('owner/other-scene');
  });

  it('checks the details before preparing anything', async () => {
    const { controller, client } = setup();
    const work = vi.fn(async () => fixture());
    await controller.publish('owner', { ...details, name: 'bad name!' }, work);
    expect(work).not.toHaveBeenCalled();
    expect(client.create).not.toHaveBeenCalled();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'idle', canRetry: false });
    expect(controller.getSnapshot().error).toBeTruthy();
  });

  it('returns to the form with the error when preparation fails, and publishes on the next attempt', async () => {
    const { controller, client } = setup();
    await controller.publish('owner', details, async () => { throw new HfError('Original image a.jpg is missing.'); });
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false, repoUrl: undefined, error: 'Original image a.jpg is missing.' });
    expect(client.create).not.toHaveBeenCalled();
    await controller.publish('owner', details, async () => fixture());
    expect(controller.getSnapshot().phase).toBe('completed');
  });

  it('cancels during preparation without creating a repository', async () => {
    const { controller, client } = setup();
    const pending = controller.publish('owner', details, signal =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))));
    await vi.waitFor(() => expect(controller.getSnapshot().phase).toBe('preparing'));
    controller.cancel(); await pending;
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', canRetry: false, uncertain: false });
    expect(client.create).not.toHaveBeenCalled();
  });

  it('allows a new destination after a confirmed foreign commit without retrying the old write', async () => {
    const { controller, client } = setup();
    vi.mocked(client.upload).mockRejectedValueOnce(new HfError('Changed parent', 409));
    vi.mocked(client.reconcile).mockRejectedValueOnce(new HfError('Changed parent', 409));
    await controller.publish('owner', details, async () => fixture());
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', uncertain: false, canRetry: false });
    await controller.retry();
    expect(client.upload).toHaveBeenCalledTimes(1);
    controller.reset();
    await controller.publish('owner', { ...details, name: 'new-scene' }, async () => fixture());
    expect(controller.getSnapshot().receipt?.repoId).toBe('owner/new-scene');
  });

  it('ends a publication whose file exceeds a size limit, keeping the files already committed', async () => {
    const { controller, client } = setup();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('jpeg', { headers: { 'content-length': String(MAX_BUFFERED_PUBLICATION_FILE_BYTES + 1) } })));
    const open = vi.fn((signal: AbortSignal) => downloadRemoteFile('https://example.test/large.jpg', 'images/large.jpg', signal, MAX_BUFFERED_PUBLICATION_FILE_BYTES));
    // The first batch commits before the oversized file is downloaded.
    const prepared = fixture(MAX_PUBLICATION_BATCH_FILES);
    prepared.assets.push({ path: 'images/large.jpg', kind: 'image', size: null, open });
    await controller.publish('owner', details, async () => prepared);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false, uncertain: false, filesDone: MAX_PUBLICATION_BATCH_FILES,
      repoUrl: 'https://huggingface.co/datasets/owner/scene', error: 'The file images/large.jpg exceeds the 128 MiB publication limit.' });
    await controller.retry();
    expect(open).toHaveBeenCalledOnce();
    expect(client.upload).toHaveBeenCalledOnce();
    controller.reset();
    expect(controller.getSnapshot().phase).toBe('idle');
  });

  it('keeps the retry when a file download fails transiently', async () => {
    const { controller } = setup();
    const open = vi.fn().mockRejectedValueOnce(new HfError('Could not retrieve selected file images/photo.jpg (503).')).mockResolvedValue(new Blob(['jpeg']));
    const prepared = fixture(MAX_PUBLICATION_BATCH_FILES);
    prepared.assets.push({ path: 'images/photo.jpg', kind: 'image', size: null, open });
    await controller.publish('owner', details, async () => prepared);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true, uncertain: false,
      error: 'Could not retrieve selected file images/photo.jpg (503).' });
    await controller.retry();
    expect(open).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().phase).toBe('completed');
  });

  it('keeps the retry for a permanent error while a batch is pending, so the batch is checked first', async () => {
    const { controller, client } = setup();
    vi.mocked(client.upload).mockRejectedValueOnce(new HfError('Limit', undefined, true));
    await controller.publish('owner', details, async () => fixture());
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true, uncertain: true });
    await controller.retry();
    expect(client.reconcile).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().phase).toBe('completed');
  });

  it('ends a publication whose file changed size after preparation', async () => {
    const { controller, client } = setup();
    const prepared = fixture();
    prepared.assets[1].open = async () => new Blob(['changed']);
    await controller.publish('owner', details, async () => prepared);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false, uncertain: false,
      error: 'The size of sparse/0/1.bin changed. Start a new publication.' });
    expect(client.upload).not.toHaveBeenCalled();
  });

  it('keeps a cancelled publication retryable even when the cancelled step hit a size limit', async () => {
    const { controller } = setup();
    const prepared = fixture();
    prepared.assets[0].open = async () => { controller.cancel(); throw new HfError('Limit', undefined, true); };
    await controller.publish('owner', details, async () => prepared);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', canRetry: true });
  });
});
