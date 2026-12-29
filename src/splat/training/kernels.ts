import { hasMobileSceneBudget, sceneBudget } from '../../paging/policy';
import { WEBGPU_PORTABLE_DEFAULT_LIMITS } from '../core/webGpuSplatLimits';
import type { TrainingData, TrainingView } from './types';
import { MAX_GAUSSIANS, MOBILE_MAX_GAUSSIANS, modelMaxGaussians, trainingPhotoBytes } from './photoBudget';
export { modelMaxGaussians };
import { computeTrainingSchedule, type TrainingSchedule } from './schedule';
import { CORE_FLOATS, GAUSSIAN_FLOATS, SH_FLOATS, shFloatsForDegree, shVec4sForDegree, type TrainingShDegree } from './seed';
import { trainingSceneCenter } from './trainingPoints';
import { normalizeTrainingSettings, type TrainingSettings } from './settings';

export type KernelContext = {
  device: GPUDevice;
  createBuffer: GPUDevice['createBuffer'];
  destroyScratch: () => void;
  capacity: number;
  maxTiles: number;
  shDegree: TrainingShDegree;
  ssimWeight: number;
  batchViews: 1 | 2 | 4;
  viewCount: number;
  exposureCompensation: boolean;
  frame: GPUBuffer;
  params: GPUBuffer;
  bands: GPUBuffer;
  projected: GPUBuffer;
  gradients: GPUBuffer;
  target: GPUBuffer;
  photoBytes: number;
  stats: GPUBuffer;
  activeIds: GPUBuffer;
  activeDispatch: GPUBuffer;
  subgroupMinSize: number;
  subgroupMaxSize: number;
};

export const DENSIFY_FROM = 100;
export const DENSIFY_TO = 1600;
export const DENSIFY_EVERY = 100;
export const RESET_EVERY = 1200;
const GRADIENT_WORDS = 16; // 12 signed low words, then four triples of signed carries
const PROJECTION_GROUP = 128;

export function commonWgsl(shDegree: TrainingShDegree = 2): string {
  const shSlots = shVec4sForDegree(shDegree);
  return /* wgsl */ `
const DENSIFY_EVERY = ${DENSIFY_EVERY}u;
const PROJECTION_GROUP = ${PROJECTION_GROUP}u;
const SH_SLOTS = ${shSlots}u;

struct Frame {
  row0: vec4f, row1: vec4f, row2: vec4f, intrinsics: vec4f,
  width: u32, height: u32, capacity: u32, step: u32,
  steps: u32, phase: u32, extent: f32, count: u32,
  densifyFrom: u32, densifyTo: u32, resetEvery: u32, structureEvery: u32,
  blendPruneFrom: u32, sh1Start: u32, sh2Start: u32, maxShDegree: u32,
  lrScale: f32, densifyGradThresh: f32, ssimWeight: f32, growthBudget: u32,
  sceneCenter: vec4f, bgColor: vec4f,
  sh3Start: u32, viewIndex: u32, exposureEnabled: u32, exposureViewCount: u32,
}
struct Gaussian {
  position: vec4f, scale: vec4f, rotation: vec4f, color: vec4f,
}
// Packed RGB degree-1/2 (6 vec4s = 96 B) or degree-1/2/3 (12 vec4s = 192 B) SH coefficients.
alias Bands = array<vec4f, SH_SLOTS>;
// conic.xyz stores the subtraction-free Cholesky factor L of Q = L * L^T.
struct Projected { center: vec4f, conic: vec4f, color: vec4f }
const GRADIENT_WORDS = ${GRADIENT_WORDS}u;
struct Gradient { values: array<atomic<i32>, GRADIENT_WORDS> }

fn shortRamp(step: u32, steps: u32) -> f32 {
  let t = clamp((f32(step) / f32(steps) - 0.65) / 0.35, 0.0, 1.0);
  return 0.5 - 0.5 * cos(3.14159265359 * t);
}
`;
}

export const COMMON = commonWgsl(2);

export const CORE_BYTES = CORE_FLOATS * 4;
export const SH_BYTES = SH_FLOATS * 4;
export const GAUSSIAN_BYTES = GAUSSIAN_FLOATS * 4;

export function shBytesForDegree(shDegree: TrainingShDegree): number {
  return shFloatsForDegree(shDegree) * 4;
}

