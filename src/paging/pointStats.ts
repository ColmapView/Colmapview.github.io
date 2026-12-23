import type { ConnectedImagesIndex, GlobalStats, ImageStats, Point2D } from '../types/colmap';
import {
  countsToHistogramBins, ERROR_BINS, getHistogramBinIndex, TRACK_LENGTH_BINS,
  type HistogramData, type ReconstructionHistogramType,
} from '../utils/histogram';
import type { BoundingBox } from '../wasm/types';
import { imagePointBatches } from './imagePointBatches';
import type { PagedModel } from './pagedReconstruction';
import { pointBatches, type PointBatch } from './pointFile';
import { checkPagedObservations } from './pointIntegrity';
import { PointPreview } from './pointPreview';
import { createPointTransform } from './pointTransform';

// Bound both the distinct Map entries and the repeated work for dense tracks.
const MAX_CONNECTIONS = 2 ** 17;
const MAX_PAIR_VISITS = 2 ** 23;

class Connections {
  readonly rows: ConnectedImagesIndex = new Map();
  private pairs = 0;
  private edges = 0;
  lazy = false;

  add(images: Uint32Array, start: number, end: number): void {
    const count = end - start;
    if (this.lazy || count < 2) return;
    this.pairs += count * (count - 1);
    if (this.pairs > MAX_PAIR_VISITS) {
      this.rows.clear();
      this.lazy = true;
      return;
    }
    // Ordered pairs preserve the native multiplicity, including merged tracks
    // that reference different features from the same image.
    for (let i = start; i < end; i++) {
      let row = this.rows.get(images[i]);
      if (!row) this.rows.set(images[i], row = new Map());
      for (let j = start; j < end; j++) {
        if (i === j) continue;
        const previous = row.get(images[j]);
        if (previous === undefined && ++this.edges > MAX_CONNECTIONS) {
          this.rows.clear();
          this.lazy = true;
          return;
        }
        row.set(images[j], (previous ?? 0) + 1);
      }
    }
  }
}

/** Collect the complete model's statistics, never just the sampled rows. */
export async function analyzePoints(model: PagedModel) {
  model.signal.throwIfAborted();
  const { data, count } = model;
  const transform = createPointTransform(model.transforms);
  const preview = new PointPreview(model);
  const connections = new Connections();
  const images = new Map<number, { points: number; errorSum: number; errorCount: number }>();
  for (const image of data.images.keys()) images.set(image, { points: 0, errorSum: 0, errorCount: 0 });
  const bounds: BoundingBox = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  let minError = Infinity, maxError = 0, errorSum = 0, errorCount = 0;
  let minTrackLength = Infinity, maxTrackLength = 0, totalObservations = 0;

  data.observationIntegrity = await checkPagedObservations(model, (batch: PointBatch) => {
    const { xyz, offsets, imageIds, errors } = batch;
    transform(xyz);
    preview.sample(model, batch);
    totalObservations += imageIds.length;
    for (let i = 0; i < batch.count; i++) {
      const x = xyz[i * 3], y = xyz[i * 3 + 1], z = xyz[i * 3 + 2];
      bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x);
      bounds.minY = Math.min(bounds.minY, y); bounds.maxY = Math.max(bounds.maxY, y);
      bounds.minZ = Math.min(bounds.minZ, z); bounds.maxZ = Math.max(bounds.maxZ, z);
      const error = errors[i], start = offsets[i], end = offsets[i + 1];
      if (Number.isFinite(error) && error >= 0) {
        minError = Math.min(minError, error);
        maxError = Math.max(maxError, error);
        errorSum += error;
        errorCount++;
      }
      minTrackLength = Math.min(minTrackLength, end - start);
      maxTrackLength = Math.max(maxTrackLength, end - start);
      for (let t = start; t < end; t++) {
        const image = images.get(imageIds[t]);
        if (!image) continue;
        image.points++;
        if (Number.isFinite(error) && error >= 0) { image.errorSum += error; image.errorCount++; }
      }
      connections.add(imageIds, start, end);
    }
    // A finite native double can still overflow the renderer's float columns.
    // Check the full running bounds, including points skipped by the preview.
    if (batch.count > 0) {
      const extent = Math.max(-bounds.minX, bounds.maxX, -bounds.minY, bounds.maxY, -bounds.minZ, bounds.maxZ);
      if (!Number.isFinite(Math.fround(extent))) throw new Error('Point coordinates exceed the Float32 rendering range.');
    }
  });
  data.globalStats = {
    minError: errorCount ? minError : 0, maxError, avgError: errorCount ? errorSum / errorCount : 0,
    minTrackLength: count ? minTrackLength : 0, maxTrackLength,
    avgTrackLength: count ? totalObservations / count : 0, totalObservations, totalPoints: count,
  };
  const valid = data.observationIntegrity.status === 'valid';
  const graph = connections.rows;
  if (!valid) { graph.clear(); preview.membership.clear(); model.completeTracks = false; }
  const stats = new Map<number, ImageStats>();
  for (const [id, image] of images) {
    const row = graph.get(id);
    const lazy = valid && connections.lazy && image.points > 0;
    if (valid && !lazy && !row) graph.set(id, new Map());
    stats.set(id, {
      numPoints3D: image.points,
      avgError: image.errorCount ? image.errorSum / image.errorCount : 0,
      covisibleCount: lazy ? -1 : row ? row.size - Number(row.has(id)) : 0,
    });
  }
  data.imageStats = stats;
  data.connectedImagesIndex = graph;
  data.imageToPoint3DIds = preview.membership;
  model.signal.throwIfAborted();
  return { ...preview.columns, boundingBox: count ? bounds : null };
}

