import { parseCamerasBinary, parseCamerasText } from '../parsers/cameras';
import { parseImagesBinary, parseImagesText } from '../parsers/images';
import { isPhotometricImagesText, PHOTOMETRIC_COLMAP_WARNING } from '../parsers/photometricColmap';
import { parsePoints3DBinary, parsePoints3DText } from '../parsers/points3d';
import { parsePointCloudPlyBuffer } from '../parsers/plyPointCloud';
import { parseRigsBinary, parseRigsText } from '../parsers/rigs';
import { parseFramesBinary, parseFramesText } from '../parsers/frames';
import type { Reconstruction } from '../types/colmap';
import { awaitWithAbort } from '../utils/awaitWithAbort';

/** Parse a COLMAP cameras binary or text file with abort support. */
export function parseCamerasFile(
  camerasFile: File,
  warnings: string[],
  signal?: AbortSignal,
): Promise<Reconstruction['cameras']> {
  return camerasFile.name.toLowerCase().endsWith('.bin')
    ? awaitWithAbort(camerasFile.arrayBuffer(), signal).then(parseCamerasBinary)
    : awaitWithAbort(camerasFile.text(), signal).then(text => parseCamerasText(text, {
      onSkip: camera => warnings.push(`Skipped camera with unsupported model: ${camera.modelName}`),
    }));
}

/** Parse a COLMAP images binary or text file in the JS fallback path. */
export function parseImagesFile(
  imagesFile: File,
  cameraOnly: boolean,
  warnings: string[],
): Promise<Reconstruction['images']> {
  return imagesFile.name.toLowerCase().endsWith('.bin')
    ? imagesFile.arrayBuffer().then(buffer => parseImagesBinary(buffer, cameraOnly))
    : imagesFile.text().then(text => {
      if (isPhotometricImagesText(text)) warnings.push(PHOTOMETRIC_COLMAP_WARNING);
      const result = parseImagesText(text, cameraOnly);
      if (!result.size && text.split(/\r?\n/).some(line => line.trim() && !line.trimStart().startsWith('#'))) {
        throw new Error('No valid image poses were recognized in images.txt. Check the text schema and camera IDs; convert custom formats to COLMAP first.');
      }
      return result;
    });
}

/** Parse a COLMAP points3D binary/text file or XYZ PLY point cloud in the JS fallback path. */
export function parsePoints3DFile(
  points3DFile: File,
): Promise<NonNullable<Reconstruction['points3D']>> {
  const name = points3DFile.name.toLowerCase();
  if (name.endsWith('.bin')) return points3DFile.arrayBuffer().then(parsePoints3DBinary);
  if (name.endsWith('.ply')) return points3DFile.arrayBuffer().then(parsePointCloudPlyBuffer);
  return points3DFile.text().then(parsePoints3DText);
}

/** Parse optional rigs and frames files, appending a warning if parsing fails without aborting. */
export async function parseOptionalRigFiles(
  rigsFile: File | undefined,
  framesFile: File | undefined,
  warnings: string[],
  signal?: AbortSignal,
): Promise<Reconstruction['rigData'] | undefined> {
  if (!rigsFile || !framesFile) return undefined;
  try {
    const [rigs, frames] = await Promise.all([
      rigsFile.name.toLowerCase().endsWith('.bin')
        ? awaitWithAbort(rigsFile.arrayBuffer(), signal).then(parseRigsBinary)
        : awaitWithAbort(rigsFile.text(), signal).then(parseRigsText),
      framesFile.name.toLowerCase().endsWith('.bin')
        ? awaitWithAbort(framesFile.arrayBuffer(), signal).then(parseFramesBinary)
        : awaitWithAbort(framesFile.text(), signal).then(parseFramesText),
    ]);
    return { rigs, frames };
  } catch (error) {
    signal?.throwIfAborted();
    warnings.push(`Could not load optional rigs/frames: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}
