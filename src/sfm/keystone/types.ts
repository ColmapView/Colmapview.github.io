import {
  CameraModelId,
  type Camera,
  type Image,
  type Point3D,
} from '../../types/colmap';
import type {
  LiveSnapshotPayload,
  PackedSparsePointColumns,
  SerializedSfmCamera,
} from '../sfmReconstructProtocol';
import type { SfmFeatureRecord, SfmPairMatchRecord } from '../types';
import type { WritableVfsOverlay } from '../../vfs/types';

// ---------------------------------------------------------------------------
// Public contract (consumed by Track 7 & external callers)
// ---------------------------------------------------------------------------

export interface KeystoneOptions {
  readonly numRounds?: number;                // default 5
  readonly numInnerIterations?: number;       // default 5
  readonly minObservationChange?: number;     // default 0.001
  readonly baMaxIterations?: number;          // default 100
  readonly baFunctionTolerance?: number;      // default 1e-4
  readonly maxAngleErrorDeg?: number;         // default 2.0
  readonly maxReprojectionErrorPx?: number;   // default 4.0
  readonly minTriangulationAngleDeg?: number; // default 1.5
  readonly refineFocalLength?: boolean;       // default true
  readonly refinePrincipalPoint?: boolean;    // default false
  readonly refineExtraParams?: boolean;       // default true
  readonly registerUnposed?: boolean;         // default true
  readonly progressiveCameraModel?: boolean;  // default false (opt-in until A/B validated)
}

export const DEFAULT_KEYSTONE_OPTIONS: Required<KeystoneOptions> = {
  numRounds: 5,
  numInnerIterations: 5,
  minObservationChange: 0.001,
  baMaxIterations: 100,
  baFunctionTolerance: 1e-4,
  maxAngleErrorDeg: 2.0,
  maxReprojectionErrorPx: 4.0,
  minTriangulationAngleDeg: 1.5,
  refineFocalLength: true,
  refinePrincipalPoint: false,
  refineExtraParams: true,
  registerUnposed: true,
  progressiveCameraModel: false,
};

export interface KeystoneProgress {
  readonly phase:
    | 'features'
    | 'matching'
    | 'correspondences'
    | 'triangulation'
    | 'refinement'
    | 'registration'
    | 'finalize';
  readonly round: number;
  readonly totalRounds: number;
  readonly progress: number; // 0..1
  readonly message: string;
  readonly registeredCameras?: number;
  readonly pointCount?: number;
}

export interface KeystoneCameraDistortion {
  readonly k1?: number;
  readonly k2?: number;
  readonly k3?: number;
  readonly k4?: number;
  readonly k5?: number;
  readonly k6?: number;
  readonly p1?: number;
  readonly p2?: number;
}

export interface KeystoneSerializedCamera extends SerializedSfmCamera {
  readonly distortion?: KeystoneCameraDistortion | null;
  readonly groupKey?: string;
  readonly modelKind?: KeystoneCameraModelKind;
}

export interface KeystoneReport {
  readonly roundsCompleted: number;
  readonly initialRegistered: number;
  readonly finalRegistered: number;
  readonly initialPoints: number;
  readonly finalPoints: number;
  readonly initialReprojErrorPx?: number;
  readonly meanReprojErrorPx: number;
  readonly rolledBack: boolean;
  readonly rollbackReason?: string;
  readonly elapsedMs: number;
}

export interface KeystonePackedPoints extends PackedSparsePointColumns {
  readonly errors?: Float32Array | null;
}

export interface KeystoneResult {
  readonly status: 'ok' | 'aborted' | 'rollback';
  readonly cameras: readonly KeystoneSerializedCamera[];
  readonly points: KeystonePackedPoints;
  readonly report: KeystoneReport;
}

/**
 * Structural dataset input accepted by `runKeystoneRefinement`.
 * Directly accepts `Reconstruction` (`cameras`, `images`, `points3D`) plus
 * optional pre-extracted features, verified pairs, or OPFS overlay cache.
 */
export interface KeystoneDatasetInput {
  readonly cameras: ReadonlyMap<number, Camera>;
  readonly images: ReadonlyMap<number, Image>;
  readonly points3D?: ReadonlyMap<bigint, Point3D>;
  readonly pairs?: readonly SfmPairMatchRecord[];
  readonly featuresByImageId?: ReadonlyMap<number, SfmFeatureRecord>;
  readonly imageFiles?: ReadonlyMap<string, File>;
  readonly overlay?: WritableVfsOverlay;
  readonly opfsDirectoryName?: string | null;
}

export interface KeystoneInputImage {
  readonly uuid?: string;
  readonly name: string;
  readonly imageId?: number;
  readonly cameraId?: number;
  readonly width?: number;
  readonly height?: number;
  readonly file?: File | Blob;
  readonly path?: string;
}

