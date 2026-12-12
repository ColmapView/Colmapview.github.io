import { expect, test } from '@playwright/test';
import type * as ViewerStore from '../src/store';
import { closePagedScene } from './fixtures/paged-scene';
import { openPagedSplat } from './fixtures/paged-splat';

type SparkWindow = typeof window & { __sparkDraw: { first: number; current: number; max: number; draws: number } };

test('Spark replaces a large Gaussian PLY by camera view without offering partial-scene metrics', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const draw = (window as SparkWindow).__sparkDraw = { first: 0, current: 0, max: 0, draws: 0 };
    // Spark submits one indexed quad per active Gaussian. Observe the final
    // on-canvas draw, not the offscreen accumulation or sorting passes.
    const { drawElementsInstanced } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.drawElementsInstanced = function (mode, count, type, offset, instances) {
      drawElementsInstanced.call(this, mode, count, type, offset, instances);
      // Count repeat submissions without a synchronous GL query on every frame.
      if (instances && instances === draw.current) { draw.draws++; return; }
      if (!instances || mode !== this.TRIANGLES || count !== 6 || type !== this.UNSIGNED_SHORT
        || !(this.canvas instanceof HTMLCanvasElement) || !this.canvas.closest('[data-testid="scene-3d"]')
        || this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) !== null) return;
      // Ignore unrelated instanced quads (for example, text glyphs). The
      // Spark draw samples its depth-sorted indices from this texture.
      const program: WebGLProgram = this.getParameter(this.CURRENT_PROGRAM);
      if (!this.getUniformLocation(program, 'ordering')) return;
      draw.draws++;
      draw.first ||= instances;
      draw.current = instances;
      draw.max = Math.max(draw.max, instances);
    };
  });
  const draw = () => page.evaluate(() => (window as SparkWindow).__sparkDraw);
  const { sourceBytes, previewRows, splatLimit, viewGrid } = await openPagedSplat(page, 'spark', rows =>
    expect.poll(draw, { timeout: 30_000 }).toMatchObject({ current: rows }));
  await expect.poll(draw, { timeout: 30_000 }).toMatchObject({ first: previewRows });
  await viewGrid('middle');
  // A slow software rasterizer can keep the page busy long after the sort
  // finishes. Require actual idle frames, then prove gallery input wakes it.
  await expect.poll(() => page.evaluate(async () => {
    const draw = (window as SparkWindow).__sparkDraw;
    const before = draw.draws;
    for (let i = 0; i < 8 && before === draw.draws; i++) {
      const { promise, resolve } = Promise.withResolvers<number>();
      requestAnimationFrame(resolve);
      await promise;
    }
    return before === draw.draws;
  }), { timeout: 15_000 }).toBe(true);
  await viewGrid('left');
  await viewGrid('right');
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
    sourceBytes, ready: false,
    metrics: { status: 'unavailable', gpuPsnr: false, reason: expect.stringMatching(/paged/i) },
  });
  await page.getByTestId('image-gallery-toolbar-slot').hover();
  const borders = page.getByRole('combobox', { name: 'Border color' });
  await expect(borders).toBeVisible();
  await expect(borders.locator('option[value="psnr"], option[value="ssim"]')).toHaveCount(0);
  await closePagedScene(page, 'pagedSplat.worker');
  expect(errors).toEqual([]);
});
