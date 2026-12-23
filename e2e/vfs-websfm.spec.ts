import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/test-fixtures';
import { dropDatasetFiles, type TestDatasetFileEntry } from './fixtures/load-test-data';
import { fixtureZip } from './fixtures/camera-dataset';

/**
 * Wrap a raw JPEG buffer in a valid APP1 EXIF segment carrying the given Orientation tag (0x0112).
 */
function injectExifOrientation(jpeg: Uint8Array, orientation: number): Uint8Array {
  // Verify SOI marker (FF D8).
  if (jpeg.length < 2 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
    throw new Error('Expected a valid JPEG buffer starting with SOI (FF D8).');
  }
  const app1PayloadLen = 6 + 8 + 2 + 12 + 4; // "Exif\0\0" + TIFF header + count + 1 IFD entry + next IFD
  const segment = new Uint8Array(2 + 2 + app1PayloadLen);
  const view = new DataView(segment.buffer);
  let p = 0;
  // APP1 marker
  segment[p++] = 0xff;
  segment[p++] = 0xe1;
  // Segment length (includes the 2 length bytes)
  view.setUint16(p, app1PayloadLen + 2, false);
  p += 2;
  // "Exif\0\0"
  segment[p++] = 0x45;
  segment[p++] = 0x78;
  segment[p++] = 0x69;
  segment[p++] = 0x66;
  segment[p++] = 0x00;
  segment[p++] = 0x00;
  // TIFF header (little-endian "II", magic 42, IFD0 offset 8)
  const tiffStart = p;
  segment[p++] = 0x49;
  segment[p++] = 0x49;
  view.setUint16(p, 42, true);
  p += 2;
  view.setUint32(p, 8, true);
  p += 4;
  // IFD0: 1 entry (Orientation tag 0x0112, SHORT=3, count=1, value=orientation)
  view.setUint16(tiffStart + 8, 1, true);
  view.setUint16(tiffStart + 10, 0x0112, true);
  view.setUint16(tiffStart + 12, 3, true);
  view.setUint32(tiffStart + 14, 1, true);
  view.setUint16(tiffStart + 18, orientation, true);
  view.setUint16(tiffStart + 20, 0, true);
  view.setUint32(tiffStart + 22, 0, true);

  const out = new Uint8Array(2 + segment.length + (jpeg.length - 2));
  out[0] = 0xff;
  out[1] = 0xd8;
  out.set(segment, 2);
  out.set(jpeg.subarray(2), 2 + segment.length);
  return out;
}

/**
 * Create a minimal uncompressed 8-bit RGB little-endian TIFF buffer (II*\0).
 */
function buildRgbTiff(width: number, height: number): Buffer {
  const pixelBytes = width * height * 3;
  // Header (8) + IFD count (2) + 8 entries (96) + next IFD (4) + BitsPerSample (6) = 116 bytes.
  const ifdOffset = 8;
  const numEntries = 8;
  const bitsPerSampleOffset = ifdOffset + 2 + numEntries * 12 + 4; // 110
  const stripOffset = bitsPerSampleOffset + 6; // 116
  const buf = Buffer.alloc(stripOffset + pixelBytes);

  // Little-endian TIFF header
  buf.write('II', 0, 'ascii');
  buf.writeUInt16LE(42, 2);
  buf.writeUInt32LE(ifdOffset, 4);

  let p = ifdOffset;
  buf.writeUInt16LE(numEntries, p);
  p += 2;
  const writeEntry = (tag: number, type: number, count: number, valueOrOffset: number) => {
    buf.writeUInt16LE(tag, p);
    buf.writeUInt16LE(type, p + 2);
    buf.writeUInt32LE(count, p + 4);
    buf.writeUInt32LE(valueOrOffset, p + 8);
    p += 12;
  };
  // Tags MUST be in ascending numerical order.
  writeEntry(256, 4, 1, width); // ImageWidth (LONG)
  writeEntry(257, 4, 1, height); // ImageLength (LONG)
  writeEntry(258, 3, 3, bitsPerSampleOffset); // BitsPerSample (3 x SHORT)
  writeEntry(259, 3, 1, 1); // Compression = 1 (None)
  writeEntry(262, 3, 1, 2); // PhotometricInterpretation = 2 (RGB)
  writeEntry(273, 4, 1, stripOffset); // StripOffsets
  writeEntry(277, 3, 1, 3); // SamplesPerPixel = 3
  writeEntry(279, 4, 1, pixelBytes); // StripByteCounts
  buf.writeUInt32LE(0, p); // Next IFD = 0

  buf.writeUInt16LE(8, bitsPerSampleOffset);
  buf.writeUInt16LE(8, bitsPerSampleOffset + 2);
  buf.writeUInt16LE(8, bitsPerSampleOffset + 4);

  let o = stripOffset;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      buf[o++] = Math.round((x / Math.max(1, width - 1)) * 255);
      buf[o++] = Math.round((y / Math.max(1, height - 1)) * 255);
      buf[o++] = (x + y) % 2 === 0 ? 220 : 40;
    }
  }
  return buf;
}

