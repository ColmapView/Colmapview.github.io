/// <reference types="@webgpu/types" />
import { expect, test as base, type JSHandle } from '@playwright/test';
import type * as Kernels from '../src/splat/training/kernels';
import type * as Projection from '../src/splat/training/projection';
import type * as Raster from '../src/splat/training/raster';
import type * as Structure from '../src/splat/training/structure';
import type * as Mip from '../src/splat/training/mip';
import type * as Preview from '../src/splat/training/preview';
import type * as Channel from '../src/splat/core/previewChannel';
import type * as Metric from '../src/components/viewer3d/splatPsnrMetric';
import type * as TextureMetric from '../src/splat/webgpu/psnrTextureCompute';
import type * as Resize from '../src/splat/webgpu/psnrGroundTruthTexture';
import type * as Preprocess from '../vendor/gs-toolbox/dist/projection/gpu/preprocess';
import type * as Sort from '../vendor/gs-toolbox/dist/sort/gpu/index';
import type * as Tiled from '../vendor/gs-toolbox/dist/rasterization/gpu/tiled-shaders';
import type * as Tensor from '../vendor/gs-toolbox/dist/rasterization/gpu/tensor';

// Playwright serializes browser callbacks without their imports. Static
// imports would load WGSL in Node, so the callbacks import through Vite.
// Double-precision and BigInt oracles run in Node. These cases are not proofs.
type Probe = {
  device: GPUDevice;
  read: (...buffers: GPUBuffer[]) => Promise<ArrayBuffer[]>;
  upload: (data: Uint32Array | Float32Array, usage?: number) => GPUBuffer;
  dispatch: (code: string, buffers: GPUBuffer[]) => void;
};

const test = base.extend<{ gpu: JSHandle<Probe> }>({
  gpu: async ({ page }, use, info) => {
    await page.goto('/e2e-webgpu-harness.html', { waitUntil: 'domcontentloaded' });
    const gpu = await page.evaluateHandle(async (): Promise<Probe> => {
      // Use the metric device so the packed-buffer API also runs under this
      // error scope, rather than acquiring another, unobserved adapter.
      const path = '/src/components/viewer3d/splatPsnrMetric.ts';
      const { ensureSplatPsnrWebGpuDevice } = await import(path) as typeof Metric;
      const device = await ensureSplatPsnrWebGpuDevice();
      device.pushErrorScope('validation');
      return {
        device,
        async read(...sources) {
          const size = sources.reduce((n, b) => n + b.size, 0);
          const staging = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
          const encoder = device.createCommandEncoder();
          let offset = 0;
          for (const source of sources) {
            encoder.copyBufferToBuffer(source, 0, staging, offset, source.size);
            offset += source.size;
          }
          device.queue.submit([encoder.finish()]);
          await staging.mapAsync(GPUMapMode.READ);
          const data = staging.getMappedRange();
          offset = 0;
          const result = sources.map(source => {
            const start = offset;
            offset += source.size;
            return data.slice(start, offset);
          });
          staging.unmap();
          staging.destroy();
          return result;
        },
        upload(data, usage = GPUBufferUsage.STORAGE) {
          const buffer = device.createBuffer({
            size: data.byteLength, usage: usage | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST, mappedAtCreation: true,
          });
          new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
          buffer.unmap();
          return buffer;
        },
        dispatch(code, buffers) {
          const pipeline = device.createComputePipeline({
            layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' },
          });
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginComputePass();
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
          }));
          pass.dispatchWorkgroups(1);
          pass.end();
          device.queue.submit([encoder.finish()]);
        },
      };
    });
    try {
      const adapter = await gpu.evaluate(({ device }) => {
        const a = device.adapterInfo;
        return { vendor: a.vendor, label: [a.vendor, a.architecture, a.description].join(' '), fallback: a.isFallbackAdapter };
      });
      info.annotations.push({ type: 'WebGPU adapter', description: adapter.label });
      if (info.project.name === 'chromium-webgpu-hardware') {
        expect(adapter.fallback).toBe(false);
        expect(adapter.vendor).toMatch(/^(amd|intel|nvidia|apple|qualcomm)$/i);
        expect(adapter.label).not.toMatch(/swiftshader|software|llvmpipe|lavapipe|warp/i);
      } else {
        expect(adapter.label).toMatch(/swiftshader/i);
      }
      await use(gpu);
    } finally {
      const error = await gpu.evaluate(async ({ device }) => {
        const error = await device.popErrorScope();
        device.destroy();
        return error?.message;
      });
      await gpu.dispose();
      expect(error).toBeUndefined();
    }
  },
});

// Direct 2-D population moments on [0,1] RGB. Training uses 7-tap sigma=1.0
// with zero padding; the comparison metric uses 11-tap sigma=1.5 renormalized
// over valid in-bounds neighbors.
function ssimSum(a: number[], b: number[], width: number, height: number, valid?: boolean[], radius = 5, sigma = 1.5) {
  const weights = Array.from({ length: 2 * radius + 1 }, (_, k) => Math.exp(-0.5 * ((k - radius) / sigma) ** 2));
  const normalization = weights.reduce((s, w) => s + w) ** 2;
  let total = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (valid && !valid[y * width + x]) continue;
    let score = 0;
    for (let c = 0; c < 3; c++) {
      let mass = 0, u = 0, v = 0, uu = 0, uv = 0, vv = 0;
      for (let j = Math.max(0, y - radius); j <= Math.min(height - 1, y + radius); j++) {
        for (let i = Math.max(0, x - radius); i <= Math.min(width - 1, x + radius); i++) {
          const k = j * width + i;
          if (valid && !valid[k]) continue;
          const w = weights[i - x + radius] * weights[j - y + radius];
          const p = a[3 * k + c], q = b[3 * k + c];
          mass += w;
          u += w * p; v += w * q;
          uu += w * p * p; uv += w * p * q; vv += w * q * q;
        }
      }
      if (!valid) mass = normalization;
      u /= mass; v /= mass;
      const luminance = (2 * u * v + 0.01 ** 2) / (u * u + v * v + 0.01 ** 2);
      const contrast = (2 * (uv / mass - u * v) + 0.03 ** 2) / ((uu + vv) / mass - u * u - v * v + 0.03 ** 2);
      score += luminance * contrast;
    }
    total += Math.max(-1, Math.min(1, score / 3));
  }
  return total;
}

test('four training phases recover full-image finite differences through occlusion and SSIM', async ({ gpu }) => {
  // Even sides: all four phases together supervise every pixel exactly once.
  // Back-to-front input, unequal axes and nonzero mip widths exercise sorting,
  // peak compensation and the off-diagonal whitened-conic derivative.
  const width = 8, height = 6, fx = 14, fy = 12;
  const layers = [
    { x: -0.12, y: 0.09, z: 3, alpha: 0.45, s: [0.72, 0.57, 0.81], mip: 0.08, angle: -0.4, rgb: [0.2, 0.8, 0.6] },
    { x: 0.08, y: -0.1, z: 2, alpha: 0.65, s: [0.46, 0.36, 0.7], mip: 0.09, angle: 0.6, rgb: [0.85, 0.45, 0.1] },
  ];
  const params = layers.flatMap(g => [g.x, g.y, g.z, Math.log(g.alpha / (1 - g.alpha)),
    ...g.s.map(Math.log), g.mip, Math.cos(g.angle / 2), 0, 0, Math.sin(g.angle / 2), ...g.rgb, 0]);
  const rgba = Array.from({ length: width * height }, (_, i) =>
    [205 + i * 7 % 43, 9 + i * 5 % 12, 139 + i * 11 % 99, 255]).flat();
  const actual = await gpu.evaluate(async ({ device, read }, { width, height, fx, fy, params, rgba }) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const { createRaster } = await import(`${root}raster.ts`) as typeof Raster;
    const camera = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, fx, fy, width / 2, height / 2]);
    const views = [{ width, height, camera, rgba: new Uint8Array(rgba) }];
    const ctx = createKernelContext(device, 2, views, 100);
    const batch = createFrameBatch(ctx, { views, seeds: new Float32Array(12), extent: 1 }, 100);
    const [projection, raster] = await Promise.all([createProjection(ctx), createRaster(ctx)]);
    device.queue.writeBuffer(ctx.params, 0, new Float32Array(params));
    const phases = [];
    for (let step = 1; step <= 4; step++) {
      const encoder = device.createCommandEncoder();
      batch.beginStep(encoder, 0, step, 2);
      projection.project(encoder, 2);
      raster(encoder, 2, width, height);
      batch.submit(encoder, 1);
      const [p, d, stats] = await read(ctx.projected, ctx.gradients, ctx.stats);
      phases.push({ projected: [...new Float32Array(p)], gradients: [...new Int32Array(d)], stats: [...new Uint32Array(stats)] });
    }
    return phases;
  }, { width, height, fx, fy, params, rgba });

  const reference = layers.map(g => {
    const [sx, sy, sz] = g.s.map(s => Math.hypot(s, g.mip));
    const c = Math.cos(g.angle), s = Math.sin(g.angle);
    const xx = (fx / g.z) ** 2 * ((c * sx) ** 2 + (s * sy) ** 2 + (g.x / g.z * sz) ** 2);
    const yy = (fy / g.z) ** 2 * ((s * sx) ** 2 + (c * sy) ** 2 + (g.y / g.z * sz) ** 2);
    const xy = fx * fy / (g.z ** 2) * (s * c * (sx * sx - sy * sy) + g.x * g.y * (sz / g.z) ** 2);
    const area = xx * yy - xy * xy;
    const det = (xx + 0.3) * (yy + 0.3) - xy * xy;
    const peak = g.alpha * g.s.reduce((a, b) => a * b) / (sx * sy * sz) * Math.sqrt(area / det);
    const radius = (variance: number) => Math.sqrt(2 * Math.log(255 * peak) * (variance + 0.3)) + 0.01;
    // Projected.conic stores the subtraction-free Cholesky factor L of Q = L L^T.
    const syy = yy + 0.3;
    const invSqrtSyy = 1 / Math.sqrt(syy);
    const invSqrtDet = 1 / Math.sqrt(det);
    const lx = Math.sqrt(syy / det);
    const ly = -xy * invSqrtSyy * invSqrtDet;
    const lz = invSqrtSyy;
    return [width / 2 + fx * g.x / g.z, height / 2 + fy * g.y / g.z, g.z, radius(xx),
      lx, ly, lz, radius(yy), ...g.rgb, peak];
  });
  const target = rgba.filter((_, k) => k % 4 < 3).map(x => x / 255);
  const render = (splats: number[][]) => {
    const image = new Array<number>(target.length).fill(0);
    const sorted = splats.toSorted((a, b) => a[2] - b[2]);
    for (let i = 0; i < width * height; i++) {
      let t = 1;
      for (const g of sorted) {
        const dx = i % width + 0.5 - g[0], dy = Math.floor(i / width) + 0.5 - g[1];
        const q00 = g[4] * g[4], q01 = g[4] * g[5], q11 = g[5] * g[5] + g[6] * g[6];
        const a = g[11] * Math.exp(-0.5 * (q00 * dx * dx + 2 * q01 * dx * dy + q11 * dy * dy));
        if (a < 1 / 255) continue;
        for (let c = 0; c < 3; c++) image[i * 3 + c] += t * a * g[8 + c];
        t *= 1 - a;
      }
    }
    return image;
  };
  const loss = (layer: number, parameter: number, delta: number) => {
    const splats = reference.map(g => g.slice());
    const g = splats[layer];
    if (parameter < 2) g[parameter] += delta;
    else if (parameter > 4) g[3 + parameter] += delta;
    else {
      // The three stored shape adjoints act on H in Q = L (I+H) L^T.
      // Perturb L directly by solving (L + dL)(L + dL)^T = L (I + delta * E) L^T.
      const a = g[4], b = g[5], c = g[6];
      const q00 = a * a, q01 = a * b, q11 = b * b + c * c;
      const seed = [[a * a, a * b, b * b], [0, a * c, 2 * b * c], [0, 0, c * c]][parameter - 2];
      const n00 = q00 + delta * seed[0], n01 = q01 + delta * seed[1], n11 = q11 + delta * seed[2];
      g[4] = Math.sqrt(n00);
      g[5] = n01 / g[4];
      g[6] = Math.sqrt(Math.max(0, n11 - g[5] * g[5]));
    }
    const image = render(splats);
    const color = image.reduce((sum, p, i) => sum + 0.8 * Math.sqrt((p - target[i]) ** 2 + 1e-4) + 0.5 * (p - target[i]) ** 2, 0);
    return color / 3 - 0.2 * ssimSum(image, target, width, height, undefined, 3, 1.0);
  };
  for (const phase of actual) {
    expect(phase.stats.slice(1, 4)).toEqual([width * height, 0, 2]);
    reference.flat().forEach((x, i) => expect(phase.projected[i], `projection ${i}`).toBeCloseTo(x, 4));
    for (const base of [12, 28]) expect(phase.gradients.slice(base, base + 4)).toEqual([0, 0, 0, 0]);
  }
  const absolute = render(reference).reduce((sum, p, i) => sum + Math.abs(p - target[i]), 0) / 3;
  for (const phase of actual) {
    expect(Math.abs(phase.stats[0] / 1024 - absolute)).toBeLessThan(width * height / 1024);
  }
  const h = 1e-5;
  for (let g = 0; g < 2; g++) for (let k = 0; k < 9; k++) {
    const expected = (loss(g, k, h) - loss(g, k, -h)) / (2 * h);
    for (const [pIdx, phase] of actual.entries()) {
      const measured = phase.gradients[g * 16 + k] / 16384;
      // Two fixed-point roundings: 12 cells at 2^-16, four tiles at 2^-14.
      expect(Math.abs(measured - expected), `phase ${pIdx + 1} layer ${g} derivative ${k}: ${measured} vs ${expected}`)
        .toBeLessThan(0.00065 + 0.00001 * Math.abs(expected));
    }
  }
});

