import type { Camera, Image } from '../../types/colmap';
import { CameraModelId } from '../../types/colmap';
import type { Sim3dEuler } from '../../types/sim3d';
import {
  loadGaussianCloudFromFile as defaultLoadGaussianCloudFromFile,
} from '../gaussianCloudLoader';
import type { LoadedGaussianCloud } from '../gaussianCloud';
import { cameraModelSupportsSplatMetric } from '../splatMetricCapability';
import { shouldPageSplat } from '../pagedSplat';
import { PAGED_SPLAT_METRIC_REASON } from '../../utils/splatBackendPolicy';
import {
  PSNR_METRIC_IMAGE_MISMATCH_MARKER,
  PsnrMetricImageDimensionMismatchError,
} from './psnrMetricImageError';
import {
  createColmapMetricWebGpuSplatFrame as defaultCreateMetricFrame,
} from './cameraFrames';
import {
  createSplatRenderSession as defaultCreateRenderSession,
  type SplatCameraFrame,
  type SplatRenderSession,
} from './gaussianRenderer';
import {
  GaussianSceneResourceManager,
  type GpuGaussianSceneRef,
} from './gaussianSceneResourceManager';
import {
  createWebGpuPsnrGroundTruthTextureFromBitmap as defaultCreateGroundTruthTexture,
  type WebGpuPsnrGroundTruthTexture,
} from './psnrGroundTruthTexture';
import {
  accumulatePsnrTextureReductions,
  computePsnrFromTextureReduction,
  computePsnrFromRgbaTexturesWebGpu as defaultComputePsnrFromTextures,
  computePsnrTextureReductionFromRgbaTexturesWebGpu as defaultComputePsnrTextureReductionFromTextures,
  createPsnrComputeResources,
  encodePsnrTextureReduction,
  readPsnrTextureReduction,
  type WebGpuPsnrComputeResources,
  type WebGpuPsnrTextureReduction,
  type WebGpuPsnrTextureResult,
} from './psnrTextureCompute';
import {
  trackWebGpuSplatDebugCounter,
} from './webGpuSplatDebugCounters';
import {
  getWebGpuSplatDefaultBackgroundColor,
  type WebGpuSplatBackgroundColor,
} from './splatRenderBackground';
import {
  getWebGpuSplatTelemetryElapsedMs,
  nowWebGpuSplatTelemetryMs,
  recordWebGpuSplatTelemetryEvent,
} from './webGpuSplatTelemetry';

export interface WebGpuSplatPsnrSession {
  computeImageMetric: (options: WebGpuSplatPsnrImageMetricOptions) => Promise<WebGpuPsnrTextureResult>;
  submitImageMetric: (options: WebGpuSplatPsnrImageMetricOptions) => Promise<WebGpuSubmittedSplatPsnrImageMetric>;
  trimPools?: () => void;
  dispose: () => void;
}

export interface WebGpuSubmittedSplatPsnrImageMetric {
  result: Promise<WebGpuPsnrTextureResult>;
  dispose: () => void;
}

export interface WebGpuSplatPsnrImageMetricOptions {
  imageFile: File;
  maskFile?: File | null;
  image: Image;
  camera: Camera;
  width: number;
  height: number;
  transform?: Sim3dEuler;
  modelTransform?: Sim3dEuler;
}

export type WebGpuSplatPsnrSessionOptions = {
  splatFile: File;
  deps?: WebGpuSplatPsnrSessionDeps;
} & ({
  borrowedScene: GpuGaussianSceneRef;
} | {
  device: GPUDevice;
  loadedCloud?: LoadedGaussianCloud;
  sharedScene?: WebGpuSplatPsnrSharedScene;
});

export interface WebGpuSplatPsnrSharedScene {
  sceneId: string;
  resourceManager: Pick<GaussianSceneResourceManager, 'acquire'>;
}

type WebGpuCreateImageBitmap = (
  source: ImageBitmapSource,
  options?: ImageBitmapOptions
) => Promise<ImageBitmap>;

export interface WebGpuSplatPsnrSessionDeps {
  loadGaussianCloudFromFile?: typeof defaultLoadGaussianCloudFromFile;
  createSceneResourceManager?: () => Pick<GaussianSceneResourceManager, 'acquire' | 'dispose'>;
  createRenderSession?: typeof defaultCreateRenderSession;
  createBitmap?: WebGpuCreateImageBitmap;
  createGroundTruthTexture?: typeof defaultCreateGroundTruthTexture;
  computePsnrFromTextures?: typeof defaultComputePsnrFromTextures;
  computePsnrTextureReductionFromTextures?: typeof defaultComputePsnrTextureReductionFromTextures;
  createMetricFrame?: typeof defaultCreateMetricFrame;
}

const GPU_TEXTURE_USAGE_COPY_SRC = 0x01;
const GPU_TEXTURE_USAGE_COPY_DST = 0x02;
const GPU_TEXTURE_USAGE_TEXTURE_BINDING = 0x04;
const GPU_TEXTURE_USAGE_RENDER_ATTACHMENT = 0x10;
const WEBGPU_PSNR_FORMAT: GPUTextureFormat = 'rgba16float';
const WEBGPU_PSNR_GROUND_TRUTH_FORMAT: GPUTextureFormat = 'rgba8unorm';
const WEBGPU_PSNR_RENDER_TARGET_USAGE = GPU_TEXTURE_USAGE_COPY_SRC
  | GPU_TEXTURE_USAGE_TEXTURE_BINDING
  | GPU_TEXTURE_USAGE_RENDER_ATTACHMENT;
