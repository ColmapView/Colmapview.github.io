import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import type * as ReconstructionStore from '../src/store/stores/reconstructionStore';
import type * as Kernels from '../src/splat/training/kernels';
import type * as Mip from '../src/splat/training/mip';
import type * as Model from '../src/splat/training/model';
import type * as Projection from '../src/splat/training/projection';
import type * as Raster from '../src/splat/training/raster';
import type * as Seed from '../src/splat/training/seed';
import type * as Stereo from '../src/splat/training/stereo';
import type * as TrainingCamera from '../src/splat/training/trainingCamera';
import type * as TrainingPoints from '../src/splat/training/trainingPoints';
import type { Image as ColmapImage } from '../src/types/colmap';
import type * as CameraFrames from '../src/splat/webgpu/cameraFrames';
import type * as GaussianRenderer from '../src/splat/webgpu/gaussianRenderer';
import type * as Preview from '../src/splat/training/preview';
import type * as PreviewChannel from '../src/splat/core/previewChannel';
import type * as Metrics from '../src/splat/webgpu/psnrSplatSession';
import type * as Telemetry from '../src/splat/core/webGpuSplatTelemetry';
import { dropDatasetFiles } from './fixtures/load-test-data';
import { Scene3DPageObject } from './fixtures/page-objects/scene-3d';
import { getImageCount, waitForSceneProbe } from './fixtures/splat-probe';
import type { PhotoResponse, PhotoRequest } from '../src/splat/training/trainingPhoto.worker';

// Import the trainer through Vite in the browser, not in the Playwright process.
interface BrowserTrainer {
  optimizeGaussians(
    data: {
      seeds: Float32Array;
      extent: number;
      views: { width: number; height: number; camera: Float32Array; rgba: Uint8Array }[];
    },
    signal: AbortSignal,
    report: (progress: { completed: number; loss?: number }) => void,
    steps: number,
  ): Promise<Float32Array>;
}

// Two calibrated views of a textured card. A baseline of 0.1 at Z=3 shifts the
// texture by exactly two pixels. Keep the canvases and image bytes in the page.
function makeCard() {
  const width = 47, height = 35, focal = 60, z = 3;
  const cx = width / 2, cy = height / 2;
  const camera = { cameraId: 1, modelId: 1 as const, width, height, params: [focal, focal, cx, cy] };
  const color = (x: number, y: number) => [x < 0 ? 230 : 120, 160 + y * 3, x < 0 ? 80 : 220];
  const points: number[][] = [];
  for (let y = -14; y <= 14; y += 2) {
    for (let x = -20; x <= 20; x += 2) {
      points.push([x * z / focal, y * z / focal, z, ...color(x, y)]);
    }
  }
  const photos = [-1, 1].map((shift, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    const pixels = ctx.createImageData(width, height);
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const x = col + 0.5 - cx - shift, y = row + 0.5 - cy;
        const offset = (row * width + col) * 4;
        if (Math.abs(x) <= 21 && Math.abs(y) <= 15) pixels.data.set(color(x, y), offset);
        pixels.data[offset + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return { name: `card-${i + 1}.png`, tx: shift * z / focal, canvas, rgba: new Uint8Array(pixels.data.buffer) };
  });
  return { camera, photos, points };
}

test('training photo worker keeps quarter-scale pixels aligned with the calibrated camera', async ({ page }) => {
  await page.goto('/e2e-webgpu-harness.html', { waitUntil: 'domcontentloaded' });
  const photos = [
    { name: 'even.jpg', type: 'image/jpeg', width: 1026, height: 690, targetWidth: 257, targetHeight: 173 },
    { name: 'odd.jpg', type: 'image/jpeg', width: 1025, height: 689, targetWidth: 256, targetHeight: 172 },
    { name: 'alpha.png', type: 'image/png', width: 1026, height: 690, targetWidth: 257, targetHeight: 173 },
  ];
  const results = await page.evaluate(async photos => {
    let worker: Worker | undefined;
    const results = [];
    try {
      for (const [id, { name, type, width, height, targetWidth, targetHeight }] of photos.entries()) {
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d')!;
        const pixels = ctx.createImageData(width, height);
        // Fine luminance ramps reveal fractional-pixel drift; asymmetric color
        // gradients distinguish flipped axes and swapped channels.
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          const v = 16 + 6 * Math.abs(x % 24 - 12) + 5 * Math.abs(y % 28 - 14);
          const p = (y * width + x) * 4;
          pixels.data[p] = v + 80 * x / width;
          pixels.data[p + 1] = v + 80 * y / height;
          pixels.data[p + 2] = v + 80 * (1 - x / width);
          pixels.data[p + 3] = type === 'image/png' ? 128 : 255;
        }
        ctx.putImageData(pixels, 0, 0);
        const file = new File([await canvas.convertToBlob({ type, quality: 0.95 })], name, { type });
        const { promise, resolve, reject } = Promise.withResolvers<PhotoResponse>();
        worker ??= new Worker('/src/splat/training/trainingPhoto.worker.ts', { type: 'module' });
        worker.onmessage = event => resolve(event.data);
        worker.onerror = event => reject(new Error(event.message));
        worker.postMessage({
          file, maxPixels: 1_000_000, maxImageSize: 260, qvec: [1, 0, 0, 0], tvec: [id, -1, 2],
          camera: { cameraId: id + 1, modelId: 1, width, height, params: [820, 810, 501, 342] },
        } satisfies PhotoRequest);
        const view = await promise;
        if ('error' in view) throw new Error(`${name}: ${view.error}`);

        // Reference the original full decode, not the uncompressed canvas.
        const bitmap = await createImageBitmap(file, {
          resizeWidth: targetWidth, resizeHeight: targetHeight, resizeQuality: 'high',
        });
        const ref = new OffscreenCanvas(targetWidth, targetHeight).getContext('2d', { alpha: false, willReadFrequently: true })!;
        ref.drawImage(bitmap, 0, 0);
        bitmap.close();
        const expected = ref.getImageData(0, 0, targetWidth, targetHeight).data;
        let error = 0;
        for (let i = 0; i < expected.length; i++) error += (view.rgba[i] - expected[i]) ** 2;
        results.push({
          width: view.width, height: view.height, bytes: view.rgba.byteLength,
          camera: [...view.camera], rmse: Math.sqrt(error / expected.length),
        });
      }
      return results;
    } finally {
      worker?.terminate();
    }
  }, photos);
  for (const [id, { name, width, height, targetWidth, targetHeight }] of photos.entries()) {
    const sx = targetWidth / width, sy = targetHeight / height;
    const { rmse, ...geometry } = results[id];
    expect(geometry, name).toEqual({
      width: targetWidth, height: targetHeight, bytes: targetWidth * targetHeight * 4,
      camera: [1, 0, 0, id, 0, 1, 0, -1, 0, 0, 1, 2, 820 * sx, 810 * sy, 501 * sx, 342 * sy].map(Math.fround),
    });
    // Allow JPEG rounding but not a direct quarter decode's accumulating
    // half-pixel shift. The bitmap fallback must match exactly.
    if (name === 'even.jpg') expect(rmse, name).toBeLessThan(3.5);
    else expect(rmse, name).toBe(0);
  }
});

