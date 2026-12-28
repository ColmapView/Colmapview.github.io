import type { DatasetManager, DatasetState } from '../../dataset';
import type { SplatPsnrComputeRequest } from '../../store';
import type { Reconstruction } from '../../types/colmap';
import type { Sim3dEuler } from '../../types/sim3d';
import { appLogger } from '../../utils/logger';
import { PAGED_SPLAT_METRIC_REASON } from '../../utils/splatBackendPolicy';
import type { LoadedGaussianCloud } from '../core/gaussianCloud';
import { acquireTrainedScene, getTrainedScene } from '../core/resident';
import type { GpuGaussianSceneRef } from '../core/gaussianSceneResourceManager';
import {
  createVisibleWebGpuSplatSceneId,
  getVisibleWebGpuSplatSharedRuntime,
} from '../webgpu/visibleSplatRuntimeRegistry';
import {
  createWebGpuSh0FallbackCloud,
  getWebGpuCloudFallbackErrorMessage,
  shouldRetryWebGpuCloudWithSh0,
} from '../webgpu/webGpuCloudFallback';
import { getWebGpuSplatRequiredLimitsForCloud } from '../core/webGpuSplatLimits';
import {
  getSplatPsnrExclusionNotice,
  getSplatPsnrImageSelection,
} from './splatPsnrImageIds';
import { ensureSplatPsnrWebGpuDevice } from './splatPsnrRuntime';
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
} from './splatPsnrTask';

export interface SplatPsnrEvaluatorSnapshot<TDatasetIdentity extends DatasetState = DatasetState> {
  reconstruction: Reconstruction | null;
  dataset: DatasetManager;
  datasetIdentity: TDatasetIdentity;
  splatFile?: File;
  splatPsnrFrameReady: boolean;
  splatPsnrComputeRequest: SplatPsnrComputeRequest | null;
  transform: Sim3dEuler;
  splatTransform: Sim3dEuler;
  actions: SplatPsnrTaskActions;
  addNotification: (type: 'info' | 'warning', message: string, duration?: number) => string;
}

interface SplatPsnrRenderSessionCache {
  dataIdentity: SplatPsnrDataIdentity;
  trainedSceneId: string | undefined;
  trainedSceneBuffer: GpuGaussianSceneRef['gaussianBuffer'] | undefined;
  releaseBorrowed?: () => void;
  renderSession: SplatPsnrRenderSession;
}

function matchesTrainedScene(
  cached: Pick<SplatPsnrRenderSessionCache, 'trainedSceneId' | 'trainedSceneBuffer'>,
  current: GpuGaussianSceneRef | undefined,
): boolean {
  return cached.trainedSceneId === current?.sceneId && cached.trainedSceneBuffer === current?.gaussianBuffer;
}

const PSNR_IDLE_POOL_TRIM_DELAY_MS = 10_000;

export function serializeSplatTransformKey(transform: Sim3dEuler): string {
  return `${transform.scale},${transform.rotationX},${transform.rotationY},${transform.rotationZ},${transform.translationX},${transform.translationY},${transform.translationZ}`;
}

export function getWebGpuDeviceLostMessage(info: GPUDeviceLostInfo): string {
  const detail = info.message || info.reason;
  return detail
    ? `WebGPU PSNR device was lost: ${detail}`
    : 'WebGPU PSNR device was lost';
}