const WEBGPU_PSNR_GROUND_TRUTH_USAGE = GPU_TEXTURE_USAGE_COPY_DST
  | GPU_TEXTURE_USAGE_TEXTURE_BINDING
  | GPU_TEXTURE_USAGE_RENDER_ATTACHMENT;
const MAX_POOLED_SLOTS_PER_SIZE = 2;
const MAX_POOL_TOTAL_BYTES = 256 * 1024 * 1024;
const SSIM_APRON_RADIUS = 5;
const WEBGPU_PSNR_BITMAP_OPTIONS: ImageBitmapOptions = {
  colorSpaceConversion: 'none',
  premultiplyAlpha: 'none',
};

const createDefaultImageBitmap: WebGpuCreateImageBitmap = (source, options) => {
  return globalThis.createImageBitmap(source, options);
};

export async function createWebGpuSplatPsnrSession(
  options: WebGpuSplatPsnrSessionOptions
): Promise<WebGpuSplatPsnrSession> {
  const { splatFile, deps = {} } = options;
  if (shouldPageSplat(splatFile)) throw new Error(PAGED_SPLAT_METRIC_REASON);

  let ownedManager: Pick<GaussianSceneResourceManager, 'acquire' | 'dispose'> | undefined;
  let scene: GpuGaussianSceneRef | undefined;
  try {
    if ('borrowedScene' in options) {
      scene = options.borrowedScene;
    } else {
      const { device, sharedScene } = options;
      const loadCloud = deps.loadGaussianCloudFromFile ?? defaultLoadGaussianCloudFromFile;
      const loadedCloud = options.loadedCloud ?? await loadCloud(splatFile);
      const resource = {
        sceneId: sharedScene?.sceneId ?? createPsnrSceneId(splatFile, loadedCloud),
        cloud: loadedCloud.cloud,
        labelPrefix: `psnr ${splatFile.name}`,
      };
      if (sharedScene) {
        scene = sharedScene.resourceManager.acquire(device, resource);
      } else {
        ownedManager = deps.createSceneResourceManager?.() ?? new GaussianSceneResourceManager();
        scene = ownedManager.acquire(device, resource);
      }
    }

    const { device } = scene;
    const createRenderSession = deps.createRenderSession ?? defaultCreateRenderSession;
    const renderSession = createRenderSession({
      device,
      scene,
      format: WEBGPU_PSNR_FORMAT,
      width: 1,
      height: 1,
      backgroundColor: getWebGpuSplatDefaultBackgroundColor(),
      sortAlgorithm: 'radix',
      directRgba16Float: true,
    });
    return new DefaultWebGpuSplatPsnrSession({
      device,
      renderSession,
      ownedManager,
      deps,
    });
  } catch (error) {
    scene?.release();
    ownedManager?.dispose();
    throw error;
  }
}

class DefaultWebGpuSplatPsnrSession implements WebGpuSplatPsnrSession {
  private readonly device: GPUDevice;
  private readonly renderSession: SplatRenderSession;
  private readonly ownedManager?: Pick<GaussianSceneResourceManager, 'dispose'>;
  private readonly createBitmap: WebGpuCreateImageBitmap;
  private readonly createGroundTruthTexture: typeof defaultCreateGroundTruthTexture;
  private readonly hasCustomGroundTruthFactory: boolean;
  private readonly computePsnrFromTextures: typeof defaultComputePsnrFromTextures;
  private readonly computePsnrTextureReductionFromTextures: typeof defaultComputePsnrTextureReductionFromTextures;
  private readonly hasCustomComputeDeps: boolean;
  private readonly createMetricFrame: typeof defaultCreateMetricFrame;
  private readonly activeResourceScopes = new Set<ActivePsnrImageResources>();
  private readonly resourcePools = new Map<string, PsnrResourcePoolSlot[]>();
  private poolUseSeq = 0;
  private readonly releasePsnrSessionCounter = trackWebGpuSplatDebugCounter('psnrSessions');
  private renderQueue: Promise<void> = Promise.resolve();
  private disposed = false;

  constructor({
    device,
    renderSession,
    ownedManager,
    deps,
  }: {
    device: GPUDevice;
    renderSession: SplatRenderSession;
    ownedManager?: Pick<GaussianSceneResourceManager, 'dispose'>;
    deps: WebGpuSplatPsnrSessionDeps;
  }) {
    this.device = device;
    this.renderSession = renderSession;
    this.ownedManager = ownedManager;
    this.createBitmap = deps.createBitmap ?? createDefaultImageBitmap;
    this.hasCustomGroundTruthFactory = Boolean(deps.createGroundTruthTexture);
    this.createGroundTruthTexture = deps.createGroundTruthTexture ?? defaultCreateGroundTruthTexture;
    this.hasCustomComputeDeps = Boolean(
      deps.computePsnrFromTextures || deps.computePsnrTextureReductionFromTextures
    );
    this.computePsnrFromTextures = deps.computePsnrFromTextures ?? defaultComputePsnrFromTextures;
    this.computePsnrTextureReductionFromTextures = deps.computePsnrTextureReductionFromTextures
      ?? defaultComputePsnrTextureReductionFromTextures;
    this.createMetricFrame = deps.createMetricFrame ?? defaultCreateMetricFrame;
  }

