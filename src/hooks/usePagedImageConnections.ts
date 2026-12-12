import { useCallback, useSyncExternalStore } from 'react';
import { useReconstructionStore } from '../store/reconstructionStore';
import { useNotificationStore } from '../store/stores/notificationStore';
import type { ImageId, Reconstruction } from '../types/colmap';
import { appLogger } from '../utils/logger';
import { isReconstructionSnapshot, type ReconstructionSnapshot } from '../wasm/reconstructionService';

interface ConnectionResult {
  loading: boolean;
  connections?: ReadonlyMap<ImageId, number>;
}
interface ActiveRow {
  controller: AbortController;
  listeners: Set<() => void>;
  result: ConnectionResult;
}

// Gallery, frustums, match lines and the detail modal may all need the same row.
// Never cache a graph: release each row as soon as its last consumer goes away.
const rows = new WeakMap<ReconstructionSnapshot, Map<ImageId, ActiveRow>>();
const PENDING: ConnectionResult = { loading: true };

async function loadRow(source: ReconstructionSnapshot, imageId: ImageId, row: ActiveRow) {
  const { signal } = row.controller;
  try {
    const connections = await source.imageConnections(imageId, signal);
    if (signal.aborted) return;
    row.result = { loading: false, connections };
  } catch (error) {
    if (signal.aborted) return;
    appLogger.warn('Image connection lookup failed:', error);
    useNotificationStore.getState().addNotification('warning', `Could not load matches for image ${imageId}.`);
    row.result = { loading: false };
  }
  for (const notify of row.listeners) notify();
}

export function usePagedImageConnections(reconstruction: Reconstruction | null, imageId: ImageId | null) {
  const needsRow = imageId !== null && reconstruction?.imageStats.get(imageId)?.covisibleCount === -1
    && reconstruction.observationIntegrity?.status === 'valid' && !reconstruction.connectedImagesIndex.has(imageId);
  const source = useReconstructionStore(({ wasmReconstruction }) =>
    needsRow && isReconstructionSnapshot(wasmReconstruction) && wasmReconstruction.paged
      && wasmReconstruction.reconstruction === reconstruction ? wasmReconstruction : null);

  const subscribe = useCallback((notify: () => void) => {
    if (!source || imageId === null) return () => {};
    let active = rows.get(source);
    if (!active) rows.set(source, active = new Map());
    let row = active.get(imageId);
    if (!row) {
      row = { listeners: new Set(), controller: new AbortController(), result: PENDING };
      active.set(imageId, row);
      void loadRow(source, imageId, row);
    }
    row.listeners.add(notify);
    return () => {
      row.listeners.delete(notify);
      if (row.listeners.size === 0) {
        active.delete(imageId);
        row.controller.abort();
      }
    };
  }, [source, imageId]);
  const read = () => source && imageId !== null ? rows.get(source)?.get(imageId)?.result ?? PENDING : null;
  return useSyncExternalStore(subscribe, read, read);
}
