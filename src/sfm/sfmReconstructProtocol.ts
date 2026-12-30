/**
 * Typed request/response protocol for `src/sfm/sfm.worker.ts`.
 */

export interface PackedSparsePointColumns {
  readonly pos: Float64Array;
  readonly col: Uint8Array | null;
  readonly colorMask: Uint8Array | null;
  readonly viewUuids: readonly string[];
  readonly vcount: Uint32Array;
  readonly vcam: Uint32Array;
  readonly vkp: Uint32Array;
  readonly vx: Float32Array | null;
  readonly vy: Float32Array | null;
}

export interface SerializedSfmCamera {
  readonly uuid: string;
  readonly width?: number;
  readonly height?: number;
  readonly R: readonly (readonly number[])[];
  readonly t: readonly [number, number, number];
  readonly K: {
    readonly fx: number;
    readonly fy: number;
    readonly cx: number;
    readonly cy: number;
  };
  readonly rs?: unknown;
}

export interface SerializedSecondaryModel {
  readonly name?: string;
  readonly cameras: readonly SerializedSfmCamera[];
  readonly points: PackedSparsePointColumns;
  readonly componentImageUuids: readonly string[];
  readonly summary?: Record<string, unknown> | null;
  readonly alignment?: Record<string, unknown>;
}

export interface SerializedReconstructResult {
  readonly status: string;
  readonly reason?: string;
  readonly cameras: readonly SerializedSfmCamera[];
  readonly points: PackedSparsePointColumns;
  readonly summary: Record<string, unknown> | null;
  readonly secondaryModels: readonly SerializedSecondaryModel[];
}

export interface LiveSnapshotPayload {
  readonly cameras: readonly SerializedSfmCamera[];
  readonly pos: Float64Array;
  readonly col: Uint8Array | null;
}

export interface SfmReconstructWorkerRequest {
  readonly id: number;
  readonly type: 'reconstruct';
  readonly input: Record<string, unknown>;
  readonly liveSnapshots?: boolean;
  readonly snapshotIntervalMs?: number;
}

export type SfmReconstructWorkerResponse =
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'reconstruct';
      readonly result: SerializedReconstructResult;
    }
  | {
      readonly id: number;
      readonly type: 'progress';
      readonly done: number;
      readonly total: number;
      readonly label: string;
    }
  | {
      readonly id: number;
      readonly type: 'log';
      readonly message: string;
      readonly level: string;
      readonly category: string;
    }
  | {
      readonly id: number;
      readonly type: 'snapshot';
      readonly snapshot: LiveSnapshotPayload;
    }
  | {
      readonly id: number;
      readonly ok: false;
      readonly error: string;
    };

// ---------------------------------------------------------------------------
// FastMap WebGPU Global SfM — Public Protocol Contracts
// ---------------------------------------------------------------------------

export interface GlobalSfmImageInput {
  readonly uuid: string;
  readonly width: number;
  readonly height: number;
  readonly focalPriorPx: number;
  readonly cx: number;
  readonly cy: number;
  readonly detectScale?: number;
  readonly sensorId?: string | number | null;
  readonly cameraGroupKey?: string;
  /** Interleaved keypoint pixel coordinates `[x0, y0, x1, y1, ...]`. */
  readonly xy: Float32Array;
  /** Optional interleaved RGB colors `[r0, g0, b0, ...]`. */
  readonly rgb?: Uint8Array;
}

export interface GlobalSfmPairInput {
  readonly idxA: number;
  readonly idxB: number;
  /** 3×3 row-major Fundamental matrix satisfying `x_B^T F x_A = 0`. */
  readonly F: readonly number[];
  /** Interleaved inlier keypoint index pairs `[kpA0, kpB0, kpA1, kpB1, ...]`. */
  readonly inliers: Uint32Array;
  readonly inlierCount: number;
}

export interface GlobalSfmOptions {
  /** Number of GPU SO(3) rotation averaging iterations (default 250). */
  readonly rotAvgIters?: number;
  /** Total GPU epipolar translation+rotation alignment iterations (default 300). */
  readonly epipolarIters?: number;
  /** Minimum triangulation parallax angle in degrees (default 1.5). */
  readonly minTriangAngleDeg?: number;
  /** Maximum reprojection error in pixels for triangulation & outlier pruning (default 4.0). */
  readonly maxReprojPx?: number;
  /** Run FastMap 1D focal-length interval search prior to pose decomposition (default true). */
  readonly focalSearch?: boolean;
  /** Lens model to optimize during G4 bundle adjustment (default `'radial'`). */
  readonly lensModel?: 'pinhole' | 'radial' | 'radial2' | 'opencv' | 'full_opencv';
  /** Camera sharing strategy during G4 bundle adjustment (default `'auto'`). */
  readonly cameraGrouping?: 'auto' | 'shared' | 'per-image';
  /** Progressively promote camera models (SIMPLE_RADIAL -> RADIAL -> OPENCV) when BIC and sensor checks pass (default true). */
  readonly progressiveCameraModel?: boolean;
  /** Optional log sink. */
  readonly onLog?: (message: string, level?: 'info' | 'warn' | 'error') => void;
  /** Optional progress sink. */
  readonly onProgress?: (done: number, total: number, label: string) => void;
}

export interface GlobalSfmStats {
  readonly registered: number;
  readonly largestComponent: number;
  readonly points3D: number;
  readonly medianReprojPx: number;
  readonly meanReprojPx: number;
  readonly focalScale?: number;
  readonly stageMs: Record<string, number>;
}

export interface GlobalSfmResult {
  readonly accepted: boolean;
  readonly rejectReason?: string;
  readonly result: SerializedReconstructResult;
  readonly stats: GlobalSfmStats;
}
