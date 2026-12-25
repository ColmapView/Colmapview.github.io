import {
  ensureSplatPsnrWebGpuDevice,
  subscribeSplatPsnrWebGpuDeviceLoss,
  type PsnrResult,
} from '../../splat/metrics/splatPsnrRuntime';

export {
  ensureSplatPsnrWebGpuDevice,
  getSplatPsnrRenderSize,
  resetSplatPsnrWebGpuDeviceProvider,
  setSplatPsnrWebGpuDeviceProvider,
  SPLAT_PSNR_DEFAULT_MAX_DIMENSION,
  subscribeSplatPsnrWebGpuDeviceLoss,
  type PsnrResult,
  type SplatPsnrWebGpuDeviceProvider,
} from '../../splat/metrics/splatPsnrRuntime';

const WEBGPU_PSNR_WORKGROUP_SIZE = 64;
const GPU_BUFFER_USAGE_MAP_READ = 0x0001;
const GPU_BUFFER_USAGE_COPY_SRC = 0x0004;
const GPU_BUFFER_USAGE_COPY_DST = 0x0008;
const GPU_BUFFER_USAGE_UNIFORM = 0x0040;
const GPU_BUFFER_USAGE_STORAGE = 0x0080;
const GPU_MAP_MODE_READ = 0x0001;
const webGpuPsnrPipelines = new WeakMap<GPUDevice, GPUComputePipeline>();

subscribeSplatPsnrWebGpuDeviceLoss((_info, device) => {
  webGpuPsnrPipelines.delete(device);
});

function computePsnrFromSquaredError(squaredError: number, validPixelCount: number): PsnrResult {
  const mse = squaredError / (validPixelCount * 3);
  if (mse === 0) {
    return { psnr: Infinity, mse, validPixelCount };
  }

  return {
    psnr: 10 * Math.log10((255 * 255) / mse),
    mse,
    validPixelCount,
  };
}

function getWebGpuPsnrPipeline(device: GPUDevice): GPUComputePipeline {
  const cachedPipeline = webGpuPsnrPipelines.get(device);
  if (cachedPipeline) return cachedPipeline;

  const module = device.createShaderModule({
    code: `
struct Params {
  pixelCount: u32,
}

@group(0) @binding(0) var<storage, read> renderedPixels: array<u32>;
@group(0) @binding(1) var<storage, read> groundTruthPixels: array<u32>;
@group(0) @binding(2) var<storage, read_write> partials: array<vec2<u32>>;
@group(0) @binding(3) var<uniform> params: Params;

var<workgroup> sums: array<u32, ${WEBGPU_PSNR_WORKGROUP_SIZE}>;
var<workgroup> counts: array<u32, ${WEBGPU_PSNR_WORKGROUP_SIZE}>;

@compute @workgroup_size(${WEBGPU_PSNR_WORKGROUP_SIZE})
fn main(
  @builtin(global_invocation_id) globalId: vec3<u32>,
  @builtin(local_invocation_id) localId: vec3<u32>,
  @builtin(workgroup_id) workgroupId: vec3<u32>
) {
  let pixelIndex = globalId.x;
  let localIndex = localId.x;
  var squaredError = 0u;
  var validCount = 0u;

  if (pixelIndex < params.pixelCount) {
    let rendered = renderedPixels[pixelIndex];
    let groundTruth = groundTruthPixels[pixelIndex];
    let groundTruthAlpha = (groundTruth >> 24u) & 255u;

    if (groundTruthAlpha != 0u) {
      let dr = i32(rendered & 255u) - i32(groundTruth & 255u);
      let dg = i32((rendered >> 8u) & 255u) - i32((groundTruth >> 8u) & 255u);
      let db = i32((rendered >> 16u) & 255u) - i32((groundTruth >> 16u) & 255u);
      squaredError = u32(dr * dr + dg * dg + db * db);
      validCount = 1u;
    }
  }

  sums[localIndex] = squaredError;
  counts[localIndex] = validCount;
  workgroupBarrier();

  var stride = ${WEBGPU_PSNR_WORKGROUP_SIZE / 2}u;
  loop {
    if (localIndex < stride) {
      sums[localIndex] = sums[localIndex] + sums[localIndex + stride];
      counts[localIndex] = counts[localIndex] + counts[localIndex + stride];
    }
    workgroupBarrier();

    if (stride == 1u) {
      break;
    }
    stride = stride / 2u;
  }

  if (localIndex == 0u) {
    partials[workgroupId.x] = vec2<u32>(sums[0], counts[0]);
  }
}
`,
  });
  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: {
      module,
      entryPoint: 'main',
    },
  });
  webGpuPsnrPipelines.set(device, pipeline);
  return pipeline;
}

