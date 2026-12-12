import { isReconstructionSnapshot, type ReconstructionSource } from '../wasm/reconstructionService';

/** Render columns may be just a preview. Never use this total to index them. */
export function getModelPointCount(source: ReconstructionSource): number {
  return isReconstructionSnapshot(source) && source.paged
    ? source.reconstruction.globalStats.totalPoints
    : source.pointCount;
}