async function createSplatPsnrRenderSession(task: SplatPsnrTaskControl): Promise<SplatPsnrRenderSessionCache> {
  const { dataIdentity, mediaController: { signal } } = task;
  const { splatFile } = dataIdentity;
  // The renderer and file decoder both import gs-toolbox; keep them off the eager viewer path.
  const { createWebGpuSplatPsnrSession } = await import('../webgpu/psnrSplatSession');
  signal.throwIfAborted();
  // The viewer may have fallen back to the file while the renderer loaded.
  const trainedScene = acquireTrainedScene(splatFile);
  if (trainedScene) {
    let released = false;
    const releaseBorrowed = () => {
      if (released) return;
      released = true;
      trainedScene.release();
    };
    try {
      signal.throwIfAborted();
      const renderSession = await createWebGpuSplatPsnrSession({ splatFile, borrowedScene: trainedScene });
      return {
        dataIdentity,
        trainedSceneId: trainedScene.sceneId,
        trainedSceneBuffer: trainedScene.gaussianBuffer,
        releaseBorrowed,
        renderSession,
      };
    } catch (error) {
      releaseBorrowed();
      throw error;
    }
  }

  const sharedRuntime = getVisibleWebGpuSplatSharedRuntime(createVisibleWebGpuSplatSceneId(splatFile));
  if (sharedRuntime && typeof sharedRuntime.sceneResourceManager.acquireExisting === 'function') {
    const existingScene = sharedRuntime.sceneResourceManager.acquireExisting(
      sharedRuntime.device,
      sharedRuntime.sceneId,
    );
    if (existingScene) {
      let released = false;
      const releaseBorrowed = () => {
        if (released) return;
        released = true;
        existingScene.release();
      };
      try {
        signal.throwIfAborted();
        const renderSession = await createWebGpuSplatPsnrSession({ splatFile, borrowedScene: existingScene });
        return {
          dataIdentity,
          trainedSceneId: undefined,
          trainedSceneBuffer: undefined,
          releaseBorrowed,
          renderSession,
        };
      } catch (error) {
        releaseBorrowed();
        throw error;
      }
    }
  }

  async function createForCloud(loadedCloud: LoadedGaussianCloud) {
    const runtime = getVisibleWebGpuSplatSharedRuntime(createVisibleWebGpuSplatSceneId(splatFile));
    if (runtime) {
      return createWebGpuSplatPsnrSession({
        device: runtime.device,
        splatFile,
        loadedCloud,
        sharedScene: {
          sceneId: runtime.sceneId,
          resourceManager: runtime.sceneResourceManager,
        },
      });
    }

    const device = await ensureSplatPsnrWebGpuDevice(getWebGpuSplatRequiredLimitsForCloud(loadedCloud.cloud));
    signal.throwIfAborted();
    return createWebGpuSplatPsnrSession({ device, splatFile, loadedCloud });
  }

  const { loadGaussianCloudFromFile } = await import('../loaders/gaussianCloudLoader');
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
  return { dataIdentity, trainedSceneId: undefined, trainedSceneBuffer: undefined, renderSession };
}

export class SplatPsnrEvaluatorController {
  private lastHandledRequestId = 0;
  private activeTask: SplatPsnrTaskControl | null = null;
  private cachedRenderSession: SplatPsnrRenderSessionCache | null = null;
  private idlePoolTrimTimer: ReturnType<typeof setTimeout> | null = null;
  private autoPsnrDataIdentity: SplatPsnrDataIdentity | null = null;

  getAutoPsnrDataIdentity(): SplatPsnrDataIdentity | null {
    return this.autoPsnrDataIdentity;
  }

  setAutoPsnrDataIdentity(identity: SplatPsnrDataIdentity | null): void {
    this.autoPsnrDataIdentity = identity;
  }

  hasActiveTask(): boolean {
    return this.activeTask !== null;
  }

  clearIdlePoolTrimTimer = (): void => {
    if (this.idlePoolTrimTimer !== null) {
      clearTimeout(this.idlePoolTrimTimer);
      this.idlePoolTrimTimer = null;
    }
  };

  releaseCachedRenderSession = (renderSession?: SplatPsnrRenderSession | null): void => {
    this.clearIdlePoolTrimTimer();
    const cached = this.cachedRenderSession;
    if (cached && (!renderSession || cached.renderSession === renderSession)) {
      this.cachedRenderSession = null;
      try {
        cached.renderSession.dispose();
      } finally {
        cached.releaseBorrowed?.();
      }
      return;
    }

    renderSession?.dispose();
  };

