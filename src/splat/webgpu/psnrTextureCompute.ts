import {
  noopWebGpuSplatDebugCounterRelease,
  trackWebGpuSplatDebugCounter,
} from '../core/webGpuSplatDebugCounters';
import {
  GPU_BUFFER_USAGE_COPY_DST as WEBGPU_BUFFER_USAGE_COPY_DST,
  GPU_BUFFER_USAGE_COPY_SRC as WEBGPU_BUFFER_USAGE_COPY_SRC,
  GPU_BUFFER_USAGE_MAP_READ as WEBGPU_BUFFER_USAGE_MAP_READ,
  GPU_BUFFER_USAGE_STORAGE as WEBGPU_BUFFER_USAGE_STORAGE,
  GPU_BUFFER_USAGE_UNIFORM as WEBGPU_BUFFER_USAGE_UNIFORM,
  GPU_MAP_MODE_READ as WEBGPU_MAP_MODE_READ,
  requirePositiveInteger as requirePositiveInt,
} from '../core/webGpuConstants';
import {
  getWebGpuSplatTelemetryElapsedMs,
  nowWebGpuSplatTelemetryMs,
  recordWebGpuSplatTelemetryEvent,
} from '../core/webGpuSplatTelemetry';

export interface WebGpuPsnrTextureOrigin {
  x: number;
  y: number;
}

export interface WebGpuPsnrTextureSize {
  width: number;
  height: number;
}

export interface WebGpuPsnrTextureComputeOptions {
  device: GPUDevice;
  renderedTexture: GPUTexture;
  groundTruthTexture: GPUTexture;
  maskTexture?: GPUTexture;
  width: number;
  height: number;
  renderedOrigin?: WebGpuPsnrTextureOrigin;
  groundTruthOrigin?: WebGpuPsnrTextureOrigin;
  maskOrigin?: WebGpuPsnrTextureOrigin;
  evalOffset?: WebGpuPsnrTextureOrigin;
  evalSize?: WebGpuPsnrTextureSize;
}

export interface WebGpuPsnrComputeResources {
  readonly width: number;
  readonly height: number;
  readonly maxWorkgroupCount: number;
  readonly partialA: GPUBuffer;
  readonly partialB: GPUBuffer | null;
  readonly readbackBuffer: GPUBuffer;
  readonly paramsBuffer: GPUBuffer;
  dispose: () => void;
}

export interface WebGpuPsnrTextureReduction {
  sumSquaredError: number;
  validPixelCount: number;
  ssimScaledSum?: number;
  ssimWindowCount?: number;
}

export interface WebGpuPsnrTextureResult extends WebGpuPsnrTextureReduction {
  psnr: number;
  ssim?: number;
  mse: number;
}

interface WebGpuPsnrTexturePipelines {
  compare: GPUComputePipeline;
  reduce: GPUComputePipeline;
}

const COMPARE_TILE_SIZE = 16;
const WEBGPU_PSNR_TEXTURE_WORKGROUP_SIZE = COMPARE_TILE_SIZE * COMPARE_TILE_SIZE;
const COMPARE_PARAMS_UINT32_COUNT = 16;
const UINT32_PAIR_BASE = 0x1_0000_0000;
const SSIM_SHIFTED_SCALE = 500_000;
const METRIC_REDUCTION_READBACK_UINT32_COUNT = 8;
const FINAL_READBACK_BYTES = METRIC_REDUCTION_READBACK_UINT32_COUNT * Uint32Array.BYTES_PER_ELEMENT;
const DEFAULT_MAX_COMPUTE_WORKGROUPS_PER_DIMENSION = 65_535;

interface WebGpuPsnrDispatchGrid {
  x: number;
  y: number;
}

interface WebGpuPsnrEncodedDispatchMeta {
  width: number;
  height: number;
  pixelCount: number;
  masked: boolean;
  compareWorkgroupCount: number;
  compareDispatchX: number;
  compareDispatchY: number;
}

const webGpuPsnrTexturePipelines = new WeakMap<GPUDevice, WebGpuPsnrTexturePipelines>();

