import { parseSafeIntegerString } from '../../utils/numberParsing';
import type {
  CameraFilter,
  GalleryThumbnailDisplayMode,
  SortField,
} from './imageGalleryDataViewModel';
import {
  GALLERY_BORDER_COLOR_OPTIONS,
  getGalleryBorderColorModeValue,
  getGalleryBorderColorOptions,
} from './imageGalleryBorderColorViewModel';

export {
  GALLERY_BORDER_COLOR_OPTIONS,
  getGalleryBorderColorOptions,
  getGalleryBorderColorModeValue,
};

interface GalleryCameraFilterOption {
  cameraId: number;
}

interface GallerySortFieldOption {
  value: SortField;
  label: string;
}

interface GalleryThumbnailDisplayOption {
  value: GalleryThumbnailDisplayMode;
  label: string;
}

export const GALLERY_SORT_FIELD_OPTIONS: GallerySortFieldOption[] = [
  { value: 'name', label: 'Sort: Name' },
  { value: 'imageId', label: 'Sort: Image ID' },
  { value: 'avgError', label: 'Sort: Avg Error' },
  { value: 'covisibleCount', label: 'Sort: Covisible' },
  { value: 'numPoints3D', label: 'Sort: 3D Points' },
  { value: 'numPoints2D', label: 'Sort: 2D Points' },
];

export const GALLERY_THUMBNAIL_DISPLAY_OPTIONS: GalleryThumbnailDisplayOption[] = [
  { value: 'image', label: 'Show: Image' },
  { value: 'maskedImage', label: 'Show: Masked Image' },
  { value: 'inverseMaskedImage', label: 'Show: Inverse Masked' },
  { value: 'mask', label: 'Show: Mask' },
  { value: 'hoverMask', label: 'Show: Hover Mask' },
];

const SPLAT_PSNR_SORT_FIELD_OPTION: GallerySortFieldOption = {
  value: 'splatPsnr',
  label: 'Sort: PSNR',
};

const SPLAT_SSIM_SORT_FIELD_OPTION: GallerySortFieldOption = {
  value: 'splatSsim',
  label: 'Sort: SSIM',
};

export function getGallerySortFieldOptions(
  hasSplatMetrics: boolean,
  hasPoseData = true
): GallerySortFieldOption[] {
  if (!hasPoseData) {
    return GALLERY_SORT_FIELD_OPTIONS.filter(option => option.value === 'name');
  }
  return [
    ...GALLERY_SORT_FIELD_OPTIONS,
    ...(hasSplatMetrics ? [SPLAT_PSNR_SORT_FIELD_OPTION, SPLAT_SSIM_SORT_FIELD_OPTION] : []),
  ];
}

export function getGallerySortFieldValue(
  value: string,
  hasSplatMetrics = false,
  hasPoseData = true
): SortField | null {
  return getGallerySortFieldOptions(hasSplatMetrics, hasPoseData).find(option => option.value === value)?.value ?? null;
}

export function getGalleryThumbnailDisplayModeValue(value: string): GalleryThumbnailDisplayMode | null {
  return GALLERY_THUMBNAIL_DISPLAY_OPTIONS.find(option => option.value === value)?.value ?? null;
}

export function getGalleryCameraFilterValue(
  value: string,
  cameras: readonly GalleryCameraFilterOption[],
  allowUnregistered = false
): CameraFilter | null {
  if (value === 'all') return 'all';
  if (value === 'unregistered') return allowUnregistered ? 'unregistered' : null;

  const cameraId = parseSafeIntegerString(value);
  if (cameraId === null) return null;

  return cameras.some(camera => camera.cameraId === cameraId) ? cameraId : null;
}