  async computeImageMetric(options: WebGpuSplatPsnrImageMetricOptions): Promise<WebGpuPsnrTextureResult> {
    const submitted = await this.submitImageMetric(options);
    return submitted.result;
  }

  async submitImageMetric({
    imageFile,
    maskFile,
    image,
    camera,
    width,
    height,
    transform,
    modelTransform,
  }: WebGpuSplatPsnrImageMetricOptions): Promise<WebGpuSubmittedSplatPsnrImageMetric> {
    this.assertNotDisposed();
    const safeWidth = requirePositiveInteger(width, 'width');
    const safeHeight = requirePositiveInteger(height, 'height');
    assertPinholeCamera(camera);
    assertMetricRenderSizeMatchesCamera({
      camera,
      width: safeWidth,
      height: safeHeight,
      imageName: image.name,
    });
    const resources = this.createResourceScope();
    const releaseActiveJobCounter = trackWebGpuSplatDebugCounter('activePsnrImageJobs');
    const release = () => {
      resources.releaseAll();
      this.activeResourceScopes.delete(resources);
      releaseActiveJobCounter();
    };
    const telemetryStart = nowWebGpuSplatTelemetryMs();

    try {
      const imageDecode = resources.decodeBitmap(this.createBitmap, imageFile, 'image');
      let bitmap: ImageBitmap;
      let maskBitmap: ImageBitmap | null = null;
      if (maskFile) {
        [bitmap, maskBitmap] = await Promise.all([
          imageDecode,
          resources.decodeBitmap(this.createBitmap, maskFile, 'mask'),
        ]);
      } else {
        bitmap = await imageDecode;
      }
      this.assertNotDisposed();

      const sourceWidth = requirePositiveInteger(bitmap.width, 'source width');
      const sourceHeight = requirePositiveInteger(bitmap.height, 'source height');
      assertMetricBitmapSizeMatchesCamera({
        camera,
        sourceWidth,
        sourceHeight,
        imageName: image.name,
      });
      if (maskBitmap) {
        assertMetricMaskBitmapSizeMatchesCamera({
          camera,
          sourceWidth: requirePositiveInteger(maskBitmap.width, 'mask source width'),
          sourceHeight: requirePositiveInteger(maskBitmap.height, 'mask source height'),
          imageName: image.name,
        });
      }
      const maxTextureDimension2D = getMaxTextureDimension2D(this.device);
      if (fitsSingleTexture(maxTextureDimension2D, safeWidth, safeHeight, sourceWidth, sourceHeight)) {
        return this.submitSingleImageMetric({
          resources,
          bitmap,
          maskBitmap,
          release,
          telemetryStart,
          image,
          camera,
          width: safeWidth,
          height: safeHeight,
          transform,
          modelTransform,
        });
      }

      assertTiledOverflowSupported({
        maxTextureDimension2D,
        sourceWidth,
        sourceHeight,
        targetWidth: safeWidth,
        targetHeight: safeHeight,
      });

      const result = await this.computeTiledImageMetric({
        resources,
        bitmap,
        maskBitmap,
        image,
        camera,
        width: safeWidth,
        height: safeHeight,
        transform,
        modelTransform,
        maxTextureDimension2D,
      });
      this.recordImageTelemetry({
        telemetryStart,
        image,
        width: safeWidth,
        height: safeHeight,
        tiled: true,
        result,
      });
      release();
      return { result: Promise.resolve(result), dispose: release };
    } catch (error) {
      release();
      throw error;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const resources of this.activeResourceScopes) {
      resources.releaseAll();
    }
    this.activeResourceScopes.clear();
    this.disposeResourcePools();
    this.renderSession.dispose();
    this.ownedManager?.dispose();
    this.releasePsnrSessionCounter();
  }