export function createPsnrComputeResources(
  device: GPUDevice,
  width: number,
  height: number
): WebGpuPsnrComputeResources {
  const safeWidth = requirePositiveInteger(width, 'width');
  const safeHeight = requirePositiveInteger(height, 'height');
  const pixelCount = safeWidth * safeHeight;
  if (!Number.isSafeInteger(pixelCount)) {
    throw new Error('Invalid WebGPU PSNR texture size: pixel count exceeds safe integer range');
  }
  const tileColumns = Math.ceil(safeWidth / COMPARE_TILE_SIZE);
  const tileRows = Math.ceil(safeHeight / COMPARE_TILE_SIZE);
  const maxWorkgroupCount = tileColumns * tileRows;
  createPsnrDispatchGrid(device, tileColumns, tileRows);
  const partialByteLength = maxWorkgroupCount * FINAL_READBACK_BYTES;
  if (partialByteLength > device.limits?.maxStorageBufferBindingSize ||
      partialByteLength > device.limits?.maxBufferSize) {
    throw new Error('Invalid WebGPU PSNR dispatch: partials exceed the device storage buffer limit');
  }

  let partialA: GPUBuffer | null = null;
  let partialB: GPUBuffer | null = null;
  let readbackBuffer: GPUBuffer | null = null;
  let paramsBuffer: GPUBuffer | null = null;
  let releasePartialACounter = noopWebGpuSplatDebugCounterRelease;
  let releasePartialBCounter = noopWebGpuSplatDebugCounterRelease;
  let releaseReadbackCounter = noopWebGpuSplatDebugCounterRelease;
  let releaseParamsCounter = noopWebGpuSplatDebugCounterRelease;

  try {
    partialA = device.createBuffer({
      size: partialByteLength,
      usage: WEBGPU_BUFFER_USAGE_STORAGE | WEBGPU_BUFFER_USAGE_COPY_SRC,
    });
    releasePartialACounter = trackWebGpuSplatDebugCounter('buffers');
    if (maxWorkgroupCount > 1) {
      partialB = device.createBuffer({
        size: Math.ceil(maxWorkgroupCount / WEBGPU_PSNR_TEXTURE_WORKGROUP_SIZE) * FINAL_READBACK_BYTES,
        usage: WEBGPU_BUFFER_USAGE_STORAGE | WEBGPU_BUFFER_USAGE_COPY_SRC,
      });
      releasePartialBCounter = trackWebGpuSplatDebugCounter('buffers');
    }
    readbackBuffer = device.createBuffer({
      size: FINAL_READBACK_BYTES,
      usage: WEBGPU_BUFFER_USAGE_MAP_READ | WEBGPU_BUFFER_USAGE_COPY_DST,
    });
    releaseReadbackCounter = trackWebGpuSplatDebugCounter('buffers');
    paramsBuffer = device.createBuffer({
      size: COMPARE_PARAMS_UINT32_COUNT * Uint32Array.BYTES_PER_ELEMENT,
      usage: WEBGPU_BUFFER_USAGE_UNIFORM | WEBGPU_BUFFER_USAGE_COPY_DST,
    });
    releaseParamsCounter = trackWebGpuSplatDebugCounter('buffers');
  } catch (error) {
    partialA?.destroy();
    releasePartialACounter();
    partialB?.destroy();
    releasePartialBCounter();
    readbackBuffer?.destroy();
    releaseReadbackCounter();
    paramsBuffer?.destroy();
    releaseParamsCounter();
    throw error;
  }

  let disposed = false;
  return {
    width: safeWidth,
    height: safeHeight,
    maxWorkgroupCount,
    partialA,
    partialB,
    readbackBuffer,
    paramsBuffer,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      partialA?.destroy();
      releasePartialACounter();
      partialB?.destroy();
      releasePartialBCounter();
      readbackBuffer?.destroy();
      releaseReadbackCounter();
      paramsBuffer?.destroy();
      releaseParamsCounter();
    },
  };
}

