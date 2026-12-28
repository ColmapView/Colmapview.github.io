import type { SfmSessionLayer } from '../store/core/sceneLayers';
import type {
  SfmCameraGrouping,
  SfmLensModel,
  SfmPairingMode,
  SfmSettings,
} from './types';

export interface SfmOption<T> {
  readonly value: T;
  readonly label: string;
  readonly description?: string;
}

export const DEFAULT_SFM_SETTINGS: SfmSettings = {
  maxImageSize: 1600,
  pairing: 'auto',
  lensModel: 'radial',
  cameraGrouping: 'auto',
};

export const SFM_MAX_IMAGE_SIZE_OPTIONS: readonly SfmOption<number>[] = [
  { value: 1024, label: '1024px', description: 'Fastest detection, lower memory usage' },
  { value: 1600, label: '1600px', description: 'Balanced speed and reconstruction quality' },
  { value: 2048, label: '2048px', description: 'Higher detail, slower matching' },
  { value: 0, label: 'Full', description: 'Native image resolution (highest memory)' },
];

export const SFM_PAIRING_OPTIONS: readonly SfmOption<SfmPairingMode>[] = [
  { value: 'auto', label: 'Auto', description: 'Pick strategy based on dataset size and source' },
  { value: 'sequential', label: 'Sequential', description: 'Best for ordered video frames and walkthroughs' },
  { value: 'exhaustive', label: 'Exhaustive', description: 'Match all pairs (best for small unordered sets)' },
  { value: 'retrieval', label: 'Retrieval', description: 'Use visual similarity to choose candidate pairs' },
];

export const SFM_LENS_OPTIONS: readonly SfmOption<SfmLensModel>[] = [
  { value: 'radial', label: 'Radial (k1)', description: 'COLMAP SIMPLE_RADIAL — safe default' },
  { value: 'radial2', label: 'Radial (k1, k2)', description: 'COLMAP RADIAL — stronger radial distortion' },
  { value: 'opencv', label: 'OpenCV', description: 'COLMAP OPENCV — fx/fy, cx/cy, k1, k2, p1, p2' },
  { value: 'full_opencv', label: 'Full OpenCV', description: 'Brown-Conrady with k1, k2, k3, p1, p2' },
  { value: 'pinhole', label: 'Pinhole', description: 'Focal length only (already undistorted images)' },
];

export const SFM_CAMERA_GROUPING_OPTIONS: readonly SfmOption<SfmCameraGrouping>[] = [
  { value: 'auto', label: 'Auto', description: 'Group by EXIF camera/lens metadata and dimensions' },
  { value: 'shared', label: 'Shared', description: 'Assume all images share one camera calibration' },
  { value: 'per-image', label: 'Per image', description: 'Solve separate intrinsics for every image' },
];

export const SFM_DETECTOR_VERSION = 'sift-v1';

/**
 * Deterministic fingerprint of settings that invalidate cached SIFT features.
 */
export function computeDetectFingerprint(
  settings: Pick<SfmSettings, 'maxImageSize'>,
  maskFingerprint?: string,
): string {
  const base = `${SFM_DETECTOR_VERSION}:max=${settings.maxImageSize}`;
  return maskFingerprint ? `${base}:mask=${maskFingerprint}` : base;
}

/**
 * Map a perspective SfmLensModel to WebSfM's exact `REFINE_BIT` token string
 * (see `vendor/websfm-core/src/core/sfm/reconstruction.js`:
 * `f`, `cxcy`, `k1`, `k2`, `k3`, `k4`, `p`, `b1`, `b2`).
 * Never includes `b1` or `b2` (non-square pixel / skew terms) or fisheye-only `k4`.
 */
export function resolveRefineIntrinsics(lensModel: SfmLensModel): string {
  switch (lensModel) {
    case 'pinhole':
      return 'f';
    case 'radial':
      return 'f,k1';
    case 'radial2':
      return 'f,k1,k2';
    case 'opencv':
      return 'f,cxcy,k1,k2,p';
    case 'full_opencv':
      return 'f,cxcy,k1,k2,k3,p';
  }
}

export type SfmExtendabilityResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string };

function formatMaxImageSizeLabel(value: number): string {
  return value === 0 ? 'Full' : `${value}px`;
}

function getLensModelLabel(value: SfmLensModel): string {
  return SFM_LENS_OPTIONS.find((opt) => opt.value === value)?.label ?? value;
}

function getCameraGroupingLabel(value: SfmCameraGrouping): string {
  return SFM_CAMERA_GROUPING_OPTIONS.find((opt) => opt.value === value)?.label ?? value;
}

/**
 * Check whether an existing SfM session can be incrementally extended under the given settings.
 */
export function canExtendSfmSession(
  session: SfmSessionLayer | null,
  settings: SfmSettings,
): SfmExtendabilityResult {
  if (session === null) {
    return { ok: false, reason: 'No previous SfM session is available to extend.' };
  }
  if (!session.extendable) {
    return {
      ok: false,
      reason: session.nonExtendableReason ?? 'The current SfM session cannot be extended; re-run from scratch.',
    };
  }
  const expectedFingerprint = computeDetectFingerprint(settings);
  if (session.detectSettingsFingerprint !== expectedFingerprint) {
    if (session.settings.maxImageSize !== settings.maxImageSize) {
      return {
        ok: false,
        reason: `Detection settings changed (max image size ${formatMaxImageSizeLabel(session.settings.maxImageSize)} → ${formatMaxImageSizeLabel(settings.maxImageSize)}); re-run SfM from scratch.`,
      };
    }
    return {
      ok: false,
      reason: 'Detection settings changed; re-run SfM from scratch.',
    };
  }
  if (session.settings.lensModel !== settings.lensModel) {
    return {
      ok: false,
      reason: `Lens model changed (${getLensModelLabel(session.settings.lensModel)} → ${getLensModelLabel(settings.lensModel)}); re-run SfM from scratch.`,
    };
  }
  if (session.settings.cameraGrouping !== settings.cameraGrouping) {
    return {
      ok: false,
      reason: `Camera grouping changed (${getCameraGroupingLabel(session.settings.cameraGrouping)} → ${getCameraGroupingLabel(settings.cameraGrouping)}); re-run SfM from scratch.`,
    };
  }
  return { ok: true };
}
