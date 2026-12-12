import type { GaussianCloud } from '../gaussianCloud';
import {
  GaussianSceneResourceManager,
} from './gaussianSceneResourceManager';
import type { WebGpuGaussianSceneUploadAsyncOptions } from './gaussianSceneResources';
import {
  createSplatRenderSession,
  type SplatCameraFrame,
  type SplatRenderSession,
  type SplatRenderSessionOptions,
} from './gaussianRenderer';
import {
  initializeWebGpuSplatDevice,
  type WebGpuSplatDeviceHandle,
  type WebGpuSplatDeviceOptions,
} from './webGpuSplatDevice';
import type { WebGpuSplatRequiredLimits } from './webGpuSplatLimits';
import {
  getWebGpuSplatDefaultBackgroundColor,
} from './splatRenderBackground';
import { getWebGpuSplatRequiredLimitsForCloud } from './webGpuSplatLimits';
import {
  createWebGpuSh0FallbackCloud,
  getWebGpuCloudFallbackErrorMessage,
  shouldRetryWebGpuCloudWithSh0,
} from './webGpuCloudFallback';
import {
  registerVisibleWebGpuSplatSharedRuntime,
} from './visibleSplatRuntimeRegistry';

const MAX_VISIBLE_SPLAT_IN_FLIGHT_RENDERS = 2;
const VISIBLE_SPLAT_UPLOAD_CHUNK_BYTES = 64 * 1024 * 1024;
const VISIBLE_SPLAT_SORT_ALGORITHM: NonNullable<SplatRenderSessionOptions['sortAlgorithm']> = 'radix-16bit';
const VISIBLE_SPLAT_OUTPUT_ALGORITHM: NonNullable<SplatRenderSessionOptions['outputAlgorithm']> = 'composite';

export interface VisibleWebGpuSplatCloudOptions {
  sceneId: string;
  labelPrefix?: string;
  onUploadProgress?: WebGpuGaussianSceneUploadAsyncOptions['onProgress'];
}

export interface VisibleWebGpuSplatRendererAdapter {
  /** Null is a valid empty view, distinct from a renderer that is still loading. */
  loadCloud: (cloud: GaussianCloud | null, options: VisibleWebGpuSplatCloudOptions) => Promise<void>;
  setFrameSnapshot: (frame: SplatCameraFrame) => void;
  render: () => void;
  captureFrame: () => Promise<HTMLCanvasElement>;
  dispose: () => void;
}

interface FrameCapture {
  resolve: (canvas: HTMLCanvasElement) => void;
  reject: (error: unknown) => void;
}

export interface VisibleWebGpuSplatRendererAdapterDeps {
  adapter?: WebGpuSplatDeviceOptions['adapter'];
  signal?: AbortSignal;
  initializeDevice?: (
    canvas: HTMLCanvasElement,
    options?: WebGpuSplatDeviceOptions
  ) => Promise<WebGpuSplatDeviceHandle>;
  createSceneResourceManager?: () => GaussianSceneResourceManager;
  createRenderSession?: (options: SplatRenderSessionOptions) => SplatRenderSession;
  requiredLimits?: Partial<WebGpuSplatRequiredLimits> | null;
  onFirstFrame?: () => void;
  onError?: (reason: string) => void;
  onShFallback?: (reason: string) => void;
}

export type LoadedVisibleWebGpuSplatRendererAdapterDeps =
  Omit<VisibleWebGpuSplatRendererAdapterDeps, 'requiredLimits'>;

