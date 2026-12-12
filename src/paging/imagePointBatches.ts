import type { PagedModel } from './pagedReconstruction';
import { pointBatches, pointRangeBatches, type PointBatch, type PointRange } from './pointFile';

interface ImageRange extends PointRange {
  minFeature: number;
  maxFeature: number;
}

// Only the two sides of the current image comparison. The source ranges are
// immutable across edits: deleting other images never moves a point record.
const byFile = new WeakMap<File, Map<number, ImageRange[]>>();

/** Yield candidate source windows, not individual observations. The caller
 * still checks each track (feature indices need not be in source order). */
export async function* imagePointBatches(
  model: PagedModel, imageId: number, signal = model.signal, firstFeature = 0, endFeature = Infinity,
): AsyncGenerator<PointBatch> {
  signal.throwIfAborted();
  if (model.deleted.has(imageId) || !model.data.images.has(imageId)) return;
  let cache = byFile.get(model.file);
  if (!cache) byFile.set(model.file, cache = new Map());
  const cached = cache.get(imageId);
  if (cached) {
    cache.delete(imageId);
    cache.set(imageId, cached);
    for (const range of cached) {
      if (range.maxFeature < firstFeature || range.minFeature >= endFeature) continue;
      yield* pointRangeBatches(model.file, range, model.deleted, signal);
    }
    return;
  }

  const ranges: ImageRange[] = [];
  for await (const batch of pointBatches(model.file, model.deleted, signal)) {
    let minFeature = Infinity, maxFeature = -1;
    for (let i = 0; i < batch.imageIds.length; i++) {
      if (batch.imageIds[i] !== imageId) continue;
      const feature = batch.featureIds[i];
      minFeature = Math.min(minFeature, feature);
      maxFeature = Math.max(maxFeature, feature);
    }
    if (maxFeature < 0) continue;
    const { first, count, firstByte, endByte } = batch;
    ranges.push({ first, count, firstByte, endByte, minFeature, maxFeature });
    if (maxFeature >= firstFeature && minFeature < endFeature) yield batch;
  }
  // Never publish partially populated ranges after an abort or early return.
  signal.throwIfAborted();
  cache.set(imageId, ranges);
  if (cache.size > 2) cache.delete(cache.keys().next().value!);
}