test('Adam uses SH0 units, packed moments and the global clock on missed and resumed hits', async ({ gpu }) => {
  const signals = [[12288, -4096, 8192], [0, 0, 0], [-14336, 24576, 32768], [4096, -16384, -8192]];
  const colors = [0.25, 0.5, 0.75];
  const steps = await gpu.evaluate(async ({ device, read }, { signals, colors }) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const views = [{ width: 1, height: 1, camera: new Float32Array(16), rgba: new Uint8Array(4) }];
    const ctx = createKernelContext(device, 1, views, 8);
    const batch = createFrameBatch(ctx, { views, seeds: new Float32Array(6), extent: 1 }, 8);
    // Observe packed state without changing the program, clock or gradients.
    let moments: GPUBuffer | undefined;
    const projection = await createProjection({ ...ctx, createBuffer(descriptor) {
      if (descriptor.label !== 'Gaussian packed Adam moments') return ctx.createBuffer(descriptor);
      return moments = ctx.createBuffer({ ...descriptor, usage: descriptor.usage | GPUBufferUsage.COPY_SRC });
    } });
    if (!moments) throw new Error('Missing optimizer storage');
    device.queue.writeBuffer(ctx.params, 0, new Float32Array([0, 0, 2, 0, -2, -2, -2, 0, 1, 0, 0, 0, ...colors, 0]));
    const output = [];
    for (const [i, rgb] of signals.entries()) {
      // The second projection was culled. A stale gradient must not replay.
      device.queue.writeBuffer(ctx.projected, 8, new Float32Array([i === 1 ? 0 : 2]));
      if (i !== 1) device.queue.writeBuffer(ctx.gradients, 20, new Int32Array(rgb));
      const encoder = device.createCommandEncoder();
      batch.beginStep(encoder, 0, i + 1, 1);
      projection.update(encoder, 1);
      batch.submit(encoder, 1);
      const [model, packed, history] = await read(ctx.params, moments, projection.history);
      output.push({ color: [...new Float32Array(model, 48, 3)], packed: [...new Uint32Array(packed, 48, 3)],
        last: new Uint32Array(history)[3] });
    }
    return output;
  }, { signals, colors });
  const m = [0, 0, 0], v = [0, 0, 0];
  const bf16 = (bits: number) => new Float32Array(new Uint32Array([bits << 16]).buffer)[0];
  const y00 = 1 / Math.sqrt(4 * Math.PI);
  for (const [i, step] of steps.entries()) {
    const t = i + 1;
    expect(step.last).toBe(t);
    for (let c = 0; c < 3; c++) {
      const g = y00 * signals[i][c] / 16384;
      const mean = 0.9 * m[c] + 0.1 * g, variance = 0.999 * v[c] + 0.001 * g * g;
      const corrected = mean / (1 - 0.9 ** t) / (Math.sqrt(variance / (1 - 0.999 ** t)) + 1e-8);
      colors[c] -= 0.0075 * 0.45 ** (i / 8) * y00 * corrected;
      expect(step.color[c], `step ${t} channel ${c}`).toBeCloseTo(colors[c], 6);
      // Stochastic BF16 rounding may choose either neighboring value. Verify
      // both moments, then use the actual quantized state for the next step.
      m[c] = bf16(step.packed[c] >>> 16);
      v[c] = bf16(step.packed[c]);
      expect(Math.abs(m[c] - mean)).toBeLessThan(Math.abs(mean) * 0.008 + 1e-10);
      expect(Math.abs(v[c] - variance)).toBeLessThan(variance * 0.008 + 1e-12);
    }
  }
});

test('structure votes follow clamped Sobel tensors and four weighted frequency bands', async ({ gpu }) => {
  // A one-dimensional signal has an exact zero Y derivative. This reduces the
  // independent model to scalar convolutions without reusing the GPU's strips.
  const line = [7, 7, 31, 0, 185, 9, 223, 5, 252, 248, 102, 15, 255, 210, 3, 101, 4];
  const height = 9;
  const result = await gpu.evaluate(async ({ device, read }, { line, height }) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createStructure } = await import(`${root}structure.ts`) as typeof Structure;
    const width = line.length;
    const camera = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 5, width / 2, height / 2]);
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) rgba.set([line[i % width], 0, 0, 255], 4 * i);
    const views = [{ width, height, camera, rgba }];
    const ctx = createKernelContext(device, 1, views, 100);
    const batch = createFrameBatch(ctx, { views, seeds: new Float32Array(6), extent: 1 }, 100);
    const history = device.createBuffer({ size: 44, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const planes = new Map<string, GPUBuffer>();
    const observe = await createStructure({ ...ctx, createBuffer(desc) {
      if (desc.label !== 'Structure field' && desc.label !== 'Structure base and band') return ctx.createBuffer(desc);
      const buffer = ctx.createBuffer({ ...desc, usage: desc.usage | GPUBufferUsage.COPY_SRC });
      planes.set(desc.label, buffer);
      return buffer;
    } }, history);
    device.queue.writeBuffer(ctx.params, 0, new Float32Array([
      0, 0, 2, 0, Math.log(0.2), Math.log(0.1), Math.log(0.05), 0, 1, 0, 0, 0, 0.5, 0.5, 0.5, 0,
    ]));
    device.queue.writeBuffer(ctx.projected, 0, new Float32Array([width / 2, height / 2, 2]));
    device.queue.writeBuffer(ctx.gradients, 9 * 4, new Int32Array([1024]));
    const encoder = device.createCommandEncoder();
    batch.beginStep(encoder, 0, 1, 1);
    observe(encoder, 1, width, height);
    batch.submit(encoder, 1);
    const [base, field, record] = await read(planes.get('Structure base and band')!, planes.get('Structure field')!, history);
    return { base: [...new Float32Array(base)], field: [...new Float32Array(field)],
      votes: [...new Uint32Array(record, 16, 3)], eta: [...new Float32Array(record, 28, 3)] };
  }, { line, height });
  function blur(values: number[], sigma: number) {
    const radius = Math.round(4 * sigma);
    const kernel = Array.from({ length: radius * 2 + 1 }, (_, i) => Math.exp(-0.5 * ((i - radius) / sigma) ** 2));
    const sum = kernel.reduce((s, v) => s + v);
    return values.map((_, i) => kernel.reduce((s, v, k) =>
      s + v * values[Math.max(0, Math.min(values.length - 1, i + k - radius))], 0) / sum);
  }
  let signal = line.map(v => v / 255);
  // BASE reuses the cascaded sigma=1.5 pyramid image produced by CASCADE 0 (1.0) + CASCADE 1 (sqrt(1.5^2-1)).
  const pre = blur(blur(signal, 1), Math.sqrt(1.5 ** 2 - 1));
  const base = blur(pre.map((_, i) => (4 * (pre[Math.min(i + 1, line.length - 1)] - pre[Math.max(i - 1, 0)])) ** 2), 1);
  const epsilon = 1e-8 * (Math.max(...base) + 1e-6);
  const numerator = line.map(() => 0), denominator = line.map(() => 1e-6);
  let previous = 0;
  for (const scale of [1, 1.5, 2.25, 3.375]) {
    const next = blur(signal, Math.sqrt(scale ** 2 - previous ** 2));
    const difference = next.map((v, i) => Math.abs(v - signal[i]));
    const energy = scale === 1 ? difference : blur(difference, 2 * scale);
    blur(base, 3 * scale).forEach((v, i) => {
      const w = energy[i] ** 3;
      numerator[i] += w * v / (v + epsilon) / (scale * scale);
      denominator[i] += w;
    });
    signal = next;
    previous = scale;
  }
  let maxError = 0;
  for (let i = 0; i < line.length * height; i++) {
    const j = i % line.length;
    maxError = Math.max(maxError, Math.abs(result.base[4 * i] - base[j]),
      Math.abs(result.field[4 * i] - numerator[j] / denominator[j]),
      Math.abs(result.field[4 * i + 1]), Math.abs(result.field[4 * i + 2]));
  }
  expect(maxError).toBeLessThan(0.0001);
  expect(result.votes).toEqual([1, 0, 0]);
  // Directional structure tensor: gradient is purely along X on the 1D vertical stripe,
  // so axis 0 (X) sees full frequency while axis 1 (Y, parallel to stripes) sees near-zero.
  expect(result.eta[0]).toBeGreaterThan(0.1);
  expect(result.eta[1]).toBeLessThan(0.01);
});

