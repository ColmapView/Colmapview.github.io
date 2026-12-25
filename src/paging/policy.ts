import { getTouchMediaState, shouldUseTouchMode } from '../hooks/touchDevicePolicy';

export interface PageableReconstructionFiles {
  readonly camerasFile?: File;
  readonly imagesFile: File;
  readonly points3DFile: File;
  readonly plyTransform?: readonly number[];
}

const MIB = 1024 * 1024;
export const PAGED_POINT_BYTES = 128 * MIB;
export const MAX_PREVIEW_POINTS = 32768;

// Render and decode both need a live page during handoff. Keep these ceilings
// independent of file size; cacheBytes is the additional spatial cache budget.
const MOBILE = Object.freeze({ pointLimit: 131072, splatLimit: 65536, cacheBytes: 32 * MIB });
const DESKTOP = Object.freeze({ pointLimit: 393216, splatLimit: 196608, cacheBytes: 96 * MIB });
const WORKSTATION = Object.freeze({ pointLimit: 1048576, splatLimit: 393216, cacheBytes: 192 * MIB });

export interface SceneBudget {
  readonly pointLimit: number;
  readonly splatLimit: number;
  readonly cacheBytes: number;
}

export function sceneBudget(): SceneBudget {
  // Both Navigator and WorkerNavigator expose these hints in supporting browsers.
  const device = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined;
  const memory = device?.deviceMemory;
  const ua = device?.userAgent ?? '';
  if ((memory !== undefined && memory <= 4) || /Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return MOBILE;
  // iPadOS can identify as a Mac. Use the primary pointer, not the viewer's
  // touch UI setting or the presence of a secondary touch screen.
  if ((device?.platform === 'MacIntel' || /Macintosh/i.test(ua))
    && (typeof globalThis.matchMedia === 'function'
      ? shouldUseTouchMode(getTouchMediaState(globalThis.matchMedia.bind(globalThis)))
      : (device?.maxTouchPoints ?? 0) > 1)) return MOBILE;
  if (memory !== undefined && memory >= 8 && (device?.hardwareConcurrency ?? 0) >= 12) return WORKSTATION;
  return DESKTOP;
}

export function hasMobileSceneBudget(budget = sceneBudget()): boolean {
  return budget === MOBILE;
}

/** Text and PLY expand into JS objects/strings on their ordinary paths. */
export function shouldPageFile(file: File): boolean {
  return file.size >= (file.name.toLowerCase().endsWith('.bin') ? PAGED_POINT_BYTES : PAGED_POINT_BYTES / 2);
}

export function shouldPageReconstruction(files: PageableReconstructionFiles): boolean {
  return files.plyTransform !== undefined || shouldPageFile(files.imagesFile) || shouldPageFile(files.points3DFile);
}
