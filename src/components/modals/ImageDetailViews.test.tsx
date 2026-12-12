import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Canvas2dContextSource } from '../../test/builders/browserFakes';
import type { Point2D } from '../../types/colmap';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCamera, buildImage, buildPoint2D, buildReconstruction } from '../../test/builders';
import { buildPagedSnapshot } from '../../test/builders/pagedSnapshot';
import type { MatchViewLayout, SingleImageLayout, Size2D } from './imageDetailLayoutViewModel';
import { MatchImagePair, SingleImageView } from './ImageDetailViews';

const IMAGE_SRC = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const MASK_SRC = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function getRenderedRoot(container: HTMLElement): HTMLElement {
  const root = container.firstElementChild;
  if (!(root instanceof HTMLElement)) {
    throw new Error('Expected ImageDetailViews to render an HTMLElement root');
  }
  return root;
}

describe('ImageDetailViews', () => {
  it('keeps both overlays available when all original observations are file-backed', () => {
    const image = buildImage({ imageId: 7, numPoints2D: 900_000 });
    const matchedImage = buildImage({ imageId: 9, numPoints2D: 150_000 });
    const source = buildPagedSnapshot(buildReconstruction({ images: [image, matchedImage], globalStats: { totalPoints: 42_000 } }));
    const props = {
      image, camera: buildCamera(), imageSrc: IMAGE_SRC, containerSize: buildContainerSize(),
      observationStream: { source, image, matchedImage, matchCount: 84 },
    };
    const { container, rerender, unmount } = render(
      <SingleImageView {...props} layout={buildSingleImageLayout()} isMarkedForDeletion={false}
        showPoints2D showPoints3D points2D={[]} />
    );
    expect(container.querySelector('canvas')).toHaveAttribute('width', '320');
    rerender(
      <MatchImagePair {...props} matchedImage={matchedImage} matchedCamera={props.camera}
        matchedImageSrc={IMAGE_SRC} layout={buildMatchViewLayout()} matchLines={[]} matchLineOpacity={0.5} />
    );
    expect(container.querySelector('canvas')).toHaveAttribute('width', '640');
    unmount();
    source.dispose();
  });

  it('composites opacity during and after a single paged join without dimming or clearing the markers', async () => {
    const strokes: HTMLCanvasElement[] = [];
    const markers: HTMLCanvasElement[] = [];
    const clearRect = vi.fn();
    vi.spyOn<Canvas2dContextSource<Partial<CanvasRenderingContext2D>>, 'getContext'>(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(function (this: HTMLCanvasElement) {
        return {
          canvas: this, clearRect, beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), fill: vi.fn(),
          stroke: () => { strokes.push(this); }, arc: () => { markers.push(this); },
        };
      });
    const image = buildImage({ imageId: 7, numPoints2D: 1 });
    const matchedImage = buildImage({ imageId: 9, numPoints2D: 1 });
    const pending = Promise.withResolvers<Point2D[]>();
    const observationPage = vi.fn(async (id: number) => id === 7
      ? pending.promise : [buildPoint2D({ point3DId: 99n, xy: [30, 40] })]);
    const props = {
      image, camera: buildCamera(), imageSrc: IMAGE_SRC, matchedImage, matchedCamera: buildCamera(),
      matchedImageSrc: IMAGE_SRC, layout: buildMatchViewLayout(), containerSize: buildContainerSize(), matchLines: [],
      observationStream: { source: { observationPage }, image, matchedImage, matchCount: 1 },
    };
    const { container, rerender } = render(<MatchImagePair {...props} matchLineOpacity={0.8} />);
    rerender(<MatchImagePair {...props} matchLineOpacity={0.4} />);
    await act(async () => { pending.resolve([buildPoint2D({ point3DId: 99n, xy: [10, 20] })]); });
    const [lineLayer, markerLayer] = container.querySelectorAll('canvas');
    await waitFor(() => expect(strokes).toEqual([lineLayer]));
    expect(markers).toEqual([markerLayer, markerLayer]);
    expect(lineLayer.style.opacity).toBe('0.4');
    rerender(<MatchImagePair {...props} matchLineOpacity={0} />);
    expect(lineLayer.style.opacity).toBe('0');
    expect(markerLayer.style.opacity).toBe('');
    expect(clearRect).toHaveBeenCalledTimes(2);
    expect(observationPage).toHaveBeenCalledTimes(2);
  });

  it('renders match-pair images and the match-line canvas when both sides are available', () => {
    const { container } = render(
      <MatchImagePair
        image={buildImage({ name: 'primary.jpg' })}
        camera={buildCamera()}
        imageSrc={IMAGE_SRC}
        matchedImage={buildImage({ imageId: 2, name: 'matched.jpg' })}
        matchedCamera={buildCamera({ cameraId: 2 })}
        matchedImageSrc={IMAGE_SRC}
        layout={buildMatchViewLayout()}
        containerSize={buildContainerSize()}
        matchLines={[{ point1: [1, 2], point2: [3, 4] }]}
        matchLineOpacity={0.5}
      />
    );

    expect(screen.getByRole('img', { name: 'primary.jpg' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'matched.jpg' })).toBeInTheDocument();
    expect(container.querySelectorAll('canvas')).toHaveLength(1);
  });

  it('hides the matched match-pair surface when no matched camera is available', () => {
    const { container } = render(
      <MatchImagePair
        image={buildImage({ name: 'primary.jpg' })}
        camera={buildCamera()}
        imageSrc={IMAGE_SRC}
        matchedImage={buildImage({ imageId: 2, name: 'matched.jpg' })}
        matchedCamera={null}
        matchedImageSrc={IMAGE_SRC}
        layout={buildMatchViewLayout()}
        containerSize={buildContainerSize()}
        matchLines={[]}
        matchLineOpacity={0.5}
      />
    );

    expect(screen.getByRole('img', { name: 'primary.jpg' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'matched.jpg' })).not.toBeInTheDocument();
    expect(container.querySelectorAll('canvas')).toHaveLength(0);
  });

  it('renders the mask and wires mask interactions only when enabled', () => {
    const onMaskClick = vi.fn();
    const onMaskMouseMove = vi.fn();
    const onMaskMouseLeave = vi.fn();

    const { container } = render(
      <SingleImageView
        image={buildImage({ name: 'main.jpg' })}
        camera={buildCamera()}
        imageSrc={IMAGE_SRC}
        maskSrc={MASK_SRC}
        layout={buildSingleImageLayout()}
        containerSize={buildContainerSize()}
        isMarkedForDeletion={false}
        showPoints2D={false}
        showPoints3D={false}
        points2D={[]}
        maskMode="hover"
        splitX={0.5}
        maskEnabled
        onMaskClick={onMaskClick}
        onMaskMouseMove={onMaskMouseMove}
        onMaskMouseLeave={onMaskMouseLeave}
      />
    );

    expect(screen.getByRole('img', { name: 'main.jpg' })).toBeInTheDocument();
    expect(screen.getByAltText('mask')).toBeInTheDocument();

    const root = getRenderedRoot(container);
    expect(root).toHaveStyle({ cursor: 'pointer' });

    fireEvent.click(root);
    fireEvent.mouseMove(root);
    fireEvent.mouseLeave(root);

    expect(onMaskClick).toHaveBeenCalledOnce();
    expect(onMaskMouseMove).toHaveBeenCalledOnce();
    expect(onMaskMouseLeave).toHaveBeenCalledOnce();
  });

  it('suppresses mask rendering and mask events for deleted images', () => {
    const onMaskClick = vi.fn();

    const { container } = render(
      <SingleImageView
        image={buildImage({ name: 'deleted.jpg' })}
        camera={buildCamera()}
        imageSrc={IMAGE_SRC}
        maskSrc={MASK_SRC}
        layout={buildSingleImageLayout()}
        containerSize={buildContainerSize()}
        isMarkedForDeletion
        showPoints2D
        showPoints3D
        points2D={[]}
        maskMode="mask"
        splitX={0.5}
        maskEnabled
        onMaskClick={onMaskClick}
      />
    );

    expect(screen.getByRole('img', { name: 'deleted.jpg' })).toHaveStyle({
      filter: 'grayscale(100%)',
    });
    expect(screen.queryByAltText('mask')).not.toBeInTheDocument();

    fireEvent.click(getRenderedRoot(container));

    expect(onMaskClick).not.toHaveBeenCalled();
  });

  it.each(['hover', 'mask', 'split', 'image'] as const)('renders an independent mask without RGB in %s mode', maskMode => {
    render(
      <SingleImageView
        image={buildImage({ name: 'missing.png' })}
        camera={buildCamera()}
        imageSrc={null}
        maskSrc={MASK_SRC}
        layout={buildSingleImageLayout()}
        containerSize={buildContainerSize()}
        isMarkedForDeletion={false}
        showPoints2D={false}
        showPoints3D={false}
        points2D={[]}
        maskMode={maskMode}
        maskEnabled
      />
    );
    const mask = screen.getByAltText('mask');
    expect(mask).toHaveAttribute('src', MASK_SRC);
    expect(mask).toHaveStyle({ width: '320px', height: '240px', opacity: maskMode === 'image' ? '0' : '1' });
    expect(mask.className).not.toContain('opacity-0');
    expect(screen.queryByRole('img', { name: 'missing.png' })).not.toBeInTheDocument();
    if (maskMode !== 'image') expect(screen.getByText('Mask only · original image unavailable')).toBeInTheDocument();
    else expect(screen.queryByText('Mask only · original image unavailable')).not.toBeInTheDocument();
  });

  it.each([false, true])('keeps a missing-photo placeholder when masks are unavailable (enabled=%s)', maskEnabled => {
    const { container } = render(
      <SingleImageView
        image={buildImage()}
        camera={buildCamera()}
        imageSrc={null}
        maskSrc={maskEnabled ? null : MASK_SRC}
        layout={buildSingleImageLayout()}
        containerSize={buildContainerSize()}
        isMarkedForDeletion={false}
        showPoints2D={false}
        showPoints3D={false}
        points2D={[]}
        maskEnabled={maskEnabled}
      />
    );
    expect(container.querySelector('canvas')).toHaveAttribute('width', '320');
    expect(screen.queryByAltText('mask')).not.toBeInTheDocument();
  });
});

function buildContainerSize(): Size2D {
  return { width: 640, height: 480 };
}

function buildSingleImageLayout(): SingleImageLayout {
  return {
    width: 320,
    height: 240,
    renderedImageWidth: 320,
    renderedImageHeight: 240,
    offsetX: 10,
    offsetY: 20,
    scaleX: 0.5,
    scaleY: 0.5,
  };
}

function buildMatchViewLayout(): MatchViewLayout {
  return {
    image1: {
      width: 300,
      height: 220,
      offsetX: 10,
      offsetY: 20,
      scaleX: 0.5,
      scaleY: 0.5,
    },
    image2: {
      width: 280,
      height: 210,
      offsetX: 330,
      offsetY: 25,
      scaleX: 0.5,
      scaleY: 0.5,
    },
  };
}
