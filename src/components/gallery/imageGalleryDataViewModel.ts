import {
  getActiveMediaEntries,
  getUnmatchedActiveMediaEntries,
  resolveMediaEntryForGalleryId,
  type MediaEntry,
  type MediaLayer,
} from '../../store/core/sceneLayers';

export { resolveMediaEntryForGalleryId };
import type { Camera, Reconstruction } from '../../types/colmap';
import type {
  GalleryBorderColorMode,
  GalleryCameraFilter as CameraFilter,
  GallerySortDirection as SortDirection,
  GallerySortField as SortField,
  GalleryThumbnailDisplayMode,
  GalleryViewMode as ViewMode,
} from '../../types/gallery';
import type { VfsPath } from '../../vfs/types';

export {
  buildMatchedImageIds,
  getLastNavigationToImageId,
} from '../../utils/imageNavigationPolicy';

export type {
  CameraFilter,
  GalleryBorderColorMode,
  GalleryThumbnailDisplayMode,
  SortDirection,
  SortField,
  ViewMode,
};

export interface ImageData {
  imageId: number;
  name: string;
  file?: File;
  maskFile?: File;
  /** No photo binding exists, rather than a photo waiting for lazy loading. */
  photoMissing?: boolean;
  numPoints2D: number;
  numPoints3D: number;
  cameraId: number;
  cameraColorIndex: number;
  cameraWidth: number;
  cameraHeight: number;
  covisibleCount: number;
  avgError: number;
  splatPsnr?: number;
  splatSsim?: number;
  registrationStatus?: 'unposed' | 'registered' | 'unregistered';
  mediaPath?: VfsPath;
}

interface GalleryImageSource {
  getImageSync: (imageName: string) => File | undefined;
  getMaskSync?: (imageName: string) => File | undefined;
  isImageKnownMissing?: (imageName: string) => boolean;
}

interface BuildGalleryImagesOptions {
  reconstruction: Reconstruction | null;
  mediaLayer?: MediaLayer | null;
  imageSource: GalleryImageSource;
  splatPsnrByImage?: ReadonlyMap<number, { psnr: number; ssim?: number }>;
  cameraFilter: CameraFilter;
  sortField: SortField;
  sortDirection: SortDirection;
}

export function buildImageRows<T>(items: T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += columns) {
    rows.push(items.slice(i, i + columns));
  }
  return rows;
}

export function buildListRows<T>(items: T[]): T[][] {
  return items.map(item => [item]);
}

export function buildGalleryCameras(reconstruction: Reconstruction | null): Camera[] {
  if (!reconstruction) return [];
  return Array.from(reconstruction.cameras.values()).sort((a, b) => a.cameraId - b.cameraId);
}

function mapMediaEntryToImageData(
  entry: MediaEntry,
  imageId: number,
  cameraId: number,
  registrationStatus: 'unposed' | 'unregistered',
  imageSource: GalleryImageSource
): ImageData {
  const name = entry.effectiveName ?? entry.registeredName;
  return {
    imageId,
    name,
    file: imageSource.getImageSync(name),
    maskFile: imageSource.getMaskSync?.(name),
    photoMissing: imageSource.isImageKnownMissing?.(name) ?? false,
    numPoints2D: 0,
    numPoints3D: 0,
    cameraId,
    cameraColorIndex: 0,
    cameraWidth: entry.width ?? 0,
    cameraHeight: entry.height ?? 0,
    covisibleCount: -1,
    avgError: 0,
    registrationStatus,
    mediaPath: entry.path,
  };
}

function sortGalleryImages(
  items: ImageData[],
  sortField: SortField,
  sortDirection: SortDirection
): ImageData[] {
  const sortMultiplier = sortDirection === 'asc' ? 1 : -1;
  items.sort((a, b) => {
    if (sortField === 'name') {
      return sortMultiplier * a.name.localeCompare(b.name);
    }
    if (sortField === 'splatPsnr' || sortField === 'splatSsim') {
      const aMetric = a[sortField];
      const bMetric = b[sortField];
      if (aMetric === undefined && bMetric === undefined) return 0;
      if (aMetric === undefined) return 1;
      if (bMetric === undefined) return -1;
    }
    const aValue = a[sortField];
    const bValue = b[sortField];
    if (typeof aValue !== 'number' || typeof bValue !== 'number') return 0;
    return sortMultiplier * (aValue - bValue);
  });
  return items;
}

export function buildGalleryImages({
  reconstruction,
  mediaLayer = null,
  imageSource,
  splatPsnrByImage,
  cameraFilter,
  sortField,
  sortDirection,
}: BuildGalleryImagesOptions): ImageData[] {
  if (!reconstruction) {
    if (!mediaLayer) return [];
    const mapped = getActiveMediaEntries(mediaLayer).map((entry, index) =>
      mapMediaEntryToImageData(entry, index + 1, 0, 'unposed', imageSource)
    );
    return sortGalleryImages(mapped, sortField, sortDirection);
  }

  const cameraColorIndexById = new Map(
    Array.from(reconstruction.cameras.keys())
      .sort((a, b) => a - b)
      .map((cameraId, index) => [cameraId, index])
  );
  const mapped: ImageData[] = cameraFilter === 'unregistered'
    ? []
    : Array.from(reconstruction.images.values())
      .filter((img) => cameraFilter === 'all' || img.cameraId === cameraFilter)
      .map((img) => {
      const stats = reconstruction.imageStats.get(img.imageId);
      const camera = reconstruction.cameras.get(img.cameraId);

      return {
        imageId: img.imageId,
        name: img.name,
        file: imageSource.getImageSync(img.name),
        maskFile: imageSource.getMaskSync?.(img.name),
        photoMissing: imageSource.isImageKnownMissing?.(img.name) ?? false,
        numPoints2D: img.numPoints2D ?? img.points2D.length,
        numPoints3D: stats?.numPoints3D ?? 0,
        cameraId: img.cameraId,
        cameraColorIndex: cameraColorIndexById.get(img.cameraId) ?? 0,
        cameraWidth: camera?.width ?? 0,
        cameraHeight: camera?.height ?? 0,
        covisibleCount: stats?.covisibleCount ?? 0,
        avgError: stats?.avgError ?? 0,
        splatPsnr: splatPsnrByImage?.get(img.imageId)?.psnr,
        splatSsim: splatPsnrByImage?.get(img.imageId)?.ssim,
        registrationStatus: 'registered',
      };
    });

  if (mediaLayer && (cameraFilter === 'all' || cameraFilter === 'unregistered')) {
    const unmatched = getUnmatchedActiveMediaEntries(reconstruction, mediaLayer);
    for (let i = 0; i < unmatched.length; i += 1) {
      const entry = unmatched[i];
      const registrationStatus = entry.registrationStatus === 'unposed' ? 'unposed' : 'unregistered';
      mapped.push(
        mapMediaEntryToImageData(entry, -(i + 1), -1, registrationStatus, imageSource)
      );
    }
  }

  return sortGalleryImages(mapped, sortField, sortDirection);
}
