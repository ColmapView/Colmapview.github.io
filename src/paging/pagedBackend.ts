import type { Point2D, Reconstruction } from '../types/colmap';
import type { ObservationIntegrity } from '../types/observationIntegrity';
import type { ReconstructionExportFiles, ReconstructionExportPayload } from '../types/reconstructionProtocol';
import type { HistogramData } from '../utils/histogram';
import type { PagedReconstruction } from './pagedReconstruction';
import { exportPagedModel } from './pointExport';
import { pagedHistogram } from './pointStats';

export class PagedBackend {
  readonly kind = 'paged' as const;
  readonly parser = 'paged' as const;
  readonly retainedImageBufferBytes = 0;
  readonly wasmWrapper = null;
  readonly pagedInstance: PagedReconstruction;
  data: Reconstruction | null = null;
  observationIntegrity: ObservationIntegrity | null = null;

  constructor(pagedInstance: PagedReconstruction) {
    this.pagedInstance = pagedInstance;
  }

  observations(imageIds: number[], signal?: AbortSignal): Promise<Map<number, Point2D[]>> {
    return this.pagedInstance.observations(imageIds, signal);
  }

  exportFiles(payload: ReconstructionExportPayload, signal?: AbortSignal): Promise<ReconstructionExportFiles> {
    return this.pagedInstance.forRequest(signal, model => exportPagedModel(model, payload));
  }

  histogram(type: 'error' | 'trackLength', signal?: AbortSignal): Promise<HistogramData> {
    return this.pagedInstance.forRequest(signal, model => pagedHistogram(model, type));
  }

  floorPositions(): Float32Array {
    return this.pagedInstance.current.floorPositions ?? new Float32Array(0);
  }

  async dispose(): Promise<void> {
    this.data = null;
    this.observationIntegrity = null;
    await this.pagedInstance.dispose();
  }
}
