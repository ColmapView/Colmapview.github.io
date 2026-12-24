import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDataset } from '../../dataset';
import { getTrainedScene, releaseTrainedScene } from '../../splat/training/resident';
import type { TrainingSettings } from '../../splat/training/settings';
import type { TrainingProgress, trainGaussians } from '../../splat/training/train';
import {
  selectPointCount, useCameraStore, useNotificationStore, useReconstructionStore, useSplatBackendStore, useTransformStore, useUIStore,
} from '../../store';
import { isDatasetSceneReplacementPending } from '../../store/reconstructionStore';
import { getSplatFileTransform } from '../../store/trainedSplat';
import { onReconstructionLoadStart } from '../../wasm/reconstructionLoadLifecycle';
import {
  acquireGpuJob,
  getActiveGpuJob,
  releaseGpuJob,
  type GpuJobToken,
} from '../../utils/gpuJobLock';
import { shouldMountWebGpuSplatCanvas } from './WebGpuSplatCanvasLayerPolicy';

function canDisplayTrainedScene(file: File) {
  const { requestedBackend, availability } = useSplatBackendStore.getState();
  return shouldMountWebGpuSplatCanvas(requestedBackend, availability, file);
}

/** Rendering and photo metrics must use the same coordinate frame when switching tiles. */
export function useSplatFileTransform(file: File | undefined) {
  const applied = useTransformStore(s => s.splatTransform);
  return useMemo(() => getSplatFileTransform(file, applied), [file, applied]);
}

type TrainingJob =
  | { status: 'running' | 'preparing'; progress: TrainingProgress }
  | { status: 'failed'; message: string; progress?: TrainingProgress };

