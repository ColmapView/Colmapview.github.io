import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addMediaFilesToCurrentScene,
  appendDroppedFilesToCurrentScene,
  autoMergeMasksIntoCurrentScene,
  classifyLocalMediaPayload,
  createReadOnlyLocalSceneVfs,
  extractPendingVideoFromCurrentScene,
  isRawVideoFileName,
  openUnposedMediaFromVfs,
} from './sceneMediaActions';
import { useReconstructionStore } from '../store/stores/reconstructionStore';
import { useNotificationStore } from '../store/core/notificationStore';
import { useUIStore } from '../store/stores/uiStore';
import type { MediaLayer } from '../store/core/sceneLayers';
import {
  dismissVideoExtractRequest,
  getActiveVideoExtractRequest,
} from './video/videoExtractRequest';
import {
  VFS_ROOT,
  createDroppedFilesMount,
  createOpfsOverlayMount,
  createSceneVfs,
  type VfsPath,
} from '../vfs';
import { clearVfsMediaCaches, getVfsMediaCacheStats, vfsMediaAdapter } from './vfsMediaAdapter';
import { buildCamera, buildImage, buildReconstruction } from '../test/builders';

function makeFile(name: string, content = 'x'): File {
  return new File([content], name);
}

async function makeVfsFromFiles(files: ReadonlyMap<string, File>) {
  const overlay = await createOpfsOverlayMount({ forceMemory: true });
  return createSceneVfs({
    overlay,
    provenance: { kind: 'dropped', sourceName: 'test' },
    initialMounts: [{ mount: createDroppedFilesMount(files, { id: 'initial-dropped' }) }],
  });
}

