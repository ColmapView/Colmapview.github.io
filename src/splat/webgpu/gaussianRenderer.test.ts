import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createWebGpuSplatFrameFromThreeCamera } from './cameraFrames';
import {
  createSplatDepthRange,
  createSplatOutputUniforms,
  createSplatProjectionUniforms,
  createSplatRasterUniforms,
  createSplatRenderSession,
  createSplatRendererPipelineBuffers,
  type SplatCameraFrame,
  type SplatRenderSessionDeps,
} from './gaussianRenderer';
import type { GpuGaussianSceneRef } from '../core/gaussianSceneResourceManager';
import {
  getWebGpuSplatDebugCounters,
  resetWebGpuSplatDebugCountersForTests,
} from '../core/webGpuSplatDebugCounters';
import {
  getWebGpuSplatTelemetryEvents,
  resetWebGpuSplatTelemetryEventsForTests,
} from '../core/webGpuSplatTelemetry';

type ProjectionModuleFactory = NonNullable<SplatRenderSessionDeps['createProjectionModule']>;
type SortModuleFactory = NonNullable<SplatRenderSessionDeps['createSortModule']>;
type RasterModuleFactory = NonNullable<SplatRenderSessionDeps['createRasterModule']>;
type OutputModuleFactory = NonNullable<SplatRenderSessionDeps['createOutputModule']>;

type FakeBuffer = GPUBuffer & {
  label: string;
  size: number;
  usage: number;
  destroy: ReturnType<typeof vi.fn>;
};

type FakeTexture = GPUTexture & {
  label: string;
  createView: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
};

type FakeModule = {
  name: string;
  configure: ReturnType<typeof vi.fn>;
  setUniforms: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
};

function makeBuffer(label: string, size = 16, usage = 0): FakeBuffer {
  return {
    label,
    size,
    usage,
    destroy: vi.fn(),
  } as unknown as FakeBuffer;
}

function makeTexture(label: string, format?: GPUTextureFormat): FakeTexture {
  return {
    label,
    format,
    createView: vi.fn(() => ({ label: `${label}: view` }) as unknown as GPUTextureView),
    destroy: vi.fn(),
  } as unknown as FakeTexture;
}

function makeModule(name: string, order: string[]): FakeModule {
  return {
    name,
    configure: vi.fn(),
    setUniforms: vi.fn(),
    execute: vi.fn(() => order.push(name)),
    destroy: vi.fn(),
  };
}

function makeDevice(options: {
  validationError?: GPUError | null;
  limits?: GPUSupportedLimits;
} = {}) {
  const submittedCommand = { label: 'command' } as unknown as GPUCommandBuffer;
  const encoder = {
    finish: vi.fn(() => submittedCommand),
  } as unknown as GPUCommandEncoder;
  const device = {
    limits: options.limits,
    createBuffer: vi.fn((descriptor: GPUBufferDescriptor) =>
      makeBuffer(String(descriptor.label ?? ''), Number(descriptor.size), Number(descriptor.usage))
    ),
    createCommandEncoder: vi.fn(() => encoder),
    queue: {
      submit: vi.fn(),
      onSubmittedWorkDone: vi.fn(async () => undefined),
    },
    pushErrorScope: vi.fn(),
    popErrorScope: vi.fn(async () => options.validationError ?? null),
  } as unknown as GPUDevice;
  return { device, encoder, submittedCommand };
}

function makeRenderTargets(width: number, height: number, format: GPUTextureFormat) {
  const colorTexture = makeTexture(`rt-${width}x${height}`);
  return {
    colorTexture,
    colorView: { label: `${colorTexture.label}: color-view` } as unknown as GPUTextureView,
    depthTexture: null,
    depthView: null,
    width,
    height,
    format,
    output: {
      colorTexture,
    },
  };
}

function makeScene(overrides: Partial<GpuGaussianSceneRef> = {}): GpuGaussianSceneRef {
  return {
    sceneId: 'scene',
    device: {} as GPUDevice,
    count: 3,
    shDegree: 0,
    bounds: {
      min: [0, 0, 0],
      max: [1, 1, 1],
      center: [0.5, 0.5, 0.5],
      size: 1,
    },
    gaussianBuffer: makeBuffer('gaussians'),
    shBuffer: makeBuffer('sh'),
    gaussianByteLength: 3 * 64,
    shByteLength: 0,
    release: vi.fn(),
    ...overrides,
  };
}

