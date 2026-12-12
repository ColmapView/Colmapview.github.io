import { expect, test, type Page } from '@playwright/test';
import { zipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { ARCHIVE_STORAGE_DIRECTORY } from '../src/archive/temporaryStorage';
import type * as GaussianDecoder from '../src/splat/gaussianCloudDecode';
import type * as Paging from '../src/splat/pagedSplat';
import { SOG_FIXTURE } from './fixtures/splat-probe';

// Two RGBA pixels per lossless VP8L, encoded with libwebp -lossless 1.
// In particular SH0 is (17,94,183,17), (191,102,3,170): premultiplying the
// colour channels, even temporarily in a canvas, destroys the stored indices.
function sogV1() {
  const meta = {
    means: { shape: [2, 3], dtype: 'float32', files: ['means_l.webp', 'means_u.webp'],
      mins: [-Math.log(5), -Math.log(1.25), 0], maxs: [Math.log(5), Math.log(1.25), Math.log(1.5)] },
    scales: { shape: [2, 3], dtype: 'float32', files: ['scales.webp'], mins: [-7, -7, -7], maxs: [-4, -4, -4] },
    quats: { shape: [2, 4], dtype: 'uint8', encoding: 'quaternion_packed', files: ['quats.webp'] },
    sh0: { shape: [2, 1, 4], dtype: 'float32', files: ['sh0.webp'],
      mins: [-1, -1, -1, -3], maxs: [127 / 128, 127 / 128, 127 / 128, 3] },
  };
  return zipSync({
    'meta.json': Buffer.from(JSON.stringify(meta)),
    'means_l.webp': Buffer.from('UklGRiAAAABXRUJQVlA4TBMAAAAvAQAAAA8w//O///MfPKhARP8DAA==', 'base64'),
    'means_u.webp': Buffer.from('UklGRiAAAABXRUJQVlA4TBMAAAAvAQAAAA8w//M///MfeKhARP8DAA==', 'base64'),
    'scales.webp': Buffer.from('UklGRiAAAABXRUJQVlA4TBQAAAAvAQAAAA/Qqvm/6ur8B4cKRPQ/AA==', 'base64'),
    'quats.webp': Buffer.from('UklGRigAAABXRUJQVlA4TBwAAAAvAQAAEA+wfwf8P+A/mbRN2/l3vCNyDxWI6H8A', 'base64'),
    'sh0.webp': Buffer.from('UklGRigAAABXRUJQVlA4TBwAAAAvAQAAEA9wM/xL/RJk22y7v80Bf6YaboeM6H8A', 'base64'),
  }, { level: 6, mtime: new Date(2000, 0, 1) });
}

// NGSP v3, SH1, 12 fractional bits. A 256² grid between two isolated splats
// puts opposite views at opposite ends of every streamed attribute column.
function spzV3() {
  const count = 256 * 256 + 2;
  const alpha = 16 + 9 * count, rgb = alpha + count, scale = rgb + 3 * count;
  const rotation = scale + 3 * count, sh = rotation + 4 * count;
  const data = Buffer.alloc(sh + 9 * count);
  data.write('NGSP');
  data.writeUInt32LE(3, 4);
  data.writeUInt32LE(count, 8);
  data.set([1, 12], 12);
  for (let i = 0; i < count; i++) {
    const grid = i - 1, side = i === 0 ? -1 : i === count - 1 ? 1 : 0;
    data.writeIntLE(side ? side * 16384 : ((grid & 255) - 128) * 16, 16 + i * 9, 3);
    data.writeIntLE(side ? side * 1024 : ((grid >> 8) - 128) * 16, 19 + i * 9, 3);
    data.writeIntLE(2048, 22 + i * 9, 3);
  }
  data.fill(85, alpha, rgb);
  data[rgb - 1] = 170;
  data.fill(Buffer.from([51, 102, 153]), rgb, scale);
  data.set([153, 102, 51], scale - 3);
  data.fill(Buffer.from([80, 64, 96]), scale, rotation);
  data.fill(Buffer.from([0, 0, 0, 192]), rotation, sh); // largest component W
  data.writeUInt32LE(0, sh - 4); // largest component X
  data.fill(Buffer.from([0, 32, 64, 96, 128, 160, 192, 224, 248]), sh);
  data.set([248, 224, 192, 160, 128, 96, 64, 32, 0], data.length - 9);
  return gzipSync(data);
}

// Invoke the real paging worker directly so that tiny, unpadded bundles take
// the same path as large files. Decode its PLY pages with the viewer's loader.
async function queryViews(page: Page, name: string, bytes: Uint8Array,
  views = { left: -4, right: 4, zoom: 1, limit: 2 }) {
  await page.goto('/');
  const closed = page.waitForEvent('worker', worker => worker.url().includes('pagedSplat.worker'))
    .then(worker => worker.waitForEvent('close'));
  const [result] = await Promise.all([page.evaluate(async ({ name, base64, views }) => {
    // Static imports run in Node; these modules must execute inside the Vite page.
    const sourcePath = '/src/splat/pagedSplat.ts', decodePath = '/src/splat/gaussianCloudDecode.ts';
    const { PagedSplatSource }: typeof Paging = await import(/* @vite-ignore */ sourcePath);
    const { decodeGaussianCloudBuffer }: typeof GaussianDecoder = await import(/* @vite-ignore */ decodePath);
    const file = new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], name);
    let preview: File | null = null;
    const source = new PagedSplatSource(file, page => { preview = page; });
    const { zoom, limit } = views;
    const clip = (x: number) => [zoom, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -zoom * x, 0, 0, 1];
    async function sample(page: File | null, side: 'left' | 'right') {
      if (!page) throw new Error(`Missing ${side} Gaussian page`);
      const cloud = decodeGaussianCloudBuffer('ply', await page.arrayBuffer());
      // Spatial query order is not an attribute of the file. Pick the extreme
      // center in each view, not the first row returned by the index.
      let row = 0;
      for (let i = 1; i < cloud.count; i++) {
        const dx = cloud.positions[3 * i] - cloud.positions[3 * row];
        if (side === 'left' ? dx < 0 : dx > 0) row = i;
      }
      const values = (channel: Float32Array, n: number) => Array.from(channel.subarray(row * n, (row + 1) * n));
      return {
        count: cloud.count, position: values(cloud.positions, 3), scales: values(cloud.scales, 3),
        rotation: values(cloud.rotations, 4), opacity: cloud.opacities[row], sh0: values(cloud.sh0, 3),
        shDegree: cloud.shDegree, shN: cloud.shN && values(cloud.shN, cloud.shN.length / cloud.count),
      };
    }
    try {
      const left = await sample(await source.read(clip(views.left), limit), 'left');
      const right = await sample(await source.read(clip(views.right), limit), 'right');
      const center = await source.read(clip(0), limit);
      const centerCount = center ? decodeGaussianCloudBuffer('ply', await center.arrayBuffer()).count : 0;
      return { preview: await sample(preview, 'left'), left, right, centerCount,
        empty: await source.read(clip(10), limit) === null };
    } finally { source.dispose(); }
  }, { name, base64: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64'), views }), closed]);
  expect(result.empty).toBe(true);
  // The worker closes only after releasing its OPFS scratch files.
  const remaining = await page.evaluate(async directoryName => {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle(directoryName) as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
    const names: string[] = [];
    for await (const name of directory.keys()) names.push(name);
    return names;
  }, ARCHIVE_STORAGE_DIRECTORY);
  expect(remaining).toEqual([]);
  return result;
}

const near = (...values: number[]) => values.map(value => expect.closeTo(value, 6));

test('WebCodecs preserves SOG v1 colour and quaternion bytes under nonopaque alpha', async ({ page }) => {
  const { preview, left, right, centerCount } = await queryViews(page, 'ranges.sog', sogV1());
  expect(preview).toEqual(left);
  expect(centerCount).toBe(0);
  const q = Math.SQRT1_2 / 255, largest = Math.sqrt(1 - 3 * q * q);
  expect(left).toMatchObject({
    count: 1, position: near(-4, -0.25, Math.expm1(Math.log(1.5) / 257)),
    scales: near(Math.exp(-7), Math.exp(-6), Math.exp(-5)), rotation: near(largest, q, -q, q),
    shDegree: 0, sh0: near(-111 / 128, -34 / 128, 55 / 128),
  });
  expect(left.opacity).toBeCloseTo(1 / (1 + Math.exp(2.6)), 6);
  expect(right).toMatchObject({
    count: 1, position: near(4, 0.25, Math.expm1(Math.log(1.5) * 256 / 257)),
    rotation: near(-q, q, -q, largest), sh0: near(63 / 128, -26 / 128, -125 / 128),
  });
  expect(right.opacity).toBeCloseTo(1 / (1 + Math.exp(-1)), 6);
});

test('WebCodecs pages the reference PlayCanvas SOG v2 with SH palette labels intact', async ({ page }) => {
  const { left, right, centerCount } = await queryViews(page, 'torus.sog', readFileSync(SOG_FIXTURE),
    { left: 0.1, right: 0.2, zoom: 100, limit: 2000 });
  expect(centerCount).toBe(0);
  expect(left.count).toBeLessThan(2000);
  expect(right.count).toBeLessThan(2000);
  // Independently decoded from the fixture's VP8L pixels and codebooks:
  // the torus's X extrema are rows 667 and 1329, labels 32 and 966 (198 + 3*256).
  expect(left.position).toEqual(near(0.09806226, 0.00008378, -0.00122045));
  expect(left.sh0).toEqual(near(-1.59386194, 0.00419682, -0.16226353));
  expect(left.opacity).toBeCloseTo(242 / 255, 6);
  expect(right.position).toEqual(near(0.20191061, -0.00281317, 0.00056351));
  expect(right.shDegree).toBe(1);
  expect(right.shN).toEqual(near(-0.08186493, 0.06485921, 0.04881196, -0.09278441, 0.00136260,
    -0.03697492, -0.02956109, -0.08106177, 0.02892702));
});

test('streamed NGSP v3 pages retain the first and last rows across all attribute columns', async ({ page }) => {
  const { preview, left, right, centerCount } = await queryViews(page, 'grid.spz', spzV3());
  expect(preview).toEqual(left);
  expect(centerCount).toBe(2); // bounded view of the dense grid
  expect(left).toMatchObject({
    count: 1, position: [-4, -0.25, 0.5], scales: near(Math.exp(-5), Math.exp(-6), Math.exp(-4)),
    rotation: [1, 0, 0, 0], sh0: near(-2, -2 / 3, 2 / 3), shDegree: 1,
    shN: [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 0.9375],
  });
  expect(left.opacity).toBeCloseTo(1 / 3, 6);
  expect(right).toMatchObject({
    count: 1, position: [4, 0.25, 0.5], rotation: [0, 1, 0, 0], sh0: near(2 / 3, -2 / 3, -2),
    shN: [0.9375, 0.75, 0.5, 0.25, 0, -0.25, -0.5, -0.75, -1],
  });
  expect(right.opacity).toBeCloseTo(2 / 3, 6);
});
