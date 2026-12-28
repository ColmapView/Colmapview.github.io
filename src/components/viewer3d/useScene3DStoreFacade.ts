import {
  useCameraStore,
  useNotificationStore,
  useReconstructionStore,
  useSplatBackendStore,
  useTransformStore,
  useUIStore,
  type CameraState,
  type NotificationState,
  type SplatBackendState,
  type TransformState,
  type UIState,
} from '../../store';
import { usePointsNode } from '../../nodes';
import type {
  SplatBackendAvailability,
  SplatBackendPreference,
  SplatBackendResolution,
} from '../../utils/splatBackendPolicy';
import type { UrlLoadProgress } from '../../types/manifest';
import type { Reconstruction } from '../../types/colmap';
import type { MediaLayer } from '../../store/core/sceneLayers';
import type { ReconstructionSource } from '../../reconstruction/reconstructionService';
import { shouldHideSceneAutoHideElement } from './scene3dViewModel';
import { isDatasetLoadPendingForSplat, isSplatDownloadPending } from '../../store/stores/reconstructionStore';
import { isSplatLoadingProgressForFile } from '../../utils/splatLoadingProgressPolicy';
import { useSplatFileTransform } from './shared/useTrainingStoreFacade';

interface SceneContentDataFacade {
  reconstruction: Reconstruction | null;
  wasmReconstruction: ReconstructionSource | null;
  splatFile?: File;
  isIdle: UIState['isIdle'];
  autoHideElements: UIState['autoHideElements'];
  showAutoHideEditor: UIState['showAutoHideEditor'];
  viewResetTrigger: UIState['viewResetTrigger'];
  viewDirection: UIState['viewDirection'];
  viewTrigger: UIState['viewTrigger'];
  transform: TransformState['transform'];
  splatTransform: TransformState['splatTransform'];
  requestedSplatBackend: SplatBackendPreference;
  splatBackendAvailability: SplatBackendAvailability;
  splatBackendResolution: SplatBackendResolution;
  splatsVisible: boolean;
  isSplatLoading: boolean;
}

interface SceneContentActionsFacade {
  setSparkBackendAvailable: SplatBackendState['setSparkBackendAvailable'];
  setSparkPreloadFailed: SplatBackendState['setSparkPreloadFailed'];
}

interface SceneContainerDataFacade {
  reconstruction: Reconstruction | null;
  wasmReconstruction: ReconstructionSource | null;
  mediaLayer: MediaLayer | null;
  splatFile?: File;
  backgroundColor: UIState['backgroundColor'];
  showAutoHideEditor: UIState['showAutoHideEditor'];
  requestedSplatBackend: SplatBackendPreference;
  splatBackendAvailability: SplatBackendAvailability;
  splatBackendResolution: SplatBackendResolution;
  splatsVisible: boolean;
  pointsLayerVisible: boolean;
  embedMode: boolean;
  urlLoading: boolean;
  urlProgress: UrlLoadProgress | null;
}

interface SceneContainerActionsFacade {
  addNotification: NotificationState['addNotification'];
  removeNotification: NotificationState['removeNotification'];
  setSelectedImageId: CameraState['setSelectedImageId'];
  setWebGpuBackendState: SplatBackendState['setWebGpuBackendState'];
  setWebGpuMetricState: SplatBackendState['setWebGpuMetricState'];
  dropFailedSplat: (file: File) => void;
  getUrlProgress: () => ReturnType<typeof useReconstructionStore.getState>['urlProgress'];
  setUrlLoading: ReturnType<typeof useReconstructionStore.getState>['setUrlLoading'];
  setUrlProgress: ReturnType<typeof useReconstructionStore.getState>['setUrlProgress'];
  /** A pending dataset load has not handed this splat to its renderer yet. */
  isDatasetLoadPendingForSplat: (file: File) => boolean;
  /** A tile download is pending: the loading state is its own. */
  isSplatDownloadPending: () => boolean;
}

export interface SceneContentStoreFacade {
  data: SceneContentDataFacade;
  actions: SceneContentActionsFacade;
}

export interface SceneContainerStoreFacade {
  data: SceneContainerDataFacade;
  actions: SceneContainerActionsFacade;
}

const getCurrentUrlProgress = () => useReconstructionStore.getState().urlProgress;

