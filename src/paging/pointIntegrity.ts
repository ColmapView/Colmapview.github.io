import { unavailableObservationIntegrity, type ObservationIntegrity } from '../parsers/observationIntegrity';
import type { PagedModel } from './pagedReconstruction';
import { observationBatches, pointBatches, type PointBatch } from './pointFile';
import { FEATURES_PER_WINDOW, pointIdWords, TrackWindows } from './trackWindows';

const ASSIGNED = 1, TARGETED = 2, NONFINITE = 4;

/** Only the first diagnostic needs to map its packed ordinal back to a name. */
function featureName(starts: ReadonlyMap<number, number>, ordinal: number): string {
  let id = 0, feature = 0;
  for (const [image, base] of starts) {
    if (base > ordinal) break;
    id = image;
    feature = ordinal - base;
  }
  return `${id}:${feature}`;
}

async function compareObservations(model: PagedModel, starts: ReadonlyMap<number, number>, total: number,
  targets: TrackWindows, result: ObservationIntegrity): Promise<void> {
  const capacity = Math.min(total, FEATURES_PER_WINDOW);
  let ids: Uint32Array | undefined, flags: Uint8Array | undefined;
  let window = 0, used = 0, targeted = targets.has(0);
  const issues = result.issues;
  const label = (local: number) => featureName(starts, window * FEATURES_PER_WINDOW + local);

  async function compareWindow(): Promise<void> {
    const words = ids!, state = flags!;
    await targets.visit(window, model, starts, (feature, low, high) => {
      const bits = state[feature];
      if (bits & TARGETED) {
        issues.duplicateTrack++;
        result.example ??= `More than one track targets feature ${label(feature)}.`;
      }
      if (bits & ASSIGNED) {
        if (words[feature * 2] !== low || words[feature * 2 + 1] !== high) {
          issues.conflictingPoint++;
          if (!result.example) {
            const actual = BigInt(words[feature * 2 + 1]) << 32n | BigInt(words[feature * 2]);
            const expected = BigInt(high) << 32n | BigInt(low);
            result.example = `Feature ${label(feature)} names point ${actual}; its track names ${expected}.`;
          }
        }
      } else if (low === 0xffffffff && high === 0xffffffff) {
        issues.conflictingPoint++;
        result.example ??= `Feature ${label(feature)} has a track using the reserved unmatched point ID.`;
      } else {
        // GLOMAP leaves IDs unassigned. COLMAP's AddPoint3D completes them.
        model.completeTracks = true;
      }
      state[feature] = bits | TARGETED;
    });
    for (let i = 0; i < used; i++) {
      const bits = state[i];
      if ((bits & (ASSIGNED | TARGETED)) === ASSIGNED) {
        issues.missingTrack++;
        result.example ??= `Feature ${label(i)} has no reciprocal point track.`;
      }
      if ((bits & NONFINITE) && (bits & (ASSIGNED | TARGETED))) {
        issues.nonfiniteTrackedXY++;
        result.example ??= `Tracked feature ${label(i)} has nonfinite coordinates.`;
      }
    }
  }

  for (const [imageId, image] of model.data.images) {
    const range = model.ranges.get(imageId);
    if (!range || range.count !== (image.numPoints2D ?? image.points2D.length)) {
      throw new Error(`Original observations are unavailable for image ${imageId}.`);
    }
    let observed = 0;
    for await (const { first, data } of observationBatches(model.imagesFile, range, model.signal)) {
      if (first !== observed) throw new Error(`Observation indices are unavailable for image ${imageId}.`);
      let at = 0;
      while (at < data.byteLength) {
        const take = Math.min((data.byteLength - at) / 24, FEATURES_PER_WINDOW - used);
        const end = at + take * 24;
        if (targeted) {
          ids ??= new Uint32Array(capacity * 2);
          flags ??= new Uint8Array(capacity);
          for (let i = used; at < end; i++, at += 24) {
            const low = data.getUint32(at + 16, true), high = data.getUint32(at + 20, true);
            ids[i * 2] = low;
            ids[i * 2 + 1] = high;
            const assigned = low !== 0xffffffff || high !== 0xffffffff;
            const finite = Number.isFinite(data.getFloat64(at, true)) && Number.isFinite(data.getFloat64(at + 8, true));
            flags[i] = (assigned ? ASSIGNED : 0) | (finite ? 0 : NONFINITE);
          }
        } else {
          // Very large, mostly untracked pose files don't need markers or BigInts.
          for (let i = observed; at < end; i++, at += 24) {
            if (data.getUint32(at + 16, true) === 0xffffffff && data.getUint32(at + 20, true) === 0xffffffff) continue;
            issues.missingTrack++;
            result.example ??= `Feature ${imageId}:${i} has no reciprocal point track.`;
            if (!Number.isFinite(data.getFloat64(at, true)) || !Number.isFinite(data.getFloat64(at + 8, true))) {
              issues.nonfiniteTrackedXY++;
            }
          }
        }
        observed += take;
        used += take;
        if (used === FEATURES_PER_WINDOW) {
          if (targeted) await compareWindow();
          used = 0;
          targeted = targets.has(++window);
        }
      }
    }
    if (observed !== range.count) throw new Error(`Original observations are unavailable for image ${imageId}.`);
    result.checkedObservations += observed;
  }
  if (used && targeted) await compareWindow();
}

