import { expect, test } from '@playwright/test';
import type * as ViewerStore from '../src/store';
import { closePagedScene, viewerBudget } from './fixtures/paged-scene';
import { getSplatPreviewRows, openPagedSplat, viewSplatGrid } from './fixtures/paged-splat';

type SparkWindow = typeof window & { __sparkDraw: { first: number; current: number; max: number } };

test('Spark replaces a large Gaussian PLY by camera view without offering partial-scene metrics', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const draw = (window as SparkWindow).__sparkDraw = { first: 0, current: 0, max: 0 };
    // Spark submits one indexed quad per active Gaussian. Observe the final
    // on-canvas draw, not the offscreen accumulation or sorting passes.
    const { drawElementsInstanced } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.drawElementsInstanced = function (mode, count, type, offset, instances) {
      drawElementsInstanced.call(this, mode, count, type, offset, instances);
      if (mode !== this.TRIANGLES || count !== 6 || type !== this.UNSIGNED_SHORT || !instances
        || !(this.canvas instanceof HTMLCanvasElement) || !this.canvas.closest('[data-testid="scene-3d"]')
        || this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) !== null) return;
      // Ignore unrelated instanced quads (for example, text glyphs). The
      // Spark draw samples its depth-sorted indices from this texture.
      const program: WebGLProgram = this.getParameter(this.CURRENT_PROGRAM);
      if (!this.getUniformLocation(program, 'ordering')) return;
      draw.first ||= instances;
      draw.current = instances;
      draw.max = Math.max(draw.max, instances);
    };
  });
  const size = await openPagedSplat(page, 'spark');
  const draw = () => page.evaluate(() => (window as SparkWindow).__sparkDraw);
  const preview = await getSplatPreviewRows(page);
  const { splatLimit } = await viewerBudget(page);
  expect(preview).toBeLessThan(splatLimit);
  await expect.poll(draw, { timeout: 30_000 }).toMatchObject({ first: preview });
  for (const view of ['middle', 'left', 'right'] as const) {
    const rows = await viewSplatGrid(page, view);
    await expect.poll(draw, { timeout: 30_000 }).toMatchObject({ current: rows });
  }
  expect((await draw()).max).toBe(splatLimit);

  const active = await page.evaluate(async () => {
    // A static import would read the Playwright process's stores, not the running viewer.
    const path = '/src/store/index.ts';
    const { useReconstructionStore, useSplatBackendStore, useImageMetricsStore } = await import(path) as typeof ViewerStore;
    return {
      sourceBytes: useReconstructionStore.getState().loadedFiles?.splatFile?.size,
      metrics: useSplatBackendStore.getState().metricCapability,
      ready: useImageMetricsStore.getState().splatPsnrFrameReady,
    };
  });
  expect(active).toMatchObject({
    sourceBytes: size, ready: false,
    metrics: { status: 'unavailable', gpuPsnr: false, reason: expect.stringMatching(/paged/i) },
  });
  await page.getByTestId('image-gallery-toolbar-slot').hover();
  const borders = page.getByRole('combobox', { name: 'Border color' });
  await expect(borders).toBeVisible();
  await expect(borders.locator('option[value="psnr"], option[value="ssim"]')).toHaveCount(0);
  await closePagedScene(page, 'pagedSplat.worker');
  expect(errors).toEqual([]);
});