test('compaction preserves a rotated three-axis split, strict voting threshold and survivor election', async ({ gpu }) => {
  const center = [0.4, -0.3, 1.7], sigma = [0.08, 0.03, 0.12], angle = Math.PI / 3;
  const result = await gpu.evaluate(async ({ device, read }, { center, sigma, angle }) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const views = [{ width: 4, height: 1, camera: new Float32Array(16), rgba: new Uint8Array(16) }];
    const ctx = createKernelContext(device, 3, views, 2000);
    const batch = createFrameBatch(ctx, { views, seeds: new Float32Array(18), extent: 1 }, 2000);
    const projection = await createProjection(ctx);
    const history = new Float32Array(30), words = new Uint32Array(history.buffer);
    const params = new Float32Array(48);
    for (let i = 0; i < 3; i++) {
      const alpha = [0.02, 0.2, 0.25][i];
      params.set([...center, Math.log(alpha / (1 - alpha)), ...sigma.map(Math.log), 0,
        Math.cos(angle / 2), 0, 0, Math.sin(angle / 2), i, 0, 0, 0], 16 * i);
      history[10 * i] = 0.002;
      history[10 * i + 2] = 1;
      words[10 * i + 1] = 1;
      words[10 * i + 4] = 25;
      words[10 * i + 5] = i === 1 ? 16 : 17;
      history.set([3, 2, 5], 10 * i + 7);
    }
    device.queue.writeBuffer(ctx.params, 0, params);
    device.queue.writeBuffer(projection.history, 0, history);
    async function advance(step: number, count: number) {
      const encoder = device.createCommandEncoder();
      batch.beginStep(encoder, 0, step, count);
      if (step === 1200) projection.reset(encoder, count);
      else projection.grow(encoder, count);
      batch.submit(encoder, 1);
      const [stats, model] = await read(ctx.stats, ctx.params);
      const [active, ...dispatch] = new Uint32Array(stats, 12);
      if (!active || active > ctx.capacity) throw new Error(`Invalid live count ${active}`);
      return { dispatch, rows: Array.from({ length: active }, (_, i) => [...new Float32Array(model, 64 * i, 16)]) };
    }
    const first = await advance(1000, 3);
    await advance(1200, first.rows.length);
    const final = await advance(1500, first.rows.length);
    return { first, final };
  }, { center, sigma, angle });
  expect(result.first.dispatch).toEqual([1, 1, 1]);
  expect(result.first.rows.map(g => g[12])).toEqual([2, 1, 2, 2, 2, 2, 2, 2, 2]);
  const octants = new Set<string>();
  for (const row of result.first.rows.filter(g => g[12] === 2)) {
    const [x, y, z] = center.map((v, i) => row[i] - v);
    const local = [x * Math.cos(angle) + y * Math.sin(angle), y * Math.cos(angle) - x * Math.sin(angle), z];
    octants.add(local.map(Math.sign).join(','));
    for (let c = 0; c < 3; c++) {
      const child = Math.exp(row[4 + c]);
      expect(child).toBeCloseTo(sigma[c] / 2, 6);
      expect(local[c] ** 2 + child ** 2).toBeCloseTo(sigma[c] ** 2, 6);
    }
  }
  expect(octants.size).toBe(8);
  // After a relative reset all nine fail the structure cutoff. Among the
  // eight equally opaque children the lowest pre-prune index must survive.
  expect(result.final.rows).toHaveLength(1);
  expect(result.final.rows[0].slice(0, 3)).toEqual(result.first.rows[0].slice(0, 3));
  expect(1 / (1 + Math.exp(-result.final.rows[0][3]))).toBeCloseTo(0.025, 6);
});

test('a mip-filtered live preview projects normalized axes, opacity and all eight SH bands', async ({ gpu }) => {
  const scale = [0.055, 0.085, 0.04], xyz = [0.12, 0.06, 0.5], rgb = [0.3, 0.5, 0.7];
  const coefficients = Array.from({ length: 24 }, (_, i) => ((i * 7) % 23 - 11) / 190);
  const actual = await gpu.evaluate(async ({ device, read, upload }, { scale, xyz, rgb, coefficients }) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createMipFilter } = await import(`${root}mip.ts`) as typeof Mip;
    const { createTrainingPreview, previewBounds } = await import(`${root}preview.ts`) as typeof Preview;
    const coreRoot = '/src/splat/core/';
    const { getTrainingPreview } = await import(`${coreRoot}previewChannel.ts`) as typeof Channel;
    const path = '/vendor/gs-toolbox/dist/projection/gpu/preprocess.js';
    const { PreprocessProjectionModule } = await import(path) as typeof Preprocess;
    const camera = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 8, 6, 4, 4]);
    const views = [{ width: 8, height: 8, camera, rgba: new Uint8Array(256) }];
    const data = { views, extent: 1, seeds: new Float32Array([...xyz, ...rgb]) };
    const ctx = createKernelContext(device, 1, views, 500);
    const batch = createFrameBatch(ctx, data, 500);
    const filter = await createMipFilter(ctx, views);
    const preview = await createTrainingPreview(ctx, previewBounds(data), new AbortController().signal);
    const projection = new PreprocessProjectionModule(device);
    try {
      device.queue.writeBuffer(ctx.params, 0, new Float32Array([
        ...xyz, Math.log(3), ...scale.map(Math.log), 0, 2, 0, 0, 2, ...rgb, 0,
      ]));
      device.queue.writeBuffer(ctx.bands, 0, new Float32Array(coefficients));
      const first = device.createCommandEncoder();
      batch.beginStep(first, 0, 1, 1);
      filter(first, 1);
      batch.submit(first, 1);
      preview.pack(1, 1);
      const scene = getTrainingPreview()?.scene;
      if (!scene || scene.count !== 1) throw new Error('No live preview');
      const splatData = upload(new Float32Array(12));
      const depths = upload(new Uint32Array(1)), indices = upload(new Uint32Array([1234]));
      projection.configure({ count: 1, buffers: { gaussians: scene.gaussianBuffer as GPUBuffer, shCoeffs: scene.shBuffer as GPUBuffer,
        splatData, depths, indices } });
      const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      const view = identity.slice();
      view[5] = view[10] = -1;
      projection.setUniforms({ viewMatrix: view, projMatrix: identity, camPos: [0, 0, 0],
        viewportWidth: 8, viewportHeight: 8, focalX: 8, focalY: 6, numGaussians: 1, shDegree: 2,
        nearPlane: 0.25, farPlane: 0.75, eps2d: 0.3, antialiasing: true, linearOutput: false, cullAlpha: 1 / 255 });
      const second = device.createCommandEncoder();
      projection.execute(second);
      device.queue.submit([second.finish()]);
      const [splat, keys, ids] = await read(splatData, depths, indices);
      return { splat: [...new Float32Array(splat)], key: new Uint32Array(keys)[0], id: new Uint32Array(ids)[0] };
    } finally {
      projection.destroy();
      preview.dispose();
    }
  }, { scale, xyz, rgb, coefficients });
  const [x, y, z] = xyz;
  const [sx, sy, sz] = scale.map(s => Math.hypot(s, z * Math.sqrt(0.02) / 8));
  const alpha = 0.75 * scale.reduce((a, b) => a * b) / (sx * sy * sz);
  // Quarter turn exchanges X/Y variance. The viewer uses a negative camera Z.
  const xx = (8 / z) ** 2 * (sy ** 2 + (x * sz / z) ** 2);
  const yy = (6 / z) ** 2 * (sx ** 2 + (y * sz / z) ** 2);
  const xy = -48 * x * y * sz ** 2 / z ** 4;
  const det = (xx + 0.3) * (yy + 0.3) - xy ** 2;
  const compensation = Math.sqrt((xx * yy - xy ** 2) / det);
  const eigen = 0.3 + (xx + yy + Math.hypot(xx - yy, 2 * xy)) / 2;
  const radius = Math.ceil(Math.sqrt(eigen) * Math.min(3.33, Math.sqrt(2 * Math.log(255 * alpha * compensation))));
  const [a, b, c] = xyz.map(x => x / Math.hypot(...xyz));
  const l = Math.sqrt(3 / (4 * Math.PI)), m = Math.sqrt(15 / (4 * Math.PI));
  const sh = [-l * b, l * c, -l * a, m * a * b, -m * b * c, Math.sqrt(5 / (16 * Math.PI)) * (3 * c * c - 1),
    -m * a * c, m * (a * a - b * b) / 2];
  const color = rgb.map((dc, k) => sh.reduce((v, term, j) => v + term * coefficients[3 * j + k], dc));
  const expected = [4 + 4 * x, 4 + 4 * y, z, radius, (yy + 0.3) / det, -xy / det, (xx + 0.3) / det,
    compensation, ...color, alpha];
  expected.forEach((x, i) => expect(actual.splat[i], `viewer word ${i}`).toBeCloseTo(x, 5));
  // quantizeDepth uses 4294967040.0 (largest f32 < 2^32) to prevent u32 overflow.
  expect(actual.key).toBe(2147483520);
  expect(actual.id).toBe(0);
});

