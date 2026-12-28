import { useDataset, type DatasetManager } from '../../dataset';
import {
  useImageMetricsStore,
  useNotificationStore,
  useReconstructionStore,
  useSplatBackendStore,
  useTransformStore,
  type ImageMetricsState,
  type NotificationState,
} from '../../store';
import type {
  SplatBackendResolution,
  SplatMetricCapability,
} from '../../utils/splatBackendPolicy';
import type { Reconstruction } from '../../types/colmap';
import type { Sim3dEuler } from '../../types/sim3d';
import { useSplatFileTransform } from './shared/useTrainingStoreFacade';

import type { SplatPsnrDatasetIdentity } from '../../splat/metrics/splatPsnrTask';
export type { SplatPsnrDatasetIdentity } from '../../splat/metrics/splatPsnrTask';

interface SplatPsnrEvaluatorDataFacade {
  reconstruction: Reconstruction | null;
  dataset: DatasetManager;
  datasetIdentity: SplatPsnrDatasetIdentity;
  splatFile?: File;
  splatPsnrFrameReady: boolean;
  splatPsnrComputeRequest: ImageMetricsState['splatPsnrComputeRequest'];
  splatBackendResolution: SplatBackendResolution;
  splatMetricCapability: SplatMetricCapability;
  transform: Sim3dEuler;
  splatTransform: Sim3dEuler;
}

interface SplatPsnrEvaluatorActionsFacade {
  setWebGpuMetricState: ReturnType<typeof useSplatBackendStore.getState>['setWebGpuMetricState'];
  setSplatPsnrFrameReady: ImageMetricsState['setSplatPsnrFrameReady'];
  setSplatPsnrPending: ImageMetricsState['setSplatPsnrPending'];
  setSplatPsnrComputingImage: ImageMetricsState['setSplatPsnrComputingImage'];
  setSplatPsnrMetric: ImageMetricsState['setSplatPsnrMetric'];
  setSplatPsnrMetrics: ImageMetricsState['setSplatPsnrMetrics'];
  setSplatPsnrImageError: ImageMetricsState['setSplatPsnrImageError'];
  requestSplatPsnrCompute: ImageMetricsState['requestSplatPsnrCompute'];
  finishSplatPsnrCompute: ImageMetricsState['finishSplatPsnrCompute'];
  addNotification: NotificationState['addNotification'];
}

export interface SplatPsnrEvaluatorStoreFacade {
  data: SplatPsnrEvaluatorDataFacade;
  actions: SplatPsnrEvaluatorActionsFacade;
}

export function useSplatPsnrEvaluatorStoreFacade(): SplatPsnrEvaluatorStoreFacade {
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const sceneGeneration = useReconstructionStore((s) => s.sceneGeneration);
  const sourceType = useReconstructionStore((s) => s.sourceType);
  const imageUrlBase = useReconstructionStore((s) => s.imageUrlBase);
  const maskUrlBase = useReconstructionStore((s) => s.maskUrlBase);
  const imageNameToUrl = useReconstructionStore((s) => s.imageNameToUrl);
  const loadedFiles = useReconstructionStore((s) => s.loadedFiles);
  const sceneVfs = useReconstructionStore((s) => s.sceneVfs);
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);
  const splatFile = useReconstructionStore((s) => s.loadedFiles?.splatFile);
  const dataset = useDataset();
  const transform = useTransformStore((s) => s.transform);
  const splatTransform = useSplatFileTransform(splatFile);
  const splatBackendResolution = useSplatBackendStore((s) => s.resolution);
  const splatMetricCapability = useSplatBackendStore((s) => s.metricCapability);
  const setWebGpuMetricState = useSplatBackendStore((s) => s.setWebGpuMetricState);
  const splatPsnrFrameReady = useImageMetricsStore((s) => s.splatPsnrFrameReady);
  const splatPsnrComputeRequest = useImageMetricsStore((s) => s.splatPsnrComputeRequest);
  const setSplatPsnrFrameReady = useImageMetricsStore((s) => s.setSplatPsnrFrameReady);
  const setSplatPsnrPending = useImageMetricsStore((s) => s.setSplatPsnrPending);
  const setSplatPsnrComputingImage = useImageMetricsStore((s) => s.setSplatPsnrComputingImage);
  const setSplatPsnrMetric = useImageMetricsStore((s) => s.setSplatPsnrMetric);
  const setSplatPsnrMetrics = useImageMetricsStore((s) => s.setSplatPsnrMetrics);
  const setSplatPsnrImageError = useImageMetricsStore((s) => s.setSplatPsnrImageError);
  const requestSplatPsnrCompute = useImageMetricsStore((s) => s.requestSplatPsnrCompute);
  const finishSplatPsnrCompute = useImageMetricsStore((s) => s.finishSplatPsnrCompute);
  const addNotification = useNotificationStore((s) => s.addNotification);

  return {
    data: {
      reconstruction,
      dataset,
      datasetIdentity: {
        sceneGeneration,
        sourceType,
        imageUrlBase,
        maskUrlBase,
        imageNameToUrl,
        loadedFiles,
        sceneVfs,
        mediaLayer,
      },
      splatFile,
      splatPsnrFrameReady,
      splatPsnrComputeRequest,
      splatBackendResolution,
      splatMetricCapability,
      transform,
      splatTransform,
    },
    actions: {
      setWebGpuMetricState,
      setSplatPsnrFrameReady,
      setSplatPsnrPending,
      setSplatPsnrComputingImage,
      setSplatPsnrMetric,
      setSplatPsnrMetrics,
      setSplatPsnrImageError,
      requestSplatPsnrCompute,
      finishSplatPsnrCompute,
      addNotification,
    },
  };
}