export function gaussianBytesForDegree(shDegree: TrainingShDegree): number {
  return CORE_BYTES + shBytesForDegree(shDegree);
}
// Only the loss, pixel count, overflow flag and live count come back to the CPU.
// The following three words are the GPU's dispatchWorkgroupsIndirect command.
export const STATS_BYTES = 16;
const DISPATCH_BYTES = 3 * 4;
export const FRAME_BYTES = 48 * 4;
export const FRAME_COUNT_OFFSET = 23 * 4;
const GRADIENT_BYTES = GRADIENT_WORDS * 4;
const STREAMING_BATCH_STEPS = 8;
const MOBILE_MAX_BATCH_STEPS = 8;
const WEBGPU_PORTABLE_MAX_STORAGE_BUFFERS = 8;
export const MAX_BATCH_STEPS = 50;

export type BufferSlice = {
  buffer: GPUBuffer;
  offset: number;
};

export type DynamicBindingSpec = {
  binding: number;
  buffer: GPUBuffer;
  type: GPUBufferBindingType;
  dynamic?: boolean;
  size?: number;
};

export function createDynamicPipeline(
  device: GPUDevice,
  label: string,
  module: GPUShaderModule,
  entryPoint: string,
  bindings: readonly DynamicBindingSpec[],
  constants?: Record<string, number>,
): Promise<GPUComputePipeline> {
  const layout = device.createPipelineLayout({
    label,
    bindGroupLayouts: [device.createBindGroupLayout({
      label,
      entries: bindings.map(({ binding, type, dynamic }) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type, hasDynamicOffset: Boolean(dynamic) },
      })),
    })],
  });
  return device.createComputePipelineAsync({
    label, layout, compute: { module, entryPoint, ...(constants ? { constants } : {}) },
  });
}

export function createFrameBindGroupCache(
  device: GPUDevice,
  pipeline: GPUComputePipeline,
  bindings: readonly DynamicBindingSpec[],
  label?: string,
) {
  const layout = pipeline.getBindGroupLayout(0);
  const byFrame = new WeakMap<GPUBuffer, GPUBindGroup>();
  const byPair = new WeakMap<GPUBuffer, WeakMap<GPUBuffer, GPUBindGroup>>();
  const frameIndex = bindings.findIndex(b => b.type === 'uniform' && b.dynamic);
  const photoIndex = bindings.findIndex(b => b.dynamic && b.type !== 'uniform');
  const frameBinding = frameIndex >= 0 ? bindings[frameIndex] : undefined;
  const photoBinding = photoIndex >= 0 ? bindings[photoIndex] : undefined;

  function build(frameBuffer: GPUBuffer, photoBuffer?: GPUBuffer): GPUBindGroup {
    return device.createBindGroup({
      label, layout,
      entries: bindings.map(b => {
        const buffer = b === frameBinding ? frameBuffer
          : (photoBuffer && b === photoBinding) ? photoBuffer : b.buffer;
        const resource: GPUBufferBinding = b.size !== undefined ? { buffer, offset: 0, size: b.size } : { buffer };
        return { binding: b.binding, resource };
      }),
    });
  }

  return {
    get(frameBuffer: GPUBuffer, photoBuffer?: GPUBuffer): GPUBindGroup {
      if (photoIndex < 0 || !photoBuffer) {
        const key = frameIndex >= 0 ? frameBuffer : bindings[0].buffer;
        let group = byFrame.get(key);
        if (!group) {
          group = build(frameBuffer);
          byFrame.set(key, group);
        }
        return group;
      }
      let inner = byPair.get(frameBuffer);
      if (!inner) {
        inner = new WeakMap();
        byPair.set(frameBuffer, inner);
      }
      let group = inner.get(photoBuffer);
      if (!group) {
        group = build(frameBuffer, photoBuffer);
        inner.set(photoBuffer, group);
      }
      return group;
    },
  };
}

