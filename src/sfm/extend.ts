import type { SfmSessionLayer } from '../store/core/sceneLayers';
import { canExtendSfmSession } from './settings';
import type { PackedSparsePointColumns, SerializedSfmCamera } from './sfm.worker';
import type { SfmSettings } from './types';
import type { MatchPairDescriptor } from './workerPool';

export interface SfmBaseSnapshot {
  readonly cameras: readonly SerializedSfmCamera[];
  readonly points: PackedSparsePointColumns;
  readonly summary: Record<string, unknown> | null;
  readonly calibration: Record<string, unknown> | null;
}

export interface ExtendClassification {
  readonly existingRegisteredUuids: Set<string>;
  readonly newOrUnregisteredUuids: Set<string>;
  readonly candidateUuids: string[];
}

export interface ExtendBasePayload {
  readonly cameras: readonly SerializedSfmCamera[];
  readonly points: PackedSparsePointColumns;
  readonly summary: Record<string, unknown>;
  readonly calibration: Record<string, unknown> | null;
}

export function extractSessionBaseSnapshot(session: SfmSessionLayer): SfmBaseSnapshot | null {
  const raw = session.baseSnapshot;
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<SfmBaseSnapshot>;
  if (!Array.isArray(candidate.cameras) || !candidate.points || typeof candidate.points !== 'object') {
    return null;
  }
  const points = candidate.points as PackedSparsePointColumns;
  if (!(points.pos instanceof Float64Array) || !(points.vcount instanceof Uint32Array)) {
    return null;
  }
  return {
    cameras: candidate.cameras,
    points,
    summary: candidate.summary && typeof candidate.summary === 'object' ? candidate.summary : null,
    calibration:
      candidate.calibration && typeof candidate.calibration === 'object'
        ? candidate.calibration
        : null,
  };
}

/**
 * Validate whether an existing SfM session layer can be extended with the next settings.
 * Delegates compatibility rules to `canExtendSfmSession` from `./settings`.
 */
export function validateExtendSession(
  baseSession: SfmSessionLayer | null,
  nextSettings: SfmSettings,
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  const check = canExtendSfmSession(baseSession, nextSettings);
  if (!check.ok) {
    return check;
  }
  const snapshot = extractSessionBaseSnapshot(baseSession!);
  if (!snapshot) {
    return { ok: false, reason: 'The existing SfM session lacks a valid base model snapshot.' };
  }
  if (snapshot.cameras.length === 0) {
    return { ok: false, reason: 'Cannot extend an empty SfM session (no registered cameras).' };
  }
  const hasPixels =
    snapshot.points.vx !== null &&
    snapshot.points.vy !== null &&
    snapshot.points.vx.length > 0;
  if (!hasPixels) {
    return { ok: false, reason: 'Cannot extend an SfM session that lacks saved image observations.' };
  }
  let survivingTwoViewPoints = 0;
  for (let i = 0; i < snapshot.points.vcount.length; i++) {
    if (snapshot.points.vcount[i] >= 2) {
      survivingTwoViewPoints++;
    }
  }
  if (survivingTwoViewPoints === 0) {
    return { ok: false, reason: 'Cannot extend an SfM session with fewer than one surviving 2-view point.' };
  }
  return { ok: true };
}

/**
 * Partition candidate media UUIDs into already-registered session cameras vs.
 * new or previously unregistered images that should be matched against the model.
 */
export function classifyExtendImages(
  baseSession: SfmSessionLayer,
  allUuids: readonly string[],
): ExtendClassification {
  const snapshot = extractSessionBaseSnapshot(baseSession);
  const existingRegisteredUuids = new Set(
    snapshot ? snapshot.cameras.map((cam) => cam.uuid) : [],
  );
  const newOrUnregisteredUuids = new Set<string>();
  const candidateUuids: string[] = [];

  for (const uuid of allUuids) {
    if (!existingRegisteredUuids.has(uuid)) {
      newOrUnregisteredUuids.add(uuid);
      candidateUuids.push(uuid);
    }
  }

  return {
    existingRegisteredUuids,
    newOrUnregisteredUuids,
    candidateUuids,
  };
}

/**
 * Filter candidate pairs for an extension run so already-registered pairs are
 * never re-matched; only pairs touching at least one new/unregistered image remain.
 */
export function filterExtendPairs(
  pairs: readonly MatchPairDescriptor[],
  existingRegisteredUuids: ReadonlySet<string>,
): MatchPairDescriptor[] {
  return pairs.filter(
    (pair) => !existingRegisteredUuids.has(pair.idA) || !existingRegisteredUuids.has(pair.idB),
  );
}

/**
 * Build the structured-clonable `input.base` payload for `sfm.worker.ts`, which
 * rehydrates `points` into an upstream `SparsePoints` instance before calling
 * `reconstruct()` / `seedFromModel()`.
 */
export function buildExtendBasePayload(baseSession: SfmSessionLayer): ExtendBasePayload {
  const snapshot = extractSessionBaseSnapshot(baseSession);
  if (!snapshot) {
    throw new Error('Cannot build extend payload: missing base model snapshot.');
  }
  return {
    cameras: snapshot.cameras.map((cam) => ({
      uuid: cam.uuid,
      R: cam.R.map((row) => [...row]),
      t: [cam.t[0], cam.t[1], cam.t[2]],
      K: { fx: cam.K.fx, fy: cam.K.fy, cx: cam.K.cx, cy: cam.K.cy },
      ...(cam.rs !== undefined ? { rs: cam.rs } : {}),
    })),
    points: snapshot.points,
    summary: snapshot.summary ? { ...snapshot.summary } : {},
    calibration: snapshot.calibration ? { ...snapshot.calibration } : null,
  };
}
