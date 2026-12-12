import { expect, type Page } from '@playwright/test';
import { PAGED_SPLAT_BYTES } from '../../src/splat/pagedSplatLimits';
import { dropGridScene, expectGridPixels, flyToGrid, openPagedViewer, viewerBudget } from './paged-scene';
import { setPointCloudMode, waitForSplatBackend } from './splat-probe';

const widths = { left: 96, middle: 128, right: 128 };
const properties = ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity',
  'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
const stride = properties.length * Float32Array.BYTES_PER_ELEMENT;

interface SplatTraffic {
  previewRows: Promise<number>;
  maxPageBytes: number;
  maxPlyRead: number;
  latestRows: Promise<number>;
}
type ProbeWindow = typeof window & { __splatTraffic: SplatTraffic };

export async function openPagedSplat(page: Page, backend: 'spark' | 'webgpu', expectDraw: (rows: number) => Promise<void>) {
  await page.addInitScript(() => {
    const traffic: SplatTraffic = { previewRows: Promise.resolve(0), maxPageBytes: 0, maxPlyRead: 0, latestRows: Promise.resolve(0) };
    (window as ProbeWindow).__splatTraffic = traffic;
    // Spark reads a stream, not necessarily an ArrayBuffer. A full-source decode alongside
    // successful worker paging must still fail this guard.
    const observe = (file: File) => {
      if (file.name.endsWith('.ply')) traffic.maxPlyRead = Math.max(traffic.maxPlyRead, file.size);
    };
    const { stream, arrayBuffer } = File.prototype;
    File.prototype.stream = function () { observe(this); return stream.call(this); };
    File.prototype.arrayBuffer = function () { observe(this); return arrayBuffer.call(this); };
    const { readAsArrayBuffer } = FileReader.prototype;
    FileReader.prototype.readAsArrayBuffer = function (blob) {
      if (blob instanceof File) observe(blob);
      return readAsArrayBuffer.call(this, blob);
    };
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (!String(url).includes('pagedSplat.worker')) return;
        this.addEventListener('message', ({ data, isTrusted }) => {
          if (!isTrusted || (data.type !== 'preview' && data.type !== 'page')) return;
          const file: File | null = data.page;
          traffic.maxPageBytes = Math.max(traffic.maxPageBytes, file?.size ?? 0);
          const rows = file ? file.slice(0, 1024).text().then(header => Number(/^element vertex (\d+)/m.exec(header)?.[1]))
            : Promise.resolve(0);
          if (data.type === 'preview') traffic.previewRows = rows;
          else traffic.latestRows = rows;
        });
      }
    };
  });
  await openPagedViewer(page, backend);
  const { splatLimit } = await viewerBudget(page);
  const outerRows = widths.left ** 2 + widths.right ** 2;
  const copies = Math.ceil((PAGED_SPLAT_BYTES / stride - outerRows) / widths.middle ** 2);
  const source = await page.evaluateHandle(({ properties, widths, splatLimit, outerRows, copies }) => {
    function tile(width: number, center: number, channel: number, drawnRows = width ** 2) {
      const rows = new Float32Array(width * width * properties.length);
      // Half a grid spacing at the density actually drawn. The middle page samples
      // many copies of each center; a fixed radius multiplies overdraw on SwiftShader.
      const scale = Math.log(0.25 / Math.sqrt(drawnRows));
      for (let i = 0, row = 0; i < width * width; i++, row += properties.length) {
        rows[row] = center + ((i % width + 0.5) / width - 0.5) / 2;
        rows[row + 1] = ((Math.floor(i / width) + 0.5) / width - 0.5) / 2;
        rows[row + 3] = rows[row + 4] = rows[row + 5] = -1.7;
        rows[row + 3 + channel] = 1.7;
        rows[row + 6] = 4;
        rows[row + 7] = rows[row + 8] = rows[row + 9] = scale;
        rows[row + 10] = 1;
      }
      return new Blob([rows]);
    }
    // Reuse a sub-MiB Blob to cross the paging threshold with valid SH0 rows.
    const middle = Array<Blob>(copies).fill(tile(widths.middle, 0, 2, splatLimit));
    const count = outerRows + copies * widths.middle ** 2;
    const header = ['ply', 'format binary_little_endian 1.0', `element vertex ${count}`,
      ...properties.map(property => `property float ${property}`), 'end_header', ''].join('\n');
    return new File([header, tile(widths.left, -2, 0), ...middle, tile(widths.right, 2, 1)], 'grids.ply');
  }, { properties, widths, splatLimit, outerRows, copies });
  const sourceBytes = await dropGridScene(page, source);
  expect(sourceBytes).toBeGreaterThanOrEqual(PAGED_SPLAT_BYTES);
  await setPointCloudMode(page, 'Splats');
  await waitForSplatBackend(page, backend);
  let previewRows = 0;
  await expect.poll(async () => {
    previewRows = await page.evaluate(() => (window as ProbeWindow).__splatTraffic.previewRows);
    return previewRows;
  }, { timeout: 45_000 }).toBeGreaterThan(0);
  expect(previewRows).toBeLessThan(splatLimit);
  await expect(page.getByAltText('Loading', { exact: true })).toHaveCount(0, { timeout: 45_000 });

  async function viewGrid(side: keyof typeof widths) {
    await flyToGrid(page, side);
    const rows = side === 'middle' ? splatLimit : widths[side] ** 2;
    await expect.poll(() => page.evaluate(() => (window as ProbeWindow).__splatTraffic.latestRows), { timeout: 45_000 }).toBe(rows);
    // Don't take compositor screenshots while the renderer is still decoding the page.
    await expectDraw(rows);
    await expectGridPixels(page, side);
    const largest = await page.evaluate(() => {
      const { maxPageBytes, maxPlyRead } = (window as ProbeWindow).__splatTraffic;
      return Math.max(maxPageBytes, maxPlyRead);
    });
    expect(largest).toBeLessThanOrEqual(splatLimit * stride + 1024); // Include the PLY header.
  }

  return { sourceBytes, previewRows, splatLimit, viewGrid };
}