test('training improves both calibrated views after PLY export and changes geometry, opacity and color', async ({ page }) => {
  await page.goto('/e2e-webgpu-harness.html', { waitUntil: 'domcontentloaded' });
  const card = await page.evaluateHandle(makeCard);
  const result = await card.evaluate(async ({ camera, photos, points }) => {
    const trainPath = '/src/splat/training/train.ts';
    const modelPath = '/src/splat/training/model.ts';
    const seedPath = '/src/splat/training/seed.ts';
    const metricPath = '/src/splat/webgpu/psnrSplatSession.ts';
    const { optimizeGaussians } = await import(trainPath) as BrowserTrainer;
    const { encodeGaussianPly } = await import(modelPath) as typeof Model;
    const { seedGaussians, interleaveGaussians } = await import(seedPath) as typeof Seed;
    const { createWebGpuSplatPsnrSession } = await import(metricPath) as typeof Metrics;
    const { width, height, params } = camera;
    const views = photos.map(({ tx, rgba }) => ({
      width, height, rgba,
      camera: new Float32Array([1, 0, 0, tx, 0, 1, 0, 0, 0, 0, 1, 0, ...params]),
    }));
    const seeds = new Float32Array(points.flatMap(([x, y, z, r, g, b]) => [x, y, z, r / 255, g / 255, b / 255]));
    const extent = 1.5;
    const initial = interleaveGaussians(seedGaussians(seeds, extent));
    // Finish before the first growth interval so rows still correspond to their seeds.
    const steps = 80;
    const samples: { step: number; loss: number; ms: number }[] = [];
    const start = performance.now();
    const trained = await optimizeGaussians({ views, seeds, extent }, new AbortController().signal, p => {
      if (p.loss !== undefined) samples.push({ step: p.completed, loss: p.loss, ms: performance.now() - start });
    }, steps);
    const elapsedMs = performance.now() - start;
    const stride = initial.length / points.length;
    const maxChange = (field: number, channels: number) => {
      let max = 0;
      for (let i = field; i < initial.length; i += stride) {
        for (let j = i; j < i + channels; j++) max = Math.max(max, Math.abs(trained[j] - initial[j]));
      }
      return max;
    };

    // Independently measure full-frame error with the viewer's PLY decoder and
    // offscreen renderer, rather than trusting the trainer's sampled loss alone.
    const frames = await Promise.all(photos.map(async ({ name, tx, canvas }, i) => {
      const { promise, resolve } = Promise.withResolvers<Blob | null>();
      canvas.toBlob(resolve);
      const png = await promise;
      if (!png) throw new Error(`Cannot encode ${name}`);
      return {
        width, height, camera, imageFile: new File([png], name, { type: png.type }),
        image: {
          imageId: i + 1, cameraId: camera.cameraId, name, points2D: [],
          qvec: [1, 0, 0, 0] as [number, number, number, number], tvec: [tx, 0, 0] as [number, number, number],
        },
      };
    }));
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter for independent PLY evaluation');
    const device = await adapter.requestDevice();
    const score = async (params: Float32Array) => {
      const session = await createWebGpuSplatPsnrSession({ device, splatFile: encodeGaussianPly(params) });
      try {
        const mse: number[] = [];
        for (const frame of frames) mse.push((await session.computeImageMetric(frame)).mse);
        return mse;
      } finally {
        session.dispose();
      }
    };
    try {
      return {
        steps, elapsedMs, first: samples[0], last: samples.at(-1)!,
        initialMse: await score(initial), trainedMse: await score(trained),
        rawStride: trained.length / points.length, finite: trained.every(Number.isFinite),
        position: maxChange(0, 3), opacity: maxChange(3, 1), scale: maxChange(4, 3), color: maxChange(12, 3),
      };
    } finally {
      device.destroy();
    }
  });
  console.log('WebGPU training (ms from start, including setup)', result);
  expect(result.rawStride).toBe(40);
  expect(result.finite).toBe(true);
  expect(result.first.step).toBe(1);
  expect(result.last.step).toBe(result.steps);
  expect(result.last.loss).toBeLessThan(result.first.loss * 0.9);
  for (const [i, initial] of result.initialMse.entries()) expect(result.trainedMse[i]).toBeLessThan(initial * 0.9);
  expect(result.position).toBeGreaterThan(1e-5);
  expect(result.scale).toBeGreaterThan(1e-5);
  expect(result.opacity).toBeGreaterThan(1e-5);
  expect(result.color).toBeGreaterThan(1e-5);
});

