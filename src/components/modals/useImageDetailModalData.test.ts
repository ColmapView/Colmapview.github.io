import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildCamera, buildImage, buildPoint2D, buildReconstruction } from '../../test/builders/colmapBuilders';
import { unavailableObservationIntegrity } from '../../parsers/observationIntegrity';
import type { MediaEntry, MediaLayer } from '../../store/core/sceneLayers';
import type { VfsPath } from '../../vfs/types';
import { useImageDetailModalData } from './useImageDetailModalData';

function makeMediaEntry(
  name: string,
  registrationStatus: MediaEntry['registrationStatus'],
  overrides: Partial<MediaEntry> = {}
): MediaEntry {
  const path = name as VfsPath;
  return {
    path,
    registeredName: name,
    orientation: 1,
    sourceKind: 'photo',
    registrationStatus,
    ...overrides,
  };
}

describe('image-detail feature integrity', () => {
  it('suppresses stale match selections on an untrusted graph while keeping the selected photo available', () => {
    const images = [1, 2].map(imageId => buildImage({ imageId, points2D: [buildPoint2D({ point3DId: 5n })] }));
    const reconstruction = buildReconstruction({ cameras: [buildCamera()], images });
    const options = { reconstruction, pagedSnapshot: null, imageDetailId: 1, matchedImageId: 2, showMatchesInModal: true,
      pendingDeletions: new Set<number>(), lazyPoints2D: new Map() };
    const { result, rerender } = renderHook(({reconstruction}) => useImageDetailModalData({ ...options, reconstruction }), { initialProps: {reconstruction} });
    expect(result.current.isMatchViewMode).toBe(true);
    expect(result.current.matchLines.length).toBe(1);
    rerender({reconstruction: { ...reconstruction, observationIntegrity: unavailableObservationIntegrity('Source is not readable.') }});
    expect(result.current.isMatchViewMode).toBe(false);
    expect(result.current.matchLines).toEqual([]);
    expect(result.current.image).toBe(images[0]);
    expect(result.current.effectivePoints2D).toBe(images[0].points2D);
  });

  it('includes unmatched mediaLayer entries with negative IDs in navigation and keeps synthetic camera dimensions finite', () => {
    const images = [
      buildImage({ imageId: 1, name: 'img1.jpg' }),
      buildImage({ imageId: 2, name: 'img2.jpg' }),
    ];
    const reconstruction = buildReconstruction({ cameras: [buildCamera()], images });
    const entries = [
      makeMediaEntry('img1.jpg', 'registered'),
      makeMediaEntry('img2.jpg', 'registered'),
      makeMediaEntry('extra1.jpg', 'unregistered'),
      makeMediaEntry('extra2.jpg', 'unregistered'),
    ];
    const mediaLayer: MediaLayer = {
      entries: new Map(entries.map(entry => [entry.path, entry])),
      order: entries.map(entry => entry.path),
      hasMasks: false,
      pendingVideos: [],
    };
    const baseOptions = {
      reconstruction,
      mediaLayer,
      pagedSnapshot: null,
      matchedImageId: null,
      showMatchesInModal: false,
      pendingDeletions: new Set<number>(),
      lazyPoints2D: new Map(),
    };

    const { result, rerender } = renderHook(
      ({ imageDetailId }: { imageDetailId: number }) =>
        useImageDetailModalData({ ...baseOptions, imageDetailId }),
      { initialProps: { imageDetailId: -1 } }
    );

    expect(result.current.navigation).toEqual({
      imageIds: [1, 2, -1, -2],
      currentIndex: 2,
      hasPrev: true,
      hasNext: true,
      prevImageId: 2,
      nextImageId: -2,
    });
    expect(result.current.camera).not.toBeNull();
    expect(Number.isFinite(result.current.camera!.width)).toBe(true);
    expect(Number.isFinite(result.current.camera!.height)).toBe(true);
    expect(result.current.camera!.params.every(Number.isFinite)).toBe(true);
    expect(result.current.image?.name).toBe('extra1.jpg');

    rerender({ imageDetailId: -2 });

    expect(result.current.navigation).toEqual({
      imageIds: [1, 2, -1, -2],
      currentIndex: 3,
      hasPrev: true,
      hasNext: false,
      prevImageId: -1,
      nextImageId: null,
    });
    expect(result.current.camera).not.toBeNull();
    expect(Number.isFinite(result.current.camera!.width)).toBe(true);
    expect(Number.isFinite(result.current.camera!.height)).toBe(true);
    expect(result.current.camera!.params.every(Number.isFinite)).toBe(true);
    expect(result.current.image?.name).toBe('extra2.jpg');
  });
});
