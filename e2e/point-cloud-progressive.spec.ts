import { writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/test-fixtures';
import { dropDatasetFiles } from './fixtures/load-test-data';
import { writeCamerasBinary, writeImagesBinary, writePoints3DBinary } from '../src/parsers/colmapBinaryWriters';
import { STORAGE_KEYS } from '../src/store/core/migration';
import type * as ReconstructionStoreModule from '../src/store/stores/reconstructionStore';
import type { Point3D } from '../src/types/colmap';

const total = 120_000;
const preview = 32_768;
const gridPoses = {
  'cameras.bin': writeCamerasBinary(new Map([[1, { cameraId: 1, modelId: 1, width: 400, height: 300, params: [200, 200, 200, 150] }]])),
  'images.bin': writeImagesBinary(new Map([[1, { imageId: 1, cameraId: 1, name: 'grid.png', qvec: [1, 0, 0, 0], tvec: [0, 0, 2], points2D: [] }]])),
};

function gridFiles() {
  // Two equally large error bands. Both are green in RGB; only the blue band
  // should survive an error cutoff of 1. IDs intentionally exceed Number precision.
  const points = new Map<bigint, Point3D>();
  for (let i = 0; i < total; i++) {
    const point3DId = 9_007_199_254_740_993n + BigInt(i) * 17n;
    points.set(point3DId, {
      point3DId, xyz: [(i % 400 - 199.5) / 100, (Math.floor(i / 400) - 149.5) / 100, 0],
      rgb: [0, 255, 0], error: i < total / 2 ? 0.25 : 2, track: [],
    });
  }
  const files = { ...gridPoses, 'points3D.bin': writePoints3DBinary(points) };
  return Object.entries(files).map(([name, bytes]) => ({ name, relativePath: `sparse/${name}`, base64: Buffer.from(bytes).toString('base64') }));
}

async function dropMotionGrid(page: Page, count: number) {
  // Generate the large file in the browser: no million-entry JS Map or base64 transfer.
  const poses = Object.entries(gridPoses).map(([name, bytes]) => ({ name, bytes: Array.from(new Uint8Array(bytes)) }));
  await page.getByTestId('drop-zone').evaluate((zone, { poses, count }) => {
    const transfer = new DataTransfer();
    for (const { name, bytes } of poses) transfer.items.add(new File([new Uint8Array(bytes)], name));
    // COLMAP untracked records: ID, XYZ, RGB, error and empty track.
    const stride = 51;
    const points = new DataView(new ArrayBuffer(8 + count * stride));
    points.setBigUint64(0, BigInt(count), true);
    for (let i = 0, row = 8; i < count; i++, row += stride) {
      points.setBigUint64(row, 9_007_199_254_740_993n + BigInt(i), true);
      points.setFloat64(row + 8, (i % 1000 - 499.5) / 250, true);
      points.setFloat64(row + 16, (Math.floor(i / 1000) - 499.5) / 333, true);
      points.setUint8(row + 32, i % 256);
      points.setUint8(row + 33, 255);
    }
    transfer.items.add(new File([points.buffer], 'points3D.bin'));
    zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
  }, { poses, count });
}

interface PointProbe {
  replies: { count: number; colorsOnly: boolean }[];
  draws: { count: number; frame: number; indexed: boolean; workerStarted: boolean }[];
  frames: { frame: number; arrays: number; elements: number }[];
  lastDrawAt: number;
  previewPng: string;
}
type ProbeWindow = typeof window & { __pointProbe: PointProbe };

async function openViewer(page: Page, baseURL: string | undefined, capturePreview: boolean) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const origin = new URL('./', baseURL).origin;
  await page.route(url => /^https?:$/.test(url.protocol) && url.origin !== origin, route => route.abort());
  await page.addInitScript(({ key, preview }) => {
    // The synthetic native points are untracked, just like an XYZ import.
    localStorage.setItem(key, JSON.stringify({ version: 0, state: { minTrackLength: 0 } }));
    const probe: PointProbe = { replies: [], draws: [], frames: [], lastDrawAt: 0, previewPng: '' };
    (window as ProbeWindow).__pointProbe = probe;
    let workerStarted = false;
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name !== 'point-cloud-render') return;
        workerStarted = true;
        this.addEventListener('message', ({ data, isTrusted }) => {
          if (isTrusted && data.type === 'frame' && data.frame.colors instanceof Float32Array) {
            probe.replies.push({ count: data.frame.colors.length / 3, colorsOnly: data.frame.geometry === null });
          }
        });
      }
    };

    // Observe real submissions to the scene framebuffer, not just React commits.
    // A new position binding at the same count is also a geometry change.
    let previous: WebGLBuffer | null = null;
    function record(gl: WebGL2RenderingContext, mode: number, count: number, indexed: boolean) {
      if (!(gl.canvas instanceof HTMLCanvasElement) || !gl.canvas.closest('[data-testid="scene-3d"]')) return;
      probe.lastDrawAt = performance.now();
      if (mode !== gl.POINTS || count < 1_000 || gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) return;

      // Count all submissions per frame: an indexed sample alongside a full draw is not a saving.
      const frame = Number(document.timeline.currentTime);
      let current = probe.frames.at(-1);
      if (current?.frame !== frame) {
        current = { frame, arrays: 0, elements: 0 };
        probe.frames.push(current);
      }
      if (indexed) current.elements += count;
      else current.arrays += count;

      const slot = gl.getAttribLocation(gl.getParameter(gl.CURRENT_PROGRAM), 'position');
      const position = gl.getVertexAttrib(slot, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);
      const last = probe.draws.at(-1);
      if (!(position instanceof WebGLBuffer) || (previous === position && last?.count === count && last.indexed === indexed)) return;
      previous = position;
      probe.draws.push({ count, frame, indexed, workerStarted });
      // The WebGL drawing buffer need not be preserved after the frame returns.
      if (count === preview && !probe.previewPng) probe.previewPng = gl.canvas.toDataURL();
    }
    const proto = WebGL2RenderingContext.prototype;
    const { drawArrays, drawElements } = proto;
    proto.drawArrays = function (this: WebGL2RenderingContext, mode, first, count) {
      drawArrays.call(this, mode, first, count);
      record(this, mode, count, false);
    };
    proto.drawElements = function (this: WebGL2RenderingContext, mode, count, type, offset) {
      drawElements.call(this, mode, count, type, offset);
      record(this, mode, count, true);
    };
  }, { key: STORAGE_KEYS.pointCloud, preview: capturePreview ? preview : null });
  await page.goto('./');
  return errors;
}