export async function createComputeKernel(
  device: GPUDevice,
  module: GPUShaderModule,
  entryPoint: string,
  bindings: readonly DynamicBindingSpec[],
  defaultFrame: GPUBuffer,
  constants?: Record<string, number>,
  label = entryPoint,
): Promise<(pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => void> {
  const hasDynamicUniform = bindings.some(b => b.type === 'uniform' && b.dynamic);
  const pipeline = hasDynamicUniform
    ? await createDynamicPipeline(device, label, module, entryPoint, bindings, constants)
    : await device.createComputePipelineAsync({
      label, layout: 'auto', compute: { module, entryPoint, ...(constants ? { constants } : {}) },
    });
  const cache = hasDynamicUniform ? createFrameBindGroupCache(device, pipeline, bindings, label) : undefined;
  const staticGroup = !hasDynamicUniform ? device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: bindings.map(b => ({ binding: b.binding, resource: { buffer: b.buffer } })),
  }) : undefined;
  return (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => {
    pass.setPipeline(pipeline);
    if (cache) {
      pass.setBindGroup(0, cache.get(frameSlice?.buffer ?? defaultFrame), [frameSlice?.offset ?? 0]);
    } else {
      pass.setBindGroup(0, staticGroup!);
    }
  };
}

// Use direct dispatch except while a population change is still in flight.
export type Population = number | GPUBuffer;

export function dispatchGaussians(pass: GPUComputePassEncoder, count: Population) {
  if (typeof count === 'number') pass.dispatchWorkgroups(Math.ceil(count / PROJECTION_GROUP));
  else pass.dispatchWorkgroupsIndirect(count, STATS_BYTES);
}

// WebGPU defaults to 128 MiB per storage binding even on much larger adapters.
// Request only the model/photo sizes the trainer can use. Both parameter arrays
// together account for about a quarter of per-splat storage with a live preview.
function modelBudget() {
  if (hasMobileSceneBudget()) {
    return MOBILE_MAX_GAUSSIANS * GAUSSIAN_BYTES;
  }
  return Math.min(MAX_GAUSSIANS * GAUSSIAN_BYTES, 4 * sceneBudget().cacheBytes);
}

export function trainingDeviceDescriptor(limits: GPUSupportedLimits): GPUDeviceDescriptor {
  const bytes = modelBudget();
  const requiredLimits: Record<string, number> = {};
  const wantedBuffer = Math.min(limits.maxBufferSize, Math.max(trainingPhotoBytes(), bytes));
  if (wantedBuffer > WEBGPU_PORTABLE_DEFAULT_LIMITS.maxBufferSize) {
    requiredLimits.maxBufferSize = wantedBuffer;
  }
  const wantedStorage = Math.min(limits.maxStorageBufferBindingSize, bytes);
  if (wantedStorage > WEBGPU_PORTABLE_DEFAULT_LIMITS.maxStorageBufferBindingSize) {
    requiredLimits.maxStorageBufferBindingSize = wantedStorage;
  }
  if (
    !hasMobileSceneBudget()
    && typeof limits.maxStorageBuffersPerShaderStage === 'number'
    && limits.maxStorageBuffersPerShaderStage >= 10
    && limits.maxStorageBuffersPerShaderStage > WEBGPU_PORTABLE_MAX_STORAGE_BUFFERS
  ) {
    requiredLimits.maxStorageBuffersPerShaderStage = Math.min(limits.maxStorageBuffersPerShaderStage, 12);
  }
  return Object.keys(requiredLimits).length > 0 ? { requiredLimits } : {};
}

