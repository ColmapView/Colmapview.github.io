import type { SpatialView } from './spatial';

export interface PointCloudFilterOptions {
  minTrackLength: number;
  maxReprojectionError: number;
  thinning: number;
}

export interface PointViewRequest extends SpatialView, PointCloudFilterOptions {
  selectedImageId: number | null;
}

export interface PointViewResult {
  positions: Float32Array;
  /** The same rows after committed edits, before float32 rounding for rendering. */
  precisePositions: Float64Array;
  /** Linear RGB ready for the geometry attribute (unlike the sRGB source preview). */
  colors: Float32Array;
  errors: Float32Array;
  trackLengths: Uint32Array;
  point3DIds: BigUint64Array;
  /** A subsequence of point3DIds, in exactly the same geometry row order. */
  selectedIds: BigUint64Array;
}
