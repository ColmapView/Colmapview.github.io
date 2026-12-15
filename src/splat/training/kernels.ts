import { sceneBudget } from '../../paging/policy';
import type { TrainingData, TrainingView } from './inputs';
import { trainingPhotoBytes } from './photoBudget';
import { CORE_FLOATS, GAUSSIAN_FLOATS, SH_FLOATS } from './seed';

export type KernelContext = {
  device: GPUDevice;
  createBuffer: GPUDevice['createBuffer'];
  destroyScratch: () => void;
  capacity: number;
  maxTiles: number;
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
const STRUCTURE_EVERY = 500;
const BLEND_PRUNE_FROM = 650;
const GRADIENT_WORDS = 16; // 12 signed low words, then four triples of signed carries
const PROJECTION_GROUP = 128;

export const COMMON = /* wgsl */ `
const DENSIFY_TO = ${DENSIFY_TO}u;
const DENSIFY_EVERY = ${DENSIFY_EVERY}u;
const RESET_EVERY = ${RESET_EVERY}u;
const STRUCTURE_EVERY = ${STRUCTURE_EVERY}u;
const BLEND_PRUNE_FROM = ${BLEND_PRUNE_FROM}u;
const PROJECTION_GROUP = ${PROJECTION_GROUP}u;

struct Frame { row0: vec4f, row1: vec4f, row2: vec4f, intrinsics: vec4f, width: u32, height: u32, capacity: u32, step: u32, steps: u32, phase: u32, extent: f32, count: u32 }
struct Gaussian {
  position: vec4f, scale: vec4f, rotation: vec4f, color: vec4f,
}
struct Bands {
  sh1: vec4f, sh2: vec4f, sh3: vec4f, sh4: vec4f, sh5: vec4f, sh6: vec4f, sh7: vec4f, sh8: vec4f,
}
struct Projected { center: vec4f, conic: vec4f, color: vec4f }
const GRADIENT_WORDS = ${GRADIENT_WORDS}u;
struct Gradient { values: array<atomic<i32>, GRADIENT_WORDS> }

// Triangular factor of the screen conic, used in both halves of the backward pass.
fn cholesky(q: vec3f) -> vec3f {
  let xx = sqrt(q.x);
  let yx = q.y / xx;
  return vec3f(xx, yx, sqrt(max(0.0, q.z - yx*yx)));
}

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
const FRAME_BYTES = 24 * 4;
const GRADIENT_BYTES = GRADIENT_WORDS * 4;
const MAX_GAUSSIANS = 1_850_000;
const STREAMING_BATCH_STEPS = 8;
export const MAX_BATCH_STEPS = 50;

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
  // SSIM derivatives are the largest per-pixel storage binding. The normal
  // decoder fits the WebGPU defaults; direct optimization can pass larger views.
  const bindingLimit = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize);
  if (photoBytes / 4 * 48 > bindingLimit || maxTiles * 64 * 32 > bindingLimit) {
    throw new Error('Training photos exceed this GPU’s raster buffer limit. Downsample them without cropping.');
  }
  // Reserve for the images' detail, not a fixed multiple of sparse points.
  // Tiny captures and runs ending before the first split need much less space.
  const requested = steps < DENSIFY_FROM + DENSIFY_EVERY ? count : count + 2 * pixels;
  // Budget both arrays together; raw optimization still reads back a full model.
  const bytes = Math.min(modelBudget(), bindingLimit);
  const capacity = Math.min(requested, Math.floor(bytes / GAUSSIAN_BYTES));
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
  return {
    device, capacity, maxTiles, createBuffer,
    destroyScratch() {
      for (const buffer of scratch) buffer.destroy();
      scratch.length = 0;
    },
    frame: createBuffer({
      label: 'Training frame', size: FRAME_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    }),
    params: device.createBuffer({ label: 'Training Gaussians', size: capacity * CORE_BYTES, usage }),
    bands: device.createBuffer({ label: 'Training SH2', size: capacity * SH_BYTES, usage }),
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

// Pack resident photos at their actual sizes. Only streamed steps need a
// largest-view slot each, since all queue writes precede the batch's submit.
function photoCache({ device, target, createBuffer }: KernelContext, views: TrainingView[], steps: number) {
  const budget = trainingPhotoBytes();
  let cached = steps > views.length ? views.length : 0;
  let bytes = 0;
  for (let i = 0; i < cached; i++) bytes += views[i].rgba.byteLength;
  const streaming = !cached || bytes > budget;
  const maxBatchSteps = streaming
    ? Math.min(steps, STREAMING_BATCH_STEPS, Math.max(1, Math.floor(budget / target.size)))
    : Math.min(steps, MAX_BATCH_STEPS);
  const scratch = streaming ? maxBatchSteps : 0;
  while (cached && bytes + scratch * target.size > budget) bytes -= views[--cached].rgba.byteLength;

  // COPY-only pages can exceed the storage binding limit. Keep each photo
  // contiguous even if the device's maximum buffer size requires several pages.
  const slots = cached + scratch;
  const pages = new Array<GPUBuffer>(slots);
  const offsets = new Uint32Array(slots);
  if (slots === 1) {
    pages[0] = target;
  } else {
    let start = 0;
    while (start < slots) {
      let end = start, size = 0;
      while (end < slots) {
        const length = end < cached ? views[end].rgba.byteLength : target.size;
        if (size + length > device.limits.maxBufferSize) break;
        offsets[end++] = size;
        size += length;
      }
      const page = createBuffer({
        label: 'Training photos', size, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
      });
      pages.fill(page, start, end);
      start = end;
    }
  }
  return { cached, maxBatchSteps, pages, offsets };
}

// writeBuffer snapshots the CPU input immediately. On the GPU timeline, the
// writes follow the previous submit and precede this one, so in-flight batches
// can share upload slots (unlike their independently mapped readbacks).
export function createFrameBatch(
  ctx: KernelContext, { views, extent }: TrainingData, steps: number, releasePhotos = false,
) {
  const { device, target } = ctx;
  const sampleView = createViewSampler(views.length);
  const { cached, maxBatchSteps, pages, offsets } = photoCache(ctx, views, steps);
  const released = releasePhotos ? new Uint8Array(0) : undefined;
  const frames = new ArrayBuffer(FRAME_BYTES * maxBatchSteps);
  const floats = new Float32Array(frames);
  const words = new Uint32Array(frames);
  const usage = GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
  const uniforms = ctx.createBuffer({ label: 'Frame batch', size: frames.byteLength, usage });
  let previousView = -1;

  function beginStep(encoder: GPUCommandEncoder, slot: number, step: number, count: Population) {
    const index = sampleView(step);
    const view = views[index];
    const { width, height, camera, rgba } = view;
    if (index !== previousView) {
      const source = index < cached ? index : cached + slot;
      const page = pages[source], offset = offsets[source];
      // The sampler visits every resident view exactly once in the first epoch.
      if (index >= cached || step <= views.length) {
        device.queue.writeBuffer(page, offset, rgba.buffer, rgba.byteOffset, rgba.byteLength);
        if (released && index < cached) view.rgba = released;
      }
      if (page !== target) encoder.copyBufferToBuffer(page, offset, target, 0, width * height * 4);
      previousView = index;
    }

    const base = slot * (FRAME_BYTES / 4);
    floats.set(camera, base);
    words[base + 16] = width;
    words[base + 17] = height;
    words[base + 18] = ctx.capacity;
    words[base + 19] = step;
    words[base + 20] = steps;
    // Rotate each view through all four pixel subsets, even for 4n views.
    words[base + 21] = (Math.floor((step - 1) / views.length) + index) & 3;
    floats[base + 22] = extent;
    // Keep the last word written by growth until that batch's statistics retire.
    const known = typeof count === 'number';
    if (known) words[base + 23] = count;
    encoder.copyBufferToBuffer(uniforms, slot * FRAME_BYTES, ctx.frame, 0, known ? FRAME_BYTES : FRAME_BYTES - 4);
    // The overflow flag in stats[2] is sticky across steps and batch boundaries.
    encoder.clearBuffer(ctx.stats, 0, 8);
    return view;
  }

  function submit(encoder: GPUCommandEncoder, length: number) {
    device.queue.writeBuffer(uniforms, 0, frames, 0, length * FRAME_BYTES);
    device.queue.submit([encoder.finish()]);
  }

  return { beginStep, submit, maxBatchSteps };
}