  private submitSingleImageMetric({
    resources,
    bitmap,
    maskBitmap,
    release,
    telemetryStart,
    image,
    camera,
    width,
    height,
    transform,
    modelTransform,
  }: {
    resources: ActivePsnrImageResources;
    bitmap: ImageBitmap;
    maskBitmap: ImageBitmap | null;
    release: () => void;
    telemetryStart: number;
    image: Image;
    camera: Camera;
    width: number;
    height: number;
    transform?: Sim3dEuler;
    modelTransform?: Sim3dEuler;
  }): WebGpuSubmittedSplatPsnrImageMetric {
    const useSingleEncoder = this.canUseSingleEncoderFastPath();
    const slotLease = this.acquirePoolSlot(width, height, useSingleEncoder);
    try {
      const frame = this.createMetricFrame({
        image,
        camera,
        width,
        height,
        transform,
        modelTransform,
      });
      let groundTruthGpuTexture: GPUTexture;
      if (this.hasCustomGroundTruthFactory) {
        const gt = this.createGroundTruthTexture({
          device: this.device,
          source: bitmap,
          targetWidth: width,
          targetHeight: height,
        });
        resources.trackGroundTruthTexture(gt);
        groundTruthGpuTexture = gt.texture;
      } else {
        groundTruthGpuTexture = this.uploadToPooledGroundTruthTexture(
          slotLease.slot,
          bitmap,
          { x: 0, y: 0 },
          width,
          height
        );
      }
      let maskGpuTexture: GPUTexture | undefined;
      if (maskBitmap) {
        if (this.hasCustomGroundTruthFactory) {
          const maskTexture = this.createGroundTruthTexture({
            device: this.device,
            source: maskBitmap,
            targetWidth: width,
            targetHeight: height,
          });
          resources.trackGroundTruthTexture(maskTexture);
          maskGpuTexture = maskTexture.texture;
        } else {
          maskGpuTexture = this.uploadToPooledMaskTexture(
            slotLease.slot,
            maskBitmap,
            { x: 0, y: 0 },
            width,
            height
          );
        }
      }

      if (useSingleEncoder) {
        const result = this.enqueueRender(() => {
          this.assertNotDisposed(resources);
          const computeResources = slotLease.slot.computeResources;
          if (!computeResources || !this.renderSession.encodeRenderToTexture) {
            throw new Error('Single-encoder PSNR path is missing compute resources');
          }
          this.renderSession.setCamera(frame);
          this.renderSession.setBackgroundColor(getWebGpuSplatDefaultBackgroundColor());
          const encoder = this.device.createCommandEncoder();
          this.renderSession.encodeRenderToTexture(encoder, slotLease.slot.renderedTexture.texture, {
            completion: 'submitted',
          });
          const meta = encodePsnrTextureReduction({
            device: this.device,
            encoder,
            resources: computeResources,
            renderedTexture: slotLease.slot.renderedTexture.texture,
            groundTruthTexture: groundTruthGpuTexture,
            ...(maskGpuTexture ? { maskTexture: maskGpuTexture } : {}),
            width,
            height,
          });
          this.device.queue.submit([encoder.finish()]);
          return { computeResources, meta };
        }).then(async ({ computeResources, meta }) => {
          this.assertNotDisposed(resources);
          const reduction = await readPsnrTextureReduction(computeResources, meta, telemetryStart);
          this.assertNotDisposed(resources);
          const metric = computePsnrFromTextureReduction(reduction);
          this.recordImageTelemetry({
            telemetryStart,
            image,
            width,
            height,
            tiled: false,
            result: metric,
          });
          return metric;
        }).finally(() => {
          slotLease.release();
          release();
        });
        return { result, dispose: release };
      }

      const result = this.renderMetricFrameToTexture({
        resources,
        frame,
        target: slotLease.slot.renderedTexture.texture,
        backgroundColor: getWebGpuSplatDefaultBackgroundColor(),
      }).then(async () => {
        this.assertNotDisposed(resources);
        const metric = await this.computePsnrFromTextures({
          device: this.device,
          renderedTexture: slotLease.slot.renderedTexture.texture,
          groundTruthTexture: groundTruthGpuTexture,
          ...(maskGpuTexture ? { maskTexture: maskGpuTexture } : {}),
          width,
          height,
        });
        this.assertNotDisposed(resources);
        this.recordImageTelemetry({
          telemetryStart,
          image,
          width,
          height,
          tiled: false,
          result: metric,
        });
        return metric;
      }).finally(() => {
        slotLease.release();
        release();
      });
      return { result, dispose: release };
    } catch (error) {
      slotLease.release();
      throw error;
    }
  }

