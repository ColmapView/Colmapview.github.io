import { shouldPageSplat } from './pagedSplat';
import { getSplatFileExtension, isSogSplatPath, type SplatFileExtension } from '../utils/splatFilePolicy';

export interface RemoteSplatCandidate {
  path: string;
  size: number;
  /** PLY vertex count captured during classification; absent/null = unknown. */
  splatCount?: number | null;
}

/**
 * Auto-load byte budget for a lone discovered splat. A single candidate used to
 * auto-download unconditionally, which for large tiles meant an unprompted
 * multi-GB fetch — on phones that OOM-crashes the tab into a reload loop.
 * Over-budget candidates stay in the catalog for explicit selection instead.
 */
export const SPLAT_AUTO_LOAD_MAX_BYTES = 150_000_000;

/** Stricter budget on touch devices: phone tabs get roughly a 1 GB memory cap. */
export const SPLAT_AUTO_LOAD_MAX_BYTES_TOUCH = 50_000_000;

export interface SplatAutoLoadDecision {
  autoLoad: boolean;
  budgetBytes: number;
  /** The lone candidate that exceeded the budget (drives the skip log), or null. */
  oversizedCandidate: RemoteSplatCandidate | null;
}

export function getSplatAutoLoadDecision(
  candidates: readonly RemoteSplatCandidate[],
  { isTouchDevice }: { isTouchDevice: boolean }
): SplatAutoLoadDecision {
  const budgetBytes = isTouchDevice ? SPLAT_AUTO_LOAD_MAX_BYTES_TOUCH : SPLAT_AUTO_LOAD_MAX_BYTES;
  if (candidates.length !== 1) {
    return { autoLoad: false, budgetBytes, oversizedCandidate: null };
  }

  const candidate = candidates[0];
  // Size 0 means unknown (e.g. HEAD blocked on a static host); keep the legacy
  // auto-load for those rather than silently hiding the only splat.
  if (candidate.size > budgetBytes) {
    return { autoLoad: false, budgetBytes, oversizedCandidate: candidate };
  }

  // SOG is 5-20x smaller per splat than PLY, so the byte budget alone would admit
  // scenes a phone cannot hold; on touch also require the estimated count to fit.
  if (isTouchDevice && isSogSplatPath(candidate.path)) {
    const estimated = getEstimatedSplatCount(candidate);
    if (estimated !== null && estimated > TOUCH_SPLAT_DISABLE_MIN_SPLATS) {
      return { autoLoad: false, budgetBytes, oversizedCandidate: candidate };
    }
  }

  return { autoLoad: true, budgetBytes, oversizedCandidate: null };
}

/**
 * Bytes-per-splat by format, for estimating the GPU-relevant splat count when
 * the exact header count is unknown. PLY: SH1 gaussian layout (26 float32 =
 * 104 B; denser SH3 files over-estimate the count, which only makes the gate
 * stricter). SPZ: compressed, ~16 B/splat.
 */
export const SPLAT_BYTES_PER_SPLAT_ESTIMATE: Record<SplatFileExtension, number> = {
  '.ply': 104,
  '.spz': 16,
  // Measured colour-only SOG (the densest case): 14.42 / 12.39 / 11.60 B per splat at
  // 10k / 100k / 500k splats; rounded down with margin because real captures compress better.
  '.sog': 10,
};

/** Safety ceiling for whole-cloud decoding on touch devices. */
export const TOUCH_SPLAT_DISABLE_MIN_SPLATS = 3_000_000;

export function getEstimatedSplatCount(
  source: { path: string; size?: number; splatCount?: number | null }
): number | null {
  if (typeof source.splatCount === 'number' && source.splatCount > 0) {
    return source.splatCount;
  }
  const extension = getSplatFileExtension(source.path);
  if (!extension || !source.size || source.size <= 0) {
    return null;
  }
  return Math.floor(source.size / SPLAT_BYTES_PER_SPLAT_ESTIMATE[extension]);
}

export type SplatDeviceHint = 'memory' | 'paged';

/** Paging is decided by the actual file, not by renderer choice or UI touch mode. */
export function getSplatDeviceHint(
  source: { path: string; size?: number; splatCount?: number | null; file?: File },
  { isTouchDevice }: { isTouchDevice: boolean }
): SplatDeviceHint | null {
  if (!isTouchDevice) return null;
  const size = source.file?.size ?? source.size ?? 0;
  if (shouldPageSplat(source.file ?? { name: source.path, size, splatCount: source.splatCount })) return 'paged';
  return size > SPLAT_AUTO_LOAD_MAX_BYTES_TOUCH ? 'memory' : null;
}
