import { expect, type JSHandle, type Page } from '@playwright/test';
import { ARCHIVE_STORAGE_DIRECTORY } from '../../src/archive/temporaryStorage';
import type * as PagingPolicy from '../../src/paging/policy';
import { writeCamerasBinary, writeImagesBinary, writePoints3DBinary } from '../../src/parsers/colmapBinaryWriters';
import { STORAGE_KEYS } from '../../src/store/core/migration';
import type * as CameraStore from '../../src/store/stores/cameraStore';
import type { Camera, Image as ColmapImage } from '../../src/types/colmap';
import { captureSceneCenter, resetSession, waitForSceneProbe } from './splat-probe';

const gridX = { left: -2, right: 2, middle: 0 };

export async function openPagedViewer(page: Page, backend?: 'spark' | 'webgpu') {
  await page.addInitScript(keys => {
    // Render untracked points too, and don't cover the scene with the selected photograph.
    localStorage.setItem(keys.pointCloud, JSON.stringify({ version: 0, state: { minTrackLength: 0 } }));
    // Exercise gallery navigation, but don't decode and draw pages for intermediate poses.
    localStorage.setItem(keys.camera, JSON.stringify({
      version: 3, state: { showCameras: false, selectionColorMode: 'static', selectionColor: '#ff00ff', flyTransitionDuration: 0 },
    }));
  }, STORAGE_KEYS);
  await page.goto(`/?e2eProbe=1${backend ? `&splatBackend=${backend}` : ''}`);
  await waitForSceneProbe(page);
}

/** Each gallery pose isolates one grid. Only the middle grid exceeds the settled view budget. */
export async function dropGridScene(page: Page, source: JSHandle<File>, trackedId?: bigint) {
  const cameras = new Map<number, Camera>();
  const images = new Map<number, ColmapImage>();
  for (const [id, name, x] of [
    [1, 'left.png', gridX.left], [2, 'right.png', gridX.right], [3, 'partner.png', 2.125], [4, 'middle.png', gridX.middle],
  ] as const) {
    cameras.set(id, { cameraId: id, modelId: 1, width: 640, height: 480, params: [500, 500, 320, 240] });
    images.set(id, {
      imageId: id, cameraId: id, name, qvec: [1, 0, 0, 0], tvec: [-x, 0, 1],
      points2D: trackedId !== undefined && (id === 2 || id === 3)
        ? [{ xy: [320 + 500 * (gridX.right - x), 240], point3DId: trackedId }] : [],
    });
  }
  const files: Record<string, ArrayBuffer> = {
    'cameras.bin': writeCamerasBinary(cameras), 'images.bin': writeImagesBinary(images),
  };
  if (trackedId === undefined) files['points3D.bin'] = writePoints3DBinary(new Map());
  const size = await page.getByTestId('drop-zone').evaluate(async (zone, { source, files, names }) => {
    const transfer = new DataTransfer();
    for (const { name, bytes } of files) transfer.items.add(new File([new Uint8Array(bytes)], name));
    const photo = new OffscreenCanvas(640, 480);
    const context = photo.getContext('2d')!;
    context.fillStyle = '#777';
    context.fillRect(0, 0, photo.width, photo.height);
    const png = await photo.convertToBlob();
    for (const name of names) transfer.items.add(new File([png], name, { type: png.type }));
    transfer.items.add(source);
    zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    return source.size;
  }, {
    source, files: Object.entries(files).map(([name, buffer]) => ({ name, bytes: Array.from(new Uint8Array(buffer)) })),
    names: Array.from(images.values(), image => image.name),
  });
  await source.dispose();
  await expect(page.getByTestId('image-gallery')).toBeVisible({ timeout: 45_000 });
  return size;
}

export function viewerBudget(page: Page) {
  return page.evaluate(async () => {
    // Static imports run in Node, which has neither this viewer's device memory nor its touch capability.
    const path = '/src/paging/policy.ts';
    const { sceneBudget } = await import(path) as typeof PagingPolicy;
    return sceneBudget();
  });
}

export async function flyToGrid(page: Page, side: keyof typeof gridX) {
  await page.getByTestId('image-gallery').getByRole('img', { name: `${side}.png`, exact: true })
    .click({ button: 'right', timeout: 10_000 });
  // The initial overview can hit the same cap as the dense camera. The viewer only
  // publishes its shareable pose after the flight, not on intermediate frames.
  await expect.poll(() => page.evaluate(async () => {
    const path = '/src/store/stores/cameraStore.ts';
    const { useCameraStore } = await import(path) as typeof CameraStore;
    return useCameraStore.getState().currentViewState?.position;
  }), { timeout: 15_000 }).toEqual([expect.closeTo(gridX[side], 5), expect.closeTo(0, 5), expect.closeTo(-1, 5)]);
}

/** Count saturated pixels in the compositor output, not the worker's color column. */
export async function expectGridPixels(page: Page, side: keyof typeof gridX) {
  await expect.poll(async () => {
    const png = await captureSceneCenter(page);
    return page.evaluate(async ({ encoded, channel }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${encoded}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const primary = pixels[i + channel];
        if (primary > 150 && primary > Math.max(pixels[i + (channel + 1) % 3], pixels[i + (channel + 2) % 3]) + 55) count++;
      }
      return count;
    }, { encoded: png.toString('base64'), channel: { left: 0, right: 1, middle: 2 }[side] });
  }, { timeout: 30_000, message: `Expected the ${side} grid to fill the camera view` }).toBeGreaterThan(12_000);
}

export function pagedScratchFiles(page: Page) {
  const webkit = page.context().browser()?.browserType().name() === 'webkit';
  return page.evaluate(async ({ name, webkit }) => {
    const storage = navigator.storage;
    // The no-OPFS phone test shadows the method on the instance. Inspect the
    // real backing store even then; only WebKit may lack the API altogether.
    const getDirectory = storage?.getDirectory ?? globalThis.StorageManager?.prototype.getDirectory;
    if (webkit && getDirectory === undefined) return [];
    const root = await getDirectory.call(storage);
    const directory = await root.getDirectoryHandle(name) as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
    const remaining: string[] = [];
    for await (const file of directory.keys()) remaining.push(file);
    return remaining;
  }, { name: ARCHIVE_STORAGE_DIRECTORY, webkit });
}

export async function closePagedScene(
  page: Page, workerName: 'reconstruction.worker' | 'pagedSplat.worker', replace?: () => Promise<void>,
) {
  expect(page.workers().some(worker => worker.url().includes(workerName)), `${workerName} should own the live scene`).toBe(true);
  if (replace) await replace();
  else {
    await resetSession(page);
    await expect(page.getByTestId('drop-zone')).toBeVisible();
  }
  // Replacing just the splat keeps the pose worker. A reset must release both,
  // including any superseded workers still finishing an asynchronous disposal.
  await expect.poll(() => page.workers().map(worker => worker.url()).filter(url =>
    replace ? url.includes(workerName) : /(?:reconstruction|pagedSplat)\.worker/.test(url)
  ), { timeout: 30_000 }).toEqual([]);
  // Activated browser downloads intentionally retain their export-* backing files.
  await expect.poll(async () => (await pagedScratchFiles(page)).filter(file => !file.startsWith('export-')),
    { timeout: 10_000 }).toEqual([]);
}
