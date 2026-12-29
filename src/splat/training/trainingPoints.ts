import { yieldToMain } from '../../dataset/importers/yieldToMain';
import { hasMobileSceneBudget } from '../../paging/policy';
import { previewOrdinal } from '../../paging/previewOrdinal';
import type { Reconstruction } from '../../types/colmap';
import { cameraCenterFromPacked3x4 } from '../../utils/poseMath';
import type { ReconstructionPointSource } from '../../reconstruction/reconstructionProtocol';
import { modelMaxGaussians } from './photoBudget';
import type { TrainingData } from './types';

const MAX_SEEDS = 160_000;
const BACKGROUND_SHELL_COUNT = 3072;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** The scene-wide snapshot is already stratified for paged models. Its colors
 * are sRGB, unlike the linear, frustum-dependent pointView display buffers. */
export async function trainingSeeds(
  scene: Reconstruction, source: ReconstructionPointSource | null, signal: AbortSignal,
): Promise<Float32Array> {
  signal.throwIfAborted();
  const columns = source?.hasPoints() ? source : null;
  const total = columns?.pointCount ?? scene.points3D?.size ?? 0;
  if (!total) throw new Error('Training needs sparse 3D points. Load points3D.bin or points3D.txt with the registered photos.');
  const count = Math.min(hasMobileSceneBudget() ? 80_000 : MAX_SEEDS, total);
  const seeds = new Float32Array(6 * count);
  if (columns) {
    // Never hold WASM views across an await: memory growth may detach them.
    const positions = columns.getPositions(), colors = columns.getColors();
    if (!positions || !colors) throw new Error('The sparse point buffers are unavailable. Reload the reconstruction.');
    for (let row = 0; row < count; row++) {
      const src = previewOrdinal(row, total, count) * 3, dst = row * 6;
      seeds[dst] = positions[src]; seeds[dst + 1] = positions[src + 1]; seeds[dst + 2] = positions[src + 2];
      seeds[dst + 3] = colors[src]; seeds[dst + 4] = colors[src + 1]; seeds[dst + 5] = colors[src + 2];
    }
  } else {
    let index = 0, row = 0, next = 0;
    for (const point of scene.points3D!.values()) {
      if (index === next) {
        const dst = row * 6;
        seeds.set(point.xyz, dst);
        seeds[dst + 3] = point.rgb[0] / 255;
        seeds[dst + 4] = point.rgb[1] / 255;
        seeds[dst + 5] = point.rgb[2] / 255;
        if (++row === count) break;
        next = previewOrdinal(row, total, count);
      }
      if (++index % 32768 === 0) {
        await yieldToMain();
        signal.throwIfAborted();
      }
    }
  }
  for (let k = 0; k < seeds.length; k += 6) {
    for (let c = 0; c < 3; c++) {
      const rgb = seeds[k + c + 3];
      if (!Number.isFinite(seeds[k + c]) || !(rgb >= 0 && rgb <= 1)) {
        throw new Error('Invalid sparse point coordinates or color. Check the loaded point cloud.');
      }
    }
  }
  return seeds;
}

/** Optical center -R^T t from COLMAP's three packed world-to-camera rows. */
export function cameraCenter(m: Float32Array): [number, number, number] {
  return cameraCenterFromPacked3x4(m);
}

type CameraPose = { camera: Float32Array; center?: [number, number, number] };

/** Robust optical-center centroid: per-axis median for >= 8 views, mean otherwise. */
export function trainingSceneCenter(views: readonly CameraPose[]): [number, number, number] {
  if (!views.length) return [0, 0, 0];
  const centers = views.map(({ camera, center }) => center ?? cameraCenter(camera));
  if (centers.length >= 8) {
    const xs = new Float64Array(centers.length);
    const ys = new Float64Array(centers.length);
    const zs = new Float64Array(centers.length);
    for (let i = 0; i < centers.length; i++) {
      xs[i] = centers[i][0];
      ys[i] = centers[i][1];
      zs[i] = centers[i][2];
    }
    xs.sort();
    ys.sort();
    zs.sort();
    const mid = centers.length >> 1;
    const pickMedian = (arr: Float64Array) =>
      (arr.length & 1) ? arr[mid] : 0.5 * (arr[mid - 1] + arr[mid]);
    return [pickMedian(xs), pickMedian(ys), pickMedian(zs)];
  }
  let x = 0, y = 0, z = 0;
  for (const [cx, cy, cz] of centers) {
    x += cx; y += cy; z += cz;
  }
  return [x / centers.length, y / centers.length, z / centers.length];
}

