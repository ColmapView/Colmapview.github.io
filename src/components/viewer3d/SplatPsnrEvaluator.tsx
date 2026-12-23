import {
  cancelSplatPsnrTask,
  getSplatPsnrDataIdentity,
  getSplatPsnrDataIdentityMismatchReason,
  hasSameSplatPsnrDataIdentity,
  runSplatPsnrTask,
  type SplatPsnrDataIdentity,
  type SplatPsnrRenderSession,
  type SplatPsnrTaskActions,
  type SplatPsnrTaskControl,
  type SplatPsnrTaskSnapshot,
} from '../../splat/metrics/splatPsnrTask';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Reconstruction } from '../../types/colmap';
import type { Sim3dEuler } from '../../types/sim3d';
import type { DatasetManager } from '../../dataset';
import type { SplatPsnrComputeRequest } from '../../store';
import type { LoadedGaussianCloud } from '../../splat/gaussianCloud';
import type { GpuGaussianSceneRef } from '../../splat/webgpu/gaussianSceneResourceManager';
import { shouldPageSplat } from '../../splat/pagedSplat';
import { getTrainedScene } from '../../splat/training/resident';
import { PAGED_SPLAT_METRIC_REASON } from '../../utils/splatBackendPolicy';
import { useLatestRef } from '../../hooks/useLatestRef';
import { appLogger } from '../../utils/logger';
import {
  ensureSplatPsnrWebGpuDevice,
  subscribeSplatPsnrWebGpuDeviceLoss,
} from './splatPsnrRuntime';
import {
  useSplatPsnrEvaluatorStoreFacade,
  type SplatPsnrDatasetIdentity,
} from './SplatPsnrEvaluatorStoreFacade';
import { getWebGpuSplatRequiredLimitsForCloud } from '../../splat/webgpu/webGpuSplatLimits';
import {
  createWebGpuSh0FallbackCloud,
  getWebGpuCloudFallbackErrorMessage,
  shouldRetryWebGpuCloudWithSh0,
} from '../../splat/webgpu/webGpuCloudFallback';
import {
  createVisibleWebGpuSplatSceneId,
  getVisibleWebGpuSplatSharedRuntime,
} from '../../splat/webgpu/visibleSplatRuntimeRegistry';
import {
  getSplatPsnrExclusionNotice,
  getSplatPsnrImageSelection,
} from './splatPsnrImageIds';

interface SplatPsnrEvaluatorSnapshot {
  reconstruction: Reconstruction | null;
  dataset: DatasetManager;
  datasetIdentity: SplatPsnrDatasetIdentity;
  splatFile?: File;
  splatPsnrFrameReady: boolean;
  splatPsnrComputeRequest: SplatPsnrComputeRequest | null;
  transform: Sim3dEuler;
  splatTransform: Sim3dEuler;
  actions: SplatPsnrTaskActions;
  addNotification: (type: 'info' | 'warning', message: string, duration?: number) => string;
  releaseRenderSession: (renderSession: SplatPsnrRenderSession) => void;
}

interface SplatPsnrRenderSessionCache {
  dataIdentity: SplatPsnrDataIdentity;
  trainedScene: GpuGaussianSceneRef | undefined;
  renderSession: SplatPsnrRenderSession;
}

const BACKGROUND_PSNR_START_DELAY_MS = 1500;
const WEBGPU_METRIC_ADAPTER_RETRY_DELAY_MS = 5000;
const PSNR_IDLE_POOL_TRIM_DELAY_MS = 10_000;

function serializeSplatTransformKey(transform: Sim3dEuler): string {
  return `${transform.scale},${transform.rotationX},${transform.rotationY},${transform.rotationZ},${transform.translationX},${transform.translationY},${transform.translationZ}`;
}

function getWebGpuDeviceLostMessage(info: GPUDeviceLostInfo): string {
  const detail = info.message || info.reason;
  return detail
    ? `WebGPU PSNR device was lost: ${detail}`
    : 'WebGPU PSNR device was lost';
}

