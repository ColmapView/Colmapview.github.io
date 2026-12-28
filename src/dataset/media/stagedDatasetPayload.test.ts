import { describe, expect, it } from 'vitest';
import type { ColmapManifest } from '../../types/manifest';
import type { CameraDatasetImportContext } from './importerTypes';
import {
  attachCameraImport,
  attachMediaArchives,
  attachNativeManifestMedia,
  attachNativeMediaHint,
  attachPhotoOnlyManifestFolder,
  attachVideoManifest,
  createStagedDatasetPayload,
  getStagedFiles,
  isStagedDatasetPayload,
  readCameraImport,
  readMediaArchives,
  readNativeManifestMedia,
  readNativeMediaHint,
  readPhotoOnlyManifestFolder,
  readVideoManifest,
} from './stagedDatasetPayload';

describe('stagedDatasetPayload', () => {
  it('stores and reads typed metadata directly on the envelope without relying on WeakMaps', () => {
    const files = new Map<string, File>([['cameras.bin', new File(['c'], 'cameras.bin')]]);
    const payload = createStagedDatasetPayload(files);
    const cameraImport = { bindings: new Map(), diagnostics: [] } as unknown as CameraDatasetImportContext;
    const hint = { source: { kind: 'local' as const, files }, modelDir: 'sparse/0' };
    const manifest: ColmapManifest = {
      version: 4,
      baseUrl: 'https://example.test/',
      videoImages: { 'a.png': { url: 'a.mp4', bytes: 100, timestamp: 0 } },
    };
    const archives = { bytes: 42 };
    const discovery = { baseUrl: 'https://example.test/', modelDir: 'sparse/0', paths: ['images/a.png'] };
    const folder = { kind: 'huggingface' as const, baseUrl: 'https://example.test/', filePaths: ['a.jpg'] };

    expect(isStagedDatasetPayload(payload)).toBe(true);
    expect(isStagedDatasetPayload(files)).toBe(false);
    expect(getStagedFiles(payload)).toBe(files);
    expect(getStagedFiles(files)).toBe(files);

    attachCameraImport(payload, cameraImport);
    attachNativeMediaHint(payload, hint);
    attachVideoManifest(payload, manifest);
    attachMediaArchives(payload, archives);
    attachNativeManifestMedia(payload, discovery);
    attachPhotoOnlyManifestFolder(payload, folder);

    expect(readCameraImport(payload)).toBe(cameraImport);
    expect(readNativeMediaHint(payload)).toBe(hint);
    expect(readVideoManifest(payload)).toBe(manifest);
    expect(readMediaArchives(payload)).toBe(archives);
    expect(readNativeManifestMedia(payload)).toBe(discovery);
    expect(readPhotoOnlyManifestFolder(payload)).toBe(folder);

    // Metadata attached to the envelope does not pollute the bare Map WeakMap slot.
    expect(readCameraImport(files)).toBeUndefined();
    expect(readNativeMediaHint(files)).toBeUndefined();
  });

  it('supports backwards-compatible bare Map attachments and lifts them into a created payload', () => {
    const files = new Map<string, File>();
    const hint = { source: { kind: 'local' as const, files }, modelDir: '' };
    const manifestWithoutVideo: ColmapManifest = { version: 1, baseUrl: 'https://example.test/' };

    attachNativeMediaHint(files, hint);
    attachVideoManifest(files, manifestWithoutVideo);

    expect(readNativeMediaHint(files)).toBe(hint);
    expect(readVideoManifest(files)).toBeUndefined();

    const lifted = createStagedDatasetPayload(files);
    expect(readNativeMediaHint(lifted)).toBe(hint);
  });
});