/** Scale learning rates and split thresholds by the camera trajectory, not
 * triangulated depths. Include the usual 10% margin around its centroid. */
export function estimateTrainingExtent(seeds: Float32Array, views: readonly CameraPose[]): number | undefined {
  const count = Math.floor(seeds.length / 6);
  if (views.length > 1) {
    const centers = views.map(({ camera, center }) => center ?? cameraCenter(camera));
    const [x, y, z] = trainingSceneCenter(views);
    let radius = 0;
    if (centers.length >= 8) {
      const radii = new Float64Array(centers.length);
      for (let i = 0; i < centers.length; i++) {
        radii[i] = Math.hypot(centers[i][0] - x, centers[i][1] - y, centers[i][2] - z);
      }
      radii.sort();
      radius = radii[Math.min(radii.length - 1, Math.floor(0.95 * (radii.length - 1)))];
    } else {
      for (const [cx, cy, cz] of centers) {
        radius = Math.max(radius, Math.hypot(cx - x, cy - y, cz - z));
      }
    }
    let minBaseline = 1e-6 * Math.hypot(x, y, z);
    if (count > 0) {
      const sample = new Float64Array(Math.min(4096, count));
      for (let j = 0; j < sample.length; j++) {
        const k = 6 * previewOrdinal(j, count, sample.length);
        sample[j] = Math.hypot(seeds[k] - x, seeds[k + 1] - y, seeds[k + 2] - z);
      }
      sample.sort();
      const medianSparseDist = sample[(sample.length - 1) >> 1];
      if (medianSparseDist > 0) minBaseline = Math.max(minBaseline, 0.02 * medianSparseDist);
    }
    // A rotating camera can have a tiny apparent baseline from float32 rounding.
    if (radius > minBaseline) return 1.1 * radius;
  }

  // With no baseline, estimate the central 90% box of the sparse scene.
  if (count > 0) {
    const sample = new Float32Array(Math.min(4096, count));
    const trim = sample.length >= 4 ? Math.max(1, Math.floor(sample.length * 0.05)) : 0;
    let diagonalSquared = 0;
    for (let c = 0; c < 3; c++) {
      for (let j = 0; j < sample.length; j++) sample[j] = seeds[6 * previewOrdinal(j, count, sample.length) + c];
      sample.sort();
      const span = sample[sample.length - 1 - trim] - sample[trim];
      diagonalSquared += span * span;
    }
    if (diagonalSquared > 0) return 0.5 * Math.sqrt(diagonalSquared);
  }

  // For a single location, the camera-to-point distance still supplies a scale.
  const [x, y, z] = seeds;
  for (const { camera: m } of views) {
    const distance = Math.hypot(m[0] * x + m[1] * y + m[2] * z + m[3],
      m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]);
    if (distance > 0) return distance;
  }
  return undefined;
}

export function trainingExtent(seeds: Float32Array, views: readonly CameraPose[]): number {
  const extent = estimateTrainingExtent(seeds, views);
  if (extent !== undefined) return extent;
  throw new Error('The points and cameras coincide. Load a reconstruction with nonzero scene extent.');
}

/** Append an adaptive Fibonacci sky/background shell for geometrically unbounded
 * multi-view scenes so background regions don't collapse to transparent holes.
 * Bounded indoor/tabletop/synthetic scenes skip the shell entirely. */
