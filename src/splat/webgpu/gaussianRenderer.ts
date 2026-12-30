import {
  BillboardRasterModule,
  CompositeOutputModule,
  PreprocessProjectionModule,
  RadixSortModule,
  createRenderTargets,
  destroyRenderTargets,
  type GPUCompositeUniforms,
  type GPUOutputAlgorithm,
  type GPUOutputModule,
  type GPUProjectionAlgorithm,
  type GPUProjectionModule,
  type GPUProjectionUniforms,
  type GPURasterAlgorithm,
  type GPURasterModule,
  type GPURasterUniforms,
  type GPUSortAlgorithm,
  type GPUSortModule,
  type RenderTargets,
} from 'gs-toolbox';
import type { WebGpuSplatCameraFrame } from './cameraFrames';
import type { WebGpuGaussianCloudBounds } from '../core/gaussianCloudPacking';
import type { GpuGaussianSceneRef } from '../core/gaussianSceneResourceManager';
import {
  assertWebGpuDeviceMeetsSplatRequiredLimits,
  getWebGpuSplatRendererRequiredLimitsForCount,
} from '../core/webGpuSplatLimits';
import {
  noopWebGpuSplatDebugCounterRelease,
  trackWebGpuSplatDebugCounter,
} from '../core/webGpuSplatDebugCounters';
import {
  getWebGpuSplatTelemetryElapsedMs,
  nowWebGpuSplatTelemetryMs,
  recordWebGpuSplatTelemetryEvent,
} from '../core/webGpuSplatTelemetry';
import {
  GPU_BUFFER_USAGE_COPY_DST,
  GPU_BUFFER_USAGE_COPY_SRC,
  GPU_BUFFER_USAGE_STORAGE,
  requireNonNegativeInteger as requireNonNegativeInt,
  requirePositiveInteger as requirePositiveInt,
} from '../core/webGpuConstants';
import {
  getWebGpuSplatDefaultBackgroundColor,
  type WebGpuSplatBackgroundColor,
} from './splatRenderBackground';

const MIN_GPU_BUFFER_BYTES = 16;
const SPLAT_DATA_BYTES = 48;
const U32_BYTES = Uint32Array.BYTES_PER_ELEMENT;
const OFFSCREEN_RENDER_TARGET_FORMAT: GPUTextureFormat = 'rgba16float';
const MIN_PERSPECTIVE_CULL_NEAR = 1e-6;
const DEFAULT_PERSPECTIVE_CULL_NEAR = 0.001;
const DEFAULT_ORTHO_CULL_NEAR = -1e30;

export type SplatRenderReadyState = 'idle' | 'initializing' | 'ready' | 'failed';
export type SplatCameraFrame = WebGpuSplatCameraFrame;

export interface SplatRendererPipelineBuffers {
  splatData: GPUBuffer;
  depths: GPUBuffer;
  indices: GPUBuffer;
}

export type SplatRenderCompletion = 'submitted' | 'completed';

export interface SplatRenderToTextureOptions {
  completion?: SplatRenderCompletion;
  /** In-place position updates invalidate depth order even for a stationary camera. */
  positionsChanged?: boolean;
}

export interface SplatRenderSession {
  setScene?: (scene: GpuGaussianSceneRef, frame?: SplatCameraFrame | null, onSceneRendered?: () => void) => void;
  setCamera: (frame: SplatCameraFrame) => void;
  setBackgroundColor: (backgroundColor: WebGpuSplatBackgroundColor) => void;
  resize: (pixelWidth: number, pixelHeight: number) => void;
  renderToCanvas: (options?: SplatRenderToTextureOptions) => Promise<void>;
  renderToTexture: (target: GPUTexture, options?: SplatRenderToTextureOptions) => Promise<void>;
  encodeRenderToTexture?: (
    encoder: GPUCommandEncoder,
    target: GPUTexture,
    options?: SplatRenderToTextureOptions
  ) => void;
  getReadyState: () => SplatRenderReadyState;
  onFirstFrame: (callback: () => void) => () => void;
  dispose: () => void;
}

export interface SplatRenderSessionOptions {
  device: GPUDevice;
  scene: GpuGaussianSceneRef;
  format: GPUTextureFormat;
  canvasContext?: GPUCanvasContext | null;
  width?: number;
  height?: number;
  backgroundColor?: WebGpuSplatBackgroundColor;
  directRgba16Float?: boolean;
  projectionAlgorithm?: GPUProjectionAlgorithm;
  sortAlgorithm?: GPUSortAlgorithm;
  rasterAlgorithm?: GPURasterAlgorithm;
  outputAlgorithm?: GPUOutputAlgorithm;
  debugValidation?: boolean;
  deps?: SplatRenderSessionDeps;
}

