/**
 * Deletion Actions
 *
 * Coordinates cross-store operations for image deletion management.
 * These actions replace direct cross-store access with explicit coordination.
 *
 * Architecture:
 * - Pure record filtering lives in utils/filterReconstruction
 * - Store actions (applyDeletionsToData) for UI coordination
 */

import { filterReconstructionByImageIds } from '../../utils/filterReconstruction';
import { useReconstructionStore } from '../reconstructionStore.js';
import { markMediaDeleted, pruneDeletedFromSfmSession, resolveMediaEntryForGalleryId } from '../sceneLayers.js';
import { useUIStore } from '../stores/uiStore.js';
import { useCameraStore } from '../stores/cameraStore.js';
import { useDeletionStore } from '../stores/deletionStore.js';
import { useFloorPlaneStore } from '../stores/floorPlaneStore.js';
import { removeZipMaskCacheEntries } from '../../utils/zipImageFiles.js';
import { evictVfsMediaEntries } from '../../dataset/vfsMediaAdapter.js';
import { isReconstructionSnapshot } from '../../wasm/reconstructionService';
import { useNotificationStore } from '../stores/notificationStore';
import type { Reconstruction } from '../../types/colmap';
import type { VfsPath } from '../../vfs/types';

/**
 * Store action: Apply pending deletions to the reconstruction data permanently.
 * This coordinates across stores and clears pending deletions.
 *
 * @returns true if deletions were applied, false if no reconstruction or no pending deletions
 */
/**
 * Remove an unposed or unregistered media entry directly from the active MediaLayer
 * and prune it from any active SfmSessionLayer.
 */
export function removeMediaEntryByPath(path: VfsPath): boolean {
  const reconstructionStore = useReconstructionStore.getState();
  const { mediaLayer, sfmSessionLayer } = reconstructionStore;
  if (!mediaLayer) return false;
  const entry = mediaLayer.entries.get(path);
  if (!entry || entry.deleted) return false;

  const deletedPaths = new Set<VfsPath>([path]);
  const nextMediaLayer = markMediaDeleted(mediaLayer, deletedPaths);
  const nextSession = pruneDeletedFromSfmSession(sfmSessionLayer, deletedPaths);

  useReconstructionStore.setState({
    mediaLayer: nextMediaLayer,
    sfmSessionLayer: nextSession,
  });

  const uiStore = useUIStore.getState();
  const cameraStore = useCameraStore.getState();
  const targetNames = [entry.registeredName, entry.effectiveName].filter(
    (name): name is string => name !== undefined,
  );
  if (targetNames.length > 0) {
    removeZipMaskCacheEntries(targetNames);
  }
  const evictTargets: string[] = [path, ...targetNames];
  if (entry.effectivePath) {
    evictTargets.push(entry.effectivePath);
  }
  if (entry.mask?.path) {
    evictTargets.push(entry.mask.path);
  }
  evictVfsMediaEntries(evictTargets);

  if (uiStore.imageDetailId !== null) {
    const active = resolveMediaEntryForGalleryId(
      reconstructionStore.reconstruction,
      mediaLayer,
      uiStore.imageDetailId,
    );
    if (active?.path === path) {
      uiStore.closeImageDetail();
    }
  }
  if (cameraStore.selectedImageId !== null) {
    const selected = resolveMediaEntryForGalleryId(
      reconstructionStore.reconstruction,
      mediaLayer,
      cameraStore.selectedImageId,
    );
    if (selected?.path === path) {
      cameraStore.setSelectedImageId(null);
    }
  }
  return true;
}