/** A single exact adjacency row, linear in tracks rather than pairs. A lazy
 * result stays request-owned so visiting every camera can't retain the graph. */
export async function pagedConnections(model: PagedModel, imageId: number): Promise<Map<number, number>> {
  model.signal.throwIfAborted();
  if (!model.data.images.has(imageId)) throw new Error(`Unknown image ${imageId}`);
  if (model.data.observationIntegrity?.status !== 'valid') return new Map();
  const eager = model.data.connectedImagesIndex.get(imageId);
  if (eager) return eager;
  const row = new Map<number, number>();
  for await (const { offsets, imageIds, count } of imagePointBatches(model, imageId)) {
    for (let i = 0; i < count; i++) {
      const start = offsets[i], end = offsets[i + 1];
      let matches = 0;
      for (let t = start; t < end; t++) if (imageIds[t] === imageId) matches++;
      if (!matches) continue;
      for (let t = start; t < end; t++) {
        const other = imageIds[t], weight = matches - Number(other === imageId);
        if (weight) row.set(other, (row.get(other) ?? 0) + weight);
      }
    }
  }
  return row;
}

/** Complete GLOMAP links for this UI page only. Native export always uses the
 * unmodified source file, including original feature indices and sentinels. */
export async function resolveObservationPage(model: PagedModel, imageId: number, first: number, points: Point2D[]): Promise<void> {
  model.signal.throwIfAborted();
  if (!model.completeTracks || model.data.observationIntegrity?.status !== 'valid' || !points.some(p => p.point3DId === -1n)) return;
  for await (const batch of imagePointBatches(model, imageId, model.signal, first, first + points.length)) {
    for (let i = 0; i < batch.count; i++) {
      for (let t = batch.offsets[i]; t < batch.offsets[i + 1]; t++) {
        if (batch.imageIds[t] !== imageId) continue;
        const local = batch.featureIds[t] - first;
        if (local >= 0 && local < points.length && points[local].point3DId === -1n) points[local].point3DId = batch.ids[i];
      }
    }
  }
}

// The worker publishes a new stats object for each immutable revision. A hover
// over either metric should pay for at most one source scan for both charts.
const histograms = new WeakMap<GlobalStats, Record<ReconstructionHistogramType, HistogramData>>();

export async function pagedHistogram(model: PagedModel, type: ReconstructionHistogramType): Promise<HistogramData> {
  model.signal.throwIfAborted();
  const revision = model.data.globalStats;
  const cached = histograms.get(revision);
  if (cached) return cached[type];
  const errors = new Array<number>(ERROR_BINS.length).fill(0);
  const tracks = new Array<number>(TRACK_LENGTH_BINS.length).fill(0);
  let errorSum = 0, errorTotal = 0, trackSum = 0, trackTotal = 0;
  for await (const batch of pointBatches(model.file, model.deleted, model.signal)) {
    for (let i = 0; i < batch.count; i++) {
      const length = batch.offsets[i + 1] - batch.offsets[i], error = batch.errors[i];
      if (Number.isFinite(length) && length >= 2) {
        trackSum += length;
        trackTotal++;
        const trackBin = getHistogramBinIndex(length, TRACK_LENGTH_BINS);
        if (trackBin >= 0) tracks[trackBin]++;
      }
      if (Number.isFinite(error) && error >= 0) {
        errorSum += error;
        errorTotal++;
        const errorBin = getHistogramBinIndex(error, ERROR_BINS);
        if (errorBin >= 0) errors[errorBin]++;
      }
    }
  }
  const result = {
    trackLength: { bins: countsToHistogramBins(tracks, TRACK_LENGTH_BINS, trackTotal), mean: trackTotal ? trackSum / trackTotal : 0, total: trackTotal },
    error: { bins: countsToHistogramBins(errors, ERROR_BINS, errorTotal), mean: errorTotal ? errorSum / errorTotal : 0, total: errorTotal },
  };
  histograms.set(revision, result);
  return result[type];
}