test('stereo extends the sparse cloud at the measured plane depth only with parallax', async ({ page }) => {
  await page.goto('/e2e-webgpu-harness.html', { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    // Import through the page's Vite server, not the Node test runner.
    const stereoPath = '/src/splat/training/stereo.ts';
    const { augmentSeeds } = await import(stereoPath) as typeof Stereo;
    const width = 128, height = 96, focal = 120, depth = 3;
    // Three crops of one reproducible, red-dominant texture. A baseline of
    // 0.2 displaces the plane by precisely eight pixels.
    const texture = new Uint8Array((width + 16) * height);
    let state = 31;
    for (let i = 0; i < texture.length; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      texture[i] = 64 + ((state >>> 24) * 3 >> 2);
    }
    const views = [-8, 0, 8].map(shift => {
      const tx = -shift * depth / focal;
      const camera = new Float32Array([1, 0, 0, tx, 0, 1, 0, 0, 0, 0, 1, 0, focal, focal, width / 2, height / 2]);
      const rgba = new Uint8Array(width * height * 4);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const v = texture[y * (width + 16) + x + 8 + shift];
        const p = (y * width + x) * 4;
        rgba[p] = v; rgba[p + 1] = v >> 1; rgba[p + 2] = v >> 2; rgba[p + 3] = 255;
      }
      return { camera, width, height, rgba };
    });
    const seeds = new Float32Array([0, 0, 2.5, 0.25, 0.5, 1]);
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter for stereo');
    const device = await adapter.requestDevice();
    try {
      const { signal } = new AbortController();
      const cloud = await augmentSeeds(device, { views, seeds, extent: 0.22 }, signal);
      const coincident = views.map(view => ({ ...view, camera: views[1].camera }));
      const skipped = await augmentSeeds(device, { views: coincident, seeds, extent: 0.22 }, signal);
      const added = (cloud.seeds.length - seeds.length) / 6;
      let accurate = 0, red = 0;
      for (let p = seeds.length; p < cloud.seeds.length; p += 6) {
        const radius = cloud.stereoRadii?.[(p - seeds.length) / 6];
        if (radius && Math.abs(radius - 1.5 * depth / focal) < 0.004 && Math.abs(cloud.seeds[p + 2] - depth) < 0.1) accurate++;
        red += cloud.seeds[p + 3] - cloud.seeds[p + 5];
      }
      return {
        prefix: [...cloud.seeds.subarray(0, seeds.length)], skipped: [...skipped.seeds],
        added, accurate, red, radii: cloud.stereoRadii?.length,
        valid: cloud.seeds.every(Number.isFinite) && cloud.stereoRadii?.every(r => r > 0 && Number.isFinite(r)),
      };
    } finally {
      device.destroy();
    }
  });
  expect(result.prefix).toEqual([0, 0, 2.5, 0.25, 0.5, 1]);
  expect(result.skipped).toEqual(result.prefix);
  expect(result.valid).toBe(true);
  expect(result.radii).toBe(result.added);
  // Boundary pixels may be filled from distant rays; the dominant surface must be measured.
  expect(result.accurate).toBeGreaterThan(result.added / 2);
  expect(result.red / result.added).toBeGreaterThan(0.2);
  expect(result.red / result.added).toBeLessThan(0.6);
});

test('stereo overlap reads only planned photos but preserves the full camera trajectory', async ({ page }) => {
  await page.goto('/e2e-webgpu-harness.html', { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    // Static imports would load WGSL in Playwright's Node process, not the Vite page.
    const stereoPath = '/src/splat/training/stereo.ts';
    const cameraPath = '/src/splat/training/trainingCamera.ts';
    const pointsPath = '/src/splat/training/trainingPoints.ts';
    const { augmentSeeds, planStereoOverlap } = await import(stereoPath) as typeof Stereo;
    const { packCamera } = await import(cameraPath) as typeof TrainingCamera;
    const { trainingExtent } = await import(pointsPath) as typeof TrainingPoints;

    // Orbit the origin, lingering at one end. Farthest-pose sampling spreads
    // the anchors out, so averaging just the requested centers biases the sky.
    const count = 120, radius = 3;
    let centerX = 0, centerZ = 0;
    const images = Array.from({ length: count }, (_, i): ColmapImage => {
      const yaw = 2 * (i / (count - 1)) ** 2 - 1;
      centerX += radius * Math.sin(yaw) / count;
      centerZ -= radius * Math.cos(yaw) / count;
      return {
        imageId: i + 1, cameraId: 1, name: `orbit-${i}.png`, points2D: [],
        qvec: [Math.cos(yaw / 2), 0, Math.sin(yaw / 2), 0], tvec: [0, 0, radius],
      };
    });
    // Featureless sky can only produce distant samples, not measured matches.
    const width = 40, height = 28;
    const lens = { width, height, fx: 36, fy: 36, cx: width / 2, cy: height / 2 };
    const rgba = new Uint8Array(width * height * 4).fill(255);
    const views = images.map(image => ({ width, height, rgba, camera: packCamera(image, lens) }));
    const seeds = new Float32Array([0, 0, 0, 0.25, 0.5, 1]);
    const extent = trainingExtent(seeds, views);
    const plan = planStereoOverlap(images, seeds);
    if (!plan) throw new Error('No overlap plan for calibrated orbit');
    const ready = new Set(plan.indices), requested = new Set<number>();
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter for stereo');
    const device = await adapter.requestDevice();
    try {
      const { signal } = new AbortController();
      const early = await plan.run(device, index => {
        if (!ready.has(index)) throw new Error(`Stereo requested unprepared photo ${index}`);
        requested.add(index);
        return views[index];
      }, signal);
      const full = await augmentSeeds(device, { views, extent, seeds }, signal);
      if (!early.stereoRadii || !full.stereoRadii) throw new Error('Missing stereo background radii');
      function maxError(a: Float32Array, b: Float32Array) {
        if (a.length !== b.length) throw new Error(`Stereo length mismatch: ${a.length} vs ${b.length}`);
        let error = 0;
        for (let i = 0; i < a.length; i++) error = Math.max(error, Math.abs(a[i] - b[i]));
        return error;
      }
      // The single sparse point is inside the minimum shell of four extents.
      // Check independently in case both paths discard the unselected poses.
      let shellError = 0;
      for (let i = seeds.length; i < early.seeds.length; i += 6) {
        const distance = Math.hypot(early.seeds[i] - centerX, early.seeds[i + 1], early.seeds[i + 2] - centerZ);
        shellError = Math.max(shellError, Math.abs(distance - 4 * extent));
      }
      return {
        planned: plan.indices.length, requested: requested.size,
        added: (early.seeds.length - seeds.length) / 6, radii: early.stereoRadii.length,
        seedError: maxError(early.seeds, full.seeds), radiusError: maxError(early.stereoRadii, full.stereoRadii),
        shellError,
      };
    } finally {
      device.destroy();
    }
  });
  expect(result.planned).toBeGreaterThanOrEqual(28);
  expect(result.planned).toBeLessThanOrEqual(28 * 3);
  expect(result.requested).toBe(result.planned);
  expect(result.added).toBeGreaterThan(0);
  expect(result.radii).toBe(result.added);
  expect(result.seedError).toBeLessThan(1e-5);
  expect(result.radiusError).toBeLessThan(1e-6);
  expect(result.shellError).toBeLessThan(1e-4);
});

