import { open, readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { parseImagesBinary } from '../src/parsers/images';
import { test, expect } from './fixtures/test-fixtures';
import { closePagedScene, dropGridScene, expectGridPixels, flyToGrid, openPagedViewer, viewerBudget } from './fixtures/paged-scene';

const block = 16_384;
const total = 161 * block;
const left = 3 * block;
const right = 4 * block;
const stride = 51;
const lastId = 2n ** 53n + BigInt(2 * total - 1);
const lastX = 2 + 2 ** -29; // Invisible in a float32 render column; must survive an exported transform.

async function dropPoints(page: Page) {
  const source = await page.evaluateHandle(({ total, block, left, right, stride, lastX }) => {
    const count = new DataView(new ArrayBuffer(8));
    count.setBigUint64(0, BigInt(total), true);
    const parts: BlobPart[] = [count];
    const rows = new DataView(new ArrayBuffer(block * stride));
    // One reusable sub-MiB window. Blob snapshots it before the next iteration, so no
    // scene-sized ArrayBuffer, point Map, Playwright serialization or artificial padding.
    for (let base = 0; base < total; base += block) {
      const isLeft = base < left, isRight = base >= total - right;
      const center = isLeft ? -2 : isRight ? 2 : 0;
      for (let j = 0, row = 0; j < block; j++, row += stride) {
        const i = base + j;
        const y = Math.floor((isRight ? i - (total - right) : i) / 256) % 256;
        // Low and high words of 2^53 + 2*i + 1: every ID would be rounded by Number.
        rows.setUint32(row, 2 * i + 1, true);
        rows.setUint32(row + 4, 2 ** 21, true);
        rows.setFloat64(row + 8, center + (i % 256 - 127.5) / 512, true);
        rows.setFloat64(row + 16, (y - (isLeft ? 95.5 : 127.5)) / 512, true);
        rows.setFloat64(row + 24, center === 0 ? (base / total - 0.5) / 2 : 0, true);
        rows.setUint8(row + 32, isLeft ? 255 : 0);
        rows.setUint8(row + 33, isRight ? 255 : 0);
        rows.setUint8(row + 34, center === 0 ? 255 : 0);
        rows.setFloat64(row + 35, i % 2 ? 0.125 : 2.125, true);
      }
      if (base + block === total) {
        const tail = (block - 1) * stride;
        rows.setFloat64(tail + 8, lastX, true);
        rows.setFloat64(tail + 16, 0, true);
        rows.setBigUint64(tail + 43, 2n, true);
      }
      parts.push(new Blob([rows]));
    }
    parts.push(Uint32Array.of(2, 0, 3, 0)); // Image/feature pairs for the very last point.
    return new File(parts, 'points3D.bin');
  }, { total, block, left, right, stride, lastX });
  expect(await dropGridScene(page, source, lastId)).toBeGreaterThanOrEqual(128 * 1024 ** 2);
}

interface PointTraffic {
  parser?: string;
  maxPage: number;
  selected?: string;
  histogram?: { total: number; counts: number[] };
  exportBytes?: number;
  draw: number;
  maxDraw: number;
  previewDraw?: number;
  highlightedDraw?: number;
}
type ProbeWindow = typeof window & { __pointTraffic: PointTraffic };

async function observePoints(page: Page) {
  await page.addInitScript(() => {
    const traffic: PointTraffic = { maxPage: 0, draw: 0, maxDraw: 0 };
    (window as ProbeWindow).__pointTraffic = traffic;
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (!String(url).includes('reconstruction.worker')) return;
        this.addEventListener('message', ({ data, isTrusted }) => {
          if (!isTrusted || data.type !== 'result') return;
          const { operation, result } = data;
          if (operation === 'load') traffic.parser = result.diagnostics.parser;
          if (operation === 'pointView') {
            traffic.maxPage = Math.max(traffic.maxPage, result.point3DIds.length);
            traffic.selected = result.selectedIds[0]?.toString();
          }
          if (operation === 'histogram') {
            traffic.histogram = { total: result.total, counts: result.bins.map((bin: { count: number }) => bin.count).filter(Boolean) };
          }
          if (operation === 'export' && result['points3D.bin'] instanceof Blob) traffic.exportBytes = result['points3D.bin'].size;
        });
      }
    };
    const { drawArrays } = WebGL2RenderingContext.prototype;
    const center = new Uint8Array(8 * 8 * 4);
    WebGL2RenderingContext.prototype.drawArrays = function (mode, first, count) {
      drawArrays.call(this, mode, first, count);
      if (mode !== this.POINTS || !(this.canvas instanceof HTMLCanvasElement)
        || !this.canvas.closest('[data-testid="scene-3d"]') || this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) !== null) return;
      if (count > 1) {
        if (!traffic.maxPage) traffic.previewDraw = count;
        traffic.draw = count;
        traffic.maxDraw = Math.max(traffic.maxDraw, count);
      } else if (count === 1 && traffic.selected && traffic.highlightedDraw !== traffic.draw && !this.isEnabled(this.DEPTH_TEST)) {
        // The last row projects to the right camera's principal point. Read the
        // magenta overlay before the browser clears the default drawing buffer.
        this.readPixels((this.drawingBufferWidth >> 1) - 4, (this.drawingBufferHeight >> 1) - 4,
          8, 8, this.RGBA, this.UNSIGNED_BYTE, center);
        for (let i = 0; i < center.length; i += 4) {
          if (center[i] > 180 && center[i + 1] < 80 && center[i + 2] > 180) {
            traffic.highlightedDraw = traffic.draw;
            break;
          }
        }
      }
    };
  });
  return () => page.evaluate(() => {
    const detail = (name: string) => (performance.getEntriesByName(name).at(-1) as PerformanceMark | undefined)?.detail;
    return { ...(window as ProbeWindow).__pointTraffic, preview: detail('point-cloud-preview'), ready: detail('point-cloud-ready') };
  });
}

