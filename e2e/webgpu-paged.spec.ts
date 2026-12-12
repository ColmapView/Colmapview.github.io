import { expect, test, type Page } from '@playwright/test';
import type { WebGpuSplatDebugCounters } from '../src/splat/webgpu/webGpuSplatDebugCounters';
import type * as Telemetry from '../src/splat/webgpu/webGpuSplatTelemetry';
import { dropDatasetFiles } from './fixtures/load-test-data';
import { closePagedScene, viewerBudget } from './fixtures/paged-scene';
import { getSplatPreviewRows, openPagedSplat, viewSplatGrid } from './fixtures/paged-splat';
import { getImageCount, getSplatBackendState, PLY_FIXTURE, splatEntry } from './fixtures/splat-probe';

type ProbeWindow = typeof window & {
  __COLMAP_WEBVIEW_E2E__: {
    getWebGpuSplatDebugCounters(): Promise<WebGpuSplatDebugCounters>;
    getSplatPsnrState(): { frameReady: boolean; computing: boolean; readyCount: number };
    requestSplatPsnrCompute(scope: 'all'): void;
  };
};

function gpuState(page: Page) {
  return page.evaluate(async () => {
    const probe = (window as ProbeWindow).__COLMAP_WEBVIEW_E2E__;
    // A static import would read the Playwright process's telemetry, not the running viewer's.
    const path = '/src/splat/webgpu/webGpuSplatTelemetry.ts';
    const { getWebGpuSplatTelemetryEvents } = await import(path) as typeof Telemetry;
    let file: string | undefined;
    let decoded = 0, uploaded = 0, firstDraw = 0, drawn = 0;
    let maxRows = 0, maxDecodeBytes = 0;
    let metricPass = false;
    for (const { name, bytes, details } of getWebGpuSplatTelemetryEvents()) {
      const count = Number(details?.count ?? 0);
      maxRows = Math.max(maxRows, count);
      if (name === 'gaussian-decode') {
        file = String(details?.fileName);
        decoded = count;
        maxDecodeBytes = Math.max(maxDecodeBytes, bytes ?? 0);
      } else if (name === 'scene-upload') {
        uploaded = count;
      } else if (name === 'render' && details?.target === 'canvas') {
        firstDraw ||= count;
        drawn = count;
      } else if (name.startsWith('psnr-') || details?.target === 'texture') {
        metricPass = true;
      }
    }
    return {
      file, decoded, uploaded, firstDraw, drawn, maxRows, maxDecodeBytes, metricPass,
      psnr: probe.getSplatPsnrState(),
      counters: await probe.getWebGpuSplatDebugCounters(),
    };
  });
}

async function expectPagedDraw(page: Page, side: 'middle' | 'left' | 'right') {
  // The shared fixture checks both the worker's visible rows and the compositor's grid color.
  // Require this same page to reach the WebGPU canvas, not just a preview or an offscreen session.
  const rows = await viewSplatGrid(page, side);
  await expect.poll(() => gpuState(page), { timeout: 30_000 }).toMatchObject({
    decoded: rows, uploaded: rows, drawn: rows, metricPass: false,
    psnr: { frameReady: false, computing: false, readyCount: 0 },
    counters: { devices: 1, canvases: 1, renderSessions: 1, psnrSessions: 0, activePsnrImageJobs: 0 },
  });
}

test('WebGPU pages a large PLY by camera and restores exact metrics only after a small splat replaces it', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const sourceBytes = await openPagedSplat(page, 'webgpu');
  const imageCount = await getImageCount(page);
  expect(imageCount).toBeGreaterThan(0);
  const canvas = page.getByTestId('webgpu-splat-canvas');
  await expect(canvas).toHaveCSS('opacity', '1');
  // The preview can already have been replaced. Check the first actual canvas submission
  // before moving the camera, then wait for an over-budget view to finish refining.
  const previewRows = await getSplatPreviewRows(page);
  const { splatLimit } = await viewerBudget(page);
  expect(previewRows).toBeGreaterThan(0);
  expect(previewRows).toBeLessThan(splatLimit);
  await expect.poll(async () => (await gpuState(page)).firstDraw, { timeout: 30_000 }).toBe(previewRows);
  await expectPagedDraw(page, 'middle');
  const dense = await gpuState(page);
  expect(dense.drawn).toBe(splatLimit);
  expect(dense.maxRows).toBe(splatLimit);
  // Inspect the device bound to the visible canvas rather than requesting a second adapter.
  const adapter = await canvas.evaluate(element => {
    const context = (element as HTMLCanvasElement).getContext('webgpu') as unknown as {
      getConfiguration(): { device: { adapterInfo: { vendor: string; architecture: string; description: string } } };
    };
    const info = context.getConfiguration().device.adapterInfo;
    return [info.vendor, info.architecture, info.description].join(' ');
  });
  expect(adapter).toMatch(/swiftshader/i);
  expect(await getSplatBackendState(page)).toMatchObject({
    resolution: { backend: 'webgpu', gpuPsnr: false },
    metricCapability: { status: 'unavailable', gpuPsnr: false, reason: expect.stringMatching(/paged/i) },
  });

  await expectPagedDraw(page, 'left');
  // Even an explicit request with valid photos must not initialize metrics from the original or a page.
  await page.evaluate(() => (window as ProbeWindow).__COLMAP_WEBVIEW_E2E__.requestSplatPsnrCompute('all'));
  await expectPagedDraw(page, 'right');
  const right = await gpuState(page);
  expect(right.counters).toEqual(dense.counters);
  expect(right.maxRows).toBeLessThanOrEqual(splatLimit);
  expect(right.maxDecodeBytes).toBeLessThan(sourceBytes);

  // Drop just the replacement, keeping the exact same cameras and photos as a positive PSNR control.
  await closePagedScene(page, 'pagedSplat.worker', () =>
    dropDatasetFiles(page, [splatEntry(PLY_FIXTURE, 'replacement.ply')]));
  await expect.poll(() => gpuState(page), { timeout: 45_000 }).toMatchObject({
    file: 'replacement.ply', metricPass: true,
    psnr: { frameReady: true, computing: false, readyCount: imageCount },
  });
  const replacement = await gpuState(page);
  expect(replacement.drawn).toBe(replacement.decoded);

  await closePagedScene(page, 'reconstruction.worker');
  await expect.poll(async () => (await gpuState(page)).counters).toMatchObject({
    devices: 0, canvases: 0, buffers: 0, textures: 0, renderSessions: 0, psnrSessions: 0, activePsnrImageJobs: 0,
  });
  expect(errors).toEqual([]);
});