test('GPU growth ranks complete axis families, prunes weak splats and resets opacity relatively', async ({ page }) => {
  await page.goto('/e2e-webgpu-harness.html', { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    // Playwright serializes this callback into the page; only Vite there can load the WGSL modules.
    const kernelPath = '/src/splat/training/kernels.ts';
    const projectionPath = '/src/splat/training/projection.ts';
    const seedPath = '/src/splat/training/seed.ts';
    const { createKernelContext, createFrameBatch, STATS_BYTES } = await import(kernelPath) as typeof Kernels;
    const { createProjection } = await import(projectionPath) as typeof Projection;
    const { CORE_FLOATS: stride, SH_FLOATS, seedGaussians } = await import(seedPath) as typeof Seed;
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter for density control');
    const device = await adapter.requestDevice();
    try {
      const capacity = 10;
      const seeds = new Float32Array(capacity * 6);
      const views = [{ width: 1, height: 1, camera: new Float32Array(16), rgba: new Uint8Array(4) }];
      const ctx = { ...createKernelContext(device, capacity, views), capacity };
      const batch = createFrameBatch(ctx, { views, seeds, extent: 1 }, 3000);
      const projection = await createProjection(ctx);
      const params = seedGaussians(seeds, 1);
      const bands = new Float32Array(capacity * SH_FLOATS);
      const history = new Float32Array(capacity * 10);
      const counters = new Uint32Array(history.buffer);
      for (let i = 0; i < capacity; i++) {
        const p = i * stride, h = i * 10;
        const scale = i === 1 ? 0.0005 : 0.04;
        params[p + 3] = i === 0 ? Math.log(19) : Math.log(2 / 3);
        params.fill(Math.log(scale), p + 4, p + 7);
        // Tag each family independently in DC and the first and last SH channels.
        params[p + 12] = i + 1;
        bands[i * SH_FLOATS] = -(i + 1);
        bands[(i + 1) * SH_FLOATS - 2] = i + 1;
        history[h] = i === 0 ? 0.0006 : 0.0001;
        counters[h + 1] = 2;
        history[h + 2] = 2;
        counters[h + 4] = 5;
        counters[h + 5] = i < 2 ? 5 : 3;
        history.set([2, 4, 0], h + 7); // Y outranks X
      }
      const historyOffset = params.byteLength + bands.byteLength;
      const countOffset = historyOffset + history.byteLength;
      const readback = device.createBuffer({
        size: countOffset + 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      async function tick(step: number, count: number) {
        const encoder = device.createCommandEncoder();
        batch.beginStep(encoder, 0, step, count);
        if (step === 1200) projection.reset(encoder, count);
        else projection.grow(encoder, count);
        encoder.copyBufferToBuffer(ctx.params, 0, readback, 0, params.byteLength);
        encoder.copyBufferToBuffer(ctx.bands, 0, readback, params.byteLength, bands.byteLength);
        encoder.copyBufferToBuffer(projection.history, 0, readback, historyOffset, history.byteLength);
        encoder.copyBufferToBuffer(ctx.stats, STATS_BYTES - 4, readback, countOffset, 4);
        batch.submit(encoder, 1);
        await readback.mapAsync(GPUMapMode.READ);
        const data = readback.getMappedRange();
        const values = new Float32Array(data), words = new Uint32Array(data);
        const active = words[words.length - 1];
        if (!active || active > capacity) throw new Error(`Invalid growth count: ${active}`);
        const rows = Array.from({ length: active }, (_, i) => {
          const p = i * stride, b = params.length + i * SH_FLOATS, h = historyOffset / 4 + i * 10;
          return {
            tag: values[b + SH_FLOATS - 2], sh1: values[b], dc: values[p + 12],
            x: values[p], y: values[p + 1],
            sx: Math.exp(values[p + 4]), sy: Math.exp(values[p + 5]),
            alpha: 1 / (1 + Math.exp(-values[p + 3])),
            views: words[h + 1], observations: words[h + 4], etaY: values[h + 8],
          };
        });
        readback.unmap();
        return rows.sort((a, b) => a.tag - b.tag);
      }
      const upload = () => {
        device.queue.writeBuffer(ctx.params, 0, params);
        device.queue.writeBuffer(ctx.bands, 0, bands);
        device.queue.writeBuffer(projection.history, 0, history);
      };
      // A regular tick clears screen statistics but not pending structure observations.
      upload();
      const regular = await tick(900, 9);
      // Only one slot: the first parent's strongest axis beats the tiny clone.
      upload();
      const limited = await tick(1000, 9);
      // Four slots: afford the full XY grid plus a clone. Prune by low
      // structure, transparency and mean blend, but not absence of evidence.
      counters.set([5, 0, 5], 2 * 10 + 4);
      params[3 * stride + 3] = Math.log(1 / 49);
      history[4 * 10 + 2] = 0.05;
      history.fill(0, 5 * 10, 6 * 10);
      upload();
      const full = await tick(1000, 6);
      const reset = await tick(1200, full.length);
      return { regular, limited, full, reset };
    } finally {
      device.destroy();
    }
  });

  expect(result.regular[0]).toMatchObject({ tag: 1, views: 0, observations: 5, etaY: 4 });
  expect(result.limited.map(row => row.tag)).toEqual([1, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  for (const row of result.limited.slice(0, 2)) {
    expect(row.sx).toBeCloseTo(0.04, 6);
    expect(row.sy).toBeCloseTo(0.02, 6);
    expect(row.x).toBeCloseTo(0, 6);
    expect(Math.abs(row.y)).toBeCloseTo(Math.sqrt(3) * 0.02, 6);
  }
  expect(result.full.map(row => row.tag)).toEqual([1, 1, 1, 1, 2, 2, 6]);
  const grid = result.full.slice(0, 4);
  expect(new Set(grid.map(row => `${Math.sign(row.x)},${Math.sign(row.y)}`)).size).toBe(4);
  for (const row of grid) {
    expect(row.sx).toBeCloseTo(0.02, 6);
    expect(row.sy).toBeCloseTo(0.02, 6);
    expect(row.alpha).toBeCloseTo(0.8, 6);
  }
  for (const [i, row] of result.full.entries()) {
    expect(row).toMatchObject({ dc: row.tag, sh1: -row.tag, views: 0, observations: 0, etaY: 0 });
    expect(result.reset[i]).toMatchObject({ tag: row.tag, sh1: row.sh1 });
    expect(result.reset[i].alpha).toBeCloseTo(row.alpha * 0.1, 6);
  }
});

test('GPU batches train a new workgroup, reset and prune it without an intervening readback', async ({ page }) => {
  await page.goto('/e2e-webgpu-harness.html', { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    // Only the page's Vite server can load these WGSL imports, not Playwright's Node process.
    const root = '/src/splat/training/';
    const { createKernelContext, createFrameBatch, CORE_BYTES, SH_BYTES, STATS_BYTES } =
      await import(`${root}kernels.ts`) as typeof Kernels;
    const { createProjection } = await import(`${root}projection.ts`) as typeof Projection;
    const { createMipFilter } = await import(`${root}mip.ts`) as typeof Mip;
    const { createRaster } = await import(`${root}raster.ts`) as typeof Raster;
    const { seedGaussians, CORE_FLOATS, SH_FLOATS } = await import(`${root}seed.ts`) as typeof Seed;
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter for batched growth');
    const device = await adapter.requestDevice();
    try {
      const count = 128, width = 16, height = 16, focal = 64;
      const camera = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, focal, focal, 8, 8]);
      const views = [{ width, height, camera, rgba: new Uint8Array(width * height * 4) }];
      const seeds = new Float32Array(count * 6);
      seeds.set([0, 0, 2, 0.7, 0.5, 0.3]); // the only visible parent
      const ctx = createKernelContext(device, count, views, 1500);
      const batch = createFrameBatch(ctx, { views, seeds, extent: 1 }, 1500);
      const [projection, filter, raster] = await Promise.all([
        createProjection(ctx), createMipFilter(ctx, views), createRaster(ctx),
      ]);
      const params = seedGaussians(seeds, 1);
      for (let i = 0; i < count; i++) params[i * CORE_FLOATS + 3] = i === 0 ? -1.0 : -1.2;
      params.fill(Math.log(0.04), 4, 7);
      const history = new Float32Array(10);
      const counters = new Uint32Array(history.buffer);
      history[0] = 0.001;
      history[2] = 2;
      counters[1] = counters[4] = counters[5] = 1;
      history[9] = 4; // split along Z, so each child's mip sigma must use its own depth
      device.queue.writeBuffer(ctx.params, 0, params);
      device.queue.writeBuffer(projection.history, 0, history);
      // A stale negative red gradient would brighten the new child against a black target.
      const tail = count * (ctx.gradients.size / ctx.capacity);
      device.queue.writeBuffer(ctx.gradients, tail + 5 * 4, new Int32Array([-0x40000000]));
      const bandsOffset = 3 * CORE_BYTES;
      const countsOffset = bandsOffset + SH_BYTES;
      const readback = device.createBuffer({
        size: countsOffset + 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      const first = device.createCommandEncoder();
      batch.beginStep(first, 0, 1000, count);
      const expanded = projection.grow(first, count);
      filter(first, expanded);
      first.copyBufferToBuffer(ctx.params, count * CORE_BYTES, readback, 0, CORE_BYTES);
      batch.beginStep(first, 1, 1001, expanded);
      projection.project(first, expanded);
      raster(first, expanded, width, height);
      projection.update(first, expanded);
      first.copyBufferToBuffer(ctx.params, count * CORE_BYTES, readback, CORE_BYTES, CORE_BYTES);
      first.copyBufferToBuffer(ctx.bands, count * SH_BYTES, readback, bandsOffset, SH_BYTES);
      first.copyBufferToBuffer(ctx.stats, STATS_BYTES - 4, readback, countsOffset, 4);
      batch.submit(first, 2);

      // The reset puts every opacity below the structure cutoff. The final
      // tick must keep just the most opaque survivor, then filter it in place.
      const last = device.createCommandEncoder();
      batch.beginStep(last, 0, 1200, expanded);
      projection.reset(last, expanded);
      batch.beginStep(last, 1, 1500, expanded);
      const pruned = projection.grow(last, expanded);
      filter(last, pruned);
      last.copyBufferToBuffer(ctx.params, 0, readback, 2 * CORE_BYTES, CORE_BYTES);
      last.copyBufferToBuffer(ctx.stats, STATS_BYTES - 4, readback, countsOffset + 4, 4);
      batch.submit(last, 2);

      await readback.mapAsync(GPUMapMode.READ);
      const data = readback.getMappedRange();
      const child = new Float32Array(data, 0, CORE_FLOATS);
      const updated = new Float32Array(data, CORE_BYTES, CORE_FLOATS);
      const survivor = new Float32Array(data, 2 * CORE_BYTES, CORE_FLOATS);
      const bands = new Float32Array(data, bandsOffset, SH_FLOATS);
      const [grownCount, finalCount] = new Uint32Array(data, countsOffset, 2);
      return {
        grownCount, finalCount, depth: child[2], sigma: child[7], red: child[12], updatedRed: updated[12],
        // Looking along +Z, the degree-one Z and degree-two ZZ bases are both positive.
        redZ: bands[3], redZZ: bands[15],
        finalDepth: survivor[2], finalSigma: survivor[7], finalAlpha: 1 / (1 + Math.exp(-survivor[3])),
      };
    } finally {
      device.destroy();
    }
  });
  expect(result.grownCount).toBe(129);
  expect(result.depth).toBeCloseTo(2 + Math.sqrt(3) * 0.02, 6);
  expect(result.sigma).toBeCloseTo(result.depth * Math.sqrt(0.02) / 64, 7);
  expect(result.updatedRed).toBeLessThan(result.red);
  expect(result.redZ).toBeLessThan(0);
  expect(result.redZZ).toBeLessThan(0);
  expect(result.finalCount).toBe(1);
  expect(result.finalAlpha).toBeLessThan(0.1);
  expect(result.finalDepth).toBeGreaterThan(1.9);
  expect(result.finalSigma).toBeCloseTo(result.finalDepth * Math.sqrt(0.02) / 64, 7);
});

test('a dense partial tile composites the nearest layer even when it is emitted last', async ({ page }) => {
  await page.goto('/e2e-webgpu-harness.html', { waitUntil: 'domcontentloaded' });
  const loss = await page.evaluate(async () => {
    const trainPath = '/src/splat/training/train.ts';
    const { optimizeGaussians } = await import(trainPath) as BrowserTrainer;
    const width = 15, height = 13, focal = 64;
    const camera = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, focal, focal, width / 2, height / 2]);
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < rgba.length; i += 4) rgba[i] = rgba[i + 3] = 255;
    // 3,120 contributions in one tile: cyan at the back, red in front. A
    // truncated list or submission-order blending would see mostly cyan.
    const seeds = new Float32Array(width * height * 16 * 6);
    let offset = 0;
    for (let layer = 15; layer >= 0; layer--) {
      const z = 1 + layer * 0.05;
      const red = layer < 8 ? 1 : 0;
      for (let y = -6; y <= 6; y++) {
        for (let x = -7; x <= 7; x++) {
          seeds.set([x * z / focal, y * z / focal, z, red, 1 - red, 1 - red], offset);
          offset += 6;
        }
      }
    }
    let firstLoss: number | undefined;
    await optimizeGaussians({ seeds, extent: 1, views: [{ width, height, camera, rgba }] },
      new AbortController().signal, p => { if (p.loss !== undefined) firstLoss = p.loss; }, 1);
    return firstLoss;
  });
  // Even an empty black frame has 1/3 mean absolute error against solid red.
  expect(loss).toBeLessThan(0.25);
});

async function openCardTraining(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/?e2eProbe=1');
  await waitForSceneProbe(page);
  const card = await page.evaluateHandle(makeCard);
  const files = await card.evaluate(({ camera, photos, points }) => {
    const { width, height, params } = camera;
    const [fx, fy, cx, cy] = params;
    const sparse = (name: string, text: string) => ({ name, relativePath: `sparse/0/${name}`, base64: btoa(`${text}\n`) });
    const images = photos.map(({ name, tx }, i) => {
      const observations = points.map(([x, y, z], j) => `${fx * (x + tx) / z + cx} ${fy * y / z + cy} ${j + 1}`);
      return `${i + 1} 1 0 0 0 ${tx} 0 0 1 ${name}\n${observations.join(' ')}`;
    });
    const tracks = points.map((point, j) => `${j + 1} ${point.join(' ')} 0 1 ${j} 2 ${j}`);
    return [
      sparse('cameras.txt', `1 PINHOLE ${width} ${height} ${params.join(' ')}`),
      sparse('images.txt', images.join('\n')),
      sparse('points3D.txt', tracks.join('\n')),
      ...photos.map(({ name, canvas }) => ({ name, relativePath: `images/${name}`, base64: canvas.toDataURL().split(',')[1] })),
    ];
  });
  await dropDatasetFiles(page, files);
  const capture = page.getByRole('group', { name: 'Capture', exact: true });
  const trainingTool = capture.getByRole('button', { name: 'Reconstruct & 3DGS', exact: true });
  await expect(trainingTool).toBeVisible({ timeout: 20_000 });
  const buttons = capture.getByRole('button');
  await expect(buttons.nth(0)).toHaveAccessibleName('Reconstruct & 3DGS');
  await expect(buttons.nth(1)).toHaveAccessibleName('Save screenshot');
  await trainingTool.click();
  const panel = page.getByRole('region', { name: 'Reconstruct & 3DGS' });
  await expect(panel.getByRole('tab', { name: '3DGS', exact: true })).toHaveAttribute('aria-selected', 'true');
  const train = panel.getByRole('button', { name: 'Train', exact: true });
  await expect(train).toBeEnabled({ timeout: 20_000 });
  const settings = panel.locator('select');
  const quality = panel.getByLabel('Quality');
  await expect(settings).toHaveCount(5);
  await expect(quality).toBeVisible();
  await panel.getByText('Advanced', { exact: true }).click();
  const iterations = panel.getByLabel('Steps');
  const maxImageSize = panel.getByLabel('Resolution');
  await expect(iterations).toBeVisible();
  await expect(maxImageSize).toBeVisible();
  await expect(panel.getByRole('switch')).toHaveCount(0);
  await expect(panel.getByRole('checkbox')).toHaveCount(0);
  await expect(panel.getByRole('button')).toHaveCount(1);
  return { trainingTool, panel, train, settings, iterations, maxImageSize, errors };
}

async function openPlyExport(page: Page) {
  // Clicking the trigger itself downloads the selected reconstruction format.
  await page.getByRole('button', { name: 'Export', exact: true }).hover();
  const panel = page.getByRole('region', { name: 'Export', exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Download Splat File', exact: true })).toHaveCount(0);
  return panel.getByRole('button', { name: 'Download PLY', exact: true });
}

test('Train 3DGS keeps updating while navigating and cancels without replacing the dropped scene', async ({ page }) => {
  test.setTimeout(90_000); // Allow SwiftShader cold shader compile before step 1.
  const { trainingTool, panel, train, settings, iterations, maxImageSize, errors } = await openCardTraining(page);
  // Leave room to interact even on hardware that trains this small card quickly.
  await iterations.selectOption('7000');
  await maxImageSize.selectOption('640');
  await train.click();
  await expect(panel.getByRole('progressbar', { name: 'Training' })).toBeVisible({ timeout: 60_000 });
  await expect(settings).toHaveCount(0);
  await expect(panel.getByRole('button')).toHaveCount(1);
  const cancel = panel.getByRole('button', { name: 'Cancel training', exact: true });
  await expect(cancel).toBeEnabled();

  const preview = page.getByTestId('training-preview-canvas');
  const readStep = async () => Number(await preview.getAttribute('data-step'));
  await expect.poll(readStep, { timeout: 20_000 }).toBeGreaterThan(0);
  await expect(preview).toBeVisible();
  // A camera redraw can repeat the same step. Require a newer model both at
  // rest and after moving off the panel to zoom the scene.
  const first = await readStep();
  await expect.poll(readStep, { timeout: 15_000 }).toBeGreaterThan(first);
  await new Scene3DPageObject(page).scrollCanvas(-120);
  const afterZoom = await readStep();
  await expect.poll(readStep, { timeout: 15_000 }).toBeGreaterThan(afterZoom);
  await trainingTool.click();
  await cancel.click();
  await expect(preview).toHaveCount(0);
  await expect(train).toBeEnabled({ timeout: 10_000 });
  await panel.getByText('Advanced', { exact: true }).click();
  await expect(iterations).toHaveValue('7000');
  await expect(maxImageSize).toHaveValue('640');
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Download PLY' })).toHaveCount(0);
  await expect(await openPlyExport(page)).toHaveCount(0);
  await expect(page.getByTestId('webgpu-splat-canvas')).toHaveCount(0);
  expect(await getImageCount(page)).toBe(2);
  expect(errors).toEqual([]);
});

test('Train 3DGS hands the final model to the native viewer without reloading the PLY', async ({ page }) => {
  test.setTimeout(180_000); // Run all 1,000 steps on SwiftShader.
  const { trainingTool, panel, train, settings, iterations, errors } = await openCardTraining(page);
  await iterations.selectOption('1000');
  await expect(page.getByAltText('Loading', { exact: true })).toHaveCount(0);

  // Hold the real worker script, not the training code. Even this tiny card must
  // be visible and interactive while no PLY can possibly have been produced.
  const startExport = Promise.withResolvers<void>();
  await page.route('**/plyExport.worker.ts*', async route => {
    await startExport.promise;
    await route.continue();
  }, { times: 1 });

  // Observe before Train: the overlay can flash between assertions and the toast auto-dismisses.
  const handoff = await page.evaluateHandle(async () => {
    // Static imports subscribe in Playwright's process, not the running viewer.
    const path = '/src/splat/core/webGpuSplatTelemetry.ts';
    const { subscribeWebGpuSplatTelemetry } = await import(path) as typeof Telemetry;
    const state = {
      loads: [] as string[], frames: 0, drawn: 0, overlay: false, notices: [] as string[],
    };
    const unsubscribe = subscribeWebGpuSplatTelemetry(({ name, details }) => {
      if (name === 'gaussian-decode' || name === 'scene-upload') state.loads.push(name);
      if (name === 'render' && details?.target === 'canvas') {
        state.frames++;
        state.drawn = Number(details.count);
      }
    });
    const observer = new MutationObserver(records => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (!(node instanceof Element)) continue;
          const logo = 'img[alt="Loading"]';
          if (node.matches(logo) || node.querySelector(logo)) state.overlay = true;
          const selector = '[aria-label="Notifications"] [role="status"]';
          const toast = node.matches(selector) ? node : node.querySelector(selector);
          if (toast) state.notices.push(toast.textContent ?? '');
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return { state, stop() { observer.disconnect(); unsubscribe(); } };
  });

  const preview = page.getByTestId('training-preview-canvas');
  const canvas = page.getByTestId('webgpu-splat-canvas');
  const trainingDownload = panel.getByRole('button', { name: 'Download PLY' });
  const zoomAndRedraw = async () => {
    const frames = await handoff.evaluate(({ state }) => state.frames);
    await new Scene3DPageObject(page).scrollCanvas(-120);
    await expect.poll(() => handoff.evaluate(({ state }) => state.frames), { timeout: 15_000 }).toBeGreaterThan(frames);
  };
  let frozenCount: number;
  try {
    await train.click();
    await expect(panel.getByRole('status')).toContainText('Preparing PLY', { timeout: 150_000 });
    await expect(settings).toHaveCount(0);
    await expect(panel.getByRole('button')).toHaveCount(1);
    await expect(panel.getByRole('button', { name: 'Cancel PLY export' })).toBeEnabled();
    await expect(trainingDownload).toHaveCount(0);
    await expect(canvas).toHaveCount(0);
    await expect(preview).toHaveAttribute('data-step', '1000', { timeout: 15_000 });
    frozenCount = Number(await preview.getAttribute('data-count'));
    expect(frozenCount).toBeGreaterThan(0);
    const count = await page.evaluate(n => n.toLocaleString(), frozenCount);
    const noticePattern = new RegExp(`^3DGS training complete · ${count.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} splats · (\\d+\\.\\ds|\\d+m \\d{2}s|\\d+h \\d{2}m)$`);
    await expect.poll(() => handoff.evaluate(({ state }) => state.notices))
      .toEqual([expect.stringMatching(noticePattern)]);
    await zoomAndRedraw();
    await expect(await openPlyExport(page)).toHaveCount(0);
  } finally {
    startExport.resolve();
  }
  await expect(canvas).toHaveCSS('opacity', '1', { timeout: 30_000 });
  await expect(canvas).toBeVisible();
  await expect(preview).toHaveCount(0);
  // Require a fresh draw after the preview has gone, not just the handoff frame.
  await zoomAndRedraw();
  expect(await handoff.evaluate(({ state }) => state.drawn)).toBe(frozenCount);

  await trainingTool.click();
  await expect(train).toBeEnabled();
  await expect(panel.getByTestId('training-last-timing')).toContainText('Last run:');
  await expect(iterations).toHaveValue('1000');
  await expect(panel.getByRole('button')).toHaveCount(1);
  await expect(trainingDownload).toHaveCount(0);

  // Compare the whole download to the active scene file, not just its vertex count.
  const active = await page.evaluate(async () => {
    // A static import would inspect the Playwright process, not the live scene.
    const path = '/src/store/stores/reconstructionStore.ts';
    const { useReconstructionStore } = await import(path) as typeof ReconstructionStore;
    const file = useReconstructionStore.getState().loadedFiles?.splatFile;
    if (!file) throw new Error('No active trained splat');
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return { name: file.name, digest: Array.from(new Uint8Array(digest)) };
  });
  const action = await openPlyExport(page);
  await expect(action).toBeEnabled();
  const downloading = page.waitForEvent('download');
  await action.click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(active.name);
  const ply = await download.createReadStream();
  const prefix = `ply\nformat binary_little_endian 1.0\nelement vertex ${frozenCount}\n`;
  const hash = createHash('sha256');
  let header = '';
  for await (const chunk of ply) {
    hash.update(chunk);
    if (header.length < prefix.length) header += chunk.toString('ascii', 0, prefix.length - header.length);
  }
  expect(header).toBe(prefix);
  expect(Array.from(hash.digest())).toEqual(active.digest);

  await expect(canvas).toBeVisible();
  await zoomAndRedraw();
  const result = await handoff.evaluate(({ state, stop }) => {
    stop();
    return { ...state, count: state.drawn.toLocaleString() };
  });
  expect(result.drawn).toBe(frozenCount);
  expect(result.loads).toEqual([]);
  expect(result.overlay).toBe(false);
  const finalNoticePattern = new RegExp(`^3DGS training complete · ${result.count.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} splats · (\\d+\\.\\ds|\\d+m \\d{2}s|\\d+h \\d{2}m)$`);
  expect(result.notices).toEqual([expect.stringMatching(finalNoticePattern)]);
  expect(await getImageCount(page)).toBe(2);
  expect(errors).toEqual([]);
});

test('SH1 live preview packs tightly without WebGPU validation errors', async ({ page }) => {
  await page.goto('/e2e-webgpu-harness.html', { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('WebGPU adapter unavailable');
    const device = await adapter.requestDevice();
    device.pushErrorScope('validation');
    try {
      const kernelsPath = '/src/splat/training/kernels.ts';
      const previewPath = '/src/splat/training/preview.ts';
      const channelPath = '/src/splat/core/previewChannel.ts';
      const rendererPath = '/src/splat/webgpu/gaussianRenderer.ts';
      const framesPath = '/src/splat/webgpu/cameraFrames.ts';
      const { createKernelContext } = await import(kernelsPath) as typeof Kernels;
      const { createTrainingPreview, previewBounds } = await import(previewPath) as typeof Preview;
      const { getTrainingPreview } = await import(channelPath) as typeof PreviewChannel;
      const { createSplatRenderSession } = await import(rendererPath) as typeof GaussianRenderer;
      const { createColmapMetricWebGpuSplatFrame } = await import(framesPath) as typeof CameraFrames;

      const width = 32, height = 32;
      const camera = { cameraId: 1, modelId: 1 as const, width, height, params: [32, 32, 16, 16] };
      const image = { imageId: 1, cameraId: 1, name: 'test.png', qvec: [1, 0, 0, 0] as [number, number, number, number], tvec: [0, 0, 0] as [number, number, number], points2D: [] };
      const data = {
        seeds: new Float32Array([
          0, 0, 3, 0.8, 0.2, 0.1,
          0.2, -0.1, 3.2, 0.1, 0.9, 0.3,
        ]),
        extent: 1,
        views: [{
          width, height,
          rgba: new Uint8Array(width * height * 4),
          camera: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 32, 32, 16, 16]),
        }],
      };
      const ctx = createKernelContext(device, 2, data.views, 200, { shDegree: 1 });
      const init = new Float32Array(2 * 16);
      init.set([0, 0, 3, 1.0, -3, -3, -3, 0, 1, 0, 0, 0, 0.8, 0.2, 0.1, 0], 0);
      init.set([0.2, -0.1, 3.2, 1.0, -3, -3, -3, 0, 1, 0, 0, 0, 0.1, 0.9, 0.3, 0], 16);
      device.queue.writeBuffer(ctx.params, 0, init);
      const bands = new Float32Array(2 * 24);
      bands.set([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9], 0);
      bands.set([-0.1, -0.2, -0.3, -0.4, -0.5, -0.6, -0.7, -0.8, -0.9], 24);
      device.queue.writeBuffer(ctx.bands, 0, bands);

      const signal = new AbortController().signal;
      const preview = await createTrainingPreview(ctx, previewBounds(data), signal);
      preview.pack(2, 100, true);
      const snapshot = getTrainingPreview();
      if (!snapshot) throw new Error('Expected live SH1 preview snapshot');
      const target = device.createTexture({
        size: [width, height], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      const session = createSplatRenderSession({
        device, scene: snapshot.scene, width, height, format: 'rgba8unorm', debugValidation: true,
      });
      try {
        session.setCamera(createColmapMetricWebGpuSplatFrame({ image, camera, width, height }));
        await session.renderToTexture(target, { completion: 'completed' });
      } finally {
        session.dispose();
        target.destroy();
        preview.dispose();
        ctx.destroyScratch();
        ctx.params.destroy();
        ctx.bands.destroy();
      }
      const err = await device.popErrorScope();
      return { shBytes: (snapshot.scene.shBuffer as GPUBuffer).size, shDegree: snapshot.scene.shDegree, validationError: err?.message ?? null };
    } finally {
      device.destroy();
    }
  });
  expect(result.shDegree).toBe(1);
  expect(result.shBytes).toBe(2 * 36);
  expect(result.validationError).toBeNull();
});

test('simulated iOS Safari viewport defaults to Fast preset and trains end-to-end without errors', async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  try {
    await page.goto('/?e2eProbe=1', { waitUntil: 'domcontentloaded' });
    await waitForSceneProbe(page);
    const card = await page.evaluateHandle(makeCard);
    const files = await card.evaluate(({ camera, photos, points }) => {
      const { width, height, params } = camera;
      const [fx, fy, cx, cy] = params;
      const sparse = (name: string, text: string) => ({ name, relativePath: `sparse/0/${name}`, base64: btoa(`${text}\n`) });
      const images = photos.map(({ name, tx }, i) => {
        const observations = points.map(([x, y, z], j) => `${fx * (x + tx) / z + cx} ${fy * y / z + cy} ${j + 1}`);
        return `${i + 1} 1 0 0 0 ${tx} 0 0 1 ${name}\n${observations.join(' ')}`;
      });
      const tracks = points.map((point, j) => `${j + 1} ${point.join(' ')} 0 1 ${j} 2 ${j}`);
      return [
        sparse('cameras.txt', `1 PINHOLE ${width} ${height} ${params.join(' ')}`),
        sparse('images.txt', images.join('\n')),
        sparse('points3D.txt', tracks.join('\n')),
        ...photos.map(({ name, canvas }) => ({ name, relativePath: `images/${name}`, base64: canvas.toDataURL().split(',')[1] })),
      ];
    });
    await dropDatasetFiles(page, files);
    const capture = page.getByRole('group', { name: 'Capture', exact: true });
    const trainingTool = capture.getByRole('button', { name: 'Reconstruct & 3DGS', exact: true });
    await expect(trainingTool).toBeVisible({ timeout: 20_000 });
    await trainingTool.click();
    const panel = page.getByRole('region', { name: 'Reconstruct & 3DGS' });
    await expect(panel.getByRole('tab', { name: '3DGS', exact: true })).toHaveAttribute('aria-selected', 'true');
    const summary = panel.getByTestId('training-summary-readout');
    await expect(summary).toContainText('1,000 steps · 640px · 250K splats · SH1');

    const trainBtn = panel.getByRole('button', { name: 'Train', exact: true });
    await expect(trainBtn).toBeEnabled({ timeout: 20_000 });
    await trainBtn.click();
    await expect(page.getByText(/3DGS training complete/)).toBeVisible({ timeout: 150_000 });
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
