import { shouldPageSplat, shouldPageSplatMetadata } from './pagedSplat';

export interface RemoteSplatCandidate {
  path: string;
  size: number;
  /** Exact count when known; absent/null = unknown. */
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

  // Consent covers the transfer. Preflight decides how to display the downloaded file.
  return { autoLoad: true, budgetBytes, oversizedCandidate: null };
}

/** Safety ceiling for whole-cloud decoding on touch devices. */
export const TOUCH_SPLAT_DISABLE_MIN_SPLATS = 3_000_000;

export type SplatDeviceHint = 'memory' | 'paged';

/** Paging is decided by the actual file, not by renderer choice or UI touch mode. */
export function getSplatDeviceHint(
  source: { path: string; size?: number; splatCount?: number | null; file?: File },
  { isTouchDevice }: { isTouchDevice: boolean }
): SplatDeviceHint | null {
  if (!isTouchDevice) return null;
  const size = source.file?.size ?? source.size ?? 0;
  if (source.file ? shouldPageSplat(source.file) : shouldPageSplatMetadata(source.path, size, source.splatCount)) return 'paged';
  return size > SPLAT_AUTO_LOAD_MAX_BYTES_TOUCH ? 'memory' : null;
}