export function appendBackgroundShellSeeds(
  data: TrainingData,
  steps: number,
  maxGaussians?: number,
): TrainingData {
  if (data.views.length < 4 || steps < 200) return data;
  if (!(data.extent > 0 && Number.isFinite(data.extent))) return data;
  if (data.seeds.length < 6) return data;
  for (const view of data.views) {
    if (view.width <= 0 || view.height <= 0 || view.rgba.byteLength < view.width * view.height * 4) {
      return data;
    }
  }
  const baseCount = Math.floor(data.seeds.length / 6);
  const N = BACKGROUND_SHELL_COUNT;
  // Always enforce the device ceiling (e.g. 250k on mobile) even when maxGaussians === 0 (Auto).
  const ceiling = maxGaussians && maxGaussians > 0
    ? Math.min(modelMaxGaussians(), maxGaussians)
    : modelMaxGaussians();
  if (baseCount + N > ceiling) return data;

  const [cx, cy, cz] = trainingSceneCenter(data.views);
  const sample = new Float64Array(Math.min(4096, baseCount));
  for (let j = 0; j < sample.length; j++) {
    const k = 6 * previewOrdinal(j, baseCount, sample.length);
    sample[j] = Math.hypot(data.seeds[k] - cx, data.seeds[k + 1] - cy, data.seeds[k + 2] - cz);
  }
  sample.sort();
  const p95 = sample[Math.min(sample.length - 1, Math.floor(0.95 * (sample.length - 1)))];
  const p99 = sample[Math.min(sample.length - 1, Math.floor(0.99 * (sample.length - 1)))];
  // Gate on geometric unboundedness: skip bounded rooms, tabletops, and synthetic objects.
  if (p99 < 2.8 * data.extent || p95 < 2.0 * data.extent) return data;

  const shellRadius = Math.max(8 * data.extent, Math.min(24 * data.extent, 1.15 * p99));
  const domeSigma = 0.078 * shellRadius;
  const near = Math.max(1e-4, 0.005 * data.extent);

  // Build a coarse 32x24 per-view foreground occupancy bitmask so dome colors prefer
  // unoccluded background rays (valid day or night) instead of "brightest pixels".
  const GRID_W = 32;
  const GRID_H = 24; // 32 * 24 = 768 bits = 24 u32 words per view
  const WORDS_PER_VIEW = 24;
  const fgMasks = new Uint32Array(data.views.length * WORDS_PER_VIEW);
  const fgLimit = 0.5 * shellRadius;
  const fgSampleCount = Math.min(8192, baseCount);
  // Hoist foreground filtering out of the view loop so previewOrdinal/Math.hypot run once per point.
  const fgXYZ = new Float32Array(fgSampleCount * 3);
  let fgCount = 0;
  for (let j = 0; j < fgSampleCount; j++) {
    const k = 6 * previewOrdinal(j, baseCount, fgSampleCount);
    const sx = data.seeds[k];
    const sy = data.seeds[k + 1];
    const sz = data.seeds[k + 2];
    if (Math.hypot(sx - cx, sy - cy, sz - cz) >= fgLimit) continue;
    const o = fgCount * 3;
    fgXYZ[o] = sx;
    fgXYZ[o + 1] = sy;
    fgXYZ[o + 2] = sz;
    fgCount++;
  }
  for (let vIdx = 0; vIdx < data.views.length; vIdx++) {
    const v = data.views[vIdx];
    const m = v.camera;
    const maskBase = vIdx * WORDS_PER_VIEW;
    const scaleX = GRID_W / v.width;
    const scaleY = GRID_H / v.height;
    for (let j = 0; j < fgCount; j++) {
      const o = j * 3;
      const sx = fgXYZ[o];
      const sy = fgXYZ[o + 1];
      const sz = fgXYZ[o + 2];
      const czCam = m[8] * sx + m[9] * sy + m[10] * sz + m[11];
      if (czCam <= near) continue;
      const cxCam = m[0] * sx + m[1] * sy + m[2] * sz + m[3];
      const cyCam = m[4] * sx + m[5] * sy + m[6] * sz + m[7];
      const u = m[12] * (cxCam / czCam) + m[14];
      const vv = m[13] * (cyCam / czCam) + m[15];
      if (u >= 0 && u < v.width && vv >= 0 && vv < v.height) {
        const gx = Math.min(GRID_W - 1, Math.floor(u * scaleX));
        const gy = Math.min(GRID_H - 1, Math.floor(vv * scaleY));
        fgMasks[maskBase + gy] |= (1 << gx) >>> 0;
      }
    }
  }

  const medianOf = (arr: number[]): number => {
    arr.sort((a, b) => a - b);
    const mid = arr.length >> 1;
    return (arr.length & 1) ? arr[mid] : 0.5 * (arr[mid - 1] + arr[mid]);
  };

  const dirs = new Float64Array(N * 3);
  const shellRgb = new Float32Array(N * 3);
  const seen = new Uint8Array(N);
  let seenCount = 0;

  const freeR: number[] = [];
  const freeG: number[] = [];
  const freeB: number[] = [];
  const allR: number[] = [];
  const allG: number[] = [];
  const allB: number[] = [];
  const allLum: number[] = [];
  const allOrder: number[] = [];
  const medR: number[] = [];
  const medG: number[] = [];
  const medB: number[] = [];
  for (let k = 0; k < N; k++) {
    const y = 1 - (2 * (k + 0.5)) / N;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = GOLDEN_ANGLE * k;
    const dx = Math.cos(theta) * r;
    const dy = y;
    const dz = Math.sin(theta) * r;
    dirs[k * 3] = dx;
    dirs[k * 3 + 1] = dy;
    dirs[k * 3 + 2] = dz;

    const px = cx + shellRadius * dx;
    const py = cy + shellRadius * dy;
    const pz = cz + shellRadius * dz;
    freeR.length = 0;
    freeG.length = 0;
    freeB.length = 0;
    allR.length = 0;
    allG.length = 0;
    allB.length = 0;
    allLum.length = 0;
    allOrder.length = 0;
    for (let vIdx = 0; vIdx < data.views.length; vIdx++) {
      const v = data.views[vIdx];
      const m = v.camera;
      const czCam = m[8] * px + m[9] * py + m[10] * pz + m[11];
      if (czCam <= near) continue;
      const cxCam = m[0] * px + m[1] * py + m[2] * pz + m[3];
      const cyCam = m[4] * px + m[5] * py + m[6] * pz + m[7];
      const u = m[12] * (cxCam / czCam) + m[14];
      const vv = m[13] * (cyCam / czCam) + m[15];
      if (u >= 0 && u < v.width && vv >= 0 && vv < v.height) {
        const ix = Math.floor(vv) * v.width + Math.floor(u);
        const idx = ix * 4;
        const rv = v.rgba[idx];
        const gv = v.rgba[idx + 1];
        const bv = v.rgba[idx + 2];
        const gx = Math.min(GRID_W - 1, Math.floor(u * (GRID_W / v.width)));
        const gy = Math.min(GRID_H - 1, Math.floor(vv * (GRID_H / v.height)));
        const occluded = (fgMasks[vIdx * WORDS_PER_VIEW + gy] & ((1 << gx) >>> 0)) !== 0;
        if (!occluded) {
          freeR.push(rv);
          freeG.push(gv);
          freeB.push(bv);
        }
        allOrder.push(allR.length);
        allR.push(rv);
        allG.push(gv);
        allB.push(bv);
        allLum.push(0.2126 * rv + 0.7152 * gv + 0.0722 * bv);
      }
    }
    if (freeR.length > 0) {
      const inv = 1 / 255;
      shellRgb[k * 3] = Math.min(0.995, Math.max(0.005, medianOf(freeR) * inv));
      shellRgb[k * 3 + 1] = Math.min(0.995, Math.max(0.005, medianOf(freeG) * inv));
      shellRgb[k * 3 + 2] = Math.min(0.995, Math.max(0.005, medianOf(freeB) * inv));
      seen[k] = 1;
      seenCount++;
    } else if (allOrder.length > 0) {
      // Every hitting view had foreground points in that cell; fall back to upper-half luminance median.
      allOrder.sort((a, b) => allLum[b] - allLum[a]);
      const take = Math.max(1, Math.ceil(allOrder.length * 0.5));
      medR.length = 0;
      medG.length = 0;
      medB.length = 0;
      for (let t = 0; t < take; t++) {
        const j = allOrder[t];
        medR.push(allR[j]);
        medG.push(allG[j]);
        medB.push(allB[j]);
      }
      const inv = 1 / 255;
      shellRgb[k * 3] = Math.min(0.995, Math.max(0.005, medianOf(medR) * inv));
      shellRgb[k * 3 + 1] = Math.min(0.995, Math.max(0.005, medianOf(medG) * inv));
      shellRgb[k * 3 + 2] = Math.min(0.995, Math.max(0.005, medianOf(medB) * inv));
      seen[k] = 1;
      seenCount++;
    }
  }

  const TOP_K = 5;
  const topDots = new Float64Array(TOP_K);
  const topIdx = new Int32Array(TOP_K);
  for (let k = 0; k < N; k++) {
    if (seen[k]) continue;
    if (seenCount === 0) {
      shellRgb[k * 3] = 0.5;
      shellRgb[k * 3 + 1] = 0.5;
      shellRgb[k * 3 + 2] = 0.5;
      continue;
    }
    const dx = dirs[k * 3];
    const dy = dirs[k * 3 + 1];
    const dz = dirs[k * 3 + 2];
    const kUse = Math.min(TOP_K, seenCount);
    for (let t = 0; t < kUse; t++) {
      topDots[t] = -Infinity;
      topIdx[t] = 0;
    }
    let maxDy = 2;
    const consider = (j: number) => {
      if (!seen[j]) return;
      const d = dx * dirs[j * 3] + dy * dirs[j * 3 + 1] + dz * dirs[j * 3 + 2];
      if (d <= topDots[kUse - 1]) return;
      let pos = kUse - 1;
      while (pos > 0 && d > topDots[pos - 1]) {
        topDots[pos] = topDots[pos - 1];
        topIdx[pos] = topIdx[pos - 1];
        pos--;
      }
      topDots[pos] = d;
      topIdx[pos] = j;
      if (topDots[kUse - 1] >= -1) {
        // Exact unit-sphere chord bound: |y_j - y_k| <= ||d_j - d_k|| = sqrt(2 * (1 - d)).
        maxDy = Math.sqrt(Math.max(0, 2 * (1 - topDots[kUse - 1]))) + 1e-12;
      }
    };
    // dirs[j*3 + 1] is strictly monotonically decreasing in j, so expand outward and stop at maxDy.
    for (let j = k - 1; j >= 0; j--) {
      if (dirs[j * 3 + 1] - dy > maxDy) break;
      consider(j);
    }
    for (let j = k + 1; j < N; j++) {
      if (dy - dirs[j * 3 + 1] > maxDy) break;
      consider(j);
    }
    let rSum = 0, gSum = 0, bSum = 0;
    for (let t = 0; t < kUse; t++) {
      const idx = topIdx[t] * 3;
      rSum += shellRgb[idx];
      gSum += shellRgb[idx + 1];
      bSum += shellRgb[idx + 2];
    }
    shellRgb[k * 3] = rSum / kUse;
    shellRgb[k * 3 + 1] = gSum / kUse;
    shellRgb[k * 3 + 2] = bSum / kUse;
  }

  const seeds = new Float32Array((baseCount + N) * 6);
  seeds.set(data.seeds.subarray(0, baseCount * 6), 0);
  let dst = baseCount * 6;
  for (let k = 0; k < N; k++, dst += 6) {
    seeds[dst] = cx + shellRadius * dirs[k * 3];
    seeds[dst + 1] = cy + shellRadius * dirs[k * 3 + 1];
    seeds[dst + 2] = cz + shellRadius * dirs[k * 3 + 2];
    seeds[dst + 3] = shellRgb[k * 3];
    seeds[dst + 4] = shellRgb[k * 3 + 1];
    seeds[dst + 5] = shellRgb[k * 3 + 2];
  }

  const oldStereoLen = data.stereoRadii?.length ?? 0;
  const stereoRadii = new Float32Array(oldStereoLen + N);
  if (data.stereoRadii) stereoRadii.set(data.stereoRadii, 0);
  stereoRadii.fill(domeSigma, oldStereoLen);

  return { ...data, seeds, stereoRadii, shellCount: N };
}
