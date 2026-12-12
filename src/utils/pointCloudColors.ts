import { BRIGHTNESS, COLORMAP, SRGB } from '../theme/colors';

function linearComponent(c: number): number {
  return c <= SRGB.threshold
    ? c / SRGB.linearScale
    : Math.pow((c + SRGB.gammaOffset) / SRGB.gammaScale, SRGB.gamma);
}

// COLMAP stores byte channels. Preserve the source's precision (Map division
// used doubles, WASM supplied floats) without exponentiating every vertex.
const byteLevels = Float32Array.from({ length: BRIGHTNESS.max + 1 }, (_, i) => i / BRIGHTNESS.max);
const linearWasm = byteLevels.map(linearComponent);
const linearMap = byteLevels.map((_, i) => linearComponent(i / BRIGHTNESS.max));

export function sRGBToLinear(channel: number, fromMap: boolean): number {
  const byte = Math.round(channel * BRIGHTNESS.max);
  // Other normalized float sources need not lie on the byte grid.
  return byteLevels[byte] === channel
    ? (fromMap ? linearMap : linearWasm)[byte]
    : linearComponent(channel);
}

/** Write directly to the vertex attribute; no per-point color tuples. */
export function writeJetColor(colors: Float32Array, offset: number, value: number): void {
  const { threshold1, threshold2, threshold3, multiplier } = COLORMAP.jet;
  const t = Math.max(0, Math.min(1, value));
  if (t < threshold1) {
    colors[offset] = 0;
    colors[offset + 1] = t * multiplier;
    colors[offset + 2] = 1;
  } else if (t < threshold2) {
    colors[offset] = 0;
    colors[offset + 1] = 1;
    colors[offset + 2] = 1 - (t - threshold1) * multiplier;
  } else if (t < threshold3) {
    colors[offset] = (t - threshold2) * multiplier;
    colors[offset + 1] = 1;
    colors[offset + 2] = 0;
  } else {
    colors[offset] = 1;
    colors[offset + 1] = 1 - (t - threshold3) * multiplier;
    colors[offset + 2] = 0;
  }
}

export function writeTrackColor(colors: Float32Array, offset: number, t: number): void {
  const { baseR, rangeR, baseG, rangeG, baseB, rangeB } = COLORMAP.trackLength;
  colors[offset] = baseR + t * rangeR;
  colors[offset + 1] = baseG + t * rangeG;
  colors[offset + 2] = baseB - t * rangeB;
}