describe('sceneMediaActions', () => {
  beforeEach(() => {
    useReconstructionStore.getState().clear();
    useNotificationStore.setState({ notifications: [] });
    dismissVideoExtractRequest();
  });

  afterEach(() => {
    useReconstructionStore.getState().clear();
    dismissVideoExtractRequest();
    vi.restoreAllMocks();
  });

  describe('isRawVideoFileName', () => {
    it('matches supported raw video extensions case-insensitively', () => {
      expect(isRawVideoFileName('clip.mp4')).toBe(true);
      expect(isRawVideoFileName('CLIP.MOV')).toBe(true);
      expect(isRawVideoFileName('dir/take.m4v')).toBe(true);
      expect(isRawVideoFileName('web.WeBm')).toBe(true);
      expect(isRawVideoFileName('photo.jpg')).toBe(false);
      expect(isRawVideoFileName('model.ply')).toBe(false);
    });
  });

  describe('classifyLocalMediaPayload', () => {
    it('classifies each supported payload category', () => {
      expect(classifyLocalMediaPayload(['sparse/0/cameras.bin', 'images/a.jpg'])).toBe('colmap-or-camera');
      expect(classifyLocalMediaPayload(['transforms.json', 'images/a.jpg'])).toBe('colmap-or-camera');
      expect(classifyLocalMediaPayload(['scene.ply'])).toBe('splat-or-cloud');
      expect(classifyLocalMediaPayload(['scene.spz', 'photo.jpg'])).toBe('splat-or-cloud');
      expect(classifyLocalMediaPayload(['viewer.yaml'])).toBe('config-only');
      expect(classifyLocalMediaPayload(['masks/a.png', 'masks/b.png'])).toBe('masks-only');
      expect(classifyLocalMediaPayload(['clip.mp4'])).toBe('videos-only');
      expect(classifyLocalMediaPayload(['images/a.jpg', 'clip.mp4'])).toBe('photos-or-mixed');
      expect(classifyLocalMediaPayload(['images/a.jpg', 'masks/a.png'])).toBe('photos-or-mixed');
      expect(classifyLocalMediaPayload(['readme.txt'])).toBe('unknown');
    });
  });

  describe('openUnposedMediaFromVfs', () => {
    it('installs unposed media scene, notifies photo and video counts, and resets view', async () => {
      const resetView = vi.spyOn(useUIStore.getState(), 'resetView');
      const vfs = await makeVfsFromFiles(new Map([
        ['images/001.jpg', makeFile('001.jpg')],
        ['images/002.jpg', makeFile('002.jpg')],
        ['raw/walk.mp4', makeFile('walk.mp4')],
      ]));

      const layer = await openUnposedMediaFromVfs(vfs, {
        sourceType: 'local',
        sourceName: 'trip',
      });

      expect(layer.order).toEqual(['images/001.jpg', 'images/002.jpg']);
      expect(layer.pendingVideos).toHaveLength(1);
      expect(useReconstructionStore.getState().reconstruction).toBeNull();
      expect(useReconstructionStore.getState().sceneVfs).toBe(vfs);
      expect(useReconstructionStore.getState().mediaLayer).toBe(layer);
      expect(resetView).toHaveBeenCalledOnce();
      expect(useNotificationStore.getState().notifications.at(-1)?.message)
        .toBe('Loaded 2 photos (1 video(s) available to extract)');
    });

    it('invokes onBeforeInstall strictly before committing sceneVfs and mediaLayer to the store', async () => {
      const vfs = await makeVfsFromFiles(new Map([
        ['images/001.jpg', makeFile('001.jpg')],
      ]));
      const events: string[] = [];
      const originalInstall = useReconstructionStore.getState().installUnposedMediaScene;
      const spy = vi.spyOn(useReconstructionStore.getState(), 'installUnposedMediaScene').mockImplementation((params) => {
        events.push('install');
        originalInstall(params);
      });

      try {
        await openUnposedMediaFromVfs(vfs, {
          sourceType: 'zip',
          sourceName: 'photos',
          onBeforeInstall: () => {
            events.push('beforeInstall');
            expect(useReconstructionStore.getState().sceneVfs).not.toBe(vfs);
            expect(useReconstructionStore.getState().mediaLayer).toBeNull();
          },
        });
      } finally {
        spy.mockRestore();
      }

      expect(events).toEqual(['beforeInstall', 'install']);
      expect(useReconstructionStore.getState().sceneVfs).toBe(vfs);
      expect(useReconstructionStore.getState().mediaLayer?.order).toEqual(['images/001.jpg']);
    });
  });

  describe('appendDroppedFilesToCurrentScene', () => {
    it('mounts at root when paths do not collide and allocates a unique prefix when they do', async () => {
      const vfs = await makeVfsFromFiles(new Map([
        ['images/a.jpg', makeFile('a.jpg')],
      ]));
      await openUnposedMediaFromVfs(vfs, { sourceType: 'local' });

      const nonColliding = await appendDroppedFilesToCurrentScene(new Map([
        ['images/b.jpg', makeFile('b.jpg')],
      ]));
      expect(nonColliding).toEqual({ addedCount: 1, pendingVideoCount: 0 });
      expect(useReconstructionStore.getState().mediaLayer?.order).toEqual([
        'images/a.jpg',
        'images/b.jpg',
      ]);

      const colliding = await appendDroppedFilesToCurrentScene(new Map([
        ['images/a.jpg', makeFile('a.jpg', 'different')],
      ]));
      expect(colliding).toEqual({ addedCount: 1, pendingVideoCount: 0 });
      const paths = useReconstructionStore.getState().mediaLayer?.order ?? [];
      expect(paths).toHaveLength(3);
      expect(paths.some(path => path.startsWith('added/') && path.endsWith('images/a.jpg'))).toBe(true);
    });

    it('creates a fresh SceneVfs when appending to a legacy scene that lacks one', async () => {
      useReconstructionStore.getState().setDroppedFiles(new Map([
        ['images/existing.jpg', makeFile('existing.jpg')],
      ]));

      const result = await appendDroppedFilesToCurrentScene(new Map([
        ['images/new.jpg', makeFile('new.jpg')],
      ]));

      expect(result).toEqual({ addedCount: 1, pendingVideoCount: 0 });
      expect(useReconstructionStore.getState().sceneVfs).not.toBeNull();
      expect(useReconstructionStore.getState().mediaLayer?.order).toEqual([
        'images/existing.jpg',
        'images/new.jpg',
      ]);
    });
  });

  describe('autoMergeMasksIntoCurrentScene', () => {
    it('returns 0 when no mediaLayer is active', async () => {
      const count = await autoMergeMasksIntoCurrentScene(new Map([
        ['masks/a.png', makeFile('a.png')],
      ]));
      expect(count).toBe(0);
    });

    it('updates only mask bindings while preserving existing entry metadata', async () => {
      const photoPath = 'images/a.jpg' as VfsPath;
      const vfs = await makeVfsFromFiles(new Map([
        [photoPath, makeFile('a.jpg')],
      ]));
      const layer = await openUnposedMediaFromVfs(vfs, { sourceType: 'local' });
      const existingEntry = layer.entries.get(photoPath)!;
      const enrichedLayer: MediaLayer = {
        ...layer,
        entries: new Map([[photoPath, {
          ...existingEntry,
          effectivePath: 'baked/a.jpg' as VfsPath,
          effectiveName: 'baked_a.jpg',
          registrationStatus: 'registered',
          sourceKind: 'video-frame',
          videoProvenance: { videoName: 'clip.mp4', timestampSec: 1.5, sharpness: 12 },
          deleted: true,
          width: 1280,
          height: 720,
          rawExifMetadata: { FocalLength: 35, Make: 'TestCam' },
        }]]),
      };
      useReconstructionStore.getState().setMediaLayer(enrichedLayer);

      const merged = await autoMergeMasksIntoCurrentScene(new Map([
        ['masks/a.jpg.png', makeFile('a.jpg.png')],
      ]));

      expect(merged).toBe(1);
      const updatedLayer = useReconstructionStore.getState().mediaLayer!;
      expect(updatedLayer.hasMasks).toBe(true);
      const updatedEntry = updatedLayer.entries.get(photoPath)!;
      expect(updatedEntry.mask).toEqual({
        path: 'masks/a.jpg.png',
        kind: 'file',
        role: 'validity',
        invert: false,
      });
      expect(updatedEntry.effectivePath).toBe('baked/a.jpg');
      expect(updatedEntry.effectiveName).toBe('baked_a.jpg');
      expect(updatedEntry.registrationStatus).toBe('registered');
      expect(updatedEntry.sourceKind).toBe('video-frame');
      expect(updatedEntry.videoProvenance).toEqual({ videoName: 'clip.mp4', timestampSec: 1.5, sharpness: 12 });
      expect(updatedEntry.deleted).toBe(true);
      expect(updatedEntry.width).toBe(1280);
      expect(updatedEntry.height).toBe(720);
      expect(updatedEntry.rawExifMetadata).toEqual({ FocalLength: 35, Make: 'TestCam' });
      expect(useNotificationStore.getState().notifications.at(-1)?.message)
        .toBe('Merged 1 mask into current scene');
    });

    it('evicts stale cached masks while keeping cached display images when merging masks', async () => {
      clearVfsMediaCaches();
      const photoPath = 'images/a.jpg' as VfsPath;
      const oldMaskPath = 'masks/old.png' as VfsPath;
      const vfs = await makeVfsFromFiles(new Map([
        [photoPath, makeFile('a.jpg', 'photo')],
        [oldMaskPath, makeFile('old.png', 'old-mask')],
      ]));
      const baseLayer = await openUnposedMediaFromVfs(vfs, { sourceType: 'local' });
      const existingEntry = baseLayer.entries.get(photoPath)!;
      const layer: MediaLayer = {
        ...baseLayer,
        hasMasks: true,
        entries: new Map([[photoPath, {
          ...existingEntry,
          mask: { path: oldMaskPath, kind: 'file', role: 'validity', invert: false },
        }]]),
      };
      useReconstructionStore.getState().setMediaLayer(layer);
      const state = {
        sourceType: 'local' as const,
        imageUrlBase: null,
        maskUrlBase: null,
        imageNameToUrl: null,
        loadedFiles: null,
        sceneVfs: vfs,
        mediaLayer: layer,
      };
      await vfsMediaAdapter.getImage(state, photoPath);
      await vfsMediaAdapter.getMask(state, photoPath);
      expect(getVfsMediaCacheStats().images.count).toBe(1);
      expect(getVfsMediaCacheStats().masks.count).toBe(1);

      const merged = await autoMergeMasksIntoCurrentScene(new Map([
        ['masks/a.jpg.png', makeFile('a.jpg.png', 'new-mask')],
      ]));
      expect(merged).toBe(1);
      expect(getVfsMediaCacheStats().images.count).toBe(1);
      expect(getVfsMediaCacheStats().masks.count).toBe(0);
    });
  });

  describe('addMediaFilesToCurrentScene and extractPendingVideoFromCurrentScene', () => {
    it('adds photos immediately and opens video extraction in append-to-scene mode', async () => {
      const vfs = await makeVfsFromFiles(new Map([
        ['images/001.jpg', makeFile('001.jpg')],
      ]));
      await openUnposedMediaFromVfs(vfs, { sourceType: 'local' });

      const video = makeFile('take.mov');
      await addMediaFilesToCurrentScene([makeFile('002.jpg'), video]);

      expect(useReconstructionStore.getState().mediaLayer?.order).toContain('002.jpg');
      const request = getActiveVideoExtractRequest();
      expect(request).toMatchObject({ file: video, mode: 'append-to-scene' });
    });

    it('reads a pending video from sceneVfs and requests extraction with pendingVideoPath', async () => {
      const videoPath = 'videos/walk.mp4' as VfsPath;
      const videoFile = makeFile('walk.mp4', 'video-bytes');
      const vfs = await makeVfsFromFiles(new Map([[videoPath, videoFile]]));
      useReconstructionStore.getState().setSceneVfs(vfs);

      await extractPendingVideoFromCurrentScene(videoPath);

      const request = getActiveVideoExtractRequest();
      expect(request).toMatchObject({
        mode: 'append-to-scene',
        pendingVideoPath: videoPath,
      });
      expect(request?.file.name).toBe('walk.mp4');
      expect(VFS_ROOT).toBe('');
    });
  });

  describe('createReadOnlyLocalSceneVfs', () => {
    it('returns null when neither droppedFiles nor imageFiles contains images', () => {
      expect(createReadOnlyLocalSceneVfs({
        droppedFiles: null,
        imageFiles: null,
        provenance: { kind: 'dropped', sourceName: 'empty' },
      })).toBeNull();

      expect(createReadOnlyLocalSceneVfs({
        droppedFiles: new Map([
          ['sparse/0/cameras.bin', makeFile('cameras.bin')],
          ['sparse/0/images.bin', makeFile('images.bin')],
        ]),
        imageFiles: new Map(),
        provenance: { kind: 'dropped', sourceName: 'geometry-only' },
      })).toBeNull();
    });

    it('opens synchronously with overlay === null, reads local files, and upgrades lazily on first write', async () => {
      const imgFile = makeFile('001.jpg', 'photo-bytes');
      const maskFile = makeFile('001.jpg.png', 'mask-bytes');
      const droppedFiles = new Map([
        ['scene/images/001.jpg', imgFile],
        ['scene/masks/001.jpg.png', maskFile],
        ['scene/sparse/0/cameras.bin', makeFile('cameras.bin', 'cam')],
      ]);
      const camera = buildCamera({ cameraId: 1, width: 1200, height: 800 });
      const image = buildImage({ imageId: 1, cameraId: 1, name: '001.jpg' });
      const reconstruction = buildReconstruction({
        cameras: [camera],
        images: [image],
      });

      const created = createReadOnlyLocalSceneVfs({
        droppedFiles,
        provenance: { kind: 'dropped', sourceName: 'local-scene' },
        reconstruction,
      });
      expect(created).not.toBeNull();
      const { vfs, mediaLayer } = created!;

      try {
        expect(vfs.overlay).toBeNull();
        expect(mediaLayer.hasMasks).toBe(true);
        expect(mediaLayer.order).toEqual(['scene/images/001.jpg']);
        const entry = mediaLayer.entries.get('scene/images/001.jpg' as VfsPath);
        expect(entry).toMatchObject({
          path: 'scene/images/001.jpg',
          registeredName: '001.jpg',
          width: 1200,
          height: 800,
          registrationStatus: 'registered',
          mask: {
            path: 'scene/masks/001.jpg.png',
            kind: 'file',
            role: 'validity',
            invert: false,
          },
        });

        const state = {
          sourceType: 'local' as const,
          imageUrlBase: null,
          maskUrlBase: null,
          imageNameToUrl: null,
          loadedFiles: null,
          sceneVfs: vfs,
          mediaLayer,
        };
        expect(vfsMediaAdapter.getImageSync(state, '001.jpg')).toBe(imgFile);
        expect(vfsMediaAdapter.getMaskSync(state, '001.jpg')).toBe(maskFile);
        expect(await vfsMediaAdapter.getImage(state, '001.jpg')).toBe(imgFile);
        expect(await vfsMediaAdapter.getMask(state, '001.jpg')).toBe(maskFile);
        expect(vfs.overlay).toBeNull();

        // First write lazily creates the writable overlay (falls back to memory overlay in jsdom).
        const writtenPath = 'media/oriented/001.jpg' as VfsPath;
        await vfs.writeOverlay(writtenPath, new Uint8Array([1, 2, 3]));
        expect(vfs.overlay).not.toBeNull();
        expect((await vfs.stat(writtenPath))?.size).toBe(3);
      } finally {
        await vfs.dispose();
      }
    });
  });
});