  private async computeTiledImageMetric({
    resources,
    bitmap,
    maskBitmap,
    image,
    camera,
    width,
    height,
    transform,
    modelTransform,
    maxTextureDimension2D,
  }: {
    resources: ActivePsnrImageResources;
    bitmap: ImageBitmap;
    maskBitmap: ImageBitmap | null;
    image: Image;
    camera: Camera;
    width: number;
    height: number;
    transform?: Sim3dEuler;
    modelTransform?: Sim3dEuler;
    maxTextureDimension2D: number;
  }): Promise<WebGpuPsnrTextureResult> {
    const useSingleEncoder = this.canUseSingleEncoderFastPath();
    const tiles = createPsnrTiles(width, height, maxTextureDimension2D);
    const reductions = new Array<WebGpuPsnrTextureReduction>(tiles.length);
    const processTile = async (tileIndex: number): Promise<void> => {
      const tile = tiles[tileIndex];
      this.assertNotDisposed();
      const slotLease = this.acquirePoolSlot(tile.width, tile.height, useSingleEncoder);
      let groundTruthTexture: WebGpuPsnrGroundTruthTexture | null = null;
      let maskTexture: WebGpuPsnrGroundTruthTexture | null = null;
      const evalOffset = { x: tile.evalOffsetX, y: tile.evalOffsetY };
      const evalSize = { width: tile.evalWidth, height: tile.evalHeight };

      try {
        let groundTruthGpuTexture: GPUTexture;
        if (this.hasCustomGroundTruthFactory) {
          groundTruthTexture = this.createGroundTruthTexture({
            device: this.device,
            source: bitmap,
            sourceOrigin: { x: tile.originX, y: tile.originY },
            sourceWidth: tile.width,
            sourceHeight: tile.height,
            targetWidth: tile.width,
            targetHeight: tile.height,
          });
          resources.trackGroundTruthTexture(groundTruthTexture);
          groundTruthGpuTexture = groundTruthTexture.texture;
        } else {
          groundTruthGpuTexture = this.uploadToPooledGroundTruthTexture(
            slotLease.slot,
            bitmap,
            { x: tile.originX, y: tile.originY },
            tile.width,
            tile.height
          );
        }
        let maskGpuTexture: GPUTexture | undefined;
        if (maskBitmap) {
          if (this.hasCustomGroundTruthFactory) {
            maskTexture = this.createGroundTruthTexture({
              device: this.device,
              source: maskBitmap,
              sourceOrigin: { x: tile.originX, y: tile.originY },
              sourceWidth: tile.width,
              sourceHeight: tile.height,
              targetWidth: tile.width,
              targetHeight: tile.height,
            });
            resources.trackGroundTruthTexture(maskTexture);
            maskGpuTexture = maskTexture.texture;
          } else {
            maskGpuTexture = this.uploadToPooledMaskTexture(
              slotLease.slot,
              maskBitmap,
              { x: tile.originX, y: tile.originY },
              tile.width,
              tile.height
            );
          }
        }
        const frame = this.createMetricFrame({
          image,
          camera,
          width: tile.width,
          height: tile.height,
          transform,
          modelTransform,
          tile: {
            fullWidth: width,
            fullHeight: height,
            originX: tile.originX,
            originY: tile.originY,
          },
        });

        if (useSingleEncoder) {
          const { computeResources, meta } = await this.enqueueRender(() => {
            this.assertNotDisposed();
            const pooledCompute = slotLease.slot.computeResources;
            if (!pooledCompute || !this.renderSession.encodeRenderToTexture) {
              throw new Error('Single-encoder PSNR path is missing compute resources');
            }
            this.renderSession.setCamera(frame);
            this.renderSession.setBackgroundColor(getWebGpuSplatDefaultBackgroundColor());
            const encoder = this.device.createCommandEncoder();
            this.renderSession.encodeRenderToTexture(encoder, slotLease.slot.renderedTexture.texture, {
              completion: 'submitted',
            });
            const dispatchMeta = encodePsnrTextureReduction({
              device: this.device,
              encoder,
              resources: pooledCompute,
              renderedTexture: slotLease.slot.renderedTexture.texture,
              groundTruthTexture: groundTruthGpuTexture,
              ...(maskGpuTexture ? { maskTexture: maskGpuTexture } : {}),
              width: tile.width,
              height: tile.height,
              evalOffset,
              evalSize,
            });
            this.device.queue.submit([encoder.finish()]);
            return { computeResources: pooledCompute, meta: dispatchMeta };
          });
          this.assertNotDisposed();
          reductions[tileIndex] = await readPsnrTextureReduction(computeResources, meta);
        } else {
          await this.renderMetricFrameToTexture({
            resources,
            frame,
            target: slotLease.slot.renderedTexture.texture,
            backgroundColor: getWebGpuSplatDefaultBackgroundColor(),
          });
          this.assertNotDisposed();
          reductions[tileIndex] = await this.computePsnrTextureReductionFromTextures({
            device: this.device,
            renderedTexture: slotLease.slot.renderedTexture.texture,
            groundTruthTexture: groundTruthGpuTexture,
            ...(maskGpuTexture ? { maskTexture: maskGpuTexture } : {}),
            width: tile.width,
            height: tile.height,
            evalOffset,
            evalSize,
          });
        }
        this.assertNotDisposed();
      } finally {
        slotLease.release();
        if (groundTruthTexture) {
          resources.disposeGroundTruthTexture(groundTruthTexture);
        }
        if (maskTexture) {
          resources.disposeGroundTruthTexture(maskTexture);
        }
      }
    };

    if (useSingleEncoder && tiles.length > 1) {
      let nextTile = 0;
      const worker = async (): Promise<void> => {
        while (nextTile < tiles.length) {
          const idx = nextTile++;
          await processTile(idx);
        }
      };
      await Promise.all([worker(), worker()]);
    } else {
      for (let i = 0; i < tiles.length; i++) {
        await processTile(i);
      }
    }

    return computePsnrFromTextureReduction(accumulatePsnrTextureReductions(reductions));
  }

  private renderMetricFrameToTexture({
    resources,
    frame,
    target,
    backgroundColor,
  }: {
    resources: ActivePsnrImageResources;
    frame: SplatCameraFrame;
    target: GPUTexture;
    backgroundColor: WebGpuSplatBackgroundColor;
  }): Promise<void> {
    return this.enqueueRender(() => {
      this.assertNotDisposed(resources);
      this.renderSession.setCamera(frame);
      this.renderSession.setBackgroundColor(backgroundColor);
      // Serialize the shared camera and renderer through submission. The reduction runs
      // on the same queue, so mapping its scalar result also waits for this render.
      return this.renderSession.renderToTexture(target, { completion: 'submitted' });
    });
  }