export interface SplatRenderSessionDeps {
  createProjectionModule?: (algorithm: GPUProjectionAlgorithm, device: GPUDevice) => GPUProjectionModule;
  createSortModule?: (algorithm: GPUSortAlgorithm, device: GPUDevice) => GPUSortModule;
  createRasterModule?: (algorithm: GPURasterAlgorithm, device: GPUDevice) => GPURasterModule;
  createOutputModule?: (algorithm: GPUOutputAlgorithm, device: GPUDevice) => GPUOutputModule;
  createRenderTargets?: typeof createRenderTargets;
  destroyRenderTargets?: typeof destroyRenderTargets;
}

export function createSplatRenderSession(options: SplatRenderSessionOptions): SplatRenderSession {
  return new DefaultSplatRenderSession(options);
}

class DefaultSplatRenderSession implements SplatRenderSession {
  private readonly device: GPUDevice;
  private scene: GpuGaussianSceneRef;
  private configuredCount: number;
  private configuredShDegree: number;
  private readonly format: GPUTextureFormat;
  private readonly canvasContext: GPUCanvasContext | null;
  private backgroundColor: WebGpuSplatBackgroundColor;
  private readonly directRgba16Float: boolean;
  private readonly destroyRenderTargets: typeof destroyRenderTargets;
  private readonly renderTargetsFactory: typeof createRenderTargets;
  private readonly createOutputModule: (algorithm: GPUOutputAlgorithm, device: GPUDevice) => GPUOutputModule;
  private readonly outputAlgorithm: GPUOutputAlgorithm;
  private readonly projectionModule: GPUProjectionModule;
  private readonly sortModule: GPUSortModule;
  private readonly rasterModule: GPURasterModule;
  private outputModule: GPUOutputModule | null = null;
  private readonly debugValidation: boolean;
  private pipelineBuffers: SplatRendererPipelineBuffers;
  private pipelineCapacity: number;
  private readonly firstFrameCallbacks = new Set<() => void>();
  private releaseRenderSessionCounter = noopWebGpuSplatDebugCounterRelease;
  private releasePipelineBufferCounters = noopWebGpuSplatDebugCounterRelease;
  private releaseRenderTargetTextureCounters = noopWebGpuSplatDebugCounterRelease;
  private renderTargets: RenderTargets | null = null;
  private frame: SplatCameraFrame | null = null;
  private sortedDepthAxis: Vec3Tuple | null = null;
  private sortedNearClamped = false;
  private sortedNearPlane = 0;
  private sortedViewDepthOffset = 0;
  private configuredOutputFormat: GPUTextureFormat | null = null;
  private configuredOutputTargets: RenderTargets | null = null;
  private lastOutW = 0;
  private lastOutH = 0;
  private lastOutBg: WebGpuSplatBackgroundColor | null = null;
  private readonly pendingSceneRenderedCallbacks: Array<() => void> = [];
  private readonly createdAtMs = nowWebGpuSplatTelemetryMs();
  private readyState: SplatRenderReadyState = 'idle';
  private firstFrameReported = false;
  private disposed = false;

  constructor({
    device,
    scene,
    format,
    canvasContext = null,
    width = 1,
    height = 1,
    backgroundColor = getWebGpuSplatDefaultBackgroundColor(),
    directRgba16Float = false,
    projectionAlgorithm = 'preprocess',
    sortAlgorithm = 'radix-16bit',
    rasterAlgorithm = 'billboard-ftb',
    outputAlgorithm = 'composite',
    debugValidation = false,
    deps = {},
  }: SplatRenderSessionOptions) {
    this.device = device;
    this.scene = scene;
    this.configuredCount = scene.count;
    this.configuredShDegree = scene.shDegree;
    this.format = format;
    this.canvasContext = canvasContext;
    this.backgroundColor = copyBackgroundColor(backgroundColor);
    this.directRgba16Float = directRgba16Float;
    this.renderTargetsFactory = deps.createRenderTargets ?? createRenderTargets;
    this.destroyRenderTargets = deps.destroyRenderTargets ?? destroyRenderTargets;
    this.createOutputModule = deps.createOutputModule ?? ((_algorithm, dev) => new CompositeOutputModule(dev));
    this.outputAlgorithm = outputAlgorithm;
    this.debugValidation = debugValidation;
    this.readyState = 'initializing';
    this.pipelineBuffers = createSplatRendererPipelineBuffers(device, scene.count);
    this.pipelineCapacity = scene.count;
    this.releasePipelineBufferCounters = trackWebGpuSplatDebugCounter('buffers', 3);
    this.projectionModule = (deps.createProjectionModule ?? ((_algorithm, dev) => new PreprocessProjectionModule(dev)))(projectionAlgorithm, device);
    this.sortModule = (deps.createSortModule ?? ((_algorithm, dev) => new RadixSortModule(dev, { passes: 2, startShift: 16 })))(sortAlgorithm, device);
    this.rasterModule = (deps.createRasterModule ?? ((_algorithm, dev) => new BillboardRasterModule(dev, { blend: 'front-to-back' })))(rasterAlgorithm, device);

    this.configurePipeline();
    if (this.directRgba16Float) {
      this.configureRaster(OFFSCREEN_RENDER_TARGET_FORMAT);
    } else {
      this.outputModule = this.createOutputModule(this.outputAlgorithm, device);
      this.resize(width, height);
    }
    this.releaseRenderSessionCounter = trackWebGpuSplatDebugCounter('renderSessions');
  }

