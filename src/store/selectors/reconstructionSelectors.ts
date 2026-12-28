import {
  selectCameraCount,
  selectPagedSnapshot,
  useReconstructionStore,
  type ReconstructionState,
} from '../stores/reconstructionStore';
import { getActiveMediaEntries } from '../core/sceneLayers';
import { usePointPickingStore, type PointPickingMode } from '../stores/pointPickingStore';
import type { Reconstruction } from '../../types/colmap';
import type { ReconstructionSnapshot } from '../../reconstruction/reconstructionService';

export function getLiveReconstructionState(): ReconstructionState {
  return useReconstructionStore.getState();
}

export function subscribeReconstructionState(
  listener: (state: ReconstructionState, prevState: ReconstructionState) => void,
): () => void {
  return useReconstructionStore.subscribe(listener);
}

export function useReconstructionModel(): Reconstruction | null {
  return useReconstructionStore((s) => s.reconstruction);
}

export function useMultiCamera(): boolean {
  return useReconstructionStore(selectCameraCount) > 1;
}

export interface CameraMatchesSource {
  reconstruction: Reconstruction | null;
  pagedSnapshot: ReconstructionSnapshot | null;
}

export function useCameraMatchesSource(): CameraMatchesSource {
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const pagedSnapshot = useReconstructionStore(selectPagedSnapshot);
  return { reconstruction, pagedSnapshot };
}

export interface PickingCursorState {
  pickingMode: PointPickingMode;
  selectedPointsLength: number;
}

export function usePickingCursorState(): PickingCursorState {
  const pickingMode = usePointPickingStore((s) => s.pickingMode);
  const selectedPointsLength = usePointPickingStore((s) => s.selectedPoints.length);
  return { pickingMode, selectedPointsLength };
}

export interface CacheStatsSource {
  reconstruction: Reconstruction | null;
  hasSplatFile: boolean;
  hasMediaLayer: boolean;
  unposedPhotoCount: number;
}

export function useCacheStatsSource(): CacheStatsSource {
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const hasSplatFile = useReconstructionStore((s) => Boolean(s.loadedFiles?.splatFile));
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);
  const hasMediaLayer = Boolean(mediaLayer);
  const unposedPhotoCount = !reconstruction && mediaLayer ? getActiveMediaEntries(mediaLayer).length : 0;
  return { reconstruction, hasSplatFile, hasMediaLayer, unposedPhotoCount };
}