export function createKernelContext(
  device: GPUDevice,
  count: number,
  views: TrainingView[],
  steps = DENSIFY_TO,
  settings?: Partial<TrainingSettings>,
  adapterInfo?: GPUAdapterInfo,
): KernelContext {
  if (!Number.isInteger(count) || count < 1 || !views.length) {
    throw new Error('Training requires a sparse point cloud and registered photos.');
  }
  let maxTiles = 0;
  let photoBytes = 0;
  let pixels = 0;
  for (const { width, height, rgba } of views) {
    // Each sampled ray contributes at most 2^21 fixed units after rounding.
    // Keep |sum| strictly below 511.5 * 2^32 so a signed low word never
    // needs a carry of 512. This also bounds the 4096-unit progress sum.
    if (Math.ceil(width / 2) * Math.ceil(height / 2) >= 511.5 * 2048) {
      throw new Error('Training photos exceed the gradient range. Downsample them without cropping.');
    }
    maxTiles = Math.max(maxTiles, Math.ceil(width / 16) * Math.ceil(height / 16));
    photoBytes = Math.max(photoBytes, rgba.byteLength);
    pixels += width * height;
  }
  // Reserve for the images' detail, not a fixed multiple of sparse points.
  // Tiny captures and runs ending before the first split need much less space.
  const normalized = normalizeTrainingSettings(settings ? { ...settings, steps } : { steps });
  const schedule = computeTrainingSchedule(steps, normalized);
  const bindingLimit = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize);
  if (maxTiles * 64 * 96 > bindingLimit) {
    throw new Error('Training photos exceed this GPU’s raster buffer limit. Downsample them without cropping.');
  }
  const requested = Math.min(steps, schedule.densifyTo) < schedule.densifyFrom + schedule.densifyEvery
    ? count
    : count + 2 * pixels;
  const maxAllowed = normalized.maxGaussians > 0 ? Math.min(MAX_GAUSSIANS, normalized.maxGaussians) : MAX_GAUSSIANS;
  const rowBytes = gaussianBytesForDegree(normalized.shDegree);
  const shBytes = shBytesForDegree(normalized.shDegree);
  // Budget both arrays together; raw optimization still reads back a full model.
  const bytes = Math.min(modelBudget(), bindingLimit);
  const capacity = Math.min(requested, maxAllowed, Math.floor(bytes / rowBytes));
  if (count > capacity) throw new Error(`This GPU can train at most ${capacity} Gaussians. Reduce the initial point cloud.`);
  const maxStoragePerStage = device.limits?.maxStorageBuffersPerShaderStage ?? 8;
  const canBatch = maxStoragePerStage >= 10 && capacity * shBytes <= bindingLimit;
  const reqBatch = normalized.batchViews ?? 0;
  let batchViews: 1 | 2 | 4 = 1;
  if (canBatch) {
    if (reqBatch === 0) {
      // Auto resolves to B=1: after Wave 6 fused kernels, view passes dominate runtime,
      // so B=1 delivers more Adam steps per second than B=4 on desktop WebGPU.
      batchViews = 1;
    } else if (reqBatch > 1 && views.length >= reqBatch) {
      batchViews = reqBatch;
    }
  }
  // The model alone survives optimization long enough for a final GPU pack.
  // All other kernel allocations can go before the viewer takes the device.
  const scratch: GPUBuffer[] = [];
  function createBuffer(descriptor: GPUBufferDescriptor) {
    const buffer = device.createBuffer(descriptor);
    scratch.push(buffer);
    return buffer;
  }
  const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
  const storage = (label: string, size: number) => createBuffer({ label, size, usage });
  const bandsBytes = normalized.shDegree === 0 ? SH_BYTES : capacity * shBytes;
  // Multi-view runs that span more than one epoch use the batched photoCache path,
  // so ctx.target is never bound directly; keep a tiny 64 B placeholder instead.
  const info = adapterInfo ?? (device as GPUDevice & { adapterInfo?: GPUAdapterInfo }).adapterInfo;
  const subgroupMinSize = typeof info?.subgroupMinSize === 'number' ? info.subgroupMinSize : 0;
  const subgroupMaxSize = typeof info?.subgroupMaxSize === 'number' ? info.subgroupMaxSize : 0;
  const activeIdsCapacity = Math.ceil(capacity / PROJECTION_GROUP) * PROJECTION_GROUP;
  const batchedMultiView = views.length > 1 && steps * batchViews > views.length;
  const exposureCompensation = normalized.exposureCompensation === true && views.length >= 8 && steps >= 500;
  return {
    device, capacity, maxTiles, shDegree: normalized.shDegree, ssimWeight: schedule.ssimWeight, batchViews, photoBytes, createBuffer,
    viewCount: views.length,
    exposureCompensation,
    subgroupMinSize,
    subgroupMaxSize,
    destroyScratch() {
      for (const buffer of scratch) buffer.destroy();
      scratch.length = 0;
    },
    frame: createBuffer({
      label: 'Training frame', size: FRAME_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    }),
    params: device.createBuffer({ label: 'Training Gaussians', size: capacity * CORE_BYTES, usage }),
    bands: device.createBuffer({
      label: normalized.shDegree === 0 ? 'Training SH (unused)' : normalized.shDegree === 3 ? 'Training SH3' : 'Training SH2',
      size: bandsBytes,
      usage,
    }),
    projected: storage('Projected Gaussians', capacity * 48),
    gradients: storage('Screen gradients', capacity * GRADIENT_BYTES),
    target: storage(batchedMultiView ? 'Training target (unused)' : 'Training target', batchedMultiView ? 64 : photoBytes),
    stats: createBuffer({
      label: 'Training statistics and live dispatch', size: STATS_BYTES + DISPATCH_BYTES,
      usage: usage | GPUBufferUsage.INDIRECT,
    }),
    activeIds: createBuffer({
      label: 'Active projected Gaussian indices',
      size: activeIdsCapacity * 4,
      usage: GPUBufferUsage.STORAGE,
    }),
    activeDispatch: createBuffer({
      label: 'Active projected Gaussian indirect dispatch',
      size: 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST,
    }),
  };
}

