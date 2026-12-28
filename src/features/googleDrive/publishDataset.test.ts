import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { cleanupArchiveTemporaryFiles } from '../../archive/temporaryStorage';
import { stageExport } from '../../archive/exportStorage';
import { stubStreamStorage } from '../../test/streamStorage';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HfError } from '../shared/http';
import { buildCamera, buildDatasetState, buildImage, buildLoadedFiles, buildPoint3D, buildReconstruction } from '../../test/builders';
import { createIdentityEuler } from '../../utils/sim3dTransforms';
import { prepareDriveArchive } from './prepareArchive';
import { createDrivePublicationController } from './publishDataset';
import { DRIVE_UPLOAD_CHUNK_BYTES, GoogleDrivePublishError, type DrivePublishedFile } from '../shared/googleDriveUpload';

beforeEach(() => { vi.stubGlobal('Blob', NodeBlob); });
afterEach(() => { vi.unstubAllGlobals(); });
function fixture(size = 20) {
  const blob = new Blob([new Uint8Array(size)]);
  let file: DrivePublishedFile | null = null;
  let operation = '';
  let name = '';
  const uploaded = () => ({ id: 'DRIVE_FILE_123456789', name, size: String(blob.size), mimeType: 'application/zip', md5Checksum: 'fixture-md5', appProperties: { colmapviewOperation: operation }, permissions: [{ type: 'user', role: 'owner' }] });
  const client = {
    owner: vi.fn().mockResolvedValue('account-one'), generateId: vi.fn().mockResolvedValue('DRIVE_FILE_123456789'),
    file: vi.fn().mockImplementation(async () => file),
    start: vi.fn().mockImplementation(async (_id, filename, marker) => { name = filename; operation = marker; return 'session'; }),
    status: vi.fn().mockResolvedValue({ complete: false, offset: 8 }),
    chunk: vi.fn().mockImplementation(async (_url, _blob, _offset, _signal, progress) => { progress(blob.size); file = uploaded(); return { complete: true, offset: blob.size }; }),
    share: vi.fn().mockImplementation(async () => { file!.permissions!.push({ type: 'anyone', role: 'reader', allowFileDiscovery: false }); }),
  };
  const prepare = vi.fn().mockResolvedValue({ blob, md5: 'fixture-md5', viewerBaseUrl: 'https://viewer.example/latest/' });
  return { client, prepare, blob, uploaded, controller: createDrivePublicationController(client), setFile: (value: DrivePublishedFile | null) => { file = value; } };
}