export function encodePsnrTextureReduction({
  device,
  encoder,
  resources,
  renderedTexture,
  groundTruthTexture,
  maskTexture,
  width,
  height,
  renderedOrigin = { x: 0, y: 0 },
  groundTruthOrigin = { x: 0, y: 0 },
  maskOrigin = groundTruthOrigin,
  evalOffset = { x: 0, y: 0 },
  evalSize,
}: WebGpuPsnrTextureComputeOptions & {
  encoder: GPUCommandEncoder;
  resources: WebGpuPsnrComputeResources;
}): WebGpuPsnrEncodedDispatchMeta {
  const safeWidth = requirePositiveInteger(width, 'width');
  const safeHeight = requirePositiveInteger(height, 'height');
  const pixelCount = safeWidth * safeHeight;
  if (!Number.isSafeInteger(pixelCount)) {
    throw new Error('Invalid WebGPU PSNR texture size: pixel count exceeds safe integer range');
  }
  const safeEvalSize = evalSize ?? { width: safeWidth, height: safeHeight };
  const safeEvalWidth = requirePositiveInteger(safeEvalSize.width, 'evalSize.width');
  const safeEvalHeight = requirePositiveInteger(safeEvalSize.height, 'evalSize.height');
  validateEvalRegion(evalOffset, safeEvalWidth, safeEvalHeight, safeWidth, safeHeight);
  validateTextureRegion(renderedTexture, renderedOrigin, safeWidth, safeHeight, 'renderedOrigin');
  validateTextureRegion(groundTruthTexture, groundTruthOrigin, safeWidth, safeHeight, 'groundTruthOrigin');
  validateTextureRegion(maskTexture, maskOrigin, safeWidth, safeHeight, 'maskOrigin');

  const tileColumns = Math.ceil(safeEvalWidth / COMPARE_TILE_SIZE);
  const tileRows = Math.ceil(safeEvalHeight / COMPARE_TILE_SIZE);
  const compareWorkgroupCount = tileColumns * tileRows;
  if (compareWorkgroupCount > resources.maxWorkgroupCount) {
    throw new Error('Invalid WebGPU PSNR dispatch: workgroup count exceeds pooled buffer capacity');
  }
  const compareDispatch = createPsnrDispatchGrid(device, tileColumns, tileRows);
  const pipelines = getWebGpuPsnrTexturePipelines(device);

  const compareParams = new Uint32Array([
    safeWidth, safeHeight,
    renderedOrigin.x, renderedOrigin.y,
    groundTruthOrigin.x, groundTruthOrigin.y,
    maskOrigin.x, maskOrigin.y,
    evalOffset.x, evalOffset.y,
    safeEvalWidth, safeEvalHeight,
    maskTexture ? 1 : 0,
    compareDispatch.x,
    compareWorkgroupCount,
    tileColumns,
  ]);
  device.queue.writeBuffer(resources.paramsBuffer, 0, compareParams);

  const groundTruthView = groundTruthTexture.createView();
  const compareBindGroup = device.createBindGroup({
    layout: pipelines.compare.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: renderedTexture.createView() },
      { binding: 1, resource: groundTruthView },
      { binding: 2, resource: maskTexture?.createView() ?? groundTruthView },
      { binding: 3, resource: { buffer: resources.partialA, size: compareWorkgroupCount * FINAL_READBACK_BYTES } },
      { binding: 4, resource: { buffer: resources.paramsBuffer } },
    ],
  });

  const pass = encoder.beginComputePass();
  pass.setPipeline(pipelines.compare);
  pass.setBindGroup(0, compareBindGroup);
  pass.dispatchWorkgroups(compareDispatch.x, compareDispatch.y);

  let inputBuffer = resources.partialA;
  let inputCount = compareWorkgroupCount;
  if (inputCount > 1) {
    if (!resources.partialB) {
      throw new Error('Invalid WebGPU PSNR compute resources: missing reduction scratch buffer');
    }
    let outputBuffer = resources.partialB;
    const layout = pipelines.reduce.getBindGroupLayout(0);
    pass.setPipeline(pipelines.reduce);
    while (inputCount > 1) {
      const outputCount = Math.ceil(inputCount / WEBGPU_PSNR_TEXTURE_WORKGROUP_SIZE);
      const dispatch = createPsnrDispatchGrid(device, outputCount);
      // Bind only the active prefixes: arrayLength excludes stale partials on reuse.
      const bindGroup = device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: inputBuffer, size: inputCount * FINAL_READBACK_BYTES } },
          { binding: 1, resource: { buffer: outputBuffer, size: outputCount * FINAL_READBACK_BYTES } },
        ],
      });
      pass.setBindGroup(0, bindGroup);
      pass.dispatchWorkgroups(dispatch.x, dispatch.y);
      inputCount = outputCount;
      const nextInput = outputBuffer;
      outputBuffer = inputBuffer;
      inputBuffer = nextInput;
    }
  }
  pass.end();

  encoder.copyBufferToBuffer(inputBuffer, 0, resources.readbackBuffer, 0, FINAL_READBACK_BYTES);
  return {
    width: safeEvalWidth,
    height: safeEvalHeight,
    pixelCount: safeEvalWidth * safeEvalHeight,
    masked: Boolean(maskTexture),
    compareWorkgroupCount,
    compareDispatchX: compareDispatch.x,
    compareDispatchY: compareDispatch.y,
  };
}

export async function readPsnrTextureReduction(
  resources: WebGpuPsnrComputeResources,
  meta: WebGpuPsnrEncodedDispatchMeta,
  telemetryStart = nowWebGpuSplatTelemetryMs()
): Promise<WebGpuPsnrTextureReduction> {
  const readbackStart = nowWebGpuSplatTelemetryMs();
  await resources.readbackBuffer.mapAsync(WEBGPU_MAP_MODE_READ);
  const readbackDurationMs = getWebGpuSplatTelemetryElapsedMs(readbackStart);
  const result = new Uint32Array(resources.readbackBuffer.getMappedRange());
  const reduction = {
    sumSquaredError: uint32PairToNumber(result[0], result[1], 'squared error'),
    validPixelCount: uint32PairToNumber(result[2], result[3], 'valid pixel count'),
    ssimScaledSum: uint32PairToNumber(result[4], result[5], 'SSIM scaled sum'),
    ssimWindowCount: uint32PairToNumber(result[6], result[7], 'SSIM window count'),
  };
  resources.readbackBuffer.unmap();
  recordWebGpuSplatTelemetryEvent({
    name: 'psnr-reduction',
    durationMs: getWebGpuSplatTelemetryElapsedMs(telemetryStart),
    readbackBytes: FINAL_READBACK_BYTES,
    readbackDurationMs,
    details: {
      width: meta.width,
      height: meta.height,
      pixelCount: meta.pixelCount,
      masked: meta.masked,
      compareWorkgroups: meta.compareWorkgroupCount,
      compareDispatchX: meta.compareDispatchX,
      compareDispatchY: meta.compareDispatchY,
    },
  });
  return reduction;
}

