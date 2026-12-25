import type { Reconstruction } from '../../types/colmap';
import { ReconstructionService, ReconstructionSnapshot } from '../../reconstruction/reconstructionService';
import { buildFile } from './colmapBuilders';

/** A single visible point, independently of the scene totals supplied by the test. */
export function buildPagedSnapshot(reconstruction: Reconstruction): ReconstructionSnapshot {
  const service = new ReconstructionService({
    camerasFile: buildFile('cameras.bin'),
    imagesFile: buildFile('images.bin'),
    points3DFile: buildFile('points3D.bin'),
  });
  return new ReconstructionSnapshot({
    revision: 1, paged: true, reconstruction,
    positions: new Float32Array([1, 2, 3]), colors: new Float32Array([1, 1, 1]),
    errors: new Float32Array([0]), trackLengths: new Uint32Array([2]),
    point3DIds: new BigUint64Array([0x8000000000000001n]),
    boundingBox: { minX: 1, minY: 2, minZ: 3, maxX: 1, maxY: 2, maxZ: 3 }, warnings: [],
    diagnostics: {
      parser: 'paged', parseMs: 0, statisticsMs: 0, snapshotMs: 0, renderBytes: 40,
      wasmHeapBytes: null, retainedImageBufferBytes: 0,
    },
  }, service);
}
