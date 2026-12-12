import { fireEvent, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useImageDetailNavigationHandlers } from './useImageDetailNavigationHandlers';

it('keeps the primary image while matches load and accepts the first wheel step after resolution', () => {
  const container = document.createElement('div');
  const options: Parameters<typeof useImageDetailNavigationHandlers>[0] = {
    imageContainerRef: { current: container }, showMatchesInModal: true,
    loadingConnections: true, connectedImages: [], matchedImageId: null,
    hasMask: false, maskSrc: null, isMarkedForDeletion: false,
    onCycleMaskMode: vi.fn(), onPreviousImage: vi.fn(), onNextImage: vi.fn(),
    onSetMatchedImageId: vi.fn(), now: () => 1000,
  };
  const { rerender, unmount } = renderHook(useImageDetailNavigationHandlers, { initialProps: options });
  const pending = new WheelEvent('wheel', { deltaY: 1, cancelable: true });
  fireEvent(container, pending);
  expect(pending.defaultPrevented).toBe(true);
  expect(options.onNextImage).not.toHaveBeenCalled();
  expect(options.onSetMatchedImageId).not.toHaveBeenCalled();

  rerender({ ...options, loadingConnections: false, connectedImages: [{ imageId: 42, name: 'other.jpg', matchCount: 9 }] });
  fireEvent.wheel(container, { deltaY: 1 });
  expect(options.onSetMatchedImageId).toHaveBeenCalledWith(42);
  expect(options.onNextImage).not.toHaveBeenCalled();

  rerender({ ...options, loadingConnections: false, now: () => 1200 });
  fireEvent.wheel(container, { deltaY: 1 });
  expect(options.onNextImage).toHaveBeenCalledOnce();
  unmount();
});
