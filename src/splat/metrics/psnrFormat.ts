import * as THREE from 'three';

/**
 * Reconstruction-quality ramp for PSNR/SSIM, as literal hexes.
 *
 * Literals, not var(--…), because these feed THREE.Color (frustum vertex colours)
 * and an inline SVG/DOM `border-color` string (gallery tiles). Neither can read a
 * CSS custom property.
 *
 * DELIBERATELY VIVID, and deliberately NOT the muted ds status tokens. This is a
 * data-encoding ramp, not chrome: its whole job is to make a quality difference
 * legible at a glance across a ring of frustums. Derived from --error/--warning/
 * --success it walks one low-chroma axis, and red/orange/yellow/green stop being
 * separable — the ramp looks calmer and reads worse (compared side by side and
 * rejected, 2026-08-20). The same exemption the 3D viz palettes carry: encoding
 * needs discriminability, chrome needs restraint.
 *
 *   unavailable = --text-muted verbatim (#858585). This one IS chrome — "no metric
 *                 for this image" is an absence, not a quality band, so it uses the
 *                 muted token and is pinned to it in src/theme/colors.test.ts.
 *   red/orange/yellow/green = saturated encoding stops, tuned for separation on
 *                 the dark canvas rather than for family resemblance.
 */
export const SPLAT_PSNR_UNAVAILABLE_COLOR = '#858585';
export const SPLAT_PSNR_RED = '#ef4444';
export const SPLAT_PSNR_ORANGE = '#fb923c';
export const SPLAT_PSNR_YELLOW = '#facc15';
export const SPLAT_PSNR_GREEN = '#22c55e';

export interface SplatMetricColorScale {
  min: number;
  max: number;
}

const keepColor = new THREE.Color();

export function hasSplatPsnrValue(psnr: number | null | undefined): psnr is number {
  return psnr !== undefined && psnr !== null && !Number.isNaN(psnr);
}

export function formatSplatPsnrValue(psnr: number | null | undefined): string {
  if (!hasSplatPsnrValue(psnr)) return '--';
  if (psnr >= 99) return '99+';
  return psnr.toFixed(1);
}

export function formatSplatPsnrMetric(psnr: number | null | undefined): string {
  const value = formatSplatPsnrValue(psnr);
  return value === '--' ? 'PSNR --' : `${value} dB PSNR`;
}

export function hasSplatSsimValue(ssim: number | null | undefined): ssim is number {
  return ssim !== undefined && ssim !== null && Number.isFinite(ssim);
}

export function formatSplatSsimValue(ssim: number | null | undefined): string {
  if (!hasSplatSsimValue(ssim)) return '--';
  return ssim.toFixed(3);
}

export function formatSplatSsimMetric(ssim: number | null | undefined): string {
  const value = formatSplatSsimValue(ssim);
  return value === '--' ? 'SSIM --' : `${value} SSIM`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function interpolateHexColor(from: string, to: string, t: number): string {
  const a = new THREE.Color(from);
  const b = new THREE.Color(to);
  keepColor.setRGB(
    lerp(a.r, b.r, t),
    lerp(a.g, b.g, t),
    lerp(a.b, b.b, t)
  );
  return `#${keepColor.getHexString()}`;
}

export function computeSplatMetricColorScale(
  values: Iterable<number | null | undefined>
): SplatMetricColorScale | null {
  let min = Infinity;
  let max = -Infinity;

  for (const value of values) {
    if (value === undefined || value === null || !Number.isFinite(value)) {
      continue;
    }
    min = Math.min(min, value);
    max = Math.max(max, value);
  }

  return min <= max ? { min, max } : null;
}

export function getSplatMetricScaleColor(
  value: number | null | undefined,
  scale: SplatMetricColorScale | null | undefined
): string {
  if (value === undefined || value === null || Number.isNaN(value)) {
    return SPLAT_PSNR_UNAVAILABLE_COLOR;
  }
  if (value === Infinity) {
    return SPLAT_PSNR_GREEN;
  }
  if (!Number.isFinite(value)) {
    return SPLAT_PSNR_UNAVAILABLE_COLOR;
  }
  if (!scale || !Number.isFinite(scale.min) || !Number.isFinite(scale.max)) {
    return SPLAT_PSNR_UNAVAILABLE_COLOR;
  }
  if (scale.max <= scale.min) {
    return SPLAT_PSNR_GREEN;
  }

  const t = Math.max(0, Math.min(1, (value - scale.min) / (scale.max - scale.min)));
  if (t <= 1 / 3) {
    return interpolateHexColor(SPLAT_PSNR_RED, SPLAT_PSNR_ORANGE, t * 3);
  }
  if (t <= 2 / 3) {
    return interpolateHexColor(SPLAT_PSNR_ORANGE, SPLAT_PSNR_YELLOW, (t - 1 / 3) * 3);
  }
  return interpolateHexColor(SPLAT_PSNR_YELLOW, SPLAT_PSNR_GREEN, (t - 2 / 3) * 3);
}

export function getSplatPsnrColor(psnr: number | null | undefined): string {
  if (psnr === undefined || psnr === null || Number.isNaN(psnr)) {
    return SPLAT_PSNR_UNAVAILABLE_COLOR;
  }
  if (psnr >= 30) return SPLAT_PSNR_GREEN;
  if (psnr >= 25) return interpolateHexColor(SPLAT_PSNR_YELLOW, SPLAT_PSNR_GREEN, (psnr - 25) / 5);
  if (psnr >= 20) return interpolateHexColor(SPLAT_PSNR_ORANGE, SPLAT_PSNR_YELLOW, (psnr - 20) / 5);
  if (psnr >= 10) return interpolateHexColor(SPLAT_PSNR_RED, SPLAT_PSNR_ORANGE, (psnr - 10) / 10);
  return SPLAT_PSNR_RED;
}

export function getSplatSsimColor(ssim: number | null | undefined): string {
  if (!hasSplatSsimValue(ssim)) {
    return SPLAT_PSNR_UNAVAILABLE_COLOR;
  }
  if (ssim >= 0.95) return SPLAT_PSNR_GREEN;
  if (ssim >= 0.9) return interpolateHexColor(SPLAT_PSNR_YELLOW, SPLAT_PSNR_GREEN, (ssim - 0.9) / 0.05);
  if (ssim >= 0.75) return interpolateHexColor(SPLAT_PSNR_ORANGE, SPLAT_PSNR_YELLOW, (ssim - 0.75) / 0.15);
  if (ssim >= 0.5) return interpolateHexColor(SPLAT_PSNR_RED, SPLAT_PSNR_ORANGE, (ssim - 0.5) / 0.25);
  return SPLAT_PSNR_RED;
}