// Shuffle without replacement, reproducibly, without mutating the caller's view order.
function createViewSampler(length: number) {
  const order = Uint32Array.from({ length }, (_, i) => i);
  let state = 42;
  return (step: number) => {
    const cursor = (step - 1) % length;
    if (cursor === 0) {
      for (let i = length - 1; i > 0; i--) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const j = Math.floor(state * (i + 1) / 0x1_0000_0000);
        const value = order[i];
        order[i] = order[j];
        order[j] = value;
      }
    }
    return order[cursor];
  };
}

function alignUp(value: number, alignment: number) {
  return Math.ceil(value / alignment) * alignment;
}

// Pack resident photos at 256 B aligned offsets inside STORAGE-capable pages
// so the batched training path binds them directly without per-step copies.
function photoCache({ device, target, photoBytes, createBuffer, batchViews }: KernelContext, views: TrainingView[], steps: number) {
  const budget = trainingPhotoBytes();
  const bindingLimit = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize);
  const storageAlign = Math.max(256, device.limits.minStorageBufferOffsetAlignment);
  let cached = steps * batchViews > views.length ? views.length : 0;
  let bytes = 0;
  for (let i = 0; i < cached; i++) bytes += alignUp(views[i].rgba.byteLength, storageAlign);
  const streaming = !cached || bytes > budget;
  const alignedTarget = alignUp(photoBytes, storageAlign);
  const batchCap = hasMobileSceneBudget() ? MOBILE_MAX_BATCH_STEPS : MAX_BATCH_STEPS;
  const maxBatchSteps = Math.max(1, Math.floor(
    (streaming
      ? Math.min(steps * batchViews, STREAMING_BATCH_STEPS, Math.max(1, Math.floor(budget / alignedTarget)))
      : Math.min(steps * batchViews, batchCap)) / batchViews,
  ));
  const scratch = streaming ? maxBatchSteps * batchViews : 0;
  while (cached && bytes + scratch * alignedTarget > budget) {
    bytes -= alignUp(views[--cached].rgba.byteLength, storageAlign);
  }

  const slots = cached + scratch;
  const pages = new Array<GPUBuffer>(slots);
  const offsets = new Uint32Array(slots);
  if (slots === 1 && target.size >= photoBytes) {
    pages[0] = target;
  } else {
    let start = 0;
    while (start < slots) {
      let end = start, cursor = 0;
      while (end < slots) {
        const length = end < cached ? views[end].rgba.byteLength : photoBytes;
        const offset = alignUp(cursor, storageAlign);
        // Reserve photoBytes from the final offset so dynamic bindings of size photoBytes stay in bounds.
        if (offset + Math.max(length, photoBytes) > bindingLimit) break;
        offsets[end++] = offset;
        cursor = offset + length;
      }
      const lastLength = end - 1 < cached ? views[end - 1].rgba.byteLength : photoBytes;
      const pageSize = offsets[end - 1] + Math.max(lastLength, photoBytes);
      const page = createBuffer({
        label: 'Training photos', size: pageSize,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
      });
      pages.fill(page, start, end);
      start = end;
    }
  }
  return { cached, maxBatchSteps, pages, offsets };
}

export type BatchedStepFrame = TrainingView & {
  frame: BufferSlice;
  photo: BufferSlice;
};

function wangHashU32(x: number): number {
  let h = x >>> 0;
  h = ((h ^ 61) ^ (h >>> 16)) >>> 0;
  h = Math.imul(h, 9) >>> 0;
  h = (h ^ (h >>> 4)) >>> 0;
  h = Math.imul(h, 0x27d4eb2d) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return h;
}

export type FrameBatchOptions = {
  readonly bgColorOverride?: readonly [number, number, number];
  readonly initialCount?: number;
};

