import { useEffect, useMemo, useState } from 'react';
import { useLatestRef } from '../../hooks/useLatestRef';
import {
  serializeSplatTransformKey,
  SplatPsnrEvaluatorController,
  type SplatPsnrEvaluatorSnapshot,
} from '../../splat/metrics/SplatPsnrEvaluatorController';
import { subscribeSplatPsnrWebGpuDeviceLoss } from '../../splat/metrics/splatPsnrRuntime';
import {
  getSplatPsnrDataIdentity,
  hasSameSplatPsnrDataIdentity,
  type SplatPsnrTaskActions,
} from '../../splat/metrics/splatPsnrTask';
import { shouldPageSplat } from '../../splat/loaders/pagedSplat';
import { getTrainedScene } from '../../splat/core/resident';
import {
  createVisibleWebGpuSplatSceneId,
  getVisibleWebGpuSplatSharedRuntime,
} from '../../splat/webgpu/visibleSplatRuntimeRegistry';
import { appLogger } from '../../utils/logger';
import {
  useSplatPsnrEvaluatorStoreFacade,
  type SplatPsnrDatasetIdentity,
} from './SplatPsnrEvaluatorStoreFacade';

const BACKGROUND_PSNR_START_DELAY_MS = 1500;
const WEBGPU_METRIC_ADAPTER_RETRY_DELAY_MS = 5000;

