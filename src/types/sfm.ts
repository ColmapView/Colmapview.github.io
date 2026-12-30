import type { Camera, CameraId, Image, ImageId, Point3D, Point3DId } from './colmap';
import type { VfsPath } from './vfsPath';

/** Perspective-only lens models supported for WebSfM v1 (compatible with 3DGS & seedFromModel). */
export type SfmLensModel = 'radial' | 'radial2' | 'opencv' | 'full_opencv' | 'pinhole';

export type SfmPairingMode = 'auto' | 'sequential' | 'exhaustive' | 'retrieval';

export type SfmCameraGrouping = 'auto' | 'shared' | 'per-image';

export interface SfmSettings {
  /** Maximum image long-side resolution in pixels (0 = full resolution). */
  readonly maxImageSize: number;
  readonly pairing: SfmPairingMode;
  readonly lensModel: SfmLensModel;
  readonly cameraGrouping: SfmCameraGrouping;
  /** Prefer zero-copy WebGPU SIFT/DoG detection when available (defaults to true). */
  readonly useGpuSift?: boolean;
  /** Prefer FastMap WebGPU Global SfM with automatic fallback to incremental WebSfM (defaults to true). */
  readonly useGpuGlobalSfm?: boolean;
  /** Estimate rolling-shutter readout time during incremental SfM BA (defaults to 'off'). */
  readonly rollingShutter?: 'off' | 'on';
  /** Progressively promote camera models (SIMPLE_RADIAL -> RADIAL -> OPENCV) when BIC and sensor checks pass (defaults to true). */
  readonly progressiveCameraModel?: boolean;
}

export interface SfmSecondaryModelSummary {
  readonly index: number;
  readonly cameraCount: number;
  readonly pointCount: number;
  readonly imagePaths: readonly VfsPath[];
}

export interface SfmBakedCopyInfo {
  readonly path: VfsPath;
  readonly effectivePath: VfsPath;
  readonly effectiveName: string;
  readonly width: number;
  readonly height: number;
  readonly originalOrientation?: number;
  readonly rawExifMetadata?: Record<string, unknown>;
}

export interface SfmCommitResult {
  readonly camerasFile: File;
  readonly imagesFile: File;
  readonly points3DFile: File;
  readonly registeredPaths: readonly VfsPath[];
  readonly unregisteredPaths: readonly VfsPath[];
  readonly cameraCount: number;
  readonly pointCount: number;
  /** In-memory COLMAP model for non-paged commits, avoiding immediate .bin re-parsing. */
  readonly directModel?: {
    readonly cameras: Map<CameraId, Camera>;
    readonly images: Map<ImageId, Image>;
    readonly points3D: Map<Point3DId, Point3D>;
  };
}
