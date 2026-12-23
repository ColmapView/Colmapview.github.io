import { cleanup, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildFile } from '../../test/builders';
import { getCameraColor } from '../../theme';
import type { ImageData } from './useImageGalleryViewModel';

const { useThumbnailMock, useMaskedThumbnailMock } = vi.hoisted(() => ({
  useThumbnailMock: vi.fn(),
  useMaskedThumbnailMock: vi.fn(),
}));

vi.mock('../../hooks/useThumbnail', () => ({
  useThumbnail: (...args: unknown[]) => useThumbnailMock(...args),
}));

vi.mock('../../hooks/useMaskedThumbnail', () => ({
  useMaskedThumbnail: (...args: unknown[]) => useMaskedThumbnailMock(...args),
}));

vi.mock('./useImageGalleryItemStoreFacade', () => ({
  useImageGalleryItemStoreFacade: () => ({ multiCamera: true }),
}));

import { GALLERY_THUMBNAIL_PLACEHOLDER, GalleryItem, ListItem } from './ImageGalleryItems';

function createImage(overrides: Partial<ImageData> = {}): ImageData {
  return {
    imageId: 7,
    name: 'frame.jpg',
    numPoints2D: 12,
    numPoints3D: 8,
    cameraId: 2,
    cameraColorIndex: 1,
    cameraWidth: 800,
    cameraHeight: 600,
    covisibleCount: 4,
    avgError: 0.25,
    ...overrides,
  };
}

function createItemProps(
  img: ImageData,
  overrides: Partial<ComponentProps<typeof ListItem>> = {}
): ComponentProps<typeof ListItem> {
  return {
    img,
    borderColorMode: 'none',
    isSelected: false,
    isMatched: false,
    isMarkedForDeletion: false,
    matchesColor: '#ff00ff',
    matchesBlink: false,
    metricBorderColorScale: null,
    thumbnailDisplayMode: 'image',
    onClick: vi.fn(),
    onDoubleClick: vi.fn(),
    onRightClick: vi.fn(),
    isScrolling: false,
    skipImages: false,
    isSettling: false,
    isResizing: false,
    wouldGoBack: false,
    touchMode: true,
    ...overrides,
  };
}

// GalleryItem and ListItem take the same props, so one renderer serves both.
function renderItem(
  Component: typeof GalleryItem | typeof ListItem,
  img: ImageData,
  overrides: Partial<ComponentProps<typeof ListItem>> = {}
) {
  return render(<Component {...createItemProps(img, overrides)} />);
}

function renderListItem(
  img: ImageData,
  overrides: Partial<ComponentProps<typeof ListItem>> = {}
) {
  return renderItem(ListItem, img, overrides);
}

afterEach(() => {
  cleanup();
  useThumbnailMock.mockReset();
  useMaskedThumbnailMock.mockReset();
});

describe('ImageGallery grid item', () => {
  it('distinguishes a missing source photo from a thumbnail waiting to load', () => {
    renderItem(GalleryItem, createImage({ photoMissing: true }));

    expect(screen.getByText('Photo unavailable')).toBeInTheDocument();
    expect(screen.queryByText(GALLERY_THUMBNAIL_PLACEHOLDER)).toBeNull();
  });

  it('can display a mask even when its original photo is absent', () => {
    useThumbnailMock.mockImplementation((_file: File | undefined, key: string) =>
      key === 'mask:frame.jpg' ? 'mask-url' : undefined
    );
    renderItem(GalleryItem, createImage({ photoMissing: true, maskFile: buildFile('frame.jpg.png') }), {
      thumbnailDisplayMode: 'mask',
    });

    expect(screen.getByAltText('frame.jpg mask')).toHaveAttribute('src', 'mask-url');
    expect(screen.queryByText('Photo unavailable')).toBeNull();
  });

  it('shows the filename only once while the thumbnail is loading', () => {
    renderItem(GalleryItem, createImage());

    expect(screen.getAllByText('frame.jpg')).toHaveLength(1);
    expect(screen.getByText(GALLERY_THUMBNAIL_PLACEHOLDER)).toBeInTheDocument();
  });

  it('keeps a single caption filename once the thumbnail is loaded', () => {
    const imageFile = buildFile('frame.jpg');
    useThumbnailMock.mockImplementation((_file: File | undefined, key: string) =>
      key === 'frame.jpg' ? 'image-url' : undefined
    );

    renderItem(GalleryItem, createImage({ file: imageFile }));

    expect(screen.getByAltText('frame.jpg')).toHaveAttribute('src', 'image-url');
    expect(screen.getAllByText('frame.jpg')).toHaveLength(1);
    expect(screen.queryByText(GALLERY_THUMBNAIL_PLACEHOLDER)).toBeNull();
  });

  it('keeps uniform square aspect ratio and bordered registration badge on unposed cards', () => {
    const imageFile = buildFile('photo.jpg');
    useThumbnailMock.mockImplementation((_file: File | undefined, key: string) =>
      key === 'photo.jpg' ? 'photo-url' : undefined
    );

    const { container } = renderItem(GalleryItem, createImage({
      imageId: -1,
      cameraId: -1,
      name: 'photo.jpg',
      file: imageFile,
      cameraWidth: 0,
      cameraHeight: 0,
      registrationStatus: 'unposed',
    }));

    expect(container.firstElementChild).toHaveClass('aspect-square');
    expect(screen.getByTestId('registration-badge')).toHaveClass('border', 'border-ds');
  });
});