  setScene(nextScene: GpuGaussianSceneRef, nextFrame?: SplatCameraFrame | null, onSceneRendered?: () => void): void {
    this.assertNotDisposed();
    if (nextFrame) {
      this.setCamera(nextFrame);
    }
    if (onSceneRendered) {
      this.pendingSceneRenderedCallbacks.push(onSceneRendered);
    }
    if (
      nextScene === this.scene
      && nextScene.count === this.configuredCount
      && nextScene.shDegree === this.configuredShDegree
    ) {
      return;
    }

    const previousScene = this.scene;
    if (nextScene.count > this.pipelineCapacity) {
      assertWebGpuDeviceMeetsSplatRequiredLimits(
        this.device,
        getWebGpuSplatRendererRequiredLimitsForCount(nextScene.count)
      );
      // Allocate new buffers before disposing the old set so OOM leaves existing buffers intact.
      const nextBuffers = createSplatRendererPipelineBuffers(this.device, nextScene.count);
      this.disposePipelineBuffers();
      this.pipelineBuffers = nextBuffers;
      this.pipelineCapacity = nextScene.count;
      this.releasePipelineBufferCounters = trackWebGpuSplatDebugCounter('buffers', 3);
    }

    this.scene = nextScene;
    this.configuredCount = nextScene.count;
    this.configuredShDegree = nextScene.shDegree;
    this.sortedDepthAxis = null;
    this.sortedNearClamped = false;
    this.sortedNearPlane = 0;
    this.sortedViewDepthOffset = 0;
    this.configurePipeline();
    if (this.renderTargets) {
      this.configureRasterAndOutput();
    } else {
      this.configureRaster(OFFSCREEN_RENDER_TARGET_FORMAT);
    }
    if (previousScene !== nextScene) {
      previousScene.release();
    }
  }

  setCamera(frame: SplatCameraFrame): void {
    this.assertNotDisposed();
    getCameraModel(frame.camera.kind);
    this.frame = frame;
    if (!this.directRgba16Float) {
      this.resize(frame.viewport.pixelWidth, frame.viewport.pixelHeight);
    }
  }

  setBackgroundColor(backgroundColor: WebGpuSplatBackgroundColor): void {
    this.assertNotDisposed();
    this.backgroundColor = copyBackgroundColor(backgroundColor);
  }

  resize(pixelWidth: number, pixelHeight: number): void {
    this.assertNotDisposed();
    const width = requirePositiveInteger(pixelWidth, 'pixelWidth');
    const height = requirePositiveInteger(pixelHeight, 'pixelHeight');
    if (this.directRgba16Float && !this.renderTargets) {
      return;
    }
    if (this.renderTargets?.width === width && this.renderTargets.height === height) {
      return;
    }

    this.disposeRenderTargets();
    this.renderTargets = this.renderTargetsFactory(
      this.device,
      width,
      height,
      OFFSCREEN_RENDER_TARGET_FORMAT
    );
    this.releaseRenderTargetTextureCounters = trackWebGpuSplatDebugCounter(
      'textures',
      countRenderTargetTextures(this.renderTargets)
    );
    this.configureRasterAndOutput();
  }

  async renderToCanvas(
    options: SplatRenderToTextureOptions = {}
  ): Promise<void> {
    this.assertNotDisposed();
    if (!this.canvasContext) {
      throw new Error('Splat render session has no canvas context');
    }

    await this.renderToTarget(this.canvasContext.getCurrentTexture(), 'canvas', options);
  }

  async renderToTexture(
    target: GPUTexture,
    options: SplatRenderToTextureOptions = {}
  ): Promise<void> {
    await this.renderToTarget(target, 'texture', options);
  }

  encodeRenderToTexture(
    encoder: GPUCommandEncoder,
    target: GPUTexture,
    options: SplatRenderToTextureOptions = {}
  ): void {
    this.assertNotDisposed();
    if (!this.frame) {
      throw new Error('Splat render session requires a camera before rendering');
    }
    this.encodeRenderPass(encoder, target, 'texture', options);
  }