export async function computePsnrFromRgbaTexturesWebGpu(
  options: WebGpuPsnrTextureComputeOptions
): Promise<WebGpuPsnrTextureResult> {
  return computePsnrFromTextureReduction(
    await computePsnrTextureReductionFromRgbaTexturesWebGpu(options)
  );
}

export async function computePsnrTextureReductionFromRgbaTexturesWebGpu({
  device,
  renderedTexture,
  groundTruthTexture,
  maskTexture,
  width,
  height,
  renderedOrigin = { x: 0, y: 0 },
  groundTruthOrigin = { x: 0, y: 0 },
  maskOrigin = groundTruthOrigin,
  evalOffset = { x: 0, y: 0 },
  evalSize,
}: WebGpuPsnrTextureComputeOptions): Promise<WebGpuPsnrTextureReduction> {
  const safeWidth = requirePositiveInteger(width, 'width');
  const safeHeight = requirePositiveInteger(height, 'height');
  const pixelCount = safeWidth * safeHeight;
  if (!Number.isSafeInteger(pixelCount)) {
    throw new Error('Invalid WebGPU PSNR texture size: pixel count exceeds safe integer range');
  }
  const safeEvalSize = evalSize ?? { width: safeWidth, height: safeHeight };
  validateEvalRegion(
    evalOffset,
    requirePositiveInteger(safeEvalSize.width, 'evalSize.width'),
    requirePositiveInteger(safeEvalSize.height, 'evalSize.height'),
    safeWidth,
    safeHeight
  );
  validateTextureRegion(renderedTexture, renderedOrigin, safeWidth, safeHeight, 'renderedOrigin');
  validateTextureRegion(groundTruthTexture, groundTruthOrigin, safeWidth, safeHeight, 'groundTruthOrigin');
  validateTextureRegion(maskTexture, maskOrigin, safeWidth, safeHeight, 'maskOrigin');

  const resources = createPsnrComputeResources(device, safeEvalSize.width, safeEvalSize.height);
  const telemetryStart = nowWebGpuSplatTelemetryMs();
  try {
    const commandEncoder = device.createCommandEncoder();
    const meta = encodePsnrTextureReduction({
      device,
      encoder: commandEncoder,
      resources,
      renderedTexture,
      groundTruthTexture,
      maskTexture,
      width: safeWidth,
      height: safeHeight,
      renderedOrigin,
      groundTruthOrigin,
      maskOrigin,
      evalOffset,
      evalSize: safeEvalSize,
    });
    device.queue.submit([commandEncoder.finish()]);
    return await readPsnrTextureReduction(resources, meta, telemetryStart);
  } finally {
    resources.dispose();
  }
}

export function computePsnrFromTextureReduction({
  sumSquaredError,
  validPixelCount,
  ssimScaledSum,
  ssimWindowCount,
}: WebGpuPsnrTextureReduction): WebGpuPsnrTextureResult {
  const safeSumSquaredError = requireNonNegativeSafeInteger(sumSquaredError, 'sumSquaredError');
  const safeValidPixelCount = requireNonNegativeSafeInteger(validPixelCount, 'validPixelCount');
  const ssim = computeSsimFromTextureReduction({
    ssimScaledSum,
    ssimWindowCount,
  });
  if (safeValidPixelCount === 0) {
    return withOptionalSsim(withOptionalSsimReduction({
      sumSquaredError: safeSumSquaredError,
      psnr: NaN,
      mse: NaN,
      validPixelCount: 0,
    }, {
      ssimScaledSum,
      ssimWindowCount,
    }), ssim);
  }

  const mse = safeSumSquaredError / (safeValidPixelCount * 3);
  if (mse === 0) {
    return withOptionalSsim(withOptionalSsimReduction({
      sumSquaredError: safeSumSquaredError,
      psnr: Infinity,
      mse,
      validPixelCount: safeValidPixelCount,
    }, {
      ssimScaledSum,
      ssimWindowCount,
    }), ssim);
  }

  return withOptionalSsim(withOptionalSsimReduction({
    sumSquaredError: safeSumSquaredError,
    psnr: 10 * Math.log10((255 * 255) / mse),
    mse,
    validPixelCount: safeValidPixelCount,
  }, {
    ssimScaledSum,
    ssimWindowCount,
  }), ssim);
}