interface SyntheticView {
  relativePath: string;
  name: string;
  base64: string;
}

/**
 * Render perspective views of a rich, textured 3D scene (two angled textured planes +
 * foreground cubes/markers) with known pinhole intrinsics so real SIFT detection,
 * matching, RANSAC F, triangulation, and bundle adjustment succeed cleanly in-browser.
 */
async function renderSyntheticMultiViewScene(
  page: Page,
  cameraAnglesDeg: readonly number[],
  paths: readonly string[],
  exifRotateIndex: number | null = null,
): Promise<SyntheticView[]> {
  const rendered = await page.evaluate(({ angles, rotateIdx }) => {
    const W = 480;
    const H = 360;
    const f = 460;
    const cx = W / 2;
    const cy = H / 2;

    // Deterministic PRNG for repeatable high-contrast features.
    let seed = 0x12345678;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    // Build a dense 3D scene of textured quads (walls + protruding boxes) so parallax is strong.
    type Quad = {
      pts: [number, number, number][];
      color: string;
      texCanvas: HTMLCanvasElement;
    };

    const makeRichTexture = (paletteIdx: number): HTMLCanvasElement => {
      const tc = document.createElement('canvas');
      tc.width = 256;
      tc.height = 256;
      const tctx = tc.getContext('2d')!;
      const bgColors = ['#e8e2d5', '#d5e0e8', '#e8d8d5', '#d8e8d5', '#e4d5e8'];
      tctx.fillStyle = bgColors[paletteIdx % bgColors.length];
      tctx.fillRect(0, 0, 256, 256);

      // Strong checker/grid structure
      tctx.strokeStyle = 'rgba(20, 24, 32, 0.55)';
      tctx.lineWidth = 3;
      for (let g = 0; g <= 256; g += 32) {
        tctx.beginPath(); tctx.moveTo(g, 0); tctx.lineTo(g, 256); tctx.stroke();
        tctx.beginPath(); tctx.moveTo(0, g); tctx.lineTo(256, g); tctx.stroke();
      }

      // Unique high-contrast geometric features (circles, triangles, squares, crosses)
      const colors = ['#1b2a4a', '#b83227', '#1e6b4f', '#c97a16', '#5b2c6f', '#0d5f75', '#222222'];
      for (let i = 0; i < 160; i++) {
        const x = rand() * 236 + 10;
        const y = rand() * 236 + 10;
        const r = 3 + rand() * 11;
        tctx.fillStyle = colors[Math.floor(rand() * colors.length)];
        const shape = i % 4;
        if (shape === 0) {
          tctx.beginPath();
          tctx.arc(x, y, r, 0, Math.PI * 2);
          tctx.fill();
        } else if (shape === 1) {
          tctx.fillRect(x - r, y - r, r * 2, r * 2);
        } else if (shape === 2) {
          tctx.beginPath();
          tctx.moveTo(x, y - r * 1.2);
          tctx.lineTo(x + r, y + r);
          tctx.lineTo(x - r, y + r);
          tctx.closePath();
          tctx.fill();
        } else {
          tctx.strokeStyle = colors[Math.floor(rand() * colors.length)];
          tctx.lineWidth = 2.5;
          tctx.beginPath();
          tctx.moveTo(x - r, y - r); tctx.lineTo(x + r, y + r);
          tctx.moveTo(x + r, y - r); tctx.lineTo(x - r, y + r);
          tctx.stroke();
        }
      }
      return tc;
    };

    const quads: Quad[] = [
      // Back wall
      { pts: [[-1.6, -1.2, -0.6], [1.6, -1.2, -0.6], [1.6, 1.2, -0.6], [-1.6, 1.2, -0.6]], color: '#eee', texCanvas: makeRichTexture(0) },
      // Angled left wing
      { pts: [[-2.4, -1.2, 0.9], [-1.6, -1.2, -0.6], [-1.6, 1.2, -0.6], [-2.4, 1.2, 0.9]], color: '#ddd', texCanvas: makeRichTexture(1) },
      // Angled right wing
      { pts: [[1.6, -1.2, -0.6], [2.4, -1.2, 0.9], [2.4, 1.2, 0.9], [1.6, 1.2, -0.6]], color: '#ddd', texCanvas: makeRichTexture(2) },
      // Floor plane
      { pts: [[-2.0, -1.2, 1.2], [2.0, -1.2, 1.2], [1.6, -1.2, -0.6], [-1.6, -1.2, -0.6]], color: '#ccc', texCanvas: makeRichTexture(3) },
      // Foreground raised panel (strong depth parallax!)
      { pts: [[-0.55, -0.55, 0.55], [0.55, -0.55, 0.55], [0.55, 0.55, 0.55], [-0.55, 0.55, 0.55]], color: '#fff', texCanvas: makeRichTexture(4) },
    ];

    const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a: number[], b: number[]) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const norm = (a: number[]) => {
      const len = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / len, a[1] / len, a[2] / len];
    };

    const drawTexturedTri = (
      ctx: CanvasRenderingContext2D,
      tex: HTMLCanvasElement,
      x0: number, y0: number, u0: number, v0: number,
      x1: number, y1: number, u1: number, v1: number,
      x2: number, y2: number, u2: number, v2: number,
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.clip();

      const det = u0 * (v1 - v2) - v0 * (u1 - u2) + (u1 * v2 - u2 * v1);
      if (Math.abs(det) < 1e-6) { ctx.restore(); return; }
      const a = (x0 * (v1 - v2) - v0 * (x1 - x2) + (x1 * v2 - x2 * v1)) / det;
      const b = (y0 * (v1 - v2) - v0 * (y1 - y2) + (y1 * v2 - y2 * v1)) / det;
      const c = (u0 * (x1 - x2) - x0 * (u1 - u2) + (u1 * x2 - u2 * x1)) / det;
      const d = (u0 * (y1 - y2) - y0 * (u1 - u2) + (u1 * y2 - u2 * y1)) / det;
      const e = (u0 * (v1 * x2 - v2 * x1) - v0 * (u1 * x2 - u2 * x1) + (u1 * v2 - u2 * v1) * x0) / det;
      const fTr = (u0 * (v1 * y2 - v2 * y1) - v0 * (u1 * y2 - u2 * y1) + (u1 * v2 - u2 * v1) * y0) / det;
      ctx.transform(a, b, c, d, e, fTr);
      ctx.drawImage(tex, 0, 0);
      ctx.restore();
    };

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    const out: string[] = [];
    for (let idx = 0; idx < angles.length; idx++) {
      const deg = angles[idx];
      const rad = (deg * Math.PI) / 180;
      const radius = 3.2;
      const eye = [Math.sin(rad) * radius, 0.25 + (idx % 2 === 0 ? 0.12 : -0.12), Math.cos(rad) * radius];
      const target = [0, 0, 0.05];
      const forward = norm(sub(target, eye));
      const right = norm(cross(forward, [0, 1, 0]));
      const up = cross(right, forward);

      ctx.fillStyle = '#202630';
      ctx.fillRect(0, 0, W, H);

      const project = (pt: [number, number, number]): [number, number, number] => {
        const rel = sub(pt, eye);
        const xc = dot(rel, right);
        const yc = -dot(rel, up);
        const zc = dot(rel, forward);
        return [cx + (f * xc) / zc, cy + (f * yc) / zc, zc];
      };

      // Painter's sort back-to-front by average depth.
      const sorted = quads
        .map((q) => {
          const p = q.pts.map(project);
          const avgZ = p.reduce((acc, v) => acc + v[2], 0) / p.length;
          return { q, p, avgZ };
        })
        .sort((a, b) => b.avgZ - a.avgZ);

      for (const { q, p } of sorted) {
        if (p.some((v) => v[2] <= 0.1)) continue;
        // Subdivide each quad into a 6x6 grid to minimize affine-warp distortion.
        const N = 6;
        const tw = q.texCanvas.width;
        const th = q.texCanvas.height;
        const bilerp = (u: number, v: number): [number, number, number] => [
          (1 - u) * (1 - v) * q.pts[0][0] + u * (1 - v) * q.pts[1][0] + u * v * q.pts[2][0] + (1 - u) * v * q.pts[3][0],
          (1 - u) * (1 - v) * q.pts[0][1] + u * (1 - v) * q.pts[1][1] + u * v * q.pts[2][1] + (1 - u) * v * q.pts[3][1],
          (1 - u) * (1 - v) * q.pts[0][2] + u * (1 - v) * q.pts[1][2] + u * v * q.pts[2][2] + (1 - u) * v * q.pts[3][2],
        ];
        for (let gy = 0; gy < N; gy++) {
          for (let gx = 0; gx < N; gx++) {
            const u0 = gx / N, v0 = gy / N, u1 = (gx + 1) / N, v1 = (gy + 1) / N;
            const p00 = project(bilerp(u0, v0));
            const p10 = project(bilerp(u1, v0));
            const p11 = project(bilerp(u1, v1));
            const p01 = project(bilerp(u0, v1));
            drawTexturedTri(ctx, q.texCanvas,
              p00[0], p00[1], u0 * tw, v0 * th,
              p10[0], p10[1], u1 * tw, v0 * th,
              p11[0], p11[1], u1 * tw, v1 * th);
            drawTexturedTri(ctx, q.texCanvas,
              p00[0], p00[1], u0 * tw, v0 * th,
              p11[0], p11[1], u1 * tw, v1 * th,
              p01[0], p01[1], u0 * tw, v1 * th);
          }
        }
      }

      if (rotateIdx === idx) {
        // Rotate pixel content 90° CCW so EXIF Orientation=6 restores it upright.
        const rot = document.createElement('canvas');
        rot.width = H;
        rot.height = W;
        const rctx = rot.getContext('2d')!;
        rctx.translate(0, W);
        rctx.rotate(-Math.PI / 2);
        rctx.drawImage(canvas, 0, 0);
        out.push(rot.toDataURL('image/jpeg', 0.92).split(',')[1]);
      } else {
        out.push(canvas.toDataURL('image/jpeg', 0.92).split(',')[1]);
      }
    }
    return out;
  }, { angles: cameraAnglesDeg, rotateIdx: exifRotateIndex });

  return rendered.map((b64, idx) => {
    const rel = paths[idx];
    const name = rel.split('/').pop()!;
    let base64 = b64;
    if (exifRotateIndex === idx) {
      const raw = Uint8Array.from(Buffer.from(b64, 'base64'));
      base64 = Buffer.from(injectExifOrientation(raw, 6)).toString('base64');
    }
    return { relativePath: rel, name, base64 };
  });
}

