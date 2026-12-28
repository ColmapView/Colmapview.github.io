import type { MaskRole } from '../../types/cameraDatasetImport';
import {
  isPrunablePackedPoints,
  prunePointsByRemovedUuids,
  type PrunableBaseSnapshot,
} from '../../utils/pruneSnapshot';
import type { SfmSecondaryModelSummary, SfmSettings } from '../../types/sfm';
import type { Reconstruction } from '../../types/colmap';
import type { VfsPath } from '../../vfs/types';

export interface MediaMaskBinding {
  readonly path?: VfsPath;
  readonly kind: 'file' | 'alpha';
  readonly role: MaskRole;
  readonly invert: boolean;
  readonly normalization?: 'binary-luminance';
}

export interface MediaVideoProvenance {
  readonly videoName: string;
  readonly timestampSec: number;
  readonly sharpness?: number;
}

export interface MediaEntry {
  readonly path: VfsPath;
  readonly registeredName: string;
  readonly effectivePath?: VfsPath;
  readonly effectiveName?: string;
  readonly orientation: number;
  readonly originalOrientation?: number;
  readonly width?: number;
  readonly height?: number;
  readonly sourceKind: 'photo' | 'video-frame';
  readonly videoProvenance?: MediaVideoProvenance;
  readonly mask?: MediaMaskBinding;
  readonly registrationStatus: 'unposed' | 'registered' | 'unregistered';
  readonly deleted?: boolean;
  readonly rawExifMetadata?: Record<string, unknown>;
}

export interface PendingVideoEntry {
  readonly path: VfsPath;
  readonly name: string;
}

export interface MediaLayer {
  readonly entries: ReadonlyMap<VfsPath, MediaEntry>;
  readonly order: readonly VfsPath[];
  readonly hasMasks: boolean;
  readonly pendingVideos: readonly PendingVideoEntry[];
}

export interface SfmSessionLayer {
  readonly opfsDirectoryName: string | null;
  readonly detectSettingsFingerprint: string;
  readonly settings: SfmSettings;
  readonly uuidToPath: ReadonlyMap<string, VfsPath>;
  readonly pathToUuid: ReadonlyMap<VfsPath, string>;
  readonly baseSnapshot: unknown;
  readonly secondaryModels: readonly SfmSecondaryModelSummary[];
  readonly sensorIdByGroupKey?: ReadonlyMap<string, number>;
  readonly activeComponentIndex?: number;
  readonly activeOutputPrefix?: VfsPath;
  readonly extendable: boolean;
  readonly nonExtendableReason?: string;
}

export function createEmptyMediaLayer(): MediaLayer {
  return {
    entries: new Map(),
    order: [],
    hasMasks: false,
    pendingVideos: [],
  };
}

export function markMediaRegistration(
  layer: MediaLayer,
  registeredPaths: ReadonlySet<VfsPath>,
): MediaLayer {
  let changed = false;
  const entries = new Map<VfsPath, MediaEntry>();
  for (const [path, entry] of layer.entries) {
    const nextStatus: MediaEntry['registrationStatus'] = registeredPaths.has(path)
      ? 'registered'
      : 'unregistered';
    if (entry.registrationStatus !== nextStatus) {
      changed = true;
      entries.set(path, { ...entry, registrationStatus: nextStatus });
    } else {
      entries.set(path, entry);
    }
  }
  return changed ? { ...layer, entries } : layer;
}

export function markMediaDeleted(
  layer: MediaLayer,
  deletedPaths: ReadonlySet<VfsPath>,
): MediaLayer {
  if (deletedPaths.size === 0) return layer;
  let changed = false;
  const entries = new Map<VfsPath, MediaEntry>();
  for (const [path, entry] of layer.entries) {
    if (deletedPaths.has(path) && !entry.deleted) {
      changed = true;
      entries.set(path, { ...entry, deleted: true });
    } else {
      entries.set(path, entry);
    }
  }
  return changed ? { ...layer, entries } : layer;
}

export function setMediaEffectiveCopy(
  layer: MediaLayer,
  path: VfsPath,
  effectivePath: VfsPath,
  effectiveName: string,
  width: number,
  height: number,
  options?: {
    originalOrientation?: number;
    rawExifMetadata?: Record<string, unknown>;
  },
): MediaLayer {
  const existing = layer.entries.get(path);
  if (!existing) return layer;
  const entries = new Map(layer.entries);
  const originalOrientation =
    options?.originalOrientation ?? existing.originalOrientation ?? existing.orientation;
  const rawExifMetadata = options?.rawExifMetadata ?? existing.rawExifMetadata;
  entries.set(path, {
    ...existing,
    effectivePath,
    effectiveName,
    orientation: 1,
    ...(originalOrientation !== undefined ? { originalOrientation } : {}),
    ...(rawExifMetadata !== undefined ? { rawExifMetadata } : {}),
    width,
    height,
  });
  return { ...layer, entries };
}