export function accumulatePsnrTextureReductions(
  reductions: Iterable<WebGpuPsnrTextureReduction>
): WebGpuPsnrTextureReduction {
  let sumSquaredError = 0;
  let validPixelCount = 0;
  let ssimScaledSum = 0;
  let ssimWindowCount = 0;
  let hasSsimReduction = true;
  let sawReduction = false;

  for (const reduction of reductions) {
    sawReduction = true;
    sumSquaredError += requireNonNegativeSafeInteger(reduction.sumSquaredError, 'sumSquaredError');
    validPixelCount += requireNonNegativeSafeInteger(reduction.validPixelCount, 'validPixelCount');
    if (hasCompleteSsimReduction(reduction)) {
      ssimScaledSum += requireNonNegativeSafeInteger(reduction.ssimScaledSum, 'ssimScaledSum');
      ssimWindowCount += requireNonNegativeSafeInteger(reduction.ssimWindowCount, 'ssimWindowCount');
    } else {
      hasSsimReduction = false;
    }
    if (!Number.isSafeInteger(sumSquaredError)) {
      throw new Error('Invalid WebGPU PSNR sumSquaredError: accumulated value exceeds JavaScript safe integer range');
    }
    if (!Number.isSafeInteger(validPixelCount)) {
      throw new Error('Invalid WebGPU PSNR validPixelCount: accumulated value exceeds JavaScript safe integer range');
    }
    if (!Number.isSafeInteger(ssimScaledSum)) {
      throw new Error('Invalid WebGPU PSNR ssimScaledSum: accumulated value exceeds JavaScript safe integer range');
    }
    if (!Number.isSafeInteger(ssimWindowCount)) {
      throw new Error('Invalid WebGPU PSNR ssimWindowCount: accumulated value exceeds JavaScript safe integer range');
    }
  }

  const result: WebGpuPsnrTextureReduction = { sumSquaredError, validPixelCount };
  if (sawReduction && hasSsimReduction) {
    result.ssimScaledSum = ssimScaledSum;
    result.ssimWindowCount = ssimWindowCount;
  }
  return result;
}

function hasCompleteSsimReduction(
  reduction: WebGpuPsnrTextureReduction
): reduction is WebGpuPsnrTextureReduction & Required<Pick<
  WebGpuPsnrTextureReduction,
  'ssimScaledSum' | 'ssimWindowCount'
>> {
  return reduction.ssimScaledSum !== undefined
    && reduction.ssimWindowCount !== undefined;
}

function computeSsimFromTextureReduction({
  ssimScaledSum,
  ssimWindowCount,
}: Pick<
  WebGpuPsnrTextureReduction,
  'ssimScaledSum' | 'ssimWindowCount'
>): number | undefined {
  if (
    ssimScaledSum === undefined ||
    ssimWindowCount === undefined ||
    ssimWindowCount <= 0
  ) {
    return undefined;
  }

  return Math.max(-1, Math.min(1, ssimScaledSum / (ssimWindowCount * SSIM_SHIFTED_SCALE) - 1));
}

function withOptionalSsim(
  result: WebGpuPsnrTextureResult,
  ssim: number | undefined
): WebGpuPsnrTextureResult {
  if (ssim === undefined) return result;
  return { ...result, ssim };
}

function withOptionalSsimReduction(
  result: WebGpuPsnrTextureResult,
  reduction: Pick<
    WebGpuPsnrTextureReduction,
    'ssimScaledSum' | 'ssimWindowCount'
  >
): WebGpuPsnrTextureResult {
  if (
    reduction.ssimScaledSum === undefined ||
    reduction.ssimWindowCount === undefined
  ) {
    return result;
  }

  return {
    ...result,
    ssimScaledSum: reduction.ssimScaledSum,
    ssimWindowCount: reduction.ssimWindowCount,
  };
}

function createPsnrDispatchGrid(device: GPUDevice, columns: number, rows = 1): WebGpuPsnrDispatchGrid {
  const limit = getMaxComputeWorkgroupsPerDimension(device);
  if (columns <= limit && rows <= limit) return { x: columns, y: rows };

  // Flatten and repack only if one axis is too long for the native grid.
  const count = columns * rows;
  const y = Math.ceil(count / limit);
  if (y > limit) {
    throw new Error(`Invalid WebGPU PSNR dispatch: ${count} workgroups exceeds ${limit}x${limit} grid`);
  }
  return { x: Math.ceil(count / y), y };
}

function getMaxComputeWorkgroupsPerDimension(device: GPUDevice): number {
  const limit = (device.limits as Partial<GPUSupportedLimits> | undefined)?.maxComputeWorkgroupsPerDimension;
  if (typeof limit === 'number' && Number.isInteger(limit) && limit > 0) {
    return limit;
  }
  return DEFAULT_MAX_COMPUTE_WORKGROUPS_PER_DIMENSION;
}

function getWebGpuPsnrTexturePipelines(device: GPUDevice): WebGpuPsnrTexturePipelines {
  const cached = webGpuPsnrTexturePipelines.get(device);
  if (cached) return cached;

  const compareModule = device.createShaderModule({ code: createTextureCompareShader() });
  const reduceModule = device.createShaderModule({ code: createTextureReduceShader() });
  const pipelines = {
    compare: device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: compareModule,
        entryPoint: 'main',
      },
    }),
    reduce: device.createComputePipeline({
      layout: 'auto',
      compute: {
        module: reduceModule,
        entryPoint: 'main',
      },
    }),
  };
  webGpuPsnrTexturePipelines.set(device, pipelines);
  return pipelines;
}

const METRIC_PARTIAL_WGSL = `
struct MetricPartial {
  sumSquaredError: vec2<u32>,
  validPixelCount: vec2<u32>,
  ssimScaledSum: vec2<u32>,
  ssimWindowCount: vec2<u32>,
}
`;