export async function createLoadedVisibleWebGpuSplatRendererAdapter(
  canvas: HTMLCanvasElement,
  cloud: GaussianCloud,
  cloudOptions: VisibleWebGpuSplatCloudOptions,
  deps: LoadedVisibleWebGpuSplatRendererAdapterDeps = {}
): Promise<VisibleWebGpuSplatRendererAdapter> {
  try {
    return await createLoadedVisibleWebGpuSplatRendererAdapterForCloud(
      canvas,
      cloud,
      cloudOptions,
      deps
    );
  } catch (error) {
    if (deps.signal?.aborted || !shouldRetryWebGpuCloudWithSh0(error, cloud)) {
      throw error;
    }

    const fallbackCloud = createWebGpuSh0FallbackCloud(cloud);
    const reason = getWebGpuCloudFallbackErrorMessage(error);
    deps.onShFallback?.(reason);
    return createLoadedVisibleWebGpuSplatRendererAdapterForCloud(
      canvas,
      fallbackCloud,
      cloudOptions,
      deps
    );
  }
}

async function createLoadedVisibleWebGpuSplatRendererAdapterForCloud(
  canvas: HTMLCanvasElement,
  cloud: GaussianCloud,
  cloudOptions: VisibleWebGpuSplatCloudOptions,
  deps: LoadedVisibleWebGpuSplatRendererAdapterDeps
): Promise<VisibleWebGpuSplatRendererAdapter> {
  const adapter = await createVisibleWebGpuSplatRendererAdapter(canvas, {
    ...deps,
    requiredLimits: getWebGpuSplatRequiredLimitsForCloud(cloud),
  });

  try {
    deps.signal?.throwIfAborted();
    await adapter.loadCloud(cloud, cloudOptions);
  } catch (error) {
    adapter.dispose();
    throw error;
  }

  return adapter;
}

export async function createVisibleWebGpuSplatRendererAdapter(
  canvas: HTMLCanvasElement,
  deps: VisibleWebGpuSplatRendererAdapterDeps = {}
): Promise<VisibleWebGpuSplatRendererAdapter> {
  const initializeDevice = deps.initializeDevice ?? initializeWebGpuSplatDevice;
  let adapter: DefaultVisibleWebGpuSplatRendererAdapter | null = null;
  const deviceHandle = await initializeDevice(canvas, {
    adapter: deps.adapter,
    signal: deps.signal,
    alphaMode: 'opaque',
    requiredLimits: deps.requiredLimits,
    onDeviceLost: (info) => {
      adapter?.handleDeviceLost(info);
    },
  });

  adapter = new DefaultVisibleWebGpuSplatRendererAdapter({
    canvas,
    deviceHandle,
    createSceneResourceManager: deps.createSceneResourceManager,
    createRenderSession: deps.createRenderSession,
    onFirstFrame: deps.onFirstFrame,
    onError: deps.onError,
  });
  return adapter;
}

interface DefaultVisibleWebGpuSplatRendererAdapterOptions {
  canvas: HTMLCanvasElement;
  deviceHandle: WebGpuSplatDeviceHandle;
  createSceneResourceManager?: () => GaussianSceneResourceManager;
  createRenderSession?: (options: SplatRenderSessionOptions) => SplatRenderSession;
  onFirstFrame?: () => void;
  onError?: (reason: string) => void;
}

class DefaultVisibleWebGpuSplatRendererAdapter implements VisibleWebGpuSplatRendererAdapter {
  private readonly canvas: HTMLCanvasElement;
  private readonly deviceHandle: WebGpuSplatDeviceHandle;
  private readonly sceneResourceManager: GaussianSceneResourceManager;
  private readonly createRenderSession: (options: SplatRenderSessionOptions) => SplatRenderSession;
  private readonly onFirstFrame?: () => void;
  private readonly onError?: (reason: string) => void;
  // undefined before a load or after disposal, null for an empty frustum.
  private session: SplatRenderSession | null | undefined;
  private emptyFramePending = false;
  private unsubscribeFirstFrame: (() => void) | null = null;
  private frame: SplatCameraFrame | null = null;
  private inFlightRenders = 0;
  private inFlightViewport: SplatViewportSize | null = null;
  private renderQueued = false;
  private rendering = false;
  private pendingCaptures: FrameCapture[] = [];
  private unregisterSharedRuntime: (() => void) | null = null;
  private disposed = false;
  private failed = false;