export function SplatPsnrEvaluator() {
  const {
    data: {
      reconstruction,
      dataset,
      datasetIdentity,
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
  } = useSplatPsnrEvaluatorStoreFacade();

  const [controller] = useState(() => new SplatPsnrEvaluatorController());
  const splatTransformKey = useMemo(() => serializeSplatTransformKey(splatTransform), [splatTransform]);
  // Check the original file even across a backend handoff: an old device may
  // still be ready, but neither its last page nor a full-file decode is valid.
  const paged = !!splatFile && shouldPageSplat(splatFile);
  const trainedScene = getTrainedScene(splatFile);
  const visibleWebGpuSplatReady = !paged && !!splatFile?.size
    && splatBackendResolution.status === 'resolved'
    && splatBackendResolution.backend === 'webgpu';
  const gpuPsnrAvailable = visibleWebGpuSplatReady && splatMetricCapability.gpuPsnr;
  const currentActions = useMemo<SplatPsnrTaskActions>(() => ({
    setSplatPsnrPending,
    setSplatPsnrComputingImage,
    setSplatPsnrMetric,
    setSplatPsnrMetrics,
    setSplatPsnrImageError,
    finishSplatPsnrCompute,
  }), [
    finishSplatPsnrCompute,
    setSplatPsnrComputingImage,
    setSplatPsnrImageError,
    setSplatPsnrMetric,
    setSplatPsnrMetrics,
    setSplatPsnrPending,
  ]);

  const latestSnapshotRef = useLatestRef<SplatPsnrEvaluatorSnapshot<SplatPsnrDatasetIdentity> | null>({
    reconstruction,
    dataset,
    datasetIdentity,
    splatFile,
    splatPsnrFrameReady,
    splatPsnrComputeRequest,
    transform,
    splatTransform,
    actions: currentActions,
    addNotification,
  });

  const requestId = splatPsnrComputeRequest?.id ?? 0;
  const featureReady = Boolean(
    reconstruction
    && splatFile
    && splatPsnrFrameReady
    && gpuPsnrAvailable
  );

  useEffect(() => {
    const onDeviceLoss = (info: GPUDeviceLostInfo) => {
      const reason = controller.handleDeviceLoss(info, latestSnapshotRef.current);
      if (!trainedScene || info.reason !== 'destroyed') {
        setWebGpuMetricState('failed', reason);
      }
    };

    if (!trainedScene) return subscribeSplatPsnrWebGpuDeviceLoss(onDeviceLoss);

    // Training owns this device; the standalone PSNR device watcher never sees it.
    let cancelled = false;
    void trainedScene.device.lost.then((info) => {
      if (!cancelled && latestSnapshotRef.current?.splatFile === splatFile) {
        onDeviceLoss(info);
      }
    });
    return () => { cancelled = true; };
  }, [controller, latestSnapshotRef, setWebGpuMetricState, splatFile, trainedScene]);

  useEffect(() => {
    let cancelled = false;
    let retryTimeoutId: ReturnType<typeof setTimeout> | null = null;
    let adapterRetryLogged = false;

    if (
      !reconstruction
      || !splatFile
      || !visibleWebGpuSplatReady
      || splatMetricCapability.status !== 'unavailable'
    ) {
      return () => {
        cancelled = true;
        if (retryTimeoutId) {
          clearTimeout(retryTimeoutId);
        }
      };
    }

    const probeMetricDevice = () => {
      if (getTrainedScene(splatFile) || getVisibleWebGpuSplatSharedRuntime(createVisibleWebGpuSplatSceneId(splatFile))) {
        if (!cancelled) {
          setWebGpuMetricState('ready');
        }
        return;
      }

      if (!adapterRetryLogged) {
        adapterRetryLogged = true;
        appLogger.info('[PSNR] Waiting for visible WebGPU splat resources before enabling metrics');
      }
      retryTimeoutId = setTimeout(probeMetricDevice, WEBGPU_METRIC_ADAPTER_RETRY_DELAY_MS);
    };

    probeMetricDevice();

    return () => {
      cancelled = true;
      if (retryTimeoutId) {
        clearTimeout(retryTimeoutId);
      }
    };
  }, [
    reconstruction,
    setWebGpuMetricState,
    splatFile,
    visibleWebGpuSplatReady,
    splatMetricCapability.status,
  ]);

  useEffect(() => {
    let cancelled = false;

    if (!reconstruction || !splatFile || !gpuPsnrAvailable) {
      setSplatPsnrFrameReady(false);
      return () => {
        cancelled = true;
      };
    }

    setSplatPsnrFrameReady(false);
    queueMicrotask(() => {
      if (!cancelled) {
        setSplatPsnrFrameReady(true);
      }
    });

    return () => {
      cancelled = true;
      setSplatPsnrFrameReady(false);
    };
  }, [gpuPsnrAvailable, reconstruction, setSplatPsnrFrameReady, splatFile]);

  useEffect(() => {
    return () => {
      controller.dispose();
    };
  }, [controller]);

  useEffect(() => {
    controller.reconcileActiveTask({
      snapshot: latestSnapshotRef.current,
      gpuPsnrAvailable,
      trainedScene,
      fallbackActions: currentActions,
    });
  }, [
    controller,
    currentActions,
    datasetIdentity,
    gpuPsnrAvailable,
    latestSnapshotRef,
    reconstruction,
    splatFile,
    splatTransformKey,
    trainedScene,
  ]);

  useEffect(() => {
    controller.reconcileCachedSession({
      reconstruction,
      datasetIdentity,
      splatFile,
      splatTransformKey,
      gpuPsnrAvailable,
      trainedScene,
    });
  }, [
    controller,
    datasetIdentity,
    gpuPsnrAvailable,
    reconstruction,
    splatFile,
    splatTransformKey,
    trainedScene,
  ]);

  useEffect(() => {
    if (
      !featureReady
      || !reconstruction
      || !splatFile
      || reconstruction.images.size === 0
      || splatPsnrComputeRequest
    ) {
      return;
    }

    const dataIdentity = getSplatPsnrDataIdentity({
      reconstruction,
      datasetIdentity,
      splatFile,
      splatTransformKey,
    });
    if (hasSameSplatPsnrDataIdentity(controller.getAutoPsnrDataIdentity(), dataIdentity)) {
      return;
    }

    const timeoutId = setTimeout(() => {
      const snapshot = latestSnapshotRef.current;
      if (
        !snapshot?.reconstruction
        || !snapshot.splatFile
        || !snapshot.splatPsnrFrameReady
        || snapshot.splatPsnrComputeRequest
        || controller.hasActiveTask()
      ) {
        return;
      }

      const latestIdentity = getSplatPsnrDataIdentity({
        reconstruction: snapshot.reconstruction,
        datasetIdentity: snapshot.datasetIdentity,
        splatFile: snapshot.splatFile,
        splatTransformKey: serializeSplatTransformKey(snapshot.splatTransform),
      });
      if (!hasSameSplatPsnrDataIdentity(dataIdentity, latestIdentity)) {
        return;
      }

      controller.setAutoPsnrDataIdentity(latestIdentity);
      requestSplatPsnrCompute('all');
    }, BACKGROUND_PSNR_START_DELAY_MS);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [
    controller,
    datasetIdentity,
    featureReady,
    latestSnapshotRef,
    reconstruction,
    requestSplatPsnrCompute,
    splatFile,
    splatPsnrComputeRequest,
    splatTransformKey,
  ]);

  useEffect(() => {
    controller.handleComputeRequest({
      snapshot: latestSnapshotRef.current,
      featureReady,
      paged,
      fallbackActions: currentActions,
    });
  }, [controller, currentActions, featureReady, latestSnapshotRef, paged, requestId]);

  return null;
}