describe('ImageGallery list item', () => {
  it('keeps point and error columns aligned while covisibility is only available on demand', () => {
    renderListItem(createImage({ covisibleCount: -1 }));
    expect(screen.getByText('8/12 · 0.25')).toBeInTheDocument();
    expect(screen.getByText('pts · err')).toBeInTheDocument();
    expect(screen.queryByText('covisible')).toBeNull();
    expect(screen.queryByText('-1')).toBeNull();
  });

  it('identifies missing photos while keeping their camera statistics', () => {
    renderListItem(createImage({ photoMissing: true }));

    expect(screen.getByText(/Photo unavailable/)).toHaveTextContent('#2:7 · 800×600 · Photo unavailable');
    expect(screen.getByText('frame.jpg')).toBeInTheDocument();
    expect(screen.getByText('3D/2D pts')).toBeInTheDocument();
  });

  it('renders PSNR and SSIM as one list metric column', () => {
    renderListItem(createImage({ splatPsnr: 31.24, splatSsim: 0.9428 }));

    expect(screen.getByText('31.2/0.943')).toBeInTheDocument();
    expect(screen.getByText('PSNR/SSIM')).toBeInTheDocument();
    expect(screen.getByText('pts · covis · err · psnr/ssim')).toBeInTheDocument();
    expect(screen.queryByText('PSNR')).toBeNull();
    expect(screen.queryByText('SSIM')).toBeNull();
  });

  it('keeps one PSNR/SSIM column when one side of the metric is missing', () => {
    renderListItem(createImage({ splatSsim: 0.9123 }));

    expect(screen.getByText('--/0.912')).toBeInTheDocument();
    expect(screen.getByText('PSNR/SSIM')).toBeInTheDocument();
    expect(screen.getByText('pts · covis · err · psnr/ssim')).toBeInTheDocument();
  });

  it('colors the normal list item border by camera', () => {
    const { container } = renderListItem(createImage(), {
      borderColorMode: 'camera',
    });

    expect(container.firstElementChild).toHaveStyle({
      borderColor: getCameraColor(1),
    });
  });

  it('keeps match and selection borders above base border coloring', () => {
    const matched = renderListItem(createImage(), {
      borderColorMode: 'camera',
      isMatched: true,
      matchesColor: '#ff00ff',
    });

    expect(matched.container.firstElementChild).toHaveStyle({
      borderColor: '#ff00ff',
    });

    cleanup();
    const selected = renderListItem(createImage(), {
      borderColorMode: 'camera',
      isSelected: true,
    });

    expect(selected.container.firstElementChild).toHaveClass('border-ds-accent');
    expect(selected.container.firstElementChild).not.toHaveStyle({
      borderColor: getCameraColor(1),
    });
  });

  it('renders the cached mask thumbnail in mask display mode', () => {
    const imageFile = buildFile('frame.jpg');
    const maskFile = buildFile('frame.jpg.png');
    const image = createImage({ file: imageFile, maskFile });
    useThumbnailMock.mockImplementation((_file: File | undefined, key: string) => {
      if (key === 'frame.jpg') return 'image-url';
      if (key === 'mask:frame.jpg') return 'mask-url';
      return undefined;
    });

    renderListItem(image, { thumbnailDisplayMode: 'mask' });

    expect(screen.getByAltText('frame.jpg mask')).toHaveAttribute('src', 'mask-url');
    expect(screen.queryByAltText('frame.jpg')).toBeNull();
    expect(useThumbnailMock).toHaveBeenCalledWith(imageFile, 'frame.jpg', false, { retainCached: false });
    expect(useThumbnailMock).toHaveBeenCalledWith(maskFile, 'mask:frame.jpg', true, { retainCached: true });
  });

  it('renders the generated masked thumbnail in masked image display mode', () => {
    const imageFile = buildFile('frame.jpg');
    const maskFile = buildFile('frame.jpg.png');
    const image = createImage({ file: imageFile, maskFile });
    useThumbnailMock.mockImplementation((_file: File | undefined, key: string) => {
      if (key === 'frame.jpg') return 'image-url';
      if (key === 'mask:frame.jpg') return 'mask-url';
      return undefined;
    });
    useMaskedThumbnailMock.mockReturnValue('masked-url');

    renderListItem(image, { thumbnailDisplayMode: 'maskedImage' });

    const thumbnail = screen.getByAltText('frame.jpg');
    expect(thumbnail).toHaveAttribute('src', 'masked-url');
    expect(screen.queryByAltText('frame.jpg mask')).toBeNull();
    expect(useThumbnailMock).toHaveBeenCalledWith(imageFile, 'frame.jpg', false, { retainCached: false });
    expect(useThumbnailMock).toHaveBeenCalledWith(maskFile, 'mask:frame.jpg', false, { retainCached: false });
    expect(useMaskedThumbnailMock).toHaveBeenCalledWith(imageFile, maskFile, 'frame.jpg', true, false);
  });

  it('renders the generated inverse masked thumbnail in inverse masked display mode', () => {
    const imageFile = buildFile('frame.jpg');
    const maskFile = buildFile('frame.jpg.png');
    const image = createImage({ file: imageFile, maskFile });
    useThumbnailMock.mockImplementation((_file: File | undefined, key: string) => {
      if (key === 'frame.jpg') return 'image-url';
      if (key === 'mask:frame.jpg') return 'mask-url';
      return undefined;
    });
    useMaskedThumbnailMock.mockReturnValue('inverse-masked-url');

    renderListItem(image, { thumbnailDisplayMode: 'inverseMaskedImage' });

    const thumbnail = screen.getByAltText('frame.jpg');
    expect(thumbnail).toHaveAttribute('src', 'inverse-masked-url');
    expect(screen.queryByAltText('frame.jpg mask')).toBeNull();
    expect(useThumbnailMock).toHaveBeenCalledWith(imageFile, 'frame.jpg', false, { retainCached: false });
    expect(useThumbnailMock).toHaveBeenCalledWith(maskFile, 'mask:frame.jpg', false, { retainCached: false });
    expect(useMaskedThumbnailMock).toHaveBeenCalledWith(imageFile, maskFile, 'frame.jpg', true, true);
  });

  it('overlays the cached mask thumbnail in hover mask display mode', () => {
    const image = createImage({
      file: buildFile('frame.jpg'),
      maskFile: buildFile('frame.jpg.png'),
    });
    useThumbnailMock.mockImplementation((_file: File | undefined, key: string) => {
      if (key === 'frame.jpg') return 'image-url';
      if (key === 'mask:frame.jpg') return 'mask-url';
      return undefined;
    });

    renderListItem(image, { thumbnailDisplayMode: 'hoverMask' });

    expect(screen.getByAltText('frame.jpg')).toHaveAttribute('src', 'image-url');
    expect(screen.getByAltText('frame.jpg mask')).toHaveAttribute('src', 'mask-url');
    expect(screen.getByAltText('frame.jpg mask')).toHaveClass('group-hover:opacity-50');
  });

  it('omits 0×0, #-1, and posed stats for unposed list items without dimensions', () => {
    renderListItem(createImage({
      imageId: -1,
      cameraId: -1,
      cameraWidth: 0,
      cameraHeight: 0,
      covisibleCount: -1,
      registrationStatus: 'unregistered',
    }));

    expect(screen.queryByText(/0×0/)).toBeNull();
    expect(screen.queryByText(/#-1/)).toBeNull();
    expect(screen.queryByText('3D/2D pts')).toBeNull();
    expect(screen.queryByText('avg err')).toBeNull();
    expect(screen.getByTestId('registration-badge')).toHaveTextContent('Unregistered');
  });
});
