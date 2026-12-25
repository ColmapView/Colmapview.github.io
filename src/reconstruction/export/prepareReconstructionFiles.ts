import type { Reconstruction } from '../../types/colmap';
import type { Sim3dEuler } from '../../types/sim3d';
import { isReconstructionSnapshot, type ReconstructionSource } from '../reconstructionService';
import { createSim3dFromEuler, isIdentityEuler, transformReconstruction } from '../../utils/sim3dTransforms';
import { getPoints3DForExport } from '../../parsers/reconstructionExportData';
import { writeCamerasBinary, writeImagesBinary, writePoints3DBinary, writeRigsBinary, writeFramesBinary } from '../../parsers/colmapBinaryWriters';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { renameImagesBinary } from '../../parsers/renameImagesBinary';
import { discardExportFiles } from '../../archive/exportStorage';
import { assertReconstructionObservationIntegrity } from '../../parsers/observationIntegrity';

/** Serialize the current model without scheduling downloads. The recipient
 * disposes staged files when packaging, publication or retries finish. */
export async function prepareReconstructionFiles(
  reconstruction: Reconstruction,
  source: ReconstructionSource | null,
  transform: Sim3dEuler,
  signal: AbortSignal,
  imageNames?: ReadonlyMap<number, string>,
): Promise<Record<string, Blob>> {
  signal.throwIfAborted();
  const baked = !isIdentityEuler(transform);
  if (isReconstructionSnapshot(source)) {
    // The paged owner writes replacement names alongside each streamed pose header.
    const files = await awaitWithAbort(source.export({
      format: 'binary', transform: baked ? transform : undefined,
      ...(source.paged && imageNames ? { imageNames } : {}),
    }, signal), signal, discardExportFiles);
    try {
      signal.throwIfAborted();
      return Object.fromEntries(Object.entries(files).map(([name, data]) => {
        if (!ArrayBuffer.isView(data)) return [name, data];
        const bytes = data as Uint8Array<ArrayBuffer>;
        return [name, !source.paged && name === 'images.bin' && imageNames
          ? renameImagesBinary(bytes, imageNames) : new Blob([bytes])];
      }));
    } catch (error) {
      await discardExportFiles(files);
      throw error;
    }
  }
  const model = baked ? transformReconstruction(createSim3dFromEuler(transform), reconstruction, source) : reconstruction;
  assertReconstructionObservationIntegrity(model, source);
  const files: Record<string, Blob> = {
    'cameras.bin': new Blob([writeCamerasBinary(model.cameras)]),
    'images.bin': imageNames ? renameImagesBinary(new Uint8Array(writeImagesBinary(model.images, source)), imageNames)
      : new Blob([writeImagesBinary(model.images, source)]),
    'points3D.bin': new Blob([writePoints3DBinary(getPoints3DForExport(model, source))]),
  };
  if (model.rigData?.rigs.size) files['rigs.bin'] = new Blob([writeRigsBinary(model.rigData.rigs)]);
  if (model.rigData?.frames.size) files['frames.bin'] = new Blob([writeFramesBinary(model.rigData.frames)]);
  signal.throwIfAborted();
  return files;
}