export function useTrainingStoreFacade() {
  const scene = useReconstructionStore(s => s.reconstruction);
  const pointCount = useReconstructionStore(selectPointCount);
  const loading = useReconstructionStore(s => s.loading || s.urlLoading || s.urlLoadActive);
  const embedMode = useUIStore(s => s.embedMode);
  const dataset = useDataset();
  const available = Boolean(!embedMode && scene?.images.size && scene.cameras.size && pointCount && dataset.hasImages());
  const [job, setJob] = useState<TrainingJob | null>(null);
  const active = useRef<AbortController | null>(null);
  const gpuTokenRef = useRef<GpuJobToken | null>(null);
  const notice = useRef<string | undefined>(undefined);
  const previewStarted = useRef(false);
  // The displayed model outlives its job status, including while a retry is running.
  const resident = useRef<File | undefined>(undefined);

  const clearNotice = useCallback(() => {
    if (!notice.current) return;
    useNotificationStore.getState().removeNotification(notice.current);
    notice.current = undefined;
  }, []);

  const reset = useCallback(() => {
    active.current?.abort();
    active.current = null;
    clearNotice();
    setJob(null);
  }, [clearNotice]);

  useLayoutEffect(() => {
    const releaseResident = () => {
      const file = resident.current;
      resident.current = undefined;
      releaseTrainedScene(file);
    };
    const stopWatchingBackend = useSplatBackendStore.subscribe(() => {
      if (resident.current && !canDisplayTrainedScene(resident.current)) releaseResident();
    });
    // A local scan starts before geometry is replaced; URL loads can start even
    // earlier. Stop reads immediately, including when a load is later cancelled.
    const interrupt = () => { if (active.current) reset(); };
    const stopWatchingLoads = onReconstructionLoadStart(interrupt);
    const unsubscribe = useReconstructionStore.subscribe((state, previous) => {
      if (resident.current && state.loadedFiles?.splatFile !== resident.current) releaseResident();
      if (state.sceneGeneration !== previous.sceneGeneration
        || state.reconstruction !== previous.reconstruction || state.wasmReconstruction !== previous.wasmReconstruction
        || state.loadedFiles?.imageFiles !== previous.loadedFiles?.imageFiles
        || state.imageUrlBase !== previous.imageUrlBase || state.imageNameToUrl !== previous.imageNameToUrl
        || state.sceneVfs !== previous.sceneVfs || state.mediaLayer !== previous.mediaLayer) {
        previewStarted.current = false;
        reset();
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
      active.current?.abort();
      active.current = null;
      clearNotice();
      releaseResident();
    };
  }, [clearNotice, reset]);

  async function run(train: typeof trainGaussians, settings: TrainingSettings) {
    if (!available || !scene || loading || active.current || isDatasetSceneReplacementPending()) return;
    const gpuToken = acquireGpuJob('training');
    if (!gpuToken) {
      const blocker = getActiveGpuJob();
      const message = blocker === 'sfm'
        ? 'SfM reconstruction is currently using the GPU. Wait for it to finish or cancel it before starting 3DGS training.'
        : 'Another GPU job is already running. Wait for it to finish or cancel it before starting 3DGS training.';
      useNotificationStore.getState().addNotification('warning', message, 6000);
      setJob({ status: 'failed', message });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    gpuTokenRef.current = gpuToken;
    clearNotice();
    function announce({ splats }: TrainingProgress) {
      const count = splats === undefined ? '' : ` · ${splats.toLocaleString()} splats`;
      notice.current = useNotificationStore.getState().addNotification('info', `3DGS training complete${count}`);
    }

    let lastStep: TrainingProgress = { stage: 'Starting WebGPU', completed: 0, total: 0 };
    let summary: TrainingProgress | undefined;
    setJob({ status: 'running', progress: lastStep });
    let file: File | undefined;
    try {
      file = await train(scene, signal, progress => {
        if (signal.aborted || summary) return;
        if (progress.stage === 'Preparing PLY') {
          // The packed scene is final. Only its file is still in flight.
          summary = progress.loss === undefined ? { ...progress, loss: lastStep.loss } : progress;
          setJob({ status: 'preparing', progress: summary });
          announce(summary);
          return;
        }
        if (!previewStarted.current) {
          // Start inside the capture, not at the distant overview. Flying without
          // selecting avoids a photo over the model and leaves later navigation alone.
          previewStarted.current = true;
          const camera = useCameraStore.getState();
          if (camera.selectedImageId === null) {
            for (const image of scene.images.values()) {
              if (!scene.cameras.has(image.cameraId) || dataset.isImageKnownMissing(image.name)) continue;
              camera.flyToImage(image.imageId);
              break;
            }
          }
        }
        if (progress.stage === 'Training') lastStep = progress;
        setJob({ status: 'running', progress });
      }, settings);
      if (signal.aborted) return;
      // Installing our own result also changes the active tile and its selection revision.
      active.current = null;
      const progress = summary ?? lastStep;
      const installed = useReconstructionStore.getState().installTrainedSplat(scene, file, progress.splats);
      const current = useReconstructionStore.getState();
      if (!installed || current.reconstruction !== scene || current.loadedFiles?.splatFile !== file) {
        clearNotice();
        setJob(null);
        return;
      }
      if (getTrainedScene(file) && canDisplayTrainedScene(file)) resident.current = file;

      // Reveal the model once, without clearing the chosen pose or locking the controls.
      const camera = useCameraStore.getState();
      const ui = useUIStore.getState();
      if (camera.showCameras) camera.setShowCameras(false);
      if (ui.showGrid) ui.setShowGrid(false);
      if (ui.showAxes) ui.setShowAxes(false);
      // Export follows the active splat, not the last training job.
      setJob(null);
      if (!summary) announce(progress);
    } catch (error) {
      if (!signal.aborted) {
        clearNotice();
        setJob({ status: 'failed', progress: summary, message: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      if (active.current === controller) active.current = null;
      if (gpuTokenRef.current === gpuToken) gpuTokenRef.current = null;
      releaseGpuJob(gpuToken);
      // A late result, failed install or Spark fallback has no native canvas to take over.
      if (file && file !== resident.current) releaseTrainedScene(file);
    }
  }

  return { available, loading, job, run, reset };
}