function createTextureCompareShader(): string {
  return `
${METRIC_PARTIAL_WGSL}

struct CompareParams {
  size: vec2<i32>,
  renderedOrigin: vec2<i32>,
  groundTruthOrigin: vec2<i32>,
  maskOrigin: vec2<i32>,
  evalOffset: vec2<i32>,
  evalSize: vec2<i32>,
  hasMask: u32,
  dispatchX: u32,
  workgroupCount: u32,
  tileColumns: u32,
}

@group(0) @binding(0) var renderedTexture: texture_2d<f32>;
@group(0) @binding(1) var groundTruthTexture: texture_2d<f32>;
@group(0) @binding(2) var maskTexture: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> partials: array<MetricPartial>;
@group(0) @binding(4) var<uniform> params: CompareParams;

const TILE = ${COMPARE_TILE_SIZE}u;
const LANES = TILE * TILE;
const RADIUS = 5u;
const APRON = TILE + 2u * RADIUS;
const ROWS = TILE * APRON;
const GAUSSIAN = array<f32, 11>(
  0.00102838008448, 0.00759875813524, 0.0360007721284, 0.109360689510, 0.213005537711,
  0.266011724862,
  0.213005537711, 0.109360689510, 0.0360007721284, 0.00759875813524, 0.00102838008448
);

// 26x26 packed pairs (5,408 B) + 6x416 single-channel moments (9,984 B) = 15,392 B (< 16 KiB).
var<workgroup> samples: array<vec2<u32>, APRON * APRON>;
var<workgroup> rowWeight: array<f32, ROWS>;
var<workgroup> rowR: array<f32, ROWS>;
var<workgroup> rowT: array<f32, ROWS>;
var<workgroup> rowRR: array<f32, ROWS>;
var<workgroup> rowTT: array<f32, ROWS>;
var<workgroup> rowRT: array<f32, ROWS>;
var<workgroup> tileHasValid: atomic<u32>;
var<workgroup> tileValidFlag: u32;

fn packRgb(value: vec3<f32>) -> u32 {
  let safe = select(vec3<f32>(0.0), clamp(value, vec3<f32>(0.0), vec3<f32>(1.0)), value == value);
  let bytes = vec3<u32>(round(safe * 255.0));
  return bytes.r | (bytes.g << 8u) | (bytes.b << 16u);
}

fn rgbBytes(value: u32) -> vec3<f32> {
  return vec3<f32>((vec3<u32>(value) >> vec3<u32>(0u, 8u, 16u)) & vec3<u32>(255u));
}

fn loadPair(position: vec2<i32>) -> vec2<u32> {
  if (any(position < vec2<i32>(0)) || any(position >= params.size)) {
    return vec2<u32>(0u);
  }
  let truth = textureLoad(groundTruthTexture, position + params.groundTruthOrigin, 0);
  if (truth.a <= 0.0) {
    return vec2<u32>(0u);
  }
  if (params.hasMask != 0u) {
    let mask = textureLoad(maskTexture, position + params.maskOrigin, 0);
    if (mask.a <= 0.0 || max(mask.r, max(mask.g, mask.b)) <= 0.5) {
      return vec2<u32>(0u);
    }
  }
  let rendered = textureLoad(renderedTexture, position + params.renderedOrigin, 0);
  // Mark valid black separately from out-of-bounds, masked and transparent pixels.
  return vec2<u32>(packRgb(rendered.rgb), packRgb(truth.rgb) | 0x01000000u);
}

fn filterRowChannel(row: u32, shift: u32, rBase: f32, tBase: f32, writeWeight: bool) {
  let first = (row / TILE) * APRON + row % TILE;
  var weightSum = 0.0;
  var rSum = 0.0;
  var tSum = 0.0;
  var rrSum = 0.0;
  var ttSum = 0.0;
  var rtSum = 0.0;
  for (var tap = 0u; tap < 11u; tap++) {
    let pair = samples[first + tap];
    if (pair.y == 0u) {
      continue;
    }
    let weight = GAUSSIAN[tap];
    let r = f32((pair.x >> shift) & 255u) - rBase;
    let t = f32((pair.y >> shift) & 255u) - tBase;
    let rw = r * weight;
    let tw = t * weight;
    if (writeWeight) {
      weightSum += weight;
    }
    rSum += rw;
    tSum += tw;
    rrSum += r * rw;
    ttSum += t * tw;
    rtSum += r * tw;
  }
  if (writeWeight) {
    rowWeight[row] = weightSum;
  }
  rowR[row] = rSum;
  rowT[row] = tSum;
  rowRR[row] = rrSum;
  rowTT[row] = ttSum;
  rowRT[row] = rtSum;
}

fn windowSsimChannel(first: u32, rBase: f32, tBase: f32, invWeight: f32) -> f32 {
  let centerRow = first + 5u * TILE;
  let centerWeight = GAUSSIAN[5u];
  var r = rowR[centerRow] * centerWeight;
  var t = rowT[centerRow] * centerWeight;
  var rr = rowRR[centerRow] * centerWeight;
  var tt = rowTT[centerRow] * centerWeight;
  var rt = rowRT[centerRow] * centerWeight;
  for (var tap = 0u; tap < 5u; tap++) {
    let rowA = first + tap * TILE;
    let rowB = first + (10u - tap) * TILE;
    let weight = GAUSSIAN[tap];
    r += (rowR[rowA] + rowR[rowB]) * weight;
    t += (rowT[rowA] + rowT[rowB]) * weight;
    rr += (rowRR[rowA] + rowRR[rowB]) * weight;
    tt += (rowTT[rowA] + rowTT[rowB]) * weight;
    rt += (rowRT[rowA] + rowRT[rowB]) * weight;
  }

  // Normalize only after both axes. A valid center always contributes positive weight.
  let dr = r * invWeight;
  let dt = t * invWeight;
  let renderedVariance = max(0.0, rr * invWeight - dr * dr);
  let truthVariance = max(0.0, tt * invWeight - dt * dt);
  let covariance = rt * invWeight - dr * dt;
  let renderedMean = dr + rBase;
  let truthMean = dt + tBase;
  let c1 = 6.5025;
  let c2 = 58.5225;
  return ((2.0 * renderedMean * truthMean + c1) * (2.0 * covariance + c2))
    / ((renderedMean * renderedMean + truthMean * truthMean + c1)
      * (renderedVariance + truthVariance + c2));
}

@compute @workgroup_size(TILE, TILE)
fn main(
  @builtin(local_invocation_index) lane: u32,
  @builtin(workgroup_id) groupId: vec3<u32>
) {
  let groupIndex = groupId.y * params.dispatchX + groupId.x;
  if (groupIndex >= params.workgroupCount) {
    return;
  }
  var tile = groupId.xy;
  if (params.dispatchX != params.tileColumns) {
    tile = vec2<u32>(groupIndex % params.tileColumns, groupIndex / params.tileColumns);
  }
  let origin = vec2<u32>(params.evalOffset) + tile * TILE;
  if (lane == 0u) {
    atomicStore(&tileHasValid, 0u);
  }
  for (var i = lane; i < APRON * APRON; i += LANES) {
    let offset = vec2<u32>(i % APRON, i / APRON);
    samples[i] = loadPair(vec2<i32>(origin + offset) - vec2<i32>(i32(RADIUS)));
  }
  workgroupBarrier();

  // Use one shift per column across both axes to avoid cancellation in bright, flat windows.
  let tx = lane % TILE;
  let ty = lane / TILE;
  let column = tx + RADIUS;
  let evalEnd = params.evalOffset + params.evalSize;
  let baseY = min(TILE / 2u, u32(max(0, evalEnd.y - i32(origin.y) - 1)));
  let anchor = samples[(baseY + RADIUS) * APRON + column];
  let base = select(vec2<u32>(0x00808080u), anchor, anchor.y != 0u);

  let evalPos = vec2<i32>(origin + vec2<u32>(tx, ty));
  let inEvalRect = all(evalPos >= params.evalOffset) && all(evalPos < evalEnd);
  let center = samples[(ty + RADIUS) * APRON + column];
  let isValidCenter = inEvalRect && center.y != 0u;

  if (isValidCenter) {
    atomicStore(&tileHasValid, 1u);
  }
  workgroupBarrier();
  if (lane == 0u) {
    tileValidFlag = atomicLoad(&tileHasValid);
  }
  if (workgroupUniformLoad(&tileValidFlag) == 0u) {
    if (lane == 0u) {
      partials[groupIndex] = MetricPartial(vec2<u32>(0u), vec2<u32>(0u), vec2<u32>(0u), vec2<u32>(0u));
    }
    return;
  }

  var invWeight = 0.0;
  var ssimSum = 0.0;
  for (var ch = 0u; ch < 3u; ch++) {
    let shift = ch * 8u;
    let rBase = f32((base.x >> shift) & 255u);
    let tBase = f32((base.y >> shift) & 255u);
    for (var row = lane; row < ROWS; row += LANES) {
      filterRowChannel(row, shift, rBase, tBase, ch == 0u);
    }
    workgroupBarrier();
    if (isValidCenter) {
      if (ch == 0u) {
        var w = rowWeight[lane + 5u * TILE] * GAUSSIAN[5u];
        for (var tap = 0u; tap < 5u; tap++) {
          let rowA = lane + tap * TILE;
          let rowB = lane + (10u - tap) * TILE;
          w += (rowWeight[rowA] + rowWeight[rowB]) * GAUSSIAN[tap];
        }
        invWeight = 1.0 / w;
      }
      ssimSum += windowSsimChannel(lane, rBase, tBase, invWeight);
    }
    workgroupBarrier();
  }

  var partial = vec3<u32>(0u);
  if (isValidCenter) {
    let diff = rgbBytes(center.x) - rgbBytes(center.y);
    let ssim = clamp(ssimSum / 3.0, -1.0, 1.0);
    let shifted = u32(round((ssim + 1.0) * ${SSIM_SHIFTED_SCALE}.0));
    partial = vec3<u32>(u32(dot(diff, diff)), 1u, shifted);
  }

  // Reuse u32 samples after the final channel barrier for exact integer reduction (no float FTZ UB).
  samples[lane] = vec2<u32>(partial.x, partial.y);
  samples[LANES + lane] = vec2<u32>(partial.z, 0u);
  for (var stride = LANES / 2u; stride > 0u; stride /= 2u) {
    workgroupBarrier();
    if (lane < stride) {
      samples[lane] += samples[lane + stride];
      samples[LANES + lane].x += samples[LANES + lane + stride].x;
    }
  }
  if (lane == 0u) {
    let xy = samples[0];
    let z = samples[LANES].x;
    let count = vec2<u32>(xy.y, 0u);
    partials[groupIndex] = MetricPartial(
      vec2<u32>(xy.x, 0u),
      count,
      vec2<u32>(z, 0u),
      count
    );
  }
}
`;
}