function makeFrame(overrides: Partial<SplatCameraFrame> = {}): SplatCameraFrame {
  const viewMatrix = new Float32Array(16);
  const projectionMatrix = new Float32Array(16);
  viewMatrix[0] = 1;
  viewMatrix[5] = 1;
  viewMatrix[10] = 1;
  viewMatrix[15] = 1;
  const worldMatrix = viewMatrix.slice();
  viewMatrix.set([-1, -2, -3], 12);
  worldMatrix.set([1, 2, 3], 12);
  projectionMatrix[0] = 2;
  projectionMatrix[5] = 3;
  projectionMatrix[10] = -1;
  projectionMatrix[15] = 1;

  return {
    viewport: {
      cssWidth: 400,
      cssHeight: 300,
      pixelWidth: 800,
      pixelHeight: 600,
      dpr: 2,
    },
    camera: {
      kind: 'perspective',
      viewMatrix,
      projectionMatrix,
      worldMatrix,
      position: [1, 2, 3],
      near: 0.2,
      far: 200,
    },
    ...overrides,
  };
}

function createHarness(options: {
  scene?: GpuGaussianSceneRef;
  validationError?: GPUError | null;
  canvasContext?: GPUCanvasContext | null;
  debugValidation?: boolean;
  directRgba16Float?: boolean;
} = {}) {
  const order: string[] = [];
  const projection = makeModule('projection', order);
  const sort = makeModule('sort', order);
  const raster = makeModule('raster', order);
  const output = makeModule('output', order);
  const renderTargets: Array<ReturnType<typeof makeRenderTargets>> = [];
  const destroyedRenderTargets: Array<ReturnType<typeof makeRenderTargets>> = [];
  const { device, submittedCommand } = makeDevice({ validationError: options.validationError });
  const scene = options.scene ?? makeScene({ device });
  const session = createSplatRenderSession({
    device,
    scene,
    format: 'rgba8unorm',
    canvasContext: options.canvasContext,
    debugValidation: options.debugValidation,
    directRgba16Float: options.directRgba16Float,
    deps: {
      createProjectionModule: vi.fn(() => projection as unknown as ReturnType<ProjectionModuleFactory>),
      createSortModule: vi.fn(() => sort as unknown as ReturnType<SortModuleFactory>),
      createRasterModule: vi.fn(() => raster as unknown as ReturnType<RasterModuleFactory>),
      createOutputModule: vi.fn(() => output as unknown as ReturnType<OutputModuleFactory>),
      createRenderTargets: vi.fn((_, width, height, format) => {
        const targets = makeRenderTargets(width, height, format);
        renderTargets.push(targets);
        return targets;
      }),
      destroyRenderTargets: vi.fn((targets) => {
        destroyedRenderTargets.push(targets as ReturnType<typeof makeRenderTargets>);
        targets.colorTexture.destroy();
      }),
    },
  });

  return {
    session,
    device,
    scene,
    submittedCommand,
    modules: {
      projection,
      sort,
      raster,
      output,
    },
    order,
    renderTargets,
    destroyedRenderTargets,
  };
}

