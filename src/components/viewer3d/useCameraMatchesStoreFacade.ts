import { selectPagedSnapshot, useReconstructionStore } from '../../store';
import type { Reconstruction } from '../../types/colmap';
import type { ReconstructionSnapshot } from '../../wasm/reconstructionService';

export interface CameraMatchesStoreFacade {
  reconstruction: Reconstruction | null;
  pagedSnapshot: ReconstructionSnapshot | null;
}

export function useCameraMatchesStoreFacade(): CameraMatchesStoreFacade {
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const pagedSnapshot = useReconstructionStore(selectPagedSnapshot);

  return { reconstruction, pagedSnapshot };
}