/**
 * Remove deleted image UUIDs from an SfmSessionLayer so incremental Extend
 * (`seedFromModel`) never resurrects cameras the user deleted.
 */
export function pruneDeletedFromSfmSession(
  session: SfmSessionLayer | null,
  deletedPaths: ReadonlySet<VfsPath>,
): SfmSessionLayer | null {
  if (!session || deletedPaths.size === 0) return session;
  const removedUuids = new Set<string>();
  const uuidToPath = new Map<string, VfsPath>();
  const pathToUuid = new Map<VfsPath, string>();

  for (const [uuid, path] of session.uuidToPath) {
    if (deletedPaths.has(path)) {
      removedUuids.add(uuid);
    } else {
      uuidToPath.set(uuid, path);
      pathToUuid.set(path, uuid);
    }
  }

  if (removedUuids.size === 0) return session;

  let baseSnapshot: unknown = session.baseSnapshot;
  let remainingCameras = uuidToPath.size;
  let hasSurvivingTwoViewPoint = true;
  if (baseSnapshot && typeof baseSnapshot === 'object' && Array.isArray((baseSnapshot as PrunableBaseSnapshot).cameras)) {
    const snap = baseSnapshot as PrunableBaseSnapshot;
    const cameras = (snap.cameras ?? []).filter(cam => !cam.uuid || !removedUuids.has(cam.uuid));
    remainingCameras = cameras.length;
    let points = snap.points;
    if (isPrunablePackedPoints(snap.points)) {
      const prunedPoints = prunePointsByRemovedUuids(snap.points, removedUuids);
      points = prunedPoints;
      hasSurvivingTwoViewPoint = prunedPoints.vcount.length > 0;
    }
    baseSnapshot = { ...snap, cameras, points };
  }

  const stillExtendable = session.extendable && remainingCameras >= 2 && hasSurvivingTwoViewPoint;
  const defaultReason = remainingCameras < 2
    ? 'Fewer than two registered cameras remain after deletion; re-run SfM from scratch.'
    : 'No multi-view sparse points remain after deletion; re-run SfM from scratch.';
  return {
    ...session,
    uuidToPath,
    pathToUuid,
    baseSnapshot,
    extendable: stillExtendable,
    nonExtendableReason: stillExtendable
      ? session.nonExtendableReason
      : (session.nonExtendableReason ?? defaultReason),
  };
}

export function invalidateSfmSessionExtendability(
  session: SfmSessionLayer | null,
  reason: string,
): SfmSessionLayer | null {
  if (!session) return null;
  if (!session.extendable && session.nonExtendableReason === reason) return session;
  return {
    ...session,
    extendable: false,
    nonExtendableReason: reason,
  };
}

export function getActiveMediaEntries(layer: MediaLayer | null): MediaEntry[] {
  if (!layer) return [];
  const result: MediaEntry[] = [];
  for (const path of layer.order) {
    const entry = layer.entries.get(path);
    if (entry && !entry.deleted) {
      result.push(entry);
    }
  }
  return result;
}

export function getUnmatchedActiveMediaEntries(
  reconstruction: Reconstruction,
  mediaLayer: MediaLayer,
): MediaEntry[] {
  const matchedNames = new Set<string>();
  for (const img of reconstruction.images.values()) {
    matchedNames.add(img.name);
  }
  return getActiveMediaEntries(mediaLayer).filter((entry) => {
    if (matchedNames.has(entry.registeredName)) return false;
    if (entry.effectiveName !== undefined && matchedNames.has(entry.effectiveName)) return false;
    return true;
  });
}

/**
 * Resolves the active MediaEntry corresponding to a gallery image ID:
 * - When reconstruction is null: 1..N into getActiveMediaEntries(mediaLayer).
 * - When reconstruction is non-null: negative IDs -(unmatchedIndex + 1) into unmatched active entries.
 */
export function resolveMediaEntryForGalleryId(
  reconstruction: Reconstruction | null,
  mediaLayer: MediaLayer | null,
  imageId: number,
): MediaEntry | null {
  if (!mediaLayer) return null;

  if (!reconstruction) {
    const activeEntries = getActiveMediaEntries(mediaLayer);
    const index = imageId - 1;
    if (index < 0 || index >= activeEntries.length) return null;
    return activeEntries[index];
  }

  if (imageId >= 0) return null;
  const unmatched = getUnmatchedActiveMediaEntries(reconstruction, mediaLayer);
  const unmatchedIndex = -imageId - 1;
  if (unmatchedIndex < 0 || unmatchedIndex >= unmatched.length) return null;
  return unmatched[unmatchedIndex];
}