  constructor({
    canvas,
    deviceHandle,
    createSceneResourceManager,
    createRenderSession,
    onFirstFrame,
    onError,
  }: DefaultVisibleWebGpuSplatRendererAdapterOptions) {
    this.canvas = canvas;
    this.deviceHandle = deviceHandle;
    this.sceneResourceManager = createSceneResourceManager?.() ?? new GaussianSceneResourceManager();
    this.createRenderSession = createRenderSession ?? createSplatRenderSession;
    this.onFirstFrame = onFirstFrame;
    this.onError = onError;
  }

  async loadCloud(cloud: GaussianCloud | null, options: VisibleWebGpuSplatCloudOptions): Promise<void> {
    this.assertUsable();
    if (!cloud) {
      this.disposeRendererResources();
      this.session = null;
      this.emptyFramePending = true;
      if (this.frame) this.render();
      return;
    }

    const scene = await this.acquireScene(cloud, options);
    if (this.disposed || this.failed) {
      scene.release();
      return;
    }

    this.assertUsable();
    try {
      const session = this.createRenderSession({
        device: this.deviceHandle.device,
        scene,
        format: this.deviceHandle.format,
        canvasContext: this.deviceHandle.context,
        width: this.frame?.viewport.pixelWidth ?? getCanvasPixelWidth(this.canvas),
        height: this.frame?.viewport.pixelHeight ?? getCanvasPixelHeight(this.canvas),
        backgroundColor: getWebGpuSplatDefaultBackgroundColor(),
        outputAlgorithm: VISIBLE_SPLAT_OUTPUT_ALGORITHM,
        sortAlgorithm: VISIBLE_SPLAT_SORT_ALGORITHM,
      });

      this.replaceSession(session, options.sceneId);
      if (this.frame) {
        this.render();
      }
    } catch (error) {
      scene.release();
      throw error;
    }
  }

  private acquireScene(
    cloud: GaussianCloud,
    options: VisibleWebGpuSplatCloudOptions
  ): Promise<ReturnType<GaussianSceneResourceManager['acquire']>> | ReturnType<GaussianSceneResourceManager['acquire']> {
    const resource = {
      sceneId: options.sceneId,
      cloud,
      labelPrefix: options.labelPrefix,
    };

    if (typeof this.sceneResourceManager.acquireAsync === 'function') {
      return this.sceneResourceManager.acquireAsync(this.deviceHandle.device, resource, {
        labelPrefix: options.labelPrefix,
        maxChunkBytes: VISIBLE_SPLAT_UPLOAD_CHUNK_BYTES,
        onProgress: options.onUploadProgress,
      });
    }

    return this.sceneResourceManager.acquire(this.deviceHandle.device, resource);
  }

  setFrameSnapshot(frame: SplatCameraFrame): void {
    if (this.disposed || this.failed) {
      return;
    }

    const frameChanged = !this.frame || (this.session === null
      ? !sameViewportSize(this.frame.viewport, frame.viewport)
      : !sameSplatCameraFrame(this.frame, frame));
    this.frame = frame;
    if (this.session === undefined || !frameChanged) {
      return;
    }

    this.render();
  }

  render(): void {
    if (this.disposed || this.failed || this.session === undefined || !this.frame) {
      return;
    }

    this.renderQueued = true;
    if (!this.rendering) {
      void this.flushRenderQueue();
    }
  }

  captureFrame(): Promise<HTMLCanvasElement> {
    if (this.disposed || this.failed || this.session === undefined || !this.frame) {
      return Promise.reject(new Error('The splat view is not ready to capture.'));
    }
    return new Promise((resolve, reject) => {
      this.pendingCaptures.push({ resolve, reject });
      this.render();
    });
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.renderQueued = false;
    this.rejectPendingCaptures(new Error('The splat view changed before it could be captured.'));
    this.disposeRendererResources();
    this.deviceHandle.dispose();
  }