async function snapshot(page: Page) {
  return page.evaluate(() => {
    const { draws, replies } = (window as ProbeWindow).__pointProbe;
    const marks = performance.getEntriesByType('mark')
      .filter(entry => entry.name === 'point-cloud-preview' || entry.name === 'point-cloud-ready')
      .map(entry => ({ name: entry.name, count: (entry as PerformanceMark).detail.count }));
    return { draws, replies, marks };
  });
}

async function waitForDetail(page: Page, count: number) {
  await expect.poll(async () => {
    const { draws, marks } = await snapshot(page);
    return { draw: draws.at(-1)?.count, mark: marks.at(-1) };
  }, { timeout: 20_000 }).toEqual({ draw: count, mark: { name: 'point-cloud-ready', count } });
}

async function waitForFullIdle(page: Page, count: number) {
  // Require actual display opportunities without draws, not just a long frame on a slow GPU.
  await expect.poll(() => page.evaluate(async () => {
    const probe = (window as ProbeWindow).__pointProbe;
    const last = probe.lastDrawAt;
    for (let i = 0; i < 8 && last === probe.lastDrawAt; i++) {
      const { promise, resolve } = Promise.withResolvers<number>();
      requestAnimationFrame(resolve);
      await promise;
    }
    return { idle: last === probe.lastDrawAt && performance.now() - last > 400, points: probe.frames.at(-1) };
  }), { timeout: 15_000 }).toMatchObject({ idle: true, points: { arrays: count, elements: 0 } });
}

async function pointSource(page: Page) {
  return page.evaluate(async () => {
    // A static import would read the Playwright process's store, not the viewer's live snapshot.
    const path = '/src/store/stores/reconstructionStore.ts';
    const { useReconstructionStore } = await import(path) as typeof ReconstructionStoreModule;
    const source = useReconstructionStore.getState().wasmReconstruction;
    if (!source) throw new Error('Missing native point source');
    const columns = [source.getPoint3DIds(), source.getPositions(), source.getColors(), source.getErrors(), source.getTrackLengths()];
    const hashes = await Promise.all(columns.map(async column => {
      if (!column || !(column.buffer instanceof ArrayBuffer)) throw new Error('Missing point column');
      const bytes = new Uint8Array(column.buffer, column.byteOffset, column.byteLength);
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
    }));
    return { count: source.pointCount, hashes };
  });
}