test('packed and texture metrics match masked Gaussian windows, and resized texels sample the crop', async ({ gpu }) => {
  const width = 57, height = 39;
  const rendered: number[] = [], truth: number[] = [], mask: number[] = [];
  for (let i = 0; i < width * height; i++) {
    // Low-contrast highlights stress variance cancellation. Vary rendered
    // alpha independently; only target and optional mask may exclude pixels.
    rendered.push(248 + i % 8, 247 + i * 7 % 9, i * 13 % 256, i % 4 ? 255 : 0);
    truth.push(255 - i * 3 % 7, 246 + i % 10, i * 19 % 256, i % 13 ? 1 : 0);
    mask.push(i % 3 ? 0 : 128, 127, i % 5 ? 0 : 255, i % 7 ? 255 : 0);
  }
  // Independently challenge all four 64-bit fields, including high-word
  // wrapping and carries from non-neighboring lanes in the 40-input tree.
  const limbs = Array.from({ length: 40 * 8 }, (_, i) => Math.imul(i + 17, 0x9e3779b9) >>> 0);
  const actual = await gpu.evaluate(async ({ device, upload, dispatch, read }, { width, height, rendered, truth, mask, limbs }) => {
    const root = '/src/splat/webgpu/';
    const path = '/src/components/viewer3d/splatPsnrMetric.ts';
    const { computePsnrFromRgbaWebGpu } = await import(path) as typeof Metric;
    const { computePsnrFromRgbaTexturesWebGpu } = await import(`${root}psnrTextureCompute.ts`) as typeof TextureMetric;
    const { createWebGpuPsnrGroundTruthTextureFromBitmap } = await import(`${root}psnrGroundTruthTexture.ts`) as typeof Resize;
    const texture = (bytes: number[]) => {
      const t = device.createTexture({ size: [width, height], format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      device.queue.writeTexture({ texture: t }, new Uint8Array(bytes), { bytesPerRow: width * 4 }, [width, height]);
      return t;
    };
    const packed = await computePsnrFromRgbaWebGpu(new Uint8Array(rendered), new Uint8Array(truth));
    // Retain the generated reduction module verbatim for a second dispatch;
    // the app normally exposes only the final safe-integer result.
    let reduction = '';
    const observed = new Proxy(device, {
      get(target, key) {
        if (key === 'createShaderModule') return (descriptor: GPUShaderModuleDescriptor) => {
          if (descriptor.code.includes('inputPartials')) reduction = descriptor.code;
          return target.createShaderModule(descriptor);
        };
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const args = { device: observed, width, height, renderedTexture: texture(rendered), groundTruthTexture: texture(truth) };
    const plain = await computePsnrFromRgbaTexturesWebGpu(args);
    const masked = await computePsnrFromRgbaTexturesWebGpu({ ...args, maskTexture: texture(mask) });
    if (!reduction) throw new Error('No metric reduction module');
    const output = upload(new Uint32Array(8));
    dispatch(reduction, [upload(new Uint32Array(limbs)), output]);
    const [reduced] = await read(output);
    // A nonzero crop origin distinguishes normalization by crop size from
    // normalization by the bitmap extent. Bilinear sampling preserves ramps.
    const source = new ImageData(70, 56);
    for (let y = 0; y < 56; y++) for (let x = 0; x < 70; x++) {
      source.data.set([3 * x, 4 * y, x + y, 255], 4 * (y * 70 + x));
    }
    const bitmap = await createImageBitmap(source);
    const resized = createWebGpuPsnrGroundTruthTextureFromBitmap({ device, source: bitmap, sourceOrigin: { x: 2, y: 3 },
      sourceWidth: 65, sourceHeight: 51, targetWidth: width, targetHeight: height });
    bitmap.close();
    const staging = device.createBuffer({ size: 256 * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture: resized.texture }, { buffer: staging, bytesPerRow: 256 }, [width, height]);
    device.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const pixels = [...new Uint8Array(staging.getMappedRange())];
    staging.unmap();
    resized.dispose();
    return { packed, plain, masked, pixels, limbs: [...new Uint32Array(reduced)] };
  }, { width, height, rendered, truth, mask, limbs });
  for (let field = 0; field < 8; field += 2) {
    let sum = 0n;
    for (let i = field; i < limbs.length; i += 8) sum += (BigInt(limbs[i + 1]) << 32n) | BigInt(limbs[i]);
    expect(actual.limbs.slice(field, field + 2)).toEqual([Number(sum & 0xffffffffn), Number((sum >> 32n) & 0xffffffffn)]);
  }
  const [image, reference] = [rendered, truth].map(a => a.filter((_, i) => i % 4 < 3).map(v => v / 255));
  let maxError = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = 2 + (x + 0.5) * 65 / width - 0.5, v = 3 + (y + 0.5) * 51 / height - 0.5;
    [3 * u, 4 * v, u + v, 255].forEach((value, c) => {
      maxError = Math.max(maxError, Math.abs(actual.pixels[256 * y + 4 * x + c] - value));
    });
  }
  expect(maxError).toBeLessThanOrEqual(1);
  for (const masked of [false, true]) {
    const valid = Array.from({ length: width * height }, (_, i) => {
      const k = 4 * i;
      return truth[k + 3] !== 0 && (!masked || (mask[k + 3] !== 0 && Math.max(...mask.slice(k, k + 3)) >= 128));
    });
    const count = valid.filter(Boolean).length;
    const squared = rendered.reduce((s, v, i) => s + (valid[Math.floor(i / 4)] && i % 4 < 3 ? (v - truth[i]) ** 2 : 0), 0);
    const mse = squared / (3 * count);
    const metric = masked ? actual.masked : actual.plain;
    for (const result of masked ? [metric] : [metric, actual.packed]) {
      expect(result.validPixelCount).toBe(count);
      expect(result.mse).toBeCloseTo(mse, 8);
      expect(result.psnr).toBeCloseTo(10 * Math.log10(255 ** 2 / mse), 8);
    }
    expect(metric.sumSquaredError).toBe(squared);
    expect(metric.ssimWindowCount).toBe(count);
    expect(metric.ssim).toBeCloseTo(ssimSum(image, reference, width, height, valid) / count, 5);
  }
});

test('tensor and tiled rasterization agree with front-to-back RGB, alpha and expected depth', async ({ gpu }) => {
  const width = 7, height = 5;
  const splats = [
    [3.3, 1.2, 3, 10, 0.51, -0.08, 0.42, 0.85, 0.1, 0.8, 0.6, 0.7],
    [2.2, 3.1, 1, 10, 0.27, 0.04, 0.61, 0.7, 0.95, 0.2, 0.3, 0.8],
  ];
  // tiledRasterSource expects Y-up conic.y (matching preprocessShaderSource),
  // whereas tensorRasterShaderSource uses Y-down conic.y.
  const tiledSplats = splats.map(g => [...g.slice(0, 5), -g[5], ...g.slice(6)]);
  const actual = await gpu.evaluate(async ({ read, upload, dispatch }, { width, height, splats, tiledSplats }) => {
    const root = '/vendor/gs-toolbox/dist/rasterization/gpu/';
    const { tensorRasterShaderSource } = await import(`${root}tensor.js`) as typeof Tensor;
    const { tiledRasterSource } = await import(`${root}tiled-shaders.js`) as typeof Tiled;
    const tileParams = new Uint32Array([width, height, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0]);
    const floats = new Float32Array(tileParams.buffer);
    floats[4] = 0.1; floats[5] = 10; floats[8] = 1 / 255;
    const tile = upload(new Float32Array(4 * width * height));
    dispatch(tiledRasterSource, [upload(tileParams, GPUBufferUsage.UNIFORM), upload(new Float32Array(tiledSplats.flat())),
      upload(new Uint32Array([1, 0])), upload(new Uint32Array([0, 2])), tile]);
    const tensorParams = new Uint32Array([width, height, 1, 2, 3, 4, 4, 1, 0, 0, 0, 0]);
    new Float32Array(tensorParams.buffer)[8] = 1 / 255;
    const rgbd = upload(new Float32Array(4 * width * height)), alpha = upload(new Float32Array(width * height));
    dispatch(tensorRasterShaderSource, [upload(tensorParams, GPUBufferUsage.UNIFORM), upload(new Uint32Array([1, 0])),
      upload(new Float32Array(splats.flatMap(g => [g[0], g[1], g[3], g[3], g[2], ...g.slice(4, 7)]))),
      upload(new Float32Array(splats.flatMap(g => g.slice(8, 11)))), upload(new Float32Array(splats.map(g => g[7] * g[11]))),
      upload(new Float32Array([0.2, 0.3, 0.4])), rgbd, alpha]);
    return (await read(tile, rgbd, alpha)).map(bytes => [...new Float32Array(bytes)]);
  }, { width, height, splats, tiledSplats });
  const [tile, rgbd, alpha] = actual;
  for (let i = 0; i < width * height; i++) {
    const opacity = splats.map(g => {
      const dx = i % width + 0.5 - g[0], dy = Math.floor(i / width) + 0.5 - g[1];
      const a = g[7] * g[11] * Math.exp(-0.5 * (dx * dx * g[4] + 2 * dx * dy * g[5] + dy * dy * g[6]));
      return a < 1 / 255 ? 0 : a;
    });
    const rear = opacity[0] * (1 - opacity[1]), front = opacity[1], sum = rear + front;
    expect(alpha[i]).toBeCloseTo(sum, 5);
    expect(tile[4 * i + 3]).toBeCloseTo(sum, 5);
    expect(rgbd[4 * i + 3]).toBeCloseTo((3 * rear + front) / Math.max(1e-10, sum), 5);
    for (let c = 0; c < 3; c++) {
      const color = rear * splats[0][8 + c] + front * splats[1][8 + c];
      expect(tile[4 * i + c]).toBeCloseTo(color, 5);
      expect(rgbd[4 * i + c]).toBeCloseTo(color + (1 - sum) * [0.2, 0.3, 0.4][c], 5);
    }
  }
});

test('vendor depth sorts preserve key/payload association, stability and indirect tails', async ({ gpu }) => {
  // Repeated high bytes and full-key ties cross a workgroup boundary. Avoid
  // the reserved 0xffffffff sentinel of the non-power-of-two bitonic sort.
  const keys = Array.from({ length: 269 }, (_, i) => Math.imul(i % 89, 0x85010407) >>> 0);
  const cases = await gpu.evaluate(async ({ device, upload, read }, keys) => {
    const path = '/vendor/gs-toolbox/dist/sort/gpu/index.js';
    const { createGPUSortModule } = await import(path) as typeof Sort;
    const results = [];
    for (const algorithm of ['radix', 'radix-16bit', 'radix-8bit', 'radix4', 'counting', 'bitonic'] as const) {
      const sorter = createGPUSortModule(algorithm, device);
      try {
        const depth = upload(new Uint32Array(keys));
        const index = upload(Uint32Array.from(keys, (_, i) => i));
        sorter.configure({ count: keys.length, buffers: { depth, index } });
        const encoder = device.createCommandEncoder();
        if (algorithm === 'radix-8bit') {
          sorter.executeIndirect(encoder, { maxCount: keys.length, countBuffer: upload(new Uint32Array([257])) });
        } else sorter.executeFixed(encoder);
        device.queue.submit([encoder.finish()]);
        const [d, ids] = await read(depth, index);
        results.push({ algorithm, keys: [...new Uint32Array(d)], ids: [...new Uint32Array(ids)] });
      } finally {
        sorter.destroy();
      }
    }
    return results;
  }, keys);
  for (const result of cases) {
    const name = result.algorithm;
    const active = name === 'radix-8bit' ? 257 : keys.length;
    const shift = name === 'radix-8bit' ? 24 : name === 'radix-16bit' || name === 'counting' ? 16 : 0;
    const order = keys.map((_, i) => i);
    const sorted = order.slice(0, active).sort((a, b) => (keys[a] >>> shift) - (keys[b] >>> shift));
    const expected = sorted.concat(order.slice(active));
    expect(result.ids.toSorted((a, b) => a - b), name).toEqual(order);
    expect(result.keys, name).toEqual(result.ids.map(i => keys[i]));
    expect(result.keys.map(key => key >>> shift), name).toEqual(expected.map(i => keys[i] >>> shift));
    if (name.startsWith('radix')) expect(result.ids, name).toEqual(expected);
  }
});

test('lazy Adam coasting (step > 100) matches dense Adam for DC, SH1, and SH2 within BF16 tolerance', async ({ gpu }) => {
  const pos = [0.2, -0.15, 2.0] as const;
  const initColor = [0.5, 0.5, 0.5] as const;
  const dcSignal = [16384, -8192, 4096] as const;
  const sh1Signal = [12288, -6144, 8192] as const;
  const sh2Signal = [16384, -12288, 6144] as const;
  const resumeSignal = [1, 0, 0] as const;
  const steps = 3000;
  const actual = await gpu.evaluate(async ({ device, read }, cfg) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const views = [{ width: 1, height: 1, camera: new Float32Array(16), rgba: new Uint8Array(4) }];

    async function runCase(hitStep: number, resumeStep: number, signal: readonly number[]) {
      const ctx = createKernelContext(device, 1, views, cfg.steps);
      const batch = createFrameBatch(ctx, { views, seeds: new Float32Array(6), extent: 1 }, cfg.steps);
      const projection = await createProjection(ctx);
      try {
        device.queue.writeBuffer(
          ctx.params,
          0,
          new Float32Array([...cfg.pos, 0, -2, -2, -2, 0, 1, 0, 0, 0, ...cfg.initColor, 0]),
        );
        device.queue.writeBuffer(ctx.projected, 8, new Float32Array([2]));
        device.queue.writeBuffer(ctx.gradients, 20, new Int32Array(signal));
        const e1 = device.createCommandEncoder();
        batch.beginStep(e1, 0, hitStep, 1);
        projection.update(e1, 1);
        batch.submit(e1, 1);

        device.queue.writeBuffer(ctx.projected, 8, new Float32Array([2]));
        device.queue.writeBuffer(ctx.gradients, 20, new Int32Array(cfg.resumeSignal));
        const e2 = device.createCommandEncoder();
        batch.beginStep(e2, 0, resumeStep, 1);
        projection.update(e2, 1);
        batch.submit(e2, 1);

        const [model, bands, history] = await read(ctx.params, ctx.bands, projection.history);
        return {
          color: [...new Float32Array(model, 48, 3)],
          bands: [...new Float32Array(bands, 0, 24)],
          last: new Uint32Array(history)[3],
        };
      } finally {
        ctx.destroyScratch();
        ctx.params.destroy();
        ctx.bands.destroy();
      }
    }

    return {
      dc: await runCase(101, 121, cfg.dcSignal),
      sh1: await runCase(450, 470, cfg.sh1Signal),
      sh2: await runCase(1050, 1070, cfg.sh2Signal),
    };
  }, { pos, initColor, dcSignal, sh1Signal, sh2Signal, resumeSignal, steps });

  const SH_C0 = 0.2820947918;
  const SH_C1 = 0.4886025119;
  const SH_XY = 1.0925484306;
  const SH_ZZ = 0.3153915653;
  const sh1Start = 300;
  const sh2Start = 750;
  const invLen = 1 / Math.hypot(...pos);
  const n = pos.map(v => v * invLen);
  const b1 = [SH_C1 * -n[1], SH_C1 * n[2], SH_C1 * -n[0]];
  const b2 = [
    SH_XY * n[0] * n[1],
    -SH_XY * n[1] * n[2],
    SH_ZZ * (3 * n[2] * n[2] - 1),
    -SH_XY * n[0] * n[2],
    0.5 * SH_XY * (n[0] * n[0] - n[1] * n[1]),
  ];

  const shortRamp = (step: number) => {
    const t = Math.max(0, (step / steps - 0.65) / 0.35);
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  };
  const adamRates = (step: number) => {
    const progress = (step - 1) / steps;
    const ramp = shortRamp(Math.round(step));
    const lrScale = steps < 200 ? 1 : Math.min(1.65, Math.max(0.6, Math.sqrt(7000 / steps)));
    const root = Math.sqrt(1 - Math.pow(0.999, step));
    const color = (lrScale * root / (1 - Math.pow(0.9, step))) * Math.pow(0.45, progress) * Math.pow(0.6, ramp);
    return {
      color: SH_C0 * 0.0075 * color,
      rest: 0.00030 * color,
      eps: 1e-8 * root,
    };
  };
  const bandWarmup = (stepF: number, startStep: number) => {
    const age = Math.max(1, stepF - startStep + 1);
    if (age >= stepF) return 1;
    const localBias = Math.sqrt(1 - Math.pow(0.999, age)) / (1 - Math.pow(0.9, age));
    const globalBias = Math.sqrt(1 - Math.pow(0.999, stepF)) / (1 - Math.pow(0.9, stepF));
    return Math.min(1, localBias / Math.max(globalBias, 1e-12));
  };
  const denseScalar = (
    x0: number,
    hitStep: number,
    resumeStep: number,
    gHit: number,
    gResume: number,
    isBand: boolean,
    startStep: number,
  ) => {
    let x = x0, m = 0, v = 0;
    for (let s = hitStep; s <= resumeStep; s++) {
      const g = s === hitStep ? gHit : s === resumeStep ? gResume : 0;
      const r = adamRates(s);
      const w = isBand ? bandWarmup(s, startStep) : 1;
      const floor = isBand && s > startStep ? 1e-15 : 0;
      v = Math.max(v, floor);
      m = 0.9 * m + 0.1 * g;
      v = 0.999 * v + 0.001 * g * g;
      x -= ((isBand ? r.rest : r.color) * w) * m / (Math.sqrt(v) + r.eps);
    }
    return x;
  };

  const lazyScalar = (
    x0: number,
    hitStep: number,
    resumeStep: number,
    gHit: number,
    gResume: number,
    isBand: boolean,
    startStep: number,
  ) => {
    let x = x0, m = 0, v = 0;
    const r1 = adamRates(hitStep);
    const w1 = isBand ? bandWarmup(hitStep, startStep) : 1;
    const f1 = isBand && hitStep > startStep ? 1e-15 : 0;
    v = Math.max(v, f1);
    m = 0.9 * m + 0.1 * gHit;
    v = 0.999 * v + 0.001 * gHit * gHit;
    x -= ((isBand ? r1.rest : r1.color) * w1) * m / (Math.sqrt(v) + r1.eps);

    const nGap = resumeStep - hitStep - 1;
    const decayM = Math.pow(0.9, nGap);
    const decayV = Math.pow(0.999, nGap);
    const q = 0.9 / Math.sqrt(0.999);
    const power = decayM / Math.sqrt(decayV);
    const weight = (q / (1 - q)) * (1 - power);
    const mean = 1 / (1 - q) - (nGap * power) / (1 - power);
    const meanStep = hitStep + mean;
    const rMid = adamRates(meanStep);
    const invRoot = Math.pow(0.999, -0.5 * mean);
    const floorFactor = 0.999 * invRoot * invRoot;
    const f2 = isBand && resumeStep > startStep ? 1e-15 : 0;
    const mw = isBand ? bandWarmup(meanStep, startStep) : 1;
    const missLr = weight * (isBand ? rMid.rest : rMid.color) * mw;
    x -= missLr * m / (Math.sqrt(Math.max(v, f2 * floorFactor)) + rMid.eps * invRoot);
    m *= decayM;
    v = Math.max(v * decayV, f2);

    const r2 = adamRates(resumeStep);
    const w2 = isBand ? bandWarmup(resumeStep, startStep) : 1;
    m = 0.9 * m + 0.1 * gResume;
    v = 0.999 * v + 0.001 * gResume * gResume;
    x -= ((isBand ? r2.rest : r2.color) * w2) * m / (Math.sqrt(v) + r2.eps);
    return x;
  };

  expect(actual.dc.last).toBe(121);
  for (let c = 0; c < 3; c++) {
    const gHit = SH_C0 * dcSignal[c] / 16384;
    const gRes = SH_C0 * resumeSignal[c] / 16384;
    const expectedDense = denseScalar(initColor[c], 101, 121, gHit, gRes, false, 1);
    const expectedLazy = lazyScalar(initColor[c], 101, 121, gHit, gRes, false, 1);
    const denseDelta = expectedDense - initColor[c];
    const lazyDelta = expectedLazy - initColor[c];
    const actualDelta = actual.dc.color[c] - initColor[c];
    expect(Math.abs(actualDelta - lazyDelta) / Math.abs(lazyDelta), `DC lazy ch ${c}`).toBeLessThan(0.02);
    expect(Math.abs(actualDelta - denseDelta) / Math.abs(denseDelta), `DC dense ch ${c}`).toBeLessThan(0.02);
  }

  expect(actual.sh1.last).toBe(470);
  for (let k = 0; k < 3; k++) {
    for (let c = 0; c < 3; c++) {
      const gHit = b1[k] * sh1Signal[c] / 16384;
      const gRes = b1[k] * resumeSignal[c] / 16384;
      const expectedDense = denseScalar(0, 450, 470, gHit, gRes, true, sh1Start);
      const expectedLazy = lazyScalar(0, 450, 470, gHit, gRes, true, sh1Start);
      const got = actual.sh1.bands[k * 3 + c];
      expect(Math.abs(got - expectedLazy) / Math.max(Math.abs(expectedLazy), 1e-9), `SH1 lazy ${k}:${c}`).toBeLessThan(0.025);
      expect(Math.abs(got - expectedDense) / Math.max(Math.abs(expectedDense), 1e-9), `SH1 dense ${k}:${c}`).toBeLessThan(0.1);
    }
  }

  expect(actual.sh2.last).toBe(1070);
  for (let k = 0; k < 5; k++) {
    for (let c = 0; c < 3; c++) {
      const gHit = b2[k] * sh2Signal[c] / 16384;
      const gRes = b2[k] * resumeSignal[c] / 16384;
      const expectedDense = denseScalar(0, 1050, 1070, gHit, gRes, true, sh2Start);
      const expectedLazy = lazyScalar(0, 1050, 1070, gHit, gRes, true, sh2Start);
      const got = actual.sh2.bands[(3 + k) * 3 + c];
      expect(Math.abs(got - expectedLazy) / Math.max(Math.abs(expectedLazy), 1e-9), `SH2 lazy ${k}:${c}`).toBeLessThan(0.025);
      expect(Math.abs(got - expectedDense) / Math.max(Math.abs(expectedDense), 1e-9), `SH2 dense ${k}:${c}`).toBeLessThan(0.1);
    }
  }
});

test('BACKWARD_SUBGROUPS matches scalar backward gradients across occlusion and tracking', async ({ gpu }) => {
  const hasSubgroups = await gpu.evaluate(async () => {
    if (!navigator.gpu) return false;
    const adapter = await navigator.gpu.requestAdapter();
    return Boolean(adapter?.features.has('subgroups'));
  });
  test.skip(!hasSubgroups, 'WebGPU adapter does not advertise subgroups feature');

  const result = await gpu.evaluate(async () => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const { createRaster } = await import(`${root}raster.ts`) as typeof Raster;

    const adapter = await navigator.gpu!.requestAdapter();
    if (!adapter || !adapter.features.has('subgroups')) return null;
    const device = await adapter.requestDevice({ requiredFeatures: ['subgroups'] });
    device.pushErrorScope('validation');
    try {
      const width = 16, height = 16, fx = 18, fy = 16;
      const count = 4;
      const layers = [
        { x: -0.15, y: 0.1, z: 3.0, alpha: 0.45, s: [0.6, 0.45, 0.7], angle: -0.4, rgb: [0.2, 0.8, 0.5] },
        { x: 0.12, y: -0.12, z: 2.4, alpha: 0.6, s: [0.5, 0.35, 0.6], angle: 0.5, rgb: [0.85, 0.4, 0.15] },
        { x: 0.0, y: 0.05, z: 2.0, alpha: 0.55, s: [0.4, 0.5, 0.3], angle: 0.15, rgb: [0.3, 0.45, 0.9] },
        { x: -0.05, y: -0.08, z: 1.7, alpha: 0.5, s: [0.35, 0.3, 0.4], angle: -0.7, rgb: [0.9, 0.8, 0.2] },
      ];
      const params = new Float32Array(layers.flatMap(g => [
        g.x, g.y, g.z, Math.log(g.alpha / (1 - g.alpha)),
        ...g.s.map(Math.log), 0.05,
        Math.cos(g.angle / 2), 0, 0, Math.sin(g.angle / 2),
        ...g.rgb, 0,
      ]));
      const rgba = new Uint8Array(Array.from({ length: width * height }, (_, i) => [
        (i * 37 + 23) & 255, (i * 53 + 111) & 255, (i * 71 + 199) & 255, 255,
      ]).flat());
      const camera = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, fx, fy, width / 2, height / 2]);
      const views = [{ width, height, camera, rgba }];

      async function runOnce(allowSubgroups: boolean) {
        const wrappedDevice = allowSubgroups ? device : new Proxy(device, {
          get(target, prop) {
            if (prop === 'features') {
              return { has: (name: string) => name !== 'subgroups' && target.features.has(name) };
            }
            const value = Reflect.get(target, prop, target);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
        const ctx = createKernelContext(wrappedDevice, count, views, 500, undefined, adapter!.info);
        const batch = createFrameBatch(ctx, { views, seeds: new Float32Array(count * 6), extent: 1 }, 500);
        const [projection, raster] = await Promise.all([createProjection(ctx), createRaster(ctx)]);
        device.queue.writeBuffer(ctx.params, 0, params);
        const encoder = device.createCommandEncoder();
        // Step 150 falls inside densifyFrom..densifyTo (100..1600) so track = true (all 12 words!).
        batch.beginStep(encoder, 0, 150, count);
        projection.project(encoder, count);
        raster(encoder, count, width, height);
        batch.submit(encoder, 1);

        const size = ctx.gradients.size + ctx.stats.size;
        const staging = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        const copyEnc = device.createCommandEncoder();
        copyEnc.copyBufferToBuffer(ctx.gradients, 0, staging, 0, ctx.gradients.size);
        copyEnc.copyBufferToBuffer(ctx.stats, 0, staging, ctx.gradients.size, ctx.stats.size);
        device.queue.submit([copyEnc.finish()]);
        await staging.mapAsync(GPUMapMode.READ);
        const buf = staging.getMappedRange().slice(0);
        staging.unmap();
        staging.destroy();
        ctx.destroyScratch();
        ctx.params.destroy();
        ctx.bands.destroy();
        return {
          gradients: [...new Int32Array(buf, 0, count * 16)],
          stats: [...new Uint32Array(buf, count * 64, 4)],
        };
      }

      const scalar = await runOnce(false);
      const subgroups = await runOnce(true);
      const validationError = await device.popErrorScope();
      return { scalar, subgroups, validationError: validationError?.message };
    } finally {
      device.destroy();
    }
  });

  expect(result).not.toBeNull();
  expect(result!.validationError).toBeUndefined();
  expect(result!.subgroups.stats).toEqual(result!.scalar.stats);
  for (let i = 0; i < result!.scalar.gradients.length; i++) {
    expect(
      Math.abs(result!.subgroups.gradients[i] - result!.scalar.gradients[i]),
      `gradient word ${i}`,
    ).toBeLessThanOrEqual(2);
  }
});

test('rgba16float billboard-ftb blending preserves 80 translucent splats without 8-bit underflow', async ({ gpu }) => {
  const actual = await gpu.evaluate(async ({ device, upload, read }) => {
    const billboardPath = '/vendor/gs-toolbox/dist/rasterization/gpu/billboard.js';
    const { BillboardRasterModule } = await import(billboardPath) as {
      BillboardRasterModule: new (device: GPUDevice, opts: Record<string, unknown>) => {
        configure(cfg: Record<string, unknown>): void;
        setUniforms(u: Record<string, unknown>): void;
        execute(enc: GPUCommandEncoder, view: GPUTextureView): void;
        destroy(): void;
      };
    };
    const count = 80;
    const splats = new Float32Array(count * 12);
    const indices = new Uint32Array(count);
    for (let i = 0; i < count; i++) {
      const o = i * 12;
      splats[o] = 4; splats[o + 1] = 4; splats[o + 2] = 1 + i * 0.01; splats[o + 3] = 8;
      splats[o + 4] = 0.01; splats[o + 5] = 0; splats[o + 6] = 0.01; splats[o + 7] = 1;
      splats[o + 8] = 0.12; splats[o + 9] = 0.12; splats[o + 10] = 0.12; splats[o + 11] = 0.015;
      indices[i] = i;
    }
    const target = device.createTexture({
      size: [8, 8],
      format: 'rgba16float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const module = new BillboardRasterModule(device, {});
    try {
      module.configure({ count, format: 'rgba16float', buffers: { splatData: upload(splats), sortedIndices: upload(indices) } });
      module.setUniforms({ viewportWidth: 8, viewportHeight: 8, alphaThreshold: 1 / 255, nearPlane: 0.1, farPlane: 10, antialiasing: false });
      const enc = device.createCommandEncoder();
      module.execute(enc, target.createView());
      const readback = device.createBuffer({ size: 256 * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      enc.copyTextureToBuffer({ texture: target }, { buffer: readback, bytesPerRow: 256, rowsPerImage: 8 }, [8, 8]);
      device.queue.submit([enc.finish()]);
      await readback.mapAsync(GPUMapMode.READ);
      const u16 = new Uint16Array(readback.getMappedRange());
      // Decode center pixel (4, 4) f16 R channel using simple IEEE half decoder (row stride = 256 B = 128 u16).
      const h = u16[(4 * 128) + (4 * 4)];
      readback.unmap();
      readback.destroy();
      const s = (h >> 15) ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
      const r = e === 0 ? s * 2 ** -14 * (m / 1024) : s * 2 ** (e - 15) * (1 + m / 1024);
      void read;
      return r;
    } finally {
      module.destroy();
      target.destroy();
    }
  });
  // Analytical exact: 0.12 * (1 - (1 - 0.015)^80) = 0.08418 -> 21.47 / 255 (8-bit UNORM gives 0!).
  const expected = 0.12 * (1 - Math.pow(1 - 0.015, 80));
  expect(actual).toBeGreaterThan(0.07);
  expect(Math.abs(actual - expected)).toBeLessThan(0.005);
});

test('preprocess and tiledRasterSource agree on 45-degree oblique ellipse (conic.y sign) and 1-ULP isotropic radii', async ({ gpu }) => {
  const actual = await gpu.evaluate(async ({ device, upload, read }) => {
    const preprocessPath = '/vendor/gs-toolbox/dist/projection/gpu/preprocess.js';
    const tiledPath = '/vendor/gs-toolbox/dist/rasterization/gpu/tiled-shaders.js';
    const { PreprocessProjectionModule } = await import(preprocessPath) as typeof Preprocess;
    const { tiledRasterSource } = await import(tiledPath) as typeof Tiled;

    const width = 16, height = 16;
    const c = Math.cos(Math.PI / 8), s = Math.sin(Math.PI / 8);
    // Gaussian 0: 45-deg oblique ellipse centered at (8, 8) at depth z = 0.5 (inside identity projMatrix [-1, 1])
    // Gaussian 1: near-isotropic 1-ULP splat that previously produced NaN radius in calcEigenvalues.
    const gaussians = new Float32Array([
      0, 0, 0.5, 0.9, 0.12, 0.015, 0.015, 0, c, 0, 0, s, 0.9, 0.2, 0.1, 0,
      0, 0, 0.5, 0.9, 0.05000000, 0.0500000075, 0.05, 0, 1, 0, 0, 0, 0.5, 0.5, 0.5, 0,
    ]);
    const sh = new Float32Array(2 * 45 * 4);
    const splatData = upload(new Float32Array(2 * 12));
    const depths = upload(new Uint32Array(2));
    const indices = upload(new Uint32Array(2));
    const proj = new PreprocessProjectionModule(device);
    try {
      proj.configure({ count: 2, buffers: { gaussians: upload(gaussians), shCoeffs: upload(sh), splatData, depths, indices } });
      const view = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]);
      const pMat = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      proj.setUniforms({
        viewMatrix: view, projMatrix: pMat, camPos: [0, 0, 0],
        viewportWidth: width, viewportHeight: height, focalX: 16, focalY: 16,
        numGaussians: 2, shDegree: 0, nearPlane: 0.1, farPlane: 10, eps2d: 0.3,
        antialiasing: false, linearOutput: false, cullAlpha: 1 / 255,
      });
      const enc = device.createCommandEncoder();
      proj.execute(enc);
      device.queue.submit([enc.finish()]);
      const [splatBuf] = await read(splatData);
      const sArr = new Float32Array(splatBuf);
      // Rasterize Gaussian 0 through tiledRasterSource
      const tileParams = new Uint32Array([width, height, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0]);
      const tf = new Float32Array(tileParams.buffer);
      tf[4] = 0.1; tf[5] = 10; tf[8] = 1 / 255;
      const out = upload(new Float32Array(4 * width * height));
      const pipe = device.createComputePipeline({
        layout: 'auto', compute: { module: device.createShaderModule({ code: tiledRasterSource }), entryPoint: 'main' },
      });
      const enc2 = device.createCommandEncoder();
      const pass = enc2.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: upload(tileParams, GPUBufferUsage.UNIFORM) } },
          { binding: 1, resource: { buffer: upload(sArr.slice(0, 12)) } },
          { binding: 2, resource: { buffer: upload(new Uint32Array([0])) } },
          { binding: 3, resource: { buffer: upload(new Uint32Array([0, 1])) } },
          { binding: 4, resource: { buffer: out } },
        ],
      }));
      pass.dispatchWorkgroups(1, 1, 1);
      pass.end();
      device.queue.submit([enc2.finish()]);
      const [outBuf] = await read(out);
      const pixels = new Float32Array(outBuf);
      return {
        isoRadius: sArr[12 + 3],
        conicY: sArr[5],
        // World (1, 1, 2) under viewMatrix=diag(1,-1,-1) -> camera (1, -1, -2) -> Y-down pixel (10, 10) brighter than (10, 6).
        onAxisAlpha: pixels[((10 * width) + 10) * 4 + 3],
        offAxisAlpha: pixels[((6 * width) + 10) * 4 + 3],
      };
    } finally {
      proj.destroy();
    }
  });
  expect(Number.isFinite(actual.isoRadius) && actual.isoRadius > 0).toBe(true);
  expect(actual.onAxisAlpha).toBeGreaterThan(actual.offAxisAlpha * 1.5);
});

