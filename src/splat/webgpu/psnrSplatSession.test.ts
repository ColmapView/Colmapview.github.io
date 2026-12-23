import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCamera, buildFile, buildImage } from '../../test/builders';
import { CameraModelId } from '../../types/colmap';
import type { GaussianCloud, LoadedGaussianCloud } from '../gaussianCloud';
import {
  createWebGpuSplatPsnrSession,
  type WebGpuSplatPsnrSessionDeps,
} from './psnrSplatSession';
import type { GpuGaussianSceneRef } from './gaussianSceneResourceManager';
import type { SplatCameraFrame, SplatRenderSession } from './gaussianRenderer';
import {
  getWebGpuSplatDebugCounters,
  resetWebGpuSplatDebugCountersForTests,
} from './webGpuSplatDebugCounters';
import {
  getWebGpuSplatTelemetryEvents,
  resetWebGpuSplatTelemetryEventsForTests,
} from './webGpuSplatTelemetry';

const GPU_TEXTURE_USAGE_COPY_SRC = 0x01;
const GPU_TEXTURE_USAGE_TEXTURE_BINDING = 0x04;
const GPU_TEXTURE_USAGE_RENDER_ATTACHMENT = 0x10;
const unsupportedMetricCameraModels = Object.entries(CameraModelId)
  .filter(([, modelId]) => modelId !== CameraModelId.SIMPLE_PINHOLE && modelId !== CameraModelId.PINHOLE) as Array<[string, CameraModelId]>;

function makeCloud(): GaussianCloud {
  return {
    count: 1,
    positions: new Float32Array([0, 0, 0]),
    scales: new Float32Array([1, 1, 1]),
    rotations: new Float32Array([1, 0, 0, 0]),
    opacities: new Float32Array([0.5]),
    sh0: new Float32Array([0.1, 0.2, 0.3]),
    shDegree: 0,
  };
}

function makeLoadedCloud(file: File): LoadedGaussianCloud {
  return {
    file,
    format: 'spz',
    byteLength: 123,
    cloud: makeCloud(),
  };
}

function makeTexture(label: string, width = 4, height = 3) {
  return {
    label,
    width,
    height,
    createView: vi.fn(() => ({ label: `${label}:view` } as unknown as GPUTextureView)),
    destroy: vi.fn(),
  } as unknown as GPUTexture & { destroy: ReturnType<typeof vi.fn> };
}

function makeDevice(options: {
  maxTextureDimension2D?: number;
} = {}) {
  const textures: GPUTextureDescriptor[] = [];
  return {
    textures,
    device: {
      limits: {
        maxTextureDimension2D: options.maxTextureDimension2D ?? 8192,
      },
      createTexture: vi.fn((descriptor: GPUTextureDescriptor) => {
        textures.push(descriptor);
        const size = descriptor.size as { width: number; height: number };
        return makeTexture(String(descriptor.label ?? 'texture'), size.width, size.height);
      }),
    } as unknown as GPUDevice,
  };
}

function makeSceneRef(device: GPUDevice, release: () => void): GpuGaussianSceneRef {
  return {
    sceneId: 'scene',
    device,
    count: 1,
    shDegree: 0,
    bounds: {
      min: [0, 0, 0],
      max: [0, 0, 0],
      center: [0, 0, 0],
      size: 1,
    },
    gaussianBuffer: { destroy: vi.fn() },
    shBuffer: { destroy: vi.fn() },
    gaussianByteLength: 64,
    shByteLength: 0,
    release,
  };
}

function makeRenderSession(): SplatRenderSession {
  return {
    setCamera: vi.fn(),
    setBackgroundColor: vi.fn(),
    resize: vi.fn(),
    renderToCanvas: vi.fn(),
    renderToTexture: vi.fn(async () => undefined),
    getReadyState: vi.fn<SplatRenderSession['getReadyState']>(() => 'initializing'),
    onFirstFrame: vi.fn(() => vi.fn()),
    dispose: vi.fn(),
  };
}

function makeFrame(): SplatCameraFrame {
  const viewMatrix = new Float32Array(16);
  const projectionMatrix = new Float32Array(16);
  const worldMatrix = new Float32Array(16);
  viewMatrix[0] = 1;
  viewMatrix[5] = 1;
  viewMatrix[10] = 1;
  viewMatrix[15] = 1;
  projectionMatrix[0] = 2;
  projectionMatrix[5] = 2;
  projectionMatrix[10] = -1;
  projectionMatrix[15] = 1;
  worldMatrix[0] = 1;
  worldMatrix[5] = 1;
  worldMatrix[10] = 1;
  worldMatrix[15] = 1;

  return {
    viewport: {
      cssWidth: 4,
      cssHeight: 3,
      pixelWidth: 4,
      pixelHeight: 3,
      dpr: 1,
    },
    camera: {
      kind: 'perspective',
      viewMatrix,
      projectionMatrix,
      worldMatrix,
      position: [0, 0, 0],
      near: 0.1,
      far: 100,
    },
  };
}