  private encodeRenderPass(
    encoder: GPUCommandEncoder,
    target: GPUTexture,
    targetKind: 'canvas' | 'texture',
    { positionsChanged = false }: SplatRenderToTextureOptions
  ): boolean {
    const frame = this.frame;
    if (!frame) {
      throw new Error('Splat render session requires a camera before rendering');
    }
    const useDirectTarget = this.canRenderDirectlyToTarget(target, targetKind);
    if (!useDirectTarget) {
      this.ensureRenderTargets(frame.viewport.pixelWidth, frame.viewport.pixelHeight);
    }

    const depthInfo = computeSplatDepthRangeInfo(frame, this.scene.bounds);
    const shouldSort = positionsChanged || this.shouldSortFrame(frame, depthInfo);
    const projectionUniforms = createSplatProjectionUniforms(frame, this.scene, {
      writeIndices: shouldSort,
      depthRange: depthInfo,
    });
    const rasterUniforms = createSplatRasterUniforms(frame, this.scene, projectionUniforms);

    this.projectionModule.setUniforms(projectionUniforms);
    this.rasterModule.setUniforms(rasterUniforms);

    const projWithPass = this.projectionModule as GPUProjectionModule & {
      executeInPass?: (pass: GPUComputePassEncoder) => void;
    };
    const sortWithPass = this.sortModule as GPUSortModule & {
      executeInPass?: (pass: GPUComputePassEncoder) => void;
      copyBack?: (encoder: GPUCommandEncoder) => void;
    };
    if (
      shouldSort
      && typeof projWithPass.executeInPass === 'function'
      && typeof sortWithPass.executeInPass === 'function'
    ) {
      const computePass = encoder.beginComputePass();
      projWithPass.executeInPass(computePass);
      sortWithPass.executeInPass(computePass);
      computePass.end();
      sortWithPass.copyBack?.(encoder);
    } else {
      this.projectionModule.execute(encoder);
      if (shouldSort) {
        this.sortModule.execute(encoder);
      }
    }
    if (shouldSort) {
      const view = frame.camera.viewMatrix;
      this.sortedDepthAxis = getSplatDepthAxis(frame);
      this.sortedNearClamped = depthInfo.nearClamped;
      this.sortedNearPlane = depthInfo.nearPlane;
      this.sortedViewDepthOffset = view[14];
    }

    if (useDirectTarget) {
      this.rasterModule.execute(
        encoder,
        target.createView(),
        undefined,
        { r: 0, g: 0, b: 0, a: 0 },
        'clear'
      );
      return shouldSort;
    }

    const renderTargets = this.requireRenderTargets();
    const targetFormat = target.format ?? this.format;
    const outputModule = this.ensureOutputModule(targetFormat);
    const outW = frame.viewport.pixelWidth;
    const outH = frame.viewport.pixelHeight;
    const bg = this.backgroundColor;
    if (
      this.lastOutW !== outW
      || this.lastOutH !== outH
      || !this.lastOutBg
      || this.lastOutBg[0] !== bg[0]
      || this.lastOutBg[1] !== bg[1]
      || this.lastOutBg[2] !== bg[2]
      || this.lastOutBg[3] !== bg[3]
    ) {
      outputModule.setUniforms(createSplatOutputUniforms(frame, bg));
      this.lastOutW = outW;
      this.lastOutH = outH;
      this.lastOutBg = copyBackgroundColor(bg);
    }
    this.rasterModule.execute(
      encoder,
      renderTargets.colorView,
      renderTargets.depthView ?? undefined,
      { r: 0, g: 0, b: 0, a: 0 },
      'clear'
    );
    outputModule.execute(encoder, target.createView());
    return shouldSort;
  }

  private async renderToTarget(
    target: GPUTexture,
    targetKind: 'canvas' | 'texture',
    options: SplatRenderToTextureOptions
  ): Promise<void> {
    this.assertNotDisposed();
    if (!this.frame) {
      throw new Error('Splat render session requires a camera before rendering');
    }
    const { completion = 'completed' } = options;

    const telemetryStart = nowWebGpuSplatTelemetryMs();
    try {
      const validationScope = this.debugValidation ? beginValidationScope(this.device) : false;
      const encoder = this.device.createCommandEncoder();
      const shouldSort = this.encodeRenderPass(encoder, target, targetKind, options);
      this.device.queue.submit([encoder.finish()]);

      if (completion === 'completed' || validationScope) {
        await waitForSubmittedWork(this.device);
      }
      await assertValidationScope(this.device, validationScope);
      recordWebGpuSplatTelemetryEvent({
        name: 'render',
        durationMs: getWebGpuSplatTelemetryElapsedMs(telemetryStart),
        details: {
          target: targetKind,
          completion,
          width: this.frame.viewport.pixelWidth,
          height: this.frame.viewport.pixelHeight,
          count: this.scene.count,
          shDegree: this.scene.shDegree,
          sorted: shouldSort,
        },
      });
      this.reportFirstFrame();
      this.reportSceneRendered();
    } catch (error) {
      this.readyState = 'failed';
      throw error;
    }
  }

  getReadyState(): SplatRenderReadyState {
    return this.readyState;
  }