  private scheduleIdlePoolTrim(): void {
    this.clearIdlePoolTrimTimer();
    this.idlePoolTrimTimer = setTimeout(() => {
      this.idlePoolTrimTimer = null;
      if (this.activeTask) return;
      const cached = this.cachedRenderSession;
      if (!cached) return;
      const trimPools = (cached.renderSession as SplatPsnrRenderSession & { trimPools?: () => void }).trimPools;
      if (typeof trimPools === 'function') {
        trimPools.call(cached.renderSession);
      } else {
        this.releaseCachedRenderSession();
      }
    }, PSNR_IDLE_POOL_TRIM_DELAY_MS);
  }

  private async getCachedRenderSession(task: SplatPsnrTaskControl): Promise<SplatPsnrRenderSession> {
    this.clearIdlePoolTrimTimer();
    const { dataIdentity } = task;
    const file = dataIdentity.splatFile;
    const cached = this.cachedRenderSession;
    if (
      cached &&
      matchesTrainedScene(cached, getTrainedScene(file)) &&
      hasSameSplatPsnrDataIdentity(cached.dataIdentity, dataIdentity)
    ) {
      return cached.renderSession;
    }

    this.releaseCachedRenderSession();
    const next = await createSplatPsnrRenderSession(task);
    // A cancelled task releases its late session without replacing the new task's cache.
    if (!task.cancelled) {
      this.cachedRenderSession = next;
    } else {
      try {
        next.renderSession.dispose();
      } finally {
        next.releaseBorrowed?.();
      }
    }
    return next.renderSession;
  }

  handleDeviceLoss(info: GPUDeviceLostInfo, snapshot: SplatPsnrEvaluatorSnapshot | null): string {
    const reason = getWebGpuDeviceLostMessage(info);
    if (this.activeTask && snapshot) {
      cancelSplatPsnrTask(this.activeTask, snapshot.actions, true, this.releaseCachedRenderSession, {
        addNotification: snapshot.addNotification,
        reason,
      });
      this.activeTask = null;
    }
    this.releaseCachedRenderSession();
    return reason;
  }

  reconcileActiveTask(params: {
    snapshot: SplatPsnrEvaluatorSnapshot | null;
    gpuPsnrAvailable: boolean;
    trainedScene: GpuGaussianSceneRef | undefined;
    fallbackActions: SplatPsnrTaskActions;
  }): void {
    const task = this.activeTask;
    if (!task) return;

    const { snapshot, gpuPsnrAvailable, trainedScene, fallbackActions } = params;
    if (!snapshot?.reconstruction || !snapshot.splatFile || !gpuPsnrAvailable) {
      const reason = !snapshot?.reconstruction
        ? 'reconstruction unloaded'
        : !snapshot.splatFile
          ? 'splat file unloaded'
          : 'GPU metrics became unavailable';
      cancelSplatPsnrTask(
        task,
        snapshot?.actions ?? fallbackActions,
        true,
        this.releaseCachedRenderSession,
        snapshot ? { addNotification: snapshot.addNotification, reason } : undefined
      );
      this.activeTask = null;
      return;
    }

    const nextIdentity = getSplatPsnrDataIdentity({
      reconstruction: snapshot.reconstruction,
      datasetIdentity: snapshot.datasetIdentity,
      splatFile: snapshot.splatFile,
      splatTransformKey: serializeSplatTransformKey(snapshot.splatTransform),
    });
    const cached = this.cachedRenderSession;
    const mismatchReason =
      getSplatPsnrDataIdentityMismatchReason(task.dataIdentity, nextIdentity) ??
      (cached && !matchesTrainedScene(cached, trainedScene) ? 'splat scene changed' : null);
    if (mismatchReason) {
      cancelSplatPsnrTask(task, snapshot.actions, true, this.releaseCachedRenderSession, {
        addNotification: snapshot.addNotification,
        reason: mismatchReason,
      });
      this.activeTask = null;
    }
  }