  handleDeviceLost(info: GPUDeviceLostInfo): void {
    if (this.disposed) {
      return;
    }

    this.fail(getDeviceLostReason(info));
  }

  private replaceSession(session: SplatRenderSession, sceneId: string): void {
    this.disposeRendererResources();
    this.session = session;
    this.unregisterSharedRuntime = registerVisibleWebGpuSplatSharedRuntime({
      sceneId,
      device: this.deviceHandle.device,
      sceneResourceManager: this.sceneResourceManager,
    });
    this.unsubscribeFirstFrame = session.onFirstFrame(() => {
      this.onFirstFrame?.();
    });
  }

  private renderEmptyFrame(): void {
    const { device, context } = this.deviceHandle;
    const encoder = device.createCommandEncoder();
    encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: getWebGpuSplatDefaultBackgroundColor(),
        loadOp: 'clear',
        storeOp: 'store',
      }],
    }).end();
    device.queue.submit([encoder.finish()]);
    if (this.emptyFramePending) {
      this.emptyFramePending = false;
      this.onFirstFrame?.();
    }
  }

  private async flushRenderQueue(): Promise<void> {
    if (this.rendering) {
      return;
    }

    this.rendering = true;
    try {
      while (this.renderQueued && !this.disposed && !this.failed) {
        const session = this.session;
        const frame = this.frame;
        if (session === undefined || !frame) {
          this.renderQueued = false;
          continue;
        }
        if (!this.canSubmitFrame(frame)) {
          break;
        }

        this.renderQueued = false;
        session?.setCamera(frame);
        this.beginSubmittedFrame(frame);
        const captures = this.pendingCaptures.splice(0);
        try {
          if (session) await session.renderToCanvas({ completion: 'submitted' });
          else this.renderEmptyFrame();
          this.completeFrameCaptures(captures);
        } catch (error) {
          captures.forEach(capture => capture.reject(error));
          this.completeSubmittedFrame();
          throw error;
        }
        this.trackSubmittedFrameCompletion();
      }
    } catch (error) {
      this.fail(error);
    } finally {
      this.rendering = false;
      if (this.renderQueued && this.canSubmitQueuedFrame()) {
        void this.flushRenderQueue();
      }
    }
  }

  private canSubmitQueuedFrame(): boolean {
    return Boolean(
      !this.disposed
      && !this.failed
      && this.session !== undefined
      && this.frame
      && this.canSubmitFrame(this.frame)
    );
  }

  private completeFrameCaptures(captures: FrameCapture[]): void {
    if (!captures.length) return;
    try {
      this.assertUsable();
      const copy = document.createElement('canvas');
      copy.width = this.canvas.width;
      copy.height = this.canvas.height;
      const context = copy.getContext('2d');
      if (!context) throw new Error('Image capture is unavailable in this browser.');
      // Copy immediately after submission, before presentation discards the GPU canvas texture.
      context.drawImage(this.canvas, 0, 0);
      captures.forEach(capture => capture.resolve(copy));
    } catch (error) {
      captures.forEach(capture => capture.reject(error));
    }
  }

  private rejectPendingCaptures(error: unknown): void {
    this.pendingCaptures.splice(0).forEach(capture => capture.reject(error));
  }

  private canSubmitFrame(frame: SplatCameraFrame): boolean {
    if (this.inFlightRenders >= MAX_VISIBLE_SPLAT_IN_FLIGHT_RENDERS) {
      return false;
    }

    return !this.inFlightViewport || sameViewportSize(this.inFlightViewport, frame.viewport);
  }

  private beginSubmittedFrame(frame: SplatCameraFrame): void {
    this.inFlightRenders += 1;
    this.inFlightViewport = getViewportSize(frame.viewport);
  }

  private trackSubmittedFrameCompletion(): void {
    void waitForSubmittedWork(this.deviceHandle.device)
      .catch((error: unknown) => {
        this.fail(error);
      })
      .finally(() => {
        this.completeSubmittedFrame();
        if (this.renderQueued && this.canSubmitQueuedFrame()) {
          void this.flushRenderQueue();
        }
      });
  }

  private completeSubmittedFrame(): void {
    this.inFlightRenders = Math.max(0, this.inFlightRenders - 1);
    if (this.inFlightRenders === 0) {
      this.inFlightViewport = null;
    }
  }

  private fail(error: unknown): void {
    if (this.disposed || this.failed) {
      return;
    }

    this.failed = true;
    this.disposed = true;
    this.renderQueued = false;
    this.rejectPendingCaptures(error);
    this.inFlightRenders = 0;
    this.inFlightViewport = null;
    this.disposeRendererResources();
    this.deviceHandle.dispose();
    this.onError?.(errorToReason(error));
  }

  private disposeRendererResources(): void {
    this.unregisterSharedRuntime?.();
    this.unregisterSharedRuntime = null;
    this.unsubscribeFirstFrame?.();
    this.unsubscribeFirstFrame = null;
    this.session?.dispose();
    this.session = undefined;
    this.emptyFramePending = false;
  }

  private assertUsable(): void {
    if (this.disposed) {
      throw new Error('Visible WebGPU splat renderer has been disposed');
    }
    if (this.failed) {
      throw new Error('Visible WebGPU splat renderer has failed');
    }
  }
}