describe('gaussian renderer session', () => {
  beforeEach(() => {
    resetWebGpuSplatDebugCountersForTests();
    resetWebGpuSplatTelemetryEventsForTests();
  });

  it('allocates mutable pipeline buffers with stable minimum sizes', () => {
    const { device } = makeDevice();

    const emptyBuffers = createSplatRendererPipelineBuffers(device, 0);
    expect(device.createBuffer).toHaveBeenCalledWith(expect.objectContaining({
      label: 'webgpu splat renderer: splat data',
      size: 48,
    }));
    expect(device.createBuffer).toHaveBeenCalledWith(expect.objectContaining({
      label: 'webgpu splat renderer: depths',
      size: 16,
    }));
    expect(device.createBuffer).toHaveBeenCalledWith(expect.objectContaining({
      label: 'webgpu splat renderer: indices',
      size: 16,
    }));
    emptyBuffers.splatData.destroy();
    emptyBuffers.depths.destroy();
    emptyBuffers.indices.destroy();
  });

  it('rejects renderer scratch buffers before allocation when device limits are too low', () => {
    const { device } = makeDevice({
      limits: {
        maxBufferSize: 268_435_456,
        maxStorageBufferBindingSize: 134_217_728,
      } as GPUSupportedLimits,
    });

    expect(() => createSplatRendererPipelineBuffers(device, 5_000_000))
      .toThrow('WebGPU device maxStorageBufferBindingSize 134217728 is below required 240000000 bytes');
    expect(device.createBuffer).not.toHaveBeenCalled();
  });

  it('configures gs-toolbox modules using shared scene buffers and mutable scratch buffers', () => {
    const scene = makeScene({ count: 5, shDegree: 1, shByteLength: 32 });
    const { modules } = createHarness({ scene });

    expect(modules.projection.configure).toHaveBeenCalledWith({
      count: 5,
      buffers: expect.objectContaining({
        gaussians: scene.gaussianBuffer,
        shCoeffs: scene.shBuffer,
      }),
    });
    expect(modules.sort.configure).toHaveBeenCalledWith({
      count: 5,
      buffers: expect.objectContaining({
        depth: expect.objectContaining({ label: 'webgpu splat renderer: depths' }),
        index: expect.objectContaining({ label: 'webgpu splat renderer: indices' }),
      }),
    });
    expect(modules.raster.configure).toHaveBeenCalledWith(expect.objectContaining({
      count: 5,
      format: 'rgba16float',
    }));
    expect(modules.output.configure).toHaveBeenCalledWith(expect.objectContaining({
      format: 'rgba8unorm',
    }));
  });

  it('maps app camera frames to gs-toolbox projection, raster, and output uniforms', () => {
    const frame = makeFrame();
    const scene = makeScene({ count: 7, shDegree: 2 });
    const projectionUniforms = createSplatProjectionUniforms(frame, scene);

    expect(projectionUniforms).toMatchObject({
      viewportWidth: 800,
      viewportHeight: 600,
      focalX: 800,
      focalY: 900,
      camPos: [1, 2, 3],
      shDegree: 2,
      nearPlane: expect.closeTo(2),
      farPlane: expect.closeTo(3),
      cullNear: -0.2,
      cameraModel: 'pinhole',
      numGaussians: 7,
      linearOutput: false,
      writeIndices: true,
    });
    expect(projectionUniforms.viewMatrix).toBe(frame.camera.viewMatrix);
    expect(projectionUniforms.projMatrix).toBe(frame.camera.projectionMatrix);
    expect(createSplatProjectionUniforms(frame, scene, { writeIndices: false })).toMatchObject({
      writeIndices: false,
    });
    const orthoFrame = makeFrame({
      camera: {
        ...frame.camera,
        kind: 'orthographic',
        near: -5,
      },
    });
    expect(createSplatProjectionUniforms(orthoFrame, scene).cullNear).toBe(5);
    expect(createSplatRasterUniforms(frame, scene)).toMatchObject({
      viewportWidth: 800,
      viewportHeight: 600,
      nearPlane: expect.closeTo(2),
      farPlane: expect.closeTo(3),
      numGaussians: 7,
      renderMode: 'rgb',
      antialiasing: true,
    });
    expect(createSplatOutputUniforms(frame, [0, 0, 0, 1])).toMatchObject({
      viewportWidth: 800,
      viewportHeight: 600,
      backgroundColor: [0, 0, 0, 1],
      depthAware: false,
    });
  });

  it('clamps perspective depth range nearPlane to at least camera near', () => {
    const frame = makeFrame({
      camera: {
        ...makeFrame().camera,
        near: 0.5,
      },
    });
    const range = createSplatDepthRange(frame, {
      min: [0, 0, -5],
      max: [0, 0, 10],
      center: [0, 0, 2.5],
      size: 15,
    });
    expect(range.nearPlane).toBe(0.5);
    expect(range.farPlane).toBeGreaterThan(range.nearPlane);
  });

  it('bypasses RenderTargets and CompositeOutputModule for direct rgba16float targets with black background', async () => {
    const target = makeTexture('direct-target', 'rgba16float');
    const { session, modules, order, renderTargets } = createHarness({ directRgba16Float: true });

    expect(renderTargets).toHaveLength(0);
    expect(modules.output.configure).not.toHaveBeenCalled();
    session.setCamera(makeFrame());
    await session.renderToTexture(target, { completion: 'submitted' });

    expect(renderTargets).toHaveLength(0);
    expect(order).toEqual(['projection', 'sort', 'raster']);
    expect(modules.output.execute).not.toHaveBeenCalled();
    expect(modules.raster.configure).toHaveBeenCalledWith(expect.objectContaining({
      format: 'rgba16float',
    }));
  });

  it('reuses pipelines and render targets on setScene and only reallocates scratch buffers when growing', () => {
    const initialScene = makeScene({ count: 10 });
    const { session, device, modules, renderTargets, destroyedRenderTargets } = createHarness({ scene: initialScene });
    session.setCamera(makeFrame());
    const buffersCreatedBeforeSwap = vi.mocked(device.createBuffer).mock.calls.length;
    const renderTargetsCreatedBeforeSwap = renderTargets.length;

    const smallerScene = makeScene({ count: 6 });
    session.setScene?.(smallerScene);
    expect(initialScene.release).toHaveBeenCalledTimes(1);
    expect(vi.mocked(device.createBuffer).mock.calls.length).toBe(buffersCreatedBeforeSwap);
    expect(renderTargets.length).toBe(renderTargetsCreatedBeforeSwap);
    expect(destroyedRenderTargets.map((t) => `${t.width}x${t.height}`)).toEqual(['1x1']);
    expect(modules.projection.configure).toHaveBeenLastCalledWith(expect.objectContaining({ count: 6 }));

    const largerScene = makeScene({ count: 20 });
    session.setScene?.(largerScene);
    expect(smallerScene.release).toHaveBeenCalledTimes(1);
    expect(vi.mocked(device.createBuffer).mock.calls.length).toBe(buffersCreatedBeforeSwap + 3);
    expect(renderTargets.length).toBe(renderTargetsCreatedBeforeSwap);
    expect(modules.projection.configure).toHaveBeenLastCalledWith(expect.objectContaining({ count: 20 }));

    session.dispose();
    expect(largerScene.release).toHaveBeenCalledTimes(1);
  });

  it('projects scene bounds through camera rotation and model scale instead of using viewer clip planes', () => {
    const camera = new THREE.PerspectiveCamera(60, 1, 0.001, 10000);
    camera.position.set(10, 0, 0);
    camera.lookAt(0, 0, 0);
    const frame = createWebGpuSplatFrameFromThreeCamera({
      camera, width: 800, height: 800, dpr: 1,
      modelMatrix: new THREE.Matrix4().makeScale(2, 2, 2),
    });

    const range = createSplatDepthRange(frame, {
      min: [1, -4, -1],
      max: [3, 4, 1],
      center: [2, 0, 0],
      size: 8,
    });
    expect(range.nearPlane).toBeCloseTo(4);
    expect(range.farPlane).toBeCloseTo(8);
  });

  it('keeps overlapping off-axis page centers distinct in the 16-bit depth sort', () => {
    const frame = createWebGpuSplatFrameFromThreeCamera({
      camera: new THREE.PerspectiveCamera(60, 1), width: 800, height: 800, dpr: 1,
    });
    // (4, 0, -10) and (4.04, 0, -10.1) project to the same pixel.
    const scene = makeScene({
      count: 2,
      bounds: {
        min: [4, 0, -10.1],
        max: [4.04, 0, -10],
        center: [4.02, 0, -10.05],
        size: 0.1,
      },
    });
    const { nearPlane, farPlane } = createSplatProjectionUniforms(frame, scene);
    const sortKey = (depth: number) =>
      Math.floor(Math.max(0, Math.min(1, (depth - nearPlane) / (farPlane - nearPlane))) * 65535);

    expect(sortKey(10)).toBeLessThan(sortKey(10.1));
    expect(createSplatRasterUniforms(frame, scene)).toMatchObject({ nearPlane, farPlane });
  });

  it('falls back to camera clip planes when scene bounds are invalid', () => {
    const frame = makeFrame();

    expect(createSplatDepthRange(frame, {
      min: [0, 0, 0],
      max: [0, 0, 0],
      center: [Number.NaN, 0, 0],
      size: 1,
    })).toEqual({
      nearPlane: 0.2,
      farPlane: 200,
    });
  });

  it('renders preprocess-sort-raster-composite and reports first frame after queue completion', async () => {
    const target = makeTexture('target');
    const { session, device, modules, order, submittedCommand } = createHarness();
    const firstFrame = vi.fn();

    session.onFirstFrame(firstFrame);
    expect(session.getReadyState()).toBe('initializing');
    session.setCamera(makeFrame());
    expect(session.getReadyState()).toBe('initializing');
    await session.renderToTexture(target);

    expect(modules.projection.setUniforms).toHaveBeenCalledTimes(1);
    expect(modules.projection.setUniforms).toHaveBeenCalledWith(expect.objectContaining({
      writeIndices: true,
    }));
    expect(modules.raster.setUniforms).toHaveBeenCalledTimes(1);
    expect(modules.output.setUniforms).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['projection', 'sort', 'raster', 'output']);
    expect(device.queue.submit).toHaveBeenCalledWith([submittedCommand]);
    expect(device.queue.onSubmittedWorkDone).toHaveBeenCalledTimes(1);
    expect(device.pushErrorScope).not.toHaveBeenCalled();
    expect(device.popErrorScope).not.toHaveBeenCalled();
    expect(firstFrame).toHaveBeenCalledTimes(1);
    expect(session.getReadyState()).toBe('ready');
    expect(getWebGpuSplatTelemetryEvents()).toEqual([
      expect.objectContaining({
        name: 'render',
        details: expect.objectContaining({
          target: 'texture',
          width: 800,
          height: 600,
          count: 3,
          sorted: true,
        }),
      }),
      expect.objectContaining({
        name: 'first-frame',
        details: expect.objectContaining({
          count: 3,
          width: 800,
          height: 600,
        }),
      }),
    ]);

    await session.renderToTexture(target);
    expect(firstFrame).toHaveBeenCalledTimes(1);
    expect(getWebGpuSplatTelemetryEvents().filter((event) => event.name === 'render')).toHaveLength(2);
    expect(getWebGpuSplatTelemetryEvents().filter((event) => event.name === 'first-frame')).toHaveLength(1);
  });

  it('fuses projection and sort into one compute pass when both expose executeInPass', async () => {
    const target = makeTexture('target');
    const calls: string[] = [];
    const computePass = {
      end: vi.fn(() => calls.push('pass.end')),
    } as unknown as GPUComputePassEncoder;
    const { device, submittedCommand } = makeDevice();
    const beginComputePass = vi.fn(() => {
      calls.push('beginComputePass');
      return computePass;
    });
    const encoder = {
      beginComputePass,
      finish: vi.fn(() => submittedCommand),
    } as unknown as GPUCommandEncoder;
    vi.mocked(device.createCommandEncoder).mockReturnValue(encoder);

    const projection = {
      ...makeModule('projection', calls),
      executeInPass: vi.fn((pass: GPUComputePassEncoder) => {
        expect(pass).toBe(computePass);
        calls.push('projection.executeInPass');
      }),
    };
    const sort = {
      ...makeModule('sort', calls),
      executeInPass: vi.fn((pass: GPUComputePassEncoder) => {
        expect(pass).toBe(computePass);
        calls.push('sort.executeInPass');
      }),
      copyBack: vi.fn((enc: GPUCommandEncoder) => {
        expect(enc).toBe(encoder);
        calls.push('sort.copyBack');
      }),
    };
    const raster = makeModule('raster', calls);
    const output = makeModule('output', calls);
    const session = createSplatRenderSession({
      device,
      scene: makeScene({ device }),
      format: 'rgba8unorm',
      deps: {
        createProjectionModule: vi.fn(() => projection as unknown as ReturnType<ProjectionModuleFactory>),
        createSortModule: vi.fn(() => sort as unknown as ReturnType<SortModuleFactory>),
        createRasterModule: vi.fn(() => raster as unknown as ReturnType<RasterModuleFactory>),
        createOutputModule: vi.fn(() => output as unknown as ReturnType<OutputModuleFactory>),
        createRenderTargets: vi.fn((_, width, height, format) => makeRenderTargets(width, height, format)),
        destroyRenderTargets: vi.fn((targets) => targets.colorTexture.destroy()),
      },
    });

    session.setCamera(makeFrame());
    await session.renderToTexture(target, { completion: 'submitted' });

    expect(beginComputePass).toHaveBeenCalledTimes(1);
    expect(projection.execute).not.toHaveBeenCalled();
    expect(sort.execute).not.toHaveBeenCalled();
    expect(calls).toEqual([
      'beginComputePass',
      'projection.executeInPass',
      'sort.executeInPass',
      'pass.end',
      'sort.copyBack',
      'raster',
      'output',
    ]);
  });

  it('reuses sorted indices for translation-only camera updates', async () => {
    const target = makeTexture('target');
    const { session, modules, order } = createHarness();
    const firstFrame = makeFrame();
    const translatedFrame = makeFrame({
      camera: {
        ...firstFrame.camera,
        position: [4, 5, 6],
      },
    });

    session.setCamera(firstFrame);
    await session.renderToTexture(target, { completion: 'submitted' });
    order.length = 0;

    session.setCamera(translatedFrame);
    await session.renderToTexture(target, { completion: 'submitted' });

    expect(order).toEqual(['projection', 'raster', 'output']);
    expect(modules.sort.execute).toHaveBeenCalledTimes(1);
    expect(modules.projection.setUniforms).toHaveBeenLastCalledWith(expect.objectContaining({
      camPos: [4, 5, 6],
      writeIndices: false,
    }));
    expect(getWebGpuSplatTelemetryEvents().filter((event) => event.name === 'render').at(-1))
      .toEqual(expect.objectContaining({
        details: expect.objectContaining({
          sorted: false,
        }),
      }));
  });

  it('rebuilds depth order for an in-place model update at a fixed camera pose', async () => {
    const canvasContext = { getCurrentTexture: () => makeTexture('canvas-current') } as unknown as GPUCanvasContext;
    const { session, modules, order } = createHarness({ canvasContext });
    session.setCamera(makeFrame());
    await session.renderToCanvas();
    order.length = 0;

    await session.renderToCanvas({ positionsChanged: true });

    expect(order).toEqual(['projection', 'sort', 'raster', 'output']);
    expect(modules.projection.setUniforms).toHaveBeenLastCalledWith(expect.objectContaining({ writeIndices: true }));
  });

  it('sorts again when the camera depth axis changes', async () => {
    const target = makeTexture('target');
    const { session, modules, order } = createHarness();
    const rotatedViewMatrix = new Float32Array(makeFrame().camera.viewMatrix);
    rotatedViewMatrix[2] = 0.2;
    rotatedViewMatrix[10] = 0.98;

    session.setCamera(makeFrame());
    await session.renderToTexture(target, { completion: 'submitted' });
    order.length = 0;

    session.setCamera(makeFrame({
      camera: {
        ...makeFrame().camera,
        viewMatrix: rotatedViewMatrix,
      },
    }));
    await session.renderToTexture(target, { completion: 'submitted' });

    expect(order).toEqual(['projection', 'sort', 'raster', 'output']);
    expect(modules.sort.execute).toHaveBeenCalledTimes(2);
    expect(modules.projection.setUniforms).toHaveBeenLastCalledWith(expect.objectContaining({
      writeIndices: true,
    }));
  });

  it('can resolve offscreen renders after queue submission without idling the CPU', async () => {
    const target = makeTexture('target');
    const { session, device, modules, order, submittedCommand } = createHarness();
    const firstFrame = vi.fn();

    session.onFirstFrame(firstFrame);
    session.setCamera(makeFrame());
    await session.renderToTexture(target, { completion: 'submitted' });

    expect(modules.projection.setUniforms).toHaveBeenCalledTimes(1);
    expect(modules.raster.setUniforms).toHaveBeenCalledTimes(1);
    expect(modules.output.setUniforms).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['projection', 'sort', 'raster', 'output']);
    expect(device.queue.submit).toHaveBeenCalledWith([submittedCommand]);
    expect(device.queue.onSubmittedWorkDone).not.toHaveBeenCalled();
    expect(firstFrame).toHaveBeenCalledTimes(1);
    expect(session.getReadyState()).toBe('ready');
    expect(getWebGpuSplatTelemetryEvents()).toEqual([
      expect.objectContaining({
        name: 'render',
        details: expect.objectContaining({
          target: 'texture',
          completion: 'submitted',
          width: 800,
          height: 600,
          count: 3,
        }),
      }),
      expect.objectContaining({
        name: 'first-frame',
      }),
    ]);
  });

  it('copies background colors before using them for output uniforms', async () => {
    const target = makeTexture('target');
    const { session, modules } = createHarness();
    const background: [number, number, number, number] = [1, 1, 1, 1];

    session.setCamera(makeFrame());
    session.setBackgroundColor(background);
    background[0] = 0.25;
    await session.renderToTexture(target, { completion: 'submitted' });

    expect(modules.output.setUniforms).toHaveBeenCalledWith(expect.objectContaining({
      backgroundColor: [1, 1, 1, 1],
    }));
  });

  it('does not fail the render session when a first-frame callback throws', async () => {
    const target = makeTexture('target');
    const { session } = createHarness();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      session.onFirstFrame(() => {
        throw new Error('bad callback');
      });
      session.setCamera(makeFrame());
      await session.renderToTexture(target);

      expect(session.getReadyState()).toBe('ready');
      expect(consoleError).toHaveBeenCalledWith(
        'Splat render session first-frame callback failed',
        expect.any(Error)
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it('renders to the current canvas texture when a canvas context is provided', async () => {
    const canvasTexture = makeTexture('canvas-current');
    const canvasContext = {
      getCurrentTexture: vi.fn(() => canvasTexture),
    } as unknown as GPUCanvasContext;
    const { session } = createHarness({ canvasContext });

    session.setCamera(makeFrame());
    await session.renderToCanvas();

    expect(canvasContext.getCurrentTexture).toHaveBeenCalledTimes(1);
    expect(canvasTexture.createView).toHaveBeenCalledTimes(1);
    expect(getWebGpuSplatTelemetryEvents()).toContainEqual(expect.objectContaining({
      name: 'render',
      details: expect.objectContaining({
        target: 'canvas',
      }),
    }));
  });

  it('can render the visible canvas without waiting for submitted work', async () => {
    const canvasTexture = makeTexture('canvas-current');
    const canvasContext = {
      getCurrentTexture: vi.fn(() => canvasTexture),
    } as unknown as GPUCanvasContext;
    const { session, device } = createHarness({ canvasContext });

    session.setCamera(makeFrame());
    await session.renderToCanvas({ completion: 'submitted' });

    expect(device.queue.submit).toHaveBeenCalledTimes(1);
    expect(device.queue.onSubmittedWorkDone).not.toHaveBeenCalled();
    expect(getWebGpuSplatTelemetryEvents()).toContainEqual(expect.objectContaining({
      name: 'render',
      details: expect.objectContaining({
        target: 'canvas',
        completion: 'submitted',
      }),
    }));
  });

  it('recreates render targets on resize and disposes all owned resources', () => {
    const { session, modules, renderTargets, destroyedRenderTargets, scene } = createHarness();
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      buffers: 3,
      textures: 1,
      renderSessions: 1,
    });

    session.setCamera(makeFrame());
    expect(renderTargets.map((target) => `${target.width}x${target.height}`))
      .toEqual(['1x1', '800x600']);
    expect(destroyedRenderTargets.map((target) => `${target.width}x${target.height}`))
      .toEqual(['1x1']);
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      buffers: 3,
      textures: 1,
      renderSessions: 1,
    });

    session.dispose();
    session.dispose();

    expect(modules.projection.destroy).toHaveBeenCalledTimes(1);
    expect(modules.sort.destroy).toHaveBeenCalledTimes(1);
    expect(modules.raster.destroy).toHaveBeenCalledTimes(1);
    expect(modules.output.destroy).toHaveBeenCalledTimes(1);
    expect(scene.release).toHaveBeenCalledTimes(1);
    expect(destroyedRenderTargets.map((target) => `${target.width}x${target.height}`))
      .toEqual(['1x1', '800x600']);
    expect(getWebGpuSplatDebugCounters()).toMatchObject({
      buffers: 0,
      textures: 0,
      renderSessions: 0,
    });
  });

  it('fails clearly for invalid cameras and validation errors', async () => {
    const { session } = createHarness();
    expect(() => session.setCamera(makeFrame({
      camera: {
        ...makeFrame().camera,
        kind: 'unknown',
      },
    }))).toThrow('Splat render session requires a perspective or orthographic camera');

    const failedSession = createHarness({
      validationError: { message: 'bad bind group' } as GPUError,
      debugValidation: true,
    }).session;
    failedSession.setCamera(makeFrame());

    await expect(failedSession.renderToTexture(makeTexture('target')))
      .rejects.toThrow('Splat render session WebGPU validation failed: bad bind group');
    expect(failedSession.getReadyState()).toBe('failed');
  });

  it('uses per-render WebGPU validation scopes only when debug validation is enabled', async () => {
    const target = makeTexture('target');
    const { session, device } = createHarness({ debugValidation: true });

    session.setCamera(makeFrame());
    await session.renderToTexture(target);

    expect(device.pushErrorScope).toHaveBeenCalledWith('validation');
    expect(device.popErrorScope).toHaveBeenCalledTimes(1);
  });

  it('still waits for submitted work when debug validation is requested with submitted completion', async () => {
    const target = makeTexture('target');
    const { session, device } = createHarness({ debugValidation: true });

    session.setCamera(makeFrame());
    await session.renderToTexture(target, { completion: 'submitted' });

    expect(device.queue.onSubmittedWorkDone).toHaveBeenCalledTimes(1);
    expect(device.popErrorScope).toHaveBeenCalledTimes(1);
  });

  it('resizes offscreen renderTargets on viewport change for directRgba16Float non-black background', async () => {
    const target = makeTexture('target', 'rgba16float');
    const { session, renderTargets, destroyedRenderTargets } = createHarness({ directRgba16Float: true });
    session.setBackgroundColor([0.2, 0.2, 0.2, 1]);
    session.setCamera(makeFrame({ viewport: { cssWidth: 400, cssHeight: 300, pixelWidth: 800, pixelHeight: 600, dpr: 2 } }));
    await session.renderToTexture(target, { completion: 'submitted' });
    expect(renderTargets.map((t) => `${t.width}x${t.height}`)).toEqual(['800x600']);

    session.setCamera(makeFrame({ viewport: { cssWidth: 500, cssHeight: 400, pixelWidth: 1000, pixelHeight: 800, dpr: 2 } }));
    await session.renderToTexture(target, { completion: 'submitted' });
    expect(renderTargets.map((t) => `${t.width}x${t.height}`)).toEqual(['800x600', '1000x800']);
    expect(destroyedRenderTargets.map((t) => `${t.width}x${t.height}`)).toEqual(['800x600']);
  });

  it('re-sorts when camera.near decreases while nearClamped, and skips sort on Sim(3) scale change', async () => {
    const target = makeTexture('target');
    const { session, modules } = createHarness({
      scene: makeScene({
        bounds: { min: [0, 0, -5], max: [0, 0, 10], center: [0, 0, 2.5], size: 15 },
      }),
    });
    const baseFrame = makeFrame({ camera: { ...makeFrame().camera, near: 2.0 } });
    session.setCamera(baseFrame);
    await session.renderToTexture(target, { completion: 'submitted' });
    expect(modules.sort.execute).toHaveBeenCalledTimes(1);

    // Uniform Sim(3) scale on viewMatrix depth row keeps normalized depthAxis identical -> no re-sort.
    const scaledView = new Float32Array(baseFrame.camera.viewMatrix);
    scaledView[2] *= 3;
    scaledView[6] *= 3;
    scaledView[10] *= 3;
    session.setCamera(makeFrame({ camera: { ...baseFrame.camera, viewMatrix: scaledView, near: 2.0 } }));
    await session.renderToTexture(target, { completion: 'submitted' });
    expect(modules.sort.execute).toHaveBeenCalledTimes(1);

    // Decreasing camera.near while nearClamped forces a re-sort.
    session.setCamera(makeFrame({ camera: { ...baseFrame.camera, near: 0.5 } }));
    await session.renderToTexture(target, { completion: 'submitted' });
    expect(modules.sort.execute).toHaveBeenCalledTimes(2);
  });

  it('keeps old pipeline buffers alive when setScene reallocation throws OOM', () => {
    const initialScene = makeScene({ count: 3 });
    const { session, device } = createHarness({ scene: initialScene });
    const initialBuffers = vi.mocked(device.createBuffer).mock.results.map((r) => r.value as FakeBuffer);

    vi.mocked(device.createBuffer).mockImplementationOnce(() => {
      throw new Error('OOM');
    });
    expect(() => session.setScene?.(makeScene({ count: 10 }))).toThrow('OOM');
    for (const buf of initialBuffers) {
      expect(buf.destroy).not.toHaveBeenCalled();
    }
    expect(initialScene.release).not.toHaveBeenCalled();
  });

  it('clears failed readyState on a subsequent successful frame, reconfigures mismatched target format, and caches output uniforms', async () => {
    const { session, device, modules } = createHarness();
    session.setCamera(makeFrame());
    const targetRgba8 = makeTexture('rgba8', 'rgba8unorm');

    await session.renderToTexture(targetRgba8, { completion: 'submitted' });
    expect(session.getReadyState()).toBe('ready');
    expect(modules.output.setUniforms).toHaveBeenCalledTimes(1);

    // Same viewport & background skips redundant outputModule.setUniforms writeBuffer.
    await session.renderToTexture(targetRgba8, { completion: 'submitted' });
    expect(modules.output.setUniforms).toHaveBeenCalledTimes(1);

    // Different target format with non-black background reconfigures output module cleanly.
    session.setBackgroundColor([0.5, 0.5, 0.5, 1]);
    await session.renderToTexture(makeTexture('bgra8', 'bgra8unorm'), { completion: 'submitted' });
    expect(modules.output.configure).toHaveBeenLastCalledWith(expect.objectContaining({ format: 'bgra8unorm' }));
    expect(modules.output.setUniforms).toHaveBeenCalledTimes(2);

    // Failure sets 'failed', subsequent successful frame restores 'ready'.
    vi.mocked(device.queue.submit).mockImplementationOnce(() => {
      throw new Error('transient submit failure');
    });
    await expect(session.renderToTexture(targetRgba8, { completion: 'submitted' })).rejects.toThrow('transient submit failure');
    expect(session.getReadyState()).toBe('failed');

    await session.renderToTexture(targetRgba8, { completion: 'submitted' });
    expect(session.getReadyState()).toBe('ready');
  });
});
