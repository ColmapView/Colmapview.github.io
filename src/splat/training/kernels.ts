import { sceneBudget } from '../../paging/policy';
import type { TrainingData, TrainingView } from './types';
import { trainingPhotoBytes } from './photoBudget';
import { computeTrainingSchedule, type TrainingSchedule } from './schedule';
import { CORE_FLOATS, GAUSSIAN_FLOATS, SH_FLOATS } from './seed';
import { normalizeTrainingSettings, type TrainingSettings } from './settings';

export type KernelContext = {
  device: GPUDevice;
  createBuffer: GPUDevice['createBuffer'];
  destroyScratch: () => void;
  capacity: number;
  maxTiles: number;
  shDegree: 0 | 1 | 2;
  ssimWeight: number;
  frame: GPUBuffer;
  params: GPUBuffer;
  bands: GPUBuffer;
  projected: GPUBuffer;
  gradients: GPUBuffer;
  target: GPUBuffer;
  stats: GPUBuffer;
};

export const DENSIFY_FROM = 100;
export const DENSIFY_TO = 1600;
export const DENSIFY_EVERY = 100;
export const RESET_EVERY = 1200;
const GRADIENT_WORDS = 16; // 12 signed low words, then four triples of signed carries
const PROJECTION_GROUP = 128;

export const COMMON = /* wgsl */ `
const DENSIFY_EVERY = ${DENSIFY_EVERY}u;
const PROJECTION_GROUP = ${PROJECTION_GROUP}u;

struct Frame {
  row0: vec4f, row1: vec4f, row2: vec4f, intrinsics: vec4f,
  width: u32, height: u32, capacity: u32, step: u32,
  steps: u32, phase: u32, extent: f32, count: u32,
  densifyFrom: u32, densifyTo: u32, resetEvery: u32, structureEvery: u32,
  blendPruneFrom: u32, sh1Start: u32, sh2Start: u32, maxShDegree: u32,
  lrScale: f32, densifyGradThresh: f32, ssimWeight: f32, _pad0: f32,
}
struct Gaussian {
  position: vec4f, scale: vec4f, rotation: vec4f, color: vec4f,
}
// Eight RGB degree-1/2 SH coefficients packed tightly into six vec4s (96 B).
alias Bands = array<vec4f, 6>;
// conic.xyz stores the subtraction-free Cholesky factor L of Q = L * L^T.
struct Projected { center: vec4f, conic: vec4f, color: vec4f }
const GRADIENT_WORDS = ${GRADIENT_WORDS}u;
struct Gradient { values: array<atomic<i32>, GRADIENT_WORDS> }

fn shortRamp(step: u32, steps: u32) -> f32 {
  let t = max(0.0, (f32(step) / f32(steps) - 0.73) / 0.27);
  return 0.5 - 0.5 * cos(3.14159265359 * t);
}
`;

export const CORE_BYTES = CORE_FLOATS * 4;
export const SH_BYTES = SH_FLOATS * 4;
export const GAUSSIAN_BYTES = GAUSSIAN_FLOATS * 4;
// Only the loss, pixel count, overflow flag and live count come back to the CPU.
// The following three words are the GPU's dispatchWorkgroupsIndirect command.
export const STATS_BYTES = 16;
const DISPATCH_BYTES = 3 * 4;
export const FRAME_BYTES = 36 * 4;
export const FRAME_COUNT_OFFSET = 23 * 4;
const GRADIENT_BYTES = GRADIENT_WORDS * 4;
const MAX_GAUSSIANS = 1_850_000;
const STREAMING_BATCH_STEPS = 8;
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
  return Math.min(MAX_GAUSSIANS * GAUSSIAN_BYTES, 4 * sceneBudget().cacheBytes);
}

export function trainingDeviceDescriptor(limits: GPUSupportedLimits): GPUDeviceDescriptor {
  const bytes = modelBudget();
  return {
    requiredLimits: {
      maxBufferSize: Math.min(limits.maxBufferSize, Math.max(trainingPhotoBytes(), bytes)),
      maxStorageBufferBindingSize: Math.min(limits.maxStorageBufferBindingSize, bytes),
    },
  };
}

