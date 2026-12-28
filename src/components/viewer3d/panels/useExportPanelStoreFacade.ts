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
  type ReconstructionOrigin,
  type TransformState,
} from '../../../store';
import { getSplatFileTransform } from '../../../store/core/trainedSplat';
import type {
  MediaLayer,
  SfmSessionLayer,
} from '../../../store/core/sceneLayers';
import type { LoadedFiles, Reconstruction } from '../../../types/colmap';
import type { VfsPath, WritableVfsOverlay } from '../../../vfs/types';
import type { ReconstructionSource } from '../../../reconstruction/reconstructionService';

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
  getSceneOverlay: () => WritableVfsOverlay | undefined;
  getReconstructionOrigin: () => ReconstructionOrigin | null;
  getMediaLayer: () => MediaLayer | null;
  getSfmActiveOutputPrefix: () => VfsPath | undefined;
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

const getLiveReconstruction = (): ExportPanelLiveReconstruction => {
  const liveStore = useReconstructionStore.getState();
  return {
    reconstruction: liveStore.reconstruction,
    wasmReconstruction: liveStore.wasmReconstruction,
  };
};
const getSceneOverlay = () => useReconstructionStore.getState().sceneVfs?.overlay ?? undefined;
const getReconstructionOrigin = () => useReconstructionStore.getState().reconstructionOrigin;
const getMediaLayer = () => useReconstructionStore.getState().mediaLayer;
const getSfmActiveOutputPrefix = () => useReconstructionStore.getState().sfmSessionLayer?.activeOutputPrefix;
const getTransform = () => useTransformStore.getState().transform;
const getSplatTransform = () =>
  getSplatFileTransform(
    useReconstructionStore.getState().loadedFiles?.splatFile,
    useTransformStore.getState().splatTransform,
  );
const getPendingDeletionCount = () => useDeletionStore.getState().pendingDeletions.size;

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
      getLiveReconstruction,
      getSceneOverlay,
      getReconstructionOrigin,
      getMediaLayer,
      getSfmActiveOutputPrefix,
    },
    transform: {
      getTransform,
      getSplatTransform,
    },
    deletion: {
      pendingDeletions,
      getPendingDeletionCount,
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
