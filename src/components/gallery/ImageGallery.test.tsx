import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  useImageGalleryViewModelMock,
  useImageGalleryColumnResizeMock,
  useImageGalleryKeyboardNavigationMock,
  useImageGalleryScrollSettleMock,
  useImageGallerySelectedImageScrollMock,
  useImageGalleryVisibleImageFetchMock,
  useImageGalleryVirtualizersMock,
  imageGalleryVirtualizedContentMock,
} = vi.hoisted(() => ({
  useImageGalleryViewModelMock: vi.fn(),
  useImageGalleryColumnResizeMock: vi.fn(),
  useImageGalleryKeyboardNavigationMock: vi.fn(),
  useImageGalleryScrollSettleMock: vi.fn(),
  useImageGallerySelectedImageScrollMock: vi.fn(),
  useImageGalleryVisibleImageFetchMock: vi.fn(),
  useImageGalleryVirtualizersMock: vi.fn(),
  imageGalleryVirtualizedContentMock: vi.fn(),
}));

vi.mock('./useImageGalleryViewModel', () => ({
  useImageGalleryViewModel: () => useImageGalleryViewModelMock(),
  buildImageRows: (images: unknown[]) => [images],
  buildListRows: (images: unknown[]) => images.map((image) => [image]),
}));

vi.mock('./useImageGalleryColumnResize', () => ({
  useImageGalleryColumnResize: (...args: unknown[]) => useImageGalleryColumnResizeMock(...args),
}));

vi.mock('./useImageGalleryKeyboardNavigation', () => ({
  useImageGalleryKeyboardNavigation: (...args: unknown[]) => useImageGalleryKeyboardNavigationMock(...args),
}));

vi.mock('./useImageGalleryScrollSettle', () => ({
  useImageGalleryScrollSettle: (...args: unknown[]) => useImageGalleryScrollSettleMock(...args),
}));

vi.mock('./useImageGallerySelectedImageScroll', () => ({
  useImageGallerySelectedImageScroll: (...args: unknown[]) => useImageGallerySelectedImageScrollMock(...args),
}));

vi.mock('./useImageGalleryVisibleImageFetch', () => ({
  useImageGalleryVisibleImageFetch: (...args: unknown[]) => useImageGalleryVisibleImageFetchMock(...args),
}));

vi.mock('./useImageGalleryVirtualizers', () => ({
  useImageGalleryVirtualizers: (...args: unknown[]) => useImageGalleryVirtualizersMock(...args),
}));

vi.mock('./ImageGalleryVirtualizedContent', () => ({
  ImageGalleryVirtualizedContent: (props: { hideImageOverlay: boolean }) => {
    imageGalleryVirtualizedContentMock(props);
    return (
      <div
        data-testid="image-gallery-content"
        data-hide-image-overlay={String(props.hideImageOverlay)}
      />
    );
  },
}));

import { ImageGallery } from './ImageGallery';

function createImageGalleryViewModel(overrides: Record<string, unknown> = {}) {
  return {
    borderColorMode: 'none',
    cameraFilter: 'all',
    cameras: [{ cameraId: 1, width: 800, height: 600 }],
    dataset: {},
    galleryColumns: 3,
    handleClick: vi.fn(),
    handleDoubleClick: vi.fn(),
    handleRightClick: vi.fn(),
    hasMasks: false,
    hasPoseData: true,
    hideImageOverlay: false,
    hideToolbar: false,
    images: [{
      imageId: 1,
      name: 'image.jpg',
      cameraId: 1,
      cameraColorIndex: 0,
      cameraWidth: 800,
      cameraHeight: 600,
      numPoints2D: 0,
      numPoints3D: 0,
      covisibleCount: 0,
      avgError: 0,
    }],
    isSettling: false,
    lastNavigationToImageId: null,
    matchedImageIds: new Set<number>(),
    matchesColor: '#ff00ff',
    matchesDisplayMode: 'static',
    metricBorderColorScale: null,
    pendingDeletions: new Set<number>(),
    reconstruction: {},
    refreshImageCacheVersion: vi.fn(),
    selectedImageId: null,
    setBorderColorMode: vi.fn(),
    setCameraFilter: vi.fn(),
    setGalleryColumns: vi.fn(),
    setSortDirection: vi.fn(),
    setSortField: vi.fn(),
    setThumbnailDisplayMode: vi.fn(),
    setViewMode: vi.fn(),
    showMatches: false,
    showSplatMetricBorder: false,
    showSplatMetrics: false,
    sortDirection: 'asc',
    sortField: 'name',
    thumbnailDisplayMode: 'image',
    touchMode: false,
    viewMode: 'gallery',
    ...overrides,
  };
}

function createVirtualizer() {
  return {
    getTotalSize: vi.fn(() => 0),
    getVirtualItems: vi.fn(() => []),
    measureElement: vi.fn(),
  };
}

