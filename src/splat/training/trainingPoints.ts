import { yieldToMain } from '../../dataset/importers/yieldToMain';
import { previewOrdinal } from '../../paging/previewOrdinal';
import type { Reconstruction } from '../../types/colmap';
import type { ReconstructionPointSource } from '../../wasm/reconstructionProtocol';

const MAX_SEEDS = 160_000;

/** The scene-wide snapshot is already stratified for paged models. Its colors
 * are sRGB, unlike the linear, frustum-dependent pointView display buffers. */
export async function trainingSeeds(
  scene: Reconstruction, source: ReconstructionPointSource | null, signal: AbortSignal,
): Promise<Float32Array> {
  signal.throwIfAborted();
  const columns = source?.hasPoints() ? source : null;
  const total = columns?.pointCount ?? scene.points3D?.size ?? 0;
  if (!total) throw new Error('Training needs sparse 3D points. Load points3D.bin or points3D.txt with the registered photos.');
  const count = Math.min(MAX_SEEDS, total);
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
  return [
    -(m[0] * m[3] + m[4] * m[7] + m[8] * m[11]),
    -(m[1] * m[3] + m[5] * m[7] + m[9] * m[11]),
    -(m[2] * m[3] + m[6] * m[7] + m[10] * m[11]),
  ];
}

type CameraPose = { camera: Float32Array; center?: [number, number, number] };

/** Scale learning rates and split thresholds by the camera trajectory, not
 * triangulated depths. Include the usual 10% margin around its centroid. */
export function estimateTrainingExtent(seeds: Float32Array, views: readonly CameraPose[]): number | undefined {
  if (views.length > 1) {
    const centers = views.map(({ camera, center }) => center ?? cameraCenter(camera));
    let x = 0, y = 0, z = 0;
    for (const [cx, cy, cz] of centers) {
      x += cx; y += cy; z += cz;
    }
    x /= views.length; y /= views.length; z /= views.length;
    let radius = 0;
    for (const [cx, cy, cz] of centers) {
      radius = Math.max(radius, Math.hypot(cx - x, cy - y, cz - z));
    }
    // A rotating camera can have a tiny apparent baseline from float32 rounding.
    if (radius > 1e-6 * Math.hypot(x, y, z)) return 1.1 * radius;
  }

  // With no baseline, estimate the central 90% box of the sparse scene.
  const count = seeds.length / 6;
  const sample = new Float32Array(Math.min(4096, count));
  const trim = Math.floor(sample.length * 0.05);
  let diagonalSquared = 0;
  for (let c = 0; c < 3; c++) {
    for (let j = 0; j < sample.length; j++) sample[j] = seeds[6 * previewOrdinal(j, count, sample.length) + c];
    sample.sort();
    const span = sample[sample.length - 1 - trim] - sample[trim];
    diagonalSquared += span * span;
  }
  if (diagonalSquared > 0) return 0.5 * Math.sqrt(diagonalSquared);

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
