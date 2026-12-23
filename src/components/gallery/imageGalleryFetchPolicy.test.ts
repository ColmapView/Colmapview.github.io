import { describe, expect, it, vi } from 'vitest';
import { buildFile, buildImage } from '../../test/builders';
import {
  IMAGE_GALLERY_FETCH_BATCH_SIZE,
  collectVisibleImageNames,
  fetchImageNamesInBatches,
} from './imageGalleryFetchPolicy';

describe('image gallery fetch policy', () => {
  it('defaults to a sliding-window concurrency limit of 6', () => {
    expect(IMAGE_GALLERY_FETCH_BATCH_SIZE).toBe(6);
  });

  it('collects uncached visible gallery row image names once', () => {
    const rows = [
      [
        buildImage({ imageId: 1, name: 'a.jpg' }),
        buildImage({ imageId: 2, name: 'b.jpg' }),
      ],
      [
        buildImage({ imageId: 3, name: 'b.jpg' }),
        buildImage({ imageId: 4, name: 'c.jpg' }),
      ],
    ];

    expect(collectVisibleImageNames({
      viewMode: 'gallery',
      rows,
      images: rows.flat(),
      visibleIndexes: [0, 1, 99],
      hasCachedImage: (name) => name === 'a.jpg',
    })).toEqual(['b.jpg', 'c.jpg']);
  });

  it('collects uncached visible list image names by row index', () => {
    const images = [
      buildImage({ imageId: 1, name: 'a.jpg' }),
      buildImage({ imageId: 2, name: 'b.jpg' }),
      buildImage({ imageId: 3, name: 'c.jpg' }),
    ];

    expect(collectVisibleImageNames({
      viewMode: 'list',
      rows: [],
      images,
      visibleIndexes: [0, 2, 10],
      hasCachedImage: (name) => name === 'c.jpg',
    })).toEqual(['a.jpg']);
  });

  it('streams completions via sliding window without blocking on a slow image', async () => {
    const slow = Promise.withResolvers<File | null>();
    const fast = Promise.withResolvers<File | null>();
    const started: string[] = [];
    const onBatchLoaded = vi.fn();

    const getImage = vi.fn((name: string) => {
      started.push(name);
      if (name === '1.jpg') return slow.promise;
      if (name === '2.jpg') return fast.promise;
      return Promise.resolve(name === '3.jpg' ? null : buildFile(name));
    });

    const promise = fetchImageNamesInBatches({
      imageNames: ['1.jpg', '2.jpg', '3.jpg', '4.jpg'],
      batchSize: 2,
      getImage,
      onBatchLoaded,
    });

    expect(started).toEqual(['1.jpg', '2.jpg']);

    fast.resolve(buildFile('2.jpg'));
    await Promise.resolve();
    await Promise.resolve();
    expect(onBatchLoaded).toHaveBeenCalled();
    // Slot freed by 2.jpg immediately starts 3.jpg and 4.jpg while 1.jpg is still pending!
    expect(started).toEqual(['1.jpg', '2.jpg', '3.jpg', '4.jpg']);

    slow.resolve(buildFile('1.jpg'));
    await promise;
  });

  it('coalesces simultaneous completions in the same turn', async () => {
    const onBatchLoaded = vi.fn();
    const getImage = vi.fn(async (name: string) => (name === '2.jpg' ? null : buildFile(name)));

    await fetchImageNamesInBatches({
      imageNames: ['1.jpg', '2.jpg', '3.jpg'],
      batchSize: 3,
      getImage,
      onBatchLoaded,
    });

    expect(getImage).toHaveBeenCalledTimes(3);
    expect(onBatchLoaded).toHaveBeenCalledTimes(1);
  });

  it('stops before the next batch when cancelled', async () => {
    let cancelled = false;
    const getImage = vi.fn(async (name: string) => {
      cancelled = true;
      return buildFile(name);
    });
    const onBatchLoaded = vi.fn();

    await fetchImageNamesInBatches({
      imageNames: ['1.jpg', '2.jpg', '3.jpg'],
      batchSize: 1,
      getImage,
      onBatchLoaded,
      shouldCancel: () => cancelled,
    });

    expect(getImage).toHaveBeenCalledOnce();
    expect(onBatchLoaded).not.toHaveBeenCalled();
  });
});
