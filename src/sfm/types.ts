import type { VfsPath } from '../vfs/types';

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
}

export type SfmStage =
  | 'normalizing'
  | 'detecting'
  | 'selecting-pairs'
  | 'matching'
  | 'reconstructing'
  | 'optimizing'
  | 'finalizing';

export interface SfmProgress {
  readonly stage: SfmStage;
  readonly label: string;
  readonly completed: number;
  readonly total: number;
  readonly registeredCameras?: number;
  readonly sparsePoints?: number;
}

export interface SfmSecondaryModelSummary {
  readonly index: number;
  readonly cameraCount: number;
  readonly pointCount: number;
  readonly imagePaths: readonly VfsPath[];
}

/**
 * Compact per-image SIFT feature record:
 * - xyScaleRespAngle: 5 floats per keypoint (x, y, scale, response, angle) in native pixels
 * - rgb: 3 bytes per keypoint
 * - descriptorsU8: 128 bytes per keypoint (uint8 RootSIFT, COLMAP scale ×512)
 */
export interface SfmFeatureRecord {
  readonly width: number;
  readonly height: number;
  readonly detectScale: number;
  readonly count: number;
  readonly xyScaleRespAngle: Float32Array;
  readonly rgb: Uint8Array;
  readonly descriptorsU8: Uint8Array;
}

/**
 * Verified pairwise match record:
 * - inliers: interleaved Uint32Array [ia0, ib0, ia1, ib1, ...]
 * - F: optional 9-element row-major fundamental matrix
 */
export interface SfmPairMatchRecord {
  readonly idA: string;
  readonly idB: string;
  readonly inliers: Uint32Array;
  readonly F: readonly number[] | null;
  readonly inlierCount: number;
}

export interface SfmPreviewCamera {
  readonly uuid: string;
  readonly position: readonly [number, number, number];
  readonly quaternion: readonly [number, number, number, number];
  readonly aspect: number;
  readonly fovY: number;
}

export interface SfmLivePreviewFrame {
  readonly signal: AbortSignal;
  readonly cameras: readonly SfmPreviewCamera[];
  readonly positions: Float32Array;
  readonly colors: Uint8Array | null;
  readonly cameraCount: number;
  readonly pointCount: number;
}

export interface SfmSolvedDistortion {
  readonly k1?: number;
  readonly k2?: number;
  readonly k3?: number;
  readonly p1?: number;
  readonly p2?: number;
}

export interface SfmSolvedCamera {
  readonly uuid: string;
  readonly width: number;
  readonly height: number;
  readonly R: readonly (readonly number[])[];
  readonly t: readonly [number, number, number];
  readonly K: {
    readonly fx: number;
    readonly fy: number;
    readonly cx: number;
    readonly cy: number;
  };
  readonly distortion?: SfmSolvedDistortion | null;
  readonly groupKey?: string;
}

export interface SfmSolvedPoint {
  readonly xyz: readonly [number, number, number];
  readonly rgb: readonly [number, number, number];
  readonly error: number;
  readonly views: readonly {
    readonly uuid: string;
    readonly featureIdx: number;
    readonly x: number;
    readonly y: number;
  }[];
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

export interface SfmSecondaryModelPayload {
  readonly summary: SfmSecondaryModelSummary;
  readonly solvedCameras: readonly SfmSolvedCamera[];
  readonly solvedPoints: readonly SfmSolvedPoint[];
}

export interface SfmPreparedPhotoRef {
  readonly uuid: string;
  readonly path: VfsPath;
  readonly registeredName: string;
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
    readonly cameras: Map<import('../types/colmap').CameraId, import('../types/colmap').Camera>;
    readonly images: Map<import('../types/colmap').ImageId, import('../types/colmap').Image>;
    readonly points3D: Map<import('../types/colmap').Point3DId, import('../types/colmap').Point3D>;
  };
}