function getCanvasPixelWidth(canvas: HTMLCanvasElement): number {
  return Math.max(1, Math.trunc(canvas.width || canvas.clientWidth || 1));
}

function getCanvasPixelHeight(canvas: HTMLCanvasElement): number {
  return Math.max(1, Math.trunc(canvas.height || canvas.clientHeight || 1));
}

interface SplatViewportSize {
  pixelWidth: number;
  pixelHeight: number;
}

function getViewportSize(viewport: SplatCameraFrame['viewport']): SplatViewportSize {
  return {
    pixelWidth: viewport.pixelWidth,
    pixelHeight: viewport.pixelHeight,
  };
}

function sameViewportSize(a: SplatViewportSize, b: SplatCameraFrame['viewport']): boolean {
  return a.pixelWidth === b.pixelWidth && a.pixelHeight === b.pixelHeight;
}

function sameSplatCameraFrame(a: SplatCameraFrame, b: SplatCameraFrame): boolean {
  return sameSplatViewport(a.viewport, b.viewport)
    && a.camera.kind === b.camera.kind
    && a.camera.near === b.camera.near
    && a.camera.far === b.camera.far
    && sameNumberArray(a.camera.position, b.camera.position)
    && sameNumberArray(a.camera.viewMatrix, b.camera.viewMatrix)
    && sameNumberArray(a.camera.projectionMatrix, b.camera.projectionMatrix)
    && sameNumberArray(a.camera.worldMatrix, b.camera.worldMatrix);
}

function sameSplatViewport(a: SplatCameraFrame['viewport'], b: SplatCameraFrame['viewport']): boolean {
  return a.cssWidth === b.cssWidth
    && a.cssHeight === b.cssHeight
    && a.pixelWidth === b.pixelWidth
    && a.pixelHeight === b.pixelHeight
    && a.dpr === b.dpr;
}

function sameNumberArray(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) {
    return false;
  }

  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

async function waitForSubmittedWork(device: GPUDevice): Promise<void> {
  const queue = (device as GPUDevice & { queue?: GPUQueue & {
    onSubmittedWorkDone?: () => Promise<void>;
  } }).queue;
  await queue?.onSubmittedWorkDone?.();
}

function errorToReason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function getDeviceLostReason(info: GPUDeviceLostInfo): string {
  const detail = info.message || info.reason;
  return detail ? `WebGPU device lost: ${detail}` : 'WebGPU device lost';
}