function makeBitmap(width = 4, height = 3) {
  return {
    width,
    height,
    close: vi.fn(),
  } as unknown as ImageBitmap & { close: ReturnType<typeof vi.fn> };
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function createHarness(options: {
  device?: GPUDevice;
  renderSession?: SplatRenderSession;
  createRenderSession?: WebGpuSplatPsnrSessionDeps['createRenderSession'];
  computePsnrFromTextures?: WebGpuSplatPsnrSessionDeps['computePsnrFromTextures'];
  computePsnrTextureReductionFromTextures?: WebGpuSplatPsnrSessionDeps['computePsnrTextureReductionFromTextures'];
  createMetricFrame?: WebGpuSplatPsnrSessionDeps['createMetricFrame'];
} = {}) {
  const splatFile = buildFile('scene.spz', 'spz');
  const loadedCloud = makeLoadedCloud(splatFile);
  const sceneRelease = vi.fn();
  const device = options.device ?? makeDevice().device;
  const sceneRef = makeSceneRef(device, sceneRelease);
  const resourceManager = {
    acquire: vi.fn(() => sceneRef),
    dispose: vi.fn(),
  };
  const renderSession = options.renderSession ?? makeRenderSession();
  const bitmap = makeBitmap();
  const groundTruthTexture = {
    texture: makeTexture('ground-truth'),
    width: 4,
    height: 3,
    dispose: vi.fn(),
  };
  const metric = {
    sumSquaredError: 492,
    psnr: 32,
    mse: 41,
    validPixelCount: 12,
  };
  const deps = {
    loadGaussianCloudFromFile: vi.fn(async () => loadedCloud),
    createSceneResourceManager: vi.fn(() => resourceManager),
    createRenderSession: options.createRenderSession ?? vi.fn(() => renderSession),
    createBitmap: vi.fn(async () => bitmap),
    createGroundTruthTexture: vi.fn(() => groundTruthTexture),
    computePsnrFromTextures: options.computePsnrFromTextures ?? vi.fn(async () => metric),
    computePsnrTextureReductionFromTextures: options.computePsnrTextureReductionFromTextures
      ?? vi.fn(async () => ({ sumSquaredError: 0, validPixelCount: 1 })),
    createMetricFrame: options.createMetricFrame ?? vi.fn(() => makeFrame()),
  } satisfies WebGpuSplatPsnrSessionDeps;

  return {
    bitmap,
    deps,
    groundTruthTexture,
    loadedCloud,
    metric,
    renderSession,
    resourceManager,
    sceneRef,
    sceneRelease,
    splatFile,
    device,
  };
}

describe('WebGPU splat PSNR session', () => {
  beforeEach(() => {
    resetWebGpuSplatDebugCountersForTests();
    resetWebGpuSplatTelemetryEventsForTests();
  });

  it('rejects paged sources before decoding or accepting a partial visible cloud', async () => {
    const { device, splatFile, deps, loadedCloud } = createHarness();
    Object.defineProperty(splatFile, 'size', { value: 64 * 1024 * 1024 });
    await expect(createWebGpuSplatPsnrSession({ device, splatFile, deps })).rejects.toThrow(/paged/i);
    await expect(createWebGpuSplatPsnrSession({ device, splatFile, deps, loadedCloud })).rejects.toThrow(/paged/i);
    expect(deps.loadGaussianCloudFromFile).not.toHaveBeenCalled();
    expect(deps.createRenderSession).not.toHaveBeenCalled();
  });

  it('computes from resident buffers without reading the PLY or taking ownership of the scene', async () => {
    const { deps, sceneRef, metric, renderSession } = createHarness();
    deps.loadGaussianCloudFromFile.mockRejectedValue(new Error('Unexpected PLY read'));
    const session = await createWebGpuSplatPsnrSession({
      splatFile: buildFile('trained.ply', 'ply'),
      borrowedScene: sceneRef,
      deps,
    });
    try {
      await expect(session.computeImageMetric({
        imageFile: buildFile('image.jpg'),
        image: buildImage(),
        camera: buildCamera({ width: 4, height: 3 }),
        width: 4,
        height: 3,
      })).resolves.toEqual(metric);
      expect(deps.createSceneResourceManager).not.toHaveBeenCalled();
      expect(renderSession.renderToTexture).toHaveBeenCalledTimes(1);
    } finally {
      session.dispose();
    }
    expect(renderSession.dispose).toHaveBeenCalledTimes(1);
    expect(sceneRef.gaussianBuffer.destroy).not.toHaveBeenCalled();
    expect(sceneRef.shBuffer.destroy).not.toHaveBeenCalled();
  });

  it('can create an isolated metric render session on shared visible scene resources', async () => {
    const fakeDevice = makeDevice();
    const harness = createHarness({ device: fakeDevice.device });
    const sharedDispose = vi.fn();
    const sharedResourceManager = {
      acquire: vi.fn(() => harness.sceneRef),
      dispose: sharedDispose,
    };

    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      loadedCloud: harness.loadedCloud,
      sharedScene: {
        sceneId: 'visible-scene',
        resourceManager: sharedResourceManager,
      },
      deps: harness.deps,
    });

    expect(harness.deps.createSceneResourceManager).not.toHaveBeenCalled();
    expect(sharedResourceManager.acquire).toHaveBeenCalledWith(fakeDevice.device, {
      sceneId: 'visible-scene',
      cloud: harness.loadedCloud.cloud,
      labelPrefix: 'psnr scene.spz',
    });
    expect(harness.deps.createRenderSession).toHaveBeenCalledWith(expect.objectContaining({
      device: fakeDevice.device,
      scene: harness.sceneRef,
      format: 'rgba16float',
      width: 1,
      height: 1,
      directRgba16Float: true,
    }));

    session.dispose();

    expect(harness.renderSession.dispose).toHaveBeenCalledTimes(1);
    expect(sharedDispose).not.toHaveBeenCalled();
  });

  it('renders pinhole image metrics through offscreen textures and tiny texture reduction', async () => {
    const fakeDevice = makeDevice();
    const harness = createHarness({ device: fakeDevice.device });
    const image = buildImage();
    const camera = buildCamera({ width: 4, height: 3 });
    const imageFile = buildFile('image.jpg');
    const transform = {
      scale: 1.5,
      rotationX: 0.1,
      rotationY: -0.2,
      rotationZ: 0.3,
      translationX: 1,
      translationY: 2,
      translationZ: -3,
    };

    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      psnrSessions: 1,
      activePsnrImageJobs: 0,
      textures: 0,
    });
    const metric = await session.computeImageMetric({
      imageFile,
      image,
      camera,
      width: 4,
      height: 3,
      transform,
    });

    expect(metric).toEqual(harness.metric);
    expect(harness.deps.loadGaussianCloudFromFile).toHaveBeenCalledWith(harness.splatFile);
    expect(harness.resourceManager.acquire).toHaveBeenCalledWith(fakeDevice.device, expect.objectContaining({
      cloud: harness.loadedCloud.cloud,
      labelPrefix: 'psnr scene.spz',
      sceneId: expect.stringContaining('psnr:spz:scene.spz'),
    }));
    expect(harness.deps.createRenderSession).toHaveBeenCalledWith(expect.objectContaining({
      device: fakeDevice.device,
      scene: harness.sceneRef,
      format: 'rgba16float',
      width: 1,
      height: 1,
      backgroundColor: [0, 0, 0, 1],
      sortAlgorithm: 'radix',
      directRgba16Float: true,
    }));
    const renderSessionOptions = vi.mocked(harness.deps.createRenderSession).mock.calls[0][0];
    expect(renderSessionOptions).not.toHaveProperty('canvasContext');
    expect(harness.deps.createBitmap).toHaveBeenCalledWith(imageFile, {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    });
    expect(harness.deps.createMetricFrame).toHaveBeenCalledWith({
      image,
      camera,
      width: 4,
      height: 3,
      transform,
      modelTransform: undefined,
    });
    expect(harness.renderSession.setCamera).toHaveBeenCalledTimes(1);
    expect(harness.renderSession.renderToTexture).toHaveBeenCalledTimes(1);
    expect(harness.renderSession.renderToCanvas).not.toHaveBeenCalled();
    expect(fakeDevice.textures).toEqual([
      expect.objectContaining({
        format: 'rgba16float',
        size: { width: 4, height: 3 },
        usage: GPU_TEXTURE_USAGE_COPY_SRC
          | GPU_TEXTURE_USAGE_TEXTURE_BINDING
          | GPU_TEXTURE_USAGE_RENDER_ATTACHMENT,
      }),
    ]);
    const renderedTexture = vi.mocked(harness.renderSession.renderToTexture).mock.calls[0][0];
    expect(harness.deps.computePsnrFromTextures).toHaveBeenCalledWith({
      device: fakeDevice.device,
      renderedTexture,
      groundTruthTexture: harness.groundTruthTexture.texture,
      width: 4,
      height: 3,
    });
    expect(harness.groundTruthTexture.dispose).toHaveBeenCalledTimes(1);
    expect(harness.bitmap.close).toHaveBeenCalledTimes(1);
    // Pooled renderedTexture is retained until session disposal.
    expect(renderedTexture.destroy).not.toHaveBeenCalled();
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      psnrSessions: 1,
      activePsnrImageJobs: 0,
      textures: 1,
    });
    expect(getWebGpuSplatTelemetryEvents()).toContainEqual(expect.objectContaining({
      name: 'psnr-image',
      imagesPerSecond: expect.any(Number),
      details: expect.objectContaining({
        imageName: image.name,
        width: 4,
        height: 3,
        tiled: false,
        validPixelCount: 12,
      }),
    }));

    session.dispose();
    session.dispose();
    expect(renderedTexture.destroy).toHaveBeenCalledTimes(1);
    expect(harness.renderSession.dispose).toHaveBeenCalledTimes(1);
    expect(harness.resourceManager.dispose).toHaveBeenCalledTimes(1);
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      psnrSessions: 0,
      activePsnrImageJobs: 0,
      textures: 0,
    });
  });

  it('computes low finite PSNR metrics without extra diagnostic renders', async () => {
    const fakeDevice = makeDevice();
    const lowMetric = {
      sumSquaredError: 1_000_000,
      psnr: 15,
      mse: 27_777.78,
      validPixelCount: 12,
    };
    const computePsnrFromTextures = vi.fn().mockResolvedValueOnce(lowMetric);
    const harness = createHarness({
      device: fakeDevice.device,
      computePsnrFromTextures,
    });
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    const metric = await session.computeImageMetric({
      imageFile: buildFile('low.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    });

    expect(metric).toEqual(lowMetric);
    const renderedTexture = vi.mocked(harness.renderSession.renderToTexture).mock.calls[0][0];
    expect(harness.renderSession.renderToTexture).toHaveBeenCalledTimes(1);
    expect(harness.renderSession.setBackgroundColor).toHaveBeenNthCalledWith(1, [0, 0, 0, 1]);
    expect(computePsnrFromTextures).toHaveBeenNthCalledWith(1, {
      device: fakeDevice.device,
      renderedTexture,
      groundTruthTexture: harness.groundTruthTexture.texture,
      width: 4,
      height: 3,
    });
    expect(renderedTexture.destroy).not.toHaveBeenCalled();
    expect(harness.groundTruthTexture.dispose).toHaveBeenCalledTimes(1);

    session.dispose();
    expect(renderedTexture.destroy).toHaveBeenCalledTimes(1);
  });

  it('uploads an image mask texture and applies it to PSNR and SSIM reduction', async () => {
    const fakeDevice = makeDevice();
    const harness = createHarness({ device: fakeDevice.device });
    const maskFile = buildFile('image.jpg.png', 'mask');
    const maskBitmap = makeBitmap();
    const maskTexture = {
      texture: makeTexture('mask'),
      width: 4,
      height: 3,
      dispose: vi.fn(),
    };
    harness.deps.createBitmap
      .mockResolvedValueOnce(harness.bitmap)
      .mockResolvedValueOnce(maskBitmap);
    harness.deps.createGroundTruthTexture
      .mockReturnValueOnce(harness.groundTruthTexture)
      .mockReturnValueOnce(maskTexture);
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });
    const image = buildImage();
    const camera = buildCamera({ width: 4, height: 3 });
    const imageFile = buildFile('image.jpg');

    const metric = await session.computeImageMetric({
      imageFile,
      maskFile,
      image,
      camera,
      width: 4,
      height: 3,
    });

    expect(metric).toEqual(harness.metric);
    expect(harness.deps.createBitmap).toHaveBeenNthCalledWith(1, imageFile, {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    });
    expect(harness.deps.createBitmap).toHaveBeenNthCalledWith(2, maskFile, {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    });
    expect(harness.deps.createGroundTruthTexture).toHaveBeenNthCalledWith(1, expect.objectContaining({
      source: harness.bitmap,
      targetWidth: 4,
      targetHeight: 3,
    }));
    expect(harness.deps.createGroundTruthTexture).toHaveBeenNthCalledWith(2, expect.objectContaining({
      source: maskBitmap,
      targetWidth: 4,
      targetHeight: 3,
    }));
    const renderedTexture = vi.mocked(harness.renderSession.renderToTexture).mock.calls[0][0];
    expect(harness.deps.computePsnrFromTextures).toHaveBeenCalledWith({
      device: fakeDevice.device,
      renderedTexture,
      groundTruthTexture: harness.groundTruthTexture.texture,
      maskTexture: maskTexture.texture,
      width: 4,
      height: 3,
    });
    expect(harness.groundTruthTexture.dispose).toHaveBeenCalledTimes(1);
    expect(maskTexture.dispose).toHaveBeenCalledTimes(1);
    expect(harness.bitmap.close).toHaveBeenCalledTimes(1);
    expect(maskBitmap.close).toHaveBeenCalledTimes(1);

    session.dispose();
  });

  it('submits single-image metrics without waiting for scalar readback before returning a handle', async () => {
    const fakeDevice = makeDevice();
    const pendingMetric = createDeferred<{
      sumSquaredError: number;
      psnr: number;
      mse: number;
      validPixelCount: number;
    }>();
    const computePsnrFromTextures = vi.fn(() => pendingMetric.promise);
    const harness = createHarness({
      device: fakeDevice.device,
      computePsnrFromTextures,
    });
    const image = buildImage();
    const camera = buildCamera({ width: 4, height: 3 });
    const imageFile = buildFile('image.jpg');
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    const submitted = await session.submitImageMetric({
      imageFile,
      image,
      camera,
      width: 4,
      height: 3,
    });
    await flushPromises();

    expect(harness.renderSession.renderToTexture).toHaveBeenCalledTimes(1);
    expect(computePsnrFromTextures).toHaveBeenCalledTimes(1);
    expect(harness.groundTruthTexture.dispose).not.toHaveBeenCalled();
    expect(harness.bitmap.close).not.toHaveBeenCalled();
    const renderedTexture = vi.mocked(harness.renderSession.renderToTexture).mock.calls[0][0];
    expect(renderedTexture.destroy).not.toHaveBeenCalled();

    pendingMetric.resolve(harness.metric);
    await expect(submitted.result).resolves.toEqual(harness.metric);

    expect(harness.groundTruthTexture.dispose).toHaveBeenCalledTimes(1);
    expect(harness.bitmap.close).toHaveBeenCalledTimes(1);
    expect(renderedTexture.destroy).not.toHaveBeenCalled();
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      psnrSessions: 1,
      activePsnrImageJobs: 0,
      textures: 1,
    });

    submitted.dispose();
    session.dispose();
    expect(harness.groundTruthTexture.dispose).toHaveBeenCalledTimes(1);
    expect(harness.bitmap.close).toHaveBeenCalledTimes(1);
    expect(renderedTexture.destroy).toHaveBeenCalledTimes(1);
  });

  it('starts reduction after render submission without waiting for a queue drain', async () => {
    const fakeDevice = makeDevice();
    const renderSubmitted = createDeferred<void>();
    const queueDrained = createDeferred<void>();
    const renderSession = makeRenderSession();
    vi.mocked(renderSession.renderToTexture).mockImplementation((_target, options) =>
      options?.completion === 'submitted' ? renderSubmitted.promise : queueDrained.promise
    );
    const metric = {
      sumSquaredError: 492,
      psnr: 32,
      mse: 41,
      validPixelCount: 12,
    };
    const computePsnrFromTextures = vi.fn(async () => metric);
    const harness = createHarness({
      device: fakeDevice.device,
      renderSession,
      computePsnrFromTextures,
    });
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    const submitted = await session.submitImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    });
    await flushPromises();

    expect(computePsnrFromTextures).not.toHaveBeenCalled();
    renderSubmitted.resolve();
    await flushPromises();

    expect(computePsnrFromTextures).toHaveBeenCalledTimes(1);
    queueDrained.resolve();
    await expect(submitted.result).resolves.toEqual(metric);

    submitted.dispose();
    session.dispose();
  });

  it('skips a cancelled queued render without touching its destroyed target or changing the active camera', async () => {
    const firstRender = createDeferred<void>();
    const { deps, device, splatFile, renderSession, metric, bitmap, groundTruthTexture } = createHarness();
    vi.mocked(renderSession.renderToTexture).mockReturnValueOnce(firstRender.promise);
    const cancelledBitmap = makeBitmap();
    const cancelledTexture = { ...groundTruthTexture, texture: makeTexture('cancelled'), dispose: vi.fn() };
    deps.createBitmap.mockResolvedValueOnce(bitmap).mockResolvedValueOnce(cancelledBitmap);
    deps.createGroundTruthTexture.mockReturnValueOnce(groundTruthTexture).mockReturnValueOnce(cancelledTexture);
    const session = await createWebGpuSplatPsnrSession({ device, splatFile, deps });
    const camera = buildCamera({ width: 4, height: 3 });
    const submit = (name: string) => session.submitImageMetric({
      imageFile: buildFile(name),
      image: buildImage({ name }),
      camera,
      width: 4,
      height: 3,
    });

    const first = await submit('first.jpg');
    const cancelled = await submit('cancelled.jpg');
    const cancelledResult = expect(cancelled.result).rejects.toThrow(/disposed/);
    cancelled.dispose();
    expect(cancelledBitmap.close).toHaveBeenCalledTimes(1);
    expect(cancelledTexture.dispose).toHaveBeenCalledTimes(1);
    expect(bitmap.close).not.toHaveBeenCalled();
    expect(groundTruthTexture.dispose).not.toHaveBeenCalled();
    expect(renderSession.setCamera).toHaveBeenCalledTimes(1);

    firstRender.resolve();
    await cancelledResult;
    await expect(first.result).resolves.toEqual(metric);
    expect(renderSession.setCamera).toHaveBeenCalledTimes(1);
    expect(renderSession.renderToTexture).toHaveBeenCalledTimes(1);
    // Two concurrent submissions allocate up to 2 pooled slots for the same size.
    expect(getWebGpuSplatDebugCounters()).toMatchObject({ textures: 2, activePsnrImageJobs: 0 });
    session.dispose();
    expect(getWebGpuSplatDebugCounters()).toMatchObject({ textures: 0, activePsnrImageJobs: 0 });
  });

  it('treats pinhole cameras with unequal fx and fy as undistorted metric inputs', async () => {
    const fakeDevice = makeDevice();
    const harness = createHarness({ device: fakeDevice.device });
    const image = buildImage();
    const camera = buildCamera({
      modelId: CameraModelId.PINHOLE,
      width: 4,
      height: 3,
      params: [700, 500, 2, 1.5],
    });
    const imageFile = buildFile('anisotropic-pinhole.jpg');
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    const metric = await session.computeImageMetric({
      imageFile,
      image,
      camera,
      width: 4,
      height: 3,
    });

    expect(metric).toEqual(harness.metric);
    expect(harness.deps.createBitmap).toHaveBeenCalledTimes(1);
    expect(harness.deps.createGroundTruthTexture).toHaveBeenCalledTimes(1);
    expect(harness.deps.createMetricFrame).toHaveBeenCalledWith({
      image,
      camera,
      width: 4,
      height: 3,
      transform: undefined,
      modelTransform: undefined,
    });
    expect(harness.deps.computePsnrFromTextures).toHaveBeenCalledTimes(1);
  });

  it('invokes the default createImageBitmap with the global receiver', async () => {
    // Optional, so the cleanup can delete the stub when no global existed; intersecting with
    // typeof globalThis made it required.
    const mutableGlobal: { createImageBitmap?: typeof createImageBitmap } = globalThis;
    const originalCreateImageBitmap = mutableGlobal.createImageBitmap;
    const fakeDevice = makeDevice();
    const harness = createHarness({ device: fakeDevice.device });
    const deps: WebGpuSplatPsnrSessionDeps = { ...harness.deps };
    delete deps.createBitmap;
    const imageFile = buildFile('image.jpg');
    const createImageBitmapMock = vi.fn(function (
      this: typeof globalThis,
      _source: ImageBitmapSource,
      _options?: ImageBitmapOptions
    ) {
      expect(this).toBe(globalThis);
      return Promise.resolve(harness.bitmap);
    });
    mutableGlobal.createImageBitmap = createImageBitmapMock as unknown as typeof createImageBitmap;

    try {
      const session = await createWebGpuSplatPsnrSession({
        device: fakeDevice.device,
        splatFile: harness.splatFile,
        deps,
      });

      await session.computeImageMetric({
        imageFile,
        image: buildImage(),
        camera: buildCamera({ width: 4, height: 3 }),
        width: 4,
        height: 3,
      });

      expect(createImageBitmapMock).toHaveBeenCalledWith(imageFile, {
        colorSpaceConversion: 'none',
        premultiplyAlpha: 'none',
      });
    } finally {
      if (originalCreateImageBitmap) {
        mutableGlobal.createImageBitmap = originalCreateImageBitmap;
      } else {
        delete mutableGlobal.createImageBitmap;
      }
    }
  });

  it('rejects distorted cameras before decoding or allocating metric textures', async () => {
    const fakeDevice = makeDevice();
    const harness = createHarness({ device: fakeDevice.device });
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    await expect(session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage(),
      camera: buildCamera({
        modelId: CameraModelId.OPENCV,
        params: [500, 500, 2, 1.5, 0.1, 0.01, 0, 0],
      }),
      width: 4,
      height: 3,
    })).rejects.toThrow('WebGPU PSNR currently requires an undistorted pinhole ground-truth image');

    expect(harness.deps.createBitmap).not.toHaveBeenCalled();
    expect(fakeDevice.textures).toEqual([]);
  });

  it('rejects scaled metric render targets before decoding or allocating metric textures', async () => {
    const fakeDevice = makeDevice();
    const harness = createHarness({ device: fakeDevice.device });
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    await expect(session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 8, height: 6 }),
      width: 4,
      height: 3,
    })).rejects.toThrow('requires full-resolution metric rendering');

    expect(harness.deps.createBitmap).not.toHaveBeenCalled();
    expect(fakeDevice.textures).toEqual([]);
  });

  it('rejects metric images whose decoded size does not match the pinhole camera', async () => {
    const fakeDevice = makeDevice();
    const harness = createHarness({ device: fakeDevice.device });
    harness.deps.createBitmap.mockResolvedValueOnce(makeBitmap(2, 2));
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    await expect(session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage({ name: 'image.jpg' }),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    })).rejects.toThrow('decoded 2x2, camera is 4x3');

    expect(harness.deps.createBitmap).toHaveBeenCalledTimes(1);
    expect(harness.deps.createGroundTruthTexture).not.toHaveBeenCalled();
    expect(fakeDevice.textures).toEqual([]);
  });

  it('rejects every non-pinhole camera model before decoding or allocating metric textures', async () => {
    const fakeDevice = makeDevice();
    const harness = createHarness({ device: fakeDevice.device });
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    for (const [modelName, modelId] of unsupportedMetricCameraModels) {
      await expect(session.computeImageMetric({
        imageFile: buildFile(`${modelName}.jpg`),
        image: buildImage(),
        camera: buildCamera({ modelId }),
        width: 4,
        height: 3,
      })).rejects.toThrow(`camera model ${modelName}`);
    }

    await expect(session.computeImageMetric({
      imageFile: buildFile('unknown.jpg'),
      image: buildImage(),
      camera: buildCamera({ modelId: 999 as CameraModelId }),
      width: 4,
      height: 3,
    })).rejects.toThrow('camera model 999');

    expect(harness.deps.createBitmap).not.toHaveBeenCalled();
    expect(fakeDevice.textures).toEqual([]);
  });

  it('releases per-image resources when offscreen rendering fails', async () => {
    const fakeDevice = makeDevice();
    const renderSession = makeRenderSession();
    renderSession.renderToTexture = vi.fn(async () => {
      throw new Error('render failed');
    });
    const harness = createHarness({ device: fakeDevice.device, renderSession });
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    await expect(session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    })).rejects.toThrow('render failed');

    const renderedTexture = vi.mocked(renderSession.renderToTexture).mock.calls[0][0];
    expect(renderedTexture.destroy).not.toHaveBeenCalled();
    expect(harness.groundTruthTexture.dispose).toHaveBeenCalledTimes(1);
    expect(harness.bitmap.close).toHaveBeenCalledTimes(1);
    session.dispose();
    expect(renderedTexture.destroy).toHaveBeenCalledTimes(1);
  });

  it('releases per-image resources when texture reduction fails', async () => {
    const fakeDevice = makeDevice();
    const computePsnrFromTextures = vi.fn(async () => {
      throw new Error('reduction failed');
    });
    const harness = createHarness({
      device: fakeDevice.device,
      computePsnrFromTextures,
    });
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    await expect(session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    })).rejects.toThrow('reduction failed');

    const renderedTexture = vi.mocked(harness.renderSession.renderToTexture).mock.calls[0][0];
    expect(renderedTexture.destroy).not.toHaveBeenCalled();
    expect(harness.groundTruthTexture.dispose).toHaveBeenCalledTimes(1);
    expect(harness.bitmap.close).toHaveBeenCalledTimes(1);
    session.dispose();
    expect(renderedTexture.destroy).toHaveBeenCalledTimes(1);
  });

  it('promptly releases active per-image resources when disposed during texture reduction', async () => {
    const fakeDevice = makeDevice();
    const reductionStarted = createDeferred<void>();
    const reductionResult = createDeferred<{
      sumSquaredError: number;
      psnr: number;
      mse: number;
      validPixelCount: number;
    }>();
    const computePsnrFromTextures = vi.fn(() => {
      reductionStarted.resolve();
      return reductionResult.promise;
    });
    const harness = createHarness({
      device: fakeDevice.device,
      computePsnrFromTextures,
    });
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    const metricPromise = session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    });
    await reductionStarted.promise;
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      psnrSessions: 1,
      activePsnrImageJobs: 1,
      textures: 1,
    });

    const renderedTexture = vi.mocked(harness.renderSession.renderToTexture).mock.calls[0][0];
    expect(renderedTexture.destroy).not.toHaveBeenCalled();
    expect(harness.groundTruthTexture.dispose).not.toHaveBeenCalled();
    expect(harness.bitmap.close).not.toHaveBeenCalled();

    session.dispose();

    expect(renderedTexture.destroy).toHaveBeenCalledTimes(1);
    expect(harness.groundTruthTexture.dispose).toHaveBeenCalledTimes(1);
    expect(harness.bitmap.close).toHaveBeenCalledTimes(1);
    expect(harness.renderSession.dispose).toHaveBeenCalledTimes(1);
    expect(harness.resourceManager.dispose).toHaveBeenCalledTimes(1);
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      psnrSessions: 0,
      activePsnrImageJobs: 1,
      textures: 0,
    });

    reductionResult.resolve({
      sumSquaredError: 0,
      psnr: Infinity,
      mse: 0,
      validPixelCount: 12,
    });
    await expect(metricPromise).rejects.toThrow('WebGPU splat PSNR session has been disposed');
    expect(renderedTexture.destroy).toHaveBeenCalledTimes(1);
    expect(harness.groundTruthTexture.dispose).toHaveBeenCalledTimes(1);
    expect(harness.bitmap.close).toHaveBeenCalledTimes(1);
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      psnrSessions: 0,
      activePsnrImageJobs: 0,
      textures: 0,
    });
  });

  it.each(['image', 'mask'])('closes the other bitmap if it arrives after %s decode fails', async (failed) => {
    const { deps, device, splatFile, bitmap } = createHarness();
    const image = createDeferred<typeof bitmap>();
    const mask = createDeferred<typeof bitmap>();
    deps.createBitmap.mockReturnValueOnce(image.promise).mockReturnValueOnce(mask.promise);
    const session = await createWebGpuSplatPsnrSession({ device, splatFile, deps });
    const result = session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      maskFile: buildFile('mask.png'),
      image: buildImage(),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    });

    expect(deps.createBitmap).toHaveBeenCalledTimes(2);
    const [broken, late] = failed === 'image' ? [image, mask] : [mask, image];
    broken.reject(new Error('decode failed'));
    await expect(result).rejects.toThrow('decode failed');
    late.resolve(bitmap);
    await flushPromises();

    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(deps.createGroundTruthTexture).not.toHaveBeenCalled();
    expect(getWebGpuSplatDebugCounters()).toMatchObject({ textures: 0, activePsnrImageJobs: 0 });
    session.dispose();
  });

  it('closes an already decoded mask at disposal and a pending image as soon as it arrives', async () => {
    const { deps, device, splatFile, bitmap } = createHarness();
    const image = createDeferred<typeof bitmap>();
    const mask = makeBitmap();
    deps.createBitmap.mockReturnValueOnce(image.promise).mockResolvedValueOnce(mask);
    const session = await createWebGpuSplatPsnrSession({ device, splatFile, deps });
    const result = session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      maskFile: buildFile('mask.png'),
      image: buildImage(),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    });

    await flushPromises();
    session.dispose();
    expect(mask.close).toHaveBeenCalledTimes(1);
    image.resolve(bitmap);
    await expect(result).rejects.toThrow(/disposed/);
    expect(mask.close).toHaveBeenCalledTimes(1);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(deps.createGroundTruthTexture).not.toHaveBeenCalled();
  });

  it('closes a decoded bitmap if disposed while image decode is pending', async () => {
    const fakeDevice = makeDevice();
    const bitmapDecode = createDeferred<ReturnType<typeof makeBitmap>>();
    const harness = createHarness({ device: fakeDevice.device });
    harness.deps.createBitmap.mockReturnValueOnce(bitmapDecode.promise);
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    const metricPromise = session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    });
    await Promise.resolve();

    session.dispose();
    bitmapDecode.resolve(harness.bitmap);

    await expect(metricPromise).rejects.toThrow('WebGPU splat PSNR session has been disposed');
    expect(harness.bitmap.close).toHaveBeenCalledTimes(1);
    expect(harness.deps.createGroundTruthTexture).not.toHaveBeenCalled();
    expect(fakeDevice.textures).toEqual([]);
  });

  it('tiles full-resolution metrics with a 5 px SSIM overlap apron and non-overlapping eval rects', async () => {
    const fakeDevice = makeDevice({ maxTextureDimension2D: 16 });
    const computeTileReduction = vi.fn()
      .mockResolvedValueOnce({ sumSquaredError: 0, validPixelCount: 110 })
      .mockResolvedValueOnce({ sumSquaredError: 4, validPixelCount: 60 })
      .mockResolvedValueOnce({ sumSquaredError: 8, validPixelCount: 70 });
    const harness = createHarness({
      device: fakeDevice.device,
      computePsnrTextureReductionFromTextures: computeTileReduction,
    });
    const bitmap = makeBitmap(24, 10);
    harness.deps.createBitmap.mockResolvedValueOnce(bitmap);
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    const metric = await session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 24, height: 10 }),
      width: 24,
      height: 10,
    });

    expect(metric.sumSquaredError).toBe(12);
    expect(metric.validPixelCount).toBe(240);
    expect(metric.mse).toBeCloseTo(12 / (240 * 3));
    expect(harness.deps.computePsnrFromTextures).not.toHaveBeenCalled();
    // Tile 0: texture [0..16), eval [0..11) -> 5 px trailing apron
    expect(harness.deps.createGroundTruthTexture).toHaveBeenNthCalledWith(1, expect.objectContaining({
      source: bitmap,
      sourceOrigin: { x: 0, y: 0 },
      sourceWidth: 16,
      sourceHeight: 10,
      targetWidth: 16,
      targetHeight: 10,
    }));
    // Tile 1: texture [6..22), eval [11..17) (evalWidth=6); Tile 2: texture [12..24), eval [17..24) (evalWidth=7)
    expect(harness.deps.createMetricFrame).toHaveBeenNthCalledWith(1, expect.objectContaining({
      width: 16,
      height: 10,
      tile: { fullWidth: 24, fullHeight: 10, originX: 0, originY: 0 },
    }));
    const calls = vi.mocked(computeTileReduction).mock.calls;
    expect(calls).toHaveLength(3);
    const totalEvalWidth = calls.reduce((sum, [opts]) => sum + (opts.evalSize?.width ?? 0), 0);
    expect(totalEvalWidth).toBe(24);
    for (const [opts] of calls) {
      expect(opts.width).toBeLessThanOrEqual(16);
      expect(opts.height).toBe(10);
      expect(opts.evalSize?.height).toBe(10);
    }
    // Check leading apron on every tile after tile 0
    for (let i = 1; i < calls.length; i++) {
      expect(calls[i][0].evalOffset).toEqual({ x: 5, y: 0 });
    }
    // Check trailing apron on every tile before the last tile
    for (let i = 0; i < calls.length - 1; i++) {
      const opts = calls[i][0];
      expect(opts.width - ((opts.evalOffset?.x ?? 0) + (opts.evalSize?.width ?? 0))).toBe(5);
    }
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    session.dispose();
  });

  it('pools renderedTexture, groundTruthTexture, and compute buffers and uses 1 encoder/submit per image', async () => {
    const encoderEvents: string[] = [];
    const createdBuffers: GPUBufferDescriptor[] = [];
    const textures: GPUTextureDescriptor[] = [];
    const destroyedTextures: ReturnType<typeof makeTexture>[] = [];
    const destroyedBuffers: number[] = [];
    const readback = new Uint32Array([0, 0, 12, 0, 12_000_000, 0, 12, 0]);
    const commandEncoder = {
      beginComputePass: vi.fn(() => ({
        setPipeline: vi.fn(),
        setBindGroup: vi.fn(),
        dispatchWorkgroups: vi.fn(),
        end: vi.fn(),
      })),
      copyBufferToBuffer: vi.fn(() => encoderEvents.push('copy')),
      finish: vi.fn(() => ({ kind: 'cmd' }) as unknown as GPUCommandBuffer),
    };
    const device = {
      limits: { maxTextureDimension2D: 8192 },
      createTexture: vi.fn((descriptor: GPUTextureDescriptor) => {
        textures.push(descriptor);
        const size = descriptor.size as { width: number; height: number };
        const tex = makeTexture(String(descriptor.label ?? 'tex'), size.width, size.height);
        tex.destroy.mockImplementation(() => destroyedTextures.push(tex));
        return tex;
      }),
      createBuffer: vi.fn((descriptor: GPUBufferDescriptor) => {
        const idx = createdBuffers.length;
        createdBuffers.push(descriptor);
        return {
          mapAsync: vi.fn().mockResolvedValue(undefined),
          getMappedRange: vi.fn(() => readback.buffer),
          unmap: vi.fn(),
          destroy: vi.fn(() => destroyedBuffers.push(idx)),
        } as unknown as GPUBuffer;
      }),
      createShaderModule: vi.fn(() => ({} as unknown as GPUShaderModule)),
      createComputePipeline: vi.fn(() => ({
        getBindGroupLayout: vi.fn(() => ({} as unknown as GPUBindGroupLayout)),
      } as unknown as GPUComputePipeline)),
      createBindGroup: vi.fn(() => ({} as unknown as GPUBindGroup)),
      createCommandEncoder: vi.fn(() => commandEncoder),
      queue: {
        writeBuffer: vi.fn(),
        copyExternalImageToTexture: vi.fn(),
        submit: vi.fn(),
      },
    } as unknown as GPUDevice;

    const renderSession = makeRenderSession();
    renderSession.encodeRenderToTexture = vi.fn(() => encoderEvents.push('render'));
    const splatFile = buildFile('scene.spz', 'spz');
    const sceneRelease = vi.fn();
    const sceneRef = makeSceneRef(device, sceneRelease);
    const deps: WebGpuSplatPsnrSessionDeps = {
      loadGaussianCloudFromFile: vi.fn(async () => makeLoadedCloud(splatFile)),
      createSceneResourceManager: vi.fn(() => ({ acquire: vi.fn(() => sceneRef), dispose: vi.fn() })),
      createRenderSession: vi.fn(() => renderSession),
      createBitmap: vi.fn(async () => makeBitmap(4, 3)),
      createMetricFrame: vi.fn(() => makeFrame()),
    };

    const session = await createWebGpuSplatPsnrSession({ device, splatFile, deps });
    const req = {
      imageFile: buildFile('a.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    };

    await session.computeImageMetric(req);
    await session.computeImageMetric(req);

    // 1 CommandEncoder + 1 queue.submit per image
    expect(device.createCommandEncoder).toHaveBeenCalledTimes(2);
    expect(device.queue.submit).toHaveBeenCalledTimes(2);
    expect(renderSession.encodeRenderToTexture).toHaveBeenCalledTimes(2);
    expect(encoderEvents).toEqual(['render', 'copy', 'render', 'copy']);
    // 1 pooled slot reused for both sequential images (1 rendered + 1 gt texture)
    expect(textures).toHaveLength(2);
    expect(textures[0].format).toBe('rgba16float');
    expect(textures[1].format).toBe('rgba8unorm');
    expect(destroyedTextures).toHaveLength(0);
    expect(destroyedBuffers).toHaveLength(0);
    const bufferCount = createdBuffers.length;

    session.dispose();
    expect(destroyedTextures).toHaveLength(2);
    expect(destroyedBuffers).toHaveLength(bufferCount);
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      psnrSessions: 0,
      activePsnrImageJobs: 0,
      textures: 0,
      buffers: 0,
    });
  });

  it('fails clearly when texture-limit overflow would also require resizing', async () => {
    const fakeDevice = makeDevice({ maxTextureDimension2D: 8 });
    const harness = createHarness({ device: fakeDevice.device });
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    await expect(session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 16, height: 3 }),
      width: 16,
      height: 3,
    })).rejects.toThrow('decoded 4x3, camera is 16x3');

    expect(harness.deps.createBitmap).toHaveBeenCalledTimes(1);
    expect(harness.bitmap.close).toHaveBeenCalledTimes(1);
    expect(fakeDevice.textures).toEqual([]);
  });

  it('fails clearly when decoded source overflow would require resizing before GPU upload', async () => {
    const fakeDevice = makeDevice({ maxTextureDimension2D: 8 });
    const harness = createHarness({ device: fakeDevice.device });
    const oversizedBitmap = makeBitmap(16, 3);
    harness.deps.createBitmap.mockResolvedValueOnce(oversizedBitmap);
    const session = await createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    });

    await expect(session.computeImageMetric({
      imageFile: buildFile('image.jpg'),
      image: buildImage(),
      camera: buildCamera({ width: 4, height: 3 }),
      width: 4,
      height: 3,
    })).rejects.toThrow('decoded 16x3, camera is 4x3');

    expect(harness.deps.createBitmap).toHaveBeenCalledTimes(1);
    expect(harness.deps.createGroundTruthTexture).not.toHaveBeenCalled();
    expect(oversizedBitmap.close).toHaveBeenCalledTimes(1);
    expect(fakeDevice.textures).toEqual([]);
  });

  it('releases acquired scene resources when render session creation fails', async () => {
    const fakeDevice = makeDevice();
    const harness = createHarness({
      device: fakeDevice.device,
      createRenderSession: vi.fn(() => {
        throw new Error('bad pipeline');
      }),
    });

    await expect(createWebGpuSplatPsnrSession({
      device: fakeDevice.device,
      splatFile: harness.splatFile,
      deps: harness.deps,
    })).rejects.toThrow('bad pipeline');

    expect(harness.sceneRelease).toHaveBeenCalledTimes(1);
    expect(harness.resourceManager.dispose).toHaveBeenCalledTimes(1);
  });
});