function createTextureReduceShader(): string {
  return `
${METRIC_PARTIAL_WGSL}

@group(0) @binding(0) var<storage, read> inputPartials: array<MetricPartial>;
@group(0) @binding(1) var<storage, read_write> outputPartials: array<MetricPartial>;

var<workgroup> partialSums: array<MetricPartial, ${WEBGPU_PSNR_TEXTURE_WORKGROUP_SIZE}>;

fn addU64(a: vec2<u32>, b: vec2<u32>) -> vec2<u32> {
  let lo = a.x + b.x;
  let carry = select(0u, 1u, lo < a.x);
  return vec2<u32>(lo, a.y + b.y + carry);
}

fn addPartial(a: MetricPartial, b: MetricPartial) -> MetricPartial {
  return MetricPartial(
    addU64(a.sumSquaredError, b.sumSquaredError),
    addU64(a.validPixelCount, b.validPixelCount),
    addU64(a.ssimScaledSum, b.ssimScaledSum),
    addU64(a.ssimWindowCount, b.ssimWindowCount)
  );
}

@compute @workgroup_size(${WEBGPU_PSNR_TEXTURE_WORKGROUP_SIZE})
fn main(
  @builtin(local_invocation_index) lane: u32,
  @builtin(workgroup_id) groupId: vec3<u32>,
  @builtin(num_workgroups) grid: vec3<u32>
) {
  let groupIndex = groupId.y * grid.x + groupId.x;
  let index = groupIndex * ${WEBGPU_PSNR_TEXTURE_WORKGROUP_SIZE}u + lane;
  var partial: MetricPartial;
  if (index < arrayLength(&inputPartials)) {
    partial = inputPartials[index];
  }

  partialSums[lane] = partial;
  for (var stride = ${WEBGPU_PSNR_TEXTURE_WORKGROUP_SIZE / 2}u; stride > 0u; stride /= 2u) {
    workgroupBarrier();
    if (lane < stride) {
      partialSums[lane] = addPartial(partialSums[lane], partialSums[lane + stride]);
    }
  }
  if (lane == 0u && groupIndex < arrayLength(&outputPartials)) {
    outputPartials[groupIndex] = partialSums[0];
  }
}
`;
}

