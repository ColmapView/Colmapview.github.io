import {
  applyDeletionsToData,
  confirmCloseScene,
  confirmReload,
  resetSession,
  useDeletionStore,
  useNotificationStore,
  useReconstructionStore,
  useTransformStore,
  type DeletionState,
  type NotificationState,
  type TransformState,
} from '../../../store';
import { getSplatFileTransform } from '../../../store/trainedSplat';
import type { MediaLayer, SfmSessionLayer } from '../../../store/sceneLayers';
import type { LoadedFiles, Reconstruction } from '../../../types/colmap';
import type { ReconstructionSource } from '../../../wasm/reconstructionService';

interface ExportPanelLiveReconstruction {
  reconstruction: Reconstruction | null;
  wasmReconstruction: ReconstructionSource | null;
}

interface ExportPanelDataFacade {
  reconstruction: Reconstruction | null;
  loadedFiles: LoadedFiles | null;
  droppedFiles: Map<string, File> | null;
  mediaLayer: MediaLayer | null;
  sfmSessionLayer: SfmSessionLayer | null;
  getLiveReconstruction: () => ExportPanelLiveReconstruction;
}

interface ExportPanelTransformFacade {
  getTransform: () => TransformState['transform'];
  getSplatTransform: () => TransformState['splatTransform'];
}

interface ExportPanelDeletionFacade {
  pendingDeletions: DeletionState['pendingDeletions'];
  getPendingDeletionCount: () => number;
  applyDeletionsToData: typeof applyDeletionsToData;
}

interface ExportPanelActionsFacade {
  addNotification: NotificationState['addNotification'];
  confirmCloseScene: typeof confirmCloseScene;
  confirmReload: typeof confirmReload;
  resetSession: typeof resetSession;
}

export interface ExportPanelStoreFacade {
  data: ExportPanelDataFacade;
  transform: ExportPanelTransformFacade;
  deletion: ExportPanelDeletionFacade;
  actions: ExportPanelActionsFacade;
}

export function useExportPanelStoreFacade(): ExportPanelStoreFacade {
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const loadedFiles = useReconstructionStore((s) => s.loadedFiles);
  const droppedFiles = useReconstructionStore((s) => s.droppedFiles);
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);
  const sfmSessionLayer = useReconstructionStore((s) => s.sfmSessionLayer);
  const pendingDeletions = useDeletionStore((s) => s.pendingDeletions);
  const addNotification = useNotificationStore((s) => s.addNotification);

  return {
    data: {
      reconstruction,
      loadedFiles,
      droppedFiles,
      mediaLayer,
      sfmSessionLayer,
      getLiveReconstruction: () => {
        const liveStore = useReconstructionStore.getState();
        return {
          reconstruction: liveStore.reconstruction,
          wasmReconstruction: liveStore.wasmReconstruction,
        };
      },
    },
    transform: {
      getTransform: () => useTransformStore.getState().transform,
      getSplatTransform: () => getSplatFileTransform(
        useReconstructionStore.getState().loadedFiles?.splatFile,
        useTransformStore.getState().splatTransform,
      ),
    },
    deletion: {
      pendingDeletions,
      getPendingDeletionCount: () => useDeletionStore.getState().pendingDeletions.size,
      applyDeletionsToData,
    },
    actions: {
      addNotification,
      confirmCloseScene,
      confirmReload,
      resetSession,
    },
  };
}
