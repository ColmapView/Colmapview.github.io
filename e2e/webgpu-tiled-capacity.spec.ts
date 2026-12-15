/// <reference types="@webgpu/types" />
import { expect, test } from './fixtures/test-fixtures';
import type * as Shaders from '../vendor/gs-toolbox/dist/rasterization/gpu/tiled-shaders';
import type * as Sort from '../vendor/gs-toolbox/dist/sort/gpu/radix-sort';

test('tiled WebGPU offsets describe only intersections that fit in the key and ID buffers', async ({ page }, testInfo) => {
  await page.goto('/e2e-webgpu-harness.html', { waitUntil: 'domcontentloaded' });
  const hardware = testInfo.project.name === 'chromium-webgpu-hardware';
  const result = await page.evaluate(async hardware => {
    let device: GPUDevice;
    try {
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return { reason: 'WebGPU adapter is unavailable' };
      const info = adapter.info;
      const fallback = info && 'isFallbackAdapter' in info ? info.isFallbackAdapter
        : 'isFallbackAdapter' in adapter ? adapter.isFallbackAdapter : undefined;
      const label = [info?.vendor, info?.architecture, info?.description].filter(Boolean).join(' ');
      const physical = fallback === false && /^(amd|intel|nvidia|apple|qualcomm)$/i.test(info?.vendor ?? '')
        && !/swiftshader|software|llvmpipe|lavapipe|warp/i.test(label);
      if (hardware ? !physical : !/swiftshader/i.test(label)) {
        return { reason: `Expected ${hardware ? 'physical GPU' : 'SwiftShader'}, got ${label} (fallback: ${fallback})` };
      }
      device = await adapter.requestDevice();
    } catch (error) {
      return { reason: error instanceof Error ? error.message : String(error) };
    }

    const buffers: GPUBuffer[] = [];
    let sorter: Sort.RadixSortModule | undefined;
    try {
      // Static imports would run in Playwright's Node process, not the Vite page with the GPU device.
      const shaderPath = '/vendor/gs-toolbox/dist/rasterization/gpu/tiled-shaders.js';
      const sortPath = '/vendor/gs-toolbox/dist/sort/gpu/radix-sort.js';
      const { tileIntersectSource, offsetEncodeSource, offsetFixSource } = await import(shaderPath) as typeof Shaders;
      const { RadixSortModule } = await import(sortPath) as typeof Sort;
      device.pushErrorScope('validation');
      const pipeline = (code: string) => device.createComputePipeline({
        layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' },
      });
      const intersect = pipeline(tileIntersectSource);
      const encode = pipeline(offsetEncodeSource);
      const fix = pipeline(offsetFixSource);
      const buffer = (size: number, usage: GPUBufferUsageFlags) => {
        const value = device.createBuffer({ size, usage });
        buffers.push(value);
        return value;
      };
      const upload = (data: Uint32Array<ArrayBuffer> | Float32Array<ArrayBuffer>, usage: GPUBufferUsageFlags) => {
        const value = buffer(data.byteLength, usage | GPUBufferUsage.COPY_DST);
        device.queue.writeBuffer(value, 0, data);
        return value;
      };
      const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC;
      const fixParams = upload(new Uint32Array([9, 0, 0, 0]), GPUBufferUsage.UNIFORM);
      const run = async (capacity: number, count = 1, x = 24, y = 24) => {
        // A 48-byte SplatData record starts with mean2d, depth, radius. The
        // centered footprint spans all nine 16x16 tiles of the 48x48 viewport.
        const splats = new Float32Array(count * 12);
        const splat = [x, y, 1, 24];
        for (let i = 0; i < count; i++) splats.set(splat, i * 12);
        const params = new Uint32Array([count, 3, 3, capacity, 0, 16, 0, 0]);
        new Float32Array(params.buffer)[4] = 2; // farPlane
        const counter = buffer(4, storage);
        const offsets = upload(new Uint32Array(10).fill(0xffffffff), storage);
        // Include a writable guard word so WebGPU bounds checks cannot hide an extra write.
        const empty = new Uint32Array(capacity + 1).fill(0xffffffff);
        const keys = upload(empty, storage);
        const ids = upload(empty, storage);
        const encoder = device.createCommandEncoder();
        const dispatch = (stage: GPUComputePipeline, inputs: GPUBuffer[], workgroups = 1) => {
          const pass = encoder.beginComputePass();
          pass.setPipeline(stage);
          pass.setBindGroup(0, device.createBindGroup({
            layout: stage.getBindGroupLayout(0),
            entries: inputs.map((buffer, binding) => ({ binding, resource: { buffer } })),
          }));
          pass.dispatchWorkgroups(workgroups);
          pass.end();
        };
        dispatch(intersect, [upload(splats, GPUBufferUsage.STORAGE), keys, ids, counter,
          upload(params, GPUBufferUsage.UNIFORM)], Math.ceil(count / 256));
        // A single splat emits ascending tile IDs. Multiple reservations must
        // be sorted together before boundary detection, just as in TiledRasterModule.
        if (count > 1) {
          sorter ??= new RadixSortModule(device);
          sorter.configure({ count: capacity, buffers: { depth: keys, index: ids } });
          sorter.execute(encoder);
        }
        dispatch(encode, [keys, offsets, counter]);
        dispatch(fix, [offsets, counter, fixParams]);

        const readback = buffer(counter.size + offsets.size + keys.size + ids.size,
          GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
        let cursor = 0;
        for (const source of [counter, offsets, keys, ids]) {
          encoder.copyBufferToBuffer(source, 0, readback, cursor, source.size);
          cursor += source.size;
        }
        device.queue.submit([encoder.finish()]);
        await readback.mapAsync(GPUMapMode.READ);
        const words = new Uint32Array(readback.getMappedRange());
        const output = {
          counter: words[0], offsets: Array.from(words.subarray(1, 11)),
          keys: Array.from(words.subarray(11, 12 + capacity)), ids: Array.from(words.subarray(12 + capacity)),
        };
        readback.unmap();
        return output;
      };
      const clipped = await run(8);
      const exact = await run(9);
      const concurrent = await run(11, 257); // two workgroups; one full reservation and two remaining slots
      const left = await run(8, 1, -48, 24);
      const above = await run(8, 1, 24, -48);
      const validationError = await device.popErrorScope();
      if (validationError) throw new Error(validationError.message);
      return { clipped, exact, concurrent, left, above };
    } finally {
      sorter?.destroy();
      for (const buffer of buffers) buffer.destroy();
      device.destroy();
    }
  }, hardware);

  if ('reason' in result) {
    test.skip(process.env.COLMAP_WEBVIEW_REQUIRE_WEBGPU !== '1', result.reason);
    throw new Error(result.reason);
  }
  const guard = 0xffffffff;
  const key = (tile: number) => (tile << 16) | 32767; // depth / farPlane = 1/2
  expect(result.clipped).toEqual({
    counter: 8, offsets: [0, 1, 2, 3, 4, 5, 6, 7, 8, 8],
    keys: [...[0, 1, 2, 3, 4, 5, 6, 7].map(key), guard], ids: [...Array(8).fill(0), guard],
  });
  expect(result.exact).toEqual({
    counter: 9, offsets: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    keys: [...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(key), guard], ids: [...Array(9).fill(0), guard],
  });
  // The winning invocations are unspecified. Stable sorting preserves their
  // reservation order for the two tiles represented by both splats.
  const [full, partial] = result.concurrent.ids;
  expect(full).toBeLessThan(257);
  expect(partial).toBeLessThan(257);
  expect(partial).not.toBe(full);
  expect(result.concurrent).toEqual({
    counter: 11, offsets: [0, 2, 4, 5, 6, 7, 8, 9, 10, 11],
    keys: [...[0, 0, 1, 1, 2, 3, 4, 5, 6, 7, 8].map(key), guard],
    ids: [full, partial, full, partial, full, full, full, full, full, full, full, guard],
  });
  for (const offscreen of [result.left, result.above]) {
    expect(offscreen).toEqual({
      counter: 0, offsets: Array(10).fill(0), keys: Array(9).fill(guard), ids: Array(9).fill(guard),
    });
  }
});
