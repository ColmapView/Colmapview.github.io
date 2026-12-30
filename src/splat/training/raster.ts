import { type ActiveBatch, createBins } from './bins';
import {
  type BufferSlice, COMMON, createDynamicPipeline, createFrameBindGroupCache,
  FRAME_BYTES, type KernelContext, type Population,
} from './kernels';
import rasterWgsl from './raster.wgsl?raw';
import rasterBackwardSubgroupsWgsl from './rasterBackwardSubgroups.wgsl?raw';

// Toggle optional shader-f16 packed TileSplat (48 B -> 32 B) for render and subgroup backward.
const ENABLE_F16_RASTER = true;
// Toggle optional single-warp half-tile backwardWarp32 (@workgroup_size(32), sgMin==sgMax==32).
const ENABLE_WARP32_BACKWARD = true;

// Full-resolution compositing and fused 7x7 SSIM; only the reverse traversal is sparse.
// The sort scratch holds the acceptance bits for complete 64-splat batches.
const RASTER = `${COMMON}\n${rasterWgsl}`;

// Optional subgroup-reduced backward and loss kernels compiled only when 'subgroups' is enabled.
// Single-bank atomic partials (64 * 13 * 4 B) + ping-pong atomic batchHits for backward, and
// sgSize-agnostic barrier-free subgroupAdd + subgroupElect atomic reduction for lossSubgroups.
const BACKWARD_SUBGROUPS = `enable subgroups;\n${COMMON}\n${rasterBackwardSubgroupsWgsl}`;

function replaceExact(src: string, target: string, replacement: string): string {
  if (!src.includes(target)) throw new Error(`f16 WGSL transform missed target: ${target.slice(0, 64)}`);
  return src.replace(target, replacement);
}

function replaceAllExact(src: string, target: string, replacement: string): string {
  if (!src.includes(target)) throw new Error(`f16 WGSL transform missed target: ${target.slice(0, 64)}`);
  return src.replaceAll(target, replacement);
}

// Pack color (vec4<f16>) + halfLimit/qLimit (f16) into a 32 B TileSplat (down from 48 B)
// while keeping center, lower, q, exp2, t, and accumulators in full f32.
function buildRenderF16(): string {
  const cutoff = rasterWgsl.indexOf('// Fused single-pass 7x7 separable SSIM');
  if (cutoff < 0) throw new Error('f16 WGSL transform could not find render section boundary');
  let s = rasterWgsl.slice(0, cutoff);
  s = replaceExact(s, `struct TileSplat {
  center: vec2f,
  halfLimit: f32,
  qLimit: f32,   // packed into free 4-byte padding at offset 12 (size remains 48 B)
  lower: vec3f,
  id: u32,
  color: vec4f,
}`, `struct TileSplat {
  center: vec2f,
  color: vec4<f16>,
  lowerX: f32,
  lowerY: f32,
  lowerZ: f32,
  halfLimit: f16,
  qLimit: f16,
}`);
  s = replaceExact(s, `fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  // Read subtraction-free Cholesky factor L directly from Projected.conic.xyz.
  var lower = p.conic.xyz;
  var halfLimit = 0.0;
  var qLimit = 0.0;
  if (forward) {
    // p.conic.w = sqrt(2*ln(255*alpha) * cov.z) + 0.01; add 3.5 for half-tile rows.
    halfLimit = p.conic.w + 3.5;
    // Keep L unscaled so q = dot(w, w) matches bins.wgsl and backward() bit-for-bit.
    qLimit = 2.0 * log(255.0 * p.color.w) + 0.0002;
  }
  cache[lane] = TileSplat(p.center.xy, halfLimit, qLimit, lower, id, p.color);
}`, `fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  var halfLimit = f16(0.0);
  var qLimit = f16(0.0);
  if (forward) {
    // Round limits slightly up so f16 quantization never drops a live splat.
    halfLimit = f16(min(65500.0, (p.conic.w + 3.5) * 1.002 + 0.0625));
    let rawQLimit = 2.0 * log(255.0 * p.color.w) + 0.0002;
    qLimit = select(f16(-1.0), f16(min(65500.0, rawQLimit * 1.002 + 0.02)), rawQLimit >= 0.0);
  }
  cache[lane] = TileSplat(
    p.center.xy,
    vec4<f16>(clamp(p.color, vec4f(-65500.0), vec4f(65500.0))),
    p.conic.x, p.conic.y, p.conic.z,
    halfLimit, qLimit,
  );
}`);
  s = replaceAllExact(s, 'if (abs(g.center.y - halfY) > g.halfLimit) { continue; }',
    'if (abs(g.center.y - halfY) > f32(g.halfLimit)) { continue; }');
  s = replaceAllExact(s, 'let u0 = dot(g.lower.xy, d);',
    'let gLower = vec3f(g.lowerX, g.lowerY, g.lowerZ);\n        let u0 = dot(gLower.xy, d);');
  s = replaceAllExact(s, 'let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-0.7213475204444817 * q));',
    'let gColor = vec4f(g.color);\n        let alpha = min(vec4f(MAX_ALPHA), gColor.w * exp2(-0.7213475204444817 * q));');
  s = replaceAllExact(s, 'g.lower.x', 'gLower.x');
  s = replaceAllExact(s, 'g.lower.y', 'gLower.y');
  s = replaceAllExact(s, 'g.lower.z', 'gLower.z');
  s = replaceAllExact(s, 'g.qLimit', 'f32(g.qLimit)');
  s = replaceAllExact(s, 'g.color.rgb', 'gColor.rgb');
  return `enable f16;\n${COMMON}\n${s}`;
}

