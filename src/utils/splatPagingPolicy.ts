import { getSplatFileExtension } from './splatFilePolicy';

// Conservative defaults before header and adapter checks, and for compressed formats.
export const PAGED_SPLAT_BYTES = 64 * 1024 * 1024;
export const PAGED_COMPRESSED_SPLAT_BYTES = 16 * 1024 * 1024;
export const RESIDENT_PLY_RAM_BYTES = 1024 * 1024 * 1024;
export const RENDERER_PLY_HEADER_BYTES = 8192;

// Mirrors gaussianPlyStride(0) (14 floats * 4 bytes) and default eager SOG limit without importing src/splat.
const SH0_GAUSSIAN_PLY_STRIDE = 14 * 4;
const DEFAULT_SOG_EAGER_COUNT_LIMIT = Infinity;

export const splatPagingClassification = new WeakMap<Pick<File, 'name' | 'size'>, boolean | Error>();

let sogLimitProvider: () => number = () => DEFAULT_SOG_EAGER_COUNT_LIMIT;
let classifier: ((file: File, signal?: AbortSignal) => Promise<boolean>) | null = null;

export function registerSogEagerCountLimitProvider(provider: () => number): void {
  sogLimitProvider = provider;
}

export function registerPagedSplatClassifier(
  next: (file: File, signal?: AbortSignal) => Promise<boolean>,
): void {
  classifier = next;
}

export async function classifyRegisteredPagedSplat(file: File, signal?: AbortSignal): Promise<boolean> {
  return classifier ? classifier(file, signal) : shouldPageSplat(file);
}

export function shouldPageSplat(file: Pick<File, 'name' | 'size'> & { splatCount?: number | null }): boolean {
  const known = splatPagingClassification.get(file);
  if (known !== undefined) return known !== false;
  return file.size > 0 && shouldPageSplatMetadata(file.name, file.size, file.splatCount);
}

/** A catalog may know the actual count even when the host blocks HEAD. */
export function shouldPageSplatMetadata(name: string, size: number, count?: number | null): boolean {
  const extension = getSplatFileExtension(name);
  if (!extension) return false;
  if (size >= (extension === '.ply' ? PAGED_SPLAT_BYTES : PAGED_COMPRESSED_SPLAT_BYTES)) return true;
  return count != null && (count * SH0_GAUSSIAN_PLY_STRIDE >= PAGED_SPLAT_BYTES
    || (extension === '.sog' && count > sogLimitProvider()));
}
