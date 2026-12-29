import {
  type BufferSlice, COMMON, createDynamicPipeline, createFrameBindGroupCache,
  dispatchGaussians, FRAME_BYTES, type KernelContext, type Population,
} from './kernels';
import commonProjection from './commonProjection.wgsl?raw';
import structure from './structure.wgsl?raw';

const LEVELS = 4;
const SIGMA = 1.5;
const RHO = 3;
const TAPS = 1 + Math.round(4 * RHO * SIGMA ** (LEVELS - 1));
const BASE_SIGMA = 1;
const BASE_RADIUS = Math.round(4 * BASE_SIGMA);
const LANES = 256;
const COLUMNS = 4;
const BASE = 1;
const CASCADE = 2;
const INTEGRATE = 3;

// A pair of separable passes shares one uniform block. Its two kernels act
// on RGB (or tensor components) and the scalar DoG response, respectively.
function createFilters({ device, createBuffer }: KernelContext) {
  const size = (1 + TAPS) * 16;
  const alignment = device.limits.minUniformBufferOffsetAlignment;
  const stride = Math.ceil(size / alignment) * alignment;
  // Eliminate PREBLUR completely: CASCADE 0 (blur 1.0) + CASCADE 1 (blur 1.5) produce
  // the exact sigma=1.5 image needed by BASE, saving 2 full-image passes per observation.
  const passCount = 1 + 2 * LEVELS;
  const offsets = new Uint32Array(passCount);
  const stages = new Uint8Array(passCount);
  const buffer = createBuffer({
    label: 'Structure filters', size: offsets.length * stride,
    usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true,
  });
  const weights = new Float32Array(buffer.getMappedRange());
  const words = new Uint32Array(weights.buffer);

  // Store just the nonnegative half of each normalized, four-sigma kernel.
  // A zero sigma is the identity on the first (unsmoothed) band.
  function taps(start: number, sigma: number) {
    const radius = Math.round(4 * sigma);
    let sum = 1;
    weights[start] = 1;
    for (let d = 1; d <= radius; d++) {
      const w = Math.exp(-0.5 * d * d / (sigma * sigma));
      weights[start + d * 4] = w;
      sum += 2 * w;
    }
    for (let d = 0; d <= radius; d++) weights[start + d * 4] /= sum;
    return radius;
  }

  let next = 0;
  function add(stage: number, sigma: number, level = 0, scale = 0) {
    const offset = next * stride;
    stages[next] = stage;
    offsets[next++] = offset;
    const p = offset / 4;
    words[p] = stage;
    words[p + 1] = taps(p + 4, sigma);
    words[p + 2] = level;
    if (stage === INTEGRATE) {
      weights[p + 3] = 1 / (scale * scale);
      taps(p + 5, level === 0 ? 0 : 2 * scale);
    }
  }
  const s0 = 1;
  const s1 = SIGMA;
  add(CASCADE, s0, 0);
  add(CASCADE, Math.sqrt(s1 * s1 - s0 * s0), 1);
  add(BASE, BASE_SIGMA);
  add(INTEGRATE, RHO * s0, 0, s0);
  add(INTEGRATE, RHO * s1, 1, s1);
  let previous = s1;
  for (let level = 2; level < LEVELS; level++) {
    const scale = SIGMA ** level;
    add(CASCADE, Math.sqrt(scale * scale - previous * previous), level);
    add(INTEGRATE, RHO * scale, level, scale);
    previous = scale;
  }
  buffer.unmap();
  return { buffer, size, offsets, stages };
}

export type StructureController = {
  (encoder: GPUCommandEncoder, count: Population, width: number, height: number): void;
  clear: (encoder: GPUCommandEncoder) => void;
  dispose: () => void;
  dispatchInPass: (
    pass: GPUComputePassEncoder,
    count: Population,
    width: number,
    height: number,
    frameSlice?: BufferSlice,
    photoSlice?: BufferSlice,
    active?: { ids: GPUBuffer; dispatch: GPUBuffer },
  ) => void;
};

