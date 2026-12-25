import type { Camera, Image, Point3D, Point3DId } from '../../types/colmap';
import type {
  CameraDatasetImportContext,
  CameraDatasetSchema,
  CameraDatasetSelection,
  CameraDatasetSource,
  ImportDiagnostic,
  ImportedFileMask,
  ImportedImageBinding,
  MaskRole,
} from '../../types/cameraDatasetImport';

export type {
  CameraDatasetImportContext,
  CameraDatasetSchema,
  CameraDatasetSelection,
  CameraDatasetSource,
  ImportDiagnostic,
  ImportedFileMask,
  ImportedImageBinding,
  MaskRole,
};

export class CameraDatasetImportError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'CameraDatasetImportError';
    this.code = code;
  }
}

export interface NormalizedCameraDataset {
  cameras: Map<number, Camera>;
  images: Map<number, Image>;
  points3D?: Map<Point3DId, Point3D>;
  bindings: Map<string, ImportedImageBinding>;
  diagnostics: ImportDiagnostic[];
  schema: CameraDatasetSchema;
  metadataFrameCount: number;
  savedWorldMetadata?: Record<string, unknown>;
}

export interface PreparedCameraDataset {
  files: Map<string, File>;
  context: CameraDatasetImportContext;
}

export const CAMERA_POINT_CLOUD_PATH = 'sparse/0/points3D.ply';
export const MAX_CAMERA_METADATA_BYTES = 16 * 1024 * 1024;
export const MAX_CAMERA_FRAMES = 100_000;
export const MAX_CAMERA_METADATA_CANDIDATES = 256;

export function importError(code: string, message: string): never {
  throw new CameraDatasetImportError(code, message);
}

export function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return importError('INVALID_METADATA', `${field} must be an object.`);
  }
  return value as Record<string, unknown>;
}

export function finite(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return importError('INVALID_CALIBRATION', `${field} must be a finite number.`);
  }
  return value;
}

export function positive(value: unknown, field: string): number {
  const number = finite(value, field);
  if (number <= 0) return importError('INVALID_CALIBRATION', `${field} must be positive.`);
  return number;
}

export function dimension(value: unknown, field: string): number {
  const number = positive(value, field);
  if (!Number.isSafeInteger(number)) return importError('INVALID_CALIBRATION', `${field} must be an integer.`);
  return number;
}
