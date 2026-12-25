import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useNotificationStore, usePointCloudStore, useReconstructionStore, useUIStore } from '../../store';
import type { CameraDatasetManifest } from '../../types/cameraDatasetManifest';
import { isReconstructionSnapshot, ReconstructionService } from '../../reconstruction/reconstructionService';
import { loadCameraUrlSource } from './urlLoaderCameraSource';
import { useFileDropzone } from '../../hooks/useFileDropzone';

// Only the first window, which contains the complete vertex table, is resident.
class SparseCloudFile extends NodeFile {
  constructor(...args: ConstructorParameters<typeof NodeFile>) {
    super(...args);
    if (this.name.endsWith('.ply')) Object.defineProperty(this, 'size', { value: 65 * 1024 * 1024 });
  }
  override arrayBuffer() {
    if (this.name.endsWith('.ply')) throw new Error('Whole PLY read');
    return super.arrayBuffer();
  }
}

function plyWindow() {
  const bytes = new Uint8Array(1024 * 1024);
  const header = new TextEncoder().encode('ply\nformat binary_little_endian 1.0\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nend_header\n');
  bytes.set(header);
  const row = new DataView(bytes.buffer, header.length);
  row.setFloat32(0, 1, true); row.setFloat32(4, 2, true); row.setFloat32(8, 3, true);
  return bytes;
}

beforeEach(() => {
  vi.stubGlobal('File', SparseCloudFile);
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('Worker', undefined);
  usePointCloudStore.setState({ showPointCloud: false, minTrackLength: 2 });
});