async function pointPixels(page: Page, png: Buffer) {
  return page.evaluate(async encoded => {
    const image = new Image();
    image.src = `data:image/png;base64,${encoded}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let green = 0, red = 0, blue = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      // Tone mapping mixes channels even for pure primaries in the input.
      if (g > 160 && g > Math.max(r, b) + 55) green++;
      if (r > 160 && r > Math.max(g, b) + 55) red++;
      if (b > 160 && b > Math.max(g, r) + 55) blue++;
    }
    return { green, red, blue };
  }, png.toString('base64'));
}

test('large local points draw before the render worker starts, refine, recolor in place and replace disabled geometry', async ({ page, baseURL, scene3d, viewerControls }, testInfo) => {
  const errors = await openViewer(page, baseURL, true);
  await dropDatasetFiles(page, gridFiles());
  await waitForDetail(page, total);
  const initial = await snapshot(page);
  expect(initial.replies).toEqual([{ count: total, colorsOnly: false }]);
  expect(initial.draws.map(draw => draw.workerStarted)).toEqual([false, true]);
  expect(initial.marks).toEqual([{ name: 'point-cloud-preview', count: preview }, { name: 'point-cloud-ready', count: total }]);
  expect(initial.draws.map(draw => draw.count)).toEqual([preview, total]);
  expect(initial.draws[1].frame).toBeGreaterThan(initial.draws[0].frame);
  const previewPng = Buffer.from(await page.evaluate(() => (window as ProbeWindow).__pointProbe.previewPng.split(',')[1]), 'base64');
  writeFileSync(testInfo.outputPath('point-cloud-preview.png'), previewPng);
  expect((await pointPixels(page, previewPng)).green).toBeGreaterThan(2_000);
  const full = await scene3d.canvas.screenshot({ path: testInfo.outputPath('point-cloud-ready.png') });
  expect((await pointPixels(page, full)).green).toBeGreaterThan(5_000);

  // Rendering and capturing the first two frames can outlast the toolbar's idle timer.
  await page.keyboard.press('Tab');
  await viewerControls.getButtonByTooltip('Point Cloud').hover();
  await page.getByRole('combobox', { name: 'Mode', exact: true }).selectOption('error');
  const pixels = async () => pointPixels(page, await scene3d.canvas.screenshot());
  await expect.poll(async () => {
    const { red, blue } = await pixels();
    return Math.min(red, blue);
  }).toBeGreaterThan(2_000);
  const recolored = await snapshot(page);
  expect(recolored.replies).toEqual([...initial.replies, { count: total, colorsOnly: true }]);
  expect(recolored.draws).toEqual(initial.draws);
  expect(recolored.marks).toEqual(initial.marks);

  await page.getByTestId('point-cloud-filters-section').locator('summary').click();
  const cutoff = page.getByRole('slider', { name: 'Max Error' });
  await cutoff.fill('1');
  await waitForDetail(page, total / 2);
  const filtered = await pixels();
  expect(filtered.blue).toBeGreaterThan(2_000);
  expect(filtered.red).toBeLessThan(1_000);

  const workers = await Promise.all(page.workers().map(async worker => ({ worker, name: await worker.evaluate(() => self.name) })));
  const renderers = workers.filter(({ name }) => name === 'point-cloud-render');
  expect(renderers).toHaveLength(1);
  const showPoints = page.getByRole('switch', { name: 'Show Points' });
  await Promise.all([renderers[0].worker.waitForEvent('close'), showPoints.press('Space')]);
  await expect.poll(async () => (await pixels()).blue).toBeLessThan(1_000);

  // Change both controls while disabled. Not even the first replacement draw
  // may reuse the previous half-grid. Thinning 3 keeps every fourth input row.
  await cutoff.fill('2');
  await page.getByRole('slider', { name: 'Thinning' }).fill('3');
  await page.evaluate(() => { (window as ProbeWindow).__pointProbe.draws.length = 0; });
  await showPoints.press('Space');
  await waitForDetail(page, total / 4);
  const replacement = await snapshot(page);
  expect(replacement.draws.map(draw => draw.count)).toEqual([total / 4]);
  expect(replacement.replies.at(-1)).toEqual({ count: total / 4, colorsOnly: false });
  expect((await pixels()).red).toBeGreaterThan(2_000);
  expect(errors).toEqual([]);
});

test('a million-point orbit submits fewer vertices, then restores full detail and demand idle without changing the source', async ({ page, baseURL, scene3d }) => {
  const count = 1_000_001;
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({ version: 3, state: {
    // An animated selection or orbit intentionally keeps the canvas continuous.
    selectionColorMode: 'static', autoRotateMode: 'off',
    pointerLock: false, showCameras: false, flyTransitionDuration: 0,
  } })), STORAGE_KEYS.camera);
  const errors = await openViewer(page, baseURL, false);
  await dropMotionGrid(page, count);
  await waitForDetail(page, count);
  await waitForFullIdle(page, count);
  const initial = await snapshot(page);
  expect(initial.draws.slice(0, 2)).toMatchObject([{ count: preview }, { count, indexed: false }]);
  const source = await pointSource(page);
  expect(source.count).toBe(count);

  const box = await scene3d.getCanvasBoundingBox();
  if (!box) throw new Error('Canvas not found');
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Keep the button down until each leg has produced a distinct sampled frame.
  for (const distance of [40, 80]) {
    const start = await page.evaluate(() => (window as ProbeWindow).__pointProbe.frames.length);
    await page.mouse.move(x + distance, y + distance / 2, { steps: 3 });
    await expect.poll(() => page.evaluate(from =>
      (window as ProbeWindow).__pointProbe.frames.slice(from).find(frame => frame.elements > 0), start
    )).toMatchObject({ arrays: 0, elements: 500_000 });
  }
  await page.mouse.up();
  await waitForFullIdle(page, count);
  expect(await pointSource(page)).toEqual(source);
  expect((await snapshot(page)).replies).toEqual(initial.replies);
  expect(errors).toEqual([]);
});
