import type { GaussianCloud } from '../gaussianCloud';
import type { PackedWebGpuGaussianCloud } from './gaussianCloudPacking';
import {
  GaussianSceneResourceManager,
  type GpuGaussianSceneRef,
} from './gaussianSceneResourceManager';
import type { WebGpuGaussianSceneUploadAsyncOptions } from './gaussianSceneResources';
import type { SplatCameraFrame, SplatRenderSession, SplatRenderSessionOptions } from './gaussianRenderer';
import { createSplatCanvasSession, sameSplatCameraFrame, type SplatCanvasSession } from './splatCanvasSession';
import {
  attachWebGpuSplatCanvas,
  initializeWebGpuSplatDevice,
  type WebGpuSplatCanvasHandle,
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
  onSceneRendered?: () => void;
}

export interface VisibleWebGpuSplatRendererAdapter {
  /** Null is a valid empty view, distinct from a renderer that is still loading. */
  loadCloud: (cloud: GaussianCloud | null, options: VisibleWebGpuSplatCloudOptions) => Promise<void>;
  loadPackedCloud?: (packed: PackedWebGpuGaussianCloud | null, options: VisibleWebGpuSplatCloudOptions) => Promise<void>;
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
    deps.signal?.throwIfAborted();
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

  try {
    deps.signal?.throwIfAborted();
    adapter = new DefaultVisibleWebGpuSplatRendererAdapter({ ...deps, canvas, deviceHandle });
    return adapter;
  } catch (error) {
    deviceHandle.dispose();
    throw error;
  }
}

/** The trainer retains the scene and device; this view owns only its session and canvas. */
export function createResidentVisibleWebGpuSplatRendererAdapter(
  canvas: HTMLCanvasElement,
  scene: GpuGaussianSceneRef,
  deps: Pick<VisibleWebGpuSplatRendererAdapterDeps, 'createRenderSession' | 'onFirstFrame' | 'onError'> = {}
): VisibleWebGpuSplatRendererAdapter {
  const deviceHandle = attachWebGpuSplatCanvas(canvas, scene.device, {
    alphaMode: 'opaque',
    onDeviceLost: info => adapter.handleDeviceLost(info),
  });
  const adapter = new DefaultVisibleWebGpuSplatRendererAdapter({ ...deps, canvas, deviceHandle });
  try {
    adapter.attachScene(scene, scene.sceneId);
    return adapter;
  } catch (error) {
    adapter.dispose();
    throw error;
  }
}

interface DefaultVisibleWebGpuSplatRendererAdapterOptions extends Pick<VisibleWebGpuSplatRendererAdapterDeps,
  'signal' | 'createSceneResourceManager' | 'createRenderSession' | 'onFirstFrame' | 'onError'> {
  canvas: HTMLCanvasElement;
  deviceHandle: WebGpuSplatCanvasHandle;
}

class DefaultVisibleWebGpuSplatRendererAdapter implements VisibleWebGpuSplatRendererAdapter {
  private readonly canvas: HTMLCanvasElement;
  private readonly deviceHandle: WebGpuSplatCanvasHandle;
  private sceneResourceManager?: GaussianSceneResourceManager;
  private readonly canvasSession: SplatCanvasSession;
  private readonly signal?: AbortSignal;
  private readonly onFirstFrame?: () => void;
  private readonly onError?: (reason: string) => void;
  private emptyFramePending = false;
  private frame: SplatCameraFrame | null = null;
  private inFlightRenders = 0;
  private inFlightViewport: SplatViewportSize | null = null;
  private renderQueued = false;
  private rendering = false;
  private pendingCaptures: FrameCapture[] = [];
  private unregisterSharedRuntime: (() => void) | null = null;
  private disposed = false;

  constructor({
    canvas,
    deviceHandle,
    signal,
    createSceneResourceManager,
    createRenderSession,
    onFirstFrame,
    onError,
  }: DefaultVisibleWebGpuSplatRendererAdapterOptions) {
    this.canvas = canvas;
    this.deviceHandle = deviceHandle;
    this.sceneResourceManager = createSceneResourceManager?.();
    this.canvasSession = createSplatCanvasSession(canvas, deviceHandle, {
      createRenderSession,
      onFirstFrame,
      backgroundColor: getWebGpuSplatDefaultBackgroundColor(),
      outputAlgorithm: VISIBLE_SPLAT_OUTPUT_ALGORITHM,
      sortAlgorithm: VISIBLE_SPLAT_SORT_ALGORITHM,
    });
    this.signal = signal;
    this.onFirstFrame = onFirstFrame;
    this.onError = onError;
    signal?.addEventListener('abort', this.dispose, { once: true });
  }

  async loadCloud(cloud: GaussianCloud | null, options: VisibleWebGpuSplatCloudOptions): Promise<void> {
    this.assertUsable();
    const scene = cloud && await this.acquireScene(cloud, options);
    if (this.disposed) {
      scene?.release();
      return;
    }
    this.attachScene(scene, options.sceneId, options.onSceneRendered);
  }

  async loadPackedCloud(packed: PackedWebGpuGaussianCloud | null, options: VisibleWebGpuSplatCloudOptions): Promise<void> {
    this.assertUsable();
    const scene = packed && await this.acquirePackedScene(packed, options);
    if (this.disposed) {
      scene?.release();
      return;
    }
    this.attachScene(scene, options.sceneId, options.onSceneRendered);
  }