async function readSceneSnapshot(page: Page) {
  return page.evaluate(async () => {
    const storePath = '/src/store/reconstructionStore.ts';
    const transformPath = '/src/store/stores/transformStore.ts';
    const { useReconstructionStore } = await import(storePath) as typeof import('../src/store/reconstructionStore');
    const { useTransformStore } = await import(transformPath) as typeof import('../src/store/stores/transformStore');
    const s = useReconstructionStore.getState();
    const entries = s.mediaLayer ? [...s.mediaLayer.entries.values()] : [];
    return {
      hasReconstruction: s.reconstruction !== null,
      cameraCount: s.reconstruction?.cameras.size ?? 0,
      imageCount: s.reconstruction?.images.size ?? 0,
      pointCount: s.wasmReconstruction?.pointCount ?? s.reconstruction?.points3D?.size ?? 0,
      sparseOrigin: s.sparseLayer?.origin ?? null,
      hasSfmSession: s.sfmSessionLayer !== null,
      sfmExtendable: s.sfmSessionLayer?.extendable ?? false,
      sfmUuidCount: s.sfmSessionLayer?.uuidToPath.size ?? 0,
      sfmBaseCamCount: (s.sfmSessionLayer?.baseSnapshot as { cameras?: unknown[] } | null)?.cameras?.length ?? 0,
      mediaCount: entries.length,
      mediaPaths: entries.map((e) => e.path),
      bakedEntries: entries
        .filter((e) => Boolean(e.effectivePath))
        .map((e) => ({ path: e.path, effectivePath: e.effectivePath, orientation: e.orientation })),
      deletedCount: entries.filter((e) => Boolean(e.deleted)).length,
      registeredCount: entries.filter((e) => e.registrationStatus === 'registered').length,
      unregisteredCount: entries.filter((e) => e.registrationStatus === 'unregistered').length,
      unposedCount: entries.filter((e) => e.registrationStatus === 'unposed').length,
      translationX: useTransformStore.getState().transform.translationX,
      error: s.error,
    };
  });
}