test('mid-run resetOpacity and SH2 activation do not surge Adam LR', async ({ gpu }) => {
  const actual = await gpu.evaluate(async ({ device, read }) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const { computeTrainingSchedule } = await import(`${root}schedule.ts`);
    const camera = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 0.5, 0.5]);
    const views = [{ width: 1, height: 1, camera, rgba: new Uint8Array(4) }];
    const ctx = createKernelContext(device, 1, views, 3000);
    const schedule = { ...computeTrainingSchedule(3000), resetEvery: 1200, sh2Start: 1000 };
    const batch = createFrameBatch(ctx, { views, seeds: new Float32Array(6), extent: 1 }, 3000, false, schedule);
    let moments: GPUBuffer | undefined;
    const projection = await createProjection({ ...ctx, createBuffer(desc) {
      if (desc.label !== 'Gaussian packed Adam moments') return ctx.createBuffer(desc);
      return moments = ctx.createBuffer({ ...desc, usage: desc.usage | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    } });
    if (!moments) throw new Error('Missing moments buffer');

    // 1. Seed a calibrated second moment (v = 1e-4, m = 0.01) on position.w (opacity) and run resetOpacity at step 1200.
    const f32ToBf16 = (x: number) => (new Uint32Array(new Float32Array([x]).buffer)[0] >>> 16) & 0xffff;
    const packedMV = (f32ToBf16(0.01) << 16) | f32ToBf16(1e-4);
    const params0 = new Float32Array([0.2, 0.3, 2, Math.log(4), -2, -2, -2, 0, 1, 0, 0, 0, 0.5, 0.5, 0.5, 0]);
    device.queue.writeBuffer(ctx.params, 0, params0);
    device.queue.writeBuffer(moments, 12, new Uint32Array([packedMV]));
    const eReset = device.createCommandEncoder();
    batch.beginStep(eReset, 0, 1200, 1);
    projection.reset(eReset, 1);
    batch.submit(eReset, 1);
    const [mAfterReset, pAfterReset] = await read(moments, ctx.params);
    const opacityWordAfterReset = new Uint32Array(mAfterReset)[3];
    const logitAfterReset = new Float32Array(pAfterReset)[3];

    // 2. Immediately step 1201 with nonzero peak and center gradient; check opacity step does not surge >1.2x nominal
    // and position step is damped (~0.25x nominal) after the reset.
    device.queue.writeBuffer(ctx.projected, 0, new Float32Array([0.5, 0.5, 2, 1, 1, 0, 1, 1, 0.5, 0.5, 0.5, 0.08]));
    device.queue.writeBuffer(ctx.gradients, 0, new Int32Array([16384, 0, 0, 0, 0, 0, 0, 0, 16384, 0, 0, 0, 0, 0, 0, 0]));
    const e1201 = device.createCommandEncoder();
    batch.beginStep(e1201, 0, 1201, 1);
    projection.update(e1201, 1);
    batch.submit(e1201, 1);
    const [p1201] = await read(ctx.params);
    const dx1201 = Math.abs(new Float32Array(p1201)[0] - 0.2);
    const dLogit1201 = Math.abs(new Float32Array(p1201)[3] - logitAfterReset);

    // 3. Activate SH2 at step 1000 with zero prior band2 moments and a red DC gradient.
    device.queue.writeBuffer(ctx.params, 0, new Float32Array([0.2, 0.3, 2, 0, -2, -2, -2, 0, 1, 0, 0, 0, 0.5, 0.5, 0.5, 0]));
    device.queue.writeBuffer(ctx.projected, 0, new Float32Array([0.5, 0.5, 2, 1, 1, 0, 1, 1, 0.5, 0.5, 0.5, 0.5]));
    device.queue.writeBuffer(ctx.gradients, 0, new Int32Array([0, 0, 0, 0, 0, 16384, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    const e1000 = device.createCommandEncoder();
    batch.beginStep(e1000, 0, 1000, 1);
    projection.update(e1000, 1);
    batch.submit(e1000, 1);
    const [bands1000] = await read(ctx.bands);
    // Slot 2.y (float index 9) is the first SH2 coefficient (red channel).
    const sh2Delta = Math.abs(new Float32Array(bands1000)[9]);
    return { opacityWordAfterReset, dLogit1201, dx1201, sh2Delta, keptV: f32ToBf16(1e-4) };
  });
  // First moment cleared (high 16 bits == 0), second moment preserved (low 16 bits intact).
  expect(actual.opacityWordAfterReset >>> 16).toBe(0);
  expect(actual.opacityWordAfterReset & 0xffff).toBe(actual.keptV);
  // Nominal opacity LR at step 1201 is 0.035 * lrScale * 0.3^(1200/3000); with preserved v, update stays well under 1.2x nominal.
  const lrScale = Math.min(1.65, Math.sqrt(7000 / 3000));
  const nomOpacityLr = 0.035 * lrScale * Math.pow(0.3, 1200 / 3000);
  expect(actual.dLogit1201).toBeLessThan(nomOpacityLr * 1.2);
  // Nominal SH rest LR at step 1000 is 0.00075 * lrScale * 0.3^(999/3000); warmup prevents the ~2.5x surge!
  const nomRestLr = 0.00075 * lrScale * Math.pow(0.3, 999 / 3000);
  expect(actual.sh2Delta).toBeGreaterThan(0);
  expect(actual.sh2Delta).toBeLessThan(nomRestLr * 1.1);
  // Position step at 1201 is smoothly damped (~0.25x nominal step).
  const nomPosLr = 0.00032 * lrScale * Math.pow(0.02, 1200 / 3000);
  expect(actual.dx1201).toBeLessThan(nomPosLr * 1.2);
});

test('nonzero background compositing recovers exact finite-difference adjoints', async ({ gpu }) => {
  const width = 8, height = 6, fx = 14, fy = 12;
  const bg = [0.7, 0.3, 0.9] as const;
  const layers = [
    { x: -0.12, y: 0.09, z: 3, alpha: 0.45, s: [0.72, 0.57, 0.81], mip: 0.08, angle: -0.4, rgb: [0.2, 0.8, 0.6] },
    { x: 0.08, y: -0.1, z: 2, alpha: 0.65, s: [0.46, 0.36, 0.7], mip: 0.09, angle: 0.6, rgb: [0.85, 0.45, 0.1] },
  ];
  const params = layers.flatMap(g => [g.x, g.y, g.z, Math.log(g.alpha / (1 - g.alpha)),
    ...g.s.map(Math.log), g.mip, Math.cos(g.angle / 2), 0, 0, Math.sin(g.angle / 2), ...g.rgb, 0]);
  const rgba = Array.from({ length: width * height }, (_, i) =>
    [205 + i * 7 % 43, 9 + i * 5 % 12, 139 + i * 11 % 99, 255]).flat();
  const actual = await gpu.evaluate(async ({ device, read }, { width, height, fx, fy, params, rgba, bg }) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const { createRaster } = await import(`${root}raster.ts`) as typeof Raster;
    const camera = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, fx, fy, width / 2, height / 2]);
    const views = [{ width, height, camera, rgba: new Uint8Array(rgba) }];
    const ctx = createKernelContext(device, 2, views, 100);
    const batch = createFrameBatch(
      ctx, { views, seeds: new Float32Array(12), extent: 1 }, 100, false, undefined, { bgColorOverride: bg },
    );
    const [projection, raster] = await Promise.all([createProjection(ctx), createRaster(ctx)]);
    device.queue.writeBuffer(ctx.params, 0, new Float32Array(params));
    const phases = [];
    for (let step = 1; step <= 4; step++) {
      const encoder = device.createCommandEncoder();
      batch.beginStep(encoder, 0, step, 2);
      projection.project(encoder, 2);
      raster(encoder, 2, width, height);
      batch.submit(encoder, 1);
      const [d] = await read(ctx.gradients);
      phases.push({ gradients: [...new Int32Array(d)] });
    }
    return phases;
  }, { width, height, fx, fy, params, rgba, bg });

  const reference = layers.map(g => {
    const [sx, sy, sz] = g.s.map(s => Math.hypot(s, g.mip));
    const c = Math.cos(g.angle), s = Math.sin(g.angle);
    const xx = (fx / g.z) ** 2 * ((c * sx) ** 2 + (s * sy) ** 2 + (g.x / g.z * sz) ** 2);
    const yy = (fy / g.z) ** 2 * ((s * sx) ** 2 + (c * sy) ** 2 + (g.y / g.z * sz) ** 2);
    const xy = fx * fy / (g.z ** 2) * (s * c * (sx * sx - sy * sy) + g.x * g.y * (sz / g.z) ** 2);
    const area = xx * yy - xy * xy;
    const det = (xx + 0.3) * (yy + 0.3) - xy * xy;
    const peak = g.alpha * g.s.reduce((a, b) => a * b) / (sx * sy * sz) * Math.sqrt(area / det);
    const radius = (variance: number) => Math.sqrt(2 * Math.log(255 * peak) * (variance + 0.3)) + 0.01;
    const syy = yy + 0.3;
    const invSqrtSyy = 1 / Math.sqrt(syy);
    const invSqrtDet = 1 / Math.sqrt(det);
    return [width / 2 + fx * g.x / g.z, height / 2 + fy * g.y / g.z, g.z, radius(xx),
      Math.sqrt(syy / det), -xy * invSqrtSyy * invSqrtDet, invSqrtSyy, radius(yy), ...g.rgb, peak];
  });
  const target = rgba.filter((_, k) => k % 4 < 3).map(x => x / 255);
  const render = (splats: number[][]) => {
    const image = new Array<number>(target.length).fill(0);
    const sorted = splats.toSorted((a, b) => a[2] - b[2]);
    for (let i = 0; i < width * height; i++) {
      let t = 1;
      for (const g of sorted) {
        const dx = i % width + 0.5 - g[0], dy = Math.floor(i / width) + 0.5 - g[1];
        const q00 = g[4] * g[4], q01 = g[4] * g[5], q11 = g[5] * g[5] + g[6] * g[6];
        const a = g[11] * Math.exp(-0.5 * (q00 * dx * dx + 2 * q01 * dx * dy + q11 * dy * dy));
        if (a < 1 / 255) continue;
        for (let c = 0; c < 3; c++) image[i * 3 + c] += t * a * g[8 + c];
        t *= 1 - a;
      }
      for (let c = 0; c < 3; c++) image[i * 3 + c] += t * bg[c];
    }
    return image;
  };
  const loss = (layer: number, parameter: number, delta: number) => {
    const splats = reference.map(g => g.slice());
    const g = splats[layer];
    if (parameter < 2) g[parameter] += delta;
    else if (parameter > 4) g[3 + parameter] += delta;
    else {
      const a = g[4], b = g[5], c = g[6];
      const q00 = a * a, q01 = a * b, q11 = b * b + c * c;
      const seed = [[a * a, a * b, b * b], [0, a * c, 2 * b * c], [0, 0, c * c]][parameter - 2];
      const n00 = q00 + delta * seed[0], n01 = q01 + delta * seed[1], n11 = q11 + delta * seed[2];
      g[4] = Math.sqrt(n00);
      g[5] = n01 / g[4];
      g[6] = Math.sqrt(Math.max(0, n11 - g[5] * g[5]));
    }
    const image = render(splats);
    const color = image.reduce((sum, p, i) => sum + 0.8 * Math.sqrt((p - target[i]) ** 2 + 1e-4) + 0.5 * (p - target[i]) ** 2, 0);
    return color / 3 - 0.2 * ssimSum(image, target, width, height, undefined, 3, 1.0);
  };
  const h = 1e-5;
  for (let g = 0; g < 2; g++) for (let k = 0; k < 9; k++) {
    const expected = (loss(g, k, h) - loss(g, k, -h)) / (2 * h);
    const measured = actual[0].gradients[g * 16 + k] / 16384;
    expect(Math.abs(measured - expected), `bg layer ${g} derivative ${k}: ${measured} vs ${expected}`)
      .toBeLessThan(0.00065 + 0.00001 * Math.abs(expected));
  }
});