// writeBuffer snapshots the CPU input immediately. On the GPU timeline, the
// writes follow the previous submit and precede this one, so in-flight batches
// can share upload slots (unlike their independently mapped readbacks).
export function createFrameBatch(
  ctx: KernelContext,
  { views, extent, seeds }: TrainingData,
  steps: number,
  releasePhotos = false,
  schedule: TrainingSchedule = computeTrainingSchedule(steps),
  options?: FrameBatchOptions,
) {
  const { device, target } = ctx;
  const initialCount = options?.initialCount ?? Math.floor(seeds.length / 6);
  const hasMultiViewCenter = views.length > 1;
  const sceneCenter = hasMultiViewCenter ? trainingSceneCenter(views) : ([0, 0, 0] as const);
  const randomBg = hasMultiViewCenter && steps >= 200;
  const bgOverride = options?.bgColorOverride;
  const avgViewPixels = views.reduce((sum, v) => sum + v.width * v.height, 0) / Math.max(1, views.length);
  const viewMul = Math.min(steps >= 5000 ? 4.8 : 3.4, 0.35 + 0.34 * Math.sqrt(views.length));
  const targetCap = Math.min(
    ctx.capacity,
    Math.max(initialCount, initialCount + Math.round(avgViewPixels * viewMul)),
  );
  const sampleView = createViewSampler(views.length);
  const { cached, maxBatchSteps, pages, offsets } = photoCache(ctx, views, steps);
  const frameStride = Math.max(256, device.limits.minUniformBufferOffsetAlignment);
  const released = releasePhotos ? new Uint8Array(0) : undefined;
  const batchViews = ctx.batchViews;
  const frames = new ArrayBuffer(frameStride * maxBatchSteps * batchViews);
  const floats = new Float32Array(frames);
  const words = new Uint32Array(frames);
  const usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
  const uniforms = ctx.createBuffer({ label: 'Frame batch', size: frames.byteLength, usage });
  let previousView = -1;
  let activePhoto: BufferSlice = { buffer: target, offset: 0 };

  function beginStep(encoder: GPUCommandEncoder, slot: number, step: number, count: Population): TrainingView;
  function beginStep(encoder: GPUCommandEncoder, slot: number, step: number, count: Population, batched: true): BatchedStepFrame;
  function beginStep(encoder: GPUCommandEncoder, slot: number, step: number, count: Population, batched = false): TrainingView | BatchedStepFrame {
    return encodeStep(encoder, slot, step, (step - 1) * batchViews + 1, 1.0, count, batched);
  }

  function beginMicroStep(
    encoder: GPUCommandEncoder,
    slot: number,
    optStep: number,
    microIdx: number,
    microCount: number,
    count: Population,
  ): BatchedStepFrame {
    return encodeStep(encoder, slot, optStep, (optStep - 1) * microCount + microIdx + 1, 1 / microCount, count, true) as BatchedStepFrame;
  }

  function encodeStep(
    encoder: GPUCommandEncoder,
    slot: number,
    step: number,
    sampleTick: number,
    batchWeight: number,
    count: Population,
    batched: boolean,
  ): TrainingView | BatchedStepFrame {
    if (!batched && target.size < ctx.photoBytes) {
      throw new Error('Non-batched beginStep requires a full-size target buffer.');
    }
    const index = sampleView(sampleTick);
    const view = views[index];
    const { width, height, camera, rgba } = view;
    const isResident = index < cached;
    if (index !== previousView || !batched || !isResident) {
      const source = isResident ? index : cached + slot;
      const page = pages[source], offset = offsets[source];
      // Resident views are uploaded once in epoch 1; streaming views always write their own batch slot
      // so later writeBuffer() calls in the same batch cannot clobber an earlier slot's photo.
      if (!isResident || (index !== previousView && sampleTick <= views.length)) {
        device.queue.writeBuffer(page, offset, rgba.buffer, rgba.byteOffset, rgba.byteLength);
        if (released && isResident) view.rgba = released;
      }
      if (!batched && page !== target && (!isResident || index !== previousView)) {
        encoder.copyBufferToBuffer(page, offset, target, 0, width * height * 4);
      }
      activePhoto = { buffer: page, offset };
      previousView = index;
    }

    const frameOffset = slot * frameStride;
    const base = frameOffset / 4;
    floats.set(camera, base);
    words[base + 16] = width;
    words[base + 17] = height;
    words[base + 18] = ctx.capacity;
    words[base + 19] = step;
    words[base + 20] = steps;
    floats[base + 22] = extent;
    words[base + 24] = schedule.densifyFrom;
    words[base + 25] = schedule.densifyTo;
    words[base + 26] = schedule.resetEvery;
    words[base + 27] = schedule.structureEvery;
    words[base + 28] = schedule.blendPruneFrom;
    words[base + 29] = schedule.sh1Start;
    words[base + 30] = schedule.sh2Start;
    words[base + 31] = schedule.shDegree;
    floats[base + 32] = schedule.effectiveLrScale;
    floats[base + 33] = schedule.densifyGradThreshold;
    floats[base + 34] = schedule.ssimWeight;
    let growthBudget = 0;
    if (ctx.capacity > 4096 && schedule.densifyTo > schedule.densifyFrom
        && step > schedule.densifyFrom && step <= schedule.densifyTo) {
      const totalTicks = Math.max(1, Math.floor((schedule.densifyTo - schedule.densifyFrom) / schedule.densifyEvery));
      const tick = Math.min(totalTicks, Math.max(1, Math.ceil((step - schedule.densifyFrom) / schedule.densifyEvery)));
      const frac = tick / totalTicks;
      const concave = 1 - (1 - frac) * (1 - frac);
      const rampFrac = 0.5 * frac + 0.5 * concave;
      growthBudget = Math.min(ctx.capacity, Math.max(initialCount, Math.round(initialCount + (targetCap - initialCount) * rampFrac)));
    }
    words[base + 35] = growthBudget;
    floats[base + 36] = sceneCenter[0];
    floats[base + 37] = sceneCenter[1];
    floats[base + 38] = sceneCenter[2];
    floats[base + 39] = hasMultiViewCenter ? 1.0 : 0.0;
    if (bgOverride) {
      floats[base + 40] = bgOverride[0];
      floats[base + 41] = bgOverride[1];
      floats[base + 42] = bgOverride[2];
    } else if (randomBg && step <= Math.max(schedule.densifyTo, Math.floor(steps * 0.80))) {
      floats[base + 40] = wangHashU32(step * 3 + 1) / 4294967296;
      floats[base + 41] = wangHashU32(step * 3 + 2) / 4294967296;
      floats[base + 42] = wangHashU32(step * 3 + 3) / 4294967296;
    } else {
      floats[base + 40] = 0.0;
      floats[base + 41] = 0.0;
      floats[base + 42] = 0.0;
    }
    floats[base + 43] = batchWeight;
    const exposureWarmup = Math.min(400, Math.round(steps * 0.15));
    words[base + 44] = schedule.sh3Start;
    words[base + 45] = index;
    words[base + 46] = ctx.exposureCompensation && step > exposureWarmup ? 1 : 0;
    words[base + 47] = views.length;
    // Keep word 23 (count) written by growth until that batch's statistics retire.
    const known = typeof count === 'number';
    if (known) {
      words[base + 23] = count;
      if (!batched) encoder.copyBufferToBuffer(uniforms, frameOffset, ctx.frame, 0, FRAME_BYTES);
    } else {
      encoder.copyBufferToBuffer(uniforms, frameOffset, ctx.frame, 0, FRAME_COUNT_OFFSET);
      encoder.copyBufferToBuffer(
        uniforms, frameOffset + FRAME_COUNT_OFFSET + 4,
        ctx.frame, FRAME_COUNT_OFFSET + 4,
        FRAME_BYTES - FRAME_COUNT_OFFSET - 4,
      );
    }
    if (!batched) {
      // The overflow flag in stats[2] is sticky across steps and batch boundaries.
      encoder.clearBuffer(ctx.stats, 0, 8);
      return view;
    }
    const frameSlice: BufferSlice = known ? { buffer: uniforms, offset: frameOffset } : { buffer: ctx.frame, offset: 0 };
    return { ...view, frame: frameSlice, photo: activePhoto };
  }

  function flushUniforms(length: number) {
    device.queue.writeBuffer(uniforms, 0, frames, 0, length * frameStride);
  }

  function submitCommands(commands: GPUCommandBuffer, length: number) {
    flushUniforms(length);
    device.queue.submit([commands]);
  }

  function submit(encoder: GPUCommandEncoder, length: number) {
    submitCommands(encoder.finish(), length);
  }

  return { beginStep, beginMicroStep, submit, submitCommands, flushUniforms, maxBatchSteps };
}