afterEach(() => {
  cleanup();
  useReconstructionStore.getState().clear();
  usePointCloudStore.setState(usePointCloudStore.getInitialState(), true);
  useUIStore.setState(useUIStore.getInitialState(), true);
  useNotificationStore.getState().clearAll();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('installs a standalone cloud as a queryable, visible scene without publishing synthetic pose files', async () => {
  const { result } = renderHook(useFileDropzone);
  const cloud = new File([plyWindow()], 'scan.ply');
  const files = new Map([[cloud.name, cloud]]);
  await act(async () => {
    expect(await result.current.processFiles(files, undefined, { throwOnError: true })).toBe(true);
  });
  const { wasmReconstruction: source, reconstruction, loadedFiles, droppedFiles } = useReconstructionStore.getState();
  expect(loadedFiles?.points3DFile).toBe(cloud);
  expect(droppedFiles?.get(cloud.name)).toBe(cloud);
  expect(loadedFiles?.camerasFile).toBeUndefined();
  expect(loadedFiles?.imagesFile).toBeUndefined();
  expect(loadedFiles?.splatFile).toBeUndefined();
  expect(reconstruction?.images.size).toBe(0);
  expect(reconstruction?.globalStats.totalPoints).toBe(1);
  expect(reconstruction?.points3D).toBeUndefined();
  if (!isReconstructionSnapshot(source) || !source.paged) throw new Error('Missing paged scene');
  const { showPointCloud, minTrackLength } = usePointCloudStore.getState();
  expect(showPointCloud).toBe(true);
  const page = await source.pointView({
    clip: [0.25, 0, 0, 0, 0, 0.25, 0, 0, 0, 0, 0.25, 0, 0, 0, 0, 1], limit: 1,
    minTrackLength, maxReprojectionError: 1, thinning: 0, selectedImageId: null,
  });
  expect([...page.positions]).toEqual([1, 2, 3]);
  expect([...page.trackLengths]).toEqual([0]);

  const controller = new AbortController();
  const replacement = vi.spyOn(ReconstructionService.prototype, 'load');
  const other = new File([plyWindow()], 'replacement.ply');
  await act(async () => {
    expect(await result.current.processFiles(new Map([[other.name, other]]), undefined, {
      signal: controller.signal, beforeSceneCommit: async () => { controller.abort(); },
    })).toBe(false);
  });
  expect(replacement.mock.contexts[0]).toMatchObject({ isDisposed: true });
  expect(useReconstructionStore.getState().wasmReconstruction).toBe(source);
  expect(source.service.isDisposed).toBe(false);
  expect(useReconstructionStore.getState().loadedFiles?.points3DFile).toBe(cloud);
  act(() => useReconstructionStore.getState().clear());
  expect(source.service.isDisposed).toBe(true);
});

it('applies a staged remote companion similarity once across Reload and releases only unowned files', async () => {
  const staged = new Map<string, File>();
  const directory = {
    async getFileHandle(name: string) {
      const parts: Uint8Array<ArrayBuffer>[] = [];
      return {
        createWritable: async () => ({
          write: async (bytes: Uint8Array<ArrayBuffer>) => { parts.push(bytes); },
          close: async () => { staged.set(name, new File(parts, name)); },
        }),
        getFile: async () => staged.get(name)!,
      };
    },
    async removeEntry(name: string) { staged.delete(name); },
  };
  vi.stubGlobal('navigator', { userAgent: navigator.userAgent,
    storage: { getDirectory: async () => ({ getDirectoryHandle: async () => directory }) } });
  let body = plyWindow();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { headers: { 'content-length': String(65 * 1024 * 1024) } })));
  const manifest: CameraDatasetManifest = {
    format: 'colmapview-camera-dataset', version: 1, metadataUrl: 'https://camera.test/transforms.json',
    pointCloud: { url: 'https://geometry.test/cloud.ply?version=2', format: 'ply',
      transform: [0, 1, 0, 10, 1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1] },
  };
  const metadata = new File([JSON.stringify({
    w: 800, h: 800, camera_angle_x: Math.PI / 2,
    frames: [{ file_path: 'photo.jpg', transform_matrix: [[1, 0, 0, 1], [0, 1, 0, 2], [0, 0, 1, 3], [0, 0, 0, 1]] }],
  })], 'transforms.json');
  const { result } = renderHook(useFileDropzone);
  const { setSourceInfo, setUrlProgress } = useReconstructionStore.getState();
  const deps = { processFiles: result.current.processFiles, setSourceInfo, setUrlProgress };
  await act(async () => {
    expect(await loadCameraUrlSource(manifest.metadataUrl, deps, metadata, manifest)).toBe(true);
  });
  const { wasmReconstruction: first, loadedFiles, droppedFiles } = useReconstructionStore.getState();
  if (!isReconstructionSnapshot(first) || !first.paged) throw new Error('Missing paged companion');
  expect([...first.getPositions()]).toEqual([12, 1, -3]);
  expect(first.reconstruction.images.get(1)?.tvec).toEqual([-1, 2, 3]);
  expect(loadedFiles?.points3DFile?.name).toBe('cloud.ply');
  expect(staged.size).toBe(1);
  await act(async () => { expect(await result.current.reloadFiles(droppedFiles!)).toBe(true); });
  const reloaded = useReconstructionStore.getState().wasmReconstruction;
  expect(first.service.isDisposed).toBe(true);
  if (!isReconstructionSnapshot(reloaded) || !reloaded.paged) throw new Error('Missing reloaded paged companion');
  expect([...reloaded.getPositions()]).toEqual([12, 1, -3]);
  expect(useReconstructionStore.getState().loadedFiles?.points3DFile).toBe(loadedFiles?.points3DFile);

  body = new TextEncoder().encode('not a PLY');
  await expect(loadCameraUrlSource(manifest.metadataUrl, deps, metadata, manifest))
    .rejects.toMatchObject({ code: 'INVALID_POINT_CLOUD' });
  expect(useReconstructionStore.getState().wasmReconstruction).toBe(reloaded);
  expect(staged.size).toBe(1);
  act(() => useReconstructionStore.getState().clear());
  await vi.waitFor(() => expect(staged.size).toBe(0));
});
