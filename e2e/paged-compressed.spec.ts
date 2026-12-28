import { devices, expect, test, type Page } from '@playwright/test';
import { zipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type * as GaussianDecoder from '../src/splat/loaders/gaussianCloudDecode';
import { gaussianPlyStride } from '../src/splat/core/gaussianPlyBatch';
import type * as Paging from '../src/splat/loaders/pagedSplat';
import { PAGED_COMPRESSED_SPLAT_BYTES } from '../src/splat/loaders/pagedSplatLimits';
import type * as ViewerStore from '../src/store';
import type * as CameraStore from '../src/store/stores/cameraStore';
import { loadTestDataset } from './fixtures/load-test-data';
import { closePagedScene, expectGridPixels, openPagedViewer, pagedScratchFiles, viewerBudget } from './fixtures/paged-scene';
import { observeSplatTraffic } from './fixtures/paged-splat';
import { setPointCloudMode, SOG_FIXTURE, splatEntry, waitForSplatBackend } from './fixtures/splat-probe';

// Two RGBA pixels per lossless VP8L, encoded with libwebp -lossless 1.
// In particular SH0 is (17,94,183,17), (191,102,3,170): premultiplying the
// colour channels, even temporarily in a canvas, destroys the stored indices.
function sogV1() {
  const meta = {
    means: { shape: [2, 3], dtype: 'float32', files: ['means_l.webp', 'means_u.webp'],
      mins: [-Math.log(5), -Math.log(1.25), 0], maxs: [Math.log(5), Math.log(1.25), Math.log(1.5)] },
    scales: { shape: [2, 3], dtype: 'float32', files: ['scales.webp'], mins: [-7, -7, -7], maxs: [-4, -4, -4] },
    quats: { shape: [2, 4], dtype: 'uint8', encoding: 'quaternion_packed', files: ['quats.webp'] },
    sh0: { shape: [2, 1, 4], dtype: 'float32', files: ['sh0.webp'],
      mins: [-1, -1, -1, -3], maxs: [127 / 128, 127 / 128, 127 / 128, 3] },
  };
  return zipSync({
    'meta.json': Buffer.from(JSON.stringify(meta)),
    'means_l.webp': Buffer.from('UklGRiAAAABXRUJQVlA4TBMAAAAvAQAAAA8w//O///MfPKhARP8DAA==', 'base64'),
    'means_u.webp': Buffer.from('UklGRiAAAABXRUJQVlA4TBMAAAAvAQAAAA8w//M///MfeKhARP8DAA==', 'base64'),
    'scales.webp': Buffer.from('UklGRiAAAABXRUJQVlA4TBQAAAAvAQAAAA/Qqvm/6ur8B4cKRPQ/AA==', 'base64'),
    'quats.webp': Buffer.from('UklGRigAAABXRUJQVlA4TBwAAAAvAQAAEA+wfwf8P+A/mbRN2/l3vCNyDxWI6H8A', 'base64'),
    'sh0.webp': Buffer.from('UklGRigAAABXRUJQVlA4TBwAAAAvAQAAEA9wM/xL/RJk22y7v80Bf6YaboeM6H8A', 'base64'),
  }, { level: 6, mtime: new Date(2000, 0, 1) });
}

// 256 × 416 lossless VP8L planes encoded with libwebp. The first 128 rows
// form a red grid at x = -2, the next 288 a green grid at x = +2. In each
// grid, the 16-bit (x,y) codes are (14*i,504*j) and (65535-14*i,224*j).
const leftRows = 256 * 128, rightRows = 256 * 288;
function phoneSogV2() {
  const extent = Math.log(3) + 1 / 16;
  const meta = {
    version: 2, count: leftRows + rightRows,
    means: { mins: [-extent, -0.18, 0], maxs: [extent, 0.18, 0], files: ['means_l.webp', 'means_u.webp'] },
    scales: { codebook: Array.from({ length: 256 }, (_, i) => -6.5 + (i - 128) / 128), files: ['scales.webp'] },
    quats: { files: ['quats.webp'] },
    sh0: { codebook: Array.from({ length: 256 }, (_, i) => 3.4 * (i / 255 - 0.5)), files: ['sh0.webp'] },
  };
  const uniform = Buffer.from('UklGRioAAABXRUJQVlA4TB4AAAAv/8BnEAdQwAIWsPwBAkmb9c+//RH9T+7//b//BgA=', 'base64'); // (128,128,128,252)
  return zipSync({
    'meta.json': Buffer.from(JSON.stringify(meta)),
    'means_l.webp': Buffer.from('UklGRo4AAABXRUJQVlA4TIEAAAAv/8BnALkyRPQ/dhHR/wCbtpEEhT/Kh3EMpnptaQaNJCkaBedfIDPz3X+E2bRtlKR73wiR6/MQrg//8R//8R//8R//MdD7y9GdWjI608pGZ3rF6E4lHp1ppKMznXx0pv/3f384//Af//Ef//Ef//Ef//Ef//Ef//Ef//Ef//GfBwUA', 'base64'),
    'means_u.webp': Buffer.from('UklGRq4AAABXRUJQVlA4TKEAAAAv/8BnABGhDTHd/y/LWkT/JwDrD7uI6H+AcdtGjnyx/7I372tBAkkb37/zF6G4bdvIWcD5sccEUTJZmyZFdXstMP3el9j93Pwb/of//w74H/7/O+B/EPzvgP/5K0kqSF7UpE25RgtMX3f//y6Ov/DfHfx3B//dwX938N8d/HcH/93Bf3fw3x38dwf/3cF/d/DfHfx3B//dwX93nIfu4L87AgA=', 'base64'),
    'scales.webp': uniform, 'quats.webp': uniform,
    'sh0.webp': Buffer.from('UklGRi4AAABXRUJQVlA4TCEAAAAv/8BnEA+w//Mfcx8VFKRtwNS/6ZrYieh/ev+5//c/AAAA', 'base64'),
  }, { level: 6, mtime: new Date(2000, 0, 1) });
}

// NGSP v3, SH1, 12 fractional bits. A 256² grid between two isolated splats
// puts opposite views at opposite ends of every streamed attribute column.
function spzV3() {
  const count = 256 * 256 + 2;
  const alpha = 16 + 9 * count, rgb = alpha + count, scale = rgb + 3 * count;
  const rotation = scale + 3 * count, sh = rotation + 4 * count;
  const data = Buffer.alloc(sh + 9 * count);
  data.write('NGSP');
  data.writeUInt32LE(3, 4);
  data.writeUInt32LE(count, 8);
  data.set([1, 12], 12);
  for (let i = 0; i < count; i++) {
    const grid = i - 1, side = i === 0 ? -1 : i === count - 1 ? 1 : 0;
    data.writeIntLE(side ? side * 16384 : ((grid & 255) - 128) * 16, 16 + i * 9, 3);
    data.writeIntLE(side ? side * 1024 : ((grid >> 8) - 128) * 16, 19 + i * 9, 3);
    data.writeIntLE(2048, 22 + i * 9, 3);
  }
  data.fill(85, alpha, rgb);
  data[rgb - 1] = 170;
  data.fill(Buffer.from([51, 102, 153]), rgb, scale);
  data.set([153, 102, 51], scale - 3);
  data.fill(Buffer.from([80, 64, 96]), scale, rotation);
  data.fill(Buffer.from([0, 0, 0, 192]), rotation, sh); // largest component W
  data.writeUInt32LE(0, sh - 4); // largest component X
  data.fill(Buffer.from([0, 32, 64, 96, 128, 160, 192, 224, 248]), sh);
  data.set([248, 224, 192, 160, 128, 96, 64, 32, 0], data.length - 9);
  return gzipSync(data);
}

// Invoke the real paging worker directly so that tiny, unpadded bundles take
// the same path as large files. Decode its PLY pages with the viewer's loader.
async function queryViews(page: Page, name: string, bytes: Uint8Array,
  views = { left: -4, right: 4, zoom: 1, limit: 2 }) {
  await page.goto('/');
  const closed = page.waitForEvent('worker', worker => worker.url().includes('pagedSplat.worker'))
    .then(worker => worker.waitForEvent('close'));
  const [result] = await Promise.all([page.evaluate(async ({ name, base64, views }) => {
    // Static imports run in Node; these modules must execute inside the Vite page.
    const sourcePath = '/src/splat/loaders/pagedSplat.ts', decodePath = '/src/splat/loaders/gaussianCloudDecode.ts';
    const { PagedSplatSource, classifyPagedSplat }: typeof Paging = await import(/* @vite-ignore */ sourcePath);
    const { decodeGaussianCloudBuffer }: typeof GaussianDecoder = await import(/* @vite-ignore */ decodePath);
    const file = new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], name);
    const paged = name.endsWith('.sog') && await classifyPagedSplat(file);
    let preview: File | null = null;
    const source = new PagedSplatSource(file, page => { preview = page; });
    const { zoom, limit } = views;
    const clip = (x: number) => [zoom, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -zoom * x, 0, 0, 1];
    async function sample(page: File | null, side: 'left' | 'right') {
      if (!page) throw new Error(`Missing ${side} Gaussian page`);
      const cloud = decodeGaussianCloudBuffer('ply', await page.arrayBuffer());
      // Spatial query order is not an attribute of the file. Pick the extreme
      // center in each view, not the first row returned by the index.
      let row = 0;
      for (let i = 1; i < cloud.count; i++) {
        const dx = cloud.positions[3 * i] - cloud.positions[3 * row];
        if (side === 'left' ? dx < 0 : dx > 0) row = i;
      }
      const values = (channel: Float32Array, n: number) => Array.from(channel.subarray(row * n, (row + 1) * n));
      return {
        count: cloud.count, position: values(cloud.positions, 3), scales: values(cloud.scales, 3),
        rotation: values(cloud.rotations, 4), opacity: cloud.opacities[row], sh0: values(cloud.sh0, 3),
        shDegree: cloud.shDegree, shN: cloud.shN && values(cloud.shN, cloud.shN.length / cloud.count),
      };
    }
    try {
      const left = await sample(await source.read(clip(views.left), limit), 'left');
      const right = await sample(await source.read(clip(views.right), limit), 'right');
      const center = await source.read(clip(0), limit);
      const centerCount = center ? decodeGaussianCloudBuffer('ply', await center.arrayBuffer()).count : 0;
      return { paged, preview: await sample(preview, 'left'), left, right, centerCount,
        empty: await source.read(clip(10), limit) === null };
    } finally { source.dispose(); }
  }, { name, base64: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64'), views }), closed]);
  expect(result.empty).toBe(true);
  // The worker closes only after releasing its OPFS scratch files.
  expect(await pagedScratchFiles(page)).toEqual([]);
  return result;
}

const near = (...values: number[]) => values.map(value => expect.closeTo(value, 6));

async function checkSogV1(page: Page) {
  const { preview, left, right, centerCount } = await queryViews(page, 'ranges.sog', sogV1());
  expect(preview).toEqual(left);
  expect(centerCount).toBe(0);
  const q = Math.SQRT1_2 / 255, largest = Math.sqrt(1 - 3 * q * q);
  expect(left).toMatchObject({
    count: 1, position: near(-4, -0.25, Math.expm1(Math.log(1.5) / 257)),
    scales: near(Math.exp(-7), Math.exp(-6), Math.exp(-5)), rotation: near(largest, q, -q, q),
    shDegree: 0, sh0: near(-111 / 128, -34 / 128, 55 / 128),
  });
  expect(left.opacity).toBeCloseTo(1 / (1 + Math.exp(2.6)), 6);
  expect(right).toMatchObject({
    count: 1, position: near(4, 0.25, Math.expm1(Math.log(1.5) * 256 / 257)),
    rotation: near(-q, q, -q, largest), sh0: near(63 / 128, -26 / 128, -125 / 128),
  });
  expect(right.opacity).toBeCloseTo(1 / (1 + Math.exp(-1)), 6);
}

async function checkSogV2(page: Page) {
  const { left, right, centerCount } = await queryViews(page, 'torus.sog', readFileSync(SOG_FIXTURE),
    { left: 0.1, right: 0.2, zoom: 100, limit: 2000 });
  expect(centerCount).toBe(0);
  expect(left.count).toBeLessThan(2000);
  expect(right.count).toBeLessThan(2000);
  // Independently decoded from the fixture's VP8L pixels and codebooks:
  // the torus's X extrema are rows 667 and 1329, labels 32 and 966 (198 + 3*256).
  expect(left.position).toEqual(near(0.09806226, 0.00008378, -0.00122045));
  expect(left.sh0).toEqual(near(-1.59386194, 0.00419682, -0.16226353));
  expect(left.opacity).toBeCloseTo(242 / 255, 6);
  expect(right.position).toEqual(near(0.20191061, -0.00281317, 0.00056351));
  expect(right.shDegree).toBe(1);
  expect(right.shN).toEqual(near(-0.08186493, 0.06485921, 0.04881196, -0.09278441, 0.00136260,
    -0.03697492, -0.02956109, -0.08106177, 0.02892702));
}

test('WebCodecs preserves SOG v1 colour and quaternion bytes under nonopaque alpha', ({ page }) => checkSogV1(page));
test('WebCodecs pages the reference PlayCanvas SOG v2 with SH palette labels intact', ({ page }) => checkSogV2(page));

// Windows WebKit screenshots omit the WebGL layer. Read the scene's default
// framebuffer just after Spark submits its quads, before the buffer is discarded.
async function watchWebKitGrid(page: Page, side: 'left' | 'right', rows: number) {
  const sample = await page.evaluateHandle(({ channel, rows }) => {
    const size = 160;
    const pixels = new Uint8Array(size * size * 4);
    const result = { saturated: 0 };
    const proto = WebGL2RenderingContext.prototype;
    const { drawElementsInstanced } = proto;
    proto.drawElementsInstanced = function (mode, count, type, offset, instances) {
      drawElementsInstanced.call(this, mode, count, type, offset, instances);
      if (instances !== rows || mode !== this.TRIANGLES || count !== 6) return;
      const { canvas, drawingBufferWidth: width, drawingBufferHeight: height } = this;
      if (!(canvas instanceof HTMLCanvasElement) || !canvas.isConnected || !canvas.closest('[data-testid="scene-3d"]')
        || width !== canvas.width || height !== canvas.height || width < size || height < size
        || this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) !== null
        || this.getParameter(this.READ_FRAMEBUFFER_BINDING) !== null) return;
      this.readPixels(Math.floor((width - size) / 2), Math.floor((height - size) / 2),
        size, size, this.RGBA, this.UNSIGNED_BYTE, pixels);
      let saturated = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const primary = pixels[i + channel];
        if (primary > 150 && primary > Math.max(pixels[i + (channel + 1) % 3], pixels[i + (channel + 2) % 3]) + 55) saturated++;
      }
      result.saturated = saturated;
      if (saturated > 12_000) proto.drawElementsInstanced = drawElementsInstanced;
    };
    return result;
  }, { channel: side === 'left' ? 0 : 1, rows });
  return async () => {
    await expect.poll(() => sample.evaluate(result => result.saturated),
      { timeout: 30_000, message: `Expected ${rows} Spark instances to fill the ${side} view` }).toBeGreaterThan(12_000);
    await sample.dispose();
  };
}

test.describe('Phone SOG without WebCodecs', () => {
  const { userAgent, viewport } = devices['iPhone 13'];
  test.use({ userAgent, viewport, hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright cannot emulate isMobile in Firefox');

  let wrapped: boolean;
  let hideStorage: boolean;
  test.beforeEach(async ({ page }) => {
    wrapped = hideStorage = false;
    // Run capability changes before Vite evaluates the real worker graph.
    // A page init script alone cannot change a dedicated worker's globals.
    await page.route('**/pagedSplat.worker.ts*', async route => {
      const response = await route.fetch();
      const hasStorage = await page.evaluate(() => typeof navigator.storage?.getDirectory === 'function');
      const disable = `
        delete globalThis.ImageDecoder;
        if ("ImageDecoder" in globalThis) throw Error("ImageDecoder still present");
        if (${hideStorage}) Object.defineProperty(navigator.storage, "getDirectory", { value: undefined });
        if ((typeof navigator.storage?.getDirectory === "function") !== ${hasStorage})
          throw Error("OPFS availability differs between page and paging worker");
      `;
      wrapped = true;
      await route.fulfill({ response, body: `import "data:text/javascript,${encodeURIComponent(disable)}";\n${await response.text()}` });
    });
  });
  test.afterEach(() => {
    expect(wrapped, 'The paging worker must start without ImageDecoder').toBe(true);
  });

  test('preserves SOG v1 colour and quaternion bytes under nonopaque alpha', ({ page }) => checkSogV1(page));
  test('pages the reference PlayCanvas SOG v2 with SH palette labels intact', ({ page }) => checkSogV2(page));

  test('classifies a small local SOG by count and shows bounded Spark pages for opposite cameras', async ({ page, browserName }) => {
    test.setTimeout(120_000);
    const traffic = await observeSplatTraffic(page);
    const source = phoneSogV2();
    expect(source.byteLength).toBeLessThan(PAGED_COMPRESSED_SPLAT_BYTES);
    await openPagedViewer(page, 'spark');
    const { splatLimit } = await viewerBudget(page);
    expect(splatLimit).toBe(65_536);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse) and (hover: none)').matches)).toBe(true);

    async function checkPageTraffic() {
      // The consumer must actually read a full-budget PLY, never the original SOG.
      const fullPage = splatLimit * gaussianPlyStride(0);
      await expect.poll(async () => (await traffic()).maxPlyRead, { timeout: 30_000 }).toBeGreaterThan(fullPage);
      const { maxPlyRead, maxPageBytes, wholeSogRead } = await traffic();
      expect(Math.max(maxPlyRead, maxPageBytes)).toBeLessThanOrEqual(fullPage + 1024);
      expect(wholeSogRead).toBe(false);
    }

    const nativeStorage = await page.evaluate(() => typeof navigator.storage?.getDirectory === 'function');
    if (browserName === 'chromium') expect(nativeStorage).toBe(true);
    if (browserName === 'webkit' && !await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))) {
      // Some WebKit ports have no WebGL2. Exercise the same count decision,
      // camera pages and disposal without depending on a mounted renderer.
      const { paged, left, right, centerCount } = await queryViews(page, 'grids.sog', source,
        { left: -2, right: 2, zoom: 2, limit: splatLimit });
      expect(paged).toBe(true);
      expect(left.count).toBe(leftRows);
      expect(left.sh0[0]).toBeGreaterThan(left.sh0[1]);
      expect(right.count).toBe(splatLimit);
      expect(right.sh0[1]).toBeGreaterThan(right.sh0[0]);
      expect(centerCount).toBe(0);
      await checkPageTraffic();
      return;
    }

    async function showPhoneGrids() {
      await loadTestDataset(page, [splatEntry(SOG_FIXTURE, 'grids.sog', source)]);
      // Inspect the File selected by discovery. Static imports would read the
      // Playwright process's store and classification cache, not the viewer's.
      await expect.poll(() => page.evaluate(async () => {
        const store = '/src/store/index.ts', paging = '/src/splat/loaders/pagedSplat.ts';
        const { useReconstructionStore } = await import(store) as typeof ViewerStore;
        const { shouldPageSplat } = await import(paging) as typeof Paging;
        const file = useReconstructionStore.getState().loadedFiles?.splatFile;
        return file && { name: file.name, size: file.size, paged: shouldPageSplat(file) };
      }), { timeout: 45_000 }).toEqual({ name: 'grids.sog', size: source.byteLength, paged: true });
      await setPointCloudMode(page, 'Splats');
      await waitForSplatBackend(page, 'spark');
      await expect(page.getByAltText('Loading', { exact: true })).toHaveCount(0, { timeout: 45_000 });

      // The touch layout has no inline gallery. Fly the real camera to each
      // tile, checking both the worker's settled page and the rendered pixels.
      for (const [side, x, rows] of [['left', -2, leftRows], ['right', 2, splatLimit]] as const) {
        const checkFrame = browserName === 'webkit' ? await watchWebKitGrid(page, side, rows) : null;
        await page.evaluate(async x => {
          // Drive the in-page camera, not a statically imported Node store.
          const path = '/src/store/stores/cameraStore.ts';
          const { useCameraStore } = await import(path) as typeof CameraStore;
          useCameraStore.getState().flyToState({
            position: [x, 0, -1.2], quaternion: [0, 1, 0, 0], target: [x, 0, 0], distance: 1.2,
          });
        }, x);
        await expect.poll(traffic, { timeout: 45_000 }).toMatchObject({ latestRows: rows });
        if (checkFrame) await checkFrame();
        else await expectGridPixels(page, side);
      }
      await checkPageTraffic();
      await closePagedScene(page, 'pagedSplat.worker');
    }

    const viewerUrl = page.url();
    await test.step('Native storage capabilities', showPhoneGrids);
    if (nativeStorage) {
      expect(wrapped, 'The native storage worker must start without ImageDecoder').toBe(true);
      await test.step('Without OPFS in either the page or worker', async () => {
        wrapped = false;
        hideStorage = true;
        await page.addInitScript(() => Object.defineProperty(navigator.storage, 'getDirectory', { value: undefined }));
        await page.goto(viewerUrl);
        expect(await page.evaluate(() => navigator.storage.getDirectory === undefined)).toBe(true);
        await showPhoneGrids();
      });
    }
  });
});

test('streamed NGSP v3 pages retain the first and last rows across all attribute columns', async ({ page }) => {
  const { preview, left, right, centerCount } = await queryViews(page, 'grid.spz', spzV3());
  expect(preview).toEqual(left);
  expect(centerCount).toBe(2); // bounded view of the dense grid
  expect(left).toMatchObject({
    count: 1, position: [-4, -0.25, 0.5], scales: near(Math.exp(-5), Math.exp(-6), Math.exp(-4)),
    rotation: [1, 0, 0, 0], sh0: near(-2, -2 / 3, 2 / 3), shDegree: 1,
    shN: [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 0.9375],
  });
  expect(left.opacity).toBeCloseTo(1 / 3, 6);
  expect(right).toMatchObject({
    count: 1, position: [4, 0.25, 0.5], rotation: [0, 1, 0, 0], sh0: near(2 / 3, -2 / 3, -2),
    shN: [0.9375, 0.75, 0.5, 0.25, 0, -0.25, -0.5, -0.75, -1],
  });
  expect(right.opacity).toBeCloseTo(2 / 3, 6);
});