export interface RunKeystoneInput {
  readonly dataset: KeystoneDatasetInput;
  readonly sceneId: string;
  readonly images: readonly KeystoneInputImage[];
  readonly options?: KeystoneOptions;
  readonly signal?: AbortSignal;
  readonly onProgress?: (p: KeystoneProgress) => void;
  readonly onLiveSnapshot?: (snap: LiveSnapshotPayload) => void;
}

// ---------------------------------------------------------------------------
// Internal SoA Camera Model Constants
// ---------------------------------------------------------------------------

export const KEYSTONE_CAMERA_MODEL = {
  SIMPLE_PINHOLE: 0,
  PINHOLE: 1,
  SIMPLE_RADIAL: 2,
  RADIAL: 3,
  OPENCV: 4,
  FULL_OPENCV: 5,
} as const;

export type KeystoneCameraModelKind =
  (typeof KEYSTONE_CAMERA_MODEL)[keyof typeof KEYSTONE_CAMERA_MODEL];

/** Stride in `cameraParams` Float64Array (max params across supported models = FULL_OPENCV's 12). */
export const CAMERA_PARAM_STRIDE = 12;

export const DEPTH_EPSILON = 1e-9;

export function keystoneModelToColmap(kind: KeystoneCameraModelKind): CameraModelId {
  switch (kind) {
    case KEYSTONE_CAMERA_MODEL.SIMPLE_PINHOLE:
      return CameraModelId.SIMPLE_PINHOLE;
    case KEYSTONE_CAMERA_MODEL.PINHOLE:
      return CameraModelId.PINHOLE;
    case KEYSTONE_CAMERA_MODEL.SIMPLE_RADIAL:
      return CameraModelId.SIMPLE_RADIAL;
    case KEYSTONE_CAMERA_MODEL.RADIAL:
      return CameraModelId.RADIAL;
    case KEYSTONE_CAMERA_MODEL.OPENCV:
      return CameraModelId.OPENCV;
    case KEYSTONE_CAMERA_MODEL.FULL_OPENCV:
      return CameraModelId.FULL_OPENCV;
  }
}

export interface KeystoneVerifiedPair {
  readonly imageA: number;
  readonly imageB: number;
  /** Interleaved keypoint indices LOCAL to imageA and imageB: `[kpA0, kpB0, kpA1, kpB1, ...]`. */
  readonly inliers: Uint32Array;
  readonly planarFallback: boolean;
}

export interface KeystoneSerializedState {
  readonly numCameras: number;
  readonly cameraIds: Int32Array;
  readonly cameraModel: Uint8Array;
  readonly cameraColmapModelId: Int32Array;
  readonly cameraWidth: Int32Array;
  readonly cameraHeight: Int32Array;
  readonly cameraParams: Float64Array;
  readonly initialParams: Float64Array;
  readonly numImages: number;
  readonly imageIds: Int32Array;
  readonly imageNames: string[];
  readonly imageUuids: string[];
  readonly imageCamera: Int32Array;
  readonly registered: Uint8Array;
  readonly rotation: Float64Array;
  readonly translation: Float64Array;
  readonly component: Int32Array;
  readonly imageOffset: Int32Array;
  readonly numKeypoints: number;
  readonly xy: Float64Array;
  readonly imageOf: Int32Array;
  readonly pointOf: Int32Array;
  readonly corrPtr: Int32Array;
  readonly corrTarget: Int32Array;
  readonly pairImages: Int32Array;
  readonly matchPtr: Int32Array;
  readonly matchKpA: Int32Array;
  readonly matchKpB: Int32Array;
  readonly pointCount: number;
  readonly xyz: Float64Array;
  readonly rgb: Uint8Array;
  readonly hasColor: Uint8Array;
  readonly alive: Uint8Array;
  readonly pixelCenterOffset: number;
}

export interface KeystoneSceneState {
  readonly numCameras: number;
  readonly cameraIds: Int32Array;
  readonly cameraModel: Uint8Array;
  readonly cameraColmapModelId: Int32Array;
  readonly cameraWidth: Int32Array;
  readonly cameraHeight: Int32Array;
  cameraParams: Float64Array;
  readonly initialParams: Float64Array;

  readonly numImages: number;
  readonly imageIds: Int32Array;
  readonly imageNames: string[];
  readonly imageUuids: string[];
  readonly imageCamera: Int32Array;
  registered: Uint8Array;
  rotation: Float64Array;
  translation: Float64Array;
  component: Int32Array;
  readonly imageOffset: Int32Array;

  readonly numKeypoints: number;
  readonly xy: Float64Array;
  readonly imageOf: Int32Array;
  pointOf: Int32Array;

  /** Cached unit camera-frame viewing rays (3 * numKeypoints). */
  rays: Float64Array;
  raysDirty: boolean;