  private enqueueRender<T>(task: () => Promise<T> | T): Promise<T> {
    const result = this.renderQueue.then(task, task);
    this.renderQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  private createResourceScope(): ActivePsnrImageResources {
    const resources = new ActivePsnrImageResources();
    this.activeResourceScopes.add(resources);
    return resources;
  }

  private recordImageTelemetry({
    telemetryStart,
    image,
    width,
    height,
    tiled,
    result,
  }: {
    telemetryStart: number;
    image: Image;
    width: number;
    height: number;
    tiled: boolean;
    result: WebGpuPsnrTextureResult;
  }): void {
    const durationMs = getWebGpuSplatTelemetryElapsedMs(telemetryStart);
    recordWebGpuSplatTelemetryEvent({
      name: 'psnr-image',
      durationMs,
      imagesPerSecond: durationMs > 0 ? 1000 / durationMs : 0,
      details: {
        imageName: image.name,
        width,
        height,
        tiled,
        validPixelCount: result.validPixelCount,
      },
    });
  }

  private canUseSingleEncoderFastPath(): boolean {
    return !this.hasCustomComputeDeps && typeof this.renderSession.encodeRenderToTexture === 'function';
  }

  trimPools(): void {
    for (const [key, slots] of this.resourcePools.entries()) {
      const remaining: PsnrResourcePoolSlot[] = [];
      for (const slot of slots) {
        if (slot.inUse) {
          remaining.push(slot);
        } else {
          this.destroyPoolSlot(slot);
        }
      }
      if (remaining.length > 0) {
        this.resourcePools.set(key, remaining);
      } else {
        this.resourcePools.delete(key);
      }
    }
  }

  private evictIdlePoolSlots(maxBytes: number): void {
    let totalBytes = 0;
    const idle: PsnrResourcePoolSlot[] = [];
    for (const slots of this.resourcePools.values()) {
      for (const slot of slots) {
        totalBytes += estimatePoolSlotBytes(slot);
        if (!slot.inUse) idle.push(slot);
      }
    }
    if (totalBytes <= maxBytes || idle.length === 0) return;
    idle.sort((a, b) => a.lastUsedAt - b.lastUsedAt);
    for (const slot of idle) {
      if (totalBytes <= maxBytes) break;
      const bytes = estimatePoolSlotBytes(slot);
      const bucket = this.resourcePools.get(slot.key);
      if (bucket) {
        const index = bucket.indexOf(slot);
        if (index !== -1) bucket.splice(index, 1);
        if (bucket.length === 0) this.resourcePools.delete(slot.key);
      }
      this.destroyPoolSlot(slot);
      totalBytes -= bytes;
    }
  }

  private acquirePoolSlot(
    width: number,
    height: number,
    needsComputeResources: boolean
  ): { slot: PsnrResourcePoolSlot; release: () => void } {
    const key = `${width}x${height}`;
    let slots = this.resourcePools.get(key);
    if (!slots) {
      slots = [];
      this.resourcePools.set(key, slots);
    }
    let slot = slots.find((candidate) => !candidate.inUse);
    let pooled = true;
    if (!slot) {
      slot = {
        key,
        width,
        height,
        renderedTexture: this.createRenderedTexture(width, height),
        groundTruthTexture: null,
        maskTexture: null,
        computeResources: needsComputeResources
          ? createPsnrComputeResources(this.device, width, height)
          : null,
        lastUsedAt: ++this.poolUseSeq,
        inUse: true,
        disposed: false,
      };
      if (slots.length < MAX_POOLED_SLOTS_PER_SIZE) {
        slots.push(slot);
        this.evictIdlePoolSlots(MAX_POOL_TOTAL_BYTES);
      } else {
        pooled = false;
      }
    } else {
      slot.inUse = true;
      slot.lastUsedAt = ++this.poolUseSeq;
      if (needsComputeResources && !slot.computeResources) {
        slot.computeResources = createPsnrComputeResources(this.device, width, height);
        this.evictIdlePoolSlots(MAX_POOL_TOTAL_BYTES);
      }
    }
    let released = false;
    return {
      slot,
      release: () => {
        if (released) return;
        released = true;
        if (!pooled || this.disposed) {
          this.destroyPoolSlot(slot);
        } else {
          slot.inUse = false;
          slot.lastUsedAt = ++this.poolUseSeq;
          this.evictIdlePoolSlots(MAX_POOL_TOTAL_BYTES);
        }
      },
    };
  }

  private uploadToPooledGroundTruthTexture(
    slot: PsnrResourcePoolSlot,
    source: ImageBitmap,
    origin: { x: number; y: number },
    width: number,
    height: number
  ): GPUTexture {
    if (!slot.groundTruthTexture) {
      const texture = this.device.createTexture({
        label: `webgpu splat psnr gt pool ${width}x${height}`,
        size: { width, height },
        format: WEBGPU_PSNR_GROUND_TRUTH_FORMAT,
        usage: WEBGPU_PSNR_GROUND_TRUTH_USAGE,
      });
      slot.groundTruthTexture = {
        texture,
        releaseCounter: trackWebGpuSplatDebugCounter('textures'),
      };
    }
    this.device.queue.copyExternalImageToTexture(
      { source, origin },
      { texture: slot.groundTruthTexture.texture, colorSpace: 'srgb', premultipliedAlpha: false },
      { width, height }
    );
    return slot.groundTruthTexture.texture;
  }

  private uploadToPooledMaskTexture(
    slot: PsnrResourcePoolSlot,
    source: ImageBitmap,
    origin: { x: number; y: number },
    width: number,
    height: number
  ): GPUTexture {
    if (!slot.maskTexture) {
      const texture = this.device.createTexture({
        label: `webgpu splat psnr mask pool ${width}x${height}`,
        size: { width, height },
        format: WEBGPU_PSNR_GROUND_TRUTH_FORMAT,
        usage: WEBGPU_PSNR_GROUND_TRUTH_USAGE,
      });
      slot.maskTexture = {
        texture,
        releaseCounter: trackWebGpuSplatDebugCounter('textures'),
      };
    }
    this.device.queue.copyExternalImageToTexture(
      { source, origin },
      { texture: slot.maskTexture.texture, colorSpace: 'srgb', premultipliedAlpha: false },
      { width, height }
    );
    return slot.maskTexture.texture;
  }

  private destroyPoolSlot(slot: PsnrResourcePoolSlot): void {
    if (slot.disposed) return;
    slot.disposed = true;
    slot.renderedTexture.texture.destroy();
    slot.renderedTexture.releaseCounter();
    if (slot.groundTruthTexture) {
      slot.groundTruthTexture.texture.destroy();
      slot.groundTruthTexture.releaseCounter();
      slot.groundTruthTexture = null;
    }
    if (slot.maskTexture) {
      slot.maskTexture.texture.destroy();
      slot.maskTexture.releaseCounter();
      slot.maskTexture = null;
    }
    slot.computeResources?.dispose();
    slot.computeResources = null;
  }

  private disposeResourcePools(): void {
    for (const slots of this.resourcePools.values()) {
      for (const slot of slots) {
        this.destroyPoolSlot(slot);
      }
    }
    this.resourcePools.clear();
  }

  private createRenderedTexture(
    width: number,
    height: number
  ): TrackedGpuTexture {
    const texture = this.device.createTexture({
      label: `webgpu splat psnr rendered pool ${width}x${height}`,
      size: { width, height },
      format: WEBGPU_PSNR_FORMAT,
      usage: WEBGPU_PSNR_RENDER_TARGET_USAGE,
    });
    return {
      texture,
      releaseCounter: trackWebGpuSplatDebugCounter('textures'),
    };
  }

  private assertNotDisposed(resources?: ActivePsnrImageResources): void {
    if (this.disposed) {
      throw new Error('WebGPU splat PSNR session has been disposed');
    }
    if (resources && !this.activeResourceScopes.has(resources)) {
      throw new Error('WebGPU splat PSNR image metric has been disposed');
    }
  }
}

class ActivePsnrImageResources {
  private bitmap: ImageBitmap | null = null;
  private maskBitmap: ImageBitmap | null = null;
  private readonly groundTruthTextures = new Set<WebGpuPsnrGroundTruthTexture>();
  private released = false;