  onFirstFrame(callback: () => void): () => void {
    if (this.firstFrameReported) {
      callback();
      return () => undefined;
    }

    this.firstFrameCallbacks.add(callback);
    return () => {
      this.firstFrameCallbacks.delete(callback);
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.projectionModule.destroy();
    this.sortModule.destroy();
    this.rasterModule.destroy();
    this.outputModule?.destroy();
    this.outputModule = null;
    this.configuredOutputFormat = null;
    this.configuredOutputTargets = null;
    this.lastOutW = 0;
    this.lastOutH = 0;
    this.lastOutBg = null;
    this.disposePipelineBuffers();
    this.disposeRenderTargets();
    this.scene.release();
    this.releaseRenderSessionCounter();
  }

  private canRenderDirectlyToTarget(
    target: GPUTexture,
    targetKind: 'canvas' | 'texture'
  ): boolean {
    if (targetKind !== 'texture' || !isOpaqueBlackBackground(this.backgroundColor)) {
      return false;
    }
    return target.format === OFFSCREEN_RENDER_TARGET_FORMAT || (
      this.directRgba16Float && target.format === undefined
    );
  }

  private ensureOutputModule(targetFormat: GPUTextureFormat = this.format): GPUOutputModule {
    if (!this.outputModule) {
      this.outputModule = this.createOutputModule(this.outputAlgorithm, this.device);
      this.configuredOutputFormat = null;
      this.configuredOutputTargets = null;
    }
    if (
      this.renderTargets
      && (this.configuredOutputTargets !== this.renderTargets || this.configuredOutputFormat !== targetFormat)
    ) {
      this.outputModule.configure({
        buffers: this.renderTargets.output,
        format: targetFormat,
      });
      this.configuredOutputTargets = this.renderTargets;
      this.configuredOutputFormat = targetFormat;
      this.lastOutW = 0;
      this.lastOutH = 0;
      this.lastOutBg = null;
    }
    return this.outputModule;
  }

  private ensureRenderTargets(pixelWidth: number, pixelHeight: number): void {
    const width = requirePositiveInteger(pixelWidth, 'pixelWidth');
    const height = requirePositiveInteger(pixelHeight, 'pixelHeight');
    if (this.renderTargets?.width === width && this.renderTargets.height === height) {
      return;
    }
    this.disposeRenderTargets();
    this.renderTargets = this.renderTargetsFactory(
      this.device,
      width,
      height,
      OFFSCREEN_RENDER_TARGET_FORMAT
    );
    this.releaseRenderTargetTextureCounters = trackWebGpuSplatDebugCounter(
      'textures',
      countRenderTargetTextures(this.renderTargets)
    );
    this.configureRasterAndOutput();
  }

  private disposePipelineBuffers(): void {
    const releaseCounters = this.releasePipelineBufferCounters;
    this.releasePipelineBufferCounters = noopWebGpuSplatDebugCounterRelease;
    try {
      this.pipelineBuffers.splatData.destroy();
      this.pipelineBuffers.depths.destroy();
      this.pipelineBuffers.indices.destroy();
    } finally {
      releaseCounters();
    }
  }

  private configurePipeline(): void {
    this.projectionModule.configure({
      count: this.scene.count,
      buffers: {
        gaussians: this.scene.gaussianBuffer as GPUBuffer,
        ...(this.scene.shDegree > 0 ? { shCoeffs: this.scene.shBuffer as GPUBuffer } : {}),
        splatData: this.pipelineBuffers.splatData,
        depths: this.pipelineBuffers.depths,
        indices: this.pipelineBuffers.indices,
      },
    });
    this.sortModule.configure({
      count: this.scene.count,
      buffers: {
        depth: this.pipelineBuffers.depths,
        index: this.pipelineBuffers.indices,
      },
    });
  }

  private configureRaster(format: GPUTextureFormat): void {
    this.rasterModule.configure({
      count: this.scene.count,
      buffers: {
        sortedIndices: this.pipelineBuffers.indices,
        splatData: this.pipelineBuffers.splatData,
      },
      format,
    });
  }

  private configureRasterAndOutput(): void {
    const renderTargets = this.requireRenderTargets();
    this.configureRaster(renderTargets.format);
    this.ensureOutputModule(this.format);
  }

  private requireRenderTargets(): RenderTargets {
    if (!this.renderTargets) {
      throw new Error('Splat render session has no render targets');
    }
    return this.renderTargets;
  }

  private disposeRenderTargets(): void {
    if (!this.renderTargets) {
      return;
    }

    const renderTargets = this.renderTargets;
    const releaseTextureCounters = this.releaseRenderTargetTextureCounters;
    this.renderTargets = null;
    this.configuredOutputTargets = null;
    this.configuredOutputFormat = null;
    this.releaseRenderTargetTextureCounters = noopWebGpuSplatDebugCounterRelease;
    try {
      this.destroyRenderTargets(renderTargets);
    } finally {
      releaseTextureCounters();
    }
  }

  private reportFirstFrame(): void {
    if (this.firstFrameReported) {
      if (this.readyState === 'failed') {
        this.readyState = 'ready';
      }
      return;
    }

    const callbacks = Array.from(this.firstFrameCallbacks);
    this.firstFrameCallbacks.clear();
    this.firstFrameReported = true;
    this.readyState = 'ready';
    recordWebGpuSplatTelemetryEvent({
      name: 'first-frame',
      durationMs: getWebGpuSplatTelemetryElapsedMs(this.createdAtMs),
      details: {
        count: this.scene.count,
        width: this.frame?.viewport.pixelWidth ?? null,
        height: this.frame?.viewport.pixelHeight ?? null,
      },
    });
    for (const callback of callbacks) {
      try {
        callback();
      } catch (error) {
        reportFirstFrameCallbackError(error);
      }
    }
  }

  private reportSceneRendered(): void {
    if (this.pendingSceneRenderedCallbacks.length === 0) {
      return;
    }
    const callbacks = this.pendingSceneRenderedCallbacks.splice(0);
    for (const callback of callbacks) {
      try {
        callback();
      } catch (error) {
        reportFirstFrameCallbackError(error);
      }
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('Splat render session has been disposed');
    }
  }

  private shouldSortFrame(frame: SplatCameraFrame, depthInfo: SplatDepthRangeInfo): boolean {
    const view = frame.camera.viewMatrix;
    const depthAxis = getSplatDepthAxis(frame);
    // Compare normalized depth axes so uniform Sim(3) scale changes do not force spurious sorts.
    if (!this.sortedDepthAxis || !sameDepthAxis(this.sortedDepthAxis, depthAxis)) {
      return true;
    }
    if (depthInfo.nearClamped !== this.sortedNearClamped) {
      return true;
    }
    // Lowering camera.near or moving backward while near-clamped exposes previously clamped splats.
    if (
      this.sortedNearClamped
      && (depthInfo.nearPlane < this.sortedNearPlane - 1e-6 || view[14] < this.sortedViewDepthOffset - 1e-6)
    ) {
      return true;
    }
    return false;
  }
}

export function createSplatProjectionUniforms(
  frame: SplatCameraFrame,
  scene: Pick<GpuGaussianSceneRef, 'count' | 'shDegree' | 'bounds'>,
  options: { writeIndices?: boolean; depthRange?: { nearPlane: number; farPlane: number } } = {}
): GPUProjectionUniforms {
  const viewportWidth = requirePositiveInteger(frame.viewport.pixelWidth, 'viewport pixelWidth');
  const viewportHeight = requirePositiveInteger(frame.viewport.pixelHeight, 'viewport pixelHeight');
  const viewMatrix = ensureMatrix(frame.camera.viewMatrix, 'viewMatrix');
  const projMatrix = ensureMatrix(frame.camera.projectionMatrix, 'projectionMatrix');
  const { nearPlane, farPlane } = options.depthRange ?? createSplatDepthRange(frame, scene.bounds);
  const rawNear = frame.camera.near;
  const cullNear = frame.camera.kind === 'perspective'
    ? -Math.max(
      MIN_PERSPECTIVE_CULL_NEAR,
      typeof rawNear === 'number' && Number.isFinite(rawNear) ? rawNear : DEFAULT_PERSPECTIVE_CULL_NEAR
    )
    : -(typeof rawNear === 'number' && Number.isFinite(rawNear) ? rawNear : DEFAULT_ORTHO_CULL_NEAR);

  return {
    viewMatrix,
    projMatrix,
    viewportWidth,
    viewportHeight,
    focalX: projMatrix[0] * viewportWidth * 0.5,
    focalY: projMatrix[5] * viewportHeight * 0.5,
    camPos: frame.camera.position,
    shDegree: scene.shDegree,
    nearPlane,
    farPlane,
    cullNear,
    cameraModel: getCameraModel(frame.camera.kind),
    numGaussians: scene.count,
    linearOutput: false,
    writeIndices: options.writeIndices ?? true,
  };
}

export function createSplatRasterUniforms(
  frame: SplatCameraFrame,
  scene: Pick<GpuGaussianSceneRef, 'count' | 'bounds'>,
  depthRange = createSplatDepthRange(frame, scene.bounds)
): GPURasterUniforms {
  const { nearPlane, farPlane } = depthRange;
  return {
    viewportWidth: requirePositiveInteger(frame.viewport.pixelWidth, 'viewport pixelWidth'),
    viewportHeight: requirePositiveInteger(frame.viewport.pixelHeight, 'viewport pixelHeight'),
    nearPlane,
    farPlane,
    numGaussians: scene.count,
    renderMode: 'rgb',
    antialiasing: true,
    projMatrix: ensureMatrix(frame.camera.projectionMatrix, 'projectionMatrix'),
  };
}

interface SplatDepthRangeInfo {
  nearPlane: number;
  farPlane: number;
  nearClamped: boolean;
}

function computeSplatDepthRangeInfo(
  frame: Pick<SplatCameraFrame, 'camera'>,
  bounds: WebGpuGaussianCloudBounds
): SplatDepthRangeInfo {
  // The shader sorts by -viewPos.z. Project the AABB onto that row of
  // view-from-model without normalizing away the model scale.
  const view = frame.camera.viewMatrix;
  const { center, min, max } = bounds;
  const depth = -(view[2] * center[0] + view[6] * center[1] + view[10] * center[2] + view[14]);
  const halfDepth = 0.5 * (
    Math.abs(view[2]) * (max[0] - min[0])
    + Math.abs(view[6]) * (max[1] - min[1])
    + Math.abs(view[10]) * (max[2] - min[2])
  );
  if (!hasFiniteVec3(frame.camera.position) || !isFinitePositive(bounds.size)
    || !Number.isFinite(depth) || !Number.isFinite(halfDepth) || halfDepth < 0) {
    const nearPlane = requireNearPlane(frame.camera.near);
    return {
      nearPlane,
      farPlane: requireFarPlane(frame.camera.far, nearPlane),
      nearClamped: false,
    };
  }

  // Keep even currently culled centers ordered for translation-only frames.
  // Pad the endpoints so the interval survives f32 rounding on flat pages.
  const padding = Math.max(0.0005, (Math.abs(depth) + halfDepth) * 1e-6);
  const rawNear = depth - halfDepth - padding;
  const farPlane = depth + halfDepth + padding;
  if (frame.camera.kind === 'perspective') {
    const minNear = Math.max(
      0,
      typeof frame.camera.near === 'number' && Number.isFinite(frame.camera.near)
        ? frame.camera.near
        : 0
    );
    const nearPlane = Math.max(minNear, rawNear);
    return {
      nearPlane,
      farPlane: Math.max(nearPlane + padding, farPlane),
      nearClamped: rawNear < minNear,
    };
  }
  return { nearPlane: rawNear, farPlane, nearClamped: false };
}

export function createSplatDepthRange(
  frame: Pick<SplatCameraFrame, 'camera'>,
  bounds: WebGpuGaussianCloudBounds
): { nearPlane: number; farPlane: number } {
  const { nearPlane, farPlane } = computeSplatDepthRangeInfo(frame, bounds);
  return { nearPlane, farPlane };
}

export function createSplatOutputUniforms(
  frame: SplatCameraFrame,
  backgroundColor: WebGpuSplatBackgroundColor = getWebGpuSplatDefaultBackgroundColor()
): GPUCompositeUniforms {
  return {
    viewportWidth: requirePositiveInteger(frame.viewport.pixelWidth, 'viewport pixelWidth'),
    viewportHeight: requirePositiveInteger(frame.viewport.pixelHeight, 'viewport pixelHeight'),
    backgroundColor,
    depthAware: false,
  };
}

export function createSplatRendererPipelineBuffers(
  device: GPUDevice,
  gaussianCount: number
): SplatRendererPipelineBuffers {
  const count = requireNonNegativeInteger(gaussianCount, 'gaussianCount');
  assertWebGpuDeviceMeetsSplatRequiredLimits(
    device,
    getWebGpuSplatRendererRequiredLimitsForCount(count)
  );
  let splatData: GPUBuffer | null = null;
  let depths: GPUBuffer | null = null;
  let indices: GPUBuffer | null = null;
  try {
    splatData = device.createBuffer({
      label: 'webgpu splat renderer: splat data',
      size: storageBufferSize(count * SPLAT_DATA_BYTES, SPLAT_DATA_BYTES),
      usage: GPU_BUFFER_USAGE_STORAGE,
    });
    depths = device.createBuffer({
      label: 'webgpu splat renderer: depths',
      size: storageBufferSize(count * U32_BYTES),
      usage: GPU_BUFFER_USAGE_STORAGE | GPU_BUFFER_USAGE_COPY_DST | GPU_BUFFER_USAGE_COPY_SRC,
    });
    indices = device.createBuffer({
      label: 'webgpu splat renderer: indices',
      size: storageBufferSize(count * U32_BYTES),
      usage: GPU_BUFFER_USAGE_STORAGE | GPU_BUFFER_USAGE_COPY_DST | GPU_BUFFER_USAGE_COPY_SRC,
    });
    return { splatData, depths, indices };
  } catch (error) {
    splatData?.destroy();
    depths?.destroy();
    indices?.destroy();
    throw error;
  }
}

function storageBufferSize(byteLength: number, minBytes = MIN_GPU_BUFFER_BYTES): number {
  return Math.max(minBytes, byteLength);
}

function ensureMatrix(matrix: ArrayLike<number>, name: string): Float32Array {
  if (matrix.length !== 16) {
    throw new Error(`Invalid splat renderer ${name}: expected 16 values, got ${matrix.length}`);
  }
  return matrix instanceof Float32Array ? matrix : new Float32Array(matrix);
}

function isOpaqueBlackBackground(backgroundColor: WebGpuSplatBackgroundColor): boolean {
  return backgroundColor[0] === 0
    && backgroundColor[1] === 0
    && backgroundColor[2] === 0
    && backgroundColor[3] === 1;
}

function copyBackgroundColor(backgroundColor: WebGpuSplatBackgroundColor): WebGpuSplatBackgroundColor {
  return [
    backgroundColor[0],
    backgroundColor[1],
    backgroundColor[2],
    backgroundColor[3],
  ];
}

function getCameraModel(kind: SplatCameraFrame['camera']['kind']): 'pinhole' | 'ortho' {
  if (kind === 'perspective') return 'pinhole';
  if (kind === 'orthographic') return 'ortho';
  throw new Error('Splat render session requires a perspective or orthographic camera');
}

function requireNearPlane(value: number | null): number {
  return Number.isFinite(value) && value !== null && value > 0 ? value : 0.1;
}

function requireFarPlane(value: number | null, nearPlane: number): number {
  const fallback = nearPlane + 1;
  const farPlane = Number.isFinite(value) && value !== null ? value : fallback;
  return Math.max(nearPlane + 0.001, farPlane);
}

function hasFiniteVec3(value: ArrayLike<number>): value is [number, number, number] {
  return value.length >= 3
    && Number.isFinite(value[0])
    && Number.isFinite(value[1])
    && Number.isFinite(value[2]);
}

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

type Vec3Tuple = [number, number, number];

function getSplatDepthAxis(frame: SplatCameraFrame): Vec3Tuple {
  const matrix = frame.camera.viewMatrix;
  const x = -matrix[2];
  const y = -matrix[6];
  const z = -matrix[10];
  const length = Math.hypot(x, y, z);
  if (!Number.isFinite(length) || length <= 0) {
    return [0, 0, -1];
  }

  return [x / length, y / length, z / length];
}

function sameDepthAxis(a: Vec3Tuple, b: Vec3Tuple): boolean {
  const epsilon = 1e-7;
  return Math.abs(a[0] - b[0]) <= epsilon
    && Math.abs(a[1] - b[1]) <= epsilon
    && Math.abs(a[2] - b[2]) <= epsilon;
}

function requirePositiveInteger(value: number, name: string): number {
  return requirePositiveInt(value, name, 'splat renderer');
}

function requireNonNegativeInteger(value: number, name: string): number {
  return requireNonNegativeInt(value, name, 'splat renderer');
}

function beginValidationScope(device: GPUDevice): boolean {
  const errorScopeDevice = device as GPUDevice & {
    pushErrorScope?: (filter: GPUErrorFilter) => void;
  };
  if (!errorScopeDevice.pushErrorScope) {
    return false;
  }

  errorScopeDevice.pushErrorScope('validation');
  return true;
}

async function assertValidationScope(device: GPUDevice, validationScope: boolean): Promise<void> {
  if (!validationScope) {
    return;
  }

  const errorScopeDevice = device as GPUDevice & {
    popErrorScope?: () => Promise<GPUError | null>;
  };
  const error = await errorScopeDevice.popErrorScope?.();
  if (error) {
    throw new Error(`Splat render session WebGPU validation failed: ${error.message}`);
  }
}

async function waitForSubmittedWork(device: GPUDevice): Promise<void> {
  const queue = device.queue as GPUQueue & {
    onSubmittedWorkDone?: () => Promise<void>;
  };
  await queue.onSubmittedWorkDone?.();
}

function reportFirstFrameCallbackError(error: unknown): void {
  console.error('Splat render session first-frame callback failed', error);
}

function countRenderTargetTextures(renderTargets: RenderTargets): number {
  const textures = new Set<GPUTexture>();
  collectRenderTargetTextures(renderTargets, textures, new Set<object>());
  return textures.size;
}

function collectRenderTargetTextures(
  value: unknown,
  textures: Set<GPUTexture>,
  seen: Set<object>
): void {
  if (!value || typeof value !== 'object') {
    return;
  }
  if (seen.has(value)) {
    return;
  }

  seen.add(value);
  if (isGpuTextureLike(value)) {
    textures.add(value);
    return;
  }

  for (const child of Object.values(value as Record<string, unknown>)) {
    collectRenderTargetTextures(child, textures, seen);
  }
}

function isGpuTextureLike(value: object): value is GPUTexture {
  const candidate = value as Partial<GPUTexture>;
  return typeof candidate.createView === 'function'
    && typeof candidate.destroy === 'function';
}