  reconcileCachedSession(params: {
    reconstruction: Reconstruction | null;
    datasetIdentity: DatasetState;
    splatFile?: File;
    splatTransformKey: string;
    gpuPsnrAvailable: boolean;
    trainedScene: GpuGaussianSceneRef | undefined;
  }): void {
    const cached = this.cachedRenderSession;
    if (!cached) return;

    const { reconstruction, datasetIdentity, splatFile, splatTransformKey, gpuPsnrAvailable, trainedScene } = params;
    if (!reconstruction || !splatFile || !gpuPsnrAvailable || !matchesTrainedScene(cached, trainedScene)) {
      this.releaseCachedRenderSession();
      return;
    }

    const nextIdentity = getSplatPsnrDataIdentity({
      reconstruction,
      datasetIdentity,
      splatFile,
      splatTransformKey,
    });
    if (getSplatPsnrDataIdentityMismatchReason(cached.dataIdentity, nextIdentity)) {
      this.releaseCachedRenderSession();
    }
  }

  handleComputeRequest(params: {
    snapshot: SplatPsnrEvaluatorSnapshot | null;
    featureReady: boolean;
    paged: boolean;
    fallbackActions: SplatPsnrTaskActions;
  }): void {
    const { snapshot, featureReady, paged, fallbackActions } = params;
    const request = snapshot?.splatPsnrComputeRequest;
    const nextRequestId = request?.id ?? 0;

    if (nextRequestId <= 0) {
      if (this.activeTask) {
        cancelSplatPsnrTask(
          this.activeTask,
          snapshot?.actions ?? fallbackActions,
          true,
          this.releaseCachedRenderSession,
          snapshot
            ? { addNotification: snapshot.addNotification, reason: 'compute request was cleared' }
            : undefined
        );
        this.activeTask = null;
      }
      this.lastHandledRequestId = 0;
      return;
    }

    if (paged && snapshot) {
      if (nextRequestId !== this.lastHandledRequestId) {
        this.lastHandledRequestId = nextRequestId;
        snapshot.actions.finishSplatPsnrCompute();
        snapshot.addNotification('info', PAGED_SPLAT_METRIC_REASON);
      }
      return;
    }

    if (
      !featureReady ||
      !snapshot?.reconstruction ||
      !snapshot.splatFile ||
      !snapshot.splatPsnrFrameReady ||
      !request
    ) {
      return;
    }

    if (nextRequestId === this.lastHandledRequestId) {
      return;
    }

    if (this.activeTask) {
      cancelSplatPsnrTask(this.activeTask, snapshot.actions, false, this.releaseCachedRenderSession);
    }

    // Surface unsupported-camera exclusions once per user-triggered compute.
    const selection = getSplatPsnrImageSelection(request, snapshot.reconstruction);
    const exclusionNotice = getSplatPsnrExclusionNotice(selection);
    if (exclusionNotice) {
      snapshot.addNotification(exclusionNotice.type, exclusionNotice.message);
    }
    if (selection.selectedIsUnsupported) {
      this.activeTask = null;
      this.lastHandledRequestId = nextRequestId;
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
      getRenderSession: () => this.getCachedRenderSession(task),
      releaseRenderSession: this.releaseCachedRenderSession,
    };

    this.clearIdlePoolTrimTimer();
    this.activeTask = task;
    this.lastHandledRequestId = nextRequestId;

    void runSplatPsnrTask(task, taskSnapshot, (finishedTask) => {
      if (this.activeTask !== finishedTask) {
        return;
      }
      this.activeTask = null;
      taskSnapshot.actions.finishSplatPsnrCompute();
      this.scheduleIdlePoolTrim();
    });
  }

  dispose(): void {
    const task = this.activeTask;
    if (task) {
      task.cancelled = true;
      task.mediaController.abort();
      if (task.renderSession) {
        this.releaseCachedRenderSession(task.renderSession);
        task.renderSession = null;
      }
    }
    this.releaseCachedRenderSession();
    this.activeTask = null;
    this.lastHandledRequestId = 0;
  }
}
