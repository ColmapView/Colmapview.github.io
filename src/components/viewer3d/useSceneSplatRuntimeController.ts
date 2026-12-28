import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { shouldPageSplat } from '../../splat/loaders/pagedSplat';
import { getTrainingPreview, subscribeTrainingPreview } from '../../splat/core/previewChannel';
import { isWebGpuAdapterUnavailableReason } from '../../splat/core/webGpuSplatDevice';
import {
  isSparkSplatRuntimePreloadPending,
  shouldStartSparkSplatRuntimePreload,
} from '../../utils/splatBackendPolicy';
import {
  SPLAT_LOADING_PROGRESS_MESSAGE,
  getSplatSourceFailureNotice,
} from '../../utils/splatLoadingProgressPolicy';
import { createPagedSplatView } from './shared/pagedSplatView';
import type { TrainingPreviewTarget } from './TrainingPreviewBridge';
import {
  shouldClearUnavailableForcedWebGpuSplatLoading,
  shouldMountWebGpuSplatCanvas,
  shouldRenderWebGpuSplatCanvas,
} from './shared/WebGpuSplatCanvasLayerPolicy';
import { getInitialSceneCameraPosition } from './scene3dViewModel';
import { useSceneContainerStoreFacade } from './useScene3DStoreFacade';

const getPreviewSignal = () => getTrainingPreview()?.signal;

function isWebGpuAdapterRecoveryExhaustedReason(reason: string): boolean {
  return /adapter recovery did not succeed/i.test(reason);
}

export function useSceneSplatRuntimeController() {
  const facade = useSceneContainerStoreFacade();
  const {
    data: {
      reconstruction,
      wasmReconstruction,
      splatFile,
      requestedSplatBackend,
      splatBackendAvailability,
      splatBackendResolution,
      splatsVisible,
      pointsLayerVisible,
      urlLoading,
      urlProgress,
    },
    actions: {
      addNotification,
      setWebGpuBackendState,
      setWebGpuMetricState,
      dropFailedSplat,
      getUrlProgress,
      setUrlLoading,
      setUrlProgress,
    },
  } = facade;

  const previewSignal = useSyncExternalStore(subscribeTrainingPreview, getPreviewSignal);
  const [failedPreview, setFailedPreview] = useState<AbortSignal>();
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const preview = useMemo<TrainingPreviewTarget | undefined>(() => {
    if (!previewSignal || previewSignal === failedPreview) return;
    return {
      canvasRef: previewCanvasRef,
      signal: previewSignal,
      onError(error) {
        setFailedPreview(previewSignal);
        addNotification('warning', `Live training preview unavailable: ${error instanceof Error ? error.message : String(error)}`);
      },
    };
  }, [addNotification, failedPreview, previewSignal]);

  const cameraPosition = useMemo(
    () => getInitialSceneCameraPosition(reconstruction, wasmReconstruction),
    [reconstruction, wasmReconstruction],
  );

  const webGpuSplatCanvasMounted = shouldMountWebGpuSplatCanvas(
    requestedSplatBackend,
    splatBackendAvailability,
    splatFile,
  );
  const webGpuSplatCanvasVisible = shouldRenderWebGpuSplatCanvas(
    splatBackendResolution,
    splatFile,
    splatsVisible,
  ) && pointsLayerVisible;
  const canRender = webGpuSplatCanvasMounted
    || shouldStartSparkSplatRuntimePreload(requestedSplatBackend, splatBackendAvailability);

  const pages = useMemo(() => {
    if (!canRender || !splatFile || !shouldPageSplat(splatFile)) return;
    return createPagedSplatView(splatFile, (file, error) => {
      addNotification('warning', getSplatSourceFailureNotice(file, error));
      dropFailedSplat(file);
    });
  }, [addNotification, canRender, dropFailedSplat, splatFile]);

  useLayoutEffect(() => () => pages?.dispose(), [pages]);
  useEffect(() => {
    if (splatFile?.size !== 0) return;
    addNotification('warning', `Cannot load ${splatFile.name}: the splat file is empty.`);
    dropFailedSplat(splatFile);
  }, [addNotification, dropFailedSplat, splatFile]);

  const sparkPreloadPending = Boolean(splatFile)
    && isSparkSplatRuntimePreloadPending(requestedSplatBackend, splatBackendAvailability);
  const preparingProgressVisible = urlLoading
    && urlProgress?.message === SPLAT_LOADING_PROGRESS_MESSAGE;
  const webGpuSplatBackendSelected = splatBackendResolution.status === 'resolved'
    && splatBackendResolution.backend === 'webgpu';
  const webGpuSplatCanvasReportsLoading = requestedSplatBackend === 'webgpu'
    || webGpuSplatBackendSelected
    || (requestedSplatBackend === 'auto' && !splatBackendAvailability.spark);

  const handleWebGpuSplatRuntimeReady = useCallback(() => {
    setWebGpuBackendState('ready');
  }, [setWebGpuBackendState]);
  const handleWebGpuSplatMetricRuntimeReady = useCallback(() => {
    setWebGpuMetricState('ready');
  }, [setWebGpuMetricState]);
  const handleWebGpuSplatRuntimeFailed = useCallback((reason: string) => {
    if (isWebGpuAdapterRecoveryExhaustedReason(reason)) {
      setWebGpuBackendState('failed', reason);
      return;
    }
    if (isWebGpuAdapterUnavailableReason(reason)) {
      setWebGpuBackendState('unavailable', reason);
      return;
    }
    setWebGpuBackendState('failed', reason);
  }, [setWebGpuBackendState]);
  const handleWebGpuSplatAdapterUnavailable = useCallback((reason: string) => {
    setWebGpuBackendState('unavailable', reason);
    setWebGpuMetricState('failed', reason);
  }, [setWebGpuBackendState, setWebGpuMetricState]);

  useEffect(() => {
    if (shouldClearUnavailableForcedWebGpuSplatLoading(
      requestedSplatBackend,
      splatBackendResolution,
      splatFile,
      webGpuSplatCanvasMounted,
      getUrlProgress(),
    )) {
      setUrlProgress(null);
      setUrlLoading(false);
    }
  }, [
    getUrlProgress,
    requestedSplatBackend,
    setUrlLoading,
    setUrlProgress,
    splatBackendResolution,
    splatFile,
    webGpuSplatCanvasMounted,
  ]);

  return {
    data: facade.data,
    actions: facade.actions,
    preview,
    previewCanvasRef,
    cameraPosition,
    pages,
    webGpuSplatCanvasMounted,
    webGpuSplatCanvasVisible,
    webGpuSplatCanvasReportsLoading,
    sparkPreloadPending,
    preparingProgressVisible,
    handleWebGpuSplatRuntimeReady,
    handleWebGpuSplatMetricRuntimeReady,
    handleWebGpuSplatRuntimeFailed,
    handleWebGpuSplatAdapterUnavailable,
  };
}