export interface PagedTrackIndex {
  starts: ReadonlyMap<number, number>;
  total: number;
  targets: TrackWindows;
  result: ObservationIntegrity;
}

/** Group tracks by observation window, for validation or completing GLOMAP
 * exports. The caller owns the index until targets.dispose(). */
export async function indexPagedTracks(model: PagedModel, collect?: (batch: PointBatch) => void): Promise<PagedTrackIndex> {
  const result: ObservationIntegrity = { ...unavailableObservationIntegrity(''), status: 'valid', example: undefined };
  const starts = new Map<number, number>();
  let total = 0;
  for (const [id, image] of model.data.images) {
    starts.set(id, total);
    total += image.numPoints2D ?? image.points2D.length;
  }
  // A native row has 51 fixed bytes and 8 bytes per track element.
  const targets = new TrackWindows(Math.max(0, Math.floor((model.file.size - 8 - 51 * model.count) / 8)));
  let points = 0;
  try {
    for await (const batch of pointBatches(model.file, model.deleted, model.signal)) {
      collect?.(batch);
      points += batch.count;
      if (!batch.imageIds.length) continue;
      const ids = pointIdWords(batch);
      result.checkedTracks += batch.imageIds.length;
      for (let point = 0; point < batch.count; point++) {
        for (let t = batch.offsets[point]; t < batch.offsets[point + 1]; t++) {
          const image = batch.imageIds[t], index = batch.featureIds[t], start = starts.get(image);
          if (start === undefined) {
            result.issues.missingImage++;
            result.example ??= `Track references missing image ${image}.`;
          } else if (index >= (model.ranges.get(image)?.count ?? 0)) {
            result.issues.invalidIndex++;
            result.example ??= `Track references missing feature ${image}:${index}.`;
          } else if (targets.add(start + index, ids[point * 2], ids[point * 2 + 1])) {
            await targets.spill(model.signal);
          }
        }
      }
    }
    if (points !== model.count) throw new Error('Unexpected binary point count');
    return { starts, total, targets, result };
  } catch (error) {
    await targets.dispose();
    throw error;
  }
}

/** The statistics collector shares this single source scan. Errors reading the
 * point file fail loading; unavailable original observations only gate links. */
export async function checkPagedObservations(model: PagedModel, collect: (batch: PointBatch) => void): Promise<ObservationIntegrity> {
  model.completeTracks = false;
  const { starts, total, targets, result } = await indexPagedTracks(model, collect);
  try {
    try {
      await compareObservations(model, starts, total, targets, result);
    } catch (error) {
      model.signal.throwIfAborted();
      return unavailableObservationIntegrity(error instanceof Error ? error.message : String(error));
    }
    model.signal.throwIfAborted();
    if (Object.values(result.issues).some(Boolean)) result.status = 'invalid';
    return result;
  } finally {
    await targets.dispose();
  }
}
