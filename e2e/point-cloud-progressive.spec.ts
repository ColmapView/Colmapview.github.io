import { writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/test-fixtures';
import { dropDatasetFiles } from './fixtures/load-test-data';
import { writeCamerasBinary, writeImagesBinary, writePoints3DBinary } from '../src/parsers/colmapBinaryWriters';
import { STORAGE_KEYS } from '../src/store/migration';
import type { Point3D } from '../src/types/colmap';

const total = 120_000;
const preview = 32_768;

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
  const files = {
    'cameras.bin': writeCamerasBinary(new Map([[1, { cameraId: 1, modelId: 1, width: 400, height: 300, params: [200, 200, 200, 150] }]])),
    'images.bin': writeImagesBinary(new Map([[1, { imageId: 1, cameraId: 1, name: 'grid.png', qvec: [1, 0, 0, 0], tvec: [0, 0, 2], points2D: [] }]])),
    'points3D.bin': writePoints3DBinary(points),
  };
  return Object.entries(files).map(([name, bytes]) => ({ name, relativePath: `sparse/${name}`, base64: Buffer.from(bytes).toString('base64') }));
}

interface PointProbe {
  replies: { count: number; colorsOnly: boolean }[];
  draws: { count: number; frame: number }[];
  previewPng: string;
}
type ProbeWindow = typeof window & { __pointProbe: PointProbe };

async function observeRendering(page: Page) {
  await page.addInitScript(({ key, preview }) => {
    // The synthetic native points are untracked, just like an XYZ import.
    localStorage.setItem(key, JSON.stringify({ version: 0, state: { minTrackLength: 0 } }));
    const probe: PointProbe = { replies: [], draws: [], previewPng: '' };
    (window as ProbeWindow).__pointProbe = probe;
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name !== 'point-cloud-render') return;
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
    const draw = WebGL2RenderingContext.prototype.drawArrays;
    WebGL2RenderingContext.prototype.drawArrays = function (this: WebGL2RenderingContext, mode, first, count) {
      draw.call(this, mode, first, count);
      if (mode !== this.POINTS || count < 1_000 || !(this.canvas instanceof HTMLCanvasElement)
        || !this.canvas.closest('[data-testid="scene-3d"]') || this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)) return;
      const slot = this.getAttribLocation(this.getParameter(this.CURRENT_PROGRAM), 'position');
      const position = this.getVertexAttrib(slot, this.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);
      if (!(position instanceof WebGLBuffer) || (previous === position && probe.draws.at(-1)?.count === count)) return;
      previous = position;
      probe.draws.push({ count, frame: Number(document.timeline.currentTime) });
      // The WebGL drawing buffer need not be preserved after the frame returns.
      if (count === preview && !probe.previewPng) probe.previewPng = this.canvas.toDataURL();
    };
  }, { key: STORAGE_KEYS.pointCloud, preview });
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

test('large local points draw a worker preview, refine, recolor in place and replace disabled geometry', async ({ page, baseURL, scene3d, viewerControls }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const origin = new URL('./', baseURL).origin;
  await page.route(url => /^https?:$/.test(url.protocol) && url.origin !== origin, route => route.abort());
  await observeRendering(page);
  await page.goto('./');
  await dropDatasetFiles(page, gridFiles());
  await waitForDetail(page, total);
  const initial = await snapshot(page);
  expect(initial.replies).toEqual([{ count: preview, colorsOnly: false }, { count: total, colorsOnly: false }]);
  expect(initial.marks).toEqual([{ name: 'point-cloud-preview', count: preview }, { name: 'point-cloud-ready', count: total }]);
  expect(initial.draws.map(draw => draw.count)).toEqual([preview, total]);
  expect(initial.draws[1].frame).toBeGreaterThan(initial.draws[0].frame);
  const previewPng = Buffer.from(await page.evaluate(() => (window as ProbeWindow).__pointProbe.previewPng.split(',')[1]), 'base64');
  writeFileSync(testInfo.outputPath('point-cloud-preview.png'), previewPng);
  expect((await pointPixels(page, previewPng)).green).toBeGreaterThan(2_000);
  const full = await scene3d.canvas.screenshot({ path: testInfo.outputPath('point-cloud-ready.png') });
  expect((await pointPixels(page, full)).green).toBeGreaterThan(5_000);

  await viewerControls.getButtonByTooltip('Point Cloud').press('ArrowDown');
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