test.describe('VFS & in-browser WebSfM', () => {
  test('reconstructs local nested photo folder with repeated basenames and EXIF orientation=6, enables 3DGS & export, then prompts Add, extends, and prunes deletions', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/');

    const basePaths = [
      'cam0/view.jpg',
      'cam1/view.jpg',
      'rig/view_02.jpg',
      'rig/view_03.jpg',
      'rig/view_04.jpg',
      'rig/view_05.jpg',
    ];
    const baseViews = await renderSyntheticMultiViewScene(
      page,
      [-28, -17, -6, 6, 17, 28],
      basePaths,
      1, // cam1/view.jpg rotated 90° CCW with EXIF Orientation=6
    );

    await dropDatasetFiles(page, baseViews);

    const overlay = page.getByTestId('unposed-media-overlay');
    await expect(overlay).toBeVisible({ timeout: 30_000 });
    await expect(overlay).toContainText('6 photos ready');

    // Distinct nested paths survive without basename collision and NO fake reconstruction is synthesized.
    const unposedState = await readSceneSnapshot(page);
    expect(unposedState.hasReconstruction).toBe(false);
    expect(unposedState.mediaCount).toBe(6);
    expect(unposedState.mediaPaths).toContain('cam0/view.jpg');
    expect(unposedState.mediaPaths).toContain('cam1/view.jpg');

    const gallery = page.getByTestId('image-gallery');
    await expect(gallery).toBeVisible();
    await expect(gallery).toContainText('cam0/view.jpg');
    await expect(gallery).toContainText('cam1/view.jpg');

    // Start real in-browser WebSfM sparse reconstruction from the unposed CTA.
    await page.getByTestId('unposed-reconstruct-btn').click();

    await expect.poll(async () => {
      const snap = await readSceneSnapshot(page);
      return { done: snap.hasReconstruction && snap.hasSfmSession, error: snap.error };
    }, { timeout: 120_000, intervals: [500, 1000] }).toMatchObject({ done: true, error: null });

    const solved = await readSceneSnapshot(page);
    expect(solved.sparseOrigin).toBe('websfm');
    expect(solved.cameraCount).toBeGreaterThanOrEqual(1);
    expect(solved.imageCount).toBeGreaterThanOrEqual(2);
    expect(solved.pointCount).toBeGreaterThan(0);

    // EXIF orientation-6 copy should have been baked upright into media/oriented/.
    expect(solved.bakedEntries.length).toBeGreaterThanOrEqual(1);
    const bakedCam1 = solved.bakedEntries.find((e) => e.path === 'cam1/view.jpg');
    expect(bakedCam1?.effectivePath).toMatch(/^media\/oriented\//);
    expect(bakedCam1?.orientation).toBe(1);

    // Unified Reconstruct & 3DGS button and Export button are visible & enabled after SfM commit.
    await expect(page.getByRole('button', { name: 'Reconstruct & 3DGS' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reconstruct & 3DGS' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Export' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled();

    // --- Smart Drop-onto-Open-Scene: Add extra photos ---
    const extraViews = await renderSyntheticMultiViewScene(
      page,
      [-22, 22],
      ['extra/extra_0.jpg', 'extra/extra_1.jpg'],
      null,
    );
    await dropDatasetFiles(page, extraViews);

    const routingDialog = page.getByTestId('drop-routing-dialog');
    await expect(routingDialog).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('drop-routing-add-btn')).toBeVisible();
    await expect(page.getByTestId('drop-routing-replace-btn')).toBeVisible();
    await page.getByTestId('drop-routing-add-btn').click();
    await expect(routingDialog).toHaveCount(0);

    await expect.poll(async () => (await readSceneSnapshot(page)).mediaCount).toBe(8);
    const afterAdd = await readSceneSnapshot(page);
    expect(afterAdd.hasReconstruction).toBe(true);
    expect(afterAdd.imageCount).toBe(solved.imageCount);
    await expect(page.getByTestId('registration-badge').first()).toBeVisible();

    // --- Incremental Extend (seedFromModel) preserves transform ---
    await page.evaluate(async () => {
      const tp = '/src/store/stores/transformStore.ts';
      const { useTransformStore } = await import(tp) as typeof import('../src/store/stores/transformStore');
      useTransformStore.getState().setTransform({ translationX: 1.5 });
    });

    const reconstructButton = page.getByRole('button', { name: 'Reconstruct & 3DGS' });
    await reconstructButton.click();
    await page.getByRole('tab', { name: 'SfM & Poses' }).click();
    const extendButton = page.getByRole('button', { name: /Extend model/i });
    await expect(extendButton).toBeVisible({ timeout: 10_000 });
    await extendButton.click();

    await expect.poll(async () => {
      const snap = await readSceneSnapshot(page);
      return snap.unposedCount === 0 && !snap.error;
    }, { timeout: 120_000, intervals: [500, 1000] }).toBe(true);

    const afterExtend = await readSceneSnapshot(page);
    expect(afterExtend.translationX).toBe(1.5);
    expect(afterExtend.imageCount).toBeGreaterThanOrEqual(solved.imageCount);

    // --- Deletion pruning removes deleted image UUID from sfmSessionLayer ---
    const beforeDelete = await readSceneSnapshot(page);
    await page.evaluate(async () => {
      const rp = '/src/store/reconstructionStore.ts';
      const dp = '/src/store/stores/deletionStore.ts';
      const ap = '/src/store/actions/deletionActions.ts';
      const { useReconstructionStore } = await import(rp) as typeof import('../src/store/reconstructionStore');
      const { useDeletionStore } = await import(dp) as typeof import('../src/store/stores/deletionStore');
      const { applyDeletionsToData } = await import(ap) as typeof import('../src/store/actions/deletionActions');
      const firstId = [...useReconstructionStore.getState().reconstruction!.images.keys()][0];
      useDeletionStore.getState().markForDeletion(firstId);
      await applyDeletionsToData();
    });

    await expect.poll(async () => (await readSceneSnapshot(page)).deletedCount).toBeGreaterThanOrEqual(1);
    const afterDelete = await readSceneSnapshot(page);
    expect(afterDelete.sfmUuidCount).toBeLessThan(beforeDelete.sfmUuidCount);
    expect(afterDelete.sfmBaseCamCount).toBeLessThan(beforeDelete.sfmBaseCamCount);
  });

  test('loads image-only ZIP archive and decodes RGB TIFF via lazy imagecodec_bg.wasm', async ({ page }) => {
    await page.goto('/');

    const pngBase64 = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#2c7bb6';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#fdae61';
      ctx.fillRect(4, 4, 8, 8);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    const tiffBase64 = buildRgbTiff(16, 16).toString('base64');

    const zipBytes = fixtureZip([
      { relativePath: 'photos/sample.png', name: 'sample.png', base64: pngBase64 },
      { relativePath: 'photos/sample.tif', name: 'sample.tif', base64: tiffBase64 },
    ]);

    await dropDatasetFiles(page, [
      { relativePath: 'photos.zip', name: 'photos.zip', base64: zipBytes.toString('base64') },
    ]);

    const overlay = page.getByTestId('unposed-media-overlay');
    await expect(overlay).toBeVisible({ timeout: 30_000 });
    await expect(overlay).toContainText('2 photos ready');

    const snap = await readSceneSnapshot(page);
    expect(snap.hasReconstruction).toBe(false);
    expect(snap.mediaCount).toBe(2);

    const tiffImg = page.getByAltText(/sample\.tif/);
    await expect(tiffImg).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => tiffImg.evaluate((el) => {
      const img = el as HTMLImageElement;
      return img.complete ? { w: img.naturalWidth, h: img.naturalHeight } : null;
    }), { timeout: 30_000 }).toEqual({ w: expect.any(Number), h: expect.any(Number) });

    const dims = await tiffImg.evaluate((el) => {
      const img = el as HTMLImageElement;
      return { w: img.naturalWidth, h: img.naturalHeight };
    });
    expect(dims.w).toBeGreaterThan(0);
    expect(dims.h).toBeGreaterThan(0);
  });

  test('opens mixed photo + raw video folder non-blockingly and opens VideoExtractModal from chip', async ({ page }) => {
    await page.goto('/');

    const pngBase64 = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(0, 0, 16, 16);
      return canvas.toDataURL('image/png').split(',')[1];
    });

    const entries: TestDatasetFileEntry[] = [
      { relativePath: 'mixed/a.png', name: 'a.png', base64: pngBase64 },
      { relativePath: 'mixed/b.png', name: 'b.png', base64: pngBase64 },
      { relativePath: 'mixed/clip.mp4', name: 'clip.mp4', base64: Buffer.from('not-a-real-mp4').toString('base64') },
    ];

    await dropDatasetFiles(page, entries);

    // Photos open immediately without blocking on a modal.
    const overlay = page.getByTestId('unposed-media-overlay');
    await expect(overlay).toBeVisible({ timeout: 30_000 });
    await expect(overlay).toContainText('2 photos ready');
    await expect(page.getByTestId('video-extract-modal')).toHaveCount(0);

    const extractChip = page.getByTestId('pending-video-extract-btn');
    await expect(extractChip).toBeVisible();
    await expect(extractChip).toContainText('clip.mp4');

    await extractChip.click();
    const modal = page.getByTestId('video-extract-modal');
    await expect(modal).toBeVisible({ timeout: 15_000 });
    await modal.getByRole('button', { name: /Close|Cancel/i }).first().click();
    await expect(modal).toHaveCount(0);
  });
});
