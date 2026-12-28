import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { useDataset } from '../../../dataset';
import { isSameDatasetIdentity } from '../../../dataset/datasetIdentity';
import type { TrainingSettings } from '../../../splat/training/settings';
import type { trainGaussians } from '../../../splat/training/train';
import {
  TrainingJobController,
  type TrainingJob,
} from '../../../splat/training/trainingJobController';
import {
  selectPointCount,
  useCameraStore,
  useNotificationStore,
  useReconstructionStore,
  useSplatBackendStore,
  useTransformStore,
  useUIStore,
} from '../../../store';
import { isDatasetSceneReplacementPending } from '../../../store/stores/reconstructionStore';
import { getSplatFileTransform } from '../../../store/core/trainedSplat';
import type { JobTimingSummary } from '../../../utils/formatDuration';
import { onReconstructionLoadStart } from '../../../wasm/reconstructionLoadLifecycle';
import { shouldMountWebGpuSplatCanvas } from './WebGpuSplatCanvasLayerPolicy';

function canDisplayTrainedScene(file: File) {
  const { requestedBackend, availability } = useSplatBackendStore.getState();
  return shouldMountWebGpuSplatCanvas(requestedBackend, availability, file);
}

/** Rendering and photo metrics must use the same coordinate frame when switching tiles. */
export function useSplatFileTransform(file: File | undefined) {
  const applied = useTransformStore((s) => s.splatTransform);
  return useMemo(() => getSplatFileTransform(file, applied), [file, applied]);
}

export function useTrainingStoreFacade() {
  const scene = useReconstructionStore((s) => s.reconstruction);
  const pointCount = useReconstructionStore(selectPointCount);
  const loading = useReconstructionStore((s) => s.loading || s.urlLoading || s.urlLoadActive);
  const embedMode = useUIStore((s) => s.embedMode);
  const dataset = useDataset();
  const available = Boolean(!embedMode && scene?.images.size && scene.cameras.size && pointCount && dataset.hasImages());
  const [job, setJob] = useState<TrainingJob | null>(null);
  const [lastTiming, setLastTiming] = useState<JobTimingSummary | null>(null);

  const [controller] = useState(
    () =>
      new TrainingJobController({
        canDisplayTrainedScene,
        isSceneReplacementPending: isDatasetSceneReplacementPending,
        addNotification: (type, message, duration) =>
          useNotificationStore.getState().addNotification(type, message, duration),
        removeNotification: (id) => useNotificationStore.getState().removeNotification(id),
        setJob,
        onTimingComplete: setLastTiming,
        flyToFirstValidImage: (targetScene, targetDataset) => {
          const camera = useCameraStore.getState();
          if (camera.selectedImageId === null) {
            for (const image of targetScene.images.values()) {
              if (!targetScene.cameras.has(image.cameraId) || targetDataset.isImageKnownMissing(image.name)) continue;
              camera.flyToImage(image.imageId);
              break;
            }
          }
        },
        installTrainedSplat: (targetScene, file, splats) =>
          useReconstructionStore.getState().installTrainedSplat(targetScene, file, splats),
        getCurrentSceneAndSplat: () => {
          const current = useReconstructionStore.getState();
          return {
            reconstruction: current.reconstruction,
            splatFile: current.loadedFiles?.splatFile,
          };
        },
        revealTrainedModel: () => {
          const camera = useCameraStore.getState();
          const ui = useUIStore.getState();
          if (camera.showCameras) camera.setShowCameras(false);
          if (ui.showGrid) ui.setShowGrid(false);
          if (ui.showAxes) ui.setShowAxes(false);
        },
      }),
  );

  const reset = useCallback(() => {
    controller.reset();
  }, [controller]);

  useLayoutEffect(() => {
    const stopWatchingBackend = useSplatBackendStore.subscribe(() => {
      const resident = controller.getResidentFile();
      if (resident && !canDisplayTrainedScene(resident)) {
        controller.releaseResident();
      }
    });
    // A local scan starts before geometry is replaced; URL loads can start even
    // earlier. Stop reads immediately, including when a load is later cancelled.
    const interrupt = () => controller.interrupt();
    const stopWatchingLoads = onReconstructionLoadStart(() => {
      setLastTiming(null);
      interrupt();
    });
    const unsubscribe = useReconstructionStore.subscribe((state, previous) => {
      const resident = controller.getResidentFile();
      if (resident && state.loadedFiles?.splatFile !== resident) {
        controller.releaseResident();
      }
      if (state.reconstruction !== previous.reconstruction || state.wasmReconstruction !== previous.wasmReconstruction
        || state.sceneVfs !== previous.sceneVfs || state.mediaLayer !== previous.mediaLayer
        || !isSameDatasetIdentity(previous, state)) {
        setLastTiming(null);
        controller.resetPreviewFlag();
        controller.reset();
      } else if (state.urlLoadActive || state.loading
        || state.splatSelectionRevision !== previous.splatSelectionRevision
        || state.loadedFiles?.splatFile !== previous.loadedFiles?.splatFile) {
        // A new tile (even a pending download or an explicit None) wins over a late export.
        interrupt();
      }
    });
    return () => {
      stopWatchingLoads();
      stopWatchingBackend();
      unsubscribe();
      controller.dispose();
    };
  }, [controller]);

  const run = useCallback(async (train: typeof trainGaussians, settings: TrainingSettings) => {
    await controller.run({
      available,
      scene,
      loading,
      dataset,
      train,
      settings,
    });
  }, [available, controller, dataset, loading, scene]);

  return { available, loading, job, lastTiming, run, reset };
}