function buildBackwardSubgroupsF16(): string {
  let s = rasterBackwardSubgroupsWgsl;
  s = replaceExact(s, `struct TileSplat {
  lower: vec3f,
  id: u32,
  color: vec4f,
  center: vec2f,
}`, `struct TileSplat {
  center: vec2f,
  color: vec4<f16>,
  lowerX: f32,
  lowerY: f32,
  lowerZ: f32,
  id: u32,
}`);
  s = replaceExact(s, 'cache[lane] = TileSplat(p.conic.xyz, id, p.color, p.center.xy);',
    'cache[lane] = TileSplat(p.center.xy, vec4<f16>(clamp(p.color, vec4f(-65500.0), vec4f(65500.0))), p.conic.x, p.conic.y, p.conic.z, id);');
  s = replaceAllExact(s, 'let g = cache[k];\n          let d = pixel0 - g.center;',
    'let g = cache[k];\n          let gColor = vec4f(g.color);\n          let gLower = vec3f(g.lowerX, g.lowerY, g.lowerZ);\n          let d = pixel0 - g.center;');
  s = replaceAllExact(s, 'g.color.w', 'gColor.w');
  s = replaceAllExact(s, 'g.color.rgb', 'gColor.rgb');
  s = replaceAllExact(s, 'g.lower.xy', 'gLower.xy');
  s = replaceAllExact(s, 'g.lower.yz', 'gLower.yz');
  s = replaceAllExact(s, 'g.lower.x', 'gLower.x');
  s = replaceAllExact(s, 'g.lower.y', 'gLower.y');
  s = replaceAllExact(s, 'g.lower.z', 'gLower.z');
  return `enable subgroups;\nenable f16;\n${COMMON}\n${s}`;
}

export type RasterController = {
  (encoder: GPUCommandEncoder, count: Population, width: number, height: number): void;
  clearBins: (encoder: GPUCommandEncoder, count: Population, width: number, height: number) => void;
  clearBinsInPass: (pass: GPUComputePassEncoder, frameSlice?: BufferSlice, clearStats?: boolean) => void;
  dispatchInPass: (
    pass: GPUComputePassEncoder,
    count: Population,
    width: number,
    height: number,
    frameSlice?: BufferSlice,
    photoSlice?: BufferSlice,
    active?: ActiveBatch,
    track?: boolean,
  ) => void;
};

