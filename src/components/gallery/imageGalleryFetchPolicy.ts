export type ImageGalleryFetchViewMode = 'gallery' | 'list';

export const IMAGE_GALLERY_FETCH_BATCH_SIZE = 6;

interface GalleryFetchImage {
  name: string;
}

interface CollectVisibleImageNamesOptions {
  viewMode: ImageGalleryFetchViewMode;
  rows: GalleryFetchImage[][];
  images: GalleryFetchImage[];
  visibleIndexes: number[];
  hasCachedImage: (imageName: string) => boolean;
}

interface FetchImageNamesInBatchesOptions {
  imageNames: string[];
  batchSize?: number;
  getImage: (imageName: string) => Promise<File | null>;
  onBatchLoaded: () => void;
  shouldCancel?: () => boolean;
}

export function collectVisibleImageNames({
  viewMode,
  rows,
  images,
  visibleIndexes,
  hasCachedImage,
}: CollectVisibleImageNamesOptions): string[] {
  const toFetch: string[] = [];

  for (const index of visibleIndexes) {
    const rowImages = viewMode === 'gallery'
      ? rows[index] ?? []
      : [images[index]].filter((image): image is GalleryFetchImage => Boolean(image));

    for (const image of rowImages) {
      if (!hasCachedImage(image.name)) {
        toFetch.push(image.name);
      }
    }
  }

  return Array.from(new Set(toFetch));
}

export async function fetchImageNamesInBatches({
  imageNames,
  batchSize = IMAGE_GALLERY_FETCH_BATCH_SIZE,
  getImage,
  onBatchLoaded,
  shouldCancel = () => false,
}: FetchImageNamesInBatchesOptions): Promise<void> {
  if (imageNames.length === 0 || shouldCancel()) return;

  const concurrency = Math.max(1, Math.min(batchSize, imageNames.length));
  let nextIndex = 0;
  let notifyScheduled = false;

  const scheduleNotify = () => {
    if (notifyScheduled || shouldCancel()) return;
    notifyScheduled = true;
    queueMicrotask(() => {
      notifyScheduled = false;
      if (!shouldCancel()) {
        onBatchLoaded();
      }
    });
  };

  const worker = async () => {
    while (!shouldCancel()) {
      const idx = nextIndex++;
      if (idx >= imageNames.length) return;
      const file = await getImage(imageNames[idx]);
      if (!shouldCancel() && file !== null) {
        scheduleNotify();
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  if (notifyScheduled) {
    await new Promise<void>((resolve) => queueMicrotask(resolve));
  }
}