export function createKernelContext(
  device: GPUDevice,
  count: number,
  views: TrainingView[],
  steps = DENSIFY_TO,
  settings?: Partial<TrainingSettings>,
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
  // SSIM derivatives are the largest per-pixel storage binding. The normal
  // decoder fits the WebGPU defaults; direct optimization can pass larger views.
  const bindingLimit = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize);
  if ((schedule.ssimWeight > 0 && photoBytes / 4 * 36 > bindingLimit) || maxTiles * 64 * 32 > bindingLimit) {
    throw new Error('Training photos exceed this GPU’s raster buffer limit. Downsample them without cropping.');
  }
  const requested = Math.min(steps, schedule.densifyTo) < schedule.densifyFrom + schedule.densifyEvery
    ? count
    : count + 2 * pixels;
  const maxAllowed = normalized.maxGaussians > 0 ? Math.min(MAX_GAUSSIANS, normalized.maxGaussians) : MAX_GAUSSIANS;
  // Budget both arrays together; raw optimization still reads back a full model.
  const bytes = Math.min(modelBudget(), bindingLimit);
  const capacity = Math.min(requested, maxAllowed, Math.floor(bytes / GAUSSIAN_BYTES));
  if (count > capacity) throw new Error(`This GPU can train at most ${capacity} Gaussians. Reduce the initial point cloud.`);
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
  const bandsBytes = normalized.shDegree === 0 ? SH_BYTES : capacity * SH_BYTES;
  return {
    device, capacity, maxTiles, shDegree: normalized.shDegree, ssimWeight: schedule.ssimWeight, createBuffer,
    destroyScratch() {
      for (const buffer of scratch) buffer.destroy();
      scratch.length = 0;
    },
    frame: createBuffer({
      label: 'Training frame', size: FRAME_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    }),
    params: device.createBuffer({ label: 'Training Gaussians', size: capacity * CORE_BYTES, usage }),
    bands: device.createBuffer({
      label: normalized.shDegree === 0 ? 'Training SH (unused)' : 'Training SH2',
      size: bandsBytes,
      usage,
    }),
    projected: storage('Projected Gaussians', capacity * 48),
    gradients: storage('Screen gradients', capacity * GRADIENT_BYTES),
    target: storage('Training target', photoBytes),
    stats: createBuffer({
      label: 'Training statistics and live dispatch', size: STATS_BYTES + DISPATCH_BYTES,
      usage: usage | GPUBufferUsage.INDIRECT,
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
function photoCache({ device, target, createBuffer }: KernelContext, views: TrainingView[], steps: number) {
  const budget = trainingPhotoBytes();
  const bindingLimit = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize);
  const storageAlign = Math.max(256, device.limits.minStorageBufferOffsetAlignment);
  let cached = steps > views.length ? views.length : 0;
  let bytes = 0;
  for (let i = 0; i < cached; i++) bytes += alignUp(views[i].rgba.byteLength, storageAlign);
  const streaming = !cached || bytes > budget;
  const alignedTarget = alignUp(target.size, storageAlign);
  const maxBatchSteps = streaming
    ? Math.min(steps, STREAMING_BATCH_STEPS, Math.max(1, Math.floor(budget / alignedTarget)))
    : Math.min(steps, MAX_BATCH_STEPS);
  const scratch = streaming ? maxBatchSteps : 0;
  while (cached && bytes + scratch * alignedTarget > budget) {
    bytes -= alignUp(views[--cached].rgba.byteLength, storageAlign);
  }

  const slots = cached + scratch;
  const pages = new Array<GPUBuffer>(slots);
  const offsets = new Uint32Array(slots);
  if (slots === 1) {
    pages[0] = target;
  } else {
    let start = 0;
    while (start < slots) {
      let end = start, cursor = 0;
      while (end < slots) {
        const length = end < cached ? views[end].rgba.byteLength : target.size;
        const offset = alignUp(cursor, storageAlign);
        // Reserve target.size from the final offset so dynamic bindings of size target.size stay in bounds.
        if (offset + Math.max(length, target.size) > bindingLimit) break;
        offsets[end++] = offset;
        cursor = offset + length;
      }
      const lastLength = end - 1 < cached ? views[end - 1].rgba.byteLength : target.size;
      const pageSize = offsets[end - 1] + Math.max(lastLength, target.size);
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

// writeBuffer snapshots the CPU input immediately. On the GPU timeline, the
// writes follow the previous submit and precede this one, so in-flight batches
// can share upload slots (unlike their independently mapped readbacks).
export function createFrameBatch(
  ctx: KernelContext,
  { views, extent }: TrainingData,
  steps: number,
  releasePhotos = false,
  schedule: TrainingSchedule = computeTrainingSchedule(steps),
) {
  const { device, target } = ctx;
  const sampleView = createViewSampler(views.length);
  const { cached, maxBatchSteps, pages, offsets } = photoCache(ctx, views, steps);
  const frameStride = Math.max(256, device.limits.minUniformBufferOffsetAlignment);
  const released = releasePhotos ? new Uint8Array(0) : undefined;
  const frames = new ArrayBuffer(frameStride * maxBatchSteps);
  const floats = new Float32Array(frames);
  const words = new Uint32Array(frames);
  const usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
  const uniforms = ctx.createBuffer({ label: 'Frame batch', size: frames.byteLength, usage });
  let previousView = -1;
  let activePhoto: BufferSlice = { buffer: target, offset: 0 };

  function beginStep(encoder: GPUCommandEncoder, slot: number, step: number, count: Population): TrainingView;
  function beginStep(encoder: GPUCommandEncoder, slot: number, step: number, count: Population, batched: true): BatchedStepFrame;
  function beginStep(encoder: GPUCommandEncoder, slot: number, step: number, count: Population, batched = false): TrainingView | BatchedStepFrame {
    const index = sampleView(step);
    const view = views[index];
    const { width, height, camera, rgba } = view;
    const isResident = index < cached;
    if (index !== previousView || !batched || !isResident) {
      const source = isResident ? index : cached + slot;
      const page = pages[source], offset = offsets[source];
      // Resident views are uploaded once in epoch 1; streaming views always write their own batch slot
      // so later writeBuffer() calls in the same batch cannot clobber an earlier slot's photo.
      if (!isResident || (index !== previousView && step <= views.length)) {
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
    // Rotate each view through all four pixel subsets, even for 4n views.
    words[base + 21] = (Math.floor((step - 1) / views.length) + index) & 3;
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
    floats[base + 35] = 0;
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

  function submit(encoder: GPUCommandEncoder, length: number) {
    device.queue.writeBuffer(uniforms, 0, frames, 0, length * frameStride);
    device.queue.submit([encoder.finish()]);
  }

  return { beginStep, submit, maxBatchSteps };
}