beforeEach(() => {
  useImageGalleryVisibleImageFetchMock.mockReturnValue({ failedCount: 0, retry: vi.fn() });
  useImageGalleryViewModelMock.mockReturnValue(createImageGalleryViewModel());
  useImageGalleryScrollSettleMock.mockReturnValue(false);
  useImageGalleryVirtualizersMock.mockReturnValue({
    rowVirtualizer: createVirtualizer(),
    listVirtualizer: createVirtualizer(),
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ImageGallery', () => {
  it('offers Retry for failed visible files', () => {
    const retry = vi.fn();
    useImageGalleryVisibleImageFetchMock.mockReturnValue({ failedCount: 2, retry });
    render(<ImageGallery />);
    expect(screen.getByRole('alert')).toHaveTextContent('2 files could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading gallery images and masks' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('shows the desktop toolbar only while the pointer is on the top gallery strip', () => {
    render(<ImageGallery />);

    expect(screen.getByTestId('image-gallery')).toHaveAttribute('data-idle-ignore', 'true');
    const toolbarSlot = screen.getByTestId('image-gallery-toolbar-slot');
    expect(toolbarSlot).toHaveAttribute('aria-hidden', 'true');
    expect(toolbarSlot).toHaveClass('absolute', 'top-0', 'h-auto', 'overflow-visible');
    expect(toolbarSlot).toHaveStyle({ minHeight: '40px' });
    expect(screen.queryByTestId('image-gallery-toolbar')).toBeNull();

    fireEvent.mouseEnter(toolbarSlot);

    expect(toolbarSlot).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getByTestId('image-gallery-toolbar')).toBeVisible();
    expect(screen.getByTestId('image-gallery-content')).toHaveAttribute('data-hide-image-overlay', 'false');

    fireEvent.mouseLeave(toolbarSlot);

    expect(toolbarSlot).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByTestId('image-gallery-toolbar')).toBeNull();
  });

  it('keeps the desktop toolbar hover-gated when image overlays are hidden', () => {
    useImageGalleryViewModelMock.mockReturnValue(createImageGalleryViewModel({
      hideImageOverlay: true,
    }));

    render(<ImageGallery />);

    const toolbarSlot = screen.getByTestId('image-gallery-toolbar-slot');
    expect(toolbarSlot).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByTestId('image-gallery-toolbar')).toBeNull();
    expect(screen.getByTestId('image-gallery-content')).toHaveAttribute('data-hide-image-overlay', 'true');

    fireEvent.mouseEnter(toolbarSlot);

    expect(screen.getByTestId('image-gallery-toolbar')).toBeVisible();
  });

  it('keeps the desktop toolbar open while a control inside it has focus', () => {
    render(<ImageGallery />);

    const toolbarSlot = screen.getByTestId('image-gallery-toolbar-slot');
    fireEvent.mouseEnter(toolbarSlot);
    const addBtn = screen.getByTestId('gallery-add-media-btn');
    fireEvent.focus(addBtn);
    fireEvent.mouseLeave(toolbarSlot);

    expect(toolbarSlot).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getByTestId('image-gallery-toolbar')).toBeVisible();

    fireEvent.blur(addBtn, { relatedTarget: document.body });
    expect(toolbarSlot).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByTestId('image-gallery-toolbar')).toBeNull();
  });

  it('hoists the add-media file input outside the hover-gated toolbar', () => {
    render(<ImageGallery />);

    const input = screen.getByTestId('gallery-add-media-input') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(screen.queryByTestId('image-gallery-toolbar')).toBeNull();

    const clickSpy = vi.spyOn(input, 'click');
    fireEvent.mouseEnter(screen.getByTestId('image-gallery-toolbar-slot'));
    fireEvent.click(screen.getByTestId('gallery-add-media-btn'));
    expect(clickSpy).toHaveBeenCalledOnce();
  });

  it('keeps gallery toolbar controls visible in touch mode', () => {
    useImageGalleryViewModelMock.mockReturnValue(createImageGalleryViewModel({
      touchMode: true,
    }));

    render(<ImageGallery />);

    expect(screen.getByTestId('image-gallery-toolbar-slot')).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getByTestId('image-gallery-toolbar-slot')).toHaveClass('h-auto', 'overflow-visible');
    expect(screen.getByTestId('image-gallery-toolbar-slot')).toHaveStyle({ minHeight: '40px' });
    expect(screen.getByTestId('image-gallery-toolbar')).toBeVisible();
  });

  it('keeps gallery toolbar controls visible automatically on unposed scenes', () => {
    useImageGalleryViewModelMock.mockReturnValue(createImageGalleryViewModel({
      hasPoseData: false,
      touchMode: false,
    }));

    render(<ImageGallery />);

    expect(screen.getByTestId('image-gallery-toolbar-slot')).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getByTestId('image-gallery-toolbar-slot')).toHaveClass('h-auto', 'overflow-visible');
    expect(screen.getByTestId('image-gallery-toolbar')).toBeVisible();
    expect(screen.getByTestId('gallery-add-media-btn')).toBeVisible();
  });
});
