import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/test-fixtures';
import { writeCamerasBinary, writeImagesBinary } from '../src/parsers/colmapBinaryWriters';
import { MAX_IMAGE_PLANE_TEXTURES } from '../src/components/viewer3d/cameraFrustumConstants';
import type * as CameraStoreModule from '../src/store/stores/cameraStore';
import { STORAGE_KEYS } from '../src/store/core/migration';
import type { Image as ColmapImage } from '../src/types/colmap';

interface PlaneProbe {
  getImageIds(): number[];
  getFrustumPlaneDebug(): {
    planes: { imageId: number; isSelectedPlane: boolean; hasTexture: boolean; textureImageWidth: number; textureSample: { ok: boolean } | null }[];
    cacheStats: { retention: { pinnedBitmapBytes: number; pinnedTextureBytes: number }; bitmaps: number };
  };
  getSceneObjectTarget(name: 'camera-frustum-plane'): { x: number; y: number; imageId: number } | null;
  clearSelectedImage(): void;
  setCameraDisplayMode(mode: 'imageplane' | 'frustum'): void;
  waitForRenderFrames(count: number): Promise<void>;
}
type ProbeWindow = Window & { __COLMAP_WEBVIEW_E2E__?: PlaneProbe };

async function lookAtGrid(page: Page, x: number) {
  await page.evaluate(async center => {
    // This runs in the Vite browser, not the Playwright process that owns the fixture.
    const path = '/src/store/stores/cameraStore.ts';
    const { useCameraStore } = await import(path) as typeof CameraStoreModule;
    const camera = useCameraStore.getState();
    camera.setCameraScaleFactor('1');
    camera.setCameraScale(0.36);
    camera.setCameraFov(60);
    camera.setFlyTransitionDuration(0);
    camera.flyToState({ position: [center, 0, -7], quaternion: [0, 1, 0, 0], target: [center, 0, 0], distance: 7 });
    await (window as ProbeWindow).__COLMAP_WEBVIEW_E2E__!.waitForRenderFrames(3);
  }, x);
}

async function snapshot(page: Page) {
  return page.evaluate(() => (window as ProbeWindow).__COLMAP_WEBVIEW_E2E__!.getFrustumPlaneDebug());
}