  async decodeBitmap(
    createBitmap: WebGpuCreateImageBitmap,
    file: File,
    role: 'image' | 'mask'
  ): Promise<ImageBitmap> {
    const bitmap = await createBitmap(file, WEBGPU_PSNR_BITMAP_OPTIONS);
    // The session may have been disposed or the other decode may already have failed.
    if (this.released) {
      bitmap.close();
    } else if (role === 'image') {
      this.bitmap = bitmap;
    } else {
      this.maskBitmap = bitmap;
    }
    return bitmap;
  }

  trackGroundTruthTexture(texture: WebGpuPsnrGroundTruthTexture): void {
    if (this.released) {
      texture.dispose();
      return;
    }
    this.groundTruthTextures.add(texture);
  }

  disposeGroundTruthTexture(texture: WebGpuPsnrGroundTruthTexture): void {
    if (this.groundTruthTextures.delete(texture)) {
      texture.dispose();
    }
  }

  releaseAll(): void {
    if (this.released) return;
    this.released = true;
    this.bitmap?.close();
    this.bitmap = null;
    this.maskBitmap?.close();
    this.maskBitmap = null;
    for (const texture of this.groundTruthTextures) {
      texture.dispose();
    }
    this.groundTruthTextures.clear();
  }
}

interface PsnrResourcePoolSlot {
  key: string;
  width: number;
  height: number;
  renderedTexture: TrackedGpuTexture;
  groundTruthTexture: TrackedGpuTexture | null;
  maskTexture: TrackedGpuTexture | null;
  computeResources: WebGpuPsnrComputeResources | null;
  lastUsedAt: number;
  inUse: boolean;
  disposed: boolean;
}

function estimatePoolSlotBytes(slot: PsnrResourcePoolSlot): number {
  const pixels = slot.width * slot.height;
  let bytes = pixels * 8; // rgba16float rendered texture
  if (slot.groundTruthTexture) bytes += pixels * 4;
  if (slot.maskTexture) bytes += pixels * 4;
  if (slot.computeResources) bytes += Math.ceil(slot.width / 16) * Math.ceil(slot.height / 16) * 32;
  return bytes;
}

interface WebGpuPsnrTile {
  originX: number;
  originY: number;
  width: number;
  height: number;
  evalOffsetX: number;
  evalOffsetY: number;
  evalWidth: number;
  evalHeight: number;
}

interface TrackedGpuTexture {
  texture: GPUTexture;
  releaseCounter: () => void;
}

function createPsnrSceneId(file: File, loadedCloud: LoadedGaussianCloud): string {
  return [
    'psnr',
    loadedCloud.format,
    file.name,
    file.size,
    file.lastModified,
    loadedCloud.byteLength,
  ].join(':');
}

function assertPinholeCamera(camera: Camera): void {
  // Defensive backstop only: the UI gate and image selection already exclude non-capable
  // cameras, so this should be unreachable in normal flow. It shares the same capability
  // predicate so it cannot drift from what the UI offered.
  if (cameraModelSupportsSplatMetric(camera.modelId)) {
    return;
  }

  throw new Error(
    `WebGPU PSNR currently requires an undistorted pinhole ground-truth image for camera model ${getCameraModelName(camera.modelId)}`
  );
}

function assertMetricRenderSizeMatchesCamera({
  camera,
  width,
  height,
  imageName,
}: {
  camera: Camera;
  width: number;
  height: number;
  imageName: string;
}): void {
  if (width === camera.width && height === camera.height) {
    return;
  }

  throw new Error(
    `WebGPU PSNR requires full-resolution metric rendering for ${imageName}: requested ${width}x${height}, camera is ${camera.width}x${camera.height}`
  );
}

function assertMetricBitmapSizeMatchesCamera({
  camera,
  sourceWidth,
  sourceHeight,
  imageName,
}: {
  camera: Camera;
  sourceWidth: number;
  sourceHeight: number;
  imageName: string;
}): void {
  if (sourceWidth === camera.width && sourceHeight === camera.height) {
    return;
  }

  throw new PsnrMetricImageDimensionMismatchError(
    `WebGPU PSNR requires an ${PSNR_METRIC_IMAGE_MISMATCH_MARKER} for ${imageName}: decoded ${sourceWidth}x${sourceHeight}, camera is ${camera.width}x${camera.height}. Load the image set that belongs to the sparse model.`
  );
}

function assertMetricMaskBitmapSizeMatchesCamera({
  camera,
  sourceWidth,
  sourceHeight,
  imageName,
}: {
  camera: Camera;
  sourceWidth: number;
  sourceHeight: number;
  imageName: string;
}): void {
  if (sourceWidth === camera.width && sourceHeight === camera.height) {
    return;
  }

  throw new Error(
    `WebGPU PSNR requires a mask matching the PINHOLE camera for ${imageName}: decoded ${sourceWidth}x${sourceHeight}, camera is ${camera.width}x${camera.height}.`
  );
}

function getCameraModelName(modelId: Camera['modelId']): string {
  for (const [name, value] of Object.entries(CameraModelId)) {
    if (value === modelId) return name;
  }
  return String(modelId);
}

function getMaxTextureDimension2D(device: GPUDevice): number {
  const maxTextureDimension2D = device.limits?.maxTextureDimension2D;
  if (typeof maxTextureDimension2D === 'number' && Number.isInteger(maxTextureDimension2D) && maxTextureDimension2D > 0) {
    return maxTextureDimension2D;
  }
  return Number.MAX_SAFE_INTEGER;
}

function fitsSingleTexture(
  maxTextureDimension2D: number,
  targetWidth: number,
  targetHeight: number,
  sourceWidth: number,
  sourceHeight: number
): boolean {
  return targetWidth <= maxTextureDimension2D
    && targetHeight <= maxTextureDimension2D
    && sourceWidth <= maxTextureDimension2D
    && sourceHeight <= maxTextureDimension2D;
}

function assertTiledOverflowSupported({
  maxTextureDimension2D,
  sourceWidth,
  sourceHeight,
  targetWidth,
  targetHeight,
}: {
  maxTextureDimension2D: number;
  sourceWidth: number;
  sourceHeight: number;
  targetWidth: number;
  targetHeight: number;
}): void {
  if (sourceWidth !== targetWidth || sourceHeight !== targetHeight) {
    throw new Error(
      `WebGPU PSNR texture-limit tiling currently requires decoded source size ${sourceWidth}x${sourceHeight} to match target size ${targetWidth}x${targetHeight}`
    );
  }
  if (!Number.isInteger(maxTextureDimension2D) || maxTextureDimension2D <= 0) {
    throw new Error('WebGPU PSNR texture-limit tiling requires a positive maxTextureDimension2D');
  }
}

function createAxisTiles(fullSize: number, maxDim: number): Array<{
  origin: number;
  size: number;
  evalOffset: number;
  evalSize: number;
}> {
  const minDim = 2 * SSIM_APRON_RADIUS + 1;
  if (maxDim < minDim) {
    throw new Error(`WebGPU PSNR texture-limit tiling requires maxTextureDimension2D >= ${minDim}, got ${maxDim}`);
  }
  const apron = SSIM_APRON_RADIUS;
  const slices: Array<{ origin: number; size: number; evalOffset: number; evalSize: number }> = [];
  for (let evalStart = 0; evalStart < fullSize; ) {
    const leadApron = Math.min(apron, evalStart);
    const maxEvalForEdge = maxDim - leadApron;
    const remaining = fullSize - evalStart;
    const evalSize = remaining <= maxEvalForEdge
      ? remaining
      : Math.max(1, maxEvalForEdge - apron);
    const trailApron = Math.min(apron, fullSize - (evalStart + evalSize));
    slices.push({
      origin: evalStart - leadApron,
      size: leadApron + evalSize + trailApron,
      evalOffset: leadApron,
      evalSize,
    });
    evalStart += evalSize;
  }
  return slices;
}

function createPsnrTiles(width: number, height: number, maxTextureDimension2D: number): WebGpuPsnrTile[] {
  const tiles: WebGpuPsnrTile[] = [];
  const maxDim = requirePositiveInteger(maxTextureDimension2D, 'tile size');
  const ySlices = createAxisTiles(height, maxDim);
  const xSlices = createAxisTiles(width, maxDim);
  for (const y of ySlices) {
    for (const x of xSlices) {
      tiles.push({
        originX: x.origin,
        originY: y.origin,
        width: x.size,
        height: y.size,
        evalOffsetX: x.evalOffset,
        evalOffsetY: y.evalOffset,
        evalWidth: x.evalSize,
        evalHeight: y.evalSize,
      });
    }
  }
  return tiles;
}

function requirePositiveInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Invalid WebGPU splat PSNR ${name}: expected a positive integer`);
  }
  return value;
}