export function useSceneContentStoreFacade(): SceneContentStoreFacade {
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const wasmReconstruction = useReconstructionStore((s) => s.wasmReconstruction);
  const splatFile = useReconstructionStore((s) => s.loadedFiles?.splatFile);
  const isIdle = useUIStore((s) => s.isIdle);
  const autoHideElements = useUIStore((s) => s.autoHideElements);
  const showAutoHideEditor = useUIStore((s) => s.showAutoHideEditor);
  const viewResetTrigger = useUIStore((s) => s.viewResetTrigger);
  const viewDirection = useUIStore((s) => s.viewDirection);
  const viewTrigger = useUIStore((s) => s.viewTrigger);
  const transform = useTransformStore((s) => s.transform);
  const splatTransform = useSplatFileTransform(splatFile);
  const requestedSplatBackend = useSplatBackendStore((s) => s.requestedBackend);
  const splatBackendAvailability = useSplatBackendStore((s) => s.availability);
  const splatBackendResolution = useSplatBackendStore((s) => s.resolution);
  const isSplatLoading = useReconstructionStore((s) =>
    isSplatLoadingProgressForFile(s.urlProgress, s.loadedFiles?.splatFile)
  );
  const setSparkBackendAvailable = useSplatBackendStore((s) => s.setSparkBackendAvailable);
  const setSparkPreloadFailed = useSplatBackendStore((s) => s.setSparkPreloadFailed);
  const points = usePointsNode();

  return {
    data: {
      reconstruction,
      wasmReconstruction,
      splatFile,
      isIdle,
      autoHideElements,
      showAutoHideEditor,
      viewResetTrigger,
      viewDirection,
      viewTrigger,
      transform,
      splatTransform,
      requestedSplatBackend,
      splatBackendAvailability,
      splatBackendResolution,
      splatsVisible: points.splatsVisible,
      isSplatLoading,
    },
    actions: {
      setSparkBackendAvailable,
      setSparkPreloadFailed,
    },
  };
}

export function useSceneContainerStoreFacade(): SceneContainerStoreFacade {
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const wasmReconstruction = useReconstructionStore((s) => s.wasmReconstruction);
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);
  const splatFile = useReconstructionStore((s) => s.loadedFiles?.splatFile);
  const backgroundColor = useUIStore((s) => s.backgroundColor);
  const isIdle = useUIStore((s) => s.isIdle);
  const autoHideElements = useUIStore((s) => s.autoHideElements);
  const showAutoHideEditor = useUIStore((s) => s.showAutoHideEditor);
  const embedMode = useUIStore((s) => s.embedMode);
  const addNotification = useNotificationStore((s) => s.addNotification);
  const removeNotification = useNotificationStore((s) => s.removeNotification);
  const setSelectedImageId = useCameraStore((s) => s.setSelectedImageId);
  const requestedSplatBackend = useSplatBackendStore((s) => s.requestedBackend);
  const splatBackendAvailability = useSplatBackendStore((s) => s.availability);
  const splatBackendResolution = useSplatBackendStore((s) => s.resolution);
  const setWebGpuBackendState = useSplatBackendStore((s) => s.setWebGpuBackendState);
  const setWebGpuMetricState = useSplatBackendStore((s) => s.setWebGpuMetricState);
  const dropFailedSplat = useReconstructionStore((s) => s.dropFailedSplat);
  const setUrlLoading = useReconstructionStore((s) => s.setUrlLoading);
  const setUrlProgress = useReconstructionStore((s) => s.setUrlProgress);
  // Reactive copies (the getter above is for effects only): the notice layer
  // has to know whether the DropZone progress overlay is on screen right now.
  const urlLoading = useReconstructionStore((s) => s.urlLoading);
  const urlProgress = useReconstructionStore((s) => s.urlProgress);
  const points = usePointsNode();
  const pointsLayerVisible = !shouldHideSceneAutoHideElement(
    isIdle,
    showAutoHideEditor,
    autoHideElements.points
  );

  return {
    data: {
      reconstruction,
      wasmReconstruction,
      mediaLayer,
      splatFile,
      backgroundColor,
      showAutoHideEditor,
      requestedSplatBackend,
      splatBackendAvailability,
      splatBackendResolution,
      splatsVisible: points.splatsVisible,
      pointsLayerVisible,
      embedMode,
      urlLoading,
      urlProgress,
    },
    actions: {
      addNotification,
      removeNotification,
      setSelectedImageId,
      setWebGpuBackendState,
      setWebGpuMetricState,
      dropFailedSplat,
      getUrlProgress: getCurrentUrlProgress,
      setUrlLoading,
      setUrlProgress,
      isDatasetLoadPendingForSplat,
      isSplatDownloadPending,
    },
  };
}
