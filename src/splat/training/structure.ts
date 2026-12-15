import { COMMON, dispatchGaussians, type KernelContext, type Population } from './kernels';
import projection from './projection.wgsl?raw';
import structure from './structure.wgsl?raw';

const LEVELS = 4;
const SIGMA = 1.5;
const RHO = 3;
const TAPS = 1 + Math.round(4 * RHO * SIGMA ** (LEVELS - 1));
const LANES = 256;
const COLUMNS = 8;
const PREBLUR = 0;
const BASE = 1;
const CASCADE = 2;
const INTEGRATE = 3;

// A pair of separable passes shares one uniform block. Its two kernels act
// on RGB (or tensor components) and the scalar DoG response, respectively.
function createFilters({ device, createBuffer }: KernelContext) {
  const size = (1 + TAPS) * 16;
  const alignment = device.limits.minUniformBufferOffsetAlignment;
  const stride = Math.ceil(size / alignment) * alignment;
  const offsets = new Uint32Array(2 + 2 * LEVELS);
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
  add(PREBLUR, SIGMA);
  add(BASE, 1);
  let previous = 0;
  for (let level = 0; level < LEVELS; level++) {
    const scale = SIGMA ** level;
    add(CASCADE, Math.sqrt(scale * scale - previous * previous), level);
    add(INTEGRATE, RHO * scale, level, scale);
    previous = scale;
  }
  buffer.unmap();
  return { buffer, size, offsets };
}

type Observe = (encoder: GPUCommandEncoder, count: Population, width: number, height: number) => void;

export async function createStructure(ctx: KernelContext, history: GPUBuffer): Promise<Observe> {
  const { device, frame, target } = ctx;
  const module = device.createShaderModule({
    label: 'Structure tensor and anisotropic split votes',
    code: `${COMMON}
      const ST_LANES = ${LANES}u;
      const ST_COLUMNS = ${COLUMNS}u;
      const ST_TAPS = ${TAPS}u;
      const ST_LEVELS = ${LEVELS}u;
      const ST_PREBLUR = ${PREBLUR}u;
      const ST_BASE = ${BASE}u;
      const ST_CASCADE = ${CASCADE}u;
      const ST_INTEGRATE = ${INTEGRATE}u;
      ${projection}
      ${structure}`,
  });
  // One vec4f per packed RGBA8 pixel in the largest photo. All passes use
  // the current frame's stride, including when camera resolutions differ.
  const plane = (label: string) => ctx.createBuffer({
    label, size: target.size * 4, usage: GPUBufferUsage.STORAGE,
  });
  const field = plane('Structure field');
  const peak = ctx.createBuffer({
    label: 'Peak structure trace', size: 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const filters = createFilters(ctx);
  const images = [
    [0, frame, 'uniform'],
    [6, target, 'read-only-storage'],
    [7, plane('Structure RGB cascade'), 'storage'],
    [8, plane('Structure base and band'), 'storage'],
    [9, plane('Structure horizontal pass'), 'storage'],
    [10, field, 'storage'],
    [11, peak, 'storage'],
  ] as const;
  const visibility = GPUShaderStage.COMPUTE;
  const imageLayout = device.createBindGroupLayout({
    entries: [
      ...images.map(([binding, , type]) => ({ binding, visibility, buffer: { type } })),
      { binding: 12, visibility, buffer: { type: 'uniform', hasDynamicOffset: true } },
    ],
  });
  const imageGroup = device.createBindGroup({
    layout: imageLayout,
    entries: [
      ...images.map(([binding, buffer]) => ({ binding, resource: { buffer } })),
      { binding: 12, resource: { buffer: filters.buffer, size: filters.size } },
    ],
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [imageLayout] });
  const pipeline = (entryPoint: string, mode: GPUPipelineLayout | 'auto' = layout) =>
    device.createComputePipelineAsync({ label: entryPoint, layout: mode, compute: { module, entryPoint } });
  const [rows, columns, sobel, score] = await Promise.all([
    pipeline('structureRows'), pipeline('structureColumns'), pipeline('structureSobel'),
    pipeline('scoreStructure', 'auto'),
  ]);
  const observations = [
    [0, frame], [1, ctx.params], [2, ctx.projected], [3, ctx.gradients], [5, history], [10, field],
  ] as const;
  const scoreGroup = device.createBindGroup({
    layout: score.getBindGroupLayout(0),
    entries: observations.map(([binding, buffer]) => ({ binding, resource: { buffer } })),
  });

  return (encoder, count, width, height) => {
    if (!count) return;
    encoder.clearBuffer(peak);
    const pass = encoder.beginComputePass({ label: 'Structure observation' });
    const strips = Math.ceil(width / LANES);
    const x = Math.ceil(width / COLUMNS);
    const y = Math.ceil(height / (LANES / COLUMNS));
    for (let i = 0; i < filters.offsets.length; i++) {
      pass.setPipeline(rows);
      pass.setBindGroup(0, imageGroup, filters.offsets, i, 1);
      pass.dispatchWorkgroups(strips, height);
      pass.setPipeline(columns);
      pass.dispatchWorkgroups(x, y);
      if (i === 0) {
        pass.setPipeline(sobel);
        pass.dispatchWorkgroups(x, y);
      }
    }
    pass.setPipeline(score);
    pass.setBindGroup(0, scoreGroup);
    dispatchGaussians(pass, count);
    pass.end();
  };
}
