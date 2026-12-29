import gpuSiftWgsl from './gpuSift.wgsl?raw';
import { SIFT_DESC_LEN, SIFT_KP_STRIDE, backMapCenterAligned } from './siftParse';

const SIFT_S = 3; // scale intervals per octave
const SIFT_SCALES = SIFT_S + 3; // 6 Gaussian scales per octave
const SIFT_SIGMA0 = 1.6;
const SIFT_SIGMA_INIT = 0.5;
const SIFT_K = Math.pow(2, 1 / SIFT_S);
const SIFT_MAX_OCTAVES = 6;
const SIFT_MIN_DIM = 16;
const MAX_CANDS_PER_SCALE = 16384;
const MAX_ORIENTED_PER_SCALE = 24576;
const MAX_KERNEL_RADIUS = 16;
const CAND_BYTES = 32; // 8 * f32
const ORIENTED_BYTES = 32; // 8 * f32

export interface GpuSiftDetectOptions {
  readonly maxImageSize: number;
  readonly contrastThreshold?: number;
  readonly edgeThreshold?: number;
  readonly maxKeypoints?: number;
  readonly maxOrientations?: number;
  readonly faintRetry?: boolean;
  readonly prewarmTarget?: { readonly targetWidth: number; readonly targetHeight: number } | null;
}

export interface GpuSiftDetectResult {
  readonly width: number;
  readonly height: number;
  readonly detectScale: number;
  readonly count: number;
  readonly xyScaleRespAngle: Float32Array;
  readonly rgb: Uint8Array;
  readonly descriptorsU8: Uint8Array;
  /** Resident VRAM buffer containing packed uint8 RootSIFT descriptors (`count * 32` u32 words). */
  readonly descU32Buf: GPUBuffer;
  readonly prewarmRgba?: Uint8Array<ArrayBuffer>;
  readonly prewarmWidth?: number;
  readonly prewarmHeight?: number;
  readonly ms: number;
}

interface SiftPipe {
  readonly layout: GPUBindGroupLayout;
  readonly pipeline: GPUComputePipeline;
}

interface SiftPipelines {
  readonly rgbaTexToLuma: SiftPipe;
  readonly rgbaTexToPrewarmRgba: SiftPipe;
  readonly gaussBlurH: SiftPipe;
  readonly gaussBlurV: SiftPipe;
  readonly downsample2x: SiftPipe;
  readonly detectExtremaNms: SiftPipe;
  readonly assignOrientations: SiftPipe;
  readonly extractRootSiftU8: SiftPipe;
  readonly sampleKeypointRgb: SiftPipe;
  readonly sampler: GPUSampler;
}

const _pipeCache = new WeakMap<GPUDevice, Promise<SiftPipelines | null>>();

