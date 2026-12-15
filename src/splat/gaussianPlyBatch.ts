import type { SpatialBatch } from '../paging/spatial';
import { validateGaussianCloud, type GaussianCloud } from './gaussianCloud';

const positionAndColor = ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2'];
const shape = ['opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
const coefficients = (degree: number) => (degree + 1) ** 2 - 1;
export const gaussianPlyStride = (degree: number) => 4 * (positionAndColor.length + 3 * coefficients(degree) + shape.length);

/** Standard 3DGS PLY, without allocating or storing unused normals. */
export function gaussianPlyLayout(shDegree: number) {
  if (!Number.isInteger(shDegree) || shDegree < 0 || shDegree > 3) {
    throw new Error(`Unsupported Gaussian SH degree: ${shDegree}.`);
  }
  const rest = Array.from({ length: 3 * coefficients(shDegree) }, (_, i) => `f_rest_${i}`);
  const properties = [...positionAndColor, ...rest, ...shape].map(name => `property float ${name}`).join('\n');
  return {
    stride: gaussianPlyStride(shDegree),
    positionOffset: 0 as const,
    header: (count: number) => new TextEncoder().encode(
      `ply\nformat binary_little_endian 1.0\nelement vertex ${count}\n${properties}\nend_header\n`,
    ),
  };
}

/** Convert an activated gs-toolbox batch to raw PLY fields for both renderers. */
export function gaussianPlyBatch(cloud: GaussianCloud) {
  validateGaussianCloud(cloud);
  const { count, positions, shDegree, sh0, shN, opacities, scales, rotations } = cloud;
  const bands = coefficients(shDegree);
  const records = new Uint8Array(count * gaussianPlyStride(shDegree));
  const out = new DataView(records.buffer);
  const radii = new Float32Array(count);
  let offset = 0;
  function put(value: number) {
    if (!Number.isFinite(value)) throw new Error('Non-finite Gaussian attribute.');
    out.setFloat32(offset, value, true);
    offset += 4;
  }
  for (let row = 0; row < count; row++) {
    const p = 3 * row, q = 4 * row;
    put(positions[p]); put(positions[p + 1]); put(positions[p + 2]);
    put(sh0[p]); put(sh0[p + 1]); put(sh0[p + 2]);
    // The cloud interleaves RGB within each coefficient; PLY groups by channel.
    if (shN) for (let channel = 0; channel < 3; channel++) {
      for (let k = 0; k < bands; k++) put(shN[p * bands + k * 3 + channel]);
    }
    const alpha = opacities[row];
    // Finite logits whose sigmoid rounds to exactly 0 / 1 in float32.
    put(alpha === 0 ? -128 : alpha === 1 ? 128 : Math.log(alpha / (1 - alpha)));
    put(Math.log(scales[p])); put(Math.log(scales[p + 1])); put(Math.log(scales[p + 2]));
    radii[row] = 4 * Math.max(scales[p], scales[p + 1], scales[p + 2]);
    if (!Number.isFinite(radii[row])) throw new Error('Invalid Gaussian radius.');
    if (!(rotations[q] || rotations[q + 1] || rotations[q + 2] || rotations[q + 3])) {
      throw new Error('Invalid zero Gaussian quaternion.');
    }
    put(rotations[q]); put(rotations[q + 1]); put(rotations[q + 2]); put(rotations[q + 3]);
  }
  return { positions, records, radii } satisfies SpatialBatch;
}
