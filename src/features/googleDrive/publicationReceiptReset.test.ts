import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { useDeletionStore, useReconstructionStore } from '../../store';
import { buildImage, buildLoadedFiles, buildPoint3D, buildReconstruction } from '../../test/builders';
import { stubStreamStorage } from '../../test/streamStorage';
import { cleanupArchiveTemporaryFiles } from '../../archive/temporaryStorage';
import { readSceneFile } from '../../archive/sceneFiles';
import { clearActiveSplatFile } from '../../utils/splatFileSourcePolicy';
import { assertPublicationInputCurrent, capturePublicationInput } from '../shared/publicationSnapshot';
import { GoogleDrivePublishError } from '../shared/googleDriveUpload';
import { drivePublication, publishCurrentDatasetToDrive } from '../publishing/googleDrivePublicationRuntime';

const client = vi.hoisted(() => {
  const files = new Map<string, Record<string, unknown>>();
  let ids = 0;
  let upload = { id: '', name: '', operation: '' };
  const hooks = { beforeChunk: () => {} };
  return {
    hooks,
    owner: async () => 'account', generateId: async () => `DRIVE_FILE_${String(++ids).padStart(9, '0')}`,
    file: async (id: string) => files.get(id) ?? null,
    start: async (id: string, name: string, operation: string) => { upload = { id, name, operation }; return 'session'; },
    status: async () => ({ complete: false, offset: 0 }),
    chunk: async (_url: string, blob: Blob) => {
      hooks.beforeChunk();
      files.set(upload.id, { id: upload.id, name: upload.name, size: String(blob.size), mimeType: 'application/zip', md5Checksum: 'md5',
        appProperties: { colmapviewOperation: upload.operation }, permissions: [] });
      return { complete: true, offset: blob.size };
    },
    share: async () => {},
  };
});
vi.mock('../shared/googleDriveUpload', async importOriginal => ({ ...await importOriginal<typeof import('../shared/googleDriveUpload')>(), createDriveUploadClient: () => client }));

const archive = async () => ({ blob: new Blob(['zip']), md5: 'md5', viewerBaseUrl: 'https://viewer.example/' });

describe('Drive publication receipt', () => {
  beforeEach(() => {
    vi.stubGlobal('Blob', NodeBlob);
    drivePublication.reset();
    client.hooks.beforeChunk = () => {};
    useDeletionStore.setState({ pendingDeletions: new Set() });
    useReconstructionStore.setState({ ...useReconstructionStore.getInitialState(),
      reconstruction: buildReconstruction(), sourceType: 'url', sourceUrl: 'https://example.test/fixture/' }, true);
  });

  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('retains the captured tile across a failed preparation, then holds only the retryable ZIP', async () => {
    vi.stubGlobal('File', NodeFile);
    vi.stubEnv('VITE_HUB_BASE_URL', '');
    const { files, held } = stubStreamStorage(0);
    const tile = await readSceneFile(new Response('captured bytes'), 'tile.ply');
    const loadedFiles = buildLoadedFiles({ splatFile: tile, splatFileSources: [
      { id: 'tile', path: tile.name, file: tile, url: 'https://source.example/tile.ply' },
    ] });
    useReconstructionStore.setState({ loadedFiles, imageUrlBase: 'https://source.example/images/', maskUrlBase: null,
      reconstruction: buildReconstruction({ images: [buildImage({ name: 'photo.jpg' })], points3D: [buildPoint3D()] }) });
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 })).mockResolvedValueOnce(new Response('photo'));
    vi.stubGlobal('fetch', fetch);
    const attempt = publishCurrentDatasetToDrive('scene', false);
    useReconstructionStore.setState({ loadedFiles: clearActiveSplatFile(loadedFiles) });
    await attempt;
    expect(drivePublication.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true, error: expect.stringContaining('photo.jpg') });
    await cleanupArchiveTemporaryFiles();
    expect(files.size).toBe(1);
    expect(await [...files.values()][0].text()).toBe('captured bytes');
    client.hooks.beforeChunk = () => { throw new GoogleDrivePublishError('Interrupted transfer'); };
    await drivePublication.retry();
    expect(drivePublication.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true, error: 'Interrupted transfer' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(files.size).toBe(1);
    const entries = unzipSync(new Uint8Array(await [...files.values()][0].arrayBuffer()));
    expect(strFromU8(entries['splats/tile.ply'])).toBe('captured bytes');
    drivePublication.reset();
    await vi.waitFor(() => expect(held.size).toBe(0));
    expect(files.size).toBe(0);
  });

  it('clears a finished Drive receipt when another dataset loads', async () => {
    useReconstructionStore.setState({ reconstruction: buildReconstruction(), sourceType: 'url', sourceUrl: 'https://example.test/a/' });
    await drivePublication.publish('a', false, archive);
    expect(drivePublication.getSnapshot().phase).toBe('completed');
    useReconstructionStore.setState({ reconstruction: buildReconstruction(), sourceUrl: 'https://example.test/b/' });
    expect(drivePublication.getSnapshot().phase).toBe('idle');
    expect(drivePublication.getSnapshot().receipt).toBeUndefined();
  });
  it('clears a failed Drive publication when another dataset loads', async () => {
    client.hooks.beforeChunk = () => { client.hooks.beforeChunk = () => {}; throw new GoogleDrivePublishError('Interrupted'); };
    await drivePublication.publish('b', false, archive);
    expect(drivePublication.getSnapshot()).toMatchObject({ phase: 'failed', canRetry: true, error: 'Interrupted' });
    useReconstructionStore.setState({ reconstruction: buildReconstruction(), sourceUrl: 'https://example.test/c/' });
    expect(drivePublication.getSnapshot()).toMatchObject({ phase: 'idle', canRetry: false });
    expect(drivePublication.getSnapshot().error).toBeUndefined();
  });
  it.each([
    ['the model is edited', () => useReconstructionStore.setState(state => ({ reconstructionEditRevision: state.reconstructionEditRevision + 1 }))],
    ['an image is marked for deletion', () => useDeletionStore.setState({ pendingDeletions: new Set([1]) })],
  ])('clears a finished Drive receipt when %s', async (_, change) => {
    try {
      await drivePublication.publish('d', false, archive);
      expect(drivePublication.getSnapshot()).toMatchObject({ phase: 'completed', fileUrl: expect.any(String), receipt: { shared: false } });
      change();
      expect(drivePublication.getSnapshot()).toMatchObject({ phase: 'idle', canRetry: false });
      expect(drivePublication.getSnapshot().receipt).toBeUndefined();
      expect(drivePublication.getSnapshot().fileUrl).toBeUndefined();
    } finally {
      useDeletionStore.setState({ pendingDeletions: new Set() });
    }
  });
  it('finishes uploading a built ZIP when an image is marked for deletion', async () => {
    const input = capturePublicationInput();
    client.hooks.beforeChunk = () => { useDeletionStore.setState({ pendingDeletions: new Set([1]) }); };
    try {
      await drivePublication.publish('c', false, archive, () => assertPublicationInputCurrent(input));
      expect(drivePublication.getSnapshot()).toMatchObject({ phase: 'completed', receipt: { shared: false } });
    } finally {
      client.hooks.beforeChunk = () => {};
      useDeletionStore.setState({ pendingDeletions: new Set() });
    }
  });
});