function getPixelByteView(
  pixels: Uint8Array | Uint8ClampedArray,
  byteLength: number
): Uint8Array<ArrayBuffer> {
  const view = new Uint8Array(pixels.buffer, pixels.byteOffset, byteLength);
  if (pixels.buffer instanceof ArrayBuffer) {
    return view as Uint8Array<ArrayBuffer>;
  }
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

export async function computePsnrFromRgbaWebGpu(
  renderedPixels: Uint8Array | Uint8ClampedArray,
  groundTruthPixels: Uint8Array | Uint8ClampedArray
): Promise<PsnrResult> {
  const pixelCount = Math.floor(Math.min(renderedPixels.length, groundTruthPixels.length) / 4);
  if (pixelCount === 0) {
    return { psnr: NaN, mse: NaN, validPixelCount: 0 };
  }

  const device = await ensureSplatPsnrWebGpuDevice();
  const pipeline = getWebGpuPsnrPipeline(device);
  const pixelByteLength = pixelCount * 4;
  const workgroupCount = Math.ceil(pixelCount / WEBGPU_PSNR_WORKGROUP_SIZE);
  const partialByteLength = workgroupCount * 2 * Uint32Array.BYTES_PER_ELEMENT;

  const renderedBuffer = device.createBuffer({
    size: pixelByteLength,
    usage: GPU_BUFFER_USAGE_STORAGE | GPU_BUFFER_USAGE_COPY_DST,
  });
  const groundTruthBuffer = device.createBuffer({
    size: pixelByteLength,
    usage: GPU_BUFFER_USAGE_STORAGE | GPU_BUFFER_USAGE_COPY_DST,
  });
  const partialBuffer = device.createBuffer({
    size: partialByteLength,
    usage: GPU_BUFFER_USAGE_STORAGE | GPU_BUFFER_USAGE_COPY_SRC,
  });
  const readbackBuffer = device.createBuffer({
    size: partialByteLength,
    usage: GPU_BUFFER_USAGE_MAP_READ | GPU_BUFFER_USAGE_COPY_DST,
  });
  const paramsBuffer = device.createBuffer({
    size: 16,
    usage: GPU_BUFFER_USAGE_UNIFORM | GPU_BUFFER_USAGE_COPY_DST,
  });

  try {
    device.queue.writeBuffer(renderedBuffer, 0, getPixelByteView(renderedPixels, pixelByteLength));
    device.queue.writeBuffer(groundTruthBuffer, 0, getPixelByteView(groundTruthPixels, pixelByteLength));
    device.queue.writeBuffer(paramsBuffer, 0, new Uint32Array([pixelCount, 0, 0, 0]));

    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: renderedBuffer } },
        { binding: 1, resource: { buffer: groundTruthBuffer } },
        { binding: 2, resource: { buffer: partialBuffer } },
        { binding: 3, resource: { buffer: paramsBuffer } },
      ],
    });

    const commandEncoder = device.createCommandEncoder();
    const pass = commandEncoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(workgroupCount);
    pass.end();
    commandEncoder.copyBufferToBuffer(partialBuffer, 0, readbackBuffer, 0, partialByteLength);
    device.queue.submit([commandEncoder.finish()]);

    await readbackBuffer.mapAsync(GPU_MAP_MODE_READ);
    const partials = new Uint32Array(readbackBuffer.getMappedRange());

    let squaredError = 0;
    let validPixelCount = 0;
    for (let index = 0; index < partials.length; index += 2) {
      squaredError += partials[index];
      validPixelCount += partials[index + 1];
    }
    readbackBuffer.unmap();

    if (validPixelCount === 0) {
      return { psnr: NaN, mse: NaN, validPixelCount: 0 };
    }
    return computePsnrFromSquaredError(squaredError, validPixelCount);
  } finally {
    renderedBuffer.destroy();
    groundTruthBuffer.destroy();
    partialBuffer.destroy();
    readbackBuffer.destroy();
    paramsBuffer.destroy();
  }
}