export async function createRaster(ctx: KernelContext): Promise<RasterController> {
  const { device } = ctx;
  const label = '3DGS tile raster and gradients';
  let fallbackModule: GPUShaderModule | undefined;
  const getFallbackModule = (): GPUShaderModule => {
    fallbackModule ??= device.createShaderModule({ label, code: RASTER });
    return fallbackModule;
  };
  const pixels = ctx.photoBytes / 4;
  const storage = (name: string, size: number) => ctx.createBuffer({
    label: name, size, usage: GPUBufferUsage.STORAGE,
  });
  const binsPromise = createBins(ctx);
  const renderedBuf = storage('Rendered RGB', pixels * 12);
  const raysBuf = storage('Supervised rays', ctx.maxTiles * 64 * 96);

  const types: GPUBufferBindingType[] = [
    'uniform', 'read-only-storage', 'read-only-storage', 'read-only-storage', 'read-only-storage',
    'storage', 'storage', 'storage', 'storage', 'storage', 'read-only-storage', 'storage',
    'read-only-storage', 'storage', 'storage',
  ];
  const makeSpecs = (buffers: GPUBuffer[], bindings: number[], readonlyMasksAndRays = false, readonlyImage = false) => bindings.map(binding => ({
    binding,
    buffer: buffers[binding],
    type: (readonlyMasksAndRays && (binding === 7 || binding === 9)) || (readonlyImage && binding === 8)
      ? 'read-only-storage' as const
      : types[binding],
    dynamic: binding === 0 || binding === 4,
    size: binding === 0 ? FRAME_BYTES : binding === 4 ? ctx.photoBytes : undefined,
  }));

  const bins = await binsPromise;
  const exposureEnabled = Boolean(ctx.exposureCompensation);
  const viewCount = Math.max(1, ctx.viewCount ?? 1);
  const exposureSize = exposureEnabled ? viewCount * 12 * 4 : 64;
  const viewExposuresBuf = ctx.createBuffer({
    label: 'Per-view affine exposures',
    size: exposureSize,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    ...(exposureEnabled ? { mappedAtCreation: true } : {}),
  });
  if (exposureEnabled) {
    const expInit = new Float32Array(viewExposuresBuf.getMappedRange());
    for (let v = 0; v < viewCount; v++) {
      const b = v * 12;
      expInit[b] = 1;
      expInit[b + 5] = 1;
      expInit[b + 10] = 1;
    }
    viewExposuresBuf.unmap();
  }
  const exposureGradBuf = storage('Exposure gradient accumulator', 64);
  const exposureMomentsBuf = storage('Exposure Adam moments', exposureEnabled ? viewCount * 28 * 4 : 64);
  const buffers = [
    ctx.frame, ctx.projected, bins.ranges, bins.pairs, ctx.target, ctx.gradients, ctx.stats, bins.scratch,
    renderedBuf, raysBuf, bins.tileOrder, raysBuf, viewExposuresBuf, exposureGradBuf, exposureMomentsBuf,
  ];
  const compile = (
    entryPoint: string,
    bindings: number[],
    mod?: GPUShaderModule,
    readonlyMasksAndRays = false,
    readonlyImage = false,
    constants?: Record<string, number>,
  ) =>
    createDynamicPipeline(
      device,
      entryPoint,
      mod ?? getFallbackModule(),
      entryPoint,
      makeSpecs(buffers, bindings, readonlyMasksAndRays, readonlyImage),
      constants,
    );

  function compileWithFallback(
    modLabel: string,
    codeBuilder: () => string,
    entryPoint: string,
    bindings: number[],
    fallback: () => Promise<GPUComputePipeline>,
    readonlyMasksAndRays = false,
  ): Promise<GPUComputePipeline> {
    let fellBack = false;
    device.pushErrorScope('validation');
    let p: Promise<GPUComputePipeline>;
    try {
      const mod = device.createShaderModule({ label: modLabel, code: codeBuilder() });
      p = compile(entryPoint, bindings, mod, readonlyMasksAndRays).catch(error => {
        if (!(error instanceof GPUPipelineError)) throw error;
        fellBack = true;
        return fallback();
      });
    } catch {
      fellBack = true;
      p = fallback();
    }
    const validation = device.popErrorScope();
    return p.then(async pipeline => {
      const error = await validation;
      if (error && !fellBack) {
        return fallback();
      }
      return pipeline;
    }, async error => {
      await validation;
      throw error;
    });
  }

  const useSubgroups = Boolean(device.features?.has('subgroups'));
  const useBackwardSubgroups = useSubgroups;
  const useLossSubgroups = useSubgroups;
  const useWarp32 = ENABLE_WARP32_BACKWARD && useBackwardSubgroups && ctx.subgroupMinSize >= 32;
  // Pair forward and backward precision: only enable f16 in render when backward also runs in f16.
  const useF16 = ENABLE_F16_RASTER && useBackwardSubgroups && Boolean(device.features?.has('shader-f16'));
  const renderBindings = [0, 1, 2, 3, 7, 8, 9, 10];
  const lossBindings = [0, 4, 6, 8, 9, 12, 13];
  const lossSubgroupsBindings = [0, 4, 6, 8, 11, 12, 13];
  const backwardBindings = [0, 1, 2, 3, 5, 7, 9, 10];

  let renderIsF16 = false;
  const renderPromise = useF16
    ? (() => {
      renderIsF16 = true;
      return compileWithFallback(
        `${label} render (f16)`,
        buildRenderF16,
        'render',
        renderBindings,
        () => {
          renderIsF16 = false;
          return compile('render', renderBindings);
        },
      );
    })()
    : compile('render', renderBindings);

  // Share a single subgroups module between backward and lossSubgroups so capture/audit
  // sees one rasterBackwardSubgroups specialization (enable f16 does not alter lossSubgroups).
  let sharedSubgroupsMod: GPUShaderModule | undefined;
  let sharedSubgroupsF32Mod: GPUShaderModule | undefined;
  const createSharedSubgroupsMod = (wantF16: boolean): GPUShaderModule => {
    if (wantF16) {
      sharedSubgroupsMod ??= device.createShaderModule({ label: `${label} (subgroups f16)`, code: buildBackwardSubgroupsF16() });
      return sharedSubgroupsMod;
    }
    sharedSubgroupsF32Mod ??= device.createShaderModule({ label: `${label} (subgroups)`, code: BACKWARD_SUBGROUPS });
    return sharedSubgroupsF32Mod;
  };
  function compileFromModuleWithFallback(
    modBuilder: () => GPUShaderModule,
    entryPoint: string,
    bindings: number[],
    fallback: () => Promise<GPUComputePipeline>,
    readonlyMasksAndRays = false,
    readonlyImage = false,
    constants?: Record<string, number>,
  ): Promise<GPUComputePipeline> {
    let fellBack = false;
    device.pushErrorScope('validation');
    let p: Promise<GPUComputePipeline>;
    try {
      const mod = modBuilder();
      p = compile(entryPoint, bindings, mod, readonlyMasksAndRays, readonlyImage, constants).catch(error => {
        if (!(error instanceof GPUPipelineError)) throw error;
        fellBack = true;
        return fallback();
      });
    } catch {
      fellBack = true;
      p = fallback();
    }
    const validation = device.popErrorScope();
    return p.then(async pipeline => {
      const error = await validation;
      if (error && !fellBack) {
        return fallback();
      }
      return pipeline;
    }, async error => {
      await validation;
      throw error;
    });
  }

  const sgWide = ctx.subgroupMinSize >= 12 ? 1 : 0;
  let backwardReadonly = false;
  let backwardIsF16 = false;
  let backwardIsWarp32 = false;
  const compileBackwardSubgroupsF32 = (trackMode = 2) => compileFromModuleWithFallback(
    () => createSharedSubgroupsMod(false),
    'backward',
    backwardBindings,
    () => {
      backwardReadonly = false;
      backwardIsWarp32 = false;
      return compile('backward', backwardBindings);
    },
    true,
    false,
    { SG_WIDE: sgWide, TRACK_MODE: trackMode },
  );
  const compileBackwardWarp32F32 = (trackMode = 2) => compileFromModuleWithFallback(
    () => createSharedSubgroupsMod(false),
    'backwardWarp32',
    backwardBindings,
    () => {
      backwardIsWarp32 = false;
      return compileBackwardSubgroupsF32(trackMode);
    },
    true,
    false,
    { SG_WIDE: sgWide, TRACK_MODE: trackMode },
  );
  let backwardPromise: Promise<GPUComputePipeline>;
  let backwardNoTrackPromise: Promise<GPUComputePipeline> | null = null;
  if (useWarp32) {
    backwardReadonly = true;
    backwardIsWarp32 = true;
    backwardPromise = useF16
      ? (() => {
        backwardIsF16 = true;
        return compileFromModuleWithFallback(
          () => createSharedSubgroupsMod(true),
          'backwardWarp32',
          backwardBindings,
          () => {
            backwardIsF16 = false;
            return compileBackwardWarp32F32(1);
          },
          true,
          false,
          { SG_WIDE: sgWide, TRACK_MODE: 1 },
        );
      })()
      : compileBackwardWarp32F32(1);
    backwardNoTrackPromise = useF16
      ? compileFromModuleWithFallback(
        () => createSharedSubgroupsMod(true),
        'backwardWarp32',
        backwardBindings,
        () => compileBackwardWarp32F32(0),
        true,
        false,
        { SG_WIDE: sgWide, TRACK_MODE: 0 },
      )
      : compileBackwardWarp32F32(0);
  } else if (useBackwardSubgroups) {
    backwardReadonly = true;
    backwardPromise = useF16
      ? (() => {
        backwardIsF16 = true;
        return compileFromModuleWithFallback(
          () => createSharedSubgroupsMod(true),
          'backward',
          backwardBindings,
          () => {
            backwardIsF16 = false;
            return compileBackwardSubgroupsF32(1);
          },
          true,
          false,
          { SG_WIDE: sgWide, TRACK_MODE: 1 },
        );
      })()
      : compileBackwardSubgroupsF32(1);
    backwardNoTrackPromise = useF16
      ? compileFromModuleWithFallback(
        () => createSharedSubgroupsMod(true),
        'backward',
        backwardBindings,
        () => compileBackwardSubgroupsF32(0),
        true,
        false,
        { SG_WIDE: sgWide, TRACK_MODE: 0 },
      )
      : compileBackwardSubgroupsF32(0);
  } else {
    backwardPromise = compile('backward', backwardBindings);
  }
  let activeLossBindings = lossBindings;
  let lossReadonlyImage = false;
  let lossPromise: Promise<GPUComputePipeline>;
  if (useLossSubgroups) {
    activeLossBindings = lossSubgroupsBindings;
    lossReadonlyImage = true;
    const compileLossSubgroupsF32 = () => compileFromModuleWithFallback(
      () => createSharedSubgroupsMod(false),
      'lossSubgroups',
      lossSubgroupsBindings,
      () => {
        activeLossBindings = lossBindings;
        lossReadonlyImage = false;
        return compile('loss', lossBindings);
      },
      false,
      true,
    );
    lossPromise = useF16 && useBackwardSubgroups
      ? compileFromModuleWithFallback(
        () => createSharedSubgroupsMod(true),
        'lossSubgroups',
        lossSubgroupsBindings,
        compileLossSubgroupsF32,
        false,
        true,
      )
      : compileLossSubgroupsF32();
  } else {
    lossPromise = compile('loss', lossBindings);
  }
  const exposureUpdatePromise = exposureEnabled
    ? (() => {
      const expMod = device.createShaderModule({
        label: 'Per-view exposure Adam update',
        code: `${COMMON}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(12) var<storage, read_write> viewExposures: array<f32>;
@group(0) @binding(13) var<storage, read_write> exposureGrad: array<atomic<i32>>;
@group(0) @binding(14) var<storage, read_write> exposureMoments: array<f32>;

@compute @workgroup_size(12)
fn updateExposure(@builtin(local_invocation_index) lane: u32) {
  if (frame.exposureEnabled == 0u || frame.viewIndex >= frame.exposureViewCount) { return; }
  let v = frame.viewIndex;
  let row = lane >> 2u;
  let col = lane & 3u;
  let isDiag = row == col;
  let idVal = select(0.0, 1.0, isDiag);
  let gRaw = f32(atomicExchange(&exposureGrad[lane], 0)) * (1.0 / 16777216.0);
  let cur = viewExposures[v * 12u + lane];
  let g = gRaw + 0.02 * (cur - idVal);
  let mBase = v * 28u;
  let t = exposureMoments[mBase + 24u] + 1.0;
  workgroupBarrier();
  if (lane == 0u) { exposureMoments[mBase + 24u] = t; }
  let m = 0.9 * exposureMoments[mBase + lane] + 0.1 * g;
  let vv = 0.999 * exposureMoments[mBase + 12u + lane] + 0.001 * g * g;
  exposureMoments[mBase + lane] = m;
  exposureMoments[mBase + 12u + lane] = vv;
  let lr = 0.002 * frame.lrScale;
  let bc1 = 1.0 - pow(0.9, t);
  let bc2 = 1.0 - pow(0.999, t);
  let delta = lr * (m / bc1) / (sqrt(vv / bc2) + 1e-8);
  let lo = select(-0.25, 0.5, isDiag);
  let hi = select(0.25, 2.0, isDiag);
  viewExposures[v * 12u + lane] = clamp(cur - delta, lo, hi);
  if (frame.step % 25u == 0u && frame.exposureViewCount >= 2u) {
    workgroupBarrier();
    let vc = frame.exposureViewCount;
    var sumDrift = 0.0;
    for (var k = 0u; k < vc; k++) {
      sumDrift += viewExposures[k * 12u + lane] - idVal;
    }
    let meanDrift = sumDrift / f32(vc);
    for (var k = 0u; k < vc; k++) {
      let idx = k * 12u + lane;
      viewExposures[idx] = clamp(viewExposures[idx] - meanDrift, lo, hi);
    }
  }
}`,
      });
      return createDynamicPipeline(
        device,
        'updateExposure',
        expMod,
        'updateExposure',
        [
          { binding: 0, buffer: ctx.frame, type: 'uniform', dynamic: true, size: FRAME_BYTES },
          { binding: 12, buffer: viewExposuresBuf, type: 'storage' },
          { binding: 13, buffer: exposureGradBuf, type: 'storage' },
          { binding: 14, buffer: exposureMomentsBuf, type: 'storage' },
        ],
      );
    })()
    : Promise.resolve(null);
  const resolved = await Promise.all([
    renderPromise,
    lossPromise,
    backwardPromise,
    backwardNoTrackPromise ?? Promise.resolve(null),
    exposureUpdatePromise,
  ]);
  let render = resolved[0];
  const loss = resolved[1];
  let backward = resolved[2];
  let backwardNoTrack = resolved[3];
  const exposureUpdate = resolved[4];
  // Guarantee forward & backward agree identically on MIN_ALPHA acceptance precision.
  if (renderIsF16 !== backwardIsF16) {
    if (renderIsF16) {
      render = await compile('render', renderBindings);
      renderIsF16 = false;
    } else if (backwardIsF16) {
      backward = await compileBackwardSubgroupsF32(1);
      backwardNoTrack = await compileBackwardSubgroupsF32(0);
      backwardIsF16 = false;
    }
  }

  function makeKernel(pipeline: GPUComputePipeline, bindings: number[], readonlyMasksAndRays = false, readonlyImage = false) {
    const specs = makeSpecs(buffers, bindings, readonlyMasksAndRays, readonlyImage);
    const hasPhoto = bindings.includes(4);
    const cache = createFrameBindGroupCache(device, pipeline, specs, pipeline.label);
    return (pass: GPUComputePassEncoder, x: number, y: number, frameSlice?: BufferSlice, photoSlice?: BufferSlice) => {
      const f = frameSlice?.buffer ?? ctx.frame;
      const fOff = frameSlice?.offset ?? 0;
      pass.setPipeline(pipeline);
      if (hasPhoto) {
        const p = photoSlice?.buffer ?? ctx.target;
        const pOff = photoSlice?.offset ?? 0;
        pass.setBindGroup(0, cache.get(f, p), [fOff, pOff]);
      } else {
        pass.setBindGroup(0, cache.get(f), [fOff]);
      }
      pass.dispatchWorkgroups(x, y);
    };
  }
  function makeIndirectKernel(
    pipeline: GPUComputePipeline,
    bindings: number[],
    readonlyMasksAndRays = false,
    indirectOffset = 0,
  ) {
    const specs = makeSpecs(buffers, bindings, readonlyMasksAndRays);
    const cache = createFrameBindGroupCache(device, pipeline, specs, pipeline.label);
    return (pass: GPUComputePassEncoder, indirect: GPUBuffer, frameSlice?: BufferSlice) => {
      const f = frameSlice?.buffer ?? ctx.frame;
      const fOff = frameSlice?.offset ?? 0;
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, cache.get(f), [fOff]);
      pass.dispatchWorkgroupsIndirect(indirect, indirectOffset);
    };
  }
  const backwardDispatchOffset = backwardIsWarp32 ? 16 : 0;
  const forward = makeKernel(render, renderBindings);
  const supervise = makeKernel(loss, activeLossBindings, false, lossReadonlyImage);
  const reverseIndirect = makeIndirectKernel(backward, backwardBindings, backwardReadonly, backwardDispatchOffset);
  const reverseNoTrackIndirect = backwardNoTrack && backwardReadonly
    ? makeIndirectKernel(backwardNoTrack, backwardBindings, backwardReadonly, backwardDispatchOffset)
    : reverseIndirect;
  const updateExp = exposureUpdate
    ? makeKernel(exposureUpdate, [0, 12, 13, 14])
    : undefined;
  function dispatchRaster(
    pass: GPUComputePassEncoder,
    width: number,
    height: number,
    frameSlice?: BufferSlice,
    photoSlice?: BufferSlice,
    track?: boolean,
  ) {
    const columns = Math.ceil(width / 16);
    const tiles = Math.ceil(height / 16);
    forward(pass, columns * tiles, 1, frameSlice);
    supervise(pass, columns, tiles * 2, frameSlice, photoSlice);
    if (updateExp) updateExp(pass, 1, 1, frameSlice);
    (track === false ? reverseNoTrackIndirect : reverseIndirect)(pass, bins.rasterDispatch, frameSlice);
  }
  const run = ((encoder, count, width, height) => {
    bins.bin(encoder, count, width, height);
    const pass = encoder.beginComputePass({ label });
    dispatchRaster(pass, width, height);
    pass.end();
  }) as RasterController;
  run.clearBins = bins.clear;
  run.clearBinsInPass = bins.clearInPass;
  run.dispatchInPass = (pass, count, width, height, frameSlice, photoSlice, active, track) => {
    bins.dispatch(pass, count, frameSlice, active);
    dispatchRaster(pass, width, height, frameSlice, photoSlice, track);
  };
  return run;
}
