export type {
  GlobalSfmImageInput,
  GlobalSfmOptions,
  GlobalSfmPairInput,
  GlobalSfmResult,
  GlobalSfmStats,
} from '../sfmReconstructProtocol';

// ---------------------------------------------------------------------------
// FastMap WebGPU Global SfM — Internal Geometry Contracts
// ---------------------------------------------------------------------------

/**
 * Verified pairwise relative pose using world-to-camera convention:
 *   `X_b = R_ab * X_a + t_ab`
 * so `R_b = R_ab * R_a` and `C_b - C_a = -R_b^T * t_ab`.
 */
export interface VerifiedPairRelPose {
  readonly idxA: number;
  readonly idxB: number;
  /** Row-major 3×3 rotation matrix in SO(3). */
  readonly R_ab: Float64Array;
  /** Unit translation vector in frame B. */
  readonly t_ab: Float64Array;
  /** Interleaved inlier keypoint index pairs `[kpA0, kpB0, ...]`. */
  readonly inliers: Uint32Array;
  readonly weight: number;
  readonly cheiralityScore: number;
  /** Median triangulation parallax angle (degrees) across positive-depth inliers. */
  readonly parallaxDeg?: number;
}

export interface MstInitResult {
  /** World-to-camera row-major 3×3 rotations (`numImages * 9`). */
  readonly rotations: Float64Array;
  /** World-frame camera centers (`numImages * 3`), zero-mean unit-RMS scale. */
  readonly centers: Float64Array;
  /** Mask (`1` if initialized in the MST, `0` otherwise). */
  readonly registered: Uint8Array;
  /** Ordered image indices inside the MST component. */
  readonly componentImages: number[];
  /** Anchor image index pinned to `R = I, C = 0`. */
  readonly anchorIdx: number;
}

export interface PackedTracksCSR {
  readonly numTracks: number;
  readonly numObs: number;
  /** CSR offsets of length `numTracks + 1`. */
  readonly trackPtr: Uint32Array;
  /** Local image index for each observation. */
  readonly obsImg: Uint32Array;
  /** Normalized camera ray coords `[xn0, yn0, xn1, yn1, ...]` (`(u - cx) / fx`, `(v - cy) / fy`). */
  readonly obsNormXY: Float32Array;
  /** Pixel coords `[u0, v0, u1, v1, ...]`. */
  readonly obsPxXY: Float32Array;
  /** Local keypoint index inside `obsImg[k]`. */
  readonly obsKp: Uint32Array;
}

export const DEFAULT_GLOBAL_SFM_OPTIONS = {
  rotAvgIters: 250,
  epipolarIters: 300,
  minTriangAngleDeg: 1.5,
  maxReprojPx: 4.0,
  focalSearch: true,
} as const;