async function createSplatPsnrRenderSession(task: SplatPsnrTaskControl): Promise<SplatPsnrRenderSessionCache> {
  const { dataIdentity, mediaController: { signal } } = task;
  const { splatFile } = dataIdentity;
  // The renderer and file decoder both import gs-toolbox; keep them off the eager viewer path.
  const { createWebGpuSplatPsnrSession } = await import('../../splat/webgpu/psnrSplatSession');
  signal.throwIfAborted();
  // The viewer may have fallen back to the file while the renderer loaded.
  const trainedScene = getTrainedScene(splatFile);
  if (trainedScene) {
    const renderSession = await createWebGpuSplatPsnrSession({ splatFile, borrowedScene: trainedScene });
    return { dataIdentity, trainedScene, renderSession };
  }

  async function createForCloud(loadedCloud: LoadedGaussianCloud) {
    const sharedRuntime = getVisibleWebGpuSplatSharedRuntime(createVisibleWebGpuSplatSceneId(splatFile));
    if (sharedRuntime) {
      return createWebGpuSplatPsnrSession({
        device: sharedRuntime.device,
        splatFile,
        loadedCloud,
        sharedScene: {
          sceneId: sharedRuntime.sceneId,
          resourceManager: sharedRuntime.sceneResourceManager,
        },
      });
    }

    const device = await ensureSplatPsnrWebGpuDevice(getWebGpuSplatRequiredLimitsForCloud(loadedCloud.cloud));
    signal.throwIfAborted();
    return createWebGpuSplatPsnrSession({ device, splatFile, loadedCloud });
  }

  const { loadGaussianCloudFromFile } = await import('../../splat/gaussianCloudLoader');
  signal.throwIfAborted();
  const loadedCloud = await loadGaussianCloudFromFile(splatFile);
  signal.throwIfAborted();
  let renderSession: SplatPsnrRenderSession;
  try {
    renderSession = await createForCloud(loadedCloud);
  } catch (error) {
    if (!shouldRetryWebGpuCloudWithSh0(error, loadedCloud.cloud)) {
      throw error;
    }

    const reason = getWebGpuCloudFallbackErrorMessage(error);
    const fallbackLoadedCloud = {
      ...loadedCloud,
      cloud: createWebGpuSh0FallbackCloud(loadedCloud.cloud),
    };
    appLogger.warn(
      `[PSNR] Retrying ${splatFile.name} with SH0-only data after full-SH WebGPU initialization failed: ${reason}`
    );
    renderSession = await createForCloud(fallbackLoadedCloud);
  }
  return { dataIdentity, trainedScene, renderSession };
}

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
  const lastHandledRequestRef = useRef(0);
  const activeTaskRef = useRef<SplatPsnrTaskControl | null>(null);
  const cachedRenderSessionRef = useRef<SplatPsnrRenderSessionCache | null>(null);
  const idlePoolTrimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoPsnrDataIdentityRef = useRef<SplatPsnrDataIdentity | null>(null);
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

  const clearIdlePoolTrimTimer = useCallback(() => {
    if (idlePoolTrimTimerRef.current !== null) {
      clearTimeout(idlePoolTrimTimerRef.current);
      idlePoolTrimTimerRef.current = null;
    }
  }, []);

  const releaseCachedRenderSession = useCallback((renderSession?: SplatPsnrRenderSession | null) => {
    clearIdlePoolTrimTimer();
    const cached = cachedRenderSessionRef.current;
    if (cached && (!renderSession || cached.renderSession === renderSession)) {
      cached.renderSession.dispose();
      cachedRenderSessionRef.current = null;
      return;
    }

    renderSession?.dispose();
  }, [clearIdlePoolTrimTimer]);

  const scheduleIdlePoolTrim = useCallback(() => {
    clearIdlePoolTrimTimer();
    idlePoolTrimTimerRef.current = setTimeout(() => {
      idlePoolTrimTimerRef.current = null;
      if (activeTaskRef.current) return;
      const cached = cachedRenderSessionRef.current;
      if (!cached) return;
      const trimPools = (cached.renderSession as SplatPsnrRenderSession & { trimPools?: () => void }).trimPools;
      if (typeof trimPools === 'function') {
        trimPools.call(cached.renderSession);
      } else {
        releaseCachedRenderSession();
      }
    }, PSNR_IDLE_POOL_TRIM_DELAY_MS);
  }, [clearIdlePoolTrimTimer, releaseCachedRenderSession]);

  const getCachedRenderSession = useCallback(async (task: SplatPsnrTaskControl) => {
    clearIdlePoolTrimTimer();
    const { dataIdentity } = task;
    const file = dataIdentity.splatFile;
    const cached = cachedRenderSessionRef.current;
    if (cached && cached.trainedScene === getTrainedScene(file)
      && hasSameSplatPsnrDataIdentity(cached.dataIdentity, dataIdentity)) {
      return cached.renderSession;
    }

    releaseCachedRenderSession();
    const next = await createSplatPsnrRenderSession(task);
    // A cancelled task releases its late session without replacing the new task's cache.
    if (!task.cancelled) cachedRenderSessionRef.current = next;
    return next.renderSession;
  }, [clearIdlePoolTrimTimer, releaseCachedRenderSession]);

  const latestSnapshotRef = useLatestRef<SplatPsnrEvaluatorSnapshot | null>({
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
    releaseRenderSession: releaseCachedRenderSession,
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
      const reason = getWebGpuDeviceLostMessage(info);
      if (!trainedScene || info.reason !== 'destroyed') {
        setWebGpuMetricState('failed', reason);
      }
      const task = activeTaskRef.current;
      const snapshot = latestSnapshotRef.current;
      if (task && snapshot) {
        cancelSplatPsnrTask(task, snapshot.actions, true, snapshot.releaseRenderSession, {
          addNotification: snapshot.addNotification,
          reason,
        });
        activeTaskRef.current = null;
      }
      releaseCachedRenderSession();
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
  }, [latestSnapshotRef, releaseCachedRenderSession, setWebGpuMetricState, splatFile, trainedScene]);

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
  }, [
    gpuPsnrAvailable,
    reconstruction,
    setSplatPsnrFrameReady,
    splatFile,
  ]);

  useEffect(() => {
    return () => {
      const task = activeTaskRef.current;
      if (task) {
        task.cancelled = true;
        task.mediaController.abort();
        if (task.renderSession) {
          releaseCachedRenderSession(task.renderSession);
          task.renderSession = null;
        }
      }
      releaseCachedRenderSession();
      activeTaskRef.current = null;
      lastHandledRequestRef.current = 0;
    };
  }, [releaseCachedRenderSession]);

  useEffect(() => {
    const task = activeTaskRef.current;
    if (!task) return;

    const snapshot = latestSnapshotRef.current;
    if (
      !snapshot?.reconstruction
      || !snapshot.splatFile
      || !gpuPsnrAvailable
    ) {
      const reason = !snapshot?.reconstruction
        ? 'reconstruction unloaded'
        : !snapshot.splatFile
          ? 'splat file unloaded'
          : 'GPU metrics became unavailable';
      cancelSplatPsnrTask(
        task,
        snapshot?.actions ?? currentActions,
        true,
        snapshot?.releaseRenderSession ?? releaseCachedRenderSession,
        snapshot ? { addNotification: snapshot.addNotification, reason } : undefined
      );
      activeTaskRef.current = null;
      return;
    }

    const nextIdentity = getSplatPsnrDataIdentity({
      reconstruction: snapshot.reconstruction,
      datasetIdentity: snapshot.datasetIdentity,
      splatFile: snapshot.splatFile,
      splatTransformKey: serializeSplatTransformKey(snapshot.splatTransform),
    });
    const cached = cachedRenderSessionRef.current;
    const mismatchReason = getSplatPsnrDataIdentityMismatchReason(task.dataIdentity, nextIdentity)
      ?? (cached && cached.trainedScene !== trainedScene ? 'splat scene changed' : null);
    if (mismatchReason) {
      cancelSplatPsnrTask(task, snapshot.actions, true, snapshot.releaseRenderSession, {
        addNotification: snapshot.addNotification,
        reason: mismatchReason,
      });
      activeTaskRef.current = null;
    }
  }, [
    currentActions,
    datasetIdentity,
    gpuPsnrAvailable,
    latestSnapshotRef,
    releaseCachedRenderSession,
    reconstruction,
    splatFile,
    splatTransformKey,
    trainedScene,
  ]);

  useEffect(() => {
    const cached = cachedRenderSessionRef.current;
    if (!cached) return;

    if (!reconstruction || !splatFile || !gpuPsnrAvailable || cached.trainedScene !== trainedScene) {
      releaseCachedRenderSession();
      return;
    }

    const nextIdentity = getSplatPsnrDataIdentity({
      reconstruction,
      datasetIdentity,
      splatFile,
      splatTransformKey,
    });
    if (getSplatPsnrDataIdentityMismatchReason(cached.dataIdentity, nextIdentity)) {
      releaseCachedRenderSession();
    }
  }, [
    datasetIdentity,
    gpuPsnrAvailable,
    reconstruction,
    releaseCachedRenderSession,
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
    if (hasSameSplatPsnrDataIdentity(autoPsnrDataIdentityRef.current, dataIdentity)) {
      return;
    }

    const timeoutId = setTimeout(() => {
      const snapshot = latestSnapshotRef.current;
      if (
        !snapshot?.reconstruction
        || !snapshot.splatFile
        || !snapshot.splatPsnrFrameReady
        || snapshot.splatPsnrComputeRequest
        || activeTaskRef.current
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

      autoPsnrDataIdentityRef.current = latestIdentity;
      requestSplatPsnrCompute('all');
    }, BACKGROUND_PSNR_START_DELAY_MS);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [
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
    const snapshot = latestSnapshotRef.current;
    const request = snapshot?.splatPsnrComputeRequest;
    const nextRequestId = request?.id ?? 0;

    if (nextRequestId <= 0) {
      if (activeTaskRef.current) {
        cancelSplatPsnrTask(
          activeTaskRef.current,
          snapshot?.actions ?? currentActions,
          true,
          snapshot?.releaseRenderSession ?? releaseCachedRenderSession,
          snapshot
            ? { addNotification: snapshot.addNotification, reason: 'compute request was cleared' }
            : undefined
        );
        activeTaskRef.current = null;
      }
      lastHandledRequestRef.current = 0;
      return;
    }

    if (paged && snapshot) {
      if (nextRequestId !== lastHandledRequestRef.current) {
        lastHandledRequestRef.current = nextRequestId;
        snapshot.actions.finishSplatPsnrCompute();
        snapshot.addNotification('info', PAGED_SPLAT_METRIC_REASON);
      }
      return;
    }

    if (
      !featureReady
      || !snapshot?.reconstruction
      || !snapshot.splatFile
      || !snapshot.splatPsnrFrameReady
      || !request
    ) {
      return;
    }

    if (nextRequestId === lastHandledRequestRef.current) {
      return;
    }

    if (activeTaskRef.current) {
      cancelSplatPsnrTask(activeTaskRef.current, snapshot.actions, false, snapshot.releaseRenderSession);
    }

    // Surface unsupported-camera exclusions once per user-triggered compute (this effect
    // runs at most once per request id). A compute-all over a mixed dataset
    // emits an info notice and still proceeds over metric-capable images; an
    // unsupported selection emits a warning and starts no pointless compute.
    const selection = getSplatPsnrImageSelection(request, snapshot.reconstruction);
    const exclusionNotice = getSplatPsnrExclusionNotice(selection);
    if (exclusionNotice) {
      snapshot.addNotification(exclusionNotice.type, exclusionNotice.message);
    }
    if (selection.selectedIsUnsupported) {
      activeTaskRef.current = null;
      lastHandledRequestRef.current = nextRequestId;
      snapshot.actions.finishSplatPsnrCompute();
      return;
    }

    const dataIdentity = getSplatPsnrDataIdentity({
      reconstruction: snapshot.reconstruction,
      datasetIdentity: snapshot.datasetIdentity,
      splatFile: snapshot.splatFile,
      splatTransformKey: serializeSplatTransformKey(snapshot.splatTransform),
    });
    const task: SplatPsnrTaskControl = {
      requestId: nextRequestId,
      dataIdentity,
      cancelled: false,
      mediaController: new AbortController(),
      renderSession: null,
      metricImagesIncompatible: false,
    };
    const taskSnapshot: SplatPsnrTaskSnapshot = {
      imageIds: selection.imageIds,
      reconstruction: snapshot.reconstruction,
      dataset: snapshot.dataset,
      splatFile: snapshot.splatFile,
      request,
      transform: snapshot.transform,
      splatTransform: snapshot.splatTransform,
      actions: snapshot.actions,
      getRenderSession: () => getCachedRenderSession(task),
      releaseRenderSession: releaseCachedRenderSession,
    };

    clearIdlePoolTrimTimer();
    activeTaskRef.current = task;
    lastHandledRequestRef.current = nextRequestId;

    void runSplatPsnrTask(task, taskSnapshot, (finishedTask) => {
      if (activeTaskRef.current !== finishedTask) {
        return;
      }
      activeTaskRef.current = null;
      taskSnapshot.actions.finishSplatPsnrCompute();
      scheduleIdlePoolTrim();
    });
  }, [
    clearIdlePoolTrimTimer,
    currentActions,
    featureReady,
    getCachedRenderSession,
    latestSnapshotRef,
    paged,
    releaseCachedRenderSession,
    requestId,
    scheduleIdlePoolTrim,
  ]);

  return null;
}
