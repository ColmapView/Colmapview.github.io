import type { Camera, Image } from '../../types/colmap';
import type { Sim3dEuler } from '../../types/sim3d';
import {
  loadGaussianCloudFromFile as defaultLoadGaussianCloudFromFile,
} from '../gaussianCloudLoader';
import type { LoadedGaussianCloud } from '../gaussianCloud';
import { shouldPageSplat } from '../pagedSplat';
import { PAGED_SPLAT_METRIC_REASON } from '../../utils/splatBackendPolicy';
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
  encodePsnrTextureReduction,
  readPsnrTextureReduction,
  type WebGpuPsnrTextureReduction,
  type WebGpuPsnrTextureResult,
} from './psnrTextureCompute';
import {
  ActivePsnrImageResources,
  PsnrResourcePool,
  WEBGPU_PSNR_FORMAT,
  type WebGpuCreateImageBitmap,
} from './psnrResourcePool';
import {
  assertMetricBitmapSizeMatchesCamera,
  assertMetricMaskBitmapSizeMatchesCamera,
  assertMetricRenderSizeMatchesCamera,
  assertPinholeCamera,
  assertTiledOverflowSupported,
  createPsnrTiles,
  fitsSingleTexture,
  getMaxTextureDimension2D,
  requirePositiveInteger,
} from './psnrTilePlanner';
import {
  trackWebGpuSplatDebugCounter,
} from './webGpuSplatDebugCounters';
import {
  getWebGpuSplatDefaultBackgroundColor,
  type WebGpuSplatBackgroundColor,
} from './splatRenderBackground';
import { decodeRasterBitmap } from '../../utils/rasterDecode';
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

const createDefaultImageBitmap: WebGpuCreateImageBitmap = (source, options) => {
  return decodeRasterBitmap(source, options);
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
  private readonly pool: PsnrResourcePool;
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
    this.pool = new PsnrResourcePool(device);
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

  trimPools(): void {
    this.pool.trim();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const resources of this.activeResourceScopes) {
      resources.releaseAll();
    }
    this.activeResourceScopes.clear();
    this.pool.dispose();
    this.renderSession.dispose();
    this.ownedManager?.dispose();
    this.releasePsnrSessionCounter();
  }

  private resolveInputTexture(
    resources: ActivePsnrImageResources,
    slot: ReturnType<PsnrResourcePool['acquire']>['slot'],
    kind: 'gt' | 'mask',
    bitmap: ImageBitmap,
    origin: { x: number; y: number },
    width: number,
    height: number,
    tiled: boolean
  ): { gpuTexture: GPUTexture; tracked: WebGpuPsnrGroundTruthTexture | null } {
    if (this.hasCustomGroundTruthFactory) {
      const tracked = this.createGroundTruthTexture({
        device: this.device,
        source: bitmap,
        ...(tiled ? { sourceOrigin: origin, sourceWidth: width, sourceHeight: height } : {}),
        targetWidth: width,
        targetHeight: height,
      });
      resources.trackGroundTruthTexture(tracked);
      return { gpuTexture: tracked.texture, tracked };
    }
    return {
      gpuTexture: this.pool.uploadPooledTexture(slot, kind, bitmap, origin, width, height),
      tracked: null,
    };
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
    const slotLease = this.pool.acquire(width, height, useSingleEncoder);
    try {
      const frame = this.createMetricFrame({
        image,
        camera,
        width,
        height,
        transform,
        modelTransform,
      });
      const groundTruthGpuTexture = this.resolveInputTexture(
        resources, slotLease.slot, 'gt', bitmap, { x: 0, y: 0 }, width, height, false
      ).gpuTexture;
      const maskGpuTexture = maskBitmap
        ? this.resolveInputTexture(
            resources, slotLease.slot, 'mask', maskBitmap, { x: 0, y: 0 }, width, height, false
          ).gpuTexture
        : undefined;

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
      const slotLease = this.pool.acquire(tile.width, tile.height, useSingleEncoder);
      let groundTruthTexture: WebGpuPsnrGroundTruthTexture | null = null;
      let maskTexture: WebGpuPsnrGroundTruthTexture | null = null;
      const evalOffset = { x: tile.evalOffsetX, y: tile.evalOffsetY };
      const evalSize = { width: tile.evalWidth, height: tile.evalHeight };

      try {
        const gtResolved = this.resolveInputTexture(
          resources,
          slotLease.slot,
          'gt',
          bitmap,
          { x: tile.originX, y: tile.originY },
          tile.width,
          tile.height,
          true
        );
        groundTruthTexture = gtResolved.tracked;
        const groundTruthGpuTexture = gtResolved.gpuTexture;
        let maskGpuTexture: GPUTexture | undefined;
        if (maskBitmap) {
          const maskResolved = this.resolveInputTexture(
            resources,
            slotLease.slot,
            'mask',
            maskBitmap,
            { x: tile.originX, y: tile.originY },
            tile.width,
            tile.height,
            true
          );
          maskTexture = maskResolved.tracked;
          maskGpuTexture = maskResolved.gpuTexture;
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

  private assertNotDisposed(resources?: ActivePsnrImageResources): void {
    if (this.disposed) {
      throw new Error('WebGPU splat PSNR session has been disposed');
    }
    if (resources && !this.activeResourceScopes.has(resources)) {
      throw new Error('WebGPU splat PSNR image metric has been disposed');
    }
  }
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
