import type { MaskRole } from '../dataset/importers/types';
import type { SfmSecondaryModelSummary, SfmSettings } from '../sfm/types';
import type { Reconstruction, SplatFileSource } from '../types/colmap';
import type { VfsPath } from '../vfs/types';
import type { ReconstructionSource } from '../wasm/reconstructionService';

export interface MediaMaskBinding {
  readonly path?: VfsPath;
  readonly kind: 'file' | 'alpha';
  readonly role: MaskRole;
  readonly invert: boolean;
  readonly normalization?: 'binary-luminance';
}

export interface MediaExifSummary {
  readonly focalLengthMm?: number;
  readonly focalLength35mm?: number;
  readonly make?: string;
  readonly model?: string;
  readonly gps?: {
    readonly lat: number;
    readonly lon: number;
    readonly alt?: number;
  };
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
  readonly exif?: MediaExifSummary;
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

export interface SparseLayer {
  readonly reconstruction: Reconstruction;
  readonly source: ReconstructionSource | null;
  readonly origin: 'imported' | 'websfm';
}

export interface Derived3DLayer {
  readonly splatFile?: File;
  readonly splatFiles?: readonly File[];
  readonly splatFileSources?: readonly SplatFileSource[];
  readonly staleDueToSfmRerun?: boolean;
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

interface PrunablePackedPoints {
  readonly pos: Float64Array;
  readonly col: Uint8Array | null;
  readonly colorMask: Uint8Array | null;
  readonly viewUuids: readonly string[];
  readonly vcount: Uint32Array;
  readonly vcam: Uint32Array;
  readonly vkp: Uint32Array;
  readonly vx: Float32Array | null;
  readonly vy: Float32Array | null;
}

interface PrunableBaseSnapshot {
  cameras?: ReadonlyArray<{ uuid?: string }>;
  points?: unknown;
  [key: string]: unknown;
}

function isPrunablePackedPoints(value: unknown): value is PrunablePackedPoints {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<PrunablePackedPoints>;
  return (
    p.pos instanceof Float64Array &&
    Array.isArray(p.viewUuids) &&
    p.vcount instanceof Uint32Array &&
    p.vcam instanceof Uint32Array &&
    p.vkp instanceof Uint32Array
  );
}

function prunePointsByRemovedUuids(
  points: PrunablePackedPoints,
  removedUuids: ReadonlySet<string>,
): PrunablePackedPoints {
  const newViewUuids: string[] = [];
  const camRemap = new Int32Array(points.viewUuids.length);
  for (let i = 0; i < points.viewUuids.length; i++) {
    const u = points.viewUuids[i];
    if (removedUuids.has(u)) {
      camRemap[i] = -1;
    } else {
      camRemap[i] = newViewUuids.length;
      newViewUuids.push(u);
    }
  }

  const numPts = points.vcount.length;
  const hasCol = points.col !== null && points.col.length >= numPts * 3;
  const hasColorMask = points.colorMask !== null && points.colorMask.length >= numPts;
  const hasVx = points.vx !== null;
  const hasVy = points.vy !== null;

  // Pass 1: count surviving points and view entries without boxed number[] accumulators.
  let keptPoints = 0;
  let keptViewsTotal = 0;
  let slot = 0;
  for (let i = 0; i < numPts; i++) {
    const count = points.vcount[i];
    const startSlot = slot;
    slot += count;

    let keptViews = 0;
    for (let v = 0; v < count; v++) {
      const oldCam = points.vcam[startSlot + v];
      if (oldCam < camRemap.length && camRemap[oldCam] >= 0) {
        keptViews++;
      }
    }
    if (keptViews < 2) continue;
    keptPoints++;
    keptViewsTotal += keptViews;
  }

  const outPos = new Float64Array(keptPoints * 3);
  const outCol = hasCol ? new Uint8Array(keptPoints * 3) : null;
  const outColorMask = hasColorMask ? new Uint8Array(keptPoints) : null;
  const outVcount = new Uint32Array(keptPoints);
  const outVcam = new Uint32Array(keptViewsTotal);
  const outVkp = new Uint32Array(keptViewsTotal);
  const outVx = hasVx ? new Float32Array(keptViewsTotal) : null;
  const outVy = hasVy ? new Float32Array(keptViewsTotal) : null;

  // Pass 2: populate exact-sized TypedArrays directly.
  let outPt = 0;
  let outView = 0;
  slot = 0;
  for (let i = 0; i < numPts; i++) {
    const count = points.vcount[i];
    const startSlot = slot;
    slot += count;

    let keptViews = 0;
    for (let v = 0; v < count; v++) {
      const oldCam = points.vcam[startSlot + v];
      if (oldCam < camRemap.length && camRemap[oldCam] >= 0) {
        keptViews++;
      }
    }
    if (keptViews < 2) continue;

    const srcBase = i * 3;
    const dstBase = outPt * 3;
    outPos[dstBase] = points.pos[srcBase];
    outPos[dstBase + 1] = points.pos[srcBase + 1];
    outPos[dstBase + 2] = points.pos[srcBase + 2];
    if (outCol) {
      outCol[dstBase] = points.col![srcBase];
      outCol[dstBase + 1] = points.col![srcBase + 1];
      outCol[dstBase + 2] = points.col![srcBase + 2];
    }
    if (outColorMask) {
      outColorMask[outPt] = points.colorMask![i];
    }
    outVcount[outPt] = keptViews;
    outPt++;

    for (let v = 0; v < count; v++) {
      const s = startSlot + v;
      const oldCam = points.vcam[s];
      const newCam = oldCam < camRemap.length ? camRemap[oldCam] : -1;
      if (newCam < 0) continue;
      outVcam[outView] = newCam;
      outVkp[outView] = points.vkp[s];
      if (outVx) outVx[outView] = points.vx![s];
      if (outVy) outVy[outView] = points.vy![s];
      outView++;
    }
  }

  return {
    pos: outPos,
    col: outCol,
    colorMask: outColorMask,
    viewUuids: newViewUuids,
    vcount: outVcount,
    vcam: outVcam,
    vkp: outVkp,
    vx: outVx,
    vy: outVy,
  };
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
