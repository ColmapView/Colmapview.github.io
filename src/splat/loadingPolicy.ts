import { shouldPageSplat, shouldPageSplatMetadata } from './loaders/pagedSplat';
import { SPLAT_AUTO_LOAD_MAX_BYTES_TOUCH } from '../utils/splatLoadingPolicy';

export {
  type RemoteSplatCandidate,
  SPLAT_AUTO_LOAD_MAX_BYTES,
  SPLAT_AUTO_LOAD_MAX_BYTES_TOUCH,
  type SplatAutoLoadDecision,
  getSplatAutoLoadDecision,
  TOUCH_SPLAT_DISABLE_MIN_SPLATS,
} from '../utils/splatLoadingPolicy';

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
