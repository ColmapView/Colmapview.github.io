import { COLMAP_INVALID_POINT3D_ID } from '../parsers/colmapWriterUtils';
import type { ReconstructionLoadFiles } from '../types/reconstructionProtocol';
import { ModelStorage, readWindow, WINDOW_BYTES } from './normalizationIO';
import { normalizePly } from './plyInput';
import { normalizeTextImages, normalizeTextPoints } from './textInput';

// Exporters must not hand out files that scene disposal will invalidate.
const staged = new WeakSet<File>();
export function isNormalizedInput(file: File): boolean { return staged.has(file); }

/** Preserve every byte except the untracked IDs. Until the first change there
 * is no output file: already-unassigned native features need no copy. */
async function detachBinaryFeatures(file: File, storage: ModelStorage) {
  const { signal } = storage;
  let base = 0, bytes = new Uint8Array(await readWindow(file, 0, signal)), view = new DataView(bytes.buffer);
  if (bytes.length < 8) throw new Error('Truncated binary image count.');
  const images = Number(view.getBigUint64(0, true));
  if (images > (file.size - 8) / 74) throw new Error('Invalid binary image count.');
  let offset = 8, detached = 0;
  async function advance() {
    if (detached) await storage.write(base, bytes.subarray(0, offset - base));
    base = offset;
    bytes = new Uint8Array(await readWindow(file, base, signal));
    view = new DataView(bytes.buffer);
  }
  for (let image = 0; image < images; image++) {
    let end = bytes.indexOf(0, offset - base + 64);
    if ((end === -1 || end + 9 > bytes.length) && offset !== base) {
      await advance();
      end = bytes.indexOf(0, 64);
    }
    if (end <= offset - base + 64 || end + 9 > bytes.length) throw new Error('Truncated or oversized binary image name.');
    const count = Number(view.getBigUint64(end + 1, true));
    offset = base + end + 9;
    if (count > 0xffffffff || count > (file.size - offset) / 24) throw new Error('Invalid binary image observation bounds.');
    for (let i = 0; i < count; i++, offset += 24) {
      if (offset + 24 > base + bytes.length) await advance();
      const idAt = offset - base + 16;
      if (view.getBigUint64(idAt, true) === COLMAP_INVALID_POINT3D_ID) continue;
      if (!detached) {
        for (let start = 0; start < base; start += WINDOW_BYTES) {
          const prefix = await readWindow(file, start, signal, Math.min(WINDOW_BYTES, base - start));
          await storage.write(start, new Uint8Array(prefix));
        }
      }
      view.setBigUint64(idAt, COLMAP_INVALID_POINT3D_ID, true);
      detached++;
    }
  }
  if (offset !== file.size) throw new Error('Unexpected trailing binary image data.');
  if (!detached) return { file, detached };
  if (!base) return { file: new File([bytes], 'images.bin'), detached };
  await storage.write(base, bytes);
  return { file: await storage.close('images.bin', file.size), detached };
}

/** The paging policy chooses when to enter; normalize both independent file
 * formats here so every downstream scan uses the same native binary layout. */
export async function normalizePagedInputs(files: ReconstructionLoadFiles, signal: AbortSignal): Promise<{
  files: ReconstructionLoadFiles; warnings: string[]; dispose(): Promise<void>;
}> {
  signal.throwIfAborted();
  const { plyTransform, ...normalized } = files;
  const warnings: string[] = [];
  const storage = new ModelStorage(signal, staged);
  let cleanup: Promise<void> | undefined;
  const dispose = () => {
    signal.removeEventListener('abort', dispose);
    return cleanup ??= storage.dispose();
  };
  const points = files.points3DFile, images = files.imagesFile;
  const ply = /\.ply$/i.test(points.name);
  try {
    if (plyTransform && !ply) throw new Error('A cloud-to-camera transform requires XYZ PLY input.');
    if (ply) normalized.points3DFile = await normalizePly(points, storage, warnings, plyTransform);
    else if (/\.txt$/i.test(points.name)) normalized.points3DFile = await normalizeTextPoints(points, storage, warnings);
    else if (!/\.bin$/i.test(points.name)) throw new Error('Large points files must be COLMAP binary, text or XYZ PLY.');

    let result;
    if (/\.txt$/i.test(images.name)) result = await normalizeTextImages(images, storage, warnings, !!files.cameraOnly, ply);
    else if (!/\.bin$/i.test(images.name)) throw new Error('Large images files must be COLMAP binary or text.');
    else if (ply) result = await detachBinaryFeatures(images, storage);
    if (result) {
      normalized.imagesFile = result.file;
      if (result.detached) warnings.push(`XYZ PLY has no COLMAP point IDs. Preserved feature coordinates and disconnected ${result.detached.toLocaleString()} source 3D references; no matches were inferred.`);
    }
    signal.throwIfAborted();
    signal.addEventListener('abort', dispose, { once: true });
    return { files: normalized, warnings, dispose };
  } catch (error) {
    await dispose();
    signal.throwIfAborted();
    throw error;
  }
}
