import {
  isSplatPointOverlayColorMode,
  useCameraStore,
  useDeletionStore,
  useExportStore,
  useFloorPlaneStore,
  useImageMetricsStore,
  usePointCloudStore,
  usePointPickingStore,
  useReconstructionStore,
  useRigStore,
  useSplatBackendStore,
  useTransformStore,
  useUIStore,
} from '../../store';
import { getSceneFrameloop, hasSceneStateChange, needsContinuousSelectionFrames } from './sceneRenderActivityPolicy';

export function useSceneRenderStoreFacade(): { frameloop: 'always' | 'demand' } {
  const hasSplat = useReconstructionStore((s) => Boolean(s.loadedFiles?.splatFile));
  const splatBackend = useSplatBackendStore((s) => s.resolution.backend);
  // Page commits wake the canvas, and Spark's onDirty wakes it again after sorting.
  const pagedSpark = useSplatBackendStore((s) =>
    s.availability.activeSplatPaged === true && s.resolution.backend === 'spark'
  );
  const animatedSplatPoints = usePointCloudStore((s) =>
    s.showPointCloud && isSplatPointOverlayColorMode(s.colorMode)
  );
  const recording = useExportStore((s) => s.isRecordingGif);
  const autoRotate = useCameraStore((s) => s.cameraMode === 'orbit' && s.autoRotateMode !== 'off');
  const selected = useCameraStore((s) => s.selectedImageId !== null);
  const selectionColorMode = useCameraStore((s) => s.selectionColorMode);
  const animatedMatches = useUIStore((s) => s.showMatches && s.matchesDisplayMode === 'blink');
  const animatedRigs = useRigStore((s) => s.showRig && s.rigDisplayMode === 'blink');
  const floorPulse = useFloorPlaneStore((s) => s.detectedPlane !== null);

  const frameloop = getSceneFrameloop({
    splat: hasSplat && splatBackend !== 'webgpu' && (!pagedSpark || animatedSplatPoints),
    recording, autoRotate,
    animatedSelection: needsContinuousSelectionFrames(selected, selectionColorMode),
    animatedMatches: selected && animatedMatches,
    animatedRigs, floorPulse,
  });
  return { frameloop };
}

export function subscribeSceneRenderStores(wake: () => void): () => void {
  const subscriptions = [
    useUIStore.subscribe((next, previous) => {
      if (hasSceneStateChange(next, previous, ['fps'])) wake();
    }),
    useCameraStore.subscribe((next, previous) => {
      if (hasSceneStateChange(next, previous, ['currentViewState', 'navigationHistory'])) wake();
    }),
    useReconstructionStore.subscribe(wake),
    usePointCloudStore.subscribe(wake),
    usePointPickingStore.subscribe(wake),
    useTransformStore.subscribe(wake),
    useFloorPlaneStore.subscribe(wake),
    useDeletionStore.subscribe(wake),
    useRigStore.subscribe(wake),
    useImageMetricsStore.subscribe(() => {
      const frustumColorMode = useCameraStore.getState().frustumColorMode;
      const pointColorMode = usePointCloudStore.getState().colorMode;
      const usesMetricColor =
        frustumColorMode === 'splatPsnr'
        || frustumColorMode === 'splatSsim'
        || isSplatPointOverlayColorMode(pointColorMode);
      if (usesMetricColor) wake();
    }),
    useExportStore.subscribe(wake),
    useSplatBackendStore.subscribe(wake),
  ];
  return () => subscriptions.forEach((unsubscribe) => unsubscribe());
}
