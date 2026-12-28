import {
  applyTransformPreset,
  usePointCloudStore,
  usePointPickingStore,
  useReconstructionStore,
  type ColorMode,
  type PointCloudState,
  type PointPickingState,
} from '../../../store';
import type { ReconstructionSource } from '../../../reconstruction/reconstructionService';

export interface AlignPanelPointCloudSnapshot {
  showPointCloud: boolean;
  colorMode: ColorMode;
}

interface AlignPanelPointPickingFacade {
  pickingMode: PointPickingState['pickingMode'];
  setPickingMode: PointPickingState['setPickingMode'];
}

interface AlignPanelPointCloudFacade {
  /**
   * Read on demand rather than subscribed so point-cloud updates elsewhere in
   * the app do not re-render the Align tab while idle.
   */
  getPointCloudSnapshot: () => AlignPanelPointCloudSnapshot;
  setShowPointCloud: PointCloudState['setShowPointCloud'];
  setColorMode: PointCloudState['setColorMode'];
}

function getPointCloudSnapshot(): AlignPanelPointCloudSnapshot {
  const { showPointCloud, colorMode } = usePointCloudStore.getState();
  return { showPointCloud, colorMode };
}

export interface AlignPanelStoreFacade {
  wasmReconstruction: ReconstructionSource | null;
  pointPicking: AlignPanelPointPickingFacade;
  pointCloud: AlignPanelPointCloudFacade;
  applyTransformPreset: typeof applyTransformPreset;
}

export function useAlignPanelStoreFacade(): AlignPanelStoreFacade {
  const wasmReconstruction = useReconstructionStore((s) => s.wasmReconstruction);

  const pickingMode = usePointPickingStore((s) => s.pickingMode);
  const setPickingMode = usePointPickingStore((s) => s.setPickingMode);

  const setShowPointCloud = usePointCloudStore((s) => s.setShowPointCloud);
  const setColorMode = usePointCloudStore((s) => s.setColorMode);

  return {
    wasmReconstruction,
    pointPicking: {
      pickingMode,
      setPickingMode,
    },
    pointCloud: {
      getPointCloudSnapshot,
      setShowPointCloud,
      setColorMode,
    },
    applyTransformPreset,
  };
}
