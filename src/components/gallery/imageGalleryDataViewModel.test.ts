import { describe, expect, it } from 'vitest';
import {
  buildCamera,
  buildFile,
  buildImage,
  buildImageStats,
  buildReconstruction,
} from '../../test/builders';
import type { MediaEntry, MediaLayer } from '../../store/core/sceneLayers';
import type { VfsPath } from '../../vfs/types';
import {
  buildGalleryCameras,
  buildGalleryImages,
  buildImageRows,
  buildListRows,
  resolveMediaEntryForGalleryId,
} from './imageGalleryDataViewModel';

function asVfsPath(value: string): VfsPath {
  return value as VfsPath;
}

function buildMediaEntry(overrides: Partial<MediaEntry> & { path: VfsPath; registeredName: string }): MediaEntry {
  return {
    orientation: 1,
    sourceKind: 'photo',
    registrationStatus: 'unposed',
    ...overrides,
  };
}

function buildMediaLayer(entries: MediaEntry[]): MediaLayer {
  return {
    entries: new Map(entries.map((entry) => [entry.path, entry])),
    order: entries.map((entry) => entry.path),
    hasMasks: entries.some((entry) => Boolean(entry.mask)),
    pendingVideos: [],
  };
}

describe('image gallery data view-model', () => {
  it('keeps every camera pose and distinguishes unbound photos from uncached photos', () => {
    const camera = buildCamera();
    const images = buildGalleryImages({
      reconstruction: buildReconstruction({ cameras: [camera], images: [
        buildImage({ imageId: 1, name: 'missing.jpg', cameraId: camera.cameraId }),
        buildImage({ imageId: 2, name: 'available.jpg', cameraId: camera.cameraId }),
      ] }),
      imageSource: { getImageSync: () => undefined, isImageKnownMissing: name => name === 'missing.jpg' },
      cameraFilter: 'all', sortField: 'name', sortDirection: 'asc',
    });

    expect(images.map(({ name, photoMissing, file }) => ({ name, photoMissing, file }))).toEqual([
      { name: 'available.jpg', photoMissing: false, file: undefined },
      { name: 'missing.jpg', photoMissing: true, file: undefined },
    ]);
  });

  it('builds grid and list rows for virtualized rendering', () => {
    expect(buildImageRows([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(buildImageRows([1, 2, 3], 4)).toEqual([[1, 2, 3]]);
    expect(buildListRows(['a', 'b'])).toEqual([['a'], ['b']]);
  });

  it('builds filtered and sorted image rows with cached files and stats', () => {
    const camera2 = buildCamera({ cameraId: 2, width: 800, height: 600 });
    const camera1 = buildCamera({ cameraId: 1, width: 640, height: 480 });
    const frameB = buildImage({
      imageId: 20,
      cameraId: camera2.cameraId,
      name: 'b.jpg',
      numPoints2D: 8,
    });
    const frameA = buildImage({
      imageId: 10,
      cameraId: camera1.cameraId,
      name: 'a.jpg',
      numPoints2D: 12,
    });
    const cachedFile = buildFile('a.jpg');
    const reconstruction = buildReconstruction({
      cameras: [camera2, camera1],
      images: [frameB, frameA],
      imageStats: new Map([
        [frameA.imageId, buildImageStats({ numPoints3D: 4, covisibleCount: 9, avgError: 0.5 })],
        [frameB.imageId, buildImageStats({ numPoints3D: 2, covisibleCount: 3, avgError: 1.5 })],
      ]),
    });

    const images = buildGalleryImages({
      reconstruction,
      imageSource: {
        getImageSync: (name) => name === cachedFile.name ? cachedFile : undefined,
        getMaskSync: (name) => name === 'a.jpg' ? buildFile('a.jpg.png') : undefined,
      },
      splatPsnrByImage: new Map([[frameA.imageId, { psnr: 31.2, ssim: 0.943 }]]),
      cameraFilter: 'all',
      sortField: 'numPoints3D',
      sortDirection: 'desc',
    });

    expect(images.map(image => image.name)).toEqual(['a.jpg', 'b.jpg']);
    expect(images[0]).toMatchObject({
      file: cachedFile,
      numPoints2D: 12,
      numPoints3D: 4,
      cameraColorIndex: 0,
      cameraWidth: 640,
      cameraHeight: 480,
      covisibleCount: 9,
      avgError: 0.5,
      splatPsnr: 31.2,
      splatSsim: 0.943,
    });
    expect(images[0].maskFile?.name).toBe('a.jpg.png');

    const camera2Only = buildGalleryImages({
      reconstruction,
      imageSource: { getImageSync: () => undefined },
      cameraFilter: camera2.cameraId,
      sortField: 'name',
      sortDirection: 'asc',
    });
    expect(camera2Only.map(image => image.imageId)).toEqual([frameB.imageId]);
  });

  it('sorts PSNR values with missing metrics last', () => {
    const camera = buildCamera();
    const sharp = buildImage({ imageId: 1, cameraId: camera.cameraId, name: 'sharp.jpg' });
    const soft = buildImage({ imageId: 2, cameraId: camera.cameraId, name: 'soft.jpg' });
    const missing = buildImage({ imageId: 3, cameraId: camera.cameraId, name: 'missing.jpg' });
    const reconstruction = buildReconstruction({
      cameras: [camera],
      images: [missing, soft, sharp],
    });

    const images = buildGalleryImages({
      reconstruction,
      imageSource: { getImageSync: () => undefined },
      splatPsnrByImage: new Map([
        [sharp.imageId, { psnr: 32 }],
        [soft.imageId, { psnr: 18 }],
      ]),
      cameraFilter: 'all',
      sortField: 'splatPsnr',
      sortDirection: 'desc',
    });

    expect(images.map(image => image.name)).toEqual(['sharp.jpg', 'soft.jpg', 'missing.jpg']);
  });

  it('sorts SSIM values with missing metrics last', () => {
    const camera = buildCamera();
    const best = buildImage({ imageId: 1, cameraId: camera.cameraId, name: 'best.jpg' });
    const ok = buildImage({ imageId: 2, cameraId: camera.cameraId, name: 'ok.jpg' });
    const missing = buildImage({ imageId: 3, cameraId: camera.cameraId, name: 'missing.jpg' });
    const reconstruction = buildReconstruction({
      cameras: [camera],
      images: [missing, ok, best],
    });

    const images = buildGalleryImages({
      reconstruction,
      imageSource: { getImageSync: () => undefined },
      splatPsnrByImage: new Map([
        [best.imageId, { psnr: 30, ssim: 0.96 }],
        [ok.imageId, { psnr: 31, ssim: 0.84 }],
      ]),
      cameraFilter: 'all',
      sortField: 'splatSsim',
      sortDirection: 'desc',
    });

    expect(images.map(image => image.name)).toEqual(['best.jpg', 'ok.jpg', 'missing.jpg']);
  });

  it('derives camera options sorted by camera ID', () => {
    const camera2 = buildCamera({ cameraId: 2 });
    const camera1 = buildCamera({ cameraId: 1 });
    const reconstruction = buildReconstruction({
      cameras: [camera2, camera1],
    });

    expect(buildGalleryCameras(reconstruction).map(camera => camera.cameraId)).toEqual([1, 2]);
  });

  it('returns empty list when both reconstruction and mediaLayer are null', () => {
    expect(buildGalleryImages({
      reconstruction: null,
      mediaLayer: null,
      imageSource: { getImageSync: () => undefined },
      cameraFilter: 'all',
      sortField: 'name',
      sortDirection: 'asc',
    })).toEqual([]);
  });

  it('maps active unposed media entries with 1-based IDs when reconstruction is null', () => {
    const entryB = buildMediaEntry({
      path: asVfsPath('images/b.jpg'),
      registeredName: 'b.jpg',
      width: 1200,
      height: 800,
    });
    const entryDeleted = buildMediaEntry({
      path: asVfsPath('images/deleted.jpg'),
      registeredName: 'deleted.jpg',
      deleted: true,
    });
    const entryA = buildMediaEntry({
      path: asVfsPath('images/a.jpg'),
      registeredName: 'a.jpg',
      effectiveName: 'a_baked.jpg',
      width: 1600,
      height: 900,
    });
    const mediaLayer = buildMediaLayer([entryB, entryDeleted, entryA]);
    const fileA = buildFile('a_baked.jpg');
    const maskA = buildFile('a_baked.jpg.png');

    const images = buildGalleryImages({
      reconstruction: null,
      mediaLayer,
      imageSource: {
        getImageSync: (name) => name === 'a_baked.jpg' ? fileA : undefined,
        getMaskSync: (name) => name === 'a_baked.jpg' ? maskA : undefined,
        isImageKnownMissing: (name) => name === 'b.jpg',
      },
      cameraFilter: 'all',
      sortField: 'name',
      sortDirection: 'asc',
    });

    expect(images).toHaveLength(2);
    expect(images[0]).toMatchObject({
      imageId: 2,
      name: 'a_baked.jpg',
      file: fileA,
      maskFile: maskA,
      photoMissing: false,
      cameraId: 0,
      cameraColorIndex: 0,
      cameraWidth: 1600,
      cameraHeight: 900,
      numPoints2D: 0,
      numPoints3D: 0,
      covisibleCount: -1,
      avgError: 0,
      registrationStatus: 'unposed',
      mediaPath: entryA.path,
    });
    expect(images[1]).toMatchObject({
      imageId: 1,
      name: 'b.jpg',
      photoMissing: true,
      cameraId: 0,
      registrationStatus: 'unposed',
      mediaPath: entryB.path,
    });

    expect(resolveMediaEntryForGalleryId(null, mediaLayer, 1)).toBe(entryB);
    expect(resolveMediaEntryForGalleryId(null, mediaLayer, 2)).toBe(entryA);
    expect(resolveMediaEntryForGalleryId(null, mediaLayer, 0)).toBeNull();
    expect(resolveMediaEntryForGalleryId(null, mediaLayer, 3)).toBeNull();
    expect(resolveMediaEntryForGalleryId(null, mediaLayer, -1)).toBeNull();
    expect(resolveMediaEntryForGalleryId(null, null, 1)).toBeNull();
  });

  it('appends unmatched media entries with stable negative IDs when cameraFilter is all', () => {
    const camera1 = buildCamera({ cameraId: 1, width: 640, height: 480 });
    const camera2 = buildCamera({ cameraId: 2, width: 800, height: 600 });
    const posed1 = buildImage({ imageId: 1, cameraId: 1, name: 'posed.jpg' });
    const posed2 = buildImage({ imageId: 2, cameraId: 2, name: 'posed_baked.jpg' });
    const reconstruction = buildReconstruction({
      cameras: [camera1, camera2],
      images: [posed1, posed2],
    });

    const matchedByName = buildMediaEntry({
      path: asVfsPath('images/posed.jpg'),
      registeredName: 'posed.jpg',
      registrationStatus: 'registered',
    });
    const matchedByEffectiveName = buildMediaEntry({
      path: asVfsPath('images/raw.jpg'),
      registeredName: 'raw.jpg',
      effectiveName: 'posed_baked.jpg',
      registrationStatus: 'registered',
    });
    const deletedUnmatched = buildMediaEntry({
      path: asVfsPath('images/deleted.jpg'),
      registeredName: 'deleted.jpg',
      registrationStatus: 'unregistered',
      deleted: true,
    });
    const unmatchedFailed = buildMediaEntry({
      path: asVfsPath('images/z_failed.jpg'),
      registeredName: 'z_failed.jpg',
      registrationStatus: 'unregistered',
      width: 1000,
      height: 500,
    });
    const unmatchedUnposed = buildMediaEntry({
      path: asVfsPath('images/new_photo.jpg'),
      registeredName: 'new_photo.jpg',
      effectiveName: 'a_new_photo.jpg',
      registrationStatus: 'unposed',
    });
    const mediaLayer = buildMediaLayer([
      matchedByName,
      matchedByEffectiveName,
      deletedUnmatched,
      unmatchedFailed,
      unmatchedUnposed,
    ]);

    const allImages = buildGalleryImages({
      reconstruction,
      mediaLayer,
      imageSource: { getImageSync: () => undefined },
      cameraFilter: 'all',
      sortField: 'name',
      sortDirection: 'asc',
    });

    expect(allImages.map((img) => ({
      imageId: img.imageId,
      name: img.name,
      cameraId: img.cameraId,
      registrationStatus: img.registrationStatus,
      mediaPath: img.mediaPath,
    }))).toEqual([
      { imageId: -2, name: 'a_new_photo.jpg', cameraId: -1, registrationStatus: 'unposed', mediaPath: unmatchedUnposed.path },
      { imageId: 2, name: 'posed_baked.jpg', cameraId: 2, registrationStatus: 'registered', mediaPath: undefined },
      { imageId: 1, name: 'posed.jpg', cameraId: 1, registrationStatus: 'registered', mediaPath: undefined },
      { imageId: -1, name: 'z_failed.jpg', cameraId: -1, registrationStatus: 'unregistered', mediaPath: unmatchedFailed.path },
    ]);

    expect(resolveMediaEntryForGalleryId(reconstruction, mediaLayer, -1)).toBe(unmatchedFailed);
    expect(resolveMediaEntryForGalleryId(reconstruction, mediaLayer, -2)).toBe(unmatchedUnposed);
    expect(resolveMediaEntryForGalleryId(reconstruction, mediaLayer, -3)).toBeNull();
    expect(resolveMediaEntryForGalleryId(reconstruction, mediaLayer, 0)).toBeNull();
    expect(resolveMediaEntryForGalleryId(reconstruction, mediaLayer, 1)).toBeNull();

    const filteredImages = buildGalleryImages({
      reconstruction,
      mediaLayer,
      imageSource: { getImageSync: () => undefined },
      cameraFilter: 1,
      sortField: 'name',
      sortDirection: 'asc',
    });
    expect(filteredImages.map((img) => img.imageId)).toEqual([1]);

    const unregisteredOnly = buildGalleryImages({
      reconstruction,
      mediaLayer,
      imageSource: { getImageSync: () => undefined },
      cameraFilter: 'unregistered',
      sortField: 'name',
      sortDirection: 'asc',
    });
    expect(unregisteredOnly.map((img) => img.imageId)).toEqual([-2, -1]);
  });
});