describe('Drive publication lifecycle', () => {
  it.each(['retry', 'reset', 'invalidate', 'replace', 'permanent'] as const)('keeps the staged ZIP only while resumable: %s', async outcome => {
    vi.stubGlobal('File', NodeFile);
    const { files, held } = stubStreamStorage(0);
    const { controller, client, prepare } = fixture();
    const stage = async (signal: AbortSignal) => {
      const { blob } = await stageExport(signal, async output => {
        const writer = output.getWriter();
        await writer.write(new Uint8Array(20));
        await writer.close();
      });
      return { blob, md5: 'fixture-md5', viewerBaseUrl: 'https://viewer.example/latest/' };
    };
    client.chunk.mockRejectedValueOnce(new GoogleDrivePublishError('Interrupted', undefined, outcome === 'permanent'));
    await controller.publish('scene', false, stage);
    expect(client.chunk).toHaveBeenCalledOnce();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: outcome !== 'permanent' });
    if (outcome !== 'permanent') {
      await cleanupArchiveTemporaryFiles();
      expect(files.size).toBe(1);
      if (outcome === 'retry') {
        await controller.retry();
        expect(client.chunk.mock.calls[1][1]).toBe(client.chunk.mock.calls[0][1]);
        expect(controller.getSnapshot().phase).toBe('completed');
      } else if (outcome === 'replace') await controller.publish('other', false, prepare);
      else if (outcome === 'reset') controller.reset();
      else controller.invalidate();
    }
    await vi.waitFor(() => expect(held.size).toBe(0));
    expect(files.size).toBe(0);
  });

  it('saves privately, verifies the committed archive and produces credential-free Drive/viewer links', async () => {
    const { controller, client, prepare } = fixture();
    await controller.publish('scene', false, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'completed', bytesDone: 20, receipt: { shared: false,
      driveUrl: 'https://drive.google.com/file/d/DRIVE_FILE_123456789/view', viewerUrl: 'https://viewer.example/latest/?url=https://drive.google.com/file/d/DRIVE_FILE_123456789/view' } });
    expect(client.share).not.toHaveBeenCalled();
    expect(client.file).toHaveBeenCalledTimes(2);
    await controller.retry();
    expect(client.chunk).toHaveBeenCalledOnce();
  });
  it('shares only after upload and checksum verification, then verifies reader permission', async () => {
    const { controller, client, prepare } = fixture();
    await controller.publish('scene.zip', true, prepare);
    expect(client.file.mock.invocationCallOrder[1]).toBeLessThan(client.share.mock.invocationCallOrder[0]);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'completed', receipt: { shared: true } });
    expect(client.file).toHaveBeenCalledTimes(3);
  });
  it('resumes from the server offset after a network interruption without generating another ID or repackaging', async () => {
    const { controller, client, prepare } = fixture();
    client.chunk.mockRejectedValueOnce(new GoogleDrivePublishError('Network interrupted.'));
    await controller.publish('scene', false, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true });
    // Reserving an ID does not create a Drive file or a usable Drive link.
    expect(controller.getSnapshot().fileUrl).toBeUndefined();
    await controller.retry();
    expect(client.status).toHaveBeenCalledOnce();
    expect(client.chunk.mock.calls[1][2]).toBe(8);
    expect(client.start).toHaveBeenCalledOnce();
    expect(client.generateId).toHaveBeenCalledOnce();
    expect(prepare).toHaveBeenCalledOnce();
    expect(controller.getSnapshot().phase).toBe('completed');
  });
  it('reconciles a lost final upload response without transferring or sharing twice', async () => {
    const { controller, client, prepare, setFile, uploaded } = fixture();
    client.chunk.mockImplementationOnce(async () => { setFile(uploaded()); throw new GoogleDrivePublishError('Lost final response'); });
    await controller.publish('scene', true, prepare);
    await controller.retry();
    expect(client.chunk).toHaveBeenCalledOnce();
    expect(client.share).toHaveBeenCalledOnce();
    expect(controller.getSnapshot().phase).toBe('completed');
  });
  it.each([
    { left: 'an empty file', size: '0', starts: 2, chunks: 1 },
    { left: 'the complete ZIP', size: '20', starts: 1, chunks: 0 },
  ])('adopts $left that a lost create response left behind instead of failing on the 409', async ({ size, starts, chunks }) => {
    const { controller, client, prepare, setFile, uploaded } = fixture();
    client.start.mockImplementationOnce(async (_id, filename, marker) => {
      setFile({ ...uploaded(), name: filename, appProperties: { colmapviewOperation: marker }, size, md5Checksum: size === '0' ? undefined : 'fixture-md5' });
      throw new GoogleDrivePublishError('The file already exists.', 409);
    });
    await controller.publish('scene', false, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'completed', receipt: { driveUrl: 'https://drive.google.com/file/d/DRIVE_FILE_123456789/view' } });
    expect(client.start).toHaveBeenCalledTimes(starts);
    expect(client.start.mock.calls.map(call => call[5])).toEqual(starts === 2 ? [false, true] : [false]);
    expect(client.chunk).toHaveBeenCalledTimes(chunks);
    expect(client.generateId).toHaveBeenCalledOnce();
  });
  it('keeps the 409 and offers a retry when no file came of the lost create', async () => {
    const { controller, client, prepare } = fixture();
    client.start.mockRejectedValueOnce(new GoogleDrivePublishError('The file already exists.', 409));
    await controller.publish('scene', false, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true, error: 'The file already exists.' });
    expect(client.file).toHaveBeenCalledTimes(2);
    expect(client.chunk).not.toHaveBeenCalled();
  });
  it.each(['anyone', 'domain'])('does not fill an empty file granted %s access between a lost create response and Retry', async type => {
    const { controller, client, prepare, setFile, uploaded } = fixture();
    let interruptedFile!: DrivePublishedFile;
    client.start.mockImplementationOnce(async (_id, filename, marker) => {
      interruptedFile = { ...uploaded(), name: filename, appProperties: { colmapviewOperation: marker }, size: '0', md5Checksum: undefined };
      setFile(interruptedFile);
      throw new GoogleDrivePublishError('Lost create response.');
    });
    await controller.publish('scene', false, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true });
    interruptedFile.permissions!.push({ type, role: 'reader' });
    client.chunk.mockImplementationOnce(async () => {
      interruptedFile.size = '20'; interruptedFile.md5Checksum = 'fixture-md5';
      return { complete: true, offset: 20 };
    });
    await controller.retry();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true,
      error: 'This file was shared outside the publication. Review its sharing settings in Drive.' });
    expect(client.start).toHaveBeenCalledOnce();
    expect(client.chunk).not.toHaveBeenCalled();
    expect(client.status).not.toHaveBeenCalled();
    expect(client.share).not.toHaveBeenCalled();
  });
  it.each(['anyone', 'domain'])('does not resume a private upload after its file gains %s access', async type => {
    const { controller, client, prepare, setFile, uploaded } = fixture();
    let interruptedFile!: DrivePublishedFile;
    client.chunk.mockImplementationOnce(async () => {
      interruptedFile = { ...uploaded(), size: '0', md5Checksum: undefined };
      setFile(interruptedFile);
      throw new GoogleDrivePublishError('Network interrupted.');
    });
    await controller.publish('scene', false, prepare);
    interruptedFile.permissions!.push({ type, role: 'reader' });
    await controller.retry();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true,
      error: 'This file was shared outside the publication. Review its sharing settings in Drive.' });
    expect(client.status).not.toHaveBeenCalled();
    expect(client.start).toHaveBeenCalledOnce();
    expect(client.chunk).toHaveBeenCalledOnce();
    expect(client.share).not.toHaveBeenCalled();
  });
  it.each(['anyone', 'domain'])('does not adopt an empty file with %s access after a 409', async type => {
    const { controller, client, prepare, setFile, uploaded } = fixture();
    client.start.mockImplementationOnce(async (_id, filename, marker) => {
      setFile({ ...uploaded(), name: filename, appProperties: { colmapviewOperation: marker }, size: '0', md5Checksum: undefined,
        permissions: [{ type: 'user', role: 'owner' }, { type, role: 'reader' }] });
      throw new GoogleDrivePublishError('The file already exists.', 409);
    });
    await controller.publish('scene', false, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true,
      error: 'This file was shared outside the publication. Review its sharing settings in Drive.' });
    expect(client.start).toHaveBeenCalledOnce();
    expect(client.chunk).not.toHaveBeenCalled();
    expect(client.share).not.toHaveBeenCalled();
  });
  it.each(['anyone', 'domain'])('does not report a private save while the file grants %s access', async type => {
    const { controller, client, prepare, setFile, uploaded } = fixture();
    client.chunk.mockImplementationOnce(async () => {
      setFile({ ...uploaded(), permissions: [{ type: 'user', role: 'owner' }, { type, role: 'reader' }] });
      return { complete: true, offset: 20 };
    });
    await controller.publish('scene', false, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true,
      error: 'This file was shared outside the publication. Review its sharing settings in Drive.' });
    expect(controller.getSnapshot().receipt).toBeUndefined();
    expect(client.share).not.toHaveBeenCalled();
  });
  it('rechecks an applied sharing change when the permission response is lost', async () => {
    const { controller, client, prepare, setFile, uploaded } = fixture();
    client.share.mockImplementationOnce(async () => { setFile({ ...uploaded(), permissions: [{ type: 'anyone', role: 'reader', allowFileDiscovery: false }] }); throw new GoogleDrivePublishError('Lost sharing response'); });
    await controller.publish('scene', true, prepare);
    expect(controller.getSnapshot().receipt).toBeUndefined();
    await controller.retry();
    expect(client.share).toHaveBeenCalledOnce();
    expect(controller.getSnapshot().receipt?.shared).toBe(true);
  });
  it('restarts an expired session using the same file ID', async () => {
    const { controller, client, prepare } = fixture();
    client.chunk.mockRejectedValueOnce(new GoogleDrivePublishError('Interrupted'));
    client.status.mockRejectedValueOnce(new GoogleDrivePublishError('Session expired', 404));
    await controller.publish('scene', false, prepare);
    await controller.retry();
    expect(client.start).toHaveBeenCalledTimes(2);
    expect(client.start.mock.calls[0][0]).toBe(client.start.mock.calls[1][0]);
    expect(client.generateId).toHaveBeenCalledOnce();
    expect(controller.getSnapshot().phase).toBe('completed');
  });
  it('stops a retry under a different Google account before touching its files', async () => {
    const { controller, client, prepare } = fixture();
    client.chunk.mockRejectedValueOnce(new GoogleDrivePublishError('Interrupted'));
    await controller.publish('scene', false, prepare);
    client.owner.mockResolvedValue('different-account');
    await controller.retry();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', error: expect.stringContaining('account that started') });
    expect(client.chunk).toHaveBeenCalledOnce();
  });
  it.each(['operation', 'checksum', 'name'])('rejects a file changed outside publication (%s), leaving sharing untouched', async change => {
    const { controller, client, prepare, setFile, uploaded } = fixture();
    client.chunk.mockImplementationOnce(async () => {
      const file = uploaded();
      if (change === 'operation') file.appProperties = { colmapviewOperation: 'different' };
      if (change === 'checksum') file.md5Checksum = 'different';
      if (change === 'name') file.name = 'other.zip';
      setFile(file); return { complete: true, offset: 20 };
    });
    await controller.publish('scene', true, prepare);
    expect(controller.getSnapshot().phase).toBe('failed');
    expect(controller.getSnapshot().receipt).toBeUndefined();
    expect(client.share).not.toHaveBeenCalled();
  });
  it('cancels an in-flight chunk and retries after checking server state', async () => {
    const { controller, client, prepare } = fixture();
    let started!: () => void;
    const pending = new Promise<void>(resolve => { started = resolve; });
    client.chunk.mockImplementationOnce(async (_url, _blob, _offset, signal) => { started(); return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })); });
    const attempt = controller.publish('scene', false, prepare);
    await pending;
    controller.cancel(); await attempt;
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', canRetry: true });
    await controller.retry();
    expect(controller.getSnapshot().phase).toBe('completed');
  });
  it('returns a finished publication to a fresh form when the dataset changes', async () => {
    const { controller, client, prepare } = fixture();
    await controller.publish('scene', true, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'completed', receipt: { shared: true } });
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.invalidate();
    expect(controller.getSnapshot()).toEqual({ phase: 'idle', message: '', bytesDone: 0, bytesTotal: 0, filesDone: 0, filesTotal: 0, canRetry: false });
    expect(listener).toHaveBeenCalledOnce();
    await controller.retry();
    expect(controller.getSnapshot().phase).toBe('idle');
    expect(client.file).toHaveBeenCalledTimes(3);
  });
  const idle = { phase: 'idle', message: '', bytesDone: 0, bytesTotal: 0, filesDone: 0, filesTotal: 0, canRetry: false };
  it.each([
    ['a failed publication', 'failed', (drive: ReturnType<typeof fixture>) => {
      drive.client.share.mockRejectedValueOnce(new GoogleDrivePublishError('Organization denied sharing', 403));
    }],
    ['a cancelled publication', 'cancelled', (drive: ReturnType<typeof fixture>) => {
      drive.client.chunk.mockImplementationOnce(async (_url, _blob, _offset, signal: AbortSignal) => { drive.controller.cancel(); signal.throwIfAborted(); });
    }],
    ['a publication ended by a permanent failure', 'failed', (drive: ReturnType<typeof fixture>) => {
      drive.prepare.mockRejectedValueOnce(new GoogleDrivePublishError('The source file images/a.jpg changed. Publish again.', undefined, true));
    }],
  ])('returns %s to a fresh form when another dataset loads', async (_, phase, stop) => {
    const drive = fixture();
    stop(drive);
    await drive.controller.publish('scene', true, drive.prepare);
    expect(drive.controller.getSnapshot().phase).toBe(phase);
    drive.controller.invalidate();
    expect(drive.controller.getSnapshot()).toEqual(idle);
    await drive.controller.retry();
    expect(drive.controller.getSnapshot()).toEqual(idle);
  });
  it('returns a finished publication to a fresh form, without its link, when the scene is edited or images are marked for deletion', async () => {
    const { controller, client, prepare } = fixture();
    await controller.publish('scene', true, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'completed', fileUrl: expect.any(String), receipt: { shared: true } });
    controller.invalidate('edit');
    expect(controller.getSnapshot()).toEqual(idle);
    await controller.retry();
    expect(controller.getSnapshot()).toEqual(idle);
    expect(client.chunk).toHaveBeenCalledOnce();
  });
  it('keeps uploading a built ZIP when the scene is edited or images are marked for deletion, as Hugging Face does', async () => {
    const { controller, client, prepare } = fixture();
    let marked = false;
    const assertCurrent = () => { if (marked) throw new HfError('The reconstruction changed while preparing. Publish again.'); };
    const upload = client.chunk.getMockImplementation()!;
    client.chunk.mockImplementationOnce(async (...args: unknown[]) => { marked = true; controller.invalidate('edit'); return upload(...args); });
    await controller.publish('scene', false, prepare, assertCurrent);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'completed', receipt: { shared: false } });
  });
  it('offers a retry of a built ZIP while images are marked for deletion', async () => {
    const { controller, client, prepare } = fixture();
    let marked = false;
    const assertCurrent = () => { if (marked) throw new HfError('The reconstruction changed while preparing. Publish again.'); };
    client.chunk.mockRejectedValueOnce(new GoogleDrivePublishError('Interrupted'));
    await controller.publish('scene', false, prepare, assertCurrent);
    marked = true;
    controller.invalidate('edit');
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true });
    await controller.retry();
    expect(controller.getSnapshot().phase).toBe('completed');
    expect(prepare).toHaveBeenCalledOnce();
  });
  it('still stops a publication whose scene is edited before its ZIP is built', async () => {
    const { controller, client } = fixture();
    let resolve!: (value: unknown) => void;
    const prepare = vi.fn().mockImplementation(() => new Promise(result => { resolve = result; }));
    const attempt = controller.publish('scene', false, prepare);
    controller.invalidate('edit');
    resolve({ blob: new Blob(['late']), md5: 'md5', viewerBaseUrl: 'https://viewer.example/' });
    await attempt; await controller.retry();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', canRetry: false });
    expect(client.generateId).not.toHaveBeenCalled();
  });
  it('drops a failed preparation once the scene is edited, as its snapshot is stale', async () => {
    const { controller, prepare } = fixture();
    prepare.mockRejectedValueOnce(new HfError('x', 503));
    await controller.publish('scene', false, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true });
    controller.invalidate('edit');
    expect(controller.getSnapshot()).toEqual(idle);
  });
  it('invalidates a changed dataset during preparation and prevents a late upload or retry', async () => {
    const { controller, client } = fixture();
    let resolve!: (value: unknown) => void;
    const prepare = vi.fn().mockImplementation(() => new Promise(result => { resolve = result; }));
    const attempt = controller.publish('scene', false, prepare);
    controller.invalidate();
    resolve({ blob: new Blob(['late']), md5: 'md5', viewerBaseUrl: 'https://viewer.example/' });
    await attempt; await controller.retry();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', canRetry: false });
    expect(client.generateId).not.toHaveBeenCalled();
  });
  it('cancels the upload of a built ZIP when another dataset loads, so the old dataset never shows a receipt', async () => {
    const { controller, client, prepare } = fixture();
    let uploading!: () => void;
    const chunkStarted = new Promise<void>(resolve => { uploading = resolve; });
    let answer!: () => void;
    const upload = client.chunk.getMockImplementation()!;
    // The chunk's response still arrives after the cancel.
    client.chunk.mockImplementationOnce(async (...args: unknown[]) => {
      uploading();
      await new Promise<void>(resolve => { answer = resolve; });
      return upload(...args);
    });
    const attempt = controller.publish('scene', true, prepare);
    await chunkStarted;
    expect(controller.getSnapshot().phase).toBe('uploading');
    controller.invalidate('dataset');
    answer();
    await attempt;
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', message: 'The dataset changed. Start a new Drive publication.',
      canRetry: false });
    await controller.retry();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', canRetry: false });
    expect(controller.getSnapshot().receipt).toBeUndefined();
    expect(client.share).not.toHaveBeenCalled();
    expect(client.chunk).toHaveBeenCalledOnce();
  });
  it('rejects stalled and forward-jumping acknowledgements without declaring success', async () => {
    const { controller, client, prepare } = fixture(DRIVE_UPLOAD_CHUNK_BYTES + 10);
    client.chunk.mockResolvedValueOnce({ complete: false, offset: 0 });
    await controller.publish('scene', false, prepare);
    expect(controller.getSnapshot().error).toContain('did not confirm');
    client.status.mockResolvedValueOnce({ complete: false, offset: 0 });
    client.chunk.mockResolvedValueOnce({ complete: false, offset: DRIVE_UPLOAD_CHUNK_BYTES + 1 });
    await controller.retry();
    expect(controller.getSnapshot().error).toContain('inconsistent');
  });
  it('does not claim sharing succeeded when the organization denies it', async () => {
    const { controller, client, prepare } = fixture();
    client.share.mockRejectedValueOnce(new GoogleDrivePublishError('Organization denied sharing', 403));
    await controller.publish('scene', true, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', fileUrl: expect.stringContaining('drive.google.com'), canRetry: true });
    expect(controller.getSnapshot().receipt).toBeUndefined();
  });
  it('keeps offering a retry after a transient Hugging Face read failure', async () => {
    const { controller, prepare } = fixture();
    prepare.mockRejectedValueOnce(new HfError('x', 503));
    await controller.publish('scene', false, prepare);
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true, error: 'x' });
    await controller.retry();
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().phase).toBe('completed');
  });
  it('ends a publication whose image folder has 10,000 files', async () => {
    const { controller, client } = fixture();
    const images = Array.from({ length: 10_000 }, (_, index) => buildImage({ imageId: index + 1, name: `${index}.jpg` }));
    const input = { sourceKey: 'remote', modelRevision: 0, source: null, activeSplatId: null,
      reconstruction: buildReconstruction({ cameras: [buildCamera()], images, points3D: [buildPoint3D()] }),
      dataset: buildDatasetState({ sourceType: 'url', imageUrlBase: 'https://bucket.example/images/' }),
      transform: createIdentityEuler(), splatTransform: createIdentityEuler(), config: {}, viewState: null, appVersion: 'test', viewerBaseUrl: 'https://viewer.example/' };
    await controller.publish('scene', false, (signal, progress) => prepareDriveArchive(input, signal, progress, () => {}));
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false, error: 'A dataset folder has too many files for publication.' });
    expect(client.owner).not.toHaveBeenCalled();
  });
  it('ends a publication of a local model dropped without its images', async () => {
    const { controller, client } = fixture();
    const input = { sourceKey: 'local', modelRevision: 0, source: null, activeSplatId: null,
      reconstruction: buildReconstruction({ cameras: [buildCamera()], images: [buildImage({ name: 'photo.jpg' })], points3D: [buildPoint3D()] }),
      dataset: buildDatasetState({ sourceType: 'local', loadedFiles: buildLoadedFiles({ imageFiles: new Map() }) }),
      transform: createIdentityEuler(), splatTransform: createIdentityEuler(), config: {}, viewState: null, appVersion: 'test', viewerBaseUrl: 'https://viewer.example/' };
    let prepares = 0;
    await controller.publish('scene', false, (signal, progress) => { prepares++; return prepareDriveArchive(input, signal, progress, () => {}); });
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false,
      error: 'Original image photo.jpg is unavailable. Load its original file before publishing.' });
    await controller.retry();
    expect(prepares).toBe(1);
    expect(client.owner).not.toHaveBeenCalled();
  });
  it('ends a publication whose dataset has a malformed remote file URL', async () => {
    const { controller, client } = fixture();
    const request = vi.fn(); vi.stubGlobal('fetch', request);
    const input = { sourceKey: 'remote', modelRevision: 0, source: null, activeSplatId: null,
      reconstruction: buildReconstruction({ cameras: [buildCamera()], images: [buildImage({ name: 'photo.jpg' })], points3D: [buildPoint3D()] }),
      dataset: buildDatasetState({ sourceType: 'url', imageNameToUrl: { 'photo.jpg': 'https://huggingface.co/datasets/owner/scene/resolve/main/images/%E0%A4%A.jpg' } }),
      transform: createIdentityEuler(), splatTransform: createIdentityEuler(), config: {}, viewState: null, appVersion: 'test', viewerBaseUrl: 'https://viewer.example/' };
    let prepares = 0;
    await controller.publish('scene', false, (signal, progress) => { prepares++; return prepareDriveArchive(input, signal, progress, () => {}); });
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false, error: 'The dataset has an invalid Hugging Face file URL.' });
    await controller.retry();
    expect(prepares).toBe(1);
    expect(client.owner).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
  it('keeps a cancelled publication retryable even when the cancelled step hit a size limit', async () => {
    const { controller } = fixture();
    await controller.publish('scene', false, async () => { controller.cancel(); throw new HfError('Limit', undefined, true); });
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', canRetry: true });
  });
});

