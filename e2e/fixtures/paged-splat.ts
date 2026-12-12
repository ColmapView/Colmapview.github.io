import { expect, type Page } from '@playwright/test';
import { dropGridScene, expectGridPixels, flyToGrid, openPagedViewer, viewerBudget } from './paged-scene';
import { setPointCloudMode, waitForSplatBackend } from './splat-probe';

const widths = { left: 96, right: 128 };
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

export async function openPagedSplat(page: Page, backend: 'spark' | 'webgpu') {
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
  const source = await page.evaluateHandle(({ properties, widths }) => {
    // Reuse the same middle tile as Blob parts. More than 64 MiB of valid SH0 rows,
    // with less than 1 MiB per generated buffer and no base64 or Node-side scene copy.
    function tile(width: number, center: number, channel: number) {
      const rows = new Float32Array(width * width * properties.length);
      const scale = Math.log(center === 0 ? 0.00125 : 0.004);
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
    const middle = Array<Blob>(72).fill(tile(128, 0, 2));
    const count = widths.left ** 2 + middle.length * 128 ** 2 + widths.right ** 2;
    const header = ['ply', 'format binary_little_endian 1.0', `element vertex ${count}`,
      ...properties.map(property => `property float ${property}`), 'end_header', ''].join('\n');
    return new File([header, tile(widths.left, -2, 0), ...middle, tile(widths.right, 2, 1)], 'grids.ply');
  }, { properties, widths });
  const size = await dropGridScene(page, source);
  expect(size).toBeGreaterThanOrEqual(64 * 1024 ** 2);
  await setPointCloudMode(page, 'Splats');
  await waitForSplatBackend(page, backend);
  await expect.poll(() => getSplatPreviewRows(page), { timeout: 45_000 }).toBeGreaterThan(0);
  await expect(page.getByAltText('Loading', { exact: true })).toHaveCount(0, { timeout: 45_000 });
  return size;
}

export function getSplatPreviewRows(page: Page): Promise<number> {
  return page.evaluate(() => (window as ProbeWindow).__splatTraffic.previewRows);
}

export async function viewSplatGrid(page: Page, side: keyof typeof widths | 'middle') {
  await flyToGrid(page, side);
  const { splatLimit } = await viewerBudget(page);
  const rows = side === 'middle' ? splatLimit : widths[side] ** 2;
  await expect.poll(() => page.evaluate(() => (window as ProbeWindow).__splatTraffic.latestRows), { timeout: 45_000 }).toBe(rows);
  await expectGridPixels(page, side);
  const largest = await page.evaluate(() => {
    const { maxPageBytes, maxPlyRead } = (window as ProbeWindow).__splatTraffic;
    return Math.max(maxPageBytes, maxPlyRead);
  });
  expect(largest).toBeLessThanOrEqual(splatLimit * stride + 1024); // Include the PLY header.
  return rows;
}
