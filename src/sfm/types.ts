import type {
  SfmBakedCopyInfo,
  SfmCameraGrouping,
  SfmCommitResult,
  SfmLensModel,
  SfmPairingMode,
  SfmSecondaryModelSummary,
  SfmSettings,
} from '../types/sfm';

export type {
  SfmBakedCopyInfo,
  SfmCameraGrouping,
  SfmCommitResult,
  SfmLensModel,
  SfmPairingMode,
  SfmSecondaryModelSummary,
  SfmSettings,
};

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
  readonly weak?: boolean;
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
  readonly k4?: number;
  readonly k5?: number;
  readonly k6?: number;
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
  readonly originalColmapModel?: number;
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

export interface SfmSecondaryModelPayload {
  readonly summary: SfmSecondaryModelSummary;
  readonly solvedCameras: readonly SfmSolvedCamera[];
  readonly solvedPoints: readonly SfmSolvedPoint[];
}

export interface SfmPreparedPhotoRef {
  readonly uuid: string;
  readonly path: import('../types/vfsPath').VfsPath;
  readonly registeredName: string;
}