async function checkDownloadedModel(imagesPath: string, pointsPath: string) {
  const images = parseImagesBinary(Uint8Array.from(await readFile(imagesPath)).buffer);
  expect([...images.keys()]).toEqual([1, 2, 4]);
  expect(images.get(2)).toMatchObject({ tvec: [-7, 0, 1], points2D: [{ xy: [320, 240], point3DId: lastId }] });

  // Independent random-access checks of both ends, including the trimmed track. The
  // filter and the active spatial page must have no effect on the exported row set.
  const points = await open(pointsPath, 'r');
  try {
    expect((await points.stat()).size).toBe(8 + total * stride + 8);
    const bytes = Buffer.alloc(8 + stride);
    await points.read(bytes, 0, bytes.length, 0);
    expect(bytes.readBigUInt64LE(0)).toBe(BigInt(total));
    expect(bytes.readBigUInt64LE(8)).toBe(2n ** 53n + 1n);
    expect(bytes.readDoubleLE(16)).toBe(3 - 127.5 / 512);
    expect(bytes.readDoubleLE(43)).toBe(2.125);
    await points.read(bytes, 0, bytes.length, 8 + (total - 1) * stride);
    expect(bytes.readBigUInt64LE(0)).toBe(lastId);
    expect(bytes.readDoubleLE(8)).toBe(lastX + 5);
    expect(bytes.readBigUInt64LE(43)).toBe(1n);
    expect([bytes.readUInt32LE(51), bytes.readUInt32LE(55)]).toEqual([2, 0]);
  } finally {
    await points.close();
  }
}

test('paged COLMAP refines camera views, filters, inspects full statistics and downloads edited original records', async ({ page, viewerControls }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const observe = await observePoints(page);
  await openPagedViewer(page);
  await dropPoints(page);
  const { pointLimit } = await viewerBudget(page);
  await expect.poll(observe, { timeout: 45_000 }).toMatchObject({ parser: 'paged', ready: { paged: true, totalPoints: total } });
  const { preview, previewDraw } = await observe();
  expect(preview.count).toBeGreaterThan(0);
  expect(preview.count).toBeLessThanOrEqual(32_768);
  expect(previewDraw).toBe(preview.count);

  for (const [side, count] of [['middle', pointLimit], ['left', left], ['right', right]] as const) {
    await flyToGrid(page, side);
    await expect.poll(observe, { timeout: 30_000 }).toMatchObject({ draw: count, ready: { count, paged: true } });
    await expectGridPixels(page, side);
  }
  page.setDefaultTimeout(10_000);
  await page.keyboard.press('Tab'); // Wake controls after the camera flight.
  await viewerControls.getButtonByTooltip('Point Cloud').hover();
  await page.getByTestId('point-cloud-filters-section').locator('summary').click();
  await page.getByRole('slider', { name: 'Max Error' }).fill('1');
  await expect.poll(observe, { timeout: 30_000 }).toMatchObject({
    draw: right / 2, ready: { count: right / 2 }, selected: String(lastId), highlightedDraw: right / 2,
  });
  await page.keyboard.press('Escape');

  const stat = page.locator('footer').getByText(/^Reproj Err:/);
  await expect(stat).toContainText('1.125px');
  await stat.hover();
  await expect(stat.getByText('Reprojection Error Distribution')).toBeVisible({ timeout: 30_000 });
  await expect(stat.getByText('50%', { exact: true })).toHaveCount(2);
  expect((await observe()).histogram).toEqual({ total, counts: [total / 2, total / 2] });

  await page.keyboard.press('Tab');
  await viewerControls.getButtonByTooltip('Transform').hover();
  await page.getByRole('slider', { name: 'Translate-X' }).fill('5');
  await viewerControls.getButtonByTooltip('Export').hover();
  await page.getByRole('button', { name: 'Delete Images from Model' }).click();
  const deletion = page.getByRole('dialog', { name: 'Delete Images from Model' });
  await deletion.getByRole('combobox', { name: 'Select by camera' }).selectOption('3');
  await deletion.getByRole('button', { name: 'Add all images from this camera' }).click();
  await expect(deletion.getByRole('button', { name: 'View partner.png' })).toBeVisible();
  await deletion.getByRole('button', { name: 'Close' }).click();

  await viewerControls.getButtonByTooltip('Export').hover();
  await page.getByRole('combobox', { name: 'Format', exact: true }).selectOption('binary');
  await page.getByRole('button', { name: 'Download COLMAP' }).click();
  await page.getByRole('button', { name: 'Apply and export' }).click();
  const [images, points] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000, predicate: d => d.suggestedFilename() === 'images.bin' }),
    page.waitForEvent('download', { timeout: 60_000, predicate: d => d.suggestedFilename() === 'points3D.bin' }),
    page.getByRole('button', { name: 'Bake and export' }).click(),
  ]);
  await checkDownloadedModel((await images.path())!, (await points.path())!);
  const traffic = await observe();
  expect(traffic.exportBytes).toBe(8 + total * stride + 8);
  expect(traffic.maxPage).toBe(pointLimit);
  expect(traffic.maxDraw).toBe(pointLimit);
  await closePagedScene(page, 'reconstruction.worker');
  expect(errors).toEqual([]);
});
