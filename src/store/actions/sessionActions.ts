/**
 * Session Actions
 *
 * Coordinates cross-store operations for session lifecycle management.
 * These actions provide clean reset and deselection patterns across multiple stores.
 */

import { clearAllCaches } from '../../cache/index.js';
import { isTrainedSplatFile, useReconstructionStore } from '../reconstructionStore.js';
import { getActiveMediaEntries } from '../sceneLayers.js';
import { useUIStore } from '../stores/uiStore.js';
import { useCameraStore } from '../stores/cameraStore.js';
import { useTransformStore, type TransformState } from '../stores/transformStore.js';
import { usePointPickingStore } from '../stores/pointPickingStore.js';
import { useDeletionStore } from '../stores/deletionStore.js';
import { useImageMetricsStore } from '../stores/imageMetricsStore.js';
import { useExportStore } from '../stores/exportStore.js';
import { createIdentityEuler, isSameEuler } from '../../utils/sim3dTransforms.js';
import { requestConfirmation } from '../../utils/confirmation.js';
import { resolveDatasetViewerSettings } from '../../utils/datasetViewerSettings.js';

/** The scene and splat alignment that Reload re-applies. */
type ReloadBaseline = Pick<TransformState, 'transform' | 'splatTransform'>;

/**
 * Reloading discards both pending changes and committed in-memory edits. An alignment is lost only
 * where it differs from what Reload re-applies; callers without a baseline (tests) get identity.
 */
export function hasUnsavedReloadState(
  baseline: ReloadBaseline = { transform: createIdentityEuler(), splatTransform: createIdentityEuler() },
): boolean {
  const reconstructionState = useReconstructionStore.getState();
  if (reconstructionState.reconstructionEditRevision > 0) return true;
  if (reconstructionState.sfmSessionLayer !== null) return true;
  if (reconstructionState.mediaLayer && getActiveMediaEntries(reconstructionState.mediaLayer).some(e => e.sourceKind === 'video-frame')) {
    return true;
  }
  if (
    reconstructionState.sceneVfs?.mounts.some(
      m => m.mount.id.startsWith('added-') || m.mount.id.startsWith('masks-'),
    )
  ) {
    return true;
  }
  if (reconstructionState.loadedFiles?.splatFile && isTrainedSplatFile(reconstructionState.loadedFiles.splatFile)) {
    return true;
  }
  const { transform, splatTransform } = useTransformStore.getState();
  if (!isSameEuler(transform, baseline.transform)) return true;
  if (!isSameEuler(splatTransform, baseline.splatTransform)) return true;
  const pending = useDeletionStore.getState().pendingDeletions;
  if (pending && pending.size > 0) return true;
  return false;
}

/**
 * Read from Reload's own inputs when asked, never recorded as settings are applied: merges and
 * settings-only imports apply settings that Reload does not bring back.
 */
async function getReloadBaseline(): Promise<ReloadBaseline> {
  const { droppedFiles, getBoundSourceViewerState } = useReconstructionStore.getState();
  // Reload hands the load these files and the settings retained beside exactly them (a URL dataset's).
  const saved = droppedFiles && await resolveDatasetViewerSettings(droppedFiles, getBoundSourceViewerState(droppedFiles));
  // Files replaced during the read make that reading another dataset's: fall back to identity.
  const current = useReconstructionStore.getState().droppedFiles === droppedFiles ? saved : null;
  return {
    transform: current?.config.transform ?? createIdentityEuler(),
    splatTransform: current?.config.splat?.transform ?? createIdentityEuler(),
  };
}

function collectUnsavedExtrasClause(): string {
  const { sfmSessionLayer, mediaLayer, loadedFiles } = useReconstructionStore.getState();
  const extras: string[] = [];
  if (sfmSessionLayer !== null) extras.push('SfM results');
  if (mediaLayer && getActiveMediaEntries(mediaLayer).some(e => e.sourceKind === 'video-frame')) {
    extras.push('extracted video frames');
  }
  if (loadedFiles?.splatFile && isTrainedSplatFile(loadedFiles.splatFile)) {
    extras.push('trained splats');
  }
  return extras.length > 0 ? `, ${extras.join(', ')},` : '';
}

/**
 * Prompt the user before a destructive reload. Returns true if the caller
 * should proceed. Skips the prompt when there's nothing to lose.
 */
export async function confirmReload(): Promise<boolean> {
  if (!hasUnsavedReloadState(await getReloadBaseline())) return true;
  const extrasClause = collectUnsavedExtrasClause();
  return requestConfirmation({
    title: 'Reload data?',
    message: `Reloading re-reads the dataset: transforms, camera conversions${extrasClause} and pending or applied image deletions `
      + 'are discarded, and any settings saved with the dataset (alignment, view and display) are applied again.',
    confirmLabel: 'Reload',
    tone: 'danger',
  });
}

/**
 * Prompt the user before closing the scene. Returns true if the caller
 * should proceed. Skips the prompt when there's nothing to lose.
 */
export async function confirmCloseScene(): Promise<boolean> {
  if (!hasUnsavedReloadState(await getReloadBaseline())) return true;
  const extrasClause = collectUnsavedExtrasClause();
  return requestConfirmation({
    title: 'Close scene?',
    message: `Closing the scene discards unsaved transforms, camera conversions${extrasClause} and pending or applied image deletions, and returns to the landing screen.`,
    confirmLabel: 'Close scene',
    tone: 'danger',
  });
}

/**
 * Reset the entire session to initial state.
 * Clears reconstruction, caches, selections, and view state.
 */
export function resetSession(): void {
  // Clear all caches (including ZIP)
  clearAllCaches();

  // Clear reconstruction store
  useReconstructionStore.getState().clear();
  useImageMetricsStore.getState().clearSplatPsnr();
  useExportStore.getState().setGifBlobUrl(null);

  // Reset transform state
  const transformStore = useTransformStore.getState();
  transformStore.resetTransform();
  transformStore.resetSplatTransform();

  // Reset point picking state
  usePointPickingStore.getState().reset();
  useDeletionStore.getState().clearPendingDeletions();

  // Clear camera selections and navigation history
  const cameraStore = useCameraStore.getState();
  cameraStore.setSelectedImageId(null);
  cameraStore.clearFlyTo();
  cameraStore.clearNavigationHistory();
  cameraStore.clearFlyToViewState();

  // Close any open modals
  const uiStore = useUIStore.getState();
  uiStore.closeImageDetail();
  uiStore.closeContextMenu();
  uiStore.closeContextMenuEditor();

  // Reset view
  uiStore.resetView();
}
