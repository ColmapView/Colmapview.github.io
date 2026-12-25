import type { ObservationRange } from '../parsers/lazyImageFile';
import type { Reconstruction } from '../types/colmap';
import type { Sim3dEuler } from '../types/sim3d';

export interface PagedModel {
  file: File;
  imagesFile: File;
  ranges: Map<number, ObservationRange>;
  data: Reconstruction;
  deleted: Set<number>;
  transforms: Sim3dEuler[];
  count: number;
  signal: AbortSignal;
  cameraOnly?: boolean;
  /** At least one otherwise valid track claims a feature with an unassigned ID. */
  completeTracks?: boolean;
}