function bufEntry(binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry {
  return { binding, visibility: GPUShaderStage.COMPUTE, buffer: { type } };
}

async function mkPipe(
  device: GPUDevice,
  module: GPUShaderModule,
  entryPoint: string,
  entries: GPUBindGroupLayoutEntry[],
): Promise<SiftPipe> {
  const layout = device.createBindGroupLayout({ label: `gpuSift:${entryPoint}:bgl`, entries });
  const pipelineLayout = device.createPipelineLayout({
    label: `gpuSift:${entryPoint}:pl`,
    bindGroupLayouts: [layout],
  });
  const pipeline = await device.createComputePipelineAsync({
    label: `gpuSift:${entryPoint}`,
    layout: pipelineLayout,
    compute: { module, entryPoint },
  });
  return { layout, pipeline };
}

function getSiftPipelines(device: GPUDevice): Promise<SiftPipelines | null> {
  const cached = _pipeCache.get(device);
  if (cached) return cached;
  const p = (async (): Promise<SiftPipelines | null> => {
    device.pushErrorScope('validation');
    device.pushErrorScope('out-of-memory');
    try {
      const module = device.createShaderModule({ label: 'gpu-sift-dog', code: gpuSiftWgsl });
      const [
        rgbaTexToLuma,
        rgbaTexToPrewarmRgba,
        gaussBlurH,
        gaussBlurV,
        downsample2x,
        detectExtremaNms,
        assignOrientations,
        extractRootSiftU8,
        sampleKeypointRgb,
      ] = await Promise.all([
        mkPipe(device, module, 'rgbaTexToLuma', [
          bufEntry(0, 'uniform'),
          { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float' } },
          { binding: 2, visibility: GPUShaderStage.COMPUTE, sampler: { type: 'filtering' } },
          bufEntry(3, 'storage'),
        ]),
        mkPipe(device, module, 'rgbaTexToPrewarmRgba', [
          bufEntry(0, 'uniform'),
          { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float' } },
          { binding: 2, visibility: GPUShaderStage.COMPUTE, sampler: { type: 'filtering' } },
          bufEntry(33, 'storage'),
        ]),
        mkPipe(device, module, 'gaussBlurH', [
          bufEntry(4, 'uniform'),
          bufEntry(5, 'read-only-storage'),
          bufEntry(6, 'read-only-storage'),
          bufEntry(7, 'storage'),
        ]),
        mkPipe(device, module, 'gaussBlurV', [
          bufEntry(4, 'uniform'),
          bufEntry(5, 'read-only-storage'),
          bufEntry(6, 'read-only-storage'),
          bufEntry(7, 'storage'),
          bufEntry(12, 'read-only-storage'),
          bufEntry(14, 'storage'),
        ]),
        mkPipe(device, module, 'downsample2x', [
          bufEntry(8, 'uniform'),
          bufEntry(9, 'read-only-storage'),
          bufEntry(10, 'storage'),
        ]),
        mkPipe(device, module, 'detectExtremaNms', [
          bufEntry(15, 'uniform'),
          bufEntry(16, 'read-only-storage'),
          bufEntry(17, 'read-only-storage'),
          bufEntry(18, 'read-only-storage'),
          bufEntry(19, 'storage'),
          bufEntry(20, 'storage'),
        ]),
        mkPipe(device, module, 'assignOrientations', [
          bufEntry(21, 'uniform'),
          bufEntry(22, 'read-only-storage'),
          bufEntry(23, 'read-only-storage'),
          bufEntry(24, 'storage'),
          bufEntry(25, 'storage'),
        ]),
        mkPipe(device, module, 'extractRootSiftU8', [
          bufEntry(26, 'uniform'),
          bufEntry(27, 'read-only-storage'),
          bufEntry(28, 'read-only-storage'),
          bufEntry(29, 'storage'),
        ]),
        mkPipe(device, module, 'sampleKeypointRgb', [
          bufEntry(30, 'uniform'),
          { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float' } },
          { binding: 2, visibility: GPUShaderStage.COMPUTE, sampler: { type: 'filtering' } },
          bufEntry(31, 'read-only-storage'),
          bufEntry(32, 'storage'),
        ]),
      ]);
      const sampler = device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        addressModeU: 'clamp-to-edge',
        addressModeV: 'clamp-to-edge',
      });
      const oom = await device.popErrorScope();
      const val = await device.popErrorScope();
      if (oom || val) {
        console.warn?.('[gpuSift] pipeline validation failed:', val?.message ?? oom?.message);
        return null;
      }
      return {
        rgbaTexToLuma,
        rgbaTexToPrewarmRgba,
        gaussBlurH,
        gaussBlurV,
        downsample2x,
        detectExtremaNms,
        assignOrientations,
        extractRootSiftU8,
        sampleKeypointRgb,
        sampler,
      };
    } catch (err) {
      await device.popErrorScope().catch(() => {});
      await device.popErrorScope().catch(() => {});
      console.warn?.('[gpuSift] pipeline init error:', err);
      return null;
    }
  })();
  _pipeCache.set(device, p);
  return p;
}

function buildGaussianHalfKernel(sigma: number): { data: Float32Array; radius: number } {
  const radius = Math.min(MAX_KERNEL_RADIUS, Math.max(1, Math.ceil(3.0 * sigma)));
  const k = new Float32Array(radius + 1);
  const inv2 = 1 / (2 * sigma * sigma);
  let sum = 1;
  k[0] = 1;
  for (let i = 1; i <= radius; i++) {
    const v = Math.exp(-(i * i) * inv2);
    k[i] = v;
    sum += 2 * v;
  }
  const invSum = 1 / sum;
  for (let i = 0; i <= radius; i++) k[i] *= invSum;
  return { data: k, radius };
}

function computeGpuSiftTargetSize(
  nativeW: number,
  nativeH: number,
  maxImageSize: number,
): { targetW: number; targetH: number; detectScale: number; scaleX: number; scaleY: number } {
  const longSide = Math.max(nativeW, nativeH);
  if (maxImageSize >= 1200 && longSide > 0 && longSide < 900) {
    const up = Math.min(2, maxImageSize / longSide);
    const targetW = Math.max(1, Math.round(nativeW * up));
    const targetH = Math.max(1, Math.round(nativeH * up));
    return {
      targetW,
      targetH,
      detectScale: 1,
      scaleX: targetW / nativeW,
      scaleY: targetH / nativeH,
    };
  }
  if (maxImageSize > 0 && longSide > maxImageSize) {
    const s = maxImageSize / longSide;
    const targetW = Math.max(1, Math.round(nativeW * s));
    const targetH = Math.max(1, Math.round(nativeH * s));
    const scaleX = targetW / nativeW;
    const scaleY = targetH / nativeH;
    return {
      targetW,
      targetH,
      detectScale: Math.min(scaleX, scaleY),
      scaleX,
      scaleY,
    };
  }
  return { targetW: nativeW, targetH: nativeH, detectScale: 1, scaleX: 1, scaleY: 1 };
}

export interface GpuSiftRunner {
  detect(bitmap: ImageBitmap, options: GpuSiftDetectOptions): Promise<GpuSiftDetectResult | null>;
  dispose(): void;
}

/**
 * Create a reusable WebGPU SIFT/DoG front-end bound to an existing `GPUDevice`.
 * Returns `null` if compilation fails so callers fall back cleanly to WASM SIFT.
 */
export async function createGpuSiftRunner(device: GPUDevice): Promise<GpuSiftRunner | null> {
  const pipes = await getSiftPipelines(device);
  if (!pipes) return null;

  // Precompute separable Gaussian blur kernels for all scales in an octave.
  const scaleSigmas = new Float32Array(SIFT_SCALES);
  scaleSigmas[0] = SIFT_SIGMA0;
  for (let s = 1; s < SIFT_SCALES; s++) scaleSigmas[s] = scaleSigmas[s - 1] * SIFT_K;

  const baseBlurDiff = Math.sqrt(Math.max(1e-6, SIFT_SIGMA0 * SIFT_SIGMA0 - SIFT_SIGMA_INIT * SIFT_SIGMA_INIT));
  const baseKernel = buildGaussianHalfKernel(baseBlurDiff);
  const stepKernels = Array.from({ length: SIFT_SCALES - 1 }, (_, s) => {
    const prev = scaleSigmas[s];
    const next = scaleSigmas[s + 1];
    return buildGaussianHalfKernel(Math.sqrt(Math.max(1e-6, next * next - prev * prev)));
  });

  const makeKernelBuf = (arr: Float32Array): GPUBuffer => {
    const b = device.createBuffer({
      size: Math.max(16, arr.byteLength),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(b, 0, arr.buffer as ArrayBuffer, arr.byteOffset, arr.byteLength);
    return b;
  };
  const baseKernelBuf = makeKernelBuf(baseKernel.data);
  const stepKernelBufs = stepKernels.map((k) => makeKernelBuf(k.data));

  const zeroU32 = new Uint32Array([0, 0, 0, 0]);
  const maxConcurrent = 4;

  interface PooledPyramidLevel {
    w: number;
    h: number;
    octaveScale: number;
    /** Kept strictly to gauss[0..3]: s=4 reuses dead gauss[0] and s=5 writes dogOut only. */
    gauss: GPUBuffer[];
    dogs: GPUBuffer[];
    blurTmp: GPUBuffer;
    blurParams: GPUBuffer[];
    downParam: GPUBuffer;
    candBufs: GPUBuffer[];
    countBufs: GPUBuffer[];
    extParams: GPUBuffer[];
    oriCountBufs: GPUBuffer[];
    oriOutBufs: GPUBuffer[];
    oriParams: GPUBuffer[];
    // Cached static Pass-1/Pass-2 bind groups.
    blurHBindGroups: (GPUBindGroup | null)[];
    blurVBindGroups: (GPUBindGroup | null)[];
    downBindGroup: GPUBindGroup | null;
    extBindGroups: GPUBindGroup[];
    oriBindGroups: GPUBindGroup[];
  }

  interface PooledPyramidSet {
    targetW: number;
    targetH: number;
    baseLuma: GPUBuffer;
    rszParam: GPUBuffer;
    levels: PooledPyramidLevel[];
    countStage: GPUBuffer;
    oriCountStage: GPUBuffer;
  }

  interface SiftSlot {
    inputTex: GPUTexture | null;
    texW: number;
    texH: number;
    pyramid: PooledPyramidSet | null;
    prewarmW: number;
    prewarmH: number;
    prewarmParam: GPUBuffer | null;
    prewarmOutBuf: GPUBuffer | null;
    prewarmStage: GPUBuffer | null;
    dead: boolean;
  }

  const destroyPyramidSet = (pyr: PooledPyramidSet | null) => {
    if (!pyr) return;
    pyr.baseLuma.destroy();
    pyr.rszParam.destroy();
    pyr.countStage.destroy();
    pyr.oriCountStage.destroy();
    for (const lev of pyr.levels) {
      for (const b of lev.gauss) b.destroy();
      for (const b of lev.dogs) b.destroy();
      lev.blurTmp.destroy();
      for (const b of lev.blurParams) b.destroy();
      lev.downParam.destroy();
      for (const b of lev.candBufs) b.destroy();
      for (const b of lev.countBufs) b.destroy();
      for (const b of lev.extParams) b.destroy();
      for (const b of lev.oriCountBufs) b.destroy();
      for (const b of lev.oriOutBufs) b.destroy();
      for (const b of lev.oriParams) b.destroy();
    }
  };

  const destroySlotPrewarm = (slot: SiftSlot) => {
    slot.prewarmParam?.destroy();
    slot.prewarmOutBuf?.destroy();
    slot.prewarmStage?.destroy();
    slot.prewarmParam = null;
    slot.prewarmOutBuf = null;
    slot.prewarmStage = null;
    slot.prewarmW = 0;
    slot.prewarmH = 0;
  };

  const ensureSlotPrewarm = (
    slot: SiftSlot,
    w: number,
    h: number,
  ): { paramBuf: GPUBuffer; outBuf: GPUBuffer; stageBuf: GPUBuffer; bytes: number } => {
    const bytes = w * h * 4;
    if (
      slot.prewarmW === w &&
      slot.prewarmH === h &&
      slot.prewarmParam &&
      slot.prewarmOutBuf &&
      slot.prewarmStage
    ) {
      return {
        paramBuf: slot.prewarmParam,
        outBuf: slot.prewarmOutBuf,
        stageBuf: slot.prewarmStage,
        bytes,
      };
    }
    destroySlotPrewarm(slot);
    slot.prewarmParam = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    slot.prewarmOutBuf = device.createBuffer({
      size: Math.max(16, bytes),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
    slot.prewarmStage = device.createBuffer({
      size: Math.max(16, bytes),
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    slot.prewarmW = w;
    slot.prewarmH = h;
    return {
      paramBuf: slot.prewarmParam,
      outBuf: slot.prewarmOutBuf,
      stageBuf: slot.prewarmStage,
      bytes,
    };
  };

  const destroySlotResources = (slot: SiftSlot) => {
    slot.inputTex?.destroy();
    slot.inputTex = null;
    slot.texW = 0;
    slot.texH = 0;
    destroyPyramidSet(slot.pyramid);
    slot.pyramid = null;
    destroySlotPrewarm(slot);
    slot.dead = false;
  };

  const ensureSlotInputTex = (slot: SiftSlot, nativeW: number, nativeH: number): GPUTexture => {
    if (slot.inputTex && slot.texW === nativeW && slot.texH === nativeH) {
      return slot.inputTex;
    }
    slot.inputTex?.destroy();
    const tex = device.createTexture({
      size: [nativeW, nativeH],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    slot.inputTex = tex;
    slot.texW = nativeW;
    slot.texH = nativeH;
    return tex;
  };

  const ensureSlotPyramid = (slot: SiftSlot, targetW: number, targetH: number): PooledPyramidSet => {
    if (slot.pyramid && slot.pyramid.targetW === targetW && slot.pyramid.targetH === targetH) {
      return slot.pyramid;
    }
    destroyPyramidSet(slot.pyramid);
    slot.pyramid = null;

    const mkPoolBuf = (size: number, usage: GPUBufferUsageFlags): GPUBuffer =>
      device.createBuffer({ size: Math.max(16, size), usage });

    const baseLuma = mkPoolBuf(targetW * targetH * 4, GPUBufferUsage.STORAGE);
    const rszParam = mkPoolBuf(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    const levels: PooledPyramidLevel[] = [];

    let curW = targetW;
    let curH = targetH;
    for (let oct = 0; oct < SIFT_MAX_OCTAVES && Math.min(curW, curH) >= SIFT_MIN_DIM; oct++) {
      const planeBytes = curW * curH * 4;
      const gauss: GPUBuffer[] = [];
      for (let g = 0; g <= SIFT_S; g++) {
        gauss.push(mkPoolBuf(planeBytes, GPUBufferUsage.STORAGE));
      }
      const dogs: GPUBuffer[] = [];
      const blurParams: GPUBuffer[] = [];
      for (let s = 0; s < SIFT_SCALES; s++) {
        blurParams.push(mkPoolBuf(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST));
        if (s > 0) dogs.push(mkPoolBuf(planeBytes, GPUBufferUsage.STORAGE));
      }
      const blurTmp = mkPoolBuf(planeBytes, GPUBufferUsage.STORAGE);
      const downParam = mkPoolBuf(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
      const candBufs: GPUBuffer[] = [];
      const countBufs: GPUBuffer[] = [];
      const extParams: GPUBuffer[] = [];
      const oriCountBufs: GPUBuffer[] = [];
      const oriOutBufs: GPUBuffer[] = [];
      const oriParams: GPUBuffer[] = [];
      const extBindGroups: GPUBindGroup[] = [];
      const oriBindGroups: GPUBindGroup[] = [];
      for (let s = 1; s <= SIFT_S; s++) {
        const candBuf = mkPoolBuf(MAX_CANDS_PER_SCALE * CAND_BYTES, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
        const countBuf = mkPoolBuf(16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
        const extParam = mkPoolBuf(48, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
        const oriCountBuf = mkPoolBuf(16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
        const oriOutBuf = mkPoolBuf(MAX_ORIENTED_PER_SCALE * ORIENTED_BYTES, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
        const oriParam = mkPoolBuf(48, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
        candBufs.push(candBuf);
        countBufs.push(countBuf);
        extParams.push(extParam);
        oriCountBufs.push(oriCountBuf);
        oriOutBufs.push(oriOutBuf);
        oriParams.push(oriParam);
        extBindGroups.push(
          device.createBindGroup({
            layout: pipes.detectExtremaNms.layout,
            entries: [
              { binding: 15, resource: { buffer: extParam } },
              { binding: 16, resource: { buffer: dogs[s - 1] } },
              { binding: 17, resource: { buffer: dogs[s] } },
              { binding: 18, resource: { buffer: dogs[s + 1] } },
              { binding: 19, resource: { buffer: countBuf } },
              { binding: 20, resource: { buffer: candBuf } },
            ],
          }),
        );
        oriBindGroups.push(
          device.createBindGroup({
            layout: pipes.assignOrientations.layout,
            entries: [
              { binding: 21, resource: { buffer: oriParam } },
              { binding: 22, resource: { buffer: gauss[s] } },
              { binding: 23, resource: { buffer: candBuf } },
              { binding: 24, resource: { buffer: oriCountBuf } },
              { binding: 25, resource: { buffer: oriOutBuf } },
            ],
          }),
        );
      }

      const blurHBindGroups: (GPUBindGroup | null)[] = new Array(SIFT_SCALES).fill(null);
      const blurVBindGroups: (GPUBindGroup | null)[] = new Array(SIFT_SCALES).fill(null);
      let downBindGroup: GPUBindGroup | null = null;
      if (oct === 0) {
        device.queue.writeBuffer(blurParams[0], 0, new Uint32Array([curW, curH, baseKernel.radius, 0]));
        blurHBindGroups[0] = device.createBindGroup({
          layout: pipes.gaussBlurH.layout,
          entries: [
            { binding: 4, resource: { buffer: blurParams[0] } },
            { binding: 5, resource: { buffer: baseLuma } },
            { binding: 6, resource: { buffer: baseKernelBuf } },
            { binding: 7, resource: { buffer: blurTmp } },
          ],
        });
        blurVBindGroups[0] = device.createBindGroup({
          layout: pipes.gaussBlurV.layout,
          entries: [
            { binding: 4, resource: { buffer: blurParams[0] } },
            { binding: 5, resource: { buffer: blurTmp } },
            { binding: 6, resource: { buffer: baseKernelBuf } },
            { binding: 7, resource: { buffer: gauss[0] } },
            { binding: 12, resource: { buffer: blurTmp } },
            { binding: 14, resource: { buffer: dogs[0] } },
          ],
        });
      } else {
        const prevLev = levels[oct - 1];
        device.queue.writeBuffer(downParam, 0, new Uint32Array([curW, curH, prevLev.w, prevLev.h]));
        downBindGroup = device.createBindGroup({
          layout: pipes.downsample2x.layout,
          entries: [
            { binding: 8, resource: { buffer: downParam } },
            { binding: 9, resource: { buffer: prevLev.gauss[SIFT_S] } },
            { binding: 10, resource: { buffer: gauss[0] } },
          ],
        });
      }
      for (let s = 1; s < SIFT_SCALES; s++) {
        // s=1..3 write gauss[s] + dogs[s-1]; s=4 reuses dead gauss[0] + dogs[3]; s=5 writes dogs[4] only.
        const mode = s === SIFT_SCALES - 1 ? 2 : 1;
        const srcBuf = s === 5 ? gauss[0] : gauss[s - 1];
        const dstBuf = s <= SIFT_S ? gauss[s] : s === 4 ? gauss[0] : gauss[1];
        device.queue.writeBuffer(
          blurParams[s],
          0,
          new Uint32Array([curW, curH, stepKernels[s - 1].radius, mode]),
        );
        blurHBindGroups[s] = device.createBindGroup({
          layout: pipes.gaussBlurH.layout,
          entries: [
            { binding: 4, resource: { buffer: blurParams[s] } },
            { binding: 5, resource: { buffer: srcBuf } },
            { binding: 6, resource: { buffer: stepKernelBufs[s - 1] } },
            { binding: 7, resource: { buffer: blurTmp } },
          ],
        });
        blurVBindGroups[s] = device.createBindGroup({
          layout: pipes.gaussBlurV.layout,
          entries: [
            { binding: 4, resource: { buffer: blurParams[s] } },
            { binding: 5, resource: { buffer: blurTmp } },
            { binding: 6, resource: { buffer: stepKernelBufs[s - 1] } },
            { binding: 7, resource: { buffer: dstBuf } },
            { binding: 12, resource: { buffer: srcBuf } },
            { binding: 14, resource: { buffer: dogs[s - 1] } },
          ],
        });
      }

      levels.push({
        w: curW,
        h: curH,
        octaveScale: 1 << oct,
        gauss,
        dogs,
        blurTmp,
        blurParams,
        downParam,
        candBufs,
        countBufs,
        extParams,
        oriCountBufs,
        oriOutBufs,
        oriParams,
        blurHBindGroups,
        blurVBindGroups,
        downBindGroup,
        extBindGroups,
        oriBindGroups,
      });
      curW = Math.floor(curW / 2);
      curH = Math.floor(curH / 2);
    }

    const totalSlots = levels.length * SIFT_S;
    const countStage = mkPoolBuf(totalSlots * 16, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const oriCountStage = mkPoolBuf(totalSlots * 16, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const created: PooledPyramidSet = { targetW, targetH, baseLuma, rszParam, levels, countStage, oriCountStage };
    slot.pyramid = created;
    return created;
  };

  let disposed = false;
  let activeSlots = 0;
  let kernelsDestroyed = false;
  const destroyKernelsIfIdle = () => {
    if (disposed && activeSlots === 0 && !kernelsDestroyed) {
      kernelsDestroyed = true;
      baseKernelBuf.destroy();
      for (const b of stepKernelBufs) b.destroy();
    }
  };
  const freeSlots: SiftSlot[] = Array.from({ length: maxConcurrent }, () => ({
    inputTex: null,
    texW: 0,
    texH: 0,
    pyramid: null,
    prewarmW: 0,
    prewarmH: 0,
    prewarmParam: null,
    prewarmOutBuf: null,
    prewarmStage: null,
    dead: false,
  }));
  const waitQueue: Array<(slot: SiftSlot | null) => void> = [];
  const acquireSlot = async (): Promise<SiftSlot | null> => {
    if (disposed) return null;
    const ready = freeSlots.pop();
    if (ready) {
      activeSlots++;
      return ready;
    }
    return await new Promise<SiftSlot | null>((resolve) => waitQueue.push(resolve));
  };
  const releaseSlot = (slot: SiftSlot) => {
    if (disposed) {
      activeSlots = Math.max(0, activeSlots - 1);
      destroySlotResources(slot);
      destroyKernelsIfIdle();
      return;
    }
    if (slot.dead) {
      destroySlotResources(slot);
    }
    const next = waitQueue.shift();
    if (next) {
      // Ownership transfers directly to the waiter; activeSlots stays unchanged.
      next(slot);
    } else {
      activeSlots = Math.max(0, activeSlots - 1);
      freeSlots.push(slot);
    }
  };

  const encodeExtremaIntoPass = (
    pyr: PooledPyramidSet,
    pass: GPUComputePassEncoder,
    contrastThresh: number,
    edgeThresh: number,
  ): Array<{ oct: number; scaleIdx: number; candBuf: GPUBuffer; countBuf: GPUBuffer }> => {
    const pyramid = pyr.levels;
    const perSlot: Array<{ oct: number; scaleIdx: number; candBuf: GPUBuffer; countBuf: GPUBuffer }> = [];
    pass.setPipeline(pipes.detectExtremaNms.pipeline);
    for (let oct = 0; oct < pyramid.length; oct++) {
      const lev = pyramid[oct];
      for (let s = 1; s <= SIFT_S; s++) {
        const sIdx = s - 1;
        const countBuf = lev.countBufs[sIdx];
        const candBuf = lev.candBufs[sIdx];
        const pBuf = lev.extParams[sIdx];
        device.queue.writeBuffer(countBuf, 0, zeroU32);
        const ab = new ArrayBuffer(48);
        const u = new Uint32Array(ab);
        const f = new Float32Array(ab);
        u[0] = lev.w;
        u[1] = lev.h;
        u[2] = s;
        u[3] = oct;
        f[4] = contrastThresh / SIFT_S;
        f[5] = edgeThresh;
        u[6] = MAX_CANDS_PER_SCALE;
        f[7] = SIFT_SIGMA0;
        f[8] = SIFT_K;
        f[9] = lev.octaveScale;
        device.queue.writeBuffer(pBuf, 0, ab);

        pass.setBindGroup(0, lev.extBindGroups[sIdx]);
        pass.dispatchWorkgroups(Math.ceil(lev.w / 16), Math.ceil(lev.h / 16));
        perSlot.push({ oct, scaleIdx: s, candBuf, countBuf });
      }
    }
    return perSlot;
  };

  const readExtremaCounts = async (
    pyr: PooledPyramidSet,
    perSlot: Array<{ oct: number; scaleIdx: number; candBuf: GPUBuffer; countBuf: GPUBuffer }>,
  ): Promise<{
    totalCands: number;
    perSlot: Array<{ oct: number; scaleIdx: number; candBuf: GPUBuffer; countBuf: GPUBuffer; count: number }>;
  }> => {
    const countStage = pyr.countStage;
    await countStage.mapAsync(GPUMapMode.READ, 0, perSlot.length * 16);
    const counts = new Uint32Array(countStage.getMappedRange(0, perSlot.length * 16));
    let totalCands = 0;
    const out = perSlot.map((slot, i) => {
      const c = Math.min(MAX_CANDS_PER_SCALE, counts[i * 4]);
      totalCands += c;
      return { ...slot, count: c };
    });
    countStage.unmap();
    return { totalCands, perSlot: out };
  };

  const runExtremaPassForPyramid = async (
    pyr: PooledPyramidSet,
    contrastThresh: number,
    edgeThresh: number,
  ): Promise<{
    totalCands: number;
    perSlot: Array<{ oct: number; scaleIdx: number; candBuf: GPUBuffer; countBuf: GPUBuffer; count: number }>;
  }> => {
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    const perSlot = encodeExtremaIntoPass(pyr, pass, contrastThresh, edgeThresh);
    pass.end();
    for (let i = 0; i < perSlot.length; i++) {
      enc.copyBufferToBuffer(perSlot[i].countBuf, 0, pyr.countStage, i * 16, 4);
    }
    device.queue.submit([enc.finish()]);
    return readExtremaCounts(pyr, perSlot);
  };

  return {
    async detect(bitmap: ImageBitmap, options: GpuSiftDetectOptions): Promise<GpuSiftDetectResult | null> {
      if (disposed) return null;
      const slot = await acquireSlot();
      if (!slot) return null;
      if (disposed) {
        releaseSlot(slot);
        return null;
      }
      const t0 = performance.now();
      const nativeW = bitmap.width;
      const nativeH = bitmap.height;
      const maxTexDim = device.limits?.maxTextureDimension2D ?? 8192;
      const maxStorageSize = device.limits?.maxStorageBufferBindingSize ?? 128 * 1024 * 1024;
      if (
        nativeW < SIFT_MIN_DIM ||
        nativeH < SIFT_MIN_DIM ||
        nativeW > maxTexDim ||
        nativeH > maxTexDim
      ) {
        releaseSlot(slot);
        return null;
      }

      const { targetW, targetH, detectScale, scaleX, scaleY } = computeGpuSiftTargetSize(
        nativeW,
        nativeH,
        options.maxImageSize,
      );
      if (
        targetW < SIFT_MIN_DIM ||
        targetH < SIFT_MIN_DIM ||
        targetW * targetH * 4 > maxStorageSize
      ) {
        releaseSlot(slot);
        return null;
      }
      const contrastThreshold = options.contrastThreshold ?? 0.01;
      const edgeThreshold = options.edgeThreshold ?? 10.0;
      const maxKeypoints = Math.min(10_000, Math.max(1, options.maxKeypoints ?? 10_000));
      const maxOrientations = Math.min(2, Math.max(1, options.maxOrientations ?? 2));
      const faintThreshold = Math.min(
        Math.floor(maxKeypoints * 0.4),
        Math.max(1500, Math.round(targetW * targetH * 0.0036)),
      );

      const owned: GPUBuffer[] = [];
      let descU32Buf: GPUBuffer | null = null;
      let descTransferred = false;
      let scopesActive = 0;
      const pushScopes = () => {
        if (typeof device.pushErrorScope === 'function') {
          device.pushErrorScope('validation');
          device.pushErrorScope('out-of-memory');
          scopesActive = 2;
        }
      };
      const popScopes = async (): Promise<GPUError | null> => {
        if (scopesActive === 0) return null;
        scopesActive = 0;
        const oomP = device.popErrorScope();
        const valP = device.popErrorScope();
        const [oom, val] = await Promise.all([oomP.catch(() => null), valP.catch(() => null)]);
        return oom ?? val ?? null;
      };
      const mkBuf = (size: number, usage: GPUBufferUsageFlags): GPUBuffer => {
        const b = device.createBuffer({ size: Math.max(16, size), usage });
        owned.push(b);
        return b;
      };

      try {
        pushScopes();
        const inputTex = ensureSlotInputTex(slot, nativeW, nativeH);
        device.queue.copyExternalImageToTexture(
          { source: bitmap },
          { texture: inputTex },
          [nativeW, nativeH],
        );

        const pyr = ensureSlotPyramid(slot, targetW, targetH);
        const pyramid = pyr.levels;
        const baseLuma = pyr.baseLuma;
        const rszPBuf = pyr.rszParam;
        device.queue.writeBuffer(rszPBuf, 0, new Uint32Array([targetW, targetH, nativeW, nativeH]));

        // Fused single compute pass & single submit: resize -> pyramid+DoG -> extrema (+ optional 3DGS prewarm).
        const enc = device.createCommandEncoder();
        const pyrPass = enc.beginComputePass();
        pyrPass.setPipeline(pipes.rgbaTexToLuma.pipeline);
        pyrPass.setBindGroup(
          0,
          device.createBindGroup({
            layout: pipes.rgbaTexToLuma.layout,
            entries: [
              { binding: 0, resource: { buffer: rszPBuf } },
              { binding: 1, resource: inputTex.createView() },
              { binding: 2, resource: pipes.sampler },
              { binding: 3, resource: { buffer: baseLuma } },
            ],
          }),
        );
        pyrPass.dispatchWorkgroups(Math.ceil(targetW / 16), Math.ceil(targetH / 16));

        const prewarmReq = options.prewarmTarget;
        const prewarmW = prewarmReq ? Math.round(prewarmReq.targetWidth) : 0;
        const prewarmH = prewarmReq ? Math.round(prewarmReq.targetHeight) : 0;
        const wantPrewarm = prewarmW >= 2 && prewarmH >= 2 && prewarmW * prewarmH * 4 <= maxStorageSize;
        let prewarmBytes = 0;
        let prewarmOutBuf: GPUBuffer | null = null;
        let prewarmStage: GPUBuffer | null = null;
        if (wantPrewarm) {
          const pw = ensureSlotPrewarm(slot, prewarmW, prewarmH);
          prewarmBytes = pw.bytes;
          device.queue.writeBuffer(pw.paramBuf, 0, new Uint32Array([prewarmW, prewarmH, nativeW, nativeH]));
          prewarmOutBuf = pw.outBuf;
          prewarmStage = pw.stageBuf;
          pyrPass.setPipeline(pipes.rgbaTexToPrewarmRgba.pipeline);
          pyrPass.setBindGroup(
            0,
            device.createBindGroup({
              layout: pipes.rgbaTexToPrewarmRgba.layout,
              entries: [
                { binding: 0, resource: { buffer: pw.paramBuf } },
                { binding: 1, resource: inputTex.createView() },
                { binding: 2, resource: pipes.sampler },
                { binding: 33, resource: { buffer: prewarmOutBuf } },
              ],
            }),
          );
          pyrPass.dispatchWorkgroups(Math.ceil(prewarmW / 16), Math.ceil(prewarmH / 16));
        }

        const encodeBlurCached = (lev: PooledPyramidLevel, scaleIdx: number) => {
          const wgX = Math.ceil(lev.w / 16);
          const wgY = Math.ceil(lev.h / 16);
          pyrPass.setPipeline(pipes.gaussBlurH.pipeline);
          pyrPass.setBindGroup(0, lev.blurHBindGroups[scaleIdx]!);
          pyrPass.dispatchWorkgroups(wgX, wgY);
          pyrPass.setPipeline(pipes.gaussBlurV.pipeline);
          pyrPass.setBindGroup(0, lev.blurVBindGroups[scaleIdx]!);
          pyrPass.dispatchWorkgroups(wgX, wgY);
        };

        for (let oct = 0; oct < pyramid.length; oct++) {
          const lev = pyramid[oct];
          if (oct === 0) {
            encodeBlurCached(lev, 0);
          } else {
            pyrPass.setPipeline(pipes.downsample2x.pipeline);
            pyrPass.setBindGroup(0, lev.downBindGroup!);
            pyrPass.dispatchWorkgroups(Math.ceil(lev.w / 16), Math.ceil(lev.h / 16));
          }
          // gaussBlurV fuses DoG computation (dogOut = sum - gaussPrev) for s >= 1.
          for (let s = 1; s < SIFT_SCALES; s++) {
            encodeBlurCached(lev, s);
          }
        }
        const firstExtSlots = encodeExtremaIntoPass(pyr, pyrPass, contrastThreshold, edgeThreshold);
        pyrPass.end();
        for (let i = 0; i < firstExtSlots.length; i++) {
          enc.copyBufferToBuffer(firstExtSlots[i].countBuf, 0, pyr.countStage, i * 16, 4);
        }
        if (wantPrewarm && prewarmOutBuf && prewarmStage) {
          enc.copyBufferToBuffer(prewarmOutBuf, 0, prewarmStage, 0, prewarmBytes);
        }
        device.queue.submit([enc.finish()]);
        const pass1ErrP = popScopes();

        let prewarmRgba: Uint8Array<ArrayBuffer> | undefined;
        let ext: Awaited<ReturnType<typeof readExtremaCounts>> | null = null;
        if (wantPrewarm && prewarmStage) {
          const readPrewarm = prewarmStage
            .mapAsync(GPUMapMode.READ, 0, prewarmBytes)
            .then(() => {
              const copy = new Uint8Array(new ArrayBuffer(prewarmBytes));
              copy.set(new Uint8Array(prewarmStage!.getMappedRange(0, prewarmBytes)));
              prewarmStage!.unmap();
              return copy;
            })
            .catch(() => undefined);
          [ext, prewarmRgba] = await Promise.all([
            readExtremaCounts(pyr, firstExtSlots).catch(() => null),
            readPrewarm,
          ]);
        } else {
          ext = await readExtremaCounts(pyr, firstExtSlots).catch(() => null);
        }
        const pass1Err = await pass1ErrP;
        if (pass1Err || !ext) {
          slot.dead = true;
          if (pass1Err) console.warn?.('[gpuSift] pass1 GPU error:', pass1Err.message);
          return null;
        }
        if (disposed) return null;

        const prewarmFields = prewarmRgba
          ? { prewarmRgba, prewarmWidth: prewarmW, prewarmHeight: prewarmH }
          : {};
        if (options.faintRetry !== false && ext.totalCands < faintThreshold) {
          // candBufs are overwritten in-place, so always accept retry counts unconditionally.
          pushScopes();
          const retryP = runExtremaPassForPyramid(pyr, contrastThreshold * 0.5, edgeThreshold).catch(() => null);
          const retryErrP = popScopes();
          const [retry, retryErr] = await Promise.all([retryP, retryErrP]);
          if (retryErr || !retry) {
            slot.dead = true;
            if (retryErr) console.warn?.('[gpuSift] faint-retry GPU error:', retryErr.message);
            return null;
          }
          ext = retry;
          if (disposed) return null;
        }

        // Assign orientations per non-empty (octave, scale) in ONE compute pass using cached bind groups.
        pushScopes();
        const oriJobs: Array<{ oct: number; scaleIdx: number; outBuf: GPUBuffer; countBuf: GPUBuffer }> = [];
        const oriEnc = device.createCommandEncoder();
        const oriPass = oriEnc.beginComputePass();
        oriPass.setPipeline(pipes.assignOrientations.pipeline);
        for (const slotExt of ext.perSlot) {
          if (slotExt.count === 0) continue;
          const lev = pyramid[slotExt.oct];
          const sIdx = slotExt.scaleIdx - 1;
          const countBuf = lev.oriCountBufs[sIdx];
          const outBuf = lev.oriOutBufs[sIdx];
          const pBuf = lev.oriParams[sIdx];
          device.queue.writeBuffer(countBuf, 0, zeroU32);
          const ab = new ArrayBuffer(48);
          const u = new Uint32Array(ab);
          const f = new Float32Array(ab);
          u[0] = lev.w;
          u[1] = lev.h;
          u[2] = slotExt.count;
          u[3] = MAX_ORIENTED_PER_SCALE;
          u[4] = slotExt.oct;
          u[5] = slotExt.scaleIdx;
          u[6] = maxOrientations;
          f[7] = lev.octaveScale;
          f[8] = targetW;
          f[9] = targetH;
          device.queue.writeBuffer(pBuf, 0, ab);

          oriPass.setBindGroup(0, lev.oriBindGroups[sIdx]);
          oriPass.dispatchWorkgroups(slotExt.count);
          oriJobs.push({ oct: slotExt.oct, scaleIdx: slotExt.scaleIdx, outBuf, countBuf });
        }
        oriPass.end();

        if (oriJobs.length === 0) {
          const emptyDesc = device.createBuffer({
            size: 16,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
          });
          const oriErr = await popScopes();
          if (oriErr) {
            emptyDesc.destroy();
            slot.dead = true;
            return null;
          }
          return {
            width: nativeW,
            height: nativeH,
            detectScale,
            count: 0,
            xyScaleRespAngle: new Float32Array(0),
            rgb: new Uint8Array(0),
            descriptorsU8: new Uint8Array(0),
            descU32Buf: emptyDesc,
            ...prewarmFields,
            ms: performance.now() - t0,
          };
        }

        const oriCountStage = pyr.oriCountStage;
        for (let i = 0; i < oriJobs.length; i++) {
          oriEnc.copyBufferToBuffer(oriJobs[i].countBuf, 0, oriCountStage, i * 16, 4);
        }
        device.queue.submit([oriEnc.finish()]);
        const oriErrP = popScopes();

        const oriCountOk = await oriCountStage
          .mapAsync(GPUMapMode.READ, 0, oriJobs.length * 16)
          .then(() => true)
          .catch(() => false);
        const oriErr = await oriErrP;
        if (oriErr || !oriCountOk) {
          if (oriCountOk) oriCountStage.unmap();
          slot.dead = true;
          if (oriErr) console.warn?.('[gpuSift] orientation GPU error:', oriErr.message);
          return null;
        }
        const oriCountsRaw = new Uint32Array(oriCountStage.getMappedRange(0, oriJobs.length * 16));
        const oriCounts = oriJobs.map((_, i) => Math.min(MAX_ORIENTED_PER_SCALE, oriCountsRaw[i * 4]));
        oriCountStage.unmap();
        if (disposed) return null;

        const totalOri = oriCounts.reduce((a, b) => a + b, 0);
        if (totalOri === 0) {
          const emptyDesc = device.createBuffer({
            size: 16,
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
          });
          return {
            width: nativeW,
            height: nativeH,
            detectScale,
            count: 0,
            xyScaleRespAngle: new Float32Array(0),
            rgb: new Uint8Array(0),
            descriptorsU8: new Uint8Array(0),
            descU32Buf: emptyDesc,
            ...prewarmFields,
            ms: performance.now() - t0,
          };
        }

        // Read back compact oriented keypoints (32 B each) in one contiguous staging buffer.
        pushScopes();
        const oriStageBytes = Math.max(16, totalOri * ORIENTED_BYTES);
        const oriStage = mkBuf(oriStageBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
        const readAllEnc = device.createCommandEncoder();
        const slotOffsets = new Int32Array(oriJobs.length);
        let stageByteCursor = 0;
        for (let i = 0; i < oriJobs.length; i++) {
          const c = oriCounts[i];
          slotOffsets[i] = stageByteCursor;
          if (c === 0) continue;
          const bytes = c * ORIENTED_BYTES;
          readAllEnc.copyBufferToBuffer(oriJobs[i].outBuf, 0, oriStage, stageByteCursor, bytes);
          stageByteCursor += bytes;
        }
        device.queue.submit([readAllEnc.finish()]);
        const readAllErrP = popScopes();

        const readAllOk = await oriStage
          .mapAsync(GPUMapMode.READ, 0, totalOri * ORIENTED_BYTES)
          .then(() => true)
          .catch(() => false);
        const readAllErr = await readAllErrP;
        if (readAllErr || !readAllOk) {
          if (readAllOk) oriStage.unmap();
          slot.dead = true;
          return null;
        }
        const allKps = new Float32Array(totalOri * 8);
        allKps.set(new Float32Array(oriStage.getMappedRange(0, totalOri * ORIENTED_BYTES)));
        oriStage.unmap();
        if (disposed) return null;
        const allSlot = new Int32Array(totalOri);
        let cursor = 0;
        for (let i = 0; i < oriJobs.length; i++) {
          const c = oriCounts[i];
          if (c === 0) continue;
          allSlot.fill(i, cursor, cursor + c);
          cursor += c;
        }

        const order = new Int32Array(totalOri);
        for (let i = 0; i < totalOri; i++) order[i] = i;
        // Always sort deterministically so keypoint indices don't depend on GPU atomic order.
        order.sort((a, b) => {
          const ba = a * 8;
          const bb = b * 8;
          const dr = allKps[bb + 3] - allKps[ba + 3];
          if (dr !== 0) return dr;
          const dx = allKps[ba + 4] - allKps[bb + 4];
          if (dx !== 0) return dx;
          const dy = allKps[ba + 5] - allKps[bb + 5];
          if (dy !== 0) return dy;
          const ds = allKps[ba + 6] - allKps[bb + 6];
          if (ds !== 0) return ds;
          return allKps[ba + 7] - allKps[bb + 7];
        });
        const finalCount = Math.min(totalOri, maxKeypoints);

        // Group surviving keypoints by (octave, scale) and extract packed uint8 RootSIFT directly into descU32Buf.
        const grouped = new Map<number, number[]>();
        for (let i = 0; i < finalCount; i++) {
          const gIdx = order[i];
          const sId = allSlot[gIdx];
          let arr = grouped.get(sId);
          if (!arr) {
            arr = [];
            grouped.set(sId, arr);
          }
          arr.push(gIdx);
        }

        pushScopes();
        const descBytes = Math.max(16, finalCount * SIFT_DESC_LEN);
        descU32Buf = device.createBuffer({
          size: descBytes,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
        });
        const xyScaleRespAngle = new Float32Array(finalCount * SIFT_KP_STRIDE);
        const rgbCoords = new Float32Array(finalCount * 2);
        const geomScale = Math.sqrt(scaleX * scaleY);
        const descEnc = device.createCommandEncoder();
        const descPass = descEnc.beginComputePass();
        descPass.setPipeline(pipes.extractRootSiftU8.pipeline);
        let outCursor = 0;

        for (const [sId, indices] of grouped) {
          const job = oriJobs[sId];
          const lev = pyramid[job.oct];
          const nGrp = indices.length;
          const grpKps = new Float32Array(nGrp * 8);
          for (let j = 0; j < nGrp; j++) {
            const gIdx = indices[j];
            const srcBase = gIdx * 8;
            grpKps.set(allKps.subarray(srcBase, srcBase + 8), j * 8);
            const kpIdx = outCursor + j;
            const dstBase = kpIdx * SIFT_KP_STRIDE;
            const nx = backMapCenterAligned(allKps[srcBase + 4], scaleX);
            const ny = backMapCenterAligned(allKps[srcBase + 5], scaleY);
            xyScaleRespAngle[dstBase] = nx;
            xyScaleRespAngle[dstBase + 1] = ny;
            xyScaleRespAngle[dstBase + 2] = allKps[srcBase + 6] / geomScale;
            xyScaleRespAngle[dstBase + 3] = allKps[srcBase + 3];
            xyScaleRespAngle[dstBase + 4] = allKps[srcBase + 7];
            rgbCoords[kpIdx * 2] = nx;
            rgbCoords[kpIdx * 2 + 1] = ny;
          }
          const grpKpBuf = mkBuf(grpKps.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
          device.queue.writeBuffer(grpKpBuf, 0, grpKps);
          const dPBuf = mkBuf(32, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
          device.queue.writeBuffer(dPBuf, 0, new Uint32Array([lev.w, lev.h, nGrp, job.oct, job.scaleIdx, outCursor, 0, 0]));

          descPass.setBindGroup(
            0,
            device.createBindGroup({
              layout: pipes.extractRootSiftU8.layout,
              entries: [
                { binding: 26, resource: { buffer: dPBuf } },
                { binding: 27, resource: { buffer: lev.gauss[job.scaleIdx] } },
                { binding: 28, resource: { buffer: grpKpBuf } },
                { binding: 29, resource: { buffer: descU32Buf } },
              ],
            }),
          );
          descPass.dispatchWorkgroups(nGrp);
          outCursor += nGrp;
        }

        const rgbPBuf = mkBuf(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
        device.queue.writeBuffer(rgbPBuf, 0, new Uint32Array([finalCount, nativeW, nativeH, 0]));
        const rgbCoordsBuf = mkBuf(rgbCoords.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
        device.queue.writeBuffer(rgbCoordsBuf, 0, rgbCoords);
        const rgbBytes = finalCount * 4;
        const rgbOutBuf = mkBuf(rgbBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
        const rgbStage = mkBuf(rgbBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);

        descPass.setPipeline(pipes.sampleKeypointRgb.pipeline);
        descPass.setBindGroup(
          0,
          device.createBindGroup({
            layout: pipes.sampleKeypointRgb.layout,
            entries: [
              { binding: 30, resource: { buffer: rgbPBuf } },
              { binding: 1, resource: inputTex.createView() },
              { binding: 2, resource: pipes.sampler },
              { binding: 31, resource: { buffer: rgbCoordsBuf } },
              { binding: 32, resource: { buffer: rgbOutBuf } },
            ],
          }),
        );
        descPass.dispatchWorkgroups(Math.ceil(finalCount / 64));
        descPass.end();
        descEnc.copyBufferToBuffer(rgbOutBuf, 0, rgbStage, 0, rgbBytes);

        const descStage = mkBuf(finalCount * SIFT_DESC_LEN, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
        descEnc.copyBufferToBuffer(descU32Buf, 0, descStage, 0, finalCount * SIFT_DESC_LEN);
        device.queue.submit([descEnc.finish()]);
        const descErrP = popScopes();

        const [descOk, rgbOk] = await Promise.all([
          descStage.mapAsync(GPUMapMode.READ, 0, finalCount * SIFT_DESC_LEN).then(() => true).catch(() => false),
          rgbStage.mapAsync(GPUMapMode.READ, 0, rgbBytes).then(() => true).catch(() => false),
        ]);
        const descErr = await descErrP;
        if (descErr || !descOk || !rgbOk) {
          if (descOk) descStage.unmap();
          if (rgbOk) rgbStage.unmap();
          slot.dead = true;
          if (descErr) console.warn?.('[gpuSift] descriptor GPU error:', descErr.message);
          return null;
        }
        const descriptorsU8 = new Uint8Array(finalCount * SIFT_DESC_LEN);
        descriptorsU8.set(new Uint8Array(descStage.getMappedRange(0, finalCount * SIFT_DESC_LEN)));
        descStage.unmap();
        const packedRgb = new Uint32Array(rgbStage.getMappedRange(0, rgbBytes));
        const rgb = new Uint8Array(finalCount * 3);
        for (let i = 0; i < finalCount; i++) {
          const p = packedRgb[i];
          rgb[i * 3] = p & 0xff;
          rgb[i * 3 + 1] = (p >>> 8) & 0xff;
          rgb[i * 3 + 2] = (p >>> 16) & 0xff;
        }
        rgbStage.unmap();

        descTransferred = true;
        return {
          width: nativeW,
          height: nativeH,
          detectScale,
          count: finalCount,
          xyScaleRespAngle,
          rgb,
          descriptorsU8,
          descU32Buf,
          ...prewarmFields,
          ms: performance.now() - t0,
        };
      } catch (err) {
        slot.dead = true;
        console.warn?.('[gpuSift] detection failed:', err);
        return null;
      } finally {
        if (scopesActive > 0) await popScopes();
        if (!descTransferred) descU32Buf?.destroy();
        for (const b of owned) b.destroy();
        releaseSlot(slot);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      while (waitQueue.length > 0) {
        waitQueue.shift()!(null);
      }
      while (freeSlots.length > 0) {
        destroySlotResources(freeSlots.pop()!);
      }
      destroyKernelsIfIdle();
    },
  };
}
