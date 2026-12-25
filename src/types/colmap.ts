import type { RigData } from './rig';
import type { CameraDatasetImportContext } from '../dataset/importers/types';
import type { ObservationIntegrity } from '../parsers/observationIntegrity';

// Type aliases for COLMAP IDs
// These add semantic meaning and make code more self-documenting
export type CameraId = number;
export type ImageId = number;
export type Point3DId = bigint;

// Special value indicating an unmatched 2D point (no corresponding 3D point)
export const UNMATCHED_POINT3D_ID = BigInt(-1);

// Camera model constants matching COLMAP — re-exported from the dependency-free leaf module.
// The import type is for local use in this file's interfaces; the export makes it available to consumers.
import type { CameraModelId } from './cameraModelId';
export { CameraModelId } from './cameraModelId';

export interface Camera {
  cameraId: CameraId;
  modelId: CameraModelId;
  width: number;
  height: number;
  params: number[];
}

export interface Point2D {
  xy: [number, number];
  /** ID of corresponding 3D point, or UNMATCHED_POINT3D_ID if not triangulated */
  point3DId: Point3DId;
}

export interface Image {
  imageId: ImageId;
  qvec: [number, number, number, number]; // qw, qx, qy, qz
  tvec: [number, number, number];          // tx, ty, tz
  cameraId: CameraId;
  name: string;
  /** 2D keypoints - may be empty if loaded in lite mode (use numPoints2D for count) */
  points2D: Point2D[];
  /** Number of 2D points (always available, even in lite mode) */
  numPoints2D?: number;
}

export interface TrackElement {
  imageId: ImageId;
  point2DIdx: number;
}

export interface Point3D {
  point3DId: Point3DId;
  xyz: [number, number, number];
  rgb: [number, number, number];
  error: number;
  track: TrackElement[];
}

// Pre-computed statistics for each image (computed once at load time)
export interface ImageStats {
  numPoints3D: number;
  avgError: number;
  covisibleCount: number;
}

// Pre-computed connected images index for fast modal lookups
// Maps imageId -> Map<connectedImageId, matchCount>
export type ConnectedImagesIndex = Map<ImageId, Map<ImageId, number>>;

// Pre-computed reverse mapping from imageId to the 3D points it observes
// Used for point highlighting without requiring points2D to be loaded
export type ImageToPoint3DIdsMap = Map<ImageId, ReadonlySet<Point3DId>>;

// Pre-computed global statistics for the entire reconstruction (computed once at load time)
export interface GlobalStats {
  // Error statistics across all 3D points
  minError: number;
  maxError: number;
  avgError: number;
  // Track length statistics across all 3D points
  minTrackLength: number;
  maxTrackLength: number;
  avgTrackLength: number;
  // Total observation count (sum of all track lengths)
  totalObservations: number;
  // Total point count
  totalPoints: number;
}

export interface Reconstruction {
  /** Complete native feature/track check; absent on older in-memory reconstructions. */
  observationIntegrity?: ObservationIntegrity;
  cameras: Map<CameraId, Camera>;
  images: Map<ImageId, Image>;
  /**
   * Optional: 3D points Map - only available when built on-demand for export/transform.
   * For rendering, use WASM arrays via wasmReconstruction instead.
   * Use buildPoints3DMap() from wasm/reconstruction.ts to generate this when needed.
   */
  points3D?: Map<Point3DId, Point3D>;
  imageStats: Map<ImageId, ImageStats>;
  connectedImagesIndex: ConnectedImagesIndex;
  globalStats: GlobalStats;
  /** Reverse mapping from imageId to observed 3D point IDs (for highlighting) */
  imageToPoint3DIds: ImageToPoint3DIdsMap;
  rigData?: RigData;
}

export interface SplatFileSourceBase {
  id: string;
  path: string;
  /** Byte size from discovery (used for ordering / UX), when known. */
  size?: number;
  /** Splat count (PLY vertex count) from discovery; absent/null = unknown. */
  splatCount?: number | null;
}

export interface LocalSplatFileSource extends SplatFileSourceBase {
  /** Downloaded or local splat bytes. */
  file: File;
  /** Optional origin URL if also mirrored remotely. */
  url?: string;
}

export interface RemoteSplatFileSource extends SplatFileSourceBase {
  /** Remote URL for lazy on-demand fetch. */
  url: string;
  /** Downloaded splat bytes, once fetched. Absent for lazy remote sources. */
  file?: File;
}

export type SplatFileSource = LocalSplatFileSource | RemoteSplatFileSource;

// File structure for loaded data
export interface LoadedFiles {
  /** On-demand frames owned by this scene; no video bytes enter the reconstruction. */
  videoFrames?: import('../dataset/video/types').VideoFrameMedia;
  cameraImport?: CameraDatasetImportContext;
  /** Physical media bindings for an unchanged native COLMAP reconstruction. */
  nativeMedia?: CameraDatasetImportContext;
  camerasFile?: File;
  imagesFile?: File;
  points3DFile?: File;
  splatFile?: File;
  rigsFile?: File;
  framesFile?: File;
  imageFiles: Map<string, File>;
  splatFiles?: File[];
  splatFileSources?: SplatFileSource[];
  hasMasks: boolean;
}

// Re-export for backwards compatibility (moved to store/types.ts)
export type { ColorMode } from '../store/types';

/**
 * Camera intrinsics extracted from COLMAP camera parameters.
 * All distortion parameters default to 0 if not present in the model.
 */
export interface CameraIntrinsics {
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  k1: number;
  k2: number;
  k3: number;
  k4: number;
  k5: number;
  k6: number;
  p1: number;
  p2: number;
  omega: number;  // FOV model parameter
  sx1: number;    // Thin prism parameters
  sy1: number;
  sx2: number;    // RAD_TAN thin prism y-direction coefficients
  sy2: number;
  alpha: number;  // EUCM parameter
  beta: number;   // EUCM parameter
  kDiv: number;   // Division model distortion coefficient
}