/** Force collection: V8 keeps WeakRef targets alive until the current task ends. */
async function collected(ref: WeakRef<object>): Promise<boolean> {
  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc') as () => void;
  for (let attempt = 0; attempt < 10 && ref.deref(); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 0));
    gc();
  }
  return ref.deref() === undefined;
}
/** Publishes with closures that are the only references to a stand-in for the captured PublicationInput. */
function publishTracked(controller: ReturnType<typeof fixture>['controller'], prepare: (signal: AbortSignal) => Promise<unknown>) {
  let ref!: WeakRef<object>;
  const attempt = (() => {
    const input = { reconstruction: new Uint8Array(1024) };
    ref = new WeakRef(input);
    return controller.publish('scene', false, async signal => { void input; return await prepare(signal) as never; }, () => { void input; });
  })();
  return { attempt, ref };
}

describe('Drive publication memory', () => {
  it('releases the published dataset once the upload completes', async () => {
    const { controller, blob } = fixture();
    const { attempt, ref } = publishTracked(controller, async () => ({ blob, md5: 'fixture-md5', viewerBaseUrl: 'https://viewer.example/latest/' }));
    await attempt;
    expect(controller.getSnapshot().phase).toBe('completed');
    expect(await collected(ref)).toBe(true);
  });
  it('releases a failed publication’s dataset when the dataset changes, and never retries it', async () => {
    const { controller, client, blob } = fixture();
    client.chunk.mockRejectedValueOnce(new GoogleDrivePublishError('Interrupted'));
    const { attempt, ref } = publishTracked(controller, async () => ({ blob, md5: 'fixture-md5', viewerBaseUrl: 'https://viewer.example/latest/' }));
    await attempt;
    controller.invalidate();
    await controller.retry();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'idle', canRetry: false });
    expect(client.chunk).toHaveBeenCalledOnce();
    expect(await collected(ref)).toBe(true);
  });
  it('drops a ZIP that finishes preparing after the dataset changed', async () => {
    const { controller, client } = fixture();
    let finish!: () => void;
    let late!: WeakRef<object>;
    const { attempt, ref } = publishTracked(controller, () => new Promise(resolve => {
      finish = () => { const blob = new Blob(['late']); late = new WeakRef(blob); resolve({ blob, md5: 'md5', viewerBaseUrl: 'https://viewer.example/' }); };
    }));
    controller.invalidate();
    finish();
    // The resolver would otherwise keep the settled promise, and so the ZIP, reachable from this test.
    finish = () => {};
    await attempt;
    expect(controller.getSnapshot()).toMatchObject({ phase: 'cancelled', canRetry: false });
    expect(client.owner).not.toHaveBeenCalled();
    expect(await collected(ref)).toBe(true);
    expect(await collected(late)).toBe(true);
  });
  it('ends a publication that failed a size limit instead of offering a retry', async () => {
    const { controller, client } = fixture();
    const limit = new GoogleDrivePublishError('The mask for photo.jpg exceeds the 128 MiB publication limit for non-splat files.', undefined, true);
    const { attempt, ref } = publishTracked(controller, async () => { throw limit; });
    await attempt;
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false, error: limit.message });
    await controller.retry();
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false, error: limit.message });
    expect(client.owner).not.toHaveBeenCalled();
    expect(await collected(ref)).toBe(true);
  });
  it('ends a publication that failed a Hugging Face size limit the same way', async () => {
    const { controller, client } = fixture();
    const limit = new HfError('The file images/photo.jpg exceeds the 128 MiB publication limit.', undefined, true);
    let prepares = 0;
    const { attempt, ref } = publishTracked(controller, async () => { prepares++; throw limit; });
    await attempt;
    expect(controller.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: false, error: limit.message });
    await controller.retry();
    expect(prepares).toBe(1);
    expect(client.owner).not.toHaveBeenCalled();
    expect(await collected(ref)).toBe(true);
  });
});