function uint32PairToNumber(lo: number, hi: number, name: string): number {
  const value = hi * UINT32_PAIR_BASE + lo;
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Invalid WebGPU PSNR ${name}: reduced value exceeds JavaScript safe integer range`);
  }
  return value;
}

function requireNonNegativeSafeInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid WebGPU PSNR ${name}: expected a non-negative safe integer`);
  }
  return value;
}

function requirePositiveInteger(value: number, name: string): number {
  return requirePositiveInt(value, name, 'WebGPU PSNR texture');
}

function validateTextureRegion(
  texture: GPUTexture | undefined,
  origin: WebGpuPsnrTextureOrigin,
  width: number,
  height: number,
  name: string
): void {
  if (!Number.isInteger(origin.x) || origin.x < 0 || (texture && origin.x + width > texture.width)) {
    throw new Error(`Invalid WebGPU PSNR texture ${name}.x: expected an in-bounds integer offset`);
  }
  if (!Number.isInteger(origin.y) || origin.y < 0 || (texture && origin.y + height > texture.height)) {
    throw new Error(`Invalid WebGPU PSNR texture ${name}.y: expected an in-bounds integer offset`);
  }
}

function validateEvalRegion(
  evalOffset: WebGpuPsnrTextureOrigin,
  evalWidth: number,
  evalHeight: number,
  width: number,
  height: number
): void {
  if (!Number.isInteger(evalOffset.x) || evalOffset.x < 0 || evalOffset.x + evalWidth > width) {
    throw new Error('Invalid WebGPU PSNR texture evalOffset.x: expected an in-bounds integer offset');
  }
  if (!Number.isInteger(evalOffset.y) || evalOffset.y < 0 || evalOffset.y + evalHeight > height) {
    throw new Error('Invalid WebGPU PSNR texture evalOffset.y: expected an in-bounds integer offset');
  }
}