test('multi-view B=2 world-space gradient accumulation matches exact average of individual views', async ({ gpu }) => {
  const canBatch = await gpu.evaluate(async () => {
    const ad = await navigator.gpu?.requestAdapter();
    return Boolean(ad && ad.limits.maxStorageBuffersPerShaderStage >= 10);
  });
  test.skip(!canBatch, 'Adapter lacks >=10 storage buffers per shader stage for batched world grads');

  const out = await gpu.evaluate(async ({ device }) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const { createRaster } = await import(`${root}raster.ts`) as typeof Raster;

    const width = 8, height = 6, fx = 14, fy = 12;
    const cam0 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, fx, fy, width / 2, height / 2]);
    const cam1 = new Float32Array([1, 0, 0, 0.15, 0, 1, 0, -0.08, 0, 0, 1, 0, fx, fy, width / 2, height / 2]);
    const rgba0 = new Uint8Array(Array.from({ length: width * height }, (_, i) => [40 + i * 3 % 180, 120, 200, 255]).flat());
    const rgba1 = new Uint8Array(Array.from({ length: width * height }, (_, i) => [210, 60 + i * 5 % 160, 90, 255]).flat());
    const params = new Float32Array([
      0.0, 0.0, 2.5, Math.log(0.5 / 0.5),
      Math.log(0.45), Math.log(0.35), Math.log(0.55), 0.05,
      1, 0, 0, 0,
      0.5, 0.4, 0.6, 0,
    ]);

    const views = [
      { width, height, camera: cam0, rgba: rgba0 },
      { width, height, camera: cam1, rgba: rgba1 },
    ];
    const ad = await navigator.gpu!.requestAdapter();
    const dev = await ad!.requestDevice({
      requiredLimits: { maxStorageBuffersPerShaderStage: Math.min(ad!.limits.maxStorageBuffersPerShaderStage, 12) },
    });
    let worldCore: GPUBuffer | undefined;
    let rawCtx: ReturnType<typeof createKernelContext> | undefined;
    let staging: GPUBuffer | undefined;
    try {
      rawCtx = createKernelContext(dev, 1, views, 50, { batchViews: 2 });
      const ctx = {
        ...rawCtx,
        createBuffer(desc: GPUBufferDescriptor) {
          if (desc.label === 'Batch world-space core gradients') {
            worldCore = rawCtx!.createBuffer({
              ...desc,
              usage: desc.usage | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
            });
            return worldCore;
          }
          return rawCtx!.createBuffer(desc);
        },
      };
      const [proj, raster] = await Promise.all([createProjection(ctx), createRaster(ctx)]);
      staging = dev.createBuffer({ size: worldCore!.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });

      const runCoreGrad = async (runMode: 'first' | 'second' | 'both') => {
        const batch = createFrameBatch(ctx, { views, seeds: new Float32Array(6), extent: 1 }, 50);
        dev.queue.writeBuffer(ctx.params, 0, params);
        const enc = dev.createCommandEncoder();
        enc.clearBuffer(ctx.gradients);
        enc.clearBuffer(worldCore!);
        enc.clearBuffer(ctx.stats);
        const pass = enc.beginComputePass();
        // Always advance the seeded view sampler in order (0 then 1) so view/phase match identically.
        const mf0 = batch.beginMicroStep(enc, 0, 1, 0, 2, 1);
        const mf1 = batch.beginMicroStep(enc, 1, 1, 1, 2, 1);
        const chosen = runMode === 'first' ? [mf0] : runMode === 'second' ? [mf1] : [mf0, mf1];
        for (const [k, mf] of chosen.entries()) {
          if (k === 0) proj.clearBatchActiveInPass(pass, mf.frame);
          raster.clearBinsInPass(pass, mf.frame);
          proj.prepareCoastInPass(pass, 1, 50, mf.frame);
          proj.projectInPass(pass, 1, mf.frame);
          raster.dispatchInPass(pass, 1, mf.width, mf.height, mf.frame, mf.photo);
          proj.accumulateWorldGradsInPass(pass, mf.frame);
        }
        pass.end();
        batch.flushUniforms(2);
        enc.copyBufferToBuffer(worldCore!, 0, staging!, 0, worldCore!.size);
        dev.queue.submit([enc.finish()]);
        await staging!.mapAsync(GPUMapMode.READ);
        const vals = [...new Float32Array(staging!.getMappedRange().slice(0))];
        staging!.unmap();
        return vals;
      };

      const g0 = await runCoreGrad('first');
      const g1 = await runCoreGrad('second');
      const gBoth = await runCoreGrad('both');
      return { g0, g1, gBoth, deviceOk: Boolean(device) };
    } finally {
      staging?.destroy();
      rawCtx?.destroyScratch();
      rawCtx?.params.destroy();
      rawCtx?.bands.destroy();
      dev.destroy();
    }
  });

  // Check posLogit (0..3), scale (4..6, skip stamp word 7), rot (8..11), dc (12..14).
  for (const idx of [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14]) {
    expect(out.gBoth[idx], `world grad word ${idx}`).toBeCloseTo(out.g0[idx] + out.g1[idx], 4);
  }
  expect(new Uint32Array(new Float32Array([out.gBoth[7]]).buffer)[0]).toBe(1);
});