  attachScene(scene: GpuGaussianSceneRef | null, sceneId: string, onSceneRendered?: () => void): void {
    this.detachView();
    this.emptyFramePending = !scene;
    if (scene) this.canvasSession.setScene(scene, this.frame, onSceneRendered);
    else this.canvasSession.setEmpty();

    // Only uploaded clouds use the metadata-keyed cache. Training views and
    // metrics borrow their scene by exact File identity.
    if (scene && this.sceneResourceManager) {
      this.unregisterSharedRuntime = registerVisibleWebGpuSplatSharedRuntime({
        sceneId,
        device: this.deviceHandle.device,
        sceneResourceManager: this.sceneResourceManager,
      });
    }
    // A new page or a handoff must draw even if the camera hasn't moved.
    if (this.frame) this.render();
  }

  private acquireScene(
    cloud: GaussianCloud,
    options: VisibleWebGpuSplatCloudOptions
  ): Promise<ReturnType<GaussianSceneResourceManager['acquire']>> | ReturnType<GaussianSceneResourceManager['acquire']> {
    this.sceneResourceManager ??= new GaussianSceneResourceManager();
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
        signal: this.signal,
      });
    }

    return this.sceneResourceManager.acquire(this.deviceHandle.device, resource);
  }

  private acquirePackedScene(
    packed: PackedWebGpuGaussianCloud,
    options: VisibleWebGpuSplatCloudOptions
  ): Promise<GpuGaussianSceneRef> {
    this.sceneResourceManager ??= new GaussianSceneResourceManager();
    return this.sceneResourceManager.acquirePackedAsync(this.deviceHandle.device, {
      sceneId: options.sceneId,
      packed,
      labelPrefix: options.labelPrefix,
    }, {
      labelPrefix: options.labelPrefix,
      maxChunkBytes: VISIBLE_SPLAT_UPLOAD_CHUNK_BYTES,
      onProgress: options.onUploadProgress,
      signal: this.signal,
    });
  }

  setFrameSnapshot(frame: SplatCameraFrame): void {
    if (this.disposed) return;

    const session = this.canvasSession.current;
    const frameChanged = !this.frame || (session === null
      ? !sameViewportSize(this.frame.viewport, frame.viewport)
      : !sameSplatCameraFrame(this.frame, frame));
    this.frame = frame;
    if (session === undefined || !frameChanged) {
      return;
    }

    this.render();
  }

  render(): void {
    if (this.disposed || this.canvasSession.current === undefined || !this.frame) {
      return;
    }

    this.renderQueued = true;
    if (!this.rendering) {
      void this.flushRenderQueue();
    }
  }

  captureFrame(): Promise<HTMLCanvasElement> {
    if (this.disposed || this.canvasSession.current === undefined || !this.frame) {
      return Promise.reject(new Error('The splat view is not ready to capture.'));
    }
    return new Promise((resolve, reject) => {
      this.pendingCaptures.push({ resolve, reject });
      this.render();
    });
  }

  dispose = (): void => {
    if (!this.disposed) this.close();
  };

  handleDeviceLost(info: GPUDeviceLostInfo): void {
    this.fail(getDeviceLostReason(info));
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
      while (this.renderQueued && !this.disposed) {
        const session = this.canvasSession.current;
        const frame = this.frame;
        if (session === undefined || !frame) {
          this.renderQueued = false;
          continue;
        }
        if (!this.canSubmitFrame(frame)) {
          break;
        }

        this.renderQueued = false;
        this.beginSubmittedFrame(frame);
        // Keep captures reachable during submission so cancellation rejects them
        // immediately. Later requests still need a fresh frame of their own.
        const captureCount = this.pendingCaptures.length;
        try {
          if (session) await session.draw(frame, { completion: 'submitted' });
          else this.renderEmptyFrame();
        } catch (error) {
          this.completeSubmittedFrame();
          if (session === this.canvasSession.current) throw error;
          continue;
        }
        if (this.disposed) return;
        if (captureCount && session === this.canvasSession.current) {
          this.completeFrameCaptures(this.pendingCaptures.splice(0, captureCount));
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
      && this.canvasSession.current !== undefined
      && this.frame
      && this.canSubmitFrame(this.frame)
    );
  }

  private completeFrameCaptures(captures: FrameCapture[]): void {
    try {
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
    if (this.disposed) return;
    this.close(error);
    this.onError?.(errorToReason(error));
  }

  private close(error?: unknown): void {
    this.disposed = true;
    this.signal?.removeEventListener('abort', this.dispose);
    this.renderQueued = false;
    this.detachView(error);
    this.canvasSession.dispose();
  }

  private detachView(error?: unknown): void {
    this.unregisterSharedRuntime?.();
    this.unregisterSharedRuntime = null;
    if (this.pendingCaptures.length) {
      const reason = error ?? new Error('The splat view changed before it could be captured.');
      this.pendingCaptures.forEach(capture => capture.reject(reason));
      this.pendingCaptures.length = 0;
    }
  }

  private assertUsable(): void {
    if (this.disposed) {
      throw new Error('Visible WebGPU splat renderer has been disposed');
    }
  }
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