test('image planes bound real photo requests, render previews and keep distant cameras selectable across views', async ({ page, baseURL, scene3d }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (['warning', 'error'].includes(message.type()) && /detached|disposed|tex(?:ture|Image|SubImage)|shader error/i.test(message.text())) errors.push(message.text());
  });
  const base = new URL('/plane-fixture/', baseURL).href;
  const cameras = Buffer.from(writeCamerasBinary(new Map([[1, { cameraId: 1, modelId: 1, width: 256, height: 256, params: [256, 256, 128, 128] }]])));
  const images = new Map<number, ColmapImage>();
  for (let i = 0; i < 200; i++) {
    const x = (i >= 100 ? 32 : 0) + ((i % 10) - 4.5) * 0.48;
    const y = (Math.floor(i / 10) % 10 - 4.5) * 0.48;
    images.set(i + 1, { imageId: i + 1, cameraId: 1, qvec: [1, 0, 0, 0], tvec: [-x, -y, 0], name: `${i + 1}.png`, points2D: [] });
  }
  const poses = Buffer.from(writeImagesBinary(images));
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#f31c9b';
    context.fillRect(0, 0, 256, 256);
    return canvas.toDataURL().split(',')[1];
  }), 'base64');
  const requests = new Set<number>();
  await page.route('**/plane-fixture/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/manifest.json')) return route.fulfill({ json: {
      version: 1, name: 'Plane grids', baseUrl: base, files: { cameras: 'cameras.bin', images: 'images.bin' }, imagesPath: 'images/',
    } });
    if (path.endsWith('/cameras.bin')) return route.fulfill({ body: cameras });
    if (path.endsWith('/images.bin')) return route.fulfill({ body: poses });
    const id = path.match(/\/images\/(\d+)\.png$/);
    if (!id) return route.fulfill({ status: 404 });
    requests.add(Number(id[1]));
    return route.fulfill({ body: png, contentType: 'image/png' });
  });
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({ version: 3, state: {
    cameraDisplayMode: 'frustum', selectionColorMode: 'static', frustumColorMode: 'single', frustumSingleColor: '#00ff00',
    autoFovEnabled: false, pointerLock: false, flyTransitionDuration: 0,
  } })), STORAGE_KEYS.camera);
  // Embed mode omits the gallery: these requests belong solely to the 3D viewer.
  await page.goto(`/?e2eProbe=1&embed=1&url=${encodeURIComponent(`${base}manifest.json`)}`);
  await page.waitForFunction(() => (window as ProbeWindow).__COLMAP_WEBVIEW_E2E__?.getImageIds().length === 200);
  await scene3d.waitForCanvasReady();
  await lookAtGrid(page, 0);
  await page.evaluate(() => (window as ProbeWindow).__COLMAP_WEBVIEW_E2E__!.setCameraDisplayMode('imageplane'));
  await expect.poll(async () => (await snapshot(page)).planes.filter(p => p.hasTexture && p.textureSample?.ok).length,
    { timeout: 15000 }).toBe(MAX_IMAGE_PLANE_TEXTURES);
  const first = await snapshot(page);
  expect(first.planes).toHaveLength(MAX_IMAGE_PLANE_TEXTURES);
  expect(first.cacheStats.retention.pinnedBitmapBytes).toBe(MAX_IMAGE_PLANE_TEXTURES * 128 * 128 * 4);
  expect(requests.size).toBe(MAX_IMAGE_PLANE_TEXTURES);
  expect([...requests].every(id => id <= 100)).toBe(true);
  const target = await page.evaluate(() => (window as ProbeWindow).__COLMAP_WEBVIEW_E2E__!.getSceneObjectTarget('camera-frustum-plane'));
  expect(target).not.toBeNull();
  expect(requests.has(target!.imageId)).toBe(false);

  const screenshot = await scene3d.canvas.screenshot({ path: testInfo.outputPath('image-plane-overview.png') });
  const pixels = await page.evaluate(async encoded => {
    const image = new Image();
    image.src = `data:image/png;base64,${encoded}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let pink = 0, green = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i] > 200 && rgba[i + 1] < 70 && rgba[i + 2] > 110) pink++;
      if (rgba[i + 1] > rgba[i] + 25 && rgba[i + 1] > rgba[i + 2] + 25) green++;
    }
    return { pink, green };
  }, screenshot.toString('base64'));
  expect(pixels.pink).toBeGreaterThan(10000);
  expect(pixels.green).toBeGreaterThan(5000);

  await page.mouse.click(target!.x, target!.y);
  await page.mouse.move(1, 1);
  await expect.poll(async () => (await snapshot(page)).planes.find(p => p.isSelectedPlane && p.imageId === target!.imageId)?.textureImageWidth).toBe(256);
  await lookAtGrid(page, 32);
  await expect.poll(async () => (await snapshot(page)).planes.filter(p => p.imageId > 100 && p.hasTexture).length,
    { timeout: 15000 }).toBe(MAX_IMAGE_PLANE_TEXTURES - 1);
  const second = await snapshot(page);
  expect(second.planes).toHaveLength(MAX_IMAGE_PLANE_TEXTURES);
  expect(second.planes.find(p => p.isSelectedPlane)).toMatchObject({ imageId: target!.imageId, textureImageWidth: 256 });
  expect([...requests].filter(id => id > 100)).toHaveLength(MAX_IMAGE_PLANE_TEXTURES - 1);
  await scene3d.canvas.screenshot({ path: testInfo.outputPath('image-plane-navigated.png') });
  await page.evaluate(() => {
    const api = (window as ProbeWindow).__COLMAP_WEBVIEW_E2E__!;
    api.clearSelectedImage();
    api.setCameraDisplayMode('frustum');
  });
  await expect.poll(async () => (await snapshot(page)).cacheStats.retention.pinnedTextureBytes).toBe(0);
  expect((await snapshot(page)).planes).toHaveLength(0);
  expect(errors).toEqual([]);
});