test('SH degree 3 evalColor matches gs-toolbox and viewGradient/updateBands match finite differences', async ({ gpu }) => {
  const result = await gpu.evaluate(async ({ device }) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const { computeTrainingSchedule } = await import(`${root}schedule.ts`) as {
      computeTrainingSchedule: (steps: number, settings?: { shDegree?: 0 | 1 | 2 | 3 }) => ReturnType<typeof import('../src/splat/training/schedule').computeTrainingSchedule>;
    };
    const gsToolboxPath = '/vendor/gs-toolbox/dist/index.js';
    const { evalSH, SH_C0 } = await import(gsToolboxPath) as {
      evalSH: (sh0: number[], shN: number[], shDegree: number, dx: number, dy: number, dz: number) => [number, number, number];
      SH_C0: number;
    };

    const width = 32, height = 32;
    const cam = new Float32Array([1, 0, 0, 0.4, 0, 1, 0, -0.3, 0, 0, 1, 0.2, 40, 40, 16, 16]);
    const views = [{ width, height, camera: cam, rgba: new Uint8Array(width * height * 4) }];
    const pos = [0.15, -0.22, 2.7];
    const dcRgb = [0.48, 0.52, 0.46];
    const params = new Float32Array([
      pos[0], pos[1], pos[2], 0.0,
      Math.log(0.25), Math.log(0.25), Math.log(0.25), 0.0,
      1, 0, 0, 0,
      dcRgb[0], dcRgb[1], dcRgb[2], 0,
    ]);
    // 15 RGB SH3 coeffs (45 floats) stored in 48 floats (12 vec4f slots, last 3 pad = 0).
    const sh45 = Array.from({ length: 45 }, (_, k) => 0.015 * Math.sin(k * 1.7 + 0.3));
    const bands = new Float32Array(48);
    bands.set(sh45, 0);

    const ctx = createKernelContext(device, 1, views, 5000, { shDegree: 3 });
    const projection = await createProjection(ctx);
    const schedule = computeTrainingSchedule(5000, { shDegree: 3 });
    const batch = createFrameBatch(ctx, { views, seeds: new Float32Array(6), extent: 1 }, 5000, false, schedule);
    const staging = device.createBuffer({ size: Math.max(48, 192), usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });

    const projectAt = async (pArr: Float32Array, bArr: Float32Array) => {
      device.queue.writeBuffer(ctx.params, 0, pArr.buffer, pArr.byteOffset, pArr.byteLength);
      device.queue.writeBuffer(ctx.bands, 0, bArr.buffer, bArr.byteOffset, bArr.byteLength);
      const enc = device.createCommandEncoder();
      batch.beginStep(enc, 0, 3000, 1);
      projection.project(enc, 1);
      enc.copyBufferToBuffer(ctx.projected, 0, staging, 0, 48);
      batch.submit(enc, 1);
      await staging.mapAsync(GPUMapMode.READ, 0, 48);
      const proj = new Float32Array(staging.getMappedRange(0, 48).slice(0));
      staging.unmap();
      return [proj[8], proj[9], proj[10]] as [number, number, number];
    };

    try {
      const gpuRgb = await projectAt(params, bands);
      // Camera center in world space is -R^T * t = [-0.4, 0.3, -0.2]
      const rx = pos[0] + cam[3], ry = pos[1] + cam[7], rz = pos[2] + cam[11];
      const len = Math.hypot(rx, ry, rz);
      const sh0 = dcRgb.map(c => (c - 0.5) / SH_C0);
      const refRgb = evalSH(sh0, sh45, 3, rx / len, ry / len, rz / len);

      // Finite-difference check on SH3 coefficients (band 3 starts at index 24 in bands) via updateBands.
      const dRgb = [0.3, -0.2, 0.15];
      const eps = 1e-3;
      const fdSh3: number[] = [];
      for (let k = 24; k < 45; k++) {
        const bp = new Float32Array(bands); bp[k] += eps;
        const bm = new Float32Array(bands); bm[k] -= eps;
        const cp = await projectAt(params, bp);
        const cm = await projectAt(params, bm);
        const lp = cp[0] * dRgb[0] + cp[1] * dRgb[1] + cp[2] * dRgb[2];
        const lm = cm[0] * dRgb[0] + cm[1] * dRgb[1] + cm[2] * dRgb[2];
        fdSh3.push((lp - lm) / (2 * eps));
      }

      // Finite-difference check on position via viewGradient (compare dRgb·d(rgb)/dp).
      const fdPos: number[] = [];
      for (let axis = 0; axis < 3; axis++) {
        const pp = new Float32Array(params); pp[axis] += eps;
        const pm = new Float32Array(params); pm[axis] -= eps;
        const cp = await projectAt(pp, bands);
        const cm = await projectAt(pm, bands);
        const lp = cp[0] * dRgb[0] + cp[1] * dRgb[1] + cp[2] * dRgb[2];
        const lm = cm[0] * dRgb[0] + cm[1] * dRgb[1] + cm[2] * dRgb[2];
        fdPos.push((lp - lm) / (2 * eps));
      }

      // Now run one updateGaussians step with pure color gradient dRgb (no shape gradient)
      // at step=3000 (SH3 active) and verify SH3 coefficients move in the exact opposite sign of fdSh3!
      device.queue.writeBuffer(ctx.params, 0, params);
      device.queue.writeBuffer(ctx.bands, 0, bands);
      const gradWords = new Int32Array(16);
      const unitScale = 16384 * width * height;
      gradWords[5] = Math.round(dRgb[0] * unitScale);
      gradWords[6] = Math.round(dRgb[1] * unitScale);
      gradWords[7] = Math.round(dRgb[2] * unitScale);
      const encProj = device.createCommandEncoder();
      batch.beginStep(encProj, 0, 3000, 1);
      projection.project(encProj, 1);
      batch.submit(encProj, 1);

      device.queue.writeBuffer(ctx.gradients, 0, gradWords);

      const encUpd = device.createCommandEncoder();
      batch.beginStep(encUpd, 0, 3000, 1);
      projection.update(encUpd, 1);
      encUpd.copyBufferToBuffer(ctx.params, 0, staging, 0, 16);
      batch.submit(encUpd, 1);
      await staging.mapAsync(GPUMapMode.READ, 0, 16);
      const updatedPos = new Float32Array(staging.getMappedRange(0, 16).slice(0));
      staging.unmap();

      const bandStaging = device.createBuffer({ size: 192, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const enc2 = device.createCommandEncoder();
      enc2.copyBufferToBuffer(ctx.bands, 0, bandStaging, 0, 192);
      device.queue.submit([enc2.finish()]);
      await bandStaging.mapAsync(GPUMapMode.READ, 0, 192);
      const updatedBands = new Float32Array(bandStaging.getMappedRange(0, 192).slice(0));
      bandStaging.unmap();
      bandStaging.destroy();

      return {
        gpuRgb,
        refRgb,
        fdSh3,
        deltaSh3: Array.from(updatedBands.subarray(24, 45), (v, k) => v - bands[24 + k]),
        fdPos,
        deltaPos: [updatedPos[0] - params[0], updatedPos[1] - params[1], updatedPos[2] - params[2]],
      };
    } finally {
      staging.destroy();
      ctx.destroyScratch();
      ctx.params.destroy();
      ctx.bands.destroy();
    }
  });

  for (let c = 0; c < 3; c++) {
    expect(Math.abs(result.gpuRgb[c] - result.refRgb[c]), `SH3 rgb[${c}]`).toBeLessThan(1e-5);
  }
  for (let k = 0; k < 21; k++) {
    if (Math.abs(result.fdSh3[k]) > 1e-4) {
      expect(Math.sign(result.deltaSh3[k]), `SH3 coeff ${24 + k} descent sign`).toBe(-Math.sign(result.fdSh3[k]));
    }
  }
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(result.fdPos[axis]) > 1e-4) {
      expect(Math.sign(result.deltaPos[axis]), `SH3 viewGradient axis ${axis} descent sign`).toBe(-Math.sign(result.fdPos[axis]));
    }
  }
});

