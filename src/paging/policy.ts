import type { ReconstructionLoadFiles } from '../wasm/reconstructionProtocol';

const MIB = 1024 * 1024;
export const PAGED_POINT_BYTES = 128 * MIB;
export const MAX_PREVIEW_POINTS = 32768;

// Render and decode both need a live page during handoff. Keep these ceilings
// independent of file size; cacheBytes is the additional spatial cache budget.
const MOBILE = Object.freeze({ pointLimit: 131072, splatLimit: 65536, cacheBytes: 32 * MIB });
const DESKTOP = Object.freeze({ pointLimit: 393216, splatLimit: 196608, cacheBytes: 96 * MIB });
const WORKSTATION = Object.freeze({ pointLimit: 1048576, splatLimit: 393216, cacheBytes: 192 * MIB });

export function sceneBudget(): { pointLimit: number; splatLimit: number; cacheBytes: number } {
  // Both Navigator and WorkerNavigator expose these hints in supporting browsers.
  const device = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined;
  const memory = device?.deviceMemory;
  if ((memory !== undefined && memory <= 4) || /Android|iPhone|iPad|iPod|Mobile/i.test(device?.userAgent ?? '')) return MOBILE;
  if (memory !== undefined && memory >= 8 && (device?.hardwareConcurrency ?? 0) >= 12) return WORKSTATION;
  return DESKTOP;
}

export function hasMobileSceneBudget(): boolean {
  return sceneBudget() === MOBILE;
}

/** Text and PLY expand into JS objects/strings on their ordinary paths. */
export function shouldPageFile(file: File): boolean {
  return file.size >= (file.name.toLowerCase().endsWith('.bin') ? PAGED_POINT_BYTES : PAGED_POINT_BYTES / 2);
}

export function shouldPageReconstruction(files: ReconstructionLoadFiles): boolean {
  return files.plyTransform !== undefined || shouldPageFile(files.imagesFile) || shouldPageFile(files.points3DFile);
}
