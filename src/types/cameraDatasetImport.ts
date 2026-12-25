import type { ArchiveEntry } from '../archive/types';

export type CameraDatasetSchema = 'colmap' | 'nerf-blender' | 'nerfstudio' | 'instant-ngp'
  | 'opensfm' | 'openmvg' | 'bundler' | 'gaussian-splatting' | 'llff' | 'dtu';
export type MaskRole = 'validity' | 'foreground' | 'ignore' | 'label' | 'unknown';

export interface ImportDiagnostic {
  code: string;
  severity: 'info' | 'warning';
  message: string;
  frameIndex?: number;
  path?: string;
}

export interface ImportedFileMask {
  kind: 'file';
  path: string;
  role: MaskRole;
  invert: boolean;
  normalization?: 'binary-luminance';
}

export interface ImportedImageBinding {
  sourceImagePath: string;
  width: number;
  height: number;
  frameIndex: number;
  time?: number;
  mask?: ImportedFileMask | { kind: 'alpha'; role: 'foreground' };
}

export type CameraDatasetSource =
  | { kind: 'local'; files: ReadonlyMap<string, File> }
  | { kind: 'archive'; entries: ReadonlyMap<string, ArchiveEntry> }
  | {
    kind: 'url';
    baseUrl: string;
    /** Complete file paths relative to baseUrl, when a host provides an authoritative listing. */
    filePaths?: readonly string[];
    /** Archive members keyed by their logical, encoded resource URL. */
    archiveEntries?: ReadonlyMap<string, ArchiveEntry>;
  };

export interface CameraDatasetSelection {
  metadataPath: string;
  sceneRoot: string;
  schema: CameraDatasetSchema;
  split: string | null;
  component?: number;
}

/** Immutable for a committed scene. Live readers stay with their existing source owner. */
export interface CameraDatasetImportContext {
  source: CameraDatasetSource;
  selection: CameraDatasetSelection;
  bindings: ReadonlyMap<string, ImportedImageBinding>;
  /** Native COLMAP masks remain readable when the corresponding RGB photo is absent. */
  nativeMasks?: ReadonlyMap<string, ImportedFileMask>;
  diagnostics: readonly ImportDiagnostic[];
  metadataFrameCount: number;
  savedWorldMetadata?: Record<string, unknown>;
  /** XYZ geometry requiring an initial zero track filter; source OpenSfM tracks, when present, are retained. */
  pointCloud?: { sourcePath: string; plyTransform?: readonly number[] };
}