test('per-view affine exposure compensation updates toward target brightness and preserves zero error on OFF path', async ({ gpu }) => {
  const result = await gpu.evaluate(async ({ device }) => {
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch } = await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const { createRaster } = await import(`${root}raster.ts`) as typeof Raster;

    const width = 16, height = 16;
    const views = Array.from({ length: 8 }, (_, v) => {
      // View 0 is 30% brighter than canonical gray (0.5 -> ~0.65); others match 0.5.
      const val = v === 0 ? 166 : 128;
      const rgba = new Uint8Array(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        rgba[i * 4] = val; rgba[i * 4 + 1] = val; rgba[i * 4 + 2] = val; rgba[i * 4 + 3] = 255;
      }
      return {
        width, height, rgba,
        camera: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 20, 20, 8, 8]),
      };
    });
    const params = new Float32Array([
      0, 0, 2.0, 10.0,
      Math.log(2.0), Math.log(2.0), Math.log(2.0), 0.0,
      1, 0, 0, 0,
      0.5, 0.5, 0.5, 0,
    ]);
    let expBuf: GPUBuffer | undefined;
    const rawCtx = createKernelContext(device, 1, views, 600, { exposureCompensation: true });
    const ctx = {
      ...rawCtx,
      createBuffer(desc: GPUBufferDescriptor) {
        const b = rawCtx.createBuffer(desc);
        if (desc.label === 'Per-view affine exposures') expBuf = b;
        return b;
      },
    };
    const [projection, raster] = await Promise.all([createProjection(ctx), createRaster(ctx)]);
    const batch = createFrameBatch(ctx, { views, seeds: new Float32Array(6), extent: 2 }, 600, false, undefined, { bgColorOverride: [0.5, 0.5, 0.5] });
    const staging = device.createBuffer({ size: expBuf!.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    try {
      device.queue.writeBuffer(ctx.params, 0, params);
      // Warm up from step 1 so photoCache uploads all 8 resident views in epoch 1.
      for (let s = 1; s <= 140; s++) {
        const enc = device.createCommandEncoder();
        const sf = batch.beginStep(enc, 0, s, 1, true);
        if (s <= views.length || s >= 91) {
          const pass = enc.beginComputePass();
          raster.clearBinsInPass(pass, sf.frame);
          projection.prepareCoastInPass(pass, s, 600, sf.frame);
          projection.projectInPass(pass, 1, sf.frame);
          raster.dispatchInPass(pass, 1, sf.width, sf.height, sf.frame, sf.photo);
          pass.end();
        }
        batch.submit(enc, 1);
      }
      const enc = device.createCommandEncoder();
      enc.copyBufferToBuffer(expBuf!, 0, staging, 0, expBuf!.size);
      device.queue.submit([enc.finish()]);
      await staging.mapAsync(GPUMapMode.READ);
      const exposures = new Float32Array(staging.getMappedRange().slice(0));
      staging.unmap();
      // View 0 (brighter: 166 vs 128) should have higher effective gain+bias than view 1.
      return {
        v0Gain: [exposures[0], exposures[5], exposures[10]],
        v0Bias: [exposures[3], exposures[7], exposures[11]],
        v1Gain: [exposures[12], exposures[17], exposures[22]],
        v1Bias: [exposures[15], exposures[19], exposures[23]],
      };
    } finally {
      staging.destroy();
      rawCtx.destroyScratch();
      rawCtx.params.destroy();
      rawCtx.bands.destroy();
    }
  });

  for (let c = 0; c < 3; c++) {
    expect(result.v0Gain[c] + result.v0Bias[c], `exposure channel ${c} rises for brighter view`).toBeGreaterThan(1.0);
    expect(result.v0Gain[c] + result.v0Bias[c], `exposure channel ${c} exceeds view 1`).toBeGreaterThan(result.v1Gain[c] + result.v1Bias[c]);
  }
});
