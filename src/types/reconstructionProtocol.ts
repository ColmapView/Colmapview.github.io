import type { Camera } from './colmap';
import type { PointViewRequest } from './pointView';
import type { Sim3dEuler } from './sim3d';

export interface ReconstructionLoadFiles {
  camerasFile: File;
  imagesFile: File;
  points3DFile: File;
  rigsFile?: File;
  framesFile?: File;
  /** The source has poses but no points file; discard dangling observations. */
  cameraOnly?: boolean;
  /** Row-major companion PLY placement, applied by the streaming decoder. */
  plyTransform?: readonly number[];
}

export type ReconstructionPhase = 'initializing' | 'parsing' | 'statistics' | 'snapshot' | 'editing' | 'exporting';

export interface ReconstructionExportPayload {
  format: 'binary' | 'text' | 'ply';
  transform?: Sim3dEuler;
  imageNames?: ReadonlyMap<number, string>;
}

export type ReconstructionExportFiles = Record<string, Uint8Array | Blob>;

export const MAX_OBSERVATION_PAGE = 65536;

export interface ReconstructionOperationPayloads {
  init: null;
  load: ReconstructionLoadFiles;
  observations: { imageIds: number[] };
  observationPage: { imageId: number; first: number; count: number };
  imageConnections: { imageId: number };
  pointView: PointViewRequest;
  previewMembership: { imageId: number };
  transform: { transform: Sim3dEuler };
  deleteImages: { imageIds: number[] };
  updateCameras: { cameras: Map<number, Camera> };
  export: ReconstructionExportPayload;
  floor: { transform: Sim3dEuler; params: { distanceThreshold: number; sampleCount: number; maxIterations?: number } };
  histogram: { type: 'trackLength' | 'error' };
  dispose: null;
}

export type ReconstructionOperation = keyof ReconstructionOperationPayloads;

export type ReconstructionRequest = {
  [K in ReconstructionOperation]: {
    requestId: number;
    generation: number;
    operation: K;
    payload: ReconstructionOperationPayloads[K];
  }
}[ReconstructionOperation];