export async function createStructure(ctx: KernelContext, history: GPUBuffer): Promise<StructureController> {
  const { device, frame, target } = ctx;
  const module = device.createShaderModule({
    label: 'Structure tensor and anisotropic split votes',
    code: `${COMMON}
      const ST_LANES = ${LANES}u;
      const ST_COLUMNS = ${COLUMNS}u;
      const ST_TAPS = ${TAPS}u;
      const ST_BASE_RADIUS = ${BASE_RADIUS}u;
      const ST_LEVELS = ${LEVELS}u;
      const ST_BASE = ${BASE}u;
      const ST_CASCADE = ${CASCADE}u;
      const ST_INTEGRATE = ${INTEGRATE}u;
      ${commonProjection}
      ${structure}`,
  });
  // One vec4f per packed RGBA8 pixel in the largest photo. All passes use
  // the current frame's stride, including when camera resolutions differ.
  const plane = (label: string) => ctx.createBuffer({
    label, size: ctx.photoBytes * 4, usage: GPUBufferUsage.STORAGE,
  });
  const field = plane('Structure field');
  const peak = ctx.createBuffer({
    label: 'Peak structure trace', size: 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const filters = createFilters(ctx);
  const visibility = GPUShaderStage.COMPUTE;
  const imageLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility, buffer: { type: 'uniform', hasDynamicOffset: true } },
      { binding: 6, visibility, buffer: { type: 'read-only-storage', hasDynamicOffset: true } },
      { binding: 7, visibility, buffer: { type: 'storage' } },
      { binding: 8, visibility, buffer: { type: 'storage' } },
      { binding: 9, visibility, buffer: { type: 'storage' } },
      { binding: 10, visibility, buffer: { type: 'storage' } },
      { binding: 11, visibility, buffer: { type: 'storage' } },
      { binding: 12, visibility, buffer: { type: 'uniform', hasDynamicOffset: true } },
    ],
  });
  const imageBuffers = [
    plane('Structure RGB cascade'),
    plane('Structure base and band'),
    plane('Structure horizontal pass'),
    field,
    peak,
  ];
  const imageGroups = new WeakMap<GPUBuffer, WeakMap<GPUBuffer, GPUBindGroup>>();
  function getImageGroup(frameBuffer: GPUBuffer, photoBuffer: GPUBuffer): GPUBindGroup {
    let inner = imageGroups.get(frameBuffer);
    if (!inner) {
      inner = new WeakMap();
      imageGroups.set(frameBuffer, inner);
    }
    let group = inner.get(photoBuffer);
    if (!group) {
      group = device.createBindGroup({
        layout: imageLayout,
        entries: [
          { binding: 0, resource: { buffer: frameBuffer, offset: 0, size: FRAME_BYTES } },
          { binding: 6, resource: { buffer: photoBuffer, offset: 0, size: ctx.photoBytes } },
          { binding: 7, resource: { buffer: imageBuffers[0] } },
          { binding: 8, resource: { buffer: imageBuffers[1] } },
          { binding: 9, resource: { buffer: imageBuffers[2] } },
          { binding: 10, resource: { buffer: imageBuffers[3] } },
          { binding: 11, resource: { buffer: imageBuffers[4] } },
          { binding: 12, resource: { buffer: filters.buffer, size: filters.size } },
        ],
      });
      inner.set(photoBuffer, group);
    }
    return group;
  }
  const layout = device.createPipelineLayout({ bindGroupLayouts: [imageLayout] });
  const scoreSpecs = [
    { binding: 0, buffer: frame, type: 'uniform' as const, dynamic: true, size: FRAME_BYTES },
    { binding: 1, buffer: ctx.params, type: 'read-only-storage' as const },
    { binding: 2, buffer: ctx.projected, type: 'read-only-storage' as const },
    { binding: 3, buffer: ctx.gradients, type: 'read-only-storage' as const },
    { binding: 5, buffer: history, type: 'storage' as const },
    { binding: 10, buffer: field, type: 'storage' as const },
  ];
  const scoreActiveSpecs = [
    ...scoreSpecs,
    { binding: 13, buffer: ctx.activeIds, type: 'read-only-storage' as const },
  ];
  const pipeline = (entryPoint: string, mode: GPUPipelineLayout | 'auto' = layout) =>
    device.createComputePipelineAsync({ label: entryPoint, layout: mode, compute: { module, entryPoint } });
  const [clearPeak, rows, rowsBase, columns, columnsBase, score, scoreActive] = await Promise.all([
    pipeline('clearPeak', 'auto'),
    pipeline('structureRows'),
    pipeline('structureRowsBase'),
    pipeline('structureColumns'),
    pipeline('structureColumnsBase'),
    createDynamicPipeline(device, 'scoreStructure', module, 'scoreStructure', scoreSpecs),
    createDynamicPipeline(device, 'scoreStructureActive', module, 'scoreStructureActive', scoreActiveSpecs),
  ]);
  const clearPeakGroup = device.createBindGroup({
    layout: clearPeak.getBindGroupLayout(0),
    entries: [{ binding: 11, resource: { buffer: peak } }],
  });
  const scoreCache = createFrameBindGroupCache(device, score, scoreSpecs, 'scoreStructure');
  const scoreActiveLayout = scoreActive.getBindGroupLayout(0);
  const scoreActiveGroups = new WeakMap<GPUBuffer, WeakMap<GPUBuffer, GPUBindGroup>>();
  function getScoreActiveGroup(frameBuffer: GPUBuffer, idsBuffer: GPUBuffer): GPUBindGroup {
    let inner = scoreActiveGroups.get(frameBuffer);
    if (!inner) {
      inner = new WeakMap();
      scoreActiveGroups.set(frameBuffer, inner);
    }
    let group = inner.get(idsBuffer);
    if (!group) {
      group = device.createBindGroup({
        layout: scoreActiveLayout,
        entries: scoreActiveSpecs.map(s => ({
          binding: s.binding,
          resource: {
            buffer: s.binding === 0 ? frameBuffer : s.binding === 13 ? idsBuffer : s.buffer,
            ...(s.size !== undefined ? { offset: 0, size: s.size } : {}),
          },
        })),
      });
      inner.set(idsBuffer, group);
    }
    return group;
  }
  const dynamicOffsets = new Uint32Array(3);
  let disposed = false;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const buf of imageBuffers) buf.destroy();
    filters.buffer.destroy();
  };
  const clear = (encoder: GPUCommandEncoder) => {
    if (disposed) return;
    encoder.clearBuffer(peak);
  };
  const dispatchInPass = (
    pass: GPUComputePassEncoder,
    count: Population,
    width: number,
    height: number,
    frameSlice?: BufferSlice,
    photoSlice?: BufferSlice,
    active?: { ids: GPUBuffer; dispatch: GPUBuffer },
  ) => {
    if (!count || disposed) return;
    const f = frameSlice?.buffer ?? frame;
    const fOff = frameSlice?.offset ?? 0;
    const p = photoSlice?.buffer ?? target;
    const pOff = photoSlice?.offset ?? 0;
    // Clear peak trace in-pass so observation never splits the fused batch pass.
    pass.setPipeline(clearPeak);
    pass.setBindGroup(0, clearPeakGroup);
    pass.dispatchWorkgroups(1);
    const strips = Math.ceil(width / LANES);
    const x = Math.ceil(width / COLUMNS);
    const y = Math.ceil(height / (LANES / COLUMNS));
    const group = getImageGroup(f, p);
    dynamicOffsets[0] = fOff;
    dynamicOffsets[1] = pOff;
    for (let i = 0; i < filters.offsets.length; i++) {
      dynamicOffsets[2] = filters.offsets[i];
      const isBase = filters.stages[i] === BASE;
      pass.setPipeline(isBase ? rowsBase : rows);
      pass.setBindGroup(0, group, dynamicOffsets, 0, 3);
      pass.dispatchWorkgroups(strips, height);
      pass.setPipeline(isBase ? columnsBase : columns);
      pass.dispatchWorkgroups(x, y);
    }
    if (active) {
      pass.setPipeline(scoreActive);
      pass.setBindGroup(0, getScoreActiveGroup(f, active.ids), [fOff]);
      pass.dispatchWorkgroupsIndirect(active.dispatch, 0);
    } else {
      pass.setPipeline(score);
      pass.setBindGroup(0, scoreCache.get(f), [fOff]);
      dispatchGaussians(pass, count);
    }
  };
  const observe = ((encoder, count, width, height) => {
    if (!count || disposed) return;
    const pass = encoder.beginComputePass({ label: 'Structure observation' });
    dispatchInPass(pass, count, width, height);
    pass.end();
  }) as StructureController;
  observe.clear = clear;
  observe.dispose = dispose;
  observe.dispatchInPass = dispatchInPass;
  return observe;
}
