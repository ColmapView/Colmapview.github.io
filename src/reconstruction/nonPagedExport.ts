import { assertObservationIntegrity, unavailableObservationIntegrity, type ObservationIntegrity } from '../parsers/observationIntegrity';
import { writeCamerasBinary, writeImagesBinary, writePoints3DBinary, writeRigsBinary, writeFramesBinary } from '../parsers/colmapBinaryWriters';
import { writeCamerasText, writeImagesText, writePoints3DText, writeRigsText, writeFramesText } from '../parsers/colmapTextWriters';
import { writePointsPLY } from '../parsers/colmapPlyWriter';
import type { Reconstruction } from '../types/colmap';
import type { WasmReconstructionWrapper } from './wasmReconstruction';
import { createSim3dFromEuler, transformReconstruction } from '../utils/sim3dTransforms';
import type { ReconstructionExportFiles, ReconstructionExportPayload } from './reconstructionProtocol';

/** Serialize a non-paged (in-memory or WASM-backed) reconstruction to COLMAP binary/text or PLY files. */
export function exportNonPagedFiles(
  data: Reconstruction,
  wasm: WasmReconstructionWrapper | null,
  integrity: ObservationIntegrity | null,
  payload: ReconstructionExportPayload,
): ReconstructionExportFiles {
  if (payload.format !== 'ply') assertObservationIntegrity(integrity ?? unavailableObservationIntegrity('No integrity check has completed.'));
  // Export realization is temporary. Loaded datasets remain in WASM lazy mode until edited.
  const target = payload.transform ? transformReconstruction(createSim3dFromEuler(payload.transform), data, wasm) : data;
  const points = target.points3D ?? wasm!.buildPoints3DMap();
  const encoder = new TextEncoder();
  if (payload.format === 'ply') return { 'points.ply': encoder.encode(writePointsPLY(points)) };
  const binary = payload.format === 'binary';
  const extension = binary ? 'bin' : 'txt';
  const bytes = (value: ArrayBuffer | string) => typeof value === 'string' ? encoder.encode(value) : new Uint8Array(value);
  const files: ReconstructionExportFiles = {
    [`cameras.${extension}`]: bytes(binary ? writeCamerasBinary(target.cameras) : writeCamerasText(target.cameras)),
    [`images.${extension}`]: bytes(binary ? writeImagesBinary(target.images, wasm) : writeImagesText(target.images, wasm)),
    [`points3D.${extension}`]: bytes(binary ? writePoints3DBinary(points) : writePoints3DText(points)),
  };
  if (target.rigData?.rigs.size) files[`rigs.${extension}`] = bytes(binary ? writeRigsBinary(target.rigData.rigs) : writeRigsText(target.rigData.rigs));
  if (target.rigData?.frames.size) files[`frames.${extension}`] = bytes(binary ? writeFramesBinary(target.rigData.frames) : writeFramesText(target.rigData.frames));
  return files;
}