  /** Bidirectional CSR correspondence graph over global keypoint indices. */
  readonly corrPtr: Int32Array;
  readonly corrTarget: Int32Array;

  /** Verified image pairs (for retriangulation). */
  readonly pairImages: Int32Array;
  readonly matchPtr: Int32Array;
  readonly matchKpA: Int32Array;
  readonly matchKpB: Int32Array;

  /** Growable 3D point SoA. */
  pointCount: number;
  xyz: Float64Array;
  rgb: Uint8Array;
  hasColor: Uint8Array;
  alive: Uint8Array;

  /** Offset subtracted from cx/cy when emitting SerializedSfmCamera (0.5 for COLMAP inputs). */
  readonly pixelCenterOffset: number;

  /** Active refinement thresholds (radians for angles, pixels for reproj error). */
  maxAngleErrorRad: number;
  minTriangulationAngleRad: number;
  maxReprojectionErrorPx: number;
}

export interface PointObsCSR {
  readonly numLivePoints: number;
  /** Live observation global keypoint indices, grouped by point id. */
  readonly obsKp: Int32Array;
  /** Owning 3D point index for each observation in `obsKp`. */
  readonly obsPt: Int32Array;
  /** Length `state.pointCount + 1`: CSR slice for point `p` is `[ptPtr[p], ptPtr[p + 1])`. */
  readonly ptPtr: Int32Array;
}

export interface GaugeConstraint {
  /** Boolean mask (length numImages): 1 if image pose is completely fixed. */
  readonly constantPose: Uint8Array;
  /** Per-component single translation axis constraint for 7-DoF TWO_CAMS_FROM_WORLD gauge. */
  readonly fixedTranslation: Array<{ readonly image: number; readonly axis: 0 | 1 | 2 }>;
}

export interface BundleAdjustStats {
  readonly iterations: number;
  readonly initialCost: number;
  readonly finalCost: number;
  readonly numObservations: number;
  readonly meanReprojErrorPx: number;
  readonly converged: boolean;
}

export type ColmapModelIdLike = CameraModelId;

export function resolveKeystoneOptions(options?: KeystoneOptions): Required<KeystoneOptions> {
  if (!options) return { ...DEFAULT_KEYSTONE_OPTIONS };
  return {
    numRounds: options.numRounds ?? DEFAULT_KEYSTONE_OPTIONS.numRounds,
    numInnerIterations: options.numInnerIterations ?? DEFAULT_KEYSTONE_OPTIONS.numInnerIterations,
    minObservationChange: options.minObservationChange ?? DEFAULT_KEYSTONE_OPTIONS.minObservationChange,
    baMaxIterations: options.baMaxIterations ?? DEFAULT_KEYSTONE_OPTIONS.baMaxIterations,
    baFunctionTolerance: options.baFunctionTolerance ?? DEFAULT_KEYSTONE_OPTIONS.baFunctionTolerance,
    maxAngleErrorDeg: options.maxAngleErrorDeg ?? DEFAULT_KEYSTONE_OPTIONS.maxAngleErrorDeg,
    maxReprojectionErrorPx: options.maxReprojectionErrorPx ?? DEFAULT_KEYSTONE_OPTIONS.maxReprojectionErrorPx,
    minTriangulationAngleDeg: options.minTriangulationAngleDeg ?? DEFAULT_KEYSTONE_OPTIONS.minTriangulationAngleDeg,
    refineFocalLength: options.refineFocalLength ?? DEFAULT_KEYSTONE_OPTIONS.refineFocalLength,
    refinePrincipalPoint: options.refinePrincipalPoint ?? DEFAULT_KEYSTONE_OPTIONS.refinePrincipalPoint,
    refineExtraParams: options.refineExtraParams ?? DEFAULT_KEYSTONE_OPTIONS.refineExtraParams,
    registerUnposed: options.registerUnposed ?? DEFAULT_KEYSTONE_OPTIONS.registerUnposed,
    progressiveCameraModel: options.progressiveCameraModel ?? DEFAULT_KEYSTONE_OPTIONS.progressiveCameraModel,
  };
}

/**
 * Hydrate a `KeystoneSerializedState` into a mutable `KeystoneSceneState`
 * using resolved options (shared by `keystone.worker.ts` and `runKeystoneRefinement.ts`).
 */
export function createKeystoneSceneState(
  serialized: KeystoneSerializedState,
  options?: KeystoneOptions,
): KeystoneSceneState {
  const resolved = resolveKeystoneOptions(options);
  return {
    ...serialized,
    rays: new Float64Array(serialized.numKeypoints * 3),
    raysDirty: true,
    maxAngleErrorRad: (resolved.maxAngleErrorDeg * Math.PI) / 180.0,
    minTriangulationAngleRad: (resolved.minTriangulationAngleDeg * Math.PI) / 180.0,
    maxReprojectionErrorPx: resolved.maxReprojectionErrorPx,
  };
}