export function applyDeletionsToData(): boolean | Promise<boolean> {
  const reconstructionStore = useReconstructionStore.getState();
  const { reconstruction, wasmReconstruction, mediaLayer, sfmSessionLayer } = reconstructionStore;
  if (!reconstruction) return false;

  const deletionStore = useDeletionStore.getState();
  const { pendingDeletions } = deletionStore;
  if (pendingDeletions.size === 0) return false;

  // Partition registered COLMAP IDs (>= 0) from synthetic unregistered gallery IDs (< 0).
  // Never pass negative IDs into WASM deleteImages() (protocol rejects value < 0).
  const registeredIds = new Set<number>();
  const syntheticIds: number[] = [];
  const syntheticPaths = new Set<VfsPath>();
  for (const id of pendingDeletions) {
    if (id < 0) {
      syntheticIds.push(id);
      const entry = resolveMediaEntryForGalleryId(reconstruction, mediaLayer, id);
      if (entry) syntheticPaths.add(entry.path);
    } else {
      registeredIds.add(id);
    }
  }

  const applySyntheticRemovals = () => {
    if (syntheticPaths.size > 0 && mediaLayer) {
      const evictTargets: string[] = [];
      for (const path of syntheticPaths) {
        evictTargets.push(path);
        const entry = mediaLayer.entries.get(path);
        if (!entry) continue;
        evictTargets.push(entry.registeredName);
        if (entry.effectiveName) evictTargets.push(entry.effectiveName);
        if (entry.effectivePath) evictTargets.push(entry.effectivePath);
        if (entry.mask?.path) evictTargets.push(entry.mask.path);
      }
      evictVfsMediaEntries(evictTargets);
      const latest = useReconstructionStore.getState();
      useReconstructionStore.setState({
        mediaLayer: latest.mediaLayer ? markMediaDeleted(latest.mediaLayer, syntheticPaths) : null,
        sfmSessionLayer: pruneDeletedFromSfmSession(latest.sfmSessionLayer ?? sfmSessionLayer, syntheticPaths),
      });
    }
    if (syntheticIds.length > 0) {
      deletionStore.unmarkBulkDeletion(syntheticIds);
      const cameraStore = useCameraStore.getState();
      if (cameraStore.selectedImageId !== null && syntheticIds.includes(cameraStore.selectedImageId)) {
        cameraStore.setSelectedImageId(null);
      }
      const uiStore = useUIStore.getState();
      if (uiStore.imageDetailId !== null && syntheticIds.includes(uiStore.imageDetailId)) {
        uiStore.closeImageDetail();
      }
    }
  };

  if (registeredIds.size === 0) {
    applySyntheticRemovals();
    return syntheticIds.length > 0;
  }

  if (isReconstructionSnapshot(wasmReconstruction)) {
    return wasmReconstruction.deleteImages([...registeredIds]).then(snapshot => {
      if (useReconstructionStore.getState().wasmReconstruction !== wasmReconstruction) return false;
      applySyntheticRemovals();
      reconstructionStore.setWasmReconstruction(snapshot);
      finishDeletions(reconstruction, snapshot.reconstruction, registeredIds);
      return true;
    }).catch(error => {
      if (useReconstructionStore.getState().wasmReconstruction === wasmReconstruction) {
        useNotificationStore.getState().addNotification('warning', `Deletion failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      return false;
    });
  }

  // In WASM mode reconstruction.points3D is empty — build it from WASM so
  // filterReconstructionByImageIds can strip track elements referencing
  // deleted images. Otherwise the exported points3D.bin would keep those
  // dangling track refs and pycolmap would IndexError on load.
  const sourceReconstruction =
    reconstruction.points3D && reconstruction.points3D.size > 0
      ? reconstruction
      : wasmReconstruction?.hasPoints()
        ? { ...reconstruction, points3D: wasmReconstruction.buildPoints3DMap() }
        : reconstruction;

  // Filter JS reconstruction data (images, cameras, stats, matches, imageToPoint3DIds).
  // WASM is kept alive — point positions/colors/errors are unchanged by image deletion.
  const newReconstruction = filterReconstructionByImageIds(sourceReconstruction, registeredIds);
  if (!newReconstruction) return false;

  applySyntheticRemovals();
  finishDeletions(reconstruction, newReconstruction, registeredIds);
  return true;
}

function finishDeletions(reconstruction: Reconstruction, newReconstruction: Reconstruction, pendingDeletions: Set<number>): void {
  const reconstructionStore = useReconstructionStore.getState();
  const deletionStore = useDeletionStore.getState();

  // Clear floor plane distances (stale after index changes)
  useFloorPlaneStore.getState().setPointDistances(null);

  // Clean up mask cache entries for deleted images
  const deletedImageNames = Array.from(pendingDeletions)
    .map(id => reconstruction.images.get(id)?.name)
    .filter((name): name is string => name !== undefined);
  removeZipMaskCacheEntries(deletedImageNames);
  const evictTargets = [...deletedImageNames];
  if (reconstructionStore.mediaLayer) {
    const deletedSet = new Set(deletedImageNames);
    for (const [path, entry] of reconstructionStore.mediaLayer.entries) {
      if (
        deletedSet.has(path)
        || deletedSet.has(entry.registeredName)
        || (entry.effectiveName !== undefined && deletedSet.has(entry.effectiveName))
      ) {
        evictTargets.push(path);
        if (entry.effectivePath) evictTargets.push(entry.effectivePath);
        if (entry.mask?.path) evictTargets.push(entry.mask.path);
      }
    }
  }
  if (evictTargets.length > 0) {
    evictVfsMediaEntries(evictTargets);
  }
  reconstructionStore.markDeletedMediaPaths(deletedImageNames);

  // Update reconstruction
  reconstructionStore.setReconstruction(newReconstruction, { edited: true });

  // Clear pending deletions
  // Preserve any new marks added while an asynchronous worker edit was running.
  deletionStore.unmarkBulkDeletion([...pendingDeletions]);

  // Clear selection if the selected image was deleted
  const cameraStore = useCameraStore.getState();
  if (cameraStore.selectedImageId !== null && pendingDeletions.has(cameraStore.selectedImageId)) {
    cameraStore.setSelectedImageId(null);
  }

  // Close image detail modal if viewing a deleted image
  const uiStore = useUIStore.getState();
  if (uiStore.imageDetailId !== null && pendingDeletions.has(uiStore.imageDetailId)) {
    uiStore.closeImageDetail();
  }

  // Clear matched image if it was deleted
  if (uiStore.matchedImageId !== null && pendingDeletions.has(uiStore.matchedImageId)) {
    uiStore.setMatchedImageId(null);
  }

}

/**
 * Reset pending deletions and cleanup any related state.
 * Clears all pending deletions without applying them.
 */
export function resetDeletionsWithCleanup(): void {
  // Clear pending deletions
  useDeletionStore.getState().clearPendingDeletions();
}

/**
 * Check if there are any pending deletions.
 */
export function hasPendingDeletions(): boolean {
  return useDeletionStore.getState().pendingDeletions.size > 0;
}

/**
 * Get the count of pending deletions.
 */
export function getPendingDeletionCount(): number {
  return useDeletionStore.getState().pendingDeletions.size;
}

/**
 * Get the set of pending deletion IDs.
 */
export function getPendingDeletions(): Set<number> {
  return useDeletionStore.getState().pendingDeletions;
}
